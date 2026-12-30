# Run Tour Operator OS

Open [the local app](http://localhost:8765) on the Mac running the server. If it is stopped, double-click **Start Tour Operator OS.command** in the project folder or run the following from the app directory. Python 3.11 or newer is sufficient.

```sh
python3 server.py
```

Open [.local/demo-accounts.txt](.local/demo-accounts.txt) locally. Each line contains a username followed by its generated password. Use **shawn** for publishing and reporting, **editor** for drafts and **rafey** for delivery. The first launch creates the accounts, the SQLite database and a five-stop fictional rehearsal in Siena. Subsequent launches keep your changes. The server binds to loopback. Keep the data directory private. To run a fresh rehearsal without disturbing existing work, set TOUR_DATA to a new private directory and TOUR_PORT to a free port.

## Researched Siena walk

Choose **Siena in seven stops** in Playbooks and select Preview, or sign in as guide and download its departure. Expand Full script for the history, Directions for the Google Maps link and Sources for supporting reading. The English content follows an outdoor itinerary. Walking time and meeting pins are estimates pending a walk-through. The original multilingual rehearsal remains available.

## Five-minute walkthrough

1. **Manager, one minute.** Sign in, open *Siena on foot* and edit a speaking cue. Changes to translated text clear its review checkbox. Review the content, mark the translation reviewed, preview the ordered stops and publish. The existing sample departure keeps its original version.
2. **Manager, one minute.** Open Departures → Schedule departure. Select the new version, guide, delivery language, time and group size. Sign out.
3. **Guide, one minute.** Sign in, find that departure and download it. Review the meeting point and cue, then start. Switch interface and delivery languages separately. Check location or confirm the visit manually.
4. **Guide, one minute.** Use the browser’s offline network setting while keeping the local server running. Pause, resume, enter an issue in the notes field and skip a stop. Reload to resume at the same stop. Confirm remaining stops and finish.
5. **Manager, one minute.** Restore the connection and let the pending indicator clear. Sign out, sign in as manager and open Field reports. Compare the elapsed time, stop skipped and issue note with the rehearsal.

## Architecture and data

server.py serves the browser modules and checks roles and organization ownership on every application endpoint. schema.sql creates the local schema. Published versions are frozen snapshots. Editing one draft does not change an existing departure. The client queues events in IndexedDB and retries against a unique assignment/event key. The server commits each batch atomically. Active time excludes pauses. Bundled locale dictionaries and route content support English, Italian, Spanish, European Portuguese, French and German. Use one active guide device and tab per departure for the rehearsal.

The stop sketch uses straight lines between coordinates. The guide requests location on demand, and only the browser uses the position. The service worker caches application files. Explicit download stores the assignment and its approved language content locally. Signing out clears the local download after queued events have synced.

## Verification

- Run `python3 -m unittest -v` in this directory for dispatcher-level organization isolation, role checks, immutable assignment versions, stale draft revisions, atomic batches and duplicate-event replay.
- Run `node verify.cjs` with the workspace Playwright dependency, Chrome installed and port 18765 free. The test starts its own server, temporary database and browser profile. It creates five stops, publishes and assigns them, completes a guide run across offline refresh, reconnects and reads the report. It also checks layout width at 390 CSS pixels and switches all six interface languages across sign-in, library, editor, preview, departures, cockpit and reports.
- The demo was verified on desktop Chrome with a mobile viewport. Physical iOS Safari, Android Chrome, sunlight legibility, real streets, sensor accuracy and native-speaker translation review remain field checks.

## Before a shared pilot

The demo uses seeded users, a single local organization for the rehearsal, locally generated passwords and one session per assignment. Remaining product work includes organization onboarding and invitations, account recovery, guide eligibility records, tenant administration, retention/deletion tooling, multi-device conflict resolution and a hosted HTTPS deployment. The browser code uses JavaScript modules; TypeScript key checking and a configured lint pipeline remain open. The app does not depend on paid services.

[[Tour Operator OS/Tour Operator OS|Project home]] · [[Tour Operator OS/Pilot questions|Pilot questions]]

## Guest requests and manual intake

Use fictional guest details in the demo. Public and manual intake require a name and email and accept an optional phone number. Manual requests use the same pending hold as web requests. In Calendar, select the date and source, then add the request. Expand Manage request on a pending or accepted entry to transfer it. For a specific-guide request, record the guest’s consent before substitution. Only pending requests can be declined. Staff actions record the actor and reason. A conflicting transfer rolls back. The public availability response contains no guest contacts.

Same-key retries replay the original reference. An active reservation with the same normalized email and start time prevents another request even if a different key is submitted. The demo sends no messages and takes no payment.

## Booking REST pilot

The Python app uses one booking collection at `/api/bookings`. It replaces the former guest request and inbox read routes for this flow.

| Request | Access | Contract |
| --- | --- | --- |
| `POST /api/bookings` | Guest | Send JSON with `month` (`YYYY-MM`), `day` (`YYYY-MM-DD`), `time` (`HH:MM` in Europe/Rome), `theme`, `party`, `guide` (empty for any), `guest`, `email`, and `requestKey`. Add `phone` if supplied and `places` for a custom tour. The server returns `201` with `reference` and the private `checkout` token. Reuse the same key and payload for a retry. The server replays the original response. Invalid fields return `400`; an already-requested or unavailable slot returns `409`. |
| `GET /api/bookings` | Signed-in manager | Returns `200` and the inbox bookings with reference, dates, party size, theme, status, and read time. An unsigned request returns `401`; an authenticated non-manager receives `403`. |

The frontend owns the form, loading and retry states, the receipt, and the inbox display. The backend owns availability, duplicate handling, booking storage, and manager permissions. Both screens use the same booking reference. Availability, booking acceptance and checkout still use their existing endpoints for this first migration.

To integrate a separate deployment, first identify its backend and authentication. Agree on the payloads and statuses above. Then connect the form and manager inbox to one backend and test a fictional request from both sides in a shared preview. The Python server's login cookie and origin validation assume the API is served on the same origin as its frontend.

## Demo quotes and payments

In Calendar, open a request’s **Demo quote**, change the guest count or select extras, preview the revised total and apply it. The initial EUR rates are €250 for history, €200 for art, €150 for views, or €220 for custom, plus €25 per guest. Lunch adds €30 and a booklet €10 per guest. Each booking snapshots its rates.

The guest receives a private checkout link on request. Shawn can reopen it from the calendar. After acceptance, refresh the quote and simulate a 30% deposit or full payment. A successful deposit confirms the reservation with an outstanding balance. Failed simulations leave the balance unchanged. Pricing decreases after payment may leave a credit for review. The default mock payment window after acceptance is 24 hours, configurable via TOUR_PAYMENT_WINDOW_MINUTES. Link access expires after 30 days.

## Tour concierge

Open **Find a walk** and choose an interest, date, party size and optional guide. This guided simulation reads the same calendar as the request form and uses the same mock-rate function as checkout. It lists open times on the requested date or the earliest opening for each tour in the next six days. Choosing a time preselects it in the request form. The calendar refreshes on handoff and taking a slot still requires a separate request. **Talk to us on WhatsApp** opens Exploriamo’s configured number without prefilled guest or booking data. Set TOUR_WHATSAPP_NUMBER to override the published number.

See [[Tour Operator OS/Pilot questions|Pilot responsibilities]] for the restricted partner preview and live guest pilot.

## Exploriamo.com reference pages

The December 2026 editorial snapshot is retained in `public/editorial-content.json` for later use. The first beta serves the contact and newsletter forms directly. The imported content index and its guides, route catalogue and articles are outside the beta's public routes.

## Booking notification previews

Shawn’s **Booking inbox** shows new web and manual requests. Opening a request in Calendar clears its unread count. Guests can keep **Track your request** open. It shows a payment-link preview after staff acceptance, then a confirmation preview after the first successful simulated deposit or full payment. Each event is stored once with its booking. These are in-app previews. This workflow does not send email or WhatsApp messages.

## Protected beta behind HTTPS

To rehearse the same preview and staff sign-ins on this Mac, run `python3 beta.py --local --origin http://127.0.0.1:18766 --port 18766 --data .local/rehearsal`, then open `http://127.0.0.1:18766/`. This mode listens on loopback only. Use separate data for the rehearsal and the hosted beta.

For a private review, use `python3 beta.py --origin https://YOUR-PREVIEW-HOST --port 18766 --data /absolute/path/to/empty-beta-data`. Point the approved HTTPS reverse proxy at `127.0.0.1:18766` and preserve the public Host header. Beta mode challenges requests before serving pages or API responses, binds staff cookies to secure requests, and uses an isolated seed with generated passwords. The data directory holds `preview-access.txt` and `demo-accounts.txt`. Share the appropriate credentials privately.

For a shareable invite, add `--invite` and use a new beta data directory. At startup, enter the shared staff demonstration password. Give reviewers the full `https://YOUR-PREVIEW-HOST/invite/TOKEN` URL using the token from `invite-token.txt`. The invite exchanges the token for a browser cookie and opens the guest homepage. Staff sign in separately from the homepage. Anyone with the full link can redeem it. Treat the link as a credential. To revoke the link and its browser sessions, stop the preview and restart with a fresh beta data directory, or replace `invite-token.txt` with a newly generated `secrets.token_urlsafe(32)` value before restarting.

Keep the beta directory while a review is in progress. For a fresh rehearsal, give the next instance a new empty directory. To withdraw access, stop the preview process and remove the proxy route. Keep fictional contact details and simulated payments for the partner review.
