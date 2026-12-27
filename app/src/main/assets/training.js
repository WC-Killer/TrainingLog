"use strict";

const FIT_LS = "our_fitness_v1";
const fitOwner = () => "";
const fitMine = record => window.FitnessModel.ownedBy(record, fitOwner());
// 只留健身房无氧的部位；「臂」拆成三头/二头。「有氧」不再是部位，单独一个开关；
// 「休息」直接去掉（不练就不用记）。旧记录里的「臂」「休息」不会丢，见 renderFitParts。
const FIT_PARTS = ["胸", "背", "腿", "肩", "三头", "二头", "核心"];
const FIT_CARDIO = "有氧";                       // 保留原有记录格式
const FIT_LEGACY_DROP = [FIT_CARDIO, "休息"];    // 这两个不再作为部位芯片出现
const loadFit = () => { try { return JSON.parse(localStorage.getItem(FIT_LS)) || []; } catch (e) { return []; } };
const saveFit = a => localStorage.setItem(FIT_LS, JSON.stringify(a));
let fitEditingId = null;
let fitEditingVersion = 0;
let fitDraftParts = [];
let fitDraftCardio = false;   // 这天有没有做有氧（日历用绿色区分）
let fitDraftExs = [];   // 表单里的动作草稿（逐组模型），结构变更时整体重绘
let fitBaseState = ""; // 表单打开时的基准内容，用来判断有没有改动

const fitProfilesKey="our_fitness_action_profiles_v1";
function loadFitProfiles() {
  try { return JSON.parse(localStorage.getItem(fitProfilesKey)) || []; }
  catch (_) { return []; }
}
function saveFitProfile(profile) {
  const profiles=loadFitProfiles().filter(item=>item.id!==profile.id);
  try {
    localStorage.setItem(fitProfilesKey,JSON.stringify([...profiles,profile]));
    return true;
  } catch (_) {
    toast("保存失败，请检查设备存储空间");
    return false;
  }
}
function isCustomFitProfile(profile) {
  // Older versions gave manually created actions a UUID without a custom flag.
  const manualId=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
  return fitMine(profile) && (profile.custom===true || manualId.test(profile.id));
}

function deleteFitAction(id) {
  const profiles=loadFitProfiles();
  const profile=profiles.find(item=>item.id===id);
  if (!profile || profile.deleted || !isCustomFitProfile(profile)) return false;
  const hasHistory=loadFit().some(row=>fitMine(row) &&
    (row.exercises || []).some(exercise=>FitnessModel.idOf(exercise)===id));
  // Keep a marker for referenced IDs so history cannot repopulate the library.
  const next=profiles.filter(item=>item.id!==id);
  if (hasHistory) next.push({...profile,deleted:true});
  try {
    localStorage.setItem(fitProfilesKey,JSON.stringify(next));
  } catch (_) {
    toast("删除失败，请检查设备存储空间");
    return false;
  }
  toast("已从动作库删除");
  return true;
}

window.FitnessUI.init({
  esc, records:loadFit, profiles:loadFitProfiles, owner:fitOwner, today:fitTodayStr,
  open:openOverlay,close:closeOverlay,confirm:appConfirm,
  canDeleteAction:id=>loadFitProfiles().some(profile=>profile.id===id&&!profile.deleted&&isCustomFitProfile(profile)),
  deleteAction:deleteFitAction,
  saveAction:(id,{name,kind,basis,muscle})=>{
    const model=window.FitnessModel, list=loadFit();
    const profiles=loadFitProfiles(), catalog=window.FitnessUI.catalog().filter(item=>!item.guide?.cardio);
    if (catalog.some(item=>item.id!==id && [...item.aliases].some(alias=>model.canonical(alias)===model.canonical(name)))) {
      toast("动作库已有这个名称");
      return false;
    }
    const previous=catalog.find(entry=>entry.id===id);
    if (id && !previous) return false;
    const actionId=id || crypto.randomUUID();
    const anchor=list.filter(record=>fitMine(record) && (record.exercises || []).some(ex=>model.idOf(ex)===id))
      .sort((a,b)=>b.date.localeCompare(a.date))[0];
    const updated=Math.max(Date.now(),(previous?.latest||0)+1,(previous?.defaults?.updatedAt||0)+1,(anchor?._upd||0)+1);
    const defaults={kind,basis,muscle,updatedAt:updated}, aliases=[...new Set([...(previous?.aliases||[]),name])];
    if (!anchor || profiles.some(item=>item.id===id)) {
      if (!saveFitProfile({id:actionId,name,aliases,latest:updated,defaults,
        importKey:previous?.importKey,transferKeys:previous?.transferKeys,
        custom:!id || previous?.custom || undefined,_author:fitOwner()||undefined})) return false;
    }
    if (anchor) {
      anchor.exercises=anchor.exercises.map(ex=>model.idOf(ex)===id ? {...ex,actionId,label:name,
        aliases,identityUpdatedAt:updated,defaults}:ex);
      anchor._upd=updated;
      if (!commitFitChanges(list,[anchor])) return false;
    }
    toast(id?"动作设置已保存":"已添加动作");
    return actionId;
  },
  correctHistory:(id,targets,field,value)=>{
    const list=loadFit(), changed=window.FitnessModel.correctHistorical(list,fitOwner(),id,targets,field,value);
    if (!changed) return "stale";
    return commitFitChanges(list,changed)?"saved":"failed";
  },
  addToDraft:addBookItems,
  enableCardio:()=>{ fitDraftCardio=true; renderFitCardio(); },
  goDate:async date=>{
    if (!await calGuardLeave(date)) return;
    setFitDay(date);
    document.getElementById("fitCal").querySelector(".cal-detail")?.scrollIntoView({block:"nearest"});
  }
});
function commitFitChanges(list,changed) {
  if (!changed.length) return false;
  for (const row of changed) {
    row._upd=Math.max(Date.now(),(row._upd||0)+1);
  }
  try { saveFit(list); } catch (_) { toast("保存失败，请检查设备存储空间"); return false; }
  renderFitness();
  return true;
}
function fitTodayStr() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function fitFmtDate(s) {
  if (!s) return "";
  const dt = new Date(s + "T00:00:00");
  return s.slice(0, 4) + "年" + (dt.getMonth() + 1) + "月" + dt.getDate() + "日";
}
// —— 逐组模型 ——
// 每个动作：{ name, setList: [{ reps, weight, drops: [{ reps, weight }] }] }
// drops 表示「这一组做完马上又做了一段」（递减组 / 休息暂停 / 21响），普通组留空。
// 旧版的统一字段 sets / reps / weight 仍然同步写入，只为旧版本客户端还能看到概要。
// 统一转成字符串：表单 input 的 value 只认字符串，拼接 HTML 也不能塞数字
function fitV2S(v) { return (v === null || v === undefined || v === "") ? "" : String(v); }
function fitNormEx(ex) {
  ex = ex || {};
  const setList = window.FitnessModel.setsOf(ex).map(group => ({
    reps: fitV2S(group?.reps), weight: fitV2S(group?.weight),
    drops: (group?.drops || []).map(segment => ({
      reps: fitV2S(segment?.reps), weight: fitV2S(segment?.weight)
    }))
  }));
  return { ...ex, name: ex.name || "", setList:setList.length?setList:fitNewEx().setList };
}
function fitSetHTML(set, actionIndex, setIndex) {
  const key = actionIndex + "," + setIndex;
  const field = (value, cls, label, kilograms) => '<span class="fit-num"><input type="number" min="0" step="any" inputmode="decimal" aria-label="' +
    label + '" class="' + cls + '" placeholder="—" value="' + esc(value ?? "") + '"' +
    (kilograms===undefined?"":' data-kilograms="'+esc(kilograms)+'"') + '></span>';
  const fields = (values, prefix) => field(weightInputValue(values.weight), "fit-wt", prefix + "重量（"+weightUnit()+"）", values.weight ?? "") +
    field(values.reps, "fit-reps", prefix + "次数");
  const menu = (attr, label, drop) =>
    '<details class="fit-editor-menu set-menu"><summary aria-label="'+label+'操作">⋯</summary><div>'+
    (drop ? "" : '<button type="button" data-addseg="'+key+'">添加递减段</button>')+
    '<button type="button" class="remove-row" '+attr+'>删除'+label+'</button></div></details>';
  const drops = (set.drops || []).map((drop, index) =>
    '<div class="fit-set drop"><span class="fit-set-no">↳</span><span class="drop-label">递减</span>' +
    fields(drop,"递减段") + menu('data-delseg="'+key+','+index+'"',"递减段",true)+'</div>').join("");
  return '<div class="fit-set"><span class="fit-set-no">'+(setIndex+1)+'</span>'+
    '<button type="button" class="fit-editor-reference" data-fit-reference disabled>—</button>'+
    fields(set,"第 "+(setIndex+1)+" 组")+menu('data-delset="'+key+'"',"第 "+(setIndex+1)+" 组",false)+'</div>'+drops;
}
function fitExRowHTML(ex, i) {
  const sets = (ex.setList || []).map((set,index) => fitSetHTML(set,i,index)).join("");
  return '<div class="fit-ex" data-i="' + i + '"><div class="fit-ex-top">' +
    '<span class="editor-index" aria-hidden="true">'+String(i+1).padStart(2,"0")+'</span><span class="editor-muscle"></span><input type="text" class="fit-ex-name" aria-label="动作名称" placeholder="动作名称" value="' + esc(ex.name || "") + '">' +
    '<details class="fit-editor-menu"><summary aria-label="动作操作">⋯</summary>' +
    '<button type="button" class="fit-edit-text" data-del="' + i + '">删除动作</button></details></div>' +
    window.FitnessUI.setupHTML() + '<div class="fit-editor-columns"><span>组</span><span>上次</span><span>重量 ('+weightUnit()+')</span><span>次数</span></div>' +
    sets + '<div class="fit-set-tools"><button type="button" class="fit-tool-sm" data-emptyset="' + i + '">＋ 加一组</button>' +
    '<button type="button" class="fit-tool-sm" data-copyset="' + i + '"' + (sets ? "" : " disabled") + '>复制上一组</button></div></div>';
}
function refreshFitReferences(onlyRow) {
  const date = document.getElementById("fitDate").value;
  const model = window.FitnessModel;
  const history = date ? loadFit() : [];
  const rows = onlyRow ? [onlyRow] : document.querySelectorAll("#fitExList .fit-ex");
  rows.forEach(row => {
    const name = row.querySelector(".fit-ex-name").value;
    const {actionId,muscle,kind,basis} = window.FitnessUI.metadata(row, name);
    const body=kind==="body";
    row.querySelector(".fit-editor-columns span:nth-child(3)").textContent=body?"自重":
      (kind==="assist"?"辅助":basis==="side"?"单侧":"重量")+" ("+weightUnit()+")";
    row.querySelectorAll(".fit-wt").forEach(field=>{
      field.placeholder=body?"自重":"—";
      field.readOnly=body && !field.value;
    });
    row.querySelector(".editor-muscle").innerHTML=muscleIcon(muscle);
    const previous = actionId && model.history(history,fitOwner(),actionId,{before:date,exclude:fitEditingId})[0];
    const groups = previous ? previous.exercises.flatMap(ex=>
      model.setsOf(ex).filter(Boolean).map(group=>({group,kind:ex.kind}))) : [];
    row.querySelectorAll("[data-fit-reference]").forEach((item,index) => {
      const prior = groups[index];
      item.disabled = !prior;
      item.textContent = "—";
      item.onclick = null;
      item.removeAttribute("aria-label");
      item.removeAttribute("title");
      if (!prior) return;
      const weight=model.numeric(prior.group.weight);
      const reps=model.numeric(prior.group.reps);
      const load=prior.kind==="body"?"自重":weight===null?"—":formatLoad(shownWeight(weight));
      item.textContent = load+" × "+(reps ?? "—");
      item.title = previous.record.date;
      item.setAttribute("aria-label","带入上次 "+window.FitnessUI.segmentText(prior.group,prior.kind));
      item.onclick=()=>{
        const group=item.closest(".fit-set");
        const field=group.querySelector(".fit-wt");
        field.value=weightInputValue(weight);
        field.defaultValue=field.value;
        field.dataset.kilograms=weight ?? "";
        group.querySelector(".fit-reps").value=reps ?? "";
        for (const input of group.querySelectorAll("input")) input.dispatchEvent(new Event("input",{bubbles:true}));
      };
    });
  });
}
// ===== 动作名历史建议 =====
// 从已有记录里取动作名（去重、最近用过的在前），点输入框弹出，输入时实时筛选
function fitNamePool() {
  return window.FitnessUI.catalog().filter(entry=>!entry.guide?.cardio);
}
function fitNameFilter(pool, q) {
  const key=FitnessModel.canonical(q);
  return pool.filter(item=>FitnessModel.canonical(item.name)!==key&&(!key||ExerciseBook.search(item,key)))
    .map(item=>item.name);
}
function addBookItems(items) {
  if(!fitFormOpen()) openNewFit();
  fitDraftFromDOM();
  const cardio=window.FitnessUI.readCardio();
  const parts=new Set(fitDraftParts);
  const added=[];
  for(const item of items) {
    if(item.guide?.cardio) {
      const type=Object.hasOwn(FitnessModel.cardioTypes,item.name)?item.name:"自定义";
      cardio.push({type,name:type==="自定义"?item.name:"",fields:{}});
      continue;
    }
    const preset=item.defaults||item.recent||item.guide?.defaults||{};
    if(preset.muscle) parts.add(preset.muscle);
    added.push({...fitNewEx(),name:item.name,actionId:item.id,label:item.name,defaults:item.defaults,
      kind:FitnessModel.weightKind(preset.kind),basis:FitnessModel.weightBasis(preset.basis),muscle:preset.muscle||""});
  }
  if(added.length) {
    const empty=ex=>!ex.name.trim()&&ex.setList.length===1&&ex.setList[0].reps===""&&
      !String(ex.setList[0].weight??"")&&!ex.setList[0].drops.length;
    if(empty(fitDraftExs.at(-1))) fitDraftExs.pop();
    fitDraftExs.push(...added);
    fitPaint();
  }
  renderFitParts([...parts,...(fitDraftCardio||cardio.length?[FIT_CARDIO]:[])]);
  if(items.some(item=>item.guide?.cardio)) window.FitnessUI.renderCardio(cardio);
  showParts(false);
  const rows=document.querySelectorAll("#fitExList .fit-ex");
  const first=added.length?rows[rows.length-added.length]:byId("fitCardioItems").lastElementChild;
  first?.scrollIntoView({block:"nearest"});
}
let fitNamePop = null, fitNameOwner = null, fitNameHideT = null, fitNameDown = null, fitNameXY = null;
function fitNameEnsurePop() {
  if (fitNamePop && document.body.contains(fitNamePop)) return fitNamePop;
  fitNamePop = document.createElement("div");
  fitNamePop.className = "fit-name-pop";
  document.body.appendChild(fitNamePop);
  // 手指按在列表上时别让输入框失焦把它关掉；抬手才选中（拖动了就不算选中）
  fitNamePop.addEventListener("pointerdown", function (e) {
    clearTimeout(fitNameHideT);
    fitNameXY = { x: e.clientX, y: e.clientY };
    fitNameDown = e.target.closest("[data-nm]");
  });
  fitNamePop.addEventListener("pointerup", function (e) {
    const it = fitNameDown;
    fitNameDown = null;
    if (!it) return;
    if (fitNameXY && Math.abs(e.clientX - fitNameXY.x) + Math.abs(e.clientY - fitNameXY.y) > 10) return; // 在滑动列表
    const v = it.getAttribute("data-nm");
    if (fitNameOwner) {
      fitNameOwner.value = v;
      fitNameOwner.dispatchEvent(new Event("input", { bubbles: true }));
    }
    fitNameHide();
  });
  return fitNamePop;
}
function fitNameHide() {
  clearTimeout(fitNameHideT);
  fitNameDown = null;
  fitNameOwner = null;
  if (fitNamePop) { fitNamePop.classList.remove("on"); fitNamePop.innerHTML = ""; }
}
function fitNamePos(input, pop) {
  const r = input.getBoundingClientRect();
  const vw = window.innerWidth || 360;
  const editor = input.closest(".fit-editor-body")?.getBoundingClientRect();
  const vh = editor?.bottom ?? window.visualViewport?.height ?? window.innerHeight;
  const topEdge = editor?.top ?? 0;
  const w = Math.max(140, Math.round(r.width));
  pop.style.width = w + "px";
  pop.style.left = Math.max(8, Math.min(Math.round(r.left), vw - w - 8)) + "px";
  pop.style.maxHeight = "210px";
  const h = Math.min(pop.scrollHeight || 210, 210);
  const below = vh - r.bottom - 10;   // 输入框下方的可用空间
  const above = r.top - topEdge - 10;
  if (below >= h || below >= above) {
    // 放下面；空间不够就压低高度，让它内部滚动
    pop.style.top = Math.round(r.bottom + 6) + "px";
    pop.style.maxHeight = Math.max(32, Math.min(210, below)) + "px";
  } else {
    const mh = Math.max(32, Math.min(210, above));
    pop.style.maxHeight = mh + "px";
    pop.style.top = Math.max(topEdge, Math.round(r.top - Math.min(h, mh) - 6)) + "px";
  }
}
function fitNameShow(input) {
  const pool = fitNamePool();
  if (!pool.length) { fitNameHide(); return; }
  const list = fitNameFilter(pool, input.value).slice(0,40);
  const pop = fitNameEnsurePop();
  fitNameOwner = input;
  if (!list.length) { pop.classList.remove("on"); pop.innerHTML = ""; return; }
  pop.innerHTML = list.map(function (n) {
    return '<div class="fit-name-item" data-nm="' + esc(n) + '">' + esc(n) + "</div>";
  }).join("");
  pop.classList.add("on");
  pop.scrollTop = 0;
  fitNamePos(input, pop);
}
function fitNameBind() {
  const box = document.getElementById("fitExList");
  if (!box) return;
  box.addEventListener("focusin", function (e) {
    const inp = e.target;
    if (!inp || !inp.classList || !inp.classList.contains("fit-ex-name")) return;
    clearTimeout(fitNameHideT);
    fitNameShow(inp);
  });
  box.addEventListener("input", function (e) {
    const inp = e.target;
    if (!inp || !inp.classList || !inp.classList.contains("fit-ex-name")) return;
    if (document.activeElement !== inp) return;
    fitNameShow(inp);
  });
  box.addEventListener("focusout", function (e) {
    const inp = e.target;
    if (!inp || !inp.classList || !inp.classList.contains("fit-ex-name")) return;
    clearTimeout(fitNameHideT);
    fitNameHideT = setTimeout(fitNameHide, 220);   // 留时间让列表先收到点击
  });
  // 页面上别处一指、或页面滚动，就把列表收起来（列表自身滚动不算）
  document.addEventListener("pointerdown", function (e) {
    if (!fitNamePop || !fitNamePop.classList.contains("on")) return;
    if (fitNamePop.contains(e.target)) return;
    if (fitNameOwner && fitNameOwner === e.target) return;
    fitNameHide();
  }, true);
  window.addEventListener("scroll", function (e) {
    if (!fitNamePop || !fitNamePop.classList.contains("on")) return;
    if (e.target && e.target.nodeType === 1 && fitNamePop.contains(e.target)) return;
    // 键盘把输入框顶上来会触发页面滚动：这时只让列表跟过去，别直接收起来
    if (fitNameOwner && document.activeElement === fitNameOwner) { fitNamePos(fitNameOwner, fitNamePop); return; }
    fitNameHide();
  }, true);
  window.addEventListener("resize", function () {
    // 键盘弹出/收起会改变视口，这里只重新定位，不能直接收起来
    if (!fitNamePop || !fitNamePop.classList.contains("on")) return;
    if (!fitNameOwner || document.activeElement !== fitNameOwner) { fitNameHide(); return; }
    fitNamePos(fitNameOwner, fitNamePop);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", function () {
      if (!fitNamePop || !fitNamePop.classList.contains("on")) return;
      if (!fitNameOwner || document.activeElement !== fitNameOwner) { fitNameHide(); return; }
      fitNamePos(fitNameOwner, fitNamePop);
    });
  }
}
function fitPaint() {
  const box = document.getElementById("fitExList");
  if (!box) return;
  fitNameHide();                                     // 重绘会把输入框换掉，旧列表必须收
  box.innerHTML = fitDraftExs.map(fitExRowHTML).join("");
  window.FitnessUI.hydrate(fitDraftExs);
  refreshFitReferences();
}
// 新建一个动作：直接带一空白组，进去就能填「次数 + 重量」，不用先点加组
function fitNewEx() { return { name: "", setList: [{ reps: "", weight: "", drops: [] }] }; }
function renderFitExs(list) {
  fitDraftExs = (list && list.length ? list : [fitNewEx()]).map(fitNormEx);
  fitPaint();
}
// 把表单当前内容收回草稿（保留空组，供增删后重绘）
function fitDraftFromDOM() {
  const rows = Array.prototype.slice.call(document.querySelectorAll("#fitExList .fit-ex"));
  fitDraftExs = rows.map(function (r) {
    const name = r.querySelector(".fit-ex-name").value;
    const sets = [];
    Array.prototype.forEach.call(r.querySelectorAll(".fit-set"), function (el) {
      const reps = el.querySelector(".fit-reps").value;
      const weight = inputKilograms(el.querySelector(".fit-wt"));
      if (el.classList.contains("drop")) {
        if (sets.length) sets[sets.length - 1].drops.push({ reps: reps, weight: weight });
      } else {
        sets.push({ reps: reps, weight: weight, drops: [] });
      }
    });
    return { name: name, setList: sets, ...window.FitnessUI.metadata(r,name) };
  });
  if (!fitDraftExs.length) fitDraftExs = [fitNewEx()];
}
// 存库用：空组丢掉，字符串转数字，同时写旧版概要以兼容
function collectFitExs() {
  const rows = Array.prototype.slice.call(document.querySelectorAll("#fitExList .fit-ex"));
  const out = [];
  rows.forEach(function (r) {
    const name = r.querySelector(".fit-ex-name").value.trim();
    const groups = [];
    r.querySelectorAll(".fit-set").forEach(el => {
      const reps = window.FitnessModel.numeric(el.querySelector(".fit-reps").value);
      const weight = window.FitnessModel.numeric(inputKilograms(el.querySelector(".fit-wt")));
      if (!el.classList.contains("drop")) {
        groups.push({reps,weight,drops:[]});
      } else if (groups.length && (reps!==null || weight!==null)) {
        groups.at(-1).drops.push({reps,weight});
      }
    });
    const setList = groups.filter(group=>group.reps!==null || group.weight!==null || group.drops.length);
    // 计划只保存实际输入的组。已选动作即使还没有组，也留到开练时填写。
    if (!setList.length && (!name || byId("fitDone").checked)) return;
    let maxW = null, firstReps = null;
    setList.forEach(function (s, si) {
      if (si === 0) firstReps = s.reps;
      for (const segment of [s,...s.drops]) {
        if (segment.weight!==null) maxW = Math.max(maxW ?? 0,segment.weight);
      }
    });
    out.push({
      name: name, setList: setList, ...window.FitnessUI.metadata(r,name),
      sets: setList.length, reps: firstReps, weight: maxW
    });
  });
  return out;
}
// 重量：整数不显示小数，否则保留一位（54 / 50.5 / 42.3）
function fitW(n) {
  const v = Math.round((+n || 0) * 10) / 10;
  return String(v);
}
function renderFitParts(sel) {
  // 传进来的是整条记录的 parts（可能含「有氧」和旧的「臂」「休息」）：
  // 有氧单独处理，其他旧版部位保留为可选项。
  // 免得编辑旧记录时它被默默吃掉。
  var arr = (sel || []).slice();
  fitDraftCardio = arr.indexOf(FIT_CARDIO) >= 0;
  fitDraftParts = arr.filter(function (p) { return FIT_LEGACY_DROP.indexOf(p) < 0; });
  var box = document.getElementById("fitParts");
  if (box) {
    var extra = fitDraftParts.filter(function (p) { return FIT_PARTS.indexOf(p) < 0; });
    box.innerHTML = FIT_PARTS.concat(extra).map(function (p) {
      const selected = fitDraftParts.includes(p);
      return '<button type="button" class="fit-part' + (selected ? " on" : "") +
        '" aria-pressed="' + selected + '" data-part="' + esc(p) + '">' + esc(p) + "</button>";
    }).join("");
  }
  renderFitCardio();
}
function updatePartLabel() {
  const parts=fitDraftParts.concat(fitDraftCardio ? ["有氧"] : []);
  byId("chooseParts").textContent=parts.length ? parts.join(" · ") : "选择部位";
}
function showParts(open) {
  byId("editorParts").hidden=!open;
  byId("chooseParts").setAttribute("aria-expanded",String(open));
}
byId("chooseParts").onclick=()=>showParts(byId("editorParts").hidden);
function renderFitCardio() {
  updatePartLabel();
  var el = document.getElementById("fitCardio");
  if (!el) return;
  el.classList.toggle("on", !!fitDraftCardio);
  el.setAttribute("aria-pressed", String(!!fitDraftCardio));
}
// 计数口径（用户定）：选了部位 → 无氧 +1；勾了有氧 → 有氧 +1。
// 两样都勾的那天两个数都 +1，但「累计训练」只按记录条数算一次，不会重复。
function fitHasIronRecord(x) {
  return !!x?.exercises?.length || ((x && x.parts) || []).some(function (p) { return p !== FIT_CARDIO && p !== "休息"; });
}
function fitHasCardioRecord(x) {
  return !!x?.cardio?.length || ((x && x.parts) || []).indexOf(FIT_CARDIO) >= 0;
}
function renderFitness() {
  calRender();
  window.FitnessUI.refresh();
}
function setFitDay(date, animate = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const [year,month]=date.split("-").map(Number);
  Object.assign(calendar,{year,month:month-1,selected:date,picking:false,animate});
  calRender();
}
function resetFitForm() {
  fitEditingId = null;
  document.getElementById("fitSaveError").textContent="";
  document.getElementById("fitDate").value = calendar.selected || fitTodayStr();
  renderFitParts([]);
  window.FitnessUI.renderCardio([]);
  renderFitExs([]);
  document.getElementById("fitMemo").value = "";
  document.getElementById("fitDone").checked = false;
  document.getElementById("fitMemoSection").open = false;
  const dr = document.getElementById("fitDelReq");
  if (dr) dr.classList.add("hidden");
  fitMarkClean();
}
let fitClosingPrompt = false;
let fitEditorScroll = 0;
function showFitForm(title) {
  const editor = document.getElementById("fitForm");
  document.getElementById("fitEditorTitle").textContent = title;
  fitEditorScroll = document.getElementById("trainingScroll").scrollTop;
  showParts(!fitEditingId);
  openOverlay("fitForm");
  updateFitEditorViewport();
  editor.querySelector(".fit-editor-body").scrollTop = 0;
  document.getElementById("fitEditorBack").focus({preventScroll:true});
}
function openNewFit(date = calendar.selected || fitTodayStr()) {
  if (fitFormOpen()) return;
  resetFitForm();
  document.getElementById("fitDate").value = date;
  fitMarkClean();
  showFitForm("记录训练");
}
function closeFitForm() {
  fitNameHide();
  window.FitnessUI.closeSelect();
  closeOverlay("fitForm", () => {
    document.getElementById("trainingScroll").scrollTop = fitEditorScroll;
  });
}
async function requestFitClose() {
  if (!fitFormOpen() || fitClosingPrompt) return;
  if (window.FitnessUI.closeSelect(true)) return;
  if (fitNamePop?.classList.contains("on")) { fitNameHide(); return; }
  fitClosingPrompt = true;
  try {
    if (await fitConfirmDiscard("退出编辑")) closeFitForm();
  } finally { fitClosingPrompt = false; }
}
function updateFitEditorViewport() {
  if (!fitFormOpen()) return;
  const editor = document.getElementById("fitForm");
  const viewport = window.visualViewport;
  editor.style.setProperty("--fit-editor-top", (viewport?.offsetTop || 0) + "px");
  editor.style.setProperty("--fit-editor-height", (viewport?.height || innerHeight) + "px");
  const field = document.activeElement, body = editor.querySelector(".fit-editor-body");
  if (body.contains(field) && field.matches("input,textarea")) {
    const box = body.getBoundingClientRect(), rect = field.getBoundingClientRect();
    if (rect.bottom > box.bottom - 8) body.scrollTop += rect.bottom - box.bottom + 8;
    else if (rect.top < box.top + 8) body.scrollTop += rect.top - box.top - 8;
  }
}
function openFitEdit(id) {
  const x = loadFit().find(a => a.id === id);
  if (!x || !fitMine(x)) return;
  fitEditingId = id;
  fitEditingVersion=x._upd||0;
  document.getElementById("fitSaveError").textContent="";
  document.getElementById("fitDate").value = x.date;
  renderFitParts(x.parts || []);
  window.FitnessUI.renderCardio(x.cardio || []);
  renderFitExs((x.exercises || []).map(ex=>({...ex,actionId:window.FitnessModel.idOf(ex)})));
  document.getElementById("fitMemo").value = x.memo || "";
  document.getElementById("fitDone").checked = !!x.done;
  document.getElementById("fitMemoSection").open = !!x.memo;
  const dr = document.getElementById("fitDelReq");
  if (dr) dr.classList.remove("hidden");
  fitMarkClean();
  showFitForm("编辑训练");
}
// —— 未保存判断：快照对比（日期 / 部位 / 动作 / 备注 / 已完成）——
function fitFormState() {
  const g = id => document.getElementById(id);
  return JSON.stringify({
    date: g("fitDate") ? g("fitDate").value : "",
    parts: fitDraftParts.slice().sort(),
    cardio: !!fitDraftCardio,
    cardioItems: window.FitnessUI.readCardio(),
    exs: [...document.querySelectorAll("#fitExList input")].map(input=>[input.value,input.validity.badInput]),
    memo: g("fitMemo") ? g("fitMemo").value : "",
    done: !!(g("fitDone") && g("fitDone").checked)
  });
}
function fitMarkClean() { fitBaseState = fitFormState(); }
function fitFormOpen() {
  const f = document.getElementById("fitForm");
  return !!f && !f.classList.contains("hidden") && !f.classList.contains("closing");
}
function fitDirty() { return fitFormOpen() && fitFormState() !== fitBaseState; }
async function fitConfirmDiscard(what) {
  if (!fitFormOpen() || !fitDirty()) return true;
  return await appConfirm("这条健身记录还没保存",
    what + "，刚才填的内容就会丢掉。想留着就先点「保存训练」。",
    { okText: "不保存", cancelText: "继续编辑" });
}
async function copyLastFit() {
  const arr = loadFit().slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const pool = arr.filter(x => x.id !== fitEditingId && x.done && fitMine(x) && x.date < document.getElementById("fitDate").value && (x.exercises || []).length);
  let src = null;
  if (fitDraftParts.length) src = pool.find(x => (x.parts || []).some(p => fitDraftParts.indexOf(p) >= 0));
  if (!src) src = pool[0];
  if (!src) { toast("还没有可参考的历史训练"); return; }
  const replacing=[...document.querySelectorAll("#fitExList input:not([type=hidden])")].some(field=>field.value.trim());
  const description=fitFmtDate(src.date)+" 的动作、组次、重量和递减段。"+(replacing?"会替换本次已填的动作和组次。":"");
  if (!await appConfirm("照上次练",description,{okText:replacing?"替换本次动作":"带入上次动作"})) return;
  if (!fitDraftParts.length && src.parts) renderFitParts(src.parts.filter(part=>part!==FIT_CARDIO).concat(fitDraftCardio?[FIT_CARDIO]:[]));
  renderFitExs((src.exercises || []).map(e => ({ ...e, actionId: window.FitnessModel.idOf(e) })));
  toast("已填入上次的训练");
}
if (document.getElementById("fitParts")) {
  fitNameBind();   // 动作名输入框的历史建议
  document.getElementById("fitParts").addEventListener("click", e => {
    const p = e.target.closest("[data-part]");
    if (!p) return;
    const v = p.getAttribute("data-part");
    const i = fitDraftParts.indexOf(v);
    if (i >= 0) fitDraftParts.splice(i, 1); else fitDraftParts.push(v);
    p.setAttribute("aria-pressed", String(p.classList.toggle("on")));
    updatePartLabel();
    refreshFitReferences();
  });
  const fitCardioEl = document.getElementById("fitCardio");
  if (fitCardioEl) fitCardioEl.addEventListener("click", () => {
    if (fitDraftCardio && window.FitnessUI.readCardio().length) {
      toast("已添加有氧项目，移除项目后可取消标记");
      return;
    }
    fitDraftCardio = !fitDraftCardio;
    renderFitCardio();
  });
  document.getElementById("fitAddEx").addEventListener("click", () => {
    fitDraftFromDOM();
    fitDraftExs.push(fitNewEx());
    fitPaint();
    try {
      const ns = document.querySelectorAll("#fitExList .fit-ex-name");
      if (ns.length) ns[ns.length - 1].focus();
    } catch (e) {}
  });
  document.getElementById("fitExList").addEventListener("click", e => {
    const t = e.target;
    const summary=t.closest(".fit-editor-menu summary");
    if (summary) {
      const viewport=summary.closest(".fit-editor-body").getBoundingClientRect();
      const anchor=summary.getBoundingClientRect();
      summary.parentElement.classList.toggle("open-above",viewport.bottom-anchor.bottom<116 && anchor.top-viewport.top>116);
      return;
    }
    // 删整个动作
    const del = t.closest("[data-del]");
    if (del) {
      fitDraftFromDOM();
      fitDraftExs.splice(parseInt(del.getAttribute("data-del"), 10), 1);
      if (!fitDraftExs.length) fitDraftExs = [fitNewEx()];
      fitPaint();
      return;
    }
    // 删一组（连它下面的递减段一起）
    const delSet = t.closest("[data-delset]");
    if (delSet) {
      const p = delSet.getAttribute("data-delset").split(",");
      fitDraftFromDOM();
      const ex = fitDraftExs[+p[0]];
      if (ex) { ex.setList.splice(+p[1], 1); fitPaint(); }
      return;
    }
    // 删掉一组里的某个递减段
    const delSeg = t.closest("[data-delseg]");
    if (delSeg) {
      const p = delSeg.getAttribute("data-delseg").split(",");
      fitDraftFromDOM();
      const ex = fitDraftExs[+p[0]];
      const st = ex && ex.setList[+p[1]];
      if (st) { st.drops.splice(+p[2], 1); fitPaint(); }
      return;
    }
    // 这一组再接着做一段（递减组 / 休息暂停）
    const addSeg = t.closest("[data-addseg]");
    if (addSeg) {
      const p = addSeg.getAttribute("data-addseg").split(",");
      fitDraftFromDOM();
      const ex = fitDraftExs[+p[0]];
      const st = ex && ex.setList[+p[1]];
      if (!st) return;
      st.drops = st.drops || [];
      if (st.drops.length >= 3) { toast("一组最多记 3 段"); return; }
      st.drops.push({ reps: "", weight: "" });
      fitPaint();
      return;
    }
    // 复制最后一组
    const copySet = t.closest("[data-copyset]");
    if (copySet) {
      fitDraftFromDOM();
      const ex = fitDraftExs[parseInt(copySet.getAttribute("data-copyset"), 10)];
      if (ex && ex.setList.length) {
        const last = ex.setList[ex.setList.length - 1];
        ex.setList.push({ reps: last.reps, weight: last.weight, drops: [] });
        fitPaint();
      }
      return;
    }
    // 空白一组
    const emptySet = t.closest("[data-emptyset]");
    if (emptySet) {
      fitDraftFromDOM();
      const ex = fitDraftExs[parseInt(emptySet.getAttribute("data-emptyset"), 10)];
      if (ex) {
        ex.setList.push({ reps: "", weight: "", drops: [] });
        fitPaint();
        const index=Number(emptySet.dataset.emptyset);
        byId("fitExList").children[index].querySelectorAll(".fit-set:not(.drop) .fit-wt").item(ex.setList.length-1)?.focus();
      }
      return;
    }
  });
  document.getElementById("fitCopyLast").addEventListener("click", copyLastFit);
  document.getElementById("fitAddToggle").addEventListener("click", () => {
    openNewFit(byId("fitRecordPanel").hidden ? fitTodayStr() : calendar.selected);
  });
  document.getElementById("fitCancel").addEventListener("click", () => requestFitClose());
  document.getElementById("fitEditorBack").addEventListener("click", () => requestFitClose());
  window.visualViewport?.addEventListener("resize", updateFitEditorViewport);
  window.visualViewport?.addEventListener("scroll", updateFitEditorViewport);
  document.addEventListener("pointerdown", event => {
    if (!fitFormOpen()) return;
    for (const menu of document.querySelectorAll(".fit-editor-menu[open]")) {
      if (!menu.contains(event.target)) menu.open = false;
    }
  });
  document.getElementById("fitDate").addEventListener("change", () => refreshFitReferences());
  document.getElementById("fitExList").addEventListener("input", event => {
    if (event.target.matches(".fit-ex-name")) refreshFitReferences(event.target.closest(".fit-ex"));
  });
  document.getElementById("fitForm").addEventListener("input",event=>{
    event.target.removeAttribute("aria-invalid");
    const error=event.target.parentElement.querySelector(".fit-field-error");
    if (error) {
      if (event.target.getAttribute("aria-describedby")===error.id) event.target.removeAttribute("aria-describedby");
      error.remove();
    }
    document.getElementById("fitSaveError").textContent="";
    const rowError=event.target.closest(".fit-ex")?.querySelector("[data-fit-row-error]");
    if (rowError) rowError.textContent="";
  });
  document.getElementById("fitSave").addEventListener("click", () => {
    const date = document.getElementById("fitDate").value;
    const saveError=text=>{document.getElementById("fitSaveError").textContent=text;};
    const invalid=document.querySelector("#fitForm input:invalid");
    if (invalid) {
      invalid.setAttribute("aria-invalid","true");
      if (!invalid.parentElement.querySelector(".fit-field-error")) {
        const hint=document.createElement("small");
        hint.className="fit-field-error";
        hint.id="fitInvalidFieldMessage";
        hint.textContent=invalid.validationMessage;
        invalid.parentElement.append(hint);
        invalid.setAttribute("aria-describedby",hint.id);
      }
      invalid.focus();
      invalid.scrollIntoView({block:"center"});
      return;
    }
    const unnamed=[...document.querySelectorAll("#fitExList .fit-ex")].find(row=>
      !row.querySelector(".fit-ex-name").value.trim() && [...row.querySelectorAll(".fit-set input")].some(field=>field.value));
    if (unnamed) {
      unnamed.querySelector("[data-fit-row-error]").textContent="请为这组数据填写动作名。";
      const field=unnamed.querySelector(".fit-ex-name");
      field.focus();
      field.scrollIntoView({block:"center"});
      return;
    }
    const exs = collectFitExs();
    if (byId("fitDone").checked) {
      const missing=[...document.querySelectorAll("#fitExList .fit-ex")].find(row=>
        row.querySelector(".fit-ex-name").value.trim() && ![...row.querySelectorAll(".fit-set input")].some(input=>input.value));
      if(missing) {
        missing.querySelector("[data-fit-row-error]").textContent="填写训练数据，或移除未练的动作。";
        const field=missing.querySelector(".fit-reps");
        field?.focus();
        field?.scrollIntoView({block:"center"});
        return;
      }
    }
    const cardio = window.FitnessUI.readCardio();
    const memo = document.getElementById("fitMemo").value.trim();
    if (!date) { saveError("请选择训练日期。"); return; }
    if (!fitDraftParts.length && !fitDraftCardio && !cardio.length && !exs.length && !memo) { saveError("请填写动作、部位、有氧或备注。"); return; }
    const wasEdit = !!fitEditingId;
    // 保留有氧标记供日历显示使用
    const partsOut = fitDraftParts.slice().concat(fitDraftCardio || cardio.length ? [FIT_CARDIO] : []);
    const nowTs = Date.now();
    const obj = {
      id: fitEditingId || ("fit_" + crypto.randomUUID()),
      date: date, parts: partsOut, exercises: exs, cardio, memo: memo,
      done: !!document.getElementById("fitDone").checked,
      _upd: nowTs
    };
    const arr = loadFit();
    if (wasEdit) {
      const idx = arr.findIndex(x => x.id === fitEditingId);
      if (idx < 0 || !fitMine(arr[idx])) { saveError("这条记录已不可编辑。"); return; }
      if ((arr[idx]._upd||0)!==fitEditingVersion) { saveError("这条记录已在其他位置更新。当前输入仍保留，请核对新记录再修改。"); return; }
      for(const ex of obj.exercises) {
        const previous=arr[idx].exercises?.filter(old=>old.actionId===ex.actionId);
        if(previous?.length===1 && previous[0].transferDecision && previous[0].kind===ex.kind)
          ex.transferDecision=previous[0].transferDecision;
      }
      obj._upd = Math.max(nowTs,(arr[idx]._upd || 0)+1);
      arr[idx] = obj;
    } else {
      arr.unshift(obj);
    }
    try { saveFit(arr); } catch (_) { saveError("保存失败，请检查设备存储空间后重试。"); return; }
    if (byId("fitRecordPanel").hidden) {
      FitnessUI.selectPage("record");
      fitEditorScroll=0;
    }
    if (date !== calendar.selected) {
      fitEditorScroll = 0;
      setFitDay(date);
    }
    closeFitForm();
    renderFitness();
    toast(wasEdit ? "已保存修改" : "已记录训练");
  });
  const fitDelBtn = document.getElementById("fitDelReq");
  if (fitDelBtn) {
    fitDelBtn.addEventListener("click", async () => {
      const id = fitEditingId;
      if (!id) return;
      if (!(await appConfirm("删除这条健身记录？", "删除后可在提示条短时撤销。"))) return;
      const records=loadFit(), record=records.find(x=>x.id===id);
      if (!record || !fitMine(record)) return;
      if ((record._upd || 0) !== fitEditingVersion) {
        toast("这条记录已在其他位置更新，请重新打开");
        return;
      }
      try { saveFit(records.filter(x => x.id !== id)); }
      catch (_) { toast("删除失败，请检查设备存储空间"); return; }
      closeFitForm();
      renderFitness();
      showSnackbar({text:"已删除健身记录",actionLabel:"撤销",onAction:()=>{
        const restored=loadFit();
        if (restored.some(item=>item.id===id) || !fitMine(record)) return;
        const item={...record,_upd:Math.max(Date.now(),(record._upd||0)+1)};
        try {
          saveFit(restored.concat(item));
        } catch (_) { toast("恢复失败，请检查设备存储空间"); return; }
        renderFitness();
      }});
    });
  }
}
