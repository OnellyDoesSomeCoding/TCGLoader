"use client";

import { useActionState, useState } from "react";
import { createBoard } from "@/app/actions/boards";
import { Icon, type IconName } from "@/components/board/Icon";
import type { BoardMode } from "@/lib/boards";

const MODES: { mode: BoardMode; icon: IconName; title: string; description: string }[] = [
  {
    mode: "boardgame",
    icon: "die",
    title: "Board game",
    description: "Everything: cards, piles, packs, hands, dice, counters and your backpack, plus drawing and images.",
  },
  {
    mode: "notes",
    icon: "pen",
    title: "Notes",
    description: "A clean whiteboard with just drawing tools and image and PDF uploads.",
  },
];

/** "+ New board" asks for a name and a mode, then creates the board and opens it. */
export function CreateBoardForm() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong"
      >
        + New board
      </button>
      {open && <CreateBoardDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function CreateBoardDialog({ onClose }: { onClose: () => void }) {
  const [state, action, pending] = useActionState(createBoard, undefined);
  const [mode, setMode] = useState<BoardMode>("boardgame");

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !pending) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) onClose();
      }}
    >
      <form
        action={action}
        role="dialog"
        aria-modal
        aria-labelledby="create-board-title"
        className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="create-board-title" className="text-lg font-semibold">
            New board
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100">
            <Icon name="close" />
          </button>
        </div>

        <label className="mb-1 block text-sm font-medium text-zinc-700" htmlFor="board-name">
          Name
        </label>
        <input
          id="board-name"
          name="name"
          placeholder="Untitled board"
          maxLength={80}
          autoFocus
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />

        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-medium text-zinc-700">Mode</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {MODES.map((m) => (
              <label
                key={m.mode}
                className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border-2 p-4 transition has-focus-visible:ring-2 has-focus-visible:ring-brand/30 ${
                  mode === m.mode ? "border-brand bg-brand/5" : "border-zinc-200 hover:border-zinc-300"
                }`}
              >
                <input
                  type="radio"
                  name="mode"
                  value={m.mode}
                  checked={mode === m.mode}
                  onChange={() => setMode(m.mode)}
                  className="sr-only"
                />
                <span className="flex items-center gap-2 font-semibold">
                  <span
                    className={`grid size-8 place-items-center rounded-lg ${mode === m.mode ? "bg-brand text-white" : "bg-zinc-100 text-zinc-700"}`}
                  >
                    <Icon name={m.icon} className="size-[18px]" />
                  </span>
                  {m.title}
                </span>
                <span className="text-sm text-zinc-500">{m.description}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {state?.error && <p className="mt-3 text-sm text-red-600">{state.error}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            disabled={pending}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong disabled:opacity-60"
          >
            {pending ? "Creating…" : "Create board"}
          </button>
        </div>
      </form>
    </div>
  );
}
