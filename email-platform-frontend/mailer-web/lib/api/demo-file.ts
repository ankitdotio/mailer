/**
 * DEMO ONLY: reads an uploaded CSV or .xlsx in the browser so demo mode can
 * walk through the import wizard with a real file. In production the API
 * parses the upload (POST /v1/orgs/:org/imports); nothing here runs.
 *
 * Dependency-free: CSV per RFC 4180 with delimiter detection, and .xlsx via
 * the browser's DecompressionStream to read the zip, first sheet only.
 */

import { readZip } from "@/lib/zip";

export interface ParsedSheet {
  rows: string[][];
  sheetName?: string;
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n/) === -1 ? undefined : src.search(/\r?\n/));
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== "")).map((r) => r.map((c) => c.trim()));
}

/* ---------------- xlsx ---------------- */

const els = (doc: Document | Element, tag: string) => Array.from(doc.getElementsByTagNameNS("*", tag));

function colIndex(ref: string) {
  const letters = ref.replace(/[0-9]/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function parseXlsx(buf: ArrayBuffer): Promise<ParsedSheet> {
  const raw = await readZip(buf, (n) => n === "xl/workbook.xml" || n === "xl/_rels/workbook.xml.rels" || n === "xl/sharedStrings.xml" || n.startsWith("xl/worksheets/sheet"));
  const dec = new TextDecoder();
  const files = new Map([...raw].map(([k, v]) => [k, dec.decode(v)]));
  const xml = (s?: string) => (s ? new DOMParser().parseFromString(s, "application/xml") : null);
  const wb = xml(files.get("xl/workbook.xml"));
  const rels = xml(files.get("xl/_rels/workbook.xml.rels"));
  const first = wb ? els(wb, "sheet")[0] : undefined;
  const rid = first?.getAttribute("r:id") ?? first?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  const target = rels && rid ? els(rels, "Relationship").find((r) => r.getAttribute("Id") === rid)?.getAttribute("Target") : undefined;
  const path = target ? `xl/${target.replace(/^\/?xl\//, "")}` : "xl/worksheets/sheet1.xml";
  const sheet = xml(files.get(path) ?? files.get("xl/worksheets/sheet1.xml"));
  if (!sheet) throw new Error("no worksheet");
  const shared = xml(files.get("xl/sharedStrings.xml"));
  const strings = shared ? els(shared, "si").map((si) => els(si, "t").map((t) => t.textContent ?? "").join("")) : [];
  const rows: string[][] = [];
  for (const r of els(sheet, "row")) {
    const row: string[] = [];
    for (const c of els(r, "c")) {
      const idx = colIndex(c.getAttribute("r") ?? "A1");
      const t = c.getAttribute("t");
      const v = els(c, "v")[0]?.textContent ?? "";
      const val = t === "s" ? strings[Number(v)] ?? "" : t === "inlineStr" ? els(c, "t").map((x) => x.textContent ?? "").join("") : t === "b" ? (v === "1" ? "TRUE" : "FALSE") : v;
      while (row.length < idx) row.push("");
      row[idx] = val.trim();
    }
    if (row.some((x) => x !== "")) rows.push(row);
  }
  const width = Math.max(0, ...rows.map((r) => r.length));
  return { rows: rows.map((r) => [...r, ...Array(width - r.length).fill("")]), sheetName: first?.getAttribute("name") ?? undefined };
}

export async function parseUpload(file: File): Promise<ParsedSheet & { format: "csv" | "xlsx" }> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx")) return { ...(await parseXlsx(await file.arrayBuffer())), format: "xlsx" };
  const rows = parseCsv(await file.text());
  const width = Math.max(0, ...rows.map((r) => r.length));
  return { rows: rows.map((r) => [...r, ...Array(width - r.length).fill("")]), format: "csv" };
}
