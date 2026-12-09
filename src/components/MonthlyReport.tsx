import { Fragment, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  ACADEMIC_YEARS,
  type AttendanceRecord,
  type DateOverrides,
  type Person,
  type YearFilter,
} from '../types/attendance';
import {
  formatDateReadable,
  formatTime,
  getMonthDays,
  getMonthPrefix,
  MONTH_NAMES,
} from '../utils/dateUtils';
import {
  MonthlyAttendanceChart,
  type StudentMonthlyRow,
} from './MonthlyAttendanceChart';
import { PersonAvatar } from './PersonAvatar';

interface MonthlyReportProps {
  people: Person[];
  attendanceRecords: AttendanceRecord[];
  dateOverrides: DateOverrides;
  selectedYear: YearFilter;
  isOnline: boolean;
  onSelectYear: (year: YearFilter) => void;
  onUpsertAttendanceRecord: (
    personId: string,
    dateStr: string,
    timeHHMM: string
  ) => void;
  onDeleteAttendanceRecord: (recordId: string) => void;
  onOpenAddPerson: () => void;
}

type SortField = 'name' | 'year' | 'present' | 'rate';

const YEAR_OPTIONS: YearFilter[] = ['All Years', ...ACADEMIC_YEARS];

function toHHMM(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function MonthlyReport({
  people,
  attendanceRecords,
  dateOverrides,
  selectedYear,
  isOnline,
  onSelectYear,
  onUpsertAttendanceRecord,
  onDeleteAttendanceRecord,
  onOpenAddPerson,
}: MonthlyReportProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex0, setMonthIndex0] = useState(now.getMonth());
  const [sortField, setSortField] = useState<SortField>('present');
  const [sortDesc, setSortDesc] = useState(true);
  const [expandedPersonId, setExpandedPersonId] = useState<string | null>(null);

  // Online attendance editor state inside expanded student panel
  const [editDateStr, setEditDateStr] = useState('');
  const [editTimeStr, setEditTimeStr] = useState('09:15');

  const monthDays = useMemo(
    () => getMonthDays(year, monthIndex0, dateOverrides),
    [year, monthIndex0, dateOverrides]
  );

  const workingDaysCount = useMemo(
    () => monthDays.filter((d) => d.isWorking).length,
    [monthDays]
  );

  const calendarDaysCount = monthDays.length;
  const monthPrefix = getMonthPrefix(year, monthIndex0);

  const countsByYear = useMemo(() => {
    const counts: Record<YearFilter, number> = {
      'All Years': people.length,
      'First Year': 0,
      'Second Year': 0,
      'Third Year': 0,
      'Fourth Year': 0,
    };
    for (const p of people) {
      counts[p.academicYear] = (counts[p.academicYear] ?? 0) + 1;
    }
    return counts;
  }, [people]);

  const scopedStudents = useMemo(() => {
    if (selectedYear === 'All Years') return people;
    return people.filter((p) => p.academicYear === selectedYear);
  }, [people, selectedYear]);

  const activePersonIds = useMemo(
    () => new Set(people.map((p) => p.id)),
    [people]
  );

  const monthRecords = useMemo(
    () =>
      attendanceRecords.filter(
        (r) => r.date.startsWith(monthPrefix) && activePersonIds.has(r.personId)
      ),
    [attendanceRecords, monthPrefix, activePersonIds]
  );

  const recordsByPerson = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const rec of monthRecords) {
      const existing = map.get(rec.personId);
      if (existing) existing.push(rec);
      else map.set(rec.personId, [rec]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.date.localeCompare(b.date));
    }
    return map;
  }, [monthRecords]);

  // Individual Progress rows for the selected year
  const individualRows = useMemo<StudentMonthlyRow[]>(() => {
    const rows: StudentMonthlyRow[] = scopedStudents.map((person) => {
      const personRecs = recordsByPerson.get(person.id) ?? [];
      const uniqueDates = new Set(personRecs.map((r) => r.date));
      const daysPresent = uniqueDates.size;

      const workingPct =
        workingDaysCount > 0 ? (daysPresent / workingDaysCount) * 100 : 0;
      const calendarPct =
        calendarDaysCount > 0 ? (daysPresent / calendarDaysCount) * 100 : 0;

      return {
        person,
        records: personRecs,
        daysPresent,
        workingPct,
        calendarPct,
      };
    });

    rows.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.person.name.localeCompare(b.person.name);
      } else if (sortField === 'year') {
        cmp =
          ACADEMIC_YEARS.indexOf(a.person.academicYear) -
          ACADEMIC_YEARS.indexOf(b.person.academicYear);
      } else if (sortField === 'present') {
        cmp = a.daysPresent - b.daysPresent;
      } else {
        cmp = a.workingPct - b.workingPct;
      }
      return sortDesc ? -cmp : cmp;
    });

    return rows;
  }, [
    scopedStudents,
    recordsByPerson,
    workingDaysCount,
    calendarDaysCount,
    sortField,
    sortDesc,
  ]);

  // Cohort / Overall Progress metrics for selected year
  const cohortSummary = useMemo(() => {
    const activeCount = scopedStudents.length;
    const totalPresentCount = individualRows.reduce(
      (sum, r) => sum + r.daysPresent,
      0
    );
    const avgDailyAttendance =
      workingDaysCount > 0 ? totalPresentCount / workingDaysCount : 0;
    const maxExpectedAttendances = activeCount * workingDaysCount;
    const overallPct =
      maxExpectedAttendances > 0
        ? (totalPresentCount / maxExpectedAttendances) * 100
        : 0;

    return {
      activeCount,
      totalPresentCount,
      avgDailyAttendance,
      maxExpectedAttendances,
      overallPct,
    };
  }, [scopedStudents.length, individualRows, workingDaysCount]);

  // Year-by-year summary cards when viewing All Years
  const yearBreakdown = useMemo(() => {
    return ACADEMIC_YEARS.map((yr) => {
      const students = people.filter((p) => p.academicYear === yr);
      let presentSum = 0;
      for (const s of students) {
        const recs = recordsByPerson.get(s.id) ?? [];
        presentSum += new Set(recs.map((r) => r.date)).size;
      }
      const maxExp = students.length * workingDaysCount;
      const pct = maxExp > 0 ? (presentSum / maxExp) * 100 : 0;
      return {
        year: yr,
        studentCount: students.length,
        presentSum,
        pct,
      };
    });
  }, [people, recordsByPerson, workingDaysCount]);

  const toggleStudentPanel = (personId: string | null) => {
    setExpandedPersonId(personId);
    if (personId) {
      const firstWorking = monthDays.find((d) => d.isWorking);
      setEditDateStr(firstWorking?.dateStr ?? monthDays[0]?.dateStr ?? '');
      setEditTimeStr('09:15');
    }
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc((d) => !d);
    } else {
      setSortField(field);
      setSortDesc(field !== 'name' && field !== 'year');
    }
  };

  const handlePrevMonth = () => {
    setExpandedPersonId(null);
    if (monthIndex0 === 0) {
      setYear((y) => y - 1);
      setMonthIndex0(11);
    } else {
      setMonthIndex0((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setExpandedPersonId(null);
    if (monthIndex0 === 11) {
      setYear((y) => y + 1);
      setMonthIndex0(0);
    } else {
      setMonthIndex0((m) => m + 1);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Student Name',
      'Roll No. / ID',
      'Academic Year',
      'Month',
      'Days Present',
      'Working Days in Month',
      'Calendar Days in Month',
      'Attendance % (Working Days)',
      'Attendance % (Calendar Days)',
    ];

    const lines = [header.join(',')];
    const monthLabel = `${MONTH_NAMES[monthIndex0]} ${year}`;

    for (const row of individualRows) {
      const cells = [
        `"${row.person.name.replace(/"/g, '""')}"`,
        `"${row.person.roleOrId.replace(/"/g, '""')}"`,
        `"${row.person.academicYear}"`,
        `"${monthLabel}"`,
        String(row.daysPresent),
        String(workingDaysCount),
        String(calendarDaysCount),
        `${row.workingPct.toFixed(1)}%`,
        `${row.calendarPct.toFixed(1)}%`,
      ];
      lines.push(cells.join(','));
    }

    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const yearSlug = selectedYear.toLowerCase().replace(/\s+/g, '-');
    a.download = `attendance-report-${yearSlug}-${monthPrefix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Month/Year Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Monthly Progress & Reports
          </h1>
          <p className="text-sm text-slate-600 mt-1 tabular-nums">
            {selectedYear} · {MONTH_NAMES[monthIndex0]} {year} ·{' '}
            {workingDaysCount} working days · {calendarDaysCount - workingDaysCount} holidays · {calendarDaysCount} calendar days
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center bg-white border border-slate-300 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              aria-label="Select month"
              value={monthIndex0}
              onChange={(e) => {
                setExpandedPersonId(null);
                setMonthIndex0(Number(e.target.value));
              }}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-transparent focus:outline-none"
            >
              {MONTH_NAMES.map((mName, idx) => (
                <option key={mName} value={idx}>
                  {mName}
                </option>
              ))}
            </select>
            <select
              aria-label="Select year"
              value={year}
              onChange={(e) => {
                setExpandedPersonId(null);
                setYear(Number(e.target.value));
              }}
              className="px-2 py-1.5 text-xs font-medium text-slate-900 bg-transparent border-l border-slate-200 focus:outline-none tabular-nums"
            >
              {Array.from({ length: 7 }).map((_, idx) => {
                const y = now.getFullYear() - 3 + idx;
                return (
                  <option key={y} value={y}>
                    {y}
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 border-l border-slate-200 transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={scopedStudents.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Academic Year Segmented Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {YEAR_OPTIONS.map((yr) => {
          const active = selectedYear === yr;
          return (
            <button
              key={yr}
              type="button"
              onClick={() => {
                setExpandedPersonId(null);
                onSelectYear(yr);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {yr} ({countsByYear[yr]})
            </button>
          );
        })}
      </div>

      {!isOnline && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Offline mode: Viewing cached monthly attendance graphs and summaries. Connect to the internet to add or edit attendance entries.
          </span>
        </div>
      )}

      {scopedStudents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-4">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            No students enrolled in {selectedYear}
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5 mb-6">
            Add students to {selectedYear === 'All Years' ? 'any academic year' : selectedYear} and record daily attendance to view monthly graphs and reports.
          </p>
          <button
            type="button"
            onClick={onOpenAddPerson}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      ) : (
        <>
          {/* Section A: Cohort / Department Summary Figures */}
          <section aria-labelledby="team-progress-heading" className="space-y-3">
            <h2
              id="team-progress-heading"
              className="text-base font-semibold text-slate-900"
            >
              {selectedYear === 'All Years'
                ? 'Department-Wide Progress'
                : `${selectedYear} Cohort Progress`}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
              <div className="p-5">
                <p className="text-xs font-medium text-slate-500">
                  Enrolled Students
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  {cohortSummary.activeCount}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {workingDaysCount} working / {calendarDaysCount} calendar days
                </p>
              </div>

              <div className="p-5">
                <p className="text-xs font-medium text-slate-500">
                  Total Present Count
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  {cohortSummary.totalPresentCount}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  Out of {cohortSummary.maxExpectedAttendances} expected student-days
                </p>
              </div>

              <div className="p-5">
                <p className="text-xs font-medium text-slate-500">
                  Average Daily Attendance
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  {cohortSummary.avgDailyAttendance.toFixed(1)}
                  <span className="text-sm font-normal text-slate-500">
                    {' '}
                    / {cohortSummary.activeCount}
                  </span>
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Students present per working day
                </p>
              </div>

              <div className="p-5">
                <p className="text-xs font-medium text-slate-500">
                  Overall Cohort Attendance
                </p>
                <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
                  {cohortSummary.overallPct.toFixed(1)}%
                </p>
                <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.min(100, cohortSummary.overallPct)}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {selectedYear === 'All Years' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
                {yearBreakdown.map((yb) => (
                  <button
                    key={yb.year}
                    type="button"
                    onClick={() => onSelectYear(yb.year)}
                    className="p-4 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {yb.year}
                      </span>
                      <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                        {yb.pct.toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">
                      {yb.studentCount} students · {yb.presentSum} present entries
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Section B: Student Monthly Attendance Graphs */}
          <MonthlyAttendanceChart
            rows={individualRows}
            monthDays={monthDays}
            workingDaysCount={workingDaysCount}
            year={year}
            monthIndex0={monthIndex0}
            selectedStudentId={expandedPersonId}
            onSelectStudent={toggleStudentPanel}
          />

          {/* Section C: Numeric Individual Progress Table & Online Record Editor */}
          <section aria-labelledby="individual-progress-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h2
                id="individual-progress-heading"
                className="text-base font-semibold text-slate-900"
              >
                Individual Numeric Summary
              </h2>
              <span className="text-xs text-slate-500">
                {isOnline
                  ? 'Click any row to inspect or edit attendance records'
                  : 'Click any row to inspect attendance timestamps'}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleSort('name')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Student
                          {sortField === 'name' &&
                            (sortDesc ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ))}
                        </button>
                      </th>
                      <th className="py-3 px-4">Roll No. / ID</th>
                      <th className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleSort('year')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Academic Year
                          {sortField === 'year' &&
                            (sortDesc ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ))}
                        </button>
                      </th>
                      <th className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort('present')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto"
                        >
                          Present (vs Working Days)
                          {sortField === 'present' &&
                            (sortDesc ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ))}
                        </button>
                      </th>
                      <th className="py-3 px-4 text-right">
                        Bunks
                      </th>
                      <th className="py-3 px-4 text-right">
                        vs Calendar Days
                      </th>
                      <th className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort('rate')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto"
                        >
                          Attendance %
                          {sortField === 'rate' &&
                            (sortDesc ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ))}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {individualRows.map((row) => {
                      const isExpanded = expandedPersonId === row.person.id;
                      return (
                        <Fragment key={row.person.id}>
                          <tr
                            onClick={() =>
                              toggleStudentPanel(
                                isExpanded ? null : row.person.id
                              )
                            }
                            className={`cursor-pointer transition-colors ${
                              isExpanded
                                ? 'bg-blue-50/50'
                                : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <PersonAvatar
                                  name={row.person.name}
                                  photo={row.person.photos[0]}
                                  size="sm"
                                />
                                <span className="font-medium text-slate-900">
                                  {row.person.name}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-600">
                              {row.person.roleOrId}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-700">
                              {row.person.academicYear}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs text-slate-900 tabular-nums">
                              <strong className="font-semibold">
                                {row.daysPresent}
                              </strong>{' '}
                              <span className="text-slate-500">
                                / {workingDaysCount} working days
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-red-600 tabular-nums">
                              {Math.max(0, workingDaysCount - row.daysPresent)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                              {row.daysPresent} / {calendarDaysCount} calendar days
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-2.5">
                                <div className="hidden sm:block w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      row.workingPct >= 75
                                        ? 'bg-emerald-600'
                                        : row.workingPct >= 50
                                          ? 'bg-amber-500'
                                          : 'bg-red-600'
                                    }`}
                                    style={{
                                      width: `${Math.min(100, row.workingPct)}%`,
                                    }}
                                  />
                                </div>
                                <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums w-14 text-right">
                                  {row.workingPct.toFixed(1)}%
                                </span>
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50/70">
                              <td colSpan={7} className="px-5 py-4 space-y-4">
                                {/* Online Attendance Editor */}
                                {isOnline ? (
                                  <div className="flex flex-wrap items-end gap-3 pb-3 border-b border-slate-200">
                                    <div>
                                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Date in {MONTH_NAMES[monthIndex0]} {year}
                                      </label>
                                      <select
                                        aria-label="Select date to edit attendance"
                                        value={editDateStr}
                                        onChange={(e) =>
                                          setEditDateStr(e.target.value)
                                        }
                                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 font-mono"
                                      >
                                        {monthDays.map((d) => (
                                          <option key={d.dateStr} value={d.dateStr}>
                                            {d.dateStr} ({d.isWorking ? 'Working' : 'Holiday'})
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div>
                                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Check-in Time
                                      </label>
                                      <input
                                        type="time"
                                        aria-label="Check-in time"
                                        value={editTimeStr}
                                        onChange={(e) =>
                                          setEditTimeStr(e.target.value)
                                        }
                                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 font-mono"
                                      />
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!editDateStr) return;
                                        onUpsertAttendanceRecord(
                                          row.person.id,
                                          editDateStr,
                                          editTimeStr || '09:15'
                                        );
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      Save / Update Present
                                    </button>
                                  </div>
                                ) : (
                                  <p className="text-xs text-amber-800 pb-2 border-b border-slate-200">
                                    Offline mode: connect to the internet to add, edit, or remove attendance records.
                                  </p>
                                )}

                                {row.records.length === 0 ? (
                                  <p className="text-xs text-slate-500">
                                    No attendance entries recorded for{' '}
                                    {row.person.name} in{' '}
                                    {MONTH_NAMES[monthIndex0]} {year}.
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    <p className="text-xs font-medium text-slate-700">
                                      Recorded dates in {MONTH_NAMES[monthIndex0]}{' '}
                                      {year} ({row.records.length}):
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                      {row.records.map((rec) => (
                                        <div
                                          key={rec.id}
                                          className="flex items-center justify-between gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-md text-xs"
                                        >
                                          <span className="font-mono text-slate-700 tabular-nums truncate">
                                            {formatDateReadable(rec.date)} ·{' '}
                                            {formatTime(rec.timestamp)}
                                          </span>

                                          {isOnline && (
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setEditDateStr(rec.date);
                                                  setEditTimeStr(
                                                    toHHMM(rec.timestamp)
                                                  );
                                                }}
                                                title="Load date & time into editor above"
                                                className="p-1 text-slate-500 hover:text-blue-700"
                                                aria-label={`Edit attendance on ${rec.date}`}
                                              >
                                                <Pencil className="w-3 h-3" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onDeleteAttendanceRecord(
                                                    rec.id
                                                  )
                                                }
                                                title="Mark Absent (remove record)"
                                                className="p-1 text-slate-500 hover:text-red-600"
                                                aria-label={`Remove attendance on ${rec.date}`}
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
