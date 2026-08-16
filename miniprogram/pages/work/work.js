const workApi = require('../../api/work')
const { isLoggedIn } = require('../../utils/auth')

// 工作台 12 宫格(对标草料):图标/标题/副标题/目标
const CELLS = [
  { key: 'wx-notify', icon: '💬', color: 'c-green', title: '微信消息提醒', sub: '订阅扫码统计,实时接收重要消息', action: '前往' },
  { key: 'notify-list', icon: '🔔', color: 'c-red', title: '通知列表', badge: 'unread' },
  { key: 'approval', icon: '✅', color: 'c-blue', title: '审批', badge: 'pending' },
  { key: 'tasks', icon: '📅', color: 'c-orange', title: '当前周期任务', badge: 'taskCount' },
  { key: 'all-codes', icon: '🏷️', color: 'c-green', title: '全部活码', value: 'codeCount', suffix: ' 个' },
  { key: 'my-codes', icon: '👷', color: 'c-purple', title: '我负责的码' },
  { key: 'sub-codes', icon: '⭐', color: 'c-gold', title: '我订阅的码', value: 'subCount', suffix: ' 个' },
  { key: 'tpl-gen', icon: '🗂️', color: 'c-cyan', title: '模板生码' },
  { key: 'board', icon: '📊', color: 'c-blue', title: '动态数据汇总' },
  { key: 'records', icon: '📋', color: 'c-orange', title: '表单数据', value: 'formCount', suffix: ' 个表单' },
  { key: 'filled', icon: '🖊️', color: 'c-purple', title: '我填写的记录' },
  { key: 'batch-add', icon: '📥', color: 'c-gray', title: '批量添加记录' },
]

Page({
  data: {
    cells: CELLS,
    summary: { codeCount: 0, unread: 0, pending: 0, taskCount: 0, subCount: 0, formCount: 0 },
    loaded: false,
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 })
    }
    this.loadSummary()
  },

  loadSummary() {
    if (!isLoggedIn()) {
      this.setData({ loaded: false })
      return
    }
    workApi
      .summary()
      .then((s) => this.setData({ summary: s, loaded: true }))
      .catch(() => this.setData({ loaded: false }))
  },

  onCell(e) {
    const key = e.currentTarget.dataset.key
    if (!isLoggedIn()) {
      wx.showModal({
        title: '需要登录',
        content: '登录后可使用工作台全部功能',
        confirmText: '去登录',
        success: (r) => {
          if (r.confirm) wx.navigateTo({ url: '/pages/login/login' })
        },
      })
      return
    }
    const go = (url) => wx.navigateTo({ url })
    switch (key) {
      case 'wx-notify':
        go('/pages/notify-settings/notify-settings')
        break
      case 'notify-list':
        go('/pages/notifications/notifications')
        break
      case 'approval':
        go('/pages/approval/approval')
        break
      case 'tasks':
        go('/pages/tasks/tasks')
        break
      case 'all-codes':
        go('/pages/codes/codes')
        break
      case 'my-codes':
        go('/pages/codes/codes?filter=mine')
        break
      case 'sub-codes':
        go('/pages/subscriptions/subscriptions')
        break
      case 'tpl-gen': {
        const app = getApp()
        app.pendingRequest = { openTpl: true }
        wx.switchTab({ url: '/pages/index/index' })
        break
      }
      case 'board':
        go('/pages/stats-board/stats-board')
        break
      case 'records':
        go('/pages/records/records')
        break
      case 'filled':
        go('/pages/filled/filled')
        break
      case 'batch-add':
        go('/pages/batch-add/batch-add')
        break
    }
  },

  onShareAppMessage() {
    return require('../../utils/share').makeShare()
  },
  onShareTimeline() {
    return require('../../utils/share').makeShare()
  },
})

