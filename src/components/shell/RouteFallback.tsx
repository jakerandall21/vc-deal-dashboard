import p from "./page.module.css";

/** Prerendered fallback for a route before its client view can read the URL. No hooks, so it works on the server. */
export function RouteFallback({ title }: { title?: string }) {
  return (
    <div className={p.pageHead}>
      {title && <h1>{title}</h1>}
      <p className={p.status}>Loading this page.</p>
    </div>
  );
}
