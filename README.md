# Band Switch: band lock for Huawei 4G/5G routers

Log in to a Huawei HiLink router, see the band and tower it is connected to, and choose which LTE bands it may use.
It talks to the same built-in router API (`http://192.168.8.1/api/...`) that Windows tools like LTE H-Monitor use.

* Shows the connected band, tower (eNB) and sector, PCI, EARFCN, bandwidth, RSRP / RSRQ / SINR, live every 3 s
* Lists the bands your router supports, grouped by frequency, and applies any combination
* Network mode (Auto / 4G only / 5G only …, whatever the router offers)
* Saved combinations for one-tap switching, plus a log of where the router landed after each change
* "Reset to automatic" (all bands, Auto) to undo everything

<p>
  <img src="docs/connect.png" width="260" alt="Connect screen">&nbsp;
  <img src="docs/dashboard.png" width="260" alt="Live band, tower and signal with band selection">
</p>

Verified on a real **Huawei 5G CPE Pro H112-370**: encrypted SCRAM login, live readings, and
switching between B3 and B5. Older login types (B315/B525/B618-style SHA-256, HiLink sticks) are tested against a
simulated router.

## Download

Get the files from the [latest release](../../releases/latest) (or build them, see below).

| File | Use it on |
| --- | --- |
| `BandSwitch-1.0.apk` | Android 5.0 or newer |
| `band-switch.user.js` | iPhone/iPad Safari (free *Userscripts* app), Mac Safari, Chrome/Firefox/Edge (Tampermonkey or Violentmonkey) |
| `band-switch-bookmarklet.txt` | Any browser, as a bookmark |

## Install

**Android**
1. Open `BandSwitch-1.0.apk` on the phone and allow installing from that app when asked.
2. If Play Protect warns about an unknown developer, choose *More details → Install anyway* (the app is self-signed).
3. Join the router's Wi-Fi, open Band Switch, enter `http://192.168.8.1`, username `admin` and the router password.

**iPhone (Userscripts app, recommended)**
1. Install **Userscripts** (free, App Store), open it once and pick a folder for scripts.
2. Save `band-switch.user.js` into that folder with the Files app.
3. Turn the extension on: *Settings → Safari → Extensions → Userscripts* (iOS 18: *Settings → Apps → Safari → Extensions*), and allow it on 192.168.8.1.
4. Open `http://192.168.8.1` in Safari and tap the **Bands** button at the bottom right.

**iPhone (bookmark instead)**
Bookmark any page, edit the bookmark, name it *Band Switch* and replace its address with the whole text of
`band-switch-bookmarklet.txt`. On the router page, open Bookmarks and tap *Band Switch*.

If your router uses another address, add an `@match http://<address>/*` line to the userscript.

## Good to know

* Every band change makes the router reconnect for a few seconds.
* If you lock a band with no coverage, the router loses internet but the phone can still reach it over Wi-Fi.
  Open the app and tap **Reset to automatic**. (The Android app deliberately sends its requests over the Wi-Fi
  network, even when Android marks it as having no internet.)
* *5G only* drops the connection where there is no 5G.
* **Tower (cell) lock** is not exposed by the H112-370 firmware (`api/ntwk/celllock` answers 100002). To move to
  another tower, allow only a band that tower uses and watch the Tower number.
* The router's API sets LTE bands 1–64 only (not B66/B71). 2G/3G band settings are left untouched.
* The Android app stores the password (if *Remember* is on) in its private app storage.

## How it works

| Step | Endpoint |
| --- | --- |
| Session cookie + CSRF tokens | `GET /` (meta `csrf_token`), `GET /api/webserver/token`, `GET /api/webserver/SesTokInfo` |
| Login method | `GET /api/user/state-login` (`password_type`) |
| SCRAM login (newer firmware) | `POST /api/user/challenge_login`, `POST /api/user/authentication_login` |
| Older login | `POST /api/user/login` (password = b64(sha256(user + b64(sha256(pw)) + token)) or b64(pw)) |
| Supported bands / modes | `GET /api/net/net-mode-list` |
| Current setting / change it | `GET` / `POST /api/net/net-mode` (`NetworkMode`, `NetworkBand`, `LTEBand` bitmask: band N = bit N-1) |
| Live signal | `GET /api/device/signal` |

Every POST needs a single-use `__RequestVerificationToken`; new ones come back in response headers.
Huawei's SCRAM swaps HMAC key and message compared with RFC 5802. Protocol details follow
[Salamek/huawei-lte-api](https://github.com/Salamek/huawei-lte-api); this is an independent JavaScript/Java implementation.

Code layout: `src/core.js` (API client, pure-JS SHA-256/HMAC/PBKDF2 because the router page is plain http),
`src/ui.js` (the screen), `src/embed.js` (browser overlay), `android/` (WebView app; `RouterHttp.java` does the HTTP).

## Build and test

Needs Ubuntu packages `aapt apksigner zipalign dalvik-exchange android-sdk-platform-23`, a JDK, Node 18+ and Python 3.

```
./build.sh                       # -> dist/BandSwitch-1.0.apk, band-switch.user.js, band-switch-bookmarklet.txt
python3 test/mock_router.py &    # simulated routers: H112 (SCRAM) :8081, B525 (SHA-256) :8082, E3372 (base64) :8083
node test/test_core.mjs          # API client: crypto vectors, all login types, bands, token/session recovery
node test/test_ui.mjs            # screens in headless Chrome (needs Playwright + Chrome)
python3 test/test_github_lib.py  # Salamek/huawei-lte-api against the same simulated routers
```

The first build creates a new signing key. To install a self-built APK over this one, uninstall the old app first.
