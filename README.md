# ClearMark Attendance

An offline-ready, multi-year Face Recognition Attendance Web App built with **React**, **Vite**, **Tailwind CSS**, **vite-plugin-pwa**, and **@vladmandic/face-api**. All face quality verification, 128-d descriptor matching, and data persistence run locally in the browser with no external backend or API keys required.

## Core Capabilities

1. **Offline-First PWA & Online Record Editing**
   - Precaches the app shell and all face recognition model weights (`public/models/*`) via Workbox Service Worker so camera attendance, reports, graphs, and calendar viewing work offline without errors.
   - Offline camera check-ins are queued locally and automatically reconciled when connectivity returns.
   - When **online**, full record editing is enabled: edit student names/IDs/years, transfer students between any years, edit or add/remove daily attendance entries and timestamps, and toggle calendar holidays.

2. **Year-Wise Attendance, Transfers & Preloaded Sample Cohort**
   - Supports enrolling, marking, transferring, and viewing attendance across **First Year**, **Second Year**, **Third Year**, and **Fourth Year** students (plus **All Years**).
   - Preloaded with sample students in every year and realistic monthly attendance records to demonstrate performance graphs immediately.

3. **Strict Face Recognition Accuracy (Zero False Positives)**
   - **Sharpness, Framing & Pose Gate**: Automatically rejects blurry, dark/overexposed, edge-clipped, off-angle, or multi-face frames.
   - **Strict Distance & Margin Threshold**: Requires a tight Euclidean match (`<= 0.42`) and minimum gap (`>= 0.08`) over the next closest student.
   - **Multi-Frame Confirmation**: Requires **4 consecutive sharp, frontal frames** agreeing on the same student before marking **Present** (and dual-detector agreement on static photo uploads).

4. **Monthly Attendance Graphs & Reports**
   - Displays each student's monthly attendance bar graph against a 75% benchmark, a day-by-day attendance grid, a daily cohort turnout chart, numeric summaries, and CSV export.

---

## Local Setup & Testing

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in Chrome, Edge, or Firefox and allow camera permission when prompted.
