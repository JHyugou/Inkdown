# Inkdown 独立发布页

直接双击本目录的 `index.html` 可以离线查看。也可以从本目录运行 `node tools/preview.mjs`，用浏览器打开 [本机预览](http://127.0.0.1:4186/)。该服务仅监听本机地址，按 Ctrl+C 停止。

## 发布

本目录是独立的静态站点，入口为 `index.html`。编辑器安装包通过 [GitHub Releases](https://github.com/JHyugou/Inkdown/releases) 分发。可以把静态发布包解压到自己的托管目录。

- [config.js](./config.js) 的 `repository` 控制页头和页尾的仓库链接。版本更新时同时更新安装包地址、版本号和 `index.html` 中的安装包大小与更新日志。
- 在本目录运行 `./tools/package.ps1` 生成 `dist/Inkdown-showcase.zip`。默认保留 GitHub 下载地址。如果在 `downloads/` 下放入了两个匹配当前版本的安装包，脚本会将它们收进 ZIP 并将包内下载链接改为相对路径，便于离线使用。

## 体验与维护

- 首屏三个主题按钮控制页面和编辑器预览。左右方向键可切换主题，亮暗切换保留当前主题。“对比”让当前主题和下一个主题并排，三种组合都能看。可拖动滑杆、按方向键移动或双击复位。右侧放大按钮打开大图，Esc 关闭。
- 编辑器预览由实际 Inkdown 界面截图生成。示例文稿在 [journal.md](./tools/journal.md)，插图由 [coast.mjs](./tools/coast.mjs) 生成，截图时注入文档中的图片引用。
- 在线试写区使用与桌面版相同的 TipTap 和部分 Markdown 扩展，演示常用格式、任务列表、源码与双栏同步。只在当前页面内存保留试写内容，刷新或关闭前可以下载 .md。公式、图表、本机草稿和 PDF 等功能请使用桌面应用。
- 页面尊重系统减少动态效果的设置。页尾也能切换动效。预览素材全部本地加载，中文字体使用系统字体，实际字形因设备而异。

开发脚本依赖父项目的 Node 依赖与 Playwright 浏览器。安装父项目依赖后，在本目录执行下列命令。

| 命令 | 作用 |
| --- | --- |
| `node tools/capture.mjs` | 使用独立 Vite 进程和临时浏览器上下文重拍六张主题截图 |
| `node tools/build.mjs` | 从 [trial.js 源码](./tools/trial.js) 重新打包试写区，生成 `assets/trial.js` 和 `NOTICES.txt` |
| `node tools/check.mjs` | 用 Playwright 检查页面功能、下载内容和 320 至 1920 像素宽度下的布局，默认通过本地文件打开。可用环境变量 `SHOWCASE_URL` 指定本地预览地址。 |
| `./tools/package.ps1` | 生成静态发布包，排除开发脚本和预览截图 |
