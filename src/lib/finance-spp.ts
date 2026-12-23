import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

type BulkSppInput = { billingMonth: string; amount: number };

export function parseBulkSppInput(body: unknown): BulkSppInput | null {
  if (!body || typeof body !== 'object') return null;
  const { billingMonth, amount: rawAmount } = body as Record<string, unknown>;
  if (typeof billingMonth !== 'string' || billingMonth.length !== 7 || !/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(billingMonth)) return null;
  const amount = typeof rawAmount === 'string' && /^[1-9][0-9]*$/.test(rawAmount) && String(Number(rawAmount)) === rawAmount
    ? Number(rawAmount)
    : rawAmount;
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) return null;
  return { billingMonth, amount };
}

type BillingTarget = { id: string; bills: number; amount: number | null };
type BulkSppResult = { generatedCount: number; existingCount: number; reviewCount: number };

/** Returns null for an empty active roster. Existing invoices are never changed. */
export function generateMonthlySpp(
  db: Database.Database,
  { billingMonth, amount }: BulkSppInput,
  recordedBy: string
): BulkSppResult | null {
  const selectTargets = db.prepare(`
    SELECT s.id, COALESCE(p.bills, 0) AS bills, p.amount
    FROM students s
    LEFT JOIN (
      SELECT student_id, COUNT(*) AS bills, MIN(amount) AS amount
      FROM payments WHERE billing_month = ? GROUP BY student_id
    ) p ON p.student_id = s.id
    WHERE s.status = 'AKTIF'
  `);
  const insertBill = db.prepare(`
    INSERT INTO payments (id, student_id, billing_month, amount, status, recorded_by, created_at)
    VALUES (?, ?, ?, ?, 'BELUM_LUNAS', ?, ?)
  `);

  // The write lock starts before the roster/read check, across concurrent
  // requests sharing this SQLite file. A failed insert rolls back the batch.
  return db.transaction(() => {
    const targets = selectTargets.all(billingMonth) as BillingTarget[];
    if (targets.length === 0) return null;
    const result = { generatedCount: 0, existingCount: 0, reviewCount: 0 };
    const createdAt = Math.floor(Date.now() / 1000);
    for (const target of targets) {
      if (target.bills > 0) {
        result.existingCount++;
        if (target.bills > 1 || target.amount !== amount) result.reviewCount++;
      } else {
        insertBill.run(`PAY-${randomUUID()}`, target.id, billingMonth, amount, recordedBy, createdAt);
        result.generatedCount++;
      }
    }
    return result;
  }).immediate();
}
