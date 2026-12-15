"use client";

import { useCallback, useEffect, useState } from "react";
import type { createClient } from "@/lib/supabase/client";
import type { Vehicle } from "@/types/plan";

type Supa = ReturnType<typeof createClient>;

/** จัดการรถ (เฉพาะแอดมิน): เพิ่ม / แก้ไข / เรียงลำดับ (ลากหรือกด ▲▼) / ซ่อน-เปิดใช้ / ลบ — สิทธิ์ถูกบังคับที่ฐานข้อมูลด้วย */
export function VehicleManager({ supabase, onClose, onChanged }: {
  supabase: Supa; onClose: () => void; onChanged: () => void;
}) {
  const [list, setList] = useState<Vehicle[] | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [plate, setPlate] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newPlate, setNewPlate] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("vehicles").select("id, code, plate, sort_order, active").order("sort_order");
    if (error) setErr(error.message); else setList((data ?? []) as Vehicle[]);
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => PromiseLike<{ error: { message: string; code?: string } | null }>, friendly?: (c?: string) => string | null) {
    setBusy(true); setErr("");
    const { error } = await fn();
    setBusy(false);
    if (error) { setErr((friendly && friendly(error.code)) || (error.code === "23505" ? "มีรถชื่อ/รหัสนี้อยู่แล้ว" : error.message)); return false; }
    await load(); onChanged(); return true;
  }

  /** ลากสลับลำดับ (หรือกด ▲▼) แล้วบันทึกเลขลำดับใหม่ 1..n */
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  async function saveOrder(next: Vehicle[]) {
    const changed = next.map((v, i) => ({ v, order: i + 1 })).filter(x => x.v.sort_order !== x.order);
    setList(next.map((v, i) => ({ ...v, sort_order: i + 1 })));
    if (!changed.length) return;
    setBusy(true); setErr("");
    const res = await Promise.all(changed.map(x => supabase.from("vehicles").update({ sort_order: x.order }).eq("id", x.v.id)));
    setBusy(false);
    const bad = res.find(r => r.error);
    if (bad?.error) { setErr(bad.error.message); await load(); return; }
    onChanged();
  }
  const moveTo = (id: string, toIdx: number) => {
    if (!list) return;
    const from = list.findIndex(v => v.id === id);
    if (from < 0 || toIdx < 0 || toIdx >= list.length || from === toIdx) return;
    const next = list.slice(); next.splice(toIdx, 0, next.splice(from, 1)[0]);
    void saveOrder(next);
  };

  async function add() {
    const c = newCode.trim();
    if (!c) { setErr("กรอกชื่อ/รหัสรถ"); return; }
    const max = Math.max(0, ...(list ?? []).map(v => v.sort_order ?? 0));
    if (await run(() => supabase.from("vehicles").insert({ code: c, plate: newPlate.trim(), sort_order: max + 1, active: true }))) {
      setNewCode(""); setNewPlate("");
    }
  }
  async function saveEdit(v: Vehicle) {
    const c = code.trim();
    if (!c) { setErr("กรอกชื่อ/รหัสรถ"); return; }
    if (await run(() => supabase.from("vehicles").update({ code: c, plate: plate.trim() }).eq("id", v.id))) setEditId(null);
  }
  async function toggle(v: Vehicle) {
    await run(() => supabase.from("vehicles").update({ active: !(v.active ?? true) }).eq("id", v.id));
  }
  async function remove(v: Vehicle) {
    if (!window.confirm(`ลบรถ "${v.code}" ใช่หรือไม่?`)) return;
    await run(() => supabase.from("vehicles").delete().eq("id", v.id),
      c => c === "23503" ? `รถ "${v.code}" ถูกใช้ในแผนงานแล้ว ลบไม่ได้ — กด "ซ่อน" เพื่อเลิกใช้แทน (ประวัติเดิมยังอยู่)` : null);
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="จัดการรถ">
      <section className="modal veh-mgr">
        <div className="modal-head">
          <h2>🚗 จัดการรถ</h2>
          <button className="icon-btn" onClick={onClose} aria-label="ปิด">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <p className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>เฉพาะผู้ดูแลระบบ · รถที่ “ซ่อน” จะไม่แสดงในปฏิทินและตัวเลือกแผนงาน</p>

        <div className="vm-add">
          <input placeholder="ชื่อ/รหัสรถ เช่น นพ.05" value={newCode} onChange={e => setNewCode(e.target.value)} aria-label="ชื่อหรือรหัสรถใหม่" />
          <input placeholder="ทะเบียน เช่น 80-1234 นพ." value={newPlate} onChange={e => setNewPlate(e.target.value)} aria-label="ทะเบียนรถใหม่" />
          <button className="btn" disabled={busy} onClick={() => void add()}>+ เพิ่มรถ</button>
        </div>
        {err && <p className="error" role="alert">{err}</p>}

        {list === null ? <p className="muted">กำลังโหลด...</p> : list.length === 0 ? <p className="muted">ยังไม่มีรถ</p> : (
          <ul className="vm-list">
            {list.map((v, idx) => (
              <li key={v.id} className={`${v.active === false ? "off" : ""}${dragId === v.id ? " dragging" : ""}${overId === v.id && dragId !== v.id ? " drag-over" : ""}`}
                draggable={editId === null && !busy}
                onDragStart={e => { setDragId(v.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", v.id); }}
                onDragOver={e => { if (dragId) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overId !== v.id) setOverId(v.id); } }}
                onDrop={e => { e.preventDefault(); if (dragId) moveTo(dragId, idx); setDragId(null); setOverId(null); }}
                onDragEnd={() => { setDragId(null); setOverId(null); }}>
                {editId === v.id ? (
                  <>
                    <input value={code} onChange={e => setCode(e.target.value)} aria-label="ชื่อ/รหัสรถ" />
                    <input value={plate} onChange={e => setPlate(e.target.value)} aria-label="ทะเบียน" />
                    <span className="vm-btns">
                      <button className="btn" disabled={busy} onClick={() => void saveEdit(v)}>บันทึก</button>
                      <button className="btn secondary" onClick={() => setEditId(null)}>ยกเลิก</button>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="vm-name"><span className="vm-grip" title="ลากเพื่อเรียงลำดับ" aria-hidden="true">⠿</span><b>{v.code}</b>{v.plate && <small className="muted"> {v.plate}</small>}{v.active === false && <em> (ซ่อนอยู่)</em>}</span>
                    <span className="vm-btns">
                      <button className="btn secondary vm-mv" disabled={busy || idx === 0} onClick={() => moveTo(v.id, idx - 1)} aria-label={`เลื่อน ${v.code} ขึ้น`} title="เลื่อนขึ้น">▲</button>
                      <button className="btn secondary vm-mv" disabled={busy || idx === list.length - 1} onClick={() => moveTo(v.id, idx + 1)} aria-label={`เลื่อน ${v.code} ลง`} title="เลื่อนลง">▼</button>
                      <button className="btn secondary" disabled={busy} onClick={() => { setEditId(v.id); setCode(v.code); setPlate(v.plate ?? ""); setErr(""); }}>แก้ไข</button>
                      <button className="btn secondary" disabled={busy} onClick={() => void toggle(v)}>{v.active === false ? "เปิดใช้" : "ซ่อน"}</button>
                      <button className="btn danger" disabled={busy} onClick={() => void remove(v)}>ลบ</button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
