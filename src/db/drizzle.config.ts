// Medical Reminder — Firebase Edition (v2.0.0)
import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const databaseUrl = process.env.DATABASE_URL?.trim();

function buildCredentials() {
  if (databaseUrl) {
    return { url: databaseUrl };
  }

  const sqlHost = process.env.SQL_HOST;
  const sqlDbName = process.env.SQL_DB_NAME;
  const user = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
  const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;
  const parsedPort = Number(process.env.SQL_PORT);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 5432;
  const sslEnabled = (process.env.DB_SSL || '').trim().toLowerCase() === 'true';

  if (!sqlHost || !sqlDbName || !user || !password) {
    throw new Error(
      'Database migration credentials missing. Set DATABASE_URL, or set SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER (or SQL_USER), and SQL_ADMIN_PASSWORD (or SQL_PASSWORD).',
    );
  }

  return {
    host: sqlHost,
    port,
    user,
    password,
    database: sqlDbName,
    ssl: sslEnabled ? { rejectUnauthorized: false } : false,
  };
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: buildCredentials(),
  verbose: process.env.NODE_ENV !== 'production',
});
