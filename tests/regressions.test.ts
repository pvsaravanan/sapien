import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { mergeFindings, searchGraph } from "../src/core/graph";
import type { Graph, Provenance, Settings } from "../src/core/types";
import type { EngineRequest, EngineResult } from "../src/server/engine";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sapien-reg-"));
process.env.SAPIEN_DATA_DIR = dir;

let extraction: typeof import("../src/server/extraction");
let engine: typeof import("../src/server/engine");
let providers: typeof import("../src/server/providers");
let defaults: typeof import("../src/server/defaults");
let runtime: typeof import("../src/server/runtime");
let store: typeof import("../src/server/store");
let orch: typeof import("../src/server/orchestrator");
let research: typeof import("../src/server/research");
let http: typeof import("../src/server/http");

/** Extractor replies, one per call; a function can block or throw. */
let extractorReplies: (() => Promise<unknown>)[] = [];
async function fakeEngine(req: EngineRequest): Promise<EngineResult> {
  if (!req.system.includes("ROLE: KNOWLEDGE EXTRACTOR")) throw new Error("unexpected agent call");
  const next = extractorReplies.shift();
  if (!next) throw new Error("no scripted extractor reply");
  return { output: await next(), usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 } };
}

before(async () => {
  runtime = await import("../src/server/runtime");
  runtime.setEngine(fakeEngine);
  store = await import("../src/server/store");
  orch = await import("../src/server/orchestrator");
  research = await import("../src/server/research");
  http = await import("../src/server/http");
  extraction = await import("../src/server/extraction");
  engine = await import("../src/server/engine");
  providers = await import("../src/server/providers");
  defaults = await import("../src/server/defaults");
});
after(() => {
  runtime.setEngine(null);
  fs.rmSync(dir, { recursive: true, force: true });
});

const empty: Graph = { propositions: [], chains: [] } as unknown as Graph;
const prov = { source: "s1" } as Provenance;
const findings = (names: string[]) => ({
  propositions: names.map((name, i) => ({ key: `k${i}`, name, statement: `${name} statement` })),
  chains: [],
});

test("graph merge keeps distinct non-Latin propositions apart", () => {
  for (const names of [["光速", "相对论"], ["Скорость света", "Теория относительности"], ["प्रकाश की गति", "सापेक्षता"]]) {
    const { stats, graph } = mergeFindings(empty, findings(names), {}, prov);
    assert.equal(stats.added, 2, names.join(" / "));
    assert.equal(stats.linked, 0);
    assert.deepEqual(graph.propositions.map((p) => p.name), names);
  }
});

test("graph merge tells C, C++ and C# apart but still merges spelling variants", () => {
  assert.equal(mergeFindings(empty, findings(["C", "C++", "C#"]), {}, prov).stats.added, 3);
  const same = mergeFindings(empty, findings(["Light Speed", "light-speed"]), {}, prov).stats;
  assert.deepEqual([same.added, same.linked], [1, 1]);
});

test("graph search finds non-Latin propositions", () => {
  const { graph } = mergeFindings(empty, findings(["光速", "相对论", "Скорость света"]), {}, prov);
  assert.deepEqual(searchGraph(graph, "光速是什么").map((p) => p.name), ["光速"]);
  assert.deepEqual(searchGraph(graph, "скорость").map((p) => p.name), ["Скорость света"]);
});

test("notes chunking never drops text and respects the size cap", () => {
  const max = 30_000;
  const lines = Array.from({ length: 5000 }, (_, i) => `line ${i} with some text here`).join("\n");
  const unbroken = "x".repeat(70_000);
  const sentences = "intro\n\nmore\n\n" + "Sentence one. ".repeat(4000).trim();
  for (const text of [lines, unbroken, sentences, "short note"]) {
    const chunks = extraction.chunk(text, max);
    assert.ok(chunks.every((c) => c.length <= max), "chunk over the cap");
    // Separators may change (a break becomes "\n\n" or " "), but no content is lost.
    assert.equal(chunks.join("").replace(/\s+/g, ""), text.replace(/\s+/g, ""));
  }
  assert.equal(extraction.chunk(lines, max).join("\n"), lines);
  assert.ok(extraction.chunk(lines, max).length > 1);
});

test("engines refuse to start once the turn has been stopped", async () => {
  const stopped = new AbortController();
  stopped.abort();
  const req = { system: "", prompt: "", schema: {}, signal: stopped.signal };
  // The binaries don't exist: if either engine spawned, it would fail with ENOENT instead.
  const claude = engine.claudeCliEngine("/nonexistent/claude");
  await assert.rejects(claude(req), (e: Error) => e instanceof engine.EngineError && e.message === "Aborted");
  const settings: Settings = structuredClone(defaults.DEFAULT_SETTINGS);
  settings.provider = "gemini";
  settings.providers.gemini.path = "/nonexistent/gemini";
  await assert.rejects(providers.engineFor(settings)(req), (e: Error) => e instanceof engine.EngineError && e.message === "Aborted");
});

const props = (...names: string[]) => ({
  propositions: names.map((name, i) => ({ key: `p${i}`, name, statement: `${name} is a claim.` })),
  chains: [],
});

test("choosing the CLI's default effort survives a save and reload", () => {
  const cur = store.getSettings();
  const { teacher: _drop, ...effort } = cur.effort;
  store.saveSettings({ ...cur, effort });
  const reloaded = store.getSettings();
  assert.equal(reloaded.effort.teacher, undefined, "teacher effort came back");
  assert.equal(reloaded.effort.planner, defaults.DEFAULT_SETTINGS.effort.planner, "other roles keep their built-in effort");
  store.saveSettings({ ...reloaded, effort: { ...reloaded.effort, teacher: "high" } });
  assert.equal(store.getSettings().effort.teacher, "high");
});

test("a notes import that fails partway leaves nothing behind", async () => {
  store.saveSettings({ ...store.getSettings(), graphSemantic: false });
  const before = { props: store.getGraph().propositions.length, sources: store.listNotesSources().length };
  // Two chunks: the first extracts fine, the second fails.
  const text = `${"First part. ".repeat(3000)}\n\n${"Second part. ".repeat(3000)}`;
  extractorReplies = [async () => props("Partial claim"), async () => Promise.reject(new Error("extractor down"))];
  await assert.rejects(extraction.importNotes("Long notes", text), /extractor down/);
  assert.equal(store.getGraph().propositions.length, before.props, "partial propositions were kept");
  assert.equal(store.listNotesSources().length, before.sources, "a source record was left behind");
});

test("removing a source while its extraction runs keeps it out of the graph", async () => {
  store.saveSettings({ ...store.getSettings(), graphSemantic: false });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  extractorReplies = [async () => (await gate, props("Removed claim"))];
  const importing = extraction.importNotes("Short notes", "A short note about something.");
  // The source is listed as soon as the import starts, so it can be removed mid-flight.
  await new Promise((r) => setTimeout(r, 20));
  const source = store.listNotesSources().find((n) => n.name === "Short notes");
  assert.ok(source, "source not listed during import");
  extraction.removeGraphSource(`notes:${source.id}`);
  release();
  await importing;
  assert.ok(!store.getGraph().propositions.some((p) => p.name === "Removed claim"), "removed source was written back");
  assert.ok(!store.listNotesSources().some((n) => n.id === source.id));
});

test("public URL check allows domains starting with fc/fd and still blocks private IPv6", () => {
  for (const url of ["https://fda.gov/x", "https://fdic.gov", "https://fcc.gov", "https://www.fda.gov"]) assert.equal(research.isPublicUrl(url), true, url);
  for (const url of ["http://[fd00::1]/", "http://[fc00::1]/", "http://[fe80::1]/", "http://[::1]/", "http://localhost/"]) assert.equal(research.isPublicUrl(url), false, url);
});

test("malformed learner input is a 400, and an unknown type never starts a turn", () => {
  const bad: unknown[] = [
    { type: "message" , text: 5 },
    { type: "answer", eventId: "e1" },
    { type: "answer", eventId: "e1", answer: { selected: "0" } },
    { type: "message", text: "hi", attachmentIds: "abc" },
    { type: "bogus" },
    {},
    null,
  ];
  for (const b of bad)
    assert.throws(() => orch.parseLearnerInput(b), (e: Error) => e instanceof orch.InputError && e.status === 400, JSON.stringify(b));
  assert.deepEqual(orch.parseLearnerInput({ type: "message" }), { type: "message", text: "", thinking: undefined, attachmentIds: undefined });
  assert.throws(() => orch.validFiles("abc" as unknown as string[]), orch.InputError);
});

test("request bodies that are not JSON objects are rejected as 400", async () => {
  for (const raw of ["null", "[1]", "3", '"x"']) {
    const req = new Request("http://localhost/x", { method: "POST", body: raw, headers: { "content-type": "application/json" } });
    await assert.rejects(http.body(req), (e: Error) => e instanceof orch.InputError && e.status === 400, raw);
  }
});

test("bad ids are a 400, not a 500", () => {
  assert.throws(() => store.getSession("a.b"), (e: Error) => e instanceof orch.InputError && e.status === 400);
});

test("demo CSP comes before anything the model wrote, even with <header> or an early <script>", async () => {
  const { wrapDemoHtml } = await import("../src/core/sanitize");
  for (const html of ["<header>Title</header><p>x</p>", "<script>fetch('/x')</script><html><head></head><body></body></html>", "<!doctype html><html lang=en><head><title>t</title></head><body>hi</body></html>"]) {
    const out = wrapDemoHtml(html);
    const csp = out.indexOf("Content-Security-Policy");
    assert.ok(csp > 0 && csp < out.indexOf("<meta charset"), html);
    for (const tag of ["<header", "<script", "<title"]) if (out.includes(tag)) assert.ok(csp < out.indexOf(tag), `${tag} before CSP in ${html}`);
    assert.equal((out.match(/<!doctype/gi) ?? []).length, 1);
  }
});

test("model answers keep ML prose about 'the learner' and ordinary uppercase words", async () => {
  const { formatModelAnswer, splitRubric } = await import("../src/core/answer-format");
  const ml = "In online learning, the learner receives one example at a time. It updates after each one.";
  assert.equal(formatModelAnswer(ml), ml);
  assert.match(splitRubric("A is true. Accept it if the learner mentions both causes.").notes, /learner mentions/);
  for (const p of ["Turn the flag ON before you start.", "Set MIN and MAX to the limits."]) assert.equal(formatModelAnswer(p), p);
});

test("private addresses are recognised for the DNS check", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.16.0.1", "169.254.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) assert.equal(research.isPrivateAddress(ip), true, ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1111", "100.128.0.1"]) assert.equal(research.isPrivateAddress(ip), false, ip);
});

test("page fetches check every redirect hop before requesting it", async () => {
  const requested: string[] = [];
  research.setResearchFetch((async (input: string | URL | Request) => {
    const url = String(input);
    requested.push(url);
    if (url === "https://example.org/a") return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } });
    if (url === "https://example.org/b") return new Response(null, { status: 301, headers: { location: "/c" } });
    if (url === "https://example.org/c") return new Response("<p>Hello</p>", { headers: { "content-type": "text/html" } });
    return new Response("internal secret", { headers: { "content-type": "text/plain" } });
  }) as typeof fetch);
  try {
    assert.equal(await research.fetchPage("https://example.org/a"), null);
    assert.ok(!requested.some((u) => u.includes("127.0.0.1")), "the private redirect target was requested");
    assert.equal(await research.fetchPage("https://example.org/b"), "Hello");
  } finally {
    research.setResearchFetch(null);
  }
});

test("files over the budget are reported by id, and long text is capped with a note", async () => {
  const files = await import("../src/server/files");
  // Two 12 MB PDFs with the same name: only one fits the 22 MB request budget.
  const big = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(12 * 1024 * 1024, "a")]);
  const older = files.saveFile("scan.pdf", big);
  const newer = files.saveFile("scan.pdf", big);
  const { omitted } = files.fileBlocks([older.id, newer.id]);
  assert.deepEqual(omitted.map((o) => o.id), [older.id], "the older file should be the one left out");
  const long = files.saveFile("long.txt", Buffer.from("b".repeat(500_000)));
  const text = files.fileBlocks([long.id]).blocks.find((b) => b.type === "text" && b.text.startsWith("b"));
  assert.ok(text && text.type === "text" && text.text.length < 401_000 && /Truncated/.test(text.text));
});
