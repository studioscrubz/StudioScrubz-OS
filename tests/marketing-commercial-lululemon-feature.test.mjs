import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const commercial=readFileSync(new URL("../app/site/commercial/page.tsx",import.meta.url),"utf8");

test("commercial page features recurring lululemon service alongside existing Starbucks and WAM projects",()=>{
 assert.match(commercial,/Starbucks — Commercial High-Dusting Services/);
 assert.match(commercial,/lululemon — Recurring Retail Cleaning/);
 assert.match(commercial,/Women&apos;s Audio Mission Academy/);
 assert.match(commercial,/Locations Serviced<\/dt><dd[^>]*>Los Angeles County and Ventura County<\/dd>/);
 assert.match(commercial,/Location Serviced<\/dt><dd[^>]*>Orange County<\/dd>/);
 assert.doesNotMatch(commercial,/Downtown Disney|Anaheim|twice-weekly/i);
 assert.match(commercial,/alt="lululemon logo"/);
 assert.match(commercial,/\/branding\/lululemon-logo\.svg/);
});
test("featured retail subcontract does not imply a direct lululemon contract or endorsement",()=>{
 assert.equal((commercial.match(/Project Arrangement<\/dt><dd[^>]*>Subcontracted work<\/dd>/g) ?? []).length, 2);
 assert.doesNotMatch(commercial,/LJ Facility Services/i);
 assert.match(commercial,/StudioScrubz provides these services as subcontracted work\. Reference to lululemon identifies the serviced location and does not imply endorsement or a direct contract with lululemon\./);
});
