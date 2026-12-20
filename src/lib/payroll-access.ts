const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const UNITS = new Set(['ALL', 'SMP', 'MA', 'PESANTREN', 'UMUM']);
const monthPattern = /^(0?[1-9]|1[0-2])$/;
const yearPattern = /^20\d{2}$/;

export function parsePayrollMonth(month: unknown, year: unknown) {
  if (typeof month !== 'string' || !monthPattern.test(month) || typeof year !== 'string' || !yearPattern.test(year)) return null;
  const number = Number(month);
  const prefix = `${year}-${String(number).padStart(2, '0')}`;
  return { month: number, year: Number(year), prefix, period: `${MONTHS[number - 1]} ${year}` };
}

export type PayrollMonth = NonNullable<ReturnType<typeof parsePayrollMonth>>;

export function parsePayrollPeriod(query: Record<string, unknown>, now = new Date()): PayrollMonth | null {
  const hasNumeric = query.bulan !== undefined || query.tahun !== undefined;
  if (hasNumeric) return query.period === undefined ? parsePayrollMonth(query.bulan, query.tahun) : null;
  if (query.period === undefined) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', month: 'numeric', year: 'numeric' }).formatToParts(now);
    return parsePayrollMonth(parts.find(p => p.type === 'month')?.value, parts.find(p => p.type === 'year')?.value);
  }
  if (typeof query.period !== 'string' || query.period.length > 35) return null;
  const [label, year, ...tail] = query.period.trim().split(/\s+/);
  const month = MONTHS.findIndex(m => m.toLowerCase() === label.toLowerCase()) + 1;
  return tail.length === 0 ? parsePayrollMonth(String(month), year) : null;
}

export type PayrollActor = { id: string; role: string; unit: string };
export const mayManagePayroll = (actor: { role: string }) => actor.role === 'ADMIN' || actor.role === 'KEUANGAN';

export function payrollScope(actor: PayrollActor, query: Record<string, unknown>):
  | { status: 200; teacherId?: string; unit?: string }
  | { status: 400 | 403; error: string } {
  const { teacherId, unitFilter } = query;
  if ((teacherId !== undefined && (typeof teacherId !== 'string' || !/^[\w-]{1,128}$/.test(teacherId))) ||
      (unitFilter !== undefined && (typeof unitFilter !== 'string' || !UNITS.has(unitFilter)))) {
    return { status: 400, error: 'Filter pegawai atau unit tidak valid.' };
  }
  if (!mayManagePayroll(actor)) {
    if ((teacherId && teacherId !== actor.id) || (unitFilter && unitFilter !== 'ALL' && unitFilter !== actor.unit)) {
      return { status: 403, error: 'Slip gaji hanya tersedia untuk akun sendiri.' };
    }
    return { status: 200, teacherId: actor.id };
  }
  return { status: 200, teacherId: typeof teacherId === 'string' ? teacherId : undefined,
    unit: typeof unitFilter === 'string' && unitFilter !== 'ALL' ? unitFilter : undefined };
}

type TeacherIdentity = { id: string; nip: string; name: string; position: string; unit: string; role: string; isActive: boolean };
export function teacherPayrollIdentity(teacher: TeacherIdentity) {
  const { id, nip, name, position, unit, role, isActive } = teacher;
  return { id, nip, name, position, unit, role, isActive };
}

type DirectoryRecord = TeacherIdentity & {
  baseSalary: number; hourlyRate: number; dailyTransport: number;
  monthlyTransport?: number | null; monthlyMealAllowance?: number | null;
  phone?: string | null; username?: string | null; avatarColor?: string | null; avatarUrl?: string | null;
};
export function teacherDirectoryRecord(teacher: DirectoryRecord, actor: PayrollActor) {
  const { avatarColor, avatarUrl } = teacher;
  if (teacher.id !== actor.id && !mayManagePayroll(actor)) {
    const { nip: _nip, ...directory } = teacherPayrollIdentity(teacher);
    return { ...directory, avatarColor, avatarUrl };
  }
  const { baseSalary, hourlyRate, dailyTransport, monthlyTransport, monthlyMealAllowance, phone, username } = teacher;
  return { ...teacherPayrollIdentity(teacher), baseSalary, hourlyRate, dailyTransport,
    monthlyTransport, monthlyMealAllowance, phone, username, avatarColor, avatarUrl };
}

// Login aliases are resolved by the authenticated credential handler, never a public directory.
export function staffLoginEmail(emailInput: string, candidates: Array<{
  id: string; nip: string; username: string | null; role: string; isActive: boolean;
}>) {
  const email = emailInput.trim().toLowerCase();
  const suffix = '@bqa.local';
  if (!email.endsWith(suffix)) return email;
  const alias = email.slice(0, -suffix.length);
  const rank = (row: typeof candidates[number]) => {
    if (!row.isActive) return 0;
    const login = row.username?.trim().toLowerCase() ?? '';
    if (login === alias || login === email) return 3;
    if (row.nip.toLowerCase() === alias || row.id.toLowerCase() === alias) return 2;
    if ((login.includes('@') && login.split('@')[0] === alias) || (alias === 'sarpras' && row.role === 'KETUA_SARPRAS')) return 1;
    return 0;
  };
  const best = candidates.reduce((max, row) => Math.max(max, rank(row)), 0);
  if (!best) return email;
  const exact = candidates.filter(row => rank(row) === best);
  if (exact.length !== 1) return email;
  const row = exact[0];
  const login = (row.username || row.nip || row.id).trim().toLowerCase();
  return login.includes('@') ? login : login + suffix;
}
