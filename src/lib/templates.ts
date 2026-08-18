import type { Block, ContentType, FormDefinition, StyleState } from '@/types/qr'

/** 行业模板: 一键套用表单字段/图文页区块 */
export interface IndustryTemplate {
  id: string
  name: string
  desc: string
  icon: string
  type: ContentType
  formDef?: FormDefinition
  blocks?: Block[]
  style?: Partial<StyleState>
}

const f = (id: string, label: string, type: FormDefinition['fields'][number]['type'], extra: Partial<FormDefinition['fields'][number]> = {}) =>
  ({ id, label, type, ...extra })

const b = (block: Block): Block => block

export const INDUSTRY_TEMPLATES: IndustryTemplate[] = [
  {
    id: 'device-inspection',
    name: '设备巡检',
    desc: '一机一码,巡检拍照防作假',
    icon: '🔧',
    type: 'form',
    formDef: {
      fields: [
        f('dev', '设备名称', 'text', { required: true }),
        f('no', '设备编号', 'text'),
        f('inspector', '巡检人', 'text', { required: true }),
        f('status', '运行状态', 'radio', { options: ['正常', '异常'], required: true }),
        f('photo', '现场拍照', 'image', { required: true, watermark: true }),
        f('note', '异常说明', 'textarea', { placeholder: '运行异常时必填' }),
        f('sign', '巡检签名', 'signature'),
      ],
    },
  },
  {
    id: 'checkin',
    name: '活动签到',
    desc: '扫码签到,名单实时汇总',
    icon: '📝',
    type: 'form',
    formDef: {
      fields: [
        f('name', '姓名', 'text', { required: true }),
        f('phone', '手机', 'text', { required: true }),
        f('org', '公司/单位', 'text'),
        f('title', '职位', 'text'),
      ],
    },
  },
  {
    id: 'visitor',
    name: '出入登记',
    desc: '访客扫码登记,拍照留底',
    icon: '🚪',
    type: 'form',
    formDef: {
      fields: [
        f('name', '姓名', 'text', { required: true }),
        f('phone', '电话', 'text', { required: true }),
        f('idcard', '证件号', 'text'),
        f('host', '被访人', 'text', { required: true }),
        f('reason', '来访事由', 'text'),
        f('photo', '现场拍照', 'image', { watermark: true }),
      ],
    },
  },
  {
    id: 'feedback',
    name: '意见反馈',
    desc: '投诉建议报修,分类收集',
    icon: '💬',
    type: 'form',
    formDef: {
      fields: [
        f('kind', '反馈类型', 'radio', { options: ['建议', '投诉', '报修', '表扬'], required: true }),
        f('content', '详细内容', 'textarea', { required: true }),
        f('contact', '联系方式', 'text', { placeholder: '选填,便于回复' }),
      ],
    },
  },
  {
    id: 'meeting',
    name: '会议室预约',
    desc: '扫码预约,防止撞期',
    icon: '📅',
    type: 'form',
    formDef: {
      fields: [
        f('room', '会议室', 'select', { options: ['第一会议室', '第二会议室', '洽谈室'], required: true }),
        f('date', '日期', 'date', { required: true }),
        f('slot', '时段', 'radio', { options: ['上午', '下午'], required: true }),
        f('name', '预约人', 'text', { required: true }),
        f('dept', '部门', 'text'),
      ],
    },
  },
  {
    id: 'product-intro',
    name: '产品介绍',
    desc: '图文展示+咨询按钮',
    icon: '📦',
    type: 'page',
    blocks: [
      b({ id: 't1', type: 'heading', text: '产品名称', level: 1 }),
      b({ id: 'p1', type: 'text', text: '在此填写产品简介:一句话说明产品是什么、解决什么问题。' }),
      b({ id: 'i1', type: 'image', url: '', caption: '产品图片' }),
      b({ id: 't2', type: 'heading', text: '产品特点', level: 2 }),
      b({ id: 'p2', type: 'text', text: '· 特点一\n· 特点二\n· 特点三' }),
      b({ id: 'btn', type: 'button', label: '咨询购买', href: 'tel:' }),
    ],
    style: { fgColor: '#1a1a2e', dotType: 'rounded' },
  },
  {
    id: 'tour-guide',
    name: '旅游导览',
    desc: '景点讲解图文页',
    icon: '🏞️',
    type: 'page',
    blocks: [
      b({ id: 't1', type: 'heading', text: '景点名称', level: 1 }),
      b({ id: 'i1', type: 'image', url: '', caption: '景点照片' }),
      b({ id: 'p1', type: 'text', text: '在此填写景点讲解词:历史背景、游览建议、开放时间等。' }),
      b({ id: 'd1', type: 'divider' }),
      b({ id: 't2', type: 'heading', text: '温馨提示', level: 3 }),
      b({ id: 'p2', type: 'text', text: '· 请勿触摸文物\n· 注意脚下安全' }),
    ],
    style: { fgColor: '#047857', dotType: 'classy' },
  },
  {
    id: 'name-card',
    name: '电子工牌',
    desc: '员工信息+联系方式',
    icon: '🪪',
    type: 'page',
    blocks: [
      b({ id: 't1', type: 'heading', text: '姓名', level: 1 }),
      b({ id: 'p1', type: 'text', text: '职位 · 部门' }),
      b({ id: 'd1', type: 'divider' }),
      b({ id: 'btn1', type: 'button', label: '拨打电话', href: 'tel:' }),
      b({ id: 'btn2', type: 'button', label: '发邮件', href: 'mailto:' }),
    ],
    style: { fgColor: '#1d4ed8', dotType: 'dots' },
  },
  {
    id: 'wechat-group',
    name: '微信群活码',
    desc: '上传群二维码图,过期换图码不变',
    icon: '👥',
    type: 'image',
    style: { fgColor: '#07c160', dotType: 'rounded', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' },
  },
  {
    id: 'url-hub',
    name: '网址聚合导航',
    desc: '一个码汇总官网/商城/公众号',
    icon: '🧭',
    type: 'directory',
    style: { fgColor: '#0f766e', dotType: 'classy', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' },
  },
]
