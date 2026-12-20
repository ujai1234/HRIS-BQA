import { sqliteTable, uniqueIndex, text, integer, real } from 'drizzle-orm/sqlite-core';

export const teachers = sqliteTable('teachers', {
  id: text('id').primaryKey(),
  nip: text('nip').notNull(),
  name: text('name').notNull(),
  position: text('position').notNull(),
  unit: text('unit').notNull(),
  baseSalary: integer('base_salary').notNull(),
  hourlyRate: integer('hourly_rate').notNull().default(40000),
  dailyTransport: integer('daily_transport').notNull().default(10000),
  role: text('role').notNull().default('GURU'),
  phone: text('phone'),
  avatarColor: text('avatar_color'),
  avatarUrl: text('avatar_url'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true as any),
  username: text('username').unique(),
  password: text('password'),
  monthlyTransport: integer('monthly_transport').default(250000),
  monthlyMealAllowance: integer('monthly_meal_allowance').default(375000),
});

export const schedules = sqliteTable('schedules', {
  id: text('id').primaryKey(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  subject: text('subject').notNull(),
  className: text('class_name').notNull(),
  unit: text('unit').notNull(),
  dayOfWeek: text('day_of_week').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  hours: integer('hours').notNull(),
  room: text('room').notNull(),
  customRate: integer('custom_rate'),
  scheduleType: text('schedule_type').notNull().default('REGULER'),
  activeFrom: text('active_from'),
  activeUntil: text('active_until'),
});

export const attendances = sqliteTable('attendances', {
  id: text('id').primaryKey(),
  scheduleId: text('schedule_id'),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  actualTeacherId: text('actual_teacher_id').references(() => teachers.id).notNull(),
  isBadal: integer('is_badal', { mode: 'boolean' }).notNull().default(false as any),
  date: text('date').notNull(), // YYYY-MM-DD
  clockInTime: text('clock_in_time'),
  lateMinutes: integer('late_minutes').notNull().default(0),
  lateCategory: text('late_category').notNull().default('TEPAT_WAKTU'),
  latePenalty: integer('late_penalty').notNull().default(0),
  status: text('status').notNull().default('BELUM_HADIR'),
  notes: text('notes'),
  attendanceType: text('attendance_type').notNull().default('KBM_REGULER'),
  examSessionId: text('exam_session_id'),
  examProctorId: text('exam_proctor_id'),
  recordedByTeacherId: text('recorded_by_teacher_id'),
});

export const journals = sqliteTable('journals', {
  id: text('id').primaryKey(),
  attendanceId: text('attendance_id').references(() => attendances.id).notNull(),
  scheduleId: text('schedule_id').references(() => schedules.id).notNull(),
  date: text('date').notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  topic: text('topic').notNull(),
  learningObjectives: text('learning_objectives'),
  classNotes: text('class_notes'),
  totalStudents: integer('total_students').notNull(),
  presentCount: integer('present_count').notNull(),
  sickCount: integer('sick_count').notNull(),
  permittedCount: integer('permitted_count').notNull(),
  absentCount: integer('absent_count').notNull(),
  assignmentGiven: text('assignment_given'),
  recordedByTeacherId: text('recorded_by_teacher_id'),
  filledAt: integer('filled_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const journalAttendanceReviews = sqliteTable('journal_attendance_reviews', {
  journalId: text('journal_id').primaryKey().references(() => journals.id, { onDelete: 'cascade' }),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp' }).notNull(),
  reviewerId: text('reviewer_id').notNull(),
});

export const badalAssignments = sqliteTable('badal_assignments', {
  id: text('id').primaryKey(),
  date: text('date').notNull(),
  scheduleId: text('schedule_id').references(() => schedules.id).notNull(),
  originalTeacherId: text('original_teacher_id').references(() => teachers.id).notNull(),
  badalTeacherId: text('badal_teacher_id'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'),
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  userName: text('user_name').notNull(),
  userRole: text('user_role').notNull(),
  action: text('action').notNull(),
  category: text('category').notNull(),
  details: text('details').notNull(),
  severity: text('severity').notNull().default('INFO'),
  ipAddress: text('ip_address'),
  timestamp: text('timestamp').notNull(),
});

export const learningNeedRequests = sqliteTable('learning_need_requests', {
  id: text('id').primaryKey(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(), // Buku, Alat Tulis, Sarana, Kurikulum, Lainnya
  status: text('status').notNull().default('PENDING'), // PENDING, APPROVED, REJECTED, COMPLETED
  adminComment: text('admin_comment'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const geofenceSettings = sqliteTable('geofence_settings', {
  id: text('id').primaryKey(),
  name: text('name').notNull().default("Baitul Qur'an Al-Ikhwan"),
  latitude: real('latitude').notNull().default(-6.589250),
  longitude: real('longitude').notNull().default(106.792880),
  radiusMeters: integer('radius_meters').notNull().default(150),
  strictMode: integer('strict_mode', { mode: 'boolean' }).notNull().default(true as any),
  enableMockBypass: integer('enable_mock_bypass', { mode: 'boolean' }).notNull().default(true as any),
  addressNotes: text('address_notes').default("Jl. KH. Al-Ikhwan No. 09, Gerbang Utama Pesantren"),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedBy: text('updated_by').default("Administrator"),
});

export const academicSettings = sqliteTable('academic_settings', {
  id: text('id').primaryKey(),
  smpMode: text('smp_mode').notNull().default('REGULER'),
  maMode: text('ma_mode').notNull().default('REGULER'),
  pesantrenMode: text('pesantren_mode').notNull().default('REGULER'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedBy: text('updated_by').default("Administrator"),
});

export const staffTasks = sqliteTable('staff_tasks', {
  id: text('id').primaryKey(),
  staffId: text('staff_id').references(() => teachers.id).notNull(),
  staffName: text('staff_name').notNull(),
  date: text('date').notNull(),
  category: text('category').notNull(), // 'DAPUR' | 'SARPRAS'
  taskToday: text('task_today').notNull(),
  taskTomorrow: text('task_tomorrow').notNull(),
  photoUrl: text('photo_url'), // base64 or URL
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const kitchenMenus = sqliteTable('kitchen_menus', {
  staffId: text('staff_id').references(() => teachers.id, { onDelete: 'cascade' }).notNull(),
  staffName: text('staff_name').notNull(),
  date: text('date').notNull(),
  menuToday: text('menu_today').notNull(),
  menuTomorrow: text('menu_tomorrow').notNull(),
  updatedAt: text('updated_at').notNull(),
}, table => [uniqueIndex('kitchen_menu_staff_day').on(table.staffId, table.date)]);

export const staffExpenses = sqliteTable('staff_expenses', {
  id: text('id').primaryKey(),
  reporterId: text('reporter_id').references(() => teachers.id).notNull(),
  reporterName: text('reporter_name').notNull(),
  date: text('date').notNull(),
  category: text('category').notNull(), // 'DAPUR' | 'SARPRAS'
  description: text('description').notNull(),
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'APPROVED' | 'REJECTED'
  receiptUrl: text('receipt_url'), // base64 or URL
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const staffAssignments = sqliteTable('staff_assignments', {
  id: text('id').primaryKey(),
  staffId: text('staff_id').references(() => teachers.id).notNull(),
  staffName: text('staff_name').notNull(),
  category: text('category').notNull(), // 'DAPUR' | 'SARPRAS'
  title: text('title').notNull(),
  description: text('description').notNull(),
  priority: text('priority').notNull().default('NORMAL'), // 'NORMAL' | 'URGENT' | 'HIGH'
  assignedBy: text('assigned_by').notNull().default('Ketua Sarpras'),
  assignedDate: text('assigned_date').notNull(),
  dueDate: text('due_date'),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'
  completionNotes: text('completion_notes'),
  completedAt: text('completed_at'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

// ==========================================
// PORTAL SANTRI (SIS) TABLES
// ==========================================

export const students = sqliteTable('students', {
  id: text('id').primaryKey(),
  nis: text('nis').notNull().unique(),
  nik: text('nik'), // PII
  kkNumber: text('kk_number'), // PII
  name: text('name').notNull(),
  gender: text('gender').notNull(), // 'L' | 'P'
  className: text('class_name').notNull(),
  classPesantren: text('class_pesantren'), // For Pesantren / Diniyyah Integration
  halqah: text('halqah'), // For Tahfidz Integration
  tingkatan: integer('tingkatan'), // For Tahfidz Integration
  jalur: text('jalur').default('Reguler'), // For Tahfidz Integration
  status: text('status').notNull().default('AKTIF'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

// Since user table is defined below, we must be careful with references.
// Drizzle supports forward referencing by wrapping in an arrow function if needed.
// Example: references(() => user.id)

export const parents = sqliteTable('parents', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(), // references user.id (handled in logic/relations)
  portalLinkNis: text('portal_link_nis'),
  nik: text('nik'), // PII
  kkNumber: text('kk_number'), // PII
  phone: text('phone'),
  address: text('address'),
  job: text('job'), // Pekerjaan
  income: text('income'), // Penghasilan (e.g., '< 5 Juta', '5 - 10 Juta')
  vehicle: text('vehicle'), // Kendaraan (e.g., 'Motor', 'Mobil', 'Tidak Ada')
  homeOwnership: text('home_ownership'), // Status Rumah (e.g., 'Milik Sendiri', 'Sewa/Kontrak')
  ktpUrl: text('ktp_url'), // Foto KTP
  kkUrl: text('kk_url'), // Foto KK
  scholarshipDocUrl: text('scholarship_doc_url'), // Foto Persyaratan Beasiswa
  scholarshipType: text('scholarship_type'), // Jenis Beasiswa (KIP, KJP, Yatim, Dhuafa, Prestasi, dll)
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const studentParents = sqliteTable('student_parents', {
  id: text('id').primaryKey(),
  studentId: text('student_id').references(() => students.id).notNull(),
  parentId: text('parent_id').references(() => parents.id).notNull(),
  relation: text('relation').notNull().default('AYAH'), // AYAH, IBU, WALI
});

export const payments = sqliteTable('payments', {
  id: text('id').primaryKey(),
  studentId: text('student_id').references(() => students.id).notNull(),
  billingMonth: text('billing_month').notNull(), // e.g. "2026-09"
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('BELUM_LUNAS'), // BELUM_LUNAS, MENUNGGU_VERIFIKASI, LUNAS
  receiptUrl: text('receipt_url'), // base64 / URL bukti transfer
  paymentDate: text('payment_date'),
  recordedBy: text('recorded_by'), // Admin/Bendahara yang mencatat
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const studentNotes = sqliteTable('student_contact_notes', {
  id: text('id').primaryKey(),
  studentId: text('student_id').references(() => students.id).notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  type: text('type').notNull(), // KEDISIPLINAN, PRESTASI, AKADEMIK
  note: text('note').notNull(),
  visibility: text('visibility', { enum: ['INTERNAL', 'WALI'] }).notNull().default('INTERNAL'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const parentFeedbacks = sqliteTable('parent_feedbacks', {
  id: text('id').primaryKey(),
  parentId: text('parent_id').references(() => parents.id).notNull(),
  studentId: text('student_id').references(() => students.id),
  category: text('category').notNull().default('SARAN'), // SARAN, PERTANYAAN, APRESIASI, KELUHAN
  message: text('message').notNull(),
  status: text('status').notNull().default('BARU'), // BARU, DIBACA, DITANGGAPI
  adminResponse: text('admin_response'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});


export const curriculums = sqliteTable('curriculums', {
  id: text('id').primaryKey(),
  scheduleId: text('schedule_id').references(() => schedules.id).notNull(),
  title: text('title').notNull(),
  description: text('description'),
  weekNumber: integer('week_number').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const assignments = sqliteTable('assignments', {
  id: text('id').primaryKey(),
  scheduleId: text('schedule_id').references(() => schedules.id).notNull(),
  title: text('title').notNull(),
  deadline: text('deadline').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const studentGrades = sqliteTable('student_grades', {
  id: text('id').primaryKey(),
  studentId: text('student_id').references(() => students.id).notNull(),
  assignmentId: text('assignment_id').references(() => assignments.id).notNull(),
  score: integer('score').notNull(),
  feedback: text('feedback'),
});

export const studentAttendances = sqliteTable('student_attendances', {
  id: text('id').primaryKey(),
  studentId: text('student_id').references(() => students.id).notNull(),
  journalId: text('journal_id').references(() => journals.id).notNull(),
  status: text('status').notNull(), // HADIR, SAKIT, IZIN, ALPA
});


// Better Auth Tables
export const user = sqliteTable("user", {
	id: text("id").primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: integer('email_verified', { mode: 'boolean' }).notNull(),
	image: text('image'),
	createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
    teacherId: text('teacher_id').references(() => teachers.id) // Link to original teacher record
});

export const session = sqliteTable("session", {
	id: text("id").primaryKey(),
	expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
	token: text('token').notNull().unique(),
	createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
	ipAddress: text('ip_address'),
	userAgent: text('user_agent'),
	userId: text('user_id').notNull().references(() => user.id)
});

export const portalSession = sqliteTable("portal_session", {
	id: text("id").primaryKey(),
	expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
	token: text('token').notNull().unique(),
	createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
	ipAddress: text('ip_address'),
	userAgent: text('user_agent'),
	userId: text('user_id').notNull().references(() => user.id)
});

export const account = sqliteTable("account", {
	id: text("id").primaryKey(),
	accountId: text('account_id').notNull(),
	providerId: text('provider_id').notNull(),
	userId: text('user_id').notNull().references(() => user.id),
	accessToken: text('access_token'),
	refreshToken: text('refresh_token'),
	idToken: text('id_token'),
	accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp' }),
	refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp' }),
	scope: text('scope'),
	password: text('password'),
	issuer: text('issuer'),
	createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const verification = sqliteTable("verification", {
	id: text("id").primaryKey(),
	identifier: text('identifier').notNull(),
	value: text('value').notNull(),
	expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

// Tahfidz App Integration Tables
export const tahfidzEvaluations = sqliteTable('tahfidz_evaluations', {
  id: text('id').primaryKey(),
  studentId: text('student_id').references(() => students.id).notNull(),
  date: text('date').notNull(),
  session: text('session').notNull(), // Subuh, Maghrib
  juzCompleted: integer('juz_completed').notNull().default(0),
  status: text('status').notNull(), // Tuntas, Sedang, Recovery
  notes: text('notes'),
  teacherName: text('teacher_name'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const tahfidzTasmi = sqliteTable('tahfidz_tasmi', {
  id: text('id').primaryKey(),
  studentId: text('student_id').references(() => students.id).notNull(),
  date: text('date').notNull(),
  type: text('type').notNull(), // Pekanan, Per 3 Bulan, Per 6 Bulan
  score: integer('score').notNull(),
  predicate: text('predicate').notNull(),
  passed: integer('passed', { mode: 'boolean' }).notNull(),
  examinerName: text('examiner_name'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

// ==========================================
// FINANCE (KEUANGAN) TABLES
// ==========================================

export const financeCategories = sqliteTable('finance_categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  type: text('type').notNull(), // 'INCOME' or 'EXPENSE'
});

export const financeTransactions = sqliteTable('finance_transactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  categoryId: integer('category_id').references(() => financeCategories.id),
  amount: integer('amount').notNull(),
  date: text('date').notNull(),
  description: text('description'),
  referenceType: text('reference_type'), // 'SANTRI', 'EMPLOYEE', 'OPERATIONAL'
  referenceId: text('reference_id'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

// ==========================================
// EXAM MODULE TABLES (UTS & UAS ARCHITECTURE)
// ==========================================

export const examEvents = sqliteTable('exam_events', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  type: text('type').notNull().default('UTS'), // 'UTS' | 'UAS' | 'TO'
  unit: text('unit').notNull().default('PESANTREN'), // 'PESANTREN' | 'SMP' | 'MA'
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  endDate: text('end_date').notNull(), // YYYY-MM-DD
  status: text('status').notNull().default('ACTIVE'), // 'DRAFT' | 'ACTIVE' | 'COMPLETED'
  defaultSessionRate: integer('default_session_rate'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const examSessions = sqliteTable('exam_sessions', {
  id: text('id').primaryKey(),
  eventId: text('event_id').references(() => examEvents.id).notNull(),
  date: text('date').notNull(), // YYYY-MM-DD
  dayOfWeek: text('day_of_week').notNull(),
  sessionName: text('session_name').notNull(), // e.g. 'Sesi 1 (Pagi)'
  startTime: text('start_time').notNull(), // '07:30'
  endTime: text('end_time').notNull(), // '09:00'
  durationMinutes: integer('duration_minutes').notNull().default(90),
  subject: text('subject').notNull(),
  targetClass: text('target_class').notNull(),
  roomName: text('room_name').notNull(),
  customRate: integer('custom_rate'),
});

export const examProctors = sqliteTable('exam_proctors', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => examSessions.id).notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  role: text('role').notNull().default('PENGAWAS_1'), // 'PENGAWAS_1' | 'PENGAWAS_2'
  status: text('status').notNull().default('ASSIGNED'), // 'ASSIGNED' | 'BADAL_REQUESTED' | 'REPLACED'
  replacementTeacherId: text('replacement_teacher_id').references(() => teachers.id),
  badalReason: text('badal_reason'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const examReports = sqliteTable('exam_reports', {
  id: text('id').primaryKey(),
  attendanceId: text('attendance_id').references(() => attendances.id).notNull(),
  sessionId: text('session_id').references(() => examSessions.id).notNull(),
  proctorId: text('proctor_id').references(() => examProctors.id),
  totalSantri: integer('total_santri').notNull().default(0),
  presentCount: integer('present_count').notNull().default(0),
  absentCount: integer('absent_count').notNull().default(0),
  sickCount: integer('sick_count').notNull().default(0),
  permitCount: integer('permit_count').notNull().default(0),
  violationNotes: text('violation_notes'),
  handoverConfirmed: integer('handover_confirmed', { mode: 'boolean' }).notNull().default(true as any),
  submittedAt: integer('submitted_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});
