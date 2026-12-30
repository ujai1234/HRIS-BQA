![HRIS BQA — Kepegawaian dan kegiatan belajar mengajar](docs/cover.svg)

# HRIS BQA

Guru mencatat kehadiran dan mengisi jurnal dari jadwal kelas. Kepala unit memantau pelaksanaan pembelajaran, sementara admin menyiapkan laporan bulanan dan rekap kafa’ah untuk SMP, MA, dan Pesantren.

[Produk](#produk) · [Pengalaman pengguna](#pengalaman-pengguna) · [Teknologi](#teknologi) · [Pengembangan](#panduan-teknis) · [Dokumen lengkap (PDF)](docs/design/HRIS-BQA.pdf)

## Produk

### 01. Kebutuhan produk (PRD)

Setiap sesi mengajar perlu dapat ditelusuri dari jadwal hingga rekap bulanan. Tiga aturan menjaga konsistensi laporan.

- **Impor jadwal.** Admin memilih **Tetap** atau **Ganti** untuk baris yang sama. Jika sudah ada riwayat, hanya ruangan yang boleh diganti.
- **Jurnal.** Guru mengisi materi dan melengkapi status kehadiran santri sebelum menyimpan.
- **Rekap.** Kehadiran dan jurnal memakai jumlah sesi terjadwal yang selesai sebagai penyebut. Riwayat parsial menyembunyikan persentase yang terdampak.

### 02. Persona pengguna

| Pengguna | Tugas utama | Hasil yang diharapkan |
| --- | --- | --- |
| Guru | Absen dan isi jurnal | Sesi tercatat dan jurnal bisa dibuka kembali |
| Kepala unit | Pantau jurnal dan guru pengganti | Sesi yang perlu ditindaklanjuti terlihat |
| Administrator | Impor jadwal dan periksa laporan | Riwayat lama tetap dapat ditelusuri |
| Keuangan | Tinjau kafa’ah per periode | Komponen honor dapat dibedakan |
| Staf dan ketua sarpras | Catat tugas dan tinjau pengajuan | Pekerjaan dan belanja dapat dipantau |

### 03. Alur pengguna

```mermaid
flowchart TD
  A[Pilih sesi] --> B{Lokasi sesuai?}
  B -->|Tidak| C[Periksa izin dan posisi]
  C --> B
  B -->|Ya| D[Catat presensi]
  D --> E[Isi materi dan presensi santri]
  E --> F[Simpan jurnal]
  F --> G[Monitoring unit dan rekap bulanan]
```

### 04. Arsitektur informasi

- **Portal guru** · Absen & Jurnal, Akademik & Nilai, Buku Penghubung, slip pribadi dan ajuan fasilitas.
- **Kepala unit** · Ringkasan Unit, Monitoring Jurnal, Guru Pengganti dan Persetujuan Kebutuhan.
- **Admin** · Data guru, jadwal, laporan KBM, kafa’ah, data keluarga dan radius presensi.
- **Operasional** · Rekap keuangan, presensi staf, jurnal harian dan tugas sarpras sesuai peran.

## Pengalaman pengguna

### 05. Wireframe

Sketsa konseptual dengan data simulasi.

```text
Laporan KBM             November 2026  ▾    SMP  ▾
──────────────────────────────────────────────────
Sesi selesai       Kehadiran       Jurnal
20                 18 / 20         15 / 20
                   90%             75%
──────────────────────────────────────────────────
[ Cari guru… ]                   [ Ekspor Excel ]
```

### 06. Sistem desain

[Gaya antarmuka](src/interface.css) memadukan Plus Jakarta Sans untuk judul, Nunito Sans untuk isi dan Amiri untuk teks Arab. Hijau tua dan latar terang memisahkan area kerja dari navigasi. Label teks memperjelas status pada mode terang maupun gelap.

### 07. Desain UI dan UX

Di riwayat hari ini, guru yang sudah absen dapat membuka **Isi jurnal** untuk sesi yang masih kosong. Tautan **Lihat jurnal** membuka catatan yang sudah disimpan. Pada [laporan bulanan](src/components/MonthlyTeachingReport.tsx), filter bulan dan unit menentukan cakupan sebelum ekspor.

## Teknologi

### 08. Arsitektur sistem

```mermaid
flowchart LR
  A[React HRIS] --> B[Express]
  C[Portal wali] --> B
  D[Keuangan] --> B
  B --> E[Drizzle dan SQLite]
  B --> F[API Tahfidz]
```

### 09. Model data (ERD)

```mermaid
erDiagram
  teachers ||--o{ schedules : mengajar
  teachers ||--o{ attendances : melaksanakan
  schedules ||--o{ journals : terkait
  attendances ||--o{ journals : dirujuk
  journals ||--o| journal_attendance_reviews : ditinjau
```

### 10. API dan keamanan

Relasi inti mengikuti [skema Drizzle](src/db/schema.ts). Pada presensi, guru terjadwal dan pelaksana dapat berbeda saat ada badal. Akses API diperiksa di [server](server.ts).

| Rute | Cakupan |
| --- | --- |
| `POST /api/schedules/bulk` | Impor oleh admin |
| `POST /api/attendances` dan `POST /api/journals` | Sesi staf dan konteks pengajaran |
| `GET /api/reports/teaching` | Laporan admin per bulan dan unit |
| `GET /api/tahfidz/payroll` | Rekap Tahfidz khusus admin |

Simpan kunci integrasi dan enkripsi di server. Gunakan data simulasi untuk pengujian dan tangkapan layar.

## Panduan teknis

<details>
<summary><strong>Struktur repositori, pengembangan lokal dan operasional</strong></summary>

| Lokasi | Isi |
| --- | --- |
| `src/components`, `src/context` | Antarmuka React dan state aplikasi |
| `server.ts`, `src/db` | API Express dan skema SQLite |
| `src/lib`, `scripts` | Logika bersama dan pengujian |
| `public`, `design` | Aset publik dan sumber ikon |
| `docs` | [Deployment](docs/deployment), [integrasi](docs/integrations), [desain](docs/design) |

Gunakan Node.js 22 dan npm. Salin `.env.example` ke `.env` untuk pengembangan lokal.
Gunakan database terpisah untuk pengujian.

```sh
npm ci --legacy-peer-deps
npm run dev
```

Sebelum rilis, jalankan `npm run lint`, `node --import tsx --test src/lib/*.test.ts src/lib/*.test.tsx scripts/*.test.mjs` dan `npm run build`.
Coolify memakai Dockerfile di akar repositori. Simpan database dan cadangan di volume persisten.

Unduh templat terbaru dari fitur impor. Simpan lembar kerja pegawai dan jadwal di penyimpanan privat.
Folder lokal `private-data/` diabaikan Git dan Docker. Folder ini tidak dicadangkan oleh Git.

### Pembersihan profil wali lama

Untuk instalasi yang seluruh isian lama profil wali merupakan data uji, gunakan Terminal HRIS di /app setelah deploy. Hentikan perubahan profil sementara. Jalankan sebelum migrasi enkripsi. Periksa jumlah profil dan kolom dengan `node build/clear-legacy-family.cjs --check`. Jika semua isian lama memang data uji, jalankan `node build/clear-legacy-family.cjs --clear` lalu ulangi pemeriksaan. Jangan jalankan perintah ini sebagai hook deploy.

Perintah mengosongkan kolom profil dan gambar lama pada tabel parents. Semua nilai lama tanpa penanda bqa: dalam kolom tersebut diperlakukan sebagai data uji tanpa memeriksa tanggal. Akun, relasi, pembayaran dan nilai terenkripsi tetap ada. Salinan cadangan dan WAL tidak ikut dibersihkan.

### Privasi keluarga Portal

Tambahkan satu rahasia runtime HRIS, `PRIVACY_ENCRYPTION_KEY`, dari hasil `openssl rand -base64 32`. Cadangkan kunci terpisah dan pertahankan nilainya selama data digunakan. Pasang volume persisten di `/app/data`. Dokumen terenkripsi disimpan di subfolder `private-documents` di samping SQLite. Cadangkan database dan dokumen bersama.

Unggahan otomatis tersedia saat kunci dan penyimpanan siap, maksimal 5 MiB per gambar. Instalasi lama dengan sakelar unggahan bernilai false tetap dijeda. Pertahankan lokasi kustom jika sudah berisi dokumen.

Di Master Data Wali & Masukan, buka Izin TU untuk profil keluarga. Admin aktif dapat memberi izin ke admin aktif lain dalam lima menit pertama setelah login. Izin mencakup semua keluarga. Daftar izin lama dari environment tidak diimpor. Pemberian dan pencabutan manual tercatat. Nonaktif atau perubahan peran mencabut izin.

Data lama tidak otomatis dihapus atau dienkripsi. Periksa jumlah kolom lama dengan `node build/clear-legacy-family.cjs --check`. Gunakan `--clear` hanya jika seluruh kolom lama berisi data uji. Untuk data nyata, cadangkan dahulu dan gunakan `node build/migrate-family.cjs --check` lalu `--apply`.

</details>
