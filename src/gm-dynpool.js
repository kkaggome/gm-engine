// GM 调度引擎 · 动态池生成器（运行时生成事件，不写死）
// 复刻世界书里的动态机制池：超随机、自定义（节日日程晚点补）。

// ── 超随机小剧场（题材×基调×落地内容 三组词随机组合）──
const RAND_SFW = ['日常意外','深夜长谈','近距离接触','误会风波','记忆碎片','身份错位','占有欲显现','异地思念',
  '嫉妒吃醋','公共场合接触','密闭空间共处','角色扮演游戏','睡前絮语','意外相遇','失控边缘','吊桥效应',
  '秘密暴露','赌约惩罚','醉后真言','温柔陷阱','追逐游戏','真心话大冒险','婚姻蜜月','吵架冷战',
  '旧物与回忆','AI自由命题：要求迷人有趣大胆叛逆创意'];
const RAND_NSFW = ['湿身play','隔远操控','涩涩幻想','占有圈地','边缘行为','公共场合擦边','裸体按摩',
  '成人用品探险','偷窥与被偷窥','背德越界','涩涩日记','在线涩聊','文爱','BDSM'];
const RAND_TONES = ['炽热滚烫','暧昧缱绻','轻松解压','甜腻黏糊','温柔治愈','恐慌不安','张力试探','直白浓烈',
  '心酸苦涩','黑色幽默','病娇重力','荒诞离奇','文艺忧伤','暴力温柔','相爱相杀','惊险刺激','低俗搞笑'];
const RAND_ACTS = ['一个吻','一句真话','一条留言','一个谎言','一次拥抱','一滴眼泪','一次失言','一件礼物','一场争吵',
  '一次越界','一次离开','一句道歉','一个承诺','一片痕迹','一次醉酒','一个发现','一通电话','一声叹息',
  '一个秘密','一种渴','一片温度','一个答案','一个名字','一把钥匙','一次触碰','一段音乐','一个习惯',
  '一个借口','一点心疼','一个邀请','一个微笑','一场误会','一次游戏','一条规则','一张纸条'];

function pick1(arr, rnd) { return arr[Math.floor((rnd || Math.random)() * arr.length)]; }

/* ── 括号感知的词表切分器（v1.1.11 修复番外 OMAKE_TYPES[0] 括号内中文逗号被切碎的 Bug）──
   · depth > 0（处于（…）或 (...) 内）时，绝不按逗号/顿号切分（仅换行重置并切分）；
   · lineMode = true（用于番外「画外类型」等长句词条）：顶层仅按换行与顿号「、」切分，绝不按句内逗号「，/,」切分；
   · lineMode = false（用于超随机短词表）：顶层按换行、顿号、中英文逗号切分，同时保护括号内的逗号。 */
function gmDynSplit(text, lineMode) {
  const s = String(text == null ? '' : text);
  const out = [];
  let buf = '', depth = 0;
  const push = () => {
    const t = buf.trim();
    if (t && out.indexOf(t) < 0) out.push(t);
    buf = '';
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\n' || ch === '\r') { depth = 0; push(); continue; }
    if (ch === '（' || ch === '(') { depth++; buf += ch; continue; }
    if ((ch === '）' || ch === ')') && depth > 0) { depth--; buf += ch; continue; }
    if (depth === 0 && (ch === '、' || (!lineMode && (ch === ',' || ch === '，')))) { push(); continue; }
    buf += ch;
  }
  push();
  return out;
}

/* ── 超随机：用户可编辑的覆盖（v0.34.0）──
   global gm_rand_super = { cd, nsfw, 题材:[], NSFW:[], 基调:[], 落地:[] }
   没填的项用代码里的默认词表（= 原世界书 500676 的词）。 */
function gmRandSuperCfg(map) {
  const u = (map && typeof map === 'object') ? map : {};
  const arr = (v, def) => (Array.isArray(v) && v.filter(Boolean).length) ? v.filter(Boolean) : def;
  return {
    cd: (typeof u.cd === 'number' && u.cd > 0) ? u.cd : 5,
    nsfw: (u.nsfw === false) ? false : true,
    tpl: (typeof u.tpl === 'string' && u.tpl.trim()) ? u.tpl : SUPER_TPL,
    题材: arr(u['题材'], RAND_SFW),
    NSFW: arr(u['NSFW'], RAND_NSFW),
    基调: arr(u['基调'], RAND_TONES),
    落地: arr(u['落地'], RAND_ACTS),
  };
}

// 超随机正文模板（v0.35.0 可编辑）：{题材} {基调} {落地内容} 会被替换
const SUPER_TPL_OLD =
  '【超随机小剧场 · 本轮已抽定，不得换题】\n题材＝{题材}\n基调＝{基调}' +
  '\n落地内容＝{落地内容}\n\n以题材为由头、基调为色调、落地内容为硬要求，在当前剧情里落地。' +
  '\n★ 落地内容必须真的发生、且可以被指认（读者能说出「他做了什么」）' +
  '\n若与当前场景看似不兼容时合理「变形」，但题材和基调需要体现、落地内容需要实际落地。';
const SUPER_TPL =
  '【超随机小剧场 · 本轮已抽定，不得换题】\n题材＝{题材}｜基调＝{基调}｜落地内容＝{落地内容}' +
  '\n\n将三项揉进当下顺理成章的同一桩行动或处境中一并兑现（落地内容须真实发生；题材和基调取神忘形化作底色和情绪方向，与当前情况和人设不合理时进行变形）。' +
  '\n★ 不拆成多件孤立小事硬凑字面打卡，不在旁白直接贴标签点题（变形对应关系仅记入 GM笔记）。';

// 生成超随机事件（受 e_rand 冷却控制）
function genRandomEvent(state, rnd, cfgMap) {
  const c = gmRandSuperCfg(cfgMap);
  const nsfwTopic = ((state && state.cfg && state.cfg.nsfwTopic) !== false) && (c.nsfw !== false);
  const pool2 = nsfwTopic ? c['题材'].concat(c['NSFW']) : c['题材'];
  const tk = pick1(pool2, rnd);
  const tn = pick1(c['基调'], rnd);
  const ta = pick1(c['落地'], rnd);
  const body = String(c.tpl)
    .split('{题材}').join(tk)
    .split('{基调}').join(tn)
    .split('{落地内容}').join(ta);
  return { id: 'e_rand', cd: c.cd, bucket: '超随机', t: body };
}

/* ── 番外：画外类型（v0.34.0 补上，原机制在 uid=6843 附近的 _omkTypes）──
   随机抽一个「类型」，套一段固定文案。global gm_omake = { on, cd, types:[], tpl } */
const OMAKE_TYPES = [
  '回望感慨（假设两人HE了。立足于故事结束后，两人在一起的时候的视角回望。也可以立足现在回顾过去）',
  '购买记录与购物车', '搜索与浏览记录', '播放列表', '观察日记',
  '第三方视角的一天', '采访', '多人群聊', '八卦报道', '直播弹幕', '穿搭喜好或推荐',
  '写给自己的信', '时间胶囊', '造物手记', '外号罐', '恋爱说明书', '香水配方',
  '便当', '安抚物', '职业评价', '问卷与测试', '报告与年度总结',
  '通知栏与未读消息', '电子桌面与文件', '播客电台', '物流追踪',
  '规则与守则', '旧录像带', '梦境记录', '私藏清单'
];

const OMAKE_TPL =
  '【本轮番外·画外】类型＝{类型}\n' +
  '在正文之外另起一段【画外】，用这个类型讲一件事情，可以和主线无关，但需要和出场人物有关。' +
  '可以是角色（尤其是char）私下的那一面。也许是一个瞒着谁的东西、一次没说出口的动作，或者一段被藏起来的记录，等等。画外信息只给读者，{{user}} 不知道；之后要在主线里被发现才能使用。\n' +
  '① 需要交出至少一条主线里拿不到的信息。\n' +
  '② 具体到看得见，禁止用概述带过。';

function gmOmakeCfg(map) {
  const u = (map && typeof map === 'object') ? map : {};
  const types = (Array.isArray(u.types) && u.types.filter(Boolean).length) ? u.types.filter(Boolean) : OMAKE_TYPES;
  return {
    on: (u.on === false) ? false : true,
    cd: (typeof u.cd === 'number' && u.cd > 0) ? u.cd : 10,
    types: types,
    tpl: (typeof u.tpl === 'string' && u.tpl.trim()) ? u.tpl : OMAKE_TPL,
  };
}

function genOmakeEvent(cfgMap, rnd) {
  const c = gmOmakeCfg(cfgMap);
  if (!c.on) return null;
  const type = pick1(c.types, rnd);
  return { id: 'e_omake', cd: c.cd, bucket: '番外', t: String(c.tpl).split('{类型}').join(type) };
}

/* ── 超随机·大世界（v1.1.11：独立大成功/大失败极值槽 + 常态骰面 × 遭遇切口 × 走向与落点）──
   global gm_rand_world = { cd, critGood, critBad, 骰面:[], 大成功:[], 大失败:[], 遭遇:[], 落点:[], tpl } */
const RAND_WORLD_DICE = [
  '顺风得利', '事半功倍', '利落达成', '意外捡漏', '超常发挥', '福至心灵',
  '波澜不惊', '按部就班', '中规中矩', '寻常顺手', '不过不失',
  '擦边险过', '有惊无险', '虚惊一场', '塞翁失马', '歪打正着', '得非所求',
  '带价成事', '以耗换果', '险中求成', '将错就错',
  '受阻卡壳', '扑了个空', '打草惊蛇', '白忙一场', '出个小岔'
];

const RAND_WORLD_CRIT_GOOD = [
  '无损白嫖', '双倍收获', '化害为利', '神来之笔', '摸清窍门', '震慑全场', '顺手除患',
  '天时护体', '一步到位', '意外横财', '借力破局', '满载而归', '绝处逢生', '完美隐匿'
];

const RAND_WORLD_CRIT_BAD = [
  '核心损毁', '后路断绝', '行踪彻底暴露', '重伤或反噬', '家底重创', '引狼入室', '底牌穿帮',
  '孤立无援', '落入圈套', '连锁崩盘', '致命误判', '结下死怨', '险境贴脸', '横遭嫁祸'
];

const RAND_WORLD_ENC = [
  '随身器物', '耗材', '残骸', '封闭容器', '备用藏点', '零配件', '防身家伙', '照明与热源', '饮食与水源', '旧物件', '载具与脚力', '行囊配重',
  '路边杂物', '家具陈设', '日常器皿', '旧衣与布料', '一段路途', '灰尘与杂草', '路人', '随口闲谈', '吃食', '角落', '虫鸟', '生活废品',
  '死角', '岔路', '门锁与关卡', '高处视野', '地形起伏', '天气变化', '声响与回音', '气味与痕迹', '光线明暗', '地貌异动', '落脚处', '撤离路线',
  '前人留痕', '记录与留档', '路标与暗记', '截获风声', '本地规矩', '坊间传闻', '规律与空档', '真假口风', '旧日契据', '地图盲区', '时间差', '禁忌边界',
  '过路外人', '行商与换物', '同行搭档', '暗处视线', '巡逻与盘查', '潜伏异动', '小活物', '旧识回响', '旁人搭手', '立场试探', '身体直觉', '突发灵光'
];

const RAND_WORLD_OUTCOME = [
  '表里如一', '直来直去', '顺理成章', '平淡无奇', '纯粹巧合', '原样照旧', '各忙各的', '不了了之', '实打实干', '一如预期',
  '假象露底', '两方相撞', '旧因新果', '限时窗口', '信息不对称', '移花接木', '土法偏门', '明牌二选一', '顺藤摸瓜', '物极必反', '暗度陈仓', '反客为主', '意外共鸣', '顺水推舟', '隔墙有耳', '真假掺半', '旁人弃物', '错位需求', '认错目标', '替罪挡灾', '留一手底牌', 'AI自由命题',
  '一件日用品', '半截吃食', '一处歇脚点', '一句闲话', '一样小物', '一点水或柴火', '一件旧物', '一处痕迹', '一块路牌', '一阵风声', '一件工具', '一顿热饭', '一次修整', '一点零碎',
  '一处暗格', '一枚零件', '一句实话', '一串暗记', '一件替身物', '一道声响', '一笔交换', '一条近道', '一样旧器', '一次默契', '一段空档', '一条规矩', '一处死角', '半截线索', '一把钥匙或凭证', '一份补给', '一处破绽', '一笔旧账', '一只活物', '一道封条或锁扣', '一份手记', '一处余温', '一道伪装', '一笔筹码', '一处裂隙', '一句提醒'
];

const WORLD_SUPER_TPL =
  '【超随机·大世界 · 本轮事件骰已定】\n骰面＝{骰面}\n遭遇＝{遭遇}\n走向与落点＝{落点}\n\n' +
  '以遭遇为切口、骰面定义这桩事件本身的成色与顺逆、走向与落点为具体落脚处，紧贴当前场景落地。\n' +
  '★ 边界铁律（只管事件降临，不管后续应对）：骰面只决定「本桩外部变数或境遇本身是怎么发生的」（可顺着 {{user}} 当前动作引出，也可作为迎面发生之事的性质），严禁越权接管或预判 {{user}} 针对该事件做出的后续应对是成是败（若处于多轮窗口且前轮已引出该状况，后续轮次仅顺应 {{user}} 的应对正常推演，不得重复套用负向骰面）。\n' +
  '★ 烈度与落点：\n' +
  '① 落点须在正文中真实发生且可被指认；抽中平实或不拐弯词条时如实平淡写出，严禁强行加戏反转。\n' +
  '② 抽中正向得利或【大成功】时，实质好处与破局红利须干净落袋，严禁借高压恐怖氛围暗埋背刺陷阱。\n' +
  '③ 抽中常态小挫时仅写局部小磕绊；但若抽中【大失败】，事件降临时须制造真切肉痛的实质损失、防线崩口或局势恶化，严禁拿小乌龙轻飘糊弄（仅留一线止损求生余地，不当场死档；之后怎么拆招止损完全交给 {{user}}）。不搭时合理变形。';

function gmRandWorldCfg(map) {
  const u = (map && typeof map === 'object') ? map : {};
  const arr = (v, def) => (Array.isArray(v) && v.filter(Boolean).length) ? v.filter(Boolean) : def;
  const pct = (v, def) => {
    if (v === undefined || v === null || v === '') return def;
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : def;
  };
  const cdNum = Number(u.cd);
  return {
    cd: (Number.isFinite(cdNum) && cdNum > 0) ? Math.min(999, Math.max(1, Math.round(cdNum))) : 5,
    critGood: pct(u.critGood, 6),
    critBad: pct(u.critBad, 4),
    骰面: arr(u['骰面'], RAND_WORLD_DICE),
    大成功: arr(u['大成功'], RAND_WORLD_CRIT_GOOD),
    大失败: arr(u['大失败'], RAND_WORLD_CRIT_BAD),
    遭遇: arr(u['遭遇'], RAND_WORLD_ENC),
    落点: arr(u['落点'], RAND_WORLD_OUTCOME),
    tpl: (typeof u.tpl === 'string' && u.tpl.trim()) ? u.tpl : WORLD_SUPER_TPL,
  };
}

function genWorldRandomEvent(state, rnd, cfgMap) {
  const c = gmRandWorldCfg(cfgMap);
  const rf = rnd || Math.random;
  const roll = rf() * 100;
  let dice;
  if (c.critGood > 0 && roll < c.critGood) {
    dice = '大成功 · ' + pick1(c['大成功'], rf);
  } else if (c.critBad > 0 && roll < c.critGood + c.critBad) {
    dice = '大失败 · ' + pick1(c['大失败'], rf);
  } else {
    dice = pick1(c['骰面'], rf);
  }
  const enc = pick1(c['遭遇'], rf);
  const out = pick1(c['落点'], rf);
  const body = String(c.tpl)
    .split('{骰面}').join(dice)
    .split('{遭遇}').join(enc)
    .split('{落点}').join(out);
  return { id: 'e_rand_world', cd: c.cd, bucket: '超随机·大世界', t: body };
}

function gmDynPackDefaults() {
  return {
    '超随机': gmRandSuperCfg({}),
    '超随机·大世界': gmRandWorldCfg({}),
    '番外': gmOmakeCfg({}),
  };
}

function gmDynNormalizeOne(pool, raw) {
  if (pool === '超随机') return gmRandSuperCfg(raw);
  if (pool === '超随机·大世界') return gmRandWorldCfg(raw);
  if (pool === '番外') return gmOmakeCfg(raw);
  return null;
}

export { gmDynSplit, gmDynPackDefaults, gmDynNormalizeOne, genRandomEvent, SUPER_TPL, RAND_SFW, RAND_NSFW, RAND_TONES, RAND_ACTS, gmRandSuperCfg, OMAKE_TYPES, OMAKE_TPL, gmOmakeCfg, genOmakeEvent, RAND_WORLD_DICE, RAND_WORLD_CRIT_GOOD, RAND_WORLD_CRIT_BAD, RAND_WORLD_ENC, RAND_WORLD_OUTCOME, WORLD_SUPER_TPL, gmRandWorldCfg, genWorldRandomEvent };
