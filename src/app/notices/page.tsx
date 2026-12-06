import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { NoticesPage } from "@/components/notices/NoticesPage";
import { requireUser } from "@/lib/auth/requireUser";

export default async function NoticesRoute() {
  const profile = await requireUser();
  if (profile.role !== "admin") redirect("/calendar");
  return <>
    <AppHeader profile={profile} />
    <main className="page">
      <NoticesPage profile={profile} />
    </main>
  </>;
}
