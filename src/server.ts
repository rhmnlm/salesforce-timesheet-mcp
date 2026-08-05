import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import pkg from "../package.json" with { type: "json" };
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { SERVER_INSTRUCTIONS } from "./instructions.js";
import { clientErrorMessage } from "./errors.js";
import { logError } from "./logger.js";
import {
  buildSubmitSummary,
  deleteTimecard,
  getTimecardByWeekEnding,
  listAssignments,
  listTasks,
  saveTimecard,
  submitTimecard,
  syncHeaderHours,
  TimecardBlockedError,
} from "./salesforce/timecard.js";
import {
  deleteTimecardSchema,
  getTimecardSchema,
  headerIdSchema,
  listTasksSchema,
  saveTimecardSchema,
  submitTimecardSchema,
  syncHeaderHoursSchema,
} from "./tools/schemas.js";
import { weekRangeFromEnding } from "./week.js";

const TOOLS = [
  {
    name: "list_assignments",
    description:
      "List open PSA assignments (Scheduled/Tentative/Active) with diagnostics. Always ask the user which assignment — never auto-select, even if only one billable project (user may be on PTO).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "list_tasks",
    description:
      "List project tasks available under a PSA assignment. Ask the user which task to log hours against.",
    inputSchema: {
      type: "object",
      properties: {
        assignmentId: { type: "string", description: "pse__Assignment__c Id" },
      },
      required: ["assignmentId"],
      additionalProperties: false,
    },
  },
  {
    name: "get_timecard",
    description:
      "Get all timecards for week ending Saturday (PSA allows one per assignment). Returns timecards[] each with header (assignmentId, projectId, editable, canSave, canSubmit, canDelete) and task rows with taskTimeId for updates.",
    inputSchema: {
      type: "object",
      properties: {
        weekEnding: {
          type: "string",
          description: "Week ending Saturday (YYYY-MM-DD)",
        },
      },
      required: ["weekEnding"],
      additionalProperties: false,
    },
  },
  {
    name: "save_timecard",
    description:
      "Create or update a Saved timecard (not submitted). Fails fast if Approved/Submitted. assignmentId/projectId optional when headerId is set. Syncs header hours from tasks.",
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
            friday: { type: "string" },
          },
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
                  saturday: { type: "number" },
                },
              },
            },
            required: ["projectTaskId", "hoursByDay"],
          },
        },
      },
      required: ["weekEnding", "tasks"],
      additionalProperties: false,
    },
  },
  {
    name: "sync_header_hours",
    description:
      "Re-sum all task hours for a header and PATCH the main row day fields. Called automatically by save_timecard; expose for manual repair.",
    inputSchema: {
      type: "object",
      properties: { headerId: { type: "string" } },
      required: ["headerId"],
      additionalProperties: false,
    },
  },
  {
    name: "submit_timecard",
    description:
      "Submit a timecard for approval. Only after user explicitly approves a summary. Requires confirmed: true.",
    inputSchema: {
      type: "object",
      properties: {
        headerId: { type: "string" },
        confirmed: {
          type: "boolean",
          enum: [true],
          description: "Must be true after user reviews summary",
        },
      },
      required: ["headerId", "confirmed"],
      additionalProperties: false,
    },
  },
  {
    name: "delete_timecard",
    description:
      "Delete a Saved timecard and its task rows. Only when that header's canDelete is true. Requires confirmed: true after user explicitly approves deletion.",
    inputSchema: {
      type: "object",
      properties: {
        headerId: { type: "string" },
        confirmed: {
          type: "boolean",
          enum: [true],
          description: "Must be true after user explicitly approves deletion",
        },
      },
      required: ["headerId", "confirmed"],
      additionalProperties: false,
    },
  },
  {
    name: "get_submit_summary",
    description:
      "Build a human-readable summary of a timecard for user review before submit_timecard.",
    inputSchema: {
      type: "object",
      properties: { headerId: { type: "string" } },
      required: ["headerId"],
      additionalProperties: false,
    },
  },
] as const;

function jsonText(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

export function createServer(): Server {
  const server = new Server(
    { name: "salesforce-timesheet-mcp", version: pkg.version },
    {
      capabilities: { tools: {} },
      instructions: SERVER_INSTRUCTIONS,
    },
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
          const input = headerIdSchema.parse(args);
          const summary = await buildSubmitSummary(input.headerId);
          return jsonText(summary);
        }

        case "submit_timecard": {
          const input = submitTimecardSchema.parse(args);
          const summary = await buildSubmitSummary(input.headerId);
          await submitTimecard(input.headerId);
          return jsonText({
            status: "Submitted",
            headerId: input.headerId,
            submittedSummary: summary,
          });
        }

        case "delete_timecard": {
          const input = deleteTimecardSchema.parse(args);
          const result = await deleteTimecard(input.headerId);
          return jsonText({ status: "Deleted", ...result });
        }

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (err) {
      logError("tool error", err);
      if (err instanceof TimecardBlockedError) {
        return jsonText({ ...err.details, error: err.message });
      }
      return {
        content: [{ type: "text", text: `Error: ${clientErrorMessage(err)}` }],
        isError: true,
      };
    }
  });

  return server;
}

export async function runServer(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
