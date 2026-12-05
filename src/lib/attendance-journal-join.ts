type JoinAttendance = { id: string; scheduleId: string | null; date: string; teacherId: string; actualTeacherId: string | null };
type JoinJournal = { attendanceId: string; scheduleId: string; date: string; teacherId: string };

/** Exact linkage first. A legacy fallback must match schedule, date and teacher
 * and must not steal a journal already linked to another attendance. */
export function makeAttendanceJournalLookup<T extends JoinJournal>(journals: T[], attendanceIds: ReadonlySet<string>) {
  const byId = new Map<string, T>();
  const legacy = new Map<string, T>();
  const key = (schedule: string, date: string, teacher: string) => JSON.stringify([schedule, date, teacher]);
  for (const journal of journals) {
    if (attendanceIds.has(journal.attendanceId)) {
      if (!byId.has(journal.attendanceId)) byId.set(journal.attendanceId, journal);
    } else {
      const lookup = key(journal.scheduleId, journal.date, journal.teacherId);
      if (!legacy.has(lookup)) legacy.set(lookup, journal);
    }
  }
  return (row: JoinAttendance) => {
    if (!row.scheduleId) return undefined;
    const journal = byId.get(row.id);
    return journal?.scheduleId === row.scheduleId && journal.date === row.date ? journal :
      legacy.get(key(row.scheduleId, row.date, row.actualTeacherId || row.teacherId));
  };
}
