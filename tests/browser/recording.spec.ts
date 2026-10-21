import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-audio-capture=${resolve("data/test-audio/cv_test.wav")}`,
    ],
  },
});
test.beforeEach(async ({ page }) => {
  await page.request.post("/api/auth/demo-login", {
    data: { user_id: "technical-1" },
  });
});

test("MediaRecorder captures audio, stops, re-records and caps at 30 seconds", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Recorder timer tested once on desktop Chromium.",
  );
  test.skip(
    !existsSync("data/test-audio/cv_test.wav"),
    "Official audio fixture is required.",
  );
  test.setTimeout(100000);
  await context.grantPermissions(["microphone"]);
  await page.goto("/dev");
  await page.getByRole("button", { name: "เริ่มอัดเสียง" }).click();
  await expect(page.locator(".timer")).toContainText("00:02", {
    timeout: 8000,
  });
  await page.getByRole("button", { name: "หยุดอัดเสียง" }).click();
  await expect(page.locator("audio")).toHaveAttribute("src", /^blob:/);
  const firstUrl = await page.locator("audio").getAttribute("src");
  await page.getByRole("button", { name: "ทดสอบเฉพาะ ASR" }).click();
  await expect(
    page.getByRole("heading", { name: "ข้อความถอดเสียงต้นฉบับ" }),
  ).toBeVisible({ timeout: 45000 });
  await page.getByRole("button", { name: "อัดเสียงใหม่" }).click();
  await expect(
    page.getByRole("button", { name: "หยุดอัดเสียง" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "อัดเสียงใหม่" })).toBeVisible({
    timeout: 40000,
  });
  await expect(page.locator("audio")).not.toHaveAttribute("src", firstUrl!);
  await expect(page.locator(".recorder")).toContainText("อัดเสร็จแล้ว");
});
