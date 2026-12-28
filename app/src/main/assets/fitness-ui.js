(function () {
  "use strict";
  const M=window.FitnessModel;
  const byId=id=>document.getElementById(id);
  const flatOptions=(items,value)=>items.map(([key,text])=>'<option value="'+esc(key)+'"'+(key===value?" selected":"")+'>'+esc(text)+'</option>').join("");
  const number = value => value == null ? "—" : Number(value).toLocaleString("zh-CN",{maximumFractionDigits:2});
  const detailMetric=([label,value,unit])=>'<div class="fit-detail-metric"><dt>'+esc(label)+'</dt><dd>'+
    number(shownWeight(value,unit))+(value==null||!unit?"":' <small>'+esc(shownUnit(unit))+'</small>')+'</dd></div>';
  let api, page="record", activeId="", series="", trend="maxWeight";
  const filters={stats:{preset:"all",start:"",end:""},detail:{preset:"all",start:"",end:""}};
  const drafts=new WeakMap();
  const settingsFields={kind:["负重类型",Object.entries(M.kinds),"load"],
    basis:["重量和次数怎么填",Object.entries(M.bases),"total"],
    muscle:["主要肌群",[["","未分类"],...M.muscles.map(name=>[name,name])],""]};
  const ranges=[["week","本周"],["month","本月"],["30","近30天"],["90","近90天"],["year","本年"],["all","全部"],["custom","自定义"]];
  const charts={maxWeight:["最大重量","kg"],avgWeight:["次数加权均重","kg"],estimated:["估算 1RM","kg"],maxReps:["单段最高次数","次"],minAssist:["最小辅助重量","kg"],volume:["单场训练容量","kg"]};

  function esc(value) { return api.esc(value); }
  const records=()=>api.records();
  const owner=()=>api.owner();
  const personalCatalog=()=>M.catalogue(records(),owner(),api.profiles());
  const catalog=()=>ExerciseBook.merge(personalCatalog().filter(item=>!item.deleted));
  const actionById=id=>catalog().find(item=>item.id===id) ||
    personalCatalog().find(item=>item.id===id&&item.deleted);
  function matches(name) {
    const items=catalog().filter(item=>!item.guide?.cardio);
    const match=alias=>M.canonical(alias)===M.canonical(name);
    const direct=items.filter(item=>[...item.aliases].some(match));
    return direct.length?direct:items.filter(item=>item.guide&&[item.guide.name,...item.guide.aliases].some(match));
  }
  function settingsHTML(settings,prefix) {
    return Object.entries(settingsFields).map(([key,[title,options,fallback]])=>
      '<label>'+title+'<select name="'+key+'" data-'+prefix+'-'+key+'>'+
      flatOptions(options,key==="basis" ? M.weightBasis(settings[key]) : key==="kind" ? M.weightKind(settings[key]) : settings[key] ?? fallback)+'</select></label>').join("");
  }
  function metadata(row,name) {
    const old=drafts.get(row);
    const key=M.canonical(name);
    if (!key) return {};
    if (old?.actionId && M.canonical(old.name)===key) {
      const {actionId,kind,basis,muscle,defaults,label,aliases,identityUpdatedAt,historicalMuscle,beforeCorrection}=old;
      return {actionId,kind,basis,muscle,defaults,label,aliases,identityUpdatedAt,historicalMuscle,beforeCorrection};
    }
    const matched=matches(name);
    const titled=matched.filter(item=>M.canonical(item.name)===key);
    const source=titled.length===1?titled[0]:matched.length===1?matched[0]:null;
    const preset=source?.defaults || source?.recent || source?.guide?.defaults;
    return {
      actionId:source?.id || (matched.length>1?"unmatched:"+key:M.legacyId(name)),
      kind:M.weightKind(preset?.kind),basis:M.weightBasis(preset?.basis),muscle:preset?.muscle || "",
      label:source?.name,defaults:source?.defaults
    };
  }

  function setupHTML() {
    return '<p class="fit-inline-error" data-fit-row-error></p>';
  }

  function segmentText(group,kind) {
    const reps=M.numeric(group.reps), weight=M.numeric(group.weight);
    const label=kind==="body" ? "自重" : weight===null ? "重量未填" : (kind==="assist"?"辅助 ":"")+number(shownWeight(weight))+" "+weightUnit();
    return label+" × "+(reps===null?"次数未填":number(reps)+" 次");
  }
  function groupText(group,kind) {
    return [segmentText(group,kind),...(group.drops || []).map(item=>"递减 "+segmentText(item,kind))].join("；");
  }
  function groupsHTML(exercises) {
    return exercises.map(ex=>'<ol class="fit-group-list">'+M.setsOf(ex).filter(Boolean).map(group=>
      '<li>'+esc(groupText(group,ex.kind))+'</li>').join("")+'</ol>').join("");
  }

  function hydrate(exercises) {
    byId("fitExList").querySelectorAll(".fit-ex").forEach((row,index)=>{
      drafts.set(row,exercises[index] || {});
    });
  }

  const cardioBlank=()=>({type:"跑步",fields:{}});
  function renderCardio(items) {
    byId("fitCardioItems").innerHTML=items.map((item,index)=>{
      const fields=M.cardioTypes[item.type] || M.cardioTypes["自定义"];
      return '<div class="fit-aerobic" data-aerobic="'+index+'"><div class="fit-options">'+
        '<label>项目<select data-aerobic-type>'+flatOptions(Object.keys(M.cardioTypes).map(type=>[type,type]),item.type)+'</select></label>'+
        (item.type==="自定义"?'<label>项目名称<input data-aerobic-name maxlength="48" value="'+esc(item.name || "")+'"></label>':"")+
        fields.map(key=>{
          const [label,unit]=M.cardioFields[key];
          const text=["pace","stroke","note"].includes(key);
          return '<label>'+esc(label)+(unit?" · "+esc(unit):"")+'<input '+(text?'maxlength="120"':'type="number" min="0" step="any" inputmode="decimal"')+
            ' data-aerobic-field="'+key+'" value="'+esc(item.fields?.[key] ?? "")+'"></label>';
        }).join("")+'</div><p class="fit-hint" data-cardio-derived></p><button type="button" class="fit-link" data-aerobic-remove>移除项目</button></div>';
    }).join("");
    cardioPreview();
  }
  function cardioPreview() {
    const items=readCardio();
    byId("fitCardioItems").querySelectorAll("[data-cardio-derived]").forEach((node,index)=>{
      const item=items[index], derived=M.cardioValues(item);
      node.textContent=[["pace","配速","分:秒/km"],["speed","速度","km/h"]]
        .filter(([key])=>derived[key]!=null && item.fields[key]==null)
        .map(([key,label,unit])=>label+" "+(typeof derived[key]==="number"?number(derived[key]):derived[key])+" "+unit+"（换算）").join(" · ");
    });
  }
  function readCardio() {
    return [...byId("fitCardioItems").querySelectorAll("[data-aerobic]")].map(row=>{
      const fields={};
      for (const field of row.querySelectorAll("[data-aerobic-field]")) {
        const value=field.value.trim();
        if (!value) continue;
        if (field.type==="number") {
          if (M.numeric(value)!==null) fields[field.dataset.aerobicField]=Number(value);
        } else fields[field.dataset.aerobicField]=value;
      }
      return {type:row.querySelector("[data-aerobic-type]").value,name:row.querySelector("[data-aerobic-name]")?.value.trim() || "",fields};
    });
  }
  function cardioName(item) { return item.type==="自定义" ? item.name || "自定义有氧" : item.type; }
  function cardioSummary(items, afterExercises) {
    return (items || []).map((item,index)=>{
      const values=Object.entries(M.cardioValues(item)).filter(([key])=>M.cardioFields[key]).map(([key,value])=>{
        const [label,unit]=M.cardioFields[key];return label+" "+(typeof value==="number"?number(value):value)+(unit?" "+unit:"");
      });
      const order=afterExercises==null?"":'<i class="exercise-position" aria-hidden="true">'+
        String(afterExercises+index+1).padStart(2,"0")+'</i>';
      return '<div class="session-cardio'+(order?" cardio-ledger":"")+'">'+order+
        '<strong>'+esc(cardioName(item))+'</strong><span>'+esc(values.join(" · "))+'</span></div>';
    }).join("");
  }

  const pageScroll = {record:0,history:0,stats:0,mine:0};
  function selectPage(next) {
    if (!Object.hasOwn(pageScroll,next)) return;
    const viewport=byId("trainingScroll");
    pageScroll[page]=viewport.scrollTop;
    closeSelect();
    if (next!=="stats") statsPlot?.disconnect();
    page=next;
    byId("calendarControls").hidden=page!=="record";
    byId("screenTitle").textContent=({record:"训练日记",history:"动作库",stats:"数据统计",mine:"我的"})[page];
    byId("screenTitle").closest(".app-header").dataset.screen=page;
    matchSystemBars();
    const kicker=byId("pageKicker");
    kicker.textContent=({record:kicker.dataset.period || "训练记录",history:"动作索引",stats:"训练报告",mine:"应用设置"})[page];
    byId("bookCreate").hidden=page!=="history";
    byId("headerVersion").hidden=page!=="mine";
    for (const tab of byId("fitSubTabs").querySelectorAll("[data-fit-page]")) {
      const selected=tab.dataset.fitPage===page;
      tab.setAttribute("aria-pressed",String(selected));
      if (selected) tab.setAttribute("aria-current","page");
      else tab.removeAttribute("aria-current");
    }
    byId("segFitness").hidden=page==="mine";
    byId("minePage").hidden=page!=="mine";
    byId("fitRecordPanel").hidden=page!=="record";
    byId("fitAnalysisPanel").hidden=page==="record" || page==="mine";
    refresh();
    viewport.scrollTop=pageScroll[page];
  }
  function selectedRange(key) {
    const {preset,start,end}=filters[key];
    return M.range(preset,api.today(),start,end);
  }

  const dayMs=86400000;
  const recentTrendPoints=12;
  let trendRows=[], trendKeys=[], trendView={}, trendResize;
  let statsMetric="sets", statsReport, statsDetail="", statsView={}, statsPlot, statsDetailPlot;
  const statsLabels={sessions:["训练总场次","场"],strength:["力量训练","场"],cardio:["有氧训练","场"],
    sets:["主组数","组"],reps:["总次数","次"],volume:["训练容量","kg"]};
  const statsTrends=["sets","volume"];
  const dateOfDay=day=>new Date(day*dayMs).toISOString().slice(0,10);

  function trendTicks(points,wholeNumbers) {
    let lo=Infinity, hi=-Infinity;
    for (const {value} of points) { lo=Math.min(lo,value); hi=Math.max(hi,value); }
    if (lo===hi) {
      const spread=Math.max(Math.abs(lo)*.1,wholeNumbers || Math.abs(lo)>=1?1:.01);
      lo=Math.max(0,lo-spread);
      hi+=spread;
    }
    const rough=(hi-lo)/3;
    const scale=10**Math.floor(Math.log10(rough));
    const nice=[1,2,2.5,5,10];
    let step=nice.find(value=>value>=rough/scale-1e-10)*scale;
    if (wholeNumbers) step=Math.max(1,Math.ceil(step));
    let bottom=Math.floor(lo/step+1e-10), top=Math.ceil(hi/step-1e-10);
    if (top-bottom>4) {
      step=(nice.find(value=>value>step/scale+1e-10)||20)*scale;
      if (wholeNumbers) step=Math.ceil(step);
      bottom=Math.floor(lo/step+1e-10);
      top=Math.ceil(hi/step-1e-10);
    }
    return Array.from({length:top-bottom+1},(_,i)=>Number(((bottom+i)*step).toPrecision(12)));
  }

  function renderTrend() {
    trendResize?.disconnect();
    const panel=byId("fitActionTrend");
    if (!panel) return;
    const dates=filters.detail;
    const [label,unit]=charts[trend];
    const range=selectedRange("detail");
    const points=trendRows.filter(point=>M.inRange(point.date,range)).flatMap(point=>{
      const value=point.metrics[trend];
      return Number.isFinite(value)?[{...point,day:Date.parse(point.date)/dayMs,value:shownWeight(value,unit)}]:[];
    }).reverse();
    panel.innerHTML='<div class="fit-trend-head"><h3>表现趋势</h3><div class="fit-trend-controls">'+
      '<select aria-label="日期范围" data-range="detail">'+flatOptions(ranges,dates.preset)+'</select>'+
      '<select aria-label="统计指标" data-trend>'+flatOptions(trendKeys.map(key=>[key,charts[key][0]]),trend)+'</select></div></div>'+
      (dates.preset==="custom"?'<div class="fit-filters fit-trend-dates"><label>从<input type="date" data-date-key="start" data-for-range="detail" value="'+esc(dates.start)+'"></label>'+
        '<label>到<input type="date" data-date-key="end" data-for-range="detail" value="'+esc(dates.end)+'"></label></div>':"")+
      trendPlotHTML(points,label,shownUnit(unit),"所选范围暂无此指标的有效数据。");
    if (points.length>1) trendResize=mountTrendPlot(panel,points,shownUnit(unit),trendView);
  }

  function trendPlotHTML(points,label,unit,empty) {
    if (!points.length) return '<p class="fit-hint">'+esc(empty)+'</p>';
    if (points.length===1) return '<div class="fit-trend-single"><strong>'+number(points[0].value)+' '+esc(unit)+
      '</strong><span>'+esc(label+' · '+points[0].date)+' · 暂无趋势</span></div>';
    return '<div class="fit-trend-plot" tabindex="0" role="group" aria-label="'+esc(label+'趋势图，可用方向键查看数据点')+'">'+
      '<svg aria-hidden="true"></svg><output class="fit-trend-tip" aria-live="polite" hidden></output></div>'+
      '<input class="fit-trend-pan" type="range" aria-label="浏览训练日期" hidden>'+
      '<details class="fit-chart-table"><summary>查看数据（'+points.length+'）</summary><ul>'+
      points.slice().reverse().map(point=>'<li>'+esc(point.date+" · "+number(point.value)+" "+unit)+'</li>').join("")+'</ul></details>';
  }

  function mountTrendPlot(panel,points,unit,view) {
    const clipId=panel.id+"-clip";
    const plot=panel.querySelector(".fit-trend-plot"), svg=plot.querySelector("svg");
    const tip=plot.querySelector("output"), pan=panel.querySelector(".fit-trend-pan");
    const glassPlot=panel.id==="fitStatsTrend" && document.documentElement.dataset.palette==="glass";
    const bars=panel.id==="fitStatsTrend" && !glassPlot;
    plot.classList.toggle("bar-trend",bars);
    const measure=document.createElement("canvas").getContext("2d");
    const formatTick=new Intl.NumberFormat("zh-CN",{maximumFractionDigits:4});
    const scientificTick=new Intl.NumberFormat("zh-CN",{notation:"scientific",maximumSignificantDigits:10});
    const first=points[0].day, last=points.at(-1).day;
    const capsuleBars=bars && ["pop","forest"].includes(document.documentElement.dataset.palette);
    const recentStart=points[Math.max(0,points.length-(capsuleBars?7:recentTrendPoints))].day;
    const span=Math.max(1,last-recentStart);
    const latest=Math.max(first,last-span);
    const scrollable=latest>first;
    const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
    let start=clamp(view.start ?? latest,first,latest);
    let focusIndex=points.findIndex(point=>point.id===view.point);
    let layout, pointer;
    let raf=0;
    pan.hidden=!scrollable;
    pan.min=String(first);
    pan.max=String(latest);
    const draw=()=>{
      raf=0;
      if (!plot.clientWidth) return;
      const width=plot.clientWidth, height=plot.clientHeight, top=29, bottom=height-29;
      const end=start+span;
      const from=points.findIndex(point=>point.day>=start);
      const to=points.findIndex(point=>point.day>end);
      const endIndex=to<0?points.length:to;
      const visible=points.slice(from,endIndex);
      const segment=points.slice(Math.max(0,from-1),Math.min(points.length,endIndex+1));
      const ticks=trendTicks(visible.length?visible:segment,unit==="场" || unit==="组");
      if ((bars || glassPlot) && ticks[0]>0) ticks.unshift(0);
      const min=ticks[0], max=ticks.at(-1);
      const font=getComputedStyle(svg);
      measure.font="11px "+font.fontFamily;
      let labels=ticks.map(value=>formatTick.format(value));
      const labelWidth=()=>Math.max(measure.measureText(unit).width,...labels.map(label=>measure.measureText(label).width));
      if (labelWidth()>width*.42) labels=ticks.map(value=>scientificTick.format(value));
      const left=Math.max(36,Math.ceil(labelWidth())+15);
      const right=width-21, inner=right-left;
      const sideInset=capsuleBars?20:bars?14:glassPlot?5:0;
      const x=day=>last===first?left+inner/2:left+sideInset+(day-start)*(inner-2*sideInset)/span;
      const y=value=>bottom-(value-min)*(bottom-top)/(max-min);
      const days=visible.length?[...new Set(visible.map(point=>point.day))]:[Math.ceil(start),Math.floor(end)];
      const horizontal=ticks.map((value,index)=>'<path class="fit-trend-grid" d="M'+left+' '+y(value)+'H'+right+'"/>'+
        '<text class="fit-trend-axis-value" x="'+(left-7)+'" y="'+(y(value)+4)+'" text-anchor="end">'+esc(labels[index])+'</text>').join("");
      const yearsDiffer=dateOfDay(first).slice(0,4)!==dateOfDay(last).slice(0,4);
      const labelGap=yearsDiffer?60:44;
      const ticksX=[days[0]], lastTick=days.at(-1);
      for (const day of days.slice(1,-1)) {
        if (x(day)-x(ticksX.at(-1))>=labelGap && x(lastTick)-x(day)>=labelGap) ticksX.push(day);
      }
      if (x(lastTick)-x(ticksX.at(-1))>=labelGap) ticksX.push(lastTick);
      const vertical=ticksX.map(day=>{
        const date=dateOfDay(day), shown=yearsDiffer?date.slice(2).replaceAll("-","/"):date.slice(5).replace("-","/");
        return '<path class="fit-trend-grid vertical" d="M'+x(day)+' '+top+'V'+bottom+'"/><text x="'+
          clamp(x(day),yearsDiffer?28:18,width-(yearsDiffer?28:18))+'" y="'+(bottom+20)+'" text-anchor="middle">'+shown+'</text>';
      }).join("");
      const selected=points[focusIndex];
      const selectionVisible=selected && selected.day>=start && selected.day<=end;
      const visibleCoords=visible.map((point,i)=>({index:from+i,x:x(point.day),y:y(point.value)}));
      const chart=bars?visibleCoords.map((point,index)=>{
        const previous=visibleCoords[index-1];
        const following=visibleCoords[index+1];
        const limit=capsuleBars?48:32;
        const space=Math.min(previous?point.x-previous.x:limit,following?following.x-point.x:limit,capsuleBars?limit:Infinity);
        const barWidth=Math.max(2,Math.floor(space*.78));
        const featured=point.index===(selectionVisible?focusIndex:points.length-1);
        const rounded=capsuleBars && barWidth>=3;
        const radius=rounded ? barWidth/2 : 0;
        const track=rounded ? '<rect class="trend-track" x="'+(point.x-radius)+'" y="'+top+'" width="'+barWidth+
          '" height="'+(bottom-top)+'" rx="'+radius+'" data-trend-bar="'+point.index+'"/>' : "";
        return track+'<rect rx="'+radius+'" class="trend-bar'+(featured?' featured':'')+
          '" data-trend-bar="'+point.index+'" x="'+(point.x-barWidth/2)+'" y="'+point.y+'" width="'+barWidth+
          '" height="'+Math.max(1,bottom-point.y)+'"/>';
      }).join(""):
        '<polygon class="trend-shade" points="'+x(segment[0].day)+','+bottom+' '+
          segment.map(point=>x(point.day)+","+y(point.value)).join(" ")+' '+x(segment.at(-1).day)+','+bottom+'"/>'+
        '<polyline class="fit-trend-line" points="'+segment.map(point=>x(point.day)+","+y(point.value)).join(" ")+'"/>';
      const clipPadding=bars?0:5;
      svg.setAttribute("viewBox","0 0 "+width+" "+height);
      svg.innerHTML='<defs><clipPath id="'+clipId+'"><rect x="'+(left-clipPadding)+'" y="'+(top-6)+'" width="'+(inner+2*clipPadding)+
        '" height="'+(bottom-top+12)+'"/></clipPath></defs><text class="fit-trend-axis-unit" x="'+(left-7)+'" y="10" text-anchor="end">'+esc(unit)+'</text>'+
        horizontal+vertical+'<g clip-path="url(#'+clipId+')">'+
        chart+
        (selectionVisible?'<path class="fit-trend-guide" d="M'+x(selected.day)+' '+top+'V'+bottom+'"/>':"")+
        visibleCoords.map(point=>'<circle data-fit-trend-point="'+point.index+'" cx="'+point.x+'" cy="'+point.y+
          '" r="'+(point.index===focusIndex?5.5:3.5)+'" class="fit-trend-point'+(point.index===focusIndex?' selected':'')+'"/>').join("")+'</g>';
      if (selectionVisible) {
        tip.hidden=false;
        const content=selected.date+" · "+number(selected.value)+" "+unit;
        if (tip.textContent!==content) tip.textContent=content;
        const half=tip.offsetWidth/2;
        tip.style.left=clamp(x(selected.day),half+3,width-half-3)+"px";
        const above=y(selected.value)-tip.offsetHeight-10;
        tip.style.top=clamp(above>=0?above:y(selected.value)+10,0,height-tip.offsetHeight)+"px";
      } else tip.hidden=true;
      layout={width,left,right,inner,coords:visibleCoords,guide:selectionVisible?x(selected.day):null};
      pan.value=String(Math.round(start));
      pan.setAttribute("aria-valuetext",dateOfDay(Math.ceil(start))+" 至 "+dateOfDay(Math.floor(Math.min(last,end))));
    };
    const schedule=()=>{ if (!raf) raf=requestAnimationFrame(draw); };
    const panTo=value=>{
      start=clamp(value,first,latest);
      view.start=start;
      schedule();
    };
    const choose=index=>{
      if (index<0 || index===focusIndex) return;
      focusIndex=index;
      view.point=points[index].id;
      schedule();
    };
    const nearest=(x,y,radius,xOnly=false)=>{
      let found=-1, best=radius;
      for (const point of layout.coords) {
        const distance=xOnly?Math.abs(point.x-x)+.0001*Math.abs(point.y-y):Math.hypot(point.x-x,point.y-y);
        if (distance<best) { found=point.index; best=distance; }
      }
      return found;
    };
    plot.addEventListener("pointerdown",event=>{
      if (pointer || !layout || event.button!==0 || event.clientX<20 || event.clientX>innerWidth-20) return;
      const rect=plot.getBoundingClientRect(), x=event.clientX-rect.left, y=event.clientY-rect.top;
      const bar=event.target.closest("[data-trend-bar]");
      const near=bar?Number(bar.dataset.trendBar):nearest(x,y,20);
      pointer={id:event.pointerId,x:event.clientX,y:event.clientY,start,near,mode:null,
        scrub:near>=0 || layout.guide!==null && Math.abs(layout.guide-x)<12};
    });
    plot.addEventListener("pointermove",event=>{
      if (pointer?.id!==event.pointerId) return;
      const dx=event.clientX-pointer.x, dy=event.clientY-pointer.y;
      if (!pointer.mode) {
        if (Math.abs(dx)<7 && Math.abs(dy)<7) return;
        if (Math.abs(dy)>=Math.abs(dx) || !pointer.scrub && !scrollable) {pointer=null;return;}
        pointer.mode=pointer.scrub?"scrub":"pan";
        plot.setPointerCapture(event.pointerId);
      }
      if (pointer.mode==="pan") panTo(pointer.start-dx*span/layout.inner);
      else {
        const rect=plot.getBoundingClientRect();
        choose(nearest(event.clientX-rect.left,event.clientY-rect.top,Infinity,true));
      }
    });
    plot.addEventListener("pointerup",event=>{
      if (pointer?.id!==event.pointerId) return;
      if (!pointer.mode && pointer.near>=0) choose(pointer.near);
      else if (!pointer.mode && glassPlot) choose(nearest(pointer.x-plot.getBoundingClientRect().left,0,Infinity,true));
      pointer=null;
    });
    plot.addEventListener("pointercancel",()=>{pointer=null;});
    plot.addEventListener("lostpointercapture",event=>{if (event.target===plot) pointer=null;});
    plot.addEventListener("pointerleave",()=>{if (!pointer?.mode) pointer=null;});
    plot.addEventListener("keydown",event=>{
      if (event.key==="Escape" && focusIndex>=0) {
        event.preventDefault();
        focusIndex=-1;
        view.point=null;
        schedule();
        return;
      }
      if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
      event.preventDefault();
      const next=event.key==="Home"?0:event.key==="End"?points.length-1:
        clamp(focusIndex<0?points.length-1:focusIndex+(event.key==="ArrowLeft"?-1:1),0,points.length-1);
      const day=points[next].day;
      if (day<start) panTo(day);
      else if (day>start+span) panTo(day-span);
      choose(next);
    });
    pan.addEventListener("input",()=>panTo(Number(pan.value)));
    const resize=new ResizeObserver(schedule);
    resize.observe(plot);
    draw();
    return resize;
  }

  const equipment=[...new Set(ExerciseBook.guides.map(g=>g.gear))];
  const state=()=>({query:"",part:"",gear:"",mine:false,selection:new Map()});
  const library={...state(),section:"",directoryScroll:0};
  const directory=[
    ["胸","胸部"],["背","背部"],["腿","腿部"],["肩","肩部"],
    ["二头","肱二头肌"],["三头","肱三头肌"],["核心","核心"],["有氧","有氧"],
    ["unassigned","未分类"]
  ];
  const libraryTitle=id=>id==="all"?"全部动作":id==="mine"?"我的动作":
    directory.find(([key])=>id===key)?.[1] || "";
  let picker;

  function searchBox(attribute, query, placeholder) {
    return '<div class="fit-library-search" role="search">'+
      '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>'+
      '<input type="search" '+attribute+' aria-label="'+esc(placeholder)+'" placeholder="'+esc(placeholder)+'" value="'+esc(query)+'">'+
      '<button type="button" class="fit-library-clear" aria-label="清除搜索" data-fit-clear-search>×</button></div>';
  }
  function gearSelect(gear) {
    const options=[["","全部器械"],...equipment.map(gear=>[gear,gear])];
    return '<select data-gear aria-label="器械">'+flatOptions(options,gear)+'</select>';
  }
  function toolsHTML(s) {
    const options=[["","全部部位"],...M.muscles.concat("有氧").map(name=>[name,name]),["unassigned","未分类"]];
    return '<div class="fit-library-tools">'+searchBox("data-picker-query",s.query,"搜索动作、肌群、器械")+
      '<select data-fit-part-filter aria-label="训练部位">'+flatOptions(options,s.part)+'</select>'+
      gearSelect(s.gear)+'<button type="button" class="fit-link mine-only" aria-pressed="'+s.mine+'" data-personal>我的动作</button></div>';
  }

  function directoryHTML(items) {
    const counts=new Map();
    let personalCount=0;
    for (const item of items) {
      const part=item.muscle || "unassigned";
      counts.set(part,(counts.get(part) || 0)+1);
      if (item.personal) personalCount++;
    }
    const category=(id,count,icon="")=>'<button type="button" class="book-category" data-book-section="'+esc(id)+'">'+
      icon+'<span><strong>'+esc(libraryTitle(id))+'</strong><small>'+count+' 个动作</small></span>'+
      '<span class="book-category-arrow" aria-hidden="true">›</span></button>';
    return '<div class="book-directory-shortcuts">'+category("mine",personalCount)+category("all",items.length)+'</div>'+
      '<h2 class="book-directory-label">按训练部位</h2>'+
      '<div class="book-directory-grid">'+directory.filter(([id])=>id!=="unassigned"||counts.has(id)).map(([id])=>
        category(id,counts.get(id)||0,muscleIcon(id))).join("")+'</div>';
  }

  function libraryToolsHTML() {
    const title=libraryTitle(library.section);
    const navigation=title?'<div class="book-subpage-head">'+
      '<button type="button" data-book-back aria-label="返回动作分类">‹ 分类</button>'+
      '<h2>'+esc(title)+'</h2></div>':"";
    return '<div class="fit-library-tools book-browser">'+navigation+
      searchBox("data-fit-search",library.query,title?"在当前分类搜索":"搜索全部动作、肌群、器械")+
      '<div class="book-gear">'+gearSelect(library.gear)+'</div></div><div id="fitActionList" class="book-list"></div>';
  }

  function renderLibraryResults() {
    const browse=!!(library.section || library.query.trim());
    byId("fitAnalysisPanel").classList.toggle("book-directory-view",!browse);
    byId("fitActionList").innerHTML=browse?listHTML(library):directoryHTML(library.items);
  }
  function showLibrarySection(section) {
    closeSelect();
    const host=byId("fitAnalysisPanel"), viewport=byId("trainingScroll");
    if (!library.section && section) library.directoryScroll=viewport.scrollTop;
    const previous=library.section;
    library.section=section;
    library.query="";
    library.gear="";
    library.mine=section==="mine";
    library.part=section==="all" || section==="mine" ? "" : section;
    host.innerHTML=libraryToolsHTML();
    renderLibraryResults();
    viewport.scrollTop=section?0:library.directoryScroll;
    if (section) host.querySelector("[data-book-back]").focus({preventScroll:true});
    else [...host.querySelectorAll("[data-book-section]")].find(btn=>btn.dataset.bookSection===previous)?.focus({preventScroll:true});
  }
  function backLibrary() {
    if (page!=="history") return false;
    if (library.section) { showLibrarySection(""); return true; }
    if (!library.query.trim()) return false;
    const input=byId("fitAnalysisPanel").querySelector("[data-fit-search]");
    input.value="";
    input.dispatchEvent(new Event("input",{bubbles:true}));
    return true;
  }
  function entries() {
    const list=records(), user=owner();
    const pending=M.summarize(list,user).unassignedActions;
    const latest=new Map(), lastMuscle=new Map(), resolve=M.muscleResolver(list,user);
    const aerobicNames=new Set();
    const bestLoads=new Map();
    for (const record of list) if (M.ownedBy(record,user)) {
      for (const project of record.cardio || []) {
        const name=cardioName(project);
        aerobicNames.add(name);
        const id="aerobic:"+name;
        if(record.done&&record.date>(latest.get(id)||"")) latest.set(id,record.date);
      }
      if(!record.done) continue;
      for (const exercise of record.exercises || []) {
        const id=M.idOf(exercise);
        if (M.recordedKind(exercise.kind)==="load") {
          const weight=M.measure([exercise]).maxWeight;
          if (weight!=null) bestLoads.set(id,Math.max(bestLoads.get(id)??0,weight));
        }
        if (record.date>(latest.get(id)||"")) {
          latest.set(id,record.date);
          lastMuscle.set(id,resolve(exercise));
        }
      }
    }
    const items=catalog().map(item=>({...item,personal:item.personal||(item.guide?.cardio&&aerobicNames.has(item.name)),pending:pending.get(item.id)||0,last:latest.get(item.id)||"",
      bestLoad:bestLoads.get(item.id),muscle:item.defaults?.muscle ?? (lastMuscle.get(item.id) || item.recent?.muscle || item.guide?.muscle || "")}));
    return items.sort((a,b)=>b.last.localeCompare(a.last)||Number(!!b.personal)-Number(!!a.personal));
  }
  function listHTML(s,picking=false) {
    const selected=s.items.filter(item=>(!s.mine||item.personal) &&
      (!s.part || (s.part==="unassigned"?!item.muscle:item.muscle===s.part)) &&
      (!s.gear || item.guide?.gear===s.gear) && (!s.query || ExerciseBook.search(item,s.query)));
    if(s.query) {
      const exact=item=>M.canonical(item.name)===M.canonical(s.query);
      selected.sort((a,b)=>Number(exact(b))-Number(exact(a)));
    }
    const header='<div class="book-count">'+(!picking&&!s.section?'<strong>搜索结果</strong>':"")+
      '<span>'+selected.length+' 个动作</span></div>';
    if(!selected.length) return header+'<p class="fit-hint">'+(s.mine&&!s.query&&!s.part&&!s.gear?"训练过或自建的动作会出现在这里":"没有匹配的动作")+'</p>';
    return header+selected.map(item=>{
      const g=item.guide;
      const load=item.bestLoad==null?"":"最高 "+number(shownWeight(item.bestLoad))+" "+weightUnit();
      const subtitle=[item.pending?item.pending+" 组待归类":g?.target||item.muscle||"未分类",
        g?.gear, !picking&&load || item.last].filter(Boolean);
      const attr=picking?'data-pick="'+esc(item.id)+'" aria-pressed="'+s.selection.has(item.id)+'"':'data-open-action="'+esc(item.id)+'"';
      return '<button type="button" class="fit-history-link" '+attr+(item.pending?' data-fit-pending':'')+'>'+muscleIcon(item.muscle)+
        '<span class="action-copy">'+esc(item.name)+'<small>'+esc(subtitle.join(" · "))+'</small></span>'+
        (picking?'<span aria-hidden="true" class="pick-check"></span>':'<span class="fit-row-next" aria-hidden="true">›</span>')+'</button>';
    }).join("");
  }
  function bindLibrary(host,picking) {
    const target=byId(picking?"pickerList":"fitAnalysisPanel");
    function filter(event) {
      const field=event.target, s=picking?picker:library;
      if(field.matches("[data-fit-search],[data-picker-query]")) {
        s.query=field.value;
        if (!picking && !s.section && !s.query.trim() && s.gear) {
          const gear=host.querySelector("[data-gear]");
          gear.value="";
          gear.dispatchEvent(new Event("change",{bubbles:true}));
          return;
        }
      }
      else if(field.matches("[data-fit-part-filter]")) s.part=field.value;
      else if(field.matches("[data-gear]")) s.gear=field.value;
      else if(field.matches("[data-personal]")) {
        s.mine=!s.mine;
        field.setAttribute("aria-pressed",String(s.mine));
      } else return;
      if (picking) target.innerHTML=listHTML(s,true);
      else renderLibraryResults();
      (picking?target:byId("trainingScroll")).scrollTop=0;
    }
    host.addEventListener("input",e=>{if(e.target.type==="search") filter(e);});
    host.addEventListener("change",e=>{if(e.target.tagName==="SELECT") filter(e);});
    host.addEventListener("click",e=>{
      const category=e.target.closest("[data-book-section]");
      if (category) { showLibrarySection(category.dataset.bookSection); return; }
      if (e.target.closest("[data-book-back]")) { backLibrary(); return; }
      if(e.target.matches("[data-personal]")) filter(e);
      if(!picking) return;
      if(e.target.closest("[data-fit-clear-search]")) {
        const input=host.querySelector("[data-picker-query]");
        input.value="";
        input.focus();
        input.dispatchEvent(new Event("input",{bubbles:true}));
      }
      const button=e.target.closest("[data-pick]");
      if (!button) return;
      const id=button.dataset.pick, selected=picker.selection;
      if(selected.has(id)) selected.delete(id);
      else selected.set(id,picker.items.find(item=>item.id===id));
      button.setAttribute("aria-pressed",String(selected.has(id)));
      updateAddButton();
    });
  }
  function updateAddButton() {
    const n=picker.selection.size;
    byId("pickApply").disabled=!n;
    byId("pickApply").textContent=n?"添加 "+n+" 个动作":"选择动作";
  }
  function openPicker() {
    picker={...state(),items:entries()};
    byId("pickerTools").innerHTML=toolsHTML(picker);
    byId("pickerList").innerHTML=listHTML(picker,true);
    byId("pickerList").scrollTop=0;
    updateAddButton();
    api.open("fitPickerView");
  }
  function guideHTML(item) {
    const g=item.guide;
    if(!g) return "";
    const steps=g.instructions.split("。").filter(Boolean);
    const tags=[g.target,g.gear,!g.cardio&&actionValues(item).basis==="side"?"单侧记录":""].filter(Boolean);
    return '<div class="move-guide"><div class="guide-target">'+tags.map(esc).join(" · ")+'</div>'+
      '<ol>'+steps.map(step=>'<li>'+esc(step)+'</li>').join("")+'</ol>'+
      (g.timed?'<p class="fit-hint">每次支撑记 1 次，时长可写在训练备注中。</p>':"")+
      '</div>';
  }
  const guideTrail=[];
  function relatedGuides(item) {
    const guide=item.guide;
    if(!guide) return "";
    const list=catalog().filter(other=>other.id!==item.id&&other.guide?.target===guide.target&&
      actionValues(other).muscle===actionValues(item).muscle);
    const seen=new Set([guide.gear]);
    const choices=[];
    for(const other of list) if(!seen.has(other.guide.gear)) {
      choices.push(other);
      seen.add(other.guide.gear);
    }
    for(const other of list) if(!choices.includes(other)) choices.push(other);
    if(!choices.length) return "";
    return '<section class="other-moves"><h3>同部位动作</h3>'+choices.slice(0,4).map(other=>
      '<button type="button" data-guide-next="'+esc(other.id)+'"><strong>'+esc(other.name)+'</strong>'+
      '<small>'+esc(other.guide.gear)+'</small><span aria-hidden="true">›</span></button>').join("")+'</section>';
  }
  function closeAction() {
    const previous=guideTrail.pop();
    if(!previous) return api.close("fitActionView");
    showAction(previous.id,true);
    byId("fitActionView").querySelector(".fit-action-sheet").scrollTop=previous.scroll;
  }
  function startButton() {
    return '<button class="btn guide-start" type="button" data-use-action>加入训练</button>';
  }
  function seriesLabel(exercise) {
    return historyLabel("kind",M.recordedKind(exercise.kind))+" · "+historyLabel("basis",M.recordedBasis(exercise.basis));
  }
  function actionForm(item) {
    return '<form data-action-settings><div class="fit-options">'+
      '<label class="fit-action-name">动作名称<input name="name" maxlength="70" required value="'+esc(item?.name||"")+'"></label>'+
      settingsHTML(item?.defaults || item?.recent || {},"default")+'</div>'+
      '<p class="fit-hint">设置用于之后的训练。负重容量按填写的重量 × 次数计算，单侧按填写值计算。</p>'+
      '<button type="submit" class="fit-link">'+(item?"保存动作设置":"添加动作")+'</button></form>';
  }
  const gearIcon='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="m10 3-.7 2.6-2 .9-2.4-1.1L3 8.7l1.8 1.9v2.8L3 15.3l1.9 3.3 2.4-1.1 2 .9.7 2.6h4l.7-2.6 2-.9 2.4 1.1 1.9-3.3-1.8-1.9v-2.8L21 8.7l-1.9-3.3-2.4 1.1-2-.9L14 3z"/><circle cx="12" cy="12" r="3"/></svg>';
  const kindLabel=kind=>M.kinds[M.weightKind(kind)];
  const muscleLabel=muscle=>["胸","背","腿","肩"].includes(muscle)?muscle+"部":muscle||"未分类";
  const settingLabels={name:"动作名称",kind:"负重类型",basis:"记录口径",muscle:"主要肌群"};
  const settingHelp={
    name:"改名后可以继续用原名称搜索，历史训练仍属于同一动作。",
    kind:"普通负重按重量 × 次数统计容量。自重按次数记录，辅助负重单独统计。设置用于今后的训练。",
    basis:"整体重量填动作使用的总重量，单侧重量填一侧的重量和次数。容量使用填写值，单侧不会自动翻倍。",
    muscle:"主要肌群用于动作分类和以后的训练。旧记录可在「历史数据修正」单独调整。"
  };
  let actionSettings;

  function actionValues(item) {
    const preset=item.defaults || item.recent || {};
    return {name:item.name,kind:M.weightKind(preset.kind),basis:M.weightBasis(preset.basis),muscle:preset.muscle || ""};
  }
  const historyOptions={
    kind:[["legacy","未指定"],...Object.entries(M.kinds)],
    basis:[["original","未指定"],...Object.entries(M.bases)],
    muscle:[["","未分类"],...M.muscles.map(name=>[name,muscleLabel(name)])]
  };
  const historyFields=["kind","basis","muscle"];
  const historyLabel=(field,value)=>historyOptions[field].find(([key])=>key===value)?.[1] || "未指定";

  function newCorrection(id,field) {
    return {field,rows:M.historicalRows(records(),owner(),id),checked:new Set(),filter:"*",target:null};
  }
  function filteredCorrectionRows(correction) {
    const {rows,filter,field}=correction;
    return rows.filter(row=>filter==="*" || row.values[field]===filter);
  }
  function correctionTargets(correction) {
    return correction.rows.filter(row=>correction.checked.has(row.key) && row.values[correction.field]!==correction.target);
  }
  function rawHistoryGroups(exercise) {
    const input=value=>value==null || value===""?"—":value;
    const text=segment=>(weightUnit()==="kg"?input(segment.weight):number(shownWeight(M.numeric(segment.weight))))+
      " "+weightUnit()+" × "+input(segment.reps)+" 次";
    return '<ol class="fit-group-list">'+M.setsOf(exercise).filter(Boolean).map(set=>'<li>'+esc(
      [text(set),...(set.drops||[]).filter(Boolean).map(drop=>"递减 "+text(drop))].join("；"))+'</li>').join("")+'</ol>';
  }
  function updateCorrectionControls(panel) {
    const correction=actionSettings.correction;
    const visible=filteredCorrectionRows(correction);
    const all=visible.length>0 && visible.every(row=>correction.checked.has(row.key));
    const select=panel.querySelector("[data-fit-correction-all]");
    select.textContent=all?"取消全选":"全选筛选结果";
    select.disabled=!visible.length;
    panel.querySelector("[data-fit-correction-count]").textContent="已选 "+correction.checked.size+" 条";
    panel.querySelector("[data-fit-correction-review]").disabled=correction.target===null || !correctionTargets(correction).length;
  }
  function renderCorrection(view,panel,state) {
    if (view==="history") {
      panel.innerHTML=(state.historyMessage?'<p class="fit-hint" role="status">'+esc(state.historyMessage)+'</p>':"")+
        '<div class="fit-settings-list">'+historyFields.map(field=>settingsRow("history-"+field,"修正"+settingLabels[field],"",true)).join("")+'</div>';
      return;
    }
    const correction=state.correction, {field,filter,target,checked}=correction;
    const options=historyOptions[field];
    if (view==="history-review") {
      const changed=correctionTargets(correction), counts=new Map();
      for (const row of changed) counts.set(row.values[field],(counts.get(row.values[field])||0)+1);
      const sessions=new Set(changed.map(row=>row.recordId)).size;
      panel.innerHTML='<p class="fit-hint">将修正 '+changed.length+' 条动作记录，涉及 '+sessions+' 场训练。</p>'+
        '<ul class="fit-correction-changes">'+[...counts].map(([before,count])=>'<li>'+
        esc(historyLabel(field,before))+' → <strong>'+esc(historyLabel(field,target))+'</strong><span>'+count+' 条</span></li>').join("")+'</ul>'+
        (field==="basis"?'<p class="fit-hint">记录中的重量和次数将按新的方式解释。数字本身不变，趋势分组和估算 1RM 的适用性可能变化。</p>':
          field==="kind"?'<p class="fit-hint">负重类型会影响容量、历史最佳和趋势分组。每组原始重量和次数会保留。</p>':"")+
        '<button type="button" class="fit-link" data-fit-correction-apply>确认修正</button>';
      return;
    }
    const visible=filteredCorrectionRows(correction);
    panel.innerHTML='<div class="fit-options fit-correction-filters"><label>当前'+esc(settingLabels[field])+
      '<select data-fit-correction-filter>'+flatOptions([["*","全部"],...options],filter)+'</select></label>'+
      '<label>改为<select data-fit-correction-target><option value="*"'+(target===null?' selected':'')+' disabled>选择新属性</option>'+
      flatOptions(options,target)+'</select></label></div>'+
      '<div class="fit-correction-toolbar"><button type="button" class="fit-link" data-fit-correction-all></button>'+
      '<span class="fit-hint" data-fit-correction-count aria-live="polite"></span></div>'+
      (visible.length?'<ul class="fit-correction-list">'+visible.map(row=>'<li><label class="fit-correction-record">'+
        '<input type="checkbox" data-fit-correction-row value="'+esc(row.key)+'"'+(checked.has(row.key)?' checked':'')+'>'+
        '<span><b>'+esc(row.date)+'</b><span class="fit-hint">'+historyFields.map(key=>esc(historyLabel(key,row.values[key]))).join(" · ")+'</span></span></label>'+
        '<details class="fit-extra"><summary>第 '+(row.index+1)+' 个动作 · '+M.measure([row.exercise]).sets+' 组</summary>'+
        rawHistoryGroups(row.exercise)+'</details></li>').join("")+'</ul>':'<p class="fit-hint">暂无符合条件的历史记录。</p>')+
      '<button type="button" class="fit-link" data-fit-correction-review>预览修改</button>';
    updateCorrectionControls(panel);
  }
  function detailMetricGroup(title,values,help=false) {
    return '<section class="fit-detail-metrics"><header><h3>'+title+'</h3>'+
      (help?'<button type="button" class="fit-detail-help" data-fit-metric-help aria-label="统计说明">ⓘ</button>':"")+
      '</header><dl>'+values.map(detailMetric).join("")+'</dl></section>';
  }
  function settingsRow(field,label,value="",other=false) {
    return '<button type="button" class="fit-settings-row" '+(other?'data-fit-settings-page':'data-fit-setting-field')+
      '="'+esc(field)+'"><span>'+esc(label)+'</span><span class="fit-settings-row-value">'+esc(value)+
      '</span><span class="fit-settings-row-mark" aria-hidden="true">›</span></button>';
  }
  function settingsOptions(options,selected) {
    return '<div class="fit-settings-list">'+options.map(([value,label])=>
      '<button type="button" class="fit-settings-row" data-fit-setting-option="'+esc(value)+
      '" aria-pressed="'+String(value===selected)+'"><span>'+esc(label)+'</span><span></span>'+
      '<span class="fit-settings-row-mark" aria-hidden="true">'+(value===selected?"✓":"")+'</span></button>').join("")+'</div>';
  }
  function renderSettings(view="main") {
    const state=actionSettings, panel=byId("fitSettingsContent");
    state.view=view;
    const {values,id}=state;
    const main=view==="main";
    byId("fitSettingsTitle").textContent=main?"动作设置":settingLabels[view] ||
      ({related:"相关动作",history:"历史数据修正","history-list":"修正"+settingLabels[state.correction?.field],
        "history-review":"核对历史修正",metrics:"统计说明"})[view];
    byId("fitSettingsDone").hidden=view.startsWith("history");
    byId("fitSettingsBack").hidden=main || view==="metrics";
    byId("fitSettingsError").textContent="";
    const muscles=[["","未分类"],...M.muscles.map(name=>[name,muscleLabel(name)])];
    if (main && state.deleted) {
      panel.innerHTML='<div class="fit-settings-list">'+settingsRow("history","历史数据修正","",true)+'</div>';
    } else if (main) {
      panel.innerHTML='<div class="fit-settings-list">'+
        settingsRow("name",settingLabels.name,values.name)+settingsRow("kind",settingLabels.kind,kindLabel(values.kind))+
        settingsRow("basis",settingLabels.basis,M.bases[values.basis])+settingsRow("muscle",settingLabels.muscle,muscleLabel(values.muscle))+
        '</div><div class="fit-settings-list fit-settings-secondary">'+
        settingsRow("related","相关动作","",true)+settingsRow("history","历史数据修正","",true)+'</div>'+
        (api.canDeleteAction(id)?'<button type="button" class="fit-link delete-custom-action" data-delete-custom-action>删除自建动作</button>':"");
    } else if (view==="related") {
      const muscle=state.initial.muscle;
      const related=catalog().filter(item=>item.id!==id && muscle && actionValues(item).muscle===muscle);
      panel.innerHTML=related.length?'<div class="fit-settings-list">'+related.map(item=>
        '<button type="button" class="fit-settings-row" data-fit-related-id="'+esc(item.id)+'"><span>'+esc(item.name)+
        '</span><span></span><span class="fit-settings-row-mark" aria-hidden="true">›</span></button>').join("")+'</div>':
        '<p class="fit-hint">'+(muscle?"暂无同肌群的其他动作。":"先设置主要肌群，即可查看同肌群动作。")+'</p>';
    } else if (view.startsWith("history")) {
      renderCorrection(view,panel,state);
    } else if (view==="metrics") {
      panel.innerHTML='<p class="fit-hint">累计组数只统计主组，递减段单列。累计次数包含主段和递减段的有效次数。</p>'+
        '<p class="fit-hint">单组最多次数只看主段。容量按记录重量 × 次数累加，包含递减段，单侧按填写值计算。</p>'+
        '<p class="fit-hint">平均重量按次数加权。估算 1RM 使用 Epley（1 次取实测，2–10 次估算）。</p>';
    } else {
      const options=view==="kind"?Object.entries(M.kinds):
        view==="basis"?Object.entries(M.bases):muscles;
      panel.innerHTML=(view==="name"?'<form data-fit-rename><input class="fit-setting-input" aria-label="动作名称" maxlength="70" required value="'+esc(values.name)+
        '"></form>':settingsOptions(options,values[view]))+
        '<details class="fit-extra"><summary>填写说明</summary><p class="fit-hint">'+esc(settingHelp[view])+'</p></details>';
    }
    panel.scrollTop=0;
    if (view==="name") panel.querySelector("input").focus({preventScroll:true});
    else if (!byId("fitSettingsView").classList.contains("hidden")) {
      (main?byId("fitSettingsDone"):panel.querySelector('[aria-pressed="true"],button,summary') || byId("fitSettingsBack")).focus({preventScroll:true});
    }
  }

  function openActionSettings(trigger,view="main") {
    const item=actionById(activeId);
    if (!item) return;
    const initial=actionValues(item);
    actionSettings={id:item.id,initial,values:{...initial},trigger,deleted:item.deleted};
    renderSettings(view);
    api.open("fitSettingsView");
    byId("fitSettingsDone").focus({preventScroll:true});
  }

  function finishSettings() {
    const {id,initial,values,view}=actionSettings;
    const close=()=>api.close("fitSettingsView");
    if (view==="metrics") { close(); return; }
    if (view.startsWith("history")) return;
    values.name=values.name.trim();
    if (Object.keys(initial).every(key=>initial[key]===values[key])) { close(); return; }
    if (!values.name) {
      renderSettings("name");
      byId("fitSettingsError").textContent="请输入动作名称。";
      return;
    }
    if (!api.saveAction(id,values)) {
      byId("fitSettingsError").textContent="设置未保存，已保留你的修改。";
      return;
    }
    refresh();
    close();
  }

  function bindSettings() {
    const overlay=byId("fitSettingsView"), panel=byId("fitSettingsContent");
    const updateViewport=()=>{
      const viewport=window.visualViewport;
      const offset=viewport?Math.max(0,innerHeight-viewport.height-viewport.offsetTop):0;
      overlay.style.setProperty("--fit-settings-keyboard",offset+"px");
    };
    window.visualViewport?.addEventListener("resize",updateViewport);
    window.visualViewport?.addEventListener("scroll",updateViewport);
    updateViewport();
    new MutationObserver(()=>{
      const inactive=overlay.classList.contains("hidden") || overlay.classList.contains("closing");
      const detail=byId("fitActionView");
      detail.inert=!inactive;
      if (inactive && actionSettings && !detail.classList.contains("hidden")) {
        const {trigger}=actionSettings;
        (trigger.isConnected?trigger:detail.querySelector("[data-open-fit-settings]"))?.focus({preventScroll:true});
        actionSettings=null;
      }
    }).observe(overlay,{attributes:true,attributeFilter:["class"]});
    byId("fitSettingsBack").onclick=()=>{
      const view=actionSettings.view;
      renderSettings(view==="history-review"?"history-list":view==="history-list"?"history":"main");
    };
    byId("fitSettingsDone").onclick=finishSettings;
    overlay.addEventListener("click",event=>{if(event.target===overlay) api.close("fitSettingsView");});
    overlay.addEventListener("keydown",event=>{
      if(event.key==="Escape") {event.preventDefault();api.close("fitSettingsView");}
    });
    panel.addEventListener("input",event=>{
      if(event.target.closest("[data-fit-rename]")) actionSettings.values.name=event.target.value;
    });
    panel.addEventListener("submit",event=>{
      if(!event.target.matches("[data-fit-rename]")) return;
      event.preventDefault();
      renderSettings();
    });
    panel.addEventListener("change",event=>{
      const field=event.target, correction=actionSettings?.correction;
      if (!correction || actionSettings.view!=="history-list") return;
      if (field.matches("[data-fit-correction-target]")) correction.target=field.value;
      else if (field.matches("[data-fit-correction-filter]")) {
        correction.filter=field.value;
        renderSettings("history-list");
        return;
      } else if (field.matches("[data-fit-correction-row]")) {
        if (field.checked) correction.checked.add(field.value);
        else correction.checked.delete(field.value);
      } else return;
      updateCorrectionControls(panel);
    });
    panel.addEventListener("click",async event=>{
      const button=event.target.closest("button");
      if(!button) return;
      const d=button.dataset, state=actionSettings, correction=state.correction;
      if (button.hasAttribute("data-delete-custom-action")) {
        const item=actionById(state.id);
        if (!item || !api.canDeleteAction(state.id)) return;
        const confirmed=await api.confirm("删除自建动作？",
          "「"+item.name+"」将从动作库移除，已有训练记录会保留。",{okText:"删除动作"});
        if (!confirmed || actionSettings!==state || !api.deleteAction(state.id)) return;
        api.close("fitSettingsView");
        closeAction();
        refresh();
        return;
      }
      if(d.fitSettingsPage?.startsWith("history-")) {
        state.correction=newCorrection(state.id,d.fitSettingsPage.slice(8));
        renderSettings("history-list");
      } else if(d.fitSettingField || d.fitSettingsPage) renderSettings(d.fitSettingField || d.fitSettingsPage);
      else if("fitSettingOption" in d) {
        state.values[state.view]=d.fitSettingOption;
        renderSettings();
      } else if(d.fitRelatedId) {
        api.close("fitSettingsView",()=>showAction(d.fitRelatedId));
      } else if ("fitCorrectionAll" in d) {
        const visible=filteredCorrectionRows(correction);
        const all=visible.every(row=>correction.checked.has(row.key));
        for (const row of visible) {
          if (all) correction.checked.delete(row.key);
          else correction.checked.add(row.key);
        }
        for (const input of panel.querySelectorAll("[data-fit-correction-row]")) input.checked=correction.checked.has(input.value);
        updateCorrectionControls(panel);
      } else if ("fitCorrectionReview" in d) renderSettings("history-review");
      else if ("fitCorrectionApply" in d) {
        const changed=correctionTargets(correction);
        const result=api.correctHistory(state.id,changed,correction.field,correction.target);
        if (result==="saved") {
          if (correction.field!=="muscle") {
            series=M.comparableKey({...changed[0].exercise,[correction.field]:correction.target});
            trendView={};
          }
          state.historyMessage="已修正 "+changed.length+" 条动作记录。";
          state.correction=null;
          refresh();
          renderSettings("history");
        } else if (result==="stale") {
          state.correction=newCorrection(state.id,correction.field);
          state.correction.target=correction.target;
          renderSettings("history-list");
          byId("fitSettingsError").textContent="记录已变化，列表已刷新，请核对后重新选择。";
        } else byId("fitSettingsError").textContent="修正未保存，已保留选择。请重试。";
      }
    });
  }

  function renderDetail() {
    const panel=byId("fitActionContent");
    const item=actionById(activeId);
    if (!item) { panel.innerHTML='<p class="fit-hint">该动作暂无可查看的历史。</p>'; return; }
    const all=M.history(records(),owner(),item.id);
    if(item.guide && !all.length) {
      const g=item.guide;
      const settings=g.cardio?"":'<button type="button" class="fit-icon-button" data-open-fit-settings aria-label="动作设置">'+gearIcon+'</button>';
      panel.innerHTML='<div class="fit-detail-title guide-title">'+muscleIcon(actionValues(item).muscle)+
        '<h2>'+esc(item.name)+'</h2>'+settings+'</div>'+guideHTML(item)+startButton()+relatedGuides(item);
      return;
    }
    const choices=new Map();
    for(const {exercises} of all) for(const exercise of exercises) choices.set(M.comparableKey(exercise),exercise);
    if(!choices.has(series)) series=choices.keys().next().value || "";
    const matching=all.map(entry=>({...entry,exercises:entry.exercises.filter(ex=>M.comparableKey(ex)===series)})).filter(entry=>entry.exercises.length);
    const exercises=matching.flatMap(entry=>entry.exercises);
    const metrics=M.measure(exercises);
    const selectedKind=choices.get(series);
    const kind=selectedKind ? M.recordedKind(selectedKind.kind) : actionValues(item).kind;
    const keys=kind==="body"?["maxReps"]:kind==="assist"?["minAssist","maxReps"]:kind==="load" && (selectedKind ? M.recordedBasis(selectedKind.basis) : actionValues(item).basis)==="total"?["maxWeight","avgWeight","estimated","maxReps"]:["maxWeight","avgWeight","maxReps"];
    trendKeys=kind==="body" || kind==="assist"?keys:[...keys,"volume"];
    if (!trendKeys.includes(trend)) trend=trendKeys[0];
    trendRows=matching.map(({record,exercises})=>({id:record.id,date:record.date,metrics:M.measure(exercises)}));
    const seriesControl=choices.size>1?'<div class="fit-filters"><label>查看哪类历史训练<select data-series>'+
      flatOptions([...choices].map(([key,ex])=>[key,seriesLabel(ex)]),series)+
      '</select></label></div><p class="fit-hint">按负重类型和填写方式分开查看。</p>':"";
    const defaults=actionValues(item);
    panel.innerHTML='<div class="fit-detail-title">'+muscleIcon(defaults.muscle)+'<h2>'+esc(item.name)+'</h2>'+
      '<button type="button" class="fit-icon-button" data-open-fit-settings aria-label="动作设置">'+gearIcon+'</button></div>'+
      '<p class="fit-hint">'+(item.deleted?"已从动作库删除 · ":"")+
      '最近训练 '+esc(all[0]?.record.date || "—")+'</p>'+
      '<div class="fit-detail-tags">'+(defaults.muscle?'<span>'+esc(muscleLabel(defaults.muscle))+'</span>':"")+
      '<span>'+esc(kindLabel(defaults.kind))+'</span></div>'+
      (item.guide?'<details class="guide-fold"><summary>动作要领</summary>'+guideHTML(item)+'</details>':"")+(item.deleted?"":startButton())+seriesControl+
      detailMetricGroup("历史最佳",[
        ["历史最高重量",metrics.maxWeight,"kg"],["单组最多次数",maxPrimary(exercises),"次"],
        ["单组最高容量",metrics.maxSetVolume,"kg"],["单场最高容量",maxValue(matching.map(e=>M.measure(e.exercises).volume)),"kg"]
      ],true)+detailMetricGroup("累计数据",[
        ["训练场次",matching.length,"场"],["累计组数",metrics.sets,"组"],["递减段数",metrics.drops,"段"],["累计次数",metrics.reps,"次"]
      ])+
      '<section class="fit-section fit-trend" id="fitActionTrend"></section>'+
      '<section class="fit-section"><h3>完整训练历史</h3>'+(all.length?all.map(entry=>
        '<details class="fit-extra"><summary>'+esc(entry.record.date)+' · '+M.measure(entry.exercises).sets+' 组</summary>'+
        entry.exercises.map(ex=>'<p class="fit-hint">'+esc(ex.name+" · "+seriesLabel(ex))+'</p>'+groupsHTML([ex])).join("")+
        '<button type="button" class="fit-link" data-fit-date-jump="'+esc(entry.record.date)+'">查看当天完整训练</button></details>').join(""):"<p>暂无已完成记录。</p>")+'</section>';
    renderTrend();
  }
  function maxValue(values) { const known=values.filter(v=>v!=null);return known.length?Math.max(...known):null; }
  function maxPrimary(exercises) { return maxValue(exercises.flatMap(M.setsOf).map(set=>M.numeric(set?.reps))); }
  function statsRangeLabel() {
    const {preset,start,end}=filters.stats;
    if (preset==="all") return "全部时间";
    if (preset!=="custom") return ranges.find(([key])=>key===preset)[1];
    if (start && end) return start+" 至 "+end;
    if (start) return start+" 起";
    return end?"截至 "+end:"自定义（不限）";
  }

  function statsToolbar() {
    const {preset,start,end}=filters.stats;
    const quickRanges=[["week","本周"],["month","本月"],["all","全部"]];
    return '<div class="fit-stats-toolbar"><div class="stats-range-line"><div class="stats-quick-range" role="group" aria-label="快捷日期范围">'+
      quickRanges.map(([key,label])=>'<button type="button" data-quick-range="'+key+'" aria-pressed="'+(preset===key)+'">'+label+'</button>').join("")+
      '</div><div class="stats-extra-range"><select aria-label="更多范围" data-range="stats">'+
      flatOptions(ranges.map(([key,label])=>[key,key==="all"?"全部时间":label]),preset)+'</select></div></div>'+
      '<div class="fit-options fit-stats-custom"'+(preset==="custom"?"":" hidden")+'>'+
      '<label>开始日期<input type="date" data-date-key="start" data-for-range="stats" value="'+esc(start)+'"></label>'+
      '<label>结束日期<input type="date" data-date-key="end" data-for-range="stats" value="'+esc(end)+'"></label></div></div>';
  }

  function statValue(value,unit) {
    return '<span>'+number(shownWeight(value,unit))+'</span>'+(value==null?"":'<small>'+esc(shownUnit(unit))+'</small>');
  }

  function statsValueFor(row,key) {
    if (key==="sessions") return 1;
    if (key==="strength" || key==="cardio") return row[key]?1:null;
    return row[key];
  }

  function distanceText(date,today) {
    if (!date) return "—";
    const days=(Date.parse(today)-Date.parse(date))/dayMs;
    return days===0?"今天":days+" 天";
  }

  function statCards(report, keys) {
    return '<div class="fit-stats-cards">'+keys.map(key=> {
      const [label,unit]=statsLabels[key];
      return '<button type="button" class="fit-stat pressable" data-stats-detail="'+key+'">'+
      '<span>'+label+'</span><b class="'+(key==="cardio"?"fit-b-cardio ":"")+
      (number(shownWeight(report[key],unit)).length>7?"fit-stats-long-value":
        number(shownWeight(report[key],unit)).length>5?"fit-stats-medium-value":"")+'">'+statValue(report[key],unit)+
      '</b><span class="fit-stats-arrow" aria-hidden="true">›</span></button>';
    }).join("")+'</div>';
  }

  function muscleCards(report,today) {
    const maximum=Math.max(1,report.unassigned,...Object.values(report.muscle).map(area=>area.sets));
    const items=[...M.muscles,"unassigned"].map(name=>{
      const unknown=name==="unassigned";
      const label=unknown?"未归类":name;
      const {sets,sessions,last}=unknown?{sets:report.unassigned}:report.muscle[name];
      if (unknown && !sets) return "";
      return '<button type="button" class="fit-stats-muscle pressable" data-stats-detail="'+esc(name)+'">'+
        '<strong>'+esc(label)+'</strong><span class="fit-stats-bar" aria-hidden="true"><i style="width:'+
        (100*sets/maximum)+'%"></i></span><span>'+sets+' 组</span>'+
        '<small>'+(unknown?"待归类":sessions+' 场 · '+distanceText(last,today))+'</small><span aria-hidden="true">›</span></button>';
    }).join("");
    return '<section class="fit-section fit-stats-section"><h3>肌群组数</h3>'+
      '<div class="fit-stats-muscles">'+items+'</div>'+
      '<button type="button" class="fit-history-link pressable" data-stats-detail="cardio"><span>有氧</span><small>'+
      '距上次 '+distanceText(report.cardioLast,today)+' ›</small></button></section>';
  }

  function statsChart(panel,rows,metric,label,unit,view,empty) {
    const points=M.dailyTrend(rows,metric).map(point=>({...point,value:shownWeight(point.value,unit),day:Date.parse(point.date)/dayMs}));
    panel.innerHTML=trendPlotHTML(points,label,shownUnit(unit),empty);
    if (points.length>1) return mountTrendPlot(panel,points,shownUnit(unit),view);
  }

  function renderStatsTrend() {
    statsPlot?.disconnect();
    const [label,unit]=statsLabels[statsMetric];
    statsPlot=statsChart(byId("fitStatsTrend"),statsReport.rows,row=>statsValueFor(row,statsMetric),label,unit,statsView,
      statsReport.sessions?"所选范围暂无此指标的有效数据。":"所选范围没有已完成训练。");
  }

  function renderStats() {
    const panel=byId("fitAnalysisPanel");
    if (!panel.querySelector("[data-range=stats]"))
      panel.innerHTML=statsToolbar()+'<div id="fitStats"></div>';
    for (const button of panel.querySelectorAll("[data-quick-range]")) {
      button.setAttribute("aria-pressed",String(button.dataset.quickRange===filters.stats.preset));
    }
    const today=api.today();
    const [start,end]=selectedRange("stats");
    const box=byId("fitStats");
    statsPlot?.disconnect();
    if (start && end && start>end) {
      box.innerHTML='<p class="fit-inline-error" role="alert">结束日期不能早于开始日期。</p>';
      return;
    }
    statsReport=M.summarize(records(),owner(),[start,end],today);
    const lastTraining = statsReport.last === today ? "今天" : statsReport.last;
    const overview=statCards(statsReport,["sessions","volume","cardio"]);
    const context=lastTraining ? '<p class="fit-stats-context">最近训练　'+esc(lastTraining)+'</p>' : "";
    const chart='<section class="fit-section fit-trend fit-stats-section stats-graph"><div class="fit-trend-head"><h3>训练趋势</h3>'+
      '<div class="fit-trend-controls"><select aria-label="趋势指标" data-stats-metric>'+
      flatOptions(statsTrends.map(key=>[key,statsLabels[key][0]]),statsMetric)+'</select></div></div>'+
      '<div id="fitStatsTrend"></div></section>';
    const metrics=statCards(statsReport,["strength","sets","reps"]);
    const muscles=muscleCards(statsReport,today);
    switch (document.documentElement.dataset.palette) {
      case "forest":
        box.innerHTML=chart+overview+muscles+metrics+context;
        break;
      case "glass":
        box.innerHTML=statCards(statsReport,["volume","sessions","cardio"])+chart+metrics+context+muscles;
        break;
      case "pop":
        box.innerHTML=chart+overview+context+metrics+muscles;
        break;
      default:
        box.innerHTML=overview+context+chart+muscles+metrics;
    }
    renderStatsTrend();
    if (statsDetail && !byId("fitStatsView").classList.contains("closing")) renderStatsDetail();
  }

  function statsRecordList(rows,describe,cardio=false) {
    if (!rows.length) return '<p class="fit-hint">所选范围没有符合条件的已完成训练。</p>';
    return '<ul class="fit-stats-records">'+rows.slice().sort((a,b)=>
      b.record.date.localeCompare(a.record.date) || (b.record._upd||0)-(a.record._upd||0)).map(row=>
      '<li><button type="button" class="fit-history-link pressable" data-fit-date-jump="'+esc(row.record.date)+'">'+
      '<span><time datetime="'+esc(row.record.date)+'">'+esc(row.record.date)+'</time><small>'+esc(describe(row))+'</small></span>'+
      '<span aria-hidden="true">›</span></button>'+(cardio && row.record.cardio?.length?cardioSummary(row.record.cardio):"")+'</li>').join("")+'</ul>';
  }

  function renderStatsDetail() {
    statsDetailPlot?.disconnect();
    const detail=statsDetail;
    const isMuscle=M.muscles.includes(detail);
    const unknown=detail==="unassigned";
    const cardio=detail==="cardio";
    const focused=isMuscle || unknown;
    const title=unknown?"未归类主组":isMuscle?muscleLabel(detail):statsLabels[detail][0];
    const matchesArea=entry=>unknown?!entry.primary && entry.metrics.sets>0:entry.primary===detail;
    const areaSets=row=>row.exercises.filter(matchesArea).reduce((sum,entry)=>sum+entry.metrics.sets,0);
    const rows=statsReport.rows.filter(row=>unknown?areaSets(row)>0:isMuscle?row.trained.has(detail):
      (detail==="sets"?row.sets>0:statsValueFor(row,detail)!==null));
    const count=rows.length;
    let metrics="", related="";
    if (focused) {
      const sets=unknown?statsReport.unassigned:statsReport.muscle[detail].sets;
      metrics=detailMetric(["训练场次",count,"场"])+detailMetric(["主组数",sets,"组"]);
      const byAction=new Map();
      for (const row of rows) {
        for (const entry of row.exercises.filter(matchesArea)) {
          const id=M.idOf(entry.exercise);
          const action=byAction.get(id) || {name:entry.exercise.name,sets:0};
          action.sets+=entry.metrics.sets;
          byAction.set(id,action);
        }
      }
      const historical=personalCatalog().filter(item=>item.deleted);
      const names=new Map([...catalog(),...historical].map(item=>[item.id,item.name]));
      related='<section class="fit-section"><h3>相关动作</h3>'+(byAction.size?[...byAction]
        .sort((a,b)=>b[1].sets-a[1].sets).map(([id,{name,sets}])=>
          '<button type="button" class="fit-history-link pressable" data-open-action="'+esc(id)+'"><span>'+
          esc(names.get(id) || name)+'</span><small>'+sets+' 组 ›</small></button>').join(""):
        '<p class="fit-hint">该范围没有对应动作。</p>')+'</section>';
    } else {
      const [label,unit]=statsLabels[detail];
      metrics=detailMetric([label,statsReport[detail],unit]);
      if (!["sessions","strength","cardio"].includes(detail)) metrics+=detailMetric(["有数据的训练",count,"场"]);
      if (cardio) {
        const byType=new Map();
        let recorded=0;
        for (const row of rows) {
          if (row.record.cardio?.length) recorded++;
          for (const item of row.record.cardio || []) {
            const type=cardioName(item);
            byType.set(type,(byType.get(type)||0)+1);
          }
        }
        metrics+=detailMetric(["已记录有氧项目",recorded,"场"]);
        if (byType.size) related='<section class="fit-section"><h3>有氧项目</h3>'+
          '<ul class="fit-stats-types">'+[...byType].sort((a,b)=>b[1]-a[1]).map(([name,count])=>
            '<li><span>'+esc(name)+'</span><strong>'+count+' 项</strong></li>').join("")+'</ul></section>';
      }
    }
    const summary=row=>{
      if (focused) return areaSets(row)+" 组";
      if (detail==="reps" || detail==="volume") return number(row[detail])+" "+statsLabels[detail][1];
      if (cardio) return row.record.cardio?.length?row.record.cardio.length+" 个有氧项目":"仅标记有氧";
      return [row.strength?"无氧":"",row.cardio?"有氧":"",row.sets?row.sets+" 组":""].filter(Boolean).join(" · ");
    };
    const panel=byId("fitStatsContent");
    panel.innerHTML='<h2 id="fitStatsDetailTitle">'+esc(title)+'</h2><p class="fit-hint">'+esc(statsRangeLabel())+'</p>'+
      '<dl class="fit-stats-detail-metrics">'+metrics+'</dl>'+
      (focused||cardio?'<section class="fit-section fit-trend"><h3>'+(cardio?"有氧训练趋势":"主组趋势")+
        '</h3><div id="fitStatsDetailTrend"></div></section>':"")+related+
      '<section class="fit-section"><h3>训练明细（'+count+' 场）</h3>'+statsRecordList(rows,summary,cardio)+'</section>';
    if (focused || cardio) statsDetailPlot=statsChart(byId("fitStatsDetailTrend"),rows,cardio?()=>1:areaSets,
      cardio?"有氧训练":"主组数",cardio?"场":"组",{},
      "所选范围没有符合条件的已完成训练。");
  }

  function showStatsDetail(button) {
    statsDetail=button.dataset.statsDetail;
    renderStatsDetail();
    byId("fitStatsView").querySelector(".fit-action-sheet").scrollTop=0;
    button.focus({preventScroll:true});
    api.open("fitStatsView");
    byId("fitStatsClose").focus({preventScroll:true});
  }

  function refresh() {
    if (!api) return;
    if (page==="history") {
      const panel=byId("fitAnalysisPanel");
      if (!panel.querySelector("[data-fit-search]")) panel.innerHTML=libraryToolsHTML();
      library.items=entries();
      renderLibraryResults();
    } else if (page==="stats") renderStats();
    if (activeId && !byId("fitActionView").classList.contains("hidden")) renderDetail();
  }
  function showAction(id,related=false) {
    if(!related) guideTrail.length=0;
    const previous=activeId;
    activeId=id;
    if(previous!==id) {series="";trend="maxWeight";trendView={};}
    renderDetail();
    byId("fitActionView").querySelector(".fit-action-sheet").scrollTop=0;
    api.open("fitActionView");
  }
  function bind(container) {
    container.addEventListener("click",event=>{
      const button=event.target.closest("button");
      if(!button) return;
      if(button.dataset.guideNext) {
        guideTrail.push({id:activeId,scroll:byId("fitActionView").querySelector(".fit-action-sheet").scrollTop});
        showAction(button.dataset.guideNext,true);
        return;
      }
      if(button.hasAttribute("data-use-action")) {
        const selected=catalog().find(entry=>entry.id===activeId);
        if(!selected) return;
        api.close("fitActionView");
        if(!byId("fitStatsView").classList.contains("hidden")) api.close("fitStatsView");
        api.addToDraft([selected]);
        return;
      }
      if(button.dataset.openAction) showAction(button.dataset.openAction);
      if(button.dataset.statsDetail) showStatsDetail(button);
      if(button.dataset.quickRange) {
        const select=byId("fitAnalysisPanel").querySelector("[data-range=stats]");
        select.value=button.dataset.quickRange;
        select.dispatchEvent(new Event("change",{bubbles:true}));
      }
      if(button.hasAttribute("data-open-fit-settings")) openActionSettings(button);
      if(button.hasAttribute("data-fit-metric-help")) openActionSettings(button,"metrics");
      if(button.hasAttribute("data-fit-clear-search")) {
        const input=button.parentElement.querySelector("[data-fit-search]");
        input.value="";
        input.focus({preventScroll:true});
        input.dispatchEvent(new Event("input",{bubbles:true}));
        return;
      }
      if(button.hasAttribute("data-add-action")) {
        activeId="";
        guideTrail.length=0;
        byId("fitActionContent").innerHTML='<h2>添加动作</h2>'+actionForm();
        byId("fitActionView").querySelector(".fit-action-sheet").scrollTop=0;
        api.open("fitActionView");
      }
      if(button.dataset.fitDateJump) {
        const openDay=()=>{selectPage("record");api.goDate(button.dataset.fitDateJump);};
        if (button.closest("#fitStatsView")) api.close("fitStatsView",openDay);
        else api.close("fitActionView",()=>{
          if (statsDetail) api.close("fitStatsView",openDay);
          else openDay();
        });
      }
    });
    container.addEventListener("change",event=>{
      const t=event.target, d=t.dataset;
      if (t.matches("[data-stats-metric]")) {
        statsMetric=t.value;
        statsView={};
        renderStatsTrend();
        return;
      }
      if(d.range) filters[d.range].preset=t.value;
      else if(d.dateKey) filters[d.forRange][d.dateKey]=t.value;

      else if(t.matches("[data-series]")) { series=t.value; trendView={}; }
      else if(t.matches("[data-trend]")) trend=t.value;
      else return;
      if (d.range==="detail" || d.forRange==="detail" || t.matches("[data-trend]")) {
        if (!t.matches("[data-trend]")) trendView={};
        renderTrend();
        return;
      }
      if (d.range==="stats" || d.forRange==="stats") {
        byId("fitAnalysisPanel").querySelector(".fit-stats-custom").hidden=filters.stats.preset!=="custom";
        statsView={};
        renderStats();
        return;
      }
      refresh();
    });
  }

  let openSelect;
  function closeSelect(restoreFocus=false) {
    if (!openSelect) return false;
    const {trigger,popup}=openSelect;
    openSelect=null;
    popup.remove();
    trigger.setAttribute("aria-expanded","false");
    if (restoreFocus && trigger.isConnected) trigger.focus();
    return true;
  }

  function openSelectList(select,trigger) {
    if (openSelect?.trigger===trigger) { closeSelect(); return; }
    closeSelect();
    const popup=document.createElement("div");
    popup.id="fit-select-options";
    popup.className="fit-name-pop fit-select-pop on";
    popup.setAttribute("role","listbox");
    popup.setAttribute("aria-label",trigger.getAttribute("aria-label"));
    const pick=option=>{
      select.value=option.value;
      closeSelect(true);
      select.dispatchEvent(new Event("change",{bubbles:true}));
    };
    for (const option of select.options) {
      const button=document.createElement("button");
      button.type="button";
      button.className="fit-name-item";
      button.setAttribute("role","option");
      button.setAttribute("aria-selected",String(option.selected));
      button.disabled=option.disabled;
      button.textContent=option.textContent;
      button.onclick=()=>pick(option);
      popup.append(button);
    }
    document.body.append(popup);
    const rect=trigger.getBoundingClientRect();
    const viewport=window.visualViewport;
    const lower=(viewport?.offsetTop||0)+(viewport?.height||innerHeight);
    const below=lower-rect.bottom-8;
    const above=rect.top-(viewport?.offsetTop||0)-8;
    const openAbove=below<Math.min(210,popup.scrollHeight) && above>below;
    popup.style.width=rect.width+"px";
    popup.style.left=rect.left+"px";
    popup.style.maxHeight=Math.min(210,Math.max(48,openAbove?above:below))+"px";
    popup.style.top=(openAbove?rect.top-popup.offsetHeight-4:rect.bottom+4)+"px";
    openSelect={trigger,popup};
    trigger.setAttribute("aria-expanded","true");
    const focusOption=button=>{
      if (!button) return;
      if (!select.closest("#fitSettingsView")) { button.focus(); return; }
      button.focus({preventScroll:true});
      const top=button.offsetTop;
      if (top<popup.scrollTop) popup.scrollTop=top;
      else if (top+button.offsetHeight>popup.scrollTop+popup.clientHeight) {
        popup.scrollTop=top+button.offsetHeight-popup.clientHeight;
      }
    };
    focusOption(popup.querySelector('[aria-selected="true"]:not(:disabled)') || popup.querySelector("button:not(:disabled)"));
    popup.addEventListener("keydown",event=>{
      const options=[...popup.querySelectorAll("button:not(:disabled)")];
      const index=options.indexOf(document.activeElement);
      const keys={"ArrowDown":index+1,"ArrowUp":index-1,Home:0,End:options.length-1};
      if (event.key==="Escape") { event.preventDefault(); closeSelect(true); }
      else if (Object.hasOwn(keys,event.key)) {
        event.preventDefault();
        focusOption(options[Math.max(0,Math.min(options.length-1,keys[event.key]))]);
      } else if (event.key==="Tab") closeSelect(true);
    });
  }

  function enhanceSelects(root) {
    for (const select of root.querySelectorAll("select:not([data-fit-styled])")) {
      select.dataset.fitStyled="";
      const trigger=document.createElement("button");
      trigger.type="button";
      trigger.className="fit-select-trigger";
      trigger.setAttribute("aria-haspopup","listbox");
      trigger.setAttribute("aria-controls","fit-select-options");
      trigger.setAttribute("aria-expanded","false");
      const caption=select.getAttribute("aria-label") || select.closest("label")?.firstChild?.textContent?.trim();
      const update=()=>{
        const selected=select.selectedOptions[0]?.textContent || "";
        const quick=select.dataset.range==="stats" && ["week","month","all"].includes(select.value);
        trigger.textContent=quick?"更多范围":selected;
        trigger.setAttribute("aria-label",quick?caption:[caption,selected].filter(Boolean).join(" · "));
        trigger.disabled=select.disabled;
      };
      update();
      select.addEventListener("change",update);
      select.addEventListener("invalid",event=>{event.preventDefault();trigger.focus();openSelectList(select,trigger);});
      trigger.onclick=()=>openSelectList(select,trigger);
      select.hidden=true;
      select.after(trigger);
    }
  }

  function init(adapter) {
    api=adapter;
    for (const root of [byId("segFitness"),byId("fitForm"),byId("fitPickerView"),byId("fitActionView"),byId("fitSettingsView")]) {
      const observer=new MutationObserver(()=>{
        if (openSelect && (!openSelect.trigger.isConnected || !openSelect.trigger.getClientRects().length)) closeSelect();
        enhanceSelects(root);
      });
      observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:["class","hidden"]});
      enhanceSelects(root);
    }
    document.addEventListener("pointerdown",event=>{
      if (openSelect && !openSelect.popup.contains(event.target) && !openSelect.trigger.contains(event.target)) closeSelect();
    },true);
    document.addEventListener("scroll",event=>{
      if (openSelect && !openSelect.popup.contains(event.target)) closeSelect();
    },true);
    window.visualViewport?.addEventListener("resize",()=>closeSelect());
    bindLibrary(byId("fitAnalysisPanel"),false);
    bindLibrary(byId("fitPickerView"),true);
    byId("pickBack").onclick=()=>api.close("fitPickerView");
    // Discard closed picker DOM and the snapshot of the user's library.
    const pickerLayer=byId("fitPickerView");
    new MutationObserver(()=>{
      if(!pickerLayer.classList.contains("hidden")) return;
      byId("pickerTools").replaceChildren();
      byId("pickerList").replaceChildren();
      picker=null;
    }).observe(pickerLayer,{attributes:true,attributeFilter:["class"]});
    byId("fitPickEx").onclick=openPicker;
    byId("pickApply").onclick=()=>{
      if(!picker.selection.size) return;
      api.close("fitPickerView");
      api.addToDraft([...picker.selection.values()]);
    };
    bind(byId("segFitness"));
    bind(byId("bookCreate"));
    byId("fitSubTabs").addEventListener("click",event=>{
      const button=event.target.closest("[data-fit-page]");
      if(button) selectPage(button.dataset.fitPage);
    });
    bindSettings();
    bind(byId("fitActionView"));
    const statsLayer=byId("fitStatsView"), actionLayer=byId("fitActionView");
    bind(statsLayer);
    byId("fitStatsClose").onclick=()=>api.close("fitStatsView");
    statsLayer.addEventListener("click",event=>{if(event.target===statsLayer) api.close("fitStatsView");});
    statsLayer.addEventListener("keydown",event=>{
      if (event.key==="Escape" && !event.defaultPrevented) api.close("fitStatsView");
    });
    new MutationObserver(()=>{
      if (statsLayer.classList.contains("hidden")) {
        statsDetailPlot?.disconnect();
        statsDetail="";
        byId("fitStatsContent").innerHTML="";
      }
    }).observe(statsLayer,{attributes:true,attributeFilter:["class"]});
    new MutationObserver(()=>{
      if (statsLayer.classList.contains("hidden") || statsLayer.classList.contains("closing")) return;
      statsLayer.inert=!actionLayer.classList.contains("hidden") && !actionLayer.classList.contains("closing");
    }).observe(actionLayer,{attributes:true,attributeFilter:["class"]});
    byId("fitActionView").addEventListener("submit",event=>{
      if (!event.target.matches("[data-action-settings]")) return;
      event.preventDefault();
      const settings=Object.fromEntries(new FormData(event.target));
      settings.name=settings.name.trim();
      if (!settings.name) return;
      const id=api.saveAction(activeId,settings);
      if (!id) return;
      activeId=id;
      refresh();
      renderDetail();
    });
    byId("fitActionClose").onclick=closeAction;
    byId("fitActionView").addEventListener("click",event=>{if(event.target.id==="fitActionView") closeAction();});
    byId("fitCardioAdd").onclick=()=>{
      const items=readCardio();
      api.enableCardio();
      renderCardio([...items,cardioBlank()]);
    };
    byId("fitCardioItems").addEventListener("click",event=>{
      const row=event.target.closest("[data-aerobic]");
      if(event.target.closest("[data-aerobic-remove]") && row) {
        const items=readCardio();items.splice(Number(row.dataset.aerobic),1);renderCardio(items);
      }
    });
    byId("fitCardioItems").addEventListener("input",cardioPreview);
    byId("fitCardioItems").addEventListener("change",event=>{
      if(event.target.matches("[data-aerobic-type]")) renderCardio(readCardio());
    });
    selectPage("record");
  }

  window.FitnessUI={init,catalog,closeAction,backLibrary,setupHTML,hydrate,metadata,renderCardio,readCardio,cardioSummary,groupsHTML,segmentText,refresh,selectPage,closeSelect};
})();
