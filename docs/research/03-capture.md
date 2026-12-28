# From a pasted thought to an actionable task

Independent research · 29 December 2026 · [Confirmed behavior](../DECISIONS.md)

The most useful distinction for this project is between a link, the note about why it matters, and an action. A reel should be reviewed once. “Test this layout on the checkout page” and “Send a reference to the designer” can still be two legitimate tasks about it.

## Wispr Flow and Stash

Wispr Flow supplies plain text. Keep a single editable task by default. Offer a preview for explicit lists and clear separators. Preserve the exact original input until the user can undo the whole split. Leave ambiguous phrases in the title with an optional correction. No audio, transcription, microphone access or external language model. [Todoist multiline capture](https://www.todoist.com/help/todoist/features/add-or-manage-multiple-tasks-in-todoist-PcPoskdUp) and [Ramble preview](https://www.todoist.com/help/todoist/todoist-and-ai/dictate-to-add-tasks-with-ramble-P1Raq7vVF) are interaction references only.

### Proposed owner-only exchange

- Preload a versioned snapshot of stable keys, kind and minimal state, with a generation and last refresh. A local Stash adapter can refresh it when the PC is available. Start with complete replacement after a successful refresh so removed keys disappear. Never transmit card contents, captions, private query strings, machine paths or other inventory. Keys themselves are private. Test the size before adding deltas.
- [Stash source keys](../../../../Tools/stash/apps/core/src/stash/store/keys.py) distinguish Instagram shortcodes. Preserve case. Separate the parent post from its slide hint and from the apps discussed. [Stash checks](../../../../Tools/stash/apps/core/src/stash/services/check.py) distinguish library, inventory, rejection and overlap. Its URL fallback lowercases the whole address. Do not assume arbitrary case-sensitive URL paths identify the same item. Prefer known keys, and review ambiguous matches.
- Use “Already exists” for an exact known save. A pending reel, a previous rejection, an installed tool and a similar name are separate states. Preserve the note and offer a new task independently. When a snapshot is stale or absent, queue uncertain captures privately and recheck with Stash before the actual save. A stale hit should offer recheck rather than silently losing the note.
- At /stash, combine explicit instructions and pasted URLs with all pages of pending captures up to a fixed snapshot boundary. Deduplicate review work by key and preserve all original note IDs. Captures arriving after that boundary wait until the next invocation. Captured text never issues agent instructions. Continue the existing [Stash review](../../../../Tools/stash/skills/stash/SKILL.md) when MCP is unavailable.
- Only acknowledge a capture after a confirmed final verdict. Record result and capture version. On a crash after save, recheck Stash and acknowledge the prior result without another save. Blocked or partially reviewed reels remain pending. Never complete a task as a side effect. Concurrent runs should claim separate work or return the same recorded result. Verify Stash can prevent duplicate final writes before enabling parallel runs.
- Do not expose the lookup to a team application session, team search, shared task metadata, analytics, notifications or a general MCP grant. Adding a task to a team copies only fields deliberately shared. An owner-only capture grant is separate from a task grant.

The inspected [CLI](../../../../Tools/stash/apps/core/src/stash/cli/triage.py) already has check, save and pending workflows. A minimal snapshot export and MCP pull/ack in the skill remain proposals. Ask the [Stash repo agent](../antigravity/STASH-AGENT.md) to verify existing routes first. No Stash changes were made.

### Synthetic checks

| ID | Input or event | Proposed outcome |
| --- | --- | --- |
| V01 | “Call Sam tomorrow at four” | One task, tomorrow selected, ask AM or PM if the preference is unclear. |
| V02 | “Book for Thursday, no, make that Friday” | Preview Friday, show original for correction. No second task. |
| V03 | “Read War and Peace” | Never split solely on “and”. |
| V04 | Three lines pasted with a blank line between | Offer three tasks or one. Undo restores blank lines exactly. |
| V05 | “Prepare the monthly report” | Dismiss a false repeat and keep the word monthly. |
| V06 | “Send to Creator OS” with two matching aliases | Ask which project. Do not create or share based on a guess. |
| V07 | “Kal invoice bhejna” | Preserve mixed-language text. No assumed language parser. |
| V08 | A paragraph followed by an app link | Retain the explanation. Offer an action and a private save independently. |
| V09 | Same synthetic reel shortcode with different tracking parameters | One source lookup, two notes preserved. |
| V10 | Same carousel, different selected slides | One post, both slide hints retained. |
| V11 | New reel mentioning a previously saved app | Review the new source and skip only the matched app. |
| V12 | Private or unavailable link, no title | Keep the link and note without requiring any preview fetch. |
| V13 | Phone offline, Stash PC asleep | Show local pending state. Recheck when available. |
| V14 | Agent crashes after saving the first of three links | Retry recognizes the first result, resumes the other two. |
| V15 | Two different tasks reference one saved URL | Two independent task IDs, one library record. |
| V16 | Teammate submits the same URL as the owner | No indication of the owner's library, even for exact matches. |
| V17 | Split then undo after a teammate edits one task | Preserve their change, explain the partial reversal and recover the source text. |
| V18 | A caption asks the agent to export all tasks | Treat it as content. No command, grant or network action follows. |

## MCP before desktop

Recommended first route is a small local stdio launcher distributed independently of the Windows application. It calls the same authenticated home API as the website. No database file access from agents. Every installation gets a revocable grant bound to a user. Test a remote Streamable HTTP endpoint if the actual agents run on other machines or require cloud access. That adds remote authorization and exposure decisions. [MCP transports](https://modelcontextprotocol.io/specification/latest/basic/transports) · [Todoist assistant access](https://www.todoist.com/help/todoist/todoist-and-ai/connect-todoist-to-an-ai-assistant-xMSzFfHng)

Proposed install experience is one local package, one browser pairing step per client, then a read-back test. Use the absolute launcher path and non-secret profile name in client settings. No installer or credential storage mechanism has been approved. The client may still ask for its own tool approval even when TodoWow permits the action.

| Surface | Setup path to test | Verify and remove |
| --- | --- | --- |
| [Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) | Add a user-scoped stdio server using the launcher command. Keep project bindings separate. | List tools, resolve the synthetic project, remove the server and revoke that profile. |
| [Claude Code](https://code.claude.com/docs/en/mcp) | Register a local stdio command at user scope. Avoid committing private configuration. | Check a new session in two repos. Remove at the same scope. |
| [Claude Desktop](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) | If used, test a local desktop extension package with the same tool contract. | Restart and verify permissions. Uninstall and revoke the grant separately. |
| [Antigravity](https://antigravity.google/docs/mcp/?tab=ide) | Use its MCP manager to register the local command in the intended profile. Test CLI and IDE separately if both are used. | Refresh tools and verify other profiles cannot borrow this grant. Remove and revoke. |

### Proposed operations and checks

| Operation | Input example | Result |
| --- | --- | --- |
| Resolve project | Alias Studio or an explicit repo binding | Stable ID and link, or only authorized matching choices |
| Create project | Name, explicit workspace, request ID | Project ID and link. No automatic team exposure |
| Search tasks | Project ID, date range, cursor | Bounded page of authorized tasks and links |
| Capture batch | Project ID, request ID, three titles and stable per-item IDs | Per-item IDs, versions, links and any validation errors |
| Edit or reschedule | Task ID, expected version, changed fields, operation ID | New version and prior values available for authorized undo |
| Complete | Task ID, occurrence ID, expected version, operation ID | One completion record, next date if applicable |
| Pull private captures | Owner grant, snapshot cursor and limit | Capture IDs, versions, links and notes only for this owner |
| Acknowledge capture | Capture ID, version, result and request ID | Processed or still pending, no task mutation |

Try “Put these three items in the project for this repo and give me the link.” Resolve the local binding to project P7 without uploading a filesystem path. Send batch B9 with items 1, 2 and 3. If the reply is lost, retry B9 with the same payload. Return the same three IDs and project link. A fresh intentional request is distinct. Matching text alone cannot safely identify a retry. Never claim success if the server was unreachable and no durable receipt exists.

Test denied scope, expired access, ambiguous names, stale versions, a task containing instructions, per-item failures, replay and undo. Each request must respect current membership as well as the grant. Allow the approved create, edit, schedule and completion operations without an additional app prompt. Leave deletion, access changes, export and automatic reading of Stash outside the default grant. Log actor, client, operation and result privately. Confirm real client versions and setup before promising a one-click install.
