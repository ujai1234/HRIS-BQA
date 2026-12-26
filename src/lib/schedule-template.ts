import * as XLSX from 'xlsx';
import type { Teacher } from '../types';
import { SCHEDULE_HEADERS } from './schedule-input';

export const templateUnits = { SMP: 'SMP', MA: 'SMA', PESANTREN: 'Pesantren' } as const;
type Unit = keyof typeof templateUnits;
type Member = Pick<Teacher, 'id' | 'name' | 'nip' | 'unit' | 'role' | 'isActive'>;

export function scheduleWorkbook(unit: Unit, teachers: Member[], assignments: {teacherId: string; unit: string}[]) {
  const assigned = new Set(assignments.filter(s => s.unit === unit).map(s => s.teacherId));
  const members = teachers.filter(t => t.isActive && t.nip?.trim() && !t.role.startsWith('STAFF') &&
    (t.unit === unit || assigned.has(t.id))).sort((a,b) => a.name.localeCompare(b.name, 'id'));
  const book = XLSX.utils.book_new();
  const label = templateUnits[unit];
  const sheet = XLSX.utils.aoa_to_sheet([
    [...SCHEDULE_HEADERS, 'Nama Guru (referensi)'],
    ...members.map(t => [t.nip.trim(), '', '', unit, '', '', '', 1, '', '', 'REGULER', t.name]),
  ]);
  sheet['!cols'] = [20,25,18,16,15,21,22,14,18,32,30,36].map(wch => ({wch}));
  sheet['!autofilter'] = { ref: 'A1:L' + (members.length + 1) };
  XLSX.utils.book_append_sheet(book, sheet, 'Jadwal ' + label);
  const guide = XLSX.utils.aoa_to_sheet([
    ['Jadwal ' + label + ' • kode unit ' + unit],
    ['Isi mapel, kelas, hari, jam mulai dan selesai (HH:mm). Reguler 1 JP = 60 menit.'],
    ['Salin baris untuk menambah sesi. Baris bawaan yang belum diisi akan dilewati.'],
    ['Guru lintas unit dapat ditambahkan dengan NIP aktif. Gunakan format teks agar nol di depan tetap ada.'],
    ['Nama hanya referensi. HRIS mencocokkan NIP. Maksimal 1.000 jadwal per impor.'],
    [], ['NIP', 'Nama guru'], ...members.map(t => [t.nip.trim(), t.name]),
  ]);
  guide['!cols'] = [{ wch: 104 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(book, guide, 'Panduan dan NIP');
  return book;
}
