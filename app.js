// ?v=: 버전 올릴 때 index.html·app.js·readers.js를 같이 변경. 다르면 core.js가 두 번 로드 → Unreadable 구분 실패
import { clean, convertTable, describe, finish, newFactor, OUTPUT, parseFactor, toCsv, Unreadable } from "./core.js?v=7";
import { readFile } from "./readers.js?v=7";

const $ = (id) => document.getElementById(id);
const FACTOR_KEY = "invest-mask-factor";
const NUMERIC = new Set(["수량", "단가", "금액", "수수료", "세금"]);
const WARNINGS = ["날짜가 없어 뺀 행", "숫자를 못 읽은 칸", "표를 못 찾음", "수량×단가와 금액이 다른 행", "수량이나 단가가 없는 매매"];
const files = [];
let csvUrl = null;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

let pdfjs;
// 1.8MB → PDF를 고를 때만 불러옴
async function loadPdfjs() {
  if (!pdfjs) {
    pdfjs = await import("./vendor/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("vendor/pdf.worker.min.mjs", document.baseURI).href;
  }
  return pdfjs;
}

function askPassword(name, wrong) {
  const dialog = $("password-dialog");
  $("password-file").textContent = wrong ? `비밀번호가 맞지 않습니다: ${name}` : name;
  $("password").value = "";
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) =>
    dialog.addEventListener(
      "close",
      () => {
        const password = $("password").value;
        $("password").value = "";
        resolve(dialog.returnValue === "ok" ? password : null);
      },
      { once: true },
    ),
  );
}

async function tablesOf(entry) {
  entry.tables ??= await readFile(entry.file, {
    XLSX: globalThis.XLSX,
    loadPdfjs,
    askPassword: (wrong) => askPassword(entry.file.name, wrong),
    cMapUrl: new URL("vendor/cmaps/", document.baseURI).href,
  });
  return entry.tables;
}

const explain = (error) => (error instanceof Unreadable ? error.message : `읽는 중 오류가 났습니다(${error.name})`);

function clearResults() {
  $("peek-result").hidden = true;
  $("result").hidden = true;
  if (csvUrl) URL.revokeObjectURL(csvUrl);
  csvUrl = null;
}

function renderFiles() {
  clearResults();
  $("peek").disabled = $("convert").disabled = files.length === 0;
  $("file-list").replaceChildren(
    ...files.map((entry, i) => {
      const item = element("li");
      const head = element("div", "", "file-head");
      const remove = element("button", "빼기");
      remove.type = "button";
      remove.setAttribute("aria-label", `${entry.file.name} 빼기`);
      remove.onclick = () => {
        files.splice(i, 1);
        renderFiles();
      };
      head.append(element("span", `파일 ${i + 1}: ${entry.file.name}`), remove);
      const label = element("label", "증권사·거래소 이름");
      const input = element("input");
      input.type = "text";
      input.autocomplete = "off";
      input.id = `broker-${i}`;
      label.htmlFor = input.id;
      input.value = entry.broker;
      input.oninput = () => {
        entry.broker = input.value;
        clearResults();
      };
      item.append(head, label, input);
      return item;
    }),
  );
}

async function busy(button, work) {
  const label = button.textContent;
  const buttons = [$("peek"), $("convert")];
  buttons.forEach((b) => (b.disabled = true));
  button.textContent = "읽는 중…";
  $("files").disabled = true;
  try {
    await work();
  } finally {
    button.textContent = label;
    $("files").disabled = false;
    buttons.forEach((b) => (b.disabled = files.length === 0));
  }
}

async function peek() {
  const parts = ["버전 7"];
  for (const [i, entry] of files.entries()) {
    const type = entry.file.name.split(".").pop().toLowerCase();
    try {
      const tables = await tablesOf(entry);
      parts.push(...tables.map((rows, t) => `[파일 ${i + 1}, ${type}, 표 ${t + 1}] ${describe(rows)}`));
    } catch (error) {
      parts.push(`[파일 ${i + 1}, ${type}] 읽기 실패: ${explain(error)}`);
    }
  }
  $("peek-text").textContent = parts.join("\n\n");
  $("peek-result").hidden = false;
}

async function convert() {
  const factor = currentFactor();
  if (!factor) {
    $("factor").closest("details").open = true;
    $("factor").focus();
    return;
  }
  clearResults();
  const names = $("names").value.split(",").map(clean).filter(Boolean);
  const all = [];
  const notes = [];
  let problems = 0;
  for (const [i, entry] of files.entries()) {
    try {
      for (const rows of await tablesOf(entry)) {
        const { records, stats } = convertTable(rows, clean(entry.broker) || `파일 ${i + 1}`, factor, names);
        all.push(...records);
        const warned = WARNINGS.some((key) => stats[key]);
        problems += warned ? 1 : 0;
        notes.push([`파일 ${i + 1}: ` + Object.entries(stats).map(([key, n]) => `${key} ${n}`).join(", "), warned]);
      }
    } catch (error) {
      problems++;
      notes.push([`파일 ${i + 1}: 읽기 실패. ${explain(error)}`, true]);
    }
  }
  const { records, repeats } = finish(all);
  if (repeats) {
    problems++;
    notes.push([`똑같은 행 ${repeats}개. 기간이 겹친 파일인지 확인하세요. 지우지는 않았습니다.`, true]);
  }
  $("summary").textContent = `${records.length}행을 만들었습니다.` + (problems ? " 아래 표시한 부분을 확인하세요." : "");
  $("stats").replaceChildren(...notes.map(([text, warned]) => element("li", text, warned ? "warn" : "")));
  renderPreview(records.slice(0, 20));
  const csv = new File([toCsv(records)], "거래내역.csv", { type: "text/csv" });
  csvUrl = URL.createObjectURL(csv);
  $("save").href = csvUrl;
  $("save").hidden = records.length === 0;
  $("share").hidden = records.length === 0 || !navigator.canShare?.({ files: [csv] });
  $("share").onclick = () => navigator.share({ files: [csv] }).catch(() => {});
  $("result").hidden = false;
}

function renderPreview(records) {
  const line = (tag, values) => {
    const row = element("tr");
    row.append(...OUTPUT.map((column, i) => element(tag, values[i], NUMERIC.has(column) ? "number" : "")));
    return row;
  };
  $("preview").replaceChildren(line("th", OUTPUT), ...records.map((r) => line("td", OUTPUT.map((c) => r[c]))));
}

function currentFactor() {
  const factor = parseFactor($("factor").value.trim());
  $("factor-status").textContent = factor ? "" : "0.5 이상 5 미만의 숫자를 넣어 주세요.";
  return factor;
}

function setupFactor() {
  try {
    $("factor").value = localStorage.getItem(FACTOR_KEY) ?? newFactor();
    localStorage.setItem(FACTOR_KEY, $("factor").value);
  } catch {
    $("factor").value ||= newFactor();
  }
  $("factor").oninput = () => {
    clearResults();
    if (!currentFactor()) return;
    try {
      localStorage.setItem(FACTOR_KEY, $("factor").value.trim());
      $("factor-status").textContent = "저장했습니다.";
    } catch {
      $("factor-status").textContent = "이 브라우저에는 저장되지 않습니다. 따로 적어 두세요.";
    }
  };
}

$("files").onchange = (event) => {
  files.push(...Array.from(event.target.files, (file) => ({ file, broker: "" })));
  event.target.value = "";
  renderFiles();
};
$("names").oninput = clearResults;
$("peek").onclick = () => busy($("peek"), peek);
$("convert").onclick = () => busy($("convert"), convert);
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("peek-text").textContent);
    $("copy").textContent = "복사했습니다";
  } catch {
    getSelection().selectAllChildren($("peek-text"));
    $("copy").textContent = "선택했습니다. 직접 복사하세요";
  }
  setTimeout(() => ($("copy").textContent = "복사"), 2000);
};
$("password-skip").onclick = () => $("password-dialog").close("skip");
setupFactor();
navigator.serviceWorker?.register("sw.js");
