"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NoticeTemplate } from "@/lib/notice";
import {
  analyzeXml, deleteItem, duplicatePara, insertParaAfter, joinDoc, openDoc, readDocXml, rebuildDocx, renameField,
  setFieldType, setPiece, setParaText, unwrapLoop, viewParas, wrapLoop
} from "@/lib/notice-template";
import type { FieldSetting, TNode, TType, TemplateSettings } from "@/lib/notice-template";
import { bufferToB64, fetchTemplateBytes } from "@/lib/notice-template-db";

const TYPES: { v: TType; label: string }[] = [
  { v: "text", label: "ข้อความ" }, { v: "date", label: "วันที่ (5 ธันวาคม 2569)" },
  { v: "datefull", label: "วันที่เต็ม (วันศุกร์ ที่ 5 ธันวาคม 2569)" }, { v: "time", label: "เวลา (09.00)" }
];
const NEW = "__new__";
const SIGNERS = ["ผู้ลงนาม", "ชื่อผู้ลงนาม", "ตำแหน่งผู้ลงนาม"];

const tokenOf = (name: string, type: TType) =>
  type === "text" && !/^(วันที่|เวลา)/.test(name) ? `{{${name}}}`
    : `{{${name}|${type === "datefull" ? "วันที่เต็ม" : type === "date" ? "วันที่" : type === "time" ? "เวลา" : "ข้อความ"}}}`;

function flatNames(nodes: TNode[]): { name: string; type: TType; loop: boolean }[] {
  const out: { name: string; type: TType; loop: boolean }[] = [];
  const walk = (ns: TNode[]) => ns.forEach(n => { if (n.kind === "field") out.push({ name: n.name, type: n.type, loop: false }); else walk(n.nodes); });
  walk(nodes);
  return out;
}

export function TemplateEditor({ template, supabase, onClose, onSaved }: {
  template: NoticeTemplate; supabase: SupabaseClient; onClose: () => void; onSaved: () => void;
}) {
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [items, setItems] = useState<string[]>([]);
  const [settings, setSettings] = useState<TemplateSettings>((template.settings ?? {}) as TemplateSettings);
  const [sel, setSel] = useState(0);                       // ลำดับย่อหน้าที่เลือก (ใน viewParas)
  const [tab, setTab] = useState<"para" | "fields">("para");
  const [caret, setCaret] = useState<{ idx: number; pos: number } | null>(null);
  const [pick, setPick] = useState(NEW); const [fName, setFName] = useState(""); const [fType, setFType] = useState<TType>("text");
  const [loopName, setLoopName] = useState(""); const [loopTo, setLoopTo] = useState(0);
  const [err, setErr] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [mapOk, setMapOk] = useState(true);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);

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
  const names = useMemo(() => flatNames(schema.nodes), [schema]);
  const cur = paras[Math.min(sel, Math.max(0, paras.length - 1))];

  /* ---------- ตัวอย่างหน้ากระดาษจริง (docx-preview) ---------- */
  const decorate = useCallback(() => {
    const root = host.current; if (!root) return;
    const ps = Array.from(root.querySelectorAll<HTMLElement>("section.docx article p"));
    const ok = ps.length === paras.length;
    setMapOk(ok);
    // ไฮไลต์ช่องกรอก {{...}}
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts: Text[] = []; let t: Node | null;
    while ((t = walker.nextNode())) if (/\{\{[^}]*\}\}/.test(t.nodeValue ?? "") && !(t.parentElement?.closest(".te-tok"))) texts.push(t as Text);
    for (const tn of texts) {
      const frag = document.createDocumentFragment(); const v = tn.nodeValue ?? ""; let last = 0;
      for (const m of v.matchAll(/\{\{[^}]*\}\}/g)) {
        if (m.index! > last) frag.append(v.slice(last, m.index));
        const sp = document.createElement("span"); sp.className = /^\{\{\s*[#/]/.test(m[0]) ? "te-tok te-loop" : "te-tok"; sp.textContent = m[0]; frag.append(sp);
        last = m.index! + m[0].length;
      }
      if (last < v.length) frag.append(v.slice(last));
      tn.replaceWith(frag);
    }
    ps.forEach((p, k) => {
      p.classList.add("te-hit"); p.dataset.k = String(k);
      p.classList.toggle("te-sel", ok && k === sel);
      const it = paras[k]; // จัดข้อความแบบกระจายเหมือน Word (thaiDistribute)
      if (it && /<w:jc w:val="thaiDistribute"\/>/.test(items[it.item])) { p.style.textAlign = "justify"; (p.style as CSSStyleDeclaration & { textJustify?: string }).textJustify = "inter-character"; }
    });
    // ย่อให้พอดีความกว้างช่องแสดงผล
    const wrap = root.querySelector<HTMLElement>(".docx-wrapper"); const page = root.querySelector<HTMLElement>("section.docx");
    if (wrap && page && stage.current) {
      const z = Math.min(1.25, (stage.current.clientWidth - 20) / page.offsetWidth);
      (wrap.style as CSSStyleDeclaration & { zoom?: string }).zoom = String(Math.max(0.3, z));
    }
  }, [paras, items, sel]);

  useEffect(() => {
    if (!bytes || !items.length) return;
    let off = false;
    const tm = setTimeout(async () => {
      try {
        const blob = await rebuildDocx(bytes, items);
        const { renderAsync } = await import("docx-preview");
        if (!host.current || off) return;
        const top = stage.current?.scrollTop ?? 0;
        host.current.innerHTML = "";
        await renderAsync(blob, host.current, undefined, { className: "docx", breakPages: true, ignoreLastRenderedPageBreak: true, inWrapper: true });
        if (off) return;
        decorate();
        if (stage.current) stage.current.scrollTop = top;
      } catch { /* ตัวอย่างไม่แสดงก็ไม่กระทบการแก้ไข */ }
    }, 450);
    return () => { off = true; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes, items]);

  // เปลี่ยนย่อหน้าที่เลือก: อัปเดตกรอบเน้น + เลื่อนให้เห็น
  useEffect(() => {
    const root = host.current; if (!root) return;
    root.querySelectorAll(".te-sel").forEach(e => e.classList.remove("te-sel"));
    const el = mapOk ? root.querySelector<HTMLElement>(`section.docx article p[data-k="${sel}"]`) : null;
    if (el) { el.classList.add("te-sel"); const st = stage.current; if (st) { const r = el.getBoundingClientRect(), s = st.getBoundingClientRect(); if (r.top < s.top + 20 || r.bottom > s.bottom - 20) el.scrollIntoView({ block: "center" }); } }
    setCaret(null);
  }, [sel, mapOk]);

  useEffect(() => { const f = () => decorate(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, [decorate]);

  const onStageClick = (e: React.MouseEvent) => {
    const p = (e.target as HTMLElement).closest<HTMLElement>("p[data-k]");
    if (p) { setSel(Number(p.dataset.k)); setTab("para"); }
  };

  /* ---------- แก้ไขย่อหน้า ---------- */
  function insertField() {
    if (!cur) return;
    const n = (pick === NEW ? fName : pick).trim();
    if (!n) { setErr("ตั้งชื่อช่องก่อน หรือเลือกช่องที่มีอยู่"); return; }
    if (/[{}|#/]/.test(n)) { setErr("ชื่อช่องห้ามมี { } | # /"); return; }
    const type = pick === NEW ? fType : (names.find(x => x.name === n)?.type ?? "text");
    const tok = SIGNERS.includes(n) ? `{{${n}}}` : tokenOf(n, type);
    const texts = cur.pieces.filter((x): x is Extract<typeof x, { kind: "text" }> => x.kind === "text");
    if (!texts.length) edit(setParaText(items, cur.item, tok));
    else {
      const t = texts.find(x => x.idx === caret?.idx) ?? texts[texts.length - 1];
      const pos = caret && caret.idx === t.idx ? caret.pos : t.text.length;
      edit(setPiece(items, cur.item, t.idx, t.text.slice(0, pos) + tok + t.text.slice(pos)));
    }
    setErr(""); setFName(""); setPick(NEW);
  }
  function makeLoop() {
    const n = loopName.trim();
    if (!cur) return;
    if (!n || /[{}|#/]/.test(n)) { setErr("ตั้งชื่อกลุ่มที่ทำซ้ำ (ห้ามมี { } | # /)"); return; }
    const to = paras[Math.max(sel, loopTo)];
    edit(wrapLoop(items, cur.item, to.item, n)); setLoopName(""); setErr("");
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
    if (schema.errors.length) { setErr(schema.errors.join("\n")); setTab("fields"); return; }
    if (!bytes) return;
    setBusy(true);
    const blob = await rebuildDocx(bytes, items);
    const { error } = await supabase.from("notice_templates").update({ file_b64: bufferToB64(await blob.arrayBuffer()), settings, updated_at: new Date().toISOString() }).eq("id", template.id);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setDirty(false); setMsg("บันทึกแบบฟอร์มแล้ว"); onSaved();
  }
  function close() { if (dirty && !window.confirm("มีการแก้ไขที่ยังไม่บันทึก ปิดโดยไม่บันทึกใช่หรือไม่?")) return; onClose(); }

  const snip = (k: number) => {
    const p = paras[k]; if (!p) return "";
    const t = p.pieces.map(x => (x.kind === "text" ? x.text : "")).join("").trim();
    return `${k + 1}. ${t ? (t.length > 46 ? t.slice(0, 46) + "…" : t) : "(ย่อหน้าว่าง)"}`;
  };

  const fieldRow = (n: TNode, depth: number): React.ReactNode => {
    const st = settings.fields?.[n.name] ?? {};
    return (
      <div key={`${depth}-${n.name}`} className="te-field" style={{ marginLeft: depth * 14 }}>
        <div className="te-fhead">
          <input aria-label="ชื่อช่อง" defaultValue={n.name} onBlur={e => rename(n.name, e.target.value)} />
          <span className="te-fkind">{n.kind === "field" ? "ช่องกรอก" : n.lines ? "รายการหลายบรรทัด" : "กลุ่มที่ทำซ้ำได้"}</span>
        </div>
        {n.kind === "field" && (
          <select aria-label="ชนิดช่อง" value={n.type} onChange={e => edit(setFieldType(items, n.name, e.target.value as TType))}>{TYPES.map(t => <option key={t.v} value={t.v}>{t.label}</option>)}</select>
        )}
        <label className="te-req"><input type="checkbox" checked={st.required !== false} onChange={e => setField(n.name, { required: e.target.checked })} /> บังคับกรอก</label>
        {(n.kind === "field" || n.lines) && (
          <>
            <input aria-label="ค่าเริ่มต้น" placeholder="ค่าเริ่มต้น (ถ้ามี)" value={st.default ?? ""} onChange={e => setField(n.name, { default: e.target.value })} />
            <input aria-label="คำแนะนำ" placeholder="คำแนะนำใต้ช่อง / ตัวอย่าง" value={st.hint ?? ""} onChange={e => setField(n.name, { hint: e.target.value })} />
          </>
        )}
        {n.kind === "loop" && n.nodes.map(c => fieldRow(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="overlay notice-overlay" role="dialog" aria-modal="true" aria-label={`แก้ไขแบบฟอร์ม ${template.name}`}>
      <section className="modal notice-modal te-modal">
        <div className="te-top">
          <div><h2>แก้ไขแบบฟอร์ม: {template.name}</h2>
            <p className="muted ne-sub">คลิกข้อความในหน้ากระดาษทางซ้ายเพื่อเลือกย่อหน้า แล้วแก้ไขที่แผงทางขวา · <span className="te-key te-key-y">แถบเหลือง</span> = ช่องกรอก · <span className="te-key te-key-b">แถบฟ้า</span> = จุดเริ่ม/จบการทำซ้ำ</p></div>
          <div className="te-topbtn">
            {dirty && <span className="te-dirty">ยังไม่บันทึก</span>}
            <button className="btn" disabled={busy || !bytes || !dirty} onClick={() => void save()}>{busy ? "กำลังบันทึก..." : "บันทึกแบบฟอร์ม"}</button>
            <button className="icon-btn" onClick={close} aria-label="ปิด">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        </div>
        {err && <p className="error" role="alert" style={{ whiteSpace: "pre-line" }}>{err}</p>}
        {msg && <p className="ok-box ne-msg" role="status">{msg}</p>}

        <div className="te-split">
          <div className="te-stage" ref={stage} onClick={onStageClick}>
            {!bytes && !err && <p className="muted" style={{ padding: 16 }}>กำลังโหลดแบบฟอร์ม…</p>}
            <div ref={host} className="cn-preview te-host" />
          </div>

          <aside className="te-panel">
            <div className="te-tabs" role="tablist">
              <button role="tab" aria-selected={tab === "para"} className={tab === "para" ? "on" : ""} onClick={() => setTab("para")}>แก้ย่อหน้า</button>
              <button role="tab" aria-selected={tab === "fields"} className={tab === "fields" ? "on" : ""} onClick={() => setTab("fields")}>
                ช่องกรอก ({names.length}{schema.signer ? "+ผู้ลงนาม" : ""}){schema.errors.length > 0 && " ⚠"}</button>
            </div>

            {tab === "para" && cur && (
              <div className="te-pane">
                <div className="te-nav">
                  <button type="button" className="btn secondary" disabled={sel <= 0} onClick={() => setSel(sel - 1)}>▲ ก่อนหน้า</button>
                  <select aria-label="เลือกย่อหน้า" value={Math.min(sel, paras.length - 1)} onChange={e => setSel(Number(e.target.value))}>
                    {paras.map((_, k) => <option key={k} value={k}>{snip(k)}</option>)}
                  </select>
                  <button type="button" className="btn secondary" disabled={sel >= paras.length - 1} onClick={() => setSel(sel + 1)}>ถัดไป ▼</button>
                </div>
                {!mapOk && <p className="muted ne-hint">ตัวอย่างนี้คลิกเลือกไม่ได้ (โครงสร้างเอกสารซับซ้อน) ใช้รายการด้านบนเลือกย่อหน้าแทน</p>}

                {cur.marker ? (
                  <div className="te-marker">{cur.marker.open ? `▶ เริ่มทำซ้ำ “${cur.marker.name}”` : `◀ จบ “${cur.marker.name}”`}
                    {cur.marker.open && <button type="button" className="btn secondary" onClick={() => edit(unwrapLoop(items, cur.item))}>เลิกทำซ้ำ</button>}</div>
                ) : (
                  <>
                    <h4>ข้อความในย่อหน้า</h4>
                    {cur.pieces.length === 0 && <p className="muted">(ย่อหน้าว่าง) — แทรกช่องกรอกด้านล่างเพื่อเริ่มพิมพ์</p>}
                    {cur.pieces.map((x, k) => x.kind === "text" ? (
                      <textarea key={k} className="te-piece" rows={Math.max(1, Math.ceil(x.text.length / 34))} aria-label="ข้อความ"
                        style={{ fontWeight: x.bold ? 700 : 400, textDecoration: x.underline ? "underline" : "none" }} value={x.text}
                        onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
                        onChange={e => { edit(setPiece(items, cur.item, x.idx, e.target.value.replace(/\n/g, " "))); setCaret({ idx: x.idx, pos: e.target.selectionStart ?? e.target.value.length }); }}
                        onSelect={e => setCaret({ idx: x.idx, pos: (e.target as HTMLTextAreaElement).selectionStart ?? 0 })} />
                    ) : <span key={k} className="te-chip">{x.kind === "tab" ? "⇥ แท็บ" : x.kind === "br" ? "↵ ขึ้นบรรทัดใหม่" : "🖼 รูป/ตรา"}</span>)}
                    <p className="muted ne-hint">ตัวอักษร ขนาด ตัวหนา และขีดเส้นใต้ ใช้ตามไฟล์เดิมของย่อหน้านี้</p>

                    <h4>แทรกช่องกรอก</h4>
                    <div className="te-ins">
                      <select aria-label="เลือกช่อง" value={pick} onChange={e => setPick(e.target.value)}>
                        <option value={NEW}>＋ ช่องใหม่…</option>
                        {names.length > 0 && <optgroup label="ช่องที่มีอยู่">{names.map(x => <option key={x.name} value={x.name}>{x.name}</option>)}</optgroup>}
                        <optgroup label="ผู้ลงนาม">{SIGNERS.map(x => <option key={x} value={x}>{x}</option>)}</optgroup>
                      </select>
                      {pick === NEW && <>
                        <input aria-label="ชื่อช่องใหม่" placeholder="ชื่อช่อง เช่น พื้นที่" value={fName} onChange={e => setFName(e.target.value)} />
                        <select aria-label="ชนิดช่อง" value={fType} onChange={e => setFType(e.target.value as TType)}>{TYPES.map(t => <option key={t.v} value={t.v}>{t.label}</option>)}</select>
                      </>}
                      <button type="button" className="btn secondary" onClick={insertField}>แทรกตรงเคอร์เซอร์ (ไม่เลือก = ท้ายย่อหน้า)</button>
                    </div>

                    <h4>ทำซ้ำย่อหน้า</h4>
                    <div className="te-ins">
                      <input aria-label="ชื่อกลุ่ม" placeholder="ชื่อกลุ่ม เช่น ช่วงเวลา" value={loopName} onChange={e => setLoopName(e.target.value)} />
                      <select aria-label="ถึงย่อหน้า" value={Math.max(sel, loopTo)} onChange={e => setLoopTo(Number(e.target.value))}>
                        {paras.map((_, k) => k >= sel ? <option key={k} value={k}>ถึง {snip(k)}</option> : null)}
                      </select>
                      <button type="button" className="btn secondary" onClick={makeLoop}>ทำซ้ำตั้งแต่ย่อหน้านี้</button>
                    </div>
                  </>
                )}

                <h4>จัดการย่อหน้า</h4>
                <div className="te-acts">
                  <button type="button" className="btn secondary" onClick={() => { edit(insertParaAfter(items, cur.item)); setSel(sel + 1); }}>＋ เพิ่มย่อหน้าใหม่ใต้นี้</button>
                  <button type="button" className="btn secondary" onClick={() => { edit(duplicatePara(items, cur.item)); setSel(sel + 1); }}>⧉ คัดลอกย่อหน้า</button>
                  <button type="button" className="btn secondary te-del" onClick={() => { if (window.confirm("ลบย่อหน้านี้ใช่หรือไม่?")) { edit(deleteItem(items, cur.item)); setSel(Math.max(0, sel - 1)); } }}>🗑 ลบย่อหน้า</button>
                </div>
              </div>
            )}

            {tab === "fields" && (
              <div className="te-pane">
                <p className="muted ne-hint">ตั้งชนิดช่อง บังคับกรอก ค่าเริ่มต้น และคำแนะนำที่นี่ แก้ชื่อช่องแล้วระบบเปลี่ยนในเอกสารให้ทุกจุด</p>
                {schema.nodes.length === 0 && <p className="muted">ยังไม่มีช่องกรอก — เลือกย่อหน้าแล้วแทรกช่องที่แท็บ “แก้ย่อหน้า”</p>}
                {schema.nodes.map(n => fieldRow(n, 0))}
                {schema.signer && <p className="muted ne-hint">มีช่อง “ผู้ลงนาม” (เลือกจากรายชื่อผู้ลงนามตอนสร้างประกาศ)</p>}
                {schema.errors.length > 0 && <p className="error" role="alert" style={{ whiteSpace: "pre-line" }}>{schema.errors.join("\n")}</p>}
              </div>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
