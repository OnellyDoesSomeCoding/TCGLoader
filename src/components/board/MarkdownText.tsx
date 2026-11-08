"use client";

import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

// GitHub-flavored Markdown (tables, ~~strike~~, task lists, bare links), and a new line is a new
// line, the way people type on a board.
const REMARK_PLUGINS = [remarkGfm, remarkBreaks];

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/**
 * Where `[ ]` or `[x]` sits in a task list item that starts at `offset` in `text`, or -1. The item
 * starts at its bullet or number; anything before that on the line (indent, `>`) is allowed.
 */
function taskMarkAt(text: string, offset: number): number {
  const match = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\]/.exec(text.slice(offset));
  return match ? offset + match[0].length - 2 : -1;
}

/** `text` with the task list item that starts at `offset` ticked or unticked, or null if there isn't one. */
export function toggleTask(text: string, offset: number): string | null {
  const at = taskMarkAt(text, offset);
  if (at === -1) return null;
  return text.slice(0, at) + (text[at] === " " ? "x" : " ") + text.slice(at + 1);
}

function components(onToggleTask?: (offset: number) => void): Components {
  return {
    // Links open in a new tab. Pressing one doesn't start dragging the text box, so the click lands.
    a: ({ href, title, children }) => (
      <a href={href} title={title} target="_blank" rel="noopener noreferrer nofollow" onPointerDown={stop} onDoubleClick={stop}>
        {children}
      </a>
    ),
    // Images aren't loaded from Markdown (add them to the board instead), but their text is kept.
    img: ({ alt }) => (alt ? <span className="md-img-alt">{alt}</span> : null),
    li: ({ node, className, children, ...rest }) => {
      const offset = node?.position?.start.offset;
      const task = onToggleTask && offset !== undefined && className?.includes("task-list-item");
      return (
        <li
          {...rest}
          className={className}
          onClick={
            task
              ? (e) => {
                  // Only this item's own box, not one in a list nested inside it.
                  const box = (e.target as Element).closest("[data-task-box]");
                  if (box && box.closest("li") === e.currentTarget) onToggleTask(offset);
                }
              : undefined
          }
        >
          {children}
        </li>
      );
    },
    // A task list box. Not an <input>, so ticking it doesn't leave focus in a form field, where it
    // would swallow the board's keyboard shortcuts.
    input: ({ type, checked }) =>
      type === "checkbox" ? (
        <span
          data-task-box
          role="checkbox"
          aria-checked={!!checked}
          className={`md-task-box${onToggleTask ? " md-task-box-live" : ""}`}
          onPointerDown={onToggleTask ? stop : undefined}
          onDoubleClick={onToggleTask ? stop : undefined}
        >
          {checked && (
            <svg viewBox="0 0 16 16" aria-hidden>
              <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
      ) : null,
  };
}

/**
 * A text box's text as Markdown. Raw HTML is dropped and unsafe link URLs are removed, since boards
 * are shared. Sizes are in em, so the whole box follows the font size.
 */
export const MarkdownText = memo(function MarkdownText({
  text,
  fontSize,
  color,
  onToggleTask,
  className = "",
}: {
  text: string;
  fontSize: number;
  color: string;
  // Ticks or unticks the task list item that starts at this offset in `text`. Left out, boxes can't be ticked.
  onToggleTask?: (offset: number) => void;
  className?: string;
}) {
  return (
    <div className={`md-text break-words p-1 ${className}`} style={{ fontSize, color }}>
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} skipHtml components={components(onToggleTask)}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
