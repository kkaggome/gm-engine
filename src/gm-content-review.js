const GM_UP_MODES = {smart:'智能跟随',manual:'手动审阅',local:'完全自主'};
const GM_UP_NAMES = {events:'事件库',prompts:'提示词'};
function gmUpSettings(fold,g) {
  let count=0;
  const body=Object.entries(GM_UP_NAMES).map(([k,name])=>{
    const st=g[GM_UP_KEY]?.[k]||{};
    count+=st.pending||0;
    const off=gmUpOfficial(k,g);
    const ver=off.version;
    const source=off.source==='remote'?(off.channel==='beta'?'测试版':'正式版'):'内置';
    const note=st.last?'上次采用 '+st.last.applied+' 项，保留 '+st.last.kept+' 项。':'';
    return '<div class="mv" style="align-items:center;justify-content:space-between;flex-wrap:wrap"><strong>'+name+' · '+source+' '+ver+'</strong>'
      +'<button type="button" class="ghost" data-gm-click="gmUpOpen" data-gm-a0="'+k+'">'+GM_UP_MODES[gmUpMode(g,k)]+' · 查看</button></div>'
      +'<div class="note">'+note+(st.pending?'待审阅 '+st.pending+' 项。':'')+(st.warnings?'有 '+st.warnings+' 项提醒。':'')+'</div>';
  }).join('');
  return fold('set_updates','内容更新',count?'待审阅 '+count+' 项':'跟随方式与回退',
    body+'<button type="button" class="ghost" data-gm-click="gmContentCheck">检查内容更新</button>'
    +'<div id="gm-content-result" class="note" role="status"></div>'
    +'<div class="note">显示可供审阅的官方包版本，待定项仍用本地内容。跟随引擎更新通道，切换通道不自动降级。加载器启动时检查，完全自主暂停检查。</div>',!!count);
}

function gmUpDisplay(value) {
  if(value===undefined)return '（无）';
  if(typeof value==='string')return value||'（空）';
  if(Array.isArray(value)&&value.every(v=>typeof v==='string')) return value.join('、')||'（无）';
  return JSON.stringify(value,null,2);
}
function gmUpOpen(kind) {
  if(!gmUpOwn(GM_UP_NAMES,kind))return;
  const {doc,panel}=gmUiEnsurePanel();
  if(doc.getElementById('gmplug-review'))return;
  const g=gmGlobRead(),off=gmUpOfficial(kind,g),stamp=gmUpView(g,kind),plan=gmUpPlan(g,kind,off.data);
  const d=doc.createElement('dialog');
  d.id='gmplug-review';
  d.setAttribute('aria-label',GM_UP_NAMES[kind]+'更新');
  const cs=doc.defaultView.getComputedStyle(panel);
  for(const k of ['bg','bg2','txt','acc','line','warn']) d.style.setProperty('--'+k,cs.getPropertyValue('--'+k));
  function node(parent,tag,text) {
    const el=doc.createElement(tag);
    if(text!==undefined)el.textContent=text;
    parent.append(el);return el;
  }
  function button(parent,label,run) {
    const el=node(parent,'button',label);
    el.type='button';el.onclick=run;return el;
  }
  node(d,'style',`
    #gmplug-review{position:fixed;inset:0;margin:auto;box-sizing:border-box;padding:0;width:min(650px,96vw);height:86vh;height:min(840px,90dvh);max-height:94vh;border-radius:15px;border:1px solid var(--line);color:var(--txt);background:var(--bg);font:14px/1.6 system-ui;text-align:left;overflow:hidden;z-index:2147483600}
    #gmplug-review[open]{display:flex;flex-direction:column}
    #gmplug-review::backdrop{background:#0008}
    #gmplug-review header,#gmplug-review footer,#gmplug-review nav{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    #gmplug-review header,#gmplug-review footer{flex:none;background:var(--bg2);padding:8px 12px;justify-content:space-between}
    #gmplug-review section{padding:12px 14px;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere}
    #gmplug-review details{padding:10px 0;border:0;border-top:1px solid var(--line);background:none}
    #gmplug-review summary{cursor:pointer;font-weight:600}
    #gmplug-review p{white-space:pre-wrap;margin:8px 0 12px}
    #gmplug-review button{cursor:pointer;padding:7px 10px;min-height:38px;margin:0;border-radius:9px;background:transparent;border:1px solid var(--line);color:inherit;font:inherit}
    #gmplug-review button[aria-pressed=true],#gmplug-review footer button:last-child{border-color:var(--acc);color:var(--acc);background:color-mix(in srgb,var(--acc) 9%,transparent)}
    #gmplug-review small{color:var(--acc);font-size:13px}
    #gmplug-review aside{white-space:pre-wrap;color:var(--warn)}
  `);
  const head=node(d,'header');
  const close=()=>d.close?d.close():d.remove();
  button(head,'‹ 返回',close);
  node(head,'strong',GM_UP_NAMES[kind]+'更新');
  node(head,'small','内容 v'+off.version);
  const list=node(d,'section'),bar=node(list,'nav'),intro=node(list,'p');
  if(off.source==='remote'&&off.notes)node(list,'p',off.notes);
  const footer=node(d,'footer'),summary=node(footer,'small');
  const choices=[],toggles=[];
  let mode=plan.mode,busy=false;
  function group(parent,labels,select) {
    const buttons=Object.entries(labels).map(([k,title])=>[k,button(parent,title,()=>select(k))]);
    return key=>buttons.forEach(([k,b])=>b.setAttribute('aria-pressed',String(k===key)));
  }
  function refresh() {
    const n=choices.filter(x=>x==='official').length,m=choices.filter(x=>x==='mine').length;
    summary.textContent=n+' 采用 · '+m+' 保留 · '+(choices.length-n-m)+' 待定';
    toggles.forEach((set,i)=>set(choices[i]));
  }
  function setMode(key) {
    mode=key;setModeButtons(key);
    intro.textContent={smart:'没改过的字段随官方更新。双方都改过、官方移除或结构变化时，由你决定。',
      manual:'每次先看差异，选择后再应用。待定项留到下次。',
      local:'暂停自动更新，保留当前内容。仍可在这里手动选用官方改动。'}[key];
    plan.rows.forEach((r,i)=>choices[i]=mode==='smart'&&!r.risk&&!r.deferred?'official':'later');
    refresh();
  }
  const setModeButtons=group(bar,GM_UP_MODES,setMode);
  if(plan.state.backup) button(list,'撤销上次内容更新',()=>save(true));
  if(!plan.rows.length)node(list,'p',plan.state.base?'当前没有待采用的官方改动。':'首次保存只建立比较依据，不替换现有内容。');
  if(plan.rows.length){
    const bulk=node(list,'nav');
    button(bulk,'选中无冲突项',()=>{plan.rows.forEach((r,i)=>{if(!r.risk)choices[i]='official';});refresh();});
    button(bulk,'全部采用官方（含冲突）',()=>{choices.fill('official');refresh();});
    button(bulk,'全部待定',()=>{choices.fill('later');refresh();});
  }
  for(const warning of plan.warnings)node(list,'aside',warning);
  const sorted=plan.rows.map((r,i)=>({r,i})).sort((a,b)=>Number(b.r.risk)-Number(a.r.risk));
  for(const {r,i} of sorted){
    const details=node(list,'details');
    const title=node(details,'summary');
    const status=node(title,'small');
    node(title,'span',' '+r.label+(r.preview?' · '+r.preview:''));
    for(const [label,value] of [['当前内容',r.mine],['新版官方',r.next],['原版官方',r.old]]){
      if(label==='原版官方'&&gmUpEqual(r.old,r.mine))continue;
      node(details,'small',label);node(details,'p',gmUpDisplay(value));
    }
    const labels={mine:'保留我的',official:'采用官方',later:'待定'};
    const set=group(node(details,'nav'),labels,key=>{choices[i]=key;refresh();});
    toggles[i]=key=>{set(key);status.textContent=(r.risk?'需确认 · ':'')+labels[key];};
  }
  const error=node(list,'aside');
  async function save(undo,confirmed=false) {
    if(busy)return;
    busy=true;
    try {
      /* ★ v0.99.15（泠泠 2026-12-17）：在审阅弹窗里选「采用官方」处理冲突项，点一次「保存并应用」就落盘，
         不再弹第二道「确认采用所选的冲突项？」（被移除的自定义提示词仍保存在审阅页，用户嫌点两次繁琐）。
         只保留「撤销上次内容更新」这个不可逆操作的确认。 */
      if(!confirmed && undo) {
        const msg='恢复上次更新前的内容，并改为手动审阅？';
        const box=node(d,'section');
        list.hidden=true;footer.style.display='none';
        node(box,'p',msg);
        const cancel=()=>{box.remove();list.hidden=false;footer.style.display='';};
        button(box,'取消',cancel).focus();
        button(box,'确认',()=>{cancel();save(undo,true);});
        return;
      }
      await gmUpWrite(kind,mode,choices,stamp,undo);
      close();gmUiRenderSettingsPage();
      gmUiStatus(undo?'已撤销，改为手动审阅':'内容偏好与审阅结果已保存');
    } catch(e) {error.textContent=e.message;error.scrollIntoView({block:'nearest'});}
    finally {busy=false;}
  }
  button(footer,'保存并应用',()=>save(false));
  setMode(mode);
  d.addEventListener('close',()=>d.remove(),{once:true});
  doc.documentElement.append(d);
  if(d.showModal)d.showModal();else d.setAttribute('open','');
}
if(typeof gmEvExpose==='function')gmEvExpose('gmUpOpen',gmUpOpen);
