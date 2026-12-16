/* Batared 笔记图片查看器 + 返回键守卫（2.2.0）
 *
 * 1. 笔记详情页点击正文图片（图集 / 笔记内容里的图片）→ 用应用内画廊打开：
 *    全屏黑底、左右滑切换、点击图片或 × 关闭、顶部显示页码。
 *    在捕获阶段拦住点击并阻止站点自己的预览层，保证“看图状态”由我们掌控。
 * 2. 看图时按系统返回（手势返回 / 返回键）：原生 onBackPressed 调
 *    window.__bataredHandleBack()，先把画廊关掉并返回 'gallery'，不再退出笔记。
 *
 * 与外壳脚本（injectMobileHelpers）里已有的 __bataredCloseMediaViewer /
 * openImageOverlay 互不冲突：沉浸浏览开启时让旧逻辑继续接管。
 */
(function () {
  if (window.__bataredGalleryHooked) {
    return;
  }
  window.__bataredGalleryHooked = true;

  function bridge() {
    return window.XhsNativeBridge || null;
  }

  function log(message) {
    try {
      var b = bridge();
      if (b && b.log) {
        b.log('Gallery: ' + message);
      }
    } catch (e) {
    }
  }

  function isNoteDetail() {
    var path = location.pathname || '';
    return /^\/explore\/[^/]+\/?$/.test(path)
      || /^\/discovery\/item\/(?:sgh\/)?[^/]+\/?$/.test(path)
      || /^\/red_video\/[^/]+\/?$/.test(path)
      || !!document.querySelector('#noteContainer .note-content');
  }

  /* 只认笔记正文/图集里的图片，排除评论、瀑布流卡片、头像等 */
  function isNoteMedia(img) {
    if (!img || !img.closest) {
      return false;
    }
    if (img.closest('.comments-container,.comment-item,.comment-container,section.note-item,.note-item,.note-item-container')) {
      return false;
    }
    return !!img.closest('.note-slider,.media-container,.note-container,.note-content,#noteContainer,.note-detail');
  }

  function imgSource(img) {
    if (!img) {
      return '';
    }
    var src = img.currentSrc || img.src || '';
    if (!src || src.indexOf('data:') === 0) {
      src = img.getAttribute('data-src') || img.getAttribute('data-original')
        || img.getAttribute('data-lazy-src') || img.getAttribute('data-xhs-img') || '';
    }
    src = String(src || '');
    if (src.indexOf('//') === 0) {
      src = 'https:' + src;
    } else if (src.indexOf('http://') === 0) {
      src = 'https://' + src.slice(7);
    }
    return src;
  }

  function isIgnored(img, src) {
    var cls = String(img.className || '') + ' ' + String((img.parentElement && img.parentElement.className) || '');
    if (/avatar|icon|emoji|logo|badge/i.test(cls)) {
      return true;
    }
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    var inSlider = /note-slider-img/.test(cls) || !!img.closest('.note-slider,.media-container');
    if (!inSlider && w > 0 && h > 0 && (w < 150 || h < 150)) {
      return true;
    }
    return false;
  }

  /* 收集当前笔记里的所有图片地址，并定位被点击图片的下标 */
  function collectImages(clicked) {
    var urls = [];
    var seen = {};
    function add(img) {
      if (!img || img.tagName !== 'IMG' || urls.length >= 30) {
        return;
      }
      if (!isNoteMedia(img)) {
        return;
      }
      var src = imgSource(img);
      if (!src) {
        return;
      }
      if (src.indexOf('http') !== 0 && src.indexOf('blob:') !== 0) {
        return;
      }
      if (isIgnored(img, src) || seen[src]) {
        return;
      }
      seen[src] = 1;
      urls.push(src);
    }
    var selectors = ['.note-slider-img', '.note-slider img', '.media-container img',
      '.note-container img', '.note-content img', '#noteContainer img'];
    for (var s = 0; s < selectors.length && urls.length < 30; s++) {
      var nodes = [];
      try {
        nodes = document.querySelectorAll(selectors[s]);
      } catch (e) {
        nodes = [];
      }
      for (var i = 0; i < nodes.length && urls.length < 30; i++) {
        add(nodes[i]);
      }
    }
    var clickedUrl = imgSource(clicked);
    var start = -1;
    for (var k = 0; k < urls.length; k++) {
      if (urls[k] === clickedUrl) {
        start = k;
        break;
      }
    }
    if (start < 0 && clickedUrl) {
      urls.unshift(clickedUrl);
      start = 0;
    }
    return { urls: urls, index: start < 0 ? 0 : start };
  }

  /* ================= 画廊 ================= */

  var gallery = null;
  /* 手势关闭 / 切换图片后，兜底的 click 事件在几百毫秒内一律吞掉，
     避免同一次触摸落到下面的网页元素上又把站点自己的查看器打开 */
  var suppressClickUntil = 0;

  function ensureStyle() {
    if (document.getElementById('batared-gallery-style')) {
      return;
    }
    var parent = document.head || document.documentElement;
    if (!parent) {
      return;
    }
    var style = document.createElement('style');
    style.id = 'batared-gallery-style';
    style.textContent = ''
      + '#batared-image-gallery{position:fixed;left:0;top:0;width:100vw;height:100vh;background:#000;'
      + 'z-index:2147483647;display:flex;align-items:center;justify-content:center;overflow:hidden;'
      + 'touch-action:none;-webkit-user-select:none;user-select:none;}'
      + '#batared-image-gallery img{display:block;max-width:100vw;max-height:100vh;width:auto;height:auto;'
      + 'object-fit:contain;pointer-events:none;-webkit-user-drag:none;transition:transform .16s ease-out;}'
      + '#batared-gallery-counter{position:absolute;top:14px;left:0;right:0;text-align:center;color:#fff;'
      + 'font:500 13px/1.2 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;pointer-events:none;'
      + 'text-shadow:0 1px 2px rgba(0,0,0,.6);}'
      + '#batared-gallery-close{position:absolute;top:4px;right:8px;width:44px;height:44px;display:flex;'
      + 'align-items:center;justify-content:center;color:#fff;font:300 34px/1 -apple-system,'
      + 'BlinkMacSystemFont,"PingFang SC",sans-serif;cursor:pointer;z-index:2;}';
    parent.appendChild(style);
  }

  function closeGallery() {
    if (!gallery) {
      return false;
    }
    var current = gallery;
    gallery = null;
    try {
      if (current.overlay && current.overlay.parentNode) {
        current.overlay.parentNode.removeChild(current.overlay);
      }
    } catch (e) {
    }
    try {
      var b = bridge();
      if (b && b.onMediaViewerClosed) {
        b.onMediaViewerClosed();
      }
    } catch (e2) {
    }
    return true;
  }

  function renderGallery() {
    if (!gallery) {
      return;
    }
    var g = gallery;
    try {
      g.img.src = g.urls[g.index] || '';
    } catch (e) {
    }
    g.counter.textContent = g.urls.length > 1 ? ((g.index + 1) + ' / ' + g.urls.length) : '';
    /* 预加载相邻两张，滑动时不用等 */
    var neighbors = [g.index + 1, g.index - 1];
    for (var i = 0; i < neighbors.length; i++) {
      var at = (neighbors[i] + g.urls.length) % g.urls.length;
      if (at !== g.index && g.urls[at]) {
        try {
          var pre = new Image();
          pre.src = g.urls[at];
        } catch (e2) {
        }
      }
    }
  }

  function openGallery(urls, index) {
    if (!urls || !urls.length) {
      return false;
    }
    closeGallery();
    ensureStyle();
    var overlay = document.createElement('div');
    overlay.id = 'batared-image-gallery';
    var img = document.createElement('img');
    img.setAttribute('alt', '');
    img.setAttribute('draggable', 'false');
    overlay.appendChild(img);
    var counter = document.createElement('div');
    counter.id = 'batared-gallery-counter';
    overlay.appendChild(counter);
    var close = document.createElement('div');
    close.id = 'batared-gallery-close';
    close.textContent = '\u00d7';
    overlay.appendChild(close);

    var startIndex = Math.max(0, Math.min(index || 0, urls.length - 1));
    gallery = { overlay: overlay, img: img, counter: counter, urls: urls.slice(0, 30), index: startIndex };

    var startX = 0;
    var startY = 0;
    var startT = 0;
    var tracking = false;
    var moved = false;

    overlay.addEventListener('touchstart', function (e) {
      if (e.touches && e.touches.length === 1) {
        tracking = true;
        moved = false;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startT = Date.now();
        if (img) {
          img.style.transition = 'none';
        }
      } else {
        tracking = false;
      }
      e.stopPropagation();
    }, true);

    overlay.addEventListener('touchmove', function (e) {
      if (!gallery || !tracking || !e.touches || e.touches.length !== 1) {
        return;
      }
      var dx = e.touches[0].clientX - startX;
      var dy = e.touches[0].clientY - startY;
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        moved = true;
      }
      if (e.cancelable) {
        e.preventDefault();
      }
      if (Math.abs(dx) > Math.abs(dy) && gallery.urls.length > 1) {
        img.style.transform = 'translateX(' + dx + 'px)';
      }
      e.stopPropagation();
    }, { capture: true, passive: false });

    var endTouch = function (e) {
      if (!gallery || !tracking) {
        return;
      }
      tracking = false;
      e.stopPropagation();
      img.style.transition = '';
      img.style.transform = '';
      if (!e.changedTouches || !e.changedTouches.length) {
        return;
      }
      var dx = e.changedTouches[0].clientX - startX;
      var dy = e.changedTouches[0].clientY - startY;
      var dt = Date.now() - startT;
      var target = e.target;
      if (target && close && (target === close || (close.contains && close.contains(target)))) {
        return;
      }
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.1 && gallery.urls.length > 1) {
        if (dx < 0) {
          gallery.index = (gallery.index + 1) % gallery.urls.length;
        } else {
          gallery.index = (gallery.index - 1 + gallery.urls.length) % gallery.urls.length;
        }
        renderGallery();
        if (e.cancelable) {
          e.preventDefault();
        }
        suppressClickUntil = Date.now() + 420;
        return;
      }
      if (!moved && dt < 350 && Math.abs(dx) < 12 && Math.abs(dy) < 12) {
        suppressClickUntil = Date.now() + 420;
        closeGallery();
        if (e.cancelable) {
          e.preventDefault();
        }
      }
    };
    overlay.addEventListener('touchend', endTouch, true);
    overlay.addEventListener('touchcancel', function () {
      tracking = false;
      img.style.transition = '';
      img.style.transform = '';
    }, true);

    close.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      closeGallery();
    }, true);

    overlay.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (e.target !== img) {
        closeGallery();
      }
    }, true);

    (document.body || document.documentElement).appendChild(overlay);
    renderGallery();
    log('open ' + (gallery.index + 1) + '/' + gallery.urls.length);
    try {
      var b = bridge();
      if (b && b.onMediaViewerOpened) {
        b.onMediaViewerOpened();
      }
    } catch (e) {
    }
    return true;
  }

  window.__bataredOpenGallery = openGallery;
  window.__bataredGalleryIsOpen = function () {
    return !!gallery;
  };

  /* ================= 返回键守卫 ================= */

  window.__bataredHandleBack = function () {
    try {
      if (gallery) {
        closeGallery();
        return 'gallery';
      }
      /* 外壳脚本原有的查看器（沉浸浏览 / 全屏视频） */
      var legacy = document.getElementById('batared-media-viewer')
        || document.getElementById('batared-media-close')
        || document.getElementById('batared-fullscreen-video');
      if (legacy) {
        if (window.__bataredImmersiveAutoOpened) {
          window.__bataredImmersiveAutoOpened = false;
          try {
            window.XhsNativeBridge.onImmersiveNoteExit();
          } catch (e) {
          }
          return 'immersive';
        }
        if (typeof window.__bataredCloseMediaViewer === 'function') {
          window.__bataredCloseMediaViewer();
          return 'viewer';
        }
      }
    } catch (e2) {
    }
    return 'none';
  };

  /* ================= 点击正文图片打开画廊 ================= */

  document.addEventListener('click', function (event) {
    try {
      if (gallery) {
        return;
      }
      if (Date.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
        if (event.stopImmediatePropagation) {
          event.stopImmediatePropagation();
        }
        return;
      }
      /* 沉浸浏览模式仍走外壳脚本自己的全屏逻辑 */
      if (window.__bataredImmersiveEnabled) {
        return;
      }
      var target = event.target;
      if (!target || !target.closest) {
        return;
      }
      var img = target.closest('img');
      if (!img || !isNoteMedia(img) || !isNoteDetail()) {
        return;
      }
      var rect = img.getBoundingClientRect ? img.getBoundingClientRect() : null;
      if (!rect || rect.width < 110 || rect.height < 110) {
        return;
      }
      var cls = String(img.className || '') + ' ' + String((img.parentElement && img.parentElement.className) || '');
      if (/avatar|icon|emoji|logo|badge/i.test(cls)) {
        return;
      }
      var collected = collectImages(img);
      if (!collected.urls.length) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.stopImmediatePropagation) {
        event.stopImmediatePropagation();
      }
      openGallery(collected.urls, collected.index);
    } catch (e) {
    }
  }, true);
})();
