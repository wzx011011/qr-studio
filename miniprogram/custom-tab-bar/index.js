// 自定义 tabBar:普通 4-tab(首页/生码/工作台/我),草料绿选中态
Component({
  data: {
    selected: 0,
    color: '#9AA0A8',
    selectedColor: '#07C160',
    list: [
      { pagePath: '/pages/home/home', text: '首页', icon: '/images/tab/home-off.png', iconOn: '/images/tab/home-on.png' },
      { pagePath: '/pages/index/index', text: '生码', icon: '/images/tab/gen-off.png', iconOn: '/images/tab/gen-on.png' },
      { pagePath: '/pages/work/work', text: '工作台', icon: '/images/tab/work-off.png', iconOn: '/images/tab/work-on.png' },
      { pagePath: '/pages/me/me', text: '我', icon: '/images/tab/me-off.png', iconOn: '/images/tab/me-on.png' },
    ],
  },

  methods: {
    switchTab(e) {
      const path = e.currentTarget.dataset.path
      wx.switchTab({ url: path })
    },
  },
})
