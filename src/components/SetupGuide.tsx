import { useState } from 'react';
import { Check, Copy, Terminal, Wifi, WifiOff } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface SetupGuideProps {
  isOnline: boolean;
}

export function SetupGuide({ isOnline }: SetupGuideProps) {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Setup & Offline Verification Guide
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Configured as an installable offline-ready web app with all face recognition weights precached locally from{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              public/models
            </code>
            .
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
            {isOnline ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                Online · Editing Enabled
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                Offline · Cached Mode
              </>
            )}
          </span>
          <PWAInstallButton />
        </div>
      </div>

      {/* Step 1: Install & Run */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Terminal className="w-4 h-4 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">
            01. Install Dependencies & Run Locally
          </h2>
        </div>

        <p className="text-sm text-slate-600">
          Prerequisites: Node.js 18+ and npm. No backend server, external database, or API keys are required.
        </p>

        <div className="space-y-2.5">
          {[
            { label: 'Install packages', cmd: 'npm install' },
            { label: 'Start local development server on port 3000', cmd: 'npm run dev' },
            { label: 'Build offline-ready production bundle', cmd: 'npm run build' },
          ].map((item) => (
            <div
              key={item.cmd}
              className="flex items-center justify-between gap-3 px-4 py-2.5 bg-slate-900 text-slate-100 rounded-lg"
            >
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">{item.label}</p>
                <code className="font-mono text-xs sm:text-sm text-white">
                  {item.cmd}
                </code>
              </div>
              <button
                type="button"
                onClick={() => copyCommand(item.cmd)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {copiedCmd === item.cmd ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          ))}
        </div>

        <p className="text-xs text-slate-500">
          Open <code className="font-mono">http://localhost:3000</code> in Chrome, Edge, or Firefox once while online so the Service Worker caches the app shell and face recognition models for offline operation.
        </p>
      </section>

      {/* Step 2-5: Verification Walkthrough */}
      <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
        <div className="p-6">
          <h2 className="text-base font-semibold text-slate-900">
            02. Sample Students & Year Transfers
          </h2>
          <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside">
            <li>
              Two synthetic students with portrait photos and whole-month attendance records are preloaded so the regular XY axis graph and monthly reports are immediately populated.
            </li>
            <li>
              In the <strong className="font-medium text-slate-900">Students</strong> tab, click <strong className="font-medium text-slate-900">Edit</strong> to update a student's name/ID/year, or use <strong className="font-medium text-slate-900">Transfer</strong> (single or multi-select) to move students between <strong className="font-medium text-slate-900">First Year</strong> through <strong className="font-medium text-slate-900">Fourth Year</strong>.
            </li>
          </ol>
        </div>

        <div className="p-6">
          <h2 className="text-base font-semibold text-slate-900">
            03. Offline Mode & Online Record Editing
          </h2>
          <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside">
            <li>
              Toggle <strong className="font-medium text-slate-900">Offline</strong> in Chrome DevTools Network tab (or disconnect Wi-Fi): the app continues running camera face check-ins, calendar viewing, and monthly graphs with zero errors.
            </li>
            <li>
              Attendance marked while offline is queued locally and automatically reconciled when connectivity returns.
            </li>
            <li>
              When <strong className="font-medium text-slate-900">Online</strong>, record editing unlocks across <strong className="font-medium text-slate-900">Students</strong>, <strong className="font-medium text-slate-900">Daily Camera</strong>, <strong className="font-medium text-slate-900">Calendar</strong>, and <strong className="font-medium text-slate-900">Monthly Report</strong> (click any student row to add, update, or remove attendance dates).
            </li>
          </ol>
        </div>

        <div className="p-6">
          <h2 className="text-base font-semibold text-slate-900">
            04. Strict Face Verification & Regular XY Axis Graphs
          </h2>
          <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside">
            <li>
              Live camera verification enforces sharpness, frontal framing, strict distance ceiling, inter-student margin, and 4 consecutive clear frames before marking Present.
            </li>
            <li>
              Open <strong className="font-medium text-slate-900">Monthly Report</strong> to view the regular XY axis line graph across all days of the month (switchable between Attendance % and Days Present on the Y-axis), XY bar chart, day grid, and daily cohort turnout chart.
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
}
