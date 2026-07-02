/** Statuses that allow time entry — orgs vary (Appnovation uses Scheduled, not Active). */
export const ASSIGNMENT_OPEN_STATUSES = ["Active", "Scheduled", "Tentative"] as const;

export function assignmentOpenStatusSoql(): string {
  const quoted = ASSIGNMENT_OPEN_STATUSES.map((s) => `'${s}'`).join(", ");
  return `pse__Status__c IN (${quoted})`;
}
