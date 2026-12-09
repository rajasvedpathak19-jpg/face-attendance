import { useMemo, useState } from 'react';
import type { AttendanceRecord, Person } from '../types/attendance';
import type { MonthDayInfo } from '../utils/dateUtils';
import { formatDateReadable, formatTime, MONTH_NAMES } from '../utils/dateUtils';
import { PersonAvatar } from './PersonAvatar';

export interface StudentMonthlyRow {
  person: Person;
  records: AttendanceRecord[];
  daysPresent: number;
  workingPct: number;
  calendarPct: number;
}

interface MonthlyAttendanceChartProps {
  rows: StudentMonthlyRow[];
  monthDays: MonthDayInfo[];
  workingDaysCount: number;
  year: number;
  monthIndex0: number;
  selectedStudentId: string | null;
  onSelectStudent: (personId: string | null) => void;
}

const SERIES_COLORS = [
  '#1D4ED8', // Blue
  '#059669', // Emerald
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#DC2626', // Red
  '#0891B2', // Cyan
];

interface DailySeriesPoint {
  dayIndex: number;
  dayOfMonth: number;
  dateStr: string;
  isWorking: boolean;
  presentToday: boolean;
  bunkedToday: boolean;
  checkInTime?: string;
  cumulativePresent: number;
  workingDaysElapsed: number;
  cumulativePct: number | null;
}

interface StudentSeriesData {
  row: StudentMonthlyRow;
  color: string;
  points: DailySeriesPoint[];
  bunksCount: number;
  holidaysCount: number;
}

export function MonthlyAttendanceChart({
  rows,
  monthDays,
  workingDaysCount,
  year,
  monthIndex0,
  selectedStudentId,
  onSelectStudent,
}: MonthlyAttendanceChartProps) {
  const [graphMode, setGraphMode] = useState<
    'individual_xy' | 'combined_xy' | 'xy_bars' | 'daily_timeline'
  >('individual_xy');
  const [yMetric, setYMetric] = useState<'pct' | 'days'>('pct');
  const [hoveredByStudent, setHoveredByStudent] = useState<
    Record<string, number | null>
  >({});
  const [hoveredCombinedDay, setHoveredCombinedDay] = useState<number | null>(
    null
  );
  const [hoveredTurnoutDay, setHoveredTurnoutDay] = useState<{
    dateStr: string;
    presentCount: number;
    isWorking: boolean;
  } | null>(null);

  const monthLabel = `${MONTH_NAMES[monthIndex0]} ${year}`;
  const totalStudents = rows.length;
  const holidaysCount = Math.max(0, monthDays.length - workingDaysCount);

  // Build day-by-day XY coordinate series for every student
  const studentSeries = useMemo<StudentSeriesData[]>(() => {
    return rows.map((row, idx) => {
      const presentMap = new Map<string, AttendanceRecord>();
      for (const r of row.records) {
        presentMap.set(r.date, r);
      }

      let cumulativePresent = 0;
      let workingDaysElapsed = 0;

      const points: DailySeriesPoint[] = monthDays.map((day, dIdx) => {
        if (day.isWorking) workingDaysElapsed += 1;
        const rec = presentMap.get(day.dateStr);
        const presentToday = Boolean(rec);
        const bunkedToday = day.isWorking && !presentToday;
        if (presentToday) cumulativePresent += 1;

        const cumulativePct =
          workingDaysElapsed > 0
            ? (cumulativePresent / workingDaysElapsed) * 100
            : null;

        return {
          dayIndex: dIdx,
          dayOfMonth: day.dayOfMonth,
          dateStr: day.dateStr,
          isWorking: day.isWorking,
          presentToday,
          bunkedToday,
          checkInTime: rec ? formatTime(rec.timestamp) : undefined,
          cumulativePresent,
          workingDaysElapsed,
          cumulativePct,
        };
      });

      const bunksCount = Math.max(0, workingDaysCount - row.daysPresent);

      return {
        row,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        points,
        bunksCount,
        holidaysCount,
      };
    });
  }, [rows, monthDays, workingDaysCount, holidaysCount]);

  // Expected working days reference curve for 'days' mode
  const workingElapsedCurve = useMemo(() => {
    let elapsed = 0;
    return monthDays.map((day, dIdx) => {
      if (day.isWorking) elapsed += 1;
      return { dayIndex: dIdx, elapsed };
    });
  }, [monthDays]);

  // Daily cohort totals for the bottom XY bar graph
  const dailyPresentCounts = useMemo(
    () =>
      monthDays.map((day) => {
        let count = 0;
        for (const row of rows) {
          if (row.records.some((r) => r.date === day.dateStr)) {
            count++;
          }
        }
        return { ...day, presentCount: count };
      }),
    [monthDays, rows]
  );

  // Shared Y ticks helper
  const maxYDays = Math.max(1, workingDaysCount);
  const buildYTicks = (plotBottom: number, plotH: number) => {
    const yForVal = (val: number) => {
      if (yMetric === 'pct') {
        const clamped = Math.max(0, Math.min(100, val));
        return plotBottom - (clamped / 100) * plotH;
      }
      const clamped = Math.max(0, Math.min(maxYDays, val));
      return plotBottom - (clamped / maxYDays) * plotH;
    };

    const ticks =
      yMetric === 'pct'
        ? [0, 25, 50, 75, 100].map((v) => ({
            value: v,
            label: `${v}%`,
            y: yForVal(v),
          }))
        : (() => {
            const step = maxYDays <= 10 ? 2 : 5;
            const vals: number[] = [];
            for (let v = 0; v <= maxYDays; v += step) vals.push(v);
            if (vals[vals.length - 1] !== maxYDays) vals.push(maxYDays);
            return vals.map((v) => ({
              value: v,
              label: String(v),
              y: yForVal(v),
            }));
          })();

    return { yForVal, ticks };
  };

  // Geometry for Combined XY view
  const combW = 860;
  const combH = 350;
  const combLeft = 68;
  const combRight = combW - 28;
  const combTop = 24;
  const combBottom = combH - 56;
  const combPlotW = combRight - combLeft;
  const combPlotH = combBottom - combTop;
  const dayCount = Math.max(1, monthDays.length);
  const xForCombDay = (dIdx: number) =>
    dayCount === 1
      ? combLeft + combPlotW / 2
      : combLeft + (dIdx / (dayCount - 1)) * combPlotW;
  const { yForVal: yForCombVal, ticks: combYTicks } = buildYTicks(
    combBottom,
    combPlotH
  );

  // Geometry for Individual Student XY Graph cards
  const indW = 680;
  const indH = 305;
  const indLeft = 58;
  const indRight = indW - 20;
  const indTop = 22;
  const indBottom = indH - 52;
  const indPlotW = indRight - indLeft;
  const indPlotH = indBottom - indTop;
  const xForIndDay = (dIdx: number) =>
    dayCount === 1
      ? indLeft + indPlotW / 2
      : indLeft + (dIdx / (dayCount - 1)) * indPlotW;
  const { yForVal: yForIndVal, ticks: indYTicks } = buildYTicks(
    indBottom,
    indPlotH
  );

  const hoveredCombinedMeta =
    hoveredCombinedDay !== null ? monthDays[hoveredCombinedDay] ?? null : null;

  const maxDailyY = Math.max(1, totalStudents);
  const turnoutLeft = 52;
  const turnoutRight = Math.max(640, monthDays.length * 22 + 64);
  const turnoutPlotW = turnoutRight - turnoutLeft - 16;

  return (
    <section aria-labelledby="attendance-graphs-heading" className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2
            id="attendance-graphs-heading"
            className="text-base font-semibold text-slate-900"
          >
            Monthly Attendance XY Graphs · {monthLabel}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Separate XY axis graphs per student across {monthDays.length} days ({workingDaysCount} working · {holidaysCount} holidays).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(graphMode === 'individual_xy' || graphMode === 'combined_xy') && (
            <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setYMetric('pct')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  yMetric === 'pct'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Y: Attendance %
              </button>
              <button
                type="button"
                onClick={() => setYMetric('days')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  yMetric === 'days'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Y: Days Present
              </button>
            </div>
          )}

          <div className="inline-flex flex-wrap items-center p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setGraphMode('individual_xy')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                graphMode === 'individual_xy'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Individual XY Graphs
            </button>
            <button
              type="button"
              onClick={() => setGraphMode('combined_xy')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                graphMode === 'combined_xy'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Combined XY
            </button>
            <button
              type="button"
              onClick={() => setGraphMode('xy_bars')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                graphMode === 'xy_bars'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              XY Bar Chart
            </button>
            <button
              type="button"
              onClick={() => setGraphMode('daily_timeline')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                graphMode === 'daily_timeline'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Day Grid
            </button>
          </div>
        </div>
      </div>

      {/* Mode 1: Separate XY Axis Graph per Student */}
      {graphMode === 'individual_xy' && (
        <div
          className={`grid grid-cols-1 ${
            studentSeries.length > 1 ? 'xl:grid-cols-2' : ''
          } gap-5`}
        >
          {studentSeries.map((series) => {
            const pid = series.row.person.id;
            const isSelected = selectedStudentId === pid;
            const hoveredIdx = hoveredByStudent[pid] ?? null;
            const hoveredPt =
              hoveredIdx !== null ? series.points[hoveredIdx] ?? null : null;

            const validPoints = series.points.filter((pt) =>
              yMetric === 'pct' ? pt.cumulativePct !== null : true
            );

            const polylinePoints = validPoints
              .map((pt) => {
                const val =
                  yMetric === 'pct'
                    ? (pt.cumulativePct ?? 0)
                    : pt.cumulativePresent;
                return `${xForIndDay(pt.dayIndex)},${yForIndVal(val)}`;
              })
              .join(' ');

            return (
              <div
                key={pid}
                className={`bg-white border rounded-xl overflow-hidden transition-colors ${
                  isSelected ? 'border-blue-700/50' : 'border-slate-200'
                }`}
              >
                {/* Student Header */}
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectStudent(isSelected ? null : pid)}
                    className="flex items-center gap-3 text-left min-w-0"
                  >
                    <PersonAvatar
                      name={series.row.person.name}
                      photo={series.row.person.photos[0]}
                      size="md"
                    />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 truncate">
                        {series.row.person.name}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        {series.row.person.roleOrId} · {series.row.person.academicYear}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                    <div className="text-right">
                      <span className="text-slate-400 block text-[10px]">
                        Present
                      </span>
                      <span className="font-semibold text-emerald-700">
                        {series.row.daysPresent}/{workingDaysCount}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 block text-[10px]">
                        Bunks
                      </span>
                      <span className="font-semibold text-red-600">
                        {series.bunksCount}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 block text-[10px]">
                        Holidays
                      </span>
                      <span className="font-semibold text-slate-600">
                        {series.holidaysCount}
                      </span>
                    </div>
                    <div className="text-right pl-2 border-l border-slate-200">
                      <span className="text-slate-400 block text-[10px]">
                        Rate
                      </span>
                      <span
                        className={`font-bold ${
                          series.row.workingPct >= 75
                            ? 'text-emerald-700'
                            : series.row.workingPct >= 50
                              ? 'text-amber-600'
                              : 'text-red-600'
                        }`}
                      >
                        {series.row.workingPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live XY Coordinate Inspection Strip */}
                <div className="px-5 py-2 bg-slate-50/70 border-b border-slate-100 text-xs flex flex-wrap items-center justify-between gap-2 min-h-9">
                  {hoveredPt ? (
                    <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-slate-700">
                      <span className="font-semibold text-slate-900">
                        X = Day {hoveredPt.dayOfMonth} ({formatDateReadable(hoveredPt.dateStr)})
                      </span>
                      <span>·</span>
                      <span
                        className={`font-sans font-medium ${
                          hoveredPt.presentToday
                            ? 'text-emerald-700'
                            : hoveredPt.bunkedToday
                              ? 'text-red-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {hoveredPt.presentToday
                          ? `Present (${hoveredPt.checkInTime})`
                          : hoveredPt.bunkedToday
                            ? 'Bunked (Absent)'
                            : 'Holiday'}
                      </span>
                      <span>·</span>
                      <span>
                        Y ={' '}
                        {hoveredPt.cumulativePct !== null
                          ? `${hoveredPt.cumulativePct.toFixed(1)}%`
                          : '—'}{' '}
                        ({hoveredPt.cumulativePresent}/{hoveredPt.workingDaysElapsed})
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-500">
                      Hover day 1–{monthDays.length} to inspect (X, Y) values, holidays & bunks.
                    </span>
                  )}
                </div>

                {/* Individual Student Cartesian XY Plot */}
                <div className="p-4">
                  <div className="w-full overflow-x-auto">
                    <svg
                      viewBox={`0 0 ${indW} ${indH}`}
                      className="w-full min-w-[540px] h-auto select-none"
                      role="img"
                      aria-label={`XY axis attendance graph for ${series.row.person.name} in ${monthLabel}`}
                    >
                      {/* Vertical column shading for Holidays (slate) and Bunks (rose) */}
                      {series.points.map((pt) => {
                        if (pt.presentToday) return null;
                        const x = xForIndDay(pt.dayIndex);
                        const colW =
                          dayCount > 1 ? indPlotW / (dayCount - 1) : 18;
                        const rx = Math.max(indLeft, x - colW / 2);
                        const rw = Math.min(colW, indRight - rx);
                        return (
                          <rect
                            key={`col-${pt.dateStr}`}
                            x={rx}
                            y={indTop}
                            width={rw}
                            height={indPlotH}
                            fill={pt.bunkedToday ? '#FFF1F2' : '#F1F5F9'}
                          />
                        );
                      })}

                      {/* Horizontal Y Gridlines & Ticks */}
                      {indYTicks.map((tick) => (
                        <g key={tick.value}>
                          <line
                            x1={indLeft}
                            y1={tick.y}
                            x2={indRight}
                            y2={tick.y}
                            stroke={tick.value === 0 ? '#334155' : '#E2E8F0'}
                            strokeWidth={tick.value === 0 ? 1.5 : 1}
                          />
                          <line
                            x1={indLeft - 4}
                            y1={tick.y}
                            x2={indLeft}
                            y2={tick.y}
                            stroke="#334155"
                            strokeWidth={1.2}
                          />
                          <text
                            x={indLeft - 8}
                            y={tick.y + 4}
                            textAnchor="end"
                            fontSize="10"
                            fill="#475569"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {tick.label}
                          </text>
                        </g>
                      ))}

                      {/* Vertical X Gridlines & Day Numbers */}
                      {series.points.map((pt) => {
                        const x = xForIndDay(pt.dayIndex);
                        return (
                          <g key={`x-${pt.dateStr}`}>
                            <line
                              x1={x}
                              y1={indTop}
                              x2={x}
                              y2={indBottom}
                              stroke="#F1F5F9"
                              strokeWidth={1}
                            />
                            <line
                              x1={x}
                              y1={indBottom}
                              x2={x}
                              y2={indBottom + 4}
                              stroke="#334155"
                              strokeWidth={1}
                            />
                            <text
                              x={x}
                              y={indBottom + 16}
                              textAnchor="middle"
                              fontSize="9.5"
                              fontWeight={pt.bunkedToday ? '700' : '500'}
                              fill={
                                pt.bunkedToday
                                  ? '#DC2626'
                                  : pt.isWorking
                                    ? '#334155'
                                    : '#94A3B8'
                              }
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {pt.dayOfMonth}
                            </text>
                          </g>
                        );
                      })}

                      {/* Benchmark / Expected Curve */}
                      {yMetric === 'pct' ? (
                        <g>
                          <line
                            x1={indLeft}
                            y1={yForIndVal(75)}
                            x2={indRight}
                            y2={yForIndVal(75)}
                            stroke="#64748B"
                            strokeDasharray="4 4"
                            strokeWidth={1.1}
                          />
                          <text
                            x={indRight - 4}
                            y={yForIndVal(75) - 5}
                            textAnchor="end"
                            fontSize="9.5"
                            fill="#475569"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            75% Target
                          </text>
                        </g>
                      ) : (
                        <polyline
                          fill="none"
                          stroke="#94A3B8"
                          strokeDasharray="4 4"
                          strokeWidth={1.4}
                          points={workingElapsedCurve
                            .map(
                              (p) =>
                                `${xForIndDay(p.dayIndex)},${yForIndVal(p.elapsed)}`
                            )
                            .join(' ')}
                        />
                      )}

                      {/* Solid Y-Axis & X-Axis */}
                      <line
                        x1={indLeft}
                        y1={indTop}
                        x2={indLeft}
                        y2={indBottom}
                        stroke="#334155"
                        strokeWidth={1.6}
                      />
                      <line
                        x1={indLeft}
                        y1={indBottom}
                        x2={indRight}
                        y2={indBottom}
                        stroke="#334155"
                        strokeWidth={1.6}
                      />

                      {/* Axis Labels */}
                      <text
                        x={15}
                        y={indTop + indPlotH / 2}
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight="600"
                        fill="#334155"
                        transform={`rotate(-90, 15, ${indTop + indPlotH / 2})`}
                      >
                        {yMetric === 'pct'
                          ? 'Attendance (%)'
                          : 'Days Present'}
                      </text>
                      <text
                        x={indLeft + indPlotW / 2}
                        y={indH - 10}
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight="600"
                        fill="#334155"
                      >
                        Day of Month ({monthLabel})
                      </text>

                      {/* Hover Crosshair */}
                      {hoveredIdx !== null && (
                        <line
                          x1={xForIndDay(hoveredIdx)}
                          y1={indTop}
                          x2={xForIndDay(hoveredIdx)}
                          y2={indBottom}
                          stroke="#1E293B"
                          strokeWidth={1.1}
                          strokeDasharray="3 3"
                        />
                      )}

                      {/* Student XY Polyline */}
                      {validPoints.length > 1 && (
                        <polyline
                          fill="none"
                          stroke={series.color}
                          strokeWidth={2.5}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          points={polylinePoints}
                        />
                      )}

                      {/* Data Markers: Filled = Present, Red Ring = Bunk */}
                      {validPoints.map((pt) => {
                        const val =
                          yMetric === 'pct'
                            ? (pt.cumulativePct ?? 0)
                            : pt.cumulativePresent;
                        const cx = xForIndDay(pt.dayIndex);
                        const cy = yForIndVal(val);
                        const isHovered = hoveredIdx === pt.dayIndex;

                        if (!pt.isWorking && !isHovered) return null;

                        return (
                          <circle
                            key={`pt-${pt.dateStr}`}
                            cx={cx}
                            cy={cy}
                            r={isHovered ? 5.5 : pt.bunkedToday ? 4 : 3.4}
                            fill={pt.bunkedToday ? '#FFFFFF' : series.color}
                            stroke={pt.bunkedToday ? '#DC2626' : series.color}
                            strokeWidth={pt.bunkedToday ? 2.2 : 1.5}
                          />
                        );
                      })}

                      {/* Hover Hit Columns */}
                      {series.points.map((pt) => {
                        const x = xForIndDay(pt.dayIndex);
                        const stepW =
                          dayCount > 1 ? indPlotW / (dayCount - 1) : indPlotW;
                        const hitX = Math.max(indLeft, x - stepW / 2);
                        const hitW = Math.min(stepW, indRight - hitX);

                        return (
                          <rect
                            key={`hit-${pt.dateStr}`}
                            x={hitX}
                            y={indTop}
                            width={Math.max(8, hitW)}
                            height={indPlotH + 22}
                            fill="transparent"
                            className="cursor-crosshair"
                            onMouseEnter={() =>
                              setHoveredByStudent((prev) => ({
                                ...prev,
                                [pid]: pt.dayIndex,
                              }))
                            }
                            onMouseLeave={() =>
                              setHoveredByStudent((prev) => ({
                                ...prev,
                                [pid]: null,
                              }))
                            }
                          />
                        );
                      })}
                    </svg>
                  </div>

                  {/* Per-Card Legend */}
                  <div className="flex flex-wrap items-center gap-4 pt-2 mt-2 border-t border-slate-100 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ backgroundColor: series.color }}
                      />
                      Present Day
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-white border-2 border-red-600 inline-block" />
                      Bunk (Absent)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-xs bg-slate-100 border border-slate-200 inline-block" />
                      Holiday
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 border-t border-dashed border-slate-500 inline-block" />
                      {yMetric === 'pct' ? '75% Target' : 'Working Days Elapsed'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mode 2: Combined Multi-Student XY Line Comparison */}
      {graphMode === 'combined_xy' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 text-xs">
              {hoveredCombinedMeta && hoveredCombinedDay !== null ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-slate-700">
                  <span className="font-semibold text-slate-900">
                    X = Day {hoveredCombinedMeta.dayOfMonth} ({formatDateReadable(hoveredCombinedMeta.dateStr)}) ·{' '}
                    {hoveredCombinedMeta.isWorking ? 'Working' : 'Holiday'}
                  </span>
                  {studentSeries.map((s) => {
                    const pt = s.points[hoveredCombinedDay];
                    if (!pt) return null;
                    const yDisplay =
                      pt.cumulativePct !== null
                        ? `${pt.cumulativePct.toFixed(1)}% (${pt.cumulativePresent}/${pt.workingDaysElapsed})`
                        : `${pt.cumulativePresent}/0`;
                    return (
                      <span
                        key={s.row.person.id}
                        className="inline-flex items-center gap-1.5"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="font-sans font-medium text-slate-800">
                          {s.row.person.name}:
                        </span>
                        <span className="font-semibold text-slate-900">
                          {yDisplay}
                        </span>
                        <span className="font-sans text-slate-500">
                          {pt.presentToday
                            ? '(Present)'
                            : pt.bunkedToday
                              ? '(Bunked)'
                              : '(Holiday)'}
                        </span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <span className="text-slate-500">
                  Hover across any day (X = 1 to {monthDays.length}) to compare students on the same XY plane.
                </span>
              )}
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${combW} ${combH}`}
                className="w-full min-w-[680px] h-auto select-none"
                role="img"
                aria-label={`Combined XY axis attendance graph for ${monthLabel}`}
              >
                {monthDays.map((day, dIdx) => {
                  if (day.isWorking) return null;
                  const x = xForCombDay(dIdx);
                  const colW = dayCount > 1 ? combPlotW / (dayCount - 1) : 20;
                  return (
                    <rect
                      key={day.dateStr}
                      x={Math.max(combLeft, x - colW / 2)}
                      y={combTop}
                      width={Math.min(
                        colW,
                        combRight - Math.max(combLeft, x - colW / 2)
                      )}
                      height={combPlotH}
                      fill="#F1F5F9"
                    />
                  );
                })}

                {combYTicks.map((tick) => (
                  <g key={tick.value}>
                    <line
                      x1={combLeft}
                      y1={tick.y}
                      x2={combRight}
                      y2={tick.y}
                      stroke={tick.value === 0 ? '#475569' : '#E2E8F0'}
                      strokeWidth={tick.value === 0 ? 1.5 : 1}
                    />
                    <line
                      x1={combLeft - 5}
                      y1={tick.y}
                      x2={combLeft}
                      y2={tick.y}
                      stroke="#475569"
                      strokeWidth={1.5}
                    />
                    <text
                      x={combLeft - 10}
                      y={tick.y + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill="#475569"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {tick.label}
                    </text>
                  </g>
                ))}

                {monthDays.map((day, dIdx) => {
                  const x = xForCombDay(dIdx);
                  return (
                    <g key={day.dateStr}>
                      <line
                        x1={x}
                        y1={combTop}
                        x2={x}
                        y2={combBottom}
                        stroke="#F1F5F9"
                        strokeWidth={1}
                      />
                      <line
                        x1={x}
                        y1={combBottom}
                        x2={x}
                        y2={combBottom + 5}
                        stroke="#475569"
                        strokeWidth={1}
                      />
                      <text
                        x={x}
                        y={combBottom + 18}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={day.isWorking ? '500' : '400'}
                        fill={day.isWorking ? '#334155' : '#94A3B8'}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {day.dayOfMonth}
                      </text>
                    </g>
                  );
                })}

                {yMetric === 'pct' ? (
                  <g>
                    <line
                      x1={combLeft}
                      y1={yForCombVal(75)}
                      x2={combRight}
                      y2={yForCombVal(75)}
                      stroke="#64748B"
                      strokeDasharray="5 4"
                      strokeWidth={1.2}
                    />
                    <text
                      x={combRight - 4}
                      y={yForCombVal(75) - 6}
                      textAnchor="end"
                      fontSize="10"
                      fill="#475569"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      75% Benchmark
                    </text>
                  </g>
                ) : (
                  <polyline
                    fill="none"
                    stroke="#94A3B8"
                    strokeDasharray="5 4"
                    strokeWidth={1.5}
                    points={workingElapsedCurve
                      .map(
                        (p) =>
                          `${xForCombDay(p.dayIndex)},${yForCombVal(p.elapsed)}`
                      )
                      .join(' ')}
                  />
                )}

                <line
                  x1={combLeft}
                  y1={combTop}
                  x2={combLeft}
                  y2={combBottom}
                  stroke="#334155"
                  strokeWidth={1.75}
                />
                <line
                  x1={combLeft}
                  y1={combBottom}
                  x2={combRight}
                  y2={combBottom}
                  stroke="#334155"
                  strokeWidth={1.75}
                />

                <text
                  x={18}
                  y={combTop + combPlotH / 2}
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="600"
                  fill="#334155"
                  transform={`rotate(-90, 18, ${combTop + combPlotH / 2})`}
                >
                  {yMetric === 'pct'
                    ? 'Cumulative Attendance (%)'
                    : 'Cumulative Days Present'}
                </text>
                <text
                  x={combLeft + combPlotW / 2}
                  y={combH - 10}
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="600"
                  fill="#334155"
                >
                  Day of Month ({monthLabel})
                </text>

                {hoveredCombinedDay !== null && (
                  <line
                    x1={xForCombDay(hoveredCombinedDay)}
                    y1={combTop}
                    x2={xForCombDay(hoveredCombinedDay)}
                    y2={combBottom}
                    stroke="#1E293B"
                    strokeWidth={1.2}
                    strokeDasharray="3 3"
                  />
                )}

                {studentSeries.map((series) => {
                  const isDimmed =
                    selectedStudentId !== null &&
                    selectedStudentId !== series.row.person.id;

                  const validPoints = series.points.filter((pt) =>
                    yMetric === 'pct' ? pt.cumulativePct !== null : true
                  );

                  const polylineStr = validPoints
                    .map((pt) => {
                      const val =
                        yMetric === 'pct'
                          ? (pt.cumulativePct ?? 0)
                          : pt.cumulativePresent;
                      return `${xForCombDay(pt.dayIndex)},${yForCombVal(val)}`;
                    })
                    .join(' ');

                  return (
                    <g
                      key={series.row.person.id}
                      opacity={isDimmed ? 0.22 : 1}
                    >
                      {validPoints.length > 1 && (
                        <polyline
                          fill="none"
                          stroke={series.color}
                          strokeWidth={
                            selectedStudentId === series.row.person.id
                              ? 3.2
                              : 2.5
                          }
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          points={polylineStr}
                        />
                      )}

                      {validPoints.map((pt) => {
                        const val =
                          yMetric === 'pct'
                            ? (pt.cumulativePct ?? 0)
                            : pt.cumulativePresent;
                        const cx = xForCombDay(pt.dayIndex);
                        const cy = yForCombVal(val);
                        const isHovered = hoveredCombinedDay === pt.dayIndex;

                        if (!pt.isWorking && !isHovered) return null;

                        return (
                          <circle
                            key={pt.dateStr}
                            cx={cx}
                            cy={cy}
                            r={isHovered ? 5.5 : pt.presentToday ? 3.5 : 3}
                            fill={pt.presentToday ? series.color : '#FFFFFF'}
                            stroke={pt.bunkedToday ? '#DC2626' : series.color}
                            strokeWidth={pt.presentToday ? 1.5 : 2}
                          />
                        );
                      })}
                    </g>
                  );
                })}

                {monthDays.map((day, dIdx) => {
                  const x = xForCombDay(dIdx);
                  const stepW =
                    dayCount > 1 ? combPlotW / (dayCount - 1) : combPlotW;
                  const hitX = Math.max(combLeft, x - stepW / 2);
                  const hitW = Math.min(stepW, combRight - hitX);

                  return (
                    <rect
                      key={`hit-comb-${day.dateStr}`}
                      x={hitX}
                      y={combTop}
                      width={Math.max(8, hitW)}
                      height={combPlotH + 24}
                      fill="transparent"
                      className="cursor-crosshair"
                      onMouseEnter={() => setHoveredCombinedDay(dIdx)}
                      onMouseLeave={() => setHoveredCombinedDay(null)}
                    />
                  );
                })}
              </svg>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
              {studentSeries.map((series) => {
                const isSelected = selectedStudentId === series.row.person.id;
                return (
                  <button
                    key={series.row.person.id}
                    type="button"
                    onClick={() =>
                      onSelectStudent(isSelected ? null : series.row.person.id)
                    }
                    className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-700/40'
                        : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="w-4 h-1 rounded-full shrink-0"
                      style={{ backgroundColor: series.color }}
                    />
                    <PersonAvatar
                      name={series.row.person.name}
                      photo={series.row.person.photos[0]}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {series.row.person.name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {series.row.daysPresent}/{workingDaysCount} present ·{' '}
                        {series.bunksCount} bunks ·{' '}
                        <span className="font-semibold text-slate-800">
                          {series.row.workingPct.toFixed(1)}%
                        </span>
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mode 3: XY Column Bar Chart */}
      {graphMode === 'xy_bars' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 space-y-4">
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${Math.max(680, rows.length * 140 + 140)} 320`}
                className="w-full min-w-[600px] h-auto select-none"
                role="img"
                aria-label={`XY bar graph comparing student attendance for ${monthLabel}`}
              >
                {(() => {
                  const barSvgW = Math.max(680, rows.length * 140 + 140);
                  const bLeft = 68;
                  const bRight = barSvgW - 32;
                  const bTop = 26;
                  const bBottom = 258;
                  const bPlotW = bRight - bLeft;
                  const bPlotH = bBottom - bTop;

                  const yForPct = (pct: number) =>
                    bBottom - (Math.max(0, Math.min(100, pct)) / 100) * bPlotH;

                  return (
                    <>
                      {[0, 25, 50, 75, 100].map((v) => {
                        const y = yForPct(v);
                        return (
                          <g key={v}>
                            <line
                              x1={bLeft}
                              y1={y}
                              x2={bRight}
                              y2={y}
                              stroke={v === 0 ? '#334155' : '#E2E8F0'}
                              strokeWidth={v === 0 ? 1.5 : 1}
                              strokeDasharray={v === 75 ? '5 4' : undefined}
                            />
                            <text
                              x={bLeft - 10}
                              y={y + 4}
                              textAnchor="end"
                              fontSize="11"
                              fill={v === 75 ? '#334155' : '#64748B'}
                              fontWeight={v === 75 ? '600' : '400'}
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {v}%
                            </text>
                          </g>
                        );
                      })}

                      <line
                        x1={bLeft}
                        y1={bTop}
                        x2={bLeft}
                        y2={bBottom}
                        stroke="#334155"
                        strokeWidth={1.75}
                      />
                      <line
                        x1={bLeft}
                        y1={bBottom}
                        x2={bRight}
                        y2={bBottom}
                        stroke="#334155"
                        strokeWidth={1.75}
                      />

                      <text
                        x={18}
                        y={bTop + bPlotH / 2}
                        textAnchor="middle"
                        fontSize="11.5"
                        fontWeight="600"
                        fill="#334155"
                        transform={`rotate(-90, 18, ${bTop + bPlotH / 2})`}
                      >
                        Monthly Attendance (%)
                      </text>

                      <text
                        x={bLeft + bPlotW / 2}
                        y={306}
                        textAnchor="middle"
                        fontSize="11.5"
                        fontWeight="600"
                        fill="#334155"
                      >
                        Student ({monthLabel})
                      </text>

                      {rows.map((row, idx) => {
                        const slotW = bPlotW / Math.max(1, rows.length);
                        const barW = Math.min(72, slotW * 0.42);
                        const centerX = bLeft + slotW * (idx + 0.5);
                        const barX = centerX - barW / 2;
                        const barY = yForPct(row.workingPct);
                        const barH = Math.max(2, bBottom - barY);
                        const fill =
                          row.workingPct >= 75
                            ? '#059669'
                            : row.workingPct >= 50
                              ? '#D97706'
                              : '#DC2626';
                        const isSelected = selectedStudentId === row.person.id;

                        return (
                          <g
                            key={row.person.id}
                            onClick={() =>
                              onSelectStudent(isSelected ? null : row.person.id)
                            }
                            className="cursor-pointer"
                          >
                            <rect
                              x={barX}
                              y={barY}
                              width={barW}
                              height={barH}
                              rx={4}
                              fill={fill}
                              opacity={
                                selectedStudentId && !isSelected ? 0.35 : 1
                              }
                            />
                            <text
                              x={centerX}
                              y={barY - 7}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="600"
                              fill="#0F172A"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {row.workingPct.toFixed(1)}% ({row.daysPresent}/{workingDaysCount})
                            </text>
                            <text
                              x={centerX}
                              y={bBottom + 17}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="600"
                              fill="#1E293B"
                            >
                              {row.person.name}
                            </text>
                            <text
                              x={centerX}
                              y={bBottom + 31}
                              textAnchor="middle"
                              fontSize="10"
                              fill="#64748B"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {row.person.roleOrId} · {Math.max(0, workingDaysCount - row.daysPresent)} bunks
                            </text>
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* Mode 4: Day Grid */}
      {graphMode === 'daily_timeline' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 space-y-4 overflow-x-auto">
            <div className="min-w-[740px] space-y-2">
              <div className="grid grid-cols-[220px_1fr_72px] items-center gap-3 text-[11px] font-mono text-slate-400 pb-2 border-b border-slate-100">
                <span>Student</span>
                <div
                  className="grid gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${monthDays.length}, minmax(0, 1fr))`,
                  }}
                >
                  {monthDays.map((d) => (
                    <span
                      key={d.dateStr}
                      className={`text-center ${
                        d.isWorking ? 'text-slate-600' : 'text-slate-300'
                      }`}
                    >
                      {d.dayOfMonth}
                    </span>
                  ))}
                </div>
                <span className="text-right">Present</span>
              </div>

              {rows.map((row) => {
                const presentDates = new Map<string, AttendanceRecord>();
                for (const r of row.records) presentDates.set(r.date, r);
                const isSelected = selectedStudentId === row.person.id;

                return (
                  <div
                    key={row.person.id}
                    onClick={() =>
                      onSelectStudent(isSelected ? null : row.person.id)
                    }
                    className={`grid grid-cols-[220px_1fr_72px] items-center gap-3 py-1.5 px-1.5 rounded-lg cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PersonAvatar
                        name={row.person.name}
                        photo={row.person.photos[0]}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">
                          {row.person.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {row.person.roleOrId} · {row.person.academicYear}
                        </p>
                      </div>
                    </div>

                    <div
                      className="grid gap-1"
                      style={{
                        gridTemplateColumns: `repeat(${monthDays.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {monthDays.map((d) => {
                        const rec = presentDates.get(d.dateStr);
                        let cellClass = 'bg-slate-100 border border-slate-200';
                        let title = `${formatDateReadable(d.dateStr)} · Holiday`;

                        if (rec) {
                          cellClass = 'bg-emerald-600';
                          title = `${formatDateReadable(d.dateStr)} · Present at ${formatTime(rec.timestamp)}`;
                        } else if (d.isWorking) {
                          cellClass = 'bg-rose-200';
                          title = `${formatDateReadable(d.dateStr)} · Bunked (Absent)`;
                        }

                        return (
                          <div
                            key={d.dateStr}
                            title={title}
                            className={`h-5 rounded-[3px] ${cellClass}`}
                          />
                        );
                      })}
                    </div>

                    <span className="font-mono text-xs font-semibold text-slate-900 text-right tabular-nums">
                      {row.daysPresent}/{workingDaysCount}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-3 border-t border-slate-100 text-xs text-slate-600">
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
                Present
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-rose-200 inline-block" />
                Bunk (Working Day Absent)
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-slate-100 border border-slate-200 inline-block" />
                Holiday
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Cohort Daily Turnout XY Bar Graph Across the Month */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Daily Cohort Turnout (XY Bar View) · {monthLabel}
            </h3>
            <p className="text-xs text-slate-500">
              X-Axis: Day of month · Y-Axis: Students present each day (out of {totalStudents} enrolled)
            </p>
          </div>
          {hoveredTurnoutDay ? (
            <span className="font-mono text-xs text-slate-700 tabular-nums">
              {formatDateReadable(hoveredTurnoutDay.dateStr)} ·{' '}
              {hoveredTurnoutDay.isWorking ? 'Working' : 'Holiday'} ·{' '}
              <strong>
                {hoveredTurnoutDay.presentCount}/{totalStudents}
              </strong>{' '}
              present
            </span>
          ) : (
            <span className="text-xs text-slate-400">
              Hover a day bar to inspect turnout
            </span>
          )}
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${turnoutRight} 178`}
            className="w-full min-w-[600px] h-44 select-none"
            role="img"
            aria-label={`Daily attendance XY bar graph for ${monthLabel}`}
          >
            {[0, 0.5, 1].map((frac) => {
              const y = 120 - frac * 94;
              const labelVal = Math.round(maxDailyY * frac * 10) / 10;
              return (
                <g key={frac}>
                  <line
                    x1={turnoutLeft}
                    y1={y}
                    x2={turnoutRight - 16}
                    y2={y}
                    stroke={frac === 0 ? '#334155' : '#E2E8F0'}
                    strokeDasharray={frac === 0 ? undefined : '3 3'}
                    strokeWidth={frac === 0 ? '1.5' : '1'}
                  />
                  <text
                    x={turnoutLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="#475569"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {labelVal}
                  </text>
                </g>
              );
            })}

            <line
              x1={turnoutLeft}
              y1={20}
              x2={turnoutLeft}
              y2={120}
              stroke="#334155"
              strokeWidth="1.5"
            />

            <text
              x={14}
              y={70}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fill="#475569"
              transform="rotate(-90, 14, 70)"
            >
              Present
            </text>
            <text
              x={turnoutLeft + turnoutPlotW / 2}
              y={166}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fill="#475569"
            >
              Day of Month ({monthLabel})
            </text>

            {dailyPresentCounts.map((d, idx) => {
              const step = turnoutPlotW / Math.max(1, dailyPresentCounts.length);
              const barWidth = Math.min(16, step * 0.65);
              const barX = turnoutLeft + idx * step + (step - barWidth) / 2;
              const barH = Math.max(
                d.presentCount > 0 ? 4 : 0,
                (d.presentCount / maxDailyY) * 94
              );
              const barY = 120 - barH;
              const fillColor = !d.isWorking
                ? d.presentCount > 0
                  ? '#94A3B8'
                  : '#F1F5F9'
                : d.presentCount > 0
                  ? '#1D4ED8'
                  : '#FEE2E2';

              return (
                <g
                  key={d.dateStr}
                  onMouseEnter={() =>
                    setHoveredTurnoutDay({
                      dateStr: d.dateStr,
                      presentCount: d.presentCount,
                      isWorking: d.isWorking,
                    })
                  }
                  onMouseLeave={() => setHoveredTurnoutDay(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={barX - 3}
                    y={20}
                    width={barWidth + 6}
                    height={118}
                    fill="transparent"
                  />
                  <rect
                    x={barX}
                    y={d.presentCount > 0 ? barY : 116}
                    width={barWidth}
                    height={d.presentCount > 0 ? barH : 4}
                    rx={3}
                    fill={fillColor}
                  />
                  <text
                    x={barX + barWidth / 2}
                    y={138}
                    textAnchor="middle"
                    fontSize="9.5"
                    fill={d.isWorking ? '#475569' : '#94A3B8'}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {d.dayOfMonth}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </section>
  );
}
