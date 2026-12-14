import type { Metadata } from "next";
// The gallery imports the tokens itself so it renders correctly whatever the root layout loads.
import "@/styles/tokens.css";
import { Gallery } from "./Gallery";

export const metadata: Metadata = {
  title: "Chart primitives (dev)",
  robots: { index: false, follow: false },
};

export default function ChartsDevPage() {
  return <Gallery />;
}
