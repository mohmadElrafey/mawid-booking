# Mawid (موعد)

**Live demo:** https://mawid-bookings.vercel.app

Booking for salons and football pitches, where one hour can never be sold twice.

![Twenty simultaneous requests for one haircut: one booked, nineteen refused](docs/screenshot.webp)

Small businesses in Egypt take bookings by phone and chat. Two people get the same hour, gaps of twenty minutes stay empty, and nobody is told when a full day opens up. Mawid handles that with one scheduling engine and two very different businesses on top of it: a barbershop (services of different length, four barbers, breaks, a buffer between customers) and a football centre (four pitches, 60 or 90 minutes, an evening price, open until 2 AM).

## What it does

- `/` opens a private demo with the customer's page and the owner's day side by side on one time scale. Book on the left and the block crosses into the calendar on the right.
- **Try to double-book it** sends 20 real requests for the same slot from your browser and shows every answer with its time. One is booked, 19 are refused.
- **Customer**: service, barber or "anyone", day, time, name. Times that cannot be booked say why. A private link reschedules, cancels (the server enforces the deadline) and downloads an `.ics` file. A full day has a waiting list, and a cancellation is offered to the next person for 15 minutes.
- **Owner**: drag to move or resize, or use the keyboard or a form. Conflicts are refused by the server and the block goes back with the reason. Also walk-ins, blocked time, arrived and no-show, day totals, gaps worth filling, hours, breaks and buffer.
- English and Arabic, with real right-to-left layout.

## Architecture

```
src/domain     Pure scheduling: time zone, intervals, availability, pricing, waiting list, totals, seed data
src/server     Use cases, validation, rate limits
  store/       One interface, two drivers: Postgres and memory
src/features   booking (customer), calendar (owner), demo (both, side by side), manage (private link)
src/app        Pages and route handlers
src/i18n       English and Arabic text, Intl formatting
```

The domain has no framework or database imports. Opening hours are minutes from local midnight and may pass 24:00, so a pitch that closes at 02:00 belongs to the evening it started. Bookings are instants. That keeps the 23 and 25 hour days of Cairo's clock changes correct: the repeated hour can be sold twice, because it happens twice, and it is labelled.

## Decisions

**The database refuses the overlap, not the application.** Checking and then inserting leaves a window between the two. Each booking holds a range that includes its buffer, and a GiST exclusion constraint rejects any second active range on the same barber or pitch:

```sql
EXCLUDE USING gist (
  sandbox_id WITH =, business WITH =, resource_id WITH =,
  tstzrange(starts_at, hold_until) WITH &&
) WHERE (status IN ('booked', 'arrived', 'offered'))
```

The cost is a dependency on Postgres with `btree_gist`. The buffer is also stored with each booking, so changing it affects new bookings only. The memory driver serialises writes per resource instead, and the same contract tests run against both.

**Polling, not sockets.** Open pages ask for the state every two seconds with an ETag, stop when the tab is hidden and back off on errors. It fits serverless hosting with no extra service. The cost is up to two seconds of delay between two devices; inside one page the change is immediate.

**Every visitor gets a separate copy.** A demo has an unguessable id, survives a reload and expires after 24 hours; expired copies are deleted when the next one is created. Nobody sees another visitor's edits, at the cost of seeding a week of data per visit.

## Run it

Node 20.9 or newer.

```
npm install
npm run dev        # http://localhost:4104, data in memory
npm run check      # types, lint, tests
npm run build && npm start
```

| Variable | Use |
| --- | --- |
| `DATABASE_URL` | Postgres. Required in production. Tables are created on first use, prefixed `mawid_`. |
| `ALLOW_MEMORY_STORE` | `1` allows memory in production, for a single instance only. |
| `NEXT_PUBLIC_SITE_URL` | Absolute address for social preview images. Set it before building. |

Tests run the Postgres driver on PGlite, which has a single connection. To race real parallel connections as well, point `TEST_DATABASE_URL` at a server where the user may create databases; each suite makes its own and drops it.

## What is simulated

- Both businesses, all names and all bookings are invented.
- The owner's page has no sign-in. Anyone with a demo's link can open it. A real product needs accounts here.
- No messages or payments are sent. Waiting list offers appear on the customer's page.
- Over HTTP/1.1, as on localhost, a browser opens about six connections at a time, so the 20 requests leave together but reach the server in small groups. The parallel case is covered by the tests.
