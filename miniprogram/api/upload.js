const { BASE_URL } = require('../config/index')
const store = require('../utils/store')

// 文件上传走 wx.uploadFile(非 wx.request),与后端 @fastify/multipart 兼容
function uploadFile(filePath) {
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: BASE_URL + '/api/upload',
      filePath,
      name: 'file',
      header: { Authorization: 'Bearer ' + (store.getToken() || '') },
      success(res) {
        let data
        try {
          data = JSON.parse(res.data)
        } catch (e) {
          reject({ statusCode: 0, message: '上传响应解析失败' })
          return
        }
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(data)
        else reject({ statusCode: res.statusCode, message: data.error || '上传失败' })
      },
      fail() {
        reject({ statusCode: 0, message: '上传失败' })
      },
    })
  })
}

module.exports = { uploadFile }
