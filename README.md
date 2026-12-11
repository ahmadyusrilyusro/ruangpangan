# Ruang Pangan – Bertumbuh dan Berdampak

Sistem pencatatan dan pemantauan operasional internal **Ruang Pangan** (food bank, Lampung): penerimaan surplus dari mitra industri → inspeksi → stok per batch → distribusi ke penerima manfaat → laporan & pengukuran dampak.

> Yayasan Harmoni Dampak Lestari Indonesia

## Menjalankan

Prasyarat: **Node.js ≥ 22.13** (memakai `node:sqlite` bawaan, tanpa kompilasi native).

```bash
npm install
npm start                 # http://localhost:3000
npm run seed:demo         # (opsional) isi data contoh lewat logika bisnis yang sama
npm test                  # tes integrasi aturan bisnis
```

Login awal: `admin` / `admin123` — **wajib diganti** saat masuk pertama. Untuk menentukan sandi awal sendiri: `ADMIN_PASSWORD=... npm start` pada database kosong.

Variabel lingkungan: `PORT` (3000), `DATA_DIR` (`./data`: database SQLite + folder `uploads/`), `JWT_SECRET` (otomatis dibuat di `data/.jwt_secret` bila kosong), `ADMIN_PASSWORD`, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_REDIRECT_URI` (opsional).
Data tersimpan di `DATA_DIR`, sehingga bertahan setelah refresh/logout/restart. **Cadangkan folder ini secara berkala.** Jalankan di belakang HTTPS (reverse proxy) pada produksi; cookie otomatis `Secure` bila koneksi HTTPS.

## Login dengan Google (opsional)

Aktif otomatis bila `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` diisi; tombol "Masuk dengan Google" muncul di halaman login.

1. Google Cloud Console → APIs & Services → Credentials → *Create OAuth client ID* (tipe **Web application**).
2. *Authorized redirect URIs*: `https://<domain-anda>/api/auth/google/callback` (dan `http://localhost:3000/api/auth/google/callback` untuk lokal). Bila di belakang proxy dan URI tidak terdeteksi benar, set `GOOGLE_REDIRECT_URI` persis sama.
3. Isi kedua variabel lingkungan di atas (jangan di-commit).
4. Administrator mengisi **Email Google** pada Pengaturan → Pengguna. Hanya email terdaftar & aktif yang bisa masuk (tidak ada pendaftaran otomatis); peran mengikuti akun. Pengguna tanpa kata sandi menjadi akun khusus Google.

Keamanan: Authorization Code + PKCE (S256), `state` dan `nonce`, klaim `iss`/`aud`/`exp`/`email_verified` divalidasi, percobaan masuk (berhasil/ditolak) tercatat di audit log.

## Profil anggota

Menu pengguna (klik nama di kanan atas) berisi **Profil**, **Pengaturan** (khusus admin), dan **Keluar**; keduanya tidak lagi ada di sidebar. Halaman Profil berisi foto formal (dipakai sebagai avatar dan di kotak Struktur Organisasi) dan foto seremoni (untuk ucapan), identitas Ruang Pangan, pendidikan, alamat KTP/domisili (dropdown berantai provinsi → kota/kabupaten → kecamatan → kelurahan), media sosial, kontak darurat, dan minat. Foto dikompres di browser (maks. 1.000–1.400 px) lalu diunggah; berkas disimpan di folder `uploads/` (di Vercel masih sementara, sama seperti database).

Data wilayah di `server/data/wilayah.json` bersumber dari [cahyadsn/wilayah](https://github.com/cahyadsn/wilayah) (Kepmendagri No 300.2.2-2138 Tahun 2025, lisensi MIT; 38 provinsi, 514 kota/kabupaten, 7.285 kecamatan, 83.762 kelurahan/desa).

## Akun anggota

Pada database baru, sistem otomatis membuat akun untuk seluruh anggota **Struktur Yayasan** dan **Ruang Pangan Aksanara** (79 orang): username = nama lengkap maksimal 3 kata, huruf kecil tanpa spasi/tanda baca (mis. `alyaadiandrajati`), peran awal **Viewer**, kata sandi awal sama untuk semua dan **wajib diganti saat login pertama**. Admin mengubah peran/menonaktifkan akun di Pengaturan → Pengguna.

## Landing page publik & login

- `/` — **landing page** untuk non-anggota (branding): bar atas logo + pintasan (Selayang Pandang, Program, Menjadi Mitra, Publikasi dan Penelitian, Berdampak untuk Sesama) + tombol *Login*; isi: Dampak Ruang Pangan, Selayang Pandang, Program, Menjadi Mitra (termasuk Mitra Kolaborasi), Publikasi dan Penelitian, Berdampak untuk Sesama (Kitabisa + QRIS). Data dari endpoint publik `/api/public/landing` (hanya rekap capaian; mitra tampil hanya bila ditandai "Tampilkan di landing page" pada Direktori Mitra).
- `/login` — kotak login. Anggota yang sudah login langsung masuk ke aplikasi (`/#/home`).
- Logo mitra utama di `public/img/mitra/` (daftar urutan di `public/js/landing.js`, konstanta `MITRA`; deretan bergeser otomatis ke kiri, berhenti saat disorot kursor; tombol kiri mundur melihat logo yang sudah lewat, tombol kanan mempercepat). Gambar QRIS di `public/img/qris-ruang-pangan.png` dipotong dari slide; ganti dengan berkas QRIS asli bila ada.

Tipografi landing page memakai skala **rasio emas (φ = 1,618)**: 16 → 25,9 → 41,9 → 67,8 → 109,7 px (variabel `--fs-0 … --fs-4` di `public/css/landing.css`); komponen padat memakai setengah langkah (× 1,272). Di layar ≤ 800 px basis menjadi 14 px dan seluruh skala ikut mengecil.

## Modul (sidebar)

- **Homepage** (sambutan setelah login): sapaan "Selamat Datang, [Nama]!" dan kalender agenda (kartu Akses Cepat dan Dashboard sudah dihapus). Presensi (tab Aktivitas dan Kesekretariatan) ada di Homepage di bawah kalender.
- **Sidebar** disusun dalam grup (lihat "Struktur menu" di bawah): Papan IMPACTS, Berdampak (Project, Partnership), dan Bertumbuh (Event, Routine, Personalia).
- **Bertumbuh:** Struktur Organisasi (tab Yayasan Harmoni Dampak Lestari Indonesia · Ruang Pangan [filter kepengurusan; satu kotak per orang dengan foto, nama, jabatan President/Vice President/Team Leader/Team Member]; data awal dari bagan resmi) · Direktori Prosedur · Direktori Event (tab Event · Jadwal Kegiatan) · Direktori Alumni.
- **Profil dan Pengaturan:** Profil (akun, kata sandi) · Pengaturan (pengguna, aplikasi, capaian historis, jejak audit; khusus admin).

Alamat lama (`#/penerimaan`, `#/distribusi`, `#/laporan`, `#/makanan`, `#/jadwal`, `#/pengaturan`) tetap berfungsi dan membuka tab yang sesuai.

Dokumentasi foto disimpan sebagai **link folder Google Drive** pada tiap penerimaan/distribusi; tab *Rekap & Laporan* memuat satu baris per surplus beserta distribusinya dengan link Drive di kolom paling kanan.

Direktori Project/Jadwal/Event dapat diisi admin & staf; Struktur, Kepengurusan, Prosedur, Alumni khusus admin; viewer hanya membaca. Project baru (mulai setelah tanggal batas rekap) otomatis menambah angka "Project dijalankan" di Dashboard.

## Aturan bisnis yang ditegakkan di server (transaksi SQLite atomik)

- Penerimaan **Lulus** inspeksi → otomatis membuat batch unik (`BTH-YYMM-0001`) dan gerakan stok `MASUK`. **Menunggu/Tidak Lulus** → batch *Ditahan*, tidak masuk stok tersedia dan tidak bisa didistribusikan sampai disetujui.
- Jumlah & satuan asli disimpan apa adanya; berat kg hanya terisi bila diinput atau ada konversi yang andal (kg, gram, atau konversi di Data Makanan). Item tanpa konversi tidak dipaksa menjadi kg dan ditandai sebagai catatan kualitas data.
- Distribusi: banyak makanan & banyak batch per transaksi, tidak boleh melebihi sisa batch (stok tidak pernah negatif — juga dijaga `CHECK` di database), batch kedaluwarsa/ditahan ditolak, setiap baris tertelusur ke batch dan penerimaan asal. Rekomendasi **FEFO** (alokasi otomatis, batch dapat dipilih manual).
- Koreksi: pembatalan distribusi/penerimaan (pembalikan stok, alasan wajib) dan penyesuaian stok (alasan wajib) — riwayat gerakan stok & audit log tidak pernah dihapus.
- Status stok: Tersedia, Terdistribusi Sebagian, Hampir Kedaluwarsa (ambang di Pengaturan), Kedaluwarsa, Habis Terdistribusi, Ditahan / Belum Disetujui.
- Submit ganda dicegah (tombol terkunci + `Idempotency-Key` di server).

## Definisi laporan dampak

- **Total Food Rescued** = berat bersih item yang lulus inspeksi pada periode; **Distributed** = berat distribusi berstatus Selesai; **Tingkat Pemenuhan** = Distributed ÷ Rescued × 100%.
- **Estimasi individu terjangkau** = jumlah estimasi anggota tiap organisasi penerima, tiap organisasi dihitung **sekali**. **Individu terverifikasi unik** hanya dari kolom *Jumlah Terverifikasi* yang diisi. Jangkauan kumulatif per kejadian distribusi dilaporkan terpisah dan tidak disebut unik.
- Metrik lingkungan (mis. CO₂) **tidak dihitung** karena belum ada metodologi konversi terdokumentasi.

## Peran

| Peran | Hak akses |
|---|---|
| Administrator | Semua modul, master data, pengguna, pengaturan, pembatalan & penyesuaian stok, audit |
| Staf Operasional | Catat/ubah penerimaan & distribusi, lihat stok, mitra, penerima, riwayat |
| Manajemen / Viewer | Hanya melihat dashboard, data, dan laporan |

## Teknis

Express 5 · SQLite (`node:sqlite`, 12 tabel relasional + `counters`, `settings`, `idempotency`) · JWT di cookie HttpOnly/SameSite=Strict · bcrypt · CSP ketat (tanpa skrip inline) · unggahan divalidasi dengan *magic bytes* (JPG/PNG/WEBP/GIF; PDF hanya bukti terima) dan hanya dapat diakses setelah login · Chart.js & font **Poppins** di-host sendiri (tanpa CDN) · zona waktu Asia/Jakarta, tanggal DD/MM/YYYY, angka format Indonesia.

```
server/  db.js (skema, helper)  logic.js (aturan bisnis)  reports.js  export.js  index.js (API)  seed-demo.js
public/  index.html  css/style.css  js/*.js (SPA)  vendor/ (Chart.js, Poppins)
test/    api.test.js
```

## Database, foto, dan Nomor ID
- **Database**: Postgres. Produksi memakai `DATABASE_URL` (Neon lewat Vercel → Storage). Tanpa `DATABASE_URL` (lokal/uji) dipakai PGlite (Postgres dalam proses, di `DATA_DIR/pgdata`). Skema dibuat otomatis saat start.
- **Foto/unggahan**: Vercel Blob privat bila `BLOB_READ_WRITE_TOKEN` ada (dilayani lewat `/uploads/…` dan tetap wajib login); tanpa token disimpan di disk lokal.
- **Nomor ID anggota** (`HDLRP….`) bersifat given: daftar resmi di `server/data/members.json`, dicocokkan ke akun berdasarkan nama (unik saja; sisanya ditetapkan admin di Pengaturan → Pengguna). Anggota tidak dapat mengubahnya.
- Variabel penting: `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `JWT_SECRET` (opsional; bila kosong diturunkan dari `DATABASE_URL`), `ADMIN_PASSWORD`.

## Profil dan pemantauan
- **Profil**: semua isian wajib kecuali TikTok dan section Pekerjaan (foto formal dan foto seremoni sama-sama wajib). Bar kelengkapan hanya menghitung isian wajib.
- **Pemantauan kelengkapan** (admin): Pengaturan → *Kelengkapan Profil*; daftar status (Lengkap / Belum lengkap / Belum mulai), isian wajib yang masih kosong, filter, dan ekspor Excel/CSV (`GET /api/profile-progress`).
- **Kepengurusan** (dulu "angkatan"): Identitas memuat Nomor ID serta Kepengurusan Awal Bergabung dan Saat Ini Aktif (urut Perdana, Bhavana, Naladhipa, Mahavira, Ghamakarta, Saivara, Aksanara). Section Peran otomatis membuat satu subsection "Kepengurusan <nama>" untuk setiap kepengurusan dari awal sampai aktif; tiap subsection wajib diisi (organisasi, department, posisi, team sesuai aturan). Sebutan posisi memakai kepengurusan aktif. Data lama dinaikkan otomatis saat dibaca.

## Struktur menu (sidebar)
- **Homepage**: sapaan, kalender, dan Presensi (Aktivitas, Kesekretariatan, Riwayat; riwayat milik semua orang dapat dilihat semua anggota). Grup sidebar tertutup secara bawaan; yang dibuka pengguna diingat di perangkat itu.
- **Papan IMPACTS**: dikunci sementara. Halaman tampil buram dengan tulisan "Sedang maintenance" dan ikon palu (`public/js/maintenance.js`); halaman asli ada di `public/js/impacts.js` dan tinggal dikembalikan di `PAGES` (main.js).
- **Berdampak → Project**: Food Rescue (Aktivitas, Riwayat) · Food Drive (Terima, Manajemen Stok, Distribusi, Riwayat) · Food Sustainability & Campaign (Food Creative Campaign, Food Back to Nature, Gleaning, Riwayat).
- **Berdampak → Partnership**: Direktori Mitra (jenis-jenis mitra) · Tetamu (Delegasi, Pemateri, Riwayat) · Kemitraan (Aktivitas, Akademik, Media, Riwayat) · Pendanaan (Pengajuan Sponsorship, Program Pendanaan & Inkubasi, Penggalangan Dana, Riwayat).
- **Bertumbuh → Event**: Ruang Pangan Event (tab Event · Acquisition dan Recruitment · Riwayat gabungan) · Memori dan Perayaan (Aktivitas dan Riwayat).
- **Bertumbuh → Routine**: Rapat dan Diskusi · Manajemen Konten (segera hadir).
  - **Rapat dan Diskusi** (tab Rapat dan Diskusi, Riwayat; `server/rapat.js`, `public/js/rapat.js`): semua anggota boleh menambah rapat (tanpa otorisasi menu); ubah dan hapus admin saja. Isian: ruang lingkup (Yayasan, Ruang Pangan, Executive P+VP, 5 Dept VP+TL+TM, Tim, Adhoc; boleh banyak), judul, jenis (Kepanitiaan/Rutin/Lain-lain), tanggal, jam patokan, durasi, format, lokasi/tautan, pemimpin, notulis, Point of Discussion, rencana putusan (opsional), lampiran atau materi. Detail rapat menyediakan narasi ajakan WhatsApp (tombol salin). Setelah jam patokan, pembuat/pemimpin/notulis menekan **Mulai Rapat** → muncul kode 6 digit; anggota yang diundang memasukkannya di Homepage (kartu Presensi › Aktivitas) atau menu Rapat dan Diskusi. Masuk ≤5 menit dari jam patokan = tepat waktu, selebihnya terlambat; tanpa kode = tidak presensi (notulis tidak dapat mengoreksi). Kode kedaluwarsa otomatis 3 jam atau saat Akhiri Rapat. Notula hanya oleh notulis (penanggung jawab tindak lanjut dipilih dari peserta sesuai ruang lingkup rapat; 1 foto rapat maks. 3 MB), wajib di hari yang sama; tanpa notula rapat tetap Berlangsung lalu tampil Tidak Selesai. Poin (Pengaturan › Papan IMPACTS): hadir = A, presensi = P, pemimpin dan notulis = T (saat notula terisi).
- **Bertumbuh → Personalia**: Direktori Keanggotaan (dulu Struktur Organisasi & Alumni; tab Yayasan, Ruang Pangan, Ringkasan, Direktori Alumni) · Direktori Dokumen dan Aset (Dokumen, Aset, Aset Digital) · Direktori Kebendaharaan (Mutasi, Uang Kas). **Alumni** melihat grup Personalia hanya dengan Direktori Keanggotaan. Alamat lama `#/struktur` dan `#/alumni` tidak berlaku lagi.
- Alamat lama (mis. `#/terima`, `#/stok`, `#/delegasi`, `#/alumni`) tetap bekerja lewat ALIAS di `main.js`. **Agenda** tidak ada di sidebar; dibuka dari kalender Homepage. Dua agenda contoh dibuat sekali saat pertama dijalankan (`SEED_SAMPLE_AGENDA=0` menonaktifkannya).
- **Pengaturan Donasi**: tiap satuan varian punya kolom **Isi per satuan (pcs)** (mis. 1 box = 12 pcs). Dipakai sebagai petunjuk di form laporan dan tertulis di narasi ("10 box (120 pcs)"). Satuan pcs tidak perlu diisi.
- **Agenda Food Rescue dan Food Drive Distribusi** memuat pilihan **Mitra Penerima Manfaat** dan **Tautan Google Maps**. Tautan diisi otomatis dari data mitra (Direktori Mitra → Mitra Penerima Manfaat punya isian Google Maps); bila mitra belum punya tautan, tautan yang diisi di agenda ikut disimpan ke mitra. Laporan memakai mitra dari agenda sebagai lokasi pembagian.
- **Food Drive Distribusi** hanya meminta satu foto: Foto Bersama Penerima Manfaat. **Kartu aktivitas** seragam di semua halaman (`public/js/agcard.js`): klik kartu untuk detail; tombol **Laporan** hanya ada di jendela detail.
- **Otorisasi Menu** (Pengaturan → Otorisasi Menu): admin mencantumkan nama yang boleh **menambah** data per menu (Food Rescue, Food Drive Terima/Distribusi, Sustainability, Mitra, Tetamu, Kemitraan, Pendanaan, Event, Dokumen dan Aset, Kebendaharaan, Konten). **Melihat**: semua sesuai kewenangan. **Mengubah dan menghapus**: administrator saja. Laporan aktivitas tetap dibuat oleh yang ditugaskan.
- **Kunci profil 100%** berlaku untuk semua menu (bukan khusus Direktori Alumni); selama profil belum lengkap, hanya halaman Profil yang terbuka (kecuali administrator).
- **Direktori Mitra** punya 8 sub-halaman: Pemerintah, Asosiasi dan Jejaring Kelembagaan, Perusahaan (Korporasi / SME), Donatur Pangan, Organisasi dan Komunitas, Media dan Publikasi, Akademik dan Penelitian, Penerima Manfaat (Panti Asuhan / Area Distribusi / Perkumpulan atau Organisasi). Mitra lama otomatis menjadi Donatur Pangan; kategori penerima manfaat lama dipetakan ke tiga kategori baru.
- **Direktori Dokumen dan Aset**: lihat di atas. Dashboard lama sudah dihapus dari aplikasi; endpoint `/api/dashboard` masih ada untuk kompatibilitas.
- **Direktori Alumni**: 1 kartu per nomor anggota (187 orang, urut nomor), dengan pencarian, filter Kepengurusan Bergabung, dan filter Label (Aktif/Alumni/Gagal). Label *Aktif* hanya untuk yang tercantum di struktur Ruang Pangan Aksanara; yang hanya di struktur Yayasan atau tidak ada di struktur = *Alumni*. Angkatan selalu mengikuti rentang nomor anggota (2001–2016 Perdana, 2201–2225 Bhavana, 2301–2327 Naladhipa, 2328–2364 Mahavira, 2401–2417 Ghamakarta, 2501–2535 Saivara, 2601–2629 Aksanara). Kartu detail menampilkan semua pendidikan (Jenjang + Jurusan + Kampus (tahun - tahun)) dan semua pekerjaan dari profil.
- **Akun seluruh anggota registri** (187): akun untuk alumni dibuat otomatis saat aplikasi dijalankan (username = nama lengkap huruf kecil tanpa spasi, maksimal 3 kata; sandi awal `bertumbuh`, wajib diganti). **Login** menerima username *atau* Nomor ID RP (mis. `HDLRP2005`, tidak peka huruf besar-kecil).

## Kewenangan pengguna (Pengaturan → Pengguna)
| Kewenangan | Menu | Hak tulis |
|---|---|---|
| **Administrator** | semua | seluruh hak akses; satu-satunya yang boleh mengubah/menghapus |
| **Executive** (President & Vice President) | semua | mencatat terima & distribusi; menambah data hanya pada menu yang diizinkan di Otorisasi Menu |
| **Reguler** | semua | mencatat terima & distribusi (lapor dan terima); menambah data hanya pada menu yang diizinkan di Otorisasi Menu |
| **Alumni** | hanya Homepage, Struktur Organisasi, Direktori Alumni, Profil | hanya profil sendiri |

Server menolak (`403`) endpoint di luar daftar untuk kewenangan Alumni. Migrasi otomatis dari peran lama: `staff` → Reguler; `viewer` yang tercantum di struktur Ruang Pangan Aksanara → Executive (President/Vice President) atau Reguler, selebihnya → Alumni. Akun baru dari registri nomor anggota yang belum punya akun dibuat sebagai Alumni. Peran di organisasi (Team Leader, President, dst.) tetap diisi di Profil; kewenangan hanya mengatur hak akses aplikasi.

## Bentuk kepanitiaan (kartu aktivitas)
Setiap aktivitas punya isian **Bentuk Kepanitiaan**: **Lunik** (koordinator dan anggota, tanpa jobdesc) atau **Balak** (setiap anggota wajib punya Spesifik Tugas). Spesifik Tugas: Sekretaris dan Bendahara (maks 1), Moderator dan Acara (maks 3), Relasi dan Kerjasama (maks 2), Perlengkapan (maks 3), Desain dan Dokumentasi (maks 1). Daftar tugas ada di `server/panitia.js` dan `JOBS` di `public/js/foodrescue.js`. "Food Heroes" di agenda diganti menjadi **Anggota**.

## Buka QR Presensi dan Lapor (detail aktivitas)
Di jendela detail semua aktivitas ada tombol **Buka QR Presensi** (hanya koordinator, Vice President-nya, dan admin) di samping **Lapor Aktivitas**. QR baru dapat dibuka **30 menit sebelum jam patokan** (sebelum itu tombol abu-abu dengan keterangan jamnya; server menolak). Selama pelapor belum presensi, Lapor abu-abu dan server menolak; admin dikecualikan. Jam patokan wajib saat membuat aktivitas; bila kosong (aktivitas lama), koordinator menghubungi admin untuk mengisinya. Tes memakai `QR_OPEN_MENIT` untuk menggeser jendela.

## Admin mengubah aktivitas yang sudah dilaporkan
Di Riwayat, jendela detail semua aktivitas (Food Rescue, Food Drive, dan kegiatan umum) punya tombol admin yang seragam: **Ubah**, **Ubah jam patokan**, **Hapus**. Ubah memuat seluruh isian laporan (kegiatan, kepanitiaan, kehadiran, catatan, foto; tanggal boleh diubah) dan **alasan perubahan wajib** (masuk jejak audit). Poin Papan IMPACTS dihitung ulang otomatis. Server: `PUT /api/kg/activities/:id` dan `PUT /api/fr/activities/:id`, khusus admin.

## Story Instagram (Food Rescue – Bread Rescue x Holland Bakery)
Laporan Food Rescue yang memuat project **Bread Rescue x Holland Bakery** punya tombol **Story Instagram** (di jendela narasi setelah laporan tersimpan dan di detail Riwayat). Gambar 1125×2000 PNG digambar di browser (`public/js/story.js`, font Poppins) dari template `public/img/story-bread-rescue.webp` dan data laporan: foto bersama penerima manfaat, tanggal, mitra penerima manfaat, total rupiah/porsi/penerima/berat/emisi, dan nama anggota (tanpa koordinator). Pengguna dapat mengunduhnya sebagai PNG.

Halaman **Agenda** (Project, Event, Jadwal Kegiatan): admin dapat **menghapus** (ikon silang di baris dan tombol Hapus di detail, dengan konfirmasi dan jejak audit). Menghapus project berstatus Berjalan/Selesai mengurangi capaian "Project dijalankan".

**Pengganti koordinator:** bila koordinator berhalangan hadir, anggota mana pun (bukan alumni) dapat membuka QR presensi aktivitas setelah konfirmasi pengingat ("koordinator berhalangan hadir"). Pembuka tercatat hadir, dicatat di jejak audit sebagai "dibuka oleh pengganti", dan hanya pembuka (selain koordinator, VP, admin) yang dapat menampilkan dan menutup QR. Aturan jendela 30 menit dan syarat presensi untuk Lapor tidak berubah. Jendela detail aktivitas tidak lagi memiliki tombol Tutup (cukup tanda X).

**Aktivitas terlewat (lupa QR):** untuk aktivitas yang tanggalnya sudah lewat dan QR-nya tidak pernah dibuka, admin dan nama yang dicantumkan di Pengaturan › Otorisasi Menu ("Izinkan lapor tanpa presensi") melihat tombol **Izinkan lapor tanpa presensi** di jendela detail (alasan wajib, jejak audit `IZIN_LAPOR_TANPA_PRESENSI`). Setelah itu Lapor menjadi hijau untuk pelapor, dan laporannya ditandai "Dilaporkan tanpa presensi" di Riwayat.

## Manajemen Konten (Routine)
Papan kanban 5 tahap (Plan, Script, Design, Upload, Done), tampilan Daftar dan Kalender. Tabel `konten_config` (aturan) dan `konten_item` (kartu); API di `server/konten.js`, layar di `public/js/konten.js`.
- **Merencanakan:** admin, VP dan Team Leader divisi Media & Creative (Struktur Organisasi Aksanara), atau nama di Otorisasi Menu › Manajemen Konten. Anggota lain hanya melihat; hanya admin yang menghapus.
- **Aturan per jenis konten** (Pengaturan › Manajemen Konten): Script dilewati/wajib/pilihan per kartu, Upload ya/dilewati, project terkait tidak dipakai/opsional/wajib, tenggat bawaan (H-n dari tanggal upload), dan templat caption. Aturan disalin ke kartu saat dibuat; mengubahnya tidak memengaruhi kartu lama. Platform (Instagram, TikTok, YouTube, LinkedIn) dan ukuran (1:1, 4:5, 9:16, 16:9) juga diatur di sana.
- **Bukti saat maju:** ke Design = tautan script (bila jenis memakai Script), ke Upload = tautan desain, ke Done = tautan postingan (atau berkas Drive untuk jenis tanpa Upload). Kartu hanya maju satu tahap yang dipakai; mundur hanya perencana. PIC utama (bawaan PIC script) dan PIC tiap tahap dapat menggeser kartunya.
- **Caption:** tombol Buat caption menyusun dari templat jenis, hashtag baku, dan penutup (tanpa AI). Kartu Done disembunyikan dari papan setelah `arsip_hari` (bawaan 30) dan tetap ada lewat "Tampilkan arsip".
- **Lonceng:** PIC tahap yang sedang berjalan (Script, Design, atau Upload) diingatkan saat tenggat besok, hari ini, atau sudah lewat (`konten.reminders` di `/api/notifications`).
- **Poin A (Papan IMPACTS):** tiap tahap yang diselesaikan PIC-nya (Script 3, Design 5, Upload 3), konten sampai Done untuk PIC utama (5), dan pengurang −2 bila tahap selesai setelah tenggat. Tanggal selesai dicatat di `konten_item.selesai`; menggeser mundur menghapus catatan tahap itu dan sesudahnya. Nilainya diatur admin di Pengaturan › Papan IMPACTS (parameter `konten_*`).
