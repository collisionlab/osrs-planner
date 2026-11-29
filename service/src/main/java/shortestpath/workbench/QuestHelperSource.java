package shortestpath.workbench;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParseResult;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.Node;
import com.github.javaparser.ast.body.ClassOrInterfaceDeclaration;
import com.github.javaparser.ast.body.VariableDeclarator;
import com.github.javaparser.ast.expr.AssignExpr;
import com.github.javaparser.ast.expr.BinaryExpr;
import com.github.javaparser.ast.expr.Expression;
import com.github.javaparser.ast.expr.FieldAccessExpr;
import com.github.javaparser.ast.expr.IntegerLiteralExpr;
import com.github.javaparser.ast.expr.MethodCallExpr;
import com.github.javaparser.ast.expr.NameExpr;
import com.github.javaparser.ast.expr.ObjectCreationExpr;
import com.github.javaparser.ast.expr.StringLiteralExpr;
import com.github.javaparser.ast.expr.UnaryExpr;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The step locations of a Quest Helper helper, read from its Java source with a parser, not by
 * building it: every {@code new …Step(…)} with a {@code WorldPoint} argument, and every
 * {@code step.setWorldPoint(…)}. A point is a {@code new WorldPoint(x, y, plane)} of integer literals,
 * or a variable or field holding one. Points computed at run time (offsets, {@code fromRegion})
 * are not read.
 */
final class QuestHelperSource {
    /** One step location. */
    public static final class Point {
        /** The field or variable the step is assigned to, or {@code Class@line} when it has none. */
        public final String step;
        /** The step's class, such as {@code NpcStep}. */
        public final String type;
        public final int x, y, plane;
        /** The line of the step's construction (or of its {@code setWorldPoint}). */
        public final int line;
        /** The step's text as written, string literals joined; may be empty. */
        public final String text;
        /** The NPC, object or item id argument as written ({@code NpcID.DUKE_HORACIO}), or null. */
        public final String target;

        Point(String step, String type, int x, int y, int plane, int line, String text, String target) {
            this.step = step;
            this.type = type;
            this.x = x;
            this.y = y;
            this.plane = plane;
            this.line = line;
            this.text = text;
            this.target = target;
        }
    }

    private static final JavaParser PARSER = new JavaParser(new ParserConfiguration()
        .setLanguageLevel(ParserConfiguration.LanguageLevel.JAVA_17));

    private QuestHelperSource() { }

    /** The helper's class name when the file is a quest helper (it extends a …QuestHelper), else null. */
    static String helperName(String source) {
        ParseResult<CompilationUnit> result = PARSER.parse(source);
        if (result.getResult().isEmpty()) {
            return null;
        }
        for (ClassOrInterfaceDeclaration type : result.getResult().get().findAll(ClassOrInterfaceDeclaration.class)) {
            if (type.getExtendedTypes().stream().anyMatch(t -> t.getNameAsString().endsWith("QuestHelper"))) {
                return type.getNameAsString();
            }
        }
        return null;
    }

    /** The step locations in source order; an unparseable file has none. */
    static List<Point> points(String source) {
        ParseResult<CompilationUnit> result = PARSER.parse(source);
        if (result.getResult().isEmpty()) {
            return List.of();
        }
        CompilationUnit unit = result.getResult().get();
        Map<String, int[]> named = namedPoints(unit);
        List<Point> points = new ArrayList<>();
        Map<String, Integer> seen = new HashMap<>();
        for (Node node : unit.findAll(Node.class, n -> n instanceof ObjectCreationExpr || n instanceof MethodCallExpr)) {
            if (node instanceof ObjectCreationExpr) {
                ObjectCreationExpr creation = (ObjectCreationExpr) node;
                String type = creation.getType().getNameAsString();
                if (NOT_STEPS.contains(type)) {
                    continue;
                }
                int[] xyz = pointArgument(creation.getArguments(), named);
                if (xyz == null) {
                    continue;
                }
                int line = creation.getBegin().map(p -> p.line).orElse(0);
                String step = assignedName(creation).orElse(type + "@" + line);
                points.add(new Point(unique(step, seen), type, xyz[0], xyz[1], xyz[2], line, text(creation.getArguments()),
                    target(creation.getArguments())));
            } else {
                MethodCallExpr call = (MethodCallExpr) node;
                if (!call.getNameAsString().equals("setWorldPoint")) {
                    // A helper's own factory, such as bookTake(plinthPos, …), builds the step from the point.
                    if (call.getScope().isPresent() && !call.getScope().get().isThisExpr()) {
                        continue;
                    }
                    int[] xyz = pointArgument(call.getArguments(), named);
                    if (xyz == null) {
                        continue;
                    }
                    int line = call.getBegin().map(p -> p.line).orElse(0);
                    String step = assignedName(call).orElse(call.getNameAsString() + "@" + line);
                    points.add(new Point(unique(step, seen), call.getNameAsString() + "()", xyz[0], xyz[1], xyz[2], line,
                        text(call.getArguments()), target(call.getArguments())));
                    continue;
                }
                if (call.getScope().isEmpty()) {
                    continue;
                }
                int[] xyz = call.getArguments().size() == 1 ? point(call.getArgument(0), named)
                    : call.getArguments().size() == 3 ? literals(call.getArgument(0), call.getArgument(1), call.getArgument(2))
                    : null;
                if (xyz == null) {
                    continue;
                }
                int line = call.getBegin().map(p -> p.line).orElse(0);
                String step = name(call.getScope().get()).orElse("setWorldPoint@" + line);
                // A later setWorldPoint moves the step: it replaces the point its construction gave.
                Point earlier = null;
                for (Point p : points) {
                    if (p.step.equals(step)) {
                        earlier = p;
                    }
                }
                points.removeIf(p -> p.step.equals(step));
                points.add(new Point(step, earlier == null ? "setWorldPoint" : earlier.type, xyz[0], xyz[1], xyz[2], line,
                    earlier == null ? "" : earlier.text, earlier == null ? null : earlier.target));
            }
        }
        return points;
    }

    /** Fields and variables initialised (or assigned) with a literal point, by name. */
    private static Map<String, int[]> namedPoints(CompilationUnit unit) {
        Map<String, int[]> named = new LinkedHashMap<>();
        for (VariableDeclarator variable : unit.findAll(VariableDeclarator.class)) {
            variable.getInitializer().map(QuestHelperSource::worldPoint)
                .ifPresent(xyz -> named.put(variable.getNameAsString(), xyz));
        }
        for (AssignExpr assign : unit.findAll(AssignExpr.class)) {
            int[] xyz = worldPoint(assign.getValue());
            if (xyz != null) {
                name(assign.getTarget()).ifPresent(name -> named.put(name, xyz));
            }
        }
        return named;
    }

    /**
     * The first point among the arguments: a {@code WorldPoint}, a name holding one, or three
     * integer literals in a row that look like a world tile ({@code door(id, 2304, 7392, 1, …)}).
     */
    private static int[] pointArgument(List<Expression> arguments, Map<String, int[]> named) {
        for (Expression argument : arguments) {
            int[] xyz = point(argument, named);
            if (xyz != null) {
                return xyz;
            }
        }
        for (int i = 0; i + 2 < arguments.size(); i++) {
            int[] xyz = literals(arguments.get(i), arguments.get(i + 1), arguments.get(i + 2));
            if (xyz != null && xyz[0] >= 1000 && xyz[0] < 4500 && xyz[1] >= 1000 && xyz[1] < 13000
                    && xyz[2] >= 0 && xyz[2] <= 3) {
                return xyz;
            }
        }
        return null;
    }

    private static int[] point(Expression expression, Map<String, int[]> named) {
        int[] xyz = worldPoint(expression);
        if (xyz != null) {
            return xyz;
        }
        return name(expression).map(named::get).orElse(null);
    }

    /** {@code new WorldPoint(x, y, plane)} with literal arguments, or null. */
    private static int[] worldPoint(Expression expression) {
        if (!expression.isObjectCreationExpr()) {
            return null;
        }
        ObjectCreationExpr creation = expression.asObjectCreationExpr();
        if (!creation.getType().getNameAsString().equals("WorldPoint") || creation.getArguments().size() != 3) {
            return null;
        }
        return literals(creation.getArgument(0), creation.getArgument(1), creation.getArgument(2));
    }

    private static int[] literals(Expression x, Expression y, Expression plane) {
        Integer a = integer(x), b = integer(y), c = integer(plane);
        return a == null || b == null || c == null ? null : new int[] {a, b, c};
    }

    private static Integer integer(Expression expression) {
        if (expression instanceof IntegerLiteralExpr) {
            return ((IntegerLiteralExpr) expression).asNumber().intValue();
        }
        if (expression instanceof UnaryExpr && ((UnaryExpr) expression).getOperator() == UnaryExpr.Operator.MINUS) {
            Integer inner = integer(((UnaryExpr) expression).getExpression());
            return inner == null ? null : -inner;
        }
        return null;
    }

    /** Constructions that take a point but are not steps: areas and the points themselves. */
    private static final java.util.Set<String> NOT_STEPS = java.util.Set.of("WorldPoint", "Zone", "WorldArea",
        "ZoneRequirement", "LocalPoint", "Tile");

    /** The name a step is stored under: {@code name = new …} or {@code Type name = new …}. */
    private static Optional<String> assignedName(Expression creation) {
        Optional<Node> parent = creation.getParentNode();
        if (parent.isPresent() && parent.get() instanceof AssignExpr) {
            return name(((AssignExpr) parent.get()).getTarget());
        }
        if (parent.isPresent() && parent.get() instanceof VariableDeclarator) {
            return Optional.of(((VariableDeclarator) parent.get()).getNameAsString());
        }
        return Optional.empty();
    }

    /** {@code name} or {@code this.name}. */
    private static Optional<String> name(Expression expression) {
        if (expression instanceof NameExpr) {
            return Optional.of(((NameExpr) expression).getNameAsString());
        }
        if (expression instanceof FieldAccessExpr && ((FieldAccessExpr) expression).getScope().isThisExpr()) {
            return Optional.of(((FieldAccessExpr) expression).getNameAsString());
        }
        return Optional.empty();
    }

    /** The first argument with string literals, joined as written ({@code "a" + x + "b"} gives {@code a…b}). */
    private static String text(List<Expression> arguments) {
        for (Expression argument : arguments) {
            StringBuilder text = new StringBuilder();
            if (collect(argument, text)) {
                return text.toString();
            }
        }
        return "";
    }

    private static boolean collect(Expression expression, StringBuilder text) {
        if (expression instanceof StringLiteralExpr) {
            text.append(((StringLiteralExpr) expression).asString());
            return true;
        }
        if (expression instanceof BinaryExpr && ((BinaryExpr) expression).getOperator() == BinaryExpr.Operator.PLUS) {
            boolean left = collect(((BinaryExpr) expression).getLeft(), text);
            if (left && !(((BinaryExpr) expression).getRight() instanceof StringLiteralExpr)) {
                text.append('…');
            }
            boolean right = collect(((BinaryExpr) expression).getRight(), text);
            return left || right;
        }
        return false;
    }

    /** The first {@code NpcID.X}, {@code ObjectID.X} or {@code ItemID.X} argument, as written. */
    private static String target(List<Expression> arguments) {
        for (Expression argument : arguments) {
            if (argument instanceof FieldAccessExpr) {
                String text = argument.toString();
                if (text.matches("^(NpcID|ObjectID|ItemID|NullObjectID|NullNpcID)\\..*")) {
                    return text;
                }
            }
        }
        return null;
    }

    private static String unique(String step, Map<String, Integer> seen) {
        int count = seen.merge(step, 1, Integer::sum);
        return count == 1 ? step : step + "#" + count;
    }
}
