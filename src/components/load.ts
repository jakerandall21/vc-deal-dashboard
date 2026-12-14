export async function load<T>(name: string): Promise<T> {
  const r = await fetch(`/api/data/${name}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  if (r.headers.get("x-data-gzip") === "1" && r.body) {
    return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return r.json();
}
