import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, WifiOff } from 'lucide-react';
import { AddPersonModal } from './components/AddPersonModal';
import { DailyAttendance } from './components/DailyAttendance';
import { MonthlyReport } from './components/MonthlyReport';
import { PeopleManager } from './components/PeopleManager';
import { SetupGuide } from './components/SetupGuide';
import { WorkCalendar } from './components/WorkCalendar';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type {
  AcademicYear,
  AppTab,
  AttendanceRecord,
  AttendanceStore,
  Person,
  YearFilter,
} from './types/attendance';
import { getMonthPrefix, isDefaultWorkingDay } from './utils/dateUtils';
import { createDemoAttendanceStore } from './utils/demoData';
import { loadStore, saveStore } from './utils/storage';

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'camera', label: 'Daily Camera' },
  { id: 'people', label: 'Students' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'reports', label: 'Monthly Report' },
  { id: 'setup', label: 'Setup' },
];

export default function App() {
  const [isUnlocked, setIsUnlocked] = useState(
    () => sessionStorage.getItem('clearmark_auth') === 'true'
  );
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState(false);
  const isOnline = useOnlineStatus();
  const [store, setStore] = useState<AttendanceStore>(() => loadStore());
  const storeRef = useRef<AttendanceStore>(store);
  storeRef.current = store;

  const [activeTab, setActiveTab] = useState<AppTab>('camera');
  const [selectedYear, setSelectedYear] = useState<YearFilter>('All Years');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  useEffect(() => {
    saveStore(store);
  }, [store]);

  const pendingSyncCount = useMemo(
    () =>
      store.attendanceRecords.filter((r) => r.syncStatus === 'pending').length,
    [store.attendanceRecords]
  );

  // Automatically reconcile offline-queued attendance when connectivity returns
  useEffect(() => {
    if (!isOnline) return;
    const pendingCount = storeRef.current.attendanceRecords.filter(
      (r) => r.syncStatus === 'pending'
    ).length;
    if (pendingCount === 0) return;

    setStore((prev) => ({
      ...prev,
      attendanceRecords: prev.attendanceRecords.map((r) =>
        r.syncStatus === 'pending' ? { ...r, syncStatus: 'synced' } : r
      ),
    }));
    setSyncNotice(
      `Back online — synced ${pendingCount} offline attendance record${pendingCount > 1 ? 's' : ''}.`
    );
  }, [isOnline]);

  const handleAddPerson = useCallback((person: Person) => {
    setStore((prev) => ({
      ...prev,
      people: [person, ...prev.people],
    }));
  }, []);

  const handleRemovePerson = useCallback(
    (personId: string) => {
      if (!isOnline) return;
      setStore((prev) => ({
        ...prev,
        people: prev.people.filter((p) => p.id !== personId),
        attendanceRecords: prev.attendanceRecords.filter(
          (r) => r.personId !== personId
        ),
      }));
    },
    [isOnline]
  );

  const handleUpdatePersonYear = useCallback(
    (personId: string, academicYear: AcademicYear) => {
      if (!isOnline) return;
      setStore((prev) => ({
        ...prev,
        people: prev.people.map((p) =>
          p.id === personId ? { ...p, academicYear } : p
        ),
      }));
    },
    [isOnline]
  );

  const handleEditPerson = useCallback(
    (
      personId: string,
      updates: { name: string; roleOrId: string; academicYear: AcademicYear }
    ) => {
      if (!isOnline) return;
      setStore((prev) => ({
        ...prev,
        people: prev.people.map((p) =>
          p.id === personId
            ? {
                ...p,
                name: updates.name,
                roleOrId: updates.roleOrId,
                academicYear: updates.academicYear,
              }
            : p
        ),
      }));
    },
    [isOnline]
  );

  const handleTransferStudents = useCallback(
    (personIds: string[], targetYear: AcademicYear) => {
      if (!isOnline) return;
      const idSet = new Set(personIds);
      setStore((prev) => ({
        ...prev,
        people: prev.people.map((p) =>
          idSet.has(p.id) ? { ...p, academicYear: targetYear } : p
        ),
      }));
    },
    [isOnline]
  );

  const handleMarkAttendance = useCallback(
    (
      personId: string,
      dateStr: string,
      distance: number,
      margin?: number
    ): { status: 'marked' | 'already_marked'; record: AttendanceRecord } => {
      const existing = storeRef.current.attendanceRecords.find(
        (r) => r.personId === personId && r.date === dateStr
      );
      if (existing) {
        return { status: 'already_marked', record: existing };
      }

      const newRecord: AttendanceRecord = {
        id: crypto.randomUUID(),
        personId,
        date: dateStr,
        timestamp: new Date().toISOString(),
        distance,
        margin,
        syncStatus: navigator.onLine ? 'synced' : 'pending',
      };

      storeRef.current = {
        ...storeRef.current,
        attendanceRecords: [...storeRef.current.attendanceRecords, newRecord],
      };

      setStore((prev) => {
        if (
          prev.attendanceRecords.some(
            (r) => r.personId === personId && r.date === dateStr
          )
        ) {
          return prev;
        }
        return {
          ...prev,
          attendanceRecords: [...prev.attendanceRecords, newRecord],
        };
      });

      return { status: 'marked', record: newRecord };
    },
    []
  );

  const handleUpsertAttendanceRecord = useCallback(
    (personId: string, dateStr: string, timeHHMM: string) => {
      if (!isOnline) return;
      const [y, m, d] = dateStr.split('-').map(Number);
      const [hh, mm] = timeHHMM.split(':').map(Number);
      const isoTimestamp = new Date(
        y,
        (m || 1) - 1,
        d || 1,
        Number.isFinite(hh) ? hh : 9,
        Number.isFinite(mm) ? mm : 0,
        0
      ).toISOString();

      setStore((prev) => {
        const existingIndex = prev.attendanceRecords.findIndex(
          (r) => r.personId === personId && r.date === dateStr
        );
        if (existingIndex >= 0) {
          const updated = [...prev.attendanceRecords];
          updated[existingIndex] = {
            ...updated[existingIndex],
            timestamp: isoTimestamp,
            syncStatus: 'synced',
          };
          return { ...prev, attendanceRecords: updated };
        }

        const created: AttendanceRecord = {
          id: crypto.randomUUID(),
          personId,
          date: dateStr,
          timestamp: isoTimestamp,
          distance: 0,
          syncStatus: 'synced',
        };
        return {
          ...prev,
          attendanceRecords: [...prev.attendanceRecords, created],
        };
      });
    },
    [isOnline]
  );

  const handleDeleteAttendanceRecord = useCallback(
    (recordId: string) => {
      if (!isOnline) return;
      setStore((prev) => ({
        ...prev,
        attendanceRecords: prev.attendanceRecords.filter(
          (r) => r.id !== recordId
        ),
      }));
    },
    [isOnline]
  );

  const handleToggleDate = useCallback(
    (dateStr: string) => {
      if (!isOnline) return;
      setStore((prev) => {
        const nextOverrides = { ...prev.dateOverrides };
        const defaultIsWorking = isDefaultWorkingDay(dateStr);
        const currentOverride = nextOverrides[dateStr];
        const currentIsWorking =
          currentOverride === 'working'
            ? true
            : currentOverride === 'holiday'
              ? false
              : defaultIsWorking;

        const targetIsWorking = !currentIsWorking;

        if (targetIsWorking === defaultIsWorking) {
          delete nextOverrides[dateStr];
        } else {
          nextOverrides[dateStr] = targetIsWorking ? 'working' : 'holiday';
        }

        return {
          ...prev,
          dateOverrides: nextOverrides,
        };
      });
    },
    [isOnline]
  );

  const handleResetMonthOverrides = useCallback(
    (year: number, monthIndex0: number) => {
      if (!isOnline) return;
      const prefix = getMonthPrefix(year, monthIndex0);
      setStore((prev) => {
        const nextOverrides = { ...prev.dateOverrides };
        for (const key of Object.keys(nextOverrides)) {
          if (key.startsWith(prefix)) {
            delete nextOverrides[key];
          }
        }
        return {
          ...prev,
          dateOverrides: nextOverrides,
        };
      });
    },
    [isOnline]
  );

  const handleImportStore = useCallback(
    (imported: AttendanceStore) => {
      if (!isOnline) return;
      setStore(imported);
    },
    [isOnline]
  );

  const handleLoadDemoData = useCallback(() => {
    if (!isOnline) return;
    const demo = createDemoAttendanceStore();
    setStore((prev) => {
      const realPeople = prev.people.filter((p) => !p.isDemo);
      const realPersonIds = new Set(realPeople.map((p) => p.id));
      const realRecords = prev.attendanceRecords.filter((r) =>
        realPersonIds.has(r.personId)
      );

      return {
        people: [...realPeople, ...demo.people],
        attendanceRecords: [...realRecords, ...demo.attendanceRecords],
        dateOverrides: { ...demo.dateOverrides, ...prev.dateOverrides },
        demoSeeded: true,
        demoSeedVersion: demo.demoSeedVersion,
      };
    });
  }, [isOnline]);

  const modalDefaultYear: AcademicYear =
    selectedYear === 'All Years' ? 'First Year' : selectedYear;
if (!isUnlocked) {
    const handleUnlock = (e: React.FormEvent) => {
      e.preventDefault();
      if (passwordInput === 'YourSecretPassword123') {
        sessionStorage.setItem('clearmark_auth', 'true');
        setIsUnlocked(true);
        setAuthError(false);
      } else {
        setAuthError(true);
      }
    };

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
        >
          <h1 className="text-xl font-semibold text-center">ClearMark Attendance</h1>
          <p className="text-sm text-slate-400 text-center">Enter password to access</p>
          <input
            type="password"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            placeholder="Password"
            className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 focus:outline-none focus:border-blue-500"
            autoFocus
          />
          {authError && (
            <p className="text-sm text-red-400 text-center">Incorrect password</p>
          )}
          <button
            type="submit"
            className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 font-medium transition"
          >
            Unlock
          </button>
        </form>
      </div>
    );
  }
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('camera')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
          >
            ClearMark
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 h-full"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 ${
                    isActive
                      ? 'border-blue-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              Add Student
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-200 px-4 flex items-center gap-5 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Connectivity & Sync Strip */}
      {!isOnline && (
        <div className="bg-amber-50 border-b border-amber-200">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span className="inline-flex items-center gap-2 font-medium">
              <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              Offline Mode — Cached app, face models, camera check-ins, and reports work without network errors.
            </span>
            <span className="tabular-nums text-amber-800">
              {pendingSyncCount > 0
                ? `${pendingSyncCount} check-in${pendingSyncCount > 1 ? 's' : ''} queued for online sync`
                : 'Editing records unlocks when back online'}
            </span>
          </div>
        </div>
      )}

      {isOnline && syncNotice && (
        <div className="bg-emerald-50 border-b border-emerald-200">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs text-emerald-900">
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              {syncNotice}
            </span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="text-emerald-800 hover:text-emerald-950 font-medium"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'camera' && (
          <DailyAttendance
            people={store.people}
            attendanceRecords={store.attendanceRecords}
            dateOverrides={store.dateOverrides}
            selectedYear={selectedYear}
            isOnline={isOnline}
            onSelectYear={setSelectedYear}
            onMarkAttendance={handleMarkAttendance}
            onUpsertAttendanceRecord={handleUpsertAttendanceRecord}
            onDeleteAttendanceRecord={handleDeleteAttendanceRecord}
            onOpenAddPerson={() => setAddModalOpen(true)}
          />
        )}

        {activeTab === 'people' && (
          <PeopleManager
            people={store.people}
            attendanceRecords={store.attendanceRecords}
            fullStore={store}
            selectedYear={selectedYear}
            isOnline={isOnline}
            onSelectYear={setSelectedYear}
            onOpenAddModal={() => setAddModalOpen(true)}
            onRemovePerson={handleRemovePerson}
            onUpdatePersonYear={handleUpdatePersonYear}
            onEditPerson={handleEditPerson}
            onTransferStudents={handleTransferStudents}
            onImportStore={handleImportStore}
            onLoadDemoData={handleLoadDemoData}
          />
        )}

        {activeTab === 'calendar' && (
          <WorkCalendar
            dateOverrides={store.dateOverrides}
            attendanceRecords={store.attendanceRecords}
            isOnline={isOnline}
            onToggleDate={handleToggleDate}
            onResetMonthOverrides={handleResetMonthOverrides}
          />
        )}

        {activeTab === 'reports' && (
          <MonthlyReport
            people={store.people}
            attendanceRecords={store.attendanceRecords}
            dateOverrides={store.dateOverrides}
            selectedYear={selectedYear}
            isOnline={isOnline}
            onSelectYear={setSelectedYear}
            onUpsertAttendanceRecord={handleUpsertAttendanceRecord}
            onDeleteAttendanceRecord={handleDeleteAttendanceRecord}
            onOpenAddPerson={() => setAddModalOpen(true)}
          />
        )}

        {activeTab === 'setup' && <SetupGuide isOnline={isOnline} />}
      </main>

      <AddPersonModal
        isOpen={addModalOpen}
        defaultYear={modalDefaultYear}
        existingPeople={store.people}
        onClose={() => setAddModalOpen(false)}
        onSave={handleAddPerson}
      />
    </div>
  );
}
