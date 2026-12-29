import { inboxRequest } from "@/server/inbox-http";
import { service } from "@/server/service";

export function GET(request: Request) {
  return inboxRequest(service(), request);
}

export const POST = GET;
