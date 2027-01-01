// 构建脚本：把各纯函数模块 + EVENT_DB 内联拼装成最终酒馆助手脚本 content
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { gmRxSignature } from './gm-regex-signature.mjs';
import path from 'node:path';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

function read(f) { return fs.readFileSync(path.join(dir, f), 'utf8'); }
function resolveAsset(localRel, wsRel) {
  const localPath = path.resolve(dir, localRel);
  if (fs.existsSync(localPath)) return localPath;
  return path.resolve(dir, wsRel);
}
function readAsset(localRel, wsRel) {
  return fs.readFileSync(resolveAsset(localRel, wsRel), 'utf8');
}

// 与加载器复用同一份纯 JS 散列实现，局域网 HTTP 也能核对玩家改动。
const loader = read('loader-src.js');
const hashSource = loader.match(/const sha256Hex = \(\(\) => \{[\s\S]*?\n\}\)\(\);/);
if (!hashSource) throw Error('找不到加载器 SHA-256 实现');
const rxPack = JSON.parse(readAsset(
  'assets/regex/GM美化-命运骰台·StateLink（兼容 NOW+NEXT）.json',
  '../../交付/正则/GM美化-命运骰台·StateLink（兼容 NOW+NEXT）.json'
));
const legacy = ['GM美化-三合一-命运骰台-20261205.json', 'GM美化-三合一-命运骰台（面板+变量块+清理旧笔记）.json']
  .map(name => JSON.parse(readAsset('assets/regex/' + name, '../../交付/正则/' + name)));
const fingerprints = rxPack.map((_, i) => legacy.map(pack =>
  createHash('sha256').update(gmRxSignature(pack[i])).digest('hex')));
// v0.99.20 的独立骰台原版，仅显式同步时接管。
fingerprints[0].push('baf604237164b611e16327a17f5df7871560ccc3441f84e95005c21c161b9a8f');
// 手动导入旧版 StateLink 后文本框可能统一换行。保留精确指纹用于撤销校验。
fingerprints[0].push('84d858d483b61bf173bd65fc975bc79cdbc06d77302adbd553463d0f8b190b84');
// 1.0.0–1.0.3 官方骰台，供手动同步识别。
fingerprints[0].push('f6ed9cde355291e1838d9314e8d14de5bdf9a629fde4e0d69b669ba699958c67');
// 1.0.14 官方 StateLink（含「下一轮已安排」预览）；1.0.15 删掉该预览后，供手动同步识别旧官方。
fingerprints[0].push('955e93208701ec548a0ad213c56e6b35d2ed8d324c40786f841542db4936eea6');
// 1.1.4 官方骰台，手动同步时识别旧版。
fingerprints[0].push('fb822468bece685f2efea9a3007e377aeed1802eda32da3462b47d7c073104ab');
// 1.1.5–1.1.8 官方骰台，显式同步时识别。
fingerprints[0].push('4e7ffe289c44e5909c79fd04fe3c6d69e68ccce85b76d19060c508306702727d');
// 1.1.9 官方骰台与 1.0.13–1.1.9 变量隐藏/旧笔记清理，显式同步时识别升级为禁跨同名标签版。
fingerprints[0].push('b0483aa81530490b46aac0f808e186b479e97e72e69400795c798d7984433d45');
// 1.1.10–1.1.12 官方骰台，同步时识别升级为自带零依赖高度与破限高兜底版。
fingerprints[0].push('2d69e882f7eca718db0d24b57da8138a6ae21e4e2a84906450ca6eb87d1ff28d');
fingerprints[1].push('60cd2d95e2908d752e4b905a325df82940b8d78208881c8953f108ea6705d2e8');
fingerprints[2].push('568c867c6b7a718ca54e6c30f22389de1fe9413d19ff5fdfdc47a8e397ec3e06');
const rxModule = gmRxSignature.toString() + '\nconst GM_RX_LEGACY = ' + JSON.stringify(fingerprints) + ';\n'
  + hashSource[0].replace('const sha256Hex', 'const gmRxHash') + '\nconst GM_RX_PACK = '
  // 酒馆助手把本地脚本内联到 HTML。转义美化代码的标签起始符，JS 读取后的正则保持原样。
  + JSON.stringify(rxPack).replace(/<(?=\/?script[\s/>])/gi, '\\u003c') + ';\n' + read('gm-regex.js');

// 1. EVENT_DB.js：去掉开头的 const EVENT_DB = { ... }; 的包装，只留对象字面量
let eventDb = read('EVENT_DB.js');
eventDb = eventDb.replace(/^\/\/.*\n/gm, '').trim();           // 去掉注释
eventDb = eventDb.replace(/^const EVENT_DB = /, '').replace(/;\s*$/, '');  // 去掉 const 包装

// 2. 动态池：去掉 export 行
let dynpool = read('gm-dynpool.js');
dynpool = dynpool.replace(/^export .*$/gm, '').trim();

// 3. 抽签引擎：去掉 export 行（保留内部函数定义）
let pick = read('gm-pick.js');
pick = pick.replace(/^export .*$/gm, '').trim();

// 3b. 历史重放内核：去掉 export 行
let replay = read('gm-replay.js');
replay = replay.replace(/^export .*$/gm, '').trim();

// 4. 调度台渲染：去掉 export 行
let render = read('gm-render.js');
render = render.replace(/^export .*$/gm, '').trim();

// 4c. 节日/生日日历：去掉 export 行
const calendarPacks = JSON.parse(read('calendar-packs.json'));
let calendar = read('gm-calendar.js').replace('/*__CAL_PACKS__*/{}', () => JSON.stringify(calendarPacks));
calendar = calendar.replace(/^export .*$/gm, '').trim();

// 4a2. 统一弹窗（v0.68.0）
let dialog = read('gm-dialog.js');
dialog = dialog.replace(/^export .*$/gm, '').trim();

// 4b. UI 面板：去掉 export 行
const loaderFile=readAsset('assets/GM调度引擎-加载器.json','../../交付/GM调度引擎插件化/GM调度引擎-加载器.json');
const loaderPkg=JSON.parse(loaderFile);
const loaderVersion=Number(loader.match(/const LOADER_VERSION = (\d+);/)?.[1]);
if(!loaderVersion||loaderPkg.content!==loader||loaderPkg.id!=='899691ea-bc21-4bd8-bc53-90a637975158')throw Error('加载器交付包和源码不一致，请检查并重新打包');
/* ★ 2026-12-24 泠泠定：加载器 v9 只是本地候选，过一周再决定推不推。
   交付目录照常准备 v9，但引擎的 GM_LOADER_OFFER 在 loader-offer-v8.json 存在时仍内嵌已验证的 v8；
   批准推 v9 时删掉该 pin 文件并重建 built-content，让 offer 跟 loader-src 一致。 */
const loaderOfferPinFile=path.join(dir,'loader-offer-v8.json');
const loaderOfferPinned=fs.existsSync(loaderOfferPinFile);
const loaderOfferFile=loaderOfferPinned?fs.readFileSync(loaderOfferPinFile,'utf8'):loaderFile;
const loaderOfferPkg=JSON.parse(loaderOfferFile);
const loaderOfferVersion=Number((loaderOfferPkg.content||'').match(/const LOADER_VERSION = (\d+)/)?.[1]);
if(!loaderOfferVersion||loaderOfferPkg.id!==loaderPkg.id||!loaderOfferPkg.content)throw Error('加载器 offer 包无效');
if(loaderOfferPinned?loaderOfferVersion>=loaderVersion:loaderOfferVersion!==loaderVersion)throw Error('加载器 offer pin 状态异常，请检查 loader-offer-v8.json 与候选版本');
if(loaderOfferPinned)console.log('加载器内嵌 offer：v'+loaderOfferVersion+'（加载器 v'+loaderVersion+' 仍本地候选，按约定暂不推）');
const offer={id:loaderOfferPkg.id,version:loaderOfferVersion,hash:createHash('sha256').update(loaderOfferPkg.content).digest('hex'),data:Buffer.from(loaderOfferFile).toString('base64')};
let ui = read('gm-turn-diag.js')+'\n'+read('gm-ui.js')+'\n'+read('gm-loader-upgrade.js').replace('/*__LOADER_OFFER__*/null',()=>JSON.stringify(offer));
ui = ui.replace(/^export .*$/gm, '').trim();

// 4b0. 面板 CSS：从 V2.50 原样提取（extract-css.mjs 生成），前缀已换成 gmplug-
const tagSeed = read('tag-seed.json');
// 4j. 官方出厂元数据（大类列表 / 池子归类 / 池级尾巴 / 落地轮数）
//     来源 = 交付目录的出厂包，「恢复官方」按钮用它把配置也一起复原
// ★ 2026-12-30 定稿：出厂包升为 v9（466 条 / 34 池，「超随机·大世界」简介与精简前缀词表同步）。
//   旧包 GM事件库-出厂-20261228.json 留作历史备份，不再参与构建。
const factoryPackPath = resolveAsset('assets/GM事件库-出厂-20261230.json', '../../交付/GM调度引擎插件化/GM事件库-出厂-20261230.json');
const factoryPack = JSON.parse(fs.readFileSync(factoryPackPath, 'utf8'));
const factoryMeta = JSON.stringify({
  大类列表: factoryPack['大类列表'] || [],
  池子大标签: factoryPack['池子大标签'] || {},
  池子尾部: factoryPack['池子尾部'] || {},
  池子落地: factoryPack['池子落地'] || {},
  /* ★ v0.83.6：恢复官方要能把这 3 块也复原（否则命题/尺度/余韵丢掉）。 */
  池子尺度: factoryPack['池子尺度'] || {},
  池子余韵: factoryPack['池子余韵'] || {},
  池写作: factoryPack['池写作'] || {},
  /* ★ v1.1.11：三大动态池（超随机 / 超随机·大世界 / 番外画外）专项设置随出厂包与事件包统一携带 */
  动态池设置: factoryPack['动态池设置'] || {},
});
console.log('出厂元数据：大类 ' + (factoryPack['大类列表'] || []).length
  + ' 个 / 归类 ' + Object.keys(factoryPack['池子大标签'] || {}).length
  + ' 池 / 尾巴 ' + Object.keys(factoryPack['池子尾部'] || {}).length
  + ' / 落地 ' + Object.keys(factoryPack['池子落地'] || {}).length);
// 6 大块种子库（源：交付/GM调度引擎插件化/种子库词.txt → seed-packs.build.mjs 解析去重）
const seedPacksFile = JSON.parse(read('seed-packs.json'));
const seedPacks = seedPacksFile.种子包;
const leapSeeds = seedPacksFile.跳板词 || [];
//      末尾追加插件特有的几行（事件库列表），其余不手写。
const EXTRA_CSS = [
  // v0.68.0：统一弹窗样式（挂 documentElement，自带变量；手机贴底弹出）
  // ★ v0.69.2：根容器必须显式 z-index。
  //   原来 z-index:auto → 未建立高层级上下文 → 弹窗被面板(2147483000)整个压住，
  //   表现就是「确认框透明、点不动」（elementFromPoint 命中的是面板卡片）。
  '#gmplug-dlgroot{position:fixed;inset:0;z-index:2147483500;pointer-events:none;font-family:system-ui,-apple-system,sans-serif}',
  '.gmplug-dlg-mask{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:18px;pointer-events:auto;backdrop-filter:blur(2px)}',
  // ★ position:relative 必须加：z-index 对 static 元素无效（原来写了 2147483401 却没生效）
  '.gmplug-dlg{position:relative;width:100%;max-width:420px;background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.6);padding:16px 16px 12px;box-sizing:border-box}',
  '.gmplug-dlg-t{font-size:14px;font-weight:700;color:var(--acc);margin-bottom:8px}',
  '.gmplug-dlg-b{font-size:12.5px;line-height:1.7;color:var(--txt2);white-space:pre-wrap;word-break:break-word;max-height:40vh;overflow:auto}',
  '.gmplug-dlg-i{width:100%;box-sizing:border-box;margin-top:10px;padding:8px 10px;font-size:13px;font-family:inherit;color:var(--txt);background:rgba(255,255,255,.06);border:1px solid var(--line);border-radius:9px;outline:none}',
  '.gmplug-dlg-i:focus{border-color:var(--acc)}',
  '.gmplug-dlg-h{margin-top:8px;font-size:11px;color:var(--dim)}',
  '.gmplug-dlg-f{display:flex;gap:8px;margin-top:14px}',
  '.gmplug-dlg-f button{flex:1;padding:9px 6px;font-size:13px;font-family:inherit;border-radius:9px;border:1px solid var(--line);background:rgba(255,255,255,.06);color:var(--txt);cursor:pointer}',
  '.gmplug-dlg-f button:hover{border-color:var(--acc)}',
  '.gmplug-dlg-f .gmplug-dlg-o{background:var(--acc);border-color:var(--acc);color:#fff;font-weight:700}',
  '.gmplug-dlg.danger .gmplug-dlg-o{background:var(--danger);border-color:var(--danger);color:#2a0808}',
  '@media (max-width:600px){.gmplug-dlg-mask{align-items:flex-end;padding:0}.gmplug-dlg{max-width:none;border-radius:16px 16px 0 0;padding-bottom:calc(12px + env(safe-area-inset-bottom))}}',
  // v0.65.2：面板宽度改成"按页自适应"（gmUiApplyPageWidth 写内联 width），
  //   这里不再用 media query 一刀切加宽 —— 功能控件为主的页面加宽会很空。
  // ★ 2026-12-02：删掉写死的 `min(58vh,520px)` / `min(70vh,660px)` ——
  //   面板已改回 flex 列（gmUiOpen 用 display:flex），正文区靠 flex:1 撑满，
  //   高度上限由 visualViewport 算（gmUiApplyPageWidth）。写死 58vh/70vh 的后果是
  //   面板总高 = 固定头部 + 0.7×视口，与可视高度脱钩 → 手机上「下面一大条、上边贴边」。
  '#gmplug-panel .bd{overscroll-behavior:contain}',
  '#gmplug-panel .evtag{margin:8px 0;border:1px solid rgba(143,125,255,.28);border-radius:10px;padding:6px 8px;background:rgba(143,125,255,.05)}',
  '#gmplug-panel .evtag-hd{cursor:pointer;font-weight:700;font-size:12.5px}',
  '#gmplug-panel .evtag-body{margin-top:6px}',
  '#gmplug-panel .evpool{margin:6px 0;border:1px solid var(--line);border-radius:10px;padding:6px 8px;background:rgba(255,255,255,.02)}',
  '#gmplug-panel .evpool-hd{cursor:pointer;font-weight:700;font-size:12.5px}',
  '#gmplug-panel .evpool-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:4px 0 2px;font-size:11px;color:var(--dim)}',
  '#gmplug-panel .evpool-meta input{background:#1e1e2a;color:var(--txt);border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:2px 6px;font-size:11.5px}',
  '#gmplug-panel .evrow{display:flex;align-items:flex-start;gap:8px;padding:5px 0;border-bottom:1px solid var(--line);font-size:11.5px}',
  '#gmplug-panel .evtxt{flex:1 1 auto;min-width:0;color:#cfcbd8;line-height:1.5}',
  '#gmplug-panel .evacts{flex:0 0 auto;display:flex;align-items:center;gap:4px}',
  '#gmplug-panel .evmeta{color:var(--dim);font-size:10.5px;margin-right:2px}',
  /* v0.95.2：标签独占一行（正文行宽不再随有无标签变化） */
  '#gmplug-panel .evrow-v2{display:flex;flex-direction:column;align-items:stretch;gap:2px}',
  '#gmplug-panel .evrow-v2 .evrow-main{display:flex;align-items:flex-start;gap:8px;width:100%}',
  '#gmplug-panel .evrow-v2 .evrow-main .evtxt{flex:1 1 auto;min-width:0}',
  '#gmplug-panel .evrow-v2 .evtags{color:var(--dim);font-size:10.5px;line-height:1.35;text-align:right;padding:0 2px 2px 0;word-break:break-word}',
  '#gmplug-panel .evbtn{background:transparent;border:1px solid rgba(143,125,255,.5);color:#c9c0ff;border-radius:6px;padding:0 6px;font-size:11px;cursor:pointer}',
  '#gmplug-panel .evdel{background:transparent;border:1px solid rgba(255,120,120,.35);color:#ff9a9a;border-radius:6px;padding:0 6px;font-size:11px;cursor:pointer}',
  // 第四页 / 事件表单里的自由标签
  '#gmplug-panel .evtag-hd .ar,#gmplug-panel .evpool-hd .ar{display:inline-block;width:12px;color:var(--acc)}',
  '#gmplug-panel .tagbox{margin:8px 0;padding:8px;border:1px solid var(--line);border-radius:10px;background:rgba(255,255,255,.02)}',
  '#gmplug-panel .tagrow{display:flex;gap:6px;align-items:center;margin-bottom:4px}',
  '#gmplug-panel .tagpick{display:flex;flex-wrap:wrap;gap:4px;min-height:22px;align-items:center}',
  '#gmplug-panel .tagchip{display:inline-flex;align-items:center;gap:4px;background:rgba(143,125,255,.18);border:1px solid rgba(143,125,255,.45);color:#d6d0ff;border-radius:999px;padding:1px 8px;font-size:11.5px}',
  '#gmplug-panel .tagchip b{cursor:pointer;color:#ff9a9a;font-weight:700}',
  '#gmplug-evform .tagpick,#gmplug-evform .tagchip{font-family:inherit}',
  // ④ 回顶按钮（v0.22.0）：固定在面板右下角，不随内容滚动
  // v0.59.2：tab 栏搬到底部后，回顶钮原来 bottom:12px 会和「设置」重叠 → 抬到 tab 栏上方
  '#gmplug-panel .gmtop{position:absolute;right:10px;bottom:62px;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(143,125,255,.92);color:#fff;border:1px solid rgba(255,255,255,.28);box-shadow:0 3px 12px rgba(0,0,0,.5);cursor:pointer;font-size:15px;font-weight:700;z-index:9;user-select:none;opacity:.8}',
  '#gmplug-panel .gmtop:hover{opacity:1}',
  // 第 2 页 AI 写事件：草稿正文必须**完整可读**（用户 2026-11-16：看不完整就没法决定入不入池）
  '#gmplug-panel .gmai-full{white-space:pre-wrap;word-break:break-word;line-height:1.55;color:#dedae8;font-size:11.8px}',
  '#gmplug-panel .evrow.gmai-draft{align-items:flex-start}',
  '#gmplug-panel .evrow.gmai-draft .evtxt{flex:1 1 auto;min-width:0}',
  '#gmplug-panel .evrow.gmai-draft .evacts{flex:0 0 auto;display:flex;flex-direction:column;gap:4px}',
].join('');

/* ══════════ v0.66.0 主题配色 ══════════
   问题：面板 CSS 里强调色是写死的 rgba(143,125,255,…)（紫）与 rgba(90,209,196,…)（青），
   换主题只会变背景，按钮/边框还是紫的 —— 看着像坏了。
   做法：构建时把这两组颜色换成 color-mix(var(--acc)/var(--acc2))，让它们跟着变量走；
   再在 CSS 末尾追加几套配色（都基于深色底，换的是强调色 + 底色冷暖）。
   兼容性：color-mix 需要 Chrome 111+；本机实测 158，酒馆用户也都是新版 Chromium。 */
function themeify(css) {
  const pct = (a) => Math.round(Number(a) * 100);
  return String(css)
    .replace(/rgba\(\s*143\s*,\s*125\s*,\s*255\s*,\s*([0-9.]+)\s*\)/g,
      (m, a) => 'color-mix(in srgb, var(--acc) ' + pct(a) + '%, transparent)')
    .replace(/rgba\(\s*90\s*,\s*209\s*,\s*196\s*,\s*([0-9.]+)\s*\)/g,
      (m, a) => 'color-mix(in srgb, var(--acc2) ' + pct(a) + '%, transparent)')
    .replace(/rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([0-9.]+)\s*\)/g,
      (m, a) => 'color-mix(in srgb, var(--fg) ' + pct(a) + '%, transparent)')
    .replace(/#1e1e2a/gi, 'var(--bg)')
    // 写死的正文/强调文字色也收进变量（否则换主题后文字仍偏紫）
    .replace(/#cfcbd8/gi, 'var(--txt2)')
    .replace(/#dedae8/gi, 'var(--txt2)')
    .replace(/#d6d0ff/gi, 'var(--accTxt)')
    .replace(/#c9c0ff/gi, 'var(--accTxt)')
    .replace(/#ff9a9a/gi, 'var(--danger)')
    .replace(/#06201c/gi, 'var(--onAcc)');
}

/* ★ v0.97.13：主题变量不再逐个列 id —— 改成「挂在根上、带 data-theme 的 gmplug-* 浮层」统一匹配。
   病根：`#gmplug-calimp`（日历导入）等新弹窗创建时已经 setAttribute('data-theme')，
   但这里的选择器是手写枚举、没登记 → 拿不到 --bg2/--txt → 背景透明、字色变页面默认（看起来像文字叠在一起）。
   用前缀选择器后，以后新增弹窗只要设了 data-theme 就自动有主题变量，不会再漏。 */
const THEME_SEL = (k) =>
  '#gmplug-panel[data-theme="' + k + '"],[id^="gmplug-"][data-theme="' + k + '"]';

const GM_THEMES_CSS = [
  '/* ── v0.69.1 高定主题配色（3 深 + 3 浅）+ 实心高对比主按钮 + 下拉框深色修复 + 行内按钮防拉伸 ── */',
  // 基础与默认主题（night = 曜石香槟，拉大底色与卡片层次去闷，提纯香槟金）
  '#gmplug-panel,#gmplug-help,#gmplug-pp,[id^="gmplug-"][data-theme]{'
    + 'color-scheme:dark;--fg:#ffffff;--bg:#131419;--bg2:#1d1f27;--line:color-mix(in srgb, var(--fg) 10%, transparent);'
    + '--txt:#f2eee6;--txt2:#d4cec2;--dim:#948e82;--acc:#dfc082;--acc2:#6eb8ab;--accTxt:#f0d8a4;'
    + '--warn:#ebb963;--danger:#e57e7e;--onAcc:#181308;--onAcc2:#071c18;--shadow:0 22px 60px rgba(0,0,0,.65),0 2px 12px rgba(0,0,0,.4)}',
  // 深色系其余 2 套（深海墨银 / 钛灰冷银）
  THEME_SEL('ocean') + '{color-scheme:dark;--fg:#ffffff;--bg:#101620;--bg2:#192332;--txt:#eef4fc;--txt2:#c8d6e6;--dim:#899bb2;--line:color-mix(in srgb, var(--fg) 10%, transparent);--acc:#7ab4eb;--acc2:#64c7bc;--accTxt:#cde4fc;--warn:#ebb963;--danger:#e57e7e;--onAcc:#081421;--onAcc2:#061e1b}',
  THEME_SEL('mono') + '{color-scheme:dark;--fg:#ffffff;--bg:#131417;--bg2:#1d1f24;--txt:#f0f2f5;--txt2:#cdd1d8;--dim:#8e949e;--line:color-mix(in srgb, var(--fg) 10%, transparent);--acc:#c8d0dc;--acc2:#8bb4c7;--accTxt:#e6ebf2;--warn:#e5c67b;--danger:#e07d7d;--onAcc:#121417;--onAcc2:#0b181f}',
  // 浅色系 3 套（温润纸感高定浅调：羊皮暖白 / 宣纸米灰 / 极简雾白）
  THEME_SEL('ivory') + '{color-scheme:light;--fg:#241c14;--bg:#f4efe6;--bg2:#faf7f2;--txt:#29231e;--txt2:#52483e;--dim:#877b6e;--line:color-mix(in srgb, var(--fg) 11%, transparent);--acc:#8c5e32;--acc2:#356b5f;--accTxt:#6e4620;--warn:#b87314;--danger:#b84444;--onAcc:#fbf8f3;--onAcc2:#f4fbf9;--shadow:0 16px 44px rgba(36,28,20,.14),0 2px 8px rgba(36,28,20,.06)}',
  THEME_SEL('rice') + '{color-scheme:light;--fg:#1e2220;--bg:#eceae3;--bg2:#f6f5f0;--txt:#242825;--txt2:#49504b;--dim:#7b827d;--line:color-mix(in srgb, var(--fg) 11%, transparent);--acc:#3f635c;--acc2:#8c5e42;--accTxt:#2b4a44;--warn:#a86c1c;--danger:#b34646;--onAcc:#f7f6f2;--onAcc2:#fbf7f4;--shadow:0 16px 44px rgba(24,28,26,.13),0 2px 8px rgba(24,28,26,.06)}',
  THEME_SEL('mist') + '{color-scheme:light;--fg:#18202c;--bg:#eef1f5;--bg2:#ffffff;--txt:#1d242e;--txt2:#45505e;--dim:#788391;--line:color-mix(in srgb, var(--fg) 10%, transparent);--acc:#3c5775;--acc2:#33736c;--accTxt:#28405c;--warn:#a86e18;--danger:#b84343;--onAcc:#ffffff;--onAcc2:#f4fbfa;--shadow:0 16px 44px rgba(20,30,45,.12),0 2px 8px rgba(20,30,45,.05)}',

  // ── v0.69.2 下拉框/输入框：底色与卡片拉开层次 + 自绘箭头 + 深色模式选项列表不再发白 ──
  '#gmplug-panel select,:is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) select{'
    + 'background-color:color-mix(in srgb, var(--fg) 9%, var(--bg))!important;'
    + 'color:var(--txt)!important;border:1px solid color-mix(in srgb, var(--fg) 20%, transparent)!important;'
    + 'border-radius:8px;padding-right:26px;cursor:pointer;'
    + '-webkit-appearance:none;appearance:none;'
    + 'background-image:linear-gradient(45deg,transparent 50%,color-mix(in srgb, var(--txt2) 85%, transparent) 50%),linear-gradient(135deg,color-mix(in srgb, var(--txt2) 85%, transparent) 50%,transparent 50%)!important;'
    + 'background-position:calc(100% - 15px) calc(50% - 2px),calc(100% - 10px) calc(50% - 2px)!important;'
    + 'background-size:5px 5px,5px 5px!important;background-repeat:no-repeat!important}',
  '#gmplug-panel select:hover,:is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) select:hover{border-color:color-mix(in srgb, var(--acc) 55%, transparent)!important}',
  '#gmplug-panel select:focus,:is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) select:focus{outline:none!important;border-color:var(--acc)!important;box-shadow:0 0 0 3px color-mix(in srgb, var(--acc) 18%, transparent)}',
  // ★ 深色模式下拉展开的选项列表：由 color-scheme 决定系统底色，这里再显式兜底一次
  '#gmplug-panel select option,#gmplug-panel select optgroup,:is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) select option{background-color:var(--bg2);color:var(--txt)}',
  '#gmplug-panel select option:checked{background-color:color-mix(in srgb, var(--acc) 26%, var(--bg2));color:var(--txt)}',
  // input / textarea 同步给一个清晰底色（与 select 同一套层次，避免改了下拉框后输入框显得突兀）
  '#gmplug-panel textarea,#gmplug-panel input.txt,#gmplug-panel input[type=number]{'
    + 'background-color:color-mix(in srgb, var(--fg) 7%, var(--bg))!important;'
    + 'border:1px solid color-mix(in srgb, var(--fg) 16%, transparent);color:var(--txt)!important}',
  '#gmplug-panel textarea:hover,#gmplug-panel input.txt:hover,#gmplug-panel input[type=number]:hover{border-color:color-mix(in srgb, var(--fg) 26%, transparent)}',

  // ── 面板整体与卡片「减框提气 + 1px 玻璃高光 + 毛玻璃 + 同心圆角」──
  '#gmplug-panel{background:color-mix(in srgb, var(--bg) 95%, transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:var(--shadow);border-radius:16px;border:1px solid var(--line);letter-spacing:.01em;font-variant-numeric:tabular-nums}',
  /* v0.71.7：手机端兜底 —— 用动态视口（dvh）算高度（地址栏收起/展开都算得对），
     并把贴边留白交给安全区。真机报过"看不见面板"，见 gmUiEnsureVisible 的自愈逻辑。 */
  '#gmplug-panel{max-height:calc(100dvh - 28px)}',
  /* v0.71.7：导出选择弹窗自己的按钮样式 —— .draw/.ghost 是 #gmplug-panel 作用域的，
     弹窗挂在 documentElement 上，不补这套就会变成浏览器默认白底按钮（截图踩到）。 */
  '#gmplug-expask button{font:inherit;font-size:12px;cursor:pointer;border-radius:8px;padding:7px 10px;border:1px solid var(--line);background:var(--bg);color:var(--txt);text-align:left;width:100%}',
  '#gmplug-expask button[data-scope="all"]{background:var(--acc);color:var(--onAcc);border-color:color-mix(in srgb, var(--acc) 55%, transparent);font-weight:700;text-align:center}',
  '#gmplug-expask button[data-scope="cancel"]{background:transparent;color:var(--txt2);text-align:center;width:auto}',
  '@media (max-width:480px){#gmplug-panel{right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));max-height:calc(100dvh - 16px)}}',
  /* v0.71.9：手机上的「回顶」按钮原来 bottom:62px 会和设置页签重叠（用户实测点不到）。
     挪到面板右缘中段、缩小一点、再降点不透明度，不挡任何按钮。 */
  '@media (max-width:520px){#gmplug-panel .gmtop{right:0;bottom:auto;top:50%;transform:translateY(-50%);width:20px;height:46px;border-radius:10px 0 0 10px;font-size:12px;opacity:.45;border-right:0}#gmplug-panel .gmtop:hover,#gmplug-panel .gmtop:active{opacity:.9}}',
  /* v0.71.9：设置页标题换行（「API 设置」被挤成两行）。
     标题不折行、说明文字放不下就省略号，桌面端有空间不会触发。 */
  '#gmplug-panel .ct>.ft-label{white-space:nowrap;flex:0 0 auto}',
  '#gmplug-panel .ct>.note{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '#gmplug-panel .hd{padding:13px 16px;font-weight:600;letter-spacing:.04em;background:var(--bg2);border-bottom:1px solid var(--line)}',
  '#gmplug-panel .hd .dot{width:6px;height:6px;background:var(--acc);box-shadow:0 0 8px color-mix(in srgb, var(--acc) 70%, transparent)}',
  // ★ v0.69.2 状态提示行：加粗 + 主题色高亮 + 左侧导引条（原来用最淡的 --dim，几乎看不见）
  '#gmplug-panel .status{padding:7px 15px;font-size:12px;font-weight:600;letter-spacing:.02em;'
    + 'color:var(--accTxt);background:color-mix(in srgb, var(--acc) 12%, var(--bg));'
    + 'border-bottom:1px solid color-mix(in srgb, var(--acc) 30%, transparent);'
    + 'border-left:3px solid var(--acc);text-shadow:0 0 12px color-mix(in srgb, var(--acc) 22%, transparent)}',
  '#gmplug-panel .bd{padding:10px 14px 14px}',
  '#gmplug-panel .card{background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:12px 13px;margin:9px 0;box-shadow:inset 0 1px 0 color-mix(in srgb, var(--fg) 6%, transparent),0 3px 12px rgba(0,0,0,.1)}',
  '#gmplug-panel .card.hero{border-color:color-mix(in srgb, var(--acc) 38%, transparent);background:linear-gradient(180deg,color-mix(in srgb, var(--acc) 7%, var(--bg2)),var(--bg2))}',
  // 去掉卡片标题彩色 Emoji 后，用 2.5px 主题色短竖线做精致锚点（折叠头已有 ▸ 箭头不重复加）
  '#gmplug-panel .ct:not(.foldhead)::before{content:"";display:inline-block;width:3px;height:12px;border-radius:2px;background:var(--acc);margin-right:7px;flex:0 0 auto}',
  // 输入框与下拉框聚焦柔光晕
  '#gmplug-panel textarea:focus,#gmplug-panel input:not([type=range]):not([type=checkbox]):focus,#gmplug-panel select:focus{border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb, var(--acc) 18%, transparent)}',
  // 抽签概率条加粗提亮 + 右侧百分比等宽醒目
  '#gmplug-panel input[type=range]::-webkit-slider-runnable-track{height:7px;border-radius:7px;background:linear-gradient(90deg,var(--acc) 0,var(--acc2) var(--p),color-mix(in srgb, var(--fg) 14%, transparent) var(--p),color-mix(in srgb, var(--fg) 14%, transparent) 100%)}',
  '#gmplug-panel input[type=range]::-webkit-slider-thumb{width:20px;height:20px;margin-top:-6.5px;background:var(--bg2);border:3.5px solid var(--acc);box-shadow:0 0 0 4px color-mix(in srgb, var(--acc) 22%, transparent),0 2px 6px rgba(0,0,0,.45)}',
  '#gmplug-panel .big,#gmplug-panel .pc{font-variant-numeric:tabular-nums}',
  // 弱化套娃子框：用微妙底色与左导引线代替一层层粗框
  '#gmplug-panel .evtag{margin:8px 0;border:none;border-left:2px solid color-mix(in srgb, var(--acc) 50%, transparent);border-radius:6px 10px 10px 6px;padding:6px 9px;background:color-mix(in srgb, var(--fg) 3%, transparent)}',
  '#gmplug-panel .evpool{margin:5px 0;border:none;border-left:1.5px solid var(--line);border-radius:4px 8px 8px 4px;padding:5px 8px;background:color-mix(in srgb, var(--fg) 2%, transparent)}',
  '#gmplug-panel .tagbox{margin:6px 0;padding:7px 9px;border:none;border-left:1.5px solid var(--line);border-radius:4px 8px 8px 4px;background:color-mix(in srgb, var(--fg) 2.2%, transparent)}',
  '#gmplug-panel .tagchip{border-radius:6px;background:color-mix(in srgb, var(--acc) 14%, transparent);border:1px solid color-mix(in srgb, var(--acc) 38%, transparent);color:var(--accTxt);padding:2px 8px;font-size:11.5px}',

  // ── 按钮三级层次：主动作实心高对比 / 常规清晰次级 / 列表小按钮紧凑静音 ──
  // white-space:nowrap：按钮文字绝不换行（v0.69.2：曾出现「+ 存预设」被挤成两行）
  '#gmplug-panel button{padding:7px 10px;border-radius:8px;border:1px solid color-mix(in srgb, var(--fg) 13%, transparent);background:color-mix(in srgb, var(--fg) 6%, transparent);color:var(--txt);font-weight:500;letter-spacing:.01em;white-space:nowrap;transition:transform .08s ease,background .15s ease,border-color .15s ease,color .15s ease,opacity .15s ease}',
  '#gmplug-panel button:hover:not(:disabled){background:color-mix(in srgb, var(--acc) 16%, transparent);border-color:color-mix(in srgb, var(--acc) 55%, transparent);color:var(--txt)}',
  '#gmplug-panel button:active:not(:disabled){transform:scale(.97)}',
  '#gmplug-panel button.ghost{background:color-mix(in srgb, var(--fg) 5%, transparent);border-color:color-mix(in srgb, var(--fg) 12%, transparent);color:var(--txt2)}',
  '#gmplug-panel button.ghost:hover:not(:disabled){background:color-mix(in srgb, var(--fg) 10%, transparent);border-color:color-mix(in srgb, var(--acc) 50%, transparent);color:var(--txt)}',
  // ★ 主高亮按钮（抽签 / 写事件 / 确定）：实心高对比主强调色，一眼聚焦
  '#gmplug-panel button.draw{background:var(--acc);border:1px solid var(--acc);color:var(--onAcc);font-weight:700;box-shadow:0 2px 12px color-mix(in srgb, var(--acc) 28%, transparent)}',
  '#gmplug-panel button.draw:hover:not(:disabled){filter:brightness(1.08);background:var(--acc);border-color:var(--acc);color:var(--onAcc)}',
  // ★ 注入按钮（#gmplug-inject）：未武装时用实心次强调色（冷翠/墨玉）与抽签区分；已武装时琥珀金描边提醒
  '#gmplug-panel #gmplug-inject.draw{background:var(--acc2);border-color:var(--acc2);color:var(--onAcc2,var(--onAcc));box-shadow:0 2px 12px color-mix(in srgb, var(--acc2) 26%, transparent)}',
  '#gmplug-panel #gmplug-inject.draw:hover:not(:disabled){filter:brightness(1.08);background:var(--acc2);border-color:var(--acc2);color:var(--onAcc2,var(--onAcc))}',
  '#gmplug-panel #gmplug-inject.ghost{border-color:color-mix(in srgb, var(--acc2) 55%, transparent);color:var(--acc2);background:color-mix(in srgb, var(--acc2) 12%, transparent);font-weight:600}',
  // ★ 暂停按钮（#gmplug-pausebtn）：运行态清晰可见，暂停态（.on）琥珀金实心高亮
  '#gmplug-panel .onoff{flex:0 0 42px!important;padding:5px 0;font-size:12px;font-weight:700;border-radius:8px}',
  '#gmplug-panel .onoff.off{background:color-mix(in srgb, var(--fg) 7%, transparent);border-color:color-mix(in srgb, var(--fg) 18%, transparent);color:var(--txt)}',
  '#gmplug-panel .onoff.on{background:var(--warn)!important;border-color:var(--warn)!important;color:#1a1204!important;box-shadow:0 2px 12px color-mix(in srgb, var(--warn) 35%, transparent)}',
  /* ★ v0.97.4（用户 2026-12-08）：`.onoff.on` 的琥珀色是给「暂停」用的语义色（暂停=警示），
     但「空轮推进方向：开」是常态开关，不该跟着琥珀走 —— 否则浅色主题下永远是土黄，和主题色不搭。
     所以给常态开关一个 .accent 变体，走主题主色；暂停按钮保持原样。 */
  '#gmplug-panel .onoff.accent.on{background:var(--acc)!important;border-color:var(--acc)!important;color:var(--onAcc,#181308)!important;box-shadow:0 2px 12px color-mix(in srgb, var(--acc) 35%, transparent)}',
  // ★ 修复行内小按钮被 #gmplug-panel button{flex:1} 拉长的问题（日历「删」、池子设置行、标签行全部回归紧凑尺寸）
  '#gmplug-panel :is(.evbtn,.evdel,.gm-qbtn),#gmplug-panel :is(.tagrow,.evpool-meta,.evtag-hd,.evacts) button{flex:0 0 auto!important;width:auto!important}',
  '#gmplug-panel .evbtn{background:transparent;border:1px solid color-mix(in srgb, var(--fg) 11%, transparent);color:var(--dim);border-radius:6px;padding:2px 7px;min-width:24px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:500;line-height:1;opacity:.82}',
  '#gmplug-panel .evrow:hover .evbtn,#gmplug-panel .bk:hover .evbtn,#gmplug-panel .tagrow:hover .evbtn,#gmplug-panel .evpool-meta:hover .evbtn{opacity:.96;color:var(--txt2);border-color:color-mix(in srgb, var(--fg) 18%, transparent)}',
  '#gmplug-panel .evbtn:hover{opacity:1!important;background:color-mix(in srgb, var(--acc) 18%, transparent);border-color:color-mix(in srgb, var(--acc) 55%, transparent)!important;color:var(--accTxt)!important}',
  '#gmplug-panel .evdel{background:transparent;border:1px solid color-mix(in srgb, var(--fg) 10%, transparent);color:var(--dim);border-radius:6px;padding:2px 7px;min-width:24px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:500;line-height:1;opacity:.75}',
  '#gmplug-panel .evrow:hover .evdel,#gmplug-panel .tagrow:hover .evdel,#gmplug-panel .evpool-meta:hover .evdel{opacity:.92}',
  '#gmplug-panel .evdel:hover{opacity:1!important;background:color-mix(in srgb, var(--danger) 18%, transparent);border-color:color-mix(in srgb, var(--danger) 55%, transparent)!important;color:var(--danger)!important}',
  // 底部/顶部页签栏更鲜明
  '#gmplug-panel .gmplug-tabs{gap:6px;padding:6px 14px 10px}',
  '#gmplug-panel .gmplug-tabs button{padding:7px 4px;border-radius:8px;border:1px solid color-mix(in srgb, var(--fg) 8%, transparent);background:color-mix(in srgb, var(--fg) 4%, transparent);color:var(--dim);font-size:12px;font-weight:500}',
  '#gmplug-panel .gmplug-tabs button:hover{color:var(--txt);background:color-mix(in srgb, var(--fg) 8%, transparent)}',
  '#gmplug-panel .gmplug-tabs button.on{background:color-mix(in srgb, var(--acc) 22%, transparent);border-color:var(--acc);color:var(--accTxt);font-weight:700;box-shadow:inset 0 1px 0 color-mix(in srgb, var(--fg) 10%, transparent)}',
  // 回顶钮与悬浮球走主题色
  '#gmplug-panel .gmtop{background:color-mix(in srgb, var(--bg2) 85%, var(--acc));color:var(--accTxt);border:1px solid color-mix(in srgb, var(--acc) 45%, transparent);box-shadow:0 4px 14px rgba(0,0,0,.38)}',
  // ── v0.69.6 悬浮球：D20 六边形 + 中心四角星芒（SVG）· 磨砂玻璃 · 待机淡/悬停亮 · 注入时呼吸光晕 ──
  '#gmplug-orb{background:color-mix(in srgb, var(--bg2) 74%, transparent)!important;color:var(--accTxt)!important;'
    + 'border:1px solid color-mix(in srgb, var(--fg) 17%, transparent)!important;'
    + 'box-shadow:0 6px 22px rgba(0,0,0,.42),inset 0 1px 0 color-mix(in srgb, var(--fg) 11%, transparent)!important;'
    + 'backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);'
    + 'transition:opacity .22s ease,border-color .22s ease,box-shadow .22s ease,transform .12s ease,scale .12s ease;'
    + 'font-family:system-ui,-apple-system,sans-serif}',
  '#gmplug-orb svg{display:block;width:54%;height:54%;pointer-events:none}',
  '#gmplug-orb .event-sparkle{transform-box:view-box;transform-origin:12px 12px}',
  '#gmplug-orb:hover,#gmplug-orb.is-triggering{opacity:1!important}',
  '#gmplug-orb:hover{border-color:color-mix(in srgb, var(--acc) 62%, transparent)!important;'
    + 'box-shadow:0 6px 26px rgba(0,0,0,.5),0 0 0 3px color-mix(in srgb, var(--acc) 17%, transparent),inset 0 1px 0 color-mix(in srgb, var(--fg) 12%, transparent)!important}',
  '#gmplug-orb:active{scale:.94}',
  // 事件触发态：外圈柔和呼吸光晕（跟随主题色）
  '@keyframes gm-orb-breathe{0%{box-shadow:0 6px 22px rgba(0,0,0,.42),0 0 0 0 color-mix(in srgb, var(--acc) 52%, transparent)}'
    + '72%{box-shadow:0 6px 26px rgba(0,0,0,.46),0 0 0 13px color-mix(in srgb, var(--acc) 0%, transparent)}'
    + '100%{box-shadow:0 6px 22px rgba(0,0,0,.42),0 0 0 0 color-mix(in srgb, var(--acc) 0%, transparent)}}',
  // 星芒：缓慢旋转 + 轻微放大
  '@keyframes gm-orb-spark{0%{transform:rotate(0deg) scale(1)}45%{transform:rotate(180deg) scale(1.3)}100%{transform:rotate(360deg) scale(1)}}',
  '#gmplug-orb.is-triggering{animation:gm-orb-breathe 1.7s ease-out 2!important}',
  '#gmplug-orb.is-triggering .event-sparkle{animation:gm-orb-spark 1.7s ease-in-out 1!important}',
  '@media (prefers-reduced-motion:reduce){#gmplug-orb.is-triggering,#gmplug-orb.is-triggering .event-sparkle{animation:none!important}}',
  // ── v0.92.0 悬浮球三态：抽中红光 / 事件中主题色呼吸 / 空闲静止 ──
  // 不堆红点、不堆未读；颜色全部走主题 --acc。
  '#gmplug-orb.is-event-live,#gmplug-orb.is-event-hit{opacity:1!important}',
  '#gmplug-orb.is-event-live{border-color:color-mix(in srgb, var(--acc) 55%, transparent)!important}',
  /* 事件中（占用锁/余韵锁）：外框呼吸出主题色光芒，表示“正在干活”。 */
  '#gmplug-orb.is-event-live::after{content:"";position:absolute;inset:-2px;border-radius:50%;pointer-events:none;'
    + 'border:1.5px solid color-mix(in srgb, var(--acc) 55%, transparent);'
    + 'box-shadow:0 0 10px color-mix(in srgb, var(--acc) 30%, transparent);'
    + 'animation:gm-orb-live 2.8s ease-in-out infinite}',
  '@keyframes gm-orb-live{0%,100%{opacity:.4;box-shadow:0 0 8px color-mix(in srgb, var(--acc) 22%, transparent)}'
    + '50%{opacity:1;box-shadow:0 0 20px color-mix(in srgb, var(--acc) 55%, transparent)}}',
  /* 抽中瞬间：外框一阵克制的红光（不铺满整球），星芒转两圈。 */
  '#gmplug-orb.is-event-hit::before{content:"";position:absolute;inset:-4px;border-radius:50%;pointer-events:none;'
    + 'border:2px solid rgba(255,90,90,.8);box-shadow:0 0 16px rgba(255,70,70,.5),inset 0 0 10px rgba(255,70,70,.18);'
    + 'animation:gm-orb-red 2.4s ease-out 1}',
  '@keyframes gm-orb-red{0%{opacity:0;transform:scale(.94)}10%{opacity:1;transform:scale(1.02)}'
    + '24%{opacity:.35;transform:scale(1.03)}38%{opacity:1;transform:scale(1.05)}70%{opacity:.6;transform:scale(1.06)}'
    + '100%{opacity:0;transform:scale(1.08)}}',
  '#gmplug-orb.is-event-hit .event-sparkle{animation:gm-orb-spark 1.6s ease-in-out 2!important}',
  '#gmplug-orb.is-event-hit.is-event-live::after{animation:none!important;opacity:0!important}',
  '@media (prefers-reduced-motion:reduce){#gmplug-orb.is-event-live::after{animation:none!important;opacity:.55!important}'
    + '#gmplug-orb.is-event-hit::before{animation:none!important;opacity:.55!important}'
    + '#gmplug-orb.is-event-hit .event-sparkle{animation:none!important}}',
  // 「➕加事件 / 编辑事件 / 超随机 / 画外 / 导入」四个浮窗统一接入主题
  ':is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit){background:var(--bg2)!important;color:var(--txt)!important;border:1px solid var(--line)!important;border-radius:14px!important;box-shadow:var(--shadow)!important;font-family:system-ui,-apple-system,sans-serif}',
  ':is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) h3{margin:0 0 10px;font-size:14px;color:var(--acc)!important}',
  ':is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) label,:is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) p{color:var(--dim)!important}',
  ':is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) textarea,:is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) input:not([type=checkbox]):not([type=file]),:is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) select{background:color-mix(in srgb, var(--fg) 5%, transparent)!important;color:var(--txt)!important;border:1px solid var(--line)!important;border-radius:8px!important;padding:6px 8px!important;font-family:inherit;font-size:12px}',
  ':is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) button{border-radius:8px!important;padding:6px 14px!important;font-size:12px;cursor:pointer;border:1px solid var(--line)!important;background:color-mix(in srgb, var(--fg) 6%, transparent)!important;color:var(--txt2)!important}',
  ':is(#gmplug-evform,#gmplug-randsuper,#gmplug-omake,#gmplug-evimport,#gmplug-pooledit) :is(#gmplug-ev-save,#gmplug-efe-save,#gmrs-save,#gmo-save,#gmplug-evimport-do){background:var(--acc)!important;border-color:var(--acc)!important;color:var(--onAcc)!important;font-weight:700}',
  // 弹窗确认按钮字色用 --onAcc（保证香槟金等亮色主题上文字清晰）
  '.gmplug-dlg-f .gmplug-dlg-o{color:var(--onAcc)}',
  // ── 卡片右上角「?」说明开关与收纳盒 ──
  '#gmplug-panel .gm-qbtn{flex:0 0 auto!important;width:18px!important;height:18px!important;padding:0!important;margin-left:auto;border-radius:50%;border:1px solid color-mix(in srgb, var(--fg) 16%, transparent);background:transparent;color:var(--dim);font-size:10.5px;font-weight:600;line-height:16px;text-align:center;cursor:pointer;user-select:none;transition:all .15s ease}',
  '#gmplug-panel .gm-qbtn:hover,#gmplug-panel .gm-qbtn.on{border-color:var(--acc);color:var(--accTxt);background:color-mix(in srgb, var(--acc) 18%, transparent)}',
  '#gmplug-panel .gm-qbox{display:none;margin:4px 0 8px;padding:7px 10px;border-radius:8px;background:color-mix(in srgb, var(--fg) 3.5%, transparent);border-left:2px solid color-mix(in srgb, var(--acc) 55%, transparent);color:var(--dim);font-size:11px;line-height:1.6}',
  '#gmplug-panel .gm-qbox.on{display:block}',
  '#gmplug-panel .gm-qbox b{color:var(--txt2);font-weight:600}',

  // ── v0.69.3 第三页（内容页）重排：池子标题行收敛 + 高级设置折叠 + 方向卡对齐 ──
  // 池子标题行：名称 + 条数在左，操作按钮在右（不再让 4 个设置控件平铺成一排）
  '#gmplug-panel .evpool-hd{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
  '#gmplug-panel .evpool-nm{font-weight:700;cursor:pointer;transition:color .15s}',
  '#gmplug-panel .evpool-nm:hover{color:var(--acc)}',
  '#gmplug-panel .evpool-n{font-size:10.5px;color:var(--dim);font-weight:400}',
  '#gmplug-panel .evpool-acts{margin-left:auto;display:flex;align-items:center;gap:4px;flex-wrap:wrap}',
  '#gmplug-panel .evpool-acts>button{flex:0 0 auto!important}',
  // 醒目按钮：随机设置 / 画外设置（属于"这个池子的专属配置"，要能一眼看到）
  '#gmplug-panel .evbtn.hot{color:var(--accTxt);border-color:color-mix(in srgb, var(--acc) 55%, transparent);background:color-mix(in srgb, var(--acc) 15%, transparent);font-weight:600}',
  '#gmplug-panel .evbtn.hot:hover{background:color-mix(in srgb, var(--acc) 26%, transparent)!important;color:var(--accTxt)!important}',
  // 高级设置按钮「开启中」状态
  '#gmplug-panel .evbtn.on{color:var(--accTxt);border-color:var(--acc);background:color-mix(in srgb, var(--acc) 20%, transparent)}',
  // 池子高级设置区（默认收起）：两列对齐，标签在左、控件在右
  '#gmplug-panel .evpool-set{margin:5px 0 7px;padding:8px 10px;border-radius:8px;border-left:2px solid color-mix(in srgb, var(--acc) 40%, transparent);background:color-mix(in srgb, var(--fg) 4%, transparent);display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:6px 10px;font-size:11px}',
  '#gmplug-panel .evpool-set>span.k{color:var(--dim);white-space:nowrap}',
  '#gmplug-panel .evpool-set input.txt,#gmplug-panel .evpool-set select{width:100%;box-sizing:border-box}',
  // 标签 / 方向的名字输入框：不再拉满整行（field-sizing 让宽度跟着内容走）
  '#gmplug-panel .tagrow>input.txt{field-sizing:content;flex:0 1 auto;width:auto;min-width:96px;max-width:260px}',
  '#gmplug-panel .tagrow>.tagrow-sp{flex:1 1 auto;min-width:0}',
  // 方向卡三行设置（尾部 / 尺度 / 落地）：label 与控件左右对齐，不再被截断
  '#gmplug-panel .dirset{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:7px 10px;margin-top:8px;font-size:11px}',
  '#gmplug-panel .dirset>.k{color:var(--dim);white-space:nowrap;text-align:right}',
  '#gmplug-panel .dirset>.k i{display:block;font-style:normal;font-size:9.5px;opacity:.72;font-weight:400}',
  '#gmplug-panel .dirset select,#gmplug-panel .dirset input.txt{width:100%;box-sizing:border-box}',
  // ★ 池设置弹窗在面板外（挂在 documentElement），上面那些 #gmplug-panel 作用域的网格规则盖不到它
  '#gmplug-pooledit .evpool-set{display:grid;grid-template-columns:minmax(70px,30%) minmax(0,1fr);align-items:center;gap:7px 10px;margin:6px 0;font-size:11.5px}',
  '#gmplug-pooledit .evpool-set>span.k{color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '#gmplug-pooledit .evpool-set input.txt,#gmplug-pooledit .evpool-set select{width:100%;box-sizing:border-box}',
  '#gmplug-pooledit .evpool-set input[type=number]{width:84px}',
  /* ★ v0.73.0：控件下方的小字说明（不再塞进左侧标签列，否则 auto 列被撑爆、输入框变 18px） */
  '#gmplug-pooledit .evpool-set .hint{display:block;font-size:10px;line-height:1.5;color:var(--dim);font-style:normal;margin-top:2px}',

  // ── v0.69.4 标签胶囊化（普通标签 = 名字 + 定义；方向 = 带三项配置，仍用折叠行）──
  '#gmplug-panel .tagchip{cursor:pointer;user-select:none;transition:background .15s,border-color .15s,color .15s}',
  // 无定义（纯词条）：虚线 + 更淡，和"写过定义"的一眼可分
  '#gmplug-panel .tagchip.bare{background:color-mix(in srgb, var(--fg) 5%, transparent);border-style:dashed;border-color:color-mix(in srgb, var(--fg) 22%, transparent);color:var(--txt2)}',
  '#gmplug-panel .tagchip.on{border-color:var(--acc);background:color-mix(in srgb, var(--acc) 26%, transparent);color:var(--accTxt)}',
  '#gmplug-panel .tagchip .tc-del{cursor:pointer;color:var(--dim);font-weight:700;margin-left:2px;opacity:.6;transition:color .15s,opacity .15s}',
  '#gmplug-panel .tagchip:hover .tc-del{opacity:1}',
  '#gmplug-panel .tagchip .tc-del:hover{color:var(--danger);opacity:1}',
  /* ★ v0.69.8：弹窗里的标签 × 太不显眼（用户 2026-11-22：「点叉你没说我差点没发现」）。
     根因：`.tc-del` 的样式全都写在 `#gmplug-panel` 下面，而弹窗挂在面板外面 → 那个 × 是裸 <b>，
     没有颜色、没有边距、没有 hover，看着就是标签名末尾的一个小符号。
     这里给「面板 + 所有弹窗」统一一条：平时就是危险色、带一点点底色，让人一眼看出这是删除。 */
  ':is(#gmplug-panel,#gmplug-evform,#gmplug-pooledit,#gmplug-evimport,#gmplug-randsuper,#gmplug-omake) .tagchip .tc-del{cursor:pointer;color:var(--danger)!important;font-weight:700;margin-left:5px;padding:0 3px;border-radius:4px;line-height:1.35;opacity:.92;transition:background .15s,color .15s,opacity .15s}',
  ':is(#gmplug-panel,#gmplug-evform,#gmplug-pooledit,#gmplug-evimport,#gmplug-randsuper,#gmplug-omake) .tagchip .tc-del:hover{background:color-mix(in srgb, var(--danger) 22%, transparent);color:var(--danger)!important;opacity:1}',
  /* 胶囊本体同理：`.tagchip` 的花色也只写在 `#gmplug-panel` 下 → 弹窗里是裸文字「996 × 一次性 ×」。
     这里补齐「胶囊感」：连底色 / 圆角 / 描边 / 行高，让它和标签库里的胶囊长得一样。 */
  ':is(#gmplug-evform,#gmplug-pooledit,#gmplug-evimport,#gmplug-randsuper,#gmplug-omake) .tagpick{display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
  ':is(#gmplug-evform,#gmplug-pooledit,#gmplug-evimport,#gmplug-randsuper,#gmplug-omake) .tagchip{display:inline-flex;align-items:center;gap:2px;border-radius:999px;padding:2px 10px;font-size:11.5px;line-height:1.6;background:color-mix(in srgb, var(--acc) 16%, transparent);border:1px solid color-mix(in srgb, var(--acc) 42%, transparent);color:var(--accTxt)}',
  // 点胶囊后就地展开的编辑块
  '#gmplug-panel .tag-edit{margin:7px 0 9px;padding:9px 10px;border-radius:8px;border-left:2px solid color-mix(in srgb, var(--acc) 48%, transparent);background:color-mix(in srgb, var(--fg) 4%, transparent)}',
  '#gmplug-panel .tag-edit textarea{width:100%;box-sizing:border-box}',
  // 写作方向行：只读名字 + 只读摘要
  '#gmplug-panel .dir-nm{font-weight:700;cursor:pointer;white-space:nowrap;transition:color .15s}',
  '#gmplug-panel .dir-nm:hover{color:var(--acc)}',
  '#gmplug-panel .dir-sum{flex:1 1 auto;min-width:0;font-size:10.5px;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',

  // ── v0.69.5 池子拖拽改归类：手柄 ≡ + 拖拽目标高亮 + 跟随指针的浮标 ──
  '#gmplug-panel .evpool-grip{cursor:grab;color:var(--dim);font-size:14px;line-height:1;padding:0 5px;user-select:none;touch-action:none;opacity:.55;transition:opacity .15s,color .15s;border-radius:4px}',
  '#gmplug-panel .evpool-grip:hover{opacity:1;color:var(--acc);background:color-mix(in srgb, var(--acc) 12%, transparent)}',
  '#gmplug-panel .evpool-grip:active{cursor:grabbing}',
  '#gmplug-panel .evtag.gm-drop-target{border-left-color:var(--acc)!important;background:color-mix(in srgb, var(--acc) 11%, transparent)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb, var(--acc) 50%, transparent)}',
  '#gmplug-panel .evtag.gm-drop-target>.evtag-hd{color:var(--accTxt)}',
  // 拖拽浮标挂在 documentElement 上（拿不到面板变量，颜色由 JS 读计算值写内联）
  '.gmplug-dragghost{position:fixed;z-index:2147483500;pointer-events:none;transform:translate(-50%,-140%);padding:5px 12px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,.45);font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}',
].join('');

const panelCss = themeify(read('gm-panel.css') + EXTRA_CSS) + GM_THEMES_CSS;

// 4d. 事件编辑 + 导入导出：去掉 export 行
let eventedit = read('gm-eventedit.js');
eventedit = eventedit.replace(/^export .*$/gm, '').trim();

// 4j. 在册暗线页（v0.82.0）
let darkpage = read('gm-darkpage.js');
darkpage = darkpage.replace(/^export .*$/gm, '').trim();

// 4k. 活世界（NPC Life）单向只读桥接层（v1.0.14）
let npcLifeBridge = read('gm-npclife-bridge.js');
npcLifeBridge = npcLifeBridge.replace(/^export .*$/gm, '').trim();

// 4g. 第六页：节日模板（可编辑）
let calpage = read('gm-calpage.js');
calpage = calpage.replace(/^export .*$/gm, '').trim();

// 4f. 第五页：调度台文案（逐句可改）
let tpl = read('gm-tpl.js');
tpl = tpl.replace(/^export .*$/gm, '').trim();

// 4i. 引擎协议块（执行层，v0.46.0）
let proto = read('gm-proto.js');
proto = proto.replace(/^export .*$/gm, '').trim();

// 4h. 第 2 页：AI 写事件（v0.36.0）
let ai = read('gm-ai.js');
ai = ai.replace(/^export .*$/gm, '').trim();

// 4e. 第一页（抽签框/写事件/池子选择/自检）
let page1 = read('gm-page1.js');
page1 = page1.replace(/^export .*$/gm, '').trim();

const rPanel = (await import('./build-r17.mjs')).makePanel(read);
// 5. 拼装
let script = read('gm-engine-script.js');
// 更新日志收录全部已写说明的版本（≤当前版本），不以“是否单独进过发布清单”过滤：
// 不少中间版本只在本地交付或汇总进下一版，仍应留在内置更新日志里。
// 日期只取已登记的发布版本；没登记过的版本留空，本地包不虚构发布日期。
const currentVersion = script.match(/const GM_ENGINE_VERSION = '([\d.]+)'/)[1];
const manifestFile = ['../manifest.json', 'assets/manifest.json', '../../发布/gm-engine/manifest.json']
  .map((rel) => path.resolve(dir, rel))
  .find((p) => fs.existsSync(p));
const published = manifestFile ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')).versions : [];
const compare = (a,b) => a.localeCompare(b, 'en', {numeric:true});
const history = fs.readdirSync(path.join(dir, 'release-notes'))
  .filter(f => /^\d+\.\d+\.\d+\.txt$/.test(f))
  .map(f => f.slice(0,-4)).filter(v => compare(v,currentVersion) <= 0)
  .sort((a,b) => compare(b,a)).map(version => ({
    version, date: version === currentVersion ? '' : published.find(v=>v.version===version)?.date || '',
    notes: read('release-notes/' + version + '.txt').split(/\r?\n/).map(s=>s.replace(/^[-·*\s]+/,'').trim()).filter(Boolean),
  }));
if (history[0]?.version !== currentVersion || !history[0].notes.length) throw Error('缺少当前版本更新说明');
script = script
  .replace('// __EVENT_DB__ 占位，构建时替换为 EVENT_DB.js 的内容', () => 'const EVENT_DB = ' + eventDb + ';\n/* 动态池占位：超随机/超随机·大世界/自定义（空数组，运行时生成事件） */\n["超随机", "超随机·大世界", "自定义"].forEach(function (k) { if (!EVENT_DB[k]) { EVENT_DB[k] = []; } });')
  .replace('// __DYNPOOL__ 占位', () => dynpool)
  .replace('// __PICK__ 占位', () => pick)
  .replace('// __REPLAY__ 占位', () => replay)
  .replace('// __TAGSEED__ 占位（构建时注入预置标签：各池尾部 + 一次性）', () => 'const TAG_SEED = ' + tagSeed + ';')
  .replace('// __FACTORY_META__ 占位（构建时注入官方大类/归类/尾巴/落地）', () => 'const GM_FACTORY_META = ' + factoryMeta + ';\nconst GM_PACK_VERSION = ' + JSON.stringify(factoryPack['版本'] || 'GM引擎事件包') + ';')
  .replace('// __RENDER__ 占位', () => render)
  .replace('// __CALENDAR__ 占位', () => calendar)
  .replace('// __CSS__ 占位（构建时注入 V2.50 原版面板 CSS）', () => 'const GM_PANEL_CSS = ' + JSON.stringify(panelCss) + ';')
  .replace('// __DIALOG__ 占位', () => dialog)
  .replace('// __HISTORY__ 占位', () => 'const GM_HISTORY = ' + JSON.stringify(history) + ';\n' + read('gm-history.js'))
  .replace('// __UI__ 占位', () => ui+'\n'+read('gm-r17.js')+'\n'+rPanel)
  .replace('// __EVENTEDIT__ 占位', () => eventedit)
  .replace('// __PAGE1__ 占位', () => page1)
  .replace('// __AI__ 占位', () => ai)
  .replace('// __SEEDPACKS__ 占位（构建时注入 6 大块种子库）', () => 'const GM_AI_SEED_PACKS_DEF = ' + JSON.stringify(seedPacks) + ';\nconst GM_AI_LEAP_SEEDS_DEF = ' + JSON.stringify(leapSeeds) + ';')
  .replace('// __TPL__ 占位', () => tpl)
  .replace('// __PROMPTS__ 占位', () => 'const GM_PROMPTS_FACTORY = ' + JSON.stringify(JSON.parse(read('prompts-factory.json'))) + ';\n' + read('gm-prompts.js') + '\n' + read('gm-prompt-editor.js'))
  .replace('// __CONTENT_UPDATES__ 占位', () => ['gm-content-schema.js','gm-content-update.js','gm-content-remote.js','gm-content-review.js'].map(f=>read(f)).join('\n'))
  .replace('// __REGEX_PACK__ 占位', () => rxModule)
  .replace('// __PROTO__ 占位', () => proto)
  .replace('// __CALPAGE__ 占位', () => calpage)
  .replace('// __DARKPAGE__ 占位', () => darkpage)
  .replace('// __NPCLIFE_BRIDGE__ 占位', () => npcLifeBridge);

// 去掉残留的 import 行（纯函数模块顶部可能有 import）
script = script.replace(/^import .*$/gm, '');
/* ★ 2026-12-25：统一 LF 后再写盘。Windows 编辑可能只在某一行留下 CRLF，Git 提交会把 CRLF
   规范成 LF；若发布脚本按带 CRLF 的字符串算 sha，就会和远端真实文件不一致（1.1.2 更新失败）。 */
script = script.replace(/\r\n?/g, '\n');

// 1.0.14 本地版曾被内置骰台的结束标签截断，三个入口均未挂载。
if (/<\/script(?=[\s/>])/i.test(script)) throw Error('内联脚本含未转义的结束标签，请在对应数据序列化处转义');

// 6. 输出中间产物 content.js（便于检查）
fs.writeFileSync(path.join(dir, 'built-content.js'), script, 'utf8');
console.log('built-content.js 生成，长度', script.length, '字符', (script.length / 1024).toFixed(1), 'KB');

// 7. 用 node 语法检查（作为 module 解析，但去掉 import 后应能 parse）
try {
  new Function(script);   // 只解析不执行（顶层 await 不存在，OK）
  console.log('✅ 语法检查通过');
} catch (e) {
  console.error('❌ 语法错误:', e.message);
}
