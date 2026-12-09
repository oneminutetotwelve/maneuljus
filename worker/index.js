const people = new Set(['runner_a', 'runner_b', 'runner_c']);
const penaltyStart = '2026-11-30';
const encoder = new TextEncoder();
const sessionSeconds = 43200;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', dateStyle: 'short' });

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}
async function key(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function makeSession(secret) {
  const expiry = String(Math.floor(Date.now() / 1000) + sessionSeconds);
  const nonce = crypto.randomUUID();
  const message = expiry + '.' + nonce;
  const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode('session:' + message));
  return message + '.' + btoa(String.fromCharCode(...new Uint8Array(signature))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
async function isAdmin(request, secret) {
  const cookie = request.headers.get('Cookie')?.match(/(?:^|;\s*)maneul_admin=([^;]+)/)?.[1] ?? '';
  if (!secret || !/^\d{10}\.[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/.test(cookie)) return false;
  const [expiry, nonce, signature] = cookie.split('.');
  if (Number(expiry) < Date.now() / 1000) return false;
  const bytes = Uint8Array.from(atob(signature.replaceAll('-', '+').replaceAll('_', '/') + '='), char => char.charCodeAt(0));
  return crypto.subtle.verify('HMAC', await key(secret), bytes, encoder.encode('session:' + expiry + '.' + nonce));
}
function cookie(url, value, age) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return 'maneul_admin=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age + secure;
}
function isCalendarDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}
function normalizePassword(value) {
  return value.replace(/^[\s\u200B\u2060]+|[\s\u200B\u2060]+$/gu, '').normalize('NFC');
}
function addDays(day, count) {
  return new Date(Date.parse(day + 'T00:00:00Z') + count * 86400000).toISOString().slice(0, 10);
}
function monday(day) {
  const dayOfWeek = new Date(day + 'T00:00:00Z').getUTCDay();
  return addDays(day, -((dayOfWeek + 6) % 7));
}
async function updatePenalty(db, path, body, today) {
  const week = body?.week;
  if (!isCalendarDate(week) || week < penaltyStart || week > today || monday(week) !== week) {
    return json({ error: '11월 30일 이후 주차를 선택해 주세요.' }, 400);
  }
  if (path === '/api/penalty/adjust') {
    if (!people.has(body.person) || (body.amount !== null && (!Number.isSafeInteger(body.amount) || body.amount < 0))) {
      return json({ error: '참여자와 벌금 금액을 확인해 주세요.' }, 400);
    }
    if (body.amount === null) {
      await db.prepare('DELETE FROM penalty_overrides WHERE week = ? AND person = ?').bind(week, body.person).run();
    } else {
      await db.prepare(`INSERT INTO penalty_overrides (week, person, amount) VALUES (?, ?, ?)
        ON CONFLICT (week, person) DO UPDATE SET amount = excluded.amount`).bind(week, body.person, body.amount).run();
    }
    return json({ ok: true });
  }
  if (path === '/api/penalty/reopen') {
    if (typeof body.settlementId !== 'string') return json({ error: '마감 내역을 확인해 주세요.' }, 400);
    const { meta } = await db.prepare('DELETE FROM penalty_weeks WHERE week = ? AND settlement_id = ?')
      .bind(week, body.settlementId).run();
    if (!meta.changes) return json({ error: '마감 내역이 변경됐어요. 기록을 다시 확인해 주세요.' }, 409);
    return json({ ok: true });
  }

  const counts = [...people].map(person => body.counts?.[person]);
  const overrides = [...people].map(person => body.overrides?.[person]);
  if (counts.some(count => !Number.isInteger(count) || count < 0 || count > 7) ||
      overrides.some(amount => amount !== null && (!Number.isSafeInteger(amount) || amount < 0))) {
    return json({ error: '마감할 기록을 확인해 주세요.' }, 400);
  }
  const { meta } = await db.prepare(`WITH counts AS (
      SELECT COUNT(CASE WHEN person = 'runner_a' THEN 1 END) AS runner_a,
             COUNT(CASE WHEN person = 'runner_b' THEN 1 END) AS runner_b,
             COUNT(CASE WHEN person = 'runner_c' THEN 1 END) AS runner_c
      FROM wakeups WHERE day BETWEEN ?1 AND ?2 AND success = 1
    )
    INSERT INTO penalty_weeks (week, settlement_id, runner_a, runner_b, runner_c)
    SELECT ?1, ?3, runner_a, runner_b, runner_c FROM counts
    WHERE runner_a = ?4 AND runner_b = ?5 AND runner_c = ?6
      AND (SELECT amount FROM penalty_overrides WHERE week = ?1 AND person = 'runner_a') IS ?7
      AND (SELECT amount FROM penalty_overrides WHERE week = ?1 AND person = 'runner_b') IS ?8
      AND (SELECT amount FROM penalty_overrides WHERE week = ?1 AND person = 'runner_c') IS ?9
    ON CONFLICT (week) DO NOTHING`)
    .bind(week, addDays(week, 6), crypto.randomUUID(), ...counts, ...overrides).run();
  if (!meta.changes) {
    const existing = await db.prepare('SELECT week FROM penalty_weeks WHERE week = ?').bind(week).first();
    if (!existing) return json({ error: '기상 기록이나 벌금이 바뀌었어요. 최신 기록을 확인하고 다시 마감해 주세요.' }, 409);
  }
  return json({ ok: true });
}
async function api(request, env, url) {
  const admin = await isAdmin(request, env.ADMIN_PASSWORD);
  const today = dayFormat.format(new Date());
  if (url.pathname === '/api/board' && request.method === 'GET') {
    const [records, settled, adjustments, letters] = await env.DB.batch([
      env.DB.prepare('SELECT person, day, success FROM wakeups ORDER BY day'),
      env.DB.prepare('SELECT week, settlement_id, runner_a, runner_b, runner_c FROM penalty_weeks ORDER BY week'),
      env.DB.prepare('SELECT week, person, amount FROM penalty_overrides ORDER BY week, person'),
      env.DB.prepare('SELECT target, message FROM letter_copy ORDER BY target'),
    ]);
    return json({
      admin, today, penaltyStart, records: records.results, settledWeeks: settled.results,
      adjustments: adjustments.results, letterCopy: letters.results,
    });
  }
  if (request.method !== 'POST') return json({ error: '요청을 확인해 주세요.' }, 405);
  if (request.headers.get('Origin') !== url.origin || !request.headers.get('Content-Type')?.startsWith('application/json')) {
    return json({ error: '요청을 확인해 주세요.' }, 403);
  }
  if (url.pathname === '/api/logout') return json({ admin: false }, 200, { 'Set-Cookie': cookie(url, '', 0) });
  if (url.pathname === '/api/login') {
    if (!env.ADMIN_PASSWORD) return json({ error: '관리자 설정을 확인해 주세요.' }, 503);
    const body = await request.json().catch(() => null);
    if (typeof body?.password !== 'string' || body.password.length > 256) return json({ error: '비밀번호를 확인해 주세요.' }, 401);
    const secret = await key(env.ADMIN_PASSWORD);
    const signed = await crypto.subtle.sign('HMAC', secret, encoder.encode(normalizePassword(env.ADMIN_PASSWORD)));
    if (!await crypto.subtle.verify('HMAC', secret, signed, encoder.encode(normalizePassword(body.password)))) {
      return json({ error: '비밀번호가 달라요. 다시 확인해 주세요.' }, 401);
    }
    return json({ admin: true }, 200, { 'Set-Cookie': cookie(url, await makeSession(env.ADMIN_PASSWORD), sessionSeconds) });
  }
  const penaltyAction = ['/api/penalty/settle', '/api/penalty/reopen', '/api/penalty/adjust'].includes(url.pathname);
  const letterAction = url.pathname === '/api/letters';
  if (url.pathname !== '/api/record' && !penaltyAction && !letterAction) return json({ error: '페이지를 찾을 수 없어요.' }, 404);
  if (!admin) return json({ error: '관리자로 로그인해 주세요.' }, 403);
  const body = await request.json().catch(() => null);
  if (penaltyAction) return updatePenalty(env.DB, url.pathname, body, today);
  if (letterAction) {
    const target = body?.target;
    if ((!people.has(target) && target !== 'default' && target !== 'idle') ||
        typeof body?.message !== 'string' || body.message.length > 400) {
      return json({ error: '대상과 문구를 확인해 주세요. 문구는 400자까지 쓸 수 있어요.' }, 400);
    }
    const message = body.message.trim();
    if (message) {
      await env.DB.prepare(`INSERT INTO letter_copy (target, message) VALUES (?, ?)
        ON CONFLICT (target) DO UPDATE SET message = excluded.message`).bind(target, message).run();
    } else {
      await env.DB.prepare('DELETE FROM letter_copy WHERE target = ?').bind(target).run();
    }
    return json({ ok: true });
  }
  if (!people.has(body?.person) || !isCalendarDate(body?.day) || body.day > today || ![0, 1, null].includes(body.status)) {
    return json({ error: '참여자와 날짜를 확인해 주세요.' }, 400);
  }
  const week = monday(body.day);
  const result = body.status === null
    ? await env.DB.prepare(`DELETE FROM wakeups WHERE person = ? AND day = ?
        AND NOT EXISTS (SELECT 1 FROM penalty_weeks WHERE week = ?)`).bind(body.person, body.day, week).run()
    : await env.DB.prepare(`INSERT INTO wakeups (person, day, success)
        SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM penalty_weeks WHERE week = ?)
        ON CONFLICT (person, day) DO UPDATE SET success = excluded.success`).bind(body.person, body.day, body.status, week).run();
  if (!result.meta.changes && await env.DB.prepare('SELECT week FROM penalty_weeks WHERE week = ?').bind(week).first()) {
    return json({ error: '마감된 주예요. 마감을 취소하면 기상 기록을 수정할 수 있어요.' }, 409);
  }
  return json({ ok: true });
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(request, env, url);
      } catch (error) {
        console.error(error);
        return json({ error: '기록을 불러오거나 저장하지 못했어요. 잠시 후 다시 시도해 주세요.' }, 503);
      }
    }
    if (['GET', 'HEAD'].includes(request.method) && Object.hasOwn(assets, url.pathname)) {
      const [type, base64] = assets[url.pathname];
      return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(base64), char => char.charCodeAt(0)), {
        headers: {
          'Content-Type': type,
          'Cache-Control': url.pathname === '/' ? 'no-cache' : 'public, max-age=300',
          'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
          'X-Content-Type-Options': 'nosniff',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      });
    }
    return new Response('페이지를 찾을 수 없어요.', { status: 404 });
  },
};
