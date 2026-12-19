import { Pool, QueryResultRow } from 'pg';

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export const query = <T extends QueryResultRow = any>(
  text: string,
  params?: any[]
) => {
  return pool.query<T>(text, params);
};