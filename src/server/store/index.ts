import { Pool } from 'pg'
import { MemoryStore } from './memory'
import { PostgresStore, type Sql } from './postgres'
import type { Store } from './types'

export class StoreNotConfiguredError extends Error {
  constructor() {
    super(
      'Mawid has no storage. Set DATABASE_URL to a Postgres database (a Neon pooled URL works), ' +
        'or set ALLOW_MEMORY_STORE=1 to keep data in the memory of a single instance.',
    )
  }
}

function pooledSql(connectionString: string): Sql {
  const pool = new Pool({ connectionString, max: 10, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000 })
  // An idle connection dropped by the server must not take the process down; the next query opens a new one.
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message))
  return {
    query: async (text, params) => (await pool.query(text, params)).rows,
    exec: async (text) => {
      await pool.query(text)
    },
  }
}

function createStore(): Store {
  const url = process.env.DATABASE_URL
  if (url) return new PostgresStore(pooledSql(url))
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_MEMORY_STORE !== '1') throw new StoreNotConfiguredError()
  return new MemoryStore()
}

// Kept on globalThis because pages and route handlers may load separate copies of this module.
const holder = globalThis as typeof globalThis & { mawidStore?: Store }

export function getStore(): Store {
  return (holder.mawidStore ??= createStore())
}
