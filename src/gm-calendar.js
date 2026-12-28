// GM 调度引擎 · 节日/生日日程（复刻世界书 6843 事件池·节日日程 v6）
// 生日和节日都是日程提示，不参与抽签、占用或事件冷却。

// ── ② 公历节日表（起/止=[月,日]，法定=放假天数，0=非法定只作氛围）──
const PERIOD = [
  { id:'h_元旦',   名:'元旦',       起:[1,1],   止:[1,1],   法定:1, 文:'元旦前后。新的一年刚翻开，日历本身就有"重新开始"的暗示：许个愿、立个flag、给很久没联系的人发一条祝福。这是最适合"第一次主动"的背景。' },
  { id:'h_情人节', 名:'情人节',     起:[2,14],  止:[2,14],  法定:0, 文:'情人节。花店、巧克力广告、成双成对的人。这一天本身就是一个提问——"我们算什么"。有人在这一天得到答案，有人选择装作没看见。' },
  { id:'h_白色',   名:'白色情人节', 起:[3,14],  止:[3,14],  法定:0, 文:'白色情人节。按习惯这是回礼的日子：一个月前收到过什么的人，都欠一个回应；没收到过的人也没法完全无视这天的空气。' },
  { id:'h_愚人',   名:'愚人节',     起:[4,1],   止:[4,1],   法定:0, 文:'愚人节。今天说的话可以不算数，于是真话有了藏身之处——玩笑是最安全的试探，被拒绝了还能笑着补一句"开玩笑的"。' },
  { id:'h_清明',   名:'清明节',     起:[4,5],   止:[4,5],   法定:1, 文:'清明。扫墓、回乡、踏青，空气里有雨和青草的味道。这是个往回看的日子：想起谁不在了、谁很久没见了，也想起自己是怎么走到今天的。' },
  { id:'h_劳动节', 名:'五一黄金周', 起:[5,1],   止:[5,5],   法定:5, 文:'五一假期。难得的连休：出行、返乡、街上人多、到处在做活动。日常节奏被假期打乱，空闲变多，人对彼此的距离会比平时更敏感。' },
  { id:'h_儿童节', 名:'儿童节',     起:[6,1],   止:[6,1],   法定:0, 文:'儿童节。这一天大家心照不宣地允许自己幼稚一点：怀旧、吃点甜的、看小时候的东西。' },
  { id:'h_国庆',   名:'国庆节',     起:[10,1],  止:[10,7],  法定:7, 文:'国庆长假。整座城市都在流动——车站、景区、高速。假期长到足以发生很多事，也长到足以让人想清楚一些事。' },
  { id:'h_万圣夜', 名:'万圣夜',     起:[10,31], 止:[10,31], 法定:0, 文:'万圣节前后。变装和面具提供了一层保护色，人藏在角色里做平时不敢做的事。夜里比平时更热闹，也更暧昧。' },
  { id:'h_平安夜', 名:'平安夜',     起:[12,24], 止:[12,24], 法定:0, 文:'平安夜。街上到处是灯和音乐，便利店里堆着包装好的礼物。晚上八点之后，一个人走在街上和两个人走在街上，是两件事。' },
  { id:'h_圣诞',   名:'圣诞节',     起:[12,25], 止:[12,25], 法定:0, 文:'圣诞节。彩灯、橱窗、暖气里的暖光。这是最适合送出礼物、也最容易意识到自己身边没有人的日子。' },
  { id:'h_跨年',   名:'跨年',       起:[12,31], 止:[12,31], 法定:0, 文:'年末最后一天。倒数、烟花、聚会。所有的"今年一定要"和"明年再说"，都会在这一夜结算。' }
];

// ── ③ 农历节日表（v0.30.0：只写「农历月/日」，每年公历日期自动算）──
//   除夕是特例：按「春节前一天」算（腊月只有 29/30 天，不能写死）
//   农历换算表在下面 ④，数据来自 chinese-days(MIT) 的 LUNAR_INFO
const LUN = [
  { id:'h_除夕', 名:'除夕',   除夕:true, 前:0, 后:0, 法定:0,
    文:'除夕。年夜饭、守岁、零点的鞭炮。一年里最不适合独处的夜晚，也最容易想起"少了谁"的夜晚。' },
  { id:'h_春节', 名:'春节',   农历:[1,1],  前:3, 后:4, 法定:7,
    文:'春节。一年里最重的节日：返乡、团圆饭、红包、走亲访友。"有没有对象"这类问题会被反复问起，而回答往往是沉默，或者一句"到时候再说"。' },
  { id:'h_元宵', 名:'元宵节', 农历:[1,15], 前:0, 后:0, 法定:0,
    文:'元宵节，春节的尾巴。灯会、汤圆、猜灯谜。灯笼下人多，走散和重逢都发生在人群里。' },
  { id:'h_龙头', 名:'龙抬头', 农历:[2,2],  前:0, 后:0, 法定:0,
    文:'二月二龙抬头。理发店排队、吃春饼、天气开始转暖。老话说这天之后可以抬头了——剪个头发、换身衣服，或者做一件一直没敢做的事。' },
  { id:'h_端午', 名:'端午节', 农历:[5,5],  前:0, 后:0, 法定:1,
    文:'端午。粽子的味道、艾草、江边的鼓声。这是个讲究"安康"的节日，人们互道平安——有些话借着习俗说出来，比平时容易。' },
  { id:'h_七夕', 名:'七夕',   农历:[7,7],  前:0, 后:0, 法定:0,
    文:'七夕。传说里一年只见一次的日子，所以这一天谈"距离"和"重逢"格外自然。' },
  { id:'h_中元', 名:'中元节', 农历:[7,15], 前:0, 后:0, 法定:0,
    文:'中元节。街边烧纸的火光、忽然安静下来的风。这天最适合想起已经不在的人——也最适合把平时绕开的话说出口。' },
  { id:'h_中秋', 名:'中秋节', 农历:[8,15], 前:0, 后:0, 法定:1,
    文:'中秋。月亮最圆的几天，"团圆"是这个季节默认的主题。对关系还没落定的人来说，这个词本身就是一种逼问。秋天的夜里凉下来，站在外面会想靠近点什么。' },
  { id:'h_重阳', 名:'重阳节', 农历:[9,9],  前:0, 后:0, 法定:0,
    文:'重阳。秋天最深的时候，讲究登高和敬老。风里有落叶的味道。' },
  { id:'h_腊八', 名:'腊八',   农历:[12,8], 前:0, 后:0, 法定:0,
    文:'腊八。粥铺的香味整条街都闻得到，年味从这天开始真正起来。天冷，人容易想找个人一起喝碗热的。' },
  { id:'h_小年', 名:'小年',   农历:[12,23], 前:0, 后:0, 法定:0,
    文:'小年。扫尘、祭灶、开始收拾屋子准备过年。嘴上说"就这么过吧"，手上却在把家里弄干净——像在等什么人回来。' }
];

// ── ③b 农历换算（v0.30.0）──
// LUNAR_INFO：1900–2100 每年一个 16 进制值（闰月 + 各月大小）。
// 数据来源：chinese-days (MIT) https://github.com/vsme/chinese-days
// 算法：以 1900-01-31（农历 1900 正月初一）为基准，逐月累加天数。
const LUNAR_INFO = [
  0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
  0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
  0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
  0x06566,0x0d4a0,0x0ea50,0x06e95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
  0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
  0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
  0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
  0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
  0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
  0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x055c0,0x0ab60,0x096d5,0x092e0,
  0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
  0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
  0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
  0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
  0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
  0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
  0x0a2e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
  0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
  0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
  0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
  0x0d520
];

function gmLunarLeapMonth(y) { return LUNAR_INFO[y - 1900] & 0xf; }
function gmLunarLeapDays(y) {
  if (!gmLunarLeapMonth(y)) return 0;
  return (LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29;
}
function gmLunarMonthDays(y, m) { return (LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29; }
function gmLunarYearDays(y) {
  let sum = 348;   // 12 个月 × 29 天
  for (let m = 1; m <= 12; m++) { sum += (LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 1 : 0; }
  return sum + gmLunarLeapDays(y);
}

// 农历 → 公历（返回 [公历年, 月, 日]；超出 1900–2100 返回 null）
function gmLunarToSolar(ly, lm, ld) {
  if (!(ly >= 1900 && ly <= 2100)) return null;
  if (!(lm >= 1 && lm <= 12 && ld >= 1 && ld <= 30)) return null;
  let offset = 0;
  for (let y = 1900; y < ly; y++) offset += gmLunarYearDays(y);
  const leap = gmLunarLeapMonth(ly);
  for (let m = 1; m < lm; m++) {
    offset += gmLunarMonthDays(ly, m);
    if (leap && m === leap) offset += gmLunarLeapDays(ly);
  }
  offset += (ld - 1);
  const dt = new Date(Date.UTC(1900, 0, 31) + offset * 86400000);
  return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
}

// 给定「公历年份」，找某个农历节日的公历月日（跨年节日如腊八/小年会落在次年初，所以试三年）
function gmLunarDateInSolarYear(solarYear, lm, ld) {
  for (const ly of [solarYear - 1, solarYear, solarYear + 1]) {
    const s2 = gmLunarToSolar(ly, lm, ld);
    if (s2 && s2[0] === solarYear) return [s2[1], s2[2]];
  }
  return null;
}

// ── ④ 节日模板（v0.29.0）──
// 原来是写死的两张表；现在可以按「模板」存起来（先做「现代中国」，以后可另存自定义）。
//   gm_calendar_tpls = { 模板名: { 公历:[...], 农历:[...] } }
//   gm_calendar_cur  = 当前模板名
const CAL_TPL_KEY = 'gm_calendar_tpls';
const CAL_CUR_KEY = 'gm_calendar_cur';
const CAL_TPL_DEF = '现代中国';

// 内置模板（= 原来写死的数据，作为「恢复默认」的基准）
function gmCalendarSeed() {
  return {
    公历: JSON.parse(JSON.stringify(PERIOD || [])),
    农历: JSON.parse(JSON.stringify(LUN || [])),
  };
}

// 额外授权包由构建注入。读时补齐，保留旧聊天的全局选项和玩家已编辑的同名模板。
const GM_CAL_PACKS = /*__CAL_PACKS__*/{};
function gmCalIsBuiltin(name) {
  return name === CAL_TPL_DEF || Object.hasOwn(GM_CAL_PACKS, name);
}
function gmCalOriginal(name) {
  if (!Object.hasOwn(GM_CAL_PACKS, name)) return gmCalendarSeed();
  const {公历,农历}=GM_CAL_PACKS[name];
  return JSON.parse(JSON.stringify({公历,农历}));
}
function gmCalSavedTemplates() {
  const g = typeof gmGlobRead === 'function' ? gmGlobRead() : null;
  const saved = g?.[CAL_TPL_KEY];
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
}
function gmCalendarTpls() {
  const result = { [CAL_TPL_DEF]: gmCalendarSeed() };
  for (const name of Object.keys(GM_CAL_PACKS)) result[name]=gmCalOriginal(name);
  return { ...result, ...JSON.parse(JSON.stringify(gmCalSavedTemplates())) };
}

function gmCalendarCur() {
  try {
    const g = (typeof gmGlobRead === 'function') ? (gmGlobRead() || {}) : {};
    const n = g[CAL_CUR_KEY];
    if (typeof n === 'string' && n) return n;
  } catch (e) {}
  return CAL_TPL_DEF;
}

// 当前模板的两张表（导出给面板/引擎用）
function gmCalendarData() {
  const tpls = gmCalendarTpls();
  const cur = gmCalendarCur();
  const t = tpls[cur] || tpls[CAL_TPL_DEF] || gmCalendarSeed();
  const 公历 = Array.isArray(t.公历) ? t.公历 : [];
  const 农历 = Array.isArray(t.农历) ? t.农历 : [];
  return { cur: cur, tpls: tpls, 公历: 公历, 农历: 农历 };
}

// ── ⑤ 日期工具（环形天数，处理跨年）──
/* ★ v0.71.3：日期环固定 365 天（数据结构里只有「月/日」、没有年份），所以 2/29 要归一到 2/28。
   不归一的话 doy(2,29) = 60 = doy(3,1) → 2/29 的生日和 3/1 的生日撞在同一天、临近提醒也会错。
   归一后的代价：闰年那年的 2/29 当天按 2/28 算（一天偏差）；其余日期不受影响（月和日的相对次序不变）。 */
const MONTH_DOY = [0,31,59,90,120,151,181,212,243,273,304,334];  // 各月 1 日的天数偏移
function doy(m, d) {
  const mm = Number(m), dd = (Number(m) === 2 && Number(d) === 29) ? 28 : Number(d);
  return MONTH_DOY[mm - 1] + dd;
}
function span(a, b) { let x = (b - a) % 365; if (x < 0) x += 365; return x; }
function mdTxt(a) {
  a = ((a - 1) % 365 + 365) % 365 + 1;
  for (let m = 12; m >= 1; m--) {
    // ★ 2026-11-21 修复：MONTH_DOY 是「各月 1 日的 0-based 偏移」，
    //   写成 (a - MONTH_DOY[m-1] + 1) 会整体多算 1 天（1月1日 → 1月2日、1月31日 → 1月32日）。
    if (a > MONTH_DOY[m - 1]) return m + '月' + (a - MONTH_DOY[m - 1]) + '日';
  }
  return '';
}

// 生日名称（区分 user/char）
function bdName(k) {
  const s = String(k == null ? '' : k), t = s.toLowerCase();
  if (t.indexOf('user') >= 0 || s.indexOf('用户') >= 0 || s.indexOf('我') >= 0) return '{{user}}生日';
  if (t.indexOf('char') >= 0 || s.indexOf('角色') >= 0) return '{{char}}生日';
  return s + '生日';
}

// 解析日期字符串（"2026-2-14" 或 "2-14"，分隔符任意非数字）
function parseDate(raw) {
  const s = String(raw == null ? '' : raw).trim();
  let yr = 0, mo = 0, da = 0;
  /* ★ v0.80.0（review 指出、已核实）：这里原来是 `\D{0,3}` —— **允许零个分隔符**。
     后果：模型写「Day 12」时，会把 "12" 拆成 "1" 和 "2" → 静默算成 1 月 2 日且判为合法；
     「2026年12月」（只有年月）也会被拆出一组月/日。
     更糟的是它不报错：算出来的日期照样播报生日/节日，只是全部偏了。
     现在改成 `\D{1,3}`：月与日之间**必须**有至少一个非数字分隔符。
     解析不出来时 ok=false，上层（computeCalendar）会写「日期读不出来 → 日程播报本轮跳过」
     并跳过这一轮所有日程/生日 —— 宁可明说跳过，也不拿错日期去算。 */
  const mA = /(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/.exec(s);
  const mB = /(\d{1,2})\D{1,3}(\d{1,2})/.exec(s);
  if (mA) { yr = +mA[1]; mo = +mA[2]; da = +mA[3]; }
  else if (mB) { mo = +mB[1]; da = +mB[2]; }
  const ok = (mo >= 1 && mo <= 12 && da >= 1 && da <= 31);
  return { yr, mo, da, ok };
}

// 从生日对象解析出生日列表（去重、去内部标记、区分 char/user）
function parseBirthdays(bdRaw) {
  const list = [];
  if (!bdRaw || typeof bdRaw !== 'object' || Array.isArray(bdRaw)) return list;
  const bdMap = {}, bdOrder = [];
  // 身份取自生日记录的键，不从展示名猜测。保留同日的玩家和角色。
  const playerDays = new Set(), charDays = new Set();
  for (const k in bdRaw) {
    if (bdRaw[k] == null) continue;
    if (String(k).indexOf('__') === 0) continue;  // 内部标记
    let raw = String(bdRaw[k]);
    // ★ v0.31.0：支持农历生日，写法 '农历:8-15'（面板里的「农历」类型就存这个）
    const isLunar = /^\s*农历\s*[:：]/.test(raw);
    raw = raw.replace(/^\s*农历\s*[:：]\s*/, '');
    const bs = raw.replace(/\d{4}\D*/, '');
    const bm = /(\d{1,2})\D+(\d{1,2})/.exec(bs);
    if (!bm) continue;
    const mo = +bm[1], da = +bm[2];
    if (mo < 1 || mo > 12 || da < 1 || da > 31) continue;
    if (isLunar && (mo < 1 || mo > 12 || da < 1 || da > 30)) continue;
    const key = (isLunar ? 'L' : '') + mo + '-' + da;   // 农历单独去重，不和公历撞
    if (k === 'user' || (!bdRaw.user && k === bdRaw.__人)) playerDays.add(key);
    if (k === 'char' || (!bdRaw.char && k === bdRaw.__卡)) charDays.add(key);
    const lab = bdName(k);
    if (!lab) continue;
    const prev = bdMap[key];
    if (!prev) { bdMap[key] = lab; bdOrder.push(key); }
    else if (lab.length > prev.length) { bdMap[key] = lab; }
  }
  for (const key of bdOrder) {
    const isL = key.charAt(0) === 'L';
    const bp = /^(L?)(\d{1,2})-(\d{1,2})$/.exec(key);
    const item = { id: 'b_' + key, 名: bdMap[key], 月: +bp[2], 日: +bp[3] };
    if (playerDays.has(key)) {
      item.玩家 = true;
      item.名 = charDays.has(key) ? '{{user}}、{{char}}生日' : '{{user}}生日';
    }
    if (isL) item.农历 = true;
    list.push(item);
  }
  // 多人名单用确切人名，避免同日不同人被旧别名去重吞掉。
  const roster=bdRaw.__多人;
  const manual=Array.isArray(bdRaw.__手填)?bdRaw.__手填:[];
  const names=new Set(manual.map(r=>r.name));
  const auto=roster?.card && roster.card===bdRaw.__卡 && Array.isArray(roster.rows)
    ? roster.rows.filter(row=>!roster.ignored?.includes(row.name)&&!names.has(row.name)): [];
  for(const row of [...manual,...auto]) {
    if(!row?.name || Object.hasOwn(bdRaw,row.name))continue;
    const m=/^(农历:)?(\d{1,2})-(\d{1,2})$/.exec(row.date);
    if(!m)continue;
    const id='b_'+(m[1]?'L':'')+m[2]+'-'+m[3];
    const existing=list.find(b=>b.id===id);
    if(existing)existing.名=existing.名.slice(0,-2)+'、'+row.name+'生日';
    else list.push({id,名:row.name+'生日',月:+m[2],日:+m[3],农历:!!m[1]});
  }
  return list;
}

// 老聊天两个开关都继承原总闸。未显式操作的聊天不写新字段。
function gmCalendarFlags(sw) {
  const legacy = sw?._节假 !== false;
  const birth = sw?._生日 ?? legacy;
  const holiday = sw?._节日 ?? legacy;
  return { birth, holiday };
}
function gmCalendarLabel(flags) {
  return flags.birth ? (flags.holiday ? '生日与节日' : '仅生日') : (flags.holiday ? '仅节日' : '已关闭');
}

// 主函数：计算节日/生日状态
// 参数：
//   dateRaw 日期字符串（如 "2026-2-14"）
//   生日    gm_data.生日 对象（或 null）
//   cd      保留参数以兼容原调用，生日不读冷却
//   开关    事件开关._生日 和 _节日（各自缺省时继承 _节假）
// 返回：{ ok, today, hol:{现在,临近}, cal, lunMiss, lunOff, dateBad }
function computeCalendar(dateRaw, 生日, cd, 开关) {
  const { birth, holiday } = gmCalendarFlags(开关);
  const d = parseDate(dateRaw);
  const today = d.ok ? doy(d.mo, d.da) : 0;

  const dateBad = d.ok || (!birth && !holiday) ? '' : ('日期读不出来 → 日程播报本轮跳过。世界.日期="' + String(dateRaw) + '"（建议格式 2026-9-27，或分别写 世界.年/世界.月/世界.日）');

  // 生日列表
  const BDAY = birth ? parseBirthdays(生日) : [];

  // 不读取旧生日事件的冷却。已有楼层仍由原重放逻辑处理。
  const cal = [];

  // 节日播报
  const SQLOOK = 14;
  const holNow = [], holSoon = [], lunMiss = [];
  if (d.ok && holiday) {
    const push = (id, name, sDoy, len, fa, text) => {
      const into = span(sDoy, today);
      if (into <= len) {
        holNow.push({ id, 名: name, 起: mdTxt(sDoy), 止: mdTxt(sDoy + len), 法定: fa || 0, 长: len, 剩: len - into, 文: text });
      } else {
        const left = span(today, sDoy);
        if (left <= SQLOOK) {
          holSoon.push({ id, 名: name, 起: mdTxt(sDoy), 左: left, 长: len, 文: text });
        }
      }
    };
    // ★ v0.29.0：节日读「当前模板」（面板第 6 页可改/可另存）
    const CALD = gmCalendarData();
    // 公历
    for (const p of CALD.公历) {
      if (!p || !p.起 || !p.止) continue;
      const ps = doy(Number(p.起[0]) || 1, Number(p.起[1]) || 1);
      const pe = doy(Number(p.止[0]) || 1, Number(p.止[1]) || 1);
      push(p.id, p.名, ps, span(ps, pe), p.法定, p.文);
    }
    // 农历（v0.30.0：农历月/日自动换算；兼容旧的「年份表」写法）
    if (d.yr) {
      for (const l of CALD.农历) {
        if (!l) continue;
        let sDoy = null;
        if (l.除夕 === true) {
          // 除夕 = 春节前一天（腊月只有 29/30 天，不能写死日期）
          const cj = gmLunarDateInSolarYear(d.yr, 1, 1);
          if (cj) sDoy = doy(cj[0], cj[1]) - 1;
        } else if (Array.isArray(l.农历)) {
          const sd = gmLunarDateInSolarYear(d.yr, Number(l.农历[0]), Number(l.农历[1]));
          if (sd) sDoy = doy(sd[0], sd[1]);
        } else if (l.农历 && typeof l.农历 === 'object') {
          // 旧格式：{ 2026:[2,17], … }
          const dd = l.农历[d.yr];
          if (dd) sDoy = doy(Number(dd[0]) || 1, Number(dd[1]) || 1);
        }
        if (sDoy == null) { lunMiss.push(l.名); continue; }
        const ls = sDoy - (Number(l.前) || 0);
        push(l.id, l.名, ls, (Number(l.前) || 0) + (Number(l.后) || 0), l.法定, l.文);
      }
    }
  }
  // 生日单列，不占用节日的名额。用公历日差计算，跨年和闰年不按 365 天取模。
  const birthdays=[];
  if(d.ok && birth) {
    const year=d.yr || 2000;
    const start=Date.UTC(year,d.mo-1,d.da);
    for(const b of BDAY) {
      for(const y of [year,year+1]) {
        if(b.农历 && !d.yr)break;
        const md=b.农历?gmLunarDateInSolarYear(y,b.月,b.日):[b.月,b.日];
        if(!md)continue;
        const day=Date.UTC(y,md[0]-1,md[1]);
        if(new Date(day).getUTCMonth()+1!==md[0])continue;
        const left=(day-start)/86400000;
        if(left<0 || left>7)continue;
        birthdays.push({id:b.id,名:b.名,玩家:b.玩家===true,起:md[0]+'月'+md[1]+'日',左:left});
        break;
      }
    }
    birthdays.sort((a,b)=>Number(b.玩家)-Number(a.玩家)||a.左-b.左);
  }
  // 排序：正在过节按期间长优先最多2条；临近按离得近优先最多3条
  holNow.sort((a, b) => (b.长 - a.长) || (a.剩 - b.剩));
  holSoon.sort((a, b) => (a.左 - b.左) || (b.长 - a.长));

  return {
    ok: d.ok, yr: d.yr, mo: d.mo, da: d.da,
    today: d.ok ? mdTxt(today) : '',
    hol: { 现在: holNow.slice(0, 2), 临近: holSoon.slice(0, 3), 生日: birthdays },
    cal,
    lunMiss,
    lunOff: !d.yr && d.ok && (holiday || BDAY.some(b => b.农历))
      ? (holiday ? '农历节日未启用：世界.日期 里没有年份（写成 2026-2-14 就会启用）' : '剧情日期缺少年份，本轮略过农历生日。') : '',
    dateBad,
  };
}

export { computeCalendar, gmCalendarFlags, gmCalendarLabel, PERIOD, LUN, parseDate, parseBirthdays, doy, span, mdTxt, bdName, gmLunarToSolar, gmLunarDateInSolarYear, gmLunarLeapMonth, gmCalendarSeed, gmCalendarTpls, gmCalendarCur, gmCalendarData, CAL_TPL_KEY, CAL_CUR_KEY, CAL_TPL_DEF };
