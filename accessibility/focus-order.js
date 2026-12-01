/*
 * focus-order.js —— Tab 顺序按视觉布局（栅格行优先）
 *
 * 问题：自定义栅格组件里 DOM 源码顺序与 grid 放置后的视觉顺序不一致，
 * 浏览器原生 Tab 按 DOM 顺序走，焦点在屏幕上左右横跳。
 *
 * 修复（两层，缺一不可）：
 *   1. computeVisualOrder() 用 getBoundingClientRect 把可聚焦项按
 *      “先分行（top 聚类）、行内按 left”排序，得到视觉阅读顺序；
 *   2. syncDomToVisual() 直接把节点按视觉顺序重新 append 到容器，
 *      让 DOM 顺序、Tab 顺序、读屏顺序三者一致（根治）；
 *   3. 同时安装 keydown 处理：在组件内部按视觉顺序响应 Tab/Shift+Tab，
 *      边界不拦截，交给浏览器把焦点移到组件外的下一个控件（不做陷阱）；
 *      方向键按视觉几何移动（栅格组件的标准键盘行为）。
 * 容器尺寸变化（响应式断点改变行列）后防抖重算。
 */
(function (global) {
  'use strict';

  var A11Y = global.A11Y || (global.A11Y = {});
  var SF = A11Y.SemanticFocus;

  function VisualOrderController(container, options) {
    if (!container || container.nodeType !== 1) {
      throw new Error('VisualOrderController: 需要容器元素');
    }
    this.container = container;
    this.itemSelector = (options && options.itemSelector) || '[data-visual-item]';
    this.items = [];
    this.onChange = (options && options.onChange) || null;
    this._raf = 0;
    this._resizeTimer = 0;
    this._onKeyDown = this.handleKeyDown.bind(this);
    this._onResize = this.scheduleRefresh.bind(this);

    container.addEventListener('keydown', this._onKeyDown);
    global.addEventListener('resize', this._onResize);
    this.syncDomToVisual();
  }

  VisualOrderController.prototype.getItemElements = function () {
    var self = this;
    return Array.prototype.slice.call(this.container.querySelectorAll(this.itemSelector))
      .filter(function (el) { return SF.isVisible(el); });
  };

  // 把带矩形的项聚成视觉行：top 接近（同一行高度量级）归为一行。
  VisualOrderController.prototype.clusterRows = function (rectItems) {
    var byTop = rectItems.slice().sort(function (a, b) {
      return a.rect.top - b.rect.top;
    });
    var rows = [];
    byTop.forEach(function (item) {
      var tolerance = Math.max(8, item.rect.height * 0.6);
      var row = null;
      for (var i = 0; i < rows.length; i++) {
        if (Math.abs(rows[i].top - item.rect.top) <= tolerance) { row = rows[i]; break; }
      }
      if (row) {
        row.items.push(item);
        row.top = Math.min(row.top, item.rect.top);
      } else {
        rows.push({ top: item.rect.top, items: [item] });
      }
    });
    rows.sort(function (a, b) { return a.top - b.top; });
    return rows;
  };

  // 核心：返回按视觉布局（行优先、行内从左到右）排序的元素数组。
  VisualOrderController.prototype.computeVisualOrder = function () {
    var rectItems = this.getItemElements().map(function (el) {
      return { el: el, rect: el.getBoundingClientRect() };
    }).filter(function (it) { return it.rect.width > 0 && it.rect.height > 0; });

    var rows = this.clusterRows(rectItems);
    var ordered = [];
    rows.forEach(function (row) {
      row.items.sort(function (a, b) { return a.rect.left - b.rect.left; });
      row.items.forEach(function (it) { ordered.push(it.el); });
    });
    return ordered;
  };

  // 根治手段：按视觉顺序重排 DOM 节点（appendChild 对已存在节点是移动）。
  VisualOrderController.prototype.syncDomToVisual = function () {
    var order = this.computeVisualOrder();
    var self = this;
    order.forEach(function (el) {
      if (el.parentNode === self.container) self.container.appendChild(el);
    });
    this.items = order;
    this.applyRovingTabindex();
    if (this.onChange) this.onChange(this.items);
    return this.items;
  };

  // 漫游 tabindex：当前项 tabindex=0，其余 -1；Tab 键由本控制器按视觉顺序驱动。
  VisualOrderController.prototype.applyRovingTabindex = function () {
    var active = global.document.activeElement;
    var activeIndex = this.items.indexOf(active);
    if (activeIndex < 0) activeIndex = 0;
    this.items.forEach(function (el, i) {
      el.setAttribute('tabindex', i === activeIndex ? '0' : '-1');
    });
  };

  VisualOrderController.prototype.setActive = function (el) {
    if (this.items.indexOf(el) < 0) return;
    this.items.forEach(function (x) {
      x.setAttribute('tabindex', x === el ? '0' : '-1');
    });
    SF.focusElement(el);
  };

  VisualOrderController.prototype.move = function (delta) {
    var idx = this.items.indexOf(global.document.activeElement);
    if (idx < 0) idx = 0;
    var next = idx + delta;
    if (next < 0 || next >= this.items.length) return false; // 边界：不拦截
    this.setActive(this.items[next]);
    return true;
  };

  // 方向键：左右沿视觉顺序；上下找几何上最近的同行列项。
  VisualOrderController.prototype.handleArrows = function (e) {
    var key = e.key;
    if (key === 'ArrowRight') { e.preventDefault(); this.move(1); return; }
    if (key === 'ArrowLeft') { e.preventDefault(); this.move(-1); return; }
    var vertical = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
    if (!vertical) return;
    var current = global.document.activeElement;
    var curRect = current && current.getBoundingClientRect ? current.getBoundingClientRect() : null;
    if (!curRect) return;
    var candidates = this.items.filter(function (el) { return el !== current; });
    var best = null;
    var bestScore = Infinity;
    candidates.forEach(function (el) {
      var r = el.getBoundingClientRect();
      var dy = vertical > 0 ? r.top - curRect.top : curRect.top - r.top;
      if (dy <= curRect.height * 0.4) return; // 必须在目标方向的另一行
      var dx = Math.abs((r.left + r.width / 2) - (curRect.left + curRect.width / 2));
      var score = dy + dx * 0.2;
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best) { e.preventDefault(); this.setActive(best); }
  };

  VisualOrderController.prototype.handleKeyDown = function (e) {
    if (e.key === 'Tab') {
      var idx = this.items.indexOf(global.document.activeElement);
      if (idx < 0) {
        this.items = this.computeVisualOrder();
        idx = this.items.indexOf(global.document.activeElement);
      }
      if (idx < 0) return; // 焦点不在组件项上：交给原生行为
      var next = idx + (e.shiftKey ? -1 : 1);
      if (next < 0 || next >= this.items.length) return; // 到边界：放行，离开组件
      e.preventDefault();
      this.setActive(this.items[next]);
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' ||
        e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      this.handleArrows(e);
    }
  };

  // 响应式断点改变栅格行列后，视觉顺序可能变化，防抖重排。
  VisualOrderController.prototype.scheduleRefresh = function () {
    var self = this;
    global.clearTimeout(this._resizeTimer);
    this._resizeTimer = global.setTimeout(function () {
      self.syncDomToVisual();
    }, 150);
  };

  VisualOrderController.prototype.destroy = function () {
    this.container.removeEventListener('keydown', this._onKeyDown);
    global.removeEventListener('resize', this._onResize);
    global.clearTimeout(this._resizeTimer);
  };

  A11Y.VisualOrderController = VisualOrderController;
})(typeof window !== 'undefined' ? window : globalThis);
