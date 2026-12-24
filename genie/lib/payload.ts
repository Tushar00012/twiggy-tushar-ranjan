type McpContent = { type?: string; text?: string };
type McpResult = { structuredContent?: unknown; content?: McpContent[]; isError?: boolean };

export type ToolPayload =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string; code?: string; details?: Record<string, unknown> };

function firstText(result: McpResult): string {
  return (result.content ?? []).find((item) => item?.type === "text" && typeof item.text === "string")?.text ?? "";
}

function parseJsonAfterPrefix(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  try {
    const parsed = JSON.parse(text.slice(start));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function toolPayload(output: unknown): ToolPayload {
  if (!output || typeof output !== "object") return { ok: false, error: "No result" };
  const result = output as McpResult;
  if (result.isError) {
    const text = firstText(result);
    const parsed = parseJsonAfterPrefix(text);
    return {
      ok: false,
      error: String(parsed?.message ?? text ?? "Tool error"),
      code: typeof parsed?.error === "string" ? parsed.error : undefined,
      details: (parsed?.details as Record<string, unknown>) ?? undefined,
    };
  }
  if (result.structuredContent && typeof result.structuredContent === "object") {
    return { ok: true, data: result.structuredContent as Record<string, unknown> };
  }
  const parsed = parseJsonAfterPrefix(firstText(result));
  return parsed ? { ok: true, data: parsed } : { ok: true, data: {} };
}
