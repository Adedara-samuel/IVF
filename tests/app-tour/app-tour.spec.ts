import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { test, type Page } from "@playwright/test";

/**
 * A slow, clean screen recording of the whole clinic application (no /platform console).
 * No captions, so the footage can be cut into adverts. A dot shows where the "mouse" is.
 * Each chapter's start time is written to demo-video/overcare-app-tour-chapters.txt.
 * Steps never fail the run: if one can't complete, it is skipped and the tour carries on.
 */

const TWO_FA = new Set(["Dr. Ifeoma Nwosu", "Sade Johnson", "Demo Admin"]);
const chapters: string[] = [];
const skipped: string[] = [];
let startedAt = 0;

function stamp(): string {
  const s = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

async function installCursor(page: Page) {
  await page.addInitScript(() => {
    const boot = () => {
      if (document.getElementById("tour-cursor")) return;
      const style = document.createElement("style");
      style.textContent = `#tour-cursor{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
        background:rgba(13,107,107,.3);border:2px solid #0d6b6b;pointer-events:none;transition:transform .08s;left:-50px;top:-50px}
        #tour-cursor.down{transform:scale(.6);background:rgba(13,107,107,.65)}`;
      document.head.appendChild(style);
      const dot = document.createElement("div");
      dot.id = "tour-cursor";
      document.body.appendChild(dot);
      window.addEventListener("mousemove", (e) => {
        dot.style.left = `${e.clientX}px`;
        dot.style.top = `${e.clientY}px`;
      });
      window.addEventListener("mousedown", () => dot.classList.add("down"));
      window.addEventListener("mouseup", () => dot.classList.remove("down"));
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  });
}

async function chapter(name: string) {
  chapters.push(`${stamp()}  ${name}`);
}

/** Run a step; on failure note it and carry on so the recording always completes. */
async function step(page: Page, label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch {
    skipped.push(label);
    await page.keyboard.press("Escape").catch(() => {});
  }
}

const linger = (page: Page, ms = 2_500) => page.waitForTimeout(ms);

async function glide(page: Page, distance: number, steps = 6) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, distance / steps);
    await page.waitForTimeout(350);
  }
}

async function hover(page: Page, x: number, y: number) {
  await page.mouse.move(x, y, { steps: 18 });
}

async function visit(page: Page, url: string, ms = 3_000) {
  await page.goto(url);
  await page.waitForLoadState("networkidle").catch(() => {});
  await linger(page, ms);
}

function field(page: Page, name: string) {
  return page.getByRole("textbox", { name, exact: true });
}

async function type(page: Page, name: string, value: string) {
  await field(page, name).click();
  await field(page, name).pressSequentially(value, { delay: 30 });
}

async function login(page: Page, name: string) {
  await page.goto("/login");
  await linger(page, 1_200);
  await page.getByRole("button", { name: new RegExp(name.replace(".", "\\.")) }).click();
  await linger(page, 500);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  if (TWO_FA.has(name)) {
    await field(page, "Verification code").pressSequentially("123456", { delay: 60 });
    await page.getByRole("button", { name: /Verify and continue/ }).click();
  }
  await page.waitForURL(/\/dashboard/);
  await linger(page, 1_500);
}

async function logout(page: Page) {
  await page.getByRole("button", { name: /User menu/ }).click();
  await linger(page, 600);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL(/\/login/);
}

async function tabs(page: Page, base: string, values: string[], ms = 3_000) {
  for (const v of values) {
    await step(page, `${base}?tab=${v}`, async () => {
      await visit(page, `${base}${base.includes("?") ? "&" : "?"}tab=${v}`, ms);
      await glide(page, 500, 4);
      await linger(page, 800);
    });
  }
}

test("Overcare IVF — full application tour (no platform)", async ({ page }) => {
  page.setDefaultTimeout(10_000);
  await installCursor(page);
  await page.goto("/login");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/login");
  startedAt = Date.now();

  // ---------------------------------------------------------------- sign in
  await chapter("Sign-in page");
  await linger(page, 3_500);
  await hover(page, 960, 500);
  await linger(page, 1_500);

  // ---------------------------------------------------------------- front desk
  await chapter("Front desk: dashboard");
  await login(page, "Peace Ogaga");
  await linger(page, 2_500);
  await glide(page, 900, 8);
  await linger(page, 1_500);
  await glide(page, -900, 4);

  await chapter("Front desk: waiting list");
  await step(page, "waiting list tile", async () => {
    await page.getByRole("link", { name: /Front-desk postings today/ }).click();
    await linger(page, 4_000);
    await glide(page, 500, 4);
    await linger(page, 1_500);
  });

  await chapter("Front desk: patient list");
  await step(page, "patients list", async () => {
    await visit(page, "/patients", 3_000);
    await glide(page, 600, 5);
  });

  await chapter("Front desk: register a new couple");
  await step(page, "registration wizard", async () => {
    await visit(page, "/patients/new", 1_500);
    await type(page, "First name", "Ebiere");
    await type(page, "Last name", "Alagoa");
    await field(page, "Date of birth").pressSequentially("12/04/1991", { delay: 40 });
    await linger(page, 800);
    await page.getByRole("button", { name: /Continue/ }).click();
    await type(page, "First name", "Tamuno");
    await type(page, "Last name", "Alagoa");
    await field(page, "Date of birth").pressSequentially("02/09/1987", { delay: 40 });
    await type(page, "Mobile", "08091234567");
    await page.getByRole("button", { name: /Continue/ }).click();
    await type(page, "Patient mobile", "08031239876");
    await type(page, "Address", "12 Redemption Way, Mowe");
    await type(page, "Next of kin", "Tamuno Alagoa");
    await type(page, "Next of kin mobile", "08091234567");
    await page.getByRole("button", { name: /Continue/ }).click();
    await page.getByRole("combobox", { name: "Treating doctor" }).click();
    await page.getByRole("option", { name: "Dr. Ifeoma Nwosu" }).first().click();
    await page.getByText("Tubal factor", { exact: true }).click();
    await linger(page, 800);
    await page.getByRole("button", { name: /Continue/ }).click();
    await linger(page, 1_500);
    await page.getByRole("button", { name: /Register and open file/ }).click();
    await page.getByRole("heading", { name: "Patient file" }).waitFor();
    await linger(page, 3_500);
  });

  await chapter("Quick search (Ctrl+K)");
  await step(page, "command palette", async () => {
    await page.keyboard.press("Control+K");
    await linger(page, 800);
    await page.keyboard.type("Adaobi", { delay: 90 });
    await linger(page, 2_500);
    await page.keyboard.press("Escape");
  });
  await step(page, "logout front desk", () => logout(page));

  // ---------------------------------------------------------------- doctor
  await chapter("Doctor: patient file");
  await login(page, "Dr. Ifeoma Nwosu");
  await step(page, "patient file", async () => {
    await visit(page, "/patients/PT-0001", 3_500);
  });
  await tabs(page, "/patients/PT-0001", [
    "timeline",
    "notes",
    "cycles",
    "pharmacy",
    "investigations",
    "procedures",
    "vitals",
    "history",
    "consents",
    "documents",
  ]);

  await chapter("Doctor: cycle workspace and follicle charts");
  await step(page, "cycle workspace", async () => {
    await visit(page, "/patients/PT-0001/cycles/CY-0002", 3_500);
    await glide(page, 700, 7);
    await linger(page, 2_000);
    await glide(page, 700, 7);
    await linger(page, 2_000);
    await glide(page, -1400, 5);
  });

  await chapter("Doctor: AI assistant");
  await step(page, "ask ai", async () => {
    await visit(page, "/patients/PT-0001", 1_500);
    await page.getByRole("button", { name: /Ask AI/ }).click();
    await linger(page, 1_000);
    await page.getByRole("dialog").getByRole("button", { name: "Summarise this patient" }).click();
    await linger(page, 5_000);
    const box = page.getByRole("dialog").getByRole("textbox", { name: "Ask the AI assistant" });
    await box.pressSequentially("What dose of Gonal-F should I give her?", { delay: 35 });
    await page.getByRole("dialog").getByRole("button", { name: "Send" }).click();
    await linger(page, 4_000);
    await page.keyboard.press("Escape");
  });
  await step(page, "logout doctor", () => logout(page));

  // ---------------------------------------------------------------- embryology
  await chapter("Embryology lab: daily board, cryo map, culture log, chain of custody");
  await login(page, "Emeka Okoro");
  await tabs(page, "/embryology", ["board", "cryo", "culture", "custody"], 3_500);
  await step(page, "logout embryologist", () => logout(page));

  // ---------------------------------------------------------------- pharmacy
  await chapter("Pharmacy: dispense queue and stock");
  await login(page, "Chidi Eze");
  await step(page, "dispense", async () => {
    await visit(page, "/pharmacy", 3_000);
    const row = page.getByRole("row", { name: /Adaobi Okafor.*Cetrorelix/ });
    await row.getByRole("button", { name: /Dispense/ }).click();
    await linger(page, 1_500);
    await page.getByRole("alertdialog").getByRole("button", { name: "Dispense" }).click();
    await linger(page, 2_500);
  });
  await tabs(page, "/pharmacy", ["stock", "movements", "cancelled"]);
  await step(page, "logout pharmacist", () => logout(page));

  // ---------------------------------------------------------------- billing
  await chapter("Billing: balances, aging, reports, packages, HMO claims");
  await login(page, "Sade Johnson");
  await tabs(page, "/billing", ["accounts", "aging", "report", "packages", "claims"]);

  await chapter("Family & patient accounts");
  await step(page, "accounts list", async () => {
    await visit(page, "/accounts", 3_000);
    await page.getByRole("cell", { name: "Okafor Family" }).click();
    await linger(page, 3_500);
  });
  await step(page, "bank transfer", async () => {
    await page.getByRole("button", { name: /Simulate bank transfer/ }).click();
    await linger(page, 1_200);
    await page.getByRole("spinbutton", { name: /Amount/ }).fill("40000");
    await linger(page, 800);
    await page.getByRole("button", { name: "Send payment" }).click();
    await linger(page, 2_500);
    await page.keyboard.press("Escape");
    await linger(page, 2_000);
  });
  for (const t of [/Members/, /Waiting for payment/, /Messages/, /Statement/]) {
    await step(page, `account tab ${t}`, async () => {
      await page.getByRole("tab", { name: t }).click();
      await linger(page, 2_500);
    });
  }
  await step(page, "logout accountant", () => logout(page));

  // ---------------------------------------------------------------- manager
  await chapter("Manager: approvals and analytics");
  await login(page, "Osaze Idemudia");
  await tabs(page, "/requests", ["approvals", "all"]);
  await step(page, "reports", async () => {
    await visit(page, "/reports", 3_000);
    await glide(page, 600, 5);
  });
  await step(page, "success analytics", async () => {
    await visit(page, "/reports?tab=success", 3_500);
    await glide(page, 700, 6);
    await linger(page, 2_000);
  });
  await step(page, "logout manager", () => logout(page));

  // ---------------------------------------------------------------- admin
  await chapter("Counselling, donors and surrogates");
  await login(page, "Demo Admin");
  await tabs(page, "/counselling", ["today", "all"]);
  await step(page, "donors", () => visit(page, "/donors", 3_500));
  await step(page, "surrogates", () => visit(page, "/surrogates", 3_500));

  await chapter("Admin: users, permissions, configuration, audit log");
  await tabs(page, "/admin", ["users", "roles", "config", "audit"], 3_500);

  await chapter("My profile");
  await step(page, "profile", () => visit(page, "/profile", 3_500));
  await step(page, "logout admin", () => logout(page));

  // ---------------------------------------------------------------- 403
  await chapter("Access control: a nurse is refused Billing (403)");
  await login(page, "Grace Otuyo");
  await step(page, "403", () => visit(page, "/billing", 4_500));
  await step(page, "back to dashboard", () => visit(page, "/dashboard", 3_000));
  await chapter("End");

  // ---------------------------------------------------------------- save
  const video = page.video();
  await page.close();
  mkdirSync("demo-video", { recursive: true });
  if (video) copyFileSync(await video.path(), "demo-video/overcare-app-tour.webm");
  writeFileSync(
    "demo-video/overcare-app-tour-chapters.txt",
    [
      "Overcare IVF — application tour chapters",
      "",
      ...chapters,
      "",
      skipped.length ? `Skipped steps: ${skipped.join(", ")}` : "No steps skipped.",
    ].join("\n"),
  );
});
