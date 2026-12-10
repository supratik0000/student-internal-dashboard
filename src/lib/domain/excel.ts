import "server-only";
import ExcelJS from "exceljs";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DATE_FORMAT = "dd-mm-yyyy";

// A bigger list should be split into several files.
export const MAX_IMPORT_ROWS = 5000;
// How far down the template the dropdowns reach.
const TEMPLATE_ROWS = 1000;

export type CellValue = ExcelJS.CellValue;
export type Workbook = ExcelJS.Workbook;

// Thrown with a message that is safe to show on screen.
export class ExcelError extends Error {}

export function newWorkbook() {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  return workbook;
}

function styleHeader(sheet: ExcelJS.Worksheet) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
  header.alignment = { vertical: "middle" };
}

// ---------------------------------------------------------------- exports

export type ExportColumn = { header: string; width?: number; date?: boolean };
export type ExportCell = string | number | Date | null | undefined;

// Date-only values become real Excel dates, so they sort and filter properly.
export function excelDate(value: string | null | undefined) {
  return value ? new Date(`${value}T00:00:00Z`) : null;
}

export function addTable(workbook: Workbook, name: string, columns: ExportColumn[], rows: ExportCell[][]) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map((c) => ({
    header: c.header,
    width: c.width ?? 18,
    style: c.date ? { numFmt: DATE_FORMAT } : {},
  }));
  styleHeader(sheet);
  sheet.addRows(rows);
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return sheet;
}

export async function excelResponse(workbook: Workbook, fileName: string) {
  return new Response(new Uint8Array(await workbook.xlsx.writeBuffer()), {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// The workbook as a link the browser can save, for a file that must never be stored.
export async function excelDataUri(workbook: Workbook) {
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  return `data:${XLSX_TYPE};base64,${bytes.toString("base64")}`;
}

// ---------------------------------------------------------------- templates

export type ImportColumn = {
  key: string;
  header: string;
  required?: boolean;
  // Other headings accepted on upload, such as "Phone" for "Mobile".
  aliases?: string[];
  options?: string[];
  // Fills the dropdown from a list of names added to the template, such as branches.
  listName?: string;
  help: string;
  example: string;
  width?: number;
};

type TemplateList = { name: string; values: string[] };

function dropdown(sheet: ExcelJS.Worksheet, column: number, formula: string, header: string) {
  for (let row = 2; row <= TEMPLATE_ROWS + 1; row++) {
    sheet.getCell(row, column).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [formula],
      showErrorMessage: true,
      errorTitle: header,
      error: `Pick a value from the ${header} list.`,
    };
  }
}

// Builds a template: the sheet to fill in, a sheet explaining each column, and the
// branch and batch names when the template uses them.
export function addTemplate(
  workbook: Workbook,
  sheetName: string,
  columns: ImportColumn[],
  notes: string[],
  lists: TemplateList[] = [],
) {
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] });
  // Text format stops Excel turning a mobile number or a date into something else.
  sheet.columns = columns.map((c) => ({
    header: c.required ? `${c.header} *` : c.header,
    width: c.width ?? 18,
    style: { numFmt: "@" },
  }));
  styleHeader(sheet);

  const guide = workbook.addWorksheet("How to fill");
  guide.columns = [{ width: 24 }, { width: 12 }, { width: 70 }, { width: 24 }];
  notes.forEach((note) => guide.addRow([note]));
  guide.addRow([]);
  const heading = guide.addRow(["Column", "Required", "What to enter", "Example"]);
  heading.font = { bold: true };
  columns.forEach((c) => guide.addRow([c.header, c.required ? "Yes" : "No", c.help, c.example]));

  columns.forEach((c, i) => {
    if (c.options) dropdown(sheet, i + 1, `"${c.options.join(",")}"`, c.header);
  });

  const filled = lists.filter((list) => list.values.length);
  if (!filled.length) return;
  const listSheet = workbook.addWorksheet("Lists");
  filled.forEach((list, i) => {
    const column = listSheet.getColumn(i + 1);
    column.width = 30;
    column.values = [list.name, ...list.values];
    const letter = column.letter;
    const position = columns.findIndex((c) => c.listName === list.name);
    if (position >= 0) {
      dropdown(sheet, position + 1, `Lists!$${letter}$2:$${letter}$${list.values.length + 1}`, columns[position].header);
    }
  });
  listSheet.getRow(1).font = { bold: true };
}

// ---------------------------------------------------------------- reading uploads

export type SheetRow = { row: number; cells: Record<string, CellValue> };

function headerKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// A cell as plain text, whatever Excel stored it as.
export function cellText(value: CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((part) => part.text).join("").trim();
    if ("result" in value) return cellText((value.result ?? null) as CellValue);
    // A link, such as an email address that Excel turned into one.
    if ("text" in value) return cellText(value.text as CellValue);
    return "";
  }
  return String(value).trim();
}

function isoDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real && year >= 1900 && year <= 2100 ? date.toISOString().slice(0, 10) : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Reads a date as YYYY-MM-DD. Undefined means the cell is empty and null means it
// can't be understood. Numbers are read day first, as they are written in India, and
// a two-digit year is refused because 01-02-98 could be 1998 or 2098.
export function cellDate(value: CellValue): string | null | undefined {
  const raw = typeof value === "object" && value !== null && "result" in value ? ((value.result ?? null) as CellValue) : value;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  // A date cell Excel stored as its day number.
  if (typeof raw === "number") {
    if (raw < 10000 || raw > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(raw) * 86_400_000).toISOString().slice(0, 10);
  }

  const text = cellText(raw);
  if (!text) return undefined;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (m) return isoDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  if (m) return isoDate(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})[-/. ]+([a-z]{3,9})[-/., ]+(\d{4})$/i.exec(text);
  if (m) {
    const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    return month >= 0 ? isoDate(Number(m[3]), month + 1, Number(m[1])) : null;
  }
  return null;
}

// Reads whole rupees from "5,000", "Rs. 5000" or "5000/-". Undefined means the cell is
// empty and null means it isn't a whole, non-negative amount.
export function cellRupees(value: CellValue): number | null | undefined {
  const text = cellText(value)
    .replace(/[₹,\s]/g, "")
    .replace(/^(rs\.?|inr)/i, "")
    .replace(/\/-$/, "");
  if (!text) return undefined;
  const amount = Number(text);
  return Number.isInteger(amount) && amount >= 0 && amount <= 10_000_000 ? amount : null;
}

function isExcelFile(bytes: ArrayBuffer) {
  // Excel files are zip archives. An old .xls or a CSV fails this check.
  return Buffer.from(bytes.slice(0, 4)).toString("hex") === "504b0304";
}

// Reads the rows of an uploaded template. Columns can be in any order, and blank rows
// and columns the template doesn't have are left out.
export async function readImportSheet(bytes: ArrayBuffer, sheetName: string, columns: ImportColumn[]) {
  if (!isExcelFile(bytes)) throw new ExcelError("Please choose an Excel file saved as .xlsx.");

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes);
  } catch {
    throw new ExcelError("This file could not be read. Open it in Excel, save it as .xlsx and try again.");
  }
  const sheet = workbook.getWorksheet(sheetName) ?? workbook.worksheets[0];
  if (!sheet) throw new ExcelError("This file has no sheets to read.");
  if (sheet.actualRowCount - 1 > MAX_IMPORT_ROWS) {
    throw new ExcelError(`This file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files and import them one at a time.`);
  }

  const known = new Map<string, string>();
  for (const column of columns) {
    for (const name of [column.header, ...(column.aliases ?? [])]) known.set(headerKey(name), column.key);
  }

  const positions = new Map<string, number>();
  const ignored: string[] = [];
  sheet.getRow(1).eachCell((cell, column) => {
    const header = cellText(cell.value);
    const key = known.get(headerKey(header));
    if (key && !positions.has(key)) positions.set(key, column);
    else if (header) ignored.push(header);
  });

  const missing = columns.filter((c) => c.required && !positions.has(c.key)).map((c) => c.header);
  if (missing.length) {
    throw new ExcelError(`This file has no ${missing.join(", ")} column. Download the template and copy your rows into it.`);
  }

  const rows: SheetRow[] = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const cells: SheetRow["cells"] = {};
    for (const [key, column] of positions) cells[key] = row.getCell(column).value;
    if (Object.values(cells).some((value) => cellText(value))) rows.push({ row: number, cells });
  });
  return { rows, ignored };
}
