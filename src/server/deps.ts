import { newId } from './ids'
import type { Deps } from './sandbox'
import { getStore } from './store'

export const getDeps = (): Deps => ({ store: getStore(), now: Date.now, newId })
