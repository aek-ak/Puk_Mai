import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, user = "farmer-1") {
  await page.request.post("/api/auth/demo-login", { data: { user_id: user } });
}
async function details(page: Page, kind: "fertilizer" | "ferment" = "ferment") {
  await login(page);
  await page.goto("/record");
  await page.getByRole("button", { name: /แปลงหน้าบ้าน ถั่วเหลือง/ }).click();
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await page
    .getByRole("button", {
      name: kind === "fertilizer" ? "ใส่ปุ๋ย" : "ใช้น้ำหมัก",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ใส่รายละเอียด", exact: true }),
  ).toBeVisible();
  await page.getByText("กรอกเอง / แก้รายละเอียด", { exact: true }).click();
  await page
    .getByText(
      kind === "fertilizer"
        ? "เลือกปุ๋ย / ค้นหารายการ"
        : "เลือกน้ำหมัก / ค้นหารายการ",
      { exact: true },
    )
    .click();
}

test("unregistered speech keeps its name and an uncertain correction clears the previous inferred name", async ({
  page,
}, info) => {
  await details(page, "fertilizer");
  await page.route("**/api/drafts", async (route) => {
    const body = route.request().postDataJSON();
    const response = await page.request.post("/api/drafts/manual", {
      data: body,
    });
    expect(response.ok()).toBeTruthy();
    const result = await response.json();
    // Test UI application of the actual server grounding, with numeric
    // extraction isolated from the external text model.
    await route.fulfill({
      json: {
        ...result,
        fields: { ...result.fields, quantity: 30, unit: "ลิตร" },
      },
    });
  });
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  const text = page.getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล");
  await text.fill("ใช้ปุ๋ยน้ํามักหอยแครงสามสิบลิตร");
  await page.getByRole("button", { name: "เสนอข้อมูลจากข้อความ" }).click();
  const review = page.getByRole("region", { name: "ตรวจข้อมูลจากคำพูด" });
  await expect(review).toContainText("ปุ๋ยน้ํามักหอยแครง");
  await expect(review).not.toContainText("ปุ๋ยหมักสูตรมูลสัตว์");
  await expect(review.getByRole("alert")).toContainText("คงชื่อตามคำพูดไว้");
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue(
    "ปุ๋ยน้ํามักหอยแครง",
  );
  await page.screenshot({
    path: `artifacts/spoken-name-${info.project.name}.png`,
    fullPage: true,
  });
  await text.fill("สามสิบลิตร");
  await page.getByRole("button", { name: "เสนอข้อมูลจากข้อความ" }).click();
  await expect(review.getByRole("alert")).toContainText(
    "ยังระบุชื่อจากคำพูดไม่ได้",
  );
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue("");
});

test("four steps, manual fields, reload, actual submission and history", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await details(page);
  await page.getByRole("button", { name: /^น้ำหมักหอยเชอรี่ หอย/ }).click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("23.5");
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  await page
    .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
    .fill("ข้อความที่ยังไม่ได้วิเคราะห์");
  await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("23.5");
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  await expect(
    page.getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล"),
  ).toHaveValue("ข้อความที่ยังไม่ได้วิเคราะห์");
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve) => {
          const r = indexedDB.open("pukmai-ics-local");
          r.onsuccess = () => resolve(r.result);
        });
        return new Promise((resolve) => {
          const r = db
            .transaction("state")
            .objectStore("state")
            .get("draft:farmer-1");
          r.onsuccess = () => resolve(r.result?.fields.quantity);
        });
      }),
    )
    .toBe(23.5);
  await page.reload();
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("23.5");
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "งานนี้ ตรงตามที่ทำไหม" }),
  ).toBeVisible();
  await page.screenshot({
    path: `artifacts/ics-review-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  const before = (await (await page.request.get("/api/activities")).json())
    .length;
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(
    page.getByText("ส่งสำเร็จ งานเข้าคิวทีมส่งเสริมแล้ว", { exact: true }),
  ).toBeVisible();
  const activities = await (await page.request.get("/api/activities")).json();
  expect(activities.length).toBe(before + 1);
  expect(activities[0].fields.quantity).toBe(23.5);
  await page
    .getByRole("button", { name: "ประวัติของฉัน", exact: true })
    .click();
  await expect(page.locator(".history-list")).toContainText("23.5");
  expect(errors).toEqual([]);
});

test("late AI cannot overwrite a manual number and ambiguous formulas require choice", async ({
  page,
}) => {
  await details(page, "fertilizer");
  let complete!: () => void;
  const ready = new Promise<void>((r) => (complete = r));
  await page.route("**/api/drafts", async (route) => {
    const body = route.request().postDataJSON();
    await ready;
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
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  await page
    .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
    .fill("มื้อนี้ใส่ปุ๋ยหมักยี่สิบโล");
  await page.getByRole("button", { name: "เสนอข้อมูลจากข้อความ" }).click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("27");
  complete();
  await expect(
    page.getByText("เสนอข้อมูลแล้ว ช่องที่คุณแก้เองยังเก็บไว้ตามเดิม", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("27");
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "ไปต่อ", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: /^ปุ๋ยหมักสูตรพืช เศษพืช/ }).click();
  await page
    .getByRole("button", { name: "ใช้รายละเอียดจากคำพูด", exact: true })
    .click();
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("20");
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue(
    "ปุ๋ยหมักสูตรพืช",
  );
  await expect(
    page.getByRole("button", { name: "ไปต่อ", exact: true }),
  ).toBeEnabled();
});

test("harvest has a clear label and speaking a unit correction preserves other details", async ({
  page,
}, info) => {
  await login(page);
  const workspace = await (await page.request.get("/api/workspace")).json();
  const planted = await (
    await page.request.post("/api/activities", {
      data: {
        client_request_id: crypto.randomUUID(),
        context: {
          plot_id: "plot-01",
          cycle_id: "cycle-01",
          activity: "plant",
          activity_date: workspace.today,
        },
        fields: { item: "เมล็ดถั่วเหลือง", quantity: 20, unit: "กิโลกรัม" },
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
  await page.goto("/");
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: /^เก็บเกี่ยว/ })
    .click();
  await page
    .locator(".continue-work")
    .filter({ hasText: "แปลงหน้าบ้าน" })
    .click();
  await page.getByText("กรอกเอง / แก้รายละเอียด", { exact: true }).click();
  await expect(
    page
      .locator(".manual-entry")
      .getByText("ผลผลิตที่เก็บเกี่ยว", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".registry-picker")).toHaveCount(0);
  await page.getByLabel("ปริมาณ", { exact: true }).fill("8");
  const contextBefore = await page.locator(".context-strip").textContent();
  await page.route("**/api/drafts", async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({
      json: {
        id: "unit-correction-fixture",
        context: body.context,
        fields: { item: "ข้าวหอมมะลิ", quantity: 80, unit: "กิโลกรัม" },
        suggested_context: { activity_date: "2026-01-01", activity: "deliver" },
        conflicts: ["วันที่ในคำพูดต่างจากวันที่เลือก"],
        source: { text: body.text },
        item_candidates: [],
        registry_candidates: [],
      },
    });
  });
  await page.getByText("ตัวเลือกเพิ่มเติม", { exact: true }).click();
  await page.getByLabel("เลือกช่องที่ต้องการพูดแก้").selectOption("unit");
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  await page
    .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
    .fill("แก้หน่วยเป็นกิโลกรัม");
  await page.getByRole("button", { name: "เสนอข้อมูลจากข้อความ" }).click();
  await expect(page.locator(".spoken-review")).toBeVisible();
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue(
    "ถั่วเหลือง",
  );
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("8");
  await expect(page.getByLabel("หน่วย", { exact: true })).toHaveValue(
    "กิโลกรัม",
  );
  await expect(page.locator(".context-strip")).toHaveText(contextBefore!);
  await expect(page.getByText("ข้าวหอมมะลิ", { exact: false })).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  expect(
    await page
      .getByLabel("ปริมาณ", { exact: true })
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(20);
  await page.screenshot({
    path: `artifacts/senior-record-${info.project.name}.png`,
    fullPage: true,
  });
});

test("care offers only planting, fertilizer and ferment and filters each choice", async ({
  page,
}, info) => {
  await login(page);
  await page.goto("/");
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: /^ปลูก/ })
    .click();
  await page.getByRole("button", { name: /แปลงหน้าบ้าน ถั่วเหลือง/ }).click();
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await expect(page.locator(".activity-card")).toHaveText([
    "ปลูก",
    "ใส่ปุ๋ย",
    "ใช้น้ำหมัก",
  ]);
  await expect(
    page.getByRole("button", { name: "เก็บเกี่ยว", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "ส่งผลผลิต", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "ใส่ปุ๋ย", exact: true }).click();
  await page.screenshot({
    path: `artifacts/care-choices-${info.project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await page.getByText("กรอกเอง / แก้รายละเอียด", { exact: true }).click();
  await page.getByText("เลือกปุ๋ย / ค้นหารายการ", { exact: true }).click();
  await expect(page.locator(".registry-results")).toContainText("ปุ๋ยคอก");
  await expect(page.locator(".registry-results")).not.toContainText("น้ำหมัก");
  await page.getByRole("button", { name: /^ปุ๋ยคอก มูลวัว/ }).click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("20");
  await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await page.getByRole("button", { name: "ใช้น้ำหมัก", exact: true }).click();
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("");
  await page.getByText("เลือกน้ำหมัก / ค้นหารายการ", { exact: true }).click();
  await expect(page.locator(".registry-results")).toContainText(
    "น้ำหมักหอยเชอรี่",
  );
  await expect(page.locator(".registry-results")).not.toContainText("ปุ๋ยคอก");
  await page
    .getByRole("button", { name: "ขอเพิ่มรายการในทะเบียน", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "ประเภท", exact: true }),
  ).toHaveValue("ferment");
  await expect(
    page.getByRole("combobox", { name: "หน่วย", exact: true }),
  ).toHaveValue("ลิตร");
  await page.getByRole("button", { name: "กลับ", exact: true }).click();
  await page.getByText("เลือกน้ำหมัก / ค้นหารายการ", { exact: true }).click();
  await page.getByRole("button", { name: /^น้ำหมักหอยเชอรี่ หอย/ }).click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("15");
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await expect(page.locator(".summary-grid")).toContainText("ใช้น้ำหมัก");
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย" }),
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

test("offline draft survives reload and outbox retries once without duplicates", async ({
  page,
  context,
}) => {
  await details(page);
  await page.getByRole("button", { name: /^น้ำหมักหอยเชอรี่ หอย/ }).click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("19");
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const before = (await (await page.request.get("/api/activities")).json())
    .length;
  await context.setOffline(true);
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(page.getByText(/รอส่ง · เก็บในเครื่องแล้ว/)).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "งานนี้ ตรงตามที่ทำไหม" }),
  ).toBeVisible();
  await expect(page.locator(".outbox")).toContainText("รอส่ง 1 รายการ");
  await context.setOffline(false);
  await expect(
    page.getByText("ส่งสำเร็จ งานเข้าคิวทีมส่งเสริมแล้ว", { exact: true }),
  ).toBeVisible();
  await page.reload();
  expect(
    (await (await page.request.get("/api/activities")).json()).length,
  ).toBe(before + 1);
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
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("31");
  release();
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("31");
  await page.reload();
  await expect(page.locator("audio")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("31");
});
