# Rilis HRIS: jadwal semester dan kontrol data

## Sebelum menyentuh produksi

1. Pulihkan di lingkungan terpisah pada host yang tepercaya. Jika ada investigasi insiden, simpan snapshot dan log aslinya terpisah; jangan menjalankan migrasi atau proses pembersihan pada barang bukti.
2. Pastikan cadangan SQLite konsisten. Untuk database WAL, gunakan snapshot SQLite yang konsisten atau backup yang dikoordinasikan, bukan menyalin file utama saja ketika aplikasi menulis. Uji restore file pada salinan, periksa integritas dan relasi, lalu bandingkan dengan catatan terbaru yang sudah diketahui. Periksa lampiran dan file aplikasi secara terpisah.
3. Siapkan enkripsi volume/penyimpanan dan cadangan, buat kunci layanan di host bersih, cabut sesi/kredensial lama sesuai hasil penanganan insiden. Jangan memasukkan kunci ke Git, spreadsheet, tiket dukungan, atau log. Batasi akses operator ke direktori dan backup.
4. Mulai dengan satu unit dan tanggal mulai yang disahkan TU. Cocokkan ekspor KBM dan payroll Desember sebelum/sesudah uji (per pegawai: JP terjadwal, JP mengajar, honor, potongan, total bersih; termasuk badal dan jurnal kosong). Uji tanggal terakhir jadwal lama dan pertama jadwal baru serta pengingat dalam mode tanpa pengiriman.
5. Jangan lanjut apabila salah satu bukti belum lengkap. Data/jadwal yang memiliki riwayat tidak boleh dihapus. Bedakan bentrok dari kelas yang benar-benar berbeda.

## Kredensial

- Password akun menggunakan `hashPassword` Better Auth, bukan hash untuk seluruh file database. Trigger mencegah pengisian kolom password lama dan menolak bentuk yang tidak sesuai dengan format hash dari adapter Node yang dipakai saat ini. Uji ulang kontrak format saat memperbarui Better Auth.
- Migrasi mengosongkan `teachers.password` yang tidak dipakai login dan password kredensial yang bukan format adapter. Hash yang valid tidak berubah. Nilai tidak pernah ditulis ke log; jumlah baris saja. Lakukan reset akun yang dibutuhkan melalui admin di host bersih; jangan mengaktifkan ulang password lama.
- `secure_delete` dan izin file hanya bagian dari pengamanan. Itu tidak mengenkripsi SQLite dan tidak menghapus salinan lama dalam backup, snapshot atau WAL yang sudah disalin. Perlakukan backup lama sebagai rahasia.
- SQLite memakai trigger, indeks, dan fungsi transaksi server dengan transaksi `IMMEDIATE`; SQLite bukan mesin yang menyediakan `CREATE PROCEDURE` seperti MySQL. Aturan mutasi penting dijalankan di server dan database.

Rujukan: [SQLite backup](https://www.sqlite.org/backup.html), [SQLite WAL](https://www.sqlite.org/wal.html), [SQLite triggers](https://www.sqlite.org/lang_createtrigger.html).
