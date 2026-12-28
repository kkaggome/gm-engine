// GM 调度引擎 · 调度台渲染（纯函数，复刻世界书 900001 的输出结构）
// 输入 pick + state，输出提示词文本（含 {{char}}/{{user}} 占位，由 ST substituteParams 展宏）。
//
// ★ v0.27.0（§10-A）：所有固定文案集中到 TPL_DEF 里，**面板第五页可逐句改**。
//   规则：
//     · {xxx} 是自动填的变量（如 {轮数} {事件} {ID}），**别删**，删了那块就空了
//     · 某句填「（不输出）」= 这一行不输出（用来整行关掉）
//     · 用户改过的存在全局变量 gm_render_tpl（{ key: 文案 }）；没改过的永远跟代码里的默认走

// 尺度兜底（v0.26.0 起以标签库「尺度-池名」为准，这里只在标签缺失时用）
const SCALE = {
  '日常互动': '低·自由铺垫', '互相了解': '中·推动内心', '狗血': '高·公开波动', '暴雷': '高·关系冲击',
  '日轻': '高·身体越界', '涩涩': '高·亲密越界', '超随机': '未知·临场判断', '超随机·大世界': '未知·临场判断', '日程': '锚点·由头氛围',
  '自定义': '自定义', '治愈': '低·关系位移', '甜蜜': '低·心动冲动', '裂缝': '中·状态暴露',
  '争执·关系': '中·关系波动', '争执·价值观': '中·立场交锋', '主动': '中·不可撤回推进', '钩子': '高·外部引擎', '异常': '高·规则改写',
  '异地': '中·距离与同步', 'IF线': '中·平行前提', '番外': '中·私下侧面', 'meta': '中·叙述层操作'
};

// 推进方短名/长句（与 900001 一致）
const ACTSHORT = { 'char': '① char独立议程/动作', '双方': '② 双方自然交集', '外力': '③ 外力/环境突发', 'user': '④ 牵动user' };
const ACTLINE = '①char独立议程（推进自身正事/侧面，好感达标才可主动试探）｜②双方交集｜③外力（第三方/环境/突发）｜④牵动user（延伸输入或给PC新状况）';

// tp 标签说明（v0.24.0 起题材改由标签承担，这里保留常量给老逻辑兜底）
/* ══════════ 可编辑文案表（面板第五页）══════════
   key: [中文名（面板上显示，帮你认出是哪一句）, 默认文案]
   改文案时：{xxx} 必须保留；整行不想要就填「（不输出）」。 */
const TPL_DEF = {
  title: '【GM 调度台】',
  paused: '▍⚠ 抽签已暂停：本轮不会抽取新事件；已抽到事件的冷却与占用锁仍按轮数递减。可按剧情逻辑、已知线索、时间自行推进。',

  dark_hd: '▍在册暗线（运作遵循前文《GM 暗线规则》）',
  dark_line: '第{N}条：{名称}｜真相：{真相}｜表象：{表象}｜线头：{线头}｜状态：{状态}｜引爆：{引爆}',
  // ★ v0.43.0：原「满3条提示」已删（模型按「被点破即删」处理，不再需要腾位提示）。
  //   改成点名临界暗线 —— 把规则手册里「临界后 1~3 轮内击发」落到每轮调度台，不靠模型自己记。
  dark_crit: '⚠ 临界暗线：{名称}——引爆择一：①借调度台事件顺势撞上；②借第三方/物件/环境细节推到台前（PC 方暗线＝让秘密或后果进入 NPC 视野；NPC 方暗线＝把线索送进 PC 的局内感官）；③NPC 自行摊牌（继续隐瞒的代价已高于摊牌）。',
  dark_empty: '（当前无在册暗线）本轮须结合既有设定与当前局面，在 <GM变量> 中新开 1 条逻辑自洽、与表层现状存在张力或潜在反差的暗线。',
  dark_empty_paused: '（空）暂停中不强制新开。',

  event_hd: '▍本轮事件',
  ev_src: '来源：{来源}',
  ev_scale: '尺度：{尺度}（参考）{注}',
  ev_window: '窗口：含本轮共 {轮数} 轮（排期契约：须在第 {轮数} 轮结束前兑现。仅人设分寸与场内因果均已水到渠成时当轮直落；凡缺前置由头、有关系温差或属无依托外力，本轮优先铺垫客观前兆/风声或变形搭桥并标「落地中」，禁无铺垫硬砸主体，亦不得零推进空置）',
  /* ★ v0.70.9（用户 2026-11-23）：把「整个占用期」告诉模型 ——
     落地 N 轮 + 之后 M 轮余韵，这段时间都不会抽新事件。
     并明确允许「提前落地就转余韵」，解决「已经吵完/对方都道歉了，还因为必须落地而不依不饶」。 */
  ev_window_quiet: '窗口：共占 {总数} 轮（前 {落地} 轮兑现期 + 后 {余韵} 轮余韵期，余韵期不推送事件）。事件须在第 {落地} 轮结束前兑现（仅分寸与场内因果水到渠成时直落；缺前置由头、有关系温差或属无依托外力时，首轮先落客观前兆/风声或变形搭桥并标「落地中」，禁硬砸主体，亦不得零推进空置）；若提前兑现，剩余轮次即转入细节补完、人物消化或后果延伸。',
  ev_text: '事件（按前文《GM 规则手册》执行进场三判，有温差时调用工具箱变形，保核推进）：{事件}',
  ev_last1: '★ 本事件窗口只有 1 轮，本轮即收官轮：不搭时须调用变形工具箱完成具体落点并产出场上实质变化（改通道/改时序/换锚点理解）；仅在变形后仍与硬设定冲突、确实无法兑现时，方可在「落地」标「受阻未落」。',
  // ★ v0.70.1：删掉「事件ID：{ID}（抄入SEEN，来源抄入SRC）」整行。
  //   世界书 2.14「插件化薄壳」起，调度台与输出格式都搬进了插件，SEEN / SRC 这两个字段
  //   已经没有任何人读；留着等于每轮让模型花字数去填一个空槽，还让它复述 e_act_20 这种看不懂的串。
  /* ★ 这句是给**玩家**看的信号，不是给引擎的开关（引擎不读【触发一次性事件】）。
     玩家看到它、又觉得这轮不该落地时，可以重新生成把这一楼丢掉（= 该事件回到池子）。 */
  ev_once: '★ 一次性事件：抽到当轮须在「落地」行末追加【触发一次性事件】。（若主线此前已发生过同类经历，按非首次接触调降冲击力与情感权重）',
  act_line: '▍推进方向：{推进方}',

  // ★ v0.70.1：去掉「SEEN 写 {ID}」——同一个过时字段，这里也有一份。
  oc_line: '事件推送中（含本轮还剩 {剩余} 轮｜依前文《GM 规则手册》保核推进）：{事件}',
  oc_last: '★ 最终轮提醒：本轮为窗口收官轮。若此前已兑现，本轮顺势写余波与反应，不重复凑数。若仍未兑现，本轮须调用变形工具箱完成具体落点并产出场上实质变化（改通道/改时序/换锚点理解）；仅在变形后仍与硬设定冲突、确实无法兑现时，方可在「落地」标「受阻未落」。',
  oc_mid: '排期核对（窗口进行中）：若前轮已完整兑现，本轮顺延余波并将落地标为「已落地」；若前轮仅投下前兆/诱因，本轮顺着PC反应推进因果咬合（仍处引线蓄势标「落地中」，核心交锋与实质变化到位方标「已落地」），不得原地空转拖延。',
  ev_empty: '（无外部事件）由剧情逻辑、暗线或时间跳跃驱动。',
  // ★ v0.70.6：平缓余韵期（刚落地高冲击事件后，自动停抽 N 轮）
  /* ★ v0.70.9（用户 2026-11-23）：一句话给两种写法，让模型按事件性质自己挑 ——
     不用维护「哪个池对应哪种余韵」的映射表。 */
  quiet_line: '（平缓余韵期·剩 {剩余} 轮）刚落地了一个有分量的事件 → 本轮不追加外部事件。请按事件性质选一种写法：情感/亲密类 → 演余韵、后续反应与消化；剧情/冲突/钩子类 → 演事态发展、后果扩散与人物应对。落实事件真实影响，让故事节奏张弛有度。',

  // ★ v0.72.0：顺延机制已整体移除（hold_hd / hold_picked / hold_item / hold_missing 四句一并删除）。
  //   当轮不落地由 land 落地窗口 + 协议「落不了怎么办」兜，不需要跨轮预存。

  cal_hd: '▍日程（仅作背景由头，冲突以角色卡为准）',
  cal_now: '【正在过节】{列表}｜氛围：{氛围}（自然融入背景，不必硬造场面）',
  cal_soon: '【临近】{列表}（可顺手埋线）',
  cal_hint: '≤14天：在 CAL 记倒计时与已埋线索；≤7天安排自然由头。',
  cal_off: '注：{内容}',
  cal_miss: '注：缺公历日期的农历节：{列表}',

  nl_open: '▍活世界联动：若同轮含 <npc_life_stage> 的偶遇/命运钟/场外动静——新事件首轮优先借其登场人物或局势揉成同一幕（遇对方紧急死线或玩家指定偶遇冲突时对方优先，本轮事件借窗口变形或后移）。',
  nl_hold: '▍活世界联动：事件推送期间或余韵期间若遇 <npc_life_stage> 额外必须落地要求，可应场景适配度适度勾连元素，或化作场外动静或背景一笔，不打断当前主戏。',
  nl_dark: '▍活世界联动·暗线：涉及在册暗线角色时，底牌与动机以在册暗线为准。',
};

// 面板上每一项的中文名（顺序即展示顺序）
const TPL_LABELS = {
  title: '标题行',
  paused: '暂停提示',
  dark_hd: '暗线·标题',
  dark_line: '暗线·每一条的格式',
  dark_crit: '暗线·临界暗线自动提醒',
  dark_empty: '暗线·空的时候要求开1条',
  dark_empty_paused: '暗线·暂停时',
  event_hd: '本轮事件·标题',
  ev_src: '本轮事件·来源行',
  ev_scale: '本轮事件·尺度行',
  ev_window: '本轮事件·窗口行',
  ev_window_quiet: '本轮事件·窗口行（带余韵期时用这句）',
  ev_text: '本轮事件·事件正文行',
  ev_last1: '本轮事件·窗口只有 1 轮时的收官提醒',
  ev_once: '本轮事件·一次性提示',
  act_line: '本轮推进方向行',
  oc_line: '落地中·主行',
  oc_last: '落地中·最后一轮提示',
  oc_mid: '落地中·中间轮提示',
  ev_empty: '空轮提示',
  quiet_line: '平缓余韵期（高冲击事件后自动停抽）',
  cal_hd: '日程·标题',
  cal_now: '日程·正在过节',
  cal_soon: '日程·临近',
  cal_hint: '日程·倒计时提醒',
  cal_off: '日程·备注（农历偏移等）',
  cal_miss: '日程·缺日期的农历节',
  nl_open: '活世界联动·新事件首轮合流',
  nl_hold: '活世界联动·推送与余韵期防打断',
  nl_dark: '活世界联动·在册暗线底牌优先',
};

const TPL_SKIP = '（不输出）';

// 读用户改过的文案（全局变量 gm_render_tpl），与默认合并
function gmTplMap(forDispatch = false, preview) {
  const out = Object.assign({}, TPL_DEF);
  try {
    const g = preview || ((typeof gmGlobRead === 'function') ? (gmGlobRead() || {}) : {});
    // 自动书内明确关闭的模块不再提示检索。自定义模板仍优先，外置世界书不推断开关。
    const prefs = g.gm_prompts;
    if (forDispatch && prefs?.on) {
      if (prefs.mods?.rule?.off) {
        out.ev_text = '事件：{事件}';
        out.oc_line = '落地中（剩 {剩余} 轮）：{事件}';
      }
      if (prefs.mods?.dark?.off) out.dark_hd = '▍在册暗线';
    }
    const m = g['gm_render_tpl'];
    if (m && typeof m === 'object') {
      for (const k of Object.keys(m)) {
        if (typeof m[k] === 'string') out[k] = m[k];
      }
    }
  } catch (e) {}
  return out;
}

// 把 {xxx} 填成实际值
function gmTplFill(s, vars) {
  let out = String(s == null ? '' : s);
  if (vars) {
    for (const k of Object.keys(vars)) {
      out = out.split('{' + k + '}').join(String(vars[k] == null ? '' : vars[k]));
    }
  }
  return out;
}

// 推一行：文案为「（不输出）」或空串时跳过
function gmTplPush(L, T, key, vars) {
  const raw = (T && typeof T[key] === 'string') ? T[key] : (TPL_DEF[key] || '');
  const v = String(raw).trim();
  if (!v || v === TPL_SKIP) return;
  L.push(gmTplFill(raw, vars));
  return !!vars?.事件 && raw.includes('{事件}');
}

// 渲染调度台提示词文本
// 参数：
//   pick   { id, t, bucket, scale?, note?, tp?, once?, land?, act? } | null
//   state  { 暗线, 占用, 暂停, why, actor, pool }
//   ctx    { charName }（可选，用于占位提示，实际由 ST 展宏）
// v0.53.1：推进方（act）改走标签 —— 和尺度一样，定义可编辑、可进 AI 写手提示词。
//   取值可能是旧键（char/双方/外力/user），也可能是标签全名（推进方-xxx）。
const ACT_KEY_TAG = {
  'char': '推进方-角色独立', '双方': '推进方-双方交集', '外力': '推进方-外力', 'user': '推进方-牵动玩家',
};
function gmActText(actor) {
  const a = String(actor == null ? '' : actor).trim();
  if (!a) { return ''; }
  const tag = ACT_KEY_TAG[a] || (/^推进方-/.test(a) ? a : '');
  if (!tag) { return ''; }
  let def = '';
  try {
    const db = (typeof gmTagDbEnsure === 'function') ? gmTagDbEnsure() : {};
    const item = db && db[tag];
    if (item) { def = String(item.定义 || '').trim(); }
  } catch (e) {}
  // ★ 2026-11-21 修复：定义被清空时的回退，原来永远取 ACTLINE 的第一段（char 独立议程），
  //   于是「外力 / 双方交集 / 牵动玩家」会显示成错的文案。改成按 tag 反查对应短名。
  if (def) { return def; }
  try {
    const key = Object.keys(ACT_KEY_TAG).filter(k => ACT_KEY_TAG[k] === tag)[0];
    if (key && ACTSHORT[key]) { return String(ACTSHORT[key]).replace(/^[①②③④]\s*/, ''); }
  } catch (e) {}
  /* ★ v0.96.0（2026-12-06）：自建推进方向（如 推进方-敌方）不再静默退回「角色独立」。
     退回会让作者以为标签生效了、实际显示的是别人的议程 —— 玩家自写包最容易踩这个坑。
     没写定义就只显示名字，并在控制台提示一次补定义。 */
  const custom = tag.replace(/^推进方[-·]/, '').trim();
  if (custom) {
    try {
      if (typeof gmWarnOnce === 'function') {
        gmWarnOnce('act-custom-' + tag, '自建推进方向「' + custom + '」没有定义，只显示名字；去「内容」页补一句定义会更清楚');
      }
    } catch (eW) {}
    return custom + '（自定义推进方向）';
  }
  return (ACTSHORT && ACTSHORT.char) ? String(ACTSHORT.char).replace(/^[①②③④]\s*/, '') : '';
}

function gmRenderDispatch(pick, state, ctx) {
  const st = state || {};
  const T = gmTplMap(true,ctx?.preview);
  const paused = st.暂停 === true;
  const dl = st.暗线 || [];
  const oc = st.占用 || null;
  let sentEvent = false;
  const why = st.why || '';
  const pool = st.pool || [];
  const hol = st.hol || null;

  const L = [];
  L.push('<gm_dispatch>');
  gmTplPush(L, T, 'title');

  // ★ v0.38.4：删掉「漏账 / FIX」这一路提示 —— 触发源 missCd 从来没被赋值过（纯死文案）。
  // ★ v0.70.1：SEEN / SRC 已在 v0.70.1 彻底清除（世界书 2.14「插件化薄壳」后没人读它们）；
  //   顺延 / 落地中 / 事件ID 三处也不再让模型抄 ID。
  // ★ 2026-11-21：暂停只停「随机抽签」。如果这一轮已经有确定事件（注入/锁定），
  //   就不能再输出「本轮无调度事件」，否则和事件段自相矛盾。
  if (paused && !pick) gmTplPush(L, T, 'paused');

  // 暗线登记簿
  // ★ v0.46.0：协议块关掉 = 纯事件注入（不再要求模型回写）→ 这里也不能再要求暗线，
  //   否则就是「关了还在要一个收不到的东西」，模型会照着写却没人记账。
  const _protoOn = ctx?.preview?._protoOn ?? ((typeof gmProtoOn === 'function') ? gmProtoOn() : true);
  /* ★ v0.89.0：暗线模块独立开关。关掉时整段暗线都不出现 ——
     包括「在册暗线」标题、临界点名、以及空轮那句「开一条暗线」。
     已有暗线仍留在 gm_data 里（冻结），重开即恢复。 */
  const _darkOn = ctx?.preview?._darkOn ?? ((typeof gmDarkOn === 'function') ? gmDarkOn() : true);
  const _npcLifeOn = ctx?.preview?._npcLifeOn ?? ((typeof gmNpcLifeOn === 'function') ? gmNpcLifeOn() : false);
  if (!_darkOn && T.ev_empty === TPL_DEF.ev_empty) T.ev_empty = '本轮无外部事件，承接眼前的人与事。';
  if (_protoOn && _darkOn) {
  gmTplPush(L, T, 'dark_hd');
  if (dl.length) {
    const crit = [];
    dl.forEach((l, i) => {
      // ★ v0.43.0：字段 5→6 段（表面/线索/进度 → 真相/表象/破绽/状态），旧数据做兼容回退，
      //   这样已玩到一半的存档（还是旧字段）升级后不会显示成一排「—」。
      const st = String(l.状态 || l.进度 || '').trim();
      gmTplPush(L, T, 'dark_line', {
        N: i + 1,
        名称: l.名称 || '未命名',
        真相: l.真相 || l.实际 || '—',
        表象: l.表象 || l.表面 || '—',
        线头: l.线头 || l.破绽 || l.渗漏 || l.线索 || '—',
        状态: st || '潜伏',
        引爆: l.引爆 || l.揭示 || l.条件 || l.引爆条件 || '—',
      });
      if (st.indexOf('临界') >= 0) crit.push(l.名称 || '未命名');
    });
    crit.forEach((nm) => gmTplPush(L, T, 'dark_crit', { 名称: nm }));
    if (_npcLifeOn) gmTplPush(L, T, 'nl_dark');
  } else {
    if (!paused) gmTplPush(L, T, 'dark_empty');
    else gmTplPush(L, T, 'dark_empty_paused');
  }
  }

  if (!paused || pick) {
    L.push('');
    gmTplPush(L, T, 'event_hd');
    if (pick) {
      gmTplPush(L, T, 'ev_src', { 来源: why });
      gmTplPush(L, T, 'ev_scale', {
        尺度: (function () {
          // v0.38.0：优先显示尺度标签的短名（尺度-高·越界与破局 → 高·越界与破局）
          try {
            if (pick.scaleTag && typeof gmScaleShortName === 'function') {
              const s = gmScaleShortName(pick.scaleTag);
              if (s) { return s; }
            }
          } catch (e) {}
          // ★ v0.70.3：池子没配尺度 → 不再显示「—」，也不再回退到老的 SCALE 表
          //   （那张表会把「自定义」显示成「自定义（参考）」，比"未指定"更让人困惑）。
          //   现在明说「按事件内容自选一档」，具体档位写在下方事件的「尺度参考」里。
          const _raw = pick.scale || '';
          // 文案本身是「尺度：{尺度}（参考）」→ 这里别再带括号，否则会叠成「…（…）（参考）」
          return _raw || '未指定·自选一档';
        })(),
        注: pick.note ? ('｜注：' + pick.note) : '',
      });
      // ★ v0.70.9：有「余韵期」时用另一句窗口文案，把整个占用期说清楚
      const _qN = (typeof gmQuietRoundsForEvent === 'function') ? gmQuietRoundsForEvent(pick) : 0;
      if (_qN > 0) {
        gmTplPush(L, T, 'ev_window_quiet', {
          落地: pick.land || 1,
          余韵: _qN,
          总数: (Number(pick.land) || 1) + _qN,
        });
      } else {
        gmTplPush(L, T, 'ev_window', { 轮数: pick.land || 1 });
      }
      sentEvent = gmTplPush(L, T, 'ev_text', { 事件: pick.t });
      const _landN = Number(pick.land) || 1;
      if (_landN <= 1) gmTplPush(L, T, 'ev_last1');
      // ★ v0.70.1：这一行已删（原本是「事件ID：{ID}（抄入SEEN，来源抄入SRC）」）。
      //   SEEN/SRC 随着世界书 2.14「插件化薄壳」一起消失了，事件 ID 对模型没有用途。
      /* ★ v0.79.6：除了看 once 字段，再用 gmIsOnce 兜一层（标签里有「一次性」也算）。
         防的是"某条路径构造 pick 时漏了 once"——那正是这个 bug 的成因，
         只修赋值点而不加固判定，下次新增入口还会漏。 */
      if (pick.once === true || (typeof gmIsOnce === 'function' && gmIsOnce(pick))) gmTplPush(L, T, 'ev_once');
      if (_npcLifeOn) gmTplPush(L, T, 'nl_open');
    } else if (oc && Number(oc.剩余) > 0 && oc.t) {
      sentEvent = gmTplPush(L, T, 'oc_line', { 剩余: oc.剩余, ID: oc.id, 事件: oc.t });
      if (Number(oc.剩余) <= 1) gmTplPush(L, T, 'oc_last');
      else gmTplPush(L, T, 'oc_mid');
      if (_npcLifeOn) gmTplPush(L, T, 'nl_hold');
    } else if (Number(st.静默 || 0) > 0) {
      /* ★ v0.70.6：平缓余韵期。必须**说出来**而不是装作没有事件 ——
         否则模型会把这段当"空档"，自己另起一场大戏（用户 2026-11-23 确认要这条文案）。 */
      gmTplPush(L, T, 'quiet_line', { 剩余: Math.max(0, Number(st.静默 || 0) || 0) });
      if (_npcLifeOn) gmTplPush(L, T, 'nl_hold');
    } else {
      gmTplPush(L, T, 'ev_empty');
    }
  }

  // v0.53.1：推进方（act 走标签）。空轮时这里是按权重抽出来的，也要输出。
  /* ★ v0.87.0：推进方总开关（用户 2026-12-03）。
     st.pushOn === false = 用户在面板上显式关掉了 → 整行不输出；
     undefined / true = 开（老存档没有这个字段，按开处理，不打扰老用户）。
     ★ 不用「权重全 0」当关闭手段：gmActText 会把全 0 兜底成「双方」，那样关不掉。 */
  const _pushOn = (st.pushOn !== false);
  if (_pushOn && (!paused || pick)) {
    const _actTxt = gmActText(st.actor);
    if (_actTxt) gmTplPush(L, T, 'act_line', { 推进方: _actTxt });
  }

  // ★ v0.72.0：顺延机制已整体移除，调度台不再输出「顺延兑现」段。

  // 日程（节日/生日播报）
  const _now = (hol && hol.现在) || [];
  const _soon = (hol && hol.临近) || [];
  const _dateBad = st.dateBad || '';
  const _lunOff = st.lunOff || '';
  const _lunMiss = st.lunMiss || [];
  const _nowTxt = _now.map(h => h.名 + '（' + h.起 + '~' + h.止 + (h.法定 > 0 ? '，休' + h.法定 + '天' : '') + '，剩' + h.剩 + '天）').join('；');
  const _soonTxt = _soon.map(h => h.名 + '（' + h.左 + '天后，' + h.起 + '）').join('、');
  const birthdays = hol?.生日 || [];
  if (birthdays.length) {
    L.push('', '【生日备忘·仅供GM】'+birthdays.map(b=>b.名+'（'+b.起+'，'+(b.左?'还有'+b.左+'天':'今天')+'）').join('、'));
    if (birthdays.some(b=>b.玩家)) {
      L.push('优先照顾PC（{{user}}）的生日。PC没提，不代表不在意，也不必等PC开口。先看谁有心、谁有机会知道：若开局已是熟稔关系，可默认对方本就知晓；若前文未提且交情尚浅，也可在不违背已知事实的前提下补足来路（如同行登记时偶然瞥见日期，或私下向共同熟人打听）。若有合适的人，让TA主动留心或着手筹备。尊重PC已表露的意愿（如明确抗拒庆生则不强办），不靠替PC当场开口自提来触发。');
    }
    L.push('GM知道不等于人人知道。依各自经历、性格与关系判断，角色也可能不知情、忘记或错过。生日不打断当前事件，意外可以改变计划。');
    if (birthdays.some(b=>b.左>0)) L.push('临近生日：若角色有心，提前从对方的喜好或共同经历着手，给筹备留出时间，沿用已有安排。不要每天重复铺垫或提前揭晓惊喜。待眼前场景自然收束、有切景授权且没有待回应的行动时，可顺势切到生日当天，切景前不要当作已经到了。');
    if (birthdays.some(b=>!b.左)) L.push('今天过生日的人：若已有准备，择机让前面的心意落地。庆祝过就继续生活，不重复送礼。');
  }
  if (_dateBad || _lunOff || (_lunMiss && _lunMiss.length) || _now.length || _soon.length) {
    L.push('');
    gmTplPush(L, T, 'cal_hd');
    if (_dateBad) L.push('⚠ ' + _dateBad);
    if (_lunOff) gmTplPush(L, T, 'cal_off', { 内容: _lunOff });
    if (_lunMiss && _lunMiss.length) gmTplPush(L, T, 'cal_miss', { 列表: _lunMiss.join('、') });
    if (_now.length) {
      gmTplPush(L, T, 'cal_now', {
        列表: _nowTxt,
        氛围: _now[0].文 + (_now.length > 1 ? ' / ' + _now[1].文 : ''),
      });
    } else if (_soon.length) {
      gmTplPush(L, T, 'cal_soon', { 列表: _soonTxt });
    }
    if (!paused) gmTplPush(L, T, 'cal_hint');
  }

  L.push('</gm_dispatch>');
  // 以实际渲染为准，尊重玩家关闭正文模板、暂停等设置。
  if (ctx && ctx.dispatchMeta) {
    ctx.dispatchMeta.hasEvent = !!sentEvent;
  }
  return L.join('\n');
}

export { gmRenderDispatch, SCALE, ACTSHORT, ACTLINE, TPL_DEF, TPL_LABELS, TPL_SKIP, gmTplMap, gmTplFill, gmTplPush };
