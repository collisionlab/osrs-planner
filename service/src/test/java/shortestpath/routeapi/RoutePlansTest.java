package shortestpath.routeapi;

import static org.junit.Assert.assertEquals;

import java.util.List;
import org.junit.Test;
import shortestpath.WorldPointUtil;
import shortestpath.pathfinder.BankVisitState;
import shortestpath.pathfinder.PathStep;
import shortestpath.pathfinder.PathTerminationReason;
import shortestpath.pathfinder.PathfinderResult;
import shortestpath.profiles.Profiles;
import shortestpath.profiles.ProfileContext;
import shortestpath.transport.Transport;
import shortestpath.transport.TransportType;

public class RoutePlansTest {
    @Test
    public void preservesBankTransitionsAndTheChosenTransport() {
        int start = WorldPointUtil.packWorldPoint(3222, 3218, 0);
        int target = WorldPointUtil.packWorldPoint(3210, 3424, 0);
        Transport chosen = new Transport.TransportBuilder().origin(start).destination(target)
            .type(TransportType.TELEPORTATION_ITEM).displayInfo("Chosen teleport").duration(4).build();
        List<PathStep> steps = List.of(new PathStep(start, BankVisitState.CARRIED),
            new PathStep(start, BankVisitState.BANKED), new PathStep(target, BankVisitState.BANKED, chosen));
        PathfinderResult result = new PathfinderResult(start, target, true, steps, target,
            PathfinderResult.NO_PATH_COST, 0, 0, 0, PathTerminationReason.TARGET_REACHED, null, null);
        RouteApi.RoutePlan plan = RoutePlans.plan(null, null, result,
            Profiles.EARLY.setup(new ProfileContext(start, true)).compile().getConfig(),
            String::valueOf);

        assertEquals(1, plan.segments.stream().filter(RouteApi.BankSegment.class::isInstance).count());
        RouteApi.TravelSegment travel = (RouteApi.TravelSegment) plan.segments.stream()
            .filter(RouteApi.TravelSegment.class::isInstance).findFirst().orElseThrow();
        assertEquals("Chosen teleport", travel.name);
        assertEquals(4, travel.costTicks);
    }

    private static int tile(int x, int y) {
        return WorldPointUtil.packWorldPoint(x, y, 0);
    }

    private static Transport sailing(int origin, int destination, String info, int ticks) {
        return new Transport.TransportBuilder().origin(origin).destination(destination).type(TransportType.SAILING)
            .sailing(new Transport.Sailing(1, () -> null)).displayInfo(info).duration(ticks).build();
    }

    private static RouteApi.RoutePlan plan(List<PathStep> steps, int cost) {
        int start = steps.get(0).getPackedPosition(), end = steps.get(steps.size() - 1).getPackedPosition();
        PathfinderResult result = new PathfinderResult(start, end, true, steps, end, cost, 0, 0, 0,
            PathTerminationReason.TARGET_REACHED, null, null);
        return RoutePlans.plan(null, null, result, Profiles.EARLY.setup(new ProfileContext(start, true)).compile().getConfig(),
            String::valueOf);
    }

    private static List<String> kinds(RouteApi.RoutePlan plan) {
        return plan.segments.stream().map(segment -> segment instanceof RouteApi.SailSegment ? "sail"
            : segment instanceof RouteApi.WalkSegment ? "walk" : "other").collect(java.util.stream.Collectors.toList());
    }

    @Test
    public void makesATripBetweenMooringsOneSailSegment() {
        // Walk to the land tile, the boat's tiles, then the land tile docked at, which carries the whole trip
        int land = tile(3061, 3000), docked = tile(3080, 2980);
        Transport trip = sailing(land, docked, "Sail skiff to Dognose Island", 57);
        RouteApi.RoutePlan plan = plan(List.of(new PathStep(tile(3060, 3000), BankVisitState.CARRIED),
            new PathStep(land, BankVisitState.CARRIED),
            PathStep.sailing(tile(3065, 2995), BankVisitState.CARRIED), PathStep.sailing(tile(3073, 2987), BankVisitState.CARRIED),
            PathStep.sailing(tile(3078, 2982), BankVisitState.CARRIED), new PathStep(docked, BankVisitState.CARRIED, trip),
            new PathStep(tile(3081, 2980), BankVisitState.CARRIED)), 60);

        assertEquals(List.of("walk", "sail", "walk"), kinds(plan));
        RouteApi.SailSegment sail = (RouteApi.SailSegment) plan.segments.get(1);
        assertEquals("Sail skiff to Dognose Island", sail.name);
        assertEquals("skiff", sail.boat);
        assertEquals(3061, sail.from.x);
        assertEquals(3080, sail.to.x);
        // The land tile, the boat's three tiles and the land tile docked at
        assertEquals(5, sail.path.size());
        assertEquals(57, sail.costTicks);
    }

    @Test
    public void endsATripAtATargetAtSea() {
        int land = tile(3061, 3000), target = tile(3073, 2987);
        Transport trip = sailing(land, target, "Sail skiff", 25);
        RouteApi.RoutePlan plan = plan(List.of(new PathStep(land, BankVisitState.CARRIED),
            PathStep.sailing(tile(3065, 2995), BankVisitState.CARRIED, trip), PathStep.sailing(target, BankVisitState.CARRIED)), 25);

        assertEquals(List.of("sail"), kinds(plan));
        RouteApi.SailSegment sail = (RouteApi.SailSegment) plan.segments.get(0);
        assertEquals("Sail skiff", sail.name);
        assertEquals(3073, sail.to.x);
        assertEquals(3, sail.path.size());
        assertEquals(25, sail.costTicks);
    }

    @Test
    public void startsATripOnTheBoatTheRouteStartsAboard() {
        int boat = tile(3040, 2990), docked = tile(3061, 3000);
        // Unlabelled, as the plugin leaves a trip from the boat the route starts aboard
        Transport trip = sailing(boat, docked, null, 30);
        RouteApi.RoutePlan plan = plan(List.of(PathStep.sailing(boat, BankVisitState.CARRIED),
            PathStep.sailing(tile(3050, 2995), BankVisitState.CARRIED), new PathStep(docked, BankVisitState.CARRIED, trip),
            new PathStep(tile(3062, 3000), BankVisitState.CARRIED)), 31);

        assertEquals(List.of("sail", "walk"), kinds(plan));
        RouteApi.SailSegment sail = (RouteApi.SailSegment) plan.segments.get(0);
        assertEquals("Sail skiff", sail.name);
        assertEquals(3040, sail.from.x);
        assertEquals(3061, sail.to.x);
        assertEquals(3, sail.path.size());
        assertEquals(30, sail.costTicks);
    }

    @Test
    public void takesTheRouteCostForARouteAboardThatEndsAtSea() {
        RouteApi.RoutePlan plan = plan(List.of(PathStep.sailing(tile(3040, 2990), BankVisitState.CARRIED),
            PathStep.sailing(tile(3050, 2995), BankVisitState.CARRIED), PathStep.sailing(tile(3060, 2990), BankVisitState.CARRIED)), 14);

        assertEquals(List.of("sail"), kinds(plan));
        RouteApi.SailSegment sail = (RouteApi.SailSegment) plan.segments.get(0);
        assertEquals("Sail", sail.name);
        assertEquals(null, sail.boat);
        assertEquals(3, sail.path.size());
        assertEquals(14, sail.costTicks);
    }
}
