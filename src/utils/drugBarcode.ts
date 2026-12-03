// 카메라가 읽은 바코드 값을 서버가 조회하는 의약품 표준코드(GTIN-13)로 바꾼다.
// 약 포장에는 EAN-13 말고도 GS1 DataMatrix·GS1-128(일련번호 제도용)이 찍혀 있는데,
// 이 둘은 "01 + GTIN-14 + 17 + 유효기한 + 10 + 제조번호 ..." 형태라 그대로는 조회할 수 없다.

const GS = '\u001d'; // FNC1 구분 문자

// 길이가 정해진 GS1 AI. 나머지(10 제조번호, 21 일련번호 등)는 GS 문자에서 끝난다.
const FIXED_LENGTH_AI: Record<string, number> = { '00': 18, '01': 14, '02': 14, '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6, '20': 2 };

function checkDigit(body: string) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

function isValidGtin(code: string) {
  return /^\d{8,14}$/.test(code) && checkDigit(code.slice(0, -1)) === code.slice(-1);
}

function fromGtin14(gtin: string) {
  if (!isValidGtin(gtin) || gtin.length !== 14) return null;
  if (gtin[0] === '0') return gtin.slice(1);
  if (gtin[0] === '9') return null; // 변량 상품
  // 묶음 포장 단위(1~8)를 떼면 안에 든 낱개 포장의 GTIN-13 이 된다
  const body = gtin.slice(1, 13);
  return body + checkDigit(body);
}

function gtinFromElementString(data: string) {
  let rest = data;
  while (rest.length > 2) {
    rest = rest.replace(/^\u001d+/, '');
    const ai = rest.slice(0, 2);
    const length = FIXED_LENGTH_AI[ai];
    if (length === undefined) {
      const end = rest.indexOf(GS);
      if (end < 0) return null;
      rest = rest.slice(end + 1);
      continue;
    }
    const value = rest.slice(2, 2 + length);
    if (value.length !== length || !/^\d+$/.test(value)) return null;
    if (ai === '01') return value;
    rest = rest.slice(2 + length);
  }
  return null;
}

/** 의약품 조회에 쓸 수 있는 바코드가 아니면 null. */
export function toDrugBarcode(raw: string): string | null {
  const data = raw.trim().replace(/^\][A-Za-z][0-9A-Za-z]/, ''); // ]d2, ]C1 같은 심볼 식별자
  const readable = data.match(/\(01\)\s*(\d{14})/);
  if (readable) return fromGtin14(readable[1]);
  if (/^\d+$/.test(data)) {
    if (data.length === 13 || data.length === 8) return isValidGtin(data) ? data : null;
    if (data.length === 12) return isValidGtin(data) ? `0${data}` : null;
    if (data.length === 14) return fromGtin14(data);
  }
  const gtin = gtinFromElementString(data);
  return gtin ? fromGtin14(gtin) : null;
}
