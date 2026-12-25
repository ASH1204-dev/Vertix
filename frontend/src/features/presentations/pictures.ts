import type { Picture, Section } from './model'

function picture(source:ImageBitmap|HTMLCanvasElement,alt:string,credit:string):Picture{
  const canvas=document.createElement('canvas')
  const scale=Math.min(1,1150/Math.max(source.width,source.height))
  canvas.width=Math.round(source.width*scale)
  canvas.height=Math.round(source.height*scale)
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(source,0,0,canvas.width,canvas.height)
  return {data:canvas.toDataURL('image/jpeg',.9),alt,credit}
}

export async function replacement(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>4*1024*1024)throw new Error('Use a PNG, JPEG or WebP up to 4 MB.')
  const bitmap=await createImageBitmap(file)
  try{
    if(bitmap.width*bitmap.height>16000000)throw new Error('Choose an image below 16 megapixels.')
    return picture(bitmap,file.name,'User image')
  }finally{bitmap.close()}
}

type Bitmap={bitmap?:ImageBitmap; width:number; height:number;data?:Uint8ClampedArray}
export async function figures(file:File, sections:Section[],signal:AbortSignal){
  const images=new Map<number,Picture>()
  const pdf=await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const task=pdf.getDocument({data:await file.arrayBuffer(),enableXfa:false,maxImageSize:4000000,canvasMaxAreaInBytes:16000000})
  const stop=()=>{void task.destroy()}
  signal.addEventListener('abort',stop,{once:true})
  try {
    const doc=await task.promise
    for(const n of new Set(sections.filter(s=>s.page && !s.ocr).map(s=>s.page))){
      signal.throwIfAborted()
      const page=await doc.getPage(n)
      try{
        const ops=await page.getOperatorList()
        const pending:Promise<void>[]=[]
        ops.fnArray.forEach((fn,i)=>{
          if(fn!==pdf.OPS.paintImageXObject || pending.length>=12)return
          const [key]=ops.argsArray[i]
          const objects=key.startsWith('g_')?page.commonObjs:page.objs
          if(!objects.has(key))pending.push(new Promise<void>(resolve=>objects.get(key,()=>resolve())))
        })
        if(pending.length){
          let timer=0
          try{
            await Promise.race([Promise.all(pending),new Promise<void>(resolve=>{timer=window.setTimeout(resolve,1700)})])
          }finally{window.clearTimeout(timer)}
          signal.throwIfAborted()
        }
        let area=0
        ops.fnArray.forEach((fn,i)=>{
          if(fn!==pdf.OPS.paintImageXObject)return
          const [key]=ops.argsArray[i]
          const objects=key.startsWith('g_')?page.commonObjs:page.objs
          if(!objects.has(key))return
          const img=objects.get(key) as Bitmap
          if(!img || Math.min(img.width,img.height)<140 || img.width*img.height<=area)return
          let source:ImageBitmap|HTMLCanvasElement|undefined=img.bitmap
          if(!source && img.data){
            const pixels=img.width*img.height
            const channels=img.data.length/pixels
            if(channels!==3 && channels!==4)return
            const cvs=document.createElement('canvas')
            cvs.width=img.width;cvs.height=img.height
            const ctx=cvs.getContext('2d')!, frame=ctx.createImageData(img.width,img.height)
            for(let j=0;j<pixels;j++){
              frame.data.set(img.data.subarray(j*channels,j*channels+3),j*4)
              frame.data[j*4+3]=channels===4?img.data[j*channels+3]:255
            }
            ctx.putImageData(frame,0,0)
            source=cvs
          }
          if(source){
            area=img.width*img.height
            images.set(n,picture(source,'Source figure on page '+n,'Figure from PDF p. '+n))
          }
        })
      }finally{page.cleanup()}
    }
  }finally{
    signal.removeEventListener('abort',stop)
    await task.destroy()
  }
  return images
}
