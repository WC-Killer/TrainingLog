"use strict";

var CAL_WEEK = ["一", "二", "三", "四", "五", "六", "日"];
function fitCalMarks() {
  var base = {}, cardioDay = {};
  // 已完成的器械训练最显眼；同一天既练无氧又做有氧时按无氧（粉）显示，有氧不会盖掉它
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
  // 粉底那天如果还做了有氧，右下角补一个小绿点：主色说明「去了健身房」，绿点说明「还做了有氧」，
  // 两条信息都不丢，也不用把格子切成两半。
  var m = {};
  Object.keys(base).forEach(function (d) {
    var pink = (base[d] === "cal-fit" || base[d] === "cal-fit-plan");
    m[d] = base[d] + ((pink && cardioDay[d]) ? " cal-has-cardio" : "");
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
  animate: false,
};

function calendarDate(year, month, day) {
  return year + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function calRender() {
  const {year, month, selected, pickerYear, picking, animate} = calendar;
  const today = fitTodayStr();
  const marks = fitCalMarks();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const lastDay = new Date(year, month + 1, 0).getDate();
  let cells = '<span class="cal-cell cal-blank"></span>'.repeat(offset);
  for (let day = 1; day <= lastDay; day++) {
    const date = calendarDate(year, month, day);
    const classes = ["cal-cell", marks[date], date === today && "cal-today",
      date === selected && "cal-sel", date === selected && animate && "cal-sel-anim"];
    cells += '<button type="button" class="' + classes.filter(Boolean).join(" ") +
      '" data-cal-day="' + date + '" aria-label="' + date + '" aria-pressed="' +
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
  const returnToToday = today.slice(0, 7) === calendarDate(year, month, 1).slice(0, 7) ? "" :
    '<div class="fit-cal-current"><button type="button" class="cal-back" data-cal-today>回到本月</button></div>';

  byId("fitCal").innerHTML = '<div class="cal-head fit-cal-head">' +
    '<button type="button" class="cal-nav" data-cal-nav="-1" aria-label="上个月">‹</button>' +
    '<button type="button" class="cal-title" data-cal-pick aria-expanded="' + picking + '">' +
    year + '年' + (month + 1) + '月</button>' +
    '<div class="fit-cal-actions"><button type="button" class="cal-nav fit-cal-help" data-fit-cal-help ' +
    'aria-label="日历标记说明" aria-haspopup="dialog" aria-controls="fitCalHelpView"><span aria-hidden="true">?</span></button>' +
    '<button type="button" class="cal-nav" data-cal-nav="1" aria-label="下个月">›</button></div></div>' +
    picker + '<div class="cal-week">' + CAL_WEEK.map(day => '<span>' + day + '</span>').join("") +
    '</div><div class="cal-grid">' + cells + '</div>' + returnToToday + fitDayDetailHTML(selected);
  calendar.animate = false;
}

async function calGuardLeave(date) {
  if (date === calendar.selected || !fitFormOpen()) return true;
  if (!await fitConfirmDiscard("切到 " + fitFmtDate(date))) return false;
  closeFitForm();
  return true;
}

byId("fitCal").addEventListener("click", async event => {
  const target = event.target.closest("button");
  if (!target) return;
  if (target.matches("[data-fit-cal-help]")) {
    target.focus({preventScroll:true});
    openOverlay("fitCalHelpView");
    return;
  }
  const {calNav, calYear, calMon, calDay, fitEdit, fitNew} = target.dataset;
  if (calYear) {
    calendar.pickerYear += Number(calYear);
    calRender();
  } else if (target.matches("[data-cal-pick]")) {
    calendar.picking = !calendar.picking;
    calendar.pickerYear = calendar.year;
    calRender();
    byId("fitCal").querySelector("[data-cal-pick]").focus();
  } else if (fitEdit) {
    if (await fitConfirmDiscard("重新打开这条记录")) openFitEdit(fitEdit);
  } else if (fitNew) {
    if (await fitConfirmDiscard("记录这一天")) openNewFit(fitNew);
  } else {
    let selected = calDay;
    if (calNav) {
      const month = new Date(calendar.year, calendar.month + Number(calNav), 1);
      selected = calendarDate(month.getFullYear(), month.getMonth(), 1);
    } else if (calMon !== undefined) {
      selected = calendarDate(calendar.pickerYear, Number(calMon), 1);
    } else if (target.matches("[data-cal-today]")) {
      selected = fitTodayStr();
    }
    if (!selected || !await calGuardLeave(selected)) return;
    if (calDay) {
      calendar.selected = selected;
      calendar.animate = true;
      calRender();
    } else if (target.matches("[data-cal-today]")) {
      const [year,month] = selected.split("-").map(Number);
      Object.assign(calendar,{year,month:month-1,pickerYear:year,selected,animate:true});
      calRender();
    } else if (calNav) {
      const [year,month] = selected.split("-").map(Number);
      Object.assign(calendar,{year,month:month-1,selected});
      calRender();
    } else {
      setFitDay(selected);
    }
    if (calDay) byId("fitCal").querySelector('[data-cal-day="' + selected + '"]')?.focus({preventScroll:true});
  }
});

byId("fitCalHelpClose").onclick = () => closeOverlay("fitCalHelpView");
byId("fitCalHelpView").onclick = event => {
  if (event.target === event.currentTarget) closeOverlay("fitCalHelpView");
};

function fitDayDetailHTML(ds) {
  const model=window.FitnessModel;
  const records=loadFit().filter(record=>record?.date===ds);
  const date=new Date(ds+"T00:00:00");
  const dateLabel=(date.getMonth()+1)+"月"+date.getDate()+"日　周"+"日一二三四五六"[date.getDay()];
  const num=value=>Number(value).toLocaleString("zh-CN",{maximumFractionDigits:2});
  if (!records.length) {
    return '<div class="cal-detail"><div class="cd-head"><time class="cd-date" datetime="'+esc(ds)+'">'+
      esc(dateLabel)+'</time></div><div class="cd-actions"><button type="button" class="cd-btn" data-fit-new="'+esc(ds)+
      '">＋ 记录这天</button></div></div>';
  }

  function groupLabel(group,kind) {
    const reps=model.numeric(group.reps), weight=model.numeric(group.weight);
    const count=reps===null?"":num(reps);
    if (kind==="body" || weight===null) return count?count+"次":"—";
    const load=(kind==="assist"?"辅助 ":"")+num(shownWeight(weight))+weightUnit();
    return count?count+"×"+load:load;
  }
  return '<div class="cal-detail fit-session-list">'+records.map(record=>{
    const mine=fitMine(record);
    const parts=(record.parts || []).filter(part=>part!==FIT_CARDIO).map(part=>'<span class="fit-tag">'+esc(part)+'</span>');
    if (fitHasCardioRecord(record)) parts.push('<span class="fit-tag fit-tag-cardio">有氧</span>');
    const exercises=(record.exercises || []).filter(exercise=>model.setsOf(exercise).some(Boolean));
    const total=model.measure(exercises);
    const summary=[exercises.length+"个动作",total.sets+"组"];
    if (total.reps!==null) summary.push(num(total.reps)+"次");
    const rows=exercises.map(exercise=>{
      const sets=model.setsOf(exercise).filter(Boolean);
      const name=esc(exercise.name || "动作");
      const count='<span class="fit-session-count">'+sets.length+'组'+(mine && exercise.name?' <span aria-hidden="true">›</span>':'')+'</span>';
      const head=mine && exercise.name
        ? '<button type="button" class="fit-session-action" data-open-action="'+esc(model.idOf(exercise))+'"><span>'+name+'</span>'+count+'</button>'
        : '<div class="fit-session-action"><span>'+name+'</span>'+count+'</div>';
      return '<div class="fit-session-exercise">'+head+'<div class="fit-session-sets">'+sets.map(set=>
        '<span>'+esc(groupLabel(set,exercise.kind))+((set.drops || []).filter(Boolean).map(drop=>
          '<span class="fit-session-drop"> → '+esc(groupLabel(drop,exercise.kind))+'</span>').join(""))+'</span>').join("")+'</div></div>';
    }).join("");
    return '<article class="fit-session"><header><div class="fit-session-top"><time datetime="'+esc(ds)+'">'+esc(dateLabel)+
      '</time><span class="fit-session-status '+(record.done?"is-done":"")+'">'+(record.done?"已完成":"计划中")+'</span></div>'+
      '<div class="fit-session-top"><div class="fit-session-parts">'+parts.join("")+'</div>'+
      (mine?'<button type="button" class="fit-session-edit" data-fit-edit="'+esc(record.id)+'">编辑</button>':"")+'</div>'+
      (exercises.length?'<div class="fit-session-total">'+summary.map(value=>'<span>'+value+'</span>').join(" ")+'</div>':"")+
      (total.volume===null?"":'<div class="fit-session-volume">已记录负重容量 <strong>'+num(shownWeight(total.volume))+' '+weightUnit()+'</strong></div>')+
      '</header>'+(rows?'<div class="fit-session-exercises">'+rows+'</div>':"")+
      window.FitnessUI.cardioSummary(record.cardio)+(record.memo?'<div class="cd-memo">'+esc(record.memo)+'</div>':"")+'</article>';
  }).join("")+'</div>';
}

renderFitness();
