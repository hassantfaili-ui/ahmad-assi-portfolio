import type { PlanGeometry, Point } from '../buildings';

/**
 * The fixed part of a plan: walls, columns, partitions and stairs.
 *
 * A server component, rendered once into the page as SVG and handed to the
 * interactive workspace as children. None of it changes when people edit, so
 * there is no reason to ship the geometry to the browser as data and rebuild it
 * there. Units are metres; the workspace sets the viewBox around it.
 */

function ringPath(rings: Point[][]): string {
  return rings
    .filter((ring) => ring.length > 2)
    .map((ring) => `M${ring.map(([x, y]) => `${x},${y}`).join('L')}Z`)
    .join('');
}

export function PlanLayers({ geometry }: { geometry: PlanGeometry }) {
  const partitions = geometry.lines.filter((line) => line[4] === 0);
  const stairs = geometry.lines.filter((line) => line[4] === 1);
  const segments = (lines: typeof geometry.lines) =>
    lines.map(([ax, ay, bx, by]) => `M${ax},${ay}L${bx},${by}`).join('');

  return (
    <g pointerEvents="none">
      <path d={segments(stairs)} fill="none" stroke="#737373" strokeWidth={0.06} />
      <path d={segments(partitions)} fill="none" stroke="#525252" strokeWidth={0.1} />
      {geometry.circles.map(([x, y, r]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r={r} fill="none" stroke="#525252" strokeWidth={0.1} />
      ))}
      <path
        d={geometry.walls.map((wall) => ringPath(wall.rings)).join('')}
        fill="#171717"
        fillRule="evenodd"
        stroke="#171717"
        strokeWidth={0.02}
      />
      <path
        d={geometry.columns
          .map(([x, y, size]) => {
            const h = size / 2;
            return `M${x - h},${y - h}h${size}v${size}h${-size}Z`;
          })
          .join('')}
        fill="#171717"
      />
    </g>
  );
}

/** Every wall corner, for the measuring tool to snap to. Rounded to the centimetre. */
export function wallCorners(geometry: PlanGeometry): Point[] {
  const seen = new Set<string>();
  const corners: Point[] = [];
  const add = ([x, y]: Point) => {
    const key = `${x},${y}`;
    if (seen.has(key)) return;
    seen.add(key);
    corners.push([x, y]);
  };
  for (const wall of geometry.walls) for (const ring of wall.rings) ring.forEach(add);
  for (const [x, y, size] of geometry.columns) {
    const h = size / 2;
    [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]].forEach(([cx, cy]) =>
      add([Math.round(cx * 100) / 100, Math.round(cy * 100) / 100]),
    );
  }
  for (const [ax, ay, bx, by] of geometry.lines) {
    add([ax, ay]);
    add([bx, by]);
  }
  return corners;
}
