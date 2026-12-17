# Therapz CRM

[![CI](https://github.com/TahaSohail-Goat/Demo_/actions/workflows/ci.yml/badge.svg)](https://github.com/TahaSohail-Goat/Demo_/actions/workflows/ci.yml)

A sales pipeline for ABA therapy clinics. It shows where every clinic stands, who owns it, how long
it has been sitting there, and what is holding it up.

Built by Taha Sohail with React, Node.js and Express, in TypeScript.

![The pipeline board](docs/screenshots/board.png)

## Run it

You need [Node.js](https://nodejs.org) 24 or newer. There is no database to install.

```sh
npm install
npm run dev
```

Open <http://localhost:5173>. The demo board is created on first start.

To run the production build on one port instead, use `npm run build`, then `npm start`, and open
<http://localhost:4000>.

## What it does

| Screen         | What you can do                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Board**      | Drag a clinic between ten stages, or use ← → on a focused name. Search, and filter by owner or source.                           |
| **Clinic**     | See what is blocking the deal, both owners, the contract, the contact and the history. Add notes, edit details, mark it won.     |
| **Composer**   | Email or text the contact. Texts need consent, and are queued outside 8am–9pm in the clinic's own time zone.                     |
| **Assignment** | Give a clinic to the least-loaded available rep, to someone in particular, or back to the pool. Anyone out of office is skipped. |
| **Add**        | Add one clinic, or upload up to 2,000 from Excel. Bad rows are explained and can be downloaded on their own to fix.              |
| **Public**     | The pages a clinic reaches from an email: sign the agreement, or opt in to texts.                                                |

<details>
<summary>More screenshots</summary>

![Clinic panel](docs/screenshots/clinic.png)
![Composer without consent](docs/screenshots/composer.png)
![Assignment picker](docs/screenshots/assign.png)
![Bulk import](docs/screenshots/import.png)

</details>

## Demo walkthrough

Start with `npm run db:reset`, which puts the sample board back to its starting point.

1. **Handoff.** Drag _Cedar Summit ABA_ into _Demo Completed_. Crossing into the account executive
   lane asks for an owner. Accept _Next in rotation_.
2. **A blocked deal.** Open _NorthStar Pediatric ABA_. The panel leads with counsel's objection.
   Press _Mark resolved_, then _Mark won_.
3. **Consent.** Open _Evergreen Behavior Studio_ and press _Text_. Writing is off, so request the
   opt-in. Under Activity, follow _Open the page they were sent_, confirm, and texting opens.
4. **Contract.** Open _Meridian Behavior Health_ and send the agreement. Open the page they were
   sent, sign it, and reload the panel.
5. **Import.** Go to _Add clinic → Bulk upload_ and try the files in [samples/](samples) in order:
   some rows with problems, a clean file, and one with a renamed column that is refused.

**Quiet hours depend on the real time in the clinic's state.** It is night on the US west coast for
most of the working day in Pakistan, so texts will be queued. To show immediate sending instead, copy
`.env.example` to `.env`, set `CLOCK_OFFSET_HOURS=12`, then reset the board and restart.

## How it is built

```
client/   React app (Vite). Panels and dialogs are routes over a board that stays mounted.
server/   Express API. One file per concern: clinics, messaging, contracts, rotation, imports.
shared/   Business rules and types used by both sides.
tests/    api/ runs the API on a real port. e2e/ drives the built app in Chrome.
```

- **The server decides what may be sent.** The composer draws the server's answer, and sending checks
  the same rule again, so the screen and the rule cannot disagree.
- **One validator** covers both the single-clinic form and the spreadsheet.
- **Data** lives in SQLite through Node's built-in driver, in `data/therapz.db`.
- **A background job** runs every 30 seconds. It releases queued texts when the morning comes, and
  brings lost clinics back on their revisit date.

## Checks

```sh
npm run check     # Everything CI runs: formatting, lint, types, API tests, browser tests
npm test          # API tests only
npm run test:e2e  # Browser tests only. Needs Google Chrome.
```

## Not connected yet

- **Email and SMS are recorded, not delivered.** Messages are saved to the `outbox` table and appear
  in the clinic's activity, but nothing leaves the machine. A provider such as Gmail or Twilio
  connects in [server/outbox.ts](server/outbox.ts).
- **There is no login.** The app acts as Maya Reyes, or whoever `CURRENT_USER` names. The server
  listens only on this computer by default. Add authentication before putting it on a network.
- **The service agreement uses placeholder terms.**
