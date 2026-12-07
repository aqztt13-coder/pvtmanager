import { Printer } from 'lucide-react';
import type { BootStatus, EquipmentRecord } from '../../types/domain.ts';
import {
  DEFAULT_DIVISION_CREST,
  EQUIP_STATUS_LABELS,
  formatIraqiDate,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';

interface EquipmentIdCardModalProps {
  open: boolean;
  onClose: () => void;
  equipment: EquipmentRecord | null;
  bootStatus: BootStatus;
}

export function EquipmentIdCardModal({
  open,
  onClose,
  equipment,
  bootStatus,
}: EquipmentIdCardModalProps) {
  if (!equipment) return null;
  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="بطاقة تعريف الجهاز المختبري"
      subtitle={`رقم الأصل: ${equipment.asset_id}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="print-surface rounded-xl border-2 border-[#0B1F3A] bg-white p-6 text-slate-900">
          {/* Header */}
          <div className="flex items-center justify-between border-b-2 border-[#C89B3C] pb-4">
            <div className="flex items-center gap-3">
              <img
                src={logoSrc}
                alt="شعار الشعبة"
                className="h-14 w-14 rounded-lg border border-[#C89B3C]/60 object-cover bg-[#0B1F3A]"
              />
              <div>
                <p className="text-xs font-bold text-[#0B1F3A]">
                  {bootStatus.organizationName}
                </p>
                <p className="text-[11px] font-semibold text-slate-600">
                  {bootStatus.divisionName}
                </p>
                <p className="mt-0.5 text-sm font-extrabold text-[#0B1F3A]">
                  بطاقة التعريف الفنية للأجهزة والمعدات
                </p>
              </div>
            </div>
            <div className="rounded-lg bg-[#0B1F3A] px-3 py-2 text-center text-white">
              <span className="block text-[10px] text-[#C89B3C]">رقم الأصل</span>
              <span dir="ltr" className="font-mono-tabular text-sm font-bold">
                {equipment.asset_id}
              </span>
            </div>
          </div>

          {/* Core Specs */}
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <span className="text-slate-500">اسم الجهاز</span>
              <p className="mt-0.5 text-sm font-bold text-slate-900">
                {equipment.name}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <span className="text-slate-500">الحالة التشغيلية</span>
              <p className="mt-0.5 font-bold text-[#0B1F3A]">
                {EQUIP_STATUS_LABELS[equipment.operational_status]}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <span className="text-slate-500">الشركة المصنعة / الموديل</span>
              <p className="mt-0.5 font-semibold">
                {equipment.manufacturer || '—'} / {equipment.model || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <span className="text-slate-500">الرقم التسلسلي (Serial)</span>
              <p dir="ltr" className="mt-0.5 font-mono-tabular font-semibold text-right">
                {equipment.serial_number || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <span className="text-slate-500">الموقع المختبري</span>
              <p className="mt-0.5 font-semibold">{equipment.location || '—'}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <span className="text-slate-500">المسؤول / الشعبة</span>
              <p className="mt-0.5 font-semibold">
                {equipment.responsible_name || '—'} (
                {equipment.responsible_section || '—'})
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <span className="text-slate-500">تاريخ الشراء / التشغيل</span>
              <p className="mt-0.5 tabular-nums font-medium">
                {formatIraqiDate(equipment.purchase_date)} ·{' '}
                {formatIraqiDate(equipment.commissioning_date)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <span className="text-slate-500">استحقاق الصيانة / المعايرة</span>
              <p className="mt-0.5 tabular-nums font-semibold">
                صيانة: {formatIraqiDate(equipment.next_maintenance_date)} · معايرة:{' '}
                {formatIraqiDate(equipment.next_calibration_date)}
              </p>
            </div>
          </div>

          {equipment.notes ? (
            <div className="mt-3 rounded-lg border border-slate-200 p-2.5 text-xs">
              <span className="text-slate-500">ملاحظات فنية: </span>
              <span>{equipment.notes}</span>
            </div>
          ) : null}

          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-2 text-[10px] text-slate-500">
            <span>{bootStatus.reportHeaderSubtitle}</span>
            <span className="tabular-nums">
              تاريخ الطباعة: {formatIraqiDate(new Date().toISOString())}
            </span>
          </div>
        </div>

        <div className="no-print flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
          >
            إغلاق
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
          >
            <Printer className="h-4 w-4" />
            طباعة بطاقة الجهاز
          </button>
        </div>
      </div>
    </Modal>
  );
}
