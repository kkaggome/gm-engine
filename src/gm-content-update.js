// 更新只比较上次官方、当前本地、本次官方。玩家数据不拿来充当旧出厂包。
const GM_UP_KEY = 'gm_official_updates';
const GM_UP_CONFIG = {
  gm_pool_tail:'池子尾部', gm_pool_land:'池子落地', gm_pool_scale:'池子尺度',
  gm_pool_quiet:'池子余韵', gm_pool_tag:'池子大标签', gm_pool_writer:'池写作',
  gm_pool_intro:'池子简介', gm_tag_db:'标签库'
};
const GM_UP_FIELDS = {t:'正文',cd:'冷却',tags:'标签',tp:'类型',act:'推进方',scale:'尺度',
  scaleTag:'尺度标签',land:'落地',sub:'子风味',note:'备注',once:'一次性'};
const gmUpCopy = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const gmUpKeys = (a,b) => Array.from(new Set([...Object.keys(a||{}),...Object.keys(b||{})]));
const gmUpOwn = (o,k) => Object.prototype.hasOwnProperty.call(o||{},k);
function gmUpEqual(a,b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a)!==Array.isArray(b)) return false;
  return gmUpKeys(a,b).every(k=>gmUpOwn(a,k)===gmUpOwn(b,k) && gmUpEqual(a[k],b[k]));
}
function gmUpPut(o,k,v) {
  if (v === undefined) delete o[k];
  else Object.defineProperty(o,k,{value:gmUpCopy(v),enumerable:true,writable:true,configurable:true});
}
function gmUpTags(v) { return [...new Set(v || [])].sort(); }
function gmUpIndex(db) {
  const map = new Map();
  for (const [pool,list] of Object.entries(db)) {
    if (!Array.isArray(list)) continue;
    for (const e of list) if (e?.id) {
      const id = String(e.id);
      map.set(id,map.has(id) ? null : {pool,e});
    }
  }
  return map;
}
function gmUpFactory() {
  const cfg = {};
  for (const [k,label] of Object.entries(GM_UP_CONFIG)) cfg[k] = GM_FACTORY_META[label] || {};
  cfg.gm_pool_intro = GM_POOL_INTRO_DEF;
  cfg.gm_tag_db = Object.fromEntries(Object.entries(TAG_SEED).filter(([,v])=>v.类型!=='尾部'));
  cfg.gm_pool_tail = Object.fromEntries(Object.entries(cfg.gm_pool_tail).map(([k,v])=>[k,gmFactoryTailText(v)]));
  return {db:EVENT_DB,cfg,categories:GM_FACTORY_META.大类列表||[]};
}
function gmUpMode(g,kind) { return g[GM_UP_KEY]?.[kind]?.mode || 'smart'; }
function gmUpPlan(g,kind,official) {
  const state = g[GM_UP_KEY]?.[kind] || {};
  const mode = gmUpMode(g,kind);
  const base = gmUpCopy(state.base || official);
  const patch = {}, rows = [], warnings = [];
  const edit = k => patch[k] ||= gmUpCopy(g[k] || (k==='gm_tag_list'?base.categories||[]:{}));
  const row = (label,old,mine,next,risk,apply,keep,preview) => {
    const key=gmUpHash([label,old,next]);
    rows.push({preview,label,old,mine,next,risk,apply,keep,key,deferred:state.deferred?.includes(key)});
  };
  if (kind === 'events') gmUpEvents(g,state,base,official,edit,row,warnings);
  else gmUpPrompts(g,state,base,official,edit,row,warnings);
  return {rows,warnings,mode,base,patch,state,official};
}

function gmUpEvents(g,state,base,official,edit,row,warnings) {
  if (!g.gm_event_db) return;
  const db = edit('gm_event_db'), local=gmUpIndex(db), before=gmUpIndex(base.db), after=gmUpIndex(official.db);
  const removedCategories=[];
  const localTags=Object.keys(g.gm_tag_db||{}).length?g.gm_tag_db:base.cfg.gm_tag_db||{};
  const tagConflict=tags=>(tags||[]).some(t=>!gmUpEqual(localTags[t],base.cfg.gm_tag_db?.[t])&&
    !gmUpEqual(localTags[t],official.cfg.gm_tag_db?.[t]));
  const missingCategory=c=>!!c&&!!official.categories&&base.categories.includes(c)&&!edit('gm_tag_list').includes(c);
  // 仅增减官方大类，玩家自建项和排序保留。已被本地池使用的大类不直接删。
  if(official.categories){
    const prior=base.categories ||= [...(typeof GM_FACTORY_META==='undefined'?official.categories:GM_FACTORY_META.大类列表||[])];
    const cats=edit('gm_tag_list');
    if(!Array.isArray(cats))throw Error('大类列表格式异常');
    for(const c of official.categories)if(!prior.includes(c)){
      const accept=()=>prior.push(c);
      if(cats.includes(c))accept();
      else row('新增大类 · '+c,undefined,undefined,c,false,()=>{cats.push(c);accept();},accept);
    }
    for(const c of [...prior])if(!official.categories.includes(c)){
      const forget=()=>prior.splice(prior.indexOf(c),1);
      if(!cats.includes(c))forget();
      else row('移除大类 · '+c,c,c,undefined,true,()=>{
        if(Object.values(g.gm_pool_tag||{}).some(name=>name===c)){
          // 池归类在后面的选择回调里变更，最终一起检查。
          removedCategories.push(c);
        }
        cats.splice(cats.indexOf(c),1);forget();
      },forget);
    }
  }
  const erased = new Set(base.erased || []);
  const foreign = new Set(base.foreign || []);
  const unsafePools = new Set();
  for (const [id,x] of before) {
    if (!local.has(id)) erased.add(id);
    else if (x && local.get(id)?.pool===x.pool && !foreign.has(id)) erased.delete(id);
  }
  for (const [id,x] of after) {
    if (!x || !before.has(id)) continue;
    const prev=before.get(id);
    if (!prev || !local.has(id)) continue;
    const here=local.get(id);
    if (!here || here.pool!==prev.pool || prev.pool!==x.pool || foreign.has(id)) {
      unsafePools.add(prev.pool);
      warnings.push('未改动 '+id+'，ID 重复、来源不明或所属池变化。');
      continue;
    }
    const title=x.pool+' · '+id;
    for (const [field,name] of Object.entries(GM_UP_FIELDS)) {
      const val=e=>field==='tags'?gmUpTags(e.tags):field==='once'?!!e.once:e[field];
      const old=val(prev.e), mine=val(here.e), next=val(x.e);
      if (gmUpEqual(old,next)) continue;
      const accept=()=>gmUpPut(prev.e,field,x.e[field]);
      if (gmUpEqual(mine,next)) { accept(); continue; }
      if (field==='t' && db[here.pool].some(e=>e!==here.e && e.t===next)) {
        warnings.push(title+' 的新版正文和池内其他事件重复，已保留。'); continue;
      }
      const onceConflict=(field==='once' && gmUpTags(prev.e.tags).includes('一次性')!==gmUpTags(here.e.tags).includes('一次性')) ||
        (field==='tags' && !!prev.e.once!==!!here.e.once && old.includes('一次性')!==next.includes('一次性'));
      row(title+' · '+name,old,mine,next,onceConflict||(field==='tags'&&tagConflict(next))||!gmUpEqual(old,mine),
        ()=>{gmUpPut(here.e,field,x.e[field]);accept();},accept,String(here.e.t||'').slice(0,32));
    }
  }
  for (const [id,x] of before) {
    if (!x || after.has(id)) continue;
    const here=local.get(id);
    const forget=()=>{base.db[x.pool]=base.db[x.pool].filter(e=>e!==x.e);};
    if (!local.has(id)) { forget();continue; }
    if (!here || here.pool!==x.pool || foreign.has(id)) {warnings.push(id+' 来源不确定，未删除。');continue;}
    row(x.pool+' · 官方移除 · '+id,x.e,here.e,undefined,true,
      ()=>{db[x.pool]=db[x.pool].filter(e=>e!==here.e);forget();erased.add(id);},
      ()=>{forget();foreign.add(id);});
  }
  const newPools=new Set();
  for (const [pool,list] of Object.entries(official.db)) {
    if (gmUpOwn(base.db,pool) || !list.length) continue;
    newPools.add(pool);
    if (gmUpOwn(db,pool) || list.some(e=>local.has(String(e.id)) || erased.has(String(e.id)) || !after.get(String(e.id)))) {
      warnings.push('新池「'+pool+'」与已有池或事件冲突，未合并。');continue;
    }
    row('新增事件池 · '+pool,undefined,undefined,list,true,()=>{
      gmUpPut(db,pool,list);gmUpPut(base.db,pool,list);
      for(const [k,values] of Object.entries(official.cfg)) if(k!=='gm_tag_db' && gmUpOwn(values,pool)){
        if(!gmUpOwn(edit(k),pool)) gmUpPut(edit(k),pool,values[pool]);
        gmUpPut(base.cfg[k],pool,values[pool]);
      }
    },()=>{gmUpPut(base.db,pool,list);for(const e of list) erased.add(String(e.id));});
  }
  for(const [id,x] of after) {
    if(!x) {warnings.push('官方事件 ID 重复 · '+id);continue;}
    if(before.has(id)||newPools.has(x.pool))continue;
    const pool=x.pool;
    if(local.has(id)||foreign.has(id)) {warnings.push('已有同 ID 事件，未合并 · '+id);continue;}
    const accept=()=>base.db[pool].push(gmUpCopy(x.e));
    if(erased.has(id)||!Array.isArray(db[pool])||!db[pool].length) {erased.add(id);accept();continue;}
    if(db[pool].some(v=>v.t===x.e.t)) {warnings.push(pool+' 已有相同正文，未重复添加。');continue;}
    row(pool+' · 新增 · '+id,undefined,undefined,x.e,tagConflict(x.e.tags),
      ()=>{db[pool].push(gmUpCopy(x.e));accept();},()=>{erased.add(id);accept();});
  }
  for(const [k,values] of Object.entries(official.cfg)) {
    const prev=base.cfg[k] ||= {};
    for(const name of gmUpKeys(prev,values)) {
      const isDynEmpty=(name==='超随机'||name==='超随机·大世界')&&Array.isArray(db[name]);
      if(k!=='gm_tag_db' && (newPools.has(name)||unsafePools.has(name)||(!db[name]?.length&&!isDynEmpty)))continue;
      const old=prev[name],next=values[name];
      if(gmUpEqual(old,next))continue;
      const target=edit(k);
      // 标签按整库读取，尚未单独保存时必须从旧版整库开始。
      if(k==='gm_tag_db'&&!Object.keys(g[k]||{}).length&&!Object.keys(target).length)
        Object.assign(target,gmUpCopy(prev));
      const mine=gmUpOwn(target,name)?target[name]:(k==='gm_pool_intro'?old:undefined);
      const accept=()=>gmUpPut(prev,name,next);
      if(gmUpEqual(mine,next)) {accept();continue;}
      const risk=next===undefined||!gmUpEqual(old,mine)||(k==='gm_pool_tag'&&missingCategory(next))
        ||(k==='gm_pool_scale'&&next&&tagConflict([next]));
      row(name+' · '+GM_UP_CONFIG[k],old,mine,next,risk,
        ()=>{gmUpPut(target,name,next);accept();},()=>{
          if(k==='gm_pool_intro' && mine!==undefined) gmUpPut(target,name,mine);
          accept();
        });
    }
  }
  // 选择回调在审阅后执行，最后再固化删除与保留记录。
  base.erased=[...erased];base.foreign=[...foreign];
  base.finish=()=>{
    if(removedCategories.length){
      const used=Object.values(edit('gm_pool_tag'));
      for(const c of removedCategories)if(used.includes(c))throw Error('仍有池子使用「'+c+'」，请先调整归类或保留该大类。');
    }
    base.erased=[...erased];base.foreign=[...foreign];delete base.finish;
  };
}

function gmUpSegments(m) {return m.sections.flatMap(s=>s.segs);}
function gmUpShape(m) {
  return m && {...m,sections:m.sections.map(s=>({...s,segs:s.segs.map(({text,base,...rest})=>rest)}))};
}
function gmUpPrompts(g,state,base,official,edit,row,warnings) {
  const u=edit('gm_prompts');
  const mine=u.segs || {};
  const seen=new Set();
  const prev=new Map(base.modules.map(m=>[m.id,m])), next=new Map(official.modules.map(m=>[m.id,m]));
  const frozen=base.frozen ||= {};
  for(const id of new Set([...prev.keys(),...next.keys()])) {
    const a=prev.get(id), b=next.get(id);
    if(a?.userOwned || b?.userOwned) continue;
    const label=(b||a).name;
    const oldSegs=a?gmUpSegments(a):[],newSegs=b?gmUpSegments(b):[];
    for(const s of oldSegs) seen.add(s.id);
    if(u.hold?.[id]) {warnings.push(label+' 已锁定，继续使用本地模块。');continue;}
    if(!gmUpEqual(gmUpShape(a),gmUpShape(b))) {
      const hash=gmRxHash(JSON.stringify(b||null));
      if(frozen[id]===hash) continue;
      const lost=oldSegs.filter(s=>!newSegs.some(n=>n.id===s.id));
      const anchors=lost.filter(s=>mine[s.id] || u.added?.some(v=>v.after===s.id));
      const text=(segs,local)=>segs.map(s=>local?[
        mine[s.id]?.text??s.text,...(u.added||[]).filter(v=>v.after===s.id).map(v=>v.text)
      ].join('\n'):s.text).join('\n');
      row(label+' · 结构变化'+(anchors.length?'（涉及自定义段落）':''),text(oldSegs),text(oldSegs,true),text(newSegs),true,()=>{
        // 保留失去挂靠点的原文与用户新增内容，不在新结构里猜位置。
        if(anchors.length) {
          u.detached ||= [];
          for(const s of anchors) {
            u.detached.push({module:label,id:s.id,text:mine[s.id]?.text??s.text,
              added:(u.added||[]).filter(v=>v.after===s.id).map(v=>v.text)});
            if(u.segs) delete u.segs[s.id];
            if(u.added) u.added=u.added.filter(v=>v.after!==s.id);
          }
        }
        if(a) base.modules.splice(base.modules.indexOf(a),1);
        if(b) base.modules.splice(official.modules.indexOf(b),0,gmUpCopy(b));
        delete frozen[id];
      },()=>{frozen[id]=hash;});
      continue;
    }
    for(const s of oldSegs) {
      const n=newSegs.find(v=>v.id===s.id);
      const patch=mine[s.id],value=patch?.text??s.text;
      const legacy=patch?.text!==undefined && patch.base!==s.base;
      if(s.text===n.text && !legacy) continue;
      const accept=()=>Object.assign(s,n);
      const save=(useOfficial)=>{
        accept();
        const change={...patch,base:n.base};
        if(useOfficial||value===n.text) delete change.text;
        else change.text=value;
        if(change.text===undefined&&!change.off) delete mine[s.id];
        else {mine[s.id]=change;u.segs=mine;}
      };
      if(value===n.text) {save(true);continue;}
      row(label+' · '+s.id,s.text,value,n.text,patch?.text!==undefined,
        ()=>save(true),()=>save(false));
    }
  }
  for(const [id,p] of Object.entries(mine)) if(!seen.has(id)&&p.text!==undefined)
    warnings.push('保留的旧段落 '+id+'\n'+p.text);
  for(const v of u.added||[]) if(!seen.has(v.after)) warnings.push('保留的新增段落 '+v.after+'\n'+v.text);
  for(const v of u.detached||[]) warnings.push('已存档 · '+v.module+' · '+v.id+'\n'+[v.text,...v.added].join('\n'));
}

function gmUpBuiltin(kind) {return kind==='events'?gmUpFactory():GM_PROMPTS_FACTORY;}
// 官方内容的生效源：只有确实比内置更新时才用远端缓存。旧 remote 不能盖住随引擎升级的内置内容。
function gmUpOfficial(kind,g) {
  const state=(g||gmGlobRead())?.[GM_UP_KEY]?.[kind];
  const remote=state?.remote;
  const builtinVer=GM_CONTENT_BUILTIN[kind];
  if(remote?.data && gmContentVersion(remote.version) && gmContentCompare(remote.version,builtinVer)>0)
    return {version:remote.version,data:remote.data,source:'remote',channel:remote.channel,notes:remote.notes};
  return {version:builtinVer,data:gmUpBuiltin(kind),source:'builtin'};
}
function gmUpCurrentVersion(kind,g) {return gmUpOfficial(kind,g).version;}
function gmUpBundle(kind,g) {return gmUpOfficial(kind,g).data;}
function gmUpHash(value) {return gmRxHash(JSON.stringify(value) || 'undefined');}
function gmUpView(g,kind) {
  const input = kind==='events' ? ['gm_event_db','gm_tag_list',...Object.keys(GM_UP_CONFIG)] : ['gm_prompts'];
  return gmUpHash([g[GM_UP_KEY]?.[kind],...input.map(k=>g[k])]);
}
function gmUpApply(g,kind,plan,choices,mode) {
  const {patch,base,state,rows,warnings}=plan;
  let pending=0,applied=0,kept=0;
  const deferred=[];
  rows.forEach((r,i)=>{
    const choice=choices?.[i] || (mode==='smart'&&!r.risk&&!r.deferred?'official':'later');
    if(choice==='official') {r.apply();applied++;}
    else if(choice==='mine') {r.keep();kept++;}
    else {pending++;if(choices?.[i]==='later'||r.deferred)deferred.push(r.key);}
  });
  base.finish?.();
  if(kind==='events' && plan.official.categories && patch.gm_event_db) {
    const before=gmUpIndex(g.gm_event_db), defs=patch.gm_tag_db||g.gm_tag_db||base.cfg.gm_tag_db;
    const removed=t=>gmUpOwn(g.gm_tag_db||state.base?.cfg?.gm_tag_db,t)&&!gmUpOwn(defs,t);
    for(const list of Object.values(patch.gm_event_db))for(const e of list){
      const prev=before.get(String(e.id))?.e;
      for(const t of e.tags||[])if(removed(t)||(!prev?.tags?.includes(t)&&!gmUpOwn(defs,t)))
        throw Error('请保留或采用「'+e.id+'」需要的标签「'+t+'」');
    }
    for(const [pool,t] of Object.entries(patch.gm_pool_scale||g.gm_pool_scale||{}))
      if(t&&(removed(t)||(g.gm_pool_scale?.[pool]!==t&&!gmUpOwn(defs,t))))throw Error('请保留或采用「'+pool+'」需要的尺度「'+t+'」');
  }
  if(kind==='events' && plan.official.categories && patch.gm_pool_tag) {
    for(const [pool,category] of Object.entries(patch.gm_pool_tag)){
      if(g.gm_pool_tag?.[pool]!==category&&!patch.gm_tag_list.includes(category))
        throw Error('请同时采用「'+pool+'」所需的大类「'+category+'」');
    }
  }
  const changed={},before={},after={};
  for(const [k,val] of Object.entries(patch)) {
    if(gmUpEqual(val,g[k]||(k==='gm_tag_list'?state.base?.categories||[]:{})))continue;
    if(kind==='events' && k==='gm_tag_db' && !Object.keys(g[k]||{}).length &&
      gmUpEqual(val,state.base?.cfg?.gm_tag_db))continue;
    changed[k]=val;
    before[k]=gmUpOwn(g,k)?g[k]:null;
    after[k]=gmUpHash(val);
  }
  const next={...state,mode,base,deferred,pending,warnings:warnings.length,version:GM_ENGINE_VERSION};
  if(applied||kept) {
    if(kind==='prompts' && !after.gm_prompts)after.gm_prompts=gmUpHash(g.gm_prompts);
    next.backup={before,after,base:state.base||gmUpBundle(kind,g),version:state.version||GM_ENGINE_VERSION};
    next.last={applied,kept};
  }
  return {...changed,[GM_UP_KEY]:{...g[GM_UP_KEY],[kind]:next}};
}
function gmUpUndo(g,kind) {
  const state=g[GM_UP_KEY]?.[kind], backup=state?.backup;
  if(!backup) throw Error('没有可撤销的记录。');
  for(const [k,hash] of Object.entries(backup.after)) if(gmUpHash(g[k])!==hash)
    throw Error('更新后又有编辑，为保留你的改动，未执行撤销。');
  const out={...g};
  for(const [k,v] of Object.entries(backup.before)) {
    if(v===null)delete out[k];else out[k]=v;
  }
  const restored={mode:'manual',base:backup.base,version:backup.version,...(state.remote?{remote:state.remote}:{})};
  out[GM_UP_KEY]={...g[GM_UP_KEY],[kind]:restored};
  if(state.remote)restored.pending=gmUpPlan(out,kind,state.remote.data).rows.length;
  return out;
}

// 使用与提示词编辑相同的队列。提交时重新核对审阅的版本，避免覆盖另一台设备刚保存的内容。
function gmUpWrite(kind,mode,choices,stamp,undo=false,download=null) {
  const task=gmPrQueue.then(async()=>{
    const g=gmGlobRead()||{};
    if(g[GM_UP_KEY]?.[kind]?.version?.localeCompare(GM_ENGINE_VERSION,'en',{numeric:true})>0)
      throw Error('内容来自更高版本，请切回新版引擎再审阅。');
    const expected=gmUpView(g,kind);
    if(stamp && stamp!==expected)throw Error('内容已变化，请重新打开审阅。');
    const state=g[GM_UP_KEY]?.[kind]||{};
    if(download){
      if(gmUiLoaderChannel()!==download.channel||state.mode==='local')throw Error('通道或更新偏好已变化，请重新检查');
      if(download && gmContentCompare(download.version,gmUpCurrentVersion(kind,g))<=0)return;
      mode=state.mode||'smart';
    }
    const incoming=download?.data||gmUpBundle(kind,g);
    const source=download&&!state.base?{...g,[GM_UP_KEY]:{...g[GM_UP_KEY],[kind]:{...state,base:gmUpBuiltin(kind)}}}:g;
    const plan=gmUpPlan(source,kind,incoming);
    const patch=undo?null:gmUpApply(g,kind,plan,choices,mode);
    if(download)patch[GM_UP_KEY][kind].remote=download;
    const update=v=>{
      if(gmUpView(v,kind)!==expected)throw Error('内容已变化，请重新打开审阅。');
      if(download&&(v.gm_loader?.channel||'stable')!==download.channel)throw Error('通道已变化，请重新检查');
      if(undo)return gmUpUndo(v,kind);
      return {...v,...patch,[GM_UP_KEY]:{...v[GM_UP_KEY],[kind]:patch[GM_UP_KEY][kind]}};
    };
    const result=undo?gmUpUndo(g,kind):{...g,...patch};
    if(gmUpEqual(result,g))return;
    await updateVariablesWith(update,GLOB);
    if(kind==='prompts' && result.gm_prompts?.on && (undo || patch.gm_prompts || !gmUpEqual(plan.state.base||GM_PROMPTS_FACTORY,plan.base))) {
      try {await gmPrSync(result.gm_prompts);}
      catch(e) {
        const written=gmUpView(result,kind);
        await updateVariablesWith(v=>{
          if(gmUpView(v,kind)!==written)throw Error('同步异常且已有新编辑，请核对自动世界书。');
          const out={...v,[GM_UP_KEY]:{...v[GM_UP_KEY]}};
          if(g[GM_UP_KEY]?.prompts)out[GM_UP_KEY].prompts=g[GM_UP_KEY].prompts;
          else delete out[GM_UP_KEY].prompts;
          out.gm_prompts=g.gm_prompts;
          return out;
        },GLOB);
        await gmPrSync(g.gm_prompts);
        throw e;
      }
    }
  });
  gmPrQueue=task.catch(()=>{});
  return task;
}
let gmUpStarted = new Set();
async function gmUpBoot(kind) {
  if(typeof updateVariablesWith!=='function'||gmUpStarted.has(kind))return;
  const g=gmGlobRead()||{};
  if(kind==='events'&&!g.gm_event_db)return;
  if(kind==='prompts'&&!g.gm_prompts&&!g[GM_UP_KEY]?.prompts)return;
  gmUpStarted.add(kind);
  const state=g[GM_UP_KEY]?.[kind];
  if(state?.mode==='local'||state?.version?.localeCompare(GM_ENGINE_VERSION,'en',{numeric:true})>0)return;
  if(state?.base && state.version===GM_ENGINE_VERSION && !state.pending && !state.warnings)return;
  try {
    await gmUpWrite(kind,state?.mode||'smart');
  } catch(e) {
    gmUpStarted.delete(kind);
    console.warn('[GM引擎] 内容更新未完成',e);
    if(typeof toastr!=='undefined')toastr.warning('内容更新未完成，请在设置里重新审阅。');
  }
}
