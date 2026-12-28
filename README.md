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
