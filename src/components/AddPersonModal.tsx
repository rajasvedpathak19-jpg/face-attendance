import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ACADEMIC_YEARS,
  type AcademicYear,
  type Person,
} from '../types/attendance';
import {
  createFaceThumbnail,
  extractFaceDescriptor,
  loadFaceModels,
  loadImageElement,
  matchFaceStrictly,
} from '../utils/faceEngine';

interface CapturedSample {
  id: string;
  descriptor: number[];
  photo: string;
}

interface AddPersonModalProps {
  isOpen: boolean;
  defaultYear?: AcademicYear;
  existingPeople: Person[];
  onClose: () => void;
  onSave: (person: Person) => void;
}

export function AddPersonModal({
  isOpen,
  defaultYear = 'First Year',
  existingPeople,
  onClose,
  onSave,
}: AddPersonModalProps) {
  const [name, setName] = useState('');
  const [roleOrId, setRoleOrId] = useState('');
  const [academicYear, setAcademicYear] = useState<AcademicYear>(defaultYear);
  const [mode, setMode] = useState<'webcam' | 'upload'>('webcam');
  const [samples, setSamples] = useState<CapturedSample[]>([]);
  const [cameraActive, setCameraActive] = useState(false);
  const [faceGuidance, setFaceGuidance] = useState<{
    ready: boolean;
    label: string;
  }>({ ready: false, label: 'Center one face in frame' });
  const [modelsReady, setModelsReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (detectTimerRef.current !== null) {
      window.clearInterval(detectTimerRef.current);
      detectTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setFaceGuidance({ ready: false, label: 'Center one face in frame' });
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setName('');
      setRoleOrId('');
      setAcademicYear(defaultYear);
      setSamples([]);
      setErrorMsg(null);
      setStatusMsg(null);
      setMode('webcam');
      return;
    }

    setAcademicYear(defaultYear);

    let cancelled = false;
    loadFaceModels()
      .then(() => {
        if (!cancelled) setModelsReady(true);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Failed to load face recognition models.');
      });

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, defaultYear, stopCamera]);

  const startCamera = useCallback(async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg(
          'Camera API unavailable in this browser. Switch to Photo Upload instead.'
        );
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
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
      setErrorMsg(
        'Camera access denied or no webcam found. You can switch to Photo Upload to register a student.'
      );
      setCameraActive(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || mode !== 'webcam') {
      stopCamera();
    }
  }, [isOpen, mode, stopCamera]);

  useEffect(() => {
    if (!cameraActive || !modelsReady) return;

    let checking = false;
    detectTimerRef.current = window.setInterval(async () => {
      if (checking || !videoRef.current || videoRef.current.readyState < 2) return;
      checking = true;
      try {
        const result = await extractFaceDescriptor(videoRef.current, false);
        if (!result) {
          setFaceGuidance({ ready: false, label: 'Center one face in frame' });
        } else if (!result.quality.passed) {
          setFaceGuidance({
            ready: false,
            label: result.quality.reason ?? 'Adjust framing and lighting',
          });
        } else {
          setFaceGuidance({
            ready: true,
            label: 'Sharp frontal face ready to capture',
          });
        }
      } catch {
        setFaceGuidance({ ready: false, label: 'Center one face in frame' });
      } finally {
        checking = false;
      }
    }, 400);

    return () => {
      if (detectTimerRef.current !== null) {
        window.clearInterval(detectTimerRef.current);
        detectTimerRef.current = null;
      }
    };
  }, [cameraActive, modelsReady]);

  const validateSampleAgainstExisting = (descriptor: number[]): string | null => {
    if (existingPeople.length === 0) return null;
    const dupCheck = matchFaceStrictly(
      new Float32Array(descriptor),
      existingPeople,
      0.38,
      0.04
    );
    if (dupCheck.matched && dupCheck.person) {
      return `Warning: This face closely matches an existing student (${dupCheck.person.name}, ${dupCheck.person.academicYear}).`;
    }
    return null;
  };

  const handleCaptureFromWebcam = async () => {
    if (!videoRef.current || !cameraActive) return;
    if (samples.length >= 3) {
      setStatusMsg('Maximum 3 face samples reached. You are ready to save.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const detected = await extractFaceDescriptor(videoRef.current, false);
      if (!detected) {
        setErrorMsg(
          'No clear face detected. Look directly at the camera with even lighting.'
        );
        return;
      }
      if (!detected.quality.passed) {
        setErrorMsg(
          detected.quality.reason ??
            'Face photo did not pass sharpness/orientation checks. Try again.'
        );
        return;
      }

      const duplicateWarning = validateSampleAgainstExisting(detected.descriptor);
      const photo = createFaceThumbnail(videoRef.current, detected.box);
      setSamples((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          descriptor: detected.descriptor,
          photo,
        },
      ]);
      setStatusMsg(
        duplicateWarning ??
          `Sharp face sample captured (sharpness ${Math.round(detected.quality.sharpness)}).`
      );
    } catch {
      setErrorMsg('Could not process webcam frame. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const remaining = 3 - samples.length;
      const toProcess = files.slice(0, Math.max(0, remaining));
      if (toProcess.length === 0) {
        setStatusMsg('Maximum 3 face samples reached.');
        return;
      }

      const added: CapturedSample[] = [];
      for (const file of toProcess) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(file);
        });
        const img = await loadImageElement(dataUrl);
        const detected = await extractFaceDescriptor(img, true);
        if (!detected) {
          setErrorMsg(
            `No face detected in "${file.name}". Use a clear, front-facing portrait photo.`
          );
          continue;
        }
        if (!detected.quality.passed) {
          setErrorMsg(
            `"${file.name}" rejected: ${detected.quality.reason ?? 'Use a sharp, well-lit frontal portrait.'}`
          );
          continue;
        }
        const photo = createFaceThumbnail(img, detected.box);
        added.push({
          id: crypto.randomUUID(),
          descriptor: detected.descriptor,
          photo,
        });
      }

      if (added.length > 0) {
        setSamples((prev) => [...prev, ...added]);
        const dupWarning = validateSampleAgainstExisting(added[0].descriptor);
        setStatusMsg(
          dupWarning ??
            `Added ${added.length} verified sharp face sample${added.length > 1 ? 's' : ''}.`
        );
      }
    } catch {
      setErrorMsg('Failed to process uploaded image.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveSample = (id: string) => {
    setSamples((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedRole = roleOrId.trim();

    if (!trimmedName) {
      setErrorMsg('Please enter the student full name.');
      return;
    }
    if (!trimmedRole) {
      setErrorMsg('Please enter a Roll No. or Student ID.');
      return;
    }
    if (samples.length === 0) {
      setErrorMsg(
        'Capture or upload at least 1 sharp reference face photo before saving.'
      );
      return;
    }

    const newPerson: Person = {
      id: crypto.randomUUID(),
      name: trimmedName,
      roleOrId: trimmedRole,
      academicYear,
      descriptors: samples.map((s) => s.descriptor),
      photos: samples.map((s) => s.photo),
      createdAt: new Date().toISOString(),
    };

    stopCamera();
    onSave(newPerson);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-person-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="add-person-title"
              className="text-lg font-semibold text-slate-900"
            >
              Add Student
            </h2>
            <p className="text-sm text-slate-500">
              Enroll student details, academic year, and 1–3 sharp frontal face photos.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label
                htmlFor="person-name"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Student Name
              </label>
              <input
                id="person-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div className="sm:col-span-1">
              <label
                htmlFor="person-role"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Roll No. / Student ID
              </label>
              <input
                id="person-role"
                type="text"
                value={roleOrId}
                onChange={(e) => setRoleOrId(e.target.value)}
                placeholder="e.g. CS-201"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div className="sm:col-span-1">
              <label
                htmlFor="person-year"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Academic Year
              </label>
              <select
                id="person-year"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value as AcademicYear)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              >
                {ACADEMIC_YEARS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-700">
                Reference Face Photos ({samples.length}/3)
              </span>

              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMode('webcam');
                    setErrorMsg(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'webcam'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Webcam Capture
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('upload');
                    setErrorMsg(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'upload'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Upload Photo
                </button>
              </div>
            </div>

            {mode === 'webcam' ? (
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-950">
                <div className="relative aspect-video w-full flex items-center justify-center">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className={`w-full h-full object-cover -scale-x-100 ${
                      cameraActive ? 'block' : 'hidden'
                    }`}
                  />

                  {!cameraActive && (
                    <div className="text-center px-6 py-10">
                      <Camera className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                      <p className="text-sm text-slate-300 mb-4">
                        Start the webcam to capture 1 to 3 sharp, front-facing samples.
                      </p>
                      <button
                        type="button"
                        onClick={startCamera}
                        disabled={!modelsReady}
                        className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {modelsReady ? 'Enable Camera' : 'Loading Face Models...'}
                      </button>
                    </div>
                  )}

                  {cameraActive && (
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-3 bg-slate-950/80 backdrop-blur-xs px-3.5 py-2.5 rounded-lg border border-white/10">
                      <span className="text-xs font-medium text-white flex items-center gap-2 min-w-0">
                        {faceGuidance.ready ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span className="truncate">{faceGuidance.label}</span>
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                            <span className="truncate">{faceGuidance.label}</span>
                          </>
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={handleCaptureFromWebcam}
                        disabled={busy || samples.length >= 3}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        {busy ? 'Processing...' : 'Capture Photo'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center bg-slate-50">
                <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2.5" />
                <p className="text-sm text-slate-700 font-medium mb-1">
                  Upload sharp, front-facing portrait photos
                </p>
                <p className="text-xs text-slate-500 mb-4">
                  Blurry, angled, or low-light photos are rejected automatically to prevent false matches.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy || !modelsReady || samples.length >= 3}
                  className="px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {busy ? 'Scanning Photo...' : 'Choose Image File(s)'}
                </button>
              </div>
            )}

            {samples.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {samples.map((sample, idx) => (
                  <div
                    key={sample.id}
                    className="relative group flex items-center gap-2.5 pr-2.5 bg-slate-50 border border-slate-200 rounded-lg overflow-hidden"
                  >
                    <img
                      src={sample.photo}
                      alt={`Sample ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 object-cover"
                    />
                    <span className="text-xs font-medium text-slate-700 tabular-nums">
                      Sample {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSample(sample.id)}
                      className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                      aria-label={`Remove sample ${idx + 1}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && !errorMsg && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || samples.length === 0}
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Save Student
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
