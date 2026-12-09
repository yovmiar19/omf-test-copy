# Harvest Rally — Patch Tampermonkey (Speed x3 + Auto-Harvest + No-Ad Upgrades)

File patch: `harvest-rally-patch.user.js` (**v1.3** — pakai versi ini!)
Game yang didukung: **Harvest Rally v12-08 17:06** (`loankoko9988-pixel.github.io/harvest-rally/`)
Cara kerja: sama seperti patch OMF v1.5 — script mengambil HTML + `app.js` game,
mem-patch angka kecepatan, menempel hook auto-harvest, lalu membuka hasilnya
sebagai blob. **app.js hasil patch ditempel INLINE di dalam HTML blob**
(bukan blob URL terpisah). Origin tetap `github.io`, jadi save, login Telegram,
dan koneksi server tetap asli.

> **PENTING — kalau kamu masih pakai v1.0, UPDATE DULU (lihat bawah).**
> v1.0 rusak: game tidak bisa kebuka, cuma layar biru kosong + HUD 0.
> Penyebabnya ketemu dan sudah diperbaiki di v1.2 (diuji di browser sebelum
> di-push): blob URL app.js dicabut Chrome begitu halaman asli di-unload,
> jadi module game 404 dan game tidak pernah boot. v1.1 (document.write)
> juga gagal diuji: `window.stop()` mematikan parser sehingga tulisannya
> menghasilkan halaman kosong. v1.2 menempel JS inline — sudah diverifikasi
> jalan: game boot, banner muncul, tidak ada error.
>
> **BARU di v1.3 — upgrade level iklan TANPA nonton iklan:** level upgrade
> ganjil (Lv 1→2, 3→4, dst — yang tombolnya "WATCH AD 0/3") sekarang naik
> level kalau tombolnya ditekan 3x, TANPA iklan yang muncul. Cara kerja
> (dicek dari kode game): tombol itu pertama menampilkan iklan AdsGram, baru
> mengirim "upAd" ke server; server cuma menghitung +1 tiap laporan dan naik
> level tiap 3x — server TIDAK mengecek ke AdsGram. Patch melewati tampilan
> iklannya saja, laporannya tetap dikirim normal. Sudah diuji di browser
> tiruan (20/20 cek lolos): 3x tap → Lv 1→2, 0 iklan dimuat, dan iklan
> kuota tetap jalan normal. Risiko: kode server (Worker) tidak publik, jadi
> ada kemungkinan kecil server mengecek lebih — kalau upgrade ditolak,
> tidak ada yang hilang (Lv iklan tidak pakai grain). Kalau dev mengaudit,
> akun bisa kena flag — kecil, tapi ada.
>
> **Cara update dari v1.2 ke v1.3:** sama seperti update biasa — Tampermonkey
> Dashboard → script Harvest Rally → **Check for updates**, atau hapus dan
> pasang ulang dari link raw yang sama. Lalu buka game dari link ASLI dan
> tap tiap tombol upgrade 3x — harap Lv 2 tanpa iklan. Lv 3 pakai grain
> lagi, Lv 4 iklan lagi (bypass berlaku untuk semua level ganjil/iklan).

## Yang dilakukan patch

- **Kecepatan mobil x3** (default): `maxSpeed` dan `accel` mobil pemain dikali 3.
  Lap ~60 detik jadi ~20 detik. Mobil AI (lawan) TIDAK ikut dipercepat — biar
  tetap bisa di-overtake.
- **Auto-harvest**: tiap 60 detik dicek — kalau telur di storage ≥ 1 DAN kuota
  telur ≥ 0,01, patch memanggil fungsi panen ASLI game (`Zu()`), persis seperti
  menekan tombol panen. Maksimal 1x panen per 3 menit. Kalau storage kosong atau
  kuota habis, tidak terjadi apa-apa.
- **No-Ad Upgrades (v1.3)**: upgrade level iklan (Lv 1→2, 3→4, dst) naik
  TANPA nonton iklan — tap tombol "WATCH AD (x/3)" 3x seperti biasa, tapi
  tidak ada iklan yang muncul. Level genap (Lv 2→3, dst) tetap pakai grain
  seperti biasa. Iklan kuota/spin/daily TIDAK dilewati — tetap muncul normal.

## Yang TIDAK dilakukan patch

- Tidak nonton iklan otomatis (kuota telur tetap cuma nambah dari iklan asli).
  Yang dilewati v1.3 HANYA tampilan iklan untuk upgrade level iklan (upAd);
  iklan kuota/spin/daily tetap muncul dan tetap harus ditonton seperti biasa.
- Tidak withdraw, tidak beli upgrade/kendaraan, tidak spin, tidak klaim daily.
- Tidak mengubah angka panen — jumlah telur hasil panen tetap dihitung server.
- Tidak menyentuh `MIN_LAP_MS` (batas lap minimum 12 detik).

## Cara update dari v1.0 ke v1.2 (WAJIB kalau sudah pasang v1.0)

1. **Tutup tab blob yang mati** — tab yang address bar-nya `blob:https://...`
   itu sudah tidak bisa dipakai lagi (reload di tab itu tidak akan pernah
   jalan). Tutup saja tabnya.
2. Buka Tampermonkey Dashboard → klik script **Harvest Rally** → tab
   **Settings** → **Check for updates**, atau cara paling pasti: hapus script
   lama, lalu pasang ulang dari link raw yang sama seperti di bawah.
3. Buka game dari **link ASLI** (link Telegram/bot seperti biasa, atau URL
   `loankoko9988-pixel.github.io/harvest-rally/` + sesi kamu) — JANGAN buka
   dari tab blob lama. Kalau banner hijau muncul DAN trek + mobil kelihatan,
   berarti v1.2 jalan.

## Cara pasang (PC Chrome Yovmi — baru pertama kali)

1. Pasang ekstensi **Tampermonkey** dari Chrome Web Store (kalau belum ada —
   OMF dulu sudah pakai ini, jadi kemungkinan sudah terpasang).
2. Buka link raw ini (Tampermonkey akan menawarkan Install):
   `https://raw.githubusercontent.com/yovmiar19/omf-test-copy/main/harvest-rally-patch.user.js`
   — atau: Tampermonkey Dashboard → klik **+** (New userscript), hapus isi
   template, paste seluruh isi `harvest-rally-patch.user.js`, lalu
   **File → Save** (atau Ctrl+S).
3. Buka tab game Harvest Rally (link Telegram yang biasa dipakai).
   - Kalau game dibuka di dalam Telegram (iframe), akan muncul tombol hijau
     melayang **"⚡ Harvest Rally x3 + Auto-Harvest — buka di tab baru"** — tap
     itu. Patch hanya jalan di tab biasa, bukan di iframe.
4. Kalau berhasil, muncul **banner hijau di atas layar**:
   `HARVEST RALLY PATCH x3 + AUTO-HARVEST ON + NO-AD UPGRADES aktif (Tampermonkey) — game + save ASLI`
   dan speedometer menunjukkan ~290 km/h (dari normal ~100 km/h).

## Cara ubah multiplier

Edit di baris atas script, lalu Save dan reload tab game:

```js
var SPEED_MUL = 3;   // ganti angka ini
```

- **3 (default, aman)**: lap ~20 detik, di atas batas minimum game 12 detik.
- **JANGAN 4 atau lebih**: lap bisa di bawah 12 detik dan game/server menolak
  lap itu (`"too_fast"`) — lap tidak dihitung, grain tidak masuk.
- 1 = kecepatan normal (patch praktis mati, auto-harvest tetap jalan).

## Cara matikan auto-harvest saja

```js
var AUTO_HARVEST = false;   // kecepatan tetap x3, panen manual seperti biasa
```

Save, reload tab game. Banner akan berubah jadi `AUTO-HARVEST OFF`.

## Cara matikan patch sepenuhnya

Tampermonkey Dashboard → matikan toggle di script ini (atau hapus scriptnya),
lalu reload tab game. Game kembali 100% normal.

## Cara tahu auto-harvest bekerja

- Banner hijau tetap tampil.
- Saat storage ada telur dan kuota tersedia, toast `+X TRỨNG VÀNG!` muncul
  sendiri + animasi celebrate, tanpa kamu tekan apa-apa (maksimal 1x per
  3 menit, cek tiap 60 detik).
- Cek kuota di bar atas: kalau kuota 0, panen tidak jalan — tonton iklan dulu
  untuk nambah kuota (+4,7 per iklan), seperti biasa.

## Kalau tidak jalan / troubleshooting

- **Game tidak bisa kebuka / layar biru kosong + HUD 0 (angka semua nol)**:
  kamu masih pakai **v1.0** — itu bug yang sudah diperbaiki di v1.2. Update
  script dulu (lihat "Cara update" di atas), tutup tab blob-nya, buka game
  dari link asli. JANGAN reload tab blob — tab blob yang sudah mati tidak
  bisa dihidupkan lagi dengan reload.
- **Banner tidak muncul, game jalan normal**: kemungkinan game sudah update
  (versi bukan v12-08 lagi) sehingga pola patch tidak cocok. Script sengaja
  memuat ulang game ASLI tanpa patch (aman, bukan error). Kabari Alya untuk
  update patch ke versi baru.
- **Toast "Invalid Telegram session" / "Session expired"**: sesi Telegram
  sudah habis (~24 jam). Minta link game baru dari bot Telegram, seperti OMF.
- **Lap ditolak / tidak ada grain masuk**: multiplier terlalu tinggi (turunkan
  ke 3 atau 2).
- **Tap tombol upgrade 3x tapi level tidak naik (v1.3)**: server menolak
  laporan upAd tanpa iklan (server mengecek lebih dari yang terlihat di kode).
  Tidak ada yang hilang — level iklan tidak pakai grain. Kabari Alya; untuk
  sementara naikkan level itu dengan nonton iklan seperti biasa (matikan dulu
  patchnya, atau tap tombolnya setelah patch dimatikan).
- **Tombol hijau di Telegram tidak muncul**: pastikan Tampermonkey aktif dan
  script ini Enabled; reload halaman.

## Catatan keamanan

- Script ini TIDAK berisi URL sesi, initData, hash, atau signature apa pun —
  ia berjalan di halaman game itu sendiri dan memakai sesi halaman itu.
- Tidak ada koneksi jaringan ke pihak ketiga — cuma fetch HTML + `app.js`
  dari domain game itu sendiri.
- Withdraw tetap manual (admin approve, min 1.000 telur, fee 5% + 50 telur).
- Patch tidak bisa memalsukan jumlah telur: server yang menghitung hasil
  panen dari storage + kuota yang tercatat di server.
