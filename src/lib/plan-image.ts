import { approvalOf, equipmentLabel, fmtDateTime, RESULT_OUTCOMES, sortedMembers, typeLabel } from "@/lib/plan-meta";
import type { WorkPlan } from "@/types/plan";

const W = 820;           // กว้าง (px) — ไม่ต้องละเอียดมาก พออ่านรู้เรื่อง
const PAD = 28;
const SCALE = 1.5;

type Ctx = CanvasRenderingContext2D;

function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of String(text).split(/\r?\n/)) {
    if (!para) { out.push(""); continue; }
    const seg: string[] = typeof Intl !== "undefined" && "Segmenter" in Intl
      ? Array.from(new (Intl as unknown as { Segmenter: new (l: string, o: object) => { segment: (s: string) => Iterable<{ segment: string }> } })
          .Segmenter("th", { granularity: "word" }).segment(para), s => s.segment)
      : para.split(/(?<=\s)/);
    let line = "";
    for (const w of seg) {
      if (ctx.measureText(line + w).width <= maxW) { line += w; continue; }
      if (line) { out.push(line.trimEnd()); line = ""; }
      if (ctx.measureText(w).width <= maxW) { line = w.trimStart(); continue; }
      for (const ch of Array.from(w)) {            // คำยาวมาก: ตัดทีละตัวอักษร
        if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ""; }
        line += ch;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

function render(ctx: Ctx, plan: WorkPlan, family: string, draw: boolean): number {
  let y = PAD;
  const font = (px: number, bold = false) => { ctx.font = `${bold ? "700 " : "400 "}${px}px ${family}`; };
  const text = (t: string, x: number, size: number, color: string, bold = false, maxW = W - PAD * 2, lh = 1.45) => {
    font(size, bold); ctx.fillStyle = color; ctx.textBaseline = "top";
    for (const ln of wrap(ctx, t, maxW)) { if (draw) ctx.fillText(ln, x, y); y += size * lh; }
  };
  const section = (title: string) => { y += 8; text(title, PAD, 14, "#7C7491", true); y += 2; };
  const kv = (label: string, value: string) => {
    text(label, PAD, 13, "#7C7491");
    text(value || "-", PAD, 16, "#1b1530", true); y += 4;
  };

  if (draw) { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, 6000); ctx.fillStyle = "#4b2a86"; ctx.fillRect(0, 0, W, 8); }
  y = PAD + 6;

  const ap = approvalOf(plan);
  const badges = [ap.label, plan.status === "cancelled" ? "ยกเลิกแล้ว" : plan.status === "completed" ? "เสร็จสิ้นแล้ว" : ""].filter(Boolean).join("  ·  ");
  text(badges, PAD, 14, "#4b2a86", true);
  text(plan.title, PAD, 24, "#1b1530", true, W - PAD * 2, 1.35);
  y += 6;

  kv("ผู้ควบคุมงาน", plan.controller?.full_name ?? "-");
  kv("สถานที่", plan.location);
  kv("ประเภทงาน", typeLabel(plan.work_type));
  kv("เริ่ม", fmtDateTime(plan.start_at));
  kv("สิ้นสุด", fmtDateTime(plan.end_at));

  const members = sortedMembers(plan).map(m => m.employee!.full_name);
  section(`ทีมงาน${members.length ? ` (${members.length} คน)` : ""}`);
  text(members.length ? members.join("  ·  ") : "-", PAD, 15, "#1b1530");

  const vehicles = (plan.work_plan_vehicles ?? []).map(v => v.vehicle).filter(Boolean) as { code: string; plate: string }[];
  section("รถที่ใช้งาน");
  text(vehicles.length ? vehicles.map(v => `${v.code}${v.plate ? ` (${v.plate})` : ""}`).join("  ·  ") : "-", PAD, 15, "#1b1530");

  section("รายละเอียด");
  text(plan.description || "-", PAD, 15, "#1b1530");

  if (plan.outage) {
    const o = plan.outage;
    section("⚡ แผนดับไฟ" + (o.notified ? " (แจ้งผู้ใช้ไฟแล้ว)" : " (ยังไม่ได้แจ้งผู้ใช้ไฟ)"));
    text(`พื้นที่: ${o.area}   ฟีดเดอร์: ${o.feeder || "-"}`, PAD, 15, "#1b1530");
    text(`ดับไฟ ${fmtDateTime(o.outage_start)}  →  ไฟกลับ ${fmtDateTime(o.outage_end)}`, PAD, 15, "#1b1530");
    if (equipmentLabel(o.equipment)) text(`ประเภทอุปกรณ์: ${equipmentLabel(o.equipment)}`, PAD, 15, "#1b1530");
    if (o.note) text(`หมายเหตุ: ${o.note}`, PAD, 15, "#1b1530");
  }

  const r = plan.work_result;
  if (r) {
    const m = RESULT_OUTCOMES.find(x => x.value === r.outcome);
    section("📝 ผลการปฏิบัติงาน");
    text(`${m?.icon ?? ""} ${m?.label ?? ""}`, PAD, 16, "#1b1530", true);
    if (r.summary) text(r.summary, PAD, 15, "#1b1530");
    if (r.issues) text(`ปัญหา/อุปสรรค: ${r.issues}`, PAD, 15, "#1b1530");
  }

  y += 14;
  text(`ปฏิทินแผนงาน ผปบ.กฟจ.นครพนม · บันทึกเมื่อ ${fmtDateTime(new Date().toISOString())}`, PAD, 12, "#9a93ad");
  return Math.ceil(y + PAD - 8);
}

/** วาดหน้าแผนงานเป็นรูป PNG แล้วให้ดาวน์โหลด (ไม่ใช้ไลบรารีเพิ่ม) */
export async function savePlanImage(plan: WorkPlan) {
  try { await document.fonts?.ready; } catch { /* ignore */ }
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  const probe = document.createElement("canvas").getContext("2d")!;
  const h = render(probe, plan, family, false);
  const c = document.createElement("canvas");
  c.width = Math.round(W * SCALE); c.height = Math.round(h * SCALE);
  const ctx = c.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  render(ctx, plan, family, true);
  const blob: Blob | null = await new Promise(res => c.toBlob(res, "image/png"));
  if (!blob) throw new Error("สร้างรูปไม่สำเร็จ");
  const d = new Date(plan.start_at);
  const stamp = `${d.getFullYear() + 543}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const name = `แผนงาน-${stamp}-${plan.title.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40)}.png`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
