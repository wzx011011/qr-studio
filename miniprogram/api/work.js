const { request } = require('../utils/request')

module.exports = {
  // 工作台汇总(各入口计数)
  summary: () => request({ url: '/api/work/summary' }),

  // 当前周期任务
  tasks: () => request({ url: '/api/work/tasks' }).then((d) => d.tasks),

  // 审批
  approvals: (status) =>
    request({ url: '/api/work/approvals', data: { status: status || 'pending' } }).then((d) => d.records),
  approve: (rid, status) =>
    request({ url: '/api/work/approvals/' + rid, method: 'PATCH', data: { status } }),

  // 我填写的记录
  filledRecords: () => request({ url: '/api/work/filled-records' }).then((d) => d.records),

  // 通知
  notifications: () => request({ url: '/api/notifications' }).then((d) => d.notifications),
  unreadCount: () => request({ url: '/api/notifications/unread-count' }).then((d) => d.count),
  readAll: () => request({ url: '/api/notifications/read-all', method: 'POST' }),
  getNotifyPrefs: () => request({ url: '/api/notifications/prefs' }),
  setNotifyPrefs: (v) => request({ url: '/api/notifications/prefs', method: 'PATCH', data: v }),

  // 表单数据总览(每个表单码的记录数)
  recordsOverview: () => request({ url: '/api/work/records-overview' }).then((d) => d.codes),

  // 我订阅的码
  subscriptions: () => request({ url: '/api/subscriptions' }).then((d) => d.codes),
  subIds: () => request({ url: '/api/subscriptions/ids' }).then((d) => d.ids),
  subscribe: (v) => request({ url: '/api/subscriptions', method: 'POST', data: v }),
  unsubscribe: (codeId) => request({ url: '/api/subscriptions/' + codeId, method: 'DELETE' }),

  // 表单记录(单码)与批量添加
  records: (codeId) => request({ url: '/api/codes/' + codeId + '/records' }).then((d) => d.records),
  setRecordStatus: (codeId, rid, status) =>
    request({ url: '/api/codes/' + codeId + '/records/' + rid, method: 'PATCH', data: { status } }),
  batchAddRecords: (codeId, items) =>
    request({ url: '/api/codes/' + codeId + '/records/batch', method: 'POST', data: { items } }).then((d) => d.count),
}
