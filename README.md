# ⚙️ Hayai

![Version](https://img.shields.io/badge/version-9.8.5-orange.svg)
![Platform](https://img.shields.io/badge/platform-Chrome%20Extension-blue.svg)

*Hayai* (速い) means "fast" in Japanese. Hayai is a lightweight Chrome extension that improves streaming players: auto-skip of intros, outros, recaps and previews, optional cloud sync through Supabase, and customizable keyboard shortcuts. It was formerly called Crunchyroll Utilities.

**Supported platforms:** Crunchyroll, ADN (Animation Digital Network) and anime-sama (with the Vidmoly player, "Lecteur 1"). Each one can be turned off from the popup.

## ✨ Features

* ⏭️ **Auto-skip** of your saved segments, with a configurable countdown before each skip. Chained segments are skipped in one jump, and the video always stops 2 seconds before the end so the player's "next episode" kicks in.
* 💾 **Local-first storage**: segments are saved in the browser immediately and work without any cloud. Changes that could not be sent are queued and retried.
* ☁️ **Cloud sync (optional)** through your own Supabase table, to share segments between devices.
* ⌨️ **Keyboard shortcuts** (play/pause, fullscreen, seek, quick add, menu...), editable from the extension popup.
* 🎨 **Timeline markers**: green = intro, red = outro, yellow = recap, blue = preview.
* 🌐 **Per-platform switch** in the popup, to turn the extension off on one platform only.
* ⏭️ **Next episode** (anime-sama): when an episode ends, the next one opens and starts playing. It can be turned off under Anime-Sama in the popup.
* 🌍 English and French, following the browser language.

## 🚀 Installation

1. Download or clone this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the repository folder (the one containing `manifest.json`).

After updating the files, click **Reload** on the extension card, then reload the Crunchyroll, ADN or anime-sama tab.

## ☁️ Cloud sync setup (Supabase, optional)

### Connect with Supabase (recommended)

1. Click the extension icon, then **Connect with Supabase**.
2. Sign in to Supabase and authorize the extension.
3. Reopen the popup and pick a project in the list:
   - an existing project, then click **Use this project**;
   - or **Create a new project**, then click **Create the project**. The extension creates a project named `crunchyroll-utilities` (its historical name) in your organization, in the region closest to you. This takes 1 to 2 minutes, and you can close the popup in the meantime. Its database password is random: reset it from the Supabase dashboard if you ever need it.

The extension then creates the `episode_skips` table in that project, with row-level security and an access policy for the public key. It reads the project URL and its public API key, saves them, and checks the connection. The Supabase authorization is only used for this setup: the extension revokes it once setup is done.

**Disconnect** removes the stored URL and key. Your segments stay in the browser.

### Manual setup

Open **Manual setup** in the popup to enter the credentials yourself.

1. In the SQL editor, create the table:
   ```sql
   create table episode_skips (
     episode_id text not null,
     skip_type text not null check (skip_type in ('intro', 'outro', 'recap', 'preview')),
     start_time double precision not null,
     end_time double precision not null,
     updated_at timestamptz default now(),
     primary key (episode_id, skip_type)
   );
   ```
   Times are stored to the hundredth of a second. If you created the table earlier with `real` columns, upgrade them with:
   ```sql
   alter table episode_skips
     alter column start_time type double precision,
     alter column end_time type double precision;
   ```
   For a personal project you can disable RLS on this table; otherwise add select/insert/update/delete policies for the `anon` role.
2. Copy the **Project URL** and the **publishable** (or legacy **anon**) API key.
3. Paste both values and click **Save**: the popup tells you whether the connection works.

Segments are stored per platform: Crunchyroll episode IDs are stored as-is, ADN ones with an `adn:` prefix (for example `adn:29344`), anime-sama ones as `as:<work>/<season>/<language>/<episode>` (for example `as:firefly-wedding/saison1/vostfr/1`), so the same table works for all of them.

Segments saved before the cloud was configured are uploaded the next time you open the episode.

### For maintainers: enabling "Connect with Supabase"

The button only appears when `CR.SUPABASE_OAUTH.clientId` and `CR.SUPABASE_OAUTH.tokenProxyUrl` are set in `src/shared/constants.js`.

1. **Create the OAuth app.** In your Supabase organization settings, open **OAuth Apps** and publish an app.
   - Redirect URI: `https://obmkinciladaakcnoagbdlhiccpjcmdn.chromiumapp.org/`. This is the extension ID pinned by the `key` field in `manifest.json`.
   - Scopes: **Projects: Write** (read projects and create a new one), **Organizations: Read**, **Secrets: Read** and **Database: Write**. Without **Organizations: Read** the popup only offers existing projects.
2. **Deploy the token proxy.** This Edge Function keeps the client secret out of the extension. Deploy it to any Supabase project you own:
   ```bash
   supabase secrets set CR_OAUTH_CLIENT_ID=<client id> CR_OAUTH_CLIENT_SECRET=<client secret> \
     CR_OAUTH_REDIRECT_URIS=https://obmkinciladaakcnoagbdlhiccpjcmdn.chromiumapp.org/
   supabase functions deploy oauth-token --no-verify-jwt
   ```
3. **Configure the extension.** Put the client ID and the function URL (`https://<project-ref>.supabase.co/functions/v1/oauth-token`) in `CR.SUPABASE_OAUTH`.

## 🎮 Usage

1. Open an episode and click the Hayai button (⏩ with a small gear) in the player controls (or press `M`).
2. The form is pre-filled from the current position; choosing another type updates the end (end of the episode for a preview, start + 1:30 otherwise). Adjust the start/end and click **Save segment**.
3. Or use the quick-add shortcuts (`I` intro, `O` outro, `U` smart add) to save a 90-second segment from the current time. Once an outro is saved, smart add after its start saves a preview that runs to the end of the episode.
4. Delete a segment with ✖ in the list.

## 🧑‍💻 Development

```
manifest.json
_locales/{en,fr}/messages.json   translations (chrome.i18n)
assets/icons/                    extension icons
src/shared/      code shared by every context (constants, settings, i18n, time, DOM, cloud messaging, common CSS)
src/background/  service worker: Supabase REST client and OAuth connection
supabase/functions/oauth-token/  Edge Function that exchanges OAuth codes (keeps the client secret)
src/content/     content script injected in the supported players (player, skip engine, countdown, menu, shortcuts)
  platforms/     one adapter per platform (crunchyroll.js, adn.js): everything that depends on its player's DOM
src/popup/       extension popup (settings and shortcut editor)
test/            unit tests (Node's built-in test runner)
```

The scripts are plain (non-module) scripts: each file defines one global object, and the load order is set in `manifest.json` (content script), `popup.html` and `importScripts` (service worker).

Run the tests with:

```bash
npm test
```
