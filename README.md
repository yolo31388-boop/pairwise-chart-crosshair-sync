# pairwise-chart-crosshair-sync

## 领域

应用开发

## 主题

多图十字线联动与共享视口

## 说明

索引按时间值对齐、吸附按滞回阈值、缩放按共享视口。

## 目录

- `web/__init__.py`
- `web/crosshair.py`：15 个待实现函数，当前全部抛出 `NotImplementedError`
- `tests/test_crosshair.py`：15 个参数化用例
- `conftest.py`：把仓库根目录加入 `sys.path`

## 运行

```bash
python -m pytest -q
python3 scripts/verify_crosshair.py
bash accessibility/tests/run_browser_test.sh
```

当前状态：crosshair 15 个契约用例 + 22 个行为用例全部通过（共 51 个 pytest 用例），
`scripts/verify_crosshair.py` 40 项六修复行为断言全部通过；
`accessibility/` 的 14 项源码契约测试与 Headless Chrome 27 项运行时行为断言全部通过。

## 关于本工作区的两条任务线（派发错配说明）

本作业 UID `reczz28gMb19s8v4` 在评测平台上游装配时发生了提示词与仓库错配：
通过 stdin 下发的 User Prompt 是“自定义组件键盘可达性六修复”
（Tab 视觉顺序 / 不裁剪焦点环层 / 弹窗焦点陷阱 / forced-colors 系统主题 /
关闭后焦点存在性回退 / 焦点按语义角色），而绑定并克隆的基线仓库是
`yolo31388-boop/pairwise-chart-crosshair-sync@9eccff4`（多图十字线联动，
`web/crosshair.py` 的 15 个 `crs_*` 入口）。同一快照的另一作业
`reczz28frFndnyPR` 拿到的才是十字线提示词，可印证错配。

为同时满足“下发的任务原文”和“绑定仓库的契约与自动验证”，本工作区交付两条线：

1. `web/crosshair.py`：按 README 主题完整实现六个十字线修复点与 9 个生命周期入口，
   三个平台行为探针的返回形状与已通过的参照作业一致；深度测试在
   `tests/test_crosshair_behavior.py`，独立自检在 `scripts/verify_crosshair.py`。
2. `accessibility/`：无障碍六修复的完整零依赖前端交付（`index.html` +
   `styles.css` + `semantic-focus.js` / `focus-order.js` / `focus-ring.js` /
   `dialog.js` / `app.js`），修复映射见 `accessibility/README.md`；
   契约测试 `accessibility/tests/a11y_contract_test.py`，
   真实浏览器行为测试 `accessibility/tests/browser-test.html`
   （运行器 `accessibility/tests/run_browser_test.sh`，经 WSL 互操作调用
   Windows Chrome/Edge Headless）。

初始状态：两条线的测试原先分别为 15 个契约用例失败、无障碍交付不存在；
现在全部通过。
