import { type App, Component, TFile } from "obsidian";
import { parseDocument } from "./store";
import type { UnreadReplies } from "./unread-replies";

export class UnreadExplorer extends Component {
  private readonly unread = new Map<TFile, { timestamps: Map<string, number>; latest: number }>();
  private readonly pending = new Set<TFile>();
  private readonly styles = new Map<Document, HTMLStyleElement>();
  private scanning = false;
  private active = false;
  private frame: number | null = null;

  constructor(
    private app: App,
    private replies: UnreadReplies,
    private currentAuthor: () => string,
    private onChange: () => void,
  ) {
    super();
  }

  onload(): void {
    this.active = true;
    const { vault, workspace } = this.app;
    this.registerEvent(vault.on("modify", file => {
      if (file instanceof TFile) this.queue(file);
    }));
    this.registerEvent(vault.on("delete", file => {
      if (file instanceof TFile) this.remove(file);
    }));
    this.registerEvent(vault.on("rename", file => {
      if (file instanceof TFile) this.queue(file);
      this.schedulePaint();
    }));
    this.registerEvent(workspace.on("window-open", win => this.attach(win.doc)));
    this.registerEvent(workspace.on("window-close", win => {
      this.styles.get(win.doc)?.remove();
      this.styles.delete(win.doc);
    }));
    workspace.onLayoutReady(() => {
      if (!this.active) return;
      this.attach(document);
      workspace.iterateAllLeaves(leaf => this.attach(leaf.view.containerEl.ownerDocument));
      this.registerEvent(vault.on("create", file => {
        if (file instanceof TFile) this.queue(file);
      }));
      this.rescan();
    });
  }

  onunload(): void {
    this.active = false;
    this.pending.clear();
    this.unread.clear();
    if (this.frame !== null) window.cancelAnimationFrame(this.frame);
    this.frame = null;
    for (const style of this.styles.values()) style.remove();
    this.styles.clear();
  }

  rescan(): void {
    if (!this.active) return;
    for (const file of this.app.vault.getMarkdownFiles()) this.pending.add(file);
    void this.scan();
  }

  inboxFiles(): TFile[] {
    return [...this.unread.entries()]
      .sort(([fileA, unreadA], [fileB, unreadB]) => unreadB.latest - unreadA.latest || fileA.path.localeCompare(fileB.path))
      .map(([file]) => file);
  }

  markRead(path: string, keys: ReadonlySet<string>): void {
    const file = this.app.vault.getFileByPath(path);
    if (!file) return;
    const remaining = this.unread.get(file);
    if (!remaining) return;
    let removedLatest = false;
    for (const key of keys) {
      if (remaining.timestamps.get(key) === remaining.latest) removedLatest = true;
      remaining.timestamps.delete(key);
    }
    if (removedLatest) this.setUnread(file, remaining.timestamps);
  }

  private queue(file: TFile): void {
    if (file.extension !== "md") {
      this.remove(file);
      return;
    }
    this.pending.add(file);
    void this.scan();
  }

  private remove(file: TFile): void {
    this.pending.delete(file);
    if (this.unread.delete(file)) this.schedulePaint();
  }

  private async scan(): Promise<void> {
    if (this.scanning) return;
    this.scanning = true;
    try {
      for (const file of this.pending) {
        this.pending.delete(file);
        try {
          const raw = await this.app.vault.cachedRead(file);
          // A newer edit may be queued, or the path may now belong to a different file.
          if (!this.active || this.pending.has(file)) continue;
          if (file.extension !== "md" || this.app.vault.getFileByPath(file.path) !== file) continue;
          this.index(file, raw);
        } catch (error) {
          if (this.active && this.app.vault.getFileByPath(file.path) === file) {
            console.warn("Tandem could not index unread replies", error);
          }
        }
      }
    } finally {
      this.scanning = false;
    }
  }

  private index(file: TFile, raw: string): void {
    const timestamps = new Map<string, number>();
    let author: string | undefined;
    for (const [id, comment] of Object.entries(parseDocument(raw).comments)) {
      if (comment?.status !== "open" || !Array.isArray(comment.thread)) continue;
      author ??= this.currentAuthor();
      for (const [index, key] of this.replies.forThread(file, id, comment.thread, author)) {
        timestamps.set(key, Date.parse(comment.thread[index].ts));
      }
    }
    this.setUnread(file, timestamps);
  }

  private setUnread(file: TFile, timestamps: Map<string, number>): void {
    const previous = this.unread.get(file)?.latest;
    let latest = -Infinity;
    for (const timestamp of timestamps.values()) latest = Math.max(latest, timestamp);
    if (timestamps.size) this.unread.set(file, { timestamps, latest });
    else this.unread.delete(file);
    if (previous !== this.unread.get(file)?.latest) this.schedulePaint();
  }

  private attach(doc: Document): void {
    if (this.styles.has(doc)) return;
    this.styles.set(doc, doc.head.createEl("style"));
    this.schedulePaint();
  }

  private schedulePaint(): void {
    if (this.frame !== null || !this.active) return;
    this.frame = window.requestAnimationFrame(() => {
      this.frame = null;
      const rows = new Set<string>();
      for (const file of this.unread.keys()) {
        rows.add(`.nav-file-title[data-path=${CSS.escape(file.path)}]`);
        for (let folder = file.parent; folder && !folder.isRoot(); folder = folder.parent) {
          rows.add(`.nav-folder.is-collapsed > .nav-folder-title[data-path=${CSS.escape(folder.path)}]`);
        }
      }
      // Path selectors follow rows as the explorer creates, recycles, or collapses them.
      const css = rows.size ? `[data-type="file-explorer"] :is(${[...rows].join(",")})::after {
        content: "";
        content: "" / "Unread comments";
        display: inline-block;
        width: 6px;
        height: 6px;
        flex: none;
        align-self: center;
        margin-inline-start: 6px;
        border-radius: 50%;
        background: var(--interactive-accent);
        pointer-events: none;
      }` : "";
      for (const style of this.styles.values()) style.textContent = css;
      this.onChange();
    });
  }
}
