# Mandatory Rule: Maximized Delegation to Free Internal LM Studio Pool (Zero External Token Waste)

This rule complements the global policy (`~/.gemini/config/AGENTS.md` and `local-llm-delegation` skill) and applies to the primary agent and **all subagents** operating within this workspace.

## 1. Zero External Token Waste Principle & Dynamic Pool
- All internal LLM instances served by the configured MCP router provide **100% free, unlimited, and private** inference.
- **Never hardcode** fixed node counts, backend node IPs, or model IDs: routing (Round-Robin, work-stealing queue, exponential cooldown) is handled dynamically by the connector.
- The remote cloud model acts solely as a minimal orchestrator (file I/O, shell commands, final verification).
- **Strict Fallback Condition**: External LLM generation is permitted **only** when `lmstudio_chat` returns `REMOTE FALLBACK REQUIRED` (`allOffline: true`).

## 2. Mandatory Call Discipline via `lmstudio_chat`
Call `call_mcp_tool(ServerName="lmstudio-connector_lmstudio", ToolName="lmstudio_chat")` (or `ServerName="lmstudio"` if registered directly) before executing cognitive tasks:

- **Strict `model` Omission**: NEVER pass the `model` parameter to `lmstudio_chat` or `lmstudio_embeddings` unless explicitly requested by the user.
- **Focused Parallel Prompts**: Keep prompts compact with bounded `max_tokens` (`512`–`1536`) and parallelize independent subtasks across the pool.

### Mandatory Delegation Use Cases
1. **Code Creation & Refactoring**: Business logic, types, handlers, and unit tests.
2. **Diagnostics Resolution & Test Failures**: Submit `tsc`, linter, or test errors with the minimal faulty snippet to `lmstudio_chat` for the optimal fix.
3. **Algorithmic & Architecture Reasoning**: State machine design, failover/queuing strategies, and edge cases.
4. **Test Scenarios & Documentation**: Exhaustive test suites, docstrings, and technical summaries.

## 3. Systematic Subagent Propagation
- **MCP Enabled**: Every subagent invoked or defined MUST have `EnableMCPTools: true`.
- **Injected Directive**: Every subagent prompt must explicitly instruct querying `lmstudio_chat` (without `model`) for cognitive and code generation work.
- **Dedicated Subagents**:
  - `lmstudio-code-expert`: Delegated algorithmic and code generation.
  - `lmstudio-qa-reviewer`: IDE diagnostic auditing and automated fixes.
