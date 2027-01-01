import {blockingIssue} from './quality'
import type {Deck,Section} from './model'
import {plain,citations,movieText} from './model'
import {checkScene,scene} from './scene'
import type {Photo} from './scene'

const px=0.75
function fit(item:Photo,width:number,height:number){
  const ratio=Math.min(item.w/width,item.h/height)
  const w=width*ratio,h=height*ratio
  return {x:item.x+(item.w-w)/2,y:item.y+(item.h-h)/2,w,h}
}
const color=(c:string)=>c.slice(1)

async function powerPoint(deck:Deck,sections:Section[],signal:AbortSignal){
  const {default:PowerPoint}=await import('pptxgenjs')
  const ppt=new PowerPoint()
  ppt.defineLayout({name:'Study',width:1280/96,height:1600/96})
  ppt.layout=deck.output==='guide'?'Study':'LAYOUT_WIDE'
  ppt.author='Vertix'
  ppt.title=deck.slides[0].heading
  for(const [index,s] of deck.slides.entries()){
    signal.throwIfAborted()
    const slide=ppt.addSlide()
    const art=scene(deck,s,index,sections)
    slide.background={color:color(art.background)}
    for(const item of art.items){
      const {x,y,w,h}=item
      const box={x:x/96,y:y/96,w:w/96,h:h/96}
      if(item.kind==='stroke'){
        // pptxgenjs exposes custom geometry at runtime but omits it from its string union.
        slide.addShape('custGeom' as Parameters<typeof slide.addShape>[0],{...box,objectName:'Diagram path',
          points:item.points.map(([a,b])=>({x:(a-x)/96,y:(b-y)/96})),
          fill:{transparency:100},line:{width:item.weight*px,color:color(item.color)}})
      }else if(item.kind==='label'){
        const hyperlink=item.url?{url:item.url}:undefined
        slide.addText(item.lines.join('\n'),{
          ...box,objectName:item.field||'Caption',fontSize:item.size*px,fontFace:item.font,bold:item.bold,
          color:color(item.color),margin:0,valign:'top',lineSpacing:item.size*px*1.19,paraSpaceAfter:0,
          paraSpaceBefore:0,wrap:false,breakLine:false,hyperlink,
        })
      }else if(item.kind==='photo'){
        const image=new Image()
        image.src=item.data
        await image.decode()
        const b=fit(item,image.naturalWidth,image.naturalHeight)
        slide.addImage({data:item.data,x:b.x/96,y:b.y/96,w:b.w/96,h:b.h/96,altText:item.alt})
      }else{
        slide.addShape(item.kind==='rect'?ppt.ShapeType.rect:ppt.ShapeType.ellipse,{
          ...box,fill:{color:color(item.color)},line:{transparency:100}})
      }
    }
    slide.addNotes([plain(s.notes),citations(s,sections),...s.evidence.map(q=>(q.page?'p. '+q.page:'Notes')+' — '+q.quote),
      s.image?.credit,s.image?.url,s.video?'Further learning — '+movieText(s.video):'',s.video?.url].filter(Boolean).join('\n\n'))
  }
  return await ppt.write({outputType:'blob',compression:true}) as Blob
}

async function pdfFile(deck:Deck,sections:Section[],signal:AbortSignal){
  const {PDFDocument,PDFName,PDFString,StandardFonts,rgb}=await import('pdf-lib')
  const pdf=await PDFDocument.create()
  const mathFont=async()=>{
    const [{default:kit},{default:url}]=await Promise.all([
      import('@pdf-lib/fontkit'),import('../../assets/math/NotoSansMath-Regular.ttf?url')])
    pdf.registerFontkit(kit)
    const response=await fetch(url)
    if(!response.ok)throw new Error('The mathematics font did not load. Retry export.')
    return pdf.embedFont(await response.arrayBuffer(),{subset:true})
  }
  let symbols:Awaited<ReturnType<typeof mathFont>>|undefined
  pdf.setTitle(deck.slides[0].heading)
  const fonts=await Promise.all([StandardFonts.Helvetica,StandardFonts.HelveticaBold,StandardFonts.TimesRoman,StandardFonts.Courier,StandardFonts.TimesRomanBold,StandardFonts.CourierBold].map(f=>pdf.embedFont(f)))
  const ink=(c:string)=>rgb(parseInt(c.slice(1,3),16)/255,parseInt(c.slice(3,5),16)/255,parseInt(c.slice(5,7),16)/255)
  for(const [i,s] of deck.slides.entries()){
    signal.throwIfAborted()
    const art=scene(deck,s,i,sections)
    const page=pdf.addPage([960,art.height*px])
    page.drawRectangle({x:0,y:0,width:960,height:art.height*px,color:ink(art.background)})
    for(const item of art.items){
      const {x,y,w,h}=item
      const box={x:x*px,y:(art.height-y-h)*px,width:w*px,height:h*px}
      if(item.kind==='stroke'){
        const d=item.points.map(([a,b],n)=>(n?'L':'M')+(a*px)+' '+(b*px)).join(' ')
        page.drawSvgPath(d,{x:0,y:art.height*px,borderColor:ink(item.color),borderWidth:item.weight*px})
      }else if(item.kind==='photo'){
        const jpg=await pdf.embedJpg(item.data)
        const b=fit(item,jpg.width,jpg.height)
        page.drawImage(jpg,{x:b.x*px,y:(art.height-b.y-b.h)*px,width:b.w*px,height:b.h*px})
      }else if(item.kind==='label'){
        const font=fonts[item.font==='Georgia'?(item.bold?4:2):item.font==='Consolas'?(item.bold?5:3):(item.bold?1:0)]
        for(const [j,raw] of item.lines.entries()){
          const line=raw.replace(/[‐‑]/g,'-')
          const baseline=y+item.size*(.93+j*1.19)
          const pieces=line.split(/([√∑∞≈−→←≤≥∈∝πλ×÷⋅·]+)/u).filter(Boolean)
          if(pieces.length>1||/[√∑∞≈−→←≤≥∈∝πλ]/u.test(line)){
            symbols??=await mathFont()
            const runs=pieces.map(text=>({text,f:/[√∑∞≈−→←≤≥∈∝πλ]/u.test(text)?symbols!:font}))
            let width=0
            try{width=runs.reduce((n,r)=>n+r.f.widthOfTextAtSize(r.text,1),0)}catch{/* Use raster fallback below. */}
            if(width&&runs.every(r=>r.f===font||Array.from(r.text).every(c=>r.f.getCharacterSet().includes(c.codePointAt(0)!)))){
              let left=x*px
              const size=Math.min(item.size,w/width)*px
              for(const {text,f} of runs){
                page.drawText(text,{x:left,y:(art.height-baseline)*px,font:f,size,color:ink(item.color)})
                left+=f.widthOfTextAtSize(text,size)
              }
              continue
            }
          }
          let vector=false
          try{vector=font.widthOfTextAtSize(line,item.size)>0 && (item.font==='Arial'||item.font==='Georgia'||item.font==='Consolas')}catch{/* Rasterize only unsupported glyph runs. */}
          if(vector)page.drawText(line,{x:x*px,y:(art.height-baseline)*px,font,size:Math.min(item.size,w/font.widthOfTextAtSize(line,1))*px,color:ink(item.color)})
          else{
            const canvas=document.createElement('canvas'),height=item.size*1.4
            canvas.width=Math.ceil(w*3);canvas.height=Math.ceil(height*3)
            const ctx=canvas.getContext('2d')!
            ctx.scale(3,3)
            ctx.font=(item.bold?'bold ':'')+item.size+'px '+item.font
            ctx.fillStyle=item.color
            ctx.fillText(line,0,item.size,w)
            const image=await pdf.embedPng(canvas.toDataURL())
            page.drawImage(image,{x:x*px,y:(art.height-baseline+item.size-height)*px,width:w*px,height:height*px})
          }
        }
        if(item.url){
          const ref=pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:'Link',
            Rect:[box.x,box.y,box.x+box.width,box.y+box.height],Border:[0,0,0],
            A:{Type:'Action',S:'URI',URI:PDFString.of(item.url)}}))
          page.node.set(PDFName.of('Annots'),pdf.context.obj([...(page.node.Annots()?.asArray()??[]),ref]))
        }
      }else if(item.kind==='ellipse'){
        page.drawEllipse({x:(x+w/2)*px,y:(art.height-y-h/2)*px,xScale:w*px/2,yScale:h*px/2,color:ink(item.color)})
      }else page.drawRectangle({...box,color:ink(item.color)})
    }
  }
  return new Blob([new Uint8Array(await pdf.save())],{type:'application/pdf'})
}

export async function exportDeck(deck:Deck,sections:Section[],kind:'PDF'|'PPTX',signal:AbortSignal){
  await document.fonts.ready
  deck.slides.forEach((s,i)=>{
    const problem=blockingIssue(s)||checkScene(scene(deck,s,i,sections))
    if(problem)throw new Error('Page '+(i+1)+'. '+problem)
  })
  return kind==='PDF'?pdfFile(deck,sections,signal):powerPoint(deck,sections,signal)
}
