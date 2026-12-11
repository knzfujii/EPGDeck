import { createClient, Client } from '@libsql/client';
import { drizzle as drizzleLibSql, LibSQLDatabase } from 'drizzle-orm/libsql';
import { drizzle as drizzleMysql2, MySql2Database } from 'drizzle-orm/mysql2';
import * as mysql from 'mysql2/promise';
import * as path from 'node:path';
import IConfigFile from '../model/IConfigFile.js';
import * as mysqlSchema from './schema/mysql/index.js';
import * as sqliteSchema from './schema/sqlite/index.js';
const __dirname = import.meta.dirname;

export type DrizzleSqliteDB = LibSQLDatabase<typeof sqliteSchema>;
export type DrizzleMysqlDB = MySql2Database<typeof mysqlSchema>;

export type DrizzleDB =
    | {
          type: 'sqlite';
          db: DrizzleSqliteDB;
          rawClient: Client;
          schema: typeof sqliteSchema;
      }
    | {
          type: 'mysql';
          db: DrizzleMysqlDB;
          pool: mysql.Pool;
          schema: typeof mysqlSchema;
      };

export function createDrizzleClient(config: IConfigFile, customDbPath?: string): DrizzleDB {
    if (config.database.type === 'sqlite') {
        const appRootPath = path.join(__dirname, '..', '..');
        const defaultDbPath =
            process.env.NODE_ENV === 'test'
                ? path.join(appRootPath, 'data', 'test_e2e.db')
                : path.join(appRootPath, 'data', 'database.db');
        const configuredDbPath = process.env.NODE_ENV !== 'test' ? config.database.path : undefined;
        const dbPath = customDbPath || process.env.EPGDECK_DB_PATH || configuredDbPath || defaultDbPath;
        const client = createClient({
            url: `file:${dbPath}`,
            timeout: 10000,
        });

        const db = drizzleLibSql(client, { schema: sqliteSchema });
        return {
            type: 'sqlite',
            db,
            rawClient: client,
            schema: sqliteSchema,
        };
    } else if (config.database.type === 'mysql' && config.database.mysql) {
        const mysqlConfig = config.database.mysql;
        const sslOption = mysqlConfig.ssl === true ? {} : mysqlConfig.ssl === false ? undefined : mysqlConfig.ssl;
        const pool = mysql.createPool({
            host: mysqlConfig.host,
            port: mysqlConfig.port,
            user: mysqlConfig.user,
            password: mysqlConfig.password,
            database: mysqlConfig.database,
            charset: 'utf8mb4',
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0,
            allowPublicKeyRetrieval: mysqlConfig.allowPublicKeyRetrieval ?? true,
            ...(sslOption !== undefined ? { ssl: sslOption } : {}),
        });
        const db = drizzleMysql2(pool, { schema: mysqlSchema, mode: 'default' });
        return {
            type: 'mysql',
            db,
            pool,
            schema: mysqlSchema,
        };
    }

    throw new Error(`Unsupported dbtype: ${config.database.type}`);
}
