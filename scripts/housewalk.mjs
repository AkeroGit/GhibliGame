// QA: walk the player along a scripted route and screenshot + log positions.
// node scripts/housewalk.mjs <outDir> <query> <x> <z> <yaw> <seg> [seg...]   seg = frames:fwd(1|-1):yawDelta:shot(0|1)
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const [outArg, q, x, z, yaw, ...segs] = process.argv.slice(2);
const outDir = resolve(outArg);
await mkdir(outDir, { recursive: true });
const html = await readFile(resolve(process.env.DIST ?? 'dist', 'index.html'));
const server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); });
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch({
  executablePath: process.env.AGENT_BROWSER_EXECUTABLE_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://localhost:${server.address().port}/?play=1&ui=0&freeze=1&${q}`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
await page.evaluate(([x, z, y]) => window.__place(x, z, y), [Number(x), Number(z), Number(yaw)]);
let i = 0;
const fmt = (p) => p.map((v) => v.toFixed(2)).join(',');
console.log('start', fmt(await page.evaluate(() => window.__pos())));
for (const s of segs) {
  const [n, fwd, dyaw, shot] = s.split(':').map(Number);
  if (dyaw) await page.evaluate((d) => window.__yaw(d), dyaw);
  for (let k = 0; k < n; k += 10) await page.evaluate(([m, f]) => window.__step(m, f), [Math.min(10, n - k), fwd]);
  const p = await page.evaluate(() => window.__pos());
  console.log(`seg${i} ${s} ->`, fmt(p));
  if (process.env.PROJ) console.log('  proj', JSON.stringify(await page.evaluate((p) => window.__proj(p), JSON.parse(process.env.PROJ))));
  if (shot) await page.screenshot({ path: `${outDir}/w${i}.png`, timeout: 120000 });
  i++;
}
if (errors.length) console.log('page errors:', errors.slice(0, 5).join('\n'));
await browser.close();
server.close();
