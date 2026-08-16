Page({
  data: {
    feats: [
      { icon: '🏷️', color: 'c-green', title: '活码', sub: '图案不变,内容随时改' },
      { icon: '📝', color: 'c-blue', title: '表单', sub: '扫码填写,记录管理/审批/导出' },
      { icon: '📊', color: 'c-orange', title: '统计', sub: '扫码趋势/设备/地域分布' },
      { icon: '📥', color: 'c-purple', title: '批量', sub: '批量生成与批量录入' },
      { icon: '👥', color: 'c-cyan', title: '协作', sub: '多人共享管理码(网页版)' },
      { icon: '🔗', color: 'c-gold', title: '开放API', sub: '开发者接口调用(网页版)' },
    ],
  },

  onShareAppMessage() {
    return require('../../utils/share').makeShare()
  },
  onShareTimeline() {
    return require('../../utils/share').makeShare()
  },
})

