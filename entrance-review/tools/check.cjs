// Offline interaction and export checks. Run from entrance-review.
const {chromium,webkit}=require('../../frontend/node_modules/playwright');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const base=pathToFileURL('stage.html');
const check=async(engine)=>{
 const browser=await engine.launch();
 const errors=[];
 const page=await browser.newPage({viewport:{width:1440,height:810}});
 page.setDefaultTimeout(5000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.url().startsWith('http'))errors.push('external request')});
 try {
 await page.goto(pathToFileURL('index.html').href);
 await page.waitForFunction(()=>ready);
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:width===1440?810:740});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const name of ['Undercurrent','Paper Swift','Iris']){
   await page.getByRole('button',{name,exact:true}).click();
   await page.waitForFunction(()=>ready);
   await page.locator('#seek').fill('410');
   for(const theme of ['bauhaus','sakura']){
    await page.selectOption('select',theme);
    await page.waitForFunction(()=>ready);
    const child=page.frames()[1];
    await child.waitForFunction(t=>progress===.41&&theme===t,theme);
    assert(await child.evaluate(()=>home.style.clipPath&&home.style.clipPath!=='none'));
   }
  }
 }
 await page.locator('#play').click();
 await page.waitForFunction(()=>p>.45);
 await page.locator('#play').click();
 assert(await page.evaluate(()=>!playing));
 await page.locator('#seek').fill('0');
 await page.frameLocator('iframe').locator('#skip').click();
 await page.waitForFunction(()=>p===1);
 console.log(engine.name(),'gallery passed');
 for(const width of [1440,390]){
 await page.setViewportSize({width,height:width===390?844:810});
 for(const study of ['current','swift','iris']){
 const theme=study==='swift'?'bauhaus':'sakura';
 await page.goto(base+'?study='+study+'&theme='+theme);
 await page.evaluate(()=>window.ready);
 await page.click('#pause');
 assert(await page.evaluate(()=>!playing));
 await page.evaluate(()=>scrollTo(0,distance*.48));
 await page.waitForFunction(()=>Math.abs(progress-.48)<.01);
 const clip=await page.evaluate(()=>home.style.clipPath);
 await page.evaluate(()=>scrollTo(0,distance*.82));
 await page.waitForFunction(()=>progress>.8);
 await page.evaluate(()=>scrollTo(0,distance*.48));
 await page.waitForFunction(()=>Math.abs(progress-.48)<.01);
 assert.equal(clip,await page.evaluate(()=>home.style.clipPath));
 await page.evaluate(()=>scrollTo(0,0));
 await page.waitForFunction(()=>progress===0);
 await page.locator('#skip').focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>progress===1);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'home');
 await page.click('#again');
 await page.waitForFunction(()=>progress===0);
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForFunction(()=>progress===1);
 assert(await page.evaluate(()=>distance===0));
 await page.emulateMedia({reducedMotion:'no-preference'});
 const suffix=width===390?'-phone':'';
 assert(fs.readFileSync('frames/'+study+suffix+'-4.png').equals(fs.readFileSync('art/'+theme+suffix+'.png')));
 console.log(engine.name(),width,study,'passed');
 }}
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
};
(async()=>{await check(chromium);await check(webkit)})();
