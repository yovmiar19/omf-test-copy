# Old Man Fishing — TEST COPY (fast boat)

Test copy of the public game `ong-lao-cau-ca` (loankoko9988-pixel), built
2026-12-07 for Yovmi's testing only. **Not the real game. Do not use on the
main account. Use test Telegram accounts only.**

## What changed (exact, reviewable — see `patch.py`)

| # | Change | Effect |
|---|--------|--------|
| 1 | `flySpeed` 70 → 700 | UFO collector flies 10× faster |
| 2 | `beamPower` 48 → 480 | Rod beam 10× stronger |
| 3 | tap turbo 3s → 30s | One tap = 30s of 1.4× speed |
| 4 | fish cap 6 → 12, spawn 0.6–1.6s → 0.2–0.6s | Faster collector never starves |
| 5 | Red `TEST COPY - SPEED x10` banner | Never mistaken for the real game |
| 6 | Optional `?initData=` shim | Lets the copy talk to the real server with a TEST Telegram account |

## What did NOT change

- No auto-harvest, no fake harvest amounts, no withdrawal automation.
- Harvest still uses the game's own code and is still capped by the
  server-side ad quota (~4.76 gems/ad, min withdraw 1000 gems).
- No granted coins, upgrade levels, maps or gems — everything is still
  earned by playing, just faster.
- The copy has its OWN save (different origin) — it never touches the
  real game's save on github.io.

## How to run

Offline (coins + upgrades only, no server, no gems):

```
python3 -m http.server 8902   # from this directory
# open http://localhost:8902/ in Chrome
```

With a TEST Telegram account (server features on, quota still applies):

1. On PC, open Telegram Web (web.telegram.org), open the REAL game
   (@OldManFishingBot) as the test account.
2. Open DevTools console, run `window.Telegram.WebApp.initData`, copy the
   whole string (valid 24h).
3. Open `http://localhost:8902/?initData=<paste, URL-encoded>`.
   The initData is saved in localStorage, so the next visit works without
   the parameter until it expires (24h).

## A/B test (run by Muse, 7 Dec 2026)

60s idle, fresh profile, localhost, original vs test copy — see
`ab-test.js` and its output. Numbers recorded in `AB-RESULT.md`.
