'use client'

import { useEffect, useState } from 'react'
import type { Instant } from '@/domain/types'

const TICK_MS = 15_000

/** The server's clock, ticking locally. Starts at the rendered value so that hydration matches. */
export function useNow(serverNow: Instant): Instant {
  const [now, setNow] = useState(serverNow)
  useEffect(() => {
    const offset = serverNow - Date.now()
    const timer = setInterval(() => setNow(Date.now() + offset), TICK_MS)
    return () => clearInterval(timer)
  }, [serverNow])
  return Math.max(now, serverNow)
}
