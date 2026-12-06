import { useId } from "react";
import styles from "../marketplace.module.css";
import type { BuildSketch, DiscoveryPlan } from "~~/lib/discovery";

const shapes = {
  panel: (
    <>
      <path className={styles.sketchSide} d="M-27-4 5 10 28-2v6L5 16-27 2Z" />
      <path d="m-27-4 23-12 32 14L5 10Z" />
      <path fill="none" opacity=".48" d="m-18-6 27 12m-17-17 27 12" />
    </>
  ),
  stand: (
    <>
      <path className={styles.sketchSide} d="M-24-4v20l5 2V-1M2 5v20l5-2V4M25-4v16l4-2V-8" />
      <path d="m-27-8 22-12 34 12L5 6Z" />
      <path className={styles.sketchSide} d="M-27-8v5L5 11 29-3v-5L5 6Z" />
    </>
  ),
  basket: (
    <>
      <path className={styles.sketchSide} d="m-27-10 5 22 27 12 21-12 3-22L5 3Z" />
      <path d="m-27-10 23-11 33 11L5 3Z" />
      <path className={styles.sketchSide} d="m-18-10 14-7 23 8-14 7Z" />
      <path fill="none" d="m-24 0 29 13 22-12M5 3v21m-19-30 3 23m14-18 2 25m12-26-1 18" />
    </>
  ),
  fabric: (
    <>
      <path className={styles.sketchSide} d="m-26-2 2 7 29 13 23-12-1-7L5 10Z" />
      <path d="m-26-2 24-13 29 14L5 10Z" />
      <path fill="none" strokeDasharray="2 2" d="m-18-2 15-9 22 10-15 8Z" />
    </>
  ),
  rod: (
    <>
      <path className={styles.sketchSide} d="m-22-10 48 19-3 7-48-19Z" />
      <ellipse cx="24" cy="12" rx="5" ry="4" transform="rotate(23 24 12)" />
    </>
  ),
  lamp: (
    <>
      <ellipse className={styles.sketchSide} cx="-10" cy="15" rx="15" ry="7" />
      <path fill="none" strokeWidth="3" d="M-10 15V3L6-14" />
      <path d="m3-16 15-4 12 14-25 6Z" />
      <ellipse className={styles.sketchSide} cx="17" cy="-2" rx="13" ry="4" transform="rotate(-13 17 -2)" />
    </>
  ),
  pot: (
    <>
      <path className={styles.sketchSide} d="M-23-10-17 13q17 11 34 0l6-23Z" />
      <ellipse cy="-10" rx="23" ry="9" />
      <ellipse className={styles.sketchSide} cy="-10" rx="17" ry="5" />
    </>
  ),
  disc: (
    <>
      <path className={styles.sketchSide} d="M-27-4v8c0 14 54 14 54 0v-8Z" />
      <ellipse cy="-4" rx="27" ry="12" />
      <ellipse opacity=".55" fill="none" cy="-4" rx="19" ry="8" />
    </>
  ),
};

const x = (column: number) => 40 + 66 * column;
const y = (row: number) => 38 + 47 * row;
const colors = ["#b6c5a8", "#e3bea0", "#a8c6d4", "#d9cc9f", "#d0bccd"];

export function BuildSketchFigure({ sketch, items }: { sketch: BuildSketch; items: DiscoveryPlan["items"] }) {
  const arrowId = useId();
  const itemName = (item: number) => items[item - 1]?.title;
  const from = sketch.parts.find(part => part.item === sketch.join?.[0]);
  const to = sketch.parts.find(part => part.item === sketch.join?.[1]);
  let arrow: string | undefined;
  if (from && to) {
    const dx = x(to.column) - x(from.column);
    const dy = y(to.row) - y(from.row);
    // Inset the arrow from the objects so the direction remains legible between adjacent cells.
    const startX = x(from.column) + dx * 0.35;
    const startY = y(from.row) + dy * 0.35 - 2;
    const endX = x(to.column) - dx * 0.35;
    const endY = y(to.row) - dy * 0.35 - 2;
    arrow = `M${startX} ${startY}Q${(startX + endX) / 2} ${(startY + endY) / 2 - 12} ${endX} ${endY}`;
  }
  const caption = sketch.parts.map(part => `${part.item}. ${itemName(part.item)}`).join(", ");
  const columns = sketch.parts.map(part => x(part.column));
  const rows = sketch.parts.map(part => y(part.row));
  const left = Math.min(...columns);
  const right = Math.max(...columns);
  const top = Math.min(...rows);
  const bottom = Math.max(...rows);
  const width = Math.max(170, right - left + 80);
  const height = Math.max(94, bottom - top + 76);
  const viewBox = `${(left + right - width) / 2} ${(top + bottom - height) / 2} ${width} ${height}`;

  return (
    <svg
      className={styles.buildSketch}
      viewBox={viewBox}
      role="img"
      aria-label={`Sketch of ${caption}.${from && to ? ` Move ${itemName(from.item)} toward ${itemName(to.item)}.` : ""}`}
    >
      <defs>
        <marker id={arrowId} markerWidth="8" markerHeight="8" viewBox="0 0 8 8" refX="7" refY="4" orient="auto">
          <path fill="#9b4e2b" d="M0 0 8 4 0 8 2 4Z" />
        </marker>
      </defs>
      {sketch.parts.map(part => (
        <g key={part.item} transform={`translate(${x(part.column)} ${y(part.row)})`}>
          <ellipse cx="3" cy="17" rx="31" ry="8" fill="#253a2d" opacity=".1" />
          <g className={styles.sketchObject} fill={colors[part.item - 1]}>
            {shapes[part.shape]}
          </g>
          <circle className={styles.sketchLabel} cx="23" cy="-17" r="10" />
          <text className={styles.sketchNumber} x="23" y="-17" textAnchor="middle" dominantBaseline="central">
            {part.item}
          </text>
        </g>
      ))}
      {arrow && <path className={styles.sketchArrow} d={arrow} markerEnd={`url(#${arrowId})`} />}
    </svg>
  );
}
