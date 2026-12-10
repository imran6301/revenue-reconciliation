"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type ImportResult = { orders: number; payments: number; discrepancies: number; warnings: string[] };

export default function UploadPanel() {
  const router = useRouter();
  const [ordersFile, setOrdersFile] = useState<File | null>(null);
  const [paymentsFile, setPaymentsFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function upload() {
    if (!ordersFile || !paymentsFile) return;
    setUploading(true);
    setError(null);
    setResult(null);

    const body = new FormData();
    body.append("orders", ordersFile);
    body.append("payments", paymentsFile);

    try {
      const res = await fetch("/api/import", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Import failed. Please try again.");
        return;
      }
      setResult(data);
      router.refresh(); // reload server data on the dashboard
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="rounded-lg border p-5">
      <h2 className="text-lg font-semibold">Import data</h2>
      <p className="mt-1 text-sm text-gray-600">
        Upload both files. Importing replaces any data you loaded before.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          Orders (orders.csv)
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setOrdersFile(e.target.files?.[0] ?? null)}
            className="mt-1 block w-full text-sm"
          />
        </label>
        <label className="block text-sm">
          Payments (payments.csv)
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setPaymentsFile(e.target.files?.[0] ?? null)}
            className="mt-1 block w-full text-sm"
          />
        </label>
      </div>

      <button
        onClick={upload}
        disabled={!ordersFile || !paymentsFile || uploading}
        className="mt-4 rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-50"
      >
        {uploading ? "Importing…" : "Import"}
      </button>

      {error && (
        <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-3 rounded bg-green-50 px-3 py-2 text-sm text-green-800">
                    Imported {result.orders} orders and {result.payments} payments, and found{" "}
          {result.discrepancies} discrepancies.
          {result.warnings.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-amber-800">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}