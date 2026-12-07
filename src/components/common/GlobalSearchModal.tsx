import { ArrowLeft, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  GlobalSearchCategory,
  GlobalSearchResponse,
  GlobalSearchResultItem,
} from '../../types/domain.ts';
import { formatIraqiDate } from '../../utils/formatters.ts';
import type { NavSectionId } from '../layout/AppShell.tsx';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateTarget: (target: {
    section: NavSectionId;
    recordId?: number;
    subTab?: string;
  }) => void;
}

const SEARCH_CATEGORIES: Array<{ id: GlobalSearchCategory; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'employees', label: 'الموظفون' },
  { id: 'samples', label: 'العينات' },
  { id: 'fields', label: 'الحقول' },
  { id: 'wells', label: 'الآبار' },
  { id: 'pvt_analyses', label: 'تحاليل PVT' },
  { id: 'correspondence', label: 'المراسلات' },
  { id: 'reports_archive', label: 'أرشيف التقارير' },
  { id: 'equipment', label: 'الأجهزة' },
  { id: 'inventory', label: 'المخزون' },
  { id: 'tasks', label: 'المهام' },
  { id: 'daily_operations', label: 'العمليات اليومية' },
  { id: 'employee_documents', label: 'الوثائق الرقمية' },
];

function mapSearchTargetSection(raw: string): NavSectionId {
  if (raw === 'pvt_analyses') return 'pvt';
  if (raw === 'recycle_bin') return 'recycle';
  return raw as NavSectionId;
}

export function GlobalSearchModal({
  open,
  onClose,
  onNavigateTarget,
}: GlobalSearchModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GlobalSearchCategory>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<GlobalSearchResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResponse(null);
      setError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      void pvtApi
        .globalSearch(trimmed, category, 8)
        .then((res) => {
          if (!cancelled) setResponse(res);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(
              err instanceof ApiClientError
                ? err.message
                : 'تعذر تنفيذ البحث الشامل.'
            );
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, category]);

  if (!open) return null;

  function handleSelectResult(item: GlobalSearchResultItem) {
    onNavigateTarget({
      section: mapSearchTargetSection(item.targetSection),
      recordId: item.recordId,
      subTab: item.targetSubTab,
    });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/65 p-4 pt-12 sm:pt-16"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-search-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[82vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Search Bar Header */}
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 pb-3">
            <h2
              id="global-search-title"
              className="text-sm font-bold text-[#0B1F3A] dark:text-white"
            >
              البحث الشامل في النظام (وفق صلاحياتك المعتمدة)
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق نافذة البحث الشامل"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالرقم المرجعي، الاسم، اسم العينة، البئر، الكلمات المفتاحية أو التاريخ..."
              className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2.5 pr-10 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-[#C89B3C]"
            />
          </div>

          {/* Category Filter Strip */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {SEARCH_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white dark:border-[#C89B3C] dark:bg-[#C89B3C] dark:text-[#08111E]'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {!query.trim() ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              أدخل كلمة البحث للبحث عبر السجلات المصرح لك بالوصول إليها (اختصار <span dir="ltr" className="font-mono-tabular font-bold">Ctrl+K</span>).
            </div>
          ) : loading ? (
            <div className="py-10 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
              جاري البحث في قاعدة البيانات المحلية...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-center text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          ) : !response || response.results.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              لم يتم العثور على نتائج مطابقة لعبارة &quot;{query.trim()}&quot; ضمن نطاق صلاحياتك.
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                تم العثور على {response.totalCount} نتيجة مطابقة
              </p>
              <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {response.results.map((item) => (
                  <li key={`${item.category}-${item.recordId}-${item.title}`}>
                    <button
                      type="button"
                      onClick={() => handleSelectResult(item)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-right transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                            {item.categoryLabel}
                          </span>
                          {item.date ? (
                            <span className="text-slate-400 tabular-nums">
                              · {formatIraqiDate(item.date)}
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {item.title}
                        </p>
                        {item.subtitle ? (
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {item.subtitle}
                          </p>
                        ) : null}
                      </div>
                      <ArrowLeft className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
