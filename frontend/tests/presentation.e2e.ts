import { expect, test } from '@playwright/test'

for(const mobile of [false,true])test('text-only Presentation Studio '+(mobile?'mobile':'desktop'),async({page})=>{
  await page.setViewportSize(mobile?{width:390,height:844}:{width:1440,height:900})
  await page.emulateMedia({reducedMotion:'reduce'})
  if(mobile)await page.addInitScript(()=>localStorage.setItem('vertix-experience','bauhaus'))
  const requests:string[]=[]
  const steps=['Plant biology','Water transport','Leaf structure','Transpiration','Water loss'].map((heading,i)=>({
    heading,layout:i===0?'Opening':i===1?'Process':'Concept',refs:[],topic:i===1||i===2?'Water transport':'',
  }))
  await page.route('**/api/v1/presentations/*',async route=>{
    const stage=route.request().url().split('/').at(-1)!
    const body=route.request().postDataJSON()
    requests.push(stage)
    if(stage==='outline'){
      expect(body.sections).toEqual([])
      expect(body.brief.prompt).toContain('plant biology')
      await route.fulfill({json:steps})
    }else if(stage==='compose'){
      await route.fulfill({json:{...body.step,explanation:'Water travels from roots to leaves.',parts:['Roots','Stem','Leaves'],
        rows:[],notes:'Review the diagram.',equation:'',evidence:[]}})
    }else if(stage==='resources'){
      expect(Object.keys(body).sort()).toEqual(['images','language','topic','videos'])
      await route.fulfill({json:{status:'YouTube key not configured'}})
    }else throw Error('Text generation unexpectedly used '+stage)
  })
  await page.goto('/presentations')
  await page.getByLabel('Presentation text').fill('Explain plant biology in five slides')
  await page.locator('.ps-optional summary').click()
  await page.getByLabel('YouTube resources').check()
  await page.getByRole('button',{name:'Create outline'}).click()
  await page.getByRole('button',{name:'Generate slides'}).click()
  await expect(page.locator('.ps-bar')).toContainText('YouTube key not configured')
  expect(requests.filter(r=>r==='resources')).toHaveLength(1)
  const click=async(name:string)=>page.getByRole('button',{name,exact:true}).click()
  await click('Edit heading')
  await page.getByLabel('Edit slide text').fill('Plant transport')
  await page.keyboard.press('Enter')
  await expect(page.locator('.ps-paper')).toContainText('Plant transport')
  await click('Duplicate slide')
  await expect(page.locator('.ps-thumbs button')).toHaveCount(6)
  await click('Move up')
  await click('Delete slide')
  await click('Undo')
  await expect(page.locator('.ps-thumbs button')).toHaveCount(6)
  await click('Redo')
  await expect(page.locator('.ps-thumbs button')).toHaveCount(5)
  await click('Add slide')
  await click('Delete slide')
  await page.locator('.ps-thumbs button').nth(1).click()
  await page.getByRole('button',{name:'Edit & design'}).click()
  await page.getByRole('combobox',{name:'Layout'}).selectOption('Timeline')
  for(const name of ['Technical Blueprint','Modern Minimal','Cinematic Narrative','Botanical','Academic Editorial']){
    await page.getByRole('combobox',{name:'Theme'}).selectOption(name)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()
    expect(await page.locator('.ps-paper svg text').evaluateAll(labels=>labels.every(label=>{
      const b=(label as SVGTextElement).getBBox()
      return b.x>=0&&b.y>=0&&b.x+b.width<=1280&&b.y+b.height<=720
    }))).toBeTruthy()
  }
  await click('Regenerate slide')
  await expect(page.locator('.ps-grid')).toHaveAttribute('aria-busy','false')
  await click('Present')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.ps-playback')).toContainText('3 / 5')
  await click('Exit presentation')
  for(const format of ['PPTX','PDF']){
    const ready=page.waitForEvent('download')
    await click(format)
    const file=await ready
    expect(await file.failure()).toBeNull()
  }
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('plant biology')
  page.once('dialog',dialog=>dialog.dismiss())
  await page.getByRole('link',{name:'Vertix home'}).click()
  await expect(page.locator('.ps-grid')).toBeVisible()
})

test('PDF study guide checks page coverage before writing and skips disabled searches',async({page})=>{
  const written:number[]=[]
  const stages:string[]=[]
  const pages=[{page:1,text:'Water moves from the roots to the leaves.',ocr:false},
    {page:2,text:'Leaves absorb sunlight.',ocr:true}]
  await page.route('**/api/v1/presentations/*',async route=>{
    const request=route.request()
    const stage=request.url().split('/').at(-1)!
    stages.push(stage)
    if(stage==='pdf')return route.fulfill({json:pages})
    const body=request.postDataJSON()
    if(stage==='understand')return route.fulfill({json:{...body,concept:'Plants',summary:body.text,heading:'Plants'}})
    if(stage==='outline'){
      expect(body.brief.output).toBe('guide')
      expect(body.brief.prompt).toBe('Teach the key concepts')
      return route.fulfill({json:['Roots','Leaves'].map((heading,i)=>({heading,layout:'Concept',refs:[i],topic:'Plants'}))})
    }
    if(stage==='compose'){
      const section=body.sections[0]
      written.push(section.page)
      expect(body.sections).toHaveLength(1)
      expect(body.step.refs).toEqual([0])
      return route.fulfill({json:{...body.step,explanation:section.text,notes:'Review the process.',evidence:[],
        question:'How does the plant grow?',answer:section.text,blocks:[
          {label:'Observation',detail:section.text},{label:'Practice',detail:'Identify this structure in a seedling.'}],
        visual:{kind:'Concept',rows:[],equation:''}}})
    }
    await route.abort()
  })
  await page.goto('/presentations')
  await page.getByRole('button',{name:'Visual study guide'}).click()
  await page.getByLabel('Upload PDF').setInputFiles({name:'Lecture.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.5')})
  await page.getByLabel('Presentation text').fill('Teach the key concepts')
  await page.locator('.ps-optional summary').click()
  await page.getByLabel('YouTube resources').uncheck()
  await page.getByRole('button',{name:'Create outline'}).click()
  await page.getByLabel('Source page 1').selectOption('2')
  const generate=page.getByRole('button',{name:'Generate study guide'})
  await generate.click()
  await expect(page.getByRole('alert')).toContainText('PDF page 1')
  expect(written).toEqual([])
  await page.getByLabel('Source page 1').selectOption('0')
  await page.getByRole('button',{name:'Retry'}).click()
  await expect(page.locator('.ps-paper')).toContainText('PDF p. 1')
  await expect(page.locator('.ps-paper')).toContainText('Recall')
  await page.getByRole('button',{name:'Edit & design'}).click()
  await page.getByRole('combobox',{name:'Layout'}).selectOption('Worked example')
  await page.getByRole('button',{name:'Edit heading'}).click()
  await page.getByLabel('Edit slide text').fill('Reinforcement Learning')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button',{name:'Edit heading'}).locator('tspan').first()).toHaveText('Reinforcement')
  expect(written).toEqual([1,2])
  expect(stages).not.toContain('resources')
})

test('direct generation honors precise depth and count, and styling respects its scope',async({page})=>{
  const requests:string[]=[]
  await page.route('**/api/v1/presentations/*',async route=>{
    const stage=route.request().url().split('/').at(-1)!
    requests.push(stage)
    const body=route.request().postDataJSON()
    if(stage==='outline'){
      expect(body.brief).toMatchObject({count:3,detail:'Concise'})
      await route.fulfill({json:['Introduction','Transport','Review'].map(heading=>({heading,layout:'Concept',refs:[],topic:''}))})
    }else if(stage==='compose'){
      await route.fulfill({json:{...body.step,explanation:'Compare the methods of transport.',parts:['Xylem','Phloem'],rows:[],notes:'',equation:'',evidence:[]}})
    }else await route.abort()
  })
  await page.goto('/presentations')
  await page.getByLabel('Presentation text').fill('Explain plant biology')
  await page.getByLabel('Content depth').selectOption('Concise')
  await page.getByRole('combobox',{name:'Slides'}).selectOption('3')
  await page.getByRole('button',{name:'Generate slides'}).click()
  const thumb=page.locator('.ps-thumbs button')
  await expect(thumb).toHaveCount(3)
  expect(requests).toEqual(['outline','compose','compose','compose'])
  const fills=()=>thumb.evaluateAll(items=>items.map(item=>item.querySelector('rect')!.getAttribute('fill')))
  const original=(await fills())[0]
  const props=page.locator('.ps-props')
  await expect(props).toBeHidden()
  await page.getByRole('button',{name:'Edit & design'}).click()
  const theme=page.getByRole('combobox',{name:'Theme'})
  await theme.selectOption('Modern Minimal')
  expect(await fills()).toEqual(['#FFFFFF',original,original])
  const scope=page.getByLabel('Apply design to')
  await scope.selectOption('Selected slides')
  await page.getByLabel('Include slide 3').check()
  await theme.selectOption('Technical Blueprint')
  expect(await fills()).toEqual(['#112842',original,'#112842'])
  await scope.selectOption('Entire presentation')
  await theme.selectOption('Cinematic Narrative')
  expect(await fills()).toEqual(Array(3).fill('#221F26'))
  await page.getByRole('button',{name:'Undo'}).click()
  expect(await fills()).toEqual(['#112842',original,'#112842'])
  await page.getByRole('button',{name:'Slides',exact:true}).click()
  await expect(page.locator('.ps-rail')).toBeHidden()
  await expect(page.locator('.ps-paper')).toBeVisible()
})
