"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { ROLE_LABELS } from "@/lib/plan-meta";
import { PwaRegister } from "@/components/pwa/PwaRegister";
import type { EmployeeProfile } from "@/types/employee";

const svgProps = {
  width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true
};

export const NAV: { href: string; label: string; icon: ReactNode }[] = [
  {
    href: "/calendar", label: "ปฏิทินแผนงาน",
    icon: <svg {...svgProps}><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
  },
  {
    href: "/dashboard", label: "แดชบอร์ด",
    icon: <svg {...svgProps}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
  },
  {
    href: "/my-schedule", label: "ตารางงานของฉัน",
    icon: <svg {...svgProps}><rect x="3.5" y="4" width="17" height="16" rx="2.5" /><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5V20" /></svg>
  },
  {
    href: "/department", label: "รายชื่อแผนก",
    icon: <svg {...svgProps}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" /></svg>
  },
  {
    href: "/account", label: "บัญชีของฉัน",
    icon: <svg {...svgProps}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
  }
];

export function AppHeader({ profile }: { profile: EmployeeProfile }) {
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (profile.role !== "admin") return;
    void createClient().from("work_plans").select("id", { count: "exact", head: true })
      .or("approval_status.eq.pending,cancel_requested_at.not.is.null").neq("status", "cancelled").then(({ count }) => setPending(count ?? 0));
  }, [profile.role, pathname]);

  useEffect(() => {
    try { if (localStorage.getItem("sb-collapsed") === "1") setCollapsed(true); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty("--sb-w", collapsed ? "84px" : "264px");
  }, [collapsed]);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem("sb-collapsed", next ? "1" : "0"); } catch { /* ignore */ }
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <><PwaRegister />
    <aside className={`sidebar${collapsed ? " collapsed" : ""}`}>
      <button className="sb-toggle" onClick={toggle} aria-label={collapsed ? "ขยายเมนู" : "ย่อเมนู"}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          style={{ transform: collapsed ? "rotate(180deg)" : undefined }}>
          <path d="m15 6-6 6 6 6" />
        </svg>
      </button>

      <Link href="/calendar" className="sb-brand" title="ปฏิทินแผนงาน ผปบ.กฟจ.นครพนม">
        <span className="sb-brand-mark" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12.5L13 2z" fill="currentColor" /></svg>
        </span>
        <span className="sb-label"><b>ปฏิทินแผนงาน</b><small>ผปบ.กฟจ.นครพนม</small></span>
      </Link>

      <nav className="sb-nav" aria-label="เมนูหลัก">
        <div className="sb-group">
          <div className="sb-group-title">เมนูหลัก</div>
          {NAV.map(item => (
            <Link key={item.href} href={item.href} className="sb-item" title={item.label}
              aria-current={pathname === item.href ? "page" : undefined}>
              {item.icon}<span className="sb-label">{item.label}</span>
              {item.href === "/calendar" && pending > 0 && <span className="sb-badge" aria-label={`รออนุมัติ ${pending} รายการ`}>{pending}</span>}
            </Link>
          ))}
        </div>
        {profile.role === "admin" && (
          <div className="sb-group">
            <div className="sb-group-title">ผู้ดูแลระบบ</div>
            <Link href="/admin" className="sb-item" title="จัดการระบบ"
              aria-current={pathname === "/admin" ? "page" : undefined}>
              <svg {...svgProps}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
              <span className="sb-label">จัดการระบบ</span>
            </Link>
            <Link href="/notices" className="sb-item" title="ประกาศดับไฟ"
              aria-current={pathname === "/notices" ? "page" : undefined}>
              <svg {...svgProps}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M13 11l-3 4h4l-3 4" /></svg>
              <span className="sb-label">ประกาศดับไฟ</span>
            </Link>
          </div>
        )}
      </nav>

      <div className="sb-user">
        <div className="sb-user-row">
          <span className="sb-avatar" aria-hidden="true">{profile.full_name.charAt(0)}</span>
          <span className="sb-user-info sb-label">
            <b>{profile.full_name}</b>
            <small>{profile.employee_code} · {ROLE_LABELS[profile.role]}</small>
          </span>
        </div>
        <button className="sb-logout" onClick={signOut} title="ออกจากระบบ" aria-label="ออกจากระบบ">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
          </svg>
          <span className="sb-label">ออกจากระบบ</span>
        </button>
      </div>
    </aside></>
  );
}
