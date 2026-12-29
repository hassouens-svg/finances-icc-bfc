const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto("file://" + process.argv[2]);
  await p.waitForSelector("body[data-ready='1']");
  if (process.argv[3] === "pdf") await p.pdf({ path: process.argv[4], width: "1920px", height: "1080px", printBackground: true, preferCSSPageSize: true });
  else { const n = await p.locator(".slide").count(); for (let i = 0; i < n; i++) await p.locator(".slide").nth(i).screenshot({ path: `${process.argv[4]}/s${String(i + 1).padStart(2, "0")}.png` }); console.log("slides", n); }
  await b.close();
})();
