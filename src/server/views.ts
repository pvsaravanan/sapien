import type { Session } from "../core/types";
import { isExtracting } from "./extraction";
import { boot, getLive, getTurnKind, InputError, isRunning } from "./orchestrator";
import { getFile } from "./files";
import { nextLesson, roadmapProgress } from "../core/roadmap";
import { getRoadmap, getSession, getSettings, listJobs, listSessions } from "./store";

/** Hide answer keys of unanswered questions and solutions of active problems:
 *  the browser only learns them once they are meant to be revealed. */
export function redact(s: Session): Session {
  return {
    ...s,
    events: s.events.map((e) => {
      if (e.type === "question" && e.interaction.kind === "recall" && e.interaction.gradingNotes) {
        const { gradingNotes: _hidden, ...interaction } = e.interaction;
        e = { ...e, interaction };
      }
      if (e.type === "question" && !e.answer) {
        const i = e.interaction;
        if (i.kind === "choice") return { ...e, interaction: { ...i, correct: [], explanation: undefined, optionNotes: undefined } };
        if (i.kind === "recall") return { ...e, interaction: { ...i, committedAnswer: "" } };
      }
      if (e.type === "problem" && e.status === "active") return { ...e, problem: { ...e.problem, solution: "" } };
      return e;
    }),
  };
}

/** Where a roadmap lesson sits, and what comes after it. */
function roadmapPlace(s: Session) {
  if (!s.roadmap) return null;
  const { roadmapId, lessonId } = s.roadmap;
  const chat = getRoadmap(roadmapId);
  const position = chat?.roadmap?.lessons.findIndex((l) => l.id === lessonId) ?? -1;
  // The roadmap may have been deleted, or revised without this lesson.
  if (!chat?.roadmap || position < 0) return null;
  const progress = roadmapProgress(roadmapId, chat.roadmap, listSessions());
  const next = nextLesson(chat.roadmap, progress);
  return {
    id: roadmapId,
    title: chat.title,
    position: position + 1,
    total: chat.roadmap.lessons.length,
    done: s.events.some((e) => e.type === "complete"),
    next: next && next.id !== lessonId ? { id: next.id, title: next.title } : null,
  };
}

/** What the browser receives for one session. */
export function sessionView(id: string) {
  boot();
  const session = getSession(id);
  if (!session) throw new InputError("Session not found", 404);
  const files = (session.attachments ?? []).map(getFile).filter((f) => !!f);
  return {
    session: redact(session),
    jobs: listJobs(id),
    running: isRunning(id),
    extracting: isExtracting(id),
    live: getLive(id),
    turn: getTurnKind(id),
    files,
    provider: getSettings().provider,
    roadmap: roadmapPlace(session),
  };
}
