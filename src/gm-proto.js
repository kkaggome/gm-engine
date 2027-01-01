// v0.46.0：引擎协议块（执行层，模型无关 —— 用户 2026-11-19 定调）
//   为什么单独一块：协议里的字段名/键名/窗口轮数是引擎解析的输入，
//   以前放在世界书（文本）里、引擎在插件（解析）里 → 改了一边忘了另一边就会错配
//   （`暗线_patch` 那次真机事故）。搬进插件后，**改协议只动插件一处**。
// 存储：全局变量 gm_render_tpl['__proto']（空 = 用本文件默认）；开关同存 '__protoOn'。
// 与调度台合并，放在深度 1。

const GM_PROTO_KEY = '__proto';
const GM_PROTO_ON_KEY = '__protoOn';
/* ★ v0.89.0（用户 2026-12-04 定案）：暗线模块独立开关。
   为什么不复用 __protoOn：那个开关一关，连「世界.日期」也不再回写（日期和暗线在同一个
   <GM变量> 里），用户只是想关暗线时会被迫连日期一起停。
   存全局（gm_render_tpl），缺省 = 开；关闭后：调度台不列暗线/不点名临界/不要求开线，
   协议只保留日期回写，引擎也忽略模型写回的暗线增量（日期照常）。
   已有在册暗线**冻结保留**（不推送、不推进，面板还能看；重开即恢复）。 */
const GM_DARK_ON_KEY = '__darkOn';
// 原稿和关闭态共用一份官方片段表。仅精确匹配整行，保留玩家改写。
const GM_DARK_PROTOCOL_PARTS = [
  ['{"世界":{"日期":"YYYY-M-D"},"GM调度":{"暗线_更新":{"线名":{"状态":"留痕"}}}}', '{"世界":{"日期":"YYYY-M-D"}}'],
  ['▍二、GM变量规范（单块纯 JSON，禁注释/尾逗号/分拆多块；世界.日期 每轮必写；无在册暗线且不开新线时省略 GM调度）', '▍二、GM变量规范（单块纯 JSON，禁注释/尾逗号/分拆多块；世界.日期 每轮必写）'],
  ['- 接口约束：在册上限 3 条（满额开新线须先删或合并）；线名 ≤6 字且须与在册逐字一致；状态四选一（潜伏 / 留痕 / 裂缝 / 临界），单轮最多升降一档。', null],
  ['- 新开线（写全五字段）：{"暗线_更新":{"新线名":{"真相":"…","表象":"…","线头":"无","状态":"潜伏","引爆":"爆出内容＋客观失衡源（须含≥1条不依赖PC配合的路径）"}}}', null],
  ['- 常态回执：无实质变化仅回执状态 {"线名":{"状态":"原值"}}（省去其余四字段）；有进展则一并更新变化字段 {"线名":{"线头":"…","状态":"裂缝"}}。', null],
  ['- 完结与转段：彻底完结写 {"暗线_删除":["线名"]}；若转入新拉扯可不删，刷新真相/表象并回落状态。', null],
  ['- 冲突裁定序：用户OOC ＞ 世界书硬主线 ＞ 角色重要节点 ＞ 临界暗线（可与事件合流；难合流则暗线先行、事件变形或落地窗口内顺延） ＞ 本轮事件 ＞ 普通节日。', '- 冲突裁定序：用户OOC ＞ 世界书硬主线 ＞ 角色重要节点 ＞ 本轮事件 ＞ 普通节日。'],
];
const GM_DARK_PROTOCOL_OFF = new Map(GM_DARK_PROTOCOL_PARTS);
const GM_PROTO_INJECT_ID = 'gm_protocol';
const GM_PROTO_DEPTH = 1;

const GM_PROTO_DEF = [
  '【引擎协议·必读】请先自然承接玩家最新输入中的行动与情绪，再结合调度台推进本轮叙事。正文结束后，严格按以下格式输出记账块：',
  '',
  '▍一、输出格式（正文外必出两块，块外禁解释，块内禁 Markdown 与竖线对齐，严守字段顺序与竖线数）',
  '<mise-en-scene>',
  'GM笔记｜[按需简记：隐蔽彩蛋、事件变形后的对应关系、必要的跨轮备忘；受阻未落须简述卡点。正文已明示的内容不复述，禁剧透后续与底牌。无可记写 —]',
  'NOW｜[场景＋时间/地点/天气锚点；无写 —]',
  'CAL｜[日程倒计时与已公开线索，不透露惊喜；无写 —]',
  'NEXT｜[1. … 2. …（1~4条NPC后续动向，至少1条属自身生活/工作，禁写PC计划）]',
  '落地｜[无事件 / 落地中 / 已落地 / 受阻未落；四选一（只填档位词：仅落客观前兆/风声/前置诱因标「落地中」，核心交锋与实质变化到位方标「已落地」，仅收官轮允许标「受阻未落」）。抽到一次性事件提示时当轮在行末加【触发一次性事件】]',
  '</mise-en-scene>',
  '',
  '<GM变量>',
  GM_DARK_PROTOCOL_PARTS[0][0],
  '</GM变量>',
  '',
  GM_DARK_PROTOCOL_PARTS[1][0],
  GM_DARK_PROTOCOL_PARTS[2][0],
  GM_DARK_PROTOCOL_PARTS[3][0],
  GM_DARK_PROTOCOL_PARTS[4][0],
  GM_DARK_PROTOCOL_PARTS[5][0],
  '',
  '▍三、调度优先级与槽位绑定',
  GM_DARK_PROTOCOL_PARTS[6][0],
  '- 槽位绑定：事件中的 `[char]`/群名/组织名均为待替换槽位，禁原样入文。单人卡绑核心角色；多人/世界卡按「在场焦点 ＞ 在场重要角色 ＞ 不在场核心角色 ＞ 前文已留痕旧识/势力 ＞ 临场新NPC」并结合敌友关系选 1~N 名具体NPC填入（前因后果可跨人拆分；简略人设或临场新生成NPC须遵循 Sonder，自带正在进行的独立人生、处境顾虑、职业惯性或私心算盘，禁做成纯顺着题面递话的纸片工具人）——需亲昵/信任底色的事件，若在场焦点为明确敌对或纯戒备外人且另有适配的同伴/亲密角色，优先跳过在场者改绑适配角色（借通讯、切景或拉进场落地）；无他人可换或确属宿敌张力线时，再绑在场者并按当前立场做动机多解或变形。',
].join('\n');
const GM_LAND_LINE_LEGACY = '落地｜[无事件 / 落地中 / 已落地 / 受阻未落；四选一；仅收官轮允许标「受阻未落」。抽到一次性事件提示时当轮在行末加【触发一次性事件】]';
const GM_LAND_LINE_CURRENT = GM_PROTO_DEF.split('\n').find(l => l.startsWith('落地｜'));
const GM_SLOT_BIND_LEGACY = '- 槽位绑定：事件中的 `[char]`/群名/组织名均为待替换槽位，禁原样入文。单人卡绑核心角色；多人/世界卡按「在场焦点 ＞ 在场重要角色 ＞ 不在场核心角色 ＞ 其他角色」选 1~N 名具体NPC填入（前因后果可跨人拆分）。';
const GM_SLOT_BIND_LEGACY_1014 = '- 槽位绑定：事件中的 `[char]`/群名/组织名均为待替换槽位，禁原样入文。单人卡绑核心角色；多人/世界卡按「在场焦点 ＞ 在场重要角色 ＞ 不在场核心角色 ＞ 其他角色」并结合敌友关系选 1~N 名具体NPC填入（前因后果可跨人拆分）——需亲昵/信任底色的事件，若在场焦点为明确敌对或纯戒备外人且另有适配的同伴/亲密角色，优先跳过在场者改绑适配角色（借通讯、切景或拉进场落地）；无他人可换或确属宿敌张力线时，再绑在场者并按当前立场置换动机变形。';
const GM_SLOT_BIND_LEGACY_114 = '- 槽位绑定：事件中的 `[char]`/群名/组织名均为待替换槽位，禁原样入文。单人卡绑核心角色；多人/世界卡按「在场焦点 ＞ 在场重要角色 ＞ 不在场核心角色 ＞ 前文已留痕旧识/势力 ＞ 临场新NPC」并结合敌友关系选 1~N 名具体NPC填入（前因后果可跨人拆分；简略人设或临场新生成NPC须自带独立的处境顾虑、职业惯性或私心算盘，禁做成纯顺着题面递话的工具人）——需亲昵/信任底色的事件，若在场焦点为明确敌对或纯戒备外人且另有适配的同伴/亲密角色，优先跳过在场者改绑适配角色（借通讯、切景或拉进场落地）；无他人可换或确属宿敌张力线时，再绑在场者并按当前立场置换动机变形。';
const GM_SLOT_BIND_LEGACY_1111 = '- 槽位绑定：事件中的 `[char]`/群名/组织名均为待替换槽位，禁原样入文。单人卡绑核心角色；多人/世界卡按「在场焦点 ＞ 在场重要角色 ＞ 不在场核心角色 ＞ 前文已留痕旧识/势力 ＞ 临场新NPC」并结合敌友关系选 1~N 名具体NPC填入（前因后果可跨人拆分；简略人设或临场新生成NPC须遵循 Sonder，自带正在进行的独立人生、处境顾虑、职业惯性或私心算盘，禁做成纯顺着题面递话的纸片工具人）——需亲昵/信任底色的事件，若在场焦点为明确敌对或纯戒备外人且另有适配的同伴/亲密角色，优先跳过在场者改绑适配角色（借通讯、切景或拉进场落地）；无他人可换或确属宿敌张力线时，再绑在场者并按当前立场置换动机变形。';
const GM_SLOT_BIND_CURRENT = GM_PROTO_DEF.split('\n').pop();

function gmNpcLifeOn(g) {
  try {
    const src = g || (typeof gmGlobRead === 'function' ? gmGlobRead() : null);
    return src?.gm_output?.npcLife === true;
  } catch (e) { return false; }
}

function gmProtoStore() {
  try {
    const g = gmGlobRead() || {};
    const m = g['gm_render_tpl'];
    return (m && typeof m === 'object') ? m : {};
  } catch (e) { return {}; }
}

/** 当前生效的协议文本（空 = 内置默认） */
function gmProtoText() {
  try {
    const v = gmProtoStore()[GM_PROTO_KEY];
    const s = (typeof v === 'string') ? v.trim() : '';
    return s || GM_PROTO_DEF;
  } catch (e) { return GM_PROTO_DEF; }
}

/** 协议是否启用（缺省 = 启用） */
function gmProtoOn() {
  try {
    const v = gmProtoStore()[GM_PROTO_ON_KEY];
    return v !== false && v !== 0 && v !== '0';
  } catch (e) { return true; }
}

/** 暗线模块是否启用（缺省 = 启用） */
function gmDarkOn() {
  try {
    const v = gmProtoStore()[GM_DARK_ON_KEY];
    return v !== false && v !== 0 && v !== '0';
  } catch (e) { return true; }
}

/** 写暗线开关；关掉时存 false（显式值），重开时删键回缺省 */
async function gmDarkSet(on) {
  try {
    const m = gmTplUserMap();
    if (on) { delete m[GM_DARK_ON_KEY]; } else { m[GM_DARK_ON_KEY] = false; }
    const ok = await gmTplWriteMap(m);
    if (ok && typeof gmPrRun === 'function') await gmPrRun('flush');
    return ok;
  } catch (e) { console.warn('[GM引擎] 保存暗线开关失败：', e); return false; }
}

/** 面板/页面用的切换入口 */
async function gmDarkToggle() {
  const next = !gmDarkOn();
  const ok = await gmDarkSet(next);
  if (ok) {
    console.log('[GM引擎] 暗线模块 → ' + (next ? '开' : '关（冻结保留已有暗线）'));
    try {
      if (typeof gmUiStatus === 'function') {
        gmUiStatus(next ? '暗线模块已开启' : '暗线模块已关闭：不推送、不推进；已有暗线冻结保留');
      }
    } catch (e) {}
    try { if (typeof gmUiRefreshCurrentPage === 'function') { gmUiRefreshCurrentPage(); } } catch (e2) {}
    /* ★ v0.94.1：切换暗线开关后清掉「上一轮调度台文本」缓存 ——
       否则紧接着点「继续」会逐字重放切换前（带暗线）的旧调度台。 */
    try { globalThis.__gmLastDispatchText = ''; } catch (e3) {}
    try { if (typeof gmNpcLifeEmit === 'function') gmNpcLifeEmit(); } catch (e4) {}
  }
  return ok;
}

/** 注入、预览、复制都从原稿生成，不回写裁剪结果。 */
function gmProtoCompose(raw, prefs, dark) {
  const lines = [];
  for (let line of raw.trim().split(/\r?\n/)) {
    const key = line.match(/^\s*(NOW|NEXT)\s*[｜|：:]/)?.[1];
    if (key === 'NOW' && prefs?.NOW === false) continue;
    if (key === 'NEXT' && (prefs?.NEXT === false || prefs?.npcLife === true)) continue;
    // 兼容玩家只改过其他段落的旧原稿，不动自行重写的裁定与选角。
    if (line.trim()===GM_DARK_PROTOCOL_PARTS[6][0].replace('角色重要节点','角色重要节点/生日'))
      line=GM_DARK_PROTOCOL_PARTS[6][0];
    if (line.trim()===GM_LAND_LINE_LEGACY)
      line=GM_LAND_LINE_CURRENT;
    if (line.trim()===GM_SLOT_BIND_LEGACY || line.trim()===GM_SLOT_BIND_LEGACY_1014 || line.trim()===GM_SLOT_BIND_LEGACY_114 || line.trim()===GM_SLOT_BIND_LEGACY_1111)
      line=GM_SLOT_BIND_CURRENT;
    if (!dark && GM_DARK_PROTOCOL_OFF.has(line.trim())) {
      line = GM_DARK_PROTOCOL_OFF.get(line.trim());
      if (line === null) continue;
    }
    lines.push(line);
  }
  const note = typeof gmMetaNoteModule === 'function' && gmMetaNoteModule();
  if (note?.enabled && note.protocol) lines.push('',note.protocol);
  return lines.join('\n');
}
function gmProtoEffText() {
  const prefs = typeof gmGlobRead === 'function' ? gmGlobRead()?.gm_output || {} : {};
  return gmProtoCompose(gmProtoText(), prefs, gmDarkOn());
}

async function gmProtoSave(val) {
  try {
    const m = gmTplUserMap();
    if (val && String(val).trim()) m[GM_PROTO_KEY] = String(val);
    else delete m[GM_PROTO_KEY];
    return await gmTplWriteMap(m);
  } catch (e) { console.warn('[GM引擎] 保存协议失败：', e); return false; }
}

async function gmProtoReset() {
  try {
    const m = gmTplUserMap();
    delete m[GM_PROTO_KEY];
    const ok = await gmTplWriteMap(m);
    // ★ 2026-11-21：恢复后界面要重画，否则输入框里还是旧文案（看起来像没生效）
    // ★ v0.72.0：这里原来调的是 gmTplRenderPage（会把整页 DOM 重建成「第一页」），
    //   于是你在「协议」卡片上点恢复，整页被刷回别的页签（用户报的"刷丢页面"）。
    //   正确做法是只重画文案区（gmTplRefresh 就从当前页签重渲染）。
    if (typeof gmTplRefresh === 'function') { try { gmTplRefresh(); } catch (e) {} }
    if (typeof toastr !== 'undefined' && toastr.success) toastr.success('已恢复官方协议');
    return ok;
  } catch (e) { console.warn('[GM引擎] 恢复协议失败：', e); return false; }
}

/** 撤掉已注入的协议块。
    协议是 { once:false } 持久注入的，关掉开关时必须主动清除，否则旧协议会一直残留到刷新页面。 */
function clearProtocol() {
  const th = (typeof TavernHelper !== 'undefined' && TavernHelper) ? TavernHelper : null;
  if (!th) { return false; }
  try {
    if (typeof th.uninjectPrompts === 'function') {
      th.uninjectPrompts([GM_PROTO_INJECT_ID]);
      return true;
    }
  } catch (e) { console.warn('[GM引擎] uninjectPrompts 失败，改注入空内容兜底：', e); }
  try {
    if (typeof th.injectPrompts === 'function') {
      // 兜底：用空内容覆盖同 id 的注入（position:none = 不插进提示词）
      th.injectPrompts([{
        id: GM_PROTO_INJECT_ID,
        position: 'none',
        depth: GM_PROTO_DEPTH,
        role: 'system',
        content: '',
      }], { once: false });
      return true;
    }
  } catch (e) { console.warn('[GM引擎] 清除协议失败：', e); }
  return false;
}

async function gmProtoToggle(on) {
  try {
    const m = gmTplUserMap();
    m[GM_PROTO_ON_KEY] = !!on;
    const ok = await gmTplWriteMap(m);
    // ★ 2026-11-21：关掉时立刻把已注入的协议块撤掉，不然它要留到刷新页面才消失
    if (!on) { clearProtocol(); }
    gmTplRefresh();
    try { if (typeof gmNpcLifeEmit === 'function') gmNpcLifeEmit(); } catch (eNL) {}
    return ok;
  } catch (e) { console.warn('[GM引擎] 切换协议开关失败：', e); return false; }
}

/** 协议由 gmPrDepth1 统一拼装。 */
function injectProtocol(text) {
  return true;
}
function injectProtocol_retired(text) {
  const th = (typeof TavernHelper !== 'undefined' && TavernHelper) ? TavernHelper : null;
  if (!th || typeof th.injectPrompts !== 'function') {
    console.warn('[GM引擎] 找不到 TavernHelper.injectPrompts，无法注入引擎协议');
    return false;
  }
  try {
    th.injectPrompts([{
      id: GM_PROTO_INJECT_ID,
      position: 'in_chat',
      depth: GM_PROTO_DEPTH,
      role: 'system',
      content: text,
    }], { once: false });
    return true;
  } catch (e) {
    console.warn('[GM引擎] 注入引擎协议失败：', e);
    return false;
  }
}

// ★ v0.46.1：协议是「解析接口」不是文案，默认锁定。必须点按钮读过警告才解锁（用户要求）。
//   解锁只在本次面板会话内有效，不持久化 —— 刷新页面 / 重开面板自动回到锁定。
let __gmProtoUnlocked = false;

async function gmProtoUnlock() {
  try {
    const ok = (typeof gmDlgConfirm === 'function') ? await gmDlgConfirm(
      '这一段是引擎的解析接口，不是写作文案。\n\n'
      + '· 改字段名（落地 / 线头 / 真相 / 表象 / 状态 / 引爆）、\n'
      + '· 改键名（世界 / 暗线_更新 / 暗线_删除）、\n'
      + '· 删掉骨架行，\n\n'
      + '都会让引擎读不到状态：暗线不记、日期不推，而且不会报错。\n'
      + '改坏了点「恢复」就能回来。\n\n确定要改吗？'
    ) : true;
    if (!ok) return false;
    __gmProtoUnlocked = true;
    gmTplRefresh();
    return true;
  } catch (e) { console.warn('[GM引擎] 解锁协议失败：', e); return false; }
}

function gmProtoLock() {
  __gmProtoUnlocked = false;
  gmTplRefresh();
  return true;
}

/** 第五页顶部的协议卡片 */
function gmProtoCardHtml() {
  const on = gmProtoOn();
  const userSet = (typeof gmProtoStore()[GM_PROTO_KEY] === 'string');
  const unlocked = (__gmProtoUnlocked === true);
  const body = unlocked ? gmProtoText() : gmProtoEffText();
  // ★ v0.63.0：整张卡可折叠（默认收起）—— 协议默认就是锁定的，平时不需要看。
  const _pOpen = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen('proto_card', false) : false;
  const head = '<div class="ct foldhead" data-f="proto_card" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none">'
    + '<span class="ar">' + (_pOpen ? '▾' : '▸') + '</span> 引擎协议（执行层）'
    + (userSet ? '<span class="note">已改</span>' : '<span class="note">官方默认</span>')
    + (unlocked ? '<span class="note" style="color:var(--warn)">已解锁</span>' : '<span class="note">锁定</span>')
    + (on ? '' : '<span class="note" style="color:var(--warn)">已关闭回写</span>')
    + '<span class="note">点标题展开</span></div>';
  const intro = '<div class="note" style="color:var(--dim);font-size:11px;margin:4px 0 6px">'
    + '这一段决定<b>模型怎么回写、事件怎么落地</b>（输出格式 / 暗线六段 / 落地窗口 / <b>[char]</b> 选角）。'
    + '它和「调度台」是一对：调度台给局面，协议给写法。<b>默认锁定、不建议改</b>——字段名和键名是引擎的解析接口。</div>';
  const toggle = '<div class="tagrow" style="margin:6px 0">'
    + '<label style="font-size:12px"><input type="checkbox" ' + (on ? 'checked' : '')
    + ' data-gm-change="gmProtoToggle" data-gm-a0="@checked"> 要求模型回写（关掉 = 纯事件注入，不要求暗线/日期）</label>'
    + '</div>'
    + ((typeof gmDarkOn === 'function' && !gmDarkOn())
      ? ('<div class="note" style="color:var(--warn);font-size:10.5px;margin:2px 0 6px">'
        + '暗线模块已关闭：官方协议仅保留日期记账，自写内容请检查暗线要求（解锁后可编辑未裁剪的原稿）。'
        + '开关在第一页「在册暗线」右侧。</div>')
      : '');

  let bodyHtml = '';
  if (!on) {
    bodyHtml = '<div class="note" style="color:var(--warn);font-size:11px">已关闭：模型不再被要求输出 &lt;GM变量&gt; 与暗线记账。'
      + '此时调度台也不再列暗线簿、不再点名临界；暗线/日期都不再推进。'
      + '如果你自己写了 &lt;GM变量&gt;，引擎仍会尝试解析并记账。</div>';
  } else {
    const ta = '<textarea class="txt" rows="14" style="width:100%;box-sizing:border-box;font-size:11px;'
      + 'font-family:ui-monospace,Consolas,monospace' + (unlocked ? '' : ';opacity:.85') + '"'
      + (unlocked ? ' data-gm-change="gmProtoSave" data-gm-a0="@value"' : ' readonly')
      + ' placeholder="（留空 = 用官方默认）">' + gmP1Esc(body) + '</textarea>';
    const bar = unlocked
      ? ('<div class="mv" style="margin-top:6px">'
        + '<button class="ghost" data-gm-click="gmProtoLock">锁回去</button>'
        + '<button class="ghost" data-gm-click="gmProtoReset">恢复</button>'
        + '<button class="draw" data-gm-click="gmProtoPreview">预览</button></div>')
      : ('<div class="mv" style="margin-top:6px">'
        + '<button class="draw" data-gm-click="gmProtoUnlock">解锁修改</button>'
        + '<button class="ghost" data-gm-click="gmProtoReset">恢复</button>'
        + '<button class="draw" data-gm-click="gmProtoPreview">预览</button></div>');
    const tip = '<div class="note" style="color:var(--dim);font-size:10.5px">共 ' + body.length + ' 字。'
      + (unlocked
        ? '里面提到的 {ID}、{轮数}、{名称} 之类是引擎填的，别删；改完点「锁回去」。'
        : '锁定中只能看和复制；要改请点「解锁修改」。') + '</div>';
    bodyHtml = ta + bar + tip;
  }
  // ★ v0.64.0：不再自己套 .card —— 由「🧠 主模型侧文案」那张卡统一包起来
  //   （之前分组标题是一行裸字、下面还是两张独立的卡，看起来像散落的）
  return head
    + '<div class="foldbody" data-f="proto_card" style="display:' + (_pOpen ? 'block' : 'none') + '">'
    + intro + toggle + bodyHtml + '</div>';
}

function gmProtoPreview() {
  try {
    const d = gmTplGetDoc();
    if (!d) return;
    // 再点一次「预览」= 关掉（老行为）
    const oldEl = d.getElementById('gmplug-proto-preview');
    const oldMask = d.getElementById('gmplug-proto-preview-mask');
    if (oldEl) { try { oldEl.remove(); } catch (e0) {} }
    if (oldMask) { try { oldMask.remove(); } catch (e1) {} }
    if (oldEl || oldMask) { return; }

    /* ★ v0.71.5：改成和别的预览一致的真弹窗。三处原来都不对：
       ① 挂 `d.body` —— 美化主题给 body 加 transform 时，fixed 会相对文档定位 → 掉到页面最底部；
       ② 没遮罩 —— 和面板叠着、点外面也关不掉；
       ③ 不在 gmUiHandshake 清理名单里 —— 脚本重载后留一个按钮全哑的死浮窗。
       现在：挂 documentElement + 遮罩 + 点遮罩关闭 + 纳入 handshake。 */
    const Z = (typeof GM_Z !== 'undefined' && GM_Z) ? GM_Z : { dlgMask: 2147483400, dlg: 2147483401 };
    const mask = d.createElement('div');
    mask.id = 'gmplug-proto-preview-mask';
    mask.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:' + Z.dlgMask;
    const el = d.createElement('div');
    el.id = 'gmplug-proto-preview';
    // 用 ST 自己的主题变量，跟酒馆整体配色一致（不依赖我们那套 --bg2/--txt 的 id 名单）
    el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:' + Z.dlg
      + ';width:min(760px,92vw);max-height:80vh;overflow:auto;'
      + 'background:var(--SmartThemeBlurTintColor,#1b1b1f);color:var(--SmartThemeBodyColor,#ddd);'
      + 'border:1px solid var(--SmartThemeBorderColor,#6666);border-radius:10px;padding:14px;box-shadow:0 8px 30px #0008;';
    el.innerHTML = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">'
      + '<b>引擎协议（这段会原样注入给模型）</b><span style="flex:1 1 auto"></span>'
      + '<button type="button" class="ghost" id="gmplug-proto-preview-x">关闭</button></div>'
      + '<pre style="white-space:pre-wrap;font-size:11.5px;margin:0">' + gmP1Esc(gmProtoEffText()) + '</pre>';
    mask.appendChild(el);
    (d.documentElement || d.body).appendChild(mask);
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(mask, el); } } catch (eP) {}
    const close = function () {
      try { if (typeof gmUiUnpopoverPair === 'function') { gmUiUnpopoverPair(mask, el); } } catch (eU) {}
      try { mask.remove(); } catch (e3) {}
    };
    mask.onclick = function (e) { if (e && e.target === mask) { close(); } };
    const x = el.querySelector ? el.querySelector('#gmplug-proto-preview-x') : null;
    if (x) { x.onclick = close; }
  } catch (e) { console.warn('[GM引擎] 预览协议失败：', e); }
}

// 暴露给面板内联 onclick（面板在主页面的 DOM 里，函数必须挂到 globalThis）
gmEvExpose('gmProtoSave', gmProtoSave);
gmEvExpose('gmProtoReset', gmProtoReset);
gmProtoToggle && gmEvExpose('gmProtoToggle', gmProtoToggle);
gmEvExpose('gmProtoPreview', gmProtoPreview);
gmEvExpose('gmProtoUnlock', gmProtoUnlock);
gmEvExpose('gmProtoLock', gmProtoLock);
gmEvExpose('gmDarkToggle', gmDarkToggle);
