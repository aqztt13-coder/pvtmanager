import {
  Download,
  Edit3,
  Eye,
  FlaskConical,
  GitCompare,
  Paperclip,
  Plus,
  Printer,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  DensityUnit,
  FieldRecord,
  LabAttachmentRecord,
  PressureUnit,
  PvtAnalysisRecord,
  PvtAnalysisType,
  PvtStageMeasurement,
  SampleRecord,
  TempUnit,
  VolumeUnit,
  WellRecord,
} from '../../types/domain.ts';
import {
  formatBytesSize,
  formatConvertedMeasurement,
  PVT_TYPE_LABELS,
} from '../../utils/formatters.ts';
import { PvtComparisonModal } from '../pvt/PvtComparisonModal.tsx';
import { PvtReportModal } from '../pvt/PvtReportModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface PvtAnalysesViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

interface StageDraft {
  pressure: string;
  pressure_unit: PressureUnit;
  temperature: string;
  temperature_unit: TempUnit;
  liquid_volume: string;
  gas_volume: string;
  total_volume: string;
  volume_unit: VolumeUnit;
  relative_volume: string;
  oil_fvf_bo: string;
  solution_gor_rs: string;
  z_factor: string;
  density: string;
  viscosity_cp: string;
  notes: string;
}

function emptyStageDraft(
  defaultPressureUnit: PressureUnit = 'psi',
  defaultTempUnit: TempUnit = 'F',
  defaultVolumeUnit: VolumeUnit = 'cc'
): StageDraft {
  return {
    pressure: '',
    pressure_unit: defaultPressureUnit,
    temperature: '',
    temperature_unit: defaultTempUnit,
    liquid_volume: '',
    gas_volume: '',
    total_volume: '',
    volume_unit: defaultVolumeUnit,
    relative_volume: '',
    oil_fvf_bo: '',
    solution_gor_rs: '',
    z_factor: '',
    density: '',
    viscosity_cp: '',
    notes: '',
  };
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function PvtAnalysesView({ session, bootStatus, focusRequest }: PvtAnalysesViewProps) {
  const { showToast } = useToast();
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const [analyses, setAnalyses] = useState<PvtAnalysisRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<PvtAnalysisType | 'all'>('all');
  const [fieldFilter, setFieldFilter] = useState<number>(0);
  const [wellFilter, setWellFilter] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reference options
  const [samples, setSamples] = useState<SampleRecord[]>([]);
  const [fields, setFields] = useState<FieldRecord[]>([]);
  const [wells, setWells] = useState<WellRecord[]>([]);

  // Selection for Side-by-Side Comparison
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [comparedAnalyses, setComparedAnalyses] = useState<PvtAnalysisRecord[]>([]);
  const [comparing, setComparing] = useState(false);

  // Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PvtAnalysisRecord | null>(null);
  const [analysisNumber, setAnalysisNumber] = useState('');
  const [sampleId, setSampleId] = useState<number>(0);
  const [analysisType, setAnalysisType] = useState<PvtAnalysisType>('CME');
  const [testDate, setTestDate] = useState('');
  const [resTemp, setResTemp] = useState('');
  const [resTempUnit, setResTempUnit] = useState<TempUnit>('F');
  const [initPressure, setInitPressure] = useState('');
  const [initPressureUnit, setInitPressureUnit] = useState<PressureUnit>('psi');
  const [satPressure, setSatPressure] = useState('');
  const [satPressureUnit, setSatPressureUnit] = useState<PressureUnit>('psi');
  const [sampleVol, setSampleVol] = useState('');
  const [sampleVolUnit, setSampleVolUnit] = useState<VolumeUnit>('cc');
  const [density, setDensity] = useState('');
  const [densityUnit, setDensityUnit] = useState<DensityUnit>('g/cc');
  const [apiGravity, setApiGravity] = useState('');
  const [testerName, setTesterName] = useState('');
  const [notes, setNotes] = useState('');
  const [stages, setStages] = useState<StageDraft[]>([]);
  const [saving, setSaving] = useState(false);

  // Detail & Report Modals
  const [detailAnalysis, setDetailAnalysis] = useState<PvtAnalysisRecord | null>(null);
  const [detailAttachments, setDetailAttachments] = useState<LabAttachmentRecord[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailUnitSystem, setDetailUnitSystem] = useState<'original' | 'field' | 'metric'>('original');
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [reportAnalysis, setReportAnalysis] = useState<PvtAnalysisRecord | null>(null);

  // Soft delete dialog
  const [deleteTarget, setDeleteTarget] = useState<PvtAnalysisRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!focusRequest?.recordId) return;
    void openDetail(focusRequest.recordId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  const canCreate = session.permissions.includes('pvt.create');
  const canUpdate = session.permissions.includes('pvt.update');
  const canDelete = session.permissions.includes('pvt.delete');

  const loadReferenceData = useCallback(async () => {
    try {
      const [smpRes, fldRes, wllRes] = await Promise.all([
        session.permissions.includes('samples.view')
          ? pvtApi.listSamples({ page: 1, pageSize: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
        session.permissions.includes('fields.view')
          ? pvtApi.listFields({ page: 1, pageSize: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
        session.permissions.includes('wells.view')
          ? pvtApi.listWells({ page: 1, pageSize: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
      ]);
      setSamples(smpRes.items);
      setFields(fldRes.items);
      setWells(wllRes.items);
    } catch {
      // Ignore reference loading failure
    }
  }, [session.permissions]);

  const fetchAnalyses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listPvtAnalyses({
        search,
        analysisType: typeFilter,
        fieldId: fieldFilter > 0 ? fieldFilter : undefined,
        wellId: wellFilter > 0 ? wellFilter : undefined,
        page,
        pageSize,
      });
      setAnalyses(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل سجل تحاليل PVT.'
      );
    } finally {
      setLoading(false);
    }
  }, [fieldFilter, page, pageSize, search, typeFilter, wellFilter]);

  useEffect(() => {
    void loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    void fetchAnalyses();
  }, [fetchAnalyses]);

  const filteredWells = useMemo(
    () => wells.filter((w) => !fieldFilter || w.field_id === fieldFilter),
    [wells, fieldFilter]
  );

  const selectedSampleObj = useMemo(
    () => samples.find((s) => s.id === sampleId) ?? null,
    [samples, sampleId]
  );

  function toggleCompareSelection(id: number) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 4) {
        showToast('warning', 'يمكن مقارنة 4 تحاليل كحد أقصى في المرة الواحدة');
        return prev;
      }
      return [...prev, id];
    });
  }

  async function handleOpenCompare() {
    if (selectedIds.length < 2) {
      showToast('warning', 'يرجى تحديد تحليلين على الأقل للمقارنة الجانبية');
      return;
    }
    setComparing(true);
    try {
      const data = await pvtApi.comparePvtAnalyses(selectedIds);
      setComparedAnalyses(data);
      setCompareOpen(true);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل بيانات المقارنة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setComparing(false);
    }
  }

  function openCreate() {
    setEditing(null);
    setAnalysisNumber('');
    setSampleId(samples[0]?.id ?? 0);
    setAnalysisType('CME');
    setTestDate(new Date().toISOString().slice(0, 10));
    setResTemp('');
    setResTempUnit('F');
    setInitPressure('');
    setInitPressureUnit('psi');
    setSatPressure('');
    setSatPressureUnit('psi');
    setSampleVol('');
    setSampleVolUnit('cc');
    setDensity('');
    setDensityUnit('g/cc');
    setApiGravity('');
    setTesterName(session.user.full_name);
    setNotes('');
    setStages([emptyStageDraft('psi', 'F', 'cc')]);
    setFormOpen(true);
  }

  async function openEdit(row: PvtAnalysisRecord) {
    try {
      const detail = await pvtApi.getPvtDetail(row.id);
      const a = detail.analysis;
      setEditing(a);
      setAnalysisNumber(a.analysis_number);
      setSampleId(a.sample_id);
      setAnalysisType(a.analysis_type);
      setTestDate(a.test_date);
      setResTemp(a.reservoir_temperature !== null ? String(a.reservoir_temperature) : '');
      setResTempUnit(a.reservoir_temperature_unit);
      setInitPressure(a.initial_pressure !== null ? String(a.initial_pressure) : '');
      setInitPressureUnit(a.initial_pressure_unit);
      setSatPressure(a.saturation_pressure !== null ? String(a.saturation_pressure) : '');
      setSatPressureUnit(a.saturation_pressure_unit);
      setSampleVol(a.sample_volume !== null ? String(a.sample_volume) : '');
      setSampleVolUnit(a.sample_volume_unit);
      setDensity(a.density !== null ? String(a.density) : '');
      setDensityUnit(a.density_unit);
      setApiGravity(a.api_gravity !== null ? String(a.api_gravity) : '');
      setTesterName(a.tester_name);
      setNotes(a.notes);
      const mappedStages: StageDraft[] = (a.measurements ?? []).map((m) => ({
        pressure: m.pressure !== null ? String(m.pressure) : '',
        pressure_unit: m.pressure_unit,
        temperature: m.temperature !== null ? String(m.temperature) : '',
        temperature_unit: m.temperature_unit,
        liquid_volume: m.liquid_volume !== null ? String(m.liquid_volume) : '',
        gas_volume: m.gas_volume !== null ? String(m.gas_volume) : '',
        total_volume: m.total_volume !== null ? String(m.total_volume) : '',
        volume_unit: m.volume_unit,
        relative_volume: m.relative_volume !== null ? String(m.relative_volume) : '',
        oil_fvf_bo: m.oil_fvf_bo !== null ? String(m.oil_fvf_bo) : '',
        solution_gor_rs: m.solution_gor_rs !== null ? String(m.solution_gor_rs) : '',
        z_factor: m.z_factor !== null ? String(m.z_factor) : '',
        density: m.density !== null ? String(m.density) : '',
        viscosity_cp: m.viscosity_cp !== null ? String(m.viscosity_cp) : '',
        notes: m.notes ?? '',
      }));
      setStages(mappedStages);
      setFormOpen(true);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل بيانات التحليل للتعديل',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  function updateStageField<K extends keyof StageDraft>(
    idx: number,
    key: K,
    value: StageDraft[K]
  ) {
    setStages((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [key]: value } : row))
    );
  }

  async function handleSaveAnalysis(e: FormEvent) {
    e.preventDefault();
    if (!sampleId) {
      showToast('error', 'يرجى اختيار العينة المرتبطة بهذا التحليل');
      return;
    }
    setSaving(true);
    try {
      const measurementsPayload: PvtStageMeasurement[] = stages.map((st, idx) => ({
        stage_no: idx + 1,
        pressure: parseOptionalNumber(st.pressure),
        pressure_unit: st.pressure_unit,
        temperature: parseOptionalNumber(st.temperature),
        temperature_unit: st.temperature_unit,
        liquid_volume: parseOptionalNumber(st.liquid_volume),
        gas_volume: parseOptionalNumber(st.gas_volume),
        total_volume: parseOptionalNumber(st.total_volume),
        volume_unit: st.volume_unit,
        relative_volume: parseOptionalNumber(st.relative_volume),
        oil_fvf_bo: parseOptionalNumber(st.oil_fvf_bo),
        solution_gor_rs: parseOptionalNumber(st.solution_gor_rs),
        z_factor: parseOptionalNumber(st.z_factor),
        density: parseOptionalNumber(st.density),
        viscosity_cp: parseOptionalNumber(st.viscosity_cp),
        notes: st.notes.trim(),
      }));

      const payload = {
        analysis_number: analysisNumber,
        sample_id: sampleId,
        analysis_type: analysisType,
        test_date: testDate,
        reservoir_temperature: parseOptionalNumber(resTemp),
        reservoir_temperature_unit: resTempUnit,
        initial_pressure: parseOptionalNumber(initPressure),
        initial_pressure_unit: initPressureUnit,
        saturation_pressure: parseOptionalNumber(satPressure),
        saturation_pressure_unit: satPressureUnit,
        sample_volume: parseOptionalNumber(sampleVol),
        sample_volume_unit: sampleVolUnit,
        density: parseOptionalNumber(density),
        density_unit: densityUnit,
        api_gravity: parseOptionalNumber(apiGravity),
        measurements: measurementsPayload,
        tester_name: testerName,
        notes,
      };

      if (editing) {
        await pvtApi.updatePvtAnalysis(editing.id, payload);
        showToast('success', 'تم تحديث نتائج تحليل PVT بنجاح');
      } else {
        await pvtApi.createPvtAnalysis(payload);
        showToast('success', 'تم تسجيل تحليل PVT بنجاح');
      }
      setFormOpen(false);
      await fetchAnalyses();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ التحليل',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  }

  async function openDetail(id: number) {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await pvtApi.getPvtDetail(id);
      setDetailAnalysis(res.analysis);
      setDetailAttachments(res.attachments);
    } catch (err) {
      setDetailOpen(false);
      showToast(
        'error',
        'تعذر تحميل تفاصيل التحليل',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleOpenReport(row: PvtAnalysisRecord) {
    try {
      const res = await pvtApi.getPvtDetail(row.id);
      setReportAnalysis(res.analysis);
    } catch (err) {
      showToast(
        'error',
        'تعذر تجهيز التقرير الرسمي للتحليل',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleUploadAttachment(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !detailAnalysis) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('error', 'الحد الأقصى لحجم المرفق 10 ميجابايت');
      return;
    }
    setUploadingAttachment(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = typeof reader.result === 'string' ? reader.result : '';
        await pvtApi.uploadAttachment({
          entity_type: 'pvt_analysis',
          entity_id: detailAnalysis.id,
          filename: file.name,
          mimeType: file.type,
          base64Data,
        });
        showToast('success', 'تم إرفاق ملف التحليل بنجاح');
        await Promise.all([openDetail(detailAnalysis.id), fetchAnalyses()]);
      } catch (err) {
        showToast(
          'error',
          'تعذر رفع المرفق',
          err instanceof ApiClientError ? err.message : undefined
        );
      } finally {
        setUploadingAttachment(false);
        if (attachmentInputRef.current) attachmentInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleDownloadAttachment(att: LabAttachmentRecord) {
    try {
      const { base64Data, record } = await pvtApi.downloadAttachment(att.id);
      const byteString = atob(base64Data);
      const bytes = new Uint8Array(byteString.length);
      for (let i = 0; i < byteString.length; i++) {
        bytes[i] = byteString.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: record.mime_type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = record.original_filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(
        'error',
        'تعذر تنزيل المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleDeleteAttachment(attId: number) {
    if (!detailAnalysis) return;
    try {
      await pvtApi.deleteAttachment(attId);
      showToast('info', 'تم حذف المرفق');
      await Promise.all([openDetail(detailAnalysis.id), fetchAnalyses()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeletePvtAnalysis(deleteTarget.id);
      showToast('success', 'تم نقل التحليل إلى سلة المحذوفات');
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setDeleteTarget(null);
      await fetchAnalyses();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف التحليل',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: DataTableColumn<PvtAnalysisRecord>[] = [
    {
      key: 'select',
      header: 'مقارنة',
      render: (row) => (
        <input
          type="checkbox"
          checked={selectedIds.includes(row.id)}
          onChange={() => toggleCompareSelection(row.id)}
          aria-label={`تحديد التحليل ${row.analysis_number} للمقارنة`}
          className="h-4 w-4 rounded border-slate-300"
        />
      ),
    },
    {
      key: 'analysis_number',
      header: 'رقم التحليل والنوع',
      render: (row) => (
        <div>
          <p dir="ltr" className="font-mono-tabular font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
            {row.analysis_number}
          </p>
          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
            {PVT_TYPE_LABELS[row.analysis_type]}
          </p>
        </div>
      ),
    },
    {
      key: 'sample_field',
      header: 'العينة / الحقل / البئر',
      render: (row) => (
        <div className="text-xs">
          <p dir="ltr" className="font-mono-tabular font-semibold text-slate-900 dark:text-white text-right">
            {row.sample_number}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {row.field_name} · {row.well_name}
          </p>
        </div>
      ),
    },
    {
      key: 'conditions',
      header: 'الظروف المكمنية والنتائج الرئيسية',
      render: (row) => (
        <div dir="ltr" className="font-mono-tabular text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5 text-left">
          <p>
            T: {formatConvertedMeasurement(row.reservoir_temperature, row.reservoir_temperature_unit)}{' '}
            | Pb: {formatConvertedMeasurement(row.saturation_pressure, row.saturation_pressure_unit)}
          </p>
          <p className="text-slate-500">
            ρ: {formatConvertedMeasurement(row.density, row.density_unit, undefined, 4)} |{' '}
            API: {row.api_gravity !== null ? `${row.api_gravity}°` : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'meta',
      header: 'التاريخ والفاحص',
      render: (row) => (
        <div className="text-xs">
          <p dir="ltr" className="font-mono-tabular text-slate-800 dark:text-slate-200 text-right">
            {row.test_date}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {row.tester_name || '—'} · {(row.measurements?.length ?? 0)} مرحلة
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
            onClick={() => void openDetail(row.id)}
            aria-label={`تفاصيل التحليل ${row.analysis_number}`}
            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleOpenReport(row)}
            aria-label={`طباعة تقرير ${row.analysis_number}`}
            className="rounded-md border border-slate-200 p-1.5 text-[#0B1F3A] hover:bg-slate-100 dark:border-slate-700 dark:text-[#C89B3C] dark:hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => void openEdit(row)}
              aria-label={`تعديل ${row.analysis_number}`}
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.analysis_number}`}
              className="rounded-md border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  const targetP =
    detailUnitSystem === 'field' ? 'psi' : detailUnitSystem === 'metric' ? 'bar' : undefined;
  const targetT =
    detailUnitSystem === 'field' ? 'F' : detailUnitSystem === 'metric' ? 'C' : undefined;
  const targetV =
    detailUnitSystem === 'field' ? 'bbl' : detailUnitSystem === 'metric' ? 'cc' : undefined;
  const targetD =
    detailUnitSystem === 'field' ? 'g/cc' : detailUnitSystem === 'metric' ? 'kg/m3' : undefined;

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={analyses}
        rowKey={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={() => void fetchAnalyses()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="بحث برقم التحليل، رقم العينة، الحقل، البئر أو الفاحص..."
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        emptyMessage="لا توجد تحاليل PVT مسجلة بعد."
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as PvtAnalysisType | 'all');
                setPage(1);
              }}
              aria-label="تصفية نوع تحليل PVT"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">كل أنواع تحاليل PVT</option>
              <option value="CME">CME · التمدد بثبوت الكتلة</option>
              <option value="DLE">DLE · التحرر التفاضلي</option>
              <option value="CCE">CCE · التمدد بثبوت التركيب</option>
              <option value="CVD">CVD · الاستنزاف بثبوت الحجم</option>
              <option value="CMD">CMD · الاستنزاف بثبوت الكتلة</option>
            </select>

            <select
              value={fieldFilter}
              onChange={(e) => {
                setFieldFilter(Number(e.target.value));
                setWellFilter(0);
                setPage(1);
              }}
              aria-label="تصفية حسب الحقل"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value={0}>كل الحقول</option>
              {fields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>

            <select
              value={wellFilter}
              onChange={(e) => {
                setWellFilter(Number(e.target.value));
                setPage(1);
              }}
              aria-label="تصفية حسب البئر"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value={0}>كل الآبار</option>
              {filteredWells.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.well_name} ({w.well_code})
                </option>
              ))}
            </select>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.length < 2 || comparing}
              onClick={() => void handleOpenCompare()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-[#C89B3C] whitespace-nowrap shrink-0"
            >
              <GitCompare className="h-4 w-4" />
              <span>
                مقارنة التحاليل المحددة ({selectedIds.length})
              </span>
            </button>
            {canCreate ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>تسجيل تحليل PVT</span>
              </button>
            ) : null}
          </div>
        }
      />

      {/* Create / Edit PVT Analysis Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing
            ? `تعديل تحليل PVT: ${editing.analysis_number}`
            : 'تسجيل تحليل PVT مختبري جديد'
        }
        maxWidthClass="max-w-6xl"
      >
        <form onSubmit={handleSaveAnalysis} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label
                htmlFor="pvt-number"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                رقم التحليل الفريد
              </label>
              <input
                id="pvt-number"
                type="text"
                dir="ltr"
                required
                value={analysisNumber}
                onChange={(e) => setAnalysisNumber(e.target.value.toUpperCase())}
                placeholder="PVT-CME-2026-001"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="pvt-sample"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                العينة المرتبطة
              </label>
              <select
                id="pvt-sample"
                required
                value={sampleId}
                onChange={(e) => setSampleId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value={0}>-- اختر العينة --</option>
                {samples.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sample_number} ({s.field_name} / {s.well_name})
                  </option>
                ))}
              </select>
              {selectedSampleObj ? (
                <p className="mt-1 text-[11px] text-slate-500">
                  {selectedSampleObj.field_name} · {selectedSampleObj.well_name}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="pvt-type"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                نوع التحليل
              </label>
              <select
                id="pvt-type"
                value={analysisType}
                onChange={(e) => setAnalysisType(e.target.value as PvtAnalysisType)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="CME">CME · التمدد بثبوت الكتلة</option>
                <option value="DLE">DLE · التحرر التفاضلي</option>
                <option value="CCE">CCE · التمدد بثبوت التركيب</option>
                <option value="CVD">CVD · الاستنزاف بثبوت الحجم</option>
                <option value="CMD">CMD · الاستنزاف بثبوت الكتلة</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pvt-date"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                تاريخ الفحص
              </label>
              <input
                id="pvt-date"
                type="date"
                dir="ltr"
                required
                value={testDate}
                onChange={(e) => setTestDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <label
                htmlFor="pvt-res-t"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                حرارة المكمن
              </label>
              <div className="flex gap-1">
                <input
                  id="pvt-res-t"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={resTemp}
                  onChange={(e) => setResTemp(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة حرارة المكمن"
                  value={resTempUnit}
                  onChange={(e) => setResTempUnit(e.target.value as TempUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="F">°F</option>
                  <option value="C">°C</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="pvt-init-p"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                الضغط الابتدائي
              </label>
              <div className="flex gap-1">
                <input
                  id="pvt-init-p"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={initPressure}
                  onChange={(e) => setInitPressure(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة الضغط الابتدائي"
                  value={initPressureUnit}
                  onChange={(e) => setInitPressureUnit(e.target.value as PressureUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="psi">psi</option>
                  <option value="bar">bar</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="pvt-sat-p"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                ضغط التشبع
              </label>
              <div className="flex gap-1">
                <input
                  id="pvt-sat-p"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={satPressure}
                  onChange={(e) => setSatPressure(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة ضغط التشبع"
                  value={satPressureUnit}
                  onChange={(e) => setSatPressureUnit(e.target.value as PressureUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="psi">psi</option>
                  <option value="bar">bar</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="pvt-vol"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                حجم العينة
              </label>
              <div className="flex gap-1">
                <input
                  id="pvt-vol"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={sampleVol}
                  onChange={(e) => setSampleVol(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة حجم العينة"
                  value={sampleVolUnit}
                  onChange={(e) => setSampleVolUnit(e.target.value as VolumeUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="cc">cc</option>
                  <option value="bbl">bbl</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="pvt-density"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                الكثافة
              </label>
              <div className="flex gap-1">
                <input
                  id="pvt-density"
                  type="number"
                  step="any"
                  dir="ltr"
                  value={density}
                  onChange={(e) => setDensity(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
                <select
                  aria-label="وحدة الكثافة"
                  value={densityUnit}
                  onChange={(e) => setDensityUnit(e.target.value as DensityUnit)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-2 text-[11px] font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="g/cc">g/cc</option>
                  <option value="kg/m3">kg/m3</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="pvt-api"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                API Gravity
              </label>
              <input
                id="pvt-api"
                type="number"
                step="any"
                dir="ltr"
                value={apiGravity}
                onChange={(e) => setApiGravity(e.target.value)}
                placeholder="34.5"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm tabular-nums text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pvt-tester"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                المهندس / الفاحص المسؤول
              </label>
              <input
                id="pvt-tester"
                type="text"
                value={testerName}
                onChange={(e) => setTesterName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="pvt-notes"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                الملاحظات المختبرية
              </label>
              <input
                id="pvt-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          {/* Structured Multi-Stage Measurement Table Editor */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                  جدول القياسات المختبرية متعددة المراحل ({stages.length})
                </h4>
                <p className="text-[11px] text-slate-500">
                  تُحفظ الخلايا غير المدخلة فارغةً دون أي تقدير تلقائي التزاماً بالدقة المختبرية.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setStages((prev) => [
                    ...prev,
                    emptyStageDraft(initPressureUnit, resTempUnit, sampleVolUnit),
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-[#C89B3C]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة مرحلة قياس</span>
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="min-w-full divide-y divide-slate-200 text-[11px] dark:divide-slate-800">
                <thead className="bg-slate-100 dark:bg-slate-950">
                  <tr>
                    <th className="px-2 py-2 text-right font-bold">#</th>
                    <th className="px-2 py-2 text-right font-bold">الضغط</th>
                    <th className="px-2 py-2 text-right font-bold">الوحدة</th>
                    <th className="px-2 py-2 text-right font-bold">الحرارة</th>
                    <th className="px-2 py-2 text-right font-bold">حجم السائل</th>
                    <th className="px-2 py-2 text-right font-bold">حجم الغاز</th>
                    <th className="px-2 py-2 text-right font-bold">الحجم الكلي</th>
                    <th className="px-2 py-2 text-right font-bold">Vrel</th>
                    <th className="px-2 py-2 text-right font-bold">Bo</th>
                    <th className="px-2 py-2 text-right font-bold">Rs</th>
                    <th className="px-2 py-2 text-right font-bold">Z</th>
                    <th className="px-2 py-2 text-right font-bold">اللزوجة</th>
                    <th className="px-2 py-2 text-right font-bold">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {stages.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="px-3 py-4 text-center text-slate-500">
                        لا توجد مراحل مضافة. انقر على "إضافة مرحلة قياس" لإدخال القراءات.
                      </td>
                    </tr>
                  ) : (
                    stages.map((st, idx) => (
                      <tr key={idx}>
                        <td className="px-2 py-1.5 font-bold tabular-nums">{idx + 1}</td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`ضغط المرحلة ${idx + 1}`}
                            value={st.pressure}
                            onChange={(e) => updateStageField(idx, 'pressure', e.target.value)}
                            className="w-20 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <select
                            aria-label={`وحدة ضغط المرحلة ${idx + 1}`}
                            value={st.pressure_unit}
                            onChange={(e) =>
                              updateStageField(idx, 'pressure_unit', e.target.value as PressureUnit)
                            }
                            className="rounded border border-slate-300 bg-slate-50 px-1 py-1 font-mono-tabular text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          >
                            <option value="psi">psi</option>
                            <option value="bar">bar</option>
                          </select>
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`حرارة المرحلة ${idx + 1}`}
                            value={st.temperature}
                            onChange={(e) => updateStageField(idx, 'temperature', e.target.value)}
                            className="w-16 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`حجم السائل للمرحلة ${idx + 1}`}
                            value={st.liquid_volume}
                            onChange={(e) => updateStageField(idx, 'liquid_volume', e.target.value)}
                            className="w-16 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`حجم الغاز للمرحلة ${idx + 1}`}
                            value={st.gas_volume}
                            onChange={(e) => updateStageField(idx, 'gas_volume', e.target.value)}
                            className="w-16 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`الحجم الكلي للمرحلة ${idx + 1}`}
                            value={st.total_volume}
                            onChange={(e) => updateStageField(idx, 'total_volume', e.target.value)}
                            className="w-16 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`Vrel للمرحلة ${idx + 1}`}
                            value={st.relative_volume}
                            onChange={(e) => updateStageField(idx, 'relative_volume', e.target.value)}
                            className="w-16 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`Bo للمرحلة ${idx + 1}`}
                            value={st.oil_fvf_bo}
                            onChange={(e) => updateStageField(idx, 'oil_fvf_bo', e.target.value)}
                            className="w-16 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`Rs للمرحلة ${idx + 1}`}
                            value={st.solution_gor_rs}
                            onChange={(e) => updateStageField(idx, 'solution_gor_rs', e.target.value)}
                            className="w-16 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`معامل Z للمرحلة ${idx + 1}`}
                            value={st.z_factor}
                            onChange={(e) => updateStageField(idx, 'z_factor', e.target.value)}
                            className="w-14 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            aria-label={`اللزوجة للمرحلة ${idx + 1}`}
                            value={st.viscosity_cp}
                            onChange={(e) => updateStageField(idx, 'viscosity_cp', e.target.value)}
                            className="w-14 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-left font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                          />
                        </td>
                        <td className="px-1.5 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setStages((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`إزالة المرحلة ${idx + 1}`}
                            className="rounded p-1 text-red-600 hover:bg-red-50 dark:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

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
              {saving ? 'جاري الحفظ...' : 'حفظ التحليل'}
            </button>
          </div>
        </form>
      </Modal>

      {/* PVT Analysis Detail Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={
          detailAnalysis
            ? `بطاقة تحليل PVT: ${detailAnalysis.analysis_number}`
            : 'تفاصيل التحليل'
        }
        maxWidthClass="max-w-5xl"
      >
        {detailLoading || !detailAnalysis ? (
          <div className="py-10 text-center text-xs text-slate-500">
            جاري تحميل نتائج التحليل والمرفقات...
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-2 text-xs">
                <FlaskConical className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
                <span className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                  {PVT_TYPE_LABELS[detailAnalysis.analysis_type]}
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-semibold">
                  {detailAnalysis.sample_number} ({detailAnalysis.field_name} / {detailAnalysis.well_name})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setDetailUnitSystem('original')}
                    className={`rounded px-2.5 py-1 font-semibold ${
                      detailUnitSystem === 'original'
                        ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    الأصلية
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailUnitSystem('field')}
                    className={`rounded px-2.5 py-1 font-semibold ${
                      detailUnitSystem === 'field'
                        ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    حقلية (psi / °F)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailUnitSystem('metric')}
                    className={`rounded px-2.5 py-1 font-semibold ${
                      detailUnitSystem === 'metric'
                        ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    مترية (bar / °C)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setReportAnalysis(detailAnalysis)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>طباعة التقرير الرسمي</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">حرارة المكمن</p>
                <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-right">
                  {formatConvertedMeasurement(
                    detailAnalysis.reservoir_temperature,
                    detailAnalysis.reservoir_temperature_unit,
                    targetT
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">الضغط الابتدائي</p>
                <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-right">
                  {formatConvertedMeasurement(
                    detailAnalysis.initial_pressure,
                    detailAnalysis.initial_pressure_unit,
                    targetP
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">ضغط التشبع</p>
                <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-[#0B1F3A] dark:text-[#C89B3C] text-right">
                  {formatConvertedMeasurement(
                    detailAnalysis.saturation_pressure,
                    detailAnalysis.saturation_pressure_unit,
                    targetP
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">حجم العينة</p>
                <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-right">
                  {formatConvertedMeasurement(
                    detailAnalysis.sample_volume,
                    detailAnalysis.sample_volume_unit,
                    targetV,
                    4
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">الكثافة</p>
                <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-right">
                  {formatConvertedMeasurement(
                    detailAnalysis.density,
                    detailAnalysis.density_unit,
                    targetD,
                    4
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">API Gravity</p>
                <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-right">
                  {detailAnalysis.api_gravity !== null ? `${detailAnalysis.api_gravity}°` : '—'}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                <thead className="bg-slate-50 dark:bg-slate-950">
                  <tr>
                    <th className="px-2.5 py-2 text-right font-bold">#</th>
                    <th className="px-2.5 py-2 text-right font-bold">الضغط</th>
                    <th className="px-2.5 py-2 text-right font-bold">الحرارة</th>
                    <th className="px-2.5 py-2 text-right font-bold">السائل</th>
                    <th className="px-2.5 py-2 text-right font-bold">الغاز</th>
                    <th className="px-2.5 py-2 text-right font-bold">الكلي</th>
                    <th className="px-2.5 py-2 text-right font-bold">Vrel</th>
                    <th className="px-2.5 py-2 text-right font-bold">Bo</th>
                    <th className="px-2.5 py-2 text-right font-bold">Rs</th>
                    <th className="px-2.5 py-2 text-right font-bold">Z</th>
                    <th className="px-2.5 py-2 text-right font-bold">اللزوجة (cP)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {(detailAnalysis.measurements ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-6 text-center text-slate-500">
                        لا توجد مراحل قياس مسجلة.
                      </td>
                    </tr>
                  ) : (
                    (detailAnalysis.measurements ?? []).map((st, idx) => (
                      <tr key={idx}>
                        <td className="px-2.5 py-2 font-bold tabular-nums">{st.stage_no}</td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {formatConvertedMeasurement(st.pressure, st.pressure_unit, targetP)}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {formatConvertedMeasurement(st.temperature, st.temperature_unit, targetT)}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {st.liquid_volume ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {st.gas_volume ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {st.total_volume ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {st.relative_volume ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {st.oil_fvf_bo ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {st.solution_gor_rs ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {st.z_factor ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2.5 py-2 font-mono-tabular text-right">
                          {st.viscosity_cp ?? '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Lab Attachments Section */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                  <Paperclip className="h-4 w-4" />
                  مرفقات وملفات تحليل PVT ({detailAttachments.length})
                </h4>
                {canUpdate ? (
                  <>
                    <input
                      ref={attachmentInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.docx,.csv,.txt"
                      onChange={(e) => void handleUploadAttachment(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingAttachment}
                      onClick={() => attachmentInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{uploadingAttachment ? 'جاري الرفع...' : 'إرفاق ملف'}</span>
                    </button>
                  </>
                ) : null}
              </div>

              {detailAttachments.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500">لا توجد مرفقات.</p>
              ) : (
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                  {detailAttachments.map((att) => (
                    <div key={att.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                          {att.original_filename}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {formatBytesSize(att.size_bytes)} · {att.uploaded_by_name}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDownloadAttachment(att)}
                          aria-label={`تنزيل ${att.original_filename}`}
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {canUpdate ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteAttachment(att.id)}
                            aria-label={`حذف ${att.original_filename}`}
                            className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </Modal>

      <PvtComparisonModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        analyses={comparedAnalyses}
      />

      <PvtReportModal
        open={Boolean(reportAnalysis)}
        onClose={() => setReportAnalysis(null)}
        analysis={reportAnalysis}
        bootStatus={bootStatus}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="نقل التحليل إلى سلة المحذوفات"
        message={`هل تريد نقل تحليل PVT (${deleteTarget?.analysis_number}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="warning"
        loading={deleting}
      />
    </div>
  );
}
