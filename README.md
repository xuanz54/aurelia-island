# AURELIA · 潮汐屿

[![License: MIT](https://img.shields.io/badge/License-MIT-e8c68b.svg)](LICENSE)

一座用 Three.js 手工生成的 3D 海岛。没有模型文件、没有贴图、没有音频素材 —— 山脊、沙滩、泻湖、灯塔、村落、栈桥、棕榈、银河、海浪与海鸥声，全部由代码在浏览器里实时生成。

**在线试玩：<https://xuanz54.github.io/aurelia-island/>**

![AURELIA · 潮汐屿 — 全岛鸟瞰](screenshots/01-overlook.jpg)

## 六机位实拍

> 以下均为网站真实运行画面（1440 × 900，无后期修图）。每个机位自带推荐时刻，点击机位或按 `1–6` 即可沿弧线飞越过去。

<table>
  <tr>
    <td width="50%"><img src="screenshots/01-overlook.jpg" alt="01 全岛鸟瞰 · 17:21 黄金时刻" /><br /><sub><b>01 全岛鸟瞰</b> · 17:21 黄金时刻 —— 整座岛、灯塔与环礁泻湖尽收眼底</sub></td>
    <td width="50%"><img src="screenshots/02-lighthouse.jpg" alt="02 灯塔岬角 · 18:00 黄金时刻" /><br /><sub><b>02 灯塔岬角</b> · 18:00 —— 珊瑚色灯塔立在粉色暮色里，旋转光束正缓缓亮起</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="screenshots/03-cove.jpg" alt="03 月牙湾 · 11:20 正午" /><br /><sub><b>03 月牙湾</b> · 11:20 正午 —— 月牙形浅湾把阳光收进青绿色的水里</sub></td>
    <td width="50%"><img src="screenshots/04-pier.jpg" alt="04 栈桥码头 · 08:20 清晨" /><br /><sub><b>04 栈桥码头</b> · 08:20 清晨 —— 木栈桥、凉亭与 AURELIA 招牌，木船在涌浪里打盹</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="screenshots/05-palm-grove.jpg" alt="05 棕榈秘径 · 15:36 午后" /><br /><sub><b>05 棕榈秘径</b> · 15:36 午后 —— 棕榈叶筛下斑驳的光，吊床与沙径通向海风</sub></td>
    <td width="50%"><img src="screenshots/06-starlit-camp.jpg" alt="06 星空营地 · 22:15 星夜" /><br /><sub><b>06 星空营地</b> · 22:15 星夜 —— 篝火、彩灯、萤火虫与升起的银河</sub></td>
  </tr>
</table>

## 环境声与移动端

<table>
  <tr>
    <td width="62%"><img src="screenshots/07-ambience-mixer.jpg" alt="海岛环境声混音器：海浪 / 海鸥 / 夜虫三路音量" /><br /><sub>全部由 Web Audio 实时合成；混音器可分别调节海浪、海鸥与夜虫</sub></td>
    <td width="19%"><img src="screenshots/mobile-lighthouse.jpg" alt="移动端 390×844：灯塔岬角" /><br /><sub>390 × 844</sub></td>
    <td width="19%"><img src="screenshots/mobile-camp.jpg" alt="移动端 390×844：星空营地" /><br /><sub>机位与时间轴自适应</sub></td>
  </tr>
</table>

## 快速开始

```bash
npm install
npm run dev      # http://localhost:5173
```

```bash
npm run build    # 构建到 docs/（GitHub Pages 直接托管该目录）
npm run preview  # http://127.0.0.1:4173 本地预览生产构建
```

需要支持 WebGL 2 与 Web Audio 的现代浏览器（Chrome / Edge / Safari / Firefox）。第一次进入时请点击右上角的 **环境声** —— 浏览器要求由用户手势启动音频。

## 体验导览

| 模块 | 说明 |
| --- | --- |
| **昼夜循环** | 24 小时连续天空：日出、正午、黄金时刻、蓝调、星夜。太阳东升经南落西，月亮、银河、星空、雾色、海面反射与灯光随时间联动。 |
| **六个机位** | 全岛鸟瞰 / 灯塔岬角 / 月牙湾 / 栈桥码头 / 棕榈秘径 / 星空营地。每个机位都有为它挑选的时刻，切换时会沿弧线飞越并让时间平滑滑向该时刻。 |
| **自由观察** | 任意机位下都可以拖拽环绕、滚轮缩放；飞行途中一旦按下指针或滚轮，立即把控制权交还给你。 |
| **环境声** | 纯 Web Audio 实时合成：棕噪声与粉噪声混合的海浪、左右声道交替的拍岸声、白天随机鸣叫的海鸥群、入夜后渐起的虫鸣。混音器可分别调节海浪 / 海鸥 / 夜虫音量。 |
| **沉浸模式** | 一键隐藏全部界面，只留下整片海与天；右上角保留一个轻量的「显示界面」按钮。 |
| **自适应布局** | 宽屏为三栏式底栏（说明 / 机位 / 时间），平板与手机会重排为上下堆叠并隐藏次要说明文字。 |

### 操作与快捷键

| 操作 | 作用 |
| --- | --- |
| `1` – `6` | 飞到对应机位，并暂停自动昼夜、把时间滑向该机位的推荐时刻 |
| `Space` | 播放 / 暂停昼夜自动循环 |
| `←` / `→` | 时间 ±15 分钟（同时暂停自动循环） |
| `M` | 开启 / 关闭环境声 |
| `H` | 进入 / 退出沉浸模式 |
| `Esc` | 依次关闭混音器、退出沉浸模式、让输入框失焦 |
| 数字 `1×` 按钮 | 在 1× / 4× / 12× 昼夜流速之间循环 |
| 时间轴 | 拖动到任意时刻；拖动时自动循环暂停，底部提示「时间已定格」 |
| 品牌标志 | 回到 01 号机位「全岛鸟瞰」 |

> 默认 4 分钟走完一整天（1×）。系统开启「减少动态效果」时，自动循环初始为关闭，机位切换改为直接跳转。

## 项目结构

```
├─ index.html                 页面骨架、全部界面 DOM 与内联 SVG 图标
├─ vite.config.js             相对路径 base + 构建输出到 docs/
├─ LICENSE                    MIT License
├─ public/
│  └─ .nojekyll               GitHub Pages 跳过 Jekyll（随构建复制到 docs/）
├─ docs/                      npm run build 产物，GitHub Pages 直接托管
├─ screenshots/               README 使用的实机截图
├─ src/
│  ├─ main.js                 编排：渲染器、相机与机位、缓动、界面状态、快捷键
│  ├─ daycycle.js             24h 天体与调色：太阳 / 月亮方位、天空 / 海面 / 雾色关键帧
│  ├─ audio.js                IslandAudio：Web Audio 环境声合成与混音总线
│  ├─ style.css               编辑式玻璃界面、加载器、响应式断点
│  └─ world/
│     ├─ terrain.js           岛屿高度场、网格、细节纹理、建筑落点采样
│     ├─ ocean.js             海面着色器：深度渐变、岸边浪花、波纹法线、日月高光
│     ├─ sky.js               天穹着色器、太阳 / 月亮、星空与银河
│     ├─ lighthouse.js        灯塔、灯室、旋转光束（自定义体积光着色器）
│     ├─ village.js           海边小屋、营地、篝火（自定义火焰着色器）、彩灯、小径
│     ├─ dock.js              木栈桥、凉亭、招牌、木船
│     ├─ nature.js            棕榈、丛林、苔藓、岩石、云、海鸥、萤火虫
│     └─ utils.js             确定性随机数、画布纹理等小工具
└─ README.md
```

## 全部由代码生成

- **地形**：由多重高斯山脊、径向衰减、分形噪声与海岸扰动组合成一座真实高度场；山脊抬高成火山，迎风坡留给灯塔与村落。高度同时烘焙成一张 256×256 纹理供海面着色器读取，因此浅滩、泻湖与拍岸浪花严格贴合海岸线。景物落点（灯塔、小屋、营地、栈桥）全部从同一高度场实时采样，无需手工摆放。
- **海洋**：单个海面网格上的自定义着色器 —— 用高度纹理还原水深，从沙色浅滩过渡到青绿、再到深蓝；多组方向波叠加出法线，近岸叠加与时间同步的泡沫线，并用屏幕空间导数保持远处平静无摩尔纹。太阳与月亮的高光、反射与菲涅尔随天体方位实时变化。
- **天空**：天穹渐变由昼夜权重（白天 / 黄昏 / 夜晚）混合，叠加太阳光晕与日轮、有阴晴圆缺的月亮、约 1900 颗随夜色显隐的星辰、程序化的银河带与偶尔划过的流星；云朵是柔和的球团簇，会被朝霞、晚霞与夜色染色。
- **建筑与小物件**：灯塔、小屋、栈桥、凉亭、木船、吊床、篝火、彩灯串、棕榈、岩石、海鸥与萤火虫都由 Three.js 基础几何体与少量自定义着色器拼装。灯塔光束使用自定义加法混合圆锥着色器，夜间自动亮起并缓慢旋转；篝火与彩灯同理。
- **音频**：没有 `<audio>`、没有音频文件。`audio.js` 在内存中实时生成棕噪声（涌浪主体）、白噪声与粉噪声（拍岸水花、高空的风），用振荡包络驱动低通 / 带通滤波与增益，塑形出潮汐的涨落节奏，并用左右声像摆出拍岸声的宽度；海鸥是带颤音与下滑音高的三角波 / 锯齿波短鸣，按随机间隔在白天触发；夜虫是入夜后才淡入的 3.9–5 kHz 高频脉冲串。三条分轨接入独立增益节点，再由主增益汇总，开关时做淡入淡出避免爆音。
- **文字**：仅有的外部资源是通过 npm 打包进构建产物的两款开源可变字体 Cormorant Garamond 与 Manrope，不依赖任何 CDN 或运行时网络请求。

## 实现细节

- **渲染**：`WebGLRenderer` + ACES 色调映射 + `PCFShadowMap` 阴影；不使用后处理通道，所有光晕、反射与体积光都在着色器内完成，以保持流畅。
- **性能**：像素比上限 1.75（小屏 1.5），阴影贴图 2048（小屏 1024）；棕榈、丛林树冠、苔藓、灌木、草丛、岩石、椰果、栈桥木板与木桩使用 `InstancedMesh`，星辰、萤火虫与篝火火星使用 `Points`；单帧约 1000 次绘制调用、62 万三角面。
- **相机**：`OrbitControls` 把极角限制在 88° 以内，防止相机钻到海面之下；机位坐标按约束后的实际落点保存，飞行结束不会回弹。切换机位时会清空上一次拖拽留下的惯性，落点精确到 0.01 单位。
- **启动**：分七个阶段搭建世界，每个阶段之间让出主线程刷新加载进度；即使标签页在后台、`requestAnimationFrame` 被暂停，加载器也能依靠定时器兜底完成。
- **状态与可访问性**：按钮带 `aria-label` / `aria-pressed` / `aria-expanded`，计时面板与说明带 `aria-live`；滑块有 `aria-valuetext`；所有动画在 `prefers-reduced-motion` 下禁用。
- **调试钩子**：控制台可通过 `window.__AURELIA__` 读取状态、相机与世界对象，或调用 `jumpTo(index, hours?)`、`setView(pos, target, fov, hours?)`、`setHours(h, opts?)` 等用于截图与验证。

## 测试与验证

- 在无头 Chromium（SwiftShader 软件渲染，1440 × 900）中跑完 **55 项交互检查，全部通过**，控制台零报错、零警告：启动加载、自动昼夜、机位按钮与快捷键飞行、时间轴与方向键、空格启停、1×/4×/12× 流速、拖拽打断飞行与环绕、滚轮缩放、环境声开启与三路混音、`M` 静音、混音器开合、沉浸模式、品牌标志回航等。
- 390 × 844 移动端视口做过布局审查与逐机位截图：顶部栏、六枚机位标签、时间面板与 Toast 均无溢出或遮挡。
- 生产构建（相对路径资源）在 `/aurelia-island/` 子路径下实测可正常加载、渲染与开启环境声。

## 部署（GitHub Pages）

仓库已把构建产物提交在 `docs/`，并带 `.nojekyll`，与 `pelican-on-wheels` 的在线方式一致：

1. 推送到 `main` 分支：`git push origin main`
2. 在仓库 **Settings → Pages** 中把 **Source** 设为 `Deploy from a branch`，分支选 `main`，目录选 `/docs`。
3. 稍等片刻即可访问：<https://xuanz54.github.io/aurelia-island/>

更新网站时只需重新 `npm run build`，提交并推送 `docs/` 的变化。

## 技术栈

- [Three.js](https://threejs.org/) r187（`OrbitControls` 来自官方 addons）
- [Vite](https://vite.dev/) 8
- 原生 JavaScript（ES Modules）与手写 CSS，无 UI 框架
- 字体：[Fontsource](https://fontsource.org/) 打包的 Cormorant Garamond、Manrope
- 部署：GitHub Pages（`main` 分支 `/docs`）

## 许可

本项目采用 [MIT License](LICENSE) 开源，Copyright © 2026 xuanz54。
