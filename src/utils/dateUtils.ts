import type { DateOverrides } from '../types/attendance';

/** Returns local calendar date as YYYY-MM-DD without UTC timezone shift */
export function getLocalDateStr(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Default rule: Monday–Saturday are working days; only Sunday (0) is a holiday */
export function isDefaultWorkingDay(dateStr: string): boolean {
  const day = parseLocalDate(dateStr).getDay();
  return day !== 0;
}

export function isWorkingDay(dateStr: string, overrides: DateOverrides): boolean {
  const override = overrides[dateStr];
  if (override === 'working') return true;
  if (override === 'holiday') return false;
  return isDefaultWorkingDay(dateStr);
}

export interface MonthDayInfo {
  dateStr: string;
  dayOfMonth: number;
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  isWorking: boolean;
  isDefaultWorking: boolean;
  isOverridden: boolean;
}

export function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function getMonthDays(
  year: number,
  monthIndex0: number,
  overrides: DateOverrides
): MonthDayInfo[] {
  const totalDays = getDaysInMonth(year, monthIndex0);
  const days: MonthDayInfo[] = [];

  for (let d = 1; d <= totalDays; d++) {
    const dateObj = new Date(year, monthIndex0, d);
    const dateStr = getLocalDateStr(dateObj);
    const defaultWorking = isDefaultWorkingDay(dateStr);
    const working = isWorkingDay(dateStr, overrides);
    days.push({
      dateStr,
      dayOfMonth: d,
      dayOfWeek: dateObj.getDay(),
      isWorking: working,
      isDefaultWorking: defaultWorking,
      isOverridden: overrides[dateStr] !== undefined,
    });
  }

  return days;
}

export function getMonthPrefix(year: number, monthIndex0: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
}

export function formatTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateReadable(dateStr: string): string {
  const date = parseLocalDate(dateStr);
  return date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
