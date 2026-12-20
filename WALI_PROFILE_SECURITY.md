# Pengamanan Profil Wali

## Perubahan akses

- Portal tetap memakai sesi wali tersendiri. Relasi santri dari TU, bukan NIS yang diketik, menentukan akses. Akun yang merujuk ke lebih dari satu profil tidak mendapat akses otomatis.
- Daftar Master Wali tidak memuat nomor identitas, kontak keluarga, atau lampiran. Admin membuka satu profil dan satu lampiran sesuai kebutuhan; jangan gunakan akun admin bersama.
- Respons profil tidak disimpan di cache. Jangan merekam isi respons, lampiran, nilai variabel rahasia, atau badan PUT ke log proxy/APM.
- Tidak ada kata sandi, kunci, atau data keluarga untuk operasi ini yang perlu ditempelkan ke chat atau repositori.

## Migrasi enkripsi keluarga (uji pemulihan dulu)

1. Pulihkan cadangan SQLite yang konsisten (termasuk transaksi WAL yang sudah committed) ke lingkungan bersih dan terisolasi. Cocokkan contoh profil dan lampiran dari sumber yang berwenang, lalu uji aplikasi sebelum menyalin data ke produksi. Pisahkan salinan investigasi dari server aplikasi.
2. Tetapkan `WALI_PROFILE_ENCRYPTION_KEY` sebagai rahasia runtime khusus HRIS: Base64 standar dari 32 bita acak yang dibuat dengan generator sistem tepercaya. Jangan gunakan kembali kunci login/API. Jangan cantumkan sebagai build arg, variabel `VITE_`, file di volume basis data, log, Git, atau secret yang juga ikut cadangan data. Simpan salinan pemulihan kunci di pengelola rahasia terpisah dengan pembatasan akses.
3. Startup dengan kunci mengubah kolom profil (NIK, KK, telepon, alamat, pekerjaan/penghasilan, kendaraan, kepemilikan rumah, beasiswa, dan 3 lampiran) menjadi ciphertext terautentikasi menggunakan AES-256-GCM Node.js. Migrasi menggunakan satu transaksi; jika terhenti atau menemukan format lama yang tidak dikenal, perubahan dibatalkan. Sediakan ruang disk untuk WAL dan jadwalkan jendela pemeliharaan. Saat enkripsi aktif, trigger SQLite menolak penulisan profil langsung dalam bentuk teks.
4. Uji restart dengan kunci yang sama; uji profil/lampiran dari Portal dan HRIS Admin serta pemutusan relasi. Setelah satu penulisan profil/lampiran fiktif, buat snapshot SQLite yang konsisten dan pulihkan ke salinan lain dengan kunci yang sesuai. Pastikan nilai tetap terbaca; tanpa kunci atau dengan kunci salah, pembacaan harus ditolak tanpa mengubah data. Tanpa kunci, instalasi lama masih menggunakan penyimpanan lamanya; bila migrasi telah terjadi, kunci hilang/salah akan mencegah aplikasi menyala, bukan membaca kembali sebagai plaintext.
5. Jangan rollback dengan menjalankan biner lama pada SQLite setelah migrasi. Gunakan pasangan snapshot/kode yang cocok dan prosedur pemulihan yang menjaga data baru; jangan mengganti kunci dengan mengubah env begitu saja. Rotasi penuh membutuhkan migrasi re-enkripsi terpisah (belum tersedia).
6. Proteksi ini bukan enkripsi seluruh SQLite atau penghapus salinan lama. DB lama, WAL, snapshot, ekspor, dokumen pada sistem lain, dan cadangan terdahulu bisa menyimpan plaintext. Gunakan volume dan cadangan terenkripsi, izin direktori khusus proses aplikasi, akses host terbatas, serta prosedur retensi dan pemulihan. Enkripsi profil tidak melindungi data dari host/aplikasi yang telah dikuasai bersama kuncinya; pulihkan ke server bersih sebelum mengonfigurasi rahasia baru.
