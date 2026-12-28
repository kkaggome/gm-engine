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
const SUPER_TPL =
  '【超随机小剧场 · 本轮已抽定，不得换题】\n题材＝{题材}\n基调＝{基调}' +
  '\n落地内容＝{落地内容}\n\n以题材为由头、基调为色调、落地内容为硬要求，在当前剧情里落地。' +
  '\n★ 落地内容必须真的发生、且可以被指认（读者能说出「他做了什么」）' +
  '\n若与当前场景看似不兼容时合理「变形」，但题材和基调需要体现、落地内容需要实际落地。';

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

export { genRandomEvent, SUPER_TPL, RAND_SFW, RAND_NSFW, RAND_TONES, RAND_ACTS, gmRandSuperCfg, OMAKE_TYPES, OMAKE_TPL, gmOmakeCfg, genOmakeEvent };
