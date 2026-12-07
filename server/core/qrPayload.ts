import type {
  PressureUnit,
  SampleRecord,
  TempUnit,
  VolumeUnit,
} from './types.ts';

export interface SelfContainedSampleQrPayload {
  sys: 'PVT-LAB-IRAQ';
  v: 2;
  sample_number: string;
  sample_type_code: string;
  sample_type: string;
  field: string;
  well: string;
  formation: string;
  source: string;
  sampling_date: string;
  receipt_date: string;
  pressure: string;
  temperature: string;
  opening_pressure: string;
  volume: string;
  choke_size: string;
  cylinder: string;
  tester: string;
  qc_status: string;
  lan_pdf_url?: string;
}

function formatMeasurement(
  val: number | null | undefined,
  unit: PressureUnit | TempUnit | VolumeUnit
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '';
  return `${val} ${unit}`;
}

export function buildSampleQrPayload(
  sample: Pick<
    SampleRecord,
    | 'sample_number'
    | 'sample_type_code'
    | 'sample_type_label'
    | 'field_name'
    | 'well_name'
    | 'formation'
    | 'source'
    | 'sampling_date'
    | 'receipt_date'
    | 'sample_pressure'
    | 'sample_pressure_unit'
    | 'sample_temperature'
    | 'sample_temperature_unit'
    | 'opening_pressure'
    | 'opening_pressure_unit'
    | 'volume'
    | 'volume_unit'
    | 'choke_size'
    | 'cylinder_number'
    | 'receiver_name'
    | 'qc_status'
  >,
  lanPdfUrl?: string
): SelfContainedSampleQrPayload {
  const payload: SelfContainedSampleQrPayload = {
    sys: 'PVT-LAB-IRAQ',
    v: 2,
    sample_number: sample.sample_number,
    sample_type_code: sample.sample_type_code,
    sample_type: sample.sample_type_label,
    field: sample.field_name ?? '',
    well: sample.well_name ?? '',
    formation: sample.formation ?? '',
    source: sample.source ?? '',
    sampling_date: sample.sampling_date ?? '',
    receipt_date: sample.receipt_date ?? '',
    pressure: formatMeasurement(sample.sample_pressure, sample.sample_pressure_unit),
    temperature: formatMeasurement(
      sample.sample_temperature,
      sample.sample_temperature_unit
    ),
    opening_pressure: formatMeasurement(
      sample.opening_pressure,
      sample.opening_pressure_unit
    ),
    volume: formatMeasurement(sample.volume, sample.volume_unit),
    choke_size: sample.choke_size ?? '',
    cylinder: sample.cylinder_number ?? '',
    tester: sample.receiver_name ?? '',
    qc_status: sample.qc_status,
  };

  if (lanPdfUrl && lanPdfUrl.trim() !== '') {
    payload.lan_pdf_url = lanPdfUrl.trim();
  }

  return payload;
}

export interface ParsedQrScanResult {
  sampleNumber: string | null;
  offlinePayload: SelfContainedSampleQrPayload | null;
  rawText: string;
}

export function parseScannedQrCode(rawInput: string): ParsedQrScanResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { sampleNumber: null, offlinePayload: null, rawText: '' };
  }

  // 1. Try self-contained JSON payload
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<SelfContainedSampleQrPayload>;
      if (parsed && typeof parsed.sample_number === 'string' && parsed.sample_number.trim()) {
        return {
          sampleNumber: parsed.sample_number.trim(),
          offlinePayload:
            parsed.sys === 'PVT-LAB-IRAQ'
              ? (parsed as SelfContainedSampleQrPayload)
              : null,
          rawText: trimmed,
        };
      }
    } catch {
      // Fall through to URL or direct sample number matching
    }
  }

  // 2. Try LAN PDF URL pattern: http://.../lan/sample/<SAMPLE_NUMBER>
  const lanMatch = trimmed.match(/\/lan\/sample\/([^/?#]+)/i);
  if (lanMatch && lanMatch[1]) {
    try {
      return {
        sampleNumber: decodeURIComponent(lanMatch[1]).trim(),
        offlinePayload: null,
        rawText: trimmed,
      };
    } catch {
      return {
        sampleNumber: lanMatch[1].trim(),
        offlinePayload: null,
        rawText: trimmed,
      };
    }
  }

  // 3. Direct USB scanner or manual sample number input
  return {
    sampleNumber: trimmed,
    offlinePayload: null,
    rawText: trimmed,
  };
}
