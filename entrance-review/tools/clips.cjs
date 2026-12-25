const {chromium}=require('../../frontend/node_modules/playwright');
const {pathToFileURL}=require('node:url');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
(async()=>{
 const browser=await chromium.launch();
 try {
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 for(const study of ['current','swift','iris']){
 const theme=study==='swift'?'bauhaus':'sakura';
 await page.goto(pathToFileURL('stage.html')+'?manual&study='+study+'&theme='+theme);
 await page.evaluate(()=>window.ready);
 const ff=spawn('tools/node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
 ['-y','-loglevel','error','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0','-c:v','libx264','-threads','4','-preset','fast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart','previews/'+study+'.mp4'],
 {windowsHide:true,stdio:['pipe','ignore','inherit']});
 const exit=once(ff,'close');
 for(let i=0;i<195;i++){
   const time=i/30;
   await page.evaluate(t=>render(Math.min(1,Math.max(0,(t-1.18)/4.35)),t),time);
   if(!ff.stdin.write(await page.screenshot({type:'jpeg',quality:96})))await once(ff.stdin,'drain');
 }
 ff.stdin.end();
 if((await exit)[0])throw Error('encoding failed');
 console.log(study,'encoded');
 }
 }finally{await browser.close()}
})();
