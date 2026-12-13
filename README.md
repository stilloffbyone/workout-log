# Iron Log

A phone-first workout log for the late-novice Starting Strength plan in the **Workouts v2** Google Sheet. Sets are saved on the device first. When you have a signal, they append to the `Log` tab — one row per work set, columns A–J only — without duplicating a set that is already there.

The site is a static PWA: [https://stilloffbyone.github.io/workout-log/](https://stilloffbyone.github.io/workout-log/).

## Run it locally

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:4178/`. The dev server does not install the service worker. To try the installable build, including offline:

```bash
npm run build
PORT=4178 npm run serve
```

That serves the built site at `http://127.0.0.1:4178/workout-log/`, the same kind of project subpath GitHub Pages uses.

```bash
npm test          # warm-ups, sheet mapping, trends, IndexedDB, sync
npm run test:e2e  # browser: log a set, edit sheet, offline, install, mocked Sheets
```

## What you can do

- **Today.** The next `planned` session from `Plan`, with a switcher when more than one is coming up. Each lift shows the target, a display-only warm-up (plates per side, never written to `Log`), and one large row per work set. Tap the row when you hit it as planned. `±` opens a sheet for weight, reps, and a note. **Finish & Sync Session** sits in the page after the last exercise, so it is only there when you scroll to the bottom.
- **Plan.** The program-basis summary, upcoming sessions (including tentative dates), and coach proposals whose `Approved by user` cell is blank. Approve writes `Y` and Decline writes `N` in that cell only.
- **Trends.** Squat, press, bench, deadlift, and weighted chins. Work weight, Epley estimated 1RM, last session, and a chart. Missed-rep sessions are marked. Chin-ups at a flat added weight chart reps per set. Light squats stay out of the heavy-squat line.
- **Settings.** Google sign-in, spreadsheet id, sync, bar weight, rounding, theme, and a JSON or `Log`-compatible CSV backup.

Before the first sync, Today explains how to connect the sheet. Nothing is logged to the network just to open the app.

## Google sign-in

The app uses [Google Identity Services](https://developers.google.com/identity/oauth2/web/guides/use-token-model) in the browser (`google.accounts.oauth2.initTokenClient`) with the scope `https://www.googleapis.com/auth/spreadsheets`. There is no backend. The access token stays in this site's storage until it expires or you tap Sign out.

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project.
2. Enable the **Google Sheets API**.
3. Open **Google Auth platform → Audience** (OAuth consent screen). Choose **External**, and keep the app in **Testing**. Add the Google account that owns the sheet as a **test user**. The spreadsheets scope is sensitive; Testing mode is the right place for a personal app. Publishing it would require Google's verification.
4. Open **Google Auth platform → Clients → Create client**. Application type: **Web application**.
5. Under **Authorized JavaScript origins**, add:
   - `https://stilloffbyone.github.io`
   - `http://127.0.0.1:4178`
   - `http://localhost:4178`
6. If the form requires a redirect URI, use `https://stilloffbyone.github.io/workout-log/`. The token popup does not use it.
7. Copy the client id (it ends in `.apps.googleusercontent.com`).
8. In the app, open **Settings**, paste the client id, and tap **Sign in with Google**. The spreadsheet id defaults to Workouts v2 (`1N7dyYVjNC8HbYDOnJsZSpHtYcMTqmmmHniBFMp_fug8`). You can paste a full sheet URL instead; the id is taken from it.

To bake the client id into a build, set `VITE_GOOGLE_CLIENT_ID` (see `.env.example`). A value typed in Settings overrides it. Do not commit a real client id if you do not want it in the repository; the Settings field is enough, and it stays on the phone.

The signed-in Google account must be able to edit the spreadsheet.

## What sync reads and writes

| Tab | The app |
| --- | --- |
| `Plan` | Reads the program basis (`A1:F15`) and the session table (headers on row 18, data from row 19). After you finish a session, it sets column **J** (`Status`) to `done` on those rows. It does not change targets. |
| `Warmups` | Reads bar weight, rounding, minimum jump, and the percentage table, then draws the warm-up on the phone. Warm-up sets are never appended to `Log`. |
| `Log` | Appends completed work sets to columns **A–J** only (`valueInputOption=USER_ENTERED`, `insertDataOption=OVERWRITE`), so the array formulas in K and beyond are left alone. A set already present for the same Session ID + Exercise + Set # is not written again. |
| `Coach Log` | Reads proposals. Approve / Decline updates column **G** of that row only (`Y` or `N`). |
| `Sessions` | Appends one row (columns A–I, readiness left blank) the first time a session id is uploaded, so the sheet can join the session later. It does not edit historical session rows. |

Dates are written as `yyyy-mm-dd`. The phone uses `America/Denver` when it shows a session date.

## Install on a Pixel (Chrome)

1. Open `https://stilloffbyone.github.io/workout-log/` in Chrome while online. The first visit stores the app shell.
2. Tap the Chrome menu (⋮) and choose **Install app** or **Add to Home screen**. A home-screen icon works the same way.
3. Open **Iron Log** from the home screen. It runs without the browser toolbar, in portrait.
4. After that online open, you can log sets in airplane mode. They stay in the offline queue and upload the next time you tap **Sync now** or **Finish & Sync Session** while signed in.

Data lives in this site's storage in Chrome. Clearing site data deletes the log on the phone (the sheet copy remains). Export JSON or CSV from Settings before you clear anything.

## Publish on GitHub Pages

1. Push `main`.
2. In the repo, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. `.github/workflows/pages.yml` runs the unit tests, Playwright, and uploads `dist/`.

Routes are hashes (`#/today`, `#/plan`, `#/trends`, `#/settings`), so Pages does not need rewrite rules. Built asset URLs are relative (`base: './'`), so the app works under `/workout-log/`.

## Theme

The app follows the phone's light or dark setting. Settings can pin **System**, **Dark**, or **Light**. Dark is `#11140f` with a `#dff25a` accent. Light is `#efece3` with a `#2c4600` accent.
