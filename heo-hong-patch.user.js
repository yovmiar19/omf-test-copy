// ==UserScript==
// @name         Heo Hong — Auto-Harvest Kho Penuh + Heo Jalan x3
// @namespace    yovmiar19-heo-hong-patch
// @version      1.0
// @description  Heo Hong (idle pig farm): panen OTOMATIS saat kho heo dat PENUH (produksi berhenti total saat penuh — kho basis 180 menit + 3 menit/level barn) atau Heo Vang di kho mentok room cap kuota, via handler harvest ASLI game (doAction "harvest", tanpa iklan), poll 60 dtk cooldown 3 mnt, guard persis storeInfo() HUD game. Plus kecepatan jalan heo x3 (kosmetik). v1.0 (12 Des 2026). Produksi/kuota Heo Vang server-authoritative (core.js dipakai bersama client+server, tick dihitung dari timestamp server) — multiplier rate/coin/kuota di client efeknya NOL, jadi tidak disentuh. Jalan di halaman game ASLI (app.js hasil patch ditempel inline di HTML blob, aset relatif ditulis ulang ke URL absolut Worker, apiBase dipaksa absolut) jadi tetap nyambung server + save asli. Game build v12-11 15:41. TIDAK bypass iklan, TIDAK auto-withdraw/swap/beli/upgrade, TIDAK falsifikasi laporan ke server. Iklan kuota/gift/daily TETAP jalan normal.
// @author       Alya (untuk Yovmi)
// @match        https://heo-hong.loankoko9988.workers.dev/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  // Kecepatan jalan heo di kandang (kosmetik saja, tidak pengaruh produksi).
  var WALK_MUL = 3;
  // Panen otomatis saat kho penuh / Heo Vang mentok room cap.
  var AUTO_HARVEST = true;
  var HARVEST_POLL_MS = 60000;
  var HARVEST_COOLDOWN_MS = 180000;
  // ================================

  if (location.protocol === 'blob:') return;
  try { if (sessionStorage.getItem('hh_patch_nopatch')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  var WORKER = 'https://heo-hong.loankoko9988.workers.dev';

  function countOccurrences(hay, needle) {
    return hay.split(needle).length - 1;
  }

  // Hook ditempel di AKHIR app.js (classic script top-level, scope sama):
  // storeInfo()/doAction()/V adalah fungsi+state asli game. Guard panen
  // persis HUD: st.full (C.full(S, now)) atau storeHV mentok room100.
  function hookCode() {
    return '\n;window.__HH_PATCH__={walkMul:' + WALK_MUL +
      ',autoHarvest:' + (AUTO_HARVEST ? 'true' : 'false') +
      ',lastHarvest:0,harvests:0};' +
      '\nfunction __hhTick(){try{' +
      'if(!window.__HH_PATCH__.autoHarvest)return;' +
      'if(typeof V==="undefined"||!V)return;' +
      'if(Date.now()-window.__HH_PATCH__.lastHarvest<' + HARVEST_COOLDOWN_MS + ')return;' +
      'var st=storeInfo();' +
      'var hvCapped=st.room>0&&st.hv100>=1&&st.hv100>=st.room;' +
      'if(st.full||hvCapped){window.__HH_PATCH__.lastHarvest=Date.now();window.__HH_PATCH__.harvests++;doAction("harvest");}' +
      '}catch(e){}}' +
      '\nsetTimeout(__hhTick,15000);' +
      '\nsetInterval(__hhTick,' + HARVEST_POLL_MS + ');';
  }

  function patchJs(js) {
    // Anchor kecepatan jalan heo (satu-satunya definisi sp di Pen.step).
    var anchor = 'sp = (p.baby ? 5.5 : 3.6) * dt2';
    if (countOccurrences(js, anchor) !== 1) return null;
    // Verifikasi simbol hook ada persis sekali (definisinya).
    if (countOccurrences(js, 'function storeInfo()') !== 1) return null;
    if (countOccurrences(js, 'async function doAction(') !== 1) return null;
    js = js.split(anchor).join('sp = (p.baby ? 5.5 : 3.6) * ' + WALK_MUL + ' * dt2');
    if (js.indexOf('</script') !== -1) return null;
    return js + hookCode();
  }

  function patchHtml(html, patchedJs) {
    // Aset relatif tidak bisa di-resolve dari dokumen blob -> absolut.
    var reps = [
      ['href="style.css', 'href="' + WORKER + '/style.css'],
      ['src="reward-rules.js', 'src="' + WORKER + '/reward-rules.js'],
      ['src="core.js', 'src="' + WORKER + '/core.js']
    ];
    for (var i = 0; i < reps.length; i++) {
      if (countOccurrences(html, reps[i][0]) !== 1) return null;
      html = html.split(reps[i][0]).join(reps[i][1]);
    }
    // config.js inline + apiBase dipaksa absolut Worker.
    var cfgRe = /<script src="config\.js[^"]*"><\/script>/;
    if ((html.match(new RegExp(cfgRe.source, 'g')) || []).length !== 1) return null;
    html = html.replace(cfgRe,
      '<script>window.HEO_CONFIG={apiBase:"' + WORKER + '"};</script>');
    // app.js inline hasil patch.
    var appRe = /<script src="app\.js[^"]*"><\/script>/;
    if ((html.match(new RegExp(appRe.source, 'g')) || []).length !== 1) return null;
    html = html.replace(appRe, '<script>\n' + patchedJs + '\n</script>');
    // Banner penanda patch aktif.
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">HEO HONG PATCH v1.0 AUTO-HARVEST ' +
      (AUTO_HARVEST ? 'ON' : 'OFF') + ' + HEO JALAN x' + WALK_MUL +
      ' aktif (Tampermonkey) — game + save ASLI</div>';
    if (countOccurrences(html, '<body>') !== 1) return null;
    html = html.split('<body>').join('<body>\n' + banner);
    return html;
  }

  function giveUp() {
    try { sessionStorage.setItem('hh_patch_nopatch', '1'); } catch (e) {}
    location.reload();
  }

  // Mode 1: di dalam Telegram (iframe) — tombol buka tab baru saja.
  function injectButton() {
    if (document.getElementById('hh-patch-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'hh-patch-btn';
    btn.textContent = '⚡ Heo Hong Auto-Harvest + Jalan x' + WALK_MUL + ' — buka di tab baru';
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
    return;
  }

  // Mode 2: tab biasa — ambil HTML + app.js, patch, buka sebagai blob
  // (hash #tgWebAppData ikut dibawa supaya initData tidak hilang).
  try { window.stop(); } catch (e) {}

  fetch(location.href, { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) {
      return fetch('./app.js', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('app.js HTTP ' + r.status); return r.text(); })
        .then(function (js) {
          var patchedJs = patchJs(js);
          if (patchedJs === null) { giveUp(); return; }
          var patchedHtml = patchHtml(html, patchedJs);
          if (patchedHtml === null) { giveUp(); return; }
          var url = URL.createObjectURL(new Blob([patchedHtml], { type: 'text/html' }));
          location.replace(url + location.hash);
        });
    })
    .catch(function () { giveUp(); });
})();
