import type { LessonProgress, Roadmap, RoadmapLesson, Session } from "./types";

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** Structural problems with a proposed roadmap; empty means valid. Requiring only
 *  earlier lessons keeps the list order a valid order to take them in. */
export function roadmapProblems(lessons: RoadmapLesson[]): string[] {
  const problems: string[] = [];
  if (!lessons.length) problems.push("A roadmap needs at least one lesson.");
  if (lessons.length > 30) problems.push("Keep the roadmap to at most 30 lessons.");
  const seen = new Set<string>();
  for (const l of lessons) {
    if (!ID_RE.test(l.id)) problems.push(`Lesson id "${l.id}" must be lowercase kebab-case (a-z, 0-9, -).`);
    if (seen.has(l.id)) problems.push(`Duplicate lesson id "${l.id}".`);
    if (!l.title.trim() || !l.goal.trim()) problems.push(`Lesson "${l.id}" needs a title and a goal.`);
    for (const r of l.requires) if (!seen.has(r)) problems.push(`Lesson "${l.id}" requires "${r}", which is not an earlier lesson.`);
    seen.add(l.id);
  }
  return problems;
}

/** Where each lesson stands, from the sessions started for it. A lesson stays done
 *  once any of its sessions reached the goal, even if the learner kept asking. */
export function roadmapProgress(roadmapId: string, roadmap: Roadmap, sessions: Session[]): Record<string, LessonProgress> {
  const out: Record<string, LessonProgress> = {};
  for (const l of roadmap.lessons) {
    const mine = sessions.filter((s) => s.roadmap?.roadmapId === roadmapId && s.roadmap.lessonId === l.id);
    const done = mine.find((s) => s.events.some((e) => e.type === "complete"));
    const latest = done ?? mine.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    out[l.id] = latest ? { state: done ? "done" : "active", sessionId: latest.id } : { state: "todo" };
  }
  return out;
}

/** The lesson to point the learner at: one under way, else the first not done. */
export function nextLesson(roadmap: Roadmap, progress: Record<string, LessonProgress>): RoadmapLesson | null {
  return (
    roadmap.lessons.find((l) => progress[l.id]?.state === "active") ??
    roadmap.lessons.find((l) => progress[l.id]?.state !== "done") ??
    null
  );
}

/** What a lesson's agents are told about the roadmap around it. */
export function lessonBrief(roadmap: Roadmap, lessonId: string, progress: Record<string, LessonProgress>): string {
  const at = roadmap.lessons.findIndex((l) => l.id === lessonId);
  const line = (l: RoadmapLesson) => `- ${l.title}: ${l.goal}`;
  const earlier = roadmap.lessons.slice(0, at).map((l) => `${line(l)} [${progress[l.id]?.state === "done" ? "completed" : "not completed"}]`);
  const later = roadmap.lessons.slice(at + 1).map(line);
  return [
    `ROADMAP CONTEXT (this session is lesson ${at + 1} of ${roadmap.lessons.length} in a roadmap the learner agreed on)`,
    `Roadmap destination: ${roadmap.goal}`,
    `About the learner: ${roadmap.background}`,
    `This lesson's goal: ${roadmap.lessons[at].goal}`,
    roadmap.lessons[at].topics?.length ? `The roadmap lists these topics for it: ${roadmap.lessons[at].topics!.join(", ")}` : "",
    earlier.length ? `Earlier lessons (completed is not proof they still hold it; check what this lesson depends on):\n${earlier.join("\n")}` : "",
    later.length ? `Later lessons (covered in their own sessions; do not teach them here):\n${later.join("\n")}` : "",
    "The goal is already agreed, so do not ask what they want to learn.",
  ]
    .filter(Boolean)
    .join("\n");
}
