const { request } = require('../utils/request')

module.exports = {
  getShare: (code) => request({ url: '/api/share/' + code }).then((d) => d.code),

  recordScan: (code) =>
    request({ url: '/api/share/' + code + '/scan', method: 'POST' }),
}

/** AI 问答: 就码内容提问(需后端配置 AI_API_KEY; 404 时提示未开启) */
function askAi(code, question) {
  return request({
    url: '/api/share/' + code + '/ask',
    method: 'POST',
    data: { question },
  })
}

/** AI 帮填: 按表单字段生成建议值 {fieldId: value} */
function aiFill(code, hint) {
  return request({
    url: '/api/share/' + code + '/aifill',
    method: 'POST',
    data: { hint },
  })
}

module.exports.askAi = askAi
module.exports.aiFill = aiFill
