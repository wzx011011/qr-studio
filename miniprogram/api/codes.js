const { request } = require('../utils/request')

module.exports = {
  listCodes: () => request({ url: '/api/codes' }).then((d) => d.codes),

  createCode: (v) =>
    request({ url: '/api/codes', method: 'POST', data: v }).then((d) => d.code),

  updateCode: (id, v) =>
    request({ url: '/api/codes/' + id, method: 'PATCH', data: v }).then((d) => d.code),

  getCode: (id) => request({ url: '/api/codes/' + id }).then((d) => d.code),

  deleteCode: (id) => request({ url: '/api/codes/' + id, method: 'DELETE' }),

  getStats: (id) => request({ url: '/api/codes/' + id + '/stats' }),
}
