import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Search, UserPlus, XCircle, Users, Link as LinkIcon, Trash2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useConfirm } from '../context/ConfirmContext';

const emptyParentProfile = {
  nik: '', kkNumber: '', phone: '', address: '', job: '', income: '', vehicle: '', homeOwnership: '', scholarshipType: '',
};
const documentLabels = { ktp: 'Foto KTP', kk: 'Foto Kartu Keluarga', beasiswa: 'Dokumen beasiswa' } as const;
type DocumentKind = keyof typeof documentLabels;

export const MasterParents: React.FC = () => {
  const { confirm } = useConfirm();
  const [parents, setParents] = useState<any[]>([]);
  const [feedbacks, setFeedbacks] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Main View Tab: 'parents' | 'feedbacks'
  const [mainTab, setMainTab] = useState<'parents' | 'feedbacks'>('parents');

  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'profile' | 'students'>('profile');
  const [selectedParent, setSelectedParent] = useState<any>(null);
  
  // Profile Form State
  const [profileData, setProfileData] = useState(emptyParentProfile);
  const [originalProfile, setOriginalProfile] = useState(emptyParentProfile);
  const [profileStatus, setProfileStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [availableDocs, setAvailableDocs] = useState<Partial<Record<DocumentKind, boolean>>>({});
  const [preview, setPreview] = useState<{ kind: DocumentKind; src: string }>();
  const [loadingDoc, setLoadingDoc] = useState(false);
  const detailRequests = useRef<AbortController | null>(null);
  const documentRequests = useRef<AbortController | null>(null);
  const relationRequests = useRef<AbortController | null>(null);
  const changedProfile = Object.fromEntries(Object.entries(profileData).filter(([key, value]) => value !== originalProfile[key as keyof typeof originalProfile]));

  // Relation State
  const [linkedStudents, setLinkedStudents] = useState<any[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [searchStudentQuery, setSearchStudentQuery] = useState('');
  const [isLinking, setIsLinking] = useState(false);

  const fetchParents = async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/parents', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setParents(data);
      }
    } catch (error) {
      toast.error('Gagal memuat data wali santri');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchFeedbacks = async () => {
    try {
      const res = await fetch('/api/parent-feedbacks');
      if (res.ok) {
        const data = await res.json();
        if (data.data) setFeedbacks(data.data);
      }
    } catch (e) {
      console.error(e);
    }
  };


  const [replyText, setReplyText] = useState<{ [key: string]: string }>({});
  const [isReplying, setIsReplying] = useState<{ [key: string]: boolean }>({});

  const handleReplyFeedback = async (id: string) => {
    if (!replyText[id]?.trim()) {
      toast.error('Balasan tidak boleh kosong');
      return;
    }
    setIsReplying(prev => ({ ...prev, [id]: true }));
    try {
      const res = await fetch(`/api/parent-feedbacks/${id}/reply`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminResponse: replyText[id] })
      });
      if (res.ok) {
        toast.success('Balasan berhasil dikirim');
        setReplyText(prev => ({ ...prev, [id]: '' }));
        fetchFeedbacks();
      } else {
        toast.error('Gagal mengirim balasan');
      }
    } catch (e) {
      toast.error('Terjadi kesalahan jaringan');
    } finally {
      setIsReplying(prev => ({ ...prev, [id]: false }));
    }
  };

  const fetchAllStudents = async () => {
    try {
      const res = await fetch('/api/students?scope=guardian-link', { cache: 'no-store' });
      if (res.ok) {
        setAllStudents(await res.json());
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchLinkedStudents = async (parentId: string) => {
    relationRequests.current?.abort();
    const request = new AbortController();
    relationRequests.current = request;
    try {
      const res = await fetch(`/api/parents/${encodeURIComponent(parentId)}/linked-students`, { cache: 'no-store', signal: request.signal });
      if (res.ok) {
        const result = await res.json();
        if (!request.signal.aborted) setLinkedStudents(result.data);
      }
    } catch {
      if (!request.signal.aborted) toast.error('Gagal memuat relasi santri');
    }
  };

  useEffect(() => {
    fetchParents();
    fetchAllStudents();
    fetchFeedbacks();
  }, []);

  useEffect(() => () => {
    detailRequests.current?.abort();
    documentRequests.current?.abort();
    relationRequests.current?.abort();
  }, []);

  const clearProfile = () => {
    detailRequests.current?.abort();
    documentRequests.current?.abort();
    setLoadingDoc(false);
    setProfileData(emptyParentProfile);
    setOriginalProfile(emptyParentProfile);
    setAvailableDocs({});
    setPreview(undefined);
    setProfileStatus('idle');
  };

  const closeEditModal = () => {
    clearProfile();
    relationRequests.current?.abort();
    setSelectedParent(null);
    setLinkedStudents([]);
    setSearchStudentQuery('');
    setShowModal(false);
  };

  const openEditModal = (parent: any) => {
    clearProfile();
    setSelectedParent(parent);
    setLinkedStudents([]);
    setSearchStudentQuery('');
    fetchLinkedStudents(parent.id);
    setActiveTab('students');
    setShowModal(true);
  };

  const openProfile = async () => {
    if (activeTab === 'profile' && (profileStatus === 'loading' || profileStatus === 'ok')) return;
    clearProfile();
    setActiveTab('profile');
    setProfileStatus('loading');
    const request = new AbortController();
    detailRequests.current = request;
    try {
      const res = await fetch(`/api/admin/parents/${encodeURIComponent(selectedParent.id)}`, { cache: 'no-store', signal: request.signal });
      if (!res.ok) throw new Error();
      const { data } = await res.json();
      if (request.signal.aborted) return;
      const fields = Object.fromEntries(Object.keys(emptyParentProfile).map(key => [key, data[key] ?? ''])) as typeof profileData;
      setProfileData(fields);
      setOriginalProfile(fields);
      setAvailableDocs(data.documents);
      setProfileStatus('ok');
    } catch {
      if (!request.signal.aborted) setProfileStatus('error');
    }
  };

  const loadDocument = async (kind: DocumentKind) => {
    documentRequests.current?.abort();
    const request = new AbortController();
    documentRequests.current = request;
    setPreview(undefined);
    setLoadingDoc(true);
    try {
      const res = await fetch(`/api/admin/parents/${encodeURIComponent(selectedParent.id)}/documents/${kind}`, {
        cache: 'no-store', signal: request.signal
      });
      if (!res.ok) throw new Error();
      const { data } = await res.json();
      if (typeof data !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Error();
      if (!request.signal.aborted) setPreview({ kind, src: data });
    } catch {
      if (!request.signal.aborted) toast.error('Pratinjau dokumen tidak tersedia');
    } finally {
      if (!request.signal.aborted) setLoadingDoc(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileStatus !== 'ok' || !Object.keys(changedProfile).length) return;
    const request = detailRequests.current;
    if (!request) return;
    try {
      const res = await fetch(`/api/admin/parents/${encodeURIComponent(selectedParent.id)}`, {
        method: 'PUT', cache: 'no-store', signal: request.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changedProfile),
      });
      if (request.signal.aborted) return;
      if (res.ok) {
        setOriginalProfile(profileData);
        toast.success('Profil wali berhasil diperbarui');
      } else {
        toast.error('Gagal memperbarui profil. Periksa format data.');
      }
    } catch {
      if (!request.signal.aborted) toast.error('Terjadi kesalahan jaringan');
    }
  };

  const handleLinkStudent = async (studentId: string) => {
    setIsLinking(true);
    try {
      const res = await fetch(`/api/parents/${selectedParent.id}/link-student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, relation: 'AYAH' })
      });
      const result = await res.json();
      if (res.ok) {
        toast.success('Santri berhasil dihubungkan');
        setSearchStudentQuery('');
        fetchLinkedStudents(selectedParent.id);
        fetchParents();
      } else {
        toast.error(result.error || 'Gagal menghubungkan santri');
      }
    } catch (e) {
      toast.error('Terjadi kesalahan jaringan');
    } finally {
      setIsLinking(false);
    }
  };

  const handleUnlinkStudent = async (studentId: string) => {
    const ok = await confirm({
      title: 'Putuskan Hubungan Santri',
      message: 'Apakah Anda yakin ingin memutuskan relasi antara akun orang tua ini dengan data santri terkait?',
      confirmText: 'Ya, Putuskan Hubungan',
      cancelText: 'Batal',
      variant: 'warning',
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/parents/${selectedParent.id}/link-student/${studentId}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        toast.success('Relasi berhasil dihapus');
        fetchLinkedStudents(selectedParent.id);
      } else {
        toast.error('Gagal menghapus relasi');
      }
    } catch (e) {
      toast.error('Terjadi kesalahan jaringan');
    }
  };

  const filteredParents = parents.filter(p => 
    p.userId?.toLowerCase().includes(searchTerm.toLowerCase()) || 
    p.accountEmail?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.accountName?.toLowerCase().includes(searchTerm.toLowerCase()) || p.portalLinkNis?.includes(searchTerm)
  );

  const searchResults = searchStudentQuery.length > 2 
    ? allStudents.filter(s => 
        (s.name.toLowerCase().includes(searchStudentQuery.toLowerCase()) || s.nis.includes(searchStudentQuery)) &&
        !linkedStudents.find(ls => ls.id === s.id)
      )
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bqa-card p-5">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-emerald-50">Master Data Wali & Masukan</h2>
          <p className="text-sm text-slate-500 dark:text-emerald-400/70 mt-1">Kelola profil dan masukan wali. Pastikan identitas wali lewat data resmi TU sebelum menghubungkan santri.</p>
        </div>

        {/* Tab Navigation */}
        <div className="flex bg-slate-100 dark:bg-[#0f1a15] p-1 rounded-xl">
          <button
            onClick={() => setMainTab('parents')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
              mainTab === 'parents' 
                ? 'bg-white dark:bg-[#121f1a] text-emerald-800 dark:text-emerald-300 shadow-xs' 
                : 'text-slate-500 hover:text-slate-700 dark:text-emerald-400/60'
            }`}
          >
            Daftar Wali Santri ({parents.length})
          </button>
          <button
            onClick={() => setMainTab('feedbacks')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
              mainTab === 'feedbacks' 
                ? 'bg-white dark:bg-[#121f1a] text-emerald-800 dark:text-emerald-300 shadow-xs' 
                : 'text-slate-500 hover:text-slate-700 dark:text-emerald-400/60'
            }`}
          >
            Masukan Wali ({feedbacks.length})
          </button>
        </div>
      </div>

      {mainTab === 'parents' ? (
        <>
          {/* Filter & Search */}
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text" 
                placeholder="Cari nama, email, atau NIS pengajuan..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 bg-white dark:bg-[#121f1a] border border-slate-200 dark:border-emerald-900/40 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 dark:text-emerald-100 outline-none"
              />
            </div>
          </div>

          {/* Table */}
          <div className="bqa-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-[#0f1a15] text-slate-500 dark:text-emerald-400/80 border-b border-slate-200 dark:border-emerald-900/40">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Akun Wali</th>
                    <th className="px-6 py-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
                  {isLoading ? (
                    <tr>
                      <td colSpan={2} className="px-6 py-8 text-center text-slate-500">Memuat data...</td>
                    </tr>
                  ) : filteredParents.length === 0 ? (
                    <tr>
                      <td colSpan={2} className="px-6 py-8 text-center text-slate-500">Belum ada data wali santri.</td>
                    </tr>
                  ) : (
                    filteredParents.map((parent) => (
                      <tr key={parent.id} className="hover:bg-slate-50 dark:bg-[#0f1a15] dark:hover:bg-[#162720]/50 transition-colors">
                        <td className="px-6 py-4 font-medium text-slate-900 dark:text-emerald-50">
                          <div>{parent.accountName || parent.userId}</div>
                          {parent.accountEmail && <div className="text-xs">{parent.accountEmail}</div>}
                          {parent.portalLinkNis && <div className="text-xs font-bold text-amber-700">Verifikasi TU · NIS {parent.portalLinkNis}</div>}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button onClick={() => openEditModal(parent)} className="text-emerald-600 hover:text-emerald-700 font-medium text-xs bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition-colors">Edit / Relasi</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Feedbacks View */
        <div className="bqa-card p-6">
          <h3 className="text-base font-bold text-slate-800 dark:text-emerald-50 mb-4">Kotak Masukan Wali Santri</h3>
          {feedbacks.length === 0 ? (
            <div className="text-center py-8 text-slate-500 text-sm italic">Belum ada masukan yang dikirimkan oleh wali santri.</div>
          ) : (
            <div className="space-y-4">
              {feedbacks.map((fb) => (
                <div key={fb.id} className="bg-slate-50 dark:bg-[#0f1a15] p-4 rounded-xl border border-slate-200 dark:border-emerald-900/40">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
                      {fb.category}
                    </span>
                    <span className="text-xs text-slate-400">
                      {new Date(fb.createdAt).toLocaleString('id-ID')}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-emerald-100 font-medium whitespace-pre-wrap leading-relaxed">
                    "{fb.message}"
                  </p>
                  <div className="mt-3 pt-2 border-t border-slate-200/60 dark:border-emerald-900/20 text-xs flex justify-between items-center">
                    <span className="text-slate-500">Pengirim: <strong className="text-emerald-700 dark:text-emerald-300">{fb.parentName || fb.parentId}</strong></span>
                    <span className="text-slate-500">Status: <strong className="uppercase text-amber-600">{fb.status || 'BARU'}</strong></span>
                  </div>
                  
                  {/* Admin Response Section */}
                  {fb.adminResponse ? (
                    <div className="mt-3 p-3 bg-emerald-50 dark:bg-emerald-900/20 rounded-lg border border-emerald-100 dark:border-emerald-800/30">
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-400 mb-1">Balasan Admin:</p>
                      <p className="text-sm text-slate-700 dark:text-emerald-100">{fb.adminResponse}</p>
                    </div>
                  ) : (
                    <div className="mt-3 flex gap-2">
                      <input 
                        type="text" 
                        placeholder="Tulis balasan..." 
                        value={replyText[fb.id] || ''}
                        onChange={(e) => setReplyText(prev => ({ ...prev, [fb.id]: e.target.value }))}
                        className="flex-1 text-xs p-2 bg-white dark:bg-[#121f1a] border border-slate-200 dark:border-emerald-900/40 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <button 
                        onClick={() => handleReplyFeedback(fb.id)}
                        disabled={isReplying[fb.id]}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-bold"
                      >
                        {isReplying[fb.id] ? '...' : 'Balas'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}


      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-white dark:bg-[#121f1a] rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-200 dark:border-emerald-900/40 flex justify-between items-center bg-slate-50 dark:bg-[#0f1a15]">
              <div>
                <h3 className="font-bold text-slate-800 dark:text-emerald-50 text-lg">Kelola Wali Santri</h3>
                <p className="text-sm text-slate-500 dark:text-emerald-400/80">User ID: {selectedParent?.userId}</p>
              </div>
              <button onClick={closeEditModal} className="text-slate-400 hover:text-slate-600 bg-white dark:bg-[#121f1a] p-2 rounded-full shadow-sm border border-slate-200 dark:border-emerald-900/40">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-200 dark:border-emerald-900/40 px-5 pt-2 bg-slate-50 dark:bg-[#0f1a15]/50 dark:bg-[#0f1a15]/50">
              <button 
                onClick={() => void openProfile()}
                className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'profile' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
              >
                Profil Wali
              </button>
              <button 
                onClick={() => { clearProfile(); setActiveTab('students'); }}
                className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${activeTab === 'students' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
              >
                Santri Terhubung
                {linkedStudents.length > 0 && (
                  <span className="bg-emerald-100 text-emerald-700 text-[10px] px-2 py-0.5 rounded-full font-bold">{linkedStudents.length}</span>
                )}
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div className="p-6 overflow-y-auto flex-1">
              {activeTab === 'profile' ? (
                profileStatus === 'error' ? <div role="alert">
                  <p>Profil tidak dapat dimuat.</p>
                  <button type="button" className="underline" onClick={() => void openProfile()}>Coba lagi</button>
                </div> : profileStatus !== 'ok' ? <p role="status">Memuat profil wali…</p> :
                <form id="profileForm" onSubmit={handleUpdateProfile} className="space-y-4" autoComplete="off">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-emerald-300/80 mb-1">NIK</label>
                      <input type="text" value={profileData.nik} onChange={e => setProfileData({...profileData, nik: e.target.value})} className="w-full px-3 py-2 bg-white dark:bg-[#0f1a15] border border-slate-200 dark:border-emerald-800/40 rounded-lg text-sm dark:text-white outline-none focus:border-emerald-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-emerald-300/80 mb-1">No. KK</label>
                      <input type="text" value={profileData.kkNumber} onChange={e => setProfileData({...profileData, kkNumber: e.target.value})} className="w-full px-3 py-2 bg-white dark:bg-[#0f1a15] border border-slate-200 dark:border-emerald-800/40 rounded-lg text-sm dark:text-white outline-none focus:border-emerald-500" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-emerald-300/80 mb-1">No. HP Aktif</label>
                    <input type="text" value={profileData.phone} onChange={e => setProfileData({...profileData, phone: e.target.value})} className="w-full px-3 py-2 bg-white dark:bg-[#0f1a15] border border-slate-200 dark:border-emerald-800/40 rounded-lg text-sm dark:text-white outline-none focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-emerald-300/80 mb-1">Alamat Lengkap</label>
                    <textarea value={profileData.address} onChange={e => setProfileData({...profileData, address: e.target.value})} rows={3} className="w-full px-3 py-2 bg-white dark:bg-[#0f1a15] border border-slate-200 dark:border-emerald-800/40 rounded-lg text-sm dark:text-white outline-none focus:border-emerald-500" />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-emerald-300/80 mb-1">Pekerjaan</label>
                      <input type="text" value={profileData.job} onChange={e => setProfileData({...profileData, job: e.target.value})} className="w-full px-3 py-2 bg-white dark:bg-[#0f1a15] border border-slate-200 dark:border-emerald-800/40 rounded-lg text-sm dark:text-white outline-none focus:border-emerald-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-emerald-300/80 mb-1">Penghasilan</label>
                      <input type="text" value={profileData.income} onChange={e => setProfileData({...profileData, income: e.target.value})} placeholder="Contoh: 3-5 Juta" className="w-full px-3 py-2 bg-white dark:bg-[#0f1a15] border border-slate-200 dark:border-emerald-800/40 rounded-lg text-sm dark:text-white outline-none focus:border-emerald-500" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-emerald-300/80 mb-1">Jenis Beasiswa / Jalur Masuk</label>
                    <select value={profileData.scholarshipType} onChange={e => setProfileData({...profileData, scholarshipType: e.target.value})} className="w-full px-3 py-2 bg-white dark:bg-[#0f1a15] border border-slate-200 dark:border-emerald-800/40 rounded-lg text-sm dark:text-white outline-none focus:border-emerald-500">
                      <option value="">-- Pilih Jenis Beasiswa --</option>
                      <option value="Tidak Ada">Tidak Ada (Reguler)</option>
                      <option value="KIP">KIP (Kartu Indonesia Pintar)</option>
                      <option value="KJP">KJP (Kartu Jakarta Pintar)</option>
                      <option value="BSM">BSM (Bantuan Siswa Miskin)</option>
                      <option value="Yatim/Piatu">Jalur Yatim/Piatu</option>
                      <option value="Dhuafa">Jalur Dhuafa</option>
                      <option value="Prestasi">Jalur Prestasi</option>
                    </select>
                  </div>
                  <div className="pt-4 border-t border-slate-200 dark:border-emerald-900/40">
                    <h4 className="text-sm font-bold text-slate-800 dark:text-emerald-50 mb-3">Dokumen Berkas Wali</h4>
                    <div className="flex flex-wrap gap-3">
                      {(Object.keys(documentLabels) as DocumentKind[]).map(kind => (
                        <div key={kind} className="rounded-lg border border-slate-200 p-2 text-sm">
                          {availableDocs[kind] ? <button type="button" disabled={loadingDoc} className="underline"
                            onClick={() => void loadDocument(kind)}>Lihat {documentLabels[kind]}</button>
                            : <span>{documentLabels[kind]} belum tersedia</span>}
                        </div>
                      ))}
                    </div>
                    {preview && <div className="mt-3">
                      <button type="button" className="mb-2 text-sm underline" onClick={() => setPreview(undefined)}>Tutup pratinjau</button>
                      <img src={preview.src} alt={documentLabels[preview.kind]} referrerPolicy="no-referrer" className="mx-auto max-h-80 max-w-full object-contain" />
                    </div>}
                  </div>
                </form>
              ) : (
                <div className="space-y-6">
                  {/* Current Linked Students */}
                  <div>
                    <h4 className="text-sm font-bold text-slate-800 dark:text-emerald-50 mb-3 flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-600" /> Daftar Anak
                    </h4>
                    {linkedStudents.length === 0 ? (
                      <div className="text-center py-6 bg-slate-50 dark:bg-[#0f1a15] rounded-xl border border-dashed border-slate-200 dark:border-emerald-900/40 text-slate-500 text-sm">
                        Belum ada santri yang terhubung dengan wali ini.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {linkedStudents.map(student => (
                          <div key={student.id} className="flex justify-between items-center bg-white dark:bg-[#0f1a15] p-3 rounded-xl border border-slate-200 dark:border-emerald-900/40 shadow-sm">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center text-emerald-700 dark:text-emerald-300 font-bold">
                                {student.name.charAt(0)}
                              </div>
                              <div>
                                <p className="font-semibold text-sm text-slate-800 dark:text-emerald-50">{student.name}</p>
                                <p className="text-xs text-slate-500 dark:text-emerald-400/70">NIS: {student.nis} • Kelas: {student.className}</p>
                              </div>
                            </div>
                            <button 
                              onClick={() => handleUnlinkStudent(student.id)}
                              className="text-red-500 hover:text-red-600 hover:bg-red-50 p-2 rounded-lg transition-colors"
                              title="Putus Relasi"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Add New Link */}
                  <div className="pt-4 border-t border-slate-200 dark:border-emerald-900/40">
                    <h4 className="text-sm font-bold text-slate-800 dark:text-emerald-50 mb-3 flex items-center gap-2">
                      <LinkIcon className="w-4 h-4 text-emerald-600" /> Hubungkan Santri Baru
                    </h4>
                    <div className="relative">
                      <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                      <input 
                        type="text" 
                        placeholder="Cari nama atau NIS (minimal 3 karakter)..." 
                        value={searchStudentQuery}
                        onChange={e => setSearchStudentQuery(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-[#0f1a15] border border-slate-200 dark:border-emerald-800/40 rounded-lg text-sm dark:text-white outline-none focus:border-emerald-500"
                      />
                      
                      {/* Autocomplete Results */}
                      {searchStudentQuery.length > 2 && (
                        <div className="absolute z-10 w-full mt-1 bg-white dark:bg-[#121f1a] border border-slate-200 dark:border-emerald-800/40 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                          {searchResults.length === 0 ? (
                            <div className="p-3 text-sm text-slate-500 text-center">Tidak ada santri ditemukan</div>
                          ) : (
                            searchResults.map(s => (
                              <div key={s.id} className="flex justify-between items-center p-3 hover:bg-slate-50 dark:bg-[#0f1a15] dark:hover:bg-[#162720] border-b border-slate-100 dark:border-emerald-900/20 last:border-0 cursor-pointer">
                                <div>
                                  <p className="font-medium text-sm text-slate-800 dark:text-emerald-50">{s.name}</p>
                                  <p className="text-xs text-slate-500">NIS: {s.nis}</p>
                                </div>
                                <button 
                                  onClick={() => handleLinkStudent(s.id)}
                                  disabled={isLinking}
                                  className="text-xs bg-emerald-100 hover:bg-emerald-200 text-emerald-700 px-3 py-1.5 rounded-md font-bold transition-colors disabled:opacity-50"
                                >
                                  Hubungkan
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            {activeTab === 'profile' && (
              <div className="p-5 border-t border-slate-200 dark:border-emerald-900/40 flex justify-end gap-3 bg-slate-50 dark:bg-[#0f1a15]">
                <button type="button" onClick={closeEditModal} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40 rounded-lg transition-colors">Batal</button>
                <button type="submit" form="profileForm" disabled={profileStatus !== 'ok' || !Object.keys(changedProfile).length} className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-sm flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> Simpan Profil
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
};
