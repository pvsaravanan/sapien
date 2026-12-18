import { runAuditor, runExtractor } from "../agents/agents";
import { mergeFindings, removeSource, type MergeStats } from "../core/graph";
import type { NotesSource, Session, SessionEvent, Usage } from "../core/types";
import { withWorkerSlot } from "./engine";
import { InputError } from "./errors";
import { auditCandidates, refreshIndex } from "./embeddings";
import { filesFor, getFile, type ContentBlock } from "./files";
import { getGraph, getSession, getSettings, listNotesSources, saveGraph, saveNotesSources, saveSession } from "./store";

const g = globalThis as unknown as {
  __sapienGraphLock?: Promise<unknown>;
  __sapienExtracting?: Map<string, string>;
  __sapienRemovals?: Map<string, number>;
};
/** sessionId → start time of a running extraction. */
const extracting = (g.__sapienExtracting ??= new Map());
/** source → how many times its contributions were removed. An extraction that started
 *  before a removal must not write that source back into the graph. */
const removals = (g.__sapienRemovals ??= new Map<string, number>());

/** Remove a source's contributions from the graph (and its notes record), and stop any
 *  extraction already running for it from merging afterwards. */
export function removeGraphSource(source: string) {
  removals.set(source, (removals.get(source) ?? 0) + 1);
  saveGraph(removeSource(getGraph(), source));
  if (source.startsWith("notes:")) saveNotesSources(listNotesSources().filter((n) => `notes:${n.id}` !== source));
}

export function extractionsInFlight(): { source: string; startedAt: string }[] {
  return [...extracting].map(([source, startedAt]) => ({ source, startedAt }));
}

/** Serialize audit → merge across all sources so identities resolve against a stable graph. */
function withGraphLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = g.__sapienGraphLock ?? Promise.resolve();
  const next = prev.then(fn, fn);
  g.__sapienGraphLock = next.catch(() => {});
  return next;
}

/** Teacher-authored prose that teaches: messages, plan intros, and choice explanations.
 *  Learner text, questions themselves, and tool results do not count. */
export function teachingProse(events: SessionEvent[]): string {
  const parts: string[] = [];
  for (const e of events) {
    if (e.type === "agent_message" && (e.agent === "teacher" || e.agent === "practitioner")) parts.push(e.text);
    if (e.type === "question" && e.interaction.kind === "choice" && e.interaction.explanation && e.agent === "teacher")
      parts.push(e.interaction.explanation);
    if (e.type === "question" && e.interaction.kind === "recall" && e.agent === "teacher" && e.answer)
      parts.push(e.interaction.committedAnswer);
    if (e.type === "problem" && e.status === "concluded") parts.push(`${e.problem.statement}\n${e.problem.solution}`);
  }
  return parts.join("\n\n");
}

// Boundaries tried in order when a piece is too long: paragraph, line, sentence.
const BREAKS: [RegExp, string][] = [
  [/\n{2,}/, "\n\n"],
  [/\n/, "\n"],
  [/(?<=[.!?])\s+/, " "],
];

/** Pieces of at most `max` chars, each with the separator that preceded it. Never drops text. */
function splitPieces(text: string, max: number, level = 0, sep = ""): [string, string][] {
  if (text.length <= max) return [[text, sep]];
  if (level >= BREAKS.length) {
    const out: [string, string][] = [];
    for (let i = 0; i < text.length; i += max) out.push([text.slice(i, i + max), i ? "" : sep]);
    return out;
  }
  const [re, join] = BREAKS[level];
  return text.split(re).flatMap((p, i) => splitPieces(p, max, level + 1, i ? join : sep));
}

/**
 * Split into chunks of at most `max` chars, preferring paragraph, then line,
 * then sentence boundaries; an unbreakable run is hard-split rather than cut.
 */
export function chunk(text: string, max = 30_000): string[] {
  const out: string[] = [];
  let cur = "";
  for (const [piece, sep] of splitPieces(text, max)) {
    if (cur && cur.length + sep.length + piece.length > max) (out.push(cur), (cur = ""));
    cur = cur ? `${cur}${sep}${piece}` : piece;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

async function extractInto(source: string, text: string, usage: Usage, files?: ContentBlock[]): Promise<MergeStats> {
  const settings = getSettings();
  const total: MergeStats = { added: 0, linked: 0, chainsAdded: 0, chainsDropped: 0 };
  const pieces = files?.length ? [""] : chunk(text);
  const generation = removals.get(source) ?? 0;
  const removed = () => (removals.get(source) ?? 0) !== generation;
  for (const piece of pieces) {
    if (removed()) break;
    const findings = await withWorkerSlot(settings.workerConcurrency, () => runExtractor({ settings, usage, files }, piece));
    if (!findings.propositions.length) continue;
    await withGraphLock(async () => {
      const graph = getGraph();
      const links = await withWorkerSlot(settings.workerConcurrency, () =>
        runAuditor({ settings, usage }, findings, graph, (f, gr) => auditCandidates(f, gr, settings.graphSemantic)),
      );
      if (removed()) return; // the source was removed (or its session deleted) meanwhile
      const fresh = getGraph(); // re-read: deletions may have happened while auditing
      const { graph: merged, stats } = mergeFindings(fresh, findings, links, { source });
      saveGraph(merged);
      if (settings.graphSemantic) refreshIndex(merged);
      for (const k of Object.keys(total) as (keyof MergeStats)[]) total[k] += stats[k];
    });
  }
  return total;
}

/** Fold uncovered teaching prose into the graph when enough has accumulated
 *  (or the session completed). Coverage advances only after a successful merge. */
export async function maybeExtract(sessionId: string, force = false): Promise<MergeStats | null> {
  const settings = getSettings();
  if (!settings.graphEnabled && !force) return null;
  if (extracting.has(sessionId)) return null;
  const s = getSession(sessionId);
  if (!s || s.status === "running") return null;
  const through = s.events.length;
  const fresh = s.events.slice(s.extractedThrough, through);
  const prose = teachingProse(fresh);
  const completed = fresh.some((e) => e.type === "complete");
  if (!prose.trim() || (!force && !completed && prose.length < settings.extractionThresholdChars)) return null;
  extracting.set(sessionId, new Date().toISOString());
  const usage: Usage = { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  try {
    const stats = await extractInto(sessionId, prose, usage);
    const latest = getSession(sessionId);
    if (latest) {
      latest.extractedThrough = Math.max(latest.extractedThrough, through);
      addUsage(latest, usage);
      saveSession(latest);
    }
    return stats;
  } finally {
    extracting.delete(sessionId);
  }
}

function addUsage(s: Session, u: Usage) {
  s.usage.calls += u.calls;
  s.usage.inputTokens += u.inputTokens;
  s.usage.outputTokens += u.outputTokens;
  s.usage.costUsd += u.costUsd;
}

export function isExtracting(sessionId: string) {
  return extracting.has(sessionId);
}

/** Import notes text through the same pipeline, without session anchors. The source is
 *  listed before extraction starts, so partial results stay removable; a failed import
 *  is rolled back entirely. */
export async function importNotes(name: string, text: string, fileId?: string): Promise<{ source: NotesSource; stats: MergeStats }> {
  const file = fileId ? getFile(fileId) : null;
  if (fileId && !file) throw new InputError("That file could not be found. Upload it again.", 404);
  const newSource = (fallback: string, chars: number): NotesSource => ({
    id: crypto.randomUUID().replace(/-/g, "").slice(0, 12),
    name: name.trim().slice(0, 120) || fallback,
    importedAt: new Date().toISOString(),
    chars,
  });
  if (file && file.kind !== "text") {
    const { blocks } = await filesFor([file.id], getSettings());
    return runImport(newSource(file.name, file.size), "", blocks);
  }
  const body = text.trim();
  if (!body) throw new InputError("The notes are empty.");
  if (body.length > 400_000) throw new InputError("Notes are limited to 400,000 characters per import.");
  return runImport(newSource("Untitled notes", body.length), body);
}

async function runImport(source: NotesSource, text: string, files?: ContentBlock[]): Promise<{ source: NotesSource; stats: MergeStats }> {
  const key = `notes:${source.id}`;
  saveNotesSources([...listNotesSources(), source]);
  const usage: Usage = { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  try {
    return { source, stats: await extractInto(key, text, usage, files) };
  } catch (err) {
    await withGraphLock(async () => removeGraphSource(key));
    throw err;
  }
}
