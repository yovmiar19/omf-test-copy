// ==UserScript==
// @name         Old Man Fishing — Fast Boat x10 (TEST)
// @namespace    yovmiar19-omf-fastboat
// @version      1.7
// @description  Percepat kapal game Ông Lão Câu Cá (Old Man Fishing) 10x + semua upgrade Lv999 + semua map sampai Legendary Ocean (m11) + biaya/harga 0 — jalan di halaman game ASLI, jadi tetap nyambung ke server + save asli. Game v12-13 09:11 (live, diverifikasi 14 Des 2026). v1.7: dev menambah faktor CONFIG.UP_GEM_PRICE_X (x3) ke cabang speed/beam di cost() — anchor v1.6 jadi 0x, REP diganti ke blok baru; multiplier/perilaku lain tidak berubah. v1.6: dev rebuild — cost() ditulis ulang (cabang soft-cap buat speed/beam, pertumbuhan gem di atas level lunak), pola lama 0x jadi REP diganti ke blok baru; bypass iklan v1.5 DIHAPUS karena di build baru needAd() selalu false (cabang iklan di buy() sudah mati — upgrade di game baru cuma butuh koin, dan biaya 0 dari patch bikin gratis). TIDAK mengubah panen, kuota, atau gem: panen tetap pakai kode game dan tetap dibatasi kuota iklan server (kuota cuma nambah dari iklan asli yang ditonton). Map terbaik menaikkan pengali panen sampai 1,5x per kuota — tapi kuotanya sendiri tetap harus dari iklan asli.
// @author       Alya (untuk Yovmi)
// @match        https://loankoko9988-pixel.github.io/ong-lao-cau-ca/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // Sudah di dokumen hasil patch (blob) — jangan patch dua kali.
  if (location.protocol === 'blob:') return;
  // Jangan jalan di halaman admin.
  if (location.pathname.indexOf('admin') !== -1) return;
  // Kalau percobaan sebelumnya gagal, jangan coba lagi di tab ini (biar game asli tetap ke-load).
  try { if (sessionStorage.getItem('omf_fastboat_nopatch_v17')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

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
    // Semua upgrade gratis (biaya koin = 0) + semua map gratis (harga = 0).
    // cost() cuma dipakai buy() upgrade; harga map cuma dipakai beli map.
    // v1.7: build v12-13 09:11 menambah CONFIG.UP_GEM_PRICE_X (x3) ke
    // cabang speed/beam — anchor v1.6 jadi 0x, blok di bawah sudah baru.
    // v1.6: dev menulis ulang cost() di build v12-11 08:37 — dari one-liner
    // jadi blok dengan cabang soft-cap buat speed/beam (di atas
    // CONFIG.UP_SOFT_LV pertumbuhannya pakai UP_GROW_GEM/UP_GROW_HARD).
    // Pola v1.5 jadi 0x; REP ini memakai blok baru persis seperti di file
    // live (1x, diverifikasi 11 Des 2026).
    // Bypass iklan v1.5 (if (!await showAd()) return; -> if (false) return;)
    // DIHAPUS di v1.6: polanya 0x di build baru DAN sudah tidak diperlukan —
    // di build baru `const needAd = (k) => false;` sehingga cabang iklan di
    // buy() tidak pernah jalan; upgrade di game baru cuma butuh koin, dan
    // cost 0 dari patch ini bikin tap upgrade langsung naik level.
    ['const cost = (k) => {\n    const l = S.lv[k];\n    if (k === "speed" || k === "beam") {\n      const a = Math.min(l, CONFIG.UP_SOFT_LV), b = Math.max(0, l - CONFIG.UP_SOFT_LV);\n      return Math.floor(Math.min(1e300, UP_COST_MULT * CONFIG.UP_GEM_PRICE_X * UPS[k].base * Math.pow(CONFIG.UP_GROW_GEM, a) * Math.pow(CONFIG.UP_GROW_HARD, b)));\n    }\n    return Math.floor(UP_COST_MULT * UPS[k].base * Math.pow(UPS[k].grow, l));\n  };',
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
     '<body>\n<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">FAST BOAT x10 v1.7 + MAX LV999 + LEGENDARY OCEAN aktif (Tampermonkey) — game + save ASLI</div>\n<div id="app">']
  ];

  function countOccurrences(hay, needle) {
    return hay.split(needle).length - 1;
  }

  function patch(html) {
    for (var i = 0; i < REPS.length; i++) {
      var oldStr = REPS[i][0];
      if (countOccurrences(html, oldStr) !== 1) return null;
      html = html.split(oldStr).join(REPS[i][1]);
    }
    return html;
  }

  function giveUp() {
    try { sessionStorage.setItem('omf_fastboat_nopatch_v17', '1'); } catch (e) {}
    location.reload();
  }

  // ---- Mode 1: di dalam Telegram (iframe) ----
  // Pindah halaman di dalam iframe bikin game tidak bisa dibuka (blob tidak
  // jalan di sana). Jadi script cuma nempel satu tombol melayang: tap tombol
  // itu untuk buka game di tab baru — di tab baru script jalan normal
  // (mode 2) dan versi cepatnya aktif. Game di iframe tetap jalan normal.
  function injectButton() {
    if (document.getElementById('omf-fastboat-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'omf-fastboat-btn';
    btn.textContent = '⚡ Fast Boat x10 — buka di tab baru';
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
  // Ambil HTML game, patch angka kecepatan, buka hasilnya sebagai blob.
  // Blob mewarisi origin halaman asli (github.io) — jadi save, login
  // Telegram, dan koneksi server tetap sama. Hash (#tgWebAppData) ikut
  // dibawa supaya initData Telegram tidak hilang.
  try { window.stop(); } catch (e) {}

  fetch(location.href, { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) {
      var patched = patch(html);
      if (patched === null) { giveUp(); return; }
      var url = URL.createObjectURL(new Blob([patched], { type: 'text/html' }));
      location.replace(url + location.hash);
    })
    .catch(function () { giveUp(); });
})();
