/**
 * Which workbench page a path is, for counting the tools people use (the service's
 * `workbench_views_total`, which accepts only these names).
 */
export type View = "home" | "transports" | "invariants" | "candidates" | "insets" | "benchmarks" | "underground" | "review" | "missing";

const TOOLS: View[] = ["transports", "invariants", "candidates", "insets", "benchmarks", "underground"];

export function viewOf(pathname: string): View {
  const first = pathname.split("/").filter(Boolean)[0];
  if (!first) return "home";
  if (first === "github") return "review";
  return (TOOLS as string[]).includes(first) ? first as View : "missing";
}

/** Says a page was opened; a beacon, so it doesn't hold the page up or fail it. */
export function recordView(view: View) {
  try {
    navigator.sendBeacon?.(`/api/workbench/v1/views?view=${view}`);
  } catch {
    // Counting is best effort.
  }
}
