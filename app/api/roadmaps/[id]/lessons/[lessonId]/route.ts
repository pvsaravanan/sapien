import { handle } from "@/src/server/http";
import { startLesson } from "@/src/server/roadmaps";

/** Open the lesson's session, starting one if there is none. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; lessonId: string }> }) {
  const { id, lessonId } = await params;
  return handle(req, () => ({ sessionId: startLesson(id, lessonId) }));
}
