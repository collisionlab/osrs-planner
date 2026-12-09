export type RouteLineKind = "walk" | "transport" | "teleport" | "sail";

/** Production appearance shared by the Leaflet and OpenLayers maps. */
export function routeLineAppearance(kind: RouteLineKind, selected = false) {
  return {
    // Sailing in blue, as the plugin draws it, along the boat's tiles like a walk
    color: kind === "walk" ? selected ? "#fff2b0" : "#ffae47" : kind === "teleport" ? "#d7a6ff" : kind === "sail" ? selected ? "#a8d8ff" : "#4aa3ff" : "#77e2d4",
    weight: kind === "walk" || kind === "sail" ? selected ? 7 : 4 : selected ? 6 : 3,
    opacity: 1,
    lineCap: "square" as const,
    lineJoin: "miter" as const,
    dashArray: kind === "walk" || kind === "sail" ? undefined : "6 8",
  };
}

export const routeMarkers = {
  start: { label: "A", className: "route-marker start", size: 32 },
  destination: { label: "B", className: "route-marker destination", size: 32 },
  bank: { label: "◇", className: "bank-marker", size: 24 },
} as const;
