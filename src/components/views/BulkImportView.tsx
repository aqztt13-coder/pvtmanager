import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  BulkImportEntityType,
  BulkImportExecuteResult,
  BulkImportValidationResult,
} from '../../types/domain.ts';
import { BULK_IMPORT_ENTITY_LABELS } from '../../utils/formatters.ts';
import { useToast } from '../ui/ToastProvider.tsx';

function base64ToBlobDownload(base64Data: string, filename: string) {
  const byteString = atob(base64Data);
  const bytes = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    bytes[i] = byteString.charCodeAt(i);
  }
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function BulkImportView() {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [entityType, setEntityType] =
    useState<BulkImportEntityType>('employees');
  const [downloadingTpl, setDownloadingTpl] = useState(false);
  const [validating, setValidating] = useState(false);
  const [committing, setCommitting] = useState(false);

  const [selectedFilename, setSelectedFilename] = useState('');
  const [fileBase64, setFileBase64] = useState('');
  const [validationResult, setValidationResult] =
    useState<BulkImportValidationResult | null>(null);
  const [executeResult, setExecuteResult] =
    useState<BulkImportExecuteResult | null>(null);

  function resetState(nextEntity: BulkImportEntityType) {
    setEntityType(nextEntity);
    setSelectedFilename('');
    setFileBase64('');
    setValidationResult(null);
    setExecuteResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleDownloadTemplate() {
    setDownloadingTpl(true);
    try {
      const res = await pvtApi.downloadBulkImportTemplate(entityType);
      base64ToBlobDownload(res.base64Data, res.filename);
      showToast('success', 'تم تنزيل قالب Excel بنجاح');
    } catch (err) {
      showToast(
        'error',
        'تعذر تنزيل القالب',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDownloadingTpl(false);
    }
  }

  function handleSelectExcelFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('error', 'الحد الأقصى لحجم ملف Excel هو 10 ميجابايت');
      return;
    }

    setSelectedFilename(file.name);
    setExecuteResult(null);
    setValidationResult(null);
    setValidating(true);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const resultStr = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = resultStr.indexOf(',');
        const rawBase64 =
          commaIdx >= 0 ? resultStr.slice(commaIdx + 1) : resultStr;
        setFileBase64(rawBase64);

        const valRes = await pvtApi.validateBulkImport(entityType, rawBase64);
        setValidationResult(valRes);
        if (valRes.canCommit) {
          showToast('success', `تم التحقق من ${valRes.validRowsCount} صف بنجاح`);
        } else {
          showToast(
            'warning',
            `تم اكتشاف ${valRes.errors.length} ملاحظات/أخطاء تتطلب التصحيح قبل الحفظ`
          );
        }
      } catch (err) {
        showToast(
          'error',
          'فشل تحليل ملف Excel',
          err instanceof ApiClientError ? err.message : undefined
        );
      } finally {
        setValidating(false);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleCommitImport() {
    if (!fileBase64 || !validationResult?.canCommit) return;
    setCommitting(true);
    try {
      const res = await pvtApi.executeBulkImport(entityType, fileBase64);
      setExecuteResult(res);
      showToast('success', res.message);
    } catch (err) {
      showToast(
        'error',
        'تعذر تنفيذ الاستيراد الجماعي',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="space-y-6 text-xs">
      {/* Step 1: Choose Entity Type */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-bold text-[#0B1F3A] dark:text-white">
          1. اختر نوع البيانات المراد استيرادها من ملف Excel (.xlsx)
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(
            Object.entries(BULK_IMPORT_ENTITY_LABELS) as [
              BulkImportEntityType,
              string,
            ][]
          ).map(([type, label]) => (
            <button
              key={type}
              type="button"
              onClick={() => resetState(type)}
              className={`flex items-center gap-3 rounded-xl border p-4 text-right transition-colors ${
                entityType === type
                  ? 'border-[#0B1F3A] bg-[#0B1F3A]/5 text-[#0B1F3A] dark:border-[#C89B3C] dark:bg-[#C89B3C]/10 dark:text-[#C89B3C]'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300'
              }`}
            >
              <FileSpreadsheet className="h-5 w-5 shrink-0" />
              <span className="font-bold">{label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Step 2: Download Template & Upload File */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-bold text-[#0B1F3A] dark:text-white">
          2. تنزيل القالب المعتمد ورفع الملف للتحقق المسبق
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={downloadingTpl}
            onClick={() => void handleDownloadTemplate()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#0B1F3A] bg-white px-4 py-2.5 font-semibold text-[#0B1F3A] hover:bg-slate-50 dark:border-[#C89B3C] dark:bg-slate-950 dark:text-[#C89B3C]"
          >
            <Download className="h-4 w-4" />
            <span>
              {downloadingTpl
                ? 'جاري تجهيز القالب...'
                : `تنزيل قالب (${BULK_IMPORT_ENTITY_LABELS[entityType]})`}
            </span>
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2.5 font-semibold text-white hover:bg-[#13325c] dark:bg-[#C89B3C] dark:text-[#08111E]">
            <Upload className="h-4 w-4" />
            <span>
              {validating ? 'جاري فحص الصفوف...' : 'اختيار ملف Excel (.xlsx)'}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx"
              aria-label="اختيار ملف Excel للاستيراد"
              onChange={handleSelectExcelFile}
              className="hidden"
            />
          </label>

          {selectedFilename ? (
            <span className="text-slate-600 dark:text-slate-400">
              الملف المحدد: <strong>{selectedFilename}</strong>
            </span>
          ) : null}
        </div>
      </section>

      {/* Step 3: Validation Report & Preview */}
      {validationResult ? (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-lg bg-slate-100 px-3 py-1.5 font-bold tabular-nums dark:bg-slate-800">
                إجمالي الصفوف: {validationResult.totalRows}
              </span>
              <span className="rounded-lg bg-emerald-100 px-3 py-1.5 font-bold text-emerald-800 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300">
                صفوف صالحة: {validationResult.validRowsCount}
              </span>
              <span
                className={`rounded-lg px-3 py-1.5 font-bold tabular-nums ${
                  validationResult.errors.length > 0
                    ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                الأخطاء: {validationResult.errors.length}
              </span>
            </div>

            <button
              type="button"
              disabled={
                !validationResult.canCommit || committing || Boolean(executeResult)
              }
              onClick={() => void handleCommitImport()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {committing
                  ? 'جاري الحفظ...'
                  : 'اعتماد وتنفيذ الاستيراد في قاعدة البيانات'}
              </span>
            </button>
          </div>

          {executeResult ? (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 font-bold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300">
              {executeResult.message}
            </div>
          ) : null}

          {validationResult.errors.length > 0 ? (
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 font-bold text-red-600 dark:text-red-400">
                <AlertCircle className="h-4 w-4" />
                تقرير الأخطاء التفصيلي (يجب إصلاحها قبل الحفظ):
              </h3>
              <div className="max-h-72 overflow-y-auto rounded-xl border border-red-200 dark:border-red-900/50">
                <table className="w-full border-collapse text-right">
                  <thead>
                    <tr className="border-b border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/40">
                      <th className="p-2.5">رقم الصف</th>
                      <th className="p-2.5">الحقل</th>
                      <th className="p-2.5">الخطأ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100 dark:divide-red-950/40">
                    {validationResult.errors.map((err, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-bold tabular-nums">
                          {err.rowNumber || 'الملف'}
                        </td>
                        <td className="p-2.5 font-semibold">{err.field}</td>
                        <td className="p-2.5 text-red-700 dark:text-red-300">
                          {err.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {validationResult.previewRows.length > 0 ? (
            <div className="space-y-2">
              <h3 className="font-bold text-slate-700 dark:text-slate-300">
                معاينة أول {validationResult.previewRows.length} صفوف صالحة:
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full border-collapse text-right">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                      {Object.keys(validationResult.previewRows[0]).map((k) => (
                        <th key={k} className="p-2 font-mono-tabular text-[11px]">
                          {k}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {validationResult.previewRows.map((row, idx) => (
                      <tr key={idx}>
                        {Object.values(row).map((val, cIdx) => (
                          <td key={cIdx} className="p-2">
                            {String(val ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
