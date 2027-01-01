/* ══════════ 共梦 · GM 调度引擎 加载器 ══════════
   这份脚本替代原来「整份引擎内联」的酒馆助手脚本（沿用同一个脚本 id）。
   它只做五件事：查版本清单 → 弹窗 → 下载 → 缓存 → 出错退回。引擎本体从 GitHub（经 jsDelivr）拉取。

   设计要点（改之前先读）：
   - 版本锁定：只运行 state.pinned 指定的版本；jsDelivr 上「带 tag 的文件」永不改变。
   - 状态存酒馆助手**全局变量** gm_loader（跨设备同步）→ 电脑点了更新，手机下次也跟上，
     避免两台设备跑不同版本、读写同一份数据。代码缓存存 IndexedDB（每台设备各一份）。
    - 「这次先不」只是本机 24 小时内不再提示（localStorage，不同步）。
    - 更新后立刻 reload 会抢在酒馆 1 秒防抖保存之前（v6 更新循环的根因）→ 刷新前把新版本记到
      本机 localStorage 的 pendingPin；boot 时若全局变量没跟上，就采信 pending 并补写回全局（v7 起）。
   - 校验：下载的代码必须与清单 sha256 一致。手机走局域网 http 时 crypto.subtle 不可用 → 用自带纯 JS 实现。
   - 运行：Blob URL + import()（与原来 <script type="module"> 语义一致）；失败退回 new Function。
   - 检查更新（v9）：手动点「检查更新」时额外读一次 GitHub API 的 main 清单参与取最高（匿名额度
     60 次/小时/IP）；API 失败/额度用完静默退回原五镜像。自动检查不调用 API。
   - 非强制刷新（v10）：更新弹窗默认首推「下载更新（刷新后生效）」（后台缓存代码并写好锁定版本与 pendingPin，
     不自动刷新当前网页，下次刷新/重进酒馆秒生效），同时保留「更新并立刻刷新」供想马上生效的玩家一键直刷。
   - 本加载器要尽量**永不更新**：新功能写进引擎，别写进这里。真要改，把 LOADER_VERSION +1，
     并在清单里给需要它的引擎版本写 minLoader。

   测试：node test-loader.mjs（核心逻辑在 CORE 段，测试会把它切出来跑）。 */

/*__CORE_START__*/
const LOADER_VERSION = 10;
const GM_REPO = 'kkaggome/gm-engine';
const SNOOZE_MS = 24 * 3600 * 1000;
const GITHUB_MANIFEST_API = 'https://api.github.com/repos/' + GM_REPO + '/contents/manifest.json?ref=main';

const GM_MIRRORS = [
  (ref, file) => 'https://testingcf.jsdelivr.net/gh/' + GM_REPO + '@' + ref + '/' + file,
  (ref, file) => 'https://fastly.jsdelivr.net/gh/' + GM_REPO + '@' + ref + '/' + file,
  (ref, file) => 'https://cdn.jsdelivr.net/gh/' + GM_REPO + '@' + ref + '/' + file,
  (ref, file) => 'https://gcore.jsdelivr.net/gh/' + GM_REPO + '@' + ref + '/' + file,
  (ref, file) => 'https://raw.githubusercontent.com/' + GM_REPO + '/' + ref + '/' + file,
];

/* GitHub Contents API 返回 base64（含换行）的清单。只在手动检查更新时用：
   匿名额度 60 次/小时/IP，失败/额度用完一律回退原五镜像，不阻塞更新检查。 */
function decodeGitHubManifest(text) {
  const body = JSON.parse(text);
  if (!body || body.encoding !== 'base64' || typeof body.content !== 'string') throw new Error('GitHub API 未返回 base64 清单');
  const bin = atob(body.content.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/* 版本号比较：'0.97.15' vs '0.98.0'；非数字段按 0 处理。 */
function verCmp(a, b) {
  const pa = String(a || '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/* 纯 JS SHA-256（UTF-8）。常量按定义现算（质数平方根/立方根的小数部分），避免手抄 64 个常量抄错。 */
const sha256Hex = (() => {
  const primes = [];
  for (let n = 2; primes.length < 64; n++) { if (primes.every((p) => n % p)) primes.push(n); }
  const frac = (x) => ((x - Math.floor(x)) * 0x100000000) >>> 0;
  const K = primes.map((p) => frac(Math.cbrt(p)));
  const H0 = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)));
  const ror = (x, n) => (x >>> n) | (x << (32 - n));
  return function (str) {
    const bytes = new TextEncoder().encode(String(str));
    const len = bytes.length;
    const total = Math.ceil((len + 9) / 64) * 64;
    const buf = new Uint8Array(total);
    buf.set(bytes); buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(len / 0x20000000));
    dv.setUint32(total - 4, (len * 8) >>> 0);
    const H = H0.slice();
    const W = new Uint32Array(64);
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15], y = W[i - 2];
        const s0 = ror(x, 7) ^ ror(x, 18) ^ (x >>> 3);
        const s1 = ror(y, 17) ^ ror(y, 19) ^ (y >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map((x) => x.toString(16).padStart(8, '0')).join('');
  };
})();

async function gmSha256(text, subtle) {
  if (subtle && typeof subtle.digest === 'function') {
    try {
      const d = await subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, '0')).join('');
    } catch (e) { /* 非安全上下文等 → 走纯 JS */ }
  }
  return sha256Hex(text);
}

/* 清单校验 + 取某通道的最新版条目。清单格式见 release.mjs。 */
function pickLatest(manifest, channel) {
  if (!manifest || !Array.isArray(manifest.versions)) return null;
  const latest = manifest.latest || {};
  const want = latest[channel] || latest.stable;
  return manifest.versions.find((v) => v && v.version === want) || null;
}
function findEntry(manifest, version) {
  if (!manifest || !Array.isArray(manifest.versions)) return null;
  return manifest.versions.find((v) => v && v.version === version) || null;
}

/* 要不要弹更新窗：纯函数，便于测试。
   返回 null = 不弹；否则返回要提示的条目。 */
function shouldPrompt(state, local, entry, now) {
  if (!entry || !state.pinned) return null;
  if (verCmp(entry.version, state.pinned) <= 0) return null;
  if (state.skip && verCmp(entry.version, state.skip) <= 0) return null;     // 跳过此版及更早
  if (state.bad === entry.version) return null;                               // 刚启动失败退回的版本，别再推
  if (local.snoozeVer === entry.version && now - (local.snoozeAt || 0) < SNOOZE_MS) return null;
  return entry;
}

/* 主流程。env 由浏览器引导段（或测试）注入：
   env.fetchText(url, timeoutMs) → string（失败抛错）
   env.cache.get(ver) / env.cache.put(ver, code)        代码缓存
   env.state.read() / env.state.write(obj)              跨设备状态（gm_loader）
   env.local.read() / env.local.write(obj)              本机状态（snooze）
   env.ui.ask(entry, pinned) → 'download' | 'update' | 'later' | 'skip'
   env.ui.notify(msg, kind)
   env.run(code) → Promise   执行引擎
   env.reload()  env.subtle  env.now()  env.log(...) */
function createLoader(env) {
  let running=null, checking=null;
  const log = env.log || (() => {});

  async function fetchFirst(ref, file, timeoutMs) {
    const errs = [];
    for (const m of GM_MIRRORS) {
      const url = m(ref, file);
      try { return { text: await env.fetchText(url, timeoutMs), url }; }
      catch (e) { errs.push(url + ' → ' + ((e && e.message) || e)); }
    }
    const err = new Error('所有镜像都失败');
    err.details = errs;
    throw err;
  }

  // 以发布仓库为准，避免旧镜像覆盖正式版提升或撤回。源站不可用时只比较所选通道。
  async function fetchManifest(channel = 'stable', opts) {
    const o = opts || {};
    const errors = [];
    const tasks = GM_MIRRORS.map(async mirror => {
      let url = mirror('main', 'manifest.json');
      /* ★ 2026-12-15：raw.githubusercontent.com 有 Cache-Control: max-age=300（实测发布后 5 分钟内仍返回旧清单）。
         它按【完整 URL】做缓存键，加时间戳能立刻拿到新值；jsDelivr 忽略 query，所以只对 raw 加。 */
      if (url.indexOf('raw.githubusercontent.com') >= 0) url += '?t=' + Date.now();
      try {
        const manifest = JSON.parse(await env.fetchText(url, 8000));
        const entry = pickLatest(manifest, channel);
        if (!entry || !/^\d+\.\d+\.\d+$/.test(entry.version)) throw new Error('通道版本缺失或无效');
        return { url, manifest, version: entry.version, isRaw: url.indexOf('raw.githubusercontent.com') >= 0 };
      } catch (e) {
        errors.push(url + ' → ' + (e.message || e));
        return null;
      }
    });
    if (o.live) tasks.push((async () => {
      const url = GITHUB_MANIFEST_API + '&t=' + Date.now();
      try {
        const manifest = JSON.parse(decodeGitHubManifest(await env.fetchText(url, 8000)));
        const entry = pickLatest(manifest, channel);
        if (!entry || !/^\d+\.\d+\.\d+$/.test(entry.version)) throw new Error('通道版本缺失或无效');
        return { url, manifest, version: entry.version, isRaw: false };
      } catch (e) {
        errors.push(url + ' → ' + (e.message || e));
        log('GitHub API 实时清单不可用，继续用镜像', e && e.message);
        return null;
      }
    })());
    const results = await Promise.all(tasks);
    const valid = results.filter(Boolean);
    if (!valid.length) {
      const err = new Error('所有镜像都失败');
      err.details = errors;
      throw err;
    }
    /* ★ 2026-12-15：改为「取版本最高者，同版本才倾斜 raw」。
       原来是无条件优先 raw —— 发布后 5 分钟内 raw 陈旧时会硬用旧清单，即使 jsDelivr 已经是新的。 */
    valid.sort((a, b) => verCmp(b.version, a.version) || (a.isRaw === b.isRaw ? 0 : (a.isRaw ? -1 : 1)));
    const chosen = valid[0];
    log('加载器 v' + LOADER_VERSION + ' · ' + channel + ' → ' + chosen.version + ' · ' + chosen.url);
    return chosen.manifest;
  }

  /* 取某版代码：先缓存，后网络；网络来的必须过 sha256。 */
  async function getCode(entry) {
    const hit = await env.cache.get(entry.version);
    if (hit && (!entry.sha256 || (await gmSha256(hit, env.subtle)) === entry.sha256)) return hit;
    const { text, url } = await fetchFirst('v' + entry.version, entry.file || 'dist/gm.js', 60000);
    if (entry.sha256) {
      const got = await gmSha256(text, env.subtle);
      if (got !== entry.sha256) throw new Error('校验失败（下载不完整或被篡改）：' + url);
    }
    await env.cache.put(entry.version, text);
    return text;
  }

  async function runVersion(state, ver, code) {
    try {
      await env.run(code);
      running=ver;
      log('引擎 v' + ver + ' 已启动');
      if (state.bad === ver) { delete state.bad; await env.state.write(state); }
      return true;
    } catch (e) {
      log('引擎 v' + ver + ' 启动失败', e);
      if (state.prev && state.prev !== ver) {
        const back = state.prev;
        state.bad = ver; state.pinned = back; delete state.prev;
        await env.state.write(state);
        env.ui.notify('GM 引擎 v' + ver + ' 启动失败，已退回 v' + back + '。刷新页面后生效。', 'error');
      } else {
        env.ui.notify('GM 引擎 v' + ver + ' 启动失败：' + ((e && e.message) || e), 'error');
      }
      return false;
    }
  }

  /* 更新：下载 → 校验 → 缓存 → 改锁定版本 → 按用户选择稍后刷新或立刻刷新。 */
  async function applyUpdate(state, entry, opts) {
    const doReload = !(opts && opts.reload === false);
    if ((entry.minLoader || 1) > LOADER_VERSION) {
      env.ui.notify('v' + entry.version + ' 需要新版加载器，请重新导入「GM 调度引擎」脚本后再更新。', 'warning');
      return false;
    }
    try {
      await getCode(entry);
    } catch (e) {
      env.ui.notify('下载 v' + entry.version + ' 失败：' + ((e && e.message) || e) + '。下次打开会再提示。', 'error');
      return false;
    }
    const current = await env.state.read() || {};
    if (current.pinned !== state.pinned || current.channel !== state.channel) {
      env.ui.notify('通道或版本已变动，请重新检查更新。','warning');
      return false;
    }
    const from = state.pinned;
    state.prev = from;
    state.pinned = entry.version;
    delete state.skip;
    if(state.bad===entry.version)delete state.bad;
    try { await env.state.write(state); }
    catch(e) { env.ui.notify('版本保存失败，未刷新，请重试。','error'); return false; }
    /* ★ 2026-12-16：酒馆保存全局变量是 1 秒防抖的异步保存，写完立刻 reload 会把 pinned 冲掉
       → 刷新后仍读旧版 → 又弹更新（v6 更新循环）。刷新前先往本机 localStorage 记一份「刚更新的版本」，
       boot 时若全局变量没跟上，就以本机这份为准并补写全局（跨设备同步照旧）。 */
    try {
      env.local.write(Object.assign({}, env.local.read() || {}, { pendingPin: entry.version, pendingPrev: from, pendingNotified:false }));
    } catch (e) { log('记录本机待生效版本失败', e); }
    const saved=env.local.read()||{};
    if(saved.pendingPin!==entry.version || saved.pendingPrev!==from){
      // 全局变量写入完成并不等于服务器已落盘，缺少刷新接力时不抢先刷新。
      const pinned=(await env.state.read())?.pinned;
      if (!doReload && pinned===entry.version) {
        env.ui.notify('新版 v' + entry.version + ' 已下载，待酒馆保存完成后刷新页面即可生效。', 'success');
        return true;
      }
      env.ui.notify(pinned===entry.version
        ? '新版已下载，但浏览器未保存刷新记录。请等酒馆保存完成后手动刷新。'
        : '新版已下载，但版本未保存。请检查浏览器存储权限后重试。','warning');
      return false;
    }
    if (!doReload) {
      env.ui.notify('新版 v' + entry.version + ' 已下载，刷新页面后生效。', 'success');
      return true;
    }
    env.reload();
    return true;
  }

  async function checkForUpdate(state, manifest, opts) {
    const o = opts || {};
    const entry = pickLatest(manifest, state.channel || 'stable');
    if(running && running!==state.pinned){
      if(o.manual)env.ui.notify('正在运行 v'+running+'，保存版本为 v'+state.pinned+'。请先刷新页面。','warning');
      return 'reload';
    }
    const local = env.local.read() || {};
    const target = o.manual
      ? (entry && verCmp(entry.version, state.pinned) > 0 ? entry : null)
      : shouldPrompt(state, local, entry, env.now());
    if (!target) {
      if (o.manual) env.ui.notify('已是最新版 v' + state.pinned + '。', 'success');
      return 'none';
    }
    const choice = await env.ui.ask(target, state.pinned);
    const latestState=await env.state.read()||{};
    if(latestState.channel!==state.channel||latestState.pinned!==state.pinned)return 'changed';
    if (choice === 'update') return (await applyUpdate(state, target, { reload: true })) ? 'updated' : 'failed';
    if (choice === 'download') return (await applyUpdate(state, target, { reload: false })) ? 'downloaded' : 'failed';
    if (choice === 'skip') { state.skip = target.version; await env.state.write(state); return 'skipped'; }
    env.local.write(Object.assign({}, env.local.read()||{}, { snoozeVer: target.version, snoozeAt: env.now() }));
    return 'later';
  }

  /* 启动：
     ① 已锁定且本机有缓存 → 立刻运行（不等网络），之后后台查更新。
     ② 已锁定但本机没缓存（新设备 / 别的设备刚更新过）→ 拉清单 + 拉代码 → 运行，不弹窗。
     ③ 从没装过 → 锁定到清单最新版 → 同 ②。 */
  async function boot() {
    const state = Object.assign({}, (await env.state.read()) || {});
    let manifest = null;

    // 待生效版本必须在启动后处理。补写当次的内存值无法证明下次启动能读到。
    const loc0 = Object.assign({}, env.local.read() || {});
    const pending = loc0.pendingPin;
    const adopt = pending && (!state.pinned || verCmp(pending,state.pinned)>0) && state.bad!==pending;
    if(adopt){
      const back=loc0.pendingPrev || state.pinned;
      state.pinned=pending;
      if(back && back!==pending)state.prev=back;
      try { await env.state.write(state); }
      catch(e){ log('补写版本失败，保留待生效记录',e); }
    }
    async function launch(version,code){
      const ok=await runVersion(state,version,code);
      if(!pending)return ok;
      const rest=Object.assign({},env.local.read()||{});
      if(rest.pendingPin!==pending)return ok;
      if(ok && version===pending && !rest.pendingNotified){
        env.ui.notify('GM 引擎已更新至 v'+version+'。','success');
        rest.pendingNotified=true;
      }
      if(!ok || !adopt || version!==pending){
        delete rest.pendingPin;delete rest.pendingPrev;delete rest.pendingNotified;
      }
      env.local.write(rest);
      return ok;
    }

    if (state.pinned) {
      const cached = await env.cache.get(state.pinned);
      if (cached) {
        const ok = await launch(state.pinned, cached);
        try { manifest = await fetchManifest(state.channel || 'stable'); }
        catch (e) { log('查更新失败（不影响使用）', e); return { ran: ok, version: state.pinned, check: 'offline' }; }
        if(ok&&!checking)checking=checkForUpdate(state,manifest).finally(()=>{checking=null});
        const check=ok?await checking:'none';
        return { ran: ok, version: running || state.pinned, check };
      }
    }

    try { manifest = await fetchManifest(state.channel || 'stable'); }
    catch (e) {
      env.ui.notify('GM 引擎下载失败（网络连不上 jsDelivr / GitHub）。检查网络后刷新页面。', 'error');
      log('清单失败', e && e.details);
      return { ran: false, version: state.pinned || null, check: 'offline' };
    }

    let entry = state.pinned ? findEntry(manifest, state.pinned) : null;
    if (!entry) {
      entry = pickLatest(manifest, state.channel || 'stable');
      if (!entry) { env.ui.notify('GM 引擎版本清单为空。', 'error'); return { ran: false, version: null, check: 'none' }; }
      state.pinned = entry.version;
      await env.state.write(state);
    }
    let code;
    try { code = await getCode(entry); }
    catch (e) {
      env.ui.notify('GM 引擎 v' + entry.version + ' 下载失败：' + ((e && e.message) || e), 'error');
      return { ran: false, version: entry.version, check: 'none' };
    }
    const ok = await launch(entry.version, code);
    return { ran: ok, version: entry.version, check: 'none' };
  }

  function manualCheck(){
    if(!checking)checking=manualOnce().finally(()=>{checking=null});
    return checking;
  }
  async function manualOnce() {
    const state = Object.assign({}, (await env.state.read()) || {});
    let manifest;
    try { manifest = await fetchManifest(state.channel || 'stable', { live: true }); }
    catch (e) { env.ui.notify('查更新失败：网络连不上。', 'error'); return 'offline'; }
    const live=await env.state.read()||{};
    if(live.channel!==state.channel||live.pinned!==state.pinned)return 'changed';
    return checkForUpdate(state, manifest, { manual: true });
  }

  return { boot, manualCheck, fetchManifest, getCode, _checkForUpdate: checkForUpdate };
}
/*__CORE_END__*/

/* ══════════ 浏览器引导段（测试不跑这里）══════════ */
(function gmLoaderBootstrap() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const STATE_KEY = 'gm_loader';
  const LOCAL_KEY = 'gm_loader_local';
  const GLOBAL = { type: 'global' };
  const pdoc = (() => { try { return window.parent.document; } catch (e) { return document; } })();

  // 本机持久存储不可用时，仍可用当前标签页的会话存储跨越这次刷新。
  const localRecord = {
    read(){
      for(const key of ['sessionStorage','localStorage']){
        try {
          const data=JSON.parse(window[key].getItem(LOCAL_KEY)||'null');
          if(data&&typeof data==='object')return data;
        }catch{}
      }
      return {};
    },
    write(obj){
      const text=JSON.stringify(obj);
      for(const key of ['localStorage','sessionStorage']){
        try{
          const storage=window[key];
          storage.setItem(LOCAL_KEY,text);
          if(storage.getItem(LOCAL_KEY)!==text)continue;
          if(key==='localStorage'){try{window.sessionStorage.removeItem(LOCAL_KEY)}catch{}}
          return;
        }catch{}
      }
    }
  };
  const idb = (() => {
    let p = null;
    const open = () => p || (p = new Promise((res, rej) => {
      const r = indexedDB.open('gm-engine-loader', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('code');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const tx = (mode, fn) => open().then((db) => new Promise((res, rej) => {
      const t = db.transaction('code', mode);
      const req = fn(t.objectStore('code'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    }));
    return {
      get: (k) => tx('readonly', (s) => s.get(k)).catch(() => null),
      /* 只留最近 3 个版本，防 IndexedDB 越积越大 */
      put: async (k, v) => {
        await tx('readwrite', (s) => s.put(v, k));
        const keys = (await tx('readonly', (s) => s.getAllKeys()).catch(() => [])) || [];
        keys.sort(verCmp).slice(0, Math.max(0, keys.length - 3))
          .forEach((old) => { tx('readwrite', (s) => s.delete(old)).catch(() => {}); });
      },
    };
  })();

  const toast = (msg, kind) => {
    try { (window.toastr || window.parent.toastr)[kind || 'info'](msg, 'GM 调度引擎'); }
    catch (e) { console.log('[GM加载器]', msg); }
  };

  /* 极简弹窗（挂在酒馆主页面上；引擎自己的弹窗此时还没加载）。 */
  function dialog(title, bodyLines, buttons) {
    return new Promise((resolve) => {
      // 酒馆手机版 html 带 transform 且高度可能为 0。使用顶层 dialog 脱离该定位容器。
      const win = pdoc.defaultView;
      const vp = win.visualViewport;
      const mask = pdoc.createElement('dialog');
      mask.dataset.gmLoader = 'update';
      mask.setAttribute('aria-label', title);
      const layout = () => {
        mask.style.width = (vp?.width || win.innerWidth) + 'px';
        mask.style.height = (vp?.height || win.innerHeight) + 'px';
        mask.style.left = (vp?.offsetLeft || 0) + 'px';
        mask.style.top = (vp?.offsetTop || 0) + 'px';
      };
      const finish = value => {
        win.removeEventListener('resize', layout);
        vp?.removeEventListener('resize', layout);
        vp?.removeEventListener('scroll', layout);
        if (mask.open && mask.close) mask.close();
        mask.remove();
        resolve(value);
      };
      const cancelBtn = buttons.find(x => x && x[1] === 'later') || buttons[1] || buttons[0];
      mask.addEventListener('cancel', e => {
        e.preventDefault();
        finish(cancelBtn[1]);
      });
      const cssv = (el, k, dft) => { try { const v = pdoc.defaultView.getComputedStyle(el).getPropertyValue(k).trim(); return v || dft; } catch (e) { return dft; } };
      let thBg = '#1d1f27', thFg = '#f2eee6', thAcc = '#dfc082', thLine = 'rgba(255,255,255,.12)';
      try {
        const panel = pdoc.getElementById('gmplug-panel');
        if (panel) {
          const cs = pdoc.defaultView.getComputedStyle(panel);
          if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') thBg = cs.backgroundColor;
          if (cs.color) thFg = cs.color;
          thAcc = cssv(panel, '--acc', thAcc);
          thLine = cssv(panel, '--line', thLine);
        }
      } catch (e) { console.warn('[GM加载器] 弹窗主题拾取失败', e); }
      mask.setAttribute('style', 'position:fixed;inset:auto;margin:0;border:0;box-sizing:border-box;max-width:none;max-height:none;min-width:0;min-height:0;overflow:hidden;z-index:2147483600;transform:none;text-align:left;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:12px;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif');
      const box = pdoc.createElement('div');
      box.setAttribute('style', 'display:flex;flex-direction:column;min-width:0;max-height:100%;overflow:auto;overscroll-behavior:contain;width:100%;max-width:420px;background:' + thBg + ';color:' + thFg + ';border:1px solid ' + thLine + ';border-radius:14px;padding:16px;box-sizing:border-box;box-shadow:0 18px 50px rgba(0,0,0,.5)');
      const h = pdoc.createElement('div');
      h.textContent = title;
      h.setAttribute('style', 'flex:none;font-size:15px;line-height:1.5;font-weight:700;color:' + thAcc + ';margin-bottom:8px');
      const b = pdoc.createElement('div');
      b.textContent = bodyLines.join('\n');
      b.setAttribute('style', 'font-size:13px;line-height:1.7;color:' + thFg + ';opacity:.92;white-space:pre-wrap;overflow-wrap:anywhere;min-height:2.4em;overflow:auto;overscroll-behavior:contain');
      const f = pdoc.createElement('div');
      f.setAttribute('style', 'display:flex;flex:none;gap:8px;margin-top:14px;flex-wrap:wrap');
      buttons.forEach(([label, value, primary]) => {
        const btn = pdoc.createElement('button');
        btn.type = 'button';
        btn.textContent = label;
        btn.setAttribute('style', 'flex:1 1 calc(50% - 8px);min-width:128px;min-height:42px;white-space:normal;line-height:1.35;padding:9px 8px;font-size:13px;border-radius:9px;cursor:pointer;font-family:inherit;'
          + (primary ? 'background:' + thAcc + ';border:1px solid ' + thAcc + ';color:#181308;font-weight:700' : 'background:transparent;border:1px solid ' + thLine + ';color:' + thFg + ''));
        btn.addEventListener('click', () => finish(value));
        f.appendChild(btn);
      });
      box.append(h, b, f);
      mask.appendChild(box);
      layout();
      pdoc.documentElement.appendChild(mask);
      if (typeof mask.showModal === 'function') mask.showModal();
      else mask.setAttribute('open', '');
      win.addEventListener('resize', layout);
      vp?.addEventListener('resize', layout);
      vp?.addEventListener('scroll', layout);
    });
  }

  const env = {
    async fetchText(url, timeoutMs) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeoutMs);
      try {
        const r = await fetch(url, { signal: ac.signal, cache: 'no-cache' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.text();
      } finally { clearTimeout(timer); }
    },
    cache: idb,
    state: {
      read: () => { try { return (getVariables(GLOBAL) || {})[STATE_KEY] || {}; } catch (e) { return {}; } },
      write: async (obj) => {
        const val = JSON.parse(JSON.stringify(obj));
        await updateVariablesWith((v) => { v = v || {}; v[STATE_KEY] = val; return v; }, GLOBAL);
      },
    },
    local: localRecord,
    ui: {
      ask: (entry, pinned) => dialog('GM 调度引擎有新版本',
        ['当前 v' + pinned + ' → 新版 v' + entry.version + (entry.date ? '（' + entry.date + '）' : ''), '']
          .concat((entry.notes || []).map((n) => '· ' + n))
          .concat(['', '事件库和设置不受影响。', '可先下载待下次刷新生效（不打断当前页面），或选择立刻刷新；正在生成回复时请勿选立刻刷新。']),
        [['下载更新（刷新后生效）', 'download', true], ['更新并立刻刷新', 'update'], ['这次先不', 'later'], ['跳过这个版本', 'skip']]),
      notify: toast,
    },
    async run(code) {
      /* 先用空模块试探 Blob import 能不能用（个别环境 CSP 会拦）。
         不能靠「引擎 import 失败再退回」来判断 —— 引擎自己抛的错也会被误当成环境问题，导致执行两遍。 */
      const blobUrl = (src) => URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      let blobOk = false;
      const probe = blobUrl('export default 1;');
      try { blobOk = (await import(/* @vite-ignore */ probe)).default === 1; } catch (e) { blobOk = false; }
      URL.revokeObjectURL(probe);
      if (!blobOk) { (0, Function)('"use strict";\n' + code + '\n//# sourceURL=gm-engine.js')(); return; }
      const url = blobUrl(code + '\n//# sourceURL=gm-engine.js');
      try { await import(/* @vite-ignore */ url); }
      finally { setTimeout(() => URL.revokeObjectURL(url), 10000); }
    },
    reload: () => { try { window.parent.location.reload(); } catch (e) { location.reload(); } },
    subtle: (window.crypto && window.crypto.subtle) || null,
    now: () => Date.now(),
    log: (...a) => console.log('[GM加载器]', ...a),
  };

  const loader = createLoader(env);
  /* 给引擎用：设置页的「检查更新」按钮调 window.GM_LOADER.check() */
  window.GM_LOADER = {
    version: LOADER_VERSION,
    check: () => loader.manualCheck(),
    peek: async channel => pickLatest(await loader.fetchManifest(channel),channel)?.version,
    state: () => env.state.read(),
  };
  loader.boot().then((r) => env.log('boot', r)).catch((e) => {
    env.log('加载器异常', e);
    toast('GM 加载器异常：' + ((e && e.message) || e), 'error');
  });
})();
