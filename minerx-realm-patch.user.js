// ==UserScript==
// @name         MinerX Realm — Auto-Claim Storage Penuh + Auto-Start Mining
// @namespace    yovmiar19-minerx-realm-patch
// @version      1.0
// @description  MinerX Realm (@MinerXRealmBot, idle mining): (1) AUTO-CLAIM storage pet saat PENUH (kapasitas 6/8/12/16/24 jam, akrual berhenti/terbuang saat penuh) via handler ASLI onStorageClaimClick() -> POST /api/storage/claim, TANPA iklan (guard persis storageTick: hasPet + elapsed>=capacity, poll 60 dtk, cooldown 3 mnt). (2) AUTO-START siklus mining saat idle dan kuota siklus harian masih ada via onMiningButtonClick() jalur Start (tanpa iklan). Claim mining SENGAJA TIDAK diotomatiskan: game menggerbanginya dengan iklan asli (runAdGate GigaPub/AdsGram) — tap Claim + tonton iklan tetap manual. v1.0 (12 Des 2026). Ekonomi server-authoritative (semua /api/*, rate pet/storage/siklus dihitung server dari timestamp) — multiplier client efeknya nol, tidak disentuh. Jalan di halaman game ASLI (HTML satu file 583 KB hasil patch ditempel sebagai blob, fetch('/api...') + aset root-relatif ditulis ulang absolut ke Worker) jadi tetap nyambung server + save asli. TIDAK bypass iklan, TIDAK auto-withdraw/deposit/exchange/beli/upgrade, TIDAK multi-account, TIDAK falsifikasi laporan ke server. Iklan task/bonus/claim mining TETAP jalan normal.
// @author       Alya (untuk Yovmi)
// @match        https://minerxrealm.zekobusiness0.workers.dev/*
// @match        https://minerxrealm.zekobusiness0.workers.dev*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  var AUTO_CLAIM_STORAGE = true; // claim storage pet otomatis saat penuh
  var AUTO_START_MINING = true;  // mulai siklus mining otomatis saat idle
  var POLL_MS = 60000;
  var COOLDOWN_MS = 180000;
  // ================================

  if (location.protocol === 'blob:') return;
  try { if (sessionStorage.getItem('mxr_patch_nopatch_v10')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  var WORKER = 'https://minerxrealm.zekobusiness0.workers.dev';

  function countOccurrences(hay, needle) {
    return hay.split(needle).length - 1;
  }

  // Hook ditempel sebelum </body>, setelah script utama game:
  // storageState/miningState/onStorageClaimClick/onMiningButtonClick
  // adalah state+handler ASLI game (classic script top-level).
  // Guard storage persis storageTick(): penuh = elapsed>=capacity.
  // Guard mining: idle (startedAt null) + siklus harian belum habis +
  // data user sudah tersinkron (storageState.synced) supaya tidak
  // start buta sebelum fetchUserData selesai. Jalur Start tidak
  // beriklan; jalur Claim (ad-gated) tidak pernah dipanggil poller
  // karena startedAt terisi selama siklus berjalan/selesai.
  function hookCode() {
    return '<script>\n' +
      'window.__MXR_PATCH__={autoClaimStorage:' + (AUTO_CLAIM_STORAGE ? 'true' : 'false') +
      ',autoStartMining:' + (AUTO_START_MINING ? 'true' : 'false') +
      ',lastClaim:0,claims:0,lastStart:0,starts:0};\n' +
      'function __mxrTick(){try{\n' +
      'var P=window.__MXR_PATCH__;\n' +
      'if(P.autoClaimStorage&&typeof storageState!=="undefined"&&storageState.hasPet&&!storageClaimBusy' +
      '&&Date.now()-P.lastClaim>=' + COOLDOWN_MS + '){\n' +
      'var elapsed=Math.min(storageState.capacitySeconds,storageState.elapsedAtSync+(Date.now()-storageState.syncedAtMs)/1000);\n' +
      'if(elapsed>=storageState.capacitySeconds){P.lastClaim=Date.now();P.claims++;onStorageClaimClick();}\n' +
      '}\n' +
      'if(P.autoStartMining&&typeof miningState!=="undefined"&&typeof storageState!=="undefined"&&storageState.synced' +
      '&&!miningState.startedAt&&!miningBusy&&miningState.cyclesToday<miningState.cyclesMax' +
      '&&Date.now()-P.lastStart>=' + COOLDOWN_MS + '){\n' +
      'P.lastStart=Date.now();P.starts++;onMiningButtonClick();\n' +
      '}\n' +
      '}catch(e){}}\n' +
      'setTimeout(__mxrTick,15000);\n' +
      'setInterval(__mxrTick,' + POLL_MS + ');\n' +
      '</' + 'script>\n';
  }

  function patchHtml(html) {
    // Verifikasi simbol hook ada persis sekali (definisinya).
    var anchors = [
      'function onStorageClaimClick(){',
      'function onMiningButtonClick(){',
      'function storageTick(){',
      'var storageState = {',
      'var miningState = {'
    ];
    for (var i = 0; i < anchors.length; i++) {
      if (countOccurrences(html, anchors[i]) !== 1) return null;
    }
    // Blob tidak punya origin: semua path root-relatif -> absolut Worker.
    // '/api/...' (termasuk argumen callMiningApi) lebih dulu, lalu
    // fetch('/...') sisanya (languages.json), src="/...", dan string
    // aset '/Nama File.webp|svg|png|jpg'.
    var apiCount = countOccurrences(html, "'/api/");
    if (apiCount < 10) return null;
    html = html.split("'/api/").join("'" + WORKER + "/api/");
    html = html.split("fetch('/").join("fetch('" + WORKER + "/");
    html = html.split('src="/').join('src="' + WORKER + '/');
    html = html.replace(/'\/([A-Za-z][^']*\.(?:webp|svg|png|jpg))'/g,
      "'" + WORKER + "/$1'");
    if (html.indexOf("fetch('/") !== -1) return null;
    if (html.indexOf('src="/') !== -1) return null;
    // Banner penanda patch aktif.
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">MINERX REALM PATCH v1.0 AUTO-CLAIM STORAGE ' +
      (AUTO_CLAIM_STORAGE ? 'ON' : 'OFF') + ' + AUTO-START MINING ' +
      (AUTO_START_MINING ? 'ON' : 'OFF') + ' aktif (Tampermonkey) — game + save ASLI</div>';
    // '<body>' juga muncul di komentar JS; jangkar uniknya </head>+<body>.
    if (countOccurrences(html, '</head>\n<body>') !== 1) return null;
    html = html.split('</head>\n<body>').join('</head>\n<body>\n' + banner);
    // Hook poller di akhir body, setelah script game.
    if (countOccurrences(html, '</body>') !== 1) return null;
    html = html.split('</body>').join(hookCode() + '</body>');
    return html;
  }

  function giveUp(reason) {
    try { console.warn('[MXR PATCH v1.0] giveUp:', reason || 'unknown'); } catch (e) {}
    try { sessionStorage.setItem('mxr_patch_nopatch_v10', '1'); } catch (e) {}
    location.reload();
  }

  // Mode 1: di dalam Telegram (iframe) — tombol buka tab baru saja.
  function injectButton() {
    if (document.getElementById('mxr-patch-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'mxr-patch-btn';
    btn.textContent = '⚡ MinerX Auto-Claim Storage + Auto-Start Mining — buka di tab baru';
    btn.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;background:#0a0;color:#fff;border:0;border-radius:10px;padding:10px 14px;font:bold 14px sans-serif;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.4)';
    btn.addEventListener('click', function () {
      var w = window.open(location.href, '_blank');
      if (!w) {
        var t = document.createElement('div');
        t.textContent = 'Popup diblokir — izinkan popup untuk situs ini, lalu tap lagi.';
        t.style.cssText = 'position:fixed;left:10px;right:10px;bottom:64px;z-index:99999;background:#d00;color:#fff;border-radius:10px;padding:10px 14px;font:bold 13px sans-serif;text-align:center';
        document.body.appendChild(t);
        setTimeout(function () { t.remove(); }, 5000);
      }
    });
    document.body.appendChild(btn);
  }

  if (embedded) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', injectButton);
    } else {
      injectButton();
    }
    setInterval(injectButton, 2000);
    return;
  }

  // Mode 2: tab biasa — ambil HTML satu file, patch, buka blob
  // (hash #tgWebAppData ikut dibawa supaya initData tidak hilang).
  try { window.stop(); } catch (e) {}

  fetch(location.href, { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) {
      var patched = patchHtml(html);
      if (patched === null) { giveUp('anchor tidak match bundle live'); return; }
      var url = URL.createObjectURL(new Blob([patched], { type: 'text/html' }));
      location.replace(url + location.hash);
    })
    .catch(function (err) { giveUp('fetch gagal: ' + (err && err.message)); });
})();
