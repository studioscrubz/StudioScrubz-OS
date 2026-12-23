import test from "node:test";
import assert from "node:assert/strict";
import {clientRecipient} from "../lib/email/ljDeliveryPolicy.ts";
import {readFileSync} from "node:fs";
test("Operations selects LJ services without changing the billing contact",()=>{
  const lj={company_name:"LJ Facility Services LLC",email:"accounting@ljfacilitysvcs.com"};
  assert.equal(clientRecipient("operations",lj),"services@ljfacilitysvcs.com");
  assert.equal(clientRecipient("billing",lj),"accounting@ljfacilitysvcs.com");
  assert.equal(clientRecipient("operations",{...lj,email:"other@example.com"}),"other@example.com");
  assert.equal(clientRecipient("operations"),"");
});
test("recipient lookup is session-scoped, narrow and retryable",()=>{
  const route=readFileSync("app/api/communications/recipients/route.ts","utf8");
  assert.match(route,/session\.from\("clients"\)/);
  assert.match(route,/communications.create/);
  assert.doesNotMatch(route,/createSupabaseAdminClient/);
  assert.match(route,/is\("archived_at",null\)/);
  const page=readFileSync("components/communications/GeneralEmailPage.tsx","utf8");
  assert.match(page,/Retry loading clients/);
  assert.match(page,/controller.abort/);
});
