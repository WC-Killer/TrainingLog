(function (root) {
  "use strict";

  const marker = "fitness-cardio-v2";
  const muscles = ["胸","肩","背","二头","三头","核心","腿"];
  const kinds = { load:"普通负重", body:"自重", assist:"辅助负重" };
  const bases = { total:"整体重量", side:"单侧重量" };
  const cardioFields = {
    minutes:["时长","分钟"],
    distance:["距离","km"], speed:["速度","km/h"], pace:["配速","分:秒/km"],
    incline:["坡度","%"], resistance:["阻力","档"], reps:["次数","次"],
    stroke:["泳姿",""], hr:["平均心率","bpm"], note:["备注",""]
  };
  const cardioTypes = {
    "跑步":["distance","pace","speed","hr","note"], "爬坡":["distance","incline","speed","hr","note"],
    "骑行":["distance","speed","resistance","hr","note"], "椭圆机":["distance","resistance","hr","note"],
    "跳绳":["reps","hr","note"], "游泳":["distance","stroke","hr","note"],
    "划船机":["distance","resistance","reps","hr","note"], "自定义":["distance","reps","hr","note"]
  };

  for (const fields of Object.values(cardioTypes)) fields.unshift("minutes");
  function cardioValues(item) {
    const fields={...item.fields};
    const distance=numeric(fields.distance), minutes=numeric(fields.minutes);
    if (distance>0 && minutes>0) {
      if (cardioTypes[item.type]?.includes("pace") && !fields.pace) {
        const seconds=Math.round(minutes*60/distance);
        fields.pace=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
      }
      if (cardioTypes[item.type]?.includes("speed") && numeric(fields.speed)===null) fields.speed=distance*60/minutes;
    }
    return fields;
  }

  const canonical = value => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
  const legacyId = name => "legacy:" + canonical(name);
  const idOf = exercise => exercise.actionId || legacyId(exercise.name);
  const weightKind = kind => kind==="body" || kind==="assist" ? kind : "load";
  const weightBasis = basis => basis==="side" ? "side" : "total";
  const recordedKind=kind=>Object.hasOwn(kinds,kind)?kind:"legacy";
  const recordedBasis=basis=>Object.hasOwn(bases,basis)?basis:"original";
  const recordedMuscle=exercise=>exercise.historicalMuscle ?? exercise.muscle ?? "";
  const comparableKey = exercise => JSON.stringify([idOf(exercise), recordedKind(exercise.kind), recordedBasis(exercise.basis)]);
  const ownedBy = (record, owner) => !record._author || (!!owner && record._author === owner);
  const numeric = value => (typeof value === "number" || typeof value === "string" && value.trim() !== "") &&
    Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;

  function setsOf(exercise) {
    if (Array.isArray(exercise.setList) && exercise.setList.length) return exercise.setList;
    const count = Number(exercise.sets) || (numeric(exercise.reps) !== null || numeric(exercise.weight) !== null ? 1 : 0);
    return Array.from({length:Math.max(0,Math.min(300,Math.trunc(count)))},
      () => ({reps:exercise.reps,weight:exercise.weight,drops:[]}));
  }

  function measure(exercises) {
    const result = {sets:0,drops:0,fractional:0,missingReps:0,reps:null,maxWeight:null,avgWeight:null,maxReps:null,maxSetVolume:null,volume:null,estimated:null,minAssist:null};
    let weightReps = 0;
    const max = (key,value) => { result[key] = Math.max(result[key] ?? 0,value); };
    for (const exercise of exercises) {
      const kind = recordedKind(exercise.kind);
      for (const set of setsOf(exercise)) {
        if (!set) continue;
        result.sets++;
        let setVolume = null;
        result.drops+=(set.drops || []).filter(Boolean).length;
        for (const segment of [set,...(set.drops || [])]) {
          if (!segment) continue;
          const reps = numeric(segment.reps), weight = numeric(segment.weight);
          if (reps !== null) {
            result.reps = (result.reps ?? 0) + reps;
            max("maxReps",reps);
            if (!Number.isInteger(reps)) result.fractional++;
          } else result.missingReps++;
          if (weight === null || kind === "body") continue;
          if (kind === "assist") {
            result.minAssist = Math.min(result.minAssist ?? Infinity,weight);
            continue;
          }
          max("maxWeight",weight);
          if (reps === null) continue;
          setVolume = (setVolume ?? 0) + weight * reps;
          weightReps += reps;
          if (weight > 0 && Number.isInteger(reps) && reps >= 1 && reps <= 10 &&
              kind === "load" && recordedBasis(exercise.basis) === "total") {
            max("estimated",reps === 1 ? weight : weight * (1 + reps / 30));
          }
        }
        if (setVolume !== null) {
          result.volume = (result.volume ?? 0) + setVolume;
          max("maxSetVolume",setVolume);
        }
      }
    }
    if (weightReps) result.avgWeight = result.volume / weightReps;
    return result;
  }

  function encode(record) {
    const exercises = [...(record.exercises || [])];
    if (record.cardio?.length) exercises.push({_kind:marker,cardio:record.cardio});
    return exercises;
  }

  function fromCloud(row) {
    const exercises = Array.isArray(row.exercises) ? row.exercises : [];
    return {
      id:row.ext_id,date:row.fit_date,parts:row.parts || [],
      exercises:exercises.filter(item => item && item._kind !== marker),
      cardio:exercises.filter(item=>item?._kind===marker).flatMap(item=>Array.isArray(item.cardio)?item.cardio:[]),
      memo:row.memo || "",done:!!row.done,_cloud:true,_author:row.author_id,_scope:row.couple_id,
      _upd:Date.parse(row.updated_at) || 0
    };
  }

  function catalogue(records, owner, profiles=[]) {
    const entries = new Map(profiles.filter(profile=>ownedBy(profile,owner)).map(profile=>[
      profile.id,{...profile,aliases:new Set([profile.name,...(profile.aliases||[])])}
    ]));
    for (const record of records) {
      if (!ownedBy(record,owner)) continue;
      for (const exercise of record.exercises || []) {
        if (!canonical(exercise.name)) continue;
        const id = idOf(exercise);
        let entry = entries.get(id);
        if (!entry) { entry={id,aliases:new Set(),latest:0,name:exercise.name}; entries.set(id,entry); }
        for (const name of [exercise.name,exercise.label,...(exercise.aliases || [])]) {
          if (canonical(name)) entry.aliases.add(name);
        }
        const recentVersion=exercise.beforeCorrection?.version ?? record._upd ?? 0;
        if (!entry.recent || record.date>entry.recent.date || record.date===entry.recent.date && recentVersion>entry.recent.version) {
          const {kind,basis,muscle}=exercise.beforeCorrection || exercise;
          entry.recent={date:record.date,version:recentVersion,kind,basis,muscle};
        }
        if (exercise.defaults?.updatedAt && exercise.defaults.updatedAt>(entry.defaults?.updatedAt||0)) {
          entry.defaults=exercise.defaults;
        }
        const version = exercise.identityUpdatedAt || 0;
        if (version >= entry.latest && (version || exercise.label)) {
          entry.latest=version;
          entry.name=exercise.label || exercise.name;
        }
      }
    }
    return [...entries.values()];
  }

  function history(records, owner, id, options={}) {
    return records.filter(record=>ownedBy(record,owner) && record.done && record.date &&
      record.id !== options.exclude && (!options.before || record.date < options.before) && (!options.through || record.date <= options.through))
      .map(record => ({record, exercises:(record.exercises || []).filter(exercise =>
        idOf(exercise) === id && (!options.series || comparableKey(exercise) === options.series))}))
      .filter(entry=>entry.exercises.length)
      .sort((a,b)=>b.record.date.localeCompare(a.record.date) || (b.record._upd||0)-(a.record._upd||0));
  }

  const dateKey=date=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
  function range(preset, today, customStart="", customEnd="") {
    const [year,month,day] = today.split("-").map(Number);
    const start = new Date(year,month-1,day);
    if (preset === "all") return ["",""];
    if (preset === "custom") return [customStart,customEnd];
    if (preset === "week") start.setDate(day - ((start.getDay()+6)%7));
    if (preset === "month") start.setDate(1);
    if (preset === "year") start.setMonth(0,1);
    if (preset === "30" || preset === "90") start.setDate(day-Number(preset)+1);
    return [dateKey(start),today];
  }

  function inRange(date, [start,end]) { return !!date && (!start || date>=start) && (!end || date<=end); }

  const knownChest=new Set(["杠铃卧推","杠铃平板卧推","哑铃平板卧推","平板哑铃卧推","哑铃上斜卧推","上斜哑铃卧推"]);
  function muscleResolver(records,owner) {
    const evidence=new Map();
    for (const record of records) {
      if (!record.done || !ownedBy(record,owner)) continue;
      for (const exercise of record.exercises || []) {
        const value=recordedMuscle(exercise);
        if (!muscles.includes(value)) continue;
        const id=idOf(exercise);
        if (!evidence.has(id)) evidence.set(id,new Set());
        evidence.get(id).add(value);
      }
    }
    return exercise=>{
      const saved=recordedMuscle(exercise);
      if (exercise.historicalMuscle==="") return "";
      if (muscles.includes(saved)) return saved;
      const found=evidence.get(idOf(exercise));
      if (found) return found.size===1 ? found.values().next().value : "";
      // A custom variant can reuse the name for a different movement.
      return !exercise.actionId || exercise.actionId===legacyId(exercise.name)
        ? knownChest.has(canonical(exercise.name)) ? "胸" : "" : "";
    };
  }

  function historicalValues(exercise) {
    return {kind:recordedKind(exercise.kind),basis:recordedBasis(exercise.basis),muscle:recordedMuscle(exercise)};
  }

  function historicalRows(records,owner,id) {
    return history(records,owner,id).flatMap(({record})=>record.exercises.flatMap((exercise,index)=>
      idOf(exercise)===id?[{
        key:JSON.stringify([record.id,index]),recordId:record.id,date:record.date,index,
        version:record._upd||0,exercise,values:historicalValues(exercise)
      }]:[]));
  }

  function correctHistorical(records,owner,id,targets,field,value) {
    const allowed=field==="kind" ? [...Object.keys(kinds),"legacy"] :
      field==="basis" ? [...Object.keys(bases),"original"] : field==="muscle" ? [...muscles,""] : [];
    if (!allowed.includes(value)) return null;
    const own=new Map(records.filter(record=>record.done && ownedBy(record,owner)).map(record=>[record.id,record]));
    const updates=[];
    for (const target of targets) {
      const record=own.get(target.recordId), exercise=record?.exercises?.[target.index];
      if (!exercise || idOf(exercise)!==id || (record._upd||0)!==target.version ||
          JSON.stringify(exercise)!==JSON.stringify(target.exercise)) return null;
      if (historicalValues(exercise)[field]!==value) {
        updates.push({record,index:target.index,exercise});
      }
    }
    const property=field==="muscle"?"historicalMuscle":field;
    for (const {record,index,exercise} of updates) {
      const {kind,basis,muscle}=exercise;
      // A correction changes historical interpretation, not the fallback used for future sessions.
      const beforeCorrection=exercise.beforeCorrection || {kind,basis,muscle,version:record._upd||0};
      record.exercises[index]={...exercise,beforeCorrection,[property]:value};
    }
    return [...new Set(updates.map(({record})=>record))];
  }

  function period(date,step,today) {
    const key=step==="week"?range("week",date)[0]:step==="month"?date.slice(0,7):date;
    if (step!=="week") return {key,label:key};
    const end=new Date(key+"T00:00:00Z");
    end.setUTCDate(end.getUTCDate()+6);
    const sunday=end.toISOString().slice(0,10);
    return {key,label:key+" 至 "+sunday+(key<=today && today<=sunday?"（本周未结束）":"")};
  }

  function trainingTypes(record) {
    const parts=record.parts || [];
    return {
      cardio:parts.includes("有氧") || !!record.cardio?.length,
      strength:!!record.exercises?.length || parts.some(part=>part!=="有氧" && part!=="休息")
    };
  }

  function summarize(records, owner, dates=["",""], today="") {
    const resolveMuscle=muscleResolver(records,owner);
    const completed=records.filter(record=>record.done && record.date && ownedBy(record,owner));
    const muscle=Object.fromEntries(muscles.map(name=>[name,{sessions:0,sets:0,last:""}]));
    const totals={sessions:0,cardio:0,strength:0,sets:0,drops:0,reps:null,fractional:0,unknownReps:0,
      detailedCardio:0,unassignedActions:new Map(),actions:0,volume:null,unassigned:0,muscle,rows:[],last:"",cardioLast:""};
    const actions=new Set();
    for (const record of completed) {
      const types=trainingTypes(record);
      const trained=new Set((record.parts || []).filter(part=>muscles.includes(part)));
      const exercises=(record.exercises || []).map(exercise=>{
        const primary=resolveMuscle(exercise);
        if (primary) trained.add(primary);
        return {exercise,primary};
      });
      if (!today || record.date<=today) {
        if (record.date>totals.last) totals.last=record.date;
        if (types.cardio && record.date>totals.cardioLast) totals.cardioLast=record.date;
        for (const name of trained) if (record.date>muscle[name].last) muscle[name].last=record.date;
      }
      if (!inRange(record.date,dates)) continue;
      const row={record,...types,trained,exercises,sets:0,drops:0,reps:null,volume:null};
      totals.sessions++;
      if (types.cardio) totals.cardio++;
      if (types.strength) totals.strength++;
      if (record.cardio?.some(item=>Object.keys(item.fields || {}).length || item.name)) totals.detailedCardio++;
      for (const entry of exercises) {
        const {exercise,primary}=entry;
        const id=idOf(exercise);
        if (canonical(exercise.name)) actions.add(id);
        const metrics=measure([exercise]);
        entry.metrics=metrics;
        row.sets+=metrics.sets;
        row.drops+=metrics.drops;
        totals.fractional+=metrics.fractional;
        totals.unknownReps+=metrics.missingReps;
        if (metrics.reps!==null) row.reps=(row.reps??0)+metrics.reps;
        if (metrics.volume!==null) row.volume=(row.volume??0)+metrics.volume;
        if (primary) muscle[primary].sets+=metrics.sets;
        else if (metrics.sets) {
          totals.unassigned+=metrics.sets;
          totals.unassignedActions.set(id,(totals.unassignedActions.get(id)||0)+metrics.sets);
        }
      }
      for (const name of trained) muscle[name].sessions++;
      totals.sets+=row.sets;
      totals.drops+=row.drops;
      if (row.reps!==null) totals.reps=(totals.reps??0)+row.reps;
      if (row.volume!==null) totals.volume=(totals.volume??0)+row.volume;
      totals.rows.push(row);
    }
    totals.actions=actions.size;
    totals.assigned=totals.sets-totals.unassigned;
    return totals;
  }

  function dailyTrend(rows,valueOf) {
    const dates=new Map();
    for (const row of rows) {
      const value=valueOf(row);
      if (!Number.isFinite(value)) continue;
      const date=row.record.date;
      dates.set(date,(dates.get(date)??0)+value);
    }
    return [...dates].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({id:date,date,value}));
  }

  const API={marker,muscles,kinds,bases,cardioFields,cardioTypes,canonical,legacyId,idOf,weightKind,weightBasis,recordedKind,recordedBasis,comparableKey,ownedBy,numeric,
    setsOf,measure,encode,fromCloud,catalogue,history,range,inRange,summarize,dateKey,muscleResolver,historicalRows,correctHistorical,period,cardioValues,dailyTrend};
  if (root) root.FitnessModel=API;
  if(typeof module!=="undefined") module.exports=API;
})(typeof window==="undefined"?null:window);
