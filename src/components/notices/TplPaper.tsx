"use client";

import { useEffect, useRef, useState } from "react";
import { renderDocxPaper } from "@/lib/docx-paper";

/** แสดงหนังสือที่สร้างจากแบบฟอร์ม Word (ไฟล์เดียวกับที่ดาวน์โหลด) เป็นหน้ากระดาษ — แก้แบบฟอร์มแล้วตัวอย่างเปลี่ยนตาม */
export function TplPaper({ make, dep, delay = 250 }: { make: () => Promise<Blob>; dep: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const mk = useRef(make); mk.current = make;
  const [err, setErr] = useState("");
  useEffect(() => {
    let off = false;
    const t = setTimeout(async () => {
      try {
        const blob = await mk.current();
        if (off || !ref.current) return;
        await renderDocxPaper(blob, ref.current);
        if (!off) setErr("");
      } catch (e) { if (!off) setErr(e instanceof Error ? e.message : "แสดงตัวอย่างไม่สำเร็จ"); }
    }, delay);
    return () => { off = true; clearTimeout(t); };
  }, [dep, delay]);
  return <>{err && <p className="muted" role="alert">แสดงตัวอย่างไม่สำเร็จ: {err}</p>}<div ref={ref} className="tpl-paper" /></>;
}
