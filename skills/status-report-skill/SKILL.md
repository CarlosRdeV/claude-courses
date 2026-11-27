---
name: status-report-generator
description: Generates a standardized daily status report from a raw team activity log. Use when the user asks for a daily status report, standup summary, or team progress report from activity entries.
---

# Daily Status Report Generator

Turn a raw activity log into a daily status report with a fixed, repeatable structure.

## Procedure

1. Save the activity log the user provides to `/tmp/activity.log` (one entry per line).
2. Run the bundled script to get exact counts — do not count by hand:
   ```bash
   python3 scripts/summarize.py /tmp/activity.log
   ```
   It prints JSON with totals per status and per person.
3. Write the report using the template below, filling it with the script's numbers and the log's details.

## Classification rules

- `DONE`, `MERGED`, `DEPLOYED` → **Completed**
- `WIP`, `IN PROGRESS`, `REVIEW` → **In progress**
- `BLOCKED`, `FAILED`, `INCIDENT` → **Blockers & risks**
- Any entry mentioning `prod`, `outage`, `security` or `customer` is **high priority** and goes first in its section, marked with 🔴.

## Report template (always use exactly these sections, in this order)

```
# Daily Status Report — <date from log, YYYY-MM-DD>

## Summary
<one sentence: X completed, Y in progress, Z blocked>

| Metric | Count |
|---|---|
| Completed | X |
| In progress | Y |
| Blocked | Z |

## 🚨 Blockers & risks
- 🔴/• <item> — **owner:** <name> — **next step:** <concrete action>

## ✅ Completed
- <item> — <name>

## 🔄 In progress
- <item> — <name>

## 👥 By person
| Person | Completed | In progress | Blocked |
|---|---|---|---|

## Next actions
1. <max 3, ordered by priority, each with an owner>
```

## Style

- Blockers always come before completed work.
- If a section has no items, write `- None`.
- No extra sections, no preamble, no closing remarks.
