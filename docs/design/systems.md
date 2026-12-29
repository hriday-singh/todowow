# TodoWow design system shortlist

29 December 2026 · D04 · [Decisions](../DECISIONS.md) · [Original product references](direction.html)

**I recommend ReUI with Base UI.** Todoist is the sole visual guide. Keep the emphasis on the task title, a clear completion circle, quiet separators and a consistent place to change views. ReUI covers the most work behind those views, especially moving between day and week, reorganizing cards and expanding branches. Adapt the controls to the available width. Colors, type and the logo remain open.

## What to try

The links open public interactive examples. The [local captures](#local-captures) work offline. Open Board and Calendar first, then expand a tree on your phone.

| Choice | Live previews | Why choose it | What still needs work |
| --- | --- | --- | --- |
| **1 · ReUI** from Stash | [Board](https://reui.io/components/kanban/c-kanban-1) · [Tree](https://reui.io/components/tree/c-tree-2) · [Calendar](https://reui.io/components/event-calendar/c-event-calendar-1) · [Table](https://reui.io/docs/components/base/data-grid#dense-table) · [Drawer](https://reui.io/components/drawer) | The strongest match for all four views. A single project can keep the same task identities while the layout changes. | The phone controls are small. The calendar header needs to reflow. The published board stacks every group vertically. |
| **2 · Paddock** from Better Design | [Board](https://better-design.com/design-systems/paddock#kanban-board) · [Week](https://better-design.com/design-systems/paddock#week-calendar) · [Hierarchy](https://better-design.com/design-systems/paddock#run-tree) | A compact starting point with visible schedules and both light and dark tokens. Pick this if denser cards feel easier to scan. | The example gives codes, badges and owners a lot of space. Reduce those for personal tasks. The showcase alone does not establish reusable calendar or drag behavior. |
| **3 · BoardUI** from Stash | [Tree](https://www.boardui.com/components/tree-view) · [Drawer](https://www.boardui.com/components/drawer) · [Time](https://www.boardui.com/components/time-field) · [Data table](https://www.boardui.com/components/data-table) | Strong branch guides, selection controls and tabular editing. Pick this if the project hierarchy matters most. | The reviewed examples leave more work for day planning and board interactions. A date picker alone cannot time-block a day. |

## What the phone checks changed

At 390 CSS pixels the ReUI board placed its three headings at roughly 58, 410 and 762 px from the top. With many labels a jump control would save repeated scrolling. The tree expanded and collapsed on tap. Its rows were 34 px high. Calendar buttons were 28 px high. Month and Day fit the page width, but the date heading was clipped in both.

- **List and tree.** Give expand and complete separate 44 px targets. Keep long names readable. At deeper levels offer a focused branch with a visible path back. A user should never need to drag to rearrange a task.
- **Board.** Paddock showed one column and part of the next. ReUI stacked groups. I recommend one full group with direct navigation and optional swipe, preserving the selected group on return.
- **Calendar.** Start with Day on phones. Keep the full date above the timeline and move settings into the shared bottom sheet. Make unscheduled work reachable. Calendar must work without Google.
- **Table.** Preserve the title and chosen columns. Let people inspect other fields in a sheet. An alternative list remains available.
- **Focus.** The timer reference was Pomodoist, example 09 in the product comparison. A compact task action and a running timer strip would leave room for Quick Add. Timer scope and behavior need owner confirmation.

These are design recommendations for review. The [release plan](../RELEASE.md) still controls milestone scope. Before pages, prove the chosen controls in both themes, at 320 px and split-window widths, with touch, keyboard, reduced motion, a visible software keyboard, swipe-down and Back dismissal.

## Local captures

Each pair shows the public demo in Chromium at two viewport widths. The images retain the source styling and sample data. They are not TodoWow mockups.

| Official example | Phone | Desktop |
| --- | --- | --- |
| ReUI board | [390 px](systems/reui-board-390.png) | [1280 px](systems/reui-board-1280.png) |
| ReUI nested tree | [390 px](systems/reui-tree-390.png) | [1280 px](systems/reui-tree-1280.png) |
| ReUI month | [390 px](systems/reui-month-390.png) | [1280 px](systems/reui-month-1280.png) |
| Paddock board | [390 px](systems/paddock-board-390.png) | [1280 px](systems/paddock-board-1280.png) |
| BoardUI tree | [390 px](systems/boardui-tree-390.png) | [1280 px](systems/boardui-tree-1280.png) |
| Intent UI tree | [390 px](systems/intent-tree-390.png) | [1280 px](systems/intent-tree-1280.png) |
| ReUI day | [390 px](systems/reui-day-390.png) | [1280 px](systems/reui-day-1280.png) |

## Other candidates and evidence

[Intent UI](https://intentui.com/docs/components/collections/tree) is a good alternative for accessible trees and [time entry](https://intentui.com/docs/components/date-and-time/time-field). [Coss UI](https://coss.com/ui/docs/components/drawer) offers swipe and adjustable drawer heights. Consider those only if the selected system leaves a gap. [Lane](https://better-design.com/design-systems/lane#kanban-board) matched the light board style, but its returned token kit had no dark theme. Paddock supplied both. ReUI publishes [light](https://reui.io/thumbnails/components/c-kanban-1-light.webp) and [dark](https://reui.io/thumbnails/components/c-kanban-1-dark.webp) board examples.

I checked the Stash entries for ReUI, Intent UI, Coss UI, BoardUI, HeroUI and the Better Design catalog against the local [ready-made systems report](file:///C:/Users/clash/stash/reports/ready-made-design-systems.md). The Stash report records prior build and theme checks. This review used the public component demos and read-only Better Design token previews. The sample images are from the linked publishers.

I checked the ReUI board, tree and month at 320, 390 and 1280 px, switched from Month to Day at 390 px, and captured Day at 390 and 1280 px. I also inspected BoardUI, Paddock and Intent UI examples at phone and desktop widths. Only sample controls were exercised. No kit was installed, no real account was opened and no physical phone, offline behavior or app integration was tested.
