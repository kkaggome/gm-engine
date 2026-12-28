// GM 调度引擎 · 活世界（NPC Life）单向只读联动桥接层（v1.0.14 · protocolVersion: 1）
// 红线：零强依赖、100% 单向只出不进、每次返回全新深拷贝、不碰抽签/重放/AI写手底盘。

const GM_BRIDGE_PROTOCOL_VERSION = 1;

function gmBridgeClone(val) {
  try {
    if (typeof structuredClone === 'function') return structuredClone(val);
  } catch (e) {}
  try {
    return JSON.parse(JSON.stringify(val));
  } catch (e2) {
    return val;
  }
}

function gmBridgeHostWin() {
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      return window.parent;
    }
  } catch (e) {}
  if (typeof window !== 'undefined') return window;
  return globalThis;
}

function gmBridgeContext(win) {
  try {
    const st = (win && win.SillyTavern) || (typeof SillyTavern !== 'undefined' ? SillyTavern : null) || globalThis.SillyTavern;
    if (st && typeof st.getContext === 'function') return st.getContext() || null;
  } catch (e) {}
  return null;
}

function gmBridgeRenderCalText(hol) {
  if (!hol || typeof hol !== 'object') return '';
  const T = (typeof gmTplMap === 'function') ? gmTplMap(true) : (typeof TPL_DEF !== 'undefined' ? TPL_DEF : {});
  const L = [];
  const birthdays = Array.isArray(hol.生日) ? hol.生日 : [];
  if (birthdays.length) {
    L.push('【生日备忘】' + birthdays.map(function (b) {
      return b.名 + '（' + b.起 + '，' + (b.左 ? '还有' + b.左 + '天' : '今天') + '）';
    }).join('、'));
  }
  const nowList = Array.isArray(hol.现在) ? hol.现在 : [];
  const soonList = Array.isArray(hol.临近) ? hol.临近 : [];
  if (nowList.length) {
    const nowTxt = nowList.map(function (h) {
      return h.名 + '（' + h.起 + '~' + h.止 + (h.法定 > 0 ? '，休' + h.法定 + '天' : '') + '，剩' + h.剩 + '天）';
    }).join('；');
    const mood = nowList[0].文 + (nowList.length > 1 ? ' / ' + nowList[1].文 : '');
    if (typeof gmTplPush === 'function') gmTplPush(L, T, 'cal_now', { 列表: nowTxt, 氛围: mood });
    else L.push('【正在过节】' + nowTxt + '｜氛围：' + mood);
  } else if (soonList.length) {
    const soonTxt = soonList.map(function (h) {
      return h.名 + '（' + h.左 + '天后，' + h.起 + '）';
    }).join('、');
    if (typeof gmTplPush === 'function') gmTplPush(L, T, 'cal_soon', { 列表: soonTxt });
    else L.push('【临近】' + soonTxt);
  }
  return L.join('\n').trim();
}

function gmBuildNpcLifeSnapshot(opts) {
  const win = gmBridgeHostWin();
  const ctx = gmBridgeContext(win);
  const chatId = String((ctx && ctx.chatId) || '').trim();
  const floorId = (ctx && Array.isArray(ctx.chat) && ctx.chat.length > 0) ? (ctx.chat.length - 1) : -1;
  const ver = (typeof GM_ENGINE_VERSION !== 'undefined') ? String(GM_ENGINE_VERSION) : '1.0.14';

  let g = {};
  try { g = (typeof gmGlobRead === 'function') ? (gmGlobRead() || {}) : {}; } catch (e) {}
  const engineOn = g.gm_engine_off !== true;
  const linkOn = (typeof gmNpcLifeOn === 'function') ? gmNpcLifeOn(g) : Boolean(g.gm_output && g.gm_output.npcLife === true);
  const active = Boolean(engineOn && linkOn && !(opts && opts.forceDisabled === true));

  const base = {
    protocolVersion: GM_BRIDGE_PROTOCOL_VERSION,
    version: ver,
    chatId: chatId,
    floorId: floorId,
    enabled: active,
    coexistMode: 'collision',
    busy: false,
    turnMode: 'idle',
    acceptedNpcLifeEventId: '',
    storyDate: '',
    dateValid: false,
    calendar: {
      enabled: false,
      birthEnabled: false,
      holidayEnabled: false,
      templateName: '',
      today: [],
      upcoming: [],
      birthdays: [],
      calText: '',
    },
    darkThreads: [],
  };

  if (!active) return gmBridgeClone(base);

  let tree = {};
  try { tree = (typeof gmRead === 'function') ? (gmRead() || {}) : {}; } catch (eT) {}

  try {
    const world = (tree && tree.世界 && typeof tree.世界 === 'object') ? tree.世界 : {};
    const dateRaw = String(world.日期 || world.时间 || world.当前日期 || '').trim();
    const sw = (tree && tree.事件开关) || {};
    const flags = (typeof gmCalendarFlags === 'function') ? gmCalendarFlags(sw) : { birth: true, holiday: true };
    const cal = (typeof computeCalendar === 'function')
      ? computeCalendar(dateRaw, tree.生日 || null, tree.事件冷却 || {}, sw)
      : { ok: false, hol: { 现在: [], 临近: [], 生日: [] } };
    const hol = (cal && cal.hol) || {};
    const holNow = Array.isArray(hol.现在) ? hol.现在 : [];
    const holSoon = Array.isArray(hol.临近) ? hol.临近 : [];
    const bdays = Array.isArray(hol.生日) ? hol.生日 : [];

    base.storyDate = dateRaw;
    base.dateValid = Boolean(cal && cal.ok);
    base.calendar.enabled = Boolean(flags.birth || flags.holiday);
    base.calendar.birthEnabled = Boolean(flags.birth);
    base.calendar.holidayEnabled = Boolean(flags.holiday);
    base.calendar.templateName = (typeof gmCalendarCur === 'function') ? String(gmCalendarCur() || '') : '';

    if (cal && cal.ok && base.calendar.enabled) {
      base.calendar.today = bdays.filter(function (b) { return !b.左; }).map(function (b) {
        return b.名 + '（' + b.起 + '，今天）';
      }).concat(holNow.map(function (h) {
        return h.名 + '（' + h.起 + '~' + h.止 + (h.法定 > 0 ? '，休' + h.法定 + '天' : '') + '，剩' + h.剩 + '天）';
      }));
      base.calendar.upcoming = bdays.filter(function (b) { return Number(b.左) > 0; }).map(function (b) {
        return b.名 + '（' + b.起 + '，还有' + b.左 + '天）';
      }).concat(holSoon.map(function (h) {
        return h.名 + '（' + h.左 + '天后，' + h.起 + '）';
      }));
      base.calendar.birthdays = bdays.map(function (b) {
        return {
          name: String(b.名 || ''),
          isPlayer: b.玩家 === true,
          dateLabel: String(b.起 || ''),
          daysLeft: Number(b.左) || 0,
        };
      });
      base.calendar.calText = gmBridgeRenderCalText(hol);
    }
  } catch (eCal) {
    console.warn('[GM引擎][活世界桥接] 日历快照生成失败：', eCal);
  }

  try {
    const protoOn = (typeof gmProtoOn === 'function') ? gmProtoOn() : true;
    const darkOn = (typeof gmDarkOn === 'function') ? gmDarkOn() : true;
    if (protoOn && darkOn) {
      const rawList = (tree.GM调度 && Array.isArray(tree.GM调度.暗线)) ? tree.GM调度.暗线 : [];
      const pickField = function (item, field) {
        if (typeof gmDarkVal === 'function') return gmDarkVal(item, field);
        return (item && item[field] != null) ? String(item[field]).trim() : '';
      };
      base.darkThreads = rawList.filter(function (x) { return x && typeof x === 'object'; }).map(function (item) {
        const status = pickField(item, '状态') || '潜伏';
        const isCrit = status === '临界';
        return {
          name: pickField(item, '名称') || '未命名',
          status: status,
          truth: pickField(item, '真相') || '',
          surface: pickField(item, '表象') || '',
          clue: pickField(item, '线头') || '',
          trigger: isCrit ? (pickField(item, '引爆') || '') : '',
        };
      });
    }
  } catch (eDark) {
    console.warn('[GM引擎][活世界桥接] 暗线快照生成失败：', eDark);
  }

  return gmBridgeClone(base);
}

let gmBridgeApi = null;
function gmBridgeOwns(win, api) {
  return !!api && api === gmBridgeApi && win.GMEngineAPI === api &&
    (typeof GM_RUN === 'undefined' || win.__gmBridgeRun === GM_RUN);
}

function gmNpcLifeEmit(opts) {
  try {
    const win = gmBridgeHostWin();
    if (!gmBridgeOwns(win, gmBridgeApi)) return false;
    return gmBridgeSend(win, opts);
  } catch (e) { return false; }
}

function gmBridgeSend(win, opts) {
  try {
    const snap = gmBuildNpcLifeSnapshot(opts);
    const EvCtor = (win && typeof win.CustomEvent === 'function')
      ? win.CustomEvent
      : (typeof CustomEvent === 'function' ? CustomEvent : null);
    if (win && typeof win.dispatchEvent === 'function' && EvCtor) {
      win.dispatchEvent(new EvCtor('gm:dispatch-ready', { detail: snap }));
      return true;
    }
  } catch (e) {}
  return false;
}

function gmNpcLifeMount() {
  try {
    const api = Object.freeze({
      protocolVersion: GM_BRIDGE_PROTOCOL_VERSION,
      version: (typeof GM_ENGINE_VERSION !== 'undefined') ? String(GM_ENGINE_VERSION) : '1.0.14',
      getBridgeSnapshot: function () {
        return gmBuildNpcLifeSnapshot({forceDisabled: !gmBridgeOwns(gmBridgeHostWin(), api)});
      },
    });
    const win = gmBridgeHostWin();
    if (win) {
      try { win.GMEngineAPI = api; } catch (e0) {}
      try { if (typeof GM_RUN !== 'undefined') win.__gmBridgeRun = GM_RUN; } catch (e1) {}
    }
    if (globalThis !== win) {
      try { globalThis.GMEngineAPI = api; } catch (e2) {}
    }
    gmBridgeApi = api;
    gmNpcLifeEmit();
    return api;
  } catch (e) {
    console.warn('[GM引擎][活世界桥接] 挂载失败：', e);
    return null;
  }
}

function gmNpcLifeUnmount() {
  try {
    const win = gmBridgeHostWin();
    const api = gmBridgeApi;
    if (!gmBridgeOwns(win, api)) return false;
    // 先让旧引用失效，停用通知的同步监听器可能立即查询或挂载新实例。
    gmBridgeApi = null;
    gmBridgeSend(win, {forceDisabled: true});
    if (win.GMEngineAPI === api) {
      try { delete win.GMEngineAPI; } catch (e0) {}
      try { delete win.__gmBridgeRun; } catch (e1) {}
    }
    if (globalThis !== win && globalThis.GMEngineAPI === api) {
      try { delete globalThis.GMEngineAPI; } catch (e2) {}
    }
    return true;
  } catch (e) { return false; }
}

export { GM_BRIDGE_PROTOCOL_VERSION, gmBuildNpcLifeSnapshot, gmNpcLifeEmit, gmNpcLifeMount, gmNpcLifeUnmount };
