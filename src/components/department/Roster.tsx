"use client";

import { useState } from "react";
import { fmtPosition, splitName } from "@/lib/roster";

export type RosterRow = {
  id: string; employee_code: string; full_name: string; position: string | null; phone: string | null;
};

export function Roster({ rows }: { rows: RosterRow[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const anyPicked = rows.some(r => picked.includes(r.id));
  const allPicked = rows.length > 0 && rows.every(r => picked.includes(r.id));
  const printCount = anyPicked ? rows.filter(r => picked.includes(r.id)).length : rows.length;
  const toggle = (id: string) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAll = () => setPicked(allPicked ? [] : rows.map(r => r.id));
  let printNo = 0;
  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>รายชื่อแผนก</h1>
          <p className="muted roster-sub" style={{ margin: 0 }}>
            พนักงานในแผนก {rows.length} คน · ข้อมูลตามหน้า &ldquo;ข้อมูลส่วนตัว&rdquo; (ช่องที่ยังไม่กรอกจะเว้นว่าง)
          </p>
          <p className="sched-tip roster-tip">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
            <span>พิมพ์ {printCount} คน{anyPicked ? " (เฉพาะที่ติ๊ก)" : " (ทั้งหมด)"} · ส่งออก PDF: เลือกเครื่องพิมพ์เป็น &ldquo;บันทึกเป็น PDF&rdquo; · พิมพ์เฉพาะบางคน: ติ๊กช่อง &ldquo;พิมพ์&rdquo; ท้ายแถว (ไม่ติ๊ก = พิมพ์ทั้งหมด)</span>
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn" onClick={() => window.print()}>🖨 พิมพ์รายชื่อ</button>
        </div>
      </div>

      <section className="roster-sheet" aria-label="รายชื่อพนักงานในแผนก">
        <header className="roster-head">
          <b>การไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม</b>
          <span>แผนกปฏิบัติการและบำรุงรักษาระบบไฟฟ้า</span>
        </header>
        <div className="roster-wrap">
          <table className="roster-table">
            <caption>รายชื่อ</caption>
            <thead>
              <tr>
                <th className="c">ลำดับ</th><th className="c">รหัสพนักงาน</th><th className="c">คำนำหน้า</th>
                <th className="c">ชื่อ</th><th className="c">สกุล</th><th className="c">ตำแหน่ง</th><th className="c">เบอร์</th><th className="c roster-note">หมายเหตุ</th>
                <th className="c no-print pick-col"><label className="pick-all roster-pickall"><input type="checkbox" checked={allPicked} onChange={toggleAll} aria-label="เลือกทั้งหมดเพื่อพิมพ์" />พิมพ์</label></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const n = splitName(r.full_name);
                const on = picked.includes(r.id);
                const hidden = anyPicked && !on;
                if (!hidden) printNo += 1;
                return (
                  <tr key={r.id} className={hidden ? "no-print row-dim" : undefined}>
                    <td className="c"><span className="no-print">{i + 1}</span><span className="print-only-inline">{printNo}</span></td>
                    <td className="c code">{r.employee_code}</td>
                    <td>{n.prefix}</td>
                    <td>{n.first}</td>
                    <td>{n.last}</td>
                    <td className="pos">{fmtPosition(r.position)}</td>
                    <td className="nw">{r.phone ?? ""}</td>
                    <td className="roster-note"></td>
                    <td className="c no-print pick-col"><input type="checkbox" className="pick-box" aria-label={`พิมพ์ ${r.full_name}`} checked={on} onChange={() => toggle(r.id)} /></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={9} className="c">ไม่พบรายชื่อ</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
