import { runGuide, type GuideOutput } from "../agents/agents";
import { partialStringField } from "../core/partial";
import { presetById } from "../core/presets";
import { lessonBrief, roadmapProgress } from "../core/roadmap";
import type { Attachment, RoadmapChat, RoadmapMessage, Usage } from "../core/types";
import { deleteFiles, filesFor, getFile } from "./files";
import { createSession, InputError, MAX_FILES, validFiles } from "./orchestrator";
import { deleteRoadmap, getRoadmap, getSettings, listRoadmaps, listSessions, saveRoadmap } from "./store";

const now = () => new Date().toISOString();
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);
const TRANSCRIPT_LIMIT = 100_000;

// Survives Next's per-route module copies, like the orchestrator's state.
const g = globalThis as unknown as { __sapienGuide?: { running: Map<string, AbortController>; live: Map<string, string> } };
const state = (g.__sapienGuide ??= { running: new Map(), live: new Map() });

export function isGuideRunning(id: string) {
  return state.running.has(id);
}

export function abortGuide(id: string) {
  state.running.get(id)?.abort();
}

/** The chat, repaired if the server stopped in the middle of its turn. */
function load(id: string): RoadmapChat {
  const r = getRoadmap(id);
  if (!r) throw new InputError("Roadmap not found", 404);
  if (r.status === "running" && !state.running.has(id)) {
    r.status = "idle";
    r.lastError = "The server restarted during this reply. Press Retry to continue.";
    saveRoadmap(r);
  }
  return r;
}

function mutate(id: string, fn: (r: RoadmapChat) => void): RoadmapChat {
  const r = getRoadmap(id);
  if (!r) throw new InputError("Roadmap not found", 404);
  fn(r);
  saveRoadmap(r);
  return r;
}

function addLearnerMessage(r: RoadmapChat, text: string, attachmentIds: string[] | undefined) {
  const files = validFiles(attachmentIds);
  const body = text.trim().slice(0, 20_000);
  if (!body && !files.length) throw new InputError("Message is empty.");
  const all = [...new Set([...(r.attachments ?? []), ...files])];
  if (all.length > MAX_FILES) throw new InputError(`A roadmap can hold at most ${MAX_FILES} files.`);
  if (all.length) r.attachments = all;
  r.messages.push({ id: newId(), at: now(), from: "learner", text: body || "I've attached a file.", attachments: files.length ? files : undefined });
}

function emptyChat(): RoadmapChat {
  return {
    id: newId(),
    title: "",
    createdAt: now(),
    updatedAt: now(),
    messages: [],
    usage: { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 },
    status: "idle",
  };
}

export function createRoadmap(text: string, attachmentIds?: string[]): RoadmapChat {
  const r = emptyChat();
  addLearnerMessage(r, text, attachmentIds);
  r.title = (text.trim() || getFile(r.attachments?.[0] ?? "")?.name || "New roadmap").slice(0, 80);
  saveRoadmap(r);
  startTurn(r.id);
  return getRoadmap(r.id)!;
}

/** Take a ready-made roadmap. No model call: it is ready at once, and the chat can
 *  tailor it afterwards. Choosing the same one again reopens it. */
export function createFromPreset(presetId: string): RoadmapChat {
  const preset = presetById(presetId);
  if (!preset) throw new InputError("Unknown ready-made roadmap.", 404);
  const existing = listRoadmaps().find((r) => r.presetId === presetId);
  if (existing) return existing;
  const r = emptyChat();
  r.title = preset.title;
  r.titleSet = true;
  r.presetId = preset.id;
  r.roadmap = {
    goal: preset.goal,
    background: `Chose the ready-made "${preset.title}" roadmap; their level has not been discussed. It assumes: ${preset.assumes}`,
    lessons: preset.lessons.map((l) => ({ ...l, requires: [...l.requires], topics: l.topics && [...l.topics] })),
    version: 1,
  };
  r.messages.push({
    id: newId(),
    at: now(),
    from: "guide",
    text: `This is the ready-made **${preset.title}** roadmap. It assumes: ${preset.assumes}\n\nStart any lesson from the roadmap, or tell me what you already know and what you're aiming for and I'll tailor it.`,
    version: 1,
  });
  saveRoadmap(r);
  return r;
}

export function sendToGuide(id: string, input: { type: "message"; text: string; attachmentIds?: string[] } | { type: "retry" }) {
  load(id);
  if (state.running.has(id)) throw new InputError("The guide is still replying.", 409);
  mutate(id, (r) => {
    if (input.type === "message") addLearnerMessage(r, String(input.text ?? ""), input.attachmentIds);
    else if (r.messages.at(-1)?.from !== "learner") throw new InputError("There is nothing to retry.", 409);
    r.lastError = undefined;
  });
  startTurn(id);
}

function startTurn(id: string) {
  const controller = new AbortController();
  state.running.set(id, controller);
  mutate(id, (r) => (r.status = "running"));
  void runTurn(id, controller.signal);
}

async function runTurn(id: string, signal: AbortSignal) {
  const usage: Usage = { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  let out: GuideOutput | undefined;
  let failure: string | undefined;
  try {
    const r = getRoadmap(id)!;
    const settings = getSettings();
    const { blocks } = await filesFor(r.attachments ?? [], settings);
    out = await runGuide(
      {
        settings,
        usage,
        signal,
        files: blocks.length ? blocks : undefined,
        onPartial: (json) => {
          const text = partialStringField(json, "message");
          if (text !== null) state.live.set(id, text);
        },
      },
      guidePrompt(r),
    );
  } catch (err) {
    failure = signal.aborted ? "Stopped." : err instanceof Error ? err.message : String(err);
  }
  state.running.delete(id);
  state.live.delete(id);
  if (!getRoadmap(id)) return; // deleted while the guide was replying
  mutate(id, (r) => {
    r.status = "idle";
    r.lastError = failure;
    for (const k of ["calls", "inputTokens", "outputTokens", "costUsd"] as const) r.usage[k] += usage[k];
    if (out) applyGuide(r, out);
  });
}

function applyGuide(r: RoadmapChat, out: GuideOutput) {
  const message: RoadmapMessage = { id: newId(), at: now(), from: "guide", text: out.message.trim() };
  if (out.roadmap) {
    const version = (r.roadmap?.version ?? 0) + 1;
    r.roadmap = { ...out.roadmap, version };
    message.version = version;
  }
  const title = out.title?.trim().replace(/^["']|["']$/g, "");
  if (title && !r.titleSet) {
    r.title = title.slice(0, 60);
    r.titleSet = true;
  }
  r.messages.push(message);
}

function guidePrompt(r: RoadmapChat): string {
  const lines = r.messages.map((m) => {
    const files = m.attachments?.map((f) => getFile(f)?.name ?? f).join(", ");
    return `${m.from === "learner" ? "LEARNER" : "GUIDE"}: ${m.text}${files ? ` [attached: ${files}]` : ""}`;
  });
  while (lines.length > 4 && lines.join("\n\n").length > TRANSCRIPT_LIMIT) lines.shift();
  const parts = [`CONVERSATION\n${lines.join("\n\n")}`];
  if (r.roadmap) {
    const progress = roadmapProgress(r.id, r.roadmap, listSessions());
    const label = { todo: "not started", active: "started", done: "completed" } as const;
    parts.push(
      `CURRENT ROADMAP (v${r.roadmap.version})\nDestination: ${r.roadmap.goal}\nAbout the learner: ${r.roadmap.background}\n` +
        r.roadmap.lessons
          .map((l) => `- ${l.id} [${label[progress[l.id].state]}]${l.stage ? ` (${l.stage})` : ""} ${l.title}: ${l.goal} | topics: ${l.topics?.join(", ") || "none"} | requires: ${l.requires.join(", ") || "none"}`)
          .join("\n"),
    );
  }
  parts.push("YOUR TASK NOW\nReply to the learner's latest message as the guide.");
  return parts.join("\n\n=====\n\n");
}

/** Open a roadmap lesson: its existing session if it has one, else a new one. */
export function startLesson(id: string, lessonId: string): string {
  const r = load(id);
  const lesson = r.roadmap?.lessons.find((l) => l.id === lessonId);
  if (!r.roadmap || !lesson) throw new InputError("That lesson is not in the roadmap.", 404);
  const progress = roadmapProgress(id, r.roadmap, listSessions());
  const existing = progress[lessonId].sessionId;
  if (existing) return existing;
  return createSession({
    kind: "teach",
    topic: `${lesson.title}: ${lesson.goal}`,
    title: lesson.title,
    // Files removed from disk since they were shared must not block the lesson.
    attachmentIds: (r.attachments ?? []).filter((f) => !!getFile(f)),
    roadmap: { roadmapId: id, lessonId, brief: lessonBrief(r.roadmap, lessonId, progress) },
  }).id;
}

export function roadmapView(id: string) {
  const chat = load(id);
  return {
    chat,
    progress: chat.roadmap ? roadmapProgress(id, chat.roadmap, listSessions()) : {},
    running: state.running.has(id),
    live: state.live.get(id) ?? null,
    files: (chat.attachments ?? []).map(getFile).filter((f): f is Attachment => !!f),
  };
}

export function roadmapList() {
  const sessions = listSessions();
  return listRoadmaps().map((r) => {
    const progress = r.roadmap ? Object.values(roadmapProgress(r.id, r.roadmap, sessions)) : [];
    return {
      id: r.id,
      title: r.title,
      presetId: r.presetId,
      goal: r.roadmap?.goal,
      updatedAt: r.updatedAt,
      lessons: progress.length,
      done: progress.filter((p) => p.state === "done").length,
      running: state.running.has(r.id),
    };
  });
}

/** Remove the conversation and roadmap. Lessons already taken stay as sessions. */
export function removeRoadmap(id: string) {
  const r = load(id);
  abortGuide(id);
  deleteRoadmap(id);
  deleteFiles(r.attachments ?? []);
}
