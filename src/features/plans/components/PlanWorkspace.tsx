'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

import type { Point } from '../buildings';
import { MISMATCH_M, SQFT_PER_M2, effectiveArea, mismatch, scheduleCsv, totalsByUse } from '../form';
import type { ChangeRecord, DimensionRecord, SpaceRecord } from '../queries';

import { ACCENT, SELECTED, UNASSIGNED, colourFor } from './colours';
import { DimensionPanel } from './DimensionPanel';
import { SpacePanel } from './SpacePanel';

export interface SpaceShape {
  number: string;
  label: Point;
  boundary: Point[];
}

type Selection =
  | { kind: 'space'; number: string }
  | { kind: 'dimension'; id: string }
  | { kind: 'draft'; a: Point; b: Point }
  | null;

type Mode = 'select' | 'measure';
type ViewBox = [number, number, number, number];

const fmt = (value: number, digits = 0) =>
  value.toLocaleString('en-CA', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** How close, in screen pixels, a click must be to a wall corner to snap to it. */
const SNAP_PX = 12;
/** Within this many degrees of level or plumb, the second point is squared up. */
const SQUARE_DEG = 4;

/**
 * The floor plan workspace: the plan large on the left, and on the right
 * whatever is selected, the totals and the room schedule.
 *
 * Two modes. Select: click a room to name it, give it a use and record what was
 * measured. Measure: click two points on the plan, snapping to wall corners, and
 * type the length from the tape; it is kept beside the traced length so every
 * difference shows on the plan.
 */
export function PlanWorkspace({
  building,
  title,
  subtitle,
  source,
  extent,
  northDeg,
  grossM2,
  shapes,
  spaces,
  dimensions,
  changes,
  corners,
  email,
  today,
  children,
}: {
  building: string;
  title: string;
  subtitle: string;
  source: string;
  extent: [number, number];
  northDeg: number;
  grossM2: number;
  shapes: SpaceShape[];
  spaces: SpaceRecord[];
  dimensions: DimensionRecord[];
  changes: ChangeRecord[];
  corners: Point[];
  email: string;
  today: string;
  children: React.ReactNode;
}) {
  const pad = 3;
  const full = useMemo<ViewBox>(() => [-pad, -pad, extent[0] + pad * 2, extent[1] + pad * 2], [extent]);
  const [view, setView] = useState<ViewBox>(full);
  const [mode, setMode] = useState<Mode>('select');
  const [selection, setSelection] = useState<Selection>(null);
  const [firstPoint, setFirstPoint] = useState<Point | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [showNames, setShowNames] = useState(true);
  const [query, setQuery] = useState('');
  const [dirty, setDirty] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState({ w: 800, h: 600 });

  const byNumber = useMemo(() => new Map(spaces.map((space) => [space.number, space])), [spaces]);

  /* Leaving the page with a half typed room asks first. */
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setBoxSize({ w: box.clientWidth, h: box.clientHeight }));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  /** Metres per screen pixel at the current zoom. */
  const k = Math.max(view[2] / boxSize.w, view[3] / boxSize.h);

  const choose = useCallback(
    (next: Selection) => {
      if (dirty && !window.confirm('This room has changes that are not saved. Leave them?')) return false;
      setDirty(false);
      setSelection(next);
      return true;
    },
    [dirty],
  );

  function toPlan(clientX: number, clientY: number): Point | null {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return [point.x, point.y];
  }

  function snap(point: Point, from: Point | null): Point {
    const reach = SNAP_PX * k;
    let best: Point | null = null;
    let bestDistance = reach;
    for (const corner of corners) {
      const d = Math.hypot(corner[0] - point[0], corner[1] - point[1]);
      if (d < bestDistance) {
        best = corner;
        bestDistance = d;
      }
    }
    let [x, y] = best ?? [Math.round(point[0] * 100) / 100, Math.round(point[1] * 100) / 100];
    if (from) {
      const angle = (Math.atan2(Math.abs(y - from[1]), Math.abs(x - from[0])) * 180) / Math.PI;
      if (angle < SQUARE_DEG) y = from[1];
      else if (angle > 90 - SQUARE_DEG) x = from[0];
    }
    return [x, y];
  }

  function zoom(factor: number, clientX?: number, clientY?: number) {
    setView((current) => {
      const rect = boxRef.current?.getBoundingClientRect();
      const px = rect && clientX !== undefined ? (clientX - rect.left) / rect.width : 0.5;
      const py = rect && clientY !== undefined ? (clientY - rect.top) / rect.height : 0.5;
      const w = Math.min(full[2] * 1.5, Math.max(4, current[2] * factor));
      const h = (current[3] * w) / current[2];
      return [current[0] + (current[2] - w) * px, current[1] + (current[3] - h) * py, w, h];
    });
  }

  function flyTo(boundary: Point[]) {
    const xs = boundary.map((p) => p[0]);
    const ys = boundary.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const margin = Math.max(x1 - x0, y1 - y0) * 0.8 + 4;
    let w = x1 - x0 + margin * 2;
    let h = y1 - y0 + margin * 2;
    const aspect = boxSize.w / boxSize.h;
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;
    setView([(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]);
  }

  /* Wheel zoom needs a non passive listener, which React's onWheel is not. */
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(Math.exp(event.deltaY * 0.0015), event.clientX, event.clientY);
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  /* On a phone the form sits below the plan, so bring it into view. */
  useEffect(() => {
    if (!selection || window.matchMedia('(min-width: 1024px)').matches) return;
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selection]);

  /* Escape drops a half picked dimension. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFirstPoint(null);
        setHover(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const pinch = useRef(0);

  function onPointerDown(event: React.PointerEvent) {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved.current = 0;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }

  function onPointerMove(event: React.PointerEvent) {
    const last = pointers.current.get(event.pointerId);
    if (!last) {
      if (mode === 'measure') {
        const point = toPlan(event.clientX, event.clientY);
        if (point) setHover(snap(point, firstPoint));
      }
      return;
    }
    if (pointers.current.size === 2) {
      last.x = event.clientX;
      last.y = event.clientY;
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) zoom(pinch.current / d, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch.current = d;
      moved.current = 99;
      return;
    }
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    moved.current += Math.abs(dx) + Math.abs(dy);
    last.x = event.clientX;
    last.y = event.clientY;
    if (moved.current > 5) setView((v) => [v[0] - dx * k, v[1] - dy * k, v[2], v[3]]);
  }

  function onPointerUp(event: React.PointerEvent) {
    const tap = pointers.current.size === 1 && moved.current <= 5;
    pointers.current.delete(event.pointerId);
    pinch.current = 0;
    if (!tap || event.type !== 'pointerup') return;
    const point = toPlan(event.clientX, event.clientY);
    if (!point) return;

    if (mode === 'measure') {
      const snapped = snap(point, firstPoint);
      if (!firstPoint) {
        setFirstPoint(snapped);
      } else if (choose({ kind: 'draft', a: firstPoint, b: snapped })) {
        setFirstPoint(null);
        setHover(null);
      }
      return;
    }

    const target = document
      .elementsFromPoint(event.clientX, event.clientY)
      .find((el) => el instanceof SVGElement && (el.dataset.space || el.dataset.dimension)) as SVGElement | undefined;
    if (target?.dataset.dimension) choose({ kind: 'dimension', id: target.dataset.dimension });
    else if (target?.dataset.space) choose({ kind: 'space', number: target.dataset.space });
    else choose(null);
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return spaces.filter(
      (space) =>
        !q ||
        space.number.includes(q) ||
        space.name.toLowerCase().includes(q) ||
        space.use.toLowerCase().includes(q),
    );
  }, [spaces, query]);

  const totals = useMemo(() => totalsByUse(spaces), [spaces]);
  const first = spaces.filter((space) => space.level === 'first');
  const netFirst = first.reduce((sum, space) => sum + effectiveArea(space).m2, 0);
  const assigned = spaces.filter((space) => space.use.trim()).length;
  const measured = spaces.filter((space) => effectiveArea(space).source === 'measured').length;
  const offDimensions = dimensions.filter((d) => {
    const diff = mismatch(d.tracedM, d.measuredM);
    return diff !== null && Math.abs(diff) > MISMATCH_M;
  }).length;

  function download() {
    const blob = new Blob([scheduleCsv(spaces)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${building}-room-schedule-${today}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const selectedSpace = selection?.kind === 'space' ? byNumber.get(selection.number) : undefined;
  const selectedDimension = selection?.kind === 'dimension' ? dimensions.find((d) => d.id === selection.id) : undefined;

  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-neutral-600">{subtitle}</p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {[
            [`${fmt(grossM2)} m²`, 'first floor gross'],
            [`${fmt(netFirst)} m²`, `net, ${first.length} rooms`],
            [`${assigned} of ${spaces.length}`, 'rooms with a use'],
            [`${measured}`, 'rooms measured'],
          ].map(([value, label]) => (
            <div key={label}>
              <dt className="sr-only">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{value}</dd>
              <dd className="text-xs text-neutral-500">{label}</dd>
            </div>
          ))}
        </dl>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Floor plan" className="grid min-w-0 grid-cols-1 content-start gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="What a click does" className="flex rounded-md border border-neutral-300 bg-white p-0.5">
              {(
                [
                  ['select', 'Select rooms'],
                  ['measure', 'Measure a wall'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={mode === value}
                  onClick={() => {
                    setMode(value);
                    setFirstPoint(null);
                    setHover(null);
                  }}
                  className={cn(
                    'rounded px-3 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900',
                    mode === value ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => zoom(0.7)} aria-label="Zoom in">
              +
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => zoom(1 / 0.7)} aria-label="Zoom out">
              −
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setView(full)}>
              Fit
            </Button>
            <label className="ml-auto flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={showNames} onChange={(e) => setShowNames(e.target.checked)} className="h-4 w-4 accent-neutral-900" />
              Names on plan
            </label>
          </div>
          <p className="text-sm text-neutral-600" aria-live="polite">
            {mode === 'select'
              ? 'Click a room to name it or record measurements. Drag to move, scroll or pinch to zoom.'
              : firstPoint
                ? 'Now click the other end. It snaps to wall corners and squares up when nearly level. Escape to start again.'
                : 'Click one end of what you measured. Points snap to wall corners.'}
          </p>

          <div
            ref={boxRef}
            className={cn(
              'relative h-[70vh] min-h-[420px] touch-none select-none overflow-hidden rounded-lg border border-neutral-200 bg-white',
              mode === 'measure' ? 'cursor-crosshair' : 'cursor-grab',
            )}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => setHover(null)}
          >
            <svg ref={svgRef} viewBox={view.join(' ')} className="h-full w-full" role="img" aria-label={`${title}, ${subtitle}`}>
              <g>
                {shapes.map((shape) => {
                  const space = byNumber.get(shape.number);
                  const selected = selectedSpace?.number === shape.number;
                  return (
                    <path
                      key={shape.number}
                      data-space={shape.number}
                      d={`M${shape.boundary.map(([x, y]) => `${x},${y}`).join('L')}Z`}
                      fill={selected ? SELECTED : space ? colourFor(space.use) : UNASSIGNED}
                      stroke={selected ? ACCENT : 'none'}
                      strokeWidth={selected ? 2.5 * k : 0}
                      className={mode === 'select' ? 'cursor-pointer hover:opacity-80' : undefined}
                    />
                  );
                })}
              </g>
              {children}
              <g pointerEvents="none" fontFamily="inherit" textAnchor="middle">
                {shapes.map((shape) => {
                  const space = byNumber.get(shape.number);
                  if (!space) return null;
                  const area = effectiveArea(space);
                  /* About 12 screen pixels, but never larger than the room
                     can hold, so small rooms stay legible when zoomed in and
                     do not spill into their neighbours when zoomed out. */
                  const fit = Math.sqrt(space.tracedAreaM2) * 0.16;
                  const size = Math.max(0.3, Math.min(12 * k, fit));
                  const small = size < 9 * k;
                  const [x, y] = shape.label;
                  const name = showNames && space.name.trim() ? space.name.trim() : '';
                  return (
                    <text key={shape.number} x={x} y={y} fontSize={size} fill="#1e3a5f" style={{ paintOrder: 'stroke' }} stroke="#ffffff" strokeWidth={size * 0.25}>
                      <tspan x={x} fontWeight={700}>
                        {shape.number}
                      </tspan>
                      {name ? (
                        <tspan x={x} dy={size * 1.15} fontSize={size * 0.85}>
                          {name.length > 22 ? `${name.slice(0, 21)}…` : name}
                        </tspan>
                      ) : null}
                      {!small ? (
                        <tspan x={x} dy={size * 1.1} fontSize={size * 0.75} fontWeight={area.source === 'measured' ? 700 : 400}>
                          {fmt(area.m2)} m²{area.source === 'measured' ? ' measured' : ''}
                        </tspan>
                      ) : null}
                    </text>
                  );
                })}
              </g>
              <g>
                {dimensions.map((d) => {
                  const diff = mismatch(d.tracedM, d.measuredM);
                  const off = diff !== null && Math.abs(diff) > MISMATCH_M;
                  const colour = d.measuredM === null ? '#737373' : off ? ACCENT : '#15803d';
                  const selected = selectedDimension?.id === d.id;
                  const mx = (d.ax + d.bx) / 2;
                  const my = (d.ay + d.by) / 2;
                  const label = d.measuredM === null ? `${d.tracedM.toFixed(2)} m, to measure` : off ? `${d.measuredM.toFixed(2)} m (plan ${d.tracedM.toFixed(2)})` : `${d.measuredM.toFixed(2)} m`;
                  return (
                    <g key={d.id}>
                      <line x1={d.ax} y1={d.ay} x2={d.bx} y2={d.by} stroke={colour} strokeWidth={(selected ? 3.5 : 2) * k} />
                      <circle cx={d.ax} cy={d.ay} r={3 * k} fill={colour} />
                      <circle cx={d.bx} cy={d.by} r={3 * k} fill={colour} />
                      <line data-dimension={d.id} x1={d.ax} y1={d.ay} x2={d.bx} y2={d.by} stroke="transparent" strokeWidth={14 * k} className="cursor-pointer" />
                      <text x={mx} y={my - 6 * k} fontSize={12 * k} textAnchor="middle" fill={colour} fontWeight={600} stroke="#ffffff" strokeWidth={3 * k} style={{ paintOrder: 'stroke' }} pointerEvents="none">
                        {label}
                      </text>
                    </g>
                  );
                })}
                {selection?.kind === 'draft' ? (
                  <line x1={selection.a[0]} y1={selection.a[1]} x2={selection.b[0]} y2={selection.b[1]} stroke={ACCENT} strokeWidth={2.5 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
                ) : null}
                {mode === 'measure' && firstPoint ? (
                  <>
                    <circle cx={firstPoint[0]} cy={firstPoint[1]} r={4 * k} fill={ACCENT} />
                    {hover ? (
                      <>
                        <line x1={firstPoint[0]} y1={firstPoint[1]} x2={hover[0]} y2={hover[1]} stroke={ACCENT} strokeWidth={2 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
                        <text x={hover[0] + 8 * k} y={hover[1] - 8 * k} fontSize={13 * k} fill={ACCENT} fontWeight={600} stroke="#ffffff" strokeWidth={3 * k} style={{ paintOrder: 'stroke' }}>
                          {Math.hypot(hover[0] - firstPoint[0], hover[1] - firstPoint[1]).toFixed(2)} m
                        </text>
                      </>
                    ) : null}
                  </>
                ) : null}
                {mode === 'measure' && hover ? <circle cx={hover[0]} cy={hover[1]} r={4 * k} fill="none" stroke={ACCENT} strokeWidth={1.5 * k} /> : null}
              </g>
            </svg>
            <ScaleBar metresPerPx={k} />
            <svg viewBox="-30 -30 60 60" className="pointer-events-none absolute bottom-3 right-3 h-12 w-12 text-neutral-800" aria-label={`North is about ${northDeg} degrees clockwise from the top`}>
              <g transform={`rotate(${northDeg})`}>
                <circle r="24" fill="white" stroke="currentColor" strokeWidth="1.5" />
                <path d="M0,-22 L7,6 L0,0 Z" fill="currentColor" />
                <path d="M0,-22 L-7,6 L0,0 Z" fill="white" stroke="currentColor" strokeWidth="1.5" />
              </g>
            </svg>
          </div>
          <p className="text-xs text-neutral-500">{source}</p>
        </section>

        <aside className="grid min-w-0 grid-cols-1 content-start gap-6">
          <div ref={panelRef} className="scroll-mt-4 rounded-lg border border-neutral-200 bg-white p-4">
            {selectedSpace ? (
              <SpacePanel
                key={`${selectedSpace.number}-${selectedSpace.updatedAt}`}
                building={building}
                space={selectedSpace}
                email={email}
                today={today}
                onDirtyChange={setDirty}
                onClose={() => choose(null)}
              />
            ) : selection?.kind === 'draft' ? (
              <DimensionPanel
                key={`${selection.a.join()}-${selection.b.join()}`}
                building={building}
                draft={{ ax: selection.a[0], ay: selection.a[1], bx: selection.b[0], by: selection.b[1] }}
                onDone={() => setSelection(null)}
              />
            ) : selectedDimension ? (
              <DimensionPanel key={`${selectedDimension.id}-${selectedDimension.updatedAt}`} building={building} existing={selectedDimension} onDone={() => setSelection(null)} />
            ) : (
              <div>
                <h2 className="text-lg font-semibold tracking-tight">Nothing selected</h2>
                <p className="mt-1 text-sm text-neutral-600">
                  Click a room on the plan or in the list below to name it, give it a use, or type what was measured. Switch to
                  Measure a wall to record a taped length.
                </p>
                <p className="mt-3 text-sm text-neutral-600">
                  {dimensions.length
                    ? `${dimensions.length} measured ${dimensions.length === 1 ? 'dimension' : 'dimensions'} on the plan, ${offDimensions} differing from the trace by more than 5 cm.`
                    : 'No dimensions measured yet.'}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Area by use</h2>
              <Button type="button" variant="outline" size="sm" onClick={download}>
                Download schedule (CSV)
              </Button>
            </div>
            {totals.length ? (
              <ul className="mt-3 grid gap-1.5 text-sm">
                {totals.map((total) => (
                  <li key={total.use} className="flex items-center gap-2">
                    <span className="h-3 w-3 flex-none rounded-sm border border-neutral-300" style={{ background: colourFor(total.use) }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{total.use}</span>
                    <span className="text-neutral-500">
                      {total.rooms} {total.rooms === 1 ? 'room' : 'rooms'}
                    </span>
                    <span className="w-24 text-right font-medium tabular-nums">{fmt(total.m2)} m²</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-neutral-600">No uses yet. Give a room a proposed use and the totals appear here.</p>
            )}
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white">
            <div className="flex items-center gap-3 border-b border-neutral-200 p-3">
              <h2 className="text-base font-semibold">Rooms</h2>
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a number, name or use" aria-label="Find a room" className="h-8" />
            </div>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white text-left text-xs text-neutral-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Room</th>
                    <th className="px-3 py-2 font-medium">Name and use</th>
                    <th className="px-3 py-2 text-right font-medium">m²</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((space) => {
                    const area = effectiveArea(space);
                    const shape = shapes.find((s) => s.number === space.number);
                    const selected = selectedSpace?.number === space.number;
                    return (
                      <tr key={space.number} className={cn('border-t border-neutral-100', selected && 'bg-red-50')}>
                        <td className="px-3 py-1.5">
                          <button
                            type="button"
                            className="font-semibold text-[#1e3a5f] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
                            onClick={() => {
                              if (choose({ kind: 'space', number: space.number }) && shape) flyTo(shape.boundary);
                            }}
                          >
                            {space.number}
                          </button>
                        </td>
                        <td className="px-3 py-1.5">
                          <span className="flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 flex-none rounded-sm border border-neutral-300" style={{ background: colourFor(space.use) }} aria-hidden="true" />
                            <span className="truncate">{[space.name, space.use].filter(Boolean).join(', ') || <span className="text-neutral-400">Not named</span>}</span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
                          {fmt(area.m2)}
                          {area.source === 'measured' ? <span className="ml-1 text-xs font-medium text-green-800" title="Measured on site">✓</span> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!rows.length ? <p className="p-3 text-sm text-neutral-600">No room matches “{query}”.</p> : null}
            </div>
            <p className="border-t border-neutral-200 px-3 py-2 text-xs text-neutral-500">
              ✓ measured on site. Others use the traced area. {fmt(netFirst * SQFT_PER_M2)} ft² net on the first floor.
            </p>
          </div>

          <details className="rounded-lg border border-neutral-200 bg-white p-4">
            <summary className="cursor-pointer text-base font-semibold">Recent changes</summary>
            {changes.length ? (
              <ol className="mt-3 grid gap-2 text-sm">
                {changes.map((change) => (
                  <li key={change.id}>
                    <span className="text-neutral-500">
                      {new Date(change.at).toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' })}
                      , {change.actor}
                    </span>
                    <br />
                    {change.summary}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-sm text-neutral-600">Nothing has been changed yet.</p>
            )}
          </details>
        </aside>
      </div>
    </div>
  );
}

function ScaleBar({ metresPerPx }: { metresPerPx: number }) {
  const steps = [1, 2, 5, 10, 20, 50];
  const metres = steps.find((step) => step / metresPerPx >= 60) ?? 50;
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 rounded bg-white/90 px-2 py-1 text-xs text-neutral-700">
      {metres} m
      <div className="mt-0.5 h-1.5 border-x-2 border-b-2 border-neutral-800" style={{ width: Math.round(metres / metresPerPx) }} />
    </div>
  );
}
