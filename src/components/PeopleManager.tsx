import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Database,
  Download,
  Pencil,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ACADEMIC_YEARS,
  type AcademicYear,
  type AttendanceRecord,
  type AttendanceStore,
  type Person,
  type YearFilter,
} from '../types/attendance';
import { formatDateReadable, getLocalDateStr } from '../utils/dateUtils';
import { validateImportedStore } from '../utils/storage';
import { PersonAvatar } from './PersonAvatar';

interface PeopleManagerProps {
  people: Person[];
  attendanceRecords: AttendanceRecord[];
  fullStore: AttendanceStore;
  selectedYear: YearFilter;
  isOnline: boolean;
  onSelectYear: (year: YearFilter) => void;
  onOpenAddModal: () => void;
  onRemovePerson: (personId: string) => void;
  onUpdatePersonYear: (personId: string, year: AcademicYear) => void;
  onEditPerson: (
    personId: string,
    updates: { name: string; roleOrId: string; academicYear: AcademicYear }
  ) => void;
  onTransferStudents: (personIds: string[], targetYear: AcademicYear) => void;
  onImportStore: (store: AttendanceStore) => void;
  onLoadDemoData: () => void;
}

const YEAR_OPTIONS: YearFilter[] = ['All Years', ...ACADEMIC_YEARS];

export function PeopleManager({
  people,
  attendanceRecords,
  fullStore,
  selectedYear,
  isOnline,
  onSelectYear,
  onOpenAddModal,
  onRemovePerson,
  onUpdatePersonYear,
  onEditPerson,
  onTransferStudents,
  onImportStore,
  onLoadDemoData,
}: PeopleManagerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [transferModalIds, setTransferModalIds] = useState<string[] | null>(null);
  const [targetTransferYear, setTargetTransferYear] =
    useState<AcademicYear>('Third Year');
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [editName, setEditName] = useState('');
  const [editRoleOrId, setEditRoleOrId] = useState('');
  const [editYear, setEditYear] = useState<AcademicYear>('First Year');
  const [editError, setEditError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    message: string;
    targetYear?: AcademicYear;
  } | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const attendanceCountsByPerson = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rec of attendanceRecords) {
      counts.set(rec.personId, (counts.get(rec.personId) ?? 0) + 1);
    }
    return counts;
  }, [attendanceRecords]);

  const countsByYear = useMemo(() => {
    const map: Record<YearFilter, number> = {
      'All Years': people.length,
      'First Year': 0,
      'Second Year': 0,
      'Third Year': 0,
      'Fourth Year': 0,
    };
    for (const p of people) {
      map[p.academicYear] = (map[p.academicYear] ?? 0) + 1;
    }
    return map;
  }, [people]);

  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return people.filter((p) => {
      if (selectedYear !== 'All Years' && p.academicYear !== selectedYear) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.roleOrId.toLowerCase().includes(q) ||
        p.academicYear.toLowerCase().includes(q)
      );
    });
  }, [people, selectedYear, searchQuery]);

  useEffect(() => {
    const visibleSet = new Set(filteredPeople.map((p) => p.id));
    setSelectedIds((prev) => prev.filter((id) => visibleSet.has(id)));
  }, [filteredPeople]);

  const allVisibleSelected =
    filteredPeople.length > 0 &&
    filteredPeople.every((p) => selectedIds.includes(p.id));

  const personPendingRemoval = useMemo(
    () => people.find((p) => p.id === confirmRemoveId) ?? null,
    [people, confirmRemoveId]
  );

  const studentsInTransferModal = useMemo(() => {
    if (!transferModalIds) return [];
    const idSet = new Set(transferModalIds);
    return people.filter((p) => idSet.has(p.id));
  }, [people, transferModalIds]);

  const toggleSelectAllVisible = () => {
    if (!isOnline) return;
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredPeople.map((p) => p.id));
    }
  };

  const toggleRowSelect = (personId: string) => {
    if (!isOnline) return;
    setSelectedIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId]
    );
  };

  const openEditModal = (person: Person) => {
    if (!isOnline) return;
    setEditingPerson(person);
    setEditName(person.name);
    setEditRoleOrId(person.roleOrId);
    setEditYear(person.academicYear);
    setEditError(null);
  };

  const handleConfirmEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPerson || !isOnline) return;
    const trimmedName = editName.trim();
    const trimmedRole = editRoleOrId.trim();
    if (!trimmedName) {
      setEditError('Please enter the student name.');
      return;
    }
    if (!trimmedRole) {
      setEditError('Please enter a Roll No. or Student ID.');
      return;
    }

    onEditPerson(editingPerson.id, {
      name: trimmedName,
      roleOrId: trimmedRole,
      academicYear: editYear,
    });
    setActionNotice({
      message: `Updated record for ${trimmedName} (${trimmedRole} · ${editYear}).`,
      targetYear: editYear,
    });
    setEditingPerson(null);
  };

  const openTransferModalFor = (ids: string[]) => {
    if (!isOnline || ids.length === 0) return;
    const firstStudent = people.find((p) => p.id === ids[0]);
    const currentIdx = firstStudent
      ? ACADEMIC_YEARS.indexOf(firstStudent.academicYear)
      : 0;
    const defaultNext =
      ACADEMIC_YEARS[Math.min(ACADEMIC_YEARS.length - 1, currentIdx + 1)];
    setTargetTransferYear(defaultNext);
    setTransferModalIds(ids);
  };

  const handleConfirmTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !transferModalIds || transferModalIds.length === 0) return;

    const count = transferModalIds.length;
    const singleStudent =
      count === 1 ? people.find((p) => p.id === transferModalIds[0]) : null;

    onTransferStudents(transferModalIds, targetTransferYear);
    setTransferModalIds(null);
    setSelectedIds([]);

    setActionNotice({
      message: singleStudent
        ? `Transferred ${singleStudent.name} (${singleStudent.academicYear}) to ${targetTransferYear}.`
        : `Transferred ${count} selected students to ${targetTransferYear}.`,
      targetYear: targetTransferYear,
    });
  };

  const handleInlineYearChange = (person: Person, newYear: AcademicYear) => {
    if (!isOnline || person.academicYear === newYear) return;
    onUpdatePersonYear(person.id, newYear);
    setActionNotice({
      message: `Transferred ${person.name} from ${person.academicYear} to ${newYear}.`,
      targetYear: newYear,
    });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(fullStore, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clearmark-backup-${getLocalDateStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateImportedStore(parsed);
      if (!validated) {
        setImportFeedback('Invalid backup file format.');
        return;
      }
      onImportStore(validated);
      setImportFeedback(
        `Imported ${validated.people.length} students and ${validated.attendanceRecords.length} attendance records.`
      );
    } catch {
      setImportFeedback('Could not read JSON backup file.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Student Directory
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Student roster across First Year through Fourth Year.{' '}
            <span className="font-medium text-slate-900 tabular-nums">
              {people.length} enrolled
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              onLoadDemoData();
              setActionNotice({
                message:
                  'Loaded 2 sample students with reference photos and whole-month attendance records.',
              });
            }}
            disabled={!isOnline}
            title={!isOnline ? 'Connect to internet to load sample records' : undefined}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            Load Sample Students
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            disabled={!isOnline}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Student
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Offline mode: You can browse enrolled students and export backups. Connect to the internet to edit student details, transfer years, or delete records.
          </span>
        </div>
      )}

      {/* Year Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {YEAR_OPTIONS.map((yr) => {
          const active = selectedYear === yr;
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
              {yr} ({countsByYear[yr]})
            </button>
          );
        })}
      </div>

      {actionNotice && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{actionNotice.message}</span>
          </div>
          <div className="flex items-center gap-3">
            {actionNotice.targetYear &&
              selectedYear !== actionNotice.targetYear && (
                <button
                  type="button"
                  onClick={() => {
                    if (actionNotice.targetYear) {
                      onSelectYear(actionNotice.targetYear);
                    }
                    setActionNotice(null);
                  }}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  View {actionNotice.targetYear}
                </button>
              )}
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-950"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {importFeedback && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-700">
          <span>{importFeedback}</span>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            className="text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {people.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-4">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            No students enrolled yet
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5 mb-6">
            Add students by Academic Year (First Year to Fourth Year) or load the 2-student whole-month sample with photos to preview XY reports.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              Add First Student
            </button>
            {isOnline && (
              <button
                type="button"
                onClick={onLoadDemoData}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
              >
                <Database className="w-4 h-4" />
                Load Sample Students
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <div className="relative w-full sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name, roll no., or year..."
                  className="w-full pl-9 pr-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-700"
                />
              </div>

              {selectedIds.length > 0 && isOnline && (
                <button
                  type="button"
                  onClick={() => openTransferModalFor(selectedIds)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Transfer Selected ({selectedIds.length})
                </button>
              )}
            </div>

            <span className="text-xs text-slate-500 tabular-nums">
              Showing {filteredPeople.length} of {people.length} students
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible students"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      disabled={!isOnline || filteredPeople.length === 0}
                      className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 disabled:opacity-40"
                    />
                  </th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Roll No. / ID</th>
                  <th className="py-3 px-4">Academic Year</th>
                  <th className="py-3 px-4 text-right">Face Samples</th>
                  <th className="py-3 px-4 text-right">Total Days Present</th>
                  <th className="py-3 px-4">Enrolled</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredPeople.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                      No students found in {selectedYear}
                      {searchQuery ? ` matching "${searchQuery}"` : ''}.
                    </td>
                  </tr>
                ) : (
                  filteredPeople.map((person) => {
                    const totalDays = attendanceCountsByPerson.get(person.id) ?? 0;
                    const createdDateStr = getLocalDateStr(new Date(person.createdAt));
                    const isChecked = selectedIds.includes(person.id);

                    return (
                      <tr
                        key={person.id}
                        className={`transition-colors ${
                          isChecked ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            aria-label={`Select ${person.name}`}
                            checked={isChecked}
                            disabled={!isOnline}
                            onChange={() => toggleRowSelect(person.id)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 disabled:opacity-40"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <PersonAvatar
                              name={person.name}
                              photo={person.photos[0]}
                              size="sm"
                            />
                            <div>
                              <span className="font-medium text-slate-900">
                                {person.name}
                              </span>
                              {person.isDemo && (
                                <p className="text-[11px] text-slate-400">
                                  Sample Record
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-mono text-xs">
                          {person.roleOrId}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Academic year for ${person.name}`}
                            value={person.academicYear}
                            disabled={!isOnline}
                            onChange={(e) =>
                              handleInlineYearChange(
                                person,
                                e.target.value as AcademicYear
                              )
                            }
                            className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:border-blue-700 disabled:opacity-60"
                          >
                            {ACADEMIC_YEARS.map((yr) => (
                              <option key={yr} value={yr}>
                                {yr}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {person.descriptors.length}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-900 font-medium tabular-nums">
                          {totalDays}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 tabular-nums">
                          {formatDateReadable(createdDateStr)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(person)}
                              disabled={!isOnline}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openTransferModalFor([person.id])}
                              disabled={!isOnline}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              Transfer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(person.id)}
                              disabled={!isOnline}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Student Record Modal */}
      {editingPerson && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-student-title"
        >
          <form
            onSubmit={handleConfirmEdit}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2
                  id="edit-student-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Edit Student Record
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update student name, Roll No. / ID, or academic year.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPerson(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                aria-label="Close edit modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label
                  htmlFor="edit-student-name"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Student Name
                </label>
                <input
                  id="edit-student-name"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-student-role"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Roll No. / Student ID
                </label>
                <input
                  id="edit-student-role"
                  type="text"
                  value={editRoleOrId}
                  onChange={(e) => setEditRoleOrId(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-student-year"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Academic Year
                </label>
                <select
                  id="edit-student-year"
                  value={editYear}
                  onChange={(e) => setEditYear(e.target.value as AcademicYear)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                >
                  {ACADEMIC_YEARS.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              {editError && (
                <p className="text-xs text-red-700 font-medium">{editError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingPerson(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Student(s) Modal */}
      {transferModalIds && studentsInTransferModal.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="transfer-modal-title"
        >
          <form
            onSubmit={handleConfirmTransfer}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2
                  id="transfer-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Transfer{' '}
                  {studentsInTransferModal.length === 1
                    ? studentsInTransferModal[0].name
                    : `${studentsInTransferModal.length} Students`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Move to any academic year while keeping face profiles and attendance history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTransferModalIds(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                aria-label="Close transfer modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-40 overflow-y-auto space-y-2">
                {studentsInTransferModal.map((student) => (
                  <div
                    key={student.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-slate-900 truncate">
                      {student.name}{' '}
                      <span className="font-mono text-slate-500">
                        ({student.roleOrId})
                      </span>
                    </span>
                    <span className="text-slate-500 shrink-0">
                      Currently {student.academicYear}
                    </span>
                  </div>
                ))}
              </div>

              <div>
                <label
                  htmlFor="target-transfer-year"
                  className="block text-sm font-medium text-slate-700 mb-2"
                >
                  Transfer to Academic Year
                </label>
                <select
                  id="target-transfer-year"
                  value={targetTransferYear}
                  onChange={(e) =>
                    setTargetTransferYear(e.target.value as AcademicYear)
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                >
                  {ACADEMIC_YEARS.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setTransferModalIds(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                <ArrowRightLeft className="w-4 h-4" />
                Confirm Transfer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Remove Student Confirmation Modal */}
      {personPendingRemoval && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-remove-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4">
            <h2
              id="confirm-remove-title"
              className="text-lg font-semibold text-slate-900"
            >
              Remove {personPendingRemoval.name}?
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              This will permanently delete{' '}
              <span className="font-medium text-slate-900">
                {personPendingRemoval.name}
              </span>{' '}
              ({personPendingRemoval.roleOrId} · {personPendingRemoval.academicYear}),
              their stored face samples, and{' '}
              <span className="font-medium text-slate-900 tabular-nums">
                {attendanceCountsByPerson.get(personPendingRemoval.id) ?? 0}
              </span>{' '}
              attendance records.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRemoveId(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemovePerson(personPendingRemoval.id);
                  setConfirmRemoveId(null);
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
              >
                Remove Student
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
