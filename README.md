# Cycle

A private, offline period tracker that runs as a Home Screen app on iPhone. It's built in plain HTML, CSS and JavaScript, with no build step, libraries, server, accounts or analytics.

## What it does

- The User logs the day a period starts and the day it ends, either on the day or afterwards from the calendar.
- It predicts future periods as a date range. The range narrows as more cycles are logged.
- It shows the current cycle phase (menstrual, follicular, ovulatory or luteal), with plain-language information about each.
- It can show an estimated ovulation date and fertile window. This can be turned off in Settings.
- The User can log mood and energy each day, and the app shows averages for each phase.
- It works fully offline once it has loaded.

## Privacy and security

- **Storage.** All data lives in the browser's local storage on the phone. It's encrypted with AES-256-GCM using a key derived from the four-digit PIN (PBKDF2-SHA-256, 600,000 iterations). The key is only held in memory while the app is unlocked.
- **Locking.** The app locks itself one minute after it goes into the background. It blurs its contents in the app switcher.
- **Wrong PINs.** After five wrong PINs it imposes an increasing wait between attempts.
- **Limits of the PIN.** A four-digit PIN stops casual access to the data. It would not stop someone with forensic tools who copied the storage, because they could try all 10,000 PINs offline. The phone's own passcode is the main protection.
- **Network.** A Content Security Policy blocks every network request except for the app's own files.
- **Backups.** Backups are encrypted the same way but use their own password of at least 8 characters, so a backup file left in iCloud Drive or Files is unreadable without that password.
- **No recovery.** A forgotten PIN or backup password can't be recovered. That's deliberate.

## Putting it on GitHub Pages

1. Create a new repository on GitHub. It can be public, because the code contains no personal data. The User's data never leaves the phone.
2. Upload every file and folder in this directory to the root of the repository. Keep the `js/` and `icons/` folders as they are.
3. In the repository, go to **Settings › Pages**. Set **Source** to *Deploy from a branch*, choose `main` and `/ (root)`, then save.
4. After a minute or so, the site will be live at `https://<username>.github.io/<repository>/`.

The `.nojekyll` file tells GitHub Pages to serve the files exactly as they are.

## Installing on iPhone

1. Open the GitHub Pages address in **Safari**.
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open Cycle **from the Home Screen icon** and set it up there.

This order matters. On iPhone, the Home Screen app has its own storage, separate from Safari, so anything entered in Safari stays in Safari. Safari can also clear data for sites that haven't been visited recently. Data in the Home Screen app is not cleared that way.

## The Home Screen badge

If the User turns it on in Settings, the app icon shows a "1" in these cases:

- the next period is due within two days, or is late;
- a period has reached its usual length and hasn't been marked as ended.

Web apps on iPhone can only update the badge while they're open, and iOS needs iOS 16.4 or later. iOS also asks for notification permission before it allows badges, but Cycle never sends notifications. The badge is set each time the app is opened and stays until the next time the app is opened.

## How predictions work

- **Cycle length.** This is the average of the most recent six cycles (start to start). Until three cycles are logged, it's blended with a typical 28-day cycle.
- **Outliers.** Cycles shorter than 15 days or longer than 90 days are ignored, since a cycle like that is usually a missed log. So are cycles far from the median (a robust MAD test, with a minimum of ±8 days). The Insights tab shows these as "not used".
- **The predicted range.** It covers roughly 80% of the User's own cycle-to-cycle variation. It's never narrower than ±2 days until six cycles are logged, and it widens for cycles further ahead.
- **Period length.** This is the average of logged periods. Periods whose end was estimated are left out.
- **Ovulation.** It's estimated as 14 days before the next expected period. The fertile window runs from five days before that date to the day after it. These are calendar estimates and are not suitable as contraception.
- **Back-filled periods.** If a start is added between two existing periods, the app gives it an estimated end, which can be corrected from the calendar.

## Updating the app

The service worker caches the app so that it works offline. After changing any file, update the version in `CACHE` at the top of `sw.js` (for example `cycle-v1.0.1`) so phones fetch the new files. The update usually appears the second time the app is opened after deploying.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell, iOS metadata, Content Security Policy |
| `styles.css` | All styling, light and dark themes |
| `js/app.js` | Interface: screens, PIN pad, sheets, badge, backup flows |
| `js/cycle.js` | Date maths, statistics, predictions, logging rules |
| `js/vault.js` | Encryption of stored data and backups |
| `js/content.js` | Phase information text (edit here to change wording) |
| `sw.js` | Offline caching |
| `manifest.webmanifest`, `icons/` | App name and icons |

## Testing locally

`crypto.subtle` only works on HTTPS or `localhost`. Run `python3 -m http.server 8000` in this folder, then open `http://localhost:8000`.
