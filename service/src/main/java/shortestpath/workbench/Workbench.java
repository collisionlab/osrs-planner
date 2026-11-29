package shortestpath.workbench;

import io.javalin.Javalin;
import io.javalin.http.Context;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.IntFunction;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The workbench's API: tools for people working on the plugin's data rather than for players, so
 * its paths (which mirror GitHub's) and JSON may change with the workbench pages, which ship in the
 * same release.
 */
public final class Workbench {
    private static final Pattern PULL_RANGE = Pattern.compile("^([0-9a-f]{40})\\.\\.([0-9a-f]{40})$");
    private static final String STARTED = "workbench.started";
    private static final String IMMUTABLE = "public, max-age=31536000, immutable";
    /** The workbench's pages, as its frontend names them (src/features/workbench/views.ts). */
    static final Set<String> VIEWS = Set.of("home", "transports", "invariants", "candidates", "insets", "benchmarks",
        "underground", "review", "missing");

    private Workbench() { }

    /** How often the open pull requests are listed again. */
    public static final Duration REFRESH = Duration.ofMinutes(5);

    /**
     * Configured from the environment: {@code WORKBENCH_REPOS} (comma separated), {@code WORKBENCH_CACHE},
     * and optionally {@code GITHUB_TOKEN}, which only raises GitHub's rate limit for listing pull requests.
     */
    public static Reviews fromEnvironment() {
        Map<String, String> env = System.getenv();
        List<String> repositories = List.of(env.getOrDefault("WORKBENCH_REPOS", "Skretzo/shortest-path,Zoinkwiz/quest-helper").split(","));
        Path cache = Path.of(env.getOrDefault("WORKBENCH_CACHE", System.getProperty("java.io.tmpdir") + "/workbench"));
        return new Reviews(repositories, cache, "https://github.com/", "https://api.github.com/", env.get("GITHUB_TOKEN"));
    }

    /** The transport explorer's routes: the bundled plugin's effective transports, a view at a time. */
    public static void transportRoutes(Javalin app, Supplier<TransportCatalog> catalog, Provenance provenance) {
        // Read-only: the invariants of the plugin data on this classpath.
        app.get("/workbench/v1/invariants", ctx -> ctx.header("Cache-Control", "no-cache")
            .json(TransportInvariants.bundled(provenance)));
        // Read-only: cache connectors that would join an unreached area, judged against the same plugin.
        app.get("/workbench/v1/candidates", ctx -> ctx.header("Cache-Control", "no-cache")
            .json(CandidatesView.bundled(provenance)));
        String transports = "/workbench/v1/transports";
        String cache = "public, max-age=300";
        app.get(transports + "/meta", ctx -> {
            TransportCatalog loaded = catalog.get();
            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("apiVersion", "workbench-transports-v1");
            meta.put("plugin", provenance.plugin);
            meta.put("tooling", provenance.tooling);
            meta.put("total", loaded.size());
            meta.put("viewLimit", TransportCatalog.VIEW_LIMIT);
            meta.put("types", loaded.types());
            ctx.header("Cache-Control", cache).json(meta);
        });
        app.get(transports + "/networks", ctx -> ctx.header("Cache-Control", cache).json(catalog.get().networks()));
        app.get(transports + "/search", ctx ->
            ctx.header("Cache-Control", cache).json(catalog.get().search(Objects.toString(ctx.queryParam("q"), ""), types(ctx))));
        // Transports with an end in the view: ?view=plane,x1,y1,x2,y2;... (a box per area drawn).
        app.get(transports, ctx -> ctx.header("Cache-Control", cache)
            .json(catalog.get().view(boxes(ctx.queryParam("view")), types(ctx), TransportCatalog.VIEW_LIMIT)));
        app.get(transports + "/{id}", ctx -> {
            String id = ctx.pathParam("id");
            if (!id.matches("^[0-9a-f]{12}(-\\d{1,4})?$")) {
                throw new IllegalArgumentException("not a transport id: " + id);
            }
            ctx.header("Cache-Control", cache).json(catalog.get().detail(id));
        });
    }

    /**
     * The benchmark cases of the bundled tooling ({@link Benchmarks}): the list, and a run of one, planned on
     * demand and kept. A run waits for the one benchmark worker; with too many waiting it answers 503.
     */
    public static void benchmarkRoutes(Javalin app, Supplier<Benchmarks> benchmarks) {
        app.get("/workbench/v1/benchmarks", ctx -> ctx.header("Cache-Control", "public, max-age=300")
            .json(benchmarks.get().index()));
        app.get("/workbench/v1/benchmarks/run", ctx -> {
            String suite = ctx.queryParam("suite"), name = ctx.queryParam("name");
            if (suite == null || name == null) throw new IllegalArgumentException("expected suite= and name=");
            ctx.future(() -> benchmarks.get().run(suite, name)
                .orTimeout(60, java.util.concurrent.TimeUnit.SECONDS)
                .thenAccept(result -> ctx.header("Cache-Control", "no-cache").json(result)));
        });
    }

    /** Names for the ids in transport rows, at most this many of each kind a request. */
    static final int MAX_NAMES = 200;

    /**
     * {@code GET /workbench/v1/names?items=952,1&varbits=3534&varplayers=281}: what each id is called,
     * by kind, for showing rows by name. Ids nothing names are left out.
     */
    public static void nameRoutes(Javalin app, IntFunction<String> itemName) {
        app.get("/workbench/v1/names", ctx -> {
            Map<String, Map<Integer, String>> body = new LinkedHashMap<>();
            body.put("items", names(ctx.queryParam("items"), id -> GameNames.item(id, itemName)));
            body.put("varbits", names(ctx.queryParam("varbits"), GameNames::varbit));
            body.put("varplayers", names(ctx.queryParam("varplayers"), GameNames::varplayer));
            ctx.header("Cache-Control", "public, max-age=86400").json(body);
        });
    }

    static Map<Integer, String> names(String ids, IntFunction<String> name) {
        Map<Integer, String> result = new TreeMap<>();
        if (ids == null || ids.isBlank()) {
            return result;
        }
        String[] parts = ids.split(",");
        if (parts.length > MAX_NAMES) {
            throw new IllegalArgumentException("at most " + MAX_NAMES + " ids of a kind");
        }
        for (String part : parts) {
            if (!part.matches("^\\d{1,7}$")) {
                throw new IllegalArgumentException("not an id: " + part);
            }
            int id = Integer.parseInt(part);
            String named = name.apply(id);
            if (named != null) {
                result.put(id, named);
            }
        }
        return result;
    }

    /** The banks of the bundled plugin, all at once (there are about a hundred), for the explorer's banks layer. */
    public static void bankRoutes(Javalin app, Supplier<BankCatalog> catalog, Provenance provenance) {
        app.get("/workbench/v1/banks", ctx -> {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("plugin", provenance.plugin);
            body.put("banks", catalog.get().banks());
            ctx.header("Cache-Control", "public, max-age=300").json(body);
        });
    }

    /** At most this many boxes a view, each at most this many tiles a side. */
    static final int MAX_BOXES = 24, MAX_BOX_SIDE = 4096;

    static List<TransportCatalog.Box> boxes(String view) {
        if (view == null || view.isBlank()) {
            throw new IllegalArgumentException("expected view=plane,x1,y1,x2,y2;...");
        }
        List<TransportCatalog.Box> boxes = new ArrayList<>();
        for (String part : view.split(";")) {
            String[] numbers = part.split(",");
            if (numbers.length != 5 || !part.matches("^-?\\d{1,6}(,-?\\d{1,6}){4}$")) {
                throw new IllegalArgumentException("not a box: " + part);
            }
            int[] n = Arrays.stream(numbers).mapToInt(Integer::parseInt).toArray();
            TransportCatalog.Box box = new TransportCatalog.Box(n[0], n[1], n[2], n[3], n[4]);
            if (box.plane < 0 || box.plane > 3 || box.x2 - box.x1 > MAX_BOX_SIDE || box.y2 - box.y1 > MAX_BOX_SIDE) {
                throw new IllegalArgumentException("box out of range: " + part);
            }
            boxes.add(box);
        }
        if (boxes.size() > MAX_BOXES) {
            throw new IllegalArgumentException("at most " + MAX_BOXES + " boxes");
        }
        return boxes;
    }

    private static Set<String> types(Context ctx) {
        String types = ctx.queryParam("types");
        if (types == null || types.isBlank()) {
            return Set.of();
        }
        return Arrays.stream(types.split(",")).map(String::trim).filter(type -> type.matches("^[A-Z_]{1,40}$")).collect(Collectors.toSet());
    }

    public static void routes(Javalin app, Reviews reviews) {
        String github = "/workbench/v1/github/{owner}/{repo}";
        // Each request timed by route and status, errors included (after-handlers run after exception mapping).
        app.before("/workbench/*", ctx -> ctx.attribute(STARTED, System.nanoTime()));
        app.after("/workbench/*", ctx -> {
            Long started = ctx.attribute(STARTED);
            if (started != null) {
                reviews.metrics().request(route(ctx.endpointHandlerPath()), ctx.statusCode(), System.nanoTime() - started);
            }
        });
        // A page of the workbench was opened, for counting which tools are used. The page sends it as
        // a beacon, since the API answers it reads are mostly cached at the edge and never get here.
        app.post("/workbench/v1/views", ctx -> {
            String view = ctx.queryParam("view");
            if (view == null || !VIEWS.contains(view)) {
                throw new IllegalArgumentException("unknown view");
            }
            reviews.metrics().view(view);
            ctx.header("Cache-Control", "no-store").status(204);
        });
        // The open pull requests that change transports, listed again every few minutes.
        app.get(github + "/pulls", ctx ->
            ctx.header("Cache-Control", "public, max-age=60").json(reviews.openPulls(repository(ctx, reviews))));
        // The review a link names: never changes, so it is cached for good everywhere.
        app.get(github + "/pull/{number}/files/{range}", ctx -> {
            Matcher range = PULL_RANGE.matcher(ctx.pathParam("range"));
            if (!range.matches()) {
                throw new IllegalArgumentException("expected <base commit>..<head commit>");
            }
            ctx.header("Cache-Control", IMMUTABLE).json(reviews.pull(repository(ctx, reviews), number(ctx), range.group(1), range.group(2)));
        });
        // The pull request as it is now; the page swaps to the immutable range it names.
        app.get(github + "/pull/{number}", ctx -> {
            String repository = repository(ctx, reviews);
            Reviews.Heads heads = reviews.heads(repository, number(ctx));
            ctx.header("Cache-Control", "public, max-age=60").json(reviews.pull(repository, number(ctx), heads.base, heads.head));
        });
        // For "a newer push exists".
        app.get(github + "/pull/{number}/heads", ctx ->
            ctx.header("Cache-Control", "public, max-age=60").json(reviews.heads(repository(ctx, reviews), number(ctx))));
        // Quest Helper: its quests, and one quest's step locations, at a commit (default: the default branch's tip).
        app.get(github + "/quests", ctx -> {
            String commit = ctx.queryParam("commit");
            ctx.header("Cache-Control", commit == null ? "public, max-age=60" : IMMUTABLE)
                .json(reviews.quests(repository(ctx, reviews), commit));
        });
        app.get(github + "/quests/{quest}", ctx -> {
            String quest = ctx.pathParam("quest");
            if (!quest.matches("^[A-Za-z0-9_]{1,80}$")) {
                throw new IllegalArgumentException("not a quest name: " + quest);
            }
            String commit = ctx.queryParam("commit");
            ctx.header("Cache-Control", commit == null ? "public, max-age=60" : IMMUTABLE)
                .json(reviews.quest(repository(ctx, reviews), quest, commit));
        });
        app.get(github + "/compare/<range>", ctx -> {
            String[] ends = ctx.pathParam("range").split("\\.\\.\\.", -1);
            if (ends.length != 2) {
                throw new IllegalArgumentException("expected <base>...<head>");
            }
            boolean pinned = GitSource.SHA.matcher(ends[0]).matches() && GitSource.SHA.matcher(ends[1]).matches();
            ctx.header("Cache-Control", pinned ? IMMUTABLE : "public, max-age=60").json(reviews.compare(repository(ctx, reviews), ends[0], ends[1]));
        });
    }

    /** A short name for a route's path template, for metrics. */
    static String route(String path) {
        if (path.endsWith("/files/{range}")) {
            return "files";
        } else if (path.endsWith("/pull/{number}")) {
            return "pull";
        } else if (path.endsWith("/heads")) {
            return "heads";
        } else if (path.endsWith("/pulls")) {
            return "pulls";
        } else if (path.contains("/compare/")) {
            return "compare";
        } else if (path.endsWith("/quests")) {
            return "quests";
        } else if (path.endsWith("/quests/{quest}")) {
            return "quest";
        } else if (path.endsWith("/names")) {
            return "names";
        } else if (path.endsWith("/views")) {
            return "views";
        } else if (path.contains("/transports")) {
            return path.endsWith("/transports") ? "transports" : path.endsWith("{id}") ? "transport" : path.substring(path.lastIndexOf('/') + 1);
        }
        return "other";
    }

    private static String repository(Context ctx, Reviews reviews) {
        String repository = reviews.repository(ctx.pathParam("owner"), ctx.pathParam("repo"));
        if (repository == null) {
            throw new Reviews.NotServed(ctx.pathParam("owner") + "/" + ctx.pathParam("repo"));
        }
        return repository;
    }

    private static int number(Context ctx) {
        String number = ctx.pathParam("number");
        if (!number.matches("^[1-9]\\d{0,6}$")) {
            throw new IllegalArgumentException("not a pull request number: " + number);
        }
        return Integer.parseInt(number);
    }
}
