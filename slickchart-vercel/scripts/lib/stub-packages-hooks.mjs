// Module hooks for CI checks that import lib/ without `npm install` (CI never installs packages).
// The two npm packages lib/ reaches are replaced by inert stand-ins: nothing here can reach a database
// or send a push, which is exactly what a check should never do anyway.
const STUBS = {
  '@neondatabase/serverless': 'export function neon(){ return async function(){ throw new Error("no database in this check"); }; }',
  'web-push': 'export default { setVapidDetails(){}, async sendNotification(){ throw new Error("no push in this check"); } };'
};
export async function resolve(specifier, context, next) {
  if (Object.prototype.hasOwnProperty.call(STUBS, specifier)) return { url: 'stub:' + specifier, shortCircuit: true };
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
  return next(url, context);
}
