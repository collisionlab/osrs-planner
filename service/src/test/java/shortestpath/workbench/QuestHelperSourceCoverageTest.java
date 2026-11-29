package shortestpath.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

/**
 * How many of a compiled Quest Helper dump's step points (tooling's quest-helper-dump) the source
 * parser finds. Runs only when QUEST_HELPER_DUMP names a dump; writes build/quest-source-coverage.txt.
 */
class QuestHelperSourceCoverageTest {
    @Test
    void coverage() throws Exception {
        String dumpPath = System.getenv("QUEST_HELPER_DUMP");
        Assumptions.assumeTrue(dumpPath != null, "QUEST_HELPER_DUMP not set");
        JsonNode dump = new ObjectMapper().readTree(Path.of(dumpPath).toFile());
        int dumped = 0, sameField = 0, sameTile = 0, quests = 0;
        int parsedTotal = 0, parsedExtra = 0, distinctDumped = 0, distinctFound = 0;
        List<String> missedTiles = new ArrayList<>();
        List<String> missed = new ArrayList<>();
        for (JsonNode quest : dump.get("quests")) {
            if (!quest.has("source") || !quest.has("steps")) continue;
            Path source = Path.of(quest.get("source").asText());
            if (!Files.exists(source)) continue;
            quests++;
            // A quest's steps may live in several files of its package (Desert Treasure II's sections).
            List<QuestHelperSource.Point> parsed = new ArrayList<>();
            try (var files = Files.walk(source.getParent())) {
                for (Path file : (Iterable<Path>) files.filter(f -> f.toString().endsWith(".java")).sorted()::iterator) {
                    String text = Files.readString(file);
                    // The helper's own file and its package's other files, but not another helper.
                    if (file.equals(source) || QuestHelperSource.helperName(text) == null) {
                        parsed.addAll(QuestHelperSource.points(text));
                    }
                }
            }
            parsedTotal += parsed.size();
            Map<String, String> byField = new HashMap<>();
            Set<String> tiles = new HashSet<>();
            for (QuestHelperSource.Point p : parsed) {
                String tile = p.x + "/" + p.y + "/" + p.plane;
                byField.put(p.step, tile);
                tiles.add(tile);
            }
            Set<String> dumpedTiles = new HashSet<>();
            for (Iterator<Map.Entry<String, JsonNode>> it = quest.get("steps").fields(); it.hasNext(); ) {
                Map.Entry<String, JsonNode> step = it.next();
                JsonNode point = step.getValue().get("point");
                if (point == null || point.isNull()) continue;
                dumped++;
                String tile = point.get(0).asInt() + "/" + point.get(1).asInt() + "/" + point.get(2).asInt();
                dumpedTiles.add(tile);
                if (tile.equals(byField.get(step.getKey()))) {
                    sameField++;
                } else if (tiles.contains(tile)) {
                    sameTile++;
                } else {
                    missed.add(quest.get("quest").asText() + " " + step.getKey() + " " + tile + " "
                        + step.getValue().get("class").asText());
                }
            }
            for (String tile : tiles) if (!dumpedTiles.contains(tile)) parsedExtra++;
            for (String tile : dumpedTiles) {
                distinctDumped++;
                if (tiles.contains(tile)) distinctFound++; else missedTiles.add(quest.get("quest").asText() + " " + tile);
            }
        }
        StringBuilder report = new StringBuilder();
        report.append(String.format("quests %d; dumped step points %d; parsed points %d%n", quests, dumped, parsedTotal));
        report.append(String.format("found by field name %d (%.1f%%), same tile under another name %d (%.1f%%), missed %d (%.1f%%)%n",
            sameField, 100.0 * sameField / dumped, sameTile, 100.0 * sameTile / dumped, missed.size(), 100.0 * missed.size() / dumped));
        report.append(String.format("parsed tiles the dump does not have: %d%n", parsedExtra));
        report.append(String.format("distinct tiles per quest: dumped %d, found %d (%.1f%%)%n", distinctDumped, distinctFound,
            100.0 * distinctFound / distinctDumped));
        missedTiles.forEach(line -> report.append("MISSED-TILE ").append(line).append('\n'));
        missed.forEach(line -> report.append("MISSED ").append(line).append('\n'));
        Files.writeString(Path.of("build/quest-source-coverage.txt"), report.toString());
    }
}
