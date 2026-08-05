# salesforce-timesheet-mcp

MCP server (stdio) for **Certinia PSA** timesheet save/submit via Salesforce REST API.

Works with any stdio MCP harness: **Cursor**, **Claude Desktop / Claude Code**, **OpenCode**, etc.

## Prerequisites (Salesforce UI)

1. **View Profile → Settings → Change My Password** (required if you only use Okta SSO).
2. Use the emailed **security token**, or **Reset My Security Token** under My Personal Information.
3. If those menu items are missing, IT has locked self-service — stop and contact IT.

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `SF_USERNAME` | yes | Salesforce username (usually email) |
| `SF_PASSWORD` | yes | Salesforce password |
| `SF_SECURITY_TOKEN` | yes | Token from email (concatenated at login, not stored) |
| `SF_API_VERSION` | no | Default `60.0` |
| `SF_SANDBOX` | no | Set `1` for sandbox (`test.salesforce.com`) |
| `SF_LOGIN_URL` | no | Override SOAP login URL (HTTPS only; host must be `login.salesforce.com` or `test.salesforce.com`) |
| `SF_DEBUG` | no | Set `1` for stderr debug logs (secrets redacted) |

**Session** is in-memory only (re-login on process start or 401). Do not set `SF_SESSION`.

Instance URL is returned at login — nothing to hardcode per company.

### Shell setup (recommended)

Add to `~/.zshrc` (or `~/.bashrc`):

```bash
export SF_USERNAME="you@company.com"
export SF_PASSWORD="your_password"
export SF_SECURITY_TOKEN="your_token"
```

Harness MCP configs can omit the `env` block if they inherit your shell environment.

**Security:** Keep credentials out of MCP JSON config files when possible — use shell env vars or your harness’s secret store. Each MCP client that can invoke tools runs with full Salesforce access for that user.

## Install (production)

From npm (after publish):

```bash
npm install -g salesforce-timesheet-mcp
```

From GitHub:

```bash
npm install -g github:rhmnlm/salesforce-timesheet-mcp
```

Or a tagged release:

```bash
npm install -g github:rhmnlm/salesforce-timesheet-mcp#v0.1.2
```

## Development

```bash
npm ci
npm run build        # compile to dist/
npm run dev          # tsx src/index.ts (no build)
npm test
npm run test:integration   # needs SF_* env vars
```

## Harness configuration

Replace `MCP_ROOT` with the absolute path to this package.

### Cursor

**Project:** `.cursor/mcp.json` · **Global:** `~/.cursor/mcp.json`

```json
{
  "mcpServers": {
    "salesforce-timesheet-mcp": {
      "command": "salesforce-timesheet-mcp",
      "args": []
    }
  }
}
```

**Dev (no build):**

```json
{
  "mcpServers": {
    "salesforce-timesheet-mcp": {
      "command": "npx",
      "args": ["tsx", "MCP_ROOT/src/index.ts"]
    }
  }
}
```

### Claude Desktop

`~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) — same `mcpServers` block as above.

### Claude Code / OpenCode

Same JSON shape; config file path depends on the harness. Launch from a shell that sources `~/.zshrc` if using env vars there.

### Local build without global install

```json
{
  "mcpServers": {
    "salesforce-timesheet-mcp": {
      "command": "node",
      "args": ["MCP_ROOT/dist/index.js"]
    }
  }
}
```

## Tools

| Tool | Purpose |
|------|---------|
| `list_assignments` | Open assignments + diagnostics (Scheduled/Tentative/Active) |
| `list_tasks` | Project tasks under an assignment |
| `get_timecard` | All headers for a week (`timecards[]`, one per assignment is common) + task rows |
| `save_timecard` | Create/update Saved timecard; syncs header hours from tasks |
| `sync_header_hours` | Re-sum task hours onto header (also runs inside `save_timecard`) |
| `get_submit_summary` | Summary for user review before submit |
| `submit_timecard` | Submit (`confirmed: true` required after user approval) |
| `delete_timecard` | Delete Saved draft (`confirmed: true` required after user approval) |

Server `instructions` tell the agent to always ask which assignment, never submit without explicit approval.

## PSA concepts

### Week format

Weeks run **Sunday → Saturday**. `weekEnding` is always the **Saturday** (`YYYY-MM-DD`).

Example: week ending 2026-07-04 → `2026-06-28` through `2026-07-04`.

### Hours vs notes

| Data | Salesforce object | Fields |
|------|-------------------|--------|
| Hours (per task) | `pse__Task_Time__c` | `pse__*day*_Hours__c` |
| Hours (main row) | `pse__Timecard_Header__c` | `pse__*day*_Hours__c` |
| Notes | `pse__Timecard_Header__c` | `pse__*day*_Notes__c` (Mon–Fri) |

Notes go on the header row only. Hours go on task rows.

### Header sync (handled by MCP)

The UI rolls task hours into the main row automatically. The REST API does **not** — `save_timecard` re-sums all task rows and PATCHes the header so billable totals match the UI.

When multiple tasks share a day, the header day = sum of all tasks (e.g. Phase1 Mon=4 + Phase2 Mon=4 → header Mon=8).

### Key objects

| Label | API name |
|-------|----------|
| Timecard | `pse__Timecard_Header__c` |
| Task time | `pse__Task_Time__c` |
| Assignment | `pse__Assignment__c` |
| Project task assignment | `pse__Project_Task_Assignment__c` |
| Project task | `pse__Project_Task__c` |

Timecard status: `Saved`, `Submitted`, `Approved`, `Rejected`. Approved/Submitted cards cannot be saved via API.

### Assignment statuses

Orgs differ. This MCP treats **Active**, **Scheduled**, and **Tentative** as open. Some orgs (e.g. Appnovation) use `Scheduled` only — not `Active`. `list_assignments` returns diagnostics when empty.

## Optional skill

Copy `SKILL.md` to your agent skills folder. Planned v0.2: `salesforce-timesheet-mcp init` for harness setup.

## References

- [Salesforce REST API](https://developer.salesforce.com/docs/atlas.en-us.api.meta/api/sforce_api_quickstart_intro.htm)
- [Certinia PSATimecardService](https://help.certinia.com/TechnicalReference/2026.1/ProfessionalServicesAutomation/Apex/PSATimecardService.htm)

## License

See [LICENSE](LICENSE).
