"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { downloadBlob } from "@/lib/plan-image";
import { DEFAULT_AMPHOE, DEFAULT_TAMBON, composeArea, isTime, splitLocal, thaiDateShort, todayIso } from "@/lib/notice";
import type { CustomNotice, NoticeTemplate, Signer } from "@/lib/notice";
import { analyzeTemplate, buildFromTemplate, emptyRow, missing } from "@/lib/notice-template";
import type { Row, Schema, TNode, TemplateSettings } from "@/lib/notice-template";
import { fetchTemplateBytes } from "@/lib/notice-template-db";
import type { WorkPlan } from "@/types/plan";

type Props = {
  plan: WorkPlan; template: NoticeTemplate; notice: CustomNotice | null; signers: Signer[];
  supabase: SupabaseClient; profileId: string; onClose: () => void; onSaved: () => void;
  /** แผนยังไม่ถูกบันทึก: ไม่บันทึกลงฐานข้อมูล ส่งค่ากลับให้ฟอร์มสร้างแผน */
  local?: boolean; initial?: { values: Row; signer: { name: string; position: string } } | null;
  onLocal?: (v: { values: Row; signer: { name: string; position: string } }) => void;
};

type Place = { id?: string; name: string };
const WORK = "งานที่ดำเนินการ";

function Fields({ nodes, row, onChange, prefill, idp, st, work }: { nodes: TNode[]; row: Row; onChange: (r: Row) => void; prefill: Record<string, string>; idp: string; st: TemplateSettings; work?: React.ReactNode }) {
  const setV = (k: string, v: string | Row[]) => onChange({ ...row, [k]: v });
  return (
    <>
      {nodes.map(n => {
        const id = `${idp}-${n.name}`;
        const cfg = st.fields?.[n.name]; const star = cfg?.required === false ? "" : " *"; const hint = cfg?.hint ?? "";
        if (n.kind === "field" && n.name === WORK && work) return <div key={n.name}>{work}</div>;
        if (n.kind === "field") {
          const v = String(row[n.name] ?? "");
          if (n.type === "date" || n.type === "datefull") return <div className="field" key={n.name}><label htmlFor={id}>{n.name}{star}</label><input id={id} type="date" value={v} onChange={e => setV(n.name, e.target.value)} /></div>;
          if (n.type === "time") {
            const bad = v !== "" && !isTime(v);
            return <div className="field" key={n.name}><label htmlFor={id}>{n.name}{star}</label>
              <input id={id} className={bad ? "ne-bad" : ""} inputMode="numeric" placeholder={hint || "09:00"} maxLength={5} value={v} onChange={e => setV(n.name, e.target.value.replace(/[^\d:.]/g, ""))} /></div>;
          }
          return <div className="field" key={n.name}><label htmlFor={id}>{n.name}{star}</label><input id={id} value={v} placeholder={hint} onChange={e => setV(n.name, e.target.value)} /></div>;
        }
        if (n.lines) return <div className="field" key={n.name}><label htmlFor={id}>{n.name}{star} (บรรทัดละ 1 รายการ)</label>
          <textarea id={id} placeholder={hint} value={String(row[n.name] ?? "")} onChange={e => setV(n.name, e.target.value)} /></div>;
        const rows = (Array.isArray(row[n.name]) ? row[n.name] : []) as Row[];
        return (
          <div key={n.name}>
            {rows.map((r, i) => (
              <fieldset key={i} className="ne-period">
                <legend>{n.name} ที่ {i + 1}</legend>
                <Fields nodes={n.nodes} row={r} prefill={prefill} st={st} work={undefined} idp={`${id}${i}`} onChange={nr => setV(n.name, rows.map((x, j) => (j === i ? nr : x)))} />
                {rows.length > 1 && <button type="button" className="btn secondary" onClick={() => setV(n.name, rows.filter((_, j) => j !== i))}>ลบ{n.name}นี้</button>}
              </fieldset>
            ))}
            <button type="button" className="btn secondary ne-add" onClick={() => {
              const last = rows[rows.length - 1];
              setV(n.name, [...rows, { ...emptyRow(n.nodes, prefill, todayIso(), st), ...(last ? Object.fromEntries(Object.entries(last).filter(([k]) => n.nodes.some(x => x.kind === "field" && x.name === k))) : {}) }]);
            }}>+ เพิ่ม{n.name}</button>
          </div>
        );
      })}
    </>
  );
}

export function CustomNoticeEditor({ plan, template, notice, signers, supabase, profileId, onClose, onSaved, local, initial, onLocal }: Props) {
  const settings = (template.settings ?? {}) as TemplateSettings;
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [schema, setSchema] = useState<Schema | null>(null);
  const [values, setValues] = useState<Row>({});
  const [signer, setSigner] = useState(initial?.signer ?? notice?.data.signer ?? (signers[0] ? { name: signers[0].name, position: signers[0].position } : { name: "", position: "" }));
  const [err, setErr] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<CustomNotice | null>(notice);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const prevRef = useRef<HTMLDivElement>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const [prevErr, setPrevErr] = useState("");
  const [tambons, setTambons] = useState<Place[]>(DEFAULT_TAMBON.map(name => ({ name })));
  const [amphoes, setAmphoes] = useState<Place[]>(DEFAULT_AMPHOE.map(name => ({ name })));

  const o = plan.outage;
  const s0 = splitLocal(o?.outage_start ?? plan.start_at);
  const e0 = splitLocal(o?.outage_end ?? plan.end_at);
  const prefill: Record<string, string> = { "พื้นที่": o?.area ?? plan.location ?? "", "วันที่ดับไฟ": s0.date, "เวลาเริ่ม": s0.time, "เวลาสิ้นสุด": e0.time, "ฟีดเดอร์": o?.feeder ?? "", "ชื่อแผนงาน": plan.title };

  useEffect(() => { setHost(document.body); }, []);
  useEffect(() => { // รายชื่อตำบล/อำเภอ (ชุดเดียวกับหนังสือเฉพาะไลน์)
    (async () => {
      const { data: rows, error } = await supabase.from("notice_places").select("id, kind, name, sort_order").order("sort_order").order("name");
      if (error || !rows || rows.length === 0) return;
      const r = rows as { id: string; kind: string; name: string }[];
      setTambons(r.filter(x => x.kind === "tambon").map(x => ({ id: x.id, name: x.name })));
      setAmphoes(r.filter(x => x.kind === "amphoe").map(x => ({ id: x.id, name: x.name })));
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const b = await fetchTemplateBytes(supabase, template.id);
        const sc = await analyzeTemplate(b);
        if (off) return;
        if (sc.errors.length) { setErr(sc.errors.join(" / ")); return; }
        setBytes(b); setSchema(sc);
        setValues(initial ? initial.values : notice ? (notice.data.values as Row) : emptyRow(sc.nodes, prefill, todayIso(), settings));
      } catch (e) { if (!off) setErr(e instanceof Error ? e.message : "โหลดแบบฟอร์มไม่สำเร็จ"); }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template.id]);

  // ตัวอย่างโดยประมาณ: สร้างไฟล์ Word จากค่าที่กรอก แล้วแสดงผ่าน docx-preview
  useEffect(() => {
    if (!bytes || !schema) return;
    let off = false;
    const t = setTimeout(async () => {
      try {
        const keep = prevRef.current?.scrollTop ?? 0;
        const blob = await buildFromTemplate(bytes, values, signer);
        const { renderAsync } = await import("docx-preview");
        for (const el of [prevRef.current, printRef.current]) {
          if (!el || off) continue;
          el.innerHTML = "";
          await renderAsync(blob, el, undefined, { className: "docx", inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: true });
        }
        const pv = prevRef.current;
        if (pv && !off) { // ย่อหน้ากระดาษให้พอดีความกว้างช่องตัวอย่าง (ไม่ต้องเลื่อนซ้าย-ขวา)
          const sec = pv.querySelector("section.docx") as HTMLElement | null;
          const wrap = pv.querySelector(".docx-wrapper") as HTMLElement | null;
          if (sec && wrap) { wrap.style.zoom = "1"; const k = Math.min(1, (pv.clientWidth - 8) / sec.offsetWidth); wrap.style.zoom = String(k); }
          pv.scrollTop = keep;
        }
        if (!off) setPrevErr("");
      } catch (e) { if (!off) setPrevErr(e instanceof Error ? e.message : "แสดงตัวอย่างไม่สำเร็จ"); }
    }, 500);
    return () => { off = true; clearTimeout(t); };
  }, [bytes, schema, values, signer, host]);

  /** "งานที่ดำเนินการ" = รายละเอียดงาน + บ้าน + ตำบล + อำเภอ (เก็บแยกส่วนไว้ในค่า _desc/_village/_tambon/_amphoe) */
  const hasWork = !!schema?.nodes.some(n => n.kind === "field" && n.name === WORK);
  const str = (k: string) => String(values[k] ?? "");
  const setWork = (patch: Record<string, string>) => setValues(v => {
    const n: Row = { ...v, ...patch };
    const get = (k: string) => String(n[k] ?? "");
    const area = composeArea(get("_village"), get("_tambon"), get("_amphoe"));
    n[WORK] = get("_desc").replace(/\s*\n\s*/g, " ").trim() + (area ? " " + area : "");
    return n;
  });
  useEffect(() => { // ค่าเริ่มต้นของช่องงาน: ถ้ายังไม่มีส่วนย่อย ให้ใช้ข้อความเดิมเป็นรายละเอียดงาน และตั้งอำเภอเริ่มต้น
    if (!hasWork || values._amphoe !== undefined) return;
    setValues(v => ({ ...v, _desc: String(v[WORK] ?? ""), _village: "", _tambon: "", _amphoe: DEFAULT_AMPHOE[0] }));
  }, [hasWork, values]); // eslint-disable-line react-hooks/exhaustive-deps
  const workFields = hasWork ? (
    <>
      <div className="field"><label htmlFor="cn-desc">รายละเอียดงาน (ต่อจาก “จะทำการ…”) *</label>
        <textarea id="cn-desc" value={str("_desc")} onChange={e => setWork({ _desc: e.target.value })} /></div>
      <div className="field"><label htmlFor="cn-village">ชื่อบ้าน / บริเวณ (ต่อท้ายรายละเอียดงาน) *</label>
        <input id="cn-village" value={str("_village")} onChange={e => setWork({ _village: e.target.value })} placeholder="เช่น บ้านสำราญ" /></div>
      <div className="ne-row">
        <div className="field"><label htmlFor="cn-tambon">ตำบล *</label>
          <select id="cn-tambon" value={str("_tambon")} onChange={e => setWork({ _tambon: e.target.value })}>
            <option value="">เลือกตำบล</option>
            {str("_tambon") && !tambons.some(p => p.name === str("_tambon")) && <option value={str("_tambon")}>ตำบล{str("_tambon")}</option>}
            {tambons.map(p => <option key={p.name} value={p.name}>ตำบล{p.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="cn-amphoe">อำเภอ *</label>
          <select id="cn-amphoe" value={str("_amphoe")} onChange={e => setWork({ _amphoe: e.target.value })}>
            <option value="">เลือกอำเภอ</option>
            {str("_amphoe") && !amphoes.some(p => p.name === str("_amphoe")) && <option value={str("_amphoe")}>อำเภอ{str("_amphoe")}</option>}
            {amphoes.map(p => <option key={p.name} value={p.name}>อำเภอ{p.name}</option>)}
          </select></div>
      </div>
    </>
  ) : undefined;

  const problem = () => (schema ? (hasWork && (!str("_desc").trim() || !str("_village").trim() || !str("_tambon") || !str("_amphoe")) ? "กรุณากรอกรายละเอียดงาน ชื่อบ้าน ตำบล และอำเภอ" : "") || missing(schema.nodes, values, settings) || (schema.signer && !signer.name ? "กรุณาเลือกผู้ลงนาม" : "") : "ยังโหลดแบบฟอร์มไม่เสร็จ");
  const fileName = (ext: string) => {
    const clr = (t: string) => t.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
    const to = clr(String(values["เรียน"] ?? "")); const d = thaiDateShort(String(values["วันที่ดับไฟ"] ?? ""));
    const base = to || d ? ["หนังสือแจ้งดับไฟ", to, d].filter(Boolean).join(" ") : `${clr(template.name)}_${todayIso()}`;
    return `${base}.${ext}`;
  };

  async function save() {
    setErr(""); setMsg(""); const p = problem(); if (p) { setErr(p); return; }
    if (local) { onLocal?.({ values, signer }); onClose(); return; }
    setBusy(true);
    const payload = { data: { values, signer }, updated_at: new Date().toISOString() };
    const res = saved
      ? await supabase.from("outage_notices").update(payload).eq("id", saved.id).select("id, plan_id, kind, template_id, data, updated_at").single()
      : await supabase.from("outage_notices").insert({ plan_id: plan.id || null, kind: "custom", template_id: template.id, created_by: profileId, ...payload }).select("id, plan_id, kind, template_id, data, updated_at").single();
    setBusy(false);
    if (res.error || !res.data) { setErr(res.error?.message ?? "บันทึกไม่สำเร็จ"); return; }
    setSaved(res.data as unknown as CustomNotice); onSaved(); setMsg("บันทึกแล้ว");
  }
  async function word() {
    setErr(""); setMsg(""); const p = problem(); if (p) { setErr(p); return; }
    try { downloadBlob(await buildFromTemplate(bytes!, values, signer), fileName("docx")); setMsg("สร้างไฟล์ Word แล้ว"); }
    catch (e) { setErr(e instanceof Error ? e.message : "สร้างไฟล์ Word ไม่สำเร็จ"); }
  }
  function pdf() {
    setErr(""); setMsg(""); const p = problem(); if (p) { setErr(p); return; }
    document.title = fileName("pdf").replace(/\.pdf$/, "");
    document.body.classList.add("printing-custom");
    const done = () => { document.body.classList.remove("printing-custom"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setMsg("เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ (ถ้าต้องการให้ตรงไฟล์ 100% แนะนำเปิดไฟล์ Word แล้วบันทึกเป็น PDF)");
  }

  const signerIdx = Math.max(0, signers.findIndex(s => s.name === signer.name && s.position === signer.position));
  return (
    <div className="overlay notice-overlay" role="dialog" aria-modal="true" aria-label={template.name}>
      <section className="modal notice-modal">
        <div className="modal-head"><div><h2>{template.name}</h2><p className="muted ne-sub">{plan.id ? `แผนงาน: ${plan.title}` : "ยังไม่ผูกแผนงาน (ผูกทีหลังได้ที่หน้ารายการประกาศ)"}</p></div>
          <button className="icon-btn" onClick={onClose} aria-label="ปิด">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button></div>
        <div className="ne-grid">
          <div className="ne-form">
            <p className="ne-legend">ช่องด้านล่างมาจากแบบฟอร์มที่อัปโหลด ข้อความอื่นในแบบฟอร์มล็อกตามไฟล์</p>
            {schema && <Fields nodes={schema.nodes} row={values} onChange={setValues} prefill={prefill} st={settings} idp="cn" work={workFields} />}
            {schema?.signer && (
              <div className="field"><label htmlFor="cn-sign">ผู้ลงนาม</label>
                <select id="cn-sign" value={signers.length ? signerIdx : ""} onChange={e => { const s = signers[Number(e.target.value)]; if (s) setSigner({ name: s.name, position: s.position }); }}>
                  {signers.length === 0 && <option value="">ยังไม่มีรายชื่อผู้ลงนาม</option>}
                  {signers.map((s, i) => <option key={s.id} value={i}>{s.name} · {s.position.split("\n")[0]}</option>)}
                </select></div>
            )}
            {err && <p className="error" role="alert">{err}</p>}
            {msg && <p className="ok-box ne-msg" role="status">{msg}</p>}
            <div className="chips ne-actions">
              <button className="btn" disabled={busy || !schema} onClick={() => void save()}>{busy ? "กำลังทำงาน..." : local ? "ใช้ประกาศนี้" : saved ? "บันทึกการแก้ไข" : "บันทึกประกาศ"}</button>
              <button className="btn secondary" disabled={!schema} onClick={() => void word()}>ดาวน์โหลด Word</button>
              <button className="btn secondary" disabled={!schema} onClick={pdf}>ดาวน์โหลด PDF</button>
              <button className="btn secondary" onClick={onClose}>ปิด</button>
            </div>
          </div>
          <div className="ne-preview">
            <p className="muted ne-hint">ตัวอย่างโดยประมาณ (ฟอนต์อาจต่างจากเครื่องคุณเล็กน้อย) ไฟล์ Word ที่ดาวน์โหลดคือฉบับจริง</p>
            {prevErr && <p className="error">{prevErr}</p>}
            <div className="cn-preview" ref={prevRef} />
          </div>
        </div>
      </section>
      {host && createPortal(<div className="cn-print-host" aria-hidden="true"><div ref={printRef} /></div>, host)}
    </div>
  );
}
