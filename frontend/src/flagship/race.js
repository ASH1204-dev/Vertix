/* global document, Path2D, OffscreenCanvas */
// Original Breakaway track projection, jerseys and overhead drawings, separated into articulated layers.
export function createRace() {
  let g
  const { PI, sin, cos, abs, round, min, max } = Math,
    turn = 2 * PI
  const clamp = (n, a = 0, b = 1) => max(a, min(b, n)),
    lerp = (a, b, t) => a + (b - a) * t,
    inv = (v, a, b) => clamp((v - a) / (b - a))
  function ease(t, a = 0, b = 1) {
    let k = inv(t, a, b)
    return k * k * k * (10 + k * (6 * k - 15))
  }

  const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
  function random(s = 3) {
    return () => (s = (s * 16807) % 2147483647) / 2147483647
  }
  function layer(w, h, fn) {
    let can =
      typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : document.createElement('canvas')
    can.width = w
    can.height = h
    let prev = g
    g = can.getContext('2d')
    fn(g)
    g = prev
    return can.transferToImageBitmap?.() ?? can
  }
  function place(x, y, fn, z = 1, a = 0) {
    g.save()
    g.translate(x, y)
    g.rotate(a)
    g.scale(z, z)
    fn()
    g.restore()
  }
  function alpha(k, fn) {
    if (k <= 0) return
    g.save()
    g.globalAlpha *= clamp(k)
    fn()
    g.restore()
  }
  function mask(x, y, w, h, fn) {
    if (w <= 0 || h <= 0) return
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    fn()
    g.restore()
  }
  function paint(c) {
    g.fillStyle = c
    g.fill()
  }
  function rect(x, y, w, h, c) {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  function path(d, c, b, width = 1) {
    let p = new Path2D(d)
    if (c) {
      g.fillStyle = c
      g.fill(p)
    }
    if (b) {
      g.lineWidth = width
      g.strokeStyle = b
      g.stroke(p)
    }
  }
  function line(x, y, X, Y, c, w = 1) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(X, Y)
    stroke(c, w)
  }
  function stroke(c, w) {
    g.strokeStyle = c
    g.lineWidth = w
    g.stroke()
  }

  function grad(x, y, X, Y, ...stops) {
    return color(g.createLinearGradient(x, y, X, Y), stops)
  }
  function radial(x, y, r, ...stops) {
    return color(g.createRadialGradient(x, y, 0, x, y, r), stops)
  }
  function color(gr, stops) {
    stops.forEach((s, i) =>
      Array.isArray(s) ? gr.addColorStop(...s) : gr.addColorStop(i / (stops.length - 1), s),
    )
    return gr
  }
  function text(s, x, y, z, c, f = 'VSans', wt = 500, track = 0, align = 'left', limit = 3000) {
    g.font = (f === 'i' ? 'italic ' : '') + wt + ' ' + z + 'px ' + (f === 'i' ? 'VSer' : f)
    g.letterSpacing = track + 'px'
    g.textAlign = align
    g.fillStyle = c
    g.fillText(s, x, y, limit)
  }
  function mono(s, x, y, z, c, align = 'left') {
    text(s, x, y, z, c, 'VMono', 500, -z * 0.02, align)
  }
  function fit(s, x, y, w, h, c, weight = 800, f = 'VSans', space = -7) {
    g.save()
    g.font = weight + ' 200px ' + f
    g.textAlign = 'left'
    g.letterSpacing = space + 'px'
    let m = g.measureText(s)
    g.translate(x, y)
    g.scale(
      w / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight),
      h / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent),
    )
    g.fillStyle = c
    g.fillText(s, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent)
    g.restore()
  }
  let grain
  function noise(a = 0.05) {
    if (!grain) {
      let rnd = random(435)
      grain = g.createPattern(
        layer(260, 260, (gg) => {
          let d = gg.createImageData(260, 260)
          for (let i = 0; i < d.data.length; i += 4) {
            let k = rnd() * 255
            d.data[i] = d.data[i + 1] = d.data[i + 2] = k
            d.data[i + 3] = 255
          }
          gg.putImageData(d, 0, 0)
        }),
        'repeat',
      )
    }
    alpha(a, () => rect(0, 0, 1600, 900, grain))
  }

  function shade(hex1, hex2, t) {
    let a = parseInt(hex1.slice(1), 16),
      b = parseInt(hex2.slice(1), 16)
    return 'rgb(' + [16, 8, 0].map((s) => round(lerp((a >> s) & 255, (b >> s) & 255, t))).join(',') + ')'
  }

  const coal = '#0b221c'
  const jersey = ['#f1b340', '#4bb4c5', '#ff6737', '#f1e5c1', '#dc8192']
  const surname = ['Neri', 'Mori', 'Diaz', 'Park', 'Van Dijk'],
    rank = [4, 2, 1, 3, 5],
    lags = [0.24, 0.08, 0, 0.12, 0.32],
    nums = ['17', '08', '24', '06', '52']

  let surface,
    plates = [],
    checker
  const bone = '#f6ecd2',
    orange = '#ff7548',
    fade = '#b8c9b9'
  function pavement() {
    rect(0, 0, 1600, 900, grad(0, 100, 1550, 830, '#0e473a', '#27775a', '#237153', '#0b473c'))
    let r = random(277)
    for (let j = 0; j < 15500; j++) {
      let x = r() * 1600,
        y = r() * 900
      line(x, y, x + 16 * r(), y - 7 * r(), r() > 0.49 ? '#d9f9b71a' : '#03122323', r() * 1.6)
    }
    rect(0, 0, 1600, 900, radial(900, 410, 1050, '#88b97a25', '#0f493002', '#0c261db8'))
    noise(0.146)
  }
  function oval(x, y, a, b, c, t = 0) {
    g.beginPath()
    g.ellipse(x, y, a, b, t, 0, turn)
    paint(c)
  }
  function bike(i, part) {
    let kit = jersey[i],
      ink = '#111c20',
      skin = ['#d49a71', '#905442', '#bc7552', '#e8a878', '#683c2c'][i],
      white = '#fff5d6'
    let chrome = grad(0, -5, 0, 5, '#151720', '#afb4a8', '#0c0d10')
    if (part === 0) {
      // Wheels, frame, drivetrain and bars as seen directly from above.
      for (let x of [-82, 80]) {
        oval(x, 0, 50, 4.3, '#111713')
        line(x - 48, -1.3, x + 48, -1.3, '#97a59d', 1.1)
        line(x, 0, x, 8, ink, 3)
      }
      for (let a of [-1, 1]) {
        line(-82, 0, -44, 11 * a, ink, 4)
        line(-44, 11 * a, -2, 0, kit, 4.5)
        line(76, 0, 46, 4 * a, chrome, 5)
        line(51, 0, 54, 36 * a, ink, 6.8)
        line(50, 36 * a, 31, 39 * a, ink, 6.8)
        line(55, 26 * a, 55, 34 * a, white, 2)
      }
      line(-50, 0, 62, 0, chrome, 9)
      oval(-45, 0, 22, 10, ink)
      line(-81, 7, -11, 13, '#d2ae72', 1.6)
      line(-81, 8, -11, 17, '#393832', 1.1)
      for (let j = 0; j < 8; j++) line(51, 8 + j * 3, 53, 10 + j * 3, '#fffbdaaa', 0.9)
      for (let x of [-82, 80]) {
        line(x - 36, -3, x + 36, -3, '#ffecc5a8', 0.82)
        line(x - 37, 2.8, x + 37, 2.8, '#6d5142', 1)
        oval(x, 0, 4, 4, chrome)
      }
      return
    }
    if (part === 1) {
      for (let a of [-1, 1]) {
        line(9, 17 * a, 22, 35 * a, ink, 16)
        line(19, 32 * a, 48, 37 * a, skin, 11)
        oval(47, 37 * a, 9, 7, ink)
        line(47, 33 * a, 54, 36 * a, white, 3)
      }
      path('M-58-12 Q-65 0-58 12L-39 23-8 17-8-17-39-23Z', ink)
      path('M-43-18Q-13-14 11-30Q23-23 25-16L21 14Q23 22 11 30Q-13 14-43 18Q-52 0-43-18Z', kit)
      path(
        'M-43-18Q-13-14 11-30Q23-23 25-16L21 14Q23 22 11 30Q-13 14-43 18Q-52 0-43-18Z',
        grad(0, -27, 0, 27, '#ffffff84', '#fcffff13', '#00051068'),
      )
      for (let x of [-36, -30]) line(x, -17, x, 17, i === 3 ? coal : white, 2.8)
      path('M-17 -16 L-3 -20 -5 19 -17 16Z', i === 3 ? coal : white)
      line(-14, -16, -14, 16, kit, 1.8)
      path('M-42 -11 Q-21 -7 8 -22 M-37 17 Q-9 9 8 18', null, '#ffecc552', 1.5)
      path('M-30 -8L-4 -7 -4 9 -30 9Z', '#ede7c9')
      place(-17, 0, () => text(nums[i], 0, 5, 13, ink, 'VSans', 850, -0.75, 'center'), 1, PI / 2)
      for (let x of [-28, -6]) for (let y of [-6, 7]) oval(x, y, 1, 1, '#6b6454')
      return
    }
    oval(27, 0, 16, 15, skin)
    oval(34, 0, 14, 13, ink)
    oval(28, -1, 21, 14, grad(25, -16, 25, 14, white, i === 2 ? '#f4efdf' : kit, ink))
    for (let y of [-7, -3, 4, 8]) oval(27, y, 13, 1.15, '#102125bd', -0.035 * y)
    line(24, -1, 43, -1, white, 2.3)
  }

  function prep() {
    surface = layer(1600, 900, pavement)
    checker = layer(80, 1880, () => {
      rect(0, 0, 80, 1880, bone)
      for (let j = 0; j < 118; j++)
        for (let k = 0; k < 4; k++) if ((j + k) % 2 === 0) rect(8 + k * 16, j * 16, 16, 16, '#0f2923')
    })
    for (let i = 0; i < 5; i++) {
      let layers = range(3, (j) => layer(684, 264, () => place(342, 132, () => bike(i, j), 2.5)))
      layers.push(
        layer(684, 264, () => {
          for (let b of layers) g.drawImage(b, 0, 0)
          g.globalCompositeOperation = 'source-in'
          rect(0, 0, 684, 264, '#041a17')
        }),
      )
      plates.push(layers)
    }
  }
  function point(s, y, k) {
    let r = 1480 / (k + 0.0001),
      a = s / r
    return [(r - y) * sin(a), r - (r - y) * cos(a)]
  }
  function lane(l, r, c, bend) {
    // The same concentric arcs as point(), without allocating sampled polygons per stripe.
    if (bend < 0.0005) return rect(-1850, l, 3750, r - l, c)
    const radius = 1480 / (bend + 0.0001)
    const start = -PI / 2 - 1850 / radius,
      end = -PI / 2 + 1900 / radius
    g.beginPath()
    g.arc(0, radius, radius - l, start, end)
    // The infield can extend just beyond the centre of the tightest turn.
    g.arc(0, radius, max(0.01, radius - r), end, start, true)
    g.closePath()
    g.fillStyle = c
    g.fill()
  }
  function printAt(x, y, angle, c, stretch = 1, z = 1) {
    place(
      x,
      y,
      () => {
        g.scale(stretch, 1)
        fit(c, -46, -38, 92, 76, '#f8edd08b', 800)
      },
      z,
      angle,
    )
  }

  function rider(i, x, y, a, z, phase, bank) {
    const [frame, body, helmet, shadow] = plates[i]
    const sway = sin(phase) * 2.88
    place(
      x,
      y,
      () => {
        // Cast shadow stays down-track as the rider tips into the bend.
        const dx = -21 - 24 * bank,
          dy = 32 + 12 * bank
        alpha(0.11, () => g.drawImage(shadow, -136 + dx * 1.17, -53 + dy * 1.17, 273.6, 105.6))
        alpha(0.38, () => g.drawImage(shadow, -136 + dx, -53 + dy, 273.6, 105.6))
        alpha(0.46, () => g.drawImage(shadow, -139, -47, 273.6, 105.6))
        g.drawImage(frame, -136.8, -52.8, 273.6, 105.6)
        g.lineCap = 'round'
        for (let side of [-1, 1]) {
          const k = side * cos(phase),
            p = -13 + 26 * k,
            knee = -10 + 21 * k,
            off = side * (19 + 4 * sin(phase))
          let skin = ['#c88458', '#915644', '#ac6245', '#d7976d', '#6c3e2b'][i]
          line(-13, 2 * side, p, 18 * side, '#111d20', 4)
          line(p - 9, 18 * side, knee + 5, off, skin, 14)
          oval(p - 4, 19 * side, 18, 8, bone, side * 0.17)
          line(p - 7, 15 * side, p - 9, 25 * side, coal, 3.4)
          line(-44, 13 * side, knee, off, '#142124', 20)
          line(knee - 8, off - 5, knee, off - 4, jersey[i], 4)
          line(-44, 16 * side - 3, knee - 8, off - 6, '#66918b51', 2)
        }
        place(
          0,
          sway,
          () => {
            g.drawImage(body, -136.8, -52.8, 273.6, 105.6)
            place(
              -2 * cos(phase * 2),
              1.3 * sin(phase),
              () => g.drawImage(helmet, -136.8, -52.8, 273.6, 105.6),
              1,
              0.053 * sin(phase),
            )
          },
          1,
          -0.02 * sin(phase),
        )
      },
      z,
      a,
    )
  }
  function ground(t, run, bend, off) {
    let a = bend
    lane(-3600, -461, '#102c26', a)
    lane(451, 3600, '#bab96f', a)
    lane(-475, -449, '#f0e1ac', a)
    lane(-449, -434, '#d34e28', a)
    lane(-434, -431, '#652e19', a)
    lane(433, 457, '#f3e5ba', a)
    lane(457, 468, '#17362d', a)
    lane(477, 482, '#e9d9a4', a)
    for (let j = 0; j < 6; j++) {
      let y = (j - 2.5) * lerp(170, 110, off)
      lane(y - 1.15, y + 1.15, '#f0edd09e', a)
      if (j < 5) {
        lane(y + 91, y + 92, '#14251342', a)
        lane(y + 82, y + 84, '#14251333', a)
      }
      for (let n = -4; n <= 11; n++) {
        let u = run - n * 406
        if (abs(u) > 1780) continue
        place(
          ...point(u, y, a),
          () => {
            line(-12, 0, 12, 0, bone, 4)
            line(0, -7, 0, 7, bone, 2)
            for (let j = 1; j < 4; j++) line(-j * 101.5, -3, -j * 101.5, 3, '#fff5c891', 1.7)
            if (j === 0 || j === 5) {
              let s = j === 0 ? -1 : 1
              for (let k = 0; k < 6; k++)
                line(k * 19, 54 * s, 9 + k * 19, 70 * s, j === 0 ? '#f8c97c88' : '#7d662666', 5)
            }
          },
          1,
          (u * a) / 1480,
        )
      }
    }
    for (let i = 0; i < 5; i++) {
      let y = (i - 2) * 170,
        mark = run - 1990
      printAt(...point(mark, y, a), (mark * a) / 1480, '0' + (i + 1), 0.78, 0.91)
    }
  }

  function draw(c, t, targets) {
    const { width: W, height: H } = c.canvas
    g = c
    if (!surface) prep()

    // Ease a portrait close-up back to the chart's exact 1600-unit grid.
    const portrait = clamp((1.24 - W / H) * 0.66)
    const typeBoost = clamp((0.95 - W / H) * 2)
    const scale = min(W / 1600, H / 900) * (1 + portrait * (1 - ease(t, 2.42, 3.74))),
      sw = W / scale,
      sh = H / scale,
      left = 800 - sw / 2,
      right = 800 + sw / 2,
      top = 450 - sh / 2
    const open = ease(t, 1.11, 2.98),
      bank = 1 - open,
      graph = ease(t, 2.9, 3.83)
    const theta = -0.6 * bank,
      zoom = 1.21 - 0.4 * open - 0.215 * graph + 0.043 * sin(PI * inv(t, 0, 1.9))
    const speed = 776,
      u = inv(t, 2.47, 3.23),
      clock = min(t, 2.47) + 0.76 * (u - (u * u) / 2)
    const run = (2.85 - clock) * speed
    const xp = lerp(916, 1077, open) + graph * 126 - portrait * 98 * (1 - graph),
      yp = lerp(450, 484, open) + graph * 24

    c.save()
    g.translate(W * 0.5, H * 0.5)
    g.scale(scale, scale)
    g.translate(-800, -450)
    if (graph < 1) {
      alpha(1 - graph, () => g.drawImage(surface, left, top, sw, sh))
      alpha(1 - graph, () => place(xp, yp, () => ground(t, run, bank, graph, zoom), 1, theta))
      if (run < 1350) {
        let finish = run + 130 * zoom,
          slim = ease(t, 3.17, 3.64)
        alpha(1 - slim, () =>
          place(
            xp,
            yp,
            () =>
              place(
                ...point(finish, 0, bank),
                () => {
                  g.scale(1 - 0.94 * slim, 1 - 0.38 * graph)
                  g.drawImage(checker, 0, -470, 40, 940)
                  for (let x of [-5, 45]) line(x, -470, x, 470, '#f0e1ac', 2)
                },
                1,
                (finish * bank) / 1480,
              ),
            1,
            theta,
          ),
        )
      }
      alpha(ease(t, 1.86, 2.56) * (1 - graph), () =>
        rect(left, top, sw, 167, grad(0, top, 0, top + 167, '#092620dc', '#0c3029a6', '#0c302900')),
      )
    }
    alpha(1 - ease(t, 0.94, 1.84), () => {
      let x = max(68, left + 64)
      g.save()
      g.translate(0, portrait * (top - 225))
      mono('FINAL SPRINT', x, 151, 18 + 20 * portrait, bone)
      let dist = Math.ceil(max(0, run / 69.5))
      text(dist + ' m', x - 4, 250, 91, bone, 'VSans', 660, -3.6)
      g.restore()
    })
    // Ease the photograph into a live table, retaining every wheel as its bar endpoint.
    if (graph > 0) {
      let title = ease(t, 3.18, 3.78),
        leave = ease(t, 4.45, 5.06)
      mask(50, 105 - 230 * portrait, 1260, 118, () => {
        let y = 193 - 230 * portrait + 134 * (1 - title) - 131 * leave
        text('A finish in', 67, y, 82, bone, 'VSans', 625, -3.55)
        text('fractions', 418, y + 1, 92, bone, 'i', 420, -3.5)
      })
      alpha(title * (1 - leave), () => {
        mono('GAP AT THE LINE', 1532, 190 - 230 * portrait, 21 + typeBoost * 20, fade, 'right')
        line(70, 226 - 230 * portrait, 1530, 226 - 230 * portrait, bone, 1.5)
        mono('ILLUSTRATIVE RACE', 1528, 855 + 280 * portrait, 16 + typeBoost * 22, fade, 'right')
        text('Five riders within 0.32 seconds.', 70, 855 + 280 * portrait, 26 + typeBoost * 20, bone, 'VSans', 440, -0.6)
      })
    }
    for (let i = 0; i < 5; i++) {
      let lag = lags[i],
        color = jersey[i],
        row = 508 + (i - 2) * (110 + 120 * portrait)
      const surge = bank * ([-109, -63, 61, 150, 203][i] + sin(t * 3.72 + i * 4) * 31 + 13 * sin(6.4 * t + i))
      let long = surge - lag * (speed + 485 * graph)
      let [xx, yy] = point(long, (i - 2) * lerp(170, 110, graph) + bank * 5 * sin(t * 3 + i * 1.9), bank)
      let a = (long * bank) / 1480 + theta
      let x = xp + xx * cos(theta) - yy * sin(theta),
        y = yp + xx * sin(theta) + yy * cos(theta) + graph * (i - 2) * 120 * portrait
      let intro = ease(t, 3.2 + lag * 0.51, 3.76 + lag * 0.51)
      let release = 4.42 + lag * 0.49
      let out = inv(t, release, release + 0.95)
      let straighten = ease(t, 4.63 + lag * 0.4, 5.39 + lag * 0.58)
      let [edge, goal, length] = targets.lines[i],
        end = edge + length
      let pull = ease(t, 4.48 + lag * 0.5, 5.5 + lag * 0.39),
        launch = out * out * (1.42 - 0.42 * out)
      let departure = 1 - ease(t, release - 0.01, release + 0.44)
      if (intro > 0)
        alpha(intro * departure, () => {
          let left = 70 - (1 - departure) * 122
          mono('0' + rank[i], left, row + 10, 22 + typeBoost * 18, color)
          text(surname[i], left + 62 + typeBoost * 18, row + 11 + 3 * typeBoost, 33 + 20 * typeBoost + 17 * portrait, bone, 'VSans', 545, -1)
          mono(
            lag ? '+' + lag.toFixed(2) + ' s' : 'Winner',
            1530 + 70 * (1 - departure),
            row + 10 + 4 * typeBoost,
            27 + 26 * typeBoost,
            i === 2 ? '#ff9369' : bone,
            'right',
          )
          line(70, row + 55 + 60 * portrait, 1530, row + 55 + 60 * portrait, '#f1ebc941', 1)
        })
      let topY = y
      if (t > 4.35) {
        x += launch * (right + 210 - x) - 8 * sin(out * PI * 2) * (1 - out)
        y = lerp(y, goal, straighten)
        a += sin(straighten * PI) * clamp((goal - topY) / 445, -0.17, 0.17)
      }
      let v = 1 - ease(t, 5.45 + lag * 0.44, 5.88 + lag * 0.5)
      let w = lerp(23, 1.4, pull),
        front = x - 54 * zoom
      if (graph < 0.99) {
        alpha(0.37 * (1 - graph), () =>
          place(
            x,
            y,
            () => {
              rect(-398, -18, 341, 36, grad(-398, 0, -61, 0, color + '00', color + '46', color + 'b0'))
              line(-220, -13, -70, -13, color + '76', 1.6)
            },
            1,
            a,
          ),
        )
      }
      if (graph > 0 && v > 0) {
        let start = lerp(lerp(front - 190, 320 + 145 * typeBoost, graph), edge, pull)
        let head = min(front, end)
        let target = i < 2 ? bone : i === 4 ? orange : '#879b8e'
        let lineColor = shade(color, target, pull)
        alpha(graph * v, () => {
          rect(start, y - w / 2, max(0.01, head - start), w, lineColor)
          if (head > start + 20 && w > 4) rect(start, y - w / 2, head - start, 1.8, '#fff6d048')
        })
      }
      if (x < right + 162) {
        const phase = clock * (11.1 + 0.29 * i) + i * 1.8 + launch * 7
        rider(i, x, y, a, zoom, phase, bank)
      }
    }
    // Top and bottom lanes open into the ivory document surface. The fifth broadens into the action.
    let upload = targets.paper,
      btn = targets.btn
    let bloom = ease(t, 5.27, 5.5)
    if (bloom > 0 && t < 5.84)
      alpha(1 - ease(t, 5.59, 5.84), () => {
        const h = upload.h * 0.5 * bloom
        rect(upload.x, upload.y, upload.w, h, bone)
        rect(upload.x, upload.y + upload.h - h, upload.w, h, bone)
      })
    let action = ease(t, 5.49, 5.92)
    if (action > 0 && t < 6.05)
      alpha(1 - ease(t, 5.68, 6.05), () => {
        rect(btn.x, btn.y + (btn.h / 2) * (1 - action), btn.w, btn.h * action, orange)
      })
    c.restore()
  }
  return {
    draw,
    duration: 6.1,
    prepare(c) {
      g = c
      if (!surface) prep()
    },
  }
}
