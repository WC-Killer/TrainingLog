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
    render: () => '<div class="card"><p>恢复备份会替换本机的训练和动作。</p>'+
      '<div class="mine-buttons"><button type="button" class="btn" data-backup="export">导出备份</button>'+
      '<button type="button" class="btn ghost" data-backup="import">选择备份文件</button></div>'+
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

function parseBackup(raw) {
  if (!isText(raw) || new Blob([raw]).size > backupLimit) throw new Error("备份文件过大或无法读取");
  const data = JSON.parse(raw);
  const validRecords = uniqueItems(data?.records, record =>
    validBackupDate(record.date) &&
    optionalArray(record.parts, isText) && optionalArray(record.exercises, validExercise) &&
    optionalArray(record.cardio, item => isObject(item) && isText(item.type) &&
      (item.fields == null || isObject(item.fields))));
  const validProfiles = uniqueItems(data?.profiles, item => isText(item.name) && optionalArray(item.aliases, isText));
  if (data?.format !== backupFormat || data.version !== 1 || !validRecords || !validProfiles) {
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

window.importTrainingBackup = async raw => {
  let data;
  try { data = parseBackup(raw); }
  catch { backupStatus("无法恢复，请选择有效的训练日记备份"); return; }
  if (!await appConfirm("恢复训练备份？",
    "将以文件中的 "+data.records.length+" 条训练和 "+data.profiles.length+" 条动作资料替换当前本地数据。",
    {okText:"恢复备份"})) return;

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
    return;
  }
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
