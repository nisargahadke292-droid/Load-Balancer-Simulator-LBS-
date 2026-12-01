import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { getDatabasePool } from '../client/database-pool.js';
import {
  databaseMigrationDirectory,
  readSqlFile,
  sqlFiles,
} from './migration-utils.js';

async function migrationHistoryColumns(pool, databaseType) {
  const result = databaseType === 'mysql'
    ? await pool.query(`
        select column_name
        from information_schema.columns
        where table_schema = database()
          and table_name = 'schema_migrations'
      `)
    : await pool.query(`
        select column_name
        from information_schema.columns
        where table_schema = current_schema()
          and table_name = 'schema_migrations'
      `);
  return new Set(result.rows.map((row) =>
    String(row.column_name ?? row.COLUMN_NAME ?? Object.values(row)[0]).toLowerCase()
  ));
}

function checksum(sql) {
  return createHash('sha256').update(sql).digest('hex');
}

export async function runMigrations({
  pool = getDatabasePool(),
  databaseType = pool.databaseType,
  directory = databaseMigrationDirectory(databaseType),
  logger = console,
} = {}) {
  const migrationTableSql = databaseType === 'mysql'
    ? `create table if not exists schema_migrations (
        filename varchar(255) primary key,
        checksum_sha256 char(64) not null,
        applied_at timestamp(3) not null default current_timestamp(3)
      ) engine=InnoDB`
    : `create table if not exists schema_migrations (
        filename text primary key,
        checksum_sha256 text not null,
        applied_at timestamptz not null default now()
      )`;
  await pool.query(migrationTableSql);
  const historyColumns = await migrationHistoryColumns(pool, databaseType);
  const storesChecksums = historyColumns.has('checksum_sha256');
  const appliedResult = await pool.query('select filename from schema_migrations');
  const applied = new Set(appliedResult.rows.map((row) => row.filename));
  const completed = [];

  for (const file of await sqlFiles(directory)) {
    if (applied.has(file)) continue;
    const sql = await readSqlFile(directory, file);
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(sql);
      if (storesChecksums) {
        await client.query(
          'insert into schema_migrations (filename, checksum_sha256) values ($1, $2)',
          [file, checksum(sql)],
        );
      } else {
        await client.query('insert into schema_migrations (filename) values ($1)', [file]);
      }
      await client.query('commit');
      completed.push(file);
      logger.log(`Applied ${file}`);
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }
  return completed;
}

export { checksum, migrationHistoryColumns };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = getDatabasePool();
  try {
    const applied = await runMigrations({ pool });
    console.log(applied.length ? `Applied ${applied.length} migration(s).` : 'Database is already current.');
  } finally {
    await pool.end();
  }
}
