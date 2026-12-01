# 自定义组件键盘可达性修复（六类问题）

零依赖原生 HTML/CSS/JavaScript 演示，对应任务里的六个缺陷与修复口径：

| 缺陷现象 | 修复口径 | 实现位置 |
| --- | --- | --- |
| Tab 按 DOM 顺序，视觉却是栅格布局，焦点乱跳 | 顺序按视觉布局 | `focus-order.js`：`VisualOrderController.computeVisualOrder()` 用 `getBoundingClientRect()` 按行聚类（top）+ 行内 left 排序；`syncDomToVisual()` 按视觉顺序重排 DOM；`handleKeyDown()` 接管 Tab/Shift+Tab 按视觉顺序移动，边界放行；resize 防抖重算 |
| 焦点环用描边绘制，被父容器裁掉一半 | 焦点环按不裁剪层 | `focus-ring.js`：`FocusRingLayer` 在 `<body>` 下挂 `#focus-ring-layer > .focus-ring-box`（`position:fixed; inset:0; pointer-events:none; z-index` 极高），按焦点元素矩形定位，scroll/resize/ResizeObserver 跟随；`styles.css` 中图层与环框样式；卡片不再使用 `overflow:hidden` |
| 弹窗打开焦点没移入，Tab 仍落在背景页 | 弹窗按焦点陷阱 | `dialog.js`：`ModalDialog.open()` 焦点移到 `[data-autofocus]` → 首个可聚焦控件 → `role="dialog"` 面板；背景 body 子节点置 `inert` + `aria-hidden`；捕获阶段接管 Tab 在弹窗内循环；Escape 关闭；`aria-modal="true"` + `aria-labelledby` |
| 高对比度下自定义颜色覆盖系统主题，焦点环与背景同色 | 对比度按系统主题 | `styles.css`：`@media (forced-colors: active)` 全部改用 `Canvas/CanvasText/ButtonText/Highlight/HighlightText/LinkText/ButtonFace` 系统色，焦点环用 `Highlight` + `Canvas` 光晕；`@media (prefers-contrast: more)` 加粗；顶部开关 `[data-contrast="high"]` 用同一套变量便于验证 |
| 关闭弹窗恢复到原元素，但元素已被删除，焦点落到文档根 | 恢复按存在性回退 | `dialog.js`：`FocusRestorer.restore()` 先校验 `previous.isConnected` 且可见可用；失效则回退到 `[data-focus-return]`（`<main tabindex="-1">`）/ `role="main"` 地标，最后才是 body；`app.js` 场景 3 演示弹窗内删除触发卡片后关闭 |
| 焦点目标缺少语义 | 焦点按语义角色 | `semantic-focus.js`：`roleOf()` 显式 role + 隐式 ARIA 角色推断；`tabbable()/focusable()` 按语义选择器收集；`focusByRole()` 按角色聚焦；页面使用 `main/nav/header/footer` 地标、`role="status"` + `aria-live`、`skip-link`、`aria-pressed` |

## 运行演示

直接用浏览器打开 `index.html` 即可（经典脚本，支持 `file://`）：

```bash
# WSL 下用 Windows Chrome/Edge 打开
"/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "$(wslpath -w "$PWD/accessibility/index.html")"
```

建议验证路径：

1. 页面加载后按 Tab：焦点先到“跳到主内容”链接，再到顶部导航，进入栅格后
   焦点顺序为 **数据总览 → 订单管理 → 用户管理 → 日志审计 → 系统设置 → 数据备份**
   （与视觉行序一致，而不是源码顺序）。
2. 键盘聚焦卡片时，焦点环是 body 级图层上的完整双环，不被任何圆角容器裁切；
   滚动页面时环跟随。
3. 打开“无障碍设置弹窗”：焦点落在“焦点环粗细”输入框；连续 Tab 在
   输入框/下拉/复选/按钮间循环，不会到背景；Escape 关闭后焦点回到打开按钮。
4. 在“来源卡片”里点“编辑来源” → 弹窗内点“删除该来源并关闭”：卡片与触发按钮
   被删除，关闭后焦点落在 `<main>` 地标（有焦点环），不是 `document.body`。
5. 勾选“手动模拟高对比度主题”：焦点环变为黑/黄高对比双环；在 Windows
   “设置 → 辅助功能 → 对比度主题”开启系统高对比时，`forced-colors` 媒体查询
   自动生效，颜色全部来自系统主题。

## 自动化验证

```bash
# 1) 源码契约测试（纯标准库 pytest，随仓库根 `python -m pytest -q` 一起收集）
python3 -m pytest accessibility/tests/a11y_contract_test.py -q

# 2) 真实 Headless Chrome 行为测试（WSL 互操作调用 Windows Chrome/Edge，
#    会把 accessibility/ 暂存到 C:\Users\Public\a11y-check 后运行）
bash accessibility/tests/run_browser_test.sh
```

浏览器测试页 `tests/browser-test.html` 覆盖：视觉行序排序与 DOM 重排、
Tab/Shift+Tab 移动与边界放行、环图层挂载位置与几何、高对比变量颜色差异、
弹窗角色/焦点移入/陷阱循环/Escape/恢复、删除触发元素后的地标回退。
成功时输出 `ALL_A11Y_BROWSER_TESTS_PASSED`。

## 与仓库其余部分的关系

本目录是任务提示词所述 Web 前端缺陷的完整修复交付；仓库根的 Python
`web/crosshair.py` 是同一评测作业绑定的脚手架仓库的契约模块（15 个入口），
二者互不依赖：根目录 `python -m pytest -q` 同时运行 crosshair 契约/行为测试
与本目录的无障碍契约测试。
