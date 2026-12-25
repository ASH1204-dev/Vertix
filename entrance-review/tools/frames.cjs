const {chromium}=require('../../frontend/node_modules/playwright');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const names=['current','swift','iris'];
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const phone of [false,true]){
 const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:810},deviceScaleFactor:phone?2:4/3});
 page.on('pageerror',e=>console.error(e));
 for(const study of names){
   const theme=study==='swift'?'bauhaus':'sakura';
   const url=pathToFileURL('stage.html')+'?manual&study='+study+'&theme='+theme;
   await page.goto(url);await page.evaluate(()=>window.ready);
   for(const [index,p] of [0,study==='iris'?.145:.26,study==='iris'?.44:.555,1].entries()){
     await page.evaluate(p=>render(p,p*5),p);
     const path='frames/'+study+(phone?'-phone':'')+'-'+(index+1)+'.png';
     await page.screenshot({path});
     if(index===3)console.log(path, 'same as original',fs.readFileSync(path).equals(fs.readFileSync('art/'+theme+(phone?'-phone':'')+'.png')));
   }
 }
 await page.close();
 }
 }finally{await browser.close()}
})();
