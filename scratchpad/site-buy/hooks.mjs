// Test-only: the database package hands back the test's fake SQL.
const SRC = { '@neondatabase/serverless': 'export function neon(){ return (s,...v)=>Promise.resolve(globalThis.__SC_FAKE_SQL(s,...v)); }', 'web-push': 'export default {};' };
export async function resolve(s, c, n) { return SRC[s] ? { url: 'stub:' + s, shortCircuit: true } : n(s, c); }
export async function load(u, c, n) { return u.startsWith('stub:') ? { format: 'module', source: SRC[u.slice(5)], shortCircuit: true } : n(u, c); }
