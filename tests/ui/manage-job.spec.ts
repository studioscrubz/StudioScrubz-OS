import { test, expect } from '@playwright/test';
declare global { interface Window { fixture: { calls: Array<{name:string;args:unknown[]}> } } }

test('job roster picker loads job selections and enforces capacity without permanent membership controls',async({page})=>{
 await page.goto('/');
 await page.locator('summary').filter({hasText:'Assigned Crew'}).click();
 const picker=page.locator('section').filter({has:page.getByRole('heading',{name:'Assign technicians to this job'})});
 await expect(picker.getByLabel('Kris Greer',{exact:true})).toBeChecked();
 await expect(picker.getByLabel('Other Technician',{exact:true})).toBeDisabled();
 await picker.getByLabel('Kris Greer',{exact:true}).uncheck();
 await picker.getByLabel('Other Technician',{exact:true}).check();
 await picker.getByRole('button',{name:'Save job technicians'}).click();
 await expect.poll(()=>page.evaluate(()=>window.fixture.calls.some(c=>c.name==='setJobCrewTechnicians'&&c.args[0]==='job'&&JSON.stringify(c.args[1])==='["other"]'))).toBe(true);
 await page.goto('/?active=1');
 await expect(page.getByRole('heading',{name:'Assign technicians to this job'})).toHaveCount(0);
});

test('crew directory supports archive, restore and confirmed unused deletion with capacity and lead only',async({page})=>{
 await page.goto('/?crews=1');
 await expect(page.getByText('Archived Crew',{exact:true})).toHaveCount(0);
 await expect(page.getByText('Kris Greer',{exact:true})).toHaveCount(0);
 await page.getByRole('button').filter({hasText:'Crew B'}).click();
 await page.getByRole('button',{name:'Archive',exact:true}).click();
 await expect(page.getByRole('button').filter({hasText:'Crew B'})).toHaveCount(0);
 await page.getByLabel('Show archived').check();
 await page.getByRole('button').filter({hasText:'Crew B'}).click();
 await page.getByRole('button',{name:'Restore',exact:true}).click();
 await page.getByLabel('Show archived').uncheck();
 await expect(page.getByRole('button').filter({hasText:'Crew B'})).toBeVisible();
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Delete Crew',exact:true}).click();
 await expect(page.getByRole('button').filter({hasText:'Crew B'})).toHaveCount(0);
});

test('service and property stay visible while other sections toggle without overflow',async({page},testInfo)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await expect(page.locator('summary').filter({hasText:'Schedule'})).toContainText('Oct 27');
 await expect(page.locator('summary').filter({hasText:'Assigned Crew'})).toContainText('Crystal Garcia (Lead)');
 await expect(page.getByRole('button',{name:'ON MY WAY',exact:true,includeHidden:true})).toHaveCount(1);
 await expect(page.getByRole('button',{name:'START JOB',exact:true})).toBeVisible();
 const property=page.getByTestId('manage-job-property-details');
 const service=page.getByTestId('manage-job-service-details');
 await expect(property).toBeVisible();await expect(property).toContainText('Manage Job test client');await expect(property).toContainText('Test property');
 await expect(service).toBeVisible();await expect(service).toContainText('Cleaning');await expect(service).toContainText('One Time');await expect(service).toContainText('Commercial');
 await expect(page.getByTestId('manage-job-service-property')).toContainText('Clean customer-facing areas');
 expect(await property.evaluate(el=>el.closest('details'))).toBeNull();expect(await service.evaluate(el=>el.closest('details'))).toBeNull();
 await expect(page.locator('summary').filter({hasText:'Service & property'})).toHaveCount(0);
 const propertyBox=await property.boundingBox(),serviceBox=await service.boundingBox();
 expect(propertyBox).not.toBeNull();expect(serviceBox).not.toBeNull();
 if(page.viewportSize()!.width>=640){expect(Math.abs(propertyBox!.y-serviceBox!.y)).toBeLessThanOrEqual(2);expect(serviceBox!.x).toBeGreaterThan(propertyBox!.x);}
 else{expect(serviceBox!.y).toBeGreaterThan(propertyBox!.y);expect(Math.abs(propertyBox!.x-serviceBox!.x)).toBeLessThanOrEqual(2);}
 await page.screenshot({path:testInfo.outputPath('overview.png')});
 for(const title of ['Schedule','Assigned Crew','Job Notes','Finished Photos','Job-site GPS','Mileage','Job Time','Google Calendar']){
   const summary=page.locator('summary').filter({hasText:title}).first();
   await expect(summary.locator('..')).not.toHaveAttribute('open');
   await summary.click();await expect(summary.locator('..')).toHaveAttribute('open','');
   await summary.click();await expect(summary.locator('..')).not.toHaveAttribute('open');
 }
 await expect(property).toBeVisible();await expect(service).toBeVisible();
 const notes=page.locator('summary').filter({hasText:'Job Notes'});await notes.focus();await notes.press('Enter');await expect(notes.locator('..')).toHaveAttribute('open','');await notes.press('Space');await expect(notes.locator('..')).not.toHaveAttribute('open');
 const schedule=page.locator('summary').filter({hasText:'Schedule'}).first();await schedule.click();
 await page.getByLabel('Scheduled Date').fill('2026-11-02');
 await schedule.click();await schedule.click();await expect(page.getByLabel('Scheduled Date')).toHaveValue('2026-11-02');
 await page.getByRole('button',{name:'Save Schedule',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.fixture.calls.some(c=>c.name==='scheduleJob'&&c.args[1]==='2026-11-02'))).toBe(true);
 await schedule.click();await page.locator('summary').filter({hasText:'Assigned Crew'}).click();
 await page.getByLabel('Worker Target').selectOption('individual');await page.getByLabel('Individual Tech',{exact:true}).selectOption('lead');
 await page.getByRole('button',{name:'Save Assignment',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.fixture.calls.some(c=>c.name==='assignJobWorker'&&(c.args[1] as {kind:string}).kind==='individual'))).toBe(true);
 await expect(page.locator('summary').filter({hasText:'Mileage'})).toContainText('No mileage recorded');
 await expect(page.locator('summary').filter({hasText:'Job Time'})).toContainText('Not Started');
 await page.locator('summary').filter({hasText:'Google Calendar'}).click();await page.getByRole('button',{name:'Sync Now / Retry'}).click();
 await expect(page.locator('summary').filter({hasText:'Google Calendar'})).toContainText('Synced');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(await page.getByRole('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 expect(errors).toEqual([]);
});

test('persisted finished-photo counts update on upload and deletion; missing photos block End Job',async({page})=>{
 await page.goto('/?active=1');
 const summary=page.locator('summary').filter({hasText:'Finished Photos'});
 await expect(summary).toContainText('0 uploaded · Required');
 await expect(page.getByRole('button',{name:'END JOB',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Add Finished Photos — required before END JOB'}).click();
 await expect(summary.locator('..')).toHaveAttribute('open','');
 await page.locator('input[type=file]').last().setInputFiles({name:'finished.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')});
 await page.getByRole('button',{name:/Save Finished \/ Job Photos/}).click();
 await expect(summary).toContainText('1 uploaded · Requirement met');
 await expect(page.getByRole('button',{name:'END JOB',exact:true})).toBeEnabled();
 await page.getByLabel('Customer Visible',{exact:true}).check();
 await expect(page.getByLabel('Customer Visible',{exact:true})).toBeChecked();
 page.on('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Delete photo',exact:true}).click();
 await expect(summary).toContainText('0 uploaded · Required');
 await expect(page.getByRole('button',{name:'END JOB',exact:true})).toBeDisabled();
 await expect(page.locator('summary').filter({hasText:'Job Time'})).toContainText('Running · 01:');
});

test('GPS section disappears after successful site verification',async({page})=>{
 await page.goto('/');const summary=page.locator('summary').filter({hasText:'Job-site GPS'});
 await expect(summary).toContainText('Setup Required');await summary.click();
 await page.getByText('Manager exception (not GPS verified)',{exact:true}).click();
 await page.getByLabel('Assigned employee',{exact:true}).selectOption('lead');await page.getByLabel('Reason for exception').fill('GPS unavailable during isolated UI test');
 await page.getByRole('button',{name:'Record exception',exact:true}).click();await expect(summary).toContainText('Setup Required');
 page.on('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Set property GPS from my current location'}).click();
 await expect(summary).toContainText('Awaiting Verification');await page.getByRole('button',{name:'Verify site using GPS'}).click();
 await expect(summary).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('read-only users keep summaries without scheduling or assignment inputs',async({page})=>{
 await page.goto('/?readonly=1');
 await page.locator('summary').filter({hasText:'Schedule'}).click();
 await expect(page.getByLabel('Scheduled Date')).toHaveCount(0);
 await page.locator('summary').filter({hasText:'Assigned Crew'}).click();
 await expect(page.getByLabel('Worker Target')).toHaveCount(0);
 await expect(page.getByText('Assigned Team:',{exact:false}).locator('..')).toContainText('Kris Greer');
});

test('small ON MY WAY and ARRIVED buttons stay at the top right of service time',async({page},testInfo)=>{
 await page.goto('/?card=1');
 const start=page.getByRole('button',{name:'START JOB',exact:true});
 const manage=page.getByRole('button',{name:'MANAGE JOB',exact:true});
 const onMyWay=page.getByRole('button',{name:'ON MY WAY',exact:true});
 await expect(start).toBeVisible();await expect(manage).toBeVisible();await expect(onMyWay).toBeVisible();
 await onMyWay.click();await page.getByRole('combobox',{name:'Mileage vehicle',exact:true}).selectOption('vehicle');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'Confirm ON MY WAY',exact:true}).click();
 const arrived=page.getByRole('button',{name:'ARRIVED',exact:true});await expect(arrived).toBeEnabled();
 await expect.poll(()=>page.evaluate(()=>window.fixture.calls.some(c=>c.name==='startGpsTrip'&&c.args[1]==='vehicle'))).toBe(true);
 await page.screenshot({path:testInfo.outputPath('card-actions.png')});
 await expect(page.getByTestId('job-service-time-row')).toContainText('10:00 PM');
 expect(await arrived.evaluate(el=>el.closest('[data-testid="job-service-time-row"]')!==null)).toBe(true);
 const box=await arrived.boundingBox();expect(box!.height).toBeLessThanOrEqual(44);
 await arrived.click();await expect.poll(()=>page.evaluate(()=>window.fixture.calls.some(c=>c.name==='finishGpsTrip'))).toBe(true);
 await manage.click();await expect.poll(()=>page.evaluate(()=>window.fixture.calls.some(c=>c.name==='openManageJob'))).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('Google Calendar settings actions fit inside their panel', async ({page}) => {
 await page.goto('/?calendar-settings');
 const panel = page.getByRole('heading', {name:'Google Calendar', exact:true}).locator('..');
 await expect(panel.getByText('Connected', {exact:false}).first()).toBeVisible();
 const panelBounds = await panel.boundingBox();
 expect(panelBounds).not.toBeNull();
 for (const action of [
  panel.getByRole('button', {name:'Save / Test Connection'}),
  panel.getByRole('link', {name:'Reconnect'}),
  panel.getByRole('button', {name:'Disconnect'}),
 ]) {
  await expect(action).toBeVisible();
  const bounds = await action.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(panelBounds!.x);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(panelBounds!.x + panelBounds!.width);
  expect(bounds!.height).toBeGreaterThanOrEqual(44);
 }
 await expect(panel.getByText('Apple CarPlay Calendar instructions')).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
