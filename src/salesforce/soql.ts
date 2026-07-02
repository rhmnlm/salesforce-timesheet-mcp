/** Salesforce record Id: 15- or 18-character alphanumeric. */
export const SF_ID_RE = /^[a-zA-Z0-9]{15,18}$/;

export function assertSalesforceId(id: string, label = "Id"): void {
  if (!SF_ID_RE.test(id)) {
    throw new Error(`Invalid Salesforce ${label}`);
  }
}

/** SOQL string literal with escaped single quotes. */
export function soqlStringLiteral(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/** Validated Salesforce Id as a SOQL string literal. */
export function soqlIdLiteral(id: string, label = "Id"): string {
  assertSalesforceId(id, label);
  return soqlStringLiteral(id);
}

/** ISO date (YYYY-MM-DD) as a quoted SOQL date literal. */
export function soqlDateLiteral(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new Error(`Invalid date "${isoDate}". Use YYYY-MM-DD.`);
  }
  return soqlStringLiteral(isoDate);
}
