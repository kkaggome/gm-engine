export function makePanel(read){
 const src=n=>read('panel-r17/'+n);
 const css=src('app.css')+'\n'+src('studio.css')+'\n#stage{background:transparent} #frame{border:0;max-width:100%!important}';
 const pieces=['studio','prompts','library','dashboard','calendar','live','help','settings'].map(n=>src(n+'.js')).join('\n');
 const app=src('app.js').replace('/*__STUDIO__*/',()=> 'function createStudio(){\n'+pieces+'\n}');
 const panel='const GM_R_CSS='+JSON.stringify(css)+';\nfunction gmRMount(document,window,DATA,session){\n'+app+'\n}';
 new Function(panel);
 return panel;
}
