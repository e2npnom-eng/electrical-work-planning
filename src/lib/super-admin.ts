// ผู้ดูแลระบบหลัก: ตั้ง/ถอด/ลบ/ปิดบัญชี/รีเซ็ตรหัสผ่านของผู้ดูแลระบบได้เพียงคนเดียว
// (บังคับจริงที่ฐานข้อมูลใน 018_super_admin.sql — ค่านี้ใช้แสดงผล/ซ่อนปุ่มเท่านั้น)
export const SUPER_ADMIN_CODE = "514492";
export const isSuperAdminCode = (code: string | null | undefined) => code === SUPER_ADMIN_CODE;
