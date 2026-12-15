# Working in this project

Read [PROJECT_STATE.md](PROJECT_STATE.md) at the project root before starting or resuming work. Use it as the durable record across models and sessions. Keep paths relative to this folder so the project can be copied or renamed.

1. On the first task in a new copy, fill in the project name and the user's objective. Keep deliverables in the existing software, hardware, docs and media folders as appropriate.
2. Check active assignments, affected files and dependencies. Claim a task by recording its owner, scope and status before editing. Work within the claimed scope and coordinate overlaps with the current owner. Duplicate work only when the user requests independent attempts.
3. When multiple sessions work concurrently, designate one session or the user as coordinator. Record the coordinator in the state file. Only the coordinator edits the note during parallel work. Workers send claims and updates to the coordinator and wait for a recorded assignment before editing project files. All sessions must read the same project-root note, including sessions using separate worktrees.
4. Re-read the note before acting on another task's output. Apply steering to the active assignment and record queued requests as separate tasks with their dependencies.
5. At a pause or handoff, record status, blockers and the next concrete action. On completion, move the task to completed work with its output paths and verification results. Record decisions and their reasons so a fresh session can continue from the files.

Before claiming a task, follow [shared agent rules](../_Shared/AGENT_RULES.md). Check the current assignment, then Model preferences in PROJECT_STATE.md, then [shared model roles](../_Shared/MODEL_ROLES.md). If a sibling link is unavailable in a worktree, use the original project's shared folder under C:\Projects\_Shared. Record a pending handoff if the selected model cannot be dispatched.

For requested comparisons, keep outputs separate and log results in [model evaluations](../_Shared/MODEL_EVALUATIONS.md). Keep project-specific exceptions in PROJECT_STATE.md.
