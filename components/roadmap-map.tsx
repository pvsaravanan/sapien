"use client";

import { useState } from "react";
import { nextLesson } from "@/src/core/roadmap";
import type { LessonProgress, Roadmap, RoadmapLesson } from "@/src/core/types";
import { Modal } from "./graph-panels";

const ACTION = { todo: "Start lesson", active: "Continue lesson", done: "Review lesson" } as const;
const STATE = { todo: "Not started", active: "In progress", done: "Done" } as const;

/** The roadmap drawn as a path: lessons down a central spine, their topics branching
 *  off alternate sides. Selecting a lesson shows it before anything is started. */
export function RoadmapMap({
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
  const [selected, setSelected] = useState<RoadmapLesson | null>(null);
  const next = nextLesson(roadmap, progress);
  const state = (id: string) => progress[id]?.state ?? "todo";
  const title = (id: string) => roadmap.lessons.find((l) => l.id === id)?.title ?? id;

  return (
    <div className="rm">
      <p className="rm-goal">{roadmap.goal}</p>
      <ol className="rm-path">
        {roadmap.lessons.map((l, i) => (
          <li key={l.id}>
            {l.stage && l.stage !== roadmap.lessons[i - 1]?.stage && <p className="rm-stage label">{l.stage}</p>}
            <div className="rm-row" data-side={i % 2 ? "left" : "right"}>
              <button type="button" className="rm-node ui" data-state={state(l.id)} data-next={next?.id === l.id} onClick={() => setSelected(l)}>
                <span className="rm-num num" aria-hidden>{state(l.id) === "done" ? "✓" : i + 1}</span>
                <span>{l.title}</span>
                <span className="sr-only">, {STATE[state(l.id)]}</span>
              </button>
              {!!l.topics?.length && (
                <ul className="rm-topics ui">
                  {l.topics.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>

      {selected && (
        <Modal title={`${STATE[state(selected.id)]}${selected.stage ? ` · ${selected.stage}` : ""}`} onClose={() => setSelected(null)}>
          <p className="card-name">{selected.title}</p>
          <p className="mt-2 text-[1rem]">{selected.goal}</p>
          {!!selected.topics?.length && <p className="ui muted mt-3 text-[0.86rem]">Covers: {selected.topics.join(" · ")}</p>}
          {!!selected.requires.length && <p className="ui faint mt-2 text-xs">Builds on: {selected.requires.map(title).join(", ")}</p>}
          <button className="btn btn-primary mt-5 w-full" onClick={() => onOpen(selected.id)} disabled={!!opening}>
            {opening === selected.id ? "Opening…" : ACTION[state(selected.id)]}
          </button>
        </Modal>
      )}
    </div>
  );
}
