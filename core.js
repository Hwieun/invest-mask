export const COLUMNS = {
  날짜: ["체결시간", "체결일시", "체결일자", "체결일", "거래일시", "거래일자", "거래일", "일시", "일자", "날짜"],
  구분: ["거래구분", "거래종류", "거래유형", "거래명", "종류", "유형", "구분", "적요명", "적요"],
  종목: ["종목명", "상품명", "펀드명", "코인", "종목", "자산"],
  수량: ["체결수량", "거래수량", "수량"],
  단가: ["체결단가", "거래단가", "체결가", "단가", "가격"],
  금액: ["체결금액", "거래금액", "약정금액", "금액"],
  수수료: ["수수료"],
  세금: ["제세금합", "제세금", "세금합계", "세금", "거래세"],
  통화: ["통화코드", "통화", "마켓"],
};
const COLUMN_NAMES = new Set(Object.values(COLUMNS).flat());
export const OUTPUT = ["증권사", "날짜", "시각", "구분", "종목", "수량", "단가", "금액", "수수료", "세금", "통화"];
const SCALED = new Set(["수량", "금액", "수수료", "세금"]);

// 위에서부터 먼저 맞는 것: "배당금입금" → 배당, "매수취소" → 취소
const KINDS = [
  ["취소", /취소|정정/],
  ["환전", /환전|외화매[수도]/],
  ["배당", /배당|분배금/],
  ["이자", /이자|이용료/],
  ["입고", /입고/],
  ["출고", /출고/],
  ["매수", /매수/],
  ["매도", /매도/],
  ["입금", /입금/],
  ["출금", /출금/],
  ["세금", /세금|원천징수/],
  ["수수료", /수수료/],
];
const WITH_SYMBOL = new Set(["매수", "매도", "배당", "입고", "출고", "취소"]);

const SAFE_TERMS = [
  ...Object.values(COLUMNS).flat(),
  "취소", "정정", "환전", "외화매수", "외화매도", "배당", "분배금", "이자", "이용료", "입고", "출고",
  "매수", "매도", "입금", "출금", "원천징수",
  "계좌번호", "계좌명", "고객명", "성명", "번호", "순번", "비고", "합계", "잔고", "잔액", "잔량",
  "예수금", "정산금액", "정산", "주문시간", "주문", "시간", "환율", "종목코드", "코드", "평가금액",
  "현금", "신용", "계좌", "배당금", "외화", "원화", "국내", "해외", "주식", "대체", "이체", "상대", "거래", "내역", "기준", "변동", "후",
].sort((a, b) => b.length - a.length);
const SAFE_CELL = new RegExp(`^(?:${SAFE_TERMS.join("|")}|[\\s()\\[\\]/·_-])+$`);
// 보여 줘도 되는 낱말만 남기고 나머지 글자는 ○, 숫자는 9: "김철수 이체입금" → "○○○ 이체입금"
const HINT_TERMS = [
  ...SAFE_TERMS, "일자", "일시", "유가", "증권", "은행", "결제", "매매", "평가", "손익", "대출", "이율", "만기", "담보", "처리",
  "채권", "상품", "펀드", "대상", "메모", "방법", "매체", "입출", "미수", "변제", "연체", "지점", "발급", "용도", "기간", "페이지",
  "세액", "소득세", "주민세", "농특세", "예탁", "증거금", "환산", "약정", "제비용",
].filter((term) => term.length >= 2).sort((a, b) => b.length - a.length);
const HINT_OR_CHAR = new RegExp(`(${HINT_TERMS.join("|")})|.`, "gu");
const DATE = /^\s*(20\d\d)\D{0,2}(\d{1,2})\D{0,2}(\d{1,2})(?!\d)(?:\D{0,4}(\d{1,2}:\d{2}))?/;
const NUMBER = /^([-+(]?)\s*[₩$]?\s*([\d,]*\.?\d+)\)?\s*([A-Za-z]{2,10}|원|주|좌)?$/;

export class Unreadable extends Error {}

export function clean(value) {
  return value == null ? "" : String(value).normalize("NFC").replace(/\s+/g, " ").trim();
}

function columnName(cell) {
  return cell.replace(/\(.*?\)|\[.*?\]|\s/g, "");
}

// 이름을 찾아 지우지 않고 아는 열만 통과: 못 찾은 개인정보가 새는 것 방지
export function findHeader(row) {
  const names = row.map(columnName);
  const found = {};
  for (const [column, aliases] of Object.entries(COLUMNS)) {
    const alias = aliases.find((name) => names.includes(name));
    if (alias) found[column] = names.indexOf(alias);
  }
  return "날짜" in found && "구분" in found && ("수량" in found || "금액" in found) ? found : null;
}

export function shape(cell) {
  if (!cell) return "-";
  if (SAFE_CELL.test(cell)) return cell;
  const day = cell.match(DATE);
  if (day) return "날짜:" + day[0].trim().replace(/\d/g, "9");
  if (NUMBER.test(cell)) return "<숫자>";
  return HINT_TERMS.some((term) => cell.includes(term)) ? cell.replace(HINT_OR_CHAR, hideUnlessTerm).slice(0, 24) : "<글자>";
}

function hideUnlessTerm(char, term) {
  if (term) return term;
  if (/\d/.test(char)) return "9";
  return /[\p{L}\p{N}]/u.test(char) ? "○" : char;
}

export function describe(rows) {
  const filled = rows.filter((row) => row.some(Boolean));
  const start = filled.findIndex((row) => findHeader(row));
  if (start >= 0) {
    const from = Math.max(0, start - 1);
    return [`${filled.length}행, 제목 줄 찾음`, ...filled.slice(from, from + 5).map(outline)].join("\n");
  }
  const from = Math.max(0, likelyTable(filled) - 2);
  return [`${filled.length}행, 제목 줄 못 찾음, ${from + 1}번째 줄부터`, ...filled.slice(from, from + 110).map(outline)].join("\n");
}

function countKnownNames(row) {
  return row.filter((cell) => COLUMN_NAMES.has(columnName(cell))).length;
}

function likelyTable(rows) {
  const counts = rows.map(countKnownNames);
  const most = counts.reduce((a, b) => Math.max(a, b), 0);
  if (most >= 2) return counts.indexOf(most);
  return rows.findIndex((row) => row.length >= 4);
}

function outline(row) {
  const cells = row.map((cell, i) => shape(cell) + (row.spans ? `@${row.spans[i]}` : ""));
  return `  ${row.place ?? ""}${cells.join(" | ")}`;
}

function classify(text) {
  const compact = text.replaceAll(" ", "");
  return KINDS.find(([, pattern]) => pattern.test(compact))?.[0] ?? "기타";
}

function parseDate(text) {
  const match = text.match(DATE);
  if (!match) return null;
  const [year, month, day] = match.slice(1, 4).map(Number);
  const real = new Date(Date.UTC(year, month - 1, day));
  if (real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return null;
  return [real.toISOString().slice(0, 10), match[4] ?? ""];
}

function parseNumber(text) {
  if (text === "" || text === "-") return null;
  const match = text.match(NUMBER);
  if (!match) return undefined;
  const [whole, fraction = ""] = match[2].replaceAll(",", "").split(".");
  const digits = BigInt(whole + fraction || "0");
  return {
    digits: match[1] === "-" || match[1] === "(" ? -digits : digits,
    scale: fraction.length,
    unit: match[3] ?? "",
  };
}

// 단가는 공개 시세라 유지, 수량·금액에 같은 배수 → 수익률 유지
// ponytail: 암호화 아님. 1주·2주 같은 정수 수량이 많으면 배수 역산 가능
export function parseFactor(text) {
  if (!/^\d(\.\d{1,6})?$/.test(text) || Number(text) < 0.5 || Number(text) >= 5) return null;
  return parseNumber(text);
}

export function newFactor() {
  const limit = 4_500_000;
  const ceiling = Math.floor(2 ** 32 / limit) * limit;
  let value;
  do value = crypto.getRandomValues(new Uint32Array(1))[0]; while (value >= ceiling);
  return (((value % limit) + 500_000) / 1_000_000).toFixed(6);
}

// Number는 0.1 × 3 = 0.30000000000000004 → BigInt로 계산, 소수 8자리(코인 최소 단위)에서 반올림
function multiply(a, b) {
  let digits = a.digits * b.digits;
  let scale = a.scale + b.scale;
  if (scale > 8) {
    const unit = 10n ** BigInt(scale - 8);
    const negative = digits < 0n;
    const size = negative ? -digits : digits;
    const rounded = (size + unit / 2n) / unit;
    digits = negative ? -rounded : rounded;
    scale = 8;
  }
  return { digits, scale };
}

function plain({ digits, scale }) {
  const text = (digits < 0n ? -digits : digits).toString().padStart(scale + 1, "0");
  const whole = text.slice(0, text.length - scale);
  const fraction = text.slice(text.length - scale).replace(/0+$/, "");
  return (digits < 0n ? "-" : "") + whole + (scale && fraction ? "." + fraction : "");
}

function scrub(text, names) {
  for (const name of names) text = text.replaceAll(name, "***");
  return text.replace(/\d(?:[- ]?\d){6,}/g, "***");
}

export function convertTable(rows, broker, factor, names) {
  let header = null;
  const records = [];
  const stats = {};
  const count = (key) => (stats[key] = (stats[key] ?? 0) + 1);
  for (const row of rows) {
    if (!row.some(Boolean)) continue;
    const next = findHeader(row);
    if (next) {
      header = next;
      continue;
    }
    if (!header) {
      count("표 앞의 행");
      continue;
    }
    const cell = (column) => (column in header ? (row[header[column]] ?? "") : "");
    const when = parseDate(cell("날짜"));
    if (!when) {
      count("날짜가 없어 뺀 행");
      continue;
    }
    const kind = classify(cell("구분"));
    const record = Object.fromEntries(OUTPUT.map((column) => [column, ""]));
    Object.assign(record, { 증권사: broker, 날짜: when[0], 시각: when[1], 구분: kind });
    if (WITH_SYMBOL.has(kind)) record.종목 = scrub(cell("종목"), names);
    let currency = cell("통화");
    for (const column of ["수량", "단가", "금액", "수수료", "세금"]) {
      const number = parseNumber(cell(column));
      if (number === null) continue;
      if (number === undefined) {
        record[column] = "확인불가";
        count("숫자를 못 읽은 칸");
        continue;
      }
      record[column] = plain(SCALED.has(column) ? multiply(number, factor) : number);
      if ((column === "단가" || column === "금액") && !currency) currency = number.unit === "원" ? "KRW" : number.unit;
    }
    record.통화 = /^[A-Z]{3,5}$/.test(currency) ? currency : "";
    count("내보낸 행");
    count(`구분:${kind}`);
    records.push(record);
  }
  if (!header) count("표를 못 찾음");
  return { records, stats };
}

export function finish(records) {
  const sorted = records.toSorted((a, b) => (a.날짜 + a.시각).localeCompare(b.날짜 + b.시각));
  const unique = new Set(sorted.map((record) => JSON.stringify(record)));
  return { records: sorted, repeats: sorted.length - unique.size };
}

export function toCsv(records) {
  const quote = (text) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
  return "\ufeff" + [OUTPUT, ...records.map((r) => OUTPUT.map((c) => r[c]))].map((row) => row.map(quote).join(",") + "\r\n").join("");
}

// PDF에는 표가 없고 글자와 좌표만 있음 → 제목 줄의 가로 위치와 가장 많이 겹치는 열에 배정
// ponytail: 두 줄로 나뉜 거래·제목은 못 합침. 실제 증권사 PDF를 확인하고 추가
export function layoutPages(pages) {
  const rows = [];
  let columns = null;
  for (const [page, items] of pages.entries()) {
    for (const line of groupLines(items)) {
      const cells = mergeCells(line);
      const texts = cells.map((cell) => clean(cell.text));
      if (findHeader(texts)) {
        columns = cells;
        rows.push(texts);
      } else if (columns) {
        const row = columns.map(() => "");
        for (const cell of cells) {
          const i = nearestColumn(cell, columns);
          row[i] = clean(`${row[i]} ${cell.text}`);
        }
        rows.push(row);
      } else {
        // 여러 줄 제목·거래를 맞추는 단서: 쪽, 세로 위치, 가로 시작-끝
        texts.place = `p${page + 1} y${Math.round(cells[0].y)} `;
        texts.spans = cells.map((cell) => `${Math.round(cell.left)}-${Math.round(cell.right)}`);
        rows.push(texts);
      }
    }
  }
  return rows;
}

function groupLines(items) {
  const lines = [];
  for (const item of items.filter((i) => i.text.trim()).sort((a, b) => b.y - a.y)) {
    const line = lines.at(-1);
    if (line && Math.abs(line[0].y - item.y) < item.height * 0.5) line.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => line.sort((a, b) => a.left - b.left));
}

function mergeCells(line) {
  const cells = [];
  for (const item of line) {
    const last = cells.at(-1);
    const gap = last ? item.left - last.right : Infinity;
    if (gap < item.height * 0.5) {
      last.text += (gap > item.height * 0.15 ? " " : "") + item.text;
      last.right = Math.max(last.right, item.right);
    } else {
      cells.push({ ...item });
    }
  }
  return cells;
}

function nearestColumn(cell, columns) {
  const score = (column) => Math.min(cell.right, column.right) - Math.max(cell.left, column.left);
  return columns.reduce((best, column, i) => (score(column) > score(columns[best]) ? i : best), 0);
}
