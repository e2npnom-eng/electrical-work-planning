"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NoticeTemplate } from "@/lib/notice";
import {
  analyzeXml, deleteItem, duplicatePara, insertParaAfter, joinDoc, openDoc, readDocXml, rebuildDocx, renameField,
  setFieldType, setPiece, unwrapLoop, viewParas, wrapLoop
} from "@/lib/notice-template";
import type { FieldSetting, TNode, TType, TemplateSettings } from "@/lib/notice-template";
import { bufferToB64, fetchTemplateBytes } from "@/lib/notice-template-db";

const TYPES: { v: TType; label: string }[] = [
  { v: "text", label: "ข้อความ" }, { v: "date", label: "วันที่ (5 ธันวาคม 2569)" },
  { v: "datefull", label: "วันที่เต็ม (วันศุกร์ ที่ 5 ธันวาคม 2569)" }, { v: "time", label: "เวลา (09.00)" }
];

export function TemplateEditor({ template, supabase, onClose, onSaved }: {
  template: NoticeTemplate; supabase: SupabaseClient; onClose: () => void; onSaved: () => void;
}) {
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [items, setItems] = useState<string[]>([]);
  const [settings, setSettings] = useState<TemplateSettings>((template.settings ?? {}) as TemplateSettings);
  const [sel, setSel] = useState<number[]>([]);
  const [caret, setCaret] = useState<{ item: number; idx: number; pos: number } | null>(null);
  const [fName, setFName] = useState(""); const [fType, setFType] = useState<TType>("text");
  const [loopName, setLoopName] = useState("");
  const [err, setErr] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const prev = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let off = false;
    void (async () => {
      try {
        const b = await fetchTemplateBytes(supabase, template.id);
        const xml = await readDocXml(b);
        if (!off) { setBytes(b); setItems(openDoc(xml)); }
      } catch (e) { if (!off) setErr(e instanceof Error ? e.message : "โหลดแบบฟอร์มไม่สำเร็จ"); }
    })();
    return () => { off = true; };
  }, [supabase, template.id]);

  const edit = (next: string[]) => { setItems(next); setDirty(true); setMsg(""); };
  const paras = useMemo(() => viewParas(items), [items]);
  const schema = useMemo(() => analyzeXml([joinDoc(items)]), [items]);

  useEffect(() => {
    if (!bytes || !items.length) return;
    let off = false;
    const t = setTimeout(async () => {
      try {
        const blob = await rebuildDocx(bytes, items);
        const { renderAsync } = await import("docx-preview");
        if (prev.current && !off) { prev.current.innerHTML = ""; await renderAsync(blob, prev.current, undefined, { className: "docx", breakPages: true, ignoreLastRenderedPageBreak: true }); }
      } catch { /* ตัวอย่างไม่แสดงก็ไม่กระทบการแก้ไข */ }
    }, 600);
    return () => { off = true; clearTimeout(t); };
  }, [bytes, items]);

  function insertField() {
    const n = fName.trim(); if (!n) { setErr("ตั้งชื่อช่องก่อน"); return; }
    if (!caret) { setErr("คลิกในข้อความที่ต้องการแทรกช่องก่อน"); return; }
    if (/[{}|#/]/.test(n)) { setErr("ชื่อช่องห้ามมี { } | # /"); return; }
    const p = paras.find(x => x.item === caret.item)?.pieces.find(x => x.kind === "text" && x.idx === caret.idx);
    if (!p || p.kind !== "text") return;
    const tok = fType === "text" && !/^(วันที่|เวลา)/.test(n) ? `{{${n}}}` : `{{${n}|${fType === "datefull" ? "วันที่เต็ม" : fType === "date" ? "วันที่" : fType === "time" ? "เวลา" : "ข้อความ"}}}`;
    edit(setPiece(items, caret.item, caret.idx, p.text.slice(0, caret.pos) + tok + p.text.slice(caret.pos)));
    setErr(""); setFName("");
  }
  function makeLoop() {
    const n = loopName.trim();
    if (!n || /[{}|#/]/.test(n)) { setErr("ตั้งชื่อกลุ่มที่ทำซ้ำ (ห้ามมี { } | # /)"); return; }
    if (!sel.length) { setErr("ติ๊กเลือกย่อหน้าที่ต้องการให้ทำซ้ำก่อน"); return; }
    edit(wrapLoop(items, Math.min(...sel), Math.max(...sel), n)); setSel([]); setLoopName(""); setErr("");
  }

  const setField = (name: string, patch: FieldSetting) => { setSettings(s => ({ ...s, fields: { ...s.fields, [name]: { ...s.fields?.[name], ...patch } } })); setDirty(true); };
  function rename(from: string, to: string) {
    const n = to.trim(); if (!n || n === from) return;
    if (/[{}|#/]/.test(n)) { setErr("ชื่อห้ามมี { } | # /"); return; }
    edit(renameField(items, from, n));
    setSettings(s => { const f = { ...(s.fields ?? {}) }; if (f[from]) { f[n] = f[from]; delete f[from]; } return { ...s, fields: f }; });
  }

  async function save() {
    setErr(""); setMsg("");
    if (schema.errors.length) { setErr(schema.errors.join("\n")); return; }
    if (!bytes) return;
    setBusy(true);
    const blob = await rebuildDocx(bytes, items);
    const { error } = await supabase.from("notice_templates").update({ file_b64: bufferToB64(await blob.arrayBuffer()), settings, updated_at: new Date().toISOString() }).eq("id", template.id);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setDirty(false); setMsg("บันทึกแบบฟอร์มแล้ว"); onSaved();
  }
  function close() { if (dirty && !window.confirm("มีการแก้ไขที่ยังไม่บันทึก ปิดโดยไม่บันทึกใช่หรือไม่?")) return; onClose(); }

  const fieldRow = (n: TNode, depth: number): React.ReactNode => {
    const st = settings.fields?.[n.name] ?? {};
    return (
      <div key={`${depth}-${n.name}`} className="te-field" style={{ marginLeft: depth * 16 }}>
        <div className="te-frow">
          <input aria-label="ชื่อช่อง" defaultValue={n.name} onBlur={e => rename(n.name, e.target.value)} />
          {n.kind === "field"
            ? <select aria-label="ชนิดช่อง" value={n.type} onChange={e => edit(setFieldType(items, n.name, e.target.value as TType))}>{TYPES.map(t => <option key={t.v} value={t.v}>{t.label}</option>)}</select>
            : <span className="muted">{n.lines ? "รายการหลายบรรทัด" : "กลุ่มที่ทำซ้ำได้"}</span>}
          <label className="te-req"><input type="checkbox" checked={st.required !== false} onChange={e => setField(n.name, { required: e.target.checked })} /> บังคับกรอก</label>
        </div>
        {(n.kind === "field" || n.lines) && (
          <div className="te-frow">
            <input aria-label="ค่าเริ่มต้น" placeholder="ค่าเริ่มต้น (ถ้ามี)" value={st.default ?? ""} onChange={e => setField(n.name, { default: e.target.value })} />
            <input aria-label="คำแนะนำ" placeholder="คำแนะนำใต้ช่อง/ตัวอย่าง" value={st.hint ?? ""} onChange={e => setField(n.name, { hint: e.target.value })} />
          </div>
        )}
        {n.kind === "loop" && n.nodes.map(c => fieldRow(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="overlay notice-overlay" role="dialog" aria-modal="true" aria-label={`แก้ไขแบบฟอร์ม ${template.name}`}>
      <section className="modal notice-modal te-modal">
        <div className="modal-head"><div><h2>แก้ไขแบบฟอร์ม: {template.name}</h2><p className="muted ne-sub">แก้ข้อความได้ทุกย่อหน้า ตัวอักษร/ตัวหนา/ขีดเส้นใต้ยังคงตามไฟล์เดิม</p></div>
          <button className="icon-btn" onClick={close} aria-label="ปิด">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button></div>

        <div className="te-bar">
          <div className="te-tool">
            <b>แทรกช่องกรอก</b>
            <input aria-label="ชื่อช่อง" list="te-names" placeholder="ชื่อช่อง เช่น พื้นที่" value={fName} onChange={e => setFName(e.target.value)} />
            <datalist id="te-names">{["ผู้ลงนาม", "ชื่อผู้ลงนาม", "ตำแหน่งผู้ลงนาม"].map(x => <option key={x} value={x} />)}</datalist>
            <select aria-label="ชนิดช่อง" value={fType} onChange={e => setFType(e.target.value as TType)}>{TYPES.map(t => <option key={t.v} value={t.v}>{t.label}</option>)}</select>
            <button type="button" className="btn secondary" onClick={insertField}>แทรกตรงที่คลิกค้างไว้</button>
          </div>
          <div className="te-tool">
            <b>ทำซ้ำย่อหน้า</b>
            <input aria-label="ชื่อกลุ่ม" placeholder="ชื่อกลุ่ม เช่น ช่วงเวลา" value={loopName} onChange={e => setLoopName(e.target.value)} />
            <button type="button" className="btn secondary" onClick={makeLoop}>ทำซ้ำย่อหน้าที่ติ๊กไว้</button>
          </div>
        </div>
        <p className="muted ne-hint">ช่องกรอกจะขึ้นในรูปแบบ {"{{ชื่อ}}"} ตรงข้อความ ส่วนที่ไม่ใช่ช่องจะเป็นข้อความตายตัว</p>

        <div className="te-paras">
          {paras.map(p => p.marker ? (
            <div key={p.item} className="te-marker">{p.marker.open ? `▶ เริ่มทำซ้ำ “${p.marker.name}”` : `◀ จบ “${p.marker.name}”`}
              {p.marker.open && <button type="button" className="btn secondary" onClick={() => edit(unwrapLoop(items, p.item))}>เลิกทำซ้ำ</button>}</div>
          ) : (
            <div key={p.item} className="te-para">
              <input type="checkbox" aria-label="เลือกย่อหน้า" checked={sel.includes(p.item)} onChange={e => setSel(e.target.checked ? [...sel, p.item] : sel.filter(x => x !== p.item))} />
              <div className="te-pieces">
                {p.pieces.map((x, k) => x.kind === "text" ? (
                  <input key={k} className="te-piece" style={{ fontWeight: x.bold ? 700 : 400, textDecoration: x.underline ? "underline" : "none", width: `${Math.min(100, Math.max(6, x.text.length + 2))}ch` }}
                    aria-label="ข้อความ" value={x.text}
                    onChange={e => { edit(setPiece(items, p.item, x.idx, e.target.value)); setCaret({ item: p.item, idx: x.idx, pos: e.target.selectionStart ?? e.target.value.length }); }}
                    onSelect={e => setCaret({ item: p.item, idx: x.idx, pos: (e.target as HTMLInputElement).selectionStart ?? 0 })} />
                ) : <span key={k} className="te-chip">{x.kind === "tab" ? "⇥ แท็บ" : x.kind === "br" ? "↵ ขึ้นบรรทัด" : "🖼 รูป"}</span>)}
                {p.pieces.length === 0 && <span className="muted">(ย่อหน้าว่าง)</span>}
              </div>
              <span className="te-pbtn">
                <button type="button" className="icon-btn" title="เพิ่มย่อหน้าใหม่ใต้ย่อหน้านี้" aria-label="เพิ่มย่อหน้า" onClick={() => edit(insertParaAfter(items, p.item))}>＋</button>
                <button type="button" className="icon-btn" title="คัดลอกย่อหน้า" aria-label="คัดลอกย่อหน้า" onClick={() => edit(duplicatePara(items, p.item))}>⧉</button>
                <button type="button" className="icon-btn" title="ลบย่อหน้า" aria-label="ลบย่อหน้า" onClick={() => { if (window.confirm("ลบย่อหน้านี้ใช่หรือไม่?")) { setSel(sel.filter(x => x !== p.item)); edit(deleteItem(items, p.item)); } }}>🗑</button>
              </span>
            </div>
          ))}
        </div>

        <div className="notice-box no-img">
          <b>ช่องกรอกที่พบ ({schema.nodes.length}{schema.signer ? " + ผู้ลงนาม" : ""})</b>
          <p className="muted ne-hint">ตั้งชนิดช่อง บังคับกรอก ค่าเริ่มต้น และคำแนะนำได้ที่นี่ แก้ชื่อช่องแล้วระบบเปลี่ยนในเอกสารให้ทุกจุด</p>
          {schema.nodes.map(n => fieldRow(n, 0))}
          {schema.errors.length > 0 && <p className="error" role="alert" style={{ whiteSpace: "pre-line" }}>{schema.errors.join("\n")}</p>}
        </div>

        {err && <p className="error" role="alert" style={{ whiteSpace: "pre-line" }}>{err}</p>}
        {msg && <p className="ok-box ne-msg" role="status">{msg}</p>}
        <div className="chips ne-actions">
          <button className="btn" disabled={busy || !bytes || !dirty} onClick={() => void save()}>{busy ? "กำลังบันทึก..." : "บันทึกแบบฟอร์ม"}</button>
          <button className="btn secondary" onClick={close}>ปิด</button>
        </div>

        <div className="ne-preview">
          <p className="muted ne-hint">ตัวอย่างแบบฟอร์ม (โดยประมาณ แสดงชื่อช่องแทนข้อมูลจริง)</p>
          <div className="cn-preview" ref={prev} />
        </div>
      </section>
    </div>
  );
}
