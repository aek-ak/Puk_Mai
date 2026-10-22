import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, user = "farmer-1") {
  await page.request.post("/api/auth/demo-login", { data: { user_id: user } });
}
async function manual(page: Page) {
  if ((await page.locator(".manual-entry").getAttribute("open")) === null)
    await page.getByText("กรอกเอง / แก้รายละเอียด", { exact: true }).click();
}
async function speech(page: Page) {
  if ((await page.locator(".manual-entry").getAttribute("open")) !== null)
    await page.getByText("กรอกเอง / แก้รายละเอียด", { exact: true }).click();
  if (!(await page.getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล").isVisible()))
    await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
}
async function details(page: Page, kind: "fertilizer" | "ferment" = "ferment") {
  await login(page);
  await page.goto("/record");
  await page.getByRole("button", { name: /แปลงหน้าบ้าน ถั่วเหลือง/ }).click();
  await page
    .getByRole("button", {
      name: kind === "fertilizer" ? "ใส่ปุ๋ย" : "ใช้น้ำหมัก",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "บอกสิ่งที่ทำ", exact: true }),
  ).toBeVisible();
}

test("unregistered speech keeps its name and a subsequent nameless correction clears it", async ({
  page,
}) => {
  await details(page, "fertilizer");
  await page.route("**/api/drafts", async (route) => {
    const response = await page.request.post("/api/drafts/manual", {
      data: route.request().postDataJSON(),
    });
    expect(response.ok()).toBeTruthy();
    const result = await response.json();
    await route.fulfill({
      json: {
        ...result,
        fields: { ...result.fields, quantity: 30, unit: "ลิตร" },
      },
    });
  });
  await speech(page);
  await page
    .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
    .fill("ใช้ปุ๋ยน้ํามักหอยแครงสามสิบลิตร");
  await page.getByRole("button", { name: "เสนอข้อมูลจากข้อความ" }).click();
  await expect(
    page.getByRole("heading", { name: "ตรวจแล้วส่ง", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".editable-summary")).toContainText(
    "ปุ๋ยน้ํามักหอยแครง",
  );
  await expect(page.locator(".editable-summary")).not.toContainText(
    "ปุ๋ยหมักสูตรมูลสัตว์",
  );
  await expect(page.getByRole("alert")).toContainText("คงชื่อตามคำพูดไว้");
  await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await speech(page);
  await page.getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล").fill("สามสิบลิตร");
  await page.getByRole("button", { name: "เสนอข้อมูลจากข้อความ" }).click();
  await expect(page.locator(".spoken-review")).toContainText(
    "ยังระบุชื่อจากคำพูดไม่ได้",
  );
  await manual(page);
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "ตรวจข้อมูล", exact: true }),
  ).toBeDisabled();
});

test("manual draft survives reload, summary edits persist, and one confirmation submits once", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await details(page);
  await manual(page);
  await page
    .getByRole("button", { name: "น้ำหมักหอยเชอรี่", exact: true })
    .click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("23.5");
  await page.reload();
  await manual(page);
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("23.5");
  await page.getByRole("button", { name: "ตรวจข้อมูล", exact: true }).click();
  await page.getByRole("button", { name: /ปริมาณ 23.5 ลิตร/ }).click();
  await page
    .getByRole("spinbutton", { name: "ปริมาณ", exact: true })
    .fill("24.5");
  await page.getByRole("button", { name: "แก้เสร็จแล้ว", exact: true }).click();
  await expect(page.locator(".editable-summary")).toContainText("24.5 ลิตร");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `artifacts/ics-review-${info.project.name}.png`,
    fullPage: true,
  });
  const before = (await (await page.request.get("/api/activities")).json())
    .length;
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย", exact: true }),
  ).toBeVisible();
  const activities = await (await page.request.get("/api/activities")).json();
  expect(activities.length).toBe(before + 1);
  expect(activities[0].fields.quantity).toBe(24.5);
  await page
    .getByRole("button", { name: "ประวัติของฉัน", exact: true })
    .click();
  await expect(page.locator(".history-list")).toContainText("24.5");
  expect(errors).toEqual([]);
});

test("ambiguous formulas stay on entry and AI preserves an existing manual amount", async ({
  page,
}) => {
  await details(page, "fertilizer");
  await manual(page);
  await page.getByLabel("ปริมาณ", { exact: true }).fill("27");
  await page.route("**/api/drafts", async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({
      json: {
        id: "controlled-ui-fixture",
        context: body.context,
        fields: {
          item: null,
          quantity: 20,
          unit: "กิโลกรัม",
          destination: null,
          sacks: null,
        },
        source: { text: body.text },
        conflicts: [],
        item_candidates: ["ปุ๋ยหมักสูตรพืช", "ปุ๋ยหมักสูตรมูลสัตว์"],
        registry_candidates: [],
        missing: ["item"],
        text_meta: null,
      },
    });
  });
  await speech(page);
  await page
    .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
    .fill("ใส่ปุ๋ยหมักยี่สิบโล");
  await page.getByRole("button", { name: "เสนอข้อมูลจากข้อความ" }).click();
  await expect(page.locator(".spoken-review")).toContainText(
    "ชื่อใกล้กันหลายสูตร",
  );
  await manual(page);
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("27");
  await expect(
    page.getByRole("button", { name: "ตรวจข้อมูล", exact: true }),
  ).toBeDisabled();
  await page
    .locator(".spoken-review")
    .getByRole("button", { name: "ปุ๋ยหมักสูตรพืช", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "ตรวจข้อมูล", exact: true }),
  ).toBeEnabled();
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue(
    "ปุ๋ยหมักสูตรพืช",
  );
});

test("care has only three choices, category changes clear old fields and registry selection stays linked", async ({
  page,
}) => {
  await login(page);
  await page.goto("/record");
  await expect(page.locator(".care-activities .activity-card")).toHaveText([
    "ปลูก",
    "ใส่ปุ๋ย",
    "ใช้น้ำหมัก",
  ]);
  await page.getByRole("button", { name: /แปลงหน้าบ้าน ถั่วเหลือง/ }).click();
  await page.getByRole("button", { name: "ใส่ปุ๋ย", exact: true }).click();
  await manual(page);
  await expect(page.locator(".quick-record-items")).not.toContainText(
    "น้ำหมัก",
  );
  await page.getByLabel("รายการ", { exact: true }).fill("ปุ๋ยคอก");
  await page.getByLabel("ปริมาณ", { exact: true }).fill("20");
  await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await page.getByRole("button", { name: "ใช้น้ำหมัก", exact: true }).click();
  await manual(page);
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("");
  await expect(page.locator(".quick-record-items")).not.toContainText(
    "ปุ๋ยคอก",
  );
  await page
    .getByRole("button", { name: "น้ำหมักหอยเชอรี่", exact: true })
    .click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("15");
  await page.getByRole("button", { name: "ตรวจข้อมูล", exact: true }).click();
  await expect(page.locator(".editable-summary")).toContainText("ใช้น้ำหมัก");
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย", exact: true }),
  ).toBeVisible();
  const activities = await (await page.request.get("/api/activities")).json();
  expect(
    activities.some(
      (a: any) =>
        a.input_kind === "ferment" &&
        a.fields.quantity === 15 &&
        a.registry_id === "liq-01",
    ),
  ).toBeTruthy();
});

test("offline outbox retries after reconnect without duplicate records", async ({
  page,
  context,
}) => {
  await details(page);
  await manual(page);
  await page
    .getByRole("button", { name: "น้ำหมักหอยเชอรี่", exact: true })
    .click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("19");
  await page.getByRole("button", { name: "ตรวจข้อมูล", exact: true }).click();
  const before = (await (await page.request.get("/api/activities")).json())
    .length;
  await context.setOffline(true);
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(page.locator(".outbox")).toContainText("รอส่ง 1 รายการ");
  await context.setOffline(false);
  await expect(
    page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย", exact: true }),
  ).toBeVisible();
  await page.reload();
  expect(
    (await (await page.request.get("/api/activities")).json()).length,
  ).toBe(before + 1);
});

test("a spoken unit-only correction keeps the selected crop, amount and original cycle", async ({
  page,
}) => {
  await login(page);
  const w = await (await page.request.get("/api/workspace")).json();
  const planted = await (
    await page.request.post("/api/activities", {
      data: {
        client_request_id: crypto.randomUUID(),
        context: {
          plot_id: "plot-01",
          cycle_id: "cycle-01",
          activity: "plant",
          activity_date: w.today,
        },
        fields: { item: "เมล็ดถั่วเหลือง", quantity: 20, unit: "กิโลกรัม" },
      },
    })
  ).json();
  await page.request.post(`/api/activities/${planted.id}/action`, {
    data: { action: "submit", version: planted.version },
  });
  await page.goto("/");
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: /^เก็บเกี่ยว/ })
    .click();
  await page
    .locator(".continue-work")
    .filter({ hasText: "แปลงหน้าบ้าน" })
    .click();
  await manual(page);
  await page.getByLabel("ปริมาณ", { exact: true }).fill("8");
  await page.route("**/api/drafts", async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({
      json: {
        id: "unit-correction-fixture",
        context: body.context,
        fields: { item: "ข้าวหอมมะลิ", quantity: 80, unit: "กิโลกรัม" },
        conflicts: [],
        source: { text: body.text },
        item_candidates: [],
      },
    });
  });
  await page.getByText("ตัวเลือกเพิ่มเติม", { exact: true }).click();
  await page.getByLabel("เลือกช่องที่ต้องการพูดแก้").selectOption("unit");
  await speech(page);
  await page
    .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
    .fill("แก้หน่วยเป็นกิโลกรัม");
  await page.getByRole("button", { name: "เสนอข้อมูลจากข้อความ" }).click();
  await expect(page.locator(".editable-summary")).toContainText("ถั่วเหลือง");
  await expect(page.locator(".editable-summary")).toContainText("8 กิโลกรัม");
  await expect(page.locator(".editable-summary")).not.toContainText(
    "ข้าวหอมมะลิ",
  );
});

test("demo officer queues, manager registry and read-only auditor render with scoped backend", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, "extension-1");
  await page.goto("/tasks");
  await expect(
    page.getByRole("heading", { name: "งานของฉัน", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: `artifacts/ics-staff-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await login(page, "manager-1");
  await page.goto("/registry");
  await expect(
    page.getByRole("heading", { name: "ทะเบียนกลาง", exact: true }),
  ).toBeVisible();
  await login(page, "auditor-1");
  await page.goto("/tasks");
  const response = await page.request.post("/api/settings", {
    data: {
      version: 1,
      action: "changed",
      reason: "forged",
      fields: { backdate_days: 99 },
    },
  });
  expect(response.status()).toBe(403);
  expect(errors).toEqual([]);
});

test("officer review through manager approval and immutable amendment form", async ({
  page,
}, info) => {
  await login(page);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
  }).format(new Date());
  const q = info.project.name === "mobile" ? 63.179 : 63.178;
  const created = await (
    await page.request.post("/api/activities", {
      data: {
        context: {
          plot_id: "plot-01",
          cycle_id: "cycle-01",
          activity: "input",
          activity_date: today,
        },
        fields: { item: "น้ำหมักหอยเชอรี่", quantity: q, unit: "ลิตร" },
        registry_id: "liq-01",
        already_used: true,
        client_request_id: crypto.randomUUID(),
      },
    })
  ).json();
  expect(created.id).toBeTruthy();
  await page.request.post(`/api/activities/${created.id}/action`, {
    data: { version: created.version, action: "submit" },
  });
  for (const [who, button] of [
    ["extension-1", "ตรวจความครบและส่งผู้ตรวจ"],
    ["inspector-1", "ยืนยันผลตรวจและส่งผู้จัดการ"],
    ["manager-1", "อนุมัติภายใน"],
  ]) {
    await login(page, who);
    await page.goto("/tasks");
    await page
      .locator(".staff-work-row")
      .filter({
        has: page.getByLabel("เลือกกิจกรรม " + created.id, { exact: true }),
      })
      .getByRole("button")
      .click();
    await page
      .getByLabel("เหตุผล / ผลตรวจ / รายละเอียด")
      .fill("ตรวจหลักฐานสาธิตและข้อมูลครบแล้ว");
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(
      page.getByText("ทำรายการเรียบร้อย", { exact: true }),
    ).toBeVisible();
  }
  await login(page);
  await page.goto("/history");
  await page
    .locator(".history-card")
    .filter({ hasText: String(q) })
    .first()
    .click();
  await page
    .getByRole("button", { name: "ขอแก้ไขเวอร์ชันใหม่", exact: true })
    .click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill(String(q + 1));
  await page.getByLabel("เหตุผลขอแก้ไข").fill("ระบุปริมาณคลาดเคลื่อน");
  await page.getByRole("button", { name: "ส่งคำขอแก้ไข", exact: true }).click();
  await expect(
    page.getByText("ส่งคำขอแก้ไขแล้ว ข้อมูลอนุมัติเดิมยังคงอยู่", {
      exact: true,
    }),
  ).toBeVisible();
  const old = (await (await page.request.get("/api/activities")).json()).find(
    (a: any) => a.id === created.id,
  );
  expect(old.fields.quantity).toBe(q);
  expect(old.status).toBe("internally_approved");
});

test("a newer audio upload ignores the previous pending ASR response and preserves audio across reload", async ({
  page,
}) => {
  await details(page);
  let first = true,
    release!: () => void;
  const pending = new Promise<void>((r) => (release = r));
  await page.route("**/api/transcribe", async (route) => {
    const earlier = first;
    first = false;
    if (earlier) await pending;
    try {
      await route.fulfill({
        json: {
          text: earlier
            ? "ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร"
            : "ใส่น้ำหมักหอยเชอรี่สามสิบเอ็ดลิตร",
          transcript_id: "ui-fixture",
          model_id: "ui-fixture",
          provider: "controlled-transport",
        },
      });
    } catch {
      /* aborted old request */
    }
  });
  await page.route("**/api/drafts", async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({
      json: {
        id: "ui-fixture",
        context: body.context,
        source: { text: body.text },
        fields: {
          item: "น้ำหมักหอยเชอรี่",
          quantity: body.text.includes("สามสิบเอ็ด") ? 31 : 20,
          unit: "ลิตร",
        },
        conflicts: [],
        item_candidates: [],
        registry_candidates: [],
        missing: [],
      },
    });
  });
  const input = page
    .locator("input[type=file]")
    .filter({ hasNot: page.locator('[accept="image/*,application/pdf"]') })
    .first();
  // Synthetic WAV bytes exercise only the transport/race UI, never model accuracy.
  const file = {
    name: "ui.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("controlled-ui-audio"),
  };
  await input.setInputFiles(file);
  await expect(page.locator(".inline-status")).toContainText("กำลังแปลงเสียง");
  await input.setInputFiles({ ...file, name: "new-ui.wav" });
  await expect(page.locator(".editable-summary")).toContainText("31 ลิตร");
  release();
  await expect(page.locator(".editable-summary")).toContainText("31 ลิตร");
  await page.reload();
  await expect(page.locator(".editable-summary")).toContainText("31 ลิตร");
  await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await page.getByText("ไฟล์เสียง / ฟังเสียงเดิม", { exact: true }).click();
  await page
    .getByText("ฟังเสียงที่อัดไว้ / ลองส่งอีกครั้ง", { exact: true })
    .click();
  await expect(page.locator("audio")).toHaveAttribute("src", /^blob:/);
});
