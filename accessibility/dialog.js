/*
 * dialog.js —— 弹窗：打开即移入焦点 + Tab 焦点陷阱 + 关闭按存在性回退
 *
 * 覆盖三个问题：
 *   1. 弹窗打开后焦点没移入、Tab 仍落在背景页：
 *      open() 时把焦点移到语义正确的初始目标（[data-autofocus] > 弹窗内
 *      第一个可聚焦控件 > role="dialog" 面板本身 tabindex=-1）；同时把
 *      背景的 body 直接子节点置 inert（并记 aria-hidden），背景移出 Tab
 *      序列；弹窗内捕获阶段接管 Tab，在可聚焦元素间循环，Escape 关闭。
 *   2. 关闭后恢复到原元素，但原元素可能已被删除（例如弹窗里删掉了来源
 *      卡片），焦点落到 document.body（文档根）：
 *      FocusRestorer.restore() 先校验保存的触发元素 isConnected 且可见
 *      可用；不存在则沿回退链落到稳定语义地标 [data-focus-return]
 *      （<main tabindex="-1">）/ role="main"，而不是 body。
 *   3. 焦点目标全部按语义角色收集（SemanticFocus），不依赖具体 class。
 */
(function (global) {
  'use strict';

  var A11Y = global.A11Y || (global.A11Y = {});
  var SF = A11Y.SemanticFocus;
  var seq = 0;

  // ---------------------------------------------------------------- 焦点恢复
  var FocusRestorer = {
    // 原触发元素是否仍然存在于文档、可见、未禁用。
    isAlive: function (el) {
      return !!el && el.nodeType === 1 && el.isConnected && SF.isVisible(el) &&
             el.getAttribute('aria-disabled') !== 'true' && el.disabled !== true;
    },

    // 返回 { target, reason }；reason ∈ previous | fallback-landmark | body。
    restore: function (previous, options) {
      options = options || {};
      if (this.isAlive(previous)) {
        SF.focusElement(previous);
        return { target: previous, reason: 'previous' };
      }
      // 存在性回退链：页面显式标记的稳定返回地标 -> <main>/[role=main]。
      var fallback = options.fallbackRoot ||
        global.document.querySelector('[data-focus-return]') ||
        global.document.querySelector('main[tabindex="-1"]') ||
        global.document.querySelector('main, [role="main"]');
      if (fallback) {
        if (!fallback.hasAttribute('tabindex')) fallback.setAttribute('tabindex', '-1');
        SF.focusElement(fallback, { container: true });
        return { target: fallback, reason: 'fallback-landmark' };
      }
      if (global.document.body) {
        if (!global.document.body.hasAttribute('tabindex')) {
          global.document.body.setAttribute('tabindex', '-1');
        }
        SF.focusElement(global.document.body, { container: true });
        return { target: global.document.body, reason: 'body' };
      }
      return { target: null, reason: 'none' };
    }
  };

  // ---------------------------------------------------------------- 弹窗
  function ModalDialog(options) {
    this.options = options || {};
    this.closed = false;
    this.previous = null;
    this.lastRestore = null;
    this._backgroundState = [];
    this._onKeyDown = this.handleKeyDown.bind(this);
  }

  ModalDialog.prototype.open = function () {
    var opts = this.options;
    this.previous = opts.trigger || global.document.activeElement;

    var uid = ++seq;
    var titleId = 'a11y-dialog-title-' + uid;

    var overlay = global.document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.setAttribute('data-dialog-overlay', '');

    var panel = global.document.createElement('div');
    panel.className = 'modal-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', titleId);
    panel.setAttribute('tabindex', '-1'); // 面板自身可作为焦点兜底

    var title = global.document.createElement('h2');
    title.className = 'modal-title';
    title.id = titleId;
    title.textContent = opts.title || '对话框';
    panel.appendChild(title);

    if (typeof opts.content === 'string') {
      var body = global.document.createElement('div');
      body.className = 'modal-body';
      body.innerHTML = opts.content;
      panel.appendChild(body);
    } else if (opts.content && opts.content.nodeType === 1) {
      panel.appendChild(opts.content);
    }

    var closeBtn = global.document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'modal-close btn btn-ghost';
    closeBtn.textContent = opts.closeLabel || '关闭';
    closeBtn.setAttribute('aria-label', opts.closeAriaLabel || '关闭对话框');
    panel.appendChild(closeBtn);
    this.closeButton = closeBtn;

    overlay.appendChild(panel);
    this.overlay = overlay;
    this.panel = panel;

    // 背景隔离：body 的其他直接子节点 inert + aria-hidden（环图层除外）。
    this.isolateBackground(overlay);

    global.document.body.appendChild(overlay);

    closeBtn.addEventListener('click', this.close.bind(this));
    overlay.addEventListener('mousedown', function (e) {
      if (e.target === overlay) this.close();
    }.bind(this));
    global.document.addEventListener('keydown', this._onKeyDown, true);

    // 打开即把焦点移入弹窗：语义正确的初始目标优先。
    this.moveFocusIn();
    if (typeof opts.onOpen === 'function') opts.onOpen(this);
    return this;
  };

  ModalDialog.prototype.isolateBackground = function (overlay) {
    var self = this;
    Array.prototype.slice.call(global.document.body.children).forEach(function (child) {
      if (child === overlay) return;
      if (child.id === 'focus-ring-layer' ||
          child.classList.contains('focus-ring-layer')) return;
      if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE') return;
      var hadInert = child.hasAttribute('inert');
      var prevAriaHidden = child.getAttribute('aria-hidden');
      child.setAttribute('inert', '');
      child.setAttribute('aria-hidden', 'true');
      self._backgroundState.push({ el: child, hadInert: hadInert, prevAriaHidden: prevAriaHidden });
    });
  };

  ModalDialog.prototype.restoreBackground = function () {
    this._backgroundState.forEach(function (state) {
      if (!state.hadInert) state.el.removeAttribute('inert');
      if (state.prevAriaHidden === null) state.el.removeAttribute('aria-hidden');
      else state.el.setAttribute('aria-hidden', state.prevAriaHidden);
    });
    this._backgroundState = [];
  };

  ModalDialog.prototype.moveFocusIn = function () {
    var autofocus = this.panel.querySelector('[data-autofocus]');
    if (autofocus && SF.isVisible(autofocus)) { SF.focusElement(autofocus); return; }
    var focs = SF.tabbable(this.panel);
    if (focs.length) { SF.focusElement(focs[0]); return; }
    SF.focusElement(this.panel, { container: true });
  };

  // 焦点陷阱：Tab 在弹窗可聚焦元素间循环；Escape 关闭。
  ModalDialog.prototype.handleKeyDown = function (e) {
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }
    if (e.key !== 'Tab') return;
    var focs = SF.tabbable(this.panel);
    if (focs.length === 0) {
      e.preventDefault();
      SF.focusElement(this.panel, { container: true });
      return;
    }
    var active = global.document.activeElement;
    var idx = focs.indexOf(active);
    e.preventDefault(); // 弹窗内永远不允许 Tab 跑到背景
    if (idx === -1) {
      SF.focusElement(focs[0]);
      return;
    }
    if (e.shiftKey) {
      SF.focusElement(idx === 0 ? focs[focs.length - 1] : focs[idx - 1]);
    } else {
      SF.focusElement(idx === focs.length - 1 ? focs[0] : focs[idx + 1]);
    }
  };

  ModalDialog.prototype.close = function () {
    if (this.closed) return;
    this.closed = true;
    global.document.removeEventListener('keydown', this._onKeyDown, true);
    if (this.overlay && this.overlay.parentNode) {
      this.overlay.parentNode.removeChild(this.overlay);
    }
    this.restoreBackground();
    // 存在性回退：原触发元素可能已被删除。
    this.lastRestore = FocusRestorer.restore(this.previous, {
      fallbackRoot: this.options.fallbackRoot
    });
    if (typeof this.options.onClose === 'function') {
      this.options.onClose({ restore: this.lastRestore, dialog: this });
    }
  };

  ModalDialog.FocusRestorer = FocusRestorer;
  A11Y.ModalDialog = ModalDialog;
  A11Y.FocusRestorer = FocusRestorer;
})(typeof window !== 'undefined' ? window : globalThis);
