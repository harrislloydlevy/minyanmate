# Feature Spec — #91: Mask attendee phone numbers in RSVP list for non-organisers

- **Story id:** 91
- **Branch:** `feature/91-phone-masking-rsvp`
- **Source:** Taiga story #91

## Goal
When a non-organiser views an event's RSVP list, other attendees' phone numbers must be shown in a hash-anonymised form so contact details stay private. Names remain fully visible.

## Acceptance Criteria
- Given I am a signed-in attendee who is not the event organiser
- When I open the event page and view the RSVP list
- Then each attendee's phone number is displayed as a hash-anonymised token (e.g. `anon-7f2a9c1e`)
- And the full number is absent from the rendered page

## Constraints & Conventions
- Names remain fully visible.
- Applies to all RSVP groups: confirmed / maybe / declined / standby.
- The masked token must be **stable for the same person within an event**, so attendees can recognise repeat entries.
- Display format: `"anon-" + first 8 hex chars of HMAC-SHA256(phone, server secret + event id)`.
- Masking must happen server-side. The full number must never be sent to a non-organiser client, nor present in the HTML payload.
- The server secret must come from env/config, never be hardcoded, and never be committed.

## Definition of Done
- Non-organiser sees `anon-xxxxxxxx` tokens in all RSVP groups
- Organiser path is unchanged (this story does not change organiser visibility)
- Full phone numbers absent from rendered HTML for non-organisers
- Token is stable across page reloads for the same person and event
- Token changes between different events (per-event salt)
- `pnpm typecheck` passes
- `pnpm test` passes, including a unit test for the masking function (stable, 8 hex chars, per-event variation)
- `pnpm build` succeeds
- PR open against `main`, CI green

## Implementation Notes
- Reuse the existing RSVP list rendering rather than duplicating it.
- If a masking utility does not exist, add one in a shared location so stories #92, #93, #94, #95 and #96 can build on it.
- Follow-up stories in this epic will layer organiser visibility (#92), API enforcement (#93), guest parity (#94), audit logging (#95) and export handling (#96).
