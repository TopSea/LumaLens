# LumaLens · 图片查看与调参工作台

一个轻量、零依赖、免构建的纯静态图片展示应用，可直接部署到 **GitHub Pages**。
打开即显示示例图片，支持缩放、旋转、拖动、翻转、实时图像参数调节与导出。

## 功能

- **浏览载入**：拖入本地图片（支持多选）、点击「打开图片」、直接粘贴剪贴板图片、或通过图片 URL 打开；底部画廊可切换多张图片，每张图片独立保存自己的参数。
- **缩放**：滚轮以光标为中心缩放、双指捏合、缩放滑块、± 按钮、适应窗口 / 1:1 / 填充、双击快速切换。
- **旋转与翻转**：±90° 快捷旋转、−180°~180° 精细滑块、水平 / 垂直翻转。
- **拖动**：鼠标 / 单指拖拽平移，无边界限制，随时可「适应窗口」复位。
- **图像参数**：亮度、对比度、饱和度、色相、怀旧、灰度、模糊、反相、不透明度（双击参数名可单独重置）。
- **风格预设**：原图、黑白、复古、暖阳、冷调、高对比、柔焦、负片。
- **画布选项**：透明棋盘格背景、网格显示开关。
- **系统主题**：默认自动跟随系统浅色 / 深色模式并实时切换，可点击顶栏主题按钮或按 `M` 在「跟随系统 / 浅色 / 深色」间切换（选择会记住）。
- **撤销 / 重做**：Ctrl+Z / Ctrl+Shift+Z，连续操作自动合并为一步。
- **导出**：按当前缩放、旋转、翻转与滤镜效果导出 PNG。
- **全屏 + 快捷键**：按 `?` 查看完整快捷键列表。
- **插件分享**：页面自动读取 `TopSea/Pick` 的 GitHub Latest Release，展示并直接下载最新版 ZIP（无附件时下载对应 tag 源码包）；切回标签页时也会检查新版本，网络受限时回退到内置版本 v1.1.2。

## 本地运行

因为项目是纯静态文件，两种方式均可：

1. 直接用浏览器打开 `index.html`（支持 `file://`）。
2. 启动本地静态服务（推荐，避免个别浏览器对本地文件的限制）：

```bash
cd LumaLens
python -m http.server 8080
# 访问 http://localhost:8080
```

## 部署到 GitHub Pages

### 方法一：仓库设置（最简单）

1. 在 GitHub 新建一个公开仓库（例如 `LumaLens`）。
2. 把本目录的全部文件推送到该仓库的 `main` 分支（包含根目录的 `.nojekyll`）：

```bash
cd LumaLens
git init
git add .
git commit -m "init LumaLens"
git branch -M main
git remote add origin https://github.com/<你的用户名>/LumaLens.git
git push -u origin main
```

3. 进入仓库 **Settings → Pages → Build and deployment**：
   - Source 选择 `Deploy from a branch`
   - Branch 选择 `main`、目录选择 `/ (root)`，点击 Save
4. 等待约 1 分钟，访问 `https://<你的用户名>.github.io/LumaLens/`。

### 方法二：GitHub Actions（已内置）

仓库中已包含 `.github/workflows/deploy.yml`。推送到 `main` / `master` 后会自动部署；也可在 **Actions → Deploy LumaLens to GitHub Pages → Run workflow** 手动触发。
首次使用请在 **Settings → Pages → Build and deployment** 将 Source 设为 `GitHub Actions`。

> 项目使用相对路径，因此无论部署在根路径还是 `/LumaLens/` 子路径下都能正常工作。

## 目录结构

```
LumaLens/
├── index.html                  # 页面结构
├── styles.css                  # 界面样式
├── app.js                      # 全部交互逻辑（无第三方依赖）
├── assets/
│   ├── sample.svg              # 内置示例图片
│   ├── favicon.svg             # 站点图标
│   └── pick-icon.png           # Pick 插件图标
├── .nojekyll                   # 禁用 Jekyll，确保静态文件原样发布
├── .github/workflows/deploy.yml # GitHub Pages 自动部署
└── README.md
```

## 快捷键

| 按键 | 功能 |
| --- | --- |
| 滚轮 / 拖拽 / 双击 | 缩放 / 平移 / 适应窗口与 1:1 切换 |
| `+` / `-` | 放大 / 缩小 |
| `0` / `1` | 适应窗口 / 实际大小 |
| `Q` / `E` | 逆时针 / 顺时针旋转 90° |
| `[` / `]` | 微调旋转 ±15° |
| `H` / `V` | 水平 / 垂直翻转 |
| `←` / `→` | 上一张 / 下一张 |
| `Ctrl+O` / `Ctrl+S` | 打开图片 / 导出 PNG |
| `Ctrl+Z` / `Ctrl+Shift+Z` | 撤销 / 重做 |
| `F` / `T` / `M` / `?` | 全屏 / 面板 / 主题 / 快捷键帮助 |
| `Shift+R` / `Esc` | 重置全部 / 关闭弹窗 |

## 说明

- 通过 URL 载入外部图片时，若目标服务器未返回 CORS 响应头，图片仍可正常浏览与调节，但浏览器安全策略会阻止导出该图片。
- 导出效果依赖浏览器的 Canvas `filter` 支持（Chrome、Edge、Firefox 及新版 Safari 均支持）。
