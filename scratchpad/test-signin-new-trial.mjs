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
const PLAN = { checkoutUrl: 'https://buy.stripe.com/testm', checkoutUrlYear: 'https://buy.stripe.com/testy', priceMonth: 17, priceYear: 170, trialDays: 14, us: true, playLinks: false };

async function page({ native = false, platform = 'ios', returning = false, plan = PLAN, width = 390, checkout = null } = {}) {
  const ctx = await b.newContext({ viewport: { width, height: 800 } });
  const p = await ctx.newPage(); p._errs = []; p.on('pageerror', e => p._errs.push(e.message)); p._launch = [];
  if (native) await p.addInitScript(pl => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => pl, Plugins: {} }; }, platform);
  if (returning) await p.addInitScript(() => { localStorage.setItem('sc_login_email', 'me@old.com'); });
  await p.route('**/api/**', async r => {
    const u = r.request().url();
    if (u.includes('cloud-status')) return J(r, 200, plan ? { enabled: true, newPlan: plan } : { enabled: true });
    if (u.includes('/api/app-launch')) { p._launch.push(r.request().postData() || ''); return J(r, 200, { ok: true }); }
    if (u.includes('/api/trial-checkout')) { p._tc = p._tc || []; p._tc.push(JSON.parse(r.request().postData() || '{}')); if (checkout === 'slow') await new Promise(x => setTimeout(x, 6000)); return J(r, 200, checkout && checkout !== 'slow' ? checkout : { fallback: true }); }
    if (u.includes('/api/request-reset')) return J(r, 200, plan ? { ok: true, newPlan: plan } : { ok: true });
    if (u.includes('/api/login')) return J(r, 401, plan ? { error: 'Email or password is incorrect.', newPlan: plan } : { error: 'Email or password is incorrect.' });
    return J(r, 200, { ok: true, data: {}, clients: [], events: [] });
  });
  // the links must not really leave for Stripe in the test
  await p.route('https://buy.stripe.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>stripe</p>' }));
  await p.route('https://checkout.stripe.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>checkout</p>' }));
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
  res.push(['panel: New to SlickChart? with her email and the price', /New to SlickChart\?/.test(t) && /new\.person@gmail\.com/.test(t) && /Start your 14-day free trial/.test(t) && /No charge for 14 days/.test(t) && /Then \$17\/month/.test(t) && /\$170 \(2 months free\), 14 days free too/.test(t), t]);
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
  res.push(['returning device: short version, reset first, trial link', /Forgot your password\?/.test(t) && /Start your 14-day free trial/.test(t) && !(await p.$('#login-trial-month')) && h.some(x => /testm/.test(x)), t]);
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
// ---- 2027-01-02 round 2: the trial tap starts SlickChart's own checkout (keeps the lead), with the link as fallback
{
  const p = await page({ checkout: { url: 'https://checkout.stripe.com/c/pay/cs_test_1' } });
  await refuse(p, 'lead.person@gmail.com');
  await p.click('#login-trial-month'); await p.waitForTimeout(1200);
  const b0 = (p._tc || [])[0] || {};
  res.push(['trial tap asks for a checkout with her email, monthly, from sign-in', b0.email === 'lead.person@gmail.com' && b0.plan === 'm' && b0.where === 'signin', JSON.stringify(p._tc)]);
  res.push(['and goes to that Stripe checkout', /checkout\.stripe\.com\/c\/pay\/cs_test_1/.test(p.url()), p.url()]);
  await p.context().close();
}
{
  const p = await page({ checkout: { url: 'https://checkout.stripe.com/c/pay/cs_y' } });
  await refuse(p, 'lead.person@gmail.com');
  await p.click('#login-trial-year'); await p.waitForTimeout(1200);
  res.push(['yearly button asks for yearly', ((p._tc || [])[0] || {}).plan === 'y', JSON.stringify(p._tc)]);
  await p.context().close();
}
{
  const p = await page({ checkout: { url: 'https://evil.example/phish' } });
  await refuse(p, 'lead.person@gmail.com');
  await p.click('#login-trial-month'); await p.waitForTimeout(1200);
  res.push(['an answer that is not a Stripe checkout is never followed (falls back to the link)', /buy\.stripe\.com\/testm/.test(p.url()), p.url()]);
  await p.context().close();
}
{
  const p = await page({ checkout: 'slow' });
  await refuse(p, 'lead.person@gmail.com');
  await p.click('#login-trial-month'); await p.waitForTimeout(5000);
  res.push(['a slow answer: the payment link opens after 4 seconds anyway', /buy\.stripe\.com\/testm/.test(p.url()), p.url()]);
  await p.context().close();
}
{
  const p = await page({ checkout: { url: 'https://checkout.stripe.com/c/pay/cs_w' } });
  await p.evaluate(() => { _setLoginMode('welcome'); }); await p.waitForTimeout(300);
  res.push(['welcome: the trial is a full button with "No charge for 14 days"', await p.$eval('#welcome-trial a', a => a.getBoundingClientRect().width > 250).catch(() => false) && /No charge for 14 days/.test(await txt(p, '#welcome-trial'))]);
  await p.screenshot({ path: '/tmp/welcome-trial.png' });
  await p.click('#welcome-trial a'); await p.waitForTimeout(1200);
  res.push(['welcome tap: checkout asked for with where=welcome', ((p._tc || [])[0] || {}).where === 'welcome' && /checkout\.stripe\.com/.test(p.url()), JSON.stringify(p._tc) + ' ' + p.url()]);
  await p.context().close();
}
{ // the sign-in screen's trial link carries what she typed in the box, both to our checkout and in the fallback link
  const p = await page({ native: true, platform: 'ios', checkout: 'slow' });
  await p.evaluate(() => { _setLoginMode('login'); }); await p.waitForTimeout(300);
  await p.fill('#login-email', 'typed.here@gmail.com');
  await p.click('#login-trial-line a'); await p.waitForTimeout(300);
  const href = await p.$eval('#login-trial-line a', a => a.href).catch(() => '');
  res.push(['iPhone: tapping it fills in the email typed in the box', ((p._tc || [])[0] || {}).email === 'typed.here@gmail.com' && new URL(href).searchParams.get('prefilled_email') === 'typed.here@gmail.com' && ((p._tc || [])[0] || {}).where === 'login', JSON.stringify(p._tc) + ' ' + href]);
  await p.context().close();
}
// ---- store apps: the link only where the store allows it
const W = async p => ({ w: await txt(p, '#login-screen'), h: await p.$$eval('#login-screen a', as => as.map(a => a.href)) });
{ // iPhone, US: welcome, sign-in screen, refused sign-in, reset all have a tappable 14-day trial
  const p = await page({ native: true, platform: 'ios' });
  await p.evaluate(() => { _setLoginMode('welcome'); }); await p.waitForTimeout(300);
  let x = await W(p);
  res.push(['iPhone US welcome: "New provider? Start your 14-day free trial" is a link', /New provider\?\s+Start your 14-day free trial/.test(x.w) && x.h.some(h => /testm/.test(h)), x.w]);
  await p.evaluate(() => { _setLoginMode('login'); }); await p.waitForTimeout(300);
  x = await W(p);
  res.push(['iPhone US sign-in screen: trial link at the bottom', !!(await p.$('#login-trial-line a')) && /Start your 14-day free trial/.test(x.w), x.w]);
  await refuse(p, 'new.person@gmail.com');
  const t = await txt(p, '#login-err');
  res.push(['iPhone US refused sign-in: panel, opens in browser, come back and sign in', /New to SlickChart\?/.test(t) && /Start your 14-day free trial/.test(t) && /opens in your browser/.test(t) && !!(await p.$('#login-trial-month')), t]);
  await p.evaluate(() => { _setLoginMode('reset'); }); await p.waitForTimeout(300);
  await p.fill('#login-email', 'new.person@gmail.com'); await p.evaluate(() => doRequestReset()); await p.waitForTimeout(800);
  res.push(['iPhone US reset sent: trial offer', !!(await p.$('#reset-new-trial a'))]);
  res.push(['iPhone US: no page errors', !p._errs.length, p._errs.join('|')]);
  await p.screenshot({ path: '/tmp/ios-reset-trial.png' });
  await p.context().close();
}
for (const [label, opts] of [['iPhone outside the US', { native: true, platform: 'ios', plan: Object.assign({}, PLAN, { us: false }) }],
                             ['Android, links program not on', { native: true, platform: 'android' }],
                             ['iPhone, old server (no newPlan)', { native: true, platform: 'ios', plan: null }]]) {
  const p = await page(opts);
  await p.evaluate(() => { _setLoginMode('welcome'); }); await p.waitForTimeout(300);
  let x = await W(p);
  const welcomeOk = !x.h.some(h => /stripe/.test(h)) && /create an account at/i.test(x.w);
  await refuse(p, 'new.person@gmail.com');
  const t = await txt(p, '#login-err'); const h = await hrefs(p);
  await p.evaluate(() => { _setLoginMode('reset'); }); await p.waitForTimeout(300);
  await p.fill('#login-email', 'a@b.com'); await p.evaluate(() => doRequestReset()); await p.waitForTimeout(800);
  res.push([label + ': no Stripe link anywhere, old words', welcomeOk && !/free trial/i.test(t) && !h.some(x => /stripe/.test(x)) && /Your account is not made yet/.test(t) && !(await p.$('#reset-new-trial')), x.w + ' || ' + t]);
  res.push([label + ': no page errors', !p._errs.length, p._errs.join('|')]);
  await p.context().close();
}
{ // Android with the program on (PLAY_EXTERNAL_LINKS=on) and in the US
  const p = await page({ native: true, platform: 'android', plan: Object.assign({}, PLAN, { playLinks: true }) });
  await p.evaluate(() => { _setLoginMode('welcome'); }); await p.waitForTimeout(300);
  const x = await W(p);
  res.push(['Android with the program on: trial link shows', x.h.some(h => /testm/.test(h)), x.w]);
  await p.context().close();
}
{ // web welcome: straight to the trial
  const p = await page({});
  await p.evaluate(() => { _setLoginMode('welcome'); }); await p.waitForTimeout(300);
  const x = await W(p);
  res.push(['web welcome: New provider? Start your 14-day free trial', /New provider\?\s+Start your 14-day free trial/.test(x.w) && x.h.some(h => /testm/.test(h)), x.w]);
  await p.context().close();
}
await b.close();
let all = true; for (const [n, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' :: ' + (d || ''))); all = all && !!v; }
console.log(all ? 'ALL PASS' : 'FAILURES'); process.exit(all ? 0 : 1);
