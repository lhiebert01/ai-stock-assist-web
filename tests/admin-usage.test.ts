import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.VITE_SUPABASE_URL = 'http://db.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k';
const { default: handler } = await import('../api/admin/users.ts');

const call = async (admin: boolean, usage: unknown) => {
  globalThis.fetch = (async (u: URL | string) => {
    const url = String(u);
    const body = url.includes('/auth/v1/user') ? { id: 'a1' } : url.includes('user_profiles') ? { is_admin: admin } : usage;
    if (url.includes('price_feed_usage')) assert.match(url, new RegExp(`month=eq\\.${new Date().toISOString().slice(0, 7)}`));
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as never;
  let code = 200, out: Record<string, unknown> = {};
  const res = { status(c: number) { code = c; return res; }, json(b: never) { out = b; return res; }, setHeader() { return res; } };
  await handler({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { action: 'price-usage' } } as never, res as never);
  return [code, out] as const;
};

test('admin sees the month\'s closing-price requests; nobody else does', async () => {
  const [ok, u] = await call(true, [{ used: 21, plan_used: 331, updated_at: 'x' }]);
  assert.equal(ok, 200); assert.equal(u.used, 21); assert.equal(u.plan_used, 331);
  const [, none] = await call(true, []);
  assert.equal(none.used, 0);
  assert.equal((await call(false, []))[0], 403);
});
