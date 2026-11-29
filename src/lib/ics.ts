// สร้างไฟล์ iCalendar (.ics) — ฟังก์ชันล้วน ไม่พึ่งอะไร ทดสอบง่าย
export type FeedRow = {
  id: string; title: string; location: string | null; start_at: string; end_at: string;
  description: string | null; approval_status: string; controller_name: string | null;
  outage_area: string | null; updated_at: string | null;
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");

const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

// ตัดบรรทัดไม่เกิน 75 ไบต์ (นับเป็น UTF-8 ไม่ตัดกลางตัวอักษร)
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "", bytes = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) { out.push(cur); cur = ""; bytes = 0; limit = 74; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function buildIcs(rows: FeedRow[], opts: { name: string; now?: Date } = { name: "แผนงาน" }): string {
  const stamp = utc((opts.now ?? new Date()).toISOString());
  const L: string[] = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PEA Nakhon Phanom//Work Plan//TH", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(opts.name)}`, "X-WR-TIMEZONE:Asia/Bangkok",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"
  ];
  for (const r of rows) {
    const pending = r.approval_status === "pending";
    const desc = [
      pending ? "สถานะ: รออนุมัติ" : "",
      r.controller_name ? `ผู้ควบคุมงาน: ${r.controller_name}` : "",
      r.outage_area ? `⚡ มีการดับไฟ: ${r.outage_area}` : "",
      r.description ?? ""
    ].filter(Boolean).join("\n");
    L.push(
      "BEGIN:VEVENT",
      `UID:${r.id}@electrical-work-planning`,
      `DTSTAMP:${stamp}`,
      `LAST-MODIFIED:${utc(r.updated_at ?? r.start_at)}`,
      `DTSTART:${utc(r.start_at)}`,
      `DTEND:${utc(r.end_at)}`,
      `SUMMARY:${esc((pending ? "[รออนุมัติ] " : "") + (r.outage_area ? "⚡ " : "") + r.title)}`,
      ...(r.location ? [`LOCATION:${esc(r.location)}`] : []),
      `DESCRIPTION:${esc(desc)}`,
      `STATUS:${pending ? "TENTATIVE" : "CONFIRMED"}`,
      "END:VEVENT"
    );
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
