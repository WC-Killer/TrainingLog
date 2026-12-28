"use strict";

var CAL_WEEK = ["一", "二", "三", "四", "五", "六", "日"];
function fitCalMarks() {
  var base = {}, cardioDay = {};
  // 同一天按优先级展示主标记。
  var rank = { "cal-fit-cardio-plan": 1, "cal-fit-plan": 2, "cal-fit-cardio": 3, "cal-fit": 4 };
  loadFit().forEach(function (x) {
    if (!x || !x.date) return;
    var hasCardio = fitHasCardioRecord(x);
    var cardioOnly = hasCardio && !fitHasIronRecord(x);
    if (hasCardio) cardioDay[x.date] = 1;
    var cls = x.done
      ? (cardioOnly ? "cal-fit-cardio" : "cal-fit")
      : (cardioOnly ? "cal-fit-cardio-plan" : "cal-fit-plan");
    if (!base[x.date] || rank[cls] > rank[base[x.date]]) base[x.date] = cls;
  });
  // 同一天还有有氧时，附加有氧圆点。
  var m = {};
  Object.keys(base).forEach(function (d) {
    var strength = (base[d] === "cal-fit" || base[d] === "cal-fit-plan");
    m[d] = base[d] + ((strength && cardioDay[d]) ? " cal-has-cardio" : "");
  });
  return m;
}

const initialDate = new Date();
const calendar = {
  year: initialDate.getFullYear(),
  month: initialDate.getMonth(),
  selected: fitTodayStr(),
  pickerYear: initialDate.getFullYear(),
  picking: false,
  expanded: false,
  animate: false,
};

function calendarDate(year, month, day) {
  return year + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function calRender() {
  const {year, month, selected, pickerYear, picking, animate} = calendar;
  const today = fitTodayStr();
  const marks = fitCalMarks();
  const monthView = calendar.expanded || picking;
  const start = new Date(selected+"T12:00:00");
  if (monthView) start.setDate(1);
  const offset = (start.getDay()+6)%7;
  const count = monthView ? new Date(year,month+1,0).getDate() : 7;
  let cells = monthView ? '<span class="cal-cell cal-blank"></span>'.repeat(offset) : "";
  if (!monthView) start.setDate(start.getDate()-offset);
  for (let index=0; index<count; index++) {
    const day = start.getDate();
    const date = calendarDate(start.getFullYear(),start.getMonth(),day);
    start.setDate(day+1);
    const status = marks[date]?.split(" ")[0];
    const label = {"cal-fit":"力量已完成", "cal-fit-plan":"计划力量", "cal-fit-cardio":"有氧已完成", "cal-fit-cardio-plan":"计划有氧"}[status];
    const accessibleDate = [date, date === today && "今天", label, marks[date]?.includes("cal-has-cardio") && "含有氧"].filter(Boolean).join("，");
    const classes = ["cal-cell", marks[date], date === today && "cal-today",
      date === selected && "cal-sel", date === selected && animate && "cal-sel-anim"];
    cells += '<button type="button" class="' + classes.filter(Boolean).join(" ") +
      '" data-cal-day="' + date + '" aria-label="' + accessibleDate + '" aria-pressed="' +
      (date === selected) + '"><i class="cal-num">' + day + '</i></button>';
  }

  let picker = "";
  if (picking) {
    const months = Array.from({length: 12}, (_, index) =>
      '<button type="button" class="cal-mon' + (pickerYear === year && index === month ? ' on' : '') +
      '" data-cal-mon="' + index + '">' + (index + 1) + '月</button>').join("");
    picker = '<div class="cal-pick"><div class="cal-pick-y">' +
      '<button type="button" class="cal-nav" data-cal-year="-1" aria-label="上一年">‹</button>' +
      '<span class="cal-py">' + pickerYear + ' 年</span>' +
      '<button type="button" class="cal-nav" data-cal-year="1" aria-label="下一年">›</button>' +
      '</div><div class="cal-mons">' + months + '</div></div>';
  }
  const period = monthView ? "月" : "周";
  const toggle = '<button type="button" class="cal-title" data-cal-expand aria-expanded="'+monthView+'">'+
    (year===new Date().getFullYear()?"":year+'年')+(month+1)+'月<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>';
  const arrow = (dir,label,path) => '<button type="button" class="cal-nav" data-cal-nav="'+dir+
    '" aria-label="'+label+period+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg></button>';
  byId("pageKicker").dataset.period = year+" 年 "+(month+1)+" 月";
  if (byId("screenTitle").closest(".app-header").dataset.screen==="record") {
    byId("pageKicker").textContent=byId("pageKicker").dataset.period;
  }
  byId("calendarControls").innerHTML=arrow(-1,"上一","m15 6-6 6 6 6")+toggle+arrow(1,"下一","m9 6 6 6-6 6");
  const controls = selected===today ? "" : '<button type="button" class="cal-back" data-cal-today>回到今天</button>';
  const tools = monthView ? '<div class="calendar-tools">'+
    '<button type="button" data-cal-pick aria-expanded="'+picking+'">'+(picking?"返回日期":"选择年月")+'</button>'+
    '<button type="button" data-fit-cal-help aria-haspopup="dialog" aria-controls="fitCalHelpView">标记说明</button></div>' : "";
  const days = '<div class="cal-week">'+CAL_WEEK.map((day,index)=>'<span class="'+(!monthView && index===offset?"selected-day":"")+'">'+day+'</span>').join("")+
    '</div><div class="cal-grid">'+cells+'</div>';
  byId("fitCal").innerHTML = '<div class="calendar-days'+(monthView?" month-view":" week-view")+'">'+
    (picking?picker:days)+'</div>'+(monthView || selected!==today ? controls : "")+tools+fitDayDetailHTML(selected);
  calendar.animate = false;
}

async function calGuardLeave(date) {
  if (date === calendar.selected || !fitFormOpen()) return true;
  if (!await fitConfirmDiscard("切到 " + fitFmtDate(date))) return false;
  closeFitForm();
  return true;
}

byId("calendarControls").addEventListener("click",event=>{
  const trigger=event.target.closest("button");
  if (!trigger) return;
  if (trigger.dataset.calNav) moveCalendar(Number(trigger.dataset.calNav));
  else {
    calendar.expanded = !calendar.expanded;
    calendar.picking = false;
    calRender();
  }
  byId("trainingScroll").scrollTop=0;
});

byId("fitCal").addEventListener("click", async event => {
  const target = event.target.closest("button");
  if (!target) return;
  if (target.matches("[data-fit-cal-help]")) {
    target.focus({preventScroll:true});
    openOverlay("fitCalHelpView");
    return;
  }
  const {calYear, calMon, calDay, fitEdit} = target.dataset;
  if (target.hasAttribute("data-fit-share")) {
    const record=loadFit().find(row=>row.id===target.dataset.fitShare&&fitMine(row));
    if (record) showTrainingShare(record,target);
    return;
  }
  if (target.matches("[data-start-log]")) {
    openNewFit(calendar.selected);
  } else if (calYear) {
    calendar.pickerYear += Number(calYear);
    calRender();
  } else if (target.matches("[data-cal-pick]")) {
    calendar.picking = !calendar.picking;
    calendar.pickerYear = calendar.year;
    calRender();
  } else if (fitEdit) {
    if (await fitConfirmDiscard("重新打开这条记录")) openFitEdit(fitEdit);
  } else {
    let next = calDay;
    if (calMon !== undefined) next = calendarDate(calendar.pickerYear, Number(calMon), 1);
    if (target.matches("[data-cal-today]")) next = fitTodayStr();
    if (!next || !await calGuardLeave(next)) return;
    if (calMon === undefined) calendar.expanded = false;
    setFitDay(next);
    byId("trainingScroll").scrollTop=0;
    byId("fitCal").querySelector(".cal-sel")?.focus({preventScroll:true});
  }
});

function moveCalendar(direction) {
  const next = new Date(calendar.selected+"T12:00:00");
  if (calendar.expanded) next.setMonth(next.getMonth()+direction,1);
  else next.setDate(next.getDate()+7*direction);
  setFitDay(calendarDate(next.getFullYear(),next.getMonth(),next.getDate()));
}

let calendarTouch;
byId("fitCal").addEventListener("touchstart",event=>{
  calendarTouch = event.touches.length===1 && event.target.closest(".calendar-days") && !calendar.picking
    ? event.touches[0] : null;
},{passive:true});
byId("fitCal").addEventListener("touchend",event=>{
  if (!calendarTouch) return;
  const dx=event.changedTouches[0].clientX-calendarTouch.clientX;
  const dy=event.changedTouches[0].clientY-calendarTouch.clientY;
  calendarTouch=null;
  if (Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)*2) moveCalendar(dx<0?1:-1);
},{passive:true});

byId("fitCalHelpClose").onclick = () => closeOverlay("fitCalHelpView");
byId("fitCalHelpView").onclick = event => {
  if (event.target === event.currentTarget) closeOverlay("fitCalHelpView");
};

function muscleIcon(part) {
  if(part==="有氧") return '<span aria-hidden="true" class="muscle-art pulse"><svg viewBox="0 0 24 24"><path d="M2 12h5l3-8 4 16 3-8h5" stroke-linejoin="round"/></svg></span>';
  const zones = {胸:"pecs", 背:"lats", 肩:"delts", 二头:"arms", 三头:"triceps", 臂:"arms", 腿:"quads", 核心:"abs"};
  const zone = Object.hasOwn(zones,part) ? zones[part] : "";
  const side = part==="腿" ? "legs" : ["背","三头"].includes(part) ? "back" : "front";
  const symbol = zone ? "body-"+side : "icon-dumbbell";
  return '<span aria-hidden="true" class="muscle-art '+zone+'"><svg class="'+(zone?"body-diagram":"")+'"><use href="#'+symbol+'"/></svg></span>';
}

function readableDate(value) {
  const date = new Date(value+"T12:00:00");
  const label = (date.getMonth()+1)+"月"+date.getDate()+"日";
  return value===fitTodayStr() ? "今天" : label+" 周"+"日一二三四五六"[date.getDay()];
}

const dailyCoverCount = 8;
function dailyCoverIndex(date) {
  // Convert the local civil date to a day number without daylight-saving jumps.
  const day = Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()) / 86400000;
  return ((day % dailyCoverCount) + dailyCoverCount) % dailyCoverCount + 1;
}

let dailyCoverTimer;
function updateDailyCover() {
  clearTimeout(dailyCoverTimer);
  const now = new Date();
  document.documentElement.dataset.cover = dailyCoverIndex(now);
  const next = new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
  dailyCoverTimer = setTimeout(updateDailyCover,next-now+100);
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden) updateDailyCover();});
updateDailyCover();

const runnerArt='<svg aria-hidden="true" class="runner-art" viewBox="0 0 232 240"><use href="#bell-runner"/></svg>';

function emptyDay(date, all) {
  const completed = all.filter(row=>row?.done && /^\d{4}-\d{2}-\d{2}$/.test(row.date));
  const recent = [...new Set(completed.map(row=>row.date))].sort().reverse().slice(0,3);
  const links = recent.map(value=>{
    const sessions = completed.filter(row=>row.date===value);
    const names = sessions.flatMap(row=>[
      ...(row.exercises || []).map(ex=>ex.name), ...(row.cardio || []).map(item=>item.name || item.type)
    ]).filter(Boolean);
    return '<button type="button" class="recent-day" data-cal-day="'+value+'">'+
      muscleIcon(sessions[0].parts?.[0])+'<span>'+esc(names.slice(0,2).join("、") || "训练记录")+
      '<time>'+value+'</time></span><svg aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-next"/></svg></button>';
  }).join("");
  return '<section class="cal-detail empty-session"><div class="workout-cover">'+
    '<div class="empty-cover-copy"><time>'+readableDate(date)+'</time><h2>'+(all.length?"还没有训练":"第一次训练")+'</h2>'+
    '<button type="button" class="start-log" data-start-log>＋ 开始记录</button></div>'+runnerArt+'</div>'+
    (links?'<h3 class="recent-label">最近训练</h3>'+links:"")+'</section>';
}

const formatLoad = value=>Number(value).toLocaleString("zh-CN",{maximumFractionDigits:2});

function sessionSet(group, kind, index, drop=false) {
  const weight=FitnessModel.numeric(group.weight);
  const reps=FitnessModel.numeric(group.reps);
  const amount=kind==="body"?"自重":weight===null?"—":
    (kind==="assist"?"辅助 ":"")+formatLoad(shownWeight(weight))+" "+weightUnit();
  const count=reps===null?"—":formatLoad(reps);
  const label=drop?"递减":"第 "+index+" 组";
  return '<span class="set-line'+(drop?" is-drop":"")+'"><span class="visually-hidden">'+label+'：</span>'+
    (drop?'<small aria-hidden="true">递减</small> ':"")+'<b>'+esc(amount)+'</b> × <span>'+count+'</span></span>';
}

function sessionExercise(exercise, mine, muscle, position) {
  const sets=FitnessModel.setsOf(exercise).filter(Boolean);
  const name=esc(exercise.name || "动作");
  const volume=FitnessModel.measure([exercise]).volume;
  const meta=[muscle,sets.length+" 组"].filter(Boolean).join(" · ");
  const title='<span class="exercise-position" aria-hidden="true">'+String(position).padStart(2,"0")+'</span>'+
    '<span class="movement-name">'+name+'<small>'+esc(meta)+'</small></span>'+
    (volume===null?"":'<span class="exercise-volume">'+formatLoad(shownWeight(volume))+' '+weightUnit()+'</span>')+
    muscleIcon(muscle);
  const layout=name.length>9 || formatLoad(shownWeight(volume)).length>7 ? " expanded" : "";
  const head=mine && exercise.name
    ? '<button type="button" class="fit-session-action'+layout+'" data-open-action="'+esc(FitnessModel.idOf(exercise))+'">'+title+
      '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-next"/></svg></button>'
    : '<div class="fit-session-action'+layout+'">'+title+'</div>';
  const lines=sets.map((set,index)=>sessionSet(set,exercise.kind,index+1)+
    (set.drops || []).filter(Boolean).map(drop=>sessionSet(drop,exercise.kind,index+1,true)).join("")).join("");
  return '<section class="fit-session-exercise">'+head+'<div class="fit-session-sets">'+lines+'</div></section>';
}

// Render a separate metric row only in the glass theme. Values come from the same session totals.
function exerciseSummary(exercises,total,minutes,count) {
  const metrics=[];
  if (exercises.length) metrics.push([exercises.length,"动作"],[total.sets,"组数"]);
  else if (count) metrics.push([count,"有氧项目"]);
  if (minutes) metrics.push([minutes,"分钟"]);
  else if (total.reps!==null && exercises.length) metrics.push([total.reps,"次数"]);
  return '<div class="glass-metrics">'+metrics.map(([n,label])=>
    '<div><span>'+label+'</span><b>'+formatLoad(n)+'</b></div>').join("")+'</div>';
}

function fitDayDetailHTML(date) {
  const all=loadFit();
  const records=all.filter(row=>row?.date===date);
  if (!records.length) return emptyDay(date,all);
  const resolveMuscle=FitnessModel.muscleResolver(all,fitOwner());
  const sessions=records.map(record=>{
    const mine=fitMine(record);
    const parts=(record.parts || []).filter(part=>part!==FIT_CARDIO);
    if (fitHasCardioRecord(record)) parts.push("有氧");
    const exercises=(record.exercises || []).filter(ex=>FitnessModel.setsOf(ex).some(Boolean));
    const total=FitnessModel.measure(exercises);
    const cardio=record.cardio || [];
    const summary=[];
    if (parts.length) summary.push(parts.join("、"));
    if (exercises.length) summary.push(exercises.length+" 个动作",total.sets+" 组");
    const minutes=cardio.reduce((sum,item)=>sum+(FitnessModel.numeric(item.fields?.minutes) || 0),0);
    if (minutes) summary.push(formatLoad(minutes)+" 分钟");
    else if (total.reps!==null) summary.push(formatLoad(total.reps)+" 次");
    const volume=total.volume===null ? "" : formatLoad(shownWeight(total.volume));
    const title=volume ? '<span class="cover-label">训练容量</span><strong class="volume'+(volume.length>7?' compact':volume.length>5?' wide':'')+'">'+
      volume+' <small>'+weightUnit()+'</small></strong>' : '<h2>'+esc(parts.join(" · ") || "训练记录")+'</h2>';
    const heading='<div class="session-label"><time datetime="'+date+'">'+readableDate(date)+'</time>'+
      '<span class="session-state'+(record.done?" done":"")+'">'+(record.done?"已完成":"计划中")+'</span>'+
      (mine?'<div class="fit-session-actions"><button type="button" class="fit-session-edit" data-fit-share="'+esc(record.id)+'">'+
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M5 11v9h14v-9"/></svg>分享</button>'+
      '<button type="button" class="fit-session-edit" data-fit-edit="'+esc(record.id)+'">'+
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L21 6l-4-4L4 15Z"/></svg>编辑</button></div>':"")+'</div>';
    const rows=exercises.map((ex,index)=>sessionExercise(ex,mine,resolveMuscle(ex),index+1)).join("");
    const count=exercises.length+cardio.length;
    const detailTitle=count?'<h3 class="session-parts">动作明细 <small>共 '+count+' 项</small></h3>':"";
    const theme=document.documentElement.dataset.palette;
    const glass=theme==="glass" || theme==="forest";
    const info=glass ? (volume && parts.length?'<span class="glass-parts">'+esc(parts.join(" · "))+'</span>':"")
      : '<div class="session-numbers">'+summary.map(text=>'<span>'+text+'</span>').join("")+'</div>';
    return '<article class="fit-session"><header class="workout-cover">'+heading+'<div class="cover-copy">'+title+
      info+'</div>'+(glass?exerciseSummary(exercises,total,minutes,count):runnerArt)+'</header>'+
      detailTitle+rows+FitnessUI.cardioSummary(cardio,exercises.length)+(record.memo?'<div class="cd-memo">'+esc(record.memo)+'</div>':"")+'</article>';
  });
  return '<div class="cal-detail fit-session-list">'+sessions.join("")+'</div>';
}

renderFitness();
