package shortestpath.workbench;

import static org.junit.jupiter.api.Assertions.*;
import java.util.List;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class DeadEndViolationsTest {
    static final String FILE = "src/main/resources/transports/transports.tsv";
    static final String HEADER = "# Origin\tDestination\tmenuOption menuTarget objectID";
    /** Open ground is x < 200; everything at x >= 200 is blocked. */
    static final java.util.function.Predicate<TransportDiff.Point> OPEN = p -> p.x < 200;

    static List<Object> lines(String body) {
        var findings = new TransportInvariants.Findings();
        DeadEndViolations.collect(TransportInvariants.rows(FILE, HEADER + "\n" + body), OPEN, findings);
        findings.list.forEach(finding -> assertEquals("deadEnd", finding.get("invariant")));
        return findings.list.stream().map(finding -> finding.get("line")).collect(Collectors.toList());
    }

    @Test void aLadderPairOnTheObjectsTileIsADeadEnd() {
        assertEquals(List.of(2), lines(
            "100 100 1\t200 100 0\tDown onto the blocked ladder tile 1\n"
            + "200 100 0\t100 100 1\tBack up 2\n"), "lines count the header");
    }

    @Test void landingNearTheStartOnTheSamePlaneIsStillADeadEnd() {
        assertEquals(List.of(2), lines(
            "100 100 0\t200 100 0\tOnto the stone 1\n"
            + "200 100 0\t102 101 0\tBack to the same bank 2\n"));
    }

    @Test void chainsThatCrossSomewhereElsePass() {
        assertEquals(List.of(), lines(
            "100 100 0\t200 100 0\tFirst stone 1\n"
            + "200 100 0\t201 100 0\tSecond stone 2\n"
            + "201 100 0\t200 100 0\tBack a stone 3\n"
            + "201 100 0\t110 100 0\tFar bank 4\n"
            + "110 100 0\t201 100 0\tFrom the far bank 5\n"
            + "200 100 0\t100 100 0\tNear bank 6\n"
            + "100 101 0\t210 100 0\tUp a ladder 7\n"
            + "210 100 0\t100 101 1\tOff at the top 8\n"));
    }

    @Test void blockedLandingsWithNoTransportAndBlockedOriginsAreLeftToTheOtherRules() {
        assertEquals(List.of(), lines(
            "100 100 0\t200 100 0\tNothing starts here: a destination finding 1\n"
            + "220 100 0\t230 100 0\tStarts blocked: chains are judged from their open start 2\n"
            + "230 100 0\t220 100 0\tBack 3\n"));
    }

    @Test void teleportsNeedOnlyAWayOff() {
        assertEquals(List.of(), lines("\t200 100 0\tTeleport 1\n" + "200 100 0\t101 100 0\tStep off 2\n"));
    }
}
