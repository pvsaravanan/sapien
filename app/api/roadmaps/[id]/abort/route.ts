import { handle } from "@/src/server/http";
import { abortGuide } from "@/src/server/roadmaps";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(req, () => abortGuide(id));
}
