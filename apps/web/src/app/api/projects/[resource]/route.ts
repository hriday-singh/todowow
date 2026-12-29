import { projectRequest } from "@/server/project-http";
import { service } from "@/server/service";

export function POST(request: Request) {
  return projectRequest(service(), request);
}
