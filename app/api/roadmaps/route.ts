import { body, handle } from "@/src/server/http";
import { createFromPreset, createRoadmap, roadmapList } from "@/src/server/roadmaps";

export async function GET(req: Request) {
  return handle(req, () => ({ roadmaps: roadmapList() }));
}

export async function POST(req: Request) {
  return handle(req, async () => {
    const b = await body<{ text?: string; attachmentIds?: string[]; presetId?: string }>(req);
    if (b.presetId) return { id: createFromPreset(String(b.presetId)).id };
    const r = createRoadmap(String(b.text ?? ""), Array.isArray(b.attachmentIds) ? b.attachmentIds.map(String) : []);
    return { id: r.id };
  });
}
