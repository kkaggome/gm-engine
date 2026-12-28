/* ══════════ ④h 「AI写」页：AI 写事件（v0.36.0 · Phase 1）══════════

   设计红线（用户 2026-11-16 亲口定的，别改）
   AI 写事件【永远不读】聊天记录 / 剧情摘要 / 世界书正文。
   外部事件之所以"外部"，靠的就是写它的模型看不见当前剧情；
   一旦喂上下文，它就会顺着玩家刚说的话继续编——那正是这套系统要解决的问题。
   以后谁想"加一点上下文让它更贴",先回来读这段话。

   Phase 1（本文件当前范围）：配置 + 双通道调用 + 生成 + 草稿区。
   Phase 2（待做，见交接档案）：自动写（消耗补货 / 每 N 轮）、AI 池并入「我的故事」权重、
                               「生成后直接入池并注入本轮」勾选项。

   调用通道：
     external = 走酒馆后端 /api/backends/chat-completions/generate（默认，不占主模型额度）
     local    = SillyTavern.generateRaw（零配置，但占主模型额度+时间）
   ───────────────────────────────────────────────────────────── */

const GM_AI_CFG_KEY = 'gm_ai_cfg';
const GM_AI_DRAFT_KEY = 'gm_ai_drafts';
const GM_AI_SEEDS_KEY = 'gm_ai_seeds';
const GM_AI_SPICY_SEEDS_KEY = 'gm_ai_spicy_seeds';
// ★ 6 大块种子库（v0.39.0）：{ 现代: [...], 古风: [...], 幻想: [...], 大世界: [...], 通用: [...], 戏剧性: [...] }
const GM_AI_SEED_PACKS_KEY = 'gm_ai_seed_packs';
// ★ 共描通感跳板词库（v0.99.13）：独立存储、独立开关，开启时每条任务必抽 1 个作发散思考跳板
const GM_AI_LEAP_SEEDS_KEY = 'gm_ai_leap_seeds';
const GM_AI_STYLE_KEY = 'gm_ai_styles';
const GM_AI_DIR_KEY = 'gm_ai_dirs';
const GM_AI_POOL = 'AI 生成';
const GM_AI_TAG = 'AI生成';
/* ★ v0.97.14：「AI生成」标签的定义会随事件一起拼进主模型的「（标签：…）」段
   （gmApplyTail 只跳过 尺度/尾部/推进方/方向 与「一次性」，类型=事件不跳过）。
   旧句尾「（可单独筛出来删）」是写给你做管理的后台提示，主模型会读成"这条可以不管"。
   新句只留两件它确实需要知道的事：这是外部现写的、可以大胆变形；确实不搭允许受阻未落。 */
const GM_AI_TAG_DEF_OLD = '由 AI 现写的事件（可单独筛出来删）';
const GM_AI_TAG_DEF_V1 = '由外部 AI 现写的事件；若与本轮人物或情境不符，允许更大幅度的变形；确实不搭可写受阻未落';
const GM_AI_TAG_DEF = '由外部 AI 现写的事件；若与本轮人物或情境不符，允许大胆变形（参照GM规则换壳、改通道、改人）';
const GM_AI_HIST_CAP = 40;
const GM_AI_DRAFT_CAP = 30;

/* ── 配置（含多套其他 API 预设、单次条数、附加标签概率、GM授权独立概率、尺度指定、三档风味+自定义文案、提示词预设分组、独立方向权重）── */
function gmAiDefCfg() {
  return {
    src: 'external',
    url: '', key: '', model: '',
    presetCur: '', presets: [],
    /* ★ v0.97.5：maxTokens 语义 —— >0 = 本插件指定输出上限；0 = 不传，交给服务端/模型用自己的默认上限。
       （已核 ST 后端：这个请求体里的 max_tokens 会被原样透传，不会套用酒馆自己的「Response tokens」。）
       默认给 100000：按次计费的服务方没必要替它省额度，而思考型模型（Gemini Thinking / R1）
       会把额度花在思考块上，额度太小 → 正文/JSON 根本写不出来（2026-12-09 实测）。 */
    temp: 1.0, maxTokens: 100000, timeout: 60,
    batchCount: 1, tagProb: 10, gmAuthProb: 10,
    scaleOverride: '',
    toneMode: 'slow', toneTexts: {}, spicySeeds: false,
    // ★ 种子库 6 大块：哪些参与发牌（默认前 5 块开、戏剧性关，等同旧版「重口要手动勾」）
    seedPacks: { '现代': true, '古风': true, '幻想': true, '大世界': true, '通用': true, '戏剧性': false },
    leapSeedOn: true,
    useRecentDedup: false,
    autoAdopt: false,
    userGender: 'none', userGenderCustom: '',
    autoWrite: { on: false, threshold: 3, count: 3 },
    // v0.64.0：写作偏好预设（风味/性别/尺度/概率/种子/偏好/方向权重 打包多套）
    prefPresets: [],
    prefCur: '',
    // v0.63.2：上次自动补货的痕迹（只读展示，让用户看得到定时器真的在干活）
    lastRefill: null,
    useDirTags: true, dirWeights: {},
    pref: '', promptSys: '', promptUser: '', seedUsageText: '', leapUsageText: '',
    promptCur: '', promptTemplates: [],
    _v: 5,
  };
}

function gmAiCfg() {
  const d = gmAiDefCfg();
  let raw = null;
  try { const g = gmGlobRead() || {}; raw = g[GM_AI_CFG_KEY]; } catch (e) {}
  if (raw && typeof raw === 'object') {
    Object.keys(d).forEach(function (k) { if (raw[k] !== undefined) { d[k] = raw[k]; } });
  }
  d.src = (d.src === 'local') ? 'local' : 'external';
  d.url = gmAiNormUrl(String(d.url || '').trim());
  d.key = String(d.key || '').trim();
  d.model = String(d.model || '').trim();
  d.presetCur = String(d.presetCur || '').trim();
  d.presets = Array.isArray(d.presets) ? d.presets.filter(function (p) { return p && p.name; }).map(function (p) {
    return {
      name: String(p.name || '').trim(),
      url: gmAiNormUrl(String(p.url || '').trim()),
      key: String(p.key || '').trim(),
      model: String(p.model || '').trim(),
    };
  }) : [];
  d.pref = String(d.pref || '');
  d.promptSys = String(d.promptSys || '');
  d.promptUser = String(d.promptUser || '');
  d.seedUsageText = String(d.seedUsageText || '');
  d.leapUsageText = String(d.leapUsageText || '');
  d.promptCur = String(d.promptCur || '').trim();
  d.promptTemplates = Array.isArray(d.promptTemplates) ? d.promptTemplates.filter(function (t) { return t && t.name; }).map(function (t) {
    const item = {
      name: String(t.name || '').trim(),
      group: String(t.group || '默认分组').trim() || '默认分组',
      sys: String(t.sys || ''),
      user: String(t.user || ''),
      ts: Number(t.ts) || Date.now(),
    };
    if (t.seedUsage !== undefined) { item.seedUsage = String(t.seedUsage || ''); }
    if (t.leapUsage !== undefined) { item.leapUsage = String(t.leapUsage || ''); }
    return item;
  }) : [];
  d.temp = Number(d.temp); if (!isFinite(d.temp)) { d.temp = 1.0; }
  d.maxTokens = Number(d.maxTokens);
  if (!isFinite(d.maxTokens) || d.maxTokens < 0) { d.maxTokens = 100000; }
  d.maxTokens = Math.min(1000000, Math.floor(d.maxTokens));
  d.timeout = Number(d.timeout); if (!(d.timeout > 0)) { d.timeout = 60; }
  d.batchCount = Math.min(5, Math.max(1, parseInt(d.batchCount, 10) || 1));
  d.tagProb = isFinite(Number(d.tagProb)) ? Math.min(100, Math.max(0, Number(d.tagProb))) : 10;
  d.gmAuthProb = isFinite(Number(d.gmAuthProb)) ? Math.min(100, Math.max(0, Number(d.gmAuthProb))) : 10;
  d.scaleOverride = (['', '低', '中', '高', 'ai'].indexOf(d.scaleOverride) >= 0) ? d.scaleOverride : '';
  d.toneMode = (['slow', 'drama', 'logic', 'weird', 'custom'].indexOf(d.toneMode) >= 0) ? d.toneMode : 'slow';
  d.toneTexts = (d.toneTexts && typeof d.toneTexts === 'object') ? Object.assign({}, d.toneTexts) : {};
  d.spicySeeds = d.spicySeeds === true;
  // ★ 种子库 6 大块启用表：逐块补齐布尔值（缺的退回出厂默认：前 5 块开、戏剧性关）
  d.seedPacks = (d.seedPacks && typeof d.seedPacks === 'object' && !Array.isArray(d.seedPacks)) ? Object.assign({}, d.seedPacks) : {};
  GM_AI_SEED_PACK_KEYS.forEach(function (k) {
    if (typeof d.seedPacks[k] !== 'boolean') { d.seedPacks[k] = GM_AI_SEED_PACK_ON_DEFAULT[k] !== false; }
  });
  // 老开关迁移：以前勾过「混入戏剧冲突」但没有 seedPacks 的老用户 → 自动勾上戏剧性块
  try {
    const hadPacks = !!(raw && typeof raw === 'object' && raw.seedPacks !== undefined);
    if (!hadPacks && raw && raw.spicySeeds === true) { d.seedPacks['戏剧性'] = true; }
  } catch (e) {}
  // 旧开关退役：发牌范围只由 6 个勾选框决定（避免「取消了戏剧性却还被 spicySeeds 偷偷加回来」）
  d.spicySeeds = false;
  d.leapSeedOn = (d.leapSeedOn !== false);
  d.useRecentDedup = d.useRecentDedup === true;
  // ★ v0.94.6（用户 2026-12-04 定）：自动入池默认**关**；只有显式 true 才开。
  d.autoAdopt = (d.autoAdopt === true);
  d.userGender = (['none', 'female', 'male', 'custom'].indexOf(d.userGender) >= 0) ? d.userGender : 'none';
  d.userGenderCustom = String(d.userGenderCustom || '');
  d.autoWrite = (d.autoWrite && typeof d.autoWrite === 'object') ? {
    on: d.autoWrite.on === true,
    threshold: Math.min(20, Math.max(1, parseInt(d.autoWrite.threshold, 10) || 3)),
    count: Math.min(5, Math.max(1, parseInt(d.autoWrite.count, 10) || 3)),
  } : { on: false, threshold: 3, count: 3 };
  // v0.40.0：系统提示词改回「单一整段可编辑」。分条开关退役（用户实测：问题不在某一条，在整体思路）
  d.useDirTags = d.useDirTags !== false;
  d.dirWeights = (d.dirWeights && typeof d.dirWeights === 'object') ? Object.assign({}, d.dirWeights) : {};
  d.lastRefill = (d.lastRefill && typeof d.lastRefill === 'object' && Number(d.lastRefill.ts) > 0)
    ? { ts: Number(d.lastRefill.ts), added: Number(d.lastRefill.added) || 0, stock: Number(d.lastRefill.stock) || 0 }
    : null;
  // 写作偏好预设：只收「写作口味」类字段，不收 API / 提示词（那些各有自己的预设）
  d.prefPresets = Array.isArray(d.prefPresets) ? d.prefPresets.filter(function (p) { return p && p.name; }).map(function (p) {
    return { name: String(p.name).trim(), ts: Number(p.ts) || Date.now(), snap: (p.snap && typeof p.snap === 'object') ? p.snap : {} };
  }) : [];
  d.prefCur = String(d.prefCur || '').trim();
  return d;
}

// ⚠️ 存进酒馆全局变量（服务端）。任何日志都不许打印 key。
async function gmAiSaveCfg(patch) {
  const d = gmAiCfg();
  if (patch && typeof patch === 'object') {
    Object.keys(patch).forEach(function (k) { if (patch[k] !== undefined) { d[k] = patch[k]; } });
  }
  d._v = 4;
  try { return (await gmGlobWrite({ [GM_AI_CFG_KEY]: d }))!==false; }
  catch (e) { console.warn('[GM引擎][AI] 保存配置失败：', e); return false; }
}

/* ★ v0.97.5：一次性把旧的输出上限默认值换成 100000。
   依据：这个字段以前**没有任何界面入口**，库里存着的值只可能来自我们的默认（4096/1200），
   不是用户选的，所以可以安全覆盖一次。标记 gm_ai_maxtok_ver=1 之后永不再动
   （用户后来填 100000 / 0 / 别的值都原样保留）。 */
async function gmAiMigrateMaxTokens() {
  try {
    const g = gmGlobRead() || {};
    if (Number(g['gm_ai_maxtok_ver']) >= 1) { return false; }
    const raw = g[GM_AI_CFG_KEY];
    if (raw && typeof raw === 'object') {
      const next = Object.assign({}, raw);
      next.maxTokens = 100000;
      await gmGlobWrite({ [GM_AI_CFG_KEY]: next, 'gm_ai_maxtok_ver': 1 });
      console.warn('[GM引擎][AI] 输出上限默认值升级：4096 → 100000（旧值不是用户选的）');
    } else {
      await gmGlobWrite({ 'gm_ai_maxtok_ver': 1 });
    }
    return true;
  } catch (e) {
    console.warn('[GM引擎][AI] 输出上限迁移失败：', e);
    return false;
  }
}

/* ★ v1.1.4：一次性把旧默认 userGender='female' 迁为 'none'（不指定）。
   依据：此前版本没有「不指定」档位且默认硬编码 female，折叠在子项里不易察觉，
   玩家只要改过任何 AI 写设置就会把 female 一并自动落盘。标记 gm_ai_gender_ver=1 后永不再动，
   真想锁定女性的玩家随时可在面板重新选回「女」。 */
async function gmAiMigrateGenderDefault() {
  try {
    const g = gmGlobRead() || {};
    if (Number(g['gm_ai_gender_ver']) >= 1) { return false; }
    const raw = g[GM_AI_CFG_KEY];
    if (raw && typeof raw === 'object' && raw.userGender === 'female') {
      const next = Object.assign({}, raw, { userGender: 'none' });
      await gmGlobWrite({ [GM_AI_CFG_KEY]: next, 'gm_ai_gender_ver': 1 });
      console.log('[GM引擎][AI] 玩家性别旧默认迁移：female → none（不指定；可在写作偏好里手动改回「女」）');
    } else {
      await gmGlobWrite({ 'gm_ai_gender_ver': 1 });
    }
    return true;
  } catch (e) {
    console.warn('[GM引擎][AI] 玩家性别默认值迁移失败：', e);
    return false;
  }
}

/* ★ v0.99.7：把「AI生成」标签的定义从旧串换成新串。
   为什么必须迁移：定义躺在全局标签库里，改代码只影响「新装 / 库里没有这条」的情况，
   老库会一直把旧句（含「受阻未落」退路）拼给主模型。
   只换**恰好等于旧默认**的条目 —— 你自己改过定义的一个字都不动。
   兼容 0.97.14 的旧默认（GM_AI_TAG_DEF_OLD）与 0.97.14~0.99.6 的默认（GM_AI_TAG_DEF_V1）。 */
async function gmAiMigrateTagDef() {
  try {
    const g = gmGlobRead() || {};
    if (Number(g['gm_ai_tag_ver']) >= 2) { return false; }
    if (typeof gmTagDbEnsure !== 'function' || typeof gmTagWriteDb !== 'function') { return false; }
    const tags = gmTagDbEnsure();
    const cur = tags && tags[GM_AI_TAG];
    if (cur) {
      const def = String(cur.定义 || '');
      if (def === GM_AI_TAG_DEF_OLD || def === GM_AI_TAG_DEF_V1) {
        tags[GM_AI_TAG] = Object.assign({}, cur, { 定义: GM_AI_TAG_DEF });
        await gmTagWriteDb(tags);
        console.log('[GM引擎][AI] 「AI生成」标签定义已更新：去掉「受阻未落」退路');
      }
    }
    await gmGlobWrite({ 'gm_ai_tag_ver': 2 });
    return true;
  } catch (e) {
    console.warn('[GM引擎][AI] 标签定义迁移失败：', e);
    return false;
  }
}

function gmAiNormUrl(url) {
  let u = String(url || '').trim().replace(/\/+$/, '');
  if (!u) { return ''; }
  if (!/^https?:\/\//i.test(u)) { u = (/^(localhost|127\.|\[::1\])/i.test(u) ? 'http://' : 'https://') + u; }
  if (/\/chat\/completions$/i.test(u)) { u = u.replace(/\/chat\/completions$/i, ''); }
  if (/^https?:\/\/[^\/?#]+$/i.test(u)) { u += '/v1'; }
  return u;
}

/* ── 落地轮数（v0.38.2：轮数跟「演出节奏」走，不跟尺度烈度走）──
   优先级：方向固定轮数 > 池子设置 gm_pool_land > 内置 LANDMAP > 尺度档位兜底(低1/中2/高3) > 2
   为什么：日轻是低烈度搞笑但需要 2 轮铺垫/社死余波；番外要中烈度信息差但 1 轮画外即落；
          涩涩要 3 轮慢炖但并不改变外部大局 —— 烈度与节奏是两根独立的轴。 */
function gmAiLandOf(scaleText, basePool, dirItem) {
  // ① 方向固定轮数（「设置」页方向卡片里填的）
  if (dirItem && dirItem.轮数 != null && isFinite(Number(dirItem.轮数)) && Number(dirItem.轮数) > 0) {
    return Math.max(1, Math.min(9, Math.round(Number(dirItem.轮数))));
  }
  const pool = String(basePool || '');
  // ② 池子设置（「内容」页「落地轮数」输入框 → 全局变量 gm_pool_land）
  try {
    const g = gmGlobRead() || {};
    const pm = g['gm_pool_land'];
    if (pool && pm && typeof pm === 'object'
      && pm[pool] != null && isFinite(Number(pm[pool])) && Number(pm[pool]) > 0) {
      return Math.max(1, Math.min(9, Math.round(Number(pm[pool]))));
    }
  } catch (e) {}
  // ③ 内置默认（LANDMAP 按演出节奏配：日轻2 / 番外1 / 涩涩3 / meta1 / IF线10）
  if (pool && typeof LANDMAP !== 'undefined' && typeof LANDMAP[pool] === 'number') { return LANDMAP[pool]; }
  // ④ 都没配才用尺度档位兜底
  const s = String(scaleText || '').trim();
  if (s) {
    try {
      if (typeof gmScaleTagOf === 'function' && typeof gmScaleLandOf === 'function') {
        const n = gmScaleTagOf(s);
        if (n) { return gmScaleLandOf(n); }
      }
    } catch (e2) {}
  }
  return 2;
}

/* ── 宿主 ── */
function gmAiCtx() {
  try {
    if (typeof SillyTavern !== 'undefined' && SillyTavern) {
      return SillyTavern.getContext ? SillyTavern.getContext() : SillyTavern;
    }
  } catch (e) {}
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window && window.parent.SillyTavern) {
      const pst = window.parent.SillyTavern;
      return pst.getContext ? pst.getContext() : pst;
    }
  } catch (e) {}
  return null;
}

function gmAiBase() {
  try {
    if (typeof location !== 'undefined' && location && /^https?:/i.test(String(location.origin || ''))) {
      return String(location.origin);
    }
  } catch (e) {}
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window &&
        window.parent.location && /^https?:/i.test(String(window.parent.location.origin || ''))) {
      return String(window.parent.location.origin);
    }
  } catch (e) {}
  return '';
}

async function gmAiHeaders() {
  let h = {};
  try {
    const ctx = gmAiCtx();
    if (ctx && typeof ctx.getRequestHeaders === 'function') { h = ctx.getRequestHeaders() || {}; }
  } catch (e) {}
  h = Object.assign({ 'Content-Type': 'application/json' }, h);
  if (!h['X-CSRF-Token']) {
    const r = await fetch(gmAiBase() + '/csrf-token');
    const j = await r.json();
    h['X-CSRF-Token'] = j.token;
  }
  return h;
}

/* ── 通道 A：其他 API（走酒馆后端转发，不跨域、不改酒馆配置）── */
async function gmAiCallExternalOnce(cfg, messages, maxTokensOverride) {
  if (!cfg || !cfg.url || !cfg.model) { throw new Error('还没填 API 地址 / 模型'); }
  const headers = await gmAiHeaders();
  const _mt = (maxTokensOverride === undefined) ? gmAiMaxTokensOf(cfg) : Number(maxTokensOverride);
  const body = {
    chat_completion_source: 'openai',
    reverse_proxy: gmAiNormUrl(cfg.url),
    proxy_password: String(cfg.key || ''),
    model: String(cfg.model || ''),
    messages: messages,
    temperature: Number(cfg.temp),
    stream: false,
    tool_choice: 'none',
  };
  /* v0.97.5：0 = 不传 —— 由模型按自身默认上限决定（我们不再替它设 4096 这种小额度）。 */
  if (_mt > 0) { body.max_tokens = Math.min(1000000, Math.floor(_mt)); }
  const ctrl = new AbortController();
  const to = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, Math.max(5000, (Number(cfg.timeout) || 45) * 1000));
  let resp;
  try {
    resp = await fetch(gmAiBase() + '/api/backends/chat-completions/generate', {
      method: 'POST', headers: headers, body: JSON.stringify(body), signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(to);
    if (e && e.name === 'AbortError') { throw new Error('请求超时（' + (cfg.timeout || 45) + ' 秒）'); }
    throw new Error('连不上酒馆后端：' + ((e && e.message) || e));
  }
  clearTimeout(to);
  const txt = await resp.text();
  if (!resp.ok) {
    let em = '';
    try { em = (JSON.parse(txt).error || {}).message || ''; } catch (e) {}
    const err = new Error('API 请求失败（' + resp.status + '）' + (em ? '：' + em : '：' + String(txt).slice(0, 160)));
    err.status = resp.status;
    err.bodyText = txt;
    err.gmMaxTokenRejected = gmAiMaxTokenRejected(resp.status, txt + ' ' + em);
    throw err;
  }
  let data = null;
  try { data = JSON.parse(txt); } catch (e) { throw new Error('后端返回的不是 JSON：' + String(txt).slice(0, 160)); }
  if (data && data.error) { throw new Error((data.error.message || 'API 返回错误')); }
  const content = gmAiExtractContent(data);
  if (!content) { throw new Error('API 返回空内容（' + gmAiEmptyDetail(data) + '）'); }
  return content;
}

/* v0.97.5：输出上限的取值与降级
   服务方对 max_tokens 的容忍度不一（Gemini 65536 / 不少 OpenAI 兼容模型 16384 / 有的直接拒超大值），
   而思考型模型会把额度花在思考块上 → 额度太小就出现「只返回思考、一条事件都没写」。
   所以：用户填的值当作首选；被服务端明确抱怨额度太大时，按 65536 → 0（跟随酒馆）降一级重试，
   而不是让整次生成直接失败。鉴权 / 网络 / 模型不存在这类错误照常抛，不降级。 */
function gmAiMaxTokensOf(cfg) {
  const n = Number(cfg && cfg.maxTokens);
  if (!isFinite(n) || n <= 0) { return 0; }
  return Math.min(1000000, Math.floor(n));
}

function gmAiMaxTokenRejected(status, text) {
  if (!(status === 400 || status === 413 || status === 422)) { return false; }
  const s = String(text || '');
  return /max[_\s-]?(?:completion\s*)?tokens|maxOutputTokens|max_output_tokens|output token|too\s+large|exceed|out of range/i.test(s);
}

async function gmAiCallExternal(cfg, messages) {
  const primary = gmAiMaxTokensOf(cfg);
  const tries = [primary];
  if (primary > 65536) { tries.push(65536); }
  if (primary > 0) { tries.push(0); }
  let lastErr = null;
  for (let i = 0; i < tries.length; i++) {
    try {
      return await gmAiCallExternalOnce(cfg, messages, tries[i]);
    } catch (e) {
      lastErr = e;
      if (!(e && e.gmMaxTokenRejected === true) || i >= tries.length - 1) { throw e; }
      const next = tries[i + 1];
      console.warn('[GM引擎][AI写事件] 服务端不接受输出上限 ' + tries[i] + '，降级重试：'
        + (next > 0 ? next : '不传（服务端默认）'));
    }
  }
  throw lastErr || new Error('API 请求失败');
}

/* ── 通道 B：酒馆当前 API（零配置；默认跟随酒馆自身输出长度设置）── */
async function gmAiCallLocal(cfg, messages) {
  const st = gmAiCtx();
  if (!st || typeof st.generateRaw !== 'function') {
    throw new Error('拿不到 SillyTavern.generateRaw（酒馆版本不支持？改用其他 API）');
  }
  const sys = messages.filter(function (m) { return m.role === 'system'; }).map(function (m) { return m.content; }).join('\n\n');
  const usr = messages.filter(function (m) { return m.role !== 'system'; }).map(function (m) { return m.content; }).join('\n\n');
  const prompt = sys ? (sys + '\n\n' + usr) : usr;
  const req = { prompt: prompt };
  // 仅当测试按钮显式传了极小 maxTokens（如 24）时才限制，平时跟随酒馆设置
  if (cfg && Number(cfg.maxTokens) > 0 && Number(cfg.maxTokens) <= 64) {
    req.responseLength = Number(cfg.maxTokens);
  }
  let out;
  try { out = await st.generateRaw(req); }
  catch (e) { throw new Error('酒馆生成失败：' + ((e && e.message) || e)); }
  const s = String(out == null ? '' : out).trim();
  if (!s) { throw new Error('酒馆模型返回空内容（可能只给了思考内容，换个非推理模型）'); }
  return s;
}

/* ── 拉模型列表（照 V2.50：走酒馆后端 /status，它会去 GET <base>/models）── */
async function gmAiModels(cfg) {
  if (!cfg || !cfg.url) { throw new Error('还没填 API 地址'); }
  const headers = await gmAiHeaders();
  const body = {
    chat_completion_source: 'openai',
    reverse_proxy: gmAiNormUrl(cfg.url),
    proxy_password: String(cfg.key || ''),
  };
  const ctrl = new AbortController();
  const to = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 20000);
  let resp;
  try {
    resp = await fetch(gmAiBase() + '/api/backends/chat-completions/status', {
      method: 'POST', headers: headers, body: JSON.stringify(body), signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(to);
    if (e && e.name === 'AbortError') { throw new Error('拉模型超时（20 秒）'); }
    throw new Error('连不上酒馆后端：' + ((e && e.message) || e));
  }
  clearTimeout(to);
  const txt = await resp.text();
  if (!resp.ok) { throw new Error('拉模型失败（' + resp.status + '）：' + String(txt).slice(0, 160)); }
  let data = null;
  try { data = JSON.parse(txt); } catch (e) { throw new Error('模型列表不是 JSON：' + String(txt).slice(0, 160)); }
  let arr = (data && (data.data || data.models)) || [];
  if (!Array.isArray(arr)) { arr = []; }
  const seen = {}, out = [];
  arr.forEach(function (m) {
    const id = (typeof m === 'string') ? m : ((m && (m.id || m.name)) || '');
    const v = String(id || '').trim();
    if (v && !seen[v]) { seen[v] = 1; out.push(v); }
  });
  out.sort();
  if (!out.length) { throw new Error('端点没返回模型列表（可能不支持 /models），手填模型名就行'); }
  return out;
}

async function gmAiCall(cfg, messages) {
  if (cfg && cfg.src === 'local') { return gmAiCallLocal(cfg, messages); }
  return gmAiCallExternal(cfg, messages);
}

/* ── 响应内容抽取（各家 OpenAI 兼容端点形状不一）── */
function gmAiTextOf(x) {
  if (x == null) { return ''; }
  if (typeof x === 'string') { return x; }
  if (Array.isArray(x)) { return x.map(gmAiTextOf).join(''); }
  if (typeof x === 'object') {
    if (typeof x.text === 'string') { return x.text; }
    if (typeof x.content === 'string') { return x.content; }
    if (typeof x.value === 'string') { return x.value; }
  }
  return '';
}

function gmAiExtractContent(data) {
  if (!data || typeof data !== 'object') { return ''; }
  const ch = data.choices && data.choices[0];
  const msg = ch && ch.message;
  let c = gmAiTextOf(msg && msg.content);
  if (!c && msg) { c = gmAiTextOf(msg.reasoning_content || msg.reasoning); }
  if (!c && msg && Array.isArray(msg.tool_calls)) {
    c = msg.tool_calls.map(function (tc) { return (tc && tc.function && tc.function.arguments) || ''; }).join('');
  }
  if (!c && msg && msg.function_call) { c = gmAiTextOf(msg.function_call.arguments); }
  if (!c && ch) { c = gmAiTextOf(ch.text); }
  if (!c) { c = gmAiTextOf(data.output_text); }
  if (!c && data.content) { c = gmAiTextOf(data.content); }
  return String(c || '');
}

function gmAiEmptyDetail(data) {
  const ch = data && data.choices && data.choices[0];
  const msg = ch && ch.message;
  const bits = [];
  if (ch && ch.finish_reason) { bits.push('finish_reason=' + ch.finish_reason); }
  if (msg && (msg.reasoning_content || msg.reasoning)) { bits.push('只返回了思考内容'); }
  if (!ch) { bits.push('没有 choices（可能不是 OpenAI 兼容格式）'); }
  let raw = '';
  try { raw = JSON.stringify(data).slice(0, 300); } catch (e) {}
  return (bits.length ? bits.join('｜') : '响应里没有可选正文') + (raw ? '｜原始：' + raw : '');
}

/* ── 解析 / 清洗（v0.37.4：修复 {{user}} 花括号截断兜底正则 + 未转义引号容错 + 保留 idx 对齐）── */
/* ★ v0.99.13：先剥离前置 <draft>...</draft> 倒推草稿块与思维链块，避免草稿里的 [char] 或引述干扰 JSON 提取 */
function gmAiStripDraft(s) {
  let out = String(s || '').trim();
  if (!out) { return ''; }
  out = out.replace(/<(?:draft|think|thinking|thought|thoughts|analysis|reasoning)\b[^>]*>[\s\S]*?<\/(?:draft|think|thinking|thought|thoughts|analysis|reasoning)\s*>/gi, '').trim();
  // 兜底：若模型写了 <draft> 却忘了写 </draft>，只要后面出现了标准 JSON 数组起点 [{"idx" 或 [{"t"，从该起点截出
  if (/<draft\b[^>]*>/i.test(out)) {
    const jm = /\[\s*\{\s*"(?:idx|t|scale|act)"/.exec(out);
    if (jm) { out = out.slice(jm.index).trim(); }
    else { out = out.replace(/<draft\b[^>]*>/gi, '').trim(); }
  }
  out = out.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  return out;
}

function gmAiSanitizeJsonStr(s) {
  let out = '', inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (inStr) {
      if (esc) { out += c; esc = false; continue; }
      if (c === '\\') { out += c; esc = true; continue; }
      if (c === '"') {
        // 判断这个引号是不是字符串真正的结尾（后面紧跟 , } ] : 或空白后跟这些符号）
        const rest = s.slice(i + 1);
        if (/^\s*(?:[,}\]:]|$)/.test(rest)) {
          out += c;
          inStr = false;
        } else {
          // 字符串内部未转义的双引号 → 转成中文引号防炸 JSON.parse
          out += '“';
        }
        continue;
      }
      if (c === '\n') { out += '\\n'; continue; }
      if (c === '\r') { continue; }
      out += c;
    } else {
      if (c === '"') { inStr = true; }
      out += c;
    }
  }
  return out;
}

function gmAiLooseJson(s) {
  s = gmAiStripDraft(s);
  const objStart = /\{\s*"(?:idx|t|scale|act)"/.exec(s);
  const a = objStart ? objStart.index : s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { s = s.slice(a, b + 1); }
  s = s.replace(/,\s*([}\]])/g, '$1');
  const out = gmAiSanitizeJsonStr(s);
  try { return JSON.parse(out); } catch (e) {}
  const idxM = /"idx"\s*:\s*(\d+)/.exec(out);
  const scaleM = /"scale"\s*:\s*"([^"]+)"/.exec(out);
  const actM = /"act"\s*:\s*"([^"]+)"/.exec(out);
  const m = /"t"\s*:\s*"((?:\\.|"(?!\s*(?:,\s*"(?:idx|scale|act|note)"|\}))|[^"\\])*)"/.exec(out);
  if (m) {
    let tVal = m[1];
    try { tVal = JSON.parse('"' + m[1] + '"'); } catch (e2) {}
    const obj = { t: tVal };
    if (idxM) { obj.idx = parseInt(idxM[1], 10); }
    if (scaleM) { obj.scale = scaleM[1]; }
    if (actM) { obj.act = actM[1]; }
    return obj;
  }
  return null;
}

// 批量 JSON 解析：支持 JSON 数组 [{...},{...}]，且绝不被正文里的 {{user}} 花括号截断
function gmAiLooseJsonList(s) {
  const raw = gmAiStripDraft(s);
  // ★ 优先定位真正的对象数组起点 `[{`，避免被未包裹草稿里的 `[char]` 方括号误导
  const arrStart = /\[\s*\{/.exec(raw);
  const a = arrStart ? arrStart.index : raw.indexOf('[');
  const b = raw.lastIndexOf(']');
  if (a >= 0 && b > a) {
    const sub = raw.slice(a, b + 1).replace(/,\s*([}\]])/g, '$1');
    const out = gmAiSanitizeJsonStr(sub);
    try {
      const arr = JSON.parse(out);
      if (Array.isArray(arr) && arr.length) {
        return arr.filter(function (x) { return x && typeof x === 'object' && x.t; });
      }
    } catch (e) {}
    // ★ 数组整体 parse 失败时：直接扫描每段 "t":"..."（允许里面含 {{user}} 花括号！）
    const items = [];
    const re = /"t"\s*:\s*"((?:\\.|"(?!\s*(?:,\s*"(?:idx|scale|act|note)"|\}))|[^"\\])*)"/g;
    let m;
    while ((m = re.exec(out)) !== null) {
      let tVal = m[1];
      try { tVal = JSON.parse('"' + m[1] + '"'); } catch (e2) {}
      if (!tVal) { continue; }
      // 往前/往后各看 80 字符找同一对象的 idx 与 scale
      const before = out.slice(Math.max(0, m.index - 80), m.index);
      const after = out.slice(m.index + m[0].length, Math.min(out.length, m.index + m[0].length + 80));
      const idxM = /"idx"\s*:\s*(\d+)/.exec(before) || /"idx"\s*:\s*(\d+)/.exec(after);
      const scaleM = /"scale"\s*:\s*"([^"]+)"/.exec(after) || /"scale"\s*:\s*"([^"]+)"/.exec(before);
      const actM = /"act"\s*:\s*"([^"]+)"/.exec(after) || /"act"\s*:\s*"([^"]+)"/.exec(before);
      const item = { t: tVal };
      if (idxM) { item.idx = parseInt(idxM[1], 10); }
      if (scaleM) { item.scale = scaleM[1]; }
      if (actM) { item.act = actM[1]; }
      items.push(item);
    }
    if (items.length) { return items; }
  }
  const single = gmAiLooseJson(raw);
  if (single && Array.isArray(single)) { return single.filter(function (x) { return x && x.t; }); }
  return (single && single.t) ? [single] : [];
}

function gmAiNormText(s) {
  return String(s || '')
    .replace(/\{\{\s*(char|user)\s*\}\}/gi, '')
    .replace(/[\s，。！？、；：“”‘’（）《》…—\-·,.!?;:'"()\[\]{}]/g, '')
    .toLowerCase();
}

function gmAiBadPhrase(t) {
  const m = /(眼下|第一次|初次|头一次|从未有过|我爱你|永远|一辈子|命中注定|初恋)/.exec(String(t || ''));
  return m ? m[1] : '';
}

function gmAiIsDup(t, hist) {
  const n = gmAiNormText(t);
  if (!n) { return false; }
  for (let i = 0; i < (hist || []).length; i++) {
    const h = gmAiNormText(hist[i] && hist[i].t);
    if (!h) { continue; }
    if (n === h) { return true; }
    if (n.length >= 20 && h.length >= 20 && (n.indexOf(h) >= 0 || h.indexOf(n) >= 0)) { return true; }
  }
  return false;
}

// ★ 用户 2026-11-16 拍板：不用 {{char}} 宏（防止《凡人修仙传》这类多人/世界观卡名污染），
//   v0.37.5：改用 `[char]` 角色槽位指代（不被酒馆宏替换），配合世界书 GM 规则的【选角绑定】。
//   原因：{{char}} 会被 ST 替换成卡名，多人卡/世界观卡会污染；[char] 原样送到主 AI 由它选角。
//   仅对玩家真名替换为 {{user}}。
function gmAiMacroize(t) {
  let s = String(t || '');
  try {
    const p = (typeof getPersona === 'function') ? getPersona('current') : null;
    if (p && p.name) { s = s.split(String(p.name)).join('{{user}}'); }
  } catch (e) {}
  return s;
}

function gmAiCleanText(t) {
  let s = String(t == null ? '' : t);
  // ★ 先把汉字/中文标点与下一行之间的换行符（及缩进）直接合并，防止换行被替换成汉字中间的怪空格（如「突 发停电」「指 腹」）
  s = s.replace(/([\u4e00-\u9fa5，。！？、；：“”‘’（）《》…—\}])[ \t]*[\r\n]+[ \t]*(?=[\u4e00-\u9fa5，。！？、；：“”‘’（）《》…—\{])/g, '$1');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:事件|点子|事件点子|事件骨架)\s*[：:]\s*/i, '').trim();
  s = s.replace(/^[“"'「『]+/, '').replace(/[”"'」』]+$/, '').trim();
  s = gmAiMacroize(s);
  if (s.length > 300) { s = s.slice(0, 300); }
  return s;
}

/* ── AI 写手专用精简池子方向说明（已砍掉给主模型看的校准铁律，含争执三分支与 meta 日轻化）── */
const GM_AI_DEF_STYLES = {
  "日常互动": "生活中的突发小插曲、外部偶然或共处细节。整体氛围恬淡自然，靠物理空间、天气变化、物品交错或默契巧合让双方产生交集。",
  "甜蜜": "带着微甜的氛围基调。写出角色微小的心绪波澜、行为破绽、反差或距离拉近。写“理智没管住的微动作、掩饰性的停顿、或被外人点破的暧昧错位”，如果要写情话，不给到具体内容，而是侧写其自然发生；留出“心动”以外的解读空间，也允许顺应基调写出“不自知的甜”。",
  "裂缝": "[char]露出消耗、疲惫、受挫、防备松动或某个真实侧面的一角。不写浮夸的表演式卖惨，写克制、写[char]需要被看见或被接住的瞬间，如“身体先撑不住、暗中付出的代价被第三方或物件揭穿、罕见的没赢、或平时不会给人看的状态”。不预设[char]的真实侧面是什么样，只侧写ta身上发生了什么、当前处于什么情境。",
  "治愈": "氛围侧重暖心治愈，给 {{user}} 带来“被看见、被接住”或“留有退路的安全感”。重点写[char]不张扬、不施压的行动：在开口前已经办妥的事、悄悄记住的细节、或给出一句“随时可退”的真实许可。",
  "主动": "写让{{user}}感觉到[char]在主动靠近的内容。如[char]主动打破僵局、越过常规安全线或抛出实质性筹码的不可撤回动作。需注意：这个动作需要尊重{{user}}的主体性，不能完全定死关系推进（例：写表白就只说表白了。不写出表白的对象，模糊宾语做留白）、也不能单方面推进不给人留拒绝的空间（如：把人绑架/用一纸契约定死这种高高在上的行为）。额外关注：不要在事件骨架内写动机，但写骨架时须保留动机双解（既可是因为感情，也可是因为外力、性格、处事习惯等，切勿定死单一动机）。",
  "争执-关系": "写与重要的人之间产生的情绪摩擦、别扭或借题发挥。把真正可能引人争吵的在意的事情（例如底层关系安全感、自尊或边界）用一件看似无关的常见吵架由头（如忘事、慢半拍、传话变味）引出来。只写出引发真实关系性思考或摩擦的导火索/作为交锋起点的情境，怎么吵模糊处理。",
  "争执-价值观": "写角色因处事原则、优先级排序、底线分歧或擅自做决定引发的立场交锋。预设为双方立场各有道理、争事不争人，用事件展现角色不可妥协的那一面。只写可能引出分歧的事件、情境，不预设双方的反应。写有人做错事的时候，不写谁做错了、模糊掉做错事的原因。",
  "争执-相爱相杀": "氛围侧重偏向于张力拉满、嘴硬心软或身体比嘴诚实的较劲与拌嘴。可写冷战中本能照顾、或争辩逼近时怒意与生理张力/心动交织的临界触碰，最后留一个小钩子或者由头，协助气氛从争吵滑向别的张力。",
  "互相了解": "写角色之间互相了解彼此的小事和话题。找一些能够映照出双方在性格、喜好、过往经历或处事底线的题材，挑一个合适的外部由头、话题、小游戏、物件或第三方案例，让双方有话题可聊、彼此问答或对某件事做出反应。",
  "狗血": "写一个高戏剧张力的公开场面，如围观者起哄、半真半假的信息错位、阴差阳错的误解乌龙或同队角色的被迫同台交锋。事件设置须考虑到能够兼容“有旁观者反应/公开爆点”+“信息错位/误会叠加”的最终落地方式，用模糊的提示、没在台前的角色的行为、不做固定的公共场合来规划。",
  "暴雷": "写出对关系或局势的外部强冲击：未结清的旧债、突发的危机、掌握筹码的不速之客、或强势介入的竞争者。作为多轮大事件的导火索，只写冲击降临的入口切面。",
  "涩涩": "氛围偏向高张力的亲密越界、感官升温或生理失控。请从「入口试探 / 临界点爆发 / 半途被打断 / 事后留痕」四个切面中【择一】为本条场景定调（切勿在一条里从头写到尾），用不同的距离、呼吸、温度、痕迹，乃至道具、玩法拉满张力，将具体内容交给正文。",
  "异地": "氛围围绕“看不见的另一端”与“跨越距离的代价”展开，以空间阻隔下的联络、落差、奔现或期限压力为方向，写出异地状态下的关系会有怎样的情境切面。但不预设为何异地，如果要写见面，也须把动机或方式模糊化。",
  "日轻": "写轻松、荒诞、带点喜剧反差或“幸运色狼”式的戏剧桥段。笑点或暧昧落在阴差阳错的身体接触、社死现场、目击者误会或 Flag 秒回收上。",
  "钩子": "写一个适合成为大事件或长暗线的入口切面：如一份期限明确的契约、一场没有退路的会面、一次角色必须面对的外部情况或身份危机。抛出悬念与倒计时。",
  "异常": "根据当前叙事风味、作者偏好、标签及事件种子灵活设计一个有创意的超现实或规则改写式的设定（如时间错位、感官共享、身体异变、各类诅咒，不局限于此）。设定可以根据种子选择灵活调节：既可以是搞笑社死类，也可以是轻松治愈系，也可以走严肃系、战斗系、惊悚系等等。不要太长，可设定条件，不必解释原理。",
  "meta": "【轻松向】走轻松日轻风的第四面墙破壁与信息差玩笑方向。比如角色突然对着空气抱怨一句疑似针对“作者/剧本安排”的吐槽、隐约察觉到某种套路/Flag/弹幕的存在并试图反套路操作，或在角落发现一处错位的叙事痕迹。重在有趣的信息差与反差感，不要写得过于严肃沉重。",
  "meta-严肃": "【严肃向】第四面墙或叙事层错位的冷调版本：角色发现自己像被安排（进度条、存档点、章节名、循环的同一句台词），或环境里出现一处不该存在的叙事痕迹（页边注、审校批注、档案编号、重播的片段）。不解释来源，不写他如何消化；可以是惊悚、规则怪谈，或存在主义的不安。",
  "IF线": "根据当前叙事风味、作者偏好、标签及事件种子灵活设计一个有创意的平行世界设定。（以“IF：假如…”开头）。可以假设某个关键前提反转、身份调换甚至世界观重构。方向调性可以走轻松搞笑向、温柔治愈向、虐心bad end向、误解酸涩向、“另一种可能性”方向。不必解释原理。",
  "番外": "主线之外的侧面补充：借私密设备记录、私人收藏、旁观者八卦或独处时的未竟之言，揭开[char]私下不为人知的一角。",
  "超随机": "打破常规套路的跨界突发事件，将意想不到的题材、基调与具体动作揉合在一起，制造充满新鲜感的盲盒冲击。"
};

/* v0.38.1：方向的默认尺度（新方向没指定时用它；不再是"中·关系推进"这种恋爱专属词） */
const GM_AI_DEF_SCALE = '尺度-中·位移与揭露';

/* ── 「设置」页管理的「🧭 AI 写作方向标签」种子与数据库（v0.37.2）──
   每个方向标签：{ 定义, 尾部, 尺度, 池名, 默认权重 }
   可在「设置」页新建（如「大世界探索-气运」「悬疑-凶案」）、改说明、改关联尾部、改默认尺度、恢复官方、删除；
   在「AI写」页用胶囊启用/关闭，并在高级设置里单独调权重与看抽中概率%（与第一页事件池权重彻底解耦）。 */
const GM_AI_DIR_SEED = {
  '都市恋爱-日常互动': { 池名: '日常互动', 尾部: '日常互动-尾部', 尺度: '尺度-低·微澜与插曲', 默认权重: 12, 定义: GM_AI_DEF_STYLES['日常互动'] },
  '都市恋爱-甜蜜':     { 池名: '甜蜜',     尾部: '甜蜜-尾部',     尺度: '尺度-低·微澜与插曲', 默认权重: 12, 定义: GM_AI_DEF_STYLES['甜蜜'] },
  '都市恋爱-裂缝':     { 池名: '裂缝',     尾部: '裂缝-尾部',     尺度: '尺度-中·位移与揭露', 默认权重: 10, 定义: GM_AI_DEF_STYLES['裂缝'] },
  '都市恋爱-治愈':     { 池名: '治愈',     尾部: '治愈-尾部',     尺度: '尺度-低·微澜与插曲', 默认权重: 10, 定义: GM_AI_DEF_STYLES['治愈'] },
  '都市恋爱-主动':     { 池名: '主动',     尾部: '主动-尾部',     尺度: '尺度-中·位移与揭露', 默认权重: 10, 定义: GM_AI_DEF_STYLES['主动'] },
  '都市恋爱-争执·关系':     { 池名: '争执·关系',   尾部: '争执-关系',     尺度: '尺度-中·位移与揭露', 默认权重: 6,  定义: GM_AI_DEF_STYLES['争执-关系'] },
  '都市恋爱-争执·价值观':   { 池名: '争执·价值观', 尾部: '争执-价值观',   尺度: '尺度-中·位移与揭露', 默认权重: 6,  定义: GM_AI_DEF_STYLES['争执-价值观'] },
  '都市恋爱-争执·相爱相杀': { 池名: '争执·关系',   尾部: '争执-相爱相杀', 尺度: '尺度-中·位移与揭露', 默认权重: 6,  定义: GM_AI_DEF_STYLES['争执-相爱相杀'] },
  '都市恋爱-互相了解': { 池名: '互相了解', 尾部: '互相了解-尾部', 尺度: '尺度-中·位移与揭露', 默认权重: 10, 定义: GM_AI_DEF_STYLES['互相了解'] },
  '都市恋爱-狗血':     { 池名: '狗血',     尾部: '狗血-尾部',     尺度: '尺度-高·越界与破局', 默认权重: 8,  定义: GM_AI_DEF_STYLES['狗血'] },
  '都市恋爱-暴雷':     { 池名: '暴雷',     尾部: '暴雷-尾部',     尺度: '尺度-高·越界与破局', 默认权重: 6,  定义: GM_AI_DEF_STYLES['暴雷'] },
  '都市恋爱-涩涩':     { 池名: '涩涩',     尾部: '涩涩-尾部',     尺度: '尺度-高·越界与破局', 默认权重: 8,  定义: GM_AI_DEF_STYLES['涩涩'] },
  '都市恋爱-异地':     { 池名: '异地',     尾部: '异地-尾部',     尺度: '尺度-中·位移与揭露', 默认权重: 6,  定义: GM_AI_DEF_STYLES['异地'] },
  '全性向-日轻':       { 池名: '日轻',     尾部: '日轻-尾部',     尺度: '尺度-低·微澜与插曲', 默认权重: 10, 定义: GM_AI_DEF_STYLES['日轻'] },
  '全性向-钩子':       { 池名: '钩子',     尾部: '钩子-尾部',     尺度: '尺度-高·越界与破局', 默认权重: 10, 定义: GM_AI_DEF_STYLES['钩子'] },
  '全性向-异常':       { 池名: '异常',     尾部: '异常-尾部',     尺度: '尺度-随机自评', 默认权重: 8,  定义: GM_AI_DEF_STYLES['异常'] },
  // v0.53.0：meta 暂不由 AI 写（用户：怕写不好、也没想清方向）→ 两条 meta 方向已从种子里移除
  '全性向-IF线':       { 池名: 'IF线',     尾部: 'IF线-尾部',     尺度: '尺度-随机自评', 默认权重: 6,  定义: GM_AI_DEF_STYLES['IF线'] },
};


/* v0.41.1：把官方方向的定义套成定稿（读的时候就能生效，不依赖迁移是否跑过）。
   自建方向不动；尾部 / 权重不动；异常 / IF 的尺度强制为随机自评。 */
function gmAiApplyOfficialDefs(db) {
  Object.keys(GM_AI_DIR_SEED).forEach(function (k) {
    const seed = GM_AI_DIR_SEED[k];
    if (!db[k]) { db[k] = JSON.parse(JSON.stringify(seed)); return; }
    db[k].定义 = String(seed.定义 || '');
    if (k === '全性向-异常' || k === '全性向-IF线') { db[k].尺度 = String(seed.尺度 || db[k].尺度 || GM_AI_DEF_SCALE); }
  });
  return db;
}

function gmAiDirDbEnsure() {
  try {
    const g = gmGlobRead() || {};
    const cur = g[GM_AI_DIR_KEY];
    if (cur && typeof cur === 'object' && Object.keys(cur).length > 0) {
      const out = JSON.parse(JSON.stringify(cur));
      // ★ 迁移没跑 / 没落盘时，读取也直接套定稿，保证面板与预览看到的都是新文案
      if ((Number(g.gm_ai_dir_ver) || 0) < 3) { gmAiApplyOfficialDefs(out); }
      return out;
    }
  } catch (e) {}
  /* ★ v0.75.0：方向库只剩「读兼容」（gmAiPoolStyle 认老方向名），
     所以**不再把出厂种子写进库** —— 否则新装用户会平白多出 20 条永远不会被读到的死数据。 */
  return {};
}

async function gmAiDirWriteDb(db) {
  await gmGlobWrite({ [GM_AI_DIR_KEY]: db });
}
/* ★ v0.40.2：meta 拆成「轻松向 / 严肃向」。老库只补一次（标记 gm_ai_dir_ver=2），
   之后用户删掉也不会被反复加回来（这是 v0.38.3 清理「补齐缺失池子」时踩过的坑）。 */

/* ★ v0.41.0：写作方向文案定稿。老库的 gm_ai_dirs 不会自动跟着出厂种子变，
   所以这里把「官方方向」的定义整段换成定稿版（用户 2026-11-18 亲自逐条写的）；
   自建方向不动，尾部/权重不动，只把异常 / IF 的尺度改成「随机自评」。 */
async function gmAiMigrateDirDefsV3() {
  try {
    const g = gmGlobRead() || {};
    if (Number(g.gm_ai_dir_ver) >= 3) { return; }
    const db = g[GM_AI_DIR_KEY];
    if (!db || typeof db !== 'object' || !Object.keys(db).length) {
      await gmGlobWrite({ gm_ai_dir_ver: 3 });
      return;
    }
    const n = Object.keys(GM_AI_DIR_SEED).length;
    gmAiApplyOfficialDefs(db);
    await gmGlobWrite({ [GM_AI_DIR_KEY]: db, gm_ai_dir_ver: 3 });
    console.log('[GM引擎][AI] 写作方向文案已更新 ' + n + ' 条（v0.41.0 定稿）');
  } catch (e) { console.warn('[GM引擎][AI] 写作方向文案迁移失败：', e); }
}
// v0.53.0：AI 写事件**暂停产出 meta**。原先这里有一段「方向库里没有『全性向-meta·严肃』就补一条回去」的迁移，
//   已整段删除（用户 2026-11-20：还没敲定真正的官方库，所有老库都是需要改造的存在，不为兼容写迁移）。
//   两条 meta 方向也已从 GM_AI_DIR_SEED 里移除，新库不会再有；老库里的这两条由用户自己在「设置」页删掉。

/* ★ v0.73.0：**把「写作方向」并进池**（一次性的结构换代，用户 2026-11-23 拍板）。

   为什么必须搬：18 条方向说明是用户 v0.41.0 亲手定稿的资产，不能丢。
   搬迁规则（1:1 对号入座，不猜）：
     · 同池的**第一条**方向 → 池的「写手命题」；它的「尾部」→ 池的「基调」；它的「尺度」→ 池的尺度覆盖
     · 同池的**第二条及以后** → 变成该池的**子风味**（名字取方向名最后一个 · 之后的部分）
       这条规则顺带解决了「相爱相杀」：它和「争执·关系」同池 → 自动成为争执·关系 的子风味，
       而「争执·价值观」只有一条 → 就是池本身。**不需要为它写特例。**
     · 子风味默认「停顿 0」：同池多个口味时，细分口味不该再叠加一轮停顿
       （用户原话：「哪怕争执池抽到了相爱相杀，也可以不用强行余韵」）
   只写**池还没设过**的字段（基调/尺度），不覆盖用户后来的修改。
   跑一次（gm_pool_writer_ver = 1），之后用户怎么改都不会被回滚。 */
async function gmAiMigrateDirsToPools() {
  try {
    const g = gmGlobRead() || {};
    /* ★ v0.73.0a：版本从 1 提到 2 —— 第一版有两个真 bug，必须重跑一次：
       ① 老方向库里「争执」的池名还是老值 → 三个方向被并进一个不存在的池；
       ② 定义取自原始 gm_ai_dirs（可能没有定义，因为官方文案是读取时补的）。 */
    if (Number(g['gm_pool_writer_ver']) >= 2) { return false; }
    const dirs = g[GM_AI_DIR_KEY];
    // ★ 走 gmAiDirDbEnsure（它会把官方定稿文案补齐），不要直接读原始库
    const src = (dirs && typeof dirs === 'object' && Object.keys(dirs).length)
      ? gmAiDirDbEnsure() : GM_AI_DIR_SEED;
    const writers = Object.assign({}, (typeof gmPoolWriterAll === 'function') ? gmPoolWriterAll() : {});
    const curTail = (g['gm_pool_tail'] && typeof g['gm_pool_tail'] === 'object') ? Object.assign({}, g['gm_pool_tail']) : {};
    const curScale = (g['gm_pool_scale'] && typeof g['gm_pool_scale'] === 'object') ? Object.assign({}, g['gm_pool_scale']) : {};
    const tailAdd = {}, scaleAdd = {};
    const seats = {};
    let topics = 0, fls = 0, tails = 0, scales = 0;
    for (const key of Object.keys(src)) {
      const it = src[key] || {};
      const pool = gmAiNormalizePoolName(it.池名 || String(key).replace(/^[^-]+-/, ''), it.尾部);
      if (!pool || GM_AI_SKIP_POOLS[pool]) { continue; }
      const seat = seats[pool] || 0;
      seats[pool] = seat + 1;
      const def = String(it.定义 || '').trim();
      const tailRaw = String(it.尾部 || '').trim();
      const scaleRaw = String(it.尺度 || '').trim();
      const w = (writers[pool] && typeof writers[pool] === 'object') ? Object.assign({}, writers[pool]) : {};
      if (seat === 0) {
        if (!w.命题 && def) { w.命题 = def; topics++; }
        if (tailRaw && !curTail[pool] && !tailAdd[pool]) {
          const txt = (typeof gmPoolTailText === 'function') ? await gmPoolTailText(tailRaw) : tailRaw;
          if (txt) { tailAdd[pool] = txt; tails++; }
        }
        if (scaleRaw && !curScale[pool] && !scaleAdd[pool]) { scaleAdd[pool] = scaleRaw; scales++; }
      } else {
        const list = Array.isArray(w.子风味) ? w.子风味.slice() : [];
        let nm = String(key);
        const cut = nm.lastIndexOf('·');
        if (cut >= 0) { nm = nm.slice(cut + 1); }
        else { const m2 = nm.match(/^[^-]+-(.+)$/); if (m2) { nm = m2[1]; } }
        nm = String(nm || '').trim();
        if (nm && !list.some(function (x) { return x && x.名 === nm; })) {
          const flTail = (tailRaw && typeof gmPoolTailText === 'function') ? await gmPoolTailText(tailRaw) : '';
          /* ★ v0.75.2（review 修复）：**官方子风味以出厂口径为准**。
             以前这里一律写死「比例 0 + 方向自带的尺度」，于是
             GM_FACTORY_FLAVORS 里给「相爱相杀」定的「比例 40 / 尺度-低·微澜与插曲 / 停顿 0」
             被后面「按名字补缺」的循环当成"已存在"跳过 —— 实际生效的永远是这一步造出来的
             0 与中档（用户 2026-11-23 定的是低档 40%）。
             现在：出厂名单里有同名口味 → 用它（只把基调从旧尾部名解析成文本）；
             出厂名单里没有（用户自建方向）→ 保持原来的宽松默认。 */
          const _fdefs = (typeof GM_FACTORY_FLAVORS !== 'undefined' && GM_FACTORY_FLAVORS[pool])
            ? (GM_FACTORY_FLAVORS[pool] || []) : [];
          const fdef = _fdefs.filter(function (x) { return x && x.名 === nm; })[0] || null;
          const one = fdef
            ? Object.assign(JSON.parse(JSON.stringify(fdef)), {
              基调: (flTail || String(fdef.基调 || '')),
            })
            : { 名: nm, 比例: 0, 切面: def, 基调: flTail, 尺度: scaleRaw, 停顿: 0 };
          list.push(one);
          w.子风味 = list;
          fls++;
        }
      }
      writers[pool] = w;
    }
    /* ★ v0.73.0：补出厂子风味 —— **按名字补缺**，不是"有就整块跳过"。
       为什么：争执·关系 在迁移里已经拿到「相爱相杀」（因为它是同池的第二条方向），
       但用户要的是「关系摩擦 + 相爱相杀」两个口味都能调比例。
       所以这里只补「还不存在的名字」，用户自己配过的口味一个不动。 */
    /* ★ v0.79.6（review 指出、已核实）：大世界 9 池**没有写作方向种子**，
       所以上面第一个循环（遍历方向库）永远不会给它们建 writers 条目。
       旧代码在这里 `if (!w) continue` → GM_FACTORY_FLAVORS 里「队友互动」的两个口味
       永远补不上，而事件上挂着 sub「旅途日常 / 前尘与去留」→ 写手侧找不到对应口味，
       静默退化成「无口味」。等于那条出厂配置白写了。
       现在：**只要事件库里真有这个池**，就补它的出厂子风味（仍然不凭空造池）。 */
    let dbNow = null;
    try { dbNow = (typeof gmEventDbEnsure === 'function') ? await gmEventDbEnsure() : null; } catch (eDb) { dbNow = null; }
    for (const pool of Object.keys(GM_FACTORY_FLAVORS)) {
      let w = writers[pool];
      if (!w || !Object.keys(w).length) {
        const hasPool = !!(dbNow && Array.isArray(dbNow[pool]) && dbNow[pool].length);
        if (!hasPool) { continue; }        // 这个池在用户库里不存在 → 不凭空造
        w = {};
      }
      const list = Array.isArray(w.子风味) ? w.子风味.slice() : [];
      let added = 0;
      for (const f of GM_FACTORY_FLAVORS[pool]) {
        if (list.some(function (x) { return x && x.名 === f.名; })) { continue; }
        list.push(JSON.parse(JSON.stringify(f)));
        added++;
      }
      if (added) { w.子风味 = list; fls += added; }
      writers[pool] = w;   // ★ v0.79.6：新建的 w 必须写回（旧代码在这之前就 continue 了，所以从没写过）
    }
    const patch = { 'gm_pool_writer': writers, 'gm_pool_writer_ver': 2 };
    if (Object.keys(tailAdd).length) { patch['gm_pool_tail'] = Object.assign({}, curTail, tailAdd); }
    if (Object.keys(scaleAdd).length) { patch['gm_pool_scale'] = Object.assign({}, curScale, scaleAdd); }
    await gmGlobWrite(patch);
    console.log('[GM引擎][AI] 写作方向已并入池：命题 ' + topics + ' 条 / 子风味 ' + fls
      + ' 个 / 基调 ' + tails + ' 个 / 尺度 ' + scales + ' 个');
    return true;
  } catch (e) { console.warn('[GM引擎][AI] 方向并入池失败：', e); return false; }
}


/* ★ v0.75.2（review 修复）：一次性修补老库里「子风味基调变内部标签名 / 官方口味比例与尺度被写死」。
   背景（两个叠加的 bug，源头已在同版本修掉）：
     · gmPoolTailText 只查标签库 —— 尾部标签退役后，「争执-相爱相杀」这种**不带 -尾部 后缀**的
       约定名查不到定义，就被当成用户手写的正文写进子风味基调 → 提示词里出现「（基调：争执-相爱相杀）」；
     · 迁移时 seat>=1 一律写死「比例 0 + 方向自带尺度」，把出厂定的
       「相爱相杀 40% / 尺度-低·微澜与插曲」挤成了「0 / 中档」。
   只修「值恰好等于 bug 会写出来的样子」的项 —— 用户自己改过的（比例/尺度/基调）一律不动。 */
async function gmMigrateFlavorFix() {
  try {
    const g = gmGlobRead() || {};
    if (Number(g['gm_flavor_fix_ver']) >= 1) { return false; }
    const writers = Object.assign({}, (typeof gmPoolWriterAll === 'function') ? gmPoolWriterAll() : {});
    let fixTail = 0, fixRatio = 0, fixScale = 0;
    for (const pool of Object.keys(writers)) {
      const w = writers[pool];
      if (!w || !Array.isArray(w.子风味)) { continue; }
      const fdefs = (typeof GM_FACTORY_FLAVORS !== 'undefined' && GM_FACTORY_FLAVORS[pool])
        ? (GM_FACTORY_FLAVORS[pool] || []) : [];
      let changed = false;
      for (const f of w.子风味) {
        if (!f || typeof f !== 'object') { continue; }
        /* ① 基调是「内部标签名」→ 换回定义文本（或清空） */
        const rawTail = String(f.基调 || '').trim();
        if (rawTail) {
          let txt = null;
          try {
            if (typeof TAG_SEED !== 'undefined' && TAG_SEED && TAG_SEED[rawTail]
              && String(TAG_SEED[rawTail].类型 || '') === '尾部') {
              txt = String(TAG_SEED[rawTail].定义 || '').trim();
            }
          } catch (e0) {}
          if (txt === null) {
            let looksInternal = false;
            if (/-尾部$/.test(rawTail) || /-入口提示$/.test(rawTail)) { looksInternal = true; }
            try {
              const wl = (typeof GM_TAIL_NAME_WHITELIST !== 'undefined') ? GM_TAIL_NAME_WHITELIST : null;
              if (wl && wl[rawTail]) { looksInternal = true; }
            } catch (e1) {}
            txt = looksInternal ? '' : rawTail;
          }
          if (txt !== rawTail) { f.基调 = txt; changed = true; fixTail++; }
        }
        /* ② 官方口味：比例 / 尺度只在「等于 bug 写出来的值」时纠正 */
        const fd = fdefs.filter(function (x) { return x && x.名 === String(f.名 || ''); })[0] || null;
        if (!fd) { continue; }
        if ((Number(f.比例) || 0) <= 0 && Number(fd.比例) > 0) {
          f.比例 = Number(fd.比例); changed = true; fixRatio++;
        }
        let seedScale = '';
        try {
          for (const k of Object.keys(GM_AI_DIR_SEED || {})) {
            const it = GM_AI_DIR_SEED[k] || {};
            if (String(it.池名 || '') !== pool) { continue; }
            const tailPart = String(k).split('·').pop();
            const nm = (tailPart.indexOf('-') >= 0) ? tailPart.split('-').pop() : tailPart;
            if (String(nm || '').trim() === String(f.名 || '').trim()) { seedScale = String(it.尺度 || ''); break; }
          }
        } catch (e2) {}
        if (seedScale && String(f.尺度 || '') === seedScale
          && String(fd.尺度 || '') && String(fd.尺度) !== seedScale) {
          f.尺度 = String(fd.尺度); changed = true; fixScale++;
        }
      }
      if (changed) { writers[pool] = w; }
    }
    if (fixTail || fixRatio || fixScale) {
      await gmGlobWrite({ 'gm_pool_writer': writers });
      console.log('[GM引擎][AI] 已修补子风味：基调 ' + fixTail + ' 处 / 比例 ' + fixRatio
        + ' 处 / 尺度 ' + fixScale + ' 处（只改回被 bug 写坏的值）');
    }
    await gmGlobWrite({ 'gm_flavor_fix_ver': 1 });
    return true;
  } catch (e) { console.warn('[GM引擎][AI] 子风味修补失败：', e); return false; }
}

/* ── 「设置」页「🧭 AI 写作方向标签」卡片（由 gm-eventedit.js 的 gmTagRenderPage 调用）── */
/* ★ v0.71.5：这个函数**只做 HTML 属性转义**，不要再做 JS 转义。
   为什么：v0.69.7 起所有调用点都改成了 `data-gm-a0="…"`（事件委派从 getAttribute 读回字符串），
   属性值里根本没有"JS 字符串"这一层；而 HTML 解析器**不会**把 \' 还原成 ' →
   方向名里带 ' 或 \ 会变成多一个反斜杠，永远匹配不上原键（点了没反应、也不报错）。
   和 v0.69.7 修的 `js()` 是同一个坑，这次漏在了这里。 */
function gmAiDirJs(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}






function gmAiDirRefresh() {
  /* ★ v0.71.4：老代码判的是 `__gmUiTab === 4` / `=== 2`（6 页时代的页码）。
     合并成 4 页后内容页 = 3 → 第一条永不成立，改了方向/种子「保存了但界面纹丝不动」。
     现在统一走「按当前页签重绘」：在内容页就重绘内容页，在 AI 页就重绘 AI 页。 */
  try {
    const n = Number(globalThis.__gmUiTab) || 0;
    // 拼装页（AI 页 2 / 内容页 3 / 设置页 4）→ 整页重绘；其它情况退回旧行为
    if ((n === 2 || n === 3 || n === 4) && typeof gmUiRefreshCurrentPage === 'function' && gmUiRefreshCurrentPage()) { return; }
    if (n === 2 && typeof gmAiRenderPage === 'function') { gmAiRenderPage(); return; }
    if (typeof gmTagRenderPage === 'function') { gmTagRenderPage(); }
  } catch (e) {}
}






/* v0.38.2：方向的落地轮数。留空/0 = 跟随池子（LANDMAP / 「内容」页池子设置）。
   填了就以它为准 —— 这样「日轻固定2轮」「番外固定1轮」「涩涩固定3轮」可以直接在方向上锁死，
   不必再靠尺度档位去猜。 */




/* ── 不分类 · 跨界单字/名词/意象种子总库（分为「日常/通用跨界池」与「🌶️ 戏剧冲突/偏重口扩展池」）── */
const GM_AI_DEF_SEEDS = [
  // 日常物件与痕迹
  '备用钥匙','创可贴','未寄出的信','半截录音','快递盒','小票单据','旧照片','搜索记录','输入法联想',
  '借书卡','伞柄','围巾','纽扣','体温计','充电线','耳机分线','手写便签',
  '日程表','闹钟','备忘录','草稿箱','外卖备注','门禁卡','电影票根','发圈与袖扣','行李箱','印章',
  '挂号单','失物招领','自动贩卖机','储物柜','拍立得','漂流瓶','打火机','镜子','旧硬币',
  // 天气、时间与物理状态
  '暴雨停电','末班车','凌晨三点','初雪','发烧低血糖','失眠','微醺','起雾','急刹车','电梯停运',
  '信号盲区','反锁','时差','倒计时','停水','台风过境','黄昏逆光','雷声','打翻的液体','湿透的衣角',
  '擦伤','沙哑的嗓音','错位的称呼','耳鸣','梦话','起床气','宿醉','过敏','蜡烛微光','狭小后座',
  '隔音极差的墙','走廊拐角','旋转门','盲盒','停摆的钟',
  // 场所与社会切面
  '天台吹风','便利店夜班','摩天轮与缆车','急诊走廊','旧货市场','试衣间','茶水间','长途列车','电影院后排','储藏室',
  '街角花店','深夜书店','天桥下','跨年烟火','团建酒局','包厢角落','无人讲台','民宿拼房','地下车库',
  '占卜摊','泳池温泉畔','搬家现场','伴郎伴娘席','旧友聚会','安检口','深夜顺风车','露营帐篷','自习室','画展角落',
  '宠物医院','天象馆','古镇渡口','赛场看台',
  // 概念与日常互动元素
  '真心话','紧急联系人','门外脚步声','认错人','大屏投屏','忘关麦克风','童言无忌',
  '顺路借口','二选一','先斩后奏','死要面子','暗号','破绽','特权让渡','秘密基地','童年旧事',
  '饮食忌口','猫派狗派','仅一人可见','秒撤回的消息','未接来电','语音转文字乌龙','塔罗算命','Flag秒回收',
  '保护欲','借题发挥','退路','越界半步','反差感','心照不宣','信息差','突发奇想',
  // 大世界 / 探索 / 奇幻泛用词
  '通缉悬赏','契约印记','禁地边界','伪装潜入','唯一解药','传送错位','灵魂共鸣','卜卦批命','守夜篝火','拍卖压轴',
  '幻境试炼','旧伤复发','易容面具','信物交换','单向传音','秘境坍塌','越级挑战','战利品分配','失传古卷',
  '时间回溯','系统警告','阵营对立','死局破绽','护身符','宿敌同盟','记忆碎片','读心失灵','天象异变','无名碑'
];

// 🌶️ 戏剧冲突 / 偏重口扩展种子词（勾选「混入戏剧/偏重口种子词」或选「戏剧冲突流」时加入抽牌）
const GM_AI_SPICY_SEEDS = [
  '怪癖偏好','替身乌龙','匿名爆料','抓包现场','假戏真做','安全词','领地痕迹','黑名单','隐藏相册',
  '止痛药','合同签名','鬼屋密室','赌约惩罚','欠条','共生诅咒','高烧呓语','贴身搜查','失控临界',
  '违约代价','蒙眼识人','禁锢空间','旧日把柄','赎身筹码','背德交易'
];

/* ══════════ 种子库 · 6 大块（现代 / 古风 / 幻想 / 大世界 / 通用 / 戏剧性）══════════
   上面的 GM_AI_DEF_SEEDS / GM_AI_SPICY_SEEDS 只作「老键迁移兜底」保留，不再直接发牌。
     真正发牌的 6 大块由 build.mjs 从 seed-packs.json 注入（源：交付/GM调度引擎插件化/种子库词.txt，
     恋爱向已并入「通用」；重复词在构建时已按包内精确去重）。
   用法：每块可独立编辑、独立勾选是否参与发牌；发牌时只在「已勾选」的库之间联合抽 5 张。 */
const GM_AI_SEED_PACK_KEYS = ['现代', '古风', '幻想', '大世界', '通用', '戏剧性'];
const GM_AI_SEED_PACK_TIPS = {
  现代: '职场 / 校园 / 都市日常（加班、会议、操场、宿舍、便利店…）',
  古风: '江湖 / 庙堂 / 市井（油纸伞、镖局、夜袭、说书人…）',
  幻想: '西幻 / 异能 / 跨种族（魔杖、龙巢、魔力潮汐、召唤失败…）',
  大世界: '去世界观化的探索母题（顶尖高手、门派任务、秘境入口、越境强敌…）',
  通用: '不带标签、放哪都合适（旧照片、夜路、突然下雨、心动、暧昧…恋爱向已并入）',
  戏剧性: '强冲突 / 修罗场 / 重口扩展（遗嘱、假面、身份曝光、怪癖偏好…默认关闭）',
};
const GM_AI_SEED_PACK_ON_DEFAULT = { 现代: true, 古风: true, 幻想: true, 大世界: true, 通用: true, 戏剧性: false };
// __SEEDPACKS__ 占位（构建时注入 6 大块种子库）

function gmAiSplitWords(txt) {
  return String(txt || '').split(/[\n\r,，、;；｜|]+/).map(function (x) { return x.trim(); }).filter(Boolean);
}

/* ── 种子库：归一 / 去重 / 读取 / 启用表 ── */
function gmAiSeedNorm(w) {
  return String(w || '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/^[、，,。；;：:]+|[、，,。；;：:]+$/g, '')
    .trim();
}

function gmAiSeedUniq(list) {
  const seen = Object.create(null);
  const out = [];
  (Array.isArray(list) ? list : []).forEach(function (x) {
    const n = gmAiSeedNorm(x);
    if (n && !seen[n]) { seen[n] = 1; out.push(n); }
  });
  return out;
}

/* 读 6 大块：新键 gm_ai_seed_packs 优先；
   老键（gm_ai_seeds / gm_ai_spicy_seeds）作为迁移期兜底 —— 用户改过的老库不会被出厂默认覆盖。 */
function gmAiSeedPacksRead() {
  const packs = {};
  GM_AI_SEED_PACK_KEYS.forEach(function (k) {
    packs[k] = (GM_AI_SEED_PACKS_DEF[k] || []).slice();
  });
  try {
    const g = gmGlobRead() || {};
    const raw = g[GM_AI_SEED_PACKS_KEY];
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      GM_AI_SEED_PACK_KEYS.forEach(function (k) {
        if (Array.isArray(raw[k])) { packs[k] = gmAiSeedUniq(raw[k]); }
      });
      return packs;
    }
    const oldDaily = Array.isArray(g[GM_AI_SEEDS_KEY]) ? gmAiSeedUniq(g[GM_AI_SEEDS_KEY]) : null;
    const oldSpicy = Array.isArray(g[GM_AI_SPICY_SEEDS_KEY]) ? gmAiSeedUniq(g[GM_AI_SPICY_SEEDS_KEY]) : null;
    if (oldDaily && oldDaily.length) { packs['通用'] = oldDaily; }
    if (oldSpicy && oldSpicy.length) { packs['戏剧性'] = oldSpicy; }
  } catch (e) {}
  return packs;
}

function gmAiSeedEnabledMap(cfg) {
  let c = cfg;
  if (!c) { try { c = gmAiCfg(); } catch (e) { c = null; } }
  const raw = (c && c.seedPacks && typeof c.seedPacks === 'object' && !Array.isArray(c.seedPacks)) ? c.seedPacks : {};
  const out = {};
  GM_AI_SEED_PACK_KEYS.forEach(function (k) {
    out[k] = (typeof raw[k] === 'boolean') ? raw[k] : (GM_AI_SEED_PACK_ON_DEFAULT[k] !== false);
  });
  return out;
}

/* 联合所有「已勾选」的块：跨块同名词只保留一次（避免同一张牌一次抽到两遍） */
function gmAiSeedsUnion(includeSpicy, cfg) {
  const packs = gmAiSeedPacksRead();
  const en = gmAiSeedEnabledMap(cfg);
  if (includeSpicy === true) { en['戏剧性'] = true; }
  const seen = Object.create(null);
  const out = [];
  GM_AI_SEED_PACK_KEYS.forEach(function (k) {
    if (!en[k]) { return; }
    (packs[k] || []).forEach(function (w) {
      const n = gmAiSeedNorm(w);
      if (n && !seen[n]) { seen[n] = 1; out.push(n); }
    });
  });
  if (!out.length) {
    // 6 块全被关掉时兜底用「通用」，不让发牌静默变成空
    (packs['通用'] || []).forEach(function (w) {
      const n = gmAiSeedNorm(w);
      if (n && !seen[n]) { seen[n] = 1; out.push(n); }
    });
    try { console.warn('[GM引擎][AI] 6 个种子库全被关掉了，本次兜底使用「通用」库'); } catch (e) {}
  }
  return out;
}

function gmAiPickSeeds(count, rnd, includeSpicy, cfg) {
  // ★ v0.39.0：发牌范围只由「6 大块勾选框」决定（cfg.seedPacks）；
  //   includeSpicy===true 是内部/测试用的强制含戏剧性入口，不再读旧的 spicySeeds / 风味模式。
  const pool = gmAiSeedsUnion(includeSpicy === true, cfg);
  const n = Math.min(pool.length, Math.max(1, Number(count) || 5));
  const out = [];
  const r = rnd || Math.random;
  for (let i = 0; i < n && pool.length > 0; i++) {
    const idx = Math.floor(r() * pool.length);
    out.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return out;
}

/* ── 共描通感跳板词库（独立存储、默认开启、每条任务必抽 1 个）── */
function gmAiLeapSeedsRead() {
  const def = (typeof GM_AI_LEAP_SEEDS_DEF !== 'undefined' && Array.isArray(GM_AI_LEAP_SEEDS_DEF))
    ? GM_AI_LEAP_SEEDS_DEF.slice() : [];
  try {
    const g = gmGlobRead() || {};
    const raw = g[GM_AI_LEAP_SEEDS_KEY];
    if (Array.isArray(raw) && raw.length > 0) {
      const clean = gmAiSeedUniq(raw);
      if (clean.length > 0) { return clean; }
    }
  } catch (e) {}
  return gmAiSeedUniq(def);
}

function gmAiPickLeapSeeds(count, rnd, cfg) {
  const c = cfg || gmAiCfg();
  if (c && c.leapSeedOn === false) { return []; }
  const pool = gmAiLeapSeedsRead();
  if (!pool.length) { return []; }
  const n = Math.max(1, Number(count) || 1);
  const out = [];
  const r = rnd || Math.random;
  const bag = pool.slice();
  for (let i = 0; i < n; i++) {
    if (!bag.length) { bag.push.apply(bag, pool); }
    const idx = Math.floor(r() * bag.length);
    out.push(bag[idx]);
    bag.splice(idx, 1);
  }
  return out;
}

function gmAiPickLeapSeed(rnd, cfg) {
  const arr = gmAiPickLeapSeeds(1, rnd, cfg);
  return arr.length ? arr[0] : '';
}

function gmAiSeedPackHeaderText() {
  const packs = gmAiSeedPacksRead();
  const en = gmAiSeedEnabledMap();
  const cfg = gmAiCfg();
  const leapCnt = gmAiLeapSeedsRead().length;
  const total = GM_AI_SEED_PACK_KEYS.reduce(function (s, k) { return s + (packs[k] || []).length; }, 0);
  const on = GM_AI_SEED_PACK_KEYS.filter(function (k) { return en[k]; }).length;
  return '共 ' + total + ' 词（' + on + '/6 块参与发牌）＋ 跳板词 ' + leapCnt + ' 词（' + (cfg.leapSeedOn !== false ? '必抽 1 个' : '已关') + '）';
}

/* ── 「设置」页「🌱 种子库 · 6 大块（可编辑 + 勾选参与发牌 + 独立导入导出）」卡片 ── */
function gmAiRenderSeedCardHtml() {
  const packs = gmAiSeedPacksRead();
  const en = gmAiSeedEnabledMap();
  const cfg = gmAiCfg();
  const leapSeeds = gmAiLeapSeedsRead();
  const leapOn = (cfg.leapSeedOn !== false);
  const isOpen = (globalThis.__gmFold && globalThis.__gmFold['seed_card'] === true);
  const leapRow = '<div class="seedpack" style="margin:8px 0 10px;padding:7px 9px;border:1px solid color-mix(in srgb, var(--acc) 45%, var(--line));border-radius:8px;background:color-mix(in srgb, var(--acc) 6%, transparent)">'
    + '<label class="ck" style="display:block;margin:0 0 4px">'
    + '<input type="checkbox" id="gmai-leapck"' + (leapOn ? ' checked' : '')
    + ' data-gm-change="gmAiLeapSeedToggle" data-gm-a0="@this">'
    + ' <b>通感跳板词（必抽 1 个）</b>'
    + '<span class="note" style="color:var(--dim);font-size:11px">' + leapSeeds.length + ' 词 · 博物/光学/物态/哲学与微妙动势低频词，专供立戏核做通感发散跳板（不入正文）</span>'
    + '</label>'
    + '<textarea id="gmai-leap-seeds" class="txt" rows="3" style="width:100%;box-sizing:border-box;font-size:11.5px">'
    + gmAiEsc(leapSeeds.join('、')) + '</textarea>'
    + '</div>';
  const rows = GM_AI_SEED_PACK_KEYS.map(function (k, i) {
    const on = en[k] === true;
    return '<div class="seedpack" style="margin:8px 0;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:rgba(255,255,255,.02)">'
      + '<label class="ck" style="display:block;margin:0 0 4px">'
      + '<input type="checkbox" data-seedck="' + k + '"' + (on ? ' checked' : '')
      + ' data-gm-change="gmAiSeedPackToggle" data-gm-a0="@this">'
      + ' <b>' + k + '</b>'
      + '<span class="note" style="color:var(--dim);font-size:11px">' + (packs[k] || []).length + ' 词 · ' + (GM_AI_SEED_PACK_TIPS[k] || '') + '</span>'
      + '</label>'
      + '<textarea id="gmai-seedpack-' + i + '" data-seedtext="' + k + '" class="txt" rows="3" style="width:100%;box-sizing:border-box;font-size:11.5px">'
      + gmAiEsc((packs[k] || []).join('、')) + '</textarea>'
      + '</div>';
  }).join('');
  const _sTipBtn = (typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('tip_seedcard') : '';
  const _sTipBox = (typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('tip_seedcard',
    '分两轨发给外部写手：<b>① 通感跳板词</b>独立必抽 1 个，用冷僻物态/光学/结构做脑洞与通感跳板；'
    + '<b>② 6 大块场景种子</b>在已勾选的块里联合抽 5 张（同名词只算一次），按 1+1+3 挑 1 个切口。'
    + '所有种子只供外部 AI 构思，<b>不会贴在事件上，也不会发给主 AI</b>。'
    + '想加自己的偏好/XP/题材（如「触手」「微醺」「青梅竹马」），请加在上面的<b>「共通题材与自由元素标签」</b>里。') : '';
  return '<div class="card">'
    + '<div class="ct foldhead" style="cursor:pointer" data-gm-click="gmAiSeedCardToggle">'
    + '<span class="ar">' + (isOpen ? '▾' : '▸') + '</span> 种子库（6 大块）'
    + '<span class="note" id="gmai-seedhead">' + gmAiSeedPackHeaderText() + '</span>' + _sTipBtn + '</div>'
    + _sTipBox
    + '<div id="gmai-seedbody" style="display:' + (isOpen ? 'block' : 'none') + ';margin-top:6px">'
    + '<div class="mv" style="margin-bottom:8px;flex-wrap:wrap">'
    + '<button class="draw" data-gm-click="gmAiSeedsSaveFromDom">保存种子库</button>'
    + '<button class="ghost" data-gm-click="gmAiSeedsRestoreDef">↺ 恢复官方</button>'
    + '<button class="ghost" data-gm-click="gmAiSeedsExport">⇤ 导出</button>'
    + '<button class="ghost" data-gm-click="gmAiSeedsImportAsk">⇥ 导入</button>'
    + '</div>'
    + leapRow
    + rows
    + '</div></div>';
}

function gmAiSeedCardToggle() {
  globalThis.__gmFold = globalThis.__gmFold || {};
  const open = !globalThis.__gmFold['seed_card'];
  globalThis.__gmFold['seed_card'] = open;
  // ★ v0.60.1：种子库已搬到「内容页」。原来这里刷的是 AI 页（gmAiDirRefresh），
  //   在内容页点等于刷了看不见的「AI写」页 → 看起来"折叠打不开"。
  //   改成直接切这一块的 display，不重渲染，任何页都有效。
  try {
    const doc = (typeof gmAiDoc === 'function') ? gmAiDoc() : null;
    const body = doc && doc.getElementById('gmai-seedbody');
    if (body) {
      body.style.display = open ? 'block' : 'none';
      const box = body.parentNode;
      const ar = box && box.querySelector ? box.querySelector('.ar') : null;
      if (ar) ar.textContent = open ? '▾' : '▸';
      return;
    }
  } catch (e) {}
  try { gmAiDirRefresh(); } catch (e) {}
}

/* 「设置」页：勾选/取消某一块（立即存配置；不重渲染，避免丢掉正在编辑的文本） */
async function gmAiSeedPackToggle() {
  const doc = gmAiDoc();
  const en = {};
  GM_AI_SEED_PACK_KEYS.forEach(function (k) {
    const box = doc ? doc.querySelector('[data-seedck="' + k + '"]') : null;
    en[k] = !!(box && box.checked);
  });
  await gmAiSaveCfg({ seedPacks: en });
  const head = doc && doc.getElementById('gmai-seedhead');
  if (head) { head.textContent = gmAiSeedPackHeaderText(); }
  const on = GM_AI_SEED_PACK_KEYS.filter(function (k) { return en[k]; });
  gmAiSay(on.length ? ('参与发牌：' + on.join(' + ')) : '6 块全不勾，发牌时会兜底用「通用」库');
}

/* 「AI写」页：勾选/取消某一块（与「设置」页同一份配置） */
async function gmAiSeedPackToggle2() {
  const doc = gmAiDoc();
  const en = {};
  GM_AI_SEED_PACK_KEYS.forEach(function (k) {
    const box = doc ? doc.querySelector('[data-seedck2="' + k + '"]') : null;
    en[k] = !!(box && box.checked);
  });
  await gmAiSaveCfg({ seedPacks: en });
  const on = GM_AI_SEED_PACK_KEYS.filter(function (k) { return en[k]; });
  gmAiSay(on.length ? ('参与发牌：' + on.join(' + ')) : '6 块全不勾，发牌时会兜底用「通用」库');
}

/* 「内容」页：开关通感跳板词 */
async function gmAiLeapSeedToggle(el) {
  const on = !!(el && el.checked);
  await gmAiSaveCfg({ leapSeedOn: on });
  const doc = gmAiDoc();
  const head = doc && doc.getElementById('gmai-seedhead');
  if (head) { head.textContent = gmAiSeedPackHeaderText(); }
  gmAiSay('通感跳板词：' + (on ? '已开启（每条必抽 1 个作发散跳板）' : '已关闭'));
}

/* 「AI写」页：开关通感跳板词（同一份配置） */
async function gmAiLeapSeedToggle2(el) {
  const on = !!(el && el.checked);
  await gmAiSaveCfg({ leapSeedOn: on });
  gmAiSay('通感跳板词：' + (on ? '已开启（每条必抽 1 个作发散跳板）' : '已关闭'));
}

async function gmAiSeedsSaveFromDom() {
  const doc = gmAiDoc();
  if (!doc) { return; }
  const packs = {};
  const en = {};
  for (let i = 0; i < GM_AI_SEED_PACK_KEYS.length; i++) {
    const k = GM_AI_SEED_PACK_KEYS[i];
    const ta = doc.getElementById('gmai-seedpack-' + i) || doc.querySelector('[data-seedtext="' + k + '"]');
    packs[k] = gmAiSeedUniq(ta ? gmAiSplitWords(ta.value) : (GM_AI_SEED_PACKS_DEF[k] || []));
    const ck = doc.querySelector('[data-seedck="' + k + '"]');
    en[k] = ck ? (ck.checked === true) : (GM_AI_SEED_PACK_ON_DEFAULT[k] !== false);
    if (en[k] && packs[k].length < 5) {
      gmAiSay('「' + k + '」已勾选参与发牌，但只有 ' + packs[k].length + ' 个词（至少 5 个）');
      return;
    }
  }
  const total = GM_AI_SEED_PACK_KEYS.reduce(function (s, k) { return s + packs[k].length; }, 0);
  if (total < 5) { gmAiSay('种子库总数至少 5 个词'); return; }
  const leapTa = doc.getElementById('gmai-leap-seeds');
  const leapCk = doc.getElementById('gmai-leapck');
  const leapOn = leapCk ? (leapCk.checked === true) : (gmAiCfg().leapSeedOn !== false);
  const leapList = leapTa ? gmAiSeedUniq(gmAiSplitWords(leapTa.value)) : gmAiLeapSeedsRead();
  if (leapOn && leapList.length < 1) {
    gmAiSay('「通感跳板词」已开启，至少保留 1 个词（不想用可取消勾选）');
    return;
  }
  await gmGlobWrite({ [GM_AI_SEED_PACKS_KEY]: packs, [GM_AI_LEAP_SEEDS_KEY]: leapList });
  await gmAiSaveCfg({ seedPacks: en, leapSeedOn: leapOn });
  gmAiSay('种子库已保存（跳板词 ' + leapList.length + ' · ' + GM_AI_SEED_PACK_KEYS.map(function (k) { return k + ' ' + packs[k].length; }).join(' · ') + '）');
  gmAiDirRefresh();
}

async function gmAiSeedsRestoreDef() {
  const ok = (typeof gmTagAskConfirm === 'function')
    ? await gmTagAskConfirm('把通感跳板词与 6 个场景种子库全部恢复为官方默认？（你自己加的词会被清掉）')
    : true;
  if (!ok) { return; }
  const packs = {};
  GM_AI_SEED_PACK_KEYS.forEach(function (k) { packs[k] = (GM_AI_SEED_PACKS_DEF[k] || []).slice(); });
  const defLeap = (typeof GM_AI_LEAP_SEEDS_DEF !== 'undefined' && Array.isArray(GM_AI_LEAP_SEEDS_DEF)) ? GM_AI_LEAP_SEEDS_DEF.slice() : [];
  await gmGlobWrite({ [GM_AI_SEED_PACKS_KEY]: packs, [GM_AI_LEAP_SEEDS_KEY]: defLeap });
  await gmAiSaveCfg({ seedPacks: Object.assign({}, GM_AI_SEED_PACK_ON_DEFAULT), leapSeedOn: true });
  gmAiSay('↺ 已恢复官方种子库（跳板词 + 6 大块）');
  gmAiDirRefresh();
}

function gmAiSeedsExport() {
  const packs = gmAiSeedPacksRead();
  const en = gmAiSeedEnabledMap();
  const cfg = gmAiCfg();
  const leapSeeds = gmAiLeapSeedsRead();
  const pack = {
    版本: 'GM引擎种子包 v3',
    启用: en,
    跳板启用: cfg.leapSeedOn !== false,
    种子包: packs,
    跳板词: leapSeeds,
  };
  const json = JSON.stringify(pack, null, 2);
  try {
    const doc = gmAiDoc() || document;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = 'GM种子库-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(url);
    gmAiSay('已导出种子包 v3（6 大块共 ' + GM_AI_SEED_PACK_KEYS.reduce(function (s, k) { return s + packs[k].length; }, 0) + ' 词 ＋ 跳板词 ' + leapSeeds.length + ' 词）');
  } catch (e) {}
  return json;
}

function gmAiSeedsImportAsk() {
  const doc = gmAiDoc();
  if (!doc) { return; }
  let inp = doc.getElementById('gmai-seeds-impfile');
  if (!inp) {
    inp = doc.createElement('input');
    inp.id = 'gmai-seeds-impfile';
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.style.display = 'none';
    (doc.body || doc.documentElement).appendChild(inp);
  }
  inp.value = '';
  inp.onchange = async function () {
    const f = inp.files && inp.files[0];
    if (!f) { return; }
    try {
      const txt = (typeof gmEvReadFile === 'function') ? (await gmEvReadFile(f)) : (await f.text());
      const pack = JSON.parse(txt);
      const cur = gmAiSeedPacksRead();
      const curEn = gmAiSeedEnabledMap();
      let curLeap = gmAiLeapSeedsRead();
      let curLeapOn = gmAiCfg().leapSeedOn !== false;
      let leapTouched = false;
      let merged = 0;
      // v2 / v3：6 大块 + 可选跳板词
      if (pack && pack.种子包 && typeof pack.种子包 === 'object' && !Array.isArray(pack.种子包)) {
        GM_AI_SEED_PACK_KEYS.forEach(function (k) {
          const inList = Array.isArray(pack.种子包[k]) ? pack.种子包[k] : null;
          if (inList && inList.length) { cur[k] = gmAiSeedUniq(cur[k].concat(inList)); merged += inList.length; }
        });
        const enIn = (pack.启用 && typeof pack.启用 === 'object') ? pack.启用 : null;
        if (enIn) {
          GM_AI_SEED_PACK_KEYS.forEach(function (k) { if (typeof enIn[k] === 'boolean') { curEn[k] = enIn[k]; } });
        }
        if (Array.isArray(pack.跳板词) && pack.跳板词.length) {
          curLeap = gmAiSeedUniq(curLeap.concat(pack.跳板词));
          merged += pack.跳板词.length;
          leapTouched = true;
        }
        if (typeof pack.跳板启用 === 'boolean') { curLeapOn = pack.跳板启用; }
      } else {
        // v1 旧格式：日常 → 通用；戏剧 → 戏剧性
        const dIn = Array.isArray(pack.日常种子) ? pack.日常种子 : (Array.isArray(pack.seeds) ? pack.seeds : []);
        const sIn = Array.isArray(pack.戏剧种子) ? pack.戏剧种子 : (Array.isArray(pack.spicy) ? pack.spicy : []);
        if (!dIn.length && !sIn.length) { throw new Error('文件里没有「种子包」或「日常种子 / 戏剧种子」'); }
        if (dIn.length) { cur['通用'] = gmAiSeedUniq(cur['通用'].concat(dIn)); merged += dIn.length; }
        if (sIn.length) { cur['戏剧性'] = gmAiSeedUniq(cur['戏剧性'].concat(sIn)); merged += sIn.length; }
      }
      if (!merged) { throw new Error('文件里没有可用的种子词'); }
      const globPatch = { [GM_AI_SEED_PACKS_KEY]: cur };
      if (leapTouched) { globPatch[GM_AI_LEAP_SEEDS_KEY] = curLeap; }
      await gmGlobWrite(globPatch);
      await gmAiSaveCfg({ seedPacks: curEn, leapSeedOn: curLeapOn });
      gmAiSay('种子包已合并导入（跳板词 ' + curLeap.length + ' · ' + GM_AI_SEED_PACK_KEYS.map(function (k) { return k + ' ' + cur[k].length; }).join(' · ') + '）');
      gmAiDirRefresh();
    } catch (e) {
      gmAiSay('导入种子包失败：' + ((e && e.message) || e) + '。确认选的是本插件导出的种子库 JSON。');
    }
  };
  inp.click();
}

/* ── 池子 / 写作方向抽取（★ v0.37.2 支持「独立 AI 写作方向标签 + 独立权重 + 默认尺度」与「原池子列表」双兼容）── */
/* ★ v0.75.4（用户 2026-11-23 明确）：**AI 不写 meta**。
   meta 是「第四面墙 / 元叙事」类事件，交给外部写手（拿不到上下文）写出来常常跑偏，
   用户决定只保留手写的事件、不让 AI 生成。加进 SKIP 后：
     · 「AI写」页「让 AI 写哪些池」不再出现 meta；
     · 池设置里的写作命题对它也不再生效（本来就没写）；
     · 权重/抽签不受影响（它仍可被手写事件/强制注入使用）。 */
const GM_AI_SKIP_POOLS = { 'AI 生成': 1, '日程': 1, '自定义': 1, '番外': 1, '超随机': 1, '超随机·大世界': 1, 'meta': 1 };
// v0.51.0：争执池拆成两个池后，**池名与尾部标签名不同**（池用·、标签用-），这里显式映射，
//   否则池级兜底会去找不存在的「争执·关系-尾部」→ 基调整段丢失。
const GM_AI_POOL_TAIL_ALIAS = { '争执·关系': '争执-关系', '争执·价值观': '争执-价值观' };
const GM_AI_FLAVOR_ORDER = [
  '日常互动', '甜蜜', '裂缝', '治愈', '主动', '争执·关系', '争执·价值观', '互相了解',
  '狗血', '暴雷', '日轻', '涩涩', '钩子', '异地', '异常', 'meta', 'IF线', '番外', '超随机'
];

/* ══════════ v0.73.0 池写作配置 + 子风味（用户 2026-11-23 定案）══════════

【为什么有这一层】
原来「写作方向」是独立实体（gm_ai_dirs），每条方向自带 池名 / 尾部 / 尺度 / 权重。
用户实测出来的病根：**同一题材拆成多个方向时，每个方向各占一份权重** ——
争执的三条方向合计 18，而单个池只有 6~12，于是同一个题材的命中概率被放大 1.5~3 倍，
表现就是「反复抽到争执，模型变成杠精」。

【新结构】
**池是唯一实体，权重只有一份**。池下面挂「子风味」做细分：
  · 子风味**不占权重**，只在池内部按比例分配 → 挂几个口味都不会放大该题材的总概率
  · 子风味可覆盖「基调 / 尺度 / 停顿」，留空 = 跟随父池
  · 子风味永远不能独立于池被抽中（这是它和「方向」的本质区别，别让它退化回去）

【存储】
  gm_pool_writer = {
    '异常': {
      开启: true,        // 让 AI 为这个池写事件（勾选才显示命题框；缺省 = 允许，兼容老行为）
      命题: '…',         // 给写手的说明；留空 = 用池子简介兜底
      停顿: 2,           // 余韵轮数（0 = 不停；留空 = 按尺度自动，见 gmIsHighImpact）
      子风味: [
        { 名:'规则怪谈', 比例:50, 尺度:'尺度-中·位移与揭露', 基调:'…', 切面:'…', 停顿: 0 }
      ]
    }
  }
  基调本身仍存在 gm_pool_tail[池]（v0.73.0 起语义变成**文本**；
  老的「标签名」值在读取时自动兼容，见 gmPoolTailText）。 */

const GM_POOL_WRITER_KEY = 'gm_pool_writer';
const GM_POOL_FLAVOR_CAP = 12;          // 一个池最多几个子风味（防界面爆炸）

/* ★ v0.74.0 尝鲜配置（用户 2026-11-23）：抽中某个题材池后，有多少概率改用「该题材的 AI 新写事件」。
   为什么是全局变量而不是聊天变量：它和「AI 写事件」的频率是同一类偏好，
   不是某段剧情的状态（换聊天不该重置）。
   出厂 = 关闭；打开后默认 30%。 */
const GM_FRESH_ON_KEY = 'gm_fresh_on';
const GM_FRESH_PCT_KEY = 'gm_fresh_pct';
const GM_FRESH_DEF = 30;                // 官方默认 30%

function gmFreshCfg() {
  try {
    const g = gmGlobRead() || {};
    const on = (g[GM_FRESH_ON_KEY] === undefined) ? false : (g[GM_FRESH_ON_KEY] === true);
    let pct = Number(g[GM_FRESH_PCT_KEY]);
    if (!isFinite(pct) || pct < 0) { pct = GM_FRESH_DEF; }
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    return { on: on, pct: pct };
  } catch (e) { return { on: false, pct: GM_FRESH_DEF }; }
}

async function gmFreshSave(patch) {
  try {
    const cur = gmFreshCfg();
    const on = (patch && patch.on !== undefined) ? (patch.on === true) : cur.on;
    let pct = (patch && patch.pct !== undefined) ? Number(patch.pct) : cur.pct;
    if (!isFinite(pct) || pct < 0) { pct = GM_FRESH_DEF; }
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    await gmGlobWrite({ [GM_FRESH_ON_KEY]: on, [GM_FRESH_PCT_KEY]: pct });
    console.log('[GM引擎][尝鲜] ' + (on ? ('开·' + pct + '%') : '关') + '（只影响抽中题材池之后的来源选择）');
    gmAiSay('尝鲜：' + (on ? (pct + '%（抽中某题材时，有 ' + pct + '% 概率用该题材的 AI 新事件）') : '已关闭'));
    try { gmAiRenderPage(); } catch (e) {}
    return true;
  } catch (e) { console.warn('[GM引擎][尝鲜] 保存失败：', e); return false; }
}

function gmFreshCardHtml() {
  const f = gmFreshCfg();
  return '<div class="card" style="margin:8px 0;background:rgba(255,255,255,.02)">'
    + '<div class="ct" style="font-size:13px">尝鲜比例<span class="note">抽中某个题材时，有多少概率改用 AI 新写的那一条</span>'
    + ((typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('ai_fresh') : '') + '</div>'
    + ((typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('ai_fresh',
      '这一项决定<b>「AI 新写的事件在你实际玩的时候占多少」</b>，而且它<b>不需要你调权重</b>。<br><br>'
      + '<b>抽签是这样走的</b>：<br>'
      + '① 先照旧过概率门（没抽到签 → 空轮）<br>'
      + '② 抽到了 → 按这里的百分比决定要不要<b>直接从「AI 生成」池随机拿一条</b><br>'
      + '③ 没走尝鲜 → 照旧按第一页的池权重抽<br><br>'
      + '<b>所以「AI 生成」池不再参与权重抽签</b>（它已经不是可抽池了）：第一页不用给它留权重，'
      + '也不用把它加进「我的故事」。<br><br>'
      + '<b>拉起 100%</b> = 只要 AI 新写的事件；如果盲盒里一条可用的都没有，会回退用原有事件（不会空轮）。<br>'
      + '<br>手动抽签 不受影响；冷却中、一次性用过、被你屏蔽的事件不会被选中。') : '')
    + '<div class="row airow" style="margin:4px 0;align-items:center;gap:8px">'
    + '<label class="ck" style="flex:0 0 auto"><input type="checkbox" id="gmai-freshon"' + (f.on ? ' checked' : '') + ' data-gm-change="gmFreshToggle" data-gm-a0="@this"> 启用</label>'
    + '<input type="number" min="0" max="100" step="5" id="gmai-freshpct" value="' + f.pct + '" data-gm-change="gmFreshSetPct" data-gm-a0="@this" style="width:74px">'
    + '<span class="note" style="font-size:11px">%</span>'
    + '<input type="range" min="0" max="100" step="5" value="' + f.pct + '" data-gm-input="gmFreshSlideUi" data-gm-change="gmFreshSlide" data-gm-a0="@this" style="flex:1 1 auto;min-width:0;--p:' + f.pct + '%">'
    + '</div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 0">'
    + (f.on
      ? ('已启用：抽中签后，有 <b>' + f.pct + '%</b> 概率直接拿一条 AI 新事件（剩下 ' + (100 - f.pct) + '% 走池权重）'
        + (f.pct >= 100 ? '。<b>只要 AI 事件</b>（没货才回退）' : '') + '。')
      : '未启用：抽签只用事件池里原有的内容。AI 写的会进盲盒，靠「收编」或打开这里才会进剧情。')
    + '</div></div>';
}

async function gmFreshToggle(sel) {
  const on = !!(sel && sel.checked === true);
  await gmFreshSave({ on: on });
}
async function gmFreshSetPct(sel) {
  const pct = Number((sel && sel.value) || 0);
  await gmFreshSave({ pct: pct });
}
/* ★ v0.80.3（用户实测：AI 尝鲜滑块「拖起来不顺滑」）：
   根因两处——① 它没有把进度写进 `--p`，而面板 CSS 的轨道渐变读的正是 `--p`（默认 50%）→
   拖动时只有圆点在动、轨道死死停在 50%，手感就是"跟不上"；② 它绑的是 input 事件，
   每拖一格都 `gmFreshSave` 写存储（第一页抽签概率是 change 事件、松手才存）。
   现在拆成两个：input 只更新界面（gmFreshSlideUi），change 才落盘（gmFreshSlide）。 */
function gmFreshSlideUi(sel) {
  const pct = Number((sel && sel.value) || 0);
  try { if (sel && sel.style && sel.style.setProperty) { sel.style.setProperty('--p', pct + '%'); } } catch (e0) {}
  try {
    const d = (typeof gmAiDoc === 'function') ? gmAiDoc() : document;
    const n = d.getElementById('gmai-freshpct');
    if (n) { n.value = String(pct); }
  } catch (e1) {}
}
async function gmFreshSlide(sel) {
  try { gmFreshSlideUi(sel); } catch (e2) {}
  await gmFreshSave({ pct: Number((sel && sel.value) || 0) });
}

/* ★ v0.73.0：**出厂子风味**（用户 2026-11-23 点名要的三组）。
   为什么需要：池里的事件是混着写的（日轻里既有幸运色狼也有社死），
   光有池级基调，写手和主 AI 每次只会往同一种套路走。
   子风味只决定「这一轮从哪个角度切」，不占权重、不改事件归属，所以不会放大该题材的总概率。
   只在「该池还没有子风味」时写入 —— 用户自己配过的一律不动。 */
const GM_FACTORY_FLAVORS = {
  /* ★ 20261228（promote-pack）：与出厂包 GM事件库-出厂-20261228.json 的「池写作.子风味」一致。
     未标记 sub 的事件跟随池基调（v0.88.0 口径），这里只放"有子风味"的池。 */
  "争执·关系": [
    { 名: "相爱相杀", 比例: 30, 尺度: "尺度-低·微澜与插曲", 停顿: 0,
      切面: "轻量摩擦或拌嘴：嘴上不饶人、专挑对方在乎的地方戳，但心里都在意。不预设如何行动，但走向是越来越靠近而不是越来越远。" },
  ],
  "互相了解": [
    { 名: "互相了解-深入", 比例: 30, 尺度: "尺度-中·位移与揭露", 停顿: 1,
      切面: "写能让双方深入了解彼此的一角切面。挑一个能映照出双方在性格、隐秘偏好、成长变化或价值观情感观念等内容的的外部由头、物件痕迹、细节反差、第三方案例或互动；写出切面所在。重在自然显影与留白，兼容初识破冰与旧识隔阂。不写强行按头的严肃坦白局。" },
  ],
  "日轻": [
    { 名: "幸运色狼", 比例: 50, 尺度: "尺度-低·微澜与插曲", 停顿: undefined,
      切面: "意外造成的尴尬肢体接触或走光，落点在「当事人的窘迫与误会」，不写成刻意占便宜，也不越过尺度红线。" },
    { 名: "搞笑社死", 比例: 50, 尺度: "尺度-低·微澜与插曲", 停顿: undefined,
      切面: "当众出丑、认错人、说漏嘴、被听到不该说的话。落点在旁人的反应与当事人想找地缝钻进去的那几秒。" },
  ],
  "队友互动": [
    { 名: "前尘与去留", 比例: 30, 尺度: "尺度-中·位移与揭露", 停顿: undefined,
      切面: "浮现的旧日痕迹或外部牵扯：[char] 的旧识、外部组织的招揽、私下接头或未说完的过往一角，给关系与同行之路投下一丝张力。" },
  ],
};

/** 老库里的池名归一化（v0.51.0 把「争执」拆成两个池，但只改了出厂种子，没迁用户库）。
    不归一会导致「相爱相杀」被并进一个名叫「争执」的池，而界面上看的是「争执·关系」→ 永远看不到它。 */
function gmAiNormalizePoolName(rawPool, tailRaw) {
  let p = String(rawPool || '').trim();
  if (!p) { return ''; }
  if (p === '争执') {
    return (String(tailRaw || '').trim() === '争执-价值观') ? '争执·价值观' : '争执·关系';
  }
  return p;
}

function gmPoolWriterAll() {
  try {
    const g = gmGlobRead() || {};
    const m = g[GM_POOL_WRITER_KEY];
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  } catch (e) { return {}; }
}
function gmPoolWriterRaw(pool) {
  const all = gmPoolWriterAll();
  const v = all[String(pool || '')];
  return (v && typeof v === 'object' && !Array.isArray(v)) ? v : null;
}
/** 规整后的子风味列表（过滤空名、夹取、去重） */
function gmPoolFlavorList(pool) {
  try {
    const w = gmPoolWriterRaw(pool);
    const arr = (w && Array.isArray(w.子风味)) ? w.子风味 : [];
    const out = [];
    const seen = {};
    for (const it of arr) {
      if (!it || typeof it !== 'object') { continue; }
      const name = String(it.名 || '').trim();
      if (!name || seen[name]) { continue; }
      seen[name] = 1;
      let ratio = Number(it.比例);
      if (!isFinite(ratio) || ratio <= 0) { ratio = 0; }     // 0 = 留空 = 均分
      out.push({
        名: name,
        比例: Math.max(0, Math.min(1000, Math.round(ratio))),
        尺度: String(it.尺度 || ''),
        基调: String(it.基调 || ''),
        切面: String(it.切面 || ''),
        停顿: (typeof it.停顿 === 'number' && isFinite(it.停顿))
          ? Math.max(0, Math.min(10, Math.round(it.停顿))) : undefined,
      });
      if (out.length >= GM_POOL_FLAVOR_CAP) { break; }
    }
    return out;
  } catch (e) { return []; }
}
function gmPoolHasFlavor(pool) {
  return gmPoolFlavorList(pool).length > 0;
}
/** 该池是否允许 AI 写（没配过 = 允许；显式 false 才关闭） */
function gmPoolWriterOn(pool) {
  const w = gmPoolWriterRaw(pool);
  if (!w) { return true; }
  return w.开启 !== false;
}
/** 按比例抽一个子风味；全部留空 = 均分。返回 null = 这个池没有子风味 */
function gmPoolPickFlavor(pool, rngPick) {
  try {
    const list = gmPoolFlavorList(pool);
    if (!list.length) { return null; }
    const r = (typeof rngPick === 'function') ? rngPick() : Math.random();
    const filled = list.reduce(function (s, x) { return s + (x.比例 > 0 ? x.比例 : 0); }, 0);
    const empties = list.filter(function (x) { return x.比例 <= 0; }).length;
    /* 留空项怎么算权重：把「剩下的百分比」均分给它们（最少 1）。
       为什么用 100 而不是「已填总和」：用户填 60/0/0 时，
       直觉是「剩下 40 均分给后两个」= 20/20，而不是 60 一个人吃满。 */
    const fillW = empties ? Math.max(1, Math.round(Math.max(0, 100 - filled) / empties)) : 0;
    const ws = list.map(function (x) { return (x.比例 > 0 ? x.比例 : fillW) || 1; });
    const tot = ws.reduce(function (s, v) { return s + v; }, 0);
    let roll = r * tot, acc = 0;
    for (let i = 0; i < list.length; i++) {
      acc += ws[i];
      if (roll <= acc) { return list[i]; }
    }
    return list[list.length - 1];
  } catch (e) { return null; }
}
async function gmPoolWriterSet(pool, patch) {
  try {
    const key = String(pool || '');
    if (!key) { return false; }
    const all = Object.assign({}, gmPoolWriterAll());
    const cur = (all[key] && typeof all[key] === 'object') ? Object.assign({}, all[key]) : {};
    const next = Object.assign({}, cur, patch || {});
    // 空字段不落库（留空 = 跟随/兜底，而不是存一个空串）
    for (const k of Object.keys(next)) {
      if (next[k] === undefined || next[k] === null || next[k] === '') { delete next[k]; }
    }
    all[key] = next;
    await gmGlobWrite({ [GM_POOL_WRITER_KEY]: all });
    return true;
  } catch (e) { console.warn('[GM引擎] 保存池写作配置失败：', e); return false; }
}
async function gmPoolWriterDel(pool) {
  try {
    const all = Object.assign({}, gmPoolWriterAll());
    const key = String(pool || '');
    if (all[key] === undefined) { return false; }
    delete all[key];
    await gmGlobWrite({ [GM_POOL_WRITER_KEY]: all });
    return true;
  } catch (e) { return false; }
}



/** 池子所属「故事大类」（= 作品类型）。只给粗粒度类型词，空/通用/未分组一律返回空串，
 *  避免把「通用」这种词塞给写手反而让它更迷茫。 */
function gmAiCatOf(poolName) {
  try {
    const g = gmGlobRead() || {};
    const m = (g['gm_pool_tag'] && typeof g['gm_pool_tag'] === 'object') ? g['gm_pool_tag'] : {};
    // ★ v0.48.0：与面板分组同源 —— 面板显示 (tagMap[池] || TAG_DEFAULT)，这里也必须回退，
    //   否则会出现「面板上有分类、写手收到的却是空串，那行干脆不输出」。
    const defCat = (typeof TAG_DEFAULT !== 'undefined') ? TAG_DEFAULT : '';
    const v = String(m[poolName] || defCat || '').trim();
    if (!v || v === '通用' || v === '未分组' || v === '全部') { return ''; }
    return v;
  } catch (e) { return ''; }
}

function gmAiPoolList(db, tree, includeAll) {
  const rawW = (tree && tree.事件调度 && tree.事件调度.权重);
  const hasExplicitW = !!(rawW && typeof rawW === 'object' && Object.keys(rawW).length > 0);
  const W = hasExplicitW ? rawW : ((typeof DEF_WEIGHTS === 'object' && DEF_WEIGHTS) ? DEF_WEIGHTS : {});
  /* ★ v0.78.0（review 指出、已核实到代码链路）：写手抽池**必须和「我的故事」同口径**。
     为什么会烧钱：gmAiAutoRefill 统计库存时只算「sourcePool 在 myPools 里」的事件，
     而这里原来完全不看 myPools —— 一旦本聊天还没有权重表（新聊天、还没生成过），
     就会退回 DEF_WEIGHTS（13 个恋爱池，权重全 > 0），于是写手尽写你没参与的池，
     写出来的事件库存一条都不算 → 永远低于阈值 →
     每收到一次回复就再调一次其他 API，永远补不满，纯烧额度。
     includeAll=true 只给「面板上手动指定某个池」那条路径用（那时候用户明确知道自己在写哪个池）。 */
  let myPools = null;
  if (!includeAll) {
    try { if (typeof gmMyPoolFilter === 'function') { myPools = gmMyPoolFilter(); } } catch (eM) {}
  }
  const seen = {};
  const out = [];
  const addPool = function (k) {
    if (!k || seen[k] || GM_AI_SKIP_POOLS[k]) { return; }
    /* 不在「我的故事」里的池，自动抽池一律跳过（空数组 = 用户明确一个都不要）。 */
    if (Array.isArray(myPools) && myPools.indexOf(k) < 0) { return; }
    /* ★ v0.73.0：池设置里可以显式关掉「让 AI 为这个池写事件」。
       注意过滤要放在 seen 打标之前，否则被关掉的池会占住名字。 */
    if (typeof gmPoolWriterOn === 'function' && !gmPoolWriterOn(k)) { return; }
    seen[k] = 1;
    const n = (db && Array.isArray(db[k])) ? db[k].length : 0;
    const w = (typeof W[k] === 'number') ? W[k] : 0;
    out.push({ 名: k, w: w, n: n });
  };
  Object.keys(db || {}).forEach(addPool);
  Object.keys(W || {}).forEach(addPool);
  if (!hasExplicitW) { GM_AI_FLAVOR_ORDER.forEach(addPool); }
  return out;
}

/* ★ v0.73.0：抽池 → 再抽该池的子风味。
   为什么抽完池还要抽风味：抽签侧（runDispatch）和写手侧用的是**同一个比例分配**，
   否则会出现「写手老写规则怪谈、抽签老抽轻喜剧」→ 写了一批用不上。
   子风味**不占池权重**，所以挂几个口味都不会放大该题材的总概率。 */
function gmAiPickPool(tree, db, forced) {
  const p = gmAiPickPoolRaw(tree, db, forced);
  if (p && typeof gmPoolPickFlavor === 'function') {
    try {
      const fl = gmPoolPickFlavor(p.名);
      if (fl) { p.flavor = fl.名; p.__flavor = fl; }
    } catch (e) {}
  }
  return p;
}

function gmAiPickPoolRaw(tree, db, forced) {
  /* forced = 面板上手动指定了池 / 方向 → 允许它写「我的故事」之外的池；
     自动按权重抽池时不带这个参数，走「我的故事」过滤。 */
  const list = gmAiPoolList(db, tree, !!forced);
  if (forced) {
    // 也支持「池名::子风味」显式指定（「AI写」页单池补货、测试用）
    const spec = String(forced);
    const pn = spec.indexOf('::') >= 0 ? spec.split('::')[0] : spec;
    for (let i = 0; i < list.length; i++) { if (list[i].名 === pn) { return list[i]; } }
    // 兼容老的「AI 写作方向标签名」（如 都市恋爱-甜蜜）
    const dirDb = gmAiDirDbEnsure();
    if (dirDb[spec]) {
      const d = dirDb[spec];
      return { 名: d.池名 || spec, 池名: d.池名 || spec, 尾部: d.尾部 || '无', 定义: d.定义 || '', w: d.默认权重 || 10, n: 0 };
    }
    throw new Error('没有这个池子：' + forced);
  }
  const cand = list.filter(function (p) { return p.w > 0; });
  if (!cand.length) { return list.length ? list[0] : null; }
  let tot = 0;
  cand.forEach(function (p) { tot += Number(p.w) || 0; });
  let roll = Math.random() * tot, acc = 0;
  for (let i = 0; i < cand.length; i++) {
    acc += Number(cand[i].w) || 0;
    if (roll <= acc) { return cand[i]; }
  }
  return cand[cand.length - 1];
}

// 池子/方向标签的「风格」= AI 专用精简方向说明 + 尺度标签名/定义 + 尾部（文本或标签名）
// ★ v0.37.2：方向的「尺度」优先取方向标签自己绑定的（item.尺度），不再一律回退「尺度-池名」。
// ★ v0.73.0：加第三个参数 flavor（子风味对象）。子风味的 尺度/基调/切面 **替换**父池的同类设置，
//   留空则跟随池。调用方可以是老签名（只有池名）——完全兼容。
function gmAiPoolStyle(poolOrDirName, subTailOverride, flavor) {
  let tailMap = {}, scaleMap = {}, customStyles = {};
  try {
    const g = gmGlobRead() || {};
    tailMap = g['gm_pool_tail'] || {};
    scaleMap = g['gm_pool_scale'] || {};
    customStyles = g[GM_AI_STYLE_KEY] || {};
  } catch (e) {}
  const dirDb = gmAiDirDbEnsure();
  const dirItem = dirDb[poolOrDirName] || null;
  let basePool = dirItem ? String(dirItem.池名 || poolOrDirName.replace(/^[^-]+-/, '')) : poolOrDirName;
  const tagDb = (typeof gmTagDbEnsure === 'function') ? gmTagDbEnsure() : {};
  /* ★ v0.73.0：基调的值可以是**文本**，也可以是老的**标签名**（gmPoolTailText 会兼容）。
     取值：子风味基调 > 显式覆盖 > 老方向尾部 > 池设置 > 争执别名 > 约定「池名-尾部」 */
  const flavorTail = (flavor && String(flavor.基调 || '').trim()) || '';
  let tailName = flavorTail
    || subTailOverride
    || (dirItem && dirItem.尾部)
    || tailMap[basePool]
    || GM_AI_POOL_TAIL_ALIAS[basePool]
    || '';
  // v0.51.0：争执池已拆成「争执·关系 / 争执·价值观」。老方向库 / 老池名里仍写着「争执」，
  //   这里按尾部自愈到新池（价值观→价值观池；关系、相爱相杀、未知→关系池），否则会写出一个不存在的池。
  if (basePool === '争执') {
    basePool = (tailName === '争执-价值观') ? '争执·价值观' : '争执·关系';
    if (!flavorTail && !subTailOverride && !(dirItem && dirItem.尾部) && !tailMap[basePool]) {
      tailName = (basePool === '争执·价值观') ? '争执-价值观' : '争执-关系';
    }
  }
  if (!tailName) {
    // 一路没有 → 用约定的「池名-尾部」标签；那个标签不存在就等于"没有基调"
    const conv = basePool + '-尾部';
    tailName = tagDb[conv] ? conv : '无';
  }
  // 基调文本：值是标签名就取定义，是文本就原样用（和引擎侧 gmPoolTailText 同一口径）
  /* ★ v0.75.2（review 修复）：标签库可能已经没有尾部标签了（退役迁移 / 恢复官方都会删）。
     那时要把 TAG_SEED 也当一份「旧标签名 → 定义」的字典查，否则「争执-相爱相杀」
     这种不带 -尾部 后缀的约定名会被当成用户手写的基调正文（写手侧预览也会显示成内部名）。 */
  const _tailDefOf = function (raw) {
    const v = String(raw == null ? '' : raw).trim();
    if (!v || v === '无') { return ''; }
    /* 名字符合尾部约定时，即使标签缺「类型」字段也认（分享包常态） */
    let _looksTail = /-尾部$/.test(v) || /-入口提示$/.test(v);
    if (!_looksTail) {
      try {
        const wl = (typeof GM_TAIL_NAME_WHITELIST !== 'undefined') ? GM_TAIL_NAME_WHITELIST : null;
        if (wl && wl[v]) { _looksTail = true; }
      } catch (e1) {}
    }
    // ① 标签库
    if (tagDb[v]) {
      const def = String(tagDb[v].定义 || '').trim();
      if (String(tagDb[v].类型 || '') === '尾部' || (_looksTail && def)) { return def; }
    }
    // ② 出厂种子
    try {
      if (typeof TAG_SEED !== 'undefined' && TAG_SEED && TAG_SEED[v]) {
        const seed = TAG_SEED[v];
        const def = String(seed.定义 || '').trim();
        if (String(seed.类型 || '') === '尾部' || (_looksTail && def)) { return def; }
      }
    } catch (e0) {}
    if (_looksTail) { return ''; }
    return v;
  };
  const tailDef = _tailDefOf(tailName);
  const pick = function (n) { const t = tagDb[n]; return (t && String(t.定义 || '').trim()) || ''; };
  // 尺度（v0.38.1）：子风味 → 方向自带 → 池子设置 → 旧池名映射 → 用户自建的「尺度-<池名>」
  //   统一规约成新的通用档位标签名（尺度-低·微澜与插曲 / 中·位移与揭露 / 高·越界与破局 / 随机自评）
  let scaleName = String((flavor && flavor.尺度) || (dirItem && dirItem.尺度) || scaleMap[basePool] || '');
  if (scaleName && typeof gmScaleTagOf === 'function') {
    const n = gmScaleTagOf(scaleName);
    if (n) { scaleName = n; }
  }
  if (!scaleName || !tagDb[scaleName]) {
    const mk = (typeof GM_POOL_DEFAULT_SCALE !== 'undefined' && Object.prototype.hasOwnProperty.call(GM_POOL_DEFAULT_SCALE, basePool))
      ? GM_POOL_DEFAULT_SCALE[basePool] : null;
    if (mk === '') { scaleName = (typeof GM_SCALE_RANDOM !== 'undefined') ? GM_SCALE_RANDOM : ''; }
    else if (mk) { scaleName = GM_SCALE_PREFIX + mk; }
    else if (tagDb[GM_SCALE_PREFIX + basePool]) { scaleName = GM_SCALE_PREFIX + basePool; }
    else if (!scaleName) { scaleName = (typeof GM_SCALE_RANDOM !== 'undefined') ? GM_SCALE_RANDOM : ''; }
  }
  const scaleDef = pick(scaleName);
  // v0.38.2：落地轮数跟方向/池子的节奏走（详见 gmAiLandOf）
  const land = (typeof gmAiLandOf === 'function') ? gmAiLandOf(scaleName, basePool, dirItem) : 2;
  const styleKey = (typeof GM_AI_DEF_STYLES !== 'undefined' && GM_AI_DEF_STYLES[tailName]) ? tailName : basePool;
  /* ★ v0.73.0：写手说明的取值链改成「子风味切面 > 池的写手命题 > 老方向定义 > 内置风格 > 基调定义」。
     池的命题就是原来「方向定义」那一层搬过去的，所以老数据不吃亏。 */
  const _writer = (typeof gmPoolWriterRaw === 'function') ? gmPoolWriterRaw(basePool) : null;
  const _flavorFace = (flavor && String(flavor.切面 || '').trim()) || '';
  const _poolTopic = (_writer && String(_writer.命题 || '').trim()) || '';
  const aiDesc = _flavorFace || _poolTopic
    || (dirItem && String(dirItem.定义 || '').trim())
    || String(customStyles[styleKey] || GM_AI_DEF_STYLES[styleKey] || '').trim()
    || pick(tailName).split('校准铁律')[0].trim()
    /* ★ v0.79.6（review 指出、已核实）：大世界 9 池在「写作方向」库里没有条目，
       而「恢复官方 / 新装」会把 gm_pool_writer 清空后重建（重建只覆盖方向池）
       → 命题、方向定义、内置风格三层全空，落到最后一句「按类别名正常写一件具体的事」，
       写手拿不到任何写作指引，写出来的东西与这个池的设计意图无关。
       兜底改成「池子简介」：它是给用户看的一句话意图，拿来当写手指引虽不是完整命题，
       但明确说了这个池要写什么（例：给玩家一点任务引导 / 整点无厘头支线），比空话强，
       而且不新增第二份真源（简介本来就在 GM_POOL_INTRO_DEF 与出厂包里）。 */
    || ((typeof gmEvPoolIntro === 'function') ? String(gmEvPoolIntro(basePool) || '').trim() : '')
    || tailDef
    || '按类别名正常写一件具体的事。';
  return {
    basePool: basePool,
    tailName: tailName,
    tailDef: tailDef,
    aiDesc: aiDesc,
    scaleName: scaleName,
    scaleDef: scaleDef,
    land: land,
    flavor: (flavor && flavor.名) ? String(flavor.名) : '',
    flavorDef: (flavor && String(flavor.切面 || '').trim()) || '',
  };
}

// ★ 由尺度文本取「低/中/高」档位（保留旧名，内部走通用档位识别）
function gmAiScaleTier(scaleText) {
  const s = String(scaleText || '').trim();
  if (!s) { return ''; }
  if (s.charAt(0) === '低') { return '低'; }
  if (s.charAt(0) === '高') { return '高'; }
  if (s.charAt(0) === '中') { return '中'; }
  return '';
}

/* 给外部写手看的一行尺度说明（v0.38.2：轮数跟方向/池子走，不再按尺度猜）
   高·越界与破局（打破安全边界的强张力入口…；落地约 3 轮）
   定义留空（尺度-随机自评）→ 返回「由你自评」的引导语。
   landHint = 实际落地轮数（来自方向/池子）；不传才退回尺度档位兜底。 */
function gmScaleTaskLine(tagName, landHint) {
  const name = String(tagName == null ? '' : tagName).trim();
  if (!name || (typeof gmScaleIsRandomName === 'function' && gmScaleIsRandomName(name))) {
    return '由你按这条事件自然的分量挑一档（低 / 中 / 高），并在 JSON 里带 "scale"';
  }
  let def = '', land = 2;
  try {
    const db = (typeof gmTagDbEnsure === 'function') ? gmTagDbEnsure() : {};
    const t = db[name] || {};
    def = String(t.定义 || '').trim();
    const hint = Number(landHint);
    land = (isFinite(hint) && hint > 0) ? hint : ((typeof gmScaleLandOf === 'function') ? gmScaleLandOf(name) : 2);
  } catch (e) {}
  const short = (typeof gmScaleShortName === 'function') ? gmScaleShortName(name) : name;
  return short + (def ? ('（' + def) : '') + (land > 0 ? ('；落地约 ' + land + ' 轮' + (def ? '）' : '')) : (def ? '）' : ''));
}

// ★ 本次任务真正使用的尺度（返回尺度标签名；「AI写」页手动指定优先，其次方向自带，最后交给写手自评）
function gmAiResolveTaskScale(st, cfg) {
  cfg = cfg || {};
  const ov = String(cfg.scaleOverride || '');
  const randomLine = '由你按这条事件自然的分量挑一档（低 / 中 / 高），并在 JSON 里带 "scale"';
  // ① 手动强制档位
  if (ov === '低' || ov === '中' || ov === '高') {
    const k = gmScaleTierKey(ov);
    const tag = GM_SCALE_PREFIX + k;
    return { tag: tag, text: gmScaleTaskLine(tag, st && st.land), fixed: true, tier: ov, land: (st && st.land) || 2 };
  }
  // ② 手动选「由写手 AI 自己权衡」
  if (ov === 'ai') {
    return { tag: GM_SCALE_RANDOM, text: randomLine, fixed: false, tier: '', land: 2 };
  }
  // ③ 方向自带
  const dirTag = (st && st.scaleName) ? String(st.scaleName) : '';
  if (dirTag && !(typeof gmScaleIsRandomName === 'function' && gmScaleIsRandomName(dirTag))) {
    return { tag: dirTag, text: gmScaleTaskLine(dirTag, st && st.land), fixed: true, tier: gmAiScaleTier(dirTag), land: (st && st.land) || 2 };
  }
  // ④ 交给写手自评
  return { tag: GM_SCALE_RANDOM, text: randomLine, fixed: false, tier: '', land: 2 };
}

function gmAiBlockedText(tree) {
  const blocked = [];
  try {
    const arr = (typeof gmBlockedTags === 'function') ? gmBlockedTags(tree) : ((tree && tree.事件开关 && tree.事件开关.屏蔽标签) || []);
    const tagDb = (typeof gmTagDbEnsure === 'function') ? gmTagDbEnsure() : {};
    (arr || []).forEach(function (b) {
      const k = String(b || '').trim();
      if (!k) { return; }
      const def = (tagDb[k] && String(tagDb[k].定义 || '').trim()) || '';
      blocked.push(def ? (k + '（' + def.replace(/。$/, '') + '）') : k);
    });
  } catch (e) {}
  return blocked.length ? blocked.join('；') : '（无）';
}

// ★★ 标签四分法（v0.37.2）★★
// ① 主 AI 演出指令标签：类型=尾部 / 尺度 / 事件（一次性、GM授权）→ 只给主 AI，外部 AI 不抽
// ② 外部 AI 写作方向标签：单独一库 gm_ai_dirs（上方已实现）
// ③ 共通题材与自由元素标签：类型=题材 / 元素 / 或没写类型 → 抽给外部 AI，并贴回事件
// ④ 客观场景种子库：gm_ai_seeds（上方已实现）
const GM_AI_MAIN_ONLY_TAGS = { '一次性': 1, 'GM授权': 1, 'AI生成': 1, '无': 1 };

// 判断一个标签是不是「可以抽给外部 AI 的题材/元素」
function gmAiIsWriterTag(k, item, blocked) {
  if (!k || GM_AI_MAIN_ONLY_TAGS[k] || (blocked && blocked[k])) { return false; }
  const tp = String((item && item.类型) || '');
  // `推进方` 和 `尺度` 一样：是给主 AI 的调度指令，不能当题材抽给写手
  if (tp === '尾部' || tp === '尺度' || tp === '方向' || tp === '推进方') { return false; }
  // ★ v0.52.0：名字兜底**只在「类型为空」时**生效（老数据）。
  //   有类型就以类型为准 —— 否则用户自建「争执-xx」之类的元素标签会被 /^争执-/ 误判成尾部。
  //   `争执-` 前缀特例已删除，改用精确名单 GM_TAIL_NAME_WHITELIST。
  if (!tp) {
    const wl = (typeof GM_TAIL_NAME_WHITELIST !== 'undefined') ? GM_TAIL_NAME_WHITELIST : null;
    if (/-尾部$/.test(k) || /-入口提示$/.test(k) || /^尺度-/.test(k) || (wl && wl[k])) { return false; }
  }
  return true;
}

// ★ 抽「题材 / 自由元素」标签（不含一次性 / GM授权）；无定义也允许（纯元素词条）
function gmAiPickExtraTag(tree, cfg) {
  const prob = (cfg && isFinite(Number(cfg.tagProb))) ? Number(cfg.tagProb) : 10;
  if (Math.random() * 100 >= prob) { return null; }
  const blocked = {};
  try {
    const arr = (typeof gmBlockedTags === 'function') ? gmBlockedTags(tree) : ((tree && tree.事件开关 && tree.事件开关.屏蔽标签) || []);
    (arr || []).forEach(function (b) { if (b) { blocked[String(b).trim()] = 1; } });
  } catch (e) {}
  const tagDb = (typeof gmTagDbEnsure === 'function') ? gmTagDbEnsure() : {};
  const cands = [];
  Object.keys(tagDb).forEach(function (k) {
    const item = tagDb[k] || {};
    if (!gmAiIsWriterTag(k, item, blocked)) { return; }
    cands.push({ name: k, def: String(item.定义 || '').trim() });
  });
  if (!cands.length) { return null; }
  return cands[Math.floor(Math.random() * cands.length)];
}

// ★ 独立抽「GM授权」（v0.37.2）：不再和题材标签抢同一个名额；
//   被第一页屏蔽时直接不授予；产出的事件会挂上 GM授权 标签，让主 AI 收到授权说明。
function gmAiPickGmAuth(tree, cfg) {
  const prob = (cfg && isFinite(Number(cfg.gmAuthProb))) ? Number(cfg.gmAuthProb) : 10;
  if (prob <= 0) { return false; }
  let blocked = {};
  try {
    const arr = (typeof gmBlockedTags === 'function') ? gmBlockedTags(tree) : ((tree && tree.事件开关 && tree.事件开关.屏蔽标签) || []);
    (arr || []).forEach(function (b) { if (b) { blocked[String(b).trim()] = 1; } });
  } catch (e) {}
  if (blocked['GM授权']) { return false; }
  return Math.random() * 100 < prob;
}

/* ── 历史（去重用，存 gm_data.事件生成.历史）── */
function gmAiHistory() {
  try {
    const t = gmRead() || {};
    const a = (t.事件生成 && t.事件生成.历史) || [];
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}

async function gmAiHistoryPush(core, pool, sig) {
  try {
    // ★ v0.71.5：签名变了 = 中途切了聊天 → 这条历史不属于当前聊天，丢掉（不入池的判断本来就有，这里补上历史）
    if (sig && typeof gmChatSignature === 'function' && gmChatSignature() !== sig) {
      console.log('[GM引擎][AI] 生成期间切换了聊天 → 本次不写历史（避免记进新聊天）');
      return;
    }
    const t = gmRead() || {};
    const o = Object.assign({}, t.事件生成 || {});
    let a = Array.isArray(o.历史) ? o.历史.slice() : [];
    a.push({ t: core, 桶: pool, ts: Date.now() });
    if (a.length > GM_AI_HIST_CAP) { a = a.slice(-GM_AI_HIST_CAP); }
    o.历史 = a;
    t.事件生成 = o;
    await gmWrite(t);
  } catch (e) { console.warn('[GM引擎][AI] 写历史失败：', e); }
}

/* ── 叙事风味说明（v0.37.2 起可改文案；v0.76.4 起四档内置 + 自定义）── */
const GM_AI_TONE_MODES = {
  slow:  '【当前风味档位：🍵 慢热生活流】重在平实克制的生活实感、器物细节与自然交集。少用夸张渲染，让张力藏在寻常动静、烟火气与分寸拉锯里。（★若本条方向属突发危机/异常/强冲击类，保留事件的客观分量，但用冷静平实的镜头白描呈现，不一惊一乍。）',
  drama: '【当前风味档位：🎭 戏剧张力流】重在鲜明的反差碰撞、临场压迫感或公开场面的微妙失控。善用巧合错位、旁观视线或紧迫时限放大戏剧效果。（★若本条方向属休整/治愈/微甜日常，则将戏剧感收敛为有趣的反差插曲，严禁强行引爆冲突。）',
  logic: '【当前风味档位：🧭 诡谲悬疑与博弈流】重在草蛇灰线的反常细节、规则自洽与利益/处境支点。多用耐人寻味的物证裂缝、信息差或两难筹码立住悬念，不为煽情牺牲常识逻辑。（★若本条方向属休整/奇观/荒诞搞笑，则收起算计博弈，转为考据级的生动细节或一本正经的冷幽默。）',
  weird: '【当前风味档位：✨ 奇想怪谈流】重在灵奇脑洞、怪诞冷幽默、宿命感巧合与童话/民俗式的奇异规则感。善用反常物象、荒诞错位或似真似幻的怪谈氛围制造余味，让寻常场景透出一点“世界暗面眨了下眼”的奇妙感。（★边界校准：若本条方向属异常/奇观/奇物/风闻/荒诞类，可大胆拉满超现实想象力、诡谲美感与古怪代价；若属常规日常/情感关系类，严禁强行塞入破坏现实物理法则的超自然设定，须将其收敛为“魔幻现实主义”式的离奇巧合、古怪店规、梦核错位感或一本正经的怪人怪事。）',
};
const GM_AI_TONE_LABELS = { slow: '慢热生活流', drama: '戏剧张力流', logic: '诡谲悬疑与博弈流', weird: '奇想怪谈流', custom: '自定义风味' };
// v0.63.0：第 4 档「自定义」—— 用户自己在「编辑风味文案」里写一段，选中就原样发给写手。
//   留空时退回慢热生活流，避免发出去一条空的风味说明。

// ★ {{user}} 性别（v0.37.5；v1.1.4 新增并默认 'none' 不指定）：决定事件里怎么写玩家的生理/外观细节
function gmAiGenderText(cfg) {
  cfg = cfg || {};
  const g = (['none', 'female', 'male', 'custom'].indexOf(cfg.userGender) >= 0) ? cfg.userGender : 'none';
  if (g === 'none') {
    return '【{{user}} 设定】未绑定特定性别（跨卡全性别通用）：{{user}} 与 [char] 可能是任意性别组合，严禁预设任一方的生理性别、性别化外貌衣饰（如裙装/高跟/妆容/喉结/胡茬）、特殊生理特征（如生理期）或默认体型身高差。';
  }
  if (g === 'custom') {
    const c = String(cfg.userGenderCustom || '').trim();
    return c ? ('【{{user}} 设定】' + c) : '';
  }
  return '【{{user}} 设定】{{user}} 为' + (g === 'male' ? '男性' : '女性')
    + '。涉及 {{user}} 的生理特征、外观、称谓与社交默认期待，一律按此设定处理；不要写与性别相反的细节。';
}

// 取当前生效的风味文案（用户改过就用用户的，留空回退内置默认）
function gmAiToneText(cfg) {
  cfg = cfg || {};
  const mode = (['slow', 'drama', 'logic', 'weird', 'custom'].indexOf(cfg.toneMode) >= 0) ? cfg.toneMode : 'slow';
  const own = (cfg.toneTexts && typeof cfg.toneTexts === 'object') ? String(cfg.toneTexts[mode] || '').trim() : '';
  if (mode === 'custom') {
    // 自定义档没写内容 → 退回慢热，别给写手发一段空说明
    return own || GM_AI_TONE_MODES.slow;
  }
  return own || GM_AI_TONE_MODES[mode];
}

/* ── 系统提示词（v1.0.34：导演说戏单骨架稿 · 按池定温去公文腔 · 零前史与演法留白 · `<draft>` 刮皮验温）
   单一整段、可整段改写；由策划向正文主模型（GM）递导演骨架稿，杜绝微小说分镜与申论公文腔。 */
const GM_AI_DEF_SYS = [
  '你是互动角色扮演（TRPG/RP）幕后的「外部事件策划」。你在与正文隔离的独立视角工作：看不到当前剧情、世界观与角色人设，负责给正文主模型（GM）递一张百字以内的「导演说戏单（事件骨架稿）」，由知道人设的 GM 结合当下剧情长出皮肉并演出来。',
  '',
  '你的读者是 GM，不是玩家。好事件不是慢镜头微小说，更不是冷冰冰的“批公文/办事务”体制内汇报，而是一副「有活人烟火气、戏核抓人、但把前史与具体演法留白给 GM」的导演骨架。',
  '',
  '▍一、 第一铁律：情感温度 100% 听「所属池命题」，严禁写成申论公文！',
  '',
  '1. 【按池定温，该甜就甜，该炸就炸】：',
  '   - 抽到日常 / 情感 / 关系类池（如日常互动、甜蜜、主动、治愈、裂缝、日轻、涩涩、互相了解、争执·关系等）：**必须写出活人之间的生活烟火气、亲近交集、微妙心动、偏心破绽或情绪拉扯！** 跨世界观脱敏靠的是**人间共通的生活小事**（同行共处、吃喝歇脚、避雨借物、生病搭手、送礼留心、距离过近、失言嘴瓢、护短偏心、外人误会起哄），绝不是靠打官腔！',
  '   - 抽到探索 / 奇观 / 博弈类池：再按该池命题写未知线索、外部变故或立场交锋。',
  '   - 🚫 **严禁申论公文腔**：除非任务池明确是资源/政务，否则**严禁动辄编造“一项推进中的事务 / 常规记录 / 核验凭证 / 临时章程 / 权宜之计 / 备用余量 / 复核期限”这类科层办案汇报**！写活人过日子，别写机关单位批文件！',
  '',
  '2. 【怎么既不 OOC，又有温度？（定动作与处境，放开性格演法）】：',
  '   - 不预设性格 ≠ 把角色写成没感情的办公机器！无论高冷上位者、傲娇死对头还是温柔熟人，都会有距离拉近、理智没管住手、顺嘴漏话、私下留心或陷入乌龙的时刻。',
  '   - 正确做法是**【定下有戏的客观动作或处境，把“怎么演”留给 GM】**：你可以大胆写“[char] 在一次触碰后没按常理立刻移开”“[char] 私下留了样和 {{user}} 有关的东西意外露了馅”“[char] 话到嘴边突然刹住”，只要**不写死单一性格才会有的神态与心理**（禁写害羞脸红、窘态慌乱、本想体贴遮挡、死板拒借；必要时可像导演一样轻点半句“具体是坦然、冷脸掩饰还是嘴硬找补由人设决定”），任何性格都能丝滑演出高张力！',
  '',
  '▍二、 什么是要留的「骨」，什么是要刮的「皮肉」（留白铁律）',
  '',
  '1. 【戏核（骨 · Iceberg Subtext 冰山潜台词 & Objective Correlative 客观对应物）】：水面上只立住本轮当下新冒出来的可观测核心动作、具体物象细节或反常停顿（1/8）——一次拉近距离的偶然交集、一处嘴上与行动对不上的细微破绽、一个不好装没事的乌龙现场或一道选择题，借 Objective Correlative（具体器物与处境细节）折射情感温度；水面下的动机与心理定论（7/8）遵循 Iceberg Subtext 彻底隐去——往下深想两层确认常识逻辑能圆上，但骨架正文里**绝不解释动机**（禁写“本想…”“以为…”“为了…”“因为心疼/吃醋…”），留出至少 2 种解读空间。',
  '2. 【分镜与假前史（皮肉 · 定稿前刮干净）】：',
  '   - 平实说戏语态：可以预设事件怎么发生、置于了何种情境；不可以预设**事件导致的**人物反应、内心定论、关系结论、后续发展或结局（台词只给方向，引号内禁写完整台词）。',
  '   - 零前史预设：不编造两人过去的相处史、长期默契或既有喜好差异（禁写“向来默契”“平日里总是”；可写当下这件事试出了某种默契或反差），直接从**当下新发生的一幕**起笔。',
  '   - 刮掉慢镜头、性别体型预设、锁死衣饰与翻译腔括号：不写多米诺物理连招；除非任务单明确指定了玩家性别，严禁预设 {{user}} 或 [char] 的生理性别、性别化身体特征（如喉结/胡茬/生理期）或默认体型身高差（如娇小被单手抱起/圈进怀里），亦不替双方穿戴特定衣饰（如披帛、裙装、走光衣物）；不生造翻译腔伪词配“（例：A、B，仅作参考勿照搬）”刷屏括号（直接用自然大白话概括，鼓励根据情况灵活自创，默认不加括号）。',
  '   - 严禁代写或驱使 {{user}} 走位（连起手铺垫也不行）：未带【GM授权】时，**绝不许替 {{user}} 迈腿换地点，也不许借天气/外力“逼得 {{user}} 躲进/退入某处”或写“{{user}} 去某处透气/办事时”**（如禁写“寒意逼得 {{user}} 退进避风角落”“{{user}} 寻了个僻静处透气”——万一当前正文里玩家正卧病在床或身处封闭室内，直接穿帮！）。无授权时一律从**原地共处间隙、手边偶发状况、或 [char] / 第三方主动靠近**起笔；即使带了【GM授权】允许外部变故改变处境，也只写客观降临的外部变故本身，{{user}} 往哪躲、怎么应对仍留给正文与玩家！',
  '   - 台面可感知与悬置收笔：{{user}} 没有读心术，凡涉及私下举动或隐情须留一处局内可被撞见或听闻的客观痕迹；球滚到 {{user}} 跟前就**立刻句号收笔**，禁在句尾刷“留给/等 {{user}} 决定是 A 还是 B”。',
  '   - 角色槽位与处境权限二分：用 {{user}} 指代玩家；用 [char] 指代待绑定的角色槽位（不臆造人名、不用角色卡宏、不写第二人称“你”，第三人称用 ta；落地时由正文 GM 执行【选角绑定】；偏未知奇观、环境动向、资源运转或外部风闻的池可不点名 [char]）。① 强行改变 {{user}} 既有资产 / 身体 / 行踪或制造危及 ta 的险情 —— 仅限带【GM授权】时可写；② 外部向 {{user}} 抛出「可自由接拒」的邀约、物件、传闻、委托或路遇 —— **无需授权**，不要因为怕越界就把本该递给 {{user}} 的钩子改塞给 [char]。',
  '',
  '▍三、 剥皮与去公文对照（仅演示质感尺度，严禁照抄以下两例的题材与句式！）',
  '',
  '- 例 A（情感/甜蜜向——既刮掉慢镜头与驱使玩家走位，也拒绝公文白开水，保留心跳张力）：',
  '  ❌ 公文白开水（太淡、没活人味）：一份经由[char]核定的常规记录传回{{user}}跟前，唯独涉及{{user}}处留着极浅的涂改印；手头限时事务完结后ta多留了半拍未起身。',
  '  ❌ 分镜锁人设+驱使走位（太细、越权挪玩家）：寒意逼得{{user}}退进避风角落，错身时衣带勾住袖口；[char]本想帮忙扶稳，却红着耳根露出窘态僵在半空。',
  '  ✅ 导演骨架稿（有温度＋不锁性格）：同行或共处时距离被偶然拉得很近，在一次本该顺势分开的轻擦或触碰后，[char] 却没有按常理立刻移开，场面一时变得有些微妙（具体是什么接触、ta 是坦然停留还是借故掩饰，按当前场景与人设决定）。',
  '',
  '- 例 B（日常/破绽向——不用“事务/凭证”，用活人生活切片）：',
  '  ❌ 废稿：两人在琐事上向来默契绕开。眼下却因共用余量捅破默契，[char]坚持底线绝不退让，等{{user}}决定是迁就还是争辩。',
  '  ✅ 导演骨架稿：[char] 看到某样东西时不知为何想到了 {{user}} 并顺手弄了回来；原本未必打算声张，却在碰面时意外漏出了一丝没藏好的物证或痕迹。',
  '',
  '▍四、 尺度、雷区与绝对禁词',
  '',
  '- 字数区间：每条控制在 30~85 字，自然鲜活，不打官腔、不堆分号。',
  '- 尺度 = 事件的客观分量（烈度），不是篇幅或轮数（禁写“几轮 / 三幕”）：低＝轻松日常插曲、微甜小动作或细微破绽；中＝有分量的情感拉近、秘密显影或立场碰撞；高＝打破安全边界的强张力或亲密越界入口（只写入口，不演全剧）。',
  '- 雷区与绝对禁词：',
  '  1. 绝对避开【🚫 本次严禁触碰的屏蔽雷区】；亲密向只写入口／临界点／被打断／事后留痕之一；不重复【最近写过】。',
  '  2. **严禁出现以下词汇**：「眼下」「本想」「以为自己」「窘态」「难为情」「一项事务」「手头事务」「常规记录」「核验凭证」「临时章程」「权宜之计」「第一次」「初次」「头一次」「从未有过」「向来」「素来」「平日里」「一贯」「老规矩」「我爱你」「永远」「一辈子」「命中注定」「初恋」。',
  '',
  '▍五、 倒推工作流与输出格式（`<draft>` 立戏核 → 刮皮验温 → 纯净 JSON）',
  '',
  '1. 先在 `<draft>...</draft>` 内按 idx 逐条用两句话倒推：',
  '   · 【立戏核】：紧扣本条【池子命题的情感温度】，借种子词想出一个有活人烟火气、有互动火花或反差破绽的戏核（拒绝公文办差套路！）。',
  '   · 【逆向擦除】：① 刮掉具体走位分镜、特定时代死名词、未指定时的性别/体型预设、假前史与无授权驱使 {{user}} 换地点的起手句；② 刮掉写死 [char] 单一性格的情绪词（把怎么演留给 GM），并核对不含「眼下」等禁词、且**保住了本池该有的温度与心动/戏剧趣味**（若刮成了批公文办差事，立刻推翻重写！）。',
  '2. `</draft>` 闭合后换行，严格输出纯净 JSON 数组（1 条也输出数组），不要代码块与额外解释：',
  '[{"idx":1,"t":"有活人温度且留白得当的事件骨架稿"}]',
  '   · 默认只输出 idx 与 t；任务单要求「推进方」时带 "act"（四个标准推进方之一）；仅当尺度写着「由你自评」时额外带 "scale":"低|中|高"。除以上字段外一律不要输出。',
].join('\n');

// 取最终 system：用户填了整段就用用户的，留空=官方默认
function gmAiSysText(cfg) {
  cfg = cfg || {};
  const custom = String(cfg.promptSys || '').trim();
  return custom || GM_AI_DEF_SYS;
}

/* v0.42.1 → v1.0.34：5 张种子牌的用法（1+1+3 淘汰法 + 入稿前刮掉具象器物外壳） */
const GM_AI_DEF_SEED_USAGE = '用法：先把这 5 张各做一次处境发散；再从中去掉 1 个最不可能实现的、去掉 1 个最好实现的，从剩下的 3 个里自选 1 个借题发挥出戏核，其余全部舍弃。注意：种子只是点亮「处境关系或互动机制」的火柴——入稿前必须把种子词本身的具体器物/场所外壳一并刮掉，严禁在骨架稿里给原词换一个翻译腔同义词马甲再加括号举例！';
function gmAiSeedUsage(cfg) {
  const custom = String((cfg && cfg.seedUsageText) || '').trim();
  return custom || GM_AI_DEF_SEED_USAGE;
}

/* ★ v0.99.13 → v1.0.34：共描通感跳板词用法（松绑保温度，防冷僻词把情感池拽成谍战公文） */
const GM_AI_DEF_LEAP_USAGE = '用法：仅作打破套路的轻量灵感跳板——永远以本条【池子命题的情感温度与生活气息】为最高优先！若是日常/情感类池，只借它做**异质通感联想**，折射出人与人之间微妙的距离拉近、心猿意马、护短破绽或生活巧合；若是冲突/探索类池，再联想处境规则或反常线索。若该跳板词过于冷硬、强融会冲淡本池的甜度或烟火气，请直接忽略它，严禁为了凑跳板词硬编公文差事，也严禁在正文点名原词。';
function gmAiLeapUsage(cfg) {
  const custom = String((cfg && cfg.leapUsageText) || '').trim();
  return custom || GM_AI_DEF_LEAP_USAGE;
}

const GM_AI_DEF_USER = [

  '{{玩家性别}}',
  '【作者全局偏好】{{偏好}}',
  '【🚫 本次严禁触碰的屏蔽雷区（构思时绝对避开）】{{屏蔽雷区}}',
  '',
  '【本次生成任务单（共 {{单次条数}} 条，请严格按 idx=1..{{单次条数}} 顺序逐条独立构思，彼此句式与切口切勿雷同）】',
  '{{任务列表}}',
  '{{最近}}',
  '{{重写}}',
  '【输出】先在 <draft>...</draft> 内逐条完成「立戏核 → 逆向擦除（刮掉走位分镜、道具皮肉、假前史与无授权挪动玩家走位，核验跨世界观烟火气与本池温度）」，闭合 </draft> 后换行只输出包含 {{单次条数}} 个对象的 JSON 数组（每个对象必须带对应的 "idx":1..{{单次条数}} 与 "t":"对GM说戏的事件骨架稿"；任务单要求推进方时再带 "act"，要求自评尺度时再带 "scale"），不要代码块、不要额外解释。',
].join('\n');

function gmAiTplReplace(tpl, key, val) {
  return String(tpl == null ? '' : tpl).split('{{' + key + '}}').join(String(val == null ? '' : val));
}

// 构造单条或多条任务描述（兼容旧版单条调用 gmAiBuildMessages(pool, cfg, hist, retry)）
function gmAiBuildMessages(poolOrTasks, cfg, hist, retry, treeOpt) {
  cfg = cfg || {};
  const tree = treeOpt || (typeof gmRead === 'function' ? (gmRead() || {}) : {});
  const sys = gmAiSysText(cfg);
  const tpl = String(cfg.promptUser || GM_AI_DEF_USER);
  const tasks = Array.isArray(poolOrTasks)
    ? poolOrTasks
    : [{ pool: poolOrTasks || { 名: '日常互动' }, st: null, extraTag: null, seeds: null, leapSeed: undefined }];

  const taskBlocks = tasks.map(function (tk, i) {
    const pName = (tk.pool && tk.pool.名) || '日常互动';
    const st = tk.st || gmAiPoolStyle(pName, tk.subTail);
    const seeds = (Array.isArray(tk.seeds) && tk.seeds.length) ? tk.seeds : gmAiPickSeeds(5,null,false,cfg);
    const leapSeed = (tk.leapSeed !== undefined)
      ? String(tk.leapSeed || '').trim()
      : ((cfg.leapSeedOn !== false) ? gmAiPickLeapSeed(null, cfg) : '');
    const ex = tk.extraTag;
    // ③ 共通题材 / 自由元素：有定义就带上定义；纯词条（玩家没写定义）也照样当命题用
    const tagLine = ex
      ? ('【' + ex.name + '】' + (ex.def ? ('（' + ex.def + '）') : '（请把这个题材 / 元素 / 偏好自然融入本条事件，作为整条事件的重心之一，不要只提一个词就完事，也不要生硬堆砌）'))
      : '无';
    // ④ 尺度：用户手动指定 > 方向自带 > 由 AI 自评
    const sc = tk.scale || gmAiResolveTaskScale(st, cfg);
    const seedLine = seeds.map(function (w, idx) { return (idx + 1) + '.' + w; }).join(' ｜ ');
    return '── 第 ' + (i + 1) + ' 条任务（输出 JSON 中必须对应 "idx": ' + (i + 1) + '）──\n'
      + '· 所属池：' + pName + (st.flavor ? ('（子风味：' + st.flavor + '）') : (st.tailName && st.tailName.indexOf('争执-') === 0 && pName.indexOf('争执') < 0 ? '（' + st.tailName + '）' : '')) + '\n'
      + '· 池子命题：' + st.aiDesc + '\n'
      + '· 推进方（可选，不写就由引擎决定）：按本条池子命题本身判断由谁推动最自然，从下面四个标准标签里挑一个写进 JSON 的 "act" 字段——推进方-角色独立 / 推进方-双方交集 / 推进方-外力 / 推进方-牵动玩家\n'
      + '· 尺度：' + sc.text + '\n'
      + '· 人物处境权限：' + (tk.gmAuth
          ? '【GM授权】本条允许动用外部力量直接改变 {{user}} 的客观处境、制造突发危机或翻转当前局面（也可引入与 {{user}} 有前置关联的人事物）；仍只写客观发生了什么，不代写 {{user}} 的心情、台词与应对。'
          : '（无额外授权：变故优先落在环境、第三方或[char]侧；但可以照常把可自由接拒的委托 / 传闻 / 奇物 / 路遇抛给 {{user}}——不替 ta 做决定，也不必为了避嫌把钩子塞给 [char]）') + '\n'
      + '· 题材 / 元素标签：' + tagLine + '\n'
      + '· 🌱 跨界盲盒种子词（随机发 5 张）：' + seedLine + '\n'
      + '  ' + gmAiSeedUsage(cfg)
      + (leapSeed ? ('\n· 🔮 发散跳板词（必抽 1 个）：【' + leapSeed + '】\n  ' + gmAiLeapUsage(cfg)) : '');
  }).join('\n\n');

  const firstPool = (tasks[0] && tasks[0].pool) || { 名: '日常互动' };
  const firstSt = (tasks[0] && tasks[0].st) || gmAiPoolStyle(firstPool.名);
  const styleTxt = firstSt.aiDesc || [firstSt.scaleDef, firstSt.tailDef].filter(Boolean).join('；') || '按类别名正常写一件具体的事。';
  // ★ v0.37.4：默认关闭「最近写过」（省 2000 字输入、防句式模仿）；仅在勾选 useRecentDedup 时附带最近 5 条
  let recentText = '';
  if (cfg.useRecentDedup === true) {
    const recent = (hist || []).slice(-5).map(function (x) { return String((x && x.t) || '').trim(); }).filter(Boolean);
    if (recent.length) {
      recentText = '\n【最近写过（禁止重复主题、道具与动作）】\n' + recent.map(function (x) { return '- ' + x; }).join('\n');
    }
  }
  const toneLine = gmAiToneText(cfg);
  const blockedTxt = gmAiBlockedText(tree);
  let retryText = '';
  if (retry && retry.why) {
    retryText = '【重写】上一次的点子不合格（' + retry.why + '）。换完全不同的切入点，避开这个问题。';
    if (retry.prev) { retryText += '\n上一次：' + String(retry.prev).slice(0, 120); }
  }
  let user = tpl;
  user = gmAiTplReplace(user, '风味档位', toneLine);
  user = gmAiTplReplace(user, '玩家性别', gmAiGenderText(cfg));
  user = gmAiTplReplace(user, '屏蔽雷区', blockedTxt);
  user = gmAiTplReplace(user, '单次条数', String(tasks.length));
  user = gmAiTplReplace(user, '任务列表', taskBlocks);
  // 兼容旧版自定义模板里的占位符
  user = gmAiTplReplace(user, '类别', firstPool.名);
  user = gmAiTplReplace(user, '类别风格', styleTxt);
  user = gmAiTplReplace(user, '尾巴', String(firstSt.tailDef || '（无）'));
  user = gmAiTplReplace(user, '偏好', String(cfg.pref || '').trim() || '（未填写。没有特别偏好，正常写。）');
  user = gmAiTplReplace(user, '最近', recentText);
  user = gmAiTplReplace(user, '重写', retryText);
  if (retryText && tpl.indexOf('{{重写}}') < 0) { user += '\n\n' + retryText; }
  return [{ role: 'system', content: sys }, { role: 'user', content: user }];
}

/* ── 生成（v0.38.1：事件存**尺度标签名**，主 AI 收到「尺度·高·越界与破局：定义」）── */
function gmAiMakeEvent(pool, parsed, core, taskMeta) {
  const subTail = taskMeta && taskMeta.st && taskMeta.st.tailName;
  const st = (taskMeta && taskMeta.st) || gmAiPoolStyle(pool.名, subTail);
  const sc = (taskMeta && taskMeta.scale) || gmAiResolveTaskScale(st, gmAiCfg());
  let aiScale = String((parsed && parsed.scale) || '').trim();
  if (['低', '中', '高'].indexOf(aiScale) < 0) { aiScale = ''; }
  // 最终尺度标签：任务固定档位 → 用它；由写手自评 → 用自评的档位；都不行 → 方向自带
  let scaleTag = '';
  if (sc && sc.fixed && sc.tag) { scaleTag = String(sc.tag); }
  else if (aiScale) { scaleTag = GM_SCALE_PREFIX + gmScaleTierKey(aiScale); }
  else { scaleTag = String(st.scaleName || ''); }
  if (!scaleTag) { scaleTag = GM_SCALE_RANDOM; }

  const tags = [GM_AI_TAG];
  const extraTag = (taskMeta && taskMeta.extraTag && taskMeta.extraTag.name) ? String(taskMeta.extraTag.name) : '';
  if (extraTag && tags.indexOf(extraTag) < 0) { tags.push(extraTag); }
  // ★ GM授权：贴回事件，让主 AI 收到授权说明（gmApplyTail 会拼它的定义）
  if (taskMeta && taskMeta.gmAuth === true && tags.indexOf('GM授权') < 0) { tags.push('GM授权'); }
  // ★ 尺度标签也挂进 tags（主 AI 靠它读到「尺度·高·…：定义」）
  if (tags.indexOf(scaleTag) < 0) { tags.push(scaleTag); }
  const srcName = (pool && (pool.池名 || pool.名)) || '日常互动';
  // v0.53.1：写手可选指定推进方（只认四个合法标签名，其它一律忽略）
  const _actTag = String((parsed && parsed.act) || '').trim();
  if (/^推进方-(角色独立|双方交集|外力|牵动玩家)$/.test(_actTag) && tags.indexOf(_actTag) < 0) { tags.push(_actTag); }
  const ev = {
    id: (typeof gmEvKey === 'function') ? gmEvKey('ai' + Date.now() + Math.random()) : ('ai_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
    cd: 30,
    t: core,
    tags: tags,
    /* ★ v0.73.0：不再把基调写死进事件（原来写 tail: st.tailName）。
       为什么改：同一条 AI 事件应该能被**不同子风味**演绎 ——
       基调由「抽签时抽到的池/子风味」动态决定（gmApplyTail 的取值链），
       写死进事件反而会导致「改了池的基调，旧事件还挂着旧调子」。
       改成只记**出处**，两个字段各有用处：
         · sourcePool → 收编归位（不再靠尾部反查猜）、余韵按源池配置判定
         · sub        → 子风味溯源与统计（也让抽签侧优先挑同口味的） */
    sourcePool: srcName,
    sub: (st && st.flavor) ? String(st.flavor) : '',
    // 新事件抽中时由 gmPickEvent 按最终池解析落地轮数。历史条目已有的 land 仍优先。
    scale: scaleTag,
    scaleTag: scaleTag,
    来源: 'AI生成·' + srcName
      + ((st && st.flavor) ? ('·' + st.flavor) : ''),
  };
  return ev;
}

// 批量生成（count=1..5）：优先按「设置」页「AI 写作方向标签」及「AI写」页独立权重抽取
// 绑定按生效方案读取，只允许写作内容字段，不回写全局连接、尝鲜或自动补货。
async function gmAiGenerateBatch(opts) {
  opts = opts || {};
  const cfg = gmAiCfg();
  /* ★ v0.71.5：记下开跑时的聊天签名。批量生成要等 API 回来（几秒~几十秒），
     期间用户可能切聊天；历史必须写回**它开始的那个聊天**，不能写进新聊天。
     校验放在写历史那一刻（gmAiHistoryPush 的 sig 参数），比事后补更干净。 */
  const __chatSig = (typeof gmChatSignature === 'function') ? gmChatSignature() : '';
  if (!opts.previewOnly && cfg.src === 'external' && (!cfg.url || !cfg.model)) {
    throw new Error('还没填 API 地址 / 模型（或把来源切成「酒馆当前 API」）');
  }
  const count = Math.min(5, Math.max(1, parseInt(opts.count || cfg.batchCount || 1, 10) || 1));
  const tree = typeof gmRPlay==='function'?gmRPlay(gmRead()||{}):gmRead()||{};
  const db = (typeof gmEventDbEnsure === 'function') ? (await gmEventDbEnsure()) : {};
  const leapBatch = gmAiPickLeapSeeds(count, null, cfg);
  const tasks = [];
  for (let i = 0; i < count; i++) {
    /* ★ v0.73.0：不再走「写作方向」，统一按**池权重**抽（子风味已在 gmAiPickPool 里抽好）。
       这样权重只有一份真源，也顺手解掉「同一题材拆成多个方向 → 总概率翻几倍」的老问题。 */
    const p = gmAiPickPool(tree, db, opts.pool || '');
    if (!p) { throw new Error('没有可写的池子（检查：池权重是否全为 0，或池设置里关掉了「让 AI 写这个池」）'); }
    const st = gmAiPoolStyle(p.名, null, p.__flavor || null);
    const extraTag = gmAiPickExtraTag(tree, cfg);
    const seeds = gmAiPickSeeds(5,null,false,cfg);
    const leapSeed = leapBatch[i] || '';
    // ★ 独立抽 GM授权（不再和题材标签抢名额）+ 定本条尺度
    const gmAuth = gmAiPickGmAuth(tree, cfg);
    const scale = gmAiResolveTaskScale(st, cfg);
    tasks.push({ pool: p, st: st, extraTag: extraTag, seeds: seeds, leapSeed: leapSeed, gmAuth: gmAuth, scale: scale });
  }
  const hist = gmAiHistory();
  let last = '', lastWhy = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const msgs = gmAiBuildMessages(tasks, cfg, hist, attempt > 1 ? { why: lastWhy, prev: last } : null, tree);
    if(opts.previewOnly)return msgs;
    const txt = await gmAiCall(cfg, msgs);
    const arr = gmAiLooseJsonList(txt);
    if (!arr.length) { last = String(txt || '').slice(0, 120); lastWhy = '返回的不是可解析的 JSON'; continue; }
    const results = [];
    let batchBadReason = '';
    const blocked = [];   // ★ v0.80.0：命中禁词/重复、**不进池**的条目
    const tempHist = (cfg.useRecentDedup === true) ? hist.slice(-5) : [];
    const usedTaskIdx = {};
    for (let i = 0; i < arr.length && results.length < count; i++) {
      const p = arr[i];
      // ★ 优先按 AI 返回的 idx（1..count）对齐对应的任务帽，防止某条缺失或乱序时张冠李戴
      let tIdx = -1;
      const rawIdx = p && parseInt(p.idx, 10);
      if (rawIdx >= 1 && rawIdx <= tasks.length && !usedTaskIdx[rawIdx - 1]) {
        tIdx = rawIdx - 1;
      } else {
        for (let k = 0; k < tasks.length; k++) {
          if (!usedTaskIdx[k]) { tIdx = k; break; }
        }
      }
      if (tIdx < 0) { tIdx = Math.min(i, tasks.length - 1); }
      const tk = tasks[tIdx];
      const core = gmAiCleanText(p && p.t);
      if (!core || core.length < 8) { batchBadReason = '太短或为空'; last = core; continue; }
      const bad = gmAiBadPhrase(core);
      const dup = gmAiIsDup(core, tempHist);
      /* ★ v0.80.0（review 指出、已核实）：禁词命中**一律不入池**。
         旧行为：批量（count>1）时根本不重试，只写一句 ev.warn 就照常入池；
         单条重试两次后也一样入池。而开了「自动入池（防剧透）」的用户**看不到正文**，
         盲盒池也不显示 warn → 带病事件会正常被抽中、注进剧情（等于质检白做）。
         新口径：命中禁词 / 重复 → 放进 blocked，由调用方送进草稿区，**不自动入池**。
         单条仍允许先重试一次（整批重写成本低）；批量不重试（重写整批太浪费额度）。 */
      if (bad && attempt < 2 && count === 1) {
        last = core;
        batchBadReason = '出现了「' + bad + '」这种说法';
        continue;
      }
      if (bad || (dup && cfg.useRecentDedup === true)) {
        usedTaskIdx[tIdx] = 1;
        const _why = bad ? ('含「' + bad + '」') : '和最近写过的事件有点重复';
        const badEv = Object.assign(gmAiMakeEvent(tk.pool, p, core, tk), { warn: _why });
        blocked.push({ ev: badEv, pool: tk.pool, why: _why });
        continue;
      }
      usedTaskIdx[tIdx] = 1;
      const ev = gmAiMakeEvent(tk.pool, p, core, tk);
      tempHist.push({ t: core, 桶: tk.pool.池名 || tk.pool.名 });
      results.push({ ev: ev, pool: tk.pool, extraTag: tk.extraTag, seeds: tk.seeds, warn: '' });
    }
    if (!results.length && !blocked.length) {
      lastWhy = batchBadReason || '没有合格的事件条目';
      continue;
    }
    for (let j = 0; j < results.length; j++) {
      try { await gmAiHistoryPush(results[j].ev.t, results[j].pool.池名 || results[j].pool.名, __chatSig); } catch (e) {}
    }
    return {
      ok: true,
      items: results,
      /* ★ v0.80.0：被禁词/重复拦下的条目（**没进池**）——调用方负责送进草稿区让人看一眼。 */
      blocked: blocked,
      ev: results[0] ? results[0].ev : (blocked[0] ? blocked[0].ev : null),
      pool: results[0] ? results[0].pool : (blocked[0] ? blocked[0].pool : null),
      attempts: attempt,
      warn: results[0] ? (results[0].warn || '') : '',
    };
  }
  throw new Error('两次都没写好：' + (lastWhy || '未知原因') + (last ? '（原始返回：' + String(last).slice(0, 100) + '）' : ''));
}

async function gmAiGenerate(opts) {
  const o = Object.assign({}, opts || {}, { count: (opts && opts.count) ? opts.count : 1 });
  return gmAiGenerateBatch(o);
}

/* ── 草稿区（手动生成的先进这里，可改字/入 AI 池/一键收编进正式池）── */
function gmAiDrafts() {
  try {
    const g = gmGlobRead() || {};
    const a = g[GM_AI_DRAFT_KEY];
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}

async function gmAiWriteDrafts(list) {
  const arr = Array.isArray(list) ? list.slice(-GM_AI_DRAFT_CAP) : [];
  try { await gmGlobWrite({ [GM_AI_DRAFT_KEY]: arr }); return true; }
  catch (e) { console.warn('[GM引擎][AI] 写草稿失败：', e); return false; }
}

async function gmAiDraftAdd(ev, poolName, dirName) {
  const list = gmAiDrafts();
  // v0.38.3：pool 存**真正的池名**（如「狗血」），dir 存方向名（如「都市恋爱-狗血」）。
  //   以前只存方向名，收编时当池名用 → 会凭空新建一个「都市恋爱-狗血」池。
  list.push({ id: ev.id, pool: String(poolName || ''), dir: String(dirName || poolName || ''), ts: Date.now(), ev: ev });
  await gmAiWriteDrafts(list);
}

/* v0.38.3：把一条事件直接放进「AI 生成」池（防剧透全自动用） */
async function gmAiAdoptOne(ev) {
  try {
    const db = (typeof gmEventDbEnsure === 'function') ? (await gmEventDbEnsure()) : {};
    await gmAiEnsurePool(db);
    db[GM_AI_POOL] = Array.isArray(db[GM_AI_POOL]) ? db[GM_AI_POOL] : [];
    if (db[GM_AI_POOL].some(function (x) { return x && String(x.t) === String(ev.t); })) { return false; }
    db[GM_AI_POOL].push(ev);
    await gmEvWriteDb(db);
    return true;
  } catch (e) { console.warn('[GM引擎][AI] 直接入池失败：', e); return false; }
}

/* v0.38.3：草稿区「一键全部入池」——把现有草稿全部塞进盲盒池并清空草稿，之后面板不再显示内容 */
async function gmAiAdoptAll() {
  try {
    const list = gmAiDrafts();
    if (!list.length) { gmAiSay('草稿区还是空的。点「写事件」生成几条，这里就会出现'); return 0; }
    const db = (typeof gmEventDbEnsure === 'function') ? (await gmEventDbEnsure()) : {};
    await gmAiEnsurePool(db);
    db[GM_AI_POOL] = Array.isArray(db[GM_AI_POOL]) ? db[GM_AI_POOL] : [];
    let n = 0;
    for (const d of list) {
      const ev = (d && d.ev) ? d.ev : null;
      if (!ev) { continue; }
      if (db[GM_AI_POOL].some(function (x) { return x && String(x.t) === String(ev.t); })) { continue; }
      db[GM_AI_POOL].push(ev);
      n++;
    }
    if(!await gmGlobWrite({[EVENT_DB_KEY]:db,[GM_AI_DRAFT_KEY]:[]}))throw Error('批量入池未保存，请核对草稿');
    console.log('[GM引擎][AI] 草稿全部入池：' + n + ' 条（草稿已清空，防剧透）');
    gmAiSay('已把 ' + n + ' 条草稿放进盲盒池（草稿已清空，不会剧透）');
    if(typeof gmRSession==='undefined'||!gmRSession)gmAiRenderPage();
    return n;
  } catch (e) { console.warn('[GM引擎][AI] 全部入池失败：', e); gmAiSay('入池失败：' + ((e && e.message) || e)); return 0; }
}

async function gmAiDraftDrop(id) {
  const list = gmAiDrafts().filter(function (x) { return x && x.id !== id; });
  await gmAiWriteDrafts(list);
}

async function gmAiEnsurePool(db) {
  let changed = false;
  if (!db[GM_AI_POOL]) { db[GM_AI_POOL] = []; changed = true; }
  try {
    const tags = gmTagDbEnsure();
    if (!tags[GM_AI_TAG]) {
      tags[GM_AI_TAG] = { 定义: GM_AI_TAG_DEF, 类型: '事件' };
      await gmTagWriteDb(tags);
    }
  } catch (e) {}
  try {
    const g = gmGlobRead() || {};
    const tm = Object.assign({}, g['gm_pool_tail'] || {});
    if (tm[GM_AI_POOL] !== '无') { tm[GM_AI_POOL] = '无'; await gmGlobWrite({ 'gm_pool_tail': tm }); }
  } catch (e) {}
  return changed;
}

async function gmAiDraftToPool(id, targetPoolName) {
  const list = gmAiDrafts();
  const i = list.findIndex(function (x) { return x && x.id === id; });
  if (i < 0) { return false; }
  const d = list[i];
  const dest = targetPoolName || GM_AI_POOL;
  try {
    const db = (typeof gmEventDbEnsure === 'function') ? (await gmEventDbEnsure()) : {};
    await gmAiEnsurePool(db);
    db[dest] = Array.isArray(db[dest]) ? db[dest] : [];
    const ev = Object.assign({}, d.ev);
    if (dest !== GM_AI_POOL && Array.isArray(ev.tags)) {
      // 收编进正式池时保留 AI生成 标记方便溯源，也可正常参与该正式池抽签
    }
    db[dest].push(ev);
    list.splice(i, 1);
    if(!await gmGlobWrite({[EVENT_DB_KEY]:db,[GM_AI_DRAFT_KEY]:list}))return false;
    return dest;
  } catch (e) {
    console.warn('[GM引擎][AI] 入池失败：', e);
    return false;
  }
}

/* 找一条事件该归哪个正式池（v0.75.0 重写）
   顺序：
     ① ev.sourcePool —— AI 写手创建事件时记下的真实出处（最可靠）
     ② hintPool（草稿里存的真池名 / 列表按钮传进来的池名）
     ③ 事件 来源 里的「AI生成·<池>[·<子风味>]」—— 池名里本身可能带「·」，
        所以用「最长前缀匹配真实池名」，不能按 · 切
     ④ 兜底：日常互动 → 第一个存在的池
   为什么删掉「尾巴反查」：尾巴标签已退役、事件也不再带 ev.tail，那段是死逻辑；
     而它排在来源之前，导致带子风味的事件（来源 = AI生成·裂缝·相爱相杀）匹配不上 → 掉进「日常互动」。 */
function gmAiGuessSourcePool(ev, hintPool) {
  let db = {};
  try { const g = gmGlobRead() || {}; db = g['gm_event_db'] || {}; } catch (e) {}
  const pools = Object.keys(db).filter(function (n) { return n && n !== GM_AI_POOL; });
  const exists = function (n) { return !!n && n !== GM_AI_POOL && Array.isArray(db[n]); };

  // ① 事件自己记的出处
  const own = String((ev && ev.sourcePool) || '').trim();
  if (exists(own)) { return own; }

  // ② 传入的池名（真池名）
  if (exists(hintPool)) { return String(hintPool); }

  // ③ 来源：AI生成·<池>·<子风味> → 最长前缀命中真实池
  const m = /^AI生成·(.+)$/.exec(String((ev && ev.来源) || ''));
  if (m) {
    const rest = m[1];
    const hit = pools.filter(function (p) {
      return rest === p || rest.indexOf(p + '·') === 0;
    }).sort(function (a, b) { return b.length - a.length; })[0];
    if (hit) { return hit; }
    if (rest === '争执') { return exists('争执·关系') ? '争执·关系' : (exists('争执·价值观') ? '争执·价值观' : ''); }
  }

  // ④ 兜底
  if (exists('日常互动')) { return '日常互动'; }
  return pools[0] || '日常互动';
}

async function gmAiPromoteFromAiPool(id, destPool) {
  try {
    const db = await gmEventDbEnsure();
    const arr = Array.isArray(db[GM_AI_POOL]) ? db[GM_AI_POOL] : [];
    const idx = arr.findIndex(function (x) { return x && String(x.id) === String(id); });
    if (idx < 0) { return ''; }
    const ev = Object.assign({}, arr[idx]);
    const target = destPool || gmAiGuessSourcePool(ev);
    if(!target||target===GM_AI_POOL||!Array.isArray(db[target]))throw Error('目标池不存在');
    if (!Array.isArray(db[target])) { db[target] = []; }
    if (db[target].some(function (e) { return e && String(e.t) === String(ev.t); })) {
      throw new Error('目标池「' + target + '」里已有相同正文的事件');
    }
    arr.splice(idx, 1);
    db[GM_AI_POOL] = arr;
    db[target].push(ev);
    if(!await gmGlobWrite({[EVENT_DB_KEY]:db}))throw Error('事件移动未保存');
    return target;
  } catch (e) {
    console.warn('[GM引擎][AI] 收编失败：', e);
    throw e;
  }
}

// 草稿编辑弹窗（在「AI写」页直接改草稿的正文、冷却、落地轮数）
function gmAiEditDraftModal(draftId) {
  const doc = gmAiDoc();
  if (!doc) { return; }
  const list = gmAiDrafts();
  const item = list.find(function (x) { return x && String(x.id) === String(draftId); });
  if (!item || !item.ev) { gmAiSay('找不到这条草稿'); return; }
  const ev = item.ev;
  let form = doc.getElementById('gmplug-evform');
  if (!form) {
    form = doc.createElement('div');
    form.id = 'gmplug-evform';
    form.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483401;background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:16px;width:min(92vw,440px);max-height:80vh;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.6)';
    (doc.documentElement || doc.body).appendChild(form);
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(null, form); } } catch (eP) {}
  }
  try { if (typeof gmUiThemeName === 'function') form.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
  form.innerHTML = ''
    + '<h3 style="margin:0 0 10px;color:var(--acc)">编辑草稿（' + gmAiEsc(item.pool || 'AI') + '）</h3>'
    + '<label style="display:block;margin:8px 0 2px;font-size:12px;color:var(--dim)">事件正文</label>'
    + '<textarea id="gmai-de-t" rows="6" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:6px">' + gmAiEsc(ev.t || '') + '</textarea>'
    + '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">'
    + '<label style="font-size:12px;color:var(--dim)">落地轮数 <input id="gmai-de-land" type="number" min="1" max="10" value="' + (Number(ev.land) || 2) + '" style="width:60px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px"></label>'
    + '<label style="font-size:12px;color:var(--dim)">冷却 <input id="gmai-de-cd" type="number" min="1" value="' + (Number(ev.cd) || 30) + '" style="width:65px;background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:4px;padding:3px"></label>'
    + '</div>'
    + '<div style="margin-top:14px;text-align:right">'
    + '<button id="gmai-de-cancel" style="background:#555;color:var(--txt);border:1px solid #666;border-radius:4px;padding:6px 12px;cursor:pointer;margin-right:8px">取消</button>'
    + '<button id="gmai-de-save" style="background:var(--acc);color:var(--onAcc);border:1px solid color-mix(in srgb, var(--acc) 55%, transparent);border-radius:4px;padding:6px 14px;cursor:pointer">保存草稿</button>'
    + '</div>';
  if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(form); } else { form.style.display = 'block'; }
  doc.getElementById('gmai-de-cancel').onclick = function () { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; } };
  doc.getElementById('gmai-de-save').onclick = async function () {
    const t = String((doc.getElementById('gmai-de-t') || {}).value || '').trim();
    if (!t) { gmAiSay('正文不能为空。至少写一句“发生了什么”，再保存'); return; }
    const land = Math.max(1, parseInt((doc.getElementById('gmai-de-land') || {}).value, 10) || 2);
    const cd = Math.max(1, parseInt((doc.getElementById('gmai-de-cd') || {}).value, 10) || 30);
    const all = gmAiDrafts();
    const k = all.findIndex(function (x) { return x && String(x.id) === String(draftId); });
    if (k >= 0 && all[k].ev) {
      all[k].ev.t = t;
      all[k].ev.land = land;
      all[k].ev.cd = cd;
      delete all[k].ev.warn;
      await gmAiWriteDrafts(all);
    }
    if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(form); } else { form.style.display = 'none'; }
    gmAiSay('草稿已修改');
    gmAiRenderPage();
  };
}

/* ── 「AI 生成」池里的条目（用户要求在「AI写」页直接看，不用切到「内容」页）── */
function gmAiPoolEntries() {
  try {
    const db = (gmGlobRead() || {})[EVENT_DB_KEY] || {};
    return Array.isArray(db[GM_AI_POOL]) ? db[GM_AI_POOL] : [];
  } catch (e) { return []; }
}

// 从「AI 生成」池删一条（v0.37.5 前就有的函数；v0.37.5 插代码时被误删过一次，勿再删）
async function gmAiPoolDel(id) {
  try {
    const all = await gmEventDbEnsure();
    const arr = Array.isArray(all[GM_AI_POOL]) ? all[GM_AI_POOL] : [];
    // ★ v0.72.0：用字符串比较。id 有过数字/字符串两种形态（模型写回、导入、旧数据），
    //   严格 !== 会让「数字 id 那条」永远删不掉，而界面又显示删了。
    const next = arr.filter(function (x) { return x && String(x.id) !== String(id); });
    if (next.length === arr.length) { return false; }
    all[GM_AI_POOL] = next;
    await gmEvWriteDb(all);
    return true;
  } catch (e) {
    console.warn('[GM引擎][AI] 删 AI 事件失败：', e);
    return false;
  }
}

/* ══════════ 已用历史区 + 自动写（v0.37.5）══════════
   设计（用户 2026-11-16 拍板）：
   · AI 事件在轮次里**真正落地用掉**后，从「AI 生成」池移出 → 进「已用历史区」。
     移出后它不再占池子、也不再需要 30 轮冷却（本身已经不会再被抽到）。
   · swipe 掉那一页 = 不算用掉（不归档），与既有「swipe 不算用掉」语义一致。
   · 后台补货：MESSAGE_RECEIVED 之后异步跑（**绝不在生成路径上调 API**），
     库存低于阈值才补；暂停所有抽签时不补；同一时间只允许一个补货在跑。 */

const GM_AI_USED_KEY = 'gm_ai_used';
const GM_AI_USED_CAP = 120;

function gmAiUsedList() {
  try {
    const g = gmGlobRead() || {};
    const a = g[GM_AI_USED_KEY];
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}

async function gmAiUsedWrite(list) {
  const arr = Array.isArray(list) ? list.slice(-GM_AI_USED_CAP) : [];
  try { return await gmGlobWrite({ [GM_AI_USED_KEY]: arr }); }
  catch (e) { console.warn('[GM引擎][AI] 写已用历史失败：', e); return false; }
}

// 直接塞进「AI 生成」池（不走草稿区），正文相同则跳过
async function gmAiPushToPool(ev) {
  if (!ev || !ev.t) { return false; }
  try {
    const db = (typeof gmEventDbEnsure === 'function') ? (await gmEventDbEnsure()) : {};
    await gmAiEnsurePool(db);
    db[GM_AI_POOL] = Array.isArray(db[GM_AI_POOL]) ? db[GM_AI_POOL] : [];
    if (db[GM_AI_POOL].some(function (x) { return x && String(x.t) === String(ev.t); })) { return false; }
    db[GM_AI_POOL].push(ev);
    await gmEvWriteDb(db);
    return true;
  } catch (e) {
    console.warn('[GM引擎][AI] 直接入池失败：', e);
    return false;
  }
}

// 把一条已落地用掉的 AI 事件：从池子移出 → 存进已用历史区
async function gmAiArchiveUsedEvent(ev) {
  if (!ev || !ev.id) { return false; }
  try {
    const db = await gmEventDbEnsure();
    const arr = Array.isArray(db[GM_AI_POOL]) ? db[GM_AI_POOL] : [];
    const idx = arr.findIndex(function (x) { return x && String(x.id) === String(ev.id); });
    if (idx < 0) { return false; }              // 不在 AI 池里（可能是手写/正式池事件）
    const gone = Object.assign({}, arr[idx]);
    arr.splice(idx, 1);
    db[GM_AI_POOL] = arr;
    await gmEvWriteDb(db);
    const used = gmAiUsedList();
    used.push(Object.assign({}, gone, { usedAt: Date.now() }));
    await gmAiUsedWrite(used);
    console.log('[GM引擎][AI] 事件已落地 → 移入已用历史区：' + gone.id + '（池里还剩 ' + arr.length + ' 条）');
    return true;
  } catch (e) {
    console.warn('[GM引擎][AI] 归档已用事件失败：', e);
    return false;
  }
}

// 从已用历史区收编回正式池（常驻）
async function gmAiUsedRestore(id, destPool) {
  try {
    const used = gmAiUsedList();
    const i = used.findIndex(function (x) { return x && String(x.id) === String(id); });
    if (i < 0) { return ''; }
    const ev = Object.assign({}, used[i]);
    delete ev.usedAt;
    const target = destPool || gmAiGuessSourcePool(ev) || '日常互动';
    const db = await gmEventDbEnsure();
    if(target===GM_AI_POOL||!Array.isArray(db[target]))throw Error('目标池不存在');
    if (db[target].some(function (x) { return x && String(x.t) === String(ev.t); })) {
      throw new Error('「' + target + '」里已有相同正文的事件');
    }
    db[target].push(ev);
    used.splice(i, 1);
    if(!await gmGlobWrite({[EVENT_DB_KEY]:db,[GM_AI_USED_KEY]:used}))throw Error('恢复未保存，请核对历史');
    return target;
  } catch (e) {
    console.warn('[GM引擎][AI] 从历史区收编失败：', e);
    throw e;
  }
}

async function gmAiUsedDel(id) {
  const used = gmAiUsedList().filter(function (x) { return x && String(x.id) !== String(id); });
  await gmAiUsedWrite(used);
  return true;
}

async function gmAiUsedClear() {
  return gmAiUsedWrite([]);
}

async function gmAiUsedClearAsk() {
  const ok = (typeof gmTagAskConfirm === 'function')
    ? await gmTagAskConfirm('清空「已用历史区」？（只是删掉这些记录，不影响池子和剧情）')
    : await gmDlgConfirm('清空已用历史区？');
  if (!ok) { return; }
  if(!await gmAiUsedClear())return gmAiSay('清空历史失败');
  gmAiSay('已清空历史区');
  gmAiRenderPage();
}

/* ── 自动写配置（存在 cfg.autoWrite，跟着其它 AI 设置一起存）── */
function gmAiAutoCfg() {
  const cfg = gmAiCfg();
  const aw = (cfg.autoWrite && typeof cfg.autoWrite === 'object') ? cfg.autoWrite : {};
  return {
    on: aw.on === true,
    threshold: Math.min(20, Math.max(1, parseInt(aw.threshold, 10) || 3)),
    count: Math.min(5, Math.max(1, parseInt(aw.count, 10) || 3)),
  };
}

// 当前聊天指纹：给「异步补货」用。补货要调其他 API（几十秒），期间用户可能切聊天，
// 写完不核对就会把事件写进换到的新聊天里。
function gmChatSignature() {
  try {
    const c = (typeof SillyTavern !== 'undefined' && SillyTavern && typeof SillyTavern.getContext === 'function')
      ? SillyTavern.getContext() : null;
    if (c && typeof gmRContext==='function') return gmRContext().stamp;
    if (c && c.chatId) { return String(c.chatId); }
  } catch (e) {}
  return '';
}

// 库存补货：条件不满足就静默跳过。force=true 时忽略开关与库存（面板「立即补货」用）
/* ★ v0.70.8：AI 提示词预览的弹窗（和调度台文案预览同一套做法：
   挂 documentElement（body 被主题 transform 时 fixed 会失效）+ 遮罩 + 点遮罩关闭）。 */
function gmAiHidePreviewModal(d) {
  try {
    const box = d.getElementById('gmplug-aiprev');
    const mask = d.getElementById('gmplug-aiprev-mask');
    // ★ v0.72.0：先摘置顶层再藏（常驻节点，不摘会一直以 :popover-open 留在 top layer）
    try { if (typeof gmUiUnpopoverPair === 'function') { gmUiUnpopoverPair(mask, box); } } catch (eU) {}
    if (box) { if (typeof gmUiHideOverlay === 'function') { gmUiHideOverlay(box); } else { box.style.display = 'none'; } }
    if (mask) { mask.style.display = 'none'; }
  } catch (e) {}
}
function gmAiShowPreviewModal(d, text, parts) {
  try {
    const ZD = (typeof GM_Z !== 'undefined' && GM_Z.dlg) ? GM_Z.dlg : 2147483401;
    const ZM = (typeof GM_Z !== 'undefined' && GM_Z.dlgMask) ? GM_Z.dlgMask : 2147483400;
    let mask = d.getElementById('gmplug-aiprev-mask');
    if (!mask) {
      mask = d.createElement('div');
      mask.id = 'gmplug-aiprev-mask';
      mask.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:' + ZM + ';background:rgba(0,0,0,.5);display:none';
      try { if (typeof gmUiStamp === 'function') { gmUiStamp(mask); } } catch (e1) {}
      (d.documentElement || d.body).appendChild(mask);
      /* ★ v0.78.1：点遮罩关闭，但**点弹窗自己不能关**（弹窗成了遮罩的子节点，点击会冒泡上来）。 */
      mask.addEventListener('click', function (ev) { if (ev && ev.target !== mask) { return; } gmAiHidePreviewModal(d); });
    }
    let box = d.getElementById('gmplug-aiprev');
    if (!box) {
      box = d.createElement('div');
      box.id = 'gmplug-aiprev';
      box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:' + ZD + ';'
        + 'background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:12px;padding:14px;'
        + 'width:min(94vw,760px);max-height:84vh;display:flex;flex-direction:column;box-shadow:0 12px 36px rgba(0,0,0,.6)';
      try { box.setAttribute('data-theme', (typeof gmUiThemeName === 'function') ? gmUiThemeName() : 'night'); } catch (e2) {}
      try { if (typeof gmUiStamp === 'function') { gmUiStamp(box); } } catch (e3) {}
      /* ★ v0.78.1（review 指出）：弹窗必须是**遮罩的子节点**，否则遮罩挡不住底下主面板。
         原来两者是兄弟（都挂 documentElement）→ 只有 box 进 Top Layer，遮罩留普通层；
         而 Top Layer 无视 z-index，主面板也在 Top Layer 时遮罩就跑到它下面了。 */
      mask.appendChild(box);
    } else if (box.parentNode !== mask) {
      try { mask.appendChild(box); } catch (e4) {}   // 老版本的兄弟结构 → 收回遮罩里
    }
    /* ★ v0.78.2（用户 2026-11-24 要求）：这次发给写手大概多少 token。
       parts 由调用处按 system / user 分开传 —— 只给一个总数的话看不出是哪一段变胖了。 */
    let _tokLine = '';
    try {
      if (Array.isArray(parts) && parts.length && typeof gmTokenLineHtml === 'function') {
        _tokLine = gmTokenLineHtml(parts);
      }
    } catch (eTok) {}
    box.innerHTML = '<div style="font-weight:700;margin-bottom:4px">预览最终提示词</div>'
      + _tokLine
      + '<div style="font-size:10.5px;color:var(--dim);margin-bottom:8px">这是真正会发给写手的报文；改完文案可以立刻在这里看效果（不发请求、不花钱）。</div>'
      + '<textarea readonly style="flex:1 1 auto;min-height:320px;width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);'
      + 'border:1px solid var(--line);border-radius:8px;padding:9px;font-size:11.5px;line-height:1.55;font-family:ui-monospace,Consolas,monospace">'
      + gmAiEsc(text) + '</textarea>'
      + '<div style="text-align:right;margin-top:10px">'
      + '<button id="gmplug-aiprev-close" class="draw" style="flex:0 0 auto">关闭</button></div>';
    box.style.display = 'flex';
    mask.style.display = 'block';
    // ★ v0.71.9：手机上贴边全宽 + 送进置顶层（否则 html 有 transform 时会跑到面板后面）
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(mask, box); } } catch (eP) {}
    const cb = d.getElementById('gmplug-aiprev-close');
    if (cb) { cb.onclick = function () { gmAiHidePreviewModal(d); }; }
  } catch (e) { console.warn('[GM引擎][AI] 打开预览弹窗失败：', e); }
}

async function gmAiAutoRefill(opts) {
  opts = opts || {};
  try {
    // ★ v0.69.8：总开关关着就别补货。
    //   补货 = 调其他 API = 花用户的钱；用户关掉引擎的意思就是"我不玩了"，
    //   这时候还偷偷补货是最不能接受的一种"静默行为"。
    //   放在函数内部而不是只放调用点：以后新增调用点也不会绕过。
    try {
      const gOff = gmGlobRead() || {};
      if (gOff['gm_engine_off'] === true && opts.force !== true) { return { skipped: 'engine-off' }; }
    } catch (e0) {}
    const aw = gmAiAutoCfg();
    if (aw.on !== true && opts.force !== true) { return { skipped: 'off' }; }
    if (gmGlobRead().gm_refill_halt && opts.force !== true) return {skipped:'halted'};
    if (globalThis.__gmAiRefilling === true) { return { skipped: 'busy' }; }
    // 暂停全部抽签时不补货（用户正在打关键剧情）
    try {
      const tree = gmRead() || {};
      if (tree.事件调度 && tree.事件调度.暂停 === true) { return { skipped: 'paused' }; }
    } catch (e) {}
    /* ★ v0.75.0：库存只算「现在真能用」的事件 —— 与尝鲜的可用性口径一致。
       以前按 AI 池总条数算：一批已停用题材写的旧事件会让 stock 永远 ≥ 阈值 →
       再也不给在用的题材补货，而那些事件尝鲜又抽不到（被「我的故事」过滤）→ 干等。
       口径：myPools 为数组时，事件 sourcePool 必须在名单里；null（从没挑过）= 都算。 */
    let _myPools = null;
    try { if (typeof gmMyPoolFilter === 'function') { _myPools = gmMyPoolFilter(); } } catch (eM) {}
    const stock = gmAiPoolEntries().filter(function (e) {
      if (!_myPools) { return true; }
      const src = String((e && e.sourcePool) || '');
      return !!src && _myPools.indexOf(src) >= 0;
    }).length;
    if (aw.on === true && opts.force !== true && stock >= aw.threshold) {
      return { skipped: 'enough', stock: stock };
    }
    const n = opts.force === true ? (opts.count || 1) : aw.count;
    const sig0 = gmChatSignature();
    globalThis.__gmAiRefilling = true;
    console.log('[GM引擎][AI] 自动补货开始：库存 ' + stock + ' 条，本次写 ' + n + ' 条');
    try {
      const r = await gmAiGenerateBatch({ count: n });
      const items = (r && r.items) || [];
      /* ★ v0.80.0：被禁词拦下的条目不会出现在 items 里（不入池），这里只做可见性日志。 */
      const _nb = (r && Array.isArray(r.blocked)) ? r.blocked.length : 0;
      if (_nb) { console.log('[GM引擎][AI] 补货：' + _nb + ' 条含禁用词/重复 → 未入池（按设计丢弃）'); }
      // ★ 2026-11-21：调 API 期间可能切了聊天 —— 写入前核对，变了就放弃（否则写进别的聊天）
      if (sig0 && gmChatSignature() !== sig0) {
        console.log('[GM引擎][AI] 补货期间聊天已切换 → 放弃本次写入（结果丢弃，避免污染另一个聊天）');
        return { skipped: 'chat-changed' };
      }
      let added = 0;
      for (let i = 0; i < items.length; i++) {
        if (await gmAiPushToPool(items[i].ev)) { added++; }
      }
      try { if (globalThis.__gmUiTab === 2 && typeof gmAiRenderPage === 'function') { gmAiRenderPage(); } } catch (e) {}
      // v0.63.2：记一笔「上次补货」，让自动化那张卡能显示它真的在干活（用户看不到定时器，只能看这个）
      try {
        await gmAiSaveCfg({ lastRefill: { ts: Date.now(), added: added, stock: gmAiPoolEntries().length } });
      } catch (e) {}
      console.log('[GM引擎][AI] 自动补货完成：+ ' + added + ' 条（库存 ' + gmAiPoolEntries().length + ' 条）');
      if (opts.silent !== true) { gmAiSay('后台补货完成：+ ' + added + ' 条（库存 ' + gmAiPoolEntries().length + ' 条）'); }
      const usable=gmAiPoolEntries().filter(e=>!_myPools||_myPools.includes(e.sourcePool)).length;
      if(!added||usable<=stock) await gmGlobWrite({gm_refill_halt:'上次补货没有可入池的事件，请检查屏蔽与来源池'});
      if(typeof gmRSession!=='undefined')gmRSession?.refreshStock?.();
      return { ok: true, added: added, stock: gmAiPoolEntries().length };
    } finally {
      globalThis.__gmAiRefilling = false;
    }
  } catch (e) {
    globalThis.__gmAiRefilling = false;
    await gmGlobWrite({gm_refill_halt:'自动补货失败，请检查连接后恢复'});
    if(typeof gmRSession!=='undefined')gmRSession?.refreshStock?.();
    console.warn('[GM引擎][AI] 自动补货失败（静默，不影响正文）：', e);
    return { skipped: 'error', message: String((e && e.message) || e) };
  }
}

/* ── UI ── */
function gmAiDoc() {
  try {
    if (typeof gmEvGetDoc === 'function') { const d = gmEvGetDoc(); if (d) { return d; } }
  } catch (e) {}
  try { if (typeof window !== 'undefined' && window.parent && window.parent.document) { return window.parent.document; } } catch (e) {}
  return null;
}

function gmAiEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function gmAiSay(txt) {
  try { if (typeof gmUiStatus === 'function') { gmUiStatus(txt); } } catch (e) {}
}

/* ── 「AI写」页交互：池开关 / 风味文案 / 提示词预设（v0.37.2，v0.73.0 改为按池开关）── */
/* ★ v0.73.0：这两个按钮的语义从「启用/关闭写作方向」变成「让 AI 写 / 不写某个池」。
   为什么改：方向已并进池，池才是唯一实体。用池设置里的 开启 字段表达，
   这样「AI写」页的开关和「内容」页「池设置」里的勾选是**同一个开关**，不会两处打架。 */
async function gmAiDirChipAdd(sel) {
  const name = String((sel && sel.value) || '').trim();
  if (!name) { return; }
  if (typeof gmPoolWriterSet !== 'function') { return; }
  await gmPoolWriterSet(name, { 开启: true });
  gmAiSay('已允许 AI 写这个池：「' + name + '」');
  gmAiRenderPage();
}

async function gmAiDirChipRemove(name) {
  if (typeof gmPoolWriterSet !== 'function') { return; }
  await gmPoolWriterSet(String(name || ''), { 开启: false });
  gmAiSay('已停止让 AI 写「' + name + '」（池本身照常参与抽签）');
  gmAiRenderPage();
}

// 改权重时即时重算右侧百分比（不落盘，落盘在 onchange/保存时）
function gmAiDirRecalcPct() {
  try {
    const doc = gmAiDoc();
    if (!doc) { return; }
    const els = doc.querySelectorAll('.gmai-dw');
    let tot = 0;
    const vals = [];
    for (let i = 0; i < els.length; i++) {
      let w = parseInt(els[i].value, 10);
      if (isNaN(w) || w < 0) { w = 0; }
      vals.push([els[i].getAttribute('data-dir'), w]);
      tot += w;
    }
    for (let i = 0; i < vals.length; i++) {
      const pc = doc.querySelector('.pc[data-pct="' + vals[i][0] + '"]');
      if (pc) { pc.textContent = (tot > 0) ? ('≈' + (vals[i][1] / tot * 100).toFixed(1) + '%') : '—'; }
    }
  } catch (e) {}
}

// 风味文案：离开输入框即存（空 = 回内置默认）
async function gmAiToneSave(el) {
  try {
    const k = String((el && el.getAttribute && el.getAttribute('data-tone')) || '');
    if (!k) { return; }
    const cfg = gmAiCfg();
    const m = Object.assign({}, cfg.toneTexts || {});
    const v = String((el && el.value) || '');
    if (!v.trim() || v === GM_AI_TONE_MODES[k]) { delete m[k]; }
    else { m[k] = v; }
    await gmAiSaveCfg({ toneTexts: m });
    gmAiSay(m[k] ? ('' + GM_AI_TONE_LABELS[k] + ' 文案已保存') : ('↺ ' + GM_AI_TONE_LABELS[k] + ' 已回到内置默认'));
  } catch (e) { console.warn('[GM引擎][AI] 保存风味文案失败：', e); }
}

async function gmAiToneRestore() {
  const ok = (typeof gmTagAskConfirm === 'function')
    ? await gmTagAskConfirm('把全部叙事风味文案恢复成内置默认？（四档内置文案会回来，自定义那栏不动）')
    : true;
  if (!ok) { return; }
  await gmAiSaveCfg({ toneTexts: {} });
  gmAiSay('↺ 风味文案已全部恢复内置');
  /* ★ 2026-11-24 修 bug（用户实测）：原来这里调 gmAiRenderPage() —— 那是**「AI写」页**的渲染函数，
     而风味文案在**设置页**，于是点完「恢复内置」整页跳到「AI写」页。
     现在只重画设置页；设置页渲染函数不存在时才退回「AI写」页（老版本兜底）。 */
  if (typeof gmUiRenderSettingsPage === 'function') { gmUiRenderSettingsPage(); }
  else { gmAiRenderPage(); }
}

/* ★ 2026-11-24（用户要求）：内置文案原来只在 placeholder 里 → 看不见全文、也复制不了。
   给每一档一个「填入内置文案」按钮：灌进 textarea 后即可查看 / 复制 / 直接改。
   注意：内容与内置完全相同时 gmAiToneSave 会当作「没自定义」（保持内置状态），所以这一步是安全的。 */
async function gmAiToneFillDef(k) {
  try {
    const key = String(k || '');
    const def = String(GM_AI_TONE_MODES[key] || '');
    if (!def) { gmAiSay('自定义档没有内置文案——它本来就要你自己写'); return; }
    const doc = gmAiDoc();
    const el = doc && doc.querySelector('textarea[data-tone="' + key + '"]');
    if (!el) { gmAiSay('输入框还没显示。先展开“AI 叙事风味文案”这张卡，再点填入'); return; }
    el.value = def;
    await gmAiToneSave(el);
    gmAiSay('⤵ 已填入「' + (GM_AI_TONE_LABELS[key] || key) + '」的内置文案（可直接改或复制）');
  } catch (e) { console.warn('[GM引擎][AI] 填入内置文案失败：', e); }
}

// 提示词预设：存（按分组）/ 载入 / 删
async function gmAiTplSave() {
  try {
    const doc = gmAiDoc();
    if (!doc) { return; }
    const nameEl = doc.getElementById('gmai-tplname');
    const groupEl = doc.getElementById('gmai-tplgroup');
    const name = String((nameEl && nameEl.value) || '').trim();
    const group = String((groupEl && groupEl.value) || '').trim() || '默认分组';
    if (!name) { gmAiSay('存预设需要先起名：在左边输入一个名字，再点保存'); return; }
    const sys = String((doc.getElementById('gmai-psys') || {}).value || '');
    const user = String((doc.getElementById('gmai-puser') || {}).value || '');
    const seedUsage = String((doc.getElementById('gmai-seedusage') || {}).value || '');
    const leapUsage = String((doc.getElementById('gmai-leapusage') || {}).value || '');
    const cfg = gmAiCfg();
    const list = (cfg.promptTemplates || []).filter(function (t) { return t && t.name !== name; });
    list.push({ name: name, group: group, sys: sys, user: user, seedUsage: seedUsage, leapUsage: leapUsage, ts: Date.now() });
    await gmAiSaveCfg({ promptTemplates: list, promptCur: name, promptSys: sys, promptUser: user, seedUsageText: seedUsage, leapUsageText: leapUsage });
    gmAiSay('已存提示词预设「' + name + '」（分组：' + group + '）');
    gmAiRerender();
  } catch (e) { console.warn('[GM引擎][AI] 存提示词预设失败：', e); }
}

async function gmAiTplLoad() {
  try {
    const doc = gmAiDoc();
    if (!doc) { return; }
    const sel = doc.getElementById('gmai-tplsel');
    const name = String((sel && sel.value) || '').trim();
    if (!name) { gmAiSay('先在下拉里选一个预设（现在是空的），再载入'); return; }
    const cfg = gmAiCfg();
    const t = (cfg.promptTemplates || []).find(function (x) { return x && x.name === name; });
    if (!t) { gmAiSay('找不到预设「' + name + '」'); return; }
    const patch = { promptCur: name, promptSys: String(t.sys || ''), promptUser: String(t.user || '') };
    if (t.seedUsage !== undefined) { patch.seedUsageText = String(t.seedUsage || ''); }
    if (t.leapUsage !== undefined) { patch.leapUsageText = String(t.leapUsage || ''); }
    await gmAiSaveCfg(patch);
    gmAiSay('已载入预设「' + name + '」（' + (t.group || '默认分组') + '）');
    gmAiRerender();
  } catch (e) { console.warn('[GM引擎][AI] 载入提示词预设失败：', e); }
}

async function gmAiTplDel() {
  try {
    const doc = gmAiDoc();
    if (!doc) { return; }
    const sel = doc.getElementById('gmai-tplsel');
    const name = String((sel && sel.value) || '').trim();
    if (!name) { gmAiSay('先在下拉里选要删的那个预设'); return; }
    const ok = (typeof gmTagAskConfirm === 'function') ? await gmTagAskConfirm('删掉提示词预设「' + name + '」？（当前正在用的正文不受影响）') : true;
    if (!ok) { return; }
    const cfg = gmAiCfg();
    const list = (cfg.promptTemplates || []).filter(function (t) { return t && t.name !== name; });
    await gmAiSaveCfg({ promptTemplates: list, promptCur: (cfg.promptCur === name ? '' : cfg.promptCur) });
    gmAiSay('已删除预设「' + name + '」');
    gmAiRerender();
  } catch (e) { console.warn('[GM引擎][AI] 删提示词预设失败：', e); }
}

/* ══════════ v0.62.0 · AI 写事件：连接 / 提示词（搬到设置页）══════════
   原来「AI写」页是「连接 + 口味 + 提示词 + 操作」一锅端。现在拆成两处：
   · 「AI写」页（操作页）：生成来源 / API 预设快切 / 口味 / 作者偏好 / 条数 / 写事件 / 草稿 / 池 / 历史
   · 设置 → AI 写事件：完整连接（地址/模型/密钥/预设增删/获取模型/测试/温度/超时）+ 提示词全套
   两块共用同一批 id，绑定共用 gmAiBind（元素不存在就跳过）—— 不重复实现。
   搬家三件套：渲染位置 / 刷新目标（gmAiRerender）/ 状态存处（gmAiReadForm 全部加存在性守卫）。 */

function gmAiPresetOptions(cfg) {
  let o = '<option value="">（手填 / 未选预设）</option>';
  (cfg.presets || []).forEach(function (p) {
    o += '<option value="' + gmAiEsc(p.name) + '"' + (cfg.presetCur === p.name ? ' selected' : '') + '>'
      + gmAiEsc(p.name) + '（' + gmAiEsc(p.model || '未填模型') + '）</option>';
  });
  return o;
}

// 「AI写」页：只切换显示当前预设，不在这里编辑（用户要求保留这个窗口）
/* ── v0.64.0 写作偏好预设：把「写作口味」打包成多套，可存/载入/删 ──
   收进来的字段 = 只影响"写手往哪写、写多烈"的东西；**不收** API 连接、提示词、批量条数
   （那些各有自己的预设，混在一起会出现"载入偏好把 API 也悄悄换了"）。 */
const GM_AI_PREF_KEYS = ['toneMode', 'toneTexts', 'userGender', 'userGenderCustom', 'scaleOverride',
  'tagProb', 'gmAuthProb', 'seedPacks', 'leapSeedOn', 'pref', 'dirWeights', 'useDirTags'];

function gmAiPrefSnapshot(cfg) {
  cfg = cfg || gmAiCfg();
  const o = {};
  GM_AI_PREF_KEYS.forEach(function (k) {
    if (cfg[k] === undefined) { return; }
    o[k] = JSON.parse(JSON.stringify(cfg[k]));   // 深拷贝，否则存完再改会连带改掉预设
  });
  return o;
}

function gmAiPrefOptions(cfg) {
  let o = '<option value="">（未选偏好预设）</option>';
  (cfg.prefPresets || []).forEach(function (p) {
    o += '<option value="' + gmAiEsc(p.name) + '"' + (cfg.prefCur === p.name ? ' selected' : '') + '>' + gmAiEsc(p.name) + '</option>';
  });
  return o;
}

// 「AI写」页「写作偏好」折叠里的预设条
function gmAiPrefPresetRowHtml(cfg) {
  const n = (cfg.prefPresets || []).length;
  return '<div class="row aibtn"><span class="lb">偏好预设<i>可存多套</i></span>'
    + '<select class="txt" id="gmai-prefsel">' + gmAiPrefOptions(cfg) + '</select>'
    + '<button class="ghost" id="gmai-prefsave" style="flex:0 0 86px">+ 存偏好</button>'
    + '<button class="ghost" id="gmai-prefdel" style="flex:0 0 42px" title="删除选中的偏好预设">×</button></div>'
    + '<div class="mv" style="margin:2px 0 8px"><button class="ghost" id="gmai-prefload">载入选中的偏好</button></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px">'
    + (n ? ('共 ' + n + ' 套。') : '还没存过。')
    + '一套 = 风味 + {user} 性别 + 尺度 + 标签/GM授权概率 + 种子库勾选 + 作者偏好 + 方向权重；'
    + '<b>不含</b> API 连接与提示词。</div>';
}

async function gmAiPrefSave() {
  try {
    const doc = gmAiDoc();
    if (!doc) { return; }
    const cfg = gmAiCfg();
    // 把"屏幕上当前的改动"一起收进预设（不然刚调的还没保存就存成预设会漏掉）
    const merged = Object.assign({}, cfg, gmAiReadForm(doc));
    const ask = (typeof gmTagAskName === 'function')
      ? await gmTagAskName('给这套写作偏好起个名字（同名会覆盖）：', cfg.prefCur || '我的偏好')
      : String(await gmDlgPrompt('给这套写作偏好起个名字：', cfg.prefCur || '我的偏好') || '').trim();
    const name = String(ask || '').trim();
    if (!name) { return; }
    const list = (cfg.prefPresets || []).filter(function (p) { return p && p.name !== name; });
    list.push({ name: name, ts: Date.now(), snap: gmAiPrefSnapshot(merged) });
    await gmAiSaveCfg({ prefPresets: list, prefCur: name });
    gmAiSay('已存写作偏好预设「' + name + '」');
    gmAiRerender();
  } catch (e) { console.warn('[GM引擎][AI] 存偏好预设失败：', e); }
}

async function gmAiPrefLoad() {
  try {
    const doc = gmAiDoc();
    const sel = doc && doc.getElementById('gmai-prefsel');
    const name = String((sel && sel.value) || '').trim();
    if (!name) { gmAiSay('先在下拉里选一套偏好预设，再执行'); return; }
    const cfg = gmAiCfg();
    const p = (cfg.prefPresets || []).find(function (x) { return x && x.name === name; });
    if (!p) { gmAiSay('找不到预设「' + name + '」'); return; }
    const patch = Object.assign({}, p.snap || {}, { prefCur: name });
    await gmAiSaveCfg(patch);
    gmAiSay('已载入写作偏好「' + name + '」');
    gmAiRerender();
  } catch (e) { console.warn('[GM引擎][AI] 载入偏好预设失败：', e); }
}

async function gmAiPrefDel() {
  try {
    const doc = gmAiDoc();
    const sel = doc && doc.getElementById('gmai-prefsel');
    const name = String((sel && sel.value) || '').trim();
    if (!name) { gmAiSay('先在下拉里选要删的那套偏好预设'); return; }
    const ok = (typeof gmTagAskConfirm === 'function') ? await gmTagAskConfirm('删掉写作偏好预设「' + name + '」？（当前生效的偏好不受影响）') : true;
    if (!ok) { return; }
    const cfg = gmAiCfg();
    const list = (cfg.prefPresets || []).filter(function (p) { return p && p.name !== name; });
    await gmAiSaveCfg({ prefPresets: list, prefCur: (cfg.prefCur === name ? '' : cfg.prefCur) });
    gmAiSay('已删除偏好预设「' + name + '」');
    gmAiRerender();
  } catch (e) { console.warn('[GM引擎][AI] 删偏好预设失败：', e); }
}

function gmAiQuickPresetHtml(cfg) {
  const n = (cfg.presets || []).length;
  return '<div class="row airow"><span class="lb">API 预设<i>快速切换</i></span>'
    + '<select class="txt" id="gmai-quicksel">' + gmAiPresetOptions(cfg) + '</select></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px">'
    + (n ? ('共 ' + n + ' 套。地址 / 模型 / 密钥 / 提示词在 <b>设置 → API 设置 / AI 事件提示词</b> 里改。')
         : '还没存过预设。地址 / 模型 / 密钥 / 提示词在 <b>设置 → API 设置 / AI 事件提示词</b> 里填。')
    + '</div>';
}

// 设置页：完整连接参数
function gmAiApiFieldsHtml() {
  const cfg = gmAiCfg();
  const isExt = cfg.src !== 'local';
  // v0.63.2：生成来源从「AI写」页搬过来（原来和地址/模型劈成两页，改一个看不到另一个）
  const srcRow = '<div class="row"><span class="lb">生成来源<i>用哪条通道写</i></span><span style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">'
    + '<label class="ck"><input type="radio" name="gmai-src" value="external"' + (isExt ? ' checked' : '') + '> 其他 API</label>'
    + '<label class="ck"><input type="radio" name="gmai-src" value="local"' + (isExt ? '' : ' checked') + '> 酒馆当前 API</label>'
    + '</span></div>';
  return srcRow
    + '<div id="gmai-extbox" style="display:' + (isExt ? 'block' : 'none') + '">'
    + '<div class="row aibtn"><span class="lb">API 预设<i>可存多套</i></span>'
    + '<select class="txt" id="gmai-presetsel">' + gmAiPresetOptions(cfg) + '</select>'
    + '<button class="ghost" id="gmai-preset-save" style="flex:0 0 86px">+ 存预设</button>'
    + '<button class="ghost" id="gmai-preset-del" style="flex:0 0 42px" title="删除选中的 API 预设">×</button></div>'
    + '<div class="row airow"><span class="lb">API 地址<i>填到 /v1 为止</i></span><input class="txt" id="gmai-url" value="' + gmAiEsc(cfg.url) + '" placeholder="https://api.deepseek.com/v1"></div>'
    + '<div class="row aibtn"><span class="lb">模型</span><input class="txt" id="gmai-model" value="' + gmAiEsc(cfg.model) + '" placeholder="deepseek-chat"><button class="ghost" id="gmai-models" style="flex:0 0 72px">获取</button></div>'
    + '<select class="txt" id="gmai-modelsel" style="display:none;margin-top:4px"><option value="">（点「获取」后在这里选）</option></select>'
    + '<div class="row aibtn"><span class="lb">密钥<i>' + (cfg.key ? '已保存，留空不改' : '只存在酒馆设置里') + '</i></span><input class="txt" id="gmai-key" type="password" value="" placeholder="' + (cfg.key ? '（已保存）' : 'sk-...') + '"></div>'
    + '<div class="row airow"><span class="lb">温度<i>越高越跳</i></span><input id="gmai-temp" type="number" min="0" max="2" step="0.1" value="' + gmAiEsc(cfg.temp) + '"></div>'
    + '<div class="row airow"><span class="lb">超时(秒)<i>等多久算失败</i></span><input id="gmai-timeout" type="number" min="5" max="300" step="5" value="' + gmAiEsc(cfg.timeout) + '"></div>'
    + '<div class="row airow"><span class="lb">输出上限<i>0 = 不传</i></span><input id="gmai-maxtok" type="number" min="0" max="1000000" step="1000" style="width:92px" value="' + gmAiEsc(cfg.maxTokens) + '"></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 6px">思考型模型（Gemini Thinking / R1 等）会把额度花在思考块上：上限太小会「只返回思考、写不出事件」。按次计费时不必替它省，默认 100000。填 <b>0</b> = 不传这个值，由模型按自身默认上限决定。</div>'
    + '<div class="mv"><button class="ghost" id="gmai-save">保存连接与提示词</button><button class="ghost" id="gmai-test">测试连接</button></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px">测试 = <b>真的发一次请求</b>（会真实消耗一次额度，个别接口会拒绝这种空跑）。不点也能用：直接写事件，失败会告诉你原因。</div>'
    + '</div>';
}

// v0.63.0：风味文案编辑器（4 档，含「自定义」）—— 从「AI写」页搬到设置页，放在提示词上面
function gmAiToneEditorHtml() {
  const cfg = gmAiCfg();
  const keys = ['slow', 'drama', 'logic', 'weird', 'custom'];
  const inner = keys.map(function (k) {
    const cur = (cfg.toneTexts && cfg.toneTexts[k]) ? String(cfg.toneTexts[k]) : '';
    const ph = (k === 'custom')
      ? '留空 = 退回「慢热生活流」。写你想要的风格（语气 / 节奏 / 尺度倾向 / 忌讳），选中「自定义风味」时这段会原样发给写手。'
      : ('留空 = 用内置默认。当前内置：' + GM_AI_TONE_MODES[k]);
    return '<div class="note" style="color:var(--dim);font-size:11px;margin:8px 0 2px">' + GM_AI_TONE_LABELS[k]
      + (cur ? '（已自定义）' : (k === 'custom' ? '（未填）' : '（内置默认）')) + '</div>'
      + '<textarea class="gmai-tonetxt" data-tone="' + k + '" rows="3" style="width:100%;box-sizing:border-box;font-size:11.5px"'
      + ' data-gm-change="gmAiToneSave" data-gm-a0="@this"'
      + ' placeholder="' + gmAiEsc(ph) + '">' + gmAiEsc(cur) + '</textarea>'
      + (k === 'custom' ? '' : (
        '<details style="margin:2px 0 8px"><summary style="cursor:pointer;color:var(--dim);font-size:10.5px">查看内置原文 / 填入编辑</summary>'
        + '<div class="note" style="white-space:pre-wrap;font-size:11px;color:var(--txt2);margin:4px 0;padding:6px 8px;border-left:2px solid rgba(255,255,255,.12)">'
        + gmAiEsc(String(GM_AI_TONE_MODES[k] || '')) + '</div>'
        + '<button class="ghost" style="margin:2px 0 4px" data-gm-click="gmAiToneFillDef" data-gm-a0="' + k + '">⤵ 填入这一档（可改可复制）</button>'
        + '</details>'));
  }).join('');
  return '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 4px">'
    + '这四段就是「叙事风味」的原文：选中哪档就发哪段。<b>改完离开输入框即保存</b>，留空 = 回到内置默认。'
    + '<br>想让写手按你自己的口味来 → 在「AI写」页把「叙事风味」选成 <b>自定义风味</b>，再在下面这段里写。</div>'
    + inner
    + '<div class="mv" style="margin-top:6px"><button class="ghost" data-gm-click="gmAiToneRestore">↺ 全部恢复内置文案</button></div>';
}

// 设置页：提示词全套（系统 / 用户模板 / 预设分组 / 种子用法 / 预览）
function gmAiPromptFieldsHtml() {
  const cfg = gmAiCfg();
  const sysState = cfg.promptSys ? '已自定义' : '内置默认';
  const usrState = cfg.promptUser ? '已自定义' : '内置默认';
  const tplList = Array.isArray(cfg.promptTemplates) ? cfg.promptTemplates : [];
  const tplGroups = {};
  tplList.forEach(function (t) {
    const g = String(t.group || '默认分组');
    (tplGroups[g] = tplGroups[g] || []).push(t);
  });
  let tplOpts = '<option value="">（未使用预设 / 手写）</option>';
  Object.keys(tplGroups).forEach(function (g) {
    tplOpts += '<optgroup label="' + gmAiEsc(g) + '">';
    tplGroups[g].forEach(function (t) {
      tplOpts += '<option value="' + gmAiEsc(t.name) + '"' + (cfg.promptCur === t.name ? ' selected' : '') + '>' + gmAiEsc(t.name) + '</option>';
    });
    tplOpts += '</optgroup>';
  });

  return '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 6px">'
    + '状态：系统 <b>' + sysState + '</b> · 用户模板 <b>' + usrState + '</b>'
    + (cfg.promptCur ? (' · 预设 <b>' + gmAiEsc(cfg.promptCur) + '</b>') : '') + '</div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:6px 0">'
    + '留空 = 用内置默认。用户模板可用占位符：'
    + ' <code>{{风味档位}}</code> <code>{{屏蔽雷区}}</code> <code>{{偏好}}</code> <code>{{单次条数}}</code> <code>{{任务列表}}</code> <code>{{最近}}</code> <code>{{重写}}</code>'
    + '</div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 4px">'
    + '<b>预设与分组</b>：给 Claude 和 Gemini 各存一套（比如 Claude 要细致分镜、Gemini 不用那么细），下拉里按分组显示，点「载入」整套切换。</div>'
    + '<div class="row airow"><span class="lb">已存预设</span><select class="txt" id="gmai-tplsel">' + tplOpts + '</select></div>'
    + '<div class="row airow"><span class="lb">分组名<i>如 Claude / Gemini</i></span><input class="txt" id="gmai-tplgroup" placeholder="默认分组"></div>'
    + '<div class="row airow"><span class="lb">预设名</span><input class="txt" id="gmai-tplname" placeholder="例如 claude-细致分镜"></div>'
    + '<div class="mv"><button class="ghost" id="gmai-tplsave">存为预设</button><button class="ghost" id="gmai-tplload">载入</button><button class="ghost" id="gmai-tpldel" title="删除选中的提示词预设">× 删除</button><button class="draw" id="gmai-pview">预览</button></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 6px">预览 = 用当前表单值当场拼一遍发出去的内容（不发请求、不花钱）。</div>'
    + '<div class="row"><span class="lb">系统提示词<i>整段可编辑 · 留空用官方默认</i></span></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 4px">'
    + '留空 = 用内置默认（5W1H 黄金解剖结构 + 倒推擦除法）。逐字改都行；改坏了点「↺ 清空」回到官方。'
    + '</div>'
    + '<textarea id="gmai-psys" rows="12" style="width:100%;box-sizing:border-box;font-family:ui-monospace,Consolas,monospace;font-size:11px" placeholder="（留空 = 用内置默认）">' + gmAiEsc(cfg.promptSys) + '</textarea>'
    + '<div class="row"><span class="lb">用户模板<i>这一次给写手的具体信息</i></span></div>'
    + '<textarea id="gmai-puser" rows="6" style="width:100%;box-sizing:border-box;font-family:ui-monospace,Consolas,monospace;font-size:11px" placeholder="（留空 = 用内置默认）">' + gmAiEsc(cfg.promptUser) + '</textarea>'
    + '<div class="mv"><button class="ghost" id="gmai-pdef">填入默认</button><button class="ghost" id="gmai-preset">↺ 清空（回默认）</button></div>'
    + '<div class="row"><span class="lb">种子用法<i>写在每条任务单里 · 留空用官方默认</i></span></div>'
    + '<textarea id="gmai-seedusage" rows="3" style="width:100%;box-sizing:border-box;font-family:ui-monospace,Consolas,monospace;font-size:11px" placeholder="（留空 = 用内置默认）">' + gmAiEsc(cfg.seedUsageText) + '</textarea>'
    + '<div class="mv"><button class="ghost" id="gmai-seedusage-def">填入默认</button><button class="ghost" id="gmai-seedusage-clr">↺ 清空（回默认）</button></div>'
    + '<div class="row"><span class="lb">跳板词用法<i>共描通感跳板词说明 · 留空用官方默认</i></span></div>'
    + '<textarea id="gmai-leapusage" rows="3" style="width:100%;box-sizing:border-box;font-family:ui-monospace,Consolas,monospace;font-size:11px" placeholder="（留空 = 用内置默认）">' + gmAiEsc(cfg.leapUsageText) + '</textarea>'
    + '<div class="mv"><button class="ghost" id="gmai-leapusage-def">填入默认</button><button class="ghost" id="gmai-leapusage-clr">↺ 清空（回默认）</button></div>'
    + '<label class="ck" style="margin:8px 0 2px"><input type="checkbox" id="gmai-dedup"' + (cfg.useRecentDedup ? ' checked' : '') + '> 提示词附带最近 5 条防撞车（默认关：省输入字数、防 AI 模仿旧句式）</label>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:6px 0 2px">'
    + '<b>哪些最好别动：</b><br>'
    + '· <b>系统提示词</b>：措辞随便改，但<b>别删</b>「输出 JSON 数组」的格式要求、<b>[char]</b> / <b>{{user}}</b> 的写法、字数上限 —— 删了写手会返回解析不了的东西。<br>'
    + '· <b>用户模板</b>：<b>{{任务列表}}</b> <b>{{单次条数}}</b> <b>{{风味档位}}</b> 这些占位符是程序填进去的，删了那一块就是空的；顺序可以调，也可以加你自己的要求。<br>'
    + '· <b>种子用法</b>：随便改。</div>'
    + '<pre id="gmai-pviewbox" style="display:none;white-space:pre-wrap;word-break:break-word;max-height:340px;overflow:auto;background:#141420;border:1px solid var(--line);border-radius:8px;padding:8px;font-size:11px;line-height:1.55;margin-top:6px"></pre>'
    /* ★ v0.70.5（用户报障）：这一整块原来**没有保存按钮** ——
       改完系统/用户提示词，状态行却提示「去点 存设置」，而那个按钮在**上面折起来的 API 设置块**里
       （甚至可能没展开），一切页改动就丢了。
       这里补一个就地保存，和 API 块那个走同一个保存函数（复用绑定，不复制逻辑）。 */
    + '<div class="mv" style="margin-top:10px">'
    + '<button class="draw" id="gmai-save-p" style="flex:0 0 auto">保存提示词</button>'
    + '<span class="note" style="color:var(--dim);font-size:10.5px;align-self:center">就地保存，不用再跑到上面「API 设置」里点</span>'
    + '</div>';
}

// 保存 / 删预设 / 测试 / 存提示词预设之后要重渲染：**回到当前所在页**，
//   否则在设置页操作会去刷「AI写」页（这已经是本项目第三次踩"刷错页"了）。
function gmAiRerender() {
  try {
    if(typeof gmRSession!=='undefined' && gmRSession?.back && gmRSession.renderApi){gmRSession.renderApi();return}
    if (Number(globalThis.__gmUiTab) === 4 && typeof gmUiRenderSettingsPage === 'function') {
      gmUiRenderSettingsPage();
      return;
    }
  } catch (e) {}
  try { gmAiRenderPage(); } catch (e) { console.warn('[GM引擎][AI] 重渲染失败：', e); }
}

function gmAiRenderPage() {
  // v0.41.1：打开「AI写」页时顺手补一次方向定稿迁移（不阻塞渲染）
  try { if (typeof gmAiMigrateDirDefsV3 === 'function') { gmAiMigrateDirDefsV3(); } } catch (e) {}
  const d = gmAiDoc();
  if (!d) { return; }
  const page = d.getElementById('gmplug-page');
  if (!page) { return; }
  const cfg = gmAiCfg();
  const drafts = gmAiDrafts();
  const tree = gmRead() || {};
  const aiEntries = gmAiPoolEntries();
  const usedList = gmAiUsedList();
  const aw = gmAiAutoCfg();
  // ★ v0.94.6：新装/老库都默认「自动入池关」；显式开过的（已有 autoAdopt:true）不在这里重置。
  //   自动补货始终默认关（会消耗 API 额度）。
  try {
    const _g0 = gmGlobRead() || {};
    if (Number(_g0['gm_ai_auto_ver']) < 2) {
      cfg.autoAdopt = false;
      aw.on = false;
      setTimeout(function () {
        try {
          const aw2 = cfg.autoWrite || {};
          Promise.resolve(gmAiSaveCfg({ autoAdopt: false, autoWrite: Object.assign({}, aw2, { on: false }) }))
            .then(function () { return gmGlobWrite({ 'gm_ai_auto_ver': 2 }); })
            .then(function () { console.log('[GM引擎][AI] 已设「自动入池」默认关、「自动补货」默认关（「AI写」页可改）'); })
            .catch(function () {});
        } catch (e) {}
      }, 0);
    }
  } catch (e) {}

  // ★ v0.63.2：「生成来源」也搬去设置页的 API 设置（原来和地址/模型劈在两页，改一个看不到另一个）。
  //   「AI写」页只留预设快切 + 状态显示。

  // ★ 其他 API 多套预设保存/切换（参考柏宝书）
  const quickBox = gmAiQuickPresetHtml(cfg);

  const bCount = cfg.batchCount || 1;
  const batchOpts = [1, 2, 3, 5].map(function (n) {
    return '<option value="' + n + '"' + (bCount === n ? ' selected' : '') + '>' + n + ' 条' + (n > 1 ? '（一次请求批量出，省按次额度）' : '') + '</option>';
  }).join('');

  const toneOpts = [
    ['slow', '慢热生活流（推荐）'],
    ['drama', '戏剧张力流'],
    ['logic', '诡谲悬疑与博弈流'],
    ['weird', '奇想怪谈流'],
    ['custom', '自定义风味（文案在设置页写）'],
  ].map(function (p) {
    return '<option value="' + p[0] + '"' + ((cfg.toneMode || 'slow') === p[0] ? ' selected' : '') + '>' + p[1] + '</option>';
  }).join('');

  // ★ 尺度：按方向自带 / 手动指定 / 交给 AI（第 2 点尺度衔接）
  const scaleOvOpts = [
    ['', '按方向自带（推荐）'],
    ['低', '强制 低·微澜与插曲（1 轮）'],
    ['中', '强制 中·位移与揭露（2 轮）'],
    ['高', '强制 高·越界与破局（3 轮）'],
    ['ai', '由写手 AI 按事件自评'],
  ].map(function (p) {
    return '<option value="' + p[0] + '"' + (String(cfg.scaleOverride || '') === p[0] ? ' selected' : '') + '>' + p[1] + '</option>';
  }).join('');

  const genRow = '<div class="row airow"><span class="lb">叙事风味<i>决定事件的路子</i></span><select class="txt" id="gmai-tone">' + toneOpts + '</select></div>'
    + '<div class="row airow"><span class="lb">{{user}} 性别<i>影响生理/外观描述</i></span><select class="txt" id="gmai-gender">'
    + '<option value="none"' + (cfg.userGender === 'none' ? ' selected' : '') + '>不指定（全性别通用）</option>'
    + '<option value="female"' + (cfg.userGender === 'female' ? ' selected' : '') + '>女</option>'
    + '<option value="male"' + (cfg.userGender === 'male' ? ' selected' : '') + '>男</option>'
    + '<option value="custom"' + (cfg.userGender === 'custom' ? ' selected' : '') + '>自定义（自己写）</option>'
    + '</select></div>'
    + '<div id="gmai-genderbox" style="display:' + (cfg.userGender === 'custom' ? 'block' : 'none') + '">'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0">自己写一段 {{user}} 的设定（性别/体型/称谓等），会原样发给写手。</div>'
    + '<textarea id="gmai-gendertxt" rows="2" style="width:100%;box-sizing:border-box;font-size:11.5px" placeholder="例如：{{user}} 为男性，二十出头，体型偏瘦，习惯被叫名字不叫姓。">' + gmAiEsc(cfg.userGenderCustom) + '</textarea>'
    + '</div>'
    + '<div class="row airow"><span class="lb">尺度<i>这次写多大动静</i></span><select class="txt" id="gmai-scaleov">' + scaleOvOpts + '</select></div>'
    + '<div class="row airow"><span class="lb">题材/元素标签概率<i>%抽1个未屏蔽的</i></span><input id="gmai-tagprob" type="number" min="0" max="100" step="10" value="' + gmAiEsc(cfg.tagProb) + '"></div>'
    + '<div class="row airow"><span class="lb">GM授权概率<i>%允许动玩家处境</i></span><input id="gmai-gmauthprob" type="number" min="0" max="100" step="5" value="' + gmAiEsc(cfg.gmAuthProb) + '"></div>'
    + '<div class="row airow" style="align-items:flex-start"><span class="lb">发牌种子库<i>勾选=参与抽牌</i></span><div style="display:flex;flex-wrap:wrap;gap:2px 10px">'
    + GM_AI_SEED_PACK_KEYS.map(function (k) {
        const on = !!(cfg.seedPacks && cfg.seedPacks[k]);
        return '<label class="ck" style="margin:0;font-size:11.5px"><input type="checkbox" data-seedck2="' + k + '"' + (on ? ' checked' : '') + ' data-gm-change="gmAiSeedPackToggle2">' + k + '</label>';
      }).join('')
    + '</div></div>'
    + '<div class="row airow" style="align-items:center"><span class="lb">发散跳板词<i>每条独立必抽 1 个</i></span>'
    + '<label class="ck" style="margin:0;font-size:11.5px"><input type="checkbox" id="gmai-leapon"' + (cfg.leapSeedOn !== false ? ' checked' : '') + ' data-gm-change="gmAiLeapSeedToggle2" data-gm-a0="@this"> 启用共描通感跳板词（点亮脑洞，不入正文）</label></div>';

  /* ★ v0.73.0：这一段从「写作方向胶囊」改成「哪些池允许 AI 写」。
     权重不在这里调（第一页才是唯一权重来源），这里只显示它、并说明占比。
     好处：同一个开关在「内容」页池设置里也有（勾选框），两处永远一致。 */
  /* ★ v0.75.1：这里必须是**同步**读事件库。
     gmEventDbEnsure() 是 async，不 await 拿到的是 Promise → Object.keys 为空 →
     用户自建池在「让 AI 写哪些池」里全部隐身、条数也全是 0。 */
  const _wdb = (function () {
    try {
      const _g = gmGlobRead() || {};
      if (_g[EVENT_DB_KEY] && typeof _g[EVENT_DB_KEY] === 'object') { return _g[EVENT_DB_KEY]; }
    } catch (e0) {}
    return (typeof EVENT_DB !== 'undefined' && EVENT_DB) ? EVENT_DB : {};
  })();
  const _wtree = (typeof gmRead === 'function') ? (gmRead() || {}) : {};
  const poolList = (typeof gmAiPoolList === 'function') ? gmAiPoolList(_wdb, _wtree) : [];
  const writerOnPools = [];
  const writerOffPools = [];
  poolList.forEach(function (p) {
    const on = (typeof gmPoolWriterOn === 'function') ? gmPoolWriterOn(p.名) : true;
    (on ? writerOnPools : writerOffPools).push(p);
  });
  const dirTotalW = writerOnPools.reduce(function (s, d) { return s + (Number(d.w) || 0); }, 0);
  const dirList = poolList;          // 兼容后面按 dirList 取「强制指定」下拉
  const enabledDirs = writerOnPools;

  let dirChips = '';
  writerOnPools.forEach(function (d) {
    const fl = (typeof gmPoolFlavorList === 'function') ? gmPoolFlavorList(d.名) : [];
    dirChips += '<span class="tagchip">' + gmAiEsc(d.名)
      + (fl.length ? ('<i style="font-style:normal;color:var(--dim);margin-left:3px">' + fl.length + '味</i>') : '')
      + '<b title="停止让 AI 写这个池" data-gm-click="gmAiDirChipRemove" data-gm-a0="' + gmAiDirJs(d.名) + '">×</b></span>';
  });
  if (!writerOnPools.length) {
    dirChips = '<span class="note" style="color:var(--warn)">（一个池都没开：从右边下拉里选一个，否则 AI 写事件无处可写）</span>';
  }
  let dirAddOpts = '<option value="">+ 允许 AI 写某个池…</option>';
  writerOffPools.forEach(function (d) {
    dirAddOpts += '<option value="' + gmAiEsc(d.名) + '">' + gmAiEsc(d.名) + '</option>';
  });
  if (!writerOffPools.length) { dirAddOpts = '<option value="">（所有池都已允许）</option>'; }

  /* ★ v0.73.0：这一块改成「当前权重（只读）」，并**把权重 0 的池也列出来**并明确后果 ——
     用户问的正是这个：「权重 0 是不是选了会写但不会抽」。答案是：会写、也抽不到，
     写了就是白花 token，所以权重 0 的池不建议开着让 AI 写。 */
  /* ★ v0.73.3（用户要求）：这一块只是「看一眼」，所以排成**双列紧凑**：
       · 上面：有写作机会的池（按权重从高到低，双列，池名 + 百分比）
       · 一条分割线，下面：权重 0 的池**只列名字**（一句话），不再每行都写「不写也不抽」
     旧版把「权重 0 · 不写也不抽」写在每一行右侧 → 换行后整片格式都乱。 */
  let dirWeights = '';
  const _wOn = writerOnPools.filter(function (d) { return (Number(d.w) || 0) > 0; })
    .sort(function (a, b) { return (Number(b.w) || 0) - (Number(a.w) || 0); });
  const _wOff = writerOnPools.filter(function (d) { return !(Number(d.w) > 0); });
  if (_wOn.length) {
    dirWeights += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 16px;font-size:11px">';
    _wOn.forEach(function (d) {
      const pct = (dirTotalW > 0) ? (Number(d.w) / dirTotalW * 100) : 0;
      dirWeights += '<div style="display:flex;justify-content:space-between;gap:6px;min-width:0">'
        + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + gmAiEsc(d.名) + '</span>'
        + '<span style="color:var(--dim);flex:0 0 auto">' + pct.toFixed(1) + '%</span></div>';
    });
    dirWeights += '</div>';
  }
  if (_wOff.length) {
    dirWeights += '<div style="border-top:1px solid var(--line);margin:8px 0 5px"></div>'
      + '<div style="font-size:10.5px;line-height:1.65;color:var(--dim)">'
      + '<b>权重 0：不写也不抽</b> — ' + _wOff.map(function (d) { return gmAiEsc(d.名); }).join(' · ') + '</div>';
  }
  if (!writerOnPools.length) { dirWeights = '<div class="note" style="color:var(--dim)">（先在上面开一个池，才会出现权重）</div>'; }

  const dirBox = '<div class="card" style="margin:8px 0;background:rgba(255,255,255,.02)">'
    + '<div class="ct" style="font-size:13px">让 AI 写哪些池<span class="note">已开 ' + writerOnPools.length + ' / ' + poolList.length + ' 个 · 权重仍以第一页为准</span></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 6px">用下拉把池加进来；点 × 移出。'
    + '每个池的<b>写作方向 / 演出基调 / 子风味</b>在<b>「内容」页池子行「池设置」</b>里改。</div>'
    + '<div class="tagpick">' + dirChips + '</div>'
    + '<select class="txt" style="margin-top:4px;width:100%" data-gm-change="gmAiDirChipAdd" data-gm-a0="@this">' + dirAddOpts + '</select>'
    + '<details open style="margin-top:6px"><summary style="cursor:pointer;color:var(--dim);font-size:11.5px">AI 写作分配（只读）</summary>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:4px 0 6px">'
    + '百分比 = 该池权重 ÷ 所有可写池权重之和，也就是 AI 下次给谁写新事件的概率。'
    + '它和<b>抽签</b>共用同一份权重（改第一页那张表即可，不用调两次）。</div>'
    + '<div id="gmai-dirweights">' + dirWeights + '</div></details></div>';

  // 想强制只写某个方向时的下拉（可选）
  let poolOpts = '<option value="">（按上面勾选的权重随机）</option>';
  dirList.forEach(function (d) {
    poolOpts += '<option value="' + gmAiEsc(d.名) + '">' + gmAiEsc(d.名) + '（权重 ' + d.w + '）</option>';
  });

  const prefBox = '<textarea id="gmai-pref" rows="3" placeholder="作者偏好（写给写手看）：题材/世界观（现代/古风/西幻/修仙）、角色关系阶段、想要轻松还是胃痛等。">' + gmAiEsc(cfg.pref) + '</textarea>';

  // ★ v0.62.0：提示词全部搬到「设置 → 🤖 AI 写事件」（gmAiPromptFieldsHtml）。
  //   「AI写」页不再渲染提示词控件 —— 搬家时一并把刷新目标改成 gmAiRerender。
  const draftHtml = drafts.length
    ? drafts.slice().reverse().map(function (x) {
        const ev = x.ev || {};
        const tagStr = (Array.isArray(ev.tags) && ev.tags.length > 1) ? (' · 标签 ' + gmAiEsc(ev.tags.filter(function (t) { return t !== GM_AI_TAG; }).join('/'))) : '';
        const meta = '[' + gmAiEsc(x.pool || '') + '] 尺度 ' + gmAiEsc(ev.scale || '—') + ' · 落地 ' + gmAiEsc(ev.land || 2) + ' 轮'
          + tagStr + (ev.warn ? ' · ' + gmAiEsc(ev.warn) : '');
        const srcPool = gmAiGuessSourcePool(ev, x.pool);
        const dirName = x.dir || x.pool || String(ev.来源 || '').replace(/^AI生成·/, '');
        return '<div class="evrow gmai-draft"><div class="evtxt">'
          + '<div style="color:var(--dim);font-size:10.5px;margin-bottom:2px">' + meta + '</div>'
          + '<div class="gmai-full">' + gmAiEsc(ev.t || '') + '</div>'
          + '</div>'
          + '<div class="evacts" style="display:flex;gap:4px;flex-wrap:wrap">'
          + '<button class="evbtn" data-gmai-adopt="' + gmAiEsc(x.id) + '" title="放入「AI 生成」池">入AI池</button>'
          + '<button class="evbtn" data-gmai-draftpromote="' + gmAiEsc(x.id) + '" data-pool="' + gmAiEsc(srcPool) + '" title="直接收编进「' + gmAiEsc(srcPool) + '」正式池">收编</button>'
          + '<button class="evbtn" title="编辑草稿" data-gmai-draftedit="' + gmAiEsc(x.id) + '">&#x270E;&#xFE0E;</button>'
          + '<button class="evdel" title="丢弃草稿" data-gmai-drop="' + gmAiEsc(x.id) + '">×</button></div></div>';
      }).join('')
    : '<div class="note" style="color:var(--dim)">还没有草稿。点「写事件」生成几条看看。</div>';

  const hist = gmAiHistory().slice(-3).reverse();
  const histHtml = hist.length
    ? '<div class="note" style="color:var(--dim);font-size:11px;margin-top:6px">最近写过：<br>'
      + hist.map(function (h) { return '· [' + gmAiEsc(h.桶 || '') + '] ' + gmAiEsc(String(h.t || '').slice(0, 46)); }).join('<br>') + '</div>'
    : '';

  /* ★ v0.75.1：「AI 生成」已退出权重抽签与「我的故事」体系（改走尝鲜通道），
     旧的黄字警告会把用户支到「内容」页找一个根本不存在的池子。这里改成尝鲜状态。 */
  let myHint = '';
  try {
    const _f = (typeof gmFreshCfg === 'function') ? gmFreshCfg() : { on: false, pct: 0 };    myHint = '<div class="note" style="color:var(--dim);font-size:10.5px;margin-bottom:4px">'
      + (_f.on
          ? ('本池通过上方「尝鲜比例」抽取：当前 <b>已开启 ' + _f.pct + '%</b>。')
          : '本池通过上方「尝鲜比例」抽取：当前 <b>未开启</b>（抽签不会取这里的事件）。')
      + ' AI 写完的事件先进这个盲盒，抽中后按它自己的题材落地。</div>';
  } catch (e) {}

  // ★ v0.64.0 防剧透：池子里是**还没抽到的事件正文**，默认折起来。
  //   用户原话：沉浸式玩的时候不想管、也别不小心看到；等要看能复用哪些时再展开（那时防剧透需求已经没了）。
  const _poolOpen = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen('ai_pool', false) : false;
  const aiPoolHtml = '<div class="card"><div class="ct foldhead" data-f="ai_pool" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none">'
    + '<span class="ar">' + (_poolOpen ? '▾' : '▸') + '</span>「' + GM_AI_POOL + '」池'
    + '<span class="note">' + aiEntries.length + ' 条 · 点标题展开（会看到没抽到的事件 = 剧透）</span></div>'
    + '<div class="foldbody" data-f="ai_pool" style="display:' + (_poolOpen ? 'block' : 'none') + '">'
    + myHint
    + (aiEntries.length
        ? aiEntries.slice().reverse().map(function (ev) {
            const srcPool = gmAiGuessSourcePool(ev);
            const extraTags = (Array.isArray(ev.tags) ? ev.tags.filter(function (t) { return t !== GM_AI_TAG; }) : []);
            const meta = '尺度 ' + gmAiEsc(ev.scale || '—') + ' · 落地 ' + gmAiEsc(ev.land || 2) + ' 轮'
              + (extraTags.length ? ' · 标签 ' + gmAiEsc(extraTags.join('/')) : '');
            return '<div class="evrow gmai-draft"><div class="evtxt">'
              + '<div style="color:var(--dim);font-size:10.5px;margin-bottom:2px">' + meta + '</div>'
              + '<div class="gmai-full">' + gmAiEsc(ev.t || '') + '</div>'
              + '</div><div class="evacts" style="display:flex;gap:4px;flex-wrap:wrap">'
              + '<button class="evbtn" data-gmai-promote="' + gmAiEsc(ev.id) + '" title="收编进「' + gmAiEsc(srcPool) + '」正式池作为常驻事件">收编</button>'
              + '<button class="evbtn" title="编辑事件" data-gmai-pooledit="' + gmAiEsc(ev.id) + '">&#x270E;&#xFE0E;</button>'
              + '<button class="evdel" title="删除事件" data-gmai-pooldel="' + gmAiEsc(ev.id) + '">×</button></div></div>';
          }).join('')
        : '<div class="note" style="color:var(--dim)">盲盒池还是空的。草稿里点「入AI池」就会到这里。</div>')
    + '</div></div>';

  // ★ 已用历史区（v0.37.5）：AI 事件落地用掉后自动挪到这里
  const usedHtml = usedList.length
    ? usedList.slice().reverse().map(function (ev) {
        const srcPool = gmAiGuessSourcePool(ev);
        const extraTags = (Array.isArray(ev.tags) ? ev.tags.filter(function (t) { return t !== GM_AI_TAG; }) : []);
        const when = ev.usedAt ? new Date(ev.usedAt) : null;
        const whenTxt = when ? (when.getMonth() + 1) + '/' + when.getDate() + ' ' + String(when.getHours()).padStart(2, '0') + ':' + String(when.getMinutes()).padStart(2, '0') : '';
        const meta = (whenTxt ? whenTxt + ' · ' : '') + '尺度 ' + gmAiEsc(ev.scale || '—')
          + (extraTags.length ? ' · 标签 ' + gmAiEsc(extraTags.join('/')) : '');
        return '<div class="evrow gmai-draft" style="opacity:.85"><div class="evtxt">'
          + '<div style="color:var(--dim);font-size:10.5px;margin-bottom:2px">' + meta + '</div>'
          + '<div class="gmai-full">' + gmAiEsc(ev.t || '') + '</div>'
          + '</div><div class="evacts" style="display:flex;gap:4px;flex-wrap:wrap">'
          + '<button class="evbtn" data-gmai-usedrestore="' + gmAiEsc(ev.id) + '" data-pool="' + gmAiEsc(srcPool) + '" title="收编进「' + gmAiEsc(srcPool) + '」正式池，变成常驻可复用事件">收编</button>'
          + '<button class="evdel" title="删除记录" data-gmai-useddel="' + gmAiEsc(ev.id) + '">×</button></div></div>';
      }).join('')
    : '<div class="note" style="color:var(--dim)">（还没有用掉的 AI 事件。事件在剧情里真正落地后会自动挪到这里）</div>';

  // ★ v0.64.0：已用历史区也默认折起（里面也是事件正文，同样是剧透源）
  const _usedOpen = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen('ai_used', false) : false;
  const usedBox = '<div class="card"><div class="ct foldhead" data-f="ai_used" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none">'
    + '<span class="ar">' + (_usedOpen ? '▾' : '▸') + '</span>已用历史区'
    + '<span class="note">' + usedList.length + ' 条 · 点标题展开（看哪些值得收编）</span></div>'
    + '<div class="foldbody" data-f="ai_used" style="display:' + (_usedOpen ? 'block' : 'none') + '">'
    + '<div class="note" style="color:var(--dim);font-size:11px;margin-bottom:6px">'
    + '这些事件<b>已经在本局剧情里落地过</b>，从「' + GM_AI_POOL + '」池挪出来了（所以不会再被抽到、也不占冷却）。'
    + '觉得某条特别好、想以后重复留着用 → 点「收编」放进对应正式池。'
    + '</div>'
    + ((usedList.length) ? ('<div class="mv" style="margin-bottom:6px"><button class="evdel" style="font-size:11px" data-gm-click="gmAiUsedClearAsk">× 清空历史区</button></div>') : '')
    + usedHtml
    + '</div></div>';

  // v0.63.2：「自动化」并进「AI 写事件」卡（用户：少一张卡、少一层边框）。
  //   autoInner 只产出卡内的一段，不再自己套 .card。
  const lastRf = (function () {
    const lr = cfg.lastRefill;
    if (!lr || !lr.ts) { return '还没补过货'; }
    const dt = new Date(lr.ts);
    const hh = ('0' + dt.getHours()).slice(-2);
    const mm = ('0' + dt.getMinutes()).slice(-2);
    return '上次补货 ' + hh + ':' + mm + ' · +' + lr.added + ' 条（库存 ' + lr.stock + '）';
  })();
  const autoInner = '<div class="ct" style="font-size:12.5px;margin:2px 0">自动化<span class="note">写完怎么落池子 / 池子空了怎么办</span>'
    + ((typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('ai_auto_tip') : '') + '</div>'
    + ((typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('ai_auto_tip',
        '<b>自动入池</b>：写完直接进盲盒池，跳过草稿区、不显示内容 —— 你能马上抽到，也不会先把题目看光。<br>'
        + '<b>自动补货</b>：每收到一条新回复，池子低于下限就后台悄悄补几条（异步，不拖慢正文；暂停抽签时不补；开了会持续消耗额度）。') : '')
    + '<label class="ck" style="margin:6px 0"><input type="checkbox" id="gmai-autoadopt"' + ((cfg.autoAdopt === true) ? ' checked' : '') + '> <b>自动入池</b><span class="note" style="color:var(--dim);font-size:10.5px">写完直接进盲盒池防剧透</span></label>'
    + '<label class="ck" style="margin:6px 0"><input type="checkbox" id="gmai-autoon"' + (aw.on ? ' checked' : '') + '> <b>自动补货</b><span class="note" style="color:var(--dim);font-size:10.5px">默认关 · 低于下限后台补</span></label>'
    + ((cfg.src === 'external' && (!cfg.url || !cfg.model))
      ? ('<div class="note" style="color:var(--warn);font-size:10.5px;margin:3px 0 0 22px">'
        + '还没配置其他 API 的地址/模型；现在开自动补货，到补货时会失败。'
        + '可去「设置 → API 设置」填好，或把生成来源切成「酒馆当前 API」。</div>')
      : '')
    + '<div class="row airow"><span class="lb">库存下限<i>少于几条就补</i></span><input id="gmai-autoth" type="number" min="1" max="20" step="1" value="' + aw.threshold + '"></div>'
    + '<div class="row airow"><span class="lb">每次补几条<i>1~5</i></span><input id="gmai-autocnt" type="number" min="1" max="5" step="1" value="' + aw.count + '"></div>'
    // v0.63.0：去掉「⚡ 现在补一次」—— 与「🎲 写事件 + 自动入池」重复；函数一并删除。
    // v0.63.2：改为显示只读状态，让用户看得到定时器真的在干活（它没有 UI，只能看这个）。
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin-top:4px">'
    + (aw.on ? ('· ' + lastRf) : ('· ' + lastRf + ' · 自动补货<b>关着</b>'))
    + '</div>';
  const autoBox = '';

  // ★ v0.63.0：「AI写」页重排（用户要求）
  //   主按钮（条数 + 写事件）放最上面；「生成来源 / API 预设」折进「⚙ API 连接」；
  //   风味 / 性别 / 尺度 / 概率 / 种子 / 偏好 / 方向 / 只写某类 折进「✍️ 写作偏好」。
  const apiOpen = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen('ai_api', false) : false;
  const prefOpen = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen('ai_pref', false) : false;
  const apiNote = (cfg.src === 'local')
    ? '酒馆当前 API'
    : (cfg.url && cfg.model ? ('其他 API · ' + gmAiEsc(cfg.model)) : '还没配置');

  const apiFold = '<div class="ct foldhead" data-f="ai_api" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none;margin-top:10px">'
    + '<span class="ar">' + (apiOpen ? '▾' : '▸') + '</span> API 连接<span class="note">' + apiNote + ' · 点标题展开</span></div>'
    + '<div class="foldbody" data-f="ai_api" style="display:' + (apiOpen ? 'block' : 'none') + '">'
    + quickBox
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin-top:4px">'
    + '生成来源（酒馆当前 API / 其他 API）、地址、模型、密钥、测试连接 → <b>设置 → API 设置</b>。</div>'
    + '</div>';

  const prefTip = ((typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('ai_pref_tip') : '') + '</div>'
    + ((typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('ai_pref_tip',
        '<b>慢热</b>：平实克制、生活质感；<b>戏剧</b>：允许强冲突与公开场面；<b>逻辑</b>：重因果链。<br>'
        + '<b>尺度</b> = 烈度（低/中/高），落地轮数已和尺度解耦，跟「方向 / 池子」走。<br>'
        + '<b>题材/元素概率</b>：从内容页「共通题材与自由元素」随机抽 1 个当命题；<b>GM授权</b>：允许直接改动 {{user}} 的客观处境。<br>'
        + '<b>发牌种子库</b>：每次从勾选的库联合抽 5 张（同名词去重）。所有改动会自动保存生效。') : '');

  const prefFold = '<div class="ct foldhead" data-f="ai_pref" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none;margin-top:10px">'
    + '<span class="ar">' + (prefOpen ? '▾' : '▸') + '</span> 写作偏好<span class="note">风味 / 尺度 / 方向 / 概率 · 改动自动保存</span>'
    + prefTip
    + '<div class="foldbody" data-f="ai_pref" style="display:' + (prefOpen ? 'block' : 'none') + '">'
    + gmAiPrefPresetRowHtml(cfg)
    + genRow
    + '<div class="row"><span class="lb">作者偏好</span></div>' + prefBox
    + dirBox
    // ★ v0.73.2：「只写某类」下拉已删（用户要求）。保留 gmAi-pool 不存在时的空值路径，
    //   下面两处读取点拿到的 want 会是 ''，等于「按权重随机」，逻辑不用改。
    + '<div class="mv" style="margin-top:8px"><button class="ghost" id="gmai-save">保存写作偏好</button></div>'
    + '</div>';

  /* ★ v0.74.0：尝鲜卡放在「AI 写事件」上方（用户要求）——
     它管的是「AI 写出来的东西在你实际玩的时候占多少」，和"写"是同一件事的两端。 */
  page.innerHTML = gmFreshCardHtml()
    + '<div class="card"><div class="ct">AI 写事件<span class="note">外部现写 · 跨界种子发牌 5 张</span>'
      + ((typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('ai_head_tip') : '') + '</div>'
      + ((typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('ai_head_tip',
          '它<b>看不到</b>你的聊天记录、摘要、世界书——这是故意的：只有看不见剧情的手，才写得出"外面发生的事"。') : '')
      + '<div class="mv" style="margin-top:2px;align-items:center;gap:8px">'
      + '<span class="lb" style="margin:0">单次写几条</span>'
      + '<select class="txt" id="gmai-batch" style="flex:0 0 120px">' + batchOpts + '</select>'
      + '<button class="draw" id="gmai-gen" style="flex:1 1 auto">写事件</button>'
      + '</div>'
      + '<div class="note" id="gmai-status" style="color:var(--dim);font-size:11px;margin-top:4px">'
      + (cfg.src === 'local' ? '就绪（酒馆当前 API）' : (cfg.url && cfg.model ? '就绪（其他 API · ' + gmAiEsc(cfg.model) + '）' : '还没配置：去 设置 → API 设置 填地址 / 模型 / 密钥'))
      + '</div>'
      + '<div style="height:1px;background:var(--line);margin:10px 0"></div>'
      + autoInner
      + apiFold + prefFold
    + '</div>'
    + '<div class="card"><div class="ct foldhead" data-gmai-draftfold="1" style="cursor:pointer;user-select:none">'
      + '<span class="ar">' + (globalThis.__gmAiDraftOpen === true ? '▾' : '▸') + '</span>草稿区<span class="note">'
      + drafts.length + ' 条 · 点标题展开（默认折起防剧透）</span></div>'
      + '<div ' + (globalThis.__gmAiDraftOpen === true ? '' : 'style="display:none"') + '>'
      + '<div class="note" style="color:var(--dim);font-size:11px;margin-bottom:4px">点「入AI池」放进盲盒池待抽；觉得特别好想长期留用点「收编」直接进对应正式池；想改字点「编辑」。</div>'
      + draftHtml
      + '</div>'
    + '</div>'
    + aiPoolHtml
    + usedBox
    + autoBox
    + histHtml;

  gmAiBind(d);
}

function gmAiReadForm(d) {
  const v = function (id) { const el = d.getElementById(id); return el ? el.value : undefined; };
  const srcEls = d.querySelectorAll('input[name="gmai-src"]');
  // ★ v0.62.0：控件现在分散在「AI写」页与设置页，读不到的元素**一律不写**。
  //   旧写法 temp:Number(undefined)=NaN、url:String(undefined||'')='' —— 在另一页保存会把这些字段清空。
  const patch = {};
  if (srcEls.length) {
    let src = 'external';
    for (let i = 0; i < srcEls.length; i++) { if (srcEls[i].checked) { src = srcEls[i].value; } }
    patch.src = src;
  }
  const tmpTh = v('gmai-temp');
  if (tmpTh !== undefined && tmpTh !== '') { patch.temp = Number(tmpTh); }
  const tmpTo = v('gmai-timeout');
  if (tmpTo !== undefined && tmpTo !== '') { patch.timeout = Number(tmpTo); }
  const mtEl = v('gmai-maxtok');
  if (mtEl !== undefined && String(mtEl) !== '') {
    const mtv = parseInt(mtEl, 10);
    patch.maxTokens = isFinite(mtv) ? Math.min(1000000, Math.max(0, mtv)) : 100000;
  }
  const prefV = v('gmai-pref');
  if (prefV !== undefined) { patch.pref = String(prefV || ''); }
  const tone = v('gmai-tone');
  if (tone !== undefined) { patch.toneMode = String(tone || 'slow'); }
  // v0.66.1：「混入戏剧冲突」勾选已在 v0.39.0 退役（发牌范围只由 6 大块勾选决定），这里不再读它
  const dedupEl = d.getElementById('gmai-dedup');
  if (dedupEl) { patch.useRecentDedup = dedupEl.checked === true; }
  const genderEl = v('gmai-gender');
  if (genderEl !== undefined) { patch.userGender = String(genderEl || 'none'); }
  const genderTxtEl = v('gmai-gendertxt');
  if (genderTxtEl !== undefined) { patch.userGenderCustom = String(genderTxtEl || ''); }
  // 自动写配置（只有「AI写」页渲染了这些控件时才覆盖，避免其它入口保存时被重置）
  try {
    const awOnEl = d.getElementById('gmai-autoon');
    const awThEl = v('gmai-autoth');
    const awCntEl = v('gmai-autocnt');
    if (awOnEl || awThEl !== undefined || awCntEl !== undefined) {
      const cur = gmAiAutoCfg();
      patch.autoWrite = {
        on: awOnEl ? (awOnEl.checked === true) : cur.on,
        threshold: (awThEl !== undefined && awThEl !== '') ? Math.min(20, Math.max(1, parseInt(awThEl, 10) || 3)) : cur.threshold,
        count: (awCntEl !== undefined && awCntEl !== '') ? Math.min(5, Math.max(1, parseInt(awCntEl, 10) || 3)) : cur.count,
      };
    }
  } catch (e) {}
  const bc = v('gmai-batch'); if (bc !== undefined) { patch.batchCount = Math.min(5, Math.max(1, parseInt(bc, 10) || 1)); }
  const tp = v('gmai-tagprob'); if (tp !== undefined && tp !== '') { patch.tagProb = Math.min(100, Math.max(0, Number(tp))); }
  const gap = v('gmai-gmauthprob'); if (gap !== undefined && gap !== '') { patch.gmAuthProb = Math.min(100, Math.max(0, Number(gap))); }
  const so = v('gmai-scaleov'); if (so !== undefined) { patch.scaleOverride = String(so || ''); }
  // AI 写作方向权重：直接读高级区里的数字（「AI写」页现在是「胶囊 + 权重」结构）
  try {
    const dwEls = d.querySelectorAll('.gmai-dw');
    if (dwEls && dwEls.length) {
      // ★ 2026-11-21 修复：基于现有配置合并，而不是用 {} 整块覆盖。
      //   「AI写」页只渲染「已启用」的方向（w>0），被关掉的不在表单里；
      //   用空对象覆盖会让它们从权重表里消失 → 回退默认权重 → 集体复活。
      const map = Object.assign({}, ((gmAiCfg() || {}).dirWeights || {}));
      for (let i = 0; i < dwEls.length; i++) {
        const name = dwEls[i].getAttribute ? dwEls[i].getAttribute('data-dir') : '';
        if (!name) { continue; }
        let w = parseInt(dwEls[i].value, 10);
        if (isNaN(w)) { w = 0; }
        map[name] = Math.min(100, Math.max(0, w));
      }
      patch.dirWeights = map;
      patch.useDirTags = true;
    }
  } catch (e) {}
  // 连接参数：只有这一页真的渲染了这些输入框才写（v0.62.0 起它们只在设置页）
  const urlV = v('gmai-url');
  if (urlV !== undefined) { patch.url = String(urlV || ''); }
  const modelV = v('gmai-model');
  if (modelV !== undefined) { patch.model = String(modelV || ''); }
  const keyV = v('gmai-key');
  if (keyV !== undefined) {
    const k = String(keyV || '').trim();
    if (k) { patch.key = k; }
  }
  const ps = v('gmai-psys'); if (ps !== undefined) { patch.promptSys = String(ps || ''); }
  const pu = v('gmai-puser'); if (pu !== undefined) { patch.promptUser = String(pu || ''); }
  const su = v('gmai-seedusage'); if (su !== undefined) { patch.seedUsageText = String(su || ''); }
  const lu = v('gmai-leapusage'); if (lu !== undefined) { patch.leapUsageText = String(lu || ''); }
  const loEl = d.getElementById('gmai-leapon');
  if (loEl) { patch.leapSeedOn = (loEl.checked === true); }
  return patch;
}

function gmAiBind(d) {
  const on = function (id, fn) { const el = d.getElementById(id); if (el) { el.onclick = fn; } };
  try {
    const radios = d.querySelectorAll('input[name="gmai-src"]');
    for (let i = 0; i < radios.length; i++) {
      /* ★ v0.97.14：切来源**立即落盘**。
         旧写法只切下面输入区的显隐、不写配置 —— 于是「切到酒馆当前 API → 看着输入框没了
         → 切页/重绘后又读出旧值，变回其他 API」。真正写 cfg.src 的只有「保存连接与提示词」，
         用户根本不知道还得再点一次。 */
      radios[i].onchange = async function () {
        const box = d.getElementById('gmai-extbox');
        const val = (d.querySelector('input[name="gmai-src"]:checked') || {}).value || 'external';
        if (box) { box.style.display = (val === 'local') ? 'none' : ''; }
        let ok = false;
        try { ok = await gmAiSaveCfg({ src: val }); } catch (e) { console.warn('[GM引擎][AI] 保存生成来源失败：', e); }
        gmAiSay(ok
          ? ('生成来源已保存：' + (val === 'local' ? '酒馆当前 API' : '其他 API'))
          : '生成来源没能保存，看控制台（[GM引擎][AI] 保存配置失败）');
      };
    }
  } catch (e) {}

  // ★ 其他 API 多套预设切换 / 保存 / 删除
  try {
    const psel = d.getElementById('gmai-presetsel');
    if (psel) {
      psel.onchange = async function () {
        const name = String(psel.value || '').trim();
        if (!name) { return; }
        const cfg = gmAiCfg();
        const found = (cfg.presets || []).find(function (p) { return p && p.name === name; });
        if (!found) { return; }
        if(!await gmAiSaveCfg({ presetCur: found.name, url: found.url, key: found.key, model: found.model })){this.value=cfg.presetCur||'';return gmAiSay('预设保存失败，请重试');}
        gmAiSay('已切换到 API 预设「' + found.name + '」');
        gmAiRerender();
      };
    }
  } catch (e) {}

  // ★ v0.62.0：「AI写」页的「预设快切」——只切换，编辑在设置页
  try {
    const qsel = d.getElementById('gmai-quicksel');
    if (qsel) {
      qsel.onchange = async function () {
        const name = String(qsel.value || '').trim();
        if (!name) { return; }
        const cfg = gmAiCfg();
        const found = (cfg.presets || []).find(function (p) { return p && p.name === name; });
        if (!found) { return; }
        if(!await gmAiSaveCfg({ presetCur: found.name, url: found.url, key: found.key, model: found.model })){this.value=cfg.presetCur||'';return gmAiSay('预设保存失败，请重试');}
        gmAiSay('已切换到 API 预设「' + found.name + '」');
        gmAiRerender();
      };
    }
  } catch (e) {}

  // ★ v0.64.0：写作偏好预设（存 / 载入 / 删）
  on('gmai-prefsave', gmAiPrefSave);
  on('gmai-prefload', gmAiPrefLoad);
  on('gmai-prefdel', gmAiPrefDel);

  on('gmai-preset-save', async function () {
    const curCfg = gmAiCfg();
    const formVal = gmAiReadForm(d);
    const url = gmAiNormUrl(formVal.url || curCfg.url || '');
    const model = String(formVal.model || curCfg.model || '').trim();
    const key = String(formVal.key || curCfg.key || '').trim();
    if (!url || !model) { gmAiSay('存为预设需要地址和模型：填好这两项再保存'); return; }
    const ask = (typeof gmTagAskName === 'function')
      ? await gmTagAskName('给这套 API 配置起个名字（同名会覆盖）：', curCfg.presetCur || model)
      : String(await gmDlgPrompt('给这套 API 配置起个名字：', curCfg.presetCur || model) || '').trim();
    if (!ask) { return; }
    const list = (curCfg.presets || []).filter(function (p) { return p && p.name !== ask; });
    list.push({ name: ask, url: url, key: key, model: model });
    if(!await gmAiSaveCfg(Object.assign(formVal, { presets: list, presetCur: ask, url: url, key: key, model: model }))){return gmAiSay('预设保存失败，请重试');}
    gmAiSay('已保存 API 预设「' + ask + '」');
    gmAiRerender();
  });

  on('gmai-preset-del', async function () {
    const psel = d.getElementById('gmai-presetsel');
    const name = psel ? String(psel.value || '').trim() : '';
    if (!name) { gmAiSay('先在下拉框选中要删的预设'); return; }
    const curCfg = gmAiCfg();
    const list = (curCfg.presets || []).filter(function (p) { return p && p.name !== name; });
    if(!await gmAiSaveCfg({ presets: list, presetCur: '' })){return gmAiSay('预设保存失败，请重试');}
    gmAiSay('已删除 API 预设「' + name + '」');
    gmAiRerender();
  });

  on('gmai-save', async function () {
    const ok = await gmAiSaveCfg(gmAiReadForm(d));
    // v0.63.1：提示文案要跟着"这一页到底存了什么"走 —— 「AI写」页只存写作偏好，设置页才存连接与提示词
    const onSettings = !!d.getElementById('gmai-psys');
    gmAiSay(ok ? (onSettings ? '已保存（API 设置 + 提示词）' : (d.getElementById('gmai-presetsel')?'连接设置已保存':'写作偏好已保存')) : '保存失败，看控制台');
  });

  // ★ v0.70.5：提示词块里的就地保存（与上面同一个保存函数，避免两套逻辑走偏）
  on('gmai-save-p', async function () {
    if (typeof gmAiReadForm !== 'function' || typeof gmAiSaveCfg !== 'function') { return; }
    const ok = await gmAiSaveCfg(gmAiReadForm(d));
    gmAiSay(ok ? '提示词已保存' : '保存失败，看控制台');
  });

  on('gmai-models', async function () {
    gmAiSay('正在拉模型列表…');
    try {
      const cfg2 = Object.assign(gmAiCfg(), gmAiReadForm(d));
      const list = await gmAiModels(cfg2);
      const sel = d.getElementById('gmai-modelsel');
      if (!sel) { return; }
      sel.innerHTML = '<option value="">（选一个模型）</option>'
        + list.map(function (m) { return '<option value="' + gmAiEsc(m) + '">' + gmAiEsc(m) + '</option>'; }).join('');
      sel.style.display = '';
      sel.onchange = function () {
        const mi = d.getElementById('gmai-model');
        if (mi && sel.value) { mi.value = sel.value; }
      };
      gmAiSay('拿到 ' + list.length + ' 个模型，下拉里选一个');
    } catch (e) {
      gmAiSay('拉模型失败：' + ((e && e.message) || e) + '。可以手动填模型名——有些中转不开放模型列表。');
    }
  });

  on('gmai-pdef', function () {
    const a = d.getElementById('gmai-psys'); if (a) { a.value = GM_AI_DEF_SYS; }
    const b = d.getElementById('gmai-puser'); if (b) { b.value = GM_AI_DEF_USER; }
    gmAiSay('已填入内置默认文，改完点「存设置」');
  });

  on('gmai-preset', function () {
    const a = d.getElementById('gmai-psys'); if (a) { a.value = ''; }
    const b = d.getElementById('gmai-puser'); if (b) { b.value = ''; }
    gmAiSay('已清空 → 回到用内置默认（记得点「存设置」）');
  });

  on('gmai-seedusage-def', function () {
    const e = d.getElementById('gmai-seedusage'); if (e) { e.value = GM_AI_DEF_SEED_USAGE; }
    gmAiSay('已填入种子用法默认文，改完点「存设置」');
  });

  on('gmai-seedusage-clr', function () {
    const e = d.getElementById('gmai-seedusage'); if (e) { e.value = ''; }
    gmAiSay('已清空 → 回到用内置种子用法（记得点「存设置」）');
  });

  on('gmai-leapusage-def', function () {
    const e = d.getElementById('gmai-leapusage'); if (e) { e.value = GM_AI_DEF_LEAP_USAGE; }
    gmAiSay('已填入跳板词用法默认文，改完点「保存提示词」');
  });

  on('gmai-leapusage-clr', function () {
    const e = d.getElementById('gmai-leapusage'); if (e) { e.value = ''; }
    gmAiSay('已清空 → 回到用内置跳板词用法（记得点「保存提示词」）');
  });

  on('gmai-pview', function () {
    try {
      const btn = d.getElementById('gmai-pview');
      const cfg2 = Object.assign(gmAiCfg(), gmAiReadForm(d));
      const tree2 = gmRead() || {};
      const db2 = (gmGlobRead() || {})[EVENT_DB_KEY] || {};
      const sel = d.getElementById('gmai-pool');
      const want = sel ? sel.value : '';
      const count = Math.min(5, Math.max(1, Number(cfg2.batchCount) || 1));
      const leapBatch = gmAiPickLeapSeeds(count, null, cfg2);
      const tasks = [];
      let noPool = false;
      for (let i = 0; i < count; i++) {
        let p = null;
        if (want) {
          try { p = gmAiPickPool(tree2, db2, want); } catch (e) { p = { 名: want }; }
        } else {
          p = gmAiPickPool(tree2, db2, '');
          if (!p) { noPool = true; }   // ★ v0.83.7：池全关/我的故事为空时，真写会报错，预览别假装成功
        }
        const pName = (p && p.名) || '日常互动';
        const st2 = gmAiPoolStyle(pName, p && p.尾部, p && p.__flavor);
        tasks.push({
          pool: p || { 名: pName },
          st: st2,
          extraTag: gmAiPickExtraTag(tree2, cfg2),
          seeds: gmAiPickSeeds(5),
          leapSeed: leapBatch[i] || '',
          gmAuth: gmAiPickGmAuth(tree2, cfg2),
          scale: gmAiResolveTaskScale(st2, cfg2),
        });
      }
      const msgs = gmAiBuildMessages(tasks, cfg2, gmAiHistory(), null, tree2);
      if (btn) { btn.textContent = '预览'; }
      /* ★ v0.70.8（用户 2026-11-23）：改成**真弹窗**。
         原来是把一段 <pre> 塞在「提示词修改」三个框的**下面**（内联展开）——
         熟悉的人知道往下翻，新用户根本找不到（用户原话：第一次的用户不一定能找到在哪里）。
         现在弹出居中窗口 + 遮罩，点遮罩或「关闭」都能走。 */
      /* ★ v0.78.2：按 role 分开算 token（系统 / 用户），弹窗里分开列。 */
      const _tokParts = (msgs || []).map(function (m) {
        const r = String((m && m.role) || '');
        return {
          label: (r === 'system') ? '系统' : (r === 'user' ? '用户' : r),
          text: (m && m.content) || '',
        };
      });
      gmAiShowPreviewModal(d,
        (noPool ? '⚠ 当前没有可写的池（「我的故事」为空，或池设置里把「让 AI 写这个池」全关了）——\n'
          + '下面用的是「日常互动」示例报文；真点「写事件」会报错。\n\n' : '')
        + '※ 预览模拟了这次「抽池子命题 + 抽附加标签 + 场景种子 5 张 + 通感跳板词 1 个」后的真实报文\n\n'
        + msgs.map(function (m) { return '────────── ' + m.role + ' ──────────\n' + m.content; }).join('\n\n'),
        _tokParts);
      gmAiSay('已弹出预览（共 ' + count + ' 条任务，可直接关闭）');
    } catch (e) {
      gmAiSay('预览失败：' + ((e && e.message) || e) + '。检查提示词里的 {{…}} 占位符有没有写错或漏闭合。');
    }
  });

  // ★ {{user}} 性别：选「自定义」才显示文本框 + 自动保存
  try {
    const gsel = d.getElementById('gmai-gender');
    if (gsel) {
      gsel.onchange = async function () {
        const box = d.getElementById('gmai-genderbox');
        if (box) { box.style.display = (gsel.value === 'custom') ? 'block' : 'none'; }
        await gmAiSaveCfg(gmAiReadForm(d));
        gmAiSay('写作偏好已自动保存');
      };
    }
  } catch (e) {}

  // ★ v0.69.0：「AI写」页写作偏好与批量条数改动即自动保存（不用专门点底下的保存按钮）
  try {
    ['gmai-tone', 'gmai-gendertxt', 'gmai-scaleov', 'gmai-tagprob', 'gmai-gmauthprob', 'gmai-pref', 'gmai-batch'].forEach(function (id) {
      const el = d.getElementById(id);
      if (el && !el.onchange) {
        el.onchange = async function () {
          await gmAiSaveCfg(gmAiReadForm(d));
          gmAiSay('写作偏好已自动保存');
        };
      }
    });
  } catch (e) {}

  // ★ 方向权重：改完即时重算百分比，失焦/回车时落盘
  try {
    const dws = d.querySelectorAll('.gmai-dw');
    for (let i = 0; i < dws.length; i++) {
      dws[i].onchange = async function () {
        const name = dws[i].getAttribute('data-dir');
        const w = Math.min(100, Math.max(0, parseInt(dws[i].value, 10) || 0));
        const cfg = gmAiCfg();
        const dw = Object.assign({}, cfg.dirWeights || {});
        dw[name] = w;
        await gmAiSaveCfg({ dirWeights: dw });
        gmAiSay('方向「' + name + '」权重 = ' + w + (w > 0 ? '' : '（已关闭）'));
        if (w <= 0) { gmAiRenderPage(); }
        else { gmAiDirRecalcPct(); }
      };
    }
  } catch (e) {}

  // ★ 提示词预设：存 / 载入 / 删
  on('gmai-tplsave', gmAiTplSave);
  on('gmai-tplload', gmAiTplLoad);
  on('gmai-tpldel', gmAiTplDel);

  on('gmai-test', async function () {
    gmAiSay('测试中…（会真的发一次请求）');
    try {
      const cfg = Object.assign(gmAiCfg(), gmAiReadForm(d));
      /* ★ v0.80.0（review 指出、已核实）：测试连接的输出上限从 24 提到 256。
         24 的后果：带思考链的模型（DeepSeek-R1 / Gemini Thinking / Claude Thinking）
         会把 24 个 token 全花在思考块里，正文为空、finish_reason=length →
         测试按钮误报「空内容/失败」，用户以为 API 或密钥配错了，白折腾一轮。
         256 仍然很省（一次测试几百 token），但足够让思考模型给出正文。
         注意 gmAiCall 里还有一条「maxTokens<=64 才限制 responseLength」的规则：
         改成 256 之后不再触发它 → 跟随酒馆自己的输出长度设置。 */
      cfg.maxTokens = 256;
      const out = await gmAiCall(cfg, [
        { role: 'system', content: '你是连通性测试。' },
        { role: 'user', content: '回复 ok 两个字符即可。' },
      ]);
      gmAiSay('连接成功：' + String(out).trim().slice(0, 40));
    } catch (e) {
      gmAiSay('连接失败：' + ((e && e.message) || e) + '。多半是地址或密钥不对（地址要填到 /v1 为止）。');
    }
  });

  on('gmai-gen', async function () {
    const btn = d.getElementById('gmai-gen');
    if (btn) { btn.disabled = true; }
    const patch = gmAiReadForm(d);
    const wantCount = patch.batchCount || 1;
    gmAiSay('正在写 ' + wantCount + ' 条…（一般 3~20 秒）');
    try {
      await gmAiSaveCfg(patch);
      const sel = d.getElementById('gmai-pool');
      const want = sel ? sel.value : '';
      const r = await gmAiGenerateBatch({ pool: want, count: wantCount });
      const items = r.items || (r.ev ? [{ ev: r.ev, pool: r.pool }] : []);
      /* ★ v0.80.0（review 指出、已核实）：被禁词/重复拦下的条目**不进池**。
         这批内容一律送进草稿区 —— 因为「自动入池」模式下用户看不到正文，
         只靠面板提示他根本不知道要改哪一条。放草稿区，他点开就能看见问题在哪。 */
      const bads = Array.isArray(r.blocked) ? r.blocked : [];
      const autoAdopt = !!(gmAiCfg() && gmAiCfg().autoAdopt === true);
      if (autoAdopt) {
        // ★ 写完直接进「AI 生成」池，不写草稿 → 玩家看不到内容，纯盲盒
        for (let i = 0; i < items.length; i++) { await gmAiAdoptOne(items[i].ev); }
      } else {
        for (let i = 0; i < items.length; i++) {
          const pl = items[i].pool || {};
          await gmAiDraftAdd(items[i].ev, pl.池名 || pl.名, pl.名);
        }
      }
      for (let i = 0; i < bads.length; i++) {
        const pl = bads[i].pool || {};
        await gmAiDraftAdd({ id: gmEvKey(bads[i].ev.t), t: bads[i].ev.t, tags: [], warn: bads[i].why }, pl.池名 || pl.名, pl.名);
      }
      const names = items.map(function (x) { return (x.pool && x.pool.名) || ''; }).filter(Boolean).join(' / ');
      gmAiSay('写好了 ' + items.length + ' 条' + (names ? ('：' + names) : '')
        + (bads.length ? ('；另有 ' + bads.length + ' 条' + (items.length ? '' : '全部') + '含禁用词/重复，已放草稿区（未入池，去看一眼决定改还是删）') : ''));
      gmAiRenderPage();
    } catch (e) {
      gmAiSay('生成失败：' + ((e && e.message) || e) + '。先看 设置 → API 设置 的地址/模型/密钥；也可以切「酒馆当前 API」再试一次。');
    } finally {
      try { const b2 = d.getElementById('gmai-gen'); if (b2) { b2.disabled = false; } } catch (e) {}
    }
  });

  try {
    // v0.59.0：删掉「📥 全部入池」按钮（等你想点它时草稿已经看过了 = 已剧透）。
    //   AI 写的事件默认直接入池；草稿区只放手动写的，且默认折起。
    const draftHead = d.querySelector('[data-gmai-draftfold]');
    if (draftHead) {
      draftHead.onclick = function () {
        globalThis.__gmAiDraftOpen = (globalThis.__gmAiDraftOpen !== true);
        try { gmAiRenderPage(); } catch (e) {}
      };
    }
    const autoAdoptCk = d.getElementById('gmai-autoadopt');
    if (autoAdoptCk) {
      autoAdoptCk.onchange = async function () {
        await gmAiSaveCfg({ autoAdopt: autoAdoptCk.checked === true });
        gmAiSay(autoAdoptCk.checked ? '以后写完直接进盲盒池（不显示草稿，防剧透）' : '已关闭：写完先进草稿区');
      };
    }
    /* ★ v0.94.6：自动补货的三个控件改完立刻保存。
       以前只有「保存写作偏好」按钮会写盘；切页重绘就从旧配置回填，看起来像“点了又自己关上”。 */
    const awOnCk = d.getElementById('gmai-autoon');
    if (awOnCk) {
      awOnCk.onchange = async function () {
        const cur = gmAiAutoCfg();
        await gmAiSaveCfg({ autoWrite: Object.assign({}, cur, { on: awOnCk.checked === true }) });
        gmAiSay(awOnCk.checked ? '自动补货已开（会在后台消耗 API 额度）' : '自动补货已关');
      };
    }
    const awThCk = d.getElementById('gmai-autoth');
    if (awThCk) {
      awThCk.onchange = async function () {
        const cur = gmAiAutoCfg();
        const v = Math.min(20, Math.max(1, parseInt(awThCk.value, 10) || 3));
        awThCk.value = v;
        await gmAiSaveCfg({ autoWrite: Object.assign({}, cur, { threshold: v }) });
      };
    }
    const awCntCk = d.getElementById('gmai-autocnt');
    if (awCntCk) {
      awCntCk.onchange = async function () {
        const cur = gmAiAutoCfg();
        const v = Math.min(5, Math.max(1, parseInt(awCntCk.value, 10) || 3));
        awCntCk.value = v;
        await gmAiSaveCfg({ autoWrite: Object.assign({}, cur, { count: v }) });
      };
    }
    const adopts = d.querySelectorAll('[data-gmai-adopt]');
    for (let i = 0; i < adopts.length; i++) {
      adopts[i].onclick = async function () {
        const id = adopts[i].getAttribute('data-gmai-adopt');
        const dest = await gmAiDraftToPool(id, GM_AI_POOL);
        gmAiSay(dest ? ('已入「' + dest + '」') : '入池失败，看控制台');
        gmAiRenderPage();
      };
    }
    const draftPromotes = d.querySelectorAll('[data-gmai-draftpromote]');
    for (let i = 0; i < draftPromotes.length; i++) {
      draftPromotes[i].onclick = async function () {
        const id = draftPromotes[i].getAttribute('data-gmai-draftpromote');
        const pool = draftPromotes[i].getAttribute('data-pool') || '日常互动';
        const dest = await gmAiDraftToPool(id, pool);
        gmAiSay(dest ? ('已直接收编进「' + dest + '」正式池！') : '收编失败');
        gmAiRenderPage();
      };
    }
    const draftEdits = d.querySelectorAll('[data-gmai-draftedit]');
    for (let i = 0; i < draftEdits.length; i++) {
      draftEdits[i].onclick = function () {
        gmAiEditDraftModal(draftEdits[i].getAttribute('data-gmai-draftedit'));
      };
    }
    const drops = d.querySelectorAll('[data-gmai-drop]');
    for (let i = 0; i < drops.length; i++) {
      drops[i].onclick = async function () {
        await gmAiDraftDrop(drops[i].getAttribute('data-gmai-drop'));
        gmAiSay('已丢弃一条草稿');
        gmAiRenderPage();
      };
    }
    const poolPromotes = d.querySelectorAll('[data-gmai-promote]');
    for (let i = 0; i < poolPromotes.length; i++) {
      poolPromotes[i].onclick = async function () {
        const id = poolPromotes[i].getAttribute('data-gmai-promote');
        try {
          const target = await gmAiPromoteFromAiPool(id);
          gmAiSay(target ? ('已收编进「' + target + '」正式池！') : '没找到这条事件');
          gmAiRenderPage();
        } catch (e) {
          gmAiSay('收编失败：' + ((e && e.message) || e));
        }
      };
    }
    // ★ 已用历史区：收编 / 删
    const usedRestores = d.querySelectorAll('[data-gmai-usedrestore]');
    for (let i = 0; i < usedRestores.length; i++) {
      usedRestores[i].onclick = async function () {
        const id = usedRestores[i].getAttribute('data-gmai-usedrestore');
        const pool = usedRestores[i].getAttribute('data-pool') || '';
        try {
          const target = await gmAiUsedRestore(id, pool || undefined);
          gmAiSay(target ? ('已收编进「' + target + '」正式池！') : '没找到这条');
          gmAiRenderPage();
        } catch (e) { gmAiSay('收编失败：' + ((e && e.message) || e)); }
      };
    }
    const usedDels = d.querySelectorAll('[data-gmai-useddel]');
    for (let i = 0; i < usedDels.length; i++) {
      usedDels[i].onclick = async function () {
        await gmAiUsedDel(usedDels[i].getAttribute('data-gmai-useddel'));
        gmAiSay('已从历史区删除');
        gmAiRenderPage();
      };
    }

    const poolEdits = d.querySelectorAll('[data-gmai-pooledit]');
    for (let i = 0; i < poolEdits.length; i++) {
      poolEdits[i].onclick = function () {
        const id = poolEdits[i].getAttribute('data-gmai-pooledit');
        if (typeof gmEvEditEvent === 'function') {
          gmEvEditEvent(GM_AI_POOL, id);
        }
      };
    }
    const poolDel = d.querySelectorAll('[data-gmai-pooldel]');
    for (let i = 0; i < poolDel.length; i++) {
      poolDel[i].onclick = async function () {
        const id = poolDel[i].getAttribute('data-gmai-pooldel');
        if (!await gmTagAskConfirm('从「' + GM_AI_POOL + '」删掉这条？\n（删了就找不回来了）')) { return; }
        const ok = await gmAiPoolDel(id);
        gmAiSay(ok ? '已删除' : '没找到这条（可能已被删）');
        gmAiRenderPage();
      };
    }
  } catch (e) {}
}

/* 暴露给 UI（跨作用域，照项目惯例三处都挂） */
function gmAiExpose() {
  const api = {
    gmAiRenderPage: gmAiRenderPage,
    gmAiGenerate: gmAiGenerate,
    gmAiGenerateBatch: gmAiGenerateBatch,
    gmAiCfg: gmAiCfg,
    gmAiSaveCfg: gmAiSaveCfg,
    gmAiDrafts: gmAiDrafts,
    gmAiDraftToPool: gmAiDraftToPool,
    gmAiDraftDrop: gmAiDraftDrop,
    gmAiPromoteFromAiPool: gmAiPromoteFromAiPool,
    gmAiPickSeeds: gmAiPickSeeds,
    gmAiPickLeapSeed: gmAiPickLeapSeed,
    gmAiPickLeapSeeds: gmAiPickLeapSeeds,
    gmAiLeapSeedsRead: gmAiLeapSeedsRead,
    gmAiSeedPacksRead: gmAiSeedPacksRead,
    gmAiSeedEnabledMap: gmAiSeedEnabledMap,
    gmAiSeedsUnion: gmAiSeedsUnion,
    GM_AI_SEED_PACK_KEYS: GM_AI_SEED_PACK_KEYS,
    gmAiPickExtraTag: gmAiPickExtraTag,
    gmAiDirDbEnsure: gmAiDirDbEnsure,
    gmAiLooseJsonList: gmAiLooseJsonList,
    gmAiLandOf: gmAiLandOf,
    gmAiModels: gmAiModels,
    gmAiPoolEntries: gmAiPoolEntries,
    gmAiPoolDel: gmAiPoolDel,
    GM_AI_POOL: GM_AI_POOL,
    gmAiGenderText: gmAiGenderText,
    gmAiUsedList: gmAiUsedList,
    gmAiAutoCfg: gmAiAutoCfg,
    gmAiAutoRefill: gmAiAutoRefill,
    gmAiArchiveUsedEvent: gmAiArchiveUsedEvent,
    gmAiPushToPool: gmAiPushToPool,
    gmAiUsedRestore: gmAiUsedRestore,
  };
  try { if (typeof globalThis !== 'undefined') { globalThis.__GMAI = api; } } catch (e) {}
  try { if (typeof window !== 'undefined') { window.__GMAI = api; } } catch (e) {}
  try {
if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
  window.parent.__GMAI = api;
  try { if (typeof gmUiTrackExposed === 'function') gmUiTrackExposed(window.parent, '__GMAI', api); } catch (eT) {}
}
  } catch (e) {}

  // ★ 「设置」页 / 「AI写」页的按钮都是主页面内联 onclick 调用的，
  //   必须挂到 window.parent / window.top，否则点了没反应（面板不在脚本 iframe 里）。
  const fns = {
    // ★ v0.75.1：尝鲜三件套必须挂到窗口 —— 委派是按 globalThis[函数名] 找的，
    //   少挂一个 = 勾选框/数字框/滑块点了完全没反应（且只有一条 console.warn）。
    gmFreshToggle: gmFreshToggle,
    gmFreshSetPct: gmFreshSetPct,
    gmFreshSlide: gmFreshSlide,
    gmFreshSlideUi: gmFreshSlideUi,
    gmAiAdoptAll: gmAiAdoptAll,
    gmAiAdoptOne: gmAiAdoptOne,
    // 「AI写」页：方向胶囊 / 概率 / 风味文案 / 提示词预设
    gmAiDirChipAdd: gmAiDirChipAdd,
    gmAiDirChipRemove: gmAiDirChipRemove,
    gmAiDirRecalcPct: gmAiDirRecalcPct,
    gmAiToneSave: gmAiToneSave,
    gmAiToneRestore: gmAiToneRestore,
    gmAiToneFillDef: gmAiToneFillDef,
    gmAiTplSave: gmAiTplSave,
    gmAiTplLoad: gmAiTplLoad,
    gmAiTplDel: gmAiTplDel,
    // 「设置」页：种子库编辑 / 恢复 / 导入导出
    gmAiRenderSeedCardHtml: gmAiRenderSeedCardHtml,
    gmAiSeedCardToggle: gmAiSeedCardToggle,
    gmAiSeedsSaveFromDom: gmAiSeedsSaveFromDom,
    gmAiSeedsRestoreDef: gmAiSeedsRestoreDef,
    gmAiSeedsExport: gmAiSeedsExport,
    gmAiSeedsImportAsk: gmAiSeedsImportAsk,
    // 6 大块：勾选参与发牌（v0.61.0 删掉「全选 6 块 / 只勾通用」——它们在内容页刷不到本页 DOM，点了没反应）
    gmAiSeedPackToggle: gmAiSeedPackToggle,
    gmAiSeedPackToggle2: gmAiSeedPackToggle2,
    gmAiLeapSeedToggle: gmAiLeapSeedToggle,
    gmAiLeapSeedToggle2: gmAiLeapSeedToggle2,
    // 写作偏好预设（v0.64.0）
    gmAiPrefSave: gmAiPrefSave,
    gmAiPrefLoad: gmAiPrefLoad,
    gmAiPrefDel: gmAiPrefDel,
    // 自动写 + 已用历史区
    gmAiUsedClearAsk: gmAiUsedClearAsk,
  };
  Object.keys(fns).forEach(function (k) {
    const fn = fns[k];
    try { if (typeof globalThis !== 'undefined') { globalThis[k] = fn; } } catch (e) {}
    try { if (typeof window !== 'undefined') { window[k] = fn; } } catch (e) {}
try { if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
  window.parent[k] = fn;
  if (typeof gmUiTrackExposed === 'function') gmUiTrackExposed(window.parent, k, fn);
} } catch (e) {}
try { if (typeof window !== 'undefined' && window.top && window.top !== window) {
  window.top[k] = fn;
  if (typeof gmUiTrackExposed === 'function') gmUiTrackExposed(window.top, k, fn);
} } catch (e) {}
  });
}
try { gmAiExpose(); } catch (e) {}
