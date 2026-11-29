"use client";

import { fmtPosition, splitName } from "@/lib/roster";

export type RosterRow = {
  id: string; employee_code: string; full_name: string; position: string | null; phone: string | null;
};

export function Roster({ rows }: { rows: RosterRow[] }) {
  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>รายชื่อแผนก</h1>
          <p className="muted" style={{ margin: 0 }}>
            พนักงานในแผนก {rows.length} คน · ข้อมูลตามหน้า &ldquo;ข้อมูลส่วนตัว&rdquo; ของแต่ละคน (ตำแหน่ง/เบอร์ที่ยังไม่กรอกจะเว้นว่าง)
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
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const n = splitName(r.full_name);
                return (
                  <tr key={r.id}>
                    <td className="c">{i + 1}</td>
                    <td className="c code">{r.employee_code}</td>
                    <td>{n.prefix}</td>
                    <td>{n.first}</td>
                    <td>{n.last}</td>
                    <td className="pos">{fmtPosition(r.position)}</td>
                    <td className="nw">{r.phone ?? ""}</td>
                    <td className="roster-note"></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={8} className="c">ไม่พบรายชื่อ</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
