// lib/instagram.js against Meta's Unified Login docs (2026-12-16), with fetch stubbed.
process.env.META_APP_SECRET = 'test-secret';
const calls = [];
globalThis.fetch = async (url) => {
  calls.push(String(url));
  const u = new URL(url);
  if (u.pathname.endsWith('/oauth/access_token')) return new Response(JSON.stringify({ access_token: 'SUAT', token_type: 'bearer' }));
  if (u.pathname.endsWith('/me/assigned_instagram_accounts')) return new Response(JSON.stringify({ data: [{ id: '1784', username: 'glowstudio' }] }));
  return new Response('{}', { status: 404 });
};
const ig = await import('../../slickchart-vercel/lib/instagram.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const a = new URL(ig.authorizeUrl('STATE'));
ok(a.origin + a.pathname === 'https://www.facebook.com/dialog/oauth', 'login goes to the Facebook Login for Business dialog');
ok(a.searchParams.get('client_id') === '2273160046945436', 'Meta app id');
ok(a.searchParams.get('config_id') === '2451934228948281', 'configuration id');
ok(a.searchParams.get('redirect_uri') === 'https://slickchart.app/api/instagram-callback', 'registered redirect');
ok(a.searchParams.get('response_type') === 'code' && a.searchParams.get('state') === 'STATE', 'code + state');
ok(ig.igEnabled(), 'enabled once the secret is set');
const t = await ig.exchangeCode('abc#_');
ok(t.token === 'SUAT' && t.igUserId === '1784' && t.username === 'glowstudio' && t.expiresIn === 0, 'exchange gives token, IG account id, username, never-expiring');
ok(calls[0].startsWith('https://graph.facebook.com/v27.0/oauth/access_token?') && new URL(calls[0]).searchParams.get('code') === 'abc', 'code exchanged on graph.facebook.com, #_ stripped');
ok(new URL(calls[1]).pathname === '/v27.0/me/assigned_instagram_accounts', 'IG account read from assigned_instagram_accounts');
delete process.env.META_APP_SECRET;
ok(!ig.igEnabled(), 'off without the secret');
process.exit(fails ? 1 : 0);
