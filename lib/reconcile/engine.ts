import type { OrderRow, PaymentRow } from "@/lib/ingest/parse";
import { DISCREPANCY_TYPES, type Discrepancy, type DiscrepancyType, type ReconciliationResult } from "./types";

// Differences up to 2 cents are treated as rounding, not as a real mismatch.
export const AMOUNT_TOLERANCE_CENTS = 2;
// Normal payments land within minutes of the order; more than 3 days is unusual.
export const LATE_SETTLEMENT_DAYS = 3;
// A payment more than 1 day before its order is also unusual.
export const EARLY_PAYMENT_DAYS = 1;

const DAY_MS = 24 * 60 * 60 * 1000;

// "119.84" -> 11984. Money is compared as integer cents so 0.1 + 0.2 problems can't appear.
export function toCents(amount: string): number {
  return Math.round(Number(amount) * 100);
}

function money(cents: number, currency: string | null): string {
  return `${(cents / 100).toFixed(2)}${currency ? " " + currency : ""}`;
}

function byOrderId(a: OrderRow, b: OrderRow) {
  return a.orderId.localeCompare(b.orderId) || a.rowNumber - b.rowNumber;
}

// Oldest first; payments with no date go last; transaction ref breaks ties.
function byProcessedAt(a: PaymentRow, b: PaymentRow) {
  const ta = a.processedAt ? Date.parse(a.processedAt) : Infinity;
  const tb = b.processedAt ? Date.parse(b.processedAt) : Infinity;
  if (ta !== tb) return ta - tb;
  return a.transactionRef.localeCompare(b.transactionRef);
}

export function reconcile(orderRows: OrderRow[], paymentRows: PaymentRow[]): ReconciliationResult {
  const discrepancies: Discrepancy[] = [];
  // actualCurrency defaults to the order's currency; only a currency mismatch overrides it.
  const add = (
    type: DiscrepancyType,
    d: Omit<Discrepancy, "type" | "severity" | "actualCurrency"> & { actualCurrency?: string | null },
  ) =>
    discrepancies.push({ type, severity: DISCREPANCY_TYPES[type].severity, ...d, actualCurrency: d.actualCurrency ?? d.currency });

  // Sort inputs first so the output never depends on file row order.
  const orders = [...orderRows].sort(byOrderId);
  const payments = [...paymentRows].sort(byProcessedAt);

  // 1. Collapse duplicate order rows. The first row is kept.
  const uniqueOrders = new Map<string, OrderRow>();
  for (const o of orders) {
    const first = uniqueOrders.get(o.orderId);
    if (!first) {
      uniqueOrders.set(o.orderId, o);
      continue;
    }
    const identical =
      first.netAmount === o.netAmount && first.currency === o.currency &&
      first.status === o.status && first.orderDate === o.orderDate;
    add("duplicate_order_row", {
      orderId: o.orderId, transactionRef: null, currency: o.currency,
      expectedCents: null, actualCents: null, atRiskCents: 0,
      details: identical
        ? `Order appears more than once in the export (rows ${first.rowNumber} and ${o.rowNumber}) with identical values. Counted once.`
        : `Order appears more than once with different values (rows ${first.rowNumber} and ${o.rowNumber}). Row ${first.rowNumber} was used; check the order system.`,
    });
  }

  // 2. Group payments by normalised order reference, and note data-quality issues on payments.
  const paymentsByOrder = new Map<string, PaymentRow[]>();
  for (const p of payments) {
    const list = paymentsByOrder.get(p.orderReference) ?? [];
    list.push(p);
    paymentsByOrder.set(p.orderReference, list);

    if (p.orderReferenceRaw !== p.orderReference) {
      add("id_format", {
        orderId: p.orderReference, transactionRef: p.transactionRef, currency: p.currency,
        expectedCents: null, actualCents: null, atRiskCents: 0,
        details: `Payment references "${p.orderReferenceRaw}"; matched to ${p.orderReference} after trimming and uppercasing.`,
      });
    }
    if (!p.processedAt) {
      add("missing_data", {
        orderId: p.orderReference, transactionRef: p.transactionRef, currency: p.currency,
        expectedCents: null, actualCents: null, atRiskCents: 0,
        details: "Payment has no processed_at date, so settlement timing can't be checked.",
      });
    }
  }

  // 3. Payments that point to no known order.
  for (const [ref, list] of paymentsByOrder) {
    if (uniqueOrders.has(ref)) continue;
    for (const p of list) {
      if (p.status !== "settled") continue;
      const cents = toCents(p.amount);
      add("orphan_payment", {
        orderId: ref, transactionRef: p.transactionRef, currency: p.currency,
        expectedCents: null, actualCents: cents, atRiskCents: cents,
        details: `A settled ${p.type} of ${money(cents, p.currency)} references ${ref}, which does not exist in the order system.`,
      });
    }
  }

  // 4. Check each order against its payments.
  const moneyIssueOrders = new Set<string>();
  let reconciledOrders = 0;
  let reconciledValueCents = 0;

  for (const order of uniqueOrders.values()) {
    const id = order.orderId;
    const cur = order.currency;
    const expected = toCents(order.netAmount);
    const related = paymentsByOrder.get(id) ?? [];
    const charges = related.filter((p) => p.type === "charge");
    const settledCharges = charges.filter((p) => p.status === "settled");
    const settledRefunds = related.filter((p) => p.type === "refund" && p.status === "settled");
    const chargedCents = settledCharges.reduce((s, p) => s + toCents(p.amount), 0);
    const refundedCents = settledRefunds.reduce((s, p) => s + toCents(p.amount), 0);
    const before = discrepancies.length;

    const missingFields = [
      !order.customerEmail && "customer_email",
      order.discount === null && "discount",
      !order.orderDate && "order_date",
    ].filter(Boolean);
    if (missingFields.length > 0) {
      add("missing_data", {
        orderId: id, transactionRef: null, currency: cur, expectedCents: null, actualCents: null, atRiskCents: 0,
        details: `Order is missing: ${missingFields.join(", ")}. Amounts are unaffected.`,
      });
    }

    if (order.status === "cancelled") {
      if (chargedCents - refundedCents > AMOUNT_TOLERANCE_CENTS) {
        const kept = chargedCents - refundedCents;
        add("charged_cancelled_order", {
          orderId: id, transactionRef: settledCharges[0].transactionRef, currency: cur,
          expectedCents: 0, actualCents: kept, atRiskCents: kept,
          details: `Order is cancelled but ${money(kept, cur)} was charged and not refunded. The customer is likely owed a refund.`,
        });
        moneyIssueOrders.add(id);
      } else {
        reconciledOrders++;
      }
      continue;
    }

    if (charges.length === 0) {
      add("missing_payment", {
        orderId: id, transactionRef: null, currency: cur,
        expectedCents: expected, actualCents: 0, atRiskCents: expected,
        details: `Order of ${money(expected, cur)} is marked ${order.status} but the processor has no charge for it.`,
      });
      moneyIssueOrders.add(id);
      continue;
    }

    if (settledCharges.length === 0) {
      const pending = charges.find((p) => p.status === "pending");
      if (pending) {
        add("pending_payment", {
          orderId: id, transactionRef: pending.transactionRef, currency: cur,
          expectedCents: expected, actualCents: 0, atRiskCents: expected,
          details: `Charge of ${money(toCents(pending.amount), pending.currency)} has not settled yet. Not collected until it does.`,
        });
      } else {
        add("failed_payment", {
          orderId: id, transactionRef: charges[0].transactionRef, currency: cur,
          expectedCents: expected, actualCents: 0, atRiskCents: expected,
          details: `Order is marked ${order.status} but its only charge(s) failed. ${money(expected, cur)} was never collected.`,
        });
      }
      moneyIssueOrders.add(id);
      continue;
    }

    // The earliest settled charge is treated as the real one.
    const charge = settledCharges[0];
    const chargeCents = toCents(charge.amount);

    if (settledCharges.length > 1) {
      const extras = settledCharges.slice(1);
      const extraCents = extras.reduce((s, p) => s + toCents(p.amount), 0);
      add("duplicate_charge", {
        orderId: id, transactionRef: extras.map((p) => p.transactionRef).join(", "), currency: cur,
        expectedCents: expected, actualCents: chargedCents, atRiskCents: extraCents,
        details: `Order was charged ${settledCharges.length} times (${settledCharges.map((p) => p.transactionRef).join(", ")}). ${money(extraCents, cur)} was collected twice and should be refunded.`,
      });
    }

    if (charge.currency !== cur) {
      add("currency_mismatch", {
        orderId: id, transactionRef: charge.transactionRef, currency: cur, actualCurrency: charge.currency,
        expectedCents: expected, actualCents: chargeCents, atRiskCents: expected,
        details: `Order is in ${cur} but was charged in ${charge.currency} (${money(chargeCents, charge.currency)}). The numbers look equal but the real value differs, so the amount collected can't be confirmed.`,
      });
    } else {
      const diff = chargeCents - expected;
      if (Math.abs(diff) > AMOUNT_TOLERANCE_CENTS) {
        add("amount_mismatch", {
          orderId: id, transactionRef: charge.transactionRef, currency: cur,
          expectedCents: expected, actualCents: chargeCents, atRiskCents: Math.abs(diff),
          details: diff > 0
            ? `Customer was overcharged by ${money(diff, cur)} (order ${money(expected, cur)}, charged ${money(chargeCents, cur)}).`
            : `Customer was undercharged by ${money(-diff, cur)} (order ${money(expected, cur)}, charged ${money(chargeCents, cur)}).`,
        });
      } else if (diff !== 0) {
        add("rounding_difference", {
          orderId: id, transactionRef: charge.transactionRef, currency: cur,
          expectedCents: expected, actualCents: chargeCents, atRiskCents: 0,
          details: `Charge differs from the order by ${money(Math.abs(diff), cur)}, within the ${AMOUNT_TOLERANCE_CENTS}-cent rounding tolerance.`,
        });
      }
    }

    if (order.status === "refunded" && chargedCents - refundedCents > AMOUNT_TOLERANCE_CENTS) {
      const gap = chargedCents - refundedCents;
      add("refund_incomplete", {
        orderId: id, transactionRef: settledRefunds.map((p) => p.transactionRef).join(", ") || null, currency: cur,
        expectedCents: chargedCents, actualCents: refundedCents, atRiskCents: gap,
        details: `Order is marked refunded, but only ${money(refundedCents, cur)} of ${money(chargedCents, cur)} was refunded. Either the customer is owed ${money(gap, cur)} or the order status is wrong.`,
      });
    }

    if (order.status === "completed" && refundedCents > 0) {
      add("refund_not_recorded", {
        orderId: id, transactionRef: settledRefunds.map((p) => p.transactionRef).join(", "), currency: cur,
        expectedCents: expected, actualCents: chargedCents - refundedCents, atRiskCents: refundedCents,
        details: `${money(refundedCents, cur)} was refunded, but the order is still marked completed, so revenue is overstated.`,
      });
    }

    if (order.orderDate && charge.processedAt) {
      const lagDays = (Date.parse(charge.processedAt) - Date.parse(order.orderDate)) / DAY_MS;
      if (lagDays > LATE_SETTLEMENT_DAYS || lagDays < -EARLY_PAYMENT_DAYS) {
        add("timing_anomaly", {
          orderId: id, transactionRef: charge.transactionRef, currency: cur,
          expectedCents: null, actualCents: null, atRiskCents: 0,
          details: lagDays > 0
            ? `Charge settled ${Math.round(lagDays)} days after the order (normal is minutes). It may fall in a different accounting period.`
            : `Charge was processed ${Math.round(-lagDays)} days before the order date.`,
        });
      }
    }

    const hasMoneyIssue = discrepancies
      .slice(before)
      .some((d) => DISCREPANCY_TYPES[d.type].category === "money");
    if (hasMoneyIssue) {
      moneyIssueOrders.add(id);
    } else {
      reconciledOrders++;
      if (order.status === "completed") reconciledValueCents += expected;
    }
  }

  // 5. Headline figures.
  const all = [...uniqueOrders.values()];
  const orphans = discrepancies.filter((d) => d.type === "orphan_payment");
  const disputedValueCents =
    all.filter((o) => moneyIssueOrders.has(o.orderId)).reduce((s, o) => s + toCents(o.netAmount), 0) +
    orphans.reduce((s, d) => s + (d.actualCents ?? 0), 0);

  return {
    discrepancies,
    summary: {
      totalOrders: all.length,
      totalOrderValueCents: all.reduce((s, o) => s + toCents(o.netAmount), 0),
      totalPayments: payments.length,
      totalChargedCents: payments
        .filter((p) => p.type === "charge" && p.status === "settled")
        .reduce((s, p) => s + toCents(p.amount), 0),
      totalRefundedCents: payments
        .filter((p) => p.type === "refund" && p.status === "settled")
        .reduce((s, p) => s + toCents(p.amount), 0),
      reconciledOrders,
      reconciledValueCents,
      disputedRecords: moneyIssueOrders.size + orphans.length,
      disputedValueCents,
      atRiskCents: discrepancies.reduce((s, d) => s + d.atRiskCents, 0),
    },
  };
}