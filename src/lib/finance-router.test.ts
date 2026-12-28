import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { financeRouter } from './finance-router';

test('Finance API uses real SQLite schema for journals, billing and six-month trend', async t => {
  process.env.DATABASE_URL = ':memory:';
  const {sqliteDb: db} = await import('../db/index');
  const app = express();
  app.use(express.json(), (_req,res,next) => {
    res.locals.financeActor = 'staff';
    next();
  }, financeRouter(db, () => '2026-02-02'));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {server.close(); db.close();});
  await once(server,'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const {port} = address;
  async function send(path:string, method='GET', body?:unknown, expected=200) {
    const response = await fetch('http://127.0.0.1:'+port+path,{
      method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
    });
    assert.equal(response.status,expected,path);
    return response.json();
  }
  db.exec("INSERT INTO students(id,nis,name,gender,class_name,created_at) VALUES ('s','1','Fixture','L','A',1)");
  const bill = {billingMonth:'2026-02',amount:500};
  for (const count of [1,0]) assert.equal((await send('/spp/bulk-generate','POST',bill)).count,count);
  const [row] = await send('/spp/pending?status=BELUM_LUNAS');
  assert.ok(!('receiptUrl' in row));
  db.exec("UPDATE payments SET status='MENUNGGU_VERIFIKASI',receipt_url='BAYAR_CASH'");
  await send('/spp/'+row.id,'DELETE',undefined,409);
  for (let i=0;i<2;i++) await send('/spp/verify/'+row.id,'POST');
  const [entry] = await send('/transactions');
  assert.equal(entry.editable,0);
  await send('/transactions/'+entry.id,'DELETE',undefined,409);
  const expense = {date:'2026-02-15',type:'EXPENSE',categoryName:'Konsumsi',description:'Rapat',amount:100};
  await send('/transactions','POST',{...expense,amount:-1},400);
  const {data} = await send('/transactions','POST',expense);
  await send('/transactions/'+data.id,'PUT',{...expense,amount:200});
  const trend = await send('/trend?month=2026-02');
  assert.equal(trend.length,6);
  assert.equal(trend[0].month,'2025-09');
  assert.deepEqual(trend[5],{month:'2026-02',income:500,expense:200,balance:300});
  await send('/transactions/'+data.id,'DELETE');
  await send('/trend?month=2026-13','GET',undefined,400);
});
