/**
 * Planilha .xlsx de verdade (várias abas, R$, datas, filtro e cabeçalho fixo), sem
 * biblioteca pesada: o arquivo é um zip de XMLs, montado aqui e compactado com o fflate.
 */
export type XCell = string | number | null | undefined | { date: string } | { money: number | null };
export type XCol = { h: string; w?: number; kind?: "text" | "money" | "date" | "int" };
export type XSheet = {
  name: string;
  title?: string;
  subtitle?: string;
  cols: XCol[];
  rows: XCell[][];
  total?: XCell[];
  notes?: string[];
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  // remove caracteres de controle que o Excel recusa
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

const colName = (i: number) => {
  let s = "", n = i + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
};

const serial = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
};

// Estilos (índices de cellXfs abaixo)
const S = { text: 0, head: 1, money: 2, date: 3, totalText: 4, totalMoney: 5, title: 6, sub: 7, int: 8, note: 9 } as const;

function cell(ref: string, v: XCell, kind: XCol["kind"], total = false): string {
  if (v == null || v === "") return "";
  if (typeof v === "object" && "date" in v) return v.date ? `<c r="${ref}" s="${S.date}"><v>${serial(v.date)}</v></c>` : "";
  if (typeof v === "object" && "money" in v) return v.money == null ? "" : `<c r="${ref}" s="${total ? S.totalMoney : S.money}"><v>${Number(v.money)}</v></c>`;
  if (typeof v === "number") {
    const s = kind === "money" ? (total ? S.totalMoney : S.money) : kind === "int" ? S.int : total ? S.totalText : S.text;
    return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr" s="${total ? S.totalText : S.text}"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
}

function sheetXml(sh: XSheet) {
  const rows: string[] = [];
  let r = 1;
  const line = (inner: string, ht?: number) => { rows.push(`<row r="${r}"${ht ? ` ht="${ht}" customHeight="1"` : ""}>${inner}</row>`); r++; };
  if (sh.title) line(`<c r="A${r}" t="inlineStr" s="${S.title}"><is><t>${esc(sh.title)}</t></is></c>`, 22);
  if (sh.subtitle) line(`<c r="A${r}" t="inlineStr" s="${S.sub}"><is><t>${esc(sh.subtitle)}</t></is></c>`);
  if (sh.title || sh.subtitle) line("");
  const headRow = r;
  line(sh.cols.map((c, i) => `<c r="${colName(i)}${r}" t="inlineStr" s="${S.head}"><is><t>${esc(c.h)}</t></is></c>`).join(""), 20);
  for (const row of sh.rows) line(row.map((v, i) => cell(`${colName(i)}${r}`, v, sh.cols[i]?.kind)).join(""));
  const lastData = r - 1;
  if (sh.total) line(sh.total.map((v, i) => cell(`${colName(i)}${r}`, v, sh.cols[i]?.kind, true) || `<c r="${colName(i)}${r}" s="${S.totalText}"/>`).join(""));
  if (sh.notes?.length) {
    line("");
    for (const n of sh.notes) line(`<c r="A${r}" t="inlineStr" s="${S.note}"><is><t xml:space="preserve">${esc(n)}</t></is></c>`);
  }
  const lastCol = colName(Math.max(0, sh.cols.length - 1));
  const cols = sh.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w ?? 14}" customWidth="1"/>`).join("");
  const filter = sh.rows.length ? `<autoFilter ref="A${headRow}:${lastCol}${lastData}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${headRow}" topLeftCell="A${headRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="16"/>
<cols>${cols}</cols>
<sheetData>${rows.join("")}</sheetData>
${filter}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00;[Red]-&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="5">
<font><sz val="10"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="10"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="14"/><color rgb="FF1C1915"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="9"/><color rgb="FF6E665C"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1C1915"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF8F1DE"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top style="thin"><color rgb="FFC69C38"/></top><bottom/><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" horizontal="left"/></xf>
<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export async function buildXlsx(sheets: XSheet[]): Promise<Blob> {
  const { zipSync, strToU8 } = await import("fflate");
  const safeName = (n: string, i: number) => esc(n.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || `Aba ${i + 1}`);
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("\n")}
</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${sheets.map((s, i) => `<sheet name="${safeName(s.name, i)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>
</workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("\n")}
<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`),
    "xl/styles.xml": strToU8(STYLES),
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s)); });
  const zip = zipSync(files, { level: 6 });
  return new Blob([zip as unknown as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
