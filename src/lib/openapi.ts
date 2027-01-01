import { routes } from "./api-routes";

type Schema = Record<string, unknown>;
type Contract = {
  title?: string;
  note?: string;
  body?: Schema;
  query?: Record<string, Schema>;
  required?: string[];
  result?: Schema;
  code?: number;
  errors?: number[];
};
const text = { type: "string" };
const date = { ...text, format: "date" };
const integer = { type: "integer" };
const number = { type: "number" };
const password = { ...text, format: "password", writeOnly: true };
const object = (properties: Schema, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
});
const list = (items: Schema) => ({ type: "array", items });
const choices = (...values: string[]) => ({ ...text, enum: values });
const gps = {
  latitude: { ...number, minimum: -90, maximum: 90 },
  longitude: { ...number, minimum: -180, maximum: 180 },
  accuracy: {
    ...number,
    exclusiveMinimum: 0,
    description: "Akurasi dalam meter",
  },
};
const lesson = object(
  {
    teacherId: text,
    subject: text,
    className: text,
    unit: choices("SMP", "MA", "PESANTREN"),
    dayOfWeek: text,
    startTime: { ...text, example: "07:00" },
    endTime: { ...text, example: "08:00" },
    hours: { ...integer, minimum: 1, maximum: 6 },
    scheduleType: choices("REGULER", "UTS", "UAS"),
    room: text,
    customRate: integer,
  },
  [
    "teacherId",
    "subject",
    "className",
    "unit",
    "dayOfWeek",
    "startTime",
    "endTime",
    "hours",
    "scheduleType",
  ],
);
const documentImage = {
  type: ["string", "null"],
  description:
    "Data URL gambar atau null untuk menghapus dokumen. Jangan gunakan dokumen asli di Swagger.",
};
const taskFields = { title: { ...text, maxLength: 150 }, deadline: date };
const grades = list(
  object(
    {
      studentId: text,
      score: { ...integer, minimum: 0, maximum: 100 },
      feedback: text,
    },
    ["studentId", "score"],
  ),
);
const saved = object({ success: { type: "boolean" }, saved: integer });
const contracts: Record<string, Contract> = {
  "GET /health": {
    title: "Periksa koneksi SQLite",
    result: object({
      status: { ...text, example: "ok" },
      revision: { type: ["string", "null"] },
    }),
  },
  "POST /auth/sign-in/email": {
    title: "Masuk dengan akun pegawai",
    body: object({ email: { ...text, format: "email" }, password }),
    note: "Simpan cookie sesi dari respons melalui pengelola cookie klien.",
  },
  "GET /staff/me": {
    title: "Baca profil pegawai aktif",
    result: object({ id: text, name: text, role: text, position: text }),
  },
  "GET /academics/assignments": {
    title: "Daftar penilaian",
    query: { scheduleId: text },
    result: object({ data: list({ type: "object" }) }),
  },
  "GET /schedules/{id}/assignments": {
    title: "Daftar penilaian per jadwal",
    result: list({ type: "object" }),
  },
  "POST /academics/assignments": {
    title: "Buat penilaian",
    code: 201,
    body: object({ ...taskFields, scheduleId: text }),
    result: object({ data: { type: "object" } }),
  },
  "POST /schedules/{id}/assignments": {
    title: "Buat penilaian per jadwal",
    code: 201,
    body: object(taskFields),
  },
  "GET /academics/grades/{assignmentId}": {
    title: "Nilai dan daftar santri",
    result: object({
      data: list({ type: "object" }),
      students: list({ type: "object" }),
    }),
  },
  "GET /assignments/{id}/grades": {
    title: "Nilai penilaian",
    result: list({ type: "object" }),
  },
  "POST /academics/grades/batch": {
    title: "Simpan nilai kelas",
    body: object({ assignmentId: text, grades }),
    result: saved,
    errors: [409],
  },
  "POST /assignments/{id}/grades": {
    title: "Simpan nilai per penilaian",
    body: object({ grades }),
    result: saved,
    errors: [409],
  },
  "GET /teachers": { title: "Daftar pegawai per unit", query: { unit: text } },
  "POST /schedules": {
    title: "Tambah jadwal",
    body: lesson,
    note: "Sesi reguler berdurasi 60 menit dan 1 JP.",
  },
  "POST /schedules/bulk": {
    title: "Impor jadwal",
    body: { ...list(lesson), minItems: 1, maxItems: 1000 },
    errors: [409],
  },
  "GET /students/{studentId}/attendances": {
    title: "Presensi anak per bulan",
    query: {
      month: { ...text, example: "2026-11" },
      format: choices("reviewed"),
    },
  },
  "GET /students/{studentId}/notes": {
    title: "Buku penghubung",
    query: { page: integer, type: text },
  },
  "GET /payments": {
    title: "Tagihan anak yang terhubung",
    result: object({
      data: list(
        object({
          id: text,
          studentId: text,
          billingMonth: text,
          amount: integer,
          status: text,
        }),
      ),
    }),
  },
  "GET /exam-sessions": {
    title: "Sesi ujian",
    query: { eventId: text, date, unit: text, teacherId: text },
  },
  "GET /exam-events": {
    title: "Daftar ujian",
    query: { unit: text, status: text },
  },
  "GET /audit-logs": { title: "Riwayat aktivitas", query: { limit: integer } },
  "POST /notes": {
    title: "Tambahkan catatan santri",
    code: 201,
    result: object({ data: { type: "object" } }),
  },
  "PUT /finance/spp/{id}": {
    title: "Ubah tagihan belum lunas",
    body: object({ billingMonth: text, amount: integer }),
    errors: [409],
  },
  "GET /finance/categories": {
    title: "Kategori kas",
    result: list(object({ id: integer, name: text, type: text })),
  },
  "GET /schedules": {
    query: { teacherId: text, unit: text, scheduleType: text },
    title: "Jadwal mengajar",
    result: list(
      object({
        id: text,
        teacherId: text,
        subject: text,
        className: text,
        unit: text,
        startTime: text,
        endTime: text,
      }),
    ),
  },
  "GET /attendances": {
    title: "Riwayat presensi",
    query: { teacherId: text, unit: text },
    result: list(object({ id: text, teacherId: text, date, status: text })),
  },
  "POST /attendances": {
    title: "Catat presensi mengajar",
    note: "Untuk absen mandiri gunakan HADIR_JURNAL_KOSONG dan kirim lokasi. Server memakai waktu WIB dan memeriksa penugasan serta radius.",
    body: object(
      {
        scheduleId: text,
        date,
        status: { ...text, example: "HADIR_JURNAL_KOSONG" },
        location: object(gps),
        notes: text,
      },
      ["scheduleId", "date", "status"],
    ),
    result: object({
      id: { ...text, example: "demo-01" },
      scheduleId: text,
      actualTeacherId: text,
      date,
      status: text,
    }),
    errors: [404, 409, 422, 503],
  },
  "GET /journals/student-roster/{attendanceId}": {
    title: "Daftar santri untuk jurnal",
    result: object({
      data: list({ type: "object" }),
      recorded: { type: "boolean" },
    }),
    errors: [404, 409],
  },
  "POST /journals": {
    title: "Simpan materi dan kehadiran santri",
    note: "Gunakan ID presensi yang sudah tersimpan. Cocokkan seluruh anggota kelas sebelum menyimpan.",
    body: object(
      {
        attendanceId: text,
        scheduleId: text,
        date,
        topic: { ...text, minLength: 1, maxLength: 500 },
        learningObjectives: text,
        classNotes: text,
        assignmentGiven: text,
        studentAttendanceReviewed: { type: "boolean" },
        studentAttendancesList: list(
          object({
            studentId: text,
            status: choices("HADIR", "SAKIT", "IZIN", "ALPA"),
          }),
        ),
        studentAttendance: object({
          totalStudents: integer,
          presentCount: integer,
          sickCount: integer,
          permittedCount: integer,
          absentCount: integer,
        }),
      },
      ["attendanceId", "topic"],
    ),
    result: object({ id: text, attendanceId: text, topic: text }),
    errors: [409, 503],
  },
  "GET /reports/teaching": {
    title: "Laporan KBM per bulan",
    query: {
      month: { ...text, example: "2026-11" },
      unit: choices("SMP", "MA", "PESANTREN", "ALL"),
      scheduleMetrics: { type: "boolean" },
      includeLegacy: { type: "boolean" },
    },
    required: ["month"],
  },
  "GET /tahfidz/payroll": {
    query: {
      bulan: { ...integer, minimum: 1, maximum: 12 },
      tahun: integer,
      view: choices("finance"),
    },
    required: ["bulan", "tahun"],
    errors: [503],
    title: "Rekap honor Tahfidz dari HRIS",
    note: "Kunci integrasi hanya dikirim antarserver.",
  },
  "GET /payroll": {
    title: "Rekap kafa’ah sesuai akses",
    query: { period: { ...text, example: "November 2026" } },
  },
  "GET /portal-auth/options": {
    title: "Periksa ketersediaan Google",
    result: object({ google: { type: "boolean" } }),
  },
  "POST /portal-auth/sign-in/email": {
    title: "Masuk sebagai wali",
    body: object({ email: { ...text, format: "email" }, password }),
  },
  "POST /portal-auth/sign-up/email": {
    title: "Daftar akun wali",
    body: object({ email: { ...text, format: "email" }, name: text, password }),
  },
  "POST /portal-auth/sign-in/social": {
    title: "Masuk melalui Google jika aktif",
    body: object({ provider: choices("google"), callbackURL: text }, [
      "provider",
    ]),
  },
  "GET /parents/{userId}/students": {
    title: "Daftar anak yang terhubung",
    result: object({ data: list({ type: "object" }) }),
  },
  "POST /portal/link-student": {
    code: 202,
    title: "Ajukan pengaitan santri ke TU",
    body: object({ nis: { ...text, maxLength: 40 } }),
    note: "Pengajuan tidak langsung memberi akses.",
  },
  "PUT /portal/family-profile": {
    title: "Perbarui kontak keluarga",
    body: {
      ...object(
        {
          phone: { ...text, maxLength: 50 },
          address: { ...text, maxLength: 1000 },
        },
        [],
      ),
      minProperties: 1,
      additionalProperties: false,
    },
    errors: [428],
    result: object({ success: { type: "boolean" } }),
  },
  "PUT /portal/family-profile/private": {
    title: "Perbarui data privat yang berubah",
    note: "Memerlukan sesi wali baru, relasi yang diverifikasi TU dan origin Portal. Gunakan data uji saja.",
    body: {
      ...object(
        {
          nik: { ...text, maxLength: 16 },
          kkNumber: { ...text, maxLength: 16 },
          job: text,
          income: text,
          vehicle: text,
          homeOwnership: text,
          scholarshipType: text,
          documents: {
            ...object(
              {
                ktp: documentImage,
                kk: documentImage,
                beasiswa: documentImage,
              },
              [],
            ),
            additionalProperties: false,
          },
        },
        [],
      ),
      minProperties: 1,
      additionalProperties: false,
    },
    errors: [428],
    result: object({ success: { type: "boolean" } }),
  },
  "GET /portal/family-profile": {
    title: "Baca kontak keluarga",
    result: object({
      data: object(
        {
          phone: { type: ["string", "null"] },
          address: { type: ["string", "null"] },
        },
        [],
      ),
    }),
    errors: [428],
  },
  "GET /portal/family-profile/state": {
    title: "Masa akses profil",
    result: object({ suffix: { type: ["string", "null"] }, expiresIn: number }),
  },
  "GET /portal/family-profile/documents/{kind}": {
    title: "Buka satu dokumen privat",
    result: object({ data: text }),
    errors: [404, 428],
  },
  "GET /portal/family-profile/private": {
    title: "Baca data privat setelah login baru",
    errors: [428],
  },
  "POST /parent-feedbacks": {
    title: "Kirim masukan wali",
    body: object(
      {
        studentId: text,
        category: text,
        message: { ...text, maxLength: 4000 },
      },
      ["message"],
    ),
  },
  "POST /students/{studentId}/payments/{payId}/upload": {
    title: "Kirim bukti pembayaran",
    body: object({
      receiptUrl: {
        ...text,
        description: "Data URL gambar JPEG, PNG, WebP atau BAYAR_CASH",
      },
    }),
  },
  "GET /finance/me": {
    title: "Periksa peran keuangan",
    result: object({ role: choices("ADMIN", "KEUANGAN") }),
  },
  "GET /finance/trend": {
    title: "Tren kas enam bulan",
    query: { month: { ...text, example: "2026-11" } },
    required: ["month"],
    result: {
      ...list(
        object({
          month: text,
          income: integer,
          expense: integer,
          balance: integer,
        }),
      ),
      minItems: 6,
      maxItems: 6,
      example: ["06", "07", "08", "09", "10", "11"].map((m) => ({
        month: "2026-" + m,
        income: 150000,
        expense: 50000,
        balance: 100000,
      })),
    },
  },
  "GET /finance/summary": {
    title: "Ringkasan kas",
    query: { month: text },
    result: object({ income: integer, expense: integer, balance: integer }),
  },
  "GET /finance/transactions": {
    title: "Jurnal kas",
    query: { month: text },
    result: list({ type: "object" }),
  },
  "POST /finance/categories": {
    title: "Buat kategori kas",
    body: object({ name: text, type: choices("INCOME", "EXPENSE") }),
  },
  "POST /finance/transactions": {
    title: "Catat transaksi",
    body: object(
      {
        date,
        description: text,
        amount: { ...integer, minimum: 1 },
        categoryId: integer,
        categoryName: text,
        type: choices("INCOME", "EXPENSE"),
      },
      ["date", "description", "amount"],
    ),
    note: "Pilih categoryId atau nama dan jenis kategori sesuai transaksi.",
  },
  "GET /finance/spp/pending": {
    title: "Antrean verifikasi SPP",
    query: {
      month: text,
      status: choices("ALL", "BELUM_LUNAS", "MENUNGGU_VERIFIKASI", "LUNAS"),
    },
    result: list({ type: "object" }),
  },
  "POST /finance/spp/bulk-generate": {
    title: "Terbitkan tagihan bulanan",
    body: object({ billingMonth: text, amount: integer }),
  },
  "POST /finance/spp/verify/{id}": {
    title: "Verifikasi bukti dan catat pemasukan",
    errors: [404, 409],
    note: "Jika terjadi konflik, periksa kembali tagihan dan jurnal kas.",
  },
};
contracts["PUT /finance/transactions/{id}"] = {
  ...contracts["POST /finance/transactions"],
  title: "Ubah transaksi manual",
};
const access = {
  public: "Akses awal atau pemeriksaan sesi",
  staff: "Pegawai aktif sesuai penugasan",
  admin: "Administrator HRIS",
  badal: "Pengelola badal sesuai unit",
  notes: "Petugas buku penghubung",
  wali: "Wali terautentikasi sesuai relasi santri",
  finance: "ADMIN atau KEUANGAN. Penulisan kas memerlukan Origin tepercaya.",
  internal:
    "Rute operasional lama. Otorisasi perlu diverifikasi sebelum digunakan pada aplikasi mobile.",
};
const cookie = (prefix: string) => ({
  type: "apiKey",
  in: "cookie",
  name:
    (process.env.NODE_ENV === "production" ? "__Secure-" : "") +
    prefix +
    ".session_token",
  description:
    "Cookie Better Auth. Pada HTTPS nama cookie dapat memakai awalan __Secure-.",
});
const schemes = { Staff: cookie("better-auth"), Guardian: cookie("bqa-wali") };
const titles = {
  hris: "HRIS",
  portal: "Portal Santri dan Wali",
  keuangan: "Keuangan",
};

const errors: Record<number, string> = {
  400: "Masukan tidak valid",
  401: "Autentikasi diperlukan atau sesi berakhir",
  403: "Hak akses tidak cukup",
  404: "Data tidak ditemukan",
  409: "Konflik dengan data tersimpan",
  422: "Data tidak memenuhi aturan layanan",
  428: "Silakan masuk kembali",
  429: "Terlalu banyak permintaan",
  503: "Layanan belum tersedia",
};
const verbs: Record<string, string> = {
  GET: "Baca",
  POST: "Proses",
  PATCH: "Perbarui",
  PUT: "Simpan",
  DELETE: "Hapus",
};
const json = (schema: Schema) => ({ "application/json": { schema } });

function build(name: keyof typeof routes) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [method, path, role, tag] of routes[name]) {
    const key = method + " " + path;
    const contract: Contract =
      name === "keuangan" && key === "GET /payroll"
        ? {
            title: "Rekap gaji dan honor Tahfidz",
            query: {
              view: choices("finance"),
              period: { ...text, example: "November 2026" },
            },
            required: ["view", "period"],
          }
        : (contracts[key] ?? {});
    const parameters: Schema[] = Array.from(
      path.matchAll(/\{(\w+)\}/g),
      ([, field]) => ({
        name: field,
        in: "path",
        required: true,
        schema: field === "kind" ? choices("ktp", "kk", "beasiswa") : text,
      }),
    );
    for (const [field, schema] of Object.entries(contract.query ?? {})) {
      parameters.push({
        name: field,
        in: "query",
        required: contract.required?.includes(field) ?? false,
        schema,
      });
    }
    const status = contract.code ?? (key === "POST /notes" ? 201 : 200);
    const responses: Record<string, Schema> = {
      [status]: {
        description: "Berhasil",
        ...(contract.result && { content: json(contract.result) }),
      },
    };
    for (const code of [400, 401, 403, ...(contract.errors ?? [])]) {
      responses[code] = {
        description: errors[code],
        content: json({
          ...object({ error: text }, []),
          example: { error: errors[code] },
        }),
      };
    }
    const security =
      role === "internal"
        ? undefined
        : role === "public"
          ? []
          : role === "wali"
            ? [{ Guardian: [] }]
            : [{ Staff: [] }];
    const operation = {
      tags: [tag],
      operationId:
        name +
        "_" +
        method.toLowerCase() +
        path.replace(/[{}]/g, "").replace(/[^a-zA-Z0-9]+/g, "_"),
      summary:
        contract.title ??
        verbs[method] + " " + path.slice(1).replace(/[-/]/g, " "),
      description: [
        access[role],
        contract.note,
        !contracts[key] && "Inventaris rute. Detail payload belum dimodelkan.",
      ]
        .filter(Boolean)
        .join(" · "),
      security,
      parameters,
      responses,
      ...(contract.body && {
        requestBody: { required: true, content: json(contract.body) },
      }),
    };
    (paths["/api" + path] ??= {})[method.toLowerCase()] = operation;
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "BQA · " + titles[name],
      version: "1.0.0",
      description:
        "Referensi internal. Contoh sintetis. Skema mencakup bidang utama dan belum mencakup semua variasi respons. Hak akses API tetap diperiksa oleh layanan terkait.",
    },
    servers: [{ url: "/" }],
    paths,
    components: {
      securitySchemes:
        name === "portal"
          ? { Guardian: schemes.Guardian }
          : { Staff: schemes.Staff },
    },
  };
}

export const documents = {
  hris: () => build("hris"),
  portal: () => build("portal"),
  keuangan: () => build("keuangan"),
};
