# TodoWow coverage register · v1 · 29 December 2026

| Measure | Required for 90% | Verified passes | Still untested |
| --- | --- | --- | --- |
| Independent outcomes | 225 of 249 | 0 | 249 |
| Original rows | 103 of 114 | 0 | 114 |

No build has been tested. These are targets. Preserve [the original rows](research/08-parity-review.md) and [their behavior, examples and sources](research/antigravity/01-parity.md). The earlier estimate of 86 proposed rows cannot be converted to passed outcomes.

## Scoring rules

- Each numbered item is one user outcome. Refer to the first Google check as REM-06.1. Keep aliases, limits, error paths and device sizes as test cases within the same check. Keep every named platform. Exclude the six retired rows. Record later changes to this baseline separately.
- Require a reproducible test, build, client and observed result before counting a pass. Require every numbered outcome and the original row conditions for a strict row pass. Failures, gaps, deferrals and untested work remain in both denominators. Report both scores together.
- Example: both Google checks can earn two outcomes. Outlook remains in the count even though it is outside current implementation. The original calendar row stays incomplete. The owner chose a local explanation for health. Report this as an adaptation and keep the strict AI row open unless the original requirement is met.
- INT-01 measures directory coverage by the twelve families in the original research. Require a discoverable working connector per family. A working API alone earns no directory credit. Keep full provider coverage unverified until the original directory census is checked. Keep recording, billing, external compliance and native gaps in view.
- Protect the [release requirements](RELEASE.md) independently of these totals. Stash privacy, conflict resolution, backups and text-splitting Undo cannot compensate for missing platforms or be waived by a passing percentage.

## Outcome index

| Original ID | Count | Checks |
| --- | ---: | --- |
| CAP-01 | 1 | 1. Parse inline tokens in Quick Add |
| CAP-02 | 2 | 1. Toggle date recognition · 2. Reject an individual parsed date |
| CAP-03 | 1 | 1. Customize Quick Add actions |
| CAP-04 | 2 | 1. Split pasted lines into tasks · 2. Split pasted lines into subtasks |
| CAP-05 | 2 | 1. Attach during creation · 2. Paste a file into a project |
| CAP-06 | 2 | 1. Capture into Inbox · 2. Triage out of Inbox |
| CAP-07 | 2 | 1. Forward mail into Inbox · 2. Forward mail into a project |
| CAP-08 | 1 | 1. Forward mail into a task comment |
| TSK-01 | 3 | 1. Create a task · 2. Open full task details · 3. Edit a task |
| TSK-02 | 5 | 1. Complete · 2. Reopen · 3. Duplicate · 4. Move · 5. Delete |
| TSK-03 | 1 | 1. Create a non-completable header |
| TSK-04 | 2 | 1. Render Markdown · 2. Format inline selections |
| TSK-05 | 2 | 1. Insert emoji · 2. Open keyboard emoji picker |
| TSK-06 | 1 | 1. Set and distinguish four priorities |
| TSK-07 | 1 | 1. Nest subtasks to four levels |
| TSK-08 | 2 | 1. Expand children in lists · 2. Expand children on board cards |
| TSK-09 | 1 | 1. Act on a selection in bulk |
| TSK-10 | 2 | 1. Comment on a task · 2. Attach a file to a task |
| ORG-01 | 4 | 1. Manage personal projects · 2. Set an icon · 3. Edit description · 4. Archive and restore |
| ORG-02 | 1 | 1. Nest personal projects |
| ORG-03 | 4 | 1. Manage sections · 2. Edit section descriptions · 3. Collapse sections · 4. Archive sections |
| ORG-04 | 2 | 1. Add project comments · 2. Attach project files |
| ORG-05 | 2 | 1. Manage personal labels · 2. Manage shared labels |
| ORG-06 | 2 | 1. Pin favorites · 2. Reorder favorites |
| ORG-07 | 2 | 1. Apply supplied templates · 2. Save personal templates |
| ORG-08 | 3 | 1. Edit a template in place · 2. Upload a template CSV · 3. Build a template through MCP |
| ORG-09 | 1 | 1. Apply a multi-project setup with filters and labels |
| SCH-01 | 2 | 1. Parse natural dates · 2. Use date shortcuts |
| SCH-02 | 2 | 1. Schedule floating time · 2. Schedule fixed-zone time |
| SCH-03 | 5 | 1. Repeat from schedule · 2. Repeat from completion · 3. Bound a series · 4. Parse multiple weekdays · 5. Handle holiday rules |
| SCH-04 | 4 | 1. Move one occurrence · 2. Postpone · 3. Edit a series · 4. End the series permanently |
| SCH-05 | 1 | 1. Reset children when a recurring parent completes |
| SCH-06 | 2 | 1. Estimate with a date · 2. Estimate without a date |
| SCH-07 | 1 | 1. Set a distinct deadline |
| SCH-08 | 1 | 1. Undo a recent action by shortcut or toast |
| VIW-01 | 1 | 1. Review Today |
| VIW-02 | 1 | 1. Browse Upcoming |
| VIW-03 | 1 | 1. Use list layout |
| VIW-04 | 1 | 1. Use board layout |
| VIW-05 | 1 | 1. Time-block on a calendar |
| VIW-06 | 1 | 1. Use table layout |
| VIW-07 | 3 | 1. Sort · 2. Group · 3. Persist view options |
| VIW-08 | 2 | 1. Save custom filters · 2. Evaluate query grammar |
| VIW-09 | 2 | 1. Search globally · 2. Open Quick Find by shortcut |
| VIW-10 | 1 | 1. Find completed tasks |
| REM-01 | 1 | 1. Automatically remind for timed tasks |
| REM-02 | 2 | 1. Set a custom reminder · 2. Repeat a reminder |
| REM-03 | 1 | 1. Trigger a location reminder |
| REM-04 | 1 | 1. Trigger an urgent full-screen alarm |
| REM-05 | 2 | 1. Review notification center · 2. Snooze on mobile |
| REM-06 | 4 | 1. View Google events · 2. Sync Google task times both ways · 3. View Outlook events · 4. Sync Outlook task times both ways |
| REM-07 | 2 | 1. Subscribe to account feed · 2. Subscribe to project feed |
| HIS-01 | 2 | 1. Review completed history · 2. Inspect recurring completions |
| HIS-02 | 3 | 1. Review activity · 2. Generate reports · 3. Export Markdown |
| HIS-03 | 4 | 1. Review productivity · 2. Set daily goals · 3. Set weekly goals · 4. Earn Karma |
| HIS-04 | 2 | 1. Set user status · 2. Pause Karma |
| HIS-05 | 1 | 1. Inspect personal project progress and risks |
| HIS-06 | 5 | 1. Customize sidebar · 2. Configure mobile tabs · 3. Choose home view · 4. Apply themes · 5. Change app icon |
| HIS-07 | 3 | 1. Navigate by keyboard · 2. Reorder by keyboard · 3. Print |
| HIS-08 | 2 | 1. Use touch gestures · 2. Operate accessible mobile controls |
| PLT-01 | 3 | 1. Read offline · 2. Write offline · 3. Synchronize after reconnect |
| PLT-02 | 2 | 1. Follow web deep links · 2. Open app-specific links |
| PLT-03 | 1 | 1. Record audio comments |
| PLT-04 | 1 | 1. Dictate directly into task creation |
| PLT-05 | 3 | 1. Extract tasks from text · 2. Extract from images · 3. Extract from documents |
| PLT-06 | 2 | 1. Create filters with assistance · 2. Process email with assistance |
| PLT-07 | 2 | 1. Generate daily ZIP backup · 2. Generate a manual ZIP backup |
| PLT-08 | 2 | 1. Export project CSV · 2. Import project CSV |
| PLT-09 | 1 | 1. Export personal data as JSON |
| PLT-10 | 2 | 1. Import Microsoft To Do · 2. Import Apple Reminders |
| PLT-11 | 4 | 1. Use REST API · 2. Sync changes via API · 3. Authorize clients via OAuth · 4. Receive webhooks |
| PLT-12 | 2 | 1. Use MCP tools · 2. Use standalone CLI |
| COL-01 | 1 | 1. Share a personal project |
| COL-02 | 3 | 1. Browse workspace · 2. Preview project · 3. Join project |
| COL-03 | 2 | 1. Publish to team · 2. Restrict project |
| COL-04 | 3 | 1. Enforce admin permissions · 2. Enforce member permissions · 3. Enforce guest permissions |
| COL-05 | 3 | 1. Invite by email · 2. Invite by link · 3. Invite the whole team |
| COL-06 | 1 | 1. Set automatic acceptance preference |
| COL-07 | 2 | 1. Manage guests · 2. Prohibit external guests |
| COL-08 | 2 | 1. Change default visibility · 2. Set default collaborators |
| COL-09 | 3 | 1. Assign one owner · 2. Bulk assign · 3. Review Assigned |
| COL-10 | 1 | 1. Direct a reminder to a collaborator |
| COL-11 | 3 | 1. Discuss shared tasks · 2. Mention people · 3. Route reply notifications |
| COL-12 | 1 | 1. Save view defaults for everyone |
| COL-13 | 1 | 1. Share a team filter with scoped results |
| COL-14 | 2 | 1. Inspect team activity · 2. Report by team |
| COL-15 | 2 | 1. Browse People · 2. Drill into workload |
| COL-16 | 2 | 1. Explain team project health · 2. Inspect assignment widget |
| COL-17 | 2 | 1. Manage team folders · 2. Sort team projects |
| COL-18 | 1 | 1. Reuse shared templates |
| COL-19 | 2 | 1. Move personal project into team · 2. Move team project back |
| COL-20 | 3 | 1. Remove access · 2. Leave · 3. Delete team project |
| ADM-01 | 3 | 1. Manage team billing · 2. Prorate seats · 3. Convert personal credits |
| ADM-02 | 2 | 1. Link company domain · 2. Discover teams by domain |
| ADM-03 | 3 | 1. Start a trial · 2. Freeze after downgrade · 3. Preserve legacy entitlements |
| ADM-04 | 4 | 1. Authenticate · 2. Use TOTP · 3. Revoke sessions · 4. Verify SOC 2 evidence |
| EXP-01 | 1 | 1. Run automations |
| EXP-02 | 1 | 1. Publish a public project |
| EXP-03 | 2 | 1. Drag a task into a new window · 2. Drag a project into a new window |
| EXP-04 | 1 | 1. Customize extraction instructions |
| EXP-05 | 1 | 1. Opt in to experimental features |
| EXT-01 | 2 | 1. Render extension cards · 2. Use extension bridges |
| EXT-02 | 5 | 1. Capture in Chrome · 2. Capture Gmail messages · 3. Capture in Edge · 4. Capture in Firefox · 5. Capture in Safari |
| NAT-01 | 2 | 1. Trigger global capture · 2. Toggle window globally |
| NAT-02 | 4 | 1. Use multiple windows · 2. Keep on top · 3. Start at login · 4. Show count badge |
| NAT-03 | 1 | 1. Launch voice capture globally |
| NAT-04 | 3 | 1. Use Android widgets · 2. Use Quick Settings tile · 3. Use launcher shortcuts |
| NAT-05 | 2 | 1. Use Wear OS app · 2. Dictate on Wear OS |
| NAT-06 | 3 | 1. Share a link on mobile · 2. Share a file on mobile · 3. Drag the add control |
| NAT-07 | 6 | 1. Use iOS widgets · 2. Use iPadOS widgets · 3. Use Control Center · 4. Use context menus · 5. Use Quick Note · 6. Use Live Text |
| NAT-08 | 2 | 1. Invoke Siri · 2. Run Apple Shortcuts |
| NAT-09 | 2 | 1. Use Apple Watch app · 2. Capture by voice on watchOS |
| CMP-01 | 1 | 1. Use companion team chat |
| INT-01 | 12 | 1. Find agent connectors · 2. Find automation connectors · 3. Find browser connectors · 4. Find calendar connectors · 5. Find email connectors · 6. Find messaging connectors · 7. Find note connectors · 8. Find productivity connectors · 9. Find project connectors · 10. Find task connectors · 11. Find time trackers · 12. Find extensions |
