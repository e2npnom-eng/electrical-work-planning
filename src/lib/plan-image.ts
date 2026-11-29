import { toBlob } from "html-to-image";

/** จับภาพหน้าต่างแผนงานทั้งอันตามที่เห็นบนจอ (รวมส่วนที่ต้องเลื่อนดู) แล้วดาวน์โหลดเป็น PNG */
export async function savePlanImage(el: HTMLElement, title: string, startAt: string) {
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
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
