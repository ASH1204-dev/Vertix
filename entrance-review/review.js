const $=s=>document.querySelector(s);
const frame=$('iframe'), seek=$('#seek'), play=$('#play'), select=$('#theme');
const reduce=matchMedia('(prefers-reduced-motion:reduce)');
const narrow=matchMedia('(max-width:740px)');
let active,ready=false,playing=false,request,last=0,elapsed=0;
let p=reduce.matches?1:0, next=0;
const stops=['Typography','Scroll','Implementation','Estimated cost','Phone','Creative assessment'];
for(const [id,item] of Object.entries(studies)){
 const tab=document.createElement('button');
 tab.textContent=item.name;
 tab.onclick=()=>load(id);
 $('nav').append(tab);
 const article=document.createElement('article');
 article.id=id;
 article.innerHTML=`<div class="intro"><h3>${item.name}</h3><p>${item.line}</p></div>
 <div class="grid">${item.captions.map((caption,i)=>{
  const url='frames/'+id+'-'+(i+1)+'.png';
  return '<figure><a href="'+url+'"><img loading="lazy" alt="'+item.name+' — '+caption+'" src="'+url.replace('frames/','thumbs/').replace('.png','.jpg')+'"></a><figcaption>'+Math.round(item.at[i]*1000)/10+'% &nbsp; '+caption+(i===3?' homepage capture':'')+'</figcaption></figure>'
 }).join('')}</div>
 <div class="links"><a href="stage.html?study=${id}&theme=${item.theme}">Scroll demo</a><a href="previews/${id}.mp4">Film</a><a href="boards/${id}.jpg">Desktop board</a><a href="boards/${id}-phone.jpg">Phone board</a></div>
 <div class="palette">${item.colors.map(c=>'<span><i style="background:'+c+'"></i>'+c+'</span>').join('')}</div>
 <dl>${[item.type,item.motion,item.technique,item.cost,item.phone,item.verdict].map((desc,i)=>'<div><dt>'+stops[i]+'</dt><dd>'+desc+'</dd></div>').join('')}</dl>`;
 $('#frames').append(article);
}
function fit(){
 const w=narrow.matches?390:1440,h=narrow.matches?844:810;
 const ratio=$('#film').getBoundingClientRect().width/w;
 frame.style.cssText='width:'+w+'px;height:'+h+'px;transform-origin:top left;transform:scale('+ratio+')';
}
const resize=new ResizeObserver(fit);
resize.observe($('#film'));
function load(id,theme=studies[id].theme){
 stop();
 ready=false;
 active=id;
 select.value=theme;
 const url='stage.html?study='+active+'&theme='+theme;
 $('#launch').href=url;
 document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',b.textContent===studies[id].name));
 frame.title=studies[id].name+' to '+themeNames[theme];
 frame.src=url+'&manual&embedded';
 fit();
}
function sync(){
 seek.value=Math.round(p*1000);
 $('output').textContent=Math.round(p*100)+'%';
 seek.setAttribute('aria-valuetext',$('output').textContent);
 play.textContent=playing?'Pause':p>=1?'Replay':'Play';
 if(ready)frame.contentWindow.postMessage({type:'seek',p,time:elapsed},'*');
}
function stop(){playing=false;cancelAnimationFrame(request);last=0;sync()}
function tick(ts){
 const dt=last?Math.min(.08,(ts-last)/1000):0;
 last=ts;
 elapsed+=dt;
 next+=dt/4.35;
 p=Math.min(1,Math.max(0,next));
 if(p===1)return stop();
 sync();request=requestAnimationFrame(tick);
}
function toggle(){
 if(playing)return stop();
 if(p===1){p=0;elapsed=0}
 next=p===0?-.2:p;
 playing=true;
 sync();request=requestAnimationFrame(tick);
}
window.addEventListener('message',e=>{
 if(e.source!==frame.contentWindow)return;
 if(e.data?.type==='ready'){ready=true;sync()}
 if(e.data?.type==='skip'){p=1;stop();play.focus({preventScroll:true})}
 if(e.data?.type==='toggle')toggle();
});
play.onclick=toggle;
seek.oninput=()=>{p=seek.value/1000;elapsed=p*5;stop()};
select.onchange=()=>load(active,select.value);
reduce.onchange=()=>{if(reduce.matches){p=1;stop()}};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.addEventListener('pagehide',()=>{stop();resize.disconnect()});
window.addEventListener('pageshow',()=>resize.observe($('#film')));
load('current');
