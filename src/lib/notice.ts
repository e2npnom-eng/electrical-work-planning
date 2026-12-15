// ประกาศดับไฟ: ชนิดข้อมูล, ฟังก์ชันวันที่ภาษาไทย และข้อความตายตัวตามแบบของ กฟภ.
export const ORG = "การไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม";
export const LETTER_NO = "มท.5306.46/กฟจ.นพ.";

export type NoticeKind = "general" | "line";
export type SignerSnap = { name: string; position: string };
export type Signer = SignerSnap & { id: string; sort_order: number };

/** ประกาศการไฟฟ้า (ทั่วไป) */
export type GeneralPeriod = { date: string; start: string; end: string; places: string; /** จำนวนคอลัมน์ของรายการบริเวณที่ดับไฟ (ค่าเริ่มต้น 1) */ cols?: 1 | 2 };
export type GeneralData = { work?: string; area: string; village?: string; tambon?: string; amphoe?: string; announceDate: string; signer: SignerSnap; periods: GeneralPeriod[] };
/** หนังสือแจ้งหน่วยงาน (เฉพาะไลน์) */
export type LineData = {
  letterDate: string; to: string; desc: string; date: string; start: string; end: string;
  affected: string; signer: SignerSnap; village?: string; tambon?: string; amphoe?: string;
};
export type Notice = {
  id: string; plan_id: string | null; kind: NoticeKind; data: GeneralData | LineData; updated_at?: string;
  /** หนังสือที่สร้างจากแบบฟอร์มที่อัปโหลด/สำเนา (ใช้หน้าจอเดียวกับแบบมาตรฐาน แต่ออกไฟล์ Word จากแบบฟอร์มนั้น) */
  template_id?: string | null;
};

export const KIND_LABEL: Record<NoticeKind, string> = {
  general: "ประกาศการไฟฟ้า (ทั่วไป)", line: "หนังสือแจ้งหน่วยงาน (เฉพาะไลน์)"
};

// ---------- วันที่/เวลา ----------
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

function parts(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  return { wd: DAYS[new Date(y, mo - 1, d).getDay()], d, m: MONTHS[mo - 1], y: y + 543 };
}
/** 20 สิงหาคม 2569 */
export function thaiDate(iso: string): string { const p = parts(iso); return p ? `${p.d}\u00a0${p.m}\u00a0${p.y}` : "........"; }
/** 15 ตุลาคม พ.ศ. 2569 (ใช้กับ "ประกาศ ณ วันที่") */
export function thaiDateBE(iso: string): string { const p = parts(iso); return p ? `${p.d}\u00a0${p.m}\u00a0พ.ศ.\u00a0${p.y}` : "........"; }
/** วันพฤหัสบดี ที่ 20 สิงหาคม 2569 */
export function thaiDateFull(iso: string, bind = true): string {
  const p = parts(iso); const s = bind ? "\u00a0" : " ";
  return p ? `วัน${p.wd}${s}ที่${s}${p.d}${s}${p.m}${s}${p.y}` : "วัน........";
}
/** "9:5" หรือ "09:05" -> "09.05" (แบบที่ใช้ในประกาศ) */
export function thaiTime(t: string): string {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec((t || "").trim());
  return m ? `${m[1].padStart(2, "0")}.${m[2]}` : "..";
}
/** 09.00 – 16.00 น. (ไม่ตัดบรรทัดกลางช่วงเวลา) */
export const thaiRange = (a: string, b: string, bind = true) => { const s = "\u00a0"; return `${thaiTime(a)}${s}–${s}${thaiTime(b)}${s}น.`; /* ผูกเวลา–เวลา น. ไว้ด้วยกัน ไม่ให้ตัดบรรทัด (bind คงไว้เพื่อความเข้ากันได้) */ };
export const isTime = (t: string) => /^([01]?\d|2[0-3])[:.][0-5]\d$/.test((t || "").trim());
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** timestamptz -> "YYYY-MM-DD" และ "HH:mm" (เวลาในเครื่องผู้ใช้) */
export function splitLocal(iso: string | null | undefined): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}
export const placeList = (text: string) => text.split("\n").map(s => s.trim()).filter(Boolean);
/** ชื่อผู้ลงนามใช้ "( ชื่อ )" มีเว้นวรรคในวงเล็บทั้ง 2 แบบ */
export const signerLines = (s: SignerSnap, spaced = true) => ({ name: spaced ? `( ${s.name.trim()} )` : `(${s.name.trim()})`, position: s.position.split("\n").map(x => x.trim()).filter(Boolean) });

// ---------- ข้อความตายตัว ----------
/** จำนวนช่องว่างระหว่างวันที่กับ "ตั้งแต่เวลา" ในหนังสือเฉพาะไลน์ (ต้นฉบับตัวอย่างใช้ 12) */
export const LETTER_GAP = 3;
export const GEN_WORK = "จะดำเนินการปรับปรุงระบบจำหน่ายไฟฟ้าแรงสูง";
const TXT_GEN_A = `${ORG} `;
/** ข้อความคงที่ (มาร์คเขียว) ต่อท้ายงานที่จะดำเนินการ — แก้ไม่ได้ */
export const GEN_FIXED = "เพิ่มประสิทธิภาพการจ่ายไฟ";
const TXT_GEN_A2 = ` ${GEN_FIXED} บริเวณ`;
const TXT_GEN_B = " จังหวัดนครพนม เพื่อความปลอดภัยของพนักงานขณะปฏิบัติงาน จึงจำเป็นต้องงดจ่ายกระแสไฟฟ้าเป็นการชั่วคราว โดยมีรายละเอียดการดับไฟปฏิบัติงาน ดังต่อไปนี้";
export const TXT = {
  genTitle: "ประกาศการไฟฟ้าส่วนภูมิภาค",
  subject: "งดจ่ายกระแสไฟฟ้าเพื่อปฏิบัติงานในระบบจำหน่าย",
  genIntroA: TXT_GEN_A,
  genIntroA2: TXT_GEN_A2,
  genIntroB: TXT_GEN_B,
  genIntro: (area: string, work?: string) => `${TXT_GEN_A}${(work ?? "").replace(/\s*\n\s*/g, " ").trim() || GEN_WORK}${TXT_GEN_A2}${area}${TXT_GEN_B}`,
  genAreaHead: "บริเวณที่ดับไฟเพื่อปฏิบัติงาน",
  genBody: "การไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม จึงขอความร่วมมือมายังท่าน หากมีผู้ป่วยในความดูแลที่มีความจำเป็นต้องใช้เครื่องมือ หรืออุปกรณ์ที่ต้องใช้ไฟฟ้าตลอดเวลา โปรดแจ้งสถานที่กับการไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม ทราบก่อนถึงกำหนดการดับไฟ แต่ถ้าหากดำเนินการล่าช้ากว่ากำหนดต้องขออภัยมา ณ โอกาสนี้ด้วยเพื่อความปลอดภัยแก่ผู้ปฏิบัติงานในระบบจำหน่ายของการไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม และหากจำเป็นต้องเดินเครื่องกำเนิดไฟฟ้าสำรองภายในของท่าน ต้องมีอุปกรณ์ป้องกันมิให้กระแสไฟฟ้าย้อนกลับเข้าระบบจำหน่ายของการไฟฟ้าส่วนภูมิภาค ซึ่งถ้าหากเกิดอันตรายจากสาเหตุดังกล่าวท่านต้องรับผิดชอบตามแต่กรณี",
  genEnd: "ทั้งนี้ หากการดำเนินงานแล้วเสร็จก่อนกำหนดเวลา จะทำการจ่ายกระแสไฟฟ้าคืนก่อนช่วงเวลาที่ประกาศ",
  genDate: (d: string) => `ประกาศ ณ วันที่ ${thaiDateBE(d)}`,
  letterAddr: ["สำนักงานการไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม", "เลขที่ 3 ถนนอรัญญิกาวาส ตำบลในเมือง", "อำเภอเมือง จังหวัดนครพนม 48000"],
  letterSubject: "แจ้งการงดจ่ายกระแสไฟฟ้าเพื่อปฏิบัติงานในระบบจำหน่าย",
  letterLead: `ด้วย ${ORG} `,
  letterVar: (d: LineData) =>
    `จะทำการ${lineWork(d)} ใน${thaiDateFull(d.date, false)} ตั้งแต่เวลา ${thaiRange(d.start, d.end, false)} ซึ่งจะมีผลกระทบต่อ ผู้ใช้ไฟฟ้าในพื้นที่ ${d.affected.trim()}`,
  letterBody: "ดังนั้น การไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม จึงขออภัยในความไม่สะดวกในการดับกระแสไฟฟ้า   ตามวันเวลาดังกล่าว หาก การไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม ปฏิบัติงานแล้วเสร็จก่อนกำหนดไว้               จะดำเนินการเร่งจ่ายกระแสไฟฟ้าให้ทันที หากมีผู้ป่วยในความดูแลที่มีความจำเป็นต้องใช้เครื่องมือหรืออุปกรณ์ที่ต้องใช้ไฟฟ้าตลอดเวลา โปรดแจ้งสถานที่กับ การไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม ทราบก่อนถึงกำหนดการดับไฟ แต่ถ้าหากดำเนินการล่าช้ากว่ากำหนดต้องขออภัยมา ณ โอกาสนี้ด้วย เพื่อความปลอดภัยแก่ผู้ปฏิบัติงานในระบบจำหน่ายของ การไฟฟ้าส่วนภูมิภาค และหากจำเป็นต้องเดินเครื่องกำเนิดไฟฟ้าสำรองภายในของท่าน   ต้องมีอุปกรณ์ป้องกันมิให้กระแสไฟฟ้าย้อนกลับเข้าระบบจำหน่ายของ การไฟฟ้าส่วนภูมิภาค ซึ่งถ้าหากเกิดอันตรายจากสาเหตุดังกล่าวท่านต้องรับผิดชอบตามแต่กรณี",
  letterEnd: "จึงเรียนมาเพื่อโปรดทราบ และพิจารณาประชาสัมพันธ์ส่วนที่เกี่ยวข้องต่อไป",
  letterRegards: "ขอแสดงความนับถือ",
  footer: [ORG, "โทร 0-4251-6199", "โทรสาร 0-4251-1222"]
};

const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** 14 ธ.ค. 69 (ใช้ตั้งชื่อไฟล์) */
export function thaiDateShort(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${Number(m[3])} ${MONTHS_SHORT[Number(m[2]) - 1]} ${String(Number(m[1]) + 543).slice(-2)}` : "";
}
/** ชื่อไฟล์ เช่น "ประกาศดับไฟ บ้านโพธิ์ตาก 14 ธ.ค. 69" (วันที่ = วันที่ดับไฟ) */
export function noticeFileName(kind: NoticeKind, data: GeneralData | LineData, ext: string): string {
  const clean = (t: string) => t.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (kind === "general") {
    const g = data as GeneralData;
    const place = clean(g.village || g.area || "");
    const date = thaiDateShort(g.periods?.[0]?.date || g.announceDate || todayIso());
    return `${["ประกาศดับไฟ", place, date].filter(Boolean).join(" ")}.${ext}`;
  }
  const d = data as LineData;
  const to = clean(d.to) || "หน่วยงาน";
  return `${["หนังสือแจ้งดับไฟ", to, thaiDateShort(d.date || todayIso())].filter(Boolean).join(" ")}.${ext}`;
}

/** ประกาศที่สร้างจากแบบฟอร์มที่แอดมินอัปโหลด (data.values = ค่าที่กรอก, data.signer = ผู้ลงนาม) */
export type CustomNotice = {
  id: string; plan_id: string | null; kind: "custom"; template_id: string; updated_at: string;
  data: { values: Record<string, unknown>; signer: SignerSnap };
};
export type NoticeTemplate = { id: string; key: string | null; name: string; active: boolean; sort_order: number; has_file: boolean; settings: Record<string, unknown> };

/** ตำบล/อำเภอเริ่มต้น (ใช้เมื่อยังไม่มีตาราง notice_places) — เก็บเฉพาะชื่อ ไม่มีคำว่า ตำบล/อำเภอ นำหน้า */
export const DEFAULT_TAMBON = ["กุรุคุ", "ขามเฒ่า", "คำเตย", "ดงขวาง", "ท่าค้อ", "นาทราย", "นาราชควาย", "ในเมือง", "บ้านกลาง", "บ้านผึ้ง", "โพธิ์ตาก", "วังตามัว", "หนองญาติ", "หนองแสง", "อาจสามารถ", "เวินพระบาท", "รามราช"];
export const DEFAULT_AMPHOE = ["เมืองนครพนม", "ท่าอุเทน"];
/** ตัดคำนำหน้า ต./ตำบล/อ./อำเภอ ที่แอดมินอาจพิมพ์มา */
export const cleanPlaceName = (kind: "tambon" | "amphoe", s: string) =>
  s.trim().replace(kind === "tambon" ? /^(ตำบล|ต\.)\s*/ : /^(อำเภอ|อ\.)\s*/, "").trim();
/** ประกอบ "บริเวณ…" ย่อหน้าแรก: บ้านท่าค้อ ตำบลท่าค้อ อำเภอเมืองนครพนม */
export const composeArea = (village: string, tambon?: string, amphoe?: string) =>
  [village.trim(), tambon ? `ตำบล${tambon}` : "", amphoe ? `อำเภอ${amphoe}` : ""].filter(Boolean).join(" ");

/** ใส่คำว่า "บริเวณ" นำหน้าชื่อบ้าน/บริเวณ (ไม่ซ้ำถ้าพิมพ์มาแล้ว) */
export const withBoriwen = (v: string) => { const t = v.trim(); return !t ? "" : /^บริเวณ/.test(t) ? t : "บริเวณ" + t; };

/** รายละเอียดงานในหนังสือเฉพาะไลน์ + สถานที่ (ชื่อบ้าน ตำบล อำเภอ) ถ้ามี */
export const lineWork = (d: { desc: string; village?: string; tambon?: string; amphoe?: string }) => {
  const area = composeArea(withBoriwen(d.village ?? ""), d.tambon, d.amphoe);
  return d.desc.replace(/\s*\n\s*/g, " ").trim() + (area ? " " + area : "");
};


/** คำที่ตัวแยกคำภาษาไทยของเบราว์เซอร์แยกผิด (เช่น "ผลก|ระ|ทบ") ห้ามตัดบรรทัดกลางคำเหล่านี้ */
export const PROTECT = new Set<string>([
  "ผลกระทบ", "บริเวณ", "ผู้ใช้", "ผู้ป่วย", "ผู้ปฏิบัติงาน", "ผู้จัดการ", "ธนาคาร", "อุปกรณ์", "ปฏิบัติงาน", "ภูมิภาค", "โรงพยาบาล", "โรงเรียน", "เทศบาล", "สุขภาพ", "ส่งเสริมสุขภาพ", "รายละเอียด", "ประชาสัมพันธ์", "ประสิทธิภาพ", "อาจสามารถ", "ท่าอุเทน", "นครพนม",
  "เวินพระบาท", "กุรุคุ", "นาทราย", "นาราชควาย", "วังตามัว", "ขามเฒ่า", "รามราช", "ในเมือง", "โพธิ์ตาก", "หนองญาติ", "บ้านผึ้ง", "คำเตย", "ดงขวาง"
]);
let protRe: RegExp | null = null;
const escRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** เพิ่มคำที่ต้องไม่ถูกตัดกลางคำ (เช่น ชื่อตำบลที่แอดมินเพิ่มเอง) */
export function addProtectedWords(list: string[]) {
  let ch = false;
  for (const w of list) { const t = w.trim(); if (t.length >= 3 && !PROTECT.has(t)) { PROTECT.add(t); ch = true; } }
  if (ch) protRe = null;
}
export function protRegex() {
  return (protRe ??= new RegExp("(" + Array.from(PROTECT).sort((x, y) => y.length - x.length).map(escRe).join("|") + ")"));
}
/** แยกข้อความไทยเป็นคำ (คำที่ห้ามตัดถือเป็นคำเดียว) — ส่วนที่ไม่ใช่คำ เช่น ช่องว่าง คืนมาเป็น word:false */
export function thaiTokens(s: string): { t: string; word: boolean }[] {
  const out: { t: string; word: boolean }[] = [];
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("th", { granularity: "word" }) : null;
  s.split(protRegex()).forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 1) { out.push({ t: part, word: true }); return; }
    if (!seg) { out.push({ t: part, word: false }); return; }
    for (const g of seg.segment(part)) out.push({ t: g.segment, word: !!g.isWordLike });
  });
  return out;
}

/** ข้อความในรายการประกาศ: ทั่วไป = "ประกาศการไฟฟ้า (ทั่วไป) · บ้านโพธิ์ตาก · 14 ธ.ค. 69", เฉพาะไลน์ = "หนังสือถึง … · บ้าน…" */
export function noticeListLabel(kind: "general" | "line", data: GeneralData | LineData): string {
  if (kind === "general") {
    const g = data as GeneralData;
    const n = g.periods?.length ?? 0;
    return ["ประกาศการไฟฟ้า (ทั่วไป)", (g.village || g.area || "").trim(), thaiDateShort(g.periods?.[0]?.date || ""), n > 1 ? `${n} ช่วง` : ""].filter(Boolean).join(" · ");
  }
  const d = data as LineData;
  return ["หนังสือถึง " + d.to, (d.village || "").trim()].filter(Boolean).join(" · ");
}

/** ช่องในแบบฟอร์ม Word ที่ตรงกับหนังสือเฉพาะไลน์ของระบบ (แบบฟอร์มที่มีเฉพาะช่องเหล่านี้ใช้หน้าจอเดียวกับแบบมาตรฐานได้) */
export const LINE_TPL_FIELDS = ["วันที่หนังสือ", "เรียน", "งานที่ดำเนินการ", "วันที่ดับไฟ", "เวลาเริ่ม", "เวลาสิ้นสุด", "ผู้ใช้ไฟฟ้าที่ได้รับผลกระทบ"];
export const LINE_TPL_CORE = LINE_TPL_FIELDS.filter(x => x !== "วันที่หนังสือ");
/** ข้อมูลหนังสือเฉพาะไลน์ -> ค่าที่ใส่ช่อง {{…}} ของแบบฟอร์ม Word */
export const lineToRow = (d: LineData): Record<string, string> => ({
  "วันที่หนังสือ": d.letterDate, "เรียน": d.to, "งานที่ดำเนินการ": lineWork(d), "วันที่ดับไฟ": d.date,
  "เวลาเริ่ม": d.start, "เวลาสิ้นสุด": d.end, "ผู้ใช้ไฟฟ้าที่ได้รับผลกระทบ": d.affected
});
