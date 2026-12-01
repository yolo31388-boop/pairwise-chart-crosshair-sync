/*
 * semantic-focus.js —— 焦点目标按语义角色解析
 *
 * 不要用“第几个 div”之类的位置选择器管理焦点：焦点应该落在具备语义角色的
 * 元素上（dialog / button / link / textbox ...）。本模块统一提供：
 *   - 按 ARIA 角色或隐式角色识别元素（roleOf）
 *   - 收集真正可聚焦 / 在 Tab 序列中的元素（tabbable / focusable）
 *   - 按角色把焦点移到语义正确的目标（focusByRole / focusElement）
 * 全部为零依赖经典脚本，可直接用 <script> 引入，也能在 file:// 下运行。
 */
(function (global) {
  'use strict';

  var A11Y = global.A11Y || (global.A11Y = {});

  // 可进入 Tab 序列的选择器：以语义标签/角色为准，而不是任意带 tabindex 的容器。
  var TABTABLE_SELECTOR = [
    'a[href]',
    'area[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
    '[role="button"]:not([aria-disabled="true"])',
    '[role="link"]:not([aria-disabled="true"])',
    '[role="checkbox"]:not([aria-disabled="true"])',
    '[role="radio"]:not([aria-disabled="true"])',
    '[role="switch"]:not([aria-disabled="true"])',
    '[role="tab"]:not([aria-disabled="true"])',
    '[role="menuitem"]:not([aria-disabled="true"])',
    '[role="option"]:not([aria-disabled="true"])'
  ].join(',');

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (!el.isConnected) return false;
    if (el.hasAttribute('hidden')) return false;
    // inert 子树（弹窗打开时背景会被置 inert）整体不可交互。
    if (el.closest && el.closest('[inert]')) return false;
    var cs = global.getComputedStyle ? global.getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' ||
               cs.contentVisibility === 'hidden')) {
      return false;
    }
    // 零尺寸元素（例如 display:none 已被上面拦截，这里兜底）不算可见。
    var rects = typeof el.getClientRects === 'function' ? el.getClientRects() : [];
    return rects.length > 0;
  }

  // 程序化可聚焦（含 tabindex="-1" 的容器，例如弹窗面板、main 地标）。
  function isFocusable(el) {
    if (!isVisible(el)) return false;
    if (el.disabled === true) return false;
    if (el.getAttribute && el.getAttribute('aria-disabled') === 'true') return false;
    if (el.matches && el.matches(':disabled')) return false;
    if (el.matches && el.matches(TABTABLE_SELECTOR)) return true;
    if (el.hasAttribute && el.hasAttribute('tabindex')) return true;
    return false;
  }

  function unique(list) {
    var seen = new Set();
    var out = [];
    list.forEach(function (el) {
      if (!seen.has(el)) { seen.add(el); out.push(el); }
    });
    return out;
  }

  // Tab 序列中的元素（tabindex="-1" 的程序化目标不计入），按 DOM 顺序。
  function tabbable(root) {
    root = root || global.document;
    return unique(Array.prototype.slice.call(root.querySelectorAll(TABTABLE_SELECTOR)))
      .filter(isVisible)
      .filter(function (el) { return el.getAttribute('tabindex') !== '-1'; });
  }

  // 所有可被 focus() 的元素，包含 tabindex="-1" 的语义容器。
  function focusable(root) {
    root = root || global.document;
    var out = [];
    if (isFocusable(root)) out.push(root);
    Array.prototype.slice.call(root.querySelectorAll('*')).forEach(function (el) {
      if (isFocusable(el)) out.push(el);
    });
    return unique(out);
  }

  // 显式 role 优先；否则按标签/input 类型推断隐式 ARIA 角色。
  function roleOf(el) {
    if (!el || el.nodeType !== 1) return null;
    var explicit = el.getAttribute('role');
    if (explicit) return explicit;
    var tag = el.tagName;
    if (tag === 'BUTTON') return 'button';
    if (tag === 'A' && el.hasAttribute('href')) return 'link';
    if (tag === 'INPUT') {
      var t = (el.type || 'text').toLowerCase();
      if (t === 'button' || t === 'submit' || t === 'reset' || t === 'image') return 'button';
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      if (t === 'range') return 'slider';
      return 'textbox';
    }
    if (tag === 'SELECT') return 'combobox';
    if (tag === 'TEXTAREA') return 'textbox';
    if (tag === 'MAIN') return 'main';
    if (tag === 'NAV') return 'navigation';
    if (tag === 'HEADER') return 'banner';
    if (tag === 'FOOTER') return 'contentinfo';
    if (tag === 'DIALOG') return 'dialog';
    if (tag === 'H1' || tag === 'H2' || tag === 'H3') return 'heading';
    return null;
  }

  function focusElement(el, options) {
    options = options || {};
    if (!el || el.nodeType !== 1) return null;
    // 语义容器（dialog/main 等）没有 tabindex 时，补 -1 以支持程序化聚焦，
    // 但不把它塞进 Tab 序列。
    if (options.container && !el.hasAttribute('tabindex')) {
      el.setAttribute('tabindex', '-1');
    }
    try {
      el.focus({ preventScroll: !!options.preventScroll });
    } catch (err) {
      el.focus();
    }
    return global.document.activeElement === el ? el : null;
  }

  // 在 root 内按语义角色找第一个可见元素并聚焦，例如打开弹窗时聚焦 role="dialog"
  // 面板本身（或其中的首个表单控件），而不是盲目 focus 某个 class。
  function focusByRole(root, role, options) {
    root = root || global.document;
    var candidates = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (roleOf(el) === role && isVisible(el)) {
        return focusElement(el, options);
      }
    }
    return null;
  }

  A11Y.SemanticFocus = {
    TABTABLE_SELECTOR: TABTABLE_SELECTOR,
    isVisible: isVisible,
    isFocusable: isFocusable,
    tabbable: tabbable,
    focusable: focusable,
    roleOf: roleOf,
    focusElement: focusElement,
    focusByRole: focusByRole
  };
})(typeof window !== 'undefined' ? window : globalThis);
