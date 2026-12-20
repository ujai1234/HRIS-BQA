import type { ClassSchedule, Teacher } from '../types';

export const SCHEDULE_HEADERS = [
  'NIP Guru', 'Mata Pelajaran', 'Kelas', 'Unit', 'Hari', 'Jam Mulai (HH:mm)',
  'Jam Selesai (HH:mm)', 'Jumlah JP', 'Ruangan', 'Honor Per Sesi / Ekskul (Opsional)',
  'Tipe Jadwal (REGULER / UTS / UAS)',
];
const units = ['SMP', 'MA', 'PESANTREN'];
const days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Ahad'];
const types = ['REGULER', 'UTS', 'UAS'];
export type ScheduleInput = Omit<ClassSchedule, 'id'>;
export const cleanScheduleText = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
const keyText = (value: unknown) => cleanScheduleText(value).toUpperCase().replace(/\s+/g, ' ');
export const lessonKey = (s: Pick<ClassSchedule,'teacherId'|'subject'|'className'|'unit'|'dayOfWeek'|'startTime'|'endTime'|'scheduleType'>) => JSON.stringify(
 [s.teacherId,s.subject,s.className,s.unit,s.dayOfWeek,s.startTime,s.endTime,s.scheduleType || 'REGULER'].map(keyText)
);
export function clockMinutes(text: string) {
 const m = /^(\d{1,2}):([0-5]\d)(?::00)?$/.exec(text);
 return m && Number(m[1]) < 24 ? Number(m[1])*60 + Number(m[2]) : null;
}
export function addLessonHour(text: string) {
 const min = clockMinutes(text);
 return min === null || min + 60 >= 1440 ? '' : asClock(min + 60);
}
function asClock(min: number) { return [Math.floor(min/60), min%60].map(v=>String(v).padStart(2,'0')).join(':'); }
function normalizeClock(value: unknown) {
 const min = typeof value === 'number' ? Math.round(value * 1440) : clockMinutes(cleanScheduleText(value));
 return min !== null && min >= 0 && min < 1440 ? asClock(min) : '';
}
export function validateSchedule(input: Record<string,unknown>) {
 const errors: string[] = [];
 const teacherId = cleanScheduleText(input.teacherId), subject = cleanScheduleText(input.subject);
 const className = cleanScheduleText(input.className), room = cleanScheduleText(input.room);
 const unit = keyText(input.unit);
 const rawDay = keyText(input.dayOfWeek).replace(/['’`]/g, '');
 const dayOfWeek = days.find(d=>d.toUpperCase()===rawDay) || (rawDay==='MINGGU'?'Ahad':'');
 const scheduleType = keyText(input.scheduleType);
 const startTime = normalizeClock(input.startTime), endTime = normalizeClock(input.endTime);
 const start = clockMinutes(startTime), end = clockMinutes(endTime);
 const hoursText = cleanScheduleText(input.hours);
 const hours = /^\d+$/.test(hoursText) ? Number(hoursText) : 0;
 const rateText = cleanScheduleText(input.customRate);
 const rateNumber = /^\d+$/.test(rateText) ? Number(rateText) : NaN;
 const customRate = !rateText ? null : rateNumber;
 if (!teacherId) errors.push('Guru belum dipilih atau NIP tidak ditemukan');
 if (!subject) errors.push('Mata pelajaran wajib diisi');
 if (!className) errors.push('Kelas wajib diisi');
 if (!units.includes(unit)) errors.push('Unit harus SMP, MA, atau PESANTREN');
 if (!dayOfWeek) errors.push('Hari tidak valid');
 if (start === null || end === null) errors.push('Jam wajib diisi dengan format HH:mm');
 else if (end <= start) errors.push('Jam selesai harus setelah jam mulai');
 else if (scheduleType === 'REGULER' && end - start !== 60) errors.push('KBM reguler harus 60 menit');
 if (hours !== 1) errors.push('Setiap slot jadwal pelajaran harus 1 JP');
 if (!types.includes(scheduleType)) errors.push('Tipe jadwal tidak valid');
 if (customRate !== null && !Number.isSafeInteger(customRate)) errors.push('Honor khusus harus angka rupiah bulat (tanpa titik atau koma)');
 const data={teacherId,subject,className,unit,dayOfWeek,startTime,endTime,hours,room:room||'-',customRate,scheduleType} as ScheduleInput;
 return { data, errors };
}
type ImportTeacher = Pick<Teacher,'id'|'nip'|'name'>;
export function parseScheduleSheet(rows: unknown[][], teachers: ImportTeacher[], existing: ClassSchedule[]) {
 const header = (rows[0] || []).map(keyText);
 const baseHeader = (value = '') => value.split(' (')[0];
 if (SCHEDULE_HEADERS.some((label, i) => {
   const supplied = baseHeader(header[i]);
   // Older CSV exports may omit optional fields, but any supplied column must
   // match the expected position so a swapped honor/type field cannot be applied.
   return (i < 9 || supplied !== '') && supplied !== baseHeader(keyText(label));
 }) || header.slice(SCHEDULE_HEADERS.length).some(Boolean)) {
   throw new Error('Baris pertama harus memakai kolom template jadwal dengan urutan yang sama.');
 }
 if (rows.slice(1).some(row => row.slice(9).some((cell, i) => cleanScheduleText(cell) && !header[i + 9]))) {
   throw new Error('Ada nilai pada kolom tanpa judul. Gunakan template jadwal terbaru.');
 }
 const taken = new Set(existing.map(lessonKey));
 return rows.slice(1).flatMap((row,index)=>{
   if (!row.some(c=>cleanScheduleText(c))) return [];
   const [nip,subject,className,unit,dayOfWeek,startTime,endTime,hours,room,customRate,type]=row;
   const teacherMatches=teachers.filter(t=>keyText(t.nip) && keyText(t.nip)===keyText(nip));
   const teacher=teacherMatches.length===1?teacherMatches[0]:undefined;
   const {data,errors}=validateSchedule({teacherId:teacher?.id,subject,className,unit,dayOfWeek,startTime,endTime,hours,room,customRate,scheduleType:cleanScheduleText(type)||'REGULER'});
   if (teacherMatches.length>1) errors.push('NIP tidak unik. Periksa Data Asatidz.');
   if (!errors.length) {
     const key=lessonKey(data);
     if (taken.has(key)) errors.push('Jadwal sama sudah ada di HRIS atau tercatat dua kali di file');
     else taken.add(key);
   }
   return [{...data,rowNum:index+2,nip:cleanScheduleText(nip),teacherName:teacher?.name,isValid:errors.length===0,errors}];
 });
}
