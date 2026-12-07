import {
  AlertOctagon,
  ArrowRightLeft,
  Cog,
  Download,
  Eye,
  Paperclip,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  EquipmentAttachmentCategory,
  EquipmentAttachmentRecord,
  EquipmentFaultRecord,
  EquipmentMaintenanceRecord,
  EquipmentOperationalStatus,
  EquipmentRecord,
  EquipmentSparePartRecord,
  EquipmentTransferRecord,
  FaultResolutionStatus,
  FaultSeverity,
  MaintenanceRecordType,
} from '../../types/domain.ts';
import {
  EQUIP_ATTACH_CATEGORY_LABELS,
  EQUIP_STATUS_LABELS,
  FAULT_SEVERITY_LABELS,
  FAULT_STATUS_LABELS,
  formatBytesSize,
  formatIraqiDate,
  MAINT_TYPE_LABELS,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface EquipmentDetailModalProps {
  open: boolean;
  onClose: () => void;
  equipmentId: number | null;
  session: AuthenticatedSession;
  onUpdated: () => Promise<void>;
}

type EquipTab =
  | 'maintenance'
  | 'transfers'
  | 'faults'
  | 'spare_parts'
  | 'attachments';

function base64ToBlobUrl(base64Data: string, mimeType: string): string {
  const byteString = atob(base64Data);
  const bytes = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    bytes[i] = byteString.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export function EquipmentDetailModal({
  open,
  onClose,
  equipmentId,
  session,
  onUpdated,
}: EquipmentDetailModalProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<EquipTab>('maintenance');
  const [loading, setLoading] = useState(false);
  const [equipment, setEquipment] = useState<EquipmentRecord | null>(null);
  const [maintenance, setMaintenance] = useState<EquipmentMaintenanceRecord[]>(
    []
  );
  const [transfers, setTransfers] = useState<EquipmentTransferRecord[]>([]);
  const [faults, setFaults] = useState<EquipmentFaultRecord[]>([]);
  const [spareParts, setSpareParts] = useState<EquipmentSparePartRecord[]>([]);
  const [attachments, setAttachments] = useState<EquipmentAttachmentRecord[]>(
    []
  );

  // Maintenance form
  const [mType, setMType] = useState<MaintenanceRecordType>(
    'periodic_maintenance'
  );
  const [mExecDate, setMExecDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [mNextDue, setMNextDue] = useState('');
  const [mParty, setMParty] = useState('');
  const [mResp, setMResp] = useState(session.user.full_name);
  const [mDesc, setMDesc] = useState('');
  const [mResults, setMResults] = useState('');
  const [mPostStatus, setMPostStatus] =
    useState<EquipmentOperationalStatus>('operational');
  const [mCost, setMCost] = useState('');
  const [mCurrency, setMCurrency] = useState('IQD');
  const [savingMaint, setSavingMaint] = useState(false);

  // Transfer form
  const [tToLoc, setTToLoc] = useState('');
  const [tDate, setTDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [tResp, setTResp] = useState(session.user.full_name);
  const [tNotes, setTNotes] = useState('');
  const [savingTransfer, setSavingTransfer] = useState(false);

  // Fault form
  const [fDate, setFDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [fSeverity, setFSeverity] = useState<FaultSeverity>('medium');
  const [fTitle, setFTitle] = useState('');
  const [fDesc, setFDesc] = useState('');
  const [savingFault, setSavingFault] = useState(false);

  // Spare Part form
  const [spName, setSpName] = useState('');
  const [spNo, setSpNo] = useState('');
  const [spQty, setSpQty] = useState('1');
  const [spUnit, setSpUnit] = useState('قطعة');
  const [spSupplier, setSpSupplier] = useState('');
  const [spDate, setSpDate] = useState('');
  const [savingPart, setSavingPart] = useState(false);

  // Attachment upload + preview
  const [attachCat, setAttachCat] =
    useState<EquipmentAttachmentCategory>('certificate');
  const [uploadingAttach, setUploadingAttach] = useState(false);
  const [previewFile, setPreviewFile] = useState<{
    record: EquipmentAttachmentRecord;
    objectUrl: string;
  } | null>(null);

  const canMaint = session.permissions.includes('equipment.maintenance');
  const canUpdate = session.permissions.includes('equipment.update');

  const loadDetail = useCallback(async () => {
    if (!equipmentId) return;
    setLoading(true);
    try {
      const res = await pvtApi.getEquipmentDetail(equipmentId);
      setEquipment(res.equipment);
      setMaintenance(res.maintenance);
      setTransfers(res.transfers);
      setFaults(res.faults);
      setSpareParts(res.spareParts);
      setAttachments(res.attachments);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل السجل الفني للجهاز',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [equipmentId, showToast]);

  useEffect(() => {
    if (open && equipmentId) {
      setTab('maintenance');
      void loadDetail();
    }
  }, [open, equipmentId, loadDetail]);

  useEffect(() => {
    return () => {
      if (previewFile?.objectUrl) URL.revokeObjectURL(previewFile.objectUrl);
    };
  }, [previewFile]);

  async function handleAddMaintenance(e: FormEvent) {
    e.preventDefault();
    if (!equipment) return;
    setSavingMaint(true);
    try {
      await pvtApi.addEquipmentMaintenance(equipment.id, {
        record_type: mType,
        execution_date: mExecDate,
        next_due_date: mNextDue || null,
        executing_party: mParty,
        responsible_person: mResp,
        work_description: mDesc,
        inspection_results: mResults,
        post_service_status: mPostStatus,
        cost: mCost.trim() ? Number(mCost) : null,
        cost_currency: mCurrency,
      });
      setMDesc('');
      setMResults('');
      setMCost('');
      showToast('success', 'تم توثيق عملية الصيانة/المعايرة وتحديث مواعيد الجهاز');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ سجل الصيانة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingMaint(false);
    }
  }

  async function handleAddTransfer(e: FormEvent) {
    e.preventDefault();
    if (!equipment) return;
    setSavingTransfer(true);
    try {
      await pvtApi.addEquipmentTransfer(equipment.id, {
        to_location: tToLoc,
        transfer_date: tDate,
        responsible_person: tResp,
        notes: tNotes,
      });
      setTToLoc('');
      setTNotes('');
      showToast('success', 'تم توثيق نقل الجهاز وتحديث موقعه الحالي');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تسجيل مناقلة الجهاز',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingTransfer(false);
    }
  }

  async function handleAddFault(e: FormEvent) {
    e.preventDefault();
    if (!equipment) return;
    setSavingFault(true);
    try {
      await pvtApi.createEquipmentFault(equipment.id, {
        fault_date: fDate,
        severity: fSeverity,
        title: fTitle,
        description: fDesc,
      });
      setFTitle('');
      setFDesc('');
      showToast('success', 'تم تسجيل العطل في سجل الأعطال');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تسجيل العطل',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingFault(false);
    }
  }

  async function handleUpdateFaultStatus(
    faultId: number,
    status: FaultResolutionStatus
  ) {
    try {
      await pvtApi.updateEquipmentFaultStatus(faultId, {
        resolution_status: status,
        action_taken:
          status === 'resolved' ? 'تم الإصلاح والفحص الفني' : 'قيد المتابعة',
      });
      showToast('success', 'تم تحديث حالة العطل');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحديث حالة العطل',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleAddSparePart(e: FormEvent) {
    e.preventDefault();
    if (!equipment) return;
    setSavingPart(true);
    try {
      await pvtApi.addEquipmentSparePart(equipment.id, {
        part_name: spName,
        part_number: spNo,
        quantity: Number(spQty) || 1,
        unit: spUnit,
        last_replaced_date: spDate || null,
        supplier: spSupplier,
      });
      setSpName('');
      setSpNo('');
      setSpSupplier('');
      showToast('success', 'تمت إضافة قطعة الغيار');
      await loadDetail();
    } catch (err) {
      showToast(
        'error',
        'تعذر إضافة قطعة الغيار',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingPart(false);
    }
  }

  function handleUploadAttachment(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !equipment) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('error', 'الحد الأقصى لحجم المرفق 10 ميجابايت');
      return;
    }
    setUploadingAttach(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = typeof reader.result === 'string' ? reader.result : '';
        await pvtApi.uploadEquipmentAttachment({
          equipment_id: equipment.id,
          attachment_category: attachCat,
          filename: file.name,
          mimeType: file.type,
          base64Data,
        });
        showToast('success', 'تم رفع الشهادة/المرفق بنجاح');
        await Promise.all([loadDetail(), onUpdated()]);
      } catch (err) {
        showToast(
          'error',
          'تعذر رفع المرفق',
          err instanceof ApiClientError ? err.message : undefined
        );
      } finally {
        setUploadingAttach(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleOpenAttachment(
    att: EquipmentAttachmentRecord,
    previewOnly: boolean
  ) {
    try {
      const { record, base64Data } = await pvtApi.downloadEquipmentAttachment(
        att.id
      );
      const url = base64ToBlobUrl(base64Data, record.mime_type);
      if (previewOnly) {
        if (previewFile?.objectUrl) URL.revokeObjectURL(previewFile.objectUrl);
        setPreviewFile({ record, objectUrl: url });
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = record.original_filename;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر فتح المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleDeleteAttachment(attachmentId: number) {
    try {
      await pvtApi.deleteEquipmentAttachment(attachmentId);
      showToast('info', 'تم حذف المرفق');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={equipment ? equipment.name : 'السجل الفني للجهاز'}
        subtitle={
          equipment
            ? `${equipment.asset_id} · ${equipment.location || '—'} · ${EQUIP_STATUS_LABELS[equipment.operational_status]}`
            : undefined
        }
        maxWidthClass="max-w-5xl"
      >
        {loading || !equipment ? (
          <div className="py-12 text-center text-xs text-slate-500">
            جاري تحميل السجل الفني للجهاز...
          </div>
        ) : (
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <span className="text-slate-500">المصنّع والموديل</span>
                <p className="mt-0.5 font-semibold">
                  {equipment.manufacturer || '—'} · {equipment.model || '—'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">المسؤول / الشعبة</span>
                <p className="mt-0.5 font-semibold">
                  {equipment.responsible_name || '—'} (
                  {equipment.responsible_section || '—'})
                </p>
              </div>
              <div>
                <span className="text-slate-500">استحقاق الصيانة القادم</span>
                <p
                  className={`mt-0.5 tabular-nums font-bold ${
                    equipment.maintenance_alert_state === 'overdue'
                      ? 'text-red-600'
                      : equipment.maintenance_alert_state === 'due_soon'
                        ? 'text-amber-600'
                        : ''
                  }`}
                >
                  {formatIraqiDate(equipment.next_maintenance_date)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">استحقاق المعايرة القادم</span>
                <p
                  className={`mt-0.5 tabular-nums font-bold ${
                    equipment.calibration_alert_state === 'overdue'
                      ? 'text-red-600'
                      : equipment.calibration_alert_state === 'due_soon'
                        ? 'text-amber-600'
                        : ''
                  }`}
                >
                  {formatIraqiDate(equipment.next_calibration_date)}
                </p>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              {(
                [
                  ['maintenance', `الصيانة والمعايرة (${maintenance.length})`, Wrench],
                  ['transfers', `المناقلات (${transfers.length})`, ArrowRightLeft],
                  ['faults', `الأعطال (${faults.length})`, AlertOctagon],
                  ['spare_parts', `قطع الغيار (${spareParts.length})`, Cog],
                  ['attachments', `الشهادات والمرفقات (${attachments.length})`, Paperclip],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    tab === id
                      ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Maintenance & Calibration */}
            {tab === 'maintenance' ? (
              <div className="space-y-4 text-xs">
                {canMaint ? (
                  <form
                    onSubmit={(e) => void handleAddMaintenance(e)}
                    className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <h4 className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                      توثيق عملية صيانة أو معايرة فنية
                    </h4>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block font-semibold">النوع *</label>
                        <select
                          value={mType}
                          onChange={(e) =>
                            setMType(e.target.value as MaintenanceRecordType)
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        >
                          {Object.entries(MAINT_TYPE_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold">
                          تاريخ التنفيذ *
                        </label>
                        <input
                          type="date"
                          required
                          value={mExecDate}
                          onChange={(e) => setMExecDate(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold">
                          تاريخ الاستحقاق القادم
                        </label>
                        <input
                          type="date"
                          value={mNextDue}
                          onChange={(e) => setMNextDue(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold">
                          الحالة بعد الخدمة
                        </label>
                        <select
                          value={mPostStatus}
                          onChange={(e) =>
                            setMPostStatus(
                              e.target.value as EquipmentOperationalStatus
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        >
                          {Object.entries(EQUIP_STATUS_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold">
                          الجهة المنفذة
                        </label>
                        <input
                          type="text"
                          value={mParty}
                          onChange={(e) => setMParty(e.target.value)}
                          placeholder="شركة / مختبر المعايرة"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold">
                          المسؤول الفني
                        </label>
                        <input
                          type="text"
                          value={mResp}
                          onChange={(e) => setMResp(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold">
                          الكلفة (اختياري)
                        </label>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            min="0"
                            value={mCost}
                            onChange={(e) => setMCost(e.target.value)}
                            className="w-2/3 rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                          />
                          <select
                            value={mCurrency}
                            onChange={(e) => setMCurrency(e.target.value)}
                            className="w-1/3 rounded-lg border border-slate-300 bg-white px-1 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                          >
                            <option value="IQD">IQD</option>
                            <option value="USD">USD</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold">
                          نتائج الفحص
                        </label>
                        <input
                          type="text"
                          value={mResults}
                          onChange={(e) => setMResults(e.target.value)}
                          placeholder="مطابق ضمن حدود الدقة"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          required
                          value={mDesc}
                          onChange={(e) => setMDesc(e.target.value)}
                          placeholder="وصف العمل المنجز والإجراءات الفنية *"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <button
                          type="submit"
                          disabled={savingMaint}
                          className="w-full rounded-lg bg-[#0B1F3A] py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                        >
                          {savingMaint ? 'جاري الحفظ...' : 'حفظ السجل'}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : null}

                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {maintenance.length === 0 ? (
                    <p className="py-6 text-center text-slate-500">
                      لا توجد سجلات صيانة أو معايرة مسجلة.
                    </p>
                  ) : (
                    maintenance.map((m) => (
                      <div key={m.id} className="p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                            {MAINT_TYPE_LABELS[m.record_type]}
                          </span>
                          <span className="tabular-nums text-slate-500">
                            تنفيذ: {formatIraqiDate(m.execution_date)} · القادم:{' '}
                            {formatIraqiDate(m.next_due_date)}
                          </span>
                        </div>
                        <p className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                          {m.work_description}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          المنفذ: {m.executing_party || '—'} · المسؤول:{' '}
                          {m.responsible_person || '—'} · النتيجة:{' '}
                          {m.inspection_results || '—'}
                          {m.cost !== null
                            ? ` · الكلفة: ${m.cost} ${m.cost_currency}`
                            : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {/* Transfers */}
            {tab === 'transfers' ? (
              <div className="space-y-4 text-xs">
                {canMaint ? (
                  <form
                    onSubmit={(e) => void handleAddTransfer(e)}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4 dark:border-slate-800"
                  >
                    <input
                      type="text"
                      required
                      value={tToLoc}
                      onChange={(e) => setTToLoc(e.target.value)}
                      placeholder="الموقع الجديد *"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="date"
                      required
                      value={tDate}
                      onChange={(e) => setTDate(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={tResp}
                      onChange={(e) => setTResp(e.target.value)}
                      placeholder="المسؤول عن النقل"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={savingTransfer}
                      className="rounded-lg bg-[#0B1F3A] py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                    >
                      تسجيل نقل الموقع
                    </button>
                  </form>
                ) : null}

                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {transfers.length === 0 ? (
                    <p className="py-6 text-center text-slate-500">
                      لا توجد مناقلات مسجلة.
                    </p>
                  ) : (
                    transfers.map((tr) => (
                      <div
                        key={tr.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3"
                      >
                        <div>
                          <p className="font-semibold">
                            من: {tr.from_location || '—'} ← إلى:{' '}
                            {tr.to_location}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            المسؤول: {tr.responsible_person || '—'}
                          </p>
                        </div>
                        <span className="tabular-nums text-slate-500">
                          {formatIraqiDate(tr.transfer_date)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {/* Faults Log */}
            {tab === 'faults' ? (
              <div className="space-y-4 text-xs">
                {canMaint ? (
                  <form
                    onSubmit={(e) => void handleAddFault(e)}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-5 dark:border-slate-800"
                  >
                    <input
                      type="text"
                      required
                      value={fTitle}
                      onChange={(e) => setFTitle(e.target.value)}
                      placeholder="عنوان العطل *"
                      className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <select
                      value={fSeverity}
                      onChange={(e) =>
                        setFSeverity(e.target.value as FaultSeverity)
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    >
                      {Object.entries(FAULT_SEVERITY_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      required
                      value={fDate}
                      onChange={(e) => setFDate(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={savingFault}
                      className="rounded-lg bg-[#0B1F3A] py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                    >
                      تسجيل العطل
                    </button>
                    <input
                      type="text"
                      value={fDesc}
                      onChange={(e) => setFDesc(e.target.value)}
                      placeholder="وصف العطل والأعراض المرصودة..."
                      className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </form>
                ) : null}

                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {faults.length === 0 ? (
                    <p className="py-6 text-center text-slate-500">
                      لا توجد أعطال مسجلة.
                    </p>
                  ) : (
                    faults.map((f) => (
                      <div
                        key={f.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-3"
                      >
                        <div>
                          <p className="font-bold">
                            {f.title} ·{' '}
                            <span className="text-amber-700 dark:text-amber-400">
                              {FAULT_SEVERITY_LABELS[f.severity]}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatIraqiDate(f.fault_date)} · الحالة:{' '}
                            {FAULT_STATUS_LABELS[f.resolution_status]}
                            {f.description ? ` · ${f.description}` : ''}
                          </p>
                        </div>
                        {canMaint && f.resolution_status !== 'resolved' ? (
                          <div className="flex gap-1.5">
                            {f.resolution_status === 'open' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateFaultStatus(
                                    f.id,
                                    'investigating'
                                  )
                                }
                                className="rounded border border-amber-300 px-2.5 py-1 text-[11px] font-semibold text-amber-700"
                              >
                                قيد الفحص
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateFaultStatus(f.id, 'resolved')
                              }
                              className="rounded border border-emerald-300 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                            >
                              تم الإصلاح
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {/* Spare Parts */}
            {tab === 'spare_parts' ? (
              <div className="space-y-4 text-xs">
                {canMaint ? (
                  <form
                    onSubmit={(e) => void handleAddSparePart(e)}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-6 dark:border-slate-800"
                  >
                    <input
                      type="text"
                      required
                      value={spName}
                      onChange={(e) => setSpName(e.target.value)}
                      placeholder="اسم قطعة الغيار *"
                      className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={spNo}
                      onChange={(e) => setSpNo(e.target.value)}
                      placeholder="رقم القطعة"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="number"
                      min="1"
                      value={spQty}
                      onChange={(e) => setSpQty(e.target.value)}
                      placeholder="الكمية"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={spUnit}
                      onChange={(e) => setSpUnit(e.target.value)}
                      placeholder="الوحدة"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={savingPart}
                      className="rounded-lg bg-[#0B1F3A] py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                    >
                      إضافة قطعة
                    </button>
                    <input
                      type="text"
                      value={spSupplier}
                      onChange={(e) => setSpSupplier(e.target.value)}
                      placeholder="المورد / الشركة المجهزة"
                      className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="date"
                      value={spDate}
                      onChange={(e) => setSpDate(e.target.value)}
                      className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </form>
                ) : null}

                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {spareParts.length === 0 ? (
                    <p className="py-6 text-center text-slate-500">
                      لا توجد قطع غيار مسجلة لهذا الجهاز.
                    </p>
                  ) : (
                    spareParts.map((sp) => (
                      <div
                        key={sp.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3"
                      >
                        <div>
                          <p className="font-bold">
                            {sp.part_name}{' '}
                            {sp.part_number ? `(${sp.part_number})` : ''}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            المورد: {sp.supplier || '—'} · آخر استبدال:{' '}
                            {formatIraqiDate(sp.last_replaced_date)}
                          </p>
                        </div>
                        <span className="font-bold tabular-nums">
                          {sp.quantity} {sp.unit}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {/* Attachments & Certificates */}
            {tab === 'attachments' ? (
              <div className="space-y-4 text-xs">
                {canUpdate ? (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <select
                      value={attachCat}
                      onChange={(e) =>
                        setAttachCat(
                          e.target.value as EquipmentAttachmentCategory
                        )
                      }
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    >
                      {Object.entries(EQUIP_ATTACH_CATEGORY_LABELS).map(
                        ([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        )
                      )}
                    </select>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]">
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {uploadingAttach
                          ? 'جاري الرفع...'
                          : 'رفع شهادة / مرفق (PDF أو صورة)'}
                      </span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp"
                        onChange={handleUploadAttachment}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : null}

                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {attachments.length === 0 ? (
                    <p className="py-6 text-center text-slate-500">
                      لا توجد شهادات أو مرفقات مرفوعة.
                    </p>
                  ) : (
                    attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3"
                      >
                        <div>
                          <p className="font-bold">{att.original_filename}</p>
                          <p className="text-[11px] text-slate-500">
                            {
                              EQUIP_ATTACH_CATEGORY_LABELS[
                                att.attachment_category
                              ]
                            }{' '}
                            · {formatBytesSize(att.size_bytes)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenAttachment(att, true)
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            معاينة
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenAttachment(att, false)
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold"
                          >
                            <Download className="h-3.5 w-3.5" />
                            تنزيل
                          </button>
                          {canUpdate ? (
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteAttachment(att.id)
                              }
                              aria-label={`حذف ${att.original_filename}`}
                              className="rounded border border-red-200 p-1 text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Modal>

      {/* Inline Attachment Preview */}
      <Modal
        open={Boolean(previewFile)}
        onClose={() => {
          if (previewFile?.objectUrl) URL.revokeObjectURL(previewFile.objectUrl);
          setPreviewFile(null);
        }}
        title={previewFile?.record.original_filename || 'معاينة المرفق'}
        maxWidthClass="max-w-4xl"
      >
        {previewFile ? (
          previewFile.record.mime_type === 'application/pdf' ? (
            <iframe
              src={previewFile.objectUrl}
              title={previewFile.record.original_filename}
              className="h-[65vh] w-full rounded-lg border border-slate-200"
            />
          ) : (
            <div className="flex justify-center">
              <img
                src={previewFile.objectUrl}
                alt={previewFile.record.original_filename}
                className="max-h-[65vh] rounded-lg object-contain"
              />
            </div>
          )
        ) : null}
      </Modal>
    </>
  );
}
