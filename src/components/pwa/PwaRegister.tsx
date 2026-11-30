"use client";

import { useEffect } from "react";

/** ลงทะเบียน service worker + ใส่ข้อมูลแอป (manifest / ไอคอน) เพื่อให้ติดตั้งลงหน้าจอโทรศัพท์ได้ */
export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => { /* ไม่รองรับ/ถูกบล็อก: ใช้เว็บได้ตามปกติ */ });
    }
  }, []);
  return (
    <>
      <link rel="manifest" href="/manifest.webmanifest" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <meta name="theme-color" content="#2a1450" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="แผนงาน ผปบ." />
    </>
  );
}
