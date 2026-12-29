const failures = {
  missing_key: 'Kunci payroll HRIS belum tersedia atau kurang dari 32 karakter.',
  unauthorized: 'Tahfidz menolak akses. Periksa kesamaan TAHFIDZ_PAYROLL_KEY di kedua layanan.',
  upstream_unavailable: 'API Tahfidz belum siap. Periksa TAHFIDZ_PAYROLL_KEY di container API Tahfidz dan status layanannya.',
  invalid_url: 'Alamat API payroll tidak valid. Periksa TAHFIDZ_API_URL di HRIS dan rute /api/payroll.',
  invalid_response: 'Respons Tahfidz tidak sesuai. Periksa alamat API dan periode rekap.',
  timeout: 'Respons Tahfidz terlalu lama. Coba muat ulang.',
  unavailable: 'HRIS belum dapat memuat honor. Periksa koneksi ke API Tahfidz dan log layanan.',
};

export function honorMessage(status: number, reason?: unknown): string {
  if (status === 401 || status === 403) return 'Masuk kembali sebagai Admin HRIS untuk membuka rekap honor.';
  if (status === 400) return 'Periksa bulan dan tahun rekap honor.';
  return typeof reason === 'string' && Object.hasOwn(failures, reason)
    ? failures[reason as keyof typeof failures] : failures.unavailable;
}
