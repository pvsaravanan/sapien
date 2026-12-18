import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import type { EngineRequest, EngineResult } from "../src/server/engine";
import { PRESETS } from "../src/core/presets";
import { roadmapProblems } from "../src/core/roadmap";

// Isolated data dir; must be set before the store module loads.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sapien-roadmap-"));
process.env.SAPIEN_DATA_DIR = dir;

let roadmaps: typeof import("../src/server/roadmaps");
let orch: typeof import("../src/server/orchestrator");
let store: typeof import("../src/server/store");
let files: typeof import("../src/server/files");
const scripts: Record<string, unknown[]> = {};
const prompts: Record<string, string[]> = {};

async function fakeEngine(req: EngineRequest): Promise<EngineResult> {
  const role = /ROLE: ([A-Z -]+)/.exec(req.system)?.[1].trim() ?? "UNKNOWN";
  (prompts[role] ??= []).push(req.prompt);
  const output = scripts[role]?.shift();
  if (!output) throw new Error(`No scripted output for ${role}`);
  return { output, usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.001 } };
}

async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(done(), "turn did not finish");
}

before(async () => {
  (await import("../src/server/runtime")).setEngine(fakeEngine);
  roadmaps = await import("../src/server/roadmaps");
  orch = await import("../src/server/orchestrator");
  store = await import("../src/server/store");
  files = await import("../src/server/files");
  store.saveSettings({ ...store.getSettings(), graphEnabled: false });
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const lesson = (id: string, requires: string[] = []) => ({ id, title: `T ${id}`, goal: `Can do ${id}.`, requires });

test("roadmapProblems: ids unique, prerequisites must be earlier lessons", () => {
  assert.deepEqual(roadmapProblems([lesson("a"), lesson("b", ["a"])]), []);
  assert.match(roadmapProblems([lesson("a", ["b"]), lesson("b")]).join(), /not an earlier lesson/);
  assert.match(roadmapProblems([lesson("a"), lesson("a")]).join(), /Duplicate/);
  assert.match(roadmapProblems([]).join(), /at least one/);
});

test("chat → roadmap → lesson with context → progress → next; shared files survive deletion", async () => {
  const file = files.saveFile("syllabus.txt", Buffer.from("Week 1: tables"));
  scripts["GUIDE"] = [
    { message: "What do you already know?" },
    // Invalid prerequisite → the runtime retries.
    { message: "Draft.", roadmap: { goal: "Query a database.", background: "New to SQL.", lessons: [lesson("tables", ["joins"]), lesson("joins")] } },
    { message: "Here is a draft.", title: "SQL basics", roadmap: { goal: "Query a database.", background: "New to SQL.", lessons: [lesson("tables"), lesson("joins", ["tables"])] } },
  ];
  const r0 = roadmaps.createRoadmap("teach me SQL", [file.id]);
  await until(() => !roadmaps.isGuideRunning(r0.id));
  assert.equal(store.getRoadmap(r0.id)!.roadmap, undefined);

  roadmaps.sendToGuide(r0.id, { type: "message", text: "nothing yet" });
  await until(() => !roadmaps.isGuideRunning(r0.id));
  const chat = store.getRoadmap(r0.id)!;
  assert.equal(chat.lastError, undefined, chat.lastError);
  assert.equal(chat.title, "SQL basics");
  assert.equal(chat.roadmap?.version, 1);
  assert.equal(chat.messages.at(-1)?.version, 1);
  assert.equal(chat.usage.calls, 3);

  scripts["PROBER"] = [{ message: "Let's see.", action: "ask", question: "Seen a table before?" }];
  const sid = roadmaps.startLesson(r0.id, "tables");
  await until(() => !orch.isRunning(sid));
  const s = store.getSession(sid)!;
  assert.equal(s.title, "T tables");
  assert.deepEqual(s.attachments, [file.id]);
  assert.match(prompts["PROBER"][0], /ROADMAP CONTEXT \(this session is lesson 1 of 2/);
  assert.match(prompts["PROBER"][0], /do not teach them here\):\n- T joins/);
  assert.equal(roadmaps.startLesson(r0.id, "tables"), sid, "an existing lesson is reopened, not duplicated");
  assert.equal(roadmaps.roadmapView(r0.id).progress.tables.state, "active");

  orch.mutate(sid, (x) => x.events.push(orch.makeEvent({ type: "complete", summary: "Done." })));
  assert.equal(roadmaps.roadmapView(r0.id).progress.tables.state, "done");
  const { sessionView } = await import("../src/server/views");
  assert.deepEqual(sessionView(sid).roadmap?.next, { id: "joins", title: "T joins" });

  // Deleting the roadmap keeps the lesson and the file it still uses.
  roadmaps.removeRoadmap(r0.id);
  assert.equal(store.getRoadmap(r0.id), null);
  assert.ok(files.getFile(file.id));
  assert.equal(sessionView(sid).roadmap, null);
  store.deleteSession(sid);
  files.deleteFiles([file.id]);
  assert.equal(files.getFile(file.id), null);
});

test("a failed reply is reported and can be retried", async () => {
  const r0 = roadmaps.createRoadmap("learn chess");
  await until(() => !roadmaps.isGuideRunning(r0.id));
  assert.match(store.getRoadmap(r0.id)!.lastError ?? "", /No scripted output/);
  scripts["GUIDE"] = [{ message: "Which part of chess?" }];
  roadmaps.sendToGuide(r0.id, { type: "retry" });
  await until(() => !roadmaps.isGuideRunning(r0.id));
  const chat = store.getRoadmap(r0.id)!;
  assert.equal(chat.lastError, undefined);
  assert.equal(chat.messages.length, 2);
  assert.throws(() => roadmaps.sendToGuide(r0.id, { type: "retry" }), /nothing to retry/);
});

test("ready-made roadmaps are valid, and taking one needs no model call", () => {
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  for (const p of PRESETS) {
    assert.deepEqual(roadmapProblems(p.lessons), [], p.id);
    for (const l of p.lessons) assert.ok(l.topics?.length && new Set(l.topics).size === l.topics.length, `${p.id}/${l.id} topics`);
  }

  const calls = Object.values(prompts).flat().length;
  const r = roadmaps.createFromPreset("sql");
  assert.equal(r.roadmap?.version, 1);
  assert.equal(r.status, "idle");
  assert.equal(Object.values(prompts).flat().length, calls);
  assert.equal(roadmaps.createFromPreset("sql").id, r.id, "choosing it again reopens it");
  assert.throws(() => roadmaps.createFromPreset("nope"), /Unknown/);
});
