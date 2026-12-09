// ==UserScript==
// @name         UFO Trộm Bò — Gem x50 + Bank x1e9 + Cargo x99
// @namespace    yovmiar19-ufo-trom-bo-patch
// @version      1.0
// @description  Percepat UFO Trộm Bò: gemPerSec x50 + gemBank cap 120 dtk -> 1e9 dtk + cargo 3 -> 99, jadi kuota harian terkuras dalam hitungan menit per harvest (bukan 8-24 jam main). Jalan di halaman game ASLI (inline script hasil patch ditempel di HTML blob, seperti patch OMF v1.5 / Harvest Rally), jadi tetap nyambung ke server + save asli. Game v12-09 22:51 (live, diverifikasi 9 Des 2026). TIDAK mengubah kuota (kuota cuma nambah dari iklan asli), TIDAK mengubah jumlah harvest/swap/withdraw, TIDAK auto-withdraw, TIDAK auto-beli, TIDAK bypass iklan (server cuma kredit iklan setelah callback AdsGram / postback Monetag — verified live). Peringatan: server membalas harvest dengan `credited` — kalau `credited` berulang kali jauh lebih kecil dari yang dikirim, server ngecek laju waktu dan patch ini kurang efektif; fallback-nya max-out localStorage (snippet terpisah). Iklan kuota/spin/daily TETAP jalan normal.
// @author       Alya (untuk Yovmi)
// @match        https://loankoko9988-pixel.github.io/ufo-trom-bo/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  // Pengali laju gem (gemPerSec). x50: store terisi sampai batas kuota
  // dalam hitungan menit, bukan 8-24 jam main aktif. Gems/hari TETAP
  // dibatasi kuota iklan (~714 gems/hari di mult 1.0) — patch ini cuma
  // mempercepat pengurasan kuota, bukan menambah kuota.
  var GEM_MUL = 50;
  // Kapasitas bank gem per tangkapan: ps*120 (120 detik) -> ps*1e9
  // (praktis tanpa batas) supaya UFO tidak berhenti nabung antar
  // tangkapan.
  var BANK_MUL = 1e9;
  var BANK_TXT = '1e9'; // tampilan di banner/kode — (1e9).toString() = '1000000000', jadi pakai literal ini
  // Kapasitas cargo per trip: 3 -> 99 (lebih sedikit pulang-pergi).
  var CARGO = 99;
  // ================================

  // Sudah di dokumen hasil patch (blob) — jangan patch dua kali.
  if (location.protocol === 'blob:') return;
  // Kalau percobaan sebelumnya gagal, jangan coba lagi di tab ini (biar game asli tetap ke-load).
  try { if (sessionStorage.getItem('ufo_patch_nopatch')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  // ---- Patch laju gem ----
  // gemPerSec (app.js live ~l.590): seluruh return arrow function dibungkus
  // kurung lalu dikali GEM_MUL. Satu-satunya kemunculan (diverifikasi).
  // gemBank (live ~l.1489): cap `ps * 120` -> `ps * 1e9`.
  // capacity (live ~l.586): `() => 3` -> `() => 99`.
  // SENGAJA tidak di-patch: validasi kuota/iklan, jumlah harvest, swap,
  // withdraw, dan steal-count (leaderboard, paling gampang kedeteksi).
  var REPS = [
    ['const gemPerSec = (noSuper) => CONFIG.GEM_DAY_ADS * adQ() * gemMulV() / (CONFIG.GEM_DAY_HOURS * 3600) * gemUpMul() * (CONFIG.VIP_GEM_SPEED[vipLv()] || 1) * (!noSuper && superOn() ? 2 : 1);',
     'const gemPerSec = (noSuper) => (CONFIG.GEM_DAY_ADS * adQ() * gemMulV() / (CONFIG.GEM_DAY_HOURS * 3600) * gemUpMul() * (CONFIG.VIP_GEM_SPEED[vipLv()] || 1) * (!noSuper && superOn() ? 2 : 1)) * ' + GEM_MUL + ';'],
    ['gemBank = Math.min(gemBank + Math.max(0, now - gemBankT) / 1e3 * ps, ps * 120);',
     'gemBank = Math.min(gemBank + Math.max(0, now - gemBankT) / 1e3 * ps, ps * ' + BANK_TXT + ');'],
    ['const capacity = () => 3;',
     'const capacity = () => ' + CARGO + ';']
  ];

  function countOccurrences(hay, needle) {
    return hay.split(needle).length - 1;
  }

  function patchJs(js) {
    for (var i = 0; i < REPS.length; i++) {
      var oldStr = REPS[i][0];
      if (countOccurrences(js, oldStr) !== 1) return null;
      js = js.split(oldStr).join(REPS[i][1]);
    }
    return js;
  }

  function patchHtml(html, patchedJs) {
    // 1) Ganti inline <script> (satu-satunya <script> tanpa atribut) dengan
    //    script hasil patch. JANGAN pakai blob URL untuk script (pelajaran
    //    Harvest Rally v1.0, 9 Des 2026): blob URL dibuat dokumen asli, dan
    //    begitu dokumen asli di-unload saat location.replace, Chrome
    //    MENCABUT blob itu — script lalu 404 dan game tidak pernah boot.
    //    Inline tidak kena cabut karena JS-nya jadi bagian dokumen blob itu
    //    sendiri. Syarat: script tidak boleh mengandung literal "</script"
    //    (live v12-09 22:51: 0 kemunculan, diverifikasi) — kalau update game
    //    nanti memunculkannya, patch menyerah aman (giveUp) supaya game
    //    asli tetap ke-load.
    if (patchedJs.indexOf('</script') !== -1) return null;
    if (countOccurrences(html, '<script>') !== 1) return null;
    var openIdx = html.indexOf('<script>');
    var closeIdx = html.indexOf('</script>', openIdx);
    if (openIdx === -1 || closeIdx === -1) return null;
    html = html.slice(0, openIdx + '<script>'.length) + '\n' + patchedJs + '\n' + html.slice(closeIdx);
    // 2) API_URL game ini HARDCODED (https://ufo-trom-bo.loankoko9988.workers.dev),
    //    bukan turunan location.hostname — jadi TIDAK perlu perbaikan
    //    API_BASE seperti Harvest Rally. Blob mewarisi origin github.io,
    //    jadi save + localStorage + koneksi server tetap sama.
    // 3) Banner hijau penanda patch aktif.
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">UFO TRỘM BÒ PATCH v1.0 GEM x' + GEM_MUL +
      ' + BANK x' + BANK_TXT + ' + CARGO x' + CARGO + ' aktif (Tampermonkey) — game + save ASLI</div>';
    if (countOccurrences(html, '<div id="app">') !== 1) return null;
    html = html.split('<div id="app">').join(banner + '\n<div id="app">');
    return html;
  }

  function giveUp() {
    try { sessionStorage.setItem('ufo_patch_nopatch', '1'); } catch (e) {}
    location.reload();
  }

  // ---- Mode 1: di dalam Telegram (iframe) ----
  // Pindah halaman di dalam iframe bikin game tidak bisa dibuka (blob tidak
  // jalan di sana). Jadi script cuma nempel satu tombol melayang: tap tombol
  // itu untuk buka game di tab baru — di tab baru script jalan normal
  // (mode 2) dan versi patch aktif. Game di iframe tetap jalan normal.
  function injectButton() {
    if (document.getElementById('ufo-patch-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'ufo-patch-btn';
    btn.textContent = '⚡ UFO Trộm Bò GEM x' + GEM_MUL + ' — buka di tab baru';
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
  // Ambil HTML game, patch inline script-nya, lalu buka hasilnya sebagai
  // blob. Blob mewarisi origin halaman asli (github.io) — jadi save, login
  // Telegram, dan koneksi server tetap sama. Hash (#tgWebAppData) ikut
  // dibawa supaya initData Telegram tidak hilang.
  try { window.stop(); } catch (e) {}

  fetch(location.href, { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) {
      var m = /<script>([\s\S]*?)<\/script>/.exec(html);
      if (!m) { giveUp(); return; }
      var patchedJs = patchJs(m[1]);
      if (patchedJs === null) { giveUp(); return; }
      var patchedHtml = patchHtml(html, patchedJs);
      if (patchedHtml === null) { giveUp(); return; }
      var url = URL.createObjectURL(new Blob([patchedHtml], { type: 'text/html' }));
      location.replace(url + location.hash);
    })
    .catch(function () { giveUp(); });
})();
