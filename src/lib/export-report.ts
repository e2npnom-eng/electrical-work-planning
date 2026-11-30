import type { Workbook, Worksheet, Alignment, Border } from "exceljs";
import { APPROVALS, WORK_TYPES, RESULT_OUTCOMES, compareStaff, equipmentLabel, needsResult, sortedMembers, typeLabel } from "@/lib/plan-meta";
import type { WorkPlan } from "@/types/plan";

const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_MONTH_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const pad = (n: number) => String(n).padStart(2, "0");
export const thDate = (v: string | Date) => { const d = new Date(v); return `${d.getDate()} ${TH_MONTH[d.getMonth()]} ${d.getFullYear() + 543}`; };
export const thTime = (v: string | Date) => { const d = new Date(v); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export type ReportInput = {
  plans: WorkPlan[];            // แผนงานในช่วงและขอบเขตที่เลือก (รวมที่ยกเลิก)
  from: Date; to: Date;         // to = วันถัดจากวันสุดท้าย
  period: "month" | "lastMonth" | "quarter" | "year";
  scopeAll: boolean;            // true = ทั้งหน่วยงาน
  scopeName: string;
  issuer: string;
  perPerson: boolean;           // ใส่ชีตรายบุคคล
};

const PURPLE = "FF4B2A86", LILAC = "FFF1ECFA", GRID = "FFCFCFD8";
const FONT = { name: "Tahoma", size: 11 };
const thin: Partial<Border> = { style: "thin", color: { argb: GRID } };
const box = { top: thin, left: thin, bottom: thin, right: thin };

export function periodTitle(r: Pick<ReportInput, "from" | "to" | "period">) {
  const last = new Date(r.to.getTime() - 86400000);
  const y = (d: Date) => d.getFullYear() + 543;
  const span = `${r.from.getDate()} ${TH_MONTH[r.from.getMonth()]} ${r.from.getFullYear() !== last.getFullYear() ? y(r.from) + " " : ""}– ${last.getDate()} ${TH_MONTH[last.getMonth()]} ${y(last)}`;
  if (r.period === "year") return `ประจำปี พ.ศ. ${y(r.from)} (${span})`;
  if (r.period === "quarter") return `ประจำช่วง 3 เดือน ${TH_MONTH[r.from.getMonth()]} – ${TH_MONTH[last.getMonth()]} พ.ศ. ${y(last)} (${span})`;
  return `ประจำเดือน ${TH_MONTH_FULL[r.from.getMonth()]} พ.ศ. ${y(r.from)} (${span})`;
}
export function fileName(r: Pick<ReportInput, "from" | "to" | "period">) {
  const last = new Date(r.to.getTime() - 86400000);
  const y = (d: Date) => d.getFullYear() + 543;
  if (r.period === "year") return `รายงานแผนงาน_ปี${y(r.from)}.xlsx`;
  if (r.period === "quarter") return `รายงานแผนงาน_${TH_MONTH[r.from.getMonth()]}-${TH_MONTH[last.getMonth()]}${y(last)}.xlsx`;
  return `รายงานแผนงาน_${TH_MONTH[r.from.getMonth()]}${y(r.from)}.xlsx`;
}

function setup(ws: Worksheet, ncols: number, r: ReportInput, sheetTitle: string) {
  ws.pageSetup = { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } };
  const lines: [string, number, boolean][] = [
    ["การไฟฟ้าส่วนภูมิภาคจังหวัดนครพนม", 14, true],
    [sheetTitle, 12, true],
    [periodTitle(r), 11, false]
  ];
  lines.forEach(([text, size, bold], i) => {
    ws.mergeCells(i + 1, 1, i + 1, ncols);
    const c = ws.getCell(i + 1, 1);
    c.value = text; c.font = { ...FONT, size, bold }; c.alignment = { horizontal: "center", vertical: "middle" };
  });
}

function tableHeader(ws: Worksheet, row: number, heads: string[]) {
  const r = ws.getRow(row);
  heads.forEach((h, i) => {
    if (h === "") { const e = r.getCell(i + 1); e.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PURPLE } }; e.border = box; return; }
    const c = r.getCell(i + 1);
    c.value = h; c.font = { ...FONT, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PURPLE } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = box;
  });
  r.height = 24;
}
function body(ws: Worksheet, row: number, vals: (string | number)[], align?: (Partial<Alignment> | undefined)[]) {
  const r = ws.getRow(row);
  vals.forEach((v, i) => {
    const c = r.getCell(i + 1);
    c.value = v; c.font = FONT; c.border = box;
    c.alignment = { vertical: "top", wrapText: true, ...(align?.[i] ?? {}) };
  });
}
const widths = (ws: Worksheet, w: number[]) => w.forEach((x, i) => { ws.getColumn(i + 1).width = x; });
const hours = (a: string, b: string) => Math.round(((new Date(b).getTime() - new Date(a).getTime()) / 3600000) * 10) / 10;

export async function buildReport(r: ReportInput): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default ?? (await import("exceljs"));
  const wb: Workbook = new ExcelJS.Workbook();
  wb.creator = r.issuer; wb.created = new Date();

  const plans = [...r.plans].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const active = plans.filter(p => p.status !== "cancelled");
  const stateOf = (p: WorkPlan) => p.status === "cancelled" ? "ยกเลิก" : APPROVALS[p.approval_status].label;
  const outcomeOf = (p: WorkPlan) => p.work_result ? (RESULT_OUTCOMES.find(o => o.value === p.work_result!.outcome)?.label ?? "-") : needsResult(p) ? "รอบันทึกผล" : "-";

  // ---------- ชีตสรุป (สร้างก่อนเพื่อให้เป็นแท็บแรก) ----------
  const sum = wb.addWorksheet("สรุปภาพรวม");
  const list = wb.addWorksheet("รายการแผนงาน");

  // ---------- รายการแผนงาน ----------
  const LH = ["ลำดับ", "วันที่เริ่ม", "เวลา", "วันที่สิ้นสุด", "เวลา", "ชื่องาน", "ประเภทงาน", "สถานที่", "ผู้ควบคุมงาน", "ทีมงาน", "รถที่ใช้", "สถานะ", "ผู้อนุมัติ", "ผลการปฏิบัติงาน", "รายละเอียดผล", "ปัญหา/อุปสรรค", "ดับไฟ"];
  setup(list, LH.length, r, "รายการแผนงาน");
  tableHeader(list, 5, LH);
  plans.forEach((p, i) => body(list, 6 + i, [
    i + 1, thDate(p.start_at), thTime(p.start_at), thDate(p.end_at), thTime(p.end_at), p.title, typeLabel(p.work_type), p.location ?? "",
    p.controller?.full_name ?? "-", sortedMembers(p).map(m => m.employee!.full_name).join(", ") || "-",
    (p.work_plan_vehicles ?? []).map(v => v.vehicle?.code).filter(Boolean).join(", ") || "-",
    stateOf(p), p.approver?.full_name ?? "-", outcomeOf(p), p.work_result?.summary ?? "", p.work_result?.issues ?? "", p.outage ? "มี" : "-"
  ], [{ horizontal: "center" }, undefined, { horizontal: "center" }, undefined, { horizontal: "center" }]));
  widths(list, [7, 14, 8, 14, 8, 38, 18, 28, 22, 34, 18, 14, 22, 16, 30, 26, 8]);
  list.views = [{ state: "frozen", ySplit: 5 }];
  const last = Math.max(6, 5 + plans.length);
  list.autoFilter = { from: { row: 5, column: 1 }, to: { row: last, column: LH.length } };
  list.pageSetup.printTitlesRow = "5:5";
  const rng = (col: string) => `'รายการแผนงาน'!$${col}$6:$${col}$${last}`;
  const STATE = rng("L"), OUT = rng("N"), OUTAGE = rng("Q"), TYPE = rng("G");

  // ---------- สรุปภาพรวม ----------
  setup(sum, 6, r, "รายงานสรุปแผนงานปฏิบัติการ ผปบ.กฟจ.นครพนม");
  sum.mergeCells(4, 1, 4, 6);
  const sc = sum.getCell(4, 1);
  sc.value = `ขอบเขตข้อมูล: ${r.scopeAll ? "แผนงานทั้งหมดของหน่วยงาน" : "เฉพาะ " + r.scopeName} · ออกรายงานเมื่อ ${thDate(new Date())} เวลา ${thTime(new Date())} น. โดย ${r.issuer}`;
  sc.font = { ...FONT, size: 10, color: { argb: "FF666666" } }; sc.alignment = { horizontal: "center" };
  widths(sum, [18, 18, 18, 18, 14, 14]);

  const hr = 6;
  sum.mergeCells(hr, 1, hr, 4);
  tableHeader(sum, hr, ["รายการ", "", "", "", "จำนวน", "ร้อยละ"]);
  const total = active.length;
  const cnt = (f: (p: WorkPlan) => boolean) => active.filter(f).length;
  const rows: { label: string; f: string; v: number; pct: boolean; indent?: boolean; bold?: boolean }[] = [
    { label: "แผนงานทั้งหมด (ไม่รวมแผนที่ยกเลิก)", f: `COUNTA(${STATE})-COUNTIF(${STATE},"ยกเลิก")`, v: total, pct: true },
    ...(["approved", "pending", "returned", "draft"] as const).map(k => ({ label: APPROVALS[k].label, f: `COUNTIF(${STATE},"${APPROVALS[k].label}")`, v: cnt(p => p.approval_status === k), pct: true, indent: true })),
    { label: "แผนงานที่ยกเลิก", f: `COUNTIF(${STATE},"ยกเลิก")`, v: plans.length - total, pct: false },
    { label: "ปฏิบัติงานเสร็จสมบูรณ์", f: `COUNTIF(${OUT},"เสร็จสมบูรณ์")`, v: cnt(p => p.work_result?.outcome === "completed"), pct: true },
    { label: "เสร็จบางส่วน", f: `COUNTIF(${OUT},"เสร็จบางส่วน")`, v: cnt(p => p.work_result?.outcome === "partial"), pct: true },
    { label: "ไม่ได้ดำเนินการ", f: `COUNTIF(${OUT},"ไม่ได้ดำเนินการ")`, v: cnt(p => p.work_result?.outcome === "not_done"), pct: true },
    { label: "รอบันทึกผล", f: `COUNTIF(${OUT},"รอบันทึกผล")`, v: cnt(needsResult), pct: true },
    { label: "งานที่มีการดับไฟ", f: `COUNTIFS(${OUTAGE},"มี",${STATE},"<>ยกเลิก")`, v: cnt(p => !!p.outage), pct: true, bold: true }
  ];
  rows.forEach((x, i) => {
    const row = hr + 1 + i;
    sum.mergeCells(row, 1, row, 4);
    const a = sum.getCell(row, 1), b = sum.getCell(row, 5), c = sum.getCell(row, 6);
    a.value = x.label; a.alignment = { indent: x.indent ? 2 : 0, vertical: "middle" };
    b.value = { formula: x.f, result: x.v }; b.numFmt = "#,##0"; b.alignment = { horizontal: "right" };
    if (x.pct) { c.value = { formula: `IFERROR(E${row}/$E$${hr + 1},0)`, result: total ? x.v / total : 0 }; c.numFmt = "0.0%"; } else c.value = "–";
    c.alignment = { horizontal: "right" };
    for (const cell of [a, b, c]) { cell.font = { ...FONT, bold: !!x.bold || i === 0 }; cell.border = box; if (x.bold) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: LILAC } }; }
    for (let k = 2; k <= 4; k++) sum.getCell(row, k).border = box;
  });

  // ช่องลงนาม
  const sg = hr + rows.length + 5;
  // จำนวนจุดต่างกันเพื่อให้ปลายเส้นประของทุกบรรทัดตรงกัน (ตัวอักษรนำหน้ากว้างไม่เท่ากัน)
  const dl = (n: number) => ".".repeat(n);
  const block = (c1: number, c2: number, role: string) => {
    [`ลงชื่อ ${dl(48)}`, `( ${dl(51)} )`, `ตำแหน่ง ${dl(44)}`, role, "วันที่ ........../........../.........."].forEach((t, i) => {
      sum.mergeCells(sg + i, c1, sg + i, c2);
      const c = sum.getCell(sg + i, c1);
      c.value = t; c.font = FONT; c.alignment = { horizontal: "center", vertical: "middle" };
      sum.getRow(sg + i).height = 22;
    });
  };
  block(1, 3, "ผู้จัดทำรายงาน");
  block(4, 6, "ผู้อนุมัติ / ผู้บังคับบัญชา");

  // ---------- แผนดับไฟ ----------
  const outs = active.filter(p => p.outage);
  const wo = wb.addWorksheet("แผนดับไฟ");
  const OH = ["ลำดับ", "วันที่ดับไฟ", "เริ่มดับไฟ", "จ่ายไฟกลับ", "ระยะเวลา (ชม.)", "พื้นที่", "ฟีดเดอร์", "ประเภทอุปกรณ์", "ทำประกาศดับไฟ", "งานที่เกี่ยวข้อง", "หมายเหตุ"];
  setup(wo, OH.length, r, "แผนดับไฟ");
  tableHeader(wo, 5, OH);
  [...outs].sort((a, b) => a.outage!.outage_start.localeCompare(b.outage!.outage_start)).forEach((p, i) => {
    const o = p.outage!;
    body(wo, 6 + i, [i + 1, thDate(o.outage_start), thTime(o.outage_start), thTime(o.outage_end), hours(o.outage_start, o.outage_end), o.area, o.feeder ?? "-", equipmentLabel(o.equipment) || "-", o.notified ? "ประกาศแล้ว" : "ยังไม่ประกาศ", p.title, o.note ?? ""],
      [{ horizontal: "center" }, undefined, { horizontal: "center" }, { horizontal: "center" }, { horizontal: "center" }]);
  });
  if (!outs.length) body(wo, 6, ["", "ไม่มีแผนดับไฟในช่วงนี้"]);
  widths(wo, [7, 14, 9, 9, 14, 32, 14, 20, 14, 40, 26]);
  wo.views = [{ state: "frozen", ySplit: 5 }];

  // ---------- ผลการปฏิบัติงาน ----------
  const res = active.filter(p => p.work_result);
  const wr = wb.addWorksheet("ผลการปฏิบัติงาน");
  const RH = ["ลำดับ", "ชื่องาน", "ผู้ควบคุมงาน", "เริ่ม–เสร็จตามแผน", "เริ่ม–เสร็จจริง", "ผล", "ผลการปฏิบัติงาน", "ปัญหา/อุปสรรค", "ผู้บันทึก", "บันทึกเมื่อ"];
  setup(wr, RH.length, r, "ผลการปฏิบัติงาน");
  tableHeader(wr, 5, RH);
  res.forEach((p, i) => {
    const w = p.work_result!;
    body(wr, 6 + i, [i + 1, p.title, p.controller?.full_name ?? "-",
      `${thDate(p.start_at)} ${thTime(p.start_at)} – ${thTime(p.end_at)}`,
      w.actual_start && w.actual_end ? `${thDate(w.actual_start)} ${thTime(w.actual_start)} – ${thTime(w.actual_end)}` : "-",
      RESULT_OUTCOMES.find(o => o.value === w.outcome)?.label ?? "-", w.summary ?? "", w.issues ?? "", w.recorder?.full_name ?? "-", `${thDate(w.recorded_at)} ${thTime(w.recorded_at)}`],
      [{ horizontal: "center" }]);
  });
  if (!res.length) body(wr, 6, ["", "ยังไม่มีการบันทึกผลในช่วงนี้"]);
  widths(wr, [7, 38, 22, 28, 28, 16, 34, 28, 22, 18]);
  wr.views = [{ state: "frozen", ySplit: 5 }];

  // ---------- ตามประเภทงาน ----------
  const wt = wb.addWorksheet("ตามประเภทงาน");
  setup(wt, 3, r, "สรุปตามประเภทงาน");
  tableHeader(wt, 5, ["ประเภทงาน", "จำนวน", "ร้อยละ"]);
  WORK_TYPES.forEach((t, i) => {
    const n = cnt(p => (p.work_type ?? "other") === t.value), row = 6 + i;
    body(wt, row, [t.label, 0, 0], [undefined, { horizontal: "right" }, { horizontal: "right" }]);
    wt.getCell(row, 2).value = { formula: `COUNTIFS(${TYPE},"${t.label}",${STATE},"<>ยกเลิก")`, result: n };
    wt.getCell(row, 3).value = { formula: `IFERROR(B${row}/SUM($B$6:$B$${5 + WORK_TYPES.length}),0)`, result: total ? n / total : 0 };
    wt.getCell(row, 3).numFmt = "0.0%";
  });
  widths(wt, [30, 14, 14]);

  // ---------- รายบุคคล ----------
  if (r.perPerson) {
    const m = new Map<string, { name: string; code: string; pos: string | null; ctl: number; mem: number }>();
    const get = (id: string, name: string, code: string, pos?: string | null) => { if (!m.has(id)) m.set(id, { name, code, pos: pos ?? null, ctl: 0, mem: 0 }); return m.get(id)!; };
    for (const p of active) {
      if (p.controller) get(p.controller.id, p.controller.full_name, p.controller.employee_code, p.controller.position).ctl++;
      for (const x of p.work_plan_members ?? []) if (x.employee && x.employee.id !== p.controller?.id) get(x.employee.id, x.employee.full_name, x.employee.employee_code, x.employee.position).mem++;
    }
    const arr = [...m.values()].sort((a, b) => compareStaff({ employee_code: a.code, position: a.pos }, { employee_code: b.code, position: b.pos }));
    const wp = wb.addWorksheet("รายบุคคล");
    setup(wp, 5, r, "สรุปภาระงานรายบุคคล");
    tableHeader(wp, 5, ["รหัสพนักงาน", "ชื่อ-สกุล", "เป็นผู้ควบคุมงาน", "เป็นทีมงาน", "รวม (งาน)"]);
    arr.forEach((x, i) => {
      const row = 6 + i;
      body(wp, row, [x.code, x.name, x.ctl, x.mem, 0], [{ horizontal: "center" }, undefined, { horizontal: "right" }, { horizontal: "right" }, { horizontal: "right" }]);
      wp.getCell(row, 5).value = { formula: `C${row}+D${row}`, result: x.ctl + x.mem };
    });
    widths(wp, [16, 34, 18, 14, 14]);
    wp.views = [{ state: "frozen", ySplit: 5 }];
  }

  // ---------- การใช้รถ ----------
  const vm = new Map<string, { code: string; plate: string; plans: number; days: Set<string> }>();
  for (const p of active) for (const v of p.work_plan_vehicles ?? []) {
    const e = vm.get(v.vehicle_id) ?? { code: v.vehicle?.code ?? "-", plate: v.vehicle?.plate ?? "", plans: 0, days: new Set<string>() };
    e.plans++;
    for (let d = new Date(new Date(p.start_at).getFullYear(), new Date(p.start_at).getMonth(), new Date(p.start_at).getDate()); d < new Date(p.end_at); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) e.days.add(d.toDateString());
    vm.set(v.vehicle_id, e);
  }
  const wv = wb.addWorksheet("การใช้รถ");
  setup(wv, 4, r, "สรุปการใช้รถ");
  tableHeader(wv, 5, ["รถ", "ทะเบียน", "จำนวนแผนงาน", "จำนวนวันที่ใช้"]);
  [...vm.values()].sort((a, b) => b.plans - a.plans).forEach((x, i) => body(wv, 6 + i, [x.code, x.plate || "-", x.plans, x.days.size], [undefined, { horizontal: "center" }, { horizontal: "right" }, { horizontal: "right" }]));
  if (!vm.size) body(wv, 6, ["ไม่มีการใช้รถในช่วงนี้"]);
  widths(wv, [24, 18, 18, 18]);

  // ---------- รายวัน / รายเดือน ----------
  const byDay = r.period === "month" || r.period === "lastMonth";
  const wd = wb.addWorksheet(byDay ? "รายวัน" : "รายเดือน");
  setup(wd, 2, r, byDay ? "จำนวนแผนงานรายวัน (นับตามวันเริ่มงาน)" : "จำนวนแผนงานรายเดือน (นับตามวันเริ่มงาน)");
  tableHeader(wd, 5, [byDay ? "วันที่" : "เดือน", "จำนวนแผนงาน"]);
  const n = byDay ? Math.round((r.to.getTime() - r.from.getTime()) / 86400000) : (r.to.getFullYear() - r.from.getFullYear()) * 12 + r.to.getMonth() - r.from.getMonth();
  for (let i = 0; i < n; i++) {
    const s = byDay ? new Date(r.from.getFullYear(), r.from.getMonth(), r.from.getDate() + i) : new Date(r.from.getFullYear(), r.from.getMonth() + i, 1);
    const c = active.filter(p => { const d = new Date(p.start_at); return byDay ? d.toDateString() === s.toDateString() : d.getFullYear() === s.getFullYear() && d.getMonth() === s.getMonth(); }).length;
    body(wd, 6 + i, [byDay ? thDate(s) : `${TH_MONTH_FULL[s.getMonth()]} ${s.getFullYear() + 543}`, c], [undefined, { horizontal: "right" }]);
  }
  body(wd, 6 + n, ["รวม", 0], [undefined, { horizontal: "right" }]);
  wd.getCell(6 + n, 2).value = { formula: `SUM(B6:B${5 + n})`, result: total };
  wd.getRow(6 + n).eachCell(c => { c.font = { ...FONT, bold: true }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: LILAC } }; });
  widths(wd, [24, 18]);
  wd.views = [{ state: "frozen", ySplit: 5 }];

  return wb.xlsx.writeBuffer() as Promise<ArrayBuffer>;
}

export async function downloadReport(r: ReportInput) {
  const buf = await buildReport(r);
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = fileName(r);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
