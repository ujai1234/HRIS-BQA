import React, { useState, useRef } from 'react';
import { 
  UploadCloud, 
  Download, 
  FileSpreadsheet, 
  AlertCircle, 
  CheckCircle2, 
  X, 
  Info,
  Calendar
} from 'lucide-react';
import { useHRIS, type SemesterPreview } from '../context/HRISContext';
import { wibScheduleDate, validScheduleDate } from '../lib/schedule-effective';
import { ClassSchedule, UnitType, DayOfWeek, ScheduleType } from '../types';
import * as XLSX from 'xlsx';

import { parseScheduleSheet, SCHEDULE_HEADERS } from '../lib/schedule-input';

import { isAcademicUnit } from '../utils/teachingActivity';

interface BulkScheduleUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ParsedScheduleRow {
  rowNum: number;
  nip: string; // Used to find teacherId
  teacherName?: string;
  teacherId?: string;
  subject: string;
  className: string;
  unit: UnitType;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  hours: number;
  room: string;
  customRate?: number | null;
  scheduleType?: ScheduleType;
  isValid: boolean;
  errors: string[];
}

export const BulkScheduleUploadModal: React.FC<BulkScheduleUploadModalProps> = ({ isOpen, onClose }) => {
  const { teachers, addSchedulesBulk, previewSemester, activateSemester } = useHRIS();

  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedScheduleRow[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successCount, setSuccessCount] = useState<number | null>(null);
  const [semester, setSemester] = useState(false);
  const [unit, setUnit] = useState('SMP');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [confirmedComplete, setConfirmedComplete] = useState(false);
  const [preview, setPreview] = useState<SemesterPreview | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fileVersion = useRef(0);
  if (!isOpen) return null;

  const handleDownloadTemplate = () => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([SCHEDULE_HEADERS, ['']]);
    sheet.A2.z = '@';
    sheet['!cols'] = [18,24,20,14,14,17,17,12,18,23,20].map(wch=>({wch}));
    XLSX.utils.book_append_sheet(workbook, sheet, 'Jadwal');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Isi lembar Jadwal mulai baris 2. Gunakan NIP terdaftar.'],
      ['Pilih unit SMP, MA, atau PESANTREN. Isi jam HH:mm, 1 JP = 60 menit, dan REGULER.'],
      ['Semester baru: buat satu daftar lengkap REGULER per unit, termasuk pelajaran yang tetap. Simpan sebagai draf sampai tanggal berlaku disetujui TU.'],
      ['Di HRIS pilih Ganti Jadwal Semester, lalu periksa jadwal tetap, baru, dan berakhir. Jangan sunting atau hapus jadwal lama.'],
      ['Untuk Tambah Sebagian: isi hanya penambahan. Baris yang tidak ditulis tidak akan diakhiri.'],
      ['Format kolom NIP sebagai Teks sebelum mengisi, agar angka nol di awal tidak hilang.']
    ]), 'Panduan');
    XLSX.writeFile(workbook, 'Template_Impor_Jadwal_Baku_HRIS_BQA.xlsx');
  };

  const parseCSVLine = (line: string, delimiter: string): string[] => {
    const result: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += char;
      }
    }
    result.push(cur.trim());
    return result;
  };

  const processRawMatrix = (rows: unknown[][]) => {
    try {
      const parsed = parseScheduleSheet(rows, teachers.filter(t => t.role !== 'STAFF'), []);
      setParsedRows(parsed);
      if (!parsed.length) setErrorMessage('Belum ada jadwal di lembar pertama. Isi mulai baris 2.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membaca jadwal.');
    }
  };

  const processFile = (file: File) => {
    if (isProcessing) return;
    const version = ++fileVersion.current;
    setErrorMessage(null);
    setParsedRows([]);
    setPreview(null);
    setSuccessCount(null);
    setFileName(file.name);

    const isExcel = /\.xlsx?$/i.test(file.name);

    if (isExcel) {
      const reader = new FileReader();
      reader.onerror = () => { if (version === fileVersion.current) setErrorMessage('Berkas tidak dapat dibaca.'); };
      reader.onload = (e) => {
        if (version !== fileVersion.current) return;
        try {
          const buffer = e.target?.result as ArrayBuffer;
          const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
          const firstSheet = workbook.Sheets.Jadwal ?? workbook.Sheets[workbook.SheetNames[0]];
          const sheetData: any[][] = XLSX.utils.sheet_to_json(firstSheet, { header: 1, raw: true, defval: '' });
          processRawMatrix(sheetData);
        } catch (err) {
          console.error('Error parsing Excel:', err);
          setErrorMessage('Format berkas Excel tidak valid atau rusak.');
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onerror = () => { if (version === fileVersion.current) setErrorMessage('Berkas tidak dapat dibaca.'); };
      reader.onload = (e) => {
        if (version !== fileVersion.current) return;
        try {
          const text = e.target?.result as string;
          if (!text) {
            setErrorMessage('Berkas kosong atau tidak dapat dibaca.');
            return;
          }

          const lines = text.split(/\r\n|\n|\r/).filter(line => line.trim().length > 0);
          if (lines.length <= 1) {
            setErrorMessage('Berkas tidak memuat data jadwal selain baris judul/header.');
            return;
          }

          const headerLine = lines[0];
          const delimiter = headerLine.includes(';') && !headerLine.includes(',') ? ';' : ',';
          const matrix = lines.map(line => parseCSVLine(line, delimiter));
          processRawMatrix(matrix);
        } catch (err) {
          console.error('Error parsing CSV:', err);
          setErrorMessage('Format berkas tidak valid atau rusak. Gunakan berkas CSV sesuai template.');
        }
      };
      reader.readAsText(file);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) processFile(e.dataTransfer.files[0]);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) processFile(e.target.files[0]);
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    const validRows = parsedRows.filter(r => r.isValid && r.teacherId);
    if (isProcessing || validRows.length === 0 || validRows.length !== parsedRows.length) return;

    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const payload: Omit<ClassSchedule, 'id'>[] = validRows.map(r => ({
        teacherId: r.teacherId!,
        subject: r.subject,
        className: r.className,
        unit: r.unit,
        dayOfWeek: r.dayOfWeek,
        startTime: r.startTime,
        endTime: r.endTime,
        hours: r.hours,
        room: r.room,
        customRate: r.customRate || null,
        scheduleType: r.scheduleType || 'REGULER'
      }));

      if (semester) {
        if (!validScheduleDate(effectiveDate) || effectiveDate <= wibScheduleDate() || !confirmedComplete) {
          throw new Error('Pilih tanggal mulai setelah hari ini dan centang bahwa daftar sudah lengkap.');
        }
        const input = { unit, effectiveDate, rows: payload, confirmation: 'JADWAL_LENGKAP' };
        if (!preview) {
          setPreview(await previewSemester(input));
        } else {
          const result = await activateSemester({ ...input, token: preview.token });
          setSuccessCount(result.newRows.length);
          setPreview(result);
        }
      } else {
        const result = await addSchedulesBulk(payload);
        setSuccessCount(result.count);
      }
    } catch (err) {
      console.error('Failed to import schedules:', err);
      setPreview(null);
      setErrorMessage(err instanceof Error ? err.message : 'Jadwal belum berhasil disimpan.');
    } finally {
      setIsProcessing(false);
    }
  };

  const validCount = parsedRows.filter(r => r.isValid).length;
  const invalidCount = parsedRows.length - validCount;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            <div className="bg-emerald-100 dark:bg-emerald-950/50 p-2 rounded-xl text-emerald-800 dark:text-emerald-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                Impor Jadwal Pelajaran
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Unggah file Excel (.xlsx) atau CSV
              </p>
            </div>
          </div>
          <button
            disabled={isProcessing}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          
          {/* Template Download Card */}
          <div className="bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-100">Format Template Jadwal</h4>
                <p className="text-xs text-emerald-800/90 dark:text-emerald-400/90 mt-0.5">
                  Gunakan NIP Guru yang sudah terdaftar. Untuk guru yang mengajar di banyak unit (SMP, MA, & Pesantren), cukup tuliskan NIP yang sama di setiap baris jadwal kelasnya.
                </p>
              </div>
            </div>
            <button
              onClick={handleDownloadTemplate}
              className="inline-flex items-center justify-center gap-1.5 bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-slate-700 border border-emerald-300 dark:border-emerald-800 px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Template</span>
            </button>
          </div>

          <div className="space-y-2 rounded-xl border p-3 text-sm">
            <label className="block font-semibold">Cara impor
              <select value={semester ? 'semester' : 'tambahan'} disabled={isProcessing || successCount !== null}
                onChange={e => { setSemester(e.target.value === 'semester'); setPreview(null); setErrorMessage(null); }}
                className="ml-3 rounded border p-1">
                <option value="tambahan">Tambah Sebagian</option>
                <option value="semester">Ganti Jadwal Semester</option>
              </select>
            </label>
            {semester ? <>
              <p>Pakai daftar lengkap jadwal reguler dari satu unit. Jadwal yang tidak ada di daftar ini akan diusulkan berakhir mulai tanggal yang dipilih.</p>
              <label className="inline-block mr-4">Unit
                <select value={unit} disabled={isProcessing || successCount !== null} className="ml-2 rounded border p-1"
                  onChange={e => { setUnit(e.target.value); setPreview(null); setConfirmedComplete(false); }}>
                  {['SMP', 'MA', 'PESANTREN'].map(u => <option key={u}>{u}</option>)}
                </select>
              </label>
              <label>Tanggal mulai (WIB)
                <input type="date" value={effectiveDate} min={wibScheduleDate()} disabled={isProcessing || successCount !== null}
                  className="ml-2 rounded border p-1"
                  onChange={e => { setEffectiveDate(e.target.value); setPreview(null); setConfirmedComplete(false); }} />
              </label>
              <label className="block"><input type="checkbox" checked={confirmedComplete} disabled={isProcessing || successCount !== null}
                onChange={e => { setConfirmedComplete(e.target.checked); setPreview(null); }} /> Saya sudah memeriksa bahwa daftar jadwal reguler unit ini lengkap.</label>
            </> : <p>Hanya menambah jadwal. Baris yang tidak ditulis tidak akan diakhiri.</p>}
          </div>
          {preview && <div className="rounded-xl border p-3 text-xs space-y-2" aria-live="polite">
            <h4 className="font-bold">Pratinjau semester {unit}, mulai {effectiveDate}</h4>
            {([['Tetap', preview.retained], ['Baru', preview.newRows], ['Berakhir', preview.ending]] as const).map(([label, items]) =>
              <details key={label} open={label === 'Berakhir' && items.length > 0}>
                <summary className="font-semibold">{label}: {items.length}</summary>
                <ul className="ml-4 list-disc space-y-1 max-h-36 overflow-auto">
                  {items.map((row, i) => <li key={i}>{row.subject} · {row.className} · {row.dayOfWeek} {row.startTime}–{row.endTime} · {row.room} · {teachers.find(t => t.id === row.teacherId)?.name || 'Guru tidak ditemukan'}</li>)}
                </ul>
              </details>)}
            <p>Riwayat yang sudah tercatat tidak dihapus.</p>
          </div>}

          {/* Upload Drop Area */}
          {parsedRows.length === 0 ? (
            <div
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                dragActive
                  ? 'border-emerald-500 bg-emerald-50/50 scale-[0.99]'
                  : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500 hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.xlsx,.xls"
                onChange={handleFileInput}
                className="hidden"
              />
              <div className="flex flex-col items-center justify-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Pilih atau seret file Excel / CSV ke sini
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                    Pastikan format jam menggunakan HH:mm (contoh: 07:30)
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* File Info & Stats */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 font-mono truncate max-w-xs">
                    {fileName}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {validCount} Siap Impor
                  </span>
                  {invalidCount > 0 && (
                    <span className="text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {invalidCount} Perlu Dicek
                    </span>
                  )}
                  <button
                    onClick={() => {
                      setParsedRows([]);
                      setFileName(null);
                      setPreview(null);
                      setConfirmedComplete(false);
                      setSuccessCount(null);
                    }}
                    className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline font-medium text-xs ml-2 cursor-pointer"
                  >
                    Ganti Berkas
                  </button>
                </div>
              </div>

              {/* Preview Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/80 dark:bg-slate-800 sticky top-0 border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold">
                    <tr>
                      <th className="py-2 px-3 w-10 text-center">Baris</th>
                      <th className="py-2 px-3">Guru</th>
                      <th className="py-2 px-3">Mapel</th>
                      <th className="py-2 px-3">Kelas & Unit</th>
                      <th className="py-2 px-3">Waktu</th>
                      <th className="py-2 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-400">
                    {parsedRows.map((row) => (
                      <tr key={row.rowNum} className={row.isValid ? 'hover:bg-slate-50 dark:hover:bg-slate-800/30' : 'bg-rose-50/50 dark:bg-rose-950/20'}>
                        <td className="py-2 px-3 text-center text-slate-400 dark:text-slate-500 font-mono">
                          {row.rowNum}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-200">{row.teacherName || 'Tidak Ditemukan'}</div>
                          <div className="text-[10px] font-mono text-slate-500">{row.nip}</div>
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-800 dark:text-slate-300">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{row.subject}</span>
                            {row.scheduleType === 'UTS' && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-300">
                                UTS
                              </span>
                            )}
                            {row.scheduleType === 'UAS' && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300 border border-purple-300">
                                UAS
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-semibold">{row.className}</span> ({row.unit})
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium">{row.dayOfWeek}</div>
                          <div className="text-[10px] text-slate-500">{row.startTime} - {row.endTime} ({row.hours} JP)</div>
                        </td>
                        <td className="py-2 px-3 text-center">
                          {row.isValid ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                              <CheckCircle2 className="w-3 h-3" /> Valid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-800" title={row.errors.join(', ')}>
                              <AlertCircle className="w-3 h-3" /> {row.errors.join('; ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-xl p-3 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successCount !== null && (
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-xl p-3 flex items-center gap-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{semester ? 'Perubahan semester tersimpan sesuai tanggal mulai.' : `Berhasil mengimpor ${successCount} jadwal pelajaran baru.`}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/50">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {successCount === null ? 'Batal' : 'Tutup'}
          </button>

          <div className="flex items-center gap-2">
            {parsedRows.length > 0 && (
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={isProcessing || validCount === 0 || invalidCount > 0 || successCount !== null || (semester && (!confirmedComplete || !effectiveDate))}
                className={`inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl text-white text-xs font-semibold transition-all shadow-2xs cursor-pointer ${
                  validCount > 0 && invalidCount === 0 && !isProcessing && successCount === null
                    ? 'bg-emerald-700 hover:bg-emerald-800 shadow-emerald-700/20'
                    : 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed text-slate-500 dark:text-slate-400'
                }`}
              >
                {isProcessing ? (
                  <span>Menyimpan Jadwal...</span>
                ) : successCount !== null ? (
                  <span>Selesai!</span>
                ) : (
                  <>
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{semester ? (preview ? 'Aktifkan sesuai tanggal' : 'Periksa pratinjau semester') : `Konfirmasi Impor (${validCount} Jadwal)`}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
