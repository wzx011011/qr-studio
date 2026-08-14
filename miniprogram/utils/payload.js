// 移植自 src/lib/qr-payload.ts —— 纯函数,根据内容状态构造二维码扫码字符串

function escapeWifi(s) {
  return String(s || '').replace(/([\\;,:"'])/g, '\\$1')
}

function trim(s) {
  return String(s || '').trim()
}

/** 根据内容状态构造二维码 payload;内容不足返回空字符串 */
function buildPayload(c) {
  switch (c.type) {
    case 'text':
      return trim(c.text)

    case 'url': {
      const u = trim(c.url)
      if (!u) return ''
      return /^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : 'https://' + u
    }

    case 'wifi': {
      const w = c.wifi || {}
      if (!trim(w.ssid)) return ''
      const enc = w.encryption || 'WPA'
      const pass = enc === 'nopass' ? '' : 'P:' + escapeWifi(w.password) + ';'
      return (
        'WIFI:T:' + enc + ';S:' + escapeWifi(w.ssid) + ';' + pass + 'H:' + (w.hidden ? 'true' : 'false') + ';;'
      )
    }

    case 'vcard': {
      const v = c.vcard || {}
      if (!trim(v.name) && !trim(v.phone)) return ''
      const lines = ['BEGIN:VCARD', 'VERSION:3.0']
      lines.push('FN:' + (trim(v.name) || trim(v.phone)))
      if (trim(v.org)) lines.push('ORG:' + trim(v.org))
      if (trim(v.title)) lines.push('TITLE:' + trim(v.title))
      if (trim(v.phone)) lines.push('TEL;TYPE=CELL:' + trim(v.phone))
      if (trim(v.email)) lines.push('EMAIL:' + trim(v.email))
      if (trim(v.url)) lines.push('URL:' + trim(v.url))
      if (trim(v.address)) lines.push('ADR;;' + trim(v.address) + ';;;;')
      lines.push('END:VCARD')
      return lines.join('\n')
    }

    case 'phone': {
      const p = trim(c.phone)
      return p ? 'tel:' + p.replace(/[\s-]/g, '') : ''
    }

    case 'sms': {
      const n = trim(c.smsNumber)
      if (!n) return ''
      const msg = trim(c.smsMessage)
      return 'SMSTO:' + n.replace(/[\s-]/g, '') + (msg ? ':' + msg : '')
    }

    case 'email': {
      const to = trim(c.emailTo)
      if (!to) return ''
      const parts = []
      if (trim(c.emailSubject)) parts.push('subject=' + encodeURIComponent(trim(c.emailSubject)))
      if (trim(c.emailBody)) parts.push('body=' + encodeURIComponent(trim(c.emailBody)))
      return 'mailto:' + to + (parts.length ? '?' + parts.join('&') : '')
    }

    // file / page / form:二维码内容是分享落地页 URL(在生成页拼接)
    case 'file':
    case 'page':
    case 'form':
      return ''

    default:
      return ''
  }
}

module.exports = { buildPayload }
