# Kamus data · HRIS-BQA

[Kembali ke README](../../README.md) · [Skema HRIS](../../src/db/schema.ts)

37 tabel dalam cakupan dokumentasi ini. Tipe dan kewajiban nilai mengikuti deklarasi Drizzle. PK adalah identitas baris. UK adalah keunikan satu kolom. Indeks gabungan dicantumkan terpisah. Kolom yang menerima NULL masih dapat diwajibkan oleh API pada kondisi tertentu.

**Cara membaca.** PK = kunci utama, UK = unik, FK = referensi Drizzle. Tanda ? berarti boleh NULL. Lingkaran berarti nol, garis tegak berarti satu dan kaki bercabang berarti banyak. Garis putus-putus berwarna emas perlu dibaca bersama kolom Dasar. LOG adalah kaitan logis tanpa FK di model. ORM berarti referensi di Drizzle yang tidak tercantum dalam CREATE TABLE awal HRIS. DDL berarti referensi SQL awal yang tidak tertulis sebagai FK di Drizzle. Struktur aktual instalasi lama dapat berbeda.

[academic_settings](#academic_settings) · [account](#account) · [assignments](#assignments) · [attendances](#attendances) · [audit_logs](#audit_logs) · [badal_assignments](#badal_assignments) · [curriculums](#curriculums) · [exam_events](#exam_events) · [exam_proctors](#exam_proctors) · [exam_reports](#exam_reports) · [exam_sessions](#exam_sessions) · [finance_categories](#finance_categories) · [finance_transactions](#finance_transactions) · [geofence_settings](#geofence_settings) · [journal_attendance_reviews](#journal_attendance_reviews) · [journals](#journals) · [kitchen_menus](#kitchen_menus) · [learning_need_requests](#learning_need_requests) · [parent_feedbacks](#parent_feedbacks) · [parents](#parents) · [payments](#payments) · [portal_session](#portal_session) · [schedules](#schedules) · [session](#session) · [staff_assignments](#staff_assignments) · [staff_expenses](#staff_expenses) · [staff_tasks](#staff_tasks) · [student_attendances](#student_attendances) · [student_contact_notes](#student_contact_notes) · [student_grades](#student_grades) · [student_parents](#student_parents) · [students](#students) · [tahfidz_evaluations](#tahfidz_evaluations) · [tahfidz_tasmi](#tahfidz_tasmi) · [teachers](#teachers) · [user](#user) · [verification](#verification)

## academic_settings

Pengaturan periode akademik.

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `smp_mode` | TEXT | Tidak | — |
| `ma_mode` | TEXT | Tidak | — |
| `pesantren_mode` | TEXT | Tidak | — |
| `updated_at` | INTEGER | Tidak | — |
| `updated_by` | TEXT | Ya | — |

## account

[Akun dan sesi](auth.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `account_id` | TEXT | Tidak | — |
| `provider_id` | TEXT | Tidak | — |
| `user_id` | TEXT | Tidak | FK → `user.id` |
| `access_token` | TEXT | Ya | — |
| `refresh_token` | TEXT | Ya | — |
| `id_token` | TEXT | Ya | — |
| `access_token_expires_at` | INTEGER | Ya | — |
| `refresh_token_expires_at` | INTEGER | Ya | — |
| `scope` | TEXT | Ya | — |
| `password` | TEXT | Ya | — |
| `issuer` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |
| `updated_at` | INTEGER | Tidak | — |

## assignments

[Rencana pembelajaran](kurikulum.svg) · [Penilaian dan tugas](nilai.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `schedule_id` | TEXT | Tidak | ORM → `schedules.id` |
| `title` | TEXT | Tidak | — |
| `deadline` | TEXT | Tidak | — |
| `created_at` | INTEGER | Tidak | — |

## attendances

[Jadwal dan presensi](kbm.svg) · [Jurnal dan pemeriksaan](journal.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `schedule_id` | TEXT | Ya | DDL → `schedules.id` |
| `teacher_id` | TEXT | Tidak | FK → `teachers.id` |
| `actual_teacher_id` | TEXT | Tidak | FK → `teachers.id` |
| `is_badal` | INTEGER | Tidak | — |
| `date` | TEXT | Tidak | — |
| `clock_in_time` | TEXT | Ya | — |
| `late_minutes` | INTEGER | Tidak | — |
| `late_category` | TEXT | Tidak | — |
| `late_penalty` | INTEGER | Tidak | — |
| `status` | TEXT | Tidak | — |
| `notes` | TEXT | Ya | — |
| `attendance_type` | TEXT | Tidak | — |
| `exam_session_id` | TEXT | Ya | — |
| `exam_proctor_id` | TEXT | Ya | — |
| `recorded_by_teacher_id` | TEXT | Ya | — |

## audit_logs

Jejak aktivitas HRIS.

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `user_id` | TEXT | Tidak | — |
| `user_name` | TEXT | Tidak | — |
| `user_role` | TEXT | Tidak | — |
| `action` | TEXT | Tidak | — |
| `category` | TEXT | Tidak | — |
| `details` | TEXT | Tidak | — |
| `severity` | TEXT | Tidak | — |
| `ip_address` | TEXT | Ya | — |
| `timestamp` | TEXT | Tidak | — |

## badal_assignments

[Pergantian pengajar](badal.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `date` | TEXT | Tidak | — |
| `schedule_id` | TEXT | Tidak | FK → `schedules.id` |
| `original_teacher_id` | TEXT | Tidak | FK → `teachers.id` |
| `badal_teacher_id` | TEXT | Ya | LOG → `teachers.id` |
| `reason` | TEXT | Tidak | — |
| `status` | TEXT | Tidak | — |
| `notes` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## curriculums

[Rencana pembelajaran](kurikulum.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `schedule_id` | TEXT | Tidak | ORM → `schedules.id` |
| `title` | TEXT | Tidak | — |
| `description` | TEXT | Ya | — |
| `week_number` | INTEGER | Tidak | — |
| `created_at` | INTEGER | Tidak | — |

## exam_events

[Periode dan sesi ujian](exam.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `title` | TEXT | Tidak | — |
| `type` | TEXT | Tidak | — |
| `unit` | TEXT | Tidak | — |
| `start_date` | TEXT | Tidak | — |
| `end_date` | TEXT | Tidak | — |
| `status` | TEXT | Tidak | — |
| `default_session_rate` | INTEGER | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## exam_proctors

[Periode dan sesi ujian](exam.svg) · [Pengawas dan laporan ujian](proctor.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `session_id` | TEXT | Tidak | FK → `exam_sessions.id` |
| `teacher_id` | TEXT | Tidak | FK → `teachers.id` |
| `role` | TEXT | Tidak | — |
| `status` | TEXT | Tidak | — |
| `replacement_teacher_id` | TEXT | Ya | FK → `teachers.id` |
| `badal_reason` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## exam_reports

[Pengawas dan laporan ujian](proctor.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `attendance_id` | TEXT | Tidak | FK → `attendances.id` |
| `session_id` | TEXT | Tidak | FK → `exam_sessions.id` |
| `proctor_id` | TEXT | Ya | FK → `exam_proctors.id` |
| `total_santri` | INTEGER | Tidak | — |
| `present_count` | INTEGER | Tidak | — |
| `absent_count` | INTEGER | Tidak | — |
| `sick_count` | INTEGER | Tidak | — |
| `permit_count` | INTEGER | Tidak | — |
| `violation_notes` | TEXT | Ya | — |
| `handover_confirmed` | INTEGER | Tidak | — |
| `submitted_at` | INTEGER | Tidak | — |

## exam_sessions

[Periode dan sesi ujian](exam.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `event_id` | TEXT | Tidak | FK → `exam_events.id` |
| `date` | TEXT | Tidak | — |
| `day_of_week` | TEXT | Tidak | — |
| `session_name` | TEXT | Tidak | — |
| `start_time` | TEXT | Tidak | — |
| `end_time` | TEXT | Tidak | — |
| `duration_minutes` | INTEGER | Tidak | — |
| `subject` | TEXT | Tidak | — |
| `target_class` | TEXT | Tidak | — |
| `room_name` | TEXT | Tidak | — |
| `custom_rate` | INTEGER | Ya | — |

## finance_categories

[Jurnal transaksi](kas.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | INTEGER | Tidak | PK |
| `name` | TEXT | Tidak | — |
| `type` | TEXT | Tidak | — |

## finance_transactions

[Rekonsiliasi SPP](bayar.svg) · [Jurnal transaksi](kas.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | INTEGER | Tidak | PK |
| `category_id` | INTEGER | Ya | FK → `finance_categories.id` |
| `amount` | INTEGER | Tidak | — |
| `date` | TEXT | Tidak | — |
| `description` | TEXT | Ya | — |
| `reference_type` | TEXT | Ya | — |
| `reference_id` | TEXT | Ya | LOG → `payments.id` hanya untuk pemasukan SPP bertipe SANTRI |
| `created_at` | INTEGER | Tidak | — |

## geofence_settings

Konfigurasi lokasi dan radius presensi.

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `name` | TEXT | Tidak | — |
| `latitude` | REAL | Tidak | — |
| `longitude` | REAL | Tidak | — |
| `radius_meters` | INTEGER | Tidak | — |
| `strict_mode` | INTEGER | Tidak | — |
| `enable_mock_bypass` | INTEGER | Tidak | — |
| `address_notes` | TEXT | Ya | — |
| `updated_at` | INTEGER | Tidak | — |
| `updated_by` | TEXT | Ya | — |

## journal_attendance_reviews

[Jurnal dan pemeriksaan](journal.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `journal_id` | TEXT | Tidak | PK · FK → `journals.id` · ON DELETE CASCADE |
| `reviewed_at` | INTEGER | Tidak | — |
| `reviewer_id` | TEXT | Tidak | — |

## journals

[Jurnal dan pemeriksaan](journal.svg) · [Kehadiran santri](kelas.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `attendance_id` | TEXT | Tidak | FK → `attendances.id` |
| `schedule_id` | TEXT | Tidak | FK → `schedules.id` |
| `date` | TEXT | Tidak | — |
| `teacher_id` | TEXT | Tidak | FK → `teachers.id` |
| `topic` | TEXT | Tidak | — |
| `learning_objectives` | TEXT | Ya | — |
| `class_notes` | TEXT | Ya | — |
| `total_students` | INTEGER | Tidak | — |
| `present_count` | INTEGER | Tidak | — |
| `sick_count` | INTEGER | Tidak | — |
| `permitted_count` | INTEGER | Tidak | — |
| `absent_count` | INTEGER | Tidak | — |
| `assignment_given` | TEXT | Ya | — |
| `recorded_by_teacher_id` | TEXT | Ya | — |
| `filled_at` | INTEGER | Tidak | — |

## kitchen_menus

[Menu harian](dapur.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `staff_id` | TEXT | Tidak | FK → `teachers.id` · ON DELETE CASCADE |
| `staff_name` | TEXT | Tidak | — |
| `date` | TEXT | Tidak | — |
| `menu_today` | TEXT | Tidak | — |
| `menu_tomorrow` | TEXT | Tidak | — |
| `updated_at` | TEXT | Tidak | — |

Indeks unik pada `staff_id, date`.

## learning_need_requests

[Kebutuhan dan belanja](belanja.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `teacher_id` | TEXT | Tidak | FK → `teachers.id` |
| `title` | TEXT | Tidak | — |
| `description` | TEXT | Tidak | — |
| `category` | TEXT | Tidak | — |
| `status` | TEXT | Tidak | — |
| `admin_comment` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |
| `updated_at` | INTEGER | Tidak | — |

## parent_feedbacks

[Masukan keluarga](feedback.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `parent_id` | TEXT | Tidak | ORM → `parents.id` |
| `student_id` | TEXT | Ya | ORM → `students.id` |
| `category` | TEXT | Tidak | — |
| `message` | TEXT | Tidak | — |
| `status` | TEXT | Tidak | — |
| `admin_response` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## parents

[Wali dan anak](family.svg) · [Masukan keluarga](feedback.svg) · [Sesi wali](portal.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `user_id` | TEXT | Tidak | LOG → `user.id` |
| `portal_link_nis` | TEXT | Ya | — |
| `nik` | TEXT | Ya | — |
| `kk_number` | TEXT | Ya | — |
| `phone` | TEXT | Ya | — |
| `address` | TEXT | Ya | — |
| `job` | TEXT | Ya | — |
| `income` | TEXT | Ya | — |
| `vehicle` | TEXT | Ya | — |
| `home_ownership` | TEXT | Ya | — |
| `ktp_url` | TEXT | Ya | — |
| `kk_url` | TEXT | Ya | — |
| `scholarship_doc_url` | TEXT | Ya | — |
| `scholarship_type` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## payments

[Tagihan dan bukti SPP](spp.svg) · [Rekonsiliasi SPP](bayar.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `student_id` | TEXT | Tidak | ORM → `students.id` |
| `billing_month` | TEXT | Tidak | — |
| `amount` | INTEGER | Tidak | — |
| `status` | TEXT | Tidak | — |
| `receipt_url` | TEXT | Ya | — |
| `payment_date` | TEXT | Ya | — |
| `recorded_by` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## portal_session

[Sesi wali](portal.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `expires_at` | INTEGER | Tidak | — |
| `token` | TEXT | Tidak | UK |
| `created_at` | INTEGER | Tidak | — |
| `updated_at` | INTEGER | Tidak | — |
| `ip_address` | TEXT | Ya | — |
| `user_agent` | TEXT | Ya | — |
| `user_id` | TEXT | Tidak | FK → `user.id` |

## schedules

[Jadwal dan presensi](kbm.svg) · [Pergantian pengajar](badal.svg) · [Rencana pembelajaran](kurikulum.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `teacher_id` | TEXT | Tidak | FK → `teachers.id` |
| `subject` | TEXT | Tidak | — |
| `class_name` | TEXT | Tidak | — |
| `unit` | TEXT | Tidak | — |
| `day_of_week` | TEXT | Tidak | — |
| `start_time` | TEXT | Tidak | — |
| `end_time` | TEXT | Tidak | — |
| `hours` | INTEGER | Tidak | — |
| `room` | TEXT | Tidak | — |
| `custom_rate` | INTEGER | Ya | — |
| `effective_from` | TEXT | Ya | — |
| `schedule_type` | TEXT | Tidak | — |

## session

[Akun dan sesi](auth.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `expires_at` | INTEGER | Tidak | — |
| `token` | TEXT | Tidak | UK |
| `created_at` | INTEGER | Tidak | — |
| `updated_at` | INTEGER | Tidak | — |
| `ip_address` | TEXT | Ya | — |
| `user_agent` | TEXT | Ya | — |
| `user_id` | TEXT | Tidak | FK → `user.id` |

## staff_assignments

[Tugas dan penempatan staf](staf.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `staff_id` | TEXT | Tidak | FK → `teachers.id` |
| `staff_name` | TEXT | Tidak | — |
| `category` | TEXT | Tidak | — |
| `title` | TEXT | Tidak | — |
| `description` | TEXT | Tidak | — |
| `priority` | TEXT | Tidak | — |
| `assigned_by` | TEXT | Tidak | — |
| `assigned_date` | TEXT | Tidak | — |
| `due_date` | TEXT | Ya | — |
| `status` | TEXT | Tidak | — |
| `completion_notes` | TEXT | Ya | — |
| `completed_at` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## staff_expenses

[Kebutuhan dan belanja](belanja.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `reporter_id` | TEXT | Tidak | FK → `teachers.id` |
| `reporter_name` | TEXT | Tidak | — |
| `date` | TEXT | Tidak | — |
| `category` | TEXT | Tidak | — |
| `description` | TEXT | Tidak | — |
| `amount` | INTEGER | Tidak | — |
| `status` | TEXT | Tidak | — |
| `receipt_url` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## staff_tasks

[Tugas dan penempatan staf](staf.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `staff_id` | TEXT | Tidak | FK → `teachers.id` |
| `staff_name` | TEXT | Tidak | — |
| `date` | TEXT | Tidak | — |
| `category` | TEXT | Tidak | — |
| `task_today` | TEXT | Tidak | — |
| `task_tomorrow` | TEXT | Tidak | — |
| `photo_url` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## student_attendances

[Kehadiran santri](kelas.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `student_id` | TEXT | Tidak | ORM → `students.id` |
| `journal_id` | TEXT | Tidak | ORM → `journals.id` |
| `status` | TEXT | Tidak | — |

## student_contact_notes

[Komunikasi keluarga](kontak.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `student_id` | TEXT | Tidak | ORM → `students.id` |
| `teacher_id` | TEXT | Tidak | ORM → `teachers.id` |
| `type` | TEXT | Tidak | — |
| `note` | TEXT | Tidak | — |
| `visibility` | TEXT | Tidak | — |
| `created_at` | INTEGER | Tidak | — |

## student_grades

[Penilaian dan tugas](nilai.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `student_id` | TEXT | Tidak | ORM → `students.id` |
| `assignment_id` | TEXT | Tidak | ORM → `assignments.id` |
| `score` | INTEGER | Tidak | — |
| `feedback` | TEXT | Ya | — |

## student_parents

[Wali dan anak](family.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `student_id` | TEXT | Tidak | ORM → `students.id` |
| `parent_id` | TEXT | Tidak | ORM → `parents.id` |
| `relation` | TEXT | Tidak | — |

## students

[Kehadiran santri](kelas.svg) · [Penilaian dan tugas](nilai.svg) · [Wali dan anak](family.svg) · [Komunikasi keluarga](kontak.svg) · [Masukan keluarga](feedback.svg) · [Tagihan dan bukti SPP](spp.svg) · [Evaluasi dan tasmi’](tah.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `nis` | TEXT | Tidak | UK |
| `nik` | TEXT | Ya | — |
| `kk_number` | TEXT | Ya | — |
| `name` | TEXT | Tidak | — |
| `gender` | TEXT | Tidak | — |
| `class_name` | TEXT | Tidak | — |
| `class_pesantren` | TEXT | Ya | — |
| `halqah` | TEXT | Ya | — |
| `tingkatan` | INTEGER | Ya | — |
| `jalur` | TEXT | Ya | — |
| `status` | TEXT | Tidak | — |
| `created_at` | INTEGER | Tidak | — |

## tahfidz_evaluations

[Evaluasi dan tasmi’](tah.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `student_id` | TEXT | Tidak | FK → `students.id` |
| `date` | TEXT | Tidak | — |
| `session` | TEXT | Tidak | — |
| `juz_completed` | INTEGER | Tidak | — |
| `status` | TEXT | Tidak | — |
| `notes` | TEXT | Ya | — |
| `teacher_name` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## tahfidz_tasmi

[Evaluasi dan tasmi’](tah.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `student_id` | TEXT | Tidak | FK → `students.id` |
| `date` | TEXT | Tidak | — |
| `type` | TEXT | Tidak | — |
| `score` | INTEGER | Tidak | — |
| `predicate` | TEXT | Tidak | — |
| `passed` | INTEGER | Tidak | — |
| `examiner_name` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |

## teachers

[Jadwal dan presensi](kbm.svg) · [Pergantian pengajar](badal.svg) · [Komunikasi keluarga](kontak.svg) · [Pengawas dan laporan ujian](proctor.svg) · [Tugas dan penempatan staf](staf.svg) · [Kebutuhan dan belanja](belanja.svg) · [Menu harian](dapur.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `nip` | TEXT | Tidak | — |
| `name` | TEXT | Tidak | — |
| `position` | TEXT | Tidak | — |
| `unit` | TEXT | Tidak | — |
| `base_salary` | INTEGER | Tidak | — |
| `hourly_rate` | INTEGER | Tidak | — |
| `daily_transport` | INTEGER | Tidak | — |
| `role` | TEXT | Tidak | — |
| `phone` | TEXT | Ya | — |
| `avatar_color` | TEXT | Ya | — |
| `avatar_url` | TEXT | Ya | — |
| `is_active` | INTEGER | Tidak | — |
| `username` | TEXT | Ya | UK |
| `password` | TEXT | Ya | — |
| `monthly_transport` | INTEGER | Ya | — |
| `monthly_meal_allowance` | INTEGER | Ya | — |

## user

[Akun dan sesi](auth.svg) · [Sesi wali](portal.svg)

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `name` | TEXT | Tidak | — |
| `email` | TEXT | Tidak | UK |
| `email_verified` | INTEGER | Tidak | — |
| `image` | TEXT | Ya | — |
| `created_at` | INTEGER | Tidak | — |
| `updated_at` | INTEGER | Tidak | — |
| `teacher_id` | TEXT | Ya | FK → `teachers.id` |

## verification

Verifikasi identitas dan masa berlaku.

| Kolom | SQLite | NULL | Kunci dan referensi |
|---|---|---|---|
| `id` | TEXT | Tidak | PK |
| `identifier` | TEXT | Tidak | — |
| `value` | TEXT | Tidak | — |
| `expires_at` | INTEGER | Tidak | — |
| `created_at` | INTEGER | Tidak | — |
| `updated_at` | INTEGER | Tidak | — |
