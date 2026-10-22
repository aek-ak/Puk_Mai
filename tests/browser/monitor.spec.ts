import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";

test.beforeEach(async ({ page }) => {
  await page.request.post("/api/auth/demo-login", {
    data: { user_id: "technical-1" },
  });
});

test("runtime monitor displays actual resources and usage on both screen sizes", async ({
  page,
}, info) => {
  await page.goto("/dev");
  await expect(
    page.getByText("Monitor บริการที่กำลังรัน", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("asr-ram")).toContainText(/MB|GB/);
  await expect(
    page.getByRole("heading", { name: "เว็บเรียกใช้มันตรงไหน" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "โมเดลข้อความอยู่ที่ Typhoon ไม่ใช้ RAM โหลดโมเดลบนเครื่องนี้",
    ),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `artifacts/monitor-${info.project.name}.png`,
    fullPage: true,
  });
});

test("real requests appear as active work and completed ASR/Text counters", async ({
  page,
  request,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Real request lifecycle is exercised once.",
  );
  test.skip(
    !existsSync("data/test-audio/cv_test.wav"),
    "Official audio fixture required.",
  );
  test.setTimeout(190000);
  const before = await (await request.get("/api/health")).json();
  await page.goto("/dev");
  await page
    .locator("input[type=file]")
    .setInputFiles("data/test-audio/cv_test.wav");
  await page.getByRole("button", { name: "ทดสอบเฉพาะ ASR" }).click();
  await expect(page.locator(".runtime-activity.working")).toBeVisible({
    timeout: 15000,
  });
  await expect(
    page.getByRole("heading", { name: "ข้อความถอดเสียงต้นฉบับ" }),
  ).toBeVisible({ timeout: 160000 });
  await expect(page.getByTestId("asr-requests")).toHaveText(
    String(before.asr.runtime.requests_total + 1),
  );
  await expect(page.locator(".runtime-activity.working")).toHaveCount(0);
  const after = await (await request.get("/api/health")).json();
  expect(after.asr.runtime.successes_total).toBe(
    before.asr.runtime.successes_total + 1,
  );
  expect(after.asr.runtime.last_request.processing_ms).toBeGreaterThan(0);
  await page.getByRole("button", { name: "ตรวจการเรียกจริง" }).click();
  await expect(page.getByTestId("text-requests")).toHaveText(
    String(after.text.runtime.requests_total + 1),
  );
  await page.screenshot({
    path: "artifacts/monitor-real-requests.png",
    fullPage: true,
  });
});

test("monitor warns when it cannot fetch fresh backend status", async ({
  page,
}) => {
  await page.goto("/dev");
  await expect(page.getByTestId("asr-ram")).toContainText(/MB|GB/);
  await page.route("**/api/health", (route) => route.abort("failed"));
  await expect(page.getByRole("alert")).toContainText("ข้อมูลด้านล่างอาจเก่า", {
    timeout: 10000,
  });
  await expect(page.getByText("ข้อมูลเก่า", { exact: true })).toHaveCount(2);
});

test("choosing the technical demo account opens the monitor immediately", async ({
  page,
}) => {
  await page.goto("/demo");
  await expect(page.getByText("ผู้ดูแลระบบสาธิต", { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "เกษตรกร", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "เลือกผู้ใช้งาน", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".demo-account")).toHaveCount(6);
  await expect(page.getByText("ผู้ดูแลระบบสาธิต", { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "เปลี่ยนบทบาท", exact: true }).click();
  await page
    .getByRole("button", { name: "ผู้ดูแลเทคนิค", exact: true })
    .click();
  await expect(page.locator(".demo-account")).toHaveCount(1);
  await page
    .getByRole("button", { name: /ผู้ดูแลระบบสาธิต ผู้ดูแลเทคนิค/ })
    .click();
  await expect(
    page.getByText("Monitor บริการที่กำลังรัน", { exact: true }),
  ).toBeVisible();
});
