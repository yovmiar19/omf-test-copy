# A/B test result — 7 Dec 2026, ~10:49 WIB

Method: Playwright (local Chromium), fresh profile per page, 420×800 viewport,
localhost only. Original on :8901, TEST copy on :8902. 3s load, 5 canvas taps
(to trigger turbo like a player), then 60s idle. Read from the game's own
debug hook `window.ufoDebug.state()`.

External scripts (telegram-web-app.js, Adsgram) failed to load in the VM
(no external network) — expected; the game runs fully offline without them.

| Metric (60s window) | Original | TEST copy | Ratio |
|---|---|---|---|
| Fish value caught (`earned`) | 40 | 112 | **2.8×** |
| Coin rate at t=60s | 0.71 /s | 1.83 /s | 2.6× |
| Gem rate at t=60s | 0.027 /s | 0.077 /s | 2.9× |
| Fish on screen | 6 | 12 | 2× |
| Coins in wallet | 0 | 0 | — |

Notes:
- Wallet coins stay 0 in both: caught fish go to the raft-house storage
  (`storeCoin`) first; they only move to the wallet when the raft is tapped
  (harvest). That is the game's own mechanic, unchanged.
- Speedup is ~2.8×, not 10×: with the UFO 10× faster, the bottleneck
  moves to fish spawn rate and the 3-fish carry capacity per trip.
  Next knobs if more speed is wanted: `capacity()` 3 → 10, fish value.
- Screenshots: /tmp/omf-ab-orig.png, /tmp/omf-ab-test.png (banner visible,
  HUD shows +1.8/sec on the test copy).
