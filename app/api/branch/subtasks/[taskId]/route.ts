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
    const msg = String(e?.message ?? e);
    console.error("[branch] subtasks", taskId, msg.slice(0, 300));
    // Admins only: say what Zoho answered (status and a short reason), without tokens or URLs
    const code = msg.match(/→ (\d{3})/)?.[1];
    const reason = (msg.match(/"message"\s*:\s*"([^"]{1,120})"/)?.[1] ?? msg.match(/: (.{1,120})$/)?.[1] ?? "").replace(/oauthtoken\S*/gi, "");
    const zohoNotConnected = /refresh token|not connected|no zoho/i.test(msg);
    return NextResponse.json(
      { error: zohoNotConnected ? "Zoho isn't connected, so subtasks can't be read." : `Zoho didn't return the subtasks${code ? ` (${code})` : ""}${reason ? `: ${reason}` : "."}` },
      { status: 502 }
    );
  }
}
