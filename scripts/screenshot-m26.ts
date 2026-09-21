/**
 * SPACEBOOK-26 verification capture: opens the booking page, selects
 * chips, and proves no document navigation happened (pagehide/unload
 * counters + URL updated client-side). Screenshots → docs/assets/ and
 * MinIO (evidence/ prefix).
 */
import { chromium } from "playwright";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import {
  createStorageClient,
  storageConfigFromEnv,
  uploadObject,
} from "../lib/storage";

process.loadEnvFile?.();

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { prepare: false });
  const [room] = await sql`
    select r.id from rooms r join branches b on b.id = r.branch_id
    order by r.name limit 1`;
  await sql.end();
  if (!room) throw new Error("no rooms seeded");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => {
    const w = window as unknown as { __nav: { pagehide: number; unload: number } };
    w.__nav = { pagehide: 0, unload: 0 };
    window.addEventListener("pagehide", () => w.__nav.pagehide++);
    window.addEventListener("unload", () => w.__nav.unload++);
  });

  await page.goto(`${BASE}/book/${room.id}`, { waitUntil: "networkidle" });

  // pick two adjacent chips → auto-expands to the 2h minimum
  const chips = page.locator("[data-chip-idx]:not([disabled])");
  await chips.nth(0).click();
  await page.waitForTimeout(300);

  const url = page.url();
  const nav = await page.evaluate(
    () => (window as unknown as { __nav: unknown }).__nav,
  );
  const summary = await page
    .locator(".fixed.inset-x-0 p.truncate")
    .first()
    .textContent();

  await page.screenshot({
    path: "docs/assets/m26-slot-selection.png",
    fullPage: false,
  });

  // refresh affordance: click 새로고침, page stays put
  await page.getByRole("button", { name: /새로고침/ }).click();
  await page.waitForTimeout(800);
  const nav2 = await page.evaluate(
    () => (window as unknown as { __nav: unknown }).__nav,
  );
  await page.screenshot({ path: "docs/assets/m26-availability-refresh.png" });
  await browser.close();

  console.log(JSON.stringify({ url, nav, nav2, summary }, null, 2));

  const n = nav as { pagehide: number; unload: number };
  const n2 = nav2 as { pagehide: number; unload: number };
  if (n.pagehide || n.unload || n2.pagehide || n2.unload) {
    throw new Error("document navigation detected");
  }
  if (!url.includes("start=") || !url.includes("end=")) {
    throw new Error("selection was not reflected in the URL");
  }

  // MinIO upload per working agreement
  const config = storageConfigFromEnv();
  const client = createStorageClient(config);
  for (const f of ["m26-slot-selection.png", "m26-availability-refresh.png"]) {
    const res = await uploadObject(
      client,
      config,
      `evidence/m26/${f}`,
      readFileSync(`docs/assets/${f}`),
      "image/png",
    );
    console.log("minio:", res.key, res.url ?? "");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
