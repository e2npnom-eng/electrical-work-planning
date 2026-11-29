import { AppHeader } from "@/components/layout/AppHeader";
import { Roster } from "@/components/department/Roster";
import type { RosterRow } from "@/components/department/Roster";
import { requireUser } from "@/lib/auth/requireUser";
import { createClient } from "@/lib/supabase/server";
import { byEmployeeCode } from "@/lib/plan-meta";
import { isStaffCode } from "@/lib/roster";

export const dynamic = "force-dynamic";

export default async function DepartmentPage() {
  const profile = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("employees")
    .select("id, employee_code, full_name, position, phone, active").eq("active", true);
  const rows = byEmployeeCode(((data ?? []) as RosterRow[]).filter(r => isStaffCode(r.employee_code)));

  return <>
    <AppHeader profile={profile} />
    <main className="page roster-page">
      <Roster rows={rows} />
    </main>
  </>;
}
