# 郑州轻工业大学 · 教学评教

适配[郑州轻工业大学教务系统](https://jwgl.zzuli.edu.cn/)的个人开源浏览器扩展，支持 Chrome 和 Edge，使用 Manifest V3。

[下载安装包](https://github.com/yxaoi/zzuli-teaching-evaluation/releases/latest) · [使用说明](使用说明.md) · [MIT License](LICENSE)

<img src="界面预览.png" alt="教学评教界面预览，课程数量为演示数据" width="376">

## 功能

- 按课程序号依次填写并提交，确认成功后进入下一门。
- 评分范围为 8–10 分，以 9、10 分为主，同一张表分数不全相同。
- 必填意见从「无」「没有」「略」中随机填写。
- 支持仅填写、停止、进度查看和运行记录。
- 课程间隔可选 3 / 5 / 8 秒；访问频繁时按网站提示等待，再继续当前课程。
- 评分失败后调整分数重试；持续失败或结果不明确时暂停。

## 安装与使用

1. 下载 [Releases](https://github.com/yxaoi/zzuli-teaching-evaluation/releases/latest) 中的安装包并解压。
2. Chrome 打开 `chrome://extensions`；Edge 打开 `edge://extensions`。
3. 开启「开发者模式」，点击「加载已解压的扩展程序」，选择解压后的 **extension** 文件夹。
4. 登录自己的教务账号，刷新页面，进入「提交教学评价表」课程列表。
5. 打开扩展，选择间隔，点击 **开始评教**。

**仅填写**不会提交。运行时保持教务标签页打开；安装目录需要保留。更新插件后，在扩展管理页重新加载，并刷新教务页面。

只处理当前显示列表中的课程，暂不自动翻页。适配学校当前的 KINGOSOFT 页面，不保证其他学校或系统版本可用。

## 本地开发

无需安装依赖，Node.js 18 或以上即可：

```sh
npm test
npm run check
npm run fixture
```

本地模拟页：`http://127.0.0.1:17321/tests/fixture/index.html?scenario=retry`，不会向真实教务系统提交。Windows 下运行 `npm run package` 可重新生成安装包。

## 数据与权限

扩展仅访问 `https://jwgl.zzuli.edu.cn/*`，使用当前浏览器登录状态。设置和进度保存在浏览器本地，不接入外部数据收集服务。

## 许可证

[MIT](LICENSE)。
