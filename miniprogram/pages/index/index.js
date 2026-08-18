const { buildPayload } = require('../../utils/payload')
const { drawQR, getCanvasNode } = require('../../utils/qr-canvas')
const { createCode } = require('../../api/codes')
const { uploadFile } = require('../../api/upload')
const { isLoggedIn } = require('../../utils/auth')
const { request } = require('../../utils/request')
const { shareUrl, BASE_URL } = require('../../config/index')
const tplLib = require('../../utils/templates')

function fmtSize(n) {
  if (!n) return ''
  return n > 1048576 ? (n / 1048576).toFixed(1) + 'M' : Math.round(n / 1024) + 'K'
}
const history = require('../../utils/history')

// 顶部横向标签(草料生码页七标签)
const TABS = [
  { key: 'text', label: '文本' },
  { key: 'url', label: '网址' },
  { key: 'file', label: '文件' },
  { key: 'image', label: '图片' },
  { key: 'media', label: '音视频' },
  { key: 'tpl', label: '模板库' },
  { key: 'decode', label: '解码' },
]

// 内容类型(模板可套用的全部类型;文本/网址之外的类型经模板进入,展示在文本标签下)
const TYPE_LABELS = {
  text: '文本',
  url: '网址',
  wifi: 'WiFi',
  vcard: '名片',
  phone: '电话',
  sms: '短信',
  email: '邮箱',
  file: '文件',
  page: '图文',
  form: '表单',
}

// 表单字段类型(与 H5 FormFiller 支持的类型一致)
const FIELD_TYPES = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'number', label: '数字' },
  { value: 'radio', label: '单选' },
  { value: 'checkbox', label: '多选' },
  { value: 'select', label: '下拉选择' },
  { value: 'date', label: '日期' },
  { value: 'image', label: '拍照/图片' },
  { value: 'file', label: '文件' },
  { value: 'signature', label: '手写签名' },
]
const FIELD_TYPE_LABELS = {}
FIELD_TYPES.forEach((t) => (FIELD_TYPE_LABELS[t.value] = t.label))
const OPTIONABLE = ['radio', 'checkbox', 'select']

/** 给字段补上编辑态展示属性(typeLabel/hasOptions/optionsText) */
function decorateFields(fields) {
  return (fields || []).map((f) => ({
    id: f.id,
    type: f.type,
    label: f.label,
    required: !!f.required,
    placeholder: f.placeholder || '',
    options: f.options || [],
    typeLabel: FIELD_TYPE_LABELS[f.type] || f.type,
    hasOptions: OPTIONABLE.indexOf(f.type) >= 0,
    optionsText: (f.options || []).join(','),
  }))
}

/** 去掉展示属性,只留后端/H5 认识的字段 */
function stripFields(fields) {
  return (fields || []).map((f) => {
    const out = { id: f.id, type: f.type, label: f.label, required: !!f.required }
    if (f.placeholder) out.placeholder = f.placeholder
    if (OPTIONABLE.indexOf(f.type) >= 0 && f.options && f.options.length) out.options = f.options
    return out
  })
}

function defaultContent() {
  return {
    type: 'text',
    text: '',
    url: '',
    wifi: { ssid: '', password: '', encryption: 'WPA', hidden: false },
    vcard: { name: '', org: '', title: '', phone: '', email: '', url: '', address: '' },
    phone: '',
    smsNumber: '',
    smsMessage: '',
    emailTo: '',
    emailSubject: '',
    emailBody: '',
  }
}

Page({
  data: {
    tabs: TABS,
    tab: 'text',
    typeLabel: '文本',
    // 内容状态
    type: 'text',
    content: defaultContent(),
    style: {
      fgColor: '#1a1a2e',
      bgColor: '#ffffff',
      margin: 2,
      ecLevel: 'M',
      dotType: 'square',
      cornerSquareType: 'square',
      cornerDotType: 'square',
      logo: '',
      logoIcon: '',
      logoSize: 0.35,
      logoMargin: 8,
      logoShape: 'rounded',
      logoShadow: false,
      fgGradient: { enabled: false, type: 'linear', from: '#0ea5e9', to: '#10b981' },
      cornerColor: '',
      bgImage: '',
      labelText: '',
      labelPosition: 'bottom',
      densityAdd: 0,
    },
    hasCode: false,
    savedShareCode: '',
    savedUrl: '',
    // 文件/图片/音视频
    fileMetas: [],
    imageList: [],
    mediaMeta: null,
    // 图文(高级编辑)
    pageTitle: '',
    pageBlocks: [],
    advEdit: false,
    // 表单模板
    formTitle: '',
    formFields: [],
    fieldTypes: FIELD_TYPES,
    wifiEnc: ['WPA', 'WEP', 'nopass'],
    // 模板库
    tplSource: 'official',
    tplCat: '推荐',
    tplKeyword: '',
    cats: tplLib.CATEGORIES,
    tplList: [],
    myTemplates: [],
    useMap: {},
    // 解码
    decodeBusy: false,
    decodeImg: '',
    decodeResult: '',
    decodeIsUrl: false,
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 })
    }
    const app = getApp()
    // 美化编辑器返回:应用样式并重绘
    if (app && app.beautifyResult) {
      const r = app.beautifyResult
      app.beautifyResult = null
      if (r.logoLocal) this.logoLocal = r.logoLocal
      if (r.bgLocal) this.bgLocal = r.bgLocal
      this.setData({ style: r.style })
      this.render(r.payload)
      return
    }
    // 首页/其他页丢来的模板套用请求
    if (app && app.pendingRequest) {
      const req = app.pendingRequest
      app.pendingRequest = null
      if (req.tplId) {
        const tpl = tplLib.TEMPLATES.find((t) => t.id === req.tplId)
        if (tpl) this.applyTemplateById(tpl.id)
      } else if (req.openTpl) {
        this.setData({ tab: 'tpl' })
        this.refreshTpl()
      } else if (req.cat) {
        this.setData({ tab: 'tpl', tplCat: req.cat })
        this.refreshTpl()
      }
    } else {
      this.refreshTpl()
    }
  },

  // ---------- 顶部标签切换 ----------
  switchTypeTab(e) {
    const key = e.currentTarget.dataset.tab
    const patch = { tab: key }
    // 文本/网址标签直接切内容类型;其他标签保留当前内容状态
    if (key === 'text' || key === 'url') {
      patch.type = key
      patch.typeLabel = TYPE_LABELS[key]
      patch['content.type'] = key
      patch.hasCode = false
      patch.savedShareCode = ''
      patch.advEdit = false
    }
    this.setData(patch)
    if (key === 'text' || key === 'url') this.computeAndRender()
  },

  clearTplType() {
    this.setData({ type: 'text', typeLabel: '文本', 'content.type': 'text', formFields: [], hasCode: false })
    this.computeAndRender()
  },

  // ---------- 输入 ----------
  onInput(e) {
    this.setData({ ['content.' + e.currentTarget.dataset.path]: e.detail.value })
    this.computeAndRender()
  },

  onFormTitle(e) {
    this.setData({ formTitle: e.detail.value })
  },

  // ---------- 表单字段编辑 ----------
  onFieldLabel(e) {
    const idx = e.currentTarget.dataset.idx
    this.setData({ ['formFields[' + idx + '].label']: e.detail.value })
  },

  toggleFieldRequired(e) {
    const idx = e.currentTarget.dataset.idx
    this.setData({ ['formFields[' + idx + '].required']: e.detail.value })
  },

  onFieldType(e) {
    const idx = e.currentTarget.dataset.idx
    const t = FIELD_TYPES[Number(e.detail.value)]
    if (!t) return
    const patch = { ['formFields[' + idx + '].type']: t.value, ['formFields[' + idx + '].typeLabel']: t.label }
    const hasOptions = OPTIONABLE.indexOf(t.value) >= 0
    patch['formFields[' + idx + '].hasOptions'] = hasOptions
    if (hasOptions) {
      const cur = this.data.formFields[idx].options
      const opts = cur && cur.length ? cur : ['选项1', '选项2']
      patch['formFields[' + idx + '].options'] = opts
      patch['formFields[' + idx + '].optionsText'] = opts.join(',')
    }
    this.setData(patch)
  },

  onFieldOptions(e) {
    const idx = e.currentTarget.dataset.idx
    const text = e.detail.value
    const options = text.split(/[,，、\n]/).map((s) => s.trim()).filter(Boolean)
    this.setData({
      ['formFields[' + idx + '].optionsText']: text,
      ['formFields[' + idx + '].options']: options,
    })
  },

  addField(e) {
    const t = FIELD_TYPES[Number(e.detail.value)]
    if (!t) return
    const list = this.data.formFields.slice()
    const f = { id: 'f' + Date.now().toString(36) + Math.floor(Math.random() * 100), type: t.value, label: t.label, required: false, options: [] }
    if (OPTIONABLE.indexOf(t.value) >= 0) f.options = ['选项1', '选项2']
    list.push(f)
    this.setData({ formFields: decorateFields(list) })
  },

  removeField(e) {
    const idx = e.currentTarget.dataset.idx
    const list = this.data.formFields.slice()
    list.splice(idx, 1)
    this.setData({ formFields: decorateFields(list) })
  },

  moveField(e) {
    const { idx, dir } = e.currentTarget.dataset
    const i = Number(idx)
    const to = dir === 'up' ? i - 1 : i + 1
    const list = this.data.formFields.slice()
    if (to < 0 || to >= list.length) return
    const t = list[i]
    list[i] = list[to]
    list[to] = t
    this.setData({ formFields: decorateFields(list) })
  },

  setWifiEnc(e) {
    this.setData({ 'content.wifi.encryption': e.currentTarget.dataset.enc })
    this.computeAndRender()
  },

  // ---------- 美化编辑器 ----------
  openBeautify() {
    if (!this.lastPayload) {
      wx.showToast({ title: '请先生成二维码', icon: 'none' })
      return
    }
    const app = getApp()
    app.pendingBeautify = { payload: this.lastPayload, style: this.data.style, from: 'index' }
    wx.navigateTo({ url: '/pages/beautify/beautify' })
  },

  // 粘贴文本(草料式快捷键)
  pasteText() {
    wx.getClipboardData({
      success: (r) => {
        const t = String(r.data || '').trim()
        if (!t) {
          wx.showToast({ title: '剪贴板是空的', icon: 'none' })
          return
        }
        this.setData({ type: 'text', typeLabel: '文本', 'content.type': 'text', 'content.text': t, tab: 'text' })
        this.computeAndRender()
      },
    })
  },

  // 高级编辑 = 图文混排(展开编辑器)
  openAdvEdit() {
    this.setData({ advEdit: true, type: 'page', typeLabel: '图文', hasCode: false })
  },

  onPageTitle(e) {
    this.setData({ pageTitle: e.detail.value })
  },

  onBlocksChange(e) {
    this.setData({ pageBlocks: e.detail.blocks })
  },

  // ---------- 生成 ----------
  computeAndRender() {
    if (['file', 'page', 'form'].indexOf(this.data.type) >= 0) return
    const payload = buildPayload(this.data.content)
    if (!payload) {
      this.setData({ hasCode: false })
      return
    }
    this.render(payload)
  },

  onGenerate() {
    const type = this.data.type
    if (type === 'form') {
      this.saveToCloud()
      return
    }
    if (type === 'page') {
      if (!this.data.advEdit) this.setData({ advEdit: true })
      if (!(this.data.pageBlocks || []).length) {
        wx.showToast({ title: '请先添加内容区块', icon: 'none' })
        return
      }
      this.savePageCode()
      return
    }
    if (type === 'file') {
      this.uploadAndSave()
      return
    }
    const payload = buildPayload(this.data.content)
    if (!payload) {
      wx.showToast({ title: this.data.tab === 'url' ? '请输入网址' : '请输入内容', icon: 'none' })
      return
    }
    this.render(payload)
  },

  render(payload) {
    this.lastPayload = payload
    getCanvasNode(this, '#qrCanvas')
      .then((res) => {
        const s = this.data.style
        // logoLocal 是刚上传的本地临时图(画布立即可绘);style.logo 为云端地址,兜底
        this.renderDone = drawQR(res.node, {
          text: payload,
          size: 600,
          margin: s.margin,
          fgColor: s.fgColor,
          bgColor: s.bgColor,
          ecLevel: s.ecLevel,
          dotType: s.dotType,
          cornerSquareType: s.cornerSquareType,
          cornerDotType: s.cornerDotType,
          logo: this.logoLocal || s.logo || '',
          logoIcon: s.logoIcon || '',
          logoSize: s.logoSize,
          logoMargin: s.logoMargin,
          logoShape: s.logoShape,
          logoShadow: s.logoShadow,
          fgGradient: s.fgGradient,
          cornerColor: s.cornerColor || '',
          bgImage: this.bgLocal || s.bgImage || '',
          labelText: s.labelText || '',
          labelPosition: s.labelPosition || 'bottom',
          densityAdd: s.densityAdd || 0,
        })
        this.setData({ hasCode: true })
      })
      .catch(() => {})
  },

  // ---------- 保存 ----------
  saveImage() {
    if (!this.data.hasCode) return
    Promise.resolve(this.renderDone).then(() => {
      getCanvasNode(this, '#qrCanvas').then((res) => {
      wx.canvasToTempFilePath({
        canvas: res.node,
        success: (r) => {
          wx.saveImageToPhotosAlbum({
            filePath: r.tempFilePath,
            success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
            fail: (err) => {
              const msg = String(err.errMsg || '')
              if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
                wx.showModal({
                  title: '需要相册权限',
                  content: '请在设置中开启"保存到相册"权限',
                  confirmText: '去设置',
                  success: (m) => {
                    if (m.confirm) wx.openSetting()
                  },
                })
              }
            },
          })
        },
      })
      })
    })
  },

  copyLink() {
    if (!this.data.savedUrl) return
    wx.setClipboardData({ data: this.data.savedUrl })
  },

  needLogin(cb) {
    if (isLoggedIn()) return true
    wx.showModal({
      title: '需要登录',
      content: '登录后可生成活码并管理扫码统计',
      confirmText: '去登录',
      success: (r) => {
        if (r.confirm) wx.navigateTo({ url: '/pages/login/login' })
      },
    })
    return false
  },

  saveToCloud() {
    if (!this.needLogin()) return
    if (this.data.type === 'file') {
      this.uploadAndSave()
      return
    }
    if (this.data.type === 'page') {
      this.savePageCode()
      return
    }
    if (this.data.type === 'form') {
      this.saveFormCode()
      return
    }
    const payload = buildPayload(this.data.content)
    if (!payload) {
      wx.showToast({ title: '请先填写内容', icon: 'none' })
      return
    }

    // 内容安全预检(独立接口,不阻断 H5)
    wx.showLoading({ title: '检测中', mask: true })
    request({ url: '/api/wx/check-content', method: 'POST', data: { content: payload } })
      .catch(() => ({ suggest: 'pass' }))
      .then((r) => {
        if (r.suggest === 'risk') {
          wx.hideLoading()
          wx.showToast({ title: '内容含违规信息', icon: 'none' })
          return
        }
        wx.showLoading({ title: '保存中', mask: true })
        createCode({ type: this.data.type, content: this.data.content, style: this.data.style })
          .then((code) => {
            wx.hideLoading()
            this.applySaved(code)
            wx.showToast({ title: '已存为活码', icon: 'success' })
          })
          .catch((e) => {
            wx.hideLoading()
            wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
          })
      })
  },

  applySaved(code) {
    const url = shareUrl(code.shareCode)
    this.setData({ savedShareCode: code.shareCode, savedUrl: url })
    this.render(url)
  },

  savePageCode() {
    const blocks = this.data.pageBlocks || []
    if (!blocks.length) {
      wx.showToast({ title: '请先添加内容区块', icon: 'none' })
      return
    }
    const texts = blocks
      .map((b) => b.text || b.label || b.caption || '')
      .filter(Boolean)
      .join('\n')
    wx.showLoading({ title: '检测中', mask: true })
    request({ url: '/api/wx/check-content', method: 'POST', data: { content: texts } })
      .catch(() => ({ suggest: 'pass' }))
      .then((r) => {
        if (r.suggest === 'risk') {
          wx.hideLoading()
          wx.showToast({ title: '内容含违规信息', icon: 'none' })
          return
        }
        wx.showLoading({ title: '保存中', mask: true })
        createCode({
          type: 'page',
          title: this.data.pageTitle || '图文页',
          content: { blocks },
          style: this.data.style,
        })
          .then((code) => {
            wx.hideLoading()
            this.applySaved(code)
            wx.showToast({ title: '已存为活码', icon: 'success' })
          })
          .catch((e) => {
            wx.hideLoading()
            wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
          })
      })
  },

  // 表单模板 → 表单活码(扫码进入 H5 填写)
  saveFormCode() {
    if (!this.data.formFields.length) {
      wx.showToast({ title: '请先添加表单字段', icon: 'none' })
      return
    }
    wx.showLoading({ title: '保存中', mask: true })
    createCode({
      type: 'form',
      title: this.data.formTitle || '表单',
      content: { fields: stripFields(this.data.formFields) },
      style: this.data.style,
    })
      .then((code) => {
        wx.hideLoading()
        this.applySaved(code)
        wx.showToast({ title: '已存为活码', icon: 'success' })
      })
      .catch((e) => {
        wx.hideLoading()
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
      })
  },

  // ---------- 文件(多文件合并一个码) ----------
  chooseFile() {
    wx.showActionSheet({
      itemList: ['📁 从微信聊天选择(文档/压缩包等)', '🖼️ 从手机相册选择(图片/视频)'],
      success: (r) => {
        if (r.tapIndex === 0) this.pickFromChat()
        else if (r.tapIndex === 1) this.pickFromAlbum()
      },
      fail: () => {},
    })
  },

  // 多次选择是追加语义:与已有列表合并(同名同大小去重),总共上限 20
  appendFiles(items) {
    const merged = [...(this.data.fileMetas || []), ...items]
      .filter((m, i, arr) => arr.findIndex((x) => x.fileName === m.fileName && x.fileSize === m.fileSize) === i)
      .slice(0, 20)
    this.setData({ fileMetas: merged })
  },

  pickFromChat() {
    wx.chooseMessageFile({
      count: 9,
      success: (res) => {
        this.appendFiles(res.tempFiles.map((f) => ({ path: f.path, fileName: f.name, fileSize: f.size, sizeText: fmtSize(f.size) })))
      },
    })
  },

  pickFromAlbum() {
    wx.chooseMedia({
      count: 9,
      mediaType: ['image', 'video'],
      success: (res) => {
        const d = new Date()
        const p = (n) => (n < 10 ? '0' + n : n)
        const stamp = '' + (d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes())
        this.appendFiles(res.tempFiles.map((f, i) => {
          const isVideo = f.fileType === 'video'
          const name =
            (isVideo ? '相册视频_' : '相册图片_') + stamp + '_' + (i + 1) + (isVideo ? '.mp4' : '.jpg')
          return { path: f.tempFilePath, fileName: name, fileSize: f.size, sizeText: fmtSize(f.size) }
        }))
      },
    })
  },

  removeFileItem(e) {
    const idx = e.currentTarget.dataset.idx
    const list = this.data.fileMetas
    list.splice(idx, 1)
    this.setData({ fileMetas: list })
  },

  uploadAndSave() {
    if (!this.needLogin()) return
    const metas = this.data.fileMetas || []
    if (!metas.length) {
      wx.showToast({ title: '请先选择文件', icon: 'none' })
      return
    }
    wx.showLoading({ title: '上传中 0/' + metas.length, mask: true })
    const uploaded = []
    const next = (i) => {
      if (i >= metas.length) {
        wx.showLoading({ title: '保存中', mask: true })
        createCode({
          type: 'file',
          title: metas.length > 1 ? metas.length + ' 个文件' : metas[0].fileName,
          fileUrl: uploaded[0].fileUrl,
          fileName: uploaded[0].fileName,
          fileSize: uploaded[0].fileSize,
          content: { files: uploaded.map((u) => ({ url: u.fileUrl, name: u.fileName, size: u.fileSize })) },
          style: this.data.style,
        })
          .then((code) => {
            wx.hideLoading()
            this.applySaved(code)
            wx.showToast({ title: '已存为活码', icon: 'success' })
          })
          .catch((e) => {
            wx.hideLoading()
            wx.showToast({ title: (e && e.message) || '失败', icon: 'none' })
          })
        return
      }
      wx.showLoading({ title: '上传中 ' + (i + 1) + '/' + metas.length, mask: true })
      uploadFile(metas[i].path, metas[i].fileName)
        .then((up) => {
          uploaded.push(up)
          next(i + 1)
        })
        .catch(() => {
          wx.hideLoading()
          wx.showToast({ title: '第 ' + (i + 1) + ' 个文件上传失败', icon: 'none' })
        })
    }
    next(0)
  },

  // ---------- 图片码 ----------
  chooseImages() {
    wx.chooseMedia({
      count: 9,
      mediaType: ['image'],
      success: (res) => {
        this.setData({ imageList: res.tempFiles.map((f) => ({ path: f.tempFilePath })) })
      },
    })
  },

  removeImage(e) {
    const idx = e.currentTarget.dataset.idx
    const list = this.data.imageList
    list.splice(idx, 1)
    this.setData({ imageList: list })
  },

  previewImage(e) {
    wx.previewImage({ current: e.currentTarget.dataset.path, urls: this.data.imageList.map((x) => x.path) })
  },

  generateImageCode() {
    if (!this.needLogin()) return
    if (!this.data.imageList.length) {
      wx.showToast({ title: '请先选择图片', icon: 'none' })
      return
    }
    wx.showLoading({ title: '上传图片中', mask: true })
    const uploads = this.data.imageList.map((x) => uploadFile(x.path))
    Promise.all(uploads)
      .then((ups) => {
        wx.showLoading({ title: '保存中', mask: true })
        const blocks = ups.map((up) => ({ id: 'img' + Math.random().toString(36).slice(2, 9), type: 'image', url: BASE_URL + up.fileUrl }))
        return createCode({ type: 'page', title: '图片', content: { blocks }, style: this.data.style })
      })
      .then((code) => {
        wx.hideLoading()
        this.applySaved(code)
        wx.showToast({ title: '已存为活码', icon: 'success' })
      })
      .catch((e) => {
        wx.hideLoading()
        wx.showToast({ title: (e && e.message) || '上传失败', icon: 'none' })
      })
  },

  // ---------- 音视频码 ----------
  chooseVideo() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      success: (res) => {
        const f = res.tempFiles[0]
        this.setData({
          mediaMeta: { kind: 'video', path: f.tempFilePath, fileName: '视频.mp4', fileSize: f.size },
        })
      },
    })
  },

  chooseAudio() {
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['mp3', 'wav', 'm4a', 'aac', 'flac'],
      success: (res) => {
        const f = res.tempFiles[0]
        this.setData({ mediaMeta: { kind: 'audio', path: f.path, fileName: f.name, fileSize: f.size } })
      },
    })
  },

  generateMediaCode() {
    if (!this.needLogin()) return
    const meta = this.data.mediaMeta
    if (!meta) {
      wx.showToast({ title: '请先选择视频或音频', icon: 'none' })
      return
    }
    wx.showLoading({ title: '上传中', mask: true })
    uploadFile(meta.path)
      .then((up) => {
        wx.showLoading({ title: '保存中', mask: true })
        return createCode({
          type: 'file',
          title: meta.fileName,
          fileUrl: up.fileUrl,
          fileName: meta.fileName,
          fileSize: meta.fileSize || up.fileSize,
          style: this.data.style,
        })
      })
      .then((code) => {
        wx.hideLoading()
        this.applySaved(code)
        wx.showToast({ title: '已存为活码', icon: 'success' })
      })
      .catch((e) => {
        wx.hideLoading()
        wx.showToast({ title: (e && e.message) || '上传失败', icon: 'none' })
      })
  },

  // ---------- 模板库 ----------
  refreshTpl() {
    this.setData({
      myTemplates: tplLib.listMy(),
      useMap: tplLib.loadUse(),
    })
    this.filterTpl()
  },

  filterTpl() {
    const list = tplLib.filterTemplates({
      source: this.data.tplSource,
      cat: this.data.tplCat,
      keyword: this.data.tplKeyword,
      my: this.data.myTemplates,
    })
    const useMap = this.data.useMap
    this.setData({
      tplList: list.map((t) => {
        const n = useMap[t.id] || 0
        return { ...t, usage: tplLib.usageText(n) }
      }),
    })
  },

  setTplSource(e) {
    this.setData({ tplSource: e.currentTarget.dataset.s })
    this.filterTpl()
  },

  setTplCat(e) {
    this.setData({ tplCat: e.currentTarget.dataset.c })
    this.filterTpl()
  },

  onTplSearch(e) {
    this.setData({ tplKeyword: e.detail.value })
    this.filterTpl()
  },

  applyTplItem(e) {
    this.applyTemplateById(e.currentTarget.dataset.id)
  },

  applyTemplateById(id) {
    const all = tplLib.TEMPLATES.concat(this.data.myTemplates.length ? this.data.myTemplates : tplLib.listMy())
    const tpl = all.find((t) => t.id === id)
    if (!tpl) return
    tplLib.bumpUse(tpl.id)

    // 文件/图文/表单走专属流程,其余类型在文本标签下渲染表单
    if (tpl.type === 'file') {
      this.setData({ tab: 'file', fileMetas: [] })
      wx.showToast({ title: '已套用「' + tpl.name + '」', icon: 'none' })
      return
    }
    if (tpl.type === 'form') {
      this.setData({
        tab: 'text',
        type: 'form',
        typeLabel: '表单',
        formTitle: tpl.name,
        formFields: decorateFields((tpl.content && tpl.content.fields) || []),
        hasCode: false,
        savedShareCode: '',
      })
      wx.showToast({ title: '已套用「' + tpl.name + '」,字段可编辑', icon: 'none' })
      return
    }

    const content = defaultContent()
    content.type = tpl.type
    Object.keys(tpl.content || {}).forEach((k) => {
      content[k] = tpl.content[k]
    })
    const style = Object.assign(
      {
        fgColor: '#1a1a2e',
        bgColor: '#ffffff',
        margin: 2,
        ecLevel: 'M',
        dotType: 'square',
        cornerSquareType: 'square',
        cornerDotType: 'square',
        // Logo 与高级美化(渐变/定位角色/背景图/标签/密度)不被模板覆盖,与网页版模板行为一致
        logo: this.data.style.logo,
        logoIcon: this.data.style.logoIcon,
        logoSize: this.data.style.logoSize,
        logoMargin: this.data.style.logoMargin,
        logoShape: this.data.style.logoShape,
        logoShadow: this.data.style.logoShadow,
        fgGradient: this.data.style.fgGradient,
        cornerColor: this.data.style.cornerColor,
        bgImage: this.data.style.bgImage,
        labelText: this.data.style.labelText,
        labelPosition: this.data.style.labelPosition,
        densityAdd: this.data.style.densityAdd,
      },
      tpl.style || {},
    )
    this.setData({
      tab: 'text',
      type: tpl.type,
      typeLabel: TYPE_LABELS[tpl.type] || tpl.type,
      content,
      style,
      hasCode: false,
      savedShareCode: '',
      fileMetas: [],
      pageTitle: '',
      pageBlocks: [],
      advEdit: tpl.type === 'page',
    })
    wx.showToast({ title: '已套用「' + tpl.name + '」', icon: 'none' })
    if (tpl.type !== 'page') this.computeAndRender()
    this.refreshTpl()
  },

  removeMyTpl(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除模板',
      content: '确定删除这个我的模板吗?',
      success: (r) => {
        if (r.confirm) {
          tplLib.removeMy(id)
          this.refreshTpl()
        }
      },
    })
  },

  // 存为我的模板(当前文本类内容)
  saveMyTemplate() {
    const d = this.data
    let name = ''
    let content = null
    if (d.type === 'text' && d.content.text) {
      name = d.content.text.slice(0, 10)
      content = { text: d.content.text }
    } else if (d.type === 'url' && d.content.url) {
      name = d.content.url.slice(0, 16)
      content = { url: d.content.url }
    } else if (d.type === 'form' && d.formFields.length) {
      name = d.formTitle || '我的表单'
      content = { fields: stripFields(d.formFields) }
    }
    if (!content) {
      wx.showToast({ title: '先填写内容再保存模板', icon: 'none' })
      return
    }
    tplLib.saveMy({ name, icon: '⭐️', type: d.type, content })
    this.refreshTpl()
    wx.showToast({ title: '已存入我的模板', icon: 'success' })
  },

  // ---------- 解码(相册图片 → jsQR) ----------
  chooseDecodeImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      success: (res) => this.decodeImage(res.tempFiles[0].tempFilePath),
    })
  },

  decodeImage(path) {
    this.setData({ decodeBusy: true, decodeImg: path, decodeResult: '', decodeIsUrl: false })
    const img = wx.createOffscreenCanvas({ type: '2d' }).createImage()
    img.onload = () => {
      try {
        const w = img.width
        const h = img.height
        const canvas = wx.createOffscreenCanvas({ type: '2d', width: w, height: h })
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, w, h)
        const data = ctx.getImageData(0, 0, w, h)
        const jsQR = require('jsqr')
        const res = jsQR(data.data, w, h)
        if (res && res.data) {
          const isUrl = /^https?:\/\//i.test(res.data)
          this.setData({ decodeBusy: false, decodeResult: res.data, decodeIsUrl: isUrl })
          history.add({ kind: 'decode', text: res.data, title: isUrl ? '网址' : '文本', typeLabel: '解码' })
        } else {
          this.setData({ decodeBusy: false })
          wx.showToast({ title: '未识别到二维码', icon: 'none' })
        }
      } catch (e) {
        this.setData({ decodeBusy: false })
        wx.showToast({ title: '识别失败', icon: 'none' })
      }
    }
    img.onerror = () => {
      this.setData({ decodeBusy: false })
      wx.showToast({ title: '图片加载失败', icon: 'none' })
    }
    img.src = path
  },

  copyDecode() {
    if (!this.data.decodeResult) return
    wx.setClipboardData({ data: this.data.decodeResult })
  },

  openDecode() {
    const r = this.data.decodeResult
    if (!r) return
    wx.setClipboardData({
      data: r,
      success: () => {
        wx.showModal({
          title: '链接已复制',
          content: '小程序暂不能直接打开外链,已复制到剪贴板,请到浏览器粘贴打开',
          showCancel: false,
        })
      },
    })
  },

  onShareAppMessage() {
    return require('../../utils/share').makeShare()
  },
  onShareTimeline() {
    return require('../../utils/share').makeShare()
  },
})

