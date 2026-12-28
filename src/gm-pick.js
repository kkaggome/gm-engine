// GM 调度引擎 · 抽签引擎（纯函数，可离线测试）
// 复刻世界书 594180「事件调度引擎」的抽签逻辑。
// 输入 state（从 gm_data 读出的状态），输出 { pick, why, actor, forced, diag }。
//
// 与浏览器 API 完全解耦：getvar/setvar 由调用方注入（offline 测试传桩）。

// 出厂权重（★ v0.71.2：2026-11-23 用户重定）
//   ★ v0.75.3（review 建议②）：真源已**反转到这里**。
//   gm-page1.js 的 GM_FACTORY_SCHEME 现在只存「参与名单」（哪些池进出厂预设），
//   数值一律由 gmPoolDefaultWeight() 从这张表取 —— 不再有第二份要手动对齐的数字。
const DEF_WEIGHTS = {
  '日常互动': 15, '互相了解': 12, '狗血': 3, '暴雷': 0, '日轻': 6, '涩涩': 3, '超随机': 10, '自定义': 0,
  '主动': 5, '异地': 0, '钩子': 5, '异常': 0, 'IF线': 0, '番外': 5, 'meta': 0,
  '治愈': 0, '甜蜜': 6, '裂缝': 2, '争执·关系': 2, '争执·价值观': 4,
  /* ★ v0.78.0：大世界 9 池的出厂默认权重（数值 =「探索向」预设，两处口径一致）。
     为什么必须有：这几行原来缺失 → gmPoolDefaultWeight() 查不到就退回 GM_NEW_POOL_WEIGHT=10，
     于是「内容」页点「加入我的故事」时，「突发情况」「奇观·幻想风景」这种高烈度/稀有池
     默认权重直接飙到 10（比委托池还高）。
     注意：「出厂」预设走 GM_FACTORY_SCHEME.参与（只 13 个恋爱池），所以补这几行**不会**
     改变恋爱向的数值；它只影响「用户手动把这些池加入我的故事」时的起点。
     池不存在时也不会凭空长出来 —— 第一页 gmP1Weights() 只遍历事件库的键。 */
  /* ★ 2026-12-10（v5 换包）：出厂包删掉 11 个旧池、新增 8 个池，这里同步。
     新池数值暂定（等用户给「一般向」正式名单后再调），口径与旧池一致：
     探索/经营 5、日常/冲突 3~5、玩梗/恶搞 2~3。 */
  '突发情况': 1, '队友互动': 6, '奇观·幻想风景': 1,
  // 脑洞小剧场 = 0：与 IF线 同属「主线结束后」番外池，默认不参与
  '脑洞小剧场': 0,
  '未知遭遇': 5, '恶搞支线': 3, '环境动向': 3, '轻松一刻': 3,
  '人际博弈': 4, '日常·通用': 5, '资源运转': 5, '各种玩梗': 2, '超随机·大世界': 5
};

// 池子默认权重（唯一口径）：出厂池查 DEF_WEIGHTS，用户自建的新池子给 10。
// ★ 2026-11-21：抽签与面板必须用同一个默认值，否则会出现「面板显示 ≈4.2% 但永远抽不到」。
const GM_NEW_POOL_WEIGHT = 10;
function gmPoolDefaultWeight(k) {
  return (typeof DEF_WEIGHTS[k] === 'number') ? DEF_WEIGHTS[k] : GM_NEW_POOL_WEIGHT;
}

/* ★ v0.78.0：这条事件的尺度是「它自己写的」吗？
   判据 = 带 scaleTag / scale / tags 里任一「尺度-」标签。
   用途：区分「事件自带尺度」（作者针对这条事件写的，最具体，不许被子风味盖）
         与「按池默认推出来的尺度」（只是兜底，子风味应该能盖掉）。
   ⚠ 调用时机：必须在 pick.scaleTag 被池默认填上**之前**调用，否则恒返回 true。 */
const GM_PICK_SCALE_PREFIX = '尺度-';
function gmPickOwnScale(ev) {
  if (!ev) return false;
  if (ev.scaleTag) return true;
  if (ev.scale) return true;
  const tags = Array.isArray(ev.tags) ? ev.tags : [];
  for (let i = 0; i < tags.length; i++) {
    if (String(tags[i] || '').indexOf(GM_PICK_SCALE_PREFIX) === 0) return true;
  }
  return false;
}

// 推进方权重（空轮加权抽推荐用）
const DEF_PUSH = { char: 40, '双方': 25, '外力': 20, user: 15 };

// 落地窗口保护轮数（与引擎 _LANDMAP 一致；雏形预留，不启用占用锁）
const LANDMAP = {
  /* ★ 20261228（promote-pack）：与出厂包 GM事件库-出厂-20261228.json 的「池子落地」逐池对齐；
     包里没写落地的虚拟池（如 日程）沿用旧值或默认 2。 */
  '异地': 3,
  '甜蜜': 2,
  '裂缝': 2,
  '治愈': 2,
  '异常': 2,
  '钩子': 3,
  '主动': 2,
  'meta': 2,
  '番外': 1,
  'IF线': 10,
  '自定义': 2,
  '日常互动': 2,
  '暴雷': 3,
  '日程': 2,
  '互相了解': 2,
  '狗血': 2,
  '日轻': 2,
  '涩涩': 3,
  '超随机': 2,
  '争执·关系': 2,
  '争执·价值观': 2,
  '未知遭遇': 3,
  '恶搞支线': 2,
  '环境动向': 2,
  '突发情况': 1,
  '队友互动': 2,
  '轻松一刻': 2,
  '奇观·幻想风景': 2,
  '人际博弈': 3,
  '日常·通用': 2,
  '脑洞小剧场': 3,
  '资源运转': 2,
  '各种玩梗': 2,
  '超随机·大世界': 1
};

// 一次性事件判定：兼容老字段 once:true 与新写法「打上『一次性』标签」
function gmIsOnce(e) {
  if (!e) return false;
  if (e.once === true) return true;
  const tags = e && e.tags;
  return Array.isArray(tags) && tags.indexOf('一次性') >= 0;
}

// 冷却/题材/屏蔽词过滤（复刻世界书公共头 _NEH.pass）
// 同楼避让仅作用于自动抽签。超随机和画外番外共用固定 ID，比较拼基调前的内容。
function gmSwipeSeen(e, avoid) {
  if (!avoid) return false;
  if (e.id === 'e_rand' || e.id === 'e_rand_world' || e.id === 'e_omake') {
    return avoid.dynamic.some(old => old.id === e.id && (old.t === e.t || (old.t.startsWith(e.t) && /^（(?:标签：|尺度[·参]|基调：)/.test(old.t.slice(e.t.length)))));
  }
  return avoid.ids.has(e.id);
}

// 玩家偏好独立于冷却。动态组合共用 ID，只比较追加标签、尺度和基调前的签文。
function gmChatBlockItem(e) {
  if (!e?.id) return null;
  const id = String(e.id);
  const dynamic = id === 'e_rand' || id === 'e_rand_world' || id === 'e_omake';
  const body = String(e.t || '').split(/（(?:标签：|尺度·|尺度参考·|基调：)/, 1)[0];
  if (dynamic && !body) return null;
  return { id, pool: e.桶 || e.bucket || '自定义', t: dynamic ? body : body.slice(0, 100),
    key: JSON.stringify(dynamic ? [id, body] : [id]) };
}

function gmChatBlockKeys(tree) {
  const list = tree?.本局屏蔽事件;
  return Array.isArray(list) && list.length ? new Set(list.map(x => x.key)) : null;
}

function passEvent(e, N) {
  if (N.cfg?.blockedEventKeys?.has(gmChatBlockItem(e)?.key)) return false;
  if (gmSwipeSeen(e, N.cfg?.swipeAvoid)) return false;
  if (N.cd && Number(N.cd[e.id]) > 0) return false;   // ① 冷却中
  const cfg0 = N.cfg || {};
  if (Array.isArray(cfg0.blocked)) {
    // ② 屏蔽标签（v0.23.0）：事件带了被屏蔽的标签 → 不抽。
    //    ★ 兼容老数据：还没迁成标签的事件只有 tp 字段 → 按映射再判一次。
    /* ★ v0.80.2（用户纠正「双推」后）：屏蔽比较改成**两边都归一**（旧名→新名）再比。
       为什么不在 gmBlockedTags 里双推：那份列表会被面板直接画成标签块 → 用户看到过期标签。
       放在这里：只读比较，不改数据、不进 UI；即使以后导入旧事件包（tags 里还挂着旧名），屏蔽照样生效。 */
    const _normTag = function (n) {
      const s = String(n == null ? '' : n);
      try {
        const m = (typeof GM_COMP_RENAME !== 'undefined') ? GM_COMP_RENAME : null;
        return (m && m[s]) ? String(m[s]) : s;
      } catch (e0) { return s; }
    };
    const tags = (Array.isArray(e.tags) ? e.tags : []).map(_normTag);
    for (let i = 0; i < cfg0.blocked.length; i++) {
      if (tags.indexOf(_normTag(cfg0.blocked[i])) >= 0) return false;
    }
    /* ★ v0.79.3：旧名「对[char]/对{{user}}有意的第三人」已废弃，tp 直接映射到新名，
   否则老事件（tp:'ci'）会被贴回旧名，等于删了又活过来。 */
const TP2TAG = { bujie: '不洁系', nuexin: '虐心系', ci: '竞争者系-NPC方', xiong: '竞争者系-PC方' };
    if (e.tp && TP2TAG[e.tp] && cfg0.blocked.map(_normTag).indexOf(TP2TAG[e.tp]) >= 0) return false;
  } else if (e.tp && e.tp !== 'normal' && !cfg0.tpSoft) {
    // 旧行为（调用方没给 blocked 时）：按 4 个布尔开关判断
    const sw = N.sw || {};
    const ok = (e.tp === 'bujie' && sw._不洁系) || (e.tp === 'nuexin' && sw._虐心系)
      || (e.tp === 'ci' && sw._雌竞系) || (e.tp === 'xiong' && sw._雄竞系);
    if (!ok) return false;
  }
  // ③ 屏蔽词：事件正文里出现这些词就不抽（对所有池生效，对齐 V2.50）
  const mask = String((N.cfg && N.cfg.mask) || '').trim();
  if (mask) {
    const words = mask.split(/[,，、\n\r;；]+/).map(x => x.trim()).filter(Boolean);
    if (words.length) {
      const t = String(e.t || '');
      for (let i = 0; i < words.length; i++) {
        if (t.indexOf(words[i]) >= 0) return false;
      }
    }
  }
  return true;
}

// 组装可用池子（静态 EVENT_DB + 动态池事件，再统一做冷却/题材过滤）
// EVENT_DB 形如 { '日常互动': [ {id,cd,t,...}, ... ], ... }
// dynamicEvents = 动态池生成的事件数组（超随机 e_rand、自定义等），已带 bucket
function buildPool(EVENT_DB, state, dynamicEvents) {
  const N = {
    cd: state.cd || {},
    cfg: state.cfg || {},
    sw: state.sw || {},
  };
  const pool = [];
  const add = (ev, bucket) => {
    if (!ev || !ev.id) return;
    /* ★ v0.74.0（用户 2026-11-23 拍板）：「AI 生成」池**不再参与权重抽签**。
       为什么：它改成走「尝鲜」那条独立通道（概率门之后、权重抽签之前）。
       如果它还留在池里，同一个 AI 事件就有两条进入路径 → 尝鲜百分比永远不准。
       副作用（正面）：第一页不用再给它留一格权重，也不用把它加进「我的故事」。 */
    if (String(bucket || '') === 'AI 生成') { return; }
    const e = Object.assign({}, ev, { bucket: bucket || ev.bucket });
    if (passEvent(e, N)) pool.push(e);
  };
  for (const bucket of Object.keys(EVENT_DB || {})) {
    for (const e of EVENT_DB[bucket]) {
      add(e, bucket);
    }
  }
  for (const e of (dynamicEvents || [])) {
    add(e, e && e.bucket);
  }
  return pool;
}

// 权重加权抽桶
/* ★ v0.75.3（review 建议①）：随机源可注入。
   以前这一层直连 Math.random()，于是「这段剧情会抽到哪个池」在测试里定不死
   （桶内随机早就走 R.pick 了，只有这个入口漏了）。rnd 缺省仍用 Math.random，向后兼容。 */
const GM_SWIPE_FACTOR = 0.15;
function pickBucket(pool, weights, rnd, recent, swipePool) {
  const W = weights || {};
  const byBucket = {};
  for (const e of pool) {
    const k = e.bucket || '日常互动';
    (byBucket[k] = byBucket[k] || []).push(e);
  }
  let tot = 0;
  const bag = [];
  for (const k of Object.keys(byBucket)) {
    // 权重表里没有这个桶时，回退到出厂权重（而不是当 0）。
    // 否则「事件库新加的池子」在旧权重表里缺席 → 权重按 0 → 永远抽不到。
    // ★ 2026-11-21：默认值统一走 gmPoolDefaultWeight —— 面板 gmP1Weights 也用它。
    //   原来这里回退 0、面板回退 10，于是新建池子显示「≈4.2%」却永远抽不到。
    const w = (typeof W[k] === 'number') ? W[k] : gmPoolDefaultWeight(k);
    if (w > 0) { tot += w; bag.push([k, w]); }
  }
  if (tot <= 0 || !bag.length) return null;
  // 逆辛普森指数 = 有效池数。两池 20:2 若直接用 15%，小池在模拟中会从 9% 涨到 25%。
  // 从单一选择到五个等权选择渐进增强，只改本次候选袋，保留玩家的原始权重。
  if ((swipePool || (Array.isArray(recent) && recent.length)) && bag.length > 1) {
    const concentration = bag.reduce((sum, [, w]) => sum + (w / tot) ** 2, 0);
    const strength = Math.min(1, Math.max(0, (1 / concentration - 1) / 4));
    const factors = [0.15, 0.40, 0.70];
    tot = 0;
    for (const item of bag) {
      const age = Array.isArray(recent) ? recent.indexOf(item[0]) : -1;
      // 同楼主动换剧情只压最近一个池；与自然降权取较强者，避免叠乘。
      if (item[0] === swipePool) item[1] *= GM_SWIPE_FACTOR;
      else if (age >= 0 && age < factors.length) item[1] *= 1 - strength * (1 - factors[age]);
      tot += item[1];
    }
  }
  const roll = ((typeof rnd === 'function') ? Number(rnd()) : Math.random()) * tot;
  let acc = 0, bk = bag[0][0];
  for (const [k, w] of bag) { acc += w; if (roll <= acc) { bk = k; break; } }
  return { bk, cand: byBucket[bk] || [] };
}

// 空轮推进方加权抽
function pickActor(aw) {
  const AW = {
    'char': (typeof aw.char === 'number') ? aw.char : 40,
    '双方': (typeof aw['双方'] === 'number') ? aw['双方'] : 25,
    '外力': (typeof aw['外力'] === 'number') ? aw['外力'] : 20,
    'user': (typeof aw['user'] === 'number') ? aw['user'] : 15,
  };
  let tot = 0; const bag = [];
  for (const k of Object.keys(AW)) { const v = Number(AW[k]) || 0; if (v > 0) { tot += v; bag.push([k, v]); } }
  if (tot <= 0) return '双方';
  const roll = Math.random() * tot; let acc = 0, out = bag[0][0];
  for (const [k, v] of bag) { acc += v; if (roll <= acc) { out = k; break; } }
  return out;
}

// 主抽签：返回 { pick, why, actor, forced, diag }
// 参数：
//   EVENT_DB 静态事件库
//   state    { cd, sw, cfg:{prob,w,tpSoft,...}, 强制注入, cal, 暂停 }
//   rng      可选，注入随机数生成器（测试用）—— { prob:()=>, pick:()=>, actor:()=>, bucket:()=>, fresh:()=> }
//            ★ v0.75.3：新增 bucket —— 「抽到哪个池」这一层以前直连 Math.random，现在也可定死。
//   dynPools 可选，动态池事件数组（超随机 e_rand、自定义等，已带 bucket）
function gmPickEvent(EVENT_DB, state, rng, dynPools) {
  const R = rng || {
    prob: () => Math.floor(Math.random() * 100),
    pick: () => Math.random(),
    actor: () => Math.random(),
    bucket: () => Math.random(),    // ★ v0.75.3 抽桶随机源（测试可注入）
    fresh: () => Math.random(),     // ★ v0.74.0 尝鲜用的独立随机源（测试可注入）
  };

  const cfg = state.cfg || {};
  const prob = (cfg.prob != null) ? cfg.prob : 50;
  const weights = cfg.w || DEF_WEIGHTS;
  const paused = state.暂停 === true;
  // ★ 手动抽签（面板「🎲 抽签」按钮）：对齐 V2.50 —— 无视抽签概率门、无视占用锁。
  //   仍然遵守：暂停（由调用方先拦）、冷却、权重、题材开关、屏蔽。
  const manual = state.手动 === true;
  const sw = state.sw || {};
  const cd = state.cd || {};
  const cal = state.cal || [];

  let pick = null, why = '', forced = false;

  // 组装池子（静态 + 动态）
  const poolAll = buildPool(EVENT_DB, { cd, cfg, sw }, dynPools);
  /* ★ v0.70.5（用户 2026-11-23 拍板）：**「我的故事」不再只是显示过滤，而是真的不抽**。
     以前第一页写着某池「未加入」，抽签却照样能从它里面抽出来——界面说的和底层做的两套。
     规则：cfg.myPools 为数组时 = 用户明确挑过的池子（**空数组 = 一个都不要**），
           为 null/缺省 = 从没挑过 → 全部参与（新用户不受影响）。
     只过滤「随机抽签」的来源池；强制注入 / 手写事件本来就不来自池子，不受影响。 */
  const myPools = Array.isArray(cfg.myPools) ? cfg.myPools : null;
  let pool = poolAll;
  if (myPools) {
    pool = poolAll.filter(f => myPools.indexOf(f.bucket) >= 0);
  }

  /* ★ v0.72.0：**顺延机制整体移除**（用户 2026-11-23 拍板「直接不要顺延机制了」）。
     为什么能删干净而不损失能力：
       · 当轮不落地 → 本来就有 `land` 落地窗口（多轮）兜着；
       · 确实不该硬塞 → 协议第四条「落不了怎么办」已经允许写成留白，窗口内任意一轮都能真正落地。
     所以「顺延」只是把同一件事用第二套机制又表达了一遍，而且它依赖模型手抄事件 ID ——
     协议里从头到尾没教过这个字段，调度台却要求「兑现后把这一条删掉」，模型无从不抄对。
     现在：抽到的事件必须在本轮的调度台指令下推进；不再有跨轮预存。 */

  // 强制注入（★ 同上：暂停时也要生效，这才是「注入不受暂停影响」）
  if (!pick) {
    const force = state.强制注入 || null;
    if (force && force.t) {
      // ★ tags 必须一起带过来：注入的事件也要拼「（标签：…）」（一次性/涩涩-尾部 这类提示就在标签里）。
      //   以前这里漏了 tags → 面板抽到/注入的事件都不带标签提示，只有自动抽签的带。
      pick = { id: force.id || 'e_force', cd: force.cd || 12, t: force.t, bucket: force.桶 || '自定义',
               hint: '', __fromForce: true, act: force.act, tp: force.tp, scale: force.scale,
               scaleTag: force.scaleTag, land: force.land, note: force.note,
               tags: (Array.isArray(force.tags) && force.tags.length) ? force.tags.slice() : undefined,
               // ★ v0.75.1：锁定/注入要带上子风味归属，否则余韵按父池算（与当轮承诺不一致）
               sub: force.sub, flavor: force.flavor, __flavorScale: force.__flavorScale,
               sourcePool: force.sourcePool,
               /* ★ v0.79.6（review 指出、已核实）：这两个标记必须跟着强制注入走。
                  以前手写字段列表漏了它们 → 面板抽到「轻喜剧异常 / 相爱相杀」再点注入，
                  gmApplyFlavorScale 第一句就 return（判据不是 'pool'），
                  于是仍按父池高/中尺度渲染，还按高烈度进余韵停抽 ——
                  与「点注入就该按这条的专属尺度演」的承诺相反。
                  非 pool 来源（事件自带尺度）原样带过来也不会误覆盖。 */
               __scaleFrom: force.__scaleFrom,
               __landFromScale: (force.__landFromScale === true) ? true : undefined,
               // ★ v0.38.4：锁定/沿用抽签槽时，force.t 已经是拼过基调/尺度的版本 → 带上标记，
               //   否则下一轮 gmApplyTail 会再拼一遍（同一段说明出现两次）。
               tailApplied: (force.tailApplied === true),
               once: gmIsOnce(force) };
      why = force.来源 ? String(force.来源) : '自抽签';
      forced = true;
    }
  }

  // 生日/高优先日程（穿透占用锁）
  if (!pick && !paused && cal.length > 0) {
    const hi = cal.find(x => x && x.hi);
    if (hi) { pick = hi; why = '生日·优先'; }
  }

  // 常规抽签（★ 落地窗口保护：占用锁未清空时，不抽新事件）
  // ★ 手动抽签例外：面板按钮点一次就该出一条，不受占用锁与概率门限制（对齐 V2.50）
  const locked = !manual && !!(state.占用 && Number(state.占用.剩余) > 0);
  /* ★ v0.70.6 平缓余韵期：刚落地了高冲击事件（高尺度/涩涩/暴雷/狗血/钩子/主动/争执）→
     接下来 N 轮**不随机抽签**，让模型把镜头放在余韵与后续反应上。
     · 只停「随机抽签」：生日、你亲手注入的事件都照常（那些是你明确要的）。
     · 面板 🎲 手动抽签也照常（你主动点就是要一条）。 */
  const quietLeft = (!manual && !pick) ? Math.max(0, Number(state.静默 || 0) || 0) : 0;
  if (quietLeft > 0) { why = '平缓余韵期·剩' + quietLeft + '轮'; }
  const d100 = manual ? 0 : R.prob();
  if (!pick && !paused && !locked && quietLeft <= 0 && (manual || d100 < prob)) {
    /* ★ v0.74.0 尝鲜（用户方案，2026-11-23）：
       ① 概率门先过（上面这个 if 条件）
       ② 抽到了 → 按「尝鲜 %」决定要不要直接从「AI 生成」池随机拿一条
       ③ 没走尝鲜 → 按池权重抽（原有逻辑）

       为什么这样最干净：
         · 不按题材匹配 → 「某个题材还没有 AI 事件」这种边缘情况自动不存在；
         · AI 池不参与权重抽签（见 buildPool）→ 没有双重计数；
         · 尝鲜**只认「我的故事」名单**（v0.75.0）：你把某题材移出后，
           它的 AI 事件也不会被尝鲜捡回来 —— 与常规抽签的承诺一致。
           名单为空数组 = 一个都不要，这时整段跳过。
       抽到的 AI 事件用**它自己的 sourcePool 当题材**，所以落地轮数/余韵/收编
       都按"它真正属于哪个池"算（例：真名就叫「裂缝」，不是「AI 生成」）。 */
    const freshPct = manual ? 0 : Math.max(0, Math.min(100, Number(state.尝鲜 || 0) || 0));
    if (freshPct > 0 && !(myPools && myPools.length === 0)) {
      try {
        const aiAll = (EVENT_DB && Array.isArray(EVENT_DB['AI 生成'])) ? EVENT_DB['AI 生成'] : [];
        const rFresh = (typeof R.fresh === 'function') ? R.fresh : Math.random;
        if (aiAll.length && rFresh() * 100 < freshPct) {
          const N2 = { cd: state.cd || {}, cfg: state.cfg || {}, sw: state.sw || {} };
          const cands = aiAll.filter(function (e) {
            if (!e || !e.id || !passEvent(e, N2)) { return false; }
            if (myPools) {
              const src = String(e.sourcePool || '');
              if (!src || myPools.indexOf(src) < 0) { return false; }
            }
            return true;
          });
          if (cands.length) {
            // 尝鲜绕过 pickBucket，最近池也只保留 15% 的相对机会。
            const latest = cfg.swipeAvoid?.pool;
            let hit;
            if (latest && cands.some(e => (e.sourcePool || '日常互动') === latest)) {
              const weight = e => (e.sourcePool || '日常互动') === latest ? GM_SWIPE_FACTOR : 1;
              let roll = rFresh() * cands.reduce((sum, e) => sum + weight(e), 0);
              hit = cands.find(e => (roll -= weight(e)) < 0) || cands[cands.length - 1];
            } else hit = cands[Math.floor(rFresh() * cands.length)];
            pick = Object.assign({}, hit, {
              bucket: String(hit.sourcePool || '日常互动'),
              __fresh: true,
            });
            why = '尝鲜·AI新写（' + pick.bucket + '）';
          }
        }
      } catch (eF) { console.warn('[GM引擎][尝鲜] 取值失败（回退常规抽签）：', eF); }
    }
    if (!pick && pool.length > 0) {
      const r = pickBucket(pool, weights, R.bucket, cfg.recentPools, cfg.swipeAvoid?.pool);
      if (r && r.cand.length) {
        pick = r.cand[Math.floor(R.pick() * r.cand.length)];
        pick = Object.assign({}, pick, { bucket: r.bk });
        why = '随机·' + r.bk + '桶';
      }
    }
  }

  // 落地窗口 land（占用锁轮数：land = 含抽中当轮在内的总保护轮数）
  // ★ v0.38.2：轮数与「尺度烈度」解耦 —— 轮数优先跟「池子/方向的演出节奏」走，尺度只在都没配时兜底。
  //   优先级：事件自带 land（AI 事件按方向写好的）> 池子设置 gm_pool_land > 内置 LANDMAP > 尺度档位(低1/中2/高3) > 2
  //   （v0.38.1 之前这里是「尺度标签轮数」排在池子前面，导致日轻/番外/涩涩这类节奏和烈度不一致的池子打架。）
  if (pick) {
    /* ★ v0.79.6（review 指出、已核实）：一次性标记必须落到 pick 上。
       为什么以前会漏：出厂数据里的一次性事件只标了 `tags:["一次性"]`，没有 `once:true` 字段。
       而这里只有「强制注入」那条分支写了 `once: gmIsOnce(force)`，
       随机抽签 / 尝鲜两条路径是直接搬池对象的副本 → pick.once 恒 undefined。
       另一边 gmApplyTail 的 SKIP_NAME 又把「一次性」标签跳过（它以为渲染层会单独输出这一行），
       于是**两处都没说**：主模型完全不知道这是一次性事件，抽完照常当普通事件演。
       修法：在这里统一判定一次，覆盖所有来源；渲染层再用 gmIsOnce 兜一层（见 gm-render.js）。 */
    pick.once = gmIsOnce(pick);
    // 每条抽中的事件必带一个尺度标签（同步解析，供渲染用）
    if (!pick.scaleTag && typeof gmResolveScaleTagSync === 'function') {
      try {
        /* ★ v0.78.0：记下这个尺度是「事件自己写的」还是「按池默认推出来的」。
           子风味（口味）自带的尺度只允许覆盖后一种 → 见 gmPickApplyFlavorScale。
           ⚠ 判据必须在**赋值之前**取：赋值之后 pick.scaleTag 已经有值，
             gmPickOwnScale 会一律判成"自带"，这个标记就永远标不上（等于没修）。 */
        const _own = gmPickOwnScale(pick);
        pick.scaleTag = gmResolveScaleTagSync(pick.bucket, pick);
        if (pick.scaleTag && !_own) { pick.__scaleFrom = 'pool'; }
      } catch (e) {}
    }
    const ownLand = (pick.land != null && isFinite(Number(pick.land)) && Number(pick.land) > 0);
    if (!ownLand) {
      let lb = null;
      // ② 池子设置（「内容」页「落地轮数」输入框）
      const lo = (state.落地窗口 && typeof state.落地窗口[pick.bucket] === 'number') ? state.落地窗口[pick.bucket] : null;
      if (lo != null) { lb = lo; }
      // ③ 内置默认（LANDMAP 本来就是按演出节奏配的：日轻2、番外1、涩涩3、meta1…）
      if (lb == null && typeof LANDMAP[pick.bucket] === 'number') { lb = LANDMAP[pick.bucket]; }
      // ④ 都没配才用尺度档位兜底
      if (lb == null && pick.scaleTag && typeof gmScaleLandOf === 'function') {
        const sl = gmScaleLandOf(pick.scaleTag);
        /* ★ v0.78.0：记下"轮数是从尺度推出来的"——子风味换掉尺度时，这个轮数要跟着重算，
           否则会出现「尺度已按口味改成低、落地却是高尺度的 3 轮」这种自相矛盾。 */
        if (sl > 0) { lb = sl; pick.__landFromScale = true; }
      }
      pick.land = (typeof lb === 'number') ? lb : 2;
    }
    // 把尺度标签挂进 tags，让 gmApplyTail 拼「（尺度·高·越界与破局：…）」
    if (pick.scaleTag) {
      const arr = Array.isArray(pick.tags) ? pick.tags.slice() : [];
      if (arr.indexOf(pick.scaleTag) < 0) { arr.push(pick.scaleTag); }
      pick.tags = arr;
    }
  }

  // 推进方（v0.53.1）：事件的「推进方-*」标签优先 → 其次事件 act 字段（老数据）→ 空轮按权重抽
  let actor = null;
  if (!paused) {
    let tagAct = '';
    if (pick && Array.isArray(pick.tags)) {
      for (const nm of pick.tags) {
        if (String(nm || '').indexOf('推进方-') === 0) { tagAct = String(nm); break; }
      }
    }
    if (tagAct) {
      actor = tagAct;
    } else if (pick && pick.act) {
      actor = String(pick.act);
    } else if (!pick) {
      /* ★ v0.80.0（review 指出、已核实）：只在「真正的空轮」抽推进方。
         占用锁生效中（多轮事件落地中）与平缓余韵期**不是空轮** —— 那里已经有事件在处理，
         再塞一个随机推进方会与正在演的事打架：调度台会多出一行「▍推进方：外力」，
         模型可能真的在事件中途插一个外力介入。
         面板上「空轮推进方」的说明写的就是「这一轮没抽到外部事件时」，
         所以这里必须按 locked / quietLeft 排除，否则说的和做的两套。 */
      if (!locked && quietLeft <= 0) {
        actor = pickActor(state.推进权重 || DEF_PUSH);
      }
    }
  }

  // 诊断信息
  const diag = {
    pool: pool.length, cal: cal.length, prob,
    roll: d100, paused, forced, locked, manual,
    occupied: !!(state.占用 && Number(state.占用.剩余) > 0),  // 真实占用锁状态（manual 时不被忽略，仅供显示）
    picked: pick ? pick.id : null, actor,
  };

  return { pick, why, actor, forced, diag, pool };
}

export { gmPickEvent, buildPool, passEvent, pickBucket, pickActor, DEF_WEIGHTS, DEF_PUSH, LANDMAP, gmPoolDefaultWeight, gmPickOwnScale };
