import { and, desc, eq, gte, lt } from 'drizzle-orm';
import { db } from '../db';
import { kitchenMenus } from '../db/schema';
import { isStaffDay, isStaffMonth, staffDivision } from './staff-report-filter';

export const canSubmitKitchenMenu = (role: string, position: string) => role === 'STAFF' && staffDivision(position) === 'DAPUR';
export function kitchenMenuValues(body: unknown) {
  if (typeof body !== 'object' || !body) return null;
  const { menuToday, menuTomorrow } = body as Record<string,unknown>;
  if (typeof menuToday !== 'string' || typeof menuTomorrow !== 'string') return null;
  const today = menuToday.trim(), tomorrow = menuTomorrow.trim();
  return (today || tomorrow) && today.length <= 3000 && tomorrow.length <= 3000 ? { menuToday: today, menuTomorrow: tomorrow } : null;
}
export function listKitchenMenus(month: string, day = '', staffId?: string) {
  if ((month && !isStaffMonth(month)) || (day && !isStaffDay(day))) throw new Error('Periode menu tidak valid');
  const conditions = [];
  if (staffId) conditions.push(eq(kitchenMenus.staffId, staffId));
  if (day) conditions.push(eq(kitchenMenus.date, day));
  else if (month) conditions.push(gte(kitchenMenus.date, month + '-01'), lt(kitchenMenus.date, month + '-32'));
  return db.select().from(kitchenMenus).where(and(...conditions)).orderBy(desc(kitchenMenus.date),desc(kitchenMenus.updatedAt)).all();
}
export function saveKitchenMenu(staff: { id:string; name:string }, date: string, menu: {menuToday:string;menuTomorrow:string}) {
  const values = { staffId: staff.id, staffName: staff.name, date, ...menu, updatedAt: new Date().toISOString() };
  return db.insert(kitchenMenus).values(values).onConflictDoUpdate({
    target:[kitchenMenus.staffId,kitchenMenus.date],
    set:{ staffName:values.staffName, ...menu, updatedAt:values.updatedAt },
  }).returning().get();
}
