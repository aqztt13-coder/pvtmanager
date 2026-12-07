import {
  AlertTriangle,
  CheckCircle2,
  Cylinder,
  Edit3,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  CylinderRecord,
  CylinderStatus,
  CylinderType,
  PressureUnit,
  VolumeUnit,
} from '../../types/domain.ts';
import {
  CYLINDER_STATUS_LABELS,
  CYLINDER_TYPE_LABELS,
  HYDRO_STATE_LABELS,
} from '../../utils/formatters.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface CylindersViewProps {
  session: AuthenticatedSession;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function CylindersView({ session, focusRequest }: CylindersViewProps) {
  const { showToast } = useToast();
  const [items, setItems] = useState<CylinderRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [hydroFilter, setHydroFilter] = useState<
    'all' | 'expired' | 'expiring_soon' | 'valid'
  >('all');
  const [statusFilter, setStatusFilter] = useState<CylinderStatus | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CylinderRecord | null>(null);
  const [code, setCode] = useState('');
  const [serial, setSerial] = useState('');
  const [cType, setCType] = useState<CylinderType>('bottom_hole');
  const [capacityVal, setCapacityVal] = useState('');
  const [capacityUnit, setCapacityUnit] = useState<VolumeUnit>('cc');
  const [workingPress, setWorkingPress] = useState('');
  const [workingPressUnit, setWorkingPressUnit] = useState<PressureUnit>('psi');
  const [lastHydroDate, setLastHydroDate] = useState('');
  const [expiryHydroDate, setExpiryHydroDate] = useState('');
  const [cStatus, setCStatus] = useState<CylinderStatus>('available');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CylinderRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.subTab === 'expired' || focusRequest.subTab === 'expiring_soon') {
      setHydroFilter(focusRequest.subTab);
    }
  }, [focusRequest?.nonce, focusRequest?.subTab]);

  const canCreate = session.permissions.includes('cylinders.create');
  const canUpdate = session.permissions.includes('cylinders.update');
  const canDelete = session.permissions.includes('cylinders.delete');

  const fetchCylinders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listCylinders({
        search,
        hydroFilter,
        status: statusFilter,
        page,
        pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'تعذر تحميل سجل الأسطوانات.'
      );
    } finally {
      setLoading(false);
    }
  }, [hydroFilter, page, pageSize, search, statusFilter]);

  useEffect(() => {
    void fetchCylinders();
  }, [fetchCylinders]);

  function openCreate() {
    setEditing(null);
    setCode('');
    setSerial('');
    setCType('bottom_hole');
    setCapacityVal('');
    setCapacityUnit('cc');
    setWorkingPress('');
    setWorkingPressUnit('psi');
    setLastHydroDate('');
    setExpiryHydroDate('');
    setCStatus('available');
    setNotes('');
    setModalOpen(true);
  }

  function openEdit(row: CylinderRecord) {
    setEditing(row);
    setCode(row.cylinder_code);
    setSerial(row.serial_number);
    setCType(row.cylinder_type);
    setCapacityVal(row.capacity_value !== null ? String(row.capacity_value) : '');
    setCapacityUnit(row.capacity_unit);
    setWorkingPress(row.working_pressure !== null ? String(row.working_pressure) : '');
    setWorkingPressUnit(row.working_pressure_unit);
    setLastHydroDate(row.last_hydro_test_date ?? '');
    setExpiryHydroDate(row.hydro_test_expiry_date);
    setCStatus(row.status);
    setNotes(row.notes);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        cylinder_code: code,
        serial_number: serial,
        cylinder_type: cType,
        capacity_value: capacityVal.trim() !== '' ? Number(capacityVal) : null,
        capacity_unit: capacityUnit,
        working_pressure: workingPress.trim() !== '' ? Number(workingPress) : null,
        working_pressure_unit: workingPressUnit,
        last_hydro_test_date: lastHydroDate.trim() || null,
        hydro_test_expiry_date: expiryHydroDate,
        status: cStatus,
        notes,
      };
      if (editing) {
        await pvtApi.updateCylinder(editing.id, payload);
        showToast('success', 'تم تحديث بيانات الأسطوانة بنجاح');
      } else {
        await pvtApi.createCylinder(payload);
        showToast('success', 'تم تسجيل الأسطوانة بنجاح');
      }
      setModalOpen(false);
      await fetchCylinders();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ الأسطوانة',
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
      await pvtApi.softDeleteCylinder(deleteTarget.id);
      showToast('success', 'تم نقل الأسطوانة إلى سلة المحذوفات');
      setDeleteTarget(null);
      await fetchCylinders();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف الأسطوانة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: DataTableColumn<CylinderRecord>[] = [
    {
      key: 'cylinder_code',
      header: 'رمز الأسطوانة',
      render: (row) => (
        <div>
          <p dir="ltr" className="font-mono-tabular font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
            {row.cylinder_code}
          </p>
          {row.serial_number ? (
            <p dir="ltr" className="font-mono-tabular text-[11px] text-slate-500">
              SN: {row.serial_number}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'cylinder_type',
      header: 'النوع والمواصفات',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-800 dark:text-slate-200">
            {CYLINDER_TYPE_LABELS[row.cylinder_type]}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {row.capacity_value !== null ? `${row.capacity_value} ${row.capacity_unit}` : '—'} ·{' '}
            {row.working_pressure !== null
              ? `${row.working_pressure} ${row.working_pressure_unit}`
              : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'hydro_test_expiry_date',
      header: 'الفحص الهيدروستاتيكي (Hydro-test)',
      render: (row) => {
        const icon =
          row.hydro_state === 'expired' ? (
            <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
          ) : row.hydro_state === 'expiring_soon' ? (
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          );

        const textColor =
          row.hydro_state === 'expired'
            ? 'text-red-700 dark:text-red-400'
            : row.hydro_state === 'expiring_soon'
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-emerald-700 dark:text-emerald-400';

        return (
          <div className="flex items-start gap-2 text-xs">
            {icon}
            <div>
              <p className={`font-bold ${textColor}`}>
                {HYDRO_STATE_LABELS[row.hydro_state]}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                الانتهاء: <span dir="ltr">{row.hydro_test_expiry_date}</span>{' '}
                ({row.days_until_expiry < 0
                  ? `منتهي منذ ${Math.abs(row.days_until_expiry)} يوم`
                  : `متبقي ${row.days_until_expiry} يوم`})
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'حالة التشغيل',
      render: (row) => (
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {CYLINDER_STATUS_LABELS[row.status]}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'الإجراءات',
      align: 'left',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEdit(row)}
              aria-label={`تعديل ${row.cylinder_code}`}
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.cylinder_code}`}
              className="rounded-md border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <Cylinder className="h-5 w-5 text-[#0B1F3A] dark:text-[#C89B3C]" />
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              سجل أسطوانات أخذ العينات والشحن ومراقبة الفحص الهيدروستاتيكي
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              مراقبة تلقائية لمواعيد انتهاء صلاحية الفحص الهيدروستاتيكي وإرسال تنبيهات السلامة للوحة التحكم.
            </p>
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={items}
        rowKey={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={() => void fetchCylinders()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="بحث برمز الأسطوانة أو الرقم التسلسلي..."
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        emptyMessage="لا توجد أسطوانات مسجلة بعد."
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={hydroFilter}
              onChange={(e) => {
                setHydroFilter(
                  e.target.value as 'all' | 'expired' | 'expiring_soon' | 'valid'
                );
                setPage(1);
              }}
              aria-label="تصفية الفحص الهيدروستاتيكي"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">جميع حالات الفحص</option>
              <option value="expired">منتهية الصلاحية</option>
              <option value="expiring_soon">تنتهي قريباً</option>
              <option value="valid">سارية المفعول</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as CylinderStatus | 'all');
                setPage(1);
              }}
              aria-label="تصفية حالة التشغيل"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">كل حالات التشغيل</option>
              <option value="available">جاهزة ومتاحة</option>
              <option value="in_use">قيد الاستخدام</option>
              <option value="maintenance">تحت الصيانة</option>
              <option value="retired">خارجة عن الخدمة</option>
            </select>
          </div>
        }
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>تسجيل أسطوانة</span>
            </button>
          ) : null
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `تعديل الأسطوانة: ${editing.cylinder_code}`
            : 'تسجيل أسطوانة أخذ عينات / شحن جديدة'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cyl-code" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                رمز / رقم الأسطوانة
              </label>
              <input
                id="cyl-code"
                type="text"
                dir="ltr"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="BHS-CYL-042"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="cyl-serial" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الرقم التسلسلي المصنعي (S/N)
              </label>
              <input
                id="cyl-serial"
                type="text"
                dir="ltr"
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cyl-type" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نوع الأسطوانة
              </label>
              <select
                id="cyl-type"
                value={cType}
                onChange={(e) => setCType(e.target.value as CylinderType)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              >
                <option value="bottom_hole">{CYLINDER_TYPE_LABELS.bottom_hole}</option>
                <option value="shipping">{CYLINDER_TYPE_LABELS.shipping}</option>
                <option value="separator">{CYLINDER_TYPE_LABELS.separator}</option>
                <option value="general">{CYLINDER_TYPE_LABELS.general}</option>
              </select>
            </div>
            <div>
              <label htmlFor="cyl-status" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                حالة التشغيل
              </label>
              <select
                id="cyl-status"
                value={cStatus}
                onChange={(e) => setCStatus(e.target.value as CylinderStatus)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              >
                <option value="available">{CYLINDER_STATUS_LABELS.available}</option>
                <option value="in_use">{CYLINDER_STATUS_LABELS.in_use}</option>
                <option value="maintenance">{CYLINDER_STATUS_LABELS.maintenance}</option>
                <option value="retired">{CYLINDER_STATUS_LABELS.retired}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cyl-cap" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                السعة الحجمية
              </label>
              <div className="flex gap-2">
                <input
                  id="cyl-cap"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={capacityVal}
                  onChange={(e) => setCapacityVal(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة السعة"
                  value={capacityUnit}
                  onChange={(e) => setCapacityUnit(e.target.value as VolumeUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="cc">cc</option>
                  <option value="bbl">bbl</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cyl-wp" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الضغط التشغيلي الأقصى
              </label>
              <div className="flex gap-2">
                <input
                  id="cyl-wp"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={workingPress}
                  onChange={(e) => setWorkingPress(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة الضغط التشغيلي"
                  value={workingPressUnit}
                  onChange={(e) => setWorkingPressUnit(e.target.value as PressureUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="psi">psi</option>
                  <option value="bar">bar</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cyl-last-hydro" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تاريخ آخر فحص هيدروستاتيكي
              </label>
              <input
                id="cyl-last-hydro"
                type="date"
                dir="ltr"
                value={lastHydroDate}
                onChange={(e) => setLastHydroDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="cyl-expiry-hydro" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تاريخ انتهاء الفحص الهيدروستاتيكي
              </label>
              <input
                id="cyl-expiry-hydro"
                type="date"
                dir="ltr"
                required
                value={expiryHydroDate}
                onChange={(e) => setExpiryHydroDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cyl-notes" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              ملاحظات المعايرة والصمامات
            </label>
            <textarea
              id="cyl-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {saving ? 'جاري الحفظ...' : 'حفظ الأسطوانة'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="نقل الأسطوانة إلى سلة المحذوفات"
        message={`هل تريد نقل الأسطوانة (${deleteTarget?.cylinder_code}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="warning"
        loading={deleting}
      />
    </div>
  );
}
