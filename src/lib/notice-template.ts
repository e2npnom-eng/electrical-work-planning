import JSZip from "jszip";
import { isTime, signerLines, thaiDate, thaiDateFull, thaiTime } from "./notice";

/**
 * แม่แบบประกาศที่แอดมินอัปโหลดเอง (ไฟล์ .docx ที่ใส่ {{ชื่อช่อง}} ไว้ตรงจุดที่ต้องเปลี่ยน)
 *
 *  {{ชื่อ}}                ช่องกรอกข้อความ
 *  {{ชื่อ|วันที่}}          วันที่ เช่น 5 ธันวาคม 2569      (ชื่อที่ขึ้นต้นด้วย "วันที่" ใช้แบบนี้อัตโนมัติ)
 *  {{ชื่อ|วันที่เต็ม}}      วันพฤหัสบดี ที่ 5 ธันวาคม 2569
 *  {{ชื่อ|เวลา}}           เวลา เช่น 09.00                 (ชื่อที่ขึ้นต้นด้วย "เวลา" ใช้แบบนี้อัตโนมัติ)
 *  {{#ชื่อ}} … {{/ชื่อ}}    วนซ้ำย่อหน้าที่อยู่ระหว่างสองบรรทัดนี้ (แต่ละบรรทัดต้องอยู่ในย่อหน้าของตัวเอง)
 *  {{.}}                   ภายในลูป = ข้อความทีละบรรทัด (ช่องกรอกแบบหลายบรรทัด)
 *  {{ผู้ลงนาม}} {{ชื่อผู้ลงนาม}} {{ตำแหน่งผู้ลงนาม}}   เติมจากรายชื่อผู้ลงนาม
 */
export type TType = "text" | "date" | "datefull" | "time";
export type TField = { kind: "field"; name: string; type: TType };
export type TLoop = { kind: "loop"; name: string; nodes: TNode[]; lines: boolean };
export type TNode = TField | TLoop;
export type Schema = { nodes: TNode[]; signer: boolean; errors: string[] };
export type Row = { [k: string]: string | Row[] };
export type Signer1 = { name: string; position: string };

export const SIGNER_FULL = "ผู้ลงนาม", SIGNER_NAME = "ชื่อผู้ลงนาม", SIGNER_POS = "ตำแหน่งผู้ลงนาม";
const RESERVED = new Set([SIGNER_FULL, SIGNER_NAME, SIGNER_POS]);
const MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const dec = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const enc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const PARA = /(<w:p(?: [^>]*)?>[\s\S]*?<\/w:p>|<w:p\/>)/;
const RUN = /<w:r(?: [^>]*)?>[\s\S]*?<\/w:r>/g;
const TEXTRUN = /^(<w:r(?: [^>]*)?>)(<w:rPr>[\s\S]*?<\/w:rPr>)?((?:<w:t(?: [^>]*)?>[^<]*<\/w:t>)+)<\/w:r>$/;
const TOKEN = /\{\{\s*([^{}]*?)\s*\}\}/g;

const split = (xml: string) => xml.split(PARA);
const isPara = (s: string) => s.startsWith("<w:p") && /^<w:p[ >\/]/.test(s);
const paraText = (p: string) => dec((p.match(/<w:t(?: [^>]*)?>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]*>/g, "")).join(""));
const marker = (p: string): { open: boolean; name: string } | null => {
  const m = paraText(p).trim().match(/^\{\{\s*([#/])\s*([^{}]+?)\s*\}\}$/);
  return m ? { open: m[1] === "#", name: m[2].trim() } : null;
};

/** รวมช่อง {{…}} ที่ Word แตกเป็นหลาย run ให้อยู่ใน run เดียว */
function mergeTokens(p: string): string {
  const runs: { start: number; end: number; str: string; m: RegExpMatchArray | null }[] = [];
  for (const m of p.matchAll(RUN)) runs.push({ start: m.index!, end: m.index! + m[0].length, str: m[0], m: m[0].match(TEXTRUN) });
  const reps: { start: number; end: number; text: string }[] = [];
  for (let g = 0; g < runs.length;) {
    if (!runs[g].m) { g++; continue; }
    let h = g; while (h + 1 < runs.length && runs[h + 1].m) h++;
    const grp = runs.slice(g, h + 1);
    const texts = grp.map(r => dec((r.m![3].match(/<w:t(?: [^>]*)?>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]*>/g, "")).join("")));
    const owner: number[] = []; const chars: string[] = [];
    texts.forEach((t, i) => { for (const c of t) { owner.push(i); chars.push(c); } });
    const all = chars.join("");
    let changed = false;
    for (const m of all.matchAll(/\{\{[^{}]*\}\}/g)) {
      // ตำแหน่งเป็นหน่วย code unit เหมือน chars? ใช้ Array.from ให้ตรงกัน
      const s = [...all.slice(0, m.index!)].length, e = s + [...m[0]].length;
      const first = owner[s];
      for (let k = s; k < e; k++) if (owner[k] !== first) { owner[k] = first; changed = true; }
    }
    if (changed) {
      grp.forEach((r, i) => {
        const t = chars.filter((_, k) => owner[k] === i).join("");
        if (t === texts[i]) return;
        const body = t ? `<w:t xml:space="preserve">${enc(t)}</w:t>` : "";
        reps.push({ start: r.start, end: r.end, text: t ? `${r.m![1]}${r.m![2] ?? ""}${body}</w:r>` : "" });
      });
    }
    g = h + 1;
  }
  let out = p;
  for (const r of reps.sort((a, b) => b.start - a.start)) out = out.slice(0, r.start) + r.text + out.slice(r.end);
  return out;
}
const normalize = (xml: string) => split(xml).map(s => (isPara(s) ? mergeTokens(s) : s)).join("");

const inferType = (name: string): TType => (name.startsWith("วันที่") ? "date" : name.startsWith("เวลา") ? "time" : "text");
function parseToken(raw: string): { name: string; type: TType } {
  const [n, t] = raw.split("|").map(x => x.trim());
  const type: TType = t === "วันที่" ? "date" : t === "วันที่เต็ม" ? "datefull" : t === "เวลา" ? "time" : t === "ข้อความ" ? "text" : inferType(n);
  return { name: n, type };
}

export function analyzeXml(parts: string[]): Schema {
  const errors: string[] = [];
  const root: TLoop = { kind: "loop", name: "", nodes: [], lines: false };
  const stack: TLoop[] = [root];
  let signer = false; let any = false;
  for (const xml of parts) for (const it of split(normalize(xml))) {
    if (!isPara(it)) continue;
    const mk = marker(it);
    const top = stack[stack.length - 1];
    if (mk) {
      any = true;
      if (mk.open) {
        let n = top.nodes.find((x): x is TLoop => x.kind === "loop" && x.name === mk.name);
        if (!n) { n = { kind: "loop", name: mk.name, nodes: [], lines: false }; top.nodes.push(n); }
        stack.push(n);
      } else if (top.name === mk.name && stack.length > 1) stack.pop();
      else errors.push(`{{/${mk.name}}} ปิดไม่ตรงกับ {{#${top.name || "…"}}}`);
      continue;
    }
    for (const m of paraText(it).matchAll(TOKEN)) {
      any = true;
      const raw = m[1];
      if (raw.startsWith("#") || raw.startsWith("/")) { errors.push(`{{${raw}}} ต้องอยู่ในย่อหน้าของตัวเองเพียงอย่างเดียว`); continue; }
      if (raw === ".") { if (stack.length === 1) errors.push("{{.}} ใช้ได้เฉพาะภายใน {{#…}} … {{/…}}"); else top.lines = true; continue; }
      const f = parseToken(raw);
      if (!f.name) { errors.push("พบ {{ }} ที่ไม่มีชื่อช่อง"); continue; }
      if (RESERVED.has(f.name)) { signer = true; continue; }
      if (!top.nodes.some(x => x.kind === "field" && x.name === f.name)) top.nodes.push({ kind: "field", name: f.name, type: f.type });
    }
  }
  if (stack.length > 1) errors.push(`{{#${stack[stack.length - 1].name}}} ไม่มี {{/${stack[stack.length - 1].name}}} ปิด`);
  const walk = (ns: TNode[]) => ns.forEach(n => {
    if (n.kind !== "loop") return;
    if (n.lines && n.nodes.length) errors.push(`ลูป “${n.name}” ใช้ {{.}} ปนกับช่องอื่นไม่ได้`);
    walk(n.nodes);
  });
  walk(root.nodes);
  if (!any) errors.push("ไม่พบช่อง {{…}} ในไฟล์ — พิมพ์ {{ชื่อช่อง}} ตรงจุดที่ต้องการให้เปลี่ยนแล้วบันทึกไฟล์ใหม่");
  return { nodes: root.nodes, signer, errors };
}

const lookup = (chain: Row[], name: string) => { for (const r of chain) if (name in r) return r[name]; return undefined; };

function fmt(type: TType, v: string): string {
  if (type === "date") return v ? thaiDate(v) : "";
  if (type === "datefull") return v ? thaiDateFull(v) : "";
  if (type === "time") return isTime(v) ? thaiTime(v) : v;
  return v;
}

function fillParagraph(p: string, chain: Row[], sg: Signer1): string {
  return p.replace(/(<w:t(?: [^>]*)?>)([^<]*)(<\/w:t>)/g, (whole, _o: string, txt: string) => {
    const s = dec(txt);
    if (!s.includes("{{")) return whole;
    const out = s.replace(TOKEN, (_m, raw: string) => {
      if (raw === ".") { const v = lookup(chain, "."); return typeof v === "string" ? v : ""; }
      const f = parseToken(raw);
      if (f.name === SIGNER_FULL) return signerLines(sg).name;
      if (f.name === SIGNER_NAME) return sg.name;
      if (f.name === SIGNER_POS) return signerLines(sg).position.join("\n");
      const v = lookup(chain, f.name);
      return typeof v === "string" ? fmt(f.type, v.trim()) : "";
    });
    return out.split(/\r?\n/).map(l => `<w:t xml:space="preserve">${enc(l)}</w:t>`).join("<w:br/>");
  });
}

function render(items: string[], chain: Row[], sg: Signer1): string {
  let out = "";
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!isPara(it)) { out += it; continue; }
    const mk = marker(it);
    if (!mk) { out += fillParagraph(it, chain, sg); continue; }
    if (!mk.open) continue;
    let depth = 1, j = i + 1;
    for (; j < items.length; j++) {
      if (!isPara(items[j])) continue;
      const m2 = marker(items[j]); if (!m2) continue;
      depth += m2.open ? 1 : -1; if (!depth) break;
    }
    const inner = items.slice(i + 1, j);
    const v = lookup(chain, mk.name);
    const rows: Row[] = typeof v === "string" ? v.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(s => ({ ".": s })) : Array.isArray(v) ? v : [];
    for (const r of rows) out += render(inner, [r, ...chain], sg);
    i = j;
  }
  return out;
}

const partNames = (zip: JSZip) => Object.keys(zip.files).filter(n => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n));

export async function analyzeTemplate(bytes: ArrayBuffer): Promise<Schema> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(bytes); } catch { return { nodes: [], signer: false, errors: ["ไฟล์นี้ไม่ใช่ไฟล์ Word (.docx)"] }; }
  if (!zip.file("word/document.xml")) return { nodes: [], signer: false, errors: ["ไฟล์นี้ไม่ใช่ไฟล์ Word (.docx)"] };
  const xmls = await Promise.all(partNames(zip).map(n => zip.file(n)!.async("string")));
  return analyzeXml(xmls);
}

export async function buildFromTemplate(bytes: ArrayBuffer, values: Row, sg: Signer1): Promise<Blob> {
  const zip = await JSZip.loadAsync(bytes);
  for (const n of partNames(zip)) {
    const xml = normalize(await zip.file(n)!.async("string"));
    zip.file(n, render(split(xml), [values], sg));
  }
  return zip.generateAsync({ type: "blob", mimeType: MIME, compression: "DEFLATE" });
}

export type FieldSetting = { required?: boolean; default?: string; hint?: string };
export type TemplateSettings = { fields?: Record<string, FieldSetting> };

/** ค่าเริ่มต้นของแต่ละช่อง (prefill = ค่าที่รู้จากแผนงาน เช่น { "พื้นที่": "...", "วันที่ดับไฟ": "2026-12-18" }) */
export function emptyRow(nodes: TNode[], prefill: Record<string, string>, today: string, st: TemplateSettings = {}): Row {
  const r: Row = {};
  for (const n of nodes) {
    if (n.kind === "field") r[n.name] = prefill[n.name] ?? st.fields?.[n.name]?.default ?? (n.type === "date" || n.type === "datefull" ? today : "");
    else r[n.name] = n.lines ? (st.fields?.[n.name]?.default ?? "") : [emptyRow(n.nodes, prefill, today, st)];
  }
  return r;
}

export function missing(nodes: TNode[], v: Row, st: TemplateSettings = {}, path = ""): string {
  for (const n of nodes) {
    const req = st.fields?.[n.name]?.required !== false;
    if (n.kind === "field") {
      const x = v[n.name]; const s = typeof x === "string" ? x.trim() : "";
      if (!s) { if (req) return `${path}กรุณากรอก “${n.name}”`; continue; }
      if (n.type === "time" && !isTime(s)) return `${path}“${n.name}” ต้องเป็นรูปแบบ 09:00`;
    } else if (n.lines) {
      if (req && !String(v[n.name] ?? "").trim()) return `${path}กรุณากรอก “${n.name}”`;
    } else {
      const rows = Array.isArray(v[n.name]) ? (v[n.name] as Row[]) : [];
      if (!rows.length) { if (req) return `${path}ต้องมี “${n.name}” อย่างน้อย 1 รายการ`; continue; }
      for (const [i, r] of rows.entries()) { const e = missing(n.nodes, r, st, `${n.name} ${i + 1}: `); if (e) return e; }
    }
  }
  return "";
}

/* ---------------- แก้เนื้อหาแบบฟอร์มในแอป ---------------- */
export type Piece =
  | { kind: "text"; idx: number; text: string; bold: boolean; underline: boolean }
  | { kind: "tab" | "br" | "img" };
export type ParaView = { item: number; pieces: Piece[]; marker: { open: boolean; name: string } | null };

const T_ANY = /<w:t(?: [^>]*)?>[^<]*<\/w:t>|<w:tab\/>|<w:br(?: [^>]*)?\/>|<w:drawing[\s\S]*?<\/w:drawing>|<w:pict[\s\S]*?<\/w:pict>/g;

export const openDoc = (xml: string): string[] => split(normalize(xml));
export const joinDoc = (items: string[]) => items.join("");

export function viewParas(items: string[]): ParaView[] {
  const out: ParaView[] = [];
  items.forEach((it, item) => {
    if (!isPara(it)) return;
    const runs = [...it.matchAll(RUN)].map(m => ({ s: m.index!, e: m.index! + m[0].length, x: m[0] }));
    const pieces: Piece[] = []; let ti = 0;
    for (const m of it.matchAll(T_ANY)) {
      const t = m[0];
      if (t.startsWith("<w:tab")) pieces.push({ kind: "tab" });
      else if (t.startsWith("<w:br")) pieces.push({ kind: "br" });
      else if (t.startsWith("<w:drawing") || t.startsWith("<w:pict")) pieces.push({ kind: "img" });
      else {
        const run = runs.find(r => m.index! >= r.s && m.index! < r.e)?.x ?? "";
        const rp = run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] ?? "";
        pieces.push({ kind: "text", idx: ti, text: dec(t.replace(/<[^>]*>/g, "")), bold: /<w:b\/>/.test(rp), underline: /<w:u (?!w:val="none")/.test(rp) });
        ti++;
      }
    }
    out.push({ item, pieces, marker: marker(it) });
  });
  return out;
}

export function setPiece(items: string[], item: number, idx: number, text: string): string[] {
  let n = -1;
  const np = items[item].replace(/<w:t(?: [^>]*)?>[^<]*<\/w:t>/g, m => (++n === idx ? `<w:t xml:space="preserve">${enc(text)}</w:t>` : m));
  return items.map((x, i) => (i === item ? np : x));
}

const newPara = (src: string, text = "") => {
  const rp = src.match(/<w:r(?: [^>]*)?>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/)?.[1] ?? src.match(/<w:pPr>[\s\S]*?(<w:rPr>[\s\S]*?<\/w:rPr>)\s*<\/w:pPr>/)?.[1] ?? "";
  const ppr = src.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
  return `<w:p>${ppr}<w:r>${rp}<w:t xml:space="preserve">${enc(text)}</w:t></w:r></w:p>`;
};
const markerPara = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${enc(t)}</w:t></w:r></w:p>`;

/** แทนที่ข้อความทั้งย่อหน้า (คงรูปแบบย่อหน้า/ตัวอักษรเดิม) — ใช้กับย่อหน้าที่ยังไม่มีข้อความ */
export const setParaText = (items: string[], item: number, text: string): string[] => items.map((x, i) => (i === item ? newPara(x, text) : x));
export const insertParaAfter = (items: string[], item: number): string[] => [...items.slice(0, item + 1), newPara(items[item]), ...items.slice(item + 1)];
export const duplicatePara = (items: string[], item: number): string[] => [...items.slice(0, item + 1), items[item], ...items.slice(item + 1)];
export const deleteItem = (items: string[], item: number): string[] => items.filter((_, i) => i !== item);

export function wrapLoop(items: string[], from: number, to: number, name: string): string[] {
  const out = [...items.slice(0, from), markerPara(`{{#${name}}}`), ...items.slice(from, to + 1), markerPara(`{{/${name}}}`), ...items.slice(to + 1)];
  return out;
}
export function unwrapLoop(items: string[], open: number): string[] {
  let depth = 1, j = open + 1;
  for (; j < items.length; j++) { if (!isPara(items[j])) continue; const m = marker(items[j]); if (!m) continue; depth += m.open ? 1 : -1; if (!depth) break; }
  return items.filter((_, i) => i !== open && i !== j);
}

const mapTokens = (items: string[], fn: (raw: string) => string) =>
  items.map(it => (isPara(it) ? it.replace(/(<w:t(?: [^>]*)?>)([^<]*)(<\/w:t>)/g, (_m, a: string, t: string, c: string) => a + enc(dec(t).replace(TOKEN, (_x, raw: string) => `{{${fn(raw)}}}`)) + c) : it));
export const renameField = (items: string[], from: string, to: string) =>
  mapTokens(items, raw => { const [n, ...r] = raw.split("|"); const nn = n.trim() === from ? to : n.trim(); const tail = r.length ? "|" + r.join("|").trim() : ""; return raw.startsWith("#") || raw.startsWith("/") ? (raw.slice(1).trim() === from ? raw[0] + to : raw) : nn + tail; });
export const setFieldType = (items: string[], name: string, type: TType) =>
  mapTokens(items, raw => {
    if (raw.startsWith("#") || raw.startsWith("/") || raw === ".") return raw;
    const [n] = raw.split("|"); if (n.trim() !== name) return raw;
    const suf = type === "datefull" ? "วันที่เต็ม" : type === "date" ? "วันที่" : type === "time" ? "เวลา" : "ข้อความ";
    return `${name}|${suf}`;
  });

export async function rebuildDocx(bytes: ArrayBuffer, items: string[]): Promise<Blob> {
  const zip = await JSZip.loadAsync(bytes);
  zip.file("word/document.xml", joinDoc(items));
  return zip.generateAsync({ type: "blob", mimeType: MIME, compression: "DEFLATE" });
}
export async function readDocXml(bytes: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  return zip.file("word/document.xml")!.async("string");
}
