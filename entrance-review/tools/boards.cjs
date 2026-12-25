const {chromium}=require('../../frontend/node_modules/playwright');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch();
 try{
 const page=await browser.newPage({viewport:{width:1600,height:1120},deviceScaleFactor:1.5});
 await page.goto(pathToFileURL('index.html').href);
 for(const id of ['current','swift','iris']) for(const phone of [false,true]){
 await page.evaluate(async({id,phone})=>{
 const item=studies[id];
 document.body.innerHTML=`<style>
 html{background:#15181b}
 body{width:1600px;max-width:none;padding:40px 50px 32px;line-height:1.35}
 header{height:auto;border:0;align-items:baseline;gap:32px;margin-bottom:26px}
 h1{font-weight:600!important;font-size:42px!important;letter-spacing:-.05em;color:white!important}
 p{font-size:20px;color:#bdc9d1}
 b{margin-left:auto;font-size:19px;font-weight:500;color:#c6d0d6}
 .layout{display:grid;grid-template-columns:repeat(${phone?4:2},1fr);gap:20px 16px}
 figure img{width:100%;display:block;aspect-ratio:auto}
 figcaption{font-size:18px;margin:10px 0 0;color:#eaeaeb}
 footer{display:flex;align-items:center;justify-content:space-between;margin-top:30px;color:#b9c2ca;font-size:17px}
 .palette{margin:0;gap:18px}.palette span{font-size:16px}.palette i{width:24px;height:24px}
 </style>
 <header><h1>${item.name}</h1><p>${item.line}</p><b>Vertix / ${phone?'Mobile':'Desktop'} study</b></header>
 <div class="layout">${item.captions.map((c,i)=>'<figure><img src="frames/'+id+(phone?'-phone':'')+'-'+(i+1)+'.png"><figcaption>'+ +(item.at[i]*100).toFixed(1)+'% &nbsp; '+c+(i===3?' homepage':'')+'</figcaption></figure>').join('')}</div>
 <footer><div class="palette">${item.colors.map(c=>'<span><i style="background:'+c+'"></i>'+c+'</span>').join('')}</div><span>Generated artwork in an isolated browser prototype. Final frame captured from Vertix.</span></footer>`;
 await Promise.all([...document.images].map(i=>i.decode()));
 await document.fonts.ready;
 },{id,phone});
 await page.locator('body').screenshot({path:'boards/'+id+(phone?'-phone':'')+'.jpg',quality:95});
 }
 }finally{await browser.close()}
})();
