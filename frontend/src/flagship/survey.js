/* global document, Path2D, OffscreenCanvas */
// One continuous survey. The contour on the vellum and the printed colour share coordinates.
export function createSurvey(W, height, stacked = false) {
  const H = stacked ? Math.ceil(height / 2) : height
  const { PI, sin, cos, abs, max, min, ceil, round } = Math,
    TAU = 2 * PI
  const clamp = (n, a = 0, b = 1) => max(a, min(b, n))
  function E(t, a = 0, b = 1) {
    let r = clamp((t - a) / (b - a))
    return r * r * (3 - 2 * r)
  }
  function seed(n = 72) {
    return () => (n = (n * 16807) % 2147483647) / 2147483647
  }
  function tile(w, h, f) {
    let a =
      typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(ceil(w), ceil(h))
        : document.createElement('canvas')
    a.width = ceil(w)
    a.height = ceil(h)
    f?.(a.getContext('2d'), a.width, a.height)
    return a.transferToImageBitmap?.() ?? a
  }
  function fill(c, color, x = 0, y = 0, w = W, h = H) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function oval(c, x, y, r, h, col, rot = 0) {
    c.beginPath()
    c.ellipse(x, y, r, h, rot, 0, TAU)
    c.fillStyle = col
    c.fill()
  }
  function stroke(c, shape, color, w = 1) {
    c.strokeStyle = color
    c.lineWidth = w
    c.stroke(shape)
  }
  function path(c, d, col, edge, w) {
    let s = typeof d === 'string' ? new Path2D(d) : d
    if (col) {
      c.fillStyle = col
      c.fill(s)
    }
    if (edge) stroke(c, s, edge, w)
    return s
  }
  function poly(c, p, col, edge, w) {
    let s = new Path2D()
    s.moveTo(p[0], p[1])
    for (let i = 2; i < p.length; i += 2) s.lineTo(p[i], p[i + 1])
    s.closePath()
    return path(c, s, col, edge, w)
  }
  function line(c, x, y, u, v, col, w = 1) {
    c.strokeStyle = col
    c.lineWidth = w
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(u, v)
    c.stroke()
  }
  function label(c, msg, x, y, font, col, align = 'left', ls = 0) {
    c.font = font
    c.fillStyle = col
    c.textAlign = align
    c.letterSpacing = ls + 'px'
    c.fillText(msg, x, y)
    c.letterSpacing = '0px'
  }
  function stops(g, colors) {
    colors.forEach((q, i) => g.addColorStop(i / (colors.length - 1), q))
    return g
  }
  const grad = (c, x, y, u, v, ...cols) => stops(c.createLinearGradient(x, y, u, v), cols)
  const grain = tile(320, 320, (c, w, h) => {
    let img = c.createImageData(w, h),
      r = seed(9),
      d = img.data
    for (let i = 0; i < d.length; i += 4) {
      d[i] = d[i + 1] = d[i + 2] = r() * 255
      d[i + 3] = 255
    }
    c.putImageData(img, 0, 0)
  })
  function texture(c, strength = 0.075, w = W, h = H) {
    c.save()
    c.globalAlpha = strength
    c.globalCompositeOperation = 'soft-light'
    fill(c, c.createPattern(grain, 'repeat'), 0, 0, w, h)
    c.restore()
  }
  function at(c, x, y, angle = 0, s = 1, r = s) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.scale(s, r)
  }
  const ink = '#1d2625',
    cream = '#faf4e5'
  const R = min(1.4, 2080 / W),
    S = ceil(W * R),
    T = ceil(H * R)
  let r = seed(8845),
    minds = []
  for (let j = 0; j < 6; j++) {
    let ridge = [],
      n = 0
    for (let i = -120; i <= S + 120; i++) {
      let x = i / S,
        u = x * 9 + 0.6 * j
      n = 0.955 * n + (r() - 0.5) * 3.6
      let peaks =
        abs(sin(u * 0.69 + 1.56 * j)) ** 1.2 * 0.13 +
        abs(cos(u * 1.16 + 0.8 * j)) * 0.091 +
        0.017 * sin(31 * x + j) +
        0.008 * cos(93 * x)
      ridge.push(T * (0.464 + j * 0.08 + 0.24 - peaks * (1 - 0.04 * j)) + n)
    }
    minds.push(ridge)
  }
  const point = (j, i) => minds[j][clamp(round(i) + 120, 0, S + 239)]
  function print(color) {
    let r = seed(203)
    return tile(S, T, (c, w, h) => {
      fill(
        c,
        color
          ? grad(c, 0, 0, 0, h * 0.7, '#f4e5c8', '#ffda9d', '#e69a69')
          : grad(c, 0, 0, 0, h * 0.85, '#fff4dd', '#e8e1d0', '#f3efdf'),
        0,
        0,
        w,
        h,
      )
      if (!color) {
        for (let x = 0; x < w; x += w / 21) line(c, x, 0, x, h, '#52615b24')
        for (let y = 0; y < h; y += w / 21) line(c, 0, y, w, y, '#52615b20')
      }
      let hues = color
        ? ['#cc7a76', '#ab5261', '#7c4865', '#533b60', '#2c2748', '#191d37']
        : ['#e8e5d9', '#d0d4c7', '#acb7ae', '#95a39d', '#57736c', '#324e48']
      for (let j = 0; j < 6; j++) {
        let land = new Path2D()
        land.moveTo(0, h)
        for (let x = 0; x < w; x += 2) land.lineTo(x, point(j, x))
        land.lineTo(w + 2, h)
        land.closePath()
        path(c, land, hues[j], color ? hues[j] : '#1d4947', 1.35)
        c.save()
        c.clip(land)
        if (!color) {
          for (let x = -30; x < w + 50; x += 2.65) {
            let y = point(j, x),
              u = point(j, x + 6) - y,
              d = (r() * 83 + 18) * R
            line(
              c,
              x,
              y,
              x - d * (0.32 + 0.01 * u),
              y + d,
              j < 3 ? '#19322d6f' : '#08282672',
              0.56 + r() * 0.74,
            )
          }
          for (let k = 1; k < 23; k++) {
            let contour = new Path2D()
            for (let x = 0; x < w; x += 3)
              contour.lineTo(x, point(j, x + k * 3) + k * 12 + 6 * sin(x * 0.024 + j + k * 0.34))
            stroke(c, contour, j < 3 ? '#304e4875' : '#d1dfc963', 0.92)
          }
        } else {
          fill(
            c,
            grad(c, 0, h * (0.48 + j * 0.06), 0, h * (0.68 + j * 0.07), '#ffda772c', '#2a102725'),
            0,
            0,
            w,
            h,
          )
          for (let x = 0; x < w; x += 2) {
            let y = point(j, x)
            line(c, x, y, x + 4 + r() * 33, y + 48 * r(), '#ffdbc23b', 0.8)
          }
        }
        c.restore()
        if (j < 2) continue
        for (let i = 0; i < 1150; i++) {
          let x = r() * w,
            y = point(j, x) + 3,
            d = (0.15 + r() ** 3) * j * j * 2.3 * R
          if (sin(x * 0.017 + j * 1.8) + 0.48 * cos(x * 0.042) > 0.22) continue
          let ink = color ? hues[j] : j < 4 ? '#476058' : '#203737'
          line(c, x, y, x, y - d, ink, 0.8)
          for (let k = 0; k < 4; k++) {
            let v = y - d + k * d * 0.218,
              b = (k + 1) * d * 0.029
            poly(c, [x - b, v + d * 0.32, x, v, x + b, v + d * 0.32], ink)
          }
        }
      }
      texture(c, 0.28, w, h)
    })
  }
  let mono = print(false),
    art = print(true)
  return (c, f, x, y, only = -1, progress = 0) => {
    if (stacked) {
      c.drawImage(mono, 0, 0, W, H)
      c.drawImage(art, 0, H, W, height - H)
      return
    }
    let u = 0.5 - f * 0.426,
      edge = clamp(u + x * 0.013, 0.06, 0.94) * W,
      a = max(0, -f),
      b = max(0, f)
    if (only !== -1) {
      let dx = only ? 0.71 : 0.21,
        dy = 0.66
      at(c, W * dx, H * dy, 0, 1 + E(progress) * 1.23)
      c.drawImage(only ? art : mono, -W * dx, -H * dy, W, H)
      c.restore()
      if (!only) {
        let a = W * (0.19 + 0.86 * E(progress))
        line(c, a, 0, a, H, '#ff5425', 2)
        for (let i = 0; i < 44; i++)
          line(c, a - 5, (H * i) / 44, a + (i % 4 ? 6 : 17), (H * i) / 44, '#ff5425', 2)
      }
      return
    }
    c.drawImage(art, 0, 0, W, H)
    c.save()
    c.beginPath()
    c.rect(0, 0, edge, H)
    c.clip()
    c.drawImage(mono, 0, 0, W, H)
    let pos = clamp(0.28 + x * 0.172, 0.15, 0.42) * W,
      cy = H * (0.627 + y * 0.088)
    c.globalAlpha = a
    c.save()
    c.beginPath()
    c.arc(pos, cy, min(W, H) * 0.133, 0, TAU)
    c.clip()
    at(c, pos, cy, 0, 1.7)
    c.drawImage(mono, -pos, -cy, W, H)
    c.restore()
    c.restore()
    c.beginPath()
    c.arc(pos, cy, min(W, H) * 0.133, 0, TAU)
    c.strokeStyle = '#fb5429'
    c.lineWidth = 2
    c.stroke()
    line(c, 0, cy, W, cy, '#ff582b', 1.4)
    line(c, pos, H * 0.36, pos, H, '#ed542b', 1.5)
    let tag = clamp(H * 0.036, 23, 36)
    fill(c, '#f35022', pos + 18, cy - tag - 6, tag * 4.9, tag)
    label(
      c,
      'ELEV. ' + round(1600 - 260 * y) + ' m',
      pos + 25,
      cy - 6 - tag * 0.33,
      '500 ' + tag * 0.45 + 'px VMono',
      '#fff5e4',
    )
    c.restore()
    line(c, edge, 0, edge, H, '#1c2e29b0', 1.2)
    const sy = H * 0.454
    oval(c, edge, sy, 22, 22, ink)
    path(c, 'M' + (edge - 6) + ' ' + (sy - 6) + 'l-6 6 6 6m12 -12 6 6-6 6', null, cream, 1.6)
    if (b) {
      c.save()
      c.globalAlpha = b
      // The identical terrain is framed as a widescreen composition on the colour plate.
      const cx = W * clamp(0.68 + x * 0.15, 0.55, 0.81),
        hw = min(0.165 * W, 0.23 * H),
        hh = (hw * 9) / 16
      c.save()
      c.beginPath()
      c.rect(cx - hw, cy - hh, hw * 2, hh * 2)
      c.clip()
      at(c, cx, cy, 0, 1.65)
      c.drawImage(art, -cx, -cy, W, H)
      c.restore()
      for (const sign of [-1, 1]) {
        line(c, cx + (sign * hw) / 3, cy - hh, cx + (sign * hw) / 3, cy + hh, '#fff4d375')
        line(c, cx - hw, cy + (sign * hh) / 3, cx + hw, cy + (sign * hh) / 3, '#fff4d375')
      }
      c.restore()
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          let l = cx + hw * i,
            k = cy + hh * j
          line(c, l, k, l - i * 18, k, cream, 2)
          line(c, l, k, l, k - j * 18, cream, 2)
        }
      for (let j = 0; j < 3; j++) {
        let u = W * (0.58 + j * 0.1) + x * W * 0.035,
          h = H * (0.41 + 0.04 * sin(j * 5 + 2 * x) + 0.026 * y)
        path(c, 'M' + (u - 15) + ' ' + h + 'q8 -8 16 3q5 -12 17 -6', null, '#56293e', 2.7)
      }
      c.restore()
    }
  }
}
