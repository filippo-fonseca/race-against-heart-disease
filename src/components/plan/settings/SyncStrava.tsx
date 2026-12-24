"use client";

import { RefreshCw } from "lucide-react";
import { useActionState } from "react";
import { resyncStrava } from "@/app/admin/actions";
import type { ResyncState } from "@/app/admin/types";

const idle: ResyncState = { status: "idle" };

export function SyncStrava() {
  const [state, action, pending] = useActionState(resyncStrava, idle);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={pending} className="neo-act">
        <RefreshCw aria-hidden="true" className={pending ? "motion-safe:animate-spin" : ""} />
        {pending ? "Syncing" : "Sync now"}
      </button>
      {state.status === "error" ? (
        <span role="alert" className="text-[0.95rem] text-red">
          It didn&apos;t sync. {state.message}
        </span>
      ) : null}
      {state.status === "done" ? (
        <span role="status" className="text-[0.95rem] text-ink-soft">
          Synced
        </span>
      ) : null}
    </form>
  );
}
