const { chromium } = require('/home/user/apps/salon-platform/node_modules/playwright');
const fs = require('fs');

(async () => {
  const out = '/home/user/Doubao/chats/38457528003573506/kefu-preview-shots';
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    executablePath: '/opt/browser/chrome',
    args: ['--no-sandbox', '--no-proxy-server'],
  });
  const errors = [];

  async function capture(page, file) {
    const cdp = await page.context().newCDPSession(page);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(out + '/' + file, Buffer.from(shot.data, 'base64'));
  }

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto('http://127.0.0.1:3020/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1200);
  await capture(page, 'desktop-login.png');
  console.log('login text:', (await page.locator('body').innerText()).slice(0, 160).replace(/\n/g, ' | '));

  await page.fill('input[aria-label="用户名"]', 'admin');
  await page.fill('input[aria-label="密码"]', 'Kefu@2026');
  await page.click('button:has-text("登录进入系统")');
  await page.waitForTimeout(5500);
  await capture(page, 'desktop-dashboard.png');
  console.log('dashboard text:', (await page.locator('body').innerText()).slice(0, 260).replace(/\n/g, ' | '));

  const views = [
    ['商品中心', 'desktop-products.png'],
    ['线索决策人', 'desktop-leads.png'],
    ['统一收件箱', 'desktop-chat.png'],
    ['订单售后', 'desktop-orders.png'],
    ['财务对账', 'desktop-finance.png'],
    ['功能总清单', 'desktop-status.png'],
    ['AI创作中心', 'desktop-creative.png'],
    ['全平台渠道', 'desktop-channels.png'],
  ];
  for (const [label, file] of views) {
    const btn = page.locator(`button:has-text("${label}")`).first();
    if (await btn.count()) {
      await btn.click();
      await page.waitForTimeout(900);
      await capture(page, file);
    } else {
      console.log('missing menu:', label);
    }
  }

  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true });
  const mp = await mob.newPage();
  mp.on('pageerror', e => errors.push('mobile pageerror: ' + e.message));
  await mp.goto('http://127.0.0.1:3020/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await mp.waitForTimeout(1200);
  await capture(mp, 'mobile-login.png');
  await mp.fill('input[aria-label="用户名"]', 'admin');
  await mp.fill('input[aria-label="密码"]', 'Kefu@2026');
  await mp.click('button:has-text("登录进入系统")');
  await mp.waitForTimeout(5500);
  await capture(mp, 'mobile-dashboard.png');
  console.log('mobile text:', (await mp.locator('body').innerText()).slice(0, 160).replace(/\n/g, ' | '));

  console.log('ERRORS:', JSON.stringify(errors.slice(0, 20)));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
