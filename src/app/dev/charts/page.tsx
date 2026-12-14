import type { Metadata } from "next";
import { notFound } from "next/navigation";
// The gallery imports the tokens itself so it renders correctly whatever the root layout loads.
import "@/styles/tokens.css";
import { Gallery } from "./Gallery";

export const metadata: Metadata = {
  title: "Chart primitives (dev)",
  robots: { index: false, follow: false },
};

/** Development gallery. Hidden on production deployments, where VERCEL_ENV is "production" at build time. */
export default function ChartsDevPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <Gallery />;
}
