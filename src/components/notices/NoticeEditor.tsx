"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { downloadBlob } from "@/lib/plan-image";
import { buildNoticeDocx } from "@/lib/notice-docx";
import {
  GEN_WORK, KIND_LABEL, isTime, noticeFileName, splitLocal, todayIso
} from "@/lib/notice";
import type { GeneralData, LineData, Notice, NoticeKind, Signer } from "@/lib/notice";
import type { WorkPlan } from "@/types/plan";
import { NoticePaper } from "./NoticePaper";

type Props = {
  plan: WorkPlan; kind: NoticeKind; notice: Notice | null; seed?: LineData | null;
  signers: Signer[]; supabase: SupabaseClient; profileId: string;
  /** แผนยังไม่ถูกบันทึก (ฟอร์มสร้างแผนใหม่): ไม่บันทึกลงฐานข้อมูล แต่ส่งข้อมูลกลับไปให้ฟอร์มเก็บไว้ บันทึกพร้อมแผน */
  initial?: GeneralData | LineData | null; local?: boolean; onLocal?: (kind: NoticeKind, data: GeneralData | LineData) => void;
  onClose: () => void; onSaved: (n: Notice) => void; onSignersChanged: () => void;
};

const PAPER_W = 794; // 210mm ที่ 96dpi

function initialData(plan: WorkPlan, kind: NoticeKind, notice: Notice | null, seed: LineData | null | undefined, signers: Signer[], initial?: GeneralData | LineData | null): GeneralData | LineData {
  if (initial) return JSON.parse(JSON.stringify(initial));
  if (notice) return JSON.parse(JSON.stringify(notice.data));
  const o = plan.outage;
  const s = splitLocal(o?.outage_start ?? plan.start_at);
  const e = splitLocal(o?.outage_end ?? plan.end_at);
  const sg0 = signers[0] ? { name: signers[0].name, position: signers[0].position } : { name: "", position: "" };
  if (kind === "general") {
    return {
      work: GEN_WORK, area: o?.area ?? plan.location ?? "", announceDate: todayIso(), signer: sg0,
      periods: [{ date: s.date, start: s.time, end: e.time, places: o?.area ? `ผู้ใช้ไฟ ${o.area}` : "" }]
    } satisfies GeneralData;
  }
  if (seed) return { ...seed, to: "", affected: "" };
  return {
    letterDate: todayIso(), to: "",
    desc: `ปรับปรุงระบบจำหน่ายไฟฟ้า เพิ่มประสิทธิภาพการจ่ายไฟ โดยจะดำเนินการ${plan.title}`,
    date: s.date, start: s.time, end: e.time, affected: "", signer: sg0
  } satisfies LineData;
}

function problems(kind: NoticeKind, data: GeneralData | LineData): string {
  if (kind === "general") {
    const d = data as GeneralData;
    if (!d.area.trim()) return "กรุณาระบุบริเวณที่ปรับปรุง";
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

export function NoticeEditor({ plan, kind, notice, seed, signers, supabase, profileId, initial, local, onLocal, onClose, onSaved, onSignersChanged }: Props) {
  const [data, setData] = useState<GeneralData | LineData>(() => initialData(plan, kind, notice, seed, signers, initial));
  const [hl, setHl] = useState(false);
  const [saved, setSaved] = useState<Notice | null>(notice);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [showSigners, setShowSigners] = useState(false);
  const [sName, setSName] = useState("");
  const [sPos, setSPos] = useState("");
  const [scale, setScale] = useState(1);
  const boxRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => { setHost(document.body); }, []);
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

  async function save(): Promise<Notice | null> {
    setErr(""); setMsg("");
    const p = problems(kind, data); if (p) { setErr(p); return null; }
    if (local) { onLocal?.(kind, data); onClose(); return null; }
    setBusy(true);
    const res = saved
      ? await supabase.from("outage_notices").update({ data, updated_at: new Date().toISOString() }).eq("id", saved.id).select("id, plan_id, kind, data, updated_at").single()
      : await supabase.from("outage_notices").insert({ plan_id: plan.id, kind, data, created_by: profileId }).select("id, plan_id, kind, data, updated_at").single();
    setBusy(false);
    if (res.error || !res.data) { setErr(res.error?.message ?? "บันทึกไม่สำเร็จ"); return null; }
    const n = res.data as unknown as Notice;
    setSaved(n); onSaved(n); setMsg("บันทึกแล้ว");
    return n;
  }

  async function word() {
    setErr(""); setMsg("");
    const p = problems(kind, data); if (p) { setErr(p); return; }
    setBusy(true);
    try { downloadBlob(await buildNoticeDocx(kind, data), noticeFileName(kind, data, "docx")); setMsg("สร้างไฟล์ Word แล้ว"); }
    catch (e) { setErr(e instanceof Error ? e.message : "สร้างไฟล์ Word ไม่สำเร็จ"); }
    setBusy(false);
  }

  async function pdf() {
    setErr(""); setMsg("");
    const p = problems(kind, data); if (p) { setErr(p); return; }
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
    <div className="overlay notice-overlay" role="dialog" aria-modal="true" aria-label={KIND_LABEL[kind]}>
      <section className="modal notice-modal">
        <div className="modal-head"><div><h2>{KIND_LABEL[kind]}</h2><p className="muted ne-sub">แผนงาน: {plan.title}</p></div>
          <button className="icon-btn" onClick={onClose} aria-label="ปิด">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button></div>

        <div className="ne-grid">
          <div className="ne-form">
            <p className="ne-legend">ข้อความที่ไม่มีช่องให้กรอกล็อกตามแบบของ กฟภ.</p>

            {kind === "general" ? (
              <>
                <div className="field"><label htmlFor="ne-work">รายละเอียดงาน (ย่อหน้าแรก ต่อจากชื่อหน่วยงาน)</label>
                  <textarea id="ne-work" value={g.work ?? GEN_WORK} onChange={e => set<GeneralData>({ work: e.target.value })} /></div>
                <div className="field"><label htmlFor="ne-area">บริเวณที่ปรับปรุง (ย่อหน้าแรก) *</label>
                  <input id="ne-area" value={g.area} onChange={e => set<GeneralData>({ area: e.target.value })} placeholder="เช่น บ้านท่าค้อ ตำบลท่าค้อ อำเภอเมืองนครพนม" /></div>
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
                    {g.periods.length > 1 && <button type="button" className="btn secondary" onClick={() => set<GeneralData>({ periods: g.periods.filter((_, j) => j !== i) })}>ลบช่วงนี้</button>}
                  </fieldset>
                ))}
                <button type="button" className="btn secondary ne-add" onClick={() => { const p = g.periods[g.periods.length - 1]; set<GeneralData>({ periods: [...g.periods, { date: p?.date ?? "", start: p?.start ?? "", end: p?.end ?? "", places: "" }] }); }}>+ เพิ่มช่วงดับไฟ</button>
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
                <div className="ne-row">
                  <div className="field"><label htmlFor="ne-date">วันที่ดับไฟ</label><input id="ne-date" type="date" value={l.date} onChange={e => set<LineData>({ date: e.target.value })} /></div>
                  <div className="field"><label htmlFor="ne-t1">ตั้งแต่</label><TimeField id="ne-t1" value={l.start} onChange={v => set<LineData>({ start: v })} /></div>
                  <div className="field"><label htmlFor="ne-t2">ถึง</label><TimeField id="ne-t2" value={l.end} onChange={v => set<LineData>({ end: v })} /></div>
                </div>
                <div className="field"><label htmlFor="ne-aff">ผู้ใช้ไฟฟ้าในพื้นที่ที่ได้รับผลกระทบ *</label>
                  <input id="ne-aff" value={l.affected} onChange={e => set<LineData>({ affected: e.target.value })} placeholder="เช่น องค์การบริหารส่วนตำบลคำเตย" /></div>
                {signerSelect}
                <p className="muted ne-fixed">เลขที่หนังสือ มท.5306.46/กฟจ.นพ. และข้อความอื่นล็อกตามแบบ</p>
              </>
            )}

            {err && <p className="error" role="alert">{err}</p>}
            {msg && <p className="ok-box ne-msg" role="status">{msg}</p>}
            <div className="chips ne-actions">
              <button className="btn" disabled={busy} onClick={() => void save()}>{busy ? "กำลังทำงาน..." : local ? "ใช้ประกาศนี้" : saved ? "บันทึกการแก้ไข" : "บันทึก"}</button>
              <button className="btn secondary" disabled={busy} onClick={() => void word()}>ดาวน์โหลด Word</button>
              <button className="btn secondary" disabled={busy} onClick={() => void pdf()}>ดาวน์โหลด PDF</button>
              <button className="btn secondary" onClick={onClose}>ปิด</button>
            </div>
          </div>

          <div className="ne-preview" ref={boxRef}>
            <label className="ne-hl-toggle"><input type="checkbox" checked={hl} onChange={e => setHl(e.target.checked)} /> แสดงสีเหลืองที่ช่องซึ่งแก้ได้</label>
            <div className="ne-scale" style={{ height: 1123 * scale }}>
              <div style={{ width: PAPER_W, transform: `scale(${scale})`, transformOrigin: "top left" }}>
                <NoticePaper kind={kind} data={data} hl={hl} />
              </div>
            </div>
          </div>
        </div>
      </section>
      {host && createPortal(<div className="notice-print-host" aria-hidden="true"><NoticePaper kind={kind} data={data} /></div>, host)}
    </div>
  );
}
