# Ward History

A free, installable web app (PWA) for church ward members to capture **photos and video from ward activities**, with an activity type, date and notes. Uploads go straight to the **ward's own Google Drive**, organized for social media use and for compiling the **year-end ward history**.

- **Free to run:** GitHub Pages + Google Apps Script + Google Drive/Sheets. No servers, no paid services.
- **Multi-ward:** every ward runs its own backend in its own Google account. Data never mixes, and the maintainers never hold ward data.
- **Offline-first:** capture without signal; uploads queue and retry automatically.
- **No secrets in this repo:** the public code is a generic client; each ward supplies its config at runtime.

> **Status:** MVP built (photo capture, offline queue, device approval, Apps Script backend). Not yet tried on a real ward deployment or a real iPhone. See [Roadmap](#roadmap).

---

## Contents

- [How it works](#how-it-works)
- [Repository layout](#repository-layout)
- [Development setup](#development-setup)
- [Ward setup (clerks)](#ward-setup-clerks)
- [Member flow](#member-flow)
- [API reference](#api-reference)
- [Data model](#data-model)
- [Drive organization](#drive-organization)
- [Security model](#security-model)
- [Reliability](#reliability)
- [Client details](#client-details)
- [Apps Script notes and limits](#apps-script-notes-and-limits)
- [Google account](#google-account)
- [Church guidance](#church-guidance)
- [Roadmap](#roadmap)

---

## How it works

```
GitHub Pages (one public PWA client, used by every ward)
   ├── ?w=WardA → Ward A's Apps Script web app → Ward A's Google Drive + Sheet
   ├── ?w=WardB → Ward B's Apps Script web app → Ward B's Google Drive + Sheet
   └── ?w=WardC → ...
```

| Piece | Where | Owner |
|---|---|---|
| PWA client (TypeScript → static files) | GitHub Pages, one URL | Maintainers |
| Source (client + backend) | This repo (public) | Maintainers |
| Template Google Sheet with bound Apps Script | Google, shared "Make a copy" link | Maintainers |
| Ward backend (copy of the template) | Ward's Google account | Each ward |
| Photos, videos, log | Ward's Drive + Sheet | Each ward |

1. A clerk copies the **template Sheet**. This creates a new Apps Script project with its own **deployment ID**, owned by the ward account.
2. The clerk deploys it as a web app, and the Sheet generates a ward link: `https://mkn-solutions.github.io/ward-history-app/?w=<deploymentId>`.
3. Members install the PWA from that link. The client posts to `https://script.google.com/macros/s/<deploymentId>/exec`, which runs **that ward's copy** as the ward account and writes to the ward's Drive.

Wards never touch GitHub. Google Drive can't host the PWA itself (Drive web hosting ended in 2016).

---

## Repository layout

```
ward-history/
├── client/                         # PWA: Vue 3 + TypeScript + Vite + vite-plugin-pwa
│   ├── src/
│   │   ├── main.ts                 # boot: diagnostics, ?w= import, mount
│   │   ├── App.vue                 # which screen: no ward / install / confirm / register / waiting / capture
│   │   ├── api/                    # calls to the ward script; zod contract for every answer
│   │   ├── ward/                   # ward list + device tokens, cached info, branding
│   │   ├── features/capture/       # photo -> shrink + thumbnail -> queue; per-day form memory
│   │   ├── features/queue/         # IndexedDB queue (Dexie), backoff, idempotent retries, upload list
│   │   ├── shared/                 # busy lock, diagnostics, shrinkPhoto,
│   │   │                           #   installed/in-app browser detection, storage, update handling
│   │   ├── screens/                # Install, ConfirmWard, Register, Waiting, Capture, Menu
│   │   └── styles/app.css          # design tokens; --primary = ward color
│   ├── public/                     # manifest.webmanifest (no start_url, on purpose), icons
│   ├── tests/                      # Vitest: queue, queue states, helpers, wards
│   └── tools/                      # make-icons.mjs, fake-ward.mjs (local stand-in for a ward script)
├── backend/                        # Apps Script (TypeScript, bundled with esbuild, pushed with clasp)
│   ├── src/
│   │   ├── main.ts                 # doGet / doPost / router
│   │   ├── auth.ts                 # device registry, guard, rate limits
│   │   ├── upload.ts               # photo upload, exactly-once
│   │   ├── drive.ts                # folders, sequence numbers, notes.md, logo
│   │   ├── sheet.ts                # Users / Settings / Log tabs
│   │   ├── menu.ts                 # Ward App menu: Setup, Get ward link, update help
│   │   ├── pure.ts                 # validation and naming (unit-tested)
│   │   └── config.ts               # APP_URL and defaults
│   ├── test/                       # Vitest for pure.ts
│   ├── build.mjs                   # bundle -> dist/Code.js with global entry points
│   └── appsscript.json
├── docs/                           # CLERK-SETUP.md, GOOGLE-ACCOUNT-SETUP.md
└── .github/                        # deploy-pages.yml, CODEOWNERS
```

---

## Development setup

### Client

```bash
cd client
npm install
npm run check      # type-check + unit tests
npm run build      # static output for GitHub Pages (dist/)
```

To try the whole flow with no Google account, run a fake ward script and the dev server side by side:

```bash
npm run fake-ward  # http://localhost:8787, approve devices at /admin
npm run dev:fake   # then open http://localhost:5173/?w=FakeWardDeployment01
```

The fake ward is used only by the dev server (`VITE_WARD_ENDPOINT` in `.env.fake`); a production build always
talks to `script.google.com`. `FAKE_FAIL=0.3 npm run fake-ward` drops 30% of upload answers to exercise retries.

Deployed by GitHub Actions to GitHub Pages on push to `main` (`BASE_PATH` is set to `/<repo>/`).

### Backend (Apps Script + clasp)

```bash
cd backend
npm install
npm i -D @google/clasp          # once, for pushing
npx clasp login
npx clasp clone <TEMPLATE_SCRIPT_ID> --rootDir dist
npm run build      # tsc/esbuild: src/*.ts → dist/*.js (+ appsscript.json)
npx clasp push     # upload to the template's script project
```

- Enable the **Google Apps Script API** in the account's Apps Script settings first.
- clasp 3.x does not compile TypeScript itself; build first, then push `dist/`.
- **No runtime modules:** Apps Script loads every file into one global scope. Bundle with esbuild and expose entry points explicitly:

  ```typescript
  (globalThis as any).doGet = doGet;
  (globalThis as any).doPost = doPost;
  (globalThis as any).onOpen = onOpen;
  ```

- Target ES2019/ES2020 (V8 runtime). Keep `appsscript.json` in `dist/`.
- Test on the `/dev` URL (editors only) before releasing a new version.

### Releasing backend updates

- `clasp push` only updates **the template**. Wards that already copied it keep their version.
- Options: (a) release notes plus an **Update** procedure for clerks, or (b) move shared logic into an **Apps Script library** that ward copies reference.

---

## Ward setup (clerks)

Full guide: `docs/CLERK-SETUP.md`. Summary:

1. Sign in to the **dedicated ward Google account** (see [Google account](#google-account)).
2. Open the template Sheet link, then **File → Make a copy**.
3. **Ward App → Setup**: creates the folders, stores IDs and asks for Drive permission.
   - Expect *"Google hasn't verified this app"*: click **Advanced → Go to … (unsafe) → Allow**.
4. **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone** (not "Anyone with Google account")
5. **Ward App → Get ward link** shows a QR code and link to share with members.
6. Fill in the **Settings** tab: ward name, stake, color, logo, activity types.

**Updating later:** use **Manage deployments → Edit (pencil) → Version: New version**. **Never** click *New deployment* again: it creates a new ID and breaks every installed app.

---

## Member flow

1. Scan the clerk's QR code or open the ward link.
2. Install to the home screen (the app guides this; see [Install gating](#install-gating)).
3. Open from the home screen, confirm the ward ("Mesa 5th Ward, Mesa Arizona Stake — is this right?"), enter a name and request access.
4. Once the phone is approved (at once by default, `approveNewPhones`), capture and upload: photo or video, activity, date, notes.

---

## API reference

Apps Script web apps are **RPC, not REST**: one URL, GET and POST only, always HTTP 200, no request headers, no CORS control.

- Endpoint: `https://script.google.com/macros/s/<deploymentId>/exec`
- POST with `Content-Type: text/plain` (avoids a CORS preflight); the body is JSON.
- Responses arrive via a 302 redirect to `script.googleusercontent.com` (fetch follows it automatically).
- Errors are returned in the body: `{ ok: false, err: "<code>" }`.

| Action | Method | Request | Response |
|---|---|---|---|
| `info` | GET `?action=info` | — | `{ ok, wardName, stakeName, unitNumber, color, activityTypes[], logo, version }` |
| `register` | POST | `{ action, token, name, device }` | `{ ok, status: "pending" \| "approved" \| "blocked" }` |
| `status` | POST | `{ action, token }` | `{ ok, status }` |
| `upload` | POST | `{ action, id, token, activity, date, notes, consent, photo (base64 JPEG) }` | `{ ok }` / `{ ok:false, err:"duplicate" }` |
| `videoStart` | POST | `{ action, id, token, activity, date, notes, consent, mime, size, seconds }` | `{ ok, next }` (byte to send next) / `{ ok:false, err:"duplicate" }` |
| `videoChunk` | POST | `{ action, id, token, offset, data (base64, 4 MB) }` | `{ ok, next }` / `{ ok, done: true }` |

Error codes: `auth`, `pending`, `blocked`, `duplicate`, `invalid`, `too_large`, `rate_limited`, `server`.

### Router sketch

```typescript
function doGet(e: GoogleAppsScript.Events.DoGet) {
  if (e.parameter.action === 'info') return json(getInfo());
  return json({ ok: false, err: 'invalid' });
}

function doPost(e: GoogleAppsScript.Events.DoPost) {
  const d = JSON.parse(e.postData.contents);
  switch (d.action) {
    case 'register':      return json(register(d));
    case 'status':        return json({ ok: true, status: checkDevice(d.token) });
    case 'upload':        return json(guard(d, uploadPhoto));
    case 'videoStart':    return json(guard(d, videoStart));
    case 'videoChunk':    return json(guardDevice(d, videoChunk));
    default:              return json({ ok: false, err: 'invalid' });
  }
}

function json(o: unknown) {
  return ContentService.createTextOutput(JSON.stringify(o))
    .setMimeType(ContentService.MimeType.JSON);
}
```

---

## Data model

### Sheet tabs (in each ward's copy)

**Users** (the device registry)

| Name | Device | Token | Status | First seen | Last seen | Uploads |
|---|---|---|---|---|---|---|
| Bro. Smith | iPhone · Safari | 3f9c… | Approved | 12/7 | 12/13 | 14 |

- Status is a dropdown: **Pending / Approved / Blocked**.

**Settings** (key / value)

`wardName`, `stakeName`, `unitNumber`, `color`, `logoFileId`, `activityTypes` (comma list), `version` (bump on change), `maxPhotoMB`, `maxVideoMB`, `rateLimitPer10Min`.

**Log** (one row per uploaded item)

`timestamp`, `itemId` (idempotency key), `date`, `activity`, `notes`, `submitterName`, `token`, `fileType`, `fileUrl`, `consent`.

### Script Properties (pointers only)

`ROOT_ID`, `INBOX_ID`, year-folder IDs, optional JSON index file IDs.

---

## Drive organization

```
Ward History/
  _Inbox/                          ← optional clerk review
  2026/
    2026-12-07 Christmas Party/
      2026-12-07_ChristmasParty_001.jpg
      2026-12-07_ChristmasParty_002.mp4
      notes.md                     ← descriptions appended
    2026-12-14 Baptism/
```

- One folder per **date + activity**, so multiple uploaders land together.
- File names sort chronologically.
- Notes are also written to each file's Drive description (searchable in Drive).
- The **Log** tab is the index for the year-end history.

### Year-end

**Ward App → Build history** filters the Log by year and generates a draft in date order, with each activity as a heading plus notes and thumbnails. That gives the history writer a starting point for the Church's **Unit History** tool instead of a folder dump.

---

## Security model

**The ward pointer is public; security is enforced by the ward's script.**

1. **Pointer:** `?w=<deploymentId>`. Not secret; it only lets someone *request* access.
2. **Device identity:** at first launch the app generates `crypto.randomUUID()`, stored on the device per ward. It's only sent over HTTPS to that ward's script, never in a URL.
3. **Authorization:** register creates an **Approved** row (or **Pending** when the ward's `approveNewPhones` setting is `no`, and the clerk sets **Approved**); every write checks token + Approved; setting **Blocked** revokes access.

```typescript
function checkDevice(token: string): 'ok' | 'pending' | 'blocked' | 'unknown' {
  const sh = SpreadsheetApp.getActive().getSheetByName('Users')!;
  const rows = sh.getDataRange().getValues();
  const i = rows.findIndex(r => r[2] === token);
  if (i < 1) return 'unknown';
  const status = rows[i][3];
  if (status === 'Approved') {
    sh.getRange(i + 1, 6).setValue(new Date());          // last seen
    sh.getRange(i + 1, 7).setValue(rows[i][6] + 1);      // upload count
    return 'ok';
  }
  return status === 'Blocked' ? 'blocked' : 'pending';
}
```

### Device identification

- Browsers expose **no hardware IDs** (no IMEI, serial number, MAC address or advertising ID), and Apps Script can't see the caller's IP address or headers. The self-generated token is the identity.
- The clerk sees labels: name, device hint from the user agent (iOS doesn't report the model), first/last seen, upload count.
- The token is recorded on every Log row, so any upload traces to a device.
- Reinstalling or clearing data creates a new token, which shows up as a new **Pending** request. Blocking still holds.
- Optional hardening: a non-extractable WebCrypto signing key in IndexedDB to sign requests, which prevents copying the token to another device.

### Threats

| Risk | Result / mitigation |
|---|---|
| Ward link leaks | With `approveNewPhones` = `yes`: uploads land until the clerk blocks the phone (rate limits still apply); set it to `no` to require approval |
| Phone lost or stolen | Clerk sets Blocked |
| Fake link pointing to another script | Members could upload elsewhere. The app shows a **confirm ward** screen (from `info`); only accept links from the clerk |
| Spam from an approved device | Validation, per-token rate limit, `_Inbox` review, Block |
| Tampering in transit | HTTPS only |

- The endpoint is **write-only**: it never lists or returns files.
- `info` returns **only non-sensitive** data.
- Validation: reject non-JPEG photos or photos over `maxPhotoMB`; validate video MIME type and size.
- Rate limit per token with `CacheService` (e.g. 30 uploads / 10 min).
- No Google Sign-In: many members only have a Church Account, so it would hurt adoption.

### Repo and supply chain

The repo holds no secrets; the risk is **altered code** being served from Pages.

- 2FA required for all collaborators.
- Branch protection or a ruleset on `main`: PR review required, no force push or deletion, restricted pushers.
- `CODEOWNERS` on `client/src`, `backend/src`, `.github/workflows` and `client/public/index.html` (the CSP).
- Actions: approval required for fork PR workflows; deploy only from `main`.
- Optional signed commits.
- Content-Security-Policy:

```html
<meta http-equiv="Content-Security-Policy"
  content="default-src 'self'; connect-src https://script.google.com https://script.googleusercontent.com https://www.googleapis.com; img-src 'self' blob: data:">
```

---

## Reliability

Apps Script is reliable enough **if the client is designed for occasional failures**.

**Known failure modes:** transient "Server error occurred" / "Service invoked too many times"; 1–3 s typical latency (5–10 s on cold starts); HTML error pages instead of JSON; ~30 concurrent executions per script; a wrong access setting redirecting to a Google login page; rare Google outages; **lost responses causing duplicate retries**.

**Mitigations (built into the client):**

1. Every capture goes to an **IndexedDB queue** first; an item is removed only on a confirmed `{ ok: true }`.
2. **Retry with backoff:** 2 s, 5 s, 15 s, 1 min, then on the next app open or the `online` event.
3. **Idempotency keys:** each item gets a UUID; the server skips IDs already in the Log.
4. **Timeout** of ~60 s with `AbortController`; treated as a retry.
5. **Defensive parsing:** read as text, then `JSON.parse` inside try/catch.
6. **Video:** resumable sessions; after a drop, query Drive for the received byte count and continue.

```typescript
async function send(item: QueueItem): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(endpoint(item.ward), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'upload', id: item.id, token, ...item.data }),
      signal: ctrl.signal
    });
    const res = JSON.parse(await r.text());
    return res.ok === true || res.err === 'duplicate';
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}
```

**Server concurrency:** wrap folder get/create + Log append in `LockService` (prevents duplicate activity folders). Keep the file write itself **outside** the lock.

```typescript
const lock = LockService.getScriptLock();
lock.waitLock(10000);
try {
  const folder = getOrCreateActivityFolder(date, activity);
  logRow(/* ... */);
} finally {
  lock.releaseLock();
}
```

**Perceived speed:** saving is instant (local), uploads run in the background with a visible queue ("3 uploading, 12 done"), ward info is cached locally, and the server caches Users and Settings in `CacheService` (~10 min).

---

## Client details

### Ward config

- `?w=` (query string, not `#`) is the primary source, and is mirrored to localStorage as a fallback.
- Multiple wards are supported (stake or youth leaders can switch).
- Call `navigator.storage.persist()` on first run.

```typescript
function importWard() {
  const q = new URLSearchParams(location.search);
  const id = q.get('w');
  if (!id) return;
  const wards = JSON.parse(localStorage.getItem('wards') || '[]')
    .filter((w: any) => w.e !== id);
  wards.push({ e: id });
  localStorage.setItem('wards', JSON.stringify(wards));
  localStorage.setItem('activeWard', id);
}

const endpoint = (id: string) => `https://script.google.com/macros/s/${id}/exec`;
```

- Omit `start_url` from the manifest (or set it at runtime) so the ward query survives install. **Verify on iOS and Android.**

### Install gating

The app fully works only when installed; in the browser it shows an install screen (with a small "Continue in browser" link for desktop and clerks). **Registration happens only in installed mode**, because iOS home-screen apps have storage separate from Safari.

```typescript
const isInstalled =
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as any).standalone === true;

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inAppBrowser = /FBAN|FBAV|Instagram|GSA|Line|Messenger/.test(ua);

let deferred: any = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });

installBtn.onclick = async () => {
  if (inAppBrowser) return showOpenInBrowser();   // copy link + "open in Safari/Chrome"
  if (isIOS) return showIOSSteps();               // Share → Add to Home Screen overlay
  if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; }
  else showAndroidSteps();                        // ⋮ → Install app
};
```

- **Android (Chrome, Edge, Samsung):** `beforeinstallprompt` gives one-tap install once the install criteria are met (HTTPS, manifest with icons, service worker). Manual steps are the fallback (prompt dismissed recently, or Firefox).
- **iOS:** no install API. The overlay points at Safari's Share button, with a screenshot or short clip. Recommend Safari.
- **In-app browsers** can't install, so prompt the user to open in Safari or Chrome.

### Ward branding

- `info` is cached in localStorage and refetched only when `version` changes, so the app opens instantly and offline.
- Applies the ward name, color (CSS variable), logo and activity list.
- **Limit:** the home-screen icon and name come from the static manifest, so they're the same for all wards. Use the generic "Ward History" with branding inside the app. (Setting `apple-touch-icon` / `apple-mobile-web-app-title` dynamically on iOS *might* work; untested.)

### Capture

- Fields: photo or video, activity type, date (default today), notes, consent flag. The submitter comes from the device registration.
- Photos are resized client-side to ~2000 px JPEG via canvas; one photo per request.
- The capture button is a **Photo / Video slider**: slide (or tap the other icon) to switch, tap the knob to capture.
- Videos are recorded in the app as MP4 (720p, 1.5 Mbit/s, about 25 MB for 2 minutes) and **stop by themselves at 2 minutes**. Where the browser can't record MP4, the phone's own camera app is used. A video chosen from the phone is checked for length (2:00) and size (100 MB) first.
- Video goes in **4 MB chunks through the script** to a Drive resumable session:
  1. `videoStart` opens the session in the activity folder (using `ScriptApp.getOAuthToken()`; the session URL stays in the script's cache, 6 hours) and answers the byte to send next.
  2. `videoChunk` passes each chunk on to Drive and answers the next byte, or done (then the Log row is written).
  3. After a dropped connection the phone calls `videoStart` again and carries on from where Drive got to.
  - Nothing goes from the phone straight to Drive, so there are no CORS questions and no session URL on the phone.
- **Done – start a new one** finishes a submission: it thanks the member and clears the activity, date, notes and sharing for the next one.

---

## Apps Script notes and limits

### TypeScript

- The full TypeScript language is available (types erase at compile time).
- No Node or browser APIs: no `fs`, `Buffer`, `process`, `window`, `fetch`, `setTimeout`.
- Synchronous I/O only: `UrlFetchApp`, `DriveApp`, `SpreadsheetApp`. async/await gains nothing.
- Pure-JS npm packages work when bundled. Use `Utilities` for base64, hashing and UUIDs.
- 6-minute max execution per call.

### Storage

| Option | Limits | Use for |
|---|---|---|
| PropertiesService | ~9 KB/value, ~500 KB total per store; daily read/write quota | IDs and pointers only |
| CacheService | ~100 KB/entry, max 6 h | Hot reads, rate limiting |
| Google Sheets | Slow, 10M cells, no indexes or transactions, needs locking | Anything the clerk edits: Users, Settings, Log |
| JSON files in Drive | Whole-file read/write, ~100–500 ms, last write wins (lock it) | Internal or larger data, caches |

- 9 KB holds ~250 Drive IDs in one JSON-array value; one ID per key fits ~7,000–8,000 in 500 KB.
- Use `getProperties()` to read all properties in one call.

### Deployment IDs

- Generated by Apps Script per deployment; unique per ward copy.
- **Unchanged** when editing an existing deployment to a new version.
- **Changes** on *New deployment*, archive or delete, or a fresh copy of the template.
- Add a **Ward App → Update deployment** menu item that walks clerks through editing rather than creating a deployment.

---

## Google account

Full guide: `docs/GOOGLE-ACCOUNT-SETUP.md`. Summary:

- A **free personal Google account** works.
- Use a **dedicated account per ward** (e.g. `mesa5.history@gmail.com`), never someone's personal account, so the data survives releases and moves.
- Turn on **2-Step Verification**, with recovery options a second leader can reach.
- **15 GB** is shared across Drive, Gmail and Photos. Photos use little; **video fills it** in a year or two (Google One upgrade or yearly archiving).
- Free-account Apps Script quotas are lower than Workspace, but well above ward-scale usage.

---

## Church guidance

- The Church's **Unit History** tool (`unithistory.churchofjesuschrist.org`) is the official place for ward and stake history stories. This app is the **capture step** that feeds it.
- Coordinate with the stake's **Church history specialist** on the collection process and consent.
- Include a consent flag and a "no minors' faces for social media" option; follow Church guidance on photos of youth and the annual history consent form.

---

## Roadmap

### Prototype first

- [ ] `?w=` survives Add to Home Screen without `start_url` (iOS + Android)
- [ ] iOS dynamic `apple-touch-icon` / title before install

### MVP

- [x] Backend: `info`, `register`, `status`, `upload`, Users/Settings/Log tabs, Ward App menu (Setup, Get ward link)
- [x] Client: install gate, ward config, confirm-ward screen, registration, photo capture + resize, IndexedDB queue with retry/idempotency
- [x] GitHub Pages deploy workflow, CODEOWNERS (placeholder names), CSP
- [ ] Branch protection / ruleset on `main` (GitHub settings)
- [x] `docs/CLERK-SETUP.md`
- [ ] Set `APP_URL` in `backend/src/config.ts` and the real names in `CODEOWNERS`
- [ ] Try on a real ward deployment, an installed iPhone and an Android phone

### Next

- [x] Video: Photo / Video slider, 2-minute recorder, chunked resumable upload
- [ ] `_Inbox` review flow
- [x] Rate limiting and validation
- [ ] Ward App → Build history (year-end draft)
- [ ] Ward App → Update deployment helper
- [ ] Backend update strategy (clerk instructions vs Apps Script library)

### Maybe

- [ ] Short ward codes via `wards.json` (`?w=mesa5`)
- [ ] WebCrypto request signing
- [ ] Export a draft formatted for the Unit History tool
