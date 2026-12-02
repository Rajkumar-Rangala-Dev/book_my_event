# Book My Event

Booking platform for verified Christian singers and musicians in Andhra Pradesh and Telangana.
Product requirements: [docs/PRD.md](docs/PRD.md).

| Part | Stack | Folder |
|---|---|---|
| API + admin panel | Python 3.12, Django 5.2, Django REST Framework, PostgreSQL 16, Celery + Redis | `backend/` |
| Web app | Next.js 16 (React 19, TypeScript), Tailwind CSS 4, Leaflet maps | `web/` |
| Mobile (Phase 2) | Flutter, same API | — |

Screenshots: [hero](docs/screenshots/hero.png), [flowing staff](docs/screenshots/staff.png), [home](docs/screenshots/home.png), [artist discovery](docs/screenshots/artist-discovery.png), [artist profile](docs/screenshots/artist-profile.png), [booking price](docs/screenshots/booking-price.png), [booking detail](docs/screenshots/booking-detail.png), [mobile](docs/screenshots/mobile-home-top.png).

## Singers, musicians and multi-artist bookings

- **Sections:** `/singers` (solo singers, worship leaders, duets, choirs, bands) and `/musicians` (keyboard, octapad, drums, guitar, bass, violin, flute, tabla).
- **Cart:** customers add a singer, then add-on musicians (up to 8 artists), from profiles or the checkout's "Add musicians" list. The cart is stored on the device.
- **Checkout (`/checkout`):** one date and venue for everyone. `POST /api/v1/orders/quote` prices every artist, including travel from each artist's base, and reports any artist who is not free. The customer chooses **Pay advance** (30% of each artist's total) or **Pay full amount**.
- **Order (`POST /api/v1/orders/`):** holds every artist together, all or nothing, for 15 minutes, then takes one payment. Each artist still has their own booking: they accept or decline separately, the event is verified per booking, and if one declines only their share is refunded. `/orders/<id>` shows the whole line-up; customers can cancel everything or one artist.
- **Profiles:** a Demo section first (singing or playing demo: uploaded videos up to 60 MB, YouTube/Vimeo links, audio), then career highlights: years of experience, biggest event and audience, performed with, achievements. Artists edit these in the studio; admins see them under **Career highlights**.

## Design system

"The musician's notebook": warm paper (`#F3ECDF`) with a fibre grain, ink (`#1C1814`), and one accent, Kalamkari madder red (`#A23B2A`), for stamps, featured artists and the main call to action. Headings use Fraunces, body text Inter, labels and prices Courier Prime, margin notes Kalam (Latin) and Timmana (Telugu). Buttons and boxes use hard offset shadows; photos are printed in monochrome with a halftone screen (`.print`, `.halftone`). Design tokens and component classes (`btn-primary`, `card`, `card-featured`, `stamp`, `input`, etc.) live in `web/src/app/globals.css`.
- **Doodles** (`web/src/components/doodles/`): pen drawings of a veena, harmonium, tabla, dholak, tambourine, bansuri, mic, guitar, keyboard, hymn book and choir, plus the St Thomas cross on a lotus, a Kalamkari buta and a diya. They were generated with the image API, traced to SVG in `web/public/doodles` (`name.svg` fine, `name-bold.svg` for small sizes) and are painted through a CSS mask, so they take the text colour. `InkFilters` adds the pen wobble (`#ink-rough`) and a stop-motion "line boil" (`#ink-boil`, off for reduced motion). To replace a drawing, overwrite both SVG files and update its aspect ratio in `Doodles.tsx`.
- **SargamLine**: Mayamalavagowla written in Carnatic notation (Telugu swaras, octave dots, slurs, `|` and `||` tala bars), drawn in steps as you scroll. Used on the home page; the older `StaffRibbon` remains on other pages.

- **The Flow of Music** (`web/src/components/animation/StaffRibbon.tsx`): a flowing five-line staff with a treble clef, quarter and eighth notes, beamed pairs and a sharp, drawn in SVG with the Noto Music font (OFL). The staff undulates gently, notes sit on lines and spaces, tilt with the curve, and travel along the staff over time and as you scroll. It appears in the hero, between homepage sections, in the "For artists" section, on How it works, Become an artist and the sign-in panel. Notation is white on dark sections and black on light ones, never gold. It pauses when off-screen and stays still for visitors who prefer reduced motion.
- **Motion:** Framer Motion (`motion` package) for scroll reveals, page panels, the mobile filter sheet and the gallery lightbox.
- **Forms:** React Hook Form and Zod on sign-in and the booking flow (`web/src/lib/schemas.ts`). The API validates again.
- **Icons:** Lucide outline icons. Social icons in the footer are simple custom outlines because Lucide no longer ships brand logos.
- **Featured artists:** tick **Is featured** on an artist profile in the admin. Featured artists get the gold card and badge and lead the default sort.
- **Photos:** AI-generated placeholders of fictional South Indian Christian events in `web/public/images` (see `CREDITS.md`). Replace them with real, consented photos before launch.
- **Saved artists** are stored in the browser on the device; there is no server-side favourites API yet.
- Set `NEXT_PUBLIC_SUPPORT_EMAIL` and `NEXT_PUBLIC_SUPPORT_PHONE` for the footer and support page.

## How the booking engine works

1. **Quote.** Package price + travel (per km from the artist's base, round trip, beyond a free radius) + overnight stay for long trips + service fee. Price is locked once booked.
2. **Hold.** Tapping Book reserves the artist's time for 15 minutes while the customer pays the advance (30%).
3. **Pending.** After the advance, two things run in parallel: admin verifies the event (customer KYC, phone call, venue, local contact) and the artist accepts or declines. Both have 24-hour deadlines.
4. **Confirmed.** Contact details unlock. Balance is due 48 hours before the event (7 days for out-of-state).
5. **Event day.** Artist checks in by GPS at the venue. Customer confirms completion (auto-completes after 48 hours). Payout is created after 24 hours, minus 10% commission and any penalties owed.

**No double booking.** Every claim on an artist's time (hold, booking, manual block) is a row in `SlotReservation`. A PostgreSQL exclusion constraint rejects overlapping active rows for the same artist, so two customers can never hold the same time, even on different servers in the same millisecond. Reserved time includes travel time and the artist's buffer. A test fires 10 parallel bookings and asserts exactly one succeeds.

**Cancellations.** Customers cancel free until 72 hours before. Within 72 hours (or if the balance is not paid) the advance is kept as a fee, 70% to the artist. Artist cancellations within 72 hours cost 20% of the fee (50% within 24 hours, up to 100% for a no-show, capped at ₹25,000), taken from the deposit or future payouts, plus a strike. Three strikes in 12 months suspend the account. All values are editable in the admin under **Policy settings**.

**Out-of-state events** are request-only: the customer submits a request, admin verifies it, sets the artist, package, travel and stay, and issues a quote that the customer accepts.

## Run locally

Requirements: Docker Desktop, Python 3.10+, Node 20+.

```powershell
# 1. Database and Redis (Redis is mapped to port 6380)
docker compose up -d db redis

# 2. API
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
copy .env.example .env          # then set SECRET_KEY to a long random string
.\.venv\Scripts\python manage.py migrate
.\.venv\Scripts\python manage.py seed_districts
.\.venv\Scripts\python manage.py seed_demo --admin-password "choose-a-password"
.\.venv\Scripts\python manage.py runserver

# 3. Background jobs (separate terminals; needed for hold expiry, deadlines, reminders, payouts)
.\.venv\Scripts\celery -A config worker -l info --pool=solo
.\.venv\Scripts\celery -A config beat -l info

# 4. Web
cd ..\web
copy .env.example .env.local
npm install
npm run dev                      # http://localhost:3000
```

- Admin panel: http://localhost:8000/admin
- API docs (Swagger): http://localhost:8000/api/v1/docs

### Demo accounts (created by `seed_demo`)

| Role | Phone | Notes |
|---|---|---|
| Admin | +91 90000 00001 | Password set by `--admin-password` |
| Customer | +91 90000 00002 | KYC already approved |
| Artists | +91 90000 00010 to 00015 | Six verified demo artists |

Login uses phone OTP. In development (`OTP_DEBUG_ECHO=True`) the code is shown on the login screen and printed in the API log. Payments use a fake gateway (`PAYMENT_PROVIDER=fake`) that completes instantly; it refuses to run when `DEBUG=False`.

## Admin workflows

| Task | Where |
|---|---|
| Approve artists | **Artist profiles** → open profile, check ID document, reference, audition → action *Approve and publish* |
| Approve customers | **Customer verifications** → open, check document → action *Approve KYC* |
| Verify events | **Event verifications** (sorted by deadline, overdue flagged) → tick checklist → save → action *Approve event* |
| Out-of-state requests | **Event requests** → set artist, package, travel, stay, venue pin → action *Issue quote* |
| No-shows | **Bookings** → filter *No-show reported* → *confirm* or *reject* |
| Disputes | **Disputes** → choose resolution and refund → save → *Apply saved resolution* |
| Payouts | **Payouts** → transfer by bank/UPI → enter reference → *Mark as paid* |
| Deposit Phase A | **Artist profiles** → select artists → *Require security deposit* |
| Deposit Phase B | **Policy settings** → `deposit_phase_b_date` (all artists must hold a deposit from that date) |
| Waive a penalty | **Penalties** → enter reason → *Waive* (refunds the deposit and voids the strike) |

## Tests

```powershell
cd backend
.\.venv\Scripts\python manage.py test apps        # 24 tests incl. concurrency; needs Postgres running
.\.venv\Scripts\python scripts\smoke_test.py      # end-to-end over HTTP against a running dev API

cd ..\web
npx tsc --noEmit; npx eslint src --max-warnings 0; npm run build
```

## Deploy to production

Both services ship as Docker images (`backend/Dockerfile`, `web/Dockerfile`). `docker compose --profile full up` runs the full stack, but for production use managed services where possible:

- **Database:** managed PostgreSQL 16 (e.g. AWS RDS, Mumbai region), daily backups. The `btree_gist` extension must be allowed (the first migration creates it).
- **Redis:** managed Redis for Celery and cache.
- **API:** the image runs migrations then Gunicorn on port 8000. Run one `worker` and exactly one `beat` container from the same image.
- **Web:** `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL` are baked in at build time, so build the image per environment.
- **HTTPS:** terminate TLS at a load balancer or reverse proxy that sets `X-Forwarded-Proto`.

Required API settings for production (`backend/.env.example` lists all):

| Variable | Value |
|---|---|
| `DEBUG` | `False` |
| `SECRET_KEY` | long random string, kept in a secrets manager |
| `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `FRONTEND_URL` | your domains |
| `DATABASE_URL`, `REDIS_URL` | managed services |
| `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | from the Razorpay dashboard; point the webhook to `/api/v1/webhooks/razorpay` for `payment.captured`, `order.paid`, `refund.processed` |
| `SMS_PROVIDER=msg91` + MSG91 keys and DLT-approved template IDs | OTP and notifications |
| `MAPS_PROVIDER=google`, `GOOGLE_MAPS_API_KEY` | real road distances (otherwise straight-line × 1.3 estimate) |
| `SENTRY_DSN` | error tracking |
| `OTP_DEBUG_ECHO` | unset or `False` |

`python manage.py check --deploy` passes with these settings.

## Known gaps before launch

These are not built yet, or need a decision or a third-party account:

1. **Media files in production.** Django does not serve `/media/` (artist photos, audio) when `DEBUG=False`. Put it behind a CDN or object storage (S3 + `django-storages`), or serve the media volume from the reverse proxy. KYC files are in a separate private folder and only reachable through the staff-only admin link.
2. **Automatic KYC.** ID documents are uploaded and reviewed by staff. Integration with a DigiLocker/Aadhaar KYC provider is not built.
3. **Automatic payouts.** Payouts are calculated automatically but transferred manually and marked paid in the admin. Razorpay Route or RazorpayX can automate this.
4. **Notifications.** In-app and SMS only. WhatsApp and email notifications are Phase 1.1. SMS in India needs DLT registration of templates.
5. **Telugu.** Navigation, home page and booking steps are translated, and SMS templates are in Telugu. Other screens are English only for now.
6. **Legal.** The cancellation policy, artist agreement and privacy text in `/policies` are drafts. A lawyer and CA should review them, along with GST, TDS and payment-aggregator obligations.
7. **Penalty recipient.** Artist penalties currently go to the platform. If customers should be compensated, that rule still needs to be decided (PRD section 15).
