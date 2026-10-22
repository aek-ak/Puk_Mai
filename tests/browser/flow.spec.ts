import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, user = "farmer-1") {
  await page.request.post("/api/auth/demo-login", { data: { user_id: user } });
}
async function start(page: Page, work = "ใช้น้ำหมัก") {
  await login(page);
  await page.goto("/");
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: work, exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "กดเพื่อพูด", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".farm-plots")).toHaveCount(0);
  await expect(page.getByRole("spinbutton")).toHaveCount(0);
}
async function alternatives(page: Page) {
  await page.getByText("พูดไม่ได้ / ใช้วิธีอื่น", { exact: true }).click();
}
async function say(page: Page, text: string) {
  await alternatives(page);
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  await page.getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล").fill(text);
  await page
    .getByRole("button", { name: "เสนอข้อมูลจากข้อความ", exact: true })
    .click();
}
async function choosePlot(page: Page) {
  await page.getByRole("heading", { name: "ทำแปลงไหน", exact: true }).waitFor();
  await page.getByRole("button", { name: /แปลงหน้าบ้าน ถั่วเหลือง/ }).click();
}
async function controlledDraft(page: Page, fields: Record<string, unknown>) {
  await page.route("**/api/drafts", async (route) => {
    const response = await page.request.post("/api/drafts/manual", {
      data: route.request().postDataJSON(),
    });
    expect(response.ok()).toBeTruthy();
    const draft = await response.json();
    await route.fulfill({
      json: { ...draft, fields: { ...draft.fields, ...fields } },
    });
  });
}

test("five jobs open speech directly and the microphone starts only on an explicit press", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as any).micCalls = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      (window as any).micCalls++;
      throw new DOMException("controlled denial", "NotAllowedError");
    };
  });
  await login(page);
  await page.goto("/");
  await expect(page.locator(".simple-home-actions > button")).toHaveCount(5);
  for (const job of [
    "ปลูก",
    "ใส่ปุ๋ย",
    "ใช้น้ำหมัก",
    "เก็บเกี่ยว",
    "ส่งผลผลิต",
  ]) {
    await page
      .locator(".simple-home-actions")
      .getByRole("button", { name: job, exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "กดเพื่อพูด", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("combobox")).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).micCalls)).toBe(0);
    await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
    await expect(page.locator(".draft-resume")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "ปลูก", exact: true }).click();
  await page.getByRole("button", { name: "กดเพื่อพูด", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "ยังไม่ได้อนุญาตไมโครโฟน",
  );
  expect(await page.evaluate(() => (window as any).micCalls)).toBe(1);
});

test("new work never resumes another draft; only entered drafts appear and remain recoverable after reload", async ({
  page,
}) => {
  await start(page, "ปลูก");
  await alternatives(page);
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  await page
    .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
    .fill("ปลูกเมล็ดข้าวยี่สิบกิโลกรัม");
  await page.getByRole("button", { name: "หน้าแรก", exact: true }).click();
  await expect(page.locator(".draft-resume")).toBeVisible();
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: "ใส่ปุ๋ย", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "ใส่ปุ๋ย", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "กดเพื่อพูด", exact: true }),
  ).toBeVisible();
  await alternatives(page);
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  await expect(
    page.getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล"),
  ).toHaveValue("");
  await page
    .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
    .fill("ใส่ปุ๋ยคอกสามกิโลกรัม");
  await page.getByRole("button", { name: "หน้าแรก", exact: true }).click();
  await expect(page.locator(".draft-resume")).toContainText("มี 2 บันทึก");
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: "ส่งผลผลิต", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "ส่งผลผลิต", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await page.reload();
  await expect(page.locator(".draft-resume")).toContainText("มี 2 บันทึก");
  await page.locator(".draft-resume").click();
  await expect(page.locator(".continue-work")).toHaveCount(2);
  await page
    .locator(".continue-work")
    .filter({ hasText: "ปลูกเมล็ดข้าวยี่สิบกิโลกรัม" })
    .click();
  await expect(
    page.getByRole("heading", { name: "ปลูก", exact: true }),
  ).toBeVisible();
  await alternatives(page);
  await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
  await expect(
    page.getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล"),
  ).toHaveValue("ปลูกเมล็ดข้าวยี่สิบกิโลกรัม");
});

test("speech precedes plot selection, summary edits survive reload and one confirmation submits once", async ({
  page,
}) => {
  await start(page);
  await controlledDraft(page, {
    item: "น้ำหมักหอยเชอรี่",
    quantity: 23.5,
    unit: "ลิตร",
  });
  await say(page, "ใช้น้ำหมักหอยเชอรี่ยี่สิบสามจุดห้าลิตร");
  await choosePlot(page);
  await expect(
    page.getByRole("heading", { name: "ตรวจแล้วส่ง", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /ปริมาณ 23.5 ลิตร/ }).click();
  await page
    .getByRole("spinbutton", { name: "ปริมาณ", exact: true })
    .fill("24.5");
  await page.getByRole("button", { name: "แก้เสร็จแล้ว", exact: true }).click();
  await page.reload();
  await expect(page.locator(".editable-summary")).toContainText("24.5 ลิตร");
  const before = (await (await page.request.get("/api/activities")).json())
    .length;
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย" }),
  ).toBeVisible();
  const activities = await (await page.request.get("/api/activities")).json();
  expect(activities.length).toBe(before + 1);
  expect(activities[0].fields.quantity).toBe(24.5);
});

test("an incomplete or unknown spoken input is retained and asks for missing values only after speech", async ({
  page,
}) => {
  await start(page, "ใส่ปุ๋ย");
  await controlledDraft(page, {
    item: "ปุ๋ยน้ำมักหอยแครง",
    quantity: null,
    unit: "ลิตร",
  });
  await say(page, "ใช้ปุ๋ยน้ำมักหอยแครง");
  await choosePlot(page);
  await expect(page.locator(".editable-summary")).toContainText(
    "ปุ๋ยน้ำมักหอยแครง",
  );
  await expect(page.locator(".editable-summary")).not.toContainText(
    "ปุ๋ยหมักสูตรมูลสัตว์",
  );
  await expect(
    page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: /ปริมาณ แตะเพื่อเติมจำนวน/ }).click();
  await page
    .getByRole("spinbutton", { name: "ปริมาณ", exact: true })
    .fill("30");
  await page.getByRole("button", { name: "แก้เสร็จแล้ว", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }),
  ).toBeEnabled();
});

test("manual fallback remains available without recording and still requires complete review", async ({
  page,
}) => {
  await start(page, "ปลูก");
  await alternatives(page);
  await page
    .getByRole("button", { name: "ให้ฉันกรอกเอง", exact: true })
    .click();
  await choosePlot(page);
  await expect(
    page.getByRole("heading", { name: "ตรวจแล้วส่ง", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: /รายการ แตะเพื่อเติมชื่อ/ }).click();
  await page
    .getByRole("textbox", { name: "เมล็ดพันธุ์ที่ปลูก", exact: true })
    .fill("เมล็ดถั่วเหลือง");
  await page.getByRole("button", { name: "แก้เสร็จแล้ว", exact: true }).click();
  await page.getByRole("button", { name: /ปริมาณ แตะเพื่อเติมจำนวน/ }).click();
  await page
    .getByRole("spinbutton", { name: "ปริมาณ", exact: true })
    .fill("20");
  await page
    .getByRole("combobox", { name: "หน่วย", exact: true })
    .selectOption("กิโลกรัม");
  await page.getByRole("button", { name: "แก้เสร็จแล้ว", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }),
  ).toBeEnabled();
});

test("offline confirmation queues one record and reconnect sends it without duplicate data", async ({
  page,
}) => {
  await start(page);
  await controlledDraft(page, {
    item: "น้ำหมักหอยเชอรี่",
    quantity: 29,
    unit: "ลิตร",
  });
  await say(page, "ใช้น้ำหมักหอยเชอรี่ยี่สิบเก้าลิตร");
  await choosePlot(page);
  await expect(
    page.getByRole("heading", { name: "ตรวจแล้วส่ง", exact: true }),
  ).toBeVisible();
  const before = (await (await page.request.get("/api/activities")).json())
    .length;
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(page.locator(".outbox")).toContainText("รอส่ง 1 รายการ");
  await page.context().setOffline(false);
  await expect(
    page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย" }),
  ).toBeVisible();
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
  await start(page, "ใช้น้ำหมัก");
  await alternatives(page);
  await page.getByText("ไฟล์เสียง / ฟังเสียงเดิม", { exact: true }).click();
  await page.getByText("ใช้ไฟล์เสียงที่มีอยู่", { exact: true }).click();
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
  await choosePlot(page);
  await expect(page.locator(".editable-summary")).toContainText("31 ลิตร");
  release();
  await expect(page.locator(".editable-summary")).toContainText("31 ลิตร");
  await page.reload();
  await expect(page.locator(".editable-summary")).toContainText("31 ลิตร");
  await page.getByText("เสียงที่บันทึกไว้", { exact: true }).click();
  await expect(page.locator("audio")).toHaveAttribute("src", /^blob:/);
});
