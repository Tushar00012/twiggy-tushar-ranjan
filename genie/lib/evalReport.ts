import type { generateText, UIMessage } from "ai";
import { GENIE_MODEL } from "./config";

type ToolCallRecord = { name: string; input: unknown; output?: unknown; error?: string };

export function buildEvalReport(result: Awaited<ReturnType<typeof generateText>>, startedAt: number) {
  const parts: UIMessage["parts"] = [];
  const toolCalls: ToolCallRecord[] = [];
  for (const step of result.steps) {
    for (const item of step.content) {
      if (item.type === "text" && item.text.trim()) {
        parts.push({ type: "text", text: item.text });
      } else if (item.type === "tool-result") {
        toolCalls.push({ name: item.toolName, input: item.input, output: item.output });
        parts.push({
          type: "dynamic-tool",
          toolName: item.toolName,
          toolCallId: item.toolCallId,
          state: "output-available",
          input: item.input,
          output: item.output,
        });
      } else if (item.type === "tool-error") {
        const errorText = item.error instanceof Error ? item.error.message : String(item.error);
        toolCalls.push({ name: item.toolName, input: item.input, error: errorText });
        parts.push({
          type: "dynamic-tool",
          toolName: item.toolName,
          toolCallId: item.toolCallId,
          state: "output-error",
          input: item.input,
          errorText,
        });
      }
    }
  }
  return {
    text: result.text,
    toolCalls,
    message: { id: crypto.randomUUID(), role: "assistant", parts } satisfies UIMessage,
    usage: {
      inputTokens: result.totalUsage.inputTokens ?? 0,
      outputTokens: result.totalUsage.outputTokens ?? 0,
    },
    steps: result.steps.length,
    latencyMs: Date.now() - startedAt,
    model: GENIE_MODEL,
  };
}
