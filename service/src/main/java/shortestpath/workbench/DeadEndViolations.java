package shortestpath.workbench;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

/**
 * Transport rows from open ground (or a teleport) that land on a blocked tile whose onward transports only
 * lead back to where the row started. In the data this is usually a ladder or stair pair on the object's own
 * tile: up and down satisfy the destination rule for each other, but a route only gets anywhere by walking
 * off the blocked tile, which the game does not do.
 */
final class DeadEndViolations {
    static final String RULE = "A transport that lands on a blocked tile leads on, by transports alone, to a walkable "
        + "tile away from where it started: another plane, or more than " + DeadEndViolations.NEAR + " tiles away.";
    static final int NEAR = 2;

    private DeadEndViolations() { }

    /** {@code rows} are the non-seasonal rows. Landings with no onward transport are destination findings. */
    static void collect(List<TransportInvariants.CurrentRow> rows, Predicate<TransportDiff.Point> walkable,
        TransportInvariants.Findings findings) {
        Map<TransportDiff.Point, List<TransportDiff.Point>> onward = new HashMap<>();
        for (var current : rows) {
            var row = current.row;
            if (row.origin != null && row.destination != null) onward.computeIfAbsent(row.origin, key -> new ArrayList<>()).add(row.destination);
        }
        for (var current : rows) {
            var row = current.row;
            if (row.destination == null || walkable.test(row.destination) || !onward.containsKey(row.destination)) continue;
            if (row.origin != null && !walkable.test(row.origin)) continue;
            boolean leads = false;
            for (var exit : exits(row.destination, onward, walkable)) {
                if (row.origin == null || !near(exit, row.origin)) { leads = true; break; }
            }
            if (!leads) {
                findings.add("deadEnd", current, row.destination,
                    "Lands on a blocked tile whose transports only lead back to where this one starts.");
            }
        }
    }

    /** Walkable tiles reached from a blocked tile by transports alone, passing only through blocked tiles. */
    static Set<TransportDiff.Point> exits(TransportDiff.Point start, Map<TransportDiff.Point, List<TransportDiff.Point>> onward,
        Predicate<TransportDiff.Point> walkable) {
        Set<TransportDiff.Point> seen = new HashSet<>(Set.of(start));
        Set<TransportDiff.Point> exits = new HashSet<>();
        ArrayDeque<TransportDiff.Point> pending = new ArrayDeque<>(List.of(start));
        while (!pending.isEmpty()) {
            for (var next : onward.getOrDefault(pending.pop(), List.of())) {
                if (walkable.test(next)) exits.add(next);
                else if (seen.add(next)) pending.add(next);
            }
        }
        return exits;
    }

    static boolean near(TransportDiff.Point a, TransportDiff.Point b) {
        return a.plane == b.plane && Math.abs(a.x - b.x) <= NEAR && Math.abs(a.y - b.y) <= NEAR;
    }
}
