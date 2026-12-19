import { Pool, QueryResultRow, types } from 'pg';

types.setTypeParser(types.builtins.TIMESTAMP, (value: string) => {
  return new Date(`${value.replace(' ', 'T')}Z`);
});

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export const query = <T extends QueryResultRow = any>(
  text: string,
  params?: any[]
) => {
  return pool.query<T>(text, params);
};