import pg from 'pg';
import { config } from '../config/env.js';

export function createPool(connectionString = config.databaseUrl) {
  const pool = new pg.Pool({ connectionString });
  pool.on('error', (error) => {
    console.error('Unexpected database pool error:', error);
  });
  return pool;
}

export const pool = createPool();
