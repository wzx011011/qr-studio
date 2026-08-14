// 内容模板库:一键填充内容+样式(纯客户端预设,不依赖后端)
// 12 大场景分类(对标草料),套用计数本地累计;「我的模板」本地 CRUD。
const MY_KEY = 'qr-studio-my-templates'
const USE_KEY = 'qr-studio-tpl-use'

const CATEGORIES = [
  { key: '推荐', icon: '🔥' },
  { key: '商品介绍', icon: '🛍️' },
  { key: '签到报名', icon: '📝' },
  { key: '人员管理', icon: '👥' },
  { key: '设备巡检', icon: '🔧' },
  { key: '区域巡查', icon: '🚧' },
  { key: '业务宣传', icon: '📣' },
  { key: '信息收集', icon: '📋' },
  { key: '公告通知', icon: '📢' },
  { key: '名片', icon: '👤' },
  { key: '文件下载', icon: '📄' },
  { key: 'WiFi分享', icon: '📶' },
]

const f = (id, label, type, required, options) => {
  const x = { id, label, type, required: !!required }
  if (options) x.options = options
  return x
}

const TEMPLATES = [
  {
    id: 'url-home',
    name: '官网链接',
    icon: '🔗',
    type: 'url',
    cat: '业务宣传',
    desc: '个人主页/官网跳转',
    recommend: true,
    content: { url: '' },
  },
  {
    id: 'wifi',
    name: 'WiFi 分享',
    icon: '📶',
    type: 'wifi',
    cat: 'WiFi分享',
    desc: '客人扫码连网',
    recommend: true,
    content: { wifi: { ssid: '', password: '', encryption: 'WPA', hidden: false } },
  },
  {
    id: 'vcard-person',
    name: '个人名片',
    icon: '👤',
    type: 'vcard',
    cat: '名片',
    desc: '姓名/电话/微信',
    recommend: true,
    content: { vcard: { name: '', org: '', title: '', phone: '', email: '', url: '', address: '' } },
  },
  {
    id: 'vcard-biz',
    name: '企业名片',
    icon: '🏢',
    type: 'vcard',
    cat: '名片',
    desc: '公司/职位/地址',
    content: { vcard: { name: '', org: '', title: '', phone: '', email: '', url: '', address: '' } },
    style: { fgColor: '#2c7be5' },
  },
  {
    id: 'text-notice',
    name: '公告文本',
    icon: '📢',
    type: 'text',
    cat: '公告通知',
    desc: '活动/注意事项',
    content: { text: '' },
  },
  {
    id: 'page-intro',
    name: '图文介绍页',
    icon: '📰',
    type: 'page',
    cat: '业务宣传',
    desc: '图文混排活码',
    recommend: true,
    content: {},
  },
  {
    id: 'file-manual',
    name: '说明书文件',
    icon: '📄',
    type: 'file',
    cat: '文件下载',
    desc: '扫码下载文档',
    content: {},
  },
  {
    id: 'phone-hotline',
    name: '客服电话',
    icon: '☎️',
    type: 'phone',
    cat: '名片',
    desc: '一键拨号',
    content: { phone: '' },
  },
  {
    id: 'goods-show',
    name: '商品介绍',
    icon: '🛍️',
    type: 'page',
    cat: '商品介绍',
    desc: '商品图文详情页',
    recommend: true,
    content: {},
  },
  {
    id: 'goods-price',
    name: '价目表',
    icon: '🏷️',
    type: 'page',
    cat: '商品介绍',
    desc: '菜单/价目一览',
    content: {},
  },
  {
    id: 'form-signin',
    name: '签到登记',
    icon: '✅',
    type: 'form',
    cat: '签到报名',
    desc: '活动签到/到场登记',
    recommend: true,
    content: {
      fields: [
        f('name', '姓名', 'text', true),
        f('phone', '电话', 'text', true),
        f('people', '人数', 'number'),
        f('note', '备注', 'textarea'),
      ],
    },
  },
  {
    id: 'form-enroll',
    name: '活动报名',
    icon: '🙋',
    type: 'form',
    cat: '签到报名',
    desc: '报名信息收集',
    content: {
      fields: [
        f('name', '姓名', 'text', true),
        f('phone', '联系电话', 'text', true),
        f('session', '参加场次', 'radio', true, ['周六上午', '周六下午', '周日全天']),
        f('remark', '留言', 'textarea'),
      ],
    },
  },
  {
    id: 'form-staff',
    name: '人员信息登记',
    icon: '👥',
    type: 'form',
    cat: '人员管理',
    desc: '员工/会员资料录入',
    content: {
      fields: [
        f('name', '姓名', 'text', true),
        f('dept', '部门', 'select', true, ['行政', '技术', '市场', '运营']),
        f('phone', '手机号', 'text', true),
        f('idno', '证件号后6位', 'text'),
        f('date', '入职日期', 'date'),
      ],
    },
  },
  {
    id: 'form-device',
    name: '设备巡检记录',
    icon: '🔧',
    type: 'form',
    cat: '设备巡检',
    desc: '设备点检/维修上报',
    recommend: true,
    content: {
      fields: [
        f('device', '设备编号', 'text', true),
        f('result', '巡检结果', 'radio', true, ['正常', '异常']),
        f('photo', '现场拍照', 'image', true),
        f('sign', '巡检人签名', 'signature'),
        f('note', '异常说明', 'textarea'),
      ],
    },
  },
  {
    id: 'form-area',
    name: '区域巡查上报',
    icon: '🚧',
    type: 'form',
    cat: '区域巡查',
    desc: '点位巡查/问题上报',
    content: {
      fields: [
        f('area', '巡查区域', 'text', true),
        f('status', '巡查状态', 'radio', true, ['无异常', '有隐患', '需复检']),
        f('photo', '现场照片', 'image'),
        f('note', '情况说明', 'textarea'),
      ],
    },
  },
  {
    id: 'form-survey',
    name: '信息收集表',
    icon: '📋',
    type: 'form',
    cat: '信息收集',
    desc: '问卷/需求征集',
    content: {
      fields: [
        f('name', '称呼', 'text'),
        f('contact', '联系方式', 'text', true),
        f('channel', '了解渠道', 'checkbox', false, ['朋友推荐', '公众号', '线下活动', '搜索引擎']),
        f('advice', '建议', 'textarea'),
      ],
    },
  },
]

// ---------- 使用量 ----------
function loadUse() {
  return wx.getStorageSync(USE_KEY) || {}
}

function bumpUse(id) {
  const m = loadUse()
  m[id] = (m[id] || 0) + 1
  wx.setStorageSync(USE_KEY, m)
  return m
}

/** 使用量文案:草料式「xx 次使用」;无人用过显示「新上架」 */
function usageText(n) {
  return n > 0 ? n + ' 次使用' : '新上架'
}

// ---------- 我的模板 ----------
function listMy() {
  return wx.getStorageSync(MY_KEY) || []
}

function saveMy(tpl) {
  const list = listMy()
  const id = 'my-' + Date.now()
  list.unshift({ id, cat: '我的', desc: '我保存的模板', ...tpl })
  if (list.length > 30) list.length = 30
  wx.setStorageSync(MY_KEY, list)
  return list
}

function removeMy(id) {
  const list = listMy().filter((x) => x.id !== id)
  wx.setStorageSync(MY_KEY, list)
  return list
}

/** 按「官方/我的 + 分类 + 关键词」过滤;cat 为空 = 不限分类(搜索页用) */
function filterTemplates({ source = 'official', cat = '推荐', keyword = '', my = [] } = {}) {
  const kw = String(keyword || '').trim().toLowerCase()
  let list
  if (source === 'my') {
    list = my
  } else if (cat === '推荐') {
    list = TEMPLATES.filter((t) => t.recommend)
  } else if (cat) {
    list = TEMPLATES.filter((t) => t.cat === cat)
  } else {
    list = TEMPLATES.slice()
  }
  if (kw) list = list.filter((t) => (t.name + (t.desc || '') + (t.cat || '')).toLowerCase().indexOf(kw) >= 0)
  return list
}

module.exports = {
  CATEGORIES,
  TEMPLATES,
  loadUse,
  bumpUse,
  usageText,
  listMy,
  saveMy,
  removeMy,
  filterTemplates,
}
