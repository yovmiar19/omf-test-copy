// ==UserScript==
// @name         Harvest Rally — Speed x3 + Auto-Harvest + No-Ad Upgrades
// @namespace    yovmiar19-harvest-rally-patch
// @version      1.3
// @description  Percepat mobil Harvest Rally 3x (lap ~60 dtk jadi ~20 dtk) + panen telur otomatis saat ada telur di storage DAN kuota > 0 + upgrade level iklan (Lv 2, 4, 6, ...) naik TANPA nonton iklan. Jalan di halaman game ASLI (app.js hasil patch ditempel INLINE di HTML blob, seperti patch OMF v1.5), jadi tetap nyambung ke server + save asli. Game v12-08 17:06. TIDAK mengubah kuota (kuota cuma nambah dari iklan asli), TIDAK auto-withdraw, TIDAK auto-beli. Iklan kuota/spin/daily TETAP jalan normal — yang dilewati cuma iklan upgrade (upAd). Lap di bawah 12 detik ditolak game sendiri (MIN_LAP_MS=12 dtk) — jadi JANGAN naikkan multiplier di atas 3.
// @author       Alya (untuk Yovmi)
// @match        https://loankoko9988-pixel.github.io/harvest-rally/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  // Pengali kecepatan mobil. Default 3 (aman): lap ~60 dtk jadi ~20 dtk,
  // masih di atas batas minimum game 12 dtk/lap. 4x atau lebih = lap bisa
  // di bawah 12 dtk dan DITOLAK game/server ("too_fast") — jangan.
  var SPEED_MUL = 3;
  // Auto-harvest: true = panen otomatis saat storage ada telur DAN kuota > 0.
  // false = mati, kecepatan saja yang aktif.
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
  try { if (sessionStorage.getItem('hr_patch_nopatch')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  // ---- Patch kecepatan: Ja() menghitung stat mobil pemain ----
  // maxSpeed:48.5+25*zs(engine) dan accel:8.5+4*zs(engine) — masing-masing
  // cuma ada 1x di app.js v12-08 (sudah diverifikasi). Mobil AI (p={maxSpeed:48.5...})
  // TIDAK ikut di-patch — biar tetap bisa di-overtake.
  // MIN_LAP_MS (12 dtk) SENGAJA tidak di-patch: itu anti-cheat lap-kecepatan.
  //
  // ---- Patch lewati iklan upgrade (v1.3): en() adalah pembungkus API
  // ber-iklan — en(n,...) pertama memanggil D_() (tampilkan iklan AdsGram
  // lewat Hu(ADSGRAM_BLOCK_ID)), baru setelah iklan selesai memanggil
  // Ki.call("ad", {type:n, ...}) ke server. Handler server untuk
  // type "upAd" cuma menghitung: n.adUp[key]++ dan naik level tiap
  // U.AD_UP_ADS (3) — TIDAK ada verifikasi ke AdsGram di sisi server
  // (terlihat dari kode game). Jadi untuk upAd saja, D_() dilewati:
  // tombol "WATCH AD (x/3)" tetap ditekan manual 3x, tapi tanpa iklan,
  // server tetap menghitung +1 tiap panggilan. Level ganjil (si=n=>n%2===1:
  // Lv 1->2, 3->4, ...) adalah level iklan; level genap tetap pakai grain
  // lewat We("upgrade") seperti biasa. Iklan KUOTA / spin / daily /
  // withdraw TIDAK dilewati — n==="upAd" saja yang dicek.
  // TIDAK auto-fire upAd saat load: user tap tombol upgrade 3x manual.
  var REPS = [
    ['maxSpeed:48.5+25*zs(n.engine,60)',
     'maxSpeed:(48.5+25*zs(n.engine,60))*' + SPEED_MUL],
    ['accel:8.5+4*zs(n.engine,60)',
     'accel:(8.5+4*zs(n.engine,60))*' + SPEED_MUL],
    ['let i=await D_();',
     'let i=n==="upAd"?!0:await D_();']
  ];

  // ---- Hook + auto-harvest: ditempel di AKHIR app.js (module scope) ----
  // Zu() = fungsi panen ASLI game (cek Ba()<1 lalu buka modal; cek kuota<0.01
  // lalu toast; kalau lolos panggil We("harvest",{}) ke server). Ba() = jumlah
  // telur di storage saat ini. I = state akun (I.quota = kuota telur).
  // Poller cuma memanggil Zu() saat Ba()>=1 DAN kuota>=0.01 — persis syarat
  // tombol panen di game. Tidak ada iklan/withdraw/beli yang disentuh.
  function hookCode() {
    return '\n;window.__HR_PATCH__={mul:' + SPEED_MUL +
      ',autoHarvest:' + (AUTO_HARVEST ? 'true' : 'false') +
      ',lastHarvest:0};' +
      '\nfunction __hrTick(){try{' +
      'if(!window.__HR_PATCH__.autoHarvest)return;' +
      'if(typeof I==="undefined"||!I)return;' +
      'if(Date.now()-window.__HR_PATCH__.lastHarvest<' + HARVEST_COOLDOWN_MS + ')return;' +
      'if(Ba()>=1&&(I.quota||0)>=0.01){window.__HR_PATCH__.lastHarvest=Date.now();Zu();}' +
      '}catch(e){}}' +
      '\nsetTimeout(__hrTick,15000);' +
      '\nsetInterval(__hrTick,' + HARVEST_POLL_MS + ');';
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
    return js + hookCode();
  }

  function patchHtml(html, patchedJs) {
    // 1) Di halaman blob, location.hostname kosong -> ternary GAME_CONFIG
    //    bikin API_BASE='' (mode demo). Paksa ke Worker asli supaya tetap
    //    mode server (origin blob tetap github.io, jadi CORS lolos).
    var apiOld = "API_BASE: /github\\.io$/.test(location.hostname) ? 'https://harvest-rally.loankoko9988.workers.dev' : '',";
    var apiNew = "API_BASE: 'https://harvest-rally.loankoko9988.workers.dev',";
    if (countOccurrences(html, apiOld) !== 1) return null;
    html = html.split(apiOld).join(apiNew);
    // 2) Tempel app.js hasil patch INLINE ke dalam <script type="module">.
    //    JANGAN pakai blob URL untuk app.js (pelajaran v1.0, 9 Des 2026):
    //    blob URL dibuat dokumen asli, dan begitu dokumen asli di-unload
    //    saat location.replace, Chrome MENCABUT blob itu — module lalu 404
    //    (ERR_FILE_NOT_FOUND), hrErr('app.js') nyala, game tidak pernah
    //    boot (HUD 0, canvas biru kosong). Inline tidak kena cabut karena
    //    JS-nya jadi bagian dokumen blob itu sendiri. Syarat: app.js tidak
    //    boleh mengandung literal "</script" (v12-08: 0 kemunculan,
    //    diverifikasi) — kalau update game nanti memunculkannya, patch
    //    menyerah aman (giveUp) supaya game asli tetap ke-load.
    if (patchedJs.indexOf('</script') !== -1) return null;
    var tagOld = '<script type="module" src="./app.js" onerror="hrErr(\'app.js\')"></script>';
    if (countOccurrences(html, tagOld) !== 1) return null;
    html = html.split(tagOld).join('<script type="module">\n' + patchedJs + '\n</script>');
    // 3) Banner hijau penanda patch aktif.
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">HARVEST RALLY PATCH x' + SPEED_MUL +
      ' + AUTO-HARVEST ' + (AUTO_HARVEST ? 'ON' : 'OFF') + ' + NO-AD UPGRADES' +
      ' aktif (Tampermonkey) — game + save ASLI</div>';
    if (countOccurrences(html, '<body>\n<canvas id="gl">') !== 1) return null;
    html = html.split('<body>\n<canvas id="gl">').join('<body>\n' + banner + '\n<canvas id="gl">');
    return html;
  }

  function giveUp() {
    try { sessionStorage.setItem('hr_patch_nopatch', '1'); } catch (e) {}
    location.reload();
  }

  // ---- Mode 1: di dalam Telegram (iframe) ----
  // Pindah halaman di dalam iframe bikin game tidak bisa dibuka (blob tidak
  // jalan di sana). Jadi script cuma nempel satu tombol melayang: tap tombol
  // itu untuk buka game di tab baru — di tab baru script jalan normal
  // (mode 2) dan versi patch aktif. Game di iframe tetap jalan normal.
  function injectButton() {
    if (document.getElementById('hr-patch-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'hr-patch-btn';
    btn.textContent = '⚡ Harvest Rally x' + SPEED_MUL + ' + Auto-Harvest + No-Ad Upgrades — buka di tab baru';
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
  // Ambil HTML + app.js game, patch angka kecepatan + tempel hook
  // auto-harvest, lalu buka hasilnya sebagai blob. Blob mewarisi origin
  // halaman asli (github.io) — jadi save, login Telegram, dan koneksi
  // server tetap sama. Hash (#tgWebAppData) ikut dibawa supaya initData
  // Telegram tidak hilang. app.js ditempel INLINE di HTML blob (bukan blob
  // URL terpisah) — lihat catatan di patchHtml soal v1.0.
  //
  // v1.1 document.write GAGAL dan tidak dipakai: diuji di Chromium,
  // window.stop() mematikan parser sehingga document.open/write/close
  // sesudahnya menghasilkan dokumen KOSONG (0 byte). Tanpa window.stop()
  // document.write jalan, tapi balapan dengan module asli — jadi tetap
  // pakai blob + inline.
  try { window.stop(); } catch (e) {}

  fetch(location.href, { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) {
      return fetch('./app.js', { credentials: 'same-origin' })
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
