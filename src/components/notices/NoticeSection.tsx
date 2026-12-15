"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { equipmentLabel, fmtDateTime } from "@/lib/plan-meta";
import { downloadBlob } from "@/lib/plan-image";
import { buildNoticeDocx, buildTemplateDocx } from "@/lib/notice-docx";
import { KIND_LABEL, lineToRow, noticeFileName, noticeListLabel } from "@/lib/notice";
import type { CustomNotice, LineData, Notice, NoticeKind, NoticeTemplate, Signer } from "@/lib/notice";
import type { EmployeeProfile } from "@/types/employee";
import type { WorkPlan } from "@/types/plan";
import { NoticeEditor } from "./NoticeEditor";
import { CustomNoticeEditor } from "./CustomNoticeEditor";
import { buildFromTemplate } from "@/lib/notice-template";
import { fetchTemplateBytes, isLineTemplate, loadTemplates as fetchTemplates } from "@/lib/notice-template-db";

type Info = { notified: boolean; notified_at: string | null; notified_source: string | null };

/** กล่อง "แผนดับไฟ" ในหน้ารายละเอียดแผน: ข้อมูลดับไฟ + (ผู้อนุมัติ) สร้างประกาศ/หนังสือ และติ๊ก "ทำประกาศดับไฟแล้ว" */
/** รหัสบทบาทของผู้บริหารในตาราง employees.role */
const EXEC_ROLES = ["executive"] as const;

export function NoticeSection({ plan, profile, supabase, onNotifiedChange, compact }: {
  plan: WorkPlan; profile: EmployeeProfile; supabase: SupabaseClient; onNotifiedChange: (v: boolean) => void;
  /** compact = ใช้ในฟอร์มแก้ไขแผน: ไม่แสดงรายละเอียดดับไฟซ้ำ */
  compact?: boolean;
}) {
  const o = plan.outage!;
  const isAdmin = profile.role === "admin";
  /** ผู้ที่ดาวน์โหลด Word/PDF ได้นอกจากแอดมิน (ผู้บริหาร) — ผู้ใช้ทั่วไปดูได้อย่างเดียว */
  const canDl = isAdmin || (EXEC_ROLES as readonly string[]).includes(profile.role);
  const [info, setInfo] = useState<Info>({ notified: Boolean(o.notified), notified_at: null, notified_source: null });
  const [all, setAll] = useState<(Notice | CustomNotice)[]>([]);
  const notices = all.filter((n): n is Notice => n.kind !== "custom");
  const customs = all.filter((n): n is CustomNotice => n.kind === "custom");
  const [templates, setTemplates] = useState<NoticeTemplate[]>([]);
  const [custom, setCustom] = useState<{ template: NoticeTemplate; notice: CustomNotice | null } | null>(null);
  const [signers, setSigners] = useState<Signer[]>([]);
  const [editor, setEditor] = useState<{ kind: NoticeKind; notice: Notice | null; seed?: LineData | null; startIdx?: number; addNew?: boolean; tpl?: { id: string; name: string } | null; grp?: string | null } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const loadInfo = useCallback(async () => {
    const { data } = await supabase.from("outage_plans").select("notified, notified_at, notified_source").eq("plan_id", plan.id).maybeSingle();
    if (data) { const v = data as Info; setInfo(v); onNotifiedChange(Boolean(v.notified)); }
  }, [supabase, plan.id, onNotifiedChange]);
  const loadNotices = useCallback(async () => {
    const { data } = await supabase.from("outage_notices").select("id, plan_id, kind, template_id, data, updated_at").eq("plan_id", plan.id).order("created_at");
    setAll((data ?? []) as unknown as (Notice | CustomNotice)[]);
  }, [supabase, plan.id]);
  const loadSigners = useCallback(async () => {
    const { data } = await supabase.from("notice_signers").select("id, name, position, sort_order").order("sort_order");
    setSigners((data ?? []) as Signer[]);
  }, [supabase]);

  const loadTemplates = useCallback(async () => {
    setTemplates(await fetchTemplates(supabase));
  }, [supabase]);

  useEffect(() => {
    void loadInfo();
    void loadNotices(); void loadSigners();
    if (isAdmin) void loadTemplates();
  }, [loadInfo, loadNotices, loadSigners, loadTemplates, isAdmin]);

  async function tick(v: boolean) {
    setErr(""); setBusy(true);
    const { error } = await supabase.from("outage_plans").update({ notified: v }).eq("plan_id", plan.id);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await loadInfo();
  }
  async function remove(n: Notice) {
    if (!window.confirm("ลบเอกสารฉบับนี้ใช่หรือไม่?")) return;
    const { error } = await supabase.from("outage_notices").delete().eq("id", n.id);
    if (error) { setErr(error.message); return; }
    void loadNotices();
  }
  async function word(n: Notice) {
    setErr("");
    try {
      let blob: Blob | null = null;
      if (n.template_id && n.kind === "line") { // ออกจากแบบฟอร์มที่อัปโหลด (ผู้ใช้ที่อ่านแบบฟอร์มไม่ได้ จะได้แบบมาตรฐานแทน)
        const d = n.data as LineData;
        try { blob = await buildTemplateDocx(await fetchTemplateBytes(supabase, n.template_id), lineToRow(d), d.signer); } catch { blob = null; }
      }
      downloadBlob(blob ?? await buildNoticeDocx(n.kind, n.data), noticeFileName(n.kind, n.data, "docx"));
    }
    catch (e) { setErr(e instanceof Error ? e.message : "สร้างไฟล์ Word ไม่สำเร็จ"); }
  }

  async function wordCustom(n: CustomNotice) {
    setErr("");
    try {
      const bytes = await fetchTemplateBytes(supabase, n.template_id);
      const t = templates.find(x => x.id === n.template_id);
      downloadBlob(await buildFromTemplate(bytes, n.data.values as never, n.data.signer), `${t?.name ?? "ประกาศดับไฟ"}_${n.updated_at.slice(0, 10)}.docx`);
    } catch (e) { setErr(e instanceof Error ? e.message : "สร้างไฟล์ Word ไม่สำเร็จ"); }
  }
  const tplOn = (key: "general" | "line") => { const t = templates.find(x => x.key === key); return t ? t.active : true; };
  const customTpls = templates.filter(t => !t.key && t.active);

  const general = notices.find(n => n.kind === "general") ?? null;
  const letters = notices.filter(n => n.kind === "line");
  const tplOf = (n: Notice) => (n.template_id ? templates.find(t => t.id === n.template_id) ?? null : null);
  /** เปิดหนังสือเฉพาะไลน์: ฉบับที่สร้างจากแบบฟอร์มที่อัปโหลดใช้หน้าจอเดียวกัน (พลิกหน้าได้เฉพาะฉบับจากแบบฟอร์มเดียวกัน) */
  const openNotice = (n: Notice) => {
    const t = tplOf(n); const grp = letters.filter(x => (x.template_id ?? null) === (n.template_id ?? null));
    setEditor({ kind: n.kind, notice: n, startIdx: Math.max(0, grp.findIndex(x => x.id === n.id)), tpl: t ? { id: t.id, name: t.name } : null, grp: n.template_id ?? null });
  };
  async function addFromTemplate(t: NoticeTemplate) {
    setErr("");
    if (await isLineTemplate(supabase, t.id)) setEditor({ kind: "line", notice: null, addNew: true, tpl: { id: t.id, name: t.name }, grp: t.id });
    else setCustom({ template: t, notice: null });
  }
  const label = (n: Notice) => noticeListLabel(n.kind as "general" | "line", n.data);

  return (
    <section className={compact ? "notice-compact" : "outage-view"} aria-label="แผนดับไฟ">
      {!compact && <>
      <div className="outage-view-head"><b>⚡ แผนดับไฟ</b>
        <span className={`result-badge ${info.notified ? "r-completed" : "r-partial"}`}>{info.notified ? "ทำประกาศดับไฟแล้ว" : "ยังไม่ได้ทำประกาศดับไฟ"}</span></div>
      <dl className="facts">
        <div><dt>พื้นที่</dt><dd>{o.area}</dd></div>
        <div><dt>ฟีดเดอร์</dt><dd>{o.feeder || "-"}</dd></div>
        <div><dt>เริ่มดับไฟ</dt><dd>{fmtDateTime(o.outage_start)}</dd></div>
        <div><dt>จ่ายไฟกลับ</dt><dd>{fmtDateTime(o.outage_end)}</dd></div>
        <div><dt>ประเภทอุปกรณ์</dt><dd>{equipmentLabel(o.equipment) || "-"}</dd></div>
        {o.note && <div><dt>หมายเหตุ</dt><dd>{o.note}</dd></div>}
      </dl>
      </>}

      {!isAdmin && notices.length > 0 && (
        <div className="notice-box no-img">
          <b>ประกาศดับไฟ</b>
          <ul className="notice-list">
            {[...(general ? [general] : []), ...letters].map(n => (
              <li key={n.id}><span title={label(n)}>{label(n)}</span>
                <span className="notice-btns">
                  <button type="button" className="btn secondary" onClick={() => openNotice(n)}>ดู</button>
                  {canDl && <button type="button" className="btn secondary" onClick={() => void word(n)}>Word</button>}
                </span></li>
            ))}
          </ul>
          <p className="muted ne-hint">{info.notified ? "ทำประกาศดับไฟแล้ว" : "ยังไม่ได้ทำประกาศดับไฟ"}</p>
        </div>
      )}
      {isAdmin && (
        <div className="notice-box no-img">
          <b>ประกาศดับไฟ</b>
          <p className="muted ne-hint">เลือกสร้างในระบบได้ทั้ง 2 แบบ ถ้าทำใน Word ข้างนอกแล้ว ติ๊กช่องด้านล่างได้เลย</p>
          {(notices.length > 0 || customs.length > 0) && (
            <ul className="notice-list">
              {customs.map(n => (
                <li key={n.id}><span>{templates.find(t => t.id === n.template_id)?.name ?? "แบบฟอร์มที่อัปโหลด"}</span>
                  <span className="notice-btns">
                    <button type="button" className="btn secondary" onClick={() => { const t = templates.find(x => x.id === n.template_id); if (t) setCustom({ template: t, notice: n }); }}>เปิด/แก้ไข</button>
                    <button type="button" className="btn secondary" onClick={() => void wordCustom(n)}>Word</button>
                    <button type="button" className="btn secondary" onClick={() => void remove(n as unknown as Notice)}>ลบ</button>
                  </span></li>
              ))}
              {[...(general ? [general] : []), ...letters].map(n => (
                <li key={n.id}><span title={label(n)}>{label(n)}</span>
                  <span className="notice-btns">
                    <button type="button" className="btn secondary" onClick={() => openNotice(n)}>เปิด/แก้ไข</button>
                    <button type="button" className="btn secondary" onClick={() => void word(n)}>Word</button>
                    <button type="button" className="btn secondary" onClick={() => void remove(n)}>ลบ</button>
                  </span></li>
              ))}
            </ul>
          )}
          <div className="chips">
            {!general && tplOn("general") && <button type="button" className="btn secondary" onClick={() => setEditor({ kind: "general", notice: null })}>+ {KIND_LABEL.general}</button>}
            {tplOn("line") && <button type="button" className="btn secondary" onClick={() => setEditor({ kind: "line", notice: null, addNew: true })}>
              + {letters.length ? "หนังสือหน่วยงานอื่น" : KIND_LABEL.line}</button>}
            {customTpls.map(t => <button key={t.id} type="button" className="btn secondary" onClick={() => void addFromTemplate(t)}>+ {t.name}</button>)}
            <a className="btn secondary" href="/notices">⚙ จัดการแบบฟอร์ม</a>
          </div>
          <label className="outage-toggle notice-tick">
            <input type="checkbox" checked={info.notified} disabled={busy} onChange={e => void tick(e.target.checked)} />
            <span>ทำประกาศดับไฟแล้ว <small className="muted">ต้องติ๊กก่อนจึงจะอนุมัติแผนนี้ได้</small></span>
          </label>
          {info.notified && info.notified_at && (
            <p className="muted ne-hint">ติ๊กเมื่อ {fmtDateTime(info.notified_at)} · {info.notified_source === "system" ? "ทำในระบบ" : info.notified_source === "external" ? "ทำข้างนอกระบบ (Word)" : ""}</p>
          )}
          {err && <p className="error" role="alert">{err}</p>}
        </div>
      )}

      {custom && (
        <CustomNoticeEditor plan={plan} template={custom.template} notice={custom.notice} signers={signers}
          supabase={supabase} profileId={profile.id} onClose={() => setCustom(null)} onSaved={() => void loadNotices()} />
      )}
      {editor && (
        <NoticeEditor plan={plan} kind={editor.kind} notice={editor.notice} seed={editor.seed} signers={signers}
          supabase={supabase} profileId={profile.id}
          onClose={() => setEditor(null)} onSignersChanged={() => void loadSigners()}
          onSaved={() => void loadNotices()}
          readOnly={!isAdmin} noDownload={!canDl}
          tpl={editor.tpl}
          letters={editor.kind === "line" ? letters.filter(n => (n.template_id ?? null) === (editor.grp ?? null)).map(n => ({ id: n.id, data: n.data as LineData })) : undefined}
          startIdx={editor.startIdx} addNew={editor.addNew} />
      )}
    </section>
  );
}
