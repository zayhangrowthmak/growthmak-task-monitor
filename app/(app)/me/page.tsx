import { requireUser } from "@/lib/auth";
import { PersonDashboard } from "@/components/PersonDashboard";

// A team member's own overview (view-only). Managers can open it too, to see their own board.
export default async function Me({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const viewer = await requireUser();
  return <PersonDashboard person={viewer} viewer={viewer} sp={await searchParams} basePath="/me" />;
}
