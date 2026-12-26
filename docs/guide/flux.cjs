const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1800, height: 1000 }, deviceScaleFactor: Number(process.argv[3]) });
  await p.goto("file://" + process.argv[2]);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: process.argv[4], fullPage: true });
  await b.close();
})();
