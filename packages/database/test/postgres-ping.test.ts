import net from 'node:net';

import { describe, expect, it } from 'vitest';

import { createDatabase, type DatabaseHandle } from '../src/client';

/**
 * The `postgres` driver branch of `createDatabase` must round-trip `ping()` over its own
 * connection.
 *
 * A previous revision called the PGlite handle from the postgres branch (`pgliteDb.execute`) — a
 * variable that is only declared in the *other* branch — so `ping()` threw a `ReferenceError`
 * before any socket was touched and `GET /health/ready` answered 503 on every real PostgreSQL
 * deployment. The CI `database` job never caught it because it only runs the CLI (migrate/status/
 * reset), none of which call `ping()`.
 *
 * There is no PostgreSQL server in unit tests, so this file stands up a minimal wire-protocol stub
 * on a loopback socket: enough of the protocol for `postgres.js` to connect, send `select 1`, and
 * receive a one-row answer. The test asserts the query actually crossed the socket, which is the
 * property the old code did not have.
 */

/** Build one PostgreSQL front-end message: type byte, int32 length (including itself), body. */
function message(type: string, body: Buffer): Buffer {
  const framed = Buffer.alloc(5 + body.length);
  framed.write(type, 0, 'ascii');
  framed.writeInt32BE(body.length + 4, 1);
  body.copy(framed, 5);
  return framed;
}

const cstring = (text: string) => Buffer.from(`${text}\0`, 'utf8');

/** A ParameterStatus body: each part followed by a NUL terminator. */
const parameterStatus = (key: string, value: string) =>
  message('S', Buffer.concat([cstring(key), cstring(value)]));

/** RowDescription for a single `int4` column named `?column?`. */
function rowDescription(): Buffer {
  const field = Buffer.concat([
    cstring('?column?'),
    // Table OID, column attribute, type OID (23 = int4), type size, type modifier, format (0 = text).
    Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 23, 0, 4, 255, 255, 255, 255, 0, 0]),
  ]);
  const count = Buffer.alloc(2);
  count.writeInt16BE(1, 0);
  return message('T', Buffer.concat([count, field]));
}

/** DataRow carrying the text value `1`. */
function dataRow(): Buffer {
  const body = Buffer.alloc(2 + 4 + 1);
  body.writeInt16BE(1, 0);
  body.writeInt32BE(1, 2);
  body.write('1', 6, 'ascii');
  return message('D', body);
}

const commandComplete = () => message('C', cstring('SELECT 1'));
const readyForQuery = () => message('Z', Buffer.from('I', 'ascii'));

interface StubServer {
  port: number;
  queries: string[];
  close: () => Promise<void>;
}

async function startStub(): Promise<StubServer> {
  const queries: string[] = [];
  const sockets = new Set<net.Socket>();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => sockets.delete(socket));

    let buffer = Buffer.alloc(0);
    let started = false;

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);

      if (!started) {
        if (buffer.length < 4) return;
        const length = buffer.readInt32BE(0);
        if (buffer.length < length) return;
        buffer = buffer.subarray(length);
        started = true;
        socket.write(
          Buffer.concat([
            message('R', Buffer.from([0, 0, 0, 0])),
            parameterStatus('server_version', '16.0'),
            parameterStatus('client_encoding', 'UTF8'),
            parameterStatus('standard_conforming_strings', 'on'),
            parameterStatus('integer_datetimes', 'on'),
            message('K', Buffer.from([0, 0, 0, 1, 0, 0, 0, 2])),
            readyForQuery(),
          ]),
        );
      }

      // Every front-end message after startup: type byte + int32 length including itself + body.
      while (buffer.length >= 5) {
        const type = String.fromCharCode(buffer[0]!);
        const length = buffer.readInt32BE(1);
        if (buffer.length < 1 + length) break;
        const body = buffer.subarray(5, 1 + length);
        buffer = buffer.subarray(1 + length);

        if (type === 'Q') {
          queries.push(body.toString('utf8').replace(/\0+$/, ''));
          socket.write(
            Buffer.concat([rowDescription(), dataRow(), commandComplete(), readyForQuery()]),
          );
        } else if (type === 'X') {
          socket.end();
        } else if (type === 'P') {
          // Parse: answer with ParseComplete, Bind: BindComplete, Execute: the rows.
          socket.write(message('1', Buffer.alloc(0)));
        } else if (type === 'B') {
          socket.write(message('2', Buffer.alloc(0)));
        } else if (type === 'D') {
          socket.write(message('n', Buffer.alloc(0)));
        } else if (type === 'S') {
          socket.write(readyForQuery());
        }
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as net.AddressInfo;

  return {
    port: address.port,
    queries,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

const postgresConfig = (port: number) => ({
  driver: 'postgres' as const,
  url: `postgres://user:pass@127.0.0.1:${port}/restaurant`,
  dataDir: undefined,
  maxConnections: 1,
  ssl: false,
});

describe('postgres driver ping', () => {
  it('round-trips a query over the driver it was built with', async () => {
    const stub = await startStub();
    let handle: DatabaseHandle | null = null;
    try {
      handle = await createDatabase(postgresConfig(stub.port));

      await expect(handle.ping()).resolves.toBeUndefined();

      // The ping must have crossed the socket as real SQL — the bug this guards against threw
      // before any network traffic happened.
      expect(stub.queries.join(' ')).toContain('select 1');
    } finally {
      await handle?.close().catch(() => undefined);
      await stub.close();
    }
  });

  it('rejects when the server cannot be reached, rather than reporting readiness', async () => {
    // Port 1 on loopback refuses connections: ping must surface the failure, not swallow it.
    const handle = await createDatabase(postgresConfig(1));
    try {
      await expect(handle.ping()).rejects.toThrow();
    } finally {
      await handle.close().catch(() => undefined);
    }
  });
});
