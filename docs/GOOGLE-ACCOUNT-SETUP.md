# Google Account Setup

How to set up the Google account that owns the Apps Script backend, Sheet and Drive folders. This applies to the Ward History app and the Mission Bike Tracker.

## TL;DR

- A **free personal Google account** (Gmail) works.
- Use a **dedicated account** for the app, never someone's personal account.
- Turn on **2-Step Verification** and give a second trusted person recovery access.
- Watch the **15 GB storage** limit if you store video.

---

## 1. Create a dedicated account

| App | Example account |
|---|---|
| Ward History | `mesa5.history@gmail.com` |
| Mission Bike Tracker | `<mission>.bikes@gmail.com` (owned by the mission office) |

Why dedicated:

- The data survives releases, transfers and people moving away.
- It's kept separate from anyone's personal Drive, email and photos.
- Ownership can be handed over by sharing credentials and recovery options, with no data migration.

## 2. Secure it

- [ ] Strong unique password, stored in a password manager.
- [ ] **2-Step Verification** on (authenticator app or security key preferred over SMS).
- [ ] **Recovery email and phone** that a second responsible person can also reach (bishop, clerk, mission office).
- [ ] Record who holds access, and update it when callings or assignments change.
- [ ] Review **Security → Your devices** and third-party access periodically.

## 3. Storage

- Free accounts get **15 GB**, shared across Drive, Gmail and Google Photos.
- Photos (resized client-side to ~2000 px JPEG) use very little.
- **Video fills it fast.** Expect to hit the limit within a year or two of regular video uploads.
- Options when it gets close:
  - Upgrade with Google One (low monthly cost).
  - Archive previous years (download, or move to another account or storage).
  - Limit video length or resolution in the client.

## 4. Apps Script quotas

- Free accounts have lower daily quotas than Google Workspace (executions, Drive writes, URL fetches, property reads and writes).
- These are well above what one ward or a ~100-bike mission app will use.
- Check current numbers on Google's **Apps Script Quotas** page if usage grows.

## 5. Authorizing the script

The first time the owner runs **Setup** or deploys, Google shows:

> Google hasn't verified this app

This is normal for personal scripts. Click **Advanced → Go to [project name] (unsafe)**, then **Allow**. Only the owner sees this. Members using the PWA never do.

## 6. Web app deployment settings

When deploying (**Deploy → New deployment → Web app**), the first time only:

| Setting | Value |
|---|---|
| Execute as | **Me** (the dedicated account) |
| Who has access | **Anyone** (not "Anyone with Google account") |

- "Anyone with Google account" redirects requests to a login page and breaks the PWA.
- To update later, use **Manage deployments → Edit (pencil) → Version: New version**. This keeps the same deployment ID and URL.
- **Never** use *New deployment* for updates: it creates a new ID and breaks every installed app and link.
- Never hand out the `/dev` (test deployment) URL. It only works for editors.

## 7. Development access (clasp)

To push code from the repo:

1. Sign in to the dedicated account.
2. Enable the **Google Apps Script API** in the account's Apps Script settings.
3. `npx clasp login` (authorizes clasp for that account).
4. `npx clasp clone <SCRIPT_ID> --rootDir dist` (the script ID is in the editor under Project Settings).

Alternatively, share the Sheet or script project with a developer's own Google account as an **Editor** and run clasp from that account. The script still executes as the owner.

## 8. Handoff checklist (when the owner changes)

- [ ] Update the password and store it in the new holder's password manager.
- [ ] Update the recovery email and phone.
- [ ] Re-confirm 2-Step Verification is on the new holder's device.
- [ ] Remove the previous holder's editor access to the Sheet and script, if it was shared separately.
- [ ] Confirm the web app deployment still works (open `?action=info`).
