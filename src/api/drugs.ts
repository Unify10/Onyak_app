import { File as LocalFile } from 'expo-file-system';
import type { Medicine } from '../components/Search/types';
import { toDrugBarcode } from '../utils/drugBarcode';
import { requestApi } from './client';

type DrugRecord = {
  drug_id: string;
  item_name: string;
  main_ingredient?: string | null;
  classification?: string | null;
};

type DrugDetailRecord = DrugRecord & {
  efficacy?: string | null;
  usage?: string | null;
  caution?: string | null;
  evidences?: unknown;
};

export type DrugInformation = {
  efficacy?: string | null;
  usage?: string | null;
  caution?: string | null;
  classification?: string | null;
  classificationEvidence?: string[];
};

function toMedicine(record: DrugRecord): Medicine {
  if (!/^\d{1,20}$/.test(record.drug_id) || typeof record.item_name !== 'string' || !record.item_name.trim()) {
    throw new Error('서버에서 약품 정보를 읽지 못했어요.');
  }
  const category = record.classification === '일반의약품' ? '일반의약품'
    : record.classification === '영양제' || record.classification === '건강기능식품' ? '영양제' : '의약품';

  return {
    id: `drug-${record.drug_id}`,
    name: record.item_name,
    ingredient: record.main_ingredient ?? '',
    kind: record.classification ?? '',
    category,
  };
}

export async function searchDrugs(query: string, accessToken: string, signal: AbortSignal) {
  const result = await requestApi<{ items: DrugRecord[] }>(`/drugs/search?q=${encodeURIComponent(query)}&limit=20`, {
    accessToken, signal, privateRequest: true,
  });
  if (!Array.isArray(result?.items)) throw new Error('서버에서 검색 결과를 읽지 못했어요.');
  return result.items.map(toMedicine);
}

export async function getDrugDetail(drugId: string, accessToken: string, signal: AbortSignal) {
  const result = await requestApi<DrugDetailRecord>(`/drugs/${encodeURIComponent(drugId)}`, {
    accessToken, signal, privateRequest: true,
  });
  if (!result || String(result.drug_id) !== drugId) throw new Error('서버에서 약품 정보를 읽지 못했어요.');
  return {
    medicine: toMedicine(result),
    information: {
      efficacy: result.efficacy,
      usage: result.usage,
      caution: result.caution,
      classification: result.classification,
      classificationEvidence: Array.isArray(result.evidences) ? result.evidences.flatMap(value => {
        const evidence = asRecord(value);
        const detail = stringValue(evidence?.detail);
        const source = stringValue(evidence?.source);
        return detail ? [[source, detail].filter(Boolean).join(' · ')] : [];
      }) : undefined,
    },
  };
}

export type DrugImage = { uri: string; name?: string | null; file?: File };
export type DrugImageAction = 'ocr' | 'analyze';
export type DrugCandidate = { name: string; drugId?: string };
export type DrugFinding = { label: string; severity?: '금기' | '주의'; details: string[] };

type DrugCheckInput = { age?: number; pregnant?: boolean };

async function findDrugByBarcode(code: string, accessToken: string, signal: AbortSignal): Promise<DrugCandidate | undefined> {
  const result = await requestApi<unknown>(`/drugs/barcode/${encodeURIComponent(code)}`, { accessToken, signal, privateRequest: true });
  const record = asRecord(result);
  const drug = asRecord(record?.drug);
  const drugId = readDrugId(record) ?? readDrugId(drug);
  return drugId ? { name: stringValue(drug?.item_name ?? record?.item_name), drugId } : undefined;
}

export async function lookupDrugBarcode(code: string, accessToken: string, signal: AbortSignal) {
  const drug = await findDrugByBarcode(code, accessToken, signal);
  if (!drug?.drugId) throw new Error('바코드로 약품을 찾지 못했어요. 라벨 촬영으로 다시 시도해 주세요.');
  return getDrugDetail(drug.drugId, accessToken, signal);
}

export async function getDrugDur(drugId: string, input: DrugCheckInput, accessToken: string, signal: AbortSignal) {
  const query = new URLSearchParams();
  if (input.age !== undefined) query.set('age', String(input.age));
  if (input.pregnant !== undefined) query.set('pregnant', String(input.pregnant));
  const params = query.toString();
  const result = await requestApi<unknown>(`/drugs/${encodeURIComponent(drugId)}/dur${params ? `?${params}` : ''}`, {
    accessToken, signal, privateRequest: true,
  });
  return readDrugFindings(result);
}

export async function recognizeDrugImage(image: DrugImage, action: DrugImageAction, input: DrugCheckInput, accessToken: string, signal: AbortSignal) {
  const maxImageSize = 10 * 1024 * 1024;
  let file: Blob;
  let name = image.name ?? 'label.jpg';
  if (image.file) {
    file = image.file;
    name = image.file.name;
  } else if (image.uri.startsWith('data:') || image.uri.startsWith('blob:')) {
    const response = await fetch(image.uri, { signal });
    file = await response.blob();
  } else {
    // Expo fetch에서 파일 내용을 읽을 수 있도록 실제 파일을 첨부해요.
    file = new LocalFile(image.uri);
  }
  if (file.size === 0) {
    throw new Error('사진을 읽지 못했어요. 다시 촬영하거나 다른 사진을 선택해 주세요.');
  }
  if (file.size > maxImageSize) throw new Error('10MB 이하의 사진을 선택해 주세요.');

  const formData = new FormData();
  formData.append('file', file, name);
  if (action === 'analyze') {
    if (input.age !== undefined) formData.append('age', String(input.age));
    if (input.pregnant !== undefined) formData.append('pregnant', String(input.pregnant));
  }

  const result = await requestApi<unknown>(`/drugs/${action}`, { formData, accessToken, signal, privateRequest: true });
  const record = asRecord(result);
  let candidates = readDrugCandidates(result);

  // /drugs/ocr 는 같은 사진에서 읽힌 바코드를 함께 준다. 이름 후보보다 정확하므로 먼저 조회한다.
  const code = action === 'ocr' && typeof record?.barcode === 'string' ? toDrugBarcode(record.barcode) : null;
  if (code) {
    const byBarcode = await findDrugByBarcode(code, accessToken, signal).catch(() => undefined);
    if (byBarcode?.name) candidates = [byBarcode, ...candidates.filter(candidate => candidate.name !== byBarcode.name)];
  }

  // 품목을 특정하지 못했으면 서버의 빈 금기·주의 목록은 "없음"이 아니라 "점검 못 함"이다.
  const identified = Boolean(readDrugId(asRecord(record?.drug)));
  return {
    candidates,
    findings: action === 'analyze' && identified ? readDrugFindings(result) : undefined,
    warnings: Array.isArray(record?.warnings) ? record.warnings.map(stringValue).filter(Boolean) : [],
  };
}

function asRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function readDrugId(record?: Record<string, unknown>) {
  const id = String(record?.drug_id ?? record?.item_seq ?? '');
  return /^\d{1,20}$/.test(id) ? id : undefined;
}

function readDrugCandidates(result: unknown): DrugCandidate[] {
  const record = asRecord(result);
  const found = new Map<string, DrugCandidate>();
  const add = (value: unknown, drugId?: string) => {
    const name = stringValue(value);
    const current = found.get(name);
    if (name && (!current || (!current.drugId && drugId))) found.set(name, { name, drugId });
  };

  // /drugs/analyze 가 품목까지 특정한 약 (drug.item_seq). 후보보다 앞에 둔다.
  const drug = asRecord(record?.drug);
  const drugId = readDrugId(drug);
  if (drugId) add(drug?.item_name, drugId);

  // OCR 제품명 후보. 서버 NameCandidate 는 {text, score, reason} 모양이다.
  const rows = record?.candidates ?? asRecord(record?.ocr)?.candidates ?? record?.matches ?? record?.items;
  if (Array.isArray(rows)) {
    for (const value of rows) {
      const row = asRecord(value);
      const item = asRecord(row?.drug) ?? row;
      add(item?.item_name ?? item?.name ?? item?.drug_name ?? item?.text ?? value, readDrugId(item));
    }
  }

  // 품목은 못 찾았지만 서버가 OCR 글자로 채워 둔 이름
  if (!drugId && found.size === 0) add(drug?.item_name);
  return [...found.values()];
}

export function readDrugFindings(result: unknown): DrugFinding[] | undefined {
  const record = asRecord(result);
  const dur = asRecord(record?.dur);
  const analysis = asRecord(record?.analysis);
  // /drugs/{id}/dur 는 findings, /drugs/analyze 는 dur_findings 로 준다
  const findings = record?.findings ?? record?.dur_findings ?? dur?.findings ?? analysis?.findings;
  if (!Array.isArray(findings)) return undefined;
  const rows: DrugFinding[] = findings.flatMap(value => {
    const finding = asRecord(value);
    const label = stringValue(finding?.check_label);
    const details = [finding?.prohibit_content, finding?.remark, finding?.counterpart].map(stringValue).filter(Boolean);
    const severity = finding?.severity === 'CONTRAINDICATED' ? '금기' : finding?.severity === 'CAUTION' ? '주의' : undefined;
    return label ? [{ label, severity, details }] : [];
  });
  return rows.length === findings.length ? rows : undefined;
}
