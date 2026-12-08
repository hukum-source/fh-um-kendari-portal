// Minimal OOXML workbook. Inline strings preserve leading zeroes in NIM and
// prevent spreadsheet programs from interpreting submitted text as formulas.
export function escapeText(s: string) {
  return Array.from(s)
    .filter((c) => c === "\n" || c === "\r" || c === "\t" || c.charCodeAt(0) >= 32)
    .join("")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
const encoder = new TextEncoder();
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let b = 0; b < 8; b++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
function zip(files: Record<string, string>) {
  const body: Uint8Array[] = [],
    directory: Uint8Array[] = [];
  let offset = 0,
    size = 0;
  const u16 = (n: number) => [n & 255, (n >>> 8) & 255];
  const u32 = (n: number) => [...u16(n), ...u16(n >>> 16)];
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path),
      bytes = encoder.encode(text);
    let crc = -1;
    for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 255] ?? 0) ^ (crc >>> 8);
    const meta = [
      ...u16(20),
      0,
      0,
      0,
      0,
      0,
      0,
      33,
      0,
      ...u32(~crc),
      ...u32(bytes.length),
      ...u32(bytes.length),
      ...u16(name.length),
      0,
      0,
    ];
    const local = new Uint8Array([80, 75, 3, 4, ...meta, ...name]);
    const entry = new Uint8Array([
      80,
      75,
      1,
      2,
      20,
      0,
      ...meta,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      ...u32(offset),
      ...name,
    ]);
    body.push(local, bytes);
    directory.push(entry);
    offset += local.length + bytes.length;
    size += entry.length;
  }
  const count = u16(directory.length);
  const end = new Uint8Array([
    80,
    75,
    5,
    6,
    0,
    0,
    0,
    0,
    ...count,
    ...count,
    ...u32(size),
    ...u32(offset),
    0,
    0,
  ]);
  const result = new Uint8Array(offset + size + end.length);
  let pos = 0;
  for (const part of [...body, ...directory, end]) {
    result.set(part, pos);
    pos += part.length;
  }
  return result;
}
const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
/** Bounded content-based widths keep numeric columns compact and long answers readable. */
export function reportColumnWidths(headers: readonly string[], rows: readonly (readonly string[])[]) {
  return headers.map((header, index) => {
    const values = [header, ...rows.map((row) => row[index] ?? "")];
    const longest = Math.max(...values.map((v) => Math.max(...v.split(/\r?\n/).map((line) => line.length), 0)), 0);
    if (/^no\.?$/i.test(header.trim())) return Math.max(4, Math.min(8, longest + 2));
    return Math.max(10, Math.min(58, longest + 3));
  });
}
export function workbook(groups: { name: string; headers: string[]; rows: string[][] }[]) {
  const files: Record<string, string> = {};
  let sheets = "",
    links = "",
    types = "";
  groups.forEach((g, i) => {
    const id = i + 1,
      path = "worksheets/sheet" + id + ".xml";
    sheets +=
      '<sheet name="' +
      escapeText(g.name.slice(0, 31)) +
      '" sheetId="' +
      id +
      '" r:id="r' +
      id +
      '"/>';
    links += '<Relationship Id="r' + id + '" Type="' + rel + '/worksheet" Target="' + path + '"/>';
    types += '<Override PartName="/xl/' + path + '" ContentType="' + mime + 'worksheet+xml"/>';
    const widths = reportColumnWidths(g.headers, g.rows);
    const cols = g.headers
      .map(
        (_, j) =>
          '<col min="' +
          (j + 1) +
          '" max="' +
          (j + 1) +
          '" customWidth="1" width="' +
          (widths[j] ?? 10) +
          '"/>',
      )
      .join("");
    const rows = [g.headers, ...g.rows]
      .map(
        (row, j) =>
          '<row r="' +
          (j + 1) +
          '">' +
          row
            .map(
              (v) =>
                '<c t="inlineStr" s="' +
                (j ? 0 : 1) +
                '"><is><t xml:space="preserve">' +
                escapeText(v) +
                "</t></is></c>",
            )
            .join("") +
          "</row>",
      )
      .join("");
    files["xl/" + path] =
      '<worksheet xmlns="' +
      ns +
      '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
      cols +
      "</cols><sheetData>" +
      rows +
      '</sheetData><autoFilter ref="A1:' +
      String.fromCharCode(64 + g.headers.length) +
      (g.rows.length + 1) +
      '"/></worksheet>';
  });
  files["_rels/.rels"] =
    '<Relationships xmlns="' +
    pkg +
    '"><Relationship Id="root" Type="' +
    rel +
    '/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files["xl/workbook.xml"] =
    '<workbook xmlns="' + ns + '" xmlns:r="' + rel + '"><sheets>' + sheets + "</sheets></workbook>";
  files["xl/_rels/workbook.xml.rels"] =
    '<Relationships xmlns="' +
    pkg +
    '">' +
    links +
    '<Relationship Id="styles" Type="' +
    rel +
    '/styles" Target="styles.xml"/></Relationships>';
  files["xl/styles.xml"] =
    '<styleSheet xmlns="' +
    ns +
    '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF8B0000"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  files["[Content_Types].xml"] =
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="' +
    mime +
    'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' +
    mime +
    'styles+xml"/>' +
    types +
    "</Types>";
  return zip(files);
}
