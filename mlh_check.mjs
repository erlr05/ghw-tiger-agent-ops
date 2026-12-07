import puppeteer from "puppeteer-core";
const browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9222", defaultViewport: null });
const page = (await browser.pages()).find((p) => p.url().includes("mlh.com"));
const state = await page.evaluate(() => {
  const form = document.querySelector("form");
  const invalid = form ? [...form.elements].filter((el) => el.willValidate && !el.checkValidity())
      .map((el) => `${el.tagName.toLowerCase()}${el.name ? "[" + el.name + "]" : ""}: ${el.validationMessage}`) : ["no form"];
  const btn = [...document.querySelectorAll("button")].find((b) => /Submit Project/i.test(b.innerText || ""));
  return {
    url: location.href,
    formValid: form ? form.checkValidity() : null,
    invalid,
    submitDisabled: btn ? btn.disabled : "no button",
    descriptionLen: document.querySelector("textarea[name=description]")?.value.length ?? null,
    projectUrl: document.querySelector("input[name=projectUrl]")?.value ?? null,
    uploadLabel: document.querySelector("input[type=file]")?.closest("div")?.innerText.replace(/\s+/g, " ").slice(0, 120),
  };
});
console.log(JSON.stringify(state, null, 2));
await browser.disconnect();
