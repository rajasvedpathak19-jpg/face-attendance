import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, WifiOff } from 'lucide-react';
import type { AttendanceRecord, DateOverrides } from '../types/attendance';
import {
  getLocalDateStr,
  getMonthDays,
  getMonthPrefix,
  MONTH_NAMES,
  WEEKDAY_SHORT,
} from '../utils/dateUtils';

interface WorkCalendarProps {
  dateOverrides: DateOverrides;
  attendanceRecords: AttendanceRecord[];
  isOnline: boolean;
  onToggleDate: (dateStr: string) => void;
  onResetMonthOverrides: (year: number, monthIndex0: number) => void;
}

export function WorkCalendar({
  dateOverrides,
  attendanceRecords,
  isOnline,
  onToggleDate,
  onResetMonthOverrides,
}: WorkCalendarProps) {
  const now = new Date();
  const todayStr = getLocalDateStr(now);

  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex0, setMonthIndex0] = useState(now.getMonth());

  const monthDays = useMemo(
    () => getMonthDays(year, monthIndex0, dateOverrides),
    [year, monthIndex0, dateOverrides]
  );

  const monthPrefix = getMonthPrefix(year, monthIndex0);

  const presentByDate = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rec of attendanceRecords) {
      if (rec.date.startsWith(monthPrefix)) {
        counts.set(rec.date, (counts.get(rec.date) ?? 0) + 1);
      }
    }
    return counts;
  }, [attendanceRecords, monthPrefix]);

  const stats = useMemo(() => {
    let working = 0;
    let holidays = 0;
    let overrides = 0;
    for (const day of monthDays) {
      if (day.isWorking) working++;
      else holidays++;
      if (day.isOverridden) overrides++;
    }
    return { working, holidays, overrides, total: monthDays.length };
  }, [monthDays]);

  const leadingBlanks = monthDays[0]?.dayOfWeek ?? 0;

  const handlePrevMonth = () => {
    if (monthIndex0 === 0) {
      setYear((y) => y - 1);
      setMonthIndex0(11);
    } else {
      setMonthIndex0((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (monthIndex0 === 11) {
      setYear((y) => y + 1);
      setMonthIndex0(0);
    } else {
      setMonthIndex0((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const current = new Date();
    setYear(current.getFullYear());
    setMonthIndex0(current.getMonth());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Working Days & Holidays
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Only Sundays are holidays by default. Click any date below to give a holiday or mark a working day.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.overrides > 0 && (
            <button
              type="button"
              onClick={() => onResetMonthOverrides(year, monthIndex0)}
              disabled={!isOnline}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Month Overrides ({stats.overrides})
            </button>
          )}
          <button
            type="button"
            onClick={handleJumpToday}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Current Month
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Offline mode: Calendar schedule is read-only. Connect to the internet to edit holiday or working day overrides.
          </span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Calendar Header & Month Stats */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-base font-semibold text-slate-900 min-w-[160px] text-center tabular-nums">
              {MONTH_NAMES[monthIndex0]} {year}
            </h2>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
            <span>
              Working Days:{' '}
              <strong className="font-semibold text-emerald-700">
                {stats.working}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Holidays:{' '}
              <strong className="font-semibold text-slate-900">
                {stats.holidays}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Calendar Days:{' '}
              <strong className="font-semibold text-slate-900">
                {stats.total}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Overrides:{' '}
              <strong className="font-semibold text-blue-700">
                {stats.overrides}
              </strong>
            </span>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80">
          {WEEKDAY_SHORT.map((dayName) => (
            <div
              key={dayName}
              className="py-2.5 px-3 text-xs font-medium text-slate-500 text-center"
            >
              {dayName}
            </div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
          {Array.from({ length: leadingBlanks }).map((_, idx) => (
            <div key={`blank-${idx}`} className="min-h-[88px] bg-slate-50/40" />
          ))}

          {monthDays.map((day) => {
            const isToday = day.dateStr === todayStr;
            const presentCount = presentByDate.get(day.dateStr) ?? 0;

            return (
              <button
                key={day.dateStr}
                type="button"
                disabled={!isOnline}
                onClick={() => onToggleDate(day.dateStr)}
                className={`min-h-[88px] p-2.5 text-left flex flex-col justify-between transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 disabled:cursor-default ${
                  day.isWorking
                    ? isOnline
                      ? 'bg-white hover:bg-slate-50'
                      : 'bg-white'
                    : isOnline
                      ? 'bg-slate-100/75 hover:bg-slate-100'
                      : 'bg-slate-100/75'
                }`}
              >
                <div className="flex items-center justify-between w-full gap-1">
                  <span
                    className={`text-sm font-semibold tabular-nums ${
                      isToday
                        ? 'text-blue-700 underline underline-offset-4'
                        : day.isWorking
                          ? 'text-slate-900'
                          : 'text-slate-500'
                    }`}
                  >
                    {day.dayOfMonth}
                  </span>

                  {day.isOverridden && (
                    <span className="text-[11px] font-medium text-blue-700">
                      Override
                    </span>
                  )}
                </div>

                <div className="space-y-0.5 mt-2">
                  <p
                    className={`text-xs font-medium ${
                      day.isWorking ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {day.isWorking ? 'Working' : 'Holiday'}
                  </p>
                  {presentCount > 0 && (
                    <p className="font-mono text-[11px] text-slate-600 tabular-nums">
                      {presentCount} present
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
