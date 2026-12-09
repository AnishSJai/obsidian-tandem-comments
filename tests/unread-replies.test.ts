import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnreadReplies } from "../src/unread-replies";

const startedAt = "2026-08-20T12:00:00Z";
const newReply = { author: "ses_AB12cd", ts: "2026-08-20T12:03:00Z", text: "Reply" };
const file = { path: "Review.md" };

const vaultStorage = () => {
  const values = new Map<string, unknown>();
  return {
    loadLocalStorage: (key: string) => values.get(key) ?? null,
    saveLocalStorage: (key: string, value: unknown) => {
      if (value === null) values.delete(key);
      else values.set(key, value);
    },
  };
};

describe("unread AI replies", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(startedAt)); });
  afterEach(() => { vi.useRealTimers(); });

  it("starts with existing history read and recognizes only new assistant entries", () => {
    const state = new UnreadReplies(vaultStorage(), vi.fn());
    const thread = [
      { ...newReply, ts: "2026-08-19T08:00:00Z" },
      { ...newReply, author: "Reviewer" },
      { ...newReply, author: "Codex Research Team" },
      { ...newReply, ts: "unknown" },
      newReply,
      { ...newReply, author: "Claude Code" },
    ];
    expect([...state.forThread(file, "a", thread, "Me").keys()]).toEqual([4, 5]);
  });

  it("remembers exactly which same-second reply was read across restarts and edits", () => {
    const storage = vaultStorage();
    const state = new UnreadReplies(storage, vi.fn());
    const thread = [newReply, { ...newReply, text: "Follow-up" }];
    const unread = state.forThread(file, "a", thread, "Me");
    state.markRead(file, [unread.get(1)!]);

    vi.setSystemTime(new Date("2026-08-21T00:00:00Z"));
    const reopened = new UnreadReplies(storage, vi.fn());
    expect([...reopened.forThread({ ...file }, "a", [newReply, { ...newReply, text: "Edited follow-up" }], "Me").keys()]).toEqual([0]);
    expect([...reopened.forThread(file, "b", thread, "Me").keys()]).toEqual([0, 1]);
    expect([...reopened.forThread({ path: "Second note.md" }, "a", thread, "Me").keys()]).toEqual([0, 1]);
  });

  it("counts only AI replies after the reader's own reply in thread order", () => {
    const state = new UnreadReplies(vaultStorage(), vi.fn());
    const thread = [newReply, { ...newReply, author: "Me" }, newReply, { ...newReply, author: "Teammate" }];
    expect([...state.forThread(file, "a", thread, "Me").keys()]).toEqual([2]);
  });

  it("preserves read status on rename and starts fresh after deletion", () => {
    const storage = vaultStorage();
    const state = new UnreadReplies(storage, vi.fn());
    state.markRead(file, state.forThread(file, "a", [newReply], "Me").values());
    const moved = { path: "Moved.md" };
    state.rename(moved, file.path);
    const reopened = new UnreadReplies(storage, vi.fn());
    expect(reopened.forThread(moved, "a", [newReply], "Me").size).toBe(0);
    reopened.forget(moved);
    expect(reopened.forThread({ ...moved }, "a", [newReply], "Me").size).toBe(1);
  });
});
