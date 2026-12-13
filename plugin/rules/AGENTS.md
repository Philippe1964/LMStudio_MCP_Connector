# Plugin Rule: Priority Local LM Studio LLM Delegation (`lmstudio-connector`)

This rule applies across projects whenever the `lmstudio-connector` plugin is enabled, minimizing external paid token consumption by prioritizing the local LM Studio MCP pool.

## 1. Unified MCP Endpoint & Zero External Token Waste
- Delegate all cognitive workloads (code generation, refactoring, bug/test diagnostics, architecture, reviews, documentation) to `call_mcp_tool(ServerName="lmstudio-connector_lmstudio", ToolName="lmstudio_chat")` (or `ServerName="lmstudio"` if registered directly).
- Never hardcode node IPs, fixed instance counts, or model IDs: the connector dynamically handles Round-Robin rotation, work-stealing queueing, exponential cooldown, and `HALF_OPEN` recovery.
- **Strict Fallback Condition**: External LLM generation is permitted **only** when `lmstudio_chat` returns `REMOTE FALLBACK REQUIRED` (`allOffline: true`).

## 2. Mandatory Call Discipline
- **NEVER pass the `model` parameter** to `lmstudio_chat` or `lmstudio_embeddings` unless explicitly requested by the user.
- Keep prompts compact and focused with bounded `max_tokens` (`512`–`1536`), and parallelize independent subtasks across the pool.

## 3. Dedicated Subagents
- Every subagent defined or invoked **MUST have `EnableMCPTools: true`** and delegate reasoning/code/review to `lmstudio_chat`.
- Prefer the plugin's dedicated subagents:
  - `lmstudio-code-expert`: code implementation, refactoring, algorithms, and unit tests.
  - `lmstudio-qa-reviewer`: quality gate review, compiler/linter/test diagnostics, and targeted fixes.
