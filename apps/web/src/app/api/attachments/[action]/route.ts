import { attachmentsRequest } from "@/server/attachments-http";
import { service } from "@/server/service";

export const runtime = "nodejs";

export function POST(request: Request) {
  return attachmentsRequest(service(), request);
}
