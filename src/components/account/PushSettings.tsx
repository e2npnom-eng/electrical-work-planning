"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { VAPID_PUBLIC_KEY } from "@/lib/push-config";

function keyToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "need-install" | "denied" | "off" | "on";

// เปิด/ปิดการแจ้งเตือนเด้งบนอุปกรณ์เครื่องนี้
export function PushSettings() {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const supabase = createClient();

  useEffect(() => {
    (async () => {
      const ua = navigator.userAgent;
      const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(ios && !standalone ? "need-install" : "unsupported"); return;
      }
      if (Notification.permission === "denied") { setState("denied"); return; }
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setState(sub && Notification.permission === "granted" ? "on" : "off");
      } catch { setState("unsupported"); }
    })();
  }, []);

  async function enable() {
    setBusy(true); setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); setMsg("ยังไม่ได้อนุญาตการแจ้งเตือน"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) });
      const j = sub.toJSON();
      const { error } = await supabase.rpc("push_subscribe", { p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh ?? "", p_auth: j.keys?.auth ?? "" });
      if (error) { setMsg(error.message + " (ตรวจสอบว่ารัน SQL 021 แล้ว)"); return; }
      setState("on"); setMsg("เปิดการแจ้งเตือนแล้ว — กด “ส่งทดสอบ” เพื่อลองดู");
    } catch (e) { setMsg(e instanceof Error ? e.message : "เปิดการแจ้งเตือนไม่สำเร็จ"); }
    finally { setBusy(false); }
  }

  async function disable() {
    setBusy(true); setMsg("");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await supabase.rpc("push_unsubscribe", { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
      setState("off"); setMsg("ปิดการแจ้งเตือนบนเครื่องนี้แล้ว");
    } catch (e) { setMsg(e instanceof Error ? e.message : "ปิดไม่สำเร็จ"); }
    finally { setBusy(false); }
  }

  async function test() {
    setBusy(true); setMsg("");
    const { error } = await supabase.rpc("push_send_test");
    setBusy(false);
    setMsg(error ? error.message : "ส่งแล้ว — รอสักครู่ ถ้าไม่เด้ง ตรวจสอบว่าตั้งค่าตามคู่มือครบ");
  }

  return (
    <section className="panel profile-card pushset">
      <div className="security-row">
        <span className="security-ico" aria-hidden="true">🔔</span>
        <div className="security-text">
          <h3>การแจ้งเตือนบนโทรศัพท์</h3>
          <p className="muted">แจ้งเมื่อมีแผนรออนุมัติ (แอดมิน) · แผนของคุณอนุมัติ/ถูกส่งกลับ · มีงานใหม่ของคุณ · เตือนงานเช้าวันนั้น เวลา 07:00</p>
        </div>
        {state === "off" && <button className="btn" disabled={busy} onClick={() => void enable()}>{busy ? "กำลังเปิด..." : "เปิดการแจ้งเตือน"}</button>}
        {state === "on" && <button className="btn secondary" disabled={busy} onClick={() => void disable()}>ปิดการแจ้งเตือน</button>}
      </div>
      {state === "loading" && <p className="muted" style={{ margin: "8px 0 0" }}>กำลังตรวจสอบ...</p>}
      {state === "unsupported" && <p className="warn-box">เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน ลองเปิดด้วย Chrome (Android) หรือติดตั้งแอปลงหน้าจอโทรศัพท์</p>}
      {state === "need-install" && <p className="warn-box">iPhone/iPad: ต้องติดตั้งแอปลงหน้าจอโฮมก่อน (Safari → ปุ่มแชร์ → “เพิ่มไปยังหน้าจอโฮม”) แล้วเปิดจากไอคอนแอป จึงจะเปิดการแจ้งเตือนได้</p>}
      {state === "denied" && <p className="warn-box">การแจ้งเตือนถูกบล็อกไว้ในเครื่องนี้ — เปิดสิทธิ์แจ้งเตือนของเว็บไซต์นี้ในการตั้งค่าเบราว์เซอร์/ระบบ แล้วโหลดหน้านี้ใหม่</p>}
      {state === "on" && <div className="chips" style={{ marginTop: 10 }}><button className="btn secondary" disabled={busy} onClick={() => void test()}>ส่งทดสอบ</button></div>}
      {msg && <p className="muted" role="status" style={{ margin: "8px 0 0" }}>{msg}</p>}
    </section>
  );
}
