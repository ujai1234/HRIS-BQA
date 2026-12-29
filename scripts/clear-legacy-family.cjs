// Run from /app in the HRIS container. Never run automatically on deployment.
const Database = require('better-sqlite3');

const columns = [
  'phone', 'address', 'nik', 'kk_number', 'job', 'income', 'vehicle',
  'home_ownership', 'scholarship_type', 'ktp_url', 'kk_url', 'scholarship_doc_url',
];

function clearLegacy(db, apply = false) {
  // Only known legacy fields. Preserve encrypted entries even in mixed profiles.
  const legacy = col => `(typeof(${col}) = 'text' AND ${col} <> '' AND lower(substr(${col},1,4)) <> 'bqa:')`;
  const where = columns.map(legacy).join(' OR ');
  const inspect = db.prepare(`SELECT count(*) AS profiles,
    coalesce(sum(${columns.map(c => 'CAST(' + legacy(c) + ' AS INTEGER)').join(' + ')}),0) AS fields
    FROM parents WHERE ${where}`);
  if (!apply) return inspect.get();
  db.pragma('secure_delete = ON');
  return db.transaction(() => {
    const before = inspect.get();
    const assignments = columns.map(c => `${c}=CASE WHEN ${legacy(c)} THEN NULL ELSE ${c} END`);
    const result = db.prepare(`UPDATE parents SET ${assignments.join(',')} WHERE ${where}`).run();
    if (result.changes !== before.profiles || inspect.get().profiles !== 0) throw new Error();
    return {...before, remaining: 0};
  }).immediate();
}

module.exports = {clearLegacy};
if (require.main === module) {
  let db;
  try {
    const mode = process.argv[2];
    if (!process.env.DATABASE_URL || process.argv.length !== 3 || !['--check','--clear'].includes(mode)) {
      throw new Error();
    }
    db = new Database(process.env.DATABASE_URL, {fileMustExist:true, readonly:mode==='--check'});
    console.log(JSON.stringify({mode,...clearLegacy(db,mode==='--clear')}));
  } catch {
    console.error('Pembersihan belum berhasil. Periksa DATABASE_URL, skema parents dan mode --check atau --clear.');
    process.exitCode = 1;
  } finally {
    db?.close();
  }
}
