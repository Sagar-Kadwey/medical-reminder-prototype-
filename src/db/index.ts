// Medical Reminder — Firebase Edition (v2.0.0)
import fs from 'fs';
import path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _mockDbStore: Map<unknown, Record<string, unknown>[]> | undefined;
  var _mockDbSeq: Map<unknown, number> | undefined;
  var _mockDbLoaded: boolean | undefined;
}

type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;

const LOCAL_DB_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_DB_FILE = path.join(LOCAL_DB_DIR, 'store-db.json');
const DATE_COLUMNS = new Set([
  'createdAt',
  'updatedAt',
  'remindedAt',
  'purchasedAt',
  'returnedAt',
  'expiresAt',
]);

function createInMemoryDrizzleMock(): DrizzleDb {
  const tableEntries = [
    ['users', schema.users],
    ['authSessions', schema.authSessions],
    ['stores', schema.stores],
    ['storeSettings', schema.storeSettings],
    ['customers', schema.customers],
    ['purchases', schema.purchases],
    ['medicines', schema.medicines],
    ['batches', schema.batches],
    ['prescriptionFiles', schema.prescriptionFiles],
    ['orders', schema.orders],
  ] as const;

  const allTables = tableEntries.map(([, table]) => table);

  if (!global._mockDbStore) {
    global._mockDbStore = new Map();
    for (const t of allTables) {
      global._mockDbStore.set(t, []);
    }
  }
  if (!global._mockDbSeq) {
    global._mockDbSeq = new Map();
    for (const t of allTables) {
      global._mockDbSeq.set(t, 1);
    }
  }

  const store = global._mockDbStore;
  const seq = global._mockDbSeq;

  const loadFromDisk = () => {
    if (global._mockDbLoaded) return;
    global._mockDbLoaded = true;
    try {
      if (!fs.existsSync(LOCAL_DB_FILE)) return;
      const raw = fs.readFileSync(LOCAL_DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as {
        tables?: Record<string, Record<string, unknown>[]>;
        seq?: Record<string, number>;
      };
      for (const [key, table] of tableEntries) {
        const savedRows = parsed?.tables?.[key];
        if (Array.isArray(savedRows)) {
          const revived = savedRows.map((row) => {
            const out: Record<string, unknown> = { ...row };
            for (const dateCol of DATE_COLUMNS) {
              if (typeof out[dateCol] === 'string' && out[dateCol]) {
                const d = new Date(out[dateCol] as string);
                if (!Number.isNaN(d.getTime())) {
                  out[dateCol] = d;
                }
              }
            }
            return out;
          });
          store.set(table, revived);
          const maxId = revived.reduce(
            (acc, r) => (typeof r.id === 'number' && r.id > acc ? r.id : acc),
            0,
          );
          const savedSeq = parsed?.seq?.[key];
          seq.set(
            table,
            typeof savedSeq === 'number' && savedSeq > maxId ? savedSeq : maxId + 1,
          );
        }
      }
    } catch (err) {
      console.error(
        'Failed to load local persistent database file:',
        err instanceof Error ? err.message : 'Unknown error',
      );
    }
  };

  const persistToDisk = () => {
    try {
      if (!fs.existsSync(LOCAL_DB_DIR)) {
        fs.mkdirSync(LOCAL_DB_DIR, { recursive: true, mode: 0o700 });
      }
      const tablesObj: Record<string, Record<string, unknown>[]> = {};
      const seqObj: Record<string, number> = {};
      for (const [key, table] of tableEntries) {
        tablesObj[key] = store.get(table) || [];
        seqObj[key] = seq.get(table) ?? 1;
      }
      const tmpFile = `${LOCAL_DB_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(
        tmpFile,
        JSON.stringify({ tables: tablesObj, seq: seqObj }, null, 2),
        { encoding: 'utf8', mode: 0o600 },
      );
      fs.renameSync(tmpFile, LOCAL_DB_FILE);
    } catch (err) {
      console.error(
        'Failed to save local persistent database file:',
        err instanceof Error ? err.message : 'Unknown error',
      );
    }
  };

  loadFromDisk();

  type ColMeta = { table: unknown; jsKey: string; name: string; col: any };
  const colByObj = new Map<unknown, ColMeta>();
  const colsByTable = new Map<unknown, ColMeta[]>();

  for (const table of allTables) {
    const metas: ColMeta[] = [];
    for (const [jsKey, val] of Object.entries(table)) {
      if (val && typeof val === 'object' && 'name' in val && 'table' in val) {
        const meta: ColMeta = {
          table,
          jsKey,
          name: String((val as { name: unknown }).name),
          col: val,
        };
        colByObj.set(val, meta);
        metas.push(meta);
      }
    }
    colsByTable.set(table, metas);
  }

  const getRows = (table: unknown): Record<string, unknown>[] => {
    let rows = store.get(table);
    if (!rows) {
      rows = [];
      store.set(table, rows);
    }
    return rows;
  };

  const nextId = (table: unknown): number => {
    const cur = seq.get(table) ?? 1;
    seq.set(table, cur + 1);
    return cur;
  };

  const getDefaultValue = (meta: ColMeta): unknown => {
    const col = meta.col;
    if (meta.jsKey === 'id') return undefined;
    if (!col?.hasDefault) return null;
    if (col.default !== undefined) {
      if (typeof col.default === 'object' && col.default !== null && 'queryChunks' in col.default) {
        return new Date();
      }
      return col.default;
    }
    return null;
  };

  const buildRow = (table: unknown, input: Record<string, unknown>): Record<string, unknown> => {
    const metas = colsByTable.get(table) || [];
    const row: Record<string, unknown> = {};
    for (const meta of metas) {
      if (meta.jsKey === 'id') {
        row.id = input.id !== undefined ? input.id : nextId(table);
      } else if (input[meta.jsKey] !== undefined) {
        row[meta.jsKey] = input[meta.jsKey];
      } else {
        row[meta.jsKey] = getDefaultValue(meta);
      }
    }
    return row;
  };

  const matchesSql = (
    expr: any,
    rowMap: Map<unknown, Record<string, unknown>>,
  ): boolean => {
    if (!expr) return true;
    const chunks: any[] = expr.queryChunks;
    if (!Array.isArray(chunks)) return true;

    const nestedSqls = chunks.filter(
      (c) => c && typeof c === 'object' && Array.isArray(c.queryChunks),
    );
    const hasAnd = chunks.some(
      (c) =>
        c &&
        typeof c === 'object' &&
        Array.isArray(c.value) &&
        c.value.some((v: string) => typeof v === 'string' && v.toLowerCase().includes(' and ')),
    );
    const hasOr = chunks.some(
      (c) =>
        c &&
        typeof c === 'object' &&
        Array.isArray(c.value) &&
        c.value.some((v: string) => typeof v === 'string' && v.toLowerCase().includes(' or ')),
    );
    if (nestedSqls.length > 0 && hasAnd) {
      return nestedSqls.every((sub) => matchesSql(sub, rowMap));
    }
    if (nestedSqls.length > 0 && hasOr) {
      return nestedSqls.some((sub) => matchesSql(sub, rowMap));
    }

    const cols = chunks.filter((c) => colByObj.has(c));
    const params = chunks.filter(
      (c) => c && typeof c === 'object' && 'value' in c && !Array.isArray(c.value) && !colByObj.has(c),
    );

    if (cols.length === 1 && params.length === 1) {
      const meta = colByObj.get(cols[0])!;
      const targetRow = rowMap.get(meta.table);
      if (!targetRow) return false;
      const expected = params[0].value;
      const actual = targetRow[meta.jsKey];
      return actual === expected;
    }

    if (cols.length === 2 && params.length === 0) {
      const m1 = colByObj.get(cols[0])!;
      const m2 = colByObj.get(cols[1])!;
      const r1 = rowMap.get(m1.table);
      const r2 = rowMap.get(m2.table);
      if (!r1 || !r2) return false;
      return r1[m1.jsKey] === r2[m2.jsKey];
    }

    if (nestedSqls.length === 1) {
      return matchesSql(nestedSqls[0], rowMap);
    }

    return chunks.length === 0;
  };

  const compareValues = (a: unknown, b: unknown): number => {
    if (a === b) return 0;
    if (a === null || a === undefined) return -1;
    if (b === null || b === undefined) return 1;
    if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b));
  };

  const projectRow = (
    projection: Record<string, unknown> | undefined,
    fromTable: unknown,
    rowMap: Map<unknown, Record<string, unknown>>,
  ): Record<string, unknown> => {
    if (!projection) {
      return { ...(rowMap.get(fromTable) || {}) };
    }
    const out: Record<string, unknown> = {};
    for (const [alias, colRef] of Object.entries(projection)) {
      const meta = colByObj.get(colRef);
      if (meta) {
        out[alias] = rowMap.get(meta.table)?.[meta.jsKey] ?? null;
      }
    }
    return out;
  };

  const cascadeDelete = (table: unknown, deletedRows: Record<string, unknown>[]) => {
    if (deletedRows.length === 0) return;
    const ids = new Set(deletedRows.map((r) => r.id));

    if (table === schema.users) {
      const uids = new Set(deletedRows.map((r) => r.uid));
      store.set(
        schema.authSessions,
        getRows(schema.authSessions).filter((r) => !uids.has(r.uid)),
      );
      const removedStores = getRows(schema.stores).filter((r) => uids.has(r.ownerUid));
      store.set(
        schema.stores,
        getRows(schema.stores).filter((r) => !uids.has(r.ownerUid)),
      );
      cascadeDelete(schema.stores, removedStores);
    } else if (table === schema.stores) {
      for (const childTable of [
        schema.storeSettings,
        schema.customers,
        schema.purchases,
        schema.medicines,
        schema.batches,
        schema.prescriptionFiles,
        schema.orders,
      ]) {
        const list = getRows(childTable);
        store.set(
          childTable,
          list.filter((r) => !ids.has(r.storeId)),
        );
      }
    } else if (table === schema.customers) {
      for (const childTable of [schema.purchases, schema.orders]) {
        const list = getRows(childTable);
        store.set(
          childTable,
          list.filter((r) => !ids.has(r.customerId)),
        );
      }
    } else if (table === schema.medicines) {
      store.set(
        schema.batches,
        getRows(schema.batches).filter((r) => !ids.has(r.medicineId)),
      );
    } else if (table === schema.prescriptionFiles) {
      for (const order of getRows(schema.orders)) {
        if (ids.has(order.prescriptionFileId)) {
          order.prescriptionFileId = null;
        }
      }
    }
  };

  const makeThenable = <T>(exec: () => Promise<T>) => ({
    then<TResult1 = T, TResult2 = never>(
      onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) {
      return exec().then(onfulfilled, onrejected);
    },
  });

  const mockDb = {
    select(projection?: Record<string, unknown>) {
      let fromTable: unknown = null;
      const joins: Array<{ table: unknown; on: any }> = [];
      let whereExpr: any = null;
      let orderExprs: any[] = [];
      let limitCount: number | null = null;

      const execute = async () => {
        const baseRows = getRows(fromTable);
        let entries: Array<Map<unknown, Record<string, unknown>>> = baseRows.map(
          (r) => new Map([[fromTable, r]]),
        );

        for (const join of joins) {
          const joinRows = getRows(join.table);
          const nextEntries: Array<Map<unknown, Record<string, unknown>>> = [];
          for (const entry of entries) {
            for (const jr of joinRows) {
              const candidate = new Map(entry);
              candidate.set(join.table, jr);
              if (matchesSql(join.on, candidate)) {
                nextEntries.push(candidate);
              }
            }
          }
          entries = nextEntries;
        }

        if (whereExpr) {
          entries = entries.filter((entry) => matchesSql(whereExpr, entry));
        }

        if (orderExprs.length > 0) {
          entries.sort((a, b) => {
            for (const ord of orderExprs) {
              const chunks: any[] = ord?.queryChunks || [];
              const col = chunks.find((c) => colByObj.has(c));
              if (!col) continue;
              const meta = colByObj.get(col)!;
              const isDesc = chunks.some(
                (c) =>
                  c &&
                  typeof c === 'object' &&
                  Array.isArray(c.value) &&
                  c.value.some((v: string) => typeof v === 'string' && v.toLowerCase().includes('desc')),
              );
              const cmp = compareValues(
                a.get(meta.table)?.[meta.jsKey],
                b.get(meta.table)?.[meta.jsKey],
              );
              if (cmp !== 0) return isDesc ? -cmp : cmp;
            }
            return 0;
          });
        }

        if (limitCount !== null) {
          entries = entries.slice(0, limitCount);
        }

        return entries.map((entry) => projectRow(projection, fromTable, entry));
      };

      const builder: any = {
        ...makeThenable(execute),
        from(table: unknown) {
          fromTable = table;
          return builder;
        },
        innerJoin(table: unknown, on: any) {
          joins.push({ table, on });
          return builder;
        },
        where(expr: any) {
          whereExpr = expr;
          return builder;
        },
        orderBy(...exprs: any[]) {
          orderExprs = exprs;
          return builder;
        },
        limit(n: number) {
          limitCount = n;
          return builder;
        },
      };

      return builder;
    },

    insert(table: unknown) {
      let inputRows: Record<string, unknown>[] = [];
      let conflictConfig: { target: unknown; set: Record<string, unknown> } | null = null;
      let returningProjection: Record<string, unknown> | undefined;

      const execute = async () => {
        const tableRows = getRows(table);
        const affected: Record<string, unknown>[] = [];

        for (const item of inputRows) {
          if (conflictConfig) {
            const targetMeta = colByObj.get(conflictConfig.target);
            if (targetMeta) {
              const existing = tableRows.find(
                (r) => r[targetMeta.jsKey] === item[targetMeta.jsKey],
              );
              if (existing) {
                for (const [k, v] of Object.entries(conflictConfig.set)) {
                  if (v !== undefined) existing[k] = v;
                }
                affected.push(existing);
                continue;
              }
            }
          }
          const created = buildRow(table, item);
          tableRows.push(created);
          affected.push(created);
        }

        if (affected.length > 0) {
          persistToDisk();
        }

        return affected.map((r) =>
          projectRow(returningProjection, table, new Map([[table, r]])),
        );
      };

      const builder: any = {
        ...makeThenable(execute),
        values(vals: Record<string, unknown> | Record<string, unknown>[]) {
          inputRows = Array.isArray(vals) ? vals : [vals];
          return builder;
        },
        onConflictDoUpdate(cfg: { target: unknown; set: Record<string, unknown> }) {
          conflictConfig = cfg;
          return builder;
        },
        returning(projection?: Record<string, unknown>) {
          returningProjection = projection;
          return builder;
        },
      };

      return builder;
    },

    update(table: unknown) {
      let updates: Record<string, unknown> = {};
      let whereExpr: any = null;
      let returningProjection: Record<string, unknown> | undefined;

      const execute = async () => {
        const tableRows = getRows(table);
        const updated: Record<string, unknown>[] = [];

        for (const row of tableRows) {
          if (matchesSql(whereExpr, new Map([[table, row]]))) {
            for (const [k, v] of Object.entries(updates)) {
              if (v !== undefined) row[k] = v;
            }
            updated.push(row);
          }
        }

        if (updated.length > 0) {
          persistToDisk();
        }

        return updated.map((r) =>
          projectRow(returningProjection, table, new Map([[table, r]])),
        );
      };

      const builder: any = {
        ...makeThenable(execute),
        set(vals: Record<string, unknown>) {
          updates = vals;
          return builder;
        },
        where(expr: any) {
          whereExpr = expr;
          return builder;
        },
        returning(projection?: Record<string, unknown>) {
          returningProjection = projection;
          return builder;
        },
      };

      return builder;
    },

    delete(table: unknown) {
      let whereExpr: any = null;
      let returningProjection: Record<string, unknown> | undefined;

      const execute = async () => {
        const tableRows = getRows(table);
        const kept: Record<string, unknown>[] = [];
        const deleted: Record<string, unknown>[] = [];

        for (const row of tableRows) {
          if (matchesSql(whereExpr, new Map([[table, row]]))) {
            deleted.push(row);
          } else {
            kept.push(row);
          }
        }

        store.set(table, kept);
        cascadeDelete(table, deleted);

        if (deleted.length > 0) {
          persistToDisk();
        }

        return deleted.map((r) =>
          projectRow(returningProjection, table, new Map([[table, r]])),
        );
      };

      const builder: any = {
        ...makeThenable(execute),
        where(expr: any) {
          whereExpr = expr;
          return builder;
        },
        returning(projection?: Record<string, unknown>) {
          returningProjection = projection;
          return builder;
        },
      };

      return builder;
    },

    async transaction<T>(cb: (tx: DrizzleDb) => Promise<T>): Promise<T> {
      return cb(mockDb as unknown as DrizzleDb);
    },
  };

  return mockDb as unknown as DrizzleDb;
}

function resolveSslConfig(connectionString?: string): boolean | { rejectUnauthorized: boolean } {
  const explicit = (process.env.DB_SSL || '').trim().toLowerCase();
  if (explicit === 'false' || explicit === '0' || explicit === 'disable') {
    return false;
  }
  if (explicit === 'true' || explicit === '1' || explicit === 'require') {
    return { rejectUnauthorized: false };
  }
  if (connectionString) {
    const lower = connectionString.toLowerCase();
    if (lower.includes('sslmode=disable')) {
      return false;
    }
    if (
      lower.includes('sslmode=require') ||
      lower.includes('render.com') ||
      lower.includes('neon.tech') ||
      lower.includes('supabase.co') ||
      lower.includes('supabase.com')
    ) {
      return { rejectUnauthorized: false };
    }
  }
  return false;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = process.env.DATABASE_URL?.trim();
    const ssl = resolveSslConfig(connectionString);

    if (connectionString) {
      global._postgresPool = new Pool({
        connectionString,
        ssl,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
        statement_timeout: 15000,
        query_timeout: 15000,
      });
    } else {
      const parsedPort = Number(process.env.SQL_PORT);
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        port: Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 5432,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        ssl,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
        statement_timeout: 15000,
        query_timeout: 15000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('SQL pool client error:', err instanceof Error ? err.message : 'Unknown DB error');
    });
  }
  return global._postgresPool;
};

export async function closePool(): Promise<void> {
  if (global._postgresPool) {
    try {
      await global._postgresPool.end();
    } catch (err) {
      console.error('Failed to close SQL pool:', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      global._postgresPool = undefined;
    }
  }
}

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
const hasSqlHostConfig = Boolean(process.env.SQL_HOST && process.env.SQL_DB_NAME && process.env.SQL_USER);

let db: DrizzleDb;
let dbMode: 'postgres' | 'local' = 'local';

if (hasDatabaseUrl || hasSqlHostConfig) {
  try {
    const pool = createPool();
    db = drizzle(pool, { schema });
    dbMode = 'postgres';
  } catch {
    console.warn('[Storage] Database connection unavailable — using local persistent storage (.data/store-db.json)');
    db = createInMemoryDrizzleMock();
    dbMode = 'local';
  }
} else {
  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[Storage] Neither DATABASE_URL nor SQL_HOST is configured in production — falling back to local file storage (.data/store-db.json). Configure PostgreSQL on Render for durable persistence across deploys.',
    );
  } else {
    console.warn('[Storage] DATABASE_URL / SQL_HOST not configured — using local persistent storage (.data/store-db.json)');
  }
  db = createInMemoryDrizzleMock();
  dbMode = 'local';
}

export { db, dbMode };
