package shortestpath.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import shortestpath.accounts.Account;
import shortestpath.pathfinder.CollisionMap;
import shortestpath.pathfinder.AStarPathfinder;
import shortestpath.pathfinder.Targets;
import shortestpath.pathfinder.AStarRoutingStaticProvider;
import shortestpath.pathfinder.PathfinderResult;
import shortestpath.pathfinder.PluginResources;
import shortestpath.pathfinder.astar.AStarForwardSearch;
import shortestpath.pathfinder.astar.AStarRoutingSession;
import shortestpath.pathfinder.astar.RoutingStatic;
import shortestpath.profiles.AccountPathfinderConfig;
import shortestpath.profiles.CompiledAccount;
import shortestpath.profiles.PluginSettings;
import shortestpath.routeapi.PlannerSettings;
import shortestpath.routeapi.RouteApi;
import shortestpath.routeapi.RoutePlans;

/**
 * Plans routes with A*, caching each account's config and search session, and finished plans.
 */
final class RoutingEngine {
    private final ObjectMapper mapper;
    private final RoutingStatic routingStatic;
    private final Cache<String, AccountSession> accounts = Caffeine.newBuilder().maximumSize(32).build();
    private final Cache<String, RouteApi.RoutePlan> routes = Caffeine.newBuilder().maximumSize(256).build();

    RoutingEngine(ObjectMapper mapper) {
        this.mapper = mapper;
        this.routingStatic = new AStarRoutingStaticProvider(() -> new CollisionMap(PluginResources.map())).get();
    }

    /** The static routing data every A* plan uses. */
    RoutingStatic routingStatic() {
        return routingStatic;
    }

    RouteApi.RoutePlan route(RouteApi.RouteRequest request) {
        return routeWithStats(request).plan;
    }

    /** A plan and how it was found: which caches it hit and the search's own counters and timings. */
    static final class Routed {
        final RouteApi.RoutePlan plan;
        final Map<String, Object> stats;

        private Routed(RouteApi.RoutePlan plan, Map<String, Object> stats) {
            this.plan = plan;
            this.stats = stats;
        }
    }

    Routed routeWithStats(RouteApi.RouteRequest request) {
        Map<String, Object> stats = new LinkedHashMap<>();
        String accountKey = json(request.account) + json(request.settings);
        int start = RoutePlans.packed(request.start.coordinate);
        int target = RoutePlans.packed(request.destination.coordinate);
        String routeKey = accountKey + '|' + start + '|' + target;
        RouteApi.RoutePlan cached = routes.getIfPresent(routeKey);
        stats.put("routeCacheHit", cached != null);
        if (cached != null) {
            return new Routed(named(cached, request), stats);
        }

        long compileStart = System.nanoTime();
        boolean[] compiled = {false};
        AccountSession account = accounts.get(accountKey, ignored -> {
            compiled[0] = true;
            return new AccountSession(request);
        });
        stats.put("accountCacheHit", !compiled[0]);
        if (compiled[0]) {
            stats.put("accountCompileMs", millis(System.nanoTime() - compileStart));
        }
        stats.put("backend", "ASTAR");
        // The account's boats: a start aboard sails from the boat, and a target at sea is sailed to
        AStarPathfinder pathfinder = new AStarPathfinder(account.config, () -> routingStatic, account.session,
            start, Targets.at(Set.of(target)), null, account.config.getAStarHeuristicWeight(),
            account.config.prepareSailingCapability());
        pathfinder.run();
        PathfinderResult result = pathfinder.getResult();
        astarStats(pathfinder, stats);
        if (result == null) {
            throw new IllegalStateException("the pathfinder returned no result");
        }
        stats.put("termination", result.getTerminationReason() == null ? null : result.getTerminationReason().name());
        stats.put("searchMs", millis(result.getElapsedNanos()));
        stats.put("nodesChecked", result.getNodesChecked());
        stats.put("transportsChecked", result.getTransportsChecked());
        stats.put("pathSteps", result.getPathSteps() == null ? 0 : result.getPathSteps().size());

        RouteApi.RoutePlan plan = RoutePlans.plan(request.start, request.destination, result, account.config,
            ItemCatalog::name);
        routes.put(routeKey, plan);
        return new Routed(plan, stats);
    }

    /**
     * A cached plan for this request's own endpoints: the cache key is the tiles, so the plan holds
     * whichever place names first asked for them.
     */
    private static RouteApi.RoutePlan named(RouteApi.RoutePlan cached, RouteApi.RouteRequest request) {
        RouteApi.RoutePlan plan = new RouteApi.RoutePlan();
        plan.apiVersion = cached.apiVersion;
        plan.reachable = cached.reachable;
        plan.costTicks = cached.costTicks;
        plan.start = request.start;
        plan.destination = request.destination;
        plan.segments = cached.segments;
        plan.metadata = cached.metadata;
        return plan;
    }

    /** The exact search's phase timings and the forward search counters most useful for tuning. */
    private static void astarStats(AStarPathfinder pathfinder, Map<String, Object> stats) {
        stats.put("graphReused", pathfinder.isGraphReused());
        stats.put("targetReused", pathfinder.isTargetReused());
        Map<String, Object> phases = new LinkedHashMap<>();
        phases.put("accountPrepare", millis(pathfinder.getAccountPrepareNanos()));
        phases.put("routingStatic", millis(pathfinder.getRoutingStaticNanos()));
        phases.put("graphPrepare", millis(pathfinder.getGraphPrepareNanos()));
        phases.put("reverseSearch", millis(pathfinder.getReverseSearchNanos()));
        phases.put("heuristicPrepare", millis(pathfinder.getHeuristicPrepareNanos()));
        phases.put("forwardSearch", millis(pathfinder.getForwardSearchNanos()));
        phases.put("walk", millis(pathfinder.getWalkNanos()));
        stats.put("phasesMs", phases);
        AStarForwardSearch.Counters counters = pathfinder.getAStarStats();
        if (counters != null) {
            Map<String, Object> forward = new LinkedHashMap<>();
            forward.put("statesPopped", counters.get(AStarForwardSearch.Counter.STATES_POPPED));
            forward.put("staleEntries", counters.get(AStarForwardSearch.Counter.STALE_ENTRIES));
            forward.put("pqPushes", counters.get(AStarForwardSearch.Counter.WALKING_PQ_PUSHES)
                + counters.get(AStarForwardSearch.Counter.LOCAL_TRANSPORT_PQ_PUSHES));
            forward.put("uniqueStatesReached", counters.get(AStarForwardSearch.Counter.UNIQUE_STATES_REACHED));
            forward.put("walkingRelaxations", counters.get(AStarForwardSearch.Counter.WALKING_RELAXATIONS));
            forward.put("transportRelaxations", counters.get(AStarForwardSearch.Counter.TRANSPORT_RELAXATIONS));
            forward.put("transportCandidates", counters.get(AStarForwardSearch.Counter.TRANSPORT_CANDIDATES));
            forward.put("heuristicEvaluations", counters.get(AStarForwardSearch.Counter.HEURISTIC_EVALUATIONS));
            forward.put("heuristicCacheHits", counters.get(AStarForwardSearch.Counter.HEURISTIC_CACHE_HITS));
            forward.put("heuristicUnreachable", counters.get(AStarForwardSearch.Counter.HEURISTIC_UNREACHABLE));
            forward.put("rekeys", counters.get(AStarForwardSearch.Counter.REKEYS));
            stats.put("forward", forward);
        }
    }

    private static double millis(long nanos) {
        return Math.round(nanos / 10_000.0) / 100.0;
    }

    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException error) {
            throw new IllegalArgumentException("invalid route request", error);
        }
    }

    /** A request's account and settings compiled once, and the exact search state its routes share. */
    private static final class AccountSession {
        private final AccountPathfinderConfig config;
        private final AStarRoutingSession session = new AStarRoutingSession();

        private AccountSession(RouteApi.RouteRequest request) {
            Account account = request.account.toAccount();
            PluginSettings settings = PlannerSettings.fromJson(request.settings);
            if (account.poh() != null) {
                settings.applyPoh(account.poh(), true);
            }
            config = CompiledAccount.of(account, settings).getConfig();
        }
    }
}
