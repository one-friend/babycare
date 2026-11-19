// 计算"好看"的 Y 轴刻度（1/2/5/10 步进）
function niceTicks(min, max, count) {
  let lo = min
  let hi = max
  if (lo === hi) {
    lo -= 1
    hi += 1
  }
  const span = hi - lo
  const rawStep = span / count
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const norm = rawStep / mag
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag
  const niceMin = Math.floor(lo / step) * step
  const niceMax = Math.ceil(hi / step) * step
  const ticks = []
  for (let v = niceMin; v <= niceMax + step / 2; v += step) {
    ticks.push(Math.round(v * 100) / 100)
  }
  return { ticks, min: niceMin, max: niceMax }
}

function formatTick(v, step) {
  return step >= 1 ? String(Math.round(v)) : v.toFixed(1)
}

Component({
  properties: {
    canvasId: { type: String, value: 'miniChart' },
    type: { type: String, value: 'line' },
    data: { type: Array, value: [] },
    labels: { type: Array, value: [] },
    width: { type: Number, value: 600 },
    height: { type: Number, value: 200 },
    color: { type: String, value: '#3C7A66' },
    fillColor: { type: String, value: 'rgba(255,138,128,0.12)' },
    showAxis: { type: Boolean, value: false },
    unit: { type: String, value: '' }
  },

  observers: {
    'data, labels, showAxis': function () {
      this.draw()
    }
  },

  lifetimes: {
    ready() {
      this.initCanvas()
    }
  },

  methods: {
    initCanvas() {
      wx.createSelectorQuery()
        .in(this)
        .select(`#${this.properties.canvasId}`)
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) return
          const { node, width, height } = res[0]
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
          const dpr = info.pixelRatio || 2
          node.width = width * dpr
          node.height = height * dpr
          const ctx = node.getContext('2d')
          ctx.scale(dpr, dpr)
          this._ctx = ctx
          this._cssW = width
          this._cssH = height
          this.draw()
        })
    },

    draw() {
      const ctx = this._ctx
      if (!ctx) return

      const { type, data, labels, color, fillColor, showAxis, unit } = this.properties
      const values = (data || []).map(Number)
      const W = this._cssW
      const H = this._cssH

      ctx.clearRect(0, 0, W, H)
      if (!values.length) return

      // 布局：带坐标轴时左侧留刻度文字、底部留日期标签
      const pad = showAxis
        ? { l: 34, r: 12, t: 16, b: 22 }
        : { l: 24, r: 24, t: 24, b: 24 }
      const chartW = W - pad.l - pad.r
      const chartH = H - pad.t - pad.b

      let min = Math.min(...values)
      let max = Math.max(...values)
      let yTicks = null
      if (showAxis) {
        const nice = niceTicks(min, max, 4)
        yTicks = nice.ticks
        min = nice.min
        max = nice.max
      } else {
        max = Math.max(max, 1)
        min = Math.min(min, 0)
      }
      const range = max - min || 1

      const xOf = (i) => pad.l + (chartW * i) / Math.max(values.length - 1, 1)
      const yOf = (v) => pad.t + chartH - ((v - min) / range) * chartH

      // 网格线 + Y 轴刻度
      if (showAxis && yTicks) {
        const step = yTicks.length > 1 ? yTicks[1] - yTicks[0] : 1
        yTicks.forEach((t) => {
          const y = yOf(t)
          ctx.beginPath()
          ctx.moveTo(pad.l, y)
          ctx.lineTo(W - pad.r, y)
          ctx.strokeStyle = '#DDE6DC'
          ctx.lineWidth = 1
          ctx.stroke()
          ctx.fillStyle = '#93A39A'
          ctx.font = '9px sans-serif'
          ctx.textAlign = 'right'
          ctx.textBaseline = 'middle'
          ctx.fillText(formatTick(t, step), pad.l - 5, y)
        })
      }

      // X 轴线
      ctx.beginPath()
      ctx.moveTo(pad.l, H - pad.b)
      ctx.lineTo(W - pad.r, H - pad.b)
      ctx.strokeStyle = '#DDE6DC'
      ctx.lineWidth = 1
      ctx.stroke()

      if (type === 'bar') {
        const barW = (chartW / values.length) * 0.6
        const gap = chartW / values.length
        values.forEach((v, i) => {
          const barH = ((v - min) / range) * chartH
          const x = pad.l + gap * i + (gap - barW) / 2
          const y = H - pad.b - barH
          ctx.fillStyle = color
          ctx.fillRect(x, y, barW, barH)
        })
      } else {
        const points = values.map((v, i) => ({ x: xOf(i), y: yOf(v), v }))

        ctx.beginPath()
        points.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y)
          else ctx.lineTo(p.x, p.y)
        })
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.lineJoin = 'round'
        ctx.stroke()

        ctx.lineTo(points[points.length - 1].x, H - pad.b)
        ctx.lineTo(points[0].x, H - pad.b)
        ctx.closePath()
        ctx.fillStyle = fillColor
        ctx.fill()

        points.forEach((p) => {
          ctx.beginPath()
          ctx.arc(p.x, p.y, 2.5, 0, 2 * Math.PI)
          ctx.fillStyle = color
          ctx.fill()
        })

        // 最新数值标注
        if (showAxis && points.length) {
          const last = points[points.length - 1]
          ctx.fillStyle = color
          ctx.font = 'bold 10px sans-serif'
          ctx.textAlign = 'right'
          ctx.textBaseline = 'bottom'
          ctx.fillText(`${last.v}${unit}`, Math.min(last.x, W - pad.r), last.y - 5)
        }
      }

      // X 轴标签（带轴时自动抽稀，避免拥挤）
      if (labels && labels.length) {
        ctx.fillStyle = '#93A39A'
        ctx.font = '9px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        const maxLabels = showAxis ? 6 : labels.length
        const skip = Math.max(1, Math.ceil(values.length / maxLabels))
        labels.forEach((label, i) => {
          if (i >= values.length) return
          const isLast = i === values.length - 1
          if (i % skip !== 0 && !(showAxis && isLast)) return
          ctx.fillText(label, xOf(i), H - pad.b + 5)
        })
      }
    }
  }
})
