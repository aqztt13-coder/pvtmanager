# PVT Administrative System — Final Acceptance Checklist (Phases 1–5)

## Core Architecture & Security
- [x] Electron + React + TypeScript + Tailwind CSS + `better-sqlite3` + `electron-builder` (NSIS `Setup.exe`).
- [x] 100% Arabic RTL UI with Iraqi date/number formats (`ar-IQ`) and locally bundled offline fonts (`@fontsource/cairo`, `@fontsource/ibm-plex-mono`).
- [x] Offline data separation outside installation path (`%APPDATA%/PVT_Administrative_System` or configured `data_dir`).
- [x] Numbered automatic SQLite migrations (`001` through `006`) executed on startup.
- [x] Electron strict security (`contextIsolation: true`, `nodeIntegration: false`, typed `preload.ts`, parameterized SQL queries, file size & extension checks).
- [x] First-run Manager setup when 0 users exist (zero default demo/mock accounts).
- [x] Soft delete & Recycle Bin recovery + comprehensive `audit_logs`.

## Phase 2 — Laboratory Core
- [x] Fields & Wells CRUD with linked Samples and PVT Analyses detail view.
- [x] Oil & Gas Samples with duplicate sample number prevention, multi-unit support (`psi`/`bar`, `°F`/`°C`, `cc`/`bbl`), Chain of Custody, QC checks, and offline QR code generation/scanning.
- [x] Cylinders & Hydro-test expiry tracking and alerts.
- [x] PVT Analyses (`CME`, `DLE`, `CCE`, `CVD`, `CMD`) with phase charts, side-by-side comparison, and printable reports.

## Phase 3 — HR, Equipment, Inventory & Bulk Import
- [x] Employees CRUD, transfers, attendance, leaves, training courses, official holidays, and printable HR reports.
- [x] Employee Digital File with auto-derived document naming, missing required document tracker, expiry alerts, and 2D permissions matrix enforced in backend.
- [x] Equipment CRUD, maintenance/calibration logs & alerts, transfers, faults, spare parts, attachments, and ID cards.
- [x] Inventory stock ledger, low-stock & expiry alerts, chemical hazard classes, and SDS attachments.
- [x] Excel Bulk Import (`.xlsx`) with template download, row-by-row validation, and transactional import.

## Phase 4 — Correspondence, Scanning, Archiving, Operations & Safety
- [x] Correspondence CRUD, overdue tracking, action history logs, CSV export, and Windows WIA offline scanner integration with local file fallback.
- [x] Reports Archive (`comprehensive` / `special`) with inline PDF/image preview and entity links.
- [x] Daily Operations Log with filtering, attachments, and printable daily log.
- [x] Meetings & Tasks with progress tracking and overdue flags.
- [x] Safety Records (HSE) with severity levels and corrective action tracking.

## Phase 5 — Integration, Reporting, Backup/Restore & Packaging
- [x] Role-Based Dashboard dynamically filtering KPIs, SVG statistical charts, recent operations/correspondence, alerts, and quick actions by user permissions.
- [x] Unified clickable Notifications Center and Global Search (`Ctrl+K`) respecting RBAC and 2D HR file policies.
- [x] Unified Arabic PDF engine (`webContents.printToPDF` with bundled Cairo fonts + mandatory `PdfPreviewModal` preview) and RTL `.xlsx` export with customizable Official Header.
- [x] Manual & Scheduled ZIP Backup (`SQLite backup API` + attachments + `SHA-256` manifest), Integrity Check (`PRAGMA integrity_check` + checksum verification), and Manager-confirmed Restore (`CONFIRM_RESTORE` + atomic pre-restore snapshot).
- [x] Windows packaging assets (`build-resources/icon.svg`, `icon.png`, `icon.ico`), `electron-builder.yml`, offline documentation (`/docs/`), and automated unit test suites (`phase5.test.ts` + Phases 1–4 suites).
