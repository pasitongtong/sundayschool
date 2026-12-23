/* 주일학교 출석부 앱 */
'use strict';

/* ───────────── 도구 ───────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC_MAP[c]);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const md = (s) => (s ? `${Number(String(s).slice(5, 7))}/${Number(String(s).slice(8, 10))}` : '');
const round2 = (v) => Math.round(num(v) * 100) / 100;
const now = () => new Date();
// 달력용 다른 해 일정 (메모리에만) — 맨 위에 두어 어디서 불러도 준비돼 있게
const calCache = { gen: -1, years: {}, wait: {}, fail: {} };
let calSeq = 0;
/** 일정·달력 연도 범위 (서버 events·saveEvents 와 같음) */
const EV_Y1 = 2000;
const EV_Y2 = 2100;
const okEvYear = (y) => Number.isInteger(y) && y >= EV_Y1 && y <= EV_Y2;
/** 생일 등 여러 형식(2016.5.2 / 20160502 / 2016-05-02)을 YYYY-MM-DD 로 */
function normDate(v) {
  const t = String(v || '').trim();
  let m = t.match(/^(\d{4})[-./\s]+(\d{1,2})[-./\s]+(\d{1,2})\.?$/) || t.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!m) return t;
  return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
}
/** 생일 → {y, m, d} (실제로 있는 날짜만). "1985-03-21", "19850321", "03-21", "3/21" */
function parseBirth(v) {
  const t = normDate(v);
  const a = t.match(/^(\d{4})-(\d{2})-(\d{2})$/) || String(v || '').trim().match(/^()(\d{1,2})[-./](\d{1,2})\.?$/);
  if (!a) return null;
  const y = a[1] ? Number(a[1]) : 2000; // 연도 없으면 윤년 기준으로 검사
  const m = Number(a[2]);
  const d = Number(a[3]);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return { y: a[1] ? y : 0, m, d };
}
/* ───── 선생님 생일: 연도 없이 월·일 + 양력/음력 ─────
 * 저장 형식 "03-21"(양력) 또는 "음력 03-21". 예전 "1985-03-21" 은 양력으로 읽는다. */
function parseMemberBirth(v) {
  const t = String(v || '').trim();
  if (!t) return null;
  const lunar = /^음/.test(t);
  const body = t.replace(/^(음력|양력|음|양)\s*/, '');
  if (lunar) {
    const a = body.match(/^(?:\d{4}[-./])?(\d{1,2})[-./](\d{1,2})\.?$/);
    if (!a) return null;
    const m = Number(a[1]);
    const d = Number(a[2]);
    return m >= 1 && m <= 12 && d >= 1 && d <= 30 ? { lunar: true, m, d } : null;
  }
  const b = parseBirth(body);
  return b ? { lunar: false, m: b.m, d: b.d } : null;
}
function memberBirthStr(b) {
  return b ? `${b.lunar ? '음력 ' : ''}${pad(b.m)}-${pad(b.d)}` : '';
}
/** 화면 표시: "양력 3월 21일" / "음력 8월 15일" */
function birthLabel(v) {
  const b = parseMemberBirth(v);
  return b ? `${b.lunar ? '음력' : '양력'} ${b.m}월 ${b.d}일` : ''; // 못 읽는 값(연도 섞인 옛 형식 등)은 보이지 않게
}
/** 생일 입력칸: [양력|음력] [월] [일] — 연도는 받지 않음 */
function birthField(p, v) {
  const b = parseMemberBirth(v) || { lunar: false, m: 0, d: 0 };
  const opts = (n, sel, unit) => Array.from({ length: n }, (_, i) => `<option value="${i + 1}" ${sel === i + 1 ? 'selected' : ''}>${i + 1}${unit}</option>`).join('');
  const noLunar = dangi() ? '' : '<small class="muted" style="display:block;color:var(--no)">이 폰은 음력 계산을 지원하지 않아, 음력 생일은 이 폰의 달력에 나오지 않아요.</small>';
  return `<div class="field"><span>생일 <small class="muted">(선택 · 달력에 자동으로 표시돼요)</small>${noLunar}</span>
    <div class="row" style="gap:6px;align-items:center;flex-wrap:nowrap">
      <div class="seg" id="${p}-cal" style="flex:none"><button type="button" data-act="birthCal" data-v="" style="padding:10px 10px;white-space:nowrap;min-width:56px" class="${b.lunar ? '' : 'on'}">양력</button><button type="button" data-act="birthCal" data-v="음력" style="padding:10px 10px;white-space:nowrap;min-width:56px" class="${b.lunar ? 'on' : ''}">음력</button></div>
      <select id="${p}-bm" class="grow" style="min-width:0"><option value="">월</option>${opts(12, b.m, '월')}</select>
      <select id="${p}-bd" class="grow" style="min-width:0"><option value="">일</option>${opts(31, b.d, '일')}</select>
    </div></div>`;
}
/** 입력칸 값 → 저장 문자열. 비우면 '', 잘못되면 null */
function birthFieldValue(p) {
  const m = Number($(`#${p}-bm`).value);
  const d = Number($(`#${p}-bd`).value);
  if (!m && !d) return '';
  if (!m || !d) return null;
  const on = $(`#${p}-cal button.on`);
  const str = memberBirthStr({ lunar: !!on && on.dataset.v === '음력', m, d });
  return parseMemberBirth(str) ? str : null;
}
/** 가입 화면의 개인정보 수집·이용 동의 (개인정보 보호법 제15·22조 고지 항목 + 국외 이전) */
const PRIVACY_AGREE_HTML = `<div class="card agree-box" style="background:#FFFBF2;font-size:13px;line-height:1.55">
  <b style="font-size:15px">개인정보 수집·이용 동의 (필수)</b>
  <ul style="margin:6px 0 6px 18px;padding:0">
    <li><b>수집 항목:</b> 성함, 직분, 연락처, 비밀번호(암호화 저장), 생일(선택), 사진(선택)</li>
    <li><b>목적:</b> 교사 가입·본인 확인·관리자 승인, 출석·달란트 등 교회학교 운영, 교사 간 연락</li>
    <li><b>보유 기간:</b> 회원으로 있는 동안. <b>탈퇴·가입 거절 시 바로 파기</b>합니다.</li>
    <li><b>저장 위치:</b> 교회학교 관리자의 구글 스프레드시트 (Google LLC · 미국 등 구글 데이터센터로 국외 이전, 앱 사용 시 암호화 연결로 전송)</li>
    <li>동의하지 않을 수 있으나, 동의하지 않으면 가입할 수 없습니다.</li>
  </ul>
  <label style="display:flex;gap:8px;align-items:center;font-size:15px;font-weight:700"><input type="checkbox" id="sg-agree" style="width:22px;height:22px" /> 위 내용을 읽고 동의합니다</label>
</div>`;
const BIRTH_BAD = '생일을 확인해 주세요. 월과 일을 모두 고르고, 없는 날짜(예: 양력 2월 30일·음력 31일)는 안 됩니다.';
/** 음력 ↔ 양력: 기기의 한국 음력(dangi) 달력으로 계산, 해마다 한 번만 */
let dangiFmt;
const lunarYears = {};
function dangi() {
  if (dangiFmt === undefined) {
    try {
      const f = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
      dangiFmt = f.resolvedOptions().calendar === 'dangi' ? f : null;
    } catch (e) {
      dangiFmt = null;
    }
  }
  return dangiFmt;
}
function lunarDays(y) {
  if (y in lunarYears) return lunarYears[y];
  if (!dangi()) return (lunarYears[y] = null);
  const out = [];
  // 그 해 1/1 ~ 다음 해 1/1 (마지막 날은 '작은 달' 판단용)
  for (let t = Date.UTC(y, 0, 1); t <= Date.UTC(y + 1, 0, 1); t += 86400000) {
    const parts = dangiFmt.formatToParts(new Date(t));
    const mo = (parts.find((x) => x.type === 'month') || {}).value || '';
    out.push({ date: new Date(t).toISOString().slice(0, 10), m: parseInt(mo, 10), d: Number((parts.find((x) => x.type === 'day') || {}).value), leap: /bis|윤/.test(mo) });
  }
  return (lunarYears[y] = out);
}
/** 음력 m월 d일 → 그 양력 해 안의 날짜들 (윤달은 빼고, 30일이 없는 작은 달이면 29일) */
function lunarToSolar(y, m, d) {
  const days = lunarDays(y);
  if (!days) return [];
  const res = [];
  for (let i = 0; i < days.length - 1; i++) {
    const x = days[i];
    if (x.leap || x.m !== m) continue;
    if (x.d === d || (d === 30 && x.d === 29 && days[i + 1].d === 1)) res.push(x.date);
  }
  return res;
}
/** 공유용 설치 링크: https, 정상 호스트, 아이디·비번·공백 없음, 500자 이하 */
function okInstallUrl(u) {
  u = String(u || '');
  if (!u || u.length > 500 || /[\s\u0000-\u001f\\]/.test(u)) return false;
  try {
    const x = new URL(u);
    // 서버 okInstallUrl_ 와 같은 기준: 소문자 https:// 로 시작, 점이 겹치지 않는 정상 호스트
    return /^https:\/\//.test(u) && x.protocol === 'https:' && /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(x.hostname) && !x.username && !x.password;
  } catch (e) {
    return false;
  }
}
function birthMonth(v) {
  const m = normDate(v).match(/^\d{4}-(\d{2})-\d{2}$/) || String(v || '').match(/(\d{1,2})[-./](\d{1,2})$/);
  return m ? Number(m[1]) : 0;
}
function birthMD(v) {
  const d = normDate(v);
  const m = d.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[1])}/${Number(m[2])}` : String(v || '');
}
function birthDot(v) {
  const d = normDate(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.replace(/-/g, '.') : String(v || '');
}
function partGroups() {
  const parts = settings().parts;
  const out = parts.map((part) => ({ part, list: state.data.classes.filter((c) => c.dept === part) })).filter((g) => g.list.length);
  const rest = state.data.classes.filter((c) => !parts.includes(c.dept || ''));
  if (rest.length) out.push({ part: out.length ? '부 미지정' : '반', list: rest });
  return out;
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const num = (v) => (v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : 0);
const ruleNum = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? 1 : Number(v));
const LS = {
  get(k, def) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? def : JSON.parse(v);
    } catch (e) {
      return def;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (e) {
      // 저장 공간이 차면 사진 보관분부터 비우고 한 번 더 시도 (출석 기록이 우선)
      try {
        localStorage.removeItem('ss_photos');
        localStorage.setItem(k, JSON.stringify(v));
        return true;
      } catch (e2) {
        console.warn('저장 공간 오류', e2);
        return false;
      }
    }
  },
};
const ATT_LABEL = { O: '출석', L: '출석', X: '결석', '': '미체크' };
const ATT_SHORT = { O: 'O', L: 'O', X: 'X', '': '·' };
const ATT_NEXT = { '': 'O', O: 'X', L: 'X', X: 'O' };
const NOTICE_CATS = ['공지', '행사·일정', '기도제목'];
const NOTICE_ROLES = ['전도사', '부장집사(1부)', '부장집사(2부)', '총무(1부)', '총무(2부)', '회계'];
const canNotice = () => isAdmin() || NOTICE_ROLES.includes(me().role);

function sundaysOf(year, month) {
  const out = [];
  const d = new Date(year, month - 1, 1);
  while (d.getDay() !== 0) d.setDate(d.getDate() + 1);
  while (d.getMonth() === month - 1) {
    out.push(ymd(d));
    d.setDate(d.getDate() + 7);
  }
  return out;
}
function thisSunday() {
  // 오늘이 주일이면 오늘, 아니면 지난 주일
  const d = new Date();
  d.setDate(d.getDate() - d.getDay());
  return ymd(d);
}

/* ───────────── 상태 ───────────── */
const startSunday = thisSunday();
const state = {
  cfg: Object.assign({ url: '', token: '', me: null, name: '' }, LS.get('ss_cfg', {})),
  data: null,
  pending: LS.get('ss_pending', {}), // 저장 대기 중인 출석 기록 (key → record)
  ui: {
    tab: 'home',
    year: Number(startSunday.slice(0, 4)),
    month: Number(startSunday.slice(5, 7)),
    date: '',
    classId: LS.get('ss_class', ''),
    talentPeriod: String(Number(startSunday.slice(5, 7))),
    noticeCat: '',
  },
  syncing: false,
  lastSync: LS.get('ss_lastSync', 0),
  lastError: '',
};

function emptyData() {
  return { settings: {}, members: [], classes: [], students: [], records: {}, notices: [], spends: [], requests: [], events: [], year: state.ui.year };
}
// 저장된 주소가 없으면 앱에 넣어 둔 교회 서버 주소를 씀
if (!state.cfg.url) state.cfg.url = (window.APP_CONFIG || {}).apiUrl || '';
state.data = LS.get('ss_data', null) || emptyData();
if (!state.data.records || Array.isArray(state.data.records)) state.data.records = {};

const PLAY_URL = 'https://play.google.com/store/apps/details?id=kr.church.sundayschool';
/** 설정이 비었을 때 쓰는 설치 링크: config.js 의 드라이브 링크, 없으면 플레이스토어 */
const DEF_INSTALL = okInstallUrl((window.APP_CONFIG || {}).installUrl) ? window.APP_CONFIG.installUrl : PLAY_URL;
/** 설정이 비었을 때 쓰는 그림 설명서 링크 (없으면 초대 메시지에서 뺌) */
const DEF_MANUAL = okInstallUrl((window.APP_CONFIG || {}).manualUrl) ? window.APP_CONFIG.manualUrl : '';
function settings() {
  const s = state.data.settings || {};
  return {
    churchName: s.churchName || '송내사랑의교회',
    deptName: s.deptName || '',
    parts: [...new Set(String(s.parts || '1부,2부').split(',').map((x) => x.trim()).filter(Boolean))],
    rules: { attend: ruleNum(s.rule_attend), late: ruleNum(s.rule_late), qt: ruleNum(s.rule_qt) },
    installUrl: okInstallUrl(s.installUrl) ? String(s.installUrl) : DEF_INSTALL,
    manualUrl: okInstallUrl(s.manualUrl) ? String(s.manualUrl) : DEF_MANUAL,
  };
}
function saveLocal() {
  // 저장 대기 기록을 먼저 저장 (가장 중요)
  if (!LS.set('ss_pending', state.pending)) toast('폰 저장 공간이 부족합니다. 인터넷에 연결해 저장해 주세요.');
  LS.set('ss_data', state.data);
}
/** 로그아웃·탈퇴·서버 변경 시 폰에 남은 개인정보·사진·대기열을 모두 지운다 */
function clearLocal() {
  sessionGen++;
  state.data = emptyData();
  state.pending = {};
  Object.keys(PHOTO_CACHE).forEach((k) => delete PHOTO_CACHE[k]);
  ['ss_data', 'ss_pending', 'ss_photos', 'ss_seenAt', 'ss_popupShown', 'ss_lastSync'].forEach((k) => localStorage.removeItem(k));
  state.lastSync = 0;
  state.recentSaved = {};
  clearCalCache();
}

/* ───────────── 서버 통신 ───────────── */
const DEMO = () => state.cfg.url === 'demo';
let sessionGen = 0; // 연결을 바꾸면 증가 — 이전 연결의 늦은 응답은 버린다
const canSync = () => !!(state.cfg.url && state.cfg.token);

async function api(action, payload = {}) {
  if (DEMO()) return demoApi(action, payload);
  if (!state.cfg.url) throw new Error('서버 주소가 없습니다. ⚙ 관리에서 연결하세요.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  const sentToken = state.cfg.token;
  const sentUrl = state.cfg.url;
  const sentGen = sessionGen;
  let res;
  let j;
  try {
    try {
      res = await fetch(sentUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action, token: sentToken, cv: (window.APP_CONFIG || {}).version || '' }, payload)),
        signal: ctrl.signal,
        redirect: 'follow',
      });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? '서버 응답이 너무 느립니다.' : '인터넷 연결을 확인하세요.');
    }
    if (!res.ok) throw new Error(`구글 서버 오류(${res.status}). 잠시 후 다시 시도하세요.`);
    let text;
    try {
      text = await res.text();
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? '서버 응답이 너무 느립니다.' : '인터넷 연결을 확인하세요.');
    }
    try {
      j = JSON.parse(text);
    } catch (e) {
      throw new Error(/<html/i.test(text) ? '서버가 로그인 화면을 돌려줬습니다. 배포 권한을 [모든 사용자]로 했는지 확인하세요.' : '서버 주소가 올바르지 않습니다.');
    }
  } finally {
    clearTimeout(timer);
  }
  if (!j.ok) {
    // 탈퇴·비밀번호 변경 등으로 접속키가 무효 → 로그인 화면으로
    // (보낸 뒤 이미 새로 로그인했거나 비밀번호를 바꿨다면 옛 응답은 무시)
    const same = () => sentToken && sentToken === state.cfg.token && sentUrl === state.cfg.url && sentGen === sessionGen;
    if (j.code === 'AUTH' && same() && !['login', 'signup'].includes(action)) setTimeout(() => same() && authExpired(j.error), 0);
    throw new Error(j.error || '서버 오류');
  }
  return j;
}

/** 서버에서 전체 데이터를 다시 받는다. 성공하면 true */
let pulling = null;
let pullAgain = false;
function pull(silent) {
  if (pulling) {
    pullAgain = true;
    return pulling;
  }
  pulling = (async () => {
    let ok = false;
    do {
      pullAgain = false;
      ok = await pullOnce(silent);
    } while (pullAgain);
    return ok;
  })().finally(() => {
    pulling = null;
  });
  return pulling;
}
async function pullOnce(silent) {
  state.syncing = true;
  renderSync();
  const year = state.ui.loadYear || state.ui.year;
  const gen = sessionGen;
  try {
    if (!(await flush(true))) throw new Error(state.lastError || '저장 대기 기록을 보내지 못했습니다.');
    const startedAt = Date.now();
    const j = await api('load', { year });
    if (gen !== sessionGen) return false;
    if (year !== (state.ui.loadYear || state.ui.year)) return false; // 그사이 연도를 바꿈
    const records = {};
    (j.records || []).forEach((r) => {
      records[`${r.date}|${r.sid}`] = normRec(r);
    });
    // 불러오는 동안 저장이 끝난 칸(응답에 아직 반영 안 됐을 수 있음)과
    // 아직 서버에 못 보낸 칸은 내 것이 우선
    Object.keys(state.recentSaved || {}).forEach((k) => {
      const x = state.recentSaved[k];
      if (x.t < Date.now() - 120000) delete state.recentSaved[k];
      else if (x.t >= startedAt && String(x.p.date).startsWith(String(year))) records[k] = Object.assign(records[k] || normRec(x.p), stripMeta(x.p));
    });
    Object.values(state.pending).forEach((p) => {
      if (String(p.date).startsWith(String(year))) records[p.key] = Object.assign(records[p.key] || normRec(p), stripMeta(p));
    });
    if (j.me) {
      state.cfg.me = j.me;
      state.cfg.name = j.me.name;
      LS.set('ss_cfg', state.cfg);
    }
    state.data = {
      settings: j.settings || {},
      members: j.members || [],
      classes: sortBy(j.classes || [], 'order', 'name'),
      students: sortBy(j.students || [], 'order', 'name'),
      records,
      notices: j.notices || [],
      spends: (j.spends || []).filter((x) => String(x.date).startsWith(String(year))),
      requests: j.requests || [],
      events: j.events || [],
      year,
    };
    if (year !== state.ui.year) applyYear(year);
    clearCalCache(); // 다른 분이 고친 다른 해 일정도 다음에 달력을 열 때 새로 받게
    // 달력이 열려 있으면 최신 내용으로 다시 그림 (비운 캐시와 화면이 어긋나지 않게)
    setTimeout(() => {
      if ($('#modal:not([hidden]) .cal')) openEvents(state.ui.calM, state.ui.calDay);
    }, 0);
    state.lastSync = Date.now();
    state.lastError = '';
    LS.set('ss_lastSync', state.lastSync);
    saveLocal();
    if (!silent) toast('최신 내용으로 새로고침했습니다.');
    setTimeout(ensurePhotos, 0);
    return true;
  } catch (e) {
    state.lastError = e.message;
    if (!silent) toast(e.message);
    return false;
  } finally {
    state.syncing = false;
    // 관리 화면에서 입력 중이면 입력칸이 지워지지 않게 다시 그리지 않는다
    const typing = state.ui.tab === 'admin' && /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
    if (typing) renderSync();
    else render();
    checkImportantNotice();
  }
}
function stripMeta(p) {
  const o = Object.assign({}, p);
  delete o.key;
  delete o.fts;
  delete o.ifEmpty;
  return o;
}
/** 화면의 연도를 바꾸고 월·주일을 그 연도에 맞춘다 */
function applyYear(year) {
  const ts = thisSunday();
  state.ui.year = year;
  state.ui.date = '';
  state.ui.month = Number(ts.slice(0, 4)) === year ? Number(ts.slice(5, 7)) : 1;
  state.ui.talentPeriod = String(state.ui.month);
}

let flushTimer = null;
function scheduleFlush() {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => flush(), 1200);
  renderSync();
}
let flushing = null;
/**
 * 저장 대기 중인 출석 기록(바뀐 칸만)을 서버로 보낸다.
 * 보내는 사이 새로 체크한 것까지 모두 보낼 때까지 반복. 성공하면 true.
 */
function flush(quiet) {
  if (flushing) return flushing;
  if (!Object.keys(state.pending).length) return Promise.resolve(true);
  const gen = sessionGen;
  flushing = (async () => {
    try {
      let guard = 0;
      while (Object.keys(state.pending).length && guard++ < 20) {
        // 보내는 동안 다시 고친 기록은 지우지 않도록 사본으로 비교
        const sent = Object.values(state.pending).map((r) => Object.assign({}, r));
        for (let i = 0; i < sent.length; i += 100) {
          const chunk = sent.slice(i, i + 100);
          const res = await api('saveRecords', { records: chunk });
          if (gen !== sessionGen) return false;
          state.recentSaved = state.recentSaved || {};
          chunk.forEach((r) => {
            state.recentSaved[r.key] = { t: Date.now(), p: r };
            const cur = state.pending[r.key];
            if (cur && JSON.stringify(cur) === JSON.stringify(r)) delete state.pending[r.key];
          });
          // 다른 선생님이 먼저 고친 칸 → 서버의 실제 값을 화면에 반영 (그 뒤 내가 다시 고친 칸은 제외)
          (res.conflicts || []).forEach((c) => {
            const cur = state.pending[c.key];
            if (cur && c.f in cur) return;
            const rec = state.data.records[c.key];
            if (rec) rec[c.f] = c.f === 'qt' ? (num(c.v) > 0 ? 1 : 0) : c.f === 'bonus' ? num(c.v) : c.f === 'att' && c.v === 'L' ? 'O' : c.v || '';
            if (state.recentSaved[c.key]) delete state.recentSaved[c.key];
          });
          if (res.conflicts && res.conflicts.length) {
            toast(`다른 선생님이 먼저 입력한 ${res.conflicts.length}칸은 그 기록을 유지했습니다.`);
            setTimeout(render, 0);
          }
          saveLocal();
        }
      }
      state.lastError = '';
      return !Object.keys(state.pending).length;
    } catch (e) {
      state.lastError = e.message;
      if (/달란트를 줄 수 있습니다/.test(e.message)) {
        // 권한이 없는 보너스 달란트는 대기열에서 빼고 다시 보냄 (나머지 출석은 살림)
        // 지금 권한으로 줄 수 없는 아이 것만 빼고, 그런 게 없으면(내 정보가 아직 옛것) 모두 뺀다
        const all = Object.values(state.pending).filter((p) => 'bonus' in p);
        const denied = all.filter((p) => !canGrant(state.data.students.find((s) => s.id === p.sid)));
        (denied.length ? denied : all).forEach((p) => {
          delete p.bonus;
          if (p.fts) delete p.fts.bonus;
        });
        saveLocal();
        toast(e.message);
        setTimeout(() => pull(true), 0);
        return false;
      }
      if (!quiet) toast('저장 실패 — 인터넷이 연결되면 자동으로 다시 보냅니다.');
      return false;
    } finally {
      flushing = null;
      renderSync();
    }
  })();
  return flushing;
}

function sortBy(arr, ...keys) {
  return arr.slice().sort((a, b) => {
    for (const k of keys) {
      const x = a[k];
      const y = b[k];
      if (typeof x === 'number' || typeof y === 'number') {
        if (num(x) !== num(y)) return num(x) - num(y);
      } else if (String(x || '') !== String(y || '')) return String(x || '').localeCompare(String(y || ''), 'ko');
    }
    return 0;
  });
}
function normRec(r) {
  return {
    key: `${r.date}|${r.sid}`,
    date: r.date,
    sid: r.sid,
    att: r.att === 'L' ? 'O' : ['O', 'X'].includes(r.att) ? r.att : '', // 예전 '지각'은 출석으로
    qt: num(r.qt) > 0 ? 1 : 0,
    award: r.award || '',
    bonus: num(r.bonus),
    memo: r.memo || '',
  };
}
function getRec(date, sid) {
  return state.data.records[`${date}|${sid}`] || normRec({ date, sid });
}
function setRec(date, sid, patch, opt = {}) {
  const p = Object.assign({}, patch);
  if ('qt' in p) p.qt = num(p.qt) > 0 ? 1 : 0; // 큐티는 한 주 단위 체크
  if ('bonus' in p) p.bonus = num(p.bonus);
  const before = getRec(date, sid);
  Object.keys(p).forEach((k) => {
    if (before[k] === p[k]) delete p[k]; // 값이 그대로면 보내지 않음
  });
  if (!Object.keys(p).length) return before;
  const r = Object.assign({}, before, p);
  state.data.records[r.key] = r;
  // 다른 선생님이 고친 칸을 덮어쓰지 않도록, 내가 바꾼 칸만 보낸다
  const prevP = state.pending[r.key] || { key: r.key, date, sid };
  const ts = new Date().toISOString();
  const fts = Object.assign({}, prevP.fts);
  Object.keys(p).forEach((k) => (fts[k] = ts));
  state.pending[r.key] = Object.assign({}, prevP, p, { fts }, opt.ifEmpty ? { ifEmpty: true } : {});
  if (!opt.batch) {
    saveLocal();
    scheduleFlush();
  }
  return r;
}

/** 성공하면 다시 불러오는 일반 저장 */
async function mutate(action, payload, okMsg) {
  try {
    await api(action, payload);
    if (action === 'saveEvents' || action === 'deleteEvent') clearCalCache();
    if (okMsg) toast(okMsg);
    if (!(await pull(true))) toast(`${okMsg || '저장했습니다.'} 다만 최신 내용을 못 불러왔습니다. ⟳ 로 새로고침하세요.`);
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  }
}

/* ───────────── 계산 ───────────── */
function recTalent(r, rules) {
  let t = 0;
  if (r.att === 'O') t += rules.attend;
  else if (r.att === 'L') t += rules.late;
  t += num(r.qt) * rules.qt + num(r.bonus);
  return round2(t);
}
/** 반 선택값: '' 전체, 'd:1부' 부 전체, 그 밖은 반 ID */
function inFilter(s, f) {
  if (!f) return true;
  if (String(f).startsWith('d:')) return (classById(s.classId)?.dept || '') === f.slice(2);
  return s.classId === f;
}
function filterName(f) {
  if (!f) return '전체 반';
  if (String(f).startsWith('d:')) return f.slice(2) + ' 전체';
  return classById(f)?.name || '';
}
function activeStudents(classId) {
  return state.data.students.filter((s) => s.active !== 'N' && inFilter(s, classId));
}
/** 달란트 결산 대상: 재적 학생 + 올해 기록이 있는 비재적 학생 */
function talentStudents(classId) {
  const used = new Set();
  Object.values(state.data.records).forEach((r) => {
    if (String(r.date).startsWith(String(state.ui.year)) && (r.att || r.qt || r.bonus)) used.add(r.sid);
  });
  state.data.spends.forEach((x) => String(x.date).startsWith(String(state.ui.year)) && used.add(x.sid));
  return state.data.students.filter((s) => (s.active !== 'N' || used.has(s.id)) && inFilter(s, classId));
}
function classById(id) {
  return state.data.classes.find((c) => c.id === id);
}
function studentById(id) {
  return state.data.students.find((s) => s.id === id);
}
/** 반별로 묶기 (반 미지정 학생은 '반 미정') */
function partOrder(c) {
  const i = settings().parts.indexOf((c && c.dept) || '');
  return i < 0 ? 99 : i;
}
function sortedClasses() {
  return state.data.classes.slice().sort((a, b) => partOrder(a) - partOrder(b));
}
function groupByClass(students) {
  const groups = sortedClasses().map((c) => ({ cls: c, list: students.filter((s) => s.classId === c.id) }));
  const known = new Set(state.data.classes.map((c) => c.id));
  const orphan = students.filter((s) => !known.has(s.classId));
  if (orphan.length) groups.push({ cls: { id: '', name: '반 미정' }, list: orphan });
  return groups.filter((g) => g.list.length);
}
function talentSummary(sid, months) {
  const rules = settings().rules;
  const s = { att: 0, late: 0, absent: 0, qt: 0, bonus: 0, earned: 0, earnedAll: 0, spent: 0, spentAll: 0 };
  const lastMonth = Math.max(...months);
  Object.values(state.data.records).forEach((r) => {
    if (r.sid !== sid || !String(r.date).startsWith(String(state.ui.year))) return;
    const m = Number(r.date.slice(5, 7));
    const t = recTalent(r, rules);
    if (m <= lastMonth) s.earnedAll += t;
    if (!months.includes(m)) return;
    if (r.att === 'O') s.att++;
    else if (r.att === 'L') s.late++;
    else if (r.att === 'X') s.absent++;
    s.qt += num(r.qt);
    s.bonus += num(r.bonus);
    s.earned += t;
  });
  state.data.spends.forEach((sp) => {
    if (sp.sid !== sid || !String(sp.date).startsWith(String(state.ui.year))) return;
    const m = Number(String(sp.date).slice(5, 7));
    if (m <= lastMonth) s.spentAll += num(sp.amount);
    if (months.includes(m)) s.spent += num(sp.amount);
  });
  ['earned', 'earnedAll', 'spent', 'spentAll', 'bonus'].forEach((k) => (s[k] = round2(s[k])));
  s.balance = round2(s.earnedAll - s.spentAll);
  return s;
}

/* ───────────── 화면 공통 ───────────── */
const view = () => $('#view');

function render() {
  const needSetup = !state.cfg.url || !state.cfg.token;
  document.body.classList.toggle('no-chrome', needSetup);
  if (needSetup) {
    renderSetup();
    return twemojify(view());
  }
  $('#tb-church').textContent = [settings().churchName, settings().deptName].filter(Boolean).join(' ') + (state.ui.year !== Number(thisSunday().slice(0, 4)) ? ` [${state.ui.year}년]` : '');
  if (!validFilter(state.ui.classId)) {
    state.ui.classId = ''; // 없어진 반·부가 저장돼 있으면 전체로
    LS.set('ss_class', '');
  }
  $$('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.ui.tab));
  renderSync();
  renderBadge();
  const fn = { home: renderHome, check: renderCheck, sheet: renderSheet, talent: renderTalent, notice: renderNotice, staff: renderStaff, admin: renderAdmin }[state.ui.tab];
  (fn || renderHome)();
  twemojify(view());
  $$('.chips').forEach((box) => {
    const on = box.querySelector('.chip.on');
    if (on) box.scrollLeft = on.offsetLeft - box.offsetLeft - box.clientWidth / 2 + on.clientWidth / 2;
  });
}

function renderSync() {
  const el = $('#tb-sync');
  if (!el) return;
  const n = Object.keys(state.pending).length;
  let txt;
  let warn = false;
  if (DEMO()) txt = '체험 모드 (폰에만 저장)';
  else if (state.syncing) txt = '불러오는 중…';
  else if (n) {
    txt = `저장 대기 ${n}건${state.lastError ? ' · ' + state.lastError : ''}`;
    warn = !!state.lastError;
  } else if (state.lastError) {
    txt = state.lastError;
    warn = true;
  } else if (state.lastSync) {
    const d = new Date(state.lastSync);
    txt = `${state.cfg.name} ${title()} · ${pad(d.getHours())}:${pad(d.getMinutes())} 동기화`;
  } else txt = `${state.cfg.name} ${title()}`;
  el.textContent = txt;
  el.classList.toggle('warn', warn);
}

function unseenNotices() {
  const seen = LS.get('ss_seenAt', '');
  return state.data.notices.filter((n) => String(n.at) > seen && (n.authorId ? n.authorId !== me().id : n.author !== state.cfg.name));
}
function renderBadge() {
  const b = $('#notice-badge');
  const n = unseenNotices().length;
  b.hidden = !n;
  b.textContent = n > 9 ? '9+' : n;
  const pb = $('#member-badge');
  const pn = isAdmin() ? pendingMembers().length : 0;
  pb.hidden = !pn;
  pb.textContent = pn;
}
function checkImportantNotice() {
  if (state.ui.tab === 'notice' || !$('#modal').hidden) return;
  const shown = LS.get('ss_popupShown', []);
  const imp = unseenNotices().filter((n) => n.pin === 'Y' && !shown.includes(n.id));
  if (!imp.length) return;
  const n = imp[0];
  LS.set('ss_popupShown', shown.concat([n.id]).slice(-100));
  openModal(`
    <h3>📢 중요 공지</h3>
    <div class="card notice pin">
      <div class="meta"><span class="tag t-${esc(n.cat)}">${esc(n.cat || '공지')}</span>${esc(n.author)} · ${esc(fmtAt(n.at))}</div>
      <h4>${esc(n.title)}</h4>
      <div class="body">${esc(n.body)}</div>
    </div>
    ${imp.length > 1 ? `<p class="muted">중요 공지가 ${imp.length - 1}개 더 있습니다.</p>` : ''}
    <div class="actions"><button class="btn sub" data-act="close">닫기</button><button class="btn" data-act="tab" data-tab="notice">공지 보러 가기</button></div>`);
}

function fmtAt(at) {
  const d = new Date(at);
  if (isNaN(d)) return '';
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}
/* ───────────── 그림 (Twemoji, CC-BY 4.0) ───────────── */
const TW = {
  '✝': '271d', '⛪': '26ea', '🐑': '1f411', '⭐': '2b50', '🌈': '1f308', '🕊': '1f54a', '📖': '1f4d6', '❤': '2764',
  '🎁': '1f381', '🎈': '1f388', '☀': '2600', '☁': '2601', '🌷': '1f337', '🌱': '1f331', '🙏': '1f64f', '🏆': '1f3c6',
  '📅': '1f4c5', '📢': '1f4e2', '👥': '1f465', '🪙': '1fa99', '🏠': '1f3e0', '✅': '2705', '📊': '1f4ca', '⚙': '2699',
  '🐣': '1f423', '🎂': '1f382', '🧒': '1f9d2', '📷': '1f4f7', '🖼': '1f5bc',
};
const TW_RE = new RegExp('(' + Object.keys(TW).join('|') + ')\uFE0F?', 'gu');
const TW_TEST = new RegExp('(' + Object.keys(TW).join('|') + ')', 'u');
const tw = (e, cls = 'tw') => `<img class="${cls}" src="img/tw/${TW[e]}.svg" alt="${e}" draggable="false" />`;
/** 화면 글자 속 이모지를 귀여운 그림(SVG)으로 바꾼다 (입력칸·선택칸 안은 그대로) */
function twemojify(root) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && n.parentElement.closest('textarea,input,select,option,script,style,.no-tw') ? NodeFilter.FILTER_REJECT : TW_TEST.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((n) => {
    TW_RE.lastIndex = 0;
    const span = document.createElement('span');
    span.innerHTML = esc(n.nodeValue).replace(TW_RE, (m, e) => tw(e));
    n.replaceWith(...span.childNodes);
  });
}

function openModal(html) {
  if (modalCloseHook) {
    const hook = modalCloseHook;
    modalCloseHook = null;
    hook();
  }
  const m = $('#modal');
  m.innerHTML = `<div class="sheet" role="dialog">${html}</div>`;
  m.hidden = false;
  twemojify(m);
}
let modalCloseHook = null;
function closeModal() {
  const hook = modalCloseHook;
  modalCloseHook = null;
  if (hook) hook();
  const m = $('#modal');
  m.hidden = true;
  m.innerHTML = '';
}
function confirmBox(msg, okLabel = '확인') {
  return new Promise((resolve) => {
    openModal(`<h3>확인</h3><p>${esc(msg)}</p>
      <div class="actions"><button class="btn sub" id="cf-no">취소</button><button class="btn danger" id="cf-yes">${esc(okLabel)}</button></div>`);
    let answer = false;
    modalCloseHook = () => resolve(answer);
    $('#cf-no').onclick = () => closeModal();
    $('#cf-yes').onclick = () => {
      answer = true;
      closeModal();
    };
  });
}

function validFilter(f) {
  if (!f) return true;
  if (String(f).startsWith('d:')) return state.data.classes.some((c) => c.dept === f.slice(2) && settings().parts.includes(c.dept));
  return !!classById(f);
}
function classSelect(id, allLabel = '전체 반') {
  if (!validFilter(state.ui.classId)) {
    state.ui.classId = '';
    LS.set('ss_class', '');
  }
  const cur = state.ui.classId;
  const opt = (c) => `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>${esc(c.name)}</option>`;
  const parts = settings().parts.filter((d) => state.data.classes.some((c) => c.dept === d));
  const rest = state.data.classes.filter((c) => !parts.includes(c.dept || ''));
  return `<select class="sel" id="${id}">
    <option value="">${allLabel}</option>
    ${parts
      .map(
        (d) => `<optgroup label="${esc(d)}"><option value="d:${esc(d)}" ${cur === 'd:' + d ? 'selected' : ''}>${esc(d)} 전체</option>${state.data.classes.filter((c) => c.dept === d).map(opt).join('')}</optgroup>`
      )
      .join('')}
    ${rest.length ? (parts.length ? `<optgroup label="부 미지정">${rest.map(opt).join('')}</optgroup>` : rest.map(opt).join('')) : ''}
  </select>`;
}
function monthChips(act, cur, extra = '') {
  let h = '<div class="months">';
  for (let m = 1; m <= 12; m++) {
    const isNow = state.ui.year === now().getFullYear() && m === now().getMonth() + 1;
    h += `<button class="chip ${String(m) === String(cur) ? 'on' : ''} ${isNow ? 'today' : ''} ${monthHasEvent(m) ? 'ev' : ''}" data-act="${act}" data-v="${m}">${m}월</button>`;
  }
  return h + '</div>' + (extra ? `<div class="chips">${extra}</div>` : '');
}

/* ───────────── 사진 ───────────── */
const PHOTO_CACHE = LS.get('ss_photos', {}); // 'm_회원ID' / 's_학생ID' → { v, d }
const photoKey = (kind, id) => (kind === 'member' ? 'm_' : 's_') + id;
const SAFE_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** 사진 동그라미 (없으면 이름 첫 글자) */
function avatar(kind, obj, size = 40, act = '') {
  const c = obj && obj.photo ? PHOTO_CACHE[photoKey(kind, obj.id)] : null;
  const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px`;
  const a = act ? ` data-act="${act}" data-id="${esc(obj.id)}"` : '';
  if (c && c.v === String(obj.photo) && SAFE_IMG.test(c.d)) return `<img class="av" style="${st}" src="${esc(c.d)}" alt=""${a} />`;
  return `<span class="av ph" style="${st}"${a}>${esc(String((obj && obj.name) || '?').slice(0, 1))}</span>`;
}

/** 서버에서 바뀐 사진만 받아 폰에 보관 */
let photoBusy = false;
let photoAgain = false;
async function ensurePhotos() {
  if (photoBusy) {
    photoAgain = true;
    return;
  }
  const gen = sessionGen;
  const want = [];
  const keep = {};
  (state.data.members || []).forEach((m) => m.photo && (keep[photoKey('member', m.id)] = String(m.photo)));
  state.data.students.forEach((s) => s.photo && (keep[photoKey('student', s.id)] = String(s.photo)));
  Object.keys(PHOTO_CACHE).forEach((k) => {
    if (!keep[k]) delete PHOTO_CACHE[k];
  });
  Object.keys(keep).forEach((k) => {
    if (!PHOTO_CACHE[k] || PHOTO_CACHE[k].v !== keep[k]) want.push(k);
  });
  if (!want.length) return LS.set('ss_photos', PHOTO_CACHE);
  photoBusy = true;
  try {
    for (let i = 0; i < want.length; i += 40) {
      const j = await api('photos', { keys: want.slice(i, i + 40) });
      if (gen !== sessionGen) return;
      Object.keys(j.photos || {}).forEach((k) => (PHOTO_CACHE[k] = j.photos[k]));
    }
    LS.set('ss_photos', PHOTO_CACHE);
    const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
    if ($('#modal').hidden && !typing) render();
  } catch (e) {
    console.warn('사진 받기 실패', e);
  } finally {
    photoBusy = false;
    if (photoAgain) {
      photoAgain = false;
      setTimeout(ensurePhotos, 0);
    }
  }
}

/** 사진을 골라 크기·위치를 맞춘 뒤 200×200 정사각형 JPEG 로 만든다 */
/** capture: 'user'(앞 카메라) / 'environment'(뒤 카메라) 면 바로 촬영, 없으면 앨범에서 고르기 */
function pickPhoto(capture) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    if (capture) inp.setAttribute('capture', capture);
    inp.style.display = 'none';
    document.body.appendChild(inp);
    let done = false;
    let timer = 0;
    const cleanup = () => {
      clearTimeout(timer);
      inp.onchange = null;
      inp.remove();
      window.removeEventListener('focus', onFocus);
    };
    const finish = (v) => {
      if (done) return;
      done = true;
      cleanup();
      resolve(v);
    };
    // 갤러리에서 취소하고 돌아오면 정리 (사진을 고른 경우 change 가 늦게 와도 기다릴 수 있게 넉넉히)
    const onFocus = () => {
      clearTimeout(timer);
      timer = setTimeout(() => !done && !(inp.files && inp.files.length) && finish(null), 4000);
    };
    inp.addEventListener('cancel', () => finish(null));
    window.addEventListener('focus', onFocus);
    inp.onchange = () => {
      if (done) return;
      const f = inp.files && inp.files[0];
      if (!f) return finish(null);
      done = true;
      cleanup();
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = async () => {
        URL.revokeObjectURL(url);
        if (!img.naturalWidth || !img.naturalHeight) {
          toast('사진을 읽을 수 없습니다.');
          return resolve(null);
        }
        try {
          resolve(await cropPhoto(img)); // 크기·위치 맞추기 (취소하면 null)
        } catch (e) {
          closeCrops();
          toast('사진을 처리하지 못했습니다. 다른 사진으로 해 보세요.');
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        toast('사진을 읽을 수 없습니다.');
        resolve(null);
      };
      img.src = url;
    };
    inp.click();
  });
}
/** 열려 있는 사진 맞추기 창을 모두 취소로 닫는다 */
function closeCrops() {
  $$('.crop-ov [data-c=no]').forEach((b) => b.click());
}
/** 사진 크기·위치 맞추기: 끌어서 옮기고, 두 손가락 또는 막대로 확대, 90° 회전. 결과는 200×200 JPEG (취소하면 null) */
function cropPhoto(img) {
  closeCrops();
  return new Promise((resolve, reject) => {
    // 큰 카메라 사진은 먼저 줄여서 부드럽게 움직이게
    const MAXSRC = 1600;
    let src = document.createElement('canvas');
    const k0 = Math.min(1, MAXSRC / Math.max(img.width, img.height));
    src.width = Math.max(1, Math.round(img.width * k0));
    src.height = Math.max(1, Math.round(img.height * k0));
    const sg = src.getContext('2d');
    if (!sg) return reject(new Error('canvas'));
    sg.drawImage(img, 0, 0, src.width, src.height);

    const ov = document.createElement('div');
    ov.className = 'crop-ov';
    ov.innerHTML = `<div class="crop-box">
      <h3>사진 맞추기</h3>
      <p class="muted" style="margin:0 0 8px">손가락으로 끌어서 위치를, 두 손가락이나 아래 막대로 크기를 맞추세요. 동그라미 안이 사진이 됩니다.</p>
      <div class="crop-view"><canvas width="560" height="560"></canvas><div class="crop-mask"></div></div>
      <div class="row" style="margin:12px 0 4px;gap:10px"><b>－</b><input type="range" class="crop-zoom grow" min="1" max="4" step="0.01" value="1" /><b>＋</b></div>
      <div class="actions"><button class="btn sub" data-c="rot">↻ 돌리기</button><span class="grow"></span><button class="btn sub" data-c="no">취소</button><button class="btn" data-c="ok">이 사진 쓰기</button></div>
    </div>`;
    document.body.appendChild(ov);
    const cv = ov.querySelector('canvas');
    const g = cv.getContext('2d');
    if (!g) {
      ov.remove();
      return reject(new Error('canvas'));
    }
    const zoomEl = ov.querySelector('.crop-zoom');
    const V = cv.width; // 미리보기 좌표 (화면에는 CSS 로 줄여서 보임)
    let base = 1; // 동그라미를 꽉 채우는 최소 배율
    let z = 1; // 추가 확대 (1~4배)
    let cx = 0; // 사진 중심이 화면 중심에서 벗어난 거리 (미리보기 좌표)
    let cy = 0;
    const fit = () => {
      base = Math.max(V / src.width, V / src.height);
      z = 1;
      cx = cy = 0;
      zoomEl.value = '1';
    };
    const clamp = () => {
      const mx = Math.max(0, (src.width * base * z - V) / 2);
      const my = Math.max(0, (src.height * base * z - V) / 2);
      cx = Math.max(-mx, Math.min(mx, cx));
      cy = Math.max(-my, Math.min(my, cy));
    };
    const draw = (ctx, size) => {
      const k = size / V;
      const sc = base * z * k;
      const w = src.width * sc;
      const h = src.height * sc;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size, size);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, size / 2 + cx * k - w / 2, size / 2 + cy * k - h / 2, w, h);
    };
    const paint = () => {
      clamp();
      draw(g, V);
    };
    const setZoom = (nz) => {
      nz = Math.max(1, Math.min(4, nz));
      cx *= nz / z;
      cy *= nz / z;
      z = nz;
    };
    fit();
    paint();

    // 끌기 · 두 손가락 확대
    const pts = new Map();
    let last = null;
    const k = () => V / (cv.getBoundingClientRect().width || V); // 화면 px → 미리보기 좌표
    const pinch = () => {
      const [a, b] = [...pts.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try {
        cv.setPointerCapture(e.pointerId);
      } catch (_) {}
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last = pts.size >= 2 ? pinch() : { x: e.clientX, y: e.clientY };
    });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !last) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const kk = k();
      if (pts.size >= 2) {
        const p = pinch();
        if (last.d) setZoom(z * (p.d / last.d));
        cx += (p.x - last.x) * kk;
        cy += (p.y - last.y) * kk;
        zoomEl.value = String(z);
        last = p;
      } else {
        cx += (e.clientX - last.x) * kk;
        cy += (e.clientY - last.y) * kk;
        last = { x: e.clientX, y: e.clientY };
      }
      paint();
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      const rest = [...pts.values()][0];
      last = pts.size >= 2 ? pinch() : rest ? { x: rest.x, y: rest.y } : null;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('lostpointercapture', up);
    // PC 에서는 마우스 휠로 확대
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        setZoom(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
        zoomEl.value = String(z);
        paint();
      },
      { passive: false }
    );
    zoomEl.oninput = () => {
      setZoom(Number(zoomEl.value) || 1);
      paint();
    };
    const close = (v) => {
      ov.remove();
      src.width = src.height = 0; // 큰 그림 메모리 바로 비우기
      cv.width = cv.height = 0;
      resolve(v);
    };
    ov.querySelector('[data-c=no]').onclick = () => close(null);
    ov.querySelector('[data-c=rot]').onclick = () => {
      const r = document.createElement('canvas');
      r.width = src.height;
      r.height = src.width;
      const rg = r.getContext('2d');
      rg.translate(r.width, 0);
      rg.rotate(Math.PI / 2);
      rg.drawImage(src, 0, 0);
      src.width = src.height = 0;
      src = r;
      fit();
      paint();
    };
    ov.querySelector('[data-c=ok]').onclick = () => {
      const S = 200;
      const out = document.createElement('canvas');
      out.width = out.height = S;
      draw(out.getContext('2d'), S);
      let q = 0.85;
      let d = out.toDataURL('image/jpeg', q);
      while (d.length > 40000 && q > 0.35) {
        q -= 0.1;
        d = out.toDataURL('image/jpeg', q);
      }
      out.width = out.height = 0;
      close(d);
    };
  });
}
/** 모달 안 사진 고르기 칸: 고른 사진은 holder.data 에 담긴다 (null=그대로, ''=삭제) */
function photoField(kind, obj, holder) {
  const box = $('#ph-box');
  const show = () => {
    if (holder.data) box.innerHTML = `<img class="av" style="width:96px;height:96px" src="${esc(holder.data)}" alt="" />`;
    else if (holder.data === '') box.innerHTML = avatar(kind, { id: obj.id, name: obj.name }, 96);
    else box.innerHTML = avatar(kind, obj, 96);
  };
  show();
  let busy = false;
  const take = async (capture) => {
    if (busy) return; // 연타 방지
    busy = true;
    try {
      const d = await pickPhoto(capture);
      if (d) {
        holder.data = d;
        show();
      }
    } finally {
      busy = false;
    }
  };
  // 선생님 본인은 앞 카메라(셀카), 아이는 뒤 카메라로 바로 촬영
  $('#ph-cam').onclick = () => take(kind === 'member' ? 'user' : 'environment');
  $('#ph-pick').onclick = () => take('');
  $('#ph-del').onclick = () => {
    holder.data = '';
    show();
  };
}
const PHOTO_FIELD_HTML = `<div class="row" style="margin-bottom:12px"><div id="ph-box"></div>
  <div class="grow"><div class="row wrap" style="gap:6px"><button type="button" class="btn small" id="ph-cam">📷 바로 찍기</button><button type="button" class="btn small sub" id="ph-pick">🖼️ 앨범</button><button type="button" class="btn small sub" id="ph-del">빼기</button></div>
  <div class="muted" style="margin-top:4px">사진은 작게 줄여 구글 시트에 저장되고, 빠른 표시를 위해 선생님 폰에도 임시 보관됩니다(로그아웃하면 지워짐).</div></div></div>`;

/* ───────────── 첫 화면: 서버 · 로그인 · 회원가입 ───────────── */
const ROLES = ['전도사', '부장집사(1부)', '부장집사(2부)', '총무(1부)', '총무(2부)', '회계', '교사'];
/** 교사를 겸할 수 있는 직분 (체크하면 담당 반을 맡음) */
const TEACH_ROLES = ['부장집사(1부)', '부장집사(2부)', '총무(1부)', '총무(2부)', '회계'];
/** 한 분만 맡는 직분 — 승인된 분이 있으면 가입·변경 목록에서 뺌 */
const SOLO_ROLES = ['전도사', '부장집사(1부)', '부장집사(2부)', '총무(1부)', '총무(2부)', '회계'];
/** 이 직분을 이미 맡은 다른 승인 회원 */
const soloHolder = (role, exceptId) => (SOLO_ROLES.includes(role) ? okMembers().find((x) => x.role === role && x.id !== exceptId) : null);
/** 가입 화면: 서버에 이미 정해진 직분을 물어 목록에서 뺌 (옛 서버면 그대로 둠) */
async function loadSignupRoles() {
  let url;
  try {
    url = readServerField();
  } catch (e) {
    return;
  }
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'roles', cv: (window.APP_CONFIG || {}).version || '' }), redirect: 'follow' });
    const j = JSON.parse(await r.text());
    const sel = $('#sg-role');
    if (!j.ok || !Array.isArray(j.taken) || !sel) return;
    [...sel.options].forEach((o) => j.taken.includes(o.value) && o.remove());
    if (!sel.value) sel.value = '교사';
    sel.onchange && sel.onchange();
  } catch (e) {
    /* 목록을 못 받아도 가입은 가능 (서버가 한 번 더 확인) */
  }
}
/** 반을 맡는 선생님인가: 교사, 또는 교사 겸직으로 체크된 부장·총무·회계 */
const teaches = (m) => !!m && ((m.role || '교사') === '교사' || (TEACH_ROLES.includes(m.role) && m.teach === 'Y'));
const teachTag = (m) => (m && m.role !== '교사' && teaches(m) ? ' <span class="tag">교사 겸직</span>' : '');
/** 직분·교사 겸직 체크·담당 반 칸 연동 (prefix: sg 가입 / ma 관리) */
function bindTeachFields(px) {
  const role = $('#' + px + '-role');
  if (!role) return;
  const sync = () => {
    const can = TEACH_ROLES.includes(role.value);
    const tw = $('#' + px + '-teachw');
    if (tw) tw.style.display = can ? '' : 'none';
    const cw = $('#' + px + '-classw');
    if (cw) cw.style.display = role.value === '교사' || (can && $('#' + px + '-teach').checked) ? '' : 'none';
  };
  role.onchange = sync;
  const t = $('#' + px + '-teach');
  if (t) t.onchange = sync;
  sync();
}
const teachBox = (px, on) =>
  `<label class="row" id="${px}-teachw" style="margin:-4px 0 12px"><input type="checkbox" id="${px}-teach" ${on ? 'checked' : ''} style="width:22px;height:22px" /><span>교사도 함께 맡음 (담당 반 출석·달란트)</span></label>`;
const GRADES = ['3세', '4세', '5세', '6세', '7세', '1학년', '2학년', '3학년', '4학년', '5학년', '6학년', '중1', '중2', '중3', '고1', '고2', '고3'];
const me = () => state.cfg.me || {};
/** 호칭: 전도사님·부장집사님·총무님·회계님·선생님 */
const title = () => (me().role && me().role !== '교사' ? me().role.replace(/\(.*\)/, '') + '님' : '선생님');
const isAdmin = () => me().admin === 'Y'; // 서버(체험 모드는 demoApi)가 직분으로 계산한 값
const validUrl = (u) => /^https:\/\/script\.google(usercontent)?\.com\//.test(u);

/* ───────────── 글꼴 (폰마다 따로 · 다른 선생님에게 영향 없음) ───────────── */
const FONTS = [
  { v: 'jua', label: '주아체' },
  { v: 'pre', label: '프리텐다드' },
  { v: 'cookie', label: '쿠키런' },
];
function applyFont(v) {
  const f = FONTS.some((x) => x.v === v) ? v : 'jua';
  const h = document.documentElement;
  h.classList.remove('f-pre', 'f-cookie');
  if (f !== 'jua') h.classList.add('f-' + f);
  return f;
}
applyFont.cur = applyFont(LS.get('ss_font', 'jua'));

/* ───────────── 사용 안내 카드 (전도사·부장·총무·회계·선생님) ───────────── */
const GUIDE = [
  { c: '#FF9F43', e: '📖', who: '모든 선생님', t: '주일학교 출석부<br/>한눈에 보기', li: ['<b>앱 설치</b> — 카톡·문자로 받은 링크', '<b>회원가입</b> — 직분을 골라 신청', '<b>관리자 승인</b> — 승인되면 로그인', '<b>반·학생 등록</b> — 처음 한 번 (관리자)', '<b>매주 출석</b> — 주일마다 체크'], tip: '◀ ▶ 를 누르거나 옆으로 밀어서 넘겨 보세요.' },
  { c: '#5DB8F0', e: '📲', who: '모든 선생님', t: '① 앱 설치', li: ['관리자가 보낸 <b>카톡·문자 링크</b>를 엽니다', '<b>다운로드</b> → 받은 파일을 눌러 <b>설치</b>', '"출처를 알 수 없는 앱" 을 물으면 <b>허용</b>', '설치 후 <b>주일학교 출석부</b> 앱을 엽니다'], tip: '플레이스토어에 올라가면 스토어에서 바로 설치할 수 있습니다.' },
  { c: '#34B36B', e: '✍️', who: '모든 선생님', t: '② 회원가입', li: ['첫 화면 <b>[처음이에요 — 회원가입]</b>', '사진(선택)·성함·<b>직분</b>·생일(양력/음력) 입력', '<b>연락처</b>가 로그인 아이디입니다', '비밀번호(4자 이상) → <b>[가입 신청]</b>', '관리자가 승인하면 로그인할 수 있어요'] },
  { c: '#A66CFF', e: '🏷️', who: '전도사·부장·총무·회계', t: '직분 고르기', li: ['<b>전도사·부장집사(1부·2부)·총무(1부·2부)·회계</b>는 한 분씩만 있습니다', '이미 등록된 직분은 목록에 <b>보이지 않아요</b>', '부장·총무·회계가 반도 맡으면 <b>[교사도 함께 맡음]</b> 체크', '그 밖의 선생님은 <b>교사</b>를 고릅니다'], tip: '직분이 잘못됐으면 관리자가 승인할 때 바꿀 수 있습니다.' },
  { c: '#FF6B6B', e: '✅', who: '관리자', t: '③ 가입 승인', li: ['관리자는 <b>전도사·부장집사(1부·2부)·총무(1부·2부)</b> (직분으로 자동)', '홈의 <b>"가입 승인 대기"</b> 또는 교사 탭 맨 위', '<b>[승인]</b> → 직분·교사 겸직·<b>담당 반</b> 확인 → 승인', '회계·교사는 관리자가 아닙니다 (따로 지정 없음)'], tip: '비밀번호를 잊은 선생님은 ⚙ 관리 → 비밀번호 초기화로 도와주세요.' },
  { c: '#FF8FB1', e: '🏫', who: '관리자', t: '④ 처음 한 번 설정', li: ['오른쪽 위 <b>⚙</b> → <b>기본 설정</b> (교회·부서·부·달란트 규칙)', '<b>반 관리 → [반 추가]</b>', '<b>학생 명부 → [+ 학생 추가]</b> 또는 [여러 명 한번에]', '⚙ → <b>카카오톡 / 문자로 선생님 초대</b>'] },
  { c: '#FF9F43', e: '🙋', who: '모든 선생님', t: '⑤ 매주 출석 체크', li: ['<b>출석체크</b> 탭 → 주일 날짜 → 반 고르기', '<b>출석</b> 버튼: 누를 때마다 출석 ↔ 결석', '이번 주 <b>큐티</b>를 했으면 체크', '다 왔으면 <b>[미체크 → 모두 출석]</b>', '누르는 즉시 <b>자동 저장</b>, 인터넷이 끊겨도 나중에 올라가요'], tip: '아이 옆 [달란트] 버튼을 누르면 특새·보너스 달란트·메모를 적을 수 있어요.' },
  { c: '#E0A800', e: '🪙', who: '모든 선생님', t: '달란트', li: ['출석·큐티 달란트는 <b>자동 계산</b>', '보너스: 출석체크에서 아이 옆 <b>[달란트]</b> 버튼', '쓴 달란트: <b>달란트 탭 → 아이 이름 → 사용 기록 추가</b>', '담당 반이 아니면 <b>🙏 달란트 요청</b> → 전도사·부장·총무님이 처리'] },
  { c: '#5DB8F0', e: '📢', who: '모든 선생님', t: '공지 · 일정 · 생일', li: ['<b>공지</b> 탭: 모두 읽기 · 쓰기는 전도사·부장·총무·회계', '<b>일정</b>: 홈 "다가오는 일정" → 달력 → [+ 일정 추가]', '일정 입력은 관리자(전도사·부장·총무)', '선생님 <b>생일</b>은 홈·달력에, 아이 생일은 홈·출석체크에 자동으로 떠요'] },
  { c: '#7A5CFF', e: '⛪', who: '직분별 역할', t: '전도사님', li: ['<b>모든 반</b> 아이의 출석·달란트·정보 관리', '공지 쓰기 · <b>일정</b> 입력', '선생님들의 <b>달란트 요청</b> 받아 처리', '<b>관리자</b>: 가입 승인·반·설정 관리'], tip: '담당 반 없이 부서 전체를 돌봅니다.' },
  { c: '#34B36B', e: '🤝', who: '직분별 역할', t: '부장집사님 (1부 · 2부)', li: ['<b>모든 반</b> 아이의 출석·달란트·정보 관리', '공지 쓰기 · <b>일정</b> 입력', '<b>달란트 요청</b> 받아 처리', '<b>관리자</b>: 가입 승인·반·설정 관리', '반을 맡으면 <b>교사 겸직</b> → 그 반 담당 선생님으로 표시'] },
  { c: '#FF9F43', e: '📋', who: '직분별 역할', t: '총무님 (1부 · 2부)', li: ['<b>모든 반</b> 아이의 출석·달란트·정보 관리', '공지 쓰기 · <b>일정</b> 입력', '<b>달란트 요청</b> 받아 처리', '<b>관리자</b>: 가입 승인·반·설정 관리', '반을 맡으면 <b>교사 겸직</b> 체크'] },
  { c: '#E0A800', e: '🧾', who: '직분별 역할', t: '회계님', li: ['달란트 <b>사용 기록</b>을 모두 고치고 지울 수 있어요 (정산)', '공지 쓰기', '출석부·달란트 표로 반별 현황 확인', '반을 맡으면 <b>교사 겸직</b> → 그 반 보너스·아이 정보', '<span class="muted">다른 반 보너스는 달란트 요청으로</span>'] },
  { c: '#5DB8F0', e: '✏️', who: '직분별 역할', t: '선생님 (교사)', li: ['출석·큐티 체크 (모든 반 가능)', '<b>담당 반</b> 아이: 보너스 달란트·정보 수정·학생 추가', '달란트 <b>사용 기록</b> 입력 (내가 쓴 것만 수정)', '다른 반 아이는 <b>🙏 달란트 요청</b>', '공지·일정·생일 보기'], tip: '담당 반은 관리자가 정해 줍니다.' },
  { c: '#FF8FB1', e: '💡', who: '모든 선생님', t: '알아 두면 좋아요', li: ['글꼴: ⚙ → 내 계정 → <b>주아체·프리텐다드·쿠키런</b>', '폰을 바꾸면 같은 연락처·비밀번호로 로그인', '비밀번호를 잊으면 <b>관리자</b>에게 초기화 부탁', '화면이 이상하면 위쪽 <b>↻ 새로고침</b>'], tip: '궁금한 점은 전도사님·부장집사님·총무님께 물어보세요 🙏' },
];
function guideCardHtml(i) {
  const g = GUIDE[i];
  return `<div class="guide-card" id="guide-card" style="--gc:${g.c}">
    <div class="g-top"><span class="g-no">${i + 1} / ${GUIDE.length}</span><span class="g-who">${g.who}</span></div>
    <div class="g-emoji">${g.e}</div><h2>${g.t}</h2>
    <ul>${g.li.map((x, k) => `<li data-n="${k + 1}">${x}</li>`).join('')}</ul>
    ${g.tip ? `<div class="g-tip">💬 ${g.tip}</div>` : ''}</div>`;
}
function openGuide(i = 0) {
  i = Math.max(0, Math.min(GUIDE.length - 1, Number(i) || 0));
  openModal(`${guideCardHtml(i)}
    <div class="guide-nav"><button class="btn sub" data-act="guide" data-v="${i - 1}" ${i ? '' : 'disabled'}>◀</button>
      <div class="dots">${GUIDE.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <button class="btn sub" data-act="guide" data-v="${i + 1}" ${i < GUIDE.length - 1 ? '' : 'disabled'}>▶</button></div>
    <div class="actions"><button class="btn" data-act="close">닫기</button></div>`);
  const card = $('#guide-card');
  let x0 = null;
  card.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
  card.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 50) openGuide(i + (dx < 0 ? 1 : -1));
  });
}

function renderSetup() {
  const c = state.cfg;
  const mode = state.ui.setupMode || (LS.get('ss_lastPhone', '') ? 'login' : 'signup');
  const defSrv = !!(window.APP_CONFIG || {}).apiUrl && c.url === (window.APP_CONFIG || {}).apiUrl;
  const serverCard = `
    <div class="card">
      <h3>① 서버 연결</h3>
      <label class="field"><span>서버 주소 (담당자에게 받은 주소 또는 연결 문자열)</span>
        <textarea id="su-url" style="min-height:52px" placeholder="https://script.google.com/macros/s/…/exec 또는 SSAPP1:…">${esc(state.ui.setupUrl || (c.url === 'demo' ? '' : c.url))}</textarea></label>
    </div>`;
  let body;
  if (mode === 'pending') {
    body = `<div class="card" style="text-align:center">
      <div style="font-size:44px">⏳</div><h3>가입 신청이 접수되었습니다</h3>
      <p>관리자(전도사님·부장집사님·총무님)가 승인하면 로그인할 수 있습니다.</p>
      <button class="btn block" data-act="setupMode" data-v="login">로그인 화면으로</button></div>`;
  } else if (mode === 'signup') {
    body = `<div class="card">
      <h3>② 회원가입 <small class="muted">관리자 승인 후 사용</small></h3>
      <button class="btn sub block" style="margin-bottom:10px" data-act="setupMode" data-v="login">이미 가입한 선생님은 여기서 로그인</button>
      ${PHOTO_FIELD_HTML}
      <label class="field"><span>성함</span><input id="sg-name" placeholder="예: 김은혜" /></label>
      <label class="field"><span>직분</span><select id="sg-role">${ROLES.map((r) => `<option ${r === '교사' ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      ${teachBox('sg', false)}
      ${birthField('sg', '')}
      <label class="field"><span>연락처 (로그인 아이디)</span><input id="sg-phone" type="tel" placeholder="010-0000-0000" /></label>
      <label class="field"><span>비밀번호 (4자 이상)</span><input id="sg-pw" type="password" /></label>
      <label class="field"><span>비밀번호 확인</span><input id="sg-pw2" type="password" /></label>
      ${PRIVACY_AGREE_HTML}
      <button class="btn block" data-act="doSignup">가입 신청</button>
      <p class="muted" style="text-align:center">이미 가입했나요? <a href="#" data-act="setupMode" data-v="login">로그인</a></p></div>`;
  } else {
    body = `<div class="card">
      <h3>② 로그인</h3>
      <label class="field"><span>연락처</span><input id="lg-phone" type="tel" value="${esc(LS.get('ss_lastPhone', ''))}" placeholder="010-0000-0000" /></label>
      <label class="field"><span>비밀번호</span><input id="lg-pw" type="password" /></label>
      <button class="btn block" data-act="doLogin">로그인</button>
      <button class="btn sub block" style="margin-top:8px" data-act="setupMode" data-v="signup">처음이에요 — 회원가입</button>
      <p class="muted">비밀번호를 잊었으면 관리자에게 초기화를 부탁하세요.</p></div>`;
  }
  view().innerHTML = `
  <div class="setup">
    <div class="scene">
      <img class="s-sun" src="img/tw/2600.svg" alt="" /><img class="s-c1" src="img/tw/2601.svg" alt="" /><img class="s-c2" src="img/tw/2601.svg" alt="" />
      <img class="s-rain" src="img/tw/1f308.svg" alt="" /><img class="s-dove" src="img/tw/1f54a.svg" alt="" />
      <img class="s-church" src="img/tw/26ea.svg" alt="" /><img class="s-sheep" src="img/tw/1f411.svg" alt="" /><img class="s-sheep2" src="img/tw/1f411.svg" alt="" />
      <img class="s-t1" src="img/tw/1f337.svg" alt="" /><img class="s-t2" src="img/tw/1f331.svg" alt="" /><img class="s-t3" src="img/tw/1f337.svg" alt="" />
      <div class="grass"></div>
    </div>
    <div class="app-church">송내사랑의교회</div>
    <h1 class="app-title">주일학교 출석부</h1>
    <p class="muted" style="text-align:center">선생님들이 함께 쓰는 출석·큐티·달란트 관리 ❤</p>
    ${state.authMsg ? `<div class="card" style="border:2px solid var(--no)">${esc(state.authMsg)}</div>` : ''}
    ${defSrv && !state.ui.showServer ? body.replace(/<h3>② /g, '<h3>') : serverCard + body}
    <button class="btn sub block" data-act="guide" data-v="0" style="margin-bottom:8px">📖 처음이신가요? 사용 안내 보기</button>
    <button class="btn sub block" data-act="setupDemo">서버 없이 체험해 보기 (예시 데이터)</button>
    ${defSrv ? `<p class="muted" style="text-align:center"><a href="#" data-act="setupServer">${state.ui.showServer ? '우리 교회(' + esc(settings().churchName) + ') 서버로 돌아가기' : '다른 교회 서버로 연결 (연결 문자열을 받은 경우)'}</a></p>` : ''}
  </div>`;
  if (mode === 'signup') {
    state.signupPhoto = { data: null };
    photoField('member', { id: '', name: '' }, state.signupPhoto);
    bindTeachFields('sg');
    loadSignupRoles();
  }
}

/** 카톡 초대 메시지 (관리자만) — 개인정보 없이 교회 이름·설치 링크·가입 순서 */
function inviteText() {
  if (!isAdmin() || DEMO()) {
    toast('선생님 초대는 관리자만 할 수 있습니다.');
    return '';
  }
  const st = settings();
  const custom = (window.APP_CONFIG || {}).apiUrl !== state.cfg.url;
  return [
    `🙏 ${[st.churchName, st.deptName].filter(Boolean).join(' ')} 주일학교 출석부에 초대합니다!`,
    '',
    '① 아래 링크에서 「주일학교 출석부」 앱 설치',
    st.installUrl,
    ...(/drive\.google\.com/.test(st.installUrl) ? ['   (오른쪽 위 ⤓ 다운로드 → 파일 열기 → 설치. "출처를 알 수 없는 앱" 허용을 묻으면 허용)'] : []),
    custom
      ? '② 앱 첫 화면 맨 아래 「다른 교회 서버로 연결」을 누르고, 아래 연결 문자열을 붙여넣은 뒤 회원가입'
      : '② 앱을 열면 바로 나오는 회원가입 화면에서 성함·직분·연락처·비밀번호 입력',
    '③ 관리자 승인이 나면 로그인해서 사용',
    ...(st.manualUrl ? ['', '📖 그림 설명서 (빨간 동그라미 ①②③ 순서대로 따라 하시면 돼요)', '· 선생님: 「선생님용」 PDF', '· 전도사·부장집사·총무님: 「관리자용」 PDF (가입 승인·반·설정 관리)', st.manualUrl] : []),
    ...(custom ? ['', '연결 문자열:', encodeLink()] : []),
  ].join('\n');
}
/** 설치 링크를 안 넣었으면(플레이스토어 출시 전엔 '항목을 찾을 수 없음') 한 번 확인 */
async function installLinkOk() {
  if (settings().installUrl !== PLAY_URL) return true;
  return confirmBox('앱 설치 링크가 비어 있어 플레이스토어 주소가 들어갑니다. 아직 플레이스토어에 출시 전이면 받는 분이 "항목을 찾을 수 없음"을 보게 됩니다. 그래도 보낼까요? (관리 → 기본 설정 → 앱 설치 링크에 드라이브 APK 링크를 넣으면 해결됩니다)', '그래도 보내기');
}
/** 공유용 서버 주소: 쿼리(?…)·해시(#…)는 빼고 Apps Script 주소만 */
function shareUrl() {
  const u = String(state.cfg.url || '').split(/[?#]/)[0];
  return validUrl(u) ? u : '';
}
function encodeLink() {
  const bytes = new TextEncoder().encode(JSON.stringify({ u: shareUrl() }));
  return 'SSAPP1:' + btoa(String.fromCharCode(...bytes));
}
function decodeLink(s) {
  const m = String(s).trim().match(/SSAPP1:([A-Za-z0-9+/=]+)/);
  if (!m) throw new Error('연결 문자열 형식이 아닙니다.');
  const bin = atob(m[1]);
  const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  return o.u || '';
}
/** 첫 화면의 서버 칸 읽기 (주소 또는 연결 문자열) */
function readServerField() {
  const el = $('#su-url');
  if (!el) return state.cfg.url;
  const v = el.value.trim();
  const url = v.startsWith('SSAPP1:') ? decodeLink(v) : v;
  if (!validUrl(url)) throw new Error('구글 Apps Script 주소(https://script.google.com/…)를 넣으세요.');
  return url;
}
/** 로그인 성공 처리 */
async function loginDone(url, token, meObj) {
  const changed = state.cfg.url !== url || !state.cfg.me || state.cfg.me.id !== meObj.id || LS.get('ss_owner', '') !== meObj.id;
  if (changed) clearLocal();
  state.cfg = { url, token, me: meObj, name: meObj.name };
  state.authMsg = '';
  state.ui.setupUrl = '';
  LS.set('ss_cfg', state.cfg);
  LS.set('ss_owner', meObj.id);
  const hold = LS.get('ss_hold', null);
  if (hold && hold.url === url && hold.owner === meObj.id && hold.pending) {
    Object.keys(hold.pending).forEach((k) => (state.pending[k] = Object.assign({}, hold.pending[k], state.pending[k] || {})));
    saveLocal();
    toast(`보관해 둔 출석 ${Object.keys(hold.pending).length}건을 이어서 저장합니다.`);
  }
  localStorage.removeItem('ss_hold');
  state.ui.tab = 'home';
  if (await pull(true)) toast(`${meObj.name} 선생님, 환영합니다!`);
  else toast('로그인은 됐지만 자료를 못 불러왔습니다. 위 ⟳ 버튼으로 다시 시도하세요.');
}
/** 접속키가 무효가 되면(탈퇴·비밀번호 변경) 로그인 화면으로 */
function authExpired(msg) {
  closeCrops();
  // 저장 안 된 출석 기록은 따로 보관 (같은 사람이 다시 로그인하면 이어서 저장)
  const n = Object.keys(state.pending).length;
  if (n && state.cfg.me) LS.set('ss_hold', { url: state.cfg.url, owner: state.cfg.me.id, pending: state.pending });
  // 탈퇴·비밀번호 변경: 폰에 남은 아이들·선생님 개인정보를 지운다
  clearLocal();
  if (n) msg = `${msg || ''} (저장 안 된 출석 ${n}건은 보관해 두었다가 다시 로그인하면 이어서 저장합니다)`;
  state.cfg = Object.assign({}, state.cfg, { token: '', me: null });
  LS.set('ss_cfg', state.cfg);
  state.authMsg = msg;
  state.ui.setupMode = 'login';
  closeModal();
  render();
}

/* ───────────── 홈 ───────────── */
function renderHome() {
  const date = thisSunday();
  const st = settings();
  const all = activeStudents();
  const groups = groupByClass(all);
  const unseen = unseenNotices();
  const curMonth = now().getMonth() + 1;
  const births = all.filter((s) => birthMonth(s.birth) === curMonth);
  const otherYear = !date.startsWith(String(state.ui.year));
  let checked = 0;
  let present = 0;
  all.forEach((s) => {
    const r = getRec(date, s.id);
    if (r.att) checked++;
    if (r.att === 'O' || r.att === 'L') present++;
  });

  view().innerHTML = `
  <div class="card hero">
    <img class="h-rain" src="img/tw/1f308.svg" alt="" /><img class="h-sheep" src="img/tw/1f411.svg" alt="" /><img class="h-star" src="img/tw/2b50.svg" alt="" />
    <div class="hi">안녕하세요, ${esc(state.cfg.name)} ${esc(title())} 🌱</div>
    ${
      otherYear
        ? `<div class="big">${state.ui.year}년 출석부를 보는 중</div><div style="font-size:14px">이번 주일(${date.slice(0, 4)}년 ${md(date)})은 다른 연도입니다. ⚙ 관리에서 연도를 바꾸세요.</div>`
        : `<div class="big">${md(date)} 주일 출석 ${present} / ${all.length}명</div>
    <div style="font-size:14px">체크 완료 ${checked}명 · 미체크 ${all.length - checked}명</div>`
    }
  </div>

  ${
    unseen.length
      ? `<div class="card" data-act="tab" data-tab="notice" style="border:2px solid var(--no)">📢 <b>새 공지 ${unseen.length}개</b> — ${esc(unseen[0].title)}</div>`
      : ''
  }

  ${
    isAdmin() && pendingMembers().length
      ? `<div class="card" data-act="tab" data-tab="staff" style="border:2px solid var(--main)">🙋 <b>가입 승인 대기 ${pendingMembers().length}명</b> — 눌러서 승인하기</div>`
      : ''
  }
  ${
    !me().photo && !DEMO()
      ? `<div class="card" data-act="meEdit" style="border:2px dashed var(--main)">📷 <b>내 사진을 등록해 주세요</b> — 눌러서 바로 찍기 (본인만 등록·수정할 수 있어요)</div>`
      : ''
  }
  ${
    incomingReqs().length
      ? `<div class="card" data-act="reqBox" style="border:2px solid var(--main)">🙏 <b>달란트 요청 ${incomingReqs().length}건</b> — 눌러서 승인하기</div>`
      : ''
  }
  ${(() => {
    const t = ymd(now());
    const end = ymd(new Date(now().getFullYear(), now().getMonth(), now().getDate() + 45));
    const all = otherYear ? [] : eventsBetween(t, end);
    const up = all.filter((e) => e.kind !== '생일').slice(0, 6);
    const bd = all.filter((e) => e.kind === '생일').slice(0, 8);
    return `<div class="card"><div class="row"><h3 class="grow" style="margin:0">📅 다가오는 일정</h3><button class="btn small sub" data-act="evAll">📅 달력</button></div>
      ${up.length ? up.map((e) => evRow(e, false)).join('') : '<div class="muted" style="margin-top:6px">45일 안에 등록된 일정이 없습니다.</div>'}
      ${bd.length ? `<div class="muted" style="margin-top:6px">🎂 <b style="color:#E53935">생일</b> ${bd.map((e) => `${esc(e.short)} ${md(e.date)}`).join(', ')}</div>` : ''}</div>`;
  })()}
  <div class="card">
    <h3>반별 출석 (${md(date)})</h3>
    ${
      groups.length
        ? groups
            .map((g) => {
              const p = g.list.filter((s) => ['O', 'L'].includes(getRec(date, s.id).att)).length;
              const pct = g.list.length ? Math.round((p / g.list.length) * 100) : 0;
              return `<div class="list-item" data-act="goCheck" data-class="${esc(g.cls.id)}" data-date="${date}">
                <div class="grow"><b>${esc(g.cls.name)}</b> <span class="muted">${esc(classTeachers(g.cls))}</span>
                <div class="bar"><i style="width:${pct}%"></i></div></div>
                <div><b>${p}</b>/${g.list.length}</div></div>`;
            })
            .join('')
        : `<div class="empty">아직 반과 학생이 없습니다.<br/><button class="btn small" data-act="tab" data-tab="admin">⚙ 반·학생 등록하기</button></div>`
    }
  </div>

  ${
    births.length
      ? `<div class="card"><h3>🎂 이번 달 생일 (${curMonth}월)</h3>
      ${births.map((s) => `<div class="list-item"><b class="grow">${esc(s.name)}</b><span class="muted">${esc(classById(s.classId)?.name || '')} · ${esc(s.birth)}</span></div>`).join('')}</div>`
      : ''
  }

  <div class="card">
    <h3>최근 공지</h3>
    ${
      state.data.notices.length
        ? state.data.notices
            .slice(0, 3)
            .map((n) => `<div class="list-item" data-act="tab" data-tab="notice"><span class="tag t-${esc(n.cat)}">${esc(n.cat || '공지')}</span><span class="grow">${esc(n.title)}</span><span class="muted">${esc(fmtAt(n.at))}</span></div>`)
            .join('')
        : '<div class="muted">공지가 없습니다.</div>'
    }
  </div>
  <p class="muted" style="text-align:center">${esc(st.churchName)} · ${state.ui.year}년 · 달란트 규칙: 출석 ${st.rules.attend} / 큐티(주) ${st.rules.qt}</p>`;
}

/* ───────────── 출석 체크 ───────────── */
function ensureDate() {
  const sundays = sundaysOf(state.ui.year, state.ui.month);
  if (!sundays.includes(state.ui.date)) {
    const ts = thisSunday();
    state.ui.date = sundays.includes(ts) ? ts : sundays.filter((d) => d <= ts).pop() || sundays[0];
  }
  return sundays;
}

function renderCheck() {
  const sundays = ensureDate();
  const date = state.ui.date;
  const rules = settings().rules;
  const list = activeStudents(state.ui.classId);
  const ts = thisSunday();
  const groups = groupByClass(list);

  view().innerHTML = `
  ${monthChips('month', state.ui.month)}
  <div class="chips">${sundays
    .map((d) => `<button class="chip ${d === date ? 'on' : ''} ${d === ts ? 'today' : ''}" data-act="date" data-v="${d}">${md(d)} 주일${d === ts ? ' (이번주)' : ''}</button>`)
    .join('')}</div>
  ${(() => {
    const d0 = new Date(date + 'T00:00:00');
    const sat = ymd(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 6));
    const ev = eventsBetween(date, sat);
    return ev.length ? `<div class="week-ev" data-act="evAll">📅 이번 주: ${ev.map((e) => `<b>${evDate(e)}</b> ${esc(e.title)}`).join(' · ')}</div>` : '';
  })()}
  <div class="card">
    <div class="row wrap" style="margin-bottom:8px">${classSelect('ck-class')}
      <span class="grow"></span>
      <button class="btn small sub" data-act="allPresent">미체크 → 모두 출석</button></div>
    <div class="summary" id="ck-summary">${checkSummary(list, date, rules)}</div>
    <p class="muted" style="margin:8px 0 0">출석 버튼을 누를 때마다 출석 ↔ 결석으로 바뀝니다. 큐티는 이번 주에 했으면 눌러 체크하세요.</p>
  </div>
  ${(() => {
    const bm = list.filter((s) => birthMonth(s.birth) === Number(state.ui.month)).sort((a, b) => String(normDate(a.birth)).slice(5).localeCompare(String(normDate(b.birth)).slice(5)));
    return `<div class="card birth-box"><b>🎂 ${state.ui.month}월 생일</b> <span class="muted">(${esc(filterName(state.ui.classId))} ${bm.length}명)</span>${
      bm.length ? `<div class="birth-list">${bm.map((s) => `<span class="birth-chip" data-act="stuProfile" data-id="${esc(s.id)}">${esc(s.name)} <small>${esc(birthMD(s.birth))}</small></span>`).join('')}</div>` : ' <span class="muted">없음</span>'
    }</div>`;
  })()}
  ${
    list.length
      ? groups
          .map(
            (g) => `
    ${groups.length > 1 || !state.ui.classId ? `<h2 class="sec">${g.cls.dept ? `<span class="tag">${esc(g.cls.dept)}</span> ` : ''}${esc(g.cls.name)} <span class="muted">${esc(classTeachers(g.cls))}</span></h2>` : ''}
    <div class="card" style="padding:4px 10px">${g.list.map((s) => stuRow(s, date, rules)).join('')}</div>`
          )
          .join('')
      : '<div class="card empty"><img class="empty-art" src="img/tw/1f411.svg" alt="" /><br/>학생이 없습니다. ⚙ 관리에서 학생을 등록하세요.</div>'
  }`;
  $('#ck-class').onchange = (e) => {
    state.ui.classId = e.target.value;
    LS.set('ss_class', state.ui.classId);
    render();
  };
}

function checkSummary(list, date, rules) {
  const cnt = { O: 0, L: 0, X: 0, '': 0 };
  let qtSum = 0;
  let talSum = 0;
  list.forEach((s) => {
    const r = getRec(date, s.id);
    cnt[r.att]++;
    qtSum += r.qt;
    talSum += recTalent(r, rules);
  });
  return `<span class="pill o">출석 <b>${cnt.O}</b></span>
      <span class="pill x">결석 <b>${cnt.X}</b></span><span class="pill">미체크 <b>${cnt['']}</b></span>
      <span class="pill">큐티 <b>${qtSum}</b></span><span class="pill">달란트 <b>${round2(talSum)}</b></span>`;
}

function stuRow(s, date, rules) {
  const r = getRec(date, s.id);
  const notes = [r.award && `🌅 ${r.award}`, r.bonus && `${r.bonus > 0 ? '+' : ''}${r.bonus}달란트`, r.memo && `📝 ${r.memo}`].filter(Boolean).join(' · ');
  return `<div class="stu" id="stu-${esc(s.id)}">
    <div class="stu-id">${avatar('student', s, 38, 'stuProfile')}
    <div class="name"><b data-act="stuProfile" data-id="${esc(s.id)}">${esc(s.name)}</b>${birthMonth(s.birth) === Number(state.ui.date.slice(5, 7)) ? ' 🎂' : ''} <span class="tal">${recTalent(r, rules) || ''}</span>
      <div class="sub-info">${esc([s.grade, birthDot(s.birth)].filter(Boolean).join(' · '))}</div>
      <div class="note">${esc(notes || s.note || '')}</div></div></div>
    <button class="att ${r.att}" data-act="att" data-sid="${esc(s.id)}">${ATT_LABEL[r.att]}</button>
    <button class="qtw ${r.qt ? 'on' : ''}" data-act="qt" data-sid="${esc(s.id)}">큐티${r.qt ? ' ✔' : ''}</button>
    <button class="more ${r.award || r.memo || r.bonus ? 'has' : ''}" data-act="recDetail" data-sid="${esc(s.id)}">달란트</button>
  </div>`;
}
/** 출석 화면에서 그 학생 줄과 요약 숫자만 다시 그린다 (깜빡임·스크롤 튐 방지) */
function refreshRow(sid) {
  const s = studentById(sid);
  const el = document.getElementById('stu-' + sid);
  const sum = $('#ck-summary');
  if (state.ui.tab !== 'check' || !s || !el || !sum) return render();
  const rules = settings().rules;
  el.outerHTML = stuRow(s, state.ui.date, rules);
  sum.innerHTML = checkSummary(activeStudents(state.ui.classId), state.ui.date, rules);
  twemojify(document.getElementById('stu-' + sid));
}

function openRecDetail(sid, date = state.ui.date) {
  const s = studentById(sid);
  if (!s) return toast('학생 정보를 찾을 수 없습니다. 새로고침 해 보세요.');
  const r = getRec(date, sid);
  openModal(`
    <h3>${esc(s.name)} · ${md(date)} 주일</h3>
    <div class="field"><span>출석</span><div class="seg" id="rd-att">
      ${['O', 'X'].map((a) => `<button data-a="${a}" class="${r.att === a ? 'on' : ''}">${ATT_LABEL[a]}</button>`).join('')}</div></div>
    <label class="row" style="margin-bottom:10px"><input type="checkbox" id="rd-qt" ${r.qt ? 'checked' : ''} style="width:22px;height:22px" /><span>이번 주 큐티 했어요</span></label>
    <label class="row" style="margin-bottom:10px"><input type="checkbox" id="rd-award" ${r.award ? 'checked' : ''} style="width:22px;height:22px" /><span>🌅 특새 참석${r.award && r.award !== '특새' ? ` <small class="muted">(예전 기록: ${esc(r.award)})</small>` : ''}</span></label>
    ${
      canGrant(s)
        ? `<label class="field"><span>보너스 달란트 (특새·전도·기타, 빼려면 −)</span><input id="rd-bonus" type="number" value="${r.bonus}" /></label>
    <div class="chips">${[1, 2, 3, 5, 10, -1, -5].map((n) => `<button class="chip" data-quick-bonus="${n}">${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`).join('')}</div>`
        : `<div class="field"><span>보너스 달란트: <b>${r.bonus}</b></span>
      <div class="muted" style="font-size:13px">담당 반이 아니라 직접 줄 수 없습니다.</div>
      <button class="btn small sub" id="rd-req" style="margin-top:6px">🙏 전도사·부장·총무님께 달란트 요청</button></div>`
    }
    <label class="field"><span>메모 (기도제목·심방·특이사항)</span><textarea id="rd-memo">${esc(r.memo)}</textarea></label>
    <div class="actions"><button class="btn sub" data-act="close">취소</button><button class="btn" id="rd-save">저장</button></div>`);
  let att = r.att;
  $$('#rd-att button').forEach((b) => {
    b.onclick = () => {
      att = b.dataset.a;
      $$('#rd-att button').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  $$('[data-quick-bonus]').forEach((b) => (b.onclick = () => ($('#rd-bonus').value = num($('#rd-bonus').value) + num(b.dataset.quickBonus))));
  if ($('#rd-req')) $('#rd-req').onclick = () => openRequest(sid, date);
  $('#rd-save').onclick = () => {
    const next = { att, qt: $('#rd-qt').checked ? 1 : 0, award: $('#rd-award').checked ? (r.award || '특새') : '', memo: $('#rd-memo').value.trim() };
    if ($('#rd-bonus')) next.bonus = num($('#rd-bonus').value);
    // 다른 선생님이 입력한 칸을 덮어쓰지 않도록 내가 바꾼 칸만 저장
    const patch = {};
    Object.keys(next).forEach((k) => {
      if (next[k] !== r[k]) patch[k] = next[k];
    });
    if (Object.keys(patch).length) setRec(date, sid, patch);
    closeModal();
    if (state.ui.tab === 'check') refreshRow(sid);
    else render();
  };
}

/* ───────────── 월별 출석부 ───────────── */
function renderSheet() {
  const sundays = sundaysOf(state.ui.year, state.ui.month);
  const rules = settings().rules;
  const list = activeStudents(state.ui.classId);
  const groups = groupByClass(list);
  const colCount = sundays.length + 4;
  let rows = '';
  const tot = sundays.map(() => 0);
  groups.forEach((g) => {
    rows += `<tr class="grp"><td colspan="${colCount}">${g.cls.dept ? esc(g.cls.dept) + ' · ' : ''}${esc(g.cls.name)} (${g.list.length}명)</td></tr>`;
    g.list.forEach((s) => {
      let a = 0;
      let q = 0;
      let t = 0;
      const cells = sundays
        .map((d, i) => {
          const r = getRec(d, s.id);
          if (r.att === 'O' || r.att === 'L') {
            a++;
            tot[i]++;
          }
          q += r.qt;
          t += recTalent(r, rules);
          const mark = r.memo ? '*' : '';
          return `<td class="${r.att}" data-act="sheetCell" data-sid="${esc(s.id)}" data-date="${d}">${ATT_SHORT[r.att]}${mark}${r.qt ? '<span class="q">Q</span>' : ''}${r.award ? '<span class="q">특</span>' : ''}</td>`;
        })
        .join('');
      rows += `<tr><td>${esc(s.name)}<br/><small class="muted">${esc([s.grade, birthDot(s.birth)].filter(Boolean).join(' · '))}</small></td>${cells}<td class="num">${a}/${sundays.length}</td><td class="num">${q}</td><td class="num">${round2(t)}</td></tr>`;
    });
  });
  view().innerHTML = `
  ${monthChips('month', state.ui.month)}
  <div class="row" style="margin-bottom:10px">${classSelect('sh-class')}</div>
  <div class="tbl-wrap"><table class="tbl" id="sheet-tbl">
    <thead><tr><th>이름</th>${sundays.map((d) => `<th>${md(d)}</th>`).join('')}<th>출석</th><th>큐티</th><th>달란트</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="${colCount}" class="empty">학생이 없습니다.</td></tr>`}
    ${list.length ? `<tr><td>출석 인원</td>${tot.map((n) => `<td class="num">${n}</td>`).join('')}<td colspan="3"></td></tr>` : ''}</tbody>
  </table></div>
  <p class="muted">O 출석 · X 결석 · Q 큐티 · 특 특새 · * 메모 있음. 칸을 누르면 그 날 기록을 고칠 수 있습니다.</p>`;
  $('#sh-class').onchange = (e) => {
    state.ui.classId = e.target.value;
    LS.set('ss_class', state.ui.classId);
    render();
  };
}

/* ───────────── 달란트 ───────────── */
function periodMonths() {
  const p = state.ui.talentPeriod;
  if (p === 'year') return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  return [Number(p)];
}
function renderTalent() {
  const months = periodMonths();
  const list = talentStudents(state.ui.classId);
  const groups = groupByClass(list);
  let rows = '';
  groups.forEach((g) => {
    rows += `<tr class="grp"><td colspan="7">${g.cls.dept ? esc(g.cls.dept) + ' · ' : ''}${esc(g.cls.name)}</td></tr>`;
    g.list.forEach((s) => {
      const t = talentSummary(s.id, months);
      rows += `<tr class="click" data-act="talentDetail" data-sid="${esc(s.id)}"><td>${esc(s.name)}${s.active === 'N' ? ' <small class="muted">(재적X)</small>' : ''}<br/><small class="muted">${esc([s.grade, birthDot(s.birth)].filter(Boolean).join(' · '))}</small></td><td>${t.att + t.late}</td><td>${t.qt}</td><td>${t.bonus}</td>
        <td class="num">${t.earned}</td><td>${t.spent}</td><td class="num" style="color:var(--main-d)">${t.balance}</td></tr>`;
    });
  });
  const lastM = Math.max(...months);
  view().innerHTML = `
  ${monthChips('talentPeriod', state.ui.talentPeriod, `<button class="chip ${state.ui.talentPeriod === 'year' ? 'on' : ''}" data-act="talentPeriod" data-v="year">${state.ui.year}년 전체</button>`)}
  <div class="row" style="margin-bottom:10px">${classSelect('tl-class')}<span class="grow"></span>
    <button class="btn small" data-act="reqBox">🙏 요청함${incomingReqs().length ? ` <b>(${incomingReqs().length})</b>` : ''}</button></div>
  <div class="tbl-wrap"><table class="tbl" id="talent-tbl">
    <thead><tr><th>이름</th><th>출석</th><th>큐티</th><th>보너스</th><th>획득</th><th>사용</th><th>잔액<br/><small>(~${lastM}월)</small></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" class="empty">학생이 없습니다.</td></tr>'}</tbody></table></div>
  <p class="muted">획득·사용은 선택한 기간, 잔액은 ${state.ui.year}년 1월부터 ${lastM}월까지 누적입니다. 이름을 누르면 달란트 사용(시장·선물 교환)을 기록할 수 있습니다.</p>
  <div class="card"><h3>달란트 규칙</h3>
    <p class="muted" style="margin:0">출석 ${settings().rules.attend} · 큐티(주) ${settings().rules.qt} · 보너스 달란트는 출석체크의 [달란트] 버튼에서 입력 (전도사·부장·총무는 모든 반, 선생님은 담당 반). 규칙 변경은 ⚙ 관리.</p></div>`;
  $('#tl-class').onchange = (e) => {
    state.ui.classId = e.target.value;
    LS.set('ss_class', state.ui.classId);
    render();
  };
}

function openTalentDetail(sid) {
  const s = studentById(sid);
  if (!s) return toast('학생 정보를 찾을 수 없습니다.');
  const sp = state.data.spends.filter((x) => x.sid === sid && String(x.date).startsWith(String(state.ui.year))).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const t = talentSummary(sid, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const spendId = uid(); // 응답이 끊겨 다시 눌러도 같은 기록으로 저장(중복 방지)
  const canEdit = (x) => isAdmin() || me().role === '회계' || (x.byId && x.byId === me().id);
  openModal(`
    <h3>🪙 ${esc(s.name)} 달란트 (${state.ui.year}년)</h3>
    <div class="summary" style="margin-bottom:12px"><span class="pill">총 획득 <b>${t.earnedAll}</b></span><span class="pill">사용 <b>${t.spentAll}</b></span><span class="pill o">잔액 <b>${t.balance}</b></span></div>
    <div class="card"><h3>사용 기록 추가</h3>
      <div class="row"><label class="field grow"><span>날짜</span><input id="sp-date" type="date" min="${state.ui.year}-01-01" max="${state.ui.year}-12-31" value="${ymd(now()).startsWith(String(state.ui.year)) ? ymd(now()) : `${state.ui.year}-12-31`}" /></label>
      <label class="field" style="width:110px"><span>달란트</span><input id="sp-amt" type="number" inputmode="decimal" placeholder="10" /></label></div>
      <label class="field"><span>사유</span><input id="sp-reason" placeholder="예: 달란트 시장, 선물 교환" /></label>
      <button class="btn block" id="sp-add">사용 기록 저장</button></div>
    <h2 class="sec">사용 내역</h2>
    <div class="card">${
      sp.length
        ? sp.map((x) => `<div class="list-item"><span class="grow">${md(x.date)} · ${esc(x.reason || '')}<br/><small class="muted">${esc(x.by || '')}</small></span><b>−${num(x.amount)}</b>
          ${canEdit(x) ? `<button class="btn small danger" data-act="delSpend" data-id="${esc(x.id)}" data-sid="${esc(sid)}">삭제</button>` : ''}</div>`).join('')
        : '<div class="muted">사용 내역이 없습니다.</div>'
    }</div>
    <div class="actions"><button class="btn sub" data-act="close">닫기</button></div>`);
  $('#sp-add').onclick = async () => {
    const amount = num($('#sp-amt').value);
    const date = $('#sp-date').value;
    if (!(amount > 0)) return toast('사용한 달란트 수를 0보다 큰 숫자로 입력하세요.');
    if (!String(date).startsWith(String(state.ui.year))) return toast(`${state.ui.year}년 날짜를 고르세요.`);
    $('#sp-add').disabled = true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return toast('날짜를 올바르게 고르세요.');
    const ok = await mutate('saveSpend', { item: { id: spendId, sid, date, amount, reason: $('#sp-reason').value.trim() } }, '저장했습니다.');
    if (ok) openTalentDetail(sid);
    else $('#sp-add').disabled = false;
  };
}

/* ───────────── 공지 ───────────── */
function renderNotice() {
  const cat = state.ui.noticeCat;
  const seen = LS.get('ss_seenAt', '');
  const list = sortBy(state.data.notices.filter((n) => !cat || n.cat === cat), 'at')
    .reverse()
    .sort((a, b) => (b.pin === 'Y') - (a.pin === 'Y'));
  view().innerHTML = `
  <div class="row" style="margin-bottom:6px">
    <div class="chips grow"><button class="chip ${!cat ? 'on' : ''}" data-act="noticeCat" data-v="">전체</button>
    ${NOTICE_CATS.map((c) => `<button class="chip ${cat === c ? 'on' : ''}" data-act="noticeCat" data-v="${c}">${c}</button>`).join('')}</div>
  </div>
  ${canNotice() ? '<button class="btn block" data-act="noticeEdit" style="margin-bottom:12px">✏ 공지·알림 쓰기</button>' : '<p class="muted" style="margin:0 0 10px">공지는 전도사·부장집사·총무·회계가 씁니다.</p>'}
  ${
    list.length
      ? list
          .map((n) => {
            const target = n.target ? classById(n.target)?.name || '' : '';
            const isNew = String(n.at) > seen && (n.authorId ? n.authorId !== me().id : n.author !== state.cfg.name);
            return `<div class="card notice ${n.pin === 'Y' ? 'pin' : ''}">
        <div class="meta">${isNew ? '<span class="tag new">NEW</span>' : ''}${n.pin === 'Y' ? '<span class="tag new">중요</span>' : ''}<span class="tag t-${esc(n.cat)}">${esc(n.cat || '공지')}</span>${target ? `<span class="tag">${esc(target)}</span>` : ''}${esc(n.author)} · ${esc(fmtAt(n.at))}</div>
        <h4>${esc(n.title)}</h4><div class="body">${esc(n.body)}</div>
        ${
          isAdmin() || (canNotice() && n.authorId && n.authorId === me().id)
            ? `<div class="row" style="justify-content:flex-end;margin-top:8px">
          <button class="btn small sub" data-act="noticeEdit" data-id="${esc(n.id)}">수정</button>
          <button class="btn small danger" data-act="noticeDel" data-id="${esc(n.id)}">삭제</button></div>`
            : ''
        }</div>`;
          })
          .join('')
      : '<div class="card empty">공지가 없습니다.</div>'
  }`;
  // 공지 탭을 열면 읽음 처리
  const maxAt = state.data.notices.reduce((m, n) => (String(n.at) > m ? String(n.at) : m), seen);
  if (maxAt !== seen) {
    LS.set('ss_seenAt', maxAt);
    setTimeout(renderBadge, 1500);
  }
}

function openNoticeEdit(id) {
  const n = state.data.notices.find((x) => x.id === id) || { id: '', cat: '공지', target: '', title: '', body: '', pin: '' };
  openModal(`
    <h3>${id ? '공지 수정' : '공지·알림 쓰기'}</h3>
    <label class="field"><span>분류</span><select id="nt-cat">${NOTICE_CATS.map((c) => `<option ${c === n.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label class="field"><span>대상</span><select id="nt-target"><option value="">전체 선생님</option>
      ${state.data.classes.map((c) => `<option value="${esc(c.id)}" ${c.id === n.target ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label class="field"><span>제목</span><input id="nt-title" value="${esc(n.title)}" /></label>
    <label class="field"><span>내용</span><textarea id="nt-body" style="min-height:140px">${esc(n.body)}</textarea></label>
    <label class="row" style="margin-bottom:6px"><input type="checkbox" id="nt-pin" ${n.pin === 'Y' ? 'checked' : ''} style="width:22px;height:22px" />
      <span>중요 공지 (맨 위 고정 + 앱 열 때 팝업)</span></label>
    <div class="actions"><button class="btn sub" data-act="close">취소</button><button class="btn" id="nt-save">등록</button></div>`);
  $('#nt-save').onclick = async () => {
    const title = $('#nt-title').value.trim();
    if (!title) return toast('제목을 입력하세요.');
    $('#nt-save').disabled = true;
    const ok = await mutate(
      'saveNotice',
      {
        item: { id: n.id || uid(), cat: $('#nt-cat').value, target: $('#nt-target').value, title, body: $('#nt-body').value.trim(), pin: $('#nt-pin').checked ? 'Y' : '' },
      },
      '공지를 올렸습니다.'
    );
    if (ok) closeModal();
    else $('#nt-save').disabled = false;
  };
}

/* ───────────── 관리 ───────────── */
/* ───────────── 섬기는 사람들 (교역자·임원·교사) ───────────── */
/* ───────────── 달란트 권한 · 요청 ───────────── */
const LEADER_ROLES = ['전도사', '부장집사(1부)', '부장집사(2부)', '총무(1부)', '총무(2부)'];
const isLeader = () => isAdmin() || LEADER_ROLES.includes(me().role);
/** 달란트 부여: 전도사·부장·총무(·관리자)는 모든 반, 선생님은 담당 반 (한 반 선생님 여러 명 모두 가능) */
const canGrant = (s) => isLeader() || (!!s && !!me().classId && s.classId === me().classId);
const leaders = () => okMembers().filter((m) => LEADER_ROLES.includes(m.role));
const reqs = () => state.data.requests || [];
const incomingReqs = () => reqs().filter((r) => r.toId === me().id && r.status === 'wait');
/** 반 담당 선생님 이름: 회원의 담당 반 지정 기준 (여러 명), 없으면 반에 적어 둔 이름 */
function classTeachers(cls) {
  if (!cls || !cls.id) return '';
  const names = okMembers().filter((m) => m.classId === cls.id).map((m) => m.name);
  return names.length ? names.join('·') : cls.teacher || '';
}

function openRequest(sid, date) {
  const ls = leaders();
  if (!ls.length) return toast('전도사·부장집사·총무로 승인된 회원이 아직 없습니다.');
  const sundays = [];
  for (let m = 1; m <= 12; m++) sundays.push(...sundaysOf(state.ui.year, m));
  const ts = thisSunday();
  const defDate = date && sundays.includes(date) ? date : sundays.includes(ts) ? ts : sundays.filter((d) => d <= ts).pop() || sundays[0];
  const reqId = uid(); // 응답이 끊겨 다시 보내도 같은 요청
  const groups = groupByClass(activeStudents());
  openModal(`
    <h3>🙏 달란트 부여 요청</h3>
    <p class="muted" style="margin-top:0">권한이 없거나 다른 반 친구에게 달란트를 주고 싶을 때, 전도사님·부장집사님·총무님 중 한 분께 요청합니다.</p>
    <label class="field"><span>학생</span><select id="rq-sid">${groups
      .map((g) => `<optgroup label="${esc(g.cls.name)}">${g.list.map((x) => `<option value="${esc(x.id)}" ${x.id === sid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`)
      .join('')}</select></label>
    <label class="field"><span>주일</span><select id="rq-date">${sundays.map((d) => `<option value="${d}" ${d === defDate ? 'selected' : ''}>${md(d)} 주일</option>`).join('')}</select></label>
    <label class="field"><span>달란트 (빼려면 −)</span><input id="rq-amt" type="number" inputmode="decimal" value="1" /></label>
    <div class="chips">${[1, 2, 3, 5, 10].map((n) => `<button class="chip" data-quick-req="${n}">+${n}</button>`).join('')}</div>
    <label class="field"><span>사유</span><input id="rq-reason" placeholder="예: 친구 전도, 성경 암송" /></label>
    <label class="field"><span>요청 받는 분</span><select id="rq-to">${ls.map((m) => `<option value="${esc(m.id)}">${esc(m.role)} ${esc(m.name)}</option>`).join('')}</select></label>
    <div class="actions"><button class="btn sub" data-act="close">취소</button><button class="btn" id="rq-send">요청 보내기</button></div>`);
  $$('[data-quick-req]').forEach((b) => (b.onclick = () => ($('#rq-amt').value = b.dataset.quickReq)));
  $('#rq-send').onclick = async (e) => {
    const amount = num($('#rq-amt').value);
    if (!amount) return toast('달란트 수를 입력하세요.');
    e.target.disabled = true;
    const to = memberById($('#rq-to').value);
    const ok = await mutate('saveRequest', { item: { id: reqId, sid: $('#rq-sid').value, date: $('#rq-date').value, amount, reason: $('#rq-reason').value.trim(), toId: $('#rq-to').value } }, `${to ? to.name + ' ' + to.role.replace(/\(.*\)/, '') + '님께' : ''} 요청을 보냈습니다.`);
    if (ok) closeModal();
    else e.target.disabled = false;
  };
}

function reqLine(r, box) {
  const s = studentById(r.sid);
  const st = { wait: '⏳ 대기', ok: '✅ 승인', no: '❌ 거절' }[r.status] || r.status;
  const who = box === 'in' ? `${esc(r.fromName)} 선생님 →` : `→ ${esc(r.toName)}`;
  return `<div class="card req ${esc(r.status)}" style="padding:10px 12px">
    <div class="row"><b class="grow">${esc(s ? s.name : '(삭제된 학생)')} ${num(r.amount) > 0 ? '+' : ''}${num(r.amount)}달란트</b><span class="muted">${esc(st)}</span></div>
    <div class="muted" style="font-size:13px">${md(r.date)} 주일 · ${esc(s ? classById(s.classId)?.name || '' : '')} · ${who}</div>
    ${r.reason ? `<div style="font-size:14px">${esc(r.reason)}</div>` : ''}
    ${r.status !== 'wait' && r.doneBy ? `<div class="muted" style="font-size:12px">처리: ${esc(r.doneBy)}${r.answer ? ' · ' + esc(r.answer) : ''}</div>` : ''}
    ${
      r.status === 'wait' && box === 'in'
        ? `<div class="actions" style="margin-top:6px"><button class="btn small danger" data-act="reqAnswer" data-id="${esc(r.id)}" data-v="0">거절</button><button class="btn small" data-act="reqAnswer" data-id="${esc(r.id)}" data-v="1">승인 (달란트 주기)</button></div>`
        : ''
    }
    ${r.status === 'wait' && box === 'out' ? `<div class="actions" style="margin-top:6px"><button class="btn small sub" data-act="reqCancel" data-id="${esc(r.id)}">요청 취소</button></div>` : ''}
  </div>`;
}
function openRequests() {
  const inc = reqs().filter((r) => r.toId === me().id || (isAdmin() && r.fromId !== me().id && r.toId !== me().id));
  const out = reqs().filter((r) => r.fromId === me().id);
  const order = (a, b) => (a.status === 'wait') - (b.status === 'wait') || String(b.at).localeCompare(String(a.at));
  inc.sort(order).reverse();
  out.sort(order).reverse();
  openModal(`
    <h3>🙏 달란트 요청함</h3>
    <button class="btn block" data-act="reqNew" style="margin-bottom:10px">+ 새 요청 보내기</button>
    ${isLeader() || inc.length ? `<h2 class="sec">받은 요청 ${incomingReqs().length ? `<b style="color:var(--no)">${incomingReqs().length}건 대기</b>` : ''}</h2>${inc.length ? inc.map((r) => reqLine(r, r.toId === me().id || isAdmin() ? 'in' : 'view')).join('') : '<div class="muted">받은 요청이 없습니다.</div>'}` : ''}
    <h2 class="sec">보낸 요청</h2>${out.length ? out.map((r) => reqLine(r, 'out')).join('') : '<div class="muted">보낸 요청이 없습니다.</div>'}
    <div class="actions"><button class="btn sub" data-act="close">닫기</button></div>`);
}

/* ───────────── 일정 · 교회력 ───────────── */
/** 부활절 날짜 (그레고리력 계산) */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
function liturgy(y) {
  const E = easter(y);
  const add = (dt, n) => ymd(new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n));
  const xmas = new Date(y, 11, 25);
  const advent = add(xmas, -((xmas.getDay() || 7) + 21)); // 성탄 전 넷째 주일
  return [
    [`${y}-01-06`, '주현절'],
    [add(E, -46), '재의 수요일 (사순절 시작)'],
    [add(E, -7), '종려주일 · 고난주간 시작'],
    [add(E, -2), '성금요일'],
    [add(E, 0), '부활절'],
    [add(E, 49), '성령강림절'],
    [advent, '대림절 첫째 주일'],
    [`${y}-12-25`, '성탄절'],
  ].map(([date, title]) => ({ id: 'auto_' + date + title, date, end: '', title, kind: '교회력', auto: true }));
}
/** 선생님(전도사·부장·총무·회계·교사 등 승인된 회원) 생일 → 그해 자동 일정 */
function birthdayEvents(y) {
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const out = [];
  okMembers().forEach((m) => {
    const b = parseMemberBirth(m.birth);
    if (!b) return;
    const dates = b.lunar ? lunarToSolar(y, b.m, b.d) : [`${y}-${b.m === 2 && b.d === 29 && !leap ? '02-28' : `${pad(b.m)}-${pad(b.d)}`}`];
    const who = m.role && m.role !== '교사' ? m.role.replace(/\(.*\)/, '') + '님' : '선생님';
    dates.forEach((date) =>
      out.push({ id: `bd_${m.id}_${date}`, date, end: '', title: `${m.name} ${who} 생일${b.lunar ? ` (음력 ${b.m}/${b.d})` : ''}`, short: m.name, kind: '생일', auto: true })
    );
  });
  return out;
}
/** 공휴일: 양력은 매년 계산, 음력·대체공휴일은 달력에서 확인한 해만 */
const HOLI_FIXED = [['01-01', '신정'], ['03-01', '삼일절'], ['05-05', '어린이날'], ['06-06', '현충일'], ['08-15', '광복절'], ['10-03', '개천절'], ['10-09', '한글날'], ['12-25', '성탄절']];
const HOLI_YEAR = {
  2027: [['02-06', '설 연휴'], ['02-07', '설날'], ['02-08', '설 연휴'], ['02-09', '대체공휴일'], ['05-01', '노동절'], ['05-03', '대체공휴일'], ['05-13', '부처님오신날'], ['07-17', '제헌절'], ['07-19', '대체공휴일'], ['08-16', '대체공휴일'], ['09-14', '추석 연휴'], ['09-15', '추석'], ['09-16', '추석 연휴'], ['10-04', '대체공휴일'], ['10-11', '대체공휴일'], ['12-27', '대체공휴일']],
};
function holidays(y) {
  const o = {};
  HOLI_FIXED.concat(HOLI_YEAR[y] || []).forEach(([d, n]) => (o[`${y}-${d}`] = n));
  return o;
}
/** 화면 연도 + 다음 해 일부(연말에 다가오는 일정용). withBd=false 면 생일 빼고 */
function allEvents(withBd = true, y = state.ui.year, years = [y, y + 1]) {
  const list = evSource(y).slice();
  const lit = state.data.settings.autoLiturgy !== 'N';
  years.forEach((yy) => {
    if (lit) list.push(...liturgy(yy));
    if (withBd) list.push(...birthdayEvents(yy));
  });
  return list.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.title).localeCompare(String(b.title), 'ko'));
}
/** from~to 와 겹치는 일정 */
function eventsBetween(from, to, withBd = true, y = state.ui.year) {
  // from~to 가 걸친 해만 교회력·생일 계산 (음력 변환을 필요 없는 해까지 하지 않게)
  const y1 = Number(String(from).slice(0, 4));
  const y2 = Number(String(to).slice(0, 4));
  const years = [];
  for (let yy = y1; yy <= y2 && years.length < 3; yy++) years.push(yy);
  return allEvents(withBd, y, years.length ? years : [y, y + 1]).filter((e) => e.date <= to && (e.end || e.date) >= from);
}
/** 공휴일과 이름이 같은 자동 교회력(성탄절 등)은 한 번만 */
function dupHoliday(e) {
  if (!e.auto || e.kind === '생일') return false;
  return holidays(Number(String(e.date).slice(0, 4)))[e.date] === e.title;
}
function evDate(e) {
  return md(e.date) + (e.end && e.end !== e.date ? '~' + md(e.end) : '');
}
function evRow(e, manage) {
  return `<div class="ev-row${e.kind === '생일' ? ' bd' : ''}"><span class="ev-date">${evDate(e)}</span>
    <span class="grow"><span class="ev-kind k-${esc(e.kind)}">${esc(e.kind)}</span>${esc(e.title)}${e.note ? `<br/><small class="muted">${esc(e.note)}</small>` : ''}</span>
    ${manage && !e.auto ? `<button class="btn small sub" data-act="evEdit" data-id="${esc(e.id)}">✎</button>` : ''}</div>`;
}
function monthHasEvent(m) {
  const y = state.ui.year;
  return eventsBetween(`${y}-${pad(m)}-01`, `${y}-${pad(m)}-31`, false).length > 0;
}
/** 달력 기본 월: 보는 해가 올해면 이번 달, 지난해면 12월, 다음 해면 1월 */
function calDefaultMonth() {
  const t = ymd(now());
  const ty = Number(t.slice(0, 4));
  const y = state.ui.year;
  return ty === y ? Number(t.slice(5, 7)) : ty > y ? 12 : 1;
}
function openEvents(month, day) {
  const manage = isLeader();
  if (!state.ui.calY || DEMO()) state.ui.calY = state.ui.year;
  const y = state.ui.calY;
  // 다른 해 일정을 아직 못 받았으면: 달력(공휴일·교회력·생일)은 바로 보여 주고, 일정은 받아지면 다시 그림
  const evLoading = y !== state.ui.year && !calCacheOk(y);
  const evFail = evLoading && calCache.fail[y];
  const seq = ++calSeq; // 가장 마지막에 그린 달력만 다시 그림 (여러 번 넘겨도 한 번만)
  if (evLoading && !evFail)
    prefetchCal(y).then(() => {
      const cal = $('#modal:not([hidden]) .cal');
      if (seq === calSeq && cal && Number(cal.dataset.y) === y && state.ui.calY === y) openEvents(state.ui.calM, state.ui.calDay);
    });
  if (evFail) delete calCache.fail[y]; // 다음에 다시 열면 또 시도
  const t = ymd(now());
  const m = month || state.ui.calM || calDefaultMonth();
  state.ui.calM = m;
  state.ui.calDay = day || '';
  const from = `${y}-${pad(m)}-01`;
  const last = new Date(y, m, 0).getDate();
  const to = `${y}-${pad(m)}-${pad(last)}`;
  const items = eventsBetween(from, to, true, y).filter((e) => !dupHoliday(e));
  const hol = holidays(y);
  const lead = new Date(y, m - 1, 1).getDay();
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  let cells = DOW.map((d, i) => `<div class="dow${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${d}</div>`).join('');
  for (let i = 0; i < lead; i++) cells += '<div class="d out"></div>';
  for (let d = 1; d <= last; d++) {
    const date = `${y}-${pad(m)}-${pad(d)}`;
    const dow = (lead + d - 1) % 7;
    const its = items.filter((e) => e.date <= date && (e.end || e.date) >= date);
    const bds = its.filter((e) => e.kind === '생일');
    const evs = its.filter((e) => e.kind !== '생일');
    const cls = ['d', dow === 0 || hol[date] ? 'sun' : dow === 6 ? 'sat' : '', date === t ? 'today' : '', date === day ? 'sel' : '', bds.length ? 'bday' : ''].filter(Boolean).join(' ');
    // 한 칸에 생일·일정 합쳐 3줄까지 (생일 먼저), 나머지는 +n
    const shown = [...bds, ...evs].slice(0, 3);
    const rest = bds.length + evs.length - shown.length;
    const lines = [
      ...(hol[date] ? [`<div class="h">${esc(hol[date])}</div>`] : []),
      ...shown.map((e) => (e.kind === '생일' ? `<div class="t bd">${esc(e.short)}</div>` : `<div class="t k-${esc(e.kind)}">${esc(e.title)}</div>`)),
      ...(rest > 0 ? [`<div class="mr">+${rest}</div>`] : []),
    ];
    cells += `<div class="${cls}" data-act="calDay" data-m="${m}" data-d="${date}"><div class="n">${d}</div>${lines.join('')}</div>`;
  }
  const pick = day ? items.filter((e) => e.date <= day && (e.end || e.date) >= day) : items;
  // 1월 ◀ / 12월 ▶ 는 그 해 출석부를 불러와서 이어 보기
  const nav = (n, label) => {
    const yy = n < 1 ? y - 1 : n > 12 ? y + 1 : y;
    const mm = n < 1 ? 12 : n > 12 ? 1 : n;
    return `<button class="btn small sub" data-act="calMonth" data-y="${yy}" data-m="${mm}">${label}</button>`;
  };
  const addDate = day || (t.slice(0, 7) === `${y}-${pad(m)}` ? t : from);
  openModal(`
    <div class="row" style="align-items:center;margin-bottom:8px">${nav(m - 1, '◀')}<h3 class="grow" style="margin:0;text-align:center">${y}년 ${m}월</h3>${nav(m + 1, '▶')}</div>
    <div class="cal" data-y="${y}">${cells}</div>
    <div class="cal-legend"><span class="lg bd">🎂 선생님 생일</span><span class="lg k-교회력">교회력</span><span class="lg k-교회">교회</span><span class="lg k-교회학교">교회학교</span><span class="lg hol">공휴일</span></div>
    ${manage ? `<div class="row" style="margin:8px 0"><button class="btn small" data-act="evEdit" data-id="" data-date="${addDate}">+ 일정 추가${day ? ` (${md(day)})` : ''}</button><button class="btn small sub" data-act="evBulk">여러 개 붙여넣기</button></div>` : ''}
    <h2 class="sec" id="cal-list">${day ? `${md(day)} 일정 ${hol[day] ? `<small style="color:var(--no)">${esc(hol[day])}</small>` : ''}` : `${m}월 일정`} ${day ? `<a href="#" data-act="calMonth" data-y="${y}" data-m="${m}" style="font-size:13px">${m}월 전체 보기</a>` : ''}</h2>
    ${evLoading ? `<p class="muted" style="margin:4px 0;font-size:13px">${evFail ? '⚠ 이 해 일정을 불러오지 못했습니다. ◀▶ 로 다시 넘겨 보세요.' : '일정 불러오는 중…'}</p>` : ''}
    ${pick.length || !evLoading ? `<div class="card" style="padding:4px 12px">${pick.length ? pick.map((e) => evRow(e, manage)).join('') : '<div class="muted" style="padding:8px 0">일정이 없습니다.</div>'}</div>` : ''}
    <div class="actions"><button class="btn sub" data-act="close">닫기</button></div>`);
  // 1월·12월이면 옆 해 일정을 미리 받아 둬서 ◀▶ 가 바로 넘어가게
  if (m === 1) prefetchCal(y - 1);
  if (m === 12) prefetchCal(y + 1);
  if (day) {
    const el = $('#cal-list');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}
/** 다른 해의 달로 넘어가기: 그 해 출석부를 불러온 뒤 달력을 다시 연다 */
async function calGo(y, m) {
  if (!okEvYear(y)) return toast(`달력은 ${EV_Y1}~${EV_Y2}년만 볼 수 있습니다.`);
  if (y !== state.ui.year && DEMO()) {
    // 체험 모드는 예전처럼 그 해로 바꿔서 보기
    closeModal();
    await ACTIONS.year({ dataset: { v: y } });
    if (state.ui.year !== y) return;
  }
  state.ui.calY = y;
  if (calCache.fail[y]) delete calCache.fail[y]; // 사용자가 직접 넘기면 실패했던 해도 다시 받아 봄
  openEvents(m);
}
/* 달력용 다른 해 일정: 출석부 전체를 다시 받지 않고 그 해 일정만 받아 둔다 (메모리에만) */
function calCacheOk(y) {
  if (calCache.gen !== sessionGen) {
    calCache.gen = sessionGen;
    clearCalCache();
  }
  return !!calCache.years[y];
}
function evSource(y) {
  if (y === state.ui.year) return state.data.events || [];
  return calCacheOk(y) ? calCache.years[y] : []; // 아직 못 받은 해는 반쪽 일정 대신 빈 목록
}
function clearCalCache() {
  calCache.years = {};
  calCache.wait = {};
  calCache.fail = {};
}
function prefetchCal(y) {
  if (DEMO() || y === state.ui.year) return Promise.resolve(true);
  if (calCacheOk(y)) return Promise.resolve(true);
  if (calCache.wait[y]) return calCache.wait[y];
  const gen = sessionGen;
  const p = api('events', { year: y })
    .then((j) => {
      if (gen !== sessionGen || calCache.wait[y] !== p) return false;
      calCache.years[y] = j.events || [];
      return true;
    })
    .catch((e) => {
      if (gen === sessionGen && calCache.wait[y] === p) calCache.fail[y] = e.message || '연결 오류';
      return false;
    })
    .finally(() => {
      if (calCache.wait[y] === p) delete calCache.wait[y];
    });
  calCache.wait[y] = p;
  return p;
}
function openEventEdit(id, defDate, draft) {
  // 지금 보는 달력의 최신 일정에서만 찾는다 (옛 내용으로 덮어쓰거나, 못 찾아 새 일정으로 중복 저장하지 않게)
  const found = id ? evSource(state.ui.calY || state.ui.year).find((x) => x.id === id) : null;
  if (id && !found) {
    toast('일정을 찾지 못했습니다. 최신 내용으로 달력을 다시 열었어요.');
    return openEvents(state.ui.calM, state.ui.calDay);
  }
  const e = Object.assign({}, found || { id: '', date: /^\d{4}-\d{2}-\d{2}$/.test(defDate || '') ? defDate : thisSunday(), end: '', title: '', kind: '교회학교', note: '' }, draft || {});
  const newId = uid();
  openModal(`
    <h3>${id ? '일정 고치기' : '일정 추가'}</h3>
    <label class="field"><span>제목</span><input id="ev-title" value="${esc(e.title)}" placeholder="예: 여름성경학교" /></label>
    <div class="row"><label class="field grow"><span>날짜</span><input id="ev-date" type="date" value="${esc(e.date)}" /></label>
    <label class="field grow"><span>끝 날짜 (하루면 비움)</span><input id="ev-end" type="date" value="${esc(e.end)}" /></label></div>
    <div class="field"><span>구분</span><div class="seg" id="ev-kind">${['교회학교', '교회', '교회력'].map((k) => `<button data-k="${k}" class="${e.kind === k ? 'on' : ''}">${k}</button>`).join('')}</div></div>
    <label class="field"><span>메모</span><input id="ev-note" value="${esc(e.note)}" /></label>
    <div class="actions">${id ? '<button class="btn danger" id="ev-del">삭제</button>' : ''}<button class="btn sub" data-act="close">취소</button><button class="btn" id="ev-save">저장</button></div>`);
  let kind = e.kind;
  $$('#ev-kind button').forEach((b) => (b.onclick = () => ((kind = b.dataset.k), $$('#ev-kind button').forEach((x) => x.classList.toggle('on', x === b)))));
  $('#ev-save').onclick = async () => {
    const item = { id: e.id || newId, title: $('#ev-title').value.trim(), date: $('#ev-date').value, end: $('#ev-end').value, kind, note: $('#ev-note').value.trim() };
    if (!item.title || !item.date) return toast('제목과 날짜를 입력하세요.');
    if (item.end && item.end < item.date) return toast('끝 날짜가 시작보다 앞입니다.');
    const iy = Number(item.date.slice(0, 4));
    if (!okEvYear(iy) || (item.end && !okEvYear(Number(item.end.slice(0, 4))))) return toast(`일정은 ${EV_Y1}~${EV_Y2}년만 넣을 수 있습니다.`);
    const draftNow = { title: item.title, date: item.date, end: item.end, kind, note: item.note };
    if (Math.abs(iy - (state.ui.calY || state.ui.year)) > 1 && !(await confirmBox(`${iy}년 일정입니다. 날짜가 맞나요?`, '저장'))) return openEventEdit(id, '', draftNow); // 취소하면 쓰던 내용 그대로
    if (await mutate('saveEvents', { items: [item] }, iy === state.ui.year ? '일정을 저장했습니다.' : `${iy}년 일정을 저장했습니다. 그 해 달력에서 보입니다.`)) {
      if (iy === (state.ui.calY || state.ui.year)) openEvents(Number(item.date.slice(5, 7)), item.date);
      else calGo(iy, Number(item.date.slice(5, 7)));
    }
  };
  if (id)
    $('#ev-del').onclick = async () => {
      if (await confirmBox(`'${e.title}' 일정을 지울까요?`, '삭제')) {
        if (await mutate('deleteEvent', { id }, '삭제했습니다.')) openEvents(state.ui.calM, state.ui.calDay);
      } else openEventEdit(id);
    };
}
/** 한 줄에 하나: "2027-01-03 신년감사예배", "7/20~7/22 여름성경학교 #교회학교", "3월 1일 삼일절 기도회" */
function parseEventLines(text, year, defKind) {
  const out = [];
  const bad = [];
  const D = String.raw`(?:(\d{4})[-./]\s*)?(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?`;
  const re = new RegExp('^' + D + String.raw`(?:\s*\([^)]*\))?(?:\s*[~∼-]\s*` + D + String.raw`(?:\s*\([^)]*\))?)?\s+(.+)$`);
  text.split(/\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
    const m = re.exec(line);
    if (!m) return bad.push(line);
    const y1 = Number(m[1] || year);
    const date = `${y1}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
    const end = m[5] ? `${Number(m[4] || y1)}-${pad(Number(m[5]))}-${pad(Number(m[6]))}` : '';
    let title = m[7].trim();
    let kind = defKind;
    const tag = /#(교회학교|교회력|교회)\s*$/.exec(title);
    if (tag) {
      kind = tag[1];
      title = title.slice(0, tag.index).trim();
    }
    if (isNaN(Date.parse(date)) || (end && (isNaN(Date.parse(end)) || end < date))) return bad.push(line);
    if (!okEvYear(Number(date.slice(0, 4))) || (end && !okEvYear(Number(end.slice(0, 4))))) return bad.push(line);
    out.push({ id: uid() + out.length, date, end, title, kind, note: '' });
  });
  return { out, bad };
}
function openEventBulk() {
  openModal(`
    <h3>일정 여러 개 붙여넣기</h3>
    <p class="muted" style="margin-top:0">한 줄에 일정 하나씩. 연도를 빼면 ${state.ui.calY || state.ui.year}년으로 넣습니다. 줄 끝에 #교회학교 / #교회 / #교회력 을 붙이면 구분이 바뀝니다.</p>
    <div class="field"><span>기본 구분</span><div class="seg" id="eb-kind">${['교회학교', '교회', '교회력'].map((k, i) => `<button data-k="${k}" class="${i === 0 ? 'on' : ''}">${k}</button>`).join('')}</div></div>
    <label class="field"><span>일정</span><textarea id="eb-text" style="min-height:180px" placeholder="1/4 신년감사예배 #교회&#10;3월 1일 삼일절 연합예배&#10;2027-07-20~2027-07-22 여름성경학교&#10;12/20 성탄 발표회"></textarea></label>
    <div id="eb-preview" class="muted"></div>
    <div class="actions"><button class="btn sub" data-act="close">취소</button><button class="btn" id="eb-save">저장</button></div>`);
  let kind = '교회학교';
  $$('#eb-kind button').forEach((b) => (b.onclick = () => ((kind = b.dataset.k), $$('#eb-kind button').forEach((x) => x.classList.toggle('on', x === b)), prev())));
  const prev = () => {
    const r = parseEventLines($('#eb-text').value, state.ui.calY || state.ui.year, kind);
    $('#eb-preview').innerHTML = `읽은 일정 ${r.out.length}개` + (r.bad.length ? ` · <b style="color:var(--no)">이해 못 한 줄 ${r.bad.length}개: ${r.bad.map(esc).join(' / ')}</b>` : '');
    return r;
  };
  $('#eb-text').oninput = prev;
  let ids = null;
  $('#eb-save').onclick = async (e) => {
    const r = prev();
    if (!r.out.length) return toast('읽은 일정이 없습니다.');
    if (r.bad.length && !(await confirmBox(`이해 못 한 ${r.bad.length}줄은 빼고 ${r.out.length}개만 저장할까요?`, '저장'))) return;
    ids = ids || r.out.map((x) => x.id); // 재시도해도 중복 안 되게 첫 ID 유지
    r.out.forEach((x, i) => ids[i] && (x.id = ids[i]));
    e.target.disabled = true;
    if (await mutate('saveEvents', { items: r.out }, `일정 ${r.out.length}개를 저장했습니다.`)) openEvents(state.ui.calM);
    else e.target.disabled = false;
  };
}

function okMembers() {
  return (state.data.members || []).filter((m) => m.status === 'ok');
}
function pendingMembers() {
  return (state.data.members || []).filter((m) => m.status === 'pending');
}
function memberById(id) {
  return (state.data.members || []).find((m) => m.id === id);
}
/** 신상 카드의 연락처 한 줄 + 전화·문자 버튼 */
function phoneRow(label, phone) {
  return `<div class="list-item"><span class="grow muted">${esc(label)}</span><b>${esc(phone || '-')}</b></div>${phone ? `<div class="row" style="justify-content:flex-end;gap:6px;margin:-4px 0 6px">${telLinks(phone)}</div>` : ''}`;
}
function telLinks(phone) {
  const p = String(phone || '').replace(/[^0-9+]/g, '');
  if (!p) return '';
  return `<a class="btn small sub" href="tel:${esc(p)}">📞 전화</a> <a class="btn small sub" href="sms:${esc(p)}">💬 문자</a> <button type="button" class="btn small sub kakao" data-act="kakao" data-p="${esc(p)}">카카오톡</button>`;
}
function renderStaff() {
  const list = sortBy(okMembers(), 'name');
  const groups = ROLES.map((r) => ({ role: r, list: list.filter((m) => (m.role || '교사') === r) }));
  const dual = list.filter((m) => m.role !== '교사' && teaches(m)).length;
  const etc = list.filter((m) => m.role && !ROLES.includes(m.role));
  if (etc.length) groups.push({ role: '기타', list: etc });
  const pend = pendingMembers();
  view().innerHTML = `
  <div class="card row">
    ${avatar('member', me(), 56)}
    <div class="grow"><b>${esc(me().name)}</b> <span class="tag">${esc(me().role || '교사')}</span>${teachTag(me())}${isAdmin() ? '<span class="tag new">관리자</span>' : ''}
      <div class="muted">${esc(me().phone || '')}</div></div>
    <button class="btn small" data-act="meEdit">내 정보 수정</button>
  </div>
  ${
    isAdmin() && pend.length
      ? `<div class="card" style="border:2px solid var(--no)"><h3>🙋 가입 승인 대기 ${pend.length}명</h3>
      ${pend.map((m) => `<div class="list-item">${avatar('member', m, 40)}<span class="grow"><b>${esc(m.name)}</b> <span class="muted">${esc(m.role)} · ${esc(m.phone)}</span></span>
        <button class="btn small" data-act="approveOpen" data-id="${esc(m.id)}">승인</button>
        <button class="btn small danger" data-act="memberRemove" data-id="${esc(m.id)}">거절</button></div>`).join('')}</div>`
      : ''
  }
  ${groups
    .map(
      (g) => `<h2 class="sec">${esc(g.role)} ${g.role === '교사' ? `(${g.list.length}명${dual ? ` · 겸직 ${dual}명` : ''})` : ''}</h2>
    <div class="card" style="padding:6px 12px">${
      g.list.length
        ? g.list
            .map(
              (m) => `<div class="list-item click" data-act="memberView" data-id="${esc(m.id)}">${avatar('member', m, 52)}
          <div class="grow"><b>${esc(m.name)}</b>${m.admin === 'Y' ? ' <span class="tag">관리자</span>' : ''}${teachTag(m)}
            <div class="muted">${teaches(m) && m.classId && classById(m.classId) ? esc(classById(m.classId).name) + ' · ' : ''}${m.birth ? '🎂 ' + esc(birthLabel(m.birth)) : ''}</div>
            <div class="muted">${esc(m.phone || '')}</div></div></div>`
            )
            .join('')
        : '<div class="muted" style="padding:8px 0">아직 없습니다.</div>'
    }</div>`
    )
    .join('')}`;
}

function openMemberView(id) {
  const m = memberById(id);
  if (!m) return toast('회원 정보를 찾을 수 없습니다.');
  openModal(`
    <div style="text-align:center">${avatar('member', m, 120)}<h3 style="margin:10px 0 2px">${esc(m.name)}</h3>
      <span class="tag">${esc(m.role || '교사')}</span>${teachTag(m)}${m.admin === 'Y' ? '<span class="tag new">관리자</span>' : ''}</div>
    <div class="card" style="margin-top:12px">
      <div class="list-item"><span class="grow muted">생일</span><b>${esc(m.birth ? birthLabel(m.birth) : '-')}</b></div>
      <div class="list-item"><span class="grow muted">연락처</span><b>${esc(m.phone || '-')}</b></div>
      ${teaches(m) ? `<div class="list-item"><span class="grow muted">담당 반</span><b>${esc((classById(m.classId) || {}).name || '-')}</b></div>` : ''}
      <div class="row" style="margin-top:10px;justify-content:center">${telLinks(m.phone)}</div>
    </div>
    <div class="actions">${isAdmin() ? `<button class="btn sub" data-act="memberAdmin" data-id="${esc(m.id)}">⚙ 관리</button>` : ''}
      ${m.id === me().id ? '<button class="btn sub" data-act="meEdit">내 정보 수정</button>' : ''}<button class="btn" data-act="close">닫기</button></div>`);
}

function memberFormFields(m) {
  const cur = soloHolder(m.role, m.id) ? '교사' : m.role || '교사';
  return `<label class="field"><span>직분</span><select id="ma-role">${ROLES.map((r) => {
    const h = soloHolder(r, m.id);
    return `<option value="${r}" ${r === cur ? 'selected' : ''} ${h ? 'disabled' : ''}>${r}${h ? ` (${esc(h.name)}님)` : ''}</option>`;
  }).join('')}</select></label>
    ${cur !== (m.role || '교사') ? `<p class="muted" style="margin:-6px 0 10px">신청 직분 ${esc(m.role)}은 이미 ${esc(soloHolder(m.role, m.id).name)}님이 맡고 있어 교사로 바꿔 두었습니다.</p>` : ''}
    ${teachBox('ma', m.teach === 'Y' || (m.teach === undefined && !!m.classId))}
    <label class="field" id="ma-classw"><span>담당 반</span><select id="ma-class"><option value="">없음</option>${state.data.classes
      .map((c) => `<option value="${esc(c.id)}" ${c.id === m.classId ? 'selected' : ''}>${esc(c.name)}</option>`)
      .join('')}</select></label>`;
}

/** 직분·교사 겸직·담당 반 값 (반을 맡지 않으면 담당 반은 비움) */
function memberFormValue() {
  const role = $('#ma-role').value;
  const teach = TEACH_ROLES.includes(role) && $('#ma-teach').checked ? 'Y' : '';
  return { role, teach, classId: role === '교사' || teach ? $('#ma-class').value : '' };
}

/** 관리자: 가입 승인 */
function openApprove(id) {
  const m = memberById(id);
  if (!m) return;
  if (m.role && !ROLES.includes(m.role)) {
    toast('직분 정보가 바뀌었습니다. 최신 자료를 받아온 뒤 다시 열어 주세요.');
    pull(true);
    return;
  }
  openModal(`<h3>가입 승인 — ${esc(m.name)}</h3>
    <div class="row" style="margin-bottom:12px">${avatar('member', m, 64)}<div class="muted">${esc(m.phone)}<br/>${m.birth ? '🎂 ' + esc(birthLabel(m.birth)) : ''}<br/>신청 직분: <b>${esc(m.role)}</b>${m.role === '회계' ? '<br/><small>회계는 달란트 사용 기록을 고칠 수 있어, 확인 후 직접 고르세요</small>' : ''}</div></div>
    ${memberFormFields(m.role === '회계' ? Object.assign({}, m, { role: '교사' }) : m)}
    <p id="ma-warn" style="margin:0 0 12px;padding:10px 12px;border-radius:10px;background:#FFF1E0;color:#B5530A;display:none"></p>
    <div class="actions"><button class="btn sub" data-act="close">취소</button><button class="btn" id="ap-ok">승인</button></div>`);
  bindTeachFields('ma');
  bindLeaderWarn(m, '승인하면');
  $('#ap-ok').onclick = async () => {
    $('#ap-ok').disabled = true;
    if (await mutate('approveMember', Object.assign({ id, fromRole: m.role || '' }, memberFormValue()), `${m.name} 선생님을 승인했습니다.`)) closeModal();
    else $('#ap-ok').disabled = false;
  };
}

/** 고른 직분이 관리자 직분(전도사·부장·총무)이면 경고 (승인·회원 관리 공통) */
function bindLeaderWarn(m, verb) {
  const upd = () => {
    const r = $('#ma-role').value;
    const w = $('#ma-warn');
    const on = LEADER_ROLES.includes(r) && !(LEADER_ROLES.includes(m.role) && m.status === 'ok');
    w.style.display = on ? '' : 'none';
    if (on) w.innerHTML = `<b>⚠ ${esc(r)}(으)로 ${verb} 관리자 권한</b>(가입 승인·탈퇴·설정)이 자동으로 생깁니다. 본인이 맞는지 꼭 확인하세요.`;
  };
  $('#ma-role').addEventListener('change', upd);
  upd();
}

/** 관리자: 회원 관리 (직분·담당 반·비밀번호 초기화·강제 탈퇴) */
function openMemberAdmin(id) {
  const m = memberById(id);
  if (!m) return;
  if (m.role && !ROLES.includes(m.role)) {
    toast('직분 정보가 바뀌었습니다. 최신 자료를 받아온 뒤 다시 열어 주세요.');
    pull(true);
    return;
  }
  openModal(`<h3>회원 관리 — ${esc(m.name)}</h3>
    ${memberFormFields(m)}
    <p id="ma-warn" style="margin:0 0 12px;padding:10px 12px;border-radius:10px;background:#FFF1E0;color:#B5530A;display:none"></p>
    <p class="muted" style="margin:0 0 12px">관리자(가입 승인·탈퇴·설정)는 직분으로 자동입니다: 전도사·부장집사(1부·2부)·총무(1부·2부). 부장·총무·회계는 [교사도 함께 맡음]을 체크하면 담당 반도 맡습니다.</p>
    <button class="btn block" id="ma-save">저장</button>
    <div class="card" style="margin-top:14px">
      <h3>비밀번호 초기화</h3>
      <div class="row"><input id="ma-pw" type="password" autocomplete="new-password" class="grow" style="border:1px solid var(--line);border-radius:10px;padding:10px" placeholder="새 비밀번호 (4자 이상)" />
      <button class="btn small sub" id="ma-reset">초기화</button></div></div>
    <div class="actions">${m.id === me().id ? '' : '<button class="btn danger" id="ma-remove">강제 탈퇴</button>'}<button class="btn sub" data-act="close">닫기</button></div>`);
  bindTeachFields('ma');
  bindLeaderWarn(m, '바꾸면');
  $('#ma-save').onclick = async (e) => {
    e.target.disabled = true;
    const ok = await mutate('updateMember', Object.assign({ id, fromRole: m.role || '' }, memberFormValue()), '저장했습니다.');
    if (ok) closeModal();
    else e.target.disabled = false;
  };
  $('#ma-reset').onclick = async (e) => {
    const pw = $('#ma-pw').value;
    if (pw.length < 4) return toast('새 비밀번호를 4자 이상 입력하세요.');
    e.target.disabled = true;
    if (await mutate('resetPassword', { id, pw }, `비밀번호를 바꿨습니다. ${m.name} 선생님께 알려 주세요.`)) closeModal();
    else e.target.disabled = false;
  };
  if ($('#ma-remove')) $('#ma-remove').onclick = () => ACTIONS.memberRemove({ dataset: { id, back: '1' } });
}

/** 내 정보 수정 (사진·성함·생일·연락처·비밀번호) */
function openMeEdit() {
  const m = me();
  const holder = { data: null };
  openModal(`<h3>내 정보 수정</h3>
    ${PHOTO_FIELD_HTML}
    <label class="field"><span>성함</span><input id="me-name" value="${esc(m.name)}" /></label>
    ${birthField('me', m.birth)}
    <label class="field"><span>연락처 (로그인 아이디)</span><input id="me-phone" type="tel" value="${esc(m.phone || '')}" /></label>
    <div class="card"><h3>비밀번호 변경 <small class="muted">(바꿀 때만)</small></h3>
      <label class="field"><span>현재 비밀번호</span><input id="me-pw" type="password" /></label>
      <label class="field"><span>새 비밀번호</span><input id="me-newpw" type="password" /></label></div>
    <div class="actions"><button class="btn sub" data-act="close">취소</button><button class="btn" id="me-save">저장</button></div>`);
  photoField('member', m, holder);
  $('#me-save').onclick = async () => {
    const name = $('#me-name').value.trim();
    if (!name) return toast('성함을 입력하세요.');
    const mb = birthFieldValue('me');
    if (mb === null) return toast(BIRTH_BAD);
    $('#me-save').disabled = true;
    try {
      const j = await api('updateMe', { name, birth: mb, phone: $('#me-phone').value.trim(), pw: $('#me-pw').value, newPw: $('#me-newpw').value });
      if (j.token) state.cfg.token = j.token;
      state.cfg.me = j.me || state.cfg.me;
      state.cfg.name = state.cfg.me.name;
      LS.set('ss_cfg', state.cfg); // 새 접속키를 바로 저장 (사진 저장이 실패해도 유지)
      $('#me-pw').value = '';
      $('#me-newpw').value = '';
      if (holder.data !== null) {
        await api('savePhoto', { kind: 'member', id: m.id, data: holder.data });
        holder.data = null;
      }
      closeModal();
      toast('저장했습니다.');
      await pull(true);
    } catch (e) {
      toast(e.message);
      $('#me-save').disabled = false;
    }
  };
}

/* ───────────── 관리 ───────────── */
function renderAdmin() {
  const st = settings();
  const admin = isAdmin();
  const cls = state.ui.adminClass ?? (sortedClasses()[0]?.id || '');
  const studs = state.data.students.filter((x) => (cls === '__none' ? !classById(x.classId) : x.classId === cls));
  const pend = pendingMembers();
  view().innerHTML = `
  <div class="card"><h3>👤 내 계정</h3>
    <div class="list-item">${avatar('member', me(), 44)}<span class="grow"><b>${esc(me().name)}</b><br/><span class="muted">${esc(me().role || '')} ${admin ? '· 관리자' : ''}</span></span>
      <button class="btn small sub" data-act="meEdit">수정</button><button class="btn small sub" data-act="logout">로그아웃</button></div>
    <div class="list-item"><span class="grow">서버</span><span class="muted">${DEMO() ? '체험 모드' : '구글 시트 연결됨'}</span></div>
    <div style="margin:8px 0 4px"><span class="muted" style="font-size:14px">글꼴 (이 폰에만 적용)</span>
      <div class="font-row" style="margin-top:6px">${FONTS.map((f) => `<button class="chip f-${f.v} ${applyFont.cur === f.v ? 'on' : ''}" data-act="setFont" data-v="${f.v}">${f.label}</button>`).join('')}</div></div>
    <button class="btn sub block" data-act="guide" data-v="0" style="margin-top:8px">📖 사용 안내 (직분별 역할)</button>
    ${
      admin && !DEMO()
        ? `<div class="invite-row"><button class="btn kakao" data-act="invite">💬 카카오톡으로<br/>선생님 초대</button><button class="btn sub" data-act="inviteSms">✉️ 문자 메시지로<br/>선생님 초대</button></div>
    ${settings().installUrl === PLAY_URL ? '<p class="muted" style="margin:6px 0 0;font-size:13px">⚠ 앱 설치 링크가 비어 있어 플레이스토어 주소가 들어갑니다. 출시 전에는 열리지 않으니 아래 기본 설정에서 링크를 넣어 주세요.</p>' : ''}`
        : ''
    }
    ${!DEMO() && (window.APP_CONFIG || {}).apiUrl !== state.cfg.url ? '<div class="row" style="margin-top:8px"><button class="btn small sub" data-act="copyLink">연결 문자열 복사</button></div>' : ''}
  </div>

  ${
    admin
      ? `<div class="card"><h3>👥 회원 관리</h3>
    ${
      pend.length
        ? pend
            .map(
              (m) => `<div class="list-item">${avatar('member', m, 40)}<span class="grow"><b>${esc(m.name)}</b> <span class="tag new">승인 대기</span><br/><span class="muted">${esc(m.role)} · ${esc(m.phone)}</span></span>
        <button class="btn small" data-act="approveOpen" data-id="${esc(m.id)}">승인</button><button class="btn small danger" data-act="memberRemove" data-id="${esc(m.id)}">거절</button></div>`
            )
            .join('')
        : '<div class="muted">승인 대기 중인 가입 신청이 없습니다.</div>'
    }
    <p class="muted">회원 ${okMembers().length}명 · 직분 변경·비밀번호 초기화·강제 탈퇴는 <b>교사</b> 탭에서 사람을 눌러 [⚙ 관리]로 합니다.</p>
    <button class="btn small sub" data-act="tab" data-tab="staff">교사 탭으로</button></div>`
      : ''
  }

  <div class="card"><h3>⛪ 기본 설정 ${admin ? '' : '<small class="muted">(관리자만 변경)</small>'}</h3>
    <label class="field"><span>교회 이름</span><input id="ad-church" value="${esc(st.churchName)}" ${admin ? '' : 'disabled'} /></label>
    <label class="field"><span>부서 이름 (예: 유년부, 초등부)</span><input id="ad-dept" value="${esc(st.deptName)}" placeholder="관리자가 입력" ${admin ? '' : 'disabled'} /></label>
    <label class="field"><span>부 나누기 (쉼표로 구분, 예: 1부, 2부)</span><input id="ad-parts" value="${esc(st.parts.join(', '))}" ${admin ? '' : 'disabled'} /></label>
    <div class="row">
      <label class="field grow"><span>출석 달란트</span><input id="ad-ra" type="number" inputmode="decimal" value="${st.rules.attend}" ${admin ? '' : 'disabled'} /></label>
      <label class="field grow"><span>큐티 (한 주)</span><input id="ad-rq" type="number" inputmode="decimal" value="${st.rules.qt}" ${admin ? '' : 'disabled'} /></label>
    </div>
    <label class="field"><span>앱 설치 링크 (초대 메시지에 들어감 · 비우면 ${DEF_INSTALL === PLAY_URL ? '플레이스토어' : '드라이브 APK 링크'})</span><input id="ad-install" type="url" value="${esc(state.data.settings.installUrl || '')}" placeholder="${esc(DEF_INSTALL)}" ${admin ? '' : 'disabled'} /></label>
    <label class="field"><span>그림 설명서 링크 (초대 메시지에 함께 들어감${DEF_MANUAL ? ' · 비우면 드라이브 사용설명서 폴더' : ' · 비우면 넣지 않음'})</span><input id="ad-manual" type="url" value="${esc(state.data.settings.manualUrl || '')}" placeholder="${esc(DEF_MANUAL)}" ${admin ? '' : 'disabled'} /></label>
    <label class="row" style="margin-bottom:10px"><input type="checkbox" id="ad-lit" ${state.data.settings.autoLiturgy !== 'N' ? 'checked' : ''} ${admin ? '' : 'disabled'} style="width:22px;height:22px" /><span>교회력 자동 표시 (부활절·성령강림절·대림절·성탄절 등)</span></label>
    ${admin ? '<button class="btn block" data-act="saveSettings">설정 저장 (모든 선생님에게 적용)</button>' : ''}
  </div>

  <div class="card"><h3>📆 연도</h3>
    <div class="row">${[now().getFullYear() - 1, now().getFullYear(), now().getFullYear() + 1]
      .map((y) => `<button class="chip ${y === state.ui.year ? 'on' : ''}" data-act="year" data-v="${y}">${y}년</button>`)
      .join('')}</div></div>

  <div class="card"><h3>🏫 반 관리 ${admin ? '' : '<small class="muted">(관리자만 변경)</small>'}</h3>
    ${sortedClasses()
      .map(
        (c) => `<div class="list-item"><span class="grow"><b>${esc(c.name)}</b> <span class="muted">${esc(c.dept || '')} ${esc(c.teacher || '')} · ${activeStudents(c.id).length}명</span></span>
        ${admin ? `<button class="btn small sub" data-act="classEdit" data-id="${esc(c.id)}">수정</button>` : ''}</div>`
      )
      .join('') || '<div class="muted">반이 없습니다.</div>'}
    ${admin ? '<button class="btn block" data-act="classEdit" style="margin-top:10px">+ 반 추가</button>' : ''}</div>

  <div class="card"><h3>🧒 학생 명부</h3>
    ${partGroups()
      .map((g) => `<div class="part-label">${esc(g.part)}</div><div class="chips part-chips">${g.list.map((c) => `<button class="chip ${c.id === cls ? 'on' : ''}" data-act="adminClass" data-v="${esc(c.id)}">${esc(c.name)} <small>${activeStudents(c.id).length}</small></button>`).join('')}</div>`)
      .join('')}
    <div class="chips">
      ${state.data.students.some((x) => !classById(x.classId)) ? `<button class="chip ${cls === '__none' ? 'on' : ''}" data-act="adminClass" data-v="__none">반 미정</button>` : ''}</div>
    ${studs
      .map(
        (x) => `<div class="list-item click" data-act="stuProfile" data-id="${esc(x.id)}">${avatar('student', x, 44)}<span class="grow"><b style="${x.active === 'N' ? 'text-decoration:line-through;color:#aaa' : ''}">${esc(x.name)}</b>
        <span class="muted">${esc(x.grade || '')} ${esc(x.birth || '')} ${x.active === 'N' ? '(재적 아님)' : ''}</span></span>
        <span class="muted">›</span></div>`
      )
      .join('') || '<div class="muted">학생이 없습니다.</div>'}
    <div class="row" style="margin-top:10px">
      <button class="btn grow" data-act="studentEdit" ${state.data.classes.some((c) => canGrant({ classId: c.id })) ? '' : 'disabled'}>+ 학생 추가</button>
      <button class="btn sub" data-act="studentBulk" ${state.data.classes.some((c) => canGrant({ classId: c.id })) ? '' : 'disabled'}>여러 명 한번에</button></div>
    ${!isLeader() ? `<p class="muted">${me().classId ? '담당 반 아이만 추가·수정할 수 있습니다.' : '담당 반이 지정되면 그 반 아이를 추가·수정할 수 있습니다 (관리자에게 요청).'}</p>` : ''}
    ${state.data.classes.length ? '' : `<p class="muted">${admin ? '반을 먼저 만드세요.' : '관리자가 반을 먼저 만들어야 합니다.'}</p>`}
  </div>

  <p class="muted" style="text-align:center">버전 ${esc((window.APP_CONFIG || {}).version || '')} · 데이터는 구글 시트에 저장됩니다.<br/>
  <span class="no-tw">그림: Twemoji © Twitter, Inc. 및 기여자 (CC-BY 4.0, github.com/jdecked/twemoji)<br/>글꼴: 주아체 Jua © The Jua Project Authors (SIL Open Font License 1.1)</span></p>`;
}

function openClassEdit(id) {
  const c = classById(id) || { id: '', name: '', dept: '', teacher: '', order: state.data.classes.length + 1 };
  openModal(`
    <h3>${id ? '반 수정' : '반 추가'}</h3>
    <label class="field"><span>반 이름</span><input id="ce-name" value="${esc(c.name)}" placeholder="예: 유년부 1반" /></label>
    <label class="field"><span>부 (1부·2부)</span><select id="ce-dept">${['', ...new Set([...settings().parts, c.dept || ''].filter(Boolean))].map((d) => `<option value="${esc(d)}" ${d === (c.dept || '') ? 'selected' : ''}>${d ? esc(d) : '선택 안 함'}</option>`).join('')}</select></label>
    <label class="field"><span>담당 교사</span><input id="ce-teacher" list="ce-teachers" value="${esc(c.teacher)}" />
      <datalist id="ce-teachers">${okMembers().map((m) => `<option value="${esc(m.name)}"></option>`).join('')}</datalist></label>
    <label class="field"><span>순서 (작은 숫자가 먼저)</span><input id="ce-order" type="number" inputmode="numeric" value="${num(c.order)}" /></label>
    <div class="actions">${id ? '<button class="btn danger" id="ce-del">삭제</button>' : ''}<button class="btn sub" data-act="close">취소</button><button class="btn" id="ce-save">저장</button></div>`);
  $('#ce-save').onclick = async () => {
    const name = $('#ce-name').value.trim();
    if (!name) return toast('반 이름을 입력하세요.');
    $('#ce-save').disabled = true;
    const ok = await mutate('saveClass', { item: { id: c.id || uid(), name, dept: $('#ce-dept').value, teacher: $('#ce-teacher').value.trim(), order: num($('#ce-order').value) } }, '저장했습니다.');
    if (ok) closeModal();
    else $('#ce-save').disabled = false;
  };
  if (id)
    $('#ce-del').onclick = async () => {
      if (state.data.students.some((s) => s.classId === id)) return toast('학생을 먼저 다른 반으로 옮기세요.');
      if (await confirmBox(`'${c.name}' 반을 삭제할까요?`, '삭제')) await mutate('deleteClass', { id }, '삭제했습니다.');
      else openClassEdit(id);
    };
}

/** 학생 신상 카드 */
function openStudentProfile(id) {
  const s = studentById(id);
  if (!s) return toast('학생 정보를 찾을 수 없습니다.');
  const c = classById(s.classId);
  openModal(`
    <div style="text-align:center">${avatar('student', s, 120)}<h3 style="margin:10px 0 2px">${esc(s.name)}</h3>
      <span class="tag">${esc((c && c.name) || '반 미정')}</span>${s.grade ? `<span class="tag">${esc(s.grade)}</span>` : ''}${s.active === 'N' ? '<span class="tag">재적 아님</span>' : ''}</div>
    <div class="card" style="margin-top:12px">
      <div class="list-item"><span class="grow muted">생년월일</span><b>${esc(s.birth || '-')}</b></div>
      ${phoneRow('🧒 아동 연락처', s.phone)}
      ${phoneRow('👩 엄마 연락처', s.momPhone)}
      ${phoneRow('👨 아빠 연락처', s.dadPhone)}
      ${s.parent ? `<div class="list-item"><span class="grow muted">보호자 메모</span><b>${esc(s.parent)}</b></div>` : ''}
      <div class="list-item"><span class="grow muted">주소</span><b style="text-align:right">${esc(s.address || '-')}</b></div>
      ${s.note ? `<div class="list-item"><span class="grow muted">특이사항</span><span style="text-align:right">${esc(s.note)}</span></div>` : ''}
    </div>
    <div class="actions"><button class="btn sub" data-act="close">닫기</button>${canGrant(s) ? `<button class="btn" data-act="studentEdit" data-id="${esc(s.id)}">수정 · 📷 사진</button>` : ''}</div>
    ${canGrant(s) ? '' : '<p class="muted" style="text-align:center">아이 정보 수정은 담당 반 선생님·전도사님·부장집사님·총무님만 할 수 있습니다.</p>'}`);
}

function openStudentEdit(id) {
  const defaultCls = state.ui.adminClass && state.ui.adminClass !== '__none' ? state.ui.adminClass : sortedClasses()[0]?.id || '';
  const s = studentById(id) || { id: '', classId: defaultCls, name: '', grade: '', birth: '', phone: '', momPhone: '', dadPhone: '', parent: '', address: '', note: '', active: 'Y', order: 0 };
  const holder = { data: null };
  const newId = uid(); // 새 학생 ID 는 창을 열 때 한 번만 (재시도해도 중복 등록 안 됨)
  openModal(`
    <h3>${id ? '학생 수정' : '학생 추가'}</h3>
    ${PHOTO_FIELD_HTML}
    <label class="field"><span>이름</span><input id="se-name" value="${esc(s.name)}" /></label>
    <div class="row">
      <label class="field grow"><span>반</span><select id="se-class">${state.data.classes.filter((c) => canGrant({ classId: c.id }) || c.id === s.classId).map((c) => `<option value="${esc(c.id)}" ${c.id === s.classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field" style="width:120px"><span>학년</span><input id="se-grade" list="se-grades" value="${esc(s.grade || '')}" placeholder="예: 3학년" />
        <datalist id="se-grades">${GRADES.map((g) => `<option value="${g}"></option>`).join('')}</datalist></label>
    </div>
    <label class="field"><span>생년월일</span><input id="se-birth" inputmode="numeric" value="${esc(normDate(s.birth))}" placeholder="예: 2016-05-12 또는 20160512" /></label>
    <label class="field"><span>🧒 아동 연락처</span><input id="se-phone" type="tel" value="${esc(s.phone || '')}" placeholder="아이 휴대폰 (없으면 비워 두기)" /></label>
    <div class="row">
      <label class="field grow"><span>👩 엄마 연락처</span><input id="se-mom" type="tel" value="${esc(s.momPhone || '')}" /></label>
      <label class="field grow"><span>👨 아빠 연락처</span><input id="se-dad" type="tel" value="${esc(s.dadPhone || '')}" /></label>
    </div>
    <label class="field"><span>보호자 메모 (선택)</span><input id="se-parent" value="${esc(s.parent || '')}" placeholder="예: 할머니가 보호, 엄마 김OO" /></label>
    <label class="field"><span>주소</span><input id="se-address" value="${esc(s.address || '')}" /></label>
    <label class="field"><span>특이사항</span><textarea id="se-note">${esc(s.note)}</textarea></label>
    <label class="row" style="margin-bottom:6px"><input type="checkbox" id="se-active" ${s.active !== 'N' ? 'checked' : ''} style="width:22px;height:22px" /><span>재적 중 (끄면 출석부에서 숨김 · 재적 해제 2년 뒤 학생 정보·사진·기록 자동 삭제)</span></label>
    <div class="actions">${id && isAdmin() ? '<button class="btn danger" id="se-del">삭제</button>' : ''}<button class="btn sub" data-act="close">취소</button><button class="btn" id="se-save">저장</button></div>`);
  photoField('student', s, holder);
  $('#se-save').onclick = async () => {
    const name = $('#se-name').value.trim();
    if (!name) return toast('이름을 입력하세요.');
    $('#se-save').disabled = true;
    const full = {
      id: s.id || newId,
      classId: $('#se-class').value,
      name,
      grade: $('#se-grade').value.trim(),
      birth: normDate($('#se-birth').value),
      phone: $('#se-phone').value.trim(),
      momPhone: $('#se-mom').value.trim(),
      dadPhone: $('#se-dad').value.trim(),
      parent: $('#se-parent').value.trim(),
      address: $('#se-address').value.trim(),
      note: $('#se-note').value.trim(),
      active: $('#se-active').checked ? 'Y' : 'N',
      order: num(s.order),
    };
    // 수정은 바꾼 칸만 보낸다 (다른 선생님이 고친 칸을 옛 값으로 덮지 않게)
    const isNew = !id;
    const item = isNew ? full : { id: full.id };
    if (!isNew) Object.keys(full).forEach((k) => k !== 'id' && String(full[k]) !== String(s[k] ?? (k === 'active' ? 'Y' : '')) && (item[k] = full[k]));
    try {
      if (isNew || Object.keys(item).length > 1) await api('saveStudent', { item, isNew: isNew && s.id !== full.id });
      s.id = full.id; // 사진 저장이 실패해 다시 눌러도 중복 등록되지 않게
      Object.assign(s, full);
      if (holder.data !== null) {
        await api('savePhoto', { kind: 'student', id: item.id, data: holder.data });
        holder.data = null;
      }
      toast('저장했습니다.');
      closeModal();
      await pull(true);
    } catch (e) {
      toast(e.message);
      $('#se-save').disabled = false;
    }
  };
  if (id && isAdmin())
    $('#se-del').onclick = async () => {
      if (await confirmBox(`'${s.name}' 학생을 완전히 삭제할까요? 출석·달란트 기록이 있으면 지워지지 않으니, 졸업·이동이면 '재적 중'을 끄세요.`, '삭제'))
        await mutate('deleteStudent', { id }, '삭제했습니다.');
      else openStudentEdit(id);
    };
}

function openStudentBulk() {
  const defaultCls = state.ui.adminClass && state.ui.adminClass !== '__none' ? state.ui.adminClass : sortedClasses()[0]?.id || '';
  openModal(`
    <h3>학생 여러 명 등록</h3>
    <label class="field"><span>반</span><select id="sb-class">${state.data.classes.filter((c) => canGrant({ classId: c.id })).map((c) => `<option value="${esc(c.id)}" ${c.id === defaultCls ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label class="field"><span>이름 (한 줄에 한 명, 또는 쉼표로 구분)</span><textarea id="sb-names" style="min-height:160px" placeholder="김하늘&#10;이소망&#10;박믿음"></textarea></label>
    <div class="actions"><button class="btn sub" data-act="close">취소</button><button class="btn" id="sb-save">등록</button></div>`);
  const bulkIds = {}; // 같은 이름 줄은 재시도해도 같은 ID
  $('#sb-save').onclick = async () => {
    const names = $('#sb-names').value.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
    if (!names.length) return toast('이름을 입력하세요.');
    const classId = $('#sb-class').value;
    $('#sb-save').disabled = true;
    try {
      const items = names.map((name, i) => ({ id: (bulkIds[i + '|' + name] = bulkIds[i + '|' + name] || uid()), classId, name, birth: '', phone: '', momPhone: '', dadPhone: '', parent: '', note: '', active: 'Y', order: 0 }));
      await api('saveStudents', { items, isNew: true }); // 재시도해도 이미 등록된 아이 정보는 덮지 않음
      toast(`${names.length}명 등록했습니다.`);
      closeModal();
      await pull(true);
    } catch (e) {
      toast(e.message);
      $('#sb-save').disabled = false;
    }
  };
}

/* ───────────── 복사 (카톡·엑셀 붙여넣기용) ───────────── */
async function copyText(text, msg) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(0, text.length);
    try {
      ok = document.execCommand('copy');
    } catch (e2) {
      ok = false;
    }
    ta.remove();
  }
  if (ok) toast(msg);
  else
    openModal(`<h3>직접 복사하세요</h3><p class="muted">자동 복사가 안 되는 폰입니다. 아래 글을 길게 눌러 전체 선택 → 복사하세요.</p>
      <textarea readonly style="width:100%;min-height:200px">${esc(text)}</textarea><div class="actions"><button class="btn" data-act="close">닫기</button></div>`);
  return ok;
}

/* ───────────── 클릭 처리 ───────────── */
let yearBusy = false;
const ACTIONS = {
  tab(el) {
    closeModal();
    state.ui.tab = el.dataset.tab;
    render();
    window.scrollTo(0, 0);
  },
  close: closeModal,
  refresh: () => pull(false),
  month(el) {
    state.ui.month = Number(el.dataset.v);
    state.ui.date = '';
    render();
  },
  date(el) {
    state.ui.date = el.dataset.v;
    render();
  },
  att(el) {
    const sid = el.dataset.sid;
    const r = getRec(state.ui.date, sid);
    setRec(state.ui.date, sid, { att: ATT_NEXT[r.att] });
    refreshRow(sid);
  },
  qt(el) {
    const sid = el.dataset.sid;
    const r = getRec(state.ui.date, sid);
    setRec(state.ui.date, sid, { qt: r.qt ? 0 : 1 });
    refreshRow(sid);
  },
  recDetail: (el) => openRecDetail(el.dataset.sid),
  reqBox: () => openRequests(),
  reqNew: () => openRequest('', state.ui.date),
  async reqAnswer(el) {
    const accept = el.dataset.v === '1';
    const r = reqs().find((x) => x.id === el.dataset.id);
    const s = r && studentById(r.sid);
    if (!accept && !(await confirmBox(`${s ? s.name : ''} 달란트 요청을 거절할까요?`, '거절'))) return openRequests();
    el.disabled = true;
    if (await mutate('answerRequest', { id: el.dataset.id, accept }, accept ? `${s ? s.name + '에게 ' : ''}${r ? num(r.amount) : ''}달란트를 줬습니다.` : '거절했습니다.')) openRequests();
  },
  async reqCancel(el) {
    if (!(await confirmBox('이 요청을 취소할까요?', '요청 취소'))) return openRequests();
    if (await mutate('cancelRequest', { id: el.dataset.id }, '요청을 취소했습니다.')) openRequests();
  },
  evAll: () => ((state.ui.calY = state.ui.year), openEvents(state.ui.tab === 'check' ? state.ui.month : calDefaultMonth())),
  birthCal: (el) => el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el)),
  calMonth: (el) => calGo(Number(el.dataset.y) || state.ui.year, Number(el.dataset.m)),
  calDay: (el) => openEvents(Number(el.dataset.m), el.dataset.d),
  evEdit: (el) => openEventEdit(el.dataset.id || '', el.dataset.date || ''),
  evBulk: () => openEventBulk(),
  async allPresent() {
    const list = activeStudents(state.ui.classId).filter((s) => !getRec(state.ui.date, s.id).att);
    if (!list.length) return toast('미체크 학생이 없습니다.');
    const where = filterName(state.ui.classId);
    if (!(await confirmBox(`${where} 미체크 ${list.length}명을 모두 '출석'으로 바꿀까요?`, '모두 출석'))) return;
    // 서버에서 실제로 빈 칸만 채움 (다른 선생님이 먼저 입력한 결석·지각은 유지)
    list.forEach((s) => setRec(state.ui.date, s.id, { att: 'O' }, { ifEmpty: true, batch: true }));
    saveLocal();
    scheduleFlush();
    toast(`${list.length}명 출석 처리했습니다.`);
    render();
  },
  async goCheck(el) {
    if (!el.dataset.date.startsWith(String(state.ui.year))) return toast('다른 연도의 주일입니다. ⚙ 관리에서 연도를 바꾸세요.');
    state.ui.classId = el.dataset.class;
    LS.set('ss_class', state.ui.classId);
    state.ui.date = el.dataset.date;
    state.ui.month = Number(el.dataset.date.slice(5, 7));
    state.ui.tab = 'check';
    render();
  },
  sheetCell: (el) => {
    const date = el.dataset.date;
    openRecDetail(el.dataset.sid, date);
  },
  talentPeriod(el) {
    state.ui.talentPeriod = el.dataset.v;
    render();
  },
  talentDetail: (el) => openTalentDetail(el.dataset.sid),
  async delSpend(el) {
    if (!(await confirmBox('이 사용 기록을 삭제할까요?', '삭제'))) return openTalentDetail(el.dataset.sid);
    if (await mutate('deleteSpend', { id: el.dataset.id }, '삭제했습니다.')) openTalentDetail(el.dataset.sid);
  },
  noticeCat(el) {
    state.ui.noticeCat = el.dataset.v;
    render();
  },
  noticeEdit: (el) => (canNotice() ? openNoticeEdit(el.dataset.id || '') : toast('공지는 전도사·부장집사·총무·회계만 쓸 수 있습니다.')),
  async noticeDel(el) {
    if (await confirmBox('이 공지를 삭제할까요?', '삭제')) await mutate('deleteNotice', { id: el.dataset.id }, '삭제했습니다.');
  },
  adminClass(el) {
    state.ui.adminClass = el.dataset.v;
    render();
  },
  classEdit: (el) => openClassEdit(el.dataset.id || ''),
  studentEdit: (el) => openStudentEdit(el.dataset.id || ''),
  studentBulk: openStudentBulk,
  async saveSettings() {
    const iu = $('#ad-install').value.trim();
    if (iu && !okInstallUrl(iu)) return toast(iu.length > 500 ? '앱 설치 링크가 너무 깁니다(500자 이하). 짧은 주소를 넣어 주세요.' : '앱 설치 링크는 https:// 로 시작하는 올바른 주소여야 합니다.');
    const mu = $('#ad-manual').value.trim();
    if (mu && !okInstallUrl(mu)) return toast(mu.length > 500 ? '설명서 링크가 너무 깁니다(500자 이하).' : '설명서 링크는 https:// 로 시작하는 올바른 주소여야 합니다.');
    await mutate(
      'saveSettings',
      {
        settings: {
          churchName: $('#ad-church').value.trim() || '송내사랑의교회',
          deptName: $('#ad-dept').value.trim().slice(0, 30),
          parts: [...new Set($('#ad-parts').value.split(',').map((x) => x.trim().slice(0, 20)).filter(Boolean))].slice(0, 10).join(',') || '1부,2부',
          rule_attend: ruleNum($('#ad-ra').value),
          autoLiturgy: $('#ad-lit').checked ? 'Y' : 'N',
          rule_qt: ruleNum($('#ad-rq').value),
          installUrl: iu,
          manualUrl: mu,
        },
      },
      '설정을 저장했습니다.'
    );
  },
  async year(el) {
    if (yearBusy) return;
    const target = Number(el.dataset.v);
    if (target === state.ui.year) return;
    yearBusy = true;
    state.ui.loadYear = target; // 받아오는 동안 지금 화면·자료는 그대로
    toast(`${target}년 출석부를 불러오는 중…`);
    try {
      const ok = await pull(true);
      if (ok && state.ui.year === target) toast(`${target}년 출석부를 불러왔습니다.`);
      else toast('연도를 바꾸지 못했습니다: ' + (state.lastError || '연결 오류'));
    } finally {
      state.ui.loadYear = null;
      yearBusy = false;
      render();
    }
  },
  /** 카카오톡은 전화번호로 바로 대화방을 열 수 없어서: 번호를 복사하고 카카오톡을 연다 */
  async kakao(el) {
    // 자동 복사가 안 되면 '직접 복사' 창을 띄우고 카카오톡은 열지 않는다
    if (!(await copyText(el.dataset.p, '번호를 복사했습니다. 카카오톡 친구 찾기(연락처로 추가)에 붙여넣으세요.'))) return;
    const C = window.Capacitor;
    const K = C && ((C.Plugins && C.Plugins.Kakao) || (C.isNativePlatform && C.isNativePlatform() && C.registerPlugin ? C.registerPlugin('Kakao') : null));
    if (!K) {
      if (C && C.isNativePlatform && C.isNativePlatform()) toast('번호를 복사했습니다. 카카오톡을 직접 열어 붙여넣으세요.');
      return; // 폰 앱에서만 카카오톡을 연다
    }
    setTimeout(() => K.open().then((r) => r && r.opened === false && toast('카카오톡이 설치돼 있지 않아 플레이스토어를 엽니다.')).catch(() => toast('카카오톡을 열 수 없습니다.')), 500);
  },
  async invite() {
    const text = inviteText();
    if (!text) return;
    if (!(await installLinkOk())) return;
    try {
      const C = window.Capacitor;
      const native = C && C.isNativePlatform && C.isNativePlatform();
      const K = native ? (C.Plugins && C.Plugins.Kakao) || (C.registerPlugin ? C.registerPlugin('Kakao') : null) : null;
      if (K && K.share) {
        const r = await K.share({ text });
        if (r && r.via === 'chooser') toast('카카오톡을 바로 열 수 없어 보내기 창을 열었습니다.');
        return;
      }
    } catch (e) {
      /* 아래 대체 방법으로 */
    }
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    copyText(text, '초대 메시지를 복사했습니다. 카카오톡 대화방에 붙여넣어 보내 주세요.');
  },
  /** 문자 앱을 열고 초대 메시지를 채워 둔다 (받는 사람은 문자 앱에서 고름) */
  async inviteSms() {
    const text = inviteText();
    if (!text) return;
    if (!(await installLinkOk())) return;
    try {
      window.location.href = 'sms:?body=' + encodeURIComponent(text);
    } catch (e) {
      copyText(text, '문자 앱을 열 수 없어 초대 메시지를 복사했습니다. 문자에 붙여넣어 보내 주세요.');
    }
  },
  copyLink: () => copyText(encodeLink(), '연결 문자열을 복사했습니다. 선생님들께 카톡으로 보내 주세요. 앱에 붙여넣고 회원가입 → 관리자 승인 순서입니다.'),
  async logout() {
    if (Object.keys(state.pending).length && !(await confirmBox('아직 서버에 저장되지 않은 출석 기록이 있습니다. 그래도 로그아웃할까요? (저장 안 된 기록은 사라집니다)', '로그아웃'))) return;
    const url = DEMO() ? (window.APP_CONFIG || {}).apiUrl || '' : state.cfg.url;
    clearLocal();
    state.cfg = { url, token: '', me: null, name: '' };
    LS.set('ss_cfg', state.cfg);
    state.authMsg = '';
    state.ui.setupMode = 'login';
    render();
  },
  setupServer() {
    state.ui.showServer = !state.ui.showServer;
    state.ui.setupUrl = '';
    state.authMsg = '';
    render();
  },
  setupMode(el) {
    const u = $('#su-url');
    if (u) state.ui.setupUrl = u.value.trim();
    state.ui.setupMode = el.dataset.v;
    state.authMsg = '';
    render();
  },
  async doLogin(el) {
    let url;
    try {
      url = readServerField();
    } catch (e) {
      return toast(e.message);
    }
    const phone = $('#lg-phone').value.trim();
    const pw = $('#lg-pw').value;
    if (!phone || !pw) return toast('연락처와 비밀번호를 입력하세요.');
    el.disabled = true;
    el.textContent = '확인 중…';
    const prev = state.cfg;
    try {
      state.cfg = { url, token: '' };
      const j = await api('login', { phone, pw });
      LS.set('ss_lastPhone', phone);
      state.cfg = prev;
      if (j.status !== 'ok') {
        state.cfg = Object.assign({}, prev, { url });
        LS.set('ss_cfg', state.cfg);
        state.ui.setupMode = 'pending';
        return render();
      }
      await loginDone(url, j.token, j.me);
    } catch (e) {
      state.cfg = prev;
      toast(e.message);
      el.disabled = false;
      el.textContent = '로그인';
    }
  },
  async doSignup(el) {
    let url;
    try {
      url = readServerField();
    } catch (e) {
      return toast(e.message);
    }
    const f = { name: $('#sg-name').value.trim(), role: $('#sg-role').value, teach: TEACH_ROLES.includes($('#sg-role').value) && $('#sg-teach').checked ? 'Y' : '', birth: birthFieldValue('sg'), phone: $('#sg-phone').value.trim(), pw: $('#sg-pw').value };
    if (!f.name) return toast('성함을 입력하세요.');
    if (f.birth === null) return toast(BIRTH_BAD);
    if (f.phone.replace(/[^0-9]/g, '').length < 9) return toast('연락처를 정확히 입력하세요.');
    if (f.pw.length < 4) return toast('비밀번호는 4자 이상으로 정하세요.');
    if (f.pw !== $('#sg-pw2').value) return toast('비밀번호 확인이 다릅니다.');
    if (!$('#sg-agree').checked) {
      $('#sg-agree').closest('.agree-box').scrollIntoView({ block: 'center', behavior: 'smooth' });
      return toast('개인정보 수집·이용에 동의해 주세요.');
    }
    f.agree = 'Y';
    if (state.signupPhoto && state.signupPhoto.data) f.photo = state.signupPhoto.data;
    el.disabled = true;
    el.textContent = '신청 중…';
    const prev = state.cfg;
    try {
      state.cfg = { url, token: '' };
      const j = await api('signup', f);
      state.cfg = prev;
      LS.set('ss_lastPhone', f.phone);
      if (j.status === 'ok') {
        await loginDone(url, j.token, j.me);
        toast('첫 가입자라 임시 관리자로 등록되었습니다. 전도사·부장·총무님이 승인되면 그분들이 관리자가 됩니다.');
      } else {
        state.cfg = Object.assign({}, prev, { url });
        LS.set('ss_cfg', state.cfg);
        state.ui.setupMode = 'pending';
        render();
      }
    } catch (e) {
      state.cfg = prev;
      toast(e.message);
      el.disabled = false;
      el.textContent = '가입 신청';
    }
  },
  async setupDemo() {
    clearLocal();
    state.cfg = { url: 'demo', token: 'demo', me: null, name: '' };
    LS.set('ss_cfg', state.cfg);
    LS.set('ss_owner', 'dme');
    state.ui.tab = 'home';
    await pull(true);
  },
  meEdit: () => openMeEdit(),
  guide: (el) => openGuide(el.dataset.v),
  setFont: (el) => {
    applyFont.cur = applyFont(el.dataset.v);
    LS.set('ss_font', applyFont.cur);
    render();
  },
  memberView: (el) => openMemberView(el.dataset.id),
  memberAdmin: (el) => openMemberAdmin(el.dataset.id),
  approveOpen: (el) => openApprove(el.dataset.id),
  async memberRemove(el) {
    const m = memberById(el.dataset.id);
    if (!m) return;
    const pending = m.status === 'pending';
    const msg = pending ? `${m.name} 님의 가입 신청을 거절할까요?` : `${m.name} 선생님을 강제 탈퇴시킬까요? 즉시 앱 접속이 끊기고, 회원 정보(이름·연락처·생일·사진·비밀번호)는 바로 파기되어 되살릴 수 없습니다. 다시 쓰려면 새로 가입·승인을 받아야 합니다. (지금까지 입력한 출석·달란트 기록과 거기 적힌 입력자 이름은 기록 보유기간 2년 동안 남습니다)`;
    if (await confirmBox(msg, pending ? '거절' : '강제 탈퇴')) await mutate('removeMember', { id: m.id, expect: m.status }, pending ? '가입 신청을 거절했습니다.' : '탈퇴 처리했습니다.');
    else if (el.dataset.back) openMemberAdmin(m.id);
  },
  stuProfile: (el) => openStudentProfile(el.dataset.id || el.dataset.sid),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.act];
  if (fn) {
    e.preventDefault();
    fn(el, e);
  }
});

/* ───────────── 체험 모드 (서버 없이 폰에만 저장) ───────────── */
function demoDb() {
  let db = LS.get('ss_demo_db', null);
  if (!db || !db.members) {
    const today = now();
    const y = today.getFullYear();
    const mem = (id, name, role, birth, phone, extra) => Object.assign({ id, name, role, birth, phone, photo: '', status: 'ok', admin: '', classId: '', at: '' }, extra || {});
    db = {
      settings: { churchName: '송내사랑의교회', deptName: '유년부', parts: '1부,2부', rule_attend: 1, rule_late: 1, rule_qt: 1 },
      members: [
        mem('dme', '체험관리자', '총무(1부)', '1985-03-21', '010-0000-0000', { admin: 'Y' }),
        mem('dm1', '박요한', '전도사', '1988-07-02', '010-1111-2222', { admin: 'Y' }),
        mem('dm2', '김은혜', '부장집사(1부)', '1975-11-15', '010-2222-3333', { admin: 'Y' }),
        mem('dm3', '이사랑', '부장집사(2부)', '음력 08-15', '010-3333-4444', { admin: 'Y' }),
        mem('dm4', '정소망', '회계', '1982-09-30', '010-4444-5555', { teach: 'Y', classId: 'c2' }),
        mem('dm5', '최믿음', '교사', '1990-01-12', '010-5555-6666', { classId: 'c1' }),
        mem('dm6', '한기쁨', '교사', '1995-06-25', '010-6666-7777', { classId: 'c2' }),
        mem('dm7', '윤새벽', '교사', '1998-12-03', '010-7777-8888', { status: 'pending' }),
      ],
      photos: {},
      classes: [
        { id: 'c1', name: '유년부 1반', dept: '1부', teacher: '최믿음', order: 1 },
        { id: 'c2', name: '유년부 2반', dept: '2부', teacher: '한기쁨', order: 2 },
      ],
      students: ['김하늘', '이소망', '박믿음', '최기쁨', '정평강', '한빛나', '윤온유', '서충성'].map((n, i) => ({
        id: 's' + i,
        classId: i < 4 ? 'c1' : 'c2',
        name: n,
        grade: `${(i % 3) + 1}학년`,
        birth: `20${17 + (i % 3)}-${pad((i % 12) + 1)}-1${i}`,
        phone: `010-90${i}0-12${i}4`,
        parent: '어머니',
        momPhone: `010-90${pad(i)}-12${pad(i)}`,
        dadPhone: i % 2 ? `010-80${pad(i)}-34${pad(i)}` : '',
        address: '체험시 은혜구 사랑로 ' + (i + 1),
        note: '',
        active: 'Y',
        order: i,
        photo: '',
      })),
      records: [],
      notices: [
        { id: 'n1', at: new Date().toISOString(), author: '박요한', authorId: 'dm1', cat: '공지', target: '', title: '이번 주 교사 기도회 안내', body: '주일 오전 9시 교육관에서 교사 기도회가 있습니다.', pin: 'Y' },
        { id: 'n2', at: new Date(Date.now() - 86400000).toISOString(), author: '정소망', authorId: 'dm4', cat: '행사·일정', target: '', title: `${y}년 달란트 시장`, body: '12월 마지막 주일에 달란트 시장이 열립니다.', pin: '' },
      ],
      spends: [],
    };
    sundaysOf(y, today.getMonth() + 1)
      .filter((d) => d < ymd(today))
      .forEach((d) => db.students.forEach((s, i) => db.records.push({ key: `${d}|${s.id}`, date: d, sid: s.id, att: i % 5 === 0 ? 'X' : 'O', qt: i % 3 ? 1 : 0, award: '', bonus: 0, memo: '' })));
    LS.set('ss_demo_db', db);
  }
  if (!db.events) {
    const y = now().getFullYear();
    db.events = [
      { id: 'de1', date: `${y}-01-04`, end: '', title: '신년 감사예배', kind: '교회', note: '' },
      { id: 'de2', date: `${y}-05-03`, end: '', title: '어린이주일 · 달란트 시장', kind: '교회학교', note: '' },
      { id: 'de3', date: `${y}-07-24`, end: `${y}-07-26`, title: '여름성경학교', kind: '교회학교', note: '체험용 예시' },
      { id: 'de4', date: `${y}-12-20`, end: '', title: '성탄 발표회 연습', kind: '교회학교', note: '' },
      { id: 'de5', date: `${y}-12-27`, end: '', title: '교사 송년 모임', kind: '교회', note: '' },
    ];
    db.requests = [{ id: 'dr1', date: thisSunday(), sid: 's5', amount: 3, reason: '친구 전도 (체험용 예시)', fromId: 'dm5', fromName: '최믿음', toId: 'dme', toName: '체험관리자', status: 'wait', at: new Date().toISOString() }];
    LS.set('ss_demo_db', db);
  }
  return db;
}
async function demoApi(action, p) {
  const db = demoDb();
  const up = (arr, it, k = 'id') => {
    const i = arr.findIndex((x) => x[k] === it[k]);
    if (i >= 0) arr[i] = Object.assign({}, arr[i], it);
    else arr.push(it);
  };
  const del = (name, id) => (db[name] = db[name].filter((x) => x.id !== id));
  const nowIso = new Date().toISOString();
  // 관리자 = 승인된 전도사·부장집사·총무 (서버 adminIds_ 와 같은 규칙)
  const fixAdmin = () => db.members.forEach((m) => (m.admin = m.status === 'ok' && LEADER_ROLES.includes(m.role) ? 'Y' : ''));
  const leadLeft = (list) => list.some((m) => m.status === 'ok' && LEADER_ROLES.includes(m.role));
  // 체험 계정(dme)은 늘 관리자 직분 — 예전 체험 자료에서 교사 등으로 바뀌었으면 비어 있는 관리자 직분으로 되돌림
  let demoMigrated = false;
  // 예전 체험 자료의 '총무'(1명) → 1부·2부로 나뉜 뒤의 '총무(1부)' (서버 migrateChongmu_ 와 같은 규칙: 승인된 분 먼저)
  if (db.members.some((m) => m.role === '총무')) {
    const taken = new Set(db.members.filter((m) => m.status === 'ok' && /^총무\([12]부\)$/.test(m.role)).map((m) => m.role));
    [...db.members.filter((m) => m.role === '총무' && m.status === 'ok'), ...db.members.filter((m) => m.role === '총무' && m.status !== 'ok')].forEach((m) => {
      const r = !taken.has('총무(1부)') ? '총무(1부)' : !taken.has('총무(2부)') ? '총무(2부)' : '교사';
      if (m.status === 'ok' && r !== '교사') taken.add(r);
      m.role = r;
      if (r === '교사') m.teach = '';
    });
    demoMigrated = true;
  }
  const dmeRow = db.members.find((m) => m.id === 'dme');
  if (dmeRow && !LEADER_ROLES.includes(dmeRow.role)) {
    const free = LEADER_ROLES.find((r) => !db.members.some((m) => m.status === 'ok' && m.role === r));
    if (!free) db.members.forEach((m) => m.status === 'ok' && m.role === '총무(1부)' && Object.assign(m, { role: '교사', teach: '' }));
    Object.assign(dmeRow, { role: free || '총무(1부)', status: 'ok' });
    demoMigrated = true;
  }
  fixAdmin();
  if (demoMigrated) LS.set('ss_demo_db', db);
  const meRow = db.members.find((m) => m.id === 'dme');
  const res = { ok: true };
  switch (action) {
    case 'ping':
      res.me = meRow;
      break;
    case 'roles':
      res.taken = SOLO_ROLES.filter((r) => db.members.some((m) => m.status === 'ok' && m.role === r));
      break;
    case 'load':
      return Object.assign(res, {
        me: meRow,
        settings: db.settings,
        members: db.members.filter((m) => m.status !== 'removed'),
        classes: db.classes,
        students: db.students,
        records: db.records.filter((r) => r.date.startsWith(String(p.year))),
        notices: db.notices.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))),
        spends: db.spends.filter((r) => String(r.date).startsWith(String(p.year))),
        requests: db.requests || [],
        events: (db.events || []).filter((e) => e.date <= `${Number(p.year) + 1}-02-15` && (e.end || e.date) >= `${p.year}-01-01`),
      });
    case 'saveRequest': {
      db.requests = db.requests || [];
      const to = db.members.find((m) => m.id === p.item.toId);
      if (!db.requests.some((x) => x.id === p.item.id))
        db.requests.push(Object.assign({}, p.item, { fromId: 'dme', fromName: meRow.name, toName: to ? to.name : '', status: 'wait', at: nowIso }));
      break;
    }
    case 'answerRequest': {
      const r = (db.requests || []).find((x) => x.id === p.id);
      if (!r || r.status !== 'wait') throw new Error('이미 처리된 요청입니다.');
      if (p.accept) {
        const key = `${r.date}|${r.sid}`;
        const rec = db.records.find((x) => x.key === key);
        if (rec) rec.bonus = round2(num(rec.bonus) + num(r.amount));
        else db.records.push({ key, date: r.date, sid: r.sid, att: '', qt: 0, award: '', bonus: num(r.amount), memo: '' });
      }
      Object.assign(r, { status: p.accept ? 'ok' : 'no', doneBy: meRow.name, doneAt: nowIso });
      break;
    }
    case 'cancelRequest':
      db.requests = (db.requests || []).filter((x) => x.id !== p.id);
      break;
    case 'saveEvents':
      db.events = db.events || [];
      p.items.forEach((it) => up(db.events, it));
      break;
    case 'deleteEvent':
      db.events = (db.events || []).filter((x) => x.id !== p.id);
      break;
    case 'photos':
      res.photos = {};
      (p.keys || []).forEach((k) => db.photos[k] && (res.photos[k] = db.photos[k]));
      return res;
    case 'savePhoto': {
      const key = photoKey(p.kind, p.id);
      const v = p.data ? String(Date.now()) : '';
      if (p.data) db.photos[key] = { d: p.data, v };
      else delete db.photos[key];
      up(p.kind === 'member' ? db.members : db.students, { id: p.id, photo: v });
      res.v = v;
      break;
    }
    case 'updateMe':
      up(db.members, { id: 'dme', name: p.name, birth: p.birth, phone: p.phone });
      res.me = db.members.find((m) => m.id === 'dme');
      break;
    case 'approveMember': {
      const pm = db.members.find((m) => m.id === p.id);
      if (!pm || pm.status !== 'pending') throw new Error('승인 대기 중인 회원이 아닙니다.');
      if (p.fromRole !== undefined && String(p.fromRole) !== String(pm.role || '')) throw new Error('신청 직분이 바뀌었습니다. 새로고침 후 다시 해 주세요.');
      if (SOLO_ROLES.includes(p.role) && db.members.some((m) => m.status === 'ok' && m.role === p.role && m.id !== p.id)) throw new Error(p.role + ' 직분은 이미 다른 분이 맡고 있습니다.');
      up(db.members, { id: p.id, status: 'ok', role: p.role, teach: p.teach, classId: p.classId, admin: LEADER_ROLES.includes(p.role) ? 'Y' : '' });
      break;
    }
    case 'updateMember':
      if (SOLO_ROLES.includes(p.role) && db.members.some((m) => m.status === 'ok' && m.role === p.role && m.id !== p.id)) throw new Error(p.role + ' 직분은 이미 다른 분이 맡고 있습니다.');
      if (!leadLeft(db.members.map((m) => (m.id === p.id ? Object.assign({}, m, { role: p.role }) : m)))) throw new Error('관리자(전도사·부장집사·총무)가 최소 1명은 있어야 합니다.');
      if (p.id === 'dme' && !LEADER_ROLES.includes(p.role)) throw new Error('체험 계정은 관리자 직분(전도사·부장·총무)만 고를 수 있습니다.');
      up(db.members, { id: p.id, role: p.role, teach: p.teach, classId: p.classId, admin: LEADER_ROLES.includes(p.role) ? 'Y' : '' });
      break;
    case 'removeMember':
      if (p.id === 'dme') throw new Error('자기 자신은 탈퇴시킬 수 없습니다.');
      if (!leadLeft(db.members.filter((m) => m.id !== p.id))) throw new Error('관리자(전도사·부장집사·총무)가 최소 1명은 있어야 합니다.');
      db.members = db.members.filter((m) => m.id !== p.id); // 탈퇴 즉시 파기
      delete db.photos['m_' + p.id];
      break;
    case 'resetPassword':
      break;
    case 'saveRecords':
      p.records.forEach((r) => up(db.records, Object.assign({}, r, { key: `${r.date}|${r.sid}`, by: meRow.name, at: nowIso }), 'key'));
      break;
    case 'saveClass':
      up(db.classes, p.item);
      break;
    case 'deleteClass':
      if (db.students.some((s) => s.classId === p.id)) throw new Error('이 반에 학생이 있습니다.');
      del('classes', p.id);
      break;
    case 'saveStudent':
      up(db.students, p.item);
      break;
    case 'saveStudents':
      p.items.forEach((it) => up(db.students, it));
      break;
    case 'deleteStudent':
      del('students', p.id);
      break;
    case 'saveNotice': {
      if (!NOTICE_ROLES.includes(meRow.role) && meRow.admin !== 'Y') throw new Error('공지는 전도사·부장·총무·회계만 쓸 수 있습니다.');
      const old = db.notices.find((n) => n.id === p.item.id);
      up(db.notices, Object.assign({}, p.item, { author: old ? old.author : meRow.name, authorId: old ? old.authorId : 'dme', at: old ? old.at : nowIso }));
      break;
    }
    case 'deleteNotice':
      del('notices', p.id);
      break;
    case 'saveSpend':
      if (!(num(p.item.amount) > 0)) throw new Error('사용 달란트는 0보다 커야 합니다.');
      up(db.spends, Object.assign({}, p.item, { by: meRow.name, at: nowIso }));
      break;
    case 'deleteSpend':
      del('spends', p.id);
      break;
    case 'saveSettings':
      Object.assign(db.settings, p.settings);
      break;
    default:
      throw new Error('알 수 없는 요청');
  }
  fixAdmin();
  LS.set('ss_demo_db', db);
  return res;
}

/* ───────────── 안드로이드 뒤로가기 · 앱 재개 ───────────── */
let lastBack = 0;
let lastSunday = thisSunday();
function setupNative() {
  const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (!App) return;
  App.addListener('backButton', () => {
    const crop = $$('.crop-ov [data-c=no]').pop();
    if (crop) return crop.click(); // 사진 맞추기 화면은 뒤로 가기 = 취소
    if (!$('#modal').hidden) return closeModal();
    if (state.ui.tab !== 'home' && !document.body.classList.contains('no-chrome')) {
      state.ui.tab = 'home';
      return render();
    }
    if (Date.now() - lastBack < 2000) {
      flush(true).finally(() => App.exitApp());
      return;
    }
    lastBack = Date.now();
    const n = Object.keys(state.pending).length;
    toast(n ? `저장 대기 ${n}건 — 한 번 더 누르면 저장 시도 후 종료` : '한 번 더 누르면 종료합니다.');
    if (n) flush(true);
  });
  App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      const ts = thisSunday();
      if (ts !== lastSunday) {
        const wasCurrent = Number(lastSunday.slice(0, 4)) === state.ui.year;
        lastSunday = ts;
        if (wasCurrent && Number(ts.slice(0, 4)) !== state.ui.year && canSync()) {
          ACTIONS.year({ dataset: { v: Number(ts.slice(0, 4)) } }); // 새해: 보던 '올해'를 새 연도로
        } else if (Number(ts.slice(0, 4)) === state.ui.year) {
          state.ui.month = Number(ts.slice(5, 7));
          state.ui.date = ts;
          toast(`이번 주일(${md(ts)})로 바꿨습니다.`);
        }
        render();
      }
    }
    if (isActive && canSync() && Date.now() - state.lastSync > 60000) pull(true);
    else if (!isActive) flush(true);
  });
}

window.addEventListener('online', () => canSync() && flush(true));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush(true);
});
setInterval(() => {
  if (canSync() && Object.keys(state.pending).length) flush(true);
}, 30000);

/* ───────────── 시작 ───────────── */
setupNative();
// 폰에 저장된 자료가 다른 연도면, 화면도 그 연도로 맞춘 뒤(빈 출석부로 보이지 않게) 올해로 전환
const cachedYear = Number(state.data.year) || state.ui.year;
if (cachedYear !== state.ui.year && (state.data.students || []).length) applyYear(cachedYear);
render();
if (canSync()) {
  if (state.ui.year !== Number(startSunday.slice(0, 4))) ACTIONS.year({ dataset: { v: Number(startSunday.slice(0, 4)) } });
  else pull(true);
}
