import {
  AlertTriangle,
  Edit3,
  Eye,
  Plus,
  QrCode,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  CylinderRecord,
  FieldRecord,
  LookupValueRecord,
  PressureUnit,
  QcState,
  SampleRecord,
  TempUnit,
  VolumeUnit,
  WellRecord,
} from '../../types/domain.ts';
import {
  formatConvertedMeasurement,
  QC_STATE_LABELS,
} from '../../utils/formatters.ts';
import { QrScannerModal } from '../samples/QrScannerModal.tsx';
import { SampleDetailModal } from '../samples/SampleDetailModal.tsx';
import { SampleQrModal } from '../samples/SampleQrModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface SamplesViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function SamplesView({ session, bootStatus, focusRequest }: SamplesViewProps) {
  const { showToast } = useToast();

  const [samples, setSamples] = useState<SampleRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [qcFilter, setQcFilter] = useState<QcState | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reference options
  const [fields, setFields] = useState<FieldRecord[]>([]);
  const [wells, setWells] = useState<WellRecord[]>([]);
  const [cylinders, setCylinders] = useState<CylinderRecord[]>([]);
  const [sampleTypes, setSampleTypes] = useState<LookupValueRecord[]>([]);
  const [formations, setFormations] = useState<LookupValueRecord[]>([]);
  const [sampleStatuses, setSampleStatuses] = useState<LookupValueRecord[]>([]);

  // Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SampleRecord | null>(null);
  const [sampleNumber, setSampleNumber] = useState('');
  const [sampleTypeCode, setSampleTypeCode] = useState('BOTTOM_HOLE');
  const [fieldId, setFieldId] = useState<number>(0);
  const [wellId, setWellId] = useState<number>(0);
  const [formation, setFormation] = useState('');
  const [source, setSource] = useState('');
  const [samplingDate, setSamplingDate] = useState('');
  const [receiptDate, setReceiptDate] = useState('');
  const [samplePressure, setSamplePressure] = useState('');
  const [samplePressureUnit, setSamplePressureUnit] = useState<PressureUnit>('psi');
  const [sampleTemp, setSampleTemp] = useState('');
  const [sampleTempUnit, setSampleTempUnit] = useState<TempUnit>('F');
  const [openingPressure, setOpeningPressure] = useState('');
  const [openingPressureUnit, setOpeningPressureUnit] = useState<PressureUnit>('psi');
  const [volume, setVolume] = useState('');
  const [volumeUnit, setVolumeUnit] = useState<VolumeUnit>('cc');
  const [chokeSize, setChokeSize] = useState('');
  const [cylinderId, setCylinderId] = useState<number>(0);
  const [cylinderNumber, setCylinderNumber] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [statusCode, setStatusCode] = useState('RECEIVED');
  const [notes, setNotes] = useState('');
  const [qrEnabled, setQrEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  // Auxiliary Modals
  const [detailSampleId, setDetailSampleId] = useState<number | null>(null);
  const [qrSample, setQrSample] = useState<SampleRecord | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SampleRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!focusRequest?.recordId) return;
    setDetailSampleId(focusRequest.recordId);
  }, [focusRequest?.nonce, focusRequest?.recordId]);

  const canCreate = session.permissions.includes('samples.create');
  const canUpdate = session.permissions.includes('samples.update');
  const canDelete = session.permissions.includes('samples.delete');

  const loadReferenceData = useCallback(async () => {
    try {
      const [fRes, wRes, cRes, typesRes, formRes, statRes] = await Promise.all([
        pvtApi.listFields({ page: 1, pageSize: 100 }),
        session.permissions.includes('wells.view')
          ? pvtApi.listWells({ page: 1, pageSize: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
        session.permissions.includes('cylinders.view')
          ? pvtApi.listCylinders({ page: 1, pageSize: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
        session.permissions.includes('lookups.view')
          ? pvtApi.listLookups({ category: 'sample_types', status: 'active', page: 1, pageSize: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
        session.permissions.includes('lookups.view')
          ? pvtApi.listLookups({ category: 'reservoir_formations', status: 'active', page: 1, pageSize: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
        session.permissions.includes('lookups.view')
          ? pvtApi.listLookups({ category: 'sample_statuses', status: 'active', page: 1, pageSize: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
      ]);
      setFields(fRes.items);
      setWells(wRes.items);
      setCylinders(cRes.items);
      setSampleTypes(typesRes.items);
      setFormations(formRes.items);
      setSampleStatuses(statRes.items);
    } catch {
      // Ignore reference loading error
    }
  }, [session.permissions]);

  const fetchSamples = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listSamples({
        search,
        sampleTypeCode: typeFilter === 'all' ? undefined : typeFilter,
        qcStatus: qcFilter,
        page,
        pageSize,
      });
      setSamples(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'تعذر تحميل قائمة العينات.'
      );
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, qcFilter, search, typeFilter]);

  useEffect(() => {
    void loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    void fetchSamples();
  }, [fetchSamples]);

  const filteredWells = useMemo(
    () => wells.filter((w) => !fieldId || w.field_id === fieldId),
    [wells, fieldId]
  );

  const selectedCylinder = useMemo(
    () => cylinders.find((c) => c.id === cylinderId) ?? null,
    [cylinders, cylinderId]
  );

  function openCreate() {
    setEditing(null);
    const defaultField = fields[0]?.id ?? 0;
    const defaultWell = wells.find((w) => w.field_id === defaultField)?.id ?? 0;
    setSampleNumber('');
    setSampleTypeCode(sampleTypes[0]?.code ?? 'BOTTOM_HOLE');
    setFieldId(defaultField);
    setWellId(defaultWell);
    setFormation('');
    setSource('');
    const today = new Date().toISOString().slice(0, 10);
    setSamplingDate(today);
    setReceiptDate(today);
    setSamplePressure('');
    setSamplePressureUnit('psi');
    setSampleTemp('');
    setSampleTempUnit('F');
    setOpeningPressure('');
    setOpeningPressureUnit('psi');
    setVolume('');
    setVolumeUnit('cc');
    setChokeSize('');
    setCylinderId(0);
    setCylinderNumber('');
    setReceiverName(session.user.full_name);
    setStatusCode(sampleStatuses[0]?.code ?? 'RECEIVED');
    setNotes('');
    setQrEnabled(true);
    setFormOpen(true);
  }

  function openEdit(row: SampleRecord) {
    setEditing(row);
    setSampleNumber(row.sample_number);
    setSampleTypeCode(row.sample_type_code);
    setFieldId(row.field_id);
    setWellId(row.well_id);
    setFormation(row.formation);
    setSource(row.source);
    setSamplingDate(row.sampling_date);
    setReceiptDate(row.receipt_date);
    setSamplePressure(row.sample_pressure !== null ? String(row.sample_pressure) : '');
    setSamplePressureUnit(row.sample_pressure_unit);
    setSampleTemp(row.sample_temperature !== null ? String(row.sample_temperature) : '');
    setSampleTempUnit(row.sample_temperature_unit);
    setOpeningPressure(row.opening_pressure !== null ? String(row.opening_pressure) : '');
    setOpeningPressureUnit(row.opening_pressure_unit);
    setVolume(row.volume !== null ? String(row.volume) : '');
    setVolumeUnit(row.volume_unit);
    setChokeSize(row.choke_size);
    setCylinderId(row.cylinder_id ?? 0);
    setCylinderNumber(row.cylinder_number);
    setReceiverName(row.receiver_name);
    setStatusCode(row.status_code);
    setNotes(row.notes);
    setQrEnabled(row.qr_enabled === 1);
    setFormOpen(true);
  }

  async function handleSaveSample(e: FormEvent) {
    e.preventDefault();
    if (!fieldId || !wellId) {
      showToast('error', 'يرجى تحديد الحقل والبئر التابع لهما العينة');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        sample_number: sampleNumber,
        sample_type_code: sampleTypeCode,
        field_id: fieldId,
        well_id: wellId,
        formation,
        source,
        sampling_date: samplingDate,
        receipt_date: receiptDate,
        sample_pressure: samplePressure.trim() !== '' ? Number(samplePressure) : null,
        sample_pressure_unit: samplePressureUnit,
        sample_temperature: sampleTemp.trim() !== '' ? Number(sampleTemp) : null,
        sample_temperature_unit: sampleTempUnit,
        opening_pressure: openingPressure.trim() !== '' ? Number(openingPressure) : null,
        opening_pressure_unit: openingPressureUnit,
        volume: volume.trim() !== '' ? Number(volume) : null,
        volume_unit: volumeUnit,
        choke_size: chokeSize,
        cylinder_id: cylinderId > 0 ? cylinderId : null,
        cylinder_number: cylinderNumber,
        receiver_name: receiverName,
        status_code: statusCode,
        notes,
        qr_enabled: qrEnabled,
      };

      if (editing) {
        await pvtApi.updateSample(editing.id, payload);
        showToast('success', 'تم تحديث بيانات العينة بنجاح');
      } else {
        await pvtApi.createSample(payload);
        showToast('success', 'تم تسجيل العينة وتوثيق الاستلام بنجاح');
      }
      setFormOpen(false);
      await fetchSamples();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ العينة',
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
      await pvtApi.softDeleteSample(deleteTarget.id);
      showToast('success', 'تم نقل العينة إلى سلة المحذوفات');
      setDeleteTarget(null);
      await fetchSamples();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف العينة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: DataTableColumn<SampleRecord>[] = [
    {
      key: 'sample_number',
      header: 'رقم العينة والنوع',
      render: (row) => (
        <div>
          <p dir="ltr" className="font-mono-tabular font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
            {row.sample_number}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            {row.sample_type_label}
          </p>
        </div>
      ),
    },
    {
      key: 'field_well',
      header: 'الحقل / البئر / التكوين',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-900 dark:text-white">
            {row.field_name} · {row.well_name}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {row.formation || '—'} · {row.sampling_date || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'measurements',
      header: 'الظروف القياسية',
      render: (row) => (
        <div dir="ltr" className="font-mono-tabular text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5 text-left">
          <p>
            P:{' '}
            {formatConvertedMeasurement(
              row.sample_pressure,
              row.sample_pressure_unit
            )}{' '}
            | T:{' '}
            {formatConvertedMeasurement(
              row.sample_temperature,
              row.sample_temperature_unit
            )}
          </p>
          <p className="text-slate-500">
            Open:{' '}
            {formatConvertedMeasurement(
              row.opening_pressure,
              row.opening_pressure_unit
            )}{' '}
            | Vol: {formatConvertedMeasurement(row.volume, row.volume_unit)}
          </p>
        </div>
      ),
    },
    {
      key: 'cylinder_qc',
      header: 'الأسطوانة وفحص QC',
      render: (row) => (
        <div className="text-xs space-y-0.5">
          <p className="flex items-center gap-1">
            <span dir="ltr" className="font-mono-tabular text-slate-700 dark:text-slate-300">
              {row.cylinder_number || '—'}
            </span>
            {row.cylinder_hydro_state === 'expired' ? (
              <span title="فحص الأسطوانة الهيدروستاتيكي منتهي">
                <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
              </span>
            ) : null}
          </p>
          <p
            className={`text-[11px] font-bold ${
              row.qc_status === 'passed'
                ? 'text-emerald-700 dark:text-emerald-400'
                : row.qc_status === 'failed'
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            QC: {QC_STATE_LABELS[row.qc_status]}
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
            onClick={() => setDetailSampleId(row.id)}
            aria-label={`تفاصيل العينة ${row.sample_number}`}
            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setQrSample(row)}
            aria-label={`رمز QR للعينة ${row.sample_number}`}
            className="rounded-md border border-slate-200 p-1.5 text-[#0B1F3A] hover:bg-slate-100 dark:border-slate-700 dark:text-[#C89B3C] dark:hover:bg-slate-800"
          >
            <QrCode className="h-3.5 w-3.5" />
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEdit(row)}
              aria-label={`تعديل ${row.sample_number}`}
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.sample_number}`}
              className="rounded-md border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  const availableTypeOptions =
    sampleTypes.length > 0
      ? sampleTypes
      : [
          { code: 'BOTTOM_HOLE', label_ar: 'عينات قاع البئر' },
          { code: 'SEPARATOR', label_ar: 'عينات الفواصل' },
          { code: 'SHIPPING_BOTTLE', label_ar: 'أسطوانات الشحن' },
          { code: 'OIL_SAMPLE', label_ar: 'عينات النفط' },
          { code: 'GAS_SAMPLE', label_ar: 'عينات الغاز' },
        ];

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={samples}
        rowKey={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={() => void fetchSamples()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="بحث برقم العينة، الحقل، البئر، الأسطوانة أو المستلم..."
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        emptyMessage="لا توجد عينات مسجلة بعد."
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="تصفية نوع العينة"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">كل أنواع العينات</option>
              {availableTypeOptions.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label_ar}
                </option>
              ))}
            </select>
            <select
              value={qcFilter}
              onChange={(e) => {
                setQcFilter(e.target.value as QcState | 'all');
                setPage(1);
              }}
              aria-label="تصفية حالة QC"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">جميع حالات QC</option>
              <option value="pending">بانتظار الفحص</option>
              <option value="passed">صالح ومطابق</option>
              <option value="failed">مرفوض</option>
            </select>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-[#C89B3C] whitespace-nowrap shrink-0"
            >
              <ScanLine className="h-4 w-4" />
              <span>مسح QR</span>
            </button>
            {canCreate ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>تسجيل عينة</span>
              </button>
            ) : null}
          </div>
        }
      />

      {/* Create / Edit Sample Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing ? `تعديل العينة: ${editing.sample_number}` : 'تسجيل عينة نفطية / غازية جديدة'
        }
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleSaveSample} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="smp-num" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                رقم العينة الفريد
              </label>
              <input
                id="smp-num"
                type="text"
                dir="ltr"
                required
                value={sampleNumber}
                onChange={(e) => setSampleNumber(e.target.value.toUpperCase())}
                placeholder="BHS-RML-2026-001"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label htmlFor="smp-type" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نوع العينة
              </label>
              <select
                id="smp-type"
                value={sampleTypeCode}
                onChange={(e) => {
                  const next = e.target.value;
                  setSampleTypeCode(next);
                  if (next === 'BOTTOM_HOLE' || next === 'SHIPPING_BOTTLE') {
                    setQrEnabled(true);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {availableTypeOptions.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label_ar}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="smp-status" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                حالة العينة
              </label>
              <select
                id="smp-status"
                value={statusCode}
                onChange={(e) => setStatusCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {(sampleStatuses.length > 0
                  ? sampleStatuses
                  : [{ code: 'RECEIVED', label_ar: 'مستلمة في المختبر' }]
                ).map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.label_ar}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="smp-field" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الحقل
              </label>
              <select
                id="smp-field"
                required
                value={fieldId}
                onChange={(e) => {
                  const fid = Number(e.target.value);
                  setFieldId(fid);
                  const firstWell = wells.find((w) => w.field_id === fid)?.id ?? 0;
                  setWellId(firstWell);
                }}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value={0}>-- اختر الحقل --</option>
                {fields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="smp-well" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                البئر
              </label>
              <select
                id="smp-well"
                required
                value={wellId}
                onChange={(e) => {
                  const wid = Number(e.target.value);
                  setWellId(wid);
                  const chosen = wells.find((w) => w.id === wid);
                  if (chosen && chosen.formation && !formation) {
                    setFormation(chosen.formation);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value={0}>-- اختر البئر --</option>
                {filteredWells.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.well_name} ({w.well_code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="smp-form" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                التكوين المكمني
              </label>
              <input
                id="smp-form"
                type="text"
                list="smp-formations-list"
                value={formation}
                onChange={(e) => setFormation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
              <datalist id="smp-formations-list">
                {formations.map((fm) => (
                  <option key={fm.id} value={fm.label_ar} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="smp-source" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                المصدر (رأس البئر / الفاصل)
              </label>
              <input
                id="smp-source"
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Wellhead / Test Separator"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="smp-date" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تاريخ أخذ العينة
              </label>
              <input
                id="smp-date"
                type="date"
                dir="ltr"
                value={samplingDate}
                onChange={(e) => setSamplingDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label htmlFor="smp-receipt" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تاريخ الاستلام بالمختبر
              </label>
              <input
                id="smp-receipt"
                type="date"
                dir="ltr"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label htmlFor="smp-choke" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                مقاس الخانق (Choke Size)
              </label>
              <input
                id="smp-choke"
                type="text"
                dir="ltr"
                value={chokeSize}
                onChange={(e) => setChokeSize(e.target.value)}
                placeholder="32/64 in"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label htmlFor="smp-receiver" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اسم المستلم / الفاحص
              </label>
              <input
                id="smp-receiver"
                type="text"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          {/* Numeric measurements with selectable units */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="smp-press" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ضغط العينة
              </label>
              <div className="flex gap-1.5">
                <input
                  id="smp-press"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={samplePressure}
                  onChange={(e) => setSamplePressure(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة ضغط العينة"
                  value={samplePressureUnit}
                  onChange={(e) => setSamplePressureUnit(e.target.value as PressureUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="psi">psi</option>
                  <option value="bar">bar</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="smp-temp" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                درجة الحرارة
              </label>
              <div className="flex gap-1.5">
                <input
                  id="smp-temp"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={sampleTemp}
                  onChange={(e) => setSampleTemp(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة درجة الحرارة"
                  value={sampleTempUnit}
                  onChange={(e) => setSampleTempUnit(e.target.value as TempUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="F">°F</option>
                  <option value="C">°C</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="smp-open-p" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ضغط الفتح
              </label>
              <div className="flex gap-1.5">
                <input
                  id="smp-open-p"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={openingPressure}
                  onChange={(e) => setOpeningPressure(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة ضغط الفتح"
                  value={openingPressureUnit}
                  onChange={(e) => setOpeningPressureUnit(e.target.value as PressureUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="psi">psi</option>
                  <option value="bar">bar</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="smp-vol" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الحجم
              </label>
              <div className="flex gap-1.5">
                <input
                  id="smp-vol"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={volume}
                  onChange={(e) => setVolume(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة الحجم"
                  value={volumeUnit}
                  onChange={(e) => setVolumeUnit(e.target.value as VolumeUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="cc">cc</option>
                  <option value="bbl">bbl</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="smp-cyl-id" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الأسطوانة المسجلة (من سجل الأسطوانات)
              </label>
              <select
                id="smp-cyl-id"
                value={cylinderId}
                onChange={(e) => {
                  const cid = Number(e.target.value);
                  setCylinderId(cid);
                  const found = cylinders.find((c) => c.id === cid);
                  if (found) setCylinderNumber(found.cylinder_code);
                }}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value={0}>-- إدخال يدوي أو بدون ربط --</option>
                {cylinders.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cylinder_code} ({c.hydro_state === 'expired' ? 'منتهية الهيدروستاتيك!' : `صالح حتى ${c.hydro_test_expiry_date}`})
                  </option>
                ))}
              </select>
              {selectedCylinder?.hydro_state === 'expired' ? (
                <p className="mt-1 text-[11px] font-bold text-red-600 dark:text-red-400">
                  تحذير سلامة: الفحص الهيدروستاتيكي لهذه الأسطوانة منتهي الصلاحية!
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="smp-cyl-num" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                رقم الأسطوانة / الماسك النصي
              </label>
              <input
                id="smp-cyl-num"
                type="text"
                dir="ltr"
                value={cylinderNumber}
                onChange={(e) => setCylinderNumber(e.target.value)}
                placeholder="BHS-CYL-01"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="smp-notes" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              ملاحظات الاستلام والعينة
            </label>
            <textarea
              id="smp-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={qrEnabled}
              onChange={(e) => setQrEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>
              توليد رمز QR ذاتي التضمين لهذه العينة (مفعّل تلقائياً لعينات قاع البئر وأسطوانات الشحن)
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {saving ? 'جاري الحفظ...' : 'حفظ العينة'}
            </button>
          </div>
        </form>
      </Modal>

      <SampleDetailModal
        open={detailSampleId !== null}
        onClose={() => setDetailSampleId(null)}
        sampleId={detailSampleId}
        session={session}
        onUpdated={fetchSamples}
        onOpenQr={(smp) => setQrSample(smp)}
      />

      <SampleQrModal
        open={Boolean(qrSample)}
        onClose={() => setQrSample(null)}
        sample={qrSample}
        bootStatus={bootStatus}
      />

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSampleMatched={(smp) => setDetailSampleId(smp.id)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="نقل العينة إلى سلة المحذوفات"
        message={`هل تريد نقل العينة (${deleteTarget?.sample_number}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="warning"
        loading={deleting}
      />
    </div>
  );
}
