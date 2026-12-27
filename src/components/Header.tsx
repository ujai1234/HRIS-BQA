import { PondokIcon, HadirIcon, TahfidzIcon, KafaahIcon, JadwalIcon, JurnalIcon } from '../bqa-icons/src';
import React, { useState, useRef, useEffect } from 'react';
import { 
  Search,
  Building2, 
  UserCheck, 
  ShieldCheck, 
  RotateCcw,
  Calendar,
  Sparkles,
  ChevronDown,
  LayoutDashboard,
  Clock,
  FileText,
  Users,
  Menu,
  X,
  Printer,
  ChevronRight,
  BookOpen,
  LogOut,
  ArrowRight,
  Sun,
  Moon,
  ClipboardList,
  Bell,
  Check,
  RefreshCw,
  ChevronLeft,
  DollarSign,
  MapPin,
  Utensils,
  Wrench,
  Receipt,
  CheckCircle2,
  Sliders,
  Home,
  Camera,
  User,
  Database
} from 'lucide-react';
import { useHRIS } from '../context/HRISContext';
import { UserRole, isKepsekRole, isStaffRole, getRoleDisplayName } from '../types';
import { useGuruNotifications, GuruNotificationItem, GuruNotifType } from '../hooks/useGuruNotifications';
import { BrandLogo } from './BrandLogo';
import { TeacherAvatar } from './TeacherAvatar';
import { PeriodSelect } from './PeriodSelect';
import { UserProfileModal } from './UserProfileModal';

const shortcutLabels: Record<string, string> = {
  '/dashboard/admin': 'Beranda',
  '/dashboard/admin/guru': 'Data guru',
  '/dashboard/admin/jadwal': 'Jadwal',
  '/dashboard/guru': 'Presensi',
  '/dashboard/guru/akademik': 'Akademik',
  '/dashboard/guru/catatan': 'Catatan',
  '/dashboard/kepsek': 'Ringkasan',
  '/dashboard/kepsek/audit': 'Jurnal',
  '/dashboard/kepsek/badal': 'Badal',
  '/dashboard/staff': 'Presensi',
  '/dashboard/staff/laporan': 'Laporan',
  '/dashboard/sarpras': 'Belanja',
  '/dashboard/sarpras/absensi': 'Presensi',
  '/dashboard/sarpras/penugasan': 'Tugas',
  '/dashboard/keuangan': 'Kafa’ah',
};

interface HeaderProps {
  sidebarOpen: boolean;
  setSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  sidebarFolded?: boolean;
  setSidebarFolded?: React.Dispatch<React.SetStateAction<boolean>>;
}

export const Header: React.FC<HeaderProps> = ({ 
  sidebarOpen, 
  setSidebarOpen,
  sidebarFolded = false,
  setSidebarFolded
}) => {
  const { 
    currentUser, 
    currentRole, 
    currentPath,
    isDarkMode,
    logout,
    toggleDarkMode,
    setCurrentPath,
    selectedPeriod, 
    setSelectedPeriod, 
    refreshData,
    isLoading
  } = useHRIS();

  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    if (isRefreshing || isLoading) return;
    setIsRefreshing(true);
    try {
      await refreshData();
    } finally {
      setTimeout(() => {
        setIsRefreshing(false);
      }, 500);
    }
  };

  const { 
    notifications, 
    unreadCount, 
    markAsRead, 
    markAllAsRead 
  } = useGuruNotifications();

  const [showNotifPopover, setShowNotifPopover] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showDbModal, setShowDbModal] = useState(false);
  const [filterType, setFilterType] = useState<'ALL' | 'BADAL' | 'KBM' | 'REQUEST'>('ALL');
  
  // State for collapsible sidebar sections
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    'Akademik': true,
    'Portal santri (SIS)': true,
    'Keuangan & audit': true,
    'Sistem & konfigurasi': false,
  });

  const toggleSection = (title: string) => {
    setExpandedSections(prev => ({
      ...prev,
      [title]: !(prev[title] ?? true)
    }));
  };
  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Close popovers when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifPopover(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setShowUserDropdown(false);
      }
    };
    if (showNotifPopover || showUserDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showNotifPopover, showUserDropdown]);

  const filteredNotifications = notifications.filter(item => {
    if (filterType === 'ALL') return true;
    if (filterType === 'BADAL') return item.type === 'BADAL';
    if (filterType === 'KBM') return item.type === 'ATTENDANCE_OPEN' || item.type === 'JOURNAL_PENDING';
    if (filterType === 'REQUEST') return item.type === 'REQUEST_UPDATE';
    return true;
  });

  // Search within the current role’s destinations.
  const [query, setQuery] = useState('');
  const folded = sidebarFolded && !sidebarOpen;
  useEffect(() => {
    if (!sidebarOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [sidebarOpen, setSidebarOpen]);

  // Role-specific navigation items (CoreUI CNavGroup / CNavItem structured)
  const getNavSections = () => {
    let sections: {
      title: string;
      items: {
        path: string;
        label: string;
        icon: any;
        badge?: string;
        badgeColor?: string;
      }[];
    }[] = [];

    if (currentRole === 'GURU') {
      sections = [
        {
          title: 'Portal guru',
          items: [
            { path: '/dashboard/guru', label: 'Absen & Jurnal', icon: HadirIcon },
            { path: '/dashboard/guru/akademik', label: 'Akademik & Nilai', icon: BookOpen },
            { path: '/dashboard/guru/catatan', label: 'Buku Penghubung', icon: JurnalIcon },
            { path: '/dashboard/guru/slip', label: 'Slip Kafa\'ah', icon: KafaahIcon },
            { path: '/dashboard/guru/kebutuhan', label: 'Ajuan Fasilitas', icon: ClipboardList },
          ]
        }
      ];
    } else if (currentRole === 'ADMIN') {
      sections = [
        {
          title: 'Akademik',
          items: [
            { path: '/dashboard/admin', label: 'Dashboard Admin', icon: PondokIcon },
            { path: '/dashboard/admin/guru', label: "Data Guru & Kafa'ah", icon: Users },
            { path: '/dashboard/admin/jadwal', label: 'Jadwal Pelajaran', icon: JadwalIcon },
            { path: '/dashboard/admin/badal', label: 'Guru Pengganti', icon: UserCheck },
          ]
        },
        {
          title: 'Keuangan & audit',
          items: [
            { path: '/dashboard/admin/kebutuhan', label: 'Monitoring Kebutuhan', icon: ClipboardList },
            { path: '/dashboard/admin/payroll', label: 'Rekap Kafa’ah', icon: KafaahIcon },
            { path: '/dashboard/admin/tahfidz-payroll', label: 'Kafa’ah Tahfidz', icon: TahfidzIcon },
            { path: '/dashboard/admin/laporan-kbm', label: 'Laporan KBM Bulanan', icon: Receipt },
            { path: '/dashboard/admin/laporan-staff', label: 'Laporan Staf & Dapur', icon: Receipt },
          ]
        },
        {
          title: 'Portal santri (SIS)',
          items: [
            { path: '/dashboard/admin/santri', label: 'Master Santri', icon: UserCheck },
            { path: '/dashboard/admin/wali', label: 'Master Wali Santri', icon: Users },
            { path: '/dashboard/admin/catatan', label: 'Buku Penghubung', icon: JurnalIcon },
          ]
        },
        {
          title: 'Sistem & konfigurasi',
          items: [
            { path: '/dashboard/admin/settings', label: 'Radius Presensi', icon: MapPin },
          ]
        }
      ];
    } else if (isKepsekRole(currentRole)) {
      const unit = currentRole === 'KEPALA_SMP' ? 'SMP' : currentRole === 'KEPALA_MA' ? 'MA' : 'PESANTREN';
      const items = [
        { path: '/dashboard/kepsek', label: 'Ringkasan Unit', icon: PondokIcon },
        { path: '/dashboard/kepsek/audit', label: 'Monitoring Jurnal', icon: JurnalIcon },
        { path: '/dashboard/kepsek/badal', label: 'Guru Pengganti', icon: UserCheck },
        { path: '/dashboard/kepsek/kebutuhan', label: 'Persetujuan Kebutuhan', icon: ClipboardList },
      ];

      sections = [
        {
          title: `Manajemen ${unit}`,
          items: items
        },
        {
          title: 'Portal mengajar (guru)',
          items: [
            { path: '/dashboard/guru', label: 'Absen & Jurnal KBM', icon: HadirIcon },
            { path: '/dashboard/guru/akademik', label: 'Akademik & Nilai', icon: BookOpen },
            { path: '/dashboard/guru/catatan', label: 'Buku Penghubung', icon: JurnalIcon },
            { path: '/dashboard/guru/slip', label: "Slip Kafa'ah Saya", icon: KafaahIcon },
            { path: '/dashboard/guru/kebutuhan', label: 'Ajuan Fasilitas KBM', icon: ClipboardList },
          ]
        }
      ];
    } else if (currentRole === 'KEUANGAN') {
      sections = [{ title: 'Keuangan', items: [
        {path: '/dashboard/keuangan', label: 'Rekap Kafa’ah', icon: KafaahIcon},
      ] }];
    } else if (isStaffRole(currentRole)) {
      const isDapur = currentRole === 'STAFF_DAPUR' || /dapur/i.test(currentUser.position);
      const isSarpras = currentRole === 'STAFF_SARPRAS' || /inventaris|sarpras/i.test(currentUser.position);

      sections = [
        {
          title: 'Portal staf',
          items: [
            { 
              path: '/dashboard/staff', 
              label: isDapur ? 'Presensi & Menu Dapur' : isSarpras ? 'Presensi & Perbaikan' : 'Presensi & Tugas Utama', 
              icon: isDapur ? Utensils : isSarpras ? Wrench : HadirIcon
            },
            { 
              path: '/dashboard/staff/laporan', 
              label: isDapur ? 'Jurnal & Belanja Dapur' : isSarpras ? 'Jurnal & Belanja Sarpras' : 'Jurnal & Pengajuan Belanja', 
              icon: Receipt 
            },
          ]
        }
      ];
    } else if (currentRole === 'KETUA_SARPRAS' || currentPath.startsWith('/dashboard/sarpras')) {
      sections = [
        {
          title: 'Sarpras',
          items: [
            { path: '/dashboard/sarpras', label: 'Ajuan Belanja', icon: Receipt },
            { path: '/dashboard/sarpras/absensi', label: 'Presensi Staf', icon: UserCheck },
            { path: '/dashboard/sarpras/penugasan', label: 'Penugasan', icon: ClipboardList },
            { path: '/dashboard/sarpras/jurnal', label: 'Jurnal Harian', icon: JurnalIcon },
          ]
        }
      ];
    }

    return sections;
  };

  const navSections = getNavSections();
  const links = navSections.flatMap(section => section.items);
  const activePage = links.find(item => item.path === currentPath) ?? links[0];
  // Only expose shortcuts present in this user's navigation.
  const shortcuts = links.slice(0, 3);
  const keyword = folded ? '' : query.trim().toLocaleLowerCase('id');
  const matches = navSections.map(section => ({ ...section, items: section.items.filter(item =>
    (section.title + ' ' + item.label).toLocaleLowerCase('id').includes(keyword)) })).filter(section => section.items.length);
  const navigate = (path: string) => {
    setCurrentPath(path);
    const section = navSections.find(group => group.items.some(item => item.path === path));
    if (section) setExpandedSections(prev => ({ ...prev, [section.title]: true }));
    setSidebarOpen(false);
    setQuery('');
    window.scrollTo(0, 0);
    document.getElementById('main-content')?.focus({ preventScroll: true });
  };

  return (
    <>
      {/* Mobile Sidebar Backdrop */}
      <div 
        onClick={() => setSidebarOpen(false)}
        className={`fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] z-40 lg:hidden print:hidden transition-opacity duration-300 ease-in-out ${
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* ========================================================= */}
      {/* BQA ISLAMIC THEMED SIDEBAR (CSidebar)                      */}
      {/* ========================================================= */}
      <aside id="hris-nav" aria-label="Navigasi HRIS"
        className={`fixed top-0 bottom-0 left-0 z-50 bg-[#051F20] text-slate-100 flex flex-col justify-between transition-all duration-300 ease-in-out print:hidden shadow-2xl lg:shadow-none border-r border-[#163832]/30 ${
          sidebarFolded ? 'lg:w-20' : 'lg:w-64'
        } ${
          sidebarOpen ? 'w-72 translate-x-0' : 'invisible -translate-x-full lg:visible lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col flex-1 overflow-y-auto scrollbar-thin">
          
          <div className="nav-brand flex h-20 shrink-0 items-center gap-3 px-5">
            <BrandLogo size="md" className="shrink-0" />
            {!folded && <div>
              <div className="font-display text-lg font-extrabold text-white">HRIS BQA</div>
              <div className="text-xs text-amber-200">Baitul Qur’an Al-Ikhwan</div>
            </div>}
            <button aria-label="Tutup menu" className="ml-auto p-2 lg:hidden" onClick={() => setSidebarOpen(false)}><X size={19} /></button>
          </div>
          {!folded && <label className="nav-search mx-4 mt-4 flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-emerald-100 focus-within:border-amber-300">
            <Search size={16} />
            <input type="search" aria-label="Cari menu" placeholder="Cari menu" className="w-full min-w-0 bg-transparent py-2.5 text-sm text-white outline-none placeholder:text-emerald-100/70"
              value={query} onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && matches.length) navigate(matches[0].items[0].path); }} />
          </label>}
          <nav className="p-3 space-y-4 flex-1 mt-2" aria-label="Menu utama">
            {!matches.length && <p className="p-3 text-sm text-emerald-100" role="status">Menu tidak ditemukan.</p>}
            {matches.map((section) => {
              const isExpanded = folded || !!keyword || (expandedSections[section.title] ?? true);
              return (
                <div key={section.title} className="space-y-1">
                  {!folded && (
                    <button 
                      aria-expanded={isExpanded} disabled={!!keyword} onClick={() => toggleSection(section.title)}
                      className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-[#8EB69B] mb-2 hover:text-[#DAF1DE] transition-colors cursor-pointer"
                    >
                      <span>{section.title}</span>
                      <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                  )}
                  
                  <div hidden={!isExpanded} className="space-y-1">
                    {section.items.map((item) => {
                      const IconComponent = item.icon;
                      const isActive = currentPath === item.path;
                      return (
                        <button
                          key={item.path}
                          onClick={() => navigate(item.path)}
                          aria-current={isActive ? 'page' : undefined}
                          aria-label={item.label}
                          title={item.label}
                          className={`w-full flex items-center justify-between px-4 py-3 rounded-[12px] text-sm transition-all text-left cursor-pointer group relative ${
                            isActive
                              ? 'bg-[#163832] text-[#DAF1DE] font-bold shadow-md'
                              : 'text-white/70 hover:text-white hover:bg-white/5 font-semibold'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <IconComponent className={`w-5 h-5 shrink-0 transition-transform duration-150 ${
                              isActive ? 'text-[#DAF1DE] scale-110' : 'text-[#8EB69B] group-hover:text-white'
                            }`} strokeWidth={1.75} />
                            
                            {!folded && (
                              <span className="wrap-anywhere leading-snug">{item.label}</span>
                            )}
                          </div>

                          {/* Badge if present */}
                          {!folded && item.badge && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              isActive ? 'bg-[#DAF1DE] text-[#051F20]' : item.badgeColor || 'bg-[#163832] text-[#DAF1DE] border border-[#8EB69B]/40'
                            }`}>
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer & Fold Toggler */}
        <div className="border-t border-[#163832]/50 bg-[#051F20] backdrop-blur-xs">
          {/* User Profile Mini Bar */}
          {!folded ? (
            <div className="p-3 flex items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="flex items-center gap-2.5 min-w-0 text-left hover:bg-white/10 p-1.5 rounded-xl transition-colors cursor-pointer group"
                title="Klik untuk ubah foto & profil"
              >
                <TeacherAvatar teacher={currentUser} size="md" />
                <div className="overflow-hidden leading-tight">
                  <p className="text-xs font-semibold text-white truncate group-hover:text-[#DAF1DE] transition-colors">{currentUser?.name || 'Pengguna'}</p>
                  <p className="text-[10px] text-[#8EB69B] truncate">{currentUser?.position || currentRole}</p>
                </div>
              </button>
              <button
                onClick={logout}
                title="Keluar"
                className="p-1.5 text-[#8EB69B] hover:text-white hover:bg-rose-500/20 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="p-3 flex justify-center">
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                title="Klik untuk ubah foto & profil"
                className="hover:scale-105 transition-transform cursor-pointer"
              >
                <TeacherAvatar teacher={currentUser} size="md" />
              </button>
            </div>
          )}

          {/* Desktop Fold Toggle Button */}
          {setSidebarFolded && (
            <button
              onClick={() => setSidebarFolded(!sidebarFolded)}
              className="hidden lg:flex w-full items-center justify-center py-2 text-[#8EB69B] hover:text-white hover:bg-white/10 border-t border-[#163832]/50 transition-colors cursor-pointer text-xs"
              title={sidebarFolded ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
            >
              {sidebarFolded ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          )}
        </div>
      </aside>

      {/* ========================================================= */}
      {/* TOP HEADER (CHeader)                                      */}
      {/* ========================================================= */}
      <header className={`fixed top-0 right-0 left-0 z-30 bg-white dark:bg-[#0B2B26] border-b border-slate-200 dark:border-[#163832]/60 transition-all duration-300 print:hidden ${
        sidebarFolded ? 'lg:left-20' : 'lg:left-64'
      }`}>
        
        {/* Main Navbar Row */}
        <div className="h-16 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          
          {/* Left: Mobile Drawer Trigger & BQA Brand Status */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 sm:flex-initial">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden p-1.5 sm:p-2 text-[#051F20] dark:text-[#DAF1DE] hover:bg-slate-100 dark:hover:bg-[#163832]/50 rounded-lg transition-colors cursor-pointer shrink-0"
              aria-label="Buka menu" aria-controls="hris-nav" aria-expanded={sidebarOpen}
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="top-context min-w-0">
              <p className="truncate text-xs font-semibold text-emerald-800 dark:text-emerald-200">{getRoleDisplayName(currentRole, currentUser.position)}</p>
              <p className="truncate font-display text-base font-bold">{activePage?.label ?? 'HRIS BQA'}</p>
            </div>
          </div>

          {/* Right: Actions, Filters, Notifications & Profile Controls */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            
            {/* Refresh Data Button */}
            <button
              id="btn-refresh-data"
              onClick={handleRefresh}
              disabled={isRefreshing || isLoading}
              className="flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[#051F20] py-1.5 px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 active:scale-95 shadow-xs"
              title="Segarkan Data dari Server"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#163832] ${isRefreshing || isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Segarkan</span>
            </button>

            <PeriodSelect compact value={selectedPeriod} onChange={setSelectedPeriod} context="HRIS" />

            {/* Notification Bell (Guru & Kepsek Pengajar) */}
            {(currentRole === 'GURU' || isKepsekRole(currentRole)) && (
              <div className="relative" ref={notifRef}>
                <button
                  onClick={() => setShowNotifPopover(!showNotifPopover)}
                  className={`p-2 rounded-lg transition-all cursor-pointer relative ${
                    showNotifPopover 
                      ? 'text-[#163832] bg-[#DAF1DE]' 
                      : 'text-[#8EB69B] hover:text-[#163832] hover:bg-slate-100'
                  }`}
                  title="Notifikasi Aktivitas"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 flex h-2 w-2">
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
                    </span>
                  )}
                </button>

                {/* Islamic Styled Notification Dropdown */}
                {showNotifPopover && (
                  <div className="fixed inset-x-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full mt-2 sm:w-96 bg-white rounded-[24px] border border-slate-100 shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                      <div>
                        <h3 className="text-sm font-bold text-[#051F20]">
                          Pemberitahuan Guru
                        </h3>
                        <p className="text-[10px] text-[#8EB69B]">
                          Info badal, jadwal KBM & verifikasi
                        </p>
                      </div>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllAsRead}
                          className="text-[10px] font-semibold text-[#163832] hover:underline cursor-pointer flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>Tandai Dibaca</span>
                        </button>
                      )}
                    </div>

                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 p-2">
                      {filteredNotifications.length === 0 ? (
                        <div className="p-6 text-center text-xs font-medium text-[#8EB69B]">
                          Tidak ada notifikasi baru
                        </div>
                      ) : (
                        filteredNotifications.map((notif) => (
                          <div 
                            key={notif.id}
                            className={`p-3 rounded-xl transition-all cursor-pointer ${
                              notif.isRead ? 'opacity-70 hover:opacity-100' : 'bg-slate-50/80'
                            } hover:bg-slate-100/70`}
                            onClick={() => {
                              markAsRead(notif.id);
                              setCurrentPath(notif.actionPath);
                              setShowNotifPopover(false);
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-bold text-[#051F20] truncate">
                                {notif.title}
                              </p>
                              <span className="text-[9px] text-[#8EB69B] font-mono">
                                {notif.timeLabel}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#163832]/80 font-medium mt-1 line-clamp-1">
                              {notif.subtitle}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quick Switch to Portal Mengajar for Kepsek */}
            {isKepsekRole(currentRole) && (
              <button
                onClick={() => {
                  if (currentPath.startsWith('/dashboard/guru')) {
                    setCurrentPath('/dashboard/kepsek');
                  } else {
                    setCurrentPath('/dashboard/guru');
                  }
                }}
                className={`hidden sm:flex items-center gap-1.5 py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs border ${
                  currentPath.startsWith('/dashboard/guru')
                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/40'
                    : 'bg-[#DAF1DE] hover:bg-[#8EB69B]/30 text-[#163832] border-[#8EB69B]/40 dark:bg-[#163832] dark:text-[#DAF1DE] dark:border-emerald-800/40'
                }`}
                title={currentPath.startsWith('/dashboard/guru') ? 'Kembali ke Panel Manajemen Kepsek' : 'Buka Halaman Presensi & Jurnal Mengajar Saya'}
              >
                {currentPath.startsWith('/dashboard/guru') ? (
                  <>
                    <LayoutDashboard className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <span>Mode Kepsek</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#163832] dark:text-[#DAF1DE]" />
                    <span>Absen Mengajar Saya</span>
                  </>
                )}
              </button>
            )}

            {/* Dark Mode Toggle */}
            <button
              onClick={toggleDarkMode}
              title={isDarkMode ? 'Mode Terang' : 'Mode Gelap'}
              className="p-2 text-[#8EB69B] hover:text-[#163832] hover:bg-slate-100 rounded-lg transition-all cursor-pointer"
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-[#051F20]" />}
            </button>

            {/* User Dropdown Menu */}
            <div className="relative" ref={userMenuRef}>
              <button
                aria-label="Menu akun" aria-expanded={showUserDropdown} onClick={() => setShowUserDropdown(!showUserDropdown)}
                className="flex items-center gap-2 p-1.5 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <TeacherAvatar teacher={currentUser} size="sm" />
                <div className="hidden xl:block max-w-36 truncate text-left leading-tight">
                  <p className="text-xs font-bold text-[#051F20] max-w-[110px] truncate">{currentUser?.name}</p>
                  <p className="max-w-[120px] truncate text-xs font-medium text-slate-600 dark:text-emerald-200">{getRoleDisplayName(currentRole, currentUser.position)}</p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#8EB69B] hidden xl:block" />
              </button>

              {/* User Menu Popover */}
              {showUserDropdown && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-[24px] border border-slate-100 shadow-2xl z-50 py-1 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center gap-3">
                    <TeacherAvatar teacher={currentUser} size="md" />
                    <div className="overflow-hidden">
                      <p className="text-sm font-bold text-[#051F20] truncate">{currentUser?.name}</p>
                      <p className="text-[10px] font-medium text-[#8EB69B] truncate">{currentUser?.position} • {currentUser?.unit}</p>
                    </div>
                  </div>

                  <div className="p-2 space-y-1">
                    <button
                      onClick={() => {
                        setShowUserDropdown(false);
                        setShowProfileModal(true);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 text-xs font-bold text-[#163832] hover:bg-[#DAF1DE]/50 rounded-xl transition-colors text-left cursor-pointer"
                    >
                      <Camera className="w-4 h-4 text-[#163832]" />
                      <span>Pengaturan Foto & Profil</span>
                    </button>

                    {isKepsekRole(currentRole) && (
                      <button
                        onClick={() => {
                          setShowUserDropdown(false);
                          if (currentPath.startsWith('/dashboard/guru')) {
                            setCurrentPath('/dashboard/kepsek');
                          } else {
                            setCurrentPath('/dashboard/guru');
                          }
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2 text-xs font-bold text-[#163832] bg-[#DAF1DE]/60 hover:bg-[#DAF1DE] rounded-xl transition-colors text-left cursor-pointer"
                      >
                        {currentPath.startsWith('/dashboard/guru') ? (
                          <>
                            <LayoutDashboard className="w-4 h-4 text-[#163832]" />
                            <span>Kembali ke Panel Kepsek</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-[#163832]" />
                            <span>Buka Jadwal & Absen Mengajar</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setShowUserDropdown(false);
                        if (links[0]) navigate(links[0].path);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 text-xs font-bold text-[#163832] hover:bg-[#DAF1DE]/50 rounded-xl transition-colors text-left cursor-pointer"
                    >
                      <LayoutDashboard className="w-4 h-4 text-[#163832]" />
                      <span>Dashboard Utama</span>
                    </button>

                    <div className="border-t border-slate-100 my-1"></div>

                    <button
                      onClick={logout}
                      className="w-full flex items-center gap-3 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors text-left cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Keluar (Logout)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <nav className="phone-nav lg:hidden print:hidden" aria-label="Akses cepat">
        {shortcuts.map(({ path, label, icon: Icon }) => (
          <button key={path} type="button" onClick={() => navigate(path)}
            aria-current={currentPath === path ? 'page' : undefined}>
            <Icon size={21} strokeWidth={1.75} aria-hidden="true" />
            <span>{shortcutLabels[path] ?? label}</span>
          </button>
        ))}
        <button type="button" onClick={() => setSidebarOpen(true)} aria-controls="hris-nav" aria-expanded={sidebarOpen}>
          <Menu size={21} aria-hidden="true" />Menu
        </button>
      </nav>

      {/* User Profile Modal */}
      <UserProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
      />
    </>
  );
};
