package shortestpath.routeapi;

import java.util.EnumMap;
import java.util.Map;
import shortestpath.accounts.Diary;
import shortestpath.accounts.Unlock;

/**
 * The names the planner shows for account facts whose enum names don't read as English: proper
 * nouns capitalised, and an unlock named without its group, which the editor already shows. Every
 * unlock needs one, so a new unlock fails {@link Catalog}'s test until it is named here.
 */
final class CatalogNames {
    private CatalogNames() { }

    static final Map<Unlock.Group, String> GROUPS = new EnumMap<>(Map.of(
        Unlock.Group.TRANSPORT, "Transport",
        Unlock.Group.BOOK_OF_SCROLLS, "Master scroll book",
        Unlock.Group.PENDANT_OF_ATES, "Pendant of Ates",
        Unlock.Group.HOT_AIR_BALLOON, "Hot air balloons",
        Unlock.Group.CATACOMBS, "Catacombs of Kourend",
        Unlock.Group.QUETZAL, "Quetzal landing sites",
        Unlock.Group.ROWBOAT, "Rowboats",
        Unlock.Group.BANK_CHEST, "Bank chests",
        Unlock.Group.RESPAWN, "Respawn point"));

    static final Map<Diary, String> DIARIES = new EnumMap<>(Map.of(
        Diary.KOUREND_KEBOS, "Kourend & Kebos",
        Diary.LUMBRIDGE_DRAYNOR, "Lumbridge & Draynor",
        Diary.WESTERN_PROVINCES, "Western Provinces"));

    static final Map<Unlock, String> UNLOCKS = unlocks();

    private static Map<Unlock, String> unlocks() {
        Map<Unlock, String> names = new EnumMap<>(Unlock.class);
        names.put(Unlock.BALLOON_LOG_BASKET_STOCKED, "Logs stocked in all balloon baskets");
        names.put(Unlock.FAIRY_RINGS, "Fairy rings");
        names.put(Unlock.RAIDS_MOUNTAIN_GUIDE_TRAVEL, "Mountain guide to the Chambers of Xeric");
        names.put(Unlock.MET_AUBURN_MOUNTAIN_GUIDE, "Met the Auburnvale mountain guide");
        names.put(Unlock.CORSAIR_COVE_RESOURCE_AREA, "Corsair Cove resource area");
        names.put(Unlock.LOST_TRIBE_CELLAR_HOLE, "Lumbridge cellar hole (The Lost Tribe)");
        names.put(Unlock.BARBARIAN_ASSAULT_TUTORIAL, "Barbarian Assault tutorial");
        names.put(Unlock.MUSEUM_KUDOS_153, "Varrock Museum, 153 kudos");
        names.put(Unlock.BARBARIAN_FIREMAKING_TRAINING, "Barbarian firemaking training");
        names.put(Unlock.FENKENSTRAIN_BRIDGE_NORTH, "Fenkenstrain's Castle bridge (north)");
        names.put(Unlock.FENKENSTRAIN_BRIDGE_SOUTH, "Fenkenstrain's Castle bridge (south)");
        names.put(Unlock.KARAMJA_DUNGEON_BACKDOOR, "Karamja dungeon back door");
        names.put(Unlock.OBSERVATORY_SHORTCUT_ROPE, "Observatory shortcut rope");
        names.put(Unlock.VIYELDI_CAVES_SHORTCUT_ROPE, "Viyeldi caves shortcut rope");
        names.put(Unlock.DWARVEN_MINE_CREVICE, "Dwarven Mine crevice");
        names.put(Unlock.HOSIDIUS_DUNGEON_WEST_DOOR, "Hosidius dungeon west door");
        names.put(Unlock.HOSIDIUS_DUNGEON_EAST_DOOR, "Hosidius dungeon east door");
        names.put(Unlock.DARKMEYER_INNER_SHORTCUT, "Darkmeyer inner shortcut");
        names.put(Unlock.DARKMEYER_OUTER_SHORTCUT, "Darkmeyer outer shortcut");
        names.put(Unlock.PHARAOHS_SCEPTRE_NECROPOLIS, "Pharaoh's sceptre to Necropolis");
        names.put(Unlock.COLOSSEUM_WAVE_NINE, "Fortis Colosseum wave 9");
        names.put(Unlock.SINS_OF_THE_FATHER_SLEPE_BOAT, "Slepe boat (Sins of the Father)");
        names.put(Unlock.LAND_OF_THE_GOBLINS_YU_BIUSK, "Yu'biusk (Land of the Goblins)");
        names.put(Unlock.ARCHITECTURAL_ALLIANCE, "Architectural Alliance");
        names.put(Unlock.TALE_OF_THE_RIGHTEOUS, "Tale of the Righteous");
        names.put(Unlock.BOOK_OF_SCROLLS_NARDAH, "Nardah");
        names.put(Unlock.BOOK_OF_SCROLLS_DIGSITE, "Digsite");
        names.put(Unlock.BOOK_OF_SCROLLS_FELDIP, "Feldip Hills");
        names.put(Unlock.BOOK_OF_SCROLLS_LUNAR_ISLE, "Lunar Isle");
        names.put(Unlock.BOOK_OF_SCROLLS_MORTTON, "Mort'ton");
        names.put(Unlock.BOOK_OF_SCROLLS_PEST_CONTROL, "Pest Control");
        names.put(Unlock.BOOK_OF_SCROLLS_PISCATORIS, "Piscatoris");
        names.put(Unlock.BOOK_OF_SCROLLS_TAI_BWO, "Tai Bwo Wannai");
        names.put(Unlock.BOOK_OF_SCROLLS_ELF, "Iorwerth Camp");
        names.put(Unlock.BOOK_OF_SCROLLS_MOS_LE_HARMLESS, "Mos Le'Harmless");
        names.put(Unlock.BOOK_OF_SCROLLS_LUMBERYARD, "Lumberyard");
        names.put(Unlock.BOOK_OF_SCROLLS_ZUL_ANDRA, "Zul-Andra");
        names.put(Unlock.BOOK_OF_SCROLLS_CERBERUS, "Key Master");
        names.put(Unlock.BOOK_OF_SCROLLS_REVENANTS, "Revenant Caves");
        names.put(Unlock.BOOK_OF_SCROLLS_WATSON, "Watson");
        names.put(Unlock.PENDANT_OF_ATES_DARKFROST, "Darkfrost");
        names.put(Unlock.PENDANT_OF_ATES_TWILIGHT, "Twilight Temple");
        names.put(Unlock.PENDANT_OF_ATES_RALOS, "Ralos' Rise");
        names.put(Unlock.PENDANT_OF_ATES_ALDARIN, "Aldarin");
        names.put(Unlock.BALLOON_ENTRANA, "Entrana");
        names.put(Unlock.BALLOON_TAVERLEY, "Taverley");
        names.put(Unlock.BALLOON_CASTLE_WARS, "Castle Wars");
        names.put(Unlock.BALLOON_GRAND_TREE, "Grand Tree");
        names.put(Unlock.BALLOON_CRAFTING_GUILD, "Crafting Guild");
        names.put(Unlock.BALLOON_VARROCK, "Varrock");
        names.put(Unlock.CATACOMBS_FORTHOS_DUNGEON, "Forthos Dungeon hole");
        names.put(Unlock.CATACOMBS_SURFACE_ENTRANCES, "Surface entrances");
        names.put(Unlock.CATACOMBS_GIANTS_DEN, "Giants' Den hole");
        names.put(Unlock.QUETZAL_CAM_TORUM, "Cam Torum");
        names.put(Unlock.QUETZAL_COLOSSAL_WYRM_REMAINS, "Colossal Wyrm Remains");
        names.put(Unlock.QUETZAL_OUTER_FORTIS, "Outer Fortis");
        names.put(Unlock.QUETZAL_FORTIS_COLOSSEUM, "Fortis Colosseum");
        names.put(Unlock.QUETZAL_SALVAGER_OVERLOOK, "Salvager Overlook");
        names.put(Unlock.QUETZAL_KASTORI, "Kastori");
        names.put(Unlock.ROWBOAT_VATRACHOS, "Vatrachos");
        names.put(Unlock.ROWBOAT_ANGLERS, "The Anglers' Retreat");
        names.put(Unlock.ROWBOAT_SOUL_TEAR, "Soul Tear");
        names.put(Unlock.ROWBOAT_YNYSDAIL, "Ynysdail");
        names.put(Unlock.ROWBOAT_BUCCANEERS, "Buccaneers' Haven");
        names.put(Unlock.RESPAWN_FALADOR, "Falador");
        names.put(Unlock.RESPAWN_CAMELOT, "Camelot");
        names.put(Unlock.RESPAWN_EDGEVILLE, "Edgeville");
        names.put(Unlock.RESPAWN_FEROX_ENCLAVE, "Ferox Enclave");
        names.put(Unlock.RESPAWN_KOUREND_CASTLE, "Kourend Castle");
        names.put(Unlock.RESPAWN_CIVITAS_ILLA_FORTIS, "Civitas illa Fortis");
        names.put(Unlock.RESPAWN_PRIFDDINAS, "Prifddinas");
        names.put(Unlock.CANOE_AXE_STORED, "Axe stored at a canoe station");
        names.put(Unlock.XERICS_HONOUR, "Xeric's Honour");
        names.put(Unlock.DRAGONTOOTH_PASSAGE, "Dragontooth Island free passage");
        names.put(Unlock.ARCEUUS_SPELLBOOK, "Arceuus spellbook");
        names.put(Unlock.MAGE_TRAINING_ARENA_ENTERED, "Entered the Mage Training Arena");
        names.put(Unlock.TITHE_FARM, "Tithe Farm");
        names.put(Unlock.SOUL_ALTAR, "Soul altar");
        names.put(Unlock.BLOOD_ALTAR, "Blood altar");
        names.put(Unlock.SORCERESS_GARDEN_APPRENTICE, "Sorceress's Garden: talked to Osman's apprentice");
        names.put(Unlock.SORCERESS_GARDEN_POMES, "Sorceress's Garden: sent for pomes");
        names.put(Unlock.BRINE_RAT_CAVERN_GATE, "Brine Rat Cavern gate");
        names.put(Unlock.ARDEAGLAIS_CATHEDRAL, "Ardeaglais cathedral");
        names.put(Unlock.INFERNO_FIRE_CAPE_SACRIFICED, "Fire cape sacrificed to the Inferno");
        names.put(Unlock.SLEPE_BOAT, "Slepe boat (permanent unlock)");
        names.put(Unlock.CHARRED_DUNGEON_ROPE, "Charred Island dungeon rope");
        names.put(Unlock.GRAVEYARD_STAGING_DOOR, "Graveyard staging door");
        names.put(Unlock.GRAVEYARD_SHORTCUT, "Graveyard shortcut");
        names.put(Unlock.WYRMSCRAIG_CLIFF_SHORTCUT, "Wyrmscraig cliff shortcut");
        names.put(Unlock.VAMPYRIUM_TRAVERSAL_ROCK, "Vampyrium traversal rock");
        names.put(Unlock.DRAKANS_MEDALLION_CASTLE_DRAKAN, "Drakan's medallion: Castle Drakan");
        names.put(Unlock.DRAKANS_MEDALLION_SLEPE, "Drakan's medallion: Slepe");
        names.put(Unlock.RING_OF_SHADOWS_GHORROCK, "Ring of shadows: Ghorrock");
        names.put(Unlock.RING_OF_SHADOWS_SCAR, "Ring of shadows: the Scar");
        names.put(Unlock.RING_OF_SHADOWS_LASSAR, "Ring of shadows: Lassar");
        names.put(Unlock.RING_OF_SHADOWS_STRANGLEWOOD, "Ring of shadows: the Stranglewood");
        names.put(Unlock.SAILORS_AMULET_PORT_ROBERTS, "Sailor's amulet: Port Roberts");
        names.put(Unlock.SAILORS_AMULET_RED_ROCK, "Sailor's amulet: Red Rock");
        names.put(Unlock.SAILORS_AMULET_DEEPFIN_POINT, "Sailor's amulet: Deepfin Point");
        names.put(Unlock.VISITED_KOUREND, "Visited Kourend");
        names.put(Unlock.VISITED_VARLAMORE, "Visited Varlamore");
        names.put(Unlock.VISITED_PORT_ROBERTS, "Visited Port Roberts");
        names.put(Unlock.VISITED_DEEPFIN_POINT, "Visited Deepfin Point");
        names.put(Unlock.VISITED_LAGUNA_AURORAE, "Visited Laguna Aurorae");
        names.put(Unlock.VISITED_GRIMSTONE, "Visited Grimstone");
        names.put(Unlock.SANGVESTI_TRAPDOOR, "Sangvesti bank trapdoor");
        names.put(Unlock.SANGVESTI_BANK_DOOR, "Sangvesti bank door");
        names.put(Unlock.SANGVESTI_INTERIOR_BANK_DOOR, "Sangvesti inner bank door");
        names.put(Unlock.SANGVESTI_BLACKSMITH_DOOR, "Sangvesti blacksmith door");
        names.put(Unlock.SANGVESTI_BASIC_HOUSE_DOOR, "Sangvesti house door");
        names.put(Unlock.SANGVESTI_PUB_DOOR, "Sangvesti pub door");
        names.put(Unlock.SANGVESTI_PUB_BACK_DOOR, "Sangvesti pub back door");
        names.put(Unlock.SANGVESTI_MYRMEL_MANOR_DOOR, "Sangvesti Myrmel manor door");
        names.put(Unlock.SANGVESTI_MYRMEL_MANOR_BACK_DOOR, "Sangvesti Myrmel manor back door");
        names.put(Unlock.SANGVESTI_SHADUM_MANOR_DOOR, "Sangvesti Shadum manor door");
        names.put(Unlock.SANGVESTI_VITUR_MANOR_DOOR, "Sangvesti Vitur manor door");
        names.put(Unlock.SANGVESTI_FANCY_HOUSE_1_DOOR, "Sangvesti fancy house 1 door");
        names.put(Unlock.SANGVESTI_FANCY_HOUSE_1_BACK_DOOR, "Sangvesti fancy house 1 back door");
        names.put(Unlock.SANGVESTI_FANCY_HOUSE_2_DOOR, "Sangvesti fancy house 2 door");
        names.put(Unlock.SANGVESTI_FANCY_HOUSE_2_BACK_DOOR, "Sangvesti fancy house 2 back door");
        names.put(Unlock.SANGVESTI_FANCY_HOUSE_3_DOOR, "Sangvesti fancy house 3 door");
        names.put(Unlock.SANGVESTI_FANCY_HOUSE_3_BACK_DOOR, "Sangvesti fancy house 3 back door");
        names.put(Unlock.SANGVESTI_FOOD_SHOP_DOOR, "Sangvesti food shop door");
        names.put(Unlock.SANGVESTI_FOOD_SHOP_BACK_DOOR, "Sangvesti food shop back door");
        names.put(Unlock.SANGVESTI_CLOTHES_SHOP_DOOR, "Sangvesti clothes shop door");
        names.put(Unlock.SANGVESTI_CLOTHES_SHOP_BACK_DOOR, "Sangvesti clothes shop back door");
        names.put(Unlock.SANGVESTI_CHAPEL_BACK_DOOR_1, "Sangvesti chapel back door 1");
        names.put(Unlock.SANGVESTI_CHAPEL_BACK_DOOR_2, "Sangvesti chapel back door 2");
        names.put(Unlock.BOOK_OF_SCROLLS_GUTHIXIAN_TEMPLE, "Guthixian Temple");
        names.put(Unlock.BOOK_OF_SCROLLS_SPIDER_CAVE, "Spider Cave");
        names.put(Unlock.BOOK_OF_SCROLLS_COLOSSAL_WYRM, "Colossal Wyrm Remains");
        names.put(Unlock.BOOK_OF_SCROLLS_CHASM_OF_FIRE, "Chasm of Fire");
        names.put(Unlock.BOOK_OF_SCROLLS_ARDEAGLAIS, "Ardeaglais");
        names.put(Unlock.PENDANT_OF_ATES_TLATI, "Tlati Rainforest");
        names.put(Unlock.PENDANT_OF_ATES_AUBURN, "Auburnvale");
        names.put(Unlock.BANK_CHEST_SANGVESTI, "Sangvesti");
        names.put(Unlock.BANK_CHEST_BUCCANEERS, "Buccaneers' Haven");
        names.put(Unlock.BANK_CHEST_CHARRED_ISLAND, "Charred Island");
        names.put(Unlock.BANK_CHEST_DEEPFIN_POINT_1, "Deepfin Point (first)");
        names.put(Unlock.BANK_CHEST_DEEPFIN_POINT_2, "Deepfin Point (second)");
        names.put(Unlock.BANK_CHEST_ONYX_CREST, "Onyx Crest");
        names.put(Unlock.BANK_CHEST_SUNBLEAK, "Sunbleak Island");
        names.put(Unlock.COLOSSEUM_GLORY_2000, "Fortis Colosseum, 2000 glory");
        return names;
    }
}
