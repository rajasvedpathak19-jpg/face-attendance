export const ACADEMIC_YEARS = [
  'First Year',
  'Second Year',
  'Third Year',
  'Fourth Year',
] as const;

export type AcademicYear = (typeof ACADEMIC_YEARS)[number];

export type YearFilter = 'All Years' | AcademicYear;

export interface Person {
  id: string;
  name: string;
  roleOrId: string;
  academicYear: AcademicYear;
  descriptors: number[][];
  photos: string[];
  createdAt: string;
  isDemo?: boolean;
}

export interface AttendanceRecord {
  id: string;
  personId: string;
  /** Local calendar date in YYYY-MM-DD format */
  date: string;
  /** ISO timestamp when attendance was marked */
  timestamp: string;
  /** Euclidean distance from face matcher (lower is closer) */
  distance: number;
  /** Distance gap to next closest registered student (when >= 2 students exist) */
  margin?: number;
  /** Tracks whether an offline check-in has been reconciled online */
  syncStatus?: 'synced' | 'pending';
}

export type DateOverrideType = 'working' | 'holiday';

/** Map of YYYY-MM-DD -> 'working' | 'holiday' */
export type DateOverrides = Record<string, DateOverrideType>;

export interface AttendanceStore {
  people: Person[];
  attendanceRecords: AttendanceRecord[];
  dateOverrides: DateOverrides;
  demoSeeded?: boolean;
  demoSeedVersion?: number;
}

export type AppTab = 'camera' | 'people' | 'calendar' | 'reports' | 'setup';

export interface RecognitionFeedback {
  status:
    | 'marked'
    | 'already_marked'
    | 'verifying'
    | 'rejected_quality'
    | 'unrecognized'
    | 'no_people';
  person?: Person;
  timestamp?: string;
  distance?: number;
  margin?: number;
  streakCount?: number;
  streakRequired?: number;
  message: string;
  detectedAt: number;
}
