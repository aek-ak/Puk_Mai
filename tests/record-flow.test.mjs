import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/recordFlow.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
}).outputText;
const {
  initialGrowingContext,
  cyclesOnDay,
  recordComplete,
  uniqueRegistryMatch,
  sourceRecords,
  hasDraftContent,
  unfinishedDrafts,
} = await import(
  "data:text/javascript;base64," + Buffer.from(compiled).toString("base64")
);
const day = "2026-10-23";

test("choosing a job or automatic context, unit and destination never creates a resumable draft", () => {
  const empty = {
    id: "empty",
    voiceFirst: true,
    step: 0,
    context: { activity: "deliver", plot_id: "p", cycle_id: "c" },
    inputKind: "fertilizer",
    fields: { unit: "กิโลกรัม", destination: "จุดรับที่ระบบเติม" },
    touched: { plot_id: 1 },
    evidence: [],
    note: "",
  };
  assert.equal(hasDraftContent(empty), false);
  assert.equal(hasDraftContent({ ...empty, step: 4 }), false);
  assert.equal(
    hasDraftContent({
      ...empty,
      blob: { size: 0 },
      voiceText: { typed: "  ", raw: "" },
      proposal: { id: "placeholder" },
    }),
    false,
  );
  assert.equal(
    hasDraftContent({
      ...empty,
      quickStart: true,
      fields: { item: "ถั่วเขียว", unit: "กิโลกรัม" },
    }),
    false,
  );
});

test("entered data remains resumable even before complete or valid, while context-only choices do not", () => {
  const base = { id: "draft", voiceFirst: true, fields: {}, touched: {} };
  for (const patch of [
    { fields: { quantity: 0 } },
    { fields: { sacks: 0 } },
    { fields: { item: "เมล็ดข้าว" } },
    { fields: { unit: "ลิตร" }, touched: { unit: 1 } },
    { fields: { destination: "จุดรับ" }, touched: { destination: 1 } },
    { voiceText: { typed: "ใส่ปุ๋ย" } },
    { capture: { text: "เก็บข้าว" } },
    { proposal: { source: { text: "ส่งผลผลิต" } } },
    { blob: { size: 12 } },
    { evidence: ["proof"] },
    { note: "ขอเจ้าหน้าที่ช่วยตรวจ" },
  ])
    assert.equal(hasDraftContent({ ...base, ...patch }), true);
  assert.equal(
    hasDraftContent({
      ...base,
      touched: { plot_id: 1, cycle_id: 1, activity_date: 1 },
    }),
    false,
  );
});

test("starting a new job can preserve entered drafts without resuming them or listing empty, queued or duplicate drafts", () => {
  const previous = {
    id: "previous",
    fields: { quantity: 12 },
    context: { activity: "plant" },
  };
  const nextEmpty = { id: "new", fields: {}, context: { activity: "input" } };
  const queued = { id: "queued", fields: { quantity: 8 } };
  const library = unfinishedDrafts(
    previous,
    [{ ...previous, fields: { quantity: 3 } }, queued, nextEmpty],
    ["queued"],
  );
  assert.deepEqual(library, [previous]);
  assert.deepEqual(unfinishedDrafts(nextEmpty, library), [previous]);
  const nextEntered = { ...nextEmpty, fields: { item: "ปุ๋ยคอก" } };
  assert.deepEqual(
    unfinishedDrafts(nextEntered, library).map((d) => d.id),
    ["new", "previous"],
  );
});
const cycle = {
  id: "cycle-a",
  plot_id: "plot-a",
  starts_on: "2026-01-01",
  ends_on: "2026-12-31",
};
const draft = {
  context: {
    plot_id: "plot-a",
    cycle_id: "cycle-a",
    activity: "plant",
    activity_date: day,
  },
  fields: {
    item: "เมล็ดถั่วเขียว",
    quantity: 20,
    unit: "กิโลกรัม",
    sacks: null,
    destination: null,
  },
  registry: null,
};

test("auto-select only an unambiguous plot and active cycle; do not guess across plots or overlapping cycles", () => {
  assert.deepEqual(initialGrowingContext([{ id: "plot-a" }], [cycle], day), {
    plot_id: "plot-a",
    cycle_id: "cycle-a",
  });
  assert.deepEqual(
    initialGrowingContext([{ id: "plot-a" }, { id: "plot-b" }], [cycle], day),
    { plot_id: "", cycle_id: null },
  );
  assert.equal(
    initialGrowingContext(
      [{ id: "plot-a" }],
      [cycle, { ...cycle, id: "overlap" }],
      day,
    ).cycle_id,
    null,
  );
  assert.equal(
    initialGrowingContext([{ id: "plot-a" }], [cycle], "2027-01-01").cycle_id,
    null,
  );
  assert.deepEqual(cyclesOnDay([cycle], "plot-b", day), []);
});

test("review requires complete context, a positive finite quantity and correct measurement units", () => {
  assert.equal(recordComplete(draft, [cycle], day), true);
  for (const quantity of [null, 0, -1, Infinity, NaN])
    assert.equal(
      recordComplete(
        { ...draft, fields: { ...draft.fields, quantity } },
        [cycle],
        day,
      ),
      false,
    );
  assert.equal(
    recordComplete(
      { ...draft, context: { ...draft.context, activity_date: "2026-10-24" } },
      [cycle],
      day,
    ),
    false,
  );
  assert.equal(
    recordComplete(
      { ...draft, context: { ...draft.context, plot_id: "other-plot" } },
      [cycle],
      day,
    ),
    false,
  );
  assert.equal(
    recordComplete(
      { ...draft, fields: { ...draft.fields, unit: "ลิตร" } },
      [cycle],
      day,
    ),
    false,
  );
  assert.equal(
    recordComplete(
      { ...draft, context: { ...draft.context, activity_date: "2025-12-31" } },
      [cycle],
      day,
    ),
    false,
  );
});

test("care requires its category, delivery requires a destination, optional bags and registry units stay validated", () => {
  const input = {
    ...draft,
    context: { ...draft.context, activity: "input" },
    inputKind: "ferment",
    fields: { ...draft.fields, unit: "ลิตร" },
  };
  assert.equal(recordComplete(input, [cycle], day), true);
  assert.equal(
    recordComplete({ ...input, inputKind: null }, [cycle], day),
    false,
  );
  assert.equal(
    recordComplete(
      { ...input, registry: { allowed_units: ["กิโลกรัม"] } },
      [cycle],
      day,
    ),
    false,
  );
  const delivery = {
    ...draft,
    context: { ...draft.context, activity: "deliver" },
  };
  assert.equal(recordComplete(delivery, [cycle], day), false);
  assert.equal(
    recordComplete(
      {
        ...delivery,
        fields: { ...delivery.fields, destination: "จุดรับ", sacks: 2 },
      },
      [cycle],
      day,
    ),
    true,
  );
  assert.equal(
    recordComplete(
      {
        ...delivery,
        fields: { ...delivery.fields, destination: "จุดรับ", sacks: 1.5 },
      },
      [cycle],
      day,
    ),
    false,
  );
});

test("link only one exact usable registry item, retaining unknown or ambiguous names for review", () => {
  const entry = { id: "seed-a", name: "เมล็ดถั่วเขียว", usable: true };
  assert.equal(uniqueRegistryMatch([entry], "เมล็ดถั่วเขียว").id, "seed-a");
  assert.equal(uniqueRegistryMatch([entry], "เมล็ดถั่วเหลือง"), null);
  assert.equal(
    uniqueRegistryMatch([entry, { ...entry, id: "seed-b" }], entry.name),
    null,
  );
  assert.equal(
    uniqueRegistryMatch([{ ...entry, usable: false }], entry.name),
    null,
  );
});

test("harvest uses one planting per cycle and delivery retains distinct harvest records without superseded or unsent data", () => {
  const record = (
    id,
    activity,
    cycleId,
    status = "submitted",
    supersedes_id = null,
  ) => ({
    id,
    context: { activity, activity_date: day },
    cycle: { id: cycleId },
    status,
    supersedes_id,
  });
  const records = [
    record("seed-old", "plant", "a"),
    record("seed-new", "plant", "a", "submitted", "seed-old"),
    record("seed-other", "plant", "a"),
    record("seed-draft", "plant", "b", "draft"),
    record("seed-returned", "plant", "c", "returned"),
    record("harvest-a", "harvest", "a"),
    record("harvest-b", "harvest", "a"),
  ];
  assert.deepEqual(
    sourceRecords(records, "harvest").map((a) => a.id),
    ["seed-new"],
  );
  assert.deepEqual(
    sourceRecords(records, "deliver").map((a) => a.id),
    ["harvest-a", "harvest-b"],
  );
  assert.deepEqual(sourceRecords([], "deliver"), []);
});
