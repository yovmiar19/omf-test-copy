// ==UserScript==
// @name         UFO Trộm Bò — Gem x50 + Bank x1e9 + Cargo x99 + Fly x12 + Beam x12 + Auto-Harvest
// @namespace    yovmiar19-ufo-trom-bo-patch
// @version      1.8
// @description  Percepat UFO Trộm Bò: gemPerSec x50 + gemBank cap 120 dtk -> 1e9 dtk + cargo 3 -> 99, jadi kuota harian terkuras dalam hitungan menit per harvest (bukan 8-24 jam main). v1.1 TAMBAH auto-harvest: panggil harvest() ASLI game tiap 60 dtk saat S.store >= 1 (maks 1x per 3 menit), jadi tidak perlu tap tombol panen manual. Jalan di halaman game ASLI (inline script hasil patch ditempel di HTML blob, seperti patch OMF v1.5 / Harvest Rally), jadi tetap nyambung ke server + save asli. Game v12-11 00:02 (live, diverifikasi 11 Des 2026). v1.3 (12 Des 2026): dev tambah guard !S.superNoGem di formula gemPerSec — anchor v1.2 0x di build baru → giveUp; v1.3 pakai formula baru, multiplier sama. v1.4 (12 Des 2026): TAMBAH kecepatan GERAKAN UFO x3. v1.5 (12 Des 2026): FLY_MUL 3 -> 12 (flySpeed 70 -> 840 px/dtk basis) atas permintaan Yovmi — x3 masih terasa lambat; moveTo meredam kecepatan dekat target (min(sp, d*3) + smoothing) jadi UFO tetap berhenti mulus tanpa overshoot. v1.8 (12 Des 2026): FIX auto-harvest tidak jalan di produksi — guard lama cuma S.store>=1, padahal saat kuota gem habis store gem tidak naik sementara storeCoin menumpuk dan kho penuh (UFO istirahat); guard sekarang storeFull() || S.store>=1 || S.storeCoin>=1 (quota-independent saat penuh, pola Lay Run), aksi openShip() lalu harvest() asli (jalur klik tàu mẹ tengah atas -> panel -> panen, tanpa klik tombol #harvest yang memicu iklan interstitial). v1.6 (12 Des 2026): TAMBAH kecepatan TARIK beam x12 (beamPower 48 -> 576 px/dtk basis sebelum beamMul/super/turbo, dibagi massa hewan) atas permintaan Yovmi; lift beam tanpa damping/cap dan capture dicek c.y < ufo.y+12 tiap frame, jadi multiplier besar tidak bikin hewan lolos. TIDAK mengubah kuota (kuota cuma nambah dari iklan asli), TIDAK mengubah jumlah harvest/swap/withdraw, TIDAK auto-withdraw, TIDAK auto-beli, TIDAK bypass iklan (server cuma kredit iklan setelah callback AdsGram / postback Monetag — verified live). Peringatan: server membalas harvest dengan `credited` — kalau `credited` berulang kali jauh lebih kecil dari yang dikirim, server ngecek laju waktu dan patch ini kurang efektif; fallback-nya max-out localStorage (snippet terpisah). Iklan kuota/spin/daily TETAP jalan normal.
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
  // Pengali kecepatan GERAKAN/terbang UFO (flySpeed). Basis game 70 px/dtk
  // (sebelum multiplier upgrade speed/turbo/super). x12 = 840 px/dtk basis:
  // praktis teleport menyeberangi layar, tapi moveTo() game meredam
  // kecepatan saat dekat target (min(sp, d*3) + smoothing dt*6), jadi UFO
  // tetap berhenti mulus di hewan/beam/tàu mẹ dan tidak overshoot liar.
  var FLY_MUL = 12;
  // Pengali kecepatan TARIK beam (beamPower): laju angkat hewan ke UFO.
  // Basis game 48 px/dtk (sebelum beamMul upgrade/super; pemakaian dibagi
  // massa hewan, turbo x1.4). x12 = 576 px/dtk basis: hewan terangkat
  // dalam hitungan frame. Lift beam TIDAK punya damping/cap dan capture
  // dicek c.y < ufo.y + 12 tiap frame, jadi overshoot tetap ke-capture.
  var BEAM_MUL = 12;
  // Kapasitas bank gem per tangkapan: ps*120 (120 detik) -> ps*1e9
  // (praktis tanpa batas) supaya UFO tidak berhenti nabung antar
  // tangkapan.
  var BANK_MUL = 1e9;
  var BANK_TXT = '1e9'; // tampilan di banner/kode — (1e9).toString() = '1000000000', jadi pakai literal ini
  // Kapasitas cargo per trip: 3 -> 99 (lebih sedikit pulang-pergi).
  var CARGO = 99;
  // Auto-harvest: true = panen otomatis saat kho penuh / ada gem / ada coin.
  // Poller cuma memanggil harvest() ASLI game — persis seperti tap tombol
  // panen manual; server yang menghitung credited-nya. false = mati.
  var AUTO_HARVEST = true;
  // Cek kondisi panen tiap 60 detik; panen maksimal 1x per 3 menit.
  var HARVEST_POLL_MS = 60000;
  var HARVEST_COOLDOWN_MS = 180000;
  // ================================

  // Sudah di dokumen hasil patch (blob) — jangan patch dua kali.
  if (location.protocol === 'blob:') return;
  // Kalau percobaan sebelumnya gagal, jangan coba lagi di tab ini (biar game asli tetap ke-load).
  try { sessionStorage.removeItem('ufo_patch_nopatch'); if (sessionStorage.getItem('ufo_patch_nopatch_v18')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  // ---- Patch laju gem ----
  // gemPerSec (live ~l.1029): seluruh return arrow function dibungkus
  // kurung lalu dikali GEM_MUL. Satu-satunya kemunculan (diverifikasi).
  // v1.2: formula ditulis ulang dev (dulu GEM_DAY_ADS*adQ()/GEM_DAY_HOURS,
  // sekarang FREE_GEM_DAY + vipBonusDay() / 86400 + super adQ()/SUPER_SECONDS).
  // gemBank (live ~l.1919): cap `ps * 120` -> `ps * 1e9`.
  // capacity (live ~l.1002): `() => 3` -> `() => 99`.
  // SENGAJA tidak di-patch: validasi kuota/iklan, jumlah harvest, swap,
  // withdraw, dan steal-count (leaderboard, paling gampang kedeteksi).
  var REPS = [
    ['const gemPerSec = (noSuper) => (CONFIG.FREE_GEM_DAY * gemUpMul() * ((CONFIG.VIP_GEM_SPEED[vipLv()] || 1) + xmSpd()) + vipBonusDay()) * gemMulV() / 86400 + (!noSuper && superOn() && !S.superNoGem ? adQ() / CONFIG.SUPER_SECONDS : 0);',
     'const gemPerSec = (noSuper) => ((CONFIG.FREE_GEM_DAY * gemUpMul() * ((CONFIG.VIP_GEM_SPEED[vipLv()] || 1) + xmSpd()) + vipBonusDay()) * gemMulV() / 86400 + (!noSuper && superOn() && !S.superNoGem ? adQ() / CONFIG.SUPER_SECONDS : 0)) * ' + GEM_MUL + ';'],
    ['gemBank = Math.min(gemBank + Math.max(0, now - gemBankT) / 1e3 * ps, ps * 120);',
     'gemBank = Math.min(gemBank + Math.max(0, now - gemBankT) / 1e3 * ps, ps * ' + BANK_TXT + ');'],
    ['const capacity = () => 3;',
     'const capacity = () => ' + CARGO + ';'],
    // flySpeed (live ~l.774): kecepatan terbang UFO, satu-satunya definisi;
    // dipakai moveTo() untuk semua gerakan (seek/beam/return). Dikali FLY_MUL.
    ['const flySpeed = () => 70 * spdMul(S.lv.speed) * (turbo > 0 ? 1.4 : 1) * (superOn() ? 2 : 1);',
     'const flySpeed = () => 70 * spdMul(S.lv.speed) * (turbo > 0 ? 1.4 : 1) * (superOn() ? 2 : 1) * ' + FLY_MUL + ';'],
    // beamPower (live ~l.775): laju angkat beam, satu-satunya definisi;
    // dipakai mode "beam": c.y -= dt * beamPower() / c.k.mass * turbo.
    // Dikali BEAM_MUL.
    ['const beamPower = () => 48 * beamMul(S.lv.beam) * (superOn() ? 2 : 1);',
     'const beamPower = () => 48 * beamMul(S.lv.beam) * (superOn() ? 2 : 1) * ' + BEAM_MUL + ';']
  ];

  function countOccurrences(hay, needle) {
    return hay.split(needle).length - 1;
  }

  // ---- Hook auto-harvest: ditempel di DALAM IIFE script (sebelum })(); penutup) ----
  // Inline script game dibungkus IIFE (function(){"use strict";...})() —
  // jadi harvest()/S TIDAK ada di window dan hook yang ditempel SETELAH
  // script tidak bisa melihat mereka. Hook HARUS disisipkan sebelum })();
  // terakhir supaya satu scope dengan fungsi game. (patchJs memverifikasi
  // titik sisipnya; kalau struktur script berubah, patch menyerah aman /
  // giveUp.) Poller cuma memanggil harvest() ASLI saat S.store>=1 — persis
  // tap tombol #harvest manual. harvest() sendiri yang nge-guard (return
  // kalau store < 0.01 dan tidak ada storeCoin dan store belum penuh) dan
  // yang nge-post api("harvest") ke server; server yang menghitung credited.
  // Tidak ada kuota/iklan/swap/withdraw yang disentuh.
  function hookCode() {
    return '\n;window.__UFO_PATCH__={autoHarvest:' + (AUTO_HARVEST ? 'true' : 'false') +
      ',lastHarvest:0,harvests:0};' +
      '\n;window.__UFO_DEBUG__={getState:function(){return S;},tick:function(){__ufoTick();}};' +
      '\nfunction __ufoTick(){try{' +
      'if(!window.__UFO_PATCH__.autoHarvest)return;' +
      'if(typeof S==="undefined"||!S)return;' +
      'if(typeof harvest==="undefined")return;' +
      'if(Date.now()-window.__UFO_PATCH__.lastHarvest<' + HARVEST_COOLDOWN_MS + ')return;' +
      'var full=(typeof storeFull==="function")&&storeFull();' +
      'if(full||(S.store||0)>=1||(S.storeCoin||0)>=1){window.__UFO_PATCH__.lastHarvest=Date.now();window.__UFO_PATCH__.harvests++;if(typeof openShip==="function")openShip();harvest();}' +
      '}catch(e){}}' +
      '\nsetTimeout(__ufoTick,15000);' +
      '\nsetInterval(__ufoTick,' + HARVEST_POLL_MS + ');';
  }

  function patchJs(js) {
    for (var i = 0; i < REPS.length; i++) {
      var oldStr = REPS[i][0];
      if (countOccurrences(js, oldStr) !== 1) return null;
      js = js.split(oldStr).join(REPS[i][1]);
    }
    // Sisipkan hook DI DALAM IIFE, sebelum })(); penutup terakhir.
    // Setelah titik itu hanya boleh ada whitespace — kalau tidak, struktur
    // script berubah dan patch menyerah aman.
    var closeIdx = js.lastIndexOf('})();');
    if (closeIdx === -1) return null;
    if (/\S/.test(js.slice(closeIdx + 5))) return null;
    return js.slice(0, closeIdx) + hookCode() + js.slice(closeIdx);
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
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">UFO TRỘM BÒ PATCH v1.8 GEM x' + GEM_MUL +
      ' + BANK x' + BANK_TXT + ' + CARGO x' + CARGO + ' + FLY x' + FLY_MUL + ' + BEAM x' + BEAM_MUL + ' + AUTO-HARVEST ' + (AUTO_HARVEST ? 'ON' : 'OFF') + ' aktif (Tampermonkey) — game + save ASLI</div>';
    if (countOccurrences(html, '<div id="app">') !== 1) return null;
    html = html.split('<div id="app">').join(banner + '\n<div id="app">');
    return html;
  }

  function giveUp() {
    try { sessionStorage.setItem('ufo_patch_nopatch_v18', '1'); } catch (e) {}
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
    btn.textContent = '⚡ UFO Trộm Bò GEM x' + GEM_MUL + ' + Fly x' + FLY_MUL + ' + Beam x' + BEAM_MUL + ' + Auto-Harvest — buka di tab baru';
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
