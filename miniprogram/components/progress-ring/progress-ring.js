Component({
  properties: {
    progress: { type: Number, value: 0 },
    size: { type: Number, value: 200 },
    strokeWidth: { type: Number, value: 12 },
    color: { type: String, value: '#FF8A80' },
    bgColor: { type: String, value: '#FFE0DB' },
    showText: { type: Boolean, value: true }
  },

  observers: {
    'size, progress, strokeWidth, color, bgColor': function () {
      this.drawRing()
    }
  },

  lifetimes: {
    ready() {
      this.drawRing()
    }
  },

  methods: {
    drawRing() {
      // Canvas 2D API：通过 SelectorQuery 获取节点，宽高按 devicePixelRatio 放大保证清晰
      this.createSelectorQuery()
        .select('#progressRing')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) return
          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio || 1
          const width = res[0].width
          const height = res[0].height
          if (!width || !height) return

          if (canvas.width !== Math.round(width * dpr)) {
            canvas.width = Math.round(width * dpr)
            canvas.height = Math.round(height * dpr)
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

          const { progress, strokeWidth, color, bgColor } = this.properties
          const center = width / 2
          const radius = center - strokeWidth

          ctx.clearRect(0, 0, width, height)
          ctx.lineWidth = strokeWidth
          ctx.lineCap = 'round'

          ctx.beginPath()
          ctx.arc(center, center, radius, 0, 2 * Math.PI)
          ctx.strokeStyle = bgColor
          ctx.stroke()

          const start = -Math.PI / 2
          const end = start + (Math.min(100, Math.max(0, progress)) / 100) * 2 * Math.PI
          ctx.beginPath()
          ctx.arc(center, center, radius, start, end)
          ctx.strokeStyle = color
          ctx.stroke()
        })
    }
  }
})
