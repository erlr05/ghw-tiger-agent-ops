// Fill the MLH challenge submission form (description + screenshot upload).
// Stops before the final "Submit Project" click on purpose.
import path from "node:path";
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const PNG = path.join(ROOT, "out", "dashboard.png");
const DESC = fs.readFileSync(path.join(ROOT, "out", "submission-description.md"), "utf8").trim();

const browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9222", defaultViewport: null });
const pages = await browser.pages();
const page = pages.find((p) => p.url().includes("mlh.com"));
await page.bringToFront();

// 1) description
const ta = await page.$("textarea[name=description]");
await ta.click();
await page.evaluate(() => { document.querySelector("textarea[name=description]").value = ""; });
await ta.type(DESC, { delay: 0 });
console.log("description chars:", (await page.$eval("textarea[name=description]", (el) => el.value)).length);

// 2) screenshot upload
const fileInput = await page.$("input[type=file]");
await fileInput.uploadFile(PNG);
console.log("attached file:", path.basename(PNG));

// wait for the upload request(s) to settle and a preview to render
await new Promise((r) => setTimeout(r, 1500));
try {
  await page.waitForNetworkIdle({ idleTime: 1200, timeout: 45000 });
} catch { /* ignore */ }
await new Promise((r) => setTimeout(r, 2500));

const state = await page.evaluate(() => {
  const ta = document.querySelector("textarea[name=description]");
  const fi = document.querySelector("input[type=file]");
  const imgs = [...document.querySelectorAll("img")]
    .map((i) => ({ src: (i.currentSrc || i.src || "").slice(0, 90), w: i.naturalWidth, h: i.naturalHeight }))
    .filter((i) => i.w > 200 && !i.src.includes("backgrounds/challenges") && !i.src.includes("brand-assets"));
  const errs = [...document.querySelectorAll("[role=alert], .text-red-500, .error, .invalid-feedback")]
    .map((e) => e.innerText.trim()).filter(Boolean);
  return {
    descriptionLen: ta.value.length,
    filesSelected: fi.files.length,
    previews: imgs,
    errors: errs.slice(0, 5),
    submitBtn: [...document.querySelectorAll("button,a")]
      .map((b) => b.innerText || "").find((t) => t.includes("Submit Project")),
  };
});
console.log(JSON.stringify(state, null, 2));

// 3) screenshot of the filled form (scrolled to the form)
await page.evaluate(() => {
  const el = document.querySelector("textarea[name=description]");
  el.scrollIntoView({ block: "center" });
});
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: path.join(ROOT, "out", "evidence", "mlh-3-filled.png") });
console.log("screenshot: out/evidence/mlh-3-filled.png");
await browser.disconnect();
