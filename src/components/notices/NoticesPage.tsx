"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PLAN_SELECT, fmtDate } from "@/lib/plan-meta";
import { downloadBlob } from "@/lib/plan-image";
import { buildNoticeDocx, buildTemplateDocx } from "@/lib/notice-docx";
import { buildFromTemplate } from "@/lib/notice-template";
import { fetchTemplateBytes, isLineTemplate, loadTemplates } from "@/lib/notice-template-db";
import { KIND_LABEL, lineToRow, noticeFileName, noticeListLabel } from "@/lib/notice";
import type { CustomNotice, LineData, Notice, NoticeKind, NoticeTemplate, Signer } from "@/lib/notice";
import type { EmployeeProfile } from "@/types/employee";
import type { WorkPlan } from "@/types/plan";
import { CustomNoticeEditor } from "./CustomNoticeEditor";
import { NoticeEditor } from "./NoticeEditor";
import { NoticeTemplateManager } from "./NoticeTemplateManager";

type Any = Notice | CustomNotice;
type Open = { plan: WorkPlan; kind: NoticeKind; notice: Notice | null; seed?: LineData | null; startIdx?: number; addNew?: boolean; tpl?: { id: string; name: string } | null; grp?: string | null } | { plan: WorkPlan; tpl: NoticeTemplate; cnotice: CustomNotice | null };

export function NoticesPage({ profile }: { profile: EmployeeProfile }) {
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<"notices" | "forms">("notices");
  const [plans, setPlans] = useState<WorkPlan[]>([]);
  const [notices, setNotices] = useState<Any[]>([]);
  const [templates, setTemplates] = useState<NoticeTemplate[]>([]);
  const [signers, setSigners] = useState<Signer[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<Open | null>(null);
  const [pickTpl, setPickTpl] = useState(""); const [pickPlan, setPickPlan] = useState("");
  const [linking, setLinking] = useState<{ id: string; plan: string } | null>(null);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 60 * 86400000).toISOString();
    const [p, n, s, t] = await Promise.all([
      supabase.from("work_plans").select(PLAN_SELECT).gte("end_at", since).neq("status", "cancelled").order("start_at", { ascending: false }).limit(300),
      supabase.from("outage_notices").select("id, plan_id, kind, template_id, data, updated_at").order("updated_at", { ascending: false }),
      supabase.from("notice_signers").select("id, name, position, sort_order").order("sort_order"),
      loadTemplates(supabase)
    ]);
    if (p.error) setErr(p.error.message);
    if (n.error) setErr(n.error.message);
    const base = ((p.data ?? []) as unknown as WorkPlan[]).filter(x => x.outage);
    const nl = (n.data ?? []) as unknown as Any[];
    // แผนที่ประกาศผูกไว้แต่อยู่นอกช่วงที่โหลด: ดึงมาเพิ่มให้ชื่อแผนขึ้น
    const miss = Array.from(new Set(nl.map(x => x.plan_id as string | null).filter((id): id is string => !!id && !base.some(b => b.id === id))));
    if (miss.length) {
      const m = await supabase.from("work_plans").select(PLAN_SELECT).in("id", miss);
      base.push(...((m.data ?? []) as unknown as WorkPlan[]));
    }
    setPlans(base);
    setNotices(nl);
    setSigners((s.data ?? []) as Signer[]);
    setTemplates(t);
    setLoading(false);
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  const planOf = (id: string) => plans.find(p => p.id === id);
  const activeTpls = templates.filter(t => t.active);
  const noticeCount = (planId: string) => notices.filter(n => n.plan_id === planId).length;
  const withoutNotice = plans.filter(p => noticeCount(p.id) === 0 && !p.outage?.notified && p.approval_status !== "draft");

  const tplName = (n: Any) => n.kind === "custom" ? (templates.find(t => t.id === n.template_id)?.name ?? "แบบฟอร์มที่อัปโหลด")
    : noticeListLabel(n.kind, n.data);

  /** ประกาศที่ยังไม่ผูกแผนงาน: ใช้แผนว่าง (id ว่าง = บันทึกเป็น plan_id null) */
  const stubPlan = () => ({ id: "", title: "", location: null, start_at: null, end_at: null, outage: null }) as unknown as WorkPlan;
  async function startNew(planId: string, tplId: string) {
    setErr("");
    const plan = planId ? planOf(planId) : stubPlan(); const t = templates.find(x => x.id === tplId);
    if (!plan || !t) { setErr("เลือกแบบฟอร์มก่อน"); return; }
    if (t.key === "general") {
      const ex = plan.id ? notices.find((n): n is Notice => n.plan_id === plan.id && n.kind === "general") : undefined;
      setOpen({ plan, kind: "general", notice: ex ?? null });
    } else if (t.key === "line") {
      setOpen({ plan, kind: "line", notice: null, addNew: true });
    } else if (await isLineTemplate(supabase, t.id)) {
      setOpen({ plan, kind: "line", notice: null, addNew: true, tpl: { id: t.id, name: t.name }, grp: t.id });
    } else setOpen({ plan, tpl: t, cnotice: null });
  }
  function openNotice(n: Any) {
    const plan = n.plan_id ? planOf(n.plan_id) : stubPlan(); if (!plan) { setErr("ไม่พบแผนงานของประกาศนี้ในช่วงที่แสดง"); return; }
    if (n.kind === "custom") { const t = templates.find(x => x.id === n.template_id); if (t) setOpen({ plan, tpl: t, cnotice: n }); }
    else {
      const ls = notices.filter((x): x is Notice => !!plan.id && x.plan_id === plan.id && x.kind === "line" && (x.template_id ?? null) === (n.template_id ?? null));
      const t = n.template_id ? templates.find(x => x.id === n.template_id) : null;
      setOpen({ plan, kind: n.kind, notice: n, startIdx: Math.max(0, ls.findIndex(x => x.id === n.id)), tpl: t ? { id: t.id, name: t.name } : null, grp: n.template_id ?? null });
    }
  }
  async function word(n: Any) {
    setErr("");
    try {
      if (n.kind === "custom") downloadBlob(await buildFromTemplate(await fetchTemplateBytes(supabase, n.template_id), n.data.values as never, n.data.signer), `${tplName(n)}_${n.updated_at.slice(0, 10)}.docx`);
      else if (n.template_id && n.kind === "line") { const d = n.data as LineData; downloadBlob(await buildTemplateDocx(await fetchTemplateBytes(supabase, n.template_id), lineToRow(d), d.signer), noticeFileName("line", d, "docx")); }
      else downloadBlob(await buildNoticeDocx(n.kind, n.data), noticeFileName(n.kind, n.data, "docx"));
    } catch (e) { setErr(e instanceof Error ? e.message : "สร้างไฟล์ Word ไม่สำเร็จ"); }
  }
  async function attach(n: Any, planId: string) {
    setErr("");
    const { error } = await supabase.from("outage_notices").update({ plan_id: planId || null }).eq("id", n.id);
    if (error) { setErr(/duplicate|unique/i.test(error.message) ? "แผนงานนี้มีประกาศทั่วไปอยู่แล้ว (1 แผนมีประกาศทั่วไปได้ 1 ฉบับ)" : error.message); return; }
    setLinking(null); void load();
  }
  async function remove(n: Any) {
    if (!window.confirm("ลบเอกสารฉบับนี้ใช่หรือไม่?")) return;
    const { error } = await supabase.from("outage_notices").delete().eq("id", n.id);
    if (error) { setErr(error.message); return; }
    void load();
  }

  return (
    <section className="panel">
      <h1>ประกาศดับไฟ</h1>
      <div className="np-page-tabs" role="tablist">
        <button type="button" className="btn secondary" aria-pressed={tab === "notices"} onClick={() => setTab("notices")}>ประกาศที่สร้างแล้ว</button>
        <button type="button" className="btn secondary" aria-pressed={tab === "forms"} onClick={() => setTab("forms")}>แบบฟอร์ม</button>
      </div>
      {err && <p className="error" role="alert">{err}</p>}

      {tab === "forms" ? (
        <NoticeTemplateManager inline templates={templates} supabase={supabase} profileId={profile.id} onClose={() => undefined} onChanged={() => void load()} />
      ) : loading ? <p className="muted">กำลังโหลด...</p> : (
        <>
          <div className="np-new">
            <b>สร้างประกาศใหม่ (เลือกแผนงานตอนนี้หรือผูกทีหลังก็ได้)</b>
            <div className="ne-row">
              <div className="field"><label htmlFor="np-tpl">แบบฟอร์ม</label>
                <select id="np-tpl" value={pickTpl} onChange={e => setPickTpl(e.target.value)}>
                  <option value="">— เลือกแบบฟอร์ม —</option>
                  {activeTpls.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select></div>
              <div className="field"><label htmlFor="np-plan">แผนงาน (ไม่บังคับ — เฉพาะที่มีงานดับไฟ)</label>
                <select id="np-plan" value={pickPlan} onChange={e => setPickPlan(e.target.value)}>
                  <option value="">— ยังไม่ผูกแผนงาน —</option>
                  {plans.map(p => <option key={p.id} value={p.id}>{fmtDate(p.outage!.outage_start)} · {p.title} · {p.outage!.area}{noticeCount(p.id) ? ` (มีประกาศ ${noticeCount(p.id)})` : ""}</option>)}
                </select></div>
            </div>
            <div className="chips"><button type="button" className="btn" onClick={() => void startNew(pickPlan, pickTpl)}>เริ่มสร้าง</button></div>
          </div>

          {withoutNotice.length > 0 && (
            <>
              <h2 style={{ fontSize: 16 }}>แผนดับไฟที่ยังไม่ได้ทำประกาศ ({withoutNotice.length})</h2>
              <table className="np-table"><tbody>
                {withoutNotice.map(p => (
                  <tr key={p.id}><td><b>{p.title}</b><br /><small className="muted">{p.outage!.area} · {fmtDate(p.outage!.outage_start)}</small></td>
                    <td style={{ textAlign: "right" }}><button type="button" className="btn secondary" onClick={() => { setPickPlan(p.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>เลือกแผนนี้</button></td></tr>
                ))}
              </tbody></table>
            </>
          )}

          <h2 style={{ fontSize: 16, marginTop: 18 }}>ประกาศที่สร้างแล้ว ({notices.length})</h2>
          {notices.length === 0 ? <p className="muted">ยังไม่มีประกาศ</p> : (
            <table className="np-table">
              <thead><tr><th>เอกสาร</th><th>แผนงาน</th><th>แก้ไขล่าสุด</th><th /></tr></thead>
              <tbody>
                {notices.map(n => { const p = n.plan_id ? planOf(n.plan_id) : undefined; const lk = linking?.id === n.id ? linking : null; return (
                  <tr key={n.id}>
                    <td className="np-name" title={tplName(n)}>{tplName(n)}</td>
                    <td>
                      {lk ? (
                        <span className="np-link">
                          <select aria-label="เลือกแผนงาน" value={lk.plan} onChange={e => setLinking({ id: n.id, plan: e.target.value })}>
                            <option value="">— ไม่ผูกแผนงาน —</option>
                            {plans.map(x => <option key={x.id} value={x.id}>{fmtDate(x.outage!.outage_start)} · {x.title}</option>)}
                          </select>
                          <button type="button" className="btn" onClick={() => void attach(n, lk.plan)}>บันทึก</button>
                          <button type="button" className="btn secondary" onClick={() => setLinking(null)}>ยกเลิก</button>
                        </span>
                      ) : (
                        <>
                          {p ? <><b>{p.title}</b><br /><small className="muted">{p.outage?.area} · {fmtDate(p.outage!.outage_start)}</small></>
                            : n.plan_id ? <span className="muted">แผนที่ไม่อยู่ในช่วงที่แสดง</span> : <span className="np-unlinked">ยังไม่ผูกแผนงาน</span>}
                          {" "}<button type="button" className="link-btn" onClick={() => setLinking({ id: n.id, plan: n.plan_id ?? "" })}>{n.plan_id ? "เปลี่ยนแผน" : "เลือกแผนงาน"}</button>
                        </>
                      )}
                    </td>
                    <td><small>{n.updated_at ? fmtDate(n.updated_at) : "-"}</small></td>
                    <td className="notice-btns" style={{ textAlign: "right" }}>
                      <button type="button" className="btn secondary" onClick={() => openNotice(n)}>เปิด/แก้ไข</button>
                      <button type="button" className="btn secondary" onClick={() => void word(n)}>Word</button>
                      <button type="button" className="btn secondary" onClick={() => void remove(n)}>ลบ</button>
                    </td>
                  </tr>); })}
              </tbody>
            </table>
          )}
        </>
      )}

      {open && "kind" in open && (
        <NoticeEditor plan={open.plan} kind={open.kind} notice={open.notice} seed={open.seed} signers={signers} supabase={supabase} profileId={profile.id}
          tpl={open.tpl}
          letters={open.kind === "line" ? notices.filter((n): n is Notice => !!open.plan.id && n.plan_id === open.plan.id && n.kind === "line" && (n.template_id ?? null) === (open.grp ?? null)).map(n => ({ id: n.id, data: n.data as LineData })) : undefined}
          startIdx={open.startIdx} addNew={open.addNew}
          onClose={() => setOpen(null)} onSignersChanged={() => void load()} onSaved={() => void load()} />
      )}
      {open && "cnotice" in open && (
        <CustomNoticeEditor plan={open.plan} template={open.tpl} notice={open.cnotice} signers={signers} supabase={supabase} profileId={profile.id}
          onClose={() => setOpen(null)} onSaved={() => void load()} />
      )}
    </section>
  );
}
