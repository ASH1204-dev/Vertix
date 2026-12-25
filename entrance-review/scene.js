// Standalone review only. No router, application state or network services.
const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const variant = ['swift','iris'].includes(params.get('study')) ? params.get('study') : 'current';
const theme = params.get('theme') === 'sakura' ? 'sakura' : 'bauhaus';
const manual = params.has('manual');
const embedded=manual && params.has('embedded');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const small = matchMedia('(max-aspect-ratio: 1/1)');
const screenEl=$('.screen'), home=$('#home'), paper=$('.art'), edge=$('#edge'), title=$('#type');
const canvas=$('canvas'), ctx=canvas.getContext('2d'), controls=$('.controls'), pause=$('#pause');
const abort = new AbortController();
const listen = (target, event, fn) => target.addEventListener(event,fn,{passive:true,signal:abort.signal});
const clamp = x => Math.min(1,Math.max(0,x));
const mix = (a,b,x) => a+(b-a)*x;
function smooth(a,b,p) {
  let t=clamp((p-a)/(b-a));
  return t*t*(3-2*t);
}
const wave=Math.sin, pi=Math.PI;
let W,H,phone,distance,scale,progress=reduced.matches&&!manual?1:0,clock=0,playing=true,request,origin;
document.documentElement.classList.toggle('manual',manual);
document.title=({current:'Undercurrent',swift:'Paper Swift',iris:'Iris'})[variant]+' — Vertix study';
screenEl.classList.add(variant);
home.alt=(theme==='sakura'?'Sakura Horizon':'Bauhaus')+' homepage screenshot. Make sense of any document.';
home.style.background=theme==='sakura'?'#cfc2b1':'#ece3d0';
paper.src='art/'+variant+'.png';
if(variant==='swift') $('source').srcset='art/swift-phone.png';
if(manual&&!embedded)controls.inert=true;
if(embedded){
 document.documentElement.classList.add('embedded');
 pause.style.visibility='hidden';
 $('.controls span').textContent='Drag the slider below';
}

// Six separate lower-case glyphs with a continuous waterline on the t.
const letters=[
 'M3 51 C21 51 25 136 51 136 Q59 136 66 117 L91 51',
 'M114 94 H186 C186 33 104 37 104 94 C104 142 159 148 181 120',
 'M212 136 V52 M212 91 C215 65 228 49 254 51',
 'M294 15 V105 Q294 143 336 133 M267 54 C286 48 311 60 363 52',
 'M363 52 V136 M363 14 h.1',
 'M392 52 C427 52 434 135 480 135 M395 136 C417 103 447 79 471 51'
];
if(variant==='current'){
 title.innerHTML='<svg viewBox="0 0 484 150" fill="none" stroke="currentColor" stroke-width="6.6" stroke-linecap="round" stroke-linejoin="round">'+letters.map((d,i)=>'<g><path d="'+d+'"/>'+(i===4?'<circle cx="363" cy="14" r="6" fill="#ff9b70" stroke="none"/>':'')+'</g>').join('')+'</svg>';
}
// A brush-drawn name. The long exit of the x continues the line of flight.
if(variant==='swift'){
 title.innerHTML=`<svg viewBox="0 0 560 250" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
 <g transform="rotate(-10 285 125)">
 <path fill="currentColor" stroke="none" d="M-22 98C-7 39 57 -5 78 46C96 90 74 207 89 222C98 214 117 143 136 92C152 49 180 2 204 -13C216 -21 226 -14 215 -5C184 19 164 61 145 105C105 200 108 236 84 236C51 237 83 35 52 36C30 34 1 73 -13 100C-17 107 -24 107 -22 98"/>
 <g stroke-width="10">
 <path d="M139 177C181 175 222 134 211 120C197 101 147 166 167 189C182 206 224 177 248 136C267 102 247 103 244 118Q240 134 283 125C267 152 249 207 292 178Q317 161 352 73"/>
 <path d="M362 49C333 106 287 219 342 186Q366 172 388 135C373 168 363 206 394 183Q412 169 431 145"/>
 <path d="M304 102Q337 96 410 91 M432 132C457 128 440 196 476 183Q494 176 513 151 M419 190Q451 145 481 121"/>
 </g>
 <path fill="currentColor" stroke="none" d="M396 108C399 97 414 97 410 107C407 119 391 120 396 108"/>
 <path class="tail" stroke-width="2.6" d="M511 155C568 56 637 267 476 303C316 339 351 215 450 257S579 352 633 326" stroke-dasharray="9 10"/>
 </g></svg>`;
}
if(variant==='iris') title.innerHTML='Vert<span class="stem">ı<span class="dot"></span></span>x';
const glyphs=[...title.querySelectorAll('g')];
function size(){
 W=screenEl.clientWidth; H=screenEl.clientHeight;
 phone=small.matches;
 if(variant==='swift'){
   const tail=$('.tail');
   tail.dataset.wide??=tail.getAttribute('d');
   tail.setAttribute('d',phone?'M511 155 C644 -61 258 -126 324 -24 C367 37 405 -164 163 -264':tail.dataset.wide);
 }
 distance=$('.runway').offsetHeight-H;
 scale=Math.min(devicePixelRatio,phone?1.6:1.5);
 canvas.width=W*scale;canvas.height=H*scale;
 ctx.setTransform(scale,0,0,scale,0,0);
 home.src='art/'+theme+(phone?'-phone':'')+'.png';
 if(variant==='iris'){
   title.style.transform='';
   const dot=$('.dot').getBoundingClientRect(), r=screenEl.getBoundingClientRect();
   origin=[dot.left-r.left+dot.width/2,dot.top-r.top+dot.height/2,dot.width/2];
 }
 draw(progress,clock);
}
let seed=372;
function rand(){ seed=seed*16807%2147483647; return seed/2147483647 }
const school=Array.from({length:205},(_,i)=>({u:rand()*1.38-.18,v:(rand()+rand()+rand()-1.5),s:.26+rand()**3*1.06,phase:rand()*6.28,warm:i%41===0}));
function swim(p,t,water){
 const pull=smooth(.02,.84,p), shoal=phone?96:school.length;
 const unit=Math.max(10,Math.min(W*.017,H*.034));
 for(let i=0;i<shoal;i++){
   const f=school[i],a=f.phase+t*1.15;
   const x=((f.u+.2+t*.014+pull*.28)%1.38)-.2;
   const arc=.685+.072*wave(x*6.4+.2+t*.12)-.37*smooth(.63,1.03,x);
   const row=phone?(.66+.07*wave(x*5.2+t*.13)):arc;
   const y=mix(row,water(x)+.055,pull)+(.12+.046*wave(x*11+t*.22))*f.v+.014*wave(a);
   const angle=mix(phone?.07*Math.cos(x*5.2):.24*Math.cos(x*6.4+.2+t*.12)-.61*smooth(.6,.92,x),-.22+.21*wave(x*8-3*p),pull);
   if(y>1.04 || y<water(x) || x<-.04 || x>1.04) continue;
   const L=f.s*unit*(1+.5*wave(pi*pull));
   ctx.save();ctx.translate(W*x,H*y);ctx.rotate(angle+.1*wave(a));
   ctx.scale(L,L*(.74+.22*wave(2*a)));
   ctx.globalAlpha=clamp(.22+f.s*.5+.15*wave(a));
   ctx.fillStyle=f.warm?'#ff9b70':i%4===0?'#001823':'#b4efe1';
   ctx.beginPath();ctx.moveTo(.57,0);ctx.bezierCurveTo(.28,-.23,.08,-.18,-.37,-.025);
   ctx.lineTo(-.58,-.14+.04*wave(a*3));ctx.lineTo(-.52,0);ctx.lineTo(-.58,.15+.04*wave(a*3));
   ctx.lineTo(-.38,.036);ctx.quadraticCurveTo(.28,.23,.57,0);ctx.fill();
   ctx.restore();
 }
}
function current(p,t){
 const spread=smooth(0,.52,p), sink=smooth(.05,.73,p);
 glyphs.forEach((el,i)=>{
   const dx=(i-2.5)*spread*(phone?17:42);
   el.style.transform='translate('+dx+'px,'+(sink*85+spread*41*wave(i*1.1+p*5)+wave(t*.6+i)*2)+'px) rotate('+spread*(i-2)*5+'deg)';
 });
 title.style.opacity=1-smooth(.29,.55,p);
 paper.style.transform='scale('+(1.026+.01*wave(t*.27)+.08*sink)+') translateY('+sink*3+'%)';
 const tide=smooth(.04,1,p);
 const base=mix(-.105,1.105,tide);
 const water=x=>base+(phone?.63:1)*(.075*wave(x*5-4*p+t*.13)+.024*wave(10*x-5*p+t*.22)+.006*wave(24*x+t*.32));
 if(p>0&&p<1){
   let path='M-2 -2H'+(W+2);
   for(let j=0;j<3;j++){
     ctx.beginPath();
     for(let i=100;i>=0;i--){
       const u=i/100,x=W*u,y=water(u)*H+j*(4+3*wave(u*14+t*.18));
       if(!j)path+=' L'+x.toFixed(1)+' '+y.toFixed(1);
       ctx.lineTo(x,y);
     }
     ctx.strokeStyle=['#dbfff7','#b4efe199','#b4efe14f'][j];ctx.lineWidth=j===0?1.8:1;ctx.stroke();
   }
   home.style.clipPath='path("'+path+'Z")';
 }
 swim(p,t,water);
}
function swift(p,t){
 const k=smooth(0,1,p), sweep=smooth(.01,.6,p);
 const diagonal=phone?.78:1.35;
 const d=(W+H*diagonal)*k;
 // The turned edge and the leading edge share the same normal.
 const cut=b=>'polygon(-2px -2px,'+(b+2*diagonal)+'px -2px,-2px '+((b+2)/diagonal)+'px)';
 const width=Math.min(W,H)*.145*wave(pi*k);
 paper.style.transformOrigin='0 100%';
 paper.style.transform='scale('+(1.014+.006*wave(t*.72)+.23*sweep)+')';
 title.style.transform='translate('+(-sweep*16)+'%,'+(sweep*13)+'%) rotate('+(-4*sweep)+'deg)';
 $('.tail').style.strokeDashoffset=-t*8-p*300;
 home.style.clipPath=cut(d);
 edge.style.clipPath=cut(d+width*Math.hypot(1,diagonal));
 if(p>0&&p<1){
   const n=Math.hypot(1,diagonal);
   ctx.save();
   ctx.translate(d/(n*n),d*diagonal/(n*n));
   ctx.rotate(Math.atan(diagonal));
   const ext=W+H;
   const shade=ctx.createLinearGradient(-.52*width,0,width,0);
   for(const [stop,color] of [[0,'#180c2100'],[.339,'#180c2155'],[.343,'#b3b1bb'],[.465,'#fff7e5'],[.82,'#f8e4cb'],[1,'#f8c4a7']])shade.addColorStop(stop,color);
   ctx.fillStyle=shade;ctx.fillRect(-width*.52,-ext,1.52*width,2*ext);
   ctx.beginPath();ctx.rect(0,-ext,width,ext*2);ctx.clip();
   ctx.rotate(-.52);ctx.strokeStyle='#4b759860';ctx.lineWidth=1;
   const step=Math.max(13,H*.032);
   ctx.beginPath();
   for(let y=-ext;y<ext;y+=step){
     ctx.moveTo(-ext,y-k*H*.33);ctx.lineTo(ext,y-k*H*.33);
   }
   ctx.stroke();ctx.restore();
 }
}
function iris(p,t){
 const k=smooth(.025,.987,p),travel=smooth(.02,.67,p);
 const x=mix(origin[0],W*.5,travel),y=mix(origin[1],H*(phone?.4:.305),travel);
 const radius=mix(origin[2],Math.hypot(W*.51,H*(phone?.62:.72))*1.03,k);
 const bloom=wave(pi*k),bulge=Math.min(H,W)*.045*bloom;
 paper.style.transform='scale('+(1.025+.009*wave(t*.48)+.14*travel)+') rotate('+(.45*wave(t*.36)-travel*3)+'deg)';
 title.style.transformOrigin=(origin[0]-title.offsetLeft+title.offsetWidth/2)+'px '+(origin[1]-title.offsetTop+title.offsetHeight/2)+'px';
 title.style.transform='translate('+(x-origin[0])+'px,'+(y-origin[1])+'px) scale('+(1+.6*travel)+')';
 title.style.opacity=1-smooth(.13,.34,p);
 if(p<=0||p>=1)return;
 // Sample a rotating scalloped iris around the original dot. The two ink rims
 // share the boundary but follow at different angles.
 function ring(offset){
   let path='';
   for(let i=0;i<144;i++){
     const a=i*pi/72;
     const f=radius+offset*bulge+bulge*(1.28*wave(3*a-6*p+offset*.45)+.62*wave(5*a+2*p)+.35*wave(7*a+4*p));
     path+=(i?'L':'M')+(x+f*Math.cos(a)).toFixed(2)+' '+(y+f*wave(a)).toFixed(2);
   }
   return path+'Z';
 }
 home.style.clipPath='path("'+ring(0)+'")';
 const rims=[[1.6,'#8579ff5e'],[.92,'#fb502999'],[.48,'#fff0dc']];
 for(let i=0;i<rims.length;i++){
   const boundary=ring(rims[i][0])+ring(rims[i+1]?.[0]||0);
   ctx.fillStyle=rims[i][1];ctx.fill(new Path2D(boundary),'evenodd');
 }
}
function draw(p,t){
 progress=clamp(p);clock=t;
 ctx.clearRect(0,0,W,H);
 home.style.visibility=progress===0?'hidden':'visible';
 const done=progress>=1;
 $('.scene').hidden=done;
 edge.hidden=variant!=='swift'||done||progress===0;
 if(done)home.style.clipPath='none';
 else ({current,swift,iris})[variant](progress,t);
 controls.classList.toggle('inTransit',!manual&&progress>.03&&!done);
 controls.style.opacity=manual?1-smooth(.03,.21,progress):1;
 controls.style.visibility=done?'hidden':'visible';
 controls.style.pointerEvents=manual&&(!embedded||progress>.2)?'none':'auto';
 if(embedded) $('#skip').disabled=progress>.2;
}
let last=0;
function update(now){
 request=0;
 if(manual)return;
 const p=reduced.matches||!distance?1:clamp(scrollY/distance);
 const moving=playing&&!document.hidden&&p<1;
 if(moving&&p===progress&&now-last<32){request=requestAnimationFrame(update);return}
 if(last&&moving) clock+=Math.min(64,now-last)/1000;
 last=now;
 draw(p,clock);
 if(moving) request=requestAnimationFrame(update);
}
function queue(){if(!request&&!manual)request=requestAnimationFrame(update)}
function reset(){size();queue()}
listen(window,'resize',reset);
listen(reduced,'change',reset);
listen(window,'scroll',queue);
listen(document,'visibilitychange',queue);
listen(pause,'click',()=>{
 playing=!playing;
 pause.setAttribute('aria-label',pause.title=playing?'Pause ambient movement':'Resume ambient movement');
 pause.querySelector('path').setAttribute('d',playing?'M3 2h3v12H3zm6 0h3v12H9z':'M3 2L14 8L3 14Z');
 queue();
});
listen($('#skip'),'click',()=>{
 if(embedded)return parent.postMessage({type:'skip'},'*');
 window.scrollTo(0,distance);
 draw(1,clock);
 home.focus({preventScroll:true});
});
listen($('#again'),'click',()=>{window.scrollTo(0,0);draw(0,clock);pause.focus({preventScroll:true})});
listen(window,'pagehide',e=>{cancelAnimationFrame(request);request=0;if(!e.persisted)abort.abort()});
listen(window,'pageshow',reset);
if(manual){
 window.render=draw;
 listen(window,'message',e=>{
   if(e.source===parent&&e.data?.type==='seek'&&Number.isFinite(e.data.p)&&Number.isFinite(e.data.time))draw(e.data.p,e.data.time);
 });
}
size();
window.ready=Promise.all([document.fonts.ready,home.decode(),paper.decode()]).then(()=>{
 reset();
 if(manual) parent.postMessage({type:'ready'},'*');
});
queue();
