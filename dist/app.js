"use strict";

const root=document.querySelector("#app");
const modal=document.querySelector("#dialog");
const notice=document.querySelector("#toast");
const wallpaper=document.querySelector("#wallpaper");
let state=loadState(), day=wallClock().date, view="home", activeVenue=null, drawn=null;
let filter="all", cart={}, orderOpen=false, dinnerType="正餐", mealsLeft=2, variation=0;
let settingsTab="targets", chartRange="week", chartMetric="kcal", month=day.slice(0,7), quickTab="known";
let lastRemoved=null, toastTimer, lastFocus=null;
let stagedSides=new Map();
let libraryTab="foods";
let libraryQuery="";
let backupToImport=null, backupStamp=0;
const offlineMode=!localDatabase.enabled||localDatabase.offline;
const glyphs={
  brand:"M3 5v5a3 3 0 0 0 6 0V5M6 5v16M19 4c-3 2-5 5-5 9h5m0-9v17",
  home:"m3 10 9-7 9 7v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19Z M9 20v-5h6v5",
  map:"M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  foods:"M3 9h18l-2 10H5ZM7 9l4-6m6 6-4-6M9 12v4m6-4v4",
  trend:"M4 4v16h16M7 15l4-4 3 2 5-6",
  calendar:"M3 7h18v13H3zM3 10h18M8 4v5m8-5v5M8 14h1m3 0h1m3 0h1",
  gear:"M9 3h6l.6 2.5 2 1 2.5-.7 2.1 3.7-1.8 1.8v2.3l1.6 1.8-2.1 3.7-2.5-.7-2 1-.6 2.6h-6l-.6-2.6-2-1-2.5.7-2.1-3.7 1.6-1.8v-2.2L1.9 9.6 4 5.9l2.5.7 2-1ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  sync:"M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5",
  plus:"M12 5v14M5 12h14", minus:"M5 12h14", close:"m6 6 12 12M18 6 6 18",
  clock:"M12 7v5l3 2m5  -2a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  wallet:"M3 6h17v13H3zM3 6l14-3v3M20 10h-5v5h5",
  log:"M7 4h12v17H5V4Zm2 5h6m-6 4h6m-6 4h4",
  shuffle:"M3 6h3c4 0 7 12 11 12h4m-4-4 4 4-4 4M3 18h3c1.3 0 2.6-1.3 3.6-3m4.8-6C15.3 7 16.3 6 17 6h4m-4-4 4 4-4 4",
  prev:"m15 6-6 6 6 6", next:"m9 6 6 6-6 6", down:"m6 9 6 6 6-6", scale:"M5 4h14l2 16H3Zm4 5a3 3 0 0 1 6 0m-3 0 2-2",
  prevYear:"m11 6-6 6 6 6m8-12-6 6 6 6", nextYear:"m5 6 6 6-6 6m8-12 6 6-6 6", training:"M8 8v8m8-8v8M3 9v6m18-6v6M3 12h5m8 0h5m-13 0h8",
  search:"M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 4 6 6",
  bowl:"M3 11h18a9 8 0 0 1-18 0ZM8 4c1 1-1 2 0 4m4-5c1 1-1 3 0 5m4-4c1 1-1 2 0 4",
  edit:"m14 6 4 4m-12 9 1-5L16 5l4 4-9 9Zm0 0h15"
};
const icon=(key,size="")=>'<svg class="icon '+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+glyphs[key]+'"/></svg>';
const esc=value=>String(value??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const nfmt=value=>Number.isFinite(value)?round(value).toLocaleString("zh-CN"):"—";
const cash=value=>has(value)?"¥"+Number(value).toLocaleString("zh-CN",{maximumFractionDigits:2}):"待补";
const attrs=(action, arg)=>'data-act="'+action+'"'+(arg!==undefined?' data-arg="'+esc(arg)+'"':"");
function btn(label,action,arg,klass="btn",sym) {return '<button type="button" class="'+klass+'" '+attrs(action,arg)+'>'+(sym?icon(sym,"tiny"):"")+esc(label)+"</button>";}
function iconBtn(label,key,action,arg) {return '<button type="button" class="icon-btn" aria-label="'+esc(label)+'" title="'+esc(label)+'" '+attrs(action,arg)+'>'+icon(key)+'</button>';}
function segment(items,value,act,wrap=false) {return '<div class="seg '+(wrap?"wrap":"")+'">'+items.map(([k,title])=>'<button type="button" aria-pressed="'+(String(value)===String(k))+'" '+attrs(act,k)+'>'+esc(title)+'</button>').join("")+'</div>';}
const byFood=id=>state.foods.find(f=>f.id===id);
const byVenue=id=>state.venues.find(v=>v.id===id);
const byCat=id=>state.categories.find(c=>c.id===id);
const entryBy=id=>state.entries.find(e=>e.id===id);
const done=()=>{markUpdated(state);if(!writeState(state)&&!localDatabase.enabled)toast("存储空间不足，本页暂时保留这次修改");localDatabase.store(state);};
function toast(message,canUndo=false){
  clearTimeout(toastTimer);notice.innerHTML='<span>'+esc(message)+'</span>'+(canUndo?btn("撤销","undo",undefined,""):"");notice.classList.add("on");
  toastTimer=setTimeout(()=>notice.classList.remove("on"),5200);
}
function go(next){
  view=next;if(next==="venues"){drawn=null;activeVenue=null;}
  if(next==="foods"||next==="venues") filter="all";
  if(modal.open) modal.close();
  render(); window.scrollTo(0,0);
}
function showDay(next){day=next;month=day.slice(0,7);go("home");}
function dialog(title,content,focus=true){
  if(!modal.open)lastFocus=document.activeElement;
  modal.innerHTML='<div class="dialog-head"><h2 id="dialog-title">'+esc(title)+'</h2>'+iconBtn("关闭","close","close")+'</div><div class="dialog-body">'+content+'</div>';
  modal.setAttribute("aria-labelledby","dialog-title");
  if(!modal.open) modal.showModal();
  if(focus) modal.querySelector("[autofocus]")?.focus();
}
modal.addEventListener("close",()=>{if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});if(localDatabase.blocked())render();});
modal.addEventListener("click",event=>{if(event.target===modal)modal.close();});
function formAction(label="保存",left="") {return '<div class="form-actions">'+left+'<button type="submit" class="btn primary">'+esc(label)+'</button></div>';}
const field=(name,label,type="text",value="",extra="",wide=false)=>'<label class="field '+(wide?"wide":"")+'">'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
function priceField(name,label,value){
  return '<div class="field"><label for="price-control-'+name+'">'+esc(label)+'</label><div class="price-control">'+
    iconBtn("减 0.10 元","minus","priceDown",name)+'<input id="price-control-'+name+'" name="'+name+'" type="number" min="0" step="any" inputmode="decimal" data-price value="'+esc(value??"")+'">'+
    iconBtn("加 0.10 元","plus","priceUp",name)+'</div></div>';
}
const select=(name,label,opts,value)=>'<label class="field">'+esc(label)+'<select name="'+name+'">'+opts.map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===String(value)?"selected":"")+'>'+esc(v)+'</option>').join("")+'</select></label>';
const textField=(name,label,value)=>'<label class="field wide">'+esc(label)+'<textarea name="'+name+'">'+esc(value)+'</textarea></label>';
const imgURI=food=>food.image || (food.photo?"assets/"+food.photo+".webp":"");
function picture(food,klass="food-image"){
  const src=imgURI(food);
  return src?'<img class="'+klass+'" src="'+esc(src)+'" alt="" loading="lazy">':'<div class="'+klass+' placeholder">'+icon(food.category==="supp"?"plus":"bowl")+'</div>';
}
const SHORT_METRIC={c:"碳",p:"蛋",f:"脂"};
function kpi(key,used,aim,missingCount,proposed=null){
  const [label,unit]=METRICS[key], shown=SHORT_METRIC[key]||label, max=key==="kcal"?aim.high:aim[key];
  const low=key==="kcal"?aim.low:max, here=proposed??used, center=aim[key];
  const ratio=v=>Math.min(100,Math.max(0,max>0?100*v/max:0));
  const width=v=>missingCount?"calc("+v+"% - "+round(v*.08,3)+"px)":v+"%";
  const solid=ratio(used), draft=proposed===null?0:Math.max(0,ratio(proposed)-solid);
  const doneText=here>max+.5?"超出 "+nfmt(here-max)+" "+unit:here>=low-.5?(low<max?"范围内":"已达目标"):"余 "+nfmt((low<max?low:max)-here)+" "+unit;
  const goalText=low!==max?nfmt(low)+"–"+nfmt(max):nfmt(center);
  return '<div class="progress-card '+(key==="kcal"?"energy":"")+'" style="--tone:'+PALETTE[key]+'"><div class="progress-head"><span><i class="dot"></i>'+shown+'</span><strong class="num">'+nfmt(here)+'<small> / '+goalText+' '+unit+'</small></strong></div><div class="bar" aria-label="'+esc(label+" "+nfmt(here)+" "+unit+"，"+doneText)+'"><span class="fill" style="width:'+width(solid)+'"></span>'+(draft?'<span class="projection" style="width:'+width(draft)+'"></span>':"")+(missingCount?'<span class="unknown" title="'+missingCount+' 项待补"></span>':"")+'</div><div class="progress-meta"><span>'+doneText+'</span>'+(missingCount?'<span>有待补项</span>':"")+'</div></div>';
}
const pageNames={home:"今日记录",venues:"去哪吃",menu:"配餐",foods:"食物库",trends:"日历与趋势",settings:"设置"};
const navItems=[["home","今天","home"],["venues","吃一顿","map"],["foods","食物库","foods"],["trends","趋势","trend"]];
function nav(mobile=false){
  return '<nav class="'+(mobile?"mobile-nav":"nav")+'" aria-label="主导航">'+navItems.map(([k,label,sym])=>'<button type="button" class="'+((view===k||view==="menu"&&k==="venues")?"active":"")+'" '+attrs("nav",k)+'>'+icon(sym)+esc(label)+'</button>').join("")+(mobile?"":'<button class="'+(view==="settings"?"active":"")+'" '+attrs("nav","settings")+'>'+icon("gear")+'设置</button>')+'</nav>';
}
function syncBanner(){
  return !offlineMode&&localDatabase.blocked()?'<div class="soft-box sync-banner"><span>同步已暂停：另一台设备更新了数据库，本机还有未写入的修改。</span>'+btn("选择保留哪一份","conflict",undefined,"btn soft")+'</div>':"";
}
function header(){
  return '<header class="top"><div><h1>'+(view==="home"?'<button class="date-title" '+attrs("nav","trends")+'>'+labelDate(day)+'</button>':view==="menu"?esc(byVenue(activeVenue)?.name||"配餐"):pageNames[view])+'</h1><p class="subtitle">'+(view==="home"?weekday(day)+" · "+GOALS[profile(state,day).goal]+" · 基准 "+profile(state,day).weight+" kg":view==="menu"?"选菜后预览这餐对今日进度的影响":view==="trends"?labelDate(day)+" · "+weekday(day):"")+'</p></div><div class="top-actions">'+(view==="menu"?btn("换场所","nav","venues","btn ghost"):"")+(offlineMode?"":iconBtn(localDatabase.enabled?"立即同步":"设备同步","sync","syncNow"))+iconBtn("打开月历","calendar","calendar")+iconBtn("设置","gear","nav","settings")+'</div></header>';
}
function appearance(){
  const saved=state.appearance;
  return {theme:saved?.theme==="night"?"night":"light",background:saved?.background||""};
}
function renderAppearance(){
  const {theme,background}=appearance();
  document.documentElement.dataset.theme=theme;
  document.querySelector('meta[name="theme-color"]').setAttribute("content",theme==="night"?"#121824":"#f0f3f8");
  const photo=wallpaper.querySelector("img");
  if(background){
    if(photo.getAttribute("src")!==background)photo.setAttribute("src",background);
  }else if(photo.hasAttribute("src"))photo.removeAttribute("src");
  wallpaper.hidden=!background;
}
function saveAppearance(next,message){
  const previous=state.appearance;
  state.appearance=next;
  markUpdated(state);
  if(!writeState(state)){
    state.appearance=previous;
    toast("浏览器存储空间不足，外观设置未保存");
    return;
  }
  localDatabase.store(state);
  render();
  if(message)toast(message);
}
function render(){
  renderAppearance();
  const scroll = document.querySelector(".order")?.scrollTop;
  const content={home,venues,menu,foods:foodLibrary,trends,settings}[view]();
  root.innerHTML='<div class="layout"><aside class="rail"><div class="brand"><div class="mark">'+icon("brand")+'</div><div class="brand-label">饮食记录</div></div>'+nav()+'</aside><main class="frame '+(view==="menu"?"menu-frame":"")+'">'+syncBanner()+header()+content+'</main>'+nav(true)+'</div>';
  if(scroll) document.querySelector(".order")?.scrollTo(0,scroll);
}
function home(){
  const d=daily(state,day), aim=targets(state,day), logs=dayEntries(state,day,true);
  const later=aim.low===aim.high?nfmt(aim.kcal):nfmt(aim.low)+"–"+nfmt(aim.high);
  const progress=NAMES.slice(1).map(k=>kpi(k,d.n[k],aim,d.pending[k])).join("");
  const needsAudit=aim.mode==="macro"&&d.n.kcal>aim.high+.5&&NAMES.slice(1).every(k=>d.n[k]<aim[k]-.5);
  return '<div class="columns"><div class="stack"><section class="card hero" aria-label="摄入进度"><div class="training-toggle">'+segment([[0,"休息日"],[1,"训练日"]],state.days[day]?.training?1:0,"training")+'</div><div class="cal-main"><strong class="num">'+nfmt(d.n.kcal)+'</strong><span> / '+later+' kcal</span></div>'+kpi("kcal",d.n.kcal,aim,d.pending.kcal)+(aim.mode==="macro"?'<div class="nutr-grid">'+progress+'</div>':"")+
  (needsAudit?'<div class="subline soft-box">热量已超出，三项营养仍低于目标。'+btn("核对热量","auditEnergy",undefined,"btn soft")+'</div>':"")+
  '<div class="subline">'+btn((has(d.weight)?d.weight+" kg":"记录体重"),"weight",undefined,"btn soft","scale")+(d.pendingEntries?btn("待补营养 "+d.pendingEntries+" 项","pending",undefined,"pill pending"):"")+(aim.bonus?'<span class="status">训练日 +'+nfmt(aim.bonus)+' kcal</span>':"")+(aim.mode==="macro"&&!needsAudit?btn("核对热量","auditEnergy",undefined,"btn ghost"):"")+'</div></section>'+
  '<div class="actions">'+homeAction("吃一口","quick",undefined,"plus")+homeAction("吃一顿","nav","venues","bowl")+homeAction("吃什么","chooseMeal","正餐","shuffle")+homeAction("训练餐","trainingMeals",undefined,"training")+'</div>'+
  '<div class="wallet"><span>'+icon("wallet","tiny")+'当日餐费'+(d.pendingCost?'<small>· '+d.pendingCost+' 项待补</small>':"")+'</span><strong class="price">'+cash(d.cost)+'</strong></div></div>'+
  '<section class="card"><div class="panel-head compact"><h2>餐食记录</h2><span class="small">'+logs.length+' 笔</span></div><div class="list">'+(logs.length?logs.map(logRow).join(""):'<p class="empty">这一天还没有餐食记录。</p>')+'</div></section></div>'+
  '<section class="card chart-card"><div class="panel-head compact"><div><h2>最近 7 天</h2><p class="small">每日热量 · kcal</p></div>'+btn("查看趋势","nav","trends","btn ghost")+'</div>'+chart(trendData(state,day,"week"),["kcal"],"week")+'</section>';
}
function homeAction(name,action,arg,symbol){
  return '<button class="action '+(action==="quick"?"":"alt")+'" '+attrs(action,arg)+'><span class="mark">'+icon(symbol)+'</span><strong>'+name+'</strong></button>';
}
function energyAuditDialog(){
  const actual=daily(state,day), aim=targets(state,day), known=auditValue(kcalFrom(actual.n));
  const range=aim.low===aim.high?auditValue(aim.kcal):nfmt(aim.low)+"–"+nfmt(aim.high)+" kcal";
  const rows=energyAudit(actual.entries);
  const pending=NAMES.slice(1).some(k=>actual.pending[k]);
  const table=rows.length?'<div class="audit-rows">'+rows.map(row=>'<button class="audit-row" '+attrs("edit",row.entry)+'><strong>'+esc(row.name)+'</strong><span>'+auditValue(row.recorded)+' 已计入 · '+(row.equivalent===null?"碳蛋脂待补":auditValue(row.equivalent)+" 按碳蛋脂换算")+(row.energyLabel?.unit==="kJ"?' · 每份 '+nfmt(row.energyLabel.value)+' kJ':"")+'</span></button>').join("")+'</div>':'<p class="section-note">已记录的食物中，热量与碳蛋脂换算基本吻合。</p>';
  dialog("热量核对",'<dl class="audit-summary"><dt>当日已计热量</dt><dd>'+auditValue(actual.n.kcal)+'</dd><dt>已知碳蛋脂换算</dt><dd>'+known+(pending?' <small>有待补项</small>':"")+'</dd><dt>当日热量目标</dt><dd>'+range+'</dd><dt>碳蛋脂目标折合</dt><dd>'+auditValue(kcalFrom(aim))+'</dd></dl><p class="section-note">手填的千焦按 1 kcal = 4.184 kJ 换算。热量留空且碳蛋脂齐全时，按 4 / 4 / 9 估算。点下方记录可以纠正输入单位。</p>'+table+'<div class="form-actions">'+btn("查看目标设置","auditSettings",undefined,"btn soft")+'</div>',false);
}
const auditValue=value=>has(value)?nfmt(value)+" kcal":"待补";
function logRow(entry){
  const s=entryTotals(entry), partial=NAMES.some(k=>s.pending[k]>0);
  const parts=entry.items.map(i=>i.name+(i.qty!==1?" ×"+i.qty:"")).join(" · ");
  const note=[byVenue(entry.venue)?.name,entry.note].filter(Boolean).join(" · ");
  const label=entry.draft?"待吃":partial?"待补营养":nfmt(s.n.kcal)+" kcal";
  return '<button class="log-row" '+attrs("edit",entry.id)+'><span class="time num">'+esc(entry.time)+'</span><span><span class="log-title">'+esc(entry.name)+'</span><br><span class="log-summary">'+esc([parts,note].filter(Boolean).join(" / "))+'</span></span><span class="log-tail"><span class="'+(partial?"status gray":"small")+'">'+label+'</span><span class="price small">'+(s.pendingCost&&s.cost===0?"待补餐费":cash(s.cost))+'</span></span></button>';
}
function venues(){
  const clock=wallClock();
  return '<section class="card"><div class="panel-head"><div><h2>选一个场所</h2><p class="section-note">按 '+esc(clock.time)+' 的营业时间筛选</p></div>'+btn("听你的","randomVenue",undefined,"btn primary","shuffle")+'</div>'+
  (drawn?'<div class="panel-head soft-box"><span>这次去 <strong>'+esc(byVenue(drawn)?.name)+'</strong></span>'+btn("看菜单","venue",drawn,"btn soft")+'</div>':"")+
  '<div class="venue-grid">'+[...state.venues].sort((a,b)=>Number(venueOpen(b,clock.date,clock.time))-Number(venueOpen(a,clock.date,clock.time))).map(v=>{
    const open=venueOpen(v,clock.date,clock.time);
    return '<button class="venue '+(v.id===drawn?"suggested":"")+'" '+attrs("venue",v.id)+' '+(open?"":"disabled")+'>'+icon(v.id==="dorm"?"home":"map")+'<strong>'+esc(v.name)+'</strong><span class="small">'+(open?(v.allDay?"全天可选":"营业中"):"休息中"+(nextOpen(v,clock.date,clock.time)?" · "+nextOpen(v,clock.date,clock.time):""))+'</span></button>';
  }).join("")+'</div></section>';
}
function categories(includeSupp=true,includeSides=true){
  return '<div class="chips">'+[["all","全部"],...state.categories.filter(c=>(includeSupp||c.id!=="supp")&&(includeSides||c.id!=="side")).map(c=>[c.id,c.name])].map(([k,n])=>'<button type="button" class="tab '+(filter===k?"on":"")+'" '+attrs("filter",k)+'>'+esc(n)+'</button>').join("")+'</div>';
}
function menu(){
  const venue=byVenue(activeVenue);if(!venue)return venues();
  const foodList=state.foods.filter(f=>f.category!=="side"&&f.venues.includes(venue.id)&&(filter==="all"||f.category===filter));
  const picked=eligibleMeal(state,cart,dinnerType), d=daily(state,day), aim=targets(state,day);
  const metrics=(aim.mode==="macro"?NAMES:["kcal"]).map(k=>kpi(k,d.n[k],aim,d.pending[k]+picked.pending[k],d.n[k]+picked.n[k])).join("");
  const typeExtra=state.days[day]?.training?["训前餐","训后餐"]:[];
  const preview=picked.items.length;
  return '<div class="menu-layout"><section><div class="panel-head"><div class="head-actions">'+segment(["正餐",...typeExtra].map(x=>[x,x]),dinnerType,"mealType",true)+'</div>'+btn("听你的","suggest",undefined,"btn primary","shuffle")+'</div>'+
  '<div class="panel-head compact"><h2>菜单</h2><label class="small">今天还吃 <select data-change="mealsLeft" aria-label="剩余餐次">'+[1,2,3,4,5].map(x=>'<option '+(x===mealsLeft?"selected":"")+' value="'+x+'">'+x+' 餐</option>').join("")+'</select></label></div>'+
  categories(true,false)+'<div class="food-grid">'+(foodList.length?foodList.map(food=>foodCard(food,true)).join(""):'<p class="empty">这个类别暂无食品。</p>')+'</div></section>'+
  '<aside class="card order '+(orderOpen?"expanded":"")+'"><div class="panel-head compact"><div><h2>本餐预览</h2><small>'+esc(venue.name)+(preview?' · '+preview+' 样':'')+'</small></div><button type="button" class="btn ghost preview-toggle" aria-expanded="'+orderOpen+'" aria-controls="order-preview-detail" '+attrs("toggleOrder")+'>'+icon("down","tiny")+(orderOpen?"收起":"展开")+'</button></div><div id="order-preview-detail" '+(orderOpen?"":"hidden")+'><div class="order-detail">'+
  (preview?'<h3 class="order-list-title">已选菜品</h3>'+selectedMealLines(picked.items):'<p class="section-note">点菜品加入本餐。</p>')+
  (!picked.pass&&preview?'<p class="section-note">配餐提示：这餐没有已确认的'+(dinnerType==="训前餐"?"碳水":"蛋白质")+'来源，仍可按实际入账。</p>':"")+'</div><div class="order-metrics">'+metrics+'</div></div>'+
  '<div class="order-total"><span>预计餐费'+(picked.pendingCost?' · 有待补项':"")+'</span><strong class="price">'+cash(picked.cost)+'</strong></div>'+
  '<div class="head-actions"><button class="btn primary" '+attrs("orderConfirm")+' '+(!preview?"disabled":"")+'>确定菜单</button>'+(preview?btn("清空","clear",undefined,"btn ghost"):"")+'</div></aside></div>';
}
function selectedMealLines(items){
  return '<ul class="order-lines">'+items.map(i=>'<li><strong>'+esc(i.name)+'</strong><span class="small num">'+round(i.qty,3)+' '+esc(i.unit)+'</span><span class="price">'+(i.included?"已含":cash(has(i.price)?i.price*i.qty:null))+'</span></li>').join("")+'</ul>';
}
function foodCard(food,inMenu){
  const q=cart[food.id], selected=inMenu&&q?.qty>0;
  const nv=withEnergy(food.n), title=esc(food.name);
  const nutrition=NAMES.slice(1).map(k=>METRICS[k][0].slice(0,1)+" "+(has(nv[k])?nfmt(nv[k])+"g":"待补")).join(" · ");
  return '<article class="food-card '+(selected?"selected":"")+'"><button class="food-photo" aria-label="'+esc((inMenu?"选择":"编辑")+food.name)+'" '+attrs(inMenu?"cartToggle":"foodEdit",food.id)+'>'+picture(food)+'</button><div class="food-detail"><button class="food-title" '+attrs(inMenu?"cartToggle":"foodEdit",food.id)+'>'+title+'</button><small>'+nutrition+'</small><div class="food-bottom"><span class="price">'+cash(food.price)+'</span>'+(inMenu?(selected?'<span class="head-actions">'+qtyControl("cart",food.id,q.qty)+iconBtn("取消选中"+food.name,"close","cartToggle",food.id)+'</span>':btn("选入","cartToggle",food.id,"btn soft")):'<span class="chip">'+esc(byCat(food.category)?.name||"未分类")+'</span>')+'</div>'+
  (selected&&food.sides?.length?'<div class="side"><small>配菜</small>'+food.sides.map(rule=>{
    const side=byFood(rule.id);if(!side)return "";
    return '<div class="side-line"><span>'+esc(side.name)+' <b class="price">'+(rule.included?"已含":cash(side.price))+'</b></span>'+qtyControl("side",food.id+"|"+side.id,q.sides[side.id]||0)+'</div>';
  }).join("")+'</div>':"")+(!inMenu&&food.source?'<p class="small">'+esc(food.source)+'</p>':"")+(food.micro&&!inMenu?'<p class="small">'+esc(food.micro)+'</p>':"")+'</div></article>';
}
function qtyControl(type,arg,value){
  return '<span class="qty">'+btn("−",type+"Minus",arg,"")+btn(String(round(value,3)),type+"Qty",arg,"")+btn("+",type+"Plus",arg,"")+'</span>';
}
function foodLibrary(){
  const selected=byCat(filter);
  const tabs=segment([["foods","食品"],["combos","套餐"]],libraryTab,"libraryTab");
  const tools=libraryTab==="combos"?btn("新增套餐","comboEdit","new","btn primary","plus"):
    '<div class="head-actions">'+btn("导入表格","importSheet",undefined,"btn soft","log")+btn("新增食品","foodEdit","new","btn primary","plus")+'</div>';
  const head='<div class="panel-head">'+tabs+tools+'</div>';
  const content=libraryTab==="combos"?(state.templates.length?state.templates.map(comboRow).join(""):'<p class="empty">还没有常用套餐。</p>'):
    categories(true)+(selected?.image?'<img class="thumb" src="'+esc(selected.image)+'" alt="'+esc(selected.name)+'">':"")+
    '<label class="sr" for="library-search">搜索食品</label><input id="library-search" class="search" data-input="librarySearch" value="'+esc(libraryQuery)+'" placeholder="搜索食物库" style="margin-bottom:10px">'+
    libraryGrid();
  return '<section class="card">'+head+content+'</section>';
}
function libraryGrid(){
  const query=libraryQuery.trim().toLowerCase();
  const list=state.foods.filter(f=>(filter==="all"||f.category===filter)&&(!query||f.name.toLowerCase().includes(query)));
  return '<div class="food-grid" id="library-grid">'+(list.length?list.map(f=>foodCard(f,false)).join(""):'<p class="empty">'+(query?"没有匹配的食品。":"这个类别还没有食品。")+'</p>')+'</div>';
}

function chart(points, keys, range){
  const w=850,h=186,left=47,right=21,top=14,bottom=26;
  const usableH=h-top-bottom, usableW=w-left-right;
  const all=points.flatMap(p=>keys.map(k=>p[k]).filter(has));
  if(!all.length)return '<p class="empty">这个时间范围还没有该项数据。</p>';
  const isWeight=keys[0]==="weight";
  const ceiling=isWeight?Math.ceil(Math.max(...all)*2)/2+.25:Math.ceil(Math.max(...all)/4/10)*40||10;
  const floor=isWeight?Math.floor(Math.min(...all)*2)/2-.25:0;
  const x=i=>left+usableW*(points.length===1?.5:i/(points.length-1));
  const y=v=>top+usableH*(1-(v-floor)/(ceiling-floor));
  const textValue=v=>isWeight?round(v,1):nfmt(v);
  let parts="";
  for(let i=0;i<5;i++){
    const v=floor+(ceiling-floor)*(1-i/4),yy=y(v);
    parts+='<line class="gridline" x1="'+left+'" x2="'+(w-right)+'" y1="'+yy+'" y2="'+yy+'"/><text x="'+(left-7)+'" y="'+(yy+3)+'" text-anchor="end">'+textValue(v)+'</text>';
  }
  keys.forEach(k=>{
    const color=METRICS[k][2], chunks=[];let current=[];
    points.forEach((p,i)=>{if(has(p[k])) current.push([x(i),y(p[k]),p]);else if(current.length){chunks.push(current);current=[];}});
    if(current.length)chunks.push(current);
    if(keys.length===1&&!isWeight&&chunks.length===1&&chunks[0].length>1){
      const line=chunks[0], low=y(floor);
      parts+='<path d="M'+line[0][0]+','+low+' L'+line.map(([x,y])=>x+','+y).join(' L')+' L'+line.at(-1)[0]+','+low+' Z" fill="'+color+'" opacity=".095"/>';
    }
    chunks.forEach(chunk=>{
      if(chunk.length>1) parts+='<polyline points="'+chunk.map(([x,y])=>x+','+y).join(" ")+'" fill="none" stroke="'+color+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
      parts+=chunk.map(([x,y,p])=>'<circle class="graph-day" '+attrs("day",p.day)+' cx="'+x+'" cy="'+y+'" r="'+(p.day===day?5:3.8)+'" fill="'+(p.pending?"var(--paper)":color)+'" stroke="'+color+'" stroke-width="2"><title>'+esc(p.label+" · "+METRICS[k][0]+" "+p[k]+" "+METRICS[k][1]+(p.pending?" · 有待补项":""))+'</title></circle>').join("");
    });
  });
  points.forEach((p,i)=>{
    if(range==="month"&&i%5!==0&&i!==points.length-1)return;
    parts+='<text x="'+x(i)+'" y="'+(h-6)+'" text-anchor="middle">'+p.label+'</text>';
  });
  return '<svg class="graph" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(keys.map(k=>METRICS[k][0]).join("、")+"趋势")+'">'+parts+'</svg>';
}
function trends(){
  const keys=chartMetric==="macro"?["c","p","f"]:[chartMetric];
  const points=trendData(state,day,chartRange);
  const labels=chartRange==="year"?"按月汇总 · 营养与体重按有记录日期取平均，餐费按月合计":chartRange==="month"?"当前月份 · 按日":"所选日期及之前六天";
  const stats=["kcal","c","p","f","cost","weight"].filter(k=>state.settings.mode==="macro"||!["c","p","f"].includes(k));
  return '<div class="stack"><section class="card"><div class="panel-head"><div><h2>摄入与餐费趋势</h2><p class="section-note">'+labels+'</p></div>'+segment([["week","周"],["month","月"],["year","年"]],chartRange,"range")+'</div>'+segment([["kcal","热量"],...(state.settings.mode==="macro"?[["macro","碳蛋脂"]]:[]),["cost","餐费"],["weight","体重"]],chartMetric,"metric",true)+
  (chartMetric==="supp"?supplementHistory():chart(points,keys,chartRange))+
  '<div class="legend">'+keys.map(k=>'<span style="--tone:'+METRICS[k][1]+'"><i class="dot" style="--tone:'+METRICS[k][2]+'"></i>'+METRICS[k][0]+" · "+METRICS[k][1]+'</span>').join("")+'</div></section>'+
  '<section class="card"><div class="panel-head compact"><h2>数据表</h2>'+btn("选日期","calendar",undefined,"btn ghost","calendar")+'</div><div class="table-wrap"><table><thead><tr><th>日期</th>'+stats.map(k=>'<th>'+METRICS[k][0]+'（'+METRICS[k][1]+'）</th>').join("")+'</tr></thead><tbody>'+
  points.slice().reverse().map(p=>'<tr><td>'+btn(p.label,"day",p.day,"")+(p.pending?' <small>待补</small>':"")+'</td>'+stats.map(k=>'<td class="num">'+(has(p[k])?p[k].toLocaleString("zh-CN"):"—")+'</td>').join("")+'</tr>').join("")+
  '</tbody></table></div></section><section class="card"><div class="panel-head compact"><h2>补剂记录</h2></div>'+supplementHistory()+'</section></div>';
}
function supplementHistory(){
  const points=trendData(state,day,chartRange);
  const first=chartRange==="year"?day.slice(0,4)+"-01-01":points[0].day;
  const last=chartRange==="year"?day.slice(0,4)+"-12-31":points.at(-1).day;
  const records=state.entries.filter(e=>!e.draft&&e.day>=first&&e.day<=last).flatMap(e=>e.items.filter(i=>i.micro||byFood(i.food)?.category==="supp").map(i=>({day:e.day,id:e.id,item:i}))).sort((a,b)=>b.day.localeCompare(a.day));
  return records.length?'<div class="list">'+records.map(({day,id,item})=>'<button class="log-row" '+attrs("edit",id)+'><span class="time">'+esc(day.slice(5))+'</span><span><span class="log-title">'+esc(item.name)+'</span><br><span class="log-summary">'+esc(item.micro)+'</span></span><span class="small">'+item.qty+' '+esc(item.unit)+'</span></button>').join("")+'</div>':'<p class="empty">这个时间范围暂无补剂记录。</p>';
}
function calendarDialog(){
  const [year,m]=month.split("-").map(Number), first=new Date(year,m-1,1), offset=first.getDay();
  const length=new Date(year,m,0).getDate(), clock=wallClock();
  const cells=Array.from({length},(_,i)=>{
    const date=dateKey(new Date(year,m-1,i+1)), data=state.days[date]||dayEntries(state,date,true).length;
    return '<button type="button" class="'+(date===day?"selected ":"")+(data?"has-data":"")+'" aria-label="'+labelDate(date)+'" '+attrs("day",date)+'>'+String(i+1)+'</button>';
  }).join("");
  const controls=iconBtn("上一年","prevYear","calMove",-12)+iconBtn("上个月","prev","calMove",-1)+
    '<strong class="cal-month" aria-live="polite">'+year+'年'+m+'月</strong>'+iconBtn("下个月","next","calMove",1)+iconBtn("下一年","nextYear","calMove",12);
  dialog("选择日期",'<div class="cal-controls">'+controls+'</div><div class="cal-grid">'+["日","一","二","三","四","五","六"].map(d=>'<small>'+d+'</small>').join("")+'<span></span>'.repeat(offset)+cells+'</div><div class="form-actions">'+btn("今天","day",clock.date,"btn primary")+'</div>',false);
}
function dayToEdit(entry){if(entry.day!==day){day=entry.day;month=day.slice(0,7);}}
function weightDialog(){
  dialog("记录体重",'<form data-form="weight">'+field("weight","体重（kg）","number",state.days[day]?.weight??"", 'required min="20" max="500" step="0.1" autofocus')+formAction("保存",btn("用最近记录更新基准","baseline",undefined,"btn ghost left"))+'</form>');
}
function quickDialog(){
  const top=segment([["known","选食品"],["unknown","随便吃口"]],quickTab,"quickTab");
  if(quickTab==="unknown"){
    dialog("吃一口",top+'<form data-form="unknown" class="fields" style="margin-top:13px">'+field("name","吃了什么","text","","required autofocus maxlength=\"70\" placeholder=\"例如：朋友分的半包饼干\"")+'<small>先按当前时间入账，拿到成分表后再补。加入食物库也会记下这一口。</small><div class="form-actions"><button type="submit" value="record" class="btn primary">记下来</button><button type="submit" value="library" class="btn soft">加入食物库</button></div></form>');
    return;
  }
  dialog("吃一口",top+'<label class="sr" for="quick-search">搜索食品</label><input id="quick-search" class="search" data-input="quickSearch" style="margin-top:12px" placeholder="找食品、饮料或补剂"><div class="quick-list" id="quick-results">'+quickResults("")+'</div>',false);
}
function quickResults(q){
  const ordered=[...state.foods].sort((a,b)=>{
    const recent=k=>state.entries.slice(-12).reduce((score,e)=>score+Number(e.items.some(i=>i.food===k)),0);
    return recent(b.id)-recent(a.id);
  });
  const matches=ordered.filter(f=>f.name.toLowerCase().includes(q.toLowerCase()));
  const foods=matches.filter(f=>f.category!=="side");
  return foods.length?foods.map(f=>'<div class="quick-row">'+picture(f,"thumb")+'<button class="info" '+attrs("quickQty",f.id)+'><strong>'+esc(f.name)+'</strong><small>每'+esc(f.unit)+' · '+(has(withEnergy(f.n).kcal)?auditValue(withEnergy(f.n).kcal):"营养待补")+'</small></button><button class="btn soft" aria-label="记一'+esc(f.unit+f.name)+'" '+attrs("quickAdd",f.id)+'>'+icon("plus","tiny")+' 1'+esc(f.unit)+'</button></div>').join(""):matches.length?'<p class="empty">配菜不能单独记录，请在点主菜时添加。</p>':'<p class="empty">没找到。可以用「随便吃口」先记名称。</p>';
}
function qtyDialog(action,arg){
  const [a,b]=arg.split("|"), isSide=action==="sideQty", isOrder=action==="cartQty"||isSide;
  const food=byFood(b||a);if(!food)return;
  const current=isSide?cart[a]?.sides[b]:isOrder?cart[a]?.qty:1;
  dialog(food.name,'<form data-form="qty" data-kind="'+action+'" data-food="'+esc(a)+'" data-side="'+esc(b||"")+'"><div class="field-grid">'+field("amount","数量","number",current??1,'required step="any" min="0.01" max="99999" autofocus')+select("unit","单位",[["unit",food.unit],...(food.grams?[["grams","克"]]:[])],"unit")+'</div>'+(food.grams?'<p class="section-note">1 '+esc(food.unit)+' = '+food.grams+' 克</p>':"")+formAction(isOrder?"应用":"记下来")+'</form>');
}
function makeEntry(name,items,options={}){
  return {id:id(),day,time:wallClock().time,name,items,venue:"",type:"正餐",note:"",paid:null,draft:false,...options};
}
function record(entry,message="已记录"){
  saveRecord(state,entry);done();if(modal.open)modal.close();render();toast(message);
}
function addQuick(food,qty){
  if(food)record(makeEntry(food.name,[snapshot(food,qty)],{type:food.category==="supp"?"补剂":"随手记"}));
}
function pendingDialog(){
  const entries=daily(state,day).entries.filter(e=>NAMES.some(k=>entryTotals(e).pending[k]));
  dialog("待补营养",entries.length?entries.map(logRow).join(""):'<p class="empty">今天的营养记录已补齐。</p>');
}
function timeInputs(time){
  const [h,m]=time.split(":");
  const hours=Array.from({length:24},(_,i)=>String(i).padStart(2,"0"));
  const minutes=[...new Set([...Array.from({length:12},(_,i)=>String(i*5).padStart(2,"0")),m])].sort();
  return select("hour","小时",hours.map(x=>[x,x+" 时"]),h)+select("minute","分钟",minutes.map(x=>[x,x+" 分"]),m);
}
function numberFields(n){
  return '<div class="field-grid four">'+NAMES.map(k=>field(k,METRICS[k][0]+"（"+METRICS[k][1]+"）","number",n[k]??"",'min="0" step="any" placeholder="待补"')).join("")+'</div>';
}
function editDialog(entry,append=false){
  if(!entry)return;
  const price=entryTotals(entry);
  const content=entry.items.map((item,i)=>{
    return '<details class="setting-detail" '+(entry.items.length===1?"open":"")+'><summary>'+esc(item.name)+' <span class="small">× '+item.qty+' '+esc(item.unit)+'</span></summary><div class="field-grid">'+field("itemName_"+i,"食品名称","text",item.name,"required maxlength=\"70\"")+
      field("amount_"+i,"数量（"+item.unit+"）","number",item.qty,'required min="0.01" step="any"')+
      priceField("price_"+i,"每"+item.unit+"价格（元）",item.price)+(item.micro?'<span class="small">'+esc(item.micro)+'</span>':"")+
      '</div><h3 class="portion-heading">每'+esc(item.unit)+'营养</h3>'+portionNutrition(item.n,"n_"+i+"_",item.energyLabel)+
      '<div class="form-actions">'+(!item.food?btn("加入食物库","recordToFood",entry.id+"|"+i,"btn soft"):"")+(entry.items.length>1?btn("移除这项","removeItem",entry.id+"|"+i,"btn danger"):"")+'</div></details>';
  }).join("");
  const selectFoods=state.foods.map(f=>[f.id,f.name]);
  const form='<form data-form="edit" data-id="'+esc(entry.id)+'"><div class="field-grid">'+field("name","记录名称","text",entry.name,'required maxlength="70"',true)+timeInputs(entry.time)+
  field("paid","实付金额（元）","number",entry.paid??"",'min="0" step=".01" placeholder="'+esc(price.pendingCost?"待补":"预估 "+cash(price.cost))+'"')+select("type","餐次",["正餐","早餐","午餐","晚餐","训前餐","训后餐","随手记","补剂"].map(x=>[x,x]),entry.type)+textField("note","备注",entry.note)+'</div>'+
  content+formAction(entry.draft?"记为已吃":"保存",btn("删除记录","deleteEntry",entry.id,"btn danger left"))+'</form>'+
  '<details class="setting-detail" '+(append?"open":"")+'><summary>补加食品</summary><form data-form="append" data-id="'+esc(entry.id)+'"><div class="field-grid">'+select("food","从食物库选择",selectFoods,"")+field("qty","数量","number",1,'required min=".01" step="any"')+'</div>'+formAction("加到这条记录")+'</form></details>'+
  (entry.draft?"":btn("存为套餐","makeTemplate",entry.id,"btn ghost"));
  dialog(entry.draft?"确认实吃":"编辑记录",form,false);
}
function comboRow(combo){
  const sum=totals(combo.items);
  return '<div class="control-row combo-card"><div><strong>'+esc(combo.name)+'</strong> <span class="chip">'+esc(combo.type||"正餐")+'</span><p>'+esc(combo.items.map(i=>i.name+" "+round(i.qty,3)+" "+i.unit).join(" · "))+'</p><small>'+auditValue(sum.n.kcal)+(sum.pending.kcal?" · 有待补项":"")+' · '+cash(sum.cost)+(sum.pendingCost?" · 有未计价项":"")+'</small></div><div class="head-actions">'+btn("编辑","comboEdit",combo.id)+btn("使用","templateOne",combo.id,"btn soft")+'</div></div>';
}
function trainingDialog(){
  const sections=["训前餐","训后餐"].map(type=>{
    const items=state.templates.filter(combo=>combo.type===type);
    return '<section class="training-combos"><div class="panel-head compact"><h3>'+type+'</h3>'+btn("帮我配餐","chooseMeal",type,"btn soft","shuffle")+'</div>'+
      (items.length?items.map(comboRow).join(""):'<p class="section-note">食物库中的'+type+'套餐会显示在这里。</p>')+'</section>';
  }).join("");
  dialog("训练餐",sections,false);
}
function comboOptions(combo){
  const current=combo?.items||[], linked=new Set(current.map(item=>item.food));
  return [...current.map((item,i)=>({key:"saved_"+i,item,selected:true})),
    ...state.foods.filter(food=>!linked.has(food.id)).map(food=>({key:"food_"+food.id,item:snapshot(food),selected:false}))];
}
function comboDialog(comboId){
  const combo=state.templates.find(template=>template.id===comboId);
  const list=comboOptions(combo).map(({key,item,selected})=>'<div class="combo-option" data-combo-food="'+esc(item.name)+'">'+check("comboItem",key,item.name,selected)+'<div class="combo-portion">'+field("qty_"+key,"数量（"+item.unit+"）","number",item.qty,'min=".01" step="any"')+'</div><span class="price">'+cash(item.price)+'</span></div>').join("");
  const types=["正餐","早餐","午餐","晚餐","训前餐","训后餐","随手记","补剂"];
  dialog(combo?"编辑套餐":"新增套餐",'<form data-form="combo" data-id="'+esc(combo?.id||"new")+'"><div class="field-grid">'+field("name","套餐名称","text",combo?.name||"",'required autofocus maxlength="70"')+select("type","餐次",types.map(type=>[type,type]),combo?.type||"正餐")+'</div><label class="sr" for="combo-search">搜索食品</label><input id="combo-search" class="search" data-input="comboSearch" style="margin-top:12px" placeholder="搜索并勾选食品"><div class="combo-options">'+list+'</div>'+formAction("保存",combo?btn("删除套餐","deleteCombo",combo.id,"btn danger left"):"")+'</form>');
}
function orderDialog(){
  const s=eligibleMeal(state,cart,dinnerType);
  if(!s.items.length)return;
  dialog("确定本餐",'<form data-form="order"><div class="fields">'+field("name","餐名","text",dinnerType==="正餐"?"新的一餐":dinnerType,'required maxlength="70"')+textField("note","备注","")+field("paid","实付金额（元）","number",s.pendingCost?"":s.cost,'min="0" step=".01" placeholder="可稍后补"')+'</div><p class="section-note">'+esc(s.items.map(i=>i.name+" × "+i.qty).join(" · "))+'</p><div class="form-actions"><button type="submit" name="status" value="draft" class="btn soft">先保存待吃</button><button type="submit" name="status" value="eaten" class="btn primary">记为已吃</button></div></form>',false);
}

function settings(){
  return '<div class="stack"><div>'+segment([["targets","饮食目标"],["venues","场所设置"],["cats","食品类别"],["appearance","外观"],["data","数据"]],settingsTab,"settingsTab",true)+'</div>'+
  {targets:targetSettings,venues:venueSettings,cats:categorySettings,appearance:appearanceSettings,data:dataSettings}[settingsTab]()+'</div>';
}
function dataSettings(){
  if(offlineMode){
    return '<section class="card"><div class="panel-head"><div><h2>数据导入导出</h2><p class="section-note">'+esc(localDatabase.status())+'</p></div><div class="head-actions">'+btn("导出数据文件","exportBackup",undefined,"btn primary")+btn("导出记录 CSV","exportEntries",undefined,"btn soft")+btn("导出食品 CSV","exportFoods",undefined,"btn soft")+'</div></div><form data-form="importBackup">'+field("backup","选择数据文件","file","",'required accept="application/json,.json"')+formAction("查看文件")+'</form><p class="section-note">数据只保存在这台设备，不会自动同步，也不会弹出同步提示。换设备时先导出数据文件，传到另一台设备后在这里导入，并选择「合并导入」。建议定期导出备份。</p></section>';
  }
  return '<section class="card"><div class="panel-head"><div><h2>数据备份</h2><p class="section-note">'+esc(localDatabase.status())+'</p></div><div class="head-actions">'+btn("立即同步","syncNow",undefined,"btn soft")+btn("导出记录 CSV","exportEntries",undefined,"btn soft")+btn("导出食品 CSV","exportFoods",undefined,"btn soft")+btn("导出备份","exportBackup",undefined,"btn primary")+'</div></div><form data-form="importBackup">'+field("backup","选择备份文件","file","",'required accept="application/json,.json"')+formAction("查看备份")+'</form><p class="section-note">导入时可选择合并或替换。修改会自动同步；点「立即同步」可手动推拉一次。两台设备同时修改会询问保留哪一份。</p></section>';
}
function appearanceSettings(){
  const {theme,background}=appearance();
  return '<section class="card appearance-card"><div class="panel-head"><h2>外观</h2>'+segment([["light","浅色"],["night","夜览"]],theme,"theme")+'</div><div class="appearance-background"><div class="panel-head compact"><h3>背景图片</h3>'+(background?btn("移除背景图","clearBackground",undefined,"btn ghost"):"")+'</div>'+(background?'<img class="wallpaper-preview" src="'+esc(background)+'" alt="当前背景图">':"")+'<form data-form="background">'+field("background","从设备选择图片","file","",'required accept="image/*"')+formAction(background?"更换背景":"应用背景")+'</form></div></section>';
}
function targetSettings(){
  const s=state.settings;
  const target=targets(state,day), sum=kcalFrom(target);
  const ratios=Object.entries(s.ratios).map(([key,n])=>'<details class="setting-detail" '+(key===s.goal?"open":"")+'><summary>'+GOALS[key]+' · 每公斤基准体重</summary><div class="field-grid">'+["c","p","f"].map(k=>field(key+"_"+k,METRICS[k][0]+"（g/kg）","number",n[k],'required min="0" max="30" step="any"')).join("")+'</div></details>').join("");
  const info=state.settings.mode==="macro"?'<p class="section-note">所选日宏量目标约 '+nfmt(sum)+' kcal，热量目标 '+nfmt(target.kcal)+' kcal'+(Math.abs(sum-target.kcal)>5?'，差 '+nfmt(Math.abs(sum-target.kcal))+' kcal。':"。")+'</p>':"";
  return '<section class="card"><div class="panel-head"><h2>计算方式</h2>'+segment([["macro","碳蛋脂"],["energy","只看热量"]],s.mode,"mode")+'</div>'+
  '<form data-form="targets"><div class="field-grid">'+select("goal","饮食目标",Object.entries(GOALS),s.goal)+field("weight","基准体重（kg）","number",s.weight,'required min="20" max="500" step="0.1"')+
  field("maintenance","无训练日维持热量（kcal）","number",s.maintenance,'required min="1" max="20000" step="1"')+field("band","平衡范围（±%）","number",s.band,'required min="0" max="30" step="1"')+
  field("gain","增肌热量上调（%）","number",s.gain,'required min="0" max="50" step="1"')+field("loss","减脂热量下调（%）","number",s.loss,'required min="0" max="40" step="1"')+
  '</div><details class="setting-detail"><summary>估算维持热量</summary><div class="field-grid">'+field("height","身高（cm）","number",s.height,'min="80" max="250" step="1"')+field("age","年龄","number",s.age,'min="18" max="99" step="1"')+
  select("sex","公式参数",[["0","男"],["1","女"]],s.sex)+select("pal","无训练日活动水平",[["1.5","轻"],["1.75","中"],["2","重"]],s.pal)+'</div><p class="section-note">中国成人样本的基础代谢方程 × 日常活动水平。可以直接填自己的维持热量。</p>'+btn("填入估算值","estimate",undefined,"btn soft")+'</details>'+
  (s.mode==="macro"?ratios:"")+'<h3>训练日加餐</h3><div class="field-grid" style="margin-top:8px">'+
  field("bonus","加餐热量（kcal）","number",s.bonus,'required min="0" max="2000" step="1"')+(s.mode==="macro"?field("bonusP","其中给蛋白质（%）","number",s.bonusP,'required min="0" max="100" step="1"'):"")+
  '</div>'+(s.mode==="macro"?'<p class="section-note">剩下的热量分给碳水。训前配餐要有碳水来源，训后配餐要有蛋白质来源。</p>':"")+info+formAction("保存目标")+'</form></section>';
}
function venueSettings(){
  return '<section class="card"><div class="panel-head"><h2>去哪吃的场所</h2>'+btn("新增场所","venueEdit","new","btn primary","plus")+'</div>'+
  state.venues.map(v=>'<div class="control-row"><div><strong>'+esc(v.name)+'</strong><p>'+esc(v.allDay?"全天可选":v.hours.map(h=>h.start+"–"+h.end).join("、")||"营业时间待设")+'</p></div><div class="head-actions"><label class="small"><input type="checkbox" data-change="venueRandom" data-id="'+esc(v.id)+'" '+(v.random?"checked":"")+'> 参与随机</label>'+btn("编辑","venueEdit",v.id)+'</div></div>').join("")+'</section>';
}
function categorySettings(){
  return '<section class="card"><div class="panel-head"><h2>自建类别</h2>'+btn("新增类别","categoryEdit","new","btn primary","plus")+'</div>'+state.categories.map(c=>'<div class="control-row"><div class="head-actions">'+(c.image?'<img class="thumb" src="'+esc(c.image)+'" alt="">':"")+'<div><strong>'+esc(c.name)+'</strong><p>'+(c.defaults?'有默认营养 · '+(c.basis==="100"?"每 100 克":"每份"):"随食品营养表")+'</p></div></div>'+btn("编辑","categoryEdit",c.id)+'</div>').join("")+'</section>';
}
const check=(name,value,label,checked=false)=>'<label><input type="checkbox" name="'+name+'" value="'+esc(value)+'" '+(checked?"checked":"")+'>'+esc(label)+'</label>';
function hoursRow(slot={},index=1){
  const key=id();
  return '<details class="setting-detail" data-hour-slot="'+key+'" open><summary>营业时段 <span data-hour-number>'+index+'</span></summary><div class="field-grid">'+field("start_"+key,"开始","time",slot.start||"")+field("end_"+key,"结束","time",slot.end||"")+'</div><div class="check-list" style="margin-top:8px">'+["日","一","二","三","四","五","六"].map((d,n)=>check("d_"+key,n,d,(slot.days||ALL_WEEK).includes(n))).join("")+'</div><div class="form-actions">'+btn("删除时段","deleteHour",key,"btn danger")+'</div></details>';
}
function venueDialog(id){
  const v=byVenue(id)||{id:"new",name:"",allDay:false,random:true,hours:[]};
  const slots=v.hours.map((slot,i)=>hoursRow(slot,i+1)).join("");
  dialog(id==="new"?"新增场所":"编辑场所",'<form data-form="venue" data-id="'+esc(v.id)+'">'+field("name","场所名称","text",v.name,'required autofocus maxlength="35"')+'<div class="check-list" style="margin-top:10px">'+check("allDay",1,"全天可选",v.allDay)+check("random",1,"参与「听你的」",v.random)+'</div><div data-hours>'+slots+'</div>'+formAction("保存场所",btn("添加时段","addHour",undefined,"btn soft left","plus"))+'</form>');
}
function categoryDialog(id){
  const c=byCat(id)||{id:"new",name:"",basis:"portion"};
  dialog(id==="new"?"新增类别":"编辑类别",'<form data-form="category" data-id="'+esc(c.id)+'"><div class="field-grid">'+field("name","类别名称","text",c.name,'required maxlength="30" autofocus')+
  select("basis","营养参考单位",[["portion","每份"],["100","每 100 克"]],c.basis)+field("image","类别图片","file","","accept=\"image/*\" ",true)+'</div><h3 style="margin-top:12px">默认营养估值</h3>'+numberFields(c.defaults||missing())+formAction("保存类别")+'</form>');
}
function readEnergyLabel(data,prefix=""){
  const value=val(data.get(prefix+"kcal"));
  return value===null?null:{value,unit:data.get(prefix+"energyUnit")==="kJ"?"kJ":"kcal"};
}
function readNutrition(data,prefix=""){
  const label=readEnergyLabel(data,prefix);
  return {c:val(data.get(prefix+"c")),p:val(data.get(prefix+"p")),f:val(data.get(prefix+"f")),kcal:label?kcalFromLabel(label.value,label.unit):null};
}
function energyNote(n,label){
  const estimate=kcalFrom(n);
  if(label){
    const recorded=label.unit==="kJ"?label.value.toLocaleString("zh-CN")+" kJ ≈ "+auditValue(n.kcal):"手填热量 "+auditValue(n.kcal);
    return recorded+(estimate===null?"。":"。按碳蛋脂估算约 "+auditValue(estimate)+"。");
  }
  return estimate===null?"填齐碳水、蛋白质、脂肪后可以自动估算。":"按碳蛋脂自动估算约 "+auditValue(estimate)+"。";
}
function portionNutrition(n,prefix="",energyLabel,preferredUnit="kcal"){
  const label=energyLabel||(has(n.kcal)?{value:n.kcal,unit:"kcal"}:null);
  const macros=["c","p","f"].map(k=>field(prefix+k,METRICS[k][0]+"（g）","number",n[k]??"",'min="0" step="any" placeholder="待补"')).join("");
  return '<div data-energy-fields="'+esc(prefix)+'"><div class="field-grid energy-grid">'+macros+field(prefix+"kcal","热量","number",label?.value??"",'min="0" step="any" placeholder="留空自动估算"')+select(prefix+"energyUnit","热量单位",[["kcal","千卡 kcal"],["kJ","千焦 kJ"]],label?.unit||preferredUnit)+'</div><div class="nutrition-tools"><small data-energy-note>'+energyNote(n,label)+'</small>'+btn("按碳蛋脂估算","estimatePortion",prefix,"btn soft")+'</div></div>';
}
function refreshPortionEnergy(section){
  const prefix=section.dataset.energyFields;
  const data=new FormData(section.closest("form"));
  const n=readNutrition(data,prefix), label=readEnergyLabel(data,prefix);
  const estimate=kcalFrom(n);
  const input=section.querySelector('[name="'+prefix+'kcal"]');
  input.placeholder=estimate===null?"留空自动估算":data.get(prefix+"energyUnit")==="kJ"?nfmt(estimate*KJ_PER_KCAL)+" kJ":auditValue(estimate);
  section.querySelector("[data-energy-note]").textContent=energyNote(n,label);
  const repair=prefix===""&&section.closest("form").querySelector("[data-energy-repair]");
  if(repair){
    repair.hidden=!(label?.unit==="kJ"&&label.value===Number(repair.dataset.energyRepair));
    if(repair.hidden)repair.querySelector("input").checked=false;
  }
}
function sideOption(food,rule){
  return '<div class="control-row">'+check("side",food.id,food.name,!!rule)+(has(food.price)?'<span class="price small">'+cash(food.price)+'</span>':"")+check("included",food.id,"已含在底价",rule?.included)+'</div>';
}
function draftSide(d){
  const name=d.get("sideName")?.trim();
  if(!name)return null;
  return {id:id(),name,unit:d.get("sideUnit")?.trim()||"份",price:readPrice(d.get("sidePrice")),grams:val(d.get("sideGrams")),n:readNutrition(d,"side_"),energyLabel:readEnergyLabel(d,"side_"),category:"side",source:"",venues:[],sides:[]};
}
function foodDialog(id){
  stagedSides=new Map();
  const exists=!!byFood(id);
  const f=byFood(id)||{id:"new",name:"",category:state.categories[0]?.id,source:"",price:null,unit:"份",grams:null,n:missing(),micro:"",sides:[],venues:activeVenue?[activeVenue]:[]};
  const linked=new Set((f.sides||[]).map(side=>side.id));
  const all=state.foods.filter(x=>x.id!==f.id&&(x.category==="side"||linked.has(x.id)));
  const cats=[["","未分类"],...state.categories.map(c=>[c.id,c.name])];
  const preferred=state.settings.foodEnergyUnit||"kcal";
  const repair=has(f.n.kcal)&&f.energyLabel?.unit!=="kJ"?'<div class="check-list" data-energy-repair="'+esc(f.n.kcal)+'" hidden>'+check("repairEnergy",1,"同时纠正已有记录中此食品的同一热量误填值")+'</div>':"";
  dialog(id==="new"?"新增食品":"编辑食品",'<form data-form="food" data-id="'+esc(f.id)+'"><div class="field-grid">'+
  field("name","食品名称","text",f.name,'required autofocus maxlength="70"')+select("category","类别",cats,f.category)+
  field("source","来源","text",f.source)+priceField("price","每份价格（元）",f.price)+
  field("unit","单位","text",f.unit,'required maxlength="12"')+field("grams","每份重量（克，可留空）","number",f.grams??"",'min=".01" step="any"')+
  field("image","食品图片","file","","accept=\"image/*\" ",true)+'</div><div class="panel-head compact" style="margin-top:12px"><h3>每份营养</h3>'+btn("套用类别估值","categoryDefaults",undefined,"btn ghost")+'</div>'+portionNutrition(f.n,"",f.energyLabel,preferred)+repair+
  '<div style="margin-top:11px">'+field("micro","其他营养素","text",f.micro,'placeholder="例如：维生素 C 60 mg"')+'</div><h3 style="margin-top:13px">它在哪</h3><div class="check-list">'+state.venues.map(v=>check("venues",v.id,v.name,f.venues.includes(v.id))).join("")+'</div>'+
  '<details class="setting-detail" '+(f.sides.length?"open":"")+'><summary>配菜</summary><details class="setting-detail" data-new-side><summary>新建配菜</summary><div class="field-grid">'+field("sideName","配菜名称","text","",'maxlength="70"')+field("sideUnit","单位","text","份",'maxlength="12"')+priceField("sidePrice","每份价格（元）",null)+field("sideGrams","每份重量（克，可留空）","number","",'min=".01" step="any"')+'</div>'+portionNutrition(missing(),"side_",null,preferred)+'<p class="section-note">新建后会加入「配菜」类别，不会出现在点餐菜单。</p><div class="form-actions">'+btn("加入配菜","addSide",undefined,"btn soft","plus")+'</div></details><p class="section-note">这里只列出「配菜」类别，配菜不会单独出现在点餐菜单；「已含在底价」的配菜会随主菜一同选中。</p><div data-side-list>'+(all.length?all.map(food=>sideOption(food,f.sides.find(x=>x.id===food.id))).join(""):'<p class="section-note">还没有配菜。可以在上面新建，或到食物库新增食品时把类别设为「配菜」。</p>')+'</div></details>'+formAction("保存",exists?btn("删除食品","deleteFood",f.id,"btn danger left"):"")+'</form>');
}
async function imageData(input,maxEdge=560){
  if(!input?.size) return "";
  if(!input.type.startsWith("image/"))throw new Error("请选择图片文件");
  const url=URL.createObjectURL(input);
  try{
    const img=new Image();img.src=url;await img.decode();
    const scale=Math.min(1,maxEdge/Math.max(img.width,img.height));
    const canvas=document.createElement("canvas");canvas.width=Math.max(1,round(img.width*scale));canvas.height=Math.max(1,round(img.height*scale));
    const ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/jpeg",.77);
  } finally {URL.revokeObjectURL(url);}
}
function freezePastGoals(){
  const now=wallClock().date;
  for(const key of new Set([...Object.keys(state.days),...state.entries.map(e=>e.day)])){
    if(key>=now || state.days[key]?.profile)continue;
    state.days[key]={...state.days[key],profile:clone(state.settings)};
  }
}
function changeQuantity(type,patch,arg){
  const [a,b]=arg.split("|"), food=byFood(a);if(!food)return;
  if(type==="side"){
    if(!cart[a])return;
    const prev=cart[a].sides[b]||0;
    cart[a].sides[b]=Math.max(0,round(patch(prev),4));
  } else {
    const prev=cart[a]?.qty||0, next=Math.max(0,round(patch(prev),4));
    if(next<=0) delete cart[a];
    else if(cart[a]){
      const current=cart[a], ratio=next/prev;
      current.qty=next;
      for(const key of Object.keys(current.sides)){
        if(food.sides?.find(s=>s.id===key)?.included) current.sides[key]=round(current.sides[key]*ratio,4);
      }
    }else{
      cart[a]=orderFor(food);cart[a].qty=next;
      for(const key of Object.keys(cart[a].sides)) cart[a].sides[key]=next;
    }
  }
  render();
}

function adjustPrice(input,direction){
  if(input)input.value=Math.max(0,round((val(input.value)??0)+direction*.1,2));
}
const readPrice=value=>has(value)?round(Number(value),2):null;
function saveNameToLibrary(item,venue=""){
  const existing=state.foods.find(f=>f.source==="随便吃口"&&f.name===item.name&&f.unit===item.unit);
  if(existing)return existing;
  const f={id:id(),name:item.name,category:"",unit:item.unit,grams:item.grams??null,n:clone(item.n),energyLabel:item.energyLabel||null,price:item.price,source:"随便吃口",micro:item.micro||"",venues:venue?[venue]:[],sides:[]};
  state.foods.unshift(f);return f;
}
function correctPriorEnergy(old,food){
  const label=food.energyLabel;
  if(!old||old.energyLabel?.unit==="kJ"||label?.unit!=="kJ"||label.value!==old.n.kcal)return 0;
  let updated=0;
  for(const entry of state.entries)for(const item of entry.items){
    if(item.food===food.id&&item.n.kcal===old.n.kcal&&item.energyLabel?.unit!=="kJ"){
      item.n.kcal=food.n.kcal;item.energyLabel=clone(label);updated++;
    }
  }
  return updated;
}
function enterMenu(venueId,type="正餐",selection={}){
  activeVenue=venueId;cart=selection;filter="all";dinnerType=type;
  variation=Object.keys(selection).length?1:0;orderOpen=true;go("menu");
}
function download(name,data,mime){
  const file=new Blob([data],{type:mime});
  const url=URL.createObjectURL(file),a=document.createElement("a");
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function backupPayload(){
  return JSON.stringify({format:"diet-record-backup",version:1,exportedAt:Date.now(),state});
}
async function shareFile(name,data,mime){
  const file=new File([data],name,{type:mime});
  if(navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file],title:"饮食记录同步文件"});return true;}
    catch(error){if(error?.name==="AbortError")return false;}
  }
  download(name,data,mime);
  return true;
}
function deviceSyncDialog(){
  const weightDays=Object.values(state.days).filter(day=>has(day.weight)).length;
  dialog("设备同步",
    '<p>同步文件包含 <strong>'+state.foods.length+'</strong> 种食品、<strong>'+state.entries.length+'</strong> 笔饮食记录、<strong>'+weightDays+'</strong> 天体重，以及目标设置。</p>'+
    '<p class="section-note">在这台设备点「导出同步文件」，用 AirDrop、文件或微信发到另一台设备；在另一台设备选「导入同步文件」并选「合并导入」。两台设备都保留自己的数据，重复项自动去重，较新的修改会覆盖旧的。删除操作不会自动传播，删除后请在另一台设备也删一下，或用「替换导入」。</p>'+
    '<div class="form-actions">'+btn("导出同步文件","shareSync",undefined,"btn primary")+'</div>'+
    '<form data-form="importBackup" style="margin-top:14px">'+field("backup","导入另一台设备的同步文件","file","",'required accept="application/json,.json"')+formAction("查看并合并")+'</form>'+
    '<p class="section-note">当前设备的数据只保存在本机，不会上传到任何服务器。建议每次换设备前后各同步一次。</p>');
}
const csvCell=value=>{const text=String(value??"");return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;};
const csvText=rows=>"\ufeff"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n");
function exportEntriesCsv(){
  const rows=[["日期","时间","餐次","记录","状态","场所","食品","数量","单位","热量（kcal）","碳水（g）","蛋白质（g）","脂肪（g）","单价（元）","小计（元）","实付（元）","备注"]];
  const entries=[...state.entries].sort((a,b)=>a.day.localeCompare(b.day)||a.time.localeCompare(b.time));
  for(const entry of entries){
    const sum=entryTotals(entry), venue=byVenue(entry.venue)?.name||"";
    entry.items.forEach((item,index)=>{
      const n=withEnergy(item.n);
      rows.push([entry.day,entry.time,entry.type,entry.name,entry.draft?"待吃":"已吃",venue,item.name,item.qty,item.unit,
        has(n.kcal)?round(n.kcal*item.qty,2):"",has(n.c)?round(n.c*item.qty,2):"",has(n.p)?round(n.p*item.qty,2):"",has(n.f)?round(n.f*item.qty,2):"",
        has(item.price)?item.price:"",has(item.price)?round(item.price*item.qty,2):"",
        index===0?(has(entry.paid)?entry.paid:(sum.pendingCost?"":sum.cost)):"",index===0?entry.note:""]);
    });
  }
  download("diet-record-entries-"+wallClock().date+".csv",csvText(rows),"text/csv;charset=utf-8");
  toast("已导出 "+entries.length+" 条记录");
}
function exportFoodsCsv(){
  const rows=[["名称","类别","来源","单位","每份克数","热量（kcal）","碳水（g）","蛋白质（g）","脂肪（g）","单价（元）","适用场所","其他营养素"]];
  for(const food of state.foods){
    const n=withEnergy(food.n);
    rows.push([food.name,byCat(food.category)?.name||"",food.source||"",food.unit,has(food.grams)?food.grams:"",
      has(n.kcal)?round(n.kcal,2):"",has(n.c)?round(n.c,2):"",has(n.p)?round(n.p,2):"",has(n.f)?round(n.f,2):"",
      has(food.price)?food.price:"",food.venues.map(v=>byVenue(v)?.name).filter(Boolean).join("、"),food.micro||""]);
  }
  download("diet-record-foods-"+wallClock().date+".csv",csvText(rows),"text/csv;charset=utf-8");
  toast("已导出 "+state.foods.length+" 种食品");
}
function conflictDialog(){
  dialog("同步冲突",'<p>另一台设备已经更新了数据库，这台设备还有未写入的修改。</p><p class="section-note">「使用数据库版本」会放弃本机这份未同步的修改；「用本机覆盖」会以这台设备为准，覆盖另一台设备刚做的更新。</p><div class="form-actions">'+btn("使用数据库版本","resolveConflict","remote","btn soft")+btn("用本机覆盖数据库","resolveConflict","local","btn danger")+'</div>',false);
}
const actions={
  nav:go,day:showDay,close:()=>modal.close(),
  calendar:()=>{month=day.slice(0,7);calendarDialog();},
  calMove:arg=>{const [year,m]=month.split("-").map(Number);month=dateKey(new Date(year,m-1+Number(arg),1)).slice(0,7);calendarDialog();modal.querySelector('[data-act="calMove"][data-arg="'+arg+'"]')?.focus();},
  theme:arg=>{if(arg==="light"||arg==="night")saveAppearance({...appearance(),theme:arg});},
  clearBackground:()=>saveAppearance({...appearance(),background:""},"已移除背景图"),
  exportBackup:()=>download("diet-record-"+wallClock().date+".json",backupPayload(),"application/json"),
  exportEntries:exportEntriesCsv,
  exportFoods:exportFoodsCsv,
  shareSync:async()=>{
    const now=wallClock();
    const shared=await shareFile("diet-record-sync-"+now.date+"-"+now.time.replace(":","")+".json",backupPayload(),"application/json");
    if(shared)toast("同步文件已导出，在另一台设备导入并合并");
  },
  syncNow:async()=>{
    if(!localDatabase.enabled){deviceSyncDialog();return;}
    const result=await localDatabase.syncNow();
    if(result.conflict){render();conflictDialog();return;}
    if(result.mode==="local"){deviceSyncDialog();return;}
    if(result.busy){toast("正在同步，请稍候");return;}
    if(result.offline){toast("连不上 Mac 数据库；记录已保存在本机，Mac 开机后会自动补写");return;}
    if(result.state){state=migrateState(result.state);writeState(state);render();toast("已同步另一台设备的更新");return;}
    toast(result.pushed?"已同步到 Mac 数据库":"已是最新");
  },
  importBackup:()=>{
    if(!backupToImport)return;
    const imported=markUpdated(migrateState(backupToImport));
    if(!writeState(imported)&&!localDatabase.enabled){toast("浏览器存储空间不足，备份未导入");return;}
    state=imported;backupToImport=null;backupStamp=0;localDatabase.store(state);modal.close();render();toast("备份已导入");
  },
  mergeBackup:()=>{
    if(!backupToImport)return;
    const {state:merged,added}=mergeStates(state,migrateState(backupToImport),backupStamp);
    markUpdated(merged);
    if(!writeState(merged)&&!localDatabase.enabled){toast("浏览器存储空间不足，备份未合并");return;}
    state=merged;backupToImport=null;backupStamp=0;localDatabase.store(state);modal.close();render();
    const parts=[];
    if(added.entries)parts.push(added.entries+" 笔记录");
    if(added.foods)parts.push(added.foods+" 种食品");
    if(added.templates)parts.push(added.templates+" 份套餐");
    if(added.venues)parts.push(added.venues+" 个场所");
    if(added.categories)parts.push(added.categories+" 个类别");
    if(added.weights)parts.push(added.weights+" 天体重");
    if(added.settings)parts.push("目标设置");
    if(added.updated)parts.push(added.updated+" 项更新");
    toast(parts.length?"已合并 "+parts.join("、"):"没有可合并的新内容");
  },
  conflict:conflictDialog,
  resolveConflict:async arg=>{
    const kind=arg==="remote"?"remote":"local";
    const result=await localDatabase.resolve(kind);
    if(!result){toast("同步没有完成，请稍后再试");return;}
    if(result.state){state=migrateState(result.state);writeState(state);}
    modal.close();render();toast(kind==="remote"?"已使用数据库版本":"已用本机覆盖数据库");
  },
  weight:weightDialog,
  baseline:()=>{
    const latest=Object.entries(state.days).filter(([,d])=>has(d.weight)).sort(([a],[b])=>b.localeCompare(a))[0];
    if(!latest){toast("还没有体重记录");return;}
    freezePastGoals();state.settings.weight=latest[1].weight;markUpdated(state.settings);done();modal.close();render();toast("基准体重已更新");
  },
  training:arg=>{state.days[day]={...state.days[day],training:arg==="1",updatedAt:Date.now()};done();render();},
  trainingMeals:()=>{
    if(!state.days[day]?.training)actions.training("1");
    trainingDialog();
  },
  quick:arg=>{quickTab=arg==="unknown"?"unknown":"known";quickDialog();},
  quickTab:arg=>{quickTab=arg;quickDialog();},
  quickAdd:arg=>addQuick(byFood(arg),1),
  quickQty:arg=>qtyDialog("quickQty",arg),
  pending:pendingDialog,
  auditEnergy:energyAuditDialog,
  auditSettings:()=>{settingsTab="targets";go("settings");},
  priceDown:arg=>adjustPrice(modal.querySelector('[name="'+arg+'"]'),-1),
  priceUp:arg=>adjustPrice(modal.querySelector('[name="'+arg+'"]'),1),
  edit:arg=>{const item=entryBy(arg);if(item){dayToEdit(item);editDialog(item);}},
  recordToFood:arg=>{
    const [entryId,index]=arg.split("|");
    const form=modal.querySelector('form[data-form="edit"]');
    if(!form.reportValidity())return;
    const entry=readMealEdit(entryBy(entryId),new FormData(form));
    const item=entry.items[Number(index)];
    if(!item||item.food)return;
    item.food=saveNameToLibrary(item,entry.venue).id;
    saveRecord(state,entry);done();render();editDialog(entry);toast("已加入食物库");
  },
  deleteEntry:arg=>{
    const i=state.entries.findIndex(e=>e.id===arg);if(i<0)return;
    lastRemoved=state.entries.splice(i,1)[0];done();modal.close();render();toast("已删除记录",true);
  },
  undo:()=>{if(lastRemoved){const item=lastRemoved;lastRemoved=null;record(item,"已恢复记录");}},
  removeItem:arg=>{
    const [entryId,index]=arg.split("|"), src=entryBy(entryId);if(!src||src.items.length<2)return;
    const form=modal.querySelector('form[data-form="edit"]');
    const entry=readMealEdit(src,new FormData(form));entry.items.splice(Number(index),1);
    saveRecord(state,entry);done();render();editDialog(entry);toast("已移除食品");
  },
  makeTemplate:arg=>{
    const entry=entryBy(arg);if(!entry)return;
    state.templates.unshift({id:id(),name:entry.name,type:entry.type,items:clone(entry.items)});done();modal.close();toast("已存为食物库套餐");
  },
  templateOne:arg=>{
    const template=state.templates.find(t=>t.id===arg);if(!template)return;
    const entry=makeEntry(template.name,clone(template.items),{type:template.type,draft:true});
    saveRecord(state,entry);done();render();editDialog(entry);
  },
  libraryTab:arg=>{libraryTab=arg;filter="all";render();},
  comboEdit:comboDialog,
  deleteCombo:arg=>{
    const combo=state.templates.find(t=>t.id===arg);if(!combo)return;
    dialog("删除套餐",'<p>删除「'+esc(combo.name)+'」？</p><div class="form-actions">'+btn("取消","comboEdit",arg)+btn("删除","confirmDeleteCombo",arg,"btn danger")+'</div>',false);
  },
  confirmDeleteCombo:arg=>{
    const index=state.templates.findIndex(t=>t.id===arg);
    if(index<0)return;
    state.templates.splice(index,1);done();modal.close();render();toast("套餐已删除");
  },
  randomVenue:()=>{
    const when=wallClock(), choices=state.venues.filter(v=>v.random&&venueOpen(v,when.date,when.time));
    if(!choices.length){drawn=null;render();toast("当前营业的随机候选为空");return;}
    const fresh=choices.filter(v=>v.id!==drawn), pool=fresh.length?fresh:choices;
    drawn=pool[Math.floor(Math.random()*pool.length)].id;render();
  },
  venue:arg=>{
    const v=byVenue(arg), when=wallClock();
    if(!v||!venueOpen(v,when.date,when.time)){toast("这个场所当前休息");return;}
    enterMenu(arg);
  },
  chooseMeal:arg=>{
    const type=arg||"正餐", plan=suggestVenueMeal(state,day,wallClock(),type,mealsLeft);
    if(!plan){toast("当前可自动选择的场所没有合适的组合，可以用「吃一顿」选地点");return;}
    enterMenu(plan.venue,type,plan.cart);
  },
  filter:arg=>{filter=arg;render();},
  mealType:arg=>{dinnerType=arg;variation=0;render();},
  clear:()=>{cart={};render();},
  cartToggle:arg=>changeQuantity("cart",x=>x>0?0:1,arg),
  cartMinus:arg=>changeQuantity("cart",x=>x-1,arg),
  cartPlus:arg=>changeQuantity("cart",x=>x+1,arg),
  cartQty:arg=>qtyDialog("cartQty",arg),
  sideMinus:arg=>changeQuantity("side",x=>x-1,arg),
  sidePlus:arg=>changeQuantity("side",x=>x+1,arg),
  sideQty:arg=>qtyDialog("sideQty",arg),
  toggleOrder:()=>{orderOpen=!orderOpen;render();},
  suggest:()=>{
    const next=suggest(state,day,activeVenue,dinnerType,mealsLeft,variation++);
    if(!next){toast(dinnerType==="正餐"?"这个场所暂时没有资料齐全的组合":"这个场所暂无带明确"+(dinnerType==="训前餐"?"碳水":"蛋白质")+"来源的推荐组合，可直接记下实吃内容");return;}
    cart=next;filter="all";render();
    const exceeds=daily(state,day).n.kcal+eligibleMeal(state,cart,dinnerType).n.kcal>targets(state,day).high+.5;
    toast(exceeds?"已搭配一份。这餐预计会超过当天热量目标。":"已搭配一份，可继续调整");
  },
  orderConfirm:orderDialog,
  foodEdit:foodDialog,venueEdit:venueDialog,categoryEdit:categoryDialog,
  deleteFood:arg=>{
    const food=byFood(arg);if(!food)return;
    dialog("删除食品",'<p>从食物库删除「'+esc(food.name)+'」？已有记录不会受影响。</p><div class="form-actions">'+btn("取消","foodEdit",food.id)+btn("删除","confirmDeleteFood",food.id,"btn danger")+'</div>',false);
  },
  confirmDeleteFood:arg=>{
    const index=state.foods.findIndex(f=>f.id===arg);if(index<0)return;
    const [removed]=state.foods.splice(index,1);
    for(const food of state.foods)if(food.sides?.length)food.sides=food.sides.filter(rule=>rule.id!==removed.id);
    for(const key of Object.keys(cart)){
      if(key===removed.id)delete cart[key];
      else if(cart[key].sides)delete cart[key].sides[removed.id];
    }
    done();modal.close();render();toast("食品已删除");
  },
  addHour:()=>{
    const hours=modal.querySelector("[data-hours]");
    hours.insertAdjacentHTML("beforeend",hoursRow({},hours.children.length+1));
    hours.lastElementChild.querySelector("input").focus();
  },
  deleteHour:arg=>{
    const hours=modal.querySelector("[data-hours]");
    hours.querySelector('[data-hour-slot="'+arg+'"]').remove();
    [...hours.querySelectorAll("[data-hour-number]")].forEach((label,index)=>{label.textContent=index+1;});
  },
  addSide:()=>{
    const form=modal.querySelector('[data-form="food"]');
    const fields=form.querySelector("[data-new-side]");
    if([...fields.querySelectorAll("input")].some(input=>!input.reportValidity()))return;
    const side=draftSide(new FormData(form));
    if(!side){toast("请先填写配菜名称");return;}
    stagedSides.set(side.id,side);
    const list=form.querySelector("[data-side-list]");
    list.insertAdjacentHTML("afterbegin",sideOption(side,{included:false}));
    list.querySelector("p.section-note")?.remove();
    for(const input of fields.querySelectorAll("input")) input.value=input.name==="sideUnit"?"份":"";
    refreshPortionEnergy(fields.querySelector("[data-energy-fields]"));
    fields.open=false;
    toast("已选入配菜，保存后加入食物库");
  },
  estimatePortion:arg=>{
    const section=modal.querySelector('[data-energy-fields="'+arg+'"]');
    const form=section.closest("form");
    const n=readNutrition(new FormData(form),arg);
    if(kcalFrom(n)===null){toast("先填齐碳水、蛋白质和脂肪");return;}
    form.elements[arg+"kcal"].value="";
    refreshPortionEnergy(section);
  },
  settingsTab:arg=>{settingsTab=arg;render();},
  mode:arg=>{state.settings.mode=arg;if(arg==="energy"&&chartMetric==="macro")chartMetric="kcal";done();render();},
  range:arg=>{chartRange=arg;render();},
  metric:arg=>{chartMetric=arg;render();},
  estimate:()=>{
    const form=document.querySelector('[data-form="targets"]'), d=new FormData(form);
    const weight=Number(d.get("weight")), height=Number(d.get("height")), age=Number(d.get("age"));
    if(weight<20||height<80||age<18||age>99){toast("请填写基准体重、身高和 18–99 岁的年龄，或直接填写维持热量");return;}
    const bmr=13.88*weight+4.16*height-3.43*age-112.4*Number(d.get("sex"))+54.34;
    form.elements.maintenance.value=round(bmr*Number(d.get("pal")));
    toast("已填入估算值，可调整后保存");
  },
  categoryDefaults:()=>{
    const form=modal.querySelector('[data-form="food"]'), c=byCat(form.elements.category.value);
    if(!c?.defaults){toast("这个类别还没有默认营养值");return;}
    const grams=Number(form.elements.grams.value);
    if(c.basis==="100"&&!grams){toast("先填写每份重量，再换算估值");return;}
    const multiplier=c.basis==="100"?grams/100:1;
    for(const k of NAMES){
      const factor=k==="kcal"&&form.elements.energyUnit.value==="kJ"?KJ_PER_KCAL:1;
      form.elements[k].value=has(c.defaults[k])?round(c.defaults[k]*multiplier*factor,2):"";
    }
    refreshPortionEnergy(form.querySelector('[data-energy-fields=""]'));
    toast("已填入类别估值，可继续修改");
  }
};
function readMealEdit(entry,d){
  return {...entry,name:String(d.get("name")).trim()||entry.name,time:d.get("hour")+":"+d.get("minute"),type:d.get("type"),note:d.get("note").trim(),paid:val(d.get("paid")),items:entry.items.map((item,i)=>({
    ...item,name:String(d.get("itemName_"+i)).trim()||item.name,qty:Number(d.get("amount_"+i)),
    n:readNutrition(d,"n_"+i+"_"),energyLabel:readEnergyLabel(d,"n_"+i+"_"),
    price:readPrice(d.get("price_"+i))
  }))};
}
const forms={
  importBackup:async(d)=>{
    const file=d.get("backup");if(!file?.size)throw new Error("请选择备份文件");
    if(file.size>16*1024*1024)throw new Error("备份文件超过 16 MB");
    let backup;
    try{backup=JSON.parse(await file.text());}catch{throw new Error("无法读取这个备份文件");}
    if(backup.format!=="diet-record-backup"||backup.version!==1||!validBackup(backup.state))throw new Error("请选择饮食记录导出的备份");
    backupToImport=backup.state;
    backupStamp=Number(backup.exportedAt)||Number(backup.state.updatedAt)||0;
    const weightDays=Object.values(backup.state.days).filter(day=>has(day.weight)).length;
    dialog("确认导入",'<p>此备份含 '+backup.state.entries.length+' 笔餐食、'+backup.state.foods.length+' 种食品、'+backup.state.templates.length+' 份套餐和 '+weightDays+' 天体重。</p><p class="section-note">「合并导入」补充本机缺少的记录、食品、场所、套餐和体重，并按修改时间合并体重与目标设置；「替换导入」会用备份覆盖当前全部数据。</p><div class="form-actions">'+btn("取消","close")+btn("合并导入","mergeBackup",undefined,"btn soft")+btn("替换并导入","importBackup",undefined,"btn primary")+'</div>',false);
  },
  background:async(d)=>{
    const background=await imageData(d.get("background"),1600);
    if(background)saveAppearance({...appearance(),background},"背景图已应用");
  },
  weight:(d)=>{
    state.days[day]={...state.days[day],weight:Number(d.get("weight")),updatedAt:Date.now()};
    done();modal.close();render();toast("体重已记录");
  },
  unknown:(d,form,submitter)=>{
    const name=d.get("name").trim();if(!name)throw new Error("请输入名称");
    const item={name,qty:1,unit:"份",n:missing(),price:null};
    if(submitter?.value==="library")item.food=saveNameToLibrary(item).id;
    record(makeEntry(name,[item],{type:"随手记"}),item.food?"已记下并加入食物库":"已记下，营养待补");
  },
  qty:(d,form)=>{
    const food=byFood(form.dataset.side||form.dataset.food);if(!food)return;
    const n=Number(d.get("amount")), qty=d.get("unit")==="grams"?n/food.grams:n;
    if(form.dataset.kind==="quickQty")addQuick(food,qty);
    else {
      const group=form.dataset.kind==="sideQty"?"side":"cart";
      const arg=form.dataset.food+(form.dataset.side?"|"+form.dataset.side:"");
      modal.close();changeQuantity(group,()=>qty,arg);
    }
  },
  edit:(d,form)=>{
    const before=entryBy(form.dataset.id);
    const after=readMealEdit(before,d);
    after.draft=false;record(after,"记录已更新");
  },
  append:(d,form)=>{
    const food=byFood(d.get("food"));if(!food)return;
    const primary=modal.querySelector('form[data-form="edit"]');
    if(!primary.reportValidity())return;
    const entry=readMealEdit(entryBy(form.dataset.id),new FormData(primary));
    entry.items.push(snapshot(food,Number(d.get("qty"))));
    saveRecord(state,entry);done();render();editDialog(entry,true);toast("已加到这条记录");
  },
  combo:(d,form)=>{
    const name=d.get("name").trim();if(!name)throw new Error("请填写套餐名称");
    const current=state.templates.find(t=>t.id===form.dataset.id), chosen=new Set(d.getAll("comboItem"));
    const options=comboOptions(current).filter(choice=>chosen.has(choice.key));
    if(!options.length)throw new Error("请选择至少一种食品");
    const items=options.map(({key,item})=>{
      const qty=Number(d.get("qty_"+key));
      if(!Number.isFinite(qty)||qty<=0)throw new Error("请填写「"+item.name+"」的数量");
      return {...item,qty};
    });
    const combo=markUpdated({id:current?.id||id(),name,type:d.get("type"),items});
    if(current)state.templates.splice(state.templates.indexOf(current),1,combo);
    else state.templates.unshift(combo);
    done();
    if(view==="home")trainingDialog();
    else{modal.close();render();}
    toast("套餐已保存");
  },
  order:(d,form,submitter)=>{
    const s=eligibleMeal(state,cart,dinnerType);if(!s.items.length)return;
    const entry=makeEntry(d.get("name").trim()||"新的一餐",s.items,{type:dinnerType,venue:activeVenue,note:d.get("note").trim(),paid:val(d.get("paid")),draft:submitter?.value==="draft"});
    cart={};view="home";record(entry,entry.draft?"菜单已保存到待吃":"本餐已入账");window.scrollTo(0,0);
  },
  targets:(d)=>{
    freezePastGoals();const s=state.settings;
    s.goal=d.get("goal");
    for(const k of ["weight","maintenance","gain","loss","band","height","age","sex","pal","bonus","bonusP"]){
      if(d.has(k)&&has(d.get(k)))s[k]=Number(d.get(k));
    }
    for(const [goal,n] of Object.entries(s.ratios))for(const k of ["c","p","f"]){
      if(d.has(goal+"_"+k))n[k]=Number(d.get(goal+"_"+k));
    }
    markUpdated(s);done();render();toast("目标已保存");
  },
  venue:(d,form)=>{
    const name=d.get("name").trim();if(!name)throw new Error("请填写场所名称");
    const hours=[];
    for(const [i,row] of [...form.querySelectorAll("[data-hour-slot]")].entries()){
      const key=row.dataset.hourSlot;
      const start=d.get("start_"+key),end=d.get("end_"+key),days=d.getAll("d_"+key).map(Number);
      if(!start&&!end)continue;
      if(!start||!end||!days.length||start===end)throw new Error("时段 "+(i+1)+" 需要完整填写，开始和结束时间不能相同");
      hours.push({start,end,days});
    }
    const v=markUpdated({id:form.dataset.id==="new"?id():form.dataset.id,name,random:d.has("random"),allDay:d.has("allDay"),hours});
    if(form.dataset.id==="new")state.venues.push(v);
    else state.venues[state.venues.findIndex(x=>x.id===v.id)]=v;
    done();modal.close();render();toast("场所已保存");
  },
  category:async(d,form)=>{
    const name=d.get("name").trim();if(!name)throw new Error("请填写类别名称");
    const old=byCat(form.dataset.id), n=Object.fromEntries(NAMES.map(k=>[k,val(d.get(k))]));
    const c=markUpdated({id:old?.id||id(),name,basis:d.get("basis"),defaults:NAMES.some(k=>has(n[k]))?n:null,image:await imageData(d.get("image"))||old?.image||""});
    if(old)state.categories[state.categories.indexOf(old)]=c;
    else state.categories.push(c);
    done();modal.close();render();toast("类别已保存");
  },
  food:async(d,form)=>{
    const name=d.get("name").trim(),unit=d.get("unit").trim();
    if(!name||!unit)throw new Error("请填写名称和份量单位");
    const old=byFood(form.dataset.id);
    const venues=d.getAll("venues"), included=new Set(d.getAll("included"));
    const sides=d.getAll("side").map(id=>({id,included:included.has(id)}));
    const fresh=sides.map(side=>stagedSides.get(side.id)).filter(Boolean);
    const pendingSide=draftSide(d);
    if(pendingSide){fresh.push(pendingSide);sides.push({id:pendingSide.id,included:false});}
    const f=markUpdated({...old,id:old?.id||id(),name,unit,source:d.get("source").trim(),category:d.get("category"),price:readPrice(d.get("price")),grams:val(d.get("grams")),n:readNutrition(d),energyLabel:readEnergyLabel(d),micro:d.get("micro").trim(),venues,image:await imageData(d.get("image"))||old?.image||"",sides});
    for(const side of fresh)state.foods.unshift(markUpdated({...side,venues}));
    if(old)state.foods[state.foods.indexOf(old)]=f;
    else state.foods.unshift(f);
    state.settings.foodEnergyUnit=d.get("energyUnit")==="kJ"?"kJ":"kcal";
    const updated=d.has("repairEnergy")?correctPriorEnergy(old,f):0;
    done();modal.close();render();toast(updated?"已保存并纠正 "+updated+" 项历史记录":"食品已保存");
  }
};
document.addEventListener("click",event=>{
  const el=event.target.closest("[data-act]");
  if(!el||el.disabled)return;
  const handle=actions[el.dataset.act];
  if(handle){event.preventDefault();handle(el.dataset.arg);}
});
document.addEventListener("submit",async event=>{
  const form=event.target, handle=forms[form.dataset.form];
  if(!handle)return;
  event.preventDefault();
  const fd=new FormData(form);
  const submitter=event.submitter;
  if(submitter)submitter.disabled=true;
  try {await handle(fd,form,submitter);}
  catch(error){toast(error?.message||"这次修改没有保存");}
  finally {if(submitter?.isConnected)submitter.disabled=false;}
});
document.addEventListener("change",event=>{
  const input=event.target;
  if(input.dataset.change==="mealsLeft"){mealsLeft=Number(input.value);variation=0;}
  if(input.dataset.change==="venueRandom"){const v=byVenue(input.dataset.id);if(v){v.random=input.checked;markUpdated(v);done();}}
  const group=input.closest("[data-energy-fields]");
  if(group&&input.tagName==="SELECT")refreshPortionEnergy(group);
});
document.addEventListener("input",event=>{
  if(event.target.dataset.input==="quickSearch") document.querySelector("#quick-results").innerHTML=quickResults(event.target.value);
  if(event.target.dataset.input==="librarySearch"){libraryQuery=event.target.value;const grid=document.querySelector("#library-grid");if(grid)grid.outerHTML=libraryGrid();}
  if(event.target.dataset.input==="comboSearch"){
    const query=event.target.value.trim().toLowerCase();
    for(const row of modal.querySelectorAll("[data-combo-food]"))row.hidden=!row.dataset.comboFood.toLowerCase().includes(query);
  }
  const group=event.target.closest("[data-energy-fields]");
  if(group)refreshPortionEnergy(group);
});
document.addEventListener("keydown",event=>{
  if(event.target.matches("input[data-price]")&&(event.key==="ArrowUp"||event.key==="ArrowDown")){
    event.preventDefault();adjustPrice(event.target,event.key==="ArrowUp"?1:-1);
  }
});
document.addEventListener("wheel",event=>{
  const el=event.target.closest('select[name="hour"],select[name="minute"]');
  if(!el||document.activeElement!==el||!event.deltaY)return;
  event.preventDefault();
  el.selectedIndex=(el.selectedIndex+Math.sign(event.deltaY)+el.options.length)%el.options.length;
},{passive:false});
let pulling=false;
async function pullFresh(){
  if(offlineMode||pulling||modal.open||document.hidden)return;
  const active=document.activeElement;
  if(active&&/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))return;
  pulling=true;
  try{
    const fresh=await localDatabase.refresh();
    if(fresh&&!modal.open){state=migrateState(fresh);writeState(state);render();toast("已同步另一台设备的更新");}
  }finally{pulling=false;}
}
if(localDatabase.enabled){
  localDatabase.open(offlineMode?()=>{}:message=>toast(message),()=>{if(!offlineMode){render();conflictDialog();}}).then(saved=>{
    if(saved){state=migrateState(saved);writeState(state);}
    render();
    if(!offlineMode&&localDatabase.conflict())conflictDialog();
  });
  if(!offlineMode){
    window.addEventListener("focus",pullFresh);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)pullFresh();});
    setInterval(pullFresh,30000);
  }
}else{
  if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
  render();
}
if(!localDatabase.enabled&&"serviceWorker" in navigator&&window.isSecureContext){
  navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).catch(()=>{});
}
