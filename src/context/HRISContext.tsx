import { parseHrisPeriod, periodLabel } from '../lib/hris-period';
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { 
  Teacher, 
  ClassSchedule, 
  AttendanceRecord, 
  BadalAssignment, 
  TeachingJournal,
  StudentAttendance,
  TeacherPayrollItem,
  MonthlyPayrollSummary,
  UserRole,
  AuditLog,
  AuditCategory,
  AuditSeverity,
  LearningNeedRequest,
  LearningNeedStatus,
  GeofenceSettings,
  DEFAULT_GEOFENCE_SETTINGS,
  AcademicSettings,
  DEFAULT_ACADEMIC_SETTINGS,
  isKepsekRole,
  isKetuaSarprasRole,
  getRoleUnit,
  getRoleDisplayName,
  UnitType,
  StaffAssignedTask,
  ExamEvent,
  ExamSession,
  ExamProctor,
  ExamReport,
  DayOfWeek
} from '../types';
import { calculateLatePenalty, validateScheduleTimeWindow, getCurrentIndonesianPeriod, getWibClock } from '../utils/formatters';
import { authClient } from '../lib/auth-client';

type PreviewLesson = Pick<ClassSchedule, 'subject' | 'className' | 'dayOfWeek' | 'startTime' | 'endTime' | 'room' | 'teacherId'>;
export type SemesterPreview = { token: string; retained: PreviewLesson[]; ending: PreviewLesson[]; newRows: PreviewLesson[] };

interface HRISContextType {
  teachers: Teacher[];
  schedules: ClassSchedule[];
  attendances: AttendanceRecord[];
  dashboardDataError: boolean;
  badalAssignments: BadalAssignment[];
  auditLogs: AuditLog[];
  learningNeedRequests: LearningNeedRequest[];
  currentUser: Teacher;
  currentRole: UserRole;
  selectedPeriod: string;
  isAuthenticated: boolean;
  currentPath: string;
  isDarkMode: boolean;
  
  // Role, Auth & User Actions
  login: (role: UserRole, teacherId?: string) => void;
  logout: () => void;
  toggleDarkMode: () => void;
  setCurrentPath: (path: string) => void;
  setCurrentUserById: (teacherId: string) => void;
  setCurrentRole: (role: UserRole) => void;
  setSelectedPeriod: (period: string) => void;
  
  // Attendance & Teaching Journal
  clockIn: (scheduleId: string, timeString?: string, notes?: string, location?: { latitude: number; longitude: number; accuracy?: number }) => Promise<AttendanceRecord>;
  submitJournal: (
    attendanceId: string, 
    journalInput: Partial<TeachingJournal> & { topic: string; studentAttendance: StudentAttendance; studentAttendanceReviewed?: boolean; studentAttendancesList?: { studentId: string, status: string, notes?: string }[] }
  ) => Promise<boolean>;
  markAttendanceDirect: (scheduleId: string, teacherId: string, status: AttendanceRecord['status'], notes?: string) => void;
  
  // Guru Badal
  createBadalAssignment: (data: Omit<BadalAssignment, 'id' | 'createdAt'> & { id?: string; status?: 'PENDING' | 'APPROVED' | 'COMPLETED'; createdAt?: string }) => void;
  approveBadalAssignment: (badalId: string, badalTeacherId?: string) => void;
  deleteBadalAssignment: (badalId: string) => void;
  
  // Master Data
  addTeacher: (teacher: Omit<Teacher, 'id'>) => Promise<boolean>;
  addTeachersBulk: (teachers: Omit<Teacher, 'id'>[]) => Promise<{ success: boolean; count: number }>;
  updateTeacher: (id: string, updates: Partial<Teacher>) => void;
  deleteTeacher: (id: string) => void;
  addSchedule: (schedule: Omit<ClassSchedule, 'id'> & { effectiveDate?: string }) => Promise<void>;
  updateSchedule: (id: string, updates: Partial<ClassSchedule> & { effectiveDate?: string }) => Promise<void>;
  retireSchedule: (id: string, effectiveDate: string) => Promise<void>;
  previewSemester: (input: unknown) => Promise<SemesterPreview>;
  activateSemester: (input: unknown) => Promise<SemesterPreview>;
  addSchedulesBulk: (schedules: Omit<ClassSchedule, 'id'>[]) => Promise<{ success: boolean; count: number }>;
  resetTeachers: () => Promise<void>;
  
  // Payroll Engine
  payrollSummary: MonthlyPayrollSummary | null;
  calculateTeacherPayroll: (teacherId: string, period?: string) => TeacherPayrollItem | null;
  calculateAllPayroll: (period?: string, unitFilter?: UnitType | 'ALL') => MonthlyPayrollSummary;
  
  // Audit Logs
  logActivity: (
    action: string, 
    category: AuditCategory, 
    details: string, 
    severity?: AuditSeverity, 
    userOverride?: { id: string; name: string; role: UserRole }
  ) => Promise<void>;

  // Learning Needs
  addLearningNeedRequest: (request: Omit<LearningNeedRequest, 'id' | 'createdAt' | 'updatedAt' | 'status'>) => void;
  updateLearningNeedRequestStatus: (id: string, status: LearningNeedStatus, adminComment?: string) => void;
  deleteLearningNeedRequest: (id: string) => void;

  staffDataErrors: { attendance: boolean; journals: boolean; expenses: boolean; assignments: boolean };
  expenses: import('../types').ExpenseRecord[];
  addExpenseRecord: (record: Omit<import('../types').ExpenseRecord, 'id' | 'createdAt' | 'status'>) => Promise<boolean>;
  updateExpenseStatus: (id: string, status: import('../types').ExpenseRecord['status']) => Promise<boolean>;

  // Staff Journals
  staffJournals: import('../types').StaffJournalRecord[];
  addStaffJournal: (record: Omit<import('../types').StaffJournalRecord, 'id' | 'createdAt'>) => Promise<boolean>;

  // Staff Assignments (Ketua Sarpras Task Delegation)
  staffAssignments: StaffAssignedTask[];
  addStaffAssignment: (task: Omit<StaffAssignedTask, 'id' | 'createdAt'>) => Promise<boolean>;
  updateStaffAssignmentStatus: (id: string, status: StaffAssignedTask['status'], completionNotes?: string) => Promise<boolean>;
  deleteStaffAssignment: (id: string) => Promise<boolean>;

  // Staff Attendance Direct (Bypass tanpa batasan)
  markStaffAttendanceDirect: (staffId: string, status: AttendanceRecord['status'], date?: string, clockInTime?: string, notes?: string) => Promise<boolean>;

  // Geofence & Location Settings
  geofenceSettings: GeofenceSettings;
  updateGeofenceSettings: (settings: Partial<GeofenceSettings>) => Promise<boolean>;

  // Academic Mode Settings (Peralihan KBM Reguler, UTS, UAS per Unit)
  academicSettings: AcademicSettings;
  updateAcademicSettings: (settings: Partial<AcademicSettings>) => Promise<boolean>;

  // ====== EXAM MODULE (UTS & UAS) ======
  examEvents: ExamEvent[];
  examSessions: ExamSession[];
  fetchExamEvents: () => Promise<ExamEvent[]>;
  fetchExamSessions: (params?: { eventId?: string; date?: string; unit?: string; teacherId?: string }) => Promise<ExamSession[]>;
  createExamEvent: (event: Omit<ExamEvent, 'id' | 'createdAt'>) => Promise<ExamEvent | null>;
  updateExamEvent: (id: string, updates: Partial<ExamEvent>) => Promise<boolean>;
  deleteExamEvent: (id: string) => Promise<boolean>;
  createExamSession: (session: {
    eventId: string;
    date: string;
    sessionName: string;
    startTime: string;
    endTime: string;
    durationMinutes?: number;
    subject: string;
    targetClass: string;
    roomName: string;
    customRate?: number;
    proctorTeacherIds: string[];
  }) => Promise<ExamSession | null>;
  addExamSessionsBulk: (eventId: string, sessions: any[], newEvent?: Pick<ExamEvent, 'title' | 'unit' | 'type'>) => Promise<{ success: boolean; sessionsCount: number; proctorsCount: number }>;
  deleteExamSession: (id: string) => Promise<boolean>;
  assignExamBadal: (proctorId: string, replacementTeacherId: string, reason?: string) => Promise<boolean>;
  clockInExamProctor: (sessionId: string, proctorId?: string, location?: any, photoUrl?: string) => Promise<AttendanceRecord | null>;
  submitExamReport: (data: {
    sessionId: string;
    attendanceId: string;
    proctorId?: string;
    totalSantri: number;
    presentCount: number;
    absentCount: number;
    sickCount: number;
    permitCount: number;
    violationNotes?: string;
    handoverConfirmed?: boolean;
  }) => Promise<boolean>;

  // ====== TAHFIDZ PAYROLL INTEGRATION ======
  tahfidzPayroll: import('../types').TahfidzPayrollSummary | null;
  fetchTahfidzPayroll: (bulan: number, tahun: number) => Promise<import('../types').TahfidzPayrollSummary>;
  checkTahfidzConnection: () => Promise<boolean>;

  // Reset & Sync
  refreshData: (options?: { keepView?: boolean }) => Promise<void>;
  isLoading: boolean;
}

const HRISContext = createContext<HRISContextType | undefined>(undefined);

const STORAGE_KEYS = {
  TEACHERS: 'hris_pbq_teachers_v1',
  SCHEDULES: 'hris_pbq_schedules_v1',
  ATTENDANCES: 'hris_pbq_attendances_v1',
  BADAL: 'hris_pbq_badal_v1',
  CURRENT_USER_ID: 'hris_pbq_current_user_id_v1',
  CURRENT_ROLE: 'hris_pbq_current_role_v1',
  PERIOD: 'hris_pbq_period_v1',
};

export const HRISProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [schedules, setSchedules] = useState<ClassSchedule[]>([]);
  const [attendances, setAttendances] = useState<AttendanceRecord[]>([]);
  const [dashboardDataError, setDashboardDataError] = useState(false);
  const [badalAssignments, setBadalAssignments] = useState<BadalAssignment[]>([]);
  const [learningNeedRequests, setLearningNeedRequests] = useState<LearningNeedRequest[]>([]);
  const [expenses, setExpenses] = useState<import('../types').ExpenseRecord[]>([]);
  const [staffDataErrors,setStaffDataErrors] = useState({ attendance:false, journals:false, expenses:false, assignments:false });
  const [staffJournals, setStaffJournals] = useState<import('../types').StaffJournalRecord[]>([]);
  const [staffAssignments, setStaffAssignments] = useState<StaffAssignedTask[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [geofenceSettings, setGeofenceSettings] = useState<GeofenceSettings>(DEFAULT_GEOFENCE_SETTINGS);
  const [academicSettings, setAcademicSettings] = useState<AcademicSettings>(DEFAULT_ACADEMIC_SETTINGS);
  const [examEvents, setExamEvents] = useState<ExamEvent[]>([]);
  const [examSessions, setExamSessions] = useState<ExamSession[]>([]);
  const [payrollResult, setPayrollResult] = useState<{ key: string; data: MonthlyPayrollSummary } | null>(null);
  const payrollGeneration = useRef(0);
  const tahfidzGeneration = useRef(0);
  const [isLoading, setIsLoading] = useState(true);

  // Derived current user object - with array check safety
  const [currentUserId, setCurrentUserId] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.CURRENT_USER_ID);
    return saved || '';
  });

  const [currentRole, setCurrentRoleState] = useState<UserRole>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.CURRENT_ROLE);
    return (saved as UserRole) || 'GURU';
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    const saved = localStorage.getItem('hris_pbq_auth_v1');
    if (saved !== 'true') return false;
    
    // Validasi apakah sesi 10 menit (600.000 ms) masih berlaku
    const lastActivity = Number(localStorage.getItem('hris_pbq_session_last_activity') || 0);
    if (!lastActivity || Date.now() - lastActivity > 10 * 60 * 1000) {
      localStorage.removeItem('hris_pbq_session_last_activity');
      localStorage.setItem('hris_pbq_auth_v1', 'false');
      // Flag to clear better-auth session as well
      localStorage.setItem('hris_pbq_force_signout', 'true');
      return false;
    }
    return true;
  });

  const [currentPath, setCurrentPath] = useState<string>(() => {
    const saved = localStorage.getItem('hris_pbq_path_v1');
    return saved || '/dashboard/guru';
  });

  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.PERIOD);
    const current = getCurrentIndonesianPeriod();
    const parsed = parseHrisPeriod(saved);
    return parsed ? periodLabel(parsed) : current;
  });

  const payrollKey = isAuthenticated && currentUserId ? JSON.stringify([currentUserId, currentRole, selectedPeriod]) : '';
  const payrollSummary = payrollKey && payrollResult?.key === payrollKey ? payrollResult.data : null;

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('hris_pbq_dark_mode_v1');
      if (saved !== null) {
        return saved === 'true' || saved === '"true"';
      }
      return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  const currentUser: Teacher = teachers.find(teacher => teacher.id === currentUserId) ?? {
    id: '', nip: '', name: '', position: 'Guru', unit: 'UMUM',
    baseSalary: 0, hourlyRate: 0, dailyTransport: 0, role: currentRole, isActive: false,
  };

  const fetchAllData = async (keepView = false) => {
    if (!keepView) setIsLoading(true);
    let loaded = false;
    const payrollRequest = ++payrollGeneration.current;
    try {
      const [tRes, sRes, aRes, bRes, lRes, lnRes, gRes, acRes, stRes, seRes, saRes, pRes, eeRes, esRes] = await Promise.all([
        fetch('/api/teachers'),
        fetch('/api/schedules'),
        fetch('/api/attendances'),
        fetch('/api/badal'),
        fetch('/api/audit-logs'),
        fetch('/api/learning-needs'),
        fetch('/api/settings/geofence'),
        fetch('/api/settings/academic'),
        fetch('/api/staff-tasks'),
        fetch('/api/staff-expenses'),
        fetch('/api/staff-assignments'),
        payrollKey ? fetch('/api/payroll?' + new URLSearchParams({ period: selectedPeriod }), { cache: 'no-store' }) : Promise.resolve(null),
        fetch('/api/exam-events'),
        fetch('/api/exam-sessions')
      ]);

      const [t, s, a, b, l, ln, g, ac, st, se, sa, p, ee, es] = await Promise.all([
        tRes.json(),
        sRes.json(),
        aRes.json(),
        bRes.json(),
        lRes.ok ? lRes.json() : [],
        lnRes.json(),
        gRes.ok ? gRes.json() : null,
        acRes.ok ? acRes.json() : null,
        stRes.ok ? stRes.json() : [],
        seRes.ok ? seRes.json() : [],
        saRes.ok ? saRes.json() : [],
        pRes?.ok ? pRes.json() : null,
        eeRes.ok ? eeRes.json() : [],
        esRes.ok ? esRes.json() : []
      ]);

      loaded = [tRes, sRes, aRes].every(res => res.ok) && [t, s, a].every(Array.isArray);
      setDashboardDataError(!loaded);
      setStaffDataErrors({ attendance:!loaded, journals:!stRes.ok || !Array.isArray(st), expenses:!seRes.ok || !Array.isArray(se), assignments:!saRes.ok || !Array.isArray(sa) });
      setStaffJournals(Array.isArray(st) ? st : []);
      setExpenses(Array.isArray(se) ? se : []);
      setStaffAssignments(Array.isArray(sa) ? sa : []);
      if (Array.isArray(ee)) setExamEvents(ee);
      if (Array.isArray(es)) setExamSessions(es);
      if (payrollRequest === payrollGeneration.current) {
        setPayrollResult(p?.period === selectedPeriod && Array.isArray(p.items) ? { key: payrollKey, data: p } : null);
      }

      setTeachers(Array.isArray(t) ? t : []);
      setSchedules(Array.isArray(s) ? s : []);
      setAttendances(Array.isArray(a) ? a : []);
      setBadalAssignments(Array.isArray(b) ? b : []);
      setLearningNeedRequests(Array.isArray(ln) ? ln : []);
      if (Array.isArray(l) && l.length > 0) {
        setAuditLogs(l);
      }
      if (g && g.latitude !== undefined && g.longitude !== undefined) {
        setGeofenceSettings({
          id: g.id || 'default_geofence',
          name: g.name || "Baitul Qur'an Al-Ikhwan Central Campus",
          latitude: Number(g.latitude),
          longitude: Number(g.longitude),
          radiusMeters: Number(g.radiusMeters || 150),
          strictMode: g.strictMode !== undefined ? Boolean(g.strictMode) : true,
          enableMockBypass: g.enableMockBypass !== undefined ? Boolean(g.enableMockBypass) : true,
          addressNotes: g.addressNotes || '',
          updatedAt: g.updatedAt || new Date().toISOString(),
          updatedBy: g.updatedBy || 'Administrator',
        });
      }
      if (ac && (ac.pesantrenMode || ac.smpMode || ac.maMode)) {
        setAcademicSettings({
          id: ac.id || 'default_academic',
          smpMode: ac.smpMode || 'REGULER',
          maMode: ac.maMode || 'REGULER',
          pesantrenMode: ac.pesantrenMode || 'REGULER',
          updatedAt: ac.updatedAt || new Date().toISOString(),
          updatedBy: ac.updatedBy || 'Administrator',
        });
      }
    } catch (error) {
      setDashboardDataError(true);
      setStaffDataErrors({ attendance:true, journals:true, expenses:true, assignments:true });
      console.error('Failed to fetch data', error);
    } finally {
      if (!keepView) setIsLoading(false);
    }
    return loaded;
  };

  const refreshAttendances = async () => {
    try {
      const res = await fetch('/api/attendances');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setAttendances(data);
        }
      }
    } catch (err) {
      console.error('Failed to refresh attendances:', err);
    }
  };

  // ====== EXAM MODULE (UTS & UAS) ======
  const fetchExamEvents = async (): Promise<ExamEvent[]> => {
    try {
      const res = await fetch('/api/exam-events');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setExamEvents(data);
          return data;
        }
      }
    } catch (e) {
      console.error('Failed to fetch exam events:', e);
    }
    return [];
  };

  const fetchExamSessions = async (params?: { eventId?: string; date?: string; unit?: string; teacherId?: string }): Promise<ExamSession[]> => {
    try {
      const query = new URLSearchParams();
      if (params?.eventId) query.append('eventId', params.eventId);
      if (params?.date) query.append('date', params.date);
      if (params?.unit) query.append('unit', params.unit);
      if (params?.teacherId) query.append('teacherId', params.teacherId);
      const url = `/api/exam-sessions${query.toString() ? `?${query.toString()}` : ''}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setExamSessions(data);
          return data;
        }
      }
    } catch (e) {
      console.error('Failed to fetch exam sessions:', e);
    }
    return [];
  };

  const createExamEvent = async (event: Omit<ExamEvent, 'id' | 'createdAt'>): Promise<ExamEvent | null> => {
    try {
      const res = await fetch('/api/exam-events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event)
      });
      if (!res.ok) throw new Error('Gagal membuat event ujian');
      const data = await res.json();
      await fetchExamEvents();
      toast.success('Event Ujian Berhasil Dibuat', { description: data.title });
      return data;
    } catch (err: any) {
      toast.error('Gagal Membuat Event Ujian', { description: err.message });
      return null;
    }
  };

  const updateExamEvent = async (id: string, updates: Partial<ExamEvent>): Promise<boolean> => {
    try {
      const res = await fetch(`/api/exam-events/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'Gagal memperbarui event ujian');
      await fetchExamEvents();
      toast.success('Event Ujian Diperbarui');
      return true;
    } catch (err: any) {
      toast.error('Gagal Update Event Ujian', { description: err.message });
      return false;
    }
  };

  const deleteExamEvent = async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/exam-events/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'Gagal menghapus event ujian');
      await fetchExamEvents();
      await fetchExamSessions();
      toast.success('Event Ujian Dihapus Beserta Sesi & Pengawasnya');
      return true;
    } catch (err: any) {
      toast.error('Gagal Hapus Event Ujian', { description: err.message });
      return false;
    }
  };

  const createExamSession = async (session: any): Promise<ExamSession | null> => {
    try {
      const res = await fetch('/api/exam-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(session)
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'Gagal membuat sesi ujian');
      const data = await res.json();
      await fetchExamSessions();
      toast.success('Sesi Ujian Berhasil Ditambahkan');
      return data;
    } catch (err: any) {
      toast.error('Gagal Tambah Sesi Ujian', { description: err.message });
      return null;
    }
  };

  const addExamSessionsBulk = async (eventId: string, sessions: any[], newEvent?: Pick<ExamEvent, 'title' | 'unit' | 'type'>): Promise<{ success: boolean; sessionsCount: number; proctorsCount: number }> => {
    try {
      const res = await fetch('/api/exam-sessions/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, sessions, newEvent })
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Gagal mengunggah jadwal ujian massal');
      }
      const result = await res.json();
      if (newEvent) await fetchExamEvents();
      await fetchExamSessions();
      toast.success('Jadwal Ujian Berhasil Diunggah!', {
        description: `Berhasil menambahkan ${result.sessionsCount} sesi ujian & ${result.proctorsCount} penugasan pengawas.`
      });
      return result;
    } catch (err: any) {
      toast.error('Unggah Jadwal Gagal', { description: err.message });
      return { success: false, sessionsCount: 0, proctorsCount: 0 };
    }
  };

  const deleteExamSession = async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/exam-sessions/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'Gagal menghapus sesi ujian');
      await fetchExamSessions();
      toast.success('Sesi Ujian Dihapus');
      return true;
    } catch (err: any) {
      toast.error('Gagal Hapus Sesi Ujian', { description: err.message });
      return false;
    }
  };

  const assignExamBadal = async (proctorId: string, replacementTeacherId: string, reason?: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/exam-proctors/assign-badal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proctorId,
          replacementTeacherId,
          reason,
          assignedBy: currentUser.name || 'Admin'
        })
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Gagal menunjuk guru badal');
      }
      await fetchExamSessions();
      toast.success('Guru Badal Pengawas Berhasil Ditugaskan!');
      return true;
    } catch (err: any) {
      toast.error('Gagal Menunjuk Badal Pengawas', { description: err.message });
      return false;
    }
  };

  const clockInExamProctor = async (sessionId: string, proctorId?: string, location?: any, photoUrl?: string): Promise<AttendanceRecord | null> => {
    try {
      const res = await fetch('/api/exam-attendances/clock-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          proctorId,
          teacherId: currentUser.id,
          clockInTime: getWibClock().time,
          location,
          photoUrl
        })
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Gagal melakukan presensi pengawas');
      }
      const record = await res.json();
      setAttendances(prev => {
        const idx = prev.findIndex(a => a.id === record.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = record;
          return next;
        }
        return [record, ...prev];
      });
      await fetchExamSessions();
      toast.success('Presensi Pengawas Berhasil!', {
        description: `Status: ${record.lateCategory === 'TEPAT_WAKTU' ? 'Tepat Waktu' : 'Terlambat ' + record.lateMinutes + ' menit'}`
      });
      return record;
    } catch (err: any) {
      toast.error('Presensi Pengawas Gagal', { description: err.message });
      return null;
    }
  };

  const submitExamReport = async (data: {
    sessionId: string;
    attendanceId: string;
    proctorId?: string;
    totalSantri: number;
    presentCount: number;
    absentCount: number;
    sickCount: number;
    permitCount: number;
    violationNotes?: string;
    handoverConfirmed?: boolean;
  }): Promise<boolean> => {
    try {
      const res = await fetch('/api/exam-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Gagal menyimpan Berita Acara Ujian');
      }
      const report = await res.json();
      setAttendances(prev => prev.map(a => a.id === data.attendanceId ? { ...a, status: 'SELESAI', notes: data.violationNotes || 'BAP Ujian Selesai', examReport: report } : a));
      await fetchExamSessions();
      toast.success('Berita Acara Pengawasan Berhasil Disimpan!', {
        description: 'Tugas pengawasan ujian selesai dan kafa\'ah tercatat.'
      });
      return true;
    } catch (err: any) {
      toast.error('Gagal Menyimpan BAP', { description: err.message });
      return false;
    }
  };

  async function mutateStaffRecord(path: string, method: string, value: unknown, fallback: string) {
    try {
      const res = await fetch(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
      const data = await res.json().catch(()=>null);
      if (!res.ok || !data?.id) {
        toast.error(data?.error || fallback);
        return null;
      }
      return data;
    } catch {
      toast.error(fallback);
      return null;
    }
  }

  const addExpenseRecord: HRISContextType['addExpenseRecord'] = async (record) => {
    const saved = await mutateStaffRecord('/api/staff-expenses','POST',{...record,id:'EXP-'+crypto.randomUUID()},'Belanja belum tersimpan.');
    if (!saved) return false;
    setExpenses(prev=>[saved,...prev.filter(r=>r.id!==saved.id)]);
    void logActivity('ADD_EXPENSE','SYSTEM',`Pengajuan belanja: ${record.description}`);
    return true;
  };
  const updateExpenseStatus: HRISContextType['updateExpenseStatus'] = async (id,status) => {
    const saved = await mutateStaffRecord('/api/staff-expenses/'+encodeURIComponent(id),'PATCH',{status},'Status belanja belum tersimpan.');
    if (!saved) return false;
    setExpenses(prev=>prev.map(e=>e.id===id?saved:e));
    void logActivity('UPDATE_EXPENSE_STATUS','SYSTEM',`Status belanja ${id} diubah menjadi ${status}`);
    return true;
  };
  const addStaffJournal: HRISContextType['addStaffJournal'] = async (record) => {
    const saved = await mutateStaffRecord('/api/staff-tasks','POST',{...record,id:'JRNL-'+crypto.randomUUID()},'Jurnal belum tersimpan.');
    if (!saved) return false;
    setStaffJournals(prev=>[saved,...prev.filter(r=>r.id!==saved.id)]);
    void logActivity('ADD_JOURNAL','SYSTEM',`Pengisian jurnal: ${record.staffName}`);
    return true;
  };

  // ====== STAFF ASSIGNMENTS (KETUA SARPRAS) ======
  const addStaffAssignment: HRISContextType['addStaffAssignment'] = async (task) => {
    const saved = await mutateStaffRecord('/api/staff-assignments','POST',{ ...task, id:'TSK-'+crypto.randomUUID() },'Tugas belum tersimpan.');
    if (!saved) return false;
    setStaffAssignments(prev=>[saved,...prev.filter(r=>r.id!==saved.id)]);
    void logActivity('ADD_STAFF_TASK','SYSTEM',`Penugasan staf [${task.category}]: ${task.title} untuk ${task.staffName}`);
    toast.success('Tugas berhasil didelegasikan.');
    return true;
  };
  const updateStaffAssignmentStatus: HRISContextType['updateStaffAssignmentStatus'] = async (id,status,completionNotes) => {
    const saved = await mutateStaffRecord('/api/staff-assignments/'+encodeURIComponent(id),'PATCH',{
      status, ...(completionNotes!==undefined?{ completionNotes }:{}),
      ...(status==='COMPLETED'?{completedAt:new Date().toISOString()}:{completedAt:null}),
    },'Status tugas belum tersimpan.');
    if (!saved) return false;
    setStaffAssignments(prev=>prev.map(r=>r.id===id?saved:r));
    toast.success('Status tugas diperbarui.');
    return true;
  };
  const deleteStaffAssignment: HRISContextType['deleteStaffAssignment'] = async (id) => {
    try {
      const res=await fetch('/api/staff-assignments/'+encodeURIComponent(id),{method:'DELETE'});
      const data=await res.json().catch(()=>null);
      if (!res.ok || !data?.success) throw new Error('Gagal menghapus tugas.');
      setStaffAssignments(prev=>prev.filter(r=>r.id!==id));
      toast.success('Tugas staf berhasil dihapus.');
      return true;
    } catch {
      toast.error('Gagal menghapus tugas staf.');
      return false;
    }
  };

  // ====== STAFF ATTENDANCE DIRECT (BYPASS) ======
  const markStaffAttendanceDirect = async (
    staffId: string, 
    status: AttendanceRecord['status'], 
    date?: string, 
    clockInTime?: string, 
    notes?: string
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/staff-attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId, status, date, clockInTime, notes })
      });

      if (res.ok) {
        const data = await res.json();
        const staff = teachers.find(t => t.id === staffId);
        toast.success(`Presensi ${staff?.name || 'staf'} berhasil dicatat (${status})`);
        await refreshAttendances();
        logActivity('STAFF_ATTENDANCE_OVERRIDE', 'SYSTEM', `Presensi staf ${staff?.name || staffId} diatur ke ${status} oleh Ketua Sarpras`);
        return true;
      } else {
        toast.error('Gagal mencatat presensi staf');
        return false;
      }
    } catch (err) {
      console.error('Error marking staff attendance:', err);
      toast.error('Koneksi terputus saat mencatat presensi');
      return false;
    }
  };

  const refreshData: HRISContextType['refreshData'] = async ({ keepView = false } = {}) => {
    try {
      if (!await fetchAllData(keepView)) throw new Error('Dashboard data unavailable');
      toast.success('Data sistem berhasil diperbarui dari server');
    } catch (error) {
      console.error('Failed to refresh data', error);
      toast.error('Gagal memperbarui data dari server');
    }
  };

  useEffect(() => {
    void fetchAllData();
    return () => { payrollGeneration.current++; tahfidzGeneration.current++; };
  }, [currentUserId, currentRole, selectedPeriod, isAuthenticated]);

  // Sync to local storage for auth/path only
  useEffect(() => {
    localStorage.setItem('hris_pbq_auth_v1', JSON.stringify(isAuthenticated));
  }, [isAuthenticated]);

  // Check if we need to force sign out from better-auth due to overnight expiry
  useEffect(() => {
    if (localStorage.getItem('hris_pbq_force_signout') === 'true') {
      authClient.signOut({}).finally(() => {
        localStorage.removeItem('hris_pbq_force_signout');
      });
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('hris_pbq_dark_mode_v1', isDarkMode ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  useEffect(() => {
    localStorage.setItem('hris_pbq_path_v1', currentPath);
  }, [currentPath]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, currentUserId);
  }, [currentUserId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CURRENT_ROLE, currentRole);
  }, [currentRole]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.PERIOD, selectedPeriod);
  }, [selectedPeriod]);

  const logActivity = async (
    action: string,
    category: AuditCategory,
    details: string,
    severity: AuditSeverity = 'INFO',
    userOverride?: { id: string; name: string; role: UserRole }
  ) => {
    const user = userOverride || {
      id: currentUser?.id || 'SYSTEM',
      name: currentUser?.name || 'Administrator',
      role: currentRole || 'ADMIN',
    };

    const newLog: AuditLog = {
      id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action,
      category,
      details,
      severity,
      timestamp: new Date().toISOString(),
    };

    setAuditLogs((prev) => [newLog, ...prev]);

    try {
      await fetch('/api/audit-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLog),
      });
    } catch (err) {
      console.error('Failed to persist audit log', err);
    }
  };

  const login = (role: UserRole, teacherId?: string) => {
    const now = Date.now();
    localStorage.setItem('hris_pbq_session_last_activity', now.toString());
    setIsAuthenticated(true);
    setCurrentRoleState(role);
    if (teacherId) setCurrentUserId(teacherId);

    const targetUser = teachers.find(t => t.id === teacherId) || currentUser;
    logActivity(
      'LOGIN',
      'AUTH',
      `Login berhasil ke sistem sebagai ${getRoleDisplayName(role, targetUser.position)} (${targetUser.name})`,
      'INFO',
      { id: targetUser.id, name: targetUser.name, role }
    );
    
    // Trigger path change based on role
    if (role === 'GURU') setCurrentPath('/dashboard/guru');
    else if (role === 'ADMIN') setCurrentPath('/dashboard/admin');
    else if (isKepsekRole(role)) setCurrentPath('/dashboard/kepsek/audit');
    else if (role === 'STAFF') setCurrentPath('/dashboard/staff');
    else if (role === 'KETUA_SARPRAS') setCurrentPath('/dashboard/sarpras');

    toast.success(`Selamat datang, ${targetUser.name}!`);
  };

  const logout = async () => {
    logActivity(
      'LOGOUT',
      'AUTH',
      `Pengguna ${currentUser?.name} (${currentRole}) telah keluar dari sistem`,
      'INFO'
    );
    
    // 1. Await signout FIRST so the backend cookie is cleared
    // before any React state changes trigger LoginPage to remount.
    try {
      await authClient.signOut({ fetchOptions: {} });
    } catch (e) {
      console.error('Failed to sign out from better-auth', e);
    }
    
    // 2. Clear all browser storages
    localStorage.clear();
    sessionStorage.clear();
    
    // 3. Force a full page reload to reset all React states cleanly
    window.location.replace('/');
  };

  const toggleDarkMode = () => {
    setIsDarkMode((prev) => !prev);
  };

  const setCurrentUserById = (teacherId: string) => {
    const target = teachers.find((t) => t.id === teacherId);
    if (target) {
      setCurrentUserId(teacherId);
      setCurrentRoleState(target.role);
    }
  };

  const setCurrentRole = (role: UserRole) => {
    setCurrentRoleState(role);
    if (role === 'GURU') setCurrentPath('/dashboard/guru');
    else if (role === 'ADMIN') setCurrentPath('/dashboard/admin');
    else if (isKepsekRole(role)) setCurrentPath('/dashboard/kepsek');
    else if (role === 'STAFF') setCurrentPath('/dashboard/staff');
  };

  // Clock In Action
  const clockIn = async (scheduleId: string, timeString?: string, notes?: string, location?: { latitude: number; longitude: number; accuracy?: number }): Promise<AttendanceRecord> => {
    const schedule = schedules.find((s) => s.id === scheduleId);
    if (!schedule) throw new Error('Jadwal tidak ditemukan');

    const todayStr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const existingAtt = attendances.find(a => a.scheduleId === scheduleId && a.date === todayStr);

    // Prevent duplicate clock-in if already completed or has recorded leave
    if (existingAtt && (existingAtt.status === 'SELESAI' || existingAtt.status === 'IZIN' || existingAtt.status === 'SAKIT')) {
      toast.warning('Presensi untuk sesi KBM ini sudah tercatat/selesai dan tidak dapat dilakukan kembali.');
      return existingAtt;
    }

    const now = new Date();
    const actualClockIn = timeString || getWibClock(now).time;

    // Validate that attendance is strictly within designated schedule day and time window
    const timeValidation = validateScheduleTimeWindow(schedule, actualClockIn, now);
    if (!timeValidation.canClockIn) {
      toast.error(timeValidation.message);
      throw new Error(timeValidation.message);
    }

    // Check if there is an approved badal assignment for this schedule today
    const activeBadal = badalAssignments.find(
      (b) => b.scheduleId === scheduleId && (b.date === todayStr || !b.date) && (b.status === 'APPROVED' || b.status === 'COMPLETED')
    );

    const actualTeacherId = activeBadal ? activeBadal.badalTeacherId : currentUser.id;
    const isBadal = !!activeBadal && activeBadal.badalTeacherId === currentUser.id;

    const teacherForLate = teachers.find(t => t.id === actualTeacherId) || currentUser;
    const { lateMinutes, category, penalty } = calculateLatePenalty(
      actualClockIn, 
      schedule.startTime,
      teacherForLate.dailyTransport,
      schedule.hours,
      teacherForLate.hourlyRate
    );

    const newRecord: AttendanceRecord = {
      id: existingAtt?.id || `ATT-${Date.now()}`,
      scheduleId,
      teacherId: schedule.teacherId,
      actualTeacherId,
      isBadal,
      date: todayStr,
      clockInTime: actualClockIn,
      lateMinutes,
      lateCategory: category,
      latePenalty: penalty,
      status: 'HADIR_JURNAL_KOSONG',
      notes: notes || (isBadal ? `Clock-in sebagai Guru Badal menggantikan ${teachers.find(t => t.id === schedule.teacherId)?.name || 'Guru Asal'}` : undefined),
    };

    const response = await fetch('/api/attendances', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newRecord, location }),
    });
    const saved = await response.json().catch(() => null);
    if (!response.ok || !saved?.id) throw new Error(saved?.error || 'Presensi gagal disimpan. Coba lagi.');
    setAttendances(prev => [
      saved,
      ...prev.filter(a => a.scheduleId !== scheduleId || a.date !== todayStr),
    ]);
    toast.success(`Presensi Berhasil: ${schedule.subject} (${schedule.className})`);

    logActivity(
      'CLOCK_IN',
      'KBM',
      `Presensi Masuk KBM: ${schedule.subject} (${schedule.className}) jam ${actualClockIn} oleh ${teacherForLate.name}${isBadal ? ' (Guru Badal)' : ''} [${category.replace('_', ' ')}]`,
      category === 'TEPAT_WAKTU' ? 'INFO' : 'WARNING'
    );

    return saved;
  };

  // Submit Jurnal Mengajar
  const submitJournal = async (
    attendanceId: string,
    journalInput: Partial<TeachingJournal> & { topic: string; studentAttendance: StudentAttendance; studentAttendanceReviewed?: boolean; studentAttendancesList?: { studentId: string, status: string, notes?: string }[] }
  ) => {
    const todayStr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const targetAtt = attendances.find(a => a.id === attendanceId || (journalInput.scheduleId && a.scheduleId === journalInput.scheduleId && a.date === todayStr));
    
    // Prevent re-submission if already completed
    if (targetAtt && targetAtt.status === 'SELESAI' && targetAtt.journal) {
      toast.info('Jurnal KBM sesi ini telah dikunci & selesai.');
      return true;
    }

    const scheduleId = journalInput.scheduleId || targetAtt?.scheduleId || 'SCH-01';
    const date = journalInput.date || targetAtt?.date || todayStr;
    const teacherId = journalInput.teacherId || targetAtt?.actualTeacherId || targetAtt?.teacherId || currentUser?.id || 'T-08';

    const journalId = journalInput.id || `JRN-${Date.now()}`;
    const { studentAttendancesList, ...restInput } = journalInput;
    const newJournal: TeachingJournal = {
      ...restInput,
      id: journalId,
      attendanceId,
      scheduleId,
      date,
      teacherId,
      filledAt: new Date().toISOString(),
    };

    try {
      const res = await fetch('/api/journals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newJournal,
          studentAttendancesList: journalInput.studentAttendancesList,
          studentAttendanceReviewed: journalInput.studentAttendanceReviewed,
          totalStudents: journalInput.studentAttendance?.totalStudents ?? 0,
          presentCount: journalInput.studentAttendance?.presentCount ?? 0,
          sickCount: journalInput.studentAttendance?.sickCount ?? 0,
          permittedCount: journalInput.studentAttendance?.permittedCount ?? 0,
          absentCount: journalInput.studentAttendance?.absentCount ?? 0,
        })
      });

      if (res.ok) {
        await refreshAttendances();
        toast.success('Jurnal KBM berhasil disimpan & terverifikasi selesai');
        logActivity(
          'SUBMIT_JOURNAL',
          'KBM',
          `Jurnal KBM terisi: "${journalInput.topic}" (Kehadiran: ${journalInput.studentAttendance.presentCount}/${journalInput.studentAttendance.totalStudents} santri)`,
          'INFO'
        );
        return true;
      } else {
        const errJson = await res.json().catch(() => ({}));
        console.error('Failed to submit journal to server:', errJson);
        toast.error(errJson.error || 'Gagal menyimpan jurnal ke server');
        return false;
      }
    } catch (err) {
      console.error('Error submitting journal:', err);
      toast.error('Koneksi terputus saat menyimpan jurnal');
      return false;
    }
  };

  // Direct status mark (e.g. Alpa, Izin, Sakit)
  const markAttendanceDirect = (
    scheduleId: string,
    teacherId: string,
    status: AttendanceRecord['status'],
    notes?: string
  ) => {
    const todayStr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const newRecord: AttendanceRecord = {
      id: `ATT-${Date.now()}`,
      scheduleId,
      teacherId,
      actualTeacherId: teacherId,
      isBadal: false,
      date: todayStr,
      lateMinutes: 0,
      lateCategory: 'TEPAT_WAKTU',
      latePenalty: 0,
      status,
      notes,
    };

    fetch('/api/attendances', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newRecord)
    }).then(res => res.json()).then(() => {
      refreshAttendances();
      toast.success(`Status presensi diperbarui menjadi ${status}`);
    });

    const tName = teachers.find(t => t.id === teacherId)?.name || teacherId;
    logActivity(
      'MARK_ATTENDANCE',
      'KBM',
      `Penetapan status kehadiran langsung: ${tName} berstatus ${status}${notes ? ` (${notes})` : ''}`,
      status === 'ALPA' ? 'CRITICAL' : 'WARNING'
    );
  };

  // Guru Badal Handlers
  const createBadalAssignment = (data: Omit<BadalAssignment, 'id' | 'createdAt'> & { id?: string; status?: 'PENDING' | 'APPROVED' | 'COMPLETED'; createdAt?: string }) => {
    const newBadal: BadalAssignment = {
      ...data,
      id: data.id || `BDL-${Date.now()}`,
      status: data.status || 'APPROVED',
      badalTeacherId: data.badalTeacherId || '',
      createdAt: data.createdAt || new Date().toISOString(),
    };

    setBadalAssignments(prev => [newBadal, ...prev.filter(b => b.id !== newBadal.id)]);

    fetch('/api/badal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newBadal)
    }).then(() => fetchAllData()).catch(err => {
      console.error('Failed to save badal to server:', err);
    });

    const orig = teachers.find(t => t.id === data.originalTeacherId)?.name || data.originalTeacherId;
    const badal = teachers.find(t => t.id === data.badalTeacherId)?.name || (data.badalTeacherId ? data.badalTeacherId : 'Menunggu Penetapan Kepsek');
    
    logActivity(
      'ASSIGN_BADAL',
      'BADAL',
      newBadal.status === 'PENDING'
        ? `Pengajuan Izin Guru: ${orig} (${data.reason}) - Menunggu Persetujuan & Penugasan Badal oleh Kepala Sekolah`
        : `Penugasan Badal Baru: ${badal} menggantikan ${orig} (${data.reason})`,
      newBadal.status === 'PENDING' ? 'WARNING' : 'INFO'
    );
  };

  const approveBadalAssignment = (badalId: string, assignedBadalTeacherId?: string) => {
    const patchBody: { status: 'APPROVED'; badalTeacherId?: string } = { status: 'APPROVED' };
    if (assignedBadalTeacherId) {
      patchBody.badalTeacherId = assignedBadalTeacherId;
    }

    setBadalAssignments(prev =>
      prev.map(b => (b.id === badalId ? { ...b, ...patchBody } : b))
    );

    // Also update or insert attendance for this schedule to enable badal teacher clock-in
    const targetBadal = badalAssignments.find(b => b.id === badalId);
    if (targetBadal) {
      const finalBadalTeacherId = assignedBadalTeacherId || targetBadal.badalTeacherId;
      if (finalBadalTeacherId) {
        const existingAtt = attendances.find(a => a.scheduleId === targetBadal.scheduleId && a.date === targetBadal.date);
        const updatedAtt: AttendanceRecord = existingAtt ? {
          ...existingAtt,
          actualTeacherId: finalBadalTeacherId,
          isBadal: true,
          status: 'GURU_BADAL'
        } : {
          id: `ATT-BDL-${Date.now()}`,
          scheduleId: targetBadal.scheduleId,
          teacherId: targetBadal.originalTeacherId,
          actualTeacherId: finalBadalTeacherId,
          isBadal: true,
          date: targetBadal.date,
          lateMinutes: 0,
          lateCategory: 'TEPAT_WAKTU',
          latePenalty: 0,
          status: 'GURU_BADAL'
        };

        setAttendances(prev => [
          updatedAtt,
          ...prev.filter(a => !(a.scheduleId === targetBadal.scheduleId && a.date === targetBadal.date))
        ]);

        fetch('/api/attendances', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedAtt)
        }).catch(err => console.error('Failed to sync badal attendance:', err));
      }
    }

    fetch(`/api/badal/${badalId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patchBody)
    }).then(() => {
      fetchAllData();
      toast.success('Pengajuan izin disetujui & Guru Badal berhasil ditugaskan');
    }).catch(err => {
      console.error('Failed to approve badal:', err);
    });

    const bTeacher = teachers.find(t => t.id === (assignedBadalTeacherId || targetBadal?.badalTeacherId));
    logActivity(
      'APPROVE_BADAL',
      'BADAL',
      `Persetujuan Pengajuan Izin & Penugasan Guru Badal (Pengganti: ${bTeacher?.name || 'Asatidz'}) oleh ${currentUser.name}`,
      'INFO'
    );
  };

  const deleteBadalAssignment = (badalId: string) => {
    fetch(`/api/badal/${badalId}`, {
      method: 'DELETE'
    }).then(() => {
      fetchAllData();
      toast.success('Penugasan guru badal berhasil dibatalkan');
    });

    logActivity(
      'DELETE_BADAL',
      'BADAL',
      `Pembatalan penugasan badal ID ${badalId} oleh ${currentUser.name}`,
      'WARNING'
    );
  };

  // Master Data Guru CRUD
  const addTeacher = async (teacherInput: Omit<Teacher, 'id'>): Promise<boolean> => {
    const newId = `T-${Date.now()}`;
    const newTeacher: Teacher = {
      ...teacherInput,
      id: newId,
    };
    try {
      const res = await fetch('/api/teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTeacher)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || 'Gagal menambahkan guru');
        return false;
      }
      await fetchAllData();
      toast.success(`Data guru ${newTeacher.name} berhasil ditambahkan`);

      logActivity(
        'CREATE_TEACHER',
        'KAFAAH',
        `Pendaftaran data guru & kafa'ah baru: ${newTeacher.name} (${newTeacher.position}, Unit ${newTeacher.unit}, Gaji Pokok: Rp ${newTeacher.baseSalary.toLocaleString('id-ID')})`,
        'WARNING'
      );
      return true;
    } catch (err) {
      toast.error('Terjadi kesalahan jaringan');
      return false;
    }
  };

  const addTeachersBulk = async (teacherInputs: Omit<Teacher, 'id'>[]) => {
    const currentCount = teachers.length;
    const colors = ['bg-emerald-700', 'bg-teal-700', 'bg-blue-700', 'bg-indigo-700', 'bg-cyan-700'];
    const newTeachers: Teacher[] = teacherInputs.map((input, idx) => {
      const nextIdx = currentCount + idx + 1;
      const cleanUsername = input.username || input.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 15) || `guru${nextIdx}`;
      return {
        ...input,
        id: `T-${Date.now()}-${idx}`,
        username: cleanUsername,
        password: input.password || undefined,
        avatarColor: input.avatarColor || colors[nextIdx % colors.length],
        isActive: input.isActive ?? true,
      };
    });

    try {
      const res = await fetch('/api/teachers/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTeachers)
      });
      if (res.ok) {
        await fetchAllData();
        toast.success(`Berhasil mengimpor ${newTeachers.length} data asatidz`);
      } else {
        for (const t of newTeachers) {
          await fetch('/api/teachers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(t)
          });
        }
        await fetchAllData();
        toast.success(`Berhasil memproses ${newTeachers.length} data asatidz (fallback mode)`);
      }

      await logActivity(
        'BULK_IMPORT_TEACHERS',
        'KAFAAH',
        `Impor massal data guru: Berhasil mengunggah ${newTeachers.length} data asatidz baru untuk tahun ajaran baru melalui template spreadsheet`,
        'WARNING'
      );

      return { success: true, count: newTeachers.length };
    } catch (err) {
      console.error('Bulk import error:', err);
      throw err;
    }
  };

  const resetTeachers = async () => { toast.info('Reset data pegawai dinonaktifkan untuk menjaga riwayat.'); };

  const updateTeacher = (id: string, updates: Partial<Teacher>) => {
    const origTeacher = teachers.find(t => t.id === id);

    // Optimistically update local state for instant UI update
    setTeachers(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));

    fetch(`/api/teachers/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    }).then(async (res) => {
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        toast.error(errorData.error || 'Gagal menyimpan pembaruan guru');
        fetchAllData();
        return;
      }
      fetchAllData();
      toast.success(`Data ${updates.name || origTeacher?.name || 'guru'} berhasil disimpan`);
    }).catch(err => {
      console.error('Failed to patch teacher:', err);
      toast.error('Terjadi kesalahan jaringan');
      fetchAllData();
    });

    const isFinancial = 'baseSalary' in updates || 'hourlyRate' in updates || 'dailyTransport' in updates || 'monthlyTransport' in updates || 'monthlyMealAllowance' in updates;
    const details = isFinancial 
      ? `Perubahan data kafa'ah ${origTeacher?.name || id}: ${updates.baseSalary !== undefined ? `Gaji Pokok -> Rp ${updates.baseSalary.toLocaleString('id-ID')}; ` : ''}${updates.hourlyRate !== undefined ? `Tarif/JP -> Rp ${updates.hourlyRate.toLocaleString('id-ID')}; ` : ''}${updates.dailyTransport !== undefined ? `Transport/Hari -> Rp ${updates.dailyTransport.toLocaleString('id-ID')}; ` : ''}${updates.monthlyTransport !== undefined ? `Transport Bulanan -> Rp ${updates.monthlyTransport.toLocaleString('id-ID')}; ` : ''}${updates.monthlyMealAllowance !== undefined ? `Uang Makan -> Rp ${updates.monthlyMealAllowance.toLocaleString('id-ID')}` : ''}`
      : `Pembaruan profil ${origTeacher?.name || id}: ${Object.keys(updates).join(', ')}`;

    logActivity(
      isFinancial ? 'UPDATE_TEACHER_RATE' : 'UPDATE_TEACHER',
      isFinancial ? 'KAFAAH' : 'SYSTEM',
      details,
      isFinancial ? 'WARNING' : 'INFO'
    );
  };

  const deleteTeacher = (id: string) => {
    void fetch(`/api/teachers/${encodeURIComponent(id)}/deactivate`, { method: 'POST' })
      .then(async response => {
        if (!response.ok) {
          const result = await response.json().catch(() => null);
          throw new Error(result?.error || 'Akun belum dapat dinonaktifkan.');
        }
        await fetchAllData();
        toast.success('Akun dinonaktifkan. Riwayat tetap tersimpan.');
      })
      .catch(error => toast.error(error instanceof Error ? error.message : 'Akun belum dapat dinonaktifkan.'));
  };

  // Master Schedule CRUD
  const requestSchedule = async (path: string, method: string, value: unknown) => {
    const res = await fetch(path, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || 'Server belum berhasil menyimpan jadwal');
    return data;
  };

  const addSchedule = async (schedule: Omit<ClassSchedule, 'id'> & { effectiveDate?: string }) => {
    const entry = await requestSchedule('/api/schedules', 'POST', schedule);
    if (!entry?.id) throw new Error('Hasil penyimpanan belum diketahui. Periksa daftar jadwal sebelum mencoba lagi.');
    void fetchAllData();
    toast.success('Jadwal baru berhasil ditambahkan');
    const name = teachers.find(t => t.id === schedule.teacherId)?.name || schedule.teacherId;
    void logActivity('CREATE_SCHEDULE', 'KBM', `Penambahan jadwal KBM: ${schedule.subject} (${schedule.className}, ${schedule.dayOfWeek} ${schedule.startTime}-${schedule.endTime}) untuk ${name}`, 'INFO');
  };

  const addSchedulesBulk = async (newSchedules: Omit<ClassSchedule, 'id'>[]) => {
    const saved = await requestSchedule('/api/schedules/bulk', 'POST', newSchedules);
    if (!Array.isArray(saved) || saved.length !== newSchedules.length || saved.some(x => !x?.id)) {
      throw new Error('Hasil impor belum diketahui. Periksa daftar jadwal sebelum mencoba lagi.');
    }
    void fetchAllData();
    toast.success(`Berhasil mengunggah ${saved.length} jadwal KBM`);
    void logActivity('BULK_IMPORT_SCHEDULES', 'KBM', `Impor massal jadwal KBM: ${saved.length} jadwal tersimpan`, 'INFO');
    return { success: true, count: saved.length };
  };

  const updateSchedule = async (id: string, updates: Partial<ClassSchedule> & { effectiveDate?: string }) => {
    const entry = await requestSchedule(`/api/schedules/${id}`, 'PATCH', updates);
    if (!entry?.id) throw new Error('Hasil penyimpanan belum diketahui. Periksa daftar jadwal sebelum mencoba lagi.');
    void fetchAllData();
    toast.success('Jadwal KBM berhasil diperbarui');
    void logActivity('UPDATE_SCHEDULE', 'KBM', `Pembaruan jadwal KBM ID ${id}: ${Object.keys(updates).join(', ')}`, 'INFO');
  };

  const retireSchedule = async (id: string, effectiveDate: string) => {
    const entry = await requestSchedule(`/api/schedules/${encodeURIComponent(id)}/retire`, 'POST', { effectiveDate });
    if (!entry?.id) throw new Error('Jadwal belum dapat diakhiri.');
    await fetchAllData();
    toast.success('Tanggal berakhir jadwal disimpan. Riwayat tetap tersedia.');
  };
  const previewSemester = (input: unknown): Promise<SemesterPreview> =>
    requestSchedule('/api/schedules/semester/preview', 'POST', input);
  const activateSemester = async (input: unknown): Promise<SemesterPreview> => {
    const result = await requestSchedule('/api/schedules/semester/activate', 'POST', input);
    await fetchAllData();
    return result;
  };

  // Authoritative pay is server scoped. Do not derive another employee's pay from global UI data.
  const calculateTeacherPayroll = (teacherId: string, period = selectedPeriod): TeacherPayrollItem | null => {
    if (!isAuthenticated || !currentUserId || (currentRole !== 'ADMIN' && currentRole !== 'KEUANGAN' && teacherId !== currentUserId)
      || payrollSummary?.period !== period) return null;
    const item = payrollSummary.items.find(row => row.teacher.id === teacherId);
    if (!item) return null;
    const tahfidzHonorarium = tahfidzPayroll?.period === period
      ? tahfidzPayroll.items.find(row => row.teacherId === teacherId)?.totalHonor ?? item.tahfidzHonorarium ?? 0
      : item.tahfidzHonorarium ?? 0;
    const adjustment = tahfidzHonorarium - (item.tahfidzHonorarium ?? 0);
    return { ...item, tahfidzHonorarium, grossSalary: item.grossSalary + adjustment,
      netSalary: Math.max(0, item.grossSalary + adjustment - item.totalDeductions) };
  };

  const calculateAllPayroll = (period = selectedPeriod, unitFilter?: UnitType | 'ALL'): MonthlyPayrollSummary => {
    const items = (payrollSummary?.period === period ? payrollSummary.items : [])
      .filter(row => !unitFilter || unitFilter === 'ALL' || row.teacher.unit === unitFilter)
      .flatMap(row => {
        const item = calculateTeacherPayroll(row.teacher.id, period);
        return item ? [item] : [];
      });
    return {
      period,
      totalGross: items.reduce((sum, i) => sum + i.grossSalary, 0),
      totalDeductions: items.reduce((sum, i) => sum + i.totalDeductions, 0),
      totalNet: items.reduce((sum, i) => sum + i.netSalary, 0),
      totalTeachingHours: items.reduce((sum, i) => sum + i.totalTaughtHours, 0),
      totalTeachers: items.length,
      generatedDate: payrollSummary?.period === period ? payrollSummary.generatedDate : '',
      items,
    };
  };

  const addLearningNeedRequest = async (requestInput: Omit<LearningNeedRequest, 'id' | 'createdAt' | 'updatedAt' | 'status'>) => {
    const newId = `REQ-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newRequest: LearningNeedRequest = {
      ...requestInput,
      id: newId,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Optimistic UI update
    setLearningNeedRequests((prev) => [newRequest, ...prev]);

    try {
      const res = await fetch('/api/learning-needs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newRequest)
      });
      if (!res.ok) {
        throw new Error('Failed to create learning need request on server');
      }
      const saved = await res.json();
      setLearningNeedRequests((prev) => prev.map(r => r.id === newId ? saved : r));
      toast.success('Pengajuan kebutuhan pembelajaran berhasil dikirim');
    } catch (err) {
      console.error('Error creating learning need:', err);
      toast.error('Gagal menyimpan pengajuan ke database');
      fetchAllData();
    }

    logActivity(
      'SUBMIT_LEARNING_NEED',
      'SYSTEM',
      `Pengajuan kebutuhan: ${requestInput.title} (${requestInput.category})`,
      'INFO'
    );
  };

  const updateLearningNeedRequestStatus = async (id: string, status: LearningNeedStatus, adminComment?: string) => {
    // Optimistic UI update
    setLearningNeedRequests((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, status, adminComment: adminComment !== undefined ? adminComment : r.adminComment, updatedAt: new Date().toISOString() } : r
      )
    );

    try {
      const res = await fetch(`/api/learning-needs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, adminComment })
      });
      if (!res.ok) throw new Error('Failed to update status');
      const updated = await res.json();
      setLearningNeedRequests((prev) => prev.map(r => r.id === id ? updated : r));
      toast.success(`Status pengajuan diperbarui menjadi ${status}`);
    } catch (err) {
      console.error('Error updating learning need:', err);
      toast.error('Gagal memperbarui status pengajuan');
      fetchAllData();
    }

    logActivity(
      'UPDATE_LEARNING_NEED_STATUS',
      'SYSTEM',
      `Status pengajuan kebutuhan ID ${id} diperbarui menjadi ${status}${adminComment ? `: ${adminComment}` : ''}`,
      'INFO'
    );
  };

  const deleteLearningNeedRequest = async (id: string) => {
    setLearningNeedRequests((prev) => prev.filter(r => r.id !== id));
    try {
      const res = await fetch(`/api/learning-needs/${id}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Failed to delete');
      toast.success('Pengajuan berhasil dihapus');
    } catch (err) {
      console.error('Error deleting learning need:', err);
      toast.error('Gagal menghapus pengajuan');
      fetchAllData();
    }
  };

  const updateGeofenceSettings = async (settingsUpdate: Partial<GeofenceSettings>): Promise<boolean> => {
    const merged: GeofenceSettings = {
      ...geofenceSettings,
      ...settingsUpdate,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Administrator',
    };

    // Optimistically update
    setGeofenceSettings(merged);

    try {
      const res = await fetch('/api/settings/geofence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(merged),
      });

      if (!res.ok) {
        throw new Error('Failed to save geofence settings');
      }

      const saved = await res.json();
      setGeofenceSettings({
        id: saved.id || 'default_geofence',
        name: saved.name || merged.name,
        latitude: Number(saved.latitude),
        longitude: Number(saved.longitude),
        radiusMeters: Number(saved.radiusMeters),
        strictMode: Boolean(saved.strictMode),
        enableMockBypass: Boolean(saved.enableMockBypass),
        addressNotes: saved.addressNotes || '',
        updatedAt: saved.updatedAt || new Date().toISOString(),
        updatedBy: saved.updatedBy || currentUser?.name || 'Administrator',
      });

      toast.success('Pengaturan Geofence & Titik GPS berhasil disimpan ke database!');
      return true;
    } catch (error) {
      console.error('Error updating geofence settings:', error);
      toast.error('Gagal menyimpan pengaturan lokasi ke database');
      fetchAllData();
      return false;
    }
  };

  const updateAcademicSettings = async (settingsUpdate: Partial<AcademicSettings>): Promise<boolean> => {
    const merged: AcademicSettings = {
      ...academicSettings,
      ...settingsUpdate,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Administrator',
    };

    setAcademicSettings(merged);

    try {
      const res = await fetch('/api/settings/academic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(merged),
      });

      if (!res.ok) {
        throw new Error('Failed to save academic settings');
      }

      const saved = await res.json();
      setAcademicSettings({
        id: saved.id || 'default_academic',
        smpMode: saved.smpMode || merged.smpMode,
        maMode: saved.maMode || merged.maMode,
        pesantrenMode: saved.pesantrenMode || merged.pesantrenMode,
        updatedAt: saved.updatedAt || new Date().toISOString(),
        updatedBy: saved.updatedBy || currentUser?.name || 'Administrator',
      });

      toast.success('Mode akademik unit (Reguler/Ujian) berhasil diperbarui!');
      return true;
    } catch (err) {
      console.error('Failed to update academic settings:', err);
      toast.error('Gagal menyimpan mode akademik ke database');
      fetchAllData();
      return false;
    }
  };

  // ====== TAHFIDZ PAYROLL INTEGRATION ======
  const [tahfidzResult, setTahfidzResult] = useState<{ actor: string; data: import('../types').TahfidzPayrollSummary } | null>(null);
  const canViewTahfidz = isAuthenticated && Boolean(currentUserId) && (currentRole === 'ADMIN' || currentRole === 'KEUANGAN');
  const tahfidzPayroll = canViewTahfidz && tahfidzResult?.actor === currentUserId && tahfidzResult.data.period === selectedPeriod
    ? tahfidzResult.data : null;

  const fetchTahfidzPayroll = async (bulan: number, tahun: number) => {
    if (!canViewTahfidz) throw new Error('Rekap honor Tahfidz hanya tersedia untuk Admin dan Bendahara.');
    const generation = ++tahfidzGeneration.current;
    try {
      const response = await fetch(`/api/tahfidz/payroll?bulan=${bulan}&tahun=${tahun}`, { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        throw new Error('Sesi Admin HRIS tidak valid. Masuk kembali untuk membuka rekap honor.');
      }
      if (!response.ok) throw new Error('Rekap honor Tahfidz belum bisa dimuat. Coba lagi.');
      const data = await response.json();
      if (generation === tahfidzGeneration.current) setTahfidzResult({ actor: currentUserId, data });
      return data;
    } catch (error) {
      console.error('Failed to fetch Tahfidz payroll:', error);
      toast.error(error instanceof Error && error.message.startsWith('Sesi Admin')
        ? error.message : 'Rekap honor Tahfidz belum bisa dimuat. Coba lagi.');
      const fallback: import('../types').TahfidzPayrollSummary = {
        period: `${bulan}/${tahun}`,
        totalUstadz: 0,
        totalJP: 0,
        totalSubuhJP: 0,
        totalMaghribJP: 0,
        totalHonor: 0,
        generatedDate: new Date().toISOString(),
        items: [],
        apiStatus: 'disconnected'
      };
      if (generation === tahfidzGeneration.current) setTahfidzResult(null);
      return fallback;
    }
  };

  const checkTahfidzConnection = async () => {
    try {
      const response = await fetch('/api/tahfidz/status');
      if (!response.ok) return false;
      const data = await response.json();
      return data.connected === true;
    } catch (error) {
      return false;
    }
  };

  return (
    <HRISContext.Provider
      value={{
        teachers,
        schedules,
        attendances,
        dashboardDataError,
        badalAssignments,
        auditLogs,
        learningNeedRequests,
        expenses,
        staffDataErrors,
        staffJournals,
        geofenceSettings,
        updateGeofenceSettings,
        academicSettings,
        updateAcademicSettings,
        examEvents,
        examSessions,
        fetchExamEvents,
        fetchExamSessions,
        createExamEvent,
        updateExamEvent,
        deleteExamEvent,
        createExamSession,
        addExamSessionsBulk,
        deleteExamSession,
        assignExamBadal,
        clockInExamProctor,
        submitExamReport,
        currentUser,
        currentRole,
        selectedPeriod,
        isAuthenticated,
        currentPath,
        isDarkMode,
        login,
        logout,
        toggleDarkMode,
        setCurrentPath,
        setCurrentUserById,
        setCurrentRole,
        setSelectedPeriod,
        clockIn,
        submitJournal,
        markAttendanceDirect,
        createBadalAssignment,
        approveBadalAssignment,
        deleteBadalAssignment,
        addTeacher,
        addTeachersBulk,
        addSchedulesBulk,
        resetTeachers,
        updateTeacher,
        deleteTeacher,
        addSchedule,
        updateSchedule,
        retireSchedule,
        previewSemester,
        activateSemester,
        calculateTeacherPayroll,
        calculateAllPayroll,
        payrollSummary,
        tahfidzPayroll,
        fetchTahfidzPayroll,
        checkTahfidzConnection,
        logActivity,
        addLearningNeedRequest,
        updateLearningNeedRequestStatus,
        deleteLearningNeedRequest,
        addExpenseRecord,
        updateExpenseStatus,
        addStaffJournal,
        staffAssignments,
        addStaffAssignment,
        updateStaffAssignmentStatus,
        deleteStaffAssignment,
        markStaffAttendanceDirect,
        refreshData,
        isLoading,
      }}
    >
      {children}
    </HRISContext.Provider>
  );
};

export const useHRIS = () => {
  const context = useContext(HRISContext);
  if (!context) {
    throw new Error('useHRIS must be used within a HRISProvider');
  }
  return context;
};
