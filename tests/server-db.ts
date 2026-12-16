import { Pool } from 'pg'
import type { Sql } from '@/server/store/postgres'

/** Set to run the storage tests against a real server as well, where requests truly run in parallel. */
export const SERVER_URL = process.env.TEST_DATABASE_URL

export const toSql = (pool: Pool): Sql => ({
  query: async (text, params) => (await pool.query(text, params)).rows,
  exec: async (text) => void (await pool.query(text)),
})

/** A database of its own for one test file, dropped afterwards. */
export async function temporaryDatabase(url: string): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `mawid_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
  const admin = new Pool({ connectionString: url, max: 1 })
  await admin.query(`CREATE DATABASE ${name}`)
  const address = new URL(url)
  address.pathname = `/${name}`
  return {
    url: address.href,
    drop: async () => {
      await admin.query(`DROP DATABASE ${name}`)
      await admin.end()
    },
  }
}
