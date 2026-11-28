package shortestpath.workbench;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.javalin.Javalin;
import io.javalin.testtools.JavalinTest;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class GameNamesTest {
    @Test
    void namesVarsByTheirGamevalConstant() {
        assertEquals("OLAF_QUEST_VAR", GameNames.varbit(3534));
        assertEquals("DT2_LASSAR_TELEPORTER_PALACE", GameNames.varbit(15088));
        assertEquals("MCANNON", GameNames.varplayer(0));
        assertNull(GameNames.varbit(-1));
    }

    @Test
    void prefersTheItemTableAndFallsBackToTheConstant() {
        assertEquals("Spade", GameNames.item(952, id -> id == 952 ? "Spade" : "Item " + id));
        // Not in the route API's table yet, as for an item a pull request adds.
        assertEquals("Dragon pickaxe", GameNames.item(11920, id -> "Item " + id));
        assertNull(GameNames.item(-1, id -> "Item " + id));
    }

    @Test
    void servesNamesByKind() {
        Javalin app = Javalin.create();
        Workbench.nameRoutes(app, id -> id == 952 ? "Spade" : "Item " + id);
        app.exception(IllegalArgumentException.class, (error, ctx) -> ctx.status(400));
        ObjectMapper mapper = new ObjectMapper();
        JavalinTest.test(app, (server, client) -> {
            var response = client.get("/workbench/v1/names?items=952,11920&varbits=3534,999999&varplayers=0");
            assertEquals(200, response.code());
            assertEquals("public, max-age=86400", response.header("Cache-Control"));
            JsonNode body = mapper.readTree(response.body().string());
            assertEquals("Spade", body.at("/items/952").asText());
            assertEquals("Dragon pickaxe", body.at("/items/11920").asText());
            assertEquals("OLAF_QUEST_VAR", body.at("/varbits/3534").asText());
            assertEquals(1, body.get("varbits").size());
            assertEquals("MCANNON", body.at("/varplayers/0").asText());
            assertEquals(400, client.get("/workbench/v1/names?items=spade").code());
            String many = IntStream.range(0, Workbench.MAX_NAMES + 1).mapToObj(Integer::toString).collect(Collectors.joining(","));
            assertEquals(400, client.get("/workbench/v1/names?varbits=" + many).code());
        });
    }
}
