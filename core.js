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
  입출금액: ["입출금액"],
  외화금액: ["외화거래금액"],
  외화입출금액: ["외화입출금액"],
};
const COLUMN_NAMES = new Set(Object.values(COLUMNS).flat());
export const OUTPUT = ["증권사", "날짜", "시각", "구분", "종목", "수량", "단가", "금액", "수수료", "세금", "통화"];
// 앞에서부터 0이 아닌 첫 값: 해외 거래는 외화, 입출금은 거래금액이 비어 있을 수 있음
const AMOUNTS = ["외화금액", "외화입출금액", "금액", "입출금액"];
const SCALED = new Set(["수량", "금액", "수수료", "세금"]);

// 위에서부터 먼저 맞는 것: "배당금입금" → 배당, "매수취소" → 취소, "주식매수입고" → 매수, "배당세금출금" → 세금
const KINDS = [
  ["취소", /취소|정정/],
  ["환전", /환전|외화매[수도]/],
  ["환급", /환급/],
  ["세금", /세금|원천징수/],
  ["배당", /배당|분배금/],
  ["이자", /이자|이용료/],
  ["매수", /매수/],
  ["매도", /매도/],
  ["입고", /입고/],
  ["출고", /출고/],
  ["입금", /입금/],
  ["출금", /출금/],
  ["수수료", /수수료/],
];
const WITH_SYMBOL = new Set(["매수", "매도", "배당", "세금", "환급", "입고", "출고", "취소"]);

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
  "공모", "청약", "유상", "무상", "증자", "분할", "병합", "상장", "타사", "당사", "출자", "환매", "해지", "수익증권", "상환", "재투자",
  "납입", "이벤트", "캐시백", "지급", "환급", "연금", "소수점", "대금", "권리", "단수주", "외국", "자동", "오픈",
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
    const { stats, kinds } = convertTable(rows, "", parseFactor("1"), []);
    return [
      `${filled.length}행, 제목 줄 찾음`,
      ...filled.slice(from, from + 5).map(outline),
      "  거래 종류별 건수와 값이 있는 칸:",
      ...summarizeKinds(kinds),
      `  읽은 결과: ${Object.entries(stats).map(([key, n]) => `${key} ${n}`).join(", ")}`,
    ].join("\n");
  }
  const from = Math.max(0, likelyTable(filled) - 2);
  return [`${filled.length}행, 제목 줄 못 찾음, ${from + 1}번째 줄부터`, ...filled.slice(from, from + 110).map(outline)].join("\n");
}

// 금액 대신 비율만 → 값을 드러내지 않고 열·통화가 맞는지 확인
function summarizeKinds(kinds) {
  const lines = Array.from(kinds, ([name, { total, filled, ratios }]) => {
    const parts = Object.entries(filled).map(([column, n]) => `${column} ${n}`);
    for (const [label, values] of Object.entries(ratios)) {
      const sorted = values.toSorted((a, b) => a - b);
      const [low, middle, high] = [sorted[0], sorted[sorted.length >> 1], sorted.at(-1)].map((n) => Number(n.toPrecision(3)));
      parts.push(`${label} ${middle} (${low}~${high})`);
    }
    return `  - ${name} ${total}건: ${parts.join(", ")}`;
  });
  return [...lines, ...compareTotals(kinds, "매수입고", "매수출금"), ...compareTotals(kinds, "매도출고", "매도입금")];
}

// 1에 가까우면 빠지거나 두 번 센 거래가 없음
function compareTotals(kinds, stock, cash) {
  const totals = {};
  for (const [name, { sums }] of kinds) {
    const side = [stock, cash].find((term) => name.includes(term));
    if (!side) continue;
    for (const [currency, sum] of Object.entries(sums)) {
      totals[currency] ??= { [stock]: 0, [cash]: 0 };
      totals[currency][side] += sum;
    }
  }
  return Object.entries(totals)
    .filter(([, total]) => total[cash])
    .map(([currency, total]) => `  합계 비교 ${stock}÷${cash} ${currency || "통화 없음"}: ${(total[stock] / total[cash]).toFixed(3)}`);
}

// 종목이 있는 거래의 종류는 증권사 용어라 그대로 표시. 이체는 사람 이름이 섞일 수 있어 가림
function kindName(text, symbol) {
  const isTerm = symbol && !/이체|송금/.test(text) && HINT_TERMS.some((term) => text.includes(term));
  return isTerm ? text.replace(/\d/g, "9").slice(0, 24) : shape(text);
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

function isTrade(kind) {
  return kind === "매수" || kind === "매도";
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

function addToSummary(summary, record, filled, expected) {
  summary.total++;
  for (const column of filled) summary.filled[column] = (summary.filled[column] ?? 0) + 1;
  const amount = Number(record.금액);
  if (!amount) return;
  summary.sums[record.통화] = (summary.sums[record.통화] ?? 0) + amount;
  const ratios = {
    "금액÷(수량×단가)": expected && amount / expected,
    "수수료÷금액": record.수수료 / amount,
    "세금÷금액": record.세금 / amount,
  };
  for (const [label, ratio] of Object.entries(ratios)) if (ratio > 0) (summary.ratios[label] ??= []).push(ratio);
}

export function convertTable(rows, broker, factor, names) {
  let header = null;
  const records = [];
  const stats = {};
  const kinds = new Map();
  const count = (key) => (stats[key] = (stats[key] ?? 0) + 1);
  // "매수입고"와 "매수출금"이 따로 적힌 표 → 주식 쪽만 매매, 돈 쪽은 결제. 한 거래를 두 번 세는 것 방지
  const cashApart = rows.some((row) => row.some((cell) => /매수입고|매도출고/.test(cell)));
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
    const name = kindName(cell("구분"), cell("종목"));
    let kind = classify(cell("구분"));
    if (cashApart && isTrade(kind) && /[입출]금/.test(cell("구분"))) kind = "결제";
    const record = Object.fromEntries(OUTPUT.map((column) => [column, ""]));
    Object.assign(record, { 증권사: broker, 날짜: when[0], 시각: when[1], 구분: kind });
    if (WITH_SYMBOL.has(kind)) record.종목 = scrub(cell("종목"), names);
    if (kind === "기타") count(`기타 종류: ${name}`);
    const amount = AMOUNTS.find((column) => parseNumber(cell(column))?.digits) ?? "금액";
    let currency = cell("통화");
    if ("외화금액" in header && !amount.startsWith("외화")) currency = "KRW";
    for (const column of ["수량", "단가", "금액", "수수료", "세금"]) {
      const number = parseNumber(cell(column === "금액" ? amount : column));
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
    const { 수량: quantity, 단가: price, 금액: total } = record;
    const expected = quantity * price;
    if (isTrade(kind)) {
      if (!expected) count("수량이나 단가가 없는 매매");
      else if (!(Math.abs(expected - total) <= total * 0.02)) count("수량×단가와 금액이 다른 행");
    }
    if (!kinds.has(name)) kinds.set(name, { total: 0, filled: {}, ratios: {}, sums: {} });
    const filled = Object.keys(header).filter((column) => column !== "날짜" && column !== "구분" && /[^0.,\s-]/.test(cell(column)));
    addToSummary(kinds.get(name), record, filled, isTrade(kind) ? expected : 0);
    count("내보낸 행");
    count(`구분:${kind}`);
    records.push(record);
  }
  // 비용이 양쪽 줄에 다 적힌 경우 주식 쪽만 남김
  for (const column of ["수수료", "세금"]) {
    const onTrades = records.some((r) => isTrade(r.구분) && Number(r[column]) > 0);
    if (onTrades) for (const r of records) if (r.구분 === "결제") r[column] = "";
  }
  if (!header) count("표를 못 찾음");
  return { records, stats, kinds };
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
export function layoutPages(pages) {
  const rows = [];
  let columns = null;
  let stacked = null;
  for (const [page, items] of pages.entries()) {
    const lines = groupLines(items);
    const headerAt = lines.findIndex((line, i) => isStackedHeader(line, lines[i + 1]));
    if (headerAt >= 0) {
      // 쪽마다 되풀이되는 표 앞 안내(계좌번호·고객명)는 첫 쪽만
      if (!stacked) rows.push(...lines.slice(0, headerAt).map((line) => mergeCells(line).map((cell) => clean(cell.text))));
      stacked = stackedColumns(lines[headerAt], lines[headerAt + 1]);
      rows.push(stacked.names, ...readStacked(lines.slice(headerAt + 2), stacked));
      continue;
    }
    if (stacked) {
      rows.push(...readStacked(lines, stacked));
      continue;
    }
    for (const line of lines) {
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

// 90도 돌아간 표: 글자 방향(turn = 90도 단위) 중 가장 많은 쪽을 가로로 되돌림
export function upright(items) {
  const counts = [0, 0, 0, 0];
  for (const { text, turn } of items) counts[turn] += text.trim().length;
  const turn = counts.indexOf(Math.max(...counts));
  return items.map(({ text, x, y, width, height }) => {
    const [left, up] = [[x, y], [y, -x], [-x, -y], [-y, x]][turn];
    return { text, left, right: left + width, y: up, height };
  });
}

// 거래 한 건이 두 줄인 표: 윗줄 거래일자·거래종류·거래금액, 아랫줄 거래수량·단가·종목명
function isStackedHeader(line, below) {
  if (!below || !findHeader(mergeCells(line).map((cell) => cell.text))) return false;
  const names = mergeCells(below).map((cell) => cell.text);
  return countKnownNames(names) >= 2 && !names.some((name) => /\d/.test(name));
}

function stackedColumns(line, below) {
  const [top, bottom] = [mergeCells(line), mergeCells(below)];
  const names = [...top, ...bottom].map((cell) => clean(cell.text));
  return {
    names,
    date: findHeader(names).날짜,
    top: columnStarts(top),
    bottom: columnStarts(bottom),
    gap: line[0].y - below[0].y,
  };
}

// 제목은 칸 가운데, 값은 칸 끝에 붙음 → 가까운 제목을 고르면 옆 칸으로 감
// 칸 끝 = 2 × 제목 중심 − 칸 시작. 모든 경계가 제목 사이에 오는 첫 시작점 범위의 중간값 사용
function columnStarts(cells) {
  const boundaries = [];
  let [base, sign, low, high] = [0, 1, -Infinity, Infinity];
  for (const [i, cell] of cells.slice(0, -1).entries()) {
    base = cell.left + cell.right - base;
    sign = -sign;
    boundaries.push([base, sign]);
    const limits = [cell.right - base, cells[i + 1].left - base].map((limit) => limit * sign);
    low = Math.max(low, Math.min(...limits));
    high = Math.min(high, Math.max(...limits));
  }
  if (low >= high) return [-Infinity, ...cells.slice(1).map((cell, i) => (cells[i].right + cell.left) / 2)];
  const start = (low + high) / 2;
  return [-Infinity, ...boundaries.map(([offset, direction]) => offset + direction * start)];
}

function readStacked(lines, { names, date, top, bottom, gap }) {
  const rows = [];
  let open = null;
  for (const line of lines) {
    const { y } = line[0];
    // 종목명이 접히면 이름·수량·이름 세 줄 → 거래 간격(제목 두 줄 간격의 2배) 전까지 모두 같은 거래
    if (open && open.y - y < gap * 1.5) {
      placeWords(line, bottom).forEach((text, i) => (open.lower[i] = clean(`${open.lower[i]} ${text}`)));
      continue;
    }
    const upper = placeWords(line, top);
    const lower = bottom.map(() => "");
    rows.push([upper, lower]);
    open = parseDate(upper[date]) ? { lower, y } : null;
  }
  return rows.map((row) => row.flat());
}

function placeWords(line, starts) {
  const row = starts.map(() => "");
  const ends = starts.map(() => -Infinity);
  for (const word of line.flatMap(splitWords)) {
    const center = (word.left + word.right) / 2;
    const i = starts.findLastIndex((start) => start <= center);
    const space = word.left - ends[i] > word.height * 0.15 ? " " : "";
    row[i] = clean(row[i] + space + word.text);
    ends[i] = word.right;
  }
  return row;
}

// pdf.js가 옆 칸까지 한 덩어리로 줄 때가 있음("43,000 삼성전자") → 낱말별 위치를 글자 폭으로 추정
function splitWords(item) {
  const size = (text) => [...text].reduce((sum, char) => sum + charWidth(char), 0);
  const scale = (item.right - item.left) / size(item.text);
  return Array.from(item.text.matchAll(/\S+/g), ({ 0: text, index }) => {
    const left = item.left + size(item.text.slice(0, index)) * scale;
    return { text, left, right: left + size(text) * scale, height: item.height };
  });
}

function charWidth(char) {
  if (/[.,:\s]/.test(char)) return 0.28;
  return char > "\u1100" ? 1 : 0.56;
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
