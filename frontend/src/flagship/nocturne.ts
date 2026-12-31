import { ease } from './motion'

type Brush = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const tau = Math.PI * 2
function layer(w: number, h: number, paint: (c: Brush) => void) {
  const scale = w > 2000 ? 0.76 : 1
  if (typeof OffscreenCanvas === 'function') {
    const a = new OffscreenCanvas(w * scale, h * scale)
    const context = a.getContext('2d')!
    context.scale(scale, scale)
    paint(context)
    return a.transferToImageBitmap()
  }
  const a = document.createElement('canvas')
  a.width = w
  a.height = h
  paint(a.getContext('2d')!)
  return a
}
function line(c: Brush, x: number, y: number, u: number, v: number, ink: string, width = 1) {
  c.strokeStyle = ink
  c.lineWidth = width
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(u, v)
  c.stroke()
}
function poly(c: Brush, points: number[], fill: string, stroke?: string) {
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.closePath()
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.strokeStyle = stroke
    c.stroke()
  }
}
function disk(c: Brush, x: number, y: number, r: number, ink: string) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = ink
  c.fill()
}

export function nocturne() {
  let seed = 4324
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const gold = '#efbb36',
    white = '#fffdeb'
  // Engraved shaft. Each segment has its own capitals, fluting and enamel dial.
  const tower = layer(200, 1300, (c) => {
    c.translate(100, 0)
    const metal = c.createLinearGradient(-39, 0, 39, 0)
    ;['#75501a', '#feca2d', '#ffe87c', '#dfa221', '#fff084', '#80521c'].forEach((s, i) =>
      metal.addColorStop(i / 5, s),
    )
    for (let i = 0; i < 5; i++) {
      const y = [205, 306, 577, 938, 1198][i],
        w = 18 + i * 7
      c.fillStyle = metal
      c.fillRect(-w, y, 2 * w, 380)
      c.fillStyle = '#100e09'
      c.fillRect(-w * 0.66, y + 1, w * 1.32, 380)
      for (const s of [-1, 1]) line(c, s * (w - 4), y, s * (w - 3), y + 375, '#19140e', 1.5)
      for (let j = 0; j < 14; j++) {
        c.save()
        c.translate(0, y + 19 + j * (w + 3))
        const v = w * 0.49
        line(c, -v, v, v, v, gold)
        if (j % 5 === 0) {
          c.fillStyle = white
          c.font = 'bold ' + v + 'px Georgia'
          c.textAlign = 'center'
          c.fillText(String(i * 11 + j + 1).padStart(2, '0'), 0, v * 0.4)
        } else if (j % 5 === 1) {
          poly(c, [-v, 0, 0, -v * 0.48, v, 0, 0, v * 0.48], white)
          disk(c, 0, 0, v * 0.35, 'black')
        } else if (j % 5 === 2) {
          for (let k = 1; k <= 4; k++) {
            c.strokeStyle = white
            c.beginPath()
            c.arc(0, 0, (v * k) / 5, 0, tau)
            c.stroke()
          }
        } else if (j % 5 === 3) {
          for (let k = -4; k <= 4; k++)
            line(c, (k * v) / 5, v * 0.67, (k * v) / 5, -v * 0.8 * (1 - Math.abs(k) / 5), white, 1.8)
        } else poly(c, [0, -v * 0.75, v * 0.48, 0, 0, v * 0.75, -v * 0.48, 0], white)
        c.restore()
      }
      if (!i) continue
      for (const s of [-1, 1]) {
        c.beginPath()
        c.arc(s * w, y - 9, 16, 0, tau)
        c.strokeStyle = '#fff2a4'
        c.stroke()
      }
      poly(c, [-w - 7, y - 33, w + 7, y - 33, w, y + 8, -w, y + 8], gold, '#120d04')
      for (let k = -4; k <= 4; k++)
        line(c, (k * (w + 6)) / 4, y - 33, (k * w) / 4, y + 8, k % 2 ? '#ffe467' : '#70440d')
    }
    poly(c, [-4, 69, 0, 3, 4, 69], gold)
    for (const s of [-1, 1]) {
      poly(
        c,
        [0, 58, s * 20, 77, s * 35, 114, s * 39, 148, s * 32, 183, s * 18, 213, 0, 213],
        '#060505',
        gold,
      )
      for (let j = 1; j < 4; j++) poly(c, [0, 58, s * 10 * j, 134, s * 4 * j, 212], '#080707', '#e7bb51')
    }
    for (const y of [79, 112, 149, 182, 211])
      line(c, y === 79 ? -21 : y === 211 ? -20 : -34, y, y === 79 ? 21 : y === 211 ? 20 : 34, y, gold, 2)
    poly(c, [0, 93, 14, 143, 0, 183, -14, 143], white)
    poly(c, [0, 93, 0, 183, -14, 143], gold)
    disk(c, 0, 63, 6, white)
  })
  const unlit = layer(200, 1300, (c) => {
    c.drawImage(tower, 0, 0)
    c.globalCompositeOperation = 'source-in'
    c.fillStyle = '#050506'
    c.fillRect(0, 0, 200, 1300)
  })
  const distant = layer(2600, 470, (c) => {
    for (let n = 0; n < 3; n++) {
      for (let x = 0; x < 2600;) {
        const w = 40 + random() * 100,
          y = 85 + n * 86 + random() * 166
        c.fillStyle = '#030305'
        c.strokeStyle = '#27241b'
        c.lineWidth = 1
        c.fillRect(x, y, w, 470)
        c.strokeRect(x, y, w, 470)
        line(c, x + 5, y, x + 5, y - 29 * random(), '#25211a', 2)
        for (let i = 10; i < w - 5; i += 15)
          for (let j = 8; j < 470 - y; j += 19) {
            if (random() > 0.19) continue
            c.fillStyle = random() > 0.36 ? '#edbe43' : '#fff6d8'
            c.fillRect(x + i, j + y, 5, 8)
          }
        x += w
      }
    }
  })
  const sky = layer(2600, 1300, (c) => {
    const g = c.createRadialGradient(640, 784, 25, 710, 740, 840)
    g.addColorStop(0, '#996309')
    g.addColorStop(0.53, '#593803')
    g.addColorStop(1, '#030304')
    c.fillStyle = g
    c.fillRect(0, 0, 2600, 1300)
    for (let j = 0; j < 54; j++) {
      c.beginPath()
      c.moveTo(0, 210 + j * 13)
      c.bezierCurveTo(1140, -850 + j * 21, 1000, 790 + j * 3, 2360, 114 + j * 7)
      c.lineWidth = 1
      c.strokeStyle = '#e3c57b2b'
      c.stroke()
    }
    for (let i = 0; i < 62000; i++) {
      c.fillStyle = random() > 0.53 ? '#ffda7b18' : '#00000035'
      c.fillRect(random() * 2600, random() * 1300, 2, 2)
    }
  })
  // Store the expensive window patterns once. Different view planes then move
  // about the same vanishing point, giving the camera a real foreground.
  function street(near: boolean) {
    return layer(2600, 1500, (c) => {
      c.translate(1300, 820)
      for (const side of [-1, 1]) {
        c.save()
        c.scale(side, 1)
        let x = near ? (side === 1 ? 184 : 398) : 18
        while (x < 1300) {
          const w = near ? x * 0.58 : 48 + random() * 115,
            h = near ? x * (side === 1 ? 2.58 : 0.5) : 140 + random() * 236
          const f = (n: number) => (near ? 1 + (n / w) * 0.5 : 1)
          const tone = near && side === 1 ? '#17171a' : '#09090b'
          poly(c, [x, -h, x + w, -h * f(w), x + w, 690, x, 690], tone, '#010102')
          poly(c, [x, -h, x + 22, -h - 17, x + 22, 690, x, 690], '#030305')
          const step = near ? w / 5 : 19
          for (let y = -h + 10; y < 590; y += step * 1.45) {
            if (near) {
              line(c, x, y, x + w, y * 1.5, '#020203', step * 0.19)
              line(c, x, y + 2, x + w, y * 1.5 + 3, '#57534c', 0.8)
            }
            for (let i = 24; i < w - step * 0.3; i += step) {
              const y0 = y + step * 0.19,
                y1 = y + step * 1.02,
                u = i + step * 0.56
              const light = random() > 0.83
              poly(
                c,
                [x + i, y0 * f(i), x + u, y0 * f(u), x + u, y1 * f(u), x + i, y1 * f(i)],
                light ? (random() > 0.95 ? '#edc06b' : random() > 0.45 ? '#4e4e51' : '#26272a') : '#030304',
              )
              if (near) line(c, x + i, y1 * f(i), x + u, y1 * f(u), '#373538', 1.4)
            }
          }
          if (near && side === 1 && x > 220 && x < 400) {
            const y = -h * 0.51
            c.fillStyle = '#090909'
            c.fillRect(x - 25, y, 46, 171)
            for (let j = 0; j < 4; j++) line(c, x - 19 + j * 10, y + 6, x - 19 + j * 10, y + 86, '#68645a', 5)
            disk(c, x - 2, y + 118, 19, '#867e67')
            c.textAlign = 'center'
            c.fillStyle = 'black'
            c.font = '13px Georgia'
            c.fillText('Nº 5', x - 1, y + 122)
            line(c, x - 7, y + 171, x - 7, 570, '#100f0e', 5)
          }
          x += w
        }
        c.restore()
      }
    })
  }
  const back = street(false),
    front = street(true)
  return (c: Brush, t: number) => {
    const { width: w, height: h } = c.canvas
    const z = h / 1000,
      W = w / z,
      wide = Math.max(1, W / 2500)
    c.save()
    c.scale(z, z)
    c.translate(W / 2, 0)
    c.fillStyle = '#020203'
    c.fillRect(-W / 2, 0, W, 1000)
    const rise = 1 - (1 - Math.min(1, t / 4.15)) ** 2
    const y = 1015 - 677 * rise,
      radius = Math.min(201, W * 0.31)
    if (t < 5.5) {
      for (let i = 1; i < 5; i++) {
        c.beginPath()
        c.arc(0, y, radius + 54 * i + 8 * Math.sin(t * 2 + i), 0, tau)
        c.strokeStyle = 'rgba(255,229,157,' + (0.29 - i * 0.055) + ')'
        c.stroke()
      }
      disk(c, 0, y, radius, white)
      for (const [a, b, r] of [
        [0.32, -0.42, 0.21],
        [0.68, -0.09, 0.12],
        [0.21, 0.06, 0.09],
        [0.08, -0.75, 0.076],
        [0.18, -0.18, 0.05],
      ])
        disk(c, a * radius, y + b * radius, r * radius, '#e6e3d8')
      c.drawImage(distant, -1300 * wide, 543, 2600 * wide, 470)
      c.drawImage(tower, -100, 111)
      c.save()
      c.globalAlpha = 0.91 * (1 - ease(rise, 0.64, 1))
      c.drawImage(unlit, -100, 111)
      c.restore()
      const meter = 1 - ease(t, 3.86, 4.22)
      c.globalAlpha = meter
      c.fillStyle = white
      c.font = '620 ' + Math.min(115, W * 0.14) + 'px VSer, Georgia'
      c.fillText(Math.round((100 * (t - 1.38)) / 8.27) + '%', -W * 0.458, 144)
      c.globalAlpha = 1
    }
    if (t > 4.12) {
      const iris = ease(t, 4.12, 5.39),
        travel = ease(t, 4.51, 8.24),
        drift = ease(t, 4.43, 5.83)
      c.save()
      c.beginPath()
      c.arc(0, y, iris * Math.hypot(W * 0.6, 770), 0, tau)
      c.clip()
      c.drawImage(sky, -1300 * wide, -183 + travel * 63, 2600 * wide, 1300)
      const moon = radius * (0.94 - 0.82 * drift)
      c.save()
      c.translate(-W * 0.378 * drift, y - 202 * drift)
      c.beginPath()
      c.arc(0, 0, moon, 0, tau)
      c.moveTo(moon * 1.19, -moon * 0.14)
      c.arc(moon * 0.28, -moon * 0.14, moon * 0.91, 0, tau)
      c.save()
      c.clip('evenodd')
      disk(c, 0, 0, moon, white)
      c.restore()
      c.restore()
      c.drawImage(tower, -100, 111 - 322 * drift + 100 * travel)
      const haze = c.createLinearGradient(0, 260, 0, 670)
      haze.addColorStop(0, '#23120300')
      haze.addColorStop(1, '#251602d6')
      c.fillStyle = haze
      c.fillRect(-W / 2, 260, W, 600)
      for (const [p, s] of [
        [back, 1 + travel * 0.13],
        [front, 1 + travel * 0.63],
      ] as const) {
        c.save()
        c.translate(0, 803 - 96 * travel)
        c.scale(wide * s, s)
        c.drawImage(p, -1300, -820, 2600, 1500)
        c.restore()
      }
      const vignette = c.createRadialGradient(0, 420, W * 0.09, 0, 420, Math.hypot(W * 0.5, 580))
      vignette.addColorStop(0, '#0000001c')
      vignette.addColorStop(1, '#000000cf')
      c.fillStyle = vignette
      c.fillRect(-W / 2, 0, W, 1000)
      c.strokeStyle = '#bc9858a0'
      c.strokeRect(-W * 0.484, 18, W * 0.968, 964)
      c.restore()
    }
    c.restore()
  }
}
