// Delete the leaking repo, recreate it, push the clean history, revoke token.
import path from "node:path";
import { execFileSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const REPO = "ghw-tiger-agent-ops";
const NOTE = "ghw-tiger-push-temp3";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const shot = (p, name) => p.screenshot({ path: path.join(ROOT, "out", "evidence", name) });

const browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9225", defaultViewport: null });
const page = (await browser.pages()).find((p) => p.url().includes("github.com")) || (await browser.pages())[0];
await page.bringToFront();

const login = async () => page.evaluate(() => document.querySelector('meta[name="user-login"]')?.content || null).catch(() => null);
let who = await login();
if (!who) {
  log("waiting for sign-in (max 15 min) ...");
  const deadline = Date.now() + 15 * 60 * 1000;
  while (!who && Date.now() < deadline) { await new Promise((r) => setTimeout(r, 3000)); who = await login(); }
}
if (!who) { log("TIMEOUT waiting for login"); await browser.disconnect(); process.exit(2); }
log("logged in as", who);

// ---- 1. delete the repo ---------------------------------------------------
await page.goto(`https://github.com/${who}/${REPO}/settings`, { waitUntil: "networkidle2" });
await new Promise((r) => setTimeout(r, 1500));
const delBtn = await page.evaluate(() => {
  const b = [...document.querySelectorAll("button,summary,a")].find((x) => /Delete this repository/i.test(x.innerText || ""));
  if (!b) return null;
  b.scrollIntoView({ block: "center" });
  const r = b.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
log("delete button:", delBtn);
if (!delBtn) { await shot(page, "gh-p1-settings.png"); log("ERROR: no delete button"); await browser.disconnect(); process.exit(3); }
await new Promise((r) => setTimeout(r, 400));
await page.mouse.click(delBtn.x, delBtn.y);
await new Promise((r) => setTimeout(r, 1200));

const dlg = await page.evaluate(() => {
  const d = document.querySelector("dialog[open], [role=dialog], [aria-modal=true]");
  return {
    open: !!d,
    text: (d?.innerText || "").replace(/\s+/g, " ").slice(0, 200),
    inputs: [...(d?.querySelectorAll("input") || [])].map((i) => ({ id: i.id, name: i.name, type: i.type, ph: i.placeholder })),
    buttons: [...(d?.querySelectorAll("button") || [])].map((b) => ({ t: b.innerText.trim().slice(0, 40), disabled: b.disabled })),
  };
});
log("dialog:", JSON.stringify(dlg));
await shot(page, "gh-p2-delete-dialog.png");

const nameInput = dlg.inputs.find((i) => i.type === "text");
if (nameInput) {
  const sel = nameInput.id ? `#${nameInput.id}` : `input[name="${nameInput.name}"]`;
  await page.click(sel);
  await page.keyboard.type(`${who}/${REPO}`, { delay: 15 });
  await new Promise((r) => setTimeout(r, 500));
}
const confirmed = await page.evaluate(() => {
  const d = document.querySelector("dialog[open], [role=dialog], [aria-modal=true]") || document;
  const b = [...d.querySelectorAll("button")].find((x) => /Delete this repository|I understand|Delete/i.test(x.innerText || "") && !x.disabled);
  if (b) { b.click(); return b.innerText.trim(); }
  return null;
});
log("delete confirm:", confirmed);
await new Promise((r) => setTimeout(r, 4000));
log("url after delete:", page.url());
await shot(page, "gh-p3-after-delete.png");

// ---- 2. recreate ----------------------------------------------------------
await page.goto("https://github.com/new", { waitUntil: "networkidle2" });
await page.waitForSelector("#repository-name-input", { timeout: 30000 });
await page.click("#repository-name-input", { clickCount: 3 });
await page.keyboard.press("Backspace");
await new Promise((r) => setTimeout(r, 300));
await page.type("#repository-name-input", REPO, { delay: 25 });
await page.evaluate(() => {
  const pub = [...document.querySelectorAll("button")].find((b) => (b.innerText || "").trim() === "Public");
  pub?.click();
});
await new Promise((r) => setTimeout(r, 600));
await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find((x) => /^Create repository$/i.test((x.innerText || "").trim()));
  b?.scrollIntoView({ block: "center" });
});
await new Promise((r) => setTimeout(r, 500));
const createBox = await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find((x) => /^Create repository$/i.test((x.innerText || "").trim()));
  const r = b.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
await page.mouse.click(createBox.x, createBox.y);
await new Promise((r) => setTimeout(r, 7000));
log("url after create:", page.url());

// ---- 3. token + push ------------------------------------------------------
await page.goto(`https://github.com/settings/tokens/new?scopes=repo&description=${encodeURIComponent(NOTE)}`,
  { waitUntil: "networkidle2" });
await page.waitForSelector('input[name="oauth_access[description]"]', { timeout: 30000 });
const genBox = await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find((x) => /Generate token/i.test(x.innerText || ""));
  b.scrollIntoView({ block: "center" });
  const r = b.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
await new Promise((r) => setTimeout(r, 300));
await page.mouse.click(genBox.x, genBox.y);
await new Promise((r) => setTimeout(r, 4000));
const token = await page.evaluate(() => {
  const el = document.querySelector("#new-oauth-token");
  return ((el?.value || el?.textContent || "").trim()) || ((document.body.innerText.match(/(ghp_[A-Za-z0-9]{30,})/) || [])[1] || "");
});
if (!token) { log("ERROR: no token"); await browser.disconnect(); process.exit(4); }
log("token:", token.slice(0, 4) + "…" + token.slice(-4));

const git = (...a) => execFileSync("git", ["-c", "credential.helper=", ...a], { cwd: ROOT, encoding: "utf8" });
git("remote", "set-url", "origin", `https://${who}:${token}@github.com/${who}/${REPO}.git`);
log("push:", git("push", "--force", "-u", "origin", "main").trim().split("\n").slice(-1)[0]);
git("remote", "set-url", "origin", `https://github.com/${who}/${REPO}.git`);

// ---- 4. revoke ------------------------------------------------------------
await page.goto("https://github.com/settings/tokens", { waitUntil: "networkidle2" });
await page.waitForFunction((n) => new RegExp(n).test(document.body.innerText), { timeout: 20000 }, NOTE).catch(() => {});
const delTok = await page.evaluate((note) => {
  const rows = [...document.querySelectorAll("div,li,section")].filter((e) => (e.innerText || "").includes(note));
  const row = rows.sort((a, b) => (a.innerText || "").length - (b.innerText || "").length)[0];
  const btn = row && [...row.querySelectorAll("button")].find((b) => /delete/i.test(b.innerText || ""));
  if (!btn) return null;
  const r = btn.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, NOTE);
if (delTok) {
  await page.mouse.click(delTok.x, delTok.y);
  await new Promise((r) => setTimeout(r, 1200));
  await page.evaluate(() => {
    const d = document.querySelector("dialog[open], [role=dialog], [aria-modal=true]") || document;
    [...d.querySelectorAll("button")].find((x) => /I understand/i.test(x.innerText || "") && !x.disabled)?.click();
  });
  await new Promise((r) => setTimeout(r, 3000));
}
const gone = await page.evaluate((n) => !new RegExp(n).test(document.body.innerText), NOTE);
log("token revoked:", gone);
console.log(JSON.stringify({ login: who, recreated: true, pushed: true, tokenRevoked: gone }));
await browser.disconnect();
