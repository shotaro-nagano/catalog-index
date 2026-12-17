// 札に刷るサイト画像を撮り、縮小版のシート（assets/thumbs.webp）を作り直す。
//   node shots.mjs            … 画像がまだないサイトだけ撮る
//   node shots.mjs gym logi   … 指定したサイトを撮り直す
// Google Chrome が入っている Mac / PC で動く。
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { works, references } from '../js/sites.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'assets/shots');
const all = [...works, ...references];
const asked = process.argv.slice(2);
const unknown = asked.filter(id => !all.some(s => s.id === id));
if (unknown.length) throw new Error('js/sites.js にない id: ' + unknown.join(', '));
const todo = all.filter(s => asked.length ? asked.includes(s.id) : !fs.existsSync(path.join(shots, s.id + '.webp')));
const WAIT = { invite: 14000, wa: 7000 }; // 封筒が開ききる・ロゴの演出が終わるまで待つ

if (todo.length) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp' };
  const server = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ channel: 'chrome' });
  const queue = [...todo], failed = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    const ctx = await browser.newContext({ viewport: { width: 480, height: 768 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, locale: 'ja-JP' });
    const page = await ctx.newPage();
    for (let s; (s = queue.shift());) try {
      const res = await page.goto(new URL(s.url, base).href, { waitUntil: 'load', timeout: 45000 });
      if (!res.ok()) throw new Error('HTTP ' + res.status());
      await page.waitForTimeout(1000); // 入口のページから自動で移動するサイトがあるため
      await page.addStyleTag({ content: '*::-webkit-scrollbar{display:none!important}' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(WAIT[s.id] || (s.work ? 5500 : 2200));
      const png = await page.screenshot();
      await sharp(png).resize(720, 1152, { fit: 'cover', position: 'top' }).webp({ quality: 80 }).toFile(path.join(shots, s.id + '.webp'));
    } catch (e) { failed.push(`${s.id}: ${e.message.split('\n')[0]}`); }
    await ctx.close();
  }));
  await browser.close(); server.close();
  console.log(`撮影 ${todo.length - failed.length} 件`);
  if (failed.length) { console.error('失敗\n' + failed.join('\n')); process.exitCode = 1; }
}

// 縮小版シート：works → references の順に左上から並べる
const COLS = 20, W = 180, H = 288, rows = Math.ceil(all.length / COLS);
const tiles = await Promise.all(all.map(async (s, i) => {
  const f = path.join(shots, s.id + '.webp');
  return fs.existsSync(f) && { input: await sharp(f).resize(W, H).toBuffer(), left: (i % COLS) * W, top: Math.floor(i / COLS) * H };
}));
await sharp({ create: { width: COLS * W, height: rows * H, channels: 3, background: '#d4d6d6' } })
  .composite(tiles.filter(Boolean)).webp({ quality: 74 }).toFile(path.join(root, 'assets/thumbs.webp'));
console.log(`シート ${COLS}列 × ${rows}行`);
