import webpush from "web-push";
import { VAPID_PUBLIC_KEY } from "@/lib/push-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Item = { ids: string[]; title: string; body: string; url?: string; tag?: string | null };
type Sub = { endpoint: string; p256dh: string; auth: string };

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  try { return await rpcRaw<T>(fn, args); } catch { return null; }
}

async function rpcRaw<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args),
    cache: "no-store"
  });
  if (!res.ok) return null;
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : null;
}

// ฐานข้อมูล (trigger / cron) เรียกที่นี่เพื่อส่งแจ้งเตือน — ป้องกันด้วยรหัสลับ PUSH_SECRET
export async function POST(req: Request) {
  const secret = process.env.PUSH_SECRET;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!secret || !priv) return Response.json({ error: "not configured" }, { status: 503 });
  if (req.headers.get("x-push-secret") !== secret) return Response.json({ error: "forbidden" }, { status: 403 });

  let items: Item[] = [];
  try { items = ((await req.json()) as { items?: Item[] }).items ?? []; } catch { return Response.json({ error: "bad body" }, { status: 400 }); }

  webpush.setVapidDetails("mailto:admin@electrical-work-planning.vercel.app", VAPID_PUBLIC_KEY, priv);

  let sent = 0, failed = 0;
  for (const it of items.slice(0, 50)) {
    if (!Array.isArray(it.ids) || it.ids.length === 0) continue;
    const subs = (await rpc<Sub[]>("push_get_subs", { p_secret: secret, p_ids: it.ids })) ?? [];
    const payload = JSON.stringify({ title: it.title, body: it.body, url: it.url || "/calendar", tag: it.tag || undefined });
    await Promise.all(subs.map(async s => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 12, urgency: "high" });
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await rpc("push_drop", { p_secret: secret, p_endpoint: s.endpoint });  // อุปกรณ์เลิกรับแล้ว
      }
    }));
  }
  return Response.json({ sent, failed });
}
