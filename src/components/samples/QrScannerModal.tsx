import jsQR from 'jsqr';
import { Camera, CameraOff, ScanLine, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type { SampleRecord, SelfContainedSampleQrPayload } from '../../types/domain.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onSampleMatched: (sample: SampleRecord) => void;
}

export function QrScannerModal({
  open,
  onClose,
  onSampleMatched,
}: QrScannerModalProps) {
  const { showToast } = useToast();
  const [scanText, setScanText] = useState('');
  const [searching, setSearching] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [offlineResult, setOfflineResult] =
    useState<SelfContainedSampleQrPayload | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setOfflineResult(null);
      setCameraError(null);
    }
    return () => stopCamera();
  }, [open, stopCamera]);

  const handleLookup = useCallback(
    async (raw: string) => {
      if (!raw.trim()) return;
      setSearching(true);
      setOfflineResult(null);
      try {
        const res = await pvtApi.lookupSampleByQrScan(raw);
        if (res.matchedSample) {
          stopCamera();
          showToast(
            'success',
            `تم التعرف على العينة (${res.matchedSample.sample_number})`
          );
          onSampleMatched(res.matchedSample);
          onClose();
          return;
        }
        if (res.parsed.offlinePayload) {
          stopCamera();
          setOfflineResult(res.parsed.offlinePayload);
          showToast(
            'info',
            'تمت قراءة بيانات QR المضمنة (العينة غير مسجلة في قاعدة البيانات المحلية)'
          );
          return;
        }
        showToast(
          'error',
          'لم يتم العثور على عينة مطابقة',
          res.parsed.sampleNumber
            ? `رقم العينة المقروء: ${res.parsed.sampleNumber}`
            : undefined
        );
      } catch (err) {
        showToast(
          'error',
          'تعذر معالجة رمز QR',
          err instanceof ApiClientError ? err.message : undefined
        );
      } finally {
        setSearching(false);
      }
    },
    [onClose, onSampleMatched, showToast, stopCamera]
  );

  async function startCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('المتصفح أو الجهاز الحالي لا يدعم الوصول إلى الكاميرا.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);

      const tick = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || !streamRef.current) return;
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height);
            if (decoded && decoded.data) {
              setScanText(decoded.data);
              void handleLookup(decoded.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
        rafRef.current = requestAnimationFrame(tick);
      });
    } catch {
      setCameraError(
        'تعذر تشغيل الكاميرا. تحقق من الأذونات أو استخدم قارئ الباركود USB / الإدخال اليدوي.'
      );
      stopCamera();
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void handleLookup(scanText);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="مسح رمز QR للعينة (كاميرا أو قارئ USB)"
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* USB Scanner / Manual Input */}
        <form
          onSubmit={handleFormSubmit}
          className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950/60"
        >
          <label
            htmlFor="qr-scan-input"
            className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]"
          >
            <ScanLine className="h-4 w-4" />
            <span>قراءة عبر قارئ USB أو لصق حمولة QR / رقم العينة</span>
          </label>
          <div className="flex gap-2">
            <input
              id="qr-scan-input"
              type="text"
              dir="ltr"
              autoFocus
              value={scanText}
              onChange={(e) => setScanText(e.target.value)}
              placeholder='SMP-2026-001 أو {"sys":"PVT-LAB-IRAQ",...}'
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
            />
            <button
              type="submit"
              disabled={searching || !scanText.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] disabled:opacity-50 dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              <Search className="h-3.5 w-3.5" />
              <span>{searching ? 'جاري البحث...' : 'فتح العينة'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            عند توصيل ماسح باركود/QR عبر USB، ضع المؤشر في الحقل أعلاه وامسح الملصق مباشرة.
          </p>
        </form>

        {/* Webcam Scanner */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#0B1F3A] dark:text-white">
              المسح الضوئي عبر الكاميرا
            </span>
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 dark:border-red-800 dark:text-red-300"
              >
                <CameraOff className="h-3.5 w-3.5" />
                <span>إيقاف الكاميرا</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>تشغيل الكاميرا</span>
              </button>
            )}
          </div>

          {cameraError ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              {cameraError}
            </p>
          ) : null}

          {cameraActive ? (
            <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className="mx-auto max-h-64 w-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
            </div>
          ) : null}
        </div>

        {/* Decoded Offline Payload Fallback */}
        {offlineResult ? (
          <div className="rounded-xl border border-[#C89B3C]/60 bg-amber-50/40 p-4 space-y-2 dark:bg-slate-950">
            <h4 className="text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
              البيانات المقروءة مباشرة من رمز QR (بدون مطابقة في قاعدة البيانات المحلية)
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-800 dark:text-slate-200">
              <span>رقم العينة: {offlineResult.sample_number}</span>
              <span>النوع: {offlineResult.sample_type}</span>
              <span>الحقل: {offlineResult.field || '—'}</span>
              <span>البئر: {offlineResult.well || '—'}</span>
              <span>التكوين: {offlineResult.formation || '—'}</span>
              <span>الضغط: {offlineResult.pressure || '—'}</span>
              <span>الحرارة: {offlineResult.temperature || '—'}</span>
              <span>ضغط الفتح: {offlineResult.opening_pressure || '—'}</span>
              <span>الخانق: {offlineResult.choke_size || '—'}</span>
              <span>الأسطوانة: {offlineResult.cylinder || '—'}</span>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
