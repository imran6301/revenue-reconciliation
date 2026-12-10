import { sql } from "@/lib/db";
import { getSession } from "@/lib/session";
import { ImportError, parseOrders, parsePayments } from "@/lib/ingest/parse";

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per file

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Not signed in" }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const ordersFile = form?.get("orders");
  const paymentsFile = form?.get("payments");
  if (!(ordersFile instanceof File) || !(paymentsFile instanceof File)) {
    return Response.json({ error: "Please choose both orders.csv and payments.csv" }, { status: 400 });
  }
  if (ordersFile.size > MAX_FILE_BYTES || paymentsFile.size > MAX_FILE_BYTES) {
    return Response.json({ error: "Each file must be under 2 MB" }, { status: 413 });
  }

  try {
    const orders = parseOrders(await ordersFile.text());
    const payments = parsePayments(await paymentsFile.text());
    const userId = session.userId;
    const o = orders.rows;
    const p = payments.rows;

    // One transaction: if any statement fails, nothing changes.
    // unnest() turns the column arrays into rows, so each table is one INSERT.
    await sql.transaction([
      sql`DELETE FROM discrepancies WHERE user_id = ${userId}`,
      sql`DELETE FROM orders WHERE user_id = ${userId}`,
      sql`DELETE FROM payments WHERE user_id = ${userId}`,
      sql`
        INSERT INTO orders (user_id, row_number, order_id, order_id_raw, order_date,
          customer_email, currency, gross_amount, discount, net_amount, status)
        SELECT ${userId}::uuid, t.* FROM unnest(
          ${o.map((r) => r.rowNumber)}::int[],
          ${o.map((r) => r.orderId)}::text[],
          ${o.map((r) => r.orderIdRaw)}::text[],
          ${o.map((r) => r.orderDate)}::timestamptz[],
          ${o.map((r) => r.customerEmail)}::text[],
          ${o.map((r) => r.currency)}::text[],
          ${o.map((r) => r.grossAmount)}::numeric[],
          ${o.map((r) => r.discount)}::numeric[],
          ${o.map((r) => r.netAmount)}::numeric[],
          ${o.map((r) => r.status)}::text[]
        ) AS t`,
      sql`
        INSERT INTO payments (user_id, row_number, transaction_ref, processed_at,
          order_reference, order_reference_raw, currency, amount, fee, net_settled, type, status)
        SELECT ${userId}::uuid, t.* FROM unnest(
          ${p.map((r) => r.rowNumber)}::int[],
          ${p.map((r) => r.transactionRef)}::text[],
          ${p.map((r) => r.processedAt)}::timestamptz[],
          ${p.map((r) => r.orderReference)}::text[],
          ${p.map((r) => r.orderReferenceRaw)}::text[],
          ${p.map((r) => r.currency)}::text[],
          ${p.map((r) => r.amount)}::numeric[],
          ${p.map((r) => r.fee)}::numeric[],
          ${p.map((r) => r.netSettled)}::numeric[],
          ${p.map((r) => r.type)}::text[],
          ${p.map((r) => r.status)}::text[]
        ) AS t`,
    ]);

    return Response.json({
      ok: true,
      orders: o.length,
      payments: p.length,
      warnings: [...orders.warnings, ...payments.warnings],
    });
  } catch (err) {
    if (err instanceof ImportError) {
      return Response.json({ error: err.message }, { status: 400 });
    }
    console.error("Import failed", err);
    return Response.json({ error: "Import failed. Your previous data was not changed." }, { status: 500 });
  }
}