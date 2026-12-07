import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { subtasksOf } from "@/lib/branch";

export const runtime = "nodejs";

/** Subtasks of a Zoho task, for the contract branch view (read-only). */
export async function GET(_req: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await params;
  const u = await currentUser();
  if (u?.role !== "ADMIN") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  try {
    return NextResponse.json({ subtasks: await subtasksOf(taskId) }, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (e: any) {
    console.error("[branch] subtasks", taskId, String(e?.message ?? e).slice(0, 200));
    return NextResponse.json({ error: "Couldn't read subtasks from Zoho right now." }, { status: 502 });
  }
}
