const test=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs");
const base=__dirname+"/../app/src/main/assets/";
global.window=global;
global.FitnessModel=require(base+"fitness-model.js");
require(base+"exercises.js");
const code=fs.readFileSync(base+"preferences.js","utf8");
function setup(){
  const db=new Map();
  const api=new Function("localStorage",code.slice(code.indexOf("const backupLimit"),code.indexOf("function writeTrainingData"))+
    "return {plan:d=>transferPlan(parseBackup(JSON.stringify(d))),apply:materializeTransfer,keys:recordKeys}")({getItem:k=>db.get(k)??null});
  api.save=p=>{const values=api.apply(p);values.forEach((x,i)=>db.set(api.keys[i],JSON.stringify(x)));return values};
  return api;
}
function file(name="单臂绳索高位下拉",id="rec"){
 return {format:"training-diary",version:2,weightUnit:"kg",source:"our-memories",
   records:[{id,date:"2026-11-01",_upd:100,done:true,exercises:[{name,actionId:"a",setList:[{reps:8,weight:20}]}]}],
   profiles:[{id:"a",name}]};
}
test("manual choice with a declared profile survives repeat and incremental imports",()=>{
 const {save,plan}=setup(),d=file(),p=plan(d);
 p.entries[0].target=p.targets.find(t=>t.id==="guide:单臂高位下拉");
 p.entries[0].manual=true;save(p);
 assert.equal(plan(d).entries.length,0);
 assert.equal(plan(file(undefined,"next")).entries[0].target?.id,"guide:单臂高位下拉");
});
test("weighted pull-up requires a decision and preserves all segments",()=>{
 const {save,plan}=setup(),d=file("引体向上");
 d.records[0].exercises[0].setList[0].drops=[{weight:10,reps:4}];
 const p=plan(d);assert.throws(()=>save(p),/负重/);
 p.kinds.set(p.records[0].exercises[0],"load");
 const [[r]]=save(p);assert.equal(FitnessModel.measure(r.exercises).volume,200);
 assert.equal(plan(d).conflicts.length,0);

});
test("same ID changes need opt-in, preserve local by default, replace only selected",()=>{
 const {save,plan}=setup(),d=file("杠铃卧推");
 d.records.push({...d.records[0],id:"second"});save(plan(d));
 d.records[0].memo="changed";d.records[1].done=false;
 const p=plan(d);
 assert.equal(p.conflicts.length,2);
 assert.equal(save(p)[0][0].memo,"");
 p.conflicts[0].replace=true;
 const [rows]=save(p);assert.equal(rows.length,2);
 assert.equal(rows.find(x=>x.id==="rec").memo,"changed");
 assert.equal(rows.find(x=>x.id==="second").done,true);
 assert.equal(plan(d).conflicts.length,1);
});

test("a memo-only update retains the previously confirmed interpretation",()=>{
 const {save,plan}=setup(),d=file("引体向上");
 const p=plan(d);p.kinds.set(p.records[0].exercises[0],"load");save(p);
 d.records[0].memo="备注";
 const q=plan(d);q.conflicts[0].replace=true;
 assert.equal(FitnessModel.measure(save(q)[0][0].exercises).volume,160);
 assert.equal(plan(d).conflicts.length,0);
});
test("a current bodyweight default cannot decide a weighted historical set",()=>{
 const {save,plan}=setup(),d=file("引体向上");
 d.profiles[0].defaults={kind:"body"};
 assert.throws(()=>save(plan(d)),/负重/);
});
