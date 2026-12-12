// ==UserScript==
// @name         Harvest Rally — Speed x3.5 + Grip TEST + Auto-Harvest
// @namespace    yovmiar19-harvest-rally-patch
// @version      1.9
// @description  Percepat mobil Harvest Rally (v1.6 jalan di produksi: lap 17 dtk; game tolak lap di bawah 12 dtk, kalau ada lap ke-reject balik ke corner 2x) + panen telur otomatis saat ada telur di storage. v1.9: GAME REBUILD lagi (BUILD 12-11 15:42) — simbol ganti nama (helper Js→Qs, stat wo→Ro, panen Gu→ef, storage ho→Cr, state A→w; API we tetap); angka stat + guard panen SAMA (ef: Cr()<1 buka modal nf(), selain itu POST harvest; poller Cr()>=1 → ef()). v1.8: GAME REBUILD 11 Des — simbol ganti nama lagi (js→Js, xo→wo, Id→Gu, ao→ho, state C→A, API Pe→we); angka stat + MIN_LAP_MS 12 dtk TIDAK berubah. v1.7 gagal total di build baru (0/4 REPS cocok → giveUp → blob tidak pernah muncul). BARU: kuota DIHAPUS dev (migrasi m2: kuota lama pindah ke wallet) — panen tidak butuh kuota lagi, poller cuma cek ho()>=1 lalu Gu(). v1.6: corner 2x → 2.5x (target ~15-16 dtk). Dinding keras: lantai server 12 dtk — lap di bawah itu ke-reject "too_fast" tanpa grain, jadi JANGAN corner 3.5x (sim 14.4 dtk, real bisa <13 dtk bareng nitro). v1.5: mu x3.5 + corner x2 → simulasi ~18.6 dtk/lap, real 17 dtk. v1.4 gagal: speed 3.5x doang lap tetep ~55 dtk karena waktu lap dikunci grip tikungan, bukan top speed. v1.4: bypass iklan upgrade (v1.3) DICABUT — server produksi menolak upAd tanpa iklan asli (counter tetap 0/3), jadi iklan upgrade jalan normal lagi. Jalan di halaman game ASLI (app.js hasil patch ditempel INLINE di HTML blob, seperti patch OMF v1.5), jadi tetap nyambung ke server + save asli. TIDAK mengubah kuota (kuota sudah tidak ada di versi baru), TIDAK auto-withdraw, TIDAK auto-beli. Iklan kuota/spin/daily TETAP jalan normal.
// @author       Alya (untuk Yovmi)
// @match        https://loankoko9988-pixel.github.io/harvest-rally/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  // Pengali kecepatan mobil. v1.4 TEST 3.5 (lap ~60 dtk jadi ~17 dtk):
  // game tolak lap di bawah 12 dtk (MIN_LAP_MS). 3x = lap ~20 dtk (aman,
  // terverifikasi 9 Des 2026). 3.5x = ~15-17 dtk per hitungan — MASIH
  // DI ATAS 12 dtk tapi margin tipis; kalau ada lap ke-reject ("too_fast"
  // / lap tidak kehitung / grain tidak nambah), TURUNKAN ke 3. 4x = lap
  // ~11 dtk dan DITOLAK — jangan.
  // KOREKSI v1.5 (9 Des 2026, 17:56 WIB): hitungan di atas SALAH — lap
  // ternyata dikunci GRIP tikungan, bukan top speed. Simulasi port loop
  // balapan (track 1326 m): tanpa patch 56.7 dtk, speed 3.5x doang 55.0
  // dtk — cocok sama lap Yovmi (~55 dtk, best 54.8 dtk) walau banner
  // muncul (patch jalan, mobil cuma nggak bisa make speed-nya karena
  // batas tikungan Ht=min(maxSpeed, sqrt(mu*9.8/ne)*corner) — batas itu
  // di bawah 171 m/s di 99% lintasan. Jadi v1.5 nambah GRIP_MUL (mu)
  // x3.5 + CORNER_MUL x2 → simulasi ~18.6 dtk/lap (~2.130 grain/jam),
  // margin 6.6 dtk di atas lantai 12 dtk. JANGAN corner x3.5 (14.4 dtk):
  // sama nitro di lurusan bisa jebol ke bawah 12 dtk dan lap ke-reject
  // tanpa grain. Kalau lap beneran di bawah ~14 dtk, turunin CORNER_MUL
  // ke 1.5 dulu.
  var SPEED_MUL = 3.5;
  var GRIP_MUL = 3.5;   // mu (grip tikungan)
  var CORNER_MUL = 2.5; // corner (faktor tikungan) — v1.6: naik dari 2x (lap real 17 dtk); target ~15-16 dtk. JANGAN 3.5x: sim 14.4 dtk, real + nitro bisa <13 dtk dan ke-reject tanpa grain. Kalau lap < ~14 dtk / ada reject, balik ke 2x (v1.5).
  // Auto-harvest: true = panen otomatis saat storage ada telur.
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

  // ---- Patch kecepatan: Ro() menghitung stat mobil pemain ----
  // maxSpeed:48.5+25*Qs(engine) dan accel:8.5+4*Qs(engine) — masing-masing
  // cuma ada 1x di app.js live (BUILD 12-11 15:42, diverifikasi 12 Des 2026:
  // helper Js() jadi Qs(), stat wo() jadi Ro(), angka SAMA). Mobil AI (p={maxSpeed:48.5...})
  // TIDAK ikut di-patch — biar tetap bisa di-overtake.
  // v1.5: mu + corner JUGA di-patch — merekalah yang ngunci waktu lap
  // (lihat SETTINGS). AI ikut keangkat grip-nya (k(M): mu AI = p.mu*0.8-0.88,
  // corner AI = p.corner*0.95) tapi top speed AI tetep 0.74-0.88x pemain
  // dan accel AI tetep 8.5, jadi pemain tetap nyalip di lurusan.
  // MIN_LAP_MS (12 dtk) SENGAJA tidak di-patch: itu anti-cheat lap-kecepatan.
  //
  // ---- Iklan upgrade (v1.4 = REVERT v1.3) ----
  // v1.3 melewati D_() untuk upAd (let i=n==="upAd"?!0:await D_();) dengan
  // asumsi server cuma menghitung panggilan upAd. Lolos di mock test
  // (20/20), tapi GAGAL di produksi 9 Des 2026: tap upgrade -> toast
  // "Confirming the ad..." lalu counter tetap 0/3 — server produksi
  // MENOLAK upAd tanpa iklan asli (kemungkinan verifikasi tayangan iklan
  // via callback AdsGram server-to-server, tidak terlihat di kode client).
  // Jadi v1.4 mengembalikan en() ke aslinya: iklan upgrade jalan NORMAL
  // (nonton 3 iklan per level iklan). JANGAN pasang bypass upAd lagi
  // tanpa bukti baru dari server. REPS di bawah TIDAK lagi menyentuh en().
  var REPS = [
    ['maxSpeed:48.5+25*Qs(n.engine,60)',
     'maxSpeed:(48.5+25*Qs(n.engine,60))*' + SPEED_MUL],
    ['accel:8.5+4*Qs(n.engine,60)',
     'accel:(8.5+4*Qs(n.engine,60))*' + SPEED_MUL],
    ['mu:1.24+.6*Qs(n.tires,60)',
     'mu:(1.24+.6*Qs(n.tires,60))*' + GRIP_MUL],
    ['corner:.9+.09*Qs(n.driver,60)',
     'corner:(.9+.09*Qs(n.driver,60))*' + CORNER_MUL]
  ];

  // ---- Hook + auto-harvest: ditempel di AKHIR app.js (module scope) ----
  // ef() = fungsi panen ASLI game (async): kalau Cr()<1 buka modal nf(),
  // kalau lolos panggil we("harvest",{}) ke server. Cr() = jumlah telur di
  // storage saat ini. w = state akun (w.storeCap, w.gems, ...). C sekarang
  // KONSTANTA (C.MIN_LAP_MS, C.START_QUOTA), BUKAN state akun lagi.
  // Poller cuma memanggil ef() saat Cr()>=1 — persis syarat tombol panen
  // di game (tombol gemchest memanggil ef() langsung, tanpa cek kuota).
  // KUOTA DIHAPUS di build baru (11 Des 2026): migrasi m2 mindah kuota
  // lama ke wallet sekali, lalu kuota jadi 0 selamanya — jadi JANGAN cek
  // kuota di poller (pelajaran Lay Run v1.9: guard poller harus sama
  // persis dengan guard tombol game, kalau tidak panen tidak pernah jalan).
  // (v1.9: simbol build 12-11 15:42 — dulu Gu()/ho()/A, sekarang ef()/Cr()/w; we() tetap. Semua top-level module scope, hook di akhir file satu scope.)
  function hookCode() {
    return '\n;window.__HR_PATCH__={mul:' + SPEED_MUL +
      ',autoHarvest:' + (AUTO_HARVEST ? 'true' : 'false') +
      ',lastHarvest:0};' +
      '\nfunction __hrTick(){try{' +
      'if(!window.__HR_PATCH__.autoHarvest)return;' +
      'if(typeof w==="undefined"||!w)return;' +
      'if(Date.now()-window.__HR_PATCH__.lastHarvest<' + HARVEST_COOLDOWN_MS + ')return;' +
      'if(Cr()>=1){window.__HR_PATCH__.lastHarvest=Date.now();ef();}' +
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
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">HARVEST RALLY PATCH v1.9 SPEED x' + SPEED_MUL +
      ' + GRIP x' + GRIP_MUL + ' + CORNER x' + CORNER_MUL + ' TEST + AUTO-HARVEST ' + (AUTO_HARVEST ? 'ON' : 'OFF') +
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
    btn.textContent = '⚡ Harvest Rally x' + SPEED_MUL + ' TEST + Auto-Harvest — buka di tab baru';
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
