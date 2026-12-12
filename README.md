# Inkdown

Inkdown 是一款中文界面的 Windows 本地 Markdown 编辑器。直接打开电脑上的 `.md` 文件，在可视化编辑、双栏预览和源码模式之间切换，写完可导出 HTML 或 PDF。

[下载 Windows x64 版](https://github.com/JHyugou/Inkdown/releases/latest) · [快速上手](./快速上手.md) · [示例文档](./测试文档.md) · [发布页与试写演示](./inkdown-showcase/)

![Inkdown 双栏预览](./docs/inkdown.png)

## 功能亮点

- **三种编辑方式**　直接排版和勾选任务，或在双栏中对照原文和实时预览。需要精确修改 Markdown 标记时，切到源码模式。
- **三套主题**　扁平、新闻和瑞士均支持亮色与暗色，还能调节正文宽度与缩放比例。
- **长文与多文件**　每个标签独立保留编辑位置。支持搜索目录、命令面板、跳转到行、批量替换和一次撤销。
- **技术写作**　支持代码高亮、表格、KaTeX 公式、Mermaid 图表和图片粘贴。
- **本地保存**　可以恢复异常退出前的本地草稿。保存时若检测到磁盘版本变化，可以另存副本或取消。

| 扁平 | 新闻 | 瑞士 |
| --- | --- | --- |
| ![扁平亮色](./inkdown-showcase/assets/flat-light.png) | ![新闻亮色](./inkdown-showcase/assets/news-light.png) | ![瑞士亮色](./inkdown-showcase/assets/swiss-light.png) |
| ![扁平暗色](./inkdown-showcase/assets/flat-dark.png) | ![新闻暗色](./inkdown-showcase/assets/news-dark.png) | ![瑞士暗色](./inkdown-showcase/assets/swiss-dark.png) |

## Windows 使用

从 [GitHub Releases](https://github.com/JHyugou/Inkdown/releases) 下载最新版本。一般安装选择 `x64-setup.exe`，需要 MSI 部署时选择 `.msi`，两种安装包任选其一。

将文件拖到窗口或按 `Ctrl+O` 打开。左上角文档名是文件菜单。按 `Ctrl+P` 搜索命令，输入 `@` 定位标题。多选文件后可以用 `Ctrl+Tab` 切换文档。

## 保存与兼容性

- 文件使用 UTF-8。已有文件保留 BOM 和原有 LF 或 CRLF 换行风格。桌面版先写同目录临时文件，再替换目标文件。常规保存会先核对磁盘版本，遇到冲突会保留编辑中的内容并提示处理。
- 本地草稿默认开启，停止编辑约 650 毫秒后写入本机 IndexedDB。异常退出后可恢复为副本。草稿不提供历史版本，手动保存或明确放弃后会移除。桌面版写回文件的自动保存默认关闭，可在「设置 → 编辑与保存」开启。
- 源码和双栏模式以实际 Markdown 文本为准。可视化编辑使用 TipTap 的文档模型，修改后可能规范化空行、列表符号和换行写法。对于依赖扩展语法、原始 HTML 或特定排版的文档，建议在源码模式编辑。可视化与源码编辑器各自维护撤销记录。
- 桌面版可预览文档目录及子目录内的相对路径图片。粘贴、拖入或选取的新图片内嵌在 Markdown 中。导出 HTML 时会嵌入公式样式与字体、已渲染图表和成功读取的本地图片。外部网址引用的图片仍需联网。
- 浏览器开发预览通过下载保存文件。最近打开、文件自动写回和本地相对图片加载属于桌面版功能。Windows 桌面版使用 WebView2 导出 PDF，浏览器使用打印对话框。

## 开发

前端使用 TypeScript、Vite、TipTap 和 CodeMirror 6。桌面外壳使用 Tauri 2 和 Rust。Windows 构建环境需要 Node.js、npm、Rust MSVC 工具链、C++ 构建工具和 WebView2。

```powershell
npm ci
npm run dev
```

浏览器预览默认使用 `http://localhost:1420`。单独启动桌面开发版时，先停掉占用 1420 端口的预览服务，再运行 `npm run tauri dev`。

| 命令 | 用途 |
| --- | --- |
| `npm run build` | TypeScript 类型检查和前端构建 |
| `npm test` | 浏览器回归，覆盖多标签、搜索、源码跳转、草稿、图片、导出、布局和模拟的桌面保存冲突 |
| `cargo test --manifest-path src-tauri/Cargo.toml --lib` | Rust 文件操作与路径范围测试 |
| `npm run tauri build` | 构建桌面程序和安装包 |
| `npm run test:desktop` | 使用临时文档与独立 WebView2 配置，验证最近一次 Windows 发布构建 |

`npm test` 优先使用 Playwright Chromium，Windows 上可回退到系统 Edge。没有可用浏览器时运行 `npx playwright install chromium`，也可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定本机浏览器。

### 代码入口

- `src/main.ts` 组装窗口、编辑区和交互。
- `src/app/document.ts` 管理标签、编辑状态、保存与恢复。`src/app/platform.ts` 连接桌面和浏览器环境。
- `src/editor/` 包含 Markdown 解析、可视化编辑、源码编辑、公式和图表。
- `src/app/commands.ts` 管理命令和可配置快捷键。界面组件放在 `src/app/ui/`，主题和布局放在 `src/styles/`。
- `src/export.ts` 处理 HTML 和 PDF。`src-tauri/src/commands.rs` 负责本地读写、图片解析和 Windows 原生 PDF 导出。
