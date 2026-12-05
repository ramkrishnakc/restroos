import type { ClientSession, Connection } from 'mongoose';

export type TxSession = ClientSession | undefined;

export function sessionOpts(session?: ClientSession): { session: ClientSession } | Record<string, never> {
  return session ? { session } : {};
}

function isStandaloneTopologyError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || '');
  const code = (err as { code?: number })?.code;
  return (
    code === 20 ||
    msg.includes('Transaction numbers are only allowed on a replica set member') ||
    msg.includes('does not support transactions')
  );
}

/**
 * Executes `work` inside a multi-document ACID MongoDB transaction using `withTransaction`.
 * If an external standalone MongoDB instance without replica set support is configured via MONGODB_URI,
 * gracefully falls back to sequential execution rather than failing hard.
 */
export async function runInTransaction<T>(
  connection: Connection,
  work: (session: ClientSession | undefined) => Promise<T>
): Promise<T> {
  let session: ClientSession | null = null;
  try {
    session = await connection.startSession();
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session ?? undefined);
    });
    return result;
  } catch (err) {
    if (isStandaloneTopologyError(err)) {
      return await work(undefined);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}
