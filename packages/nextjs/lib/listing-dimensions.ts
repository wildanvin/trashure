export type DimensionUnit = "cm" | "in";

export function parseListingDimensions(value: string, fallbackUnit?: DimensionUnit) {
  const match = value.trim().match(/^(\d+(?:[.,]\d+)?(?:\s*[x×]\s*\d+(?:[.,]\d+)?){0,2})\s*(cm|in(?:ch(?:es)?)?|")?$/i);
  if (!match) return null;
  const unit = match[2] ? (match[2].toLowerCase() === "cm" ? "cm" : "in") : fallbackUnit;
  const values = match[1].split(/\s*[x×]\s*/i).map(part => Number(part.replace(",", ".")));
  return unit && values.every(number => Number.isFinite(number) && number > 0) ? { values, unit } : null;
}

export function formatListingDimensions(
  measurement: { values: number[]; unit: DimensionUnit },
  unit: DimensionUnit,
  includeUnit = true,
) {
  const factor = measurement.unit === unit ? 1 : unit === "in" ? 1 / 2.54 : 2.54;
  const values = measurement.values.map(value => {
    if (factor === 1) return String(value);
    const converted = value * factor;
    return String(Number(converted >= 0.01 ? converted.toFixed(2) : converted.toPrecision(2)));
  });
  return `${values.join(" × ")}${includeUnit ? ` ${unit}` : ""}`;
}
