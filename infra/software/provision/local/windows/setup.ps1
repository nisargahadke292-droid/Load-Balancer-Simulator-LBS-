$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..\..")).Path
Set-Location $Root

function Ensure-Command($Name, $WingetId) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
      throw "$Name is missing and winget is unavailable. Install $Name, reopen PowerShell, and rerun setup.ps1."
    }
    Write-Host "Installing $Name with winget. Administrator approval may be requested."
    winget install --id $WingetId --exact --accept-package-agreements --accept-source-agreements
    throw "$Name was installed. Reopen PowerShell so PATH is refreshed, then rerun setup.ps1."
  }
}

function Add-InstalledPostgresToPath {
  if (Get-Command "psql" -ErrorAction SilentlyContinue) { return }
  $Candidate = Get-ChildItem -Path "$env:ProgramFiles\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($Candidate) {
    $env:Path = "$($Candidate.Directory.FullName);$env:Path"
    Write-Host "Using installed PostgreSQL tools from $($Candidate.Directory.FullName) for this setup run."
  }
}

function Add-InstalledMySqlToPath {
  if (Get-Command "mysql" -ErrorAction SilentlyContinue) { return }
  $Candidate = Get-ChildItem -Path "$env:ProgramFiles\MySQL\MySQL Server *\bin\mysql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($Candidate) {
    $env:Path = "$($Candidate.Directory.FullName);$env:Path"
    Write-Host "Using installed MySQL tools from $($Candidate.Directory.FullName) for this setup run."
  }
}

Ensure-Command "node" "OpenJS.NodeJS.LTS"
Ensure-Command "npm" "OpenJS.NodeJS.LTS"

node scripts/create-local-env.js
npm install

$LocalEnv = @{}
Get-Content ".env" | Where-Object { $_ -match "^[A-Z_]+=" } | ForEach-Object {
  $Pair = $_ -split "=", 2
  $LocalEnv[$Pair[0]] = $Pair[1]
}
$DatabaseType = if ($LocalEnv.ContainsKey('DATABASE_TYPE')) { $LocalEnv['DATABASE_TYPE'] } else { 'mysql' }

if ($DatabaseType -eq 'mysql') {
  Add-InstalledMySqlToPath
  Ensure-Command "mysql" "Oracle.MySQL"
  $MySqlService = Get-Service -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "MySQL*" } | Select-Object -First 1
  if ($MySqlService -and $MySqlService.Status -ne 'Running') { Start-Service $MySqlService.Name }
  $Sql = @"
create database if not exists lbs_app;
create user if not exists 'lbs_app'@'localhost' identified by 'lbs_local_dev';
create user if not exists 'lbs_app'@'127.0.0.1' identified by 'lbs_local_dev';
alter user 'lbs_app'@'localhost' identified by 'lbs_local_dev';
alter user 'lbs_app'@'127.0.0.1' identified by 'lbs_local_dev';
grant all privileges on lbs_app.* to 'lbs_app'@'localhost';
  grant all privileges on lbs_app.* to 'lbs_app'@'127.0.0.1';
flush privileges;
"@
  $SetTemporaryPassword = $false
  if (-not $env:MYSQL_PWD) {
    $SecurePassword = Read-Host "MySQL root password (used only for this setup run; press Enter if it is blank)" -AsSecureString
    $PasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecurePassword)
    try {
      $env:MYSQL_PWD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($PasswordPointer)
      $SetTemporaryPassword = $true
    } finally {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($PasswordPointer)
    }
  }

  # PowerShell 7 can promote stderr from a non-zero native command to a
  # terminating error when $ErrorActionPreference is Stop. Capture the MySQL
  # result explicitly so a bad password produces one useful setup error rather
  # than aborting before cleanup or guidance can run.
  $PreviousErrorActionPreference = $ErrorActionPreference
  $NativePreferenceVariable = Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue
  if ($NativePreferenceVariable) {
    $PreviousNativeCommandPreference = $PSNativeCommandUseErrorActionPreference
  }
  try {
    $ErrorActionPreference = "Continue"
    if ($NativePreferenceVariable) {
      $PSNativeCommandUseErrorActionPreference = $false
    }
    $MySqlOutput = & mysql --protocol=tcp -h 127.0.0.1 -u root -e $Sql 2>&1
    $MySqlExitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $PreviousErrorActionPreference
    if ($NativePreferenceVariable) {
      $PSNativeCommandUseErrorActionPreference = $PreviousNativeCommandPreference
    }
    if ($SetTemporaryPassword) { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
  }
  if ($MySqlExitCode -ne 0) {
    $MySqlMessage = ($MySqlOutput | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine
    throw "MySQL root login or database setup failed. Confirm the root password and test: mysql --protocol=tcp -h 127.0.0.1 -u root -p`n$MySqlMessage"
  }
} elseif ($DatabaseType -eq 'postgresql') {
  Add-InstalledPostgresToPath
  Ensure-Command "psql" "PostgreSQL.PostgreSQL"
  $RoleExists = psql -U postgres -d postgres -tAc "select 1 from pg_roles where rolname='lbs_app'"
  if ($RoleExists -notmatch "1") {
    psql -U postgres -d postgres -c "create role lbs_app login password 'lbs_local_dev'"
  }
  $DbExists = psql -U postgres -d postgres -tAc "select 1 from pg_database where datname='lbs_app'"
  if ($DbExists -notmatch "1") {
    psql -U postgres -d postgres -c "create database lbs_app owner lbs_app"
  }
} else {
  throw "DATABASE_TYPE must be mysql or postgresql; received $DatabaseType."
}

if (Test-Path "backend/db/migration-runner/run-migrations.js") {
  npm run db:migrate
  npm run db:seed
}

npm run verify
Write-Host "Setup complete for $DatabaseType. Run .\infra\software\runtime\local\windows\start.ps1"
