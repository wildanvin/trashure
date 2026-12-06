"use client";

import { useState } from "react";
import styles from "../marketplace.module.css";
import { type DimensionUnit, formatListingDimensions, parseListingDimensions } from "~~/lib/listing-dimensions";

export function ListingDimensions({ value, estimated }: { value: string; estimated: boolean }) {
  const measurement = parseListingDimensions(value);
  const [selectedUnit, selectUnit] = useState<DimensionUnit>();
  const unit = selectedUnit ?? measurement?.unit;
  return (
    <div className={styles.listingDimensions}>
      <p>
        <strong>{estimated ? "Estimated dimensions" : "Dimensions"}</strong>{" "}
        {measurement && unit ? formatListingDimensions(measurement, unit) : value}
      </p>
      {measurement && (
        <select
          aria-label="Show dimensions in"
          value={unit}
          onChange={event => selectUnit(event.target.value === "in" ? "in" : "cm")}
        >
          <option value="cm">cm</option>
          <option value="in">inches</option>
        </select>
      )}
    </div>
  );
}
