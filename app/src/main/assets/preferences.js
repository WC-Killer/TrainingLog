"use strict";

const themes = {
  forest:{name:"森野",summary:"植物光影、力量记录与森林绿",numbers:"sans"},
  glass:{name:"潮汐玻璃",summary:"拟态玻璃 · 青蓝流光与晶透质感",numbers:"sans"},
  paper:{name:"纸刊",summary:"米白纸色、朱红细线和衬线排版",numbers:"serif"},
  pop:{name:"大力派",summary:"新粗野主义 · 撞色、圆角和运动插画",numbers:"sans"}
};
const numeralStyles = {serif:"衬线", sans:"无衬线", mono:"等宽"};
const themeKey = "training_theme";
const savedTheme = localStorage.getItem(themeKey);
const preferences = {
  theme: Object.hasOwn(themes,savedTheme) ? savedTheme : "forest",
  numerals: localStorage.getItem("training_numerals"),
  unit: localStorage.getItem("training_weight_unit") === "lb" ? "lb" : "kg",
};
const versionName = window.TrainingDevice?.versionName() || document.querySelector('meta[name="app-version"]').content;
const kilogramsPerPound = 0.45359237;
const weightUnit = () => preferences.unit;
const shownUnit = unit => unit === "kg" ? weightUnit() : unit;
const shownWeight = (value, unit = "kg") =>
  value != null && unit === "kg" && weightUnit() === "lb" ? Number(value) / kilogramsPerPound : value;

function weightInputValue(kilograms) {
  if (kilograms === "" || kilograms == null || weightUnit() === "kg") return kilograms ?? "";
  return String(Number(shownWeight(kilograms).toFixed(6)));
}

function inputKilograms(field) {
  if (field.value === field.defaultValue) return field.dataset.kilograms || "";
  if (field.value === "" || weightUnit() === "kg") return field.value;
  return String(Number((Number(field.value) * kilogramsPerPound).toPrecision(14)));
}

function matchSystemBars() {
  const root=document.documentElement;
  root.dataset.screen=byId("screenTitle").closest(".app-header").dataset.screen;
  const color=getComputedStyle(root).getPropertyValue(root.dataset.palette==="glass"?"--system-bar":"--bg").trim();
  document.querySelector('meta[name="theme-color"]').content=color;
  window.TrainingDevice?.appearance(root.dataset.palette==="glass",color);
}

function applyAppearance() {
  const theme=themes[preferences.theme];
  const root=document.documentElement;
  root.dataset.palette=preferences.theme;
  const numerals=Object.hasOwn(numeralStyles,preferences.numerals)?preferences.numerals:theme.numbers;
  root.dataset.numerals=numerals;
  byId("mineNumerals").textContent=numeralStyles[numerals];
  matchSystemBars();
  byId("mineAppearance").textContent=theme.name;
}

function updateMine() {
  applyAppearance();
  byId("mineWeightUnit").textContent = weightUnit();
}

function choiceList(name, choices, current) {
  return '<div class="card">' + Object.entries(choices).map(([value, label]) =>
    '<label class="mine-choice"><input type="radio" name="'+name+'" value="'+value+'"'+
    (value===current?" checked":"")+'><span>'+esc(label)+'</span></label>').join("") + '</div>';
}

function appearanceOptions() {
  return '<div class="theme-gallery" role="group" aria-label="应用主题">'+Object.entries(themes).map(([id,theme])=>{
    const selected=id===preferences.theme;
    return '<button type="button" class="theme-card" data-use-theme="'+id+'" aria-pressed="'+selected+'">'+
      '<img src="theme-'+id+'.webp" width="640" height="410" alt="" aria-hidden="true">'+
      '<span class="theme-card-info"><span class="theme-card-copy"><strong>'+theme.name+'</strong>'+
      '<small>'+theme.summary+'</small></span><span class="theme-card-action" aria-hidden="true">'+
      (selected?"使用中":"应用")+'</span></span></button>';
  }).join("")+'</div>';
}

function chooseTheme(id) {
  if (!Object.hasOwn(themes,id) || preferences.theme===id) return;
  try {
    localStorage.setItem(themeKey,id);
  } catch (_) {
    toast("暂时无法保存主题");
    return;
  }
  preferences.theme=id;
  updateMine();
  renderFitness();
  for (const card of byId("mineSettingsContent").querySelectorAll("[data-use-theme]")) {
    const active=card.dataset.useTheme===id;
    card.setAttribute("aria-pressed",String(active));
    card.querySelector(".theme-card-action").textContent=active?"使用中":"应用";
  }
  toast("已应用"+themes[id].name+"主题");
}
const panels = {
  appearance: {
    title: "外观设置",
    render: appearanceOptions,
  },
  numerals: {
    title: "数字字体",
    render: () => '<div class="numeral-options">'+Object.entries(numeralStyles).map(([value,label]) =>
      '<label class="numeral-option"><span>'+label+'</span><b data-number-sample="'+value+'">10,480</b>'+
      '<input type="radio" name="numerals" value="'+value+'"'+
      (document.documentElement.dataset.numerals===value?" checked":"")+'></label>').join("")+'</div>',
  },
  units: {
    title: "重量单位",
    render: () => choiceList("unit",{kg:"千克（kg）",lb:"磅（lb）"},weightUnit())+
      '',
  },
  backup: {
    title: "数据备份与恢复",
    render: () => '<div class="card transfer-entry"><dl class="backup-modes">'+
      '<div><dt>恢复训练日记备份</dt><dd>确认后替换本机训练与动作资料。</dd></div>'+
      '<div><dt>从「我们的回忆」导入</dt><dd>先预览和核对，再合并到本机。</dd></div></dl>'+
      '<div class="mine-buttons"><button type="button" class="btn" data-backup="export">导出备份</button>'+
      '<button type="button" class="btn ghost" data-backup="import">选择 JSON 文件</button></div>'+
      '<div id="trainingTransfer"></div>'+
      '<p id="mineBackupStatus" class="fit-inline-error" role="status" hidden></p></div>',
  },
  help: {
    title: "使用帮助",
    render: () => '<div class="card"><h3>记录一次训练</h3><p>点底部的加号记录训练。点顶部月份展开日历。</p>'+
      '<h3>查看动作和趋势</h3><p>在动作库按部位和器械找动作，点开看要领和历史。记录训练时可从动作库一次选多个动作。</p>'+
      '<h3>保存数据</h3><p>换手机前，在「数据备份与恢复」导出备份。</p></div>',
  },
  changes: {
    title: "更新日志",
    render: () => '<article class="card release-notes"><h3>1.0.18 · 森野</h3>'+
      '<ul><li>重排训练记录、动作库、编辑器与统计。已记录的训练可直接查看每组重量和次数。</li>'+
      '<li>统计页按范围切换主组数或训练容量，图表下方可继续看训练场次和肌群分布。</li>'+
      '<li>训练、备份与图片生成在本机完成。安装新版本请使用 APK 覆盖安装。</li></ul></article>'+
      '<article class="card release-notes"><h3>1.0.17 · 潮汐玻璃</h3><p>加入潮汐玻璃主题，并可将训练记录生成图片分享。</p></article>',
  },
  about: {
    title: "关于应用",
    render: () => '<div class="card mine-identity"><svg class="app-mark" aria-hidden="true"><use href="#brand"/></svg>'+
      '<div><h2>训练日记</h2><p>版本 '+esc(versionName)+'</p></div></div>'+
      '<div class="card"><p>用于记录力量和有氧训练。训练记录和动作资料保存在本机。</p></div>',
  },
};

function openMinePanel(name) {
  const panel = panels[name];
  byId("mineSettingsTitle").textContent = panel.title;
  byId("mineSettingsContent").innerHTML = panel.render();
  byId("mineSettingsView").querySelector(".mine-sheet").scrollTop = 0;
  openOverlay("mineSettingsView");
}

const backupLimit = 8 * 1024 * 1024;
const backupFormat = "training-diary";
const recordKeys = ["our_fitness_v1", "our_fitness_action_profiles_v1"];
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const optionalArray = (value, test) => value == null || (Array.isArray(value) && value.every(test));
const isText = value => typeof value === "string";
const validSegment = entry => entry == null || (isObject(entry) &&
  [entry.reps, entry.weight].every(value => value == null || isText(value) || Number.isFinite(value)));

function validExercise(exercise) {
  return isObject(exercise) && isText(exercise.name) && optionalArray(exercise.aliases, isText) &&
    optionalArray(exercise.setList, group => validSegment(group) && optionalArray(group?.drops, validSegment));
}

function uniqueItems(items, validate) {
  return Array.isArray(items) && items.every(item => isObject(item) && isText(item.id) && item.id && validate(item)) &&
    new Set(items.map(item => item.id)).size === items.length;
}

function validBackupDate(value) {
  if (!isText(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0,10) === value;
}

// Native restores are v1. A transfer is a merge, never a replacement.
function memoryTransfer(data) {
  const unpack=value=>typeof value==="string"?JSON.parse(value):value;
  let records=data.records, profiles=data.profiles, owner="", space="";
  if (data.format==null) {
    records=unpack(data.our_fitness_v1 ?? []);
    profiles=unpack(data.our_fitness_action_profiles_v1 ?? []);
    if (data._memoryScope && data._memoryScope!=="local") {
      [space,owner]=JSON.parse(data._memoryScope);
    }
  } else if(data.version!==2 || data.weightUnit!=="kg") throw Error("不支持的健身文件版本或单位");
  const clean=list=>{
    if(!Array.isArray(list)) throw Error("缺少训练或动作资料");
    if(!owner && list.some(row=>row._author)) throw Error("无法区分记录归属，请使用「导出到训练日记」");
    return list.filter(row=>(!row._author || row._author===owner) && (!row._scope || row._scope===space))
      .map(row=>Object.fromEntries(Object.entries(row).filter(([k])=>!k.startsWith("_") || k==="_upd")));
  };
  return {format:backupFormat,version:2,source:"our-memories",records:clean(records),profiles:clean(profiles).filter(p=>!p.deleted)};
}
function parseBackup(raw) {
  if (!isText(raw) || new Blob([raw]).size > backupLimit) throw new Error("备份文件过大或无法读取");
  let data = JSON.parse(raw);
  const transfer=data?.format===backupFormat && data.source==="our-memories" ||
    data?.format==null && (data?.our_fitness_v1!=null || data?.our_fitness_action_profiles_v1!=null);
  if (transfer) data=memoryTransfer(data);
  const validRecords = uniqueItems(data?.records, record =>
    validBackupDate(record.date) &&
    optionalArray(record.parts, isText) && optionalArray(record.exercises, validExercise) &&
    optionalArray(record.cardio, item => isObject(item) && isText(item.type) &&
      (item.fields == null || isObject(item.fields))));
  const validProfiles = uniqueItems(data?.profiles, item => isText(item.name) && optionalArray(item.aliases, isText));
  if (data?.format !== backupFormat || data.version !== (transfer?2:1) || !validRecords || !validProfiles) {
    throw new Error("备份格式无效");
  }
  return data;
}

function backupStatus(text) {
  const status = byId("mineBackupStatus");
  if (!status) {
    if (text) toast(text);
    return;
  }
  status.textContent = text;
  status.hidden = !text;
}

function exportTrainingBackup() {
  try {
    const [records, profiles] = recordKeys.map(key => JSON.parse(localStorage.getItem(key) || "[]"));
    const text = JSON.stringify({format:backupFormat,version:1,exportedAt:new Date().toISOString(),records,profiles});
    parseBackup(text);
    const name = "Training-Diary-" + fitTodayStr() + ".json";
    if (window.TrainingDevice) {
      window.TrainingDevice.exportBackup(name,text);
      return;
    }
    const url = URL.createObjectURL(new Blob([text],{type:"application/json"}));
    Object.assign(document.createElement("a"),{href:url,download:name}).click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  } catch {
    backupStatus("无法导出备份，请检查本地记录");
  }
}

const transferKey=name=>FitnessModel.canonical(name).replace(/[\s·・_-]/gu,"");
function matchTransferAction(item,targets) {
  const normalized=transferKey(item.name);
  const exact=targets.filter(t=>transferKey(t.name)===normalized);
  if (exact.length) return exact.length===1?exact[0]:null;
  // A renamed source can have several aliases. Never guess across multiple destinations.
  const names=new Set([...item.aliases,item.name].map(transferKey).filter(Boolean));
  const matches=targets.filter(t=>t.names.some(name=>names.has(name)));
  return matches.length===1?matches[0]:null;
}
function transferPlan(data) {
  const M=FitnessModel;
  const before=recordKeys.map(key=>localStorage.getItem(key));
  const [local,profiles]=before.map(value=>JSON.parse(value || "[]"));
  const seen=new Map(local.map(row=>[row.id,row]));
  const records=data.records;
  for (const row of records) {
    if(typeof row.done!=="boolean" || (row.memo!=null && typeof row.memo!=="string")) throw Error("训练状态或备注格式错误");
    for(const ex of row.exercises||[]){
      if(!M.canonical(ex.name) || (ex.actionId!=null && !isText(ex.actionId)) ||
        (ex.label!=null && !isText(ex.label)) || !optionalArray(ex.setList,g=>isObject(g)&&optionalArray(g.drops,isObject)) ||
        (!ex.setList?.length && ex.sets!=null && (!Number.isInteger(Number(ex.sets)) || ex.sets<0 || ex.sets>300)))
        throw Error("动作或组数据格式错误");
    }
  }
  const personal=M.catalogue(local,"",profiles);
  const targets=ExerciseBook.merge(personal.filter(p=>!p.deleted)).filter(t=>!t.guide?.cardio)
    .map(t=>({...t,names:[t.name,...t.aliases,t.guide?.name,...(t.guide?.aliases||[])].map(transferKey).filter(Boolean)}));
  const source=M.catalogue(data.records,"",data.profiles);
  const declared=new Map(data.profiles.map(p=>[p.id,p]));
  const used=new Set(records.flatMap(r=>(r.exercises||[]).map(M.idOf)));
  const bySource=new Map(source.map(item=>{
    const linked=targets.find(t=>Array.isArray(t.transferKeys)&&t.transferKeys.includes(item.id))
      || targets.find(t=>t.importKey===item.id);
    const target=linked || matchTransferAction(item,targets);
    return [item.id,{item,target,profile:declared.get(item.id),
      standalone:!used.has(item.id) && declared.has(item.id) && !target}];
  }));
  const plan={before,local,profiles,targets,bySource,records:[],conflicts:[],kinds:new Map(),skipped:0};
  for(const row of records) {
    const existing=seen.get(row.id);
    if(!existing) {plan.records.push(row);continue;}
    const candidate=convertTraining(row,plan,null,existing);
    if(trainingContent(candidate)===trainingContent(existing)) plan.skipped++;
    else plan.conflicts.push({row,existing,replace:false});
  }
  plan.entries=activeEntries(plan);
  return plan;
}

function selectedRows(plan) {
  return plan.records.concat(plan.conflicts.filter(c=>c.replace).map(c=>c.row));
}
function activeEntries(plan) {
  const ids=new Set(selectedRows(plan).flatMap(row=>(row.exercises||[]).map(FitnessModel.idOf)));
  return [...plan.bySource.values()].filter(e=>e.standalone || ids.has(e.item.id));
}
function trainingContent(row) {
  // Ignore local timestamps, translated labels and derived set summaries.
  const M=FitnessModel;
  const segment=g=>[M.numeric(g?.reps),M.numeric(g?.weight)];
  return JSON.stringify([row.date,row.done,row.memo||"",[...new Set(row.parts||[])].sort(),
    (row.exercises||[]).map(ex=>[M.idOf(ex),ex.kind,ex.basis,ex.historicalMuscle??ex.muscle??"",
      M.setsOf(ex).map(g=>[segment(g),...(g?.drops||[]).map(segment)])]),
    (row.cardio||[]).map(item=>[item.type,item.name||"",Object.entries(item.fields||{}).sort(([a],[b])=>a.localeCompare(b))])]);
}
function transferKind(ex,entry) {
  const M=FitnessModel;
  const preset=entry.target?.defaults || entry.target?.guide?.defaults || entry.target?.recent || entry.item.defaults || entry.item.recent;
  const explicit=Object.hasOwn(M.kinds,ex.kind)?ex.kind:null;
  const suggested=M.weightKind(preset?.kind);
  const weighted=M.setsOf(ex).some(group=>[group,...(group.drops||[])].some(g=>M.numeric(g.weight)>0));
  const uncertain=!explicit && weighted && suggested!=="load";
  const required=uncertain && (suggested==="body" || !!entry.target?.guide || entry.profile?.defaults?.kind!==suggested);
  return {suggested,required,review:uncertain || !!explicit && explicit!==suggested,
    value:explicit || (required?"":suggested)};
}

function convertTraining(row,plan,mapping,existing) {
    const M=FitnessModel;
    const exercises=(row.exercises||[]).map((ex,i)=>{
      const id=M.idOf(ex),entry=plan.bySource.get(id);
      const action=mapping?.get(id) || entry.target || entry.item;
      const preset=action.defaults || action.recent || action.guide?.defaults || {};
      const rule=transferKind(ex,entry);
      let kind=plan.kinds.get(ex) ?? rule.value;
      const prior=existing?.exercises?.[i];
      const sourceKind=Object.hasOwn(M.kinds,ex.kind)?ex.kind:"unknown";
      if(prior && M.idOf(prior)===action.id && prior.transferDecision===sourceKind && rule.review) {
        kind=prior.kind;
        plan.kinds.set(ex,kind);
      }
      if(mapping && !Object.hasOwn(M.kinds,kind)) throw Error("请确认负重类型");
      const segment=g=>{
        for(const key of ["reps","weight"]) if(g[key]!=null && g[key]!=="" && M.numeric(g[key])===null)
          throw Error("请检查 "+row.date+" 的重量和次数");
        return {reps:M.numeric(g.reps),weight:M.numeric(g.weight)};
      };
      const setList=M.setsOf(ex).map(g=>({...segment(g),drops:(g.drops||[]).map(segment)}));
      let weight=null;
      for(const group of setList) for(const part of [group,...group.drops])
        if(part.weight!==null) weight=Math.max(weight??0,part.weight);
      // Preserve per-session overrides, but never replace the destination library defaults or aliases.
      return {name:action.name,label:action.name,actionId:action.id,defaults:action.defaults,
        ...(action.latest?{identityUpdatedAt:action.latest,aliases:[...action.aliases]}:{}),
        transferDecision:rule.review?sourceKind:undefined,
        kind,
        basis:Object.hasOwn(M.bases,ex.basis)?ex.basis:M.weightBasis(preset.basis),
        muscle:ex.muscle || preset.muscle || "",historicalMuscle:ex.historicalMuscle,beforeCorrection:ex.beforeCorrection,
        setList,sets:setList.length,reps:setList[0]?.reps??null,weight};
    });
    const cardio=(row.cardio||[]).map(item=>Object.hasOwn(M.cardioTypes,item.type)?item:
      {...item,type:"自定义",name:item.name||item.type});
    const parts=new Set(row.parts||[]);
    if(![...parts].some(part=>M.muscles.includes(part))) for(const ex of exercises){
      const muscle=ex.historicalMuscle??ex.muscle;
      if(M.muscles.includes(muscle))parts.add(muscle);
    }
    if(cardio.length) parts.add("有氧");
    return {id:row.id,date:row.date,done:row.done,parts:[...parts],exercises,cardio,memo:row.memo||"",
      _upd:Number.isFinite(row._upd)?row._upd:Date.now()};
}

function materializeTransfer(plan) {
  const M=FitnessModel, profiles=plan.profiles.map(p=>({...p})),mapping=new Map();
  for(const {item,target,manual} of activeEntries(plan)) {
    let action=target;
    if(!action) {
      const source=item.defaults || item.recent || {};
      action={id:crypto.randomUUID(),name:item.name,aliases:[...item.aliases],custom:true,importKey:item.id,
        defaults:{kind:M.weightKind(source.kind),basis:M.weightBasis(source.basis),muscle:source.muscle||""}};
      profiles.push(action);
    }
    if(manual || !target) {
      // One source can have only one destination. Several source IDs may share it.
      for(const p of profiles) {
        if(Array.isArray(p.transferKeys))p.transferKeys=p.transferKeys.filter(k=>k!==item.id);
      }
      let profile=profiles.find(p=>p.id===action.id);
      if(!profile) {
        profile={id:action.id,name:action.name,aliases:[...action.aliases],defaults:action.defaults};
        profiles.push(profile);
      }
      profile.transferKeys=[...(profile.transferKeys||[]),item.id];
    }
    mapping.set(item.id,action);
  }
  const added=plan.records.map(row=>convertTraining(row,plan,mapping));
  const updates=new Map();
  for(const {row,existing,replace} of plan.conflicts) {
    if(!replace)continue;
    const next=convertTraining(row,plan,mapping);
    next._upd=Math.max(Date.now(),next._upd,(existing._upd||0)+1);
    updates.set(row.id,next);
  }
  return [added.concat(plan.local.map(r=>updates.get(r.id)||r)),profiles];
}

function writeTrainingData(data) {
  const previous = recordKeys.map(key=>localStorage.getItem(key));
  const next = [JSON.stringify(data.records),JSON.stringify(data.profiles)];
  let written = 0;
  try {
    for (; written < recordKeys.length; written++) localStorage.setItem(recordKeys[written],next[written]);
  } catch {
    for (let i=written-1;i>=0;i--) {
      if (previous[i] === null) localStorage.removeItem(recordKeys[i]);
      else localStorage.setItem(recordKeys[i],previous[i]);
    }
    backupStatus("恢复失败，请检查可用存储空间");
    return false;
  }
  return true;
}

function transferSummary(row) {
  const M=FitnessModel;
  const movements=(row.exercises||[]).map(ex=>{
    const segment=g=>(g?.weight??"—")+" kg × "+(g?.reps??"—");
    const sets=M.setsOf(ex).map(g=>[g,...(g?.drops||[])].map(segment).join(" → ")).join(" / ");
    return [ex.name,M.kinds[ex.kind],M.bases[ex.basis],ex.historicalMuscle??ex.muscle,sets].filter(Boolean).join(" · ");
  });
  const cardio=(row.cardio||[]).map(c=>[c.name||c.type,...Object.entries(c.fields||{}).map(([k,v])=>
    (M.cardioFields[k]?.[0]||k)+" "+v)].join(" · "));
  return [row.date+" · "+(row.done?"已完成":"计划中"),(row.parts||[]).join("、"),...movements,...cardio,row.memo]
    .filter(Boolean).map(esc).join("<br>");
}

function previewTransfer(data) {
  const plan=transferPlan(data);
  const box=byId("trainingTransfer");
  if (!box || !byId("mineBackupStatus")) return;
  if (!plan.records.length && !plan.entries.length && !plan.conflicts.length) {
    backupStatus(plan.skipped?"这些训练已导入，本机数据未变动。":"没有可新增的训练或动作。");
    return;
  }
  box.innerHTML='<section class="transfer-plan" aria-labelledby="transferTitle">'+
    '<h3 id="transferTitle" tabindex="-1">合并导入预览</h3><p>来自「我们的回忆」</p>'+
    '<div class="transfer-totals" data-count aria-live="polite"></div>'+
    '<div data-conflicts></div><div data-kinds></div>'+
    '<h4 data-mapping-title>核对动作对应</h4><p data-help>点动作可改选，手动对应将用于下次导入。重量按 kg 读取。</p>'+
    '<div data-rows></div><div class="mine-buttons transfer-actions"><button class="btn ghost" type="button" data-abort>取消</button>'+
    '<button class="btn" type="button" id="transferApply">确认合并</button></div></section>';
  const rows=box.querySelector("[data-rows]"),issues=box.querySelector("[data-kinds]");
  const conflicts=box.querySelector("[data-conflicts]"),apply=byId("transferApply");
  if(plan.conflicts.length) {
    conflicts.innerHTML='<h3>同一训练有差异 · 默认保留本机</h3>'+
      plan.conflicts.map(({row,existing},i)=>{
        const a=existing._upd,b=row._upd;
        const freshness=a && b && a!==b?(b>a?"文件较新":"本机较新"):"请核对内容";
        return '<article><label><input type="checkbox" data-replace="'+i+'">'+esc(row.date)+' · 用文件替换</label>'+
          '<details><summary>'+freshness+' · 对比内容</summary><b>本机</b><p>'+transferSummary(existing)+
          '</p><b>文件</b><p>'+transferSummary(row)+'</p></details></article>';
      }).join("");
  }
  let reviews=[];
  function updateButton(){
    const pending=reviews.filter(({ex,rule})=>!(plan.kinds.get(ex)??rule.value)).length;
    apply.disabled=!!pending || !(selectedRows(plan).length || plan.entries.some(e=>!e.target));
    apply.textContent=pending?"待确认负重 "+pending+" 项":"确认合并";
  }
  function draw(){
    plan.entries=activeEntries(plan);
    const selected=selectedRows(plan),count=plan.entries.filter(e=>!e.target).length;
    const updates=selected.length-plan.records.length;
    const totals=[["新增",plan.records.length],["替换",updates],["保留",plan.skipped+plan.conflicts.length-updates]];
    box.querySelector("[data-count]").innerHTML=totals.map(([label,total])=>
      '<div><span>'+label+'</span><strong>'+total+'</strong><small>条训练</small></div>').join("");
    const help=box.querySelector("[data-help]");
    help.hidden=!plan.entries.length;
    box.querySelector("[data-mapping-title]").hidden=help.hidden;
    help.textContent="对应已有动作 "+(plan.entries.length-count)+" 个 · 新建 "+count+" 个。点动作可改选，手动对应将用于下次导入。重量按 kg 读取。";
    rows.innerHTML=plan.entries.map(({item,target},i)=>
      '<button type="button" class="transfer-row" data-index="'+i+'"><span>'+esc(item.name)+'</span><b>'+
      (target?esc(target.name):"保留为自建动作")+' ›</b></button>').join("");
    reviews=[];
    for(const row of selected) for(const ex of row.exercises||[]){
      const entry=plan.bySource.get(FitnessModel.idOf(ex));
      const rule=transferKind(ex,entry);
      if(rule.review)reviews.push({row,ex,rule});
    }
    issues.innerHTML=reviews.length?'<h3>核对负重类型</h3><p>普通负重计入容量，自重和辅助负重不计入。只调整本条训练，不改重量和次数。</p>'+
      reviews.map(({row,ex,rule},i)=>{
        const value=plan.kinds.get(ex)??rule.value;
        return '<label>'+esc(row.date+" · "+ex.name)+'<small>原记录 '+esc(FitnessModel.kinds[ex.kind]||"未指定")+
          ' · 动作库 '+FitnessModel.kinds[rule.suggested]+' · '+esc(transferSetsLabel(ex))+'</small>'+
          '<select data-kind-index="'+i+'"><option value="">请选择负重类型</option>'+
          Object.entries(FitnessModel.kinds).map(([key,label])=>'<option value="'+key+'"'+(key===value?" selected":"")+'>'+label+'</option>').join("")+'</select></label>';
      }).join(""):"";
    updateButton();
  }
  function transferSetsLabel(ex){
    const sets=FitnessModel.setsOf(ex);
    const peak=FitnessModel.measure([{kind:"load",setList:sets}]).maxWeight;
    return sets.length+" 组"+(peak==null?"":" · 最高 "+peak+" kg");
  }
  conflicts.onchange=event=>{
    const input=event.target.closest("[data-replace]");
    if(!input)return;
    plan.conflicts[Number(input.dataset.replace)].replace=input.checked;
    draw();
  };
  issues.onchange=event=>{
    const select=event.target.closest("[data-kind-index]");
    if(!select)return;
    plan.kinds.set(reviews[Number(select.dataset.kindIndex)].ex,select.value);
    updateButton();
  };
  draw();
  rows.onclick=event=>{
    const button=event.target.closest("[data-index]");
    if(!button)return;
    const entry=plan.entries[Number(button.dataset.index)];
    const old=rows.querySelector(".transfer-picker");
    old?.remove();
    if(old?.dataset.for===button.dataset.index)return;
    const picker=document.createElement("div");
    picker.className="transfer-picker";
    picker.dataset.for=button.dataset.index;
    picker.innerHTML='<input type="search" aria-label="搜索动作" placeholder="搜索动作或别名">'+
      '<button type="button" data-custom>保留为自建动作</button><div></div>';
    button.after(picker);
    const search=picker.querySelector("input"), options=picker.querySelector("div");
    function filter(){
      const term=transferKey(search.value);
      options.innerHTML=plan.targets.map((t,i)=>t.names.some(name=>name.includes(term))?
        '<button type="button" data-choice="'+i+'">'+esc(t.name)+'<small>'+esc([t.guide?.gear,t.defaults?.muscle].filter(Boolean).join(" · "))+'</small></button>':"").join("")||"没有匹配动作";
    }
    search.oninput=filter;
    filter();
    picker.onclick=e=>{
      const picked=e.target.closest("button");
      if(!picked)return;
      entry.manual=true;
      for (const row of data.records) for(const ex of row.exercises||[])
        if(FitnessModel.idOf(ex)===entry.item.id)plan.kinds.delete(ex);
      entry.target=picked.hasAttribute("data-custom")?null:plan.targets[Number(picked.dataset.choice)];
      draw();
      rows.children[Number(button.dataset.index)].focus({preventScroll:true});
    };
    picker.scrollIntoView({block:"nearest"});
  };
  box.querySelector("[data-abort]").onclick=()=>{box.replaceChildren();backupStatus("")};
  apply.onclick=()=>{
    try {
      if(!apply.isConnected || apply.disabled)return;
      if(recordKeys.some((key,i)=>localStorage.getItem(key)!==plan.before[i]))
        throw Error("本机记录已变化，请重新选择文件");
      const [records,profiles]=materializeTransfer(plan);
      if(!writeTrainingData({records,profiles}))return;
      apply.disabled=true;
      box.replaceChildren();
      renderFitness();
      closeOverlay("mineSettingsView");
      toast("已合并 "+selectedRows(plan).length+" 条训练");
    } catch(error) {backupStatus(error.message || "导入失败");}
  };
  byId("transferTitle").focus({preventScroll:true});
  box.scrollIntoView({block:"start"});
}

window.importTrainingBackup = async raw => {
  backupStatus("");
  byId("trainingTransfer")?.replaceChildren();
  let data;
  try { data = parseBackup(raw); }
  catch(error) { backupStatus(error instanceof SyntaxError?"请使用有效的 JSON 文件":error.message); return; }
  if(data.version===2) {
    try { previewTransfer(data); }
    catch { backupStatus("无法核对训练或动作资料，未修改本机数据"); }
    return;
  }
  if (!await appConfirm("恢复训练备份？",
    "确认后，文件中的 "+data.records.length+" 条训练和 "+data.profiles.length+" 条动作资料将替换本机的数据。",
    {okText:"恢复备份"})) return;

  if (!writeTrainingData(data)) return;
  renderFitness();
  closeOverlay("mineSettingsView");
  toast("备份已恢复");
};

byId("mineSettingsContent").addEventListener("change", event => {
  const keys = {unit:"training_weight_unit",numerals:"training_numerals"};
  const {name,value} = event.target;
  if (!Object.hasOwn(keys,name)) return;
  localStorage.setItem(keys[name],value);
  preferences[name] = value;
  updateMine();
  if (name === "unit") renderFitness();
});
byId("minePage").addEventListener("click", event => {
  const button = event.target.closest("[data-mine-open]");
  if (button) openMinePanel(button.dataset.mineOpen);
});
byId("mineSettingsContent").addEventListener("click", event => {
  const theme=event.target.closest("[data-use-theme]");
  if (theme) { chooseTheme(theme.dataset.useTheme); return; }
  const action = event.target.closest("[data-backup]")?.dataset.backup;
  if (action) backupStatus("");
  if (action === "export") exportTrainingBackup();
  if (action === "import") {
    if (window.TrainingDevice) window.TrainingDevice.chooseBackup();
    else byId("mineBackupFile").click();
  }
});
byId("mineBackupFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  if (file.size > backupLimit) { backupStatus("备份文件不能超过 8 MB"); return; }
  try { await window.importTrainingBackup(await file.text()); }
  catch { backupStatus("无法读取备份文件"); }
});
byId("mineSettingsClose").onclick = () => closeOverlay("mineSettingsView");
byId("mineSettingsView").onclick = event => {
  if (event.target === event.currentTarget) closeOverlay("mineSettingsView");
};
document.querySelectorAll("[data-app-version]").forEach(node=>node.textContent=versionName);
updateMine();
