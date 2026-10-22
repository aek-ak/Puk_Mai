import { test, expect } from "@playwright/test";

test("harvest and delivery ask for their source after speech and retain the planted crop and cycle", async ({
  page,
}) => {
  await page.request.post("/api/auth/demo-login", {
    data: { user_id: "farmer-1" },
  });
  const workspace = await (await page.request.get("/api/workspace")).json();
  const planted = await page.request.post("/api/activities", {
    data: {
      client_request_id: crypto.randomUUID(),
      context: {
        plot_id: "plot-02",
        cycle_id: "cycle-02",
        activity: "plant",
        activity_date: workspace.today,
      },
      fields: { item: "เมล็ดข้าวหอมมะลิ", quantity: 20, unit: "กิโลกรัม" },
    },
  });
  expect(planted.ok()).toBeTruthy();
  const planting = await planted.json();
  expect(
    (
      await page.request.post(`/api/activities/${planting.id}/action`, {
        data: { action: "submit", version: planting.version },
      })
    ).ok(),
  ).toBeTruthy();
  await page.route("**/api/drafts", async (route) => {
    const body = route.request().postDataJSON();
    const response = await page.request.post("/api/drafts/manual", {
      data: body,
    });
    const draft = await response.json();
    await route.fulfill({
      json: {
        ...draft,
        fields: {
          ...draft.fields,
          quantity: body.context.activity === "harvest" ? 80 : 12,
          unit: "กิโลกรัม",
          ...(body.context.activity === "deliver"
            ? { destination: "จุดรับผลผลิตบ้านเกาะ", sacks: 2 }
            : {}),
        },
      },
    });
  });
  for (const job of ["เก็บเกี่ยว", "ส่งผลผลิต"]) {
    await page.goto("/");
    await page
      .locator(".simple-home-actions")
      .getByRole("button", { name: job, exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "กดเพื่อพูด", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".continue-work")).toHaveCount(0);
    await page.getByText("พูดไม่ได้ / ใช้วิธีอื่น", { exact: true }).click();
    await page.getByText("พิมพ์ประโยคแทนเสียง", { exact: true }).click();
    await page
      .getByLabel("ข้อความที่ต้องการให้ช่วยจัดข้อมูล")
      .fill(
        job === "เก็บเกี่ยว"
          ? "เก็บข้าวหอมมะลิแปดสิบกิโลกรัม"
          : "ส่งข้าวหอมมะลิสิบสองกิโลกรัม สองกระสอบ ไปจุดรับผลผลิตบ้านเกาะ",
      );
    await page
      .getByRole("button", { name: "เสนอข้อมูลจากข้อความ", exact: true })
      .click();
    if (job === "เก็บเกี่ยว")
      await page
        .locator(".continue-work")
        .filter({ hasText: "แปลงหนองน้ำ" })
        .first()
        .click();
    await expect(
      page.getByRole("heading", { name: "ตรวจแล้วส่ง", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".editable-summary")).toContainText(
      "แปลงหนองน้ำ",
    );
    await expect(page.locator(".editable-summary")).toContainText(
      "ข้าวหอมมะลิ",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page
      .getByRole("button", { name: "ยืนยันและส่ง", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย" }),
    ).toBeVisible();
  }
  const activities = await (await page.request.get("/api/activities")).json();
  for (const kind of ["harvest", "deliver"]) {
    const record = activities.find(
      (a: any) =>
        a.context.activity === kind && a.cycle.id === planting.cycle.id,
    );
    expect(record.fields.item).toBe("ข้าวหอมมะลิ");
    expect(record.context.plot_id).toBe("plot-02");
  }
});
