import type { Measure } from "@/lib/types";

import type { HistoryPoint } from "@/lib/marketHistory";
export type { HistoryPoint } from "@/lib/marketHistory";
export type HistoryPlotProps = {
  points: HistoryPoint[];
  from: number;
  to: number;
  measure: Measure;
  compare: { from: number; to: number } | null; // preceding, non-overlapping comparison
  company: string | null;
  select: (from: number, to: number) => void; // inclusive month indices
  drivers?: () => void;
  calculation: () => void;
  table: () => void; // a parent-owned accessible data dialog
  preview: (from: number, to: number) => void; // live range update while dragging
  cancel: () => void; // clear drag preview
};
