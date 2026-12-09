import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  ImageUp,
  Pencil,
  ShieldCheck,
  Trash2,
  UserPlus,
  UserX,
  WifiOff,
} from 'lucide-react';
import {
  ACADEMIC_YEARS,
  type AttendanceRecord,
  type DateOverrides,
  type Person,
  type RecognitionFeedback,
  type YearFilter,
} from '../types/attendance';
import {
  formatDateReadable,
  formatTime,
  getLocalDateStr,
  isWorkingDay,
} from '../utils/dateUtils';
import {
  detectFacesInFrame,
  loadFaceModels,
  loadImageElement,
  matchFaceStrictly,
  MAX_MATCH_DISTANCE,
  REQUIRED_CONFIRMATION_FRAMES,
  type DetectedFace,
} from '../utils/faceEngine';
import { PersonAvatar } from './PersonAvatar';

interface DailyAttendanceProps {
  people: Person[];
  attendanceRecords: AttendanceRecord[];
  dateOverrides: DateOverrides;
  selectedYear: YearFilter;
  isOnline: boolean;
  onSelectYear: (year: YearFilter) => void;
  onMarkAttendance: (
    personId: string,
    dateStr: string,
    distance: number,
    margin?: number
  ) => { status: 'marked' | 'already_marked'; record: AttendanceRecord };
  onUpsertAttendanceRecord: (
    personId: string,
    dateStr: string,
    timeHHMM: string
  ) => void;
  onDeleteAttendanceRecord: (recordId: string) => void;
  onOpenAddPerson: () => void;
}

interface StreakState {
  personId: string | null;
  count: number;
  distances: number[];
  margins: number[];
}

const YEAR_OPTIONS: YearFilter[] = ['All Years', ...ACADEMIC_YEARS];

function toHHMM(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function DailyAttendance({
  people,
  attendanceRecords,
  dateOverrides,
  selectedYear,
  isOnline,
  onSelectYear,
  onMarkAttendance,
  onUpsertAttendanceRecord,
  onDeleteAttendanceRecord,
  onOpenAddPerson,
}: DailyAttendanceProps) {
  const todayStr = getLocalDateStr();
  const todayIsWorking = isWorkingDay(todayStr, dateOverrides);

  const [modelsReady, setModelsReady] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [feedback, setFeedback] = useState<RecognitionFeedback | null>(null);

  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editTimeValue, setEditTimeValue] = useState('09:00');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const streakRef = useRef<StreakState>({
    personId: null,
    count: 0,
    distances: [],
    margins: [],
  });

  const resetStreak = useCallback(() => {
    streakRef.current = {
      personId: null,
      count: 0,
      distances: [],
      margins: [],
    };
  }, []);

  const scopedStudents = useMemo(() => {
    if (selectedYear === 'All Years') return people;
    return people.filter((p) => p.academicYear === selectedYear);
  }, [people, selectedYear]);

  const peopleMap = useMemo(() => {
    const map = new Map<string, Person>();
    for (const p of people) map.set(p.id, p);
    return map;
  }, [people]);

  const todayAllRecords = useMemo(
    () =>
      attendanceRecords
        .filter((r) => r.date === todayStr)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    [attendanceRecords, todayStr]
  );

  const todayScopedRecords = useMemo(() => {
    if (selectedYear === 'All Years') return todayAllRecords;
    return todayAllRecords.filter((rec) => {
      const student = peopleMap.get(rec.personId);
      return student?.academicYear === selectedYear;
    });
  }, [todayAllRecords, peopleMap, selectedYear]);

  const countByYear = useMemo(() => {
    const counts: Record<YearFilter, { enrolled: number; present: number }> = {
      'All Years': { enrolled: people.length, present: 0 },
      'First Year': { enrolled: 0, present: 0 },
      'Second Year': { enrolled: 0, present: 0 },
      'Third Year': { enrolled: 0, present: 0 },
      'Fourth Year': { enrolled: 0, present: 0 },
    };
    const presentIds = new Set(todayAllRecords.map((r) => r.personId));
    for (const p of people) {
      counts[p.academicYear].enrolled += 1;
      if (presentIds.has(p.id)) {
        counts[p.academicYear].present += 1;
        counts['All Years'].present += 1;
      }
    }
    return counts;
  }, [people, todayAllRecords]);

  // Keep refs fresh inside the camera interval without restarting stream
  const allPeopleRef = useRef(people);
  allPeopleRef.current = people;

  const scopedStudentsRef = useRef(scopedStudents);
  scopedStudentsRef.current = scopedStudents;

  const selectedYearRef = useRef(selectedYear);
  selectedYearRef.current = selectedYear;

  const todayAllRecordsRef = useRef(todayAllRecords);
  todayAllRecordsRef.current = todayAllRecords;

  const onMarkRef = useRef(onMarkAttendance);
  onMarkRef.current = onMarkAttendance;

  // Reset verification streak when selected year filter changes
  useEffect(() => {
    resetStreak();
    setFeedback(null);
  }, [selectedYear, resetStreak]);

  const clearOverlay = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    resetStreak();
    clearOverlay();
  }, [clearOverlay, resetStreak]);

  useEffect(() => {
    let cancelled = false;
    loadFaceModels()
      .then(() => {
        if (!cancelled) setModelsReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setModelsError(
            'Face recognition models were not cached yet. Connect online once to cache /models/ for offline use.'
          );
        }
      });

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    resetStreak();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Browser camera API is unavailable. You can still test recognition using "Scan Photo File".'
        );
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 960 },
          height: { ideal: 540 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        'Camera permission was denied or no camera device was detected. You can use "Scan Photo File" below to test recognition.'
      );
      setCameraActive(false);
    }
  }, [resetStreak]);

  const drawOverlayBoxes = useCallback(
    (
      items: Array<{
        box: { x: number; y: number; width: number; height: number };
        color: string;
        label: string;
      }>,
      sourceWidth: number,
      sourceHeight: number,
      mirrorCoordinates: boolean
    ) => {
      const canvas = overlayRef.current;
      if (!canvas) return;
      const displayWidth = canvas.clientWidth;
      const displayHeight = canvas.clientHeight;
      if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
        canvas.width = displayWidth;
        canvas.height = displayHeight;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (items.length === 0 || sourceWidth <= 0 || sourceHeight <= 0) return;

      const scale = Math.max(
        displayWidth / sourceWidth,
        displayHeight / sourceHeight
      );
      const offsetX = (displayWidth - sourceWidth * scale) / 2;
      const offsetY = (displayHeight - sourceHeight * scale) / 2;

      for (const item of items) {
        const rawX = item.box.x * scale + offsetX;
        const drawY = item.box.y * scale + offsetY;
        const drawW = item.box.width * scale;
        const drawH = item.box.height * scale;
        const drawX = mirrorCoordinates ? displayWidth - rawX - drawW : rawX;

        ctx.lineWidth = 2.5;
        ctx.strokeStyle = item.color;
        ctx.strokeRect(drawX, drawY, drawW, drawH);

        ctx.font = '600 12px "DM Sans", sans-serif';
        const textWidth = ctx.measureText(item.label).width;
        const pillW = textWidth + 16;
        const pillH = 24;
        const pillY = Math.max(4, drawY - pillH - 6);
        const pillX = Math.max(
          4,
          Math.min(drawX, displayWidth - pillW - 4)
        );

        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, pillW, pillH, 6);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(item.label, pillX + 8, pillY + 16);
      }
    },
    []
  );

  const evaluateLiveFrame = useCallback(
    (
      detections: DetectedFace[],
      sourceWidth: number,
      sourceHeight: number
    ) => {
      const activePool = scopedStudentsRef.current;
      const allStudents = allPeopleRef.current;
      const activeYear = selectedYearRef.current;

      if (detections.length === 0) {
        resetStreak();
        drawOverlayBoxes([], sourceWidth, sourceHeight, true);
        return;
      }

      if (detections.length > 1) {
        resetStreak();
        drawOverlayBoxes(
          detections.map((d) => ({
            box: d.box,
            color: '#D97706',
            label: 'Multiple faces — one student at a time',
          })),
          sourceWidth,
          sourceHeight,
          true
        );
        setFeedback({
          status: 'rejected_quality',
          message:
            'Multiple faces detected. Ask students to step forward one at a time.',
          detectedAt: Date.now(),
        });
        return;
      }

      const det = detections[0];

      if (activePool.filter((p) => p.descriptors.length > 0).length === 0) {
        resetStreak();
        drawOverlayBoxes(
          [
            {
              box: det.box,
              color: '#475569',
              label: `No face samples in ${activeYear}`,
            },
          ],
          sourceWidth,
          sourceHeight,
          true
        );
        setFeedback({
          status: 'no_people',
          message: `No students with registered face photos in ${activeYear} yet.`,
          detectedAt: Date.now(),
        });
        return;
      }

      if (!det.quality.passed) {
        resetStreak();
        const reason =
          det.quality.reason ?? 'Face unclear — adjust framing and hold steady.';
        drawOverlayBoxes(
          [{ box: det.box, color: '#D97706', label: reason }],
          sourceWidth,
          sourceHeight,
          true
        );
        setFeedback({
          status: 'rejected_quality',
          message: reason,
          detectedAt: Date.now(),
        });
        return;
      }

      // Cross-year safety: verify the face isn't a stronger match in another year
      if (activeYear !== 'All Years' && allStudents.length > activePool.length) {
        const globalMatch = matchFaceStrictly(det.descriptor, allStudents);
        if (
          globalMatch.matched &&
          globalMatch.person &&
          globalMatch.person.academicYear !== activeYear
        ) {
          resetStreak();
          const msg = `${globalMatch.person.name} belongs to ${globalMatch.person.academicYear}. Switch year filter to mark.`;
          drawOverlayBoxes(
            [
              {
                box: det.box,
                color: '#D97706',
                label: `${globalMatch.person.name} (${globalMatch.person.academicYear})`,
              },
            ],
            sourceWidth,
            sourceHeight,
            true
          );
          setFeedback({
            status: 'rejected_quality',
            message: msg,
            detectedAt: Date.now(),
          });
          return;
        }
      }

      const strictMatch = matchFaceStrictly(det.descriptor, activePool);

      if (!strictMatch.matched || !strictMatch.person) {
        resetStreak();
        const isAmbiguous = strictMatch.reason === 'ambiguous_margin';
        const msg = isAmbiguous
          ? `Match rejected: insufficient margin between closest candidates (gap ${strictMatch.margin?.toFixed(2) ?? '0.00'}). Hold steady in clear light.`
          : 'Unrecognized face. No close match found in the selected cohort.';
        drawOverlayBoxes(
          [
            {
              box: det.box,
              color: '#DC2626',
              label: isAmbiguous
                ? 'Ambiguous Match — Rejected'
                : 'Unrecognized Face',
            },
          ],
          sourceWidth,
          sourceHeight,
          true
        );
        setFeedback({
          status: 'unrecognized',
          distance: Number.isFinite(strictMatch.distance)
            ? strictMatch.distance
            : undefined,
          margin: strictMatch.margin ?? undefined,
          message: msg,
          detectedAt: Date.now(),
        });
        return;
      }

      const candidate = strictMatch.person;
      const existingToday = todayAllRecordsRef.current.find(
        (r) => r.personId === candidate.id
      );

      if (existingToday) {
        resetStreak();
        drawOverlayBoxes(
          [
            {
              box: det.box,
              color: '#D97706',
              label: `${candidate.name} · Already Marked Today`,
            },
          ],
          sourceWidth,
          sourceHeight,
          true
        );
        setFeedback({
          status: 'already_marked',
          person: candidate,
          timestamp: existingToday.timestamp,
          distance: strictMatch.distance,
          margin: strictMatch.margin ?? undefined,
          message: `${candidate.name} (${candidate.academicYear}) was already marked present today at ${formatTime(existingToday.timestamp)}`,
          detectedAt: Date.now(),
        });
        return;
      }

      // Multi-frame consecutive confirmation
      const current = streakRef.current;
      if (current.personId === candidate.id) {
        current.count += 1;
        current.distances.push(strictMatch.distance);
        if (strictMatch.margin !== null) current.margins.push(strictMatch.margin);
      } else {
        streakRef.current = {
          personId: candidate.id,
          count: 1,
          distances: [strictMatch.distance],
          margins: strictMatch.margin !== null ? [strictMatch.margin] : [],
        };
      }

      const streak = streakRef.current;
      if (streak.count < REQUIRED_CONFIRMATION_FRAMES) {
        drawOverlayBoxes(
          [
            {
              box: det.box,
              color: '#1D4ED8',
              label: `Verifying ${candidate.name} (${streak.count}/${REQUIRED_CONFIRMATION_FRAMES})`,
            },
          ],
          sourceWidth,
          sourceHeight,
          true
        );
        setFeedback({
          status: 'verifying',
          person: candidate,
          distance: strictMatch.distance,
          margin: strictMatch.margin ?? undefined,
          streakCount: streak.count,
          streakRequired: REQUIRED_CONFIRMATION_FRAMES,
          message: `Verifying ${candidate.name} (${candidate.academicYear}) — hold still (${streak.count}/${REQUIRED_CONFIRMATION_FRAMES} consecutive clear frames)...`,
          detectedAt: Date.now(),
        });
        return;
      }

      const avgDist =
        streak.distances.reduce((a, b) => a + b, 0) / streak.distances.length;
      const avgMargin =
        streak.margins.length > 0
          ? streak.margins.reduce((a, b) => a + b, 0) / streak.margins.length
          : undefined;

      resetStreak();

      if (avgDist > MAX_MATCH_DISTANCE) {
        setFeedback({
          status: 'unrecognized',
          distance: avgDist,
          message: 'Verification confidence dropped below strict threshold.',
          detectedAt: Date.now(),
        });
        return;
      }

      const dateNowStr = getLocalDateStr();
      const result = onMarkRef.current(
        candidate.id,
        dateNowStr,
        avgDist,
        avgMargin
      );

      drawOverlayBoxes(
        [
          {
            box: det.box,
            color: '#16A34A',
            label: `${candidate.name} · Marked Present`,
          },
        ],
        sourceWidth,
        sourceHeight,
        true
      );

      if (result.status === 'marked') {
        setFeedback({
          status: 'marked',
          person: candidate,
          timestamp: result.record.timestamp,
          distance: avgDist,
          margin: avgMargin,
          message: `Verified across ${REQUIRED_CONFIRMATION_FRAMES} frames · Marked Present for ${candidate.name} (${candidate.academicYear})`,
          detectedAt: Date.now(),
        });
      } else {
        setFeedback({
          status: 'already_marked',
          person: candidate,
          timestamp: result.record.timestamp,
          distance: avgDist,
          margin: avgMargin,
          message: `${candidate.name} was already marked present today at ${formatTime(result.record.timestamp)}`,
          detectedAt: Date.now(),
        });
      }
    },
    [drawOverlayBoxes, resetStreak]
  );

  useEffect(() => {
    if (!cameraActive || !modelsReady) return;

    let running = false;
    scanTimerRef.current = window.setInterval(async () => {
      const video = videoRef.current;
      if (running || !video || video.readyState < 2 || video.videoWidth === 0) {
        return;
      }
      running = true;
      try {
        const detections = await detectFacesInFrame(video, false, 'tiny');
        evaluateLiveFrame(detections, video.videoWidth, video.videoHeight);
      } catch {
        // Ignore transient frame read errors
      } finally {
        running = false;
      }
    }, 320);

    return () => {
      if (scanTimerRef.current !== null) {
        window.clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [cameraActive, modelsReady, evaluateLiveFrame]);

  const handleScanPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanningPhoto(true);
    setCameraError(null);
    resetStreak();

    try {
      if (scopedStudents.filter((p) => p.descriptors.length > 0).length === 0) {
        setFeedback({
          status: 'no_people',
          message: `No students with registered face photos in ${selectedYear}.`,
          detectedAt: Date.now(),
        });
        return;
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });
      const img = await loadImageElement(dataUrl);

      const [tinyDetections, ssdDetections] = await Promise.all([
        detectFacesInFrame(img, true, 'tiny'),
        detectFacesInFrame(img, true, 'ssd'),
      ]);

      if (tinyDetections.length === 0 || ssdDetections.length === 0) {
        setFeedback({
          status: 'rejected_quality',
          message: `No clear face verified by both detectors in "${file.name}". Use a sharp frontal photo.`,
          detectedAt: Date.now(),
        });
        return;
      }

      if (tinyDetections.length > 1 || ssdDetections.length > 1) {
        setFeedback({
          status: 'rejected_quality',
          message:
            'Multiple faces detected in photo. Upload a single-student portrait.',
          detectedAt: Date.now(),
        });
        return;
      }

      const tinyFace = tinyDetections[0];
      const ssdFace = ssdDetections[0];

      if (!tinyFace.quality.passed || !ssdFace.quality.passed) {
        setFeedback({
          status: 'rejected_quality',
          message:
            tinyFace.quality.reason ??
            ssdFace.quality.reason ??
            'Photo failed sharpness or frontal orientation checks.',
          detectedAt: Date.now(),
        });
        return;
      }

      if (selectedYear !== 'All Years' && people.length > scopedStudents.length) {
        const globalSsd = matchFaceStrictly(ssdFace.descriptor, people);
        if (
          globalSsd.matched &&
          globalSsd.person &&
          globalSsd.person.academicYear !== selectedYear
        ) {
          setFeedback({
            status: 'rejected_quality',
            message: `${globalSsd.person.name} belongs to ${globalSsd.person.academicYear}. Switch year filter to mark.`,
            detectedAt: Date.now(),
          });
          return;
        }
      }

      const tinyMatch = matchFaceStrictly(tinyFace.descriptor, scopedStudents);
      const ssdMatch = matchFaceStrictly(ssdFace.descriptor, scopedStudents);

      if (
        !tinyMatch.matched ||
        !ssdMatch.matched ||
        !tinyMatch.person ||
        !ssdMatch.person ||
        tinyMatch.person.id !== ssdMatch.person.id
      ) {
        setFeedback({
          status: 'unrecognized',
          message:
            'Unrecognized or ambiguous face. Both verification passes must strictly agree.',
          detectedAt: Date.now(),
        });
        return;
      }

      const avgDist = (tinyMatch.distance + ssdMatch.distance) / 2;
      const avgMargin =
        tinyMatch.margin !== null && ssdMatch.margin !== null
          ? (tinyMatch.margin + ssdMatch.margin) / 2
          : undefined;

      const result = onMarkAttendance(
        ssdMatch.person.id,
        todayStr,
        avgDist,
        avgMargin
      );

      if (result.status === 'marked') {
        setFeedback({
          status: 'marked',
          person: ssdMatch.person,
          timestamp: result.record.timestamp,
          distance: avgDist,
          margin: avgMargin,
          message: `Dual-pass verified · Marked Present for ${ssdMatch.person.name} (${ssdMatch.person.academicYear})`,
          detectedAt: Date.now(),
        });
      } else {
        setFeedback({
          status: 'already_marked',
          person: ssdMatch.person,
          timestamp: result.record.timestamp,
          distance: avgDist,
          margin: avgMargin,
          message: `${ssdMatch.person.name} was already marked present today at ${formatTime(result.record.timestamp)}`,
          detectedAt: Date.now(),
        });
      }
    } catch {
      setCameraError('Could not scan the uploaded photo.');
    } finally {
      setScanningPhoto(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Daily Face Attendance
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 mt-1">
            <span>{formatDateReadable(todayStr)}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                todayIsWorking
                  ? 'text-emerald-700 font-medium'
                  : 'text-amber-700 font-medium'
              }
            >
              {todayIsWorking ? 'Scheduled Working Day' : 'Scheduled Holiday'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {countByYear[selectedYear].present} of{' '}
              {countByYear[selectedYear].enrolled} present in {selectedYear}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            onChange={handleScanPhotoFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            disabled={!modelsReady || scanningPhoto}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ImageUp className="w-3.5 h-3.5" />
            {scanningPhoto ? 'Verifying Photo...' : 'Scan Photo File'}
          </button>

          {cameraActive ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <CameraOff className="w-3.5 h-3.5" />
              Stop Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={startCamera}
              disabled={!modelsReady}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              {modelsReady ? 'Start Camera' : 'Loading Models...'}
            </button>
          )}
        </div>
      </div>

      {/* Year-Wise Attendance Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {YEAR_OPTIONS.map((yr) => {
            const active = selectedYear === yr;
            const stats = countByYear[yr];
            return (
              <button
                key={yr}
                type="button"
                onClick={() => onSelectYear(yr)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {yr} ({stats.present}/{stats.enrolled})
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" />
          Strict {REQUIRED_CONFIRMATION_FRAMES}-frame confirmation & sharpness gate active
        </span>
      </div>

      {!isOnline && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Offline mode: Camera check-ins work normally and are saved locally for automatic sync. Editing past check-in records is enabled when online.
          </span>
        </div>
      )}

      {!todayIsWorking && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Today is configured as a <strong className="font-semibold">Holiday</strong>. Attendance can still be recorded if students check in, or you can override today in Calendar.
          </span>
        </div>
      )}

      {modelsError && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{modelsError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Camera Viewport & Verification Status */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="relative aspect-video w-full bg-slate-950 flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                muted
                playsInline
                className={`w-full h-full object-cover -scale-x-100 ${
                  cameraActive ? 'block' : 'hidden'
                }`}
              />
              <canvas
                ref={overlayRef}
                className={`absolute inset-0 w-full h-full pointer-events-none ${
                  cameraActive ? 'block' : 'hidden'
                }`}
              />

              {!cameraActive && (
                <div className="text-center px-6 py-12 max-w-md">
                  <div className="w-12 h-12 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center mx-auto mb-4">
                    <Camera className="w-6 h-6" />
                  </div>
                  <h2 className="text-base font-semibold text-white">
                    {selectedYear} Attendance Scanner
                  </h2>
                  <p className="text-sm text-slate-400 mt-1.5 mb-5">
                    {scopedStudents.length === 0
                      ? `Enroll at least one student in ${selectedYear} before scanning attendance.`
                      : `Requires ${REQUIRED_CONFIRMATION_FRAMES} consecutive sharp, frontal frames with strict identity margin before marking Present.`}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={startCamera}
                      disabled={!modelsReady}
                      className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {modelsReady ? 'Start Camera' : 'Loading Face Models...'}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenAddPerson}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <UserPlus className="w-4 h-4" />
                      Add Student
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Recognition Status Footer */}
            <div className="px-5 py-4 border-t border-slate-200 bg-white">
              {cameraError ? (
                <div className="flex items-start gap-2.5 text-sm text-red-700">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{cameraError}</span>
                </div>
              ) : feedback ? (
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {feedback.status === 'marked' && (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    )}
                    {feedback.status === 'verifying' && (
                      <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
                    )}
                    {(feedback.status === 'already_marked' ||
                      feedback.status === 'rejected_quality') && (
                      <Clock className="w-5 h-5 text-amber-600 shrink-0" />
                    )}
                    {(feedback.status === 'unrecognized' ||
                      feedback.status === 'no_people') && (
                      <UserX className="w-5 h-5 text-red-600 shrink-0" />
                    )}

                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {feedback.status === 'marked' && 'Present Marked'}
                        {feedback.status === 'verifying' &&
                          `Verifying Identity (${feedback.streakCount ?? 1}/${feedback.streakRequired ?? REQUIRED_CONFIRMATION_FRAMES})`}
                        {feedback.status === 'already_marked' &&
                          'Already Marked Today'}
                        {feedback.status === 'rejected_quality' &&
                          'Frame Rejected — Adjust Pose or Focus'}
                        {feedback.status === 'unrecognized' &&
                          'Unrecognized Face'}
                        {feedback.status === 'no_people' &&
                          `No Registered Faces in ${selectedYear}`}
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {feedback.message}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {feedback.timestamp && (
                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        {formatTime(feedback.timestamp)}
                      </p>
                    )}
                    {feedback.distance !== undefined && (
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                        dist {feedback.distance.toFixed(2)}
                        {feedback.margin !== undefined
                          ? ` · gap +${feedback.margin.toFixed(2)}`
                          : ''}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-4 text-sm text-slate-500">
                  <span>
                    {cameraActive
                      ? `Scanning live feed for ${selectedYear} students (${REQUIRED_CONFIRMATION_FRAMES} consecutive clear frames required)...`
                      : `Start camera or scan a photo file to mark ${selectedYear} attendance.`}
                  </span>
                  <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                    {todayStr}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Today's Checked-In Roster for Selected Year */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Marked Today · {selectedYear}
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {todayScopedRecords.length} of {scopedStudents.length} students checked in
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {todayStr}
            </span>
          </div>

          {todayScopedRecords.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-slate-600 font-medium">
                No check-ins recorded yet for {selectedYear}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Attendance is recorded once per student per day after multi-frame verification.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 max-h-[440px] overflow-y-auto">
              {todayScopedRecords.map((record) => {
                const student = peopleMap.get(record.personId);
                if (!student) return null;
                const isEditingThis = editingRecordId === record.id;

                return (
                  <li key={record.id} className="px-5 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <PersonAvatar
                          name={student.name}
                          photo={student.photos[0]}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {student.name}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {student.roleOrId}
                            {selectedYear === 'All Years'
                              ? ` · ${student.academicYear}`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-medium text-emerald-700">
                          Present
                          {record.syncStatus === 'pending' && (
                            <span className="text-amber-700"> · Queued</span>
                          )}
                        </p>
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          {formatTime(record.timestamp)}
                        </p>
                      </div>
                    </div>

                    {isOnline && (
                      <div className="flex items-center justify-end gap-2">
                        {isEditingThis ? (
                          <div className="flex items-center gap-1.5 w-full justify-end">
                            <input
                              type="time"
                              aria-label={`Edit check-in time for ${student.name}`}
                              value={editTimeValue}
                              onChange={(e) => setEditTimeValue(e.target.value)}
                              className="px-2 py-1 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onUpsertAttendanceRecord(
                                  student.id,
                                  todayStr,
                                  editTimeValue
                                );
                                setEditingRecordId(null);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRecordId(null)}
                              className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRecordId(record.id);
                                setEditTimeValue(toHHMM(record.timestamp));
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit Time
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteAttendanceRecord(record.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:text-red-800"
                            >
                              <Trash2 className="w-3 h-3" />
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
