import { toolLabel, viewTool, type ToolPart, type ToolTone } from "@/lib/toolView";

const TONE: Record<ToolTone, { dot: string; text: string }> = {
  running: { dot: "bg-amber-400 animate-pulse", text: "text-slate-500" },
  ok: { dot: "bg-emerald-500", text: "text-slate-600" },
  blocked: { dot: "bg-rose-500", text: "text-rose-700" },
  error: { dot: "bg-slate-400", text: "text-slate-500" },
};

function pretty(value: unknown): string {
  const text = JSON.stringify(value, null, 2) ?? "";
  return text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text;
}

export default function ToolCallRow({ part }: { part: ToolPart }) {
  const view = viewTool(part);
  const tone = TONE[view.tone];
  const output = view.payload ? (view.payload.ok ? view.payload.data : view.payload) : part.state === "output-error" ? part.errorText : undefined;
  return (
    <details className="group rounded-lg border border-slate-200 bg-white/70 text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
        <span className="font-mono font-semibold text-slate-800">{part.toolName}</span>
        <span className="hidden text-slate-400 sm:inline">·</span>
        <span className="hidden text-slate-500 sm:inline">{toolLabel(part.toolName)}</span>
        <span className={`ml-auto truncate pl-2 ${tone.text}`}>{view.summary}</span>
        <span className="text-slate-400 transition group-open:rotate-90">›</span>
      </summary>
      <div className="grid gap-2 border-t border-slate-100 px-3 py-2">
        <div>
          <div className="mb-1 font-semibold text-slate-500">Input</div>
          <pre className="overflow-x-auto rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-700">{pretty(part.input ?? {})}</pre>
        </div>
        {output !== undefined && (
          <div>
            <div className="mb-1 font-semibold text-slate-500">Result</div>
            <pre className="max-h-64 overflow-auto rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-700">{pretty(output)}</pre>
          </div>
        )}
      </div>
    </details>
  );
}
