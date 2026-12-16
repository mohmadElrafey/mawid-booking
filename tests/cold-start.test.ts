import { Pool } from 'pg'
import { describe, expect, it } from 'vitest'
import { PostgresStore } from '@/server/store/postgres'
import { SERVER_URL, temporaryDatabase, toSql } from './server-db'

describe.skipIf(!SERVER_URL)('many instances starting at once', () => {
  it('creates the schema once, without errors', async () => {
    const database = await temporaryDatabase(SERVER_URL!)
    const pools = Array.from({ length: 12 }, () => new Pool({ connectionString: database.url, max: 1 }))
    const peeks = pools.map((pool) => new PostgresStore(toSql(pool)).peek('nobody', Date.now()))
    const results = await Promise.allSettled(peeks)
    await Promise.all(pools.map((pool) => pool.end()))
    await database.drop()
    expect(results).toEqual(pools.map(() => ({ status: 'fulfilled', value: null })))
  })
})
