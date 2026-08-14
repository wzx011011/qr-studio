Page({
  upgrade() {
    wx.showModal({
      title: '敬请期待',
      content: '在线支付需开通微信支付商户号。当前为个人免费版,全部基础功能可正常使用。',
      showCancel: false,
    })
  },
})
