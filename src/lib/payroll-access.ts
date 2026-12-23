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
export function teacherDirectoryRecord(teacher: DirectoryRecord, actor: PayrollActor | null) {
  const { avatarColor, avatarUrl } = teacher;
  // The existing pre-session login uses these identifiers; no pay fields are public.
  if (!actor) {
    const { id, nip, name, role, position, unit, isActive, username } = teacher;
    return { id, nip, name, role, position, unit, isActive, username };
  }
  if (teacher.id !== actor.id && !mayManagePayroll(actor)) {
    const { nip: _nip, ...directory } = teacherPayrollIdentity(teacher);
    return { ...directory, avatarColor, avatarUrl };
  }
  const { baseSalary, hourlyRate, dailyTransport, monthlyTransport, monthlyMealAllowance, phone, username } = teacher;
  return { ...teacherPayrollIdentity(teacher), baseSalary, hourlyRate, dailyTransport,
    monthlyTransport, monthlyMealAllowance, phone, username, avatarColor, avatarUrl };
}
