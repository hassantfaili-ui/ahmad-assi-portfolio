'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { runAction } from '@/lib/action-result';

import { saveSpace } from '../actions';
import {
  SQFT_PER_M2,
  USES,
  effectiveArea,
  parseMetres,
  round,
  validateSpace,
  type Errors,
  type SpaceInput,
} from '../form';
import type { SpaceRecord } from '../queries';

function toInput(space: SpaceRecord): SpaceInput {
  return {
    name: space.name,
    use: space.use,
    measuredLength: space.measuredLengthM?.toString() ?? '',
    measuredWidth: space.measuredWidthM?.toString() ?? '',
    measuredArea: space.measuredAreaM2?.toString() ?? '',
    measuredBy: space.measuredBy,
    measuredOn: space.measuredOn,
    notes: space.notes,
  };
}

function same(a: SpaceInput, b: SpaceInput): boolean {
  return (Object.keys(a) as (keyof SpaceInput)[]).every((key) => a[key] === b[key]);
}

const fmt = (value: number, digits = 1) =>
  value.toLocaleString('en-CA', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/**
 * Everything recorded about one room: its name, what it is to become, and what
 * was taped on site. The area shown updates as the measurements are typed, so
 * nobody has to multiply in their head to check a number before saving it.
 */
export function SpacePanel({
  building,
  space,
  email,
  today,
  onDirtyChange,
  onClose,
}: {
  building: string;
  space: SpaceRecord;
  email: string;
  today: string;
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const { push } = useToast();
  const initial = toInput(space);
  const [form, setForm] = useState<SpaceInput>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, startSaving] = useTransition();
  const dirty = !same(form, initial);

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const set = (key: keyof SpaceInput) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const length = parseMetres(form.measuredLength);
  const width = parseMetres(form.measuredWidth);
  const typedArea = parseMetres(form.measuredArea);
  const preview = effectiveArea({
    tracedAreaM2: space.tracedAreaM2,
    measuredLengthM: length && !Number.isNaN(length) ? length : null,
    measuredWidthM: width && !Number.isNaN(width) ? width : null,
    measuredAreaM2: typedArea && !Number.isNaN(typedArea) ? typedArea : null,
  });
  const difference = preview.source === 'measured' ? round(preview.m2 - space.tracedAreaM2, 1) : null;
  const anyMeasurement = Boolean(form.measuredLength || form.measuredWidth || form.measuredArea);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    /* Who and when default to the person saving and today, the first time a
       measurement goes in, since that is nearly always who taped it. */
    const toSave: SpaceInput = {
      ...form,
      measuredBy: anyMeasurement && !form.measuredBy.trim() ? email : form.measuredBy,
      measuredOn: anyMeasurement && !form.measuredOn ? today : form.measuredOn,
    };
    const found = validateSpace(toSave);
    setErrors(found);
    if (Object.keys(found).length) return;
    startSaving(async () => {
      const result = await runAction(() => saveSpace(building, space.number, toSave, space.updatedAt));
      if (!result.ok) {
        setErrors(result.errors ?? {});
        push(result.message ?? 'That did not save.', 'error');
        return;
      }
      push(`Saved room ${space.number}.`);
      onDirtyChange(false);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Room {space.number}
            {form.name.trim() ? <span className="font-normal text-neutral-600">, {form.name.trim()}</span> : null}
          </h2>
          <p className="mt-0.5 text-sm text-neutral-600">
            {space.level === 'second' ? 'Second floor strip' : 'First floor'}. Traced area{' '}
            <span className="whitespace-nowrap">{fmt(space.tracedAreaM2)} m²</span>.
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Close room">
          Close
        </Button>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Room name" htmlFor="space-name" error={errors.name} hint="As people will call it.">
          <Input value={form.name} onChange={set('name')} placeholder="Grade 3 classroom" autoComplete="off" />
        </Field>
        <Field label="Proposed use" htmlFor="space-use" error={errors.use} hint="Pick one or type your own.">
          <Input value={form.use} onChange={set('use')} list="plan-uses" autoComplete="off" />
        </Field>
      </div>
      <datalist id="plan-uses">
        {USES.map((use) => (
          <option key={use} value={use} />
        ))}
      </datalist>

      <fieldset className="grid gap-3 rounded-md border border-neutral-200 p-3">
        <legend className="px-1 text-sm font-medium">Measured on site</legend>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Length (m)" htmlFor="space-length" error={errors.measuredLength}>
            <Input value={form.measuredLength} onChange={set('measuredLength')} inputMode="decimal" placeholder="7.25" />
          </Field>
          <Field label="Width (m)" htmlFor="space-width" error={errors.measuredWidth}>
            <Input value={form.measuredWidth} onChange={set('measuredWidth')} inputMode="decimal" placeholder="6.10" />
          </Field>
        </div>
        <Field
          label="Or the area (m²)"
          htmlFor="space-area"
          error={errors.measuredArea}
          hint="For rooms that are not rectangles. Used instead of length times width."
        >
          <Input value={form.measuredArea} onChange={set('measuredArea')} inputMode="decimal" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Measured by" htmlFor="space-by" error={errors.measuredBy}>
            <Input value={form.measuredBy} onChange={set('measuredBy')} placeholder={anyMeasurement ? email : ''} />
          </Field>
          <Field label="On" htmlFor="space-on" error={errors.measuredOn}>
            <Input type="date" value={form.measuredOn} max={today} onChange={set('measuredOn')} />
          </Field>
        </div>
        <p className="text-sm" aria-live="polite">
          Area used: <strong className="whitespace-nowrap">{fmt(preview.m2)} m²</strong>{' '}
          <span className="whitespace-nowrap text-neutral-500">({fmt(preview.m2 * SQFT_PER_M2, 0)} ft²)</span>,{' '}
          {preview.source === 'measured' ? 'from the measurements' : 'from the trace'}
          {difference !== null && difference !== 0 ? (
            <span className={Math.abs(difference) > Math.max(1, space.tracedAreaM2 * 0.05) ? 'text-red-700' : 'text-neutral-600'}>
              , {difference > 0 ? '+' : ''}
              {fmt(difference)} m² against the trace
            </span>
          ) : null}
          .
        </p>
      </fieldset>

      <Field label="Notes" htmlFor="space-notes" error={errors.notes}>
        <Textarea value={form.notes} onChange={set('notes')} rows={3} placeholder="Windows on the east wall, sink in the corner…" />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving || !dirty}>
          {saving ? 'Saving…' : dirty ? 'Save room' : 'Saved'}
        </Button>
        {dirty ? (
          <Button type="button" variant="ghost" onClick={() => { setForm(initial); setErrors({}); }}>
            Undo changes
          </Button>
        ) : null}
        {space.updatedBy ? (
          <span className="text-xs text-neutral-500">
            Last saved by {space.updatedBy},{' '}
            {new Date(space.updatedAt).toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' })}
          </span>
        ) : null}
      </div>
    </form>
  );
}
