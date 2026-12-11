// ==UserScript==
// @name         UFO Trộm Bò — Max-Out localStorage (otomatis)
// @namespace    yovmiar19-ufo-trom-bo-maxout
// @version      1.1
// @description  Terapkan max-out localStorage UFO Trộm Bò OTOMATIS tiap halaman dimuat: coin 999.999.999, upgrade speed/beam 500 + cargo/value 100, semua map m1-m11 kebuka, map m11 aktif. Tidak menyentuh gems/store (percuma online — server menimpa/membatasi keduanya tiap sync). Logika sama persis dengan snippet console yang sudah diverifikasi terhadap parse() asli game live. v1.1: set m2: true — parse() v12-11 me-reset store jadi 0 kalau save tidak punya m2. Efek: laju gem 3.45x (~7,2/jam vs ~2,1), server tidak bisa mendeteksi/membatalkan (server tidak pernah melihat coin/lv/map). Batas tetap kuota iklan (~714 gems/hari butuh ~150 iklan/hari). Jalan di halaman game ASLI (bukan blob), jadi tetap nyambung ke server + save asli. TIDAK mengubah kuota, TIDAK mengubah jumlah harvest/swap/withdraw, TIDAK auto-withdraw, TIDAK auto-beli, TIDAK bypass iklan.
// @author       Alya (untuk Yovmi)
// @match        https://loankoko9988-pixel.github.io/ufo-trom-bo/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  var KEY = 'ufo-tele-v1';
  var MAX_COINS = 999999999;
  var MAX_LV = { speed: 500, beam: 500, cargo: 100, value: 100 };
  var ALL_MAPS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11'];
  var ACTIVE_MAP = 'm11';

  // ===== 1. Terapkan max-out SEBELUM script game membaca save =====
  // document-start: localStorage origin ini sudah tersedia, script game
  // belum jalan. Kalau belum ada save (game belum pernah dibuka), diam
  // saja — game akan membuat save-nya, dan load berikutnya di-max-out.
  var applied = false;
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var s = JSON.parse(raw);
      if (s && typeof s === 'object') {
        s.coins = MAX_COINS;
        s.lv = { speed: MAX_LV.speed, beam: MAX_LV.beam, cargo: MAX_LV.cargo, value: MAX_LV.value };
        s.maps = ALL_MAPS.slice();
        s.map = ACTIVE_MAP;
        // v12-11: parse() game me-reset store jadi 0 kalau save tidak
        // punya m2: true (migrasi m2). Set flag-nya supaya store yang
        // dipertahankan tidak hilang saat game load berikutnya.
        s.m2 = true;
        s.savedAt = Date.now();
        // Field lain dipertahankan apa adanya (gems, store, streak,
        // alamat TON, dsb.) — TIDAK disentuh gems/store.
        localStorage.setItem(KEY, JSON.stringify(s));
        applied = true;
      }
    }
  } catch (e) {
    // Save bukan JSON valid / localStorage tidak tersedia: diam saja,
    // jangan ganggu game.
    applied = false;
  }

  // ===== 2. Banner konfirmasi (hanya kalau ada save yang diubah) =====
  if (!applied) return;
  function showBanner() {
    var b = document.createElement('div');
    b.textContent = 'UFO MAX-OUT APPLIED — coins 999,999,999, upgrades max, all maps';
    b.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:999999;background:#16a34a;color:#fff;font:700 13px/1.4 system-ui,sans-serif;padding:8px 14px;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.4);pointer-events:none';
    document.body.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 8000);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showBanner);
  } else {
    showBanner();
  }
})();
