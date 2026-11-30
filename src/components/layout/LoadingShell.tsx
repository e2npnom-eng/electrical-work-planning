"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "@/components/layout/AppHeader";

type Variant = "calendar" | "dashboard" | "table" | "profile";

/** หน้าโครงร่างระหว่างรอโหลดข้อมูล: เมนูอยู่ที่เดิม + แถบสีม่วงบนจอ + ข้อความ "กำลังโหลดข้อมูล..." */
export function LoadingShell({ variant, title }: { variant: Variant; title: string }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem("sb-collapsed") === "1") setCollapsed(true); } catch { /* ignore */ }
  }, []);
  return (
    <>
      <div className="nav-progress" role="progressbar" aria-label="กำลังโหลด" />
      <aside className={`sidebar${collapsed ? " collapsed" : ""}`} aria-hidden="true">
        <div className="sb-brand">
          <span className="sb-brand-mark">
            <svg width="26" height="26" viewBox="0 0 24 24"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12.5L13 2z" fill="currentColor" /></svg>
          </span>
          <span className="sb-label"><b>ปฏิทินแผนงาน</b><small>ผปบ.กฟจ.นครพนม</small></span>
        </div>
        <nav className="sb-nav">
          <div className="sb-group">
            <div className="sb-group-title">เมนูหลัก</div>
            {NAV.map(item => (
              <span key={item.href} className="sb-item" aria-current={pathname === item.href ? "page" : undefined}>
                {item.icon}<span className="sb-label">{item.label}</span>
              </span>
            ))}
          </div>
        </nav>
        <div className="sb-user"><div className="sk sk-user" /></div>
      </aside>

      <main className="page loading-page" aria-busy="true" aria-live="polite">
        <div className="loading-head">
          <h1>{title}</h1>
          <span className="loading-msg"><i className="loading-spin" aria-hidden="true" />กำลังโหลดข้อมูล...</span>
        </div>
        {(variant === "calendar" || variant === "dashboard") && (
          <div className="sk-cards">
            {[0, 1, 2, variant === "dashboard" ? 3 : -1].filter(i => i >= 0).map(i => <div key={i} className="sk sk-card" />)}
          </div>
        )}
        {variant === "calendar" && (
          <div className="sk-split"><div className="sk sk-big" /><div className="sk sk-side" /></div>
        )}
        {variant === "dashboard" && <div className="sk-split"><div className="sk sk-mid" /><div className="sk sk-mid" /></div>}
        {variant === "table" && (
          <div className="sk-panel">{Array.from({ length: 9 }).map((_, i) => <div key={i} className="sk sk-row" />)}</div>
        )}
        {variant === "profile" && (
          <>
            <div className="sk sk-profile" />
            <div className="sk sk-line" /><div className="sk sk-line" /><div className="sk sk-line" />
          </>
        )}
      </main>
    </>
  );
}
