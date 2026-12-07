import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { closeDatabasePool, getDatabasePool } from '../src/db/pool.js';
import { runMigrations } from './migrations.js';

async function applySchema(): Promise<void> {
  try {
    const schema = await readFile(new URL('../schema.sql', import.meta.url), 'utf8');
    const statements = schema.split(';').map((statement) => statement.trim()).filter(Boolean);
    const connection = await getDatabasePool().getConnection();
    let migrationsApplied = 0;

    try {
      for (const statement of statements) {
        await connection.query(statement);
      }
      migrationsApplied = await runMigrations(connection);
    } finally {
      connection.release();
    }

    console.log(`Applied ${statements.length} schema statements and ${migrationsApplied} migrations.`);
  } finally {
    await closeDatabasePool();
  }
}

void applySchema().catch((error: unknown) => {
  console.error('Failed to apply the database schema:', error);
  process.exitCode = 1;
});
