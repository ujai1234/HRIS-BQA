# Integrasi ringkasan Tahfidz untuk Portal Wali
1. Di Coolify, buat nilai acak terpisah untuk integrasi ini dengan `openssl rand -hex 32` pada komputer pengelola tepercaya. Masukkan **nilai yang sama** ke Runtime Environment Variable `TAHFIDZ_PORTAL_SHARED_KEY` pada layanan Tahfidz dan HRIS. Jangan masukkan nilai itu ke Portal, build arg, Git, chat, atau log.
2. Di HRIS, `TAHFIDZ_PORTAL_API_URL` hanya diperlukan jika memakai alamat HTTPS yang berbeda dari `https://tahfidz.baitulquranalikhwan.cloud`. Tidak mengubah variabel integrasi honor Tahfidz.
3. Deploy berurutan: Tahfidz, HRIS, lalu Portal Wali. Akun wali hanya dapat melihat santri yang sudah terhubung di Master Wali. Cocokkan NIS berupa teks (nol di awal dipertahankan), nama lengkap, dan jenis kelamin di kedua master. Jika data tidak cocok, TU membetulkan master resmi; jangan menghubungkan berdasarkan nama mirip.
4. Uji dengan akun sementara yang disetujui dan santri fiktif: tampilkan satu evaluasi dan Tasmi’ yang benar, lalu cek akun wali lain tidak melihat santri itu. Pastikan status belum tercatat berbeda dari gangguan layanan. Portal tidak menyimpan atau menampilkan kunci.
5. Kartu jumlah juz kumulatif akan kosong jika belum tercatat. Evaluasi sesi Tahfidz menyimpan status capaian, bukan otomatis satu juz baru.

## Akun administrator HRIS
- Instalasi yang sudah memiliki akun atau pegawai tidak membuat, mereset, atau menghubungkan akun admin/keuangan ketika restart. Lanjutkan memakai akun yang sudah tercatat.
- Hanya untuk database baru yang benar-benar kosong, pengelola dapat mengisi `HRIS_BOOTSTRAP_ADMIN_EMAIL` dan `HRIS_ADMIN_BOOTSTRAP_PASSWORD` (minimal 16 karakter) sebagai Runtime Environment Variable HRIS. Hapus keduanya setelah login pertama. Akun keuangan dikelola dari Manajemen User/pegawai, bukan dibuat otomatis dari kata sandi bootstrap lama.
