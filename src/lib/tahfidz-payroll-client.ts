import type { TahfidzPayrollItem, TahfidzPayrollSummary } from '../types';
import type { PayrollMonth } from './payroll-access';

type RosterMember = { id: string; name: string; username: string | null };
const ORIGIN = 'https://tahfidz.baitulquranalikhwan.cloud';
const numFields = ['totalSubuhHadir', 'totalMaghribHadir', 'totalSubuhIzin', 'totalMaghribIzin',
  'totalSubuhSakit', 'totalMaghribSakit', 'totalJP', 'ratePerJP', 'totalHonor'] as const;
const totals = ['totalUstadz', 'totalJP', 'totalSubuhJP', 'totalMaghribJP', 'totalHonor'] as const;
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const safeText = (v: unknown, max = 256): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const normLogin = (v: string) => v.trim().toLowerCase();

function buildRequest(config: NodeJS.ProcessEnv, status: boolean) {
  const key = config.TAHFIDZ_PAYROLL_SHARED_KEY?.trim() ?? '';
  if (!/^[\da-f]{64}$/i.test(key) || key.toLowerCase() === config.TAHFIDZ_PORTAL_SHARED_KEY?.trim().toLowerCase()) {
    throw new Error('Payroll integration key is missing, invalid, or not dedicated');
  }
  const url = new URL(config.TAHFIDZ_API_URL?.trim() || ORIGIN);
  const local = config.NODE_ENV !== 'production' && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((!local && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash ||
    !['', '/api'].includes(url.pathname.replace(/\/+$/, ''))) throw new Error('Payroll integration URL must be a trusted HTTPS origin');
  return {
    url: new URL(status ? '/api/payroll/status' : '/api/payroll', url.origin),
    init: { headers: { authorization: 'Bearer ' + key, accept: 'application/json' },
      signal: AbortSignal.timeout(status ? 2500 : 4500), redirect: 'error', cache: 'no-store' } as RequestInit
  };
}

export async function checkTahfidzPayroll(config = process.env, request = fetch) {
  const { url, init } = buildRequest(config, true);
  const res = await request(url, init);
  if (!res.ok) return false;
  const payload: unknown = await res.json();
  return object(payload) && payload.status === 'ok';
}

export async function readTahfidzPayroll(period: PayrollMonth, config = process.env, request = fetch) {
  const { url, init } = buildRequest(config, false);
  url.search = new URLSearchParams({ bulan: String(period.month), tahun: String(period.year) }).toString();
  const res = await request(url, init);
  if (!res.ok) throw new Error('Payroll integration request failed');
  return parseTahfidzPayroll(await res.json(), period);
}

// Copy only documented fields, verify the period and totals, and never trust upstream IDs.
export function parseTahfidzPayroll(value: unknown, period: PayrollMonth): TahfidzPayrollSummary {
  const reject = () => { throw new Error('Payroll integration response is invalid'); };
  if (!object(value) || value.apiStatus !== 'connected' || value.period !== period.period ||
    !safeText(value.generatedDate, 64) || !Array.isArray(value.items) || value.items.length > 10_000 ||
    !totals.every(k => count(value[k]))) throw new Error('Payroll integration response is invalid');
  const seen = new Set<string>();
  const items = value.items.map((item: unknown): TahfidzPayrollItem => {
    if (!object(item) || !safeText(item.teacherName) || !safeText(item.teacherUsername) || !safeText(item.halqah) ||
      item.period !== period.period || !Array.isArray(item.presentDates) || item.presentDates.length > 31 ||
      !item.presentDates.every((date: unknown) => typeof date === 'string' && date.startsWith(period.prefix + '-') &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date) ||
      !numFields.every(k => count(item[k]))) throw new Error('Payroll integration item is invalid');
    const login = normLogin(item.teacherUsername);
    if (seen.has(login)) reject();
    seen.add(login);
    const metrics = Object.fromEntries(numFields.map(k => [k, item[k]])) as Record<typeof numFields[number], number>;
    if (metrics.totalJP !== metrics.totalSubuhHadir + metrics.totalMaghribHadir) reject();
    return { teacherName: item.teacherName, teacherUsername: item.teacherUsername, halqah: item.halqah,
      period: period.period, presentDates: [...new Set(item.presentDates as string[])].sort(), ...metrics };
  });
  const summary = { totalUstadz: items.length, totalJP: items.reduce((sum, item) => sum + item.totalJP, 0),
    totalSubuhJP: items.reduce((sum, item) => sum + item.totalSubuhHadir, 0),
    totalMaghribJP: items.reduce((sum, item) => sum + item.totalMaghribHadir, 0),
    totalHonor: items.reduce((sum, item) => sum + item.totalHonor, 0) };
  if (totals.some(k => !count(summary[k]) || value[k] !== summary[k])) reject();
  return { period: period.period, generatedDate: value.generatedDate, ...summary, items, apiStatus: 'connected' };
}

export function linkTahfidzPayroll(summary: TahfidzPayrollSummary, roster: RosterMember[]): TahfidzPayrollSummary {
  const assignmentCounts = new Map<string, number>();
  const candidates = summary.items.map(item => {
    const byLogin = roster.filter(row => row.username && normLogin(row.username) === normLogin(item.teacherUsername));
    // Payroll must never be credited based on a name guess.
    const id = byLogin.length === 1 ? byLogin[0].id : undefined;
    if (id) assignmentCounts.set(id, (assignmentCounts.get(id) ?? 0) + 1);
    return id;
  });
  return { ...summary, items: summary.items.map((item, i) => {
    const id = candidates[i];
    return { ...item, teacherId: id && assignmentCounts.get(id) === 1 ? id : undefined };
  }) };
}
