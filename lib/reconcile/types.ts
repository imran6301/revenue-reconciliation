// Every discrepancy type the engine can produce, with fixed metadata.
// Severity is decided by type, not per row, so results stay predictable.
//   high   = money is lost or owed to a customer right now
//   medium = money is uncertain and needs someone to investigate
//   low    = amounts agree but timing is off (affects period reporting)
//   info   = no money impact; data quality only
export const DISCREPANCY_TYPES = {
  missing_payment:         { label: "Order with no payment",          category: "money",        severity: "high" },
  failed_payment:          { label: "Payment failed",                 category: "money",        severity: "high" },
  duplicate_charge:        { label: "Duplicate charge",               category: "money",        severity: "high" },
  amount_mismatch:         { label: "Amount mismatch",                category: "money",        severity: "high" },
  currency_mismatch:       { label: "Currency mismatch",              category: "money",        severity: "high" },
  charged_cancelled_order: { label: "Cancelled order was charged",    category: "money",        severity: "high" },
  refund_incomplete:       { label: "Refund smaller than charge",     category: "money",        severity: "medium" },
  refund_not_recorded:     { label: "Refund not reflected in order",  category: "money",        severity: "medium" },
  orphan_payment:          { label: "Payment with no order",          category: "money",        severity: "medium" },
  pending_payment:         { label: "Payment still pending",          category: "money",        severity: "medium" },
  timing_anomaly:          { label: "Unusual settlement timing",      category: "timing",       severity: "low" },
  rounding_difference:     { label: "Rounding difference",            category: "data_quality", severity: "info" },
  id_format:               { label: "Order reference formatting",     category: "data_quality", severity: "info" },
  duplicate_order_row:     { label: "Duplicate order row in export",  category: "data_quality", severity: "info" },
  missing_data:            { label: "Missing fields",                 category: "data_quality", severity: "info" },
} as const;

export type DiscrepancyType = keyof typeof DISCREPANCY_TYPES;
export type Severity = (typeof DISCREPANCY_TYPES)[DiscrepancyType]["severity"];

export type Discrepancy = {
  type: DiscrepancyType;
  severity: Severity;
  orderId: string | null;
  transactionRef: string | null;
   currency: string | null;       // currency of the order (expected side)
  actualCurrency: string | null; // currency of the payment (actual side)
  expectedCents: number | null; // what the order system says
  actualCents: number | null;   // what the payment processor shows
  atRiskCents: number;          // estimated money lost, owed, or uncollected
  details: string;
};

export type ReconciliationSummary = {
  totalOrders: number;          // unique orders
  totalOrderValueCents: number;
  totalPayments: number;        // payment rows (charges + refunds)
  totalChargedCents: number;    // settled charges
  totalRefundedCents: number;   // settled refunds
  reconciledOrders: number;
  reconciledValueCents: number;
  disputedRecords: number;
  disputedValueCents: number;
  atRiskCents: number;
};

export type ReconciliationResult = {
  discrepancies: Discrepancy[];
  summary: ReconciliationSummary;
};

// A discrepancy as loaded from the database for the dashboard.
// Amounts stay as decimal strings, exactly as Postgres returns NUMERIC.
export type StoredDiscrepancy = {
  id: string;
  type: DiscrepancyType;
  severity: Severity;
  orderId: string | null;
  transactionRef: string | null;
  currency: string | null;
    actualCurrency: string | null;
  expectedAmount: string | null;
  actualAmount: string | null;
  amountAtRisk: string;
  details: string;
};