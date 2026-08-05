import {
  hoursToSalesforceFields,
  notesToSalesforceFields,
  parseSalesforceHours,
  zeroHourFields,
  type HoursByDay,
  type NotesByDay,
} from "../days.js";
import { headerEditability } from "../editability.js";
import { buildHeaderHourPatch, totalFromHeaderPatch } from "../sync-header-hours.js";
import { weekRangeFromEnding } from "../week.js";
import { assignmentOpenStatusSoql } from "./assignments.js";
import {
  assertAssignmentAccessible,
  assertAssignmentProject,
  assertHeaderOwnedByUser,
  assertProjectTaskOnAssignment,
  assertTaskTimeOnHeader,
} from "./authorization.js";
import {
  createRecord,
  deleteRecord,
  getRecord,
  getUserId,
  patchRecord,
  soql,
} from "./client.js";
import { getResourceContactId } from "./resource.js";
import { soqlDateLiteral, soqlIdLiteral } from "./soql.js";

export interface AssignmentRow {
  Id: string;
  Name: string;
  pse__Project__c: string;
  pse__Project__r?: { Name: string };
  pse__Status__c: string;
}

export interface TaskAssignmentRow {
  Id: string;
  Name: string;
  pse__Project_Task__c: string;
  pse__Project_Task__r?: { Name: string };
}

export interface TaskTimeRow {
  Id: string;
  pse__Project_Task__c: string;
  pse__Project_Task__r?: { Name: string };
  pse__Project_Task_Assignment__c?: string;
  pse__Monday_Hours__c?: number;
  pse__Tuesday_Hours__c?: number;
  pse__Wednesday_Hours__c?: number;
  pse__Thursday_Hours__c?: number;
  pse__Friday_Hours__c?: number;
  pse__Saturday_Hours__c?: number;
  pse__Sunday_Hours__c?: number;
}

export interface TimecardHeaderRow {
  Id: string;
  Name: string;
  pse__Start_Date__c: string;
  pse__End_Date__c: string;
  pse__Status__c: string;
  pse__Submitted__c: boolean;
  pse__Assignment__c?: string;
  pse__Project__c?: string;
  pse__Assignment__r?: { Name: string };
  pse__Project__r?: { Name: string };
  pse__Total_Hours__c?: number;
  pse__Project_Task_Hours__c?: number;
  pse__Monday_Notes__c?: string;
  pse__Tuesday_Notes__c?: string;
  pse__Wednesday_Notes__c?: string;
  pse__Thursday_Notes__c?: string;
  pse__Friday_Notes__c?: string;
}

export interface EnrichedHeader {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  submitted: boolean;
  assignmentId?: string;
  projectId?: string;
  assignmentName?: string;
  projectName?: string;
  totalHours?: number;
  projectTaskHours?: number;
  notesByDay: NotesByDay;
  editable: boolean;
  canSave: boolean;
  canSubmit: boolean;
  canDelete: boolean;
  blockReason?: string;
  blockMessage?: string;
}

export interface ListAssignmentsResult {
  assignments: AssignmentRow[];
  diagnostics: {
    resourceContactId: string;
    openAssignmentCount: number;
    allAssignmentCount: number;
    statusesSeen: string[];
  };
}

export class TimecardBlockedError extends Error {
  constructor(
    message: string,
    readonly details: Record<string, unknown>,
  ) {
    super(message);
    this.name = "TimecardBlockedError";
  }
}

export { getResourceContactId } from "./resource.js";

export async function listAssignments(): Promise<ListAssignmentsResult> {
  const resourceId = await getResourceContactId();
  const statusFilter = assignmentOpenStatusSoql();
  const resource = soqlIdLiteral(resourceId, "resourceId");
  const open = await soql<AssignmentRow>(
    `SELECT Id,Name,pse__Project__c,pse__Project__r.Name,pse__Status__c FROM pse__Assignment__c WHERE pse__Resource__c=${resource} AND ${statusFilter} ORDER BY pse__Project__r.Name`,
  );
  const all = await soql<AssignmentRow>(
    `SELECT Id,pse__Status__c FROM pse__Assignment__c WHERE pse__Resource__c=${resource}`,
  );
  const statusesSeen = [...new Set(all.records.map((r) => r.pse__Status__c).filter(Boolean))];
  return {
    assignments: open.records,
    diagnostics: {
      resourceContactId: resourceId,
      openAssignmentCount: open.records.length,
      allAssignmentCount: all.records.length,
      statusesSeen,
    },
  };
}

export async function listTasks(assignmentId: string): Promise<TaskAssignmentRow[]> {
  await assertAssignmentAccessible(assignmentId);
  const result = await soql<TaskAssignmentRow>(
    `SELECT Id,Name,pse__Project_Task__c,pse__Project_Task__r.Name FROM pse__Project_Task_Assignment__c WHERE pse__Assignment__c=${soqlIdLiteral(assignmentId, "assignmentId")} ORDER BY pse__Project_Task__r.Name`,
  );
  return result.records;
}

export function enrichHeader(header: TimecardHeaderRow): EnrichedHeader {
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
      friday: header.pse__Friday_Notes__c,
    },
    editable: edit.editable,
    canSave: edit.canSave,
    canSubmit: edit.canSubmit,
    canDelete: edit.canDelete,
    blockReason: edit.blockReason,
    blockMessage: edit.message,
  };
}

export interface TimecardEntry {
  header: EnrichedHeader;
  taskTimes: Array<Record<string, unknown>>;
}

function mapTaskTime(t: TaskTimeRow): Record<string, unknown> {
  return {
    id: t.Id,
    projectTaskId: t.pse__Project_Task__c,
    projectTaskName: t.pse__Project_Task__r?.Name,
    projectTaskAssignmentId: t.pse__Project_Task_Assignment__c,
    hoursByDay: parseSalesforceHours(t as unknown as Record<string, unknown>),
  };
}

export async function getTimecardByWeekEnding(
  weekEnding: string,
): Promise<{ timecards: TimecardEntry[]; count: number }> {
  const userId = await getUserId();
  const headers = await soql<TimecardHeaderRow>(
    `SELECT Id,Name,pse__Start_Date__c,pse__End_Date__c,pse__Status__c,pse__Submitted__c,pse__Assignment__c,pse__Project__c,pse__Assignment__r.Name,pse__Project__r.Name,pse__Total_Hours__c,pse__Project_Task_Hours__c,pse__Monday_Notes__c,pse__Tuesday_Notes__c,pse__Wednesday_Notes__c,pse__Thursday_Notes__c,pse__Friday_Notes__c FROM pse__Timecard_Header__c WHERE OwnerId=${soqlIdLiteral(userId, "userId")} AND pse__End_Date__c=${soqlDateLiteral(weekEnding)} ORDER BY pse__Assignment__r.Name, Name`,
  );
  if (headers.records.length === 0) {
    return { timecards: [], count: 0 };
  }

  const headerIds = headers.records.map((h) => soqlIdLiteral(h.Id, "headerId"));
  type TaskTimeWithHeader = TaskTimeRow & { pse__Timecard__c: string };
  const tasks = await soql<TaskTimeWithHeader>(
    `SELECT Id,pse__Timecard__c,pse__Project_Task__c,pse__Project_Task__r.Name,pse__Project_Task_Assignment__c,pse__Sunday_Hours__c,pse__Monday_Hours__c,pse__Tuesday_Hours__c,pse__Wednesday_Hours__c,pse__Thursday_Hours__c,pse__Friday_Hours__c,pse__Saturday_Hours__c FROM pse__Task_Time__c WHERE pse__Timecard__c IN (${headerIds.join(",")})`,
  );

  const tasksByHeader = new Map<string, Record<string, unknown>[]>();
  for (const t of tasks.records) {
    const list = tasksByHeader.get(t.pse__Timecard__c) ?? [];
    list.push(mapTaskTime(t));
    tasksByHeader.set(t.pse__Timecard__c, list);
  }

  const timecards = headers.records.map((raw) => ({
    header: enrichHeader(raw),
    taskTimes: tasksByHeader.get(raw.Id) ?? [],
  }));

  return { timecards, count: timecards.length };
}

export async function assertHeaderCanSave(headerId: string): Promise<void> {
  const header = await getRecord<{
    pse__Status__c: string;
    pse__Submitted__c: boolean;
  }>("pse__Timecard_Header__c", headerId, ["pse__Status__c", "pse__Submitted__c"]);
  const edit = headerEditability(header.pse__Status__c, header.pse__Submitted__c);
  if (!edit.canSave) {
    throw new TimecardBlockedError(edit.message ?? "Timecard cannot be saved", {
      blocked: true,
      reason: edit.blockReason,
      headerId,
      status: header.pse__Status__c,
      message: edit.message,
    });
  }
}

export async function assertHeaderCanDelete(headerId: string): Promise<void> {
  const header = await getRecord<{
    pse__Status__c: string;
    pse__Submitted__c: boolean;
  }>("pse__Timecard_Header__c", headerId, ["pse__Status__c", "pse__Submitted__c"]);
  const edit = headerEditability(header.pse__Status__c, header.pse__Submitted__c);
  if (!edit.canDelete) {
    throw new TimecardBlockedError(
      edit.canSave
        ? "Only Saved timecards can be deleted. Rejected timecards must be edited or recalled first."
        : (edit.message ?? "Timecard cannot be deleted"),
      {
        blocked: true,
        reason: edit.blockReason ?? "locked",
        headerId,
        status: header.pse__Status__c,
        message: edit.message,
      },
    );
  }
}

export interface TaskEntryInput {
  projectTaskId: string;
  projectTaskAssignmentId?: string;
  taskTimeId?: string;
  hoursByDay: HoursByDay;
}

export interface SaveTimecardInput {
  weekEnding: string;
  assignmentId?: string;
  projectId?: string;
  headerId?: string;
  notesByDay?: NotesByDay;
  tasks: TaskEntryInput[];
}

export async function saveTimecard(input: SaveTimecardInput): Promise<{
  headerId: string;
  taskTimeIds: string[];
  syncedHeaderHours: Record<string, number>;
  totalHours: number;
}> {
  const { startDate } = weekRangeFromEnding(input.weekEnding);
  const resourceId = await getResourceContactId();

  let headerId = input.headerId;
  if (headerId) {
    await assertHeaderOwnedByUser(headerId);
    await assertHeaderCanSave(headerId);
  } else {
    if (!input.assignmentId || !input.projectId) {
      const { assignments, diagnostics } = await listAssignments();
      throw new Error(
        `Cannot create timecard: assignmentId and projectId are required. list_assignments returned ${assignments.length} open assignment(s) (statuses in org: ${diagnostics.statusesSeen.join(", ") || "none"}).`,
      );
    }
    await assertAssignmentAccessible(input.assignmentId);
    await assertAssignmentProject(input.assignmentId, input.projectId);
  }

  if (!headerId) {
    const assignmentId = input.assignmentId!;
    const projectId = input.projectId!;
    const { endDate } = weekRangeFromEnding(input.weekEnding);
    headerId = await createRecord("pse__Timecard_Header__c", {
      pse__Start_Date__c: startDate,
      pse__End_Date__c: endDate,
      pse__Resource__c: resourceId,
      pse__Project__c: projectId,
      pse__Assignment__c: assignmentId,
      pse__Status__c: "Saved",
      ...zeroHourFields(),
      ...(input.notesByDay ? notesToSalesforceFields(input.notesByDay) : {}),
    });
  } else if (input.notesByDay) {
    await patchRecord("pse__Timecard_Header__c", headerId, notesToSalesforceFields(input.notesByDay));
  }

  const assignmentIdForTasks =
    input.assignmentId ??
    (
      await getRecord<{ pse__Assignment__c?: string }>("pse__Timecard_Header__c", headerId, [
        "pse__Assignment__c",
      ])
    ).pse__Assignment__c;

  if (!assignmentIdForTasks) {
    throw new Error("Timecard has no assignment; cannot save task hours");
  }

  const taskTimeIds: string[] = [];
  for (const task of input.tasks) {
    await assertProjectTaskOnAssignment(task.projectTaskId, assignmentIdForTasks);
    const payload = {
      pse__Timecard__c: headerId,
      pse__Project_Task__c: task.projectTaskId,
      ...(task.projectTaskAssignmentId
        ? { pse__Project_Task_Assignment__c: task.projectTaskAssignmentId }
        : {}),
      pse__Start_Date__c: startDate,
      ...hoursToSalesforceFields(task.hoursByDay),
    };

    if (task.taskTimeId) {
      await assertTaskTimeOnHeader(task.taskTimeId, headerId);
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
    totalHours: totalFromHeaderPatch(syncedHeaderHours),
  };
}

export async function syncHeaderHours(headerId: string): Promise<Record<string, number>> {
  await assertHeaderOwnedByUser(headerId);
  const tasks = await soql<Record<string, number | null>>(
    `SELECT pse__Sunday_Hours__c,pse__Monday_Hours__c,pse__Tuesday_Hours__c,pse__Wednesday_Hours__c,pse__Thursday_Hours__c,pse__Friday_Hours__c,pse__Saturday_Hours__c FROM pse__Task_Time__c WHERE pse__Timecard__c=${soqlIdLiteral(headerId, "headerId")}`,
  );
  const patch = buildHeaderHourPatch(tasks.records);
  await patchRecord("pse__Timecard_Header__c", headerId, patch);
  return patch;
}

export async function deleteTimecard(headerId: string): Promise<{
  headerId: string;
  deletedTaskCount: number;
}> {
  await assertHeaderOwnedByUser(headerId);
  await assertHeaderCanDelete(headerId);

  const tasks = await soql<{ Id: string }>(
    `SELECT Id FROM pse__Task_Time__c WHERE pse__Timecard__c=${soqlIdLiteral(headerId, "headerId")}`,
  );

  for (const task of tasks.records) {
    await deleteRecord("pse__Task_Time__c", task.Id);
  }

  await deleteRecord("pse__Timecard_Header__c", headerId);

  return {
    headerId,
    deletedTaskCount: tasks.records.length,
  };
}

export async function submitTimecard(headerId: string): Promise<void> {
  await assertHeaderOwnedByUser(headerId);
  const header = await getRecord<TimecardHeaderRow>("pse__Timecard_Header__c", headerId, [
    "pse__Status__c",
    "pse__Submitted__c",
  ]);
  if (header.pse__Submitted__c || header.pse__Status__c === "Submitted") {
    throw new Error("Timecard is already submitted");
  }
  if (header.pse__Status__c === "Approved") {
    throw new Error("Timecard is already approved and cannot be submitted");
  }
  await patchRecord("pse__Timecard_Header__c", headerId, { pse__Status__c: "Submitted" });
}

export async function buildSubmitSummary(headerId: string): Promise<Record<string, unknown>> {
  await assertHeaderOwnedByUser(headerId);
  const header = await getRecord<TimecardHeaderRow & Record<string, unknown>>(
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
      "pse__Friday_Notes__c",
    ],
  );
  const tasks = await soql<TaskTimeRow>(
    `SELECT Id,pse__Project_Task__r.Name,pse__Sunday_Hours__c,pse__Monday_Hours__c,pse__Tuesday_Hours__c,pse__Wednesday_Hours__c,pse__Thursday_Hours__c,pse__Friday_Hours__c,pse__Saturday_Hours__c FROM pse__Task_Time__c WHERE pse__Timecard__c=${soqlIdLiteral(headerId, "headerId")}`,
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
        friday: header.pse__Friday_Notes__c,
      },
    },
    tasks: tasks.records.map((t) => ({
      id: t.Id,
      name: t.pse__Project_Task__r?.Name,
      hoursByDay: parseSalesforceHours(t as unknown as Record<string, unknown>),
    })),
  };
}
