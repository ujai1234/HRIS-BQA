import { scheduledPayrollPlan } from './src/lib/payroll-plan';
import { adminFamilyProfileRouter, exactGuardianProfile, familyProfileRouter, verifiedFamilyId, FAMILY_DOCUMENT_AUDIT_CATEGORY } from './src/lib/family-profile';
import { familyVault } from './src/lib/family-vault';
import { mayManagePayroll, parsePayrollMonth, parsePayrollPeriod, payrollScope, teacherDirectoryRecord, teacherPayrollIdentity } from './src/lib/payroll-access';
import { checkTahfidzPayroll, readTahfidzPayroll, linkTahfidzPayroll } from './src/lib/tahfidz-payroll-client';
import { miniReportStaffRouter, miniReportStore } from './src/lib/mini-report';
import { initializeAdmin } from './src/lib/initial-admin';
import { readGuardianTahfidz } from './src/lib/guardian-tahfidz-client';
import { isPortalImage, verifySppPayment } from './src/lib/portal-payment';
import { canSubmitKitchenMenu, kitchenMenuValues, listKitchenMenus, saveKitchenMenu } from './src/lib/kitchen-menu-store';
import { isStaffDay, isStaffMonth } from './src/lib/staff-report-filter';
import { belongsToJournalClass, isStudentAttendanceStatus, journalAttendanceMonth, projectPortalAttendance, summarizeStudentAttendance, validateJournalRoster } from './src/lib/student-journal-attendance';
import {
  addStudentContactNote, canAccessContactBook, isNoteVisibility, listContactBookStudents,
  listGuardianContactBook, listStaffContactBook, parseStudentNote, updateContactNoteVisibility,
} from './src/lib/student-note-store';
import express from 'express';
import { browserDocumentHeaders } from './src/lib/browser-document-headers';
import { planSemesterImport, retireSchedule, saveScheduleBatch } from './src/lib/schedule-store';
import { isScheduleEffective, selectedMonthBounds, validScheduleDate } from './src/lib/schedule-effective';
import { deleteUnrecordedExam, examStoreError, saveExamSessions } from './src/lib/exam-store';
import { randomUUID } from 'node:crypto';
import { clockMinutes } from './src/lib/schedule-input';
import { calculateHaversineDistance } from './src/utils/geoUtils';
import path from 'path';
import cors from 'cors';

import { db, sqliteDb } from './src/db';
import * as schema from './src/db/schema';
import { eq, and, or, inArray, desc, asc, gte, lt, like, ne } from 'drizzle-orm';
import { calculateLatePenalty, getWibClock } from './src/utils/formatters';
import { toNodeHandler } from "better-auth/node";
import { auth, isPortalOrigin, portalAuth, portalGoogleEnabled } from "./src/lib/auth";
import { makeAttendanceJournalLookup } from './src/lib/attendance-journal-join';
import { hashPassword } from "better-auth/crypto";
import { ACADEMIC_UNITS, isAcademicSchedule, isAcademicUnit } from './src/utils/teachingActivity';
import { calculateScheduleCompliance } from "./src/lib/teaching-schedule-compliance";


async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  const PORT = Number(process.env.PORT || 3000);
  const guardianVault = familyVault(sqliteDb, process.env.WALI_PROFILE_ENCRYPTION_KEY);

  const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:5175',
    'http://localhost:5500',
    'http://127.0.0.1:5500',
    process.env.APP_URL,
    'https://hris.baitulquranalikhwan.cloud',
    'https://portal.baitulquranalikhwan.cloud',
    'https://keuangan.baitulquranalikhwan.cloud',
  ].filter(Boolean) as string[];

  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, curl, Postman)
      if (!origin || isPortalOrigin(origin) || allowedOrigins.includes(origin) || origin === 'https://www.keuangan.baitulquranalikhwan.cloud') {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin ${origin} not allowed`));
      }
    },
    credentials: true
  }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });
  app.use(express.json({ limit: '10mb' }));
  const handleInvalidBody: express.ErrorRequestHandler = (error, _req, res, next) => {
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Ukuran data melebihi batas.' });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format data tidak valid.' });
    next(error);
  };
  app.use(handleInvalidBody);

  // Health check for Cloud Run and monitoring
  app.get('/api/health', (_req, res) => {
    sqliteDb.prepare('SELECT 1').get();
    res.json({ status: 'ok', revision: process.env.SOURCE_COMMIT || null });
  });

  // Portal and HRIS use different cookies, signing keys and session tables.
  const portalAuthHandler = toNodeHandler(portalAuth);
  app.get('/api/portal-auth/options', (_req, res) => res.json({ google: portalGoogleEnabled }));
  const portalAuthActions = new Set([
    'GET /api/portal-auth/get-session', 'POST /api/portal-auth/get-session',
    'POST /api/portal-auth/sign-in/email', 'POST /api/portal-auth/sign-up/email',
    'POST /api/portal-auth/sign-out',
    ...(portalGoogleEnabled ? ['POST /api/portal-auth/sign-in/social', 'GET /api/portal-auth/callback/google'] : []),
  ]);
  app.all(/^\/api\/portal-auth(\/.*)?$/, (req, res) => {
    if (!portalAuthActions.has(`${req.method} ${req.path}`)) {
      return res.status(404).json({ error: 'Fitur masuk Portal tidak tersedia.' });
    }
    return portalAuthHandler(req, res);
  });
  const staffAuthHandler = toNodeHandler(auth);
  app.all(/^\/api\/auth(\/.*)?$/, (req, res, next) => {
    if (isPortalOrigin(req.get('origin'))) return res.status(403).json({ error: 'Gunakan halaman masuk Portal Wali yang baru.' });
    if (req.method === 'POST' && req.path === '/api/auth/link-google-teacher') return next();
    return staffAuthHandler(req, res);
  });

  // ====== MIDDLEWARE: PORTAL SANTRI PARENT AUTH ======
  const requireParentAuth = async (req: any, res: any, next: any) => {
    const origin = req.get('origin');
    const safeRead = req.method === 'GET' || req.method === 'HEAD';
    if ((origin || !safeRead) && !isPortalOrigin(origin)) {
      return res.status(403).json({ error: 'Buka layanan ini dari Portal Wali.' });
    }
    try {
      const headersObj = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) {
          headersObj.set(key, Array.isArray(value) ? value.join(', ') : (value as string));
        }
      }
      const session = await portalAuth.api.getSession({ headers: headersObj });
      if (!session?.user) {
        res.status(401).json({ error: 'Sesi tidak valid. Silakan login kembali ke Portal Santri.' });
        return;
      }
      const parent = exactGuardianProfile(sqliteDb, session.user.id);
      req.authenticatedParent = parent || { id: null, isNew: true };
      req.authenticatedUserId = session.user.id;
      next();
    } catch {
      res.status(401).json({ error: 'Gagal memverifikasi sesi.' });
    }
  };

  // ====== MIDDLEWARE: KEUANGAN AUTH ======
  const requireFinanceAuth = async (req: any, res: any, next: any) => {
    try {
      const headersObj = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) {
          headersObj.set(key, Array.isArray(value) ? value.join(', ') : (value as string));
        }
      }
      const session = await auth.api.getSession({ headers: headersObj });
      if (!session?.user) {
        res.status(401).json({ error: 'Sesi tidak valid. Silakan login.' });
        return;
      }
      const userRecord = await db.query.user.findFirst({
        where: eq(schema.user.id, session.user.id)
      });
      if (!userRecord || !userRecord.teacherId) {
        res.status(403).json({ error: 'Akses ditolak. Anda bukan staff/pegawai terdaftar.' });
        return;
      }
      const teacher = await db.query.teachers.findFirst({
        where: eq(schema.teachers.id, userRecord.teacherId)
      });
      if (!teacher?.isActive || (teacher.role !== 'ADMIN' && teacher.role !== 'KEUANGAN')) {
         res.status(403).json({ error: 'Akses ditolak. Hanya bagian keuangan dan admin yang diizinkan.' });
         return;
      }

      // Allow both ADMIN and KEUANGAN full access
      (req as any).teacherRole = teacher.role;
      next();
    } catch (error) {
      console.error('[requireFinanceAuth] error:', error);
      res.status(401).json({ error: 'Gagal memverifikasi sesi.' });
    }
  };

  // ==========================================
  // KEUANGAN API (Requires Finance Auth)
  // ==========================================

  const financeRouter = express.Router();
  financeRouter.use(requireFinanceAuth);

  financeRouter.get('/me', (req, res) => {
    res.json({ role: (req as any).teacherRole });
  });

  financeRouter.get('/summary', async (req, res) => {
    try {
      const { month } = req.query;
      let whereClause = undefined;
      if (month && typeof month === 'string') {
        whereClause = like(schema.financeTransactions.date, `${month}-%`);
      }

      const allTxs = await db.select({
        amount: schema.financeTransactions.amount,
        type: schema.financeCategories.type
      })
      .from(schema.financeTransactions)
      .leftJoin(schema.financeCategories, eq(schema.financeTransactions.categoryId, schema.financeCategories.id))
      .where(whereClause);

      let income = 0;
      let expense = 0;
      for (const tx of allTxs) {
        if (tx.type === 'INCOME') income += tx.amount;
        else if (tx.type === 'EXPENSE') expense += tx.amount;
      }
      res.json({ income, expense, balance: income - expense });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  financeRouter.get('/transactions', async (req, res) => {
    try {
      const { month } = req.query;
      let whereClause = undefined;
      if (month && typeof month === 'string') {
        whereClause = like(schema.financeTransactions.date, `${month}-%`);
      }

      const allTxs = await db.select({
        id: schema.financeTransactions.id,
        date: schema.financeTransactions.date,
        description: schema.financeTransactions.description,
        amount: schema.financeTransactions.amount,
        category_name: schema.financeCategories.name,
        category_type: schema.financeCategories.type
      })
      .from(schema.financeTransactions)
      .leftJoin(schema.financeCategories, eq(schema.financeTransactions.categoryId, schema.financeCategories.id))
      .where(whereClause)
      .orderBy(desc(schema.financeTransactions.date));

      res.json(allTxs);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  financeRouter.post('/transactions', async (req, res) => {
    try {
      const data = req.body;
      let categoryId = data.categoryId;

      if (!categoryId && data.categoryName && data.type) {
        let cat = await db.query.financeCategories.findFirst({
          where: and(eq(schema.financeCategories.name, data.categoryName), eq(schema.financeCategories.type, data.type))
        });
        if (!cat) {
          const ins = await db.insert(schema.financeCategories).values({ name: data.categoryName, type: data.type }).returning();
          cat = ins[0];
        }
        categoryId = cat.id;
      }

      const inserted = await db.insert(schema.financeTransactions).values({
        categoryId: categoryId || 1, // assume 1 is general if missing
        amount: data.amount,
        date: data.date,
        description: data.description,
        referenceType: data.referenceType || 'MANUAL',
        referenceId: data.referenceId || ''
      }).returning();
      res.json({ success: true, data: inserted[0] });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  financeRouter.put('/transactions/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const data = req.body;
      
      let categoryId = data.categoryId;
      if (!categoryId && data.categoryName && data.type) {
        let cat = await db.query.financeCategories.findFirst({
          where: and(eq(schema.financeCategories.name, data.categoryName), eq(schema.financeCategories.type, data.type))
        });
        if (!cat) {
          const ins = await db.insert(schema.financeCategories).values({ name: data.categoryName, type: data.type }).returning();
          cat = ins[0];
        }
        categoryId = cat.id;
      }

      const updated = await db.update(schema.financeTransactions)
        .set({
          amount: data.amount,
          date: data.date,
          description: data.description,
          categoryId: categoryId,
        })
        .where(eq(schema.financeTransactions.id, Number(id)))
        .returning();
      if (updated.length === 0) return res.status(404).json({ error: 'Not found' });
      res.json(updated[0]);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  financeRouter.delete('/transactions/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const deleted = await db.delete(schema.financeTransactions)
        .where(eq(schema.financeTransactions.id, Number(id)))
        .returning();
      if (deleted.length === 0) return res.status(404).json({ error: 'Not found' });
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  financeRouter.get('/spp/pending', async (req, res) => {
    try {
      const { month, status } = req.query;
      const filters = [];
      
      if (month && typeof month === 'string') {
        filters.push(eq(schema.payments.billingMonth, month));
      }
      
      if (status && typeof status === 'string' && status !== 'ALL') {
        filters.push(eq(schema.payments.status, status as any));
      } else if (!month && !status) {
        filters.push(eq(schema.payments.status, 'MENUNGGU_VERIFIKASI'));
      }

      const pending = await db.select({
        id: schema.payments.id,
        studentId: schema.payments.studentId,
        studentName: schema.students.name,
        studentNis: schema.students.nis,
        billingMonth: schema.payments.billingMonth,
        amount: schema.payments.amount,
        receiptUrl: schema.payments.receiptUrl,
        paymentDate: schema.payments.paymentDate,
        status: schema.payments.status
      })
      .from(schema.payments)
      .leftJoin(schema.students, eq(schema.payments.studentId, schema.students.id))
      .where(filters.length > 0 ? and(...filters) : undefined);
      res.json(pending);
    } catch (e) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  financeRouter.post('/spp/verify/:id', (req, res) => {
    try {
      const result = verifySppPayment(sqliteDb, req.params.id, todayWib());
      res.status(result.status).json(result.status === 200 ? { success: true } : { error: result.error });
    } catch (error) {
      console.error('Failed to verify SPP:', error);
      res.status(500).json({ error: 'Verifikasi belum disimpan. Silakan coba lagi.' });
    }
  });

  financeRouter.put('/spp/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const data = req.body;
      if (data.status === 'LUNAS') return res.status(409).json({ error: 'Gunakan verifikasi untuk pelunasan.' });
      const updated = await db.update(schema.payments)
        .set({
          amount: data.amount,
          status: data.status,
          billingMonth: data.billingMonth,
          paymentDate: data.paymentDate,
        })
        .where(and(eq(schema.payments.id, id), ne(schema.payments.status, 'LUNAS')))
        .returning();
      if (updated.length === 0) return res.status(409).json({ error: 'Tagihan tidak ditemukan atau sudah lunas. Gunakan koreksi bendahara.' });
      res.json(updated[0]);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  financeRouter.delete('/spp/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const deleted = await db.delete(schema.payments)
        .where(and(eq(schema.payments.id, id), ne(schema.payments.status, 'LUNAS')))
        .returning();
      if (deleted.length === 0) return res.status(409).json({ error: 'Tagihan tidak ditemukan atau sudah lunas. Gunakan koreksi bendahara.' });
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  financeRouter.post('/spp/bulk-generate', async (req, res) => {
    try {
      const { billingMonth, amount, recordedBy } = req.body;
      if (!billingMonth || !amount) {
        return res.status(400).json({ error: 'Billing month and amount are required' });
      }

      const activeStudents = await db.query.students.findMany({
        where: eq(schema.students.status, 'AKTIF')
      });

      if (activeStudents.length === 0) {
        return res.status(404).json({ error: 'No active students found' });
      }

      const paymentsToInsert = activeStudents.map((student, index) => ({
        id: `PAY-${Date.now()}-${student.id}-${index}`,
        studentId: student.id,
        billingMonth,
        amount: Number(amount),
        status: 'BELUM_LUNAS',
        recordedBy: recordedBy || 'System'
      }));

      const result = await db.insert(schema.payments).values(paymentsToInsert).returning();
      res.json({ success: true, generatedCount: result.length, count: result.length });
    } catch (error) {
      console.error('Failed to bulk generate payments:', error);
      res.status(500).json({ error: 'Failed to generate payments' });
    }
  });
  app.use('/api/finance', financeRouter);

  // ==========================================
  // PORTAL SANTRI PAYMENTS API 
  // ==========================================
  const portalPaymentsRouter = express.Router();
  portalPaymentsRouter.use(requireParentAuth);

  portalPaymentsRouter.get('/', async (req, res) => {
    try {
      const parent = (req as any).authenticatedParent;
      if (parent.isNew) return res.json({ data: [] });
      const studentLinks = await db.query.studentParents.findMany({
        where: eq(schema.studentParents.parentId, parent.id)
      });
      const studentIds = studentLinks.map(s => s.studentId);
      if (studentIds.length === 0) return res.json({ data: [] });
      
      const p = await db.select({
        id: schema.payments.id,
        studentId: schema.payments.studentId,
        studentName: schema.students.name,
        billingMonth: schema.payments.billingMonth,
        amount: schema.payments.amount,
        status: schema.payments.status,
      })
      .from(schema.payments)
      .leftJoin(schema.students, eq(schema.payments.studentId, schema.students.id))
      .where(inArray(schema.payments.studentId, studentIds));

      res.json({ data: p });
    } catch(e) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.use('/api/payments', portalPaymentsRouter);



  function portalStudentSummary(student: typeof schema.students.$inferSelect) {
    const { id, nis, name, gender, className, classPesantren, status, halqah, tingkatan } = student;
    return { id, nis, name, gender, className, classPesantren, status, halqah, tingkatan };
  }

  // Portal Santri Integration Endpoints
  
  // 1. Get Linked Students for a Parent
  app.get('/api/parents/:userId/students', requireParentAuth, async (req, res) => {
    try {
      const { userId } = req.params;
      if (userId !== (req as any).authenticatedUserId) return res.status(403).json({ error: 'Akses ditolak.' });

      const parentRecord = (req as any).authenticatedParent;
      if (parentRecord.isNew) {
        return res.json({ success: true, data: [], message: "Belum ada santri yang dihubungkan." });
      }

      const linkRecords = await db.query.studentParents.findMany({
        where: eq(schema.studentParents.parentId, parentRecord.id)
      });

      if (linkRecords.length === 0) {
        return res.json({ success: true, data: [], pending: Boolean(parentRecord.portalLinkNis), message: "Belum ada santri yang dihubungkan." });
      }

      const studentsData = [];
      for (const link of linkRecords) {
        const studentData = await db.query.students.findFirst({
          where: eq(schema.students.id, link.studentId)
        });
        if (studentData) {
          studentsData.push(portalStudentSummary(studentData));
        }
      }

      res.json({ success: true, data: studentsData, pending: Boolean(parentRecord.portalLinkNis) });
    } catch (error) {
      res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
    }
  });

  // A self-service request never grants access. Staff verifies identity and links
  // the account in Master Wali, independently of the NIS supplied here.
  app.post('/api/portal/link-student', requireParentAuth, async (req, res) => {
    try {
      const userId = (req as any).authenticatedUserId as string;
      const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
      if (!nis || nis.length > 40 || !/^[A-Za-z0-9. /_-]+$/.test(nis)) {
        return res.status(400).json({ error: 'Masukkan NIS yang valid.' });
      }
      db.transaction(tx => {
        const parent = tx.select({id: schema.parents.id}).from(schema.parents)
          .where(eq(schema.parents.userId, userId)).get();
        if (parent) {
          tx.update(schema.parents).set({ portalLinkNis: nis }).where(eq(schema.parents.id, parent.id)).run();
        } else {
          tx.insert(schema.parents).values({ id: randomUUID(), userId, portalLinkNis: nis }).run();
        }
      }, { behavior: 'immediate' });
      res.status(202).json({ success: true, pending: true, message: 'Permintaan dikirim. Hubungi TU untuk verifikasi dan aktivasi akses santri.' });
    } catch (error) {
      res.status(500).json({ error: 'Permintaan belum tersimpan. Coba lagi.' });
    }
  });

  // Wali hanya boleh membaca ringkasan santri miliknya dari sumber Tahfidz.
  // Identitas pemetaan dibaca dari master HRIS, bukan dari input browser.
  async function proxyGuardianTahfidz(req: any, res: any, historyOnly = false) {
    const student = await db.query.students.findFirst({
      columns: { nis: true, name: true, gender: true },
      where: eq(schema.students.id, req.params.studentId),
    });
    if (!student) return res.status(404).json({ error: 'Santri tidak ditemukan.' });
    const result = await readGuardianTahfidz(student);
    if (result.status !== 200) return res.status(result.status).json({ error: result.error });
    return res.json({ success: true, data: historyOnly ? result.data.evaluations : result.data });
  }
  app.get('/api/tahfidz/student-progress/:studentId', requireParentAuth, requireLinkedStudent,
    (req, res) => proxyGuardianTahfidz(req, res));
  app.get('/api/tahfidz/evaluations/:studentId', requireParentAuth, requireLinkedStudent,
    (req, res) => proxyGuardianTahfidz(req, res, true));

  // POST /api/tahfidz/evaluations — Input Evaluasi Harian Tahfidz baru
  app.post('/api/tahfidz/evaluations', requireStaff, requireAdmin, async (req, res) => {
    try {
      const { studentId, date, session: evalSession, juzCompleted, status, notes } = req.body;
      const teacherName = (req as any).staff.name;
      if (typeof studentId !== 'string' || typeof date !== 'string' || !isStaffDay(date) || !['Subuh', 'Maghrib'].includes(evalSession) || typeof status !== 'string' || !status.trim() || !Number.isInteger(juzCompleted) || juzCompleted < 0 || juzCompleted > 30) {
        return res.status(400).json({ error: 'Data evaluasi tidak lengkap' });
      }
      const student = await db.query.students.findFirst({ where: eq(schema.students.id, studentId) });
      if (!student) return res.status(404).json({ error: 'Santri tidak ditemukan.' });
      const newEval = await db.insert(schema.tahfidzEvaluations).values({
        id: `EVAL-${Date.now()}`,
        studentId,
        date,
        session: evalSession,
        juzCompleted: Number(juzCompleted) || 0,
        status,
        notes: notes || null,
        teacherName: teacherName || 'Ustadz / Muallim'
      }).returning();
      res.json({ success: true, data: newEval[0] });
    } catch (error) {
      console.error('Failed to save tahfidz evaluation:', error);
      res.status(500).json({ error: 'Failed to save tahfidz evaluation' });
    }
  });

  // GET /api/parent-feedbacks — Ambil semua masukan wali untuk Admin
  app.get('/api/parent-feedbacks', requireStaff, requireAdmin, async (_req, res) => {
    try {
      // Manual join via two queries or simply fetch users to map names
      const feedbacks = await db.query.parentFeedbacks.findMany({
        orderBy: (f, { desc }) => [desc(f.createdAt)]
      });
      const allParents = await db.query.parents.findMany({ columns: { id: true, userId: true } });
      const allUsers = await db.query.user.findMany({ columns: { id: true, name: true } });
      
      const enrichedFeedbacks = feedbacks.map(fb => {
        const parentRecord = allParents.find(p => p.id === fb.parentId);
        const userRecord = parentRecord ? allUsers.find(u => u.id === parentRecord.userId) : null;
        return {
          ...fb,
          parentName: userRecord?.name || parentRecord?.userId || 'Wali Santri'
        };
      });

      res.json({ success: true, data: enrichedFeedbacks });
    } catch {
      res.status(500).json({ error: 'Failed to fetch parent feedbacks' });
    }
  });

  // PUT /api/parent-feedbacks/:id/reply — Admin membalas masukan
  app.put('/api/parent-feedbacks/:id/reply', requireStaff, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { adminResponse } = req.body;
      
      const updated = await db.update(schema.parentFeedbacks)
        .set({ 
          adminResponse,
          status: 'DITANGGAPI' 
        })
        .where(eq(schema.parentFeedbacks.id, id))
        .returning();
        
      res.json({ success: true, data: updated[0] });
    } catch {
      res.status(500).json({ error: 'Failed to reply feedback' });
    }
  });

  // GET /api/parents/feedbacks/me — Wali melihat riwayat masukan sendiri
  app.get('/api/parents/feedbacks/me', requireParentAuth, async (req, res) => {
    try {
      const parent = (req as any).authenticatedParent;
      if (!verifiedFamilyId(sqliteDb, (req as any).authenticatedUserId)) return res.json({ success: true, data: [] });
      const feedbacks = await db.query.parentFeedbacks.findMany({
        where: eq(schema.parentFeedbacks.parentId, parent.id),
        orderBy: (f, { desc }) => [desc(f.createdAt)]
      });
      res.json({ success: true, data: feedbacks.filter(row => !row.studentId || verifyStudentOwnership(parent.id, row.studentId)) });
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch feedbacks' });
    }
  });

  // POST /api/parent-feedbacks — Kirim masukan wali dari Portal
  app.post('/api/parent-feedbacks', requireParentAuth, async (req, res) => {
    try {
      const parent = (req as any).authenticatedParent;
      const { studentId, category, message } = req.body;
      if (!verifiedFamilyId(sqliteDb, (req as any).authenticatedUserId)) {
        return res.status(403).json({ error: 'Profil tersedia setelah relasi santri diverifikasi TU.' });
      }
      if (studentId && (typeof studentId !== 'string' || !verifyStudentOwnership(parent.id, studentId))) {
        return res.status(403).json({ error: 'Akses ditolak: bukan santri Anda.' });
      }
      if (typeof message !== 'string' || !message.trim() || message.length > 4000) {
        return res.status(400).json({ error: 'Pesan masukan tidak boleh kosong.' });
      }
      const newFeedback = await db.insert(schema.parentFeedbacks).values({
        id: `FB-${Date.now()}`,
        parentId: parent.id,
        studentId: studentId || null,
        category: category || 'SARAN',
        message: message.trim(),
        status: 'BARU'
      }).returning();
      res.json({ success: true, data: newFeedback[0] });
    } catch {
      res.status(500).json({ error: 'Failed to save feedback' });
    }
  });

  // Payroll Tahfidz uses a dedicated service identity, not a staff password or Guardian secret.
  function requirePayrollManager(req: any, res: any, next: any) {
    if (!mayManagePayroll(req.staff)) return res.status(403).json({ error: 'Akses khusus admin dan keuangan.' });
    next();
  }

  app.get('/api/tahfidz/status', requireStaff, requirePayrollManager, async (_req, res) => {
    try {
      if (await checkTahfidzPayroll()) return res.json({ connected: true });
    } catch {
      // Do not expose integration origin or runtime configuration.
    }
    res.status(503).json({ connected: false, error: 'Integrasi rekap honor Tahfidz belum tersedia.' });
  });

  app.get('/api/tahfidz/payroll', requireStaff, requirePayrollManager, async (req, res) => {
    const period = parsePayrollMonth(req.query.bulan, req.query.tahun);
    if (!period) return res.status(400).json({ error: 'Pilih bulan dan tahun yang valid.' });
    try {
      const data = await readTahfidzPayroll(period);
      const roster = await db.query.teachers.findMany({ columns: { id: true, name: true, username: true } });
      res.json(linkTahfidzPayroll(data, roster));
    } catch {
      console.warn('[tahfidz/payroll] Integrasi rekap tidak tersedia atau data tidak valid.');
      res.status(503).json({ error: 'Rekap honor Tahfidz belum tersedia. Tidak ada nominal yang disimpulkan.' });
    }
  });

  // One kitchen menu per staff member and WIB date, separate from journals and payroll.
  app.get('/api/kitchen-menus', requireStaff, (req, res) => {
    const actor = (req as any).staff;
    const canReview = actor.role === 'ADMIN' || actor.role === 'KETUA_SARPRAS';
    if (!canReview && !canSubmitKitchenMenu(actor.role, actor.position)) return res.status(403).json({ error: 'Akses khusus operasional dapur.' });
    const { month, date } = req.query;
    if ((month !== undefined && (typeof month !== 'string' || (month !== '' && !isStaffMonth(month)))) ||
      (date !== undefined && (typeof date !== 'string' || (date !== '' && !isStaffDay(date))))) {
      return res.status(400).json({ error: 'Bulan atau tanggal menu tidak valid.' });
    }
    try {
      res.set('Cache-Control','private, no-store').json(listKitchenMenus(String(month || ''),String(date || ''),canReview ? undefined : actor.id));
    } catch (error) {
      console.error('Failed to load kitchen menus:', error);
      res.status(500).json({ error: 'Gagal membaca menu dapur.' });
    }
  });

  app.put('/api/kitchen-menus/today', requireStaff, (req, res) => {
    const actor = (req as any).staff;
    if (!canSubmitKitchenMenu(actor.role, actor.position)) return res.status(403).json({ error: 'Hanya staf dapur dapat menyimpan menu.' });
    const menu = kitchenMenuValues(req.body);
    if (!menu) return res.status(400).json({ error: 'Isi menu atau rencana, maksimal 3.000 karakter per kolom.' });
    try {
      return res.json(saveKitchenMenu(actor,getWibClock().date,menu));
    } catch (error) {
      console.error('Failed to save kitchen menu:', error);
      return res.status(500).json({ error: 'Menu belum tersimpan. Coba lagi.' });
    }
  });

  // Staff Tasks (Jurnal Kerja)
  app.get('/api/staff-tasks', async (req, res) => {
    try {
      const tasks = await db.query.staffTasks.findMany({
        orderBy: (st, { desc }) => [desc(st.createdAt)]
      });
      res.json(tasks);
    } catch (error) {
      console.error('Failed to fetch staff tasks:', error);
      res.status(500).json({ error: 'Failed to fetch staff tasks' });
    }
  });

  app.post('/api/staff-tasks', async (req, res) => {
    try {
      const data = { ...req.body };
      delete data.createdAt;
      const result = await db.insert(schema.staffTasks).values(data).returning();
      res.json(result[0]);
    } catch (error) {
      console.error('Failed to create staff task:', error);
      res.status(500).json({ error: 'Failed to create staff task' });
    }
  });

  // Staff Expenses (Pengajuan Belanja)
  app.get('/api/staff-expenses', async (req, res) => {
    try {
      const expensesList = await db.query.staffExpenses.findMany({
        orderBy: (se, { desc }) => [desc(se.createdAt)]
      });
      res.json(expensesList);
    } catch (error) {
      console.error('Failed to fetch staff expenses:', error);
      res.status(500).json({ error: 'Failed to fetch staff expenses' });
    }
  });

  app.post('/api/staff-expenses', async (req, res) => {
    try {
      const data = { ...req.body };
      delete data.createdAt;
      // Dapur expenses are automatically approved, others are pending
      if (data.category === 'DAPUR') {
        data.status = 'APPROVED';
      } else {
        data.status = 'PENDING';
      }
      
      const result = await db.insert(schema.staffExpenses).values(data).returning();
      res.json(result[0]);
    } catch (error) {
      console.error('Failed to create staff expense:', error);
      res.status(500).json({ error: 'Failed to create staff expense' });
    }
  });

  app.patch('/api/staff-expenses/:id', async (req, res) => {
    try {
      const { status } = req.body;
      const result = await db.update(schema.staffExpenses)
        .set({ status })
        .where(eq(schema.staffExpenses.id, req.params.id))
        .returning();
      res.json(result[0]);
    } catch (error) {
      console.error('Failed to update staff expense:', error);
      res.status(500).json({ error: 'Failed to update staff expense' });
    }
  });

  // Staff Assignments (Delegasi Pekerjaan dari Ketua Sarpras)
  app.get('/api/staff-assignments', async (req, res) => {
    try {
      const assignments = await db.query.staffAssignments.findMany({
        orderBy: (sa, { desc }) => [desc(sa.createdAt)]
      });
      res.json(assignments);
    } catch (error) {
      console.error('Failed to fetch staff assignments:', error);
      res.status(500).json({ error: 'Failed to fetch staff assignments' });
    }
  });

  app.post('/api/staff-assignments', async (req, res) => {
    try {
      const data = { ...req.body };
      delete data.createdAt;
      if (!data.id) {
        data.id = `TSK-${Date.now()}`;
      }
      const result = await db.insert(schema.staffAssignments).values(data).returning();
      res.json(result[0]);
    } catch (error) {
      console.error('Failed to create staff assignment:', error);
      res.status(500).json({ error: 'Failed to create staff assignment' });
    }
  });

  app.patch('/api/staff-assignments/:id', async (req, res) => {
    try {
      const result = await db.update(schema.staffAssignments)
        .set(req.body)
        .where(eq(schema.staffAssignments.id, req.params.id))
        .returning();
      res.json(result[0]);
    } catch (error) {
      console.error('Failed to update staff assignment:', error);
      res.status(500).json({ error: 'Failed to update staff assignment' });
    }
  });

  app.delete('/api/staff-assignments/:id', async (req, res) => {
    try {
      await db.delete(schema.staffAssignments).where(eq(schema.staffAssignments.id, req.params.id));
      res.json({ success: true });
    } catch (error) {
      console.error('Failed to delete staff assignment:', error);
      res.status(500).json({ error: 'Failed to delete staff assignment' });
    }
  });

  // Staff Attendance Direct / Bypass (Presensi Langsung Staf Tanpa Batasan)
  app.post('/api/staff-attendance', async (req, res) => {
    try {
      const { staffId, status = 'SELESAI', date, clockInTime, notes } = req.body;
      if (!staffId) {
        return res.status(400).json({ error: 'staffId is required' });
      }

      const staff = await db.query.teachers.findFirst({
        where: eq(schema.teachers.id, staffId)
      });
      if (!staff) {
        return res.status(404).json({ error: 'Staff member not found' });
      }

      const clock = getWibClock();
      const todayStr = date || clock.date;
      const timeStr = clockInTime || clock.time;
      const schedId = `SCHED-STAFF-${staffId}`;

      // Pastikan jadwal operasional staff terdaftar agar foreign key tidak error
      const existingSched = await db.query.schedules.findFirst({
        where: eq(schema.schedules.id, schedId)
      });
      if (!existingSched) {
        await db.insert(schema.schedules).values({
          id: schedId,
          teacherId: staffId,
          subject: `Tugas ${staff.position || 'Staff'}`,
          className: 'Staff Operasional',
          unit: 'UMUM',
          dayOfWeek: 'Senin',
          startTime: '07:00',
          endTime: '16:00',
          hours: 8,
          room: 'Area Pesantren',
          customRate: 0,
        });
      }

      // Cek apakah sudah ada presensi hari ini
      const existingAtt = await db.query.attendances.findFirst({
        where: and(
          eq(schema.attendances.teacherId, staffId),
          eq(schema.attendances.scheduleId, schedId),
          eq(schema.attendances.date, todayStr)
        )
      });

      const attData = {
        scheduleId: schedId,
        teacherId: staffId,
        actualTeacherId: staffId,
        isBadal: false,
        date: todayStr,
        clockInTime: (status === 'SELESAI' || status === 'HADIR_JURNAL_KOSONG') ? timeStr : null,
        lateMinutes: 0,
        lateCategory: 'TEPAT_WAKTU',
        latePenalty: 0,
        status: status,
        notes: notes || 'Presensi langsung oleh Ketua Sarpras (Bypass tanpa batasan)',
      };

      let result;
      if (existingAtt) {
        result = await db.update(schema.attendances)
          .set(attData)
          .where(eq(schema.attendances.id, existingAtt.id))
          .returning();
      } else {
        result = await db.insert(schema.attendances).values({
          id: `ATT-STAFF-${Date.now()}`,
          ...attData
        }).returning();
      }

      res.json({ success: true, attendance: result[0] });
    } catch (error) {
      console.error('Failed to record staff attendance:', error);
      res.status(500).json({ error: 'Failed to record staff attendance' });
    }
  });

  // ==========================================
  // BETTER AUTH & TEACHERS SYNCHRONIZER
  // ==========================================
  async function syncTeacherAuthAccount(teacher: { id: string; nip?: string | null; name: string; username?: string | null; password?: string | null; role?: string | null }) {
    let rawUsername = teacher.username ? teacher.username.trim() : '';
    if (!rawUsername) {
      rawUsername = (teacher.nip || teacher.id).trim().toLowerCase();
      try {
        await db.update(schema.teachers).set({ username: rawUsername }).where(eq(schema.teachers.id, teacher.id));
      } catch (e) {}
    }

    const email = rawUsername.includes('@') 
      ? rawUsername.toLowerCase() 
      : `${rawUsername.toLowerCase()}@bqa.local`;
    const name = (teacher.name || '').trim();

    const plainPassword = typeof teacher.password === 'string' && teacher.password.trim().length >= 8 ? teacher.password.trim() : undefined;

    try {
      const now = new Date();
      // 1. Cek apakah user sudah terdaftar berdasarkan teacherId atau email
      const userByTeacher = await db.query.user.findFirst({
        where: eq(schema.user.teacherId, teacher.id)
      });
      const userByEmail = await db.query.user.findFirst({
        where: eq(schema.user.email, email)
      });

      let targetUser: any;

      if (userByEmail) {
        if (userByEmail.teacherId && userByEmail.teacherId !== teacher.id) {
          throw new Error('Alamat akun sudah terhubung ke pegawai lain.');
        }
        if (!userByEmail.teacherId && !userByEmail.emailVerified) {
          throw new Error('Verifikasi alamat akun sebelum menyambungkannya ke pegawai.');
        }
        targetUser = userByEmail;
        await db.update(schema.user).set({
          teacherId: teacher.id,
          name: name || userByEmail.name,
          emailVerified: true,
          updatedAt: now
        }).where(eq(schema.user.id, userByEmail.id));

        // Bersihkan data user lama yang menggantung jika berbeda
        if (userByTeacher && userByTeacher.id !== userByEmail.id) {
          try {
            await db.delete(schema.account).where(eq(schema.account.userId, userByTeacher.id));
            await db.delete(schema.user).where(eq(schema.user.id, userByTeacher.id));
          } catch (e) {}
        }
      } else if (userByTeacher) {
        targetUser = userByTeacher;
        await db.update(schema.user).set({
          email: email,
          name: name || userByTeacher.name,
          emailVerified: true,
          updatedAt: now
        }).where(eq(schema.user.id, userByTeacher.id));
      } else {
        const newUserId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const insertedUsers = await db.insert(schema.user).values({
          id: newUserId,
          name: name || 'Asatidz',
          email: email,
          emailVerified: true,
          teacherId: teacher.id,
          createdAt: now,
          updatedAt: now,
        }).returning();
        targetUser = insertedUsers[0];
      }

      // 2. Hash password dan simpan/update ke tabel account

      const existingAccount = await db.query.account.findFirst({
        where: and(
          eq(schema.account.userId, targetUser.id),
          eq(schema.account.providerId, 'credential')
        )
      });

      if (existingAccount) {
        if (!plainPassword && existingAccount.password) return;
        await db.update(schema.account).set({
          password: await hashPassword(plainPassword || randomUUID()),
          issuer: 'local:credential',
          accountId: targetUser.id,
          updatedAt: now
        }).where(eq(schema.account.id, existingAccount.id));
      } else {
        const newAccountId = `acc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await db.insert(schema.account).values({
          id: newAccountId,
          accountId: targetUser.id,
          providerId: 'credential',
          userId: targetUser.id,
          password: await hashPassword(plainPassword || randomUUID()),
          issuer: 'local:credential',
          createdAt: now,
          updatedAt: now,
        });
      }
    } catch (err) {
      console.error('[AuthSync] Credential sync failed');
      throw err;
    }
  }

  async function requireStaff(req: any, res: any, next: any) {
    try {
      const session = await auth.api.getSession({ headers: new Headers(req.headers) });
      if (!session?.user) return res.status(401).json({ error: 'Sesi berakhir. Silakan masuk kembali.' });
      const user = await db.query.user.findFirst({ where: eq(schema.user.id, session.user.id) });
      const teacher = user?.teacherId
        ? await db.query.teachers.findFirst({ where: eq(schema.teachers.id, user.teacherId) })
        : null;
      if (!teacher?.isActive) return res.status(403).json({ error: 'Akun pegawai tidak aktif atau belum terhubung.' });
      req.staff = teacher;
      next();
    } catch (error) {
      console.error('Failed to verify staff session:', error);
      res.status(503).json({ error: 'Verifikasi sesi sedang tidak tersedia.' });
    }
  }

  function requireAdmin(req: any, res: any, next: any) {
    if (req.staff.role !== 'ADMIN') return res.status(403).json({ error: 'Akses khusus administrator.' });
    next();
  }

  const todayWib = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
  function withoutTeacherPassword<T extends { password?: string | null }>(teacher: T) {
    const { password: _password, ...safeTeacher } = teacher;
    return safeTeacher;
  }

  // The operational staff check-in creates a schedule-shaped FK target, not a lesson.
  const academicScheduleCondition = `s.unit IN (${ACADEMIC_UNITS.map(unit => "'"+unit+"'").join(', ')})
    AND s.id NOT LIKE 'SCHED-STAFF-%'`;

  app.get('/api/reports/teaching', requireStaff, requireAdmin, (req, res) => {
    const { month, unit = 'ALL', includeLegacy, scheduleMetrics } = req.query;
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
        (unit !== 'ALL' && !isAcademicUnit(unit))) {
      return res.status(400).json({ error: 'Pilih bulan dan unit yang valid.' });
    }
    try {
      const rows = sqliteDb.prepare(`
        SELECT a.id, a.date, a.clock_in_time AS clockInTime, a.status,
          a.schedule_id AS scheduleId, a.teacher_id AS assignedTeacherId,
          a.actual_teacher_id AS teacherId, t.name AS teacherName, s.unit,
          s.subject, s.class_name AS className, a.is_badal AS isBadal,
          a.recorded_by_teacher_id AS attendanceAuthor,
          j.id AS journalId, j.topic, j.learning_objectives AS learningObjectives,
          j.class_notes AS classNotes, j.assignment_given AS assignmentGiven,
          j.recorded_by_teacher_id AS journalAuthor
        FROM attendances a
        JOIN schedules s ON s.id = a.schedule_id
        LEFT JOIN teachers t ON t.id = a.actual_teacher_id
        LEFT JOIN journals j ON j.id = (
          SELECT id FROM journals WHERE attendance_id = a.id
          ORDER BY filled_at DESC, id DESC LIMIT 1
        )
        WHERE a.date >= ? || '-01' AND a.date < date(? || '-01', '+1 month')
          AND ${academicScheduleCondition}
          AND (? = 'ALL' OR s.unit = ?)
          AND COALESCE(a.attendance_type, 'KBM_REGULER') = 'KBM_REGULER'
          AND a.exam_session_id IS NULL
        ORDER BY s.unit, t.name, a.date, a.clock_in_time, a.id
      `).all(month, month, unit, unit);
      const entries = rows.map((row: any) => {
        const attendanceVerified = !!row.teacherId && row.attendanceAuthor === row.teacherId;
        const journalVerified = !!row.journalId && row.journalAuthor === row.teacherId;
        const showLegacy = includeLegacy === 'true';
        const hasPresence = !!row.clockInTime && ['HADIR_JURNAL_KOSONG', 'SELESAI', 'HADIR'].includes(row.status);
        return {
          ...row,
          attendanceVerified,
          journalVerified,
          hasPresence,
          hasJournal: !!row.journalId,
          attendanceCounted: (attendanceVerified || showLegacy) && hasPresence,
          hasLegacyJournal: !!row.journalId && !journalVerified,
          journalCounted: journalVerified || (showLegacy && !!row.journalId),
          journalId: journalVerified || showLegacy ? row.journalId : null,
          topic: journalVerified || showLegacy ? row.topic : null,
          learningObjectives: journalVerified || showLegacy ? row.learningObjectives : null,
          classNotes: journalVerified || showLegacy ? row.classNotes : null,
          assignmentGiven: journalVerified || showLegacy ? row.assignmentGiven : null,
        };
      });
      const compliance = scheduleMetrics === 'true' ? calculateScheduleCompliance({
        month, now: new Date(), records: entries,
        schedules: sqliteDb.prepare(`
          SELECT s.id, s.day_of_week AS day, s.start_time AS start, s.end_time AS end,
            s.teacher_id AS teacherId, t.name AS teacherName, s.unit, s.subject, s.class_name AS className,
            s.active_from AS activeFrom, s.active_until AS activeUntil
          FROM schedules s LEFT JOIN teachers t ON t.id = s.teacher_id
          WHERE ${academicScheduleCondition} AND (? = 'ALL' OR s.unit = ?)
            AND COALESCE(s.schedule_type, 'REGULER') = 'REGULER'
        `).all(unit, unit) as Parameters<typeof calculateScheduleCompliance>[0]['schedules'],
        badal: sqliteDb.prepare(`
          SELECT b.schedule_id AS scheduleId, b.date, b.badal_teacher_id AS teacherId
          FROM badal_assignments b
          WHERE b.date >= ? || '-01' AND b.date < date(? || '-01', '+1 month')
            AND b.status IN ('APPROVED', 'COMPLETED') AND COALESCE(b.badal_teacher_id, '') <> ''
          ORDER BY CASE b.status WHEN 'COMPLETED' THEN 0 ELSE 1 END, b.created_at DESC, b.id
        `).all(month, month) as Parameters<typeof calculateScheduleCompliance>[0]['badal'],
        teacherNames: new Map((sqliteDb.prepare('SELECT id, name FROM teachers').all() as { id: string; name: string }[])
          .map(t => [t.id, t.name])),
      }) : undefined;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        entries: entries.filter(row => includeLegacy === 'true' || row.attendanceVerified || row.journalVerified)
          .map(({ hasPresence: _hasPresence, hasJournal: _hasJournal, scheduleId: _scheduleId, assignedTeacherId: _assignedTeacherId, ...row }) => row),
        compliance,
        legacyAttendance: entries.filter(row => row.hasPresence && !row.attendanceVerified).length,
        legacyJournals: entries.filter(row => row.hasLegacyJournal).length,
      });
    } catch (error) {
      console.error('Failed to load monthly teaching report:', error);
      res.status(500).json({ error: 'Laporan bulanan gagal dimuat.' });
    }
  });

  // Staff identity comes from the server session, never client directory inference.
  app.get('/api/staff/me', requireStaff, (req, res) => {
    const { id, name, role, unit } = (req as any).staff;
    res.json({ id, name, role, unit });
  });

  // Teachers
  app.get('/api/teachers', requireStaff, async (req, res) => {
    try {
      const { unit } = req.query;
      let whereClause = undefined;
      if (unit && unit !== 'ALL' && unit !== 'undefined') {
        whereClause = eq(schema.teachers.unit, unit as any);
      }
      const teachers = await db.query.teachers.findMany({
        where: whereClause
      });
      res.json(teachers.map(teacher => teacherDirectoryRecord(teacher, (req as any).staff)));
    } catch (error) {
      console.error('Failed to fetch teachers:', error);
      res.status(500).json({ error: 'Failed to fetch teachers' });
    }
  });

  app.post('/api/teachers', requireStaff, requireAdmin, async (req, res) => {
    try {
      if (req.body.password !== undefined && req.body.password !== '' &&
          (typeof req.body.password !== 'string' || req.body.password.trim().length < 8 || req.body.password.length > 128)) {
        return res.status(400).json({ error: 'Password harus 8–128 karakter.' });
      }

      let cleanUsername: string | null = null;
      if (typeof req.body.username === 'string' && req.body.username.trim() !== '') {
        cleanUsername = req.body.username.trim().toLowerCase();
      }

      // 1. Cek duplikasi email / username pada guru lain
      if (cleanUsername) {
        const existingTeacherWithUsername = await db.query.teachers.findFirst({
          where: eq(schema.teachers.username, cleanUsername)
        });
        if (existingTeacherWithUsername) {
          return res.status(400).json({
            error: `Email / Username "${cleanUsername}" sudah digunakan oleh guru lain (${existingTeacherWithUsername.name}, NIP: ${existingTeacherWithUsername.nip}). Silakan gunakan email / username lain.`
          });
        }
      }

      // 2. Cek duplikasi NIP pada guru lain
      if (req.body.nip && typeof req.body.nip === 'string') {
        const cleanNip = req.body.nip.trim();
        const existingTeacherWithNip = await db.query.teachers.findFirst({
          where: eq(schema.teachers.nip, cleanNip)
        });
        if (existingTeacherWithNip) {
          return res.status(400).json({
            error: `NIP "${cleanNip}" sudah digunakan oleh guru lain (${existingTeacherWithNip.name}). Silakan gunakan NIP yang berbeda.`
          });
        }
      }

      const teacherId = req.body.id || `T-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

      // 3. Sanitasi objek agar hanya kolom valid di schema.teachers yang masuk ke database
      const teacherPayload = {
        id: teacherId,
        nip: req.body.nip ? String(req.body.nip).trim() : `PBQ-${Date.now()}`,
        name: String(req.body.name || '').trim(),
        position: req.body.position ? String(req.body.position).trim() : 'Guru',
        unit: req.body.unit || 'PESANTREN',
        baseSalary: Number(req.body.baseSalary) || 0,
        hourlyRate: Number(req.body.hourlyRate) || 0,
        dailyTransport: Number(req.body.dailyTransport) || 0,
        monthlyTransport: req.body.monthlyTransport !== undefined && req.body.monthlyTransport !== null ? Number(req.body.monthlyTransport) : 250000,
        monthlyMealAllowance: req.body.monthlyMealAllowance !== undefined && req.body.monthlyMealAllowance !== null ? Number(req.body.monthlyMealAllowance) : 375000,
        role: req.body.role || 'GURU',
        phone: req.body.phone ? String(req.body.phone).trim() : null,
        avatarColor: req.body.avatarColor || 'bg-teal-700',
        avatarUrl: req.body.avatarUrl || null,
        isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
        username: cleanUsername,
        password: null,
      };

      const result = await db.insert(schema.teachers).values(teacherPayload).returning();
      
      // 4. Sinkronisasi Better-Auth jika ada username & password
      await syncTeacherAuthAccount({ ...result[0], password: req.body.password });
      res.json(withoutTeacherPassword(result[0]));
    } catch (error: any) {
      console.error('Failed to create teacher:', error);
      if (error?.message?.includes('UNIQUE constraint failed: teachers.username')) {
        return res.status(400).json({ error: `Email / Username "${req.body.username}" sudah digunakan oleh guru lain.` });
      }
      if (error?.message?.includes('UNIQUE constraint failed: teachers.nip')) {
        return res.status(400).json({ error: `NIP "${req.body.nip}" sudah digunakan oleh guru lain.` });
      }
      if (error?.message?.includes('UNIQUE constraint failed')) {
        return res.status(400).json({ error: 'Gagal menambahkan guru: Terjadi duplikasi data unik (NIP atau Username).' });
      }
      res.status(500).json({ error: error?.message || 'Failed to create teacher' });
    }
  });

  app.post('/api/teachers/bulk', requireStaff, requireAdmin, async (req, res) => {
    try {
      const list = req.body;
      if (!Array.isArray(list) || list.length === 0) {
        return res.status(400).json({ error: 'Data guru kosong' });
      }

      const results: any[] = [];
      for (let idx = 0; idx < list.length; idx++) {
        const item = list[idx];
        const nip = item.nip ? String(item.nip).trim() : `PBQ-${Date.now()}-${idx}`;
        const name = String(item.name || '').trim();
        const username = typeof item.username === 'string' && item.username.trim() 
          ? item.username.trim().toLowerCase() 
          : nip.toLowerCase();
        const rawRole = item.role || 'GURU';
        const password = typeof item.password === 'string' && item.password.trim().length >= 8 ? item.password.trim() : undefined;

        // Cek apakah guru sudah terdaftar berdasarkan NIP, ID, atau Username
        const existing = await db.query.teachers.findFirst({
          where: or(
            eq(schema.teachers.nip, nip),
            item.id ? eq(schema.teachers.id, item.id) : undefined,
            username ? eq(schema.teachers.username, username) : undefined
          )
        });

        let savedTeacher: any;
        if (existing) {
          const updated = await db.update(schema.teachers).set({
            nip: nip || existing.nip,
            name: name || existing.name,
            position: item.position ? String(item.position).trim() : existing.position,
            unit: item.unit || existing.unit,
            baseSalary: Number(item.baseSalary) || existing.baseSalary,
            hourlyRate: Number(item.hourlyRate) || existing.hourlyRate,
            dailyTransport: Number(item.dailyTransport) || existing.dailyTransport,
            monthlyTransport: item.monthlyTransport !== undefined && item.monthlyTransport !== null ? Number(item.monthlyTransport) : (existing.monthlyTransport !== undefined && existing.monthlyTransport !== null ? existing.monthlyTransport : 250000),
            monthlyMealAllowance: item.monthlyMealAllowance !== undefined && item.monthlyMealAllowance !== null ? Number(item.monthlyMealAllowance) : (existing.monthlyMealAllowance !== undefined && existing.monthlyMealAllowance !== null ? existing.monthlyMealAllowance : 375000),
            role: rawRole,
            phone: item.phone ? String(item.phone).trim() : existing.phone,
            username: username,
            password: null,
            isActive: item.isActive !== undefined ? Boolean(item.isActive) : existing.isActive,
          }).where(eq(schema.teachers.id, existing.id)).returning();
          savedTeacher = updated[0];
        } else {
          const newId = item.id || `T-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`;
          const inserted = await db.insert(schema.teachers).values({
            id: newId,
            nip: nip,
            name: name,
            position: item.position ? String(item.position).trim() : 'Guru',
            unit: item.unit || 'PESANTREN',
            baseSalary: Number(item.baseSalary) || 0,
            hourlyRate: Number(item.hourlyRate) || 0,
            dailyTransport: Number(item.dailyTransport) || 0,
            monthlyTransport: item.monthlyTransport !== undefined && item.monthlyTransport !== null ? Number(item.monthlyTransport) : 250000,
            monthlyMealAllowance: item.monthlyMealAllowance !== undefined && item.monthlyMealAllowance !== null ? Number(item.monthlyMealAllowance) : 375000,
            role: rawRole,
            phone: item.phone ? String(item.phone).trim() : null,
            avatarColor: item.avatarColor || 'bg-teal-700',
            avatarUrl: item.avatarUrl || null,
            isActive: item.isActive !== undefined ? Boolean(item.isActive) : true,
            username: username,
            password: null,
          }).returning();
          savedTeacher = inserted[0];
        }

        results.push(savedTeacher);
        await syncTeacherAuthAccount({ ...savedTeacher, password });
      }

      res.json(results);
    } catch (error: any) {
      console.error('Bulk teacher insertion error:', error);
      res.status(500).json({ error: error?.message || 'Failed to bulk insert teachers' });
    }
  });

  app.patch('/api/teachers/:id', requireStaff, requireAdmin, async (req, res) => {
    try {
      const existingTeacher = await db.query.teachers.findFirst({
        where: eq(schema.teachers.id, req.params.id)
      });
      if (!existingTeacher) return res.status(404).json({ error: 'Data guru tidak ditemukan' });

      const updateData: Partial<typeof schema.teachers.$inferInsert> = {};
      for (const key of ['nip', 'name', 'position', 'phone', 'avatarColor', 'avatarUrl', 'username'] as const) {
        if (!(key in req.body)) continue;
        const input = req.body[key];
        if (input !== null && typeof input !== 'string') return res.status(400).json({ error: `Nilai ${key} tidak valid.` });
        const value = typeof input === 'string' ? input.trim() : '';
        if (key === 'nip' || key === 'name' || key === 'position') {
          if (!value) return res.status(400).json({ error: `Nilai ${key} wajib diisi.` });
          updateData[key] = value;
        } else {
          updateData[key] = (key === 'username' ? value.toLowerCase() : value) || null;
        }
      }
      for (const key of ['baseSalary', 'hourlyRate', 'dailyTransport', 'monthlyTransport', 'monthlyMealAllowance'] as const) {
        if (!(key in req.body)) continue;
        const value = req.body[key];
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
          return res.status(400).json({ error: `Nilai ${key} harus bilangan bulat nonnegatif.` });
        }
        updateData[key] = value;
      }
      for (const key of ['role', 'unit'] as const) {
        if (!(key in req.body)) continue;
        const value = req.body[key];
        if (typeof value !== 'string' || !(key === 'unit'
          ? ['SMP', 'MA', 'PESANTREN', 'UMUM']
          : ['ADMIN', 'GURU', 'KEPALA_SMP', 'KEPALA_MA', 'KEPALA_PESANTREN', 'STAFF', 'KETUA_SARPRAS', 'KEUANGAN']).includes(value) && value !== existingTeacher[key]) {
          return res.status(400).json({ error: `Nilai ${key} tidak valid.` });
        }
        updateData[key] = value;
      }
      if ('isActive' in req.body) {
        if (typeof req.body.isActive !== 'boolean') return res.status(400).json({ error: 'Status pegawai tidak valid.' });
        updateData.isActive = req.body.isActive;
      }
      if (req.body.password !== undefined && req.body.password !== '' &&
          (typeof req.body.password !== 'string' || req.body.password.trim().length < 8 || req.body.password.length > 128)) {
        return res.status(400).json({ error: 'Password harus 8–128 karakter.' });
      }
      if (!Object.keys(updateData).length && !req.body.password) return res.json(withoutTeacherPassword(existingTeacher));
      if (!Object.keys(updateData).length) {
        await syncTeacherAuthAccount({ ...existingTeacher, password: req.body.password });
        return res.json(withoutTeacherPassword(existingTeacher));
      }

      const result = await db.update(schema.teachers).set(updateData).where(eq(schema.teachers.id, req.params.id)).returning();
      const updatedTeacher = result[0];
      
      // Sinkronisasi Better-Auth secara konsisten & aman
      if (!updatedTeacher) return res.status(404).json({ error: 'Guru tidak ditemukan.' });
      await syncTeacherAuthAccount({ ...updatedTeacher, password: req.body.password });

      res.json(withoutTeacherPassword(updatedTeacher));
    } catch (error: any) {
      console.error(error);
      if (error?.message?.includes('UNIQUE constraint failed')) {
        return res.status(400).json({ error: 'Gagal memperbarui: NIP atau Username sudah digunakan guru lain.' });
      }
      res.status(500).json({ error: error?.message || 'Failed to update teacher' });
    }
  });

  // Link Google Account to Teacher Record
  app.post('/api/auth/link-google-teacher', async (req, res) => {
    try {
      const headersObj = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) {
          headersObj.set(key, Array.isArray(value) ? value.join(', ') : (value as string));
        }
      }
      const session = await auth.api.getSession({ headers: headersObj });
      if (!session?.user) {
        return res.status(401).json({ error: 'Sesi tidak valid' });
      }

      const userEmail = (session.user.email || '').toLowerCase().trim();
      if (!session.user.emailVerified) {
        return res.status(403).json({ error: 'Verifikasi email Google sebelum menghubungkan akun.' });
      }
      const allTeachers = await db.query.teachers.findMany({ columns: { id: true, isActive: true, username: true, role: true, name: true } });
      const teachersByEmail = allTeachers.filter(t => t.isActive && typeof t.username === 'string' && t.username.trim().toLowerCase() === userEmail);
      const matched = teachersByEmail.length === 1 ? teachersByEmail[0] : null;

      if (!matched) {
        return res.status(404).json({
          error: `Akun Google (${session.user.email}) belum terdaftar pada Master Data Asatidz HRIS. Silakan hubungi Administrator untuk mendaftarkan akun ini.`
        });
      }

      const existing = await db.query.user.findFirst({
        where: eq(schema.user.id, session.user.id), columns: { teacherId: true },
      });
      if (!existing || (existing.teacherId && existing.teacherId !== matched.id)) {
        return res.status(403).json({ error: 'Akun sudah terhubung ke pegawai lain.' });
      }

      // Link only the exact, verified email in the staff directory.
      await db.update(schema.user).set({
        teacherId: String(matched.id),
        updatedAt: new Date()
      }).where(eq(schema.user.id, session.user.id));


      res.json({
        success: true,
        teacherId: matched.id,
        role: matched.role,
        name: matched.name
      });
    } catch (err: any) {
      console.error('Error linking Google teacher:', err);
      res.status(500).json({ error: err.message || 'Gagal menghubungkan akun Google' });
    }
  });

  // Batch Sync All Teachers to Better-Auth (Supports GET & POST)
  app.all('/api/teachers/sync-auth', requireStaff, requireAdmin, async (req, res) => {
    try {
      const allTeachers = (await db.query.teachers.findMany()) as any[];
      let syncedCount = 0;
      for (const t of allTeachers) {
        await syncTeacherAuthAccount({ ...t, password: undefined });
          if (t.password) await db.update(schema.teachers).set({ password: null }).where(eq(schema.teachers.id, t.id));
        syncedCount++;
      }
      res.json({ success: true, syncedCount, totalTeachers: allTeachers.length });
    } catch (err: any) {
      console.error('Failed to batch sync teachers auth:', err);
      res.status(500).json({ error: err.message || 'Gagal sinkronisasi data akun guru' });
    }
  });

  app.post('/api/teachers/:id/deactivate', requireStaff, requireAdmin, (req: any, res) => {
    const id = req.params.id;
    if (id === req.staff.id) return res.status(409).json({ error: 'Administrator tidak dapat menonaktifkan akun sendiri.' });
    try {
      const changed = sqliteDb.transaction(() => {
        const result = sqliteDb.prepare('UPDATE teachers SET is_active = 0 WHERE id = ?').run(id);
        if (!result.changes) return false;
        sqliteDb.prepare('DELETE FROM session WHERE user_id IN (SELECT id FROM user WHERE teacher_id = ?)').run(id);
        return true;
      }).immediate();
      if (!changed) return res.status(404).json({ error: 'Pegawai tidak ditemukan.' });
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: 'Akun belum dapat dinonaktifkan.' });
    }
  });

  app.delete('/api/teachers/:id', requireStaff, requireAdmin, (_req, res) =>
    res.status(405).json({ error: 'Penghapusan pegawai dinonaktifkan untuk menjaga riwayat. Gunakan Nonaktifkan akun.' }));

  // Schedules
  app.get('/api/schedules', requireStaff, async (req, res) => {
    try {
      const { teacherId, unit, scheduleType, month } = req.query;
      const bounds = month === undefined ? null : (typeof month === 'string' ? selectedMonthBounds(month) : null);
      if (month !== undefined && !bounds) return res.status(400).json({ error: 'Bulan harus dalam format YYYY-MM.' });
      const conditions = [];

      if (teacherId && teacherId !== 'ALL' && teacherId !== 'undefined' && teacherId !== '') {
        conditions.push(eq(schema.schedules.teacherId, teacherId as string));
      }

      if (unit && unit !== 'ALL' && unit !== 'undefined' && unit !== '') {
        conditions.push(eq(schema.schedules.unit, unit as any));
      }

      if (scheduleType && scheduleType !== 'ALL' && scheduleType !== 'undefined' && scheduleType !== '') {
        conditions.push(eq(schema.schedules.scheduleType, scheduleType as any));
      }

      let whereClause = undefined;
      if (conditions.length === 1) {
        whereClause = conditions[0];
      } else if (conditions.length > 1) {
        whereClause = and(...conditions);
      }

      const schedules = await db.query.schedules.findMany({
        where: whereClause
      });
      res.json(bounds ? schedules.filter(s => (!s.activeFrom || s.activeFrom < bounds[1]) && (!s.activeUntil || bounds[0] < s.activeUntil)) : schedules);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch schedules' });
    }
  });

  app.post('/api/schedules', requireStaff, requireAdmin, (req, res) => {
    try {
      const result = saveScheduleBatch([req.body]);
      if ('error' in result) return res.status(result.status).json({ error: result.error });
      return res.json(result.rows[0]);
    } catch (error) {
      console.error('Create schedule error:', error);
      return res.status(500).json({ error: 'Jadwal baru belum berhasil disimpan' });
    }
  });

  app.post('/api/schedules/bulk', requireStaff, requireAdmin, (req, res) => {
    if (!Array.isArray(req.body) || req.body.length === 0 || req.body.length > 1000) {
      return res.status(400).json({ error: 'Impor memerlukan 1–1.000 baris jadwal' });
    }
    try {
      const result = saveScheduleBatch(req.body);
      if ('error' in result) return res.status(result.status).json({ error: result.error });
      return res.json(result.rows);
    } catch (error) {
      console.error('Bulk schedule insertion error:', error);
      return res.status(500).json({ error: 'Impor gagal. Tidak ada jadwal dari berkas ini yang disimpan.' });
    }
  });

  app.patch('/api/schedules/:id', requireStaff, requireAdmin, (req, res) => {
    try {
      const result = saveScheduleBatch([req.body], req.params.id);
      if ('error' in result) return res.status(result.status).json({ error: result.error });
      return res.json(result.rows[0]);
    } catch (error) {
      console.error('Failed to update schedule:', error);
      return res.status(500).json({ error: 'Perubahan jadwal belum berhasil disimpan' });
    }
  });

  // Semester preview and activation share the same validation and write transaction.
  app.post('/api/schedules/semester/preview', requireStaff, requireAdmin, (req, res) => {
    try {
      const result = planSemesterImport(req.body, true);
      if ('error' in result) return res.status(result.status).json({ error: result.error });
      return res.json(result.plan);
    } catch {
      return res.status(500).json({ error: 'Pratinjau belum dapat dibuat.' });
    }
  });

  app.post('/api/schedules/semester/activate', requireStaff, requireAdmin, (req, res) => {
    try {
      const result = planSemesterImport(req.body, false);
      if ('error' in result) return res.status(result.status).json({ error: result.error });
      return res.json(result.plan);
    } catch {
      return res.status(500).json({ error: 'Aktivasi gagal. Tidak ada jadwal yang diubah.' });
    }
  });

  app.post('/api/schedules/:id/retire', requireStaff, requireAdmin, (req, res) => {
    try {
      const result = retireSchedule(req.params.id, req.body?.effectiveDate);
      if ('error' in result) return res.status(result.status).json({ error: result.error });
      return res.json(result.rows[0]);
    } catch {
      return res.status(500).json({ error: 'Jadwal belum dapat diakhiri.' });
    }
  });

  app.delete('/api/schedules/:id', requireStaff, requireAdmin, (_req, res) => {
    return res.status(405).json({ error: 'Penghapusan jadwal KBM dinonaktifkan agar riwayat tetap utuh. Gunakan Akhiri Jadwal.' });
  });

  // Attendances
  const formatStoredJournal = (journal: typeof schema.journals.$inferSelect) => {
    const stamp = journal.filledAt ? new Date(journal.filledAt) : null;
    const studentAttendance = {
      totalStudents: journal.totalStudents, presentCount: journal.presentCount,
      sickCount: journal.sickCount, permittedCount: journal.permittedCount, absentCount: journal.absentCount,
    };
    return {
      id: journal.id, attendanceId: journal.attendanceId, scheduleId: journal.scheduleId,
      date: journal.date, teacherId: journal.teacherId, topic: journal.topic,
      learningObjectives: journal.learningObjectives || undefined, classNotes: journal.classNotes || undefined,
      assignmentGiven: journal.assignmentGiven || undefined,
      filledAt: stamp && Number.isFinite(stamp.getTime()) ? stamp.toISOString() : '',
      studentAttendance: Object.values(studentAttendance).every(
        value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      ) ? studentAttendance : undefined,
    };
  };

  app.get('/api/attendances', async (req, res) => {
    try {
      const { teacherId, unit } = req.query;
      let attendancesList = await db.query.attendances.findMany() as (typeof schema.attendances.$inferSelect)[];
      const attendanceIds = new Set(attendancesList.map(row => row.id));

      if (teacherId && teacherId !== 'ALL' && teacherId !== 'undefined' && teacherId !== '') {
        attendancesList = attendancesList.filter(a => a.teacherId === teacherId || a.actualTeacherId === teacherId);
      }

      if (unit && unit !== 'ALL' && unit !== 'undefined' && unit !== '') {
        // Find all schedule IDs for this unit
        const unitSchedules = await db.query.schedules.findMany({
          where: eq(schema.schedules.unit, unit as any)
        });
        const unitScheduleIds = new Set(unitSchedules.map(s => s.id));
        attendancesList = attendancesList.filter(a => unitScheduleIds.has(a.scheduleId as string));
      }

      const allJournals = await db.query.journals.findMany() as (typeof schema.journals.$inferSelect)[];
      const allExamReports = await db.query.examReports.findMany();

      const lookupJournal = makeAttendanceJournalLookup(allJournals, attendanceIds);
      const records = attendancesList.map((att) => {
        const journal = att.attendanceType === 'PENGAWAS_UJIAN' || att.examSessionId ? undefined : lookupJournal(att);
        const examReport = allExamReports.find(r =>
          r.attendanceId === att.id ||
          (att.examSessionId && r.sessionId === att.examSessionId)
        );

        let formattedJournal = undefined;
        let effectiveStatus = att.status;

        if (journal) {
          effectiveStatus = 'SELESAI';
          formattedJournal = formatStoredJournal(journal);
        } else if (examReport) {
          effectiveStatus = 'SELESAI';
        }

        return { 
          ...att, 
          status: effectiveStatus,
          journal: formattedJournal,
          examReport: examReport ? {
            ...examReport,
            handoverConfirmed: Boolean(examReport.handoverConfirmed),
            submittedAt: examReport.submittedAt instanceof Date ? examReport.submittedAt.toISOString() : String(examReport.submittedAt)
          } : undefined
        };
      });

      res.json(records);
    } catch (error) {
      console.error('Failed to fetch attendances:', error);
      res.status(500).json({ error: 'Failed to fetch attendances' });
    }
  });

  app.post('/api/attendances', requireStaff, async (req: any, res) => {
    try {
      const { scheduleId, date, status, clockInTime, notes, location, teacherId, actualTeacherId } = req.body ?? {};
      if (typeof scheduleId !== 'string' || !validScheduleDate(date)) {
        return res.status(400).json({ error: 'Jadwal dan tanggal presensi tidak valid.' });
      }

      const record = db.transaction(tx => {
        const schedule = tx.query.schedules.findFirst({ where: eq(schema.schedules.id, scheduleId) }).sync();
        if (!schedule) return { code: 404, error: 'Jadwal tidak ditemukan.' };
        const staff = req.staff;
        const supervisor = staff.role === 'ADMIN' || (staff.role === 'KEPALA_SMP' && schedule.unit === 'SMP') ||
          (staff.role === 'KEPALA_MA' && schedule.unit === 'MA') ||
          (staff.role === 'KEPALA_PESANTREN' && schedule.unit === 'PESANTREN');
        const isClockIn = status === 'HADIR_JURNAL_KOSONG';
        const badal = tx.query.badalAssignments.findFirst({
          where: and(eq(schema.badalAssignments.scheduleId, scheduleId), eq(schema.badalAssignments.date, date),
            inArray(schema.badalAssignments.status, ['APPROVED', 'COMPLETED']))
        }).sync();
        const replacement = badal && ['APPROVED', 'COMPLETED'].includes(badal.status) ? badal.badalTeacherId : null;
        if (!supervisor && (!isClockIn || (replacement || schedule.teacherId) !== staff.id)) {
          return { code: 403, error: 'Anda tidak ditugaskan pada jadwal ini.' };
        }
        const existing = tx.query.attendances.findFirst({
          where: and(eq(schema.attendances.scheduleId, scheduleId), eq(schema.attendances.date, date))
        }).sync();
        if (!existing && isAcademicSchedule(schedule) && !isScheduleEffective(schedule, date)) {
          return { code: 409, error: 'Jadwal tidak aktif pada tanggal presensi.' };
        }
        if (isClockIn && existing?.clockInTime && existing.actualTeacherId === staff.id) return { row: existing };
        if (isClockIn && existing && ['SELESAI', 'IZIN', 'SAKIT'].includes(existing.status)) {
          return { code: 409, error: 'Presensi jadwal ini sudah ditutup.' };
        }
        if (isClockIn && !supervisor) {
          if (date !== todayWib()) return { code: 409, error: 'Presensi harus dilakukan pada tanggal jadwal (WIB).' };
          const settings = tx.query.geofenceSettings.findFirst({ where: eq(schema.geofenceSettings.id, 'default_geofence') }).sync()
            ?? tx.query.geofenceSettings.findFirst().sync();
          const { latitude, longitude, accuracy } = location ?? {};
          if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
            return { code: 422, error: 'Ambil ulang lokasi GPS sebelum presensi.' };
          }
          if (!settings) return { code: 503, error: 'Pengaturan GPS belum tersedia. Coba lagi atau hubungi Admin.' };
          const distance = calculateHaversineDistance(latitude, longitude, Number(settings.latitude), Number(settings.longitude));
          const tolerance = typeof accuracy === 'number' && Number.isFinite(accuracy) ? Math.max(0, Math.min(60, accuracy)) : 0;
          if (settings.strictMode && distance - tolerance > Number(settings.radiusMeters)) {
            return { code: 422, error: 'Lokasi di luar radius presensi. Coba ambil ulang GPS.' };
          }
        }
        if (typeof status !== 'string' || typeof clockInTime !== 'string' && clockInTime != null) {
          return { code: 400, error: 'Status atau jam presensi tidak valid.' };
        }
        const target = isClockIn && !supervisor ? staff.id : actualTeacherId || teacherId || schedule.teacherId;
        const teacher = tx.query.teachers.findFirst({ where: eq(schema.teachers.id, target) }).sync();
        if (!teacher) return { code: 400, error: 'Guru presensi tidak ditemukan.' };
        const penalty = clockInTime ? calculateLatePenalty(clockInTime, schedule.startTime, teacher.dailyTransport, schedule.hours, teacher.hourlyRate) : {};
        const values = {
          scheduleId, date, status, clockInTime, notes: typeof notes === 'string' ? notes : null,
          teacherId: schedule.teacherId, actualTeacherId: teacher.id, isBadal: teacher.id !== schedule.teacherId,
          recordedByTeacherId: isClockIn && staff.id === teacher.id ? staff.id : existing?.recordedByTeacherId ?? null,
          ...penalty,
        };
        const row = existing
          ? tx.update(schema.attendances).set(values).where(eq(schema.attendances.id, existing.id)).returning().get()
          : tx.insert(schema.attendances).values({ id: randomUUID(), ...values }).returning().get();
        return { row };
      }, { behavior: 'immediate' });
      if ('error' in record) return res.status(record.code || 400).json({ error: record.error });
      res.json(record.row);
    } catch (error: any) {
      console.error('Failed to create attendance:', error);
      res.status(error?.code?.startsWith('SQLITE_BUSY') ? 503 : 500).json({ error: 'Presensi gagal disimpan. Silakan coba lagi.' });
    }
  });

  // Journals
  app.get('/api/journals/student-roster/:attendanceId', requireStaff, (req: any, res) => {
    try {
      const attendance = db.query.attendances.findFirst({ where: eq(schema.attendances.id, req.params.attendanceId) }).sync();
      if (!attendance) return res.status(404).json({ error: 'Sesi jurnal tidak ditemukan.' });
      if (req.staff.role !== 'ADMIN' && (attendance.actualTeacherId || attendance.teacherId) !== req.staff.id) {
        return res.status(403).json({ error: 'Anda tidak ditugaskan mengisi jurnal ini.' });
      }
      const journal = db.query.journals.findFirst({ where: eq(schema.journals.attendanceId, attendance.id) }).sync();
      if (journal) {
        const rows = db.select({ id: schema.students.id, name: schema.students.name, status: schema.studentAttendances.status })
          .from(schema.studentAttendances)
          .innerJoin(schema.students, eq(schema.students.id, schema.studentAttendances.studentId))
          .where(eq(schema.studentAttendances.journalId, journal.id))
          .orderBy(asc(schema.students.name), asc(schema.students.id)).all();
        return res.json({ data: rows, recorded: true });
      }
      const schedule = attendance.scheduleId && db.query.schedules.findFirst({ where: eq(schema.schedules.id, attendance.scheduleId) }).sync();
      if (!schedule) return res.status(404).json({ error: 'Jadwal sesi ini tidak ditemukan.' });
      const rows = db.select({ id: schema.students.id, name: schema.students.name, status: schema.students.status,
        className: schema.students.className, classPesantren: schema.students.classPesantren })
        .from(schema.students).orderBy(asc(schema.students.name), asc(schema.students.id)).all();
      res.json({ data: rows.filter(student => belongsToJournalClass(student, schedule)).map(({ id, name }) => ({ id, name })), recorded: false });
    } catch (error) {
      console.error('Failed to fetch journal student roster:', error);
      res.status(500).json({ error: 'Daftar santri untuk jurnal gagal dimuat.' });
    }
  });

  app.get('/api/journals', async (req, res) => {
    try {
      const journalsList = await db.query.journals.findMany();
      const formatted = (journalsList as (typeof schema.journals.$inferSelect)[]).map(formatStoredJournal);
      res.json(formatted);
    } catch (error) {
      console.error('Failed to fetch journals:', error);
      res.status(500).json({ error: 'Failed to fetch journals' });
    }
  });

  app.post('/api/journals', requireStaff, async (req: any, res) => {
    try {
      const {
        id,
        attendanceId,
        scheduleId,
        date,
        teacherId,
        topic,
        learningObjectives,
        classNotes,
        assignmentGiven,
        studentAttendance,
        studentAttendancesList,
        studentAttendanceReviewed,
        filledAt,
        totalStudents,
        presentCount,
        sickCount,
        permittedCount,
        absentCount
      } = req.body;

      if (typeof topic !== 'string' || !topic.trim()) return res.status(400).json({ error: 'Pokok materi jurnal wajib diisi.' });
      const journalId = randomUUID();
      const totStudents = studentAttendance?.totalStudents ?? totalStudents ?? 0;
      const presCount = studentAttendance?.presentCount ?? presentCount ?? 0;
      const sCount = studentAttendance?.sickCount ?? sickCount ?? 0;
      const permCount = studentAttendance?.permittedCount ?? permittedCount ?? 0;
      const absCount = studentAttendance?.absentCount ?? absentCount ?? 0;
      if (![totStudents, presCount, sCount, permCount, absCount].every(value => Number.isSafeInteger(value) && value >= 0)) {
        return res.status(400).json({ error: 'Jumlah kehadiran santri harus berupa bilangan bulat positif atau nol.' });
      }
      if (studentAttendancesList != null && (!Array.isArray(studentAttendancesList) ||
        studentAttendancesList.some(entry => typeof entry?.studentId !== 'string' || !entry.studentId || !isStudentAttendanceStatus(entry.status)))) {
        return res.status(400).json({ error: 'Detail kehadiran santri tidak valid.' });
      }
      const parsedFilledAt = filledAt ? new Date(filledAt) : new Date();
      const todayStr = todayWib();
      if (Number.isNaN(parsedFilledAt.getTime())) return res.status(400).json({ error: 'Waktu jurnal tidak valid.' });
      const result = db.transaction(tx => {

        // 1. Ensure attendance record exists in DB and is linked
        let targetAttendance = null;
        if (attendanceId) {
          targetAttendance = tx.query.attendances.findFirst({
            where: eq(schema.attendances.id, attendanceId)
          }).sync();
        }

        if (!targetAttendance && scheduleId && date) {
          targetAttendance = tx.query.attendances.findFirst({
            where: and(
              eq(schema.attendances.scheduleId, scheduleId),
              eq(schema.attendances.date, date)
            )
          }).sync();
        }

        const effectiveDate = date || targetAttendance?.date || todayStr;
        const effectiveScheduleId = scheduleId || targetAttendance?.scheduleId;
        let effectiveTeacherId = teacherId || targetAttendance?.actualTeacherId || targetAttendance?.teacherId;

        if (!targetAttendance || !targetAttendance.clockInTime) {
          return { code: 409, error: 'Presensi GPS harus tersimpan sebelum membuat jurnal.' };
        }
        if (scheduleId && targetAttendance.scheduleId !== scheduleId || date && targetAttendance.date !== date) {
          return { code: 409, error: 'Jurnal tidak cocok dengan jadwal atau tanggal presensi.' };
        }
        const staff = req.staff;
        if (staff.role !== 'ADMIN' && (targetAttendance.actualTeacherId || targetAttendance.teacherId) !== staff.id) {
          return { code: 403, error: 'Anda tidak ditugaskan mengisi jurnal ini.' };
        }
        effectiveTeacherId = targetAttendance.actualTeacherId || targetAttendance.teacherId;
        const effectiveAttendanceId = targetAttendance.id;
        const finalScheduleId = effectiveScheduleId || targetAttendance.scheduleId;
        if (!finalScheduleId) throw new Error('Jurnal KBM tidak memiliki jadwal.');

        // 2. Check if journal already exists for this attendance or (scheduleId, date)
        let existing = null;
        if (effectiveAttendanceId) {
          existing = tx.query.journals.findFirst({
            where: eq(schema.journals.attendanceId, effectiveAttendanceId)
          }).sync();
        }
        if (!existing && finalScheduleId && effectiveDate) {
          existing = tx.query.journals.findFirst({
            where: and(
              eq(schema.journals.scheduleId, finalScheduleId),
              eq(schema.journals.date, effectiveDate)
            )
          }).sync();
        }

        const storedAttendance = existing ? tx.select({ status: schema.studentAttendances.status })
          .from(schema.studentAttendances).where(eq(schema.studentAttendances.journalId, existing.id)).all() : [];
        const requestedDetails = Array.isArray(studentAttendancesList) ? studentAttendancesList : [];
        let totals = {
          totalStudents: totStudents, presentCount: presCount, sickCount: sCount,
          permittedCount: permCount, absentCount: absCount,
        };
        // Edits that omit the roster keep previously recorded statuses intact, even after class changes.
        if (requestedDetails.length > 0 || !existing) {
          const schedule = tx.query.schedules.findFirst({ where: eq(schema.schedules.id, finalScheduleId) }).sync();
          if (!schedule) return { code: 409, error: 'Jadwal sesi ini tidak ditemukan.' };
          const roster = tx.select({ id: schema.students.id, status: schema.students.status,
            className: schema.students.className, classPesantren: schema.students.classPesantren }).from(schema.students).all()
            .filter(student => belongsToJournalClass(student, schedule));
          const error = validateJournalRoster(requestedDetails, roster);
          if (error) return { code: 400, error };
          if (requestedDetails.length > 0) totals = summarizeStudentAttendance(requestedDetails);
        }
        if (requestedDetails.length === 0 && storedAttendance.length > 0) totals = summarizeStudentAttendance(storedAttendance);
        if (totals.presentCount + totals.sickCount + totals.permittedCount + totals.absentCount > totals.totalStudents) {
          return { code: 400, error: 'Jumlah status kehadiran tidak boleh melebihi jumlah santri.' };
        }
        tx.update(schema.attendances).set({ status: 'SELESAI' })
          .where(eq(schema.attendances.id, targetAttendance.id)).run();
        const journalDbValues = {
          attendanceId: effectiveAttendanceId,
          scheduleId: finalScheduleId,
          date: effectiveDate,
          teacherId: effectiveTeacherId,
          topic: topic || 'Materi KBM',
          learningObjectives: learningObjectives || null,
          classNotes: classNotes || null,
          ...totals,
          assignmentGiven: assignmentGiven || null,
          filledAt: parsedFilledAt,
          recordedByTeacherId: existing?.recordedByTeacherId ?? (staff.id === effectiveTeacherId ? staff.id : null),
        };

        let resultRecord;
        if (existing) {
          const updated = tx.update(schema.journals)
            .set(journalDbValues)
            .where(eq(schema.journals.id, existing.id))
            .returning().get();
          resultRecord = updated;
        } else {
          const inserted = tx.insert(schema.journals).values({
            id: journalId,
            ...journalDbValues
          }).returning().get();
          resultRecord = inserted;
        }

        // Save detailed student attendances if provided
        if (requestedDetails.length > 0) {
          tx.delete(schema.studentAttendances).where(eq(schema.studentAttendances.journalId, resultRecord.id)).run();
          tx.insert(schema.studentAttendances).values(requestedDetails.map(sa => ({
            id: randomUUID(), studentId: sa.studentId, journalId: resultRecord.id, status: sa.status,
          }))).run();
          tx.delete(schema.journalAttendanceReviews).where(eq(schema.journalAttendanceReviews.journalId, resultRecord.id)).run();
          if (studentAttendanceReviewed === true) {
            tx.insert(schema.journalAttendanceReviews).values({
              journalId: resultRecord.id, reviewedAt: new Date(), reviewerId: staff.id,
            }).run();
          }
        }

        // Format response for frontend
        const formattedResponse = {
          id: resultRecord.id,
          attendanceId: resultRecord.attendanceId,
          scheduleId: resultRecord.scheduleId,
          date: resultRecord.date,
          teacherId: resultRecord.teacherId,
          topic: resultRecord.topic,
          learningObjectives: resultRecord.learningObjectives,
          classNotes: resultRecord.classNotes,
          assignmentGiven: resultRecord.assignmentGiven,
          filledAt: resultRecord.filledAt ? new Date(resultRecord.filledAt).toISOString() : new Date().toISOString(),
          studentAttendance: {
            totalStudents: resultRecord.totalStudents,
            presentCount: resultRecord.presentCount,
            sickCount: resultRecord.sickCount,
            permittedCount: resultRecord.permittedCount,
            absentCount: resultRecord.absentCount,
          }
        };

        return { row: formattedResponse };
      }, { behavior: 'immediate' });
      if ('error' in result) return res.status(result.code || 400).json({ error: result.error });
      res.json(result.row);
    } catch (error: any) {
      console.error('Failed to create/update journal:', error);
      res.status(error?.code?.startsWith('SQLITE_BUSY') ? 503 : 500).json({ error: 'Jurnal gagal disimpan. Silakan coba lagi.' });
    }
  });

  // Badal Assignments
  app.get('/api/badal', async (req, res) => {
    try {
      const { unit } = req.query;
      let badal = await db.query.badalAssignments.findMany();

      if (unit && unit !== 'ALL' && unit !== 'undefined' && unit !== '') {
        const unitSchedules = await db.query.schedules.findMany({
          where: eq(schema.schedules.unit, unit as any)
        });
        const unitScheduleIds = new Set(unitSchedules.map(s => s.id));
        badal = badal.filter(b => unitScheduleIds.has(b.scheduleId as string));
      }

      res.json(badal);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch badal assignments' });
    }
  });

  app.post('/api/badal', async (req, res) => {
    try {
      const result = await db.insert(schema.badalAssignments).values(req.body).returning();
      const assignment = result[0];

      // Send WhatsApp to Badal Teacher if assigned and approved
      if (assignment.badalTeacherId && assignment.status === 'APPROVED') {
        try {
          const badalTeacher = await db.query.teachers.findFirst({
            where: eq(schema.teachers.id, assignment.badalTeacherId)
          });
          const originalTeacher = await db.query.teachers.findFirst({
            where: eq(schema.teachers.id, assignment.originalTeacherId)
          });
          const schedule = await db.query.schedules.findFirst({
            where: eq(schema.schedules.id, assignment.scheduleId)
          });

          if (badalTeacher?.phone && badalTeacher.phone.trim() !== '') {
            const message = `[JADWAL GURU BADAL]\nAssalamu'alaikum Wr. Wb. Ustadz/ah ${badalTeacher.name}.\n\nAnda ditugaskan sebagai GURU BADAL untuk:\n- Guru: ${originalTeacher?.name}\n- Mapel: ${schedule?.subject}\n- Kelas: ${schedule?.className}\n- Waktu: ${schedule?.startTime}\n- Tanggal: ${assignment.date}\n- Alasan: ${assignment.reason}\n\nMohon kehadirannya tepat waktu. Jazakumullah Khairan.\n- HRIS Baitul Qur'an Al-Ikhwan`;
            await sendWhatsApp(badalTeacher.phone, message);
          }
        } catch (waError) {
          console.error('Failed to send badal WA notification:', waError);
        }
      }

      res.json(assignment);
    } catch (error) {
      console.error('Failed to create badal assignment:', error);
      res.status(500).json({ error: 'Failed to create badal assignment' });
    }
  });

  app.patch('/api/badal/:id', async (req, res) => {
    try {
      const result = await db.update(schema.badalAssignments)
        .set(req.body)
        .where(eq(schema.badalAssignments.id, req.params.id))
        .returning();
      const assignment = result[0];

      // If approved or badal teacher assigned, notify via WhatsApp
      if (assignment && assignment.badalTeacherId && assignment.status === 'APPROVED') {
        try {
          const badalTeacher = await db.query.teachers.findFirst({
            where: eq(schema.teachers.id, assignment.badalTeacherId)
          });
          const originalTeacher = await db.query.teachers.findFirst({
            where: eq(schema.teachers.id, assignment.originalTeacherId)
          });
          const schedule = await db.query.schedules.findFirst({
            where: eq(schema.schedules.id, assignment.scheduleId)
          });

          if (badalTeacher?.phone && badalTeacher.phone.trim() !== '') {
            const message = `[JADWAL GURU BADAL - DISETUJUI KEPALA SEKOLAH]\nAssalamu'alaikum Wr. Wb. Ustadz/ah ${badalTeacher.name}.\n\nPengajuan izin telah disetujui. Anda resmi ditugaskan sebagai GURU BADAL untuk:\n- Guru Utama: ${originalTeacher?.name}\n- Mapel: ${schedule?.subject}\n- Kelas: ${schedule?.className}\n- Waktu: ${schedule?.startTime}\n- Tanggal: ${assignment.date}\n- Alasan: ${assignment.reason}\n\nJazakumullah Khairan.\n- HRIS Baitul Qur'an Al-Ikhwan`;
            await sendWhatsApp(badalTeacher.phone, message);
          }
        } catch (waError) {
          console.error('Failed to send badal WA notification on approval:', waError);
        }
      }

      res.json(assignment);
    } catch (error) {
      console.error('Failed to update badal assignment:', error);
      res.status(500).json({ error: 'Failed to update badal assignment' });
    }
  });

  app.delete('/api/badal/:id', async (req, res) => {
    try {
      await db.delete(schema.badalAssignments).where(eq(schema.badalAssignments.id, req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: 'Failed to delete badal assignment' });
    }
  });

  // Audit Logs
  app.get('/api/audit-logs', requireStaff, requireAdmin, async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string) : 100;
      const logs = await db.query.auditLogs.findMany({
        orderBy: (logs, { desc }) => [desc(logs.timestamp)],
        limit: Math.min(Math.max(limit, 1), 300),
      });
      res.json(logs);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
  });

  app.post('/api/audit-logs', requireStaff, async (req, res) => {
    try {
      const staff = (req as typeof req & { staff: typeof schema.teachers.$inferSelect }).staff;
      const { action, category, details, severity } = req.body ?? {};
      if (typeof action !== 'string' || !action.trim() || action.length > 80 ||
          typeof category !== 'string' || !category.trim() || category.length > 80 ||
          category.trim().toUpperCase() === FAMILY_DOCUMENT_AUDIT_CATEGORY ||
          action.trim().toUpperCase() === 'FAMILY_DOCUMENT_OPEN' ||
          typeof details !== 'string' || details.length > 2000) {
        return res.status(400).json({ error: 'Catatan aktivitas tidak valid.' });
      }
      const logData = {
        id: randomUUID(), userId: staff.id, userName: staff.name, userRole: staff.role,
        action: action.trim(), category: category.trim(), details,
        severity: ['INFO', 'WARNING', 'CRITICAL'].includes(severity) ? severity : 'INFO',
        timestamp: new Date().toISOString(),
      };
      const result = await db.insert(schema.auditLogs).values(logData).returning();
      res.json(result[0]);
    } catch (error) {
      console.error('Audit log insertion failed');
      res.status(500).json({ error: 'Failed to create audit log' });
    }
  });

  // Staff Tasks / Journals
  app.get('/api/staff-tasks', async (req, res) => {
    try {
      const { category, staffId } = req.query;
      const conditions = [];
      if (category) conditions.push(eq(schema.staffTasks.category, category as string));
      if (staffId) conditions.push(eq(schema.staffTasks.staffId, staffId as string));
      
      let whereClause = undefined;
      if (conditions.length === 1) whereClause = conditions[0];
      else if (conditions.length > 1) whereClause = and(...conditions);

      const tasks = await db.query.staffTasks.findMany({
        where: whereClause,
        orderBy: (tasks, { desc }) => [desc(tasks.createdAt)]
      });
      res.json(tasks);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch staff tasks' });
    }
  });

  app.post('/api/staff-tasks', async (req, res) => {
    try {
      const taskId = req.body.id || `ST-${Date.now()}`;
      const result = await db.insert(schema.staffTasks).values({
        id: taskId,
        ...req.body
      }).returning();
      res.json(result[0]);
    } catch (error) {
      console.error('Staff task insertion error:', error);
      res.status(500).json({ error: 'Failed to create staff task' });
    }
  });

  // Staff Expenses
  app.get('/api/staff-expenses', async (req, res) => {
    try {
      const { category, reporterId } = req.query;
      const conditions = [];
      if (category) conditions.push(eq(schema.staffExpenses.category, category as string));
      if (reporterId) conditions.push(eq(schema.staffExpenses.reporterId, reporterId as string));
      
      let whereClause = undefined;
      if (conditions.length === 1) whereClause = conditions[0];
      else if (conditions.length > 1) whereClause = and(...conditions);

      const exp = await db.query.staffExpenses.findMany({
        where: whereClause,
        orderBy: (exp, { desc }) => [desc(exp.createdAt)]
      });
      res.json(exp);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch staff expenses' });
    }
  });

  app.post('/api/staff-expenses', async (req, res) => {
    try {
      const expenseId = req.body.id || `SE-${Date.now()}`;
      const result = await db.insert(schema.staffExpenses).values({
        id: expenseId,
        ...req.body
      }).returning();
      res.json(result[0]);
    } catch (error) {
      console.error('Staff expense insertion error:', error);
      res.status(500).json({ error: 'Failed to create staff expense' });
    }
  });

  app.patch('/api/staff-expenses/:id', async (req, res) => {
    try {
      const result = await db.update(schema.staffExpenses)
        .set(req.body)
        .where(eq(schema.staffExpenses.id, req.params.id))
        .returning();
      res.json(result[0]);
    } catch (error) {
      res.status(500).json({ error: 'Failed to update staff expense' });
    }
  });

  // Seed Initial Data if empty or missing usernames
  /** verifyStudentOwnership — pastikan studentId benar-benar milik wali ini */
  const verifyStudentOwnership = (parentId: unknown, studentId: unknown) => {
    if (typeof parentId !== 'string' || typeof studentId !== 'string') return false;
    return !!sqliteDb.prepare(`SELECT 1 FROM student_parents sp JOIN students s ON s.id = sp.student_id
      WHERE sp.parent_id = ? AND s.id = ? LIMIT 1`).get(parentId, studentId);
  };

  async function requireLinkedStudent(req: any, res: any, next: any) {
    const parent = req.authenticatedParent;
    if (!parent || parent.isNew || !verifyStudentOwnership(parent.id, req.params.studentId)) {
      return res.status(403).json({ error: 'Akses ditolak: bukan santri Anda.' });
    }
    next();
  }

  // Login wali lama dinonaktifkan. Gunakan sesi Better Auth.
  app.post('/api/parents/auth', (_req, res) => res.status(410).json({ error: 'Gunakan halaman login Portal Santri.' }));

  // [PROTECTED] POST /api/students/:studentId/payments/:payId/upload
  app.post('/api/students/:studentId/payments/:payId/upload', requireParentAuth, async (req, res) => {
    try {
      const { payId, studentId } = req.params;
      const parent = (req as any).authenticatedParent;
      const isOwner = verifyStudentOwnership(parent.id, studentId);
      if (!isOwner) return res.status(403).json({ error: 'Akses ditolak: bukan santri Anda.' });
      const { receiptUrl } = req.body ?? {};
      if (receiptUrl !== 'BAYAR_CASH' && !isPortalImage(receiptUrl)) {
        return res.status(400).json({ error: 'Bukti bayar harus berupa gambar JPEG, PNG, atau WebP.' });
      }
      const updated = db.update(schema.payments).set({ status: 'MENUNGGU_VERIFIKASI', receiptUrl })
        .where(and(eq(schema.payments.id, payId), eq(schema.payments.studentId, studentId),
          inArray(schema.payments.status, ['BELUM_LUNAS', 'BELUM_BAYAR'])))
        .returning({ id: schema.payments.id, status: schema.payments.status }).get();
      if (!updated) return res.status(409).json({ error: 'Tagihan tidak ditemukan atau statusnya sudah berubah.' });
      res.json({ success: true, data: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to upload receipt' });
    }
  });

  // [PROTECTED] GET /api/students/:studentId/attendances
  app.get('/api/students/:studentId/attendances', requireParentAuth, requireLinkedStudent, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const { studentId } = req.params;
      const period = req.query.month === undefined ? undefined : journalAttendanceMonth(req.query.month);
      if (period === null || (period && period.start > todayWib())) return res.status(400).json({ error: 'Bulan tidak valid. Gunakan format YYYY-MM.' });
      const rows = db.select({
        id: schema.studentAttendances.id,
        journalId: schema.studentAttendances.journalId,
        status: schema.studentAttendances.status,
        journal: { date: schema.journals.date, scheduleId: schema.journals.scheduleId },
        individualReview: schema.journalAttendanceReviews.journalId,
        sourceDate: schema.attendances.date,
        sourceScheduleId: schema.attendances.scheduleId,
        subject: schema.schedules.subject,
        unit: schema.schedules.unit,
        startTime: schema.schedules.startTime,
      }).from(schema.studentAttendances)
        .innerJoin(schema.journals, eq(schema.journals.id, schema.studentAttendances.journalId))
        .leftJoin(schema.journalAttendanceReviews, eq(schema.journalAttendanceReviews.journalId, schema.journals.id))
        .leftJoin(schema.attendances, eq(schema.attendances.id, schema.journals.attendanceId))
        .leftJoin(schema.schedules, eq(schema.schedules.id, schema.journals.scheduleId))
        .where(and(eq(schema.studentAttendances.studentId, studentId),
          period ? gte(schema.journals.date, period.start) : undefined,
          period ? lt(schema.journals.date, period.end) : undefined))
        .orderBy(desc(schema.journals.date), desc(schema.schedules.startTime), asc(schema.studentAttendances.id)).all();
      const projected = projectPortalAttendance(rows, todayWib());
      res.json(req.query.format === 'reviewed' && period
        ? { month: period.start.slice(0, 7), rows: projected }
        : projected);
    } catch (err) {
      res.status(500).json({ error: 'Kehadiran santri gagal dimuat.' });
    }
  });

  const miniReports = miniReportStore(sqliteDb);
  // Rapor Mini: only scores from the guardian's linked student are returned.
  app.get('/api/students/:studentId/academics', requireParentAuth, requireLinkedStudent, (req, res) => {
    try {
      res.json(miniReports.guardianGrades(req.params.studentId));
    } catch {
      res.status(500).json({ error: 'Rapor Mini tidak dapat dimuat.' });
    }
  });

  // Portal Wali: only deliberately published notes for a linked student.
  app.get('/api/students/:studentId/notes', requireParentAuth, requireLinkedStudent, (req, res) => {
    try {
      res.json(listGuardianContactBook(sqliteDb, req.params.studentId, req.query.type, req.query.page));
    } catch {
      res.status(500).json({ error: 'Buku Penghubung belum dapat dimuat.' });
    }
  });

  // WhatsApp Integration
  async function sendWhatsApp(target: string, message: string) {
    const apiKey = process.env.WA_GATEWAY_API_KEY;
    const url = process.env.WA_GATEWAY_URL || 'https://api.fonnte.com/send';

    if (!apiKey) {
      console.warn('WA_GATEWAY_API_KEY is not set. Skipping notification.');
      return { success: false, message: 'API Key missing' };
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          target,
          message,
          delay: '2',
          countryCode: '62'
        })
      });

      const result = await response.json();
      return { success: true, result };
    } catch (error) {
      console.error('WhatsApp send error:', error);
      return { success: false, error };
    }
  }

  app.post('/api/whatsapp/send', async (req, res) => {
    const { target, message } = req.body;
    if (!target || !message) {
      return res.status(400).json({ error: 'Target and message are required' });
    }
    const result = await sendWhatsApp(target, message);
    res.json(result);
  });

  // Automatic Reminder: Attendance (Check for missing clock-ins for today's current session)
  app.post('/api/whatsapp/reminders/attendance', requireStaff, requireAdmin, async (_req, res) => {
    try {
      const { date: today, weekday: currentDayIndo } = getWibClock();

      // Get all schedules for today
      const todaySchedules = await db.query.schedules.findMany({
        where: eq(schema.schedules.dayOfWeek, currentDayIndo as any)
      });

      // Get academic mode settings
      const academic = await db.query.academicSettings.findFirst({
        where: eq(schema.academicSettings.id, 'default_academic')
      });
      const getActiveUnitMode = (unit: string) => {
        if (!academic) return 'REGULER';
        if (unit === 'SMP') return academic.smpMode || 'REGULER';
        if (unit === 'MA') return academic.maMode || 'REGULER';
        if (unit === 'PESANTREN') return academic.pesantrenMode || 'REGULER';
        return 'REGULER';
      };

      const notificationsSent = [];

      for (const schedule of todaySchedules) {
        if (!isAcademicSchedule(schedule) || !isScheduleEffective(schedule, today)) continue;
        // Only remind for schedules active in current academic mode
        const activeMode = getActiveUnitMode(schedule.unit);
        const schedType = (schedule as any).scheduleType || 'REGULER';
        if (schedType !== activeMode) continue;
        // Check if attendance already exists for this schedule today
        const existingAttendance = await db.query.attendances.findFirst({
          where: and(
            eq(schema.attendances.scheduleId, schedule.id),
            eq(schema.attendances.date, today)
          )
        });

        // If no attendance OR status is BELUM_HADIR
        if (!existingAttendance || existingAttendance.status === 'BELUM_HADIR') {
          const teacher = await db.query.teachers.findFirst({
            where: eq(schema.teachers.id, schedule.teacherId)
          });

          if (teacher?.phone && teacher.phone.trim() !== '') {
            const message = `[PENGINGAT ABSENSI]\nAssalamu'alaikum Wr. Wb. Ustadz/ah ${teacher.name}.\nMohon segera melakukan Absensi Masuk untuk jadwal ${schedule.subject} di kelas ${schedule.className} (${schedule.startTime}).\n\nJazakumullah Khairan.\n- HRIS Baitul Qur'an Al-Ikhwan`;
            await sendWhatsApp(teacher.phone, message);
            notificationsSent.push({ teacher: teacher.name, type: 'attendance' });
          }
        }
      }

      res.json({ success: true, sent: notificationsSent });
    } catch (error) {
      console.error('Attendance reminder error:', error);
      res.status(500).json({ error: 'Failed to send attendance reminders' });
    }
  });

  // Automatic Reminder: Journal (Check for missing journals for today)
  app.post('/api/whatsapp/reminders/journal', async (req, res) => {
    try {
      const today = new Date().toISOString().split('T')[0];
      
      // Get all attendances today that are HADIR but NO JOURNAL
      const attendances = await db.query.attendances.findMany({
        where: and(
          eq(schema.attendances.date, today),
          eq(schema.attendances.status, 'HADIR_JURNAL_KOSONG')
        )
      });

      const notificationsSent = [];

      for (const att of attendances) {
        const teacher = await db.query.teachers.findFirst({
          where: eq(schema.teachers.id, att.actualTeacherId || att.teacherId)
        });

        const schedule = await db.query.schedules.findFirst({
          where: eq(schema.schedules.id, att.scheduleId)
        });

        if (teacher?.phone && teacher.phone.trim() !== '') {
          const message = `[PENGINGAT JURNAL]\nAssalamu'alaikum Wr. Wb. Ustadz/ah ${teacher.name}.\nAnda telah melakukan absensi untuk ${schedule?.subject || 'KBM'}, namun Jurnal Mengajar belum diisi.\nMohon segera mengisi jurnal agar honor pengajaran dapat dihitung penuh.\n\nJazakumullah Khairan.\n- HRIS Baitul Qur'an Al-Ikhwan`;
          await sendWhatsApp(teacher.phone, message);
          notificationsSent.push({ teacher: teacher.name, type: 'journal' });
        }
      }

      res.json({ success: true, sent: notificationsSent });
    } catch (error) {
      console.error('Journal reminder error:', error);
      res.status(500).json({ error: 'Failed to send journal reminders' });
    }
  });

  // Learning Need Requests
  app.get('/api/learning-needs', async (req, res) => {
    try {
      const { teacherId } = req.query;
      let whereClause = undefined;
      if (teacherId && teacherId !== 'undefined' && teacherId !== '' && teacherId !== 'ALL') {
        whereClause = eq(schema.learningNeedRequests.teacherId, teacherId as string);
      }
      const requests = await db.query.learningNeedRequests.findMany({
        where: whereClause,
        orderBy: (reqs, { desc }) => [desc(reqs.createdAt)],
      });
      const serialized = requests.map(r => ({
        ...r,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : (r.createdAt || new Date().toISOString()),
        updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : (r.updatedAt || new Date().toISOString())
      }));
      res.json(serialized);
    } catch (error) {
      console.error('Failed to fetch learning needs:', error);
      res.status(500).json({ error: 'Failed to fetch learning needs' });
    }
  });

  app.post('/api/learning-needs', async (req, res) => {
    try {
      const { id, teacherId, title, description, category, status, adminComment, createdAt, updatedAt } = req.body;
      const newId = id || `REQ-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const result = await db.insert(schema.learningNeedRequests).values({
        id: newId,
        teacherId,
        title,
        description,
        category: category || 'Buku',
        status: status || 'PENDING',
        adminComment: adminComment || null,
        createdAt: createdAt ? new Date(createdAt) : new Date(),
        updatedAt: updatedAt ? new Date(updatedAt) : new Date(),
      }).returning();

      const created = result[0];
      const serialized = {
        ...created,
        createdAt: created.createdAt instanceof Date ? created.createdAt.toISOString() : (created.createdAt || new Date().toISOString()),
        updatedAt: created.updatedAt instanceof Date ? created.updatedAt.toISOString() : (created.updatedAt || new Date().toISOString())
      };
      res.json(serialized);
    } catch (error) {
      console.error('Failed to create learning need request:', error);
      res.status(500).json({ error: 'Failed to create learning need request' });
    }
  });

  app.patch('/api/learning-needs/:id', async (req, res) => {
    try {
      const { status, adminComment } = req.body;
      const updateData: any = { updatedAt: new Date() };
      if (status !== undefined) updateData.status = status;
      if (adminComment !== undefined) updateData.adminComment = adminComment;

      const result = await db.update(schema.learningNeedRequests)
        .set(updateData)
        .where(eq(schema.learningNeedRequests.id, req.params.id))
        .returning();

      if (result.length === 0) {
        return res.status(404).json({ error: 'Request not found' });
      }

      const updated = result[0];
      const serialized = {
        ...updated,
        createdAt: updated.createdAt instanceof Date ? updated.createdAt.toISOString() : (updated.createdAt || new Date().toISOString()),
        updatedAt: updated.updatedAt instanceof Date ? updated.updatedAt.toISOString() : (updated.updatedAt || new Date().toISOString())
      };
      res.json(serialized);
    } catch (error) {
      console.error('Failed to update learning need request:', error);
      res.status(500).json({ error: 'Failed to update learning need request' });
    }
  });

  app.delete('/api/learning-needs/:id', async (req, res) => {
    try {
      await db.delete(schema.learningNeedRequests).where(eq(schema.learningNeedRequests.id, req.params.id));
      res.json({ success: true });
    } catch (error) {
      console.error('Failed to delete learning need request:', error);
      res.status(500).json({ error: 'Failed to delete learning need request' });
    }
  });

  // ==========================================
  // Geofence & GPS Attendance Settings API
  // ==========================================
  app.get('/api/settings/geofence', async (req, res) => {
    try {
      let settings: any = await db.query.geofenceSettings.findFirst({
        where: eq(schema.geofenceSettings.id, 'default_geofence')
      });

      if (!settings) {
        // Fallback search any record
        const allSettings = await db.query.geofenceSettings.findMany();
        if (allSettings.length > 0) {
          settings = allSettings[0];
        } else {
          // Create default
          const created = await db.insert(schema.geofenceSettings).values({
            id: 'default_geofence',
            name: "Baitul Qur'an Al-Ikhwan",
            latitude: -6.1286195,
            longitude: 106.9648116,
            radiusMeters: 200,
            strictMode: true as any,
            enableMockBypass: false as any,
            addressNotes: "Jl. Marunda I, Kaliabang, Rorotan / Tarumajaya",
            updatedAt: new Date(),
            updatedBy: "Administrator"
          }).onConflictDoNothing().returning();
          settings = created[0] ?? await db.query.geofenceSettings.findFirst({
            where: eq(schema.geofenceSettings.id, 'default_geofence'),
          });
        }
      }

      res.json({
        ...settings,
        updatedAt: settings.updatedAt instanceof Date ? settings.updatedAt.toISOString() : (settings.updatedAt || new Date().toISOString())
      });
    } catch (error) {
      console.error('Failed to fetch geofence settings:', error);
      res.status(500).json({ error: 'Failed to fetch geofence settings' });
    }
  });

  app.post('/api/settings/geofence', requireStaff, requireAdmin, async (req, res) => {
    try {
      const {
        id = 'default_geofence',
        name = "Baitul Qur'an Al-Ikhwan",
        latitude,
        longitude,
        radiusMeters = 150,
        strictMode = true,
        enableMockBypass = false,
        addressNotes = '',
        updatedBy = 'Administrator'
      } = req.body;

      const numLat = typeof latitude === 'string' ? parseFloat(latitude) : Number(latitude);
      const numLng = typeof longitude === 'string' ? parseFloat(longitude) : Number(longitude);
      const numRadius = typeof radiusMeters === 'string' ? parseInt(radiusMeters, 10) : Number(radiusMeters);

      if (!Number.isFinite(numLat) || !Number.isFinite(numLng) || !Number.isFinite(numRadius) || Math.abs(numLat) > 90 || Math.abs(numLng) > 180 || numRadius <= 0) {
        return res.status(400).json({ error: 'Koordinat atau radius tidak valid' });
      }

      const existing = await db.query.geofenceSettings.findFirst({
        where: eq(schema.geofenceSettings.id, id)
      });

      let result;
      if (existing) {
        result = await db.update(schema.geofenceSettings)
          .set({
            name,
            latitude: numLat,
            longitude: numLng,
            radiusMeters: numRadius,
            strictMode: Boolean(strictMode) as any,
            enableMockBypass: Boolean(enableMockBypass) as any,
            addressNotes,
            updatedAt: new Date(),
            updatedBy,
          })
          .where(eq(schema.geofenceSettings.id, id))
          .returning();
      } else {
        result = await db.insert(schema.geofenceSettings).values({
          id,
          name,
          latitude: numLat,
          longitude: numLng,
          radiusMeters: numRadius,
          strictMode: Boolean(strictMode) as any,
          enableMockBypass: Boolean(enableMockBypass) as any,
          addressNotes,
          updatedAt: new Date(),
          updatedBy,
        }).returning();
      }

      const saved = result[0];
      const serialized = {
        ...saved,
        updatedAt: saved.updatedAt instanceof Date ? saved.updatedAt.toISOString() : (saved.updatedAt || new Date().toISOString())
      };

      // Add audit log
      try {
        await db.insert(schema.auditLogs).values({
          id: `LOG-${Date.now()}`,
          userId: 'T-00',
          userName: updatedBy || 'Administrator',
          userRole: 'ADMIN',
          action: 'UPDATE_GEOFENCE',
          category: 'SYSTEM',
          details: `Pembaruan Geofence Presensi: Titik ${numLat.toFixed(6)}, ${numLng.toFixed(6)} (Radius ${numRadius}m, Strict: ${strictMode ? 'Aktif' : 'Non-aktif'})`,
          severity: 'INFO',
          timestamp: new Date().toISOString(),
        });
      } catch (logErr) {
        console.error('Failed to log geofence update:', logErr);
      }

      res.json(serialized);
    } catch (error) {
      console.error('Failed to save geofence settings:', error);
      res.status(500).json({ error: 'Failed to save geofence settings', details: String(error) });
    }
  });

  // ==========================================
  // Academic Settings API (Unit Exam/Reguler Transition)
  // ==========================================
  app.get('/api/settings/academic', requireStaff, async (req, res) => {
    try {
      let settings: any = await db.query.academicSettings.findFirst({
        where: eq(schema.academicSettings.id, 'default_academic')
      });

      if (!settings) {
        const allSettings = await db.query.academicSettings.findMany();
        if (allSettings.length > 0) {
          settings = allSettings[0];
        } else {
          const created = await db.insert(schema.academicSettings).values({
            id: 'default_academic',
            smpMode: 'REGULER',
            maMode: 'REGULER',
            pesantrenMode: 'REGULER',
            updatedAt: new Date(),
            updatedBy: "Administrator"
          }).returning();
          settings = created[0];
        }
      }

      res.json({
        ...settings,
        updatedAt: settings.updatedAt instanceof Date ? settings.updatedAt.toISOString() : (settings.updatedAt || new Date().toISOString())
      });
    } catch (error) {
      console.error('Failed to fetch academic settings:', error);
      res.status(500).json({ error: 'Failed to fetch academic settings' });
    }
  });

  app.post('/api/settings/academic', requireStaff, requireAdmin, async (req, res) => {
    try {
      const {
        id = 'default_academic',
        smpMode = 'REGULER',
        maMode = 'REGULER',
        pesantrenMode = 'REGULER',
        updatedBy = 'Administrator'
      } = req.body;

      const existing = await db.query.academicSettings.findFirst({
        where: eq(schema.academicSettings.id, id)
      });

      let result;
      if (existing) {
        result = await db.update(schema.academicSettings)
          .set({
            smpMode,
            maMode,
            pesantrenMode,
            updatedAt: new Date(),
            updatedBy,
          })
          .where(eq(schema.academicSettings.id, id))
          .returning();
      } else {
        result = await db.insert(schema.academicSettings).values({
          id,
          smpMode,
          maMode,
          pesantrenMode,
          updatedAt: new Date(),
          updatedBy,
        }).returning();
      }

      const saved = result[0];
      const serialized = {
        ...saved,
        updatedAt: saved.updatedAt instanceof Date ? saved.updatedAt.toISOString() : (saved.updatedAt || new Date().toISOString())
      };

      // Add audit log
      try {
        await db.insert(schema.auditLogs).values({
          id: `LOG-${Date.now()}`,
          userId: 'T-00',
          userName: updatedBy || 'Administrator',
          userRole: 'ADMIN',
          action: 'UPDATE_ACADEMIC_MODE',
          category: 'SYSTEM',
          details: `Pembaruan Mode Akademik: Pesantren=${pesantrenMode}, SMP=${smpMode}, MA=${maMode}`,
          severity: 'INFO',
          timestamp: new Date().toISOString(),
        });
      } catch (logErr) {
        console.error('Failed to log academic settings update:', logErr);
      }

      res.json(serialized);
    } catch (error) {
      console.error('Failed to save academic settings:', error);
      res.status(500).json({ error: 'Failed to save academic settings', details: String(error) });
    }
  });

  // ==========================================
  // EXAM ARCHITECTURE APIs (UTS / UAS / TO)
  // ==========================================

  // --- EXAM EVENTS ---
  app.get('/api/exam-events', requireStaff, async (req, res) => {
    try {
      const { unit, status } = req.query;
      let events = await db.query.examEvents.findMany({
        orderBy: (ev, { desc }) => [desc(ev.createdAt)]
      });
      if (unit && unit !== 'ALL') {
        events = events.filter(e => e.unit === unit);
      }
      if (status && status !== 'ALL') {
        events = events.filter(e => e.status === status);
      }
      res.json(events);
    } catch (error) {
      console.error('Failed to fetch exam events:', error);
      res.status(500).json({ error: 'Failed to fetch exam events' });
    }
  });

  app.post('/api/exam-events', requireStaff, requireAdmin, async (req, res) => {
    try {
      const { title, type, unit, startDate, endDate, defaultSessionRate, status } = req.body ?? {};
      if (typeof title !== 'string' || !title.trim() || !isAcademicUnit(unit) || !validScheduleDate(startDate)
        || !validScheduleDate(endDate) || endDate < startDate || !['UTS','UAS','TO'].includes(type)) {
        return res.status(400).json({ error: 'Nama, tipe, unit, atau periode kegiatan ujian tidak valid.' });
      }
      if (defaultSessionRate != null && defaultSessionRate !== '' && (!/^\d+$/.test(String(defaultSessionRate)) || !Number.isSafeInteger(Number(defaultSessionRate)))) {
        return res.status(400).json({ error: 'Honor khusus harus angka rupiah bulat.' });
      }
      const [event] = await db.insert(schema.examEvents).values({
        id: `EVT-${randomUUID()}`, title: title.trim(), type, unit, startDate, endDate,
        defaultSessionRate: defaultSessionRate ? Number(defaultSessionRate) : null, status: status || 'ACTIVE', createdAt: new Date(),
      }).returning();
      return res.json(event);
    } catch {
      return res.status(500).json({ error: 'Gagal membuat kegiatan ujian.' });
    }
  });

  function respondExamError(res: any, error: unknown, fallback: string) {
    const known = examStoreError(error);
    return res.status(known?.[0] ?? 500).json({ error: known?.[1] ?? fallback });
  }

  app.patch('/api/exam-events/:id', requireStaff, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const existing = await db.query.examEvents.findFirst({ where: eq(schema.examEvents.id, id) });
      if (!existing) return res.status(404).json({ error: 'Kegiatan ujian tidak ditemukan.' });
      const { title, type, unit, startDate, endDate, status, defaultSessionRate } = { ...existing, ...req.body };
      if (typeof title !== 'string' || !title.trim() || !isAcademicUnit(unit) || !validScheduleDate(startDate)
        || !validScheduleDate(endDate) || endDate < startDate || !['UTS','UAS','TO'].includes(type)) {
        return res.status(400).json({ error: 'Nama, tipe, unit, atau periode kegiatan ujian tidak valid.' });
      }
      if (defaultSessionRate != null && defaultSessionRate !== '' && (!/^\d+$/.test(String(defaultSessionRate)) || !Number.isSafeInteger(Number(defaultSessionRate)))) {
        return res.status(400).json({ error: 'Honor khusus harus angka rupiah bulat.' });
      }
      const [event] = await db.update(schema.examEvents).set({
        title: title.trim(), type, unit, startDate, endDate, status,
        defaultSessionRate: defaultSessionRate ? Number(defaultSessionRate) : null,
      }).where(eq(schema.examEvents.id, id)).returning();
      return res.json(event);
    } catch (error) {
      return respondExamError(res, error, 'Gagal memperbarui kegiatan ujian.');
    }
  });

  app.delete('/api/exam-events/:id', requireStaff, requireAdmin, (req, res) => {
    try {
      deleteUnrecordedExam(req.params.id, 'event');
      return res.json({ success: true });
    } catch (error) {
      return respondExamError(res, error, 'Gagal menghapus kegiatan ujian.');
    }
  });

  // --- EXAM SESSIONS ---
  app.get('/api/exam-sessions', requireStaff, async (req, res) => {
    try {
      const { eventId, date, unit, teacherId, month } = req.query;
      const bounds = month === undefined ? null : (typeof month === 'string' ? selectedMonthBounds(month) : null);
      if (month !== undefined && !bounds) return res.status(400).json({ error: 'Bulan harus dalam format YYYY-MM.' });
      let sessions = await db.query.examSessions.findMany();
      if (bounds) sessions = sessions.filter(s => s.date >= bounds[0] && s.date < bounds[1]);

      if (eventId && eventId !== 'ALL') {
        sessions = sessions.filter(s => s.eventId === eventId);
      }
      if (date && date !== 'ALL') {
        sessions = sessions.filter(s => s.date === date);
      }

      const [allProctors, allTeachers, allAttendances, allReports, allEvents] = await Promise.all([
        db.query.examProctors.findMany(),
        db.query.teachers.findMany(),
        db.query.attendances.findMany({
          where: eq(schema.attendances.attendanceType, 'PENGAWAS_UJIAN')
        }),
        db.query.examReports.findMany(),
        db.query.examEvents.findMany()
      ]);

      const eventsMap = new Map(allEvents.map(e => [e.id, e]));
      const teachersMap = new Map(allTeachers.map(t => [t.id, { id: t.id, name: t.name, unit: t.unit, position: t.position }]));

      if (unit && unit !== 'ALL') {
        sessions = sessions.filter(s => {
          const ev = eventsMap.get(s.eventId);
          return ev && ev.unit === unit;
        });
      }

      const results = sessions.map(sess => {
        const sessProctors = allProctors.filter(p => p.sessionId === sess.id);
        const enrichedProctors = sessProctors.map(p => {
          const teacher = teachersMap.get(p.teacherId);
          const replacementTeacher = p.replacementTeacherId ? teachersMap.get(p.replacementTeacherId) : undefined;
          
          const effectiveTeacherId = p.replacementTeacherId || p.teacherId;
          const att = allAttendances.find(a => 
            a.examProctorId === p.id || 
            (a.examSessionId === sess.id && a.actualTeacherId === effectiveTeacherId)
          );

          let rep = undefined;
          if (att) {
            rep = allReports.find(r => r.attendanceId === att.id);
          } else {
            rep = allReports.find(r => r.sessionId === sess.id && r.proctorId === p.id);
          }

          return {
            ...p,
            teacher,
            replacementTeacher,
            attendance: att ? {
              ...att,
              status: rep ? 'SELESAI' : att.status,
              examReport: rep
            } : null,
            report: rep
          };
        });

        return {
          ...sess,
          event: eventsMap.get(sess.eventId),
          proctors: enrichedProctors
        };
      });

      if (teacherId && teacherId !== 'ALL') {
        const filtered = results.filter(s => 
          s.proctors.some((p: any) => p.teacherId === teacherId || p.replacementTeacherId === teacherId)
        );
        return res.json(filtered);
      }

      res.json(results);
    } catch (error) {
      console.error('Failed to fetch exam sessions:', error);
      res.status(500).json({ error: 'Failed to fetch exam sessions' });
    }
  });

  app.post('/api/exam-sessions', requireStaff, requireAdmin, (req, res) => {
    try {
      return res.json(saveExamSessions(req.body?.eventId, [req.body])[0]);
    } catch (error) {
      return respondExamError(res, error, 'Gagal menambahkan sesi ujian.');
    }
  });

  app.post('/api/exam-sessions/bulk', requireStaff, requireAdmin, (req, res) => {
    try {
      const { eventId, sessions, newEvent } = req.body ?? {};
      if (!Array.isArray(sessions)) return res.status(400).json({ error: 'Daftar sesi tidak valid.' });
      const rows = saveExamSessions(eventId, sessions, newEvent);
      return res.json({ success: true, sessionsCount: rows.length, proctorsCount: rows.reduce((n, row) => n + row.proctors.length, 0) });
    } catch (error) {
      return respondExamError(res, error, 'Impor ujian gagal. Tidak ada sesi dari berkas ini yang disimpan.');
    }
  });

  app.delete('/api/exam-sessions/:id', requireStaff, requireAdmin, (req, res) => {
    try {
      deleteUnrecordedExam(req.params.id, 'session');
      return res.json({ success: true });
    } catch (error) {
      return respondExamError(res, error, 'Gagal menghapus sesi ujian.');
    }
  });

  // Quick Badal Assignment for Exam Proctor
  app.post('/api/exam-proctors/assign-badal', requireStaff, async (req: any, res) => {
    try {
      const { proctorId, replacementTeacherId, reason } = req.body;
      if (!proctorId || !replacementTeacherId) {
        return res.status(400).json({ error: 'Missing proctorId or replacementTeacherId' });
      }

      const proctor = await db.query.examProctors.findFirst({
        where: eq(schema.examProctors.id, proctorId)
      });
      if (!proctor) {
        return res.status(404).json({ error: 'Proctor assignment not found' });
      }

      const examination = sqliteDb.prepare(`SELECT e.unit FROM exam_sessions s JOIN exam_events e ON e.id=s.event_id WHERE s.id=?`).get(proctor.sessionId) as { unit: string } | undefined;
      if (req.staff.role !== 'ADMIN' && req.staff.role !== `KEPALA_${examination?.unit}`) {
        return res.status(403).json({ error: 'Akses khusus admin atau kepala unit ujian.' });
      }
      const updated = await db.update(schema.examProctors)
        .set({
          status: 'REPLACED',
          replacementTeacherId,
          badalReason: reason || 'Badal Pengawas Ujian'
        })
        .where(eq(schema.examProctors.id, proctorId))
        .returning();

      try {
        await db.insert(schema.auditLogs).values({
          id: `LOG-${Date.now()}`,
          userId: req.staff.id,
          userName: req.staff.name,
          userRole: req.staff.role,
          action: 'ASSIGN_EXAM_BADAL',
          category: 'ATTENDANCE',
          details: `Penunjukan Badal Pengawas: Proctor ${proctorId} digantikan oleh ${replacementTeacherId} alasan: ${reason || '-'}`,
          severity: 'INFO',
          timestamp: new Date().toISOString()
        });
      } catch (logErr) {}

      res.json(updated[0]);
    } catch (error) {
      console.error('Failed to assign exam badal:', error);
      return respondExamError(res, error, 'Gagal menetapkan pengawas pengganti.');
    }
  });

  // Clock In for Exam Proctor (GPS + 5 Min Punctuality Tolerance)
  app.post('/api/exam-attendances/clock-in', requireStaff, (req: any, res) => {
    try {
      const { sessionId, proctorId, location } = req.body ?? {};
      const teacherId = req.staff.id;
      if (typeof sessionId !== 'string') return res.status(400).json({ error: 'Pilih sesi ujian.' });
      const outcome = db.transaction(tx => {
        const session = tx.query.examSessions.findFirst({ where: eq(schema.examSessions.id, sessionId) }).sync();
        if (!session) return { status: 404, error: 'Sesi ujian tidak ditemukan.' };
        const proctors = tx.query.examProctors.findMany({ where: eq(schema.examProctors.sessionId, sessionId) }).sync();
        const proctor = proctors.find(p => (!proctorId || p.id === proctorId) && (p.replacementTeacherId || p.teacherId) === teacherId);
        if (!proctor) return { status: 403, error: 'Anda bukan pengawas pada sesi ini.' };
        const existing = tx.query.attendances.findFirst({ where: and(
          eq(schema.attendances.examSessionId, sessionId), eq(schema.attendances.actualTeacherId, teacherId),
        ) }).sync();
        if (existing?.clockInTime) return { row: existing };
        const clock = getWibClock();
        const now = clockMinutes(clock.time)!, start = clockMinutes(session.startTime), end = clockMinutes(session.endTime);
        if (clock.date !== session.date || start === null || end === null || now < start - 15 || now >= end) {
          return { status: 409, error: 'Presensi dibuka 15 menit sebelum mulai hingga sesi selesai (WIB).' };
        }
        const { latitude, longitude, accuracy } = location ?? {};
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
          return { status: 422, error: 'Ambil ulang lokasi GPS sebelum presensi.' };
        }
        const settings = tx.query.geofenceSettings.findFirst({ where: eq(schema.geofenceSettings.id, 'default_geofence') }).sync()
          ?? tx.query.geofenceSettings.findFirst().sync();
        if (!settings) return { status: 503, error: 'Pengaturan GPS belum tersedia.' };
        const tolerance = Number.isFinite(accuracy) ? Math.max(0, Math.min(60, Number(accuracy))) : 0;
        if (settings.strictMode && calculateHaversineDistance(latitude, longitude, Number(settings.latitude), Number(settings.longitude)) - tolerance > Number(settings.radiusMeters)) {
          return { status: 422, error: 'Lokasi di luar radius presensi.' };
        }
        const teacher = tx.query.teachers.findFirst({ where: eq(schema.teachers.id, teacherId) }).sync();
        if (!teacher) return { status: 404, error: 'Data pengawas tidak ditemukan.' };
        const penalty = calculateLatePenalty(clock.time, session.startTime, teacher.dailyTransport,
          Math.max(1, Math.round(session.durationMinutes / 45)), teacher.hourlyRate);
        const values = {
          clockInTime: clock.time, lateMinutes: penalty.lateMinutes, lateCategory: penalty.category, latePenalty: penalty.penalty,
          status: 'HADIR_JURNAL_KOSONG', recordedByTeacherId: teacherId,
        };
        if (existing) return { row: tx.update(schema.attendances).set(values).where(eq(schema.attendances.id, existing.id)).returning().get() };
        // Existing SQLite files have a NOT NULL attendance.schedule_id. Use a non-academic FK anchor
        // so this deployment does not rebuild and risk an existing attendance table.
        const anchor = `SCHED-EXAM-${proctor.teacherId}`;
        tx.insert(schema.schedules).values({
          id: anchor, teacherId: proctor.teacherId, unit: 'UMUM', subject: 'Pengawasan ujian',
          className: 'Pengawas ujian', room: '-', dayOfWeek: clock.weekday, startTime: session.startTime, endTime: session.endTime, hours: 0,
        }).onConflictDoNothing().run();
        return { row: tx.insert(schema.attendances).values({
          ...values, id: `ATT-EXAM-${randomUUID()}`, scheduleId: anchor, teacherId: proctor.teacherId, actualTeacherId: teacherId,
          isBadal: proctor.teacherId !== teacherId, date: session.date, attendanceType: 'PENGAWAS_UJIAN',
          examSessionId: sessionId, examProctorId: proctor.id,
        }).returning().get() };
      }, { behavior: 'immediate' });
      if ('error' in outcome) return res.status(outcome.status!).json({ error: outcome.error });
      return res.json(outcome.row);
    } catch {
      return res.status(500).json({ error: 'Gagal menyimpan presensi pengawas.' });
    }
  });

  // Submit Exam Report (Berita Acara Pengawasan / BAP).
  app.post('/api/exam-reports', requireStaff, (req: any, res) => {
    try {
      const { sessionId, attendanceId, totalSantri, presentCount, absentCount, sickCount, permitCount,
        violationNotes, handoverConfirmed } = req.body ?? {};
      const counts = [totalSantri, presentCount, absentCount, sickCount, permitCount].map(x => Number(x ?? 0));
      if (typeof sessionId !== 'string' || typeof attendanceId !== 'string' || counts.some(n => !Number.isSafeInteger(n) || n < 0)
        || counts[0] !== counts.slice(1).reduce((total, n) => total + n, 0)) {
        return res.status(400).json({ error: 'Data sesi atau rincian jumlah peserta ujian tidak valid.' });
      }
      const outcome = db.transaction(tx => {
        const att = tx.query.attendances.findFirst({ where: eq(schema.attendances.id, attendanceId) }).sync();
        if (!att || att.examSessionId !== sessionId || att.actualTeacherId !== req.staff.id || !att.clockInTime) {
          return { error: 'Laporan hanya dapat diisi untuk presensi pengawasan Anda sendiri.' };
        }
        const existing = tx.query.examReports.findFirst({ where: eq(schema.examReports.attendanceId, attendanceId) }).sync();
        if (existing) return { row: existing };
        const row = tx.insert(schema.examReports).values({
          id: `REP-EXAM-${randomUUID()}`, attendanceId, sessionId, proctorId: att.examProctorId,
          totalSantri: counts[0], presentCount: counts[1], absentCount: counts[2], sickCount: counts[3], permitCount: counts[4],
          violationNotes: typeof violationNotes === 'string' ? violationNotes.slice(0, 4000) : null,
          handoverConfirmed: handoverConfirmed !== false, submittedAt: new Date(),
        }).returning().get();
        tx.update(schema.attendances).set({ status: 'SELESAI' }).where(eq(schema.attendances.id, attendanceId)).run();
        return { row };
      }, { behavior: 'immediate' });
      if ('error' in outcome) return res.status(403).json({ error: outcome.error });
      return res.json(outcome.row);
    } catch {
      return res.status(500).json({ error: 'Gagal menyimpan berita acara ujian.' });
    }
  });

  // ==========================================
  // Database Explorer API (SQLite + Drizzle ORM Inspector)  // ==========================================
  // PORTAL SANTRI (SIS) APIs
  // ==========================================

  // --- STUDENTS ---
  app.get('/api/students', requireStaff, async (req, res) => {
    try {
      const includePrivate = (req as any).staff.role === 'ADMIN' && req.query.scope !== 'guardian-link';
      const orderBy = (students: typeof schema.students, operators: { asc: typeof asc }) => [operators.asc(students.name)];
      if (includePrivate) return res.json(await db.query.students.findMany({ orderBy }));
      const rows = await db.query.students.findMany({
        columns: { id: true, nis: true, name: true, gender: true, className: true, classPesantren: true, status: true, halqah: true, tingkatan: true },
        orderBy,
      });
      res.json(rows);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to fetch students' });
    }
  });

  app.post('/api/students', requireStaff, requireAdmin, async (req, res) => {
    try {
      const { nis, nik, kkNumber, name, gender, className, classPesantren, status, halqah, tingkatan } = req.body;
      const id = randomUUID();
      const newStudent = await db.insert(schema.students).values({
        id, nis, nik, kkNumber, name, gender, className, classPesantren: classPesantren || className, status: status || 'AKTIF', halqah, tingkatan
      }).returning();
      res.json(newStudent[0]);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to create student' });
    }
  });

  // --- PARENTS ---
  const staffFamilyOrigins = new Set(['https://hris.baitulquranalikhwan.cloud']);
  for (const value of [process.env.BETTER_AUTH_URL, process.env.APP_URL]) {
    if (!value) continue;
    try { staffFamilyOrigins.add(new URL(value.trim()).origin); } catch { /* Invalid config adds no trust. */ }
  }
  if (process.env.NODE_ENV !== 'production') {
    staffFamilyOrigins.add('http://localhost:3000');
    staffFamilyOrigins.add('http://127.0.0.1:3000');
    staffFamilyOrigins.add('http://localhost:5173');
    staffFamilyOrigins.add('http://127.0.0.1:5173');
  }
  const fromHrisForFamily: express.RequestHandler = (req, res, next) => {
    const origin = req.get('origin');
    const safeRead = req.method === 'GET' || req.method === 'HEAD';
    if ((origin || !safeRead) && (!origin || !staffFamilyOrigins.has(origin))) {
      return res.status(403).json({ error: 'Gunakan panel HRIS untuk mengelola data wali.' });
    }
    next();
  };
  app.get('/api/parents', fromHrisForFamily, requireStaff, requireAdmin, async (req, res) => {
    try {
      const allParents = await db.select({
        id: schema.parents.id, userId: schema.parents.userId, portalLinkNis: schema.parents.portalLinkNis,
        accountEmail: schema.user.email, accountName: schema.user.name,
      }).from(schema.parents).leftJoin(schema.user, eq(schema.parents.userId, schema.user.id));
      res.json(allParents);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch parents' });
    }
  });

  // --- CURRICULUMS & ASSIGNMENTS (ACADEMICS) ---
  app.get('/api/schedules/:id/curriculums', requireStaff, async (req, res) => {
    try {
      const scheduleId = req.params.id;
      const curr = await db.query.curriculums.findMany({
        where: eq(schema.curriculums.scheduleId, scheduleId),
        orderBy: (c, { asc }) => [asc(c.weekNumber)]
      });
      res.json(curr);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch curriculums' });
    }
  });

  app.post('/api/schedules/:id/curriculums', requireStaff, async (req, res) => {
    try {
      const scheduleId = req.params.id;
      const { title, description, weekNumber } = req.body;
      const newCurr = await db.insert(schema.curriculums).values({
        id: `CUR-${Date.now()}`,
        scheduleId,
        title,
        description,
        weekNumber: parseInt(weekNumber) || 1
      }).returning();
      res.json(newCurr[0]);
    } catch (error) {
      res.status(500).json({ error: 'Failed to add curriculum' });
    }
  });

  app.post('/api/students/bulk', requireStaff, requireAdmin, async (req, res) => {
    try {
      const list = req.body;
      if (!Array.isArray(list)) return res.status(400).json({ error: 'Invalid data' });
      
      // Load all existing students once for efficient in-memory matching
      const allExisting: any[] = await db.query.students.findMany();

      let insertedCount = 0;
      let updatedCount = 0;

      for (const s of list) {
        if (!s.name) continue;
        const cleanNis = String(s.nis || '').trim();
        const cleanNewNis = String(s.newNis || '').trim();
        const effectiveNis = cleanNewNis || cleanNis;
        if (!effectiveNis) continue;

        const cleanName = String(s.name).trim();
        const cleanHalqah = String(s.halqah || '').trim();
        const classPesantrenVal = s.classPesantren || s.className || '-';
        const tingkatanVal = s.tingkatan !== undefined && s.tingkatan !== null && s.tingkatan !== '' 
          ? parseInt(String(s.tingkatan), 10) 
          : null;

        // 1. First, try matching by cleanNis
        let existing = cleanNis ? allExisting.find(e => e.nis === cleanNis) : null;

        // 2. If newNis is specified and cleanNis didn't match, check if effectiveNis already exists
        if (!existing && effectiveNis) {
          existing = allExisting.find(e => e.nis === effectiveNis);
        }

        // 3. Smart Matching: match by Name + Halqah if halqah is provided
        // This handles cases where user enters official NIS & full name, matching the nickname already in that halqah!
        if (!existing && cleanHalqah) {
          const halqahCandidates = allExisting.filter(e => 
            e.halqah && e.halqah.trim().toLowerCase() === cleanHalqah.toLowerCase()
          );
          existing = halqahCandidates.find(e => {
            const exName = (e.name || '').trim().toLowerCase();
            const nName = cleanName.toLowerCase();
            return nName.includes(exName) || exName.includes(nName);
          }) || null;
        }

        if (existing) {
          // Update existing student without touching their id, preserving all Tahfidz records!
          await db.update(schema.students).set({
            nis: effectiveNis,
            name: cleanName,
            gender: s.gender || existing.gender || 'L',
            className: s.className || existing.className,
            classPesantren: s.classPesantren || existing.classPesantren || s.className,
            nik: s.nik || existing.nik,
            kkNumber: s.kkNumber || existing.kkNumber,
            halqah: s.halqah || existing.halqah,
            tingkatan: (tingkatanVal !== null ? tingkatanVal : existing.tingkatan) as any,
            status: s.status || existing.status || 'AKTIF'
          }).where(eq(schema.students.id, String(existing.id)));

          existing.nis = effectiveNis;
          existing.name = cleanName;
          updatedCount++;
        } else {
          // Insert new student
          const newId = s.id || `STU-${Date.now()}-${Math.floor(Math.random()*1000)}`;
          await db.insert(schema.students).values({
            id: newId,
            nis: effectiveNis,
            name: cleanName,
            gender: s.gender || 'L',
            className: s.className || '7',
            classPesantren: classPesantrenVal,
            nik: s.nik || null,
            kkNumber: s.kkNumber || null,
            halqah: s.halqah || null,
            tingkatan: tingkatanVal,
            status: s.status || 'AKTIF'
          });
          allExisting.push({
            id: newId,
            nis: effectiveNis,
            name: cleanName,
            halqah: s.halqah || null
          } as any);
          insertedCount++;
        }
      }
      
      res.json({ success: true, count: insertedCount + updatedCount, inserted: insertedCount, updated: updatedCount });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to bulk insert students', details: String(error) });
    }
  });

  app.use('/api/portal/family-profile', familyProfileRouter(sqliteDb, guardianVault, requireParentAuth, isPortalOrigin));

  // Old Portal bundles must refresh; the bulk profile payload is no longer served.
  const retiredGuardianProfile: express.RequestHandler = (_req, res) => {
    res.status(410).json({ error: 'Muat ulang Portal Wali untuk membuka profil yang baru.' });
  };
  app.get('/api/parents/:userId', retiredGuardianProfile);
  app.put('/api/parents/:id', retiredGuardianProfile);

  // [PROTECTED] GET /api/parents/:userId/student — hanya santri milik wali sendiri
  app.get('/api/parents/:userId/student', requireParentAuth, async (req, res) => {
    try {
      const authenticatedUserId = (req as any).authenticatedUserId as string;
      if (req.params.userId !== authenticatedUserId) {
        return res.status(403).json({ error: 'Akses ditolak: bukan akun Anda.' });
      }
      const parent = (req as any).authenticatedParent;
      if (parent.isNew) return res.json({ data: null });
      const relations = await db.query.studentParents.findMany({
        where: eq(schema.studentParents.parentId, parent.id)
      });
      if (relations.length === 0) return res.json({ data: null });
      const student = await db.query.students.findFirst({
        where: eq(schema.students.id, relations[0].studentId)
      });
      res.json({ data: student ? portalStudentSummary(student) : null });
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch student' });
    }
  });

  app.use('/api/admin/parents', fromHrisForFamily, requireStaff, requireAdmin, adminFamilyProfileRouter(sqliteDb, guardianVault, req => (req as typeof req & { staff?: { id: string } }).staff?.id));

  app.put('/api/students/:id', requireStaff, requireAdmin, async (req, res) => {
    try {
      const result = await db.update(schema.students)
        .set({
          nis: req.body.nis,
          nik: req.body.nik,
          kkNumber: req.body.kkNumber,
          name: req.body.name,
          gender: req.body.gender,
          className: req.body.className,
          classPesantren: req.body.classPesantren,
          status: req.body.status,
          halqah: req.body.halqah,
          tingkatan: req.body.tingkatan
        })
        .where(eq(schema.students.id, req.params.id))
        .returning();
      res.json({ data: result[0] });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to update student' });
    }
  });

  app.get('/api/teachers/:id/students', requireStaff, async (req, res) => {
    try {
      const teacherId = req.params.id;
      const staff = (req as any).staff;
      if (staff.role !== 'ADMIN' && teacherId !== staff.id) return res.status(403).json({ error: 'Akses ditolak.' });
      const teacherSchedules = await db.query.schedules.findMany({
        where: eq(schema.schedules.teacherId, teacherId)
      });
      const classNames = [...new Set(teacherSchedules.map(s => s.className))];

      if (classNames.length === 0) {
        return res.json({ data: [] });
      }

      const teacherStudents = await db.query.students.findMany({
        where: inArray(schema.students.className, classNames)
      });
      
      res.json({ data: teacherStudents.map(portalStudentSummary) });
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch teacher students' });
    }
  });

  // Shared Rapor Mini handlers protect both current and legacy staff routes.
  app.use('/api', miniReportStaffRouter(sqliteDb, requireStaff));

  // --- Buku Penghubung ---
  const requireContactBookStaff = (req: any, res: any, next: any) => {
    if (!canAccessContactBook(req.staff.role)) return res.status(403).json({ error: 'Akses Buku Penghubung tidak diizinkan.' });
    next();
  };

  app.get('/api/notes/students', requireStaff, requireContactBookStaff, (req, res) => {
    try {
      res.json({ data: listContactBookStudents(sqliteDb, (req as any).staff) });
    } catch {
      res.status(500).json({ error: 'Daftar santri belum dapat dimuat.' });
    }
  });

  app.get('/api/notes', requireStaff, requireContactBookStaff, (req, res) => {
    try {
      res.json({ data: listStaffContactBook(sqliteDb, (req as any).staff) });
    } catch {
      res.status(500).json({ error: 'Riwayat Buku Penghubung belum dapat dimuat.' });
    }
  });

  app.post('/api/notes', requireStaff, requireContactBookStaff, (req, res) => {
    try {
      const input = parseStudentNote(req.body);
      if (!input) return res.status(400).json({ error: 'Periksa santri, kategori, tujuan, dan isi catatan (maks. 2.000 karakter).' });
      const note = addStudentContactNote(sqliteDb, (req as any).staff, input);
      if (!note) return res.status(403).json({ error: 'Santri tidak aktif atau bukan bagian dari kelas yang diampu.' });
      res.status(201).json({ data: note });
    } catch {
      res.status(500).json({ error: 'Catatan belum dapat disimpan.' });
    }
  });

  app.patch('/api/notes/:noteId/visibility', requireStaff, requireContactBookStaff, (req, res) => {
    try {
      const visibility: unknown = req.body?.visibility;
      if (!isNoteVisibility(visibility)) return res.status(400).json({ error: 'Tujuan catatan tidak valid.' });
      const note = updateContactNoteVisibility(sqliteDb, (req as any).staff, req.params.noteId, visibility);
      if (!note) return res.status(404).json({ error: 'Catatan tidak ditemukan atau tidak dapat diubah oleh akun ini.' });
      res.json({ data: note });
    } catch {
      res.status(500).json({ error: 'Tujuan catatan belum dapat diubah.' });
    }
  });

  // ========================================================
  // FINANCE (KEUANGAN) API ROUTES
  // ========================================================

  app.get('/api/finance/summary', requireFinanceAuth, async (req, res) => {
    try {
      const rows = sqliteDb.prepare(`
        SELECT c.type, SUM(t.amount) as total 
        FROM finance_transactions t
        JOIN finance_categories c ON t.category_id = c.id
        GROUP BY c.type
      `).all() as { type: string, total: number }[];
      
      let income = 0, expense = 0;
      for (const r of rows) {
        if (r.type === 'INCOME') income += r.total;
        if (r.type === 'EXPENSE') expense += r.total;
      }
      res.json({ income, expense, balance: income - expense });
    } catch (e) {
      res.status(500).json({ error: 'Failed to fetch summary' });
    }
  });

  app.get('/api/finance/categories', requireFinanceAuth, async (req, res) => {
    try {
      const cats = await db.query.financeCategories.findMany();
      res.json(cats);
    } catch (e) {
      res.status(500).json({ error: 'Failed to fetch categories' });
    }
  });

  app.post('/api/finance/categories', requireFinanceAuth, async (req, res) => {
    try {
      const { name, type } = req.body;
      const newCat = await db.insert(schema.financeCategories).values({ name, type }).returning();
      res.json({ success: true, data: newCat[0] });
    } catch (e) {
      res.status(500).json({ error: 'Failed to add category' });
    }
  });

  app.get('/api/finance/payroll-preview', requireFinanceAuth, async (req, res) => {
    try {
      const teachers = await db.query.teachers.findMany({
        where: eq(schema.teachers.isActive, true as any)
      });
      // Just returning base structure for Keuangan App to process
      res.json(teachers.map(t => ({
        id: t.id,
        name: t.name,
        position: t.position,
        baseSalary: t.baseSalary,
        hourlyRate: t.hourlyRate
      })));
    } catch (e) {
      res.status(500).json({ error: 'Failed to fetch payroll preview' });
    }
  });

  app.get('/api/parents/:id/linked-students', fromHrisForFamily, requireStaff, requireAdmin, async (req, res) => {
    try {
      const parentId = req.params.id;
      if (typeof parentId !== 'string') return res.status(400).json({ error: 'ID wali tidak valid.' });
      const relations = await db.query.studentParents.findMany({
        where: eq(schema.studentParents.parentId, parentId)
      });
      
      const linkedStudents = [];
      for (const rel of relations) {
        const student = await db.query.students.findFirst({
          where: eq(schema.students.id, rel.studentId)
        });
        if (student) {
          linkedStudents.push({ ...portalStudentSummary(student), relationType: rel.relation });
        }
      }
      res.json({ data: linkedStudents });
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch linked students' });
    }
  });

  app.post('/api/parents/:id/link-student', fromHrisForFamily, requireStaff, requireAdmin, async (req, res) => {
    try {
      const parentId = req.params.id;
      const { studentId, relation } = req.body ?? {};
      if (typeof parentId !== 'string' || typeof studentId !== 'string' || !studentId) {
        return res.status(400).json({ error: 'ID wali atau santri tidak valid.' });
      }
      const relationType = typeof relation === 'string' && ['AYAH', 'IBU', 'WALI'].includes(relation) ? relation : 'WALI';
      
      // Check if already linked
      const existing = await db.query.studentParents.findFirst({
        where: and(
          eq(schema.studentParents.parentId, parentId),
          eq(schema.studentParents.studentId, studentId)
        )
      });
      
      if (existing) {
        return res.status(400).json({ error: 'Santri sudah terhubung dengan wali ini.' });
      }

      const parent = db.select({ portalLinkNis: schema.parents.portalLinkNis }).from(schema.parents).where(eq(schema.parents.id, parentId)).get();
      const student = db.select({ nis: schema.students.nis }).from(schema.students).where(eq(schema.students.id, studentId)).get();
      if (!parent || !student) return res.status(404).json({ error: 'Wali atau santri tidak ditemukan.' });
      db.transaction(tx => {
        const exists = tx.select({id: schema.studentParents.id}).from(schema.studentParents)
          .where(and(eq(schema.studentParents.parentId, parentId), eq(schema.studentParents.studentId, studentId))).get();
        if (!exists) tx.insert(schema.studentParents).values({id: randomUUID(), parentId, studentId, relation: relationType}).run();
        if (parent.portalLinkNis === student.nis) {
          tx.update(schema.parents).set({ portalLinkNis: null }).where(eq(schema.parents.id, parentId)).run();
        }
      }, { behavior: 'immediate' });
      
      res.json({ success: true, message: 'Berhasil menghubungkan santri.' });
    } catch {
      res.status(500).json({ error: 'Failed to link student' });
    }
  });

  app.delete('/api/parents/:id/link-student/:studentId', fromHrisForFamily, requireStaff, requireAdmin, async (req, res) => {
    try {
      const { id, studentId } = req.params;
      if (typeof id !== 'string' || typeof studentId !== 'string') {
        return res.status(400).json({ error: 'ID wali atau santri tidak valid.' });
      }
      await db.delete(schema.studentParents).where(
        and(
          eq(schema.studentParents.parentId, id),
          eq(schema.studentParents.studentId, studentId)
        )
      );
      res.json({ success: true, message: 'Relasi berhasil dihapus.' });
    } catch (error) {
      res.status(500).json({ error: 'Failed to remove link' });
    }
  });

  // --- PAYROLL API (Migrated from Frontend) ---
  app.get('/api/payroll', requireStaff, async (req, res) => {
    try {
      const selection = parsePayrollPeriod(req.query);
      if (!selection) return res.status(400).json({ error: 'Pilih bulan dan tahun yang valid.' });
      const { period, prefix: periodPrefix } = selection;
      const scope = payrollScope((req as any).staff, req.query);
      if (scope.status !== 200) return res.status(scope.status).json({ error: scope.error });
      const { teacherId: singleTeacherId, unit: unitFilter } = scope;
      const teacherFilter = and(
        singleTeacherId ? eq(schema.teachers.id, singleTeacherId) : undefined,
        unitFilter ? eq(schema.teachers.unit, unitFilter) : undefined,
      );

      const [teachers, schedules, rawAttendances, staffTasksList, allJournals, allExamSessions, allExamReports] = await Promise.all([
        db.query.teachers.findMany({ where: teacherFilter }),
        db.query.schedules.findMany(),
        db.query.attendances.findMany(),
        db.query.staffTasks.findMany(),
        db.query.journals.findMany(),
        db.query.examSessions.findMany(),
        db.query.examReports.findMany()
      ]);

      const journalAttIds = new Set(allJournals.map((j: any) => j.attendanceId));
      const journalSchedDates = new Set(allJournals.map((j: any) => `${j.scheduleId}-${j.date}`));
      const examReportAttIds = new Set(allExamReports.map((r: any) => r.attendanceId));
      const examReportSessionIds = new Set(allExamReports.map((r: any) => r.sessionId));

      const attendances = rawAttendances.map((att: any) => {
        const hasJournal = journalAttIds.has(att.id) || journalSchedDates.has(`${att.scheduleId}-${att.date}`);
        const hasExamReport = examReportAttIds.has(att.id) || (att.examSessionId && examReportSessionIds.has(att.examSessionId));
        const isExam = att.attendanceType === 'PENGAWAS_UJIAN' || !!att.examSessionId;
        return {
          ...att,
          status: (hasJournal || hasExamReport) ? 'SELESAI' : att.status,
          hasJournal,
          hasExamReport,
          isExam
        };
      });

      // Filter attendances strictly for this selected month and year (YYYY-MM)
      const monthAttendances = attendances.filter(
        (a: any) => typeof a.date === 'string' && a.date.startsWith(periodPrefix + '-')
      );
      const monthStaffTasks = staffTasksList.filter(
        (st: any) => typeof st.date === 'string' && st.date.startsWith(periodPrefix + '-')
      );

      const targetTeachers = teachers;

      const items = targetTeachers.map((teacher: any) => {
        const teacherSchedules = schedules.filter((s: any) => s.teacherId === teacher.id);
        const { baseMonthlyScheduledHours, baseMonthlyCustomHonorarium } = scheduledPayrollPlan(teacherSchedules, periodPrefix);

        // Actual teaching records: If it's a badal session, only the actual substitute teacher gets credited!
        const actualTeachingRecords = monthAttendances.filter((a: any) => {
          if (a.isBadal) {
            return a.actualTeacherId === teacher.id && (a.status === 'SELESAI' || a.status === 'HADIR_JURNAL_KOSONG' || !!a.clockInTime);
          }
          return (a.actualTeacherId === teacher.id || (!a.actualTeacherId && a.teacherId === teacher.id)) &&
                 (a.status === 'SELESAI' || a.status === 'HADIR_JURNAL_KOSONG' || !!a.clockInTime);
        });

        const badalSessions = actualTeachingRecords.filter((a: any) => a.isBadal);

        let actualRegularHoursCount = 0;
        let actualCustomHonorarium = 0;
        let customSessionsCount = 0;

        for (const a of actualTeachingRecords) {
          if (a.isExam || a.attendanceType === 'PENGAWAS_UJIAN' || a.examSessionId) {
            const exSession = allExamSessions.find((es: any) => es.id === a.examSessionId);
            if (exSession && exSession.customRate && Number(exSession.customRate) > 0) {
              actualCustomHonorarium += Number(exSession.customRate);
              customSessionsCount += 1;
            } else {
              const durMinutes = exSession ? Number(exSession.durationMinutes || 90) : 90;
              const hours = Math.max(1, Math.round(durMinutes / 45));
              actualRegularHoursCount += hours;
            }
          } else {
            const sched = schedules.find((s: any) => s.id === a.scheduleId);
            if (sched && sched.customRate && Number(sched.customRate) > 0) {
              actualCustomHonorarium += Number(sched.customRate);
              customSessionsCount += 1;
            } else {
              actualRegularHoursCount += Number(sched ? sched.hours : 2);
            }
          }
        }

        const badalHoursCount = badalSessions.reduce((sum: number, a: any) => {
          if (a.isExam || a.attendanceType === 'PENGAWAS_UJIAN' || a.examSessionId) {
            const exSession = allExamSessions.find((es: any) => es.id === a.examSessionId);
            const durMinutes = exSession ? Number(exSession.durationMinutes || 90) : 90;
            return sum + Math.max(1, Math.round(durMinutes / 45));
          }
          const sched = schedules.find((s: any) => s.id === a.scheduleId);
          return sum + Number(sched ? sched.hours : 2);
        }, 0);

        // Strict calculation: actual taught hours from verified attendance (0 if no attendance)
        const totalTaughtHours = actualRegularHoursCount;

        const presentDates = new Set(actualTeachingRecords.map((a: any) => a.date));
        let totalPresentDays = presentDates.size;

        const regularHonorarium = totalTaughtHours * Number(teacher.hourlyRate || 0);
        const customRateHonorarium = actualCustomHonorarium;
        let teachingHonorarium = regularHonorarium + customRateHonorarium;
        let totalTransport = totalPresentDays * Number(teacher.dailyTransport || 0);

        const lateRecords = monthAttendances.filter((a: any) => {
          const isTarget = a.isBadal ? a.actualTeacherId === teacher.id : (a.actualTeacherId === teacher.id || a.teacherId === teacher.id);
          return isTarget && Number(a.latePenalty || 0) > 0;
        });
        const latePenaltyTotal = lateRecords.reduce((sum: number, a: any) => sum + Number(a.latePenalty || 0), 0);
        const lateCountLight = lateRecords.filter((a: any) => a.lateCategory === 'TERLAMBAT_RINGAN').length;
        const lateCountMedium = lateRecords.filter((a: any) => a.lateCategory === 'TERLAMBAT_SEDANG').length;
        const lateCountHeavy = lateRecords.filter((a: any) => a.lateCategory === 'TERLAMBAT_BERAT').length;

        const emptyJournalRecords = monthAttendances.filter((a: any) => {
          const isTarget = a.isBadal ? a.actualTeacherId === teacher.id : (a.actualTeacherId === teacher.id || a.teacherId === teacher.id);
          if (a.isExam || a.attendanceType === 'PENGAWAS_UJIAN' || a.examSessionId) return false;
          return isTarget && a.status === 'HADIR_JURNAL_KOSONG' && !a.hasJournal;
        });
        const emptyJournalCount = emptyJournalRecords.length;
        const emptyJournalPenalty = emptyJournalRecords.reduce((sum: number, a: any) => {
          const sched = schedules.find((s: any) => s.id === a.scheduleId);
          if (sched && sched.customRate && Number(sched.customRate) > 0) {
            return sum + (0.5 * Number(sched.customRate));
          }
          const hours = sched ? Number(sched.hours) : 2;
          return sum + (0.5 * hours * Number(teacher.hourlyRate || 0));
        }, 0);

        const alphaRecords = monthAttendances.filter((a: any) => a.teacherId === teacher.id && a.status === 'ALPA');
        const alphaDays = alphaRecords.length;
        const alphaPenalty = alphaRecords.reduce((sum: number, a: any) => {
          const sched = schedules.find((s: any) => s.id === a.scheduleId);
          if (sched && sched.customRate && Number(sched.customRate) > 0) {
            return sum + Number(teacher.dailyTransport || 0) + Number(sched.customRate) + (0.05 * Number(teacher.baseSalary || 0));
          }
          const hours = sched ? Number(sched.hours) : 2;
          return sum + Number(teacher.dailyTransport || 0) + (hours * Number(teacher.hourlyRate || 0)) + (0.05 * Number(teacher.baseSalary || 0));
        }, 0);

        const izinRecords = monthAttendances.filter((a: any) => a.teacherId === teacher.id && a.status === 'IZIN');
        const izinDays = izinRecords.length;
        const izinPenalty = izinRecords.reduce((sum: number, a: any) => {
          const sched = schedules.find((s: any) => s.id === a.scheduleId);
          if (sched && sched.customRate && Number(sched.customRate) > 0) {
            return sum + Number(teacher.dailyTransport || 0) + Number(sched.customRate);
          }
          const hours = sched ? Number(sched.hours) : 2;
          return sum + Number(teacher.dailyTransport || 0) + (hours * Number(teacher.hourlyRate || 0));
        }, 0);

        let totalDeductions = latePenaltyTotal + emptyJournalPenalty + alphaPenalty + izinPenalty;
        let grossSalary = Number(teacher.baseSalary || 0) + teachingHonorarium + totalTransport;
        let netSalary = Math.max(0, grossSalary - totalDeductions);
        let mealAllowance = 0;

        if (teacher.role === 'STAFF' || teacher.role === 'KETUA_SARPRAS') {
          const teacherStaffTasks = monthStaffTasks.filter((st: any) => st.staffId === teacher.id);
          const staffTaskDates = new Set(teacherStaffTasks.map((st: any) => st.date));
          const combinedStaffPresentDays = Math.max(totalPresentDays, staffTaskDates.size);
          totalPresentDays = combinedStaffPresentDays;

          // If staff has no attendance/tasks recorded yet this month (system hasn't run yet), allowances = 0
          if (combinedStaffPresentDays > 0) {
            const staffTransport = Number(teacher.monthlyTransport !== undefined && teacher.monthlyTransport !== null ? teacher.monthlyTransport : 250000);
            mealAllowance = Number(teacher.monthlyMealAllowance !== undefined && teacher.monthlyMealAllowance !== null ? teacher.monthlyMealAllowance : 375000);
            totalTransport = staffTransport;
            grossSalary = Number(teacher.baseSalary || 0) + staffTransport + mealAllowance;
          } else {
            totalTransport = 0;
            mealAllowance = 0;
            grossSalary = Number(teacher.baseSalary || 0);
          }

          totalDeductions = 0;
          netSalary = grossSalary;
          teachingHonorarium = 0;
        }

        return {
          teacher: teacherPayrollIdentity(teacher),
          period,
          baseSalary: teacher.baseSalary,
          totalScheduledHours: baseMonthlyScheduledHours,
          totalTaughtHours,
          totalBadalHours: badalHoursCount,
          hourlyRate: teacher.hourlyRate,
          teachingHonorarium,
          customRateHonorarium,
          customSessionsCount,
          totalPresentDays,
          dailyTransport: teacher.dailyTransport,
          totalTransport,
          lateCountLight,
          lateCountMedium,
          lateCountHeavy,
          latePenaltyTotal,
          emptyJournalCount,
          emptyJournalPenalty,
          izinDays,
          izinPenalty,
          alphaDays,
          alphaPenalty,
          otherDeductions: 0,
          totalDeductions,
          grossSalary,
          netSalary,
          monthlyMealAllowance: mealAllowance,
        };
      });

      const totalGross = items.reduce((sum, item) => sum + item.grossSalary, 0);
      const totalDeductions = items.reduce((sum, item) => sum + item.totalDeductions, 0);
      const totalNet = items.reduce((sum, item) => sum + item.netSalary, 0);
      const totalTeachingHours = items.reduce((sum, item) => sum + item.totalTaughtHours, 0);

      res.json({
        period,
        totalGross,
        totalDeductions,
        totalNet,
        totalTeachingHours,
        totalTeachers: targetTeachers.length,
        generatedDate: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }),
        items
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to calculate payroll' });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));
    app.use(express.static(distPath, {
      setHeaders: (res, file) => {
        if (path.extname(file) === '.html') browserDocumentHeaders(res);
      },
    }));
    // Only navigation routes fall back to the SPA. Missing assets remain 404s.
    app.get(/.*/, (req, res, next) => {
      if (path.extname(req.path) || !req.accepts('html')) return next();
      browserDocumentHeaders(res);
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

    // Initialize Finance Categories
    const requiredIncomeCategories = ['Pemasukan SPP', 'Shodaqoh', 'Hibah', 'Dana BOS', 'Infaq'];
    for (const catName of requiredIncomeCategories) {
      const exists = await db.query.financeCategories.findFirst({ where: eq(schema.financeCategories.name, catName) });
      if (!exists) {
        await db.insert(schema.financeCategories).values({ name: catName, type: 'INCOME' });
        console.log(`Inserted finance category: ${catName}`);
      }
    }

  const initialization = await initializeAdmin(sqliteDb);
  if (initialization === 'created') console.log('[Bootstrap] Administrator pertama dibuat. Hapus konfigurasi bootstrap setelah login.');
  if (initialization === 'invalid') console.warn('[Bootstrap] Konfigurasi admin awal tidak lengkap atau tidak valid.');

  app.listen(PORT, process.env.HOST || "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
