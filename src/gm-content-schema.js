// 内容包只包含 JSON。发布工具和运行时共用格式与引用检查。
// ★ 改动随引擎内置的提示词/事件出厂数据时必须同步提高这里的版本；否则旧 remote 缓存会遮住新版内置内容。
const GM_CONTENT_BUILTIN = {events:'1.0.5',prompts:'1.0.16'};
function gmContentVersion(v) {
  return typeof v==='string' && /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(v);
}
function gmContentCompare(a,b) {
  if(!gmContentVersion(a)||!gmContentVersion(b)) throw Error('版本号应为三段数字');
  return a.localeCompare(b,'en',{numeric:true});
}
function gmContentValidate(kind,data,template,hash) {
  const check=(v,msg)=>{if(!v)throw Error(msg);};
  const dict=v=>v&&typeof v==='object'&&!Array.isArray(v);
  const str=v=>typeof v==='string'&&v.trim();
  const unique=(xs,label)=>{
    check(Array.isArray(xs)&&xs.every(str)&&new Set(xs).size===xs.length,label+' 有空值或重复项');
  };
  const safe=x=>{
    if(x&&typeof x==='object') for(const k of Object.keys(x)){
      check(!['__proto__','prototype','constructor'].includes(k),'非法字段 '+k);
      safe(x[k]);
    }
  };
  safe(data);
  if(kind==='prompts'){
    check(data?.schema===1&&Array.isArray(data.modules)&&gmUpEqual(data.flavors,template.flavors),'提示词格式不兼容');
    check(gmUpEqual(data.modules.map(m=>m.id),template.modules.map(m=>m.id)),'模块变动需要引擎支持');
    const ids=[];
    for(const [i,m] of data.modules.entries()){
      const old=template.modules[i];
      check(m.name===old.name&&m.userOwned===old.userOwned&&gmUpEqual(m.inject,old.inject)&&Array.isArray(m.sections),'模块元数据不兼容 '+old.id);
      if(old.userOwned)check(gmUpEqual(m,old),'不能发布玩家自用模块');
      else check(m.sections.length,'模块为空 '+m.id);
      for(const s of m.sections){
        check(typeof s.title==='string'&&Array.isArray(s.segs)&&(!s.flavor||data.flavors.includes(s.flavor)),'章节无效 '+m.id);
        for(const seg of s.segs){
          ids.push(seg.id);
          check(typeof seg.text==='string'&&(!seg.flavor||data.flavors.includes(seg.flavor))&&seg.base===hash(seg.text).slice(0,12),'段落校验失败 '+seg.id);
        }
      }
    }
    unique(ids,'段落 ID');
    return;
  }
  check(kind==='events'&&dict(data?.db)&&dict(data.cfg),'事件包格式不兼容');
  const {db,cfg,categories}=data;
  unique(categories,'大类');
  check(categories.length&&Object.keys(cfg).length===Object.keys(GM_UP_CONFIG).length,'缺少池配置');
  for(const k of Object.keys(GM_UP_CONFIG))check(dict(cfg[k]),'缺少 '+GM_UP_CONFIG[k]);
  const ids=[],tags=cfg.gm_tag_db;
  const safeName=v=>str(v)&&!Object.hasOwn(Object.prototype,v);
  for(const [name,t] of Object.entries(tags))check(safeName(name)&&dict(t)&&typeof t.定义==='string'&&str(t.类型),'标签无效 '+name);
  for(const [pool,list] of Object.entries(db)){
    check(safeName(pool)&&Array.isArray(list),'事件池无效 '+pool);
    if(list.length)check(categories.includes(cfg.gm_pool_tag[pool]),'未归类 '+pool);
    unique(list.map(e=>e.t?.trim()),pool+' 正文');
    for(const e of list){
      ids.push(e.id);
      check(safeName(e.id),'无效的事件 ID '+e.id);
      check(Number.isInteger(e.cd)&&e.cd>=0,'冷却无效 '+e.id);
      if(e.land!==undefined)check(Number.isInteger(e.land)&&e.land>=1&&e.land<=20,'事件落地轮数无效 '+e.id);
      unique(e.tags??[],e.id+' 标签');
      for(const name of e.tags||[])check(gmUpOwn(tags,name),'未知标签 '+name+' · '+e.id);
    }
  }
  unique(ids,'事件 ID');
  check(ids.length,'空事件包');
  for(const [p,c] of Object.entries(cfg.gm_pool_tag))check(categories.includes(c),'未知大类 '+p+' · '+c);
  for(const [p,t] of Object.entries(cfg.gm_pool_scale))check(gmUpOwn(tags,t),'未知尺度 '+p+' · '+t);
  for(const k of ['gm_pool_land','gm_pool_quiet']) for(const [p,v] of Object.entries(cfg[k]))
    check(Number.isInteger(v)&&v>=0,'轮数无效 '+p);
  for(const k of ['gm_pool_tail','gm_pool_intro']) for(const [p,v] of Object.entries(cfg[k]))
    check(typeof v==='string','池文案无效 '+p);
  for(const [p,v] of Object.entries(cfg.gm_pool_writer))check(dict(v),'池写作无效 '+p);
}
