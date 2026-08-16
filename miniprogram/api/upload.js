const { BASE_URL } = require('../config/index')
const store = require('../utils/store')

// 文件上传走 wx.uploadFile(非 wx.request),与后端 @fastify/multipart 兼容。
// fileName 可选: 相册等 tempFilePath 无扩展名时传入原始名, 后端据此保留扩展名
function uploadFile(filePath, fileName) {
  return new Promise((resolve, reject) => {
    let url = BASE_URL + '/api/upload'
    if (fileName) url += '?name=' + encodeURIComponent(fileName)
    wx.uploadFile({
      url,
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
