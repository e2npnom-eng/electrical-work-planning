import type { SupabaseClient } from "@supabase/supabase-js";

export function b64ToBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
export function bufferToB64(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf); let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
export async function fetchTemplateBytes(supabase: SupabaseClient, id: string): Promise<ArrayBuffer> {
  const { data, error } = await supabase.from("notice_templates").select("file_b64").eq("id", id).single();
  const b = (data as { file_b64: string | null } | null)?.file_b64;
  if (error || !b) throw new Error(error?.message ?? "ไม่พบไฟล์แบบฟอร์ม");
  return b64ToBuffer(b);
}

import type { NoticeTemplate } from "./notice";
export async function loadTemplates(supabase: SupabaseClient): Promise<NoticeTemplate[]> {
  const { data } = await supabase.from("notice_templates").select("id, key, name, active, sort_order, settings").order("sort_order");
  return ((data ?? []) as unknown as { id: string; key: string | null; name: string; active: boolean; sort_order: number; settings: Record<string, unknown> | null }[])
    .map(t => ({ ...t, settings: t.settings ?? {}, has_file: !t.key }));
}
