# Ward History: clerk setup

For the ward clerk, or whoever looks after the ward's history. It takes about
15 minutes and you only do it once. You don't need GitHub or any programming.

## Before you start

You need a **dedicated Google account for the ward**, for example
`mesa5.history@gmail.com`. Don't use your personal account: the photos must
stay with the ward when callings change. See `GOOGLE-ACCOUNT-SETUP.md`.

## 1. Copy the template

1. Sign in to the ward's Google account.
2. Open the **Ward History template** link from the maintainers.
3. **File → Make a copy**. Name it something like "Mesa 5th Ward History".

## 2. Run Setup

1. In your copy, open the **Ward App** menu (it appears a few seconds after the
   Sheet opens) and choose **Setup**.
2. Google asks for permission. You'll see **"Google hasn't verified this app"**.
   This is normal for a ward's own script: click **Advanced → Go to … (unsafe)
   → Allow**.
3. Setup creates the **Users**, **Settings** and **Log** tabs, and a
   **Ward History** folder in the ward's Drive.

You can run Setup again at any time. It only adds what is missing.

## 3. Fill in Settings

| Key | What to put |
|---|---|
| `wardName` | Mesa 5th Ward |
| `stakeName` | Mesa Arizona Stake |
| `unitNumber` | Optional |
| `color` | The app's accent color, e.g. `#1f5f8b` |
| `logoFileId` | Optional: the Drive file ID of a small logo (PNG/JPEG, under 70 KB) |
| `activityTypes` | Comma-separated list members choose from |
| `version` | Add 1 whenever you change these settings, so phones pick up the change |
| `maxPhotoMB` | Largest photo accepted (default 8) |
| `maxVideoMB` | Largest video accepted (default 100). Videos are limited to 2 minutes; one recorded in the app is about 25 MB |
| `rateLimitPer10Min` | Uploads allowed per phone every 10 minutes (default 30) |
| `approveNewPhones` | `yes` (default): new phones can upload at once and you block any you don't want. `no`: each phone waits for you to approve it |

## 4. Deploy the web app

1. **Extensions → Apps Script**, then **Deploy → New deployment**.
2. Type: **Web app**.
3. **Execute as: Me**, and **Who has access: Anyone**. Choose *Anyone*, not
   "Anyone with Google account": that one sends members to a login page and
   breaks the app.
4. **Deploy**.

## 5. Share the ward link

Back in the Sheet: **Ward App → Get ward link**. The first time, it asks for
the **Web app URL**: in Apps Script open **Deploy → Manage deployments**, copy
the Web app URL (it ends in `/exec`) and paste it in. The Sheet remembers it.

Copy the ward link it shows and share it with members by text, email or the
ward newsletter. Opening it lets them **request** access. Nobody can upload
until you approve them.

If you ever paste the wrong URL, use **Ward App → Set web app URL**.

## 6. Keep an eye on members

Everyone who signs up appears as a row in the **Users** tab, showing the name
they typed and their device (for example "iPhone · Safari").

- With `approveNewPhones` = `yes` (the default), new rows start as
  **Approved**: they can upload straight away.
- With `approveNewPhones` = `no`, new rows start as **Pending**: set
  **Approved** to let that phone upload.
- Set **Blocked** to cut off a phone at any time (someone you don't know, or a
  lost phone). Blocking takes effect on the phone's next upload.

If someone reinstalls the app or gets a new phone, they show up again as a new
row.

## Where the photos go

```
Ward History/
  2026/
    2026-12-07 Christmas Party/
      2026-12-07_ChristmasParty_001.jpg
      notes.md
```

Each upload is also one row in the **Log** tab: date, activity, notes, who sent
it, a link to the file, and whether it's OK for social media.

## Updating the web app later

If the maintainers release a new version:

1. In the Sheet: **Ward App → Setup**. If Google asks for permission again (a new
   version may need one, such as "Connect to an external service" for video
   uploads), allow it.
2. **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy**.

**Never click "New deployment" again.** It creates a new link, and every
member's installed app stops working.
