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
- **Dashboard** (`/admin`, one password): the site owner edits both businesses. Names, services and prices, barbers and pitches with their shifts, breaks and rates, default opening hours, peak hours, buffer and booking rules, in both languages. Items can be added, hidden, reordered and deleted. Edits stay a draft until **Save and publish**, then open pages show them within seconds, without a reload. The original data can be restored at any time.
- English and Arabic, with real right-to-left layout.

## Architecture

```
src/domain     Pure scheduling: time zone, intervals, availability, pricing, waiting list, totals,
               seed data, the original content of both businesses
src/server     Use cases, validation, rate limits
  admin/       Dashboard session and access checks
  store/       One interface, two drivers: Postgres and memory
src/features   booking (customer), calendar (owner), demo (both, side by side), manage (private link),
               admin (dashboard)
src/lib        Limits and input rules that the browser and the server share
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

**Polling, not sockets.** Open pages ask for the state every two seconds, stop when the tab is hidden and back off on errors. The ETag holds two versions, the demo's and the published content's, so a poll with no news costs one small query and no body. It fits serverless hosting with no extra service. The cost is up to two seconds of delay between two devices; inside one page the change is immediate.

**Every visitor gets a separate copy.** A demo has an unguessable id, survives a reload and expires after 24 hours; expired copies are deleted when the next one is created. Nobody sees another visitor's edits, at the cost of seeding a week of data per visit. Another site that loads the page as an image or a frame is refused, so it cannot create demos through its visitors.

**Published content is one document, shared by every demo.** It is a single versioned JSON row, checked against a schema when it is saved and again when it is read. A save names the version it started from, so a second tab cannot overwrite the first one's work without a warning. Demos read the current content instead of a copy, which is what makes an edit reach pages that are already open:

- A booking keeps the length, price and time it was made with. If its service or barber is hidden or deleted, the booking still shows the name, and the calendar keeps that column with "no new bookings". Names of deleted items are kept for 24 hours, as long as any demo that could use them.
- New bookings are always checked against the current content. A page that still shows a removed service gets a clear refusal, then the new list.
- A demo follows the published hours and buffer until its visitor saves their own.
- With nothing published, or a document that no longer fits the schema, the site shows the original data from the code. If the database cannot be reached, the page still opens with the original data and says the connection is lost; booking waits for the database.

**The dashboard has one password and no accounts.** The session is a signed `HttpOnly`, `SameSite=Strict` cookie that lasts 7 days. Each write checks the session and the `Origin` header on the server. Sign-in allows 8 tries per address and 60 in total every 10 minutes. The cost of the total limit is that someone who uses it up locks sign-in for everyone until the 10 minutes pass; open sessions keep working.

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
| `ADMIN_PASSWORD` | Password for `/admin`, 12 characters or more. |
| `SESSION_SECRET` | Signs the dashboard session, 32 characters or more (`openssl rand -base64 32`). |
| `NEXT_PUBLIC_SITE_URL` | Absolute address for social preview images. Set it before building. |

`/admin` stays closed until both of its variables are set. There is no default password, also not in development. Changing either value signs everyone out.

Tests run the Postgres driver on PGlite, which has a single connection. To race real parallel connections as well, point `TEST_DATABASE_URL` at a server where the user may create databases; each suite makes its own and drops it.

## What is simulated

- Both businesses, all names and all bookings are invented.
- The owner's page inside a demo has no sign-in. Anyone with the demo's link can open it. A real product needs accounts here. `/admin` is separate, and does need its password.
- No messages or payments are sent. Waiting list offers appear on the customer's page.
- Over HTTP/1.1, as on localhost, a browser opens about six connections at a time, so the 20 requests leave together but reach the server in small groups. The parallel case is covered by the tests.
