package shortestpath.routeapi;

import static org.junit.Assert.assertEquals;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import org.junit.Test;
import shortestpath.accounts.Account;
import shortestpath.WorldPointUtil;
import shortestpath.accounts.AccountCompiler;
import shortestpath.accounts.Boats;
import shortestpath.accounts.ClientState;
import shortestpath.accounts.canonical.CanonicalAccounts;

public class AccountJsonTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Test
    public void canonicalAccountsSurviveTheJsonRoundTrip() throws Exception {
        for (String name : CanonicalAccounts.NAMES) {
            Account account = CanonicalAccounts.account(name);
            String json = MAPPER.writeValueAsString(AccountJson.of(name, account));
            ClientState expected = AccountCompiler.compile(account);
            ClientState actual = AccountCompiler.compile(MAPPER.readValue(json, AccountJson.class).toAccount());
            assertEquals(name, expected.varbits(), actual.varbits());
            assertEquals(name, expected.varplayers(), actual.varplayers());
            assertEquals(name, expected.questStates(), actual.questStates());
            assertEquals(name, expected.levels(), actual.levels());
            assertEquals(name, expected.totalLevel(), actual.totalLevel());
            assertEquals(name, expected.inventory(), actual.inventory());
            assertEquals(name, expected.equipment(), actual.equipment());
            assertEquals(name, expected.bank(), actual.bank());
            assertEquals(name, expected.plantedSpiritTrees(), actual.plantedSpiritTrees());
            assertEquals(name, expected.nowMinutes(), actual.nowMinutes());
            Account roundTripped = MAPPER.readValue(json, AccountJson.class).toAccount();
            assertEquals(name, account.poh().portals, roundTripped.poh().portals);
            assertEquals(name, account.poh().jewelleryBox, roundTripped.poh().jewelleryBox);
            assertEquals(name, account.poh().mountedXerics, roundTripped.poh().mountedXerics);
            assertSameBoats(name, account.boats(), roundTripped.boats());
        }
    }

    @Test
    public void boatsSurviveTheJsonRoundTrip() throws Exception {
        int sea = WorldPointUtil.packWorldPoint(3050, 2950, 0);
        for (Boats boats : new Boats[] {
            Boats.atDocks(Map.of(Boats.Kind.RAFT, 0, Boats.Kind.SLOOP, 23)).fitted(Boats.Fitted.BEST_FOR_LEVELS)
                .hull(Boats.Hull.CAMPHOR).focus(Boats.GREATER_FOCUS),
            Boats.atDocks(Map.of(Boats.Kind.SKIFF, 6)).boardedAt(Boats.Kind.SKIFF, sea),
            Boats.atDocks(Map.of(Boats.Kind.RAFT, 7, Boats.Kind.SKIFF, 13)).fitted(Boats.Fitted.ALL).focus(Boats.BASIC_FOCUS)
                .boardedAt(Boats.Kind.RAFT, sea)}) {
            Account account = Account.builder().boats(boats).build();
            String json = MAPPER.writeValueAsString(AccountJson.of("boats", account));
            assertSameBoats(json, boats, MAPPER.readValue(json, AccountJson.class).toAccount().boats());
        }
        // Hulls share speeds: the JSON names the best one with the boats' speed that the account's level builds
        Account oak = Account.builder().level(net.runelite.api.Skill.SAILING, 30)
            .boats(Boats.atDocks(Map.of(Boats.Kind.RAFT, 0)).hull(Boats.Hull.OAK)).build();
        assertEquals(Boats.Hull.OAK, AccountJson.of("oak", oak).boats.hull);
        // A boat with no dock given is at Port Sarim
        AccountJson.BoatsJson undocked = MAPPER.readValue("{\"owned\":[\"SKIFF\"],\"fitted\":\"NONE\"}",
            AccountJson.BoatsJson.class);
        assertEquals(0, undocked.toBoats().dock(Boats.Kind.SKIFF));
        // No boats is no boats field
        assertEquals(null, AccountJson.of("none", Account.builder().build()).boats);
    }

    private static void assertSameBoats(String message, Boats expected, Boats actual) {
        assertEquals(message, expected.owned(), actual.owned());
        assertEquals(message, expected.fitted(), actual.fitted());
        assertEquals(message, expected.speed(), actual.speed(), 0);
        assertEquals(message, expected.aboard(), actual.aboard());
        if (expected.aboard() != null) {
            assertEquals(message, expected.aboardTile(), actual.aboardTile());
        }
        if (!expected.owned().isEmpty()) {
            assertEquals(message, expected.moored(), actual.moored());
        }
        for (Boats.Kind kind : Boats.Kind.values()) {
            assertEquals(message, expected.dock(kind), actual.dock(kind));
        }
        assertEquals(message, expected.focus(), actual.focus());
    }
}
