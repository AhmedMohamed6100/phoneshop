const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.setPath('userData', '/tmp/phoneshop-e2e');
require('../dist/main/index.js');

const OUT = '/downloads/shots';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(win, name) {
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
  console.log('shot', name);
}

async function clickNav(win, label) {
  const ok = await win.webContents.executeJavaScript(`(() => {
    const b = [...document.querySelectorAll('.nav-item')].find(x => x.textContent.includes(${JSON.stringify(label)}));
    if (!b) return false; b.click(); return true;
  })()`);
  if (!ok) console.log('nav not found:', label);
  await wait(900);
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await wait(2500);
  let win = BrowserWindow.getAllWindows()[0];
  if (!win) { console.log('NO WINDOW'); app.quit(); return; }
  win.setSize(1440, 900);
  await wait(800);
  await shot(win, '01-login');

  const logged = await win.webContents.executeJavaScript("window.shop.auth.login('admin','admin123').then(u=>u.full_name).catch(e=>'ERR '+e.message)");
  console.log('login ->', logged);
  win.webContents.reload();
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await wait(1600);
  await shot(win, '02-dashboard');

  await clickNav(win, 'أوامر الصيانة');
  await shot(win, '03-orders');
  await win.webContents.executeJavaScript("document.querySelector('table.tbl tbody tr')?.click()");
  await wait(1100);
  await shot(win, '04-order-detail');
  await win.webContents.executeJavaScript("document.querySelector('.modal-head button')?.click()");
  await wait(500);

  await clickNav(win, 'استلام جهاز');
  await shot(win, '05-intake');
  await clickNav(win, 'العملاء');
  await shot(win, '06-customers');
  await clickNav(win, 'قطع الغيار');
  await shot(win, '07-parts');

  // products + point of sale
  await clickNav(win, 'البيع السريع');
  await shot(win, '20-pos');
  await win.webContents.executeJavaScript("(() => { const items=[...document.querySelectorAll('.pos-item')]; items[0]&&items[0].click(); items[2]&&items[2].click(); items[2]&&items[2].click(); items[4]&&items[4].click(); return items.length; })()");
  await wait(600);
  await shot(win, '21-pos-cart');
  await win.webContents.executeJavaScript("(() => { const b=[...document.querySelectorAll('.btn-pay')][0]; if(b) b.click(); })()");
  await wait(1400);
  await shot(win, '22-pos-receipt');
  await win.webContents.executeJavaScript("(() => { const b=[...document.querySelectorAll('.modal-foot .btn')].find(x=>x.textContent.includes('بيع جديد')); if(b) b.click(); })()");
  await wait(500);
  await clickNav(win, 'المنتجات');
  await shot(win, '23-products');
  await win.webContents.executeJavaScript("(() => { const t=[...document.querySelectorAll('.tab')].find(x=>x.textContent.includes('تقرير المبيعات')); t&&t.click(); })()");
  await wait(900);
  await shot(win, '24-products-report');
  await clickNav(win, 'المشتريات');
  await shot(win, '15-purchases');
  await win.webContents.executeJavaScript("document.querySelector('table.tbl tbody tr')?.click()");
  await wait(900);
  await shot(win, '16-purchase-order');
  await win.webContents.executeJavaScript("document.querySelector('.modal-head button')?.click()");
  await wait(400);
  await win.webContents.executeJavaScript("(() => { const t=[...document.querySelectorAll('.tab')].find(x=>x.textContent.includes('الموردين')); t&&t.click(); })()");
  await wait(800);
  await shot(win, '17-suppliers');
  await win.webContents.executeJavaScript("document.querySelector('table.tbl tbody tr')?.click()");
  await wait(800);
  await shot(win, '18-supplier-ledger');
  await win.webContents.executeJavaScript("document.querySelector('.modal-head button')?.click()");
  await wait(400);
  await win.webContents.executeJavaScript("(() => { const t=[...document.querySelectorAll('.tab')].find(x=>x.textContent.includes('تقرير المشتريات')); t&&t.click(); })()");
  await wait(900);
  await shot(win, '19-purchases-report');
  await clickNav(win, 'بيع المستعمل');
  await shot(win, '08-used');
  await clickNav(win, 'الفواتير');
  await shot(win, '09-invoices');
  await win.webContents.executeJavaScript("document.querySelector('table.tbl tbody tr')?.click()");
  await wait(900);
  await shot(win, '10-invoice-detail');
  await win.webContents.executeJavaScript("document.querySelector('.modal-head button')?.click()");
  await wait(400);
  await clickNav(win, 'الضمان');
  await shot(win, '11-warranties');
  await clickNav(win, 'عمولات الفنيين');
  await shot(win, '12-commissions');
  await clickNav(win, 'التقارير');
  await shot(win, '13-reports');
  await clickNav(win, 'الإعدادات');
  await shot(win, '14-settings');

  // cashier view: sale prices only, no cost anywhere
  await win.webContents.executeJavaScript("window.shop.auth.logout().then(()=>true)");
  await win.webContents.reload();
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await wait(900);
  const cash = await win.webContents.executeJavaScript("window.shop.auth.login('cashier','cashier123').then(u=>u.role).catch(e=>'ERR '+e.message)");
  console.log('cashier login ->', cash);
  win.webContents.reload();
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await wait(1500);
  await clickNav(win, 'قطع الغيار');
  await shot(win, '25-cashier-parts');
  await clickNav(win, 'المنتجات');
  await shot(win, '26-cashier-products');
  await clickNav(win, 'البيع السريع');
  await shot(win, '27-cashier-pos');

  console.log('done');
  app.quit();
}).catch((e) => { console.log('FATAL', e.message); app.quit(); });
