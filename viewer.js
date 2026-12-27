const host = document.querySelector('#so101-compare')
const status = document.querySelector('#status')
const one = (q) => host.querySelector(q)
const all = (q) => Array.from(host.querySelectorAll(q))
const comparisons = {
  mesh: {
    pr: 211,
    text: 'Removing two coincident triangles leaves two faces at the marked edge. The printable part stays unchanged.',
  },
  fit: {
    pr: 212,
    text: 'Moving the holder 0.10 mm along the shoulder’s Y axis aligns the motor seat. The rear pad still overlaps the holder by 0.40 mm.',
  },
  calibration: {
    pr: 213,
    text: 'The wrist roll midpoint is 0.04868 radians above model zero. The proposed wording clarifies this difference without changing the joint limits.',
  },
}

async function load(path) {
  const response = await fetch(path)
  if (!response.ok) throw new Error(path + ' ' + response.status)
  return response
}
Promise.all([
  load('meshes.bin').then((response) => response.arrayBuffer()),
  load('section.json').then((response) => response.json()),
])
  .then(([buffer, model]) => start(buffer, model))
  .catch((error) => {
    status.hidden = false
    status.textContent = 'Could not load the comparison. Reload the page to try again.'
    console.error(error)
  })

function start(buffer, model) {
  const meshes = []
  let offset = 0
  for (let n = 0; n < 4; n++) {
    const [nv, nf] = new Uint32Array(buffer, offset, 2)
    offset += 8
    const pts = new Float32Array(buffer, offset, 3 * nv)
    offset += 12 * nv
    const ind = new Uint16Array(buffer, offset, 3 * nf)
    offset += 6 * nf
    meshes.push({ pts, ind, proj: new Float32Array(3 * nv) })
  }
  const panes = all('.v3'),
    cuts = all('.slice'),
    chart = one('#sr101-chart')
  const col = one('#sr101-colors'),
    swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  function readColor(prop) {
    col.style.color = 'var(--' + prop + ')'
    swatch.fillStyle = getComputedStyle(col).color
    swatch.fillRect(0, 0, 1, 1)
    return Array.from(swatch.getImageData(0, 0, 1, 1).data.slice(0, 3))
  }
  const blend = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t)
  const rgb = (c) => 'rgb(' + c.map(Math.round).join(',') + ')'
  const clamp = (v, l, u) => Math.min(u, Math.max(l, v))
  let fg, bg, blue, red, green, motor, hi, lo, muted, inks
  function colors() {
    fg = readColor('foreground')
    bg = readColor('background')
    blue = readColor('holder')
    red = readColor('cut')
    green = readColor('green')
    motor = readColor('motor')
    hi = fg[1] > bg[1] ? fg : bg
    lo = hi === fg ? bg : fg
    muted = blend(fg, bg, 0.33)
    inks = [motor, blue, red]
  }

  let mode = 'fit',
    isolate = false,
    frame = 0,
    drag = null
  let angles = { fit: [0.72, 0.44], mesh: [1.15, 0.47], overlap: [0.82, 0.25] }
  function view() {
    return mode === 'fit' && isolate ? 'overlap' : mode
  }
  function navigate() {
    const hash = location.hash.slice(1)
    isolate = hash === 'overlap'
    mode = Object.hasOwn(comparisons, hash) ? hash : 'fit'
    drag = null
    const comparison = comparisons[mode]
    one('#pull').href = 'https://github.com/TheRobotStudio/SO-ARM100/pull/' + comparison.pr
    one('#pull').textContent = 'View PR #' + comparison.pr + ' ↗'
    one('#summary').textContent = comparison.text
    one('#fit-note').hidden = mode !== 'fit'
    document.title =
      (isolate ? 'Overlap only' : one('[data-view="' + mode + '"]').textContent) +
      ' · SO-101 model comparisons'
    update()
  }
  function size(el, d) {
    const w = el.clientWidth,
      h = el.clientHeight
    el.width = Math.max(1, Math.round(w * d))
    el.height = Math.max(1, Math.round(h * d))
    return [el.getContext('2d'), w, h]
  }
  function render3d() {
    const kind = view(),
      [az, el] = angles[kind]
    const ca = Math.cos(az),
      sa = Math.sin(az),
      ce = Math.cos(el),
      se = Math.sin(el)
    const angle = kind === 'overlap' ? 1.04 : 0,
      cr = Math.cos(angle),
      sr = Math.sin(angle)
    const U = [-sa * cr - ca * se * sr, ca * cr - sa * se * sr, ce * sr]
    const V = [-ca * se * cr + sa * sr, -sa * se * cr - ca * sr, ce * cr]
    const N = [ca * ce, sa * ce, se]
    const d = drag ? 1 : Math.min(2.6, Math.max(2, window.devicePixelRatio || 1))
    const W = Math.max(1, Math.round(panes[0].clientWidth * d)),
      H = Math.max(1, Math.round(panes[0].clientHeight * d))
    let minx = Infinity,
      maxx = -Infinity,
      miny = Infinity,
      maxy = -Infinity
    const show = kind === 'overlap' ? [2, 3] : kind === 'mesh' ? [1] : [0, 1, 2, 3]
    for (const j of show) {
      const { pts, proj: p } = meshes[j]
      for (let i = 0; i < pts.length; i += 3) {
        const x = pts[i],
          y = pts[i + 1],
          z = pts[i + 2]
        const X = x * U[0] + y * U[1] + z * U[2],
          Y = x * V[0] + y * V[1] + z * V[2]
        p[i] = X
        p[i + 1] = Y
        p[i + 2] = x * N[0] + y * N[1] + z * N[2]
        minx = Math.min(minx, X)
        maxx = Math.max(maxx, X)
        miny = Math.min(miny, Y)
        maxy = Math.max(maxy, Y)
      }
    }
    const scale = 0.87 * Math.min(W / (maxx - minx), H / (maxy - miny)),
      ox = 0.5 * (W - (minx + maxx) * scale),
      oy = 0.5 * (H + (maxy + miny) * scale)
    for (const j of show) {
      const p = meshes[j].proj
      for (let i = 0; i < p.length; i += 3) {
        p[i] = ox + p[i] * scale
        p[i + 1] = oy - p[i + 1] * scale
        p[i + 2] *= scale
      }
    }
    const Z = new Float32Array(W * H)
    const dep = new Uint8Array(W * H)
    for (let side = 0; side < 2; side++) {
      const canvas = panes[side]
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d'),
        img = ctx.createImageData(W, H),
        pixels = img.data
      Z.fill(-1e7)
      dep.fill(0)
      function paint(j) {
        const { ind: f, proj: p } = meshes[j],
          shift = side && j === 1 && mode === 'fit' ? 0.1 * scale : 0
        const dx = shift * U[1],
          dy = -shift * V[1],
          dz = shift * N[1] + (j >= 2 ? 1e4 : 0)
        const color = inks[Math.min(2, j)]
        for (let i = 0; i < f.length; i += 3) {
          if (j === 1 && (mode === 'fit' || side === 1) && (i === 210 || i === 249)) continue
          const a = f[i] * 3,
            b = f[i + 1] * 3,
            c = f[i + 2] * 3,
            ax = p[a] + dx,
            ay = p[a + 1] + dy,
            az = p[a + 2] + dz
          const bx = p[b] - p[a],
            by = p[b + 1] - p[a + 1],
            bz = p[b + 2] - p[a + 2],
            cx = p[c] - p[a],
            cy = p[c + 1] - p[a + 1],
            cz = p[c + 2] - p[a + 2]
          const det = bx * cy - by * cx
          if (det >= -1e-7) continue
          const xl = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx))),
            xr = Math.min(W - 1, Math.floor(ax + Math.max(0, bx, cx)))
          const yt = Math.max(0, Math.ceil(ay + Math.min(0, by, cy))),
            yb = Math.min(H - 1, Math.floor(ay + Math.max(0, by, cy)))
          if (xl > xr || yt > yb) continue
          const nx = bz * cy - by * cz,
            ny = bz * cx - bx * cz,
            nz = -det
          const length = Math.sqrt(nx * nx + ny * ny + nz * nz)
          const diffuse = Math.max(0, (-nx * 0.42 + ny * 0.69 + nz * 0.59) / length)
          const specular = Math.pow(Math.max(0, (-nx * 0.22 + ny * 0.36 + nz * 0.906) / length), 26)
          const rim = (1 - nz / length) ** 3
          let lit = 0.52 + 0.52 * diffuse + (0.05 * ny) / length
          let shine = 0.015 + specular * 0.3 + rim * 0.115
          if (j >= 2) {
            lit = 0.76 + diffuse * 0.33
            shine = specular * 0.13
          }
          const R = lit * color[0] + shine * hi[0],
            G = lit * color[1] + shine * hi[1],
            B = lit * color[2] + shine * hi[2]
          const u0 = cy / det,
            u1 = -cx / det,
            v0 = -by / det,
            v1 = bx / det
          for (let y = yt; y <= yb; y++) {
            let u = (xl - ax) * u0 + (y - ay) * u1,
              v = (xl - ax) * v0 + (y - ay) * v1
            for (let x = xl, k = xl + y * W; x <= xr; x++, k++, u += u0, v += v0) {
              if (u < -0.000001 || v < -0.000001 || u + v > 1.000001) continue
              const z = az + u * bz + v * cz
              if (z <= Z[k]) continue
              Z[k] = z
              dep[k] = j + 1
              let t = k * 4
              pixels[t] = R
              pixels[t + 1] = G
              pixels[t + 2] = B
              pixels[t + 3] = 255
            }
          }
        }
      }
      if (kind !== 'overlap') {
        if (kind !== 'mesh') paint(0)
        paint(1)
      }
      if (kind !== 'mesh') paint(side + 2)
      const off = Math.round(d * 2),
        far = off * W
      const samples = [
        1,
        -1,
        W,
        -W,
        off,
        -off,
        far,
        -far,
        far + off,
        far - off,
        -far + off,
        -far - off,
      ]
      if (!drag) {
        for (let k = far + off; k < dep.length - far - off; k++) {
          if (!dep[k]) continue
          let amount = 0,
            edge = false
          for (let s = 0; s < samples.length; s++) {
            const neighbor = k + samples[s],
              delta = Z[neighbor] - Z[k]
            if (s < 4 && (!dep[neighbor] || dep[neighbor] !== dep[k] || Math.abs(delta) > 5 * d))
              edge = true
            if (delta > off && delta < 1e3) amount++
          }
          let dim = 1 - amount * 0.036
          if (edge) dim *= dep[k] > 2 ? 0.91 : 0.73
          pixels[k * 4] *= dim
          pixels[k * 4 + 1] *= dim
          pixels[k * 4 + 2] *= dim
        }
      }
      ctx.putImageData(img, 0, 0)
      if (kind !== 'overlap') {
        const [x, y, z] = mode === 'mesh' ? model.defect : model.center
        const px = ox + scale * (U[0] * x + U[1] * y + U[2] * z),
          py = oy - scale * (V[0] * x + V[1] * y + V[2] * z)
        const col = mode === 'mesh' && side === 1 ? green : red
        ctx.lineWidth = d * 1.45
        const rad = (mode === 'mesh' ? 8 : 11) * d
        ctx.beginPath()
        ctx.arc(px, py, rad, 0, 2 * Math.PI)
        ctx.strokeStyle = rgb(bg)
        ctx.lineWidth = 3.6 * d
        ctx.stroke()
        ctx.strokeStyle = rgb(col)
        ctx.lineWidth = 1.65 * d
        ctx.stroke()
        if (mode === 'mesh') {
          ctx.beginPath()
          ctx.arc(px, py, d * 2.25, 0, 2 * Math.PI)
          ctx.fillStyle = rgb(col)
          ctx.fill()
        }
      }
    }
  }
  function drawing(canvas) {
    const r = Math.max(2, devicePixelRatio || 1)
    const [ctx, w, h] = size(canvas, r)
    ctx.scale(r, r)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    const line = (pts, color, width = 1) => {
      ctx.beginPath()
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.strokeStyle = rgb(color)
      ctx.lineWidth = width
      ctx.stroke()
    }
    const label = (s, x, y, anchor = 'center', color = fg, box = false) => {
      ctx.textAlign = anchor
      ctx.textBaseline = 'middle'
      ctx.font = '500 ' + (w < 325 ? 12 : 13) + 'px ' + getComputedStyle(host).fontFamily
      if (box) {
        const bw = ctx.measureText(s).width + 13
        const left = x - (anchor === 'center' ? bw / 2 : anchor === 'left' ? 6 : bw - 6)
        ctx.fillStyle = rgb(bg)
        ctx.beginPath()
        ctx.roundRect(left, y - 10.5, bw, 21, 5)
        ctx.fill()
      }
      ctx.fillStyle = rgb(color)
      ctx.fillText(s, x, y + 0.5)
    }
    function dot(x, y, c, r = 2.4) {
      ctx.fillStyle = rgb(c)
      ctx.beginPath()
      ctx.arc(x, y, r, 0, 2 * Math.PI)
      ctx.fill()
    }
    function shape(pts, col, border, width = 1, hatch = false) {
      ctx.beginPath()
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.closePath()
      ctx.fillStyle = rgb(col)
      ctx.fill()
      if (hatch) {
        ctx.save()
        ctx.clip()
        for (let i = -h; i < w; i += 6)
          line(
            [
              [i, h],
              [i + h, 0],
            ],
            blend(col, hi, 0.52),
            1,
          )
        ctx.restore()
      }
      if (border) {
        ctx.strokeStyle = rgb(border)
        ctx.lineWidth = width
        ctx.stroke()
      }
    }
    return { ctx, w, h, line, label, dot, shape }
  }
  function detail(canvas, side) {
    const { ctx, w, h, line, label, dot, shape } = drawing(canvas)
    if (mode === 'fit') {
      const k = Math.min(w / 5.65, h / 3.82),
        x0 = w / 2 - 1.15 * k,
        y0 = h / 2 + 0.65 * k
      const xy = ([x, y], dy = 0) => [x0 + x * k, y0 - (y + dy) * k]
      for (let i of [0, 1, 2 + side]) {
        const tone = inks[Math.min(2, i)]
        for (const ring of model.slices[i]) {
          const p = ring.map((a) => xy(a, i === 1 && side ? 0.1 : 0))
          if (i === 2 || i === 3) shape(p, red, null, 0, true)
          else shape(p, blend(bg, tone, i === 0 ? 0.27 : 0.33), blend(tone, fg, 0.28), 1.3)
        }
      }
      const D = blend(fg, bg, 0.11)
      const x = x0 + 0.4 * k,
        top = y0 - 1.8 * k
      const yy = top - 9
      for (const xx of [x0, x])
        line(
          [
            [xx, top + 1],
            [xx, yy - 4],
          ],
          D,
          1,
        )
      line(
        [
          [x0 - 10, yy],
          [x + 15, yy],
        ],
        D,
      )
      for (let xx of [x0, x])
        line(
          [
            [xx - 2.5, yy + 3],
            [xx + 2.5, yy - 3],
          ],
          D,
          1.2,
        )
      label('0.40 mm', x + 18, yy, 'left', fg, true)
      const sx = x0 + k * 1.9,
        sy = y0 + (side ? 0 : 0.05 * k)
      const tx = Math.min(w - 53, sx + 0.56 * k),
        ty = h - 20
      line(
        [
          [sx, sy],
          [sx, sy + 9],
          [tx, ty - 7],
        ],
        bg,
        3.3,
      )
      line(
        [
          [sx, sy],
          [sx, sy + 9],
          [tx, ty - 7],
        ],
        D,
        1.15,
      )
      dot(sx, sy, D, 2.3)
      label(
        side ? 'Flush seat' : '0.10 mm',
        tx,
        ty,
        'center',
        side ? blend(green, fg, 0.53) : fg,
        true,
      )
      label('Pad', Math.max(27, x0 - 0.92 * k), y0 - 0.85 * k, 'center', blend(fg, motor, 0.25))
    } else {
      const k = Math.min(w / 0.54, h / 0.252)
      const x0 = w / 2 - 0.167 * k,
        y0 = h * 0.54
      const xy = ([x, y]) => [x0 + x * k, y0 - y * k]
      const pts = model.local.map((t) => t.map(xy))
      const u = pts[2][0],
        v = pts[2][1],
        tip = pts[2][2]
      shape(pts[0], blend(bg, blue, 0.33), blend(fg, blue, 0.56))
      shape(pts[1], blend(bg, blue, 0.7), blend(fg, blue, 0.56))
      if (!side) shape(pts[2], red, blend(fg, red, 0.8), 1, true)
      const edge = side ? blend(fg, blue, 0.55) : blend(fg, red, 0.48)
      line([u, v], edge, 2.15)
      for (let vertex of [u, v]) {
        dot(vertex[0], vertex[1], bg, 4)
        dot(vertex[0], vertex[1], edge, 2.7)
      }
      if (!side) dot(tip[0], tip[1], red, 2.5)
      const X = side ? w * 0.61 : tip[0] + 10,
        Y = side ? y0 : tip[1] + 9
      line(
        [
          [X, Y],
          [X, 22],
          [w * 0.51, 22],
        ],
        muted,
        1,
      )
      dot(X, Y, fg, 2)
      label(side ? 'Shared edge' : '2 coincident faces', w * 0.55, 22, 'center', fg, true)
      const tick = h - 23
      line(
        [
          [u[0], y0 + 8],
          [u[0], tick + 5],
        ],
        muted,
      )
      line(
        [
          [v[0], y0 + 8],
          [v[0], tick + 5],
        ],
        muted,
      )
      line(
        [
          [u[0], tick],
          [v[0], tick],
        ],
        muted,
      )
      label('0.343 mm', (u[0] + v[0]) / 2, tick, 'center', fg, true)
    }
  }
  function wrist() {
    const { w, h, line, label, dot } = drawing(chart)
    const a = -2.74385,
      b = 2.84121,
      mid = (a + b) / 2
    const x = (v) => 24 + ((v - a) * (w - 48)) / (b - a)
    const y = 75
    line(
      [
        [x(a), y],
        [x(b), y],
      ],
      blend(fg, bg, 0.58),
      1.5,
    )
    for (let v of [a, b]) {
      line(
        [
          [x(v), y - 5],
          [x(v), y + 5],
        ],
        fg,
        1.5,
      )
      label(v < 0 ? '−2.74385' : '+2.84121', x(v), y + 22, v < 0 ? 'left' : 'right')
    }
    const zero = blend(blue, fg, 0.42),
      center = blend(readColor('viz-series-2'), fg, 0.42)
    const left = x(0) - 12,
      right = x(mid) + 12
    line(
      [
        [x(0), y],
        [x(0), 47],
        [left, 35],
      ],
      zero,
      1.6,
    )
    line(
      [
        [x(mid), y],
        [x(mid), 107],
        [right, 119],
      ],
      center,
      1.6,
    )
    if (x(mid) - x(0) < 6) {
      line(
        [
          [x(0), y - 6],
          [x(0), y + 5],
        ],
        zero,
        1.6,
      )
      line(
        [
          [x(mid), y - 5],
          [x(mid), y + 6],
        ],
        center,
        1.6,
      )
    } else {
      dot(x(0), y, zero, 2.6)
      dot(x(mid), y, center, 2.6)
    }
    label('Model zero · 0', left - 5, 33, 'right', zero)
    label('Midpoint · +0.04868', Math.min(right + 4, w - 137), 120, 'left', center)
  }
  function repaint() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (!host.clientWidth) return
      colors()
      if (mode === 'calibration') {
        wrist()
        return
      }
      render3d()
      cuts.forEach(detail)
    })
  }
  function update() {
    const fit = mode === 'fit'
    for (const btn of all('[data-view]'))
      btn.setAttribute('aria-pressed', String(btn.dataset.view === mode))
    one('#sr101-cad').hidden = mode === 'calibration'
    one('#sr101-docs').hidden = mode !== 'calibration'
    one('#sr101-motor').hidden = !fit
    one('#sr101-iso').hidden = !fit
    one('#sr101-iso').setAttribute('aria-pressed', String(isolate))
    one('#sr101-red').textContent = fit ? 'Overlap' : 'Duplicate faces'
    one('#sr101-after').textContent = fit ? 'After +0.10 mm' : 'After repair'
    one('#sr101-gain').textContent = fit
      ? ((1 - model.volume[1] / model.volume[0]) * 100).toFixed(1) + '% less overlap'
      : 'Watertight · same volume'
    one('#sr101-meta').textContent = fit ? 'SO-101 · MJCF · 141aea7' : 'J2 holder STL · 141aea7'
    all('.bigval').forEach((el, i) => {
      el.textContent = fit
        ? model.volume[i].toFixed(2) + ' mm³ overlap'
        : (i ? '22,584' : '22,586') + ' triangles'
    })
    all('.cutname').forEach((el, i) => {
      el.textContent = fit ? 'Rear pad section' : 'Edge detail'
    })
    all('.dimension').forEach((el, i) => {
      el.textContent = fit ? 'Z = −30 mm' : (i ? '2' : '4') + ' faces at edge'
    })
    panes.forEach((el, i) => {
      el.setAttribute(
        'aria-label',
        fit
          ? (i ? 'Shifted' : 'Original') +
              ' J2 ' +
              (isolate ? 'overlap volume' : 'motor and holder, overlap shown in red')
          : 'Motor holder with the affected edge marked',
      )
      cuts[i].setAttribute(
        'aria-label',
        fit
          ? 'Rear pad overlap of 0.40 mm. ' + (i ? 'Seat flush.' : 'Seat overlap of 0.10 mm.')
          : i
            ? 'Two adjacent triangles meet at the repaired edge.'
            : 'An additional pair of coincident faces shares this edge.',
      )
    })
    repaint()
  }
  all('[data-view]').forEach((btn) =>
    btn.addEventListener('click', () => {
      location.hash = btn.dataset.view
    }),
  )
  one('#sr101-iso').addEventListener('click', () => {
    location.hash = isolate ? 'fit' : 'overlap'
  })
  all('[data-spin]').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (mode === 'calibration') return
      angles[view()][0] += (Number(btn.dataset.spin) * Math.PI) / 6
      repaint()
    }),
  )
  panes.forEach((c) => {
    c.addEventListener('pointerdown', (e) => {
      if (drag || !e.isPrimary || e.button !== 0) return
      c.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, orig: angles[view()].slice() }
    })
    c.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return
      angles[view()] = [
        drag.orig[0] - (e.clientX - drag.x) * 0.013,
        clamp(drag.orig[1] + (e.clientY - drag.y) * 0.013, -1.5, 1.5),
      ]
      repaint()
    })
    c.addEventListener('lostpointercapture', () => {
      drag = null
      repaint()
    })
  })
  new ResizeObserver(repaint).observe(host)
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint)

  window.addEventListener('hashchange', navigate)
  status.hidden = true
  host.hidden = false
  navigate()
}
