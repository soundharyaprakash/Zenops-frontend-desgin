import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL || "http://localhost:3199";

async function run() {
  const browser = await chromium.launch({ headless: true });
  const results = [];
  const pageErrors = [];

  try {
    // 1. Logged-out redirect checks
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      page.on("pageerror", (e) => pageErrors.push(`logged-out: ${e.message}`));

      await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
      assert(page.url().includes("/login"), `Expected / -> /login, got ${page.url()}`);
      results.push("1a. Logged-out / redirects to /login");

      await page.goto(`${BASE}/cis`, { waitUntil: "domcontentloaded" });
      assert(
        page.url().includes("/login") && page.url().includes("next=%2Fcis"),
        `Expected /cis -> /login?next=%2Fcis, got ${page.url()}`
      );
      results.push("1b. Logged-out /cis redirects to /login?next=%2Fcis");
      await ctx.close();
    }

    // 2. Authenticated flow, auth redirects, malicious ?next=//evil.com, /settings/roles
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    page.on("pageerror", (e) => pageErrors.push(`auth-ctx: ${e.message}`));

    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await page.fill('input[autocomplete="username"]', "sarah.jenkins@gmail.com");
    await page.fill('input[type="password"]', "Password@123");
    await Promise.all([
      page.waitForURL((u) => u.pathname === "/dashboard", { timeout: 15000 }),
      page.click('button[type="submit"]'),
    ]);
    results.push("2a. Sign-in redirects to /dashboard");

    // Logged-in user visiting / and /login lands on /dashboard
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    assert(new URL(page.url()).pathname === "/dashboard", `Expected logged-in / -> /dashboard, got ${page.url()}`);
    await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
    assert(new URL(page.url()).pathname === "/dashboard", `Expected logged-in /login -> /dashboard, got ${page.url()}`);
    await page.goto(`${BASE}/login?next=//evil.com`, { waitUntil: "domcontentloaded" });
    assert(new URL(page.url()).pathname === "/dashboard" && !page.url().includes("evil.com"), `Expected //evil.com ignored, got ${page.url()}`);
    results.push("2b. Logged-in /, /login, and /login?next=//evil.com redirect safely to /dashboard");

    // /settings/roles redirects to /settings/security/roles
    await page.goto(`${BASE}/settings/roles`, { waitUntil: "networkidle" });
    assert(new URL(page.url()).pathname === "/settings/security/roles", `Expected /settings/security/roles, got ${page.url()}`);
    results.push("2c. /settings/roles redirects to /settings/security/roles");

    // 3. Repeated tenant switching & localStorage isolation check
    const switchTenant = async (label) => {
      await page.click('button[title="Switch Active Tenant"]');
      await page.click(`button:has-text("${label}")`);
      await page.waitForTimeout(450);
    };

    await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
    await switchTenant("Choose My Career");
    const chooseSession = await page.evaluate(() => JSON.parse(localStorage.getItem("zenops_auth_session") || "{}"));
    assert.equal(chooseSession.tenantId, "CMP_1009_CHOOSECY", "Session tenantId must sync to CMP_1009_CHOOSECY");

    await page.goto(`${BASE}/staging`, { waitUntil: "networkidle" });
    const chooseStagingText = await page.textContent("body");
    assert(chooseStagingText.includes("STG-CCY-1001") && !chooseStagingText.includes("STG-AWS-99120"), "ChooseCy staging must only show ChooseCy payloads");

    await switchTenant("SpaceZen LLC");
    const spaceSession = await page.evaluate(() => JSON.parse(localStorage.getItem("zenops_auth_session") || "{}"));
    assert.equal(spaceSession.tenantId, "CMP_1015_SPACEZEN", "Session tenantId must sync to CMP_1015_SPACEZEN");
    const spaceStagingText = await page.textContent("body");
    assert(spaceStagingText.includes("STG-SPZ-2001") && !spaceStagingText.includes("STG-CCY-1001"), "SpaceZen staging must only show SpaceZen payloads");

    await switchTenant("ZenDev Software Technologies");
    await switchTenant("Choose My Career");
    await switchTenant("SpaceZen LLC");
    await switchTenant("ZenDev Software Technologies");
    await page.waitForTimeout(500);

    const storageKeys = await page.evaluate(() => Object.keys(localStorage));
    assert(!storageKeys.includes("zenops_cmdb_rels"), "Global zenops_cmdb_rels key must not exist");
    assert(!storageKeys.includes("zenops_cmdb_aud"), "Global zenops_cmdb_aud key must not exist");
    assert(!storageKeys.some((k) => k.startsWith("zenops:location:")), "Legacy zenops:location:* keys must not exist");
    assert(storageKeys.includes("zenops_cmdb_rels_ZenDev_Software_Technologies"), "Tenant-scoped rels key must exist");
    assert(storageKeys.includes("zenops_cmdb_aud_ZenDev_Software_Technologies"), "Tenant-scoped aud key must exist");
    results.push("3. Repeated tenant switching isolated & localStorage keys verified");

    // 4. Cross-tenant /cis/[id] clean Not Found & Role Switcher after tenant switch
    await page.goto(`${BASE}/cis/CI-000492`, { waitUntil: "networkidle" });
    assert((await page.textContent("body")).includes("PROD-DB-MUMBAI-01"), "ZenDev CI-000492 visible on ZenDev");
    await switchTenant("Choose My Career");
    await page.waitForTimeout(400);
    const notFoundBody = await page.textContent("body");
    assert(notFoundBody.includes("Configuration Item Not Found"), "Switching tenant on /cis/CI-000492 must show Not Found");

    // Verify Role Switcher still works cleanly on Choose My Career
    await page.click('button[aria-label="User menu"]');
    await page.click('button:has-text("Viewer")');
    await page.waitForTimeout(200);
    await page.click('button[aria-label="User menu"]');
    await page.click('button:has-text("CMDB Administrator")');
    await page.waitForTimeout(200);
    results.push("4. Cross-tenant /cis/[id] shows clean Not Found & Role Switcher works after switch");

    // Switch back to ZenDev for Tasks 4, 6, 7 checks
    await switchTenant("ZenDev Software Technologies");

    // 5. Trust Score weight change -> toast with CI count, audit entry, instant Dashboard update
    await page.goto(`${BASE}/settings/trust-score`, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input[type="range"]'));
      const vals = [40, 20, 20, 10, 10];
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      inputs.forEach((inp, i) => {
        setter.call(inp, String(vals[i]));
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        inp.dispatchEvent(new Event("change", { bubbles: true }));
      });
    });
    await page.click('button:has-text("Save Weights")');
    await page.waitForTimeout(400);
    const weightsToast = await page.textContent("body");
    assert(
      weightsToast.includes("recalculated") && /\d+\s+CIs?\s+recalculated/.test(weightsToast),
      "Expected recalculated CI count toast after Save Weights"
    );
    const auditAfterWeights = await page.evaluate(() =>
      localStorage.getItem("zenops_cmdb_aud_ZenDev_Software_Technologies") || ""
    );
    assert(
      /Trust score weights updated,\s*\d+\s*CIs recalculated/.test(auditAfterWeights),
      "Expected tenant-scoped audit entry 'Trust score weights updated, N CIs recalculated'"
    );
    await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
    assert((await page.textContent("body")).includes("40%"), "Dashboard reflects new 40% Freshness weight");
    results.push("5. Trust score weight update recalculates CIs, logs audit, & updates Dashboard immediately");

    // 6. Four-Eyes Production Retire -> Approval in /approvals -> Audit Entry
    await page.goto(`${BASE}/cis/CI-000492`, { waitUntil: "networkidle" });
    await page.click('button:has-text("Retire CI")');
    await page.waitForTimeout(300);
    await page.fill('input[placeholder*="CHG-"]', "CHG-009999");
    await page.click('button:has-text("Confirm CI Retirement")');
    await page.waitForTimeout(400);

    await page.goto(`${BASE}/approvals`, { waitUntil: "networkidle" });
    assert((await page.textContent("body")).includes("CI-000492"), "Pending production retire appears in /approvals");
    const approveBtn = page.locator('button:has-text("Approve & Execute")').first();
    assert(await approveBtn.isDisabled(), "Self-approval must be disabled for same user+role");

    // Switch role in Role Switcher to CMDB Manager
    await page.click('button[aria-label="User menu"]');
    await page.click('button:has-text("CMDB Manager")');
    await page.waitForTimeout(300);
    await expectEnabledAndClick(approveBtn);
    await page.waitForTimeout(500);
    await page.goto(`${BASE}/cis/CI-000492`, { waitUntil: "networkidle" });
    assert((await page.textContent("body")).includes("Retired"), "CI-000492 should now be Retired after Four-Eyes approval");
    results.push("6. Four-eyes production retire queued, self-approval blocked, second role approved");

    // 7. Audit History + DQ Auto-resolved (externally fixed CI -> "Auto-resolved", not "Applied")
    await page.goto(`${BASE}/audit-history`, { waitUntil: "networkidle" });
    assert((await page.textContent("body")).includes("fourEyesDecision"), "Audit history contains fourEyesDecision");

    await page.goto(`${BASE}/data-quality?tab=missing-owner`, { waitUntil: "networkidle" });
    const dqCiHref = await page.locator('a[href^="/cis/"]').first().getAttribute("href");
    const targetCiId = dqCiHref ? dqCiHref.replace("/cis/", "").split("?")[0] : "CI-1010";
    await page.goto(`${BASE}/cis/${targetCiId}/edit`, { waitUntil: "networkidle" });
    const ownerInput = page.locator('input[name="owner"], input[placeholder*="Owner"]').first();
    if (await ownerInput.isVisible().catch(() => false)) {
      await ownerInput.fill("Priya Sharma (Data Ops)");
    }
    const saveBtn = page.locator('button:has-text("Save Changes"), button:has-text("Save CI")').first();
    if (await saveBtn.isVisible().catch(() => false)) {
      await saveBtn.click();
      await page.waitForTimeout(600);
    }

    await page.goto(`${BASE}/data-quality`, { waitUntil: "networkidle" });
    await page.click('button:has-text("Resolved")');
    await page.waitForTimeout(400);
    const resolvedBody = await page.textContent("body");
    assert(resolvedBody.includes("Auto-resolved"), "Expected externally fixed CI task to appear under Resolved as 'Auto-resolved'");
    results.push("7. Audit history verified + externally fixed CI DQ task displays 'Auto-resolved' (not 'Applied')");

    // 8. Quota error safety check -> single non-blocking toast shown, app stays responsive
    await page.goto(`${BASE}/services`, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      window.__origSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function () {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      };
    });
    const viewToggle = page.locator('button[aria-label="Table view"]').first();
    await viewToggle.click();
    await page.waitForTimeout(400);
    const toastBody = await page.textContent("body");
    assert(
      toastBody.includes("Browser storage is full, changes may not be saved"),
      "Expected non-blocking storage full toast on QuotaExceededError"
    );
    await page.evaluate(() => {
      if (window.__origSetItem) Storage.prototype.setItem = window.__origSetItem;
    });
    results.push("8. Quota error caught safely with single non-blocking toast");

    assert.equal(pageErrors.length, 0, `Unexpected runtime page errors: ${pageErrors.join("; ")}`);
    console.log("VERIFICATION PASSED:\n" + results.map((r) => `  ✓ ${r}`).join("\n"));
    await ctx.close();
  } finally {
    await browser.close();
  }
}

async function expectEnabledAndClick(locator) {
  const disabled = await locator.isDisabled();
  assert(!disabled, "Expected Approve & Execute button to become enabled after switching role");
  await locator.click();
}

run().catch((err) => {
  console.error("VERIFICATION FAILED:", err);
  process.exit(1);
});
