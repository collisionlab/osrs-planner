package shortestpath.routeapi;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.function.IntFunction;
import net.runelite.api.Quest;
import net.runelite.api.Skill;
import shortestpath.WorldPointUtil;
import shortestpath.pathfinder.PathStep;
import shortestpath.pathfinder.BankVisitState;
import shortestpath.pathfinder.PathfinderConfig;
import shortestpath.pathfinder.PathfinderResult;
import shortestpath.pathfinder.TransportAvailability;
import shortestpath.pathfinder.sailing.SailingVessel;
import shortestpath.transport.Transport;
import shortestpath.transport.TransportType;
import shortestpath.requirement.model.ItemRequirement;
import shortestpath.requirement.model.SkillLevels;

/**
 * Turns a pathfinder result into a {@code route-api-v1} plan: consecutive walking steps become a
 * walk segment, each transport or teleport a travel segment with its requirements, each stretch aboard
 * a boat a sail segment, and the first step with the bank visited a bank segment.
 */
public final class RoutePlans {
    private static final Comparator<Transport> TRANSPORT_ORDER = Comparator
        .comparing((Transport value) -> value.getType() == null ? "TRANSPORT" : value.getType().name())
        .thenComparing(value -> value.getDisplayInfo() == null ? "" : value.getDisplayInfo())
        .thenComparing(value -> value.getObjectInfo() == null ? "" : value.getObjectInfo());

    private RoutePlans() { }

    /**
     * @param config the config the result was planned with, which identifies each step's transport
     * @param itemName names an item id in requirements
     */
    public static RouteApi.RoutePlan plan(RouteApi.Location start, RouteApi.Location destination,
            PathfinderResult result, PathfinderConfig config, IntFunction<String> itemName) {
        RouteApi.RoutePlan plan = new RouteApi.RoutePlan();
        plan.reachable = result.isReached();
        plan.costTicks = result.isReached() ? result.getPathCost() : null;
        plan.start = start;
        plan.destination = destination;
        plan.metadata = new RouteApi.Metadata();
        plan.metadata.worldDataVersion = "shortest-path-resources";
        plan.metadata.routingEngineVersion = "astar-v1";
        plan.segments = segments(result.getPathSteps(), config, itemName, result.isReached() ? result.getPathCost() : 0);
        return plan;
    }

    public static int packed(RouteApi.WorldPoint point) {
        return WorldPointUtil.packWorldPoint(point.x, point.y, point.plane);
    }

    private static RouteApi.WorldPoint point(int packed) {
        return new RouteApi.WorldPoint(WorldPointUtil.unpackWorldX(packed),
            WorldPointUtil.unpackWorldY(packed), WorldPointUtil.unpackWorldPlane(packed));
    }

    private static List<Object> segments(List<PathStep> path, PathfinderConfig config, IntFunction<String> itemName,
            int pathCost) {
        List<Object> segments = new ArrayList<>();
        List<RouteApi.WorldPoint> walking = new ArrayList<>();
        for (int i = 1; i < path.size(); i++) {
            PathStep from = path.get(i - 1);
            PathStep to = path.get(i);
            if (to.isSailing()) {
                flushWalk(segments, walking);
                i = sail(segments, path, i, itemName, pathCost);
                continue;
            }
            if (from.getBankVisitState() == BankVisitState.CARRIED
                    && to.getBankVisitState() == BankVisitState.BANKED) {
                flushWalk(segments, walking);
                RouteApi.BankSegment bank = new RouteApi.BankSegment();
                bank.location = point(to.getPackedPosition());
                bank.costTicks = 0;
                segments.add(bank);
            }
            Transport transport = transportFor(from, to, config);
            if (transport != null) {
                flushWalk(segments, walking);
                RouteApi.TravelSegment travel = new RouteApi.TravelSegment();
                String type = transport.getType() == null ? "TRANSPORT" : transport.getType().name();
                travel.kind = transport.getType() != null && transport.getType().isTeleport() ? "teleport" : "transport";
                travel.transportId = type + ':' + from.getPackedPosition() + ':' + to.getPackedPosition();
                travel.name = label(transport, type);
                travel.from = point(from.getPackedPosition());
                travel.to = point(to.getPackedPosition());
                travel.costTicks = Math.max(0, transport.getDuration());
                travel.requirements = requirements(transport, itemName);
                segments.add(travel);
            } else {
                if (walking.isEmpty()) {
                    walking.add(point(from.getPackedPosition()));
                }
                walking.add(point(to.getPackedPosition()));
            }
        }
        flushWalk(segments, walking);
        if (path.size() == 1) {
            RouteApi.WalkSegment walk = new RouteApi.WalkSegment();
            walk.costTicks = 0;
            walk.path = List.of(point(path.get(0).getPackedPosition()));
            segments.add(walk);
        }
        return segments;
    }

    /** What a transport needs, as the route API lists it: quests, levels and items (named by {@code itemName}). */
    public static List<RouteApi.Capability> requirements(Transport transport, IntFunction<String> itemName) {
        List<RouteApi.Capability> result = new ArrayList<>();
        transport.getQuests().stream().sorted(Comparator.comparing(Quest::getName))
            .forEach(quest -> result.add(capability("quest", quest.getName())));
        SkillLevels levels = transport.getSkillLevels();
        for (Skill skill : Skill.values()) {
            if (levels.get(skill) > 0) {
                result.add(capability("skill", levels.get(skill) + " " + skill.getName()));
            }
        }
        if (levels.get(SkillLevels.TOTAL_LEVEL_INDEX) > 0) {
            result.add(capability("skill", levels.get(SkillLevels.TOTAL_LEVEL_INDEX) + " total level"));
        }
        if (levels.get(SkillLevels.COMBAT_LEVEL_INDEX) > 0) {
            result.add(capability("skill", levels.get(SkillLevels.COMBAT_LEVEL_INDEX) + " combat level"));
        }
        if (levels.get(SkillLevels.QUEST_POINTS_INDEX) > 0) {
            result.add(capability("skill", levels.get(SkillLevels.QUEST_POINTS_INDEX) + " quest points"));
        }
        if (transport.getItemRequirements() != null) {
            for (ItemRequirement item : transport.getItemRequirements().getRequirements()) {
                // Of several alternatives, the first that is an item, with the quantity it needs.
                item.getBranches().stream().filter(branch -> branch.getItemIds() != null && branch.getItemIds().length > 0)
                    .findFirst().ifPresent(branch -> {
                        String name = itemName.apply(branch.getItemIds()[0]);
                        result.add(capability("item", branch.getQuantity() > 1 ? name + " x" + branch.getQuantity() : name));
                    });
            }
        }
        return result;
    }

    private static RouteApi.Capability capability(String kind, String name) {
        RouteApi.Capability capability = new RouteApi.Capability();
        capability.kind = kind;
        capability.name = name;
        return capability;
    }

    /**
     * The stretch aboard whose first point at sea is step {@code first}, as the plugin draws it ({@code
     * SailingQuery.fill}): after the land step it is boarded from (or the boat the route starts on, itself a point at
     * sea), the boat's tile after each move, then the land step it docks at, whose {@code SAILING} transport is the
     * whole trip. A trip to a target at sea has its transport on its first point instead, and ends on its last. Only a
     * route that starts aboard and ends at sea has no transport at all, and is then the whole route. Returns the index
     * of the stretch's last step.
     */
    private static int sail(List<Object> segments, List<PathStep> path, int first, IntFunction<String> itemName,
            int pathCost) {
        int last = first;
        while (last + 1 < path.size() && path.get(last + 1).isSailing()) {
            last++;
        }
        PathStep docked = last + 1 < path.size() && isSailing(path.get(last + 1).getTransport()) ? path.get(last + 1) : null;
        PathStep boarded = path.get(first - 1);
        Transport trip = docked != null ? docked.getTransport() : isSailing(path.get(first).getTransport())
            ? path.get(first).getTransport() : null;
        RouteApi.SailSegment sail = new RouteApi.SailSegment();
        sail.from = point(boarded.getPackedPosition());
        List<RouteApi.WorldPoint> tiles = new ArrayList<>(List.of(sail.from));
        for (int i = first; i <= last; i++) {
            tiles.add(point(path.get(i).getPackedPosition()));
        }
        int end = docked != null ? docked.getPackedPosition() : path.get(last).getPackedPosition();
        sail.to = point(end);
        if (docked != null) {
            tiles.add(sail.to);
        }
        sail.path = tiles;
        boolean wholeRoute = first == 1 && docked == null && last == path.size() - 1;
        sail.costTicks = trip != null ? Math.max(0, trip.getDuration()) : wholeRoute ? pathCost : 0;
        sail.boat = trip != null && trip.getSailing() != null ? boatName(trip.getSailing().getBoatType()) : null;
        // A trip from the boat the route starts aboard has no label in the plugin: there is nothing to do at its start
        sail.name = trip != null && trip.getDisplayInfo() != null && !trip.getDisplayInfo().isEmpty() ? trip.getDisplayInfo()
            : sail.boat != null ? "Sail " + sail.boat : "Sail";
        sail.transportId = "SAILING:" + boarded.getPackedPosition() + ':' + end;
        if (trip != null) {
            sail.requirements = requirements(trip, itemName);
        }
        segments.add(sail);
        return docked != null ? last + 1 : last;
    }

    private static boolean isSailing(Transport transport) {
        return transport != null && transport.getType() == TransportType.SAILING;
    }

    /** The game's boat type number as the plugin names the kind: raft 0, skiff 1, sloop 2. */
    private static String boatName(int boatType) {
        SailingVessel.Kind kind = SailingVessel.Kind.ofGameType(boatType);
        return kind == null ? null : kind.name().toLowerCase(Locale.ROOT);
    }

    private static void flushWalk(List<Object> segments, List<RouteApi.WorldPoint> walking) {
        if (walking.isEmpty()) {
            return;
        }
        RouteApi.WalkSegment walk = new RouteApi.WalkSegment();
        walk.path = List.copyOf(walking);
        walk.costTicks = Math.max(0, walking.size() - 1);
        segments.add(walk);
        walking.clear();
    }

    /** The transport a step took: one leaving {@code from} for {@code to}, else a teleport to {@code to}. */
    private static Transport transportFor(PathStep from, PathStep to, PathfinderConfig config) {
        if (to.getTransport() != null) {
            return to.getTransport();
        }
        List<Transport> candidates = new ArrayList<>();
        for (Transport transport : config.getTransportsPacked(to.getBankVisitState())
                .getOrDefault(from.getPackedPosition(), TransportAvailability.EMPTY_TRANSPORTS)) {
            if (transport.getDestination() == to.getPackedPosition()) {
                candidates.add(transport);
            }
        }
        if (!candidates.isEmpty()) {
            return candidates.stream().min(TRANSPORT_ORDER).orElse(null);
        }

        boolean walking = WorldPointUtil.unpackWorldPlane(from.getPackedPosition())
            == WorldPointUtil.unpackWorldPlane(to.getPackedPosition())
            && WorldPointUtil.distanceBetween2D(from.getPackedPosition(), to.getPackedPosition()) <= 1;
        if (!walking) {
            for (Transport transport : config.getUsableTeleports(to.getBankVisitState())) {
                if (transport.getDestination() == to.getPackedPosition()) {
                    candidates.add(transport);
                }
            }
        }
        return candidates.stream().min(TRANSPORT_ORDER).orElse(null);
    }

    private static String label(Transport transport, String fallback) {
        if (transport.getDisplayInfo() != null && !transport.getDisplayInfo().isEmpty()) {
            return transport.getDisplayInfo();
        }
        if (transport.getObjectInfo() != null && !transport.getObjectInfo().isEmpty()) {
            return transport.getObjectInfo();
        }
        return fallback;
    }
}
