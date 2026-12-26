import { clean, layoutPages, Unreadable, upright } from "./core.js?v=7";

function readText(bytes) {
  for (const encoding of ["utf-8", "euc-kr"]) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {}
  }
  throw new Unreadable("글자 인코딩을 알 수 없습니다");
}

export function parseCsv(text) {
  const separator = text.split("\t").length > text.split(",").length ? "\t" : ",";
  const rows = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (letter === '"' && cell === "") {
      quoted = true;
    } else if (letter === separator || letter === "\n") {
      rows.at(-1).push(cell);
      cell = "";
      if (letter === "\n") rows.push([]);
    } else {
      cell += letter;
    }
  }
  rows.at(-1).push(cell);
  return rows.map((row) => row.map(clean));
}

function sheetCell(cell, XLSX) {
  if (!cell || cell.v == null || cell.t === "e") return "";
  if (cell.t !== "n") return clean(cell.v);
  if (cell.z && XLSX.SSF.is_date(cell.z)) {
    const { y, m, d, H, M } = XLSX.SSF.parse_date_code(cell.v);
    const two = (n) => String(n).padStart(2, "0");
    return `${y}-${two(m)}-${two(d)}` + (H || M ? ` ${two(H)}:${two(M)}` : "");
  }
  const text = String(cell.v);
  return text.includes("e") ? cell.v.toFixed(12).replace(/\.?0+$/, "") : text;
}

export function readSheets(bytes, XLSX) {
  let book;
  try {
    book = XLSX.read(bytes, { cellNF: true, dense: true });
  } catch (error) {
    if (/password|encrypt/i.test(error.message)) throw new Unreadable("암호가 걸린 엑셀입니다. 암호를 푼 파일로 다시 저장해 주세요");
    throw new Unreadable("엑셀 파일을 읽지 못했습니다");
  }
  return book.SheetNames.map((name) =>
    Array.from(book.Sheets[name]["!data"] ?? [], (row) => Array.from(row ?? [], (cell) => sheetCell(cell, XLSX))),
  );
}

export async function readPdf(bytes, pdfjs, askPassword, cMapUrl) {
  const task = pdfjs.getDocument({ data: bytes, cMapUrl, cMapPacked: true, isEvalSupported: false });
  let cancelled = false;
  task.onPassword = async (submit, reason) => {
    const password = await askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    if (password === null) {
      cancelled = true;
      task.destroy();
    } else {
      submit(password);
    }
  };
  let pdf;
  try {
    pdf = await task.promise;
  } catch {
    throw new Unreadable(cancelled ? "비밀번호를 입력하지 않아 건너뛰었습니다" : "PDF를 열지 못했습니다");
  }
  try {
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      pages.push(
        upright(
          items.map(({ str, transform: [a, b, c, d, x, y], width, height }) => ({
            text: str,
            x,
            y,
            width,
            height: height || Math.hypot(c, d),
            turn: (Math.round(Math.atan2(b, a) / (Math.PI / 2)) + 4) % 4,
          })),
        ),
      );
    }
    const rows = layoutPages(pages);
    if (!rows.length) throw new Unreadable("글자가 없는 PDF입니다(스캔 이미지). 엑셀로 받을 수 있는지 확인하세요");
    return rows;
  } finally {
    task.destroy();
  }
}

export async function readFile(file, { XLSX, loadPdfjs, askPassword, cMapUrl }) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  switch (file.name.split(".").pop().toLowerCase()) {
    case "csv":
    case "tsv":
      return [parseCsv(readText(bytes))];
    case "xlsx":
    case "xls":
      return readSheets(bytes, XLSX);
    case "pdf":
      return [await readPdf(bytes, await loadPdfjs(), askPassword, cMapUrl)];
    default:
      throw new Unreadable("xlsx, xls, csv, pdf만 읽을 수 있습니다");
  }
}
