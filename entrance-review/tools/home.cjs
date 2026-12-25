// Run from entrance-review with the existing Vertix dev server on 5173.
const { chromium } = require('../../frontend/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch();
 try {
 for (const theme of ['bauhaus','sakura']) for(const phone of [false,true]){
   const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:810},deviceScaleFactor:phone?2:4/3});
   await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:5173/') ? r.continue() : r.abort());
   await page.addInitScript(t=>localStorage.setItem('vertix-experience',t),theme);
   await page.goto('http://127.0.0.1:5173/',{waitUntil:'networkidle'});
   await page.waitForSelector(theme==='bauhaus'?'#hero-title':'.living-print canvas',{state:'attached',timeout:9000});
   await page.evaluate(()=>document.fonts.ready);
   await page.waitForTimeout(2000);
   console.log(theme, phone,await page.locator('#hero-title').innerText());
   await page.screenshot({path:'art/'+theme+(phone?'-phone':'')+'.png'});
   await page.close();
 }
 }finally{await browser.close()}
})();

