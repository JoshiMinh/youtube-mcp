import { Pool, type PoolClient } from "pg";
let pool: Pool;
export function db() {
  return (pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  }));
}
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function owned<T>(
  userId: string,
  fn: (client: PoolClient) => Promise<T>,
) {
  return transaction(async (client) => {
    await client.query("SELECT set_config('app.user_id',$1,true)", [userId]);
    return fn(client);
  });
}
