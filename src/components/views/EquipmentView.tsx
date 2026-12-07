import {
  AlertTriangle,
  CreditCard,
  Edit3,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  EmployeeRecord,
  EquipmentOperationalStatus,
  EquipmentRecord,
} from '../../types/domain.ts';
import {
  EQUIP_STATUS_LABELS,
  formatIraqiDate,
} from '../../utils/formatters.ts';
import { EquipmentDetailModal } from '../equipment/EquipmentDetailModal.tsx';
import { EquipmentIdCardModal } from '../equipment/EquipmentIdCardModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface EquipmentViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function EquipmentView({ session, bootStatus, focusRequest }: EquipmentViewProps) {
  const { showToast } = useToast();
  const [items, setItems] = useState<EquipmentRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [alertOnly, setAlertOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailId, setDetailId] = useState<number | null>(null);
  const [idCardTarget, setIdCardTarget] = useState<EquipmentRecord | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<EquipmentRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.recordId) {
      setDetailId(focusRequest.recordId);
    } else {
      setAlertOnly(true);
    }
  }, [focusRequest?.nonce, focusRequest?.recordId]);

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentRecord | null>(null);
  const [assetId, setAssetId] = useState('');
  const [name, setName] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [commissioningDate, setCommissioningDate] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] =
    useState<EquipmentOperationalStatus>('operational');
  const [respEmpId, setRespEmpId] = useState('');
  const [respName, setRespName] = useState('');
  const [respSection, setRespSection] = useState('');
  const [nextMaintDate, setNextMaintDate] = useState('');
  const [nextCalDate, setNextCalDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const canCreate = session.permissions.includes('equipment.create');
  const canUpdate = session.permissions.includes('equipment.update');
  const canDelete = session.permissions.includes('equipment.delete');

  const fetchEquipment = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listEquipment({
        search: search || undefined,
        status: statusFilter || undefined,
        alertOnly,
        page,
        pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل سجل الأجهزة المختبرية.'
      );
    } finally {
      setLoading(false);
    }
  }, [alertOnly, page, pageSize, search, statusFilter]);

  useEffect(() => {
    void fetchEquipment();
  }, [fetchEquipment]);

  useEffect(() => {
    if (session.permissions.includes('employees.view')) {
      void pvtApi
        .listEmployees({ page: 1, pageSize: 200 })
        .then((res) => setEmployees(res.items))
        .catch(() => {});
    }
  }, [session.permissions]);

  function openCreateModal() {
    setEditing(null);
    setAssetId('');
    setName('');
    setManufacturer('');
    setModel('');
    setSerialNumber('');
    setPurchaseDate('');
    setCommissioningDate('');
    setLocation('');
    setStatus('operational');
    setRespEmpId('');
    setRespName('');
    setRespSection('');
    setNextMaintDate('');
    setNextCalDate('');
    setNotes('');
    setModalOpen(true);
  }

  function openEditModal(eq: EquipmentRecord) {
    setEditing(eq);
    setAssetId(eq.asset_id);
    setName(eq.name);
    setManufacturer(eq.manufacturer);
    setModel(eq.model);
    setSerialNumber(eq.serial_number);
    setPurchaseDate(eq.purchase_date);
    setCommissioningDate(eq.commissioning_date);
    setLocation(eq.location);
    setStatus(eq.operational_status);
    setRespEmpId(
      eq.responsible_employee_id ? String(eq.responsible_employee_id) : ''
    );
    setRespName(eq.responsible_name);
    setRespSection(eq.responsible_section);
    setNextMaintDate(eq.next_maintenance_date ?? '');
    setNextCalDate(eq.next_calibration_date ?? '');
    setNotes(eq.notes);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        asset_id: assetId,
        name,
        manufacturer,
        model,
        serial_number: serialNumber,
        purchase_date: purchaseDate,
        commissioning_date: commissioningDate,
        location,
        operational_status: status,
        responsible_employee_id: respEmpId ? Number(respEmpId) : null,
        responsible_name: respName,
        responsible_section: respSection,
        next_maintenance_date: nextMaintDate || null,
        next_calibration_date: nextCalDate || null,
        notes,
      };
      if (editing) {
        await pvtApi.updateEquipment(editing.id, payload);
        showToast('success', 'تم تحديث بيانات الجهاز');
      } else {
        await pvtApi.createEquipment(payload);
        showToast('success', 'تم تسجيل الجهاز بنجاح');
      }
      setModalOpen(false);
      await fetchEquipment();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ بيانات الجهاز',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeleteEquipment(deleteTarget.id);
      setDeleteTarget(null);
      showToast('info', 'تم نقل الجهاز إلى سلة المحذوفات');
      await fetchEquipment();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف الجهاز',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: DataTableColumn<EquipmentRecord>[] = [
    {
      key: 'asset_id',
      header: 'رقم الأصل',
      render: (row) => (
        <span dir="ltr" className="font-mono-tabular font-bold text-slate-900 dark:text-white">
          {row.asset_id}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'الجهاز والمواصفات',
      render: (row) => (
        <div>
          <p className="font-bold text-slate-900 dark:text-white">{row.name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.manufacturer || '—'} · {row.model || '—'} · الموقع:{' '}
            {row.location || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'operational_status',
      header: 'الحالة والتنبيهات',
      render: (row) => (
        <div className="space-y-1 text-xs">
          <span className="inline-block rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            {EQUIP_STATUS_LABELS[row.operational_status]}
          </span>
          <div className="flex flex-wrap gap-1 text-[11px]">
            {row.maintenance_alert_state !== 'ok' ? (
              <span
                className={`rounded px-1.5 py-0.5 font-bold ${
                  row.maintenance_alert_state === 'overdue'
                    ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                صيانة: {formatIraqiDate(row.next_maintenance_date)}
              </span>
            ) : null}
            {row.calibration_alert_state !== 'ok' ? (
              <span
                className={`rounded px-1.5 py-0.5 font-bold ${
                  row.calibration_alert_state === 'overdue'
                    ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                معايرة: {formatIraqiDate(row.next_calibration_date)}
              </span>
            ) : null}
            {(row.open_faults_count ?? 0) > 0 ? (
              <span className="rounded bg-red-100 px-1.5 py-0.5 font-bold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                أعطال مفتوحة: {row.open_faults_count}
              </span>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      key: 'responsible',
      header: 'المسؤول',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold">{row.responsible_name || '—'}</p>
          <p className="text-[11px] text-slate-500">
            {row.responsible_section || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'الإجراءات',
      align: 'left',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setDetailId(row.id)}
            className="inline-flex items-center gap-1 rounded-md border border-[#0B1F3A]/30 bg-[#0B1F3A]/5 px-2.5 py-1 text-xs font-semibold text-[#0B1F3A] dark:border-[#C89B3C]/40 dark:bg-[#C89B3C]/10 dark:text-[#C89B3C]"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>السجل الفني</span>
          </button>
          <button
            type="button"
            onClick={() => setIdCardTarget(row)}
            aria-label={`بطاقة تعريف ${row.name}`}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
          >
            <CreditCard className="h-3.5 w-3.5" />
            <span>البطاقة</span>
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditModal(row)}
              aria-label={`تعديل ${row.name}`}
              className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.name}`}
              className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        onRetry={() => void fetchEquipment()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="بحث باسم الجهاز أو رقم الأصل أو التسلسل أو الموقع..."
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="تصفية الحالة التشغيلية"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">جميع الحالات</option>
              {Object.entries(EQUIP_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setAlertOnly((prev) => !prev);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                alertOnly
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>التنبيهات فقط</span>
            </button>
          </div>
        }
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#13325c] dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              <Plus className="h-4 w-4" />
              <span>تسجيل جهاز جديد</span>
            </button>
          ) : null
        }
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        emptyTitle="لا توجد أجهزة مختبرية مسجلة"
        emptyDescription="أضف أجهزة فحوصات PVT والمعدات المختبرية لمتابعة صيانتها ومعايرتها."
      />

      {/* Create / Edit Equipment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'تعديل بيانات الجهاز' : 'تسجيل جهاز مختبري جديد'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold">
                رقم الأصل (Asset ID) *
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                placeholder="EQ-PVT-01"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">اسم الجهاز *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="خلية PVT عالية الضغط والحرارة"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">الشركة المصنعة</label>
              <input
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">الموديل</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">الرقم التسلسلي</label>
              <input
                type="text"
                dir="ltr"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">الحالة التشغيلية</label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as EquipmentOperationalStatus)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.entries(EQUIP_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">الموقع المختبري</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="مختبر الموائع المكمنية - القاعة A"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                الموظف المسؤول (ربط بالسجل)
              </label>
              <select
                value={respEmpId}
                onChange={(e) => {
                  const val = e.target.value;
                  setRespEmpId(val);
                  const emp = employees.find((x) => String(x.id) === val);
                  if (emp) {
                    setRespName(emp.full_name);
                    setRespSection(emp.department);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">إدخال يدوي أو اختيار موظف...</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">اسم المسؤول</label>
              <input
                type="text"
                value={respName}
                onChange={(e) => setRespName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">الشعبة / القسم</label>
              <input
                type="text"
                value={respSection}
                onChange={(e) => setRespSection(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">تاريخ الشراء</label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">تاريخ التشغيل</label>
              <input
                type="date"
                value={commissioningDate}
                onChange={(e) => setCommissioningDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                موعد الصيانة القادم
              </label>
              <input
                type="date"
                value={nextMaintDate}
                onChange={(e) => setNextMaintDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                موعد المعايرة القادم
              </label>
              <input
                type="date"
                value={nextCalDate}
                onChange={(e) => setNextCalDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold">ملاحظات</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {saving ? 'جاري الحفظ...' : 'حفظ بيانات الجهاز'}
            </button>
          </div>
        </form>
      </Modal>

      <EquipmentDetailModal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        equipmentId={detailId}
        session={session}
        onUpdated={fetchEquipment}
      />

      <EquipmentIdCardModal
        open={Boolean(idCardTarget)}
        onClose={() => setIdCardTarget(null)}
        equipment={idCardTarget}
        bootStatus={bootStatus}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="نقل الجهاز إلى سلة المحذوفات"
        message={`هل تريد نقل (${deleteTarget?.name}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
