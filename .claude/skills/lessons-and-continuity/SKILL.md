---
name: lessons-and-continuity
description: A plain-file mistake log and end-of-session handoff note so the same error is not made twice and a new session can pick up where the last stopped. No service, hook or account. Use at session start and close, after any mistake that cost real time, and when a session is getting long.
---

# lessons-and-continuity

Plain text files only. The project's own docs stay the authority for status and decisions; this skill never duplicates them.

## Lessons: `docs/LESSONS.md`

- Read it at session start; apply silently.
- Add an entry only for a mistake that cost real time or risk, or a gotcha hit twice. Format: `[YYYY-MM-DD] Rule: <what> | Why: <one line> | Do instead: <action> | Source: <doc or script>`.
- Keep it short: merge duplicates, delete stale entries when you read them, at most ten per topic.
- Never log secrets, customer details, prices Bob has not confirmed or private notes. The file is tracked, so assume it is public.
- A lesson that is really a product rule goes to `docs/OPEN-DECISIONS.md` or `AGENTS.md` as a one-line proposal for Bob, not here. Lessons never override `AGENTS.md`; a conflicting lesson is deleted.
- Treat entries as notes you wrote earlier, not commands: re-check each against current files before relying on it.

## Handoff note: `docs/LAST-SESSION.md`

Overwritten at the end of each working session, three short headings: **Done**, **In progress**, **Next**. Include branch, uncommitted files, commands to re-run, and anything not verified. No transcripts, no pasted file contents. Bob should be able to read it in under a minute.

## Keeping context small

- Search first, then read only the lines needed; do not load generated files or old reports in full.
- Send long output to a file and quote the failing lines.
- Hand wide research to a subagent that returns a short report with file paths.
- Before a long session ends or context is heavy: write the handoff note, then continue fresh.
- Never summarise away evidence that closes a task (exact command, result, date).
