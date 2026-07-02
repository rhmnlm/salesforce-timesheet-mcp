#!/usr/bin/env node

// src/server.ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema
} from "@modelcontextprotocol/sdk/types.js";

// src/instructions.ts
var SERVER_INSTRUCTIONS = `You are using the Salesforce PSA (Certinia) timesheet MCP.

Use MCP tools only. Never call Salesforce SOAP, REST, or SOQL from the shell. If a tool errors or returns empty data, report the exact tool output to the user and stop.

Workflow:
1. Confirm week ending (Saturday YYYY-MM-DD). PSA weeks are Sunday\u2013Saturday.
2. get_timecard(weekEnding) \u2014 check editable, canSave, assignmentId, projectId, existing task rows.
3. If header exists and canSave is false (Approved/Submitted) \u2014 STOP. Tell the user the week is locked.
4. list_assignments \u2014 pick assignment for new weeks; skip if get_timecard already has assignmentId.
5. list_tasks(assignmentId) \u2014 user picks task(s).
6. save_timecard \u2014 notes on header, hours on tasks. Never submits.
7. submit_timecard ONLY if user explicitly asks, after get_submit_summary and user confirmation.

Before saving, confirm with the user: week ending, assignment, task(s), hours per day, notes per day (header only).

Never call save_timecard on Approved or Submitted timecards (get_timecard.canSave will be false).
Never call submit_timecard unless the user explicitly asks to submit.
Before submit_timecard: present get_submit_summary to the user and wait for explicit approval.
submit_timecard requires confirmed: true only after that summary is approved.`;

// src/logger.ts
var SENSITIVE = /password|token|session|authorization|secret/i;
function debug(message, meta) {
  if (process.env.SF_DEBUG !== "1") {
    return;
  }
  const safe = meta ? redactMeta(meta) : void 0;
  console.error(`[salesforce-timesheet-mcp] ${message}`, safe ?? "");
}
function logError(message, err) {
  console.error(`[salesforce-timesheet-mcp] ${message}`, err instanceof Error ? err.message : err ?? "");
}
function redactMeta(meta) {
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE.test(k)) {
      out[k] = "[redacted]";
    } else {
      out[k] = v;
    }
  }
  return out;
}

// src/days.ts
var DAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday"
];
var DAY_HOUR_FIELDS = {
  sunday: "pse__Sunday_Hours__c",
  monday: "pse__Monday_Hours__c",
  tuesday: "pse__Tuesday_Hours__c",
  wednesday: "pse__Wednesday_Hours__c",
  thursday: "pse__Thursday_Hours__c",
  friday: "pse__Friday_Hours__c",
  saturday: "pse__Saturday_Hours__c"
};
var DAY_NOTE_FIELDS = {
  monday: "pse__Monday_Notes__c",
  tuesday: "pse__Tuesday_Notes__c",
  wednesday: "pse__Wednesday_Notes__c",
  thursday: "pse__Thursday_Notes__c",
  friday: "pse__Friday_Notes__c"
};
function hoursToSalesforceFields(hours) {
  const out = {};
  for (const day of DAYS) {
    if (hours[day] !== void 0) {
      out[DAY_HOUR_FIELDS[day]] = hours[day] ?? 0;
    }
  }
  return out;
}
function notesToSalesforceFields(notes) {
  const out = {};
  for (const [day, field] of Object.entries(DAY_NOTE_FIELDS)) {
    const value = notes[day];
    if (value !== void 0) {
      out[field] = value;
    }
  }
  return out;
}
function zeroHourFields() {
  return hoursToSalesforceFields({
    sunday: 0,
    monday: 0,
    tuesday: 0,
    wednesday: 0,
    thursday: 0,
    friday: 0,
    saturday: 0
  });
}
function parseSalesforceHours(record) {
  const hours = {};
  for (const day of DAYS) {
    const value = record[DAY_HOUR_FIELDS[day]];
    if (typeof value === "number") {
      hours[day] = value;
    }
  }
  return hours;
}

// src/editability.ts
function headerEditability(status, submitted) {
  if (status === "Approved") {
    return {
      editable: false,
      canSave: false,
      canSubmit: false,
      blockReason: "approved",
      message: "Timecard is approved and locked. Contact your admin to recall or adjust."
    };
  }
  if (status === "Submitted" || submitted) {
    return {
      editable: false,
      canSave: false,
      canSubmit: false,
      blockReason: "submitted",
      message: "Timecard is submitted and locked until recalled."
    };
  }
  return {
    editable: true,
    canSave: true,
    canSubmit: status === "Saved"
  };
}

// src/week.ts
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
var WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function assertWeekEndingSaturday(isoDate) {
  if (!DATE_RE.test(isoDate)) {
    throw new Error(`Invalid date "${isoDate}". Use YYYY-MM-DD.`);
  }
  const d = parseIsoDate(isoDate);
  const weekday = d.getUTCDay();
  if (weekday !== 6) {
    const dayName = WEEKDAY_NAMES[weekday];
    const previousSaturday = suggestPreviousSaturday(isoDate);
    throw new Error(
      `weekEnding must be a Saturday. Got ${isoDate} (${dayName}). PSA weeks are Sunday\u2013Saturday; try weekEnding: "${previousSaturday}".`
    );
  }
}
function suggestPreviousSaturday(isoDate) {
  const d = parseIsoDate(isoDate);
  const weekday = d.getUTCDay();
  const daysBack = weekday === 6 ? 0 : weekday === 0 ? 1 : weekday + 1;
  d.setUTCDate(d.getUTCDate() - daysBack);
  return formatIsoDate(d);
}
function weekRangeFromEnding(weekEnding) {
  assertWeekEndingSaturday(weekEnding);
  const end = parseIsoDate(weekEnding);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);
  return {
    startDate: formatIsoDate(start),
    endDate: weekEnding
  };
}
function parseIsoDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function formatIsoDate(d) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function sumHoursByDay(rows, fieldByDay) {
  const totals = {};
  for (const field of Object.values(fieldByDay)) {
    totals[field] = 0;
  }
  for (const row of rows) {
    for (const field of Object.values(fieldByDay)) {
      totals[field] += row[field] ?? 0;
    }
  }
  return totals;
}

// src/sync-header-hours.ts
function buildHeaderHourPatch(rows) {
  const normalized = rows.map((row) => {
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = v ?? 0;
    }
    return out;
  });
  return sumHoursByDay(normalized, DAY_HOUR_FIELDS);
}
function totalFromHeaderPatch(patch) {
  return Object.values(patch).reduce((a, b) => a + b, 0);
}

// src/salesforce/assignments.ts
var ASSIGNMENT_OPEN_STATUSES = ["Active", "Scheduled", "Tentative"];
function assignmentOpenStatusSoql() {
  const quoted = ASSIGNMENT_OPEN_STATUSES.map((s) => `'${s}'`).join(", ");
  return `pse__Status__c IN (${quoted})`;
}

// src/config.ts
function loadConfig() {
  const username = process.env.SF_USERNAME;
  const password = process.env.SF_PASSWORD;
  const securityToken = process.env.SF_SECURITY_TOKEN;
  if (!username || !password || !securityToken) {
    throw new Error(
      "Missing Salesforce credentials. Set SF_USERNAME, SF_PASSWORD, and SF_SECURITY_TOKEN environment variables."
    );
  }
  const sandbox = process.env.SF_SANDBOX === "1" || process.env.SF_SANDBOX === "true";
  const apiVersion = process.env.SF_API_VERSION ?? "60.0";
  const loginHost = sandbox ? "test.salesforce.com" : "login.salesforce.com";
  return {
    username,
    password,
    securityToken,
    apiVersion,
    loginUrl: process.env.SF_LOGIN_URL ?? `https://${loginHost}/services/Soap/u/${apiVersion}`
  };
}

// src/salesforce/login.ts
async function soapLogin(config) {
  const body = `<?xml version="1.0" encoding="utf-8" ?>
<env:Envelope xmlns:env="http://schemas.xmlsoap.org/soap/envelope/">
  <env:Body>
    <n1:login xmlns:n1="urn:partner.soap.sforce.com">
      <n1:username>${escapeXml(config.username)}</n1:username>
      <n1:password>${escapeXml(config.password + config.securityToken)}</n1:password>
    </n1:login>
  </env:Body>
</env:Envelope>`;
  debug("SOAP login", { username: config.username, loginUrl: config.loginUrl });
  const res = await fetch(config.loginUrl, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=UTF-8",
      SOAPAction: "login"
    },
    body
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Salesforce login failed (${res.status}): ${extractSoapFault(text)}`);
  }
  const sessionId = extractTag(text, "sessionId");
  const serverUrl = extractTag(text, "serverUrl");
  const userId = extractTag(text, "userId");
  const sessionSecondsValid = Number(extractTag(text, "sessionSecondsValid") || "43200");
  if (!sessionId || !serverUrl || !userId) {
    throw new Error("Salesforce login response missing sessionId, serverUrl, or userId");
  }
  const instanceUrl = new URL(serverUrl).origin;
  return {
    sessionId,
    instanceUrl,
    userId,
    sessionSecondsValid,
    obtainedAt: Date.now()
  };
}
function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function extractTag(xml, tag) {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}>([^<]*)</(?:[\\w-]+:)?${tag}>`);
  return re.exec(xml)?.[1];
}
function extractSoapFault(xml) {
  return extractTag(xml, "faultstring") ?? xml.slice(0, 200);
}

// src/salesforce/client.ts
var cached = null;
var cachedConfigKey = null;
function configKey(config) {
  return `${config.username}@${config.loginUrl}@${config.apiVersion}`;
}
function isExpired(session) {
  const ttlMs = session.sessionSecondsValid * 1e3;
  return Date.now() - session.obtainedAt > ttlMs - 6e4;
}
async function getSession(forceRefresh = false) {
  const config = loadConfig();
  const key = configKey(config);
  if (!forceRefresh && cached && cachedConfigKey === key && !isExpired(cached)) {
    return cached;
  }
  cached = await soapLogin(config);
  cachedConfigKey = key;
  return cached;
}
function clearSession() {
  cached = null;
  cachedConfigKey = null;
}
async function soql(query) {
  const config = loadConfig();
  return requestJson(`/services/data/v${config.apiVersion}/query/?q=${encodeURIComponent(query)}`);
}
async function requestJson(path, init) {
  const config = loadConfig();
  let session = await getSession();
  const doFetch = async (s) => {
    const url = path.startsWith("http") ? path : `${s.instanceUrl}${path}`;
    debug(`${init?.method ?? "GET"} ${path}`);
    return fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${s.sessionId}`,
        "Content-Type": "application/json",
        ...init?.headers
      }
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
    return void 0;
  }
  const text = await res.text();
  let body = void 0;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    const msg = Array.isArray(body) ? body.map((e) => e.message).join("; ") : typeof body === "object" && body && "message" in body ? String(body.message) : text.slice(0, 300);
    throw new Error(`Salesforce API ${res.status}: ${msg}`);
  }
  return body;
}
async function createRecord(objectName, payload) {
  const config = loadConfig();
  const result = await requestJson(
    `/services/data/v${config.apiVersion}/sobjects/${objectName}`,
    { method: "POST", body: JSON.stringify(payload) }
  );
  if (!result?.id) {
    throw new Error(`Failed to create ${objectName}`);
  }
  return result.id;
}
async function patchRecord(objectName, id, payload) {
  const config = loadConfig();
  await requestJson(
    `/services/data/v${config.apiVersion}/sobjects/${objectName}/${id}`,
    { method: "PATCH", body: JSON.stringify(payload) }
  );
}
async function getRecord(objectName, id, fields) {
  const config = loadConfig();
  const fieldQuery = fields?.length ? `?fields=${fields.join(",")}` : "";
  return requestJson(
    `/services/data/v${config.apiVersion}/sobjects/${objectName}/${id}${fieldQuery}`
  );
}
async function getUserId() {
  return (await getSession()).userId;
}

// src/salesforce/timecard.ts
var TimecardBlockedError = class extends Error {
  constructor(message, details) {
    super(message);
    this.details = details;
    this.name = "TimecardBlockedError";
  }
  details;
};
async function getResourceContactId() {
  const userId = await getUserId();
  const result = await soql(
    `SELECT Id FROM Contact WHERE pse__Salesforce_User__c='${userId}' LIMIT 1`
  );
  if (!result.records.length) {
    throw new Error(`No PSA resource Contact found for user ${userId}`);
  }
  return result.records[0].Id;
}
async function listAssignments() {
  const resourceId = await getResourceContactId();
  const statusFilter = assignmentOpenStatusSoql();
  const open = await soql(
    `SELECT Id,Name,pse__Project__c,pse__Project__r.Name,pse__Status__c FROM pse__Assignment__c WHERE pse__Resource__c='${resourceId}' AND ${statusFilter} ORDER BY pse__Project__r.Name`
  );
  const all = await soql(
    `SELECT Id,pse__Status__c FROM pse__Assignment__c WHERE pse__Resource__c='${resourceId}'`
  );
  const statusesSeen = [...new Set(all.records.map((r) => r.pse__Status__c).filter(Boolean))];
  return {
    assignments: open.records,
    diagnostics: {
      resourceContactId: resourceId,
      openAssignmentCount: open.records.length,
      allAssignmentCount: all.records.length,
      statusesSeen
    }
  };
}
async function listTasks(assignmentId) {
  const result = await soql(
    `SELECT Id,Name,pse__Project_Task__c,pse__Project_Task__r.Name FROM pse__Project_Task_Assignment__c WHERE pse__Assignment__c='${assignmentId}' ORDER BY pse__Project_Task__r.Name`
  );
  return result.records;
}
function enrichHeader(header) {
  const edit = headerEditability(header.pse__Status__c, header.pse__Submitted__c);
  return {
    id: header.Id,
    name: header.Name,
    startDate: header.pse__Start_Date__c,
    endDate: header.pse__End_Date__c,
    status: header.pse__Status__c,
    submitted: header.pse__Submitted__c,
    assignmentId: header.pse__Assignment__c,
    projectId: header.pse__Project__c,
    assignmentName: header.pse__Assignment__r?.Name,
    projectName: header.pse__Project__r?.Name,
    totalHours: header.pse__Total_Hours__c,
    projectTaskHours: header.pse__Project_Task_Hours__c,
    notesByDay: {
      monday: header.pse__Monday_Notes__c,
      tuesday: header.pse__Tuesday_Notes__c,
      wednesday: header.pse__Wednesday_Notes__c,
      thursday: header.pse__Thursday_Notes__c,
      friday: header.pse__Friday_Notes__c
    },
    editable: edit.editable,
    canSave: edit.canSave,
    canSubmit: edit.canSubmit,
    blockReason: edit.blockReason,
    blockMessage: edit.message
  };
}
async function getTimecardByWeekEnding(weekEnding) {
  const userId = await getUserId();
  const headers = await soql(
    `SELECT Id,Name,pse__Start_Date__c,pse__End_Date__c,pse__Status__c,pse__Submitted__c,pse__Assignment__c,pse__Project__c,pse__Assignment__r.Name,pse__Project__r.Name,pse__Total_Hours__c,pse__Project_Task_Hours__c,pse__Monday_Notes__c,pse__Tuesday_Notes__c,pse__Wednesday_Notes__c,pse__Thursday_Notes__c,pse__Friday_Notes__c FROM pse__Timecard_Header__c WHERE OwnerId='${userId}' AND pse__End_Date__c=${weekEnding}`
  );
  const raw = headers.records[0] ?? null;
  if (!raw) {
    return { header: null, taskTimes: [] };
  }
  const tasks = await soql(
    `SELECT Id,pse__Project_Task__c,pse__Project_Task__r.Name,pse__Project_Task_Assignment__c,pse__Sunday_Hours__c,pse__Monday_Hours__c,pse__Tuesday_Hours__c,pse__Wednesday_Hours__c,pse__Thursday_Hours__c,pse__Friday_Hours__c,pse__Saturday_Hours__c FROM pse__Task_Time__c WHERE pse__Timecard__c='${raw.Id}'`
  );
  return {
    header: enrichHeader(raw),
    taskTimes: tasks.records.map((t) => ({
      id: t.Id,
      projectTaskId: t.pse__Project_Task__c,
      projectTaskName: t.pse__Project_Task__r?.Name,
      projectTaskAssignmentId: t.pse__Project_Task_Assignment__c,
      hoursByDay: parseSalesforceHours(t)
    }))
  };
}
async function assertHeaderCanSave(headerId) {
  const header = await getRecord("pse__Timecard_Header__c", headerId, ["pse__Status__c", "pse__Submitted__c"]);
  const edit = headerEditability(header.pse__Status__c, header.pse__Submitted__c);
  if (!edit.canSave) {
    throw new TimecardBlockedError(edit.message ?? "Timecard cannot be saved", {
      blocked: true,
      reason: edit.blockReason,
      headerId,
      status: header.pse__Status__c,
      message: edit.message
    });
  }
}
async function saveTimecard(input) {
  const { startDate } = weekRangeFromEnding(input.weekEnding);
  const resourceId = await getResourceContactId();
  let headerId = input.headerId;
  if (headerId) {
    await assertHeaderCanSave(headerId);
  } else {
    if (!input.assignmentId || !input.projectId) {
      const { assignments, diagnostics } = await listAssignments();
      throw new Error(
        `Cannot create timecard: assignmentId and projectId are required. list_assignments returned ${assignments.length} open assignment(s) (statuses in org: ${diagnostics.statusesSeen.join(", ") || "none"}).`
      );
    }
  }
  if (!headerId) {
    const assignmentId = input.assignmentId;
    const projectId = input.projectId;
    const { endDate } = weekRangeFromEnding(input.weekEnding);
    headerId = await createRecord("pse__Timecard_Header__c", {
      pse__Start_Date__c: startDate,
      pse__End_Date__c: endDate,
      pse__Resource__c: resourceId,
      pse__Project__c: projectId,
      pse__Assignment__c: assignmentId,
      pse__Status__c: "Saved",
      ...zeroHourFields(),
      ...input.notesByDay ? notesToSalesforceFields(input.notesByDay) : {}
    });
  } else if (input.notesByDay) {
    await patchRecord("pse__Timecard_Header__c", headerId, notesToSalesforceFields(input.notesByDay));
  }
  const taskTimeIds = [];
  for (const task of input.tasks) {
    const payload = {
      pse__Timecard__c: headerId,
      pse__Project_Task__c: task.projectTaskId,
      ...task.projectTaskAssignmentId ? { pse__Project_Task_Assignment__c: task.projectTaskAssignmentId } : {},
      pse__Start_Date__c: startDate,
      ...hoursToSalesforceFields(task.hoursByDay)
    };
    if (task.taskTimeId) {
      await patchRecord("pse__Task_Time__c", task.taskTimeId, hoursToSalesforceFields(task.hoursByDay));
      taskTimeIds.push(task.taskTimeId);
    } else {
      const id = await createRecord("pse__Task_Time__c", payload);
      taskTimeIds.push(id);
    }
  }
  const syncedHeaderHours = await syncHeaderHours(headerId);
  return {
    headerId,
    taskTimeIds,
    syncedHeaderHours,
    totalHours: totalFromHeaderPatch(syncedHeaderHours)
  };
}
async function syncHeaderHours(headerId) {
  const tasks = await soql(
    `SELECT pse__Sunday_Hours__c,pse__Monday_Hours__c,pse__Tuesday_Hours__c,pse__Wednesday_Hours__c,pse__Thursday_Hours__c,pse__Friday_Hours__c,pse__Saturday_Hours__c FROM pse__Task_Time__c WHERE pse__Timecard__c='${headerId}'`
  );
  const patch = buildHeaderHourPatch(tasks.records);
  await patchRecord("pse__Timecard_Header__c", headerId, patch);
  return patch;
}
async function submitTimecard(headerId) {
  const header = await getRecord("pse__Timecard_Header__c", headerId, [
    "pse__Status__c",
    "pse__Submitted__c"
  ]);
  if (header.pse__Submitted__c || header.pse__Status__c === "Submitted") {
    throw new Error("Timecard is already submitted");
  }
  if (header.pse__Status__c === "Approved") {
    throw new Error("Timecard is already approved and cannot be submitted");
  }
  await patchRecord("pse__Timecard_Header__c", headerId, { pse__Status__c: "Submitted" });
}
async function buildSubmitSummary(headerId) {
  const header = await getRecord(
    "pse__Timecard_Header__c",
    headerId,
    [
      "Name",
      "pse__Start_Date__c",
      "pse__End_Date__c",
      "pse__Status__c",
      "pse__Total_Hours__c",
      "pse__Project_Task_Hours__c",
      "pse__Monday_Notes__c",
      "pse__Tuesday_Notes__c",
      "pse__Wednesday_Notes__c",
      "pse__Thursday_Notes__c",
      "pse__Friday_Notes__c"
    ]
  );
  const tasks = await soql(
    `SELECT Id,pse__Project_Task__r.Name,pse__Sunday_Hours__c,pse__Monday_Hours__c,pse__Tuesday_Hours__c,pse__Wednesday_Hours__c,pse__Thursday_Hours__c,pse__Friday_Hours__c,pse__Saturday_Hours__c FROM pse__Task_Time__c WHERE pse__Timecard__c='${headerId}'`
  );
  return {
    header: {
      id: header.Id,
      name: header.Name,
      startDate: header.pse__Start_Date__c,
      endDate: header.pse__End_Date__c,
      status: header.pse__Status__c,
      totalHours: header.pse__Total_Hours__c,
      projectTaskHours: header.pse__Project_Task_Hours__c,
      notesByDay: {
        monday: header.pse__Monday_Notes__c,
        tuesday: header.pse__Tuesday_Notes__c,
        wednesday: header.pse__Wednesday_Notes__c,
        thursday: header.pse__Thursday_Notes__c,
        friday: header.pse__Friday_Notes__c
      }
    },
    tasks: tasks.records.map((t) => ({
      id: t.Id,
      name: t.pse__Project_Task__r?.Name,
      hoursByDay: parseSalesforceHours(t)
    }))
  };
}

// src/tools/schemas.ts
import { z } from "zod";
var dayHoursSchema = z.object({
  sunday: z.number().min(0).optional(),
  monday: z.number().min(0).optional(),
  tuesday: z.number().min(0).optional(),
  wednesday: z.number().min(0).optional(),
  thursday: z.number().min(0).optional(),
  friday: z.number().min(0).optional(),
  saturday: z.number().min(0).optional()
}).strict();
var dayNotesSchema = z.object({
  monday: z.string().optional(),
  tuesday: z.string().optional(),
  wednesday: z.string().optional(),
  thursday: z.string().optional(),
  friday: z.string().optional()
}).strict();
var listTasksSchema = z.object({
  assignmentId: z.string().min(15).describe("pse__Assignment__c Id")
});
var getTimecardSchema = z.object({
  weekEnding: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Week ending Saturday date (YYYY-MM-DD)")
});
var taskEntrySchema = z.object({
  projectTaskId: z.string().min(15).describe("pse__Project_Task__c Id"),
  projectTaskAssignmentId: z.string().min(15).optional().describe("pse__Project_Task_Assignment__c Id"),
  taskTimeId: z.string().min(15).optional().describe("Existing pse__Task_Time__c Id when updating"),
  hoursByDay: dayHoursSchema.describe("Hours on the task row per day")
});
var saveTimecardSchema = z.object({
  weekEnding: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Week ending Saturday date (YYYY-MM-DD)"),
  assignmentId: z.string().min(15).optional().describe("Required when creating; omit when updating with headerId"),
  projectId: z.string().min(15).optional().describe("Required when creating; omit when updating with headerId"),
  headerId: z.string().min(15).optional().describe("Existing header Id to update; omit to create"),
  notesByDay: dayNotesSchema.optional().describe("Notes on the main/header row only (Mon\u2013Fri)"),
  tasks: z.array(taskEntrySchema).min(1).describe("One or more project tasks with hours")
}).refine((data) => data.headerId || data.assignmentId && data.projectId, {
  message: "assignmentId and projectId are required when creating a new timecard (no headerId)"
});
var syncHeaderHoursSchema = z.object({
  headerId: z.string().min(15)
});
var submitTimecardSchema = z.object({
  headerId: z.string().min(15),
  confirmed: z.literal(true).describe(
    "Must be true only after the user has reviewed a full summary and explicitly approved submission"
  )
});

// src/server.ts
var TOOLS = [
  {
    name: "list_assignments",
    description: "List open PSA assignments (Scheduled/Tentative/Active). Returns diagnostics when empty. Ask user which assignment before creating a new timecard.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "list_tasks",
    description: "List project tasks available under a PSA assignment. Ask the user which task to log hours against.",
    inputSchema: {
      type: "object",
      properties: {
        assignmentId: { type: "string", description: "pse__Assignment__c Id" }
      },
      required: ["assignmentId"],
      additionalProperties: false
    }
  },
  {
    name: "get_timecard",
    description: "Get timecard for week ending Saturday: header (assignmentId, projectId, editable, canSave, canSubmit) and task rows with taskTimeId for updates.",
    inputSchema: {
      type: "object",
      properties: {
        weekEnding: {
          type: "string",
          description: "Week ending Saturday (YYYY-MM-DD)"
        }
      },
      required: ["weekEnding"],
      additionalProperties: false
    }
  },
  {
    name: "save_timecard",
    description: "Create or update a Saved timecard (not submitted). Fails fast if Approved/Submitted. assignmentId/projectId optional when headerId is set. Syncs header hours from tasks.",
    inputSchema: {
      type: "object",
      properties: {
        weekEnding: { type: "string" },
        assignmentId: { type: "string", description: "Required for create only" },
        projectId: { type: "string", description: "Required for create only" },
        headerId: { type: "string" },
        notesByDay: {
          type: "object",
          properties: {
            monday: { type: "string" },
            tuesday: { type: "string" },
            wednesday: { type: "string" },
            thursday: { type: "string" },
            friday: { type: "string" }
          }
        },
        tasks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              projectTaskId: { type: "string" },
              projectTaskAssignmentId: { type: "string" },
              taskTimeId: { type: "string" },
              hoursByDay: {
                type: "object",
                properties: {
                  sunday: { type: "number" },
                  monday: { type: "number" },
                  tuesday: { type: "number" },
                  wednesday: { type: "number" },
                  thursday: { type: "number" },
                  friday: { type: "number" },
                  saturday: { type: "number" }
                }
              }
            },
            required: ["projectTaskId", "hoursByDay"]
          }
        }
      },
      required: ["weekEnding", "tasks"],
      additionalProperties: false
    }
  },
  {
    name: "sync_header_hours",
    description: "Re-sum all task hours for a header and PATCH the main row day fields. Called automatically by save_timecard; expose for manual repair.",
    inputSchema: {
      type: "object",
      properties: { headerId: { type: "string" } },
      required: ["headerId"],
      additionalProperties: false
    }
  },
  {
    name: "submit_timecard",
    description: "Submit a timecard for approval. Only after user explicitly approves a summary. Requires confirmed: true.",
    inputSchema: {
      type: "object",
      properties: {
        headerId: { type: "string" },
        confirmed: {
          type: "boolean",
          enum: [true],
          description: "Must be true after user reviews summary"
        }
      },
      required: ["headerId", "confirmed"],
      additionalProperties: false
    }
  },
  {
    name: "get_submit_summary",
    description: "Build a human-readable summary of a timecard for user review before submit_timecard.",
    inputSchema: {
      type: "object",
      properties: { headerId: { type: "string" } },
      required: ["headerId"],
      additionalProperties: false
    }
  }
];
function jsonText(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}
function createServer() {
  const server = new Server(
    { name: "salesforce-timesheet-mcp", version: "0.1.0" },
    {
      capabilities: { tools: {} },
      instructions: SERVER_INSTRUCTIONS
    }
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [...TOOLS] }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      const { name, arguments: args } = request.params;
      switch (name) {
        case "list_assignments": {
          const result = await listAssignments();
          return jsonText(result);
        }
        case "list_tasks": {
          const input = listTasksSchema.parse(args);
          const tasks = await listTasks(input.assignmentId);
          return jsonText({ tasks });
        }
        case "get_timecard": {
          const input = getTimecardSchema.parse(args);
          const range = weekRangeFromEnding(input.weekEnding);
          const data = await getTimecardByWeekEnding(input.weekEnding);
          return jsonText({ week: range, ...data });
        }
        case "save_timecard": {
          const input = saveTimecardSchema.parse(args);
          const result = await saveTimecard(input);
          return jsonText({ status: "Saved", ...result });
        }
        case "sync_header_hours": {
          const input = syncHeaderHoursSchema.parse(args);
          const syncedHeaderHours = await syncHeaderHours(input.headerId);
          return jsonText({ headerId: input.headerId, syncedHeaderHours });
        }
        case "get_submit_summary": {
          const headerId = zString(args, "headerId");
          const summary = await buildSubmitSummary(headerId);
          return jsonText(summary);
        }
        case "submit_timecard": {
          const input = submitTimecardSchema.parse(args);
          const summary = await buildSubmitSummary(input.headerId);
          await submitTimecard(input.headerId);
          return jsonText({
            status: "Submitted",
            headerId: input.headerId,
            submittedSummary: summary
          });
        }
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (err) {
      logError("tool error", err);
      if (err instanceof TimecardBlockedError) {
        return jsonText({ ...err.details, error: err.message });
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text", text: `Error: ${message}` }],
        isError: true
      };
    }
  });
  return server;
}
function zString(args, key) {
  if (!args || typeof args !== "object" || !(key in args)) {
    throw new Error(`Missing ${key}`);
  }
  const value = args[key];
  if (typeof value !== "string") {
    throw new Error(`${key} must be a string`);
  }
  return value;
}
async function runServer() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// src/index.ts
runServer().catch((err) => {
  logError("fatal", err);
  process.exit(1);
});
//# sourceMappingURL=index.js.map