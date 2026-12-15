import { buildFromTemplate } from "@/lib/notice-template";
import JSZip from "jszip";
import { TXT, placeList, signerLines, thaiDate, thaiDateBE, thaiDateFull, thaiRange, lineWork, LETTER_GAP, thaiTokens } from "./notice";
import type { GeneralData, LineData, NoticeKind } from "./notice";

/**
 * สร้างไฟล์ Word (.docx) โดยใช้ "ไฟล์ตัวอย่างจริง" เป็นแม่แบบ (public/templates/*.docx)
 * แล้วเปลี่ยนเฉพาะข้อความในส่วนที่ไฮไลต์เหลืองเท่านั้น
 * ย่อหน้า/รูปแบบ/ตัวหนา/ขีดเส้นใต้/ช่องไฟ/โลโก้/ท้ายกระดาษ/ขนาดกระดาษ คงตามต้นฉบับทุกประการ
 */
const MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const one = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();
const T = (t: string) => `<w:t xml:space="preserve">${esc(t)}</w:t>`;

type Tpl = { head: string; ps: string[]; tail: string };

function split(xml: string): Tpl {
  const bs = xml.indexOf("<w:body>") + "<w:body>".length;
  const se = xml.lastIndexOf("<w:sectPr");
  const body = xml.slice(bs, se);
  const ps = body.match(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g) || [];
  if (ps.join("") !== body) throw new Error("แม่แบบ Word มีโครงสร้างที่ไม่รองรับ");
  return { head: xml.slice(0, bs), ps, tail: xml.slice(se) };
}
const pPr = (p: string) => (p.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [""])[0];
/** rPr ของ run แรกในย่อหน้า (ลบแท็กซ้ำ) */
function rPr(p: string): string {
  const m = p.match(/<w:r(?: [^>]*)?>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/);
  const raw = m ? m[1] : (p.match(/<w:pPr>[\s\S]*?(<w:rPr>[\s\S]*?<\/w:rPr>)\s*<\/w:pPr>/) || [, "<w:rPr/>"])[1]!;
  const seen = new Set<string>(); const out: string[] = [];
  for (const t of raw.match(/<w:\w+[^>]*\/>/g) || []) { const n = /<w:(\w+)/.exec(t)![1]; if (!seen.has(n)) { seen.add(n); out.push(t); } }
  return `<w:rPr>${out.join("")}</w:rPr>`;
}
const bold = (r: string) =>
  /<w:b\/>/.test(r) ? r : /<w:rFonts[^>]*\/>/.test(r) ? r.replace(/(<w:rFonts[^>]*\/>)/, "$1<w:b/><w:bCs/>") : r.replace("<w:rPr>", "<w:rPr><w:b/><w:bCs/>");
const plain = (r: string) => r.replace(/<w:b\/>|<w:bCs\/>/g, "");
const txt = (r: string, t: string) => `<w:r>${r}${T(t)}</w:r>`;
const tab = (r: string) => `<w:r>${r}<w:tab/></w:r>`;
const br = (r: string) => `<w:r>${r}<w:br/></w:r>`;
const para = (p: string, runs: string) => `<w:p>${pPr(p)}${runs}</w:p>`;

function generalXml(tpl: Tpl, d: GeneralData): string {
  const P = tpl.ps;
  const rI = rPr(P[6]), rD = rPr(P[7]), rL = rPr(P[10]), rA = rPr(P[21]), rN = rPr(P[25]), rS = rPr(P[26]);
  let anyTwo = false;
  const out: string[] = [P[0], P[1], P[2], P[3], P[4], P[5]];
  // ส่วน (section) ต่อเนื่อง สำหรับรายการ 2 คอลัมน์: คัดลอกคุณสมบัติหน้ากระดาษจาก sectPr ท้ายเอกสาร
  const fin = (tpl.tail.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/) || [""])[0];
  const sect = (cols: 1 | 2) => fin
    .replace(/<w:sectPr[^>]*>/, "<w:sectPr>").replace(/<w:type [^>]*\/>/, "")
    .replace("<w:pgSz", '<w:type w:val="continuous"/><w:pgSz')
    .replace(/<w:cols[^>]*\/>/, cols === 2 ? '<w:cols w:num="2" w:space="720"/>' : '<w:cols w:space="720"/>');
  const withSect = (p: string, cols: 1 | 2) => p.replace("</w:pPr>", sect(cols) + "</w:pPr>");
  out.push(para(P[6], txt(rI, "   " + TXT.genIntro(one(d.area), one(d.work ?? "")))));
  for (const p of d.periods) {
    out.push(para(P[7], txt(rD, `${thaiDateFull(p.date)} ช่วงที่ดับไฟเวลา ${thaiRange(p.start, p.end)}  `)));
    const items = placeList(p.places); if (!items.length) items.push("........");
    const two = p.cols === 2 && items.length > 1 && !!fin;
    // หัวข้อ "บริเวณที่ดับไฟ…" (มีระยะห่างหลัง 12pt ตามต้นฉบับ) — ถ้า 2 คอลัมน์ ปิดส่วนก่อนหน้าที่ย่อหน้านี้
    out.push(two ? withSect(P[13], 1) : P[13]);
    // 2 คอลัมน์: ช่องว่างใต้รายการเท่ากับช่องว่างใต้หัวข้อ (12pt) แทนย่อหน้าเว้นบรรทัดเล็ก
    const gap = (pp: string) => pp.replace("<w:jc", '<w:spacing w:after="240"/><w:jc');
    items.forEach((it, i) => { const pp = para(P[10], txt(rL, it)); out.push(two && i === items.length - 1 ? withSect(gap(pp), 2) : pp); });
    if (two) anyTwo = true;
    if (!two) out.push(P[17]);
  }
  out.push(P[18], P[19], P[20]);
  out.push(para(P[21], tab(rA) + tab(rA) + txt(rA, "ประกาศ ณ วันที่  " + thaiDateBE(d.announceDate))));
  out.push(P[22], P[23], P[24]);
  out.push(para(P[25], txt(rN, signerLines(d.signer).name)));
  out.push(para(P[26], signerLines(d.signer).position.map((x, i, a) => (i ? br(rS) : "") + txt(rS, i < a.length - 1 ? x + " " : x)).join("")));
  // ส่วนสุดท้ายต้องต่อเนื่อง ไม่ขึ้นหน้าใหม่
  const tail = anyTwo ? tpl.tail.replace(/<w:type [^>]*\/>/, "").replace("<w:pgSz", '<w:type w:val="continuous"/><w:pgSz') : tpl.tail;
  return tpl.head + out.join("") + tail;
}

function lineBody(tpl: Tpl, d: LineData): string {
  const P = tpl.ps;
  const rDate = rPr(P[8]), rTo = rPr(P[11]), rB = rPr(P[13]), rSg = rPr(P[22]);
  const n = plain(rB), b = bold(rB);
  const out = P.slice(0, 8);
  out.push(para(P[8], txt(rDate, thaiDate(d.letterDate) + " ")));
  out.push(P[9], P[10]);
  out.push(para(P[11], txt(rTo, "เรียน") + tab(rTo) + txt(rTo, one(d.to))));
  out.push(P[12]);
  out.push(para(P[13],
    tab(n) +
    txt(n, TXT.letterLead + "จะทำการ" + one(lineWork(d))) +
    txt(b, ` ใน${thaiDateFull(d.date, false)}${" ".repeat(LETTER_GAP)}ตั้งแต่เวลา ${thaiRange(d.start, d.end, false)}`) +
    txt(n, " ซึ่งจะมีผลกระทบต่อ ") +
    txt(b, "ผู้ใช้ไฟฟ้าในพื้นที่ " + one(d.affected))));
  for (let i = 14; i <= 21; i++) out.push(P[i]);
  const l = signerLines(d.signer);
  out.push(para(P[22], txt(rSg, l.name) + br(rSg) + l.position.map((x, i) => (i ? " " : "") + x).map(x => txt(rSg, x)).join("")));
  for (let i = 23; i < P.length; i++) out.push(P[i]);
  return out.join("");
}
const lineXml = (tpl: Tpl, d: LineData) => tpl.head + lineBody(tpl, d) + tpl.tail;
/** ขึ้นหน้าใหม่ก่อนย่อหน้าแรกของหนังสือฉบับถัดไป (ไม่เพิ่มย่อหน้าว่าง จึงไม่เกิดหน้าเปล่า) */
const newPage = (body: string) => body.replace(/<w:pPr>/, "<w:pPr><w:pageBreakBefore/>");

export async function buildNoticeDocx(kind: NoticeKind, data: GeneralData | LineData): Promise<Blob> {
  const r = await fetch(kind === "general" ? "/templates/notice-general.docx" : "/templates/notice-line.docx");
  if (!r.ok) throw new Error("โหลดแม่แบบ Word ไม่สำเร็จ");
  const zip = await JSZip.loadAsync(await r.arrayBuffer());
  const f = zip.file("word/document.xml");
  if (!f) throw new Error("แม่แบบ Word ไม่ถูกต้อง");
  const tpl = split(await f.async("string"));
  const xml = kind === "general" ? generalXml(tpl, data as GeneralData) : lineXml(tpl, data as LineData);
  zip.file("word/document.xml", breakOpportunities(xml));
  return zip.generateAsync({ type: "blob", mimeType: MIME, compression: "DEFLATE" });
}

/**
 * Word ตัดบรรทัดไทยไม่ได้กลางประโยคเมื่อไม่มีช่องว่าง (ย่อหน้า "กระจาย" เลยยืดตัวอักษรกว้างผิดปกติ)
 * จึงใส่ตัวคั่นความกว้างศูนย์ (U+200B) ระหว่างคำในย่อหน้าที่จัดแบบกระจาย ให้ Word มีจุดตัดบรรทัดที่ขอบเขตคำ
 */
function breakOpportunities(xml: string): string {
  return xml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, p => {
    if (!p.includes('w:val="thaiDistribute"')) return p;
    return p.replace(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g, (_m, o: string, t: string, c: string) => {
      if (!/[\u0E00-\u0E7F]/.test(t)) return o + t + c;
      let prevWord = false; let r = "";
      for (const g of thaiTokens(t)) { if (g.word && prevWord) r += "\u200b"; r += g.t; prevWord = g.word; }
      r = r.replace(/(สาขา|ตำบล|อำเภอ|จังหวัด|บ้าน|ธนาคาร)\u200b/g, "$1"); // คำนำหน้าชื่อไม่แยกจากชื่อ
      return o + r + c;
    });
  });
}

/** หนังสือเฉพาะไลน์หลายฉบับ รวมเป็นไฟล์ Word เดียว (ฉบับละหน้า ใช้แม่แบบ/ท้ายกระดาษเดียวกัน) */
export async function buildLineBundleDocx(list: LineData[]): Promise<Blob> {
  const r = await fetch("/templates/notice-line.docx");
  if (!r.ok) throw new Error("โหลดแม่แบบ Word ไม่สำเร็จ");
  const zip = await JSZip.loadAsync(await r.arrayBuffer());
  const f = zip.file("word/document.xml");
  if (!f) throw new Error("แม่แบบ Word ไม่ถูกต้อง");
  const tpl = split(await f.async("string"));
  const body = list.map((d, i) => (i === 0 ? lineBody(tpl, d) : newPage(lineBody(tpl, d)))).join("");
  zip.file("word/document.xml", breakOpportunities(tpl.head + body + tpl.tail));
  return zip.generateAsync({ type: "blob", mimeType: MIME, compression: "DEFLATE" });
}

/** แบบฟอร์มมักเว้นวรรคด้วยการเคาะสเปซรัวๆ (เช่น 12 ครั้งก่อน "ตั้งแต่เวลา") ทำให้เกิดช่องห่างกว้าง: ย่อ 6 ตัวขึ้นไประหว่างข้อความเหลือ 1 ตัว (ไม่แตะแท็บ/ย่อหน้าที่ใช้เยื้อง) */
const MONTH_RE = "(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)";
const GROUP_RE = new RegExp("(?:ตั้งแต่เวลา +)?\\d{1,2}[.:]\\d{2} *[–\\-] *\\d{1,2}[.:]\\d{2}(?: *น\\.)?|ที่ +\\d{1,2} +" + MONTH_RE + " +\\d{4}|\\d{1,2} +" + MONTH_RE + " +\\d{4}|จำกัด *\\(มหาชน\\)|หมู่ที่ *\\d+", "g");
/** ชุดข้อความที่ต้องไม่ตัดกลาง (ช่วงเวลา วันที่ จำกัด (มหาชน)): ใช้ช่องว่างไม่ตัดบรรทัด ถ้าไม่พอบรรทัดจะขึ้นบรรทัดใหม่ทั้งชุด */
const bindGroups = (t: string) => t.replace(GROUP_RE, m => m.replace(/ /g, "\u00a0"));
export const squeezeSpaces = (xml: string) => xml.replace(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g, (_m, o: string, t: string, c: string) => o + bindGroups(t.replace(/(\S) {6,}(?=\S)/g, "$1 ")) + c);

async function rewriteDoc(blob: Blob, fn: (xml: string) => string): Promise<Blob> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const f = zip.file("word/document.xml"); if (!f) return blob;
  zip.file("word/document.xml", fn(await f.async("string")));
  return zip.generateAsync({ type: "blob", mimeType: MIME, compression: "DEFLATE" });
}
/** สร้าง Word จากแบบฟอร์มที่อัปโหลด + จุดตัดบรรทัดไทยเหมือนแบบมาตรฐาน */
export async function buildTemplateDocx(bytes: ArrayBuffer, values: Record<string, unknown>, signer: { name: string; position: string }): Promise<Blob> {
  return rewriteDoc(await buildFromTemplate(bytes, values as never, signer), x => breakOpportunities(squeezeSpaces(x)));
}
/** หนังสือเฉพาะไลน์หลายฉบับจากแบบฟอร์มเดียวกัน รวมเป็นไฟล์ Word เดียว (ฉบับละหน้า) */
export async function buildTemplateBundleDocx(bytes: ArrayBuffer, list: { values: Record<string, unknown>; signer: { name: string; position: string } }[]): Promise<Blob> {
  const parts: { head: string; body: string; tail: string }[] = [];
  let first: Blob | null = null;
  for (const it of list) {
    const blob = await buildFromTemplate(bytes, it.values as never, it.signer);
    if (!first) first = blob;
    const z = await JSZip.loadAsync(await blob.arrayBuffer());
    const x = await (z.file("word/document.xml") as JSZip.JSZipObject).async("string");
    const i = x.indexOf("<w:body>") + 8, j = x.lastIndexOf("<w:sectPr");
    parts.push({ head: x.slice(0, i), body: x.slice(i, j), tail: x.slice(j) });
  }
  const nextPage = (b: string) => {
    const m = /<w:p(?:\s[^>]*)?>/.exec(b); if (!m) return b;
    const at = m.index + m[0].length;
    return b.startsWith("<w:pPr>", at) ? b.slice(0, at) + "<w:pPr><w:pageBreakBefore/>" + b.slice(at + 7) : b.slice(0, at) + "<w:pPr><w:pageBreakBefore/></w:pPr>" + b.slice(at);
  };
  const xml = parts[0].head + parts.map((p, i) => (i === 0 ? p.body : nextPage(p.body))).join("") + parts[0].tail;
  return rewriteDoc(first as Blob, () => breakOpportunities(squeezeSpaces(xml)));
}
