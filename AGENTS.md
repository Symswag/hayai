# AGENTS.md

Notes for AI agents and contributors working on this repository. User-facing documentation lives in `README.md`.

## Project

**Hayai** (formerly Crunchyroll Utilities) is a Chrome extension (Manifest V3). It works on Crunchyroll, ADN (animationdigitalnetwork.com/.de) and anime-sama (Vidmoly player only), and adds the following to their players:
- auto-skip of segments (intro, outro, recap, preview), with a countdown before each skip;
- local storage of segments, plus optional sync with the user's own Supabase table;
- configurable keyboard shortcuts;
- coloured segment markers on the timeline.

It has no build step, no bundler and no runtime dependencies. The repository folder is loaded as-is with **Load unpacked** in `chrome://extensions`.

## Layout

```
manifest.json                 MV3 manifest; sets the content script load order
_locales/{en,fr}/messages.json  all UI strings (chrome.i18n)
assets/icons/                 icon16/32/48/128.png
src/shared/      loaded in every context
  constants.js   CR: segment types, storage keys, default hotkeys, countdown limits, message names
  i18n.js        I18n.t(key), I18n.translate(root) for data-i18n* attributes, I18n.formatKey(code)
  settings.js    Settings: load/get/save/onChange over chrome.storage.local, with normalizers
  time.js        Time.parse (NaN when invalid) / Time.format
  dom.js         el(tag, props, ...children), a small DOM builder
  cloud.js       Cloud: content/popup → service worker messaging
  ui.css         shared components (.cr-section, buttons, .cr-type-* colours)
src/background/
  service-worker.js  importScripts + message HANDLERS map (checks sender.id)
  supabase.js        Supabase REST client (fetchEpisode, upsertSegment, deleteSegment, testConnection)
  supabase-oauth.js  "Connect with Supabase": OAuth PKCE flow, project choice, table setup
src/content/     injected on every supported platform (manifest content_scripts.matches)
  platforms/         one adapter per platform: crunchyroll.js, adn.js, anime-sama.js (all player-DOM specifics live here)
  bridges/           scripts for a site's top frame when its player is in a cross-origin iframe (anime-sama.js + .css)
  platform.js        Platform.current: adapter picked from location.hostname; documents the adapter interface
  state.js           Session (current episodeId from the adapter, isEnabled() for the per-platform switch)
  segment-logic.js   pure functions: activeSegments, findUpcoming, computeSkipTarget, guessType...
  segment-store.js   local-first store with a pending queue and cloud sync
  player.js          video/container lookup, seek, fullscreen, play/pause
  countdown.js       ring countdown shown before a skip
  highlights.js      timeline markers (idempotent through a signature check)
  menu.js            segment editor panel (#cr-skip-menu)
  player-button.js   the Hayai button (opens the menu) in the player controls
  hotkeys.js         keydown handler (capture phase)
  main.js            entry point: sync loop, video binding, playback tick
src/popup/       popup.html/js/css + hotkey-editor.js
supabase/functions/oauth-token/  Deno Edge Function: OAuth code exchange + revoke (holds the client secret)
test/            Node built-in test runner; load-scripts.js loads the classic scripts into a vm context
```

## Conventions

- **Scripts are classic, not ES modules.** Each file defines one global, e.g. `const Foo = (() => { ... return {...}; })();`. When you add a file, register it in the right load order:
  - in `manifest.json` → `content_scripts.js` (dependencies first, `main.js` last);
  - in `src/popup/popup.html` (`<script>` tags);
  - in `importScripts(...)` in `service-worker.js`.
- **Strings:** never hard-code UI text. Add a key to **both** `_locales/en/messages.json` and `_locales/fr/messages.json`, then use `I18n.t('key')` or a `data-i18n="key"` attribute.
- **DOM:** build nodes with `el()` and use `text`/`textContent` for any data. `innerHTML` (the `svg` prop) is only for the trusted icon strings in `icons.js`, never for storage or cloud data.
- **CSS:** prefix every class and id with `cr-` to avoid clashes with Crunchyroll. Content-script CSS uses `!important` only where Crunchyroll's styles would override it.
- **Accent colour:** use `var(--cr-accent, #f47521)` (plus `--cr-accent-rgb`, `--cr-accent-hover`), never a hard-coded orange. The fallbacks give Crunchyroll orange, which the popup also uses. `main.js` puts `cr-platform-<id>` on `<html>`, and `content.css` sets that platform's accent (ADN: `#0098ff`).
- **Site CSS leaks:** the menu is mounted inside the player, so global site rules reach it (ADN: Tailwind forms, `button { width: 100% }`, styled labels). `content.css` resets them with rules scoped to `#cr-skip-menu`.
- **Settings:** always go through `Settings` (normalized, with defaults merged). The storage keys in `CR.STORAGE_KEYS` must keep their historical values (`cr_skip_types`, `cr_countdown_sec`, `cr_hotkeys_multi`, `cr_supa_url`, `cr_supa_key`) so existing users keep their data.
- **Naming:** the visible name is Hayai (`extName`). Internal names keep the historical `cr` prefix on purpose: the `CR` global, `cr_*` storage keys, `cr-` CSS, and the Supabase project name `crunchyroll-utilities`.
- **Platforms:** shared code never queries a player's DOM directly; it goes through `Platform.current` (see the interface at the top of `platform.js`). To add a platform: write `src/content/platforms/<id>.js`, add it to `ADAPTERS` in `platform.js`, to `CR.PLATFORMS`, to the manifest (`matches` and the script list, before `platform.js`; every entry that loads the content scripts), and add tests in `test/platform.test.js`.
- **Network:** only the service worker calls Supabase. Content scripts and the popup go through `Cloud.*` → `chrome.runtime.sendMessage({ type, ...payload })`. The worker replies `{ ok, data }` or `{ ok: false, error }`. The worker reads credentials itself from `Settings`; they are never sent in messages.
  - Watch out: the message field is `type`, so the segment type is passed as `skipType`.
- **Pure logic** (time maths, skip decisions) goes in `segment-logic.js` / `time.js` and gets unit tests.

## Key behaviours

- **Connect with Supabase (OAuth):**
  - enabled only when `CR.SUPABASE_OAUTH.clientId` and `tokenProxyUrl` are set; otherwise the popup shows the manual setup only;
  - the service worker runs `chrome.identity.launchWebAuthFlow` with PKCE; the code is exchanged through the `oauth-token` Edge Function, never with a secret in the extension;
  - the project list always shows, even with one project: it ends with one "Create a new project" option per organization (`new:<slug>`). `create()` posts `/projects` (name `crunchyroll-utilities[-n]`, random `db_pass`, `region_selection` smart group from the time zone), polls until `ACTIVE_HEALTHY`, then runs the same setup as `select()` with retries;
  - while a project is being created the session holds `creating`; `status()` answers `creating` and resumes the polling if the worker restarted. A failed creation keeps the session with a one-time `notice`, so the user can pick another project;
  - the Management API token is kept in `chrome.storage.session` (`CR.OAUTH_SESSION_KEY`) only while the user picks a project, then revoked and erased;
  - setup runs idempotent SQL (table, RLS, `anon` policy), then stores `https://<ref>.supabase.co` and the public key (publishable first, then legacy anon) in the usual settings, so the sync path is unchanged;
  - the auth window usually closes the popup: the worker keeps going and stores the outcome (`oauth:status`) for the next time the popup opens;
  - `oauth:*` messages are refused when they come from a tab.
- **API keys:** publishable keys (`sb_publishable_...`) are not JWTs, so they are sent in the `apikey` header only; legacy JWT keys also go in `Authorization: Bearer`.

- **Episode IDs** come from the adapter. Crunchyroll IDs are unprefixed (historical data); other platforms prefix theirs (`adn:<videoId>`, `as:<work>/<season>/<lang>/<episode>`). Segments are never shared across platforms: timings differ.
- **Per-platform switch:** `disabledPlatforms` (`cr_disabled_platforms`, empty = all enabled). When the current platform is off, `sync()` removes everything injected and hotkeys (including the MalSync guard) do nothing.
- **Anime-sama:** the site has no player of its own; each episode plays in an iframe of a host (`#playerDF`), reloaded on every episode or player change. Only Vidmoly (JW Player, `ansembed.net`, `vidmoly.*`) is supported.
  - The full content script runs in that iframe (second manifest entry, `all_frames`); the adapter only matches when the direct parent (`location.ancestorOrigins[0]`) is anime-sama.
  - The iframe cannot see the episode: `bridges/anime-sama.js` (third manifest entry, top frame) builds `as:<work>/<season>/<lang>/<episode>` from the URL and `#selectEpisodes`, and answers the adapter's `postMessage` hello (`CR.ANIME_SAMA`). Both sides check the other's origin.
  - The language is part of the ID: VF and VOSTFR segments are separate.
  - Auto next episode (`autoNextEpisode`, on by default): on `ended`, `main.js` calls the adapter's optional `nextEpisode()`. The adapter posts `CR.ANIME_SAMA.NEXT`; the bridge clicks the page's `#nextEpisode` (skipped when it has `nav-btn-disabled`), and the next `EPISODE` message for the new episode carries `autoplay: true` for 30 s, so the reloaded iframe calls `video.play()`.
  - Some Vidmoly HLS streams announce a duration slightly longer than their data: playback waits a fraction of a second before the end and `ended` never fires. `main.js` treats a `waiting`/`stalled` within `SegmentLogic.STALL_END_TOLERANCE` (1 s) of the end, with no progress for 1.5 s, as the end of the episode (once per video, re-armed after seeking back).
  - Fullscreen survives the episode change: the page replaces the iframe, which would end an iframe fullscreen. The adapter intercepts JW Player's fullscreen button and double-click (capture phase, before JW sees them) and posts `CR.ANIME_SAMA.FULLSCREEN`; the bridge then puts the iframe's parent (`.ct-lecteur`, class `cr-as-fullscreen`, styled by `bridges/anime-sama.css`) fullscreen, or exits. JW must not request its own fullscreen first: that consumes the user activation and the browser then refuses the container ("Permissions check failed"). If the browser refuses anyway, the bridge puts the iframe itself fullscreen (old behaviour).
- **Platform features:** a setting that only matters on some platforms is listed in that platform's `features` in `CR.PLATFORMS` (a boolean `Settings` name). The popup shows it under the platform's switch, labelled `feature_<name>`.
- **Popup:** height capped at 560 px; the sections scroll and the Save bar stays at the bottom. Sections are `<details class="cr-group" data-group>`; which ones are closed is kept in the popup's `localStorage` (`cr_popup_closed_groups`), not in settings.
- **Crunchyroll player:** seek with `video.currentTime`; the player follows it. Its progress bar (`data-scrubber`) ignores simulated mouse events, so never seek through it: the bar moves, then snaps back.
- **ADN player:** Video.js 8 in the page DOM. `video.currentTime` is enough to seek; the countdown is mounted in the player root, not the control bar, because Video.js hides the bar when the user is inactive.
- **Episode storage:** each episode is a local record under `cr_episode:<episodeId>`, shaped `{ segments: { intro: {start, end}, ... }, pending: { intro: 'upsert' | 'delete' } }`.
  - Pending operations are flushed on the next load once the cloud is configured.
  - Revision counters discard stale cloud responses.
- **Supabase table:** `episode_skips(episode_id, skip_type, start_time, end_time, updated_at)`, primary key `(episode_id, skip_type)`. Upsert uses `on_conflict=episode_id,skip_type` with `Prefer: resolution=merge-duplicates`.
- **Skip rules** (in `computeSkipTarget`):
  - chained segments are skipped in one jump;
  - the target is clamped to `duration - CR.END_MARGIN` (2 s), so Crunchyroll's "next episode" still triggers;
  - no skip happens in the last seconds of the video.
- **SPA navigation:** Crunchyroll changes episodes without reloading the page. `main.js` resyncs on:
  - a throttled `MutationObserver`;
  - a 1 s fallback interval;
  - `popstate`.

  Everything that `sync()` touches must be idempotent: bind the video once (WeakSet), and only redraw highlights when their signature changes, otherwise the MutationObserver loops.
- **Hotkeys:**
  - active only on `/watch/` pages that have a video;
  - Ctrl, Alt and Meta combinations are ignored;
  - typing in inputs is ignored; a focused button or checkbox only keeps Space and Enter;
  - the menu gives the focus back to the element that had it (`releaseFocus` in `menu.js`) after a mouse click and on close. Text fields and keyboard navigation (`:focus-visible`) keep it.

## Checks

```bash
npm test
```

Runs the unit tests (Node ≥ 18, no install needed). Also run `node --check` on edited JS files.

To check by hand: reload the extension in `chrome://extensions`, then reload a Crunchyroll episode tab. For automated end-to-end runs, Playwright can load the extension with `--load-extension` in a persistent context (`channel: 'chromium'`) and serve a fake `crunchyroll.com` page through `context.route`.

## Release

Bump `version` in `manifest.json`, and the badge in `README.md` with it. Keep the `key` field: it pins the extension ID.

Every change that ships to users bumps the version, in the same commit. The version is `MAJOR.MINOR.PATCH`; bump one part and reset the parts to its right to 0:

| Change | Bump | Example |
|---|---|---|
| Bug fix, small tweak, wording or translation fix, minor addition to an existing feature | PATCH | `1.0.0` → `1.0.1` |
| New feature or new setting, backward compatible (existing settings and data keep working) | MINOR | `1.0.1` → `1.1.0` |
| Breaking change: existing users lose data or settings, must reconfigure, or a feature is removed | MAJOR | `1.1.0` → `2.0.0` |

Changes that never reach users (tests, `AGENTS.md`, README-only edits, tooling) do not bump the version. When one commit mixes several kinds, apply the highest bump only once.
