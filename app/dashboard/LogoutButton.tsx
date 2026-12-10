"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
    router.refresh();
  }

  return (
    <button onClick={logout} disabled={busy} className="rounded border px-3 py-1 disabled:opacity-50">
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}