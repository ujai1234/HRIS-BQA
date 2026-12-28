# Data akademik di Portal Wali

Rilis HRIS sebelum Portal Wali. Tidak ada kunci integrasi tambahan. Portal hanya meminta data dengan sesi wali yang sah dan relasi santri yang masih aktif.

| Bagian Portal | Sumber di HRIS | Cara membaca |
| --- | --- | --- |
| Kehadiran Santri | Jurnal KBM → status per santri | Rekap sesuai bulan WIB. Pembagi adalah sesi yang punya status sah, bukan hari atau seluruh jadwal. Total manual tanpa daftar nama tidak masuk Portal. Belum tercatat bukan Alpa. |
| Rapor Mini | Akademik → penilaian/tugas → nilai santri | Daftar hasil penilaian yang tersimpan, bukan rapor semester resmi. Nilai kosong tidak muncul sebagai 0. |
| Buku Penghubung | Catatan Santri → tampilkan ke wali | Hanya catatan yang diterbitkan. Catatan lama tetap tersimpan dan ditinjau dahulu sebelum diterbitkan. Tidak mengirim WhatsApp otomatis. |

Sebelum rilis, cadangkan database HRIS dengan prosedur yang biasa digunakan. Jangan menimpa atau menghitung ulang presensi lama dari perkiraan. Untuk cek produksi, gunakan akun uji dan data fiktif yang disetujui: cek periode yang dipilih, nilai 0 yang benar-benar tersimpan, perbedaan catatan internal dan publik, serta pencabutan akses di Master Wali.
