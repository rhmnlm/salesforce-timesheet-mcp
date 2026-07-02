export type BlockReason = "approved" | "submitted" | "locked";

export interface HeaderEditability {
  editable: boolean;
  canSave: boolean;
  canSubmit: boolean;
  blockReason?: BlockReason;
  message?: string;
}

export function headerEditability(
  status: string,
  submitted: boolean,
): HeaderEditability {
  if (status === "Approved") {
    return {
      editable: false,
      canSave: false,
      canSubmit: false,
      blockReason: "approved",
      message: "Timecard is approved and locked. Contact your admin to recall or adjust.",
    };
  }
  if (status === "Submitted" || submitted) {
    return {
      editable: false,
      canSave: false,
      canSubmit: false,
      blockReason: "submitted",
      message: "Timecard is submitted and locked until recalled.",
    };
  }
  return {
    editable: true,
    canSave: true,
    canSubmit: status === "Saved",
  };
}
