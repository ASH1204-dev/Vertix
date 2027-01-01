/* global document */
// Focus — the original printed artwork, perspective projection and travelling total.
// All artwork is constant. User documents never enter this illustration.
let paperGrain
export function createPress(stage) {
  const $ = (s) => stage.querySelector(s),
    $$ = (s) => Array.from(stage.querySelectorAll(s))
  const set = $('.impressions'),
    land = $('.press-heading'),
    bottom = $('.press-footer')
  const clip = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n)),
    mix = (a, b, t) => a + (b - a) * t,
    seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
  const amount = [9600, 6400, 2640],
    names = ['Paper', 'Presswork', 'Binding'],
    sum = amount.reduce((a, b) => a + b),
    fmt = (n) => n.toLocaleString('en-US'),
    eu = (n) => '€' + fmt(n),
    ink = '#192d29',
    red = '#ae391f',
    cream = '#fff2d8'
  const T = (x, y, s, z, c = ink, f = 'sans', w = 500, anchor = 'start', ls = 0, attr = '') =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-family="' +
    { ser: 'VSer', sans: 'VSans', mono: 'VMono' }[f] +
    '" font-weight="' +
    w +
    '" font-size="' +
    z +
    '" text-anchor="' +
    anchor +
    '" fill="' +
    c +
    '" letter-spacing="' +
    ls +
    '" ' +
    attr +
    '>' +
    s +
    '</text>'
  const S = (s, w = 600, h = 488) =>
    '<svg viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    s +
    '</svg>'
  const R = (x, y, w, h, c = ink, extra = '') =>
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + c + '" ' + extra + '/>'
  const P = (d, c, extra = '') => '<path d="' + d + '" fill="' + c + '" ' + extra + '/>'
  const M = (x, y, s, z = 15, c = ink, a = 'start', more = '') => T(x, y, s, z, c, 'mono', 500, a, -0.3, more)
  function printer(x, y, z = 1) {
    return (
      '<g transform="translate(' +
      x +
      ' ' +
      y +
      ') scale(' +
      z +
      ')">' +
      seq(8, (i) => P('M' + i * 6 + ' 0v44l4-6V-6Z', ink)) +
      '</g>'
    )
  }
  function corners(x, y, w, h, c = red, l = 10) {
    return P(
      'M' +
        x +
        ' ' +
        (y + l) +
        'v-' +
        l +
        'h' +
        l +
        'M' +
        (x + w - l) +
        ' ' +
        y +
        'h' +
        l +
        'v' +
        l +
        'M' +
        (x + w) +
        ' ' +
        (y + h - l) +
        'v' +
        l +
        'h-' +
        l +
        'M' +
        (x + l) +
        ' ' +
        (y + h) +
        'h-' +
        l +
        'v-' +
        l,
      'none',
      'stroke="' + c + '" stroke-width="2.3"',
    )
  }
  function ruled(y) {
    return R(36, y, 528, 1, '#25322d57')
  }
  function invoice() {
    return S(
      printer(37, 39, 0.88) +
        T(88, 72, 'Forma Press', 40, ink, 'ser', 550, 'start', -1.9) +
        M(562, 60, 'FP–042', 19, ink, 'end') +
        R(36, 99, 528, 2) +
        T(36, 159, 'Invoice', 54, ink, 'ser', 460, 'start', -1.6) +
        M(564, 154, '14 APR 2026', 18, ink, 'end') +
        T(37, 191, 'Billed to   /   Studio Nori', 18) +
        ruled(218) +
        M(37, 246, 'Service') +
        M(342, 246, 'Qty', 15, ink, 'end') +
        M(445, 246, 'Rate', 15, ink, 'end') +
        M(564, 246, 'Amount', 15, ink, 'end') +
        seq(
          3,
          (i) =>
            ruled(259 + 39 * i) +
            T(37, 286 + 39 * i, names[i], 19) +
            M(342, 286 + 39 * i, ['1,200', '800', '1,200'][i], 18, ink, 'end') +
            M(445, 286 + 39 * i, ['8.00', '8.00', '2.20'][i], 18, ink, 'end') +
            M(564, 286 + 39 * i, fmt(amount[i]) + '.00', 18, ink, 'end'),
        ) +
        R(36, 381, 528, 2) +
        T(37, 440, 'Total due', 25) +
        T(562, 440, '€18,640.00', 41, ink, 'sans', 600, 'end', -1.65, 'class="printedSum"') +
        '<g class="sights">' +
        corners(448, 31, 125, 43) +
        corners(421, 123, 152, 44) +
        corners(335, 396, 242, 62) +
        R(339, 400, 233, 53, '#ebaf3a42') +
        '</g>',
    )
  }
  function receipt() {
    return S(
      T(38, 62, 'Cost breakdown', 28, ink, 'sans', 560, 'start', -1.1) +
        M(558, 61, 'FP–042', 17, ink, 'end') +
        R(38, 86, 523, 1.6) +
        M(40, 128, 'Invoice total', 18) +
        corners(37, 148, 396, 113, red, 15) +
        T(52, 241, eu(sum), 104, ink, 'ser', 460, 'start', -4.6, 'class="mainSum"') +
        M(560, 242, 'EUR', 19, ink, 'end') +
        seq(
          3,
          (i) =>
            '<g class="share">' +
            T(40, 325 + 52 * i, names[i], 21) +
            R(183, 311 + 52 * i, 237, 13, '#2236321d') +
            R(183, 311 + 52 * i, (237 * amount[i]) / amount[0], 13, [ink, '#577160', red][i], 'class="bar"') +
            M(559, 325 + 52 * i, eu(amount[i]), 21, ink, 'end') +
            '</g>',
        ),
    )
  }
  function fan(cx, cy, r) {
    let a = -1.32
    return seq(3, (i) => {
      let ds = (amount[i] / sum) * 2 * Math.PI,
        start = a
      a += ds
      let radius = r * [1, 0.84, 0.66][i],
        color = [ink, cream, '#702c20'][i],
        p = (z, t) => (cx + z * Math.cos(t)).toFixed(2) + ' ' + (cy + z * Math.sin(t)).toFixed(2),
        count = Math.ceil(ds * 36)
      return (
        '<g class="sector">' +
        P(
          'M' +
            p(radius * 0.28, start) +
            ' L' +
            p(radius, start) +
            ' A' +
            radius +
            ' ' +
            radius +
            ' 0 ' +
            (ds > Math.PI ? 1 : 0) +
            ' 1 ' +
            p(radius, a) +
            ' L' +
            p(radius * 0.28, a) +
            ' A' +
            radius * 0.28 +
            ' ' +
            radius * 0.28 +
            ' 0 ' +
            (ds > Math.PI ? 1 : 0) +
            ' 0 ' +
            p(radius * 0.28, start),
          color,
        ) +
        seq(count, (j) =>
          P(
            'M' +
              p(radius * 0.29, start + (ds * j) / count) +
              ' L' +
              p(radius * (0.67 + (0.27 * j) / count), start + (ds * j) / count),
            'none',
            'stroke="#df5938" stroke-width="' + (0.6 + (1.16 * j) / count) + '"',
          ),
        ) +
        '</g>'
      )
    })
  }
  function poster() {
    return S(
      M(36, 53, 'FORMA PRESS', 16) +
        M(564, 53, '2026', 16, ink, 'end') +
        R(36, 76, 528, 2) +
        fan(409, 281, 180) +
        T(30, 168, 'Cost of', 80, ink, 'ser', 480, 'start', -4) +
        T(30, 245, 'print', 91, ink, 'ser', 460, 'start', -4, 'font-style="italic"') +
        seq(
          3,
          (i) =>
            R(38, 338 + 28 * i, 12, 12, [ink, cream, '#702c20'][i]) +
            T(61, 350 + 28 * i, names[i], 18) +
            M(205, 350 + 28 * i, ((100 * amount[i]) / sum).toFixed(1) + '%', 16, ink, 'end'),
        ) +
        M(36, 456, eu(sum) + '   /   Edition 042', 16),
    )
  }
  function texture() {
    if (paperGrain){stage.style.setProperty('--grain',paperGrain);return}
    let c = document.createElement('canvas')
    c.width = c.height = 220
    let x = c.getContext('2d'),
      p = x.createImageData(220, 220),
      seed = 850,
      r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < p.data.length; i += 4) {
      let v = 255 * r()
      p.data[i] = v * 0.91
      p.data[i + 1] = v * 0.85
      p.data[i + 2] = v * 0.78
      p.data[i + 3] = 255
    }
    x.putImageData(p, 0, 0)
    for (let i = 0; i < 550; i++) {
      x.strokeStyle = r() > 0.5 ? '#e1d8b4a9' : '#23271994'
      x.beginPath()
      let u = r() * 220,
        v = r() * 220
      x.moveTo(u, v)
      x.lineTo(u + r() * 10 - 5, v + r() * 5 - 2)
      x.stroke()
    }
    paperGrain='url(' + c.toDataURL() + ')'
    stage.style.setProperty('--grain',paperGrain)
  }
  texture()
  const roles = ['document', 'summary', 'poster']
  set.innerHTML = [invoice(), receipt(), poster()]
    .map((html, i) => '<div class="leaf ' + roles[i] + '">' + html + '<div class="light"></div></div>')
    .join('')
  let leaves = $$('.leaf'),
    sights = $('.sights'),
    bars = $$('.bar'),
    sectors = $$('.sector'),
    sumText = $('.mainSum'),
    ui = [land, bottom]
  const valueFilm = document.createElement('div'),
    printed = $('.printedSum')
  valueFilm.id = 'transfer'
  set.append(valueFilm)
  valueFilm.innerHTML = S(
    T(562, 440, '€18,640.00', 41, ink, 'sans', 600, 'end', -1.65) +
      T(52, 241, eu(sum), 104, ink, 'ser', 460, 'start', -4.6),
  )
  let inkTransfer = [...valueFilm.querySelectorAll('text')]
  function carry(t, from, to) {
    let f = r(t, 0.285, 0.467),
      u = r(t, 0.368, 0.394)
    let w = (600 * (from[2] - from[0])) / 600,
      v = to[2] - to[0]
    let startX = from[0] + (w * 448) / 600,
      startY = from[1] + (w * 422) / 600
    let endX = to[0] + (v * 229) / 600,
      endY = to[1] + (v * 202) / 600
    let active = t >= 0.285 && t < 0.467
    valueFilm.style.display = active ? 'block' : 'none'
    printed.style.opacity = t < 0.285 || t > 0.56 ? 1 : 0
    sumText.style.opacity = t >= 0.467 ? 1 : 0
    if (!active) return
    let x = mix(startX, endX, f),
      y = mix(startY, endY, f) - Math.sin(f * Math.PI) * H * 0.072
    let size = mix(w / 600, (1.75 * v) / 600, f)
    inkTransfer[0].style.opacity = clip(1 - u * 2)
    inkTransfer[1].style.opacity = clip(2 * u - 1)
    valueFilm.style.transform = 'translate(' + x + 'px,' + y + 'px) rotate(' + -2 * (1 - f) + 'deg)'
    inkTransfer[0].style.transform = 'scale(' + size + ') translate(-448px,-422px)'
    inkTransfer[1].style.transform =
      'scale(' + mix((0.58 * w) / 600, v / 600, f) + ') translate(-229px,-202px)'
  }
  let W, H, whole, arrive
  const ease = (t) => t * t * (3 - 2 * t),
    r = (t, a, b) => ease(clip((t - a) / (b - a)))
  const tween = (x, y, t) => x.map((v, i) => mix(v, y[i], t))
  function view(cx, cy, w, px = 300, py = 244, angle = 0) {
    let s = w / 600,
      a = (angle * Math.PI) / 180,
      c = Math.cos(a),
      z = Math.sin(a)
    return [
      [0, 0],
      [600, 0],
      [600, 488],
      [0, 488],
    ].flatMap(([x, y]) => [cx + s * ((x - px) * c - (y - py) * z), cy + s * ((x - px) * z + (y - py) * c)])
  }
  function project(q) {
    let [x, y, a, b, c, d, e, f] = q,
      dx1 = a - c,
      dx2 = e - c,
      dx3 = x - a + c - e,
      dy1 = b - d,
      dy2 = f - d,
      dy3 = y - b + d - f,
      det = dx1 * dy2 - dx2 * dy1
    let p = (dx3 * dy2 - dy3 * dx2) / det,
      k = (dx1 * dy3 - dy1 * dx3) / det
    return (
      'matrix3d(' +
      [
        (a - x + p * a) / 600,
        (b - y + p * b) / 600,
        0,
        p / 600,
        (e - x + k * e) / 488,
        (f - y + k * f) / 488,
        0,
        k / 488,
        0,
        0,
        1,
        0,
        x,
        y,
        0,
        1,
      ].join(',') +
      ')'
    )
  }
  // Rasterize SVG print at projected resolution before the camera transform.
  // A fixed 600px composited layer blurs the invoice on its macro shot.
  const density = [1,1,1]
  function place(i, q, opacity = 1, layer = 2) {
    let s = leaves[i].style
    if (opacity > 0) s.transform = project(q) + ' scale(' + 1 / density[i] + ')'
    s.opacity = opacity
    s.zIndex = layer
  }
  function fold(width, height, offX, offY) {
    let xs = [-1.47, -0.49, 0.49, 1.47],
      ys = [-0.481, -0.345, -0.485, -0.354],
      list = []
    for (let i = 0; i < 3; i++) {
      let u = offX + xs[i] * width,
        v = offX + xs[i + 1] * width,
        t = offY + ys[i] * height,
        b = offY + ys[i + 1] * height
      list.push([u, t, v + 0.6, b, v + 0.6, b + 0.812 * height, u, t + 0.812 * height])
    }
    return list
  }
  function layout() {
    W = stage.clientWidth
    H = stage.clientHeight
    whole = Math.max(W, H * 1.24)
    const dpr = globalThis.devicePixelRatio || 1
    leaves.forEach((node,i) => {
      const maxWidth = i ? Math.min(H*1.5,W*1.32) : W*2.47
      const limit = i ? 1800 : 3300
      const factor = Math.max(1, Math.min(Math.ceil(maxWidth/150)/4,limit/(600*dpr)))
      density[i] = factor
      node.style.width = 600*factor+'px'
      node.style.height = 488*factor+'px'
    })
    let last = land.offsetTop + land.offsetHeight,
      cy = (last + H * 0.91) * 0.5 + H * 0.022
    let unit = Math.max(1, Math.min(W * 0.293, (H * 0.914 - last) * 0.912))
    arrive = fold(unit, unit, W * 0.5, cy)
    if (H <= 540 && W > H) {
      const size = Math.min(W * .172, Math.max(1, (H - last - 40) * 1.05))
      arrive = fold(size, size, W * .5, (last + H - 40) / 2)
    } else if (W <= 710) {
      let w = Math.max(1, Math.min(W * 0.52, (H - 69 - last) * 0.85)),
        y = (last + H - 66) / 2
      arrive = [
        view(W * 0.324, y - 24, w, 300, 244, -11),
        view(W * 0.497, y + 18, w),
        view(W * 0.676, y - 23, w, 300, 244, 12),
      ]
    } else if (W / H < 1.23) arrive = fold(unit, unit * 1.06, W * 0.5, (last + H * 0.92) * 0.5)
  }
  function frame(ms) {
    const t = clip(ms / 6750),
      X = W * 0.5,
      Y = H * 0.5,
      wide = whole * 1.07
    let q = [view(X, Y, wide), view(X, Y, wide), view(X, Y, wide)],
      op = [1, 1, 1],
      layers = [3, 4, 5],
      close,
      eyes,
      growth,
      rad

    // A printed total is the camera anchor. Pull back to its parent line before transferring it.
    let a = r(t, 0.02, 0.265),
      z = r(t, 0.303, 0.449),
      h = r(t, 0.55, 0.709),
      k = r(t, 0.717, 1)
    close = k
    let w0 = Math.min(W * 0.94, H*1.1, Math.max(W * 0.72, H * 1.02)),
      w1 = Math.min(W * 0.94,H*1.07, Math.max(W * 0.63, H * 0.95))
    let macro = view(
      X,
      Y,
      Math.min(W * 2.47, whole * 2.42) * (1 - 0.17 * r(t, 0, 0.18)),
      464,
      422,
      -9 + 3 * a,
    )
    let doc = view(X, Y, w0, 300, 251, -2),
      mid = view(X, Y, w1, 300, 244, 0),
      art = view(X, Y, w1, 300, 244, 0)
    let half = tween(macro, doc, a)
    carry(t, doc, mid)
    q[0] = tween(
      half,
      half.map((v, j) => v - (j % 2 ? H * 0.08 : W * 0.43)),
      z,
    )
    q[1] = tween(view(X + w0 * 0.246, Y + w0 * 0.284, 1.49 * w1, 229, 202, -2), mid, z)
    q[2] = tween(view(X, Y, w1 * 1.28, 240, 244, 4), art, h)
    op[0] = 1 - r(t, 0.39, 0.457) + r(t, 0.594, 0.666)
    op[1] = r(t, 0.312, 0.373)
    op[2] = r(t, 0.56, 0.593)
    leaves[1].style.clipPath =
      'inset(' + (1 - z) * 40 + '% ' + (1 - z) * 28 + '% ' + (1 - z) * 46 + '% ' + (1 - z) * 8 + '%)'
    leaves[2].style.clipPath = h === 1 ? 'none' : 'circle(' + h * 89 + '% at 68.1667% 57.6%)'
    eyes = r(t, 0.07, 0.195) * (1 - r(t, 0.32, 0.45))
    growth = r(t, 0.376, 0.53)
    rad = r(t, 0.554, 0.734)
    // Pull the two preceding prints out from behind the completed artwork.
    if (t > 0.457) q[0] = view(X, Y, w1 * 0.966)
    if (t > 0.54) q[1] = view(X, Y, w1 * (1 - 0.015 * r(t, 0.54, 0.71)))
    q = q.map((v, i) => tween(v, arrive[i], r(t, 0.717 + i * 0.009, 0.978 + i * 0.009)))
    for (let i = 0; i < 3; i++) place(i, q[i], op[i], layers[i])
    sights.style.opacity = eyes * (1 - close)
    bars.forEach((b, i) => (b.style.transform = 'scaleX(' + clip(growth * 1.34 - 0.17 * i) + ')'))
    sectors.forEach(
      (s, i) =>
        (s.style.transform =
          'rotate(' + (i + 1) * -32 * (1 - rad) + 'deg) scale(' + clip(rad * 1.28 - 0.14 * i) + ')'),
    )
    ui.forEach((e, i) => {
      let n = clip(close * 1.53 - [0, 0.53][i])
      e.style.opacity = n
      e.style.transform = 'translateY(' + (1 - n) * 36 + 'px)'
      e.style.clipPath = 'inset(0 0 ' + (1 - n) * 100 + '% 0)'
    })
  }
  return { layout, frame }
}
