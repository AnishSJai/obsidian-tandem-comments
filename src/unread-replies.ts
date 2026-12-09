import type { App, TFile } from "obsidian";
import { isOpenCodeAuthor } from "./author";
import type { ThreadEntry } from "./types";

const RECEIPT_PREFIX = "tandem-comments:read-replies:";
const OTHER_AI_AUTHORS = /^(?:claude(?: code)?|codex|chatgpt)$/i;
type Note = Pick<TFile, "path">;

export class UnreadReplies {
  private readonly startedAt: number;
  private readonly receipts = new WeakMap<Note, Set<string>>();

  constructor(
    private storage: Pick<App, "loadLocalStorage" | "saveLocalStorage">,
    private onRead: (file: Note, keys: ReadonlySet<string>) => void,
  ) {
    const key = "tandem-comments:unread-since";
    const saved: unknown = storage.loadLocalStorage(key);
    this.startedAt = typeof saved === "number" && Number.isFinite(saved) ? saved : Date.now();
    if (saved !== this.startedAt) storage.saveLocalStorage(key, this.startedAt);
  }

  forThread(file: Note, id: string, thread: ThreadEntry[], currentAuthor: string): Map<number, string> {
    const unread = new Map<number, string>();
    const occurrences = new Map<string, number>();
    for (const [index, entry] of thread.entries()) {
      if (!entry || typeof entry.author !== "string") continue;
      if (entry.author === currentAuthor) {
        unread.clear();
        continue;
      }
      const isAssistant = isOpenCodeAuthor(entry.author) || OTHER_AI_AUTHORS.test(entry.author);
      const isNewAiReply = isAssistant && Date.parse(entry.ts) >= this.startedAt;
      if (!isNewAiReply) continue;

      // Editing preserves author and timestamp. Writers with second-precision clocks can repeat both.
      const identity = JSON.stringify([id, entry.author, entry.ts]);
      const occurrence = (occurrences.get(identity) ?? 0) + 1;
      occurrences.set(identity, occurrence);
      const key = `${identity}:${occurrence}`;
      if (!this.readKeys(file).has(key)) unread.set(index, key);
    }
    return unread;
  }

  markRead(file: Note, keys: Iterable<string>): void {
    const known = this.readKeys(file);
    const added = new Set(Array.from(keys).filter((key) => !known.has(key)));
    if (!added.size) return;
    const next = new Set([...known, ...added]);
    this.storage.saveLocalStorage(RECEIPT_PREFIX + file.path, [...next]);
    this.receipts.set(file, next);
    this.onRead(file, added);
  }

  rename(file: Note, oldPath: string): void {
    const saved: unknown = this.storage.loadLocalStorage(RECEIPT_PREFIX + oldPath);
    if (!Array.isArray(saved)) return;
    this.storage.saveLocalStorage(RECEIPT_PREFIX + file.path, saved);
    this.storage.saveLocalStorage(RECEIPT_PREFIX + oldPath, null);
  }

  forget(file: Note): void {
    this.receipts.delete(file);
    this.storage.saveLocalStorage(RECEIPT_PREFIX + file.path, null);
  }

  private readKeys(file: Note): Set<string> {
    let keys = this.receipts.get(file);
    if (!keys) {
      const saved: unknown = this.storage.loadLocalStorage(RECEIPT_PREFIX + file.path);
      keys = new Set(Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : []);
      this.receipts.set(file, keys);
    }
    return keys;
  }
}
