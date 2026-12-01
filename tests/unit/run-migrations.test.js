import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../backend/db/migration-runner/run-migrations.js';

const temporaryDirectories = [];

async function temporaryDirectory() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'lbs-run-migrations-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true })
    )
  );
});

describe('migration runner', () => {
  it('stores checksums when MySQL metadata uses uppercase column keys', async () => {
    const directory = await temporaryDirectory();
    const migration = '001_example.sql';
    await writeFile(path.join(directory, migration), 'SELECT 1;');
    let insertedValues;

    const client = {
      async query(sql, values = []) {
        if (sql.startsWith('insert into schema_migrations')) insertedValues = values;
        return { rows: [], rowCount: 0 };
      },
      release() {},
    };
    const pool = {
      databaseType: 'mysql',
      async query(sql) {
        if (sql.includes('information_schema.columns')) {
          return {
            rows: [
              { COLUMN_NAME: 'filename' },
              { COLUMN_NAME: 'checksum_sha256' },
            ],
          };
        }
        if (sql === 'select filename from schema_migrations') return { rows: [] };
        return { rows: [], rowCount: 0 };
      },
      async connect() {
        return client;
      },
    };

    await runMigrations({
      pool,
      directory,
      logger: { log() {} },
    });

    expect(insertedValues).toHaveLength(2);
    expect(insertedValues[0]).toBe(migration);
    expect(insertedValues[1]).toMatch(/^[a-f0-9]{64}$/);
  });
});
