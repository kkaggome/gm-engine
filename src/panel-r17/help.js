/* 页内帮助（FAQ）数据与行为。
 * 文案由 _tmp/guide-preview/gen-r17-help.mjs 从
 * 交付/GM调度引擎插件化/DSH-引导规划-AI写与我的故事.md 生成。
 * 改文案：改 md 后重跑生成器；不要手改这里的字符串。 */
const GM_R17_HELP = {"run":{"title":"跑团节奏与救急","lead":"不用再绞尽脑汁想怎么推剧情，事件会自己送到身边——按你遇到的情况点题即查：","items":[{"q":"这套工具是怎么推剧情的？（三层推力）","points":["\u003cstrong>长线（暗线）\u003c/strong>：无暗线时让模型推演一个「中心戏剧性问题」当长线方向；带变量记忆，无变化不每轮打卡防推进焦虑，也会随你的抉择改向。","\u003cstrong>当下（事件）与日常（空轮）\u003c/strong>：抽中事件即演（好感高偏角色主动，好感低偏外力驱动）；没事件时也有「空轮推进方」随机递方向，防日常只剩吃饭睡觉。"]},{"q":"嫌推得太紧或太慢 / 想立刻来个事件或自己当导演？","points":["\u003cstrong>调快慢与踩刹车\u003c/strong>：事件多寡拉「抽签概率」；正在深聊不想被打断，点面板或骰台上的 \u003cstrong>「暂停」\u003c/strong>（新抽签和当前推送中的事件都会停下）；不想被悬念追着跑就关「暗线」；没事件也想歇会儿去「我的故事」关空轮推进方。","\u003cstrong>要惊喜或自己写\u003c/strong>：想要事件又不想剧透签文，点消息下方命运骰台的 \u003cstrong>🎁 礼物图标\u003c/strong>（下轮必出，可撤销）；想自己指定剧情，在「临时安排」手写或抽一条改完点 \u003cstrong>「注入」\u003c/strong>（改字自动按灵感池走不串味，满意可点「存灵感」）。"]},{"q":"抽到的事件不喜欢，或没演好：重 roll、锁定、暂停怎么配合？","points":["\u003cstrong>刚抽到当轮\u003c/strong>：不喜欢事件 → 直接重生成/翻页（自动换一条并避开同楼刚出过的）；\u003cstrong>喜欢事件只是没写好\u003c/strong> → 点「临时安排 → \u003cstrong>锁定\u003c/strong>」再重生成（锁定只管 1 次，下次还想锁需再点）。","\u003cstrong>演了一轮之后（占用锁）\u003c/strong>：事件大多有 2~3 轮落地窗口供自然铺垫；上一楼定稿后即进占用锁，\u003cstrong>下一轮重 roll 不会换事件\u003c/strong>——演到一半不想继续演了，点 \u003cstrong>「暂停」\u003c/strong> 即可停推，后台占用轮数照常倒计时走完（另有高冲击后的「余韵期」与防重抽的「冷却 / 一次性」）。"]},{"q":"不想再抽到某条事件或雷点？三种「屏蔽」藏在哪？","points":["\u003cstrong>拉黑刚抽到的单条事件（入口较隐蔽！）\u003c/strong> → 点开本页中间折叠的 \u003cstrong>「本轮 ▾」\u003c/strong>，即可点 \u003cstrong>【本局屏蔽】\u003c/strong>（当前剧情照常演，本局以后不再随机抽到它；想恢复去本页最底下「屏蔽 → \u003cstrong>本局屏蔽（N）▾\u003c/strong>」）。","\u003cstrong>全局永久避雷\u003c/strong> → 在本页最底下「屏蔽」填 \u003cstrong>屏蔽词\u003c/strong>（正文含该词就不抽）或添加 \u003cstrong>屏蔽标签\u003c/strong>；某条事件所有档都永不想见，也可去「事件库」搜出来点 \u003ccode>×\u003c/code> 删掉。"]},{"q":"怎么分辨是「我自己档位没调对」，还是「写崩了该找作者反馈」？","points":["\u003cstrong>调偏好就能舒服\u003c/strong>：事件太密/太稀（调概率或余韵）、撞见雷点词/标签（加屏蔽）、角色贴太快（去我的故事关主动/甜蜜池）。","\u003cstrong>欢迎带截图或事件名来反馈拷打\u003c/strong>：模型为完成事件\u003cstrong>强行按头 OOC、无视前文硬转场\u003c/strong>；某条官方事件写得太死或尾注基调串味；或已演完却在窗口期反复重演同一幕。"]}]},"story":{"title":"我的故事 · 配池与权重","lead":"决定这局「哪些题材能出场、占多大比重、没事件时谁来动」——点题快速选看：","items":[{"q":"怎么配出合胃口的流派？（附慢热拉扯配法）","points":["\u003cstrong>直觉加减\u003c/strong>：想吵架升【争执】，不想谈心降【互相了解】，想刺激升【狗血】降【日常】；缺题材点「添加池」找回，改数字自动保存。","\u003cstrong>主动进攻型 / 慢热拉扯玩家推荐\u003c/strong>：不想让角色答应或倒贴太快 → 把【主动 / 甜蜜】移出或设 \u003ccode>0\u003c/code>，只开【日常互动 / 互相了解 / 裂缝 / 争执】这类通用张力池！（若发现某池默认落地轮数或事件本身跟多数卡撞车，欢迎报池名找作者修包～）"]},{"q":"直接改数字会弄乱别的卡吗？方案三层怎么存？","points":["\u003cstrong>放心试不串档\u003c/strong>：看顶部「当前生效」——哪怕原本跟随全局或角色卡，直接改数字/加减池都会自动变成 \u003cstrong>「本聊天专用」\u003c/strong>，绝不污染别的卡。","\u003cstrong>存方案复用\u003c/strong>：配满意了去下方「保存方案」另存；想让整张角色卡或全局默认都用它，去「方案应用」切换（优先级：\u003ccode>本聊天 &gt; 角色卡 &gt; 全局\u003c/code>）。"]},{"q":"权重 10 是 10% 吗？\u003ccode>设为 0\u003c/code>、\u003ccode>移出\u003c/code>、\u003ccode>全部均权\u003c/code> 差在哪？","points":["\u003cstrong>权重看相对比例\u003c/strong>：不用凑满 100（如仅两个等权池 + 抽签概率 50% ≈ 每池每轮 25%，行尾会实时估算；上方「自然降权」防连抽同池）。","\u003cstrong>三种操作区别\u003c/strong>：\u003ccode>0\u003c/code> 留在名单占坑但不抽；\u003ccode>移出\u003c/code> 收进底部「未加入的池」（库里内容不丢，随时加回）；\u003ccode>全部均权\u003c/code> 只把名单内权重 \u003ccode>&gt;0\u003c/code> 的池拉平到 \u003ccode>10\u003c/code>，保留 \u003ccode>0\u003c/code> 和未加入的池。"]},{"q":"下方的「空轮推进方」和「平缓余韵期」怎么调？","points":["\u003cstrong>空轮推进方\u003c/strong>：没抽到事件时，按你设的权重从「角色独立 / 双方交集 / 外力 / 牵动玩家」四择一推剧情；\u003cstrong>想没事件时彻底躺平纯聊就关掉\u003c/strong>（开关与权重随方案一起保存）。","\u003cstrong>平缓余韵期（全局）\u003c/strong>：高烈度事件后自动停抽几轮写余波、消化情绪；想单独改某个池的落地窗口或余韵轮数，去「事件库 → 点开该池 → ⚙︎ 池设置」。"]}]},"ai":{"title":"AI 写 · 盲盒与偏好说明","lead":"新版页面按「连 API → 选范围写事件 → 开尝鲜」即可上手（单次写 1~5 条刚好，写多了怕套路诶！）——常见疑惑点题即查：","items":[{"q":"写了，怎么跑团里没抽到？（兼：为什么写的事件没提我刚才的剧情？）","points":["\u003cstrong>抽到盲盒需三步同时满足\u003c/strong>：① 开了「自动化 → \u003cstrong>抽签时尝鲜\u003c/strong>」；② 本轮自动抽签先命中“有事件”，再按尝鲜比例优先摸盲盒（没摸中退回按权重抽正式池）；③ 盲盒的来源池在当前「我的故事」名单内（看自动化右上角 \u003cstrong>「本故事可用 X 条」\u003c/strong>，为 0 就是该题材池没进当前故事）。","\u003cstrong>不提当前剧情是正常设计\u003c/strong>：AI 写手\u003cstrong>不会读你的聊天记录\u003c/strong>（省 token 且防把单局细节写死），它只造通用事件钩子，结合上下文怎么演由主模型负责！"]},{"q":"「写完自动入盲盒 / 自动补货 / 抽签时尝鲜」三个开关怎么配合？","points":["\u003cstrong>各管一段、互不代替\u003c/strong>：\u003cstrong>写完自动入盲盒\u003c/strong>只管你手动点「写事件」后跳不跳过草稿（防剧透就开，想先审稿就关）；\u003cstrong>自动补货\u003c/strong>管可用库存少时后台发不发 API 请求补写（可能产生费用）；\u003cstrong>抽签时尝鲜\u003c/strong>只管跑团抽不抽盲盒。","\u003cstrong>防误花 API\u003c/strong>：关掉「抽签时尝鲜」\u003cstrong>不会\u003c/strong>自动停掉后台补货——只想纯手动写，记得把 \u003cstrong>「自动补货」\u003c/strong> 关掉！"]},{"q":"✨ 特殊彩蛋：怎么用「标签」喂出特定 XP 或解禁刺激口味？","points":["\u003cstrong>自建自由元素\u003c/strong>：去「事件库 → 标签库」建你想要的“自由元素”标签（比如触手、NTR（？）、纯爱或者酸涩等等），写手会按「角色与写作细节 → \u003cstrong>额外题材标签\u003c/strong>」的概率抽中它并往这个方向写！","\u003cstrong>解禁默认屏蔽\u003c/strong>：官方库里自带的 \u003cstrong>虐心 / 不洁 / 竞争者系\u003c/strong> 标签默认是全局屏蔽的，想写或想抽这类口味，记得先去跑团页底部「屏蔽」解除屏蔽哦～"]},{"q":"感觉写得不够好 / 演得不够好：该调哪里，什么时候找作者拷打？","points":["\u003cstrong>先试试调喂料\u003c/strong>：选「按『我的故事』权重随机」会跟当前故事取题，而 \u003cstrong>「我的写作偏好」和「灵感词库」是全局共用的\u003c/strong>——题材或文风不对胃口，可点「看范例并追加」写明偏爱场景与雷点，或调尺度与词库开关。","\u003cstrong>请直接来反馈拷打\u003c/strong>：如果一次写几条严重套路同质化、把角色台词和你的反应全写死成剧本不留白，或主模型总演不顺——请随时带草稿截图反馈，我将持续修改提示词拷打它！"]}]}};

function gmR17HelpDialog() {
  const m = state.modal;
  if (!m || m.type !== 'help') return '';
  const g = GM_R17_HELP[m.guide];
  if (!g) return '';
  const items = g.items.map(function (it, i) {
    return '<section class="r17-help-item">' +
      '<button type="button" class="r17-help-q" id="r17-help-q-' + i + '" aria-expanded="false" aria-controls="r17-help-a-' + i + '" data-act="helpQ">' +
        '<span class="r17-help-qtext">' + it.q + '</span><span class="r17-help-chev" aria-hidden="true">›</span>' +
      '</button>' +
      '<div class="r17-help-a" id="r17-help-a-' + i + '" role="region" aria-labelledby="r17-help-q-' + i + '" hidden>' +
        '<ul class="r17-help-points">' + it.points.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul>' +
      '</div>' +
    '</section>';
  }).join('');
  return '<div class="dialog wide r17-help-dialog" role="dialog" aria-modal="true" aria-labelledby="r17-help-title" tabindex="-1">' +
    '<div class="dialog-head">' +
      '<div class="dialog-title" id="r17-help-title">' + g.title + '</div>' +
      '<button type="button" class="dialog-close" data-act="closeModal" aria-label="关闭弹窗">×</button>' +
    '</div>' +
    '<div class="dialog-body">' +
      '<p class="r17-help-lead">' + g.lead + '</p>' +
      '<div class="r17-help-list">' + items + '</div>' +
    '</div>' +
    '<div class="dialog-actions r17-help-foot">' +
      '<span class="r17-help-footnote">点题目展开 · 再点收起</span>' +
      '<button type="button" class="btn primary" data-act="closeModal">知道了</button>' +
    '</div>' +
  '</div>';
}

/* 手风琴：只在当前 DOM 上切 hidden/aria，不调 apply、不写状态。 */
function gmR17HelpToggle(btn) {
  if (!btn) return;
  const root = btn.closest('.r17-help-dialog');
  if (!root) return;
  const wasOpen = btn.getAttribute('aria-expanded') === 'true';
  Array.prototype.forEach.call(root.querySelectorAll('.r17-help-item'), function (item) {
    const q = item.querySelector('.r17-help-q'), a = item.querySelector('.r17-help-a');
    const open = !wasOpen && q === btn;
    q.setAttribute('aria-expanded', open ? 'true' : 'false');
    a.hidden = !open;
    item.classList.toggle('open', open);
  });
  if (wasOpen) return;
  const item = btn.closest('.r17-help-item'), body = root.querySelector('.dialog-body');
  if (item && body) requestAnimationFrame(function () {
    const br = body.getBoundingClientRect(), ir = item.getBoundingClientRect();
    if (ir.bottom > br.bottom - 2) body.scrollTop += Math.min(ir.bottom - br.bottom + 8, Math.max(0, ir.top - br.top));
  });
}
