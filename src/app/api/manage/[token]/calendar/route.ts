import { BUSINESSES, findResource, findService } from '@/domain/catalog'
import { toIcs } from '@/domain/ics'
import { dictionary, listed, toLanguage } from '@/i18n'
import { readBooking } from '@/server/bookings'
import { getDeps } from '@/server/deps'
import { assertId, NO_STORE, route } from '@/server/http'

export const GET = route<{ token: string }>(async (request, { token }) => {
  const lang = toLanguage(new URL(request.url).searchParams.get('lang'))
  const { entry } = await readBooking(getDeps(), assertId(token))
  const business = BUSINESSES[entry.business]
  const service = findService(business, entry.serviceId ?? '')
  const resource = findResource(business, entry.resourceId)
  const file = toIcs({
    uid: entry.id,
    start: entry.start,
    end: entry.end,
    createdAt: entry.createdAt,
    title: `${business.name[lang]}: ${listed(lang, service?.name[lang], resource?.name[lang])}`,
    location: listed(lang, business.name[lang], business.tagline[lang]),
    description: dictionary(lang).manage.calendarNote,
    cancelled: entry.status === 'cancelled',
  })
  return new Response(file, {
    headers: {
      ...NO_STORE,
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="booking.ics"',
    },
  })
})
