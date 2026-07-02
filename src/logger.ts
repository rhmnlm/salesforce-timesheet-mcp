const SENSITIVE = /password|token|session|authorization|secret/i;

export function debug(message: string, meta?: Record<string, unknown>): void {
  if (process.env.SF_DEBUG !== "1") {
    return;
  }
  const safe = meta ? redactMeta(meta) : undefined;
  console.error(`[salesforce-timesheet-mcp] ${message}`, safe ?? "");
}

export function logError(message: string, err?: unknown): void {
  console.error(`[salesforce-timesheet-mcp] ${message}`, err instanceof Error ? err.message : err ?? "");
}

function redactMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE.test(k)) {
      out[k] = "[redacted]";
    } else {
      out[k] = v;
    }
  }
  return out;
}
