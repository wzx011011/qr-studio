// 解码回环测试(纯 Node):qrcode-generator 生成矩阵 → 手工栅格化 RGBA → jsQR 识别
// 验证「生码-解码」标签用的 jsqr 包可用且能还原内容。
// 用法: node test/decode-roundtrip.js
const qrcode = require('qrcode-generator')
const jsQR = require('jsqr')

// 与 utils/qr-canvas.js 一致:切 UTF-8 编码,否则中文乱码
qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']

let failed = 0

function rasterize(text) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const scale = 8
  const margin = 4
  const size = (n + margin * 2) * scale
  const data = new Uint8ClampedArray(size * size * 4).fill(255)
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.isDark(r, c)) continue
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const y = (r + margin) * scale + dy
          const x = (c + margin) * scale + dx
          const i = (y * size + x) * 4
          data[i] = data[i + 1] = data[i + 2] = 0
        }
      }
    }
  }
  return { data, size }
}

const cases = [
  'https://qr.5945.top/share/AbCd2345',
  'E2E-解码-中文内容-123',
  'WIFI:T:WPA;S:Test-AP;P:pass1234;;',
]

for (const text of cases) {
  const { data, size } = rasterize(text)
  const res = jsQR(data, size, size)
  if (res && res.data === text) {
    console.log('  ✅', JSON.stringify(text.slice(0, 40)))
  } else {
    failed++
    console.log('  ❌', JSON.stringify(text.slice(0, 40)), '→', res ? JSON.stringify(res.data.slice(0, 40)) : '未识别')
  }
}

console.log('解码回环: ' + (failed ? failed + ' 个失败' : '全部通过'))
process.exit(failed ? 1 : 0)
