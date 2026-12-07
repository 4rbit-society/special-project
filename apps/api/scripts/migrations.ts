import type { PoolConnection, RowDataPacket } from 'mysql2/promise';

interface MigrationRow extends RowDataPacket {
  migration_id: string;
}

interface SchemaMigration {
  id: string;
  up(connection: PoolConnection): Promise<void>;
}

async function hasColumn(connection: PoolConnection, table: string, column: string): Promise<boolean> {
  const [rows] = await connection.execute<Array<RowDataPacket & { column_name: string }>>(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?
     LIMIT 1`,
    [table, column],
  );
  return rows.length > 0;
}

const migrations: SchemaMigration[] = [
  {
    id: '001_add_staff_pin_hash',
    async up(connection) {
      if (!(await hasColumn(connection, 'users', 'staff_pin_hash'))) {
        await connection.query('ALTER TABLE users ADD COLUMN staff_pin_hash VARCHAR(255) NULL AFTER password_hash');
      }
    },
  },
  {
    id: '002_add_picture_card_visibility',
    async up(connection) {
      if (!(await hasColumn(connection, 'picture_cards', 'is_hidden'))) {
        await connection.query('ALTER TABLE picture_cards ADD COLUMN is_hidden BOOLEAN NOT NULL DEFAULT FALSE');
      }
    },
  },
  {
    id: '003_add_settings_voice_speed',
    async up(connection) {
      if (!(await hasColumn(connection, 'settings', 'voice_speed'))) {
        await connection.query(
          "ALTER TABLE settings ADD COLUMN voice_speed ENUM('slow', 'normal', 'fast') NOT NULL DEFAULT 'normal' AFTER sound_on",
        );
      }
    },
  },
  {
    id: '004_add_activity_ownership',
    async up(connection) {
      if (!(await hasColumn(connection, 'activities', 'user_id'))) {
        await connection.query(`ALTER TABLE activities
          ADD COLUMN user_id BIGINT UNSIGNED NULL,
          ADD COLUMN catalog_owner BIGINT UNSIGNED GENERATED ALWAYS AS (COALESCE(user_id, 0)) VIRTUAL,
          DROP INDEX uq_activities_name,
          ADD UNIQUE KEY uq_activities_catalog_name (catalog_owner, name),
          ADD CONSTRAINT fk_activities_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE`);
      }
    },
  },
];

export async function runMigrations(connection: PoolConnection): Promise<number> {
  await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    migration_id VARCHAR(128) NOT NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (migration_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

  const [rows] = await connection.query<MigrationRow[]>('SELECT migration_id FROM schema_migrations');
  const appliedMigrations = new Set(rows.map((row) => row.migration_id));
  let appliedCount = 0;

  for (const migration of migrations) {
    if (appliedMigrations.has(migration.id)) continue;
    await migration.up(connection);
    await connection.execute('INSERT INTO schema_migrations (migration_id) VALUES (?)', [migration.id]);
    appliedCount += 1;
  }

  return appliedCount;
}
