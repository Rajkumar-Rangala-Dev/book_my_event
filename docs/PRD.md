# Book My Event — Product Requirements Document

| Field | Value |
|---|---|
| Version | 0.3 (draft): launch decisions, booking engine, and tech stack added |
| Date | 11 Nov 2026 |
| Status | For review |
| Platforms | Python REST API + web app (Phase 1), Android and iOS apps on the same API (Phase 2) |

---

## 1. Summary

Book My Event is a marketplace where customers book **verified** singers and musicians for **Christian weddings and Christian events**. Bookings are open across **all of Andhra Pradesh and Telangana**. Events in other states are accepted **on request only**.

The platform verifies every artist, builds a portfolio for them, and **verifies every customer and every event** before an artist is committed. This protects artists from fake, unsafe, or unpaid events, whether the event is in-state or out-of-state.

Customers pay an **advance** when booking. Either side can cancel **free of charge up to 3 days before the event**. After that, cancellation fees and penalties apply. An artist can never be booked by two customers for overlapping times.

### 1.1 Positioning

| Dimension | Decision |
|---|---|
| Audience | Christian families, churches, pastors, ministries, and event organisers |
| Event types | Church weddings, engagements, receptions, gospel meetings and crusades, Christmas carols and Christmas programs, church anniversaries, baptism and dedication services, birthday and housewarming prayer meetings, memorial services, youth and worship nights |
| Artists | Telugu Christian singers, worship leaders, choirs, and accompanists (keyboard, drums, octapad, guitar, bass, tabla, violin, flute) and full worship bands |
| Languages | Telugu first, then English, Tamil, Hindi, Kannada |
| Coverage | **All districts of Andhra Pradesh and Telangana.** Travel charges are calculated and added to the booking. |
| Other states | Request-only. Travel and stay charges added. Same verification, plus extra checks (section 5.6). |
| Trust promise | Every artist on the platform has been verified by us and has **agreed to be listed**. Every customer and every event is verified before the artist is committed. |

### 1.2 Decisions made so far

| # | Topic | Decision |
|---|---|---|
| D1 | Market | AP and Telangana, all locations. INR. |
| D2 | Travel | Travel charges calculated separately and added to the booking total, for in-state and out-of-state events. |
| D3 | Out-of-state | Request-only, after verification. |
| D4 | Customer and event verification | Required for **every** booking, in-state and out-of-state. |
| D5 | Customer payment | Advance taken at the time of booking. |
| D6 | Artist deposit | Phased: deposits from an initial group of artists at launch, then from all remaining artists after 1–2 months (section 5.8). |
| D7 | Free cancellation | Up to **3 days (72 hours) before the event start**, no fee. |
| D8 | Backend | Python. REST API used by web, Android, and iOS. |
| D9 | Double booking | Not allowed. Two customers can never hold or book the same artist for overlapping times (section 9). |
| D10 | Cancellation fee | Charged to **customers** who cancel within 72 hours of the event (or miss the balance deadline). Artist late cancellations are handled by penalties and strikes (5.10). |
| D11 | Travel rate | Per-km rate applied to the distance from the **singer's base location**. The platform sets a default rate; admins can set a rate per artist. |
| D12 | Event scope | Christian events only. |
| D13 | Clients | Web: Next.js (React, TypeScript). Mobile (Phase 2): Flutter for Android and iOS. Music-themed, creative UI on every page. |

---

## 2. Idea validation

### 2.1 Verdict

The general model (book a singer online) is proven and crowded. The **niche** (Telugu Christian events in AP and Telangana, verified artists only) is not served by any dedicated platform found in a web search. That makes the idea stronger than a general artist marketplace:

- **Clear, reachable audience.** Christian communities are organised around churches and pastors, so word of mouth and church partnerships can bring customers at low cost.
- **Recurring demand.** Beyond weddings, churches hold regular events (Christmas season, anniversaries, gospel meetings, conventions), which gives repeat bookings from the same organisers.
- **Trust is the product.** Customers today find these artists through personal contacts or WhatsApp. A platform where every listed artist is verified and has consented to be listed, and every customer is verified too, solves a real problem on both sides.

Main concern: the niche is **smaller** than a general marketplace, so revenue depends on high booking volume during the wedding and Christmas seasons. Validate pricing and volume through interviews (section 13, Phase 0) before building everything.

A second concern: verifying **every** customer and event adds friction and staff workload. Keep in-state verification fast (target: within 24 hours) and make repeat customers and verified churches quicker to approve (section 5.4).

### 2.2 Evidence that demand exists

- Several Indian platforms already book singers and performers for events: [StarClinch](https://eliteai.tools/tool/starclinch/alternatives), [BookMySinger](https://champsignal.com/competitors/bookmysinger.com), [Tring](https://www.tring.co.in/brands/artist-booking-price-list), [Spotdiale](https://spotdiale.com/), and agency-style services such as [Magnevents](https://www.magnevents.in/), which bundle singers with sound equipment.
- Internationally, [GigSalad](https://help.gigsalad.com/article/48-using-gigsalad-to-book) and The Bash run the same model at scale. GigSalad holds the client's balance and pays the artist 1–2 business days after the event. Its default cancellation policy is a non-refundable deposit plus a refundable balance ([source](https://help.gigsalad.com/article/120-selecting-a-cancellation-policy)).
- Competitors operating for years is a positive signal: people pay for this.

### 2.3 Why existing platforms don't serve this niche

| Platform type | Examples | Gap for our audience |
|---|---|---|
| Celebrity and Bollywood booking | BookMySinger, [BookMyArtistIndia](https://www.bookmyartistindia.com/celebrity-singers/), Celewish | Focus on celebrities and mostly North Indian artists; prices far above typical church wedding budgets |
| General artist marketplaces | StarClinch, Spotdiale | No Christian or Telugu worship focus; no filters for repertoire like hymns or keerthanalu |
| Tollywood artist management | Eventraja | Film celebrities, not church singers |
| Local live-music and event companies | [Rhythm Republic](https://rhythmrepublic.in/) (Hyderabad, Vijayawada), event planners | Agency model with their own in-house artists; not a marketplace of independent singers |
| Christian artist booking | [FaithOnStage](https://www.faithonstage.com/) | Global and English-focused, not Telugu or local to AP/Telangana |

**Listing authenticity is a known problem.** On many aggregator sites, a customer cannot tell whether the artist actually joined the platform or whether the profile was copied from public sources. Our rule: an artist profile goes live only after the artist signs up personally, completes KYC, accepts the artist agreement, and passes verification.

### 2.4 Competitive gaps we can target

| Gap in the market | Our answer |
|---|---|
| Listings may be unverified or not linked to the real artist | Artist self-signup, KYC, signed artist agreement, and admin verification before going live |
| Quality varies | Audition (live or video), a "Verified" badge, and reviews from real bookings only |
| No platform for Telugu Christian events | Event types, repertoire, and language filters built for Christian events |
| Artists at risk at unknown or fake events | Every customer and event verified before the artist is committed |
| No-shows and last-minute cancellations | Advance payment, artist deposit, reliability score, and a replacement guarantee |
| Pricing and travel cost are opaque | Published package prices plus a calculated, itemised travel charge |

### 2.5 Risks and mitigations

| # | Risk | Why it matters | Mitigation |
|---|---|---|---|
| R1 | **"Penalty on next booking" can be avoided** | An artist who no-shows and never takes another booking pays nothing. | (a) Customer money held by the platform until after the event, so a no-show is never paid; (b) artist **security deposit** from which penalties are deducted; (c) shortfall deducted from the next payout; (d) public **reliability score**; (e) suspension after repeated strikes. |
| R2 | **Proving attendance** | Without proof, every no-show becomes "he said, she said". | GPS check-in at the venue within a time window, customer confirmation after the event, and a dispute flow with admin review. |
| R3 | **Off-platform deals** | After the first booking, the customer and artist can deal directly and skip the commission. | Hide contact details until the booking is confirmed; in-app chat; reasons to stay: payment protection, replacement guarantee, reviews that build the artist's ranking, invoices. |
| R4 | **Cold start (two-sided marketplace)** | Customers leave if there are no artists, and artists leave if there are no bookings. | Onboard 50–100 verified artists spread across both states before opening to customers. Get early bookings through churches, pastors, Christian wedding planners, and wedding halls. |
| R5 | **Verification workload** | Every artist, customer, and event needs checks. | Automated KYC through a provider; checklists in the admin panel; fast-track for verified churches and repeat customers; verification SLA tracking. |
| R6 | **Fairness to artists** | Penalties without protection drive good artists away. | Customer-side cancellation fees within 3 days; artists receive part of the forfeited advance; medical and force-majeure exemptions with proof. |
| R7 | **Payments and compliance** | Holding customer money and paying artists has regulatory and tax requirements (payment aggregator rules, GST, TDS). | Use a payment gateway with marketplace split payments and payouts (e.g. Razorpay Route). Get advice from a CA/lawyer before launch. |
| R8 | **Equipment and logistics** | Many events need a sound system, not just a singer. | MVP: the artist states what they bring. Later: sound system add-ons. |
| R9 | **Smaller niche market** | Demand peaks in wedding season and December. | Church partnerships, recurring church events, Christmas-season packages. |
| R10 | **Religious and community sensitivity** | Wrong content, songs, or conduct at a church event damages trust quickly. | Artist code of conduct, repertoire on profile, song list shared in advance, reviews on conduct and punctuality. |
| R11 | **Artist safety at out-of-state events** | Fake events, unpaid shows, or unsafe travel. | Request-only flow with extra checks, travel and stay paid in advance (section 5.6). |
| R12 | **Slots locked by unserious customers** | A held slot blocks other customers while waiting for payment, verification, or artist response. | Short payment hold (15 minutes); advance must be paid before the slot is reserved; strict deadlines for verification and artist response; automatic release and refund on expiry (section 9). |

### 2.6 Business model

- **Commission** on each booking (suggested 10–20%, split between a customer service fee and an artist commission). GigSalad charges clients a sliding 4–8% service fee for comparison ([source](https://www.gigsalad.com/blog/new-gigsalad-features-in-2017/)).
- Travel charges are passed through to the artist (whether the platform keeps a handling fee is to be decided).
- **Optional later**: featured listings, paid verification tier, church partnership plans.

---

## 3. Goals and non-goals

### 3.1 Goals (MVP)
1. Customers anywhere in AP and Telangana can find, compare, and book verified Christian singers and musicians online, paying an advance at booking.
2. Customers outside AP and Telangana can submit an event request, which is verified before it reaches artists.
3. Every customer and event is verified before an artist is committed.
4. Travel charges are calculated automatically and shown before payment.
5. Artists manage their profile, repertoire, availability, and booking requests.
6. Admins verify artists, customers, and events, handle disputes, and apply penalties.
7. No double booking of an artist, under any load or timing.
8. API-first design, so the Android and iOS apps reuse the same backend without changes.
9. Telugu and English user interface.

### 3.2 Non-goals (MVP)
- Ticketing or public event listings.
- Celebrity or agency-managed bookings.
- Non-Christian or general entertainment categories (DJs, comedians, dancers).
- Self-serve booking outside AP and Telangana.
- Equipment rental marketplace.
- International bookings.

---

## 4. Users and roles

| Role | Description |
|---|---|
| **Customer** | Family, church, pastor, ministry, or event organiser booking an artist. Must be verified before a booking is confirmed. Churches and ministries can register as an organisation account. |
| **Artist** | Christian singer, worship leader, choir, accompanist, or band (one account per act; band members can be listed on the profile). |
| **Verification Admin** | Verifies artists, customers, organisations, and events. |
| **Operations Admin** | Bookings, disputes, refunds, payouts, penalties. |
| **Super Admin** | Manages admins, platform settings, commission and travel rates, and policies. |

---

## 5. Core user journeys

### 5.1 Artist onboarding and verification
1. Artist signs up (phone OTP + email).
2. Completes profile: stage name, category, languages, base location (map pin), districts served, pricing packages per event type, equipment provided, sample media (audio/video links or uploads), photos, home church (optional), years of ministry or performance.
3. Lists repertoire: song types (hymns, keerthanalu, contemporary worship, wedding songs, Christmas carols) and notable songs.
4. Uploads KYC (Aadhaar or other government ID, verified through a KYC provider) and bank/UPI details for payouts.
5. Accepts the artist agreement and code of conduct, and consents to being listed. **No profile is ever created on an artist's behalf without this consent.**
6. Pays the security deposit if required at that time (section 5.8).
7. Admin reviews: KYC check, portfolio review, reference check (for example a pastor or past organiser), and a live or video audition.
8. Admin approves (Verified badge, profile goes live), rejects with a reason, or requests changes.
9. Re-verification every 12 months, or sooner after serious complaints.

### 5.2 Customer verification (once per customer)
1. Customer signs up with phone OTP.
2. Completes KYC: government ID through a KYC provider, plus address.
3. Optional: links to a verified church or organisation account (section 5.7).
4. Admin approves or rejects. Approved customers get a "Verified customer" badge that artists can see.
5. Re-verification if details change, after a serious complaint, or every 24 months.

Customers can browse without verification. To avoid losing bookings, a new customer can start a booking and complete KYC in the same flow. The booking is not confirmed until verification passes.

### 5.3 Travel charges

Travel is charged separately from the artist's performance fee and shown as its own line before payment.

| Component | Rule (defaults; configurable by Super Admin) |
|---|---|
| Distance | Round-trip road distance from the artist's base location to the venue, from a maps API |
| Free radius | No travel charge within a set distance of the artist's base (e.g. 20 km) |
| Rate | Per-km rate beyond the free radius. Different rate slabs for solo artists and groups/bands (more people, more vehicles, equipment). |
| Overnight stay | Added when one-way distance exceeds a threshold (e.g. 250 km) or the event ends late at night far from base. Either an accommodation charge, or the customer provides accommodation, which is confirmed during event verification. |
| Out-of-state | Actual train/bus/flight cost plus stay and local transport, quoted by admin (section 5.6) |
| Price lock | The travel quote is stored with the booking and does not change after payment |

### 5.4 Event verification (every booking)

Every booking, in-state or out-of-state, goes through event verification before it is confirmed.

| Check | In-state | Out-of-state |
|---|---|---|
| Customer KYC (5.2) | Required | Required |
| Phone call with the organiser | Required | Required |
| Venue confirmed (address and map pin; photo or listing of the hall or church) | Required | Required, plus a video call or photos from the venue |
| Church, pastor, or community reference | Recommended | Required |
| Travel and stay arranged and confirmed | When applicable | Required |
| Local point of contact for the event day | Required | Required |

**Fast-track:** verified church accounts and customers with a completed past booking skip the reference check and get a lighter phone check. Target turnaround: **24 hours** in-state, **3 business days** out-of-state.

### 5.5 In-state booking flow (AP and Telangana)

Model: **request to book with an advance payment**. This combines the "request to book" pattern used by Airbnb with the short payment hold used by airline and ticketing systems.

1. Customer searches by district/city, date, time, event type, category, language, repertoire, and budget. Results show only verified artists who serve that location and are free for the full time needed (event time plus travel time, section 9).
2. Customer picks an artist and package and enters event details: date, start and end time, venue (map pin), event type, audience size, song list or notes, local contact.
3. The system calculates the quote: package price + travel charge + service fee = total, and the advance due now.
4. Customer taps **Book**. The system places a **15-minute hold** on that artist's time slot. No one else can hold or book an overlapping slot from this moment.
5. Customer pays the advance within the hold window. If payment does not succeed in time, the hold expires and the slot is released.
6. After payment, the booking is **Pending**. Two things happen in parallel:
   - **Event verification** by admin (5.4), deadline 24 hours.
   - **Artist response**: the artist sees the request (with the customer's verification status) and accepts or declines, deadline 24 hours.
7. When both are done, the booking is **Confirmed**. Contact details and chat unlock, and both parties are notified.
8. If the artist declines, the artist's deadline passes, or verification fails, the booking is closed, the slot is released, and the **advance is refunded in full automatically**. The customer is shown similar available artists.
9. **Balance payment** is due **48 hours before the event** through a payment link. If it is not paid by then, the booking is treated as a late customer cancellation (5.10).
10. Reminders go to both parties (7 days, 72 hours, 24 hours, 2 hours before).

**Minimum notice:** bookings must be made at least 72 hours before the event (configurable), so there is time for verification and artist response. Admin can handle urgent requests manually.

### 5.6 Out-of-state event requests (request-only)

1. Customer submits an event request: event type, date and time, venue, organiser details, preferred artists (optional), budget, expected audience, travel and stay arrangement.
2. Admin runs the out-of-state verification checks (5.4).
3. Admin prepares a quote with travel, stay, and local transport, and shares the request with suitable artists who have opted in to out-of-state events.
4. When an artist agrees, the customer receives the quote and pays through the same hold-and-advance flow (5.5, steps 4–7). For out-of-state events the slot is not held during the verification step, only from the moment the customer taps **Book**.
5. Extra conditions:
   - Travel tickets and stay booked or paid **before** confirmation, and confirmed by admin.
   - **Full payment** due earlier: 7 days before the event (configurable).
   - Local point of contact shared with the artist.
   - Optional live location sharing by the artist during travel and the event.
   - Emergency support line for the artist.

### 5.7 Organisation (church) accounts
- Churches and ministries can create a verified organisation profile (name, denomination, address, pastor, registration details).
- Verified organisations get a badge visible to artists and fast-track event verification.
- Multiple staff members can manage bookings under one organisation.
- Booking history makes it easy to rebook the same artists for recurring events (Christmas, anniversaries, conventions).

### 5.8 Artist security deposit (phased rollout)

| Phase | Who pays | Rule |
|---|---|---|
| Phase A (launch) | Initial group of artists (to be confirmed, see open question 2) | Deposit required before the profile goes live or before accepting bookings |
| Phase B (1–2 months after launch, date set by Super Admin) | All remaining artists | Artists get 30 days' notice. After the deadline, artists without a deposit cannot accept **new** bookings. Existing confirmed bookings are not affected. |

- Deposit amount is configurable (flat amount, or by artist category, e.g. solo vs. band).
- Penalties are deducted from the deposit. The artist must top it up before accepting new bookings.
- Artists without a deposit (before Phase B) have penalties deducted from their next payouts instead.
- The deposit is refundable when the artist leaves, minus unpaid penalties, after all their bookings are closed.

### 5.9 Artist availability
- Calendar with available, blocked, held, and booked slots.
- Recurring rules (e.g. "unavailable every Sunday morning" for church ministry).
- Manual blocks for personal or offline commitments.
- Buffer time between bookings, plus automatic travel time (section 9).
- Optional maximum bookings per day.

### 5.10 Cancellations, no-shows, and penalties

The free-cancellation cutoff is **72 hours before the event start time**.

**Customer cancels**

| When | Result |
|---|---|
| More than 72 hours before | **No fee.** Full refund of everything paid. |
| Within 72 hours, or balance not paid by its deadline | Advance is forfeited. Part goes to the artist as a cancellation fee, part to the platform (split configurable, e.g. 70/30). Any balance already paid is refunded. |
| Out-of-state, within 72 hours | As above, plus non-refundable travel and stay costs already incurred are not refunded. |

**Artist cancels**

| When | Result |
|---|---|
| More than 72 hours before | **No fee.** Customer gets a full refund and replacement suggestions. Counts toward the artist's cancellation rate. |
| Within 72 hours | Penalty (e.g. 20% of booking value) deducted from deposit or next payout. One strike. Customer gets a full refund and priority replacement help. |
| Within 24 hours | Higher penalty (e.g. 50%) and one strike. |
| **No-show** (no check-in, customer reports, admin confirms) | Highest penalty (e.g. 100% of booking value, capped), strike, possible suspension. Customer gets a full refund. |
| 3 strikes within 12 months | Account suspended pending admin review. |
| Medical emergency or force majeure with proof | Admin can waive the penalty and strike. |

**Who receives artist penalties** (to be confirmed): suggested split between compensating the affected customer and the platform.

**Booking made less than 72 hours before the event** (admin-approved urgent bookings only): there is no free-cancellation window, and the customer is told this before paying.

### 5.11 Event day and completion
1. The artist checks in at the venue (GPS within a set radius of the venue pin, within a time window before the start).
2. If the artist has not checked in by the start time, the customer and the operations team are alerted.
3. After the event, the customer confirms completion or reports an issue within 48 hours. With no response, the booking auto-completes.
4. Payout is released to the artist 1–2 business days after completion, minus commission and any penalties owed.
5. Both parties can leave a review.

### 5.12 Disputes
- Either party can raise a dispute with a reason and evidence (photos, chat history, check-in data).
- Operations admin resolves: full refund, partial refund, payout release, penalty applied or waived.
- Payout stays frozen while a dispute is open.

---

## 6. Booking state machine

```
                 tap Book                pay advance
   (quote) ───────────────▶ HELD ───────────────────▶ PENDING ──(verified + artist accepted)──▶ CONFIRMED
                             │ 15 min                  │                                          │
                             │ no payment              │ artist declines / deadline missed /      │
                             ▼                         │ verification rejected / customer cancels  │
                          EXPIRED                      ▼                                          │
                                                    CLOSED (full refund)                          │
                                                                                                  │
   CONFIRMED ──balance paid──▶ FULLY_PAID ──check-in──▶ IN_PROGRESS ──▶ COMPLETED ──payout──▶ PAID_OUT
       │                           │                                        │
       │ cancel (customer/artist)  │ cancel                                 │ dispute
       ▼                           ▼                                        ▼
   CANCELLED_BY_CUSTOMER / CANCELLED_BY_ARTIST                          DISPUTED ──▶ RESOLVED
   (fees per 5.10)

   CONFIRMED/FULLY_PAID ──no check-in + report──▶ NO_SHOW_REPORTED ──admin──▶ NO_SHOW_CONFIRMED / RESOLVED
```

Inside **PENDING** the booking tracks two sub-statuses: `verification_status` (pending, approved, rejected) and `artist_response` (pending, accepted, declined, expired).

Out-of-state requests have their own states before a booking is created:

```
EVENT_REQUESTED ──▶ UNDER_VERIFICATION ──approve──▶ QUOTED ──artist agrees──▶ (booking HELD → PENDING → ...)
                           │
                         reject
                           ▼
                        REJECTED
```

Slot rules by state:

| State | Artist's slot |
|---|---|
| HELD, PENDING, CONFIRMED, FULLY_PAID, IN_PROGRESS | **Reserved.** No other hold or booking can overlap. |
| EXPIRED, CLOSED, CANCELLED_* | Released immediately |
| COMPLETED, PAID_OUT, NO_SHOW_* | Past; kept for history |

Every state change is stored in an audit log with actor, timestamp, previous state, new state, and reason.

---

## 7. Functional requirements

### 7.1 Customer
| ID | Requirement | Priority |
|---|---|---|
| C1 | Sign up / log in (phone OTP; email and Google optional) | P0 |
| C2 | Complete customer KYC; view verification status | P0 |
| C3 | Search and filter artists (district/city, date and time, event type, category, language, repertoire, price) with only truly free artists shown | P0 |
| C4 | View artist portfolio, packages, repertoire, reviews, reliability score | P0 |
| C5 | Get a quote with itemised package price, travel charge, service fee, advance, and balance | P0 |
| C6 | Book: 15-minute hold, pay advance, track Pending sub-statuses | P0 |
| C7 | Pay balance through a payment link before the deadline | P0 |
| C8 | Cancel a booking, with refund amount shown before confirming | P0 |
| C9 | Submit an out-of-state event request and accept the quote | P0 |
| C10 | Confirm event completion; raise a dispute | P0 |
| C11 | Rate and review the artist | P0 |
| C12 | Notifications (SMS, WhatsApp, email; push on mobile) in Telugu or English | P0 |
| C13 | Church or ministry organisation account with multiple staff users | P1 |
| C14 | Share a song list or order of service with the artist | P1 |
| C15 | In-app chat with the artist after confirmation | P1 |
| C16 | Favourites / shortlist | P2 |

### 7.2 Artist
| ID | Requirement | Priority |
|---|---|---|
| A1 | Sign up and build profile, portfolio, and repertoire | P0 |
| A2 | Submit KYC and payout details; accept artist agreement and listing consent | P0 |
| A3 | Manage pricing packages per event type, base location, districts served, buffer time | P0 |
| A4 | Opt in or out of out-of-state event requests | P0 |
| A5 | Availability calendar with recurring rules and manual blocks | P0 |
| A6 | View requests with customer verification status; accept or decline before the deadline | P0 |
| A7 | Cancel a confirmed booking, with penalty shown before confirming | P0 |
| A8 | GPS check-in at the venue | P0 |
| A9 | Pay and top up security deposit; view deposit balance | P0 |
| A10 | Earnings, payouts, penalties, and strike history | P0 |
| A11 | Reliability score | P0 |
| A12 | Chat with customer | P1 |
| A13 | Respond to reviews | P2 |

### 7.3 Admin
| ID | Requirement | Priority |
|---|---|---|
| AD1 | Artist verification queue: KYC, portfolio, references, audition; approve/reject/request changes | P0 |
| AD2 | Customer verification queue | P0 |
| AD3 | Event verification queue with checklist (5.4), SLA timers, and fast-track flag | P0 |
| AD4 | Out-of-state requests: verify, build quote, match artists | P0 |
| AD5 | Manage users (suspend, reinstate) | P0 |
| AD6 | View and manage all bookings, with full audit history | P0 |
| AD7 | Dispute resolution with refund, payout, and penalty actions | P0 |
| AD8 | Policy settings: hold time, response and verification deadlines, minimum notice, free-cancellation cutoff, balance deadline, penalty rates, commission, advance %, travel rates, deposit amounts and Phase B date | P0 |
| AD9 | Payout management and reconciliation reports | P0 |
| AD10 | Organisation (church) verification | P1 |
| AD11 | Content moderation for reviews and media | P1 |
| AD12 | Analytics dashboard | P1 |

---

## 8. Reliability score

A 0–100 score shown on every artist profile. Inputs:
- Completed bookings vs. accepted bookings
- Late cancellations and no-shows (heavy weight, decays over 12 months)
- Response rate and response time to requests
- On-time check-in rate
- Average review rating

Search ranking uses the reliability score as a major factor.

---

## 9. Booking engine and double-booking prevention

### 9.1 Patterns adopted from established booking systems

| Pattern | Seen in | How we use it |
|---|---|---|
| Request to book, host accepts | Airbnb | Artist accepts or declines each request |
| Temporary hold with expiry before payment | Airline, cinema, and event ticketing systems | 15-minute hold on the artist's slot while the customer pays the advance |
| Inventory locked inside a database transaction | Hotel booking engines | The slot is reserved atomically with the booking record |
| Availability rules, buffers, minimum notice | Calendly, scheduling tools | Recurring availability, buffer and travel time, 72-hour minimum notice |
| Idempotent create and payment requests | Payment APIs (e.g. Stripe, Razorpay) | Retries never create a second booking or a second charge |

**Stricter than Airbnb:** Airbnb lets several guests request the same dates and the host picks one. We allow **only one active claim per artist time slot**, so we never take an advance from two customers for the same time.

### 9.2 What counts as the artist's "slot"

The reserved time is wider than the event itself:

```
reserved_from = event_start − travel_time_to_venue − artist_buffer
reserved_to   = event_end   + travel_time_back    + artist_buffer
```

Travel time comes from the maps API at quote time. This stops an artist from being booked in Hyderabad at 2 pm and Vijayawada at 6 pm on the same day. Multi-day events (conventions) are a single continuous range.

### 9.3 Guarantees

1. **Database-level guarantee.** All claims on an artist's time (holds, pending and confirmed bookings, and manual blocks) live in one `slot_reservation` table. A PostgreSQL **exclusion constraint** rejects any two active rows for the same artist whose time ranges overlap:
   `EXCLUDE USING gist (artist_id WITH =, time_range WITH &&) WHERE (is_active)`
   This holds even if two requests arrive in the same millisecond on different servers. The application cannot bypass it.
2. **Per-artist lock.** The reservation transaction first locks the artist's row (`SELECT … FOR UPDATE`). Concurrent attempts for the same artist queue up instead of racing, which gives clear "slot just taken" errors.
3. **Expired holds.** The constraint cannot depend on the current time, so expired holds are deactivated (a) inside the reservation transaction for that artist before inserting, and (b) by a background job every minute.
4. **Late payment.** The gateway checkout timeout is shorter than the hold. If a payment still arrives after the hold expired, the system re-reserves the slot if it is free; otherwise it refunds automatically and tells the customer.
5. **Idempotency.** `POST /bookings` and payment endpoints require an `Idempotency-Key` header. Gateway webhooks are verified by signature and processed once.
6. **Safe state changes.** All state changes go through one booking service that checks allowed transitions and uses a version number on the booking (optimistic locking). For example, an artist accepting while the customer cancels cannot both succeed.
7. **Search consistency.** Search hides artists with any active reservation overlapping the requested time. The final check at hold time is always the database constraint, not the search result.
8. **Testing.** Automated tests send many parallel booking requests for the same artist and slot and assert that exactly one succeeds.

### 9.4 Scheduled jobs

| Job | Frequency |
|---|---|
| Expire unpaid holds and release slots | Every minute |
| Close Pending bookings past the artist or verification deadline, release slot, refund advance | Every 5 minutes |
| Send balance-due reminders; mark unpaid balances as late cancellation at the deadline | Every 15 minutes |
| Event reminders (7 days, 72 h, 24 h, 2 h) | Every 15 minutes |
| No-check-in alerts at event start | Every 5 minutes |
| Auto-complete bookings 48 h after the event | Hourly |
| Release payouts | Daily |
| Deposit Phase B notices and enforcement | Daily |

---

## 10. Technology and architecture

### 10.1 Recommended stack

| Layer | Choice | Reason |
|---|---|---|
| Language | **Python 3.12+** | Your decision |
| API framework | **Django + Django REST Framework** | Built-in admin panel speeds up the verification and operations tools; mature auth, ORM, and migrations; Django has native support for PostgreSQL range fields and exclusion constraints, which the double-booking guarantee depends on |
| API docs | OpenAPI 3 generated with drf-spectacular | One contract for web, Android, and iOS |
| Database | **PostgreSQL** (with `btree_gist` extension) | Exclusion constraints, range types, transactions |
| Background jobs | Celery + Celery Beat, Redis as broker | Holds, deadlines, reminders, payouts |
| Cache / rate limiting | Redis | OTP throttling, search caching |
| Payments | Razorpay (Orders, Refunds, Route for split payments and artist payouts) | Indian payments including UPI, marketplace payouts |
| KYC | A licensed KYC provider (DigiLocker/Aadhaar-based) | Automated identity checks for artists and customers |
| Maps | Google Maps (Routes / Distance Matrix, Places) | Road distance and travel time, venue pins |
| SMS and WhatsApp | An Indian SMS/WhatsApp Business provider (e.g. MSG91 or Gupshup) | OTP and notifications in Telugu and English |
| File storage | S3-compatible object storage + CDN | Portfolio media; KYC documents in a separate private, encrypted bucket |
| Hosting | Cloud provider with an India region (e.g. AWS Mumbai) | Latency and data residency |
| Monitoring | Sentry + structured logs | Errors and audit trail |
| Packaging | Docker; CI runs tests including concurrency tests | Repeatable deployments |

**Alternative considered:** FastAPI + SQLAlchemy. It is faster for pure async APIs, but we would have to build the admin panel ourselves and wire up auth, migrations, and constraints by hand. For a workflow-heavy product with many admin queues, Django gets us to launch sooner.

Web frontend and mobile framework are still open (section 15).

### 10.2 API outline (v1)

| Area | Example endpoints |
|---|---|
| Auth | `POST /api/v1/auth/otp/request`, `POST /api/v1/auth/otp/verify`, `POST /api/v1/auth/token/refresh` |
| Customer verification | `POST /api/v1/me/kyc`, `GET /api/v1/me/kyc` |
| Artists | `GET /api/v1/artists?district=&date=&start=&end=&event_type=&language=`, `GET /api/v1/artists/{id}`, `GET /api/v1/artists/{id}/availability?from=&to=` |
| Quotes | `POST /api/v1/quotes` (artist, package, venue, times → itemised total, advance, travel) |
| Bookings | `POST /api/v1/bookings` (creates HELD booking from a quote; requires `Idempotency-Key`), `GET /api/v1/bookings/{id}`, `POST /api/v1/bookings/{id}/cancel` |
| Payments | `POST /api/v1/bookings/{id}/payments` (advance or balance order), `POST /api/v1/webhooks/razorpay` |
| Artist actions | `POST /api/v1/artist/bookings/{id}/accept`, `/decline`, `/check-in` |
| Availability | `GET/POST /api/v1/artist/availability-rules`, `POST /api/v1/artist/blocks` |
| Event requests | `POST /api/v1/event-requests`, `GET /api/v1/event-requests/{id}` |
| Reviews and disputes | `POST /api/v1/bookings/{id}/review`, `POST /api/v1/bookings/{id}/disputes` |

A slot conflict returns `409 Conflict` with code `SLOT_UNAVAILABLE`.

---

## 11. Non-functional requirements

| Area | Requirement |
|---|---|
| Architecture | API-first, versioned (`/api/v1`). Web and mobile use the same endpoints. |
| Auth | JWT access + refresh tokens; role-based permissions for Customer, Artist, and each admin role. |
| Security | OWASP Top 10 controls, input validation at the API boundary, rate limits on OTP and auth, encrypted KYC storage with restricted admin access, secrets in environment variables or a vault, signed URLs for private files. |
| Payments | No card data stored by us. Gateway-hosted checkout. Signed webhooks. Idempotent processing. Daily reconciliation with the gateway. |
| Double booking | Zero tolerance. Enforced by database constraint (section 9). |
| Performance | Search under 1 s at p95; booking hold under 500 ms at p95 at MVP scale. |
| Availability | 99.5% uptime target for MVP. |
| Privacy | Compliance with India's DPDP Act. Contact details hidden until confirmation. KYC data access logged. Account deletion on request (subject to legal retention for payments). |
| Time | Store UTC; display IST. All deadlines (72-hour cutoff, 48-hour balance) calculated from the event start time. |
| Localization | Telugu and English UI, notifications, and SMS/WhatsApp templates at launch. |
| Mobile-friendly web | Fully responsive; works on low-bandwidth connections. |
| Media | Upload size and type limits; images resized; videos via links or transcoded uploads. |
| Observability | Structured logs, error tracking, audit log for bookings, payments, verifications, and penalties. |

---

## 12. High-level data model

- **User** (id, role, name, phone, email, language, status)
- **CustomerVerification** (user_id, kyc_ref, status, reviewer_id, verified_at, expires_at)
- **Organisation** (name, type, denomination, address, pastor_contact, registration_no, verification_status)
- **ArtistProfile** (user_id, stage_name, category, languages, base_location, districts_served, accepts_out_of_state, buffer_minutes, home_church, bio, verification_status, verified_at, reverify_due_at, reliability_score)
- **ArtistAgreement** (artist_id, version, accepted_at, ip_address)
- **Repertoire** (artist_id, song_type, song_title, language)
- **Media** (artist_id, type, url, order)
- **Package** (artist_id, event_type, name, duration, price, inclusions)
- **AvailabilityRule** (artist_id, weekday, start, end, available)
- **SlotReservation** (artist_id, booking_id nullable, kind: hold/booking/block, time_range, is_active, expires_at) with the exclusion constraint
- **Quote** (artist_id, package_id, venue, times, package_price, travel_charge, stay_charge, service_fee, total, advance, expires_at)
- **Booking** (customer_id, organisation_id, artist_id, quote_id, event details, venue, local_contact, status, verification_status, artist_response, artist_deadline, verification_deadline, balance_due_at, is_out_of_state, version)
- **BookingEvent** (booking_id, from_status, to_status, actor, reason, timestamp)
- **EventVerification** (booking_id or event_request_id, checklist results, reviewer_id, status, notes)
- **EventRequest** (customer_id, event details, venue, travel_stay_arrangement, status, reviewer_id, quote_id)
- **Payment** (booking_id, gateway_order_id, gateway_payment_id, kind: advance/balance/refund/payout/penalty, amount, status)
- **IdempotencyKey** (key, user_id, endpoint, response_hash, created_at)
- **DepositLedger** (artist_id, entry: paid/penalty/top-up/refund, amount, balance_after)
- **Penalty** (artist_id, booking_id, amount, reason, status: applied/waived)
- **Strike** (artist_id, booking_id, expires_at)
- **CheckIn** (booking_id, lat, lng, distance_from_venue, timestamp)
- **Review** (booking_id, author_id, rating, text)
- **Dispute** (booking_id, raised_by, reason, evidence, resolution)
- **Notification** (user_id, channel, template, language, status)
- **PolicyConfig** (key, value, effective_from)

---

## 13. Release plan

| Phase | Scope |
|---|---|
| **Phase 0: Validation (2–4 weeks)** | Interview 15–20 Christian singers and musicians, 10 pastors or church committees, and 10 families who held a Christian wedding recently, across both states. Confirm typical fees, advance %, travel expectations, and willingness to pay a deposit and commission. Landing page and artist waitlist. |
| **Phase 1: API + web MVP** | All P0 requirements: Python API, customer web app, artist web dashboard, admin panel, verification of artists, customers, and events, travel quotes, hold-and-advance booking, balance payments, cancellations and penalties, deposits (Phase A), out-of-state requests, reviews, SMS/WhatsApp/email notifications, Telugu and English. |
| **Phase 1.1 (1–2 months after launch)** | Deposit Phase B for all remaining artists. P1 items: church accounts, chat, song lists, analytics, moderation. |
| **Phase 2: Mobile apps** | Android and iOS on the same API. Push notifications, GPS check-in, artist calendar. |
| **Phase 3: Growth** | Self-serve booking in more states (starting with Tamil Nadu and Karnataka), sound system add-ons, church partnership programme, Christmas-season packages, featured listings. |

---

## 14. Success metrics

| Metric | Target (first 6 months) |
|---|---|
| Verified artists live | 100+ across both states |
| Double bookings | **0** |
| Hold → advance paid | ≥ 70% |
| Pending → confirmed | ≥ 60% |
| In-state event verification within 24 h | ≥ 90% |
| Artist response within deadline | ≥ 85% |
| Artist cancellation rate | ≤ 5% |
| No-show rate | ≤ 1% |
| Repeat customer rate | ≥ 20% |
| Average rating | ≥ 4.5 / 5 |
| Partner churches | 30+ |
| Safety incidents at events | 0 |

---

## 15. Open questions

1. **Advance amount:** what percentage of the total is taken at booking? (Placeholder: 30%.) Is travel included in the advance or paid with the balance?
2. **Deposit Phase A:** which artists pay the deposit at launch? For example, all artists who join after launch day, or a founding group you select? And what is the deposit amount for solo artists and for bands?
3. **Balance timing:** is 48 hours before the event acceptable for the balance, or do you prefer it at the 72-hour cutoff or after the event?
4. **Free cancellation for artists:** does the 72-hour no-fee rule apply to artists as well as customers? (This document assumes yes.)
5. **Late-cancellation split:** how much of a forfeited customer advance goes to the artist? Who receives artist penalties (affected customer, platform, or both)?
6. **Travel thresholds:** free radius and overnight-stay threshold (placeholders: 20 km and 250 km).
7. **Denomination:** show on profiles and allow filtering?
