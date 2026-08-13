const { request } = require('../utils/request')

module.exports = {
  getShare: (code) => request({ url: '/api/share/' + code }).then((d) => d.code),

  recordScan: (code) =>
    request({ url: '/api/share/' + code + '/scan', method: 'POST' }),
}
