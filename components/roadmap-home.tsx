"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PRESETS, type Preset } from "@/src/core/presets";
import { api } from "./api";
import { useAttachments } from "./attachments";
import { Modal } from "./graph-panels";
import { MessageBox } from "./message-box";
import { notifySidebar, relTime } from "./top-nav";

interface Row {
  id: string;
  title: string;
  goal?: string;
  updatedAt: string;
  presetId?: string;
  lessons: number;
  done: number;
}

const EXAMPLES = [
  "I want to understand how neural networks learn. I know basic algebra.",
  "Get me ready for a SQL interview in two weeks.",
  "Linear algebra, up to what eigenvectors are good for.",
];

/** Start a roadmap conversation, or return to one. */
export function RoadmapHome() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attach = useAttachments();
  const [preview, setPreview] = useState<Preset | null>(null);

  const take = async (presetId: string) => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/roadmaps", { method: "POST", json: { presetId } });
      notifySidebar();
      router.push(`/roadmap/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      setPreview(null);
    }
  };

  useEffect(() => {
    api<{ roadmaps: Row[] }>("/api/roadmaps").then((d) => setRows(d.roadmaps)).catch((e) => setError(e.message));
  }, []);

  const start = async () => {
    if (busy || attach.uploading || (!text.trim() && !attach.ids.length)) return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/roadmaps", { method: "POST", json: { text, attachmentIds: attach.ids } });
      notifySidebar();
      router.push(`/roadmap/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="container-x py-10">
      <h1 className="title-serif text-[3.1rem] leading-[0.95]" style={{ color: "var(--accent)" }}>Build a roadmap</h1>
      <p className="mt-3 mb-6 max-w-[64ch]" style={{ color: "var(--ink-soft)" }}>
        Say where you want to get to. Talk it through until the series of lessons looks right, then take them one at a time.
      </p>

      <div className="max-w-[760px] space-y-3">
        <MessageBox value={text} onChange={setText} onSubmit={start} placeholder="What do you want to be able to do? Attach a syllabus if you have one." attach={attach} disabled={busy} />
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((x) => (
            <button key={x} className="btn-sm !normal-case" onClick={() => setText(x)} disabled={busy}>{x}</button>
          ))}
        </div>
        {busy && <p className="ui faint text-xs">Opening the chat…</p>}
        {error && <p className="ui text-xs" style={{ color: "var(--bad)" }}>{error}</p>}
      </div>

      {!!rows?.length && (
        <section className="mt-12">
          <p className="label mb-4">Your roadmaps · {rows.length}</p>
          <div className="grid gap-[14px]" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
            {rows.map((r) => (
              <Link key={r.id} href={`/roadmap/${r.id}`} className="card flex min-h-[170px] flex-col px-4 pb-3.5 pt-4 transition-colors hover:border-[var(--blue)]">
                <span className="card-name mb-1.5">{r.title}</span>
                <span className="mb-3.5 block flex-1">
                  <span className="line-clamp-3 text-[0.92rem] leading-[1.4]" style={{ color: "var(--ink-soft)" }}>{r.goal ?? "Still being planned."}</span>
                </span>
                <span className="ui flex justify-between gap-2.5 text-[0.68rem] uppercase tracking-[0.1em]" style={{ color: "var(--ink-soft)" }}>
                  <span>{r.lessons ? `${r.done} / ${r.lessons} lessons` : "Draft"}</span>
                  <span className="faint">{relTime(r.updatedAt)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-12">
        <p className="label mb-1">Ready-made roadmaps</p>
        <p className="mb-6 text-[0.95rem]" style={{ color: "var(--ink-soft)" }}>Take one as it is, then tell the guide how to fit it to you.</p>
        {(["Roles", "Skills"] as const).map((group) => (
          <div key={group} className="mb-8">
            <p className="label-mute mb-3">{group}</p>
            <div className="grid gap-[14px]" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
              {PRESETS.filter((p) => p.group === group).map((p) => (
                <button key={p.id} className="card flex flex-col px-4 pb-3.5 pt-4 text-left transition-colors hover:border-[var(--blue)]" onClick={() => setPreview(p)}>
                  <span className="card-name mb-1.5">{p.title}</span>
                  <span className="mb-3.5 block flex-1 text-[0.92rem] leading-[1.4]" style={{ color: "var(--ink-soft)" }}>{p.goal}</span>
                  <span className="ui flex justify-between gap-2.5 text-[0.68rem] uppercase tracking-[0.1em]" style={{ color: "var(--ink-soft)" }}>
                    <span>{p.lessons.length} lessons</span>
                    {rows?.some((r) => r.presetId === p.id) && <span style={{ color: "var(--blue)" }}>Yours</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      {preview && (
        <Modal title={preview.title} onClose={() => setPreview(null)}>
          <p className="text-[1rem]">{preview.goal}</p>
          <p className="ui faint mt-2 text-xs">Assumes: {preview.assumes}</p>
          <ol className="mt-4">
            {preview.lessons.map((l, i) => (
              <li key={l.id}>
                {l.stage !== preview.lessons[i - 1]?.stage && <p className="label-mute mb-1 mt-3">{l.stage}</p>}
                <p className="ui flex gap-3 py-1 text-[0.9rem]">
                  <span className="num w-6 shrink-0 text-[1.1rem]">{i + 1}</span>
                  {l.title}
                </p>
              </li>
            ))}
          </ol>
          <button className="btn btn-primary mt-5 w-full" onClick={() => take(preview.id)} disabled={busy}>
            {busy ? "Opening…" : rows?.some((r) => r.presetId === preview.id) ? "Open yours" : "Use this roadmap"}
          </button>
        </Modal>
      )}
    </div>
  );
}
