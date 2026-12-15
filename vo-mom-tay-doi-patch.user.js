// ==UserScript==
// @name         Võ Mồm Tay Đôi — Gem x50 + Bank x1e9 + Cargo x99 + Fly/Beam x12 + Auto-Harvest
// @namespace    yovmiar19-vo-mom-tay-doi-patch
// @version      1.3
// @description  Võ Mồm Tay Đôi (idle karaoke/live, mesin sama UFO Trộm Bò): gemPerSec x50 + gemBank cap 120 dtk -> 1e9 dtk + cargo 3 -> 99 + kecepatan gerak (flySpeed) x12 + kecepatan tarik/KO (beamPower) x12, jadi kuota Ngọc harian terkuras dalam hitungan menit per harvest. Auto-harvest: panggil harvest() ASLI game tiap 60 dtk saat kho phòng Live PENUH (karakter berhenti/istirahat) atau ada isi + kuota (maks 1x per 3 menit, tanpa iklan). v1.3 (14 Des 2026: dev rebuild bundle v12-13 09:40, anchor gemPerSec berubah — faktor VIP_GEM_SPEED sekarang ((CONFIG.VIP_GEM_SPEED[vipLv()] || 1) + xmSpd()); anchor disesuaikan, multiplier/perilaku TIDAK berubah, flag giveUp berversi v13 + hapus flag v12 lama). v1.2 (12 Des 2026: flag giveUp berversi v12 + hapus flag lama, toast alasan gagal terlihat, tombol iframe di-inject ulang tiap 2 dtk kalau kehapus render game, @match tanpa trailing slash juga. v1.1 (12 Des 2026: tambah @match github.io — bot ternyata memuat game dari loankoko9988-pixel.github.io/vo-mom-tay-doi/, bundle byte-identik dengan workers.dev, API_URL absolut ke Worker; v1.0 domain dari pola workers.dev). Jalan di halaman game ASLI (HTML satu file hasil patch anchor ditempel sebagai blob, aset dibuat absolut ke Worker, API_URL sudah absolut) jadi tetap nyambung server + save asli. Game build v12-13 09:40. TIDAK mengubah kuota (kuota cuma nambah dari iklan asli), TIDAK mengubah jumlah harvest/swap/withdraw, TIDAK auto-withdraw/beli, TIDAK bypass iklan (server kredit iklan setelah callback AdsGram/Monetag), TIDAK falsifikasi laporan ke server. Peringatan sama UFO: server membalas harvest dengan credited — kalau credited berulang jauh lebih kecil dari yang dikirim, server ngecek laju waktu dan patch kurang efektif. Iklan X2 COIN/SIÊU TỐC/TÚI COIN/daily TETAP jalan normal.
// @author       Alya (untuk Yovmi)
// @match        https://vo-mom-tay-doi.loankoko9988.workers.dev/*
// @match        https://loankoko9988-pixel.github.io/vo-mom-tay-doi/*
// @match        https://loankoko9988-pixel.github.io/vo-mom-tay-doi*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  var GEM_MUL = 50;      // pengali laju Ngọc (gemPerSec)
  var BANK_TXT = '1e9';  // cap gemBank (detik akrual)
  var CARGO = 99;        // kapasitas angkut per trip (asli 3)
  var FLY_MUL = 12;      // kecepatan gerak karakter (flySpeed 70 -> 840)
  var BEAM_MUL = 12;     // kecepatan KO/tarik (beamPower 48 -> 576)
  var AUTO_HARVEST = true;
  var HARVEST_POLL_MS = 60000;
  var HARVEST_COOLDOWN_MS = 180000;
  // ================================

  if (location.protocol === 'blob:') return;
  try { sessionStorage.removeItem('vmt_patch_nopatch'); sessionStorage.removeItem('vmt_patch_nopatch_v12'); if (sessionStorage.getItem('vmt_patch_nopatch_v13')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  var WORKER = 'https://vo-mom-tay-doi.loankoko9988.workers.dev';

  function countOccurrences(hay, needle) {
    return hay.split(needle).length - 1;
  }

  // Hook ditempel setelah ART.loadAssets(...) di scope utama game:
  // harvest()/storeFull()/gemRoom()/S adalah fungsi+state asli game.
  // Guard persis game: kho penuh (storeFull, karakter istirahat) selalu
  // dipanen tanpa syarat kuota; selain itu panen kalau ada isi + kuota.
  function hookCode() {
    return '\n;window.__VMT_PATCH__={gemMul:' + GEM_MUL +
      ',autoHarvest:' + (AUTO_HARVEST ? 'true' : 'false') +
      ',lastHarvest:0,harvests:0};' +
      '\nfunction __vmtTick(){try{' +
      'if(!window.__VMT_PATCH__.autoHarvest)return;' +
      'if(Date.now()-window.__VMT_PATCH__.lastHarvest<' + HARVEST_COOLDOWN_MS + ')return;' +
      'if(storeFull()||(S.store>=0.01&&gemRoom()>=0.01)){' +
      'window.__VMT_PATCH__.lastHarvest=Date.now();window.__VMT_PATCH__.harvests++;harvest(true);}' +
      '}catch(e){}}' +
      '\nsetTimeout(__vmtTick,15000);' +
      '\nsetInterval(__vmtTick,' + HARVEST_POLL_MS + ');';
  }

  function patchHtml(html) {
    var reps = [
      // gemPerSec x50 (seluruh return dibungkus, pola UFO v1.3+)
      ['const gemPerSec = (noSuper) => (CONFIG.FREE_GEM_DAY * gemUpMul() * ((CONFIG.VIP_GEM_SPEED[vipLv()] || 1) + xmSpd()) + vipBonusDay()) * gemMulV() / 86400 + (!noSuper && superOn() && !S.superNoGem ? adQ() / CONFIG.SUPER_SECONDS : 0);',
       'const gemPerSec = (noSuper) => ((CONFIG.FREE_GEM_DAY * gemUpMul() * ((CONFIG.VIP_GEM_SPEED[vipLv()] || 1) + xmSpd()) + vipBonusDay()) * gemMulV() / 86400 + (!noSuper && superOn() && !S.superNoGem ? adQ() / CONFIG.SUPER_SECONDS : 0)) * ' + GEM_MUL + ';'],
      // gemBank cap 120 dtk -> 1e9 dtk
      ['gemBank = Math.min(gemBank + Math.max(0, now - gemBankT) / 1e3 * ps, ps * 120);',
       'gemBank = Math.min(gemBank + Math.max(0, now - gemBankT) / 1e3 * ps, ps * 1e9);'],
      // cargo 3 -> 99
      ['const capacity = () => 3;',
       'const capacity = () => ' + CARGO + ';'],
      // kecepatan gerak x12
      ['const flySpeed = () => 70 * spdMul(S.lv.speed) * (turbo > 0 ? 1.4 : 1) * (superOn() ? 2 : 1);',
       'const flySpeed = () => 70 * spdMul(S.lv.speed) * (turbo > 0 ? 1.4 : 1) * (superOn() ? 2 : 1) * ' + FLY_MUL + ';'],
      // kecepatan KO/tarik x12
      ['const beamPower = () => 48 * beamMul(S.lv.beam) * (superOn() ? 2 : 1);',
       'const beamPower = () => 48 * beamMul(S.lv.beam) * (superOn() ? 2 : 1) * ' + BEAM_MUL + ';'],
      // aset relatif -> absolut + hook auto-harvest di scope game
      ['ART.loadAssets("assets/");',
       'ART.loadAssets("' + WORKER + '/assets/");' + hookCode()]
    ];
    for (var i = 0; i < reps.length; i++) {
      if (countOccurrences(html, reps[i][0]) !== 1) return null;
      html = html.split(reps[i][0]).join(reps[i][1]);
    }
    // Verifikasi simbol hook ada persis sekali (definisinya).
    if (countOccurrences(html, 'async function harvest(auto) {') !== 1) return null;
    if (countOccurrences(html, 'const storeFull = () => storeLeft() <= 0;') !== 1) return null;
    // Banner penanda patch aktif.
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">VÕ MỒM TAY ĐÔI PATCH v1.3 GEM x' + GEM_MUL +
      ' + BANK x' + BANK_TXT + ' + CARGO x' + CARGO + ' + FLY x' + FLY_MUL + ' + BEAM x' + BEAM_MUL +
      ' + AUTO-HARVEST ' + (AUTO_HARVEST ? 'ON' : 'OFF') + ' aktif (Tampermonkey) — game + save ASLI</div>';
    if (countOccurrences(html, '<body>') !== 1) return null;
    html = html.split('<body>').join('<body>\n' + banner);
    return html;
  }

  function giveUp(reason) {
    try { console.warn('[VMT PATCH v1.3] giveUp:', reason || 'unknown'); } catch (e) {}
    try { sessionStorage.setItem('vmt_patch_nopatch_v13', '1'); } catch (e) {}
    location.reload();
  }

  // Mode 1: di dalam Telegram (iframe) — tombol buka tab baru saja.
  function injectButton() {
    if (document.getElementById('vmt-patch-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'vmt-patch-btn';
    btn.textContent = '⚡ Võ Mồm Tay Đôi GEM x' + GEM_MUL + ' + Fly/Beam x' + FLY_MUL + ' + Auto-Harvest — buka di tab baru';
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

  // Mode 2: tab biasa — ambil HTML satu file, patch anchor, buka blob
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
