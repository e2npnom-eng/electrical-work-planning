import { toBlob } from "html-to-image";

/** จับภาพหน้าต่างแผนงานทั้งอันตามที่เห็นบนจอ (รวมส่วนที่ต้องเลื่อนดู) แล้วดาวน์โหลดเป็น PNG */
async function makePlanImage(el: HTMLElement, title: string, startAt: string) {
  try { await document.fonts?.ready; } catch { /* ignore */ }
  const w = el.clientWidth;
  const bar = el.querySelector<HTMLElement>(".modal-actions");
  const h = Math.max(200, el.scrollHeight - (bar ? bar.offsetHeight + 8 : 0));
  const blob = await toBlob(el, {
    width: w, height: h, pixelRatio: 1.5, backgroundColor: "#ffffff", cacheBust: true,
    style: { maxHeight: "none", height: `${h}px`, overflow: "visible", margin: "0", transform: "none", borderRadius: "0" },
    // ไม่เอาปุ่มปิด / แถบปุ่มด้านล่าง / ฟอร์มที่เปิดค้างไว้ลงในรูป
    filter: n => !(n instanceof HTMLElement && (n.classList.contains("modal-actions") || n.classList.contains("icon-btn") || n.dataset.noImage !== undefined))
  });
  if (!blob) throw new Error("สร้างรูปไม่สำเร็จ");
  const d = new Date(startAt);
  const stamp = `${d.getFullYear() + 543}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const name = `แผนงาน-${stamp}-${title.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40)}.png`;
  return { blob, name };
}

export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/**
 * คอมพิวเตอร์: ดาวน์โหลดไฟล์ PNG
 * โทรศัพท์: เปิดแผ่นแชร์ (มีปุ่ม "บันทึกรูปภาพ" ลงแกลเลอรี) ถ้าเครื่องไม่รองรับ ให้แสดงรูปให้กดค้างเพื่อบันทึก
 * คืนค่า url ของรูปเมื่อต้องแสดงตัวอย่าง (ไม่ใช่ null)
 */
export async function savePlanImage(el: HTMLElement, title: string, startAt: string): Promise<{ previewUrl: string; name: string; blob: Blob } | null> {
  const { blob, name } = await makePlanImage(el, title, startAt);
  const mobile = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  if (!mobile) { downloadBlob(blob, name); return null; }
  const file = new File([blob], name, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title }); return null; }
    catch (e) { if (e instanceof DOMException && e.name === "AbortError") return null; /* อย่างอื่น: แสดงตัวอย่างแทน */ }
  }
  return { previewUrl: URL.createObjectURL(blob), name, blob };
}
