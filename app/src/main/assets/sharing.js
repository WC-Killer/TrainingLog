"use strict";

const trainingShare=(()=>{
  const M=FitnessModel;
  const width=520, margin=32, contentWidth=width-2*margin;
  const bodyTop=247, bodyBottom=1500, scale=2;
  const palettes={
    forest:{paper:"#F4EEE4",ink:"#19362B",muted:"#46584A",accent:"#2A624B",rule:"#A5B9A7",panel:"#DDE9D3"},
    glass:{paper:"#103F55",ink:"#FFFFFF",muted:"#DEF9F6",accent:"#91FFE4",rule:"#7DB5BE",panel:"#E1FFF6"},
    paper:{paper:"#F4EEE3",ink:"#25211E",muted:"#62584D",accent:"#A53427",rule:"#C9BCA8",panel:"#FFF9EF"},
    pop:{paper:"#FFCC80",ink:"#151515",muted:"#37253C",accent:"#512576",rule:"#151515",panel:"#BAFAA9"}
  };
  let colors=palettes.paper, pop=false, glass=false;
  const sans='"Noto Sans CJK SC","Microsoft YaHei",sans-serif';
  const serif='"DM Serif Display",Georgia,serif';
  const formatter=new Intl.NumberFormat("zh-CN",{maximumFractionDigits:2});
  const number=value=>formatter.format(value);
  const canvas=byId("trainingShareImage");
  const preview=canvas.parentElement;
  const context=canvas.getContext("2d");
  const native=typeof window.TrainingDevice?.shareTrainingImage==="function";
  let pages=[], page=0, summary, pending=0;

  function wrap(value,maxWidth,font) {
    context.font=font;
    const lines=[];
    let line="";
    for(const char of String(value ?? "").replace(/\s+/g," ").trim()) {
      if(line && context.measureText(line+char).width>maxWidth) {
        lines.push(line.trimEnd());
        line=char.trimStart();
      } else line+=char;
    }
    if(line) lines.push(line);
    return lines;
  }

  function exerciseParts(exercise) {
    const kind=M.weightKind(exercise.kind);
    function segment(values) {
      const weight=M.numeric(values.weight), reps=M.numeric(values.reps);
      const load=kind==="body"?"自重":weight===null?"重量未填":
        (kind==="assist"?"辅助 ":"")+number(shownWeight(weight))+" "+weightUnit();
      return load+" × "+(reps===null?"—":number(reps));
    }
    const parts=[];
    M.setsOf(exercise).filter(Boolean).forEach((set,i)=>{
      parts.push({text:(i+1)+".  "+segment(set)});
      for (const drop of (set.drops||[]).filter(Boolean)) parts.push({text:"递减  "+segment(drop),drop:true});
    });
    return parts.length?parts:[{text:"未填写组次"}];
  }

  function cardioParts(item) {
    return Object.entries(M.cardioValues(item)).flatMap(([key,value])=>{
      if (key==="note" || !Object.hasOwn(M.cardioFields,key) || value==null || value==="") return [];
      const [label,unit]=M.cardioFields[key];
      const valueText=typeof value==="number" ? number(value):value;
      return [{text:label+"  "+valueText+(unit?" "+unit:"")}];
    });
  }

  function layout(record) {
    const exercises=(record.exercises||[]).filter(Boolean);
    const cardio=(record.cardio||[]).filter(Boolean);
    const totals=M.measure(exercises);
    const resolveMuscle=M.muscleResolver(loadFit(),fitOwner());
    const minutes=cardio.reduce((sum,item)=>sum+(M.numeric(item.fields?.minutes)||0),0);
    const items=[
      ...exercises.map(ex=>({
        title:ex.name||"力量训练",
        subtitle:[resolveMuscle(ex),ex.basis==="side"?"单侧":""].filter(Boolean).join(" · "),
        parts:exerciseParts(ex)
      })),
      ...cardio.map(item=>({title:item.type==="自定义"?(item.name||"自定义有氧"):item.type||"有氧",
        subtitle:"有氧训练",parts:cardioParts(item)}))
    ];
    const focus=totals.volume!==null?{label:"训练容量",value:number(shownWeight(totals.volume)),unit:weightUnit()}:
      minutes?{label:"有氧时长",value:number(minutes),unit:"分钟"}:{label:"训练组数",value:number(totals.sets),unit:"组"};
    const date=new Date(record.date+"T12:00:00");
    summary={date:record.date,status:record.done?"已完成":"计划中",focus,
      dateLabel:Number.isNaN(date.getTime())?record.date:
        date.toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric",weekday:"short"}),
      details:[(record.parts||[]).join("、"),items.length+" 项训练",totals.sets+" 组",
        minutes?number(minutes)+" 分钟":""].filter(Boolean).join(" · ")};
    const result=[{rows:[],end:bodyTop}];
    let current=result[0];
    const addPage=()=>{
      current={rows:[],end:bodyTop};
      result.push(current);
    };
    items.forEach((item,index)=>{
      const name=wrap(item.title,contentWidth-52,"700 23px "+sans);
      const subtitle=wrap(item.subtitle,contentWidth-52,"500 15px "+sans);
      const lines=item.parts.flatMap(part=>wrap(part.text,contentWidth-64,"500 19px "+sans)
        .map(text=>({text,drop:part.drop})));
      const headingHeight=26+name.length*29+subtitle.length*21;
      let offset=0;
      do {
        if(current.end+headingHeight+(offset<lines.length?28:0)>bodyBottom && current.rows.length) addPage();
        const capacity=Math.max(1,Math.floor((bodyBottom-current.end-headingHeight)/28));
        const segment=lines.slice(offset,offset+capacity);
        current.rows.push({index:index+1,name,subtitle,segment,continued:offset>0});
        current.end+=headingHeight+segment.length*28;
        offset+=segment.length;
        if(offset<lines.length) addPage();
      } while(offset<lines.length);
    });
    return result;
  }

  function text(value,x,y,font,color=colors.ink) {
    context.font=font;
    context.fillStyle=color;
    context.fillText(value,x,y);
  }
  function rule(y,color=colors.rule) {
    context.fillStyle=color;
    context.fillRect(margin,y,contentWidth,1);
  }

  // Reuse the bundled illustration without including any workout text in the SVG.
  async function loadRunner() {
    const symbol=byId("bell-runner");
    const style=getComputedStyle(document.documentElement);
    const vars=["--bell","--lace"].map(key=>[key,style.getPropertyValue(key).trim()])
      .filter(([,value])=>/^#[0-9a-f]{6}$/i.test(value)).map(([key,value])=>key+":"+value).join(";");
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="464" height="480" viewBox="0 0 232 240" style="'+vars+'">'+symbol.innerHTML+'</svg>';
    const image=new Image();
    image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
    await image.decode();
    return image;
  }
  async function loadGlass() {
    const images=await Promise.all(["tide.webp","crystal.webp"].map(async src=>{
      const image=new Image();
      image.src=src;
      await image.decode();
      return image;
    }));
    return images;
  }
  let runner,glassArt;
  function paint() {
    const current=pages[page];
    canvas.width=width*scale;
    const height=Math.max(390,current.end+58);
    canvas.height=height*scale;
    context.scale(scale,scale);
    context.textBaseline="top";
    context.fillStyle=colors.paper;
    context.fillRect(0,0,width,height);

    if (glass && glassArt) {
      context.drawImage(glassArt[0],0,0,width,height);
      context.fillStyle="rgba(3,31,52,.62)";
      context.fillRect(0,0,width,height);
    }
    text("训练日记",margin,32,"800 31px "+sans);
    text(summary.status,width-margin-68,39,"700 16px "+sans,colors.accent);
    text(summary.dateLabel,margin,77,"500 17px "+sans,colors.muted);
    rule(106,colors.ink);
    context.fillStyle=colors.panel;
    if ((glass || pop) && context.roundRect) {
      context.beginPath();
      context.roundRect(margin,119,contentWidth,106,23);
      context.fill();
      context.strokeStyle=glass?"#ffffff":colors.ink;
      context.lineWidth=glass?1:2.5;
      context.stroke();
    } else context.fillRect(margin,119,contentWidth,106);
    const panelInk=glass?"#06354A":colors.ink;
    const panelLabel=glass?"#195162":colors.muted;
    text(summary.focus.label,margin+14,129,"500 16px "+sans,panelLabel);
    let digitSize=52;
    context.font=(pop?"800 ":"")+digitSize+"px "+(pop||glass?sans:serif);
    const wide=context.measureText(summary.focus.value).width;
    if (wide>contentWidth-114) digitSize=Math.max(14,Math.floor(digitSize*(contentWidth-114)/wide));
    const font=(pop?"800 ":"")+digitSize+"px "+(pop||glass?sans:serif);
    text(summary.focus.value,margin+14,145,font,panelInk);
    const valueWidth=context.measureText(summary.focus.value).width;
    text(summary.focus.unit,margin+23+valueWidth,174,glass?"600 20px "+sans:"italic 20px "+serif,glass?panelLabel:colors.accent);
    const metricLine=wrap(summary.details,contentWidth-28,"500 15px "+sans);
    text(metricLine[0] || "",margin+14,202,"500 15px "+sans,panelLabel);

    if (pop && runner && valueWidth<contentWidth-200 &&
        context.measureText(metricLine[0] || "").width<contentWidth-138) {
      context.drawImage(runner,width-margin-110,122,96,99);
    }
    if (glass && glassArt && valueWidth<contentWidth-200 &&
        context.measureText(metricLine[0] || "").width<contentWidth-138) {
      context.drawImage(glassArt[1],width-margin-117,129,103,84);
    }
    let y=bodyTop;
    for(const row of current.rows) {
      rule(y);
      if (pop) {
        context.beginPath();
        context.arc(margin+17,y+24,17,0,2*Math.PI);
        context.fillStyle=row.index%2?"#feaff0":"#b39bff";
        context.fill();
        context.strokeStyle=colors.ink;
        context.lineWidth=2;
        context.stroke();
      }
      text(String(row.index).padStart(2,"0"),margin+(pop?5:0),y+(pop?14:12),pop?"800 19px "+sans:"italic 27px "+serif,pop?colors.ink:colors.accent);
      y+=12;
      for (const line of row.name) {
        text(line,margin+47,y,"700 23px "+sans);
        y+=29;
      }
      for(const line of row.subtitle) {
        text(line,margin+47,y,"500 15px "+sans,colors.muted);
        y+=21;
      }
      for(const line of row.segment) {
        text(line.text,margin+47,y,"500 19px "+sans,line.drop?colors.accent:colors.ink);
        y+=28;
      }
      y+=14;
    }
    if(!current.rows.length) text("没有动作明细",margin,y+10,"500 17px "+sans,colors.muted);
    rule(height-41);
    text("训练日记",margin,height-29,"600 13px "+sans,colors.muted);
    if(pages.length>1) text((page+1)+" / "+pages.length,width-margin-51,height-29,"500 14px "+sans,colors.muted);
    canvas.setAttribute("aria-label",summary.dateLabel+" · "+summary.status+" · "+summary.focus.label+" "+summary.focus.value+" "+summary.focus.unit);
    byId("sharePages").hidden=pages.length<2;
    byId("sharePageNumber").textContent=(page+1)+" / "+pages.length;
    byId("sharePrevious").disabled=page===0;
    byId("shareNext").disabled=page>=pages.length-1;
    byId("shareSend").textContent=native?(pages.length>1?"分享此图":"分享图片"):(pages.length>1?"下载此图":"下载图片");
    preview.scrollTop=0;
  }

  function status(message) {
    const node=byId("shareStatus");
    node.textContent=message;
    node.hidden=!message;
  }
  async function open(record,trigger) {
    const generation=++pending;
    trigger.focus({preventScroll:true});
    openOverlay("trainingShare");
    canvas.hidden=true;
    byId("sharePages").hidden=true;
    byId("shareSend").disabled=true;
    status("正在生成图片…");
    try {
      const usePop=document.documentElement.dataset.palette==="pop";
      const useGlass=document.documentElement.dataset.palette==="glass";
      const art=useGlass?await loadGlass().catch(()=>null):null;
      const illustration=usePop?await loadRunner().catch(()=>null):null;
      await document.fonts?.load('26px "DM Serif Display"').catch(()=>{});
      if(generation!==pending||byId("trainingShare").classList.contains("hidden")||
          byId("trainingShare").classList.contains("closing")) return;
      glass=useGlass;
      glassArt=art;
      pop=usePop;
      runner=illustration;
      colors=palettes[document.documentElement.dataset.palette] || palettes.paper;
      pages=layout(record);
      page=0;
      paint();
      canvas.hidden=false;
      status("");
      byId("shareSend").disabled=false;
    } catch (_) {
      status("暂时无法生成训练图片。");
    }
  }

  byId("shareClose").onclick=()=>closeOverlay("trainingShare");
  byId("sharePrevious").onclick=()=>{if(page>0){page--;paint();}};
  byId("shareNext").onclick=()=>{if(page<pages.length-1){page++;paint();}};
  byId("shareSend").onclick=()=>{
    status("");
    try {
      const jpeg=canvas.toDataURL("image/jpeg",.9);
      if(native) {
        if(!window.TrainingDevice.shareTrainingImage(jpeg.slice("data:image/jpeg;base64,".length))) {
          status("无法打开分享，请重试。");
        }
      } else {
        const link=document.createElement("a");
        link.href=jpeg;
        link.download="Training-Diary-"+summary.date+(pages.length>1?"-"+(page+1):"")+".jpg";
        link.click();
      }
    } catch (_) {
      status("无法读取图片，请重新生成。");
    }
  };
  return {open};
})();

function showTrainingShare(record,trigger) { return trainingShare.open(record,trigger); }

