import type { Database } from 'better-sqlite3';

export function isPortalImage(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1_800_000) return false;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) return false;
  const header = Buffer.from(match[2].slice(0, 16), 'base64');
  if (match[1] === 'jpeg') return header.subarray(0, 3).equals(Buffer.from([255,216,255]));
  if (match[1] === 'png') return header.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  return header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP';
}

type Result = {status: 200} | {status: 404 | 409, error: string};
export function verifySppPayment(db: Database, id: string, transactionDate: string): Result {
  return db.transaction((): Result => {
    const bill = db.prepare('SELECT id, student_id, billing_month, amount, status, receipt_url FROM payments WHERE id = ?').get(id) as
      {id: string; student_id: string; billing_month: string; amount: number; status: string; receipt_url: string} | undefined;
    if (!bill) return {status: 404, error: 'Tagihan tidak ditemukan.'};
    const income = db.prepare(`
      SELECT t.amount FROM finance_transactions t JOIN finance_categories c ON c.id = t.category_id
      WHERE c.name = 'Pemasukan SPP' AND c.type = 'INCOME'
        AND t.reference_type = 'SANTRI' AND t.reference_id = ?
    `).all(id) as {amount: number}[];
    if (bill.status === 'LUNAS' && income.length === 1 && income[0].amount === bill.amount) return {status: 200};
    if (income.length || bill.status === 'LUNAS') {
      return {status: 409, error: 'Tagihan ini perlu direkonsiliasi oleh bendahara.'};
    }
    if (bill.status !== 'MENUNGGU_VERIFIKASI' || !bill.receipt_url || !Number.isSafeInteger(bill.amount) || bill.amount <= 0) {
      return {status: 409, error: 'Tagihan belum siap diverifikasi.'};
    }
    let category = (db.prepare("SELECT id FROM finance_categories WHERE name = 'Pemasukan SPP' AND type = 'INCOME' ORDER BY id LIMIT 1").get() as {id: number} | undefined)?.id;
    if (!category) category = Number(db.prepare("INSERT INTO finance_categories (name, type) VALUES ('Pemasukan SPP', 'INCOME')").run().lastInsertRowid);
    db.prepare(`INSERT INTO finance_transactions
      (category_id, amount, date, description, reference_type, reference_id, created_at)
      VALUES (?, ?, ?, ?, 'SANTRI', ?, ?)`).run(category, bill.amount, transactionDate,
        `Pembayaran SPP ${bill.billing_month} (${bill.student_id})`, bill.id, Math.floor(Date.now() / 1000));
    db.prepare("UPDATE payments SET status = 'LUNAS', payment_date = ? WHERE id = ?").run(transactionDate, bill.id);
    return {status: 200};
  }).immediate();
}
