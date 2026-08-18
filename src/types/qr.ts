export type ContentType =
  | 'text' | 'url' | 'wifi' | 'vcard' | 'phone' | 'sms' | 'email'
  | 'file' | 'form' | 'page'
  | 'directory' | 'image' | 'media' | 'empty' | 'wechat'

export type DotType = 'square' | 'dots' | 'rounded' | 'extra-rounded' | 'classy' | 'classy-rounded'
export type CornerSquareType = 'square' | 'dot' | 'extra-rounded'
export type CornerDotType = 'square' | 'dot'
export type ECLevel = 'L' | 'M' | 'Q' | 'H'

export interface WifiState {
  ssid: string
  password: string
  encryption: 'WPA' | 'WEP' | 'nopass'
  hidden: boolean
}

export interface VCardState {
  name: string
  org: string
  title: string
  phone: string
  email: string
  url: string
  address: string
}

export interface ContentState {
  type: ContentType
  text: string
  url: string
  wifi: WifiState
  vcard: VCardState
  phone: string
  smsNumber: string
  smsMessage: string
  emailTo: string
  emailSubject: string
  emailBody: string
}

/** 前景渐变(参考草料美化) */
export interface FgGradient {
  enabled: boolean
  type: 'linear' | 'radial'
  from: string
  to: string
}

export interface StyleState {
  fgColor: string
  bgColor: string
  dotType: DotType
  cornerSquareType: CornerSquareType
  cornerDotType: CornerDotType
  size: number
  margin: number
  ecLevel: ECLevel
  logo: string | null
  logoSize: number
  logoMargin: number
  hideBgDots: boolean
  /** 前景渐变(码点/数据区双色渐变) */
  fgGradient: FgGradient
  /** 定位角独立颜色(为空跟随前景) */
  cornerColor: string | null
  /** 背景图(整码背景) */
  bgImage: string | null
  /** 码下方文字标签(印刷在码图内) */
  labelText: string
  /** 文字标签位置(码上/码中/码下) */
  labelPosition: 'top' | 'middle' | 'bottom'
  /** Logo 图标(emoji,优先于上传图片;与小程序端一致) */
  logoIcon: string
  /** Logo 衬底形状 */
  logoShape: 'square' | 'rounded' | 'circle'
  /** Logo 投影 */
  logoShadow: boolean
  /** 点密度增量(0=自动;>0 码点更密更细,内容过长自动回退) */
  densityAdd: number
}

export interface HistoryItem {
  id: string
  createdAt: number
  typeLabel: string
  snippet: string
  thumb: string
  content: ContentState
  style: StyleState
}

export const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  text: '文本',
  url: '网址',
  wifi: 'WiFi',
  vcard: '名片',
  phone: '电话',
  sms: '短信',
  email: '邮箱',
  file: '文件',
  form: '表单',
  page: '图文页',
  directory: '目录',
  image: '图片',
  media: '音视频',
  empty: '空码',
  wechat: '微信',
}

export const DEFAULT_CONTENT: ContentState = {
  type: 'url',
  text: '',
  url: 'https://cli.im',
  wifi: { ssid: '', password: '', encryption: 'WPA', hidden: false },
  vcard: { name: '', org: '', title: '', phone: '', email: '', url: '', address: '' },
  phone: '',
  smsNumber: '',
  smsMessage: '',
  emailTo: '',
  emailSubject: '',
  emailBody: '',
}

export const DEFAULT_STYLE: StyleState = {
  fgColor: '#1a1a2e',
  bgColor: '#ffffff',
  dotType: 'square',
  cornerSquareType: 'square',
  cornerDotType: 'square',
  size: 600,
  margin: 4,
  ecLevel: 'M',
  logo: null,
  logoSize: 0.35,
  logoMargin: 4,
  hideBgDots: true,
  fgGradient: { enabled: false, type: 'linear', from: '#0ea5e9', to: '#10b981' },
  cornerColor: null,
  bgImage: null,
  labelText: '',
  labelPosition: 'bottom',
  logoIcon: '',
  logoShape: 'rounded',
  logoShadow: false,
  densityAdd: 0,
}

/** 一键美化模板:对 StyleState 的部分覆盖(通常颜色 + 码型) */
export interface StylePreset {
  id: string
  name: string
  style: Partial<StyleState>
}

/** 表单字段类型 */
export type FormFieldType =
  | 'text' | 'textarea' | 'number' | 'radio' | 'checkbox'
  | 'select' | 'date' | 'image' | 'file' | 'signature' | 'location'
  | 'phone' | 'idcard' | 'rating' | 'checklist' | 'heading' | 'region'

export interface FormField {
  id: string
  type: FormFieldType
  label: string
  required?: boolean
  placeholder?: string
  options?: string[]
  /** 图片字段: 烧录时间/定位水印(防作假, 默认开) */
  watermark?: boolean
  /** 图片字段: AI 内容审核(需配置 AI_API_KEY, 默认关) */
  aiReview?: boolean
  /** 显隐规则: 当指定的单选/下拉字段选中 option 时本字段才显示 */
  visibleWhen?: { field: string; option: string }
}

/** 表单填写规则(后端 submit 校验) */
export interface FormSettings {
  /** 每日最多提交次数 */
  maxPerDay?: number
  /** 同一 IP 仅可提交一次(防重复) */
  oncePerUser?: boolean
  /** 仅在此时间段可填(unix 秒) */
  startAt?: number
  endAt?: number
  /** 落地页展示最近提交: 'off' | 'summary' | 'detail' */
  publicRecords?: 'off' | 'summary' | 'detail'
  /** 提交成功提示文案(默认"提交成功，感谢您的填写") */
  afterSubmitText?: string
  /** 提交成功后跳转: 活码 shareCode 或 https:// 链接 */
  afterSubmitLink?: string
  /** 连续收表: 提交后自动清空表单继续收下一位(适合现场登记) */
  continuous?: boolean
}

/** 表单码的内容定义(存入 qr_codes.content) */
export interface FormDefinition {
  fields: FormField[]
  settings?: FormSettings
}

/** 目录码: 一个码汇总多个子码 */
export interface DirectoryItem {
  title: string
  shareCode: string
  note?: string
}
export interface DirectoryContent {
  items: DirectoryItem[]
}

/** 图片码: 单图/多图展示 */
export interface ImageContent {
  images: { url: string; caption?: string }[]
}

/** 文件码: 多文件合并一个码 */
export interface FileContent {
  files: { url: string; name: string; size: number }[]
  /** 单文件时扫码直接打开(自动跳转文件本体) */
  openDirect?: boolean
  /** false=仅在线预览,隐藏下载入口 */
  allowDownload?: boolean
}

/** 音视频码 */
export interface MediaItem {
  url: string
  name: string
  kind: 'video' | 'audio'
}
export interface MediaContent {
  items: MediaItem[]
}

/** 微信码(占位: 小程序参数/公众号跳转, 数据模型就绪) */
export interface WechatContent {
  appId?: string
  path?: string
  name?: string
  note?: string
}

/** 图文页落地页样式 */
export interface PageStyle {
  bgColor?: string
  bgImage?: string
  showNav?: boolean
}

/** 图文页区块类型 */
export type BlockType = 'heading' | 'text' | 'image' | 'button' | 'divider'

export interface HeadingBlock {
  id: string
  type: 'heading'
  text: string
  level?: 1 | 2 | 3
}
export interface TextBlock {
  id: string
  type: 'text'
  text: string
}
export interface ImageBlock {
  id: string
  type: 'image'
  url: string
  caption?: string
}
export interface ButtonBlock {
  id: string
  type: 'button'
  label: string
  href: string
}
export interface DividerBlock {
  id: string
  type: 'divider'
}
export type Block = HeadingBlock | TextBlock | ImageBlock | ButtonBlock | DividerBlock

/** 图文页的内容定义(存入 qr_codes.content) */
export interface PageContent {
  blocks: Block[]
  pageStyle?: PageStyle
}
