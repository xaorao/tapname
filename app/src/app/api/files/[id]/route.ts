import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import { pageByWallet } from "@/server/pages";
import { accessTo, deliverableOf, fileById, readStoredFile } from "@/server/products";
import { getSession } from "@/server/session";
import { attachment } from "@/lib/disposition";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status });

/**
 * Download a product's file. The request names the product; the server checks that the file really belongs to that
 * product and that the signed-in account bought it, on the chain, before sending a single byte.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  const ownerRaw = q.get("owner") ?? "";
  const blockId = q.get("block") ?? "";
  if (!isAddress(ownerRaw)) return refuse(400, "Which product is this file from?");
  const owner = getAddress(ownerRaw);
  const product = pageByWallet(owner)?.blocks.find((b) => b.id === blockId && b.type === "product");
  const d = product ? deliverableOf(owner, blockId) : null;
  const file = fileById(id);
  if (!product || product.type !== "product" || !d || d.kind !== "file" || d.fileId !== id || !file) return refuse(404, "No such file.");
  const session = await getSession();
  const access = await accessTo(session?.wallet ?? null, owner, product);
  if (!access.allowed) return refuse(access.why === "not-signed-in" ? 401 : 403, "Only people who bought this can download it.");
  const bytes = await readStoredFile(id);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": attachment(file.name),
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
