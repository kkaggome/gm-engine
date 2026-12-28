// 第六页：📅 节日（v0.29.0 §10-C）
// 数据：gm_calendar_tpls = { 模板名: { 公历:[...], 农历:[...] } }；gm_calendar_cur = 当前模板
// 交互：列表默认只显示「名称 + 日期」，点名称展开才编辑（页面不会被 20 条撑爆）
//       可以另存成自定义模板（比如「西幻」「民国」），以后切换

function gmCalDoc() {
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent.document) return window.parent.document;
    if (typeof document !== 'undefined') return document;
  } catch (e) {}
  return null;
}

function gmCalTplsRead() { return gmCalendarTpls(); }
async function gmCalTplsWrite(m,next) {
  try {
    // 不把四套未改动的授权包复制进全局变量，避免固化旧数据。
    const saved={...m};
    for(const name of Object.keys(GM_CAL_PACKS)){
      if(JSON.stringify(saved[name])===JSON.stringify(gmCalOriginal(name)))delete saved[name];
    }
    return await gmGlobWrite({ [CAL_TPL_KEY]: saved, ...(next?{[CAL_CUR_KEY]:next}:{}) });
  } catch (e) { return false; }
}
async function gmCalSetCurRaw(n) { try { await gmGlobWrite({ [CAL_CUR_KEY]: String(n || '') }); } catch (e) {} }

// 取当前模板对象（改完用 gmCalSaveCur 写回）
function gmCalCurTpl() {
  const tpls = gmCalTplsRead();
  const cur = (typeof gmCalendarCur === 'function') ? gmCalendarCur() : CAL_TPL_DEF;
  const t = tpls[cur];
  return { cur: cur, tpls: tpls, tpl: t || { 公历: [], 农历: [] } };
}
async function gmCalSaveCur(tpl) {
  const x = gmCalCurTpl();
  x.tpls[x.cur] = tpl;
  await gmCalTplsWrite(x.tpls);
  try { gmCalRenderPage(); } catch (e) {}
}

// "3-14" / "3月14日" → [3,14]
function gmCalParseMD(s) {
  const m = /(\d{1,2})\D{1,4}(\d{1,2})/.exec(String(s || ''));
  if (!m) return null;
  const mo = +m[1], da = +m[2];
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  return [mo, da];
}
function gmCalMd(arr) { return (arr && arr[0] && arr[1]) ? (arr[0] + '-' + arr[1]) : ''; }

// 农历年份表：'2026:2-17, 2027:2-6' → { 2026:[2,17], ... }
function gmCalParseYears(s) {
  const out = {};
  for (const seg of String(s || '').split(/[,，;；\n]+/)) {
    const m = /(\d{4})\s*[:：\s]\s*(\d{1,2})\D{1,4}(\d{1,2})/.exec(seg.trim());
    if (!m) continue;
    const y = +m[1], mo = +m[2], da = +m[3];
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) out[y] = [mo, da];
  }
  return out;
}
/* ── 操作 ── */

async function gmCalSetCur(sel) {
  try {
    const name = String((sel && sel.value) || '');
    if (!name) return;
    await gmCalSetCurRaw(name);
    gmUiStatus('已切换到节日模板「' + name + '」');
    console.log('[GM引擎] 节日模板切换：' + name);
    gmCalRenderPage();
  } catch (e) { console.warn('[GM引擎] 切换模板失败：', e); }
}

async function gmCalSaveAs() {
  try {
    const doc = gmCalDoc();
    const inp = doc && doc.getElementById('gmcal-newtpl');
    const name = String(inp ? inp.value : '').trim();
    if (!name) { gmUiStatus('先在上面输入新模板的名字'); return; }
    const x = gmCalCurTpl();
    if (x.tpls[name]) { gmUiStatus('已经有同名模板了，换个名字'); return; }
    x.tpls[name] = JSON.parse(JSON.stringify(x.tpl));
    await gmCalTplsWrite(x.tpls);
    await gmCalSetCurRaw(name);
    if (inp) inp.value = '';
    gmUiStatus('已另存为模板「' + name + '」并切过去');
    console.log('[GM引擎] 节日模板另存为：' + name);
    gmCalRenderPage();
  } catch (e) { console.warn('[GM引擎] 另存模板失败：', e); }
}

async function gmCalDelTpl() {
  try {
    const x = gmCalCurTpl();
    if (gmCalIsBuiltin(x.cur)) { gmUiStatus('内置模板「' + x.cur + '」不能删（可以改，或另存一份再删那份）'); return; }
    const ok = await gmTagAskConfirm('删掉节日模板「' + x.cur + '」吗？');
    if (!ok) return;
    delete x.tpls[x.cur];
    await gmCalTplsWrite(x.tpls);
    await gmCalSetCurRaw(CAL_TPL_DEF);
    gmUiStatus('已删掉模板「' + x.cur + '」');
    gmCalRenderPage();
  } catch (e) { console.warn('[GM引擎] 删模板失败：', e); }
}

async function gmCalResetCur() {
  try {
    const x = gmCalCurTpl();
    const source = gmCalIsBuiltin(x.cur) ? x.cur : CAL_TPL_DEF;
    const ok = await gmTagAskConfirm('把当前模板「' + gmP1Esc(x.cur) + '」恢复成内置的「' + gmP1Esc(source) + '」数据？\n（你改过的节日会被覆盖）');
    if (!ok) return;
    x.tpls[x.cur] = gmCalOriginal(source);
    if(!await gmCalTplsWrite(x.tpls))return gmUiStatus('恢复失败，请重试');
    gmUiStatus('「' + x.cur + '」已恢复内置节日数据');
    console.log('[GM引擎] 节日模板已恢复：' + x.cur);
    gmCalRenderPage();
  } catch (e) { console.warn('[GM引擎] 恢复模板失败：', e); }
}

async function gmCalAdd(kind) {
  try {
    const x = gmCalCurTpl();
    const t = x.tpl;
    const isLun = (kind === '农历');
    if (!Array.isArray(t[kind])) t[kind] = [];
    const id = 'h_u_' + Date.now().toString(36) + Math.floor(Math.random() * 100);
    if (isLun) t[kind].push({ id: id, 名: '新农历节日', 前: 0, 后: 0, 法定: 0, 农历: [1, 1], 文: '' });
    else t[kind].push({ id: id, 名: '新公历节日', 起: [1, 1], 止: [1, 1], 法定: 0, 文: '' });
    await gmCalSaveCur(t);
    globalThis.__gmCalOpen = globalThis.__gmCalOpen || {};
    globalThis.__gmCalOpen[id] = true;
    gmUiStatus('已新增一条' + kind + '节日，点开它填名称和日期');
    console.log('[GM引擎] 新增节日：' + kind + ' ' + id);
  } catch (e) { console.warn('[GM引擎] 新增节日失败：', e); }
}

async function gmCalDel(kind, id) {
  try {
    const x = gmCalCurTpl();
    const t = x.tpl;
    const list = Array.isArray(t[kind]) ? t[kind] : [];
    const it = list.find(e => String(e.id) === String(id));
    const ok = await gmTagAskConfirm('删掉节日「' + ((it && it.名) || id) + '」吗？');
    if (!ok) return;
    t[kind] = list.filter(e => String(e.id) !== String(id));
    await gmCalSaveCur(t);
    gmUiStatus('已删除该节日');
  } catch (e) { console.warn('[GM引擎] 删节日失败：', e); }
}

// 改单个字段（名称/法定/前/后/文案）
async function gmCalField(kind, id, field, value) {
  try {
    const x = gmCalCurTpl();
    const list = Array.isArray(x.tpl[kind]) ? x.tpl[kind] : [];
    const it = list.find(e => String(e.id) === String(id));
    if (!it) return;
    if (field === '名') it.名 = String(value || '').trim() || it.名;
    else if (field === '文') it.文 = String(value || '');
    else if (field === '法定' || field === '前' || field === '后') {
      const n = parseInt(value, 10);
      it[field] = isNaN(n) ? 0 : Math.max(0, Math.min(30, n));
    }
    await gmCalSaveCur(x.tpl);
    console.log('[GM引擎] 节日已改：' + it.名 + '｜' + field);
  } catch (e) { console.warn('[GM引擎] 改节日失败：', e); }
}

// 改公历的起/止
async function gmCalDate(id, which, value) {
  try {
    const md = gmCalParseMD(value);
    if (!md) { gmUiStatus('日期格式看不懂，写成 3-14 这样'); return; }
    const x = gmCalCurTpl();
    const list = Array.isArray(x.tpl['公历']) ? x.tpl['公历'] : [];
    const it = list.find(e => String(e.id) === String(id));
    if (!it) return;
    it[which] = md;
    await gmCalSaveCur(x.tpl);
    console.log('[GM引擎] 公历节日日期已改：' + it.名 + ' ' + which + '=' + md.join('-'));
  } catch (e) { console.warn('[GM引擎] 改日期失败：', e); }
}

// 改农历月/日（v0.30.0）：只存 [月,日]，公历日期每年自动算
async function gmCalLunMD(id, idx, value) {
  try {
    const n = parseInt(value, 10);
    if (isNaN(n)) return;
    const x = gmCalCurTpl();
    const list = Array.isArray(x.tpl['农历']) ? x.tpl['农历'] : [];
    const it = list.find(e => String(e.id) === String(id));
    if (!it) return;
    const md = Array.isArray(it.农历) ? it.农历.slice() : [1, 1];
    if (idx === 0) md[0] = Math.max(1, Math.min(12, n));
    else md[1] = Math.max(1, Math.min(30, n));
    it.农历 = md;
    await gmCalSaveCur(x.tpl);
    console.log('[GM引擎] 农历节日已改：' + it.名 + '｜农历 ' + md[0] + '-' + md[1]);
  } catch (e) { console.warn('[GM引擎] 改农历月日失败：', e); }
}

// 旧格式（年份表）→ 新格式（农历月/日）：取年份表里最近一年的月/日
async function gmCalLunToMD(id) {
  try {
    const x = gmCalCurTpl();
    const list = Array.isArray(x.tpl['农历']) ? x.tpl['农历'] : [];
    const it = list.find(e => String(e.id) === String(id));
    if (!it) return;
    let md = null;
    if (it.农历 && typeof it.农历 === 'object' && !Array.isArray(it.农历)) {
      const ys = Object.keys(it.农历).sort();
      const last = ys.length ? it.农历[ys[ys.length - 1]] : null;
      if (Array.isArray(last) && last.length >= 2) md = [Number(last[0]) || 1, Number(last[1]) || 1];
    }
    if (!md) md = [1, 1];
    it.农历 = md;
    await gmCalSaveCur(x.tpl);
    gmUiStatus('已换成农历月/日（' + md[0] + '-' + md[1] + '），以后每年自动换算；请核对一下月日对不对');
    console.log('[GM引擎] 农历节日换新格式：' + it.名 + '｜' + md[0] + '-' + md[1]);
  } catch (e) { console.warn('[GM引擎] 转换农历格式失败：', e); }
}

// 改农历的年份表（旧格式兼容，新界面不再提供输入框）
async function gmCalYears(id, value) {
  try {
    const map = gmCalParseYears(value);
    const x = gmCalCurTpl();
    const list = Array.isArray(x.tpl['农历']) ? x.tpl['农历'] : [];
    const it = list.find(e => String(e.id) === String(id));
    if (!it) return;
    it.农历 = map;
    await gmCalSaveCur(x.tpl);
    gmUiStatus('已保存年份表（' + Object.keys(map).length + ' 个年份）');
    console.log('[GM引擎] 农历节日年份表已改：' + it.名 + '｜' + Object.keys(map).length + ' 个年份');
  } catch (e) { console.warn('[GM引擎] 改农历年份失败：', e); }
}

function gmCalToggle(id) {
  try {
    if (!globalThis.__gmCalOpen) globalThis.__gmCalOpen = {};
    globalThis.__gmCalOpen[id] = !globalThis.__gmCalOpen[id];
    gmCalRenderPage();
  } catch (e) {}
}

/* ── 导入 / 导出（v0.97.8）──
   节日包 = 一个 JSON，里面可以有多个模板：
     { "版本": "GM节日包 v1", "类型": "节日模板", "模板": { "日本": { "公历":[...], "农历":[...] } } }
   数据形状与 gm_calendar_tpls 完全一致，手改 JSON 也不会错位。
   宽松兼容：裸单模板 {公历,农历} / 纯映射 {"日本":{公历,农历}} 也能导入。
   语义：**导入永远新建独立模板**（同名自动改名），绝不覆盖现有模板 ——
   这与事件包「合并导入」同一个原则：先不毁数据，要覆盖请自己先导出备份或删掉旧模板。 */

const CAL_PACK_VER = 'GM节日包 v1';

// 单条清洗：不合法返回 null（调用侧计「跳过」数）
function gmCalCleanItem(kind, it, seq) {
  if (!it || typeof it !== 'object') return null;
  const name = String(it.名 == null ? '' : it.名).trim();
  if (!name) return null;
  const id = String(it.id == null ? '' : it.id).trim()
    || ('h_x_' + (kind === '农历' ? 'l' : 's') + '_' + seq + '_' + Math.random().toString(36).slice(2, 6));
  const fa = Math.max(0, Math.min(30, parseInt(it.法定, 10) || 0));
  const wen = String(it.文 == null ? '' : it.文);
  const pair = function (v, lunar) {
    if (!Array.isArray(v) || v.length < 2) return null;
    const m = parseInt(v[0], 10), d = parseInt(v[1], 10);
    if (!(m >= 1 && m <= 12)) return null;
    // 公历按月校验上限（2 月允许 29，引擎的 doy 会把 2/29 归一到 2/28）；
    // 农历只要求 1~30（大小月交给出厂数据自己保证）。
    const lim = lunar ? 30 : [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
    if (!(d >= 1 && d <= lim)) return null;
    return [m, d];
  };
  if (kind === '农历') {
    const out = {
      id: id, 名: name,
      前: Math.max(0, Math.min(30, parseInt(it.前, 10) || 0)),
      后: Math.max(0, Math.min(30, parseInt(it.后, 10) || 0)),
      法定: fa, 文: wen,
    };
    if (it.除夕 === true) { out.除夕 = true; return out; }
    if (Array.isArray(it.农历)) {
      const md = pair(it.农历, true);
      if (!md) return null;
      out.农历 = md;
      return out;
    }
    if (it.农历 && typeof it.农历 === 'object') {
      // 旧格式：按年份表 { 2026:[2,17], ... } —— 引擎原本就支持，原样搬
      const map = {};
      for (const y of Object.keys(it.农历)) {
        const md = pair(it.农历[y], false);
        if (md) map[y] = md;
      }
      if (!Object.keys(map).length) return null;
      out.农历 = map;
      return out;
    }
    return null;
  }
  // 公历
  const s = pair(it.起, false);
  if (!s) return null;
  const e = pair(it.止, false) || s;
  return { id: id, 名: name, 起: s, 止: e, 法定: fa, 文: wen };
}

// 整份模板清洗（导出/导入共用，确保两边形状一致）
function gmCalCleanTpl(t) {
  const src = (t && typeof t === 'object') ? t : {};
  const o = { 公历: [], 农历: [] };
  (Array.isArray(src.公历) ? src.公历 : []).forEach(function (it, i) {
    const c = gmCalCleanItem('公历', it, i);
    if (c) o.公历.push(c);
  });
  (Array.isArray(src.农历) ? src.农历 : []).forEach(function (it, i) {
    const c = gmCalCleanItem('农历', it, i);
    if (c) o.农历.push(c);
  });
  return o;
}

// 把任意形状的包整理成 { 模板: {名:{公历,农历}}, 跳过 }
function gmCalPackNormalize(pack, fallbackName) {
  const out = { 模板: {}, 跳过: 0 };
  if (!pack || typeof pack !== 'object') return out;
  const fb = String(fallbackName || '').trim() || '导入的模板';
  let src = null;
  if (pack.模板 && typeof pack.模板 === 'object' && !Array.isArray(pack.模板)) {
    src = pack.模板;
  } else if (Array.isArray(pack.公历) || Array.isArray(pack.农历)) {
    const nm = String(pack.名称 || pack.名 || fb).trim() || fb;
    src = {}; src[nm] = pack;
  } else {
    const m = {};
    let any = false;
    for (const k of Object.keys(pack)) {
      const v = pack[k];
      if (v && typeof v === 'object' && (Array.isArray(v.公历) || Array.isArray(v.农历))) {
        m[k] = v; any = true;
      }
    }
    src = any ? m : null;
  }
  if (!src) return out;
  for (const rawName of Object.keys(src)) {
    const name = String(rawName || '').trim() || fb;
    const t = src[rawName];
    if (!t || typeof t !== 'object') { out.跳过++; continue; }
    const 公历 = [], 农历 = [];
    (Array.isArray(t.公历) ? t.公历 : []).forEach(function (it, i) {
      const c = gmCalCleanItem('公历', it, i);
      if (c) 公历.push(c); else out.跳过++;
    });
    (Array.isArray(t.农历) ? t.农历 : []).forEach(function (it, i) {
      const c = gmCalCleanItem('农历', it, i);
      if (c) 农历.push(c); else out.跳过++;
    });
    if (!公历.length && !农历.length) { out.跳过++; continue; }
    out.模板[name] = { 公历: 公历, 农历: 农历 };
  }
  return out;
}

// 唯一模板名：「日本」被占用 → 「日本（2）」
function gmCalUniqueName(base, tpls) {
  const n = String(base || '').trim() || '导入的模板';
  if (!tpls || !tpls[n]) return n;
  let i = 2;
  while (tpls[n + '（' + i + '）']) i++;
  return n + '（' + i + '）';
}

// 纯数据（可离线测试）：mode = 'cur' | 'all'
function gmCalBuildPack(mode) {
  const m = (mode === 'all') ? 'all' : 'cur';
  const x = gmCalCurTpl();
  const 模板 = {};
  if (m === 'all') {
    for (const n of Object.keys(x.tpls)) 模板[n] = gmCalCleanTpl(x.tpls[n]);
  } else {
    模板[x.cur] = gmCalCleanTpl(x.tpl);
  }
  return { 版本: CAL_PACK_VER, 类型: '节日模板', 导出时间: new Date().toISOString().slice(0, 10), 模板: 模板 };
}

function gmCalCountText(tpl) {
  const s = (tpl && Array.isArray(tpl.公历)) ? tpl.公历.length : 0;
  const l = (tpl && Array.isArray(tpl.农历)) ? tpl.农历.length : 0;
  return '公历 ' + s + ' 条 / 农历 ' + l + ' 条';
}

// 读到文件文本（File.text() 优先，老环境回退 FileReader）
function gmCalReadFileText(f) {
  return new Promise(function (resolve, reject) {
    try {
      if (f && typeof f.text === 'function') {
        f.text().then(function (t) { resolve(String(t || '')); }, function (e) { reject(e); });
        return;
      }
      const fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { reject(new Error('读取文件失败')); };
      fr.readAsText(f);
    } catch (e) { reject(e); }
  });
}

// 导出：下载 JSON（用父页面 document 建 <a>，与事件包导出一致）
async function gmCalExport(mode) {
  const pack = gmCalBuildPack(mode);
  const json = JSON.stringify(pack, null, 2);
  const names = Object.keys(pack.模板);
  const stamp = new Date().toISOString().slice(0, 10);
  const fname = 'GM节日模板-' + (names.length === 1 ? names[0] : ('全部' + names.length + '个')) + '-' + stamp + '.json';
  try {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const _doc = (typeof window !== 'undefined' && window.parent && window.parent.document) ? window.parent.document : gmCalDoc();
    if (!_doc) throw new Error('没有可用 document');
    const a = _doc.createElement('a');
    a.href = url; a.download = fname;
    try { (_doc.body || _doc.documentElement).appendChild(a); } catch (e) {}
    a.click();
    try { a.remove(); } catch (e) {}
    URL.revokeObjectURL(url);
    gmUiStatus('已下载节日包：' + (names.length === 1 ? names[0] : ('全部 ' + names.length + ' 个模板')));
    console.log('[GM引擎] 已导出节日包：' + names.length + ' 个模板 / ' + names.map(function (n) { return n + '(' + gmCalCountText(pack.模板[n]) + ')'; }).join('、'));
  } catch (e) {
    console.warn('[GM引擎] 导出节日包失败：', e);
    gmUiStatus('下载失败，请改用「复制文本」');
  }
  return json;
}

// 复制到剪贴板：execCommand 优先（iframe 里有时更稳），失败回退 clipboard API，再失败弹手动复制框
async function gmCalCopyText(mode) {
  const json = JSON.stringify(gmCalBuildPack(mode), null, 2);
  let ok = false;
  try {
    const doc = gmCalDoc();
    if (doc) {
      const ta = doc.createElement('textarea');
      ta.value = json;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;width:10px;height:10px;opacity:0';
      (doc.body || doc.documentElement).appendChild(ta);
      try { ta.focus(); ta.select(); } catch (e) {}
      try { ok = !!doc.execCommand('copy'); } catch (e) { ok = false; }
      try { ta.remove(); } catch (e) {}
    }
  } catch (e) {}
  if (!ok) {
    try {
      const nav = (typeof window !== 'undefined' && window.navigator) ? window.navigator
        : ((typeof navigator !== 'undefined') ? navigator : null);
      if (nav && nav.clipboard && nav.clipboard.writeText) { await nav.clipboard.writeText(json); ok = true; }
    } catch (e) {}
  }
  if (ok) { gmUiStatus('节日包 JSON 已复制到剪贴板'); }
  else { gmUiStatus('这台设备不让直接复制，已打开手动复制框'); gmCalShowCopyBox(json); }
  return json;
}

// 手动复制兜底框（长文本不能用 gmDlgAlert，会撑爆）
function gmCalShowCopyBox(json) {
  try {
    const doc = gmCalDoc();
    if (!doc) return;
    const old = doc.getElementById('gmplug-calcopy');
    if (old) { try { if (typeof gmUiUnpopover === 'function') gmUiUnpopover(old); } catch (e) {} try { old.remove(); } catch (e) {} }
    const box = doc.createElement('div');
    box.id = 'gmplug-calcopy';
    box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483401;'
      + 'background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:14px;'
      + 'width:min(92vw,420px);box-shadow:0 8px 24px rgba(0,0,0,.6)';
    box.innerHTML = '<div style="font-weight:700;margin-bottom:6px">手动复制节日包</div>'
      + '<div style="font-size:11.5px;color:var(--dim);margin-bottom:6px">点一下框内全选，然后复制。</div>'
      + '<textarea readonly style="width:100%;height:180px;box-sizing:border-box;font-size:11px;'
      + 'background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:6px"></textarea>'
      + '<div style="margin-top:8px;text-align:right"><button type="button" class="ghost">关闭</button></div>';
    const ta = box.querySelector('textarea');
    if (ta) ta.value = json;
    const btn = box.querySelector('button');
    if (btn) btn.onclick = function () {
      try { if (typeof gmUiUnpopover === 'function') gmUiUnpopover(box); } catch (e) {}
      try { box.remove(); } catch (e) {}
    };
    (doc.documentElement || doc.body).appendChild(box);
    try { if (typeof gmUiThemeName === 'function') box.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
    if (typeof gmUiShowOverlay === 'function') gmUiShowOverlay(box);
  } catch (e) { console.warn('[GM引擎] 打开手动复制框失败：', e); }
}

// 导出弹窗：范围（当前/全部）× 动作（下载/复制）
function gmCalShowExport() {
  try {
    const doc = gmCalDoc();
    if (!doc) return;
    const old = doc.getElementById('gmplug-calexp');
    if (old) {
      try { if (typeof gmUiUnpopover === 'function') gmUiUnpopover(old); } catch (e) {}
      try { old.remove(); } catch (e) {}
      return;
    }
    const x = gmCalCurTpl();
    const nAll = Object.keys(x.tpls).length;
    const box = doc.createElement('div');
    box.id = 'gmplug-calexp';
    box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483401;'
      + 'background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:12px;padding:14px 16px;'
      + 'width:min(92vw,370px);box-shadow:0 8px 24px rgba(0,0,0,.6)';
    box.innerHTML = '<div style="font-weight:700;margin-bottom:4px">导出节日模板</div>'
      + '<div style="font-size:11.5px;color:var(--dim);margin-bottom:10px">导出的是模板数据（公历 + 农历 + 氛围文案），可以备份，也可以发给我或别人导入。</div>'
      + '<label style="display:block;font-size:12.5px;margin:6px 0;cursor:pointer">'
      + '<input type="radio" name="gmcal-scope" value="cur" checked style="vertical-align:middle;margin-right:6px">'
      + '当前模板「' + gmP1Esc(x.cur) + '」<span style="color:var(--dim);font-size:11px">（' + gmCalCountText(x.tpl) + '）</span></label>'
      + '<label style="display:block;font-size:12.5px;margin:6px 0;cursor:pointer">'
      + '<input type="radio" name="gmcal-scope" value="all" style="vertical-align:middle;margin-right:6px">'
      + '全部模板<span style="color:var(--dim);font-size:11px">（' + nAll + ' 个）</span></label>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">'
      + '<button type="button" class="ghost" data-act="cancel">取消</button>'
      + '<button type="button" class="ghost" data-act="copy">复制文本</button>'
      + '<button type="button" class="draw" data-act="dl">下载 JSON</button>'
      + '</div>';
    (doc.documentElement || doc.body).appendChild(box);
    try { if (typeof gmUiThemeName === 'function') box.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
    if (typeof gmUiShowOverlay === 'function') gmUiShowOverlay(box);
    const close = function () {
      try { if (typeof gmUiUnpopover === 'function') gmUiUnpopover(box); } catch (e) {}
      try { box.remove(); } catch (e) {}
    };
    box.onclick = function (e) { if (e && e.target === box) close(); };
    const readScope = function () {
      try {
        const r = doc.querySelector('input[name="gmcal-scope"]:checked');
        if (r && r.value) return String(r.value);
      } catch (e) {}
      return 'cur';
    };
    const btns = box.querySelectorAll('button[data-act]');
    for (let i = 0; i < btns.length; i++) {
      btns[i].onclick = function (e) {
        const act = String(e && e.currentTarget ? e.currentTarget.getAttribute('data-act') : 'cancel');
        const scope = readScope();
        close();
        if (act === 'cancel') return;
        if (act === 'copy') { gmCalCopyText(scope); return; }
        gmCalExport(scope);
      };
    }
  } catch (e) { console.warn('[GM引擎] 打开导出弹窗失败：', e); }
}

// 真正落地：新建独立模板（同名自动改名），返回 { ok, added, 跳过, msg }
async function gmCalImportPack(pack, fallbackName) {
  const norm = gmCalPackNormalize(pack, fallbackName);
  const names = Object.keys(norm.模板);
  if (!names.length) return { ok: false, added: [], 跳过: norm.跳过, msg: '没有可导入的节日模板（检查一下 JSON 里有没有「模板」或「公历/农历」）' };
  const tpls = gmCalTplsRead();
  const added = [];
  const renamed = [];
  for (const n of names) {
    const uniq = gmCalUniqueName(n, tpls);
    if (uniq !== n) renamed.push(n + '→' + uniq);
    tpls[uniq] = norm.模板[n];
    added.push(uniq);
  }
  const wrote = await gmCalTplsWrite(tpls);
  if (!wrote) return { ok: false, added: [], 跳过: norm.跳过, msg: '写入失败（全局变量没存上），请重试' };
  console.log('[GM引擎] 导入节日模板：' + added.join('、') + (renamed.length ? '（同名改名：' + renamed.join('、') + '）' : ''));
  return { ok: true, added: added, 跳过: norm.跳过, renamed: renamed, msg: '' };
}

// 导入弹窗：选文件 / 粘贴文本 → 预览 → 确认
function gmCalShowImport() {
  try {
    const doc = gmCalDoc();
    if (!doc) return;
    const old = doc.getElementById('gmplug-calimp');
    if (old) {
      try { if (typeof gmUiUnpopover === 'function') gmUiUnpopover(old); } catch (e) {}
      try { old.remove(); } catch (e) {}
      return;
    }
    const box = doc.createElement('div');
    box.id = 'gmplug-calimp';
    box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483401;'
      + 'background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:12px;padding:14px 16px;'
      + 'width:min(92vw,440px);max-height:86vh;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.6)';
    box.innerHTML = '<div style="font-weight:700;margin-bottom:4px">导入节日模板</div>'
      + '<div style="font-size:11.5px;color:var(--dim);margin-bottom:10px">'
      + '导入会<b>新建一个独立模板</b>，同名自动改名（如「日本（2）」），不会覆盖你现有的模板。</div>'
      + '<div style="margin:8px 0">'
      + '<label style="display:inline-block;padding:7px 14px;background:color-mix(in srgb, var(--acc) 18%, transparent);'
      + 'color:var(--accTxt);border:1px solid color-mix(in srgb, var(--acc) 45%, transparent);border-radius:8px;'
      + 'cursor:pointer;font-size:12px;font-weight:600">选择节日包文件'
      + '<input id="gmcal-imp-file" type="file" accept=".json,application/json" '
      + 'style="display:block!important;position:absolute!important;left:-9999px!important;top:0!important;'
      + 'width:1px!important;height:1px!important;opacity:0!important">'
      + '</label>'
      + '<span id="gmcal-imp-fname" style="font-size:11px;color:var(--acc2);margin-left:8px"></span>'
      + '</div>'
      + '<div style="font-size:11.5px;color:var(--dim);margin:10px 0 4px">或者把 JSON 粘贴到下面：</div>'
      + '<textarea id="gmcal-imp-text" placeholder="粘贴节日包 JSON…" '
      + 'style="width:100%;height:90px;box-sizing:border-box;font-size:11px;background:var(--bg);color:var(--txt);'
      + 'border:1px solid var(--line);border-radius:8px;padding:6px"></textarea>'
      + '<div style="margin-top:6px"><button type="button" class="ghost" id="gmcal-imp-parse" style="font-size:11.5px">解析粘贴内容</button></div>'
      + '<div id="gmcal-imp-preview" style="margin-top:10px;font-size:12px"></div>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">'
      + '<button type="button" class="ghost" id="gmcal-imp-cancel">取消</button>'
      + '<button type="button" class="draw" id="gmcal-imp-do" style="display:none">确认导入</button>'
      + '</div>';
    (doc.documentElement || doc.body).appendChild(box);
    try { if (typeof gmUiThemeName === 'function') box.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
    if (typeof gmUiShowOverlay === 'function') gmUiShowOverlay(box);

    globalThis.__gmCalImpPack = null;
    globalThis.__gmCalImpName = '';
    const preview = box.querySelector('#gmcal-imp-preview');
    const doBtn = box.querySelector('#gmcal-imp-do');
    const cancelBtn = box.querySelector('#gmcal-imp-cancel');
    const fileInput = box.querySelector('#gmcal-imp-file');
    const textArea = box.querySelector('#gmcal-imp-text');
    const parseBtn = box.querySelector('#gmcal-imp-parse');
    const close = function () {
      try { if (typeof gmUiUnpopover === 'function') gmUiUnpopover(box); } catch (e) {}
      try { box.remove(); } catch (e) {}
    };
    cancelBtn.onclick = close;

    const applyParsed = function (pack, fallbackName) {
      const norm = gmCalPackNormalize(pack, fallbackName);
      const names = Object.keys(norm.模板);
      if (!names.length) throw new Error('没有可导入的内容（要含有「模板」，或直接是「公历/农历」的模板）');
      globalThis.__gmCalImpPack = pack;
      globalThis.__gmCalImpName = fallbackName || '';
      let html = '<div style="color:var(--acc2);font-weight:600;margin-bottom:4px">待导入 ' + names.length + ' 个模板：</div>';
      for (const n of names) {
        const t = norm.模板[n];
        const sample = t.公历.concat(t.农历).slice(0, 5).map(function (e) { return e.名; }).join('、');
        html += '<div style="margin:2px 0;font-size:11.5px">· <b>' + gmP1Esc(n) + '</b>'
          + '<span style="color:var(--dim)">（' + gmCalCountText(t) + '）</span>'
          + (sample ? '<div style="color:var(--dim);font-size:10.5px;margin-left:10px">' + gmP1Esc(sample) + (t.公历.length + t.农历.length > 5 ? ' 等' : '') + '</div>' : '')
          + '</div>';
      }
      if (norm.跳过) html += '<div style="color:var(--warn);font-size:11px;margin-top:4px">有 ' + norm.跳过 + ' 条日期/名称不合法，已跳过</div>';
      preview.innerHTML = html;
      doBtn.style.display = 'inline-block';
    };

    fileInput.onchange = async function () {
      try {
        const f = fileInput.files && fileInput.files[0];
        if (!f) { doBtn.style.display = 'none'; return; }
        const fn = box.querySelector('#gmcal-imp-fname');
        if (fn) fn.textContent = f.name || '';
        const txt = await gmCalReadFileText(f);
        const pack = JSON.parse(txt);
        applyParsed(pack, String(f.name || '').replace(/\.json$/i, ''));
      } catch (e) {
        console.warn('[GM引擎] 读节日包失败：', e);
        preview.innerHTML = '<span style="color:var(--danger)">解析失败：' + gmP1Esc(String(e && e.message || e)) + '</span>';
        doBtn.style.display = 'none';
      }
    };

    parseBtn.onclick = function () {
      try {
        const txt = String(textArea && textArea.value || '').trim();
        if (!txt) { preview.innerHTML = '<span style="color:var(--dim)">先把 JSON 粘贴到上面的框里</span>'; doBtn.style.display = 'none'; return; }
        const pack = JSON.parse(txt);
        applyParsed(pack, globalThis.__gmCalImpName || '');
      } catch (e) {
        console.warn('[GM引擎] 粘贴的节日包解析失败：', e);
        preview.innerHTML = '<span style="color:var(--danger)">解析失败：' + gmP1Esc(String(e && e.message || e)) + '</span>';
        doBtn.style.display = 'none';
      }
    };

    doBtn.onclick = async function () {
      const pack = globalThis.__gmCalImpPack;
      if (!pack) return;
      const r = await gmCalImportPack(pack, globalThis.__gmCalImpName || '');
      if (!r.ok) { await gmDlgAlert('[GM引擎] ' + r.msg); return; }
      close();
      let msg = '已导入模板：' + r.added.join('、')
        + (r.renamed && r.renamed.length ? '\n（同名已改名：' + r.renamed.join('、') + '）' : '')
        + (r.跳过 ? '\n跳过不合法条目 ' + r.跳过 + ' 条' : '');
      if (r.added.length === 1) {
        const sw = await gmTagAskConfirm(msg + '\n\n要切换到这个模板吗？');
        if (sw) { await gmCalSetCurRaw(r.added[0]); }
      } else {
        await gmDlgAlert('[GM引擎] ' + msg + '\n\n在「当前模板」下拉里选一个切换。');
      }
      gmCalRenderPage();
    };
  } catch (e) { console.warn('[GM引擎] 打开导入弹窗失败：', e); }
}

/* ── 生日（v0.31.0）：存 gm_data.生日 ──
   值格式：'8-15'（公历）或 '农历:8-15'（农历）；char/user 两个键 + 真名别名 */
function gmBdayTree() {
  const tree = gmRead() || {};
  const bd = (tree.生日 && typeof tree.生日 === 'object' && !Array.isArray(tree.生日)) ? tree.生日 : {};
  return { tree: tree, bd: bd };
}
function gmBdayParseVal(v) {
  const raw = String(v == null ? '' : v);
  const lunar = /^\s*农历\s*[:：]/.test(raw);
  const m = /(\d{1,2})\D{1,4}(\d{1,2})/.exec(raw.replace(/^\s*农历\s*[:：]\s*/, ''));
  if (!m) return null;
  return { lunar: lunar, m: +m[1], d: +m[2] };
}
function gmBirthdayDateLabel(date){
  const v=gmBdayParseVal(date);
  return v?(v.lunar?'农历 ':'')+v.m+' 月 '+v.d+' 日':'日期待确认';
}
function gmBirthdayRosterHtml(bd) {
  const r=bd.__多人;
  if(!r || r.card!==bd.__卡 || !r.rows?.length)return '';
  const manual=new Set((bd.__手填||[]).map(row=>row.name));
  return '<details open class="bd-roster"><summary>卡内角色 · '+r.rows.length+' 人</summary>'
    + r.rows.map(row=>{
      const override=manual.has(row.name);
      return '<label class="ck bd-line"><input type="checkbox" data-gm-change="gmBirthdayFollow" data-gm-a0="@this" value="'+gmP1Esc(row.name)+'"'+(override?' disabled':r.ignored?.includes(row.name)?'':' checked')+'><span>'+gmP1Esc(row.name)+'</span><small>'+ (override?'已手填':gmBirthdayDateLabel(row.date))+'</small></label>';
    }).join('')+'<div class="note">取消勾选即可暂停这个人的提醒。同名手填记录优先。</div></details>';
}
function gmBirthdayManualHtml(bd){
  const rows=Array.isArray(bd.__手填)?bd.__手填:[];
  return rows.map(row=>'<div class="bd-line"><span>'+gmP1Esc(row.name)+'</span><small>'+gmBirthdayDateLabel(row.date)+'</small>'
    +'<button type="button" class="ghost" data-gm-click="gmBirthdayEdit" data-gm-a0="@this" value="'+gmP1Esc(row.name)+'">修改</button>'
    +'<button type="button" class="evdel" data-gm-click="gmBirthdayRemove" data-gm-a0="@this" value="'+gmP1Esc(row.name)+'" aria-label="删除'+gmP1Esc(row.name)+'的生日">×</button></div>').join('')
    +'<details id="gm-bday-editor"><summary>＋ 添加角色生日</summary>'
    +'<input class="txt" type="text" name="person" maxlength="48" placeholder="角色姓名" aria-label="角色姓名" style="width:100%;box-sizing:border-box">'
    +'<div class="bd-line"><label class="ck"><input name="lunar" type="checkbox"> 农历</label>'
    +'<input class="txt" name="month" type="number" min="1" max="12" aria-label="月" placeholder="月">月'
    +'<input class="txt" name="day" type="number" min="1" max="31" aria-label="日" placeholder="日">日</div>'
    +'<div class="note" role="alert"></div><div class="bd-line"><button class="evbtn" type="button" data-gm-click="gmBirthdaySave" data-gm-a0="@this">保存生日</button>'
    +'<button class="ghost" type="button" data-gm-click="gmBirthdayCancel" data-gm-a0="@this">取消</button></div></details>';
}
function gmBirthdayEdit(el){
  const box=el.ownerDocument.getElementById('gm-bday-editor');
  const row=gmBdayTree().bd.__手填?.find(x=>x.name===el.value);
  if(!row)return;
  const v=gmBdayParseVal(row.date);
  box.dataset.original=row.name;
  box.querySelector('summary').textContent='修改角色生日';
  box.querySelector('[name=person]').value=row.name;
  box.querySelector('[name=lunar]').checked=v.lunar;
  box.querySelector('[name=month]').value=v.m;
  box.querySelector('[name=day]').value=v.d;
  box.querySelector('[role=alert]').textContent='';
  box.open=true;
  box.querySelector('[name=person]').focus();
}
async function gmBirthdaySave(el){
  const box=el.closest('details'), original=box.dataset.original;
  const name=box.querySelector('[name=person]').value.trim();
  const lunar=box.querySelector('[name=lunar]').checked;
  const month=Number(box.querySelector('[name=month]').value), day=Number(box.querySelector('[name=day]').value);
  const warn=msg=>box.querySelector('[role=alert]').textContent=msg;
  if(!name || /[<>{}\[\]\r\n]/.test(name))return warn('请填写角色姓名，不要填入标签或宏。');
  if(!Number.isInteger(month)||month<1||month>12||!Number.isInteger(day)||day<1||
     day>(lunar?30:[0,31,29,31,30,31,30,31,31,30,31,30,31][month]))return warn('请检查月份和日期。');
  const {tree,bd}=gmBdayTree(), rows=bd.__手填||[];
  if(['user','char',bd.__卡,bd.__人].includes(name)||Object.hasOwn(bd,name)||rows.some(x=>x.name===name&&name!==original))return warn('与已有记录或当前身份同名，请在原记录中修改。');
  const row={name,date:(lunar?'农历:':'')+month+'-'+day};
  if(original && !rows.some(x=>x.name===original))return warn('名单已变化，请重新打开日历。');
  bd.__手填=original?rows.map(x=>x.name===original?row:x):rows.concat(row);
  tree.生日=bd;
  el.disabled=true;
  try {
    if(!await gmWrite(tree))return warn('保存失败，请重试。');
    gmCalRenderPage();
    gmUiStatus('已保存角色生日');
  } catch(e){warn('保存失败，请重试。')}finally{el.disabled=false}
}
async function gmBirthdayRemove(el){
  const name=el.value;
  if(!await gmTagAskConfirm('删除「'+gmP1Esc(name)+'」的手填生日？若角色卡有同名记录，将恢复原来的提醒设置。')||!el.isConnected)return;
  const {tree,bd}=gmBdayTree();
  bd.__手填=(bd.__手填||[]).filter(x=>x.name!==name);
  if(!await gmWrite(tree).catch(()=>false))return gmUiStatus('删除失败，请重试。');
  gmCalRenderPage();
}
gmEvExpose('gmBirthdayEdit',gmBirthdayEdit);
gmEvExpose('gmBirthdaySave',gmBirthdaySave);
gmEvExpose('gmBirthdayRemove',gmBirthdayRemove);
gmEvExpose('gmBirthdayCancel',()=>gmCalRenderPage());
async function gmBirthdayFollow(el){
  const {tree,bd}=gmBdayTree(),r=bd.__多人, name=el.value;
  const inputs=el.closest('details').querySelectorAll('input:not(:disabled)');
  inputs.forEach(x=>x.disabled=true);
  try {
    if(!r?.rows.some(row=>row.name===name))throw Error('名单已变化');
    const skip=new Set(r.ignored||[]);
    if(el.checked)skip.delete(name);else skip.add(name);
    r.ignored=[...skip];
    if(!await gmWrite(tree))throw Error('写入失败');
  } catch(e){ el.checked=!el.checked;gmUiStatus('未保存，请重新打开日历核对名单'); }
  finally {inputs.forEach(x=>x.disabled=false)}
}
gmEvExpose('gmBirthdayFollow',gmBirthdayFollow);

function gmBdayGet(key) {
  try {
    const t = gmBdayTree();
    const v = (key === 'user') ? (t.bd['user']) : (t.bd['char'] || (function () {
      const nm = (typeof gmBdayCharName === 'function') ? gmBdayCharName() : null;
      return nm ? t.bd[nm] : null;
    })());
    return gmBdayParseVal(v);
  } catch (e) { return null; }
}
async function gmBdaySaveRaw(key, val, embedded=false) {
  const t = gmBdayTree();
  const bd = t.bd, tree = t.tree, previous=bd[key] ?? (key==='user' && bd.__人 ? bd[bd.__人] : undefined);
  if (val == null) delete bd[key]; else bd[key] = val;
  if (key === 'char') {
    const nm = gmBdayCharName() || bd.__卡;
    if (nm) { if (val == null) delete bd[nm]; else bd[nm] = val; }
  }
  if(key==='user' && bd.__人 && bd.__人!=='user' && bd.__人!=='char' && bd[bd.__人]===previous) {
    if(val==null)delete bd[bd.__人];else bd[bd.__人]=val;
  }
  tree.生日 = bd;
  if(!await gmWrite(tree)){if(!embedded){gmUiStatus('生日未能保存，请重试');gmCalRenderPage()}throw Error('生日未保存')}
}
async function gmBdaySetPart(key, part, value) {
  try {
    const cur = gmBdayGet(key) || { lunar: false, m: 1, d: 1 };
    let lunar = cur.lunar, m = cur.m, d = cur.d;
    if (part === 'lunar') lunar = (String(value) === 'lunar');
    else if (part === 'm') { const n = parseInt(value, 10); if (!isNaN(n)) m = Math.max(1, Math.min(12, n)); }
    else if (part === 'd') { const n = parseInt(value, 10); if (!isNaN(n)) d = Math.max(1, Math.min(31, n)); }
    const val = (lunar ? '农历:' : '') + m + '-' + d;
    await gmBdaySaveRaw(key, val);
    gmUiStatus((key === 'user' ? '我的生日' : '角色生日') + '已保存：' + (lunar ? '农历 ' : '公历 ') + m + '-' + d);
    console.log('[GM引擎] 生日已保存：' + key + ' = ' + val);
    gmCalRenderPage();
  } catch (e) { console.warn('[GM引擎] 保存生日失败：', e); }
}
async function gmBdayClear(key) {
  try {
    const ok = await gmTagAskConfirm('清空' + (key === 'user' ? '我的生日' : '角色生日') + '？\n（如果开着「自动读取」，下次生成可能又从角色卡里抓回来）');
    if (!ok) return;
    await gmBdaySaveRaw(key, null);
    gmUiStatus('已清空' + (key === 'user' ? '我的生日' : '角色生日'));
    gmCalRenderPage();
  } catch (e) { console.warn('[GM引擎] 清空生日失败：', e); }
}
// 仅修改当前聊天的一个字段。保存期间锁住两个开关，避免快速切换互相覆盖。
async function gmCalToggleNotice(el) {
  const birthday = el?.id === 'gmcal-birth';
  if (!birthday && el?.id !== 'gmcal-holiday') return;
  const label = birthday ? '生日' : '节日';
  const on = el.checked;
  const controls = el.ownerDocument.querySelectorAll('#gmcal-birth,#gmcal-holiday');
  controls.forEach(x => x.disabled = true);
  try {
    const tree = gmRead() || {};
    tree.事件开关 = {...tree.事件开关, [birthday ? '_生日' : '_节日']: on};
    const ok = await gmWrite(tree);
    if (!ok) {
      el.checked = !on;
      gmUiStatus('没保存上：' + label + '开关未能写入当前聊天');
      return;
    }
    if (typeof gmNpcLifeEmit === 'function') gmNpcLifeEmit();
    gmUiStatus('本聊天已' + (on ? '开启' : '关闭') + label + '提醒');
  } catch (e) {
    el.checked = !on;
    gmUiStatus(label + '提醒保存失败，已恢复原设置');
    console.warn('[GM引擎] 日历开关保存失败',e);
  } finally { controls.forEach(x => x.disabled = false); }
}
// 旧总开关关闭时，首次只开启用户点选的来源，另一个保持关闭。
function gmBirthdaySources(tree){
  const cfg=tree.事件调度||{};
  const off=cfg.生日自动读取===false;
  return {mode:off?'off':cfg.生日读角色卡||'auto',persona:!off&&cfg.生日读玩家!==false};
}
async function gmBdayAutoChange(el) {
  const tree=gmRead()||{};
  const {mode,persona}=gmBirthdaySources(tree);
  tree.事件调度={...tree.事件调度,生日读角色卡:mode,生日自动读取:true,生日读玩家:el.checked};
  const ok=await gmWrite(tree).catch(()=>false);
  if (!ok){el.checked=persona;gmUiStatus('玩家生日读取设置未保存');return}
  gmCalRenderPage();
}
async function gmBdayScan(el){
  el.disabled=true;
  try{
    const changed=await gmEnsureBirthdays(gmRead()||{});
    if(!el.isConnected)return;
    gmCalRenderPage();
    gmUiStatus(changed?'生日名单已更新':'没有新增或更新的生日，请检查读取设置和角色资料');
  }finally{el.disabled=false}
}
gmEvExpose('gmBdayScan',gmBdayScan);

// 角色生日来源（v0.32.0）：auto=自动（群聊/多人卡跳过） / on=总是读 / off=不读
async function gmBdayCharMode(el) {
  try {
    const v = String((el && el.value) || 'auto');
    const prev = gmBdayCharModeValue();
    const tree = gmRead() || {};
    tree.事件调度 = tree.事件调度 || {};
    tree.事件调度.生日读玩家=gmBirthdaySources(tree).persona;
    tree.事件调度.生日自动读取=true;
    tree.事件调度['生日读角色卡'] = (v === 'auto' || v === 'on' || v === 'off') ? v : 'auto';
    const ok = await gmWrite(tree);
    if (!ok) {
      if (el) { el.value = prev; }
      gmUiStatus('没保存上：角色生日来源没能写进聊天变量（看控制台）');
      console.warn('[GM引擎] 改角色生日来源失败：gmWrite 返回 false');
      return;
    }
    gmUiStatus('角色生日来源已改成：' + (v === 'on' ? '群聊也读取当前卡' : v === 'off' ? '不读角色卡（保留已有记录）' : '读取角色卡'));
    console.log('[GM引擎] 生日读角色卡 = ' + v);
    gmCalRenderPage();
  } catch (e) { console.warn('[GM引擎] 改角色生日来源失败：', e); }
}
function gmBdayCharModeValue() {
  try {
    const t = gmRead() || {};
    const v = gmBirthdaySources(t).mode;
    return (v === 'on' || v === 'off') ? v : 'auto';
  } catch (e) { return 'auto'; }
}
function gmBdayRowHtml(key, label) {
  const cur = gmBdayGet(key);
  const lunar = !!(cur && cur.lunar);
  const mo = cur ? cur.m : '';
  const dd = cur ? cur.d : '';
  return '<div class="evpool-meta gm-bday-row" style="margin:4px 0 6px">'
    + '<span style="min-width:64px;display:inline-block">' + label + '</span>'
    + '<select class="txt" style="max-width:90px" data-gm-native-select data-gm-change="gmBdaySetPart" data-gm-a0="' + key + '" data-gm-a1="lunar" data-gm-a2="@value">'
    + '<option value="solar"' + (lunar ? '' : ' selected') + '>公历</option>'
    + '<option value="lunar"' + (lunar ? ' selected' : '') + '>农历</option>'
    + '</select>'
    + '<input type="number" min="1" max="12" style="width:56px" placeholder="月" value="' + (mo || '') + '" data-gm-change="gmBdaySetPart" data-gm-a0="' + key + '" data-gm-a1="m" data-gm-a2="@value">'
    + '<span>月</span>'
    + '<input type="number" min="1" max="31" style="width:56px" placeholder="日" value="' + (dd || '') + '" data-gm-change="gmBdaySetPart" data-gm-a0="' + key + '" data-gm-a1="d" data-gm-a2="@value">'
    + '<span>日</span>'
    + '<button class="evdel" title="清空生日" data-gm-click="gmBdayClear" data-gm-a0="' + key + '">×</button>'
    + '</div>';
}

/* ── 渲染 ── */
function gmCalRowHtml(kind, e, open) {
  const isLun = (kind === '农历');
  const id = String(e.id || '');
  const lunTxt = (e.除夕 === true)
    ? '农历 除夕（春节前一天）'
    : (Array.isArray(e.农历) ? ('农历 ' + e.农历[0] + '-' + e.农历[1])
      : ((e.农历 && typeof e.农历 === 'object' && Object.keys(e.农历).length) ? '（旧格式：按年份表）' : '（未设日期）'));
  const dateTxt = isLun ? lunTxt : (gmCalMd(e.起) + (gmCalMd(e.止) && gmCalMd(e.止) !== gmCalMd(e.起) ? ' ~ ' + gmCalMd(e.止) : ''));
  let h = '<div class="tagbox">'
    + '<div class="tagrow">'
    + '<span class="ar" style="cursor:pointer;color:var(--acc)" data-gm-click="gmCalToggle" data-gm-a0="' + gmP1Esc(id) + '">' + (open ? '▾' : '▸') + '</span>'
    + '<b style="font-size:12px;cursor:pointer" data-gm-click="gmCalToggle" data-gm-a0="' + gmP1Esc(id) + '">' + gmP1Esc(e.名 || '（未命名）') + '</b>'
    + '<span class="note" style="color:var(--dim);font-size:11px">' + gmP1Esc(dateTxt || '（未设日期）') + '</span>'
    + '<span style="flex:1 1 auto"></span>'
    + '<button class="evdel" title="删除节日" data-gm-click="gmCalDel" data-gm-a0="' + kind + '" data-gm-a1="' + gmP1Esc(id) + '">×</button>'
    + '</div>';
  if (open) {
    h += '<div style="margin-top:6px">'
      + '<div class="evpool-meta">'
      + '<span>名称</span><input class="txt" style="width:120px" value="' + gmP1Esc(e.名 || '') + '" data-gm-change="gmCalField" data-gm-a0="' + kind + '" data-gm-a1="' + gmP1Esc(id) + '" data-gm-a2="名" data-gm-a3="@value">'
      + '<span>法定</span><input type="number" min="0" max="30" style="width:56px" value="' + (Number(e.法定) || 0) + '" data-gm-change="gmCalField" data-gm-a0="' + kind + '" data-gm-a1="' + gmP1Esc(id) + '" data-gm-a2="法定" data-gm-a3="@value">';
    if (isLun) {
      h += '<span>前</span><input type="number" min="0" max="30" style="width:50px" value="' + (Number(e.前) || 0) + '" data-gm-change="gmCalField" data-gm-a0="农历" data-gm-a1="' + gmP1Esc(id) + '" data-gm-a2="前" data-gm-a3="@value">'
        + '<span>后</span><input type="number" min="0" max="30" style="width:50px" value="' + (Number(e.后) || 0) + '" data-gm-change="gmCalField" data-gm-a0="农历" data-gm-a1="' + gmP1Esc(id) + '" data-gm-a2="后" data-gm-a3="@value">';
    }
    h += '</div>';
    if (!isLun) {
      h += '<div class="evpool-meta">'
        + '<span>起</span><input class="txt" style="width:70px" value="' + gmP1Esc(gmCalMd(e.起)) + '" data-gm-change="gmCalDate" data-gm-a0="' + gmP1Esc(id) + '" data-gm-a1="起" data-gm-a2="@value">'
        + '<span>止</span><input class="txt" style="width:70px" value="' + gmP1Esc(gmCalMd(e.止)) + '" data-gm-change="gmCalDate" data-gm-a0="' + gmP1Esc(id) + '" data-gm-a1="止" data-gm-a2="@value">'
        + '<span class="note" style="color:var(--dim);font-size:10.5px">格式 3-14；跨年节日：起 12-31、止 1-2</span>'
        + '</div>';
    } else {
      if (e.除夕 === true) {
        h += '<div class="note" style="color:var(--dim);font-size:10.5px">'
          + '除夕固定按「春节前一天」自动算（腊月只有 29/30 天，不能写死日期）。</div>';
      } else if (Array.isArray(e.农历)) {
        h += '<div class="evpool-meta">'
          + '<span>农历</span>'
          + '<input type="number" min="1" max="12" style="width:56px" value="' + (Number(e.农历[0]) || 1) + '" data-gm-change="gmCalLunMD" data-gm-a0="' + gmP1Esc(id) + '" data-gm-a1="@num:0" data-gm-a2="@value">'
          + '<span>月</span>'
          + '<input type="number" min="1" max="30" style="width:56px" value="' + (Number(e.农历[1]) || 1) + '" data-gm-change="gmCalLunMD" data-gm-a0="' + gmP1Esc(id) + '" data-gm-a1="@num:1" data-gm-a2="@value">'
          + '<span>日</span>'
          + '</div>'
          + '<div class="note" style="color:var(--dim);font-size:10.5px">'
          + '只填农历月/日（如中秋 = 8 月 15 日），<b>每年公历日期自动换算</b>，不用再写年份表。</div>';
      } else {
        h += '<div class="note" style="color:var(--warn);font-size:10.5px">'
          + '这条还是旧格式（按年份表存日期）。点下面的「换成农历月/日」即可改成自动换算。</div>'
          + '<div class="mv"><button class="evbtn" style="font-size:11px" data-gm-click="gmCalLunToMD" data-gm-a0="' + gmP1Esc(id) + '">换成农历月/日</button></div>';
      }
    }
    h += '<div class="note" style="margin:4px 0 2px;color:var(--dim);font-size:10.5px">氛围文案（模型读到的就是这段）</div>'
      + '<textarea class="txt" rows="3" style="width:100%;box-sizing:border-box;font-size:11.5px" data-gm-change="gmCalField" data-gm-a0="' + kind + '" data-gm-a1="' + gmP1Esc(id) + '" data-gm-a2="文" data-gm-a3="@value">' + gmP1Esc(e.文 || '') + '</textarea>'
      + '</div>';
  }
  h += '</div>';
  return h;
}

function gmCalRenderPage() {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    const page = d.getElementById('gmplug-page');
    if (!page) return;
    const x = gmCalCurTpl();
    const open = globalThis.__gmCalOpen || {};
    const names = Object.keys(x.tpls).sort();
    let tplOpts = '';
    for (const n of names) tplOpts += '<option value="' + gmP1Esc(n) + '"' + (n === x.cur ? ' selected' : '') + '>' + gmP1Esc(n) + '</option>';

    const listOf = (k) => Array.isArray(x.tpl[k]) ? x.tpl[k] : [];
    let perHtml = '', lunHtml = '';
    for (const e of listOf('公历')) perHtml += gmCalRowHtml('公历', e, open[e.id] === true);
    for (const e of listOf('农历')) lunHtml += gmCalRowHtml('农历', e, open[e.id] === true);
    if (!perHtml) perHtml = '<div class="note" style="color:var(--dim)">（还没有公历节日）</div>';
    if (!lunHtml) lunHtml = '<div class="note" style="color:var(--dim)">（还没有农历节日）</div>';

    const birthdayData=gmBdayTree();
    const source=gmBirthdaySources(birthdayData.tree);
    const roster=birthdayData.bd.__多人;
    const multi=roster?.card===birthdayData.bd.__卡 && roster?.rows?.length;
    const flags = gmCalendarFlags((gmRead() || {}).事件开关);
    /* ★ v0.75.2（review 修复）：「← 返回设置」由本页自己画。
       以前它拼在 gmUiOpenCalPage() 里、位于本函数外面 —— 而本函数在每次操作后都会
       整页重绘（gmCalToggle / gmBdaySetPart /  gmCalSetCur …），
       于是用户点任何一下，左上角的返回按钮就消失了。 */
    const _back = (globalThis.__gmCalBack === true)
      ? '<div class="mv" style="margin-bottom:7px"><button class="ghost" data-gm-click="gmUiShowTab" data-gm-a0="@num:4">← 返回设置</button></div>'
      : '';
    page.innerHTML = _back + '<div class="card">'
      + '<div class="ct">日历提醒<span class="note">仅当前聊天</span></div>'
      + '<label class="ck" style="display:flex;gap:6px;padding:7px 0"><input id="gmcal-birth" type="checkbox"'
      + (flags.birth ? ' checked' : '') + ' data-gm-change="gmCalToggleNotice" data-gm-a0="@this">生日提醒</label>'
      + '<label class="ck" style="display:flex;gap:6px;padding:7px 0"><input id="gmcal-holiday" type="checkbox"'
      + (flags.holiday ? ' checked' : '') + ' data-gm-change="gmCalToggleNotice" data-gm-a0="@this">节日提醒</label>'
      + '<div class="note">生日按下方记录提醒，节日跟随所选模板。关闭提醒会保留记录和模板，不影响剧情日期记账。</div></div>'
      + '<div class="card">'
      + '<div class="ct">生日<span class="note">独立于节日模板</span></div>'
      + '<div class="note">提前 7 个剧情日提醒 GM，不占用随机事件。农历生日需要剧情年份。</div>'
      + gmBdayRowHtml('user','我的生日')
      + (multi && !gmBdayGet('char') ? '' : gmBdayRowHtml('char',multi?'旧卡记录':'角色生日'))
      + gmBirthdayRosterHtml(birthdayData.bd)
      + gmBirthdayManualHtml(birthdayData.bd)
      + '</div><div class="card"><div class="ct">自动读取生日</div>'
      + '<div class="evpool-meta" style="margin:6px 0"><span>角色卡</span>'
      + '<select aria-label="角色生日来源" class="txt" style="max-width:185px" data-gm-native-select data-gm-change="gmBdayCharMode" data-gm-a0="@this">'
      + '<option value="auto"' + (source.mode==='auto'?' selected':'') + '>读取角色卡</option>'
      + '<option value="on"' + (source.mode==='on'?' selected':'') + '>群聊也读当前卡</option>'
      + '<option value="off"' + (source.mode==='off'?' selected':'') + '>不读角色卡</option>'
      + '</select></div>'
      + '<div class="note">'+(source.mode==='off'?'停止读取角色卡，已有记录仍保留。':'单人卡和多人卡都能读。'+(source.mode==='on'?'群聊只读当前角色卡。':'默认跳过酒馆群聊。'))+'</div>'
      + '<label class="ck bd-line"><input type="checkbox"'+(source.persona?' checked':'')+' data-gm-change="gmBdayAutoChange" data-gm-a0="@this">从当前玩家设定读取我的生日</label>'
      + '<div class="bd-line"><span class="note">生成时读取，手填优先。</span><button type="button" class="evbtn" data-gm-click="gmBdayScan" data-gm-a0="@this"'+(source.mode==='off'&&!source.persona?' disabled':'')+'>立即读取</button></div>'
      + '</div>'
      + '<div class="card">'
      + '<div class="ct">节日模板<span class="note">全局共用，仅提供节日背景</span></div>'
      + '<div class="evpool-meta" style="margin:4px 0 6px">'
      + '<span>当前模板</span><select class="txt" style="max-width:150px" data-gm-native-select data-gm-change="gmCalSetCur" data-gm-a0="@this">' + tplOpts + '</select>'
      + '<button class="evbtn" title="恢复内置节日数据" data-gm-click="gmCalResetCur">↺ 恢复内置</button>'
      + '<button class="evdel" title="删除当前节日模板" data-gm-click="gmCalDelTpl">×</button>'
      + '</div>'
      + '<div class="evpool-meta" style="margin:2px 0 6px">'
      + '<input id="gmcal-newtpl" class="txt" style="width:130px" placeholder="新模板名，如：西幻">'
      + '<button class="ghost" style="font-size:11px;padding:3px 10px" data-gm-click="gmCalSaveAs">+ 另存为新模板</button>'
      + '</div>'
      + '<div class="evpool-meta" style="margin:2px 0 6px">'
      + '<button class="ghost" style="font-size:11px;padding:3px 10px" data-gm-click="gmCalShowExport">导出节日包</button>'
      + '<button class="ghost" style="font-size:11px;padding:3px 10px" data-gm-click="gmCalShowImport">导入节日包</button>'
      + '<span class="note" style="color:var(--dim);font-size:10.5px">备份 / 分享给别人用</span>'
      + '</div>'
      + '<div class="note" style="color:var(--dim);font-size:11px">'
      + '默认模板为「现代中国」，可切换其他内置模板。想适配别的世界观，就「另存为新模板」再改，原模板不动。<br>'
      + '「导出节日包」把当前（或全部）模板存成一个 JSON；「导入节日包」会<b>新建独立模板</b>，不会覆盖你现有的。<br>'
      + '列表默认只显示名称和日期，<b>点 ▸ 或名称展开</b>才能改文案/日期/法定天数。<br>'
      + '农历节日只填<b>农历月/日</b>（如中秋 8-15），公历日期每年自动换算。</div>'
      + '</div>'
      + '<div class="card"><div class="ct">公历节日<span class="note">' + listOf('公历').length + ' 条</span></div>'
      + '<div class="mv" style="margin-bottom:6px"><button class="ghost" style="font-size:11px" data-gm-click="gmCalAdd" data-gm-a0="公历">+ 新增公历节日</button></div>'
      + perHtml + '</div>'
      + '<div class="card"><div class="ct">农历节日<span class="note">' + listOf('农历').length + ' 条</span></div>'
      + '<div class="mv" style="margin-bottom:6px"><button class="ghost" style="font-size:11px" data-gm-click="gmCalAdd" data-gm-a0="农历">+ 新增农历节日</button></div>'
      + lunHtml + '</div>';
    if (typeof gmRSession!=='undefined' && gmRSession?.holidaysOnly) {
      const template=page.querySelector('[data-gm-change="gmCalSetCur"]')?.closest('.card');
      if(template)while(template.previousElementSibling)template.previousElementSibling.remove();
    }
  } catch (e) { console.warn('[GM引擎] 节日页渲染失败：', e); }
}

gmEvExpose('gmCalRenderPage', gmCalRenderPage);
gmEvExpose('gmCalSetCur', gmCalSetCur);
gmEvExpose('gmCalSaveAs', gmCalSaveAs);
gmEvExpose('gmCalDelTpl', gmCalDelTpl);
gmEvExpose('gmCalResetCur', gmCalResetCur);
gmEvExpose('gmCalAdd', gmCalAdd);
gmEvExpose('gmCalDel', gmCalDel);
gmEvExpose('gmCalField', gmCalField);
gmEvExpose('gmCalDate', gmCalDate);
gmEvExpose('gmCalYears', gmCalYears);
gmEvExpose('gmCalLunMD', gmCalLunMD);
gmEvExpose('gmCalLunToMD', gmCalLunToMD);
gmEvExpose('gmCalToggle', gmCalToggle);
gmEvExpose('gmBdaySetPart', gmBdaySetPart);
gmEvExpose('gmBdayClear', gmBdayClear);
gmEvExpose('gmBdayAutoChange', gmBdayAutoChange);
gmEvExpose('gmCalToggleNotice', gmCalToggleNotice);
gmEvExpose('gmBdayCharMode', gmBdayCharMode);
gmEvExpose('gmCalShowExport', gmCalShowExport);
gmEvExpose('gmCalShowImport', gmCalShowImport);
gmEvExpose('gmCalExport', gmCalExport);
gmEvExpose('gmCalCopyText', gmCalCopyText);
gmEvExpose('gmCalImportPack', gmCalImportPack);
