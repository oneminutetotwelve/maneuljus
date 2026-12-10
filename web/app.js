const people = [
  { id: 'runner_a', name: '참여자 A', time: '08:30', priorPenalty: 0, openingBalance: 100000, message: '만두 4판 출석! 오늘의 뿌듯함은 두배로 맛있어요' },
  { id: 'runner_b', name: '참여자 B', time: '10:00', priorPenalty: 0, openingBalance: 100000, message: '기상 4회 완주! Ain’t no thing like me, except me!' },
  { id: 'runner_c', name: '참여자 C', time: '11:00', priorPenalty: 0, openingBalance: 100000, message: '기상 4회 성공! 아침마을 결승선에서 엉덩이 춤 한 판!' },
];
const goal = 4;
const penaltyRates = [0, 3000, 9000, 20000, 40000];
const numberFormat = new Intl.NumberFormat('ko-KR');
const won = amount => numberFormat.format(amount) + '원';
const deduction = amount => amount ? '−' + won(amount) : '0원';
const dayNames = ['월', '화', '수', '목', '금', '토', '일'];
const byId = id => document.getElementById(id);
const sprite = id => '<span aria-hidden="true" class="sprite ' + id + '"></span>';
const asDate = date => new Date(date + 'T00:00:00Z');
const dateKey = date => date.toISOString().slice(0, 10);
const shortDate = day => Number(day.slice(5, 7)) + '.' + Number(day.slice(8));
const fullDate = day => day.slice(0, 4) + '년 ' + Number(day.slice(5, 7)) + '월 ' + Number(day.slice(8)) + '일';
const plusDays = (day, n) => dateKey(new Date(+asDate(day) + n * 86400000));
const startOfWeek = day => plusDays(day, -((asDate(day).getUTCDay() + 6) % 7));

let board;
let records = new Map();
let settledWeeks = new Map();
let penaltyAdjustments = new Map();
let letterCopy = new Map();
let week;
let editing;
let settlementAction;
let adjustingPenalty;
let waiting = false;
let refreshNumber = 0;
const pendingCelebrations = [];
const seen = new Set();

function success(person, day) {
  return records.get(person + ':' + day);
}
function streak(person, anchor) {
  let day = anchor;
  if (day === board.today && success(person, day) === undefined) day = plusDays(day, -1);
  let count = 0;
  while (success(person, day) === 1) {
    count++;
    day = plusDays(day, -1);
  }
  return count;
}
function weekStats(person) {
  const days = dayNames.map((_, i) => plusDays(week, i));
  const count = days.filter(day => success(person, day) === 1).length;
  const remaining = days.filter(day => day > board.today || (day === board.today && success(person, day) === undefined)).length;
  return { count, remaining };
}
function shot(person) {
  const { id, name, time } = person;
  const { count } = weekStats(id);
  const end = plusDays(week, 6);
  const anchor = end < board.today ? end : board.today;
  const chain = streak(id, anchor);
  const completed = count >= goal;
  const protectedFlame = completed && end >= board.today;
  const failed = !completed && (end < board.today || settledWeeks.has(week));
  const runner = failed
    ? '<span class="pace cry-pace ' + id + '" aria-hidden="true"><span class="sprite cry-sprite ' + id +
      '"></span><span class="tear tear-left"></span><span class="tear tear-right"></span></span>'
    : '<span class="sprite pace ' + id + '" aria-hidden="true"></span>';
  const flameTitle = protectedFlame ? '주 4회 달성으로 일요일까지 불꽃이 켜져 있어요' : '연속 기상 성공 ' + chain + '일';
  return '<article class="lane-entry"><div class="lane ' + id + '">' +
    '<div class="profile">' + sprite(id) + '<div><strong>' + name + '</strong><small>오전 ' + time + '</small><span class="flame ' +
    (chain || protectedFlame ? 'lit' : '') + '" title="' + flameTitle + '"><span class="spark" aria-hidden="true">🔥</span>' +
    chain + '일' + (protectedFlame ? '<span aria-label="이번 주 불꽃 보호">🛡️</span>' : '') + '</span></div></div>' +
    '<div class="track" style="--progress:' + Math.min(100, count * 25) + '%" role="img" aria-label="' + name + ' ' + count +
    '회 성공, 목표 4회' + (failed ? ', 주간 목표 실패로 우는 중' : '') + '">' +
    '<div class="progress"></div><div class="ticks" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>' +
    '<span class="finish" aria-hidden="true">🏁</span>' + runner + '</div>' +
    '<div class="score"><b>' + count + '</b>/4' +
    (completed ? '<button type="button" data-celebrate="' + id + '">완주 🎉</button>' :
      failed ? '<small class="cry-label"><span aria-hidden="true">엉엉!</span> 실패</small>' : '<small>진행 중</small>') +
    '</div></div><div class="letter-slot" id="letter-' + id + '" hidden></div></article>';
}
function renderRanks() {
  const totals = new Map(people.map(person => [person.id, 0]));
  for (const { person, success } of board.records) {
    if (success === 1 && totals.has(person)) totals.set(person, totals.get(person) + 1);
  }
  const ranked = people.map(person => ({ ...person, count: totals.get(person.id) })).sort((a, b) => b.count - a.count);
  byId('ranks').innerHTML = ranked.map(person => {
    const first = ranked.findIndex(entry => entry.count === person.count);
    const tied = ranked.filter(entry => entry.count === person.count).length > 1;
    const place = first + 1;
    return '<li data-place="' + place + '"><span class="rank-trophy" aria-hidden="true">🏆</span>' +
      '<span class="rank-place">' + (tied ? '공동 ' : '') + place + '위</span>' +
      sprite(person.id) + '<span>' + person.name + '</span><b>' + person.count + '회</b></li>';
  }).join('');
}
function letterMessage(person, remaining, needed) {
  const custom = letterCopy.get(person) ?? letterCopy.get('default');
  if (custom) {
    const counts = [];
    if (!custom.includes('{남은날}')) counts.push('남은 날 ' + remaining + '일');
    if (!custom.includes('{필요횟수}')) counts.push('필요한 성공 ' + needed + '회');
    return {
      message: custom.replaceAll('{남은날}', remaining + '일').replaceAll('{필요횟수}', needed + '회'),
      detail: counts.join(' · '),
    };
  }
  const message = remaining === 0
    ? '이번 주 남은 날은 0일, 목표까지는 ' + needed + '회 남았어요. 다음 경주에서 다시 만나요!'
    : '이번 주는 ' + remaining + '일 남았고, 목표까지 ' + needed + '회 성공이 필요해요. ' +
      (needed === remaining ? '남은 아침을 하나씩 깨워봐요! 🌱' : '이번 주엔 조금 모자라도 내일 아침은 여전히 소중해요! 🌿');
  return { message, detail: '' };
}
function renderLetters() {
  const currentWeek = week === startOfWeek(board.today) && !settledWeeks.has(week);
  let delivered = false;
  for (const { id, name } of people) {
    const slot = byId('letter-' + id);
    const { count, remaining } = weekStats(id);
    const needed = goal - count;
    slot.hidden = !currentWeek || needed <= 0 || needed < remaining;
    if (slot.hidden) {
      slot.replaceChildren();
      continue;
    }
    delivered = true;
    const { message, detail } = letterMessage(id, remaining, needed);
    slot.innerHTML = '<section class="letter" aria-label="아침마을 우체통">' + sprite(id) +
      '<div class="letter-body"><strong>' + name + '에게</strong><p></p><small class="letter-counts"></small></div></section>';
    slot.querySelector('p').textContent = message;
    const counts = slot.querySelector('small');
    counts.textContent = detail;
    counts.hidden = !detail;
  }
  byId('letters-edit').hidden = !board.admin;
  byId('village').hidden = delivered && !board.admin;
  const idle = byId('letters');
  idle.hidden = delivered;
  idle.textContent = letterCopy.get('idle') ?? '잘 자고, 잘 일어나요. 아침마을이 응원할게요!';
}
function renderCalendar() {
  const days = dayNames.map((label, index) => ({ label, day: plusDays(week, index) }));
  const header = days.map(({ label, day }) => '<th scope="col"' + (day === board.today ? ' aria-current="date"' : '') +
    '>' + label + '<br>' + shortDate(day) + '</th>').join('');
  const rows = people.map(({ id, name }) => {
    const cells = days.map(({ day }) => {
      const value = success(id, day);
      const status = day > board.today ? 'future' : value === 1 ? 'yes' : value === 0 ? 'no' : '';
      const [mark, label] = status === 'yes' ? ['✓', '성공'] : status === 'no' ? ['×', '실패'] : status === 'future' ? ['–', '예정'] : ['·', '미기록'];
      const title = name + ' ' + fullDate(day) + ' ' + label;
      const content = board.admin && !settledWeeks.has(week) && day <= board.today
        ? '<button type="button" class="mark ' + status + '" aria-label="' + title + ' 편집" data-person="' + id + '" data-day="' + day + '">' + mark + '</button>'
        : '<span class="mark ' + status + '" aria-label="' + label + '" title="' + title + '">' + mark + '</span>';
      return '<td>' + content + '</td>';
    }).join('');
    return '<tr><th scope="row">' + name + '</th>' + cells + '</tr>';
  }).join('');
  byId('calendar').innerHTML = '<thead><tr><th scope="col">참여자</th>' + header + '</tr></thead><tbody>' + rows + '</tbody>';
}
function automaticPenalty(count) {
  return penaltyRates[Math.max(0, goal - count)];
}
function weekPenalty(person, closedWeek) {
  const count = closedWeek ? closedWeek[person] : weekStats(person).count;
  const automatic = automaticPenalty(count);
  const adjustment = penaltyAdjustments.get((closedWeek?.week ?? week) + ':' + person) ?? null;
  return { count, automatic, adjustment, amount: adjustment ?? automatic };
}
function renderPenalties() {
  const applies = week >= board.penaltyStart;
  const closedWeek = settledWeeks.get(week);
  byId('penalty-period').textContent = shortDate(week) + ' – ' + shortDate(plusDays(week, 6)) + ' 주간 정산';
  byId('penalty-status').textContent = !applies ? '적용 전' : closedWeek ? '마감 완료' : '마감 전';
  byId('penalty-status').classList.toggle('closed', !!closedWeek);
  byId('penalty-settle').hidden = !board.admin || !applies;
  byId('penalty-settle').textContent = closedWeek ? '마감 취소' : '주간 마감';
  byId('penalty-rules').innerHTML = penaltyRates.slice(1).map((amount, index) =>
    '<span>' + (index + 1) + '회 부족 <strong>' + deduction(amount) + '</strong></span>').join('');
  const canAdjust = board.admin && applies;
  const weekChargeLabel = closedWeek ? '이 주 벌금' : '이 주 예상 벌금';
  const mobileLabel = label => '<span class="penalty-mobile-label" aria-hidden="true">' + label + '</span>';
  const header = '<thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">참여자</th><th role="columnheader" scope="col">' +
    weekChargeLabel + '</th><th role="columnheader" scope="col">누적 벌금</th><th role="columnheader" scope="col">남은 잔액</th>' +
    (canAdjust ? '<th role="columnheader" scope="col">조정</th>' : '') + '</tr></thead>';
  const rows = people.map(person => {
    const { adjustment, amount, automatic } = weekPenalty(person.id, closedWeek);
    let newTotal = 0n;
    for (const closed of settledWeeks.values()) newTotal += BigInt(weekPenalty(person.id, closed).amount);
    const cumulative = BigInt(person.priorPenalty) + newTotal;
    const balance = BigInt(person.openingBalance) - newTotal;
    const weekly = !applies ? '—' : '<strong>' + deduction(amount) + '</strong>' +
      (adjustment === null ? '' : '<small class="penalty-adjusted">마늘 조정 · 자동 ' + deduction(automatic) + '</small>');
    return '<tr role="row"><th role="rowheader" scope="row"><span class="penalty-person">' + sprite(person.id) + person.name + '</span></th>' +
      '<td role="cell" class="penalty-debit">' + mobileLabel(weekChargeLabel) + weekly + '</td>' +
      '<td role="cell" class="penalty-debit">' + mobileLabel('누적 벌금') + deduction(cumulative) + '</td>' +
      '<td role="cell" class="penalty-balance">' + mobileLabel('남은 잔액') + won(balance) + '</td>' +
      (canAdjust ? '<td role="cell" class="penalty-edit-cell"><button type="button" class="button light penalty-adjust-btn" data-adjust-person="' + person.id +
        '" aria-label="' + person.name + ' 벌금 조정">조정</button></td>' : '') + '</tr>';
  }).join('');
  byId('penalty-table').innerHTML = header + '<tbody role="rowgroup">' + rows + '</tbody>';
}
function render() {
  const current = startOfWeek(board.today);
  const end = plusDays(week, 6);
  byId('race-title').textContent = week === current ? '이번 주 기상 레이스' : '지난 주 기상 레이스';
  byId('week-label').textContent = (week.slice(0, 4) === board.today.slice(0, 4) ? '' : week.slice(0, 4) + '. ') + shortDate(week) + ' – ' + shortDate(end);
  byId('next').disabled = week >= current;
  byId('admin-btn').disabled = false;
  byId('admin-btn').textContent = board.admin ? '🔓 마늘 로그아웃' : '🧄 마늘';
  byId('edit-hint').textContent = !board.admin ? '마늘이 기상 기록을 체크해요.' :
    settledWeeks.has(week) ? '마감된 기록이에요. 마감 취소 후 수정할 수 있어요.' : '날짜 칸을 눌러 기록을 수정하세요.';
  byId('lanes').innerHTML = people.map(shot).join('');
  renderRanks();
  renderLetters();
  renderPenalties();
  renderCalendar();
  byId('dashboard').hidden = false;
  byId('board-state').hidden = true;
}
async function request(url, body) {
  const response = await fetch(url, body === undefined ? { cache: 'no-store' } :
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || '잠시 후 다시 시도해 주세요.'), { status: response.status });
  return data;
}
function seenCelebration(key) {
  try { return seen.has(key) || localStorage.getItem(key) === 'seen'; }
  catch { return seen.has(key); }
}
function rememberCelebration(key) {
  seen.add(key);
  try { localStorage.setItem(key, 'seen'); } catch { /* This device may block storage. */ }
}
function showCelebration(person, date) {
  rememberCelebration('maneul:' + date + ':' + person.id);
  byId('winner').className = 'sprite winner ' + person.id;
  byId('celebrate-title').textContent = person.name + ', 이번 주 완주! 🎉';
  byId('celebrate-message').textContent = person.message;
  byId('celebrate').showModal();
}
function nextCelebration() {
  if (document.querySelector('dialog[open]')) return;
  while (pendingCelebrations.length) {
    const { person, date, key } = pendingCelebrations.shift();
    if (seenCelebration(key)) continue;
    showCelebration(person, date);
    return;
  }
}
function queueCelebrations() {
  const current = startOfWeek(board.today);
  for (const person of people) {
    const count = dayNames.filter((_, i) => success(person.id, plusDays(current, i)) === 1).length;
    const key = 'maneul:' + current + ':' + person.id;
    if (count >= goal && !seenCelebration(key) && !pendingCelebrations.some(item => item.key === key)) {
      pendingCelebrations.push({ person, date: current, key });
    }
  }
  nextCelebration();
}
async function refresh({ quiet = false } = {}) {
  const currentRequest = ++refreshNumber;
  try {
    const result = await request('/api/board');
    if (currentRequest !== refreshNumber) return;
    if (!board || week === startOfWeek(board.today)) week = startOfWeek(result.today);
    const changed = !board || JSON.stringify(board) !== JSON.stringify(result);
    board = result;
    if (!changed) return;
    records = new Map(result.records.map(row => [row.person + ':' + row.day, row.success]));
    settledWeeks = new Map(result.settledWeeks.map(row => [row.week, row]));
    penaltyAdjustments = new Map(result.adjustments.map(row => [row.week + ':' + row.person, row.amount]));
    letterCopy = new Map(result.letterCopy.map(row => [row.target, row.message]));
    render();
    queueCelebrations();
  } catch {
    if (quiet || currentRequest !== refreshNumber) return;
    const state = byId('board-state');
    state.hidden = false;
    state.textContent = '기상 기록을 가져오지 못했어요. ';
    const retry = document.createElement('button');
    retry.className = 'button light';
    retry.textContent = '다시 불러오기';
    retry.addEventListener('click', () => refresh());
    state.append(retry);
  }
}
function moveWeek(direction) {
  if (!board) return;
  const candidate = plusDays(week, direction * 7);
  if (candidate > startOfWeek(board.today)) return;
  week = candidate;
  render();
}
byId('prev').addEventListener('click', () => moveWeek(-1));
byId('next').addEventListener('click', () => moveWeek(1));
function showPassword(visible) {
  byId('password').type = visible ? 'text' : 'password';
  byId('toggle-password').textContent = visible ? '숨기기' : '보기';
  byId('toggle-password').setAttribute('aria-pressed', String(visible));
}
byId('toggle-password').addEventListener('click', () => showPassword(byId('password').type === 'password'));
byId('admin-btn').addEventListener('click', async () => {
  if (!board.admin) {
    byId('login-form').reset();
    showPassword(false);
    byId('login-error').textContent = '';
    byId('login').showModal();
    byId('password').focus();
    return;
  }
  try { await request('/api/logout', {}); await refresh(); }
  catch (error) {
    byId('board-state').hidden = false;
    byId('board-state').textContent = error.message;
  }
});
byId('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (waiting) return;
  const button = event.submitter;
  waiting = true;
  button.disabled = true;
  button.textContent = '확인 중…';
  byId('login-error').textContent = '';
  try {
    await request('/api/login', { password: byId('password').value });
    event.currentTarget?.reset();
    byId('password').value = '';
    byId('login').close();
    await refresh();
  } catch (error) { byId('login-error').textContent = error.message; }
  finally { waiting = false; button.disabled = false; button.textContent = '로그인'; }
});
byId('lanes').addEventListener('click', event => {
  const id = event.target.closest('[data-celebrate]')?.dataset.celebrate;
  if (id) showCelebration(people.find(person => person.id === id), week);
});
byId('calendar').addEventListener('click', event => {
  const cell = event.target.closest('[data-person]');
  if (!cell || !board.admin || settledWeeks.has(week) || waiting) return;
  const { person, day } = cell.dataset;
  editing = { person, day };
  const entry = people.find(item => item.id === person);
  byId('edit-title').textContent = entry.name + ' 기상 체크';
  byId('edit-date').textContent = fullDate(day) + ' · 목표 오전 ' + entry.time;
  byId('edit-error').textContent = '';
  byId('edit').showModal();
});
byId('edit').addEventListener('click', async event => {
  const button = event.target.closest('[data-status]');
  if (!button || waiting || !editing) return;
  waiting = true;
  const buttons = byId('edit').querySelectorAll('[data-status]');
  buttons.forEach(item => item.disabled = true);
  byId('edit-error').textContent = '';
  try {
    const status = button.dataset.status;
    await request('/api/record', { ...editing, status: status === '' ? null : Number(status) });
    byId('edit').close();
    await refresh();
  } catch (error) { byId('edit-error').textContent = error.message; }
  finally { waiting = false; buttons.forEach(item => item.disabled = false); }
});
byId('penalty-settle').addEventListener('click', () => {
  if (!board.admin || waiting || week < board.penaltyStart) return;
  const closed = settledWeeks.get(week);
  const range = shortDate(week) + ' – ' + shortDate(plusDays(week, 6));
  const entries = people.map(person => ({ ...person, ...weekPenalty(person.id, closed) }));
  settlementAction = closed ? { path: '/api/penalty/reopen', body: { week, settlementId: closed.settlement_id } } : {
    path: '/api/penalty/settle',
    body: {
      week,
      counts: Object.fromEntries(entries.map(person => [person.id, person.count])),
      overrides: Object.fromEntries(entries.map(person => [person.id, person.adjustment])),
    },
  };
  byId('penalty-close-title').textContent = closed ? '주간 마감 취소' : '주간 마감';
  byId('penalty-close-info').textContent = closed ? range + ' 주차의 차감이 되돌아가고 기상 기록을 다시 수정할 수 있어요.' :
    range + ' 주차의 아래 벌금이 잔액에서 차감돼요.' +
    (week === startOfWeek(board.today) ? ' 진행 중인 주라 지금까지의 기록으로 마감합니다.' : '');
  byId('penalty-close-amounts').innerHTML = entries.map(person => {
    const amount = closed && person.amount ? '+' + won(person.amount) : deduction(person.amount);
    return '<li><span>' + person.name + ' · ' + person.count + '회 성공</span><strong>' + amount + '</strong></li>';
  }).join('');
  byId('penalty-close-error').textContent = '';
  byId('penalty-close-confirm').textContent = closed ? '마감 취소하기' : '확인하고 마감';
  byId('penalty-close').showModal();
});
byId('penalty-close-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (waiting || !settlementAction) return;
  const button = byId('penalty-close-confirm');
  waiting = true;
  button.disabled = true;
  byId('penalty-close-error').textContent = '';
  try {
    await request(settlementAction.path, settlementAction.body);
    byId('penalty-close').close();
    await refresh();
  } catch (error) {
    if (error.status === 409) await refresh();
    byId('penalty-close-error').textContent = error.message;
  } finally {
    waiting = false;
    button.disabled = false;
  }
});
byId('penalty-table').addEventListener('click', event => {
  const id = event.target.closest('[data-adjust-person]')?.dataset.adjustPerson;
  if (!id || !board.admin || waiting || week < board.penaltyStart) return;
  const person = people.find(entry => entry.id === id);
  const closed = settledWeeks.get(week);
  const { amount, automatic, adjustment } = weekPenalty(id, closed);
  adjustingPenalty = { week, person: id };
  byId('penalty-adjust-title').textContent = person.name + ' 벌금 조정';
  byId('penalty-adjust-info').textContent = '자동 금액은 ' + won(automatic) + '이에요. 0원을 입력하면 면제돼요.' +
    (closed ? ' 저장하면 잔액이 바로 바뀌어요.' : ' 주간 마감할 때 적용돼요.');
  byId('penalty-amount').value = amount;
  byId('penalty-adjust-reset').hidden = adjustment === null;
  byId('penalty-adjust-error').textContent = '';
  byId('penalty-adjust').showModal();
  byId('penalty-amount').select();
});
byId('penalty-adjust-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (waiting || !adjustingPenalty) return;
  const input = byId('penalty-amount');
  const amount = event.submitter?.value === 'reset' ? null : input.valueAsNumber;
  if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0)) {
    byId('penalty-adjust-error').textContent = '0원 이상의 정수 금액을 입력해 주세요.';
    return;
  }
  waiting = true;
  const buttons = byId('penalty-adjust-form').querySelectorAll('button[type=submit]');
  buttons.forEach(button => button.disabled = true);
  byId('penalty-adjust-error').textContent = '';
  try {
    await request('/api/penalty/adjust', { ...adjustingPenalty, amount });
    byId('penalty-adjust').close();
    await refresh();
  } catch (error) {
    byId('penalty-adjust-error').textContent = error.message;
  } finally {
    waiting = false;
    buttons.forEach(button => button.disabled = false);
  }
});
function fillLetterEditor() {
  const target = byId('letter-target').value;
  const input = byId('letter-text');
  const common = letterCopy.get('default');
  input.value = letterCopy.get(target) ?? '';
  input.placeholder = target === 'idle' ? '잘 자고, 잘 일어나요. 아침마을이 응원할게요!' :
    (people.some(person => person.id === target) && common ? common : '예: 남은 아침을 하나씩 깨워봐요!');
  byId('letter-tools').hidden = target === 'idle';
  byId('letter-help').textContent = target === 'idle' ? '편지가 없을 때 보여요. 빈칸으로 저장하면 기본 안내가 표시돼요.' :
    '빈칸으로 저장하면 기본 문구를 써요. 남은 날과 필요한 성공 횟수는 자동으로 표시돼요.';
  byId('letter-error').textContent = '';
}
byId('letters-edit').addEventListener('click', () => {
  if (!board.admin || waiting) return;
  byId('letter-target').value = 'default';
  fillLetterEditor();
  byId('letters-dialog').showModal();
});
byId('letter-target').addEventListener('change', fillLetterEditor);
byId('letter-tools').addEventListener('click', event => {
  const token = event.target.closest('[data-letter-token]')?.dataset.letterToken;
  if (!token) return;
  const input = byId('letter-text');
  if (input.value.length - (input.selectionEnd - input.selectionStart) + token.length > input.maxLength) {
    byId('letter-error').textContent = '문구는 400자까지 쓸 수 있어요.';
    return;
  }
  input.setRangeText(token, input.selectionStart, input.selectionEnd, 'end');
  input.focus();
});
byId('letters-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (waiting) return;
  const select = byId('letter-target');
  const input = byId('letter-text');
  const target = select.value;
  const message = input.value;
  const buttons = byId('letters-form').querySelectorAll('button');
  waiting = true;
  select.disabled = input.disabled = true;
  buttons.forEach(button => button.disabled = true);
  byId('letter-error').textContent = '';
  try {
    await request('/api/letters', { target, message });
    byId('letters-dialog').close();
    await refresh();
  } catch (error) {
    byId('letter-error').textContent = error.message;
  } finally {
    waiting = false;
    select.disabled = input.disabled = false;
    buttons.forEach(button => button.disabled = false);
  }
});
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => {
  if (!waiting) button.closest('dialog').close();
}));
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.addEventListener('cancel', event => { if (waiting) event.preventDefault(); });
  dialog.addEventListener('close', nextCelebration);
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !waiting) refresh({ quiet: true });
});
setInterval(() => { if (!document.hidden && !waiting) refresh({ quiet: true }); }, 30000);
refresh();

