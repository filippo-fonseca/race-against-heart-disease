"use client";

import { useState, useTransition, type ReactNode } from "react";
import type { SaveResult } from "@/app/plan/actions";

/** Runs a save, keeps its error, and calls `onSaved` once it went through. */
export function useSave(onSaved?: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (work: () => Promise<SaveResult>) =>
    start(async () => {
      try {
        const { error: e } = await work();
        setError(e);
        if (!e) onSaved?.();
      } catch {
        setError("It didn't save. Check your connection and try again.");
      }
    });
  return { error, pending, run };
}

export const inputClass =
  "num block w-full min-w-0 rounded-lg border-0 bg-paper px-3 py-2 text-[0.95rem] text-ink shadow-[0_0_0_1px_rgba(20,20,20,0.16)] outline-none focus:shadow-[0_0_0_2px_var(--red)]";

export function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="label">
        {label}
        {hint ? <span className="ml-1.5 normal-case !tracking-normal text-ink-faint">{hint}</span> : null}
      </span>
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

/** Small text button, used for every secondary action. */
export function TextButton({ onClick, disabled, danger, label, children }: { onClick: () => void; disabled?: boolean; danger?: boolean; label?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`label inline-flex min-h-8 items-center underline decoration-rule underline-offset-4 disabled:opacity-40 ${danger ? "!text-red" : "hover:!text-red"}`}
    >
      {children}
    </button>
  );
}

export function FormButtons({ pending, onCancel, children }: { pending: boolean; onCancel: () => void; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <button type="submit" disabled={pending} className="pill pill-red !h-9 !px-5 !text-[0.95rem] disabled:opacity-60">
        {pending ? "Saving" : "Save"}
      </button>
      <TextButton onClick={onCancel}>Cancel</TextButton>
      {children}
    </div>
  );
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-[0.95rem] text-red">
      {error}
    </p>
  ) : null;
}
