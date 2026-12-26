import assert from "node:assert/strict";
import test from "node:test";
import { convertTable, describe, finish, layoutPages, newFactor, parseFactor, shape, toCsv } from "./core.js";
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
