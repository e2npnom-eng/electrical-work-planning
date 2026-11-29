// แยก "นายรัฐศักดิ์ มาตย์คม" -> คำนำหน้า / ชื่อ / สกุล (ใช้ในใบรายชื่อแผนก)
const PREFIX = /^(นางสาว|น\.ส\.|นาง|นาย|ว่าที่ร้อยตรี|ว่าที่ ร.ต.)\s*/;

export function splitName(full: string) {
  const s = (full ?? "").trim();
  const m = s.match(PREFIX);
  const prefix = m ? m[1] : "";
  const rest = s.slice(m ? m[0].length : 0).trim();
  const [first, ...last] = rest.split(/\s+/);
  return { prefix, first: first ?? "", last: last.join(" ") };
}

/** เฉพาะพนักงานที่มีรหัสเป็นตัวเลข (ไม่รวมกลุ่ม/ทีมงาน เช่น TEAM01) */
export const isStaffCode = (code: string) => /^\d+$/.test((code ?? "").trim());
