"use client";

import { CalendarCog, Moon, Pencil, Plus, Smile, StickyNote, Trash2, Undo2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { remove, saveBenchmark, saveBlock, saveNote, saveSettings, saveWeek, undo, type SaveResult } from "@/app/plan/actions";
import { fmtRaceTime } from "@/lib/plan/describe";
import type { Benchmark, PlanBlock, PlanNote, PlanSettings, PlanWeek } from "@/lib/plan/types";
import { TRAINING_WEEKS } from "@/lib/training/dates";
import { ItemForm, PLAN_ONLY } from "./ItemForm";
import { ErrorLine, Field, FormButtons, TextButton, inputClass, useSave } from "./ui";

/** A text button that opens a form in place, and closes it once saved. */
function Opener({ label, icon = <Pencil />, children, save, form }: { label: string; icon?: ReactNode; children?: ReactNode; save: (f: FormData) => Promise<SaveResult>; form: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { error, pending, run } = useSave(() => setOpen(false));
  if (!open) {
    return (
      <>
        {children}
        <TextButton icon={icon} onClick={() => setOpen(true)}>{label}</TextButton>
      </>
    );
  }
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    run(() => save(data));
  };
  return (
    <form onSubmit={submit} className="panel mt-3 w-full space-y-4 px-4 py-4 sm:px-5">
      {form}
      <ErrorLine error={error} />
      <FormButtons pending={pending} onCancel={() => setOpen(false)} />
    </form>
  );
}

export function AddItem({ date }: { date: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <TextButton icon={<Plus />} onClick={() => setOpen(true)}>Plan a session</TextButton>;
  return (
    <div className="neo-card add-item w-full px-4 py-5 sm:px-6">
      <h3 className="font-serif text-[1.5rem] leading-tight tracking-tight">Plan a session</h3>
      <p className="mb-5 mt-1 text-[1.02rem] text-ink-soft">{PLAN_ONLY}</p>
      <ItemForm item={null} date={date} onClose={() => setOpen(false)} />
    </div>
  );
}

export function AddNote({ date }: { date: string }) {
  return (
    <Opener
      label="Add a note"
      icon={<StickyNote />}
      save={(f) => saveNote(null, 0, date, f)}
      form={
        <Field label="Note">
          <textarea name="body" rows={3} required maxLength={8000} className={inputClass} />
        </Field>
      }
    />
  );
}

const KIND: Record<PlanNote["kind"], string> = { briefing: "Evening briefing", note: "Note", felt: "How it felt" };

const KIND_ICON: Record<PlanNote["kind"], ReactNode> = { briefing: <Moon />, note: <StickyNote />, felt: <Smile /> };

/** `plain` drops the rule and the byline, for a note that already sits in a titled widget. */
export function NoteCard({ note, readOnly = false, plain = false }: { note: PlanNote; readOnly?: boolean; plain?: boolean }) {
  const frame = plain ? "" : "border-l-2 border-red pl-4";
  const { error, pending, run } = useSave();
  const body = <p className="mt-1 mb-1 whitespace-pre-line text-[1.02rem] leading-snug text-ink">{note.body}</p>;
  const heading = plain ? null : (
    <div className="label flex items-center gap-1.5">
      <span className="neo-icon">{KIND_ICON[note.kind]}</span>
      {KIND[note.kind]} · {note.by}
    </div>
  );
  if (readOnly) {
    return (
      <div className={frame}>
        {heading}
        {body}
      </div>
    );
  }
  return (
    <div className={frame}>
      {heading}
      <Opener
        label="Edit"
        save={(f) => saveNote(note.id, note.version, note.date, f)}
        form={
          <Field label="Note">
            <textarea name="body" rows={6} required maxLength={8000} defaultValue={note.body} className={inputClass} />
          </Field>
        }
      >
        {body}
        <span className="mr-2">
          <TextButton danger icon={<Trash2 />} disabled={pending} onClick={() => run(() => remove("note", note.id))}>
            Remove
          </TextButton>
        </span>
      </Opener>
      <ErrorLine error={error} />
    </div>
  );
}

export function EditWeek({ week }: { week: PlanWeek }) {
  return (
    <Opener
      label="Edit week"
      icon={<CalendarCog />}
      save={(f) => saveWeek(week.week, week.version, f)}
      form={
        <>
          <Field label="Focus">
            <input name="focus" maxLength={200} defaultValue={week.focus} className={inputClass} />
          </Field>
          <Field label="Notes">
            <textarea name="notes" rows={2} defaultValue={week.notes ?? ""} className={inputClass} />
          </Field>
          <label className="flex items-center gap-2 text-[1rem]">
            <input type="checkbox" name="recovery" defaultChecked={week.recovery} className="h-4 w-4 accent-[var(--red)]" /> Recovery week
          </label>
        </>
      }
    />
  );
}

export function EditBlock({ block }: { block: PlanBlock }) {
  const week = (name: string, value: number) => (
    <input name={name} type="number" min={1} max={TRAINING_WEEKS} required defaultValue={value} className={inputClass} />
  );
  return (
    <Opener
      label="Edit"
      save={(f) => saveBlock(block.id, block.version, f)}
      form={
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" className="col-span-2">
            <input name="name" required maxLength={60} defaultValue={block.name} className={inputClass} />
          </Field>
          <Field label="First week">{week("startWeek", block.startWeek)}</Field>
          <Field label="Last week">{week("endWeek", block.endWeek)}</Field>
          <Field label="Focus" className="col-span-2">
            <input name="focus" defaultValue={block.focus ?? ""} className={inputClass} />
          </Field>
          <Field label="Key sessions" className="col-span-2">
            <textarea name="keySessions" rows={2} defaultValue={block.keySessions ?? ""} className={inputClass} />
          </Field>
        </div>
      }
    />
  );
}

export function AddBenchmark({ today }: { today: string }) {
  return (
    <Opener
      label="Add a test result"
      icon={<Plus />}
      save={saveBenchmark}
      form={
        <div className="grid grid-cols-2 gap-3">
          <Field label="Test">
            <select name="kind" className={inputClass}>
              <option value="ftp_w">Bike FTP</option>
              <option value="run_5k_sec">Run 5K</option>
              <option value="swim_100_sec">Swim per 100 m</option>
            </select>
          </Field>
          <Field label="Result" hint="250 or 20:30">
            <input name="value" required className={inputClass} />
          </Field>
          <Field label="Day">
            <input name="date" type="date" required defaultValue={today} className={inputClass} />
          </Field>
          <Field label="Note">
            <input name="note" maxLength={200} className={inputClass} />
          </Field>
        </div>
      }
    />
  );
}

export function RemoveBenchmark({ benchmark }: { benchmark: Benchmark }) {
  const { error, pending, run } = useSave();
  return (
    <>
      <TextButton danger icon={<Trash2 />} disabled={pending} onClick={() => run(() => remove("benchmark", benchmark.id))}>
        Remove
      </TextButton>
      <ErrorLine error={error} />
    </>
  );
}

export function EditSettings({ settings }: { settings: PlanSettings }) {
  return (
    <Opener
      label="Edit"
      save={saveSettings}
      form={
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Goal finish" hint="h:mm">
            <input name="goal" required defaultValue={fmtRaceTime(settings.goalSec)} className={inputClass} />
          </Field>
          <Field label="Weight" hint="kg">
            <input name="weightKg" required inputMode="decimal" defaultValue={settings.weightKg} className={inputClass} />
          </Field>
          <Field label="Time zone">
            <input name="timeZone" required defaultValue={settings.timeZone} className={inputClass} />
          </Field>
          <Field label="Bike threshold" hint="bpm">
            <input name="thresholdHrBike" required inputMode="numeric" defaultValue={settings.thresholdHrBike} className={inputClass} />
          </Field>
          <Field label="Run threshold" hint="bpm">
            <input name="thresholdHrRun" required inputMode="numeric" defaultValue={settings.thresholdHrRun} className={inputClass} />
          </Field>
          <Field label="Aero bars from" hint="empty if none">
            <input name="aeroBarsFrom" type="date" defaultValue={settings.aeroBarsFrom} className={inputClass} />
          </Field>
          <Field label="Standing notes" className="col-span-2 sm:col-span-3">
            <textarea name="reference" rows={10} defaultValue={settings.reference} className={inputClass} />
          </Field>
        </div>
      }
    />
  );
}

export function UndoButton({ ids }: { ids: number[] }) {
  const { error, pending, run } = useSave();
  return (
    <>
      <TextButton icon={<Undo2 />} disabled={pending} onClick={() => run(() => undo(ids))}>
        {ids.length > 1 ? `Undo all ${ids.length}` : "Undo"}
      </TextButton>
      <ErrorLine error={error} />
    </>
  );
}
