"use strict";

const KEY = "fanke-diary-demo-v1";
const DEMO_DAY = "2026-12-06";
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
const METRICS = {
  kcal: ["热量", "kcal", "#5576c8"],
  c: ["碳水", "g", "#7aa86c"],
  p: ["蛋白质", "g", "#c97796"],
  f: ["脂肪", "g", "#b08a31"],
  cost: ["餐费", "元", "#873e35"],
  weight: ["体重", "kg", "#8776a8"]
};
const NAMES = Object.keys(METRICS).slice(0, 4);
const PALETTE = {kcal:"#7998e5",c:"#a9d394",p:"#efaec2",f:"#f4d982",cost:"#873e35",weight:"#8776a8"};
const GOALS = {gain:"增肌",loss:"减脂",maintain:"平衡"};
const ALL_WEEK = [0,1,2,3,4,5,6];
const CATS = [{id:"carb",name:"碳水为主"},{id:"protein",name:"蛋白为主"},{id:"fat",name:"高脂肪"},{id:"veg",name:"蔬果"},{id:"drink",name:"饮品"},{id:"side",name:"配菜"},{id:"supp",name:"补剂"}];
const KJ_PER_KCAL = 4.184;
const round = (value, decimals = 0) => Math.round((value + Number.EPSILON) * 10 ** decimals) / 10 ** decimals;
const has = value => value !== null && value !== "" && Number.isFinite(Number(value));
const val = value => has(value) ? Number(value) : null;
const zeros = () => ({kcal:0,c:0,p:0,f:0});
const missing = () => ({kcal:null,c:null,p:null,f:null});
const id = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const clone = value => JSON.parse(JSON.stringify(value));
const dateObject = date => new Date(date + "T12:00:00");
const dateKey = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
function shiftDay(day, amount) {
  const date = dateObject(day); date.setDate(date.getDate() + amount); return dateKey(date);
}
function wallClock() {
  const parts = new Intl.DateTimeFormat("en-GB", {timeZone:ZONE,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(part => [part.type,part.value]));
  return {date:[p.year,p.month,p.day].join("-"),time:p.hour+":"+p.minute};
}
const mins = time => Number(time.slice(0,2))*60 + Number(time.slice(-2));
const labelDate = day => new Intl.DateTimeFormat("zh-CN",{year:"numeric",month:"long",day:"numeric"}).format(dateObject(day));
const weekday = day => "星期" + "日一二三四五六"[dateObject(day).getDay()];
function venueOpen(venue, day, time) {
  if (venue.allDay) return true;
  const dow = dateObject(day).getDay(), prev = (dow+6)%7, now = mins(time);
  return venue.hours.some(slot => {
    if (!slot.start || !slot.end) return false;
    const begin = mins(slot.start), end = mins(slot.end);
    if (end > begin) return slot.days.includes(dow) && now >= begin && now < end;
    if (end === begin) return false;
    return (slot.days.includes(dow) && now >= begin) || (slot.days.includes(prev) && now < end);
  });
}
function nextOpen(venue, day, time) {
  for(let offset=0; offset<8; offset++){
    const when=shiftDay(day,offset), dow=dateObject(when).getDay();
    const starts=venue.hours.filter(slot=>slot.days.includes(dow) && slot.start !== slot.end && (offset || slot.start>time)).map(slot=>slot.start).sort();
    if(starts.length) return (offset ? weekday(when) : "今天")+" "+starts[0];
  }
  return "";
}
function remaining(v,t) {return Math.max(0,t-v);}
function kcalFrom(n) {return has(n.c)&&has(n.p)&&has(n.f) ? 4*(Number(n.c)+Number(n.p))+9*Number(n.f) : null;}
function kcalFromLabel(value,unit) {return has(value)?Number(value)/(unit==="kJ"?KJ_PER_KCAL:1):null;}
function withEnergy(n) {
  return {...n,kcal:has(n.kcal)?Number(n.kcal):kcalFrom(n)};
}
function profile(state, day) {
  return state.days[day]?.profile || state.settings;
}
function targets(state, day) {
  const p=profile(state,day), ratios=p.ratios[p.goal];
  const base={c:round(p.weight*ratios.c),p:round(p.weight*ratios.p),f:round(p.weight*ratios.f)};
  const multiplier={gain:1+p.gain/100,loss:1-p.loss/100,maintain:1}[p.goal];
  const isTraining=state.days[day]?.training===true, bonus=isTraining?p.bonus:0;
  base.c+=bonus*(100-p.bonusP)/400;
  base.p+=bonus*p.bonusP/400;
  const center=round(p.maintenance*multiplier+bonus);
  const deviation=p.goal==="maintain"?round(p.maintenance*p.band/100):0;
  return {...base,kcal:center,low:center-deviation,high:center+deviation,bonus,mode:state.settings.mode};
}
function snapshot(food, qty=1, included=false) {
  return {food:food.id,name:food.name,qty,unit:food.unit,grams:food.grams,n:clone(food.n),energyLabel:food.energyLabel||null,price:included?0:food.price,included,micro:food.micro||""};
}
function totals(items) {
  const n=zeros(), pending=zeros();
  let cost=0, pendingCost=0;
  for(const item of items){
    const part=withEnergy(item.n);
    for(const k of NAMES){
      if(has(part[k])) n[k]+=part[k]*item.qty;
      else pending[k]++;
    }
    if(has(item.price)) cost+=item.price*item.qty;
    else pendingCost++;
  }
  return {n,pending,cost:round(cost,2),pendingCost};
}
function entryTotals(entry) {
  const summary=totals(entry.items);
  if(has(entry.paid)) return {...summary,cost:entry.paid,pendingCost:0};
  return summary;
}
function dayEntries(state,day,includeDraft=false) {
  return state.entries.filter(e=>e.day===day && (includeDraft||!e.draft)).sort((a,b)=>a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
}
function daily(state,day) {
  const entries=dayEntries(state,day), sum=totals(entries.flatMap(e=>e.items));
  const cost=entries.reduce((n,e)=>n+entryTotals(e).cost,0);
  const pendingCost=entries.reduce((n,e)=>n+entryTotals(e).pendingCost,0);
  const pendingEntries=entries.filter(e=>NAMES.some(k=>entryTotals(e).pending[k]>0)).length;
  return {...sum,cost:round(cost,2),pendingCost,pendingEntries,entries,weight:state.days[day]?.weight??null};
}
function energyAudit(entries) {
  return entries.flatMap(entry=>entry.items.map(item=>{
    const estimated=kcalFrom(item.n), kcal=withEnergy(item.n).kcal;
    const recorded=has(kcal)?kcal*item.qty:null;
    const equivalent=has(estimated)?estimated*item.qty:null;
    const difference=recorded!==null&&equivalent!==null?recorded-equivalent:null;
    return {entry:entry.id,name:item.name,recorded,equivalent,difference,energyLabel:item.energyLabel};
  })).filter(row=>row.recorded===null||row.equivalent===null||Math.abs(row.difference)>=1)
    .sort((a,b)=>(Math.abs(b.difference??b.recorded??0))-(Math.abs(a.difference??a.recorded??0)));
}
function saveRecord(state,entry) {
  entry.updatedAt=Date.now();
  const index=state.entries.findIndex(x=>x.id===entry.id);
  if(index>=0) state.entries.splice(index,1,entry);
  else state.entries.push(entry);
}
function courseRows(state,cart) {
  return Object.entries(cart).flatMap(([foodId,order])=>{
    const food=state.foods.find(x=>x.id===foodId);
    if(!food || order.qty<=0) return [];
    const main=snapshot(food,order.qty);
    const sides=Object.entries(order.sides||{}).flatMap(([sideId,qty])=>{
      const side=state.foods.find(x=>x.id===sideId);
      const rule=(food.sides||[]).find(x=>x.id===sideId);
      return side && rule && qty>0 ? [snapshot(side,qty,rule.included)] : [];
    });
    return [main,...sides];
  });
}
function orderFor(food) {
  return {qty:1,sides:Object.fromEntries((food.sides||[]).filter(s=>s.included).map(s=>[s.id,1]))};
}
function eligibleMeal(state,cart,type) {
  const items=courseRows(state,cart);
  const s=totals(items);
  const knownSource=(key, cat)=>items.some(item=>{
    const energy=withEnergy(item.n).kcal;
    return item.qty>0 && has(item.n[key]) && item.n[key]>0 &&
      (state.foods.find(food=>food.id===item.food)?.category===cat || (has(energy) && 4*item.n[key]>=.24*energy));
  });
  const pass=type==="训前餐"?knownSource("c","carb"):type==="训后餐"?knownSource("p","protein"):true;
  return {...s,items,pass};
}
function mealCandidates(state, day, venueId, type, meals) {
  const target=targets(state,day), used=daily(state,day).n;
  const allowance=remaining(used.kcal,target.high);
  const mealsLeft=Math.max(1,meals);
  const expectedMeal=target.kcal/Math.max(3,mealsLeft);
  const fullMeal=type==="正餐"&&allowance<expectedMeal/3;
  const room=fullMeal?expectedMeal:allowance/mealsLeft;
  const remP=remaining(used.p,target.p)/mealsLeft;
  const remF=remaining(used.f,target.f)/mealsLeft;
  const remC=Math.min(remaining(used.c,target.c)/mealsLeft, Math.max(0,(room-4*remP-9*remF)/4));
  const available=state.foods.filter(f=>f.venues.includes(venueId)&&f.category!=="supp"&&f.category!=="side"&&has(withEnergy(f.n).kcal));
  const recent=new Map(),history=new Map(),recentStart=shiftDay(day,-3);
  for(const entry of state.entries.filter(e=>!e.draft&&e.day<=day))for(const item of entry.items){
    history.set(item.food,(history.get(item.food)||0)+1);
    if(entry.day>=recentStart)recent.set(item.food,(recent.get(item.food)||0)+1);
  }
  const variety=food=>(recent.get(food.id)||0)*12-Math.min(4,history.get(food.id)||0)*2;
  const ranked=[], above=[];
  function add(set) {
    if(set.filter(f=>f.sides?.length).length>1 || (set.some(f=>f.sides?.length)&&set.some(f=>f.category==="carb"))) return;
    for(const ratio of [1,.5]) {
      const cart=Object.fromEntries(set.map(food=>[food.id,{...orderFor(food),qty:ratio}]));
      for(const order of Object.values(cart)) for(const key of Object.keys(order.sides)) order.sides[key]*=ratio;
      const meal=eligibleMeal(state,cart,type);
      if(!meal.pass||meal.pending.kcal||meal.n.kcal<=0) continue;
      const over=Math.max(0,meal.n.kcal-room);
      let score=Math.abs(meal.n.kcal-room)+over*.8;
      if(target.mode==="macro"){
        score+=Math.abs(meal.n.p-remP)*2 + Math.abs(meal.n.c-remC)*.65 + Math.max(0,meal.n.f-remF)*6;
      }
      for(const f of set) score+=variety(f);
      const fits=!fullMeal&&meal.n.kcal<=allowance+.5;
      (fits?ranked:above).push({cart,score,fits});
    }
  }
  available.forEach(food=>add([food]));
  const comboPool=[...available].sort((a,b)=>variety(a)-variety(b)).slice(0,20);
  comboPool.forEach((food,a)=>{
    comboPool.slice(a+1).forEach((second,index)=>{
      add([food,second]);
      comboPool.slice(a+index+2).forEach(third=>add([food,second,third]));
    });
  });
  return (ranked.length?ranked:above).sort((a,b)=>a.score-b.score).slice(0,5);
}
function suggest(state, day, venueId, type, meals, reroll) {
  const candidates=mealCandidates(state,day,venueId,type,meals);
  return candidates.length?candidates[reroll%candidates.length].cart:null;
}
function suggestVenueMeal(state, day, clock, type, meals) {
  const venues=state.venues.filter(venue=>venue.random&&venueOpen(venue,clock.date,clock.time));
  return venues.flatMap(venue=>mealCandidates(state,day,venue.id,type,meals).slice(0,1).map(meal=>({...meal,venue:venue.id})))
    .sort((a,b)=>Number(b.fits)-Number(a.fits)||a.score-b.score)[0]||null;
}
function trendData(state,day,range) {
  const d=dateObject(day);
  if(range==="year"){
    return Array.from({length:12},(_,m)=>{
      const key=d.getFullYear()+"-"+String(m+1).padStart(2,"0");
      const days=[...new Set([...Object.keys(state.days),...state.entries.map(e=>e.day)])].filter(v=>v.startsWith(key)).sort();
      const values=days.map(v=>daily(state,v));
      return {label:(m+1)+"月",day:days.at(-1)||key+"-01",...trendAggregate(values)};
    });
  }
  let days;
  if(range==="month"){
    const end=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
    days=Array.from({length:end},(_,i)=>dateKey(new Date(d.getFullYear(),d.getMonth(),i+1)));
  } else days=Array.from({length:7},(_,i)=>shiftDay(day,i-6));
  return days.map(key=>({day:key,label:Number(key.slice(5,7))+"/"+Number(key.slice(8)),...trendAggregate([daily(state,key)])}));
}
function trendAggregate(values) {
  const withMeals=values.filter(v=>v.entries.length);
  const weighted=values.filter(v=>has(v.weight));
  const n=Object.fromEntries(NAMES.map(k=>{
    const known=withMeals.filter(v=>v.pending[k]<v.entries.flatMap(e=>e.items).length);
    return [k,known.length?round(known.reduce((a,v)=>a+v.n[k],0)/known.length):null];
  }));
  const knownCost=withMeals.filter(v=>v.pendingCost<v.entries.flatMap(e=>e.items).length || v.cost>0);
  return {...n,cost:knownCost.length?round(knownCost.reduce((a,v)=>a+v.cost,0),2):null,weight:weighted.length?round(weighted.reduce((a,v)=>a+v.weight,0)/weighted.length,1):null,pending:withMeals.some(v=>v.pendingEntries||v.pendingCost)};
}
function seed(history=true) {
  const v=(id,name,allDay,random,hours=[])=>({id,name,allDay,random,hours:hours.map(([start,end])=>({start,end,days:ALL_WEEK}))});
  const venues=[v("dorm","宿舍",true,false),v("yn","燕南",false,true,[["07:00","09:30"],["11:00","14:00"],["17:00","20:30"]]),v("x1","学一",false,true,[["06:45","10:00"],["10:30","21:00"]]),v("x5","学五",false,true,[["10:30","14:30"],["16:30","21:30"]]),v("jy","家园",false,true,[["07:00","10:00"],["11:00","20:00"]]),v("delivery","外卖",true,true),v("out","外出",true,true)];
  const f=(id,name,category,price,grams,kcal,c,p,f,venues,photo,unit="份",extra={})=>({id,name,category,price,grams,n:{kcal,c,p,f},venues,photo,unit,sides:[],source:"演示数据",...extra});
  const halls=["yn","x1","x5","jy"];
  const foods=[
    f("rice","蒸米饭","carb",1.5,150,174,38,4,0.4,halls,"rice"),
    f("chicken","鸡腿饭套餐","protein",13,315,454,53,32,12,[...halls,"delivery","out"],"chicken","份",{sides:[{id:"veg",included:false},{id:"egg",included:false}]}),
    f("veg","毛豆青菜","side",3,120,112,10,7,5,[...halls,"delivery"],"veg"),
    f("milk","纯牛奶","drink",4,null,125,10,7,6,["dorm","out","delivery"],"toast","盒"),
    f("toast","全麦面包","carb",1.5,38,94,16,3,2,["dorm","out"],"toast","片"),
    f("beef","红烧牛肉饭","protein",19,365,548,65,32,18,[...halls,"delivery","out"],"beef"),
    f("egg","番茄炒蛋","side",5,125,161,7,9,11,[...halls,"delivery","out"],"egg"),
    f("yogurt","原味酸奶","protein",5,180,120,12,14,2,["dorm","x1","jy","delivery","out"],"yogurt","杯"),
    f("banana","香蕉","carb",2,105,94,23,1,0.3,["dorm","x1","jy","out"],"yogurt","根"),
    f("nuts","每日坚果","fat",3,25,150,5,4,13,["dorm","out"],null,"袋"),
    f("whey","乳清蛋白粉","protein",6,30,119,3,24,1.2,["dorm"],null,"勺"),
    f("multi","复合维生素","supp",1,null,0,0,0,0,["dorm"],"multi","片",{micro:"维生素 C 60 mg；锌 8 mg"})
  ];
  const settings={mode:"macro",goal:"gain",weight:72.5,maintenance:2035,gain:5,loss:10,band:5,bonus:150,bonusP:0,height:175,age:26,sex:0,pal:1.5,ratios:{gain:{c:3.5,p:1.6,f:1},loss:{c:3,p:1.6,f:.8},maintain:{c:3.4,p:1.6,f:1}}};
  const state={settings,foods,venues,categories:clone(CATS),days:{},entries:[],templates:[]};
  const item=(food,qty)=>snapshot(foods.find(f=>f.id===food),qty);
  if(history){
    const entry=(day,time,name,items,other={})=>({id:id(),day,time,name,items,type:"正餐",venue:"",note:"",paid:null,draft:false,...other});
    for(let i=6;i>=1;i--){
      const day=shiftDay(DEMO_DAY,-i);
      state.days[day]={weight:[72.8,72.7,72.9,72.6,72.6,72.7][6-i],training:i%2===0,profile:clone(settings)};
      const n={kcal:[1940,2150,2045,2185,2090,1980][6-i],c:[221,251,236,260,244,228][6-i],p:[111,119,115,121,114,108][6-i],f:[65,72,68,70,67,64][6-i]};
      state.entries.push(entry(day,"20:00","当日饮食汇总",[{name:"当日饮食汇总",qty:1,unit:"份",n,price:null}],{paid:[27,34,30,41,36,26][6-i]}));
    }
    state.days[DEMO_DAY]={weight:72.8,training:false};
    state.entries.push(entry(DEMO_DAY,"08:20","早餐",[item("toast",2),item("milk",1)],{venue:"dorm",paid:7}),entry(DEMO_DAY,"12:15","午餐",[item("chicken",1),item("veg",1)],{venue:"x1",paid:16,note:"青菜单点"}));
  }
  state.templates=[{id:id(),name:"训前餐",type:"训前餐",items:[item("toast",2),item("banana",1)]},{id:id(),name:"训后餐",type:"训后餐",items:[item("whey",1),item("milk",1)]},{id:id(),name:"常用补剂",type:"补剂",items:[item("multi",1)]}];
  return state;
}
function migrateState(state){
  const index=state.categories.findIndex(category=>category.id==="drink"||category.name==="饮品");
  if(index<0){
    const sampleMilk=state.foods.find(food=>food.id==="milk"&&food.source==="演示数据"&&food.category==="protein");
    if(sampleMilk)sampleMilk.category="drink";
  }
  const beverage=index<0?{id:"drink",name:"饮品"}:state.categories.splice(index,1)[0];
  const supplements=state.categories.findIndex(category=>category.id==="supp");
  state.categories.splice(supplements<0?state.categories.length:supplements,0,beverage);
  if(!state.categories.some(category=>category.id==="side")){
    const named=state.categories.find(category=>category.name==="配菜");
    if(named){
      const oldId=named.id;
      named.id="side";
      for(const food of state.foods) if(food.category===oldId) food.category="side";
    }else{
      const supp=state.categories.findIndex(category=>category.id==="supp");
      state.categories.splice(supp<0?state.categories.length:supp,0,{id:"side",name:"配菜"});
    }
  }
  const sideIds=new Set();
  for(const food of state.foods) for(const rule of food.sides||[]) sideIds.add(rule.id);
  for(const food of state.foods) if(sideIds.has(food.id)) food.category="side";
  return state;
}
function markUpdated(...objects) {
  const time=Date.now();
  for(const object of objects) if(object&&typeof object==="object") object.updatedAt=time;
  return objects[0];
}
function mergeStates(base, extra, extraStamp=0) {
  const merged=clone(base), added={foods:0,entries:0,venues:0,categories:0,templates:0,days:0,weights:0,updated:0,settings:false};
  const stamp=value=>Number.isFinite(value?.updatedAt)?value.updatedAt:0;
  const mergeList=(key,idOf,nameOf,count)=>{
    const list=merged[key]||(merged[key]=[]);
    const byId=new Map(list.map(item=>[item.id,item])), byName=new Map(list.map(item=>[nameOf(item),item]));
    for(const item of extra[key]||[]){
      const name=nameOf(item), current=byId.get(item.id)||byName.get(name);
      if(!current){
        const copy=clone(item);list.push(copy);byId.set(copy.id,copy);byName.set(name,copy);added[count]++;
      }else if(stamp(item)>stamp(current)){
        const copy=clone(item);list[list.indexOf(current)]=copy;byId.set(copy.id,copy);byName.set(name,copy);added.updated++;
      }
    }
  };
  mergeList("foods","id",food=>food.name+"|"+food.unit,"foods");
  mergeList("categories","id",category=>category.name,"categories");
  mergeList("venues","id",venue=>venue.name,"venues");
  mergeList("templates","id",template=>template.name,"templates");
  const entryById=new Map(merged.entries.map(entry=>[entry.id,entry]));
  for(const entry of extra.entries||[]){
    const current=entryById.get(entry.id);
    if(!current){
      const copy=clone(entry);merged.entries.push(copy);entryById.set(copy.id,copy);added.entries++;
    }else if(stamp(entry)>stamp(current)){
      merged.entries[merged.entries.indexOf(current)]=clone(entry);added.updated++;
    }
  }
  for(const [key,value] of Object.entries(extra.days||{})){
    const current=merged.days[key];
    if(!current){
      merged.days[key]=clone(value);added.days++;if(has(value.weight))added.weights++;
      continue;
    }
    const incoming=stamp(value), local=stamp(current), next={...current};
    let changed=false;
    for(const field of ["weight","training","profile"]){
      if(value[field]===undefined)continue;
      if(current[field]===undefined||current[field]===null){
        next[field]=clone(value[field]);changed=true;
      }else if(incoming>local&&JSON.stringify(value[field])!==JSON.stringify(current[field])){
        next[field]=clone(value[field]);changed=true;
      }
    }
    if(changed){
      next.updatedAt=Math.max(incoming,local);
      merged.days[key]=next;added.updated++;
      if(has(value.weight)&&current.weight!==value.weight)added.weights++;
    }
  }
  const extraTime=stamp(extra.settings);
  if(extra.settings&&extraTime>(stamp(merged.settings)||0)){
    merged.settings=clone(extra.settings);
    added.settings=true;
  }
  merged.updatedAt=Math.max(stamp(base),stamp(extra),Number(extraStamp)||0);
  return {state:merged,added};
}
function loadState() {
  try {const old=localStorage.getItem(KEY); if(old) return migrateState(JSON.parse(old));} catch {}
  return seed(false);
}
function writeState(state) {try {localStorage.setItem(KEY,JSON.stringify(state));return true;} catch {return false;}}
