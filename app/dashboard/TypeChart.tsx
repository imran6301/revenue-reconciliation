"use client";

import { useMemo } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DISCREPANCY_TYPES, type DiscrepancyType, type StoredDiscrepancy } from "@/lib/reconcile/types";
import { amountToCents } from "@/lib/format";
import { SEVERITY_COLOR } from "./severity";

type Props = {
  discrepancies: StoredDiscrepancy[];
  onSelect: (type: DiscrepancyType) => void;
};

// Money at risk per discrepancy type, biggest first. Clicking a bar filters the table.
export default function TypeChart({ discrepancies, onSelect }: Props) {
  const data = useMemo(() => {
    const byType = new Map<DiscrepancyType, { count: number; cents: number }>();
    for (const d of discrepancies) {
      if (DISCREPANCY_TYPES[d.type].category !== "money") continue;
      const entry = byType.get(d.type) ?? { count: 0, cents: 0 };
      entry.count += 1;
      entry.cents += amountToCents(d.amountAtRisk);
      byType.set(d.type, entry);
    }
    return [...byType]
      .map(([type, e]) => ({
        type,
        name: `${DISCREPANCY_TYPES[type].label} (${e.count})`,
        atRisk: e.cents / 100,
        severity: DISCREPANCY_TYPES[type].severity,
      }))
      .sort((a, b) => b.atRisk - a.atRisk);
  }, [discrepancies]);

  if (data.length === 0) {
    return <p className="py-8 text-center text-sm text-gray-500">No money discrepancies found.</p>;
  }

  return (
    <div style={{ height: data.length * 40 + 40 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
          <XAxis type="number" tickFormatter={(v) => `$${v}`} fontSize={12} />
          <YAxis type="category" dataKey="name" width={240} fontSize={12} />
          <Tooltip formatter={(v) => [`$${Number(v).toFixed(2)}`, "At risk"]} />
          <Bar dataKey="atRisk" cursor="pointer" onClick={(_, index) => onSelect(data[index].type)}>
            {data.map((d) => (
              <Cell key={d.type} fill={SEVERITY_COLOR[d.severity]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}