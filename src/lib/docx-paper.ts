import JSZip from "jszip";
import { thaiTokens } from "./notice";

/**
 * แสดงไฟล์ Word (.docx) เป็นหน้ากระดาษบนเว็บให้ใกล้เคียงของจริงที่สุด (ตัวอย่างของแบบฟอร์ม/หนังสือ)
 * - ฟอนต์ TH SarabunPSK ฝังในเว็บ, ระยะทุกจุดแปลงจากไฟล์ (1 twip = 1/15 px)
 * - ช่องว่างหลายช่อง/แท็บคงตามไฟล์, thaiDistribute = กระจายระหว่างตัวอักษร, ตัดบรรทัดไทยตามขอบเขตคำ
 * โครงสร้างผลลัพธ์: .docx-wrapper > section.docx > article > p (เหมือน docx-preview เพื่อให้หน้าแก้ไขแบบฟอร์มใช้ต่อได้)
 */

const NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const TW = 1 / 15;          // px ต่อ twip
const FONT_K = 0.68;        // ฟอนต์ TH SarabunPSK ที่ฝังในเว็บต้องย่อเท่านี้จึงเท่ากับขนาดใน Word (ปรับจากหน้ากระดาษมาตรฐานของระบบ)
const LINE_K = 1.71;        // ความสูงบรรทัดเดี่ยว = ขนาดฟอนต์ x ค่านี้
const EMU = 1 / 9525;       // px ต่อ EMU

const pxFont = (halfPt: number) => (halfPt / 2) * (96 / 72) * FONT_K;

function kids(el: Element, name: string): Element[] { return Array.from(el.children).filter(c => c.localName === name); }
function kid(el: Element | null | undefined, name: string): Element | null { return el ? kids(el, name)[0] ?? null : null; }
function at(el: Element | null | undefined, name: string): string | null { return el ? (el.getAttributeNS(NS, name) ?? el.getAttribute("w:" + name)) : null; }
const num = (v: string | null | undefined, d = 0) => { const n = Number(v); return Number.isFinite(n) && v !== null && v !== undefined && v !== "" ? n : d; };
const on = (el: Element | null) => !!el && !["0", "false", "off", "none"].includes(at(el, "val") ?? "");

type Ctx = {
  zip: JSZip; rels: Record<string, string>; images: Record<string, string>;
  defSz: number; normSpacing: Element | null; defaultTab: number;
};

async function relMap(zip: JSZip, path: string): Promise<Record<string, string>> {
  const f = zip.file(path); const out: Record<string, string> = {};
  if (!f) return out;
  const d = new DOMParser().parseFromString(await f.async("string"), "application/xml");
  for (const r of Array.from(d.getElementsByTagName("Relationship"))) out[r.getAttribute("Id") ?? ""] = r.getAttribute("Target") ?? "";
  return out;
}
async function imageUrl(ctx: Ctx, rid: string, relFile: Record<string, string>): Promise<string> {
  const key = (relFile === ctx.rels ? "d:" : "f:") + rid;
  if (ctx.images[key]) return ctx.images[key];
  const target = relFile[rid]; if (!target) return "";
  const path = "word/" + target.replace(/^\.?\//, "").replace(/^word\//, "");
  const f = ctx.zip.file(path); if (!f) return "";
  const ext = path.split(".").pop()?.toLowerCase() ?? "png";
  const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "gif" ? "image/gif" : ext === "svg" ? "image/svg+xml" : "image/png";
  return (ctx.images[key] = `data:${mime};base64,${await f.async("base64")}`);
}

const TOK = /\{\{[^{}]*\}\}/g;
const MONTH = "(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)";
/** ชุดข้อความที่ต้องไม่ถูกตัดกลาง: ถ้าไม่พอบรรทัดให้ขึ้นบรรทัดใหม่ทั้งชุด */
const GROUP = new RegExp(
  "(?:ตั้งแต่เวลา\\s+)?\\d{1,2}[.:]\\d{2}\\s*[–\\-]\\s*\\d{1,2}[.:]\\d{2}(?:\\s*น\\.)?" +      // ช่วงเวลา
  "|ที่\\s+\\d{1,2}\\s+" + MONTH + "\\s+\\d{4}" +                                                     // ที่ 24 ธันวาคม 2569
  "|\\d{1,2}\\s+" + MONTH + "\\s+\\d{4}" +
  "|จำกัด\\s*\\(มหาชน\\)" +
  "|หมู่ที่\\s*\\d+", "g");
const PREFIX = new Set(["สาขา", "ตำบล", "อำเภอ", "จังหวัด", "บ้าน", "ตำบลใน", "ห้าง", "ร้าน", "ธนาคาร"]);
function wordSpan(t: string) { const s = document.createElement("span"); s.className = "dp-w"; s.textContent = t; return s; }
function addTokens(parent: HTMLElement, text: string, state: { prev: boolean }) {
  const toks = thaiTokens(text);
  for (let i = 0; i < toks.length; i++) {
    const g = toks[i];
    if (!g.word) { // คำอังกฤษ/ตัวเลข (เช่น UG) ไม่ให้ถูกถ่างระหว่างตัวอักษรตอนจัดบรรทัดแบบกระจาย
      g.t.split(/([A-Za-z0-9][A-Za-z0-9.,:\/\-]*)/).forEach((part, k) => {
        if (!part) return;
        if (k % 2) { const sp = document.createElement("span"); sp.className = "dp-lat"; sp.textContent = part; parent.append(sp); } else parent.append(part);
      });
      state.prev = false; continue;
    }
    let t = g.t;
    if (PREFIX.has(t)) { // คำนำหน้าชื่อ (สาขา/ตำบล/อำเภอ…) ติดกับชื่อที่ตามมาทันที ไม่ตัดแยก
      let n = 0;
      while (n < 3 && i + 1 < toks.length && toks[i + 1].word) { t += toks[i + 1].t; i++; n++; }
    }
    if (state.prev) parent.append(document.createElement("wbr"));
    parent.append(wordSpan(t)); state.prev = true;
  }
}
function addText(parent: HTMLElement, text: string) {
  text = text.replace(/\u200b/g, "").replace(/(\S) {6,}(?=\S)/g, "$1 "); // เคาะสเปซรัวๆ ในแบบฟอร์ม = เว้นวรรคเดียว (เหมือนไฟล์ Word ที่ออก)
  if (!text) return;
  if (!/[\u0e00-\u0e7f]/.test(text)) { parent.append(text); return; }
  const state = { prev: false };
  // {{ช่องกรอก}} และชุดข้อความ (เวลา/วันที่/จำกัด (มหาชน)) คงเป็นก้อนเดียว
  const marks: { i: number; t: string }[] = [];
  for (const re of [TOK, GROUP]) for (const m of text.matchAll(re)) marks.push({ i: m.index!, t: m[0] });
  marks.sort((a, b) => a.i - b.i);
  let last = 0;
  for (const m of marks) {
    if (m.i < last) continue;
    if (m.i > last) addTokens(parent, text.slice(last, m.i), state);
    if (state.prev) parent.append(document.createElement("wbr"));
    parent.append(wordSpan(m.t)); state.prev = true; last = m.i + m.t.length;
  }
  if (last < text.length) addTokens(parent, text.slice(last), state);
}

type Pending = { img: HTMLImageElement; rid: string; page?: { h: string; v: string; ox: number; oy: number } };

function renderPara(ctx: Ctx, p: Element, relFile: Record<string, string>, images: Pending[]): { el: HTMLElement; breakBefore: boolean; breakAfter: boolean; tabs: number[] } {
  const el = document.createElement("p");
  const ppr = kid(p, "pPr");
  const mark = kid(kid(ppr, "rPr"), "sz");
  const markSz = num(at(mark, "val"), ctx.defSz);
  const fs = pxFont(markSz);
  el.style.fontSize = fs + "px";
  // ระยะบรรทัด/ย่อหน้า
  const sp = kid(ppr, "spacing") ?? ctx.normSpacing;
  let lh = fs * LINE_K;
  if (sp) {
    const line = at(sp, "line"), rule = at(sp, "lineRule") ?? "auto";
    if (line) lh = rule === "auto" ? (num(line, 240) / 240) * fs * LINE_K : num(line) * TW;
    if (at(sp, "before")) el.style.marginTop = num(at(sp, "before")) * TW + "px";
    if (at(sp, "after")) el.style.marginBottom = num(at(sp, "after")) * TW + "px";
  }
  el.style.lineHeight = lh + "px";
  // ย่อหน้า
  const ind = kid(ppr, "ind");
  const left = num(at(ind, "left") ?? at(ind, "start")), right = num(at(ind, "right") ?? at(ind, "end"));
  if (left) el.style.paddingLeft = left * TW + "px";
  if (right) el.style.paddingRight = right * TW + "px";
  const fl = num(at(ind, "firstLine")), hg = num(at(ind, "hanging"));
  if (fl) el.style.textIndent = fl * TW + "px"; else if (hg) el.style.textIndent = -hg * TW + "px";
  // จัดแนว
  const jc = at(kid(ppr, "jc"), "val");
  if (jc === "center") el.style.textAlign = "center";
  else if (jc === "right" || jc === "end") el.style.textAlign = "right";
  else if (jc === "both" || jc === "distribute") el.style.textAlign = "justify";
  else if (jc === "thaiDistribute") { el.style.textAlign = "justify"; (el.style as CSSStyleDeclaration & { textJustify?: string }).textJustify = "inter-character"; }
  const customTabs = kids(kid(ppr, "tabs") ?? document.createElement("x"), "tab").filter(t => (at(t, "val") ?? "left") === "left").map(t => num(at(t, "pos")) * TW);
  const breakBefore = on(kid(ppr, "pageBreakBefore")) && !!kid(ppr, "pageBreakBefore");
  let breakAfter = false;

  for (const r of Array.from(p.getElementsByTagNameNS(NS, "r"))) {
    const rpr = kid(r, "rPr");
    const span = document.createElement("span");
    if (kid(rpr, "b") && on(kid(rpr, "b"))) span.style.fontWeight = "700";
    if (kid(rpr, "i") && on(kid(rpr, "i"))) span.style.fontStyle = "italic";
    const u = kid(rpr, "u"); if (u && (at(u, "val") ?? "single") !== "none") span.style.textDecoration = "underline";
    if (kid(rpr, "strike") && on(kid(rpr, "strike"))) span.style.textDecoration = (span.style.textDecoration ? span.style.textDecoration + " " : "") + "line-through";
    const col = at(kid(rpr, "color"), "val"); if (col && col !== "auto") span.style.color = "#" + col;
    const sz = at(kid(rpr, "sz"), "val"); if (sz) { const f = pxFont(num(sz)); span.style.fontSize = f + "px"; if (f > fs) span.style.lineHeight = "0"; }
    const hl = at(kid(rpr, "highlight"), "val"); if (hl && hl !== "none") span.style.background = hl === "yellow" ? "#ffff00" : hl === "green" ? "#00ff00" : hl;
    const shd = at(kid(rpr, "shd"), "fill"); if (shd && shd !== "auto") span.style.background = "#" + shd;
    for (const c of Array.from(r.children)) {
      const n = c.localName;
      if (n === "t") addText(span, c.textContent ?? "");
      else if (n === "tab") { const t = document.createElement("span"); t.className = "dp-tab"; t.textContent = "​"; span.append(t); }
      else if (n === "br") { if (at(c, "type") === "page") breakAfter = true; else span.append(document.createElement("br")); }
      else if (n === "noBreakHyphen") span.append("‑");
      else if (n === "drawing") {
        const inl = c.getElementsByTagNameNS("*", "inline")[0], anc = c.getElementsByTagNameNS("*", "anchor")[0];
        const root = (inl ?? anc) as Element | undefined; if (!root) continue;
        const ext = root.getElementsByTagNameNS("*", "extent")[0];
        const blip = root.getElementsByTagNameNS("*", "blip")[0];
        const rid = blip?.getAttribute("r:embed") ?? blip?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") ?? "";
        if (!rid || !ext) continue;
        const img = document.createElement("img");
        img.style.width = num(ext.getAttribute("cx")) * EMU + "px"; img.style.height = num(ext.getAttribute("cy")) * EMU + "px";
        img.alt = "";
        if (anc) {
          const ph = anc.getElementsByTagNameNS("*", "positionH")[0], pv = anc.getElementsByTagNameNS("*", "positionV")[0];
          const hOff = num(ph?.getElementsByTagNameNS("*", "posOffset")[0]?.textContent) * EMU, vOff = num(pv?.getElementsByTagNameNS("*", "posOffset")[0]?.textContent) * EMU;
          const hRel = ph?.getAttribute("relativeFrom") ?? "column", vRel = pv?.getAttribute("relativeFrom") ?? "paragraph";
          img.style.position = "absolute"; img.style.maxWidth = "none";
          if (hRel === "page" || vRel === "page" || vRel === "margin" || vRel === "topMargin") images.push({ img, rid, page: { h: hRel, v: vRel, ox: hOff, oy: vOff } });
          else { img.style.left = hOff - left * TW + "px"; img.style.top = vOff + "px"; images.push({ img, rid }); }
          if (anc.getAttribute("behindDoc") === "1") img.style.zIndex = "0";
          el.style.position = "relative"; el.append(img);
        } else { img.style.verticalAlign = "bottom"; images.push({ img, rid }); span.append(img); }
      }
    }
    el.append(span);
  }
  if (!el.textContent) { const z = document.createElement("span"); z.textContent = "​"; el.append(z); }
  void relFile;
  return { el, breakBefore, breakAfter, tabs: customTabs };
}

/** กำหนดความกว้างของแท็บตามตำแหน่งแท็บจริง (แท็บหยุดทุก defaultTabStop นับจากขอบซ้ายของเนื้อหา) */
function layoutTabs(article: HTMLElement, defaultTab: number, tabsOf: Map<HTMLElement, number[]>) {
  const ar = article.getBoundingClientRect();
  const scale = article.offsetWidth ? ar.width / article.offsetWidth : 1;
  for (const p of Array.from(article.querySelectorAll<HTMLElement>("p"))) {
    const tabs = Array.from(p.querySelectorAll<HTMLElement>(".dp-tab")); if (!tabs.length) continue;
    const custom = (tabsOf.get(p) ?? []).slice().sort((a, b) => a - b);
    for (const t of tabs) {
      t.style.width = "0px";
      const x = (t.getBoundingClientRect().left - ar.left) / scale;
      let next = custom.find(c => c > x + 0.5);
      if (next === undefined) { const base = Math.max(0, ...custom); const step = defaultTab; let s = Math.floor(Math.max(x, base) / step + 1) * step; if (s <= x + 0.5) s += step; next = s; }
      t.style.width = Math.max(0, next - x) + "px";
    }
  }
}

export async function renderDocxPaper(input: Blob | ArrayBuffer, host: HTMLElement): Promise<void> {
  const buf = input instanceof Blob ? await input.arrayBuffer() : input;
  const zip = await JSZip.loadAsync(buf);
  const docF = zip.file("word/document.xml"); if (!docF) throw new Error("ไฟล์ไม่ถูกต้อง");
  const parse = (s: string) => new DOMParser().parseFromString(s, "application/xml");
  const doc = parse(await docF.async("string"));
  const styles = zip.file("word/styles.xml") ? parse(await zip.file("word/styles.xml")!.async("string")) : null;
  const settings = zip.file("word/settings.xml") ? parse(await zip.file("word/settings.xml")!.async("string")) : null;
  const rels = await relMap(zip, "word/_rels/document.xml.rels");
  const defSz = num(at(styles?.getElementsByTagNameNS(NS, "docDefaults")[0]?.getElementsByTagNameNS(NS, "sz")[0] ?? null, "val"), 24);
  let normSpacing: Element | null = null;
  for (const s of Array.from(styles?.getElementsByTagNameNS(NS, "style") ?? [])) if (at(s, "styleId") === "Normal") normSpacing = kid(kid(s, "pPr"), "spacing");
  const defaultTab = num(at(settings?.getElementsByTagNameNS(NS, "defaultTabStop")[0] ?? null, "val"), 720) * TW;
  const ctx: Ctx = { zip, rels, images: {}, defSz, normSpacing, defaultTab };

  const body = doc.getElementsByTagNameNS(NS, "body")[0];
  const sect = Array.from(body.children).filter(c => c.localName === "sectPr").pop() ?? body.getElementsByTagNameNS(NS, "sectPr")[0];
  const pgSz = kid(sect, "pgSz"), pgMar = kid(sect, "pgMar");
  const W = num(at(pgSz, "w"), 11906) * TW, H = num(at(pgSz, "h"), 16838) * TW;
  const mL = num(at(pgMar, "left"), 1440) * TW, mR = num(at(pgMar, "right"), 1440) * TW, mT = num(at(pgMar, "top"), 1440) * TW, mB = num(at(pgMar, "bottom"), 1440) * TW;
  const footDist = num(at(pgMar, "footer"), 720) * TW;

  // ท้ายกระดาษ
  const footRef = kids(sect, "footerReference")[0];
  let footDoc: Document | null = null; let footRels: Record<string, string> = {};
  if (footRef) {
    const rid = footRef.getAttribute("r:id") ?? footRef.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? "";
    const target = rels[rid];
    if (target) {
      const path = "word/" + target.replace(/^\.?\//, "");
      const ff = zip.file(path); if (ff) { footDoc = parse(await ff.async("string")); footRels = await relMap(zip, path.replace("word/", "word/_rels/") + ".rels"); }
    }
  }

  const pending: Pending[] = [];
  const tabsOf = new Map<HTMLElement, number[]>();
  const wrapper = document.createElement("div"); wrapper.className = "docx-wrapper";
  const pages: { sec: HTMLElement; art: HTMLElement }[] = [];
  const newPage = () => {
    const sec = document.createElement("section"); sec.className = "docx dp-page";
    sec.style.width = W + "px"; sec.style.minHeight = H + "px"; sec.style.padding = `${mT}px ${mR}px ${mB}px ${mL}px`;
    const art = document.createElement("article"); sec.append(art); wrapper.append(sec);
    pages.push({ sec, art }); return pages[pages.length - 1];
  };
  let cur = newPage();
  const addPara = (p: Element, art: HTMLElement) => {
    const r = renderPara(ctx, p, rels, pending);
    tabsOf.set(r.el, r.tabs);
    return r;
  };
  const renderTable = (tbl: Element) => {
    const t = document.createElement("table"); t.className = "dp-tbl";
    for (const tr of kids(tbl, "tr")) {
      const row = t.insertRow();
      for (const tc of kids(tr, "tc")) {
        const cell = row.insertCell(); const w = num(at(kid(kid(tc, "tcPr"), "tcW"), "w")); if (w) cell.style.width = w * TW + "px";
        for (const p of kids(tc, "p")) cell.append(addPara(p, cur.art).el);
      }
    }
    return t;
  };
  let first = true;
  for (const c of Array.from(body.children)) {
    if (c.localName === "p") {
      const r = addPara(c, cur.art);
      if (r.breakBefore && !first && cur.art.children.length) cur = newPage();
      cur.art.append(r.el); first = false;
      if (r.breakAfter) cur = newPage();
    } else if (c.localName === "tbl") { cur.art.append(renderTable(c)); first = false; }
  }
  if (pages.length > 1 && !pages[pages.length - 1].art.children.length) { pages[pages.length - 1].sec.remove(); pages.pop(); }

  // ท้ายกระดาษทุกหน้า
  if (footDoc) {
    for (const pg of pages) {
      const f = document.createElement("footer"); f.className = "dp-foot";
      f.style.left = mL + "px"; f.style.bottom = footDist + "px";
      for (const p of Array.from(footDoc.getElementsByTagNameNS(NS, "p")).filter(x => x.parentElement?.localName === "ftr")) {
        const r = renderPara(ctx, p, footRels, pending); f.append(r.el);
      }
      pg.sec.append(f);
    }
  }
  // รูป
  for (const it of pending) {
    const src = await imageUrl(ctx, it.rid, it.img.closest("footer") ? footRels : rels);
    if (src) it.img.src = src;
  }
  host.innerHTML = ""; host.append(wrapper);
  try { await document.fonts?.ready; } catch { /* ใช้ฟอนต์สำรอง */ }
  for (const pg of pages) {
    layoutTabs(pg.art, defaultTab, tabsOf);
    // รูปที่อ้างอิงขอบกระดาษ/ขอบ: ตำแหน่งสัมบูรณ์ในหน้า
    for (const it of pending) {
      if (!it.page || !pg.sec.contains(it.img)) continue;
      const { h, v, ox, oy } = it.page;
      it.img.style.left = (h === "page" ? ox : mL + ox) + "px"; it.img.style.top = (v === "page" ? oy : mT + oy) + "px";
      pg.sec.append(it.img);
    }
  }
}
