package shortestpath.workbench;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Quest Helper quests and pull requests, read from a local repository laid out as Quest Helper's. */
class QuestHelperReviewTest {
    static final String LIST = QuestHelperReview.QUEST_LIST;
    static final String COOKS = "src/main/java/com/questhelper/helpers/quests/cooks/Cooks.java";
    static final String SECTION = "src/main/java/com/questhelper/helpers/quests/cooks/sections/Mill.java";
    static final String OTHER = "src/main/java/com/questhelper/helpers/quests/cooks/OtherHelper.java";

    @TempDir
    static Path temp;
    static String remote, base, head;

    static String list(String... helpers) {
        StringBuilder text = new StringBuilder("package com.questhelper.questinfo;\n");
        for (String helper : helpers) text.append("import com.questhelper.helpers.quests.cooks.").append(helper).append(";\n");
        text.append("public enum QuestHelperQuest {\n");
        for (String helper : helpers) text.append("  ").append(helper.toUpperCase()).append("(new ").append(helper).append("(), \"x\"),\n");
        return text.append("  ;\n}\n").toString();
    }

    static String helper(String name, String body) {
        return "package com.questhelper.helpers.quests.cooks;\npublic class " + name + " extends BasicQuestHelper {\n void s() {\n"
            + body + "\n }\n}\n";
    }

    @BeforeAll
    static void repository() throws IOException {
        Path work = temp.resolve("work"), bare = temp.resolve("remote/Owner/quest-helper.git");
        git(temp, "init", "-q", "--bare", bare.toString());
        git(bare, "config", "uploadpack.allowFilter", "true");
        git(bare, "config", "uploadpack.allowAnySHA1InWant", "true");
        git(temp, "init", "-q", "-b", "master", work.toString());
        write(work, LIST, list("Cooks", "OtherHelper"));
        write(work, COOKS, helper("Cooks", "talk = new NpcStep(this, NpcID.COOK, new WorldPoint(3206, 3214, 0), \"Talk to the Cook.\");\n"
            + "egg = new ItemStep(this, new WorldPoint(3177, 3296, 0), \"Get an egg.\");"));
        write(work, SECTION, "package com.questhelper.helpers.quests.cooks.sections;\nclass Mill {\n void s() {\n"
            + "  hopper = new ObjectStep(quest, ObjectID.HOPPER, new WorldPoint(3166, 3307, 2), \"Fill the hopper.\");\n }\n}\n");
        write(work, OTHER, helper("OtherHelper", "x = new NpcStep(this, 1, new WorldPoint(1000, 1000, 0), \"Other quest.\");"));
        base = commit(work, "Base");
        git(work, "checkout", "-q", "-b", "feature");
        // The egg moves, the cook stays, a cow is added; the other helper in the package changes nothing.
        write(work, COOKS, helper("Cooks", "talk = new NpcStep(this, NpcID.COOK, new WorldPoint(3206, 3214, 0), \"Talk to the Cook.\");\n"
            + "egg = new ItemStep(this, new WorldPoint(3178, 3297, 0), \"Get an egg.\");\n"
            + "cow = new ObjectStep(this, ObjectID.COW, new WorldPoint(3172, 3317, 0), \"Milk the cow.\");"));
        head = commit(work, "Move the egg, add the cow");
        git(work, "push", "-q", bare.toString(), "master", "feature:refs/pull/3/head");
        remote = temp.resolve("remote").toUri().toString();
    }

    static Reviews reviews() {
        return new Reviews(List.of("Owner/quest-helper"), temp.resolve("cache-" + System.nanoTime()), remote, null, null);
    }

    @Test
    void listsTheQuestsAndReadsAQuestsFilesButNotAnotherHelper() {
        Reviews reviews = reviews();
        QuestHelperReview.QuestList list = reviews.quests("Owner/quest-helper", null);
        assertEquals(base, list.commit);
        assertEquals(List.of("COOKS", "OTHERHELPER"), list.quests.stream().map(q -> q.name).collect(Collectors.toList()));
        QuestHelperReview.QuestPoints cooks = reviews.quest("Owner/quest-helper", "cooks", null);
        assertEquals(List.of(COOKS, SECTION), cooks.files);
        assertEquals(List.of("talk", "egg", "hopper"), cooks.points.stream().map(p -> p.step).collect(Collectors.toList()));
        assertEquals(SECTION, cooks.points.get(2).file);
        assertThrows(Reviews.NotFound.class, () -> reviews.quest("Owner/quest-helper", "NOPE", null));
    }

    @Test
    void reviewsAPullRequestsPointChanges() {
        Reviews reviews = reviews();
        Reviews.Review review = reviews.pull("Owner/quest-helper", 3, base, head);
        assertEquals("quests", review.kind);
        assertEquals(1, review.quests.size());
        QuestHelperReview.QuestChange cooks = review.quests.get(0);
        assertEquals("COOKS", cooks.quest.name);
        assertEquals(List.of("talk unchanged", "egg moved", "cow added", "hopper unchanged"),
            cooks.points.stream().map(p -> p.point.step + " " + p.status).collect(Collectors.toList()));
        assertEquals(3177, cooks.points.get(1).before.x);
        assertEquals(Map.of("added", 1, "removed", 0, "changed", 1), review.counts);
    }

    private static void write(Path work, String path, String text) throws IOException {
        Files.createDirectories(work.resolve(path).getParent());
        Files.writeString(work.resolve(path), text);
    }

    private static String commit(Path work, String message) {
        git(work, "add", "-A");
        git(work, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "-m", message);
        return git(work, "rev-parse", "HEAD").trim();
    }

    private static String git(Path dir, String... args) {
        List<String> command = new ArrayList<>(List.of("git"));
        command.addAll(List.of(args));
        try {
            Process process = new ProcessBuilder(command).directory(dir.toFile()).redirectErrorStream(true).start();
            String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            if (process.waitFor() != 0) {
                throw new IllegalStateException(command + ": " + output);
            }
            return output;
        } catch (IOException | InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }
}
