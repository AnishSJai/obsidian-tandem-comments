import { describe, expect, it } from "vitest";
import { FALLBACK_AUTHOR, resolveAuthorName, sidebarAuthor } from "../src/author";

describe("resolveAuthorName", () => {
  it("prefers a non-empty override over the OS username", () => {
    expect(resolveAuthorName("Leon", "felix")).toBe("Leon");
  });

  it("trims the override", () => {
    expect(resolveAuthorName("  Leon  ", "felix")).toBe("Leon");
  });

  it("falls back to the OS username when the override is empty, blank, or unset", () => {
    expect(resolveAuthorName("", "felix")).toBe("felix");
    expect(resolveAuthorName("   ", "felix")).toBe("felix");
    expect(resolveAuthorName(null, "felix")).toBe("felix");
    expect(resolveAuthorName(undefined, "felix")).toBe("felix");
  });

  it("falls back to the generic default when neither override nor OS username is available", () => {
    expect(resolveAuthorName("", null)).toBe(FALLBACK_AUTHOR);
    expect(resolveAuthorName(null, null)).toBe(FALLBACK_AUTHOR);
  });
});

describe("sidebar author labels", () => {
  it("marks only the current author as the reader's own turn", () => {
    expect(sidebarAuthor("Reviewer", "Reviewer")).toEqual({ own: true, label: "You", colorName: "Reviewer" });
    expect(sidebarAuthor("You", "Reviewer")).toEqual({ own: false, label: "You", colorName: "You" });
  });

  it.each(["ses_123abc", "ses_456DEF", "opencode"])("groups %s under one OpenCode label and color", (author) => {
    expect(sidebarAuthor(author, "Reviewer")).toEqual({ own: false, label: "OpenCode", colorName: "OpenCode" });
  });

  it("keeps other contributors' names", () => {
    expect(sidebarAuthor("Sam", "Reviewer")).toEqual({ own: false, label: "Sam", colorName: "Sam" });
  });
});
