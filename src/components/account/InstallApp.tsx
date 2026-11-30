"use client";

// ติดตั้งเป็นแอปบนโทรศัพท์ (สแกน QR แล้วเพิ่มลงหน้าจอโฮม)
export function InstallApp() {
  return (
    <section className="panel profile-card installapp">
      <div className="security-row">
        <span className="security-ico" aria-hidden="true">📱</span>
        <div className="security-text">
          <h3>ติดตั้งเป็นแอปบนโทรศัพท์</h3>
          <p className="muted">เปิดจากไอคอนบนหน้าจอโทรศัพท์ได้เหมือนแอปทั่วไป และรับการแจ้งเตือนได้</p>
        </div>
      </div>
      <div className="install-body">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="install-qr" src="/qr-app.png" alt="QR code เปิดระบบบนโทรศัพท์" width={160} height={160} />
        <ul className="calsync-help">
          <li><b>Android (Chrome):</b> สแกน QR → เข้าสู่ระบบ → เมนู ⋮ → “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก”</li>
          <li><b>iPhone (Safari เท่านั้น):</b> สแกน QR → เข้าสู่ระบบ → ปุ่มแชร์ → “เพิ่มไปยังหน้าจอโฮม”</li>
          <li>ติดตั้งแล้วให้เปิดจากไอคอน แล้วกด “เปิดการแจ้งเตือน” ในหน้านี้</li>
        </ul>
      </div>
    </section>
  );
}
