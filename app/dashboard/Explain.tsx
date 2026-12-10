"use client";

import { useCallback, useState } from "react";
import type { Explanation } from "@/lib/llm/explain";

export type ExplainState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; explanation: Explanation };

export function useExplain() {
  const [state, setState] = useState<ExplainState>({ status: "idle" });

  const run = useCallback(async (ids: string[]) => {
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.explanation) {
        setState({ status: "error", message: data.error ?? "The explanation could not be generated." });
        return;
      }
      setState({ status: "done", explanation: data.explanation });
    } catch {
      setState({ status: "error", message: "Network error. Check your connection and try again." });
    }
  }, []);

  const reset = useCallback(() => setState({ status: "idle" }), []);

  return { state, run, reset };
}

const PRIORITY_BADGE = {
  high: "bg-red-100 text-red-800",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-gray-100 text-gray-700",
};

export function ExplanationView({ state, onRetry }: { state: ExplainState; onRetry: () => void }) {
  if (state.status === "idle") return null;

  if (state.status === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-gray-600" role="status">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700" />
        Generating explanation… this usually takes a few seconds.
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">
        <span>{state.message}</span>
        <button onClick={onRetry} className="rounded border border-red-300 px-2 py-1 text-xs hover:bg-red-100">
          Try again
        </button>
      </div>
    );
  }

  const e = state.explanation;
  return (
    <div className="space-y-2 rounded border bg-white p-4 text-sm">
      <div className="flex items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${PRIORITY_BADGE[e.priority]}`}>
          {e.priority} priority
        </span>
        <span className="text-xs text-gray-500">AI-generated explanation</span>
      </div>
      <p>{e.summary}</p>
      <p>
        <span className="font-medium">Likely cause: </span>
        {e.likely_cause}
      </p>
      <div>
        <p className="font-medium">What to do</p>
        <ol className="list-decimal pl-5">
          {e.recommended_actions.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ol>
      </div>
      <p className="text-xs text-gray-500">
        Amounts and classifications come from the reconciliation engine, not the AI.
      </p>
    </div>
  );
}