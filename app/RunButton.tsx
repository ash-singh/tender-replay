"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function RunButton({ caseId, label = "Run the test" }: { caseId: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        disabled={busy}
        className="rounded-md border border-brand-200 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50"
        onClick={async () => {
          setBusy(true); setErr(null);
          const res = await fetch("/api/run", { method: "POST", body: JSON.stringify({ caseId }) });
          setBusy(false);
          if (!res.ok) { setErr((await res.json()).error ?? "The test failed. Please try again."); return; }
          router.push(`/case/${caseId}`); router.refresh();
        }}
      >
        {busy ? "Running the test… (1 to 3 min)" : label}
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}
