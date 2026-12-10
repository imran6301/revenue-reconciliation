import Papa from "papaparse";

export class ImportError extends Error {}

export type OrderRow = {
  rowNumber: number;
  orderId: string;
  orderIdRaw: string;
  orderDate: string | null; // ISO string, UTC
  customerEmail: string | null;
  currency: string;
  grossAmount: string; // kept as a decimal string, never a float
  discount: string | null;
  netAmount: string;
  status: string;
};

export type PaymentRow = {
  rowNumber: number;
  transactionRef: string;
  processedAt: string | null;
  orderReference: string;
  orderReferenceRaw: string;
  currency: string;
  amount: string;
  fee: string;
  netSettled: string;
  type: string;
  status: string;
};

export type ParseResult<T> = { rows: T[]; warnings: string[] };

const MAX_ROWS = 10_000;
const ORDER_COLUMNS = ["order_id", "order_date", "customer_email", "currency", "gross_amount", "discount", "net_amount", "status"];
const PAYMENT_COLUMNS = ["transaction_ref", "processed_at", "order_reference", "currency", "amount", "fee", "net_settled", "type", "status"];
const AMOUNT = /^-?\d+(\.\d+)?$/;

function readCsv(text: string, required: string[], label: string): Record<string, string>[] {
  const result = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  const headers = result.meta.fields ?? [];
  const missing = required.filter((c) => !headers.includes(c));
  if (missing.length > 0) {
    throw new ImportError(`${label} is missing column(s): ${missing.join(", ")}. Did you pick the right file?`);
  }
  if (result.data.length === 0) throw new ImportError(`${label} has no data rows`);
  if (result.data.length > MAX_ROWS) throw new ImportError(`${label} has more than ${MAX_ROWS} rows`);
  return result.data;
}

// Empty or whitespace-only cells become null.
function clean(value: string | undefined): string | null {
  const t = (value ?? "").trim();
  return t === "" ? null : t;
}

// Builds a UTC date and rejects impossible dates like 31/02.
function toIso(y: number, mo: number, d: number, h: number, mi: number, s: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString();
}

// orders.csv uses "2025-04-13 07:00:00". No timezone given, so we treat it as UTC.
function parseOrderDate(v: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v);
  return m ? toIso(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] ?? 0)) : null;
}

// payments.csv uses "21/04/2025 22:05": day first (values like 21/04 prove it), treated as UTC.
function parsePaymentDate(v: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(v);
  return m ? toIso(+m[3], +m[2], +m[1], +m[4], +m[5], 0) : null;
}

export function parseOrders(text: string): ParseResult<OrderRow> {
  const records = readCsv(text, ORDER_COLUMNS, "orders.csv");
  const rows: OrderRow[] = [];
  const warnings: string[] = [];

  records.forEach((r, i) => {
    const rowNumber = i + 1;
    const orderId = clean(r.order_id)?.toUpperCase();
    const currency = clean(r.currency)?.toUpperCase();
    const gross = clean(r.gross_amount);
    const net = clean(r.net_amount);
    const discount = clean(r.discount);
    const status = clean(r.status)?.toLowerCase();

    const invalid: string[] = [];
    if (!orderId) invalid.push("order_id");
    if (!currency) invalid.push("currency");
    if (!gross || !AMOUNT.test(gross)) invalid.push("gross_amount");
    if (!net || !AMOUNT.test(net)) invalid.push("net_amount");
    if (discount && !AMOUNT.test(discount)) invalid.push("discount");
    if (!status) invalid.push("status");
    if (invalid.length > 0) {
      warnings.push(`orders.csv row ${rowNumber}: skipped, invalid ${invalid.join(", ")}`);
      return;
    }

    const rawDate = clean(r.order_date);
    const orderDate = rawDate ? parseOrderDate(rawDate) : null;
    if (rawDate && !orderDate) warnings.push(`orders.csv row ${rowNumber}: unrecognised date "${rawDate}"`);

    rows.push({
      rowNumber,
      orderId: orderId!, // the checks above guarantee these are set
      orderIdRaw: r.order_id ?? "",
      orderDate,
      customerEmail: clean(r.customer_email)?.toLowerCase() ?? null,
      currency: currency!,
      grossAmount: gross!,
      discount,
      netAmount: net!,
      status: status!,
    });
  });

  return { rows, warnings };
}

export function parsePayments(text: string): ParseResult<PaymentRow> {
  const records = readCsv(text, PAYMENT_COLUMNS, "payments.csv");
  const rows: PaymentRow[] = [];
  const warnings: string[] = [];

  records.forEach((r, i) => {
    const rowNumber = i + 1;
    const transactionRef = clean(r.transaction_ref)?.toUpperCase();
    const orderReference = clean(r.order_reference)?.toUpperCase();
    const currency = clean(r.currency)?.toUpperCase();
    const amount = clean(r.amount);
    const fee = clean(r.fee);
    const netSettled = clean(r.net_settled);
    const type = clean(r.type)?.toLowerCase();
    const status = clean(r.status)?.toLowerCase();

    const invalid: string[] = [];
    if (!transactionRef) invalid.push("transaction_ref");
    if (!orderReference) invalid.push("order_reference");
    if (!currency) invalid.push("currency");
    if (!amount || !AMOUNT.test(amount)) invalid.push("amount");
    if (!fee || !AMOUNT.test(fee)) invalid.push("fee");
    if (!netSettled || !AMOUNT.test(netSettled)) invalid.push("net_settled");
    if (type !== "charge" && type !== "refund") invalid.push("type");
    if (!status) invalid.push("status");
    if (invalid.length > 0) {
      warnings.push(`payments.csv row ${rowNumber}: skipped, invalid ${invalid.join(", ")}`);
      return;
    }

    const rawDate = clean(r.processed_at);
    const processedAt = rawDate ? parsePaymentDate(rawDate) : null;
    if (rawDate && !processedAt) warnings.push(`payments.csv row ${rowNumber}: unrecognised date "${rawDate}"`);

    rows.push({
      rowNumber,
      transactionRef: transactionRef!,
      processedAt,
      orderReference: orderReference!,
      orderReferenceRaw: r.order_reference ?? "",
      currency: currency!,
      amount: amount!,
      fee: fee!,
      netSettled: netSettled!,
      type: type!,
      status: status!,
    });
  });

  return { rows, warnings };
}