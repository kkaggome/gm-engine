// 用面板所在文档的顶层对话框。关闭后保留原页、折叠状态和滚动位置。
function gmUiHistory() {
  const { doc, panel } = gmUiEnsurePanel();
  if (doc.getElementById('gmplug-history')) return;
  const colors = doc.defaultView.getComputedStyle(panel);
  const dialog = doc.createElement('dialog');
  dialog.id = 'gmplug-history';
  dialog.setAttribute('aria-label', '更新日志');
  for (const k of ['bg','bg2','txt','dim','acc','line']) {
    const v = colors.getPropertyValue('--' + k);
    if (v) dialog.style.setProperty('--' + k, v);
  }
  const add = (parent, tag, text) => {
    const el = doc.createElement(tag);
    if (text != null) el.textContent = text;
    parent.append(el);
    return el;
  };
  add(dialog, 'style', `
    #gmplug-history{position:fixed;inset:0;margin:auto;padding:0;width:min(500px,94vw);height:80vh;height:min(660px,84dvh);max-height:90vh;border:1px solid var(--line);border-radius:16px;background:var(--bg);color:var(--txt);font:14px/1.65 system-ui;text-align:left;overflow:hidden;z-index:2147483600}
    #gmplug-history[open]{display:flex;flex-direction:column}
    #gmplug-history::backdrop{background:rgba(0,0,0,.52)}
    #gmplug-history header{display:flex;align-items:center;gap:12px;padding:8px 14px;border-bottom:1px solid var(--line);background:var(--bg2)}
    #gmplug-history button{font:inherit;color:var(--acc);background:transparent;border:0;cursor:pointer;min-height:40px;padding:0 6px}
    #gmplug-history section{overflow:auto;overscroll-behavior:contain;padding:0 18px 16px}
    #gmplug-history details{border-bottom:1px solid var(--line);padding:0;background:none}
    #gmplug-history summary{cursor:pointer;padding:15px 0;font-weight:600;font-variant-numeric:tabular-nums}
    #gmplug-history time{float:right;color:var(--dim);font-weight:400;font-size:12px}
    #gmplug-history small{color:var(--acc);margin-left:8px}
    #gmplug-history ul{margin:0 0 16px;padding-left:20px;overflow-wrap:anywhere}
    #gmplug-history li+li{margin-top:10px}
    #gmplug-history li::marker{color:var(--acc)}
  `);
  const head = add(dialog, 'header');
  const back = add(head, 'button', '‹ 返回');
  back.type = 'button';
  add(head, 'strong', '更新日志');
  const list = add(dialog, 'section');
  for (const row of GM_HISTORY) {
    const item = add(list, 'details');
    const summary = add(item, 'summary');
    if (row.date) add(summary, 'time', row.date);
    add(summary, 'span', 'v' + row.version);
    if (row.version === GM_ENGINE_VERSION) {
      item.open = true;
      add(summary, 'small', '当前版本');
    }
    const ul = add(item, 'ul');
    for (const line of row.notes) add(ul, 'li', line);
  }
  back.onclick = () => dialog.close ? dialog.close() : dialog.remove();
  dialog.addEventListener('close', () => dialog.remove(), { once:true });
  doc.documentElement.append(dialog);
  if (dialog.showModal) dialog.showModal();
  else dialog.setAttribute('open','');
}
if (typeof gmEvExpose === 'function') gmEvExpose('gmUiHistory', gmUiHistory);
