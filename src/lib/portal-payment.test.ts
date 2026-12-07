import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { isPortalImage, verifySppPayment } from './portal-payment';

function fixture() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE payments (id TEXT PRIMARY KEY, student_id TEXT, billing_month TEXT, amount INTEGER, status TEXT, receipt_url TEXT, payment_date TEXT);
    CREATE TABLE finance_categories (id INTEGER PRIMARY KEY, name TEXT, type TEXT);
    CREATE TABLE finance_transactions (category_id INTEGER, amount INTEGER, date TEXT, description TEXT, reference_type TEXT, reference_id TEXT, created_at INTEGER);
    INSERT INTO payments VALUES ('TEST-BILL','TEST-STUDENT','2026-11',100,'MENUNGGU_VERIFIKASI','BAYAR_CASH',NULL);
  `);
  return db;
}
test('verifikasi SPP memakai tanggal pembukuan yang diberikan dan aman saat diulangi', () => {
  const db = fixture();
  try {
    for (let i = 0; i < 2; i++) assert.equal(verifySppPayment(db, 'TEST-BILL', '2026-12-07').status, 200);
    assert.deepEqual(db.prepare('SELECT status, payment_date FROM payments').get(), {status:'LUNAS',payment_date:'2026-12-07'});
    assert.deepEqual(db.prepare('SELECT amount,date,reference_id FROM finance_transactions').all(), [{amount:100,date:'2026-12-07',reference_id:'TEST-BILL'}]);
  } finally { db.close(); }
});
test('kegagalan jurnal pemasukan membatalkan perubahan tagihan', () => {
  const db = fixture();
  try {
    db.exec("CREATE TRIGGER reject_posting BEFORE INSERT ON finance_transactions BEGIN SELECT RAISE(ABORT, 'fixture'); END");
    assert.throws(() => verifySppPayment(db, 'TEST-BILL', '2026-12-07'));
    assert.deepEqual(db.prepare('SELECT status,payment_date FROM payments').get(), {status:'MENUNGGU_VERIFIKASI',payment_date:null});
    assert.deepEqual(db.prepare('SELECT * FROM finance_categories').all(), []);
  } finally { db.close(); }
});
test('status lunas lama tanpa catatan masuk antrean rekonsiliasi, tidak mencatat otomatis', () => {
  const db = fixture();
  try {
    db.prepare("UPDATE payments SET status='LUNAS'").run();
    assert.equal(verifySppPayment(db, 'TEST-BILL', '2026-12-07').status, 409);
    assert.deepEqual(db.prepare('SELECT * FROM finance_transactions').all(), []);
  } finally { db.close(); }
});
test('lampiran tidak menerima URL eksternal, SVG, atau isi non-gambar', () => {
  assert.equal(isPortalImage('https://example.invalid/external.jpg'), false);
  assert.equal(isPortalImage('data:image/svg+xml;base64,AAAA'), false);
  assert.equal(isPortalImage('data:image/png;base64,AAAA'), false);
  assert.equal(isPortalImage('data:image/png;base64,iVBORw0KGgo='), true);
});
