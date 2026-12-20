# BetaChat Desktop — Windows installer + portable exe

BetaChat for a computer: a small Electron shell that opens the **live BetaChat
website** (`https://betachat.pages.dev/`) in its own window. Source lives here
(`desktop/` inside the BetaChat repo); the built files land in `desktop/dist/`
(git-ignored).

| Target | Artifact | Size | SHA-256 |
| --- | --- | --- | --- |
| Installer | `dist/BetaChat-Setup-133.0.0.exe` | 121,693,433 bytes (116.06 MB) | `C2B597E41BFA61C40768CB7E8B6364F30F00BE1EA73FD872B5327B97AC8B27CE` |
| Portable | `dist/BetaChat-Portable-133.0.0.exe` | 110,762,901 bytes (105.63 MB) | `1BEAE9C1BA8CE7F1F87E042BE45B321A50B7238007E289B0D054D4E300C5A273` |

Version `133.0.0` matches the current site snapshot (v133, 20 Dec 2026). Bump
`desktop/package.json`'s `version` together with the site version when the site
changes; the shell itself loads the production site on every launch, so a web
deploy never needs a new desktop build.

## What the shell adds

| | |
|---|---|
| Window | 1280×840 default, min 360×520, remembers size/position/maximized (`%APPDATA%\BetaChat\window-state.json`) |
| App icon | BetaChat "B" icon (`build/icon.png` → `build/icon.ico` via `png-to-ico`) |
| Offline page | `offline.html` — Bangla "ইন্টারনেট নেই" + retry when the page cannot load |
| Permissions | Notifications, microphone/camera (`media`), clipboard — only for the BetaChat origin; everything else denied |
| Sign-in popups | Google/Firebase auth popups open in an in-app child window; other links open in the default browser |
| User agent | Plain Chrome UA (without `Electron/…`) so Google sign-in is not rejected as an embedded browser |
| Menu | Hidden (`Alt` shows it): File, Edit, View (reload, zoom, DevTools), Help → GitHub / About |
| Instance | Single instance — a second launch focuses the existing window |
| Data | Session lives in `%APPDATA%\BetaChat`; installer uninstall keeps it (`deleteAppDataOnUninstall: false`) |

## Install (installer)

1. Run `BetaChat-Setup-133.0.0.exe`.
2. Choose the folder (default per-user `%LOCALAPPDATA%\Programs\BetaChat`) → Install.
3. "BetaChat" shortcut appears on the Desktop and Start Menu; sign in once.
4. Uninstall: Settings → Apps → BetaChat (or `Uninstall BetaChat.exe` in the folder).

## Run without installing (portable)

Double-click `BetaChat-Portable-133.0.0.exe` — no install, no shortcuts, no
registry. It extracts the app to a temp folder on each launch (about 10–15 s
on first paint, ~110 MB) and removes it on exit. Sign-in/session still lives in
`%APPDATA%\BetaChat`, so it is shared with the installed app.

The installer and the portable exe are **unsigned** (no code-signing
certificate), so Windows SmartScreen says "Unknown publisher" → **More info →
Run anyway**.

## Rebuild

```powershell
cd desktop
npm ci
npm run dist        # → dist\BetaChat-Setup-<version>.exe + dist\BetaChat-Portable-<version>.exe
npm run pack        # unpacked only → dist\win-unpacked\BetaChat.exe
npm start           # run from source (electron .)
```

- Electron `45.8.2`, electron-builder `26.18.0`, png-to-ico `3.0.2` (devDependencies).
- `package.json` → `build` holds the electron-builder config: `appId
  cv.aethonlab.betachat`, NSIS assisted installer (per-user, folder choosable,
  desktop + Start Menu shortcut, run after finish), and the `portable` target.
- Needs Windows (NSIS on Linux would require Wine).
- The icon is regenerated on every `dist`/`pack`: `node scripts/make-icon.mjs`.

## CI (GitHub Actions)

`.github/workflows/release.yml` has a `desktop` job (`windows-latest`):

- `npm ci` then `npm run dist` in `desktop/` (with `CSC_IDENTITY_AUTO_DISCOVERY=false`);
- uploads artifact **`betachat-desktop`** containing both exes on every push /
  tag / manual dispatch;
- the `release` job (on `v*` tags) attaches `artifacts/betachat-desktop/*.exe`
  to the GitHub release next to `betachat-web.zip` and `app-debug.apk`.

The `web` and `apk` jobs exclude `desktop/` from the site bundle (`rsync
--exclude='desktop'`).

## Verification (done 20 Dec 2026 ~06:00 BD, Windows laptop)

Helper: `agent_workspace/desktop-build/cdp-check.mjs <port> [shot.png] [reload]`
connects to a running app over `--remote-debugging-port` and reports page
title/URL/DOM, console errors and a screenshot.

| Check | Result |
|---|---|
| `dist/win-unpacked/BetaChat.exe` | title `BetaChat`, URL `https://betachat.pages.dev/`, SW active, `window.betachatDesktop.isDesktop === true`, 0 console errors / 0 exceptions |
| Installer silent install `/S /D=<temp>` | exit 0; `BetaChat.exe` (251,170,816 bytes, ver 133.0.0) + uninstaller; Desktop + Start Menu shortcuts created |
| Installed `BetaChat.exe` | loads live site, 0 console errors |
| Silent uninstall `/S` | folder + both shortcuts removed |
| Portable `BetaChat-Portable-133.0.0.exe --remote-debugging-port=9336` | CDP up ~12 s, title `BetaChat`, URL live site, ready complete, SW active, 0 console errors |
| Visual | sign-in screen renders correctly (`agent_workspace/desktop-build/packaged-shot.png`, `portable-shot.png`) |

Not tested with a real account: sign-in, sending messages, voice-note
microphone, desktop notification. Google's OAuth page may still refuse an
embedded Electron browser; email + password is the same as the website.

## Not included

- Code-signing certificate — needs a paid certificate from the owner. Once the
  owner adds repo secrets `WIN_CSC_LINK` (base64/path of the `.pfx`) and
  `WIN_CSC_KEY_PASSWORD` in GitHub → Settings → Secrets and variables → Actions
  (never in chat, never in files), the CI build signs both exes automatically;
  Windows SmartScreen "Unknown publisher" goes away after the cert builds
  reputation. For local builds use `CSC_LINK` + `CSC_KEY_PASSWORD` instead.
- Auto-updater — not needed while the shell loads the live site; only shell
  changes require a new installer.
