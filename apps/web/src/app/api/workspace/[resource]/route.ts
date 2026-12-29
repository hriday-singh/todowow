import { service } from "@/server/service";
import { workspaceRequest } from "@/server/workspace-http";

export function POST(request: Request) {
  return workspaceRequest(service(), request);
}
