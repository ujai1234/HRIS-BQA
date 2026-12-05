import { useEffect, useState } from 'react';
import type { AttendanceRecord, BadalAssignment, ClassSchedule, ExamEvent, ExamSession } from '../types';
import type { KepsekSnapshot, KepsekUnit } from '../lib/kepsek-dashboard';

const EMPTY: KepsekSnapshot = { schedules: [], attendances: [], badalAssignments: [] };

async function list<T>(endpoint: string, unit: KepsekUnit, signal: AbortSignal, date?: string): Promise<T[]> {
  const query = new URLSearchParams();
  if (unit !== 'ALL') query.set('unit', unit);
  if (date) query.set('date', date);
  const response = await fetch(`/api/${endpoint}?${query}`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Data tidak tersedia');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Format data tidak tersedia');
  return rows;
}

export function useKepsekDashboardData(unit: KepsekUnit, revision: number) {
  const [status, setStatus] = useState<{ unit: KepsekUnit; revision: number; data?: KepsekSnapshot; at?: Date; failed?: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      list<ClassSchedule>('schedules', unit, signal),
      list<AttendanceRecord>('attendances', unit, signal),
      list<BadalAssignment>('badal', unit, signal),
    ]).then(([schedules, attendances, badalAssignments]) => {
      if (!signal.aborted) setStatus({ unit, revision, at: new Date(), data: { schedules, attendances, badalAssignments } });
    }).catch(() => {
      if (!signal.aborted) setStatus({ unit, revision, failed: true });
    });
    return () => controller.abort();
  }, [unit, revision]);
  const current = status?.unit === unit && status?.revision === revision ? status : undefined;
  return { data: current?.data ?? EMPTY, at: current?.at, failed: Boolean(current?.failed), loading: !current };
}

export function useKepsekExamData(unit: KepsekUnit, revision: number, date: string, enabled: boolean) {
  const [status, setStatus] = useState<{ key: string; events?: ExamEvent[]; sessions?: ExamSession[]; failed?: boolean }>();
  const key = `${unit}:${revision}:${date}`;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      list<ExamEvent>('exam-events', unit, signal),
      list<ExamSession>('exam-sessions', unit, signal, date),
    ]).then(([events, sessions]) => {
      if (!signal.aborted) setStatus({ key, events, sessions });
    }).catch(() => {
      if (!signal.aborted) setStatus({ key, failed: true });
    });
    return () => controller.abort();
  }, [enabled, unit, date, key]);
  const current = status?.key === key ? status : undefined;
  return { events: current?.events ?? [], sessions: current?.sessions ?? [], failed: Boolean(current?.failed), loading: !current };
}
