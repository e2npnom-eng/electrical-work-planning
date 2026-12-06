"use client";

import { useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NoticeTemplate } from "@/lib/notice";
import { analyzeTemplate } from "@/lib/notice-template";
import type { Schema, TNode } from "@/lib/notice-template";
import { bufferToB64 } from "@/lib/notice-template-db";
import { TemplateEditor } from "./TemplateEditor";

const MAX = 3 * 1024 * 1024;
const describe = (nodes: TNode[], ind = ""): string[] =>
  nodes.flatMap(n => n.kind === "field" ? [`${ind}• ${n.name} (${n.type === "text" ? "ข้อความ" : n.type === "time" ? "เวลา" : "วันที่"})`]
    : [`${ind}• ${n.name} — ${n.lines ? "รายการหลายบรรทัด" : "ทำซ้ำได้หลายชุด"}`, ...describe(n.nodes, ind + "   ")]);

export function NoticeTemplateManager({ templates, supabase, profileId, onClose, onChanged, inline }: {
  templates: NoticeTemplate[]; supabase: SupabaseClient; profileId: string; onClose: () => void; onChanged: () => void; inline?: boolean;
}) {
  const [editing, setEditing] = useState<NoticeTemplate | null>(null);
  const [name, setName] = useState("");
  const [file, setFile] = useState<{ b64: string; schema: Schema; fileName: string } | null>(null);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const inp = useRef<HTMLInputElement>(null);

  async function pick(f: File | undefined) {
    setErr(""); setMsg(""); setFile(null); if (!f) return;
    if (!/\.docx$/i.test(f.name)) { setErr("ต้องเป็นไฟล์ Word นามสกุล .docx"); return; }
    if (f.size > MAX) { setErr("ไฟล์ใหญ่เกิน 3 MB"); return; }
    const buf = await f.arrayBuffer();
    const schema = await analyzeTemplate(buf);
    if (schema.errors.length) { setErr(schema.errors.join("\n")); return; }
    setFile({ b64: bufferToB64(buf), schema, fileName: f.name });
    if (!name && !replaceId) setName(f.name.replace(/\.docx$/i, ""));
  }
  function reset() { setFile(null); setName(""); setReplaceId(null); if (inp.current) inp.current.value = ""; }

  async function saveNew() {
    if (!file) return;
    if (!replaceId && !name.trim()) { setErr("ตั้งชื่อแบบฟอร์มก่อน"); return; }
    setBusy(true); setErr("");
    const now = new Date().toISOString();
    const res = replaceId
      ? await supabase.from("notice_templates").update({ file_b64: file.b64, updated_at: now }).eq("id", replaceId)
      : await supabase.from("notice_templates").insert({ name: name.trim(), file_b64: file.b64, sort_order: templates.length + 1, created_by: profileId });
    setBusy(false);
    if (res.error) { setErr(res.error.message); return; }
    setMsg(replaceId ? "เปลี่ยนไฟล์แบบฟอร์มแล้ว" : "เพิ่มแบบฟอร์มแล้ว"); reset(); onChanged();
  }
  async function copySample(kind: "general" | "line") {
    setBusy(true); setErr(""); setMsg("");
    try {
      const res = await fetch(`/templates/notice-${kind}-sample-placeholders.docx`);
      if (!res.ok) throw new Error("โหลดแม่แบบตัวอย่างไม่สำเร็จ");
      const b64 = bufferToB64(await res.arrayBuffer());
      const nm = (kind === "general" ? "ประกาศการไฟฟ้า (ทั่วไป)" : "หนังสือแจ้งหน่วยงาน (เฉพาะไลน์)") + " - สำเนาแก้ไขได้";
      const { error } = await supabase.from("notice_templates").insert({ name: nm, file_b64: b64, sort_order: templates.length + 1, created_by: profileId });
      if (error) throw new Error(error.message);
      setMsg("สร้างสำเนาแล้ว กด “แก้ไขเนื้อหา” เพื่อแก้ข้อความ"); onChanged();
    } catch (e) { setErr(e instanceof Error ? e.message : "สร้างสำเนาไม่สำเร็จ"); }
    setBusy(false);
  }
  async function toggle(t: NoticeTemplate) {
    if (t.active && templates.filter(x => x.active).length <= 1) { setErr("ต้องเปิดใช้แบบฟอร์มอย่างน้อย 1 แบบ"); return; }
    const { error } = await supabase.from("notice_templates").update({ active: !t.active, updated_at: new Date().toISOString() }).eq("id", t.id);
    if (error) { setErr(error.message); return; } setErr(""); onChanged();
  }
  async function rename(t: NoticeTemplate) {
    const n = window.prompt("ชื่อแบบฟอร์ม", t.name)?.trim(); if (!n || n === t.name) return;
    const { error } = await supabase.from("notice_templates").update({ name: n, updated_at: new Date().toISOString() }).eq("id", t.id);
    if (error) { setErr(error.message); return; } onChanged();
  }
  async function del(t: NoticeTemplate) {
    if (!window.confirm(`ลบแบบฟอร์ม “${t.name}” ใช่หรือไม่?`)) return;
    const { error } = await supabase.from("notice_templates").delete().eq("id", t.id);
    if (error) { setErr(/foreign key|violates/i.test(error.message) ? "ลบไม่ได้ เพราะมีประกาศที่ใช้แบบฟอร์มนี้อยู่ ให้ปิดการใช้งานแทน" : error.message); return; }
    setErr(""); onChanged();
  }

  return (
    <div className={inline ? "tpl-inline" : "overlay notice-overlay"} role={inline ? undefined : "dialog"} aria-modal={inline ? undefined : true} aria-label="จัดการแบบฟอร์มประกาศ">
      <section className={inline ? "" : "modal notice-modal tpl-modal"}>
        {!inline && <div className="modal-head"><div><h2>แบบฟอร์มประกาศดับไฟ</h2><p className="muted ne-sub">เพิ่มแบบใหม่ ปิดแบบเก่า หรือเปลี่ยนไฟล์แบบฟอร์ม</p></div>
          <button className="icon-btn" onClick={onClose} aria-label="ปิด">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button></div>}

        <ul className="notice-list">
          {templates.map(t => (
            <li key={t.id}><span><b>{t.name}</b> <small className="muted">{t.key ? "แบบมาตรฐานของระบบ" : "อัปโหลดเอง"}{t.active ? "" : " · ปิดใช้งาน"}</small></span>
              <span className="notice-btns">
                <button type="button" className="btn secondary" onClick={() => void toggle(t)}>{t.active ? "ปิดใช้งาน" : "เปิดใช้งาน"}</button>
                {!t.key && <>
                  <button type="button" className="btn secondary" onClick={() => setEditing(t)}>แก้ไขเนื้อหา</button>
                  <button type="button" className="btn secondary" onClick={() => void rename(t)}>เปลี่ยนชื่อ</button>
                  <button type="button" className="btn secondary" onClick={() => { setReplaceId(t.id); setFile(null); inp.current?.click(); }}>เปลี่ยนไฟล์</button>
                  <button type="button" className="btn secondary" onClick={() => void del(t)}>ลบ</button>
                </>}
              </span></li>
          ))}
        </ul>

        <div className="notice-box no-img">
          <b>{replaceId ? `เปลี่ยนไฟล์ของ “${templates.find(t => t.id === replaceId)?.name}”` : "เพิ่มแบบฟอร์มใหม่"}</b>
          <div className="chips">
            <button type="button" className="btn secondary" disabled={busy} onClick={() => void copySample("general")}>+ สร้างสำเนาจากแบบประกาศทั่วไป เพื่อแก้ไขเอง</button>
            <button type="button" className="btn secondary" disabled={busy} onClick={() => void copySample("line")}>+ สร้างสำเนาจากแบบหนังสือเฉพาะไลน์ เพื่อแก้ไขเอง</button>
          </div>
          <p className="muted ne-hint">หรืออัปโหลดไฟล์ของคุณเอง: ในไฟล์ Word ให้พิมพ์ <code>{"{{ชื่อช่อง}}"}</code> ตรงจุดที่ต้องเปลี่ยนในแต่ละฉบับ แล้วอัปโหลดไฟล์ (.docx) ระบบจะสร้างช่องกรอกให้เอง ส่วนข้อความอื่น รูปแบบ ตัวอักษร โลโก้ ล็อกตามไฟล์</p>
          <details className="tpl-help">
            <summary>วิธีใส่ช่อง (กดดู)</summary>
            <ul>
              <li><code>{"{{พื้นที่}}"}</code> ช่องข้อความ</li>
              <li><code>{"{{วันที่ประกาศ}}"}</code> หรือ <code>{"{{ชื่อ|วันที่}}"}</code> วันที่ เช่น 5 ธันวาคม 2569 (ชื่อที่ขึ้นต้นด้วย “วันที่” ใช้แบบนี้อัตโนมัติ)</li>
              <li><code>{"{{ชื่อ|วันที่เต็ม}}"}</code> วันพฤหัสบดี ที่ 5 ธันวาคม 2569</li>
              <li><code>{"{{เวลาเริ่ม}}"}</code> หรือ <code>{"{{ชื่อ|เวลา}}"}</code> เวลา เช่น 09.00</li>
              <li><code>{"{{ผู้ลงนาม}}"}</code> = ( ชื่อ ) · <code>{"{{ชื่อผู้ลงนาม}}"}</code> · <code>{"{{ตำแหน่งผู้ลงนาม}}"}</code> เติมจากรายชื่อผู้ลงนาม</li>
              <li>ส่วนที่ต้องทำซ้ำหลายชุด (เช่น หลายช่วงเวลา): พิมพ์ <code>{"{{#ช่วงเวลา}}"}</code> ไว้ในย่อหน้าของตัวเองก่อนส่วนนั้น และ <code>{"{{/ช่วงเวลา}}"}</code> ในย่อหน้าของตัวเองหลังส่วนนั้น</li>
              <li>รายการหลายบรรทัด (เช่น พื้นที่ที่ดับไฟ): <code>{"{{#รายการ}}"}</code> ย่อหน้าที่มี <code>{"{{.}}"}</code> <code>{"{{/รายการ}}"}</code></li>
            </ul>
            <p className="muted">ตัวอย่างแม่แบบที่ใส่ช่องแล้ว: <a href="/templates/notice-general-sample-placeholders.docx" download>ประกาศทั่วไป</a> · <a href="/templates/notice-line-sample-placeholders.docx" download>หนังสือเฉพาะไลน์</a> (ดาวน์โหลดไปแก้ต่อได้)</p>
          </details>
          {!replaceId && <div className="field"><label htmlFor="tpl-name">ชื่อแบบฟอร์ม</label><input id="tpl-name" value={name} onChange={e => setName(e.target.value)} placeholder="เช่น ประกาศดับไฟ แบบใหม่ 2570" /></div>}
          <div className="field"><label htmlFor="tpl-file">ไฟล์แบบฟอร์ม (.docx)</label>
            <input id="tpl-file" ref={inp} type="file" accept=".docx" onChange={e => void pick(e.target.files?.[0])} /></div>
          {file && (
            <div className="ok-box">
              <b>พบช่องกรอกในไฟล์ {file.fileName}</b>
              <pre className="tpl-fields">{[...describe(file.schema.nodes), ...(file.schema.signer ? ["• ผู้ลงนาม (เลือกจากรายชื่อ)"] : [])].join("\n")}</pre>
            </div>
          )}
          {err && <p className="error" role="alert" style={{ whiteSpace: "pre-line" }}>{err}</p>}
          {msg && <p className="ok-box ne-msg" role="status">{msg}</p>}
          <div className="chips">
            <button type="button" className="btn" disabled={!file || busy} onClick={() => void saveNew()}>{busy ? "กำลังบันทึก..." : replaceId ? "บันทึกไฟล์ใหม่" : "เพิ่มแบบฟอร์ม"}</button>
            {replaceId && <button type="button" className="btn secondary" onClick={reset}>ยกเลิก</button>}
            {!inline && <button type="button" className="btn secondary" onClick={onClose}>ปิด</button>}
          </div>
          <p className="muted ne-hint">ถ้าเปลี่ยนไฟล์ของแบบที่เคยใช้สร้างประกาศไปแล้ว ประกาศเดิมจะใช้รูปแบบใหม่ตอนดาวน์โหลดครั้งต่อไป ช่องที่ชื่อไม่ตรงจะว่างเปล่า ให้เปิดตรวจสอบก่อน</p>
        </div>
      </section>
      {editing && <TemplateEditor template={editing} supabase={supabase} onClose={() => setEditing(null)} onSaved={onChanged} />}
    </div>
  );
}
