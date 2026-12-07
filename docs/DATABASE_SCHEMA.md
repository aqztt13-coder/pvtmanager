# PVT Administrative System — SQLite Database Schema (Migrations 001–006)

Engine: **SQLite 3** (`better-sqlite3`, WAL journal mode, `foreign_keys = ON`)  
Storage separation: Stored outside application binaries (`%APPDATA%/PVT_Administrative_System/pvt_system.db` on Windows or configured `data_dir`).

## Applied Migrations
1. `001_phase1_core`: `schema_migrations`, `roles`, `permissions`, `role_permissions`, `users`, `user_permission_overrides`, `sessions`, `lookup_values`, `system_settings`, `audit_logs`.
2. `002_phase2_lab_core`: `fields`, `wells`, `cylinders`, `samples`, `sample_custody_logs`, `pvt_analyses`, `lab_attachments`.
3. `003_phase3_hr_equipment_inventory`: `employees`, `employee_transfers`, `employee_attendance`, `employee_leaves`, `employee_courses`, `official_holidays`, `employee_doc_requirements`, `employee_digital_documents`, `employee_file_permissions`, `equipment`, `equipment_maintenance`, `equipment_transfers`, `equipment_faults`, `equipment_spare_parts`, `equipment_attachments`, `inventory_items`, `inventory_transactions`.
4. `004_phase4_correspondence_ops_safety`: `correspondence`, `correspondence_logs`, `correspondence_attachments`, `reports_archive`, `reports_archive_attachments`, `daily_operations`, `daily_operation_attachments`, `meetings`, `meeting_attachments`, `tasks`, `safety_records`, `safety_attachments`.
5. `005_phase4_lookup_seeds`: Seeds operational `departments` and `operation_types` lookup options.
6. `006_phase5_backup_reporting`: Creates `backup_history`, adds `company_name`, `authority_name`, and scheduled auto-backup settings, and seeds `reports_export.view`, `reports_export.export`, `backup.view`, `backup.manage`.

---

## Entity Relationship Overview

```mermaid
erDiagram
    roles ||--o{ users : "has"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "assigned"
    users ||--o{ user_permission_overrides : "overrides"
    users ||--o{ sessions : "opens"
    users ||--o{ audit_logs : "records"
    users ||--o| employee_file_permissions : "2D HR policy"
    users ||--o{ backup_history : "creates"

    fields ||--o{ wells : "contains"
    fields ||--o{ samples : "source"
    wells ||--o{ samples : "sampled from"
    cylinders ||--o{ samples : "stores"
    samples ||--o{ sample_custody_logs : "tracks"
    samples ||--o{ pvt_analyses : "analyzed in"

    employees ||--o{ employee_transfers : "history"
    employees ||--o{ employee_attendance : "logs"
    employees ||--o{ employee_leaves : "takes"
    employees ||--o{ employee_courses : "attends"
    employees ||--o{ employee_digital_documents : "digital file"

    equipment ||--o{ equipment_maintenance : "maint/cal"
    equipment ||--o{ equipment_transfers : "relocated"
    equipment ||--o{ equipment_faults : "faults"
    equipment ||--o{ equipment_spare_parts : "parts"
    equipment ||--o{ equipment_attachments : "docs"

    inventory_items ||--o{ inventory_transactions : "stock ledger"

    correspondence ||--o{ correspondence_logs : "follow-up"
    correspondence ||--o{ correspondence_attachments : "scans/files"
    reports_archive ||--o{ reports_archive_attachments : "files"
    daily_operations ||--o{ daily_operation_attachments : "files"
    meetings ||--o{ meeting_attachments : "files"
    employees ||--o{ tasks : "assigned"
    safety_records ||--o{ safety_attachments : "evidence"
```

---

## Key Security & Integrity Conventions
- **Soft Delete:** All operational entities include `deleted_at TEXT NULL` and remain recoverable via the Recycle Bin until Manager-confirmed purge.
- **Parameterized SQL:** Every query across all repositories and services uses bound parameters (`?`) with zero string interpolation of user input.
- **Audit Trail:** Create, update, soft delete, restore, purge, login/lock, file download/print, report export, and backup/restore actions are written to `audit_logs`.
- **2D HR File Permissions:** `employee_file_permissions` enforces both action flags (`can_view`, `can_add`, `can_edit`, `can_delete`, `can_download`, `can_print`) and scope restrictions (`employee_scope_mode` + `doc_type_scope_mode`) on IPC/API and Global Search endpoints.
