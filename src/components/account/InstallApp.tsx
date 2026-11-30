"use client";

import { useEffect, useState } from "react";

// ติดตั้งเป็นแอปบนโทรศัพท์ (สแกน QR แล้วเพิ่มลงหน้าจอโฮม) — พับเก็บไว้ และซ่อนเมื่อเปิดจากแอปที่ติดตั้งแล้ว
export function InstallApp() {
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  }, []);
  if (installed) return null;
  return (
    <details className="panel profile-card installapp fold">
      <summary className="security-row">
        <span className="security-ico" aria-hidden="true">📱</span>
        <div className="security-text">
          <h3>ติดตั้งเป็นแอปบนโทรศัพท์</h3>
          <p className="muted">สแกน QR เพื่อเพิ่มลงหน้าจอโทรศัพท์</p>
        </div>
        <span className="fold-chev" aria-hidden="true">▾</span>
      </summary>
      <div className="install-body">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="install-qr" src="/qr-app.png" alt="QR code เปิดระบบบนโทรศัพท์" width={160} height={160} />
        <ul className="calsync-help">
          <li><b>Android (Chrome):</b> สแกน QR → เข้าสู่ระบบ → เมนู ⋮ → “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก”</li>
          <li><b>iPhone (Safari เท่านั้น):</b> สแกน QR → เข้าสู่ระบบ → ปุ่มแชร์ → “เพิ่มไปยังหน้าจอโฮม”</li>
          <li>ติดตั้งแล้วให้เปิดจากไอคอน แล้วกด “เปิดการแจ้งเตือน” ในหน้านี้</li>
        </ul>
      </div>
    </details>
  );
}
