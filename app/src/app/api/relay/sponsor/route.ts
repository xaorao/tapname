import { fromJson, type UserOpJson } from "@/lib/userop";
import { clientIp, handle, HttpError } from "@/server/http";
import { sponsor } from "@/server/relayer";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(async () => {
    const body = (await req.json().catch(() => null)) as { op?: UserOpJson } | null;
    if (!body?.op) throw new HttpError("Missing operation");
    let op;
    try {
      op = fromJson(body.op);
    } catch {
      throw new HttpError("Malformed operation");
    }
    return sponsor(op, clientIp(req));
  });
}
