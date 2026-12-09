// ==UserScript==
// @name         Xe Lăn Thần Tốc — Speed x3.5 + Grip x3.5 + Corner x2 + Auto-Harvest
// @namespace    yovmiar19-xe-lan-than-toc-patch
// @version      1.5.1
// @description  Percepat kursi roda Xe Lăn Thần Tốc (speed x3.5 + grip x3.5 + corner x2) + pecah celengan otomatis saat ống heo penuh. Game tolak lap di bawah 12 dtk (MIN_LAP_MS), jadi JANGAN corner 3.5x — v1.5 target ~18-19 dtk/lap, aman di atas lantai 12 dtk. Corner x2.5 itu v1.6, hanya setelah produksi mengonfirmasi lap ~17 dtk. Jalan di halaman game ASLI (app.js hasil patch ditempel INLINE di HTML blob, import economy.js/game.js/i18n.js ditulis ulang ke URL absolut github.io) jadi tetap nyambung ke server + save asli. GAME_CONFIG.API_URL sudah absolut di index.html (Worker), jadi tidak perlu dipaksa seperti Voxel Racer; tidak ada config.js di game ini. Game v20261209d (tag script app.js dicocokkan TANPA versi, jadi update game berikutnya tidak mematahkan patch). TIDAK mengubah kuota (kuota cuma nambah dari iklan asli), TIDAK bypass iklan, TIDAK auto-withdraw, TIDAK auto-beli, TIDAK auto-spin. Iklan kuota/spin/daily TETAP jalan normal.
// @author       Alya (untuk Yovmi)
// @match        https://loankoko9988-pixel.github.io/xe-lan-than-toc/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  // Pengali stat kursi roda. v1.5 (fisika saja, tanpa booster overtake):
  // speed 3.5x + grip (mu) 3.5x + corner 2x → simulasi ~18-19 dtk/lap,
  // margin ~6-7 dtk di atas lantai server 12 dtk (MIN_LAP_MS — lap di
  // bawah itu ke-reject "too_fast" tanpa hadiah, batch 5 lap harus >= 60 dtk).
  // Speed saja TIDAK cukup: waktu lap dikunci grip tikungan (batas tikungan
  // target=min(maxSpeed, sqrt(mu*9.8/kA)*corner)), bukan top speed — pelajaran
  // dari Harvest Rally v1.4/v1.5. JANGAN corner 3.5x (sim ~14 dtk, real +
  // nitro bisa <13 dtk dan ke-reject). Kalau lap beneran di bawah ~14 dtk,
  // turunin CORNER_MUL ke 1.5 dulu. v1.6 (corner 2.5x, target ~15-16 dtk)
  // HANYA setelah produksi mengonfirmasi lap v1.5 ~17 dtk.
  var SPEED_MUL = 3.5;
  var GRIP_MUL = 3.5;   // mu (grip tikungan)
  var CORNER_MUL = 2;   // corner (faktor tikungan) — v1.5: 2x. v1.6 = 2.5x (nanti).
  // Auto-harvest: true = pecah celengan otomatis saat ống heo PENUH
  // (laps berhenti bayar saat penuh — timer 180 menit + 3 menit/bankLv).
  // false = mati, kecepatan saja yang aktif.
  var AUTO_HARVEST = true;
  // Cek kondisi panen tiap 60 detik; panen maksimal 1x per 3 menit.
  var HARVEST_POLL_MS = 60000;
  var HARVEST_COOLDOWN_MS = 180000;
  // ================================

  // Sudah di dokumen hasil patch (blob) — jangan patch dua kali.
  if (location.protocol === 'blob:') return;
  // Kalau percobaan sebelumnya gagal, jangan coba lagi di tab ini (biar game asli tetap ke-load).
  try { if (sessionStorage.getItem('xl_patch_nopatch')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  // ---- Patch stat: applyStats() menghitung stat buffed lalu memanggil game.setStats(st) ----
  // Call site (app.js v20261209d, sudah diverifikasi cuma ada 1x):
  //   if (key !== lastStatsKey) { lastStatsKey = key; game.setStats(st); }
  // st = buffedStats(levels, buffs) — stat FINAL sesudah buff. Wrapper di
  // bawah mengalikan stat final itu sebelum diteruskan ke game. economy.js
  // TIDAK di-patch (dimuat apa adanya dari github.io), jadi tidak ada risiko
  // tabrakan nama top-level antar file (economy.js dan game.js sama-sama
  // mendefinisikan `clamp` — digabung inline pasti bentrok) dan tidak ada
  // blob URL modul yang dicabut Chrome saat location.replace (pelajaran
  // Harvest Rally v1.0). Efeknya IDENTIK dengan patch carStats() langsung:
  // buffedStats = carStats x buff (perkalian), jadi (carStats x buff) x 3.5
  // = (carStats x 3.5) x buff untuk fisika balap. mineRate dihitung server
  // dari level (economy.js server, tidak di-patch), jadi tidak ikut berubah.
  // MIN_LAP_MS (12 dtk) SENGAJA tidak di-patch: itu anti-cheat lap-kecepatan.
  // Catatan: setStats di game.js menyalin stat ke `pStats`, dan mobil AI
  // diturunkan dari `pStats` (maxSpeed AI = 0.74-0.88x pemain, mu AI =
  // 0.8-0.88x, corner AI = 0.95x) — AI ikut keangkat grip-nya tapi top speed
  // AI tetap di bawah pemain, jadi pemain tetap nyalip di lurusan (sama
  // seperti Harvest Rally / Voxel Racer).
  var SITE = 'https://loankoko9988-pixel.github.io/xe-lan-than-toc';
  var REPS = [
    // app.js module inline di blob tidak bisa import relatif ("./economy.js"
    // gagal dari dokumen blob) — tulis ulang ke URL absolut github.io.
    // economy.js/game.js/i18n.js dimuat APA ADANYA dari server (tidak
    // di-patch); game.js import 'three' lewat importmap di index.html yang
    // ikut kebawa ke blob, jadi three.js tetap ke-resolve via jsdelivr.
    ["from './economy.js'", "from '" + SITE + "/economy.js'"],
    ["from './game.js'", "from '" + SITE + "/game.js'"],
    ["from './i18n.js'", "from '" + SITE + "/i18n.js'"],
    // Wrapper stat di call site setStats (satu-satunya pemakaian game.setStats).
    ['if (key !== lastStatsKey) { lastStatsKey = key; game.setStats(st); }',
     'if (key !== lastStatsKey) { lastStatsKey = key; game.setStats((st.maxSpeed*=' + SPEED_MUL + ',st.accel*=' + SPEED_MUL + ',st.mu*=' + GRIP_MUL + ',st.corner*=' + CORNER_MUL + ',st)); }']
  ];

  // ---- Hook + auto-harvest: ditempel di AKHIR app.js (module scope) ----
  // call('harvest') = handler tombol ĐẬP HEO ASLI game (piggyPopup, app.js:613):
  // flush lap dulu, lalu POST harvest ke server, pindahin isi ống heo ke
  // wallet + reset timer ống heo. Poller cuma memanggil call('harvest')
  // saat ống heo PENUH (left(S.storeLeftMs) <= 0 — saat itulah laps berhenti
  // bayar dan game menampilkan "cụ ngủ gật"). Panen dengan isi kosong pun
  // cuma reset timer (persis tombol manual), jadi tidak ada syarat isi.
  // Tidak ada iklan/withdraw/beli/spin yang disentuh.
  // __XL_STATS__ = stat terakhir yang diteruskan ke game (untuk verifikasi
  // di console: patch aktif kalau maxSpeed/mu/corner sudah dikali).
  function hookCode() {
    return '\n;window.__XL_PATCH__={mul:' + SPEED_MUL +
      ',gripMul:' + GRIP_MUL + ',cornerMul:' + CORNER_MUL +
      ',autoHarvest:' + (AUTO_HARVEST ? 'true' : 'false') +
      ',lastHarvest:0};' +
      '\ntry{var __xlSS=game.setStats.bind(game);game.setStats=function(e){try{window.__XL_STATS__={maxSpeed:e.maxSpeed,accel:e.accel,mu:e.mu,corner:e.corner,nitroDur:e.nitroDur,nitroCount:e.nitroCount}}catch(_){}return __xlSS(e)}}catch(_){}' +
      '\nfunction __xlTick(){try{' +
      'if(!window.__XL_PATCH__.autoHarvest)return;' +
      'if(typeof S==="undefined"||!S)return;' +
      'if(Date.now()-window.__XL_PATCH__.lastHarvest<' + HARVEST_COOLDOWN_MS + ')return;' +
      'if(left(S.storeLeftMs||0)<=0){window.__XL_PATCH__.lastHarvest=Date.now();call(\'harvest\');}' +
      '}catch(e){}}' +
      '\nsetTimeout(__xlTick,15000);' +
      '\nsetInterval(__xlTick,' + HARVEST_POLL_MS + ');';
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
    if (js.indexOf('</script') !== -1) return null;
    return js + hookCode();
  }

  function patchHtml(html, patchedJs) {
    // 1) Tempel app.js hasil patch INLINE ke dalam <script type="module">.
    //    JANGAN pakai blob URL untuk app.js (pelajaran Harvest Rally v1.0,
    //    9 Des 2026): blob URL dibuat dokumen asli, dan begitu dokumen asli
    //    di-unload saat location.replace, Chrome MENCABUT blob itu — module
    //    lalu 404, game tidak pernah boot. Inline tidak kena cabut karena
    //    JS-nya jadi bagian dokumen blob itu sendiri. Syarat: app.js tidak
    //    boleh mengandung literal "</script" (v20261209d: 0 kemunculan,
    //    diverifikasi) — kalau update game nanti memunculkannya, patch
    //    menyerah aman (giveUp) supaya game asli tetap ke-load.
    //    Tag <script> app.js dicocokkan TANPA nomor versi (regex, harus
    //    tepat 1 kemunculan) — game naik dari v20261209c ke v20261209d pada
    //    9 Des 2026 dan string persis '?v=20261209c' mematahkan patch
    //    v1.5 (giveUp → blob tidak pernah muncul). Versi-agnostik ini
    //    bertahan di bump versi berikutnya.
    //    GAME_CONFIG.API_URL sudah absolut ('https://xe-lan-than-toc...workers.dev')
    //    di index.html, jadi TIDAK perlu dipaksa seperti Voxel Racer.
    var tagRe = /<script type="module" src="\.\/app\.js\?v=[^"]+"><\/script>/g;
    var tagMatches = html.match(tagRe);
    if (!tagMatches || tagMatches.length !== 1) return null;
    html = html.split(tagMatches[0]).join('<script type="module">\n' + patchedJs + '\n</script>');
    // 2) Banner hijau penanda patch aktif.
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">XE LĂN THẦN TỐC PATCH v1.5.1 SPEED x' + SPEED_MUL +
      ' + GRIP x' + GRIP_MUL + ' + CORNER x' + CORNER_MUL + ' + AUTO-HARVEST ' + (AUTO_HARVEST ? 'ON' : 'OFF') +
      ' aktif (Tampermonkey) — game + save ASLI</div>';
    if (countOccurrences(html, '<body>\n<canvas id="gl"></canvas>') !== 1) return null;
    html = html.split('<body>\n<canvas id="gl"></canvas>').join('<body>\n' + banner + '\n<canvas id="gl"></canvas>');
    return html;
  }

  function giveUp() {
    try { sessionStorage.setItem('xl_patch_nopatch', '1'); } catch (e) {}
    location.reload();
  }

  // ---- Mode 1: di dalam Telegram (iframe) ----
  // Pindah halaman di dalam iframe bikin game tidak bisa dibuka (blob tidak
  // jalan di sana). Jadi script cuma nempel satu tombol melayang: tap tombol
  // itu untuk buka game di tab baru — di tab baru script jalan normal
  // (mode 2) dan versi patch aktif. Game di iframe tetap jalan normal.
  function injectButton() {
    if (document.getElementById('xl-patch-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'xl-patch-btn';
    btn.textContent = '⚡ Xe Lăn Thần Tốc x' + SPEED_MUL + ' + Auto-Harvest — buka di tab baru';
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
  // Ambil HTML + app.js game, patch call site setStats + tulis ulang import
  // ke URL absolut github.io, lalu buka hasilnya sebagai blob. Blob mewarisi
  // origin halaman asli (github.io) — jadi save, login Telegram, dan koneksi
  // server tetap sama. Hash (#tgWebAppData) ikut dibawa supaya initData
  // Telegram tidak hilang. app.js ditempel INLINE di HTML blob (bukan blob
  // URL terpisah) — lihat catatan di patchHtml soal Harvest Rally v1.0.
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
