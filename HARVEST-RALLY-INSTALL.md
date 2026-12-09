# Harvest Rally — Patch Tampermonkey (Speed x3.5 TEST + Auto-Harvest)

File patch: `harvest-rally-patch.user.js` (**v1.4** — pakai versi ini!)
Game yang didukung: **Harvest Rally v12-08 17:06** (`loankoko9988-pixel.github.io/harvest-rally/`)
Cara kerja: sama seperti patch OMF v1.5 — script mengambil HTML + `app.js` game,
mem-patch angka kecepatan, menempel hook auto-harvest, lalu membuka hasilnya
sebagai blob. **app.js hasil patch ditempel INLINE di dalam HTML blob**
(bukan blob URL terpisah). Origin tetap `github.io`, jadi save, login Telegram,
dan koneksi server tetap asli.

> **BARU di v1.4 — DUA perubahan:**
>
> 1. **Bypass iklan upgrade (v1.3) DICABUT.** v1.3 lolos mock test (20/20),
>    tapi GAGAL di produksi 9 Des 2026: tap tombol upgrade → toast
>    "Confirming the ad..." lalu counter tetap 0/3 — server produksi MENOLAK
>    upAd tanpa iklan asli (kemungkinan server verifikasi tayangan iklan via
>    callback AdsGram server-to-server, tidak terlihat di kode client). Selama
>    v1.3 aktif, tombol upgrade TIDAK PERNAH menampilkan iklan → upgrade
>    mentok Lv 1. v1.4 mengembalikan `en()` ke aslinya: **iklan upgrade jalan
>    normal lagi** (nonton 3 iklan per level iklan). Jangan pasang bypass upAd
>    lagi tanpa bukti baru dari server.
> 2. **Speed naik 3 → 3.5x (TEST).** 3x = lap ~20 dtk (aman, terverifikasi).
>    4x = lap ~11 dtk dan DITOLAK game (`too_fast`, lap tidak kehitung).
>    3.5x = lap ~15-17 dtk per hitungan — masih di atas batas 12 dtk tapi
>    margin tipis. **Cara tahu 3.5x ke-reject:** muncul toast "too fast" /
>    lap selesai tapi grain TIDAK nambah / lap tidak kehitung. Kalau itu
>    terjadi, kabari Alya — fallback: turunkan `SPEED_MUL` ke 3 (atau pakai
>    script v1.2 yang masih terpasang).
>
> **Cara update dari v1.3 ke v1.4:** Tampermonkey Dashboard → script Harvest
> Rally → **Check for updates**, atau hapus dan pasang ulang dari link raw
> yang sama. Lalu **TUTUP tab game yang lama dan buka game dari link ASLI di
> tab BARU** — jangan reload tab lama, jangan duplicate tab (sessionStorage
> `hr_patch_nopatch` dari percobaan gagal sebelumnya bisa bikin patch tidak
> jalan di tab itu). Banner baru harus tertulis `x3.5 TEST` (tanpa NO-AD).
> Setelah itu: tap tombol upgrade → iklan muncul normal → counter naik 0/3
> → 1/3 → 2/3 → Lv 2. Lalu balapan 1-2 lap dan cek waktu lap + grain.

> **PENTING — kalau kamu masih pakai v1.0, UPDATE DULU (lihat bawah).**
> v1.0 rusak: game tidak bisa kebuka, cuma layar biru kosong + HUD 0.
> Penyebabnya ketemu dan sudah diperbaiki di v1.2 (diuji di browser sebelum
> di-push): blob URL app.js dicabut Chrome begitu halaman asli di-unload,
> jadi module game 404 dan game tidak pernah boot. v1.1 (document.write)
> juga gagal diuji: `window.stop()` mematikan parser sehingga tulisannya
> menghasilkan halaman kosong. v1.2 menempel JS inline — sudah diverifikasi
> jalan: game boot, banner muncul, tidak ada error.

## Yang dilakukan patch

- **Kecepatan mobil x3.5** (TEST di v1.4): `maxSpeed` dan `accel` mobil pemain
  dikali 3.5. Lap ~60 detik jadi ~15-17 detik. Mobil AI (lawan) TIDAK ikut
  dipercepat — biar tetap bisa di-overtake.
- **Auto-harvest**: tiap 60 detik dicek — kalau telur di storage ≥ 1 DAN kuota
  telur ≥ 0,01, patch memanggil fungsi panen ASLI game (`Zu()`), persis seperti
  menekan tombol panen. Maksimal 1x panen per 3 menit. Kalau storage kosong atau
  kuota habis, tidak terjadi apa-apa.
- **Iklan upgrade NORMAL (v1.4)**: upgrade level iklan (Lv 1→2, 3→4, dst)
  naik dengan nonton 3 iklan seperti biasa — patch TIDAK lagi melewati iklan
  apa pun. Level genap (Lv 2→3, dst) tetap pakai grain seperti biasa.

## Yang TIDAK dilakukan patch

- Tidak nonton iklan otomatis (kuota telur tetap cuma nambah dari iklan asli).
  Sejak v1.4, patch tidak melewati iklan apa pun — semua iklan (upgrade,
  kuota, spin, daily) muncul dan harus ditonton seperti biasa.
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
     melayang **"⚡ Harvest Rally x3.5 TEST + Auto-Harvest — buka di tab baru"**
     — tap itu. Patch hanya jalan di tab biasa, bukan di iframe.
4. Kalau berhasil, muncul **banner hijau di atas layar**:
   `HARVEST RALLY PATCH x3.5 TEST + AUTO-HARVEST ON aktif (Tampermonkey) — game + save ASLI`
   dan speedometer menunjukkan ~340 km/h (dari normal ~100 km/h).

## Cara ubah multiplier

Edit di baris atas script, lalu Save dan reload tab game:

```js
var SPEED_MUL = 3.5;   // ganti angka ini
```

- **3.5 (v1.4, TEST)**: lap ~15-17 detik. Kalau ada lap ke-reject, turunkan ke 3.
- **3 (aman, terverifikasi)**: lap ~20 detik, di atas batas minimum game 12 detik.
- **JANGAN 4 atau lebih**: lap bisa di bawah 12 detik dan game/server menolak
  lap itu (`"too_fast"`) — lap tidak dihitung, grain tidak masuk.
- 1 = kecepatan normal (patch praktis mati, auto-harvest tetap jalan).

## Cara matikan auto-harvest saja

```js
var AUTO_HARVEST = false;   // kecepatan tetap x3.5, panen manual seperti biasa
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
  (versi bukan v12-08 lagi) sehingga pola patch tidak cocok — ATAU tab itu
  pernah gagal patch sehingga flag `hr_patch_nopatch` nempel di sessionStorage
  tab itu. Script sengaja memuat ulang game ASLI tanpa patch (aman, bukan
  error). Solusi: **tutup tab itu sampai habis, buka tab BARU dari link asli**
  (jangan duplicate tab / restore tab — sessionStorage ikut kebawa). Kalau di
  tab baru tetap tidak muncul, kabari Alya untuk update patch ke versi baru.
- **Toast "Invalid Telegram session" / "Session expired"**: sesi Telegram
  sudah habis (~24 jam). Minta link game baru dari bot Telegram, seperti OMF.
- **Lap ditolak / tidak ada grain masuk (v1.4, 3.5x)**: multiplier terlalu
  tinggi — turunkan `SPEED_MUL` ke 3. Tanda lap ke-reject: toast "too fast" /
  lap selesai tapi grain tidak nambah.
- **Tap tombol upgrade 3x tapi level tidak naik**: kamu masih pakai **v1.3**
  (bypass yang gagal di server). Update ke v1.4 (atau nyalakan v1.2), buka tab
  baru, lalu tap lagi — iklan akan muncul normal dan counter naik 0/3 → 1/3
  → 2/3 → Lv 2.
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
- Level upgrade TIDAK bisa dimaksimalkan dari client: level tersimpan di
  server, cap Lv 10 per upgrade, naik +1 per aksi (grain / 3 iklan / jatah
  gratis harian yang diset 0/hari) — tidak ada perintah "set level".
