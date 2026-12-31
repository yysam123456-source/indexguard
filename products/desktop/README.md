# IndexGuard Studio · Desktop 基础形态

IndexGuard 的桌面端基础壳，使用 Electron 复用 `indexguard-lite.user.js` 同一套本地规则引擎。当前 milestone 只打通最小闭环：

- 主窗口输入 http/https URL
- 新建审计窗口加载目标页面
- 页面加载完成后自动注入 IndexGuard 浮标
- 右下角点击浮标 → 开始扫描

## 运行

```bash
cd products/desktop
npm install
npm start
```

## 说明

- 这是商业化产品形态的桌面基础壳，不是最终商店安装包。
- 当前不包含站点级批量爬取、账号登录、授权校验、付费能力。
- 不修改目标页面数据，只注入只读体检面板；默认不上传页面内容。
- 分发渠道与服务端商业化能力属于后续 milestone。
