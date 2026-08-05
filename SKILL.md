---
name: salesforce-timesheet-mcp
description: >-
  Save Certinia PSA timesheets via the salesforce-timesheet-mcp server. Use when the
  user wants to log, save, or submit Salesforce PSA timecards. Requires SF_USERNAME,
  SF_PASSWORD, SF_SECURITY_TOKEN env vars and the MCP server configured.
---

# Salesforce PSA Timesheet

Use MCP tools only. Never call Salesforce SOAP, REST, or SOQL from the shell.

## Before first use

Walk the user through Salesforce password + security token if needed (see package README).

## Week format

PSA weeks are **Sunday–Saturday**. `weekEnding` must be a **Saturday** (`YYYY-MM-DD`).

## Save workflow

1. Confirm week ending (Saturday) with the user.
2. `get_timecard` — returns `timecards[]` (PSA often has one header per assignment). Read each header's `canSave`, `canDelete`, `assignmentId`, `projectId`, and `taskTimeId` for updates. If multiple, ask which to use.
3. If the chosen header's `canSave` is false (Approved/Submitted) — **stop**. That timecard is locked (others that week may still be editable).
4. `list_assignments` — **always ask** which assignment (project vs PTO, etc.); never auto-pick.
5. `list_tasks` — ask which project task(s).
6. Confirm hours per day (task rows) and notes per day (header row only, Mon–Fri).
7. `save_timecard` — creates or updates; never submits.

### `save_timecard` inputs

- **Create:** `weekEnding`, `assignmentId`, `projectId`, `tasks`, optional `notesByDay`
- **Update:** `weekEnding`, `headerId`, `tasks` (use `taskTimeId` from `get_timecard`), optional `notesByDay` — `assignmentId`/`projectId` not required

Hours on `tasks[].hoursByDay`. Notes on `notesByDay` only.

## Submit workflow

1. `get_submit_summary` — show full summary to user.
2. Wait for explicit approval.
3. `submit_timecard` with `confirmed: true` only after approval.

## Delete workflow

1. `get_timecard` — confirm the chosen header's `canDelete` is true (Saved draft only).
2. Confirm with the user that they want to permanently delete that timecard (by assignment/header).
3. `delete_timecard` with `confirmed: true` only after explicit approval.

## Rules

- Never call `save_timecard` when the target header is Approved or Submitted.
- Never call `delete_timecard` unless the user explicitly asks and that header's `canDelete` is true.
- Never call `submit_timecard` unless the user explicitly asks to submit.
- Never auto-select an assignment — user may be on PTO.
- If `list_assignments` is empty and no existing timecard for the week, stop and report diagnostics.
- Do not invent `assignmentId` or `projectId`.
