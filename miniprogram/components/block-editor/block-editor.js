const { BASE_URL } = require('../../config/index')
const { uploadFile } = require('../../api/upload')

let uid = 0
function newId() {
  uid += 1
  return 'b' + Date.now().toString(36) + uid
}

Component({
  properties: {
    blocks: { type: Array, value: [] },
  },

  data: {
    addTypes: [
      { key: 'heading', label: '标题' },
      { key: 'text', label: '文本' },
      { key: 'image', label: '图片' },
      { key: 'button', label: '按钮' },
      { key: 'divider', label: '分隔线' },
    ],
    uploadingIdx: -1,
  },

  observers: {
    blocks(v) {
      // 补齐编辑态字段(wxml 双向绑定需要)
      const patched = (v || []).map((b) => Object.assign({}, b))
      this.setData({ list: patched })
    },
  },

  methods: {
    emit(list) {
      this.setData({ list })
      this.triggerEvent('change', { blocks: list })
    },

    addBlock(e) {
      const type = e.currentTarget.dataset.t
      const list = this.data.list || []
      const base = { id: newId(), type }
      if (type === 'heading') base.text = '标题文字'
      if (type === 'text') base.text = '正文内容'
      if (type === 'image') base.url = ''
      if (type === 'button') {
        base.label = '点击跳转'
        base.href = 'https://'
      }
      list.push(base)
      this.emit(list)
    },

    onField(e) {
      const { idx, field } = e.currentTarget.dataset
      const list = this.data.list
      list[idx][field] = e.detail.value
      this.emit(list)
    },

    removeBlock(e) {
      const idx = e.currentTarget.dataset.idx
      const list = this.data.list
      list.splice(idx, 1)
      this.emit(list)
    },

    moveBlock(e) {
      const { idx, dir } = e.currentTarget.dataset
      const list = this.data.list
      const to = dir === 'up' ? idx - 1 : idx + 1
      if (to < 0 || to >= list.length) return
      const t = list[idx]
      list[idx] = list[to]
      list[to] = t
      this.emit(list)
    },

    chooseImage(e) {
      const idx = e.currentTarget.dataset.idx
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        success: (res) => {
          this.setData({ uploadingIdx: idx })
          uploadFile(res.tempFiles[0].tempFilePath)
            .then((up) => {
              const list = this.data.list
              list[idx].url = BASE_URL + up.fileUrl
              this.emit(list)
            })
            .catch((err) => {
              wx.showToast({ title: (err && err.message) || '上传失败', icon: 'none' })
            })
            .finally(() => this.setData({ uploadingIdx: -1 }))
        },
      })
    },
  },
})
