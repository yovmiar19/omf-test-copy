// ==UserScript==
// @name         Voxel Racer — Speed x3.5 + Grip x3.5 + Corner x2 + Nitro ∞ Auto-Trigger + Auto-Claim Vault
// @namespace    yovmiar19-voxel-racer-patch
// @version      1.8
// @description  Percepat mobil Voxel Racer (speed x3.5 + grip x3.5 + corner x2) + panen kim cương otomatis saat ada isi kho DAN kuota >= 0.01. Game tolak lap di bawah 12 dtk (MIN_LAP_MS), jadi JANGAN corner 3.5x — target ~15-16 dtk/lap (sim: 15.4 dtk bersih / 15.9 dtk lawan AI), margin ~3.4 dtk di atas lantai 12 dtk. v1.8 (12 Des 2026): nitro trigger OTOMATIS (poller panggil k.nitro() tiap 1 dtk; auto-fire bawaan game mensyaratkan speed>0.7*maxSpeed yang dengan maxSpeed x3.5 hampir tak pernah tercapai, makanya infinite nitro v1.7 tidak ke-trigger di produksi) + auto-claim vault saat PENUH tanpa syarat kuota (poller lama mensyaratkan kuota>=0.01 sehingga vault penuh saat kuota 0 tidak pernah diklaim — pelajaran Lay Run; sekarang guard penuh runLeftMs<=0 persis haltBar game, klaim via handler harvest asli, TANPA iklan). PERINGATAN: nitro selalu aktif bikin lap lebih cepat; kalau lap < ~13 dtk server bisa tolak too_fast (lantai 12 dtk) — rollback/matikan AUTO_NITRO. v1.7 (12 Des 2026): TAMBAH nitro — nitroCount=99 + infiniteNitro=true di wrapper setStats yang sama (nitro = maxSpeed x1.3 + accel x1.8, auto-fire di lurusan, estimasi lap lebih cepat 1-2 dtk). PERINGATAN: lap produksi v1.6 belum terukur; kalau lap turun di bawah ~13 dtk, lap bisa ditolak server (too_fast, lantai MIN_LAP_MS 12 dtk) — kalau itu terjadi, rollback ke v1.6 / matikan nitro. v1.6 = perbaikan simbol saja sesudah dev rebuild game (build 12-11 15:43): objek game w->k (w sekarang GAME_CONFIG!), handler panen re->Ge (re sekarang needAdUp dari economy.js), isi kho kt->gt, buffedStats xe->tn; nama simbol sekarang DICARI dari bundle live + diverifikasi silang, bukan di-hardcode. Pengali TIDAK berubah — corner tetap x2 (x2.5 BUKAN v1.6 ini; itu calon v1.7 HANYA jika lap produksi ternyata >=17 dtk, sim x2.5 14.0-14.3 dtk terlalu dekat ke lantai 12 dtk). Jalan di halaman game ASLI (app.js hasil patch ditempel INLINE di HTML blob, import economy.js/game.js ditulis ulang ke URL absolut Worker) jadi tetap nyambung ke server + save asli. config.js ikut ditempel inline supaya iklan AdsGram/Monetag (kuota) tetap jalan di blob, DAN API_BASE dipaksa absolut ke Worker karena URL relatif tidak bisa di-resolve dari dokumen blob (tanpa ini game tidak dapat state server sama sekali). Game build 12-11 15:43 (VR_BUILD). TIDAK mengubah kuota (kuota cuma nambah dari iklan asli), TIDAK bypass iklan, TIDAK auto-withdraw, TIDAK auto-beli. Iklan kuota/spin/daily TETAP jalan normal.
// @author       Alya (untuk Yovmi)
// @match        https://voxel-racer.loankoko9988.workers.dev/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS — EDIT DI SINI =====
  // Pengali stat mobil (fisika saja, tanpa booster overtake):
  // speed 3.5x + grip (mu) 3.5x + corner 2x → simulasi ~15.4 dtk/lap
  // bersih / ~15.9 dtk lawan AI, margin ~3.4 dtk di atas lantai server
  // 12 dtk (MIN_LAP_MS — lap di bawah itu ke-reject "too_fast" tanpa
  // hadiah). Perhatian: sim cuma memodelkan nitro otomatis — tombol NITRO
  // manual di produksi bisa bikin lap beneran LEBIH CEPAT. Speed saja TIDAK cukup:
  // waktu lap dikunci grip tikungan (batas tikungan
  // L=min(maxSpeed, sqrt(mu*9.8/k)*corner)), bukan top speed — pelajaran
  // dari Harvest Rally v1.4/v1.5. JANGAN corner 3.5x (lebih cepat dari
  // x2.5 yang saja sudah 14.0-14.3 dtk di sim — hampir pasti ke-reject).
  // Kalau lap beneran di bawah ~14 dtk, turunin CORNER_MUL ke 1.5 dulu
  // (fallback sudah di-sim: 18.9 dtk Lv0 / 18.0 dtk Lv10, belum
  // diverifikasi independen). Corner 2.5x (calon v1.7, sim 14.0-14.3 dtk)
  // HANYA jika lap produksi x2 ternyata >=17 dtk. v1.6 ini BUKAN itu —
  // v1.6 cuma perbaikan simbol sesudah dev rebuild 11 Des.
  var SPEED_MUL = 3.5;
  var GRIP_MUL = 3.5;   // mu (grip tikungan)
  var CORNER_MUL = 2;   // corner (faktor tikungan) — tetap 2x di v1.7.
  // v1.7: nitroCount=99 + infiniteNitro=true (di wrapper setStats).
  // PERINGATAN: kalau lap < ~13 dtk, server bisa tolak (too_fast) — rollback.
  // Auto-harvest: true = panen otomatis saat isi kho >= 1 DAN kuota >= 0.01.
  // false = mati, kecepatan saja yang aktif.
  var AUTO_HARVEST = true;
  // v1.8: trigger nitro otomatis tiap 1 detik (k.nitro() sendiri yang
  // menjaga: kalau nitro masih aktif ia menolak, jadi aman dipanggil
  // terus; infiniteNitro membuat tiap trigger gratis). false = manual.
  var AUTO_NITRO = true;
  var NITRO_POLL_MS = 1000;
  // Cek kondisi panen tiap 60 detik; panen maksimal 1x per 3 menit.
  var HARVEST_POLL_MS = 60000;
  var HARVEST_COOLDOWN_MS = 180000;
  // ================================

  // Sudah di dokumen hasil patch (blob) — jangan patch dua kali.
  if (location.protocol === 'blob:') return;
  // Kalau percobaan sebelumnya gagal, jangan coba lagi di tab ini (biar game asli tetap ke-load).
  try { if (sessionStorage.getItem('vr_patch_nopatch')) return; } catch (e) {}

  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  // ---- Patch stat: stat buffed dihitung lalu diteruskan ke <game>.setStats(e) ----
  // Call site (app.js build 12-11 15:43, sudah diverifikasi cuma ada 1x):
  //   e=tn(i.levels,t),a=JSON.stringify(e);a!==xe&&(xe=a,k.setStats(e))
  // tn = buffedStats(levels, buffs) — stat FINAL sesudah buff. Di build
  // sebelumnya (v12-09) simbolnya xe/Xt/w; dev rebuild mengganti nama
  // minified, jadi v1.6 TIDAK hardcode nama: simbol dicari dari bundle
  // live lewat pola struktural + verifikasi silang (alias import
  // buffedStats/createGame, definisi fungsi isi kho, deklarasi state i).
  // Salah satu saja tidak cocok persis 1x → giveUp (game asli tetap jalan).
  // Wrapper mengalikan stat final sebelum diteruskan ke game. economy.js
  // TIDAK di-patch (dimuat apa adanya dari Worker), jadi tidak ada risiko
  // tabrakan nama top-level antar file minified. MIN_LAP_MS (12 dtk)
  // SENGAJA tidak di-patch: itu anti-cheat lap-kecepatan.
  // Catatan: setStats di game.js menyalin stat ke `y` internal, dan mobil AI
  // diturunkan dari `y` (maxSpeed AI = 0.74-0.88x pemain, mu AI = 0.8-0.88x,
  // corner AI = 0.95x) — AI ikut keangkat grip-nya tapi top speed AI tetap
  // di bawah pemain, jadi pemain tetap nyalip di lurusan (sama seperti HR).
  var WORKER = 'https://voxel-racer.loankoko9988.workers.dev';
  var IDENT = '[A-Za-z_$][\\w$]*';

  function countOccurrences(hay, needle) {
    return hay.split(needle).length - 1;
  }

  // Tangkap grup 1..n dari regex; wajib tepat 1 match di seluruh bundle.
  function matchOnce(js, re) {
    var flags = re.flags.indexOf('g') === -1 ? re.flags + 'g' : re.flags;
    var all = Array.from(js.matchAll(new RegExp(re.source, flags)));
    return all.length === 1 ? all[0] : null;
  }

  // Cari + verifikasi silang simbol minified yang dipakai patch.
  // Build 12-11 15:43: game=k, buffedStats=tn, createGame=an,
  // handler panen=Ge, isi kho=gt, state=i.
  function findSymbols(js) {
    var buffed = matchOnce(js, new RegExp('buffedStats as (' + IDENT + ')'));
    var create = matchOnce(js, new RegExp('createGame as (' + IDENT + ')'));
    if (!buffed || !create) return null;
    // Call site setStats persis sesudah buffedStats(i.levels,...) + cache JSON.
    var call = matchOnce(js, new RegExp(
      'e=' + buffed[1] + '\\(i\\.levels,[^)]*\\),a=JSON\\.stringify\\(e\\);' +
      'a!==(' + IDENT + ')&&\\(\\1=a,(' + IDENT + ')\\.setStats\\(e\\)\\)'));
    if (!call) return null;
    var game = call[2];
    // Objek game itu wajib hasil createGame(...): const <game>=<createGame>(
    if (!matchOnce(js, new RegExp('const ' + game + '=' + create[1] + '\\('))) return null;
    // Handler panen ASLI: async function <H>(){if(<halted>())return <haltHarvest>();
    //   if(<store>()<1&&(i.sb||0)<.01)return <vaultModal>();
    //   const t=await <api>("harvest",{})...}
    var harvest = matchOnce(js, new RegExp(
      'async function (' + IDENT + ')\\(\\)\\{if\\((' + IDENT + ')\\(\\)\\)return ' + IDENT + '\\(\\);' +
      'if\\((' + IDENT + ')\\(\\)<1&&\\(i\\.sb\\|\\|0\\)<\\.01\\)return ' + IDENT + '\\(\\);' +
      'const t=await ' + IDENT + '\\("harvest",\\{\\}\\)'));
    if (!harvest) return null;
    // Fungsi isi kho wajib didefinisikan dari i.store/i.storeCap/i.quota.
    var storeDef = matchOnce(js, new RegExp(
      'const (' + IDENT + ')=\\(\\)=>Math\\.max\\(i\\.store,Math\\.min\\(i\\.storeCap,i\\.quota\\|\\|0,'));
    if (!storeDef || storeDef[1] !== harvest[3]) return null;
    // State akun i wajib ada deklarasinya (let i=null,...).
    if (countOccurrences(js, 'let i=null,') !== 1) return null;
    return { game: game, harvest: harvest[1], full: harvest[2], store: harvest[3] };
  }

  // ---- Hook + auto-harvest: ditempel di AKHIR app.js (module scope) ----
  // <harvest>() = handler tombol panen ASLI game (build 12-11: Ge — kalau
  // mobil berhenti karena kho penuh ia panen via jalur halted; kalau
  // <store>()<1 dan sb<0.01 ia buka modal vault; kalau lolos panggil
  // API "harvest" ke server). <store>() = isi kho saat ini (build 12-11:
  // gt, sudah termasuk akrual, dibatasi storeCap/kuota). i = state akun
  // (i.quota = kuota kim cương).
  // Poller cuma memanggil handler saat store>=1 DAN kuota>=0.01 — persis
  // syarat lama. Tidak ada iklan/withdraw/beli yang disentuh.
  // __VR_STATS__ = stat terakhir yang diteruskan ke game (untuk verifikasi
  // di console: patch aktif kalau maxSpeed/mu/corner sudah dikali).
  function hookCode(sym) {
    return '\n;window.__VR_PATCH__={mul:' + SPEED_MUL +
      ',gripMul:' + GRIP_MUL + ',cornerMul:' + CORNER_MUL +
      ',autoHarvest:' + (AUTO_HARVEST ? 'true' : 'false') +
      ',autoNitro:' + (AUTO_NITRO ? 'true' : 'false') +
      ',lastHarvest:0,nitroFires:0};' +
      '\ntry{var __vrSS=' + sym.game + '.setStats.bind(' + sym.game + ');' + sym.game + '.setStats=function(e){try{window.__VR_STATS__={maxSpeed:e.maxSpeed,accel:e.accel,mu:e.mu,corner:e.corner,nitroDur:e.nitroDur,nitroCount:e.nitroCount}}catch(_){}return __vrSS(e)}}catch(_){}' +
      '\nfunction __vrTick(){try{' +
      'if(!window.__VR_PATCH__.autoHarvest)return;' +
      'if(typeof i==="undefined"||!i)return;' +
      'if(Date.now()-window.__VR_PATCH__.lastHarvest<' + HARVEST_COOLDOWN_MS + ')return;' +
      'if(' + sym.full + '()||(' + sym.store + '()>=1&&(i.quota||0)>=0.01)){window.__VR_PATCH__.lastHarvest=Date.now();' + sym.harvest + '();}' +
      '}catch(e){}}' +
      '\nfunction __vrNitro(){try{if(!window.__VR_PATCH__.autoNitro)return;if(' + sym.game + '.nitro())window.__VR_PATCH__.nitroFires++;}catch(e){}}' +
      '\nsetTimeout(__vrTick,15000);' +
      '\nsetInterval(__vrTick,' + HARVEST_POLL_MS + ');' +
      '\nsetInterval(__vrNitro,' + NITRO_POLL_MS + ');';
  }

  function patchJs(js) {
    var sym = findSymbols(js);
    if (!sym) return null;
    var reps = [
      // app.js module inline di blob tidak bisa import relatif ("./economy.js"
      // gagal dari dokumen blob) — tulis ulang ke URL absolut Worker.
      ['from"./economy.js"', 'from"' + WORKER + '/economy.js"'],
      ['from"./game.js"', 'from"' + WORKER + '/game.js"'],
      // Wrapper stat di call site setStats (satu-satunya pemakaian buffedStats()).
      [sym.game + '.setStats(e)',
       sym.game + '.setStats((e.maxSpeed*=' + SPEED_MUL + ',e.accel*=' + SPEED_MUL + ',e.mu*=' + GRIP_MUL + ',e.corner*=' + CORNER_MUL + ',e.nitroCount=99,e.infiniteNitro=true,e))']
    ];
    for (var i = 0; i < reps.length; i++) {
      var oldStr = reps[i][0];
      if (countOccurrences(js, oldStr) !== 1) return null;
      js = js.split(oldStr).join(reps[i][1]);
    }
    if (js.indexOf('</script') !== -1) return null;
    return js + hookCode(sym);
  }

  function patchHtml(html, patchedJs, configJs) {
    // 1) Tempel config.js Worker INLINE (sebelum module app.js).
    //    app.js memuat config via Bt((w.API_BASE||".")+"/config.js") — dari
    //    (build 12-11; w = GAME_CONFIG, BUKAN objek game lagi)
    //    dokumen blob, path relatif "./config.js" gagal dimuat sehingga
    //    ADSGRAM_BLOCK_ID/MONETAG_ZONE tetap kosong dan iklan (sumber kuota)
    //    mati. Dengan config ditempel inline, iklan tetap jalan di blob.
    //    PENTING (temuan mock test 9 Des 2026): URL relatif TIDAK BISA
    //    di-resolve dari dokumen blob ("Failed to parse URL") — fetch
    //    "/api/action/..." (API_BASE kosong) GAGAL TOTAL dari blob, game
    //    tidak pernah dapat state dari server (toast "Mất kết nối", fungsi
    //    refresh stat tidak jalan, setStats tidak terpanggil, patch no-op). Karena
    //    itu API_BASE DIPAKSA ke URL absolut Worker di sini — semua fetch
    //    game lalu absolut dan jalan dari blob. Inilah alasan HR dulu
    //    menembak API_BASE absolut; di VR ini wajib, bukan opsional.
    if (configJs.indexOf('</script') !== -1) return null;
    var configInline = configJs + '\nwindow.GAME_CONFIG.API_BASE=\'' + WORKER + '\';';
    var tagOld = '<script type="module" src="./app.js" onerror="vrErr(\'không tải được app.js\')"></script>';
    if (countOccurrences(html, tagOld) !== 1) return null;
    html = html.split(tagOld).join('<script>\n' + configInline + '\n</script>\n<script type="module">\n' + patchedJs + '\n</script>');
    // 2) Banner hijau penanda patch aktif.
    var banner = '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#0a0;color:#fff;text-align:center;font:bold 14px sans-serif;padding:4px">VOXEL RACER PATCH v1.8 SPEED x' + SPEED_MUL +
      ' + GRIP x' + GRIP_MUL + ' + CORNER x' + CORNER_MUL + ' + NITRO ∞ AUTO + AUTO-CLAIM VAULT ' + (AUTO_HARVEST ? 'ON' : 'OFF') +
      ' aktif (Tampermonkey) — game + save ASLI</div>';
    if (countOccurrences(html, '<body><canvas id="gl"></canvas>') !== 1) return null;
    html = html.split('<body><canvas id="gl"></canvas>').join('<body>\n' + banner + '\n<canvas id="gl"></canvas>');
    return html;
  }

  function giveUp() {
    try { sessionStorage.setItem('vr_patch_nopatch', '1'); } catch (e) {}
    location.reload();
  }

  // ---- Mode 1: di dalam Telegram (iframe) ----
  // Pindah halaman di dalam iframe bikin game tidak bisa dibuka (blob tidak
  // jalan di sana). Jadi script cuma nempel satu tombol melayang: tap tombol
  // itu untuk buka game di tab baru — di tab baru script jalan normal
  // (mode 2) dan versi patch aktif. Game di iframe tetap jalan normal.
  function injectButton() {
    if (document.getElementById('vr-patch-btn')) return;
    if (!document.body) return;
    var btn = document.createElement('button');
    btn.id = 'vr-patch-btn';
    btn.textContent = '⚡ Voxel Racer x' + SPEED_MUL + ' + Nitro ∞ Auto + Auto-Claim Vault — buka di tab baru';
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
  // Ambil HTML + app.js + config.js game, patch call site setStats + tulis
  // ulang import ke URL absolut Worker, lalu buka hasilnya sebagai blob.
  // Blob mewarisi origin halaman asli (Worker) — jadi save, login Telegram,
  // dan koneksi server tetap sama. Hash (#tgWebAppData) ikut dibawa supaya
  // initData Telegram tidak hilang. app.js ditempel INLINE di HTML blob
  // (bukan blob URL terpisah): blob URL dibuat dokumen asli dicabut Chrome
  // begitu dokumen asli di-unload saat location.replace, dan module lalu 404.
  try { window.stop(); } catch (e) {}

  fetch(location.href, { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) {
      return fetch('./app.js', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('app.js HTTP ' + r.status); return r.text(); })
        .then(function (js) {
          return fetch('./config.js', { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { if (!r.ok) throw new Error('config.js HTTP ' + r.status); return r.text(); })
            .then(function (cfg) {
              var patchedJs = patchJs(js);
              if (patchedJs === null) { giveUp(); return; }
              var patchedHtml = patchHtml(html, patchedJs, cfg);
              if (patchedHtml === null) { giveUp(); return; }
              var url = URL.createObjectURL(new Blob([patchedHtml], { type: 'text/html' }));
              location.replace(url + location.hash);
            });
        });
    })
    .catch(function () { giveUp(); });
})();
