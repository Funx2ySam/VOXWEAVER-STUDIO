import { chromium } from "playwright";

const baseUrl = process.env.BASE_URL ?? "http://localhost:3001";
const screenshotPath = process.env.SCREENSHOT_PATH;

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.goto(baseUrl, { waitUntil: "networkidle" });
const bodyText = await page.textContent("body");
const hasWorkspace = bodyText?.includes("Text Input Workspace");
const hasAiMode = bodyText?.includes("AI optimization mode");
const hasFishPanel = bodyText?.includes("Fish TTS Parameters");

if (screenshotPath) {
  await page.screenshot({ path: screenshotPath, fullPage: true });
}

await browser.close();

if (errors.length) {
  console.error("PAGE_ERRORS", errors);
  process.exit(1);
}
if (!hasWorkspace || !hasAiMode || !hasFishPanel) {
  console.error("MISSING_DOM", { hasWorkspace, hasAiMode, hasFishPanel });
  process.exit(1);
}
console.log("PLAYWRIGHT_OK", { hasWorkspace, hasAiMode, hasFishPanel });