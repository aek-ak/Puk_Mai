import { test, expect } from "@playwright/test";

test("three main actions carry a planted rice cycle into harvest and delivery without losing a draft", async ({
  page,
}, info) => {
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
  const submitted = await page.request.post(
    `/api/activities/${planting.id}/action`,
    { data: { action: "submit", version: planting.version } },
  );
  expect(submitted.ok()).toBeTruthy();
  await page.goto("/");
  await expect(page.locator(".simple-home-actions > button")).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: "รายการโปรด", exact: true }),
  ).not.toBeVisible();
  await page.screenshot({
    path: `artifacts/simple-home-${info.project.name}.png`,
    fullPage: true,
  });
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: /^เก็บเกี่ยว/ })
    .click();
  await page
    .locator(".continue-work")
    .filter({ hasText: "แปลงหนองน้ำ" })
    .click();
  await expect(
    page.getByRole("heading", { name: "เก็บเกี่ยวได้เท่าไร", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".context-strip")).toContainText("แปลงหนองน้ำ");
  await expect(page.locator(".context-strip")).toContainText("เก็บเกี่ยว");
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue(
    "ข้าวหอมมะลิ",
  );
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("รายการ", { exact: true })).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "พูดแก้", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: `artifacts/simple-record-${info.project.name}.png`,
    fullPage: true,
  });
  await page.getByText("กรอกเอง / แก้รายละเอียด", { exact: true }).click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("80");
  await page.getByLabel("หน่วย", { exact: true }).selectOption("กิโลกรัม");
  await page.getByRole("button", { name: "ตรวจข้อมูล", exact: true }).click();
  await page.getByRole("button", { name: "ยืนยันและส่ง", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ส่งกิจกรรมเรียบร้อย" }),
  ).toBeVisible();
  const activities = await (await page.request.get("/api/activities")).json();
  expect(
    activities.some(
      (a: any) =>
        a.context.activity === "harvest" &&
        a.cycle.id === planting.cycle.id &&
        a.fields.item === "ข้าวหอมมะลิ" &&
        a.fields.quantity === 80,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "หน้าแรก", exact: true }).click();
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: /^ส่งผลผลิต/ })
    .click();
  await page
    .locator(".continue-work")
    .filter({ hasText: "แปลงหนองน้ำ" })
    .first()
    .click();
  await expect(page.locator(".context-strip")).toContainText("ส่งผลผลิต");
  await expect(page.getByLabel("รายการ", { exact: true })).toHaveValue(
    "ข้าวหอมมะลิ",
  );
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("");
  await page.getByText("กรอกเอง / แก้รายละเอียด", { exact: true }).click();
  await page.getByLabel("ปริมาณ", { exact: true }).fill("12");
  await page.getByRole("button", { name: "หน้าแรก", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /ทำบันทึกที่ค้างไว้ต่อ/ }),
  ).toBeVisible();
  await page
    .locator(".simple-home-actions")
    .getByRole("button", { name: /^ปลูก/ })
    .click();
  await expect(
    page.getByText(
      "มีบันทึกที่ยังไม่ส่ง เก็บไว้ให้แล้ว กรุณาทำบันทึกนี้ต่อก่อน",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByLabel("ปริมาณ", { exact: true })).toHaveValue("12");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
