#!/usr/bin/env python3
"""Build the Old Man Fishing TEST copy (fast boat) from the pristine original.

Reads /tmp/omf-index.html (downloaded from the public repo 7 Dec 2026),
applies ONLY the replacements listed below, asserts each matches exactly
once, and writes index.html in this directory.

What changes (and why):
 1. flySpeed 70 -> 700        UFO (the collector) flies 10x faster.
 2. beamPower 48 -> 480       rod beam 10x stronger/faster.
 3. tap turbo 3s -> 30s       one tap = 30s of 1.4x speed instead of 3s.
 4. fish cap 6 -> 12, spawn 0.6-1.6s -> 0.2-0.6s
                              so the faster collector never starves.
 5. Red TEST banner at the top so the copy is never mistaken for the real game.
 6. Optional ?initData= hook: a tiny shim BEFORE the game script that
    stubs window.Telegram.WebApp from an initData pasted in the URL (or
    saved in localStorage). Lets the copy talk to the real server with a
    TEST Telegram account. Without it the copy runs OFFLINE (coins and
    upgrades only, no gems, no server). The shim never runs when the page
    is opened inside real Telegram (window.Telegram already exists).

What does NOT change:
 - No auto-harvest, no fake harvest amounts, no withdrawal automation.
 - Harvest still uses the game's own code and is still capped by the
   server-side ad quota. Coins/upgrades are still earned by playing.
 - No granted coins, levels, maps or gems.
"""
import hashlib, pathlib, sys

SRC = pathlib.Path('/tmp/omf-index.html')
OUT = pathlib.Path(__file__).parent / 'index.html'

REPLACEMENTS = [
    ('const flySpeed = () => 70 * spdMul(S.lv.speed)',
     'const flySpeed = () => 700 * spdMul(S.lv.speed)'),
    ('const beamPower = () => 48 * beamMul(S.lv.beam)',
     'const beamPower = () => 480 * beamMul(S.lv.beam)'),
    ('turbo = 3;',
     'turbo = 30;'),
    ('const want = 6;',
     'const want = 12;'),
    ('spawnT = rnd(0.6, 1.6);',
     'spawnT = rnd(0.2, 0.6);'),
    ('<body>\n<div id="app">',
     '<body>\n<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#d00;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">TEST COPY - SPEED x10 - BUKAN GAME ASLI</div>\n<div id="app">'),
]

SHIM = '''<script>
/* OMF TEST SHIM: only runs when NOT inside real Telegram. Lets the test
   copy use a pasted ?initData= (24h validity) so it can talk to the real
   server with a TEST Telegram account. Delete this block for offline-only. */
(function () {
  try {
    var q = new URLSearchParams(location.search);
    var id = q.get('initData');
    if (id) { try { localStorage.setItem('omf_test_initData', id); } catch (e) {} }
    else { try { id = localStorage.getItem('omf_test_initData'); } catch (e) {} }
    if (id && !window.Telegram) {
      var u = null, ad = 0;
      try {
        var p = new URLSearchParams(id);
        var us = p.get('user'); if (us) u = JSON.parse(us);
        ad = parseInt(p.get('auth_date') || '0', 10);
      } catch (e) {}
      window.Telegram = { WebApp: {
        initData: id,
        initDataUnsafe: { user: u, auth_date: ad },
        ready: function () {}, expand: function () {},
        disableVerticalSwipes: function () {}, setHeaderColor: function () {},
        HapticFeedback: { notificationOccurred: function () {}, impactOccurred: function () {}, selectionChanged: function () {} },
        isVersionAtLeast: function () { return false; },
        requestWriteAccess: function () {}
      }};
    }
  } catch (e) {}
})();
</script>
'''

def main():
    src = SRC.read_text(encoding='utf-8')
    print('original sha256:', hashlib.sha256(src.encode()).hexdigest())
    print('original bytes:', len(src.encode()))
    for old, new in REPLACEMENTS:
        n = src.count(old)
        assert n == 1, f'REPLACEMENT NOT UNIQUE ({n}x): {old!r}'
        src = src.replace(old, new)
        print(f'patched: {old[:60]!r}')
    # Insert the shim immediately before the main game <script> (the last one).
    marker = 't _t0 = performance.now()'
    idx = src.find(marker)
    assert idx > 0, 'main game script marker not found'
    script_open = src.rfind('<script>', 0, idx)
    assert script_open > 0, 'main game <script> tag not found'
    src = src[:script_open] + SHIM + src[script_open:]
    print('shim inserted before main game script')
    OUT.write_text(src, encoding='utf-8')
    print('wrote', OUT, len(src.encode()), 'bytes')
    print('test sha256:', hashlib.sha256(src.encode()).hexdigest())

if __name__ == '__main__':
    main()
