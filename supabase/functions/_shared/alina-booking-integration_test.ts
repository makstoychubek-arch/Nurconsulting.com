import assert from 'node:assert/strict';
import { handleAlinaClientMessage } from './alina-selfbuy.ts';
import { getLastRazdachi } from './alina-sheet-plan.ts';
import { getAdminClient } from './alina-db.ts';

Deno.test('Согласие на место: проверяем Google Sheets даже без кэша', async () => {
  const day = '29.11.2026';
  const model = 'Пижама 2в1 шоколадный';
  const key = 'тестовый ключ';
  const headers = ['Товар', 'Вид раздачи', 'Ссылка ТГ', 'Дата заказа', 'Цена в заказе', 'Статус', 'Ключ'];
  const row = [model, 'БЛОГЕР', '', day, '', '', key];
  const lead = {
    id: 'lead-1', chat_id: 100, status: 'new', username: 'fixture_user', source_account: 'test',
    product_name: '', keyword: '', sheet_target: '', sheet_row: 0,
  };
  const events: string[] = [];
  let reserved = false;
  let failSheet = true;
  let writes = 0;
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const params = {
    SUPABASE_URL: 'https://db.example.test',
    SUPABASE_SERVICE_ROLE_KEY: 'fixture-key',
    ALINA_RAZDACHI_ROWS: '1',
  };
  const originalEnv = Object.keys(params).map((name) => [name, Deno.env.get(name)] as const);
  const signingKey = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify'],
  );
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', signingKey.privateKey));
  const credentials = JSON.stringify({
    client_email: 'fixture@example.test',
    private_key: `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...pkcs8))}\n-----END PRIVATE KEY-----`,
  });
  const unexpected: string[] = [];

  try {
    for (const [name, value] of Object.entries(params)) Deno.env.set(name, value);
    Date.now = () => Date.parse('2026-11-29T23:49:00+03:00');
    globalThis.fetch = async (resource, options) => {
      const url = new URL(String(resource));
      const method = options?.method || 'GET';
      const body = () => JSON.parse(String(options?.body));
      if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'fixture' });
      if (url.hostname === 'sheets.googleapis.com') {
        if (failSheet) return new Response(null, { status: 403 });
        if (method === 'GET') {
          return Response.json({ values: decodeURIComponent(url.pathname).endsWith('!A1:AZ2000') ? [headers, row] : [row] });
        }
        if (url.pathname.endsWith('values:batchUpdate')) {
          writes++;
          for (const cell of body().data) {
            const column = cell.range.match(/!([A-G])2$/)?.[1];
            assert.ok(column, cell.range);
            row[column.charCodeAt(0) - 65] = cell.values[0][0];
          }
          return Response.json({});
        }
      }
      if (url.hostname === 'db.example.test') {
        const table = url.pathname.split('/').at(-1);
        if (table === 'integration_secrets') return Response.json([{ value: credentials }]);
        if (table === 'alina_campaign') return Response.json([{ sheet_id: 'fixture', cabinet_key: 'mars' }]);
        if (table === 'alina_settings') {
          return Response.json(url.searchParams.get('key') === 'eq.dayPlan' ? [{ value: { day, status: 'approved' } }] : []);
        }
        if (table === 'alina_selfbuy_leads') {
          if (method === 'PATCH') {
            if (!url.searchParams.has('username')) Object.assign(lead, body());
            return new Response(null, { status: 204 });
          }
          return Response.json([lead]);
        }
        if (table === 'alina_selfbuy_events') {
          if (method === 'POST') {
            events.push(body().event_type);
            return new Response(null, { status: 204 });
          }
          if (url.searchParams.get('event_type')?.includes('expect') && !events.includes('expect_done')) {
            return Response.json([{ id: 'offer-1', event_type: 'expect', payload: { kind: 'start_deal', model, date: day } }]);
          }
          return Response.json([]);
        }
        if (table === 'alina_sheet_reservations') {
          if (method === 'GET') return Response.json(reserved ? [{ lead_id: lead.id, sheet_row: 2 }] : []);
          if (method === 'POST') {
            reserved = true;
            return new Response(null, { status: 201 });
          }
        }
      }
      unexpected.push(`${method} ${url.origin}${url.pathname}`);
      return new Response(null, { status: 404 });
    };

    const accept = () => handleAlinaClientMessage({ chatId: lead.chat_id, userId: 100, username: lead.username, text: 'Да' });
    assert.equal(getLastRazdachi(), null);
    const unavailable = await accept();
    assert.match(unavailable.replies.join(' '), /Пока не удалось подтвердить место/);
    assert.equal(reserved, false);
    assert.equal(events.includes('expect_done'), false);

    failSheet = false;
    const confirmed = await accept();
    assert.match(confirmed.replies.join(' '), /29\.11\.2026 до 23:50 МСК/);
    assert.equal(reserved, true);
    assert.equal(lead.product_name, model);
    assert.equal(lead.keyword, key);
    assert.equal(lead.status, 'tz_sent');
    assert.equal(row[2], '@fixture_user');
    assert.equal(row[5], 'Условия отправлены');
    assert.equal(writes, 2);
    assert.equal(events.filter((type) => type === 'slot_booked').length, 1);
    assert.deepEqual(unexpected, []);
  } finally {
    await getAdminClient().auth.stopAutoRefresh();
    Date.now = originalNow;
    globalThis.fetch = originalFetch;
    for (const [name, value] of originalEnv) {
      if (value === undefined) Deno.env.delete(name); else Deno.env.set(name, value);
    }
  }
});
