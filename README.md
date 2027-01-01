![HRIS BQA — Kepegawaian dan kegiatan belajar mengajar](docs/cover.svg)

# HRIS BQA

Guru mencatat kehadiran dan mengisi jurnal dari jadwal kelas. Kepala unit memantau pelaksanaan pembelajaran, sementara admin menyiapkan laporan bulanan dan rekap kafa’ah untuk SMP, MA, dan Pesantren.

[ERD](#09-model-data-erd) · [Kamus data](docs/erd/README.md) · [Arsitektur](#08-arsitektur-sistem) · [Produk](#produk) · [Pengalaman pengguna](#pengalaman-pengguna) · [Pengembangan](#panduan-teknis) · [Ringkasan desain (PDF)](docs/design/HRIS-BQA.pdf)

## Produk

### 01. Kebutuhan produk (PRD)

Setiap sesi mengajar perlu dapat ditelusuri dari jadwal hingga rekap bulanan. Tiga aturan menjaga konsistensi laporan.

- **Impor jadwal.** Admin memilih **Tetap** atau **Ganti** untuk baris yang sama. Jika sudah ada riwayat, hanya ruangan yang boleh diganti.
- **Jurnal.** Guru mengisi materi dan melengkapi status kehadiran santri sebelum menyimpan.
- **Rekap.** Kehadiran dan jurnal memakai jumlah sesi terjadwal yang selesai sebagai penyebut. Riwayat parsial menyembunyikan persentase yang terdampak.

#### Dari jadwal ke laporan bulanan

Guru memilih satu sesi Bahasa Arab. Petugas perlu menjawab tiga pertanyaan terpisah. Siapa yang dijadwalkan, siapa yang benar-benar mengajar, dan apakah kegiatan kelas sudah tercatat?

**Skenario penerimaan** · Gunakan contoh berikut pada data uji. Hasil yang diharapkan menjadi acuan pemeriksaan, bukan laporan pengujian produksi.

| Kasus | Kondisi | Hasil yang diperiksa |
|---|---|---|
| Perubahan jadwal | Unggah revisi ruang untuk sesi bersejarah | ID presensi dan jurnal lama tetap bisa ditelusuri |
| Badal | Guru B menggantikan A pada satu tanggal | Riwayat menyimpan A sebagai guru jadwal dan B sebagai pelaksana |
| Jurnal | Satu santri belum diberi status | Tombol simpan belum aktif sampai daftar lengkap |
| Laporan | 20 sesi selesai, 18 hadir, 15 jurnal | Kehadiran 90% dan jurnal 75%. Jika riwayat parsial, persentase terdampak disembunyikan |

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

Guru membuka **Absen & Jurnal**. Saat memilih kelas, periksa unit, tanggal dan jam sebelum memberi izin lokasi. Jika hasil kirim tidak jelas, cek riwayat hari ini sebelum mencoba ulang. Setelah presensi tersimpan, gunakan ID presensi untuk mengambil daftar kelas. Kepala unit meninjau sesi dari **Monitoring Jurnal**. Admin memilih bulan dan unit yang sama sebelum mengekspor.

**Batas waktu laporan.** Rekap berbasis jadwal tersedia mulai Oktober 2026. Sesi yang belum selesai tidak boleh dibaca sebagai ketidakhadiran. Untuk mengaudit angka, bandingkan daftar sesi dengan data presensi lalu periksa jurnal yang merujuknya.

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

**Layar kerja terkait** · Usulan susunan untuk lebar ponsel.

```text
Hari ini    •    VII A    •    07.00–07.40
Hadir tercatat                 [ Isi jurnal ]
Materi *       [ Huruf jazm                 ]
Santri         19 dari 20 telah diisi
               [ Tinjau 1 status kosong ]
```

### 06. Sistem desain

[Gaya antarmuka](src/interface.css) memadukan Plus Jakarta Sans untuk judul, Nunito Sans untuk isi dan Amiri untuk teks Arab. Hijau tua dan latar terang memisahkan area kerja dari navigasi. Label teks memperjelas status pada mode terang maupun gelap.

#### Acuan BQA Design System v1.0.0

Pedoman berikut merupakan target desain bersama. Font dan warna yang sudah dipakai dapat berbeda antarhalaman.

| Elemen | Spesifikasi | Pemakaian |
|---|---|---|
| Navigasi dan salam | Hijau tua `#065f46`, hijau `#047857` | Nama aplikasi, peran dan tanggal. Motif geometris tipis di latar. |
| Aksen | Emas `#d97706` dan `#fbbf24` | Garis aktif 4 px, tindakan utama dan penanda pilihan |
| Permukaan | Krem `#faf9f6`, putih `#ffffff`, gelap `#121e19` | Panel dengan batas lembut dan ruang antarbagian |
| Tipografi | Plus Jakarta Sans dan Amiri untuk Arab | Judul 24 px, subjudul 18 px, isi 14 px, angka utama 30 px pada skala dasar |
| Status | Hijau, amber, merah | Sertakan teks status agar makna tetap terbaca tanpa warna |

Kartu kelas mendahulukan waktu dan status. Di ponsel, pertahankan tombol aksi dekat materi. Di desktop, sejajarkan jumlah sesi, hadir dan jurnal agar penyebut dapat dibandingkan.

### 07. Desain UI dan UX

Di riwayat hari ini, guru yang sudah absen dapat membuka **Isi jurnal** untuk sesi yang masih kosong. Tautan **Lihat jurnal** membuka catatan yang sudah disimpan. Pada [laporan bulanan](src/components/MonthlyTeachingReport.tsx), filter bulan dan unit menentukan cakupan sebelum ekspor.

**Uji usability yang disarankan** · Pada lebar 360 px, cek agar aksi utama dapat dijangkau dan tabel dapat digulir tanpa menggeser seluruh halaman. Pada desktop, uji urutan Tab dan pengembalian fokus saat dialog ditutup. Bedakan memuat, hasil kosong dan gagal. Periksa kontras label tombol, terutama pada emas, dan hormati preferensi pengurangan gerak.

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

#### Tanggung jawab komponen

| Komponen | Peran dan batas data |
|---|---|
| Browser guru, kepala unit dan admin | React dengan navigasi berdasarkan peran. Komponen memakai konteks HRIS untuk menyelaraskan data. |
| API Express | Memeriksa sesi, penugasan, geofence dan aturan jurnal. Laporan dijalankan di server sesuai bulan dan unit. |
| Penyimpanan | Drizzle dan better-sqlite3 dengan WAL. Berkas dokumen keluarga privat disimpan terpisah di volume persisten. |
| Integrasi | Portal dan Keuangan memanggil HRIS. HRIS meminta ringkasan hafalan serta honor melalui dua kontrak Tahfidz yang berbeda. |

#### Urutan permintaan

```mermaid
sequenceDiagram
  actor G as Guru
  participant U as Portal guru
  participant H as API HRIS
  participant D as SQLite
  G->>U: Pilih sesi dan izinkan lokasi
  U->>H: POST /api/attendances
  H->>D: Periksa jadwal, penugasan dan geofence
  alt Lokasi tidak memenuhi syarat
    H-->>U: 422 atau 503 jika konfigurasi belum ada
  else Lolos validasi
    H->>D: Simpan presensi dan pelaksana aktual
    H-->>U: Presensi tersimpan
    U->>H: GET daftar santri dengan attendanceId
    G->>U: Lengkapi materi dan kehadiran santri
    U->>H: POST /api/journals
    H->>D: Cocokkan tanggal dan sesi lalu simpan
    H-->>U: Hasil penyimpanan
  end
```

**Operasional.** Dockerfile HRIS mengekspos port 3000 dan memeriksa `/api/health`. Respons sehat belum membuktikan layanan Tahfidz tersedia. Saat pemulihan, cocokkan cadangan SQLite, direktori dokumen privat dan kunci yang sesuai. Gunakan instalasi uji sebelum beralih ke cadangan.

### 09. Model data (ERD)

[Kamus 37 tabel dan 339 kolom](docs/erd/README.md) · Diagram menampilkan kolom pilihan. Setiap tabel di bawah gambar menjelaskan arah relasi dalam kedua arah.

**Cara membaca.** PK = kunci utama, UK = unik, FK = referensi Drizzle. Tanda ? berarti boleh NULL. Lingkaran berarti nol, garis tegak berarti satu dan kaki bercabang berarti banyak. Garis putus-putus berwarna emas perlu dibaca bersama kolom Dasar. LOG adalah kaitan logis tanpa FK di model. ORM berarti referensi di Drizzle yang tidak tercantum dalam CREATE TABLE awal HRIS. DDL berarti referensi SQL awal yang tidak tertulis sebagai FK di Drizzle. Struktur aktual instalasi lama dapat berbeda.

**Contoh penting.** [SQL inisialisasi](src/db/index.ts) mendeklarasikan `attendances.schedule_id REFERENCES schedules(id)`, sementara [model Drizzle](src/db/schema.ts) memakai teks opsional. Untuk memastikan hubungan pada salinan database terpasang, jalankan `PRAGMA foreign_key_list(attendances)` dan periksa `PRAGMA foreign_keys` pada koneksi yang digunakan.

#### Jadwal dan presensi

Guru terjadwal berada di teacher_id. Saat badal, actual_teacher_id mengidentifikasi pengajar yang hadir. Jadwal mingguan yang sama dapat muncul pada banyak tanggal.

![ERD Jadwal dan presensi](docs/erd/kbm.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `schedules.teacher_id` | `teachers.id` | 1 | 0..N | FK |
| `attendances.teacher_id` | `teachers.id` | 1 | 0..N | FK |
| `attendances.actual_teacher_id` | `teachers.id` | 1 | 0..N | FK |
| `attendances.schedule_id` | `schedules.id` | 0..1 | 0..N | DDL |

#### Jurnal dan pemeriksaan

Buka jurnal dari ID presensi. journal_id sekaligus PK dan FK pada tabel pemeriksaan sehingga setiap jurnal memiliki paling banyak satu tinjauan. attendance_id di journals tidak diberi UNIQUE di model. Aturan penguncian jurnal juga perlu dibaca di API.

![ERD Jurnal dan pemeriksaan](docs/erd/journal.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `journals.attendance_id` | `attendances.id` | 1 | 0..N | FK |
| `journal_attendance_reviews.journal_id` | `journals.id` | 1 | 0..1 | FK |

<details>
<summary><strong>Pergantian pengajar</strong> · teachers / schedules / badal_assignments</summary>

#### Pergantian pengajar

Gunakan tanggal dan jadwal untuk memeriksa penugasan. badal_teacher_id dapat kosong saat pengganti belum ditentukan.

![ERD Pergantian pengajar](docs/erd/badal.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `schedules.teacher_id` | `teachers.id` | 1 | 0..N | FK |
| `badal_assignments.schedule_id` | `schedules.id` | 1 | 0..N | FK |
| `badal_assignments.original_teacher_id` | `teachers.id` | 1 | 0..N | FK |
| `badal_assignments.badal_teacher_id` | `teachers.id` | 0..1 | 0..N | LOG |

</details>

<details>
<summary><strong>Kehadiran santri</strong> · students / journals / student_attendances</summary>

#### Kehadiran santri

Satu catatan kehadiran santri merujuk satu jurnal dan satu santri. Kehadiran guru disimpan terpisah di attendances. Jangan menghitung jumlah guru dari baris santri.

![ERD Kehadiran santri](docs/erd/kelas.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `student_attendances.student_id` | `students.id` | 1 | 0..N | ORM |
| `student_attendances.journal_id` | `journals.id` | 1 | 0..N | ORM |

</details>

<details>
<summary><strong>Rencana pembelajaran</strong> · schedules / curriculums / assignments</summary>

#### Rencana pembelajaran

Jadwal menjadi konteks materi mingguan dan tugas. Hasil tugas terhubung lewat assignment_id.

![ERD Rencana pembelajaran](docs/erd/kurikulum.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `curriculums.schedule_id` | `schedules.id` | 1 | 0..N | ORM |
| `assignments.schedule_id` | `schedules.id` | 1 | 0..N | ORM |

</details>

<details>
<summary><strong>Penilaian dan tugas</strong> · students / assignments / student_grades</summary>

#### Penilaian dan tugas

Tugas memiliki banyak hasil individual. Nilai dibaca dari score dan komentar dari feedback. Ketiadaan baris nilai tidak berarti nilai nol.

![ERD Penilaian dan tugas](docs/erd/nilai.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `student_grades.student_id` | `students.id` | 1 | 0..N | ORM |
| `student_grades.assignment_id` | `assignments.id` | 1 | 0..N | ORM |

</details>

<details>
<summary><strong>Wali dan anak</strong> · parents / student_parents / students</summary>

#### Wali dan anak

Hubungan banyak ke banyak memungkinkan satu wali terhubung ke beberapa anak dan satu anak ke beberapa wali. Gunakan pasangan parent_id dan student_id saat memeriksa hak akses.

![ERD Wali dan anak](docs/erd/family.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `student_parents.student_id` | `students.id` | 1 | 0..N | ORM |
| `student_parents.parent_id` | `parents.id` | 1 | 0..N | ORM |

</details>

<details>
<summary><strong>Komunikasi keluarga</strong> · students / teachers / student_contact_notes</summary>

#### Komunikasi keluarga

Catatan membawa identitas penulis dan visibility. Catatan internal tidak boleh ikut dalam respons yang dibaca wali.

![ERD Komunikasi keluarga](docs/erd/kontak.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `student_contact_notes.student_id` | `students.id` | 1 | 0..N | ORM |
| `student_contact_notes.teacher_id` | `teachers.id` | 1 | 0..N | ORM |

</details>

<details>
<summary><strong>Masukan keluarga</strong> · parents / students / parent_feedbacks</summary>

#### Masukan keluarga

Pisahkan pengirim, anak yang dibahas dan tanggapan admin. Kolom status menunjukkan tahapan penanganan.

![ERD Masukan keluarga](docs/erd/feedback.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `parent_feedbacks.parent_id` | `parents.id` | 1 | 0..N | ORM |
| `parent_feedbacks.student_id` | `students.id` | 0..1 | 0..N | ORM |

</details>

<details>
<summary><strong>Tagihan dan bukti SPP</strong> · students / payments</summary>

#### Tagihan dan bukti SPP

Setiap tagihan mengacu ke santri dan bulan tagihan. payment_date adalah waktu pembayaran. Gunakan status untuk membedakan tagihan terbit, bukti masuk dan pembayaran terverifikasi.

![ERD Tagihan dan bukti SPP](docs/erd/spp.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `payments.student_id` | `students.id` | 1 | 0..N | ORM |

</details>

<details>
<summary><strong>Rekonsiliasi SPP</strong> · payments / finance_transactions</summary>

#### Rekonsiliasi SPP

Untuk kategori Pemasukan SPP bertipe INCOME dan reference_type SANTRI, reference_id menunjuk ID tagihan. Hubungan ini bersyarat. Setiap tagihan lunas diharapkan memiliki tepat satu pemasukan senilai tagihan. Diagram menunjukkan kemungkinan baris sebelum pemeriksaan layanan.

![ERD Rekonsiliasi SPP](docs/erd/bayar.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `finance_transactions.reference_id` | `payments.id` | 0..1 | 0..N | LOG |

</details>

<details>
<summary><strong>Jurnal transaksi</strong> · finance_categories / finance_transactions</summary>

#### Jurnal transaksi

Kategori memberi konteks jenis transaksi. category_id dapat kosong. reference_type dan reference_id menyimpan rujukan kontekstual. Tidak ada FK langsung dari transaksi ke payments di skema ini.

![ERD Jurnal transaksi](docs/erd/kas.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `finance_transactions.category_id` | `finance_categories.id` | 0..1 | 0..N | FK |

</details>

<details>
<summary><strong>Periode dan sesi ujian</strong> · exam_events / exam_sessions / exam_proctors</summary>

#### Periode dan sesi ujian

Kegiatan ujian dipecah menjadi sesi menurut hari, jam dan ruang. Setiap penugasan pengawas mengacu ke satu sesi.

![ERD Periode dan sesi ujian](docs/erd/exam.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `exam_sessions.event_id` | `exam_events.id` | 1 | 0..N | FK |
| `exam_proctors.session_id` | `exam_sessions.id` | 1 | 0..N | FK |

</details>

<details>
<summary><strong>Pengawas dan laporan ujian</strong> · teachers / exam_proctors / exam_reports</summary>

#### Pengawas dan laporan ujian

Bandingkan pengawas yang dijadwalkan dengan penggantinya. Laporan juga merujuk sesi dan presensi. Periksa referensi lengkap di kamus.

![ERD Pengawas dan laporan ujian](docs/erd/proctor.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `exam_proctors.teacher_id` | `teachers.id` | 1 | 0..N | FK |
| `exam_proctors.replacement_teacher_id` | `teachers.id` | 0..1 | 0..N | FK |
| `exam_reports.proctor_id` | `exam_proctors.id` | 0..1 | 0..N | FK |

</details>

<details>
<summary><strong>Tugas dan penempatan staf</strong> · teachers / staff_tasks / staff_assignments</summary>

#### Tugas dan penempatan staf

staff_id memakai identitas pegawai. Pisahkan laporan pekerjaan harian dari surat tugas atau penempatan.

![ERD Tugas dan penempatan staf](docs/erd/staf.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `staff_tasks.staff_id` | `teachers.id` | 1 | 0..N | FK |
| `staff_assignments.staff_id` | `teachers.id` | 1 | 0..N | FK |

</details>

<details>
<summary><strong>Kebutuhan dan belanja</strong> · teachers / staff_expenses / learning_need_requests</summary>

#### Kebutuhan dan belanja

reporter_id menunjuk pelapor belanja. teacher_id menunjuk pengaju kebutuhan belajar. Pengajuan belum membuktikan kas keluar.

![ERD Kebutuhan dan belanja](docs/erd/belanja.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `staff_expenses.reporter_id` | `teachers.id` | 1 | 0..N | FK |
| `learning_need_requests.teacher_id` | `teachers.id` | 1 | 0..N | FK |

</details>

<details>
<summary><strong>Menu harian</strong> · teachers / kitchen_menus</summary>

#### Menu harian

Indeks unik gabungan staff_id dan date membatasi satu menu per staf per tanggal.

![ERD Menu harian](docs/erd/dapur.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `kitchen_menus.staff_id` | `teachers.id` | 1 | 0..N | FK |

</details>

<details>
<summary><strong>Akun dan sesi</strong> · user / account / session</summary>

#### Akun dan sesi

Akun penyedia dan sesi merujuk user. Jangan memasukkan isi token atau sandi dalam dokumentasi, tangkapan layar dan log.

![ERD Akun dan sesi](docs/erd/auth.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `account.user_id` | `user.id` | 1 | 0..N | FK |
| `session.user_id` | `user.id` | 1 | 0..N | FK |

</details>

<details>
<summary><strong>Sesi wali</strong> · user / portal_session / parents</summary>

#### Sesi wali

portal_session terpisah dari session staf. Periksa relasi wali dengan anak setelah identitas sesi ditentukan.

![ERD Sesi wali](docs/erd/portal.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `portal_session.user_id` | `user.id` | 1 | 0..N | FK |
| `parents.user_id` | `user.id` | 1 | 0..N | LOG |

</details>

<details>
<summary><strong>Evaluasi dan tasmi’</strong> · students / tahfidz_evaluations / tahfidz_tasmi</summary>

#### Evaluasi dan tasmi’

Pisahkan evaluasi per sesi dari hasil tasmi’. Hitung masing-masing sebelum menggabungkan ringkasan agar dua evaluasi dan tiga tasmi’ tidak menghasilkan enam baris hitungan. Tabel ini lokal di HRIS. Ringkasan Portal diperoleh melalui API Tahfidz yang memiliki tabel sendiri dengan nama serupa.

![ERD Evaluasi dan tasmi’](docs/erd/tah.svg)

| Kolom anak | Kunci induk | Induk per anak | Anak per induk | Dasar |
|---|---|---|---|---|
| `tahfidz_evaluations.student_id` | `students.id` | 1 | 0..N | FK |
| `tahfidz_tasmi.student_id` | `students.id` | 1 | 0..N | FK |

</details>

### 10. API dan keamanan

Relasi inti mengikuti [skema Drizzle](src/db/schema.ts). Pada presensi, guru terjadwal dan pelaksana dapat berbeda saat ada badal. Akses API diperiksa di [server](server.ts).

| Rute | Cakupan |
| --- | --- |
| `POST /api/schedules/bulk` | Impor oleh admin |
| `POST /api/attendances` dan `POST /api/journals` | Sesi staf dan konteks pengajaran |
| `GET /api/reports/teaching` | Laporan admin per bulan dan unit |
| `GET /api/tahfidz/payroll` | Rekap Tahfidz khusus admin |

Simpan kunci integrasi dan enkripsi di server. Gunakan data simulasi untuk pengujian dan tangkapan layar.

**Kontrak jurnal.** Ambil `GET /api/journals/student-roster/:attendanceId` lebih dahulu. Pada `POST /api/journals`, kirim JSON dengan ID presensi, konteks jadwal dan tanggal, materi serta rincian kehadiran. Materi wajib setelah spasi dibuang, maksimal 500 karakter. Tujuan, catatan dan tugas masing-masing maksimal 4.000 karakter.

| Respons | Arti pada alur ini | Tindak lanjut |
|---|---|---|
| 400 | Format atau materi tidak valid | Perbaiki isian lalu simpan lagi |
| 403 | Pengguna tidak ditugaskan | Periksa penugasan atau badal |
| 409 | Jurnal dikunci atau konteks presensi berbeda | Muat ulang sesi dan periksa riwayat |
| 422 | Pemeriksaan lokasi presensi gagal | Periksa posisi dan izin lokasi |
| 503 | Konfigurasi GPS belum tersedia | Minta admin meninjau Radius Presensi |

**Contoh baca laporan** · `GET /api/reports/teaching?month=2026-11&unit=SMP&scheduleMetrics=true`. Uji hasil bersama [rumus kepatuhan](src/lib/teaching-schedule-compliance.ts) dan [tampilan rekap](src/components/MonthlyTeachingReport.tsx).

## Dokumentasi API untuk pengembang

| Layanan | Swagger UI | Ekspor OpenAPI 3.1 |
|---|---|---|
| HRIS | `/api/docs/hris` | `/api/docs/hris/openapi.json` |
| Portal Santri | `/api/docs/portal` | `/api/docs/portal/openapi.json` |
| Keuangan | `/api/docs/keuangan` | `/api/docs/keuangan/openapi.json` |

Masuk sebagai **ADMIN aktif HRIS** lalu buka halaman di domain **HRIS**. Portal dan Keuangan memakai backend ini. Akun wali atau keuangan tidak otomatis berhak membaca dokumentasi. Sesi admin dokumentasi tidak menggantikan sesi wali untuk operasi Portal. Permintaan tertentu juga memerlukan origin aplikasi yang sesuai.

**Aktivasi Coolify.** Setelah kode terpasang, tambahkan `API_DOCS_ENABLED=true` sebagai variabel runtime layanan HRIS. Terapkan perubahan kontainer. Nilai selain `true` menutup seluruh jalur dokumentasi dengan 404. Pertahankan `NODE_ENV=production` pada server.

**Ekspor.** Gunakan tombol **Unduh OpenAPI JSON** untuk mengimpor spesifikasi ke Postman. Alamat server relatif terhadap origin backend. Saat menggunakan berkas lokal, pilih origin HTTPS backend yang sesuai. Simpan berkas untuk penggunaan internal. Jangan menempelkan rahasia integrasi, data keluarga atau dokumen asli ke Swagger.

**Mode pengembangan.** Hanya `NODE_ENV=development` yang menyediakan **Try it out**. Gunakan database uji. Pembatasan peran dan origin tetap berlaku. Aset Swagger dilayani secara lokal tanpa validator daring. Menonaktifkan dokumentasi tidak mematikan API bisnis.

**Cakupan.** [Katalog rute](src/lib/api-routes.ts) memetakan metode, jalur, kategori dan cakupan akses. [Skema](src/lib/openapi.ts) merinci kontrak utama. Entri bertanda *Inventaris rute* belum memiliki kontrak lengkap untuk pembuatan klien otomatis. Saat mengubah API, perbarui keduanya. Spesifikasi dibuat saat permintaan pertama dan disimpan di memori proses.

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
