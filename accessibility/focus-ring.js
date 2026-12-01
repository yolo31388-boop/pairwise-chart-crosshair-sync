/*
 * focus-ring.js —— 焦点环画在“不裁剪层”上
 *
 * 问题：旧实现把焦点环作为元素自身的 border / box-shadow（描边）绘制，
 * 而外层卡片容器带 overflow:hidden（圆角裁切），焦点环伸出的一半被父容器
 * 裁掉；高对比度下自定义颜色又可能和背景同色，完全看不见。
 *
 * 修复：在 <body> 下挂一个与任何裁剪祖先都无关的固定定位图层
 * (#focus-ring-layer > .focus-ring-box)，按焦点元素的视口矩形实时摆放
 * 环框；图层 pointer-events:none、z-index 极高，不参与布局、不拦截点击，
 * 滚动/缩放/尺寸变化时跟随。环的颜色全部来自 CSS 变量：
 *   - 普通主题：品牌蓝 + 白色光晕的双环；
 *   - @media (forced-colors: active) 或 [data-contrast="high"]：
 *     切换到系统色 Highlight / Canvas，保证与背景必有对比。
 * 原生 :focus-visible 描边保留为 JS 失效时的兜底；图层显示时给目标打
 * data-focus-ring-active，CSS 据此收起原生描边，避免双环。
 */
(function (global) {
  'use strict';

  var A11Y = global.A11Y || (global.A11Y = {});
  var OFFSET = 4; // 环相对元素外边缘的间距（px）

  function FocusRingLayer(options) {
    options = options || {};
    this.offset = options.offset || OFFSET;
    this.target = null;
    this.keyboardModality = false;
    this._scrollQueued = false;

    this.layer = global.document.createElement('div');
    this.layer.className = 'focus-ring-layer';
    this.layer.id = 'focus-ring-layer';
    this.layer.setAttribute('aria-hidden', 'true');

    this.box = global.document.createElement('div');
    this.box.className = 'focus-ring-box';
    this.box.style.display = 'none';
    this.layer.appendChild(this.box);
    global.document.body.appendChild(this.layer);

    this._onFocusIn = this.handleFocusIn.bind(this);
    this._onFocusOut = this.handleFocusOut.bind(this);
    this._onPointerDown = function () { self.keyboardModality = false; };
    this._onKeyDown = function () { self.keyboardModality = true; };
    this._onScroll = this.requestUpdate.bind(this);
    this._onResize = this.requestUpdate.bind(this);
    var self = this;

    global.document.addEventListener('focusin', this._onFocusIn);
    global.document.addEventListener('focusout', this._onFocusOut);
    global.document.addEventListener('pointerdown', this._onPointerDown, true);
    global.document.addEventListener('keydown', this._onKeyDown, true);
    global.addEventListener('scroll', this._onScroll, true);
    global.addEventListener('resize', this._onResize);

    if (typeof global.ResizeObserver === 'function') {
      this._ro = new ResizeObserver(this.requestUpdate.bind(this));
    }
  }

  FocusRingLayer.prototype.handleFocusIn = function (e) {
    var el = e.target;
    if (!el || el === global.document.body || el === global.document.documentElement) {
      this.hide();
      return;
    }
    // 键盘操作，或浏览器自己判定该元素应显示 :focus-visible 时才出环。
    var matchesFV = false;
    try { matchesFV = !!(el.matches && el.matches(':focus-visible')); } catch (err) { matchesFV = false; }
    if (!this.keyboardModality && !matchesFV) { this.hide(); return; }
    this.show(el);
  };

  FocusRingLayer.prototype.handleFocusOut = function () {
    // focusout 后焦点可能立刻转到下一个元素（随后 focusin 会重新 show）。
    this.hide();
  };

  FocusRingLayer.prototype.show = function (el) {
    if (this.target && this.target !== el) {
      this.target.removeAttribute('data-focus-ring-active');
      if (this._ro) this._ro.unobserve(this.target);
    }
    this.target = el;
    el.setAttribute('data-focus-ring-active', '');
    this.layer.classList.add('is-visible');
    this.box.style.display = 'block';
    if (this._ro) { try { this._ro.observe(el); } catch (err) {} }
    this.update();
  };

  FocusRingLayer.prototype.hide = function () {
    if (this.target) {
      this.target.removeAttribute('data-focus-ring-active');
      if (this._ro) { try { this._ro.unobserve(this.target); } catch (err) {} }
    }
    this.target = null;
    this.layer.classList.remove('is-visible');
    this.box.style.display = 'none';
  };

  FocusRingLayer.prototype.requestUpdate = function () {
    if (this._scrollQueued) return;
    this._scrollQueued = true;
    var self = this;
    global.requestAnimationFrame(function () {
      self._scrollQueued = false;
      self.update();
    });
  };

  // 按目标视口矩形摆放环框；图层本身 fixed 且在 body 下，不受任何
  // overflow:hidden 祖先裁剪。
  FocusRingLayer.prototype.update = function () {
    if (!this.target || !this.layer.classList.contains('is-visible')) return;
    var r = this.target.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) { this.box.style.display = 'none'; return; }
    var off = this.offset;
    this.box.style.display = 'block';
    this.box.style.left = (r.left - off) + 'px';
    this.box.style.top = (r.top - off) + 'px';
    this.box.style.width = (r.width + off * 2) + 'px';
    this.box.style.height = (r.height + off * 2) + 'px';
    this.box.style.borderRadius = Math.max(6, Math.min(14, r.borderRadius ? 0 : 10)) + 'px';
  };

  FocusRingLayer.prototype.destroy = function () {
    global.document.removeEventListener('focusin', this._onFocusIn);
    global.document.removeEventListener('focusout', this._onFocusOut);
    global.document.removeEventListener('pointerdown', this._onPointerDown, true);
    global.document.removeEventListener('keydown', this._onKeyDown, true);
    global.removeEventListener('scroll', this._onScroll, true);
    global.removeEventListener('resize', this._onResize);
    if (this._ro) this._ro.disconnect();
    this.layer.remove();
  };

  A11Y.FocusRingLayer = FocusRingLayer;
})(typeof window !== 'undefined' ? window : globalThis);
