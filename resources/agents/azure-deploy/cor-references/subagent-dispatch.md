# Subagent dispatch

How to run a `subagent-*.md` template when a pipeline step says to dispatch it as a subagent.

The vendored pipeline was written for Copilot CLI, where the subagent tool is `task`. VS Code chat names
its subagent tool differently, so a missing `task` tool does **not** mean subagents are unavailable.

## Pick the tool

Use the first subagent tool this session has:

| Tool | Where it exists | How to call it |
|------|-----------------|----------------|
| `runSubagent` | VS Code chat (the `agent` tool set) | Pass the full prompt. |
| `task` | Copilot CLI | Set `agent_type: "task"`. Never use `"general-purpose"`, which shares the main thread's context. |

If neither appears in your tool list, call `tool_search` with `runSubagent`, then with `task`, and activate
the one you find.

## Build the prompt

The prompt is the same whichever tool you use: the **complete and unmodified** template text between
`<<<TEMPLATE_START>>>` / `<<<TEMPLATE_END>>>`, followed by the data sections the step names.

## No subagent tool

If no subagent tool can be loaded, run the template yourself in the main thread. Follow its steps in order
and produce exactly the output it specifies, then continue the pipeline.

⛔ A missing subagent tool is never a reason to pause, to ask the user to enable a tool, or to stop the
pipeline.
