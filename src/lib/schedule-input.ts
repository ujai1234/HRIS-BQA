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
 const unit = keyText(input.unit) === 'SMA' ? 'MA' : keyText(input.unit);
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
 if (hours < 1 || hours > 6 || (scheduleType === 'REGULER' && hours !== 1)) errors.push(scheduleType === 'REGULER'?'KBM reguler harus 1 JP':'JP harus bilangan bulat 1–6');
 if (!types.includes(scheduleType)) errors.push('Tipe jadwal tidak valid');
 if (customRate !== null && !Number.isSafeInteger(customRate)) errors.push('Honor khusus harus angka rupiah bulat (tanpa titik atau koma)');
 const data={teacherId,subject,className,unit,dayOfWeek,startTime,endTime,hours,room:room||'-',customRate,scheduleType} as ScheduleInput;
 return { data, errors };
}
// Parallel classes are allowed. A teacher or class cannot repeat a subject
// during an overlapping interval, including across two import rows.
export function lessonIndex(existing: ScheduleInput[]) {
  const slots = new Map<string, [number, number][]>();
  function add(row: ScheduleInput) {
    const start = clockMinutes(row.startTime), end = clockMinutes(row.endTime);
    if (start === null || end === null) return false;
    const day = keyText(row.dayOfWeek).replace(/['’`]/g, '').replace(/^MINGGU$/, 'AHAD');
    const keys = [['teacher', row.teacherId], ['class', row.unit, row.className]]
      .map(parts => JSON.stringify([day, row.subject, ...parts].map(keyText)));
    const conflict = keys.some(key => slots.get(key)?.some(([a,b]) => start < b && a < end));
    for (const key of keys) {
      if (!slots.has(key)) slots.set(key, []);
      slots.get(key)!.push([start,end]);
    }
    return conflict;
  }
  existing.forEach(add);
  return add;
}

type ImportTeacher = Pick<Teacher,'id'|'nip'|'name'>;
export function parseScheduleSheet(rows: unknown[][], teachers: ImportTeacher[], existing: ClassSchedule[], expectedUnit?: string, preview = false) {
 const header = (rows[0] || []).map(keyText);
 if (SCHEDULE_HEADERS.slice(0,9).some((s,i)=>header[i]?.split(' (')[0]!==keyText(s).split(' (')[0])) {
   throw new Error('Baris pertama harus memakai kolom template jadwal dengan urutan yang sama.');
 }
 const register = lessonIndex(existing);
 const insideFile = lessonIndex([]);
 const matches = new Map<string, string | null>();
 if (preview) for (const row of existing) {
   const key = lessonKey(row);
   matches.set(key, matches.has(key) ? null : row.id);
 }
 const byNip = new Map<string, ImportTeacher | null>();
 for (const t of teachers) {
   const key = keyText(t.nip);
   if (key) byNip.set(key, byNip.has(key) ? null : t);
 }
 const prefilled = header[11] === 'NAMA GURU (REFERENSI)';
 return rows.slice(1).flatMap((row,index)=>{
   if (!row.some(c=>cleanScheduleText(c))) return [];
   const [nip,subject,className,unit,dayOfWeek,startTime,endTime,hours,room,customRate,type]=row;
   if (prefilled && cleanScheduleText(nip) && cleanScheduleText(row[11]) &&
       ![subject,className,dayOfWeek,startTime,endTime,room,customRate].some(cleanScheduleText) &&
       Number(hours) === 1 && keyText(type) === 'REGULER') return [];
   const teacher = byNip.get(keyText(nip));
   const {data,errors}=validateSchedule({teacherId:teacher?.id,subject,className,unit,dayOfWeek,startTime,endTime,hours,room,customRate,scheduleType:cleanScheduleText(type)||'REGULER'});
   if (teacher === null) errors.push('NIP tidak unik. Periksa Data Asatidz.');
   if (expectedUnit && data.unit !== expectedUnit) errors.push('Unit berbeda dari template yang dipilih.');
   const existingId = matches.get(lessonKey(data));
   if (!errors.length && (insideFile(data) || (!existingId && register(data)))) errors.push('Mapel dan jam bentrok untuk guru atau kelas ini.');
   return [{...data,existingId,rowNum:index+2,nip:cleanScheduleText(nip),teacherName:teacher?.name,isValid:errors.length===0,errors}];
 });
}
