"use client";

import { Check, CircleCheck, Undo2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { saveSettings } from "@/app/plan/actions";
import { ErrorLine, TextButton, useSave } from "../ui";

type Input = HTMLInputElement | HTMLTextAreaElement;
const fields = (form: HTMLFormElement) => [...form.elements].filter((e): e is Input => (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) && e.name !== "");

/** One card of settings: always open to typing, with Save once something differs. */
export function SettingsForm({ title, icon, note, readOnly, children }: { title: string; icon: ReactNode; note?: string; readOnly: boolean; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  /** Fields he has typed in since the last save. Only these are sent. */
  const typed = useRef(new Set<string>());
  const changes = () => (form.current ? fields(form.current).filter((e) => typed.current.has(e.name) && e.value !== e.defaultValue) : []);
  const { error, pending, run } = useSave(() => {
    typed.current.clear();
    setSaved(true);
    setDirty(false);
  });
  // A field he once typed in keeps its text in the browser, so newer values from the server have to be put in by hand.
  useEffect(() => {
    if (!form.current) return;
    for (const e of fields(form.current)) if (!typed.current.has(e.name) && e.value !== e.defaultValue) e.value = e.defaultValue;
  });
  const onInput = (e: FormEvent<HTMLFormElement>) => {
    typed.current.add((e.target as Input).name);
    setSaved(false);
    setDirty(changes().length > 0);
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const changed = Object.fromEntries(changes().map((f) => [f.name, f.value]));
    if (Object.keys(changed).length > 0) run(() => saveSettings(changed));
  };
  return (
    <form ref={form} onSubmit={submit} onInput={onInput} aria-label={title} className="neo-card px-5 py-5 sm:px-6">
      <h2 className="flex items-center gap-2 font-serif text-[1.45rem] leading-none tracking-tight">
        <span className="neo-icon">{icon}</span>
        {title}
      </h2>
      {note ? <p className="mt-2 text-[1rem] leading-snug text-ink-soft">{note}</p> : null}
      <fieldset disabled={readOnly || pending} className="mt-4 grid grid-cols-2 items-end gap-x-3 gap-y-4">
        {children}
      </fieldset>
      <div aria-live="polite" className="empty:hidden mt-4 flex flex-wrap items-center gap-2">
        {dirty ? (
          <>
            <button type="submit" disabled={pending} className="neo-btn neo-btn-red px-4">
              <Check aria-hidden="true" />
              {pending ? "Saving" : "Save"}
            </button>
            <TextButton
              icon={<Undo2 />}
              disabled={pending}
              onClick={() => {
                form.current?.reset();
                typed.current.clear();
                setDirty(false);
              }}
            >
              Put back
            </TextButton>
            <ErrorLine error={error} />
          </>
        ) : saved ? (
          <span className="flex items-center gap-1.5 text-[1rem]">
            <CircleCheck aria-hidden="true" className="h-4 w-4 text-red" />
            Saved
          </span>
        ) : null}
      </div>
    </form>
  );
}
