import { describe, expect, it } from "vitest";
import { headerEditability } from "../src/editability.js";

describe("headerEditability", () => {
  it("blocks approved timecards", () => {
    const r = headerEditability("Approved", true);
    expect(r.canSave).toBe(false);
    expect(r.canDelete).toBe(false);
    expect(r.blockReason).toBe("approved");
  });

  it("blocks submitted timecards", () => {
    const r = headerEditability("Submitted", true);
    expect(r.canSave).toBe(false);
    expect(r.canDelete).toBe(false);
    expect(r.blockReason).toBe("submitted");
  });

  it("allows saved timecards", () => {
    const r = headerEditability("Saved", false);
    expect(r.canSave).toBe(true);
    expect(r.canSubmit).toBe(true);
    expect(r.canDelete).toBe(true);
  });

  it("allows rejected timecards to save but not delete", () => {
    const r = headerEditability("Rejected", false);
    expect(r.canSave).toBe(true);
    expect(r.canSubmit).toBe(false);
    expect(r.canDelete).toBe(false);
  });
});
