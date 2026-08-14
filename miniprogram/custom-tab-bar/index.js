// 自定义 tabBar:两端普通 tab + 中间凸起的大扫码按钮(草料式核心动作悬浮)
Component({
  data: {
    selected: 0,
    color: '#9AA0A8',
    selectedColor: '#4C6EF5',
    list: [
      { pagePath: '/pages/index/index', text: '生成', icon: '/images/tab/gen-off.png', iconOn: '/images/tab/gen-on.png' },
      { pagePath: '/pages/scan/scan', special: true },
      { pagePath: '/pages/codes/codes', text: '我的', icon: '/images/tab/me-off.png', iconOn: '/images/tab/me-on.png' },
    ],
  },

  methods: {
    switchTab(e) {
      const path = e.currentTarget.dataset.path
      wx.switchTab({ url: path })
    },
  },
})
