// OMF blob-patch snippet (Mode 2 of omf-fast-boat v1.5, standalone).
// Run in the game tab console AFTER the page loads. It re-fetches the
// game HTML, applies the same speed/Lv999/map replacements, then navigates
// to a blob URL carrying location.hash (initData) with it.
(function () {
  var REPS = [
    ['const flySpeed = () => 70 * spdMul(S.lv.speed)',
     'const flySpeed = () => 700 * spdMul(S.lv.speed)'],
    ['const beamPower = () => 48 * beamMul(S.lv.beam)',
     'const beamPower = () => 480 * beamMul(S.lv.beam)'],
    ['turbo = 3;',
     'turbo = 30;'],
    ['const want = 6;',
     'const want = 12;'],
    ['spawnT = rnd(0.6, 1.6);',
     'spawnT = rnd(0.2, 0.6);'],
    // Upgrade tanpa iklan: baris ini cuma ada di buy() (1x di file) — tombol
    // upgrade lain (kuota +4.76, X2, super, tas coin) tetap pakai iklan asli.
    // Dengan ini, tap tombol upgrade 3x (progress lokal 1/3, 2/3, 3/3) = naik
    // 1 level, tanpa iklan diputar. Level cuma lokal; gem tetap dibatasi kuota.
    ['if (!await showAd()) return;',
     'if (false) return;'],
    // Semua upgrade gratis (biaya koin = 0) + semua map gratis (harga = 0).
    // cost() cuma dipakai buy() upgrade; harga map cuma dipakai beli map.
    ['const cost = (k) => Math.floor(UP_COST_MULT * UPS[k].base * Math.pow(UPS[k].grow, S.lv[k]));',
     'const cost = (k) => 0;'],
    ['price: 5e3', 'price: 0'],
    ['price: 25e3', 'price: 0'],
    ['price: 1e5', 'price: 0'],
    ['price: 4e5', 'price: 0'],
    ['price: 15e5', 'price: 0'],
    ['price: 5e6', 'price: 0'],
    ['price: 16e6', 'price: 0'],
    ['price: 5e7', 'price: 0'],
    ['price: 12e7', 'price: 0'],
    ['price: 3e8', 'price: 0'],
    // Unlock: level 999 (game tidak punya level cap — 999 = max efektif,
    // pengali speed/beam sudah mentok jauh sebelum itu) + semua 11 map +
    // pindah ke Legendary Ocean (m11, mult 7x, pengali panen max 1,5x).
    // Disuntik di 2 tempat karena save dimuat async: (1) sesudah fresh()
    // (kalau belum ada save), (2) sesudah S = s di callback load()
    // (kalau ada save). Math.max = progress di atas 999 tidak dihapus.
    ['let S = fresh();',
     'let S = fresh();\n  S.lv = {speed: Math.max(S.lv.speed, 999), beam: Math.max(S.lv.beam, 999), cargo: Math.max(S.lv.cargo, 999), value: Math.max(S.lv.value, 999)};\n  S.maps = [...new Set([...(S.maps || []), "m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9", "m10", "m11"])];\n  S.map = "m11";'],
    ['S = s;',
     'S = s;\n      S.lv = {speed: Math.max(S.lv.speed, 999), beam: Math.max(S.lv.beam, 999), cargo: Math.max(S.lv.cargo, 999), value: Math.max(S.lv.value, 999)};\n      S.maps = [...new Set([...(S.maps || []), "m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9", "m10", "m11"])];\n      S.map = "m11";'],
    ['<body>\n<div id="app">',
     '<body>\n<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">FAST BOAT x10 + MAX LV999 + LEGENDARY OCEAN aktif (Tampermonkey) — game + save ASLI</div>\n<div id="app">']
  ];
  function countOccurrences(hay, needle) { return hay.split(needle).length - 1; }
  function patch(html) {
    for (var i = 0; i < REPS.length; i++) {
      if (countOccurrences(html, REPS[i][0]) !== 1) return null;
      html = html.split(REPS[i][0]).join(REPS[i][1]);
    }
    return html;
  }
  try { window.stop(); } catch (e) {}
  fetch(location.href, { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) {
      var patched = patch(html);
      if (patched === null) { console.log('OMF-PATCH: replacement mismatch, aborting'); return; }
      var url = URL.createObjectURL(new Blob([patched], { type: 'text/html' }));
      location.replace(url + location.hash);
    })
    .catch(function (e) { console.log('OMF-PATCH fetch failed: ' + e); });
})();
