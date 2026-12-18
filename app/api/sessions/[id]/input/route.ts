import { body, handle } from "@/src/server/http";
import { parseLearnerInput, submitInput } from "@/src/server/orchestrator";
import { sessionView } from "@/src/server/views";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(req, async () => {
    submitInput(id, parseLearnerInput(await body<unknown>(req)));
    return sessionView(id);
  });
}
