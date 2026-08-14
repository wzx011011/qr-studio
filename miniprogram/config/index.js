const BASE_URL = 'https://qr.5945.top'

// 后端基地址(已 ICP 备案 + HTTPS)。
// 小程序后台需将此域名加入:request / uploadFile / downloadFile 合法域名
module.exports = {
  BASE_URL,
  TOKEN_KEY: 'qr-studio-token',
  USER_KEY: 'qr-studio-user',
  /** 活码扫码落地页 URL(对应 H5 BrowserRouter 的 /share/:code) */
  shareUrl(code) {
    return BASE_URL + '/share/' + code
  },
}
