/**
 * Playwright E2E browser smoke test verifying real rendered UI timestamps:
 * 1. Real DOM rendering of 2026-12-21T05:45:00Z in /platform/audit (<time dateTime="2026-12-21T05:45:00Z">)
 *    across Asia/Kolkata (21 Dec 2026, 11:15) and America/Los_Angeles (20 Dec 2026, 21:45).
 * 2. Date-only field ("2026-12-25") in /platform/billing -> Invoices tab stays "25 Dec 2026" in America/Los_Angeles.
 * 3. Customer CMDB (/dashboard) header TimezoneClockPopover: switch timezone via UI popover, reload,
 *    and assert no UTC time flash during hydration and persisted timezone after mount.
 *
 * Run against a running server (e.g. BASE_URL=http://localhost:3096 pnpm run test:e2e).
 */
import { createRequire } from "node:module";

const require = createRequire(`${process.cwd()}/package.json`);
const { chromium } = require("playwright");

const BASE = process.env.BASE_URL || "http://localhost:3096";
const SAMPLE_ISO = "2026-12-21T05:45:00Z";
const SAMPLE_DATE_ONLY = "2026-12-25";

async function loginPlatformAdmin(page) {
  await page.goto(`${BASE}/platform/login`, { waitUntil: "load" });
  const demoBtn = page.getByRole("button", { name: /continue as demo admin/i });
  await demoBtn.click();
  await page.waitForURL((u) => !u.pathname.includes("/platform/login"), { timeout: 20000 });
}

async function loginCustomerCmdb(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "load" });
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
}

async function set24hViaPopover(page) {
  const trigger = page.getByTestId("breadcrumb-timezone-trigger");
  await trigger.waitFor({ state: "visible", timeout: 15000 });
  await trigger.click();
  const btn24h = page.getByRole("button", { name: "24h", exact: true });
  await btn24h.waitFor({ state: "visible", timeout: 5000 });
  await btn24h.click();
  await page.keyboard.press("Escape");
}

async function checkAuditTimestampInBrowser(browser, timezoneId, expectedSubstrings) {
  const context = await browser.newContext({ timezoneId });
  const page = await context.newPage();

  await loginPlatformAdmin(page);

  // Seed a deterministic audit event with 2026-12-21T05:45:00Z into zenops_platform_audit_v1
  await page.evaluate((iso) => {
    const key = "zenops_platform_audit_v1";
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const filtered = list.filter((e) => e.id !== "AUD-TZ-SMOKE-1");
    filtered.unshift({
      id: "AUD-TZ-SMOKE-1",
      timestamp: iso,
      actor: "TZ Smoke Tester",
      action: "Timezone smoke verification event",
      module: "system",
      severity: "info",
      target: "timezone-smoke",
    });
    localStorage.setItem(key, JSON.stringify(filtered));
  }, SAMPLE_ISO);

  await page.goto(`${BASE}/platform/audit`, { waitUntil: "load" });
  await set24hViaPopover(page);

  const timeEl = page.locator(`time[datetime="${SAMPLE_ISO}"]`).first();
  await timeEl.waitFor({ state: "visible", timeout: 15000 });
  const renderedText = (await timeEl.innerText()).trim();

  for (const sub of expectedSubstrings) {
    if (!renderedText.includes(sub)) {
      throw new Error(
        `[${timezoneId}] Expected DOM <time datetime="${SAMPLE_ISO}"> text "${renderedText}" to include "${sub}"`
      );
    }
  }
  console.log(`[PASS] DOM /platform/audit (${timezoneId}) -> "${renderedText}"`);
  await context.close();
}

async function checkDateOnlyInLosAngeles(browser) {
  const context = await browser.newContext({ timezoneId: "America/Los_Angeles" });
  const page = await context.newPage();

  await loginPlatformAdmin(page);

  // Seed an invoice with dueDate: "2026-12-25" in zenops_platform_invoices_v1
  await page.evaluate((dueDate) => {
    const key = "zenops_platform_invoices_v1";
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const filtered = list.filter((inv) => inv.id !== "INV-2026-12-9999");
    filtered.unshift({
      id: "INV-2026-12-9999",
      tenantId: "CMP_1001_ZENDEV",
      tenantName: "ZenDev Software Technologies",
      period: "2026-12",
      issueDate: "2026-12-01",
      dueDate,
      status: "open",
      currency: "USD",
      lineItems: [{ description: "Smoke Test Item", quantity: 1, unitPrice: 100 }],
      subtotal: 100,
      taxRate: 0,
      taxAmount: 0,
      total: 100,
      notes: "Timezone date-only smoke test",
    });
    localStorage.setItem(key, JSON.stringify(filtered));
  }, SAMPLE_DATE_ONLY);

  await page.goto(`${BASE}/platform/billing`, { waitUntil: "load" });
  const invoicesTab = page.getByRole("tab", { name: /invoices/i });
  await invoicesTab.waitFor({ state: "visible", timeout: 15000 });
  await invoicesTab.click();

  const row = page.locator("tr", { hasText: "INV-2026-12-9999" }).first();
  await row.waitFor({ state: "visible", timeout: 15000 });
  const rowText = (await row.innerText()).trim();
  if (!rowText.includes("25 Dec 2026")) {
    throw new Error(
      `[America/Los_Angeles] Expected date-only "2026-12-25" in invoice row to render "25 Dec 2026", got "${rowText}"`
    );
  }
  console.log(`[PASS] DOM /platform/billing date-only ("${SAMPLE_DATE_ONLY}" in America/Los_Angeles) -> "25 Dec 2026"`);
  await context.close();
}

async function checkHeaderSwitchAndNoUtcFlash(browser) {
  const context = await browser.newContext({ timezoneId: "America/Los_Angeles" });
  const page = await context.newPage();

  await loginCustomerCmdb(page);
  await page.goto(`${BASE}/dashboard`, { waitUntil: "load" });

  // Switch timezone via the header popover UI to Asia/Kolkata (+05:30)
  const trigger = page.getByTestId("breadcrumb-timezone-trigger");
  await trigger.waitFor({ state: "visible", timeout: 15000 });
  await trigger.click();

  const searchInput = page.getByRole("textbox", { name: "Search timezones" });
  await searchInput.waitFor({ state: "visible", timeout: 5000 });
  await searchInput.fill("Asia/Kolkata");

  const kolkataBtn = page.locator('[role="option"]', { hasText: "Asia/Kolkata" }).first();
  await kolkataBtn.waitFor({ state: "visible", timeout: 5000 });
  await kolkataBtn.click();

  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="breadcrumb-timezone-trigger"]');
    return el && el.textContent && el.textContent.includes("UTC+05:30");
  }, null, { timeout: 10000 });

  // Record every text mutation on the trigger across a full reload to ensure no UTC clock time flashes
  await page.addInitScript(() => {
    window.__tzTriggerSnapshots = [];
    const observer = new MutationObserver(() => {
      const el = document.querySelector('[data-testid="breadcrumb-timezone-trigger"]');
      if (el) window.__tzTriggerSnapshots.push(el.textContent || "");
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  });

  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="breadcrumb-timezone-trigger"]');
    return el && el.textContent && el.textContent.includes("UTC+05:30");
  }, null, { timeout: 15000 });

  const finalTriggerText = (await trigger.innerText()).trim();
  const snapshots = await page.evaluate(() => window.__tzTriggerSnapshots || []);
  const flashedUtcTime = snapshots.some((t) => /\d{2}:\d{2}.*\(UTC\)/.test(t));
  if (flashedUtcTime) {
    throw new Error(`Header clock flashed a UTC timestamp before hydration: ${JSON.stringify(snapshots)}`);
  }

  console.log(`[PASS] Customer CMDB header switch + reload (no UTC flash) -> "${finalTriggerText}"`);
  await context.close();
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    await checkAuditTimestampInBrowser(browser, "Asia/Kolkata", ["21 Dec 2026", "11:15"]);
    await checkAuditTimestampInBrowser(browser, "America/Los_Angeles", ["20 Dec 2026", "21:45"]);
    await checkDateOnlyInLosAngeles(browser);
    await checkHeaderSwitchAndNoUtcFlash(browser);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
