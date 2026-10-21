import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, user = "farmer-1") {
  await page.request.post("/api/auth/demo-login", { data: { user_id: user } });
}
async function details(page: Page) {
  await login(page);
  await page.goto("/record");
  await page.getByRole("button", { name: /แปลงหน้าบ้าน ถั่วเหลือง/ }).click();
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await page.getByRole("button", { name: "ไปต่อ", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ใส่รายละเอียด", exact: true }),
  ).toBeVisible();
}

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
  await details(page);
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
  await expect(
    page.getByRole("button", { name: "ไปต่อ", exact: true }),
  ).toBeEnabled();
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
