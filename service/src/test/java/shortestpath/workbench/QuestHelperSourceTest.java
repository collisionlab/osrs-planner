package shortestpath.workbench;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.List;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** The source parser on the ways Quest Helper writes step locations. */
class QuestHelperSourceTest {
    static final String HELPER = String.join("\n",
        "package com.questhelper.helpers.quests.test;",
        "public class TestQuest extends BasicQuestHelper {",
        "  NpcStep talkToDuke, goUp; ObjectStep climb;",
        "  ZoneRequirement upstairs;",
        "  void setupSteps() {",
        "    upstairs = new ZoneRequirement(new Zone(new WorldPoint(3203, 3206, 1), new WorldPoint(3218, 3231, 1)));",
        "    talkToDuke = new NpcStep(this, NpcID.DUKE_HORACIO, new WorldPoint(3209, 3222, 1), \"Talk to \" + name + \" upstairs.\");",
        "    WorldPoint stairs = new WorldPoint(3205, 3208, 0);",
        "    climb = new ObjectStep(this, ObjectID.STAIRS, stairs, \"Climb up.\");",
        "    goUp = new NpcStep(this, NpcID.DUKE_HORACIO, new WorldPoint(1, 1, 0), \"Placeholder.\");",
        "    goUp.setWorldPoint(new WorldPoint(3210, 3220, 1));",
        "    var shelf = bookTake(new WorldPoint(3408, 3485, 1), \"Notes\");",
        "    door(ObjectID.DOOR, 2304, 7392, 1, \"Open the door.\");",
        "    new DetailedQuestStep(this, new WorldPoint(offsetX, offsetY, 0), \"Computed.\");",
        "  }",
        "}");

    @Test
    void readsEachWayOfWritingAPoint() {
        List<QuestHelperSource.Point> points = QuestHelperSource.points(HELPER);
        assertEquals(List.of("talkToDuke 3209/3222/1", "climb 3205/3208/0", "goUp 3210/3220/1", "shelf 3408/3485/1",
                "door@13 2304/7392/1"),
            points.stream().map(p -> p.step + " " + p.x + "/" + p.y + "/" + p.plane).collect(Collectors.toList()));
        QuestHelperSource.Point duke = points.get(0);
        assertEquals("NpcStep", duke.type);
        assertEquals("Talk to … upstairs.", duke.text);
        assertEquals("NpcID.DUKE_HORACIO", duke.target);
        assertEquals(7, duke.line);
        // A moved step keeps its class and text.
        assertEquals("NpcStep", points.get(2).type);
        assertEquals("Placeholder.", points.get(2).text);
    }

    @Test
    void namesTheHelperClass() {
        assertEquals("TestQuest", QuestHelperSource.helperName(HELPER));
        assertNull(QuestHelperSource.helperName("package a; public class Section { }"));
    }
}
