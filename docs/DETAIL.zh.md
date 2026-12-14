# dsh-tomato-ui

一个住在 DSH Web 外壳里的番茄钟插件：会话输入框下方有「番茄钟」入口，点开是一个
带倒计时圆环的浮层，支持开始 / 暂停 / 重置、自动进入休息阶段，并按工作区保存时长设置。

## 出现在哪里

| 东西 | 插槽 | 行为 |
| --- | --- | --- |
| 入口胶囊「番茄钟」 | `conversation.composer.dock` | 输入框卡片下方的环境行；计时中会显示 `分:秒`。点击开关浮层，不会盖住 composer 和发送按钮。 |
| 浮层 | `shell.overlay` | 点击穿透的覆盖层；浮层自身重新开启指针事件，因此浮在会话上方但不挡操作。 |

## 计时

- 专注默认 25 分钟，休息默认 5 分钟；可用 `−` / `+` 或直接输入调整。
- `开始` / `暂停` / `重置`，圆环显示当前阶段剩余比例。
- 专注归零：页面提示「专注结束，休息一下吧」，并自动开始休息倒计时；`跳过休息` 可提前结束。
- 休息归零：页面提示「休息结束，开始下一轮专注吧」。
- **关闭浮层不会停止计时**：后台继续走，阶段结束时自动弹回浮层，保证提示可见。
- 计时进行中修改时长不会打断本轮，下一次开始生效。

## 设置保存

Client 先写 `localStorage`，再同步到 Host 接口 `POST/GET /api/dsh-tomato-api/settings`。
Host 解析工作区根目录（精确 `session_id` → 最近活跃会话 → `process.cwd()`），文件位置：

```
<工作区>/.dsh/pomodoro-ui/settings.json
```

浮层底部会显示是否已同步到工作区；Host 不可用时只保存在浏览器里。

## 为什么用这个路由和这些插槽

- 无状态的 web 路由拿不到 `workingDirectory`（它需要活着的 Agent），所以改由 Host 从会话摘要解析工作区并自己写文件。
- 路由用 `handler` 而不是 `resource`：`resource` 路由只应答 GET/HEAD，其它方法一律 405，而这个接口必须接受 POST。
- 负载只是两个整数、服务只监听回环地址，`auth: 'anonymous'` 对 `web` 和 `desktop` profile 都一致可用。
- 入口放 composer dock 不会侵入输入卡片；浮层放 overlay 槽不参与会话布局。
- `shell.overlay` 挂在主题根节点之外，那里的 `--dsw-alias-*` 会解析成浅色调色板；因此浮层从 `theme.getTheme().active.tokens` 取当前真实色值并内联，同时在 `theme/change` 时重算。

## 构建与发布

- 源码在 `src/`，`npm run build` 把它编译到 `lib/`；`cordis.patch.yml` 与 `package.json` 的入口都指向 `lib/index.js`、`lib/client.js`。
- 仓库里提交 `lib/` 产物，因此 `github:` 安装不需要在对方机器上再构建；`files` 只带 `lib`、patch、locale、图标与文档，不带 `src`、脚本或任何密钥。
