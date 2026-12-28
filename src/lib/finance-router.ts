import { Router, type ErrorRequestHandler } from 'express';
import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { isStaffDay, isStaffMonth } from './staff-report-filter';
import { verifySppPayment } from './portal-payment';

class FinanceError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function ensure(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new FinanceError(status, message);
}

function period(value: unknown) {
  ensure(typeof value === 'string' && isStaffMonth(value) && value >= '1001-01', 'Periode tidak valid.');
  return value;
}

function amount(value: unknown) {
  ensure(typeof value === 'number' && Number.isSafeInteger(value) && value > 0, 'Nominal harus berupa rupiah bulat positif.');
  return value;
}

function category(db: Database, name: unknown, type: unknown) {
  ensure(typeof name === 'string' && name.trim() && name.length <= 100, 'Kategori tidak valid.');
  ensure(type === 'INCOME' || type === 'EXPENSE', 'Jenis transaksi tidak valid.');
  ensure(name.trim().toLowerCase() !== 'pemasukan spp', 'Gunakan verifikasi SPP.', 409);
  const existing = db.prepare('SELECT id FROM finance_categories WHERE name=? COLLATE NOCASE AND type=?').get(name.trim(), type) as {id:number}|undefined;
  return existing?.id ?? Number(db.prepare('INSERT INTO finance_categories(name,type) VALUES(?,?)').run(name.trim(),type).lastInsertRowid);
}

function manualEntry(db: Database, id: string) {
  ensure(/^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)), 'ID tidak valid.');
  const row = db.prepare(`SELECT t.reference_type, c.type, c.name FROM finance_transactions t
    JOIN finance_categories c ON t.category_id=c.id WHERE t.id=?`).get(id) as
    {reference_type:string|null; type:string; name:string}|undefined;
  ensure(row, 'Transaksi tidak ditemukan.', 404);
  ensure((!row.reference_type || row.reference_type === 'MANUAL') && row.name !== 'Pemasukan SPP',
    'Jurnal otomatis tidak dapat diubah secara manual.', 409);
  return row;
}

function saveEntry(db: Database, input: Record<string,unknown>, id?: string) {
  const {date, description, categoryId, categoryName} = input;
  ensure(typeof date === 'string' && isStaffDay(date), 'Tanggal tidak valid.');
  ensure(typeof description === 'string' && description.trim() && description.length <= 1000, 'Keterangan wajib diisi, maksimal 1000 karakter.');
  const nominal = amount(input.amount);
  return db.transaction(() => {
    const previous = id ? manualEntry(db,id) : null;
    const type = input.type ?? (categoryId ? 'INCOME' : undefined);
    ensure(!previous || previous.type === type, 'Jenis transaksi tidak dapat diganti.',409);
    let key: number;
    if (categoryId != null) {
      ensure(Number.isSafeInteger(categoryId) && Number(categoryId) > 0, 'Kategori tidak valid.');
      key = Number(categoryId);
      ensure(db.prepare("SELECT 1 FROM finance_categories WHERE id=? AND type=? AND name!='Pemasukan SPP'").get(key,type),
        'Kategori tidak sesuai.');
    } else {
      ensure(type === 'EXPENSE', 'Pilih kategori pemasukan.');
      key = category(db,categoryName,type);
    }
    const values = [key, nominal, date, description.trim()];
    if (id) {
      db.prepare('UPDATE finance_transactions SET category_id=?,amount=?,date=?,description=? WHERE id=?').run(...values,id);
      return Number(id);
    }
    return Number(db.prepare(`INSERT INTO finance_transactions
      (category_id,amount,date,description,reference_type,reference_id,created_at)
      VALUES(?,?,?,?,'MANUAL','',unixepoch())`).run(...values).lastInsertRowid);
  }).immediate();
}

export function financeRouter(db: Database, today: () => string) {
  const router = Router();
  router.get('/me', (_req,res) => { res.json({role:res.locals.financeRole}); });

  router.get('/summary', (req,res) => {
    const month = req.query.month ? period(req.query.month) : null;
    const totals = db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN c.type='INCOME' THEN t.amount ELSE 0 END),0) income,
      COALESCE(SUM(CASE WHEN c.type='EXPENSE' THEN t.amount ELSE 0 END),0) expense
      FROM finance_transactions t JOIN finance_categories c ON c.id=t.category_id
      WHERE (? IS NULL OR substr(t.date,1,7)=?)`).get(month,month) as {income:number;expense:number};
    res.json({...totals,balance:totals.income-totals.expense});
  });

  router.get('/trend', (req,res) => {
    const month = period(req.query.month);
    const months = Array.from({length:6}, (_,i) => {
      const date = new Date(month+'-01T00:00:00Z');
      date.setUTCMonth(date.getUTCMonth()-5+i);
      return date.toISOString().slice(0,7);
    });
    const sums = db.prepare(`SELECT substr(t.date,1,7) month, c.type, SUM(t.amount) total
      FROM finance_transactions t JOIN finance_categories c ON c.id=t.category_id
      WHERE t.date>=? AND t.date<=? GROUP BY substr(t.date,1,7),c.type`)
      .all(months[0]+'-01',month+'-31') as {month:string;type:string;total:number}[];
    res.json(months.map(m => {
      const total = (type:string) => sums.find(row => row.month === m && row.type === type)?.total ?? 0;
      const income = total('INCOME'), expense = total('EXPENSE');
      ensure(Number.isSafeInteger(income) && Number.isSafeInteger(expense),'Total di luar batas aman.',422);
      return {month:m,income,expense,balance:income-expense};
    }));
  });

  router.get('/categories', (_req,res) => { res.json(db.prepare('SELECT id,name,type FROM finance_categories ORDER BY name').all()); });
  router.post('/categories', (req,res) => {
    const id = db.transaction(() => category(db,req.body?.name,req.body?.type)).immediate();
    res.json(db.prepare('SELECT id,name,type FROM finance_categories WHERE id=?').get(id));
  });
  router.get('/transactions', (req,res) => {
    const month = req.query.month ? period(req.query.month) : null;
    res.json(db.prepare(`SELECT t.id,t.date,t.amount,t.description,t.category_id,c.name category_name,c.type category_type,
      CASE WHEN COALESCE(t.reference_type,'') IN ('','MANUAL') AND c.name!='Pemasukan SPP' THEN 1 ELSE 0 END editable
      FROM finance_transactions t JOIN finance_categories c ON c.id=t.category_id
      WHERE (? IS NULL OR substr(t.date,1,7)=?) ORDER BY t.date DESC,t.id DESC`).all(month,month));
  });
  router.post('/transactions', (req,res) => {
    res.json({success:true,data:{id:saveEntry(db,req.body ?? {})}});
  });
  router.put('/transactions/:id', (req,res) => {
    res.json({success:true,id:saveEntry(db,req.body ?? {},req.params.id)});
  });
  router.delete('/transactions/:id', (req,res) => {
    db.transaction(() => {
      manualEntry(db,req.params.id);
      db.prepare('DELETE FROM finance_transactions WHERE id=?').run(req.params.id);
    }).immediate();
    res.json({success:true});
  });

  router.get('/spp/pending', (req,res) => {
    const month = req.query.month ? period(req.query.month) : null;
    const status = req.query.status ?? (month ? 'ALL' : 'MENUNGGU_VERIFIKASI');
    ensure(typeof status === 'string' && ['ALL','LUNAS','BELUM_LUNAS','MENUNGGU_VERIFIKASI'].includes(status),'Status tidak valid.');
    res.json(db.prepare(`SELECT p.id,s.name studentName,p.billing_month billingMonth,p.amount,p.status,
      CASE WHEN p.receipt_url='BAYAR_CASH' THEN 'BAYAR_CASH' WHEN p.receipt_url IS NOT NULL THEN 'IMAGE' END receiptType
      FROM payments p JOIN students s ON p.student_id=s.id
      WHERE (? IS NULL OR p.billing_month=?) AND (?='ALL' OR p.status=?)
      ORDER BY p.billing_month DESC,s.name`).all(month,month,status,status));
  });
  router.get('/spp/:id/receipt', (req,res) => {
    const row = db.prepare('SELECT receipt_url receiptUrl FROM payments WHERE id=?').get(req.params.id);
    ensure(row,'Tagihan tidak ditemukan.',404);
    res.json(row);
  });
  router.post('/spp/verify/:id', (req,res) => {
    const result = verifySppPayment(db,req.params.id,today());
    res.status(result.status).json(result.status === 200 ? {success:true} : {error:result.error});
  });
  router.post('/spp/bulk-generate', (req,res) => {
    const month = period(req.body?.billingMonth);
    const nominal = amount(req.body?.amount);
    const count = db.transaction(() => {
      const pending = db.prepare(`SELECT id FROM students s WHERE status='AKTIF'
        AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.student_id=s.id AND p.billing_month=?)`).all(month) as {id:string}[];
      const insert = db.prepare(`INSERT INTO payments(id,student_id,billing_month,amount,status,recorded_by,created_at)
        VALUES(?,?,?,?,'BELUM_LUNAS',?,unixepoch())`);
      for (const student of pending) insert.run(randomUUID(),student.id,month,nominal,res.locals.financeActor);
      return pending.length;
    }).immediate();
    res.json({success:true,count,generatedCount:count});
  });
  router.put('/spp/:id', (req,res) => {
    const month = period(req.body?.billingMonth);
    const nominal = amount(req.body?.amount);
    const result = db.prepare(`UPDATE payments SET amount=?,billing_month=?
      WHERE id=? AND status='BELUM_LUNAS' AND receipt_url IS NULL
      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.student_id=payments.student_id AND p.billing_month=? AND p.id!=payments.id)`)
      .run(nominal,month,req.params.id,month);
    ensure(result.changes,'Tagihan terkunci, tidak ditemukan, atau bulan sudah ditagih.',409);
    res.json({success:true});
  });
  router.delete('/spp/:id', (req,res) => {
    const result = db.prepare("DELETE FROM payments WHERE id=? AND status='BELUM_LUNAS' AND receipt_url IS NULL").run(req.params.id);
    ensure(result.changes,'Tagihan terkunci atau tidak ditemukan.',409);
    res.json({success:true});
  });

  const onError: ErrorRequestHandler = (error,req,res,_next) => {
    if (error instanceof FinanceError) return res.status(error.status).json({error:error.message});
    const code = String(error?.code ?? '');
    if (/^SQLITE_(BUSY|LOCKED)/.test(code)) return res.status(503).set('Retry-After','3').json({error:'Database sibuk. Coba lagi.'});
    console.error('Finance request failed',req.method,req.route?.path,code);
    res.status(500).json({error:'Layanan keuangan bermasalah. Periksa riwayat sebelum mencoba lagi.'});
  };
  router.use(onError);
  return router;
}
