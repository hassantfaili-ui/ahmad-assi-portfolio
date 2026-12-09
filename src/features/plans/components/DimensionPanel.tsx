'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { runAction } from '@/lib/action-result';

import { addDimension, deleteDimension, saveDimension } from '../actions';
import { MISMATCH_M, distance, mismatch, parseMetres, validateDimension, type Errors } from '../form';
import type { DimensionRecord } from '../queries';

type Draft = { ax: number; ay: number; bx: number; by: number };

/**
 * A taped length against the plan.
 *
 * New: the two ends were just picked, so this asks only for the number on the
 * tape. Existing: the same, plus who added it and a way to remove it.
 */
export function DimensionPanel({
  building,
  draft,
  existing,
  onDone,
}: {
  building: string;
  draft?: Draft;
  existing?: DimensionRecord;
  onDone: () => void;
}) {
  const router = useRouter();
  const { push } = useToast();
  const [measured, setMeasured] = useState(existing?.measuredM?.toString() ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, startBusy] = useTransition();
  const [confirming, setConfirming] = useState(false);

  const points = existing ?? draft;
  if (!points) return null;
  const traced = existing?.tracedM ?? distance(points.ax, points.ay, points.bx, points.by);
  const typed = parseMetres(measured);
  const diff = typed !== null && !Number.isNaN(typed) ? mismatch(traced, typed) : null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!points) return;
    const found = validateDimension({ ...points, measured, note });
    setErrors(found);
    if (Object.keys(found).length) return;
    startBusy(async () => {
      const result = await runAction<unknown>(() =>
        existing
          ? saveDimension(building, existing.id, measured, note)
          : addDimension(building, { ...points, measured, note }),
      );
      if (!result.ok) {
        setErrors(result.errors ?? {});
        push(result.message ?? 'That did not save.', 'error');
        return;
      }
      push(existing ? 'Dimension saved.' : 'Dimension added to the plan.');
      router.refresh();
      onDone();
    });
  }

  function remove() {
    if (!existing) return;
    startBusy(async () => {
      const result = await runAction(() => deleteDimension(building, existing.id));
      if (!result.ok) {
        push(result.message ?? 'That did not delete.', 'error');
        return;
      }
      push('Dimension deleted.');
      router.refresh();
      onDone();
    });
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{existing ? 'Measured dimension' : 'New dimension'}</h2>
          <p className="mt-0.5 text-sm text-neutral-600">
            On the plan this is <strong className="whitespace-nowrap">{traced.toFixed(2)} m</strong>. Type what the tape
            says.
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {existing ? 'Close' : 'Cancel'}
        </Button>
      </header>

      {errors.points ? (
        <p role="alert" className="text-sm font-medium text-red-600">
          {errors.points}
        </p>
      ) : null}

      <Field label="Measured length (m)" htmlFor="dim-measured" error={errors.measured} hint="Leave empty to mark it as still to measure.">
        <Input value={measured} onChange={(e) => setMeasured(e.target.value)} inputMode="decimal" placeholder={traced.toFixed(2)} autoFocus />
      </Field>
      {diff !== null ? (
        <p className={`text-sm ${Math.abs(diff) > MISMATCH_M ? 'text-red-700' : 'text-green-800'}`} aria-live="polite">
          {Math.abs(diff) > MISMATCH_M
            ? `${diff > 0 ? 'Longer' : 'Shorter'} than the plan by ${Math.abs(diff).toFixed(2)} m. The drawing will be corrected in the next update.`
            : 'Matches the plan within 5 cm.'}
        </p>
      ) : null}
      <Field label="Note" htmlFor="dim-note" error={errors.note} hint="Optional: what was measured, such as face of wall to face of wall.">
        <Input value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : existing ? 'Save dimension' : 'Add to plan'}
        </Button>
        {existing && !confirming ? (
          <Button type="button" variant="ghost" onClick={() => setConfirming(true)} disabled={busy}>
            Delete
          </Button>
        ) : null}
        {existing && confirming ? (
          <span className="flex items-center gap-2 text-sm">
            Delete this dimension?
            <Button type="button" variant="destructive" size="sm" onClick={remove} disabled={busy}>
              Delete
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              Keep
            </Button>
          </span>
        ) : null}
      </div>
      {existing ? (
        <p className="text-xs text-neutral-500">
          Added by {existing.createdBy}
          {existing.updatedBy && existing.updatedBy !== existing.createdBy ? `, last changed by ${existing.updatedBy}` : ''}.
        </p>
      ) : null}
    </form>
  );
}
