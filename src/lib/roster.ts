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

/** จัดรูปตำแหน่งเพื่อแสดง: เว้น "ช่องเดียว" ก่อน "ผปบ." เช่น "พชง.7(ปบ.) ผปบ.กฟจ.นพ." / "วศก.4 ผปบ.กฟจ.นพ."
 *  รวมช่องว่างทุกชนิด (วรรคซ้ำ, วรรคพิเศษ NBSP, ช่องว่างไร้ความกว้าง) ให้เหลือวรรคปกติ 1 ช่อง */
const WS = "[\\s\\u00A0\\u1680\\u2000-\\u200B\\u202F\\u205F\\u3000\\uFEFF]";
export function fmtPosition(pos: string | null | undefined): string {
  return (pos ?? "")
    .replace(new RegExp(`([)\\d])${WS}*(?=ผ)`, "g"), "$1 ")
    .replace(new RegExp(`${WS}{2,}`, "g"), " ")
    .replace(new RegExp(`${WS}`, "g"), " ")
    .trim();
}
