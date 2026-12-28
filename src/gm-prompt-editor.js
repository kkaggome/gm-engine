// 用 DOM 文本节点呈现用户输入和官方正文，保留换行、宏及标签。
function gmPrEditSegment(u, seg, change) {
  u.segs = { ...u.segs };
  const old = u.segs[seg.id] || {};
  const next = { ...old, ...change };
  if (next.text === seg.text || change.restore) delete next.text;
  if (!next.off) delete next.off;
  delete next.restore;
  if (!next.off && next.text === undefined) delete u.segs[seg.id];
  else u.segs[seg.id] = { ...next, base: change.restore || change.text !== undefined ? seg.base : old.base ?? seg.base };
}

function gmPrOpen() {
  const { doc: d } = gmUiEnsurePanel();
  if (d.getElementById('gmplug-pr')) return;
  const root = d.createElement('div');
  root.id = 'gmplug-pr';
  root.dataset.theme = gmUiThemeName();
  d.body.append(root);
  const f = gmPrFactory();
  const w = d.defaultView;
  const vp = w.visualViewport;
  let moduleId = '', preview = false, editing = false, busy = false;
  const scroll = new Map();
  const node = (parent, tag, text, cls) => {
    const el = d.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  };
  const button = (p, label, fn, on) => {
    const b = node(p, 'button', label);
    b.type = 'button';
    if (on !== undefined) b.setAttribute('aria-pressed', String(on));
    b.onclick = async () => {
      if (busy) return;
      busy = true;
      try { await fn(); } finally { busy = false; }
    };
    return b;
  };
  node(root, 'style', `
    #gmplug-pr{position:fixed;z-index:2147483200;left:0;width:100%;background:var(--bg,#151720);color:var(--txt,#eee);font:15px/1.6 system-ui;display:flex;flex-direction:column;align-items:center;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
    #gmplug-pr,#gmplug-pr *{box-sizing:border-box}
    #gmplug-pr>div{width:min(100%,760px);padding:10px 14px}
    #gmplug-pr .pr-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #gmplug-pr .pr-fill{flex:1;min-width:0}
    #gmplug-pr .pr-list{overflow:auto;overscroll-behavior:contain;min-height:0;flex:1}
    #gmplug-pr .pr-block{background:var(--bg2,#222531);border:1px solid var(--line,#444);border-radius:12px;padding:12px;margin:10px 0}
    #gmplug-pr button{font:inherit;color:inherit;min-height:42px;background:transparent;border:1px solid var(--line,#555);padding:6px 11px;border-radius:10px;cursor:pointer}
    #gmplug-pr button[aria-pressed=true],#gmplug-pr button:hover{border-color:var(--acc,#b7bdff);color:var(--acc,#b7bdff)}
    #gmplug-pr .pr-text{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0;user-select:text}
    #gmplug-pr .pr-note{font-size:13px;color:var(--txt2,#cbd0d8)}
    #gmplug-pr .pr-alert{color:#e66f59;font-weight:bold}
    #gmplug-pr textarea{width:min(96%,740px);flex:1;min-height:0;resize:none;background:var(--bg2,#222531);color:inherit;font:16px/1.7 system-ui;border:1px solid var(--line,#555);border-radius:12px;padding:14px;margin:0}
    #gmplug-pr .pr-diff{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px}
  `);
  const top = node(root,'div',undefined,'pr-row');
  const list = node(root,'div',undefined,'pr-list');
  const fit = () => {
    root.style.top = (vp?.offsetTop || 0) + 'px';
    root.style.height = (vp?.height || w.innerHeight) + 'px';
  };
  const close = () => {
    vp?.removeEventListener('resize',fit);
    vp?.removeEventListener('scroll',fit);
    w.removeEventListener('resize',fit);
    window.removeEventListener('pagehide',close);
    root.remove();
  };
  vp?.addEventListener('resize',fit);
  vp?.addEventListener('scroll',fit);
  w.addEventListener('resize',fit);
  window.addEventListener('pagehide',close);
  fit();
  function remember() { if (!editing) scroll.set(preview ? 'preview' : moduleId,list.scrollTop); }
  async function change(action, value) {
    remember();
    if (await gmPrRun(action,value)) render();
  }
  function edit(title, initial, save, allowBlank = false) {
    remember();
    editing = true;
    top.replaceChildren();
    list.hidden = true;
    node(top,'strong',title,'pr-fill');
    const area = node(root,'textarea');
    area.setAttribute('aria-label',title);
    area.value = initial;
    const bar = node(root,'div',undefined,'pr-row');
    const size = node(bar,'span','','pr-fill pr-note');
    area.oninput = () => { size.textContent = area.value.length + ' 字'; };
    area.oninput();
    button(bar,'取消',render);
    button(bar,'保存',async () => {
      const value = area.value;
      if (!allowBlank && !value.trim()) { size.textContent = '正文不能为空'; return; }
      if (await gmPrRun('edit',u => save(u,value))) render();
    },true);
    area.focus();
  }
  function render() {
    editing = false;
    while (root.lastChild !== list) root.lastChild.remove();
    list.hidden = false;
    list.replaceChildren();
    top.replaceChildren();
    const u = gmPrRead();
    const flavor = u.flavor || f.flavors[0];
    const conflicts = new Set(gmPrConflicts(f,u));
    const mod = f.modules.find(m=>m.id===moduleId);
    button(top,'← 返回',() => {
      if (!mod && !preview) { close(); gmUiRenderSettingsPage(); return; }
      remember(); moduleId=''; preview=false; render();
    });
    node(top,'strong',preview ? '发送内容预览' : mod?.name || '提示词','pr-fill');
    if (!preview && !mod) button(top,'预览',()=>{remember(); preview=true; render();});
    const flavors = node(list,'div',undefined,'pr-row');
    for (const key of f.flavors) button(flavors,key,()=>change('flavor',key),key===flavor);
    node(list,'div',!u.flavor ? '当前试看首个口味，点选后保存口味。' : u.on ? '修改后自动同步到全局世界书。' : '总开关已关，可先编辑，开启后生效。','pr-note');
    if (preview) {
      const items = gmPrAssemble(f,u,flavor).filter(m=>gmPrModuleEnabled(m.moduleId));
      if (!items.length) node(list,'div','没有启用的正文。','pr-block');
      for (const m of items) {
        const box = node(list,'div',undefined,'pr-block');
        const where = m.inject.pos==='depth' ? '深度 '+m.inject.depth : '角色定义前';
        node(box,'strong',m.name+' · '+where);
        node(box,'div',m.text,'pr-text');
      }
    } else if (!mod) {
      const sizes = new Map(gmPrAssemble(f,{...u,mods:{}},flavor).map(m=>[m.moduleId,m.text.length]));
      for (const m of f.modules) {
        const box=node(list,'div',undefined,'pr-block');
        const row=node(box,'div',undefined,'pr-row');
        const off=!!u.mods?.[m.id]?.off;
        button(row,m.name+' · '+(sizes.get(m.id)||0)+' 字',()=>{remember();moduleId=m.id;render();}).className='pr-fill';
        button(row,off?'已关':'已开',()=>change('mod',m.id),!off);
        if (!m.userOwned) button(row,u.hold?.[m.id]?'恢复跟随':'锁定本模块',()=>change('edit',v=>{
          v.hold={...v.hold,[m.id]:!v.hold?.[m.id]};
        }),!!u.hold?.[m.id]);
        if (m.sections.some(s=>(!s.flavor||s.flavor===flavor)&&s.segs.some(g=>conflicts.has(g.id)))) node(box,'div','官方有新版','pr-alert');
      }
    } else if (mod.id==='mine') {
      node(list,'div',u.mine||'留空时不生成世界书条目。','pr-text');
      button(list,'编辑我的需求',()=>edit(mod.name,u.mine||'',(v,t)=>{v.mine=t;},true));
      if (mod.example) button(list,'填入范例',()=>edit(mod.name,mod.example,(v,t)=>{v.mine=t;},true));
    } else {
      for (const section of mod.sections) {
        if (section.flavor && section.flavor!==flavor) continue;
        if (section.title) node(list,'strong',section.title,'pr-text');
        for (const seg of section.segs) {
          if (seg.flavor && seg.flavor!==flavor) continue;
          const patch=u.segs?.[seg.id]||{};
          const box=node(list,'div',undefined,'pr-block');
          const shared=!section.flavor&&!seg.flavor;
          const status=patch.off?'已关掉':patch.text!==undefined?'我改过':'官方原文';
          node(box,'div',status+(shared?' · 两口味共用':' · '+flavor),'pr-note');
          const body=node(box,'div',patch.text??seg.text,'pr-text');
          if (patch.off) body.style.opacity='.55';
          const row=node(box,'div',undefined,'pr-row');
          const update=delta=>change('edit',v=>gmPrEditSegment(v,seg,delta));
          const start=()=>edit(shared?'编辑共用段落':mod.name,patch.text??seg.text,(v,t)=>gmPrEditSegment(v,seg,{text:t}));
          button(row,'编辑',start);
          button(row,patch.off?'开启':'关闭',()=>update({off:!patch.off}));
          button(row,'＋ 新增',()=>edit('在此段后新增','',(v,t)=>{
            v.added=[...(v.added||[]),{id:'u_'+Date.now(),after:seg.id,text:t}];
          }));
          if (patch.text!==undefined || conflicts.has(seg.id)) {
            const diff=node(box,'div',undefined,'pr-diff');
            diff.hidden=true;
            diff.style.display='none';
            button(row,conflicts.has(seg.id)?'官方有新版':'看差异',()=>{
              diff.hidden=!diff.hidden;
              diff.style.display=diff.hidden?'none':'grid';
            }).className=conflicts.has(seg.id)?'pr-alert':'';
            node(diff,'div','我的版本\n'+(patch.text??seg.text),'pr-text');
            node(diff,'div','官方版本\n'+seg.text,'pr-text');
            button(row,'恢复官方',async()=>{if(await gmDlgConfirm('恢复后会清除你对这一段的修改。')) await update({restore:true});});
          }
          for (const a of u.added||[]) if (a.after===seg.id) {
            const extra=node(list,'div',undefined,'pr-block');
            node(extra,'div','我的新增段落'+(shared?' · 两口味共用':''),'pr-note');
            node(extra,'div',a.text,'pr-text');
            button(extra,'编辑',()=>edit('编辑新增段落',a.text,(v,t)=>{v.added=v.added.map(x=>x.id===a.id?{...x,text:t}:x);}));
            button(extra,'删除',async()=>{if(await gmDlgConfirm('删除这段新增内容？')) await change('edit',v=>{v.added=v.added.filter(x=>x.id!==a.id);});});
          }
        }
      }
    }
    list.scrollTop=scroll.get(preview?'preview':moduleId)||0;
  }
  render();
}
if (typeof gmEvExpose==='function') gmEvExpose('gmPrOpen',gmPrOpen);
