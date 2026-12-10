// ==UserScript==
// @name         Lầy Run — Speed x3.5 + Grip x2.5 + Corner x1.5 + Auto-Harvest
// @namespace    yovmiar19-lay-run-patch
// @version      1.9
// @description  Percepat runner Lầy Run (v1.9 AMAN untuk track ini: lap ~19 dtk Lv0 / ~17 dtk Lv60, di atas lantai server 12 dtk) + panen bao kim cương otomatis saat bao penuh. Track ini LEBIH CEPAT dari Harvest Rally / Voxel Racer / Xe Lăn — JANGAN pakai corner x2/x2.5 di sini (sim 14.34 dtk / 12.75 dtk, bisa ke-reject "too_fast"). v1.9: speed x3.5 + accel x3.5 + mu x2.5 + corner x1.5 → simulasi 19.68 dtk Lv0 / 16.66 dtk Lv60. Jalan di halaman game ASLI (app.bundle.js hasil patch ditempel INLINE di HTML blob, seperti patch Harvest Rally v1.6), jadi tetap nyambung ke server + save asli. Game build 2612100718 (helper st() jadi me(), stat Nn() jadi oa(), panen Sa()/pt()/mn()/o jadi ri()/Ce()/qn()/l). v1.7 FIX: v1.6 salah baca guard tombol panen — poller menahan harvest saat kuota 0, padahal tombol game (li()) panen langsung saat bao penuh TANPA cek kuota; kuota cuma membatasi MINING, bukan transfer hasil panen. v1.7: bao penuh + isi>=1 → panen, kuota berapapun. v1.8 FIX: cek panen nempel ke Wt() (refresh game tiap 1 dtk) + timer cadangan; banner nunjukin status tick (jam + Ce/qn) biar kelihatan hook-nya hidup atau mati tanpa buka console. v1.9 FIX: v1.7/v1.8 MASIH salah — poller minta Ce() DAN qn()>=1, padahal tombol (li()) panen saat Ce() saja TANPA cek isi; qn() dibatasi kuota (min(..., quota||0)) jadi dengan kuota 0 qn SELALU 0 dan poller tidak pernah bisa jalan (screenshot produksi 10 Des 18:01: Ce=1 qn=0.0, tick() manual pun diam). v1.9: bao penuh → panen, titik. TIDAK mengubah kuota, TIDAK auto-withdraw, TIDAK auto-beli, TIDAK auto-nonton iklan. Iklan kuota/spin/daily TETAP jalan normal.
// @author       Alya (untuk Yovmi)
// @match        https://loankoko9988-pixel.github.io/lay-run/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  // Pengali stat runner. v1.7 AMAN (sim track 1341 m, kurva Kn asli):
  //   tanpa patch 42.91 dtk Lv0 / 39.24 dtk Lv20
  //   v1.7 ini    19.68 dtk Lv0 / ~17-18 dtk Lv20 / ~17 dtk Lv40 / 16.66 dtk Lv60
  //   resep sibling (mu x3.5 + corner x2) = 14.34 dtk — TERLALU DEKAT ke lantai
  //   12 dtk; v1.6 sibling (corner x2.5) = 12.75 dtk — BERBAHAYA, lap bisa
  //   ke-reject "too_fast" tanpa koin. JANGAN corner x2/x2.5 di track ini.
  //   Kalau ada lap beneran di bawah ~14 dtk / ke-reject, turunin CORNER_MUL
  //   ke 1.25 dulu, lalu MU_MUL ke 2.0.
  var SPEED_MUL = 3.5;
  var GRIP_MUL = 2.5;   // mu (grip tikungan) — BUKAN 3.5 seperti sibling
  var CORNER_MUL = 1.5; // corner (faktor tikungan) — BUKAN 2/2.5 seperti sibling
  // Auto-harvest: true = panen otomatis saat bao kim cương PENUH (runner
  // berhenti / STOP_WHEN_FULL) dan ada isinya. false = mati, kecepatan saja.
  var AUTO_HARVEST = true;
  // Cek kondisi panen tiap 60 detik; panen maksimal 1x per 3 menit.
  var HARVEST_POLL_MS = 60000;
  var HARVEST_COOLDOWN_MS = 180000;
  // ================================

  // Sudah di dokumen hasil patch (blob) — jangan patch dua kali.
  if (location.protocol === 'blob:') return;
  // Jangan jalan di halaman admin.
  if (location.pathname.indexOf('admin') !== -1) return;
  // Kalau percobaan sebelumnya gagal, jangan coba lagi di tab ini (biar game asli tetap ke-load).
  try { if (sessionStorage.getItem('lr_patch_nopatch')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  // ---- Patch stat: oa() menghitung stat runner pemain ----
  // Build 2612100718: helper st() diganti jadi me() (1-exp(-v/m)), stat
  // Nn() diganti jadi oa(), angka sama.
  // maxSpeed:48.5+25*me(t.engine,60), accel:8.5+4*me(t.engine,60),
  // mu:1.24+.6*me(t.tires,60), corner:.9+.09*me(t.driver,60) — masing-masing
  // cuma ada 1x di app.bundle.js (diverifikasi di bundle live 2612100718).
  // Stat AI (maxSpeed:48.5, mu:1.24, corner:.9 polos) TIDAK ikut di-patch —
  // AI diskalakan dari stat pemain (maxSpeed x0.74-0.88, mu x0.8-0.88,
  // corner x0.95) jadi pemain tetap nyalip di lurusan.
  // MIN_LAP_MS (12 dtk) SENGAJA tidak di-patch: itu anti-cheat lap-kecepatan.
  // Ra() (langkah balapan) dan renderer TIDAK disentuh — cap tikungan
  // M=min(E, sqrt(mu*9.8/kv)*corner) baca stat hasil patch.
  var REPS = [
    ['maxSpeed:48.5+25*me(t.engine,60)',
     'maxSpeed:(48.5+25*me(t.engine,60))*' + SPEED_MUL],
    ['accel:8.5+4*me(t.engine,60)',
     'accel:(8.5+4*me(t.engine,60))*' + SPEED_MUL],
    ['mu:1.24+.6*me(t.tires,60)',
     'mu:(1.24+.6*me(t.tires,60))*' + GRIP_MUL],
    ['corner:.9+.09*me(t.driver,60)',
     'corner:(.9+.09*me(t.driver,60))*' + CORNER_MUL],
    // v1.8: tempel cek panen ke Wt() — fungsi refresh game yang dipanggil
    // tiap 1 detik oleh interval game sendiri (dan tiap lap / tiap harvest).
    // Jadi cek panen ikut detak game, bukan cuma timer patch sendiri yang
    // bisa ke-throttle kalau tab ke-background. function declaration
    // __lrTick() di-hoist dalam IIFE, jadi bisa dipanggil dari Wt() walau
    // definisinya tertulis di akhir bundle. Tepat 1x di bundle 2612100718.
    ['function Wt(){if(!l)return;',
     'function Wt(){__lrTick();if(!l)return;']
  ];

  // ---- Hook + auto-harvest: ditempel di DALAM IIFE bundle (sebelum })(); penutup) ----
  // app.bundle.js dibungkus IIFE (()=>{...})() — jadi ri/Ce/qn/l/oa TIDAK
  // ada di window dan hook yang ditempel SETELAH bundle tidak bisa melihat
  // mereka. Hook HARUS disisipkan sebelum })(); terakhir supaya satu scope
  // dengan fungsi game. (patchJs memverifikasi titik sisipnya; kalau
  // struktur bundle berubah, patch menyerah aman / giveUp.)
  // ri() = fungsi panen ASLI game (Q("harvest",{}) ke server, lalu refresh).
  // Ce() = bao penuh (runLeftMs<=0, runner berhenti / STOP_WHEN_FULL).
  // qn() = jumlah kim cương di bao saat ini. l = state akun (l.quota).
  // Poller memanggil ri() saat Ce() SAJA — PERSIS cabang pertama tombol
  // bao di game (li(): kalau penuh langsung ri() TANPA cek kuota dan TANPA
  // cek isi). v1.7/v1.8 salah menambah syarat qn()>=1: qn() = isi bao yang
  // dibatasi kuota (min(..., quota||0)), jadi dengan kuota 0 qn SELALU 0
  // dan poller tidak pernah jalan — terbukti screenshot produksi 10 Des
  // 2026 18:01 WIB (Ce=1 qn=0.0, __LR_DEBUG__.tick() manual pun diam).
  // v1.9: hapus syarat qn, bao penuh → panen. Server yang menghitung
  // hasilnya; kalau bao kosong, server menolak sendiri. Tidak ada
  // iklan/withdraw/beli/spin/claim yang disentuh.
  function hookCode() {
    return '\n;window.__LR_PATCH__={mul:' + SPEED_MUL +
      ',autoHarvest:' + (AUTO_HARVEST ? 'true' : 'false') +
      ',lastHarvest:0};' +
      '\n;window.__LR_DEBUG__={oa:oa,getState:function(){return l;},tick:function(){__lrTick();}};' +
      '\nfunction __lrTick(){try{' +
      'if(!window.__LR_PATCH__)return;' +
      'if(!window.__LR_PATCH__.autoHarvest)return;' +
      'if(typeof l==="undefined"||!l){__lrDbg("menunggu state");return;}' +
      'if(typeof ri==="undefined"||typeof Ce==="undefined"||typeof qn==="undefined")return;' +
      'if(Date.now()-window.__LR_PATCH__.lastHarvest<' + HARVEST_COOLDOWN_MS + '){__lrDbg("cooldown");return;}' +
      'if(Ce()){window.__LR_PATCH__.lastHarvest=Date.now();ri();__lrDbg("PANEN");}else{__lrDbg("Ce="+(Ce()?1:0)+" qn="+qn().toFixed(1));}' +
      '}catch(e){}}' +
      '\nfunction __lrDbg(s){try{var d=document.getElementById("lr-dbg");if(d){var t=new Date();d.textContent="tick "+t.getHours()+":"+("0"+t.getMinutes()).slice(-2)+":"+("0"+t.getSeconds()).slice(-2)+" | "+s;}}catch(e){}}' +
      '\nsetTimeout(__lrTick,15000);' +
      '\nsetInterval(__lrTick,' + HARVEST_POLL_MS + ');';
  }

  function countOccurrences(hay, needle) {
    return hay.split(needle).length - 1;
  }

  function patchJs(js) {
    for (var i = 0; i < REPS.length; i++) {
      var oldStr = REPS[i][0];
      if (countOccurrences(js, oldStr) !== 1) return null;
      js = js.split(oldStr).join(REPS[i][1]);
    }
    // Sisipkan hook DI DALAM IIFE, sebelum })(); penutup terakhir.
    // Setelah titik itu hanya boleh ada whitespace — kalau tidak, struktur
    // bundle berubah dan patch menyerah aman.
    var closeIdx = js.lastIndexOf('})();');
    if (closeIdx === -1) return null;
    if (/\S/.test(js.slice(closeIdx + 5))) return null;
    return js.slice(0, closeIdx) + hookCode() + js.slice(closeIdx);
  }

  function patchHtml(html, patchedJs) {
    // 1) GAME_CONFIG.API_BASE di index.html ini literal (bukan ternary
    //    hostname), jadi di halaman blob pun tetap menunjuk Worker asli —
    //    tidak perlu dipaksa. Cuma verifikasi keberadaannya (1x).
    if (countOccurrences(html, "API_BASE: 'https://lay-run.loankoko9988.workers.dev'") !== 1) return null;
    // 2) Tempel app.bundle.js hasil patch INLINE ke dalam <script> klasik.
    //    JANGAN pakai blob URL terpisah (pelajaran Harvest Rally v1.0):
    //    blob URL dibuat dokumen asli, dan begitu dokumen asli di-unload
    //    saat location.replace, Chrome MENCABUT blob itu. Inline tidak kena
    //    cabut karena JS-nya jadi bagian dokumen blob itu sendiri. Syarat:
    //    bundle tidak boleh mengandung literal "</script" (build 2612100718:
    //    0 kemunculan, diverifikasi) — kalau update game nanti
    //    memunculkannya, patch menyerah aman (giveUp) supaya game asli
    //    tetap ke-load.
    if (patchedJs.indexOf('</script') !== -1) return null;
    var tagMatch = html.match(/<script src="\.\/app\.bundle\.js(?:\?v=\d+)?"><\/script>/);
    if (!tagMatch || countOccurrences(html, tagMatch[0]) !== 1) return null;
    html = html.split(tagMatch[0]).join('<script>\n' + patchedJs + '\n</script>');
    // 3) Banner hijau penanda patch aktif.
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">LAY RUN PATCH v1.9 SPEED x' + SPEED_MUL +
      ' + GRIP x' + GRIP_MUL + ' + CORNER x' + CORNER_MUL + ' + AUTO-HARVEST ' + (AUTO_HARVEST ? 'ON' : 'OFF') +
      ' aktif (Tampermonkey) — game + save ASLI<br><span id="lr-dbg" style="font-weight:normal;font-size:11px">memuat…</span></div>';
    if (countOccurrences(html, '<body>\n<canvas id="gl"></canvas>') !== 1) return null;
    html = html.split('<body>\n<canvas id="gl"></canvas>').join('<body>\n' + banner + '\n<canvas id="gl"></canvas>');
    return html;
  }

  function giveUp() {
    try { sessionStorage.setItem('lr_patch_nopatch', '1'); } catch (e) {}
    location.reload();
  }

  // ---- Mode 1: di dalam Telegram (iframe) ----
  // Pindah halaman di dalam iframe bikin game tidak bisa dibuka (blob tidak
  // jalan di sana). Jadi script cuma nempel satu tombol melayang: tap tombol
  // itu untuk buka game di tab baru — di tab baru script jalan normal
  // (mode 2) dan versi patch aktif. Game di iframe tetap jalan normal.
  function injectButton() {
    if (document.getElementById('lr-patch-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'lr-patch-btn';
    btn.textContent = '⚡ Lầy Run x' + SPEED_MUL + ' + Auto-Harvest — buka di tab baru';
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

  // ---- Mode 2: tab biasa (top-level) ----
  // Ambil HTML + app.bundle.js game, patch stat runner + tempel hook
  // auto-harvest, lalu buka hasilnya sebagai blob. Blob mewarisi origin
  // halaman asli (github.io) — jadi save, login Telegram, dan koneksi
  // server tetap sama. Hash (#tgWebAppData) ikut dibawa supaya initData
  // Telegram tidak hilang. app.bundle.js ditempel INLINE di HTML blob
  // (bukan blob URL terpisah) — lihat catatan di patchHtml soal v1.0.
  try { window.stop(); } catch (e) {}

  fetch(location.href, { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) {
      var tagMatch = html.match(/<script src="(\.\/app\.bundle\.js(?:\?v=\d+)?)"><\/script>/);
      if (!tagMatch) { giveUp(); return; }
      return fetch(tagMatch[1], { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('app.bundle.js HTTP ' + r.status); return r.text(); })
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
