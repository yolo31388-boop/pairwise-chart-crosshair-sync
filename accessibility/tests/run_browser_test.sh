#!/usr/bin/env bash
# 在真实 Headless Chrome/Edge 中运行 accessibility/tests/browser-test.html。
# 用途：验证六修复的运行时行为（真实布局排序、合成键盘事件、焦点移动、
# 焦点环图层几何、弹窗陷阱与存在性回退）。纯本机工具，不依赖 npm。
# 用法：bash accessibility/tests/run_browser_test.sh
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
A11Y_DIR="$(dirname "$SCRIPT_DIR")"

CHROME="/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
EDGE="/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
if [ -x "$CHROME" ]; then BROWSER="$CHROME";
elif [ -x "$EDGE" ]; then BROWSER="$EDGE";
else echo "[a11y-browser] 未找到 Windows Chrome/Edge"; exit 2; fi

# Windows 浏览器无法直接访问 WSL 路径，先把 accessibility/ 复制到
# Windows 可访问的 Public 暂存目录（交付物仍以仓库内文件为准）。
STAGE_WSL="/mnt/c/Users/Public/a11y-check"
STAGE_WIN='C:\Users\Public\a11y-check'
URL="file:///C:/Users/Public/a11y-check/accessibility/tests/browser-test.html"
DOM_OUT="/tmp/a11y-browser-dom.html"
ERR_OUT="/tmp/a11y-browser-err.txt"

echo "[a11y-browser] browser: $BROWSER"
rm -rf "$STAGE_WSL"
mkdir -p "$STAGE_WSL"
cp -r "$A11Y_DIR" "$STAGE_WSL/accessibility"

"$BROWSER" \
  --headless=new \
  --disable-gpu \
  --no-first-run \
  --no-default-browser-check \
  --disable-extensions \
  --window-size=1280,900 \
  --user-data-dir="${STAGE_WIN}\\profile" \
  --virtual-time-budget=15000 \
  --dump-dom \
  "$URL" > "$DOM_OUT" 2> "$ERR_OUT"
RC=$?

echo "[a11y-browser] chrome exit=$RC"
# 打印测试页输出的每条断言（dump-dom 中 <pre id="results"> 的文本）。
grep -oE '(PASS|FAIL) \| [^<]*' "$DOM_OUT" | sed 's/^/  /' || true
RESULT_ATTR=$(grep -oE 'data-a11y-result="(pass|fail)"' "$DOM_OUT" | head -1 || true)
FAIL_COUNT=$(grep -oE 'data-a11y-failures="[0-9]+"' "$DOM_OUT" | head -1 || true)
echo "[a11y-browser] result attr: ${RESULT_ATTR:-<missing>} ${FAIL_COUNT}"

if [ "$RESULT_ATTR" = 'data-a11y-result="pass"' ] && [ "$RC" -eq 0 ]; then
  echo "[a11y-browser] UNIT BROWSER TESTS PASSED"
else
  echo "[a11y-browser] UNIT BROWSER TESTS FAILED (see $DOM_OUT / $ERR_OUT)"
  tail -20 "$ERR_OUT" 2>/dev/null || true
  exit 1
fi

# ---------------------------------------------------------------- 真实页面冒烟
# 直接 dump 真实 index.html 的初始化后 DOM：验证五个脚本无加载/初始化错误，
# app.js 构建的栅格已按视觉顺序重排，顺序读数已填充。
INDEX_OUT="/tmp/a11y-index-dom.html"
"$BROWSER" \
  --headless=new --disable-gpu --no-first-run --no-default-browser-check \
  --disable-extensions --window-size=1280,900 \
  --user-data-dir="${STAGE_WIN}\\profile-index" \
  --virtual-time-budget=15000 --dump-dom \
  "file:///C:/Users/Public/a11y-check/accessibility/index.html" > "$INDEX_OUT" 2>/dev/null
INDEX_RC=$?
echo "[a11y-index] chrome exit=$INDEX_RC"
grep -q '数据总览 → 订单管理 → 用户管理 → 日志审计 → 系统设置 → 数据备份' "$INDEX_OUT" \
  && echo "[a11y-index] visual order readout correct" \
  || { echo "[a11y-index] FAIL: readout not found"; grep -o 'visual-order-readout[^<]*<[^>]*>[^<]*' "$INDEX_OUT" | head -2; exit 1; }
GRID_CARDS=$(grep -o 'class="grid-card"' "$INDEX_OUT" | wc -l)
echo "[a11y-index] grid cards rendered: $GRID_CARDS"
[ "$GRID_CARDS" -eq 6 ] || { echo "[a11y-index] FAIL: expected 6 cards"; exit 1; }
grep -q 'id="open-settings"' "$INDEX_OUT" && grep -q 'id="source-list"' "$INDEX_OUT" \
  && echo "[a11y-index] dialog triggers and source list present" \
  || { echo "[a11y-index] FAIL: key page sections missing"; exit 1; }

echo "[a11y-browser] ALL BROWSER CHECKS PASSED"
exit 0
