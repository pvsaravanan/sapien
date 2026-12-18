import { handle } from "@/src/server/http";
import { getGraph, listNotesSources, listSessions, saveGraph } from "@/src/server/store";
import { removeProposition } from "@/src/core/graph";
import { removeGraphSource } from "@/src/server/extraction";

export async function GET(req: Request) {
  return handle(req, () => ({
    graph: getGraph(),
    sources: [
      ...listSessions().map((s) => ({ id: s.id, name: s.title, kind: s.kind })),
      ...listNotesSources().map((n) => ({ id: `notes:${n.id}`, name: n.name, kind: "notes" as const })),
    ],
  }));
}

/** ?node=<id> deletes one proposition; ?source=<id> removes a source's contributions. */
export async function DELETE(req: Request) {
  return handle(req, () => {
    const q = new URL(req.url).searchParams;
    const node = q.get("node");
    const source = q.get("source");
    if (node) saveGraph(removeProposition(getGraph(), node));
    if (source) removeGraphSource(source);
  });
}
