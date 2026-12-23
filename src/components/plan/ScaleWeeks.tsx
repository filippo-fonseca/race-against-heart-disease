"use client";

import { scale } from "@/app/plan/actions";
import { ErrorLine, TextButton, useSave } from "./ui";

/** Lighter or bigger in one tap: scales the easy runs and rides still ahead. */
export function ScaleWeeks({ from, to, what }: { from: number; to: number; what: string }) {
  const { error, pending, run } = useSave();
  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-x-4">
        <span className="label">{pending ? "Saving" : "Easy runs and rides"}</span>
        {[-10, 10].map((p) => (
          <TextButton key={p} disabled={pending} label={`Make the easy runs and rides of ${what} 10% ${p < 0 ? "shorter" : "longer"}`} onClick={() => run(() => scale(from, to, p))}>
            {p < 0 ? "\u221210%" : "+10%"}
          </TextButton>
        ))}
      </span>
      <ErrorLine error={error} />
    </>
  );
}
