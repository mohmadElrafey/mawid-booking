import { createHash, randomBytes } from 'node:crypto'

/** 128 bits: enough that a sandbox id or a private link cannot be guessed. */
export const newId = () => randomBytes(16).toString('base64url')

export const ID_PATTERN = /^[\w-]{22}$/

/** Addresses are only ever stored hashed, and only for rate limits. */
export const hashAddress = (address: string) => createHash('sha256').update(`mawid:${address}`).digest('base64url').slice(0, 22)
