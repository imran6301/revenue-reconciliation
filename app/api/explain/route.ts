import { getSession } from "@/lib/session";
import { ExplainError, explainDiscrepancies } from "@/lib/llm/explain";
import { loadDiscrepanciesByIds } from "@/lib/reconcile/queries";

const MAX_ITEMS = 20;

// Allow up to 30s on Vercel; the OpenAI call itself times out at 20s.
export const maxDuration = 30;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Not signed in" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const rawIds: unknown = body?.ids;
  if (!Array.isArray(rawIds) || !rawIds.every((id) => typeof id === "string" && /^\d+$/.test(id))) {
    return Response.json({ error: "Send a list of discrepancy ids" }, { status: 400 });
  }
  const ids = [...new Set(rawIds as string[])];
  if (ids.length === 0 || ids.length > MAX_ITEMS) {
    return Response.json({ error: `Choose between 1 and ${MAX_ITEMS} discrepancies` }, { status: 400 });
  }

  try {
    const items = await loadDiscrepanciesByIds(session.userId, ids);
    // Ids that belong to another user aren't found, so this also blocks cross-user access.
    if (items.length !== ids.length) {
      return Response.json(
        { error: "Some discrepancies were not found. Refresh the page and try again." },
        { status: 404 },
      );
    }
    const explanation = await explainDiscrepancies(items);
    return Response.json({ explanation });
  } catch (err) {
    if (err instanceof ExplainError) return Response.json({ error: err.message }, { status: err.status });
    console.error("Explain failed", err);
    return Response.json({ error: "Something went wrong while generating the explanation." }, { status: 500 });
  }
}