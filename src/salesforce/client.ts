import type { SalesforceConfig } from "../config.js";
import { loadConfig } from "../config.js";
import { debug } from "../logger.js";
import { assertSalesforceId } from "./soql.js";
import { soapLogin, type SalesforceSession } from "./login.js";

let cached: SalesforceSession | null = null;
let cachedConfigKey: string | null = null;

function configKey(config: SalesforceConfig): string {
  return `${config.username}@${config.loginUrl}@${config.apiVersion}`;
}

function isExpired(session: SalesforceSession): boolean {
  const ttlMs = session.sessionSecondsValid * 1000;
  return Date.now() - session.obtainedAt > ttlMs - 60_000;
}

export async function getSession(forceRefresh = false): Promise<SalesforceSession> {
  const config = loadConfig();
  const key = configKey(config);

  if (
    !forceRefresh &&
    cached &&
    cachedConfigKey === key &&
    !isExpired(cached)
  ) {
    return cached;
  }

  cached = await soapLogin(config);
  cachedConfigKey = key;
  return cached;
}

export function clearSession(): void {
  cached = null;
  cachedConfigKey = null;
}

export interface QueryResult<T> {
  totalSize: number;
  done: boolean;
  records: T[];
}

export async function soql<T = Record<string, unknown>>(
  query: string,
): Promise<QueryResult<T>> {
  const config = loadConfig();
  return requestJson<QueryResult<T>>(`/services/data/v${config.apiVersion}/query/?q=${encodeURIComponent(query)}`);
}

export async function requestJson<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const config = loadConfig();
  let session = await getSession();

  const doFetch = async (s: SalesforceSession) => {
    const url = path.startsWith("http") ? path : `${s.instanceUrl}${path}`;
    debug(`${init?.method ?? "GET"} ${path}`);
    return fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${s.sessionId}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
  };

  let res = await doFetch(session);
  if (res.status === 401) {
    debug("Session expired, re-login");
    clearSession();
    session = await getSession(true);
    res = await doFetch(session);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let body: unknown = undefined;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!res.ok) {
    const msg = Array.isArray(body)
      ? (body as Array<{ message?: string }>).map((e) => e.message).join("; ")
      : typeof body === "object" && body && "message" in body
        ? String((body as { message: string }).message)
        : text.slice(0, 300);
    throw new Error(`Salesforce API ${res.status}: ${msg}`);
  }

  return body as T;
}

export async function createRecord(
  objectName: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const config = loadConfig();
  const result = await requestJson<{ id: string; success: boolean }>(
    `/services/data/v${config.apiVersion}/sobjects/${objectName}`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  if (!result?.id) {
    throw new Error(`Failed to create ${objectName}`);
  }
  return result.id;
}

export async function patchRecord(
  objectName: string,
  id: string,
  payload: Record<string, unknown>,
): Promise<void> {
  assertSalesforceId(id, "record Id");
  const config = loadConfig();
  await requestJson(
    `/services/data/v${config.apiVersion}/sobjects/${objectName}/${id}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

export async function deleteRecord(objectName: string, id: string): Promise<void> {
  assertSalesforceId(id, "record Id");
  const config = loadConfig();
  await requestJson(
    `/services/data/v${config.apiVersion}/sobjects/${objectName}/${id}`,
    { method: "DELETE" },
  );
}

export async function getRecord<T = Record<string, unknown>>(
  objectName: string,
  id: string,
  fields?: string[],
): Promise<T> {
  assertSalesforceId(id, "record Id");
  const config = loadConfig();
  const fieldQuery = fields?.length ? `?fields=${fields.join(",")}` : "";
  return requestJson<T>(
    `/services/data/v${config.apiVersion}/sobjects/${objectName}/${id}${fieldQuery}`,
  );
}

export async function getUserId(): Promise<string> {
  return (await getSession()).userId;
}

export async function getInstanceUrl(): Promise<string> {
  return (await getSession()).instanceUrl;
}
