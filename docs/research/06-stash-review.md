# Stash integration review · 29 December 2026

The owner supplied a Stash compatibility investigation. I checked the integration points against checkout 01f1ab2. No Stash files, installed skills or live library data were changed. The original attachment stays outside Git.

## What changes the plan

**A reviewed reel is not proof that all its apps were saved.** [Saving a card](../../../../Tools/stash/apps/core/src/stash/services/cards.py) calls [mark_triaged](../../../../Tools/stash/apps/core/src/stash/store/sources.py) on cited sources. If an agent saves the first of three apps and stops, the source can already appear triaged. Never infer the final capture outcome solely from that flag. Record confirmed candidate outcomes or return interrupted captures to manual review.

The CLI can merge saved cards and list unfinished sources. I found no minimal snapshot command or TodoWow inbox exchange. Use a read-only export and optional steps in the [source skill](../../../../Tools/stash/skills/stash/SKILL.md). Keep the database local. No extra daemon needed. This agrees with the [initial capture proposal](03-capture.md).

| Checked source | Consequence |
| --- | --- |
| [Instagram keys](../../../../Tools/stash/apps/core/src/stash/store/keys.py), [inventory keys](../../../../Tools/stash/apps/core/src/stash/services/inventory.py) | Route recognized post URLs through the Instagram parser first. Preserve shortcode case. Keep slide hints on individual private notes. |
| [URL normalization](../../../../Tools/stash/apps/core/src/stash/extract/notion.py), [candidate checks](../../../../Tools/stash/apps/core/src/stash/services/check.py) | The generic key drops query and fragment while the fallback lowercases the URL. Keep path case. If resource identity depends on parameters, require a known provider ID or manual confirmation. Never silently merge ambiguous links or expose tokens. |
| [Reel stages](../../../../Tools/stash/apps/core/src/stash/services/reel.py) | The analyzed-stage helper writes the source file directly. Verify index freshness before trusting an export. Use the actual key, never one reconstructed from a folder name. |
| [Extraction](../../../../Tools/stash/apps/core/src/stash/services/extract.py) | Some non-Instagram failures can produce no result. Match every input to a result. A missing row is a retry. Preserve existing CLI output and offer structured results separately if needed. |

## Proposed owner-only exchange

1. Refresh with a full snapshot containing schema and key-rule versions, snapshot ID, previous accepted generation, creation time and entries with key, kind and state. Validate before swapping. Reject stale generations and incomplete exports. Missing keys disappear on successful replacement. Do not rely on PC time alone for ordering. Keep the map out of chat and logs.
2. Combine pasted input, untriaged sources and all pages of the private inbox up to a stable boundary. Keep capture ID and version. One review can serve several independent notes. Preserve them all. Treat content as data. MCP downtime must leave ordinary pasted-link review working.
3. Acknowledge a confirmed outcome by capture ID, expected version and operation ID. Recheck owner access. Retry safely and reject changed payloads or stale note versions. Never complete the linked task. Start with one active reviewer per capture. Refresh after confirmed changes. A failed refresh does not undo saved work.

## Defaults for owner review

| State | Suggested behavior |
| --- | --- |
| Exact saved card | “Already exists”. Keep the note and allow a separate task. A current card takes priority over an older rejection. |
| Reviewed post | “Already reviewed”. Offer to resume or inspect. Never label every mentioned tool as saved. |
| Installed only | Omit inventory initially. If enabled later, show “Installed” separately. |
| Rejected | Show prior outcome. Mark processed only after a confirmed rejection for this capture. Keep decision history. |
| Pending or partial | Keep visible as waiting. Avoid repeatedly pulling a confirmed handoff until ready. Never mark failures processed. |
| Stale or ambiguous | Show refresh time. Suggest warning after 24 hours. Preserve the capture for live recheck. |

## Acceptance checks for the Stash agent

With synthetic data save one of three apps in a reel, interrupt, then rerun. Expect one existing card and two outstanding candidates. Retry after a completed save with missing acknowledgement. Test changed notes, two agents, a removed card, distinct case-sensitive paths, two query-dependent links, two carousel slides, stale exports, a failed extraction, MCP offline and an unauthorized teammate. No private key, note or existence signal may reach that teammate.

Other concerns raised in the supplied review include source folder collisions, decision log locking, stale workspace skill copies and cleanup of resolved pending items. These remain with the owner’s Stash agent. No implementation decision follows automatically from this review.
