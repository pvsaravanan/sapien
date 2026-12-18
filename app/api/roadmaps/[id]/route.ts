import { handle } from "@/src/server/http";
import { removeRoadmap, roadmapView } from "@/src/server/roadmaps";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return handle(req, () => roadmapView(id));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return handle(req, () => removeRoadmap(id));
}
