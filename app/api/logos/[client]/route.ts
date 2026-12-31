// Serves an uploaded client logo. Signed-in users only; cached by version (?v=) in the URL.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { logoKey } from "@/lib/logos";

export async function GET(_req: Request, { params }: { params: Promise<{ client: string }> }) {
  if (!(await currentUser())) return new NextResponse("Sign in", { status: 401 });
  const { client } = await params;
  const row = await prisma.clientLogo.findUnique({ where: { client: logoKey(decodeURIComponent(client)) } });
  if (!row) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
