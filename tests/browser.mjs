import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { startServer } from '../scripts/serve.mjs';
const results = [];
const check = (name, fn) => async () => { await fn(); results.push(name); console.log(`PASS ${name}`); };
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const userData = await mkdtemp(join(tmpdir(),'smart-filler-test-'));
await mkdir('test-results',{recursive:true});
let context;
const externalRequests=[];
try {
  context = await chromium.launchPersistentContext(userData,{
    headless: true,
    ignoreDefaultArgs:['--disable-extensions'],
    ...(process.env.BROWSER_CHANNEL ? {channel:process.env.BROWSER_CHANNEL} : { channel:'chromium' }),
    ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {}),
    args:['--enable-unsafe-extension-debugging'], viewport:{width:1200,height:900}
  });
  context.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(origin+'/'))externalRequests.push(request.url());});
  const page=context.pages()[0];
  const cdp=await context.newCDPSession(page);
  const browserCdp=await context.browser().newBrowserCDPSession();
  const {id}=await browserCdp.send('Extensions.loadUnpacked',{path:resolve('dist')});
  const extension=`chrome-extension://${id}`;
  const worker=context.serviceWorkers().find(w=>w.url().startsWith(extension)) || await context.waitForEvent('serviceworker');
  assert.equal(worker.url(),`${extension}/background.js`);
  const manifest=await worker.evaluate(()=>chrome.runtime.getManifest());
  assert.deepEqual(manifest.permissions,['activeTab','scripting','storage']);
  console.log(`Loaded unpacked extension ${id} in ${await context.browser().version()}`);
  const settings=await context.newPage(); await settings.goto(`${extension}/settings.html`);
  const pageErrors=[]; settings.on('pageerror',error=>pageErrors.push(error.message)); page.on('pageerror',error=>pageErrors.push(error.message));
  await check('profile UI saves locally and supports custom preference fields',async()=>{
    for(const [id,value] of Object.entries({firstName:'Asha',lastName:'Rao',email:'asha@example.test',phone:'+919876543210',institution:'Example University',address1:'42 Example Road',address2:'Unit 3',city:'Pune',state:'Maharashtra',postalCode:'411001',dob:'2002-06-15',country:'India',gender:'Female',skills:'JavaScript, accessibility'})) await settings.locator(`#${id}`).fill(value);
    await settings.locator('#add-custom').click();
    let row=settings.locator('.custom-row').last();await row.getByLabel('Custom field name',{exact:true}).fill('Student identifier');await row.getByLabel('Custom field value',{exact:true}).fill('REG-2026-42');
    await settings.locator('#add-custom').click();row=settings.locator('.custom-row').last();await row.getByLabel('Custom field name',{exact:true}).fill('Vegetarian meals');await row.getByLabel('Custom field type',{exact:true}).selectOption('boolean');await row.getByLabel('Custom preference value',{exact:true}).selectOption('true');
    await settings.getByRole('button',{name:'Save profile',exact:true}).first().click();
    await settings.locator('#save-status').filter({hasText:'Profile saved'}).waitFor();
    const data=await worker.evaluate(async()=> (await chrome.storage.local.get('profile')).profile);
    assert.equal(data.values.email,'asha@example.test');assert.equal(data.custom.length,2);assert.equal(data.custom[1].value,'true');
  })();
  await page.goto(`${origin}/forms.html`);await page.bringToFront();
  const {targetInfos}=await browserCdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false}]});
  const targetInfo=targetInfos.find(t=>t.url===page.url());
  if (!targetInfo) throw Error(`Test form tab target missing: ${JSON.stringify(targetInfos)}`);
  // Trigger the real action to grant activeTab, rather than adding test-only host permissions.
  await browserCdp.send('Extensions.triggerAction',{id,targetId:targetInfo.targetId});
  // Open the same UI in a tab for reliable automation after the real action grants access.
  const popup=await context.newPage();await popup.goto(`${extension}/popup.html`);popup.on('pageerror',error=>pageErrors.push(error.message));
  await popup.setViewportSize({width:460,height:600});
  await page.bringToFront();
  await popup.locator('#scan').click();
  await popup.locator('#review:not([hidden])').waitFor();
  const rowFor=id=>popup.locator('.field-row').filter({has:popup.locator(`select[aria-label="Profile field for ${id}"]`)});
  await check('scan and preview use activeTab without disclosing saved values to page',async()=>{
    assert.match(await popup.locator('#field-count').innerText(),/fields detected/);
    assert.equal(await page.locator('#email').inputValue(),'');
    const names=await popup.locator('.field-title label').allTextContents();
    for(const label of ['Password','OTP','CAPTCHA','Credit card number','Cardholder name','Expiration','Resume upload','Email disabled','Read-only email','I accept the terms and privacy policy','Send me marketing updates','I declare these details are correct']) assert.ok(!names.includes(label),label);
    const scanned=await worker.evaluate(async(url)=>{const tab=(await chrome.tabs.query({url}))[0];return chrome.tabs.sendMessage(tab.id,{type:'SFF_SCAN'});},page.url());
    for(const id of ['transparent','unlabelled-cc','email-consent'])assert.ok(!scanned.fields.some(f=>f.id===id),id);
    // The verification scan invalidated popup scan tokens; refresh the review below.
    await popup.locator('#scan').click();await popup.locator('#review:not([hidden])').waitFor();
    assert.equal(await rowFor('University Registration ID').locator('select').inputValue(),'');
    assert.equal(await rowFor('Year').locator('select').inputValue(),'');
    assert.equal(await rowFor('Unknown control').locator('select').inputValue(),'');
    assert.equal(await rowFor('Country').locator('select').inputValue(),'country');
    assert.equal(await rowFor('Full Name').first().locator('select').inputValue(),'fullName');
    assert.equal(await rowFor('Vegetarian meals').locator('select').inputValue(),(await worker.evaluate(async()=> (await chrome.storage.local.get('profile')).profile.custom[1].id)));
  })();
  await popup.screenshot({path:'test-results/popup.png',fullPage:true});await settings.screenshot({path:'test-results/settings.png',fullPage:true});
  await check('manual mapping and domain-specific alias learning',async()=>{
    const custom=await worker.evaluate(async()=> (await chrome.storage.local.get('profile')).profile.custom[0].id);
    const row=rowFor('University Registration ID');await row.locator('select').selectOption(custom);await row.locator('.remember input').check();
  })();
  await popup.locator('#fill').click();await popup.locator('#status').filter({hasText:/filled ·/}).waitFor();
  await check('fill handles text, dates, selects, radios, checkbox, duplicate labels, shadow DOM and native controlled setters',async()=>{
    for(const [id,value] of Object.entries({full:'Asha Rao',email:'asha@example.test',phone:'+919876543210',college:'Example University',address:'42 Example Road',address2:'Unit 3',city:'Pune',state:'Maharashtra',postal:'411001',dob:'2002-06-15',country:'IN',skills:'JavaScript, accessibility',controlled:'asha@example.test',duplicate:'asha@example.test',registration:'REG-2026-42'})) assert.equal(await page.locator(`#${id}`).inputValue(),value,id);
    assert.equal(await page.locator('input[name=gender]:checked').inputValue(),'F');
    assert.equal(await page.locator('#vegetarian').isChecked(),true);
    assert.equal(await page.locator('#shadow-last').inputValue(),'Rao');
    assert.equal(await page.locator('#controlled-state').innerText(),'asha@example.test');
    assert.equal(await page.locator('#prefilled').inputValue(),'already@example.test');
    assert.equal(await page.locator('#emergency-name').inputValue(),'');assert.equal(await page.locator('#emergency-email').inputValue(),'');
    for(const id of ['terms','marketing','declaration','context-consent','email-consent']) assert.equal(await page.locator(`#${id}`).isChecked(),false,id);
    for(const id of ['otp','captcha','payment','password','unknown','year','department']) assert.equal(await page.locator(`#${id}`).inputValue(),'',id);
    assert.equal(await page.locator('#submit-state').innerText(),'Not submitted');
    const data=await worker.evaluate(async()=> (await chrome.storage.local.get('profile')).profile);assert.ok(data.aliases.some(a=>a.signal==='university registration id'&&a.domain==='127.0.0.1'));
  })();
  await check('rescans pick up dynamically added fields and learned mappings',async()=>{
    await page.locator('#add-dynamic').click();await popup.locator('#scan').click();await popup.locator('#review:not([hidden])').waitFor();
    assert.equal(await rowFor('University Registration ID').locator('select').inputValue(),(await worker.evaluate(async()=> (await chrome.storage.local.get('profile')).profile.custom[0].id)));
    assert.equal(await rowFor('First name').locator('select').inputValue(),'firstName');
    await popup.locator('#fill').click();await popup.locator('#status').filter({hasText:/filled ·/}).waitFor();assert.equal(await page.locator('#dynamic-first').inputValue(),'Asha');
  })();
  await check('explicit overwrite replaces existing information',async()=>{
    await popup.locator('#scan').click();await popup.locator('#review:not([hidden])').waitFor();await popup.locator('#overwrite').check();
    const prefilled=popup.locator('.field-row').filter({hasText:'Already has a value'}).filter({has:popup.locator('select[aria-label="Profile field for Email Address"]')}).first();
    await prefilled.locator('.field-title input').check();await popup.locator('#fill').click();await popup.locator('#status').filter({hasText:/filled ·/}).waitFor();assert.equal(await page.locator('#prefilled').inputValue(),'asha@example.test');
  })();
  // Direct content API tests still exercise the shipped, isolated-world code.
  async function scanContent(){return worker.evaluate(async(tabId)=>chrome.tabs.sendMessage(tabId,{type:'SFF_SCAN'}),await pageTabId());}
  async function pageTabId(){return worker.evaluate(async(url)=>(await chrome.tabs.query({url}))[0].id,page.url());}
  async function sendFill(scan,items,overwrite=false){return worker.evaluate(async({tabId,scan,items,overwrite})=>chrome.tabs.sendMessage(tabId,{type:'SFF_FILL',scanId:scan.scanId,items,overwrite}),{tabId:await pageTabId(),scan,items,overwrite});}
  await check('late user edits and fields that become protected are preserved',async()=>{
    await page.locator('#unknown').evaluate(el=>{el.labels[0].firstChild.textContent='Email address';el.value=''});
    let scan=await scanContent(),field=scan.fields.find(f=>f.id==='unknown');await page.locator('#unknown').fill('my-own-value');
    let result=await sendFill(scan,[{token:field.token,value:'replacement@example.test'}]);assert.equal(result.results[0].status,'skipped');assert.equal(await page.locator('#unknown').inputValue(),'my-own-value');
    scan=await scanContent();field=scan.fields.find(f=>f.id==='unknown');await page.locator('#unknown').evaluate(el=>{el.type='password';el.value=''});
    result=await sendFill(scan,[{token:field.token,value:'replacement@example.test'}],true);assert.equal(result.results[0].status,'attention');assert.equal(await page.locator('#unknown').inputValue(),'');
  })();
  await check('changed labels, missing options, constraints and stale SPA scans require attention',async()=>{
    let scan=await scanContent(),field=scan.fields.find(f=>f.id==='year');await page.locator('#year').evaluate(el=>{el.labels[0].firstChild.textContent='Different meaning'});
    let result=await sendFill(scan,[{token:field.token,value:'2026'}]);assert.equal(result.results[0].status,'attention');
    scan=await scanContent();field=scan.fields.find(f=>f.id==='country');result=await sendFill(scan,[{token:field.token,value:'No such country'}],true);assert.equal(result.results[0].status,'attention');
    await page.locator('#year').evaluate(el=>{el.type='number';el.min='1';el.max='4'});scan=await scanContent();field=scan.fields.find(f=>f.id==='year');result=await sendFill(scan,[{token:field.token,value:'2026'}]);assert.equal(result.results[0].status,'attention');
    scan=await scanContent();await page.evaluate(()=>history.pushState({},'', '/forms.html?step=2'));result=await sendFill(scan,[]);assert.match(result.error,/Page changed/);
  })();
  await check('delete-all clears profile and aliases; settings has no runtime errors',async()=>{
    await settings.reload();await settings.locator('#delete').click();await settings.locator('#delete-yes').click();await settings.locator('#save-status').filter({hasText:'deleted'}).waitFor();assert.deepEqual(await worker.evaluate(()=>chrome.storage.local.get(null)),{});assert.deepEqual(pageErrors,[]);assert.deepEqual(externalRequests,[]);
  })();
  await mkdir('test-results',{recursive:true});
  await import('node:fs/promises').then(fs=>fs.writeFile(`test-results/browser-report-${process.env.BROWSER_CHANNEL || 'chromium'}.json`,JSON.stringify({browser:context.browser().version(),extensionId:id,checks:results},null,2)));
  console.log(`${results.length} browser checks passed`);
} catch(error) {
  if(context) for(const [i,page] of context.pages().entries()) await page.screenshot({path:`test-results/failure-${i}.png`}).catch(()=>{});
  throw error;
} finally {
  await context?.close();await new Promise(resolve=>server.close(resolve));await rm(userData,{recursive:true,force:true});
}
