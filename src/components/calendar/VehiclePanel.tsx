"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fmtTime } from "@/lib/plan-meta";
import type { Vehicle, WorkPlan } from "@/types/plan";
import { fromYmd, ymd } from "./dates";

/** "นพ.05 (ทีมตัดต้นไม้)" → ชื่อ "นพ.05" + หมายเหตุ "(ทีมตัดต้นไม้)" (แสดงคนละบรรทัด) */
const splitCode = (code: string) => { const m = code.match(/^(.*?)\s*(\([^)]*\))\s*$/); return m && m[1] ? { main: m[1], note: m[2] } : { main: code, note: "" }; };

export type VehicleRow = { v: Vehicle; uses: WorkPlan[] };

/** แผง "รถวันนี้ / สถานะรถ": เลือกวันที่ดูว่าคันไหนว่าง และกดที่รถเพื่อเพิ่มแผนงานด้วยรถคันนั้น */
export function VehiclePanel({ vehicles, rows, vehDate, setVehDate, onPick, onOpenPlan, onManage }: {
  vehicles: Vehicle[]; rows: VehicleRow[]; vehDate: string; setVehDate: (v: string) => void;
  onPick: (v: Vehicle, date: string) => void; onOpenPlan: (p: WorkPlan) => void; onManage?: () => void;
}) {
  // แอดมิน (มีปุ่มจัดการรถ) ลากการ์ดเพื่อเรียงลำดับได้ — บันทึกลง sort_order ทันที
  const canSort = !!onManage;
  const supabase = useMemo(() => createClient(), []);
  const key = vehicles.map(v => v.id).join(",");
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [sortErr, setSortErr] = useState("");
  useEffect(() => { setOrder(null); }, [key]);
  const idx = (id: string) => { const i = order ? order.indexOf(id) : -1; return i < 0 ? 9999 : i; };
  const shown = order ? [...rows].sort((a, b) => idx(a.v.id) - idx(b.v.id)) : rows;
  async function dropOn(targetId: string) {
    const from = dragId; setDragId(null); setOverId(null);
    if (!from || from === targetId) return;
    const prev = shown.map(r => r.v);
    const a = prev.findIndex(v => v.id === from), b = prev.findIndex(v => v.id === targetId);
    if (a < 0 || b < 0) return;
    const next = prev.slice(); next.splice(b, 0, next.splice(a, 1)[0]);
    setOrder(next.map(v => v.id)); setSortErr("");
    // ใช้เลขลำดับเดิมของรถกลุ่มนี้สลับตำแหน่งกัน (รถที่ซ่อนอยู่ไม่ถูกแตะ); ถ้าเลขซ้ำ/ไม่มี ใช้ 1..n
    const have = prev.map(v => v.sort_order);
    const ok = have.every(x => typeof x === "number") && new Set(have).size === have.length;
    const slots = ok ? (have as number[]).slice().sort((x, y) => x - y) : next.map((_, i) => i + 1);
    const res = await Promise.all(next.map((v, i) => v.sort_order === slots[i] ? null : supabase.from("vehicles").update({ sort_order: slots[i] }).eq("id", v.id)));
    const bad = res.find(r => r && r.error);
    if (bad && bad.error) { setSortErr(bad.error.message); setOrder(null); }
  }
  const vehDay = fromYmd(vehDate);
  const vehIsToday = vehDate === ymd(new Date());
  const freeVehicles = rows.filter(x => x.uses.length === 0).length;
  const dateLabel = vehDay.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const shiftVehDate = (n: number) => setVehDate(ymd(new Date(vehDay.getFullYear(), vehDay.getMonth(), vehDay.getDate() + n)));
  if (vehicles.length === 0 && !onManage) return null;
  return (
    <section className="panel side-panel vehicle-panel" aria-label="สถานะรถวันนี้">
            <div className="today-head">
              <h2>{vehIsToday ? "รถวันนี้" : "สถานะรถ"}</h2>
              <span className="count-pill veh-count">ว่าง {freeVehicles}/{vehicles.length}</span>
            </div>
            <div className="veh-date">
              <button type="button" className="veh-date-btn" aria-label="วันก่อนหน้า" onClick={() => shiftVehDate(-1)}>‹</button>
              <input type="date" value={vehDate} aria-label="เลือกวันที่ดูสถานะรถ"
                onChange={e => { if (e.target.value) setVehDate(e.target.value); }} />
              <button type="button" className="veh-date-btn" aria-label="วันถัดไป" onClick={() => shiftVehDate(1)}>›</button>
              {!vehIsToday && <button type="button" className="veh-date-today" onClick={() => setVehDate(ymd(new Date()))}>วันนี้</button>}
            </div>
            <p className="muted veh-date-label">{dateLabel} · กดที่รถเพื่อเพิ่มแผนงาน{canSort && " · ลากเพื่อเรียงลำดับ"}</p>
            {sortErr && <p className="error" role="alert">{sortErr}</p>}
            <div className="veh-list">
              {shown.map(({ v, uses }) => (
                <div key={v.id} className={`veh-row ${uses.length ? "veh-busy" : "veh-free"}${dragId === v.id ? " veh-drag" : ""}${overId === v.id && dragId !== v.id ? " veh-drop" : ""}`} role="button" tabIndex={0}
                  draggable={canSort}
                  onDragStart={canSort ? e => { setDragId(v.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", v.id); } : undefined}
                  onDragOver={canSort ? e => { if (dragId) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overId !== v.id) setOverId(v.id); } } : undefined}
                  onDrop={canSort ? e => { e.preventDefault(); void dropOn(v.id); } : undefined}
                  onDragEnd={canSort ? () => { setDragId(null); setOverId(null); } : undefined}
                  title={`เพิ่มแผนงานโดยใช้รถ ${v.code}`}
                  onClick={() => onPick(v, vehDate)}
                  onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onPick(v, vehDate); } }}>
                  <div className="veh-top">
                    <span className="veh-name">
                      <b>🚗 {splitCode(v.code).main}</b>
                      {splitCode(v.code).note && <small className="veh-note">{splitCode(v.code).note}</small>}
                      {v.plate && <small className="muted">{v.plate}</small>}
                    </span>
                    <span className="veh-state">{uses.length ? "ใช้งาน" : "ว่าง"}</span>
                  </div>
                  {uses.map(p => (
                    <button key={p.id} className="veh-use" onClick={e => { e.stopPropagation(); onOpenPlan(p); }}>
                      <span>{fmtTime(p.start_at)}–{fmtTime(p.end_at)}</span> {p.title}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            {onManage && <button type="button" className="btn secondary veh-manage" onClick={onManage}>⚙ จัดการรถ (เพิ่ม/แก้ไข/ลบ)</button>}
          </section>
  );
}
