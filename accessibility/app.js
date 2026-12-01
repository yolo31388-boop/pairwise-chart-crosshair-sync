/*
 * app.js —— 演示页组装
 *
 * 场景 1：视觉顺序与 DOM 顺序不一致的栅格自定义组件，由
 *   VisualOrderController 按视觉布局重排并接管 Tab。
 * 场景 2：普通设置弹窗，验证打开移入焦点 + 焦点陷阱 + Esc 恢复。
 * 场景 3：来源卡片编辑弹窗，弹窗内删除触发元素后关闭，验证
 *   FocusRestorer 的存在性回退（焦点落到 <main data-focus-return>）。
 * 全局挂载 FocusRingLayer，所有键盘焦点都走不裁剪的环图层。
 */
(function () {
  'use strict';

  var A11Y = window.A11Y;
  var SF = A11Y.SemanticFocus;

  function announce(message) {
    var region = document.getElementById('live-status');
    if (region) region.textContent = message;
  }

  // ------------------------------------------------------------- 场景 1：栅格
  // DOM 源码顺序（sourceOrder）与栅格显式放置的视觉位置（placement）故意不同。
  var GRID_ITEMS = [
    { id: 'overview', icon: '📊', title: '数据总览', desc: '关键指标与趋势', pos: { row: 1, col: 1 } },
    { id: 'users',    icon: '👥', title: '用户管理', desc: '账号与权限',     pos: { row: 1, col: 3 } },
    { id: 'orders',   icon: '🧾', title: '订单管理', desc: '交易与退款',     pos: { row: 1, col: 2 } },
    { id: 'settings', icon: '⚙️', title: '系统设置', desc: '参数与开关',     pos: { row: 2, col: 2 } },
    { id: 'audit',    icon: '📜', title: '日志审计', desc: '操作留痕',       pos: { row: 2, col: 1 } },
    { id: 'backup',   icon: '💾', title: '数据备份', desc: '快照与恢复',     pos: { row: 2, col: 3 } }
  ];

  function buildGrid() {
    var grid = document.getElementById('visual-grid');
    if (!grid) return null;

    GRID_ITEMS.forEach(function (item) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'grid-card';
      card.setAttribute('data-visual-item', item.id);
      card.setAttribute('aria-pressed', 'false');
      // 显式栅格放置：这是“视觉顺序”的来源，与下面的 DOM 追加顺序不同。
      card.style.gridRow = String(item.pos.row);
      card.style.gridColumn = String(item.pos.col);
      card.innerHTML =
        '<span class="card-icon" aria-hidden="true">' + item.icon + '</span>' +
        '<span class="card-title">' + item.title + '</span>' +
        '<span class="card-desc">' + item.desc + '</span>';
      card.addEventListener('click', function () {
        grid.querySelectorAll('.grid-card').forEach(function (c) {
          c.setAttribute('aria-pressed', c === card ? 'true' : 'false');
        });
        announce('选中栅格项：' + item.title + '（键盘 Tab 按视觉行优先顺序移动）');
      });
      grid.appendChild(card); // 按 GRID_ITEMS 源码顺序入 DOM
    });

    var controller = new A11Y.VisualOrderController(grid, {
      onChange: function (order) {
        var names = order.map(function (el) {
          var data = GRID_ITEMS.find(function (g) { return g.id === el.getAttribute('data-visual-item'); });
          return data ? data.title : el.textContent;
        });
        var orderEl = document.getElementById('visual-order-readout');
        if (orderEl) orderEl.textContent = names.join(' → ');
      }
    });
    return controller;
  }

  // ------------------------------------------------------------- 场景 2：设置弹窗
  function wireSettingsDialog() {
    var trigger = document.getElementById('open-settings');
    if (!trigger) return;
    trigger.addEventListener('click', function () {
      var dialog = new A11Y.ModalDialog({
        trigger: trigger,
        title: '无障碍与焦点设置',
        content:
          '<label>焦点环粗细（px）' +
          '  <input id="setting-ring-width" type="number" min="2" max="8" value="3" data-autofocus>' +
          '</label>' +
          '<label>高对比度策略' +
          '  <select id="setting-contrast">' +
          '    <option value="system">跟随系统主题（forced-colors）</option>' +
          '    <option value="high">手动高对比</option>' +
          '    <option value="normal">常规</option>' +
          '  </select>' +
          '</label>' +
          '<label style="flex-direction:row;align-items:center;gap:8px">' +
          '  <input id="setting-ring-layer" type="checkbox" checked> 使用不裁剪焦点环图层' +
          '</label>' +
          '<div class="modal-actions">' +
          '  <button type="button" class="btn" id="settings-cancel">取消</button>' +
          '  <button type="button" class="btn btn-primary" id="settings-save">保存</button>' +
          '</div>',
        onOpen: function (d) {
          var cancel = d.panel.querySelector('#settings-cancel');
          var save = d.panel.querySelector('#settings-save');
          if (cancel) cancel.addEventListener('click', function () { d.close(); });
          if (save) save.addEventListener('click', function () {
            var w = d.panel.querySelector('#setting-ring-width');
            var mode = d.panel.querySelector('#setting-contrast');
            if (w) document.documentElement.style.setProperty('--ring-width', (parseInt(w.value, 10) || 3) + 'px');
            if (mode && mode.value === 'high') document.documentElement.dataset.contrast = 'high';
            else delete document.documentElement.dataset.contrast;
            announce('设置已保存：焦点环 ' + (w ? w.value : 3) + 'px，对比度策略 ' + (mode ? mode.value : 'system'));
            d.close();
          });
        },
        onClose: function (info) {
          announce('设置弹窗已关闭，焦点' +
            (info.restore.reason === 'previous' ? '恢复到打开按钮' : '回退到语义地标'));
        }
      });
      dialog.open();
    });
  }

  // ------------------------------------------------------------- 场景 3：删除触发元素后的恢复
  function wireSourceCards() {
    var list = document.getElementById('source-list');
    if (!list) return;

    list.querySelectorAll('.source-card').forEach(function (card) {
      var editBtn = card.querySelector('.edit-source');
      if (!editBtn) return;
      editBtn.addEventListener('click', function () {
        var name = card.querySelector('.source-name').textContent;
        var dialog = new A11Y.ModalDialog({
          trigger: editBtn,
          title: '编辑来源：' + name,
          content:
            '<p style="margin:0;color:var(--muted)">这个弹窗的触发按钮位于下方来源卡片中。' +
            '点击“删除该来源并关闭”会把触发元素从 DOM 移除，用于验证关闭后的焦点存在性回退。</p>' +
            '<div class="modal-actions" style="margin-top:6px">' +
            '  <button type="button" class="btn btn-danger" id="delete-source-btn">删除该来源并关闭</button>' +
            '  <button type="button" class="btn" id="edit-cancel">取消</button>' +
            '</div>',
          onOpen: function (d) {
            var del = d.panel.querySelector('#delete-source-btn');
            var cancel = d.panel.querySelector('#edit-cancel');
            if (cancel) cancel.addEventListener('click', function () { d.close(); });
            if (del) del.addEventListener('click', function () {
              card.remove(); // 触发元素随之被删除
              d.close();
              var active = document.activeElement;
              announce('来源已删除；焦点恢复结果：' +
                (d.lastRestore.reason === 'previous' ? '原元素仍存在' :
                 d.lastRestore.reason === 'fallback-landmark' ? '原元素已删除，回退到 <main> 地标' :
                 d.lastRestore.reason));
              if (active === document.querySelector('main#main')) {
                // 回退聚焦到 main 后给一个可见的环，证明焦点没有落到 body。
                if (window.A11Y.ring) window.A11Y.ring.show(active);
              }
            });
          },
          onClose: function (info) {
            if (info.restore.reason !== 'previous') {
              announce('弹窗关闭：原触发元素已不存在，焦点按存在性回退到 ' +
                (info.restore.target && (info.restore.target.id || info.restore.target.tagName)));
            }
          }
        });
        dialog.open();
      });
    });
  }

  // ------------------------------------------------------------- 高对比手动开关
  function wireContrastToggle() {
    var toggle = document.getElementById('contrast-sim');
    if (!toggle) return;
    toggle.addEventListener('change', function () {
      if (toggle.checked) document.documentElement.dataset.contrast = 'high';
      else delete document.documentElement.dataset.contrast;
      announce(toggle.checked ? '已手动切换到高对比主题（系统 forced-colors 时由媒体查询自动生效）'
                              : '已恢复常规主题');
    });
  }

  // ------------------------------------------------------------- 启动
  function init() {
    // 不裁剪焦点环图层（全局单例）。
    window.A11Y.ring = new A11Y.FocusRingLayer();
    window.A11Y.gridController = buildGrid();
    wireSettingsDialog();
    wireSourceCards();
    wireContrastToggle();
    announce('页面就绪：用 Tab 在栅格中移动，观察焦点顺序是否与视觉行序一致。');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
