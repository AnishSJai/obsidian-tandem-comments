import { afterEach, describe, expect, it, vi } from "vitest";
import { TFile } from "obsidian";
import { serializeDocument } from "../src/store";
import { UnreadExplorer } from "../src/unread-explorer";
import { UnreadReplies } from "../src/unread-replies";

vi.mock("obsidian", () => ({ Component: class { registerEvent() {} }, TFile: class {} }));

const deferredRead = () => {
  let finish!: (raw: string) => void;
  const promise = new Promise<string>(resolve => { finish = resolve; });
  return { promise, finish };
};

const note = (resolved = false) => {
  const thread = [
    { author: "OpenCode", ts: "2099-01-01T09:00:00Z", text: "First" },
    { author: "OpenCode", ts: "2099-01-01T10:00:00Z", text: "Second" },
  ];
  return { thread, raw: serializeDocument({ prose: "Note", comments: {
    topic: { anchor: { scope: "note", exact: "" }, status: resolved ? "resolved" : "open", thread },
  } }, false) };
};

const explorer = (cachedRead: () => Promise<string>) => {
  const file = Object.assign(new TFile(), { path: "Note.md", extension: "md" });
  const events = new Map<string, (file: TFile) => void>();
  const style = { textContent: "", remove: vi.fn() };
  let frame: (() => void) | undefined;
  vi.stubGlobal("window", {
    requestAnimationFrame: (cb: () => void) => { frame = cb; return 1; },
    cancelAnimationFrame: () => { frame = undefined; },
  });
  vi.stubGlobal("document", { head: { createEl: () => style } });
  vi.stubGlobal("CSS", { escape: (path: string) => path.replaceAll(".", "\\.") });
  const app = {
    vault: { cachedRead, getMarkdownFiles: () => [file], getFileByPath: () => file,
      on: (event: string, cb: (file: TFile) => void) => events.set(event, cb) },
    workspace: { on: vi.fn(), onLayoutReady: (cb: () => void) => cb(), iterateAllLeaves: vi.fn() },
  };
  const replies = new UnreadReplies({ loadLocalStorage: () => null, saveLocalStorage: vi.fn() },
    (readFile, keys) => index.markRead(readFile.path, keys));
  const index = new UnreadExplorer(app as never, replies, () => "Me");
  index.onload();
  const hasDot = () => {
    const paint = frame;
    frame = undefined;
    paint?.();
    return style.textContent.includes("[data-path=Note\\.md]");
  };
  return { file, replies, index, hasDot, modify: () => events.get("modify")!(file) };
};

afterEach(() => vi.unstubAllGlobals());

describe("explorer unread dots", () => {
  it("marks an unopened note until the last unread reply is read", async () => {
    const { raw, thread } = note();
    const h = explorer(async () => raw);
    await Promise.resolve();
    expect(h.hasDot()).toBe(true);
    const keys = h.replies.forThread(h.file, "topic", thread, "Me");
    h.replies.markRead(h.file, [keys.get(0)!]);
    expect(h.hasDot()).toBe(true);
    h.replies.markRead(h.file, [keys.get(1)!]);
    expect(h.hasDot()).toBe(false);
  });

  it("discards an older in-flight read if the thread is resolved during indexing", async () => {
    const old = deferredRead(), updated = deferredRead();
    const h = explorer(vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(updated.promise));
    h.modify();
    old.finish(note().raw);
    await old.promise;
    expect(h.hasDot()).toBe(false);
    updated.finish(note(true).raw);
    await updated.promise;
    expect(h.hasDot()).toBe(false);
  });

  it("ignores a pending read after unload", async () => {
    const pending = deferredRead();
    const h = explorer(() => pending.promise);
    h.index.onunload();
    pending.finish(note().raw);
    await pending.promise;
    expect(h.hasDot()).toBe(false);
  });
});
