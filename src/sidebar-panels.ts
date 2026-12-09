import type { TFile } from "obsidian";

let sidebarCount = 0;

export class SidebarPanels {
  readonly note: HTMLElement;
  private readonly inbox: HTMLElement;
  private readonly noteTab: HTMLButtonElement;
  private readonly inboxTab: HTMLButtonElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly rows = new Map<TFile, HTMLButtonElement>();

  constructor(root: HTMLElement, private files: () => TFile[], private openFile: (file: TFile) => void) {
    root.empty();
    root.addClass("tc-sidebar-shell");
    const tabs = root.createDiv({ cls: "tc-sidebar-tabs", attr: { role: "tablist", "aria-label": "Comments" } });
    const id = `tc-panel-${++sidebarCount}`;
    const addTab = (name: string, panel: string) => tabs.createEl("button", {
      text: name, attr: { type: "button", role: "tab", id: `${panel}-tab`, "aria-controls": panel },
    });
    const addPanel = (cls: string, panel: string) => root.createDiv({
      cls, attr: { role: "tabpanel", id: panel, "aria-labelledby": `${panel}-tab` },
    });
    this.noteTab = addTab("This note", `${id}-note`);
    this.inboxTab = addTab("Inbox", `${id}-inbox`);
    this.note = addPanel("tc-sidebar", `${id}-note`);
    this.inbox = addPanel("tc-inbox", `${id}-inbox`);
    this.list = this.inbox.createDiv({ cls: "tc-inbox-list" });
    this.empty = this.inbox.createDiv({ cls: "tc-empty", text: "No notes with unread replies." });
    this.noteTab.onclick = () => this.showNote();
    this.inboxTab.onclick = () => this.select(this.inboxTab);
    tabs.onkeydown = event => {
      let tab: HTMLButtonElement;
      if (event.key === "Home") tab = this.noteTab;
      else if (event.key === "End") tab = this.inboxTab;
      else if (event.key === "ArrowLeft" || event.key === "ArrowRight") tab = this.inbox.hidden ? this.inboxTab : this.noteTab;
      else return;
      event.preventDefault();
      this.select(tab);
      tab.focus();
    };
    this.showNote();
  }

  showNote(): void {
    const hadInboxFocus = this.inbox.contains(this.inbox.ownerDocument.activeElement);
    this.select(this.noteTab);
    if (hadInboxFocus) this.noteTab.focus({ preventScroll: true });
  }

  private select(selected: HTMLButtonElement): void {
    this.note.hidden = selected !== this.noteTab;
    this.inbox.hidden = selected !== this.inboxTab;
    for (const tab of [this.noteTab, this.inboxTab]) {
      tab.setAttr("aria-selected", String(tab === selected));
      tab.tabIndex = tab === selected ? 0 : -1;
    }
    this.refreshInbox();
  }

  refreshInbox(): void {
    if (this.inbox.hidden) return;
    const files = this.files();
    const wanted = new Set(files);
    const focused = this.list.querySelector<HTMLButtonElement>("button:focus");
    for (const [file, row] of this.rows) {
      if (!wanted.has(file)) {
        row.remove();
        this.rows.delete(file);
      }
    }
    let cursor = this.list.firstElementChild;
    for (const file of files) {
      let row = this.rows.get(file);
      if (!row) {
        row = this.list.ownerDocument.createElement("button");
        row.type = "button";
        row.className = "tc-inbox-file";
        row.onclick = () => this.openFile(file);
        this.rows.set(file, row);
      }
      if (row.title !== file.path) {
        row.title = file.path;
        row.empty();
        row.createSpan({ text: file.basename });
        row.createSpan({ cls: "tc-inbox-folder", text: file.parent?.isRoot() ? "Vault root" : file.parent?.path });
      }
      if (row === cursor) cursor = cursor.nextElementSibling;
      else this.list.insertBefore(row, cursor);
    }
    this.empty.hidden = files.length !== 0;
    if (focused && focused !== this.list.ownerDocument.activeElement) {
      const replacement = focused.isConnected ? focused : this.list.querySelector("button") ?? this.inboxTab;
      replacement.focus({ preventScroll: true });
    }
  }
}
