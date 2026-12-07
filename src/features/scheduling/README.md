# Scheduling client layer

Screens import only from `@/features/scheduling` (never `demo.ts` / `live.ts`).

- `getOwnerScheduling()` / `getPublicScheduling()` pick the in-memory demo twin (`DEMO_MODE`) or the Worker API
  (staging and production), exactly like the Manager. Contract: `types.ts`, `@/shared/scheduling-types`.
- Prefer the hooks in `hooks.ts`: queries (`useSchedule(from,to)`, `useToday`, `useVisit`, `useVisits(partnerId?)`,
  `useCommunitySettings`, `useCommunityService`, `usePublicCommunity`, `usePublicVisit`, `useResidentStatus`)
  and one mutation hook per client method. Data lives in React Query memory only.
- Mutations that create things (`useCreatePrivate`, `useCompleteAppointment`, `useCreateVisit`,
  `useAddReservation`, `useBlockTime`, `useRequestSlot`) keep ONE idempotency key / `requestId` per user action:
  stable across retries after an error, rotated after success. Do not pass your own unless you need to.
- Show errors with `describeSchedulingError(e)` (plain English; `slot_taken` -> "That time has just been taken...").
  After `slot_taken` the public hooks already refetch availability.
- Pure display helpers are in `format.ts` (`formatTimeRange`, `formatLocalDateLong`, `weekDays`, `shiftWeek`,
  `todayLocal`, `visitHeadline`, owner/resident labels, `calendarIcs`, `directionsUrl`, `telUrl`, `smsUrl`).
  Always show labels, never ids or raw statuses.
- Dates are Georgia local `YYYY-MM-DD` / `HH:MM`; instants are UTC ISO.

## Behaviour worth knowing

- `getSchedule` returns private appointments and blocks (canceled ones omitted) plus whole visits (with all their
  appointments). Resident appointments are inside `visits[].appointments`. `listVisits` is newest first.
- Residents' requests are `requested`; if the visit is already confirmed they are `confirmed`. `confirmVisit`
  confirms all requests at once; confirming again fails with `bad_state`. Manual reservations follow the same rule.
- A proposed visit past its deadline closes itself (`closeReason: "deadline"`, requests become `not_proceeding`,
  public status `expired`). The demo checks lazily on every call using the injectable clock.
- `completeAppointment` without `amountCents` leaves `amountCents: null`; repeating it changes nothing.
- The community id is generated once by `activateCommunity` and never changes on rename.

## Demo specifics

- Fixtures are fictional (`DEMO_FIXTURE_NOTE`): community `DEMO_FIXTURE_COMMUNITY_ID` on partnership `p-207`
  (proposed, confirmed and closed visits, see `DEMO_FIXTURE_PUBLIC_VISITS`); `p-188` has no community yet.
  `DEMO_FIXTURE_TOKENS` are working resident status tokens.
- PRIVACY: the demo is unprotected, so a visitor's typed name/phone/vehicle/notes are validated but never stored; a
  placeholder resident is created instead (same rule as `manager/from-website.ts`).
- Tests: `setDemoClock(() => date)`, and `resetManager(); resetDemoScheduling()` between tests.
- Live Turnstile token: `getTurnstileToken()` (resolves "" in demo / without a site key).
