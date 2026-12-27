import React, { useState, useEffect } from 'react';
import { getWibClock } from '../../utils/formatters';
import { isStaffAttendanceSchedule } from '../../utils/teachingActivity';
import type { KitchenMenuRecord } from '../KitchenMenuReport';
import { useHRIS } from '../../context/HRISContext';
import { Utensils, CheckCircle, Clock, MapPin, RefreshCw, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { StaffExpenseForm } from './StaffExpenseForm';
import { StaffJournalForm } from './StaffJournalForm';
import { validateAttendanceLocation, LocationValidationResult, getAccurateCurrentPosition } from '../../utils/geoUtils';

interface KitchenModuleProps {
  showJournalAndExpense?: boolean;
}

export const KitchenModule: React.FC<KitchenModuleProps> = ({ showJournalAndExpense = true }) => {
  const { currentUser, geofenceSettings, attendances, markStaffAttendanceDirect } = useHRIS();
  const todayStr = getWibClock().date;
  const existingTodayAttendance = attendances.find(a => a.teacherId === currentUser?.id && a.date === todayStr && isStaffAttendanceSchedule(a.scheduleId));

  const [isPresent, setIsPresent] = useState(false);
  const [hasClockedInToday, setHasClockedInToday] = useState(false);
  const [menuToday, setMenuToday] = useState('');
  const [menuTomorrow, setMenuTomorrow] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [menuLoading,setMenuLoading] = useState(true);
  const [menuSaving,setMenuSaving] = useState(false);
  const [menuError,setMenuError] = useState('');
  const [menuReload,setMenuReload] = useState(0);
  useEffect(()=>{
    if (!currentUser?.id) return;
    const controller = new AbortController();
    setMenuLoading(true);
    setMenuError('');
    setMenuToday(''); setMenuTomorrow(''); setIsSaved(false);
    fetch('/api/kitchen-menus?date='+encodeURIComponent(todayStr),{signal:controller.signal,cache:'no-store'})
      .then(async res=>{
        const data=await res.json().catch(()=>null);
        if (!res.ok || !Array.isArray(data)) throw new Error(data?.error || 'Menu belum bisa dimuat.');
        if (controller.signal.aborted) return;
        const saved=(data as KitchenMenuRecord[]).find(r=>r.staffId===currentUser.id);
        if (saved) { setMenuToday(saved.menuToday); setMenuTomorrow(saved.menuTomorrow); setIsSaved(true); }
      })
      .catch(err=>{if (!controller.signal.aborted) setMenuError(err.message || 'Menu belum bisa dimuat.');})
      .finally(()=>{if (!controller.signal.aborted) setMenuLoading(false);});
    return ()=>controller.abort();
  },[currentUser?.id,todayStr,menuReload]);

  // Sync with attendances from server / Ketua Sarpras
  useEffect(() => {
    if (existingTodayAttendance?.clockInTime && ['SELESAI', 'HADIR_JURNAL_KOSONG', 'HADIR'].includes(existingTodayAttendance.status)) {
      setIsPresent(true);
      setHasClockedInToday(true);
    }
  }, [existingTodayAttendance]);

  // GPS state
  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLng, setUserLng] = useState<number | null>(null);
  const [userAccuracy, setUserAccuracy] = useState<number | null>(null);
  const [isLocating, setIsLocating] = useState<boolean>(true);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [fixedAt, setFixedAt] = useState(0);
  const detectLocation = async () => {
    setFixedAt(0);
    setUserLat(null);
    setUserLng(null);
    setUserAccuracy(null);
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setGpsError('Browser atau perangkat ini tidak mendukung geolokasi GPS.');
      setIsLocating(false);
      return;
    }
    setIsLocating(true);
    setGpsError(null);
    try {
      const coords = await getAccurateCurrentPosition({
        targetAccuracyMeters: 25,
        maxWaitMs: 5000,
        timeoutMs: 12000,
        onProgress: (liveCoords, acc) => {
          setUserLat(liveCoords.latitude);
          setUserLng(liveCoords.longitude);
          setUserAccuracy(Math.round(acc));
        },
      });
      setUserLat(coords.latitude);
      setUserLng(coords.longitude);
      setUserAccuracy(coords.accuracy);
      setFixedAt(Date.now());
      setIsLocating(false);
    } catch (err: any) {
      setGpsError(err?.message || 'Izin lokasi tidak aktif atau tidak terdeteksi.');
      setIsLocating(false);
    }
  };

  useEffect(() => {
    detectLocation();
  }, [currentUser?.id]);

  const hasGps = !!fixedAt && userLat !== null && userLng !== null;
  const locationValidation: LocationValidationResult = validateAttendanceLocation(
    userLat,
    userLng,
    geofenceSettings,
    false,
    userAccuracy
  );
  
  const isGpsRequiredMissing = !hasGps || isLocating;
  const isOutsideRadius = hasGps && !locationValidation.isValid;

  const handleAbsenMasuk = async () => {
    if (hasClockedInToday) {
      toast.warning("Anda sudah melakukan absensi hari ini!");
      return;
    }
    if (fixedAt && Date.now() - fixedAt >= 60000) {
      toast.info('Memperbarui GPS. Tekan absen lagi setelah lokasi siap.');
      await detectLocation();
      return;
    }
    if (isGpsRequiredMissing) {
      toast.error("Tidak dapat absen. Pastikan GPS aktif dan terdeteksi.");
      return;
    }
    if (isOutsideRadius) {
      toast.error("Tidak dapat absen. Anda berada di luar wilayah pesantren.");
      return;
    }

    if (!currentUser?.id) return;
    const clock = getWibClock();
    const success = await markStaffAttendanceDirect(currentUser.id, 'SELESAI', clock.date, clock.time, 'Absen Masuk Mandiri (Staff Dapur)', {latitude:userLat, longitude:userLng, accuracy:userAccuracy});
    if (!success) return;

    setIsPresent(true);
    setHasClockedInToday(true);
  };

  const handleAbsenPulang = () => {
    setIsPresent(false);
    toast.info('Alhamdulillah, Absen Pulang Berhasil Tercatat');
  };

  const handleSaveMenu = async () => {
    if (menuSaving || menuLoading || !isPresent) return;
    setMenuSaving(true);
    setMenuError('');
    try {
      const res=await fetch('/api/kitchen-menus/today',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({menuToday,menuTomorrow})});
      const data=await res.json().catch(()=>null);
      if (!res.ok || data?.staffId !== currentUser?.id || data?.date !== todayStr) throw new Error(data?.error || 'Menu belum terkonfirmasi tersimpan.');
      setIsSaved(true);
      toast.success('Menu tersimpan di laporan dapur HRIS.');
    } catch (error) {
      setMenuError(error instanceof Error ? error.message : 'Menu belum tersimpan.');
    } finally { setMenuSaving(false); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Presensi Kehadiran Card */}
      <div className="lg:col-span-1 space-y-4">
        <div className="bg-white dark:bg-[#0B2B26] rounded-[16px] border border-slate-200/80 dark:border-[#163832] shadow-xs p-5">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-[#163832] text-emerald-700 dark:text-[#8EB69B] flex items-center justify-center border border-emerald-200/60 dark:border-[#0B2B26] shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-[#DAF1DE]">Presensi Dapur</h3>
            </div>
          </div>

          {/* Lokasi Status */}
          <div className="mb-4 space-y-2">
             <div className="flex items-center justify-between">
               <span className="text-xs font-medium text-slate-700 dark:text-[#8EB69B]">Lokasi Anda</span>
               <button onClick={detectLocation} className="text-[10px] flex items-center gap-1 text-[#163832] dark:text-[#8EB69B] cursor-pointer hover:underline">
                 <RefreshCw className={`w-3 h-3 ${isLocating ? 'animate-spin' : ''}`} />
                 Segarkan
               </button>
             </div>
             {isLocating ? (
               <div className="p-2 text-xs text-center text-slate-500 dark:text-[#8EB69B] bg-slate-50 dark:bg-[#163832] rounded-[8px] border border-slate-200 dark:border-[#0B2B26]">Mendeteksi GPS...</div>
             ) : gpsError || !hasGps ? (
               <div className="p-2 text-xs text-rose-600 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 rounded flex gap-2 items-start">
                 <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> 
                 <span>{gpsError || 'Lokasi tidak terdeteksi'}</span>
               </div>
             ) : isOutsideRadius ? (
               <div className="p-2 text-xs text-amber-600 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded flex gap-2 items-start">
                 <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> 
                 <span>Luar Radius ({locationValidation.distanceMeters}m dari pusat)</span>
               </div>
             ) : (
               <div className="p-2 text-xs text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 rounded flex gap-2 items-center">
                 <CheckCircle className="w-4 h-4 shrink-0" /> 
                 <span>Di Area Pesantren ({locationValidation.distanceMeters}m)</span>
               </div>
             )}
          </div>

          {!isPresent ? (
            <button 
              onClick={handleAbsenMasuk}
              disabled={isGpsRequiredMissing || isOutsideRadius || hasClockedInToday}
              className={`w-full py-2.5 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 ${
                isGpsRequiredMissing || isOutsideRadius || hasClockedInToday 
                  ? 'bg-slate-200 dark:bg-[#163832] text-slate-500 dark:text-[#8EB69B] cursor-not-allowed' 
                  : 'bg-[#163832] hover:bg-[#0B2B26] dark:bg-[#8EB69B] dark:hover:bg-[#DAF1DE] text-white dark:text-[#051F20] active:scale-95 cursor-pointer'
              }`}
            >
              <MapPin className={`w-4 h-4 ${isGpsRequiredMissing || isOutsideRadius || hasClockedInToday ? 'text-slate-400 dark:text-[#8EB69B]' : 'text-white dark:text-[#051F20]'}`} />
              <span>{hasClockedInToday ? 'Sudah Absen Hari Ini' : 'Absen Masuk'}</span>
            </button>
          ) : (
            <div className="bg-emerald-50/70 dark:bg-[#163832] border border-emerald-200 dark:border-[#0B2B26] rounded-xl p-3.5 text-center">
              <div className="mx-auto w-9 h-9 bg-emerald-100 dark:bg-[#0B2B26] rounded-full flex items-center justify-center mb-1.5">
                <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-[#8EB69B]" />
              </div>
              <h4 className="font-bold text-xs text-emerald-900 dark:text-[#DAF1DE]">Hadir Berdinas</h4>
              {existingTodayAttendance?.clockInTime && (
                <p className="text-[11px] font-mono font-bold text-emerald-700 dark:text-[#8EB69B] mt-0.5">
                  Masuk: {existingTodayAttendance.clockInTime} WIB
                </p>
              )}
              {existingTodayAttendance?.notes && (
                <p className="text-[10px] text-slate-500 dark:text-[#8EB69B]/80 mt-1 italic">
                  {existingTodayAttendance.notes}
                </p>
              )}
              <button 
                onClick={handleAbsenPulang}
                className="mt-3 w-full py-1.5 bg-white dark:bg-[#0B2B26] border border-emerald-300 dark:border-[#163832] text-emerald-800 dark:text-[#8EB69B] font-semibold rounded-lg text-xs transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-300 cursor-pointer"
              >
                Absen Pulang
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sajian Menu Card */}
      <div className="lg:col-span-2">
        <div className="bg-white dark:bg-[#0B2B26] rounded-[16px] border border-slate-200/80 dark:border-[#163832] shadow-xs p-5">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-[#163832] text-amber-600 dark:text-[#8EB69B] flex items-center justify-center border border-amber-200/60 dark:border-[#0B2B26] shrink-0">
              <Utensils className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-[#DAF1DE] text-sm">Sajian Menu Konsumsi</h3>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#8EB69B] mb-1">
                Daftar Menu Hari Ini (Pagi, Siang, Malam)
              </label>
              <textarea
                value={menuToday}
                onChange={(e) => setMenuToday(e.target.value)}
                disabled={!isPresent || menuLoading || menuSaving}
                placeholder="Contoh: Pagi: Nasi Uduk & Telur | Siang: Sayur Sop & Ayam Goreng | Malam: Soto Daging"
                className="w-full bg-slate-50 dark:bg-[#163832] border border-slate-200 dark:border-[#0B2B26] rounded-[12px] p-2.5 text-xs focus:ring-2 focus:ring-[#8EB69B] focus:border-transparent dark:text-[#DAF1DE] min-h-[75px]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#8EB69B] mb-1">
                Rencana Menu Besok / Permintaan Belanja Bahan
              </label>
              <textarea
                value={menuTomorrow}
                onChange={(e) => setMenuTomorrow(e.target.value)}
                disabled={!isPresent || menuLoading || menuSaving}
                placeholder="Contoh: Rencana: Pecel Lele, Sayur Asem | Belanja: Beras 50kg, Minyak Goreng 10L"
                className="w-full bg-slate-50 dark:bg-[#163832] border border-slate-200 dark:border-[#0B2B26] rounded-[12px] p-2.5 text-xs focus:ring-2 focus:ring-[#8EB69B] focus:border-transparent dark:text-[#DAF1DE] min-h-[75px]"
              />
            </div>

            {menuLoading && <p className="text-sm">Memuat menu tersimpan…</p>}
            {menuError && <div role="alert" className="text-sm text-rose-700 dark:text-rose-300">{menuError} {!menuToday && !menuTomorrow && <button type="button" className="underline" onClick={()=>setMenuReload(n=>n+1)}>Muat ulang</button>}</div>}
            <div className="pt-1 flex justify-end">
              <button
                onClick={handleSaveMenu}
                disabled={!isPresent || menuLoading || menuSaving || (!menuToday.trim() && !menuTomorrow.trim())}
                className="px-4 py-2 bg-[#163832] hover:bg-[#0B2B26] dark:bg-[#8EB69B] dark:hover:bg-[#DAF1DE] disabled:opacity-50 text-white dark:text-[#051F20] font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle className="w-3.5 h-3.5 text-amber-300 dark:text-[#051F20]" /> 
                <span>{menuSaving ? 'Menyimpan…' : isSaved ? 'Perbarui Menu' : 'Simpan Menu'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      
      {showJournalAndExpense && (
        <>
          <div className="lg:col-span-3">
            <StaffJournalForm category="DAPUR" />
          </div>
          <div className="lg:col-span-3">
            <StaffExpenseForm category="DAPUR" />
          </div>
        </>
      )}
    </div>
  );
};
