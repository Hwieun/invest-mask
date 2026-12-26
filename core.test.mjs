import assert from "node:assert/strict";
import test from "node:test";
import { convertTable, describe, finish, layoutPages, newFactor, parseFactor, shape, toCsv, upright } from "./core.js";
import { parseCsv } from "./readers.js";

const HEADER = ["거래일자", "거래구분", "종목명", "수량", "단가", "거래금액", "수수료", "상대계좌", "잔액"];
const ROWS = [
  ["고객명", "홍길동"],
  ["계좌번호", "123-4567-8901-2"],
  HEADER,
  ["2020-03-19", "이체입금", "김철수", "", "", "7,654,321", "0", "국민은행 123-4567-8901-2", "7,654,321"],
  ["2020.03.20", "현금매수", "삼성전자", "10", "43,000", "430,000", "60", "", "7,224,261"],
  ["2021-01-11", "현금매도", "삼성전자", "10", "91,000", "910,000", "130", "", "8,134,131"],
  ["2021-04-20", "배당금입금", "삼성전자", "", "", "3,540", "0", "", "8,137,671"],
  ["합계", "", "", "", "", "9,999,999", "", "", ""],
  ["2021-05-01", "알수없는거래", "홍길동", "1", "이상함", "100", "", "", ""],
];
const SECRETS = ["홍길동", "김철수", "123-4567", "7,654,321", "7654321", "국민은행"];
const hidden = (text) => SECRETS.forEach((secret) => assert.ok(!text.includes(secret), secret));

test("구조 보기는 제목만 보이고 값은 가린다", () => {
  const text = describe(ROWS);
  hidden(text);
  assert.ok(!text.includes("삼성전자"));
  assert.match(text, /거래일자 \| 거래구분 \| 종목명/);
});

test("개인정보를 빼고, 읽지 못한 행은 센다", () => {
  const { records, stats } = convertTable(ROWS, "증권", parseFactor("1.234567"), ["홍길동"]);
  hidden(toCsv(records));
  assert.equal(records.length, 5);
  assert.equal(stats["날짜가 없어 뺀 행"], 1);
  assert.equal(stats["숫자를 못 읽은 칸"], 1);
  assert.equal(records[4].단가, "확인불가");
});

test("수익률은 유지되고 단가는 그대로다", () => {
  const { records } = convertTable(ROWS, "증권", parseFactor("1.234567"), []);
  assert.equal(records[1].금액, "530863.81");
  assert.equal(records[1].단가, "43000");
  assert.ok(Math.abs(records[2].금액 / records[1].금액 - 910000 / 430000) < 1e-9);
});

test("표를 못 찾으면 알린다", () => {
  assert.equal(convertTable([["아무", "표"]], "", parseFactor("1"), []).stats["표를 못 찾음"], 1);
});

test("배수는 항상 유효한 범위다", () => {
  for (let i = 0; i < 1000; i++) assert.ok(parseFactor(newFactor()));
  for (const bad of ["", "0.4", "5", "abc", "1.2345678"]) assert.equal(parseFactor(bad), null);
});

test("겹친 행은 지우지 않고 센다", () => {
  const { records } = convertTable(ROWS, "증권", parseFactor("2"), []);
  const merged = finish([...records, ...records]);
  assert.equal(merged.records.length, 10);
  assert.equal(merged.repeats, 5);
});

test("따옴표와 쉼표가 든 CSV를 읽는다", () => {
  assert.deepEqual(parseCsv('a,"1,000","큰""따옴표"\r\nb,,\n').slice(0, 2), [["a", "1,000", '큰"따옴표'], ["b", "", ""]]);
});

test("PDF 글자를 제목 위치에 맞춰 열로 나눈다", () => {
  const item = (text, left, right, y) => ({ text, left, right, y, height: 10 });
  const rows = layoutPages([
    [
      item("거래일자", 0, 40, 100), item("구분", 60, 80, 100), item("수량", 100, 120, 100), item("금액", 150, 170, 100),
      item("2020-03-20", 0, 50, 80), item("매수", 60, 80, 80), item("430,000", 135, 170, 80.4),
    ],
    [item("2020-03-21", 0, 50, 100), item("매도", 60, 80, 100), item("5", 115, 120, 100)],
  ]);
  assert.deepEqual(rows.slice(1), [["2020-03-20", "매수", "", "430,000"], ["2020-03-21", "매도", "5", ""]]);
});

test("제목이 두 줄인 PDF는 표지 대신 표 부분을 값 없이 보여 준다", () => {
  const item = (text, left, y) => ({ text, left, right: left + 30, y, height: 8 });
  const cover = Array.from({ length: 30 }, (_, i) => item(i === 3 ? "홍길동" : "안내문", 0, 700 - i * 20));
  const table = [
    item("거래일자", 0, 700), item("종목명", 100, 700), item("수량", 200, 700), item("유가잔고", 300, 700),
    item("거래종류", 0, 685), item("단가", 200, 685),
    item("2020-03-20", 0, 670), item("삼성전자", 100, 670), item("7,654,321", 200, 670), item("김철수", 300, 670),
  ];
  const text = describe(layoutPages([cover, table]));
  hidden(text);
  assert.ok(!text.includes("삼성전자"));
  assert.match(text, /p2 y700 거래일자@0-30 \| 종목명@100-130 \| 수량@200-230 \| 유가잔고@300-330/);
  assert.match(text, /거래종류@0-30 \| 단가@200-230/);
  assert.match(text, /날짜:9999-99-99@0-30 \| <글자>@100-130 \| <숫자>@200-230/);
});

test("금융 용어만 남기고 이름과 숫자는 가린다", () => {
  assert.equal(shape("김철수 이체입금"), "○○○ 이체입금");
  assert.equal(shape("국민은행 123-45"), "○○은행 999-99");
  assert.equal(shape("홍길동"), "<글자>");
  assert.equal(shape("7,654,321"), "<숫자>");
});

// 실제 PDF의 구조 보기에서 얻은 좌표: 90도 돌아간 표, 거래 한 건이 두 줄, 34 간격. 값은 지어낸 것
function turnedPage(trades) {
  const items = [];
  const add = (x, y, text, width = [...text].reduce((sum, c) => sum + (c > "\u1100" ? 8 : /[.,: ]/.test(c) ? 2.2 : 4.5), 0)) =>
    items.push({ text, x, y, width, height: 8, turn: 1 });
  add(101, 27, "계좌번호"); add(101, 87, "123-4567-8901-2"); add(101, 426, "고객명"); add(101, 491, "홍길동");
  const top = [[27, "거래일자"], [128, "거래종류"], [257, "종목번호 / 상품"], [372, "수수료"], [442, "거래금액"], [512, "예수금잔액"], [570, "외화거래금액"], [633, "외화예수금"], [698, "미수금잔고"], [764, "미수발생금액"]];
  const bottom = [[27, "거래번호"], [77, "원번호"], [119, "거래수량"], [182, "단가"], [275, "종목명"], [368, "제세금합"], [442, "입출금액"], [516, "유가잔고"], [570, "외화입출금액"], [626, "외화유가잔고"], [702, "통화코드"], [764, "미수변제금액"]];
  for (const [y, text] of top) add(164, y, text);
  for (const [y, text] of bottom) add(181, y, text);
  const right = (x, end, text) => text && add(x, end - [...text].reduce((s, c) => s + (/[.,]/.test(c) ? 2.2 : 4.5), 0), text);
  trades.forEach((t, i) => {
    const x = 198 + 34 * i;
    add(x, 24, `${t.date} ${t.kind}`);
    right(x, 415, t.fee); right(x, 498, t.amount); right(x, 562, "7,654,321"); right(x, 621, t.foreign);
    right(x + 17, 63 + 4.5, "1"); right(x + 17, 158, t.quantity); right(x + 17, 415, t.tax); right(x + 17, 498, t.cash);
    if (t.joined) add(x + 17, 218 - [...t.price].reduce((s, c) => s + (/[.,]/.test(c) ? 2.2 : 4.5), 0), `${t.price} ${t.name}`);
    else {
      right(x + 17, 218, t.price);
      if (t.name) add(x + 17, 221, t.name);
    }
    if (t.wrapped) [add(x + 12, 226, t.wrapped[0]), add(x + 22, 226, t.wrapped[1])];
    if (t.currency) add(x + 17, 707, t.currency);
  });
  return items;
}

const TRADES = [
  { date: "2020/03/19", kind: "이체입금", amount: "1,000,000", cash: "1,000,000" },
  { date: "2020/03/20", kind: "주식매수", quantity: "10", price: "43,000", name: "삼성전자", amount: "430,000", fee: "60", cash: "430,060" },
  { date: "2020/03/21", kind: "주식매수", quantity: "3", price: "9,985", name: "KODEX 200 ETF", joined: true, amount: "29,955", fee: "10", cash: "29,965" },
  { date: "2021/01/11", kind: "주식매도", quantity: "10", price: "91,000", name: "삼성전자", amount: "910,000", fee: "130", tax: "2,093", cash: "907,777" },
  { date: "2021/05/03", kind: "해외주식매수", quantity: "2", price: "150.5000", name: "애플", joined: true, foreign: "301.00", currency: "USD", fee: "0.75" },
];

test("90도 돌아가고 한 거래가 두 줄인 PDF를 읽는다", () => {
  const rows = layoutPages([upright(turnedPage(TRADES)), upright(turnedPage(TRADES.slice(0, 2)))]);
  const { records, stats } = convertTable(rows, "", parseFactor("1"), []);
  hidden(toCsv(records));
  assert.equal(records.length, 7);
  assert.equal(stats["날짜가 없어 뺀 행"], undefined);
  assert.equal(stats["수량×단가와 금액이 다른 행"], undefined);
  const brief = records.slice(0, 5).map((r) => [r.구분, r.종목, r.수량, r.단가, r.금액, r.수수료, r.세금, r.통화].join("|"));
  assert.deepEqual(brief, [
    "입금||||1000000|||KRW",
    "매수|삼성전자|10|43000|430000|60||KRW",
    "매수|KODEX 200 ETF|3|9985|29955|10||KRW",
    "매도|삼성전자|10|91000|910000|130|2093|KRW",
    "매수|애플|2|150.5|301|0.75||USD",
  ]);
});

test("주식과 돈이 따로 적힌 거래를 한 번만 센다", () => {
  const rows = [
    ["거래일자", "거래종류", "종목명", "거래수량", "단가", "거래금액", "수수료", "제세금합"],
    ["2020/03/20", "주식매수입고", "삼성전자", "10", "43,000", "430,000", "60", ""],
    ["2020/03/24", "주식매수출금", "삼성전자", "", "", "430,060", "60", ""],
    ["2021/01/11", "주식매도출고", "삼성전자", "10", "91,000", "910,000", "130", ""],
    ["2021/01/13", "주식매도입금", "삼성전자", "", "", "907,777", "130", "2,093"],
    ["2021/01/14", "외화매수원화출금", "", "", "", "100,000", "", ""],
    ["2021/01/15", "타사대체입고", "카카오", "3", "", "", "", ""],
  ];
  const { records, stats } = convertTable(rows, "", parseFactor("1"), []);
  assert.deepEqual(records.map((r) => r.구분), ["매수", "결제", "매도", "결제", "환전", "입고"]);
  assert.deepEqual(records.map((r) => r.수수료), ["60", "", "130", "", "", ""]);
  assert.equal(records[3].세금, "2093");
  assert.equal(stats["수량×단가와 금액이 다른 행"], undefined);
  const text = describe(rows);
  assert.match(text, /- 주식매수입고 1건: 종목 1, 수량 1, 단가 1, 금액 1, 수수료 1/);
  assert.ok(!text.includes("삼성전자") && !text.includes("430"));
});

test("돈만 적힌 매수·매도는 매매로 센다", () => {
  const rows = [["거래일자", "거래종류", "거래금액"], ["2020/03/20", "매수출금", "430,000"]];
  assert.equal(convertTable(rows, "", parseFactor("1"), []).records[0].구분, "매수");
});

test("종목명이 두 줄로 접혀도 수량을 읽는다", () => {
  const trade = { date: "2020/04/01", kind: "주식매수입고", quantity: "4", price: "10,000", wrapped: ["아주긴이름의", "상장지수"], amount: "40,000", fee: "10" };
  const { records, stats } = convertTable(layoutPages([upright(turnedPage([trade, TRADES[1]]))]), "", parseFactor("1"), []);
  assert.deepEqual(records.map((r) => [r.종목, r.수량, r.단가, r.금액].join("|")), ["아주긴이름의 상장지수|4|10000|40000", "삼성전자|10|43000|430000"]);
  assert.equal(stats["날짜가 없어 뺀 행"], undefined);
});

test("배당 세금은 배당 수입으로 세지 않고, 합계는 비율로만 보인다", () => {
  const rows = [
    ["거래일자", "거래종류", "종목명", "거래수량", "단가", "거래금액", "수수료", "제세금합"],
    ["2020/03/20", "주식매수입고", "삼성전자", "10", "43,000", "430,000", "43", ""],
    ["2020/03/24", "주식매수출금", "", "", "", "430,000", "43", ""],
    ["2021/04/01", "배당금입금", "삼성전자", "", "", "10,000", "", "1,540"],
    ["2021/04/02", "배당세금출금", "삼성전자", "", "", "300", "", "300"],
    ["2021/04/03", "세금환급금", "삼성전자", "", "", "70", "", ""],
    ["2021/04/04", "김철수이체입금", "삼성전자", "", "", "70", "", ""],
  ];
  assert.deepEqual(convertTable(rows, "", parseFactor("1"), []).records.map((r) => r.구분), ["매수", "결제", "배당", "세금", "환급", "입금"]);
  const text = describe(rows);
  assert.match(text, /매수입고÷매수출금 통화 없음: 1\.000/);
  assert.match(text, /세금÷금액 0\.154/);
  assert.ok(!/김철수|삼성전자|430|1,540/.test(text));
});
