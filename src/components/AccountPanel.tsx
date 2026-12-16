import { useQuery } from "@tanstack/react-query";
import {
  agilityIcon, attackIcon, constructionIcon, cookingIcon, craftingIcon, defenceIcon, farmingIcon,
  firemakingIcon, fishingIcon, fletchingIcon, herbloreIcon, hitpointsIcon, hunterIcon, magicIcon,
  miningIcon, prayerIcon, rangedIcon, runecraftIcon, slayerIcon, smithingIcon, strengthIcon,
  thievingIcon, toDataUrl, woodcuttingIcon, questListIcon, skillsIcon,
} from "@dava96/osrs-icons";
import { useEffect, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { findItems, lookupItems } from "../api/items";
import { validateAccount } from "../domain/accountValidation";
import { orderSkills, totalLevel, type PlannerAccount } from "../domain/accounts";
import type { Account, Boats, Catalog, House, Option } from "../domain/contracts";

const itemFields = ["inventory", "equipment", "runePouch", "bank"] as const;
const itemTitles = { inventory: "Inventory", equipment: "Equipment", runePouch: "Rune pouch", bank: "Bank" };
const houseFixtures = [
  ["fairyRing", "Fairy ring"], ["spiritTree", "Spirit tree"], ["obelisk", "Wilderness obelisk"],
  ["mountedGlory", "Mounted glory"], ["mountedXerics", "Xeric's talisman"],
  ["mountedDigsite", "Digsite pendant"], ["mountedMythical", "Mythical cape"],
] as const;
const defaultHouse: House = {
  location: "RIMMINGTON", jewelleryBox: "NONE", fairyRing: false, spiritTree: false, obelisk: false,
  mountedGlory: false, mountedXerics: false, mountedDigsite: false, mountedMythical: false, portals: [],
};
type ItemField = typeof itemFields[number];
type Items = Record<ItemField, Record<string, number>>;
type SectionId = "levels" | "items" | "diaries" | "unlocks" | "house" | "boats" | "state" | "quests";
const skillIcons: Record<string, string> = toDataUrl({
  AGILITY: agilityIcon, ATTACK: attackIcon, CONSTRUCTION: constructionIcon, COOKING: cookingIcon,
  CRAFTING: craftingIcon, DEFENCE: defenceIcon, FARMING: farmingIcon, FIREMAKING: firemakingIcon,
  FISHING: fishingIcon, FLETCHING: fletchingIcon, HERBLORE: herbloreIcon, HITPOINTS: hitpointsIcon,
  HUNTER: hunterIcon, MAGIC: magicIcon, MINING: miningIcon, PRAYER: prayerIcon, RANGED: rangedIcon,
  RUNECRAFT: runecraftIcon, SLAYER: slayerIcon, SMITHING: smithingIcon, STRENGTH: strengthIcon,
  THIEVING: thievingIcon, WOODCUTTING: woodcuttingIcon, QUEST: questListIcon, TOTAL: skillsIcon,
});
/** A stack's size as the game writes it: exact below 100K, then K and M, in yellow, white and green. */
function stackLabel(quantity: number): { text: string; className?: string } {
  if (quantity < 100_000) return { text: String(quantity) };
  if (quantity < 10_000_000) return { text: `${Math.floor(quantity / 1000)}K`, className: "stack-k" };
  return { text: `${Math.floor(quantity / 1_000_000)}M`, className: "stack-m" };
}
const numberFormatter = new Intl.NumberFormat("en");

/** The editor's form: the account's fields plus the choices that decide optional ones. */
interface AccountForm extends Omit<Account, "inventory" | "runePouch" | "equipment" | "bank" | "house" | "minigameTeleportUsedAt" | "boats"> {
  hasHouse: boolean;
  house: House;
  allPortals: boolean;
  minigameTeleport: "ready" | "usedAt";
  minigameTeleportUsedAt: number;
  /** The one respawn unlock, or "" for Lumbridge; kept out of `unlocks`, whose checkboxes would drop it. */
  respawn: string;
  /**
   * The boats, with "" for no hull (the estimated speed), each kind's dock id as a string (whether owned or not) and
   * "NONE" for no focus; the boat aboard, if any, is kept as it was.
   */
  boats: {
    owned: Boats["owned"]; fitted: Boats["fitted"]; hull: NonNullable<Boats["hull"]> | ""; docks: Record<BoatKind, string>;
    focus: NonNullable<Boats["focus"]>; aboard?: Boats["aboard"];
  };
}

type BoatKind = NonNullable<Boats["owned"]>[number];
const BOAT_KINDS: [BoatKind, string][] = [["RAFT", "Raft"], ["SKIFF", "Skiff"], ["SLOOP", "Sloop"]];
/** Port Sarim, where a boat with no dock given is moored. */
const DEFAULT_DOCK = "0";
const BOAT_FOCUS: [NonNullable<Boats["focus"]>, string][] = [["NONE", "None"], ["BASIC", "Basic"], ["GREATER", "Greater"]];
const BOAT_PARTS: [Boats["fitted"], string][] = [["NONE", "None"], ["BEST_FOR_LEVELS", "Best for levels"], ["ALL", "Every part"]];
/** The hulls, with the Sailing level each needs and the speed it gives in tiles a tick. */
const HULLS: [NonNullable<Boats["hull"]>, string][] = [["WOODEN", "Wooden (1, 1.5)"], ["OAK", "Oak (20, 1.5)"], ["TEAK", "Teak (31, 2)"],
  ["MAHOGANY", "Mahogany (48, 2)"], ["CAMPHOR", "Camphor (67, 2.5)"], ["IRONWOOD", "Ironwood (81, 2.5)"], ["ROSEWOOD", "Rosewood (93, 3)"]];

/** A yes/no fact as a named row with a switch, as the travel options show them. */
function SwitchRow({ label, ...input }: { label: ReactNode } & ComponentProps<"input">) {
  return <label className="option-row"><span className="option-name">{label}</span>
    <input type="checkbox" className="option-switch" {...input} /></label>;
}

const isRespawn = (unlock: string) => unlock.startsWith("RESPAWN_");

function Section({ id, title, summary, open, onToggle, children }: {
  id: SectionId;
  title: string;
  summary: ReactNode;
  open: boolean;
  onToggle(id: SectionId, open: boolean): void;
  children: ReactNode;
}) {
  return <details className="editor-section" open={open} onToggle={event => onToggle(id, event.currentTarget.open)}>
    <summary><span className="section-title">{title}</span><span className="section-summary">{summary}</span></summary>
    <div className="section-body">{children}</div>
  </details>;
}

function ItemsEditor({ items, names, onChange }: {
  items: Items;
  names: Map<string, string>;
  onChange(field: ItemField, value: Record<string, number>): void;
}) {
  const [field, setField] = useState<ItemField>("inventory");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  const searching = search.trim().length >= 2;
  const results = useQuery({ queryKey: ["items", search], queryFn: () => findItems(search), enabled: searching });
  const values = items[field];
  const options = results.data || [];
  // The service names only items some transport requires, so an unnamed one never helps a route.
  const nameOf = (key: string) => names.get(key) || `Item ${key}`;
  const unused = (key: string) => names.size > 0 && !names.has(key);
  const describe = (key: string) => unused(key) ? `${nameOf(key)}: no transport requires this item` : nameOf(key);
  const caption = hovered && values[hovered] ? hovered : selected && values[selected] ? selected : undefined;
  const update = (value: Record<string, number>) => onChange(field, value);
  const add = (key: string) => {
    update({ ...values, [key]: values[key] || 1 });
    setSelected(key);
    setSearch("");
  };
  const title = itemTitles[field];

  return <>
    <div className="item-tabs" role="tablist" aria-label="Item containers">
      {itemFields.map(tab => <button type="button" role="tab" key={tab} id={`item-tab-${tab}`} aria-selected={tab === field}
        aria-controls="item-tabpanel" onClick={() => { setField(tab); setSelected(undefined); }}>
        {itemTitles[tab]}<small>{Object.keys(items[tab]).length}</small>
      </button>)}
    </div>
    <div className="item-panel" role="tabpanel" id="item-tabpanel" aria-labelledby={`item-tab-${field}`}>
      <div className="item-search">
        <input type="search" value={search} aria-label={`Find ${title.toLowerCase()} item`}
          placeholder={`Add to ${title.toLowerCase()}…`} onChange={event => setSearch(event.target.value)} />
        {searching && <div className="item-results" aria-label="Item search results">
          {results.isFetching && <p>Searching…</p>}
          {results.isError && <p>Item search is unavailable.</p>}
          {!results.isFetching && options.slice(0, 8).map(item => <button type="button" key={item.key} onClick={() => add(item.key)}>
            <img src={itemSprite(item.key)} alt="" /><span>{item.name}</span>{values[item.key] ? <small>Added</small> : null}
          </button>)}
          {!results.isFetching && !results.isError && !options.length && <p>No matching items</p>}
        </div>}
      </div>
      {Object.keys(values).length ? <div className="item-grid" aria-label={`${title} items`}>
        {Object.entries(values).map(([key, quantity]) => {
          const stack = stackLabel(quantity);
          return <button type="button" className={[selected === key && "selected", unused(key) && "unused"].filter(Boolean).join(" ")} key={key}
            title={describe(key)} aria-label={`${describe(key)}, quantity ${quantity}`} aria-pressed={selected === key}
            onClick={() => setSelected(key)} onMouseEnter={() => setHovered(key)} onMouseLeave={() => setHovered(undefined)}
            onFocus={() => setHovered(key)} onBlur={() => setHovered(undefined)}>
            <img src={itemSprite(key)} alt="" />{quantity > 1 && <span className={stack.className}>{stack.text}</span>}
          </button>;
        })}
      </div> : <p className="item-empty">No items in {title.toLowerCase()}.</p>}
      {Object.keys(values).length > 0 && <p className="item-caption" aria-hidden="true">{caption
        ? <>{nameOf(caption)} × {numberFormatter.format(values[caption])}{unused(caption) && <small> · no transport requires this item</small>}</>
        : <small>Point at an item to see what it is.</small>}</p>}
      {selected && values[selected] ? <div className="item-editor">
        <strong title={nameOf(selected)}>{nameOf(selected)}</strong>
        <input type="number" min="1" max="2147483647" value={values[selected]} aria-label={`${nameOf(selected)} quantity`}
          onChange={event => update({ ...values, [selected]: clampQuantity(event.target.valueAsNumber) })} />
        <button type="button" className="text-button danger" aria-label={`Remove ${nameOf(selected)}`} onClick={() => {
          const next = { ...values };
          delete next[selected];
          update(next);
          setSelected(undefined);
        }}>Remove</button>
      </div> : null}
    </div>
  </>;
}

export function AccountPanel({ accounts, selected, catalog, open, onSelect, onSave, onClose, onDraft }: {
  accounts: PlannerAccount[];
  selected: PlannerAccount;
  catalog: Catalog;
  open: boolean;
  onSelect(id: string): void;
  onSave(account: Account): void;
  onClose(): void;
  /** The account as edited so far, while it differs from the saved one and is valid; else undefined. */
  onDraft?(account?: Account): void;
}) {
  const account = selected.account;
  const heading = useRef<HTMLHeadingElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [openSections, setOpenSections] = useState<Set<SectionId>>(() => new Set(["levels"]));
  const [questFilter, setQuestFilter] = useState("");
  const [portalFilter, setPortalFilter] = useState("");
  const [items, setItems] = useState<Items>(() => pickItems(account));
  const [message, setMessage] = useState("");
  const isCustom = selected.id === "custom";
  const defaults = useMemo(() => formDefaults(account, isCustom ? selected.name : `${selected.name} (custom)`, catalog),
    [account, isCustom, selected.name, catalog]);
  const { register, reset, setValue, getValues, watch, handleSubmit, formState: { errors, isDirty } } = useForm<AccountForm>({
    defaultValues: defaults, shouldFocusError: false,
  });
  const values = watch();
  const skills = useMemo(() => orderSkills(catalog.skills.map(skill => skill.id)), [catalog]);
  const skillNames = useMemo(() => new Map(catalog.skills.map(skill => [skill.id, skill.name])), [catalog]);
  const originalItems = useMemo(() => JSON.stringify(pickItems(account)), [account]);
  const dirty = isDirty || JSON.stringify(items) !== originalItems;
  const itemKeys = useMemo(() => Array.from(new Set(itemFields.flatMap(field => Object.keys(items[field])))).sort(), [items]);
  const itemNamesQuery = useQuery({ queryKey: ["item-names", itemKeys], queryFn: () => lookupItems(itemKeys), enabled: itemKeys.length > 0 });
  const itemNames = useMemo(() => new Map((itemNamesQuery.data || []).map(item => [item.key, item.name])), [itemNamesQuery.data]);
  const completedQuests = values.completedQuests || [];
  const selectedPortals = values.house.portals || [];
  const visibleQuests = catalog.quests.filter(quest => quest.name.toLowerCase().includes(questFilter.toLowerCase()));
  const visiblePortals = catalog.portals.filter(portal => portal.name.toLowerCase().includes(portalFilter.toLowerCase()));
  const unlockGroups = useMemo(() => groupBy(catalog.unlocks.filter(unlock => !isRespawn(unlock.id))), [catalog]);
  const respawns = useMemo(() => catalog.unlocks.filter(unlock => isRespawn(unlock.id)), [catalog]);
  const unlocked = checked(values.unlocks);
  // The game keeps one respawn point; Lumbridge is the default.
  const respawnName = respawns.find(option => option.id === values.respawn)?.name || "Lumbridge";
  const itemCount = itemFields.reduce((count, field) => count + Object.keys(items[field]).length, 0);
  const nameOf = (options: Option[], id: string) => options.find(option => option.id === id)?.name || id;

  useEffect(() => { reset(defaults); setItems(pickItems(account)); setMessage(""); }, [account, defaults, reset]);
  useEffect(() => { if (open) heading.current?.focus(); }, [open]);
  // Plan routes with the account as it is edited, once the edits pause; invalid values keep the last good draft.
  const draftKey = JSON.stringify([values, items]);
  const reportDraft = useRef(onDraft);
  reportDraft.current = onDraft;
  useEffect(() => {
    if (!dirty) { reportDraft.current?.(undefined); return; }
    const timer = setTimeout(() => {
      try { reportDraft.current?.(build(getValues())); } catch { /* keep the last valid draft */ }
    }, 250);
    return () => clearTimeout(timer);
  }, [draftKey, dirty]);
  useEffect(() => () => reportDraft.current?.(undefined), []);

  const toggleSection = (id: SectionId, isOpen: boolean) => setOpenSections(current => {
    if (current.has(id) === isOpen) return current;
    const next = new Set(current);
    if (isOpen) next.add(id); else next.delete(id);
    return next;
  });
  const build = (form: AccountForm): Account => {
    const { hasHouse, house, allPortals, minigameTeleport, minigameTeleportUsedAt, respawn, boats, ...rest } = form;
    const owned = checked(boats.owned) as Boats["owned"];
    const { portals, ...houseFacts } = house;
    return validateAccount({
      ...rest, ...items, name: form.name.trim(),
      // A checkbox group with one option reports a boolean or a string, not an array.
      completedQuests: checked(rest.completedQuests), unlocks: [...checked(rest.unlocks), ...respawn ? [respawn] : []],
      plantedSpiritTrees: checked(rest.plantedSpiritTrees),
      ...hasHouse ? { house: allPortals ? houseFacts : { ...houseFacts, portals: checked(portals) } } : {},
      ...minigameTeleport === "usedAt" ? { minigameTeleportUsedAt: Number(minigameTeleportUsedAt) } : {},
      ...owned.length || boats.aboard ? { boats: { owned, fitted: boats.fitted, ...boats.hull ? { hull: boats.hull } : {},
        docks: Object.fromEntries(owned.map(kind => [kind, Number(boats.docks[kind])])),
        ...boats.focus !== "NONE" ? { focus: boats.focus } : {},
        ...boats.aboard ? { aboard: boats.aboard } : {} } } : {},
    });
  };
  const showInvalid = (invalid: FieldErrors<AccountForm>) => {
    if (invalid.levels || invalid.questPoints) toggleSection("levels", true);
    if (invalid.minigameTeleportUsedAt) toggleSection("state", true);
    setMessage(invalid.name ? "Enter a build name before saving." : "Some values are out of range. Fix the highlighted fields.");
  };
  const discard = () => { reset(defaults); setItems(pickItems(account)); setMessage(""); };
  const select = (id: string) => {
    if (id === selected.id) return;
    if (dirty && !window.confirm("Discard unsaved changes to this build?")) return;
    onSelect(id);
  };
  const exportAccount = () => {
    try {
      const blob = new Blob([JSON.stringify(build(getValues()), null, 2) + "\n"], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "osrs-account.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setMessage("");
    } catch (error) { setMessage(errorMessage(error, "Invalid account")); }
  };
  const importAccount = async (file?: File) => {
    if (!file) return;
    try {
      const imported = validateAccount(JSON.parse(await file.text()));
      // Keep the current defaults so the import shows as unsaved changes.
      reset(formDefaults(imported, imported.name, catalog), { keepDefaultValues: true });
      setItems(pickItems(imported));
      setMessage("");
    } catch (error) { setMessage(errorMessage(error, "Invalid account file")); }
    if (importInput.current) importInput.current.value = "";
  };
  const closeOnEscape = (event: KeyboardEvent) => {
    // Let search fields clear themselves before Escape closes the panel.
    const target = event.target as HTMLInputElement;
    if (event.key !== "Escape" || (target.type === "search" && target.value)) return;
    onClose();
  };

  return <aside id="account-panel" className="account-panel" hidden={!open} aria-labelledby="account-panel-title" onKeyDown={closeOnEscape}>
    <header className="panel-header">
      <div><p className="eyebrow">Account</p><h2 id="account-panel-title" ref={heading} tabIndex={-1}>{selected.name}</h2></div>
      <button type="button" className="close-button" aria-label="Close account panel" onClick={onClose}>×</button>
    </header>

    <div className="panel-body">
      <fieldset className="profile-picker">
        <legend>Profile</legend>
        {accounts.map(option => <label key={option.id} className={option.id === "custom" ? "custom" : undefined}>
          <input type="radio" name="account-profile" value={option.id} checked={option.id === selected.id} onChange={() => select(option.id)} />
          <span><strong>{option.name}</strong>
            <small>{option.id === "custom" ? "Saved in this browser" : `Total ${numberFormatter.format(totalLevel(option.account.levels))} · ${option.account.completedQuests.length} quests`}</small></span>
        </label>)}
      </fieldset>

      <form id="account-form" className="account-editor" noValidate onSubmit={handleSubmit(form => {
        if (!isCustom && accounts.some(option => option.id === "custom")
          && !window.confirm("Replace your saved custom build?")) return;
        try { onSave(build(form)); setMessage(""); } catch (error) { setMessage(errorMessage(error, "Invalid account")); }
      }, showInvalid)}>
        <label className="field-label">Build name
          <input aria-invalid={errors.name ? true : undefined}
            {...register("name", { validate: value => value.trim().length > 0 || "Enter a build name" })} />
        </label>
        {!isCustom && <p className="editor-note">Changes are saved as your custom build; the {selected.name} preset stays as it is.</p>}

        <Section id="levels" title="Levels" open={openSections.has("levels")} onToggle={toggleSection}
          summary={`Total ${numberFormatter.format(totalLevel(values.levels))}`}>
          <div className="skill-grid">
            {skills.map(skill => <label className="skill-card" key={skill} title={skillNames.get(skill)}>
              <img src={skillIcons[skill] || `https://oldschool.runescape.wiki/images/${skillNames.get(skill)}_icon.png`} alt="" /><span className="sr-only">{skillNames.get(skill)}</span>
              <input type="number" min="1" max="99" aria-invalid={errors.levels?.[skill] ? true : undefined}
                {...register(`levels.${skill}`, { valueAsNumber: true, required: true, min: 1, max: 99 })} />
            </label>)}
            <label className="skill-card" title="Quest points"><img src={skillIcons.QUEST} alt="" /><span className="sr-only">Quest points</span>
              <input type="number" min="0" max="32767" aria-invalid={errors.questPoints ? true : undefined}
                {...register("questPoints", { valueAsNumber: true, required: true, min: 0, max: 32767 })} />
            </label>
            <div className="skill-card total" title="Total level"><img src={skillIcons.TOTAL} alt="" />
              <output aria-label="Total level">{totalLevel(values.levels)}</output></div>
          </div>
        </Section>

        <Section id="items" title="Items" open={openSections.has("items")} onToggle={toggleSection}
          summary={plural(itemCount, "item")}>
          <ItemsEditor items={items} names={itemNames} onChange={(field, value) => setItems(current => ({ ...current, [field]: value }))} />
        </Section>

        <Section id="diaries" title="Achievement diaries" open={openSections.has("diaries")} onToggle={toggleSection}
          summary={summarizeDiaries(values.diaries, catalog)}>
          <div className="diary-row diary-all"><span>Set all regions</span>
            <div className="tier-selector">{catalog.diaryTiers.map(tier => <button type="button" key={tier.id} onClick={() => catalog.diaries
              .forEach(diary => setValue(`diaries.${diary.id}`, tier.id as Account["diaries"][string], { shouldDirty: true }))}>{tier.name}</button>)}</div>
          </div>
          {catalog.diaries.map(diary => <fieldset className="diary-row" key={diary.id}>
            <legend>{diary.name}</legend>
            <div className="tier-selector">{catalog.diaryTiers.map(tier => <label key={tier.id}>
              <input type="radio" value={tier.id} {...register(`diaries.${diary.id}`)} /><span>{tier.name}</span>
            </label>)}</div>
          </fieldset>)}
        </Section>

        <Section id="unlocks" title="Unlocks" open={openSections.has("unlocks")} onToggle={toggleSection}
          summary={[`Respawn ${respawnName}`, plural(unlocked.filter(unlock => !isRespawn(unlock)).length, "unlock"),
            plural(values.plantedSpiritTrees.length, "spirit tree")].join(" · ")}>
          <div className="option-rows">
            <label className="option-row"><span className="option-name">Respawn point</span>
              <select aria-label="Respawn point" {...register("respawn")}>
                <option value="">Lumbridge</option>
                {respawns.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select></label>
          </div>
          {[...unlockGroups].map(([group, unlocks]) => <fieldset className="check-group" key={group}>
            <legend>{group}</legend>
            <div className="option-rows">{unlocks.map(unlock =>
              <SwitchRow key={unlock.id} label={unlock.name} value={unlock.id} {...register("unlocks")} />)}</div>
          </fieldset>)}
          <fieldset className="check-group"><legend>Planted spirit trees</legend>
            <div className="option-rows">{catalog.plantedSpiritTrees.map(tree =>
              <SwitchRow key={tree.id} label={tree.name} value={tree.id} {...register("plantedSpiritTrees")} />)}</div>
          </fieldset>
        </Section>

        <Section id="boats" title="Boats" open={openSections.has("boats")} onToggle={toggleSection}
          summary={checked(values.boats.owned).length ? checked(values.boats.owned).map(kind => kind.toLowerCase()).join(", ") : "None"}>
          <p className="editor-note">Your own boats, each moored at its dock until a shipwright or Summon Boat brings it elsewhere.</p>
          <fieldset className="check-group"><legend>Owned</legend>
            <div className="option-rows">{BOAT_KINDS.map(([kind, label]) =>
              <SwitchRow key={kind} label={label} value={kind} {...register("boats.owned")} />)}</div>
          </fieldset>
          {BOAT_KINDS.filter(([kind]) => checked(values.boats.owned).includes(kind)).map(([kind, label]) =>
            <label key={kind} className="field-label">{label} dock<select {...register(`boats.docks.${kind}`)}>
              {catalog.docks.map(dock => <option key={dock.id} value={dock.id}>{dock.name}</option>)}</select></label>)}
          <fieldset className="choice-group"><legend>Teleport focus</legend><div className="segmented-control">
            {BOAT_FOCUS.map(([id, label]) => <label key={id}>
              <input type="radio" value={id} {...register("boats.focus")} /><span>{label}</span></label>)}
          </div></fieldset>
          <fieldset className="choice-group"><legend>Parts for restricted seas</legend><div className="segmented-control">
            {BOAT_PARTS.map(([id, label]) => <label key={id}>
              <input type="radio" value={id} {...register("boats.fitted")} /><span>{label}</span></label>)}
          </div></fieldset>
          <label className="field-label">Hull (Sailing level, tiles a tick)<select {...register("boats.hull")}>
            <option value="">Not set (2 tiles a tick)</option>
            {HULLS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          {values.boats.aboard && <p className="editor-note">Aboard a {values.boats.aboard.kind.toLowerCase()} at {values.boats.aboard.at.x}, {values.boats.aboard.at.y}.</p>}
        </Section>

        <Section id="house" title="Player-owned house" open={openSections.has("house")} onToggle={toggleSection}
          summary={values.hasHouse ? nameOf(catalog.houseLocations, values.house.location) : "None"}>
          <div className="option-rows"><SwitchRow label="Has a player-owned house" {...register("hasHouse")} /></div>
          {values.hasHouse && <>
            <label className="field-label">House location<select {...register("house.location")}>
              {catalog.houseLocations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
            <fieldset className="choice-group"><legend>Jewellery box</legend><div className="segmented-control">
              {catalog.jewelleryBoxes.map(box => <label key={box.id}>
                <input type="radio" value={box.id} {...register("house.jewelleryBox")} /><span>{box.name}</span>
              </label>)}
            </div></fieldset>
            <h4>Fixtures</h4>
            <div className="option-rows">{houseFixtures.map(([name, label]) =>
              <SwitchRow key={name} label={label} {...register(`house.${name}`)} />)}
              <SwitchRow label="Every nexus portal" {...register("allPortals")} /></div>
            {!values.allPortals && <>
              <div className="list-toolbar"><input type="search" value={portalFilter} onChange={event => setPortalFilter(event.target.value)}
                placeholder="Filter portal destinations" aria-label="Filter portal destinations" /><span>{selectedPortals.length} selected</span></div>
              <fieldset className="check-list option-rows"><legend className="sr-only">Portal destinations</legend>{visiblePortals.map(portal =>
                <SwitchRow key={portal.id} label={portal.name} value={portal.id} {...register("house.portals")} />)}</fieldset>
            </>}
          </>}
        </Section>

        <Section id="state" title="Current state" open={openSections.has("state")} onToggle={toggleSection}
          summary={`${nameOf(catalog.spellbooks, values.spellbook)} spellbook`}>
          <fieldset className="choice-group"><legend>Active spellbook</legend><div className="segmented-control four">
            {catalog.spellbooks.map(book => <label key={book.id}><input type="radio" value={book.id} {...register("spellbook")} /><span>{book.name}</span></label>)}
          </div></fieldset>
          <fieldset className="choice-group"><legend>Minigame teleport</legend><div className="segmented-control two">
            <label><input type="radio" value="ready" {...register("minigameTeleport")} /><span>Ready</span></label>
            <label><input type="radio" value="usedAt" {...register("minigameTeleport")} /><span>On cooldown</span></label>
          </div></fieldset>
          {values.minigameTeleport === "usedAt" && <label className="field-label">Used at game minute
            <input type="number" min="0" aria-invalid={errors.minigameTeleportUsedAt ? true : undefined}
              {...register("minigameTeleportUsedAt", { valueAsNumber: true, required: true, min: 0 })} /></label>}
        </Section>

        <Section id="quests" title="Completed quests" open={openSections.has("quests")} onToggle={toggleSection}
          summary={`${completedQuests.length} of ${catalog.quests.length}`}>
          <div className="list-toolbar">
            <input type="search" value={questFilter} onChange={event => setQuestFilter(event.target.value)} placeholder="Filter quests" aria-label="Filter quests" />
            <button type="button" className="text-button" onClick={() => setValue("completedQuests",
              Array.from(new Set([...completedQuests, ...visibleQuests.map(quest => quest.id)])), { shouldDirty: true })}>Select shown</button>
            <button type="button" className="text-button" onClick={() => setValue("completedQuests",
              completedQuests.filter(quest => !visibleQuests.some(shown => shown.id === quest)), { shouldDirty: true })}>Clear shown</button>
          </div>
          <fieldset className="check-list option-rows"><legend className="sr-only">Completed quests</legend>{visibleQuests.map(quest =>
            <SwitchRow key={quest.id} label={quest.name} value={quest.id} {...register("completedQuests")} />)}</fieldset>
        </Section>
      </form>
    </div>

    <footer className="panel-footer">
      {message && <p className="editor-error" role="alert">{message}</p>}
      <div className="panel-status">
        <span className={dirty ? "dirty-state dirty" : "dirty-state"} aria-live="polite">{dirty ? "Unsaved changes" : isCustom ? "Saved" : "Preset"}</span>
        <button type="button" className="text-button" onClick={() => importInput.current?.click()}>Import</button>
        <button type="button" className="text-button" onClick={exportAccount}>Export</button>
        <input ref={importInput} className="sr-only" type="file" tabIndex={-1} accept="application/json,.json"
          onChange={event => void importAccount(event.target.files?.[0])} />
      </div>
      <div className="panel-actions">
        <button type="button" className="secondary-button" disabled={!dirty} onClick={discard}>Discard</button>
        <button type="submit" form="account-form" className="primary-button" disabled={isCustom && !dirty}>
          {isCustom ? "Save" : "Save as custom"}</button>
      </div>
    </footer>
  </aside>;
}

/** The form for `account`; skills it does not list start at level 1, and diaries it does not list at none. */
function formDefaults(account: Account, name: string, catalog: Catalog): AccountForm {
  const { inventory: _inventory, runePouch: _runePouch, equipment: _equipment, bank: _bank, house, minigameTeleportUsedAt, boats, ...rest } = account;
  return {
    ...rest,
    name,
    levels: { ...Object.fromEntries(catalog.skills.map(skill => [skill.id, 1])), ...account.levels },
    diaries: { ...Object.fromEntries(catalog.diaries.map(diary => [diary.id, "NONE"])), ...account.diaries },
    hasHouse: house !== undefined,
    house: { ...defaultHouse, ...house, portals: house?.portals || [] },
    allPortals: house !== undefined && house.portals === undefined,
    minigameTeleport: minigameTeleportUsedAt === undefined ? "ready" : "usedAt",
    minigameTeleportUsedAt: minigameTeleportUsedAt ?? 0,
    unlocks: account.unlocks.filter(unlock => !isRespawn(unlock)),
    respawn: account.unlocks.find(isRespawn) || "",
    boats: {
      owned: boats?.owned ?? [], fitted: boats?.fitted ?? "NONE", hull: boats?.hull ?? "",
      docks: Object.fromEntries(BOAT_KINDS.map(([kind]) => [kind, String(boats?.docks?.[kind] ?? DEFAULT_DOCK)])) as Record<BoatKind, string>,
      focus: boats?.focus ?? "NONE", aboard: boats?.aboard,
    },
  };
}

/** The values a react-hook-form checkbox group reports, as an array. */
function checked(value: unknown): string[] {
  if (Array.isArray(value)) return value;
  return typeof value === "string" ? [value] : [];
}

function pickItems(account: Account): Items {
  return { inventory: { ...account.inventory }, equipment: { ...account.equipment }, runePouch: { ...account.runePouch }, bank: { ...account.bank } };
}

function groupBy(options: Option[]): Map<string, Option[]> {
  const groups = new Map<string, Option[]>();
  options.forEach(option => groups.set(option.group || "", [...groups.get(option.group || "") || [], option]));
  return groups;
}

function summarizeDiaries(diaries: Account["diaries"], catalog: Catalog): string {
  const counts = Object.values(diaries).reduce<Record<string, number>>((result, tier) => ({ ...result, [tier]: (result[tier] || 0) + 1 }), {});
  return catalog.diaryTiers.filter(tier => counts[tier.id]).map(tier => `${counts[tier.id]} ${tier.name.toLowerCase()}`).join(" · ");
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function clampQuantity(value: number): number {
  return Number.isFinite(value) ? Math.min(2147483647, Math.max(1, Math.floor(value))) : 1;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function itemSprite(key: string): string {
  return `https://chisel.weirdgloop.org/static/img/osrs-sprite/${key}.png`;
}
