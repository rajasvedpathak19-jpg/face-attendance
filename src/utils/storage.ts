import {
  ACADEMIC_YEARS,
  type AcademicYear,
  type AttendanceRecord,
  type AttendanceStore,
  type Person,
} from '../types/attendance';
import { createDemoAttendanceStore, DEMO_SEED_VERSION } from './demoData';

const STORAGE_KEY = 'clearmark_attendance_v1';

function normalizeAcademicYear(value: unknown): AcademicYear {
  if (
    typeof value === 'string' &&
    (ACADEMIC_YEARS as readonly string[]).includes(value)
  ) {
    return value as AcademicYear;
  }
  return 'First Year';
}

function normalizePeople(rawPeople: unknown[]): Person[] {
  return rawPeople
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object')
    )
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : crypto.randomUUID(),
      name: typeof item.name === 'string' ? item.name : 'Unnamed Student',
      roleOrId: typeof item.roleOrId === 'string' ? item.roleOrId : '',
      academicYear: normalizeAcademicYear(item.academicYear),
      descriptors: Array.isArray(item.descriptors)
        ? (item.descriptors as number[][])
        : [],
      photos: Array.isArray(item.photos) ? (item.photos as string[]) : [],
      createdAt:
        typeof item.createdAt === 'string'
          ? item.createdAt
          : new Date().toISOString(),
      isDemo: Boolean(item.isDemo),
    }));
}

function normalizeRecords(rawRecords: unknown[]): AttendanceRecord[] {
  return rawRecords
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object')
    )
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : crypto.randomUUID(),
      personId: typeof item.personId === 'string' ? item.personId : '',
      date: typeof item.date === 'string' ? item.date : '',
      timestamp:
        typeof item.timestamp === 'string'
          ? item.timestamp
          : new Date().toISOString(),
      distance: typeof item.distance === 'number' ? item.distance : 0.3,
      margin: typeof item.margin === 'number' ? item.margin : undefined,
      syncStatus: (item.syncStatus === 'pending' ? 'pending' : 'synced') as 'pending' | 'synced',
    }))
    .filter((r) => Boolean(r.personId && r.date));
}

export function loadStore(): AttendanceStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createDemoAttendanceStore();
      saveStore(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as Partial<AttendanceStore>;
    const people = Array.isArray(parsed.people)
      ? normalizePeople(parsed.people)
      : [];
    const attendanceRecords = Array.isArray(parsed.attendanceRecords)
      ? normalizeRecords(parsed.attendanceRecords)
      : [];
    const dateOverrides =
      parsed.dateOverrides && typeof parsed.dateOverrides === 'object'
        ? parsed.dateOverrides
        : {};

    const hasRealStudents = people.some((p) => !p.isDemo);

    // Upgrade legacy demo-only store or empty unseeded store to the 2-student whole-month sample
    if (
      (!hasRealStudents && parsed.demoSeedVersion !== DEMO_SEED_VERSION) ||
      (people.length === 0 && !parsed.demoSeeded)
    ) {
      const seeded = createDemoAttendanceStore();
      saveStore(seeded);
      return seeded;
    }

    return {
      people,
      attendanceRecords,
      dateOverrides,
      demoSeeded: Boolean(parsed.demoSeeded),
      demoSeedVersion:
        typeof parsed.demoSeedVersion === 'number'
          ? parsed.demoSeedVersion
          : undefined,
    };
  } catch {
    return createDemoAttendanceStore();
  }
}

export function saveStore(store: AttendanceStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function validateImportedStore(data: unknown): AttendanceStore | null {
  if (!data || typeof data !== 'object') return null;
  const candidate = data as Record<string, unknown>;
  if (
    !Array.isArray(candidate.people) ||
    !Array.isArray(candidate.attendanceRecords)
  ) {
    return null;
  }
  return {
    people: normalizePeople(candidate.people),
    attendanceRecords: normalizeRecords(candidate.attendanceRecords),
    dateOverrides:
      candidate.dateOverrides && typeof candidate.dateOverrides === 'object'
        ? (candidate.dateOverrides as AttendanceStore['dateOverrides'])
        : {},
    demoSeeded: true,
    demoSeedVersion: DEMO_SEED_VERSION,
  };
}
