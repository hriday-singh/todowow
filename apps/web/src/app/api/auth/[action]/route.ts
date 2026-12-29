import { authenticate } from "@/server/auth";
import { service } from "@/server/service";

export function POST(request: Request) {
  return authenticate(service(), request);
}
