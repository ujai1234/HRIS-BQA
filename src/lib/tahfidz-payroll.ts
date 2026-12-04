const DEFAULT_ORIGIN = 'https://tahfidz.baitulquranalikhwan.cloud';

export function payrollPeriod(month: unknown, year: unknown) {
  if (typeof month !== 'string' || typeof year !== 'string' ||
      !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year) ||
      Number(month) < 1 || Number(month) > 12 || Number(year) < 2000 || Number(year) > 2099) return null;
  return new URLSearchParams({ bulan: month, tahun: year });
}

export async function fetchTahfidzPayrollApi(
  path: 'status' | 'payroll',
  period?: URLSearchParams,
  config = process.env,
) {
  const key = config.TAHFIDZ_PAYROLL_API_KEY?.trim();
  if (!key || key.length < 32) throw new Error('Integrasi payroll belum dikonfigurasi');
  const origin = new URL(config.TAHFIDZ_API_URL || DEFAULT_ORIGIN);
  if (origin.username || origin.password ||
      (origin.protocol !== 'https:' && !(origin.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)))) {
    throw new Error('URL layanan tidak valid');
  }
  const url = new URL(path === 'status' ? '/api/payroll/status' : '/api/payroll', origin);
  if (period) url.search = period.toString();
  const response = await fetch(url, {
    headers: { 'x-api-key': key, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Tahfidz menolak permintaan');
  const data = await response.json();
  if (path === 'status' && data?.status !== 'ok') throw new Error('Respons status Tahfidz tidak valid');
  if (path === 'payroll' && (!Array.isArray(data?.items) || data.apiStatus !== 'connected' ||
    data.items.some((item: any) => typeof item?.teacherUsername !== 'string' ||
      typeof item?.teacherName !== 'string' || !Number.isSafeInteger(item.totalHonor) || item.totalHonor < 0))) {
    throw new Error('Respons rekap Tahfidz tidak valid');
  }
  return data;
}

const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const counters = [
  'totalSubuhHadir', 'totalMaghribHadir', 'totalSubuhIzin', 'totalMaghribIzin',
  'totalSubuhSakit', 'totalMaghribSakit', 'totalJP', 'totalHonor',
  'paidSessions', 'routineSessions', 'needsReview',
] as const;

export function mapTahfidzItems(items: any[], teachers: { id: string; username?: string | null; name: string }[]) {
  const mapped = new Map<string, any>();
  const unmapped: any[] = [];
  for (const row of items) {
    const byUsername = teachers.filter(t => t.username && normalized(t.username) === normalized(row.teacherUsername));
    const byName = teachers.filter(t => normalized(t.name) === normalized(row.teacherName));
    const teacher = byUsername.length === 1 ? byUsername[0]
      : byUsername.length === 0 && byName.length === 1 ? byName[0] : undefined;
    if (!teacher) {
      unmapped.push({ ...row, teacherId: undefined });
      continue;
    }
    const previous = mapped.get(teacher.id);
    if (!previous) {
      mapped.set(teacher.id, { ...row, teacherId: teacher.id });
      continue;
    }
    // Conflicting identities can be two aliases OR two different people. Do not
    // combine payable amounts without an administrator verifying that mapping.
    if (previous.teacherUserId != null && row.teacherUserId != null && previous.teacherUserId !== row.teacherUserId) {
      throw new Error('Identitas Tahfidz tidak cocok dengan akun HRIS');
    }
    for (const field of counters) previous[field] = (previous[field] ?? 0) + (row[field] ?? 0);
    previous.presentDates = [...new Set([...(previous.presentDates ?? []), ...(row.presentDates ?? [])])].sort();
    if (previous.ratePerJP !== row.ratePerJP) previous.ratePerJP = null;
    previous.teacherUserId ??= row.teacherUserId;
  }
  return [...mapped.values(), ...unmapped];
}
