"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { downloadBlob } from "@/lib/plan-image";
import { buildNoticeDocx, buildLineBundleDocx, buildTemplateDocx, buildTemplateBundleDocx } from "@/lib/notice-docx";
import { fetchTemplateBytes } from "@/lib/notice-template-db";
import {
  DEFAULT_AMPHOE, DEFAULT_TAMBON, GEN_WORK, KIND_LABEL, cleanPlaceName, lineToRow, composeArea, isTime, noticeFileName, splitLocal, todayIso
} from "@/lib/notice";
import type { GeneralData, LineData, Notice, NoticeKind, Signer } from "@/lib/notice";
import type { WorkPlan } from "@/types/plan";
import { NoticePaper, addProtectedWords } from "./NoticePaper";
import { TplPaper } from "./TplPaper";

type Props = {
  plan: WorkPlan; kind: NoticeKind; notice: Notice | null; seed?: LineData | null;
  signers: Signer[]; supabase: SupabaseClient; profileId: string;
  /** แผนยังไม่ถูกบันทึก (ฟอร์มสร้างแผนใหม่): ไม่บันทึกลงฐานข้อมูล แต่ส่งข้อมูลกลับไปให้ฟอร์มเก็บไว้ บันทึกพร้อมแผน */
  initial?: GeneralData | LineData | null; local?: boolean; onLocal?: (kind: NoticeKind, data: GeneralData | LineData) => void;
  onClose: () => void; onSaved: (n: Notice) => void; onSignersChanged: () => void;
  /** หนังสือเฉพาะไลน์หลายฉบับในแผนเดียว (เปิดทีละหน้าเหมือนหนังสือ) */
  letters?: LinePage[]; startIdx?: number; addNew?: boolean;
  /** โหมดแผนใหม่: ส่งหนังสือเฉพาะไลน์ทุกฉบับกลับให้ฟอร์ม */
  onLocalLines?: (list: LineData[]) => void;
  /** ดูอย่างเดียว (ผู้ใช้ทั่วไป): แก้/บันทึก/เพิ่ม/ลบไม่ได้ แต่พลิกหน้า ดาวน์โหลด Word/PDF ได้ */
  readOnly?: boolean;
  /** ซ่อนปุ่มดาวน์โหลด Word/PDF (ผู้ใช้ทั่วไปดูได้อย่างเดียว) */
  noDownload?: boolean;
  /** หนังสือเฉพาะไลน์จากแบบฟอร์มที่อัปโหลด/สำเนา: หน้าจอเดียวกับแบบมาตรฐาน แต่ไฟล์ Word ออกจากแบบฟอร์มนั้น */
  tpl?: { id: string; name: string } | null;
};
export type LinePage = { id?: string; data: LineData };

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

const PAPER_W = 794; // 210mm ที่ 96dpi

function initialData(plan: WorkPlan, kind: NoticeKind, notice: Notice | null, seed: LineData | null | undefined, signers: Signer[], initial?: GeneralData | LineData | null): GeneralData | LineData {
  const legacy = (d: GeneralData | LineData) => { // ประกาศเก่าที่เก็บพื้นที่เป็นข้อความเดียว
    const g = d as GeneralData;
    if (kind === "general" && g.village === undefined) g.village = g.area ?? "";
    return d;
  };
  if (initial) return legacy(JSON.parse(JSON.stringify(initial)));
  if (notice) return legacy(JSON.parse(JSON.stringify(notice.data)));
  const o = plan.outage;
  const s = splitLocal(o?.outage_start ?? plan.start_at);
  const e = splitLocal(o?.outage_end ?? plan.end_at);
  const sg0 = signers[0] ? { name: signers[0].name, position: signers[0].position } : { name: "", position: "" };
  if (kind === "general") {
    return {
      work: GEN_WORK, area: composeArea(o?.area ?? plan.location ?? "", "", DEFAULT_AMPHOE[0]), village: o?.area ?? plan.location ?? "", tambon: "", amphoe: DEFAULT_AMPHOE[0], announceDate: todayIso(), signer: sg0,
      periods: [{ date: s.date, start: s.time, end: e.time, places: o?.area ? `ผู้ใช้ไฟ ${o.area}` : "" }]
    } satisfies GeneralData;
  }
  if (seed) return { ...seed, to: "", affected: "" };
  return {
    letterDate: todayIso(), to: "",
    desc: `ปรับปรุงระบบจำหน่ายไฟฟ้า เพิ่มประสิทธิภาพการจ่ายไฟ โดยจะดำเนินการ${plan.title}`,
    date: s.date, start: s.time, end: e.time, affected: "", signer: sg0,
    village: "", tambon: "", amphoe: DEFAULT_AMPHOE[0]
  } satisfies LineData;
}

function problems(kind: NoticeKind, data: GeneralData | LineData): string {
  if (kind === "general") {
    const d = data as GeneralData;
    if (!(d.village ?? d.area).trim()) return "กรุณาระบุชื่อบ้านที่ปรับปรุง";
    if (d.tambon !== undefined && !d.tambon) return "กรุณาเลือกตำบล";
    if (d.amphoe !== undefined && !d.amphoe) return "กรุณาเลือกอำเภอ";
    if (!d.announceDate) return "กรุณาเลือกวันที่ประกาศ";
    if (!d.signer.name) return "กรุณาเลือกผู้ลงนาม";
    if (!d.periods.length) return "ต้องมีช่วงดับไฟอย่างน้อย 1 ช่วง";
    for (const [i, p] of d.periods.entries()) {
      if (!p.date) return `ช่วงที่ ${i + 1}: กรุณาเลือกวันที่`;
      if (!isTime(p.start) || !isTime(p.end)) return `ช่วงที่ ${i + 1}: เวลาต้องเป็นรูปแบบ 09:00`;
      if (!p.places.trim()) return `ช่วงที่ ${i + 1}: กรุณาระบุบริเวณที่ดับไฟ`;
    }
    return "";
  }
  const d = data as LineData;
  if (!d.letterDate) return "กรุณาเลือกวันที่หนังสือ";
  if (!d.to.trim()) return "กรุณาระบุผู้รับ (เรียน)";
  if (!d.desc.trim()) return "กรุณาระบุรายละเอียดงาน";
  if (d.tambon !== undefined) {
    if (!(d.village ?? "").trim()) return "กรุณาระบุชื่อบ้าน";
    if (!d.tambon) return "กรุณาเลือกตำบล";
    if (!d.amphoe) return "กรุณาเลือกอำเภอ";
  }
  if (!d.date) return "กรุณาเลือกวันที่ดับไฟ";
  if (!isTime(d.start) || !isTime(d.end)) return "เวลาต้องเป็นรูปแบบ 09:00";
  if (!d.affected.trim()) return "กรุณาระบุผู้ใช้ไฟฟ้าที่ได้รับผลกระทบ";
  if (!d.signer.name) return "กรุณาเลือกผู้ลงนาม";
  return "";
}

function TimeField({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const bad = value !== "" && !isTime(value);
  return <input id={id} className={bad ? "ne-bad" : ""} inputMode="numeric" placeholder="09:00" maxLength={5} value={value}
    onChange={e => onChange(e.target.value.replace(/[^\d:.]/g, ""))} aria-invalid={bad} />;
}

export function NoticeEditor({ plan, kind, notice, seed, signers, supabase, profileId, initial, local, onLocal, onClose, onSaved, onSignersChanged, letters, startIdx, addNew, onLocalLines, readOnly, noDownload, tpl }: Props) {
  const [init] = useState(() => {
    if (kind !== "line") return null;
    const base: LinePage[] = letters ? letters.map(x => ({ id: x.id, data: clone(x.data) }))
      : notice ? [{ id: notice.id, data: clone(notice.data as LineData) }] : initial ? [{ data: clone(initial as LineData) }] : [];
    const isNew = !!addNew || base.length === 0;
    if (isNew) base.push({ data: initialData(plan, "line", null, base.length ? base[base.length - 1].data : seed, signers, null) as LineData });
    return { pages: base, cur: isNew ? base.length - 1 : Math.min(startIdx ?? 0, base.length - 1) };
  });
  const [pages, setPages] = useState<LinePage[]>(init?.pages ?? []);
  const [cur, setCur] = useState(init?.cur ?? 0);
  const [removed, setRemoved] = useState<string[]>([]);
  const [data, setData] = useState<GeneralData | LineData>(() => init ? init.pages[init.cur].data : initialData(plan, kind, notice, seed, signers, initial));
  const [hl, setHl] = useState(false);
  const [saved, setSaved] = useState<Notice | null>(notice);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [showSigners, setShowSigners] = useState(false);
  const [sName, setSName] = useState("");
  const [sPos, setSPos] = useState("");
  const [scale, setScale] = useState(1);
  const [tplBytes, setTplBytes] = useState<ArrayBuffer | null>(null);
  type Place = { id?: string; name: string };
  const [tambons, setTambons] = useState<Place[]>(DEFAULT_TAMBON.map(name => ({ name })));
  const [amphoes, setAmphoes] = useState<Place[]>(DEFAULT_AMPHOE.map(name => ({ name })));
  const [showPlaces, setShowPlaces] = useState(false);
  const [pNew, setPNew] = useState({ tambon: "", amphoe: "" });
  const boxRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => { setHost(document.body); }, []);
  useEffect(() => { // โหลดไฟล์แบบฟอร์มมาเรนเดอร์ตัวอย่าง (แก้แบบฟอร์มแล้วตัวอย่างต้องเปลี่ยนตาม)
    if (!tpl) return; let off = false;
    fetchTemplateBytes(supabase, tpl.id).then(b => { if (!off) setTplBytes(b); }).catch(e => { if (!off) setErr(e instanceof Error ? e.message : "โหลดแบบฟอร์มไม่สำเร็จ"); });
    return () => { off = true; };
  }, [tpl?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadPlaces = async () => {
    const { data: rows, error } = await supabase.from("notice_places").select("id, kind, name, sort_order").order("sort_order").order("name");
    if (error || !rows || rows.length === 0) return; // ยังไม่ได้รัน migration 026 → ใช้รายการเริ่มต้น
    const r = rows as { id: string; kind: string; name: string }[];
    addProtectedWords(r.map(x => x.name));
    setTambons(r.filter(x => x.kind === "tambon").map(x => ({ id: x.id, name: x.name })));
    setAmphoes(r.filter(x => x.kind === "amphoe").map(x => ({ id: x.id, name: x.name })));
  };
  useEffect(() => { void loadPlaces(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setPlace = (patch: { village?: string; tambon?: string; amphoe?: string }) => setData(d => {
    const n = { ...d, ...patch } as GeneralData;
    if (kind === "general") n.area = composeArea(n.village ?? "", n.tambon, n.amphoe);
    return n;
  });
  async function addPlace(kind: "tambon" | "amphoe") {
    const name = cleanPlaceName(kind, pNew[kind]); if (!name) return;
    const list = kind === "tambon" ? tambons : amphoes;
    if (list.some(p => p.name === name)) { setErr("มีรายการนี้อยู่แล้ว"); return; }
    const { error } = await supabase.from("notice_places").insert({ kind, name, sort_order: list.length + 1 });
    if (error) { setErr(error.message.includes("notice_places") ? "ยังไม่ได้รัน migration 026 ใน Supabase" : error.message); return; }
    setErr(""); setPNew(v => ({ ...v, [kind]: "" })); await loadPlaces();
  }
  async function delPlace(p: Place) {
    if (!p.id) { setErr("ยังไม่ได้รัน migration 026 ใน Supabase"); return; }
    const { error } = await supabase.from("notice_places").delete().eq("id", p.id);
    if (error) { setErr(error.message); return; }
    setErr(""); await loadPlaces();
  }
  useLayoutEffect(() => {
    const el = boxRef.current; if (!el) return;
    const calc = () => setScale(Math.min(1, el.clientWidth / PAPER_W));
    calc();
    const ro = new ResizeObserver(calc); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const set = <T extends GeneralData | LineData>(patch: Partial<T>) => setData(d => ({ ...d, ...patch }));
  const g = data as GeneralData;
  const l = data as LineData;
  const signerIdx = Math.max(0, signers.findIndex(s => s.name === data.signer.name && s.position === data.signer.position));
  const setPeriod = (i: number, patch: Partial<GeneralData["periods"][number]>) =>
    setData(d => ({ ...(d as GeneralData), periods: (d as GeneralData).periods.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));

  const commit = (): LinePage[] => pages.map((p, i) => (i === cur ? { ...p, data: data as LineData } : p));
  const goto = (i: number) => { const list = commit(); setPages(list); setCur(i); setData(list[i].data); setErr(""); setMsg(""); };
  const addPage = () => {
    const list = commit();
    const nd = { ...clone(list[cur].data), to: "", affected: "" };
    list.push({ data: nd }); setPages(list); setCur(list.length - 1); setData(nd); setErr(""); setMsg("");
  };
  const removePage = () => {
    if (pages.length <= 1 || !window.confirm(`ลบหนังสือฉบับที่ ${cur + 1} ?`)) return;
    const list = commit(); const gone = list[cur];
    if (gone.id) setRemoved(r => [...r, gone.id as string]);
    list.splice(cur, 1); const ni = Math.min(cur, list.length - 1);
    setPages(list); setCur(ni); setData(list[ni].data);
  };
  const firstProblem = (list: LinePage[]): { i: number; msg: string } | null => {
    for (const [i, p] of list.entries()) { const m = problems("line", p.data); if (m) return { i, msg: list.length > 1 ? `ฉบับที่ ${i + 1}: ${m}` : m }; }
    return null;
  };

  async function saveLines(): Promise<null> {
    const list = commit();
    const bad = firstProblem(list);
    if (bad) { setPages(list); setCur(bad.i); setData(list[bad.i].data); setErr(bad.msg); return null; }
    if (local) { if (onLocalLines) onLocalLines(list.map(p => p.data)); else onLocal?.("line", data); onClose(); return null; }
    setBusy(true);
    const out: LinePage[] = [];
    let last: Notice | null = null;
    for (const p of list) {
      const res = p.id
        ? await supabase.from("outage_notices").update({ data: p.data, updated_at: new Date().toISOString() }).eq("id", p.id).select("id, plan_id, kind, template_id, data, updated_at").single()
        : await supabase.from("outage_notices").insert({ plan_id: plan.id || null, kind: "line", template_id: tpl?.id ?? null, data: p.data, created_by: profileId }).select("id, plan_id, kind, template_id, data, updated_at").single();
      if (res.error || !res.data) { setBusy(false); setPages([...out, ...list.slice(out.length)]); setErr(res.error?.message ?? "บันทึกไม่สำเร็จ"); return null; }
      last = res.data as unknown as Notice; out.push({ id: last.id, data: p.data });
    }
    for (const id of removed) { const { error } = await supabase.from("outage_notices").delete().eq("id", id); if (error) { setBusy(false); setErr(error.message); return null; } }
    setRemoved([]); setPages(out); setBusy(false);
    if (last) onSaved(last);
    setMsg(`บันทึกแล้ว ${out.length} ฉบับ`);
    return null;
  }

  async function save(): Promise<Notice | null> {
    if (kind === "line") return saveLines();
    setErr(""); setMsg("");
    const p = problems(kind, data); if (p) { setErr(p); return null; }
    if (local) { onLocal?.(kind, data); onClose(); return null; }
    setBusy(true);
    const res = saved
      ? await supabase.from("outage_notices").update({ data, updated_at: new Date().toISOString() }).eq("id", saved.id).select("id, plan_id, kind, data, updated_at").single()
      : await supabase.from("outage_notices").insert({ plan_id: plan.id || null, kind, data, created_by: profileId }).select("id, plan_id, kind, data, updated_at").single();
    setBusy(false);
    if (res.error || !res.data) { setErr(res.error?.message ?? "บันทึกไม่สำเร็จ"); return null; }
    const n = res.data as unknown as Notice;
    setSaved(n); onSaved(n); setMsg("บันทึกแล้ว");
    return n;
  }

  async function word() {
    setErr(""); setMsg("");
    if (kind === "line" && tpl) { // แบบฟอร์มที่อัปโหลด: ออก Word จากแบบฟอร์มนั้น (หลายฉบับรวมเป็นไฟล์เดียว)
      const list = commit(); const bad = firstProblem(list); if (bad) { goto(bad.i); setErr(bad.msg); return; }
      setBusy(true);
      try {
        const bytes = await fetchTemplateBytes(supabase, tpl.id);
        const items = list.map(pg => ({ values: lineToRow(pg.data), signer: pg.data.signer }));
        if (list.length > 1) { downloadBlob(await buildTemplateBundleDocx(bytes, items), `หนังสือแจ้งหน่วยงาน_${list.length}ฉบับ.docx`); setMsg(`สร้างไฟล์ Word ${list.length} ฉบับ (รวมเป็นไฟล์เดียว) แล้ว`); }
        else { downloadBlob(await buildTemplateDocx(bytes, items[0].values, items[0].signer), noticeFileName("line", list[0].data, "docx")); setMsg("สร้างไฟล์ Word แล้ว"); }
      } catch (e) { setErr(e instanceof Error ? e.message : "สร้างไฟล์ Word ไม่สำเร็จ"); }
      setBusy(false); return;
    }
    if (kind === "line" && pages.length > 1) { // หลายฉบับ: รวมเป็นไฟล์ Word เดียว
      const list = commit(); const bad = firstProblem(list); if (bad) { goto(bad.i); setErr(bad.msg); return; }
      setBusy(true);
      try {
        downloadBlob(await buildLineBundleDocx(list.map(pg => pg.data)), `หนังสือแจ้งหน่วยงาน_${list.length}ฉบับ.docx`);
        setMsg(`สร้างไฟล์ Word ${list.length} ฉบับ (รวมเป็นไฟล์เดียว) แล้ว`);
      } catch (e) { setErr(e instanceof Error ? e.message : "สร้างไฟล์ Word ไม่สำเร็จ"); }
      setBusy(false); return;
    }
    const p = problems(kind, data); if (p) { setErr(p); return; }
    setBusy(true);
    try { downloadBlob(await buildNoticeDocx(kind, data), noticeFileName(kind, data, "docx")); setMsg("สร้างไฟล์ Word แล้ว"); }
    catch (e) { setErr(e instanceof Error ? e.message : "สร้างไฟล์ Word ไม่สำเร็จ"); }
    setBusy(false);
  }

  async function pdf() {
    setErr(""); setMsg("");
    if (kind === "line") { const bad = firstProblem(commit()); if (bad) { goto(bad.i); setErr(bad.msg); return; } }
    else { const p = problems(kind, data); if (p) { setErr(p); return; } }
    try { await document.fonts?.ready; } catch { /* ใช้ฟอนต์สำรอง */ }
    document.title = noticeFileName(kind, data, "pdf").replace(/\.pdf$/, "");
    document.body.classList.add("printing-notice");
    const done = () => { document.body.classList.remove("printing-notice"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setMsg("เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์");
  }

  async function addSigner() {
    if (!sName.trim() || !sPos.trim()) { setErr("กรอกชื่อและตำแหน่งผู้ลงนามให้ครบ"); return; }
    const { error } = await supabase.from("notice_signers").insert({ name: sName.trim(), position: sPos.trim(), sort_order: signers.length + 1 });
    if (error) { setErr(error.message); return; }
    setSName(""); setSPos(""); setErr(""); onSignersChanged();
  }
  async function delSigner(id: string) {
    if (signers.length <= 1) { setErr("ต้องเหลือผู้ลงนามอย่างน้อย 1 คน"); return; }
    const { error } = await supabase.from("notice_signers").delete().eq("id", id);
    if (error) { setErr(error.message); return; }
    setErr(""); onSignersChanged();
  }

  const placeFields = (
    <>
    <div className="ne-row">
      <div className="field"><label htmlFor="ne-tambon">ตำบล *</label>
        <select id="ne-tambon" value={g.tambon ?? ""} onChange={e => setPlace({ tambon: e.target.value })}>
          <option value="">เลือกตำบล</option>
          {g.tambon && !tambons.some(p => p.name === g.tambon) && <option value={g.tambon}>ตำบล{g.tambon}</option>}
          {tambons.map(p => <option key={p.name} value={p.name}>ตำบล{p.name}</option>)}
        </select></div>
      <div className="field"><label htmlFor="ne-amphoe">อำเภอ *</label>
        <select id="ne-amphoe" value={g.amphoe ?? ""} onChange={e => setPlace({ amphoe: e.target.value })}>
          <option value="">เลือกอำเภอ</option>
          {g.amphoe && !amphoes.some(p => p.name === g.amphoe) && <option value={g.amphoe}>อำเภอ{g.amphoe}</option>}
          {amphoes.map(p => <option key={p.name} value={p.name}>อำเภอ{p.name}</option>)}
        </select></div>
    </div>
    <button type="button" className="link-btn" onClick={() => setShowPlaces(v => !v)}>{showPlaces ? "ซ่อนการจัดการตำบล/อำเภอ" : "จัดการรายชื่อตำบล/อำเภอ"}</button>
    {showPlaces && (
      <div className="ne-signers">
        {(["tambon", "amphoe"] as const).map(k => (
          <div key={k}>
            <b>{k === "tambon" ? "ตำบล" : "อำเภอ"}</b>
            {(k === "tambon" ? tambons : amphoes).map(p => <div key={p.name} className="ne-srow"><span>{k === "tambon" ? "ตำบล" : "อำเภอ"}{p.name}</span>
              <button type="button" className="btn secondary" onClick={() => void delPlace(p)}>ลบ</button></div>)}
            <input aria-label={k === "tambon" ? "เพิ่มตำบล" : "เพิ่มอำเภอ"} placeholder={k === "tambon" ? "ชื่อตำบลใหม่ เช่น ท่าค้อ" : "ชื่ออำเภอใหม่ เช่น ท่าอุเทน"} value={pNew[k]}
              onChange={e => setPNew(v => ({ ...v, [k]: e.target.value }))} />
            <button type="button" className="btn secondary" onClick={() => void addPlace(k)}>เพิ่ม{k === "tambon" ? "ตำบล" : "อำเภอ"}</button>
          </div>
        ))}
      </div>
    )}
    </>
  );

  const signerSelect = (
    <div className="field"><label htmlFor="ne-sign">ผู้ลงนาม</label>
      <select id="ne-sign" value={signers.length ? signerIdx : ""} onChange={e => { const s = signers[Number(e.target.value)]; if (s) set({ signer: { name: s.name, position: s.position } }); }}>
        {signers.length === 0 && <option value="">ยังไม่มีรายชื่อผู้ลงนาม</option>}
        {signers.map((s, i) => <option key={s.id} value={i}>{s.name} · {s.position.split("\n")[0]}</option>)}
      </select>
      <button type="button" className="link-btn" onClick={() => setShowSigners(v => !v)}>{showSigners ? "ซ่อนการจัดการผู้ลงนาม" : "จัดการรายชื่อผู้ลงนาม"}</button>
      {showSigners && (
        <div className="ne-signers">
          {signers.map(s => <div key={s.id} className="ne-srow"><span><b>{s.name}</b><small>{s.position.replace(/\n/g, " ")}</small></span>
            <button type="button" className="btn secondary" onClick={() => void delSigner(s.id)}>ลบ</button></div>)}
          <input aria-label="ชื่อผู้ลงนาม" placeholder="ชื่อ เช่น นายสมหวัง โคตรลาคำ" value={sName} onChange={e => setSName(e.target.value)} />
          <input aria-label="ตำแหน่งผู้ลงนาม" placeholder="ตำแหน่ง เช่น ผู้จัดการ การไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม" value={sPos} onChange={e => setSPos(e.target.value)} />
          <button type="button" className="btn secondary" onClick={() => void addSigner()}>เพิ่มผู้ลงนาม</button>
        </div>
      )}
    </div>
  );

  return (
    <div className="overlay notice-overlay" role="dialog" aria-modal="true" aria-label={tpl?.name ?? KIND_LABEL[kind]}>
      <section className="modal notice-modal">
        <div className="modal-head"><div><h2>{tpl?.name ?? KIND_LABEL[kind]}</h2><p className="muted ne-sub">{plan.id ? `แผนงาน: ${plan.title}` : "ยังไม่ผูกแผนงาน (ผูกทีหลังได้ที่หน้ารายการประกาศ)"}</p></div>
          <button className="icon-btn" onClick={onClose} aria-label="ปิด">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button></div>

        <div className="ne-grid">
          <div className="ne-form">
            <p className="ne-legend">{readOnly ? (noDownload ? "ดูอย่างเดียว" : "ดูอย่างเดียว — ดาวน์โหลด Word/PDF ได้") : "ข้อความที่ไม่มีช่องให้กรอกล็อกตามแบบของ กฟภ."}</p>

            <fieldset className="ne-fs" disabled={readOnly}>
            {kind === "general" ? (
              <>
                <div className="field"><label htmlFor="ne-work">รายละเอียดงาน (ย่อหน้าแรก ต่อจากชื่อหน่วยงาน)</label>
                  <textarea id="ne-work" value={g.work ?? GEN_WORK} onChange={e => set<GeneralData>({ work: e.target.value })} /></div>
                <div className="field"><label htmlFor="ne-village">ชื่อบ้าน / บริเวณที่ปรับปรุง (ย่อหน้าแรก) *</label>
                  <input id="ne-village" value={g.village ?? g.area} onChange={e => setPlace({ village: e.target.value })} placeholder="เช่น บ้านท่าค้อ (คุ้มโคกไก่เฝ่า)" /></div>
                {placeFields}
                {g.periods.map((p, i) => (
                  <fieldset key={i} className="ne-period">
                    <legend>ช่วงดับไฟที่ {i + 1}</legend>
                    <div className="ne-row">
                      <div className="field"><label htmlFor={`ne-d${i}`}>วันที่</label><input id={`ne-d${i}`} type="date" value={p.date} onChange={e => setPeriod(i, { date: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`ne-s${i}`}>เริ่ม</label><TimeField id={`ne-s${i}`} value={p.start} onChange={v => setPeriod(i, { start: v })} /></div>
                      <div className="field"><label htmlFor={`ne-e${i}`}>ถึง</label><TimeField id={`ne-e${i}`} value={p.end} onChange={v => setPeriod(i, { end: v })} /></div>
                    </div>
                    <div className="field"><label htmlFor={`ne-p${i}`}>บริเวณที่ดับไฟ (บรรทัดละ 1 รายการ)</label>
                      <textarea id={`ne-p${i}`} value={p.places} onChange={e => setPeriod(i, { places: e.target.value })} placeholder={"ผู้ใช้ไฟ บ้านท่าค้อทั้งหมู่บ้าน\nองค์การบริหารส่วนตำบลท่าค้อ"} /></div>
                    <div className="field"><label htmlFor={`ne-c${i}`}>จัดรายการเป็น</label>
                      <select id={`ne-c${i}`} value={p.cols === 2 ? 2 : 1} onChange={e => setPeriod(i, { cols: e.target.value === "2" ? 2 : 1 })}>
                        <option value={1}>1 คอลัมน์ (เรียงลงมา)</option>
                        <option value={2}>2 คอลัมน์ (แบ่งสองฝั่ง)</option>
                      </select></div>
                    {g.periods.length > 1 && <button type="button" className="btn secondary" onClick={() => set<GeneralData>({ periods: g.periods.filter((_, j) => j !== i) })}>ลบช่วงนี้</button>}
                  </fieldset>
                ))}
                <button type="button" className="btn secondary ne-add" onClick={() => { const p = g.periods[g.periods.length - 1]; set<GeneralData>({ periods: [...g.periods, { date: p?.date ?? "", start: p?.start ?? "", end: p?.end ?? "", places: "", cols: p?.cols }] }); }}>+ เพิ่มช่วงดับไฟ</button>
                <div className="ne-row">
                  <div className="field"><label htmlFor="ne-ad">ประกาศ ณ วันที่</label><input id="ne-ad" type="date" value={g.announceDate} onChange={e => set<GeneralData>({ announceDate: e.target.value })} /></div>
                </div>
                {signerSelect}
              </>
            ) : (
              <>
                <div className="ne-row">
                  <div className="field"><label htmlFor="ne-ld">วันที่หนังสือ</label><input id="ne-ld" type="date" value={l.letterDate} onChange={e => set<LineData>({ letterDate: e.target.value })} /></div>
                  <div className="field"><label htmlFor="ne-to">เรียน *</label><input id="ne-to" value={l.to} onChange={e => set<LineData>({ to: e.target.value })} placeholder="เช่น นายกองค์การบริหารส่วนตำบลคำเตย" /></div>
                </div>
                <div className="field"><label htmlFor="ne-desc">รายละเอียดงาน (ต่อจาก “จะทำการ…”) *</label>
                  <textarea id="ne-desc" value={l.desc} onChange={e => set<LineData>({ desc: e.target.value })} /></div>
                <div className="field"><label htmlFor="ne-lvillage">ชื่อบ้าน / บริเวณ (ต่อท้ายรายละเอียดงาน) *</label>
                  <input id="ne-lvillage" value={l.village ?? ""} onChange={e => setPlace({ village: e.target.value })} placeholder="เช่น บ้านสำราญ" /></div>
                {placeFields}
                <div className="ne-row">
                  <div className="field"><label htmlFor="ne-date">วันที่ดับไฟ</label><input id="ne-date" type="date" value={l.date} onChange={e => set<LineData>({ date: e.target.value })} /></div>
                  <div className="field"><label htmlFor="ne-t1">ตั้งแต่</label><TimeField id="ne-t1" value={l.start} onChange={v => set<LineData>({ start: v })} /></div>
                  <div className="field"><label htmlFor="ne-t2">ถึง</label><TimeField id="ne-t2" value={l.end} onChange={v => set<LineData>({ end: v })} /></div>
                </div>
                <div className="field"><label htmlFor="ne-aff">ผู้ใช้ไฟฟ้าในพื้นที่ที่ได้รับผลกระทบ *</label>
                  <input id="ne-aff" value={l.affected} onChange={e => set<LineData>({ affected: e.target.value })} placeholder="เช่น องค์การบริหารส่วนตำบลคำเตย" /></div>
                {signerSelect}
                <p className="muted ne-fixed">{tpl ? "ตัวอย่างแสดงตามแบบฟอร์มของคุณ (แก้แบบฟอร์มแล้วตัวอย่างเปลี่ยนตาม)" : "เลขที่หนังสือ มท.5306.46/กฟจ.นพ. และข้อความอื่นล็อกตามแบบ"}</p>
              </>
            )}
            </fieldset>

            {err && <p className="error" role="alert">{err}</p>}
            {msg && <p className="ok-box ne-msg" role="status">{msg}</p>}
            <div className="chips ne-actions">
              {!readOnly && <button className="btn" disabled={busy} onClick={() => void save()}>{busy ? "กำลังทำงาน..." : local ? "ใช้ประกาศนี้" : saved ? "บันทึกการแก้ไข" : "บันทึก"}</button>}
              {!noDownload && (
                <button className="btn secondary ne-ico" disabled={busy} onClick={() => void word()}
                  title={kind === "line" && pages.length > 1 ? `ดาวน์โหลด Word ทุกฉบับ (${pages.length} ฉบับ รวมเป็นไฟล์เดียว)` : "ดาวน์โหลด Word"}
                  aria-label={kind === "line" && pages.length > 1 ? `ดาวน์โหลด Word ทุกฉบับ ${pages.length} ฉบับ` : "ดาวน์โหลด Word"}>
                  <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
                    <rect x="2" y="3" width="17" height="22" rx="2.5" fill="#2b579a" />
                    <text x="10.5" y="19" textAnchor="middle" fontSize="13" fontWeight="700" fontFamily="Arial, sans-serif" fill="#fff">W</text>
                    <circle cx="21" cy="20" r="6" fill="#fff" stroke="#2b579a" strokeWidth="1.6" />
                    <path d="M21 16.8v6M18.6 21l2.4 2.4 2.4-2.4" fill="none" stroke="#2b579a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {kind === "line" && pages.length > 1 && <span className="ne-ico-n">{pages.length}</span>}
                </button>
              )}
              {!noDownload && (
                <button className="btn secondary ne-ico" disabled={busy} onClick={() => void pdf()}
                  title={kind === "line" && pages.length > 1 ? "PDF / พิมพ์ ทุกฉบับ" : "PDF / พิมพ์"} aria-label="PDF หรือพิมพ์">
                  <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
                    <path d="M8 10V4h12v6" fill="#fff" stroke="#c0392b" strokeWidth="1.8" strokeLinejoin="round" />
                    <rect x="3" y="10" width="22" height="10" rx="2.5" fill="#c0392b" />
                    <rect x="8" y="16" width="12" height="9" rx="1" fill="#fff" stroke="#c0392b" strokeWidth="1.8" />
                    <text x="14" y="18.6" textAnchor="middle" fontSize="6" fontWeight="700" fontFamily="Arial, sans-serif" fill="#fff">PDF</text>
                    <circle cx="22" cy="13.2" r="1" fill="#fff" />
                  </svg>
                </button>
              )}
              <button className="btn secondary" onClick={onClose}>ปิด</button>
            </div>
          </div>

          <div className="ne-preview" ref={boxRef}>
            <div className="ne-prevbar">
              {!tpl && <label className="ne-hl-toggle"><input type="checkbox" checked={hl} onChange={e => setHl(e.target.checked)} /> แสดงสีเหลืองที่ช่องซึ่งแก้ได้</label>}
              {kind === "line" && (
                <div className="ne-pager" role="group" aria-label="เลือกหนังสือแต่ละฉบับ">
                  <button type="button" className="btn secondary" disabled={cur === 0} onClick={() => goto(cur - 1)} aria-label="ฉบับก่อนหน้า">‹ ก่อนหน้า</button>
                  <span className="ne-pgno">ฉบับที่ {cur + 1} / {pages.length}</span>
                  <button type="button" className="btn secondary" disabled={cur >= pages.length - 1} onClick={() => goto(cur + 1)} aria-label="ฉบับถัดไป">ถัดไป ›</button>
                  {!readOnly && <button type="button" className="btn secondary" onClick={addPage}>+ เพิ่มหน้า</button>}
                  {!readOnly && pages.length > 1 && <button type="button" className="btn secondary" onClick={removePage}>ลบหน้านี้</button>}
                </div>
              )}
            </div>
            <div className="ne-scale" style={{ height: 1123 * scale }}>
              <div style={{ width: PAPER_W, transform: `scale(${scale})`, transformOrigin: "top left" }}>
                {tpl && kind === "line" ? (tplBytes
                  ? <TplPaper dep={JSON.stringify(data)} make={() => buildTemplateDocx(tplBytes, lineToRow(data as LineData), (data as LineData).signer)} />
                  : <p className="muted" style={{ padding: 24 }}>กำลังโหลดแบบฟอร์ม…</p>)
                  : <NoticePaper kind={kind} data={data} hl={hl} />}
              </div>
            </div>
          </div>
        </div>
      </section>
      {host && createPortal(<div className="notice-print-host" aria-hidden="true">{tpl && kind === "line"
        ? (tplBytes && <TplPaper delay={400} dep={JSON.stringify(commit().map(p => p.data))} make={() => { const items = commit().map(p => ({ values: lineToRow(p.data), signer: p.data.signer })); return items.length > 1 ? buildTemplateBundleDocx(tplBytes, items) : buildTemplateDocx(tplBytes, items[0].values, items[0].signer); }} />)
        : kind === "line" ? commit().map((p, i) => <NoticePaper key={i} kind="line" data={p.data} />) : <NoticePaper kind={kind} data={data} />}</div>, host)}
    </div>
  );
}
