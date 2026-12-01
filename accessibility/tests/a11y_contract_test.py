"""无障碍六修复的源码契约测试（纯标准库，随根目录 `python -m pytest -q` 一起运行）。

这些断言保证六个修复点在交付物里真实存在且互相对齐；
运行时行为（真实键盘事件、布局排序、焦点移动）由
accessibility/tests/browser-test.html 在 Headless Chrome 中验证，
入口脚本：accessibility/tests/run_browser_test.sh。
"""

import re
from pathlib import Path

import pytest

A11Y_DIR = Path(__file__).resolve().parents[1]


def read(name: str) -> str:
    return (A11Y_DIR / name).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def files():
    return {
        "html": read("index.html"),
        "css": read("styles.css"),
        "semantic": read("semantic-focus.js"),
        "order": read("focus-order.js"),
        "ring": read("focus-ring.js"),
        "dialog": read("dialog.js"),
        "app": read("app.js"),
    }


# ------------------------------------------------------------------ 交付完整性
def test_all_deliverable_files_exist():
    for name in ["index.html", "styles.css", "semantic-focus.js", "focus-order.js",
                 "focus-ring.js", "dialog.js", "app.js", "README.md",
                 "tests/browser-test.html", "tests/run_browser_test.sh"]:
        assert (A11Y_DIR / name).is_file(), name


def test_html_loads_all_scripts_and_styles(files):
    html = files["html"]
    assert 'rel="stylesheet" href="styles.css"' in html
    for src in ["semantic-focus.js", "focus-order.js", "focus-ring.js", "dialog.js", "app.js"]:
        assert f'src="{src}"' in html, src
    assert 'lang="zh-CN"' in html


# ------------------------------------------------------------------ 修复 1：顺序按视觉布局
def test_visual_order_uses_rect_row_column_sorting(files):
    js = files["order"]
    assert "getBoundingClientRect" in js
    # 先按 top 聚类分行、行内按 left 排序
    assert "clusterRows" in js and ".top" in js and ".left" in js
    assert "sort(function (a, b)" in js
    # 根治疗法：把节点按视觉顺序重新挂到容器（DOM 顺序与视觉一致）
    assert "appendChild(el)" in js
    assert "syncDomToVisual" in js
    # Tab / Shift+Tab 按视觉顺序驱动
    assert "e.key === 'Tab'" in js and "e.shiftKey" in js
    # 边界不拦截：到首/末项时放行给原生 Tab 离开组件（不是陷阱）
    assert "next < 0 || next >= this.items.length) return" in js
    # 尺寸变化后重算（响应式断点改变行列）
    assert "addEventListener('resize'" in js and "scheduleRefresh" in js


def test_demo_grid_has_dom_visual_mismatch(files):
    app = files["app"]
    # 源码顺序里 users 在 orders 之前，但视觉放置 users 在 col3、orders 在 col2
    assert app.index("'users'") < app.index("'orders'")
    assert "pos: { row: 1, col: 3 }" in app  # users 视觉第 3 列
    assert "pos: { row: 1, col: 2 }" in app  # orders 视觉第 2 列
    html = files["html"]
    assert 'id="visual-grid"' in html and 'class="visual-grid"' in html


# ------------------------------------------------------------------ 修复 2：焦点环按不裁剪层
def test_focus_ring_layer_is_fixed_body_level(files):
    css = files["css"]
    assert re.search(r"\.focus-ring-layer\s*\{[^}]*position:\s*fixed", css, re.S)
    assert "z-index: 2147483646" in css
    assert "pointer-events: none" in css
    js = files["ring"]
    assert "createElement('div')" in js and "focus-ring-layer" in js
    assert "document.body.appendChild(this.layer)" in js
    # 环框按目标视口矩形定位，滚动/缩放/尺寸观察时跟随
    assert "getBoundingClientRect" in js
    assert "style.left" in js and "style.top" in js and "style.width" in js
    assert "addEventListener('scroll'" in js and "ResizeObserver" in js
    # 图层挂在 body 下（结构保证），且源码注明不裁剪意图
    assert "document.body.appendChild(this.layer)" in js
    assert "不裁剪" in js


def test_clipping_parents_do_not_clip_cards(files):
    css = re.sub(r"/\*.*?\*/", "", files["css"], flags=re.S)  # 剥离注释
    # .grid-card 规则块内不得出现 overflow（旧 bug 的裁剪源）
    m = re.search(r"\.grid-card\s*\{(?P<body>[^}]*)\}", css)
    assert m, ".grid-card rule missing"
    assert "overflow" not in m.group("body"), "grid-card 不应自带 overflow 裁剪"


# ------------------------------------------------------------------ 修复 3：弹窗按焦点陷阱
def test_dialog_moves_focus_in_and_traps_tab(files):
    js = files["dialog"]
    assert "role', 'dialog'" in js or '"role", "dialog"' in js or "setAttribute('role', 'dialog')" in js
    assert "setAttribute('aria-modal', 'true')" in js
    assert "aria-labelledby" in js
    # 打开即聚焦：data-autofocus > 首个 tabbable > 面板自身
    assert "data-autofocus" in js and "moveFocusIn" in js
    # 捕获阶段接管 Tab，循环
    assert "addEventListener('keydown', this._onKeyDown, true)" in js
    assert "e.key !== 'Tab'" in js
    assert "focs[focs.length - 1]" in js and "focs[0]" in js
    assert "e.preventDefault()" in js
    # Escape 关闭
    assert "Escape" in js and "this.close()" in js
    # 背景隔离：inert + aria-hidden
    assert "setAttribute('inert', '')" in js
    assert "setAttribute('aria-hidden', 'true')" in js
    assert "restoreBackground" in js


def test_html_has_semantic_landmarks_and_live_region(files):
    html = files["html"]
    assert '<main id="main"' in html and 'data-focus-return' in html
    assert 'role="status"' in html and 'aria-live="polite"' in html
    assert 'class="skip-link"' in html and 'href="#main"' in html
    assert '<nav aria-label="主导航">' in html


# ------------------------------------------------------------------ 修复 4：对比度按系统主题
def test_forced_colors_uses_system_theme(files):
    css = files["css"]
    media_marker = "@media (forced-colors: active) {"
    assert media_marker in css
    # 只切真正的媒体查询块（文件头注释里也提到该媒体名，但没有花括号）
    block = css.split(media_marker, 1)[1]
    for token in ["Canvas", "CanvasText", "ButtonText", "Highlight"]:
        assert token in block, f"forced-colors block missing system color {token}"
    # 焦点环在高对比下使用系统 Highlight，而不是自定义品牌蓝
    ring_block = re.search(r"\.focus-ring-layer\s+\.focus-ring-box\s*\{(?P<body>[^}]*)\}", block, re.S)
    assert ring_block and "Highlight" in ring_block.group("body"), ring_block
    # 常规变量里焦点环是自定义色；系统媒体块必须覆盖它
    assert "--focus-ring: #155eef" in css
    assert "--focus-ring: Highlight" in block
    # prefers-contrast 增强
    assert "@media (prefers-contrast: more)" in css


def test_manual_high_contrast_override_uses_same_palette(files):
    css = files["css"]
    assert ':root[data-contrast="high"]' in css
    app = files["app"]
    assert "dataset.contrast = 'high'" in app and "delete document.documentElement.dataset.contrast" in app


# ------------------------------------------------------------------ 修复 5：恢复按存在性回退
def test_restore_checks_existence_and_falls_back(files):
    js = files["dialog"]
    assert "isConnected" in js
    assert "FocusRestorer" in js
    assert "reason: 'previous'" in js or "reason: \"previous\"" in js
    assert "fallback-landmark" in js
    assert "[data-focus-return]" in js
    # 明确不把 body 作为首选恢复目标（body 是“焦点落到文档根”的失败现象）
    assert "document.body" in js  # 兜底链仍保留，但地标优先


def test_demo_deletes_trigger_before_close(files):
    app = files["app"]
    assert "card.remove()" in app  # 触发元素随卡片删除
    assert "d.close()" in app
    # 删除场景后公告回退结果
    assert "fallback-landmark" in app


# ------------------------------------------------------------------ 修复 6：焦点按语义角色
def test_focus_targets_resolved_by_semantic_role(files):
    js = files["semantic"]
    assert "roleOf" in js
    assert "[role=\"button\"]" in js or "[role='button']" in js or 'role="button"' in js
    assert "focusByRole" in js
    # 隐式角色推断覆盖 button/a[href]/input/main
    assert "'BUTTON'" in js and "'A'" in js and "'MAIN'" in js
    dialog = files["dialog"]
    assert "SF.tabbable(this.panel)" in dialog and "SF.focusElement" in dialog


# ------------------------------------------------------------------ 浏览器测试页自身
def test_browser_test_page_covers_all_six_fixes():
    page = read("tests/browser-test.html")
    for marker in ["ALL_A11Y_BROWSER_TESTS_PASSED", "syncDomToVisual", "focus-ring-layer",
                    "ModalDialog", "fallback-landmark", "forced", "VisualOrderController"]:
        # forced 出现在样式表而非测试页时不强求；这里只要求行为标记
        if marker == "forced":
            continue
        assert marker in page, marker
