import styles from "../marketplace.module.css";
import type { BuildSketch, DiscoveryPlan } from "~~/lib/discovery";

const shapes = {
  panel: <path d="M-27-13h46l8 8v18h-54zM-27-5h54M19-13v8" />,
  stand: <path d="M-24-12h48v6h-48zM-16-6l-7 20m9-20 2 20M14-6l-2 20m4-20 7 20M-19 7h38" />,
  basket: <path d="M-25-11h50l-6 24h-38zM-23-3h46M-21 5h42m-31-16 3 24m7-24v24m10-24-3 24" />,
  fabric: <path d="M-25-9q12-9 25 0t25 0v21q-12 9-25 0t-25 0zM-20-6v16m40-16v16" />,
  rod: <path d="M-26-4h52v8h-52zM-22-4v8m44-8v8" />,
  lamp: <path d="M-17 14h18m-9 0v-9l9-14m-4-5h15l7 11h-22zM11-2v6" />,
  pot: <path d="M-17-11h34l-4 7h-26zM-13-4l3 17h20l3-17M-6 5h12" />,
  disc: <path d="M-25-2c0-11 50-11 50 0v6c0 11-50 11-50 0zm0 0c0 11 50 11 50 0" />,
};

const x = (column: number) => 41 + 63 * column;
const y = (row: number) => 26 + 39 * row;

export function BuildSketchFigure({ sketch, items }: { sketch: BuildSketch; items: DiscoveryPlan["items"] }) {
  const itemName = (item: number) => items[item - 1]?.title;
  const from = sketch.parts.find(part => part.item === sketch.join?.[0]);
  const to = sketch.parts.find(part => part.item === sketch.join?.[1]);
  let arrow: string | undefined;
  if (from && to) {
    const dx = x(to.column) - x(from.column);
    const dy = y(to.row) - y(from.row);
    // Inset the arrow from the objects so the direction remains legible between adjacent cells.
    const startX = x(from.column) + dx * 0.35;
    const startY = y(from.row) + dy * 0.35;
    const endX = x(to.column) - dx * 0.35;
    const endY = y(to.row) - dy * 0.35;
    const angle = Math.atan2(dy, dx);
    const wing = (offset: number) => `${endX - 6 * Math.cos(angle + offset)} ${endY - 6 * Math.sin(angle + offset)}`;
    arrow = `M${startX} ${startY}L${endX} ${endY}M${wing(-0.55)}L${endX} ${endY}L${wing(0.55)}`;
  }
  const caption = sketch.parts.map(part => `${part.item}. ${itemName(part.item)}`).join(", ");

  return (
    <svg
      className={styles.buildSketch}
      viewBox="0 0 334 132"
      role="img"
      aria-label={`Sketch of ${caption}.${from && to ? ` Move ${itemName(from.item)} toward ${itemName(to.item)}.` : ""}`}
    >
      {arrow && <path className={styles.sketchArrow} d={arrow} />}
      {sketch.parts.map(part => (
        <g key={part.item} transform={`translate(${x(part.column)} ${y(part.row)})`}>
          <g className={styles.sketchObject}>{shapes[part.shape]}</g>
          <circle className={styles.sketchLabel} cx="22" cy="-13" r="9" />
          <text className={styles.sketchNumber} x="22" y="-13" textAnchor="middle" dominantBaseline="central">
            {part.item}
          </text>
        </g>
      ))}
    </svg>
  );
}
