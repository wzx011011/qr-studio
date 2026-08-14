const workApi = require('../../api/work')
const { listCodes, updateCode } = require('../../api/codes')

Page({
  data: {
    tasks: [],
    codes: [],
    loading: true,
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    Promise.all([workApi.tasks().catch(() => []), listCodes().catch(() => [])])
      .then(([tasks, codes]) => {
        const taskMap = {}
        tasks.forEach((t) => (taskMap[t.id] = t))
        this.setData({
          loading: false,
          tasks: tasks.map((t) => ({
            id: t.id,
            title: t.title || '未命名活码',
            freq: t.taskFreq === 'daily' ? '每日' : '每周',
            done: t.done,
            expected: t.expected,
            state: t.done >= t.expected ? '已完成' : '进行中',
          })),
          codes: codes.map((c) => ({
            id: c.id,
            title: c.title || c.shareCode,
            taskFreq: taskMap[c.id] ? taskMap[c.id].taskFreq : null,
            freqLabel: taskMap[c.id] ? (taskMap[c.id].taskFreq === 'daily' ? '每日' : '每周') : '',
            done: taskMap[c.id] ? taskMap[c.id].done : 0,
          })),
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  // 给码设置/修改周期任务频率
  setFreq(e) {
    const id = e.currentTarget.dataset.id
    wx.showActionSheet({
      itemList: ['每日 1 次', '每周 1 次', '取消周期任务'],
      success: (r) => {
        const freq = r.tapIndex === 0 ? 'daily' : r.tapIndex === 1 ? 'weekly' : null
        updateCode(id, { taskFreq: freq })
          .then(() => {
            wx.showToast({ title: '已更新', icon: 'success' })
            this.load()
          })
          .catch((err) => wx.showToast({ title: (err && err.message) || '失败', icon: 'none' }))
      },
    })
  },

  openCode(e) {
    wx.navigateTo({ url: '/pages/codes-stats/codes-stats?id=' + e.currentTarget.dataset.id })
  },
})
