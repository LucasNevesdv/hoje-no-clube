// Offline packaging of the original image_gen outputs. No image service at runtime.
/* global Buffer, Image, document, console */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { chromium } from "@playwright/test";

const evidence = "docs/entregas/evidencias/TASK-018.1";
const output = "frontend/public/player-portraits/v1";
const { assets } = JSON.parse(await readFile(`${evidence}/generation.json`, "utf8"));
const browser = await chromium.launch();
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1100, height: 1260 }, deviceScaleFactor: 1 });
  const files = [];
  for (const asset of assets) {
    const source = await readFile(asset.path);
    const data = await page.evaluate(async base64 => {
      const img = new Image(); img.src = `data:image/png;base64,${base64}`;
      await img.decode();
      const canvas = document.createElement("canvas"); canvas.width = 320; canvas.height = 320;
      const ctx = canvas.getContext("2d"); ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, 320, 320);
      return canvas.toDataURL("image/webp", 0.86).split(",")[1];
    }, source.toString("base64"));
    const bytes = Buffer.from(data, "base64");
    await writeFile(`${output}/${asset.id}.webp`, bytes);
    files.push({ id: asset.id, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), sourceSha256: createHash("sha256").update(source).digest("hex"), data });
  }
  await page.setContent(`<style>body{margin:0;padding:20px;background:#111920;color:#f4f0e6;font:16px sans-serif}main{display:grid;grid-template-columns:repeat(5,1fr);gap:16px}article{background:#202c35;padding:8px;border-radius:12px}img{width:164px;height:164px;object-fit:cover;border-radius:8px}footer{display:flex;align-items:center;justify-content:space-between;margin-top:8px}footer img{width:48px;height:48px}h1{font-size:24px}</style><h1>FUTEBAS · 25 retratos fictícios · v1</h1><main>${files.map(f => `<article><img src="data:image/webp;base64,${f.data}"><footer><span>Avatar ${f.id}</span><img src="data:image/webp;base64,${f.data}"></footer></article>`).join("")}</main>`);
  await page.locator("img").evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())));
  await page.screenshot({ path: `${evidence}/portraits-contact-sheet.png`, fullPage: true });
  await writeFile(`${evidence}/assets.json`, JSON.stringify({ dimensions: [320,320], format: "WebP", totalBytes: files.reduce((n,f) => n + f.bytes,0), files: files.map(f => ({id:f.id,bytes:f.bytes,sha256:f.sha256,sourceSha256:f.sourceSha256})) }, null, 2)+"\n");
  console.log(`Packaged ${files.length} portraits: ${files.reduce((n,f) => n + f.bytes,0)} bytes`);
} finally { await browser.close(); }
