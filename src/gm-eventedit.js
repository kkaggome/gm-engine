// GM 调度引擎 · 事件编辑 + 导入导出（面板 UI）
// 复用 gmGlobRead/gmGlobWrite/gmEventDbEnsure/gmTailDbEnsure/gmPoolTailEnsure

function gmEvGetDoc() {
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent.document) return window.parent.document;
    if (typeof document !== 'undefined') return document;
  } catch (e) {}
  return null;
}

// 事件 key：正文 → 短 hash（内部用，对用户隐藏；只在创建时分配，后续编辑保持 ID）
function gmEvKey(t) {
  const s = String(t == null ? '' : t);
  let h = 0;
  for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) & 0x7fffffff; }
  return 'e' + h.toString(36);
}

// 生成唯一事件 id（兼容旧调用，现在统一用 gmEvKey）
// 保存事件库（整体写回全局变量）
async function gmEvWriteDb(db) {
  await gmGlobWrite({ [EVENT_DB_KEY]: db });
}

/* 2026-12-22：事件级落地轮数（land）。留空 = 不写 land 键（跟随池子）；填 1~20 整数 = 这条事件优先于池子设置。 */
function gmEvLandParse(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (s === '') return { ok: true, land: null };
  const n = Number(s);
  if (!Number.isFinite(n) || Math.floor(n) !== n || n < 1 || n > 20) {
    return { ok: false, land: null, msg: '落地轮数要填 1~20 的整数；留空 = 跟随池子' };
  }
  return { ok: true, land: n };
}
function gmEvLandPh(poolName) {
  let map = {};
  try { map = (typeof gmEvPoolLandMap === 'function') ? gmEvPoolLandMap() : {}; } catch (e) {}
  const n = Number(map && map[poolName]);
  return (Number.isFinite(n) && n >= 0) ? ('跟随池子 · 当前 ' + n + ' 轮') : '跟随池子';
}

// 加事件表单（弹出到面板里）
function gmEvShowAddForm(poolName) {
  const doc = gmEvGetDoc();
  if (!doc) return;
  let form = doc.getElementById('gmplug-evform');
  if (!form) {
    form = doc.createElement('div');
    form.id = 'gmplug-evform';
    form.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483401;background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:16px;width:min(92vw,420px);max-height:80vh;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.6)';
    (doc.documentElement || doc.body).appendChild(form);
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(null, form); } } catch (eP) {}
  }
  try { if (typeof gmUiThemeName === 'function') form.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
  /* ★ v0.73.4：事件不再能单独指定「尾部」——基调统一由池 / 子风味管（用户 2026-11-23 拍板）。
     改成能标「子风味」：表示这条事件是为哪个口味写的。
     ★ v0.88.0：这个标记**直接决定用哪套口味**（不是"只做标记"）——挂了就按该口味的基调/尺度/停顿走；
       不挂 = 跟随池基调（v0.88.0 起不再随机抽口味）。 */
  const flavorOptionsHtml = (function () {
    const list = (typeof gmPoolFlavorList === 'function') ? gmPoolFlavorList(poolName) : [];
    if (!list.length) { return ''; }
    let s = '<option value="">（不指定：跟随池基调）</option>';
    for (const f of list) { s += '<option value="' + gmP1Esc(f.名) + '">' + gmP1Esc(f.名) + '</option>'; }
    return s;
  })();
  form.innerHTML = `
    <h3 style="margin:0 0 10px;color:var(--acc)">加事件到「${gmP1Esc(poolName)}」</h3>
    <label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">事件正文（自然语言，可用 [char]/{{user}}）</label>
    <textarea id="gmplug-ev-t" rows="6" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px"></textarea>
    <label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">冷却（轮数）</label>
    <input id="gmplug-ev-cd" type="number" min="1" value="60" style="width:80px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:4px">
    <label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">落地轮数（留空 = 跟随池子；填 1~20 = 这条事件优先）</label>
    <input id="gmplug-ev-land" type="number" min="1" max="20" step="1" placeholder="${gmP1Esc(gmEvLandPh(poolName))}" style="width:190px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:4px">
    <label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">标签（打上后，标签定义会跟着事件一起拼进提示词；「一次性」是功能标签，不拼）</label>
    <div id="gmplug-formtagg"></div>
    ${flavorOptionsHtml ? ('<label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">子风味（挂了就用这个口味的基调/尺度/余韵；不挂 = 跟随池基调）</label>'
      + '<select id="gmplug-ev-sub" style="background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:4px">' + flavorOptionsHtml + '</select>') : ''}
    <div style="margin-top:14px;text-align:right">
      <button id="gmplug-ev-cancel" style="background:#555;color:var(--txt);border:1px solid #666;border-radius:4px;padding:6px 12px;cursor:pointer;margin-right:8px">取消</button>
      <button id="gmplug-ev-save" style="background:var(--acc);color:var(--onAcc);border:1px solid color-mix(in srgb, var(--acc) 55%, transparent);border-radius:4px;padding:6px 14px;cursor:pointer">保存</button>
    </div>
  `;
  if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(form); } else { form.style.display = 'block'; }
  gmTagSetFormTags([]);
  try { gmTagRenderPicker(); } catch (e) {}
  doc.getElementById('gmplug-ev-cancel').onclick = () => { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; } };
  doc.getElementById('gmplug-ev-save').onclick = async () => {
    const t = doc.getElementById('gmplug-ev-t').value.trim();
    if (!t) { await gmDlgAlert('[GM引擎] 事件正文不能为空'); return; }
    const cd = parseInt(doc.getElementById('gmplug-ev-cd').value, 10) || 60;
    const rLand = gmEvLandParse((doc.getElementById('gmplug-ev-land') || {}).value);
    if (!rLand.ok) { await gmDlgAlert('[GM引擎] ' + rLand.msg); return; }
    const subEl = doc.getElementById('gmplug-ev-sub');
    const sub = subEl ? String(subEl.value || '') : '';
    const tags = gmTagGetFormTags();
    // 「一次性」由标签决定
    const once = tags.indexOf('一次性') >= 0;
    const ev = { id: gmEvKey(t), cd, t };
    if (once) ev.once = true;
    if (tags.length) ev.tags = tags;
    if (sub) ev.sub = sub;
    if (rLand.land != null) ev.land = rLand.land;
    const db = await gmEventDbEnsure();
    if (!db[poolName]) db[poolName] = [];
    // ★ 去重：正文相同就判重复（不管 id 是否一致，真正实现「按正文去重」）
    const dup = db[poolName].some(e => String(e.t) === String(ev.t));
    if (dup) {
      await gmDlgAlert('[GM引擎] 这条正文已经在这个池里了，没有重复添加。\n怎么做：改几个字让它和原来不同，或直接用它。');
      if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
      return;
    }
    db[poolName].push(ev);
    await gmEvWriteDb(db);
    console.log('[GM引擎] 已加事件', ev.id, '到', poolName);
    if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
    // 刷新面板事件库
    try { gmUiRenderEventDb(db); } catch (e) {}
  };
}

// ── 池子归属：大标签（两层：大标签 → 池子）──
const POOL_TAG_KEY = 'gm_pool_tag';      // 全局变量 { 池名: 大标签 }
const POOL_LAND_KEY = 'gm_pool_land';    // 全局变量 { 池名: 落地轮数 }
const TAG_DEFAULT = '都市恋爱';
const TAG_GENERIC = '通用';

// v0.52.0：尾部标签的「名字兜底白名单」。
//   以前用 /^争执-/ 前缀判断"这是尾部标签"，副作用是用户自建「争执-表白」这类**元素**标签
//   会被误判成尾部（抽给写手时被排除，用户只觉得"我加的标签没生效"）。
//   改成精确名单：只认老数据里可能缺类型的那几个确切名字；用户随便加前缀不受影响。
//   （主判断仍然是标签的「类型」字段，这里只给类型为空的老数据兜底。）
const GM_TAIL_NAME_WHITELIST = { '争执-关系': 1, '争执-价值观': 1, '争执-相爱相杀': 1 };

// 当前生效的「池名 → 大标签」映射（没设过的按默认）
function gmEvPoolTagMap(db) {
  const g = gmGlobRead() || {};
  const saved = (g[POOL_TAG_KEY] && typeof g[POOL_TAG_KEY] === 'object') ? g[POOL_TAG_KEY] : {};
  const out = {};
  for (const p of Object.keys(db || {})) {
    if (p === '日程') continue;
    // v0.38.3：「AI 生成」是盲盒池，由「AI写」页专门管理，不再混进事件库的大类分组
    if (p === 'AI 生成') continue;
    out[p] = saved[p] || ((p === '超随机' || p === '超随机·大世界' || p === '自定义') ? TAG_GENERIC : TAG_DEFAULT);
  }
  return out;
}

// 改一个池子的大标签
async function gmEvSetPoolTag(poolName, tag) {
  try {
    const t = String(tag == null ? '' : tag).trim();
    if (!t) return false;
    const g = gmGlobRead() || {};
    const map = Object.assign({}, (g[POOL_TAG_KEY] && typeof g[POOL_TAG_KEY] === 'object') ? g[POOL_TAG_KEY] : {});
    map[poolName] = t;
    await gmGlobWrite({ [POOL_TAG_KEY]: map });
    console.log('[GM引擎] 池子「' + poolName + '」→ 大标签「' + t + '」');
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
    return true;
  } catch (e) { console.warn('[GM引擎] 改大标签失败：', e); return false; }
}

// ── 池子一句话简介（v0.47.1）──
// 只给面板看，**不进提示词**（写手那边有方向/尺度/尾部，够了）。
// 文案由用户 2026-11-19 亲自定稿；「自定义」在界面上叫「灵感池」，两个键都留一份。
// 用户可用全局变量 gm_pool_intro = {池名: 简介} 覆盖单条。
const GM_POOL_INTRO_DEF = {
  /* ★ 20261228（promote-pack）：与出厂包 GM事件库-出厂-20261228.json 的「池子简介」逐条一致。
     改简介请改包（或编辑器）再重建，不要只改这里。 */
  "异地": "专为异地/网恋写的事件素材，也可以临时改出差",
  "甜蜜": "日常撒糖瞬间",
  "裂缝": "看看[char]脆弱/私下的一面，不限于恋爱，有队友也可试试",
  "治愈": "回避型推荐：被看见和安全感重建",
  "异常": "硬核规则异变与怪谈侵入",
  "钩子": "抛出一件让玩家不得不追下去的事",
  "主动": "char主动推动关系或处境",
  "meta": "一些AI RP向元叙事和玩梗事件",
  "番外": "与主线并行的小段，给主线送叙事素材",
  "IF线": "平行世界的可能。考虑到上下文必定影响模型，建议主线后再开",
  "日常互动": "生活中的一些小事、惊喜或惊吓",
  "暴雷": "前任、虐心、竞争者等暴雷事件",
  "历事": "节日与生日播报（不是事件池，走日历抢占）",
  "日程": "节日与生日播报（不是事件池，走日历抢占）",
  "狗血": "戏剧性冲突，含常见小说套路",
  "日轻": "轻小说式社死搞笑和幸运色狼",
  "涩涩": "亲密与感官越界方向",
  "超随机": "品鉴模型创意的随机组合",
  "灵感池": "你想要的",
  "AI生成": "AI写事件存入的库，收编后的事件会进对应池不在这里",
  "队友互动": "给玩家整点队友好感度事件",
  "奇观·幻想风景": "鉴赏奇观，旅行再开，不然会怪",
  "脑洞小剧场": "纯脑洞番外，偏轻松搞笑，正剧最好结束再开",
  "争执·关系": "角色间的真实摩擦",
  "自定义": "只属于你自己的",
  "互相了解": "一点聊天或互相了解的素材",
  "争执·价值观": "角色立场展示或交锋",
  "环境动向": "给世界一点动向",
  "人际博弈": "人心算计或利益博弈",
  "未知遭遇": "一些探索流遭遇",
  "轻松一刻": "温馨休息喘口气",
  "资源运转": "资源资材的经营管理",
  "突发情况": "给玩家一点突发情况，偏战斗生存，恋爱别开",
  "恶搞支线": "无厘头恶搞支线",
  "各种玩梗": "致敬一些经典",
  "日常·通用": "通用生活切面与烟火气",
  "超随机·大世界": "品鉴波澜起伏的剧情进展（大世界推荐）",
};

function gmEvPoolIntro(poolName) {
  try {
    const g = gmGlobRead() || {};
    const m = (g['gm_pool_intro'] && typeof g['gm_pool_intro'] === 'object') ? g['gm_pool_intro'] : {};
    const v = m[poolName];
    if (typeof v === 'string' && v.trim()) { return v.trim(); }
    const baseIntro = g.gm_official_updates?.events?.base?.cfg?.gm_pool_intro;
    if (baseIntro && Object.prototype.hasOwnProperty.call(baseIntro, poolName)) return baseIntro[poolName] || '';
    const baseDb = g.gm_official_updates?.events?.base?.db;
    if (baseDb && Object.prototype.hasOwnProperty.call(baseDb, poolName)) return '';
    return GM_POOL_INTRO_DEF[poolName] || '';
  } catch (e) { return GM_POOL_INTRO_DEF[poolName] || ''; }
}

// ★ v0.70.7：池级「余韵轮数」（0 = 这个池不进余韵期；留空/没设 = 跟随设置页的全局 N）
const POOL_QUIET_KEY = 'gm_pool_quiet';
function gmEvPoolQuietMap() {
  try {
    const g = gmGlobRead() || {};
    return (g[POOL_QUIET_KEY] && typeof g[POOL_QUIET_KEY] === 'object') ? JSON.parse(JSON.stringify(g[POOL_QUIET_KEY])) : {};
  } catch (e) { return {}; }
}
async function gmEvSetPoolQuiet(poolName, n) {
  try {
    const map = gmEvPoolQuietMap();
    const raw = String(n == null ? '' : n).trim();
    if (raw === '') {
      delete map[poolName];                       // 留空 = 跟随全局
      await gmGlobWrite({ [POOL_QUIET_KEY]: map });
      console.log('[GM引擎] 池子「' + poolName + '」余韵轮数 → 跟随全局');
    } else {
      const v = parseInt(raw, 10);
      if (isNaN(v) || v < 0) { await gmDlgAlert('[GM引擎] 余韵轮数填 0~10（0 = 这个池不进余韵期）'); return false; }
      map[poolName] = Math.min(10, v);
      await gmGlobWrite({ [POOL_QUIET_KEY]: map });
      console.log('[GM引擎] 池子「' + poolName + '」余韵轮数 = ' + map[poolName]);
    }
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
    return true;
  } catch (e) { console.warn('[GM引擎] 改余韵轮数失败：', e); return false; }
}

// 读取/写入「池子落地轮数」
function gmEvPoolLandMap() {
  try {
    const g = gmGlobRead() || {};
    return (g[POOL_LAND_KEY] && typeof g[POOL_LAND_KEY] === 'object') ? JSON.parse(JSON.stringify(g[POOL_LAND_KEY])) : {};
  } catch (e) { return {}; }
}
async function gmEvSetPoolLand(poolName, n) {
  try {
    const v = parseInt(n, 10);
    if (isNaN(v) || v < 1) { await gmDlgAlert('[GM引擎] 落地轮数至少 1'); return false; }
    const map = gmEvPoolLandMap();
    map[poolName] = Math.min(30, v);
    await gmGlobWrite({ [POOL_LAND_KEY]: map });
    console.log('[GM引擎] 池子「' + poolName + '」落地轮数 = ' + map[poolName]);
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
    return true;
  } catch (e) { console.warn('[GM引擎] 改落地轮数失败：', e); return false; }
}

// 编辑已有事件（正文/冷却/一次性/题材/推进方/尺度/子风味）
function gmEvEditEvent(poolName, evId) {
  const doc = gmEvGetDoc();
  if (!doc) return;
  gmEventDbEnsure().then(async (db) => {
    const list = (db && Array.isArray(db[poolName])) ? db[poolName] : [];
    const ev = list.find(e => String(e.id) === String(evId));
    if (!ev) { await gmDlgAlert('[GM引擎] 找不到这条事件（可能已被删）'); return; }

    let form = doc.getElementById('gmplug-evform');
    if (!form) {
      form = doc.createElement('div');
      form.id = 'gmplug-evform';
      form.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483401;background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:16px;width:min(92vw,460px);max-height:80vh;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.6)';
      (doc.documentElement || doc.body).appendChild(form);
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(null, form); } } catch (eP) {}
    }
    try { if (typeof gmUiThemeName === 'function') form.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
    form.innerHTML = `
      <h3 style="margin:0 0 10px;color:var(--acc)">编辑事件（${gmP1Esc(poolName)}）</h3>
      <label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">事件正文（可用 [char]/{{user}}）</label>
      <textarea id="gmplug-efe-t" rows="7" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">${String(ev.t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">
        <label style="font-size:12px;color:var(--dim)">冷却 <input id="gmplug-efe-cd" type="number" min="1" value="${Number(ev.cd) || 20}" style="width:70px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px"></label>
        <label style="font-size:12px;color:var(--dim)">放到池子
          <select id="gmplug-efe-pool" style="background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px">${gmEvPoolOptionsHtml(poolName)}</select>
        </label>
      </div>
      <label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">落地轮数（留空 = 跟随池子；填 1~20 = 这条事件优先）</label>
      <input id="gmplug-efe-land" type="number" min="1" max="20" step="1" value="${ev.land == null ? '' : gmP1Esc(String(ev.land))}" placeholder="${gmP1Esc(gmEvLandPh(poolName))}" style="width:190px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:4px">
      <label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">标签（「一次性」是功能标签，勾了它这条就只出一次；其余标签的定义会拼进提示词）</label>
      <div id="gmplug-formtagg"></div>
      ${(function () {
        const list = (typeof gmPoolFlavorList === 'function') ? gmPoolFlavorList(poolName) : [];
        if (!list.length) { return ''; }
        let s = '<label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">子风味（挂了就用这个口味的基调/尺度/余韵；不挂 = 跟随池基调）</label>'
          + '<select id="gmplug-efe-sub" style="background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:4px">'
          + '<option value="">（不指定：跟随池基调）</option>';
        for (const f of list) {
          s += '<option value="' + gmP1Esc(f.名) + '"' + (String(ev.sub || '') === f.名 ? ' selected' : '') + '>' + gmP1Esc(f.名) + '</option>';
        }
        return s + '</select>';
      })()}
      <div style="margin-top:14px;text-align:right">
        <button id="gmplug-efe-cancel" style="background:#555;color:var(--txt);border:1px solid #666;border-radius:4px;padding:6px 12px;cursor:pointer;margin-right:8px">取消</button>
        <button id="gmplug-efe-save" style="background:var(--acc);color:var(--onAcc);border:1px solid color-mix(in srgb, var(--acc) 55%, transparent);border-radius:4px;padding:6px 14px;cursor:pointer">保存</button>
      </div>
    `;
    if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(form); } else { form.style.display = 'block'; }
    gmTagSetFormTags(Array.isArray(ev.tags) ? ev.tags : []);
    try { gmTagRenderPicker(); } catch (e) {}
    doc.getElementById('gmplug-efe-cancel').onclick = () => { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; } };
    doc.getElementById('gmplug-efe-save').onclick = async () => {
      try {
        const t = String(doc.getElementById('gmplug-efe-t').value || '').trim();
        if (!t) { await gmDlgAlert('[GM引擎] 正文不能为空'); return; }
        const cd = parseInt(doc.getElementById('gmplug-efe-cd').value, 10) || 20;
        const rLand = gmEvLandParse((doc.getElementById('gmplug-efe-land') || {}).value);
        if (!rLand.ok) { await gmDlgAlert('[GM引擎] ' + rLand.msg); return; }
        const tags = gmTagGetFormTags();
        // 「一次性」改由标签决定（显式覆盖旧的 once 字段）
        const once = tags.indexOf('一次性') >= 0;
        const subEl2 = doc.getElementById('gmplug-efe-sub');
        const sub2 = subEl2 ? String(subEl2.value || '') : '';
        const cur = await gmEventDbEnsure();
        const arr = cur[poolName] || [];
        const idx = arr.findIndex(e => String(e.id) === String(evId));
        if (idx < 0) { await gmDlgAlert('[GM引擎] 这条事件已不存在'); return; }
        // 正文、冷却和标签独立更新，修改正文也要保持事件身份和已有冷却。
        const newId = arr[idx].id || gmEvKey(t);
        if (t !== String(arr[idx].t || '') && arr.some((e, i) => i !== idx && String(e.t) === t)) {
          await gmDlgAlert('[GM引擎] 这个池里已经有完全相同正文的事件了'); return;
        }
        const next = Object.assign({}, arr[idx], { id: newId, cd, once, t });
        if (tags.length) next.tags = tags; else delete next.tags;
        // ★ v0.73.4：事件级尾调已废弃（基调统一由池/子风味管）；改成子风味标记
        delete next.tail;
        if (sub2) next.sub = sub2; else delete next.sub;
        if (rLand.land == null) delete next.land; else next.land = rLand.land;
        // ★ v0.25.0：可以把它挪到别的池子
        const targetPool = String((doc.getElementById('gmplug-efe-pool') || {}).value || poolName);
        arr[idx] = next;
        cur[poolName] = arr;
        let movedTo = '';
        if (targetPool && targetPool !== poolName) {
          if (!Array.isArray(cur[targetPool])) cur[targetPool] = [];
          if (cur[targetPool].some(e => String(e.t) === t)) {
            await gmDlgAlert('[GM引擎] 目标池「' + targetPool + '」里已经有完全相同正文的事件了，没有移动');
          } else {
            cur[poolName] = arr.filter((e, i) => i !== idx);
            cur[targetPool].push(next);
            movedTo = targetPool;
          }
        }
        await gmEvWriteDb(cur);
        console.log('[GM引擎] 已保存事件', newId, '@', (movedTo || poolName), '｜标签', JSON.stringify(tags)
          + (movedTo ? ('｜已从「' + poolName + '」挪到「' + movedTo + '」') : ''));
        if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
        try {
          if (globalThis.__gmUiTab === 2 && typeof gmAiRenderPage === 'function') { gmAiRenderPage(); }
          else { gmUiRenderEventDb(cur); }
        } catch (e) {}
      } catch (e2) { console.warn('[GM引擎] 保存事件失败：', e2); }
    };
  });
}

// ── 自由标签（「设置」页）：标签库 { 标签名: {定义} } ──
// v0.68.0：改成自绘弹窗（异步）。调用方必须 await。
async function gmTagAskName(title, def) {
  try {
    if (typeof gmDlgAvailable === 'function' && gmDlgAvailable()) {
      const v = await gmDlgPrompt(title, def || '');
      return v == null ? '' : String(v).trim();
    }
  } catch (e) { console.warn('[GM引擎] 取名弹窗失败：', e); }
  // 兜底（弹窗不可用时）
  try {
    const w = (typeof window !== 'undefined' && window.parent && typeof window.parent.prompt === 'function') ? window.parent : null;
    const v = w ? w.prompt(title, def || '') : (typeof prompt === 'function' ? prompt(title, def || '') : '');
    return String(v == null ? '' : v).trim();
  } catch (e) { return ''; }
}
async function gmTagAskConfirm(msg, opts) {
  try {
    if (typeof gmDlgAvailable === 'function' && gmDlgAvailable()) {
      return await gmDlgConfirm(msg, opts || {});
    }
  } catch (e) { console.warn('[GM引擎] 确认弹窗失败：', e); }
  try {
    const w = (typeof window !== 'undefined' && window.parent && typeof window.parent.confirm === 'function') ? window.parent : null;
    return w ? w.confirm(msg) : (typeof confirm === 'function' ? confirm(msg) : true);
  } catch (e) { return false; }
}

// 「设置」页：标签编辑（主 AI 演出指令 / 共通题材与自由元素；尾部标签已退役，不再有那一栏）
function gmTagRenderPage() {
  try {
    const officialTags=gmGlobRead()?.gm_official_updates?.events?.remote?.data?.cfg?.gm_tag_db;
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    const page = d.getElementById('gmplug-page');
    if (!page) return;
    const db = gmTagDbEnsure();
    const names = Object.keys(db);
    // ★ v0.69.7：只做 HTML 属性转义，**不再做 JS 单引号转义**（同 gm-ui.js 里的理由：
    //   值走 data-gm-a* + getAttribute，HTML 不会还原 \'，名字含 ' 或 \ 就永远匹配不上）。
    const js = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const isTail = (n) => String((db[n] && db[n].类型) || '') === '尾部';
    const openMap = globalThis.__gmTagOpen || {};

    // v0.69.4：标签改成**胶囊流**（用户 2026-11-22）。理由：标签名一般很短、还常有
    //   "只填一个词、没写定义"的自由元素；一行一个的大输入框既浪费空间又看不出总数。
    function rowsOf(list, kind) {
      let chips = '', edits = '';
      // ③ 类标签（元素/题材）没写定义也能用；写了大段才算「给主 AI 的演出提示」
      const ph = (kind === 'ev')
        ? '（可选）填了会拼给主 AI 当演出要求；留空也能用——只作为元素/癖好词抽给写手，不会拼进主 AI 的提示词'
        : '这个标签的含义（打上它的事件会把这段一起拼进提示词）';
      for (const n of list) {
        const id = 'gmplug-tagbody-' + n.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
        const open = openMap[id] === true;
        const def = String((db[n] && db[n].定义) || '');
        const bare = !def.trim();
        const tip = bare ? '（未写定义，只当元素/癖好词用）' : def.slice(0, 80);
        // 胶囊本体：点开编辑；右侧 × 删除（点 b 时 closest 命中 b 自己的 handler，不会冒泡到胶囊）
        chips += '<span class="tagchip' + (bare ? ' bare' : '') + (open ? ' on' : '') + '"'
          + ' title="' + gmP1Esc(tip) + '"'
          + ' data-gm-click="gmTagToggle" data-gm-a0="' + id + '">'
          + gmP1Esc(n)
          + '<b class="tc-del" title="删除标签「' + gmP1Esc(n) + '」" data-gm-click="gmTagDelete" data-gm-a0="' + js(n) + '">×</b>'
          + '</span>';
        // 编辑块：默认收起；点胶囊才展开（gmTagToggle 保证同一时间只开一个）
        edits += '<div class="tag-edit" id="' + id + '" style="display:' + (open ? 'block' : 'none') + '">'
          + '<div class="tagrow" style="margin-bottom:6px">'
          + '<input class="txt" style="font-weight:700" value="' + gmP1Esc(n) + '" data-gm-change="gmTagRename" data-gm-a0="' + js(n) + '" data-gm-a1="@value">'
          + '<span class="tagrow-sp"></span>'
          + ((typeof TAG_SEED !== 'undefined' && (officialTags||TAG_SEED)[n]) ? ('<button class="evbtn" title="把这条的定义恢复成官方新版（你写过的会被覆盖）" data-gm-click="gmTagRestoreSeed" data-gm-a0="' + js(n) + '">↺</button>') : '')
          + '</div>'
          + '<textarea class="txt" rows="3" placeholder="' + ph + '" data-gm-change="gmTagSetDef" data-gm-a0="' + js(n) + '" data-gm-a1="@value">'
          + gmP1Esc(def) + '</textarea>'
          + '<div class="mv" style="margin-top:6px;align-items:center;gap:8px">'
          + '<button class="ghost" style="flex:0 0 auto" data-gm-click="gmTagSaveEdit" data-gm-a0="' + js(n) + '">保存</button>'
          + '<span class="note" style="color:var(--dim);font-size:10.5px">改完点保存；点别处也会自动保存</span>'
          + '</div>'
          + '</div>';
      }
      // 空列表不再额外印一句提示：调用处的标题已经写了「（0 个）」，重复反而啰嗦
      if (!list.length) { return ''; }
      return '<div class="tagpick" style="margin:4px 0 6px">' + chips + '</div>' + edits;
    }

    const isScale = (n) => String((db[n] && db[n].类型) || '') === '尺度';
    // ★★ v0.37.2 标签四分法：按「发给谁、干什么用」分区 ★★
    //   ① 主 AI 演出指令（尺度 / 一次性 / GM授权）→ 只给写正文的主 AI
    //   ② 共通题材与自由元素 → 抽给外部 AI + 贴回事件 + 可被第一页屏蔽
    //   ③ 客观场景种子库 → 只给外部 AI 发牌（gmAiRenderSeedCardHtml）
    const MAIN_ONLY = { '一次性': 1, 'GM授权': 1, 'AI生成': 1, '无': 1 };
    // v0.35.1：内部兜底标签「无」不在「设置」页显示（它只是占位，不需要编辑）
    const scaleList = names.filter(n => !isTail(n) && isScale(n));
    const mainOnlyList = names.filter(n => !isTail(n) && !isScale(n) && MAIN_ONLY[n] && n !== 'AI生成');
    const evList = names.filter(n => !isTail(n) && !isScale(n) && !MAIN_ONLY[n]);

    // ③ 自由元素：已写定义的 / 纯词条（无定义）分开显示，让用户一眼看出「没写定义也能用」
    const evDefined = evList.filter(n => String((db[n] && db[n].定义) || '').trim());
    const evBare = evList.filter(n => !String((db[n] && db[n].定义) || '').trim());

    // ★ v0.61.0：三个标签大类各自的大块也可以折叠（默认全收起）。
    //   用户诉求：内容页四块一字排开太长，想看哪块点标题展开。
    const foldCard = function (key, title, note, tipKey, tipHtml) {
      // v0.69.4：三大块默认展开（用户：内容不多却要额外点开，不合理）
      const o = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen(key, true) : true;
      const qBtn = (tipKey && typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml(tipKey) : '';
      const qBox = (tipKey && typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml(tipKey, tipHtml) : '';
      return '<div class="ct foldhead" data-f="' + key + '" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none">'
        + '<span class="ar">' + (o ? '▾' : '▸') + '</span> ' + title
        + '<span class="note">' + note + '</span>' + qBtn + '</div>'
        + qBox
        + '<div class="foldbody" data-f="' + key + '" style="display:' + (o ? 'block' : 'none') + '">';
    };

    page.innerHTML = '<div class="card">'
      + foldCard('c_tagmain', '主 AI 演出指令标签', '只发给写正文的主 AI · 点标题展开', 'tip_tagmain',
          '这些是给「演正文的 GM」看的指令：'
          + '<b>一次性</b>=落地轮必须写完核心动作并打标，<b>GM授权</b>=允许这条事件改动 {{user}} 的客观处境。'
          + '<br><b>基调</b>在「「内容」页池设置 → 演出基调」里（子风味可覆盖），不在这里。'
          + '<br><b>尺度</b>在下面的「共通题材与自由元素」里统一管理（每条事件必带一个；<b>落地轮数由池子管</b>）。'
          + '<br>它们<b>不会</b>被当成题材抽给写手（写手没有上下文，理解不了一次性和校准铁律）。')
      + '<details style="margin:4px 0"><summary style="cursor:pointer;font-size:11.5px">事件指令（一次性 / GM授权 等 ' + mainOnlyList.length + ' 个）</summary>'
      + '<div class="note" style="color:var(--dim);font-size:11px;margin:4px 0 6px">'
      + '「一次性」在「内容」页给事件打上即可；「GM授权」由「AI写」页的「GM授权概率」自动授予，也可以手动打。</div>'
      + '<div class="mv" style="margin-bottom:8px"><button class="ghost" style="flex:0 0 auto" data-gm-click="gmTagNew">+ 新建事件指令标签</button></div>'
      + rowsOf(mainOnlyList, 'ev') + '</details>'
      + '</div></div>'
      + '<div class="card">'
      + foldCard('c_tagtopic', '共通题材与自由元素标签', '抽给写手 + 贴事件 + 可屏蔽 · 点标题展开', 'tip_tagtopic',
          '<b>不用写定义也能用！</b>直接填一个词（如 <b>触手 / 微醺 / 青梅竹马 / 体型差 / 失忆梗</b>）就是「玩家偏好元素」：'
          + '「AI写」页按概率抽给写手 AI 当命题，写出来的事件会自动贴上这个标签；'
          + '如果你在第一页把它<b>加入屏蔽</b>，带这个标签的事件就不会被抽到，AI 也会绕开它。'
          + '<br>写了大段定义的（如 不洁系 / 虐心系）会额外拼给主 AI 当演出要求。')
      + '<details style="margin:6px 0"><summary style="cursor:pointer;font-size:11.5px">尺度标签（' + scaleList.length + ' 个）—— 这出戏的烈度（写多重）</summary>'
      + '<div class="note" style="color:var(--dim);font-size:11px;margin:4px 0 6px">'
      + '每条抽中的事件<b>必带一个</b>尺度标签 = 这出戏的<b>烈度</b>（局势变故 / 信息揭露 / 亲密越界）；<b>落地轮数不在这里</b>，跟「方向 / 池子」走。'
      + '「尺度-随机自评」<b>定义故意留空</b> → 不拼给主 AI，只表示「这条让写手 AI 自己定档」。</div>'
      + '<div class="mv" style="margin-bottom:8px"><button class="ghost" style="flex:0 0 auto" data-gm-click="gmTagNew" data-gm-a0="尺度">+ 新建尺度标签</button></div>'
      + rowsOf(scaleList, 'scale') + '</details>'
      + '<div class="mv" style="margin-bottom:8px;flex-wrap:wrap">'
      + '<input class="txt" id="gmplug-neweltags" placeholder="例如：触手、微醺、青梅竹马（顿号/逗号分隔可一次加多个）" style="flex:1 1 200px;min-width:150px">'
      + '<button class="ghost" style="flex:0 0 auto" data-gm-click="gmTagAddElements">+ 添加元素标签</button>'
      + '</div>'
      + '<div class="note" style="color:var(--dim);font-size:11px;margin:2px 0 4px">已写定义（' + evDefined.length + ' 个）—— 抽中时会连定义一起发给写手，也会提示主 AI 怎么演</div>'
      + rowsOf(evDefined, 'ev')
      + '<div class="note" style="color:var(--dim);font-size:11px;margin:10px 0 4px">纯词条 · 没写定义（' + evBare.length + ' 个）—— 只当元素/癖好参考，不会拼进提示词</div>'
      + rowsOf(evBare, 'ev')
      + '</div></div>';
      // v0.60.0：种子库已移到「内容页」独立成块（不再挂在标签块末尾）。
      //   AI 写作方向暂时留在标签块，下一轮随「副 API」搬到设置页。
  } catch (e) { console.warn('[GM引擎] 标签页渲染失败：', e); }
}

// ★ 批量添加「自由元素标签」（不用写定义，类型=元素）
async function gmTagAddElements() {
  try {
    const doc = gmEvGetDoc();
    if (!doc) return;
    const inp = doc.getElementById('gmplug-neweltags');
    const raw = String((inp && inp.value) || '').trim();
    if (!raw) { gmUiStatus('先填一个词，例如：触手'); return; }
    const words = raw.split(/[\n\r,，、;；｜|]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (!words.length) { return; }
    const db = gmTagDbEnsure();
    const added = [];
    words.forEach(function (w) {
      if (db[w]) { return; }
      db[w] = { 定义: '', 类型: '元素' };
      added.push(w);
    });
    if (!added.length) { gmUiStatus('这些标签都已经存在了'); return; }
    await gmTagWriteDb(db);
    if (inp) { inp.value = ''; }
    console.log('[GM引擎] 已添加元素标签 ' + added.length + ' 个：' + added.join('、'));
    gmUiStatus('已添加 ' + added.length + ' 个元素标签：' + added.join('、'));
    gmTagRefresh();
  } catch (e) { console.warn('[GM引擎] 添加元素标签失败：', e); }
}
// v0.69.4：点胶囊 → 就地展开它的定义编辑块。
//   ★ 同一时间只展开一个（先关掉所有 .tag-edit 和胶囊的 .on 态）——
//     否则点几下就同时摊开好几块，反而比原来的列表更长。
function gmTagToggle(id) {
  try {
    const doc = gmEvGetDoc();
    if (!doc) { return; }
    const el = doc.getElementById(id);
    if (!el) { return; }
    const willOpen = (el.style.display === 'none');
    try {
      doc.querySelectorAll('.tag-edit').forEach(function (x) { x.style.display = 'none'; });
      doc.querySelectorAll('.tagchip.on').forEach(function (x) { x.classList.remove('on'); });
    } catch (e) {}
    if (!globalThis.__gmTagOpen) { globalThis.__gmTagOpen = {}; }
    globalThis.__gmTagOpen[id] = willOpen;
    if (!willOpen) { return; }
    el.style.display = 'block';
    try {
      doc.querySelectorAll('.tagchip').forEach(function (c) {
        if (c.getAttribute && c.getAttribute('data-gm-a0') === id) { c.classList.add('on'); }
      });
    } catch (e) {}
    try { const ta = el.querySelector('textarea'); if (ta && ta.focus) { ta.focus(); } } catch (e) {}
  } catch (e) {}
}

/* ★ v0.73.4：尾部标签退役后的两个收尾动作（用户 2026-11-23：导出存档 + 引擎里清掉） */


/** 清空所有尾部标签。顺序很重要：**先把池基调里的标签名转成文本**，再删标签，
    否则删完 gmtail 的解析会退回"原样返回标签名"，界面就会显示成「甜蜜-尾部」这种内部名。 */



/* ★ v0.75.0：尾部标签一次性退役（用户 2026-11-23 拍板：「文本我留着文字档，引擎里一个不留」）。
   顺序不能反：**先把池基调里的标签名换成定义文本**，再删标签 ——
   否则解析查不到标签时会原样返回名字，池设置里就会出现「甜蜜-尾部」这种内部名。
   幂等：gm_tail_retire_ver = 1 之后不再跑。 */
async function gmMigrateRetireTailTags() {
  /* ★ v0.75.1：防并发重入。面板打开与页面渲染可能同时触发迁移，
     两个调用都读到 ver=0 → 第二个会把第一个已经转好的结果再处理一遍。 */
  if (globalThis.__gmTailRetiring === true) { return false; }
  globalThis.__gmTailRetiring = true;
  try {
    const g = gmGlobRead() || {};
    if (Number(g['gm_tail_retire_ver']) >= 1) { return false; }
    const db = gmTagDbEnsure();
    const names = Object.keys(db).filter(function (n) { return String((db[n] || {}).类型 || '') === '尾部'; });
    const poolTail = Object.assign({}, (g[POOL_TAIL_KEY] && typeof g[POOL_TAIL_KEY] === 'object') ? g[POOL_TAIL_KEY] : {});
    let converted = 0;
    for (const p of Object.keys(poolTail)) {
      const v = String(poolTail[p] == null ? '' : poolTail[p]).trim();
      if (!v || v === '无') { continue; }
      const item = db[v] || ((typeof TAG_SEED !== 'undefined' && TAG_SEED[v]) ? TAG_SEED[v] : null);
      if (item && String(item.类型 || '') === '尾部') {
        poolTail[p] = String(item.定义 || '').trim() || '无';
        converted++;
      }
    }
    let removed = 0;
    for (const n of names) { delete db[n]; removed++; }
    if (removed) { await gmTagWriteDb(db); }
    let evCleared = 0;
    try {
      const evdb = await gmEventDbEnsure();
      let touched = false;
      for (const pool of Object.keys(evdb)) {
        const arr = Array.isArray(evdb[pool]) ? evdb[pool] : [];
        for (const e of arr) {
          if (e && e.tail !== undefined) { delete e.tail; evCleared++; touched = true; }
        }
      }
      if (touched) { await gmEvWriteDb(evdb); }
    } catch (e3) {}
    await gmGlobWrite({ [POOL_TAIL_KEY]: poolTail, 'gm_tail_retire_ver': 1 });
    console.log('[GM引擎] 尾部标签已从引擎移除：删 ' + removed + ' 个｜池基调转文本 ' + converted
      + ' 个｜事件清 tail ' + evCleared + ' 条');
    return removed > 0 || converted > 0 || evCleared > 0;
  } catch (e) { console.warn('[GM引擎] 尾部标签退役迁移失败：', e); return false; }
  finally { globalThis.__gmTailRetiring = false; }
}

async function gmTagNew(type) {
  const isScale = String(type || '') === '尺度';
  const nm = await gmTagAskName(isScale ? '新尺度标签名（建议写成「尺度-某题材·某感觉」）'
    : '新标签名（会显示在事件上）');
  if (!nm) return;
  const db = gmTagDbEnsure();
  if (db[nm]) { await gmDlgAlert('[GM引擎] 标签「' + nm + '」已存在'); return; }
  db[nm] = isScale ? { 定义: '', 类型: '尺度' } : { 定义: '' };
  await gmTagWriteDb(db);
  console.log('[GM引擎] 新建' + (isScale ? '尺度' : '事件') + '标签：' + nm);
  gmTagRefresh();
}

// 删除故事大类（大标签）：里面的池子和事件一并删除
/* ★ v0.72.0：删池子的级联清理 —— 抽成公共函数，因为「删大类」原来整段漏掉了它。
   覆盖 10 处悬空引用：大类归属 / 池级尾巴 / 落地轮数 / 池级尺度 / 池级余韵 /
                    池子简介 / 我的故事 / AI 写作方向 / 权重方案 / 本聊天权重表。
   （原来只有 gmEvDeletePool 里有，gmEvDeleteTag 只删了事件库 + 大类映射 + 大类列表，
     所以删掉一个大类后，那 10 处还指着已经不存在的池名。） */
async function gmEvCascadeDropPools(poolNames) {
  const names = (Array.isArray(poolNames) ? poolNames : [poolNames]).filter(function (x) { return !!x; });
  if (!names.length) { return 0; }
  const has = function (p) { return names.indexOf(p) >= 0; };
  try {
    const g = gmGlobRead() || {};
    const patch = {};
    const dropKey = (key) => {
      const m = (g[key] && typeof g[key] === 'object') ? Object.assign({}, g[key]) : {};
      let ch = false;
      for (const p of names) { if (m[p] !== undefined) { delete m[p]; ch = true; } }
      if (ch) { patch[key] = m; }
    };
    dropKey(POOL_TAG_KEY);                 // 大类归属
    dropKey(POOL_TAIL_KEY);                // 池子尾巴
    dropKey(POOL_LAND_KEY);                // 落地轮数
    if (typeof POOL_SCALE_KEY !== 'undefined') dropKey(POOL_SCALE_KEY);   // 池子尺度覆盖
    dropKey(POOL_QUIET_KEY);               // 池级余韵轮数
    dropKey('gm_pool_intro');              // 池子简介覆盖
    /* ★ v0.75.2（review 修复）：v0.73.0 起「写作命题 / 子风味 / 是否让 AI 写这个池」
       都存在 gm_pool_writer[池名] 里，这里以前只清了已退役的 gm_ai_dirs → 删池后残留孤儿数据。 */
    dropKey('gm_pool_writer');
    if (Array.isArray(g['gm_my_pools'])) { // 我的故事
      const kept = g['gm_my_pools'].filter(function (x) { return !has(x); });
      if (kept.length !== g['gm_my_pools'].length) { patch['gm_my_pools'] = kept; }
    }
    // AI 写作方向：挂在这些池上的方向一并删掉（否则写出来的事件归错池）
    if (g['gm_ai_dirs'] && typeof g['gm_ai_dirs'] === 'object') {
      const dirs = Object.assign({}, g['gm_ai_dirs']);
      let ch = false;
      for (const k of Object.keys(dirs)) {
        if (dirs[k] && has(dirs[k].池名)) { delete dirs[k]; ch = true; }
      }
      if (ch) { patch['gm_ai_dirs'] = dirs; }
    }
    // 权重方案（全局共享）：权重表 + 我的故事
    if (g['gm_weight_schemes'] && typeof g['gm_weight_schemes'] === 'object') {
      const all = {};
      let ch = false;
      for (const sn of Object.keys(g['gm_weight_schemes'])) {
        const it = g['gm_weight_schemes'][sn];
        if (!it || typeof it !== 'object') { all[sn] = it; continue; }
        const one = Object.assign({}, it);
        if (one.权重 && typeof one.权重 === 'object') {
          const w = Object.assign({}, one.权重);
          let ch2 = false;
          for (const p of names) { if (w[p] !== undefined) { delete w[p]; ch2 = true; } }
          if (ch2) { one.权重 = w; ch = true; }
        }
        if (Array.isArray(one.我的故事)) {
          const kept = one.我的故事.filter(function (x) { return !has(x); });
          if (kept.length !== one.我的故事.length) { one.我的故事 = kept; ch = true; }
        }
        all[sn] = one;
      }
      if (ch) { patch['gm_weight_schemes'] = all; }
    }
    if (Object.keys(patch).length) {
      try { await gmGlobWrite(patch); } catch (e) { console.warn('[GM引擎] 删池级联写入失败：', e); }
    }
    // 本聊天正在用的权重表也清一下
    try {
      if (typeof gmRead === 'function' && typeof gmWrite === 'function') {
        const tree = gmRead() || {};
        const w0 = tree.事件调度 && tree.事件调度.权重;
        if (w0 && typeof w0 === 'object') {
          const w = Object.assign({}, w0);
          let ch = false;
          for (const p of names) { if (w[p] !== undefined) { delete w[p]; ch = true; } }
          if (ch) { tree.事件调度.权重 = w; await gmWrite(tree); }
        }
      }
    } catch (e2) {}
    return Object.keys(patch).length;
  } catch (e) { console.warn('[GM引擎] 删池级联失败：', e); return 0; }
}

async function gmEvDeleteTag(tagName) {
  try {
    const t = String(tagName || '').trim();
    if (!t) return;
    const db = await gmEventDbEnsure();
    const tagMap = gmEvPoolTagMap(db);
    const affected = Object.keys(tagMap).filter(p => tagMap[p] === t);
    let eventCount = 0;
    for (const p of affected) eventCount += Array.isArray(db[p]) ? db[p].length : 0;
    const ok = await gmTagAskConfirm('删除故事大类「' + t + '」？\n\n'
      + (affected.length
        ? '里面所有事件池和事件都会一起被删除：\n'
          + '   ' + affected.length + ' 个池子、' + eventCount + ' 条事件\n'
          + '   （它们的尾巴 / 落地 / 余韵 / 简介 / 我的故事 / AI 方向 / 权重 引用也会一起清掉）\n\n'
        : '这个大类是空的。\n')
      + '此操作不可恢复，确定要删除吗？');
    if (!ok) return;
    // 删掉这些池子（含里面的所有事件）
    const ndb = Object.assign({}, db);
    for (const p of affected) delete ndb[p];
    await gmEvWriteDb(ndb);
    /* ★ v0.72.0：级联清理（原来这里只清了映射与大类列表 → 尾巴/落地/余韵/简介/我的故事/
       AI 方向/权重 全都还指着已经不存在的池名）。与 gmEvDeletePool 共用同一份实现。 */
    if (affected.length) { try { await gmEvCascadeDropPools(affected); } catch (eC) { console.warn('[GM引擎] 删大类级联失败：', eC); } }
    // 清掉映射与大类列表
    const g = gmGlobRead() || {};
    const map = Object.assign({}, (g[POOL_TAG_KEY] && typeof g[POOL_TAG_KEY] === 'object') ? g[POOL_TAG_KEY] : {});
    for (const p of affected) delete map[p];
    const list = (Array.isArray(g['gm_tag_list']) ? g['gm_tag_list'] : []).filter(x => x !== t);
    await gmGlobWrite({ [POOL_TAG_KEY]: map, 'gm_tag_list': list });
    console.log('[GM引擎] 已删除大类「' + t + '」：' + affected.length + ' 个池子 / ' + eventCount + ' 条事件一并删除');
    try { gmUiRenderEventDb(ndb); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 删除大类失败：', e); }
}

// ★ v0.58.3：标签改名/删除的级联清理（原来只摘了事件上的 tags，其余 5 处引用会静默断链）
//   newName 传 null = 删除
//   · gm_pool_tail 的值（尾部标签改/删 → 池子基调整段丢失）
//   · gm_pool_scale 的值（池子尺度覆盖）
//   · gm_ai_dirs[*].尾部 / .尺度（AI 写作方向）
//   · 本聊天 事件开关['屏蔽标签']（屏蔽标签改名 = 等于解除屏蔽，最危险）
//   · 事件自身的 ev.tail / ev.scaleTag
async function gmTagCascade(oldName, newName) {
  const rep = { poolTail: 0, poolScale: 0, dirs: 0, blocked: 0, evRef: 0 };
  if (!oldName) return rep;
  try {
    const g = gmGlobRead() || {};
    const patch = {};
    const mapVal = (key) => {
      if (!g[key] || typeof g[key] !== 'object') return false;
      const m = Object.assign({}, g[key]);
      let ch = false;
      for (const p of Object.keys(m)) {
        if (String(m[p]) !== String(oldName)) continue;
        if (newName) { m[p] = newName; } else { delete m[p]; }
        ch = true;
      }
      if (ch) patch[key] = m;
      return ch;
    };
    if (mapVal(POOL_TAIL_KEY)) rep.poolTail = 1;
    if (typeof POOL_SCALE_KEY !== 'undefined' && mapVal(POOL_SCALE_KEY)) rep.poolScale = 1;
    // AI 写作方向
    if (g['gm_ai_dirs'] && typeof g['gm_ai_dirs'] === 'object') {
      const dirs = Object.assign({}, g['gm_ai_dirs']);
      let ch = false;
      for (const k of Object.keys(dirs)) {
        const it = dirs[k];
        if (!it || typeof it !== 'object') continue;
        const one = Object.assign({}, it);
        let chOne = false;
        if (one.尾部 === oldName) { one.尾部 = newName || '无'; chOne = true; }
        if (one.尺度 === oldName) { one.尺度 = newName || '尺度-随机自评'; chOne = true; }
        if (chOne) { dirs[k] = one; ch = true; }
      }
      if (ch) { patch['gm_ai_dirs'] = dirs; rep.dirs = 1; }
    }
    if (Object.keys(patch).length) await gmGlobWrite(patch);
  } catch (e) { console.warn('[GM引擎] 标签级联（全局变量）失败：', e); }

  // 事件自身的 scaleTag（v0.75.0：ev.tail 已退役，不再搬）
  try {
    const evdb = await gmEventDbEnsure();
    let ch = 0;
    for (const p of Object.keys(evdb)) {
      for (const e of (evdb[p] || [])) {
        if (!e || typeof e !== 'object') continue;
        if (e.scaleTag === oldName) {
          e.scaleTag = newName || '尺度-随机自评';
          ch++;
        }
      }
    }
    if (ch) { await gmEvWriteDb(evdb); rep.evRef = ch; }
  } catch (e) { console.warn('[GM引擎] 标签级联（事件）失败：', e); }

  // 本聊天的屏蔽标签
  try {
    if (typeof gmRead === 'function' && typeof gmWrite === 'function') {
      const tree = gmRead() || {};
      const sw = tree.事件开关 || {};
      if (Array.isArray(sw['屏蔽标签']) && sw['屏蔽标签'].indexOf(oldName) >= 0) {
        sw['屏蔽标签'] = newName
          ? sw['屏蔽标签'].map(x => (x === oldName ? newName : x))
          : sw['屏蔽标签'].filter(x => x !== oldName);
        tree.事件开关 = sw;
        await gmWrite(tree);
        rep.blocked = 1;
      }
    }
  } catch (e) { console.warn('[GM引擎] 标签级联（屏蔽标签）失败：', e); }
  return rep;
}

async function gmTagRename(oldName, newName) {
  try {
    const nn = String(newName == null ? '' : newName).trim();
    if (!nn || nn === oldName) { gmTagRefresh(); return; }
    const db = gmTagDbEnsure();
    if (db[nn]) { await gmDlgAlert('[GM引擎] 标签「' + nn + '」已存在'); gmTagRefresh(); return; }
    db[nn] = db[oldName] || { 定义: '' };
    delete db[oldName];
    await gmTagWriteDb(db);
    // 事件上挂的标签跟着改名（不然会变成孤儿标签）
    let changed = 0;
    const evdb = await gmEventDbEnsure();
    for (const p of Object.keys(evdb)) {
      for (const e of (evdb[p] || [])) {
        if (Array.isArray(e.tags)) {
          const i = e.tags.indexOf(oldName);
          if (i >= 0) { e.tags[i] = nn; changed++; }
        }
      }
    }
    if (changed) await gmEvWriteDb(evdb);
    // ★ 2026-11-21：其余引用一起搬（池级尾巴/尺度、AI 方向、屏蔽标签、事件 tail/scaleTag）
    const crep = await gmTagCascade(oldName, nn);
    console.log('[GM引擎] 标签改名：' + oldName + ' → ' + nn + (changed ? '（' + changed + ' 个事件同步）' : '')
      + (crep.evRef ? '｜事件级引用 ' + crep.evRef + ' 处' : '')
      + (crep.poolTail ? '｜池级尾巴' : '') + (crep.poolScale ? '｜池级尺度' : '')
      + (crep.dirs ? '｜AI方向' : '') + (crep.blocked ? '｜屏蔽标签' : ''));
    gmTagRefresh();
  } catch (e) { console.warn('[GM引擎] 标签改名失败：', e); }
}

async function gmTagSetDef(name, def) {
  try {
    const db = gmTagDbEnsure();
    if (!db[name]) return;
    const next = String(def == null ? '' : def);
    const had = String(db[name].定义 || '');
    db[name].定义 = next;
    await gmTagWriteDb(db);
    console.log('[GM引擎] 标签「' + name + '」定义已更新');
    /* ★ v0.96.1：失焦自动保存也要有反馈。这里**不重绘**（重绘会打掉「保存」按钮的点击），
       重绘交给显式保存按钮做。 */
    if (had !== next && typeof gmUiStatus === 'function') {
      gmUiStatus('标签「' + name + '」定义已保存');
    }
  } catch (e) { console.warn('[GM引擎] 写标签定义失败：', e); }
}

/* ★ v0.96.1（2026-12-06）：显式「保存」按钮 —— 用户实测「写了定义找不到地方保存」。
   原来只有 textarea 的 change（失焦）会写库，既不提示、也不重绘分组，
   看上去像什么都没发生。现在：按钮 = 读当前输入 → 需要就改名 → 写定义 → 提示 → 重绘。 */
async function gmTagSaveEdit(oldName) {
  try {
    const r = (typeof gmUiEnsurePanel === 'function') ? gmUiEnsurePanel() : null;
    const d = r && r.doc;
    const key = String(oldName == null ? '' : oldName);
    const id = 'gmplug-tagbody-' + key.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
    const box = d && d.getElementById(id);
    if (!box) { return; }
    const inp = box.querySelector('input.txt');
    const ta = box.querySelector('textarea');
    if (!inp || !ta) { return; }
    const nn = String(inp.value || '').trim();
    const def = String(ta.value == null ? '' : ta.value);
    if (!nn) { await gmDlgAlert('[GM引擎] 标签名不能为空'); return; }
    if (nn !== key) {
      await gmTagRename(key, nn);
      const db0 = gmTagDbEnsure();
      if (!db0[nn] || db0[key]) { return; }   // 重名/失败：改名函数已经提示过
    }
    await gmTagSetDef(nn, def);
    if (typeof gmUiStatus === 'function') {
      gmUiStatus('标签已保存：' + nn + (def.trim() ? '' : '（没写定义，只当元素/癖好词用）'));
    }
    if (typeof gmTagRenderPage === 'function') { gmTagRenderPage(); }
  } catch (e) { console.warn('[GM引擎] 保存标签失败：', e); }
}


// ★ 恢复官方定义：种子里的官方文案升级后，老用户的库不会被自动覆盖
//   （导入和种子都只补缺失，怕冲掉用户手写的）→ 给一个显式按钮，想更新就点它。
async function gmTagRestoreSeed(name) {
  try {
    const seed=gmGlobRead()?.gm_official_updates?.events?.remote?.data?.cfg?.gm_tag_db||TAG_SEED;
    if (!seed[name]) { gmUiStatus('这条不是官方标签，没有官方定义可恢复'); return; }
    const db = gmTagDbEnsure();
    if (!db[name]) { gmUiStatus('标签库里没有「' + name + '」'); return; }
    const seedDef = String((seed[name] && seed[name].定义) || '');
    const curDef = String((db[name] && db[name].定义) || '');
    if (curDef === seedDef) { gmUiStatus('「' + name + '」的定义已经是最新的，不用恢复'); return; }
    const ok = await gmTagAskConfirm('把「' + name + '」的定义恢复成官方新版？\n\n你现在写的（' + curDef.length + ' 字）会被覆盖成官方版（' + seedDef.length + ' 字）。');
    if (!ok) return;
    db[name] = Object.assign({}, db[name], { 定义: seedDef });
    if (TAG_SEED[name].类型) db[name].类型 = TAG_SEED[name].类型;
    await gmTagWriteDb(db);
    gmUiStatus('「' + name + '」已恢复成官方定义');
    console.log('[GM引擎] 标签「' + name + '」定义已恢复官方版（' + seedDef.length + ' 字）');
    gmTagRefresh();
  } catch (e) { console.warn('[GM引擎] 恢复官方标签失败：', e); }
}

async function gmTagDelete(name) {
  if (!await gmTagAskConfirm('确定删除标签「' + name + '」吗？\n所有事件上挂的这个标签都会被摘掉。')) return;
  try {
    const db = gmTagDbEnsure();
    delete db[name];
    await gmTagWriteDb(db);
    let changed = 0;
    const evdb = await gmEventDbEnsure();
    for (const p of Object.keys(evdb)) {
      for (const e of (evdb[p] || [])) {
        if (Array.isArray(e.tags)) {
          const before = e.tags.length;
          e.tags = e.tags.filter(x => x !== name);
          if (e.tags.length !== before) changed++;
        }
      }
    }
    if (changed) await gmEvWriteDb(evdb);
    // ★ 2026-11-21：删标签也要清其余引用（否则池子尾部/尺度指向不存在的标签、屏蔽标签失效）
    const drep = await gmTagCascade(name, null);
    console.log('[GM引擎] 已删标签「' + name + '」' + (changed ? '（' + changed + ' 个事件摘掉）' : '')
      + (drep.evRef ? '｜事件级引用 ' + drep.evRef + ' 处' : '')
      + (drep.poolTail ? '｜清池级尾巴' : '') + (drep.poolScale ? '｜清池级尺度' : '')
      + (drep.dirs ? '｜清AI方向引用' : '') + (drep.blocked ? '｜清屏蔽标签' : ''));
    gmTagRefresh();
  } catch (e) { console.warn('[GM引擎] 删标签失败：', e); }
}

// 事件表单里的「标签选择器」：已选的 chips + 未选的下拉（已选的不再出现在下拉里）
function gmTagRenderPicker() {
  try {
    const doc = gmEvGetDoc();
    if (!doc) return;
    const box = doc.getElementById('gmplug-formtagg');
    if (!box) return;
    const sel = globalThis.__gmFormTags || [];
    const db = gmTagDbEnsure();
    // ★ v0.69.7：同上去掉 JS 单引号转义（见 gmTagRenderPage 里那段注释）。
    const js = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let chips = '';
    for (const n of sel) {
      chips += '<span class="tagchip">' + gmP1Esc(n)
        + '<b class="tc-del" title="去掉这个标签" data-gm-click="gmTagPickRemove" data-gm-a0="' + js(n) + '">×</b></span>';
    }
    const rest = Object.keys(db).filter(n => {
      const tp = String((db[n] && db[n].类型) || '');
      return sel.indexOf(n) < 0 && tp !== '尾部' && tp !== '尺度' && tp !== '方向';
    });
    let opts = '<option value="">＋ 添加标签…</option>';
    for (const n of rest) opts += '<option value="' + gmP1Esc(n) + '">' + gmP1Esc(n) + '</option>';
    box.innerHTML = '<div class="tagpick">' + (chips || '<span style="color:var(--dim);font-size:11px">（还没打标签）</span>') + '</div>'
      + '<select class="txt" style="margin-top:4px;width:100%" data-gm-change="gmTagPickAdd" data-gm-a0="@this">' + opts + '</select>';
  } catch (e) { console.warn('[GM引擎] 标签选择器渲染失败：', e); }
}

function gmTagPickAdd(selEl) {
  try {
    const n = selEl && selEl.value;
    if (!n) return;
    const cur = globalThis.__gmFormTags || [];
    if (cur.indexOf(n) < 0) cur.push(n);
    globalThis.__gmFormTags = cur;
    gmTagRenderPicker();
  } catch (e) {}
}
function gmTagPickRemove(n) {
  try {
    globalThis.__gmFormTags = (globalThis.__gmFormTags || []).filter(x => x !== n);
    gmTagRenderPicker();
  } catch (e) {}
}
function gmTagSetFormTags(list) {
  globalThis.__gmFormTags = Array.isArray(list) ? list.slice() : [];
}
function gmTagGetFormTags() {
  return Array.isArray(globalThis.__gmFormTags) ? globalThis.__gmFormTags.slice() : [];
}

// ── 旧事件库迁移：把正文末尾的（…）尾部拆成标签 ──
// ── 池子 / 大类 的增删改 ──
// 新建池子（可指定大类；也能顺手创建新大类）
async function gmEvNewPool(tagHint) {
  try {
    const nm = await gmTagAskName('新池子名（会出现在第一页权重列表里）');
    if (!nm) return;
    const db = await gmEventDbEnsure();
    if (db[nm]) { await gmDlgAlert('[GM引擎] 已有同名池子「' + nm + '」。\n怎么办：换一个名字，或先把旧的删掉。'); return; }
    // ★ 从某个大类点「+ 池子」进来时直接用那个大类，不再追问；从别处进来才问一次
    let tag = String(tagHint || '').trim();
    if (!tag) {
      const defTag = (typeof TAG_DEFAULT !== 'undefined') ? TAG_DEFAULT : '默认';
      tag = await gmTagAskName('归到哪个「故事大类」？（留空 = ' + defTag + '）', defTag) || defTag;
    }
    db[nm] = [];
    await gmEvWriteDb(db);
    const g = gmGlobRead() || {};
    const map = Object.assign({}, (g[POOL_TAG_KEY] && typeof g[POOL_TAG_KEY] === 'object') ? g[POOL_TAG_KEY] : {});
    map[nm] = tag;
    const list = Array.isArray(g['gm_tag_list']) ? g['gm_tag_list'].slice() : [];
    if (list.indexOf(tag) < 0) list.push(tag);
    // 默认落地轮数（v0.75.0：不再顺手建「某池-尾部」标签 —— 尾部标签已退役，基调是池设置里的文本）
    await gmGlobWrite({ [POOL_TAG_KEY]: map, 'gm_tag_list': list });
    const landMap = gmEvPoolLandMap();
    if (typeof landMap[nm] !== 'number') {
      landMap[nm] = 2;
      await gmGlobWrite({ [POOL_LAND_KEY]: landMap });
    }
    console.log('[GM引擎] 新建池子：「' + nm + '」→ 大类「' + tag + '」');
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 新建池子失败：', e); }
}

// 新建「故事大类」（允许先建空大类，再往里加池子）
async function gmEvNewTag() {
  try {
    const nm = await gmTagAskName('新「故事大类」的名字', '');
    if (!nm) return;
    const g = gmGlobRead() || {};
    const list = Array.isArray(g['gm_tag_list']) ? g['gm_tag_list'].slice() : [];
    if (list.indexOf(nm) >= 0) { await gmDlgAlert('[GM引擎] 这个大类已经存在'); return; }
    list.push(nm);
    await gmGlobWrite({ 'gm_tag_list': list });
    console.log('[GM引擎] 新增大类：' + nm);
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 新增大类失败：', e); }
}

// 「我的故事」：把池子加入 / 移出第一页的抽取集合
async function gmEvToggleMyPool(pool) {
  try {
    const g = gmGlobRead() || {};
    const raw = g['gm_my_pools'];
    // ★ 只有「从来没设置过」才展开成全部；空数组代表用户明确清空过
    let arr = Array.isArray(raw) ? raw.slice() : null;
    if (arr === null) {
      const db0 = await gmEventDbEnsure();
      arr = Object.keys(db0).filter(p => p !== '日程');
    }
    const has = arr.indexOf(pool) >= 0;
    if (has) arr = arr.filter(x => x !== pool);
    else arr.push(pool);
    await gmGlobWrite({ 'gm_my_pools': arr });
    // ★ 权重跟着同步：移出 → 权重 0（不然自动抽签还会抽到它）；加入 → 权重为 0 时补出厂值
    try {
      const tree = gmRead() || {};
      tree.事件调度 = tree.事件调度 || {};
      const w = Object.assign({}, tree.事件调度.权重 || {});
      if (has) {
        w[pool] = 0;
      } else if (!(Number(w[pool]) > 0)) {
        w[pool] = (typeof DEF_WEIGHTS !== 'undefined' && typeof DEF_WEIGHTS[pool] === 'number') ? DEF_WEIGHTS[pool] : 10;
      }
      tree.事件调度.权重 = w;
      await gmWrite(tree);
    } catch (e) {}
    console.log('[GM引擎] 我的故事：' + (has ? '移出' : '加入') + '「' + pool + '」（现在 ' + arr.length + ' 个池）');
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 我的故事切换失败：', e); }
}

// 池子改名（事件、大类映射、基调映射、落地轮数一起搬）
/* ══════════ v0.69.3 池设置弹窗 ══════════
   层级说明（用户 2026-11-22 确认，别和「编辑事件」混）：
     这里是**池级默认值** —— 本池所有事件都用它。
     单条事件可在事件行的「编辑事件」里单独设尺度（v0.75.0：事件级基调已退役）。 */
async function gmEvOpenPoolEditor(poolName) {
  try {
    const pool = String(poolName || '');
    if (!pool) { return; }
    const form = (typeof gmFormEnsure === 'function') ? gmFormEnsure('gmplug-pooledit') : null;
    if (!form) { return; }
    const doc = form.ownerDocument || ((typeof gmEvGetDoc === 'function') ? gmEvGetDoc() : document);
    const db = await gmEventDbEnsure();
    const g = gmGlobRead() || {};
    const tagMap = (typeof gmEvPoolTagMap === 'function') ? gmEvPoolTagMap(db) : {};
    const landMap = (typeof gmEvPoolLandMap === 'function') ? gmEvPoolLandMap() : {};
    const qMap = (typeof gmEvPoolQuietMap === 'function') ? gmEvPoolQuietMap() : {};
    const mineArr = Array.isArray(g['gm_my_pools']) ? g['gm_my_pools'] : null;
    const inMine = (mineArr === null || mineArr.indexOf(pool) >= 0);
    const land = (typeof landMap[pool] === 'number') ? landMap[pool] : '';
    const cnt = (Array.isArray(db[pool]) ? db[pool].length : 0);
    const TAG_DEF = (typeof TAG_DEFAULT !== 'undefined') ? TAG_DEFAULT : '都市恋爱';

    /* ★ v0.73.0：池成了唯一实体 —— 大类 / 落地 / 停顿 / 基调 / 尺度 / 权重 都归它，
       同时它自己管「给写手的命题」和「子风味」。以前分成「池」和「写作方向」两个列表，
       是同一件事两处可调（用户的"方向管理和尾部管理混乱"就是这么来的）。 */
    const wRaw = (typeof gmPoolWriterRaw === 'function') ? gmPoolWriterRaw(pool) : null;
    const wOn = (typeof gmPoolWriterOn === 'function') ? gmPoolWriterOn(pool) : true;
    const wTopic = (wRaw && wRaw.命题) ? String(wRaw.命题) : '';
    let _fls = (typeof gmPoolFlavorList === 'function') ? gmPoolFlavorList(pool) : [];
    const tailRaw = (g[POOL_TAIL_KEY] && typeof g[POOL_TAIL_KEY] === 'object') ? g[POOL_TAIL_KEY][pool] : '';
    const tailText = (typeof gmPoolTailText === 'function') ? await gmPoolTailText(tailRaw) : String(tailRaw || '');

    // ★ v0.73.0：下面 scaleOptsHtml 要用标签库（尺度下拉）。这里必须**本地取一次** ——
    //   曾经误用导入函数里的 curTags，导致整个池设置弹窗渲染中途报错（控件全空、子风味不显示）。
    const curTags = (typeof gmTagDbEnsure === 'function') ? gmTagDbEnsure() : {};
    const scaleOptsHtml = function (cur, emptyLabel) {
      let opts = '<option value="">' + gmP1Esc(emptyLabel || '（跟随池）') + '</option>';
      for (const name of Object.keys(curTags)) {
        if (String((curTags[name] && curTags[name].类型) || '') !== '尺度') { continue; }
        opts += '<option value="' + gmP1Esc(name) + '"' + (cur === name ? ' selected' : '') + '>'
          + gmP1Esc(String(name).replace(/^尺度-/, '')) + '</option>';
      }
      return opts;
    };

    form.innerHTML = ''
      + '<h3 style="margin:0 0 4px">池设置 · ' + gmP1Esc(pool) + '</h3>'
      + '<div class="note" style="margin:0 0 8px;font-size:11px">这个池现在有 <b>' + cnt + '</b> 条事件。下面的都是本池<b>所有事件的默认值</b>。</div>'
      + '<div class="evpool-set" style="display:grid">'
      + '<span class="k">大标签</span>'
      + '<input id="gmped-tag" class="txt" value="' + gmP1Esc(tagMap[pool] || TAG_DEF) + '" placeholder="如：都市恋爱 / 通用">'
      + '<span class="k">落地轮数</span>'
      + '<input id="gmped-land" type="number" min="1" max="30" value="' + land + '" placeholder="2">'
      + '<span class="k">余韵</span>'
      + '<span><input id="gmped-quiet" type="number" min="0" max="10" value="' + ((typeof qMap[pool] === 'number') ? qMap[pool] : '') + '" placeholder="自动">'
      + '<i class="hint">0 = 不停；留空 = 按尺度自动（只有「高」会停）</i></span>'
      + '<span class="k">演出基调</span>'
      + '<span><textarea id="gmped-tail" class="txt" rows="2" placeholder="例：日常温度，克制，不煽情">' + gmP1Esc(tailText) + '</textarea>'
      + '<i class="hint">主 AI 看到的调子，可以直接写一段话；清空 = 这个池不要基调</i></span>'
      + '<span class="k">尺度</span>'
      + '<select id="gmped-scale" class="txt">' + gmEvPoolScaleSelectHtml(pool) + '</select>'
      + '<span class="k">我的故事</span>'
      + '<span><button type="button" id="gmped-mine" class="evbtn">' + (inMine ? '移出我的故事' : '加入我的故事') + '</button></span>'
      + '<span class="k">AI 写</span>'
      + '<span><label class="ck"><input type="checkbox" id="gmped-aiwrite"' + (wOn ? ' checked' : '') + '> 让 AI 也写这个池</label>'
      + '<i class="hint">与「AI写」页「让 AI 写哪些池」是<b>同一个开关</b>；取消勾选 = 写手跳过它。已有事件与抽签不受影响。</i></span>'
      + '</div>'
      + '<div style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px">'
      /* ★ v0.73.0：这里**不再放「让 AI 写」勾选**（用户 2026-11-23：和「AI写」页的「让 AI 写哪些池」重复，
         而且点了容易以为进了「AI写」页的名单）。开/关只保留在「AI写」页一处；
         池设置里只写「写作方向」，并说明不填的后果。 */
      + '<div class="note" style="font-size:10.5px;color:var(--dim)">写作方向（给写手看的命题）</div>'
      + '<textarea id="gmped-wtopic" class="txt" rows="3" style="width:100%;box-sizing:border-box;font-size:12px" placeholder="这一池的事件该围绕什么写；留空 = 用下面的池子简介兜底">' + gmP1Esc(wTopic) + '</textarea>'
      + '<i class="hint" style="display:block;margin-top:3px">'
      + '不填也可以，但写手 AI 会缺少方向，容易写偏（它看不到剧情，只靠这段和基调）。'
      + '开关在上面「AI 写」那一行；「AI写」页可以一次调多个池。</i>'
      + '</div>'
      + '<div style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px">'
      + '<div class="note" style="font-size:11px;color:var(--dim)">子风味（可选）：同一池的几种演法。'
      + '<b>不占权重</b>，按比例在池内分配，挂几个都不会让这个题材更容易被抽到。'
      + '填了「专属基调」会<b>替换</b>父池基调（不叠加）。</div>'
      + '<div id="gmped-flavors"></div>'
      + '<button type="button" id="gmped-fadd" class="evbtn" style="margin-top:6px">＋ 加一个子风味</button>'
      + '</div>'
      + '<div class="note" style="margin:10px 0 0;font-size:10.5px;line-height:1.7">'
      + '这是<b>池级默认</b>。某条事件若在事件行的「编辑事件」里单独设过尺度，<b>以那条为准</b>。'
      + '</div>'
      + '<div style="margin-top:16px;display:flex;gap:8px;align-items:center">'
      + '<button type="button" id="gmped-rename" class="ghost" style="flex:0 0 auto">改名…</button>'
      + '<span style="flex:1 1 auto"></span>'
      + '<button type="button" id="gmped-cancel">取消</button>'
      + '<button type="button" id="gmped-save" class="draw" style="flex:0 0 92px">保存</button>'
      + '</div>';
    if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(form); } else { form.style.display = 'block'; }
    try { if (typeof gmUiThemeName === 'function') { form.setAttribute('data-theme', gmUiThemeName()); } } catch (e) {}

    const $ = function (id) { return doc.getElementById(id); };

    /* ── 子风味列表（v0.73.0）：增删只重绘这一块，不重绘整页（否则会丢用户正在填的其它字段）── */
    const renderFl = function () {
      const box = $('gmped-flavors');
      if (!box) { return; }
      if (!_fls.length) {
        box.innerHTML = '<div class="note" style="font-size:10.5px">（还没有子风味：整个池按父池基调走）</div>';
        return;
      }
      box.innerHTML = _fls.map(function (f, i) {
        return '<div data-i="' + i + '" style="border:1px solid var(--line);border-radius:8px;padding:8px;margin:6px 0">'
          + '<div style="display:flex;gap:6px;align-items:center">'
          + '<input class="txt" data-f="名" value="' + gmP1Esc(f.名 || '') + '" placeholder="子风味名（例：相爱相杀）" style="flex:1 1 auto;min-width:0">'
          + '<input type="number" data-f="比例" value="' + (f.比例 > 0 ? f.比例 : '') + '" placeholder="均分" title="比例（留空 = 均分）" style="width:62px;flex:0 0 auto">'
          + '<button type="button" class="evdel" data-del="' + i + '" title="删掉这个子风味">×</button>'
          + '</div>'
          + '<input class="txt" data-f="切面" value="' + gmP1Esc(f.切面 || '') + '" placeholder="给写手的切面（例：从日常细节里找荒诞感）" style="width:100%;box-sizing:border-box;margin-top:5px">'
          + '<input class="txt" data-f="基调" value="' + gmP1Esc(f.基调 || '') + '" placeholder="专属基调（填了就替换父池基调，不叠加）" style="width:100%;box-sizing:border-box;margin-top:5px">'
          + '<div style="display:flex;gap:6px;margin-top:5px;align-items:center">'
          + '<select class="txt" data-f="尺度" style="flex:1 1 auto;min-width:0">' + scaleOptsHtml(f.尺度 || '', '（尺度跟随池）') + '</select>'
          + '<input type="number" data-f="停顿" value="' + (typeof f.停顿 === 'number' ? f.停顿 : '') + '" placeholder="余韵(空=跟池)" title="这个子风味落地后停几轮；0 = 不停" style="width:112px;flex:0 0 auto">'
          + '</div>'
          + '</div>';
      }).join('');
      const dels = box.querySelectorAll('button[data-del]');
      for (let i = 0; i < dels.length; i++) {
        dels[i].onclick = function () {
          const k = parseInt(dels[i].getAttribute('data-del'), 10);
          syncFl();
          _fls.splice(k, 1);
          renderFl();
        };
      }
    };
    const syncFl = function () {
      const box = $('gmped-flavors');
      if (!box) { return; }
      const rows = box.querySelectorAll('[data-i]');
      const out = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const get = function (f) {
          const el = r.querySelector('[data-f="' + f + '"]');
          return el ? String(el.value == null ? '' : el.value) : '';
        };
        const nm = get('名').trim();
        if (!nm) { continue; }                     // 没名字 = 用户没填，直接丢（不留空壳）
        const r1 = parseInt(get('比例'), 10);
        const q1 = parseInt(get('停顿'), 10);
        const one = {
          名: nm,
          比例: (isFinite(r1) && r1 > 0) ? Math.min(1000, r1) : 0,
          切面: get('切面').trim(),
          基调: get('基调').trim(),
          尺度: get('尺度'),
        };
        if (isFinite(q1) && q1 >= 0) { one.停顿 = Math.max(0, Math.min(10, q1)); }
        out.push(one);
      }
      _fls = out;
    };
    renderFl();
    const fadd = $('gmped-fadd');
    if (fadd) {
      fadd.onclick = function () {
        syncFl();
        _fls.push({ 名: '', 比例: 0, 尺度: '', 基调: '', 切面: '', 停顿: undefined });
        renderFl();
      };
    }

    const btnCancel = $('gmped-cancel');
    if (btnCancel) { btnCancel.onclick = function () { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; } }; }
    const btnRename = $('gmped-rename');
    if (btnRename) {
      btnRename.onclick = async function () {
        if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
        await gmEvRenamePool(pool);
      };
    }
    const btnMine = $('gmped-mine');
    if (btnMine) {
      btnMine.onclick = async function () {
        await gmEvToggleMyPool(pool);
        const g2 = gmGlobRead() || {};
        const m2 = Array.isArray(g2['gm_my_pools']) ? g2['gm_my_pools'] : null;
        const nowIn = (m2 === null || m2.indexOf(pool) >= 0);
        btnMine.textContent = nowIn ? '移出我的故事' : '加入我的故事';
        gmUiStatus((nowIn ? '已加入' : '已移出') + '「我的故事」：' + pool);
      };
    }
    const btnSave = $('gmped-save');
    if (btnSave) {
      btnSave.onclick = async function () {
        syncFl();
        const tagEl = $('gmped-tag'), landEl = $('gmped-land'), tailEl = $('gmped-tail'), scaleEl = $('gmped-scale'), quietEl = $('gmped-quiet');
        const wonEl = $('gmped-won'), wtEl = $('gmped-wtopic'), aiEl = $('gmped-aiwrite');
        const tagV = String((tagEl && tagEl.value) || '').trim();
        const landV = String((landEl && landEl.value) || '').trim();
        const tailV = String((tailEl && tailEl.value) || '').trim();
        const scaleV = String((scaleEl && scaleEl.value) || '');
        // ★ v0.73.0：勾选框已移除（开关只留「AI写」页一处）。这里只读写作方向。
        const wTopicV = String((wtEl && wtEl.value) || '').trim();
        if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
        if (tagV) {
          const ok = await gmEvSetPoolTag(pool, tagV);
          if (ok === false) { gmUiStatus('大标签没有保存：它不能为空，决定这个池归入哪个大类。填一个再保存'); }
        }
        if (landV !== '') { await gmEvSetPoolLand(pool, landV); }
        // ★ v0.73.0：这里统一叫「余韵」，显式设置会压过尺度判定
        if (typeof gmEvSetPoolQuiet === 'function') { await gmEvSetPoolQuiet(pool, (quietEl && quietEl.value) || ''); }
        /* ★ 基调是**文本**了：清空 = 存 '无'（明确"这个池不要基调"）。
           不能存空串 —— 空串会继续回退到约定「池名-尾部」，旧基调又冒出来。 */
        await gmEvSetPoolTail(pool, tailV || '无');
        await gmEvSetPoolScale(pool, scaleV);
        // ★ 写作方向 + 子风味（**不写 开启** —— 那个开关只由「AI写」页控制，避免两处打架）
        if (typeof gmPoolWriterSet === 'function') {
          await gmPoolWriterSet(pool, { 命题: wTopicV, 子风味: _fls, 开启: !!(aiEl && aiEl.checked) });
        }
        gmUiStatus('池设置已保存：' + pool);
        console.log('[GM引擎] 池设置已保存：' + pool + '｜大标签 ' + (tagV || '(未改)')
          + '｜落地 ' + (landV || '(未改)') + '｜余韵 ' + ((quietEl && quietEl.value) || '(按尺度)')
          + '｜基调 ' + (tailV ? '有' : '(不要)') + '｜尺度 ' + (scaleV || '(默认)')
          + '｜写作方向 ' + (wTopicV ? '有' : '(空)') + '｜子风味 ' + _fls.length + ' 个');
        try { const db2 = await gmEventDbEnsure(); if (typeof gmUiRenderEventDb === 'function') { gmUiRenderEventDb(db2); } } catch (e) {}
      };
    }
  } catch (e) {
    // ★ v0.73.0：把异常存到全局，排查时能直接读（不要只进 console —— 手机上看不到 console）
    try { globalThis.__gmPoolEditErr = String((e && e.message) || e); } catch (e2) {}
    console.warn('[GM引擎] 打开池设置失败：', e);
  }
}

async function gmEvRenamePool(oldName) {
  try {
    const nn = await gmTagAskName('把池子「' + oldName + '」改名为：', oldName);
    const name = String(nn == null ? '' : nn).trim();
    if (!name || name === oldName) return;
    const db = await gmEventDbEnsure();
    if (db[name]) { await gmDlgAlert('[GM引擎] 已有同名池子「' + name + '」。\n怎么办：换一个名字，或先把旧的删掉。'); return; }

    // ★ v0.52.0：池名会被当成 key 用在 6 处配置里，改名必须**一起搬**，否则静默断链：
    //   池子尾巴（→ 基调整段丢失）、权重（→ 回出厂值）、我的故事（→ 池子消失）、
    //   AI 写作方向（→ 写出来的事件归错池）、池子尺度/简介覆盖（→ 回落默认）。
    //   另：池名不能和标签重名 —— 标签判断与池名判断都在用"名字"，同名会互相干扰。
    const tagDb = (typeof gmTagDbEnsure === 'function') ? gmTagDbEnsure() : {};
    if (tagDb[name]) {
      await gmDlgAlert('[GM引擎] 「' + name + '」已经是一个标签名了。\n池名与标签不能同名（两者共用一套名字判断）。\n怎么办：加个后缀区分，例如「' + name + '·二」。');
      return;
    }

    const ndb = {};
    for (const k of Object.keys(db)) ndb[(k === oldName) ? name : k] = db[k];
    /* ★ v0.75.2（review 修复）：事件自己记的出处（sourcePool）跟着改名。
       不改的话「AI 生成」池里那些事件还记着旧池名 → 尝鲜过滤（myPools 比对）永远失败、
       收编时 gmAiGuessSourcePool 找不到旧池而掉进「日常互动」。 */
    try {
      let _spN = 0;
      for (const _k of Object.keys(ndb)) {
        const _arr = Array.isArray(ndb[_k]) ? ndb[_k] : [];
        for (const _e of _arr) {
          if (_e && typeof _e === 'object' && String(_e.sourcePool || '') === oldName) {
            _e.sourcePool = name;
            _spN++;
          }
        }
      }
      if (_spN) { console.log('[GM引擎] 池子改名：' + _spN + ' 条事件的出处已同步为「' + name + '」'); }
    } catch (eSp) {}
    await gmEvWriteDb(ndb);

    const g = gmGlobRead() || {};
    const patch = {};
    // ① 以「池名」为 key 的映射表
    const moveKey = (key) => {
      const m = (g[key] && typeof g[key] === 'object') ? Object.assign({}, g[key]) : {};
      if (m[oldName] !== undefined) { m[name] = m[oldName]; delete m[oldName]; patch[key] = m; }
    };
    moveKey(POOL_TAG_KEY);                 // 大类归属
    moveKey(POOL_TAIL_KEY);                // 池子尾巴
    moveKey(POOL_LAND_KEY);                // 落地轮数
    if (typeof POOL_SCALE_KEY !== 'undefined') moveKey(POOL_SCALE_KEY);   // 池子尺度覆盖
    moveKey(POOL_QUIET_KEY);               // 池级余韵轮数（v0.70.7 新增，原漏改名）
    moveKey('gm_pool_intro');              // 池子简介覆盖
    /* ★ v0.75.2（review 修复）：写作命题 / 子风味 / 「让 AI 写这个池」的开关是 v0.73.0 起的
       池级配置，存在 gm_pool_writer。以前这里只搬了已退役的 gm_ai_dirs →
       给池子改一次名，这句配置与全部子风味就留在旧池名下变成孤儿（界面上看是"丢了"）。 */
    moveKey('gm_pool_writer');
    // ② 「我的故事」数组
    if (Array.isArray(g['gm_my_pools']) && g['gm_my_pools'].indexOf(oldName) >= 0) {
      patch['gm_my_pools'] = g['gm_my_pools'].map((x) => (x === oldName ? name : x));
    }
    // ③ AI 写作方向里存的「池名」
    if (g['gm_ai_dirs'] && typeof g['gm_ai_dirs'] === 'object') {
      const dirs = Object.assign({}, g['gm_ai_dirs']);
      let ch = false;
      for (const k of Object.keys(dirs)) {
        if (dirs[k] && dirs[k].池名 === oldName) {
          dirs[k] = Object.assign({}, dirs[k], { 池名: name });
          ch = true;
        }
      }
      if (ch) patch['gm_ai_dirs'] = dirs;
    }
    // ④ 权重方案（全局共享）：权重表 + 我的故事
    if (g['gm_weight_schemes'] && typeof g['gm_weight_schemes'] === 'object') {
      const all = Object.assign({}, g['gm_weight_schemes']);
      let ch = false;
      for (const sn of Object.keys(all)) {
        const it = all[sn];
        if (!it || typeof it !== 'object') continue;
        const one = Object.assign({}, it);
        if (one.权重 && typeof one.权重 === 'object' && one.权重[oldName] !== undefined) {
          const w = Object.assign({}, one.权重);
          w[name] = w[oldName]; delete w[oldName];
          one.权重 = w; ch = true;
        }
        if (Array.isArray(one.我的故事) && one.我的故事.indexOf(oldName) >= 0) {
          one.我的故事 = one.我的故事.map((x) => (x === oldName ? name : x)); ch = true;
        }
        all[sn] = one;
      }
      if (ch) patch['gm_weight_schemes'] = all;
    }
    /* ★ v0.75.2（review 修复）：草稿区 / 已用历史区里记的「池名 / 出处」也一起搬。
       不搬的话：草稿的「收编」会指向已经不存在的旧池名（只能兜底到「日常互动」）。 */
    try {
      const _dr = Array.isArray(g['gm_ai_drafts']) ? JSON.parse(JSON.stringify(g['gm_ai_drafts'])) : null;
      if (_dr) {
        let dch = false;
        for (const x of _dr) {
          if (!x || typeof x !== 'object') { continue; }
          if (String(x.pool || '') === oldName) { x.pool = name; dch = true; }
          if (x.ev && String(x.ev.sourcePool || '') === oldName) { x.ev.sourcePool = name; dch = true; }
        }
        if (dch) { patch['gm_ai_drafts'] = _dr; }
      }
      const _used = Array.isArray(g['gm_ai_used']) ? JSON.parse(JSON.stringify(g['gm_ai_used'])) : null;
      if (_used) {
        let uch = false;
        for (const e of _used) {
          if (e && String(e.sourcePool || '') === oldName) { e.sourcePool = name; uch = true; }
        }
        if (uch) { patch['gm_ai_used'] = _used; }
      }
    } catch (eAI) { console.warn('[GM引擎] 改名时同步 AI 草稿/已用区失败（其它照旧生效）：', eAI); }

    if (Object.keys(patch).length) await gmGlobWrite(patch);

    // ⑤ 本聊天的权重（chat 变量，不在全局里）
    try {
      const tree = (typeof gmRead === 'function') ? (gmRead() || {}) : {};
      const wOld = tree.事件调度 && tree.事件调度.权重;
      if (wOld && typeof wOld === 'object' && wOld[oldName] !== undefined) {
        const w = Object.assign({}, wOld);
        w[name] = w[oldName]; delete w[oldName];
        tree.事件调度 = Object.assign({}, tree.事件调度, { 权重: w });
        if (typeof gmWrite === 'function') await gmWrite(tree);
      }
    } catch (e2) { console.warn('[GM引擎] 改名时同步本聊天权重失败（其它照旧生效）：', e2); }

    console.log('[GM引擎] 池子改名：' + oldName + ' → ' + name
      + '｜已同步：事件库/大类/尾巴/落地/尺度/余韵/简介/我的故事/AI方向/权重方案/本聊天权重');
    try { gmUiRenderEventDb(ndb); } catch (e) {}
    try { if (typeof gmP1Refresh === 'function') gmP1Refresh(); } catch (e2) {}
  } catch (e) { console.warn('[GM引擎] 池子改名失败：', e); }
}

// 删除整个池子（含里面的事件）
async function gmEvDeletePool(poolName) {
  try {
    const db0 = await gmEventDbEnsure();
    const n = Array.isArray(db0[poolName]) ? db0[poolName].length : 0;
    const ok = await gmTagAskConfirm('删除整个池子「' + poolName + '」？\n\n池里的 ' + n + ' 条事件会一起被删除，不可恢复。\n'
      + '（它的归类 / 尾巴 / 落地 / 余韵 / 简介 / 我的故事 / 权重 / AI 方向引用也会一起清掉）');
    if (!ok) return;
    const db = await gmEventDbEnsure();
    delete db[poolName];
    await gmEvWriteDb(db);
    /* ★ v0.72.0：级联清理抽成公共函数 gmEvCascadeDropPools（删大类也用它）。
       覆盖面与原来一致：大类归属 / 池级尾巴 / 落地 / 尺度 / 余韵 / 简介 /
       我的故事 / AI 写作方向 / 权重方案 / 本聊天权重表。 */
    let _cascadeN = 0;
    try { _cascadeN = await gmEvCascadeDropPools([poolName]); } catch (eC) { console.warn('[GM引擎] 删池级联失败：', eC); }
    console.log('[GM引擎] 已删除池子「' + poolName + '」（含 ' + n + ' 条）'
      + (_cascadeN ? '｜级联清理 ' + _cascadeN + ' 处' : ''));
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 删池子失败：', e); }
}

// 池子下拉（挪池用）：列出所有池，当前池打 ★
function gmEvPoolOptionsHtml(curPool) {
  try {
    const db = (typeof EVENT_DB !== 'undefined') ? EVENT_DB : {};
    const g = (typeof gmGlobRead === 'function') ? (gmGlobRead() || {}) : {};
    const stored = (g[EVENT_DB_KEY] && typeof g[EVENT_DB_KEY] === 'object') ? g[EVENT_DB_KEY] : {};
    // ★ 2026-11-21：存储里有库时只用存储的（否则被删掉的出厂池会重新出现在下拉里）
    const names = (Object.keys(stored).length > 0 ? Object.keys(stored) : Object.keys(db)).filter(n => n !== '日程');
    if (names.indexOf(curPool) < 0) names.unshift(curPool);
    return names.map(n => '<option value="' + gmP1Esc(n) + '"' + (n === curPool ? ' selected' : '') + '>'
      + gmP1Esc((n === '自定义') ? '灵感池' : n) + (n === curPool ? '（当前）' : '') + '</option>').join('');
  } catch (e) { return '<option value="' + gmP1Esc(curPool) + '">' + gmP1Esc(curPool) + '</option>'; }
}


async function gmEvSetPoolTail(poolName, tagName) {
  try {
    const t = String(tagName || '').trim();
    const g = gmGlobRead() || {};
    const map = Object.assign({}, (g[POOL_TAIL_KEY] && typeof g[POOL_TAIL_KEY] === 'object') ? g[POOL_TAIL_KEY] : {});
    if (t) map[poolName] = t; else delete map[poolName];
    await gmGlobWrite({ [POOL_TAIL_KEY]: map });
    console.log('[GM引擎] 池子「' + poolName + '」演出基调 = ' + (t ? String(t).slice(0, 30) : '（清空）'));
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 设置池子尾部失败：', e); }
}

// 池子级尺度标签：下拉（「内容」页池子行用）
function gmEvPoolScaleSelectHtml(poolName) {
  try {
    const g = gmGlobRead() || {};
    const map = (g[POOL_SCALE_KEY] && typeof g[POOL_SCALE_KEY] === 'object') ? g[POOL_SCALE_KEY] : {};
    const cur = map[poolName] || '';
    const db = gmTagDbEnsure();
    // v0.38.1：默认值不再写死「尺度-池名」，改为按池名自动映射到的通用档位
    let defTag = '';
    try { if (typeof gmResolveScaleTagSync === 'function') { defTag = gmResolveScaleTagSync(poolName, null); } } catch (e1) {}
    const defTxt = defTag ? ((typeof gmScaleShortName === 'function') ? gmScaleShortName(defTag) : defTag) : '按池名自动';
    let opts = '<option value="">（默认：' + gmP1Esc(defTxt) + '）</option>';
    for (const name of Object.keys(db)) {
      if (String((db[name] && db[name].类型) || '') !== '尺度') continue;
      const sel = (cur === name) ? ' selected' : '';
      opts += '<option value="' + gmP1Esc(name) + '"' + sel + '>' + gmP1Esc(name) + '</option>';
    }
    return opts;
  } catch (e) { return ''; }
}
async function gmEvSetPoolScale(poolName, tagName) {
  try {
    const t = String(tagName || '').trim();
    const g = gmGlobRead() || {};
    const map = Object.assign({}, (g[POOL_SCALE_KEY] && typeof g[POOL_SCALE_KEY] === 'object') ? g[POOL_SCALE_KEY] : {});
    if (t) map[poolName] = t; else delete map[poolName];
    await gmGlobWrite({ [POOL_SCALE_KEY]: map });
    console.log('[GM引擎] 池子「' + poolName + '」尺度标签 = ' + (t || '（默认 尺度-' + poolName + '）'));
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 设置池子尺度失败：', e); }
}

/* ── 随机/画外设置（v0.34.0）──
   超随机：global gm_rand_super = { cd, nsfw, 题材:[], NSFW:[], 基调:[], 落地:[] }
   番外：  global gm_omake     = { on, cd, types:[], tpl }
   没填的项回退代码默认值（= 原世界书 500676 / 番外画外 那套）。 */
function gmRandSplit(text, lineMode) {
  if (typeof gmDynSplit === 'function') return gmDynSplit(text, !!lineMode);
  return String(text || '').split(lineMode ? /[\n\r、]+/ : /[\n\r、,，]+/).map(x => x.trim()).filter(Boolean);
}
function gmGlobMapGet(key) {
  try { const g = gmGlobRead() || {}; const m = g[key]; return (m && typeof m === 'object') ? JSON.parse(JSON.stringify(m)) : {}; } catch (e) { return {}; }
}
async function gmGlobMapSet(key, val) {
  try { await gmGlobWrite({ [key]: val }); return true; } catch (e) { return false; }
}
function gmFormEnsure(id) {
  const doc = (typeof gmEvGetDoc === 'function') ? gmEvGetDoc() : document;
  if (!doc) return null;
  let form = doc.getElementById(id);
  if (!form) {
    form = doc.createElement('div');
    form.id = id;
    form.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483401;background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:16px;width:min(92vw,540px);max-height:84vh;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.6)';
    (doc.documentElement || doc.body).appendChild(form);
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(null, form); } } catch (eP) {}
  }
  try { if (typeof gmUiThemeName === 'function') form.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
  return form;
}
const GM_FORM_BTN = 'background:#555;color:var(--txt);border:1px solid #666;border-radius:4px;padding:6px 10px;cursor:pointer';

function gmRandSuperOpen() {
  try {
    const form = gmFormEnsure('gmplug-randsuper');
    if (!form) return;
    const doc = form.ownerDocument || document;
    const c = gmRandSuperCfg(gmGlobMapGet('gm_rand_super'));
    form.innerHTML = '<h3 style="margin:0 0 8px;color:var(--acc)">超随机设置</h3>'
      + '<div style="font-size:11px;color:var(--dim);margin-bottom:8px">四组词各随机取一个，拼成一条事件。一行一个词（也可用顿号/逗号分隔）。</div>'
      + '<div style="margin:4px 0 8px"><span style="font-size:12px;color:var(--dim)">冷却（轮）</span> '
      + '<input id="gmrs-cd" type="number" min="1" max="999" value="' + (Number(c.cd) || 5) + '" style="width:70px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px">'
      + '<label class="ck" style="margin-left:12px"><input type="checkbox" id="gmrs-nsfw"' + (c.nsfw === false ? '' : ' checked') + '> 包含 NSFW 题材</label></div>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">题材（SFW）· ' + c['题材'].length + ' 个</div>'
      + '<textarea id="gmrs-topic" rows="4" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['题材'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">NSFW 题材 · ' + c['NSFW'].length + ' 个（关掉上面的勾就不参与）</div>'
      + '<textarea id="gmrs-nsfwlist" rows="3" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['NSFW'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">基调 · ' + c['基调'].length + ' 个</div>'
      + '<textarea id="gmrs-tone" rows="3" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['基调'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">落地内容 · ' + c['落地'].length + ' 个</div>'
      + '<textarea id="gmrs-act" rows="4" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['落地'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:8px 0 2px">正文模板（{题材} {基调} {落地内容} 会被替换）</div>'
      + '<textarea id="gmrs-tpl" rows="7" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c.tpl) + '</textarea>'
      + '<div style="margin-top:12px;text-align:right">'
      + '<button id="gmrs-reset" style="' + GM_FORM_BTN + ';margin-right:6px">恢复默认</button>'
      + '<button id="gmrs-cancel" style="' + GM_FORM_BTN + ';margin-right:6px">取消</button>'
      + '<button id="gmrs-save" style="background:var(--acc);color:var(--onAcc);border:1px solid color-mix(in srgb, var(--acc) 55%, transparent);border-radius:4px;padding:6px 14px;cursor:pointer">保存</button>'
      + '</div>';
    if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(form); } else { form.style.display = 'block'; }
    doc.getElementById('gmrs-cancel').onclick = () => { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; } };
    doc.getElementById('gmrs-reset').onclick = () => { gmRandSuperReset(); };
    doc.getElementById('gmrs-save').onclick = () => { gmRandSuperSave(); };
  } catch (e) { console.warn('[GM引擎] 打开超随机设置失败：', e); }
}
async function gmRandSuperSave() {
  try {
    const form = (typeof gmEvGetDoc === 'function' ? gmEvGetDoc() : document).getElementById('gmplug-randsuper');
    if (!form) return;
    const doc = form.ownerDocument || document;
    const 题材 = gmRandSplit(doc.getElementById('gmrs-topic').value);
    const NSFW = gmRandSplit(doc.getElementById('gmrs-nsfwlist').value);
    const 基调 = gmRandSplit(doc.getElementById('gmrs-tone').value);
    const 落地 = gmRandSplit(doc.getElementById('gmrs-act').value);
    if (!题材.length || !基调.length || !落地.length) { await gmDlgAlert('[GM引擎] 题材/基调/落地内容不能为空'); return; }
    const tpl = String(doc.getElementById('gmrs-tpl').value || '').trim();
    if (!tpl) { await gmDlgAlert('[GM引擎] 正文模板不能为空'); return; }
    if (tpl.indexOf('{题材}') < 0 && tpl.indexOf('{基调}') < 0 && tpl.indexOf('{落地内容}') < 0) {
      await gmDlgAlert('[GM引擎] 模板里至少要保留一个占位符（{题材} / {基调} / {落地内容}），否则抽到的词不会出现');
      return;
    }
    const cd = Math.max(1, Math.min(999, parseInt(doc.getElementById('gmrs-cd').value, 10) || 5));
    const nsfw = !!doc.getElementById('gmrs-nsfw').checked;
    await gmGlobMapSet('gm_rand_super', { cd: cd, nsfw: nsfw, 题材: 题材, NSFW: NSFW, 基调: 基调, 落地: 落地, tpl: tpl });
    gmUiStatus('超随机已保存（' + 题材.length + '×' + 基调.length + '×' + 落地.length + (nsfw ? ' +NSFW' : '') + ' 种组合）');
    console.log('[GM引擎] 超随机已保存｜题材' + 题材.length + ' NSFW' + NSFW.length + ' 基调' + 基调.length + ' 落地' + 落地.length + ' cd=' + cd);
    if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 保存超随机失败：', e); }
}
async function gmRandSuperReset() {
  try {
    const ok = await gmTagAskConfirm('把超随机的四组词恢复成默认？');
    if (!ok) return;
    await gmGlobMapSet('gm_rand_super', {});
    gmUiStatus('已恢复默认词组');
    gmRandSuperOpen();
  } catch (e) { console.warn('[GM引擎] 恢复超随机失败：', e); }
}

function gmRandWorldOpen() {
  try {
    const form = gmFormEnsure('gmplug-randworld');
    if (!form) return;
    const doc = form.ownerDocument || document;
    const c = gmRandWorldCfg(gmGlobMapGet('gm_rand_world'));
    form.innerHTML = '<h3 style="margin:0 0 8px;color:var(--acc)">超随机·大世界设置</h3>'
      + '<div style="font-size:11px;color:var(--dim);margin-bottom:8px">独立大成功/大失败极值概率槽 + 常态骰面 × 遭遇切口 × 走向与落点。一行一个词（也可用顿号/逗号分隔）。</div>'
      + '<div style="margin:4px 0 8px;display:flex;flex-wrap:wrap;gap:10px;align-items:center">'
      + '<span style="font-size:12px;color:var(--dim)">冷却（轮） <input id="gmrw-cd" type="number" min="1" max="999" value="' + (Number(c.cd) || 5) + '" style="width:64px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px"></span>'
      + '<span style="font-size:12px;color:var(--dim)">大成功 % <input id="gmrw-cgood" type="number" min="0" max="100" value="' + Number(c.critGood) + '" style="width:64px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px"></span>'
      + '<span style="font-size:12px;color:var(--dim)">大失败 %（填0关闭） <input id="gmrw-cbad" type="number" min="0" max="100" value="' + Number(c.critBad) + '" style="width:64px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px"></span>'
      + '</div>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">常态骰面 · ' + c['骰面'].length + ' 个</div>'
      + '<textarea id="gmrw-dice" rows="3" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['骰面'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">大成功暴击词 · ' + c['大成功'].length + ' 个</div>'
      + '<textarea id="gmrw-goodlist" rows="2" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['大成功'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">大失败重挫词 · ' + c['大失败'].length + ' 个</div>'
      + '<textarea id="gmrw-badlist" rows="2" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['大失败'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">遭遇切口 · ' + c['遭遇'].length + ' 个</div>'
      + '<textarea id="gmrw-enc" rows="3" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['遭遇'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">走向与落点 · ' + c['落点'].length + ' 个</div>'
      + '<textarea id="gmrw-out" rows="4" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c['落点'].join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:8px 0 2px">正文模板（{骰面} {遭遇} {落点} 会被替换）</div>'
      + '<textarea id="gmrw-tpl" rows="7" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c.tpl) + '</textarea>'
      + '<div style="margin-top:12px;text-align:right">'
      + '<button id="gmrw-reset" style="' + GM_FORM_BTN + ';margin-right:6px">恢复默认</button>'
      + '<button id="gmrw-cancel" style="' + GM_FORM_BTN + ';margin-right:6px">取消</button>'
      + '<button id="gmrw-save" style="background:var(--acc);color:var(--onAcc);border:1px solid color-mix(in srgb, var(--acc) 55%, transparent);border-radius:4px;padding:6px 14px;cursor:pointer">保存</button>'
      + '</div>';
    if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(form); } else { form.style.display = 'block'; }
    doc.getElementById('gmrw-cancel').onclick = () => { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; } };
    doc.getElementById('gmrw-reset').onclick = () => { gmRandWorldReset(); };
    doc.getElementById('gmrw-save').onclick = () => { gmRandWorldSave(); };
  } catch (e) { console.warn('[GM引擎] 打开超随机·大世界设置失败：', e); }
}
async function gmRandWorldSave() {
  try {
    const form = (typeof gmEvGetDoc === 'function' ? gmEvGetDoc() : document).getElementById('gmplug-randworld');
    if (!form) return;
    const doc = form.ownerDocument || document;
    const 骰面 = gmRandSplit(doc.getElementById('gmrw-dice').value);
    const 大成功 = gmRandSplit(doc.getElementById('gmrw-goodlist').value);
    const 大失败 = gmRandSplit(doc.getElementById('gmrw-badlist').value);
    const 遭遇 = gmRandSplit(doc.getElementById('gmrw-enc').value);
    const 落点 = gmRandSplit(doc.getElementById('gmrw-out').value);
    if (!骰面.length || !大成功.length || !大失败.length || !遭遇.length || !落点.length) {
      await gmDlgAlert('[GM引擎] 骰面 / 大成功 / 大失败 / 遭遇 / 落点词表均不能为空');
      return;
    }
    const tpl = String(doc.getElementById('gmrw-tpl').value || '').trim();
    if (!tpl) { await gmDlgAlert('[GM引擎] 正文模板不能为空'); return; }
    if (tpl.indexOf('{骰面}') < 0 && tpl.indexOf('{遭遇}') < 0 && tpl.indexOf('{落点}') < 0) {
      await gmDlgAlert('[GM引擎] 模板里至少要保留一个占位符（{骰面} / {遭遇} / {落点}）');
      return;
    }
    const cd = Math.max(1, Math.min(999, parseInt(doc.getElementById('gmrw-cd').value, 10) || 5));
    const cgRaw = Number(doc.getElementById('gmrw-cgood').value);
    const cbRaw = Number(doc.getElementById('gmrw-cbad').value);
    const critGood = Number.isFinite(cgRaw) ? Math.max(0, Math.min(100, cgRaw)) : 6;
    const critBad = Number.isFinite(cbRaw) ? Math.max(0, Math.min(100, cbRaw)) : 4;
    await gmGlobMapSet('gm_rand_world', { cd, critGood, critBad, 骰面, 大成功, 大失败, 遭遇, 落点, tpl });
    const comb = (骰面.length + 大成功.length + 大失败.length) * 遭遇.length * 落点.length;
    gmUiStatus('超随机·大世界已保存（' + comb + ' 种组合｜大成功 ' + critGood + '% / 大失败 ' + critBad + '%）');
    if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 保存超随机·大世界失败：', e); }
}
async function gmRandWorldReset() {
  try {
    const ok = await gmTagAskConfirm('把超随机·大世界的词表与概率恢复成默认？');
    if (!ok) return;
    await gmGlobMapSet('gm_rand_world', {});
    gmUiStatus('已恢复默认设置');
    gmRandWorldOpen();
  } catch (e) { console.warn('[GM引擎] 恢复超随机·大世界失败：', e); }
}

function gmOmakeOpen() {
  try {
    const form = gmFormEnsure('gmplug-omake');
    if (!form) return;
    const doc = form.ownerDocument || document;
    const c = gmOmakeCfg(gmGlobMapGet('gm_omake'));
    form.innerHTML = '<h3 style="margin:0 0 8px;color:var(--acc)">番外·画外设置</h3>'
      + '<div style="font-size:11px;color:var(--dim);margin-bottom:8px">'
      + '每轮从「类型」里随机抽一个，套进下面的模板（模板里的 <b>{类型}</b> 会被替换）。</div>'
      + '<div style="margin:4px 0 8px">'
      + '<label class="ck"><input type="checkbox" id="gmo-on"' + (c.on === false ? '' : ' checked') + '> 启用画外</label>'
      + '<span style="font-size:12px;color:var(--dim);margin-left:14px">冷却（轮）</span> '
      + '<input id="gmo-cd" type="number" min="1" max="999" value="' + (Number(c.cd) || 10) + '" style="width:70px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px"></div>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">类型 · ' + c.types.length + ' 个（一行一个）</div>'
      + '<textarea id="gmo-types" rows="6" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c.types.join('\n')) + '</textarea>'
      + '<div style="font-size:12px;color:var(--dim);margin:6px 0 2px">模板（{类型} 会被替换）</div>'
      + '<textarea id="gmo-tpl" rows="7" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmP1Esc(c.tpl) + '</textarea>'
      + '<div style="margin-top:12px;text-align:right">'
      + '<button id="gmo-reset" style="' + GM_FORM_BTN + ';margin-right:6px">恢复默认</button>'
      + '<button id="gmo-cancel" style="' + GM_FORM_BTN + ';margin-right:6px">取消</button>'
      + '<button id="gmo-save" style="background:var(--acc);color:var(--onAcc);border:1px solid color-mix(in srgb, var(--acc) 55%, transparent);border-radius:4px;padding:6px 14px;cursor:pointer">保存</button>'
      + '</div>';
    if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(form); } else { form.style.display = 'block'; }
    doc.getElementById('gmo-cancel').onclick = () => { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; } };
    doc.getElementById('gmo-reset').onclick = () => { gmOmakeReset(); };
    doc.getElementById('gmo-save').onclick = () => { gmOmakeSave(); };
  } catch (e) { console.warn('[GM引擎] 打开画外设置失败：', e); }
}
async function gmOmakeSave() {
  try {
    const form = (typeof gmEvGetDoc === 'function' ? gmEvGetDoc() : document).getElementById('gmplug-omake');
    if (!form) return;
    const doc = form.ownerDocument || document;
    const on = !!doc.getElementById('gmo-on').checked;
    const cd = Math.max(1, Math.min(999, parseInt(doc.getElementById('gmo-cd').value, 10) || 10));
    const types = gmRandSplit(doc.getElementById('gmo-types').value, true);
    const tpl = String(doc.getElementById('gmo-tpl').value || '').trim();
    if (!types.length) { await gmDlgAlert('[GM引擎] 类型不能为空'); return; }
    if (!tpl) { await gmDlgAlert('[GM引擎] 模板不能为空'); return; }
    if (tpl.indexOf('{类型}') < 0) { await gmDlgAlert('[GM引擎] 模板里必须保留 {类型} 占位符（否则抽到的类型不会出现）'); return; }
    await gmGlobMapSet('gm_omake', { on: on, cd: cd, types: types, tpl: tpl });
    gmUiStatus('番外画外已保存（' + types.length + ' 种类型' + (on ? '' : '｜当前已关闭') + '）');
    console.log('[GM引擎] 画外已保存｜类型' + types.length + ' cd=' + cd + ' on=' + on);
    if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
    const db = await gmEventDbEnsure();
    try { gmUiRenderEventDb(db); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 保存画外失败：', e); }
}
async function gmOmakeReset() {
  try {
    const ok = await gmTagAskConfirm('把番外画外的类型与模板恢复成默认？');
    if (!ok) return;
    await gmGlobMapSet('gm_omake', {});
    gmUiStatus('已恢复默认画外类型与模板');
    gmOmakeOpen();
  } catch (e) { console.warn('[GM引擎] 恢复画外失败：', e); }
}

// 删除事件（先确认，防误触）
async function gmEvDelete(poolName, evId) {
  try {
    const db0 = await gmEventDbEnsure();
    const list0 = (db0 && Array.isArray(db0[poolName])) ? db0[poolName] : [];
    const ev0 = list0.find(e => String(e.id) === String(evId));
    const preview = ev0 ? String(ev0.t || '').slice(0, 40) : '';
    // ★ v0.69.7：统一走 gmTagAskConfirm（项目自绘确认框）。
    //   原来优先弹浏览器原生 confirm：在手机端是系统弹窗、样式与面板完全不搭，
    //   而且 iframe 里调用 parent.confirm 还可能被浏览器当"第三方弹窗"直接拦掉 → 点了没反应。
    const ok = await gmTagAskConfirm('[GM引擎] 确定删除这条事件吗？\n\n「' + preview
      + (String(ev0 && ev0.t || '').length > 40 ? '…' : '') + '」\n\n删除后不可恢复。');
    if (!ok) return;
  } catch (e) {}
  const db = await gmEventDbEnsure();
  if (!db[poolName]) return;
  // ★ 2026-11-21：用字符串比较 —— 导入的包里 id 可能是数字类型，`!==` 会删不掉
  db[poolName] = db[poolName].filter(e => String(e && e.id) !== String(evId));
  await gmEvWriteDb(db);
  console.log('[GM引擎] 已删事件', evId, '自', poolName);
  try { gmUiRenderEventDb(db); } catch (e) {}
}

// 清空整个事件库（保留标签库/大类/落地设置，方便白板重来）
async function gmEvClearAll() {
  try {
    const db0 = await gmEventDbEnsure();
    const poolN = Object.keys(db0).filter(p => p !== '日程').length;
    let evN = 0;
    for (const p of Object.keys(db0)) evN += Array.isArray(db0[p]) ? db0[p].length : 0;
    const ok = await gmTagAskConfirm('清空整个事件库？\n\n'
      + '会删除：' + poolN + ' 个事件池、' + evN + ' 条事件\n'
      + '会保留：标签库、大类，以及各池的 基调 / 落地 / 简介 / 尺度 / 余韵 / 池写作\n'
      + '（下一步会再问你一次：大类要不要一起清）\n\n'
      + '不可恢复。建议先点「导出」做一份备份。确定清空吗？');
    if (!ok) return;
    await gmEvWriteDb({});
    // 记下"已经用过种子"，避免下次又被种子补回来
    try { await gmGlobWrite({ [EVENT_DB_KEY]: {}, 'gm_my_pools': [] }); } catch (e) {}
    // ★ v0.57.2 第二问：大类要不要一起清
    //   不清的话 gm_pool_tag / gm_tag_list 会一直留着，而导入对这两块是「只补缺失 / 只加不删」
    //   → 残留的大类会跟着回来的池子重新显形，看起来像"清空没生效"
    const wipeCats = await gmTagAskConfirm('事件库已清空。\n\n'
      + '要不要连「大类」一起清掉？\n\n'
      + '【确定】连大类名和池子的归类一起删。\n'
      + '　　　　想让导入的事件包完全按文件来，选这个。\n\n'
      + '【取消】保留现在的大类设置。\n'
      + '　　　　重导同一套事件包时不用重新归类。\n\n'
      + '（标签库、尾巴、落地轮数都不受影响）');
    if (wipeCats) {
      await gmGlobWrite({ [POOL_TAG_KEY]: {}, 'gm_tag_list': [] });
    }
    console.log('[GM引擎] 事件库已清空（删了 ' + poolN + ' 池 / ' + evN + ' 条）'
      + (wipeCats ? '｜大类也一起清了' : '｜大类保留'));
    try { gmUiRenderEventDb({}); } catch (e) {}
    await gmDlgAlert('[GM引擎] 事件库已清空' + (wipeCats ? '（大类也一起清了）' : '（大类保留）')
      + '。\n\n「我的故事」现在是空的（没有任何池子参与），而且**导入事件包不会自动加回来**。\n'
      + '导入之后请回第一页点「＋ 全部加入」，或在「内容」页每个池子行点「加入我的故事」。');
  } catch (e) { console.warn('[GM引擎] 清空事件库失败：', e); }
}

/* ★ v0.71.7（用户 2026-11-23）：导出合成一个按钮，范围在这里选。
   原来并排三个「导事件池 / 导标签与方向 / 整包导出」占地方，也不是每次都要选。 */
function gmEvExportAsk() {
  try {
    const doc = gmEvGetDoc();
    if (!doc) return;
    const old = doc.getElementById('gmplug-expask');
    const oldMask = doc.getElementById('gmplug-expask-mask');
    if (old || oldMask) {
      /* ★ v0.72.0：这里是「点一次打开、再点一次关掉」的切换。
         旧代码只 old.remove() 了**弹窗**，遮罩 gmplug-expask-mask 留在文档里 ——
         而且它已经被送进 top layer（全屏半透明、盖住一切），于是面板被锁死、只能刷新页面。
         正确做法：两个都摘掉 popover，再两个都删。 */
      try { if (typeof gmUiUnpopoverPair === 'function') { gmUiUnpopoverPair(oldMask, old); } } catch (eU) {}
      if (old) { try { old.remove(); } catch (e0) {} }
      if (oldMask) { try { oldMask.remove(); } catch (e0b) {} }
      return;
    }
    const Z = (typeof GM_Z !== 'undefined' && GM_Z) ? GM_Z : { dlgMask: 2147483400, dlg: 2147483401 };
    const mask = doc.createElement('div');
    mask.id = 'gmplug-expask-mask';
    mask.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:' + Z.dlgMask;
    const box = doc.createElement('div');
    box.id = 'gmplug-expask';
    box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:' + Z.dlg
      + ';width:min(92vw,360px);background:var(--bg2);color:var(--txt);border:1px solid var(--line);'
      + 'border-radius:12px;padding:14px 16px;box-shadow:0 8px 24px rgba(0,0,0,.6)';
    box.innerHTML = '<div style="font-weight:700;margin-bottom:4px">导出什么？</div>'
      + '<div style="font-size:11.5px;color:var(--dim);margin-bottom:10px">选一个范围，立刻下载 JSON。</div>'
      + '<div style="display:flex;flex-direction:column;gap:8px">'
      + '<button type="button" class="draw" data-scope="all">整包（事件 + 标签）</button>'
      + '<button type="button" class="ghost" data-scope="pools">只导事件池（不含标签 / 种子）</button>'
      + '<button type="button" class="ghost" data-scope="tags">只导标签（不含事件）</button>'
      + '</div>'
      + '<div style="margin-top:10px;text-align:right"><button type="button" class="ghost" data-scope="cancel">取消</button></div>';
    mask.appendChild(box);
    (doc.documentElement || doc.body).appendChild(mask);
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(mask, box); } } catch (eP) {}
    try { if (typeof gmUiThemeName === 'function') { box.setAttribute('data-theme', gmUiThemeName()); } } catch (e2) {}
    const close = function () {
      try { if (typeof gmUiUnpopoverPair === 'function') { gmUiUnpopoverPair(mask, box); } } catch (eU) {}
      try { mask.remove(); } catch (e3) {}
    };
    mask.onclick = function (e) { if (e && e.target === mask) { close(); } };
    const btns = box.querySelectorAll('button[data-scope]');
    for (let i = 0; i < btns.length; i++) {
      btns[i].onclick = function (e) {
        const sc = String(e && e.currentTarget ? e.currentTarget.getAttribute('data-scope') : 'cancel');
        close();
        if (sc === 'cancel') { return; }
        try { gmEvExport(sc); } catch (e4) { console.warn('[GM引擎] 导出失败：', e4); }
      };
    }
  } catch (e) { console.warn('[GM引擎] 打开导出选择失败：', e); }
}

// 导出：mode = 'all'(默认) / 'pools'(只事件池) / 'tags'(只标签与方向)
//   ★ v0.37.3 拆分导出：分享「事件包」和分享「标签/元素/方向包」互不污染。
/* ★ v0.75.5：把「构建导出数据」与「触发浏览器下载」拆开。
   原来两件事耦合在一个函数里 → 单测根本跑不了（一跑就碰 Blob/URL/document），
   于是"池子简介只导了覆盖层"这种缺陷没人发现。拆开后测试可以直接验 pack。 */
async function gmEvBuildPack(mode) {
  const m = (mode === 'pools' || mode === 'tags') ? mode : 'all';
  const db = await gmEventDbEnsure();
  const g = gmGlobRead() || {};
  /* ★ v0.83.6：版本号由构建时从出厂包注入（旧代码写死 v3，导出分享时版本倒退回 v3）。 */
  const pack = { 版本: (typeof GM_PACK_VERSION !== 'undefined' && GM_PACK_VERSION) ? GM_PACK_VERSION : 'GM引擎事件包', 导出范围: m };
  const tagDb = (g[TAG_DB_KEY] && typeof g[TAG_DB_KEY] === 'object') ? g[TAG_DB_KEY] : (typeof TAG_SEED !== 'undefined' ? TAG_SEED : {});
  if (m === 'all' || m === 'pools') {
    pack.事件库 = db;
    pack.池子大标签 = (g[POOL_TAG_KEY] && typeof g[POOL_TAG_KEY] === 'object') ? g[POOL_TAG_KEY] : {};
    pack.池子尾部 = (g[POOL_TAIL_KEY] && typeof g[POOL_TAIL_KEY] === 'object') ? g[POOL_TAIL_KEY] : {};
    pack.池子落地 = (g[POOL_LAND_KEY] && typeof g[POOL_LAND_KEY] === 'object') ? g[POOL_LAND_KEY] : {};
    pack.大类列表 = Array.isArray(g['gm_tag_list']) ? g['gm_tag_list'] : [];
    /* ★ v0.75.5：池子简介导出「**面板实际生效的那一份**」= 内置默认 + 用户覆盖。
       以前只导 `gm_pool_intro`（覆盖层）→ 用户从引擎导出、到编辑器里看见简介全是空
       （因为 21 条内置文案写死在 GM_POOL_INTRO_DEF 里，不落库），误以为"简介丢了"。
       语义：覆盖层里是空串 = 回到内置默认（不导出该池，避免导入后变成空简介）。 */
    pack.池子简介 = (function () {
      const out = {};
      try {
        const baseIntro = g.gm_official_updates?.events?.base?.cfg?.gm_pool_intro;
        const baseDb = g.gm_official_updates?.events?.base?.db;
        if (baseIntro && typeof baseIntro === 'object') {
          Object.assign(out, baseIntro);
          for (const k of Object.keys(GM_POOL_INTRO_DEF)) {
            if (!Object.prototype.hasOwnProperty.call(out, k) && !(baseDb && Object.prototype.hasOwnProperty.call(baseDb, k))) {
              out[k] = GM_POOL_INTRO_DEF[k];
            }
          }
        } else {
          Object.assign(out, GM_POOL_INTRO_DEF);
        }
        const cur = (g['gm_pool_intro'] && typeof g['gm_pool_intro'] === 'object') ? g['gm_pool_intro'] : {};
        for (const p of Object.keys(cur)) {
          const v = String(cur[p] == null ? '' : cur[p]).trim();
          if (v) { out[p] = v; }
        }
      } catch (e) { console.warn('[GM引擎] 导出池子简介失败（只带覆盖层）：', e); }
      return out;
    })();
    if (typeof POOL_SCALE_KEY !== 'undefined') {
      pack.池子尺度 = (g[POOL_SCALE_KEY] && typeof g[POOL_SCALE_KEY] === 'object') ? g[POOL_SCALE_KEY] : {};
    }
    // ★ v0.71.5：池级余韵轮数（v0.70.7 新增）原来既没导出也没导入 → 往返静默丢
    pack.池子余韵 = (g[POOL_QUIET_KEY] && typeof g[POOL_QUIET_KEY] === 'object') ? g[POOL_QUIET_KEY] : {};
    /* ★ v0.73.0：池写作配置（让 AI 写 / 写手命题 / 子风味）。
       不带这一块的话，导出→导入会把子风味全丢掉，而它现在是「一个池多种口味」的唯一载体。 */
    pack.池写作 = (typeof gmPoolWriterAll === 'function') ? gmPoolWriterAll() : {};
    /* ★ v1.1.11：三大动态池（超随机 / 超随机·大世界 / 番外画外）专项设置随包导出，
       让离线事件编辑器与好友分享包都能看见、编辑并往返保留完整动态词表与模板。 */
    pack.动态池设置 = {
      '超随机': gmRandSuperCfg(g['gm_rand_super']),
      '超随机·大世界': gmRandWorldCfg(g['gm_rand_world']),
      '番外': gmOmakeCfg(g['gm_omake']),
    };
  }
  if (m === 'all' || m === 'tags') {
    pack.标签库 = tagDb;
    /* ★ v0.75.0：不再导出「AI写作方向」—— 方向已并入池（命题/基调/子风味），
       导出死数据只会让人以为它还在生效。旧包仍能导入（导入侧保留兼容）。 */
    if (m === 'tags') {
      pack.大类列表 = Array.isArray(g['gm_tag_list']) ? g['gm_tag_list'] : [];
      pack.尾部库 = (g[TAIL_DB_KEY] && typeof g[TAIL_DB_KEY] === 'object') ? g[TAIL_DB_KEY] : {};
    }
  }
  return pack;
}

async function gmEvExport(mode) {
  const m = (mode === 'pools' || mode === 'tags') ? mode : 'all';
  const pack = await gmEvBuildPack(m);
  const db = pack.事件库 || {};
  const tagDb = pack.标签库 || {};
  const json = JSON.stringify(pack, null, 2);
  const stamp = new Date().toISOString().slice(0, 10);
  const fname = (m === 'pools') ? ('GM事件池-导出-' + stamp + '.json')
    : (m === 'tags' ? ('GM标签与方向-导出-' + stamp + '.json')
      : ('GM事件库-导出-' + stamp + '.json'));
  try {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    // ★ 2026-11-21：和 gmAiSeedsExport 保持一致，用父页面的 document 建下载链接。
    //   脚本 iframe 若带 sandbox 限制，用它的 document 可能点不动下载。
    const _doc = (typeof window !== 'undefined' && window.parent && window.parent.document) ? window.parent.document : document;
    const a = _doc.createElement('a');
    a.href = url; a.download = fname;
    // 某些环境里必须真正挂进 DOM 才会触发下载
    try { (_doc.body || _doc.documentElement).appendChild(a); } catch (e) {}
    a.click();
    try { a.remove(); } catch (e) {}
    URL.revokeObjectURL(url);
    if (m === 'pools') {
      const evN = Object.keys(db).reduce((s, p) => s + (Array.isArray(db[p]) ? db[p].length : 0), 0);
      console.log('[GM引擎] 已导出【仅事件池】：' + Object.keys(db).length + ' 池 / ' + evN + ' 条');
    } else if (m === 'tags') {
      console.log('[GM引擎] 已导出【仅标签】：标签 ' + Object.keys(tagDb).length + ' 个');
    } else {
      const evN = Object.keys(db).reduce((s, p) => s + (Array.isArray(db[p]) ? db[p].length : 0), 0);
      console.log('[GM引擎] 已导出事件包：' + Object.keys(db).length + ' 池 / ' + evN + ' 条 / 标签 '
        + Object.keys(pack.标签库 || {}).length + ' 个');
    }
  } catch (e) {
    console.warn('[GM引擎] 导出失败：', e);
    await gmDlgAlert('[GM引擎] 导出失败，请用复制方式');
  }
  return json;
}

/* ★ v1.0.16：按池批量导出用的小 ZIP 打包器（只存不压，STORE）。
   不引第三方库：TextEncoder + Uint8Array 就能写出浏览器认的 .zip。
   files = [{ name:'狗血.json', data:'…json 文本…' }, …] → Uint8Array */
function gmEvZipStore(files) {
  const enc = new TextEncoder();
  const list = (Array.isArray(files) ? files : []).map((f) => ({
    name: String(f && f.name != null ? f.name : 'file.json'),
    bytes: enc.encode(String(f && f.data != null ? f.data : '')),
  }));
  let table = gmEvZipStore._crc;
  if (!table) {
    table = gmEvZipStore._crc = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
  }
  const crc32 = (b) => {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
  const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
  const chunks = [];
  let offset = 0;
  const push = (arr) => { chunks.push(arr); offset += arr.length; };
  const entries = [];
  for (const f of list) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32(f.bytes);
    const local = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);   // UTF-8 文件名
    dv.setUint16(8, 0, true);        // STORE
    dv.setUint16(10, dosTime, true);
    dv.setUint16(12, dosDate, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, f.bytes.length, true);
    dv.setUint32(22, f.bytes.length, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    entries.push({ nameBytes, crc, size: f.bytes.length, localOffset: offset });
    push(local);
    push(f.bytes);
  }
  const cdStart = offset;
  for (const e of entries) {
    const h = new Uint8Array(46 + e.nameBytes.length);
    const dv = new DataView(h.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint16(8, 0x0800, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, dosTime, true);
    dv.setUint16(14, dosDate, true);
    dv.setUint32(16, e.crc, true);
    dv.setUint32(20, e.size, true);
    dv.setUint32(24, e.size, true);
    dv.setUint16(28, e.nameBytes.length, true);
    dv.setUint16(30, 0, true);
    dv.setUint16(32, 0, true);
    dv.setUint16(34, 0, true);
    dv.setUint16(36, 0, true);
    dv.setUint32(38, 0, true);
    dv.setUint32(42, e.localOffset, true);
    h.set(e.nameBytes, 46);
    push(h);
  }
  const cdSize = offset - cdStart;
  const eocd = new Uint8Array(22);
  const dv = new DataView(eocd.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(4, 0, true);
  dv.setUint16(6, 0, true);
  dv.setUint16(8, entries.length, true);
  dv.setUint16(10, entries.length, true);
  dv.setUint32(12, cdSize, true);
  dv.setUint32(16, cdStart, true);
  dv.setUint16(20, 0, true);
  push(eocd);
  const out = new Uint8Array(offset);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

// ★ v0.58.1：一键恢复官方出厂内容（事件库 + 标签库 + 大类/归类/尾巴/落地/简介）
//   与「🗑 清空事件库」互补：那个清成白板等导入文件，这个直接写回脚本里内嵌的官方数据，
//   不需要再找文件、也不受「同名不覆盖」的限制。
/* ★ v0.75.1：把出厂元数据 / 旧数据里的「尾部标签名」转成文本。
   查标签种子；查不到且明显是旧标签名 → 空串（绝不把内部名显示给用户）。 */
function gmFactoryTailText(raw) {
  const v = String(raw == null ? '' : raw).trim();
  if (!v || v === '无') { return ''; }
  const seed = (typeof TAG_SEED !== 'undefined' && TAG_SEED) ? TAG_SEED[v] : null;
  if (seed && String(seed.类型 || '') === '尾部') { return String(seed.定义 || '').trim(); }
  if (/-尾部$/.test(v) || /-入口提示$/.test(v)) { return ''; }
  return v;
}

async function gmEvRestoreFactory(opts) {
  try {
    const _noAsk = !!(opts && opts.noAsk);
    if (typeof EVENT_DB === 'undefined' || typeof TAG_SEED === 'undefined') {
      await gmDlgAlert('[GM引擎] 恢复失败：脚本里没有出厂数据（EVENT_DB / TAG_SEED 未注入）');
      return;
    }
    const updateState=gmGlobRead()?.gm_official_updates?.events;
    const remote=updateState?.remote?.data;
    const seedEvents=remote?.db||EVENT_DB,seedTags=remote?.cfg?.gm_tag_db||TAG_SEED;
    const meta=remote?{大类列表:remote.categories,...Object.fromEntries(
      Object.entries(GM_UP_CONFIG).map(([k,name])=>[name,remote.cfg[k]]))
    }:(typeof GM_FACTORY_META !== 'undefined' && GM_FACTORY_META) ? GM_FACTORY_META : {};
    let poolN = 0, evN = 0;
    for (const p of Object.keys(seedEvents)) {
      if (p === '日程') continue;
      poolN++;
      evN += (seedEvents[p] || []).length;
    }
    /* ★ v0.75.2（review 修复）：尾部标签已退役，恢复官方时**不会**把它们装回来。
       弹窗里的数字要按「实际会装回的非尾部标签」算，否则会显示 34 个而界面只有 14 个。 */
    const _seedActive = Object.keys(seedTags).filter(function (n) {
      return String((seedTags[n] || {}).类型 || '') !== '尾部';
    }).length;
    const ok = _noAsk ? true : await gmTagAskConfirm('恢复官方出厂内容？\n\n'
      + '会把下面这些全部换回官方：\n'
      + '· 事件库（' + poolN + ' 个池 / ' + evN + ' 条）\n'
      + '· 标签库（' + _seedActive + ' 个，含全部定义与类型；尾部标签已退役，不再装回）\n'
      + '· 大类列表与池子归类\n'
      + '· 池级基调 / 落地轮数 / 池子简介 / 池级尺度 / 池级余韵\n'
      + '· 池写作（写作命题 / 子风味）\n'
      + '（「我的故事」与权重**保持你现在这套**，不会被换掉）\n\n'
      + '你在这几处改过的都会被覆盖，不可恢复。\n'
      + '（聊天里已经发生的进度——暗线、冷却、占用——不受影响）');
    if (!ok) return;
    const db = JSON.parse(JSON.stringify(seedEvents));
    await gmEvWriteDb(db);
    /* ★ v0.83.6（用户 2026-11-28 拍板）：恢复官方**不再重置「我的故事」与权重**。
       它只负责内容（事件 / 标签 / 大类 / 池级配置）；口味方案（恋爱向 / 一般向 / 自存）
       是你自己的选择，不该被一次「恢复官方」悄悄换掉。
       只有从没设过（gm_my_pools 不是数组）时才装出厂预设 —— 保证新装可用。 */
    let _mine = null;
    let _wN = 0;
    let _keepScheme = false;
    try {
      const _g0 = gmGlobRead() || {};
      if (Array.isArray(_g0['gm_my_pools'])) { _keepScheme = true; }
    } catch (eM0) {}
    try {
      if (!_keepScheme) {
        _mine = (typeof gmP1FactoryPools === 'function') ? gmP1FactoryPools() : [];
        if (typeof gmP1FactoryWeights === 'function' && typeof gmWrite === 'function') {
          const _t = gmRead() || {};
          _t.事件调度 = _t.事件调度 || {};
          _t.事件调度.权重 = gmP1FactoryWeights();
          await gmWrite(_t);
          _wN = Object.keys(_t.事件调度.权重).length;
        }
        if (typeof gmSchemeSetCurName === 'function') { await gmSchemeSetCurName('出厂'); }
      }
    } catch (eW) { console.warn('[GM引擎] 写回出厂权重失败（不影响事件库）：', eW); }
    const panelConfig=gmGlobRead()?.gm_panel_r17;
    const restored={};
    if(panelConfig){
      const aliases={...panelConfig.aliases};
      for(const name of Object.keys(db))delete aliases[name];
      restored.gm_panel_r17={...panelConfig,aliases,officialPoolRev:panelConfig.poolChanges?.length||0};
    }
    await gmGlobWrite({
      ...restored,
      [TAG_DB_KEY]: (function () {
        const out = {};
        for (const n of Object.keys(seedTags)) {
          // ★ v0.75.1：尾部标签已退役 —— 「恢复官方」也不能把它们装回来
          if (String((seedTags[n] || {}).类型 || '') === '尾部') { continue; }
          out[n] = JSON.parse(JSON.stringify(seedTags[n]));
        }
        return out;
      })(),
      [POOL_TAG_KEY]: JSON.parse(JSON.stringify(meta.池子大标签 || {})),
      [POOL_TAIL_KEY]: (function () {
        // ★ v0.75.1：出厂池基调是旧标签名 → 存文本，别再存名字
        const out = {};
        const src = meta.池子尾部 || {};
        for (const p of Object.keys(src)) { out[p] = gmFactoryTailText(src[p]); }
        return out;
      })(),
      [POOL_LAND_KEY]: JSON.parse(JSON.stringify(meta.池子落地 || {})),
      'gm_tag_list': (meta.大类列表 || []).slice(),
      'gm_pool_intro': {},
      ...(typeof gmUpFactory==='function'?{gm_official_updates:{
        ...gmGlobRead().gm_official_updates,
        events:{mode:gmUpMode(gmGlobRead(),'events'),base:remote||gmUpFactory(),version:GM_ENGINE_VERSION,
          ...(remote?{remote:updateState.remote}:{})}
      }}:{}),
      /* ★ v0.83.6：池级尺度 / 余韵 / 池写作 一并回出厂。
         以前只恢复 基调/落地/简介，于是「命题（15 池）、尺度（16 项）、余韵（2 项）」全丢，
         「异常」命题还退回旧的轻喜剧口径（内置方向种子没跟着改）。 */
      'gm_pool_scale': JSON.parse(JSON.stringify(meta.池子尺度 || {})),
      'gm_pool_quiet': JSON.parse(JSON.stringify(meta.池子余韵 || {})),
      'gm_pool_writer': (function () {
        const s = meta.池写作;
        return (s && typeof s === 'object' && Object.keys(s).length) ? JSON.parse(JSON.stringify(s)) : {};
      })(),
      'gm_pool_writer_ver': (function () {
        const s = meta.池写作;
        return (s && typeof s === 'object' && Object.keys(s).length) ? 2 : 1;
      })(),
      'gm_rand_super': (meta.动态池设置 && meta.动态池设置['超随机']) ? gmRandSuperCfg(meta.动态池设置['超随机']) : {},
      'gm_rand_world': (meta.动态池设置 && meta.动态池设置['超随机·大世界']) ? gmRandWorldCfg(meta.动态池设置['超随机·大世界']) : {},
      'gm_omake': (meta.动态池设置 && meta.动态池设置['番外']) ? gmOmakeCfg(meta.动态池设置['番外']) : {},
      ...(_mine ? { 'gm_my_pools': _mine } : {}),
    });
    /* 清零后重跑一次「方向种子 → 池」迁移：把官方命题与三组出厂子风味装回来。
       （它只在版本 < 2 时跑，所以先写 ver=1。） */
    try { if (typeof gmAiMigrateDirsToPools === 'function') { await gmAiMigrateDirsToPools(); } } catch (eW2) { console.warn('[GM引擎] 恢复池写作配置失败：', eW2); }
    console.log('[GM引擎] 已恢复官方出厂内容：' + poolN + ' 池 / ' + evN + ' 条 / 标签 '
      + _seedActive + ' 个｜大类 ' + (meta.大类列表 || []).join('、')
      + '｜' + (_keepScheme ? '我的故事与权重：保持现状（未动）' : ('参与池子 ' + (_mine || []).length + ' 个（权重回出厂）')));
    try { gmUiRenderEventDb(db); } catch (e) {}
    try { gmTagRefresh(); } catch (e) {}
    await gmDlgAlert('[GM引擎] 已恢复官方出厂内容。\n事件 ' + evN + ' 条｜标签 ' + _seedActive
      + ' 个｜大类 ' + (meta.大类列表 || []).join(' / ')
      + '\n池级配置已回出厂：基调 / 落地 / 简介 / 尺度 / 余韵 / 池写作'
      + '\n' + (_keepScheme
        ? '「我的故事」与权重保持你当前这套（没动）。'
        : ('「我的故事」已装回出厂预设：' + (_mine || []).length + ' 个池参与（权重已写回，共 ' + _wN + ' 项）。')));
  } catch (e) {
    console.warn('[GM引擎] 恢复官方失败：', e);
    await gmDlgAlert('[GM引擎] 恢复官方失败：' + e.message);
  }
}

// 「以文件为准」的差异预览（只读，不改任何东西）
//   给导入弹窗用：勾上「以文件为准」时先展示"会发生什么"，确认后才真动
// 导入前整包检查。独立编辑器也使用此函数。不要在此读取或初始化酒馆变量。
function gmEvValidateImport(pack, selectedPools) {
  const dict = v => v && typeof v === 'object' && !Array.isArray(v);
  const has = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const fail = reason => { throw new Error(reason + '。已停止导入，未修改现有内容。'); };
  if (!dict(pack)) fail('请选择事件包 JSON');
  if (pack.格式 === 'GM调度引擎-事件包' || has(pack,'池属性') || has(pack,'池分类'))
    fail('检测到其他引擎的事件包' + (typeof pack.版本 === 'string' ? '（版本 ' + pack.版本.slice(0,40) + '）' : '') + '，主线、日期池和标签指令无法直接导入，请先转换格式');
  if (pack.kind === 'events' && pack.data?.db) fail('这是官方更新文件，请使用设置里的「内容更新」');
  for (const k of ['事件库','标签库','AI写作方向','尾部库','池子大标签','池子尾部','池子默认尾部','池子落地','池子尺度','池子余韵','池写作','池子简介','动态池设置']) {
    if (!has(pack,k)) continue;
    if (!dict(pack[k])) fail(k + ' 应为按名称组织的对象');
    for (const n of Object.keys(pack[k])) if (!n.trim() || has(Object.prototype,n) || n === 'prototype') fail(k+' 中存在不可用的名称');
  }
  for (const [pName, dCfg] of Object.entries(pack.动态池设置 || {})) {
    if (!dict(dCfg)) fail('动态池设置「' + pName + '」应为配置对象');
    for (const [fk, fv] of Object.entries(dCfg)) {
      if (has(Object.prototype, fk) || fk === 'prototype') fail('动态池设置「' + pName + '」含不可用字段');
      if (Array.isArray(fv) && fv.some(s => typeof s !== 'string' || !s.trim()))
        fail('动态池设置「' + pName + ' → ' + fk + '」词表不能包含空项或非字符串');
      if (typeof fv === 'number' && !Number.isFinite(fv))
        fail('动态池设置「' + pName + ' → ' + fk + '」数值无效');
    }
  }
  if (has(pack,'大类列表') && (!Array.isArray(pack.大类列表) || pack.大类列表.some(c=>typeof c!=='string'||!c.trim()))) fail('大类列表格式不兼容');
  const db = pack.事件库 || {};
  if (selectedPools && (!Array.isArray(selectedPools) || selectedPools.some(k=>!has(db,k)))) fail('选择的池子与文件不匹配，请重新选择');
  for (const [name,list] of Object.entries(db)) {
    if (!Array.isArray(list)) fail('「'+name+'」应为事件列表');
    for (let i=0;i<list.length;i++) {
      const e=list[i], pos='「'+name+'」第 '+(i+1)+' 条';
      if (!dict(e) || typeof e.t !== 'string' || !e.t.trim())
        fail(pos + (dict(e) && (has(e,'txt') || has(e,'text')) ? '使用其他格式的正文字段，请先转换成原版事件包' : '缺少有效正文 t'));
      if (has(e,'prereq') || has(e,'dateCfg') || e.kind==='main') fail(pos+'含不支持的前置、日期或主线规则');
      if (has(e,'tags') && (!Array.isArray(e.tags) || e.tags.some(t=>typeof t!=='string'||!t.trim()))) fail(pos+'的标签列表无效');
    }
  }
  for (const [name,t] of Object.entries(pack.标签库||{})) {
    if (!dict(t) || has(t,'指令') || (has(t,'说明') && !has(t,'定义')) || (has(t,'定义') && typeof t.定义!=='string'))
      fail('标签「'+name+'」的定义格式不兼容');
  }
}

function gmEvImportDiff(pack, selectedPools) {
  gmEvValidateImport(pack, selectedPools);
  const out = { tagOverwrite: [], tagAdd: [], tagDel: [], catDel: [], catAdd: [], evCur: 0, evNew: 0, pools: [], introChange: 0, skipped: [] };
  try {
    const g = gmGlobRead() || {};
    const curTags = (g[TAG_DB_KEY] && typeof g[TAG_DB_KEY] === 'object') ? g[TAG_DB_KEY] : {};
    const incTags = (pack.标签库 && typeof pack.标签库 === 'object') ? pack.标签库 : {};
    const curCats = Array.isArray(g['gm_tag_list']) ? g['gm_tag_list'] : [];
    const incCats = Array.isArray(pack.大类列表) ? pack.大类列表 : [];
    const curDb = (g[EVENT_DB_KEY] && typeof g[EVENT_DB_KEY] === 'object') ? g[EVENT_DB_KEY] : {};
    const incDb = (pack.事件库 && typeof pack.事件库 === 'object') ? pack.事件库 : {};
    const pools = (Array.isArray(selectedPools) && selectedPools.length) ? selectedPools : Object.keys(incDb);
    out.pools = pools;
    for (const p of pools) {
      out.evCur += Array.isArray(curDb[p]) ? curDb[p].length : 0;
      out.evNew += Array.isArray(incDb[p]) ? incDb[p].length : 0;
    }
    for (const n of Object.keys(incTags)) {
      if (curTags[n] == null) out.tagAdd.push(n);
      else if (String((curTags[n] && curTags[n].定义) || '') !== String((incTags[n] || {}).定义 || '')) out.tagOverwrite.push(n);
    }
    out.tagDel = (pack && Object.prototype.hasOwnProperty.call(pack, '标签库'))
      ? Object.keys(curTags).filter(n => !(n in incTags)) : [];
    if (!(pack && Object.prototype.hasOwnProperty.call(pack, '标签库'))) { out.skipped.push('标签库'); }
    out.catDel = (pack && Array.isArray(pack.大类列表))
      ? curCats.filter(c => incCats.indexOf(c) < 0) : [];
    if (!(pack && Array.isArray(pack.大类列表))) { out.skipped.push('大类列表'); }
    if (!(pack && (Object.prototype.hasOwnProperty.call(pack, '池子大标签')))) { out.skipped.push('池子大类归类'); }
    if (!(pack && (Object.prototype.hasOwnProperty.call(pack, '池子尾部')
      || Object.prototype.hasOwnProperty.call(pack, '池子默认尾部')))) { out.skipped.push('池子尾巴'); }
    if (!(pack && Object.prototype.hasOwnProperty.call(pack, '池子尺度'))) { out.skipped.push('池子尺度'); }
    if (!(pack && Object.prototype.hasOwnProperty.call(pack, '池子余韵'))) { out.skipped.push('池级余韵'); }
    out.catAdd = incCats.filter(c => curCats.indexOf(c) < 0);
    const curIntro = (g['gm_pool_intro'] && typeof g['gm_pool_intro'] === 'object') ? g['gm_pool_intro'] : {};
    const incIntro = (pack.池子简介 && typeof pack.池子简介 === 'object') ? pack.池子简介 : {};
    for (const p of Object.keys(incIntro)) {
      const v = String(incIntro[p] || '').trim();
      if (v && String(curIntro[p] || '') !== v) out.introChange++;
    }
    /* ★ v0.83.6：这 3 块「以文件为准」时会被覆盖，但以前预览一个字都不提（用户确认时看不见）。 */
    const curWriter = (typeof gmPoolWriterAll === 'function') ? gmPoolWriterAll() : {};
    const incWriter2 = (pack.池写作 && typeof pack.池写作 === 'object') ? pack.池写作 : {};
    out.writerChange = 0; out.writerPools = [];
    for (const p of Object.keys(incWriter2)) {
      if (JSON.stringify(curWriter[p] || {}) !== JSON.stringify(incWriter2[p] || {})) { out.writerChange++; out.writerPools.push(p); }
    }
    const curScale2 = (g['gm_pool_scale'] && typeof g['gm_pool_scale'] === 'object') ? g['gm_pool_scale'] : {};
    const incScale2 = (pack.池子尺度 && typeof pack.池子尺度 === 'object') ? pack.池子尺度 : {};
    out.scaleChange = 0;
    for (const p of Object.keys(incScale2)) {
      if (String(curScale2[p] == null ? '' : curScale2[p]).trim() !== String(incScale2[p] == null ? '' : incScale2[p]).trim()) out.scaleChange++;
    }
    const curQuiet2 = (g['gm_pool_quiet'] && typeof g['gm_pool_quiet'] === 'object') ? g['gm_pool_quiet'] : {};
    const incQuiet2 = (pack.池子余韵 && typeof pack.池子余韵 === 'object') ? pack.池子余韵 : {};
    out.quietChange = 0;
    for (const p of Object.keys(incQuiet2)) {
      if (Number(curQuiet2[p] == null ? -1 : curQuiet2[p]) !== Number(incQuiet2[p])) out.quietChange++;
    }
    const incDyn2 = (pack.动态池设置 && typeof pack.动态池设置 === 'object') ? pack.动态池设置 : {};
    const dynLive = { '超随机': gmRandSuperCfg(g['gm_rand_super']), '超随机·大世界': gmRandWorldCfg(g['gm_rand_world']), '番外': gmOmakeCfg(g['gm_omake']) };
    out.dynChange = 0; out.dynPools = [];
    for (const p of ['超随机', '超随机·大世界', '番外']) {
      if (!incDyn2[p] || (Array.isArray(selectedPools) && selectedPools.length && selectedPools.indexOf(p) < 0)) continue;
      const normInc = gmDynNormalizeOne(p, incDyn2[p]);
      if (JSON.stringify(dynLive[p]) !== JSON.stringify(normInc)) { out.dynChange++; out.dynPools.push(p); }
    }
  } catch (e) { console.warn('[GM引擎] 差异预览失败：', e); }
  return out;
}

// 把差异渲染成给人看的一段话
function gmEvDiffText(d) {
  // 引擎会在运行时自动重建 / 已废弃的标签，删除它们没有副作用 —— 标注出来免得吓人
  const AUTO_TAGS = {
    'AI生成': '引擎写事件时自动建，删了会重建',
    'AI生成-尾部': '旧版残留，可删',
  };
  const L = [];
  L.push('事件：' + d.pools.length + ' 个池子 → 现有 ' + d.evCur + ' 条会被清空，写入文件里的 ' + d.evNew + ' 条');
  L.push('标签：覆盖 ' + d.tagOverwrite.length + ' 个、新增 ' + d.tagAdd.length + ' 个、删除 ' + d.tagDel.length + ' 个');
  if (d.tagDel.length) {
    const named = d.tagDel.slice(0, 8).map(n => AUTO_TAGS[n] ? (n + '（' + AUTO_TAGS[n] + '）') : n);
    L.push('　将被删除：' + named.join('、') + (d.tagDel.length > 8 ? ' …共 ' + d.tagDel.length + ' 个' : ''));
  }
  L.push('大类：删除 ' + d.catDel.length + ' 个、新增 ' + d.catAdd.length + ' 个');
  if (d.catDel.length) L.push('　将被删除：' + d.catDel.join('、'));
  if (d.catAdd.length) L.push('　将被新增：' + d.catAdd.join('、'));
  L.push('池子简介：更新 ' + d.introChange + ' 个');
  if (d.writerChange) L.push('池写作：' + d.writerChange + ' 个池的「命题 / 子风味」会被文件替换'
    + (d.writerPools && d.writerPools.length ? '（' + d.writerPools.slice(0, 6).join('、') + (d.writerPools.length > 6 ? ' …' : '') + '）' : ''));
  if (d.scaleChange) L.push('池级尺度：' + d.scaleChange + ' 个池会被改写');
  if (d.quietChange) L.push('池级余韵：' + d.quietChange + ' 个池会被改写');
  if (d.dynChange) L.push('动态池专项设置：' + d.dynChange + ' 个池会被文件替换（' + (d.dynPools || []).join('、') + '）');
  if (d.skipped && d.skipped.length) {
    L.push('原样保留：' + d.skipped.join('、') + '（文件里没有这一块，不会被删）');
  }
  return L.join('\n');
}

// 导入：合并（不覆盖）+ 按正文去重
// selectedPools 为空/未传 = 全部池子；也支持「纯标签包」「纯方向包」（没有事件库字段）
// ★ opts.force = 「以文件为准」：选中的池子清空重导、标签库完全按文件（含删除多余）、大类列表整体替换。
//   默认 false = 老行为（只补缺失，保护用户手改的标签）。
async function gmEvMergeImport(pack, selectedPools, opts) {
  const force = !!(opts && opts.force);
  const report = { added: 0, dup: 0, pools: 0, tagsAdded: 0, tagConflicts: 0, otherPool: 0, dirsAdded: 0, introSet: 0, tailDef: 0, tailMap: 0, force: force, evReplaced: 0, tagsReplaced: 0, tagsDeleted: 0, catsReplaced: 0, forceSkipped: [], tagsAuto: [], dupMerged: 0 };
  try {
    if (!pack || typeof pack !== 'object') {
      report.blocked = true;
      await gmDlgAlert('[GM引擎] 导入失败：这不是有效的 JSON 文件。\n怎么办：确认选的是事件编辑器或面板「导出」出来的 .json（别选 .html / .txt）。');
      return report;
    }
    gmEvValidateImport(pack, selectedPools);
    // 共梦的「覆盖选中池」不授权替换整库的标签、分组、方向和其他池设置。
    const scoped=opts?.scoped===true;
    if(scoped){
      if(!selectedPools?.length)throw Error('请选择要导入的池');
      const names=new Set(selectedPools),subset=m=>Object.fromEntries(Object.entries(m).filter(([n])=>names.has(n)));
      pack={...pack};
      for(const k of ['事件库','池子大标签','池子尾部','池子默认尾部','池子落地','池子尺度','池子余韵','池写作','池子简介','动态池设置'])
        if(pack[k])pack[k]=subset(pack[k]);
      const refs=new Set(Object.values(pack.事件库).flatMap(a=>a.flatMap(e=>e.tags||[])));
      for(const k of ['池子尺度','池子尾部','池子默认尾部'])for(const v of Object.values(pack[k]||{}))refs.add(v);
      for(const w of Object.values(pack.池写作||{}))for(const f of w.子风味||[])refs.add(f.尺度);
      if(pack.标签库)pack.标签库=Object.fromEntries(Object.entries(pack.标签库).filter(([k])=>refs.has(k)));
      pack.大类列表=[...new Set(Object.values(pack.池子大标签||{}).filter(Boolean))];
      delete pack.AI写作方向;delete pack.尾部库;
    }
    const hasPools = !!(pack.事件库 && typeof pack.事件库 === 'object');
    const hasTags = !!(pack.标签库 && typeof pack.标签库 === 'object');
    const hasDirs = !!(pack.AI写作方向 && typeof pack.AI写作方向 === 'object');
    const hasDyn = !!(pack.动态池设置 && typeof pack.动态池设置 === 'object' && Object.keys(pack.动态池设置).length);
    /* ★ v0.71.2：「以文件为准」必须**先看文件里有没有这一块**，再决定删不删。
       以前直接拿 incTags / incPoolTag 去删「文件里没有的」—— 可「导事件池」的文件根本不含标签库，
       于是勾一次 force 就把整个标签库清空（还顺手清掉池子大类归类），预览里只写「删除 N 个标签」，
       极容易看漏。（用户 2026-11-23 由 review 指出。）
       口径：**文件里没提到这块 → 一个字都不动**；提到了才按文件整体覆盖。 */
    const hasPoolTag = !!(pack && Object.prototype.hasOwnProperty.call(pack, '池子大标签'));
    const hasPoolTail = !!(pack && (Object.prototype.hasOwnProperty.call(pack, '池子尾部')
      || Object.prototype.hasOwnProperty.call(pack, '池子默认尾部')));
    const hasCatList = !!(pack && Array.isArray(pack.大类列表));
    const hasScale = !!(pack && Object.prototype.hasOwnProperty.call(pack, '池子尺度'));
    const hasQuiet = !!(pack && Object.prototype.hasOwnProperty.call(pack, '池子余韵'));
    if (!hasPools && !hasTags && !hasDirs && !hasDyn) {
      report.blocked = true;
      await gmDlgAlert('[GM引擎] 导入失败：文件里没有可导入的内容。\n怎么办：它可能只是某个切片（比如只导了种子库）。换完整事件包再试。');
      return report;
    }
    const cur = await gmEventDbEnsure();
    const initialDb=JSON.stringify(cur);
    const g0 = gmGlobRead() || {};
    const curTags = (g0[TAG_DB_KEY] && typeof g0[TAG_DB_KEY] === 'object') ? JSON.parse(JSON.stringify(g0[TAG_DB_KEY])) : gmTagDbEnsure();
    const curPoolTag = Object.assign({}, (g0[POOL_TAG_KEY] && typeof g0[POOL_TAG_KEY] === 'object') ? g0[POOL_TAG_KEY] : {});
    const curPoolTail = Object.assign({}, (g0[POOL_TAIL_KEY] && typeof g0[POOL_TAIL_KEY] === 'object') ? g0[POOL_TAIL_KEY] : {});
    const curLand = Object.assign({}, (g0[POOL_LAND_KEY] && typeof g0[POOL_LAND_KEY] === 'object') ? g0[POOL_LAND_KEY] : {});
    let curScale = (typeof POOL_SCALE_KEY !== 'undefined' && g0[POOL_SCALE_KEY] && typeof g0[POOL_SCALE_KEY] === 'object')
      ? Object.assign({}, g0[POOL_SCALE_KEY]) : {};
    let curQuiet = (g0[POOL_QUIET_KEY] && typeof g0[POOL_QUIET_KEY] === 'object') ? Object.assign({}, g0[POOL_QUIET_KEY]) : {};
    let curTagList = Array.isArray(g0['gm_tag_list']) ? g0['gm_tag_list'].slice() : [];
    const curTails = await gmTailDbEnsure();
    const curDirs = (g0['gm_ai_dirs'] && typeof g0['gm_ai_dirs'] === 'object') ? JSON.parse(JSON.stringify(g0['gm_ai_dirs'])) : {};

    const inc = pack.事件库 || {};
    const incTags = (pack.标签库 && typeof pack.标签库 === 'object') ? pack.标签库 : {};
    const incDirs = (pack.AI写作方向 && typeof pack.AI写作方向 === 'object') ? pack.AI写作方向 : {};
    const incPoolTag = (pack.池子大标签 && typeof pack.池子大标签 === 'object') ? pack.池子大标签 : {};
    const incPoolTail = (pack.池子尾部 && typeof pack.池子尾部 === 'object') ? pack.池子尾部
      : ((pack.池子默认尾部 && typeof pack.池子默认尾部 === 'object') ? pack.池子默认尾部 : {});
    const incLand = (pack.池子落地 && typeof pack.池子落地 === 'object') ? pack.池子落地 : {};
    /* ★ v0.71.5：这两块原来只在导出侧存在，导入侧一行都没读 ——
       「池子尺度」导出再导入 = 静默丢失；「池级余韵」（v0.70.7）连导出都没带。 */
    const incScale = (pack.池子尺度 && typeof pack.池子尺度 === 'object') ? pack.池子尺度 : {};
    const incQuiet = (pack.池子余韵 && typeof pack.池子余韵 === 'object') ? pack.池子余韵 : {};
    /* ★ v0.73.0：池写作配置（让 AI 写 / 写手命题 / 子风味）。
       语义与「池子尺度」一致：文件里提到的池**以文件为准**覆盖，没提到的池一个字不动。
       （它是配置不是内容，所以不做"只补缺失"——否则导出再导入，改过的子风味永远回不去。） */
    const incWriter = (pack.池写作 && typeof pack.池写作 === 'object') ? pack.池写作 : {};
    // ★ v0.56.1：编辑器现在也能改「池子简介」，导入时一并写进 gm_pool_intro（面板显示的覆盖钩子）
    const incIntro = (pack.池子简介 && typeof pack.池子简介 === 'object') ? pack.池子简介 : {};
    const curIntro = Object.assign({}, (g0['gm_pool_intro'] && typeof g0['gm_pool_intro'] === 'object') ? g0['gm_pool_intro'] : {});
    const incTagList = Array.isArray(pack.大类列表) ? pack.大类列表 : [];
    const picked = (Array.isArray(selectedPools) && selectedPools.length) ? selectedPools : Object.keys(inc);

    // 同 ID 不同正文不能靠追加解决。先检查全部选中池，避免部分写入。
    const occupied = new Map();
    for (const [pool,list] of Object.entries(cur)) {
      if (force && picked.includes(pool)) continue;
      for (const e of list) if(e.id) occupied.set(String(e.id),[pool,e.t]);
    }
    for (const pool of picked) for(const e of Array.isArray(inc[pool])?inc[pool]:[]) {
      if(!e?.t) continue;
      const key=String(e.id||gmEvKey(e.t)), prior=occupied.get(key);
      if(prior && (prior[0]!==pool || prior[1]!==e.t)) {
        await gmDlgAlert('事件 ID 冲突 · '+key+'（'+prior[0]+' / '+pool+'）。本次未导入。官方升级请用设置里的「内容更新」，拓展包请先更换冲突 ID。');
        report.blocked=true;
        return report;
      }
      occupied.set(key,[pool,e.t]);
    }
    // ★ 以文件为准：先把选中的池子清空，事件完全等于文件（能删掉你删过的事件）
    if (force) {
      for (const pool of picked) {
        if (Array.isArray(cur[pool])) report.evReplaced += cur[pool].length;
        cur[pool] = [];
      }
    }

    for (const pool of picked) {
      const list = Array.isArray(inc[pool]) ? inc[pool] : [];
      if (!cur[pool]) cur[pool] = [];
      for (const e of list) {
        if (!e || typeof e.t !== 'string') continue;
        const _old = cur[pool].find(x => String(x.t) === String(e.t));
        if (_old) {
          report.dup++;
          /* ★ v0.97.0（2026-12-06）：重复事件不再整条丢弃 —— 至少把「标签」并进去。
             用户实测：给事件加了标签、导出再导入，标签进了库、事件却没带上，
             因为这里看到正文相同就 continue 了。
             语义：合并模式 = 「只加不删」；标签取并集（本地已有的一律保留），
             所以重复导入是幂等的，也不会把你删掉的标签重新加回来（除非包里确实有）。 */
          let _add = 0;
          if (Array.isArray(e.tags) && e.tags.length) {
            _old.tags = Array.isArray(_old.tags) ? _old.tags : [];
            for (const _tg of e.tags) {
              const _nm = String(_tg == null ? '' : _tg).trim();
              if (_nm && _old.tags.indexOf(_nm) < 0) { _old.tags.push(_nm); _add++; }
            }
          }
          /* 老包可能只有 once 字段、没打「一次性」标签 → 一并补成标签（显示与判定统一） */
          if (e.once === true) {
            _old.tags = Array.isArray(_old.tags) ? _old.tags : [];
            if (_old.tags.indexOf('一次性') < 0) { _old.tags.push('一次性'); _add++; }
          }
          if (_add) { report.dupMerged = (report.dupMerged || 0) + 1; }
          continue;
        }
        try {
          for (const op of Object.keys(cur)) {
            if (op !== pool && Array.isArray(cur[op]) && cur[op].some(x => String(x.t) === String(e.t))) {
              report.otherPool++; break;
            }
          }
        } catch (e2) {}
        const ev = { id: (e.id && String(e.id)) || gmEvKey(e.t), cd: (typeof e.cd === 'number' ? e.cd : 20), t: e.t };
        if (e.once === true) ev.once = true;
        if (Array.isArray(e.tags) && e.tags.length) ev.tags = e.tags.slice();   // 之前这里把 tags 丢了
        if (e.tp) ev.tp = e.tp;
        if (e.act) ev.act = e.act;
        if (e.scale) ev.scale = e.scale;
        if (e.scaleTag) ev.scaleTag = e.scaleTag;
        if (e.land) ev.land = e.land;
        if (e.sub) ev.sub = e.sub;
        if (e.sourcePool) ev.sourcePool = e.sourcePool;
        if (e.note) ev.note = e.note;
        cur[pool].push(ev);
        report.added++;
      }
      report.pools++;
    }
    /* ★ v0.75.2（review 修复）：尾部标签在 v0.75.0 已退役，**导入包不能再把它们装回来**。
       导入包（出厂包 / 旧备份 / 编辑器导出）里仍带着 20 个「类型=尾部」的标签，
       而退役迁移 gm_tail_retire_ver=1 一辈子只跑一次 —— 装回来就再也清不掉了。
       口径：类型=尾部的标签一律不收；文件里「池子尾部」的旧标签名统一转成定义文本。 */
    const _tailTextOf = function (raw) {
      const v = String(raw == null ? '' : raw).trim();
      if (!v || v === '无') { return ''; }
      let looksTail = /-尾部$/.test(v) || /-入口提示$/.test(v);
      if (!looksTail) {
        try {
          const wl = (typeof GM_TAIL_NAME_WHITELIST !== 'undefined') ? GM_TAIL_NAME_WHITELIST : null;
          if (wl && wl[v]) { looksTail = true; }
        } catch (e1) {}
      }
      /* 候选按「文件 → 现有库 → 出厂种子」排优先级；
         有 类型=尾部 或（名字符合尾部约定且有定义）就取它的定义当文本。 */
      const cands = [incTags[v], curTags[v]];
      try { if (typeof TAG_SEED !== 'undefined' && TAG_SEED) { cands.push(TAG_SEED[v]); } } catch (e0) {}
      for (const it of cands) {
        if (!it) { continue; }
        const def = String(it.定义 || '').trim();
        if (String(it.类型 || '') === '尾部') { return def; }
        if (looksTail && def) { return def; }
      }
      if (looksTail) { return ''; }
      return v;
    };
    /* 判断一个标签是不是「已退役的尾部标签」。
       不能只看 类型 字段：分享包里常常只写定义、省掉类型（`{定义:'…'}`），
       这种情况要靠出厂种子 / 约定后缀 / 争执三兄弟名单来认。 */
    const _isRetiredTail = function (name, val) {
      const n = String(name == null ? '' : name);
      if (String(((val || {}).类型) || '') === '尾部') { return true; }
      try {
        if (typeof TAG_SEED !== 'undefined' && TAG_SEED && TAG_SEED[n]
          && String(TAG_SEED[n].类型 || '') === '尾部') { return true; }
      } catch (e0) {}
      if (/-尾部$/.test(n) || /-入口提示$/.test(n)) { return true; }
      try {
        const wl = (typeof GM_TAIL_NAME_WHITELIST !== 'undefined') ? GM_TAIL_NAME_WHITELIST : null;
        if (wl && wl[n]) { return true; }
      } catch (e1) {}
      return false;
    };
    /* 先把库里遗留的退役尾部标签清掉（老数据 / 早前被导入复活的）。
       只在「文件里带标签库」时清 —— 守住「文件里没提到这一块 = 一个字都不动」的原则。 */
    if (hasTags && !scoped) {
      for (const name of Object.keys(curTags)) {
        if (_isRetiredTail(name, curTags[name])) {
          delete curTags[name];
          report.tailDropped = (report.tailDropped || 0) + 1;
        }
      }
    }

    // 标签库：默认「尾部类以文件为准覆盖；其它标签只补缺失（避免冲掉用户自己写的定义）」
    //        force 时「完全按文件」：同名覆盖 + 删掉文件里没有的标签
    if (force && !scoped && !hasTags) {
      // 文件里没有标签库（例如「导事件池」）→ 一个标签都不许删
      report.forceSkipped.push('标签库');
    } else if (force && !scoped) {
      for (const name of Object.keys(curTags)) {
        if (!(name in incTags)) { delete curTags[name]; report.tagsDeleted++; }
      }
      for (const name of Object.keys(incTags)) {
        const val = incTags[name] || {};
        if (_isRetiredTail(name, val)) { continue; }   // 退役标签：永不装回
        if (curTags[name] == null) { curTags[name] = val; report.tagsAdded++; }
        else if (String((curTags[name] && curTags[name].定义) || '') !== String(val.定义 == null ? '' : val.定义)) {
          curTags[name] = Object.assign({}, curTags[name], val);
          report.tagsReplaced++;
        }
      }
    } else {
      for (const name of Object.keys(incTags)) {
        const val = incTags[name] || {};
        if (_isRetiredTail(name, val)) { continue; }   // 退役标签：永不装回
        const valDef = String(val.定义 == null ? '' : val.定义);
        if (curTags[name] == null) { curTags[name] = val; report.tagsAdded++; continue; }
        if (String((curTags[name] && curTags[name].定义) || '') !== valDef) {
          report.tagConflicts++;
        }
      }
    }
    /* ★ v0.95.0（2026-12-06）：未知标签自动登记 —— 玩家自写拓展包的生命线。
       问题：事件里写了自创标签，但包里没带标签库 / 标签库漏了它 → gmApplyTail 里
       `if (!item) continue` 静默丢弃，作者以为「打了标签就生效」，实际什么都没发生。
       做法：本次导入的池子用到的标签，库里没有的就自动建一条（定义留空、类型按名字推断），
       并在导入报告里点名「这些标签还没有定义，暂不拼进提示词」。
       不自动编定义：编了就等于替作者改内容；留空 + 提示，符合「不静默、可编辑」。 */
    const autoTags = [];
    const seenTags = new Set();
    try {
      if (typeof gmTagInferType === 'function') {
        for (const pool of picked) {
          const list = Array.isArray(cur[pool]) ? cur[pool] : [];
          for (const ev of list) {
            if (!ev || !Array.isArray(ev.tags)) { continue; }
            for (const raw of ev.tags) {
              const name = String(raw == null ? '' : raw).trim();
              if (!name) { continue; }
              seenTags.add(name);
              if (curTags[name] != null) { continue; }
              if (autoTags.indexOf(name) >= 0) { continue; }
              curTags[name] = { 定义: '', 类型: gmTagInferType(name) };
              autoTags.push(name);
            }
          }
        }
      }
    } catch (eAuto) { console.warn('[GM引擎] 标签自动登记失败（不影响导入）：', eAuto); }
    report.tagsAuto = autoTags;
    report.tagsSeen = seenTags.size;
    if (autoTags.length) {
      console.warn('[GM引擎] 导入：自动登记 ' + autoTags.length + ' 个标签（暂无定义 → 暂不拼进提示词），'
        + '请到「内容」页补定义 →', autoTags.join('、'));
    }
    if (force) {
      // ── 以文件为准：**文件里带了哪块才动哪块**（缺哪块就原样保留，并记账）──
      if (hasPoolTag) {
        for (const p of Object.keys(curPoolTag)) { if ((!scoped || picked.includes(p)) && !(p in incPoolTag)) delete curPoolTag[p]; }
        for (const p of Object.keys(incPoolTag)) { curPoolTag[p] = incPoolTag[p]; }
      } else {
        report.forceSkipped.push('池子大类归类');
      }
      if (hasPoolTail) {
        for (const p of Object.keys(curPoolTail)) { if ((!scoped || picked.includes(p)) && !(p in incPoolTail)) delete curPoolTail[p]; }
        for (const p of Object.keys(incPoolTail)) {
          const txt = _tailTextOf(incPoolTail[p]);     // 旧标签名 → 定义文本
          if (!txt) { delete curPoolTail[p]; }
          else { curPoolTail[p] = txt; report.tailMap++; }
        }
      } else {
        report.forceSkipped.push('池子尾巴');
      }
      // 落地轮数本来只覆盖、不删除 → 不需要守卫
      for (const p of Object.keys(incLand)) { if (typeof incLand[p] === 'number') curLand[p] = incLand[p]; }
      if (hasScale) {
        for (const p of Object.keys(curScale)) { if ((!scoped || picked.includes(p)) && !(p in incScale)) delete curScale[p]; }
        for (const p of Object.keys(incScale)) { const v = String(incScale[p] == null ? '' : incScale[p]).trim(); if (v) curScale[p] = v; }
      } else { report.forceSkipped.push('池子尺度'); }
      if (hasQuiet) {
        for (const p of Object.keys(curQuiet)) { if ((!scoped || picked.includes(p)) && !(p in incQuiet)) delete curQuiet[p]; }
        for (const p of Object.keys(incQuiet)) {
          const v = Number(incQuiet[p]);
          if (isFinite(v) && v >= 0) { curQuiet[p] = Math.max(0, Math.min(10, Math.round(v))); }
        }
      } else { report.forceSkipped.push('池级余韵'); }
      if (hasCatList && !scoped) { curTagList = incTagList.slice(); report.catsReplaced = curTagList.length; }
      else { report.forceSkipped.push('大类列表'); }
    } else {
      // 池子归属 / 落地：只补缺失（★ v0.83.6：与文件不同要记账 —— 否则「合并」导入后
      //   三处大类改名静默不生效，而简介/尾巴/落地却覆盖了，看起来像「一半生效」）
      for (const p of Object.keys(incPoolTag)) {
        if (curPoolTag[p] == null) { curPoolTag[p] = incPoolTag[p]; }
        else if (String(curPoolTag[p]) !== String(incPoolTag[p])) { report.catConflicts = (report.catConflicts || 0) + 1; }
      }
      for (const p of Object.keys(incLand)) { if (typeof curLand[p] !== 'number') curLand[p] = incLand[p]; }
      // ★ v0.71.5：尺度 / 池级余韵也只补缺失（不冲掉你手改过的）
      for (const p of Object.keys(incScale)) {
        if (curScale[p] == null) { const v = String(incScale[p] == null ? '' : incScale[p]).trim(); if (v) curScale[p] = v; }
      }
      for (const p of Object.keys(incQuiet)) {
        if (curQuiet[p] == null) {
          const v = Number(incQuiet[p]);
          if (isFinite(v) && v >= 0) { curQuiet[p] = Math.max(0, Math.min(10, Math.round(v))); }
        }
      }
      // 池子尾巴：以文件为准（空串 = 明确「这池不设池级尾巴」，会清掉旧值）
      for (const p of Object.keys(incPoolTail)) {
        const v = _tailTextOf(incPoolTail[p]);       // 旧标签名 → 定义文本
        const had = (curPoolTail[p] == null) ? null : String(curPoolTail[p]);
        if(scoped && had!==null)continue;
        if (v === '') { if (had !== null) { delete curPoolTail[p]; report.tailMap++; } }
        else if (had !== v) { curPoolTail[p] = v; report.tailMap++; }
      }
      // 大类列表：只加不删
      for (const t of incTagList) { if (curTagList.indexOf(t) < 0) curTagList.push(t); }
    }
    for (const t of incTagList) { if (curTagList.indexOf(t) < 0) curTagList.push(t); }
    // 旧格式的尾部库也带上（兼容）
    const incTails = (pack.尾部库 && typeof pack.尾部库 === 'object') ? pack.尾部库 : {};
    for (const name of Object.keys(incTails)) {
      if (typeof incTails[name] === 'string' && curTails[name] == null) curTails[name] = incTails[name];
    }
    // ★ AI 写作方向：默认只补缺失（同名不覆盖你改过的说明）
    //   force 时：文件里带了这个块就整体按文件来（含删掉文件里没有的方向）
    /* ★ 2026-11-28（用户拍板）：文件里没有这块时**不再在弹窗里提「原样保留：AI写作方向」**。
       理由（原话）：「单独解释也造成误解，新用户可不知道以前都是什么，只会懵圈」。
       方向早在 v0.73.0 就并入各池的「池写作」（命题/基调/子风味），这块现在只是旧包兼容；
       对不知道这段历史的人来说，多一句「原样保留」只是在提示他漏了东西。
       旧包带了该块时语义不变（force 整体替换 / 非 force 只补缺失），只是不再记账报出来。 */
    if (force && hasDirs) {
      for (const dn of Object.keys(curDirs)) { if (!(dn in incDirs)) delete curDirs[dn]; }
      for (const dn of Object.keys(incDirs)) { curDirs[dn] = incDirs[dn]; }
      report.dirsAdded = Object.keys(incDirs).length;
    } else if (!force) {
      for (const dn of Object.keys(incDirs)) {
        if (curDirs[dn] == null) { curDirs[dn] = incDirs[dn]; report.dirsAdded++; }
      }
    }
    // force 且文件里没有这块 → 一个字都不动（也不记账，见上面的 2026-11-28 说明）

    // ★ v0.56.1：池子简介 —— 导入的覆盖同名（编辑器里改的就是最新的那版）
    for (const pn of Object.keys(incIntro)) {
      const v = String(incIntro[pn] || '').trim();
      if(scoped&&!force&&curIntro[pn]!=null)continue;
      if (v && curIntro[pn] !== v) { curIntro[pn] = v; report.introSet = (report.introSet || 0) + 1; }
    }

    /* ★ v0.73.0：池写作配置按文件覆盖（只覆盖文件里提到的池）。
       放在这里而不是上面逐字段处理，是因为它整体是一个对象（含子风味数组）。 */
    let curWriter = (typeof gmPoolWriterAll === 'function') ? Object.assign({}, gmPoolWriterAll()) : {};
    let writerSet = 0;
    for (const pn of Object.keys(incWriter)) {
      const v = incWriter[pn];
      if (!v || typeof v !== 'object') { continue; }
      if(scoped&&!force&&curWriter[pn]!=null)continue;
      curWriter[pn] = JSON.parse(JSON.stringify(v));
      writerSet++;
    }

    const outPatch = {
      [EVENT_DB_KEY]: cur,
      [TAG_DB_KEY]: curTags,
      [POOL_TAG_KEY]: curPoolTag,
      [POOL_TAIL_KEY]: curPoolTail,
      [POOL_LAND_KEY]: curLand,
      'gm_tag_list': curTagList,
      [TAIL_DB_KEY]: curTails,
      'gm_ai_dirs': curDirs,
      'gm_pool_intro': curIntro,
      [POOL_QUIET_KEY]: curQuiet,
    };
    report.writerSet = writerSet;
    report.scaleSet = Object.keys(incScale).length;
    report.quietSet = Object.keys(incQuiet).length;
    if (writerSet) { outPatch['gm_pool_writer'] = curWriter; outPatch['gm_pool_writer_ver'] = 2; }
    if (typeof POOL_SCALE_KEY !== 'undefined') { outPatch[POOL_SCALE_KEY] = curScale; }
    /* ★ v1.1.11：三大动态池（超随机 / 超随机·大世界 / 番外画外）专项设置导入
       · force（以文件为准 / 覆盖选中池）：整池配置直接按文件归一化覆盖；
       · 非 force（合并导入）：若本地尚未自定义（空对象）则整套采纳文件配置；若本地已有自定义，则词表取并集追加新词，保留本地已改的模板/概率/冷却。 */
    const incDyn = (pack.动态池设置 && typeof pack.动态池设置 === 'object') ? pack.动态池设置 : {};
    const DYN_STORAGE = { '超随机': 'gm_rand_super', '超随机·大世界': 'gm_rand_world', '番外': 'gm_omake' };
    let dynSet = 0;
    for (const pn of Object.keys(DYN_STORAGE)) {
      if (!incDyn[pn] || typeof incDyn[pn] !== 'object' || Array.isArray(incDyn[pn])) continue;
      if (Array.isArray(selectedPools) && selectedPools.length && selectedPools.indexOf(pn) < 0) continue;
      const skey = DYN_STORAGE[pn];
      const rawCur = (g0[skey] && typeof g0[skey] === 'object' && !Array.isArray(g0[skey])) ? g0[skey] : {};
      const hasCustom = Object.keys(rawCur).length > 0;
      const normInc = gmDynNormalizeOne(pn, incDyn[pn]);
      if (!normInc) continue;
      if (force || !hasCustom) {
        if (JSON.stringify(gmDynNormalizeOne(pn, rawCur)) !== JSON.stringify(normInc)) {
          outPatch[skey] = normInc;
          dynSet++;
        }
      } else {
        const merged = gmDynNormalizeOne(pn, rawCur);
        let changed = false;
        for (const fk of Object.keys(normInc)) {
          if (!Array.isArray(normInc[fk]) || !Array.isArray(merged[fk])) continue;
          for (const w of normInc[fk]) {
            const s = String(w || '').trim();
            if (s && merged[fk].indexOf(s) < 0) { merged[fk].push(s); changed = true; }
          }
        }
        if (changed) { outPatch[skey] = merged; dynSet++; }
      }
    }
    report.dynSet = dynSet;
    if(scoped && typeof updateVariablesWith==='function'){
      let saved=false;
      await updateVariablesWith(v=>{
        if(JSON.stringify(v[EVENT_DB_KEY])!==initialDb)return v;
        saved=true;
        return Object.assign(v,outPatch);
      },GLOB);
      if(!saved)throw Error('事件库已变化，请重新选择文件再导入');
    }else if(await gmGlobWrite(outPatch)===false)throw Error('保存未成功，请重新打开事件库核对');
    console.log('[GM引擎] 导入(合并)完成｜新增 ' + report.added + ' 条｜跳过重复 ' + report.dup
      + ' 条' + (report.dupMerged ? '（其中 ' + report.dupMerged + ' 条补了标签）' : '')
      + '｜涉及 ' + report.pools + ' 个池子｜新标签 ' + report.tagsAdded
      + (writerSet ? '｜池写作配置覆盖 ' + writerSet + ' 个' : '')
      + (report.introSet ? '｜池简介更新 ' + report.introSet + ' 个' : '')
      + (report.tailDef ? '｜尾部定义更新 ' + report.tailDef + ' 个' : '')
      + (report.tailMap ? '｜池级尾巴更新 ' + report.tailMap + ' 个' : '')
      + (report.tagConflicts ? '｜非尾部同名标签保留现有 ' + report.tagConflicts + ' 个' : '')
      + (report.tagsAuto && report.tagsAuto.length ? '｜自动登记标签 ' + report.tagsAuto.length + ' 个（待补定义）' : '')
      + (report.catConflicts ? '｜池子归类与文件不同、保留现有 ' + report.catConflicts + ' 个' : '')
      + (report.otherPool ? '｜注意：' + report.otherPool + ' 条正文已存在于其他池' : ''));
    try { gmUiRenderEventDb(cur); } catch (e) {}
    // 「设置」页的标签定义也要重画，否则界面上还是旧文案（用户会以为导入没生效）
    try { gmTagRefresh(); } catch (e) {}
    return report;
  } catch (e) {
    report.blocked = true;
    console.warn('[GM引擎] 导入失败：', e);
    await gmDlgAlert('[GM引擎] 导入失败：' + e.message);
    return report;
  }
}

// 兼容旧调用：贴文本导入 = 全部池子合并
async function gmEvImport(jsonText) {
  try {
    const pack = JSON.parse(jsonText);
    const r = await gmEvMergeImport(pack, null);
    return !r.blocked && (r.added > 0 || r.dup > 0);
  } catch (e) {
    await gmDlgAlert('[GM引擎] 导入失败：' + e.message);
    return false;
  }
}

// 读文件（跨 iframe：优先用父窗口的 FileReader）
function gmEvReadFile(file) {
  return new Promise((resolve, reject) => {
    try {
      const FR = (typeof window !== 'undefined' && window.parent && window.parent.FileReader) ? window.parent.FileReader : FileReader;
      const fr = new FR();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(fr.error || new Error('读取文件失败'));
      fr.readAsText(file);
    } catch (e) { reject(e); }
  });
}

/* ★ v0.71.0：导入预览的「池子清单」一行（单独抽成函数，方便测试直接验转义）。
   为什么必须转义：池名来自**别人分享的 JSON 文件**。原来直接拼进 innerHTML →
   对方把池名写成 <img src=x onerror=...>，你只要**选中文件、还没点确认**，
   那段代码就在你的酒馆主页面里跑了（能读聊天、角色卡、甚至存的密钥）。
   所以显示文本与 value 一律过 gmP1Esc，一个字符都不例外。 */
function gmEvImportPoolRowHtml(p, n) {
  const name = String(p == null ? '' : p);
  return '<label style="display:block;font-size:12px;padding:2px 0">'
    + '<input type="checkbox" class="gmplug-imp-pool" value="' + gmP1Esc(name) + '" checked> '
    + gmP1Esc(name) + '（' + (Number(n) || 0) + ' 条）</label>';
}

// 导入窗口：选文件 → 预览池子勾选 → 合并
function gmEvShowImport() {
  const doc = gmEvGetDoc();
  if (!doc) return;
  let box = doc.getElementById('gmplug-evimport');
  if (!box) {
    box = doc.createElement('div');
    box.id = 'gmplug-evimport';
    box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483401;background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:16px;width:min(92vw,480px);max-height:80vh;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.6)';
    (doc.documentElement || doc.body).appendChild(box);
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(null, box); } } catch (eP) {}
  }
  try { if (typeof gmUiThemeName === 'function') box.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
  // 解析后的数据缓存
  globalThis.__gmImportPack = null;

  box.innerHTML = `
    <h3 style="margin:0 0 10px">导入事件包</h3>
    <p style="font-size:12px;margin:4px 0">默认是<b>合并</b>：现有事件不会被删除，正文相同的自动跳过，同名标签只补缺失。</p>
    <div style="margin:8px 0">
      <label id="gmplug-evimport-pick" style="display:inline-block!important;padding:7px 14px;background:color-mix(in srgb, var(--acc) 18%, transparent);color:var(--accTxt);border:1px solid color-mix(in srgb, var(--acc) 45%, transparent);border-radius:8px;cursor:pointer;font-size:12px;font-weight:600">选择事件包文件
        <input id="gmplug-evimport-file" type="file" accept=".json,application/json"
          style="display:block!important;position:absolute!important;left:-9999px!important;top:0!important;width:1px!important;height:1px!important;opacity:0!important">
      </label>
      <span id="gmplug-evimport-fname" style="font-size:11px;color:var(--acc2);margin-left:8px"></span>
    </div>
    <label style="display:block!important;margin:10px 0;padding:9px 11px;background:color-mix(in srgb, var(--fg) 4%, transparent);border:1px solid var(--line);border-radius:8px;cursor:pointer;font-size:12px">
      <input type="checkbox" id="gmplug-evimport-force" style="vertical-align:middle;margin-right:6px;accent-color:var(--acc)">
      <b>以文件为准</b>（改官方定稿时用）
      <div style="font-size:11px;color:var(--dim);margin-top:5px;line-height:1.6">
        勾上后：选中的池子<b>清空重导</b>；文件里<b>带了哪块才覆盖哪块</b>
        （标签库：同名覆盖 + 删掉文件里没有的；大类列表整体替换）。<br>
        文件里没带的块<b>原样保留</b>，不会被删。不勾 = 只补缺失，不动你手改过的标签。
      </div>
    </label>
    <div id="gmplug-evimport-preview" style="margin-top:10px"></div>
    <div id="gmplug-evimport-diff" style="margin-top:10px;display:none;padding:8px 10px;background:color-mix(in srgb, var(--warn) 8%, transparent);border-left:2px solid color-mix(in srgb, var(--warn) 45%, transparent);border-radius:8px;font-size:12px;color:var(--txt2);white-space:pre-wrap;line-height:1.6"></div>
    <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end">
      <button id="gmplug-evimport-cancel" class="ghost" style="flex:0 0 auto">取消</button>
      <button id="gmplug-evimport-do" class="draw" style="flex:0 0 auto;display:none">确认导入</button>
    </div>
  `;
  if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(box); } else { box.style.display = 'block'; }
  const fileInput = doc.getElementById('gmplug-evimport-file');
  const preview = doc.getElementById('gmplug-evimport-preview');
  const doBtn = doc.getElementById('gmplug-evimport-do');
  const cancelBtn = doc.getElementById('gmplug-evimport-cancel');
  const forceBox = doc.getElementById('gmplug-evimport-force');
  const diffBox = doc.getElementById('gmplug-evimport-diff');
  cancelBtn.onclick = () => { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(box); } else { box.style.display = 'none'; } };

  // 勾上「以文件为准」→ 实时显示会发生什么（只读预览，不执行）
  const refreshDiff = () => {
    const p = globalThis.__gmImportPack;
    if (!diffBox) return;
    if (!forceBox || !forceBox.checked || !p) { diffBox.style.display = 'none'; diffBox.textContent = ''; return; }
    const picked = [];
    for (const cb of box.querySelectorAll('.gmplug-imp-pool')) { if (cb.checked) picked.push(cb.value); }
    let t = '';
    try { t = gmEvDiffText(gmEvImportDiff(p, picked.length ? picked : null)); } catch (e) { t = '（差异预览失败：' + (e && e.message) + '）'; }
    diffBox.textContent = '勾了「以文件为准」，确认后会这样：\n\n' + t;
    diffBox.style.display = 'block';
  };
  if (forceBox) forceBox.onchange = refreshDiff;

  fileInput.onchange = async () => {
    const f = fileInput.files && fileInput.files[0];
    globalThis.__gmImportPack = null;
    doBtn.style.display = 'none';
    refreshDiff();
    try {
      preview.innerHTML = '<em style="color:var(--dim)">读取中…</em>';
      if (!f) { preview.innerHTML = ''; doBtn.style.display = 'none'; return; }
      try { const fn = doc.getElementById('gmplug-evimport-fname'); if (fn) fn.textContent = f.name || ''; } catch (e) {}
      const txt = await gmEvReadFile(f);
      if (fileInput.files?.[0] !== f || fileInput.isConnected === false) return;
      const pack = JSON.parse(txt);
      gmEvValidateImport(pack);
      const hasPools = !!(pack && pack.事件库 && typeof pack.事件库 === 'object');
      const hasTags = !!(pack && pack.标签库 && typeof pack.标签库 === 'object');
      const hasDirs = !!(pack && pack.AI写作方向 && typeof pack.AI写作方向 === 'object');
      if (!hasPools && !hasTags && !hasDirs) throw new Error('文件里没有可导入的内容（事件库 / 标签库 / AI写作方向 都没有）');
      globalThis.__gmImportPack = pack;
      // 预览：有事件库才列池子勾选；纯标签包/方向包直接显示内容摘要
      let html = '';
      if (hasPools) {
        html += '<div style="font-size:12px;color:var(--dim);margin-bottom:4px">勾选要导入的池子：</div>';
        const pools = Object.keys(pack.事件库);
        for (const p of pools) {
          const list = Array.isArray(pack.事件库[p]) ? pack.事件库[p] : [];
          html += gmEvImportPoolRowHtml(p, list.length);
        }
      } else {
        html += '<div style="font-size:12px;color:var(--acc2);margin-bottom:4px">这个文件不含事件池，只导入标签 / 方向。</div>';
      }
      const tailCount = pack.尾部库 ? Object.keys(pack.尾部库).length : 0;
      const tagCount = hasTags ? Object.keys(pack.标签库).length : 0;
      const dirCount = hasDirs ? Object.keys(pack.AI写作方向).length : 0;
      if (tagCount) html += '<div style="font-size:11px;color:var(--acc2);margin-top:4px">含标签库 ' + tagCount + ' 个（<b>尾部类</b>定义以文件为准覆盖，其它标签只补缺失）</div>';
      if (dirCount) html += '<div style="font-size:11px;color:var(--dim)">含旧版写作方向 ' + dirCount + ' 个（已并入池设置，仅作兼容保留）</div>';
      if (tailCount) html += '<div style="font-size:11px;color:var(--dim)">含尾部库 ' + tailCount + ' 条</div>';
      /* ★ v0.95.1（2026-12-06）：这三行原先把颜色写死成 #8fb / #fb8（深色主题专用），
         在浅色主题下几乎看不见。改成跟随主题变量；强调靠 <b>，不靠颜色。 */
      if (pack.池子大标签 || pack.池子落地) html += '<div style="font-size:11px;color:var(--dim)">含池子大类归属 / 落地轮数（只补缺失）</div>';
      if (pack.池子尾部 && Object.keys(pack.池子尾部).length) html += '<div style="font-size:11px;color:var(--acc2)">含池级尾巴 ' + Object.keys(pack.池子尾部).length + ' 个（<b>以文件为准覆盖</b>，含「不设」）</div>';
      if (pack.池写作 || pack.池子尺度 || pack.池子余韵) html += '<div style="font-size:11px;color:var(--acc2)">含池写作（命题 / 子风味）、池级尺度 / 余韵（<b>以文件为准覆盖</b>）</div>';
      preview.innerHTML = html;
      doBtn.style.display = 'inline-block';
      refreshDiff();
    } catch (e) {
      if (fileInput.files?.[0] !== f || fileInput.isConnected === false) return;
      globalThis.__gmImportPack = null;
      preview.textContent = '无法导入：' + String(e.message || e);
      doBtn.style.display = 'none';
    }
  };

  doBtn.onclick = async () => {
    const pack = globalThis.__gmImportPack;
    if (!pack) return;
    const picked = [];
    const boxes = box.querySelectorAll('.gmplug-imp-pool');
    for (const cb of boxes) { if (cb.checked) picked.push(cb.value); }
    if (boxes.length && !picked.length) { await gmDlgAlert('[GM引擎] 请至少勾选一个池子'); return; }
    const force = !!(forceBox && forceBox.checked);
    if (force) {
      let dt = '';
      try { dt = gmEvDiffText(gmEvImportDiff(pack, boxes.length ? picked : null)); } catch (e) { dt = '（差异预览失败）'; }
      if (!await gmTagAskConfirm('以文件为准导入？\n\n' + dt + '\n\n确定按文件重建吗？')) return;
    }
    if (globalThis.__gmImportPack !== pack || doBtn.isConnected === false) return;
    const r = await gmEvMergeImport(pack, boxes.length ? picked : null, { force });
    if(r.blocked)return;
    await gmDlgAlert('[GM引擎] 导入完成\n新增 ' + r.added + ' 条\n跳过重复 ' + r.dup + ' 条'
      + (r.dupMerged ? '（其中 ' + r.dupMerged + ' 条重复事件补上了包里的标签）' : '')
      + '\n涉及 ' + r.pools + ' 个池子'
      + (r.force ? '\n【以文件为准】清空重导 ' + r.evReplaced + ' 条事件｜覆盖标签 ' + r.tagsReplaced + ' 个｜删除标签 ' + r.tagsDeleted + ' 个｜大类 ' + r.catsReplaced + ' 个' : '')
      + (r.forceSkipped && r.forceSkipped.length ? '\n原样保留（文件里没有这一块）：' + r.forceSkipped.join('、') : '')
      + (r.tagsAdded ? '\n新增标签 ' + r.tagsAdded + ' 个' : '')
      + (r.tagsAuto && r.tagsAuto.length
        ? ('\n自动登记标签 ' + r.tagsAuto.length + ' 个（包里用到、但标签库没有；暂无定义，所以暂不拼进提示词）'
          + '\n　→ ' + r.tagsAuto.slice(0, 8).join('、') + (r.tagsAuto.length > 8 ? ' 等' : '')
          + '\n　→ 需要它们生效的话，去「内容」页给这些标签补上定义。')
        : (r.tagsSeen ? ('\n标签：包内用到 ' + r.tagsSeen + ' 个，全部已在库里（无需登记）') : ''))
      + (r.tailDef ? '\n尾部定义更新 ' + r.tailDef + ' 个' : '')
      + (r.tailMap ? '\n池级基调更新 ' + r.tailMap + ' 个' : '')
      + (r.introSet ? '\n池子简介更新 ' + r.introSet + ' 个' : '')
      + (r.writerSet ? '\n池写作更新 ' + r.writerSet + ' 个池（命题 / 子风味）' : '')
      + (r.scaleSet ? '\n池级尺度写入 ' + r.scaleSet + ' 项' : '')
      + (r.quietSet ? '\n池级余韵写入 ' + r.quietSet + ' 项' : '')
      + (r.catConflicts ? '\n大类归类与文件不同、已保留你现有的 ' + r.catConflicts + ' 个（要按文件改请勾「以文件为准」）' : '')
      + (r.tagConflicts ? '\n非尾部同名标签保留你现有的 ' + r.tagConflicts + ' 个' : '')
      + (r.dirsAdded ? '\n旧版写作方向 ' + r.dirsAdded + ' 个（已并入池设置，仅兼容保留）' : '')
      + (r.otherPool ? '\n（' + r.otherPool + ' 条正文在其他池已存在，按设计允许）' : ''));
    if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(box); } else { box.style.display = 'none'; }
  };
}

// 全局暴露（供事件库列表的 onclick 内联调用）
// ★ 关键：面板挂在【主页面(parent.document)】上，按钮 onclick 在【主页面的全局作用域】执行，
//   所以函数必须挂到 window.parent，只挂脚本 iframe 的 globalThis 是找不到的。
/* ══════════ 恢复出厂（清空全部自定义）· v0.79.1 ══════════
   为什么单独做一个：「恢复官方」「清空事件库」「各卡片恢复默认」是分散的，
   想验证「最新版长什么样」时得逐个点，还怕漏掉某项旧自定义在偷偷生效
   （例如旧的调度台文案、旧的自建权重方案、旧的池写作配置）。
   语义 = **回到刚装好脚本的状态**：
     · 事件库 / 标签库 / 大类 / 归类 / 基调 / 落地 / 简介 / 我的故事 / 权重 → 官方
     · 池写作 / AI 方向 / 种子库 / 已用区 / 草稿 / 自建权重方案 / 文案定制 / 节日模板 → 清空
     · 迁移标记 → 归零（下次启动按全新库重跑，避免「旧标记让迁移静默跳过」）
   **不动**：API 配置与界面偏好（悬浮球位置 / 主题 / 页签位置）—— 那不是内容；
   本聊天已发生的进度（暗线 / 冷却 / 占用）也不动：那是历史，想要全新就从新聊天开始。 */
async function gmResetAllCustom() {
  try {
    const ok = await gmDlgConfirm(
      '恢复出厂设置？\n\n'
      + '把内容与偏好恢复成刚装好插件时的状态。不可撤销。\n\n'
      + '会恢复为官方 / 内置默认：\n'
      + '· 事件库、标签库、大类与归类，以及池子基调 / 落地 / 尺度 / 余韵 / 简介 / 池写作\n'
      + '· 我的故事、权重方案与空轮推进方向\n'
      + '· 调度台文案、引擎协议、节日模板、AI 写作方向、种子库与跳板词\n'
      + '· 超随机 / 番外的专项设置，AI 草稿区与已用历史（清空）\n\n'
      + '不会动：\n'
      + '· API 地址 / 密钥 / 模型，以及 API 预设\n'
      + '· 主题、页签位置、面板入口、悬浮球与消息面板设置\n'
      + '· 本聊天已经发生的剧情进度（暗线 / 冷却 / 占用）\n\n'
      + '想重新开始剧情，请另开一个新聊天。'
    );
    if (!ok) { return false; }
    /* ① 官方那一套（事件库 / 标签库 / 大类 / 归类 / 尾巴 / 落地 / 简介 / 我的故事 / 权重） */
    if (typeof gmEvRestoreFactory === 'function') { await gmEvRestoreFactory({ noAsk: true }); }
    /* ② 官方恢复不管的部分：写成空 → 各处读取时自动回落到内置默认 */
    await gmGlobWrite({
      'gm_pool_writer': {},
      'gm_weight_schemes': {},
      gm_preset_ai:{},gm_panel_r17:null,gm_refill_halt:'',gm_prompts:null,gm_rule_on_demand:false,
      'gm_render_tpl': {},
      'gm_output': {},
      'gm_calendar_tpls': {},
      'gm_calendar_cur': '',
      'gm_ai_dirs': {},
      'gm_ai_styles': {},
      'gm_ai_seed_packs': {},
      'gm_ai_leap_seeds': [],
      'gm_ai_used': [],
      'gm_ai_drafts': [],
      /* ★ v0.83.7：写回**读取侧的规范类型与默认值**。
         以前 rand_super / omake 写成数组、quiet_pools 写成对象（读取侧靠"缺字段"侥幸回退），
         而 quiet_on 写 false —— 而出厂默认是 true（余韵默认开），等于「恢复出厂」把余韵永久关掉。 */
      'gm_rand_super': {},
      'gm_rand_world': {},
      'gm_omake': {},
      'gm_quiet_on': true,
      'gm_quiet_pools': (typeof GM_QUIET_DEF !== 'undefined' && GM_QUIET_DEF && GM_QUIET_DEF.pools) ? GM_QUIET_DEF.pools.slice() : [],
      'gm_quiet_rounds': (typeof GM_QUIET_DEF !== 'undefined' && GM_QUIET_DEF) ? GM_QUIET_DEF.rounds : 2,
      'gm_engine_off': false,
      'gm_scheme_cur': '',
      'gm_fresh_on': false,
      /* 迁移标记归零：让下一次启动按「全新库」重跑 */
      'gm_tailref_ver': 0,
      'gm_tail_retire_ver': 0,
      'gm_scale_purge_ver': 0,
      'gm_ai_dir_ver': 0,
      'gm_pool_writer_ver': 0,
      'gm_cat_seed_ver': 0,
      'gm_flavor_fix_ver': 0,
      'gm_charslot_ver': 0,
      'gm_db_seed_ver': 0,
      'gm_cal_ver': 0,
      /* ★ v0.83.7：补上 v0.83.6 新增的出厂配置标记。
         漏清 gm_factory_cfg_ver 时：上面刚把 gm_pool_writer 清空，紧接着 gmRunMigrations 里
         gmMigrateFactoryCfg 看到 ver=1 直接跳过 → 15 个池的写作命题在「恢复出厂」后丢失。 */
      'gm_factory_meta_ver': 0,
      'gm_factory_cfg_ver': 0,
      'gm_comp_ver': 0,
      'gm_rand_world_ver': 0,
    });
    const resetTree=gmRead()||{};resetTree.gm_r17={choice:null};await gmWrite(resetTree);
    if (typeof gmPrRun === 'function') await gmPrRun('boot');
    try { if (typeof gmRunMigrations === 'function') { await gmRunMigrations(); } } catch (eM) { gmErr('恢复出厂:重跑迁移', eM); }
    try { if (typeof gmUiRefreshCurrentPage === 'function') { gmUiRefreshCurrentPage(); } } catch (eR) {}
    if (typeof toastr !== 'undefined' && toastr.success) { toastr.success('已恢复出厂：所有自定义已清空'); }
    console.log('[GM引擎] 已恢复出厂（清空全部自定义）');
    return true;
  } catch (e) {
    gmErr('恢复出厂', e);
    if (typeof toastr !== 'undefined' && toastr.error) { toastr.error('恢复出厂失败：' + ((e && e.message) || e)); }
    return false;
  }
}
function gmEvExpose(name, fn) {
  try { globalThis[name] = fn; } catch (e) {}
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      window.parent[name] = fn;
      try { if (typeof gmUiTrackExposed === 'function') gmUiTrackExposed(window.parent, name, fn); } catch (eT) {}
    }
  } catch (e) {}
  try {
    if (typeof window !== 'undefined' && window.top && window.top !== window) {
      window.top[name] = fn;
      try { if (typeof gmUiTrackExposed === 'function') gmUiTrackExposed(window.top, name, fn); } catch (eT2) {}
    }
  } catch (e) {}
}
gmEvExpose('gmEvDelete', gmEvDelete);
gmEvExpose('gmEvKey', gmEvKey);
gmEvExpose('gmEvShowAddForm', gmEvShowAddForm);
gmEvExpose('gmEvNewPool', gmEvNewPool);
gmEvExpose('gmEvNewTag', gmEvNewTag);
gmEvExpose('gmEvRenamePool', gmEvRenamePool);
gmEvExpose('gmEvDeletePool', gmEvDeletePool);
gmEvExpose('gmEvToggle', gmEvToggle);
gmEvExpose('gmEvOpenPoolEditor', gmEvOpenPoolEditor);
gmEvExpose('gmEvEditEvent', gmEvEditEvent);
gmEvExpose('gmTagNew', gmTagNew);
gmEvExpose('gmTagAddElements', gmTagAddElements);
gmEvExpose('gmTagToggle', gmTagToggle);
gmEvExpose('gmEvToggleMyPool', gmEvToggleMyPool);
gmEvExpose('gmEvDeleteTag', gmEvDeleteTag);
gmEvExpose('gmTagRename', gmTagRename);
gmEvExpose('gmTagSetDef', gmTagSetDef);
gmEvExpose('gmTagSaveEdit', gmTagSaveEdit);
gmEvExpose('gmTagDelete', gmTagDelete);
gmEvExpose('gmTagRestoreSeed', gmTagRestoreSeed);
gmEvExpose('gmTagPickAdd', gmTagPickAdd);
gmEvExpose('gmTagPickRemove', gmTagPickRemove);
gmEvExpose('gmEvSetPoolTag', gmEvSetPoolTag);
gmEvExpose('gmEvSetPoolTail', gmEvSetPoolTail);
gmEvExpose('gmEvSetPoolScale', gmEvSetPoolScale);
gmEvExpose('gmRandSuperOpen', gmRandSuperOpen);
gmEvExpose('gmRandSuperSave', gmRandSuperSave);
gmEvExpose('gmRandSuperReset', gmRandSuperReset);
gmEvExpose('gmRandWorldOpen', gmRandWorldOpen);
gmEvExpose('gmRandWorldSave', gmRandWorldSave);
gmEvExpose('gmRandWorldReset', gmRandWorldReset);
gmEvExpose('gmOmakeOpen', gmOmakeOpen);
gmEvExpose('gmOmakeSave', gmOmakeSave);
gmEvExpose('gmOmakeReset', gmOmakeReset);
gmEvExpose('gmEvSetPoolLand', gmEvSetPoolLand);
gmEvExpose('gmEvPoolTagMap', gmEvPoolTagMap);
gmEvExpose('gmEvPoolLandMap', gmEvPoolLandMap);
gmEvExpose('gmEvExport', gmEvExport);
gmEvExpose('gmEvExportAsk', gmEvExportAsk);
gmEvExpose('gmEvExportPools', function () { return gmEvExport('pools'); });
gmEvExpose('gmEvExportTags', function () { return gmEvExport('tags'); });
gmEvExpose('gmEvClearAll', gmEvClearAll);
gmEvExpose('gmEvRestoreFactory', gmEvRestoreFactory);
gmEvExpose('gmResetAllCustom', gmResetAllCustom);
gmEvExpose('gmEvShowImport', gmEvShowImport);
gmEvExpose('gmEvImport', gmEvImport);
gmEvExpose('gmEvMergeImport', gmEvMergeImport);
gmEvExpose('gmEvImportDiff', gmEvImportDiff);
gmEvExpose('gmEvDiffText', gmEvDiffText);
gmEvExpose('gmEventDbEnsure', gmEventDbEnsure);
gmEvExpose('gmEvWriteDb', gmEvWriteDb);
gmEvExpose('gmTailDbEnsure', gmTailDbEnsure);
gmEvExpose('gmPoolTailEnsure', gmPoolTailEnsure);
