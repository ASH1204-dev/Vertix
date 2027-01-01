import type {Slide,Deck} from './model'
import {themes} from './model'
import type {Item,Field,Shape,Scene} from './scene'
import {attend} from './lesson'
import type {Figure} from './lesson'

type Point=[number,number]
type Canvas={
  s:Slide;deck:Deck;index:number;items:Item[];height:number;figure:Figure
  label:(v:string,x:number,y:number,w:number,h:number,size:number,field?:Field,c?:string,font?:string,bold?:boolean,url?:string)=>void
  rect:(x:number,y:number,w:number,h:number,c:string,kind?:Shape['kind'])=>void
}
const paper='#F8F5EC',carbon='#181821',violet='#5130DD',lilac='#B7ACFF',sand='#FFD995'
const link='https://arxiv.org/abs/'
const paperId='1706.03762'
const range=(n:number)=>Array.from({length:n},(_,i)=>i)
const fmt=(x:number)=>Number(x.toFixed(3)).toString()
const vec=(v:number[])=>'[ '+v.map(fmt).join(',  ')+' ]'
const sections:Partial<Record<Figure['kind'],string>>={
  stack:'Original architecture',wave:'Sinusoidal position',context:'Self-attention',qkv:'Queries, keys and values',
  heads:'Multi-head attention',mask:'Causal masking',
}
const videoCues:Partial<Record<Figure['kind'],string>>={
  stack:'Trace the path from source to target',wave:'Compare the frequencies',context:'Follow one token through a layer',
  qkv:'Watch the three projections',heads:'Follow the parallel projections',mask:'See why future keys are hidden',
}

export function renderLesson({s,index,deck,figure,items,label,rect,height}:Canvas):Scene{
  const {kind:k,data=[]}=figure
  const guide=height>720,cover=k==='opening'
  const dark=['opening','stack','context','attention','matrix','skip','bridge','growth','methods','review'].includes(k)
  const full=['qkv','mix','families'].includes(k)
  const custom=s.design?.theme??(deck.theme!=='Academic Editorial'?deck.theme:null)
  const [bg,fg,tint,pale]=custom?themes[custom]:full?[violet,paper,sand,'#684AED']:dark?[carbon,paper,lilac,'#343443']:[paper,carbon,violet,'#E5E1F5']
  const ac=s.design?.accent||deck.accent||tint
  const titleFace=s.design?.font||deck.font||'Arial'
  const sub=custom?fg:full?'#E5DEFF':dark?'#C4C4D3':'#545363'
  const rule=custom?pale:full?'#9883FF':dark?'#505060':'#C7C3BD'
  function text(v:string,x:number,y:number,w:number,h:number,size=25,c=fg,b=false,field?:Field,url?:string,font='Arial'){
    label(v,x,y,w,h,size,field,c,font,b,url)
  }
  const cap=(v:string,x:number,y:number,w:number,c=sub)=>text(v,x,y,w,26,18,c,true)
  const dot=(x:number,y:number,r:number,c=ac)=>rect(x-r,y-r,2*r,2*r,c,'ellipse')
  const line=(points:Point[],color=ac,weight=3)=>{
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
    const x=Math.min(...xs),y=Math.min(...ys)
    items.push({kind:'stroke',x,y,w:Math.max(.1,Math.max(...xs)-x),h:Math.max(.1,Math.max(...ys)-y),points,color,weight})
  }
  function arrow(points:Point[],color=ac,weight=3){
    const [x,y]=points.at(-1)!,[a,b]=points.at(-2)!,angle=Math.atan2(y-b,x-a)
    const fin=(d:number):Point=>[x-12*Math.cos(angle+d),y-12*Math.sin(angle+d)]
    line(points,color,weight)
    line([fin(-.55),[x,y],fin(.55)],color,weight)
  }
  function node(v:string,x:number,y:number,w:number,h=56,fill=pale,c=fg,size=23){
    rect(x,y,w,h,fill)
    text(v,x+13,y+(h-size*1.22)/2,w-21,size*1.24,size,c,true)
  }
  const number=String(index+1).padStart(2,'0')
  const reference=(id:string,title:string,x:number,y:number,w:number)=>text(title,x,y,w,32,20,ac,true,undefined,link+id)
  cap(guide?'TRANSFORMERS     /     STUDY GUIDE':'TRANSFORMERS     /     COMPUTER SCIENCE',62,29,695,cover?ac:sub)
  cap(number+'    /    '+String(deck.slides.length).padStart(2,'0'),1101,29,117,fg)
  rect(62,70,1156,1.5,rule)
  if(!cover){
    text(s.heading,60,85,1160,78,57,fg,true,'heading',undefined,titleFace)
    text(s.explanation,64,556,1142,81,30,fg,false,'explanation')
  }
  if(k==='opening'){
    // All-to-all connectivity: a query on the left can reach any key.
    const rows=range(12)
    for(const i of rows)for(const j of rows){
      const x=789,y=121+i*38
      line([[x,y],[1182,121+j*38]],i===7?ac:'#39374C',i===7?3:1.4)
    }
    for(const j of rows){
      dot(789,121+j*38,j===7?10:6,j===7?sand:ac)
      dot(1182,121+j*38,7,paper)
    }
    cap('VASWANI ET AL.     /     2017',62,147,670,ac)
    text(s.heading,55,202,716,136,109,fg,true,'heading',undefined,titleFace)
    text('Attention Is All You Need',62,345,689,74,54,ac,false,undefined,undefined,'Georgia')
    text(s.explanation,64,459,640,132,30,fg,false,'explanation')
  }else if(k==='paths'){
    const labels=['Recurrence','Local convolution','Self-attention']
    const captions=['A state moves one step at a time.','Distant inputs need a wider receptive field.','One layer can connect distant positions.']
    labels.forEach((name,i)=>{
      const y=193+117*i
      text(name,64,y,425,40,32,fg,true)
      text(captions[i],64,y+46,431,54,21,sub)
      const xs=range(7).map(j=>543+j*104)
      xs.forEach((x,j)=>{
        if(i===0&&j<6)arrow([[x+14,y+43],[x+86,y+43]])
        if(i>0&&(i===2||Math.abs(3-j)<=1))line([[x,y+76],[855,y+4]],ac,3)
        dot(x,y+(i===0?43:76),10,i===1&&Math.abs(3-j)>1?rule:fg)
      })
      if(i>0)dot(855,y+4,12)
    })
  }else if(k==='stack'){
    const column=(x:number,name:string,start:string,ops:string[])=>{
      cap(name,x,173,454,ac)
      node(start,x,207,440,44,pale,fg,20)
      ops.forEach((v,i)=>{
        const y=274+i*71
        arrow([[x+211,y-22],[x+211,y-3]],sub,2.6)
        node(v,x,y,258,48,ac,bg,20)
        node('Add + norm',x+258,y,182,48,pale,fg,20)
      })
    }
    column(66,'ENCODER    ×    6','Source embeddings + position',['Self-attention','Feed-forward'])
    column(733,'DECODER    ×    6','Shifted target embeddings + position',['Masked self-attention','Cross-attention','Feed-forward'])
    arrow([[276,394],[276,420],[605,420],[605,369],[729,369]],sand)
    text('Encoder output',72,433,332,34,24,fg,true)
    text('Keys and values for every decoder layer',72,476,567,43,23,sand)
    cap('K, V',621,330,103,sand)
    arrow([[944,465],[944,487]],sub)
    text('Linear projection + softmax',750,496,459,42,26,fg,true)
  }else if(k==='lookup'){
    cap('TOKEN',65,192,236);cap('EMBEDDING LOOKUP',369,192,397);cap('AFTER ATTENTION',820,192,368)
    for(const i of [0,1]){
      const y=250+i*140
      text(i?'investment bank':'river bank',65,y+7,249,56,33,fg,true)
      arrow([[305,y+33],[358,y+33]])
      node('E [bank]',373,y,288,68,pale,ac,31)
      arrow([[672,y+33],[794,y+33]])
      text(i?'financial sense':'river’s edge',815,y+6,387,53,34,ac,true)
    }
    text('The same row supplies 512 learned coordinates for the token “bank” in both phrases.',68,483,1121,45,25,sub)
  }else if(k==='wave'){
    const x=135,w=1040,y=322
    for(const n of [-1,0,1]){
      const yy=y-96*n
      text(n.toString(),68,yy-13,51,28,21,sub)
      rect(x,yy,w,1.5,rule)
    }
    range(5).forEach(i=>text(String(i*8),x+w*i/4-12,427,50,28,20,sub))
    for(const [i,color] of [[0,ac],[32,fg]] as const){
      const points=range(241).map((j):Point=>[x+w*j/240,y-96*Math.sin((32*j/240)/Math.pow(10000,2*i/512))])
      line(points,color,3.6)
    }
    cap('EVEN CHANNELS',65,174,304)
    cap('i = 0',429,174,164,ac);cap('i = 32',662,174,160,fg);cap('TOKEN POSITION',962,174,256)
    text('PE(p, 2i) = sin(p / λ)',67,478,370,56,30,fg,true)
    text('PE(p, 2i + 1) = cos(p / λ)',454,478,416,56,29,fg,true)
    text('λ = 10000',913,478,148,54,29,ac,true)
    text('2i / 512',1061,465,126,35,22,ac,true)
  }else if(k==='context'){
    text('The animal did not cross the street',65,180,1145,99,65,fg,false,undefined,undefined,'Georgia')
    text('because it was tired.',65,286,1145,98,65,fg,false,undefined,undefined,'Georgia')
    line([[184,260],[347,260]],ac,5)
    line([[294,365],[335,365]],sand,5)
    arrow([[315,370],[315,419],[39,419],[39,281],[254,281],[254,267]],ac,3)
    text('“It” could refer to “the animal.” This is a possible link, not a measured attention weight.',67,456,1140,76,25,sub)
  }else if(k==='qkv'){
    text('X',68,285,148,136,108,fg,true)
    for(const [i,v] of ['Query','Key','Value'].entries()){
      const y=192+i*118
      arrow([[170,350],[260,350],[260,y+42],[322,y+42]],pale===ac?fg:ac)
      text(v,340,y+12,266,65,45,fg,true)
      text(['Q = X W','K = X W','V = X W'][i],612,y+16,138,55,35,ac,true)
      text('QKV'[i],750,y+41,32,30,19,ac,true)
      text(['What does this token need?','What can others match?','What information can it send?'][i],828,y+4,378,83,28)
    }
  }else if(k==='attention'){
    text('Attention(Q, K, V) = softmax',65,209,704,80,48,fg,true)
    text('QK',848,173,73,53,42,ac,true)
    text('T',921,162,32,31,23,ac,true)
    rect(815,232,163,3,ac)
    text('√d',854,245,53,57,41,ac,true)
    text('k',907,267,36,30,24,ac,true)
    text('(',774,175,43,145,100)
    text(')',988,175,64,144,99)
    text('V',1060,203,120,88,58,fg,true)
    ;['Dot product','Scale','Softmax','Mix values'].forEach((v,i)=>{
      const x=64+i*295
      if(i<3)arrow([[x+222,390],[x+273,390]])
      text(v,x,372,214,43,30,ac,true)
      text(['Compare each query with each key.','Divide by the square root of the key width.','Normalize across keys for each query.','Multiply each weight by its value and sum.'][i],x,436,267,95,23,fg)
    })
  }else if(k==='score'||k==='mix'){
    const {dots,scores,weights,output}=attend(data)
    const score=k==='score'
    const cols=score?['KEY','VECTOR','DOT WITH '+vec(data[0]),'DIVIDE BY √2']:['VALUE','VECTOR','SOFTMAX WEIGHT','CONTRIBUTION']
    const x=[67,247,521,915,1215]
    cols.forEach((v,i)=>cap(v,x[i],181,x[i+1]-x[i],ac))
    range(3).forEach(i=>{
      const y=223+i*76
      rect(65,y,1149,1.5,rule)
      const dot=data[i+1].map((v,j)=>v+' × '+data[0][j]).join(' + ')
      const row=score?['K'+(i+1),vec(data[i+1]),dot+' = '+fmt(dots[i]),fmt(scores[i])]:
        ['V'+(i+1),vec(data[i+4]),fmt(weights[i]),vec(data[i+4].map(n=>n*weights[i]))]
      row.forEach((v,j)=>text(v,x[j],y+15,x[j+1]-x[j]-5,51,31,j===3?ac:fg,true))
    })
    rect(65,455,1149,2,rule)
    text(score?'Key width = 2':'Sum of contributions',68,475,422,59,32,sub,true)
    text(score?'Scaled scores ≈ '+vec(scores):'Output ≈ '+vec(output),520,474,684,61,36,ac,true)
  }else if(k==='matrix'||k==='mask'){
    const mask=k==='mask',n=mask?5:3,size=mask?62:95,cw=mask?88:158
    const rows=mask?[]:[data[0],data[2],data[3]].map(q=>attend(data,q).weights)
    const left=mask?702:680,top=223
    text(mask?'Can the query see this key?':'One distribution per query',65,185,478,110,41,fg,true)
    text(mask?'Row 3 can read keys 1, 2 and 3. The last two logits receive −∞ before softmax.':'Row 1 uses the original query. Rows 2 and 3 use K2 and K3 as additional queries, keeping the same keys.',66,305,485,147,27,fg)
    text(mask?'0   Allowed        −∞   Blocked':'Light cells have higher weights.',66,469,476,60,24,ac,true)
    range(n).forEach(j=>text('K'+(j+1),left+j*cw+16,180,cw-17,37,22,sub,true))
    range(n).forEach(i=>{
      const y=top+i*size
      text('Q'+(i+1),left-61,y+size/2-16,60,39,24,sub,true)
      range(n).forEach(j=>{
        const v=mask?Number(j<=i):rows[i][j],x=left+j*cw
        const level=Math.min(1,v*2)
        const shade='#'+[45,40,78].map((a,b)=>Math.round(a+level*[156,150,177][b]).toString(16).padStart(2,'0')).join('')
        const fill=mask?(v?ac:pale):shade
        rect(x,y,cw-4,size-4,fill)
        text(mask?(v?'0':'−∞'):v.toFixed(3),x+14,y+size/2-20,cw-21,41,mask?24:29,
          mask?(v?bg:fg):(v>.29?carbon:paper),true)
      })
    })
  }else if(k==='heads'){
    cap('INPUT',65,184,220);cap('PARALLEL HEADS',375,184,305);cap('CONCATENATE',738,184,225);cap('PROJECT',1018,184,180)
    text('512',64,303,208,112,83,fg,true)
    text('features',66,422,217,45,27,sub)
    range(8).forEach(i=>{
      const y=230+37*i
      line([[240,368],[337,y+14],[368,y+14]],rule,2)
      rect(374,y,232,31,i===2?ac:pale)
      text('Head '+(i+1)+'  /  64 values',387,y+2,217,27,19,i===2?bg:fg,true)
      line([[611,y+15],[708,y+15],[751,304+i*18]],i===2?ac:rule,2)
      rect(752,296+i*18,129,16,i===2?ac:fg)
    })
    arrow([[891,368],[988,368]])
    text('512',1004,307,204,109,78,ac,true)
    text('features',1007,422,204,50,27,sub)
  }else if(k==='ffn'){
    const x=[100,580,1062]
    x.forEach((v,i)=>{
      const h=i===1?252:63
      rect(v,334-h/2,85,h,i===1?ac:fg)
      text(i===1?'2,048':'512',v-25,476,189,56,37,fg,true)
    })
    arrow([[196,335],[566,335]])
    arrow([[677,335],[1048,335]])
    text('Linear + ReLU',231,246,317,67,34,ac,true)
    text('Linear',767,246,214,67,34,ac,true)
    text('max(0, xW1 + b1)',231,375,337,62,28,sub)
    text('hW2 + b2',767,375,276,62,28,sub)
  }else if(k==='skip'){
    for(const i of [0,1]){
      const y=230+i*166
      cap(i?'PRE-NORM':'POST-NORM    /    2017',63,y-18,295,ac)
      text(i?'A later variant':'Original design',63,y+19,303,62,28,fg,true)
      text('x',375,y+10,50,55,33,fg,true)
      const end=i?1115:872
      arrow([[429,y+34],[510,y+34]])
      arrow([[462,y+34],[462,y-44],[end,y-44],[end,y-2]])
      if(i){
        node('Norm',520,y,171,66)
        arrow([[697,y+34],[755,y+34]])
      }
      node('Sublayer',i?765:520,y,230,66)
      arrow([[i?1001:756,y+34],[end-40,y+34]])
      dot(end,y+34,31,ac)
      text('+',end-12,y+10,40,49,35,bg,true)
      if(!i){
        arrow([[911,y+34],[978,y+34]])
        node('Norm',984,y,193,66)
      }else arrow([[1153,y+34],[1209,y+34]])
    }
  }else if(k==='bridge'){
    cap('SOURCE SEQUENCE',65,194,376,ac);cap('TARGET PREFIX',65,365,376,ac)
    node('Encoder output',67,235,305,77,pale,fg,28)
    node('Decoder states',67,406,305,77,pale,fg,28)
    arrow([[380,274],[573,274],[573,319],[659,319]])
    arrow([[380,444],[573,444],[573,394],[659,394]])
    text('K, V',418,218,138,47,31,ac,true)
    text('Q',418,391,101,48,31,ac,true)
    node('Cross-attention',667,286,254,148,ac,bg,25)
    arrow([[929,358],[998,358]])
    text('Source\ncontext',1016,306,197,111,33,fg,true)
  }else if(k==='growth'){
    const lengths=data.flat(),mx=Math.max(2,...lengths)
    text('n²',68,173,335,202,167,ac,true)
    text('scores per head',69,393,396,48,33,fg,true)
    text('O(n²d) work for attention interactions',70,458,403,78,24,sub)
    cap('TOKENS',524,180,125);cap('SCORES',977,180,240)
    lengths.forEach((n,i)=>{
      const y=240+76*i
      text(n.toLocaleString('en-US'),522,y,130,47,25,fg,true)
      rect(655,y+16,281,2,rule)
      rect(655,y+5,281*Math.log2(n)/Math.log2(mx),25,ac)
      text((n*n).toLocaleString('en-US'),974,y,243,52,30,fg,true)
    })
  }else if(k==='sizes'){
    const labels=['Encoder layers','Decoder layers','Model width','Feed-forward width','Attention heads','Parameters (approx.)']
    cap('ORIGINAL MODEL',66,171,515);cap('BASE',664,171,223,ac);cap('BIG',942,171,227,ac)
    data.forEach(([a,b],i)=>{
      const y=207+i*55
      rect(65,y,1149,1.4,rule)
      text(labels[i],66,y+8,567,43,26,fg)
      ;[a,b].forEach((n,j)=>text(n.toLocaleString('en-US')+(i===5?' million':''),664+278*j,y+7,257,46,27,j?ac:fg,true))
    })
  }else if(k==='families'){
    const names=['BERT','GPT','T5'],tasks=['Classification','Next-token prediction','Translation']
    names.forEach((v,i)=>{
      const y=195+i*117
      text(v,65,y+3,207,78,52,fg,true)
      if(i!==1)node('Encoder',295,y+7,204,61,fg,bg,25)
      if(i!==0)node('Decoder',607,y+7,204,61,ac,bg,25)
      if(i!==1)arrow([[504,y+37],[i===2?598:890,y+37]])
      if(i!==0)arrow([[819,y+37],[890,y+37]])
      text(tasks[i],908,y+1,309,83,27,fg,true)
    })
  }else if(k==='methods'){
    ;[['FlashAttention','Tiles exact attention to reduce memory traffic.','2205.14135'],
      ['RoPE','Rotates queries and keys according to position.','2104.09864'],
      ['Grouped queries','Several query heads share keys and values.','2305.13245'],
      ['KV cache','Reuses past keys and values during decoding.','1911.02150'],
      ['Sparse experts','Routes each token to selected feed-forward networks.','2101.03961']].forEach(([name,v,id],i)=>{
      const y=181+i*73
      rect(65,y,1147,1,rule)
      text(name,65,y+13,338,49,30,ac,true,undefined,id?link+id:undefined)
      text(v,424,y+11,786,57,25)
    })
  }else if(k==='limits'){
    ;[['Context length','When n doubles, dense attention has four times as many token pairs.'],
      ['Memory','A KV cache saves computation but grows with the number of stored tokens.'],
      ['Interpretation','A large attention weight alone cannot establish why a model chose a word.']].forEach(([a,v],i)=>{
        const x=66+i*392
        rect(x,195,343,5,ac)
        text(a,x,222,355,94,37,fg,true)
        text(v,x,331,340,190,29,sub)
      })
  }else if(k==='review'){
    s.details.slice(0,4).forEach((v,i)=>{
      const y=179+i*91
      text('0'+(i+1),67,y,119,64,38,ac,true)
      text(v,185,y,1022,74,29,fg,false,`detail${i}`)
    })
  }
  if(guide){
    rect(64,663,1152,2,rule)
    cap('STUDY NOTES',65,707,369,ac)
    text(s.notes,65,758,1139,246,33,fg,false,'notes')
    rect(65,1041,1151,1.5,rule)
    cap('TEST YOURSELF',65,1084,472,ac)
    text(s.question||'',65,1138,1133,134,37,fg,true,'question')
    cap('ANSWER',65,1298,262,ac)
    text(s.answer||'',65,1340,1133,160,30,fg,false,'answer')
  }
  const foot=height-68
  rect(64,foot,1152,1.5,rule)
  if(s.video){
    text('Watch   /   '+s.video.channel+'   ·   '+s.video.duration,65,foot+14,493,38,20,ac,true,undefined,s.video.url)
    text(videoCues[k]||s.video.title,584,foot+14,624,38,20,fg,false,undefined,s.video.url)
  }else if(k==='methods')text('Select a linked method to read the original research.',66,foot+15,1130,34,20,sub)
  else if(k==='sizes'||cover||k==='review')reference(paperId,'Vaswani et al.     /     Attention Is All You Need     ·     2017',65,foot+15,1116)
  else{
    const source=({score:'Worked example    /    Dot products',mix:'Worked example    /    Softmax',matrix:'Worked example    /    Additional queries',growth:'Bar length shows log base 2 of the score count, starting at zero.',skip:'Residual connection    /    Each plus sign adds the original input'} as Record<string,string>)[k]
    text(source||sections[k]||'Attention Is All You Need',65,foot+14,758,36,20,sub)
    reference(paperId,'Original paper',1052,foot+15,166)
  }
  return {items,background:bg,height}
}
