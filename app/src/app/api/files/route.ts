import { handle, HttpError } from "@/server/http";
import { MAX_FILE, saveFile } from "@/server/products";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";

/** Upload a file to sell. It is private until attached to a product, and after that only buyers can fetch it. */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE + 4096) throw new HttpError("Files can be up to 25 MB.", 413);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new HttpError("Choose a file first.");
    const saved = await saveFile(s.wallet, file.name, file.type, new Uint8Array(await file.arrayBuffer()));
    return { id: saved.id, name: saved.name, size: saved.size };
  });
}
