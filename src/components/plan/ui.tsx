"use client";

import { Check, X } from "lucide-react";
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
  "neo-field num block w-full min-w-0 px-3 py-2 text-[0.95rem] text-ink";

export function Field({ label, icon, hint, className = "", children }: { label: string; icon?: ReactNode; hint?: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="label flex items-center gap-1.5">
        {icon ? <span className="neo-icon">{icon}</span> : null}
        {label}
        {hint ? <span className="normal-case !tracking-normal text-ink-faint">{hint}</span> : null}
      </span>
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

/** Small button with an icon. `main` fills it red, for the one action that matters most where it stands. */
export function TextButton({ onClick, icon, disabled, danger, main, label, children }: { onClick: () => void; icon?: ReactNode; disabled?: boolean; danger?: boolean; main?: boolean; label?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={main ? "neo-act neo-btn-red" : "neo-act"}
      data-danger={danger || undefined}
    >
      {icon}
      {children}
    </button>
  );
}

export function FormButtons({ pending, onCancel, save = "Save", children }: { pending: boolean; save?: string; onCancel: () => void; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="submit" disabled={pending} className="neo-btn neo-btn-red px-4">
        <Check aria-hidden="true" />
        {pending ? "Saving" : save}
      </button>
      <TextButton icon={<X />} onClick={onCancel}>Cancel</TextButton>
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
