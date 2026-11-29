"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

// ลิงก์ปฏิทินส่วนตัว (iCal) — ซิงก์แผนงานของฉันเข้า Google Calendar / iPhone / Outlook
export function CalendarSync() {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  async function load(reset: boolean) {
    setBusy(true); setErr("");
    const { data, error } = await createClient().rpc(reset ? "reset_calendar_token" : "my_calendar_token");
    setBusy(false);
    if (error || typeof data !== "string") { setErr(error?.message ?? "ไม่สามารถสร้างลิงก์ได้ (ตรวจสอบว่ารัน SQL 016 แล้ว)"); return; }
    setToken(data); setConfirmReset(false); setCopied(false);
  }

  const host = typeof window !== "undefined" ? window.location.host : "";
  const path = token ? `/api/calendar/${token}.ics` : "";
  const httpsUrl = token ? `https://${host}${path}` : "";
  const webcal = token ? `webcal://${host}${path}` : "";
  const google = token ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` : "";

  async function copy() {
    try { await navigator.clipboard.writeText(httpsUrl); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { window.prompt("คัดลอกลิงก์นี้", httpsUrl); }
  }

  return (
    <section className="panel profile-card calsync">
      <div className="security-row">
        <span className="security-ico" aria-hidden="true">📅</span>
        <div className="security-text">
          <h3>ซิงก์เข้าปฏิทินในเครื่อง (Google Calendar)</h3>
          <p className="muted">แสดงงานที่คุณเป็นผู้ควบคุมหรือทีมงาน (อนุมัติแล้ว/รออนุมัติ) ในปฏิทินของมือถือและคอมพิวเตอร์</p>
        </div>
        {!token && <button className="btn secondary" disabled={busy} onClick={() => void load(false)}>{busy ? "กำลังสร้าง..." : "สร้างลิงก์ปฏิทิน"}</button>}
      </div>
      {err && <p className="error" role="alert">{err}</p>}

      {token && (
        <div className="calsync-body">
          <label htmlFor="cs-url" className="muted" style={{ fontSize: 13 }}>ลิงก์ส่วนตัวของคุณ (อย่าส่งให้ผู้อื่น)</label>
          <div className="calsync-url">
            <input id="cs-url" readOnly value={httpsUrl} onFocus={e => e.currentTarget.select()} />
            <button type="button" className="btn" onClick={() => void copy()}>{copied ? "คัดลอกแล้ว ✓" : "คัดลอก"}</button>
          </div>
          <div className="chips">
            <a className="btn secondary" href={google} target="_blank" rel="noopener noreferrer">เพิ่มใน Google Calendar</a>
            <a className="btn secondary" href={webcal}>เปิดในปฏิทิน iPhone / Outlook</a>
          </div>
          <ul className="calsync-help">
            <li><b>คอมพิวเตอร์:</b> กดปุ่ม &ldquo;เพิ่มใน Google Calendar&rdquo; แล้วยืนยัน หรือเปิด Google Calendar &rarr; &ldquo;เพิ่มปฏิทินอื่นๆ&rdquo; &rarr; &ldquo;จาก URL&rdquo; แล้ววางลิงก์</li>
            <li><b>Android:</b> เพิ่มบนคอมพิวเตอร์ด้วยบัญชี Google เดียวกันครั้งเดียว ปฏิทินจะขึ้นในแอป Google Calendar ของมือถือเอง (ต้องเปิดการแสดงปฏิทินนั้นในแอป)</li>
            <li><b>iPhone:</b> กดปุ่ม &ldquo;เปิดในปฏิทิน iPhone&rdquo; แล้วกด &ldquo;สมัครรับข้อมูล&rdquo;</li>
            <li>Google อัปเดตปฏิทินที่สมัครไว้ประมาณทุก 12–24 ชั่วโมง งานที่เพิ่งเพิ่มหรือแก้อาจขึ้นช้ากว่าในเว็บนี้</li>
          </ul>
          {!confirmReset
            ? <button type="button" className="link-btn" onClick={() => setConfirmReset(true)}>สร้างลิงก์ใหม่ (ยกเลิกลิงก์เดิม)</button>
            : <div className="warn-box">ลิงก์เดิมจะใช้ไม่ได้ทันที ต้องเพิ่มลิงก์ใหม่ในปฏิทินอีกครั้ง
                <div className="chips" style={{ marginTop: 8 }}>
                  <button type="button" className="btn danger" disabled={busy} onClick={() => void load(true)}>ยืนยันสร้างใหม่</button>
                  <button type="button" className="btn secondary" onClick={() => setConfirmReset(false)}>ยกเลิก</button>
                </div></div>}
        </div>
      )}
    </section>
  );
}
