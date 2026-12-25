import fragment from './liquid.frag.glsl?raw'
import { chromaticSurface } from './chromatic'

const vertex = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position * .5 + .5;
  gl_Position = vec4(position,0.,1.);
}`

export interface LiquidConcept {
  index: number
  title: string
  text: string
  font: string
  tracking: string
  hint: string
}

export function createLiquid(canvas: HTMLCanvasElement, sakuraFlow = false) {
  const gl = canvas.getContext('webgl', { alpha:true, antialias:false, premultipliedAlpha:false,
    depth:false, stencil:false, powerPreference:'low-power' })
  if (!gl) throw new Error('WebGL unavailable')
  const shaders: WebGLShader[] = []
  const program = gl.createProgram()
  const quad = gl.createBuffer()
  const word = gl.createTexture()
  const sky = sakuraFlow ? gl.createTexture() : null
  const landscape = sky ? new Image() : null
  let inkWidth = .72
  function dispose() {
    if (landscape) landscape.onload = null
    gl?.deleteTexture(sky)
    shaders.forEach(shader => gl?.deleteShader(shader))
    gl?.deleteTexture(word)
    gl?.deleteBuffer(quad)
    gl?.deleteProgram(program)
  }
  const label = document.createElement('canvas')
  label.width = 1280
  label.height = 460
  const ink = label.getContext('2d')
  if (!ink || !program || !quad || !word) { dispose(); throw new Error('Canvas unavailable') }
  let locations: Record<string, WebGLUniformLocation | null>
  try {
    for (const [kind, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
      const shader = gl.createShader(kind)
      if (!shader) throw new Error('Could not create shader')
      shaders.push(shader)
      gl.shaderSource(shader,source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed')
      gl.attachShader(program,shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error('Could not link shader')
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER,quad)
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program,'position')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true)
    const bind = (texture: WebGLTexture) => {
      gl.bindTexture(gl.TEXTURE_2D,texture)
      for (const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE)
      for (const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,filter,gl.LINEAR)
    }
    if (sky && landscape) {
      // Refract the existing landscape artwork in the glass, never the live page content.
      gl.uniform1i(gl.getUniformLocation(program,'u_sakura'),1)
      gl.uniform1i(gl.getUniformLocation(program,'u_sky'),1)
      gl.activeTexture(gl.TEXTURE1)
      bind(sky)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([53,54,79,255]))
      gl.activeTexture(gl.TEXTURE0)
      landscape.onload = () => {
        gl.activeTexture(gl.TEXTURE1)
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,landscape)
        gl.activeTexture(gl.TEXTURE0)
      }
      landscape.src = '/art/sakura/fuji.webp'
    }
    bind(word)
    locations = Object.fromEntries(['size','pointer','time','progress','concept','matchSurface','view'].map(name => [name,gl.getUniformLocation(program,'u_'+name)]))
    gl.uniform3fv(gl.getUniformLocation(program,'u_surface[0]'),
      Object.values(chromaticSurface).flatMap(channels => channels.map(value => value/255)))
  } catch (error) { dispose(); throw error }
  return {
    dispose,
    get inkWidth() { return inkWidth },
    setView(x: number,y: number,width: number,height: number) {
      gl.uniform4f(locations.view,x,y,width,height)
    },
    setWord(concept: LiquidConcept) {
      ink.clearRect(0,0,label.width,label.height)
      ink.font = concept.font
      ink.letterSpacing = concept.tracking
      const metrics = ink.measureText(concept.text)
      ink.fillStyle = '#fff'
      ink.textAlign = 'left'
      const x = (label.width - metrics.actualBoundingBoxRight + metrics.actualBoundingBoxLeft) / 2
      const y = (label.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
      ink.save()
      // Fit the measured outline so serif overhangs and wide lowercase are retained.
      const scale = Math.min(1,1200 / (metrics.actualBoundingBoxRight+metrics.actualBoundingBoxLeft))
      inkWidth = scale*(metrics.actualBoundingBoxRight+metrics.actualBoundingBoxLeft)/label.width
      ink.translate(label.width/2,y)
      ink.scale(scale,1)
      ink.filter = sakuraFlow ? 'blur(1px)' : 'blur(1.6px)'
      ink.fillText(concept.text,x-label.width/2,0)
      ink.restore()
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,label)
      gl.uniform1f(locations.concept,concept.index)
    },
    resize(quality: number) {
      const ratio = Math.min(devicePixelRatio,quality,Math.sqrt(850_000/(innerWidth*innerHeight)))
      canvas.width = Math.max(1,Math.round(innerWidth*ratio))
      canvas.height = Math.max(1,Math.round(innerHeight*ratio))
      gl.viewport(0,0,canvas.width,canvas.height)
      gl.uniform2f(locations.size,innerWidth,innerHeight)
    },
    draw(progress: number,time: number,x: number,y: number,strength: number,matchSurface: boolean) {
      gl.uniform1f(locations.time,time)
      gl.uniform1f(locations.progress,progress)
      gl.uniform3f(locations.pointer,x,y,strength)
      gl.uniform1f(locations.matchSurface,Number(matchSurface))
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
    },
  }
}
