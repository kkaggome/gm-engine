// 打包成交付 JSON（酒馆助手脚本格式）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const content = fs.readFileSync(path.join(dir, 'built-content.js'), 'utf8');
const args = process.argv.slice(2);
function readFlag(flag) {
  const i = args.indexOf(flag);
  return (i >= 0 && i + 1 < args.length) ? args[i + 1] : null;
}
const forceNewId = args.includes('--new-id');
const customName = readFlag('--name');
const customOut = readFlag('--out');
const outPath = customOut ? path.resolve(dir, customOut) : path.join(dir, 'GM调度引擎-脚本.json');

// ★ 沿用交付文件里已有的 id：酒馆助手按 id 判断「覆盖同一个脚本」还是「新增一个」。
//   每次打包换新 id 会让用户手里堆出多份同名脚本，而它们都会监听 GENERATION_STARTED
//   → 每份各抽一次签、各注入一次 → 表现为「清除没生效 / 抽签结果乱跳」。
//   首次运行（还没有交付文件）或显式传入 --new-id（二改独立打包）才生成新 id。
let keepId = null;
if (!forceNewId) {
  try {
    if (fs.existsSync(outPath)) {
      const old = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      if (old && typeof old.id === 'string' && old.id) { keepId = old.id; }
    }
  } catch (e) {}
}

const script = {
  type: 'script',
  enabled: true,
  name: customName || 'GM 调度引擎（本地）',
  id: keepId || crypto.randomUUID(),
  info: 'GM 事件调度引擎（插件化雏形）：事件库 + 抽签 + 调度台注入。独立于 GM 变量系统。魔杖菜单 → GM调度台。',
  content,
  button: { enabled: true, buttons: [{ name: 'GM调度台', visible: true }] },
  data: {},
  export_with: { data: true, button: true },
};

/* ★ 2026-11-26：交付文件是**压缩 JSON**（无缩进）。
   原来这里写 `JSON.stringify(script, null, 2)`，打包产物比交付文件多 106 字节缩进，
   于是「两个文件 sha256 必须相同」这条校验永远失败（content 其实一致）。
   改成压缩输出后，`node pack.mjs` + cp 就能得到与交付逐字节相同的文件。 */
fs.writeFileSync(outPath, JSON.stringify(script), 'utf8');
console.log('已生成:', outPath);
console.log('name:', script.name, '| id:', script.id);
console.log('content 长度:', content.length, '字符');
