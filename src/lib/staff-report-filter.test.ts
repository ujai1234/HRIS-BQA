import test from 'node:test';
import assert from 'node:assert/strict';
import { isStaffDay, matchesStaffReport, operationalDivision, type StaffReportFilter } from './staff-report-filter';
test('matches displayed or current staff name, exact date, month, and division',()=>{
 const base:StaffReportFilter={name:'  ramdan ust ',month:'2026-11',date:'',division:'SARPRAS'};
 assert.equal(matchesStaffReport(base,'2026-11-30','SARPRAS','Ust. Ramdan Uji'),true);
 assert.equal(matchesStaffReport(base,'2026-12-01','SARPRAS','Ust. Ramdan Uji'),false);
 assert.equal(matchesStaffReport({...base,division:'DAPUR'},'2026-11-30','SARPRAS','Ust. Ramdan Uji'),false);
 assert.equal(matchesStaffReport({...base,date:'2026-11-25'},'2026-11-30','SARPRAS','Ust. Ramdan Uji'),false);
 assert.equal(matchesStaffReport(base,'2026-11-30','SARPRAS','Nama Lama','Ust Ramdán'),true);
 assert.equal(matchesStaffReport(base,'2026-11-31','SARPRAS','Ust. Ramdan Uji'),false);
 assert.equal(isStaffDay('2028-02-29'),true);
 assert.equal(operationalDivision('Petugas Kebersihan'),'LAINNYA');
});
