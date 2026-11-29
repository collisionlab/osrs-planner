package shortestpath.workbench;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParseResult;
import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.ImportDeclaration;
import com.github.javaparser.ast.body.EnumConstantDeclaration;
import com.github.javaparser.ast.expr.Expression;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Quest Helper's quests and their step locations, read from a commit of the repository with
 * {@link QuestHelperSource}: the quest list from {@code QuestHelperQuest} (each constant names its
 * helper class, and the imports say where it lives), and a quest's points from its helper file and
 * the other, non-helper files of its package (a quest's sections).
 */
final class QuestHelperReview {
    static final String HELPERS = "src/main/java/com/questhelper/helpers/";
    static final String QUEST_LIST = "src/main/java/com/questhelper/questinfo/QuestHelperQuest.java";

    /** Repositories read as Quest Helper rather than for transports. */
    static boolean isQuestHelper(String repository) {
        return repository.toLowerCase(Locale.ROOT).endsWith("/quest-helper");
    }

    /** A quest as {@code QuestHelperQuest} lists it. */
    public static final class Quest {
        /** The constant, such as {@code COOKS_ASSISTANT}. */
        public final String name;
        /** The helper class, such as {@code CooksAssistant}. */
        public final String helper;
        /** The helper's file. */
        public final String path;

        Quest(String name, String helper, String path) {
            this.name = name;
            this.helper = helper;
            this.path = path;
        }
    }

    /** A point, with the file it is written in. */
    public static final class Point {
        public final String step, type, text, target, file;
        public final int x, y, plane, line;

        Point(QuestHelperSource.Point point, String file) {
            this.step = point.step;
            this.type = point.type;
            this.text = point.text;
            this.target = point.target;
            this.file = file;
            this.x = point.x;
            this.y = point.y;
            this.plane = point.plane;
            this.line = point.line;
        }

        boolean sameTile(Point other) {
            return other != null && x == other.x && y == other.y && plane == other.plane;
        }
    }

    /** A quest's step locations at one commit. */
    public static final class QuestPoints {
        public final String apiVersion = "workbench-quest-v1";
        public final String repository, commit;
        public final Quest quest;
        /** The files read: the helper first. */
        public final List<String> files;
        public final List<Point> points;

        QuestPoints(String repository, String commit, Quest quest, List<String> files, List<Point> points) {
            this.repository = repository;
            this.commit = commit;
            this.quest = quest;
            this.files = files;
            this.points = points;
        }
    }

    /** The quest list at a commit. */
    public static final class QuestList {
        public final String repository, commit;
        public final List<Quest> quests;

        QuestList(String repository, String commit, List<Quest> quests) {
            this.repository = repository;
            this.commit = commit;
            this.quests = quests;
        }
    }

    /** A point in a review: as it is at the head, or as it was ({@code removed}), and where it was if it moved. */
    public static final class PointChange {
        /** {@code added}, {@code removed}, {@code moved} or {@code unchanged}. */
        public final String status;
        public final Point point;
        /** Where a moved point was. */
        public final Point before;

        PointChange(String status, Point point, Point before) {
            this.status = status;
            this.point = point;
            this.before = before;
        }
    }

    /** A quest a pull request touches: every point, each with how it changed. */
    public static final class QuestChange {
        public final Quest quest;
        /** {@code added}, {@code removed} or {@code changed}: the quest itself. */
        public final String status;
        public final Map<String, Integer> counts;
        public final List<PointChange> points;

        QuestChange(Quest quest, String status, List<PointChange> points) {
            this.quest = quest;
            this.status = status;
            this.points = points;
            this.counts = counts(points);
        }
    }

    private static final JavaParser PARSER = new JavaParser();

    private QuestHelperReview() { }

    /** Every quest {@code QuestHelperQuest} lists at the commit, in its order. */
    static List<Quest> quests(GitSource source, String sha) {
        String text = source.read(sha, QUEST_LIST);
        if (text == null) {
            throw new Reviews.NotFound(QUEST_LIST + " is not in " + source.repository() + " at " + sha);
        }
        ParseResult<CompilationUnit> parsed = PARSER.parse(text);
        if (parsed.getResult().isEmpty()) {
            throw new IllegalStateException("cannot parse " + QUEST_LIST);
        }
        CompilationUnit unit = parsed.getResult().get();
        Map<String, String> imports = new HashMap<>();
        List<String> wildcards = new ArrayList<>();
        for (ImportDeclaration declaration : unit.getImports()) {
            String name = declaration.getNameAsString();
            if (declaration.isStatic()) {
                continue;
            }
            if (declaration.isAsterisk()) {
                wildcards.add(name);
            } else {
                imports.put(name.substring(name.lastIndexOf('.') + 1), name);
            }
        }
        // A class from a wildcard import ({@code recipefordisaster.*}): the package's file of that name.
        Map<String, String> wildcardFiles = new HashMap<>();
        for (String pkg : wildcards) {
            String dir = "src/main/java/" + pkg.replace('.', '/') + "/";
            for (String path : source.list(sha, dir)) {
                String rest = path.substring(dir.length());
                if (!rest.contains("/") && rest.endsWith(".java")) {
                    wildcardFiles.putIfAbsent(rest.substring(0, rest.length() - ".java".length()), path);
                }
            }
        }
        List<Quest> quests = new ArrayList<>();
        for (EnumConstantDeclaration constant : unit.findAll(EnumConstantDeclaration.class)) {
            if (constant.getArguments().isEmpty()) {
                continue;
            }
            Expression first = constant.getArgument(0);
            if (!first.isObjectCreationExpr()) {
                continue;
            }
            String helper = first.asObjectCreationExpr().getType().getNameAsString();
            String qualified = imports.get(helper);
            String path = qualified != null ? "src/main/java/" + qualified.replace('.', '/') + ".java" : wildcardFiles.get(helper);
            if (path == null) {
                continue;
            }
            quests.add(new Quest(constant.getNameAsString(), helper, path));
        }
        return quests;
    }

    static Quest find(List<Quest> quests, String name) {
        for (Quest quest : quests) {
            if (quest.name.equalsIgnoreCase(name)) {
                return quest;
            }
        }
        return null;
    }

    /**
     * The quest's files: its helper, then the files of the helper's package (and the packages under
     * it) that are not helpers themselves. A helper filed straight in a category directory
     * ({@code helpers/quests/}) is read alone.
     */
    static List<String> files(GitSource source, String sha, Quest quest) {
        List<String> files = new ArrayList<>();
        files.add(quest.path);
        String dir = quest.path.substring(0, quest.path.lastIndexOf('/') + 1);
        if (!dir.startsWith(HELPERS) || dir.substring(HELPERS.length()).split("/").length < 2) {
            return files;
        }
        for (String path : source.list(sha, dir)) {
            if (path.endsWith(".java") && !path.equals(quest.path)) {
                files.add(path);
            }
        }
        return files;
    }

    /** The quest's points at the commit; null when its helper isn't there. */
    static QuestPoints points(GitSource source, String sha, Quest quest) {
        List<String> read = new ArrayList<>();
        List<Point> points = new ArrayList<>();
        for (String path : files(source, sha, quest)) {
            String text = source.read(sha, path);
            if (text == null) {
                if (path.equals(quest.path)) {
                    return null;
                }
                continue;
            }
            if (!path.equals(quest.path) && QuestHelperSource.helperName(text) != null) {
                continue; // another quest's helper in the same package
            }
            read.add(path);
            for (QuestHelperSource.Point point : QuestHelperSource.points(text)) {
                points.add(new Point(point, path));
            }
        }
        return new QuestPoints(source.repository(), sha, quest, read, points);
    }

    /**
     * The quests a diff touches, with every point compared by step name: added, removed, moved or
     * unchanged. A quest whose points did not change is left out, however its code changed.
     */
    static List<QuestChange> changes(GitSource source, String base, String head) {
        List<String[]> changed = source.changed(base, head, HELPERS, QUEST_LIST);
        if (changed.isEmpty()) {
            return List.of();
        }
        List<Quest> baseQuests = quests(source, base), headQuests = quests(source, head);
        Set<String> touched = new LinkedHashSet<>();
        for (String[] change : changed) {
            String path = change[1];
            for (List<Quest> quests : List.of(headQuests, baseQuests)) {
                for (Quest quest : quests) {
                    if (owns(quest, path)) {
                        touched.add(quest.name);
                    }
                }
            }
        }
        // A quest added to or removed from the list, whatever its files did.
        Set<String> baseNames = names(baseQuests), headNames = names(headQuests);
        for (String name : headNames) if (!baseNames.contains(name)) touched.add(name);
        for (String name : baseNames) if (!headNames.contains(name)) touched.add(name);

        List<QuestChange> result = new ArrayList<>();
        for (String name : touched) {
            Quest before = find(baseQuests, name), after = find(headQuests, name);
            QuestPoints basePoints = before == null ? null : points(source, base, before);
            QuestPoints headPoints = after == null ? null : points(source, head, after);
            List<PointChange> points = diff(basePoints == null ? List.of() : basePoints.points,
                headPoints == null ? List.of() : headPoints.points);
            boolean moved = points.stream().anyMatch(p -> !p.status.equals("unchanged"));
            if (!moved) {
                continue;
            }
            String status = basePoints == null ? "added" : headPoints == null ? "removed" : "changed";
            result.add(new QuestChange(after != null ? after : before, status, points));
        }
        return result;
    }

    /** Whether the file is the quest's helper or one of its package's files. */
    static boolean owns(Quest quest, String path) {
        if (path.equals(quest.path)) {
            return true;
        }
        String dir = quest.path.substring(0, quest.path.lastIndexOf('/') + 1);
        return dir.startsWith(HELPERS) && dir.substring(HELPERS.length()).split("/").length >= 2 && path.startsWith(dir);
    }

    private static Set<String> names(List<Quest> quests) {
        Set<String> names = new LinkedHashSet<>();
        for (Quest quest : quests) names.add(quest.name);
        return names;
    }

    /** Points matched by step name: the head's order, then the removed ones. */
    static List<PointChange> diff(List<Point> base, List<Point> head) {
        Map<String, Point> before = new LinkedHashMap<>();
        for (Point point : base) before.put(point.step, point);
        List<PointChange> changes = new ArrayList<>();
        Set<String> kept = new LinkedHashSet<>();
        for (Point point : head) {
            Point old = before.get(point.step);
            kept.add(point.step);
            if (old == null) {
                changes.add(new PointChange("added", point, null));
            } else if (old.sameTile(point)) {
                changes.add(new PointChange("unchanged", point, null));
            } else {
                changes.add(new PointChange("moved", point, old));
            }
        }
        for (Point point : base) {
            if (!kept.contains(point.step)) {
                changes.add(new PointChange("removed", point, null));
            }
        }
        return changes;
    }

    /** Point counts in the shape transport reviews count rows: moved points count as changed. */
    static Map<String, Integer> counts(List<PointChange> points) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        counts.put("added", 0);
        counts.put("removed", 0);
        counts.put("changed", 0);
        for (PointChange point : points) {
            String key = point.status.equals("moved") ? "changed" : point.status;
            if (counts.containsKey(key)) counts.merge(key, 1, Integer::sum);
        }
        return counts;
    }
}
