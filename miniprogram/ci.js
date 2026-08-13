// 微信小程序 CI(基于官方 miniprogram-ci):预览 / 上传,免开发者工具 GUI。
//
// 用法:
//   1. 把小程序后台「开发设置 → 开发管理 → 上传密钥」下载的 private.key 放到 miniprogram/private.key
//      (或设环境变量 WX_PRIVATE_KEY 指向其路径)
//   2. 配置真实 AppID:设环境变量 WX_APPID,或改 project.config.json
//   3. 首次需先用微信开发者工具「构建 npm」生成 miniprogram_npm(SDK 不自动构建)
//   4. npm run preview        → 生成 preview.jpg,手机微信扫码体验
//      npm run upload [版本号] → 上传到小程序后台(再在后台提审发布)

const ci = require('miniprogram-ci')
const path = require('path')
const fs = require('fs')

const PROJECT_PATH = __dirname

// 读取 AppID:环境变量优先,否则读 project.config.json
let appid = process.env.WX_APPID
if (!appid) {
  try {
    const cfg = JSON.parse(
      fs.readFileSync(path.join(PROJECT_PATH, 'project.config.json'), 'utf8'),
    )
    appid = cfg.appid
  } catch (e) {
    /* ignore */
  }
}
if (!appid || appid === 'touristappid') {
  console.error('❌ 请先配置真实 AppID:设置环境变量 WX_APPID,或修改 project.config.json 的 appid')
  process.exit(1)
}

const keyPath = process.env.WX_PRIVATE_KEY || path.join(PROJECT_PATH, 'private.key')
if (!fs.existsSync(keyPath)) {
  console.error(
    '❌ 未找到上传密钥:请把后台下载的 private.key 放到 miniprogram/private.key,或设置 WX_PRIVATE_KEY',
  )
  process.exit(1)
}

const project = new ci.Project({
  appid,
  type: 'miniProgram',
  projectPath: PROJECT_PATH,
  privateKeyPath: keyPath,
  ignores: ['node_modules/**/*', 'private.key', 'preview.jpg'],
})

const cmd = process.argv[2]

async function main() {
  if (cmd === 'preview') {
    await ci.preview({
      project,
      desc: 'preview ' + new Date().toLocaleString(),
      qrcodeFormat: 'image',
      qrcodeOutputDest: path.join(PROJECT_PATH, 'preview.jpg'),
    })
    console.log('✅ 预览二维码已生成:miniprogram/preview.jpg(手机微信扫码体验)')
  } else if (cmd === 'upload') {
    const version = process.argv[3] || require('./package.json').version
    await ci.upload({
      project,
      version,
      desc: 'upload ' + new Date().toLocaleString(),
    })
    console.log('✅ 上传成功,版本 ' + version + '。前往小程序后台提交审核并发布。')
  } else {
    console.log('用法:npm run preview | npm run upload [version]')
  }
}

main().catch((e) => {
  console.error('❌ 失败:', (e && e.message) || e)
  process.exit(1)
})
