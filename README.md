# HRIS BQA

Aplikasi kepegawaian, jadwal, presensi dan layanan integrasi BQA.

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
