import Database from 'better-sqlite3';
import { migrateFamilies } from '../src/lib/family-vault';
async function main() {
  const mode = process.argv[2];
  if (!process.env.DATABASE_URL || !['--check', '--apply'].includes(mode)) throw new Error();
  const db = new Database(process.env.DATABASE_URL, { fileMustExist: true, readonly: mode === '--check' });
  try {
    const stats = await migrateFamilies(db, mode === '--apply');
    console.log(JSON.stringify({ mode, ...stats }));
    if (stats.failed) process.exitCode = 1;
  } finally {
    db.close();
  }
}
main().catch(() => {
  console.error('Periksa mode, kunci, database dan volume privat.');
  process.exitCode = 1;
});
