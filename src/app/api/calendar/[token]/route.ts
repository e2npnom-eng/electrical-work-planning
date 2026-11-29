import { buildIcs } from "@/lib/ics";
import type { FeedRow } from "@/lib/ics";

export const dynamic = "force-dynamic";

// ลิงก์ปฏิทินส่วนตัว: /api/calendar/<token>.ics (ไม่ต้องล็อกอิน ใช้โทเคนลับแทน)
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = raw.replace(/\.ics$/i, "");
  if (!/^[0-9a-f]{32,128}$/.test(token)) return new Response("Not found", { status: 404 });

  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/calendar_feed`, {
    method: "POST",
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ p_token: token }),
    cache: "no-store"
  });
  if (!res.ok) return new Response("Feed unavailable", { status: 502 });
  const rows = (await res.json()) as FeedRow[];
  // โทเคนไม่ถูกต้อง = ไม่มีแถว และไม่ได้บอกว่าโทเคนผิดหรือแค่ไม่มีงาน -> คืนปฏิทินว่างเหมือนกัน
  const body = buildIcs(rows, { name: "แผนงาน กฟจ.นครพนม" });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="work-plan.ics"',
      "Cache-Control": "private, max-age=300"
    }
  });
}
