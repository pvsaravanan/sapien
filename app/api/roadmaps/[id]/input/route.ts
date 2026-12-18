import { body, handle } from "@/src/server/http";
import { roadmapView, sendToGuide } from "@/src/server/roadmaps";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(req, async () => {
    const b = await body<{ type?: string; text?: string; attachmentIds?: string[] }>(req);
    sendToGuide(id, b.type === "retry" ? { type: "retry" } : { type: "message", text: String(b.text ?? ""), attachmentIds: b.attachmentIds });
    return roadmapView(id);
  });
}
