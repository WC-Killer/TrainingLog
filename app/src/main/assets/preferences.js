"use strict";

const themes = {paper:"纸刊", graphite:"青柠", sakura:"樱花", ocean:"海洋", mint:"薄荷", sunset:"日落"};
const modes = {system:"跟随系统", light:"浅色", dark:"深色"};
const numeralStyles = {serif:"衬线", sans:"无衬线", mono:"等宽"};
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const previousTheme = localStorage.getItem("our_theme");
const preferences = {
  theme: Object.hasOwn(themes,previousTheme) ? previousTheme : "paper",
  mode: localStorage.getItem("training_color_mode") || (previousTheme === "midnight" ? "dark" : "system"),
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

function currentMode() {
  return Object.hasOwn(modes, preferences.mode) ? preferences.mode : "system";
}

function applyAppearance() {
  const mode = currentMode();
  const isDark = mode === "dark" || (mode === "system" && systemDark.matches);
  const theme = Object.hasOwn(themes, preferences.theme) ? preferences.theme : "paper";
  const root = document.documentElement;
  root.dataset.theme = isDark ? "midnight" : theme;
  root.dataset.dark = String(isDark);
  root.dataset.palette = theme;
  const numerals = Object.hasOwn(numeralStyles,preferences.numerals) ? preferences.numerals : "serif";
  root.dataset.numerals = numerals;
  byId("mineNumerals").textContent = numeralStyles[numerals];
  window.TrainingDevice?.appearance(isDark, getComputedStyle(root).getPropertyValue("--bg").trim());
  byId("mineAppearance").textContent = themes[theme] + " · " + modes[mode];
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
  const radio=(name,value,selected)=>'<input type="radio" name="'+name+'" value="'+value+'"'+(selected===value?" checked":"")+'>';
  const modesHTML=Object.entries(modes).map(([id,name])=>'<label>'+radio("mode",id,currentMode())+'<span>'+name+'</span></label>').join("");
  const themesHTML=Object.entries(themes).map(([id,name])=>
    '<label class="palette-row" data-palette="'+id+'">'+
    '<span class="palette-sample" aria-hidden="true"><i></i><i></i><i></i><b>＋</b></span>'+
    '<span class="palette-name">'+name+'</span>'+radio("theme",id,preferences.theme)+'</label>').join("");
  return '<h3>显示模式</h3><div class="mode-switch">'+modesHTML+'</div><h3>主题颜色</h3><div class="palette-list">'+themesHTML+'</div>';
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
    render: () => '<div class="card"><p>训练日记备份会替换本机数据。「我们的回忆」健身文件会先核对动作，再合并导入。</p>'+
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
  const seen=new Set(local.map(row=>row.id));
  const records=data.records.filter(row=>!seen.has(row.id));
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
  const used=new Set(records.flatMap(r=>(r.exercises||[]).map(M.idOf)));
  // Skipped records need no decision. Only declared custom actions still travel when no record uses them.
  const declared=new Set(data.profiles.map(p=>p.id));
  const entries=source.map(item=>{
    const linked=targets.find(t=>t.importKey===item.id);
    const target=linked || matchTransferAction(item,targets);
    return {item,target,needed:used.has(item.id)};
  }).filter(entry=>entry.needed || (!entry.target && declared.has(entry.item.id)));
  return {before,local,profiles,records,targets,entries,skipped:data.records.length-records.length};
}

function materializeTransfer(plan) {
  const M=FitnessModel;
  const profiles=plan.profiles.slice(), mapping=new Map();
  for (const {item,target} of plan.entries) {
    let action=target;
    if(!action) {
      const source=item.defaults || item.recent || {};
      action={id:crypto.randomUUID(),name:item.name,aliases:[...item.aliases],custom:true,importKey:item.id,
        defaults:{kind:M.weightKind(source.kind),basis:M.weightBasis(source.basis),muscle:source.muscle||""}};
      profiles.push(action);
    }
    mapping.set(item.id,action);
  }
  const records=plan.records.map(row=>{
    const exercises=(row.exercises||[]).map(ex=>{
      const action=mapping.get(M.idOf(ex));
      const preset=action.defaults || action.recent || action.guide?.defaults || {};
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
        kind:Object.hasOwn(M.kinds,ex.kind)?ex.kind:M.weightKind(preset.kind),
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
  });
  return [records.concat(plan.local),profiles];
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

function previewTransfer(data) {
  const plan=transferPlan(data);
  const box=byId("trainingTransfer");
  if (!box || !byId("mineBackupStatus")) return;
  if (!plan.records.length && !plan.entries.length) {
    backupStatus(plan.skipped?"这些训练已导入，本机数据未变动。":"没有可新增的训练或动作。");
    return;
  }
  const summary=()=>{
    const count=plan.entries.filter(e=>!e.target).length;
    return "新增 "+plan.records.length+" 条训练（含 "+plan.records.filter(r=>!r.done).length+" 条计划），跳过 "+plan.skipped+
      " 条同编号记录。对应已有动作 "+(plan.entries.length-count)+" 个，新建 "+count+" 个。";
  };
  box.innerHTML='<section class="transfer-plan"><h3>从我们的回忆导入</h3><p data-count></p>'+
    (plan.entries.length?'<p>点动作可改选。已填的负重类型、单双侧和组次保留，缺失属性沿用所选动作设置。重量按 kg 读取。</p>':'')+
    '<div data-rows></div><div class="mine-buttons"><button class="btn ghost" type="button" data-abort>取消</button>'+
    '<button class="btn" type="button" id="transferApply">确认合并</button></div></section>';
  const rows=box.querySelector("[data-rows]");
  const draw=()=>{
    box.querySelector("[data-count]").textContent=summary();
    rows.innerHTML=plan.entries.map(({item,target},i)=>
      '<button type="button" class="transfer-row" data-index="'+i+'"><span>'+esc(item.name)+'</span><b>'+
      (target?esc(target.name):"保留为自建动作")+' ›</b></button>').join("");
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
      entry.target=picked.hasAttribute("data-custom")?null:plan.targets[Number(picked.dataset.choice)];
      draw();
      rows.children[Number(button.dataset.index)].focus({preventScroll:true});
    };
    picker.scrollIntoView({block:"nearest"});
  };
  box.querySelector("[data-abort]").onclick=()=>{box.replaceChildren();backupStatus("")};
  const apply=byId("transferApply");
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
      toast("已合并 "+plan.records.length+" 条训练");
    } catch(error) {backupStatus(error.message || "导入失败");}
  };
  box.scrollIntoView({block:"nearest"});
}

window.importTrainingBackup = async raw => {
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
    "将以文件中的 "+data.records.length+" 条训练和 "+data.profiles.length+" 条动作资料替换当前本地数据。",
    {okText:"恢复备份"})) return;

  if (!writeTrainingData(data)) return;
  renderFitness();
  closeOverlay("mineSettingsView");
  toast("备份已恢复");
};

byId("mineSettingsContent").addEventListener("change", event => {
  const keys = {theme:"our_theme",mode:"training_color_mode",unit:"training_weight_unit",numerals:"training_numerals"};
  const {name,value} = event.target;
  if (!Object.hasOwn(keys,name)) return;
  if (name==="theme") localStorage.setItem(keys.mode,currentMode());
  localStorage.setItem(keys[name],value);
  preferences[name] = value;
  updateMine();
  if (name === "unit") renderFitness();
});
byId("minePage").addEventListener("click", event => {
  const button = event.target.closest("[data-mine-open]");
  if (button) openMinePanel(button.dataset.mineOpen);
  else if (event.target.closest('a[href="/check-update"]') && !window.TrainingDevice) {
    event.preventDefault();
    window.open("https://github.com/WC-Killer/TrainingLog/releases/latest","_blank","noopener,noreferrer");
  }
});
byId("mineSettingsContent").addEventListener("click", event => {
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
systemDark.addEventListener("change",applyAppearance);
updateMine();
