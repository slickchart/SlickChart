// 2027-01-02, Ashley: "so many of the providers trying to sign in who don't have an account ... convert
// these people instantly without having to send a whole separate email". A refused sign-in on the WEB
// now offers the free trial right there, with the email she typed filled in at Stripe checkout.
//  - new device: full "New to SlickChart?" panel, monthly + yearly links carry prefilled_email
//  - device that signed in before: short version, reset first, trial link second
//  - reset button goes to the reset screen with the email carried over
//  - a trial tap is logged (signin-trial-tap) for the watch
//  - an old server with no newPlan still gets the old "Create your account" hint
//  - the store app stays payment-silent: no trial link, no Stripe link
//  - the email is escaped in the panel; a bad checkoutUrl (not https) is never linked
//  - phone width: no sideways scroll
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8899;
const b = await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const res = [];
const J = (r, status, obj) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
const PLAN = { checkoutUrl: 'https://buy.stripe.com/testm', checkoutUrlYear: 'https://buy.stripe.com/testy', priceMonth: 17, priceYear: 170 };

async function page({ native = false, returning = false, plan = PLAN, width = 390 } = {}) {
  const ctx = await b.newContext({ viewport: { width, height: 800 } });
  const p = await ctx.newPage(); p._errs = []; p.on('pageerror', e => p._errs.push(e.message)); p._launch = [];
  if (native) await p.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} }; });
  if (returning) await p.addInitScript(() => { localStorage.setItem('sc_login_email', 'me@old.com'); });
  await p.route('**/api/**', async r => {
    const u = r.request().url();
    if (u.includes('cloud-status')) return J(r, 200, { enabled: true });
    if (u.includes('/api/app-launch')) { p._launch.push(r.request().postData() || ''); return J(r, 200, { ok: true }); }
    if (u.includes('/api/request-reset')) return J(r, 200, plan ? { ok: true, newPlan: plan } : { ok: true });
    if (u.includes('/api/login')) return J(r, 401, plan ? { error: 'Email or password is incorrect.', newPlan: plan } : { error: 'Email or password is incorrect.' });
    return J(r, 200, { ok: true, data: {}, clients: [], events: [] });
  });
  // the links must not really leave for Stripe in the test
  await p.route('https://buy.stripe.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>stripe</p>' }));
  await p.goto('http://localhost:' + PORT + '/slickchart.html');
  await p.waitForTimeout(5000);
  return p;
}
async function refuse(p, email) {
  await p.evaluate(() => { _setLoginMode('login'); }); await p.waitForTimeout(300);
  await p.fill('#login-email', email); await p.fill('#login-pw', 'whatever123');
  await p.evaluate(() => doLogin()); await p.waitForTimeout(900);
}
const txt = async (p, sel) => p.evaluate(s => (document.querySelector(s) || {}).innerText || '', sel);
const hrefs = p => p.$$eval('#login-err a', as => as.map(a => a.href));

// ---- web, new device: the full panel
{
  const p = await page({});
  await refuse(p, 'new.person@gmail.com');
  const t = await txt(p, '#login-err'); const h = await hrefs(p);
  res.push(['generic refusal still says "Email or password is incorrect"', /Email or password is incorrect/.test(t), t]);
  res.push(['panel: New to SlickChart? with her email and the price', /New to SlickChart\?/.test(t) && /new\.person@gmail\.com/.test(t) && /\$17\/month after/.test(t) && /\$170 \(2 months free\)/.test(t), t]);
  const mm = h.find(x => /testm/.test(x)), yy = h.find(x => /testy/.test(x));
  res.push(['monthly link carries prefilled_email', !!mm && new URL(mm).searchParams.get('prefilled_email') === 'new.person@gmail.com', String(h)]);
  res.push(['yearly link carries prefilled_email', !!yy && new URL(yy).searchParams.get('prefilled_email') === 'new.person@gmail.com', String(h)]);
  res.push(['still offers the client sign-in', !!(await p.$('#login-client-hint'))]);
  res.push(['no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)]);
  await p.screenshot({ path: process.env.SHOT || '/tmp/signin-new-trial.png' });
  await p.click('#login-trial-month'); await p.waitForTimeout(800);
  res.push(['the trial tap went to Stripe', /buy\.stripe\.com\/testm/.test(p.url()), p.url()]);
  res.push(['web new: no page errors', !p._errs.length, p._errs.join('|')]);
  await p.context().close();
}
// ---- the trial tap is logged before leaving (home-screen app, where the launch log runs)
{
  const p = await page({});
  // the launch log only runs in the home-screen app (not a plain signed-out browser tab): switch it on
  await p.evaluate(() => { window._alOn = () => true; });
  await refuse(p, 'new.person@gmail.com');
  await p.evaluate(() => { const a = document.getElementById('login-trial-month'); a.addEventListener('click', e => e.preventDefault()); a.click(); });
  await p.waitForTimeout(800);
  const logged = await p.evaluate(() => localStorage.getItem('scnat_log') || '');
  res.push(['signin-trial-tap logged', /signin-trial-tap/.test(logged + p._launch.join(' ')), logged.slice(-300)]);
  await p.context().close();
}
// ---- reset carries the email over
{
  const p = await page({});
  await refuse(p, 'new.person@gmail.com');
  await p.click('#login-new-trial button[data-a="reset"]'); await p.waitForTimeout(400);
  res.push(['reset screen with the email filled in', (await p.inputValue('#login-email').catch(() => '')) === 'new.person@gmail.com' && /Send reset link/.test(await txt(p, '#login-screen'))]);
  await p.context().close();
}
// ---- web, a device that signed in before: short version
{
  const p = await page({ returning: true });
  await refuse(p, 'me@old.com');
  const t = await txt(p, '#login-err'); const h = await hrefs(p);
  res.push(['returning device: short version, reset first, trial link', /Forgot your password\?/.test(t) && /Start your free trial/.test(t) && !(await p.$('#login-trial-month')) && h.some(x => /testm/.test(x)), t]);
  res.push(['returning: no page errors', !p._errs.length, p._errs.join('|')]);
  await p.context().close();
}
// ---- an old server (no newPlan): the old hint, nothing broken
{
  const p = await page({ plan: null });
  await refuse(p, 'x@y.com');
  const t = await txt(p, '#login-err');
  res.push(['no newPlan: old "Just subscribed? Create your account"', /Just subscribed/.test(t) && !!(await p.$('#login-create-hint button')), t]);
  await p.context().close();
}
// ---- a bad link is never drawn, the email is escaped
{
  const p = await page({ plan: { checkoutUrl: 'javascript:alert(1)', priceMonth: 17 } });
  await refuse(p, 'x@y.com');
  res.push(['non-https checkoutUrl: no trial link drawn', !(await p.$('#login-trial-month')) && !(await hrefs(p)).some(h => /^javascript/i.test(h))]);
  await p.context().close();
}
{
  const p = await page({});
  await refuse(p, '<img src=x onerror=window.__x=1>@a.co');
  res.push(['email is escaped in the panel', !(await p.evaluate(() => window.__x)) && !(await p.$('#login-err img'))]);
  await p.context().close();
}
// ---- reset "check your email" screen offers the trial (web), same for every email
{
  const p = await page({});
  await p.evaluate(() => { _signupEmail = 'isr.someone@gmail.com'; _setLoginMode('reset'); }); await p.waitForTimeout(300);
  await p.evaluate(() => doRequestReset()); await p.waitForTimeout(800);
  const t = await txt(p, '#login-screen'); const h = await p.$$eval('#reset-new-trial a', as => as.map(a => a.href));
  res.push(['reset sent: still says "If an account exists" and offers the trial', /If an account exists/.test(t) && /No account yet\?/.test(t) && h.length === 1 && new URL(h[0]).searchParams.get('prefilled_email') === 'isr.someone@gmail.com', t + ' ' + h]);
  res.push(['reset sent: back to log in still there', /Back to log in/.test(t)]);
  await p.screenshot({ path: '/tmp/reset-new-trial.png' });
  res.push(['reset: no page errors', !p._errs.length, p._errs.join('|')]);
  await p.context().close();
}
{
  const p = await page({ plan: null });
  await p.evaluate(() => { _setLoginMode('reset'); }); await p.waitForTimeout(300);
  await p.fill('#login-email', 'a@b.com'); await p.evaluate(() => doRequestReset()); await p.waitForTimeout(800);
  res.push(['reset with an old server: no offer, screen fine', !(await p.$('#reset-new-trial')) && /Check your email/.test(await txt(p, '#login-screen')) && !p._errs.length]);
  await p.context().close();
}
{
  const p = await page({ native: true });
  await p.evaluate(() => { _setLoginMode('reset'); }); await p.waitForTimeout(300);
  await p.fill('#login-email', 'a@b.com'); await p.evaluate(() => doRequestReset()); await p.waitForTimeout(800);
  res.push(['reset in the store app: no offer', !(await p.$('#reset-new-trial')) && /Check your email/.test(await txt(p, '#login-screen'))]);
  await p.context().close();
}
// ---- store app stays payment-silent
{
  const p = await page({ native: true });
  await refuse(p, 'new.person@gmail.com');
  const t = await txt(p, '#login-err'); const h = await hrefs(p);
  res.push(['native: no trial, no Stripe link', !/free trial|Start free/i.test(t) && !h.some(x => /stripe/.test(x)) && /Your account is not made yet/.test(t), t]);
  res.push(['native: no page errors', !p._errs.length, p._errs.join('|')]);
  await p.context().close();
}
await b.close();
let all = true; for (const [n, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' :: ' + (d || ''))); all = all && !!v; }
console.log(all ? 'ALL PASS' : 'FAILURES'); process.exit(all ? 0 : 1);
