import type {
  AcademicYear,
  AttendanceRecord,
  AttendanceStore,
  DateOverrides,
  Person,
} from '../types/attendance';
import { getMonthDays } from './dateUtils';

export const DEMO_SEED_VERSION = 3;

export const SYNTHETIC_STUDENT_PHOTOS = {
  studentOne:
    '/assets/aistudio/WhatsApp_Image_2026-12-02_at_11.00.01_PM__1__3079e3b2.jpeg',
  studentTwo:
    '/assets/aistudio/WhatsApp_Image_2026-12-02_at_11.00.01_PM_95f2847f.jpeg',
} as const;

interface DemoStudentSeed {
  id: string;
  name: string;
  roleOrId: string;
  academicYear: AcademicYear;
  photo: string;
  /** Working-day attendance pattern (1 = Present, 0 = Bunk/Absent) */
  currentMonthPattern: number[];
  previousMonthPattern: number[];
}

const DEMO_STUDENTS: DemoStudentSeed[] = [
  {
    id: 'demo-student-1',
    name: 'Aarav Kulkarni',
    roleOrId: 'FY-101',
    academicYear: 'First Year',
    photo: SYNTHETIC_STUDENT_PHOTOS.studentOne,
    // 20 Present / 24 Working Days (~83.3%) -> 4 occasional bunks across the month
    currentMonthPattern: [
      1, 1, 1, 1, 0, 1, 1, 1, 1, 1,
      0, 1, 1, 1, 1, 0, 1, 1, 1, 1,
      0, 1, 1, 1,
    ],
    previousMonthPattern: [
      1, 1, 1, 0, 1, 1, 1, 1, 1, 0,
      1, 1, 1, 1, 1, 1, 0, 1, 1, 1,
      1, 0, 1, 1,
    ],
  },
  {
    id: 'demo-student-2',
    name: 'Ananya Verma',
    roleOrId: 'FY-102',
    academicYear: 'First Year',
    photo: SYNTHETIC_STUDENT_PHOTOS.studentTwo,
    // 15 Present / 24 Working Days (~62.5%) -> 9 bunks including a mid-month streak
    currentMonthPattern: [
      1, 0, 1, 1, 1, 0, 1, 1, 0, 0,
      0, 1, 1, 1, 0, 1, 1, 0, 0, 1,
      1, 1, 0, 1,
    ],
    previousMonthPattern: [
      1, 1, 0, 1, 0, 1, 1, 0, 0, 1,
      1, 0, 1, 1, 0, 1, 1, 1, 0, 1,
      0, 1, 1, 1,
    ],
  },
];

function applySampleMonthHolidays(
  year: number,
  monthIndex0: number,
  overrides: DateOverrides
): void {
  const days = getMonthDays(year, monthIndex0, {});

  // 2nd Saturday holiday (days 8..14)
  const secondSaturday = days.find(
    (d) => d.dayOfMonth >= 8 && d.dayOfMonth <= 14 && d.dayOfWeek === 6
  );
  if (secondSaturday) {
    overrides[secondSaturday.dateStr] = 'holiday';
  }

  // Mid-month Wednesday institutional break (days 15..21)
  const midWednesday = days.find(
    (d) => d.dayOfMonth >= 15 && d.dayOfMonth <= 21 && d.dayOfWeek === 3
  );
  if (midWednesday) {
    overrides[midWednesday.dateStr] = 'holiday';
  }

  // December 25th holiday if December
  if (monthIndex0 === 11) {
    const dec25 = days.find((d) => d.dayOfMonth === 25);
    if (dec25 && dec25.dayOfWeek !== 0) {
      overrides[dec25.dateStr] = 'holiday';
    }
  }
}

function buildLocalTimestamp(
  dateStr: string,
  studentIdx: number,
  dayNum: number
): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const hour = 8 + ((studentIdx + dayNum) % 2);
  const minute = 12 + ((studentIdx * 13 + dayNum * 7) % 42);
  const second = (studentIdx * 19 + dayNum * 3) % 59;
  return new Date(y, m - 1, d, hour, minute, second).toISOString();
}

export function createDemoAttendanceStore(
  referenceDate: Date = new Date()
): AttendanceStore {
  const currYear = referenceDate.getFullYear();
  const currMonth = referenceDate.getMonth();

  const prevYear = currMonth === 0 ? currYear - 1 : currYear;
  const prevMonth = currMonth === 0 ? 11 : currMonth - 1;

  const dateOverrides: DateOverrides = {};
  applySampleMonthHolidays(prevYear, prevMonth, dateOverrides);
  applySampleMonthHolidays(currYear, currMonth, dateOverrides);

  const createdDate = new Date(prevYear, prevMonth, 1, 9, 0, 0).toISOString();

  const people: Person[] = DEMO_STUDENTS.map((seed) => ({
    id: seed.id,
    name: seed.name,
    roleOrId: seed.roleOrId,
    academicYear: seed.academicYear,
    descriptors: [],
    photos: [seed.photo],
    createdAt: createdDate,
    isDemo: true,
  }));

  const attendanceRecords: AttendanceRecord[] = [];

  // 1. Populate full previous month (all working days, skipping holidays & bunks)
  const prevDays = getMonthDays(prevYear, prevMonth, dateOverrides);
  let prevWorkingIdx = 0;
  for (const day of prevDays) {
    if (!day.isWorking) continue;
    DEMO_STUDENTS.forEach((seed, idx) => {
      const present =
        seed.previousMonthPattern[
          prevWorkingIdx % seed.previousMonthPattern.length
        ] === 1;
      if (present) {
        attendanceRecords.push({
          id: `demo-rec-${seed.id}-${day.dateStr}`,
          personId: seed.id,
          date: day.dateStr,
          timestamp: buildLocalTimestamp(day.dateStr, idx, day.dayOfMonth),
          distance: 0.27 + idx * 0.02,
          margin: 0.17,
          syncStatus: 'synced',
        });
      }
    });
    prevWorkingIdx++;
  }

  // 2. Populate whole current month (day 1 through end of month, considering holidays & bunks)
  const currDays = getMonthDays(currYear, currMonth, dateOverrides);
  let currWorkingIdx = 0;
  for (const day of currDays) {
    if (!day.isWorking) continue;
    DEMO_STUDENTS.forEach((seed, idx) => {
      const present =
        seed.currentMonthPattern[
          currWorkingIdx % seed.currentMonthPattern.length
        ] === 1;
      if (present) {
        attendanceRecords.push({
          id: `demo-rec-${seed.id}-${day.dateStr}`,
          personId: seed.id,
          date: day.dateStr,
          timestamp: buildLocalTimestamp(day.dateStr, idx, day.dayOfMonth),
          distance: 0.28 + idx * 0.02,
          margin: 0.16,
          syncStatus: 'synced',
        });
      }
    });
    currWorkingIdx++;
  }

  return {
    people,
    attendanceRecords,
    dateOverrides,
    demoSeeded: true,
    demoSeedVersion: DEMO_SEED_VERSION,
  };
}
