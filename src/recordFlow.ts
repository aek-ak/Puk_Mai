type Row = Record<string, any>;

// A chosen job, step, plot, cycle or suggested unit is not entered data.
export function hasDraftContent(draft: Row | null | undefined) {
  if (!draft) return false;
  const text = (value: unknown) => typeof value === "string" && !!value.trim();
  const entered = (value: unknown) =>
    value !== null && value !== undefined && value !== "";
  const fields = draft.fields || {};
  const touched = draft.touched || {};
  return !!(
    draft.editing ||
    draft.blob?.size > 0 ||
    text(draft.capture?.text) ||
    text(draft.voiceText?.raw) ||
    text(draft.voiceText?.typed) ||
    text(draft.proposal?.source?.text) ||
    text(draft.note) ||
    draft.evidence?.length ||
    entered(fields.quantity) ||
    entered(fields.sacks) ||
    (text(fields.destination) &&
      (touched.destination > 0 || (!draft.voiceFirst && !draft.quickStart))) ||
    (text(fields.item) && (!draft.quickStart || touched.item > 0)) ||
    (text(fields.unit) && touched.unit > 0)
  );
}

export function unfinishedDrafts<T extends Row>(
  active: T | null,
  stored: T[],
  excludedIds: string[] = [],
) {
  const seen = new Set(excludedIds);
  return [...(active ? [active] : []), ...stored].filter((draft) => {
    if (!draft.id || seen.has(draft.id) || !hasDraftContent(draft))
      return false;
    seen.add(draft.id);
    return true;
  });
}

export function sourceRecords<T extends Row>(
  activities: T[],
  activity: string,
) {
  const kind = activity === "harvest" ? "plant" : "harvest";
  const superseded = new Set(
    activities.map((a) => a.supersedes_id).filter(Boolean),
  );
  const choices = activities
    .filter(
      (a) =>
        a.context.activity === kind &&
        !["draft", "returned"].includes(a.status) &&
        !superseded.has(a.id),
    )
    .sort((a, b) =>
      b.context.activity_date.localeCompare(a.context.activity_date),
    );
  return activity === "harvest"
    ? choices.filter(
        (a, i, all) => all.findIndex((b) => b.cycle.id === a.cycle.id) === i,
      )
    : choices;
}

export function uniqueRegistryMatch<T extends Row>(
  entries: T[],
  name: string | null,
) {
  if (!name) return null;
  const matches = entries.filter(
    (e) => e.usable && e.name.trim() === name.trim(),
  );
  return matches.length === 1 ? matches[0] : null;
}

export function cyclesOnDay(cycles: Row[], plotId: string, day: string) {
  return cycles.filter(
    (c) => c.plot_id === plotId && c.starts_on <= day && c.ends_on >= day,
  );
}

export function initialGrowingContext(
  plots: Row[],
  cycles: Row[],
  day: string,
) {
  if (plots.length !== 1) return { plot_id: "", cycle_id: null };
  const plot_id = plots[0].id;
  const choices = cyclesOnDay(cycles, plot_id, day);
  return { plot_id, cycle_id: choices.length === 1 ? choices[0].id : null };
}

export function recordComplete(draft: Row, cycles: Row[], today: string) {
  const { context: c, fields: f } = draft;
  const cycle = cycles.find(
    (r) => r.id === c.cycle_id && r.plot_id === c.plot_id,
  );
  const units = ["plant", "harvest", "deliver"].includes(c.activity)
    ? ["กิโลกรัม", "กรัม", "ตัน"]
    : ["กิโลกรัม", "กรัม", "ตัน", "ลิตร", "มิลลิลิตร"];
  return !!(
    cycle &&
    c.activity_date &&
    c.activity_date <= today &&
    cycle.starts_on <= c.activity_date &&
    cycle.ends_on >= c.activity_date &&
    ["plant", "input", "harvest", "deliver"].includes(c.activity) &&
    (c.activity !== "input" ||
      ["fertilizer", "ferment"].includes(draft.inputKind)) &&
    f.item?.trim() &&
    Number.isFinite(Number(f.quantity)) &&
    Number(f.quantity) > 0 &&
    units.includes(f.unit) &&
    (!draft.registry || draft.registry.allowed_units.includes(f.unit)) &&
    (c.activity !== "deliver" || f.destination?.trim()) &&
    (f.sacks == null ||
      (Number.isInteger(Number(f.sacks)) && Number(f.sacks) > 0))
  );
}
