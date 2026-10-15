import { test, expect, type Page } from "@playwright/test";
import { existsSync } from "node:fs";

// Explicit unconfigured-service fixtures keep fallback tests independent of
// whether the operator has subsequently configured a real server-side key.
async function simulateMissingTextKey(page: Page) {
  const status = await (await page.request.get('/api/health')).json();
  status.text.status = 'unconfigured';
  await page.route('**/api/health', route => route.fulfill({ json: status }));
  await page.route('**/api/check-text', route => route.fulfill({
    status: 503, contentType: 'application/json',
    body: JSON.stringify({ detail: 'ระบบช่วยจัดข้อมูลยังไม่พร้อม คุณกรอกช่องสั้น ๆ เองได้' }),
  }));
}

test("four steps, validation, back navigation, save, reload and history", async ({
  page,
}, info) => {
  await simulateMissingTextKey(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "วันนี้ทำแปลงไหน" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "ไปต่อ" })).toBeDisabled();
  await page.screenshot({
    path: `test-results/${info.project.name}-01-plots.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: /แปลงหน้าบ้าน ถั่วเหลือง/ }).click();
  await page.getByRole("button", { name: "ไปต่อ" }).click();
  await page
    .getByRole("button", { name: /ใส่ปุ๋ย \/ ใช้น้ำหมัก ดูแล/ })
    .click();
  await page.getByRole("button", { name: "ไปต่อ" }).click();
  await page.getByRole("button", { name: "พิมพ์แทน", exact: true }).click();
  await page
    .getByLabel("อยากบันทึกว่าอะไร")
    .fill("เมื่อวาน ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตรที่แปลงหนองน้ำ");
  await page.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await page.getByRole("button", { name: "ไปต่อ" }).click();
  await expect(page.getByLabel("อยากบันทึกว่าอะไร")).toHaveValue(/ยี่สิบลิตร/);
  await page.getByRole("button", { name: "กรอกช่องสั้น ๆ เอง" }).click();
  await expect(
    page.getByRole("heading", { name: "ตรวจแล้วบันทึก", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "ยืนยันบันทึก", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("combobox", { name: "รายการ", exact: true })
    .fill(`น้ำหมักทดสอบ ${info.project.name}`);
  await page
    .getByRole("spinbutton", { name: "ปริมาณ", exact: true })
    .fill("-1");
  await page
    .getByRole("combobox", { name: "หน่วย", exact: true })
    .selectOption("ลิตร");
  await expect(
    page.getByRole("button", { name: "ยืนยันบันทึก", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("spinbutton", { name: "ปริมาณ", exact: true })
    .fill("20");
  await page.getByRole("button", { name: "กลับไปแก้", exact: true }).click();
  await page.getByRole("button", { name: "กรอกช่องสั้น ๆ เอง" }).click();
  await expect(
    page.getByRole("spinbutton", { name: "ปริมาณ", exact: true }),
  ).toHaveValue("20");
  await expect(
    page.getByRole("combobox", { name: "รายการ", exact: true }),
  ).toHaveValue(`น้ำหมักทดสอบ ${info.project.name}`);
  await expect(
    page.getByRole("button", { name: "ยืนยันบันทึก", exact: true }),
  ).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page.screenshot({
    path: `test-results/${info.project.name}-04-review.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "ยืนยันบันทึก", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "บันทึกเรียบร้อย" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "ดูประวัติ" }).click();
  await page.reload();
  await expect(
    page
      .getByRole("button", {
        name: new RegExp(`น้ำหมักทดสอบ ${info.project.name}`),
      })
      .first(),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: new RegExp(`น้ำหมักทดสอบ ${info.project.name}`),
    })
    .first()
    .click();
  await expect(
    page.getByText("รอเจ้าหน้าที่ตรวจ · ไม่พบในบัญชีปัจจัยสาธิต"),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("microphone denied remains usable and developer status is honest", async ({
  page,
}) => {
  await simulateMissingTextKey(page);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("denied", "NotAllowedError");
    };
  });
  await page.goto("/dev");
  await expect(
    page.getByRole("heading", { name: "ห้องทดลองเสียง" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "เริ่มอัดเสียง" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "ยังไม่ได้อนุญาตไมโครโฟน",
  );
  await page.getByRole("button", { name: "พิมพ์แทน", exact: true }).click();
  await expect(page.getByLabel("อยากบันทึกว่าอะไร")).toBeVisible();
  await page.getByRole("button", { name: "ตรวจการเรียกจริง" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "ระบบช่วยจัดข้อมูลยังไม่พร้อม",
  );
});

test("real audio upload reaches Isan model; failed retry keeps audio", async ({
  page,
}, info) => {
  test.skip(
    !existsSync("data/test-audio/cv_test.wav"),
    "Download the official audio fixture first; see README.",
  );
  test.setTimeout(180000);
  await page.goto("/dev");
  await page
    .locator("input[type=file]")
    .setInputFiles("data/test-audio/cv_test.wav");
  await page.getByRole("button", { name: "ทดสอบเฉพาะ ASR" }).click();
  await expect(
    page.getByRole("heading", { name: "ข้อความถอดเสียงต้นฉบับ" }),
  ).toBeVisible({ timeout: 160000 });
  await expect(page.locator(".dev-result")).toContainText(
    "typhoon-ai/typhoon-isan-asr-whisper",
  );
  await expect(page.locator(".dev-result p")).not.toHaveText("");
  await page.screenshot({
    path: `test-results/${info.project.name}-asr-real.png`,
    fullPage: true,
  });
  // An explicit failure fixture tests recovery only. It is never a transcription result.
  await page.route("**/api/transcribe", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        detail: "ระบบเสียงยังไม่พร้อม ลองส่งอีกครั้งได้",
      }),
    }),
  );
  await page.getByRole("button", { name: "ทดสอบเฉพาะ ASR" }).click();
  await expect(page.getByRole("alert")).toContainText("ลองส่งอีกครั้งได้");
  await expect(page.locator("audio")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByRole("link", { name: "เก็บไฟล์เสียง" })).toBeVisible();
});
