# Bookshelf

"Do I already own it?" A read-only browser for a Calibre library backed up to Google Drive.
This repository holds only the app: no books, no catalogue, no keys.

## 1. Put it online (GitHub Pages)
1. Put these files at the top level of a repository (for example `bookshelf`).
2. Repository **Settings > Pages > Deploy from a branch > main / (root)**.
3. The address will be `https://carajp.github.io/bookshelf/`.

## 2. Let it read your Drive (once, about ten minutes)
Do this signed in as the Google account that holds the Calibre backup.

1. Open https://console.cloud.google.com/auth/overview/personal and create a project in **Personal** mode
   (only your own account can use it, with no verification or "unverified app" screen).
2. In **APIs & Services > Library**, find **Google Drive API** and press **Enable**.
3. Create an OAuth client of type **Web application**. Under **Authorised JavaScript origins** add
   `https://carajp.github.io` (no folder, no trailing slash).
4. Copy the client ID (ends `.apps.googleusercontent.com`). No client secret is needed.

If Personal mode is not offered: choose an External app, publish it "In production", and click past
the "unverified app" warning when you sign in. Google's menu names change from time to time.

## 3. On the tablet
1. Open the address in Chrome, press ⚙, paste the client ID.
2. Press **Update library from Google Drive** and sign in.
3. Chrome menu > **Add to Home screen > Install**.

## Day to day
- Searching works offline. The header shows the catalogue's date.
- Press ⚙ > Update when you want newer books. Google sign-in lasts about an hour, so it asks again
  for updates, downloads and covers you have not seen yet.
- Covers are saved as you scroll past them. "Fetch all covers" gets the lot in one go (on Wi-Fi).
- Downloads go to the Downloads folder. Kindle formats are converted to EPUB on the tablet.
  KFX-only and copy-protected books cannot be converted.

## Read-only
The app requests `drive.readonly`, which lets it read your whole Drive (Google offers no
"just this folder" read permission of this kind), and it only ever sends GET requests.
