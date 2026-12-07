const DEFAULT_ORIGIN = 'https://tahfidz.baitulquranalikhwan.cloud';
const SUMMARY_PATH = '/api/integrations/guardian/student-summary';
type Identity = { nis: string; name: string; gender: string };
type Evaluation = { id: string; date: string; session: string; status: string; juzCompleted: number | null };
type Tasmi = { date: string; type: string; score: number | null; predicate: string | null; passed: boolean | null };
type Week = { weekStart: string; evaluations: number; tasmi: number };
export type GuardianTahfidz = {
  source: 'tahfidz'; asOf: string; juzCompleted: number | null; lastEvaluation: Evaluation | null;
  lastTasmi: Tasmi | null; weeklyTrend: Week[]; evaluations: Evaluation[];
};
type Result = { status: 200; data: GuardianTahfidz } | { status: 409 | 503; error: string };
const SERVICE_DOWN = { status: 503, error: 'Data Tahfidz belum dapat dimuat. Coba lagi nanti.' } as const;
const NO_MATCH = { status: 409, error: 'Data santri belum cocok antara HRIS dan Tahfidz. Hubungi TU.' } as const;
const cleanText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const day = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) return false;
  const time = new Date(v + 'T00:00:00Z');
  return !isNaN(time.valueOf()) && time.toISOString().slice(0, 10) === v;
};
const actualJuz = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 30 ? v : null;
const actualCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function toSummary(value: unknown): GuardianTahfidz | null {
  if (!isObject(value) || value.source !== 'tahfidz' || !day(value.asOf)
    || !Array.isArray(value.evaluations) || value.evaluations.length > 30
    || !Array.isArray(value.weeklyTrend) || value.weeklyTrend.length !== 4) return null;
  const asOf = value.asOf;
  const evaluations = [];
  for (const row of value.evaluations) {
    if (!isObject(row) || !cleanText(row.id, 128) || !day(row.date) || row.date > asOf
      || !cleanText(row.session, 40) || !cleanText(row.status, 40)) return null;
    evaluations.push({ id: row.id, date: row.date, session: row.session, status: row.status, juzCompleted: actualJuz(row.juzCompleted) });
  }
  const weeklyTrend = [];
  for (const row of value.weeklyTrend) {
    if (!isObject(row) || !day(row.weekStart) || row.weekStart > asOf ||
      !actualCount(row.evaluations) || !actualCount(row.tasmi)) return null;
    const prev: Week | undefined = weeklyTrend.at(-1);
    if (prev && Date.parse(row.weekStart) - Date.parse(prev.weekStart) !== 7 * 86_400_000) return null;
    weeklyTrend.push({ weekStart: row.weekStart, evaluations: row.evaluations, tasmi: row.tasmi });
  }
  const tasmi = value.lastTasmi;
  let lastTasmi: Tasmi | null = null;
  if (tasmi !== null) {
    if (!isObject(tasmi) || !day(tasmi.date) || tasmi.date > asOf || !cleanText(tasmi.type, 40)) return null;
    lastTasmi = {
      date: tasmi.date, type: tasmi.type,
      score: typeof tasmi.score === 'number' && Number.isFinite(tasmi.score) && tasmi.score >= 0 && tasmi.score <= 100 ? tasmi.score : null,
      predicate: cleanText(tasmi.predicate, 80) ? tasmi.predicate : null,
      passed: typeof tasmi.passed === 'boolean' ? tasmi.passed : null,
    };
  }
  return { source: 'tahfidz', asOf, juzCompleted: actualJuz(value.juzCompleted),
    lastEvaluation: evaluations[0] ?? null, lastTasmi, weeklyTrend, evaluations };
}

export async function readGuardianTahfidz(student: Identity, config = process.env, request = fetch): Promise<Result> {
  const nis = student.nis.trim();
  const name = student.name.trim();
  if (!nis || nis.length > 40 || !name || name.length > 200 || !['L', 'P'].includes(student.gender)) return NO_MATCH;
  const key = config.TAHFIDZ_PORTAL_SHARED_KEY?.trim() ?? '';
  if (!/^[\da-f]{64}$/i.test(key)) return SERVICE_DOWN;
  try {
    const origin = new URL(config.TAHFIDZ_PORTAL_API_URL || DEFAULT_ORIGIN);
    const devLoopback = config.NODE_ENV !== 'production' && origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname);
    if ((origin.protocol !== 'https:' && !devLoopback) || origin.username || origin.password) return SERVICE_DOWN;
    const result = await request(new URL(SUMMARY_PATH, origin.origin), {
      method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ nis, name, gender: student.gender }),
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(4500),
    });
    if (result.status === 409) return NO_MATCH;
    if (!result.ok) return SERVICE_DOWN;
    const payload: unknown = await result.json();
    const data = isObject(payload) ? toSummary(payload.data) : null;
    if (!data) return SERVICE_DOWN;
    return { status: 200, data };
  } catch { return SERVICE_DOWN; }
}
