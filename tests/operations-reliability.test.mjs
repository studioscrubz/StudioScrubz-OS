import test from "node:test";
import assert from "node:assert/strict";
import {calendarCronRequest,eligibleForRetry,pacificDate} from "../lib/google-calendar/retry.ts";
import {assignmentOverlaps,overlapKey} from "../lib/jobs/scheduleReview.ts";
import {recordedRetailOrder,retailCycle,retailGroups,retailSelection,retailValidation} from "../lib/invoices/ljRetail.ts";
import {requiresZelle} from "../lib/invoices/paymentMethod.ts";

test("calendar retry is specific to the authenticated scheduler",()=>{
  const path="/api/integrations/google-calendar/process";
  assert.ok(calendarCronRequest(path,"GET","Bearer fixture","fixture"));
  for(const args of [[path,"POST","Bearer fixture","fixture"],[path,"GET","Bearer undefined",undefined],
    [path,"GET",null,"fixture"],[path+"/other","GET","Bearer fixture","fixture"]])assert.equal(calendarCronRequest(...args),false);
});
const job={status:"Crew Assigned",scheduled_date:"2026-12-24",start_time:"10:30:00",estimated_duration:2.5,assigned_crew_id:"crew",archived_at:null};
test("retry calendar changes for upcoming eligible jobs without replaying completed visits",()=>{
  const today=pacificDate(new Date("2026-12-24T04:00:00Z"));
  assert.equal(today,"2026-12-23");
  const settings={auto_create_events:true,sync_job_changes:true,cancel_event_on_job_cancel:true};
  const retry=(j={},q={},s={})=>eligibleForRetry({...job,...j},{sync_status:"Pending",...q},{...settings,...s},today);
  assert.ok(retry());
  assert.ok(retry({},{sync_status:"Failed"}));
  for(const j of [{archived_at:"now"},{status:"Completed"},{status:"Archived"},{scheduled_date:"2026-12-20"},{status:"Cancelled"}])assert.equal(retry(j),false);
  assert.ok(retry({status:"Cancelled"},{event_id:"abc"}));
  assert.equal(retry({status:"Cancelled"},{event_id:"abc"},{cancel_event_on_job_cancel:false}),false);
  assert.equal(retry({},{sync_status:"Synced"}),false);
  assert.equal(retry({},{},{auto_create_events:false}),false);
});
test("only overlapping staff assignments count, not a contractor OFF day or separate crews",()=>{
  const check=(extra)=>assignmentOverlaps([job,{...job,...extra}],"2026-12-23").length;
  assert.equal(check({status:"OFF"}),0);
  assert.equal(check({start_time:"13:00:00"}),0);
  assert.equal(check({assigned_crew_id:"other"}),0);
  assert.equal(check({start_time:"12:30:00"}),1);
});
const visit=(date)=>({service_date:date,service_name:"Retail Cleaning",property_name:"Lululemon Downtown Dinsey",property_address:"1545 Disneyland Dr., Anaheim, CA"});
test("retail billing separates adjacent work orders, extra visits and windows",()=>{
  const first=Array.from({length:9},()=>visit("2026-12-22"));
  const next=visit("2026-12-24");
  const windows={...next,service_name:"Monthly exterior windows / storefront"};
  assert.equal(retailGroups([...first,next,windows]).size,2);
  assert.equal(retailCycle("2026-12-23").number,"LJ-LL-010178-1124");
  assert.equal(retailCycle("2027-01-23").number,"LJ-JAN-10178-261226-7B4E");
  assert.equal(retailCycle("2027-01-24").number,"");
  const {preset}=retailSelection(first);
  assert.match(preset,/LJ-LL-010178-1124/);
  assert.match(preset,/2026-11-24 through 2026-12-23/);
  assert.match(retailValidation(first,preset,false),/approval/);
  assert.equal(retailValidation(first,preset,true),"");
  assert.ok(retailValidation([...first,next],preset,true));
  assert.ok(retailValidation([...first,windows],preset,true));
  assert.ok(retailValidation([next],preset,true));
  const second=Array(9).fill(next);
  assert.equal(retailValidation(second,retailSelection(second).preset,false),"");
});
test("Zelle restrictions do not disable optional residential card payments",()=>{
  assert.equal(requiresZelle({customer_notes:"Zelle is available."}),false);
  assert.ok(requiresZelle({customer_notes:"Payment method: Zelle, unless previously agreed upon."}));
  assert.ok(requiresZelle({client_name:"BRAVA"}));
  assert.ok(requiresZelle({terms:"Zelle only"}));
});

test("review is specific to the same pair, schedule and assignments",async()=>{
  const a={id:"a",start_time:"07:00",job_technicians:[{employee_id:"1"},{employee_id:"2"}]},b={id:"b"};
  const key=await overlapKey(a,b);
  assert.equal(key,await overlapKey(b,{...a,job_technicians:[...a.job_technicians].reverse()}));
  for(const change of [{start_time:"08:00"},{assigned_crew_id:"2"},{estimated_duration:3},{job_technicians:[]}]){
    assert.notEqual(key,await overlapKey({...a,...change},b));
  }
});
test("future WO must be labeled and cannot reuse a prior cycle",()=>{
  const check=n=>recordedRetailOrder("2027-01-26",n);
  assert.ok(check("notes\nLJ work order number: LJ-FEB-23456\r\nmore"));
  for(const n of [null,"LJ-FEB-23456","LJ work order number: pending","LJ work order number: LJ-JAN-10178-261226-7B4E"]) assert.ok(!check(n));
});
