"use client";

import { Minus, Plus } from "lucide-react";
import { scale } from "@/app/plan/actions";
import { ErrorLine, TextButton, useSave } from "./ui";

/** Lighter or bigger in one tap: scales the easy runs and rides still ahead. */
export function ScaleWeeks({ from, to, what }: { from: number; to: number; what: string }) {
  const { error, pending, run } = useSave();
  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="label">{pending ? "Saving" : "Easy runs and rides"}</span>
        {[-10, 10].map((p) => (
          <TextButton key={p} icon={p < 0 ? <Minus /> : <Plus />} disabled={pending} label={`Make the easy runs and rides of ${what} 10% ${p < 0 ? "shorter" : "longer"}`} onClick={() => run(() => scale(from, to, p))}>
            10%
          </TextButton>
        ))}
      </span>
      <ErrorLine error={error} />
    </>
  );
}
