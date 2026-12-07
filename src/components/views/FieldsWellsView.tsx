import {
  Building2,
  Edit3,
  Eye,
  FlaskConical,
  Layers,
  MapPin,
  Plus,
  TestTubes,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  FieldRecord,
  LookupValueRecord,
  PvtAnalysisRecord,
  SampleRecord,
  WellRecord,
} from '../../types/domain.ts';
import { formatIraqiDate, PVT_TYPE_LABELS } from '../../utils/formatters.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface FieldsWellsViewProps {
  session: AuthenticatedSession;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function FieldsWellsView({ session, focusRequest }: FieldsWellsViewProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'fields' | 'wells'>('fields');

  // Fields state
  const [fields, setFields] = useState<FieldRecord[]>([]);
  const [fieldsTotal, setFieldsTotal] = useState(0);
  const [fieldsPage, setFieldsPage] = useState(1);
  const [fieldsPageSize, setFieldsPageSize] = useState(15);
  const [fieldsSearch, setFieldsSearch] = useState('');
  const [fieldsLoading, setFieldsLoading] = useState(true);
  const [fieldsError, setFieldsError] = useState<string | null>(null);

  // Wells state
  const [wells, setWells] = useState<WellRecord[]>([]);
  const [wellsTotal, setWellsTotal] = useState(0);
  const [wellsPage, setWellsPage] = useState(1);
  const [wellsPageSize, setWellsPageSize] = useState(15);
  const [wellsSearch, setWellsSearch] = useState('');
  const [wellsFieldFilter, setWellsFieldFilter] = useState<string>('');
  const [wellsLoading, setWellsLoading] = useState(true);
  const [wellsError, setWellsError] = useState<string | null>(null);

  // Reference lists for dropdowns
  const [allFields, setAllFields] = useState<FieldRecord[]>([]);
  const [formations, setFormations] = useState<LookupValueRecord[]>([]);

  // Field Modal
  const [fieldModalOpen, setFieldModalOpen] = useState(false);
  const [editingField, setEditingField] = useState<FieldRecord | null>(null);
  const [fName, setFName] = useState('');
  const [fCode, setFCode] = useState('');
  const [fLocation, setFLocation] = useState('');
  const [fDescription, setFDescription] = useState('');
  const [fNotes, setFNotes] = useState('');
  const [savingField, setSavingField] = useState(false);

  // Well Modal
  const [wellModalOpen, setWellModalOpen] = useState(false);
  const [editingWell, setEditingWell] = useState<WellRecord | null>(null);
  const [wFieldId, setWFieldId] = useState<number>(0);
  const [wName, setWName] = useState('');
  const [wCode, setWCode] = useState('');
  const [wType, setWType] = useState('');
  const [wFormation, setWFormation] = useState('');
  const [wStatus, setWStatus] = useState('نشط ومنتج');
  const [wAdditionalInfo, setWAdditionalInfo] = useState('');
  const [savingWell, setSavingWell] = useState(false);

  // Delete dialogs
  const [deleteFieldTarget, setDeleteFieldTarget] = useState<FieldRecord | null>(null);
  const [deleteWellTarget, setDeleteWellTarget] = useState<WellRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Detail modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTitle, setDetailTitle] = useState('');
  const [detailMeta, setDetailMeta] = useState<Array<{ label: string; value: string }>>([]);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.subTab === 'fields' || focusRequest.subTab === 'wells') {
      setActiveTab(focusRequest.subTab);
    }
    if (focusRequest.recordId) {
      const targetId = focusRequest.recordId;
      if (focusRequest.subTab === 'wells') {
        void pvtApi
          .getWellDetail(targetId)
          .then((d) => {
            void openWellDetailModal(d.well);
          })
          .catch(() => {
            // Ignore if inaccessible
          });
      } else {
        void pvtApi
          .getFieldDetail(targetId)
          .then((d) => {
            void openFieldDetailModal(d.field);
          })
          .catch(() => {
            // Ignore if inaccessible
          });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);
  const [detailSamples, setDetailSamples] = useState<SampleRecord[]>([]);
  const [detailAnalyses, setDetailAnalyses] = useState<PvtAnalysisRecord[]>([]);
  const [detailWells, setDetailWells] = useState<WellRecord[]>([]);

  const canCreateField = session.permissions.includes('fields.create');
  const canUpdateField = session.permissions.includes('fields.update');
  const canDeleteField = session.permissions.includes('fields.delete');
  const canViewWells = session.permissions.includes('wells.view');
  const canCreateWell = session.permissions.includes('wells.create');
  const canUpdateWell = session.permissions.includes('wells.update');
  const canDeleteWell = session.permissions.includes('wells.delete');

  const loadReferenceData = useCallback(async () => {
    try {
      const [fieldsRes, lookupsRes] = await Promise.all([
        pvtApi.listFields({ page: 1, pageSize: 100 }),
        session.permissions.includes('lookups.view')
          ? pvtApi.listLookups({
              category: 'reservoir_formations',
              status: 'active',
              page: 1,
              pageSize: 100,
            })
          : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 100 }),
      ]);
      setAllFields(fieldsRes.items);
      setFormations(lookupsRes.items);
    } catch {
      // Ignore reference loading failure here
    }
  }, [session.permissions]);

  const loadFields = useCallback(async () => {
    setFieldsLoading(true);
    setFieldsError(null);
    try {
      const res = await pvtApi.listFields({
        search: fieldsSearch,
        page: fieldsPage,
        pageSize: fieldsPageSize,
      });
      setFields(res.items);
      setFieldsTotal(res.total);
    } catch (err) {
      setFieldsError(
        err instanceof ApiClientError ? err.message : 'تعذر تحميل قائمة الحقول.'
      );
    } finally {
      setFieldsLoading(false);
    }
  }, [fieldsPage, fieldsPageSize, fieldsSearch]);

  const loadWells = useCallback(async () => {
    if (!canViewWells) {
      setWellsLoading(false);
      return;
    }
    setWellsLoading(true);
    setWellsError(null);
    try {
      const res = await pvtApi.listWells({
        fieldId: wellsFieldFilter ? Number(wellsFieldFilter) : undefined,
        search: wellsSearch,
        page: wellsPage,
        pageSize: wellsPageSize,
      });
      setWells(res.items);
      setWellsTotal(res.total);
    } catch (err) {
      setWellsError(
        err instanceof ApiClientError ? err.message : 'تعذر تحميل قائمة الآبار.'
      );
    } finally {
      setWellsLoading(false);
    }
  }, [canViewWells, wellsFieldFilter, wellsPage, wellsPageSize, wellsSearch]);

  useEffect(() => {
    void loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    void loadFields();
  }, [loadFields]);

  useEffect(() => {
    void loadWells();
  }, [loadWells]);

  function openCreateField() {
    setEditingField(null);
    setFName('');
    setFCode('');
    setFLocation('');
    setFDescription('');
    setFNotes('');
    setFieldModalOpen(true);
  }

  function openEditField(field: FieldRecord) {
    setEditingField(field);
    setFName(field.name);
    setFCode(field.code);
    setFLocation(field.location);
    setFDescription(field.description);
    setFNotes(field.notes);
    setFieldModalOpen(true);
  }

  async function handleSaveField(e: FormEvent) {
    e.preventDefault();
    setSavingField(true);
    try {
      if (editingField) {
        await pvtApi.updateField(editingField.id, {
          name: fName,
          code: fCode,
          location: fLocation,
          description: fDescription,
          notes: fNotes,
        });
        showToast('success', 'تم تحديث بيانات الحقل بنجاح');
      } else {
        await pvtApi.createField({
          name: fName,
          code: fCode,
          location: fLocation,
          description: fDescription,
          notes: fNotes,
        });
        showToast('success', 'تم تسجيل الحقل الجديد بنجاح');
      }
      setFieldModalOpen(false);
      await Promise.all([loadFields(), loadReferenceData(), loadWells()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ بيانات الحقل',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingField(false);
    }
  }

  function openCreateWell() {
    setEditingWell(null);
    setWFieldId(allFields[0]?.id ?? 0);
    setWName('');
    setWCode('');
    setWType('بئر نفطي منتج');
    setWFormation(formations[0]?.label_ar ?? '');
    setWStatus('نشط ومنتج');
    setWAdditionalInfo('');
    setWellModalOpen(true);
  }

  function openEditWell(well: WellRecord) {
    setEditingWell(well);
    setWFieldId(well.field_id);
    setWName(well.well_name);
    setWCode(well.well_code);
    setWType(well.well_type);
    setWFormation(well.formation);
    setWStatus(well.status);
    setWAdditionalInfo(well.additional_info);
    setWellModalOpen(true);
  }

  async function handleSaveWell(e: FormEvent) {
    e.preventDefault();
    if (!wFieldId) {
      showToast('error', 'يرجى اختيار الحقل التابع له البئر أولاً');
      return;
    }
    setSavingWell(true);
    try {
      if (editingWell) {
        await pvtApi.updateWell(editingWell.id, {
          field_id: wFieldId,
          well_name: wName,
          well_code: wCode,
          well_type: wType,
          formation: wFormation,
          status: wStatus,
          additional_info: wAdditionalInfo,
        });
        showToast('success', 'تم تحديث بيانات البئر بنجاح');
      } else {
        await pvtApi.createWell({
          field_id: wFieldId,
          well_name: wName,
          well_code: wCode,
          well_type: wType,
          formation: wFormation,
          status: wStatus,
          additional_info: wAdditionalInfo,
        });
        showToast('success', 'تم تسجيل البئر الجديد بنجاح');
      }
      setWellModalOpen(false);
      await Promise.all([loadWells(), loadFields()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ بيانات البئر',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingWell(false);
    }
  }

  async function handleConfirmDeleteField() {
    if (!deleteFieldTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeleteField(deleteFieldTarget.id);
      showToast('success', 'تم نقل الحقل إلى سلة المحذوفات');
      setDeleteFieldTarget(null);
      await Promise.all([loadFields(), loadReferenceData()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف الحقل',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleConfirmDeleteWell() {
    if (!deleteWellTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeleteWell(deleteWellTarget.id);
      showToast('success', 'تم نقل البئر إلى سلة المحذوفات');
      setDeleteWellTarget(null);
      await Promise.all([loadWells(), loadFields()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف البئر',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  async function openFieldDetailModal(field: FieldRecord) {
    setDetailTitle(`تفاصيل الحقل: ${field.name} (${field.code})`);
    setDetailMeta([
      { label: 'الرمز القياسي', value: field.code },
      { label: 'الموقع الجغرافي', value: field.location || '—' },
      { label: 'الوصف', value: field.description || '—' },
      { label: 'ملاحظات', value: field.notes || '—' },
    ]);
    setDetailSamples([]);
    setDetailAnalyses([]);
    setDetailWells([]);
    setDetailModalOpen(true);
    setDetailLoading(true);
    try {
      const detail = await pvtApi.getFieldDetail(field.id);
      setDetailWells(detail.wells);
      setDetailSamples(detail.samples);
      setDetailAnalyses(detail.analyses);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل السجلات المرتبطة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDetailLoading(false);
    }
  }

  async function openWellDetailModal(well: WellRecord) {
    setDetailTitle(`تفاصيل البئر: ${well.well_name} (${well.well_code})`);
    setDetailMeta([
      { label: 'الحقل التابع', value: well.field_name || '—' },
      { label: 'نوع البئر', value: well.well_type || '—' },
      { label: 'التكوين المكمني', value: well.formation || '—' },
      { label: 'الحالة التشغيلية', value: well.status || '—' },
      { label: 'معلومات إضافية', value: well.additional_info || '—' },
    ]);
    setDetailWells([]);
    setDetailSamples([]);
    setDetailAnalyses([]);
    setDetailModalOpen(true);
    setDetailLoading(true);
    try {
      const detail = await pvtApi.getWellDetail(well.id);
      setDetailSamples(detail.samples);
      setDetailAnalyses(detail.analyses);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل السجلات المرتبطة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDetailLoading(false);
    }
  }

  const fieldColumns: DataTableColumn<FieldRecord>[] = [
    {
      key: 'name',
      header: 'اسم الحقل',
      render: (row) => (
        <div>
          <p className="font-bold text-slate-900 dark:text-white">{row.name}</p>
          {row.description ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-xs">
              {row.description}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'code',
      header: 'الرمز',
      render: (row) => (
        <span dir="ltr" className="font-mono-tabular text-xs font-semibold text-[#0B1F3A] dark:text-[#C89B3C]">
          {row.code}
        </span>
      ),
    },
    {
      key: 'location',
      header: 'الموقع',
      render: (row) => (
        <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          <MapPin className="h-3.5 w-3.5 text-slate-400" />
          {row.location || '—'}
        </span>
      ),
    },
    {
      key: 'wells_count',
      header: 'الآبار / العينات / التحاليل',
      render: (row) => (
        <span className="text-xs text-slate-700 tabular-nums dark:text-slate-300">
          {row.wells_count ?? 0} بئر · {row.samples_count ?? 0} عينة · {row.analyses_count ?? 0} تحليل
        </span>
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
            onClick={() => void openFieldDetailModal(row)}
            aria-label={`عرض تفاصيل ${row.name}`}
            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canUpdateField ? (
            <button
              type="button"
              onClick={() => openEditField(row)}
              aria-label={`تعديل ${row.name}`}
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDeleteField ? (
            <button
              type="button"
              onClick={() => setDeleteFieldTarget(row)}
              aria-label={`حذف ${row.name}`}
              className="rounded-md border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  const wellColumns: DataTableColumn<WellRecord>[] = [
    {
      key: 'well_name',
      header: 'البئر',
      render: (row) => (
        <div>
          <p className="font-bold text-slate-900 dark:text-white">{row.well_name}</p>
          <p dir="ltr" className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
            {row.well_code}
          </p>
        </div>
      ),
    },
    {
      key: 'field_name',
      header: 'الحقل',
      render: (row) => (
        <span className="text-xs font-semibold text-[#0B1F3A] dark:text-[#C89B3C]">
          {row.field_name}
        </span>
      ),
    },
    {
      key: 'well_type',
      header: 'النوع والتكوين',
      render: (row) => (
        <div className="text-xs">
          <p className="text-slate-800 dark:text-slate-200">{row.well_type || '—'}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{row.formation || '—'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'الحالة',
      render: (row) => (
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {row.status || '—'}
        </span>
      ),
    },
    {
      key: 'samples_count',
      header: 'العينات والتحاليل',
      render: (row) => (
        <span className="text-xs text-slate-700 tabular-nums dark:text-slate-300">
          {row.samples_count ?? 0} عينة · {row.analyses_count ?? 0} تحليل
        </span>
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
            onClick={() => void openWellDetailModal(row)}
            aria-label={`عرض تفاصيل ${row.well_name}`}
            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canUpdateWell ? (
            <button
              type="button"
              onClick={() => openEditWell(row)}
              aria-label={`تعديل ${row.well_name}`}
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDeleteWell ? (
            <button
              type="button"
              onClick={() => setDeleteWellTarget(row)}
              aria-label={`حذف ${row.well_name}`}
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
      {/* Segmented Tabs */}
      <div
        role="tablist"
        aria-label="إدارة الحقول والآبار"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'fields'}
          onClick={() => setActiveTab('fields')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'fields'
              ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Building2 className="h-4 w-4" />
          <span>الحقول النفطية والغازية ({fieldsTotal})</span>
        </button>

        {canViewWells ? (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'wells'}
            onClick={() => setActiveTab('wells')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'wells'
                ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>الآبار ({wellsTotal})</span>
          </button>
        ) : null}
      </div>

      {activeTab === 'fields' ? (
        <DataTable
          columns={fieldColumns}
          data={fields}
          rowKey={(r) => r.id}
          loading={fieldsLoading}
          error={fieldsError}
          onRetry={() => void loadFields()}
          searchValue={fieldsSearch}
          onSearchChange={(val) => {
            setFieldsSearch(val);
            setFieldsPage(1);
          }}
          searchPlaceholder="بحث باسم الحقل أو الرمز أو الموقع..."
          page={fieldsPage}
          pageSize={fieldsPageSize}
          total={fieldsTotal}
          onPageChange={setFieldsPage}
          onPageSizeChange={(s) => {
            setFieldsPageSize(s);
            setFieldsPage(1);
          }}
          emptyMessage="لا توجد حقول مسجلة بعد. ابدأ بإضافة الحقول النفطية والغازية المعتمدة."
          actions={
            canCreateField ? (
              <button
                type="button"
                onClick={openCreateField}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة حقل</span>
              </button>
            ) : null
          }
        />
      ) : (
        <DataTable
          columns={wellColumns}
          data={wells}
          rowKey={(r) => r.id}
          loading={wellsLoading}
          error={wellsError}
          onRetry={() => void loadWells()}
          searchValue={wellsSearch}
          onSearchChange={(val) => {
            setWellsSearch(val);
            setWellsPage(1);
          }}
          searchPlaceholder="بحث برمز أو اسم البئر أو التكوين..."
          page={wellsPage}
          pageSize={wellsPageSize}
          total={wellsTotal}
          onPageChange={setWellsPage}
          onPageSizeChange={(s) => {
            setWellsPageSize(s);
            setWellsPage(1);
          }}
          emptyMessage="لا توجد آبار مسجلة بعد."
          filters={
            <select
              value={wellsFieldFilter}
              onChange={(e) => {
                setWellsFieldFilter(e.target.value);
                setWellsPage(1);
              }}
              aria-label="تصفية حسب الحقل"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">جميع الحقول</option>
              {allFields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.code})
                </option>
              ))}
            </select>
          }
          actions={
            canCreateWell ? (
              <button
                type="button"
                onClick={openCreateWell}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة بئر</span>
              </button>
            ) : null
          }
        />
      )}

      {/* Create/Edit Field Modal */}
      <Modal
        open={fieldModalOpen}
        onClose={() => setFieldModalOpen(false)}
        title={editingField ? `تعديل بيانات الحقل: ${editingField.name}` : 'تسجيل حقل نفطي / غازي جديد'}
      >
        <form onSubmit={handleSaveField} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="field-name" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اسم الحقل
              </label>
              <input
                id="field-name"
                type="text"
                required
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                placeholder="مثال: حقل الرميلة الشمالي"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="field-code" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                رمز الحقل (إنجليزي)
              </label>
              <input
                id="field-code"
                type="text"
                dir="ltr"
                required
                value={fCode}
                onChange={(e) => setFCode(e.target.value.toUpperCase())}
                placeholder="RML-N"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="field-location" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              الموقع / المحافظة
            </label>
            <input
              id="field-location"
              type="text"
              value={fLocation}
              onChange={(e) => setFLocation(e.target.value)}
              placeholder="مثال: البصرة - الرميلة"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <label htmlFor="field-desc" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              الوصف الهندسي
            </label>
            <input
              id="field-desc"
              type="text"
              value={fDescription}
              onChange={(e) => setFDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <label htmlFor="field-notes" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              ملاحظات إضافية
            </label>
            <textarea
              id="field-notes"
              rows={2}
              value={fNotes}
              onChange={(e) => setFNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFieldModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingField}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {savingField ? 'جاري الحفظ...' : 'حفظ الحقل'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create/Edit Well Modal */}
      <Modal
        open={wellModalOpen}
        onClose={() => setWellModalOpen(false)}
        title={editingWell ? `تعديل بيانات البئر: ${editingWell.well_name}` : 'تسجيل بئر جديد'}
      >
        <form onSubmit={handleSaveWell} className="space-y-4">
          <div>
            <label htmlFor="well-field" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              الحقل التابع
            </label>
            <select
              id="well-field"
              required
              value={wFieldId}
              onChange={(e) => setWFieldId(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            >
              <option value={0}>-- اختر الحقل --</option>
              {allFields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="well-name" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اسم / رقم البئر
              </label>
              <input
                id="well-name"
                type="text"
                required
                value={wName}
                onChange={(e) => setWName(e.target.value)}
                placeholder="مثال: بئر R-412"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="well-code" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الرمز القياسي للبئر
              </label>
              <input
                id="well-code"
                type="text"
                dir="ltr"
                required
                value={wCode}
                onChange={(e) => setWCode(e.target.value.toUpperCase())}
                placeholder="RML-412"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="well-type" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نوع البئر
              </label>
              <input
                id="well-type"
                type="text"
                value={wType}
                onChange={(e) => setWType(e.target.value)}
                placeholder="نفطي منتج / غازي"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="well-formation" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                التكوين / الطبقة
              </label>
              <input
                id="well-formation"
                type="text"
                list="well-formations-list"
                value={wFormation}
                onChange={(e) => setWFormation(e.target.value)}
                placeholder="تكوين المشرف"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
              <datalist id="well-formations-list">
                {formations.map((fm) => (
                  <option key={fm.id} value={fm.label_ar} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="well-status" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الحالة
              </label>
              <input
                id="well-status"
                type="text"
                value={wStatus}
                onChange={(e) => setWStatus(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="well-info" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              معلومات إضافية (العمق، الإكمال، ملاحظات)
            </label>
            <textarea
              id="well-info"
              rows={2}
              value={wAdditionalInfo}
              onChange={(e) => setWAdditionalInfo(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setWellModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingWell}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {savingWell ? 'جاري الحفظ...' : 'حفظ البئر'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Field / Well Detail Modal */}
      <Modal
        open={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        title={detailTitle}
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {detailMeta.map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {m.label}
                </p>
                <p className="mt-1 text-xs font-bold text-slate-900 dark:text-white">
                  {m.value}
                </p>
              </div>
            ))}
          </div>

          {detailLoading ? (
            <div className="py-8 text-center text-xs text-slate-500">
              جاري تحميل السجلات المرتبطة...
            </div>
          ) : (
            <>
              {detailWells.length > 0 ? (
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                    <Layers className="h-4 w-4" />
                    الآبار المسجلة في الحقل ({detailWells.length})
                  </h4>
                  <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                    {detailWells.map((w) => (
                      <div key={w.id} className="flex items-center justify-between px-3 py-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {w.well_name} ({w.well_code})
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {w.formation || '—'} · {w.samples_count ?? 0} عينة
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                  <TestTubes className="h-4 w-4" />
                  العينات المرتبطة ({detailSamples.length})
                </h4>
                {detailSamples.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                    لا توجد عينات مرتبطة مسجلة.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                    {detailSamples.map((s) => (
                      <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div>
                          <span dir="ltr" className="font-mono-tabular font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                            {s.sample_number}
                          </span>
                          <span className="mx-2 text-slate-400">·</span>
                          <span className="text-slate-800 dark:text-slate-200">{s.sample_type_label}</span>
                        </div>
                        <span className="text-slate-500 tabular-nums dark:text-slate-400">
                          {s.well_name} · {s.sampling_date || formatIraqiDate(s.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                  <FlaskConical className="h-4 w-4" />
                  تحاليل PVT المرتبطة ({detailAnalyses.length})
                </h4>
                {detailAnalyses.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                    لا توجد تحاليل PVT مرتبطة مسجلة.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                    {detailAnalyses.map((a) => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div>
                          <span dir="ltr" className="font-mono-tabular font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                            {a.analysis_number}
                          </span>
                          <span className="mx-2 text-slate-400">·</span>
                          <span className="text-slate-800 dark:text-slate-200">
                            {PVT_TYPE_LABELS[a.analysis_type]}
                          </span>
                        </div>
                        <span className="text-slate-500 tabular-nums dark:text-slate-400">
                          العينة {a.sample_number} · {a.test_date}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteFieldTarget)}
        onClose={() => setDeleteFieldTarget(null)}
        onConfirm={() => void handleConfirmDeleteField()}
        title="نقل الحقل إلى سلة المحذوفات"
        message={`هل تريد نقل الحقل (${deleteFieldTarget?.name}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="warning"
        loading={deleting}
      />

      <ConfirmDialog
        open={Boolean(deleteWellTarget)}
        onClose={() => setDeleteWellTarget(null)}
        onConfirm={() => void handleConfirmDeleteWell()}
        title="نقل البئر إلى سلة المحذوفات"
        message={`هل تريد نقل البئر (${deleteWellTarget?.well_name}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="warning"
        loading={deleting}
      />
    </div>
  );
}
