package shortestpath.workbench;

import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.IntFunction;
import net.runelite.api.gameval.ItemID;
import net.runelite.api.gameval.VarPlayerID;
import net.runelite.api.gameval.VarbitID;
import shortestpath.requirement.model.VarRequirement;

/**
 * Names for the ids in transport rows: items by their in-game name where the route API knows it, and
 * varbits, varplayers and other items by RuneLite's generated gameval constant ({@code OLAF_QUEST_VAR}).
 */
final class GameNames {
    private static final Map<Integer, String> VARBITS = constants(VarbitID.class);
    private static final Map<Integer, String> VARPLAYERS = constants(VarPlayerID.class);
    private static final Map<Integer, String> ITEMS = constants(ItemID.class);

    private GameNames() { }

    /** A varbit's constant name, or null. */
    static String varbit(int id) {
        return VARBITS.get(id);
    }

    /** A varplayer's constant name, or null. */
    static String varplayer(int id) {
        return VARPLAYERS.get(id);
    }

    /**
     * An item's name: the route API's, else its constant as words ({@code DRAGON_PICKAXE} as "Dragon
     * pickaxe"), for items a pull request adds before the item table knows them; null if neither.
     */
    static String item(int id, IntFunction<String> itemName) {
        String name = itemName.apply(id);
        if (name != null && !name.equals("Item " + id)) {
            return name;
        }
        String constant = ITEMS.get(id);
        if (constant == null) {
            return null;
        }
        String words = constant.toLowerCase(Locale.ROOT).replace('_', ' ');
        return Character.toUpperCase(words.charAt(0)) + words.substring(1);
    }

    /** A game state check, as {@code varbit 3534 OLAF_QUEST_VAR > 59}. */
    static String describe(VarRequirement requirement) {
        VarRequirement.VarType type = requirement.getVarType();
        String kind = type == null ? "var" : type.name().toLowerCase(Locale.ROOT).replace('_', ' ');
        String name = type == VarRequirement.VarType.VARBIT ? varbit(requirement.getId())
            : type == VarRequirement.VarType.VARPLAYER ? varplayer(requirement.getId()) : null;
        return kind + " " + requirement.getId() + (name == null ? "" : " " + name) + " "
            + requirement.getCheckType() + " " + requirement.getValue();
    }

    /** The id each of a gameval class's int constants names; the alphabetically first wins a shared id. */
    private static Map<Integer, String> constants(Class<?> type) {
        Map<Integer, String> result = new HashMap<>();
        for (Field field : type.getFields()) {
            if (field.getType() == int.class && Modifier.isStatic(field.getModifiers())) {
                try {
                    result.merge(field.getInt(null), field.getName(), (a, b) -> a.compareTo(b) <= 0 ? a : b);
                } catch (IllegalAccessException e) {
                    throw new IllegalStateException(e);
                }
            }
        }
        return Collections.unmodifiableMap(result);
    }
}
