# 码力 · 微信小程序

二维码生成 · 活码管理 · 扫码识别。后端复用现有 Fastify(域名 `https://qr.5945.top`,已备案 + HTTPS)。

## 目录结构

```
miniprogram/
├── app.js / app.json / app.wxss   小程序入口(3 个 tab:生成/扫码/我的)
├── config/index.js                BASE_URL、token key、shareUrl
├── utils/
│   ├── request.js                 wx.request 封装(注入 token / 401 处理)
│   ├── store.js                   token/user 本地存储
│   ├── auth.js                    wx.login → /api/auth/wx-login
│   ├── payload.js                 buildPayload(移植自 H5,生成扫码字符串)
│   └── qr-canvas.js               canvas 2d 绘制二维码
├── api/                           对接后端 REST 接口
└── pages/                         index / scan / codes / codes-edit / codes-stats / login
```

## 首次运行(4 步)

### 1. 配置 AppID
打开 `project.config.json`,把 `"appid": "touristappid"` 改成你的真实小程序 AppID。
> 游客模式 `touristappid` 能打开工具,但 `wx.login` 无法换到有效 openid,登录会失败。

### 2. 配置小程序后台域名
登录 [mp.weixin.qq.com](https://mp.weixin.qq.com) → 开发管理 → 开发设置 → 服务器域名,添加:
- **request 合法域名**:`https://qr.5945.top`
- **uploadFile 合法域名**:`https://qr.5945.top`
- **downloadFile 合法域名**:`https://qr.5945.top`

### 3. 构建 npm
微信开发者工具菜单:**工具 → 构建 npm**(首次必做,生成 `miniprogram_npm/` 供 `qr-canvas.js` 使用 `qrcode-generator`)。
> 依赖已在 `package.json` 声明并 `npm install` 完成。如重装,在 `miniprogram/` 目录执行 `npm install` 后再构建。

### 4. 配置后端微信密钥
在部署后端的环境变量中设置(否则 `/api/auth/wx-login` 与内容安全检测不可用):
```
WX_APPID=你的小程序AppID
WX_SECRET=你的小程序AppSecret
```
AppSecret 在小程序后台「开发设置」获取。改完重启后端。

> 开发阶段若域名尚未配进白名单,可在开发者工具:**详情 → 本地设置 → 不校验合法域名**(仅本地调试,真机与提审必须配置)。

## 后端新增内容(均在 `feat/wechat-miniprogram` 分支,对 H5 零影响)

| 改动 | 说明 |
|---|---|
| `users` 表加 `openid` 列 | 幂等 ALTER,微信用户 email 存占位 `wx_<openid>@local` |
| `POST /api/auth/wx-login` | `wx.login` 的 code → openid → 查/建用户 → 签发 JWT |
| `POST /api/wx/check-content` | 内容安全预检(msgSecCheck),独立接口,不插入 codes 链路 |
| `env`: `WX_APPID` / `WX_SECRET` | 留空也能启动,微信接口会报错 |

## 页面与接口对应

| 页面 | 后端接口 |
|---|---|
| login | `POST /api/auth/wx-login` |
| index(生成) | canvas 本地生成;存活码 `POST /api/codes`;file `POST /api/upload` |
| scan | `wx.scanCode`(原生,无后端) |
| codes(我的) | `GET /api/codes`、`DELETE /api/codes/:id` |
| codes-edit | `GET /api/codes/:id`、`PATCH /api/codes/:id` |
| codes-stats | `GET /api/codes/:id/stats` |

## 用 SDK 预览 / 发布(可选,免开发者工具 GUI)

代码写完想体验或发布,可用官方 `miniprogram-ci` 命令行(脚本已配好 `miniprogram/ci.js`):

### 前置(后台一次性)
1. 小程序后台「开发管理 → 开发设置 → 上传密钥」**下载 private.key**,放到 `miniprogram/private.key`
2. 配好真实 AppID(`project.config.json` 的 appid,或环境变量 `WX_APPID`)
3. **首次仍需用开发者工具「构建 npm」一次**(SDK 不自动构建;之后 `miniprogram_npm` 存在即可被 SDK 带上)

### 命令
```bash
cd miniprogram
npm run preview          # 生成 preview.jpg,手机微信扫码体验
npm run upload 1.0.0     # 上传到后台(再去后台提审发布)
```

> 开发调试(改代码看效果、断点)仍建议用微信开发者工具 GUI;SDK 适合发布/出体验码环节。

## 二期新增功能(对标草料小程序)

1. **模板库**:生成页顶部横向模板条(官网/WiFi/名片/公告/图文/文件/电话等 8 个预设),一键套用内容+样式
2. **图文活码(page 类型)**:生成页新增「图文」类型 + `block-editor` 组件(标题/文本/图片/按钮/分隔线,支持增删、上下移动、图片上传);编辑页也支持改图文码区块
3. **扫码历史/收藏**:扫码页自动识别自家活码(`qr.5945.top/share/xxx`),拉取标题/类型/扫码数展示;记录存本地(上限 50 条),「历史/收藏」页支持星标收藏、删除、清空,点开活码可看最新扫码数并复制链接
4. **表单记录管理**:`pages/records` 查看表单码的提交记录(按码内字段定义渲染,点开详情可复制);「我的」列表中 form 类型码多一个「记录」入口
5. **数据看板**:`pages/stats-board` 汇总活码总数、累计扫码、扫码量 Top5(条形图)、最近创建,点击条目跳转该码的 30 天趋势

## 三期新增(对标草料快赢项)

1. **扫码历史云端同步**:登录后历史/收藏挂账号(`scan_history` 表 + `/api/history` CRUD),换设备不丢;本地存储为底座离线可用,登录时自动合并补推;未登录仍是本地模式
2. **表单记录筛选 + 导出**:记录页关键词筛选、复制当前结果、一键导出 CSV(下载后端生成的文件转发到聊天;不支持转发文件的环境自动降级为复制 CSV 全文)

## 已知限制(一期 MVP)

- **落地页保持 H5**:别人扫活码仍打开 `qr.5945.top/share/:code`,小程序内不做落地页闭环。
- **文本类码扫码不计入统计**:text/url/wifi 等二维码内容直接编码,扫码不经过分享页;只有 file 类(内容=分享页 URL)扫码会被统计。与 H5 行为一致。
- **样式简化**:一期支持码色(6 预设)+ 容错级别,不含圆点/圆角定位格/Logo(二期)。
- **表单/图文页活码**:一期未做(对应 H5 也是半成品)。
- **个人主体**:不使用小程序码、web-view 等需认证能力。

## 二期可迭代

- 样式美化(圆点、定位角、Logo 叠加)
- 表单/图文页活码
- 小程序闭环落地页(扫码进小程序,需企业主体 + 小程序码)
- 统计图表增强
