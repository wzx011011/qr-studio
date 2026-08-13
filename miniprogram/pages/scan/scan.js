Page({
  data: {
    result: '',
    isUrl: false,
  },

  handleScan() {
    wx.scanCode({
      onlyFromCamera: false, // 允许从相册选择
      scanType: ['qrCode', 'barCode'],
      success: (res) => {
        const r = res.result || ''
        this.setData({ result: r, isUrl: /^https?:\/\//i.test(r) })
      },
      fail: () => {}, // 用户取消,不提示
    })
  },

  copyResult() {
    wx.setClipboardData({
      data: this.data.result,
      success: () => wx.showToast({ title: '已复制', icon: 'success' }),
    })
  },
})
