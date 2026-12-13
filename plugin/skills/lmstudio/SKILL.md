---
name: lmstudio
description: Direct access and query to the local LM Studio LLM pool via MCP. Triggered with /lmstudio.
---

# LM Studio Direct Assistant

Use this skill whenever the user invokes `/lmstudio` or requests a direct interaction with the local LM Studio LLM pool (variable number of instances managed dynamically by the MCP connector).

## Workflow
1. Call `call_mcp_tool` with `ServerName: "lmstudio-connector_lmstudio"` (or `"lmstudio"` if registered directly) and `ToolName: "lmstudio_chat"`.
2. Pass the user's query or prompt in `prompt` (and optionally `system_prompt`, `temperature`, `max_tokens`).
3. **Do NOT pass `model`** unless the user explicitly requested a specific model ID, so the router can Round-Robin and fail over seamlessly across all healthy instances.
4. To inspect pool health, queue depth, cooldowns, or loaded models, call `lmstudio_health`, `lmstudio_pool_status`, or `lmstudio_list_models`.
5. Return the local model's response clearly formatted in chat, indicating the model used.
