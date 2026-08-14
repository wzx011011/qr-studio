import type { ContentState } from '@/types/qr'

function escapeWifi(s: string): string {
  return s.replace(/([\\;,:"'])/g, '\\$1')
}

/** 根据当前表单内容构造二维码 payload；内容不足时返回空字符串 */
export function buildPayload(c: ContentState): string {
  switch (c.type) {
    case 'text':
      return c.text.trim()

    case 'url': {
      const u = c.url.trim()
      if (!u) return ''
      return /^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`
    }

    case 'wifi': {
      const { ssid, password, encryption, hidden } = c.wifi
      if (!ssid.trim()) return ''
      const pass = encryption === 'nopass' ? '' : `P:${escapeWifi(password)};`
      return `WIFI:T:${encryption};S:${escapeWifi(ssid)};${pass}H:${hidden ? 'true' : 'false'};;`
    }

    case 'vcard': {
      const v = c.vcard
      if (!v.name.trim() && !v.phone.trim()) return ''
      const lines = ['BEGIN:VCARD', 'VERSION:3.0']
      lines.push(`FN:${v.name.trim() || v.phone.trim()}`)
      if (v.org.trim()) lines.push(`ORG:${v.org.trim()}`)
      if (v.title.trim()) lines.push(`TITLE:${v.title.trim()}`)
      if (v.phone.trim()) lines.push(`TEL;TYPE=CELL:${v.phone.trim()}`)
      if (v.email.trim()) lines.push(`EMAIL:${v.email.trim()}`)
      if (v.url.trim()) lines.push(`URL:${v.url.trim()}`)
      if (v.address.trim()) lines.push(`ADR:;;${v.address.trim()};;;;`)
      lines.push('END:VCARD')
      return lines.join('\n')
    }

    case 'phone': {
      const p = c.phone.trim()
      return p ? `tel:${p.replace(/[\s-]/g, '')}` : ''
    }

    case 'sms': {
      const n = c.smsNumber.trim()
      if (!n) return ''
      const msg = c.smsMessage.trim()
      return `SMSTO:${n.replace(/[\s-]/g, '')}${msg ? `:${msg}` : ''}`
    }

    case 'email': {
      const to = c.emailTo.trim()
      if (!to) return ''
      const params = new URLSearchParams()
      if (c.emailSubject.trim()) params.set('subject', c.emailSubject.trim())
      if (c.emailBody.trim()) params.set('body', c.emailBody.trim())
      const qs = params.toString()
      return `mailto:${to}${qs ? `?${qs}` : ''}`
    }

    // file 类型:二维码内容在 Generator 里单独拼成分享 URL(见 /share/:code)
    case 'file':
      return ''

    // form 类型:同 file,二维码内容是分享落地页 URL(见 /share/:code)
    case 'form':
      return ''

    // page 类型:同 file/form,二维码内容是分享落地页 URL(见 /share/:code)
    case 'page':
      return ''

    // 以下类型均同上:扫码进落地页
    case 'directory':
    case 'image':
    case 'media':
    case 'empty':
    case 'wechat':
      return ''
  }
}
