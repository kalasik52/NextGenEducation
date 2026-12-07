import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const outDir = '/workspace/screenshots';
fs.mkdirSync(outDir, { recursive: true });

const shots = [
  ['home-desktop', 'http://127.0.0.1:8080/', 1440, 1100],
  ['home-mobile', 'http://127.0.0.1:8080/', 390, 900],
  ['prices', 'http://127.0.0.1:8080/prices.html', 1280, 1000],
  ['offer', 'http://127.0.0.1:8080/offer.html', 1100, 900],
  ['portal-login', 'http://127.0.0.1:8080/portal', 1280, 900],
  ['dash-student', 'http://127.0.0.1:8080/portal?preview=student', 1280, 1100],
  ['dash-parent', 'http://127.0.0.1:8080/portal?preview=parent', 1280, 1100],
  ['dash-teacher', 'http://127.0.0.1:8080/portal?preview=teacher', 1280, 1100],
  ['dash-admin', 'http://127.0.0.1:8080/portal?preview=admin', 1280, 1100],
  ['dash-student-mobile', 'http://127.0.0.1:8080/portal?preview=student', 390, 900],
];

const chrome = spawn('google-chrome', [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--remote-debugging-port=9222', '--user-data-dir=/tmp/ng-chrome',
], { stdio: 'ignore' });

function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function cdp() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch('http://127.0.0.1:9222/json/version');
      if (response.ok) return;
    } catch { /* chrome is still starting */ }
    await wait(150);
  }
  throw new Error('Chrome не открылся');
}

async function shoot(name, url, width, height) {
  const tab = await (await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  const pending = new Map();
  const problems = [];
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const messageId = ++id;
    pending.set(messageId, { resolve, reject });
    ws.send(JSON.stringify({ id: messageId, method, params }));
  });
  ws.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(new Error(data.error.message));
      else resolve(data.result);
      return;
    }
    const entry = data.params || {};
    if (data.method === 'Runtime.exceptionThrown') problems.push(entry.exceptionDetails?.exception?.description || entry.exceptionDetails?.text || 'exception');
    if (data.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(entry.type)) {
      const text = (entry.args || []).map((arg) => arg.value || arg.description || '').join(' ');
      if (!/Download the React DevTools|favicon/.test(text)) problems.push(`${entry.type}: ${text}`);
    }
  });
  await new Promise((resolve) => ws.addEventListener('open', resolve));
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await send('Page.navigate', { url });
  await wait(url.includes('preview') ? 1700 : 2200);
  const layout = await send('Runtime.evaluate', { expression: 'JSON.stringify({title:document.title,text:(document.body.innerText||"").slice(0,180),overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+2,tree:!!document.querySelector(".ng-tree"),counters:/\\bI\\s*\\/\\s*V\\b|\\b0\\d\\s*\\//.test(document.body.innerText)})', returnByValue: true });
  const image = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, `${name}.png`), Buffer.from(image.data, 'base64'));
  ws.close();
  await fetch(`http://127.0.0.1:9222/json/close/${tab.id}`);
  return { name, problems, layout: JSON.parse(layout.result.value) };
}

try {
  await cdp();
  const report = [];
  for (const shot of shots) report.push(await shoot(...shot));
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  chrome.kill('SIGKILL');
}
