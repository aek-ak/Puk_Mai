import { test, expect } from "@playwright/test";

const cases = [
  {
    user: "farmer-1",
    pages: [
      "/",
      "/record",
      "/history",
      "/corrections",
      "/favorites",
      "/notifications",
    ],
    forbidden: "/tasks",
    fallback: "/",
  },
  {
    user: "extension-1",
    pages: [
      "/tasks",
      "/members",
      "/requests",
      "/inspections",
      "/reports",
      "/record",
      "/notifications",
    ],
    forbidden: "/registry",
    fallback: "/tasks",
  },
  {
    user: "inspector-1",
    pages: [
      "/tasks",
      "/members",
      "/requests",
      "/inspections",
      "/reports",
      "/notifications",
    ],
    forbidden: "/record",
    fallback: "/tasks",
  },
  {
    user: "manager-1",
    pages: [
      "/tasks",
      "/members",
      "/requests",
      "/inspections",
      "/receiving",
      "/reports",
      "/registry",
      "/amendments",
      "/settings",
      "/notifications",
    ],
    forbidden: "/record",
    fallback: "/tasks",
  },
  {
    user: "warehouse-1",
    pages: [
      "/tasks",
      "/members",
      "/requests",
      "/inspections",
      "/receiving",
      "/reports",
      "/notifications",
    ],
    forbidden: "/record",
    fallback: "/tasks",
  },
  {
    user: "auditor-1",
    pages: [
      "/tasks",
      "/members",
      "/requests",
      "/inspections",
      "/receiving",
      "/reports",
      "/notifications",
    ],
    forbidden: "/record",
    fallback: "/tasks",
  },
  {
    user: "technical-1",
    pages: ["/dev"],
    forbidden: "/receiving",
    fallback: "/dev",
  },
];

for (const role of cases) {
  test(`${role.user} can open every role page and cannot open a foreign role form`, async ({
    page,
  }, info) => {
    test.setTimeout(120000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.url().includes("/api/") && r.status() >= 400)
        errors.push(`${r.status()} ${new URL(r.url()).pathname}`);
    });
    await page.request.post("/api/auth/demo-login", {
      data: { user_id: role.user },
    });
    for (const path of role.pages) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${role.user} ${path}`,
      ).toBeTruthy();
    }
    await page.goto(role.forbidden);
    await expect(page).toHaveURL(
      new RegExp(role.fallback === "/" ? "/$" : `${role.fallback}$`),
    );
    if (role.user === "technical-1")
      await expect(
        page.getByText("Monitor บริการที่กำลังรัน", { exact: true }),
      ).toBeVisible();
    else await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (
      ["inspector-1", "manager-1", "warehouse-1", "auditor-1"].includes(
        role.user,
      )
    )
      await expect(
        page.getByRole("heading", { name: "วันนี้ทำแปลงไหน" }),
      ).toHaveCount(0);
    expect(errors).toEqual([]);
    await page.screenshot({
      path: `artifacts/audit-${role.user}-${info.project.name}.png`,
      fullPage: true,
    });
  });
}

test("registry editor preserves saved dates and the untouched crop or standard scope", async ({
  page,
}) => {
  await page.request.post("/api/auth/demo-login", {
    data: { user_id: "manager-1" },
  });
  const existing = (
    await (
      await page.request.get(
        "/api/registry?activity=all&include_unapproved=true",
      )
    ).json()
  ).find((r: any) => r.id === "liq-01");
  const entry = {
    ...existing,
    valid_from: "2026-01-01",
    valid_until: "2026-12-31",
    scope: { crops: ["ข้าวหอมมะลิ"], standards: ["T2"] },
  };
  await page.route(
    "**/api/registry?activity=all&include_unapproved=true",
    (r) => r.fulfill({ json: [entry] }),
  );
  let decision: any;
  await page.route("**/api/registry/liq-01/decision", async (route) => {
    decision = route.request().postDataJSON();
    await route.fulfill({
      json: { ...entry, ...decision.fields, version: entry.version + 1 },
    });
  });
  await page.goto("/registry");
  await page
    .locator(".staff-work-card")
    .filter({ hasText: entry.name })
    .click();
  await expect(
    page.getByRole("textbox", { name: "วันเริ่มอนุมัติ", exact: true }),
  ).toHaveValue("2026-01-01");
  await expect(
    page.getByRole("textbox", { name: "วันหมดอายุ (ถ้ามี)", exact: true }),
  ).toHaveValue("2026-12-31");
  await expect(
    page.getByRole("combobox", { name: "ขอบเขตพืช", exact: true }),
  ).toHaveValue("ข้าวหอมมะลิ");
  await expect(
    page.getByRole("combobox", { name: "ขอบเขตสถานะ", exact: true }),
  ).toHaveValue("T2");
  await page
    .getByRole("combobox", { name: "ขอบเขตพืช", exact: true })
    .selectOption("ถั่วเหลือง");
  await expect(
    page.getByRole("combobox", { name: "ขอบเขตสถานะ", exact: true }),
  ).toHaveValue("T2");
  await page
    .getByRole("combobox", { name: "ขอบเขตสถานะ", exact: true })
    .selectOption("T1");
  await expect(
    page.getByRole("combobox", { name: "ขอบเขตพืช", exact: true }),
  ).toHaveValue("ถั่วเหลือง");
  await page
    .getByRole("textbox", { name: "เหตุผล / ผลตรวจ / รายละเอียด" })
    .fill("ตรวจขอบเขตของทะเบียน");
  await page
    .getByRole("button", { name: "บันทึกเวอร์ชันทะเบียน", exact: true })
    .click();
  await expect(
    page.getByText("ทำรายการเรียบร้อย", { exact: true }),
  ).toBeVisible();
  expect(decision.fields.scope).toEqual({
    crops: ["ถั่วเหลือง"],
    standards: ["T1"],
  });
  expect(decision.fields.valid_from).toBeUndefined();
});

test("a former assignee sees a read-only activity and filtering clears hidden batch selections", async ({
  page,
}) => {
  await page.request.post("/api/auth/demo-login", {
    data: { user_id: "extension-1" },
  });
  const w = await (await page.request.get("/api/workspace")).json();
  const base = {
    id: "audit-assignment-fixture",
    member_id: "member-demo-01",
    area_id: "area-1",
    context: { activity: "input", activity_date: w.today },
    input_kind: "fertilizer",
    fields: { item: "ปุ๋ยคอก", quantity: 20, unit: "กิโลกรัม" },
    plot: w.plots.find((p: any) => p.id === "plot-01"),
    cycle: w.cycles.find((c: any) => c.id === "cycle-01"),
    status: "submitted",
    assigned_to: "extension-other",
    recorded_by: "farmer-1",
    rule_flags: [],
    evidence: [],
    version: 1,
  };
  const own = {
    ...base,
    id: "audit-own-fixture",
    assigned_to: "extension-1",
    kind: "activity",
  };
  await page.route("**/api/activities", (r) =>
    r.fulfill({ json: [base, own] }),
  );
  await page.route("**/api/tasks", (r) =>
    r.fulfill({ json: { tasks: [own], counts: {} } }),
  );
  await page.route("**/api/notifications", (r) =>
    r.fulfill({
      json: [
        {
          id: "audit-notice",
          kind: "activity",
          entity_id: base.id,
          message: "งานเดิมที่เคยมอบหมาย",
          read: true,
          created_at: new Date().toISOString(),
        },
      ],
    }),
  );
  await page.route("**/api/notifications/audit-notice/read", (r) =>
    r.fulfill({ json: {} }),
  );
  await page.route(`**/api/audit/activity/${base.id}`, (r) =>
    r.fulfill({ json: [] }),
  );
  await page.goto("/notifications");
  await page.getByRole("button", { name: /งานเดิมที่เคยมอบหมาย/ }).click();
  await expect(
    page.getByRole("heading", { name: "ปุ๋ยคอก", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "ตรวจความครบและส่งผู้ตรวจ", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "เหตุผล / ผลตรวจ / รายละเอียด" }),
  ).toHaveCount(0);
  await page.goto("/tasks");
  await page.getByRole("checkbox", { name: `เลือกกิจกรรม ${own.id}` }).check();
  await expect(page.locator(".batch-bar")).toBeVisible();
  await page.getByLabel("กรองสมาชิก").selectOption("member-demo-02");
  await expect(page.locator(".batch-bar")).toHaveCount(0);
});

test("extension can continue a member's planting into harvest and delivery", async ({
  page,
}) => {
  await page.request.post("/api/auth/demo-login", {
    data: { user_id: "farmer-1" },
  });
  const w = await (await page.request.get("/api/workspace")).json();
  const planted = await (
    await page.request.post("/api/activities", {
      data: {
        client_request_id: crypto.randomUUID(),
        context: {
          plot_id: "plot-02",
          cycle_id: "cycle-02",
          activity: "plant",
          activity_date: w.today,
        },
        fields: { item: "เมล็ดข้าวหอมมะลิ", quantity: 20, unit: "กิโลกรัม" },
      },
    })
  ).json();
  expect(
    (
      await page.request.post(`/api/activities/${planted.id}/action`, {
        data: { action: "submit", version: planted.version },
      })
    ).ok(),
  ).toBeTruthy();
  await page.request.post("/api/auth/demo-login", {
    data: { user_id: "extension-1" },
  });
  await page.goto("/record");
  await expect(
    page.getByRole("heading", { name: "ช่วยบันทึกให้สมาชิก" }),
  ).toBeVisible();
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: /^เก็บเกี่ยว/ })
    .click();
  await page
    .locator(".continue-work")
    .filter({ hasText: "แปลงหนองน้ำ" })
    .click();
  await expect(
    page.getByRole("heading", { name: "เก็บเกี่ยวได้เท่าไร" }),
  ).toBeVisible();
  await page.getByText("กรอกเอง / แก้รายละเอียด", { exact: true }).click();
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue(
    "ข้าวหอมมะลิ",
  );
  await page.getByLabel("ปริมาณ", { exact: true }).fill("50");
  await page.getByLabel("หน่วย", { exact: true }).selectOption("กิโลกรัม");
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย" }),
  ).toBeVisible();
  const activities = await (await page.request.get("/api/activities")).json();
  expect(
    activities.some(
      (a: any) =>
        a.context.activity === "harvest" &&
        a.context.cycle_id === "cycle-02" &&
        a.fields.quantity === 50 &&
        a.recorded_by === "extension-1" &&
        a.member_id === "member-demo-01",
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "บันทึกอีกงาน", exact: true }).click();
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: /^ส่งผลผลิต/ })
    .click();
  await page
    .locator(".continue-work")
    .filter({ hasText: "แปลงหนองน้ำ" })
    .filter({ hasText: "เก็บได้ 50 กิโลกรัม" })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "ส่งผลผลิตเท่าไร" }),
  ).toBeVisible();
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue(
    "ข้าวหอมมะลิ",
  );
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("");
});

test("changing the NC plot clears the old activity and excludes other farmers from assignees", async ({
  page,
}) => {
  await page.request.post("/api/auth/demo-login", {
    data: { user_id: "manager-1" },
  });
  const w = await (await page.request.get("/api/workspace")).json();
  await page.route("**/api/activities", (r) =>
    r.fulfill({
      json: [
        {
          id: "nc-plot-one",
          plot: w.plots.find((p: any) => p.id === "plot-01"),
          cycle: { id: "cycle-01" },
          context: { activity: "plant" },
          fields: { item: "เมล็ดถั่วเหลือง" },
          assigned_to: "inspector-1",
        },
      ],
    }),
  );
  await page.goto("/inspections");
  const form = page
    .locator(".panel")
    .filter({
      has: page.getByRole("heading", { name: "เปิดข้อบกพร่อง", exact: true }),
    });
  await form
    .getByRole("combobox", { name: "แปลง", exact: true })
    .selectOption("plot-01");
  await form
    .getByRole("combobox", { name: "กิจกรรม (ถ้ามี)", exact: true })
    .selectOption("nc-plot-one");
  await form
    .getByRole("combobox", { name: "แปลง", exact: true })
    .selectOption("plot-04");
  await expect(
    form.getByRole("combobox", { name: "กิจกรรม (ถ้ามี)", exact: true }),
  ).toHaveValue("");
  const assignee = form.getByRole("combobox", {
    name: "ผู้รับผิดชอบ",
    exact: true,
  });
  await expect(assignee).toHaveValue("farmer-2");
  expect(
    await assignee
      .locator("option")
      .evaluateAll((nodes) => nodes.map((n) => (n as HTMLOptionElement).value)),
  ).toEqual(expect.arrayContaining(["farmer-2", "extension-1"]));
  expect(
    await assignee
      .locator("option")
      .evaluateAll((nodes) => nodes.map((n) => (n as HTMLOptionElement).value)),
  ).not.toEqual(expect.arrayContaining(["farmer-1"]));
});
