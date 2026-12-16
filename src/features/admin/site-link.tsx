'use client'

import type { BusinessId } from '@/domain/types'
import { OpenIcon } from '@/features/shared/icons'
import { useAdminText } from './fields'

/** In a new tab, so that an unsaved change here is not left behind. */
export function SiteLink({ businessId }: { businessId: BusinessId }) {
  const a = useAdminText()
  return (
    <a className="bar-link" href={businessId === 'barber' ? '/' : `/?business=${businessId}`} target="_blank" rel="noopener">
      {a.openSite}
      <OpenIcon />
    </a>
  )
}
