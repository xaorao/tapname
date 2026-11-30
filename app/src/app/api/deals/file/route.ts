import { NextResponse } from "next/server";
import { dealFile } from "@/server/deals";
import { HttpError } from "@/server/http";
import { getSession } from "@/server/session";
import { attachment } from "@/lib/disposition";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download the file delivered with an answer. The buyer gets it only after releasing the payment. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const id = Number(new URL(req.url).searchParams.get("deal"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "No such file." }, { status: 404 });
  try {
    const f = await dealFile(s.wallet, id);
    return new NextResponse(new Uint8Array(f.bytes), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": attachment(f.name),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status });
  }
}
