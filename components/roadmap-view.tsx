"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { nextLesson } from "@/src/core/roadmap";
import type { Attachment, LessonProgress, Roadmap, RoadmapChat, RoadmapMessage } from "@/src/core/types";
import { api } from "./api";
import { useLatestView, usePoll } from "./use-view";
import { FileChips, useAttachments } from "./attachments";
import { Modal } from "./graph-panels";
import { Markdown } from "./markdown";
import { MessageBox } from "./message-box";
import { RoadmapMap } from "./roadmap-map";
import { notifySidebar } from "./top-nav";

interface View {
  chat: RoadmapChat;
  progress: Record<string, LessonProgress>;
  running: boolean;
  live: string | null;
  files: Attachment[];
}

/** The roadmap chat: conversation on the left, the roadmap it builds on the right. */
export function RoadmapView({ id }: { id: string }) {
  const router = useRouter();
  const [view, track] = useLatestView<View>();
  /** From an action (send, open, delete); stays until the next action succeeds. */
  const [error, setError] = useState<string | null>(null);
  /** From loading/polling; cleared by the next successful load. */
  const [loadError, setLoadError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const postingRef = useRef(false);
  const [text, setText] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const attach = useAttachments();
  /** Null until chosen: a freshly taken ready-made roadmap opens on its map. */
  const [tab, setTab] = useState<"chat" | "map" | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastCount = useRef(0);

  const refresh = useCallback(async () => {
    try {
      await track(api<View>(`/api/roadmaps/${id}`));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const running = !!view?.running;
  usePoll(refresh, 500, running);

  // Follow new messages and streaming text, unless the learner has scrolled up.
  useEffect(() => {
    const n = view?.chat.messages.length ?? 0;
    const nearBottom = window.innerHeight + window.scrollY > document.body.scrollHeight - 400;
    if (n > lastCount.current || (view?.live && nearBottom)) bottomRef.current?.scrollIntoView({ behavior: lastCount.current ? "smooth" : "auto", block: "end" });
    lastCount.current = n;
  }, [view?.chat.messages.length, view?.live]);

  const post = async (input: unknown) => {
    // One request at a time: `running` only turns true once the POST returns, so a quick
    // double Enter or double click would otherwise send twice and get a 409.
    if (postingRef.current) return false;
    postingRef.current = true;
    setPosting(true);
    try {
      await track(api<View>(`/api/roadmaps/${id}/input`, { method: "POST", json: input }));
      setError(null);
      notifySidebar();
      return true;
    } catch (e) {
      setError((e as Error).message);
      refresh();
      return false;
    } finally {
      postingRef.current = false;
      setPosting(false);
    }
  };

  const send = async () => {
    if (running || posting || attach.uploading || (!text.trim() && !attach.ids.length)) return;
    if (await post({ type: "message", text, attachmentIds: attach.ids })) (setText(""), attach.clear());
  };

  const openLesson = async (lessonId: string) => {
    setOpening(lessonId);
    setError(null);
    try {
      const { sessionId } = await api<{ sessionId: string }>(`/api/roadmaps/${id}/lessons/${lessonId}`, { method: "POST" });
      notifySidebar();
      router.push(`/session/${sessionId}`);
    } catch (e) {
      setError((e as Error).message);
      setOpening(null);
      refresh();
    }
  };

  const remove = async () => {
    try {
      await api(`/api/roadmaps/${id}`, { method: "DELETE" });
      notifySidebar();
      router.push("/roadmap");
    } catch (e) {
      setError((e as Error).message);
      setConfirmDelete(false);
    }
  };

  if (!view) return <div className="ui muted container-x py-8 text-sm">{loadError ?? error ?? "Loading…"}</div>;
  const shownError = error ?? loadError;
  const { chat, progress, live, files } = view;
  const { roadmap } = chat;
  const done = roadmap ? roadmap.lessons.filter((l) => progress[l.id]?.state === "done").length : 0;
  const shown = roadmap ? (tab ?? (chat.presetId && chat.messages.length === 1 ? "map" : "chat")) : "chat";

  return (
    <div className="container-x">
      <header className="flex flex-wrap items-end gap-4 border-b py-8" style={{ borderColor: "var(--line)" }}>
        {/* full width on phones, so the buttons wrap below instead of squeezing the title */}
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
          <div className="label flex items-center gap-2.5">
            {running ? <span className="ring-spin" /> : <span className="ring-idle" />}
            Roadmap{roadmap ? ` · ${done} / ${roadmap.lessons.length} lessons done` : " · planning"}
          </div>
          <h1 className="title-serif mt-3 text-[3.1rem] leading-[0.95]" style={{ color: "var(--accent)" }}>{chat.title}</h1>
        </div>
        {roadmap && (
          <div className="seg" role="group" aria-label="View">
            <button data-on={shown === "chat"} aria-pressed={shown === "chat"} onClick={() => setTab("chat")}>Chat</button>
            <button data-on={shown === "map"} aria-pressed={shown === "map"} onClick={() => setTab("map")}>Map</button>
          </div>
        )}
        <Link href="/roadmap" className="pill-btn">All roadmaps</Link>
        <button className="pill-btn hover:!border-[var(--bad)] hover:!text-[var(--bad)]" onClick={() => setConfirmDelete(true)}>Delete</button>
      </header>

      {shown === "map" && roadmap && (
        <div className="py-8">
          {shownError && <p className="ui mb-4 text-xs" style={{ color: "var(--bad)" }}>{shownError}</p>}
          <RoadmapMap roadmap={roadmap} progress={progress} opening={opening} onOpen={openLesson} />
        </div>
      )}

      <div className={shown === "map" ? "hidden" : "grid gap-10 py-8 lg:grid-cols-[minmax(0,1fr)_380px]"}>
        <div className="flex min-w-0 flex-col gap-7">
          {chat.messages.map((m) => (
            <Message key={m.id} m={m} files={files} />
          ))}
          {running && (
            <div>
              {live && <Markdown>{live}</Markdown>}
              <div className="ui muted mt-2 flex items-center gap-2 text-xs">
                <span className="dot" />
                <span className="dot" style={{ animationDelay: "0.2s" }} />
                <span className="dot" style={{ animationDelay: "0.4s" }} />
                <span className="ml-1 uppercase tracking-[0.16em]">{live ? "writing" : "thinking"}</span>
                <button className="ml-3 underline" onClick={() => api(`/api/roadmaps/${id}/abort`, { method: "POST" }).then(refresh)}>stop</button>
              </div>
            </div>
          )}
          {(shownError || (!running && chat.lastError)) && (
            <div className="flex items-center gap-3 border px-4 py-3 text-sm" style={{ borderColor: "var(--bad)" }}>
              <span className="ui flex-1 text-xs" style={{ color: "var(--bad)" }}>{shownError ?? chat.lastError}</span>
              {!running && chat.lastError && <button className="btn" disabled={posting} onClick={() => post({ type: "retry" })}>Retry</button>}
            </div>
          )}
          <MessageBox value={text} onChange={setText} onSubmit={send} placeholder={roadmap ? "Ask for changes…" : "Reply to the guide…"} attach={attach} disabled={running || posting} />
          <div ref={bottomRef} />
        </div>

        <aside id="roadmap" className="scroll-mt-24 lg:sticky lg:top-24 lg:self-start">
          {roadmap ? (
            <RoadmapPanel roadmap={roadmap} progress={progress} opening={opening} onOpen={openLesson} />
          ) : (
            <div className="card-plain px-4 py-5">
              <p className="label-mute mb-2">No roadmap yet</p>
              <p className="text-[0.92rem]" style={{ color: "var(--ink-soft)" }}>
                It appears here once the guide knows enough. You can ask for a first draft at any point.
              </p>
            </div>
          )}
        </aside>
      </div>

      {confirmDelete && (
        <Modal title="Delete roadmap" onClose={() => setConfirmDelete(false)}>
          <p className="text-[1rem]">
            Delete <span className="font-semibold">{chat.title}</span> and this conversation? Lessons you started from it stay in your sessions. This
            can&apos;t be undone.
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button className="btn" onClick={() => setConfirmDelete(false)}>Cancel</button>
            <button className="btn" style={{ borderColor: "var(--bad)", color: "var(--bad)" }} onClick={remove}>Delete roadmap</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Message({ m, files }: { m: RoadmapMessage; files: Attachment[] }) {
  if (m.from === "learner")
    return (
      <div className="flex justify-end">
        <div className="max-w-[75%] border px-4 py-2.5" style={{ borderColor: "var(--line-strong)", background: "var(--panel)" }}>
          <div className="ui whitespace-pre-wrap text-[0.9rem] leading-relaxed">{m.text}</div>
          {m.attachments?.length ? <FileChips ids={m.attachments} files={files} /> : null}
        </div>
      </div>
    );
  return (
    <div>
      <Markdown>{m.text}</Markdown>
      {m.version && (
        <p className="label mt-2 text-[0.64rem]">{m.version === 1 ? "Roadmap drawn" : `Roadmap updated · v${m.version}`}</p>
      )}
    </div>
  );
}

function RoadmapPanel({
  roadmap,
  progress,
  opening,
  onOpen,
}: {
  roadmap: Roadmap;
  progress: Record<string, LessonProgress>;
  opening: string | null;
  onOpen: (lessonId: string) => void;
}) {
  const next = nextLesson(roadmap, progress);
  const title = (id: string) => roadmap.lessons.find((l) => l.id === id)?.title ?? id;
  return (
    <div className="card-lift">
      <div className="border-b px-4 py-3" style={{ borderColor: "var(--line-strong)" }}>
        <div className="flex justify-between gap-3">
          <span className="label">Your roadmap</span>
          <span className="label-muted text-[0.62rem]">v{roadmap.version}</span>
        </div>
        <p className="mt-2 text-[0.9rem] leading-[1.45]" style={{ color: "var(--ink-soft)" }}>{roadmap.goal}</p>
      </div>
      <ol className="scroll-thin max-h-[60vh] overflow-y-auto">
        {roadmap.lessons.map((l, i) => {
          const state = progress[l.id]?.state ?? "todo";
          const isNext = next?.id === l.id;
          const open = l.requires.filter((r) => progress[r]?.state !== "done");
          return (
            <li key={l.id} className="border-b px-4 py-3 last:border-b-0" style={{ borderColor: "var(--rule-soft)", background: isNext ? "var(--blue-tint)" : undefined }}>
              {l.stage && l.stage !== roadmap.lessons[i - 1]?.stage && <p className="label-mute mb-2">{l.stage}</p>}
              <div className="flex gap-3">
                <span className="num w-7 shrink-0 text-[1.5rem]" style={state === "done" ? { color: "var(--good)" } : undefined}>
                  {state === "done" ? "✓" : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="ui text-[0.92rem] font-semibold leading-[1.35]">{l.title}</p>
                  <p className="mt-1 text-[0.84rem] leading-[1.45]" style={{ color: "var(--ink-soft)" }}>{l.goal}</p>
                  {state === "todo" && open.length > 0 && <p className="faint mt-1 text-[0.74rem]">Builds on: {open.map(title).join(", ")}</p>}
                  <button className="btn-sm mt-2" data-primary={isNext} onClick={() => onOpen(l.id)} disabled={!!opening}>
                    {opening === l.id ? "Opening…" : state === "done" ? "Review lesson" : state === "active" ? "Continue lesson" : "Start lesson"}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
