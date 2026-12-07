import { getWibClock } from '../../utils/formatters';
import React, { useState, useRef } from 'react';
import { useHRIS } from '../../context/HRISContext';
import { PenTool, Plus, BookOpen, Clock, ListChecks, Image as ImageIcon, X } from 'lucide-react';
import { toast } from 'sonner';
import { compressImage } from '../../utils/imageUtils';

interface StaffJournalFormProps {
  category: 'SARPRAS' | 'DAPUR';
}

export const StaffJournalForm: React.FC<StaffJournalFormProps> = ({ category }) => {
  const { currentUser, staffJournals, addStaffJournal } = useHRIS();
  
  const [taskToday, setTaskToday] = useState('');
  const [taskTomorrow, setTaskTomorrow] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [saving,setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Filter journals for today and current user
  const todayJournals = staffJournals.filter(
    j => j.staffId === currentUser?.id && j.date === getWibClock().date && j.category === category
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Ukuran file maksimal 5MB');
      return;
    }

    try {
      const compressedBase64 = await compressImage(file, 800, 800, 0.7);
      setPhotoUrl(compressedBase64);
    } catch (error) {
      console.error('Failed to compress image:', error);
      toast.error('Gagal memproses gambar');
    }
  };

  const removeImage = () => {
    setPhotoUrl('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!taskToday.trim() || !taskTomorrow.trim()) {
      toast.error('Mohon lengkapi laporan hari ini dan rencana besok');
      return;
    }

    if (currentUser?.id) {
      setSaving(true);
      const saved = await addStaffJournal({
        date: getWibClock().date,
        category,
        taskToday,
        taskTomorrow,
        staffId: currentUser.id,
        staffName: currentUser.name,
        photoUrl,
      });
      
      setSaving(false);
      if (!saved) return;
      toast.success('Jurnal harian berhasil dicatat');
      setTaskToday('');
      setTaskTomorrow('');
      removeImage();
    }
  };

  return (
    <div className="bg-white dark:bg-[#0B2B26] rounded-[16px] border border-slate-200/80 dark:border-[#163832] shadow-xs p-5">
      <div className="flex items-center gap-3 mb-5">
        <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-[#163832] text-blue-600 dark:text-[#8EB69B] flex items-center justify-center border border-blue-200/60 dark:border-[#0B2B26] shrink-0">
          <PenTool className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-slate-900 dark:text-[#DAF1DE] text-sm">Jurnal Pekerjaan Harian</h3>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Form Jurnal */}
        <div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-[#8EB69B] mb-1">
                {category === 'DAPUR' ? 'Menu / Pekerjaan Hari Ini' : 'Pekerjaan Hari Ini'}
              </label>
              <textarea
                value={taskToday}
                onChange={(e) => setTaskToday(e.target.value)}
                placeholder={category === 'DAPUR' ? "Contoh: Masak nasi 10kg, Sayur sop, Ayam goreng" : "Contoh: Perbaikan AC kelas 7A, ganti lampu asrama"}
                className="w-full bg-slate-50 dark:bg-[#163832] border border-slate-200 dark:border-[#0B2B26] rounded-[12px] p-3 text-sm focus:ring-2 focus:ring-[#8EB69B] focus:border-transparent dark:text-[#DAF1DE] min-h-[80px]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-[#8EB69B] mb-1">
                {category === 'DAPUR' ? 'Rencana Menu / Pekerjaan Besok' : 'Rencana Pekerjaan Besok'}
              </label>
              <textarea
                value={taskTomorrow}
                onChange={(e) => setTaskTomorrow(e.target.value)}
                placeholder={category === 'DAPUR' ? "Contoh: Menu besok: Nasi uduk, Telur balado" : "Contoh: Pengecatan pagar depan, Cek air tandon"}
                className="w-full bg-slate-50 dark:bg-[#163832] border border-slate-200 dark:border-[#0B2B26] rounded-[12px] p-3 text-sm focus:ring-2 focus:ring-[#8EB69B] focus:border-transparent dark:text-[#DAF1DE] min-h-[80px]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-[#8EB69B] mb-1">
                Unggah Lampiran Foto (Opsional)
              </label>
              {!photoUrl ? (
                <div 
                  className="border-2 border-dashed border-slate-300 dark:border-[#0B2B26] rounded-[12px] p-4 flex flex-col items-center justify-center bg-slate-50 dark:bg-[#163832] hover:bg-slate-100 dark:hover:bg-[#0B2B26] transition-colors cursor-pointer"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImageIcon className="w-6 h-6 text-slate-400 dark:text-[#8EB69B] mb-2" />
                  <span className="text-xs text-slate-500 dark:text-[#8EB69B]">Klik untuk memilih foto (Max: 5MB)</span>
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    ref={fileInputRef}
                    onChange={handleFileChange}
                  />
                </div>
              ) : (
                <div className="relative rounded-[12px] border border-slate-200 dark:border-[#0B2B26] overflow-hidden bg-slate-100 dark:bg-[#163832] aspect-video flex items-center justify-center">
                  <img src={photoUrl} alt="Preview Foto" className="max-h-full max-w-full object-contain" />
                  <button
                    type="button"
                    onClick={removeImage}
                    className="absolute top-2 right-2 p-1.5 bg-rose-500 text-white rounded-lg hover:bg-rose-600 transition-colors shadow-sm"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
            
            <button
              type="submit" disabled={saving}
              className="w-full py-2.5 bg-[#163832] hover:bg-[#0B2B26] dark:bg-[#8EB69B] dark:hover:bg-[#DAF1DE] text-white dark:text-[#051F20] font-medium rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Simpan Jurnal
            </button>
          </form>
        </div>

        {/* Riwayat Hari Ini */}
        <div>
          <h4 className="text-sm font-medium text-slate-700 dark:text-[#8EB69B] mb-3 border-b border-slate-100 dark:border-[#163832] pb-2">
            Riwayat Jurnal Hari Ini
          </h4>
          
          <div className="space-y-3 max-h-[38rem] overflow-y-auto pr-2">
            {todayJournals.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-[#8EB69B] text-center py-4 italic">Belum ada jurnal hari ini</p>
            ) : (
              todayJournals.map(journal => (
                <div key={journal.id} className="bg-slate-50 dark:bg-[#163832] p-4 rounded-[12px] border border-slate-100 dark:border-[#0B2B26] space-y-3">
                  <div>
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#8EB69B] mb-1">
                      <ListChecks className="w-3.5 h-3.5 text-blue-500 dark:text-[#DAF1DE]" /> Hari Ini:
                    </span>
                    <p className="text-sm text-slate-600 dark:text-[#DAF1DE] bg-white dark:bg-[#0B2B26] p-2 rounded-lg border border-slate-100 dark:border-[#163832]">
                      {journal.taskToday}
                    </p>
                  </div>
                  <div>
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#8EB69B] mb-1">
                      <Clock className="w-3.5 h-3.5 text-amber-500 dark:text-[#DAF1DE]" /> Rencana Besok:
                    </span>
                    <p className="text-sm text-slate-600 dark:text-[#DAF1DE] bg-white dark:bg-[#0B2B26] p-2 rounded-lg border border-slate-100 dark:border-[#163832]">
                      {journal.taskTomorrow}
                    </p>
                  </div>
                  {journal.photoUrl && (
                    <div className="mt-2 relative rounded-lg overflow-hidden border border-slate-200 dark:border-[#163832]">
                      <img src={journal.photoUrl} alt="Foto Jurnal" className="w-full h-auto max-h-48 object-cover" />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
