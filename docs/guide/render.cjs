const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto("file://" + process.argv[2]);
  await p.evaluate(() => document.fonts.ready);
  if (process.argv[3] === "pdf") await p.pdf({ path: process.argv[4], width: "1920px", height: "1080px", printBackground: true, preferCSSPageSize: true });
  else {
    const n = await p.locator(".slide").count();
    for (let i = 0; i < n; i++) await p.locator(".slide").nth(i).screenshot({ path: `${process.argv[4]}/s${String(i + 1).padStart(2, "0")}.png` });
    // débordements : contenu plus haut que la slide
    const over = await p.evaluate(() => [...document.querySelectorAll(".slide")].map((s, i) => { const b = s.getBoundingClientRect(); let m = 0; s.querySelectorAll("*").forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && !e.closest(".band")) m = Math.max(m, r.bottom - b.top, r.right - b.left - 1920 + 1920 > 1920 ? r.right - b.left : 0); }); return [i + 1, Math.round(m)]; }).filter(([, m]) => m > 1040));
    console.log("overflow", JSON.stringify(over));
  }
  await b.close();
})();
