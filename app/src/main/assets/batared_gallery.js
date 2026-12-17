/* Batared 笔记图片查看器 + 返回键守卫（2.2.1）
 *
 * 1. 笔记详情页点击正文图片（图集 / 笔记内容里的图片）→ 用应用内画廊打开：
 *    全屏黑底、左右滑切换、点击图片或 × 关闭、顶部显示页码。
 *    在捕获阶段拦住点击并阻止站点自己的预览层，保证“看图状态”由我们掌控。
 * 2. 看图时按系统返回（手势返回 / 返回键）：原生 onBackPressed 调
 *    window.__bataredHandleBack()，先把画廊关掉并返回 'gallery'，不再退出笔记。
 *
 * 2.2.1：
 *   - 图片列表优先取页面状态树 __INITIAL_STATE__.note.noteDetailMap 里的 imageList，
 *     DOM 只做补充/兜底。新笔记页是虚拟轮播，非当前页的图未必在 DOM 里，
 *     2.2.0 只扫 DOM 常常只拿到 1 张，画廊里自然就没法左右滑了。
 *   - 滑动改方向锁定 + 左右阈值/快速轻扫判定，滑动后吞掉兜底的 click，
 *     避免滑完被当成点击把画廊关掉。
 * 2.2.2：
 *   - 评论区图片也接管：点评论配图打开应用内画廊（同一条评论里的图可左右滑），
 *     看图时返回手势只关图，不再退出笔记；返回键守卫已统一处理画廊状态。
 * 2.2.3：
 *   - 去掉 2.2.2 里会压塌媒体容器的 NOTE_MEDIA_CSS（导致笔记图片/视频全不显示）。
 *   - 新增 MediaFit：按首图/视频的真实宽高比，把容器等比放大（见 2.2.4 修正）。
 * 2.2.4：
 *   - 修复图片笔记从未注入 MediaFit 样式的问题；每个 slide 按图片自身比例铺满屏宽
 *     （宽 100vw、高 = 100vw/比例），不再共用首图比例或受 88vh 上限压缩；
 *   - 同步轮播外框高度到当前可见图片，视频容器/poster 也按自身比例铺满屏宽。
 * 2.2.5：
 *   - 2.2.4 只匹配 .image-gallery-container，桌面 UA 下新版图片笔记页实际是
 *     .image-swiper-container（且站点强制 .note-image-container{height:500PX!important}）；
 *     现在两套结构都处理，按自身比例铺满屏宽，并同步轮播外框/滑块高度；
 *   - 修复 MediaFit 里重名的 stateImageList(note) 覆盖画廊收集状态树图片的 stateImageList()。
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

  /* ---------- 地址归一化：同一张图在状态树和 DOM 里可能是不同清晰度/格式 ---------- */

  function displayUrl(url) {
    var value = String(url || '').replace(/\\\//g, '/');
    if (value.indexOf('//') === 0) {
      return 'https:' + value;
    }
    if (/^http:\/\//i.test(value)) {
      return 'https://' + value.slice(7);
    }
    return value;
  }

  /* 去掉 !nd_dft_wlteh_webp_3 之类的处理后缀和查询串 */
  function urlKey(url) {
    var value = displayUrl(url);
    var bang = value.indexOf('!');
    if (bang > 0) {
      value = value.slice(0, bang);
    }
    var query = value.indexOf('?');
    if (query > 0) {
      value = value.slice(0, query);
    }
    return value;
  }

  /* 只留路径部分：不同 CDN 域名（sns-webpic / sns-img）指向的是同一张图 */
  function urlPath(url) {
    return urlKey(url).replace(/^https?:\/\/[^/]+/i, '');
  }

  function pushUrl(urls, keys, paths, url) {
    var key = urlKey(url);
    if (!key || key.indexOf('http') !== 0) {
      return false;
    }
    var path = urlPath(url);
    if (keys[key] || (path && paths[path])) {
      return false;
    }
    keys[key] = 1;
    if (path) {
      paths[path] = 1;
    }
    urls.push(displayUrl(url));
    return true;
  }

  /* ---------- 图片列表：状态树优先，DOM 补充 ---------- */

  function routeNoteId() {
    var path = location.pathname || '';
    var match = /\/explore\/([0-9a-zA-Z]+)/.exec(path);
    if (match) {
      return match[1];
    }
    match = /\/discovery\/item\/(?:sgh\/)?([0-9a-zA-Z]+)/.exec(path);
    if (match) {
      return match[1];
    }
    match = /\/red_video\/([0-9a-zA-Z]+)/.exec(path);
    if (match) {
      return match[1];
    }
    match = /[?&]noteId=([0-9a-zA-Z]+)/.exec(location.search || '');
    return match ? match[1] : '';
  }

  function firstValue() {
    for (var i = 0; i < arguments.length; i++) {
      var value = arguments[i];
      if (value === null || value === undefined) {
        continue;
      }
      var type = typeof value;
      if (type === 'string') {
        if (value) {
          return value;
        }
      } else if (type === 'number' || type === 'boolean') {
        return String(value);
      } else if (type === 'object') {
        /* Vue 的 ref / computed */
        try {
          var inner = value.value;
          if (typeof inner === 'string' && inner) {
            return inner;
          }
        } catch (e) {
        }
      }
    }
    return '';
  }

  function noteFromState() {
    var state;
    try {
      state = window.__INITIAL_STATE__;
    } catch (e) {
      state = null;
    }
    if (typeof state === 'string') {
      try {
        state = JSON.parse(state);
      } catch (e2) {
        state = null;
      }
    }
    if (!state || !state.note) {
      return null;
    }
    var map = state.note.noteDetailMap;
    if (!map) {
      return null;
    }
    var id = routeNoteId();
    var item = id && map[id] ? map[id] : null;
    if (!item && id) {
      for (var key in map) {
        if (!Object.prototype.hasOwnProperty.call(map, key)) {
          continue;
        }
        var candidate = map[key];
        if (candidate && candidate.note && String(candidate.note.noteId) === id) {
          item = candidate;
          break;
        }
      }
    }
    if (!item && !id) {
      for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k)) {
          item = map[k];
          break;
        }
      }
    }
    if (!item) {
      return null;
    }
    var note = item.note || item;
    /* 不拿别的笔记的图充当当前笔记 */
    if (id && note && note.noteId && String(note.noteId) !== id) {
      return null;
    }
    return note;
  }

  function stateImageList() {
    var out = [];
    try {
      var note = noteFromState();
      if (!note) {
        return out;
      }
      var list = note.imageList || note.images || [];
      for (var i = 0; i < list.length && out.length < 30; i++) {
        var image = list[i] || {};
        var url = firstValue(image.urlDefault, image.urlPre, image.url,
          image.originUrl, image.masterUrl);
        if (!url) {
          var info = image.infoList || image.info_list || [];
          for (var j = 0; j < info.length; j++) {
            var it = info[j] || {};
            url = firstValue(it.url, it.urlDefault);
            if (url) {
              break;
            }
          }
        }
        if (url) {
          out.push(url);
        }
      }
    } catch (e) {
    }
    return out;
  }

  function domImageList() {
    var out = [];
    var selectors = ['.note-slider-img', '.note-slider img', '.swiper-slide img',
      '.media-container img', '.note-container img', '.note-content img',
      '#noteContainer img', '.note-detail img'];
    var seenNode = [];
    for (var s = 0; s < selectors.length && out.length < 30; s++) {
      var nodes = [];
      try {
        nodes = document.querySelectorAll(selectors[s]);
      } catch (e) {
        nodes = [];
      }
      for (var i = 0; i < nodes.length && out.length < 30; i++) {
        var img = nodes[i];
        if (seenNode.indexOf(img) >= 0) {
          continue;
        }
        seenNode.push(img);
        if (!isNoteMedia(img)) {
          continue;
        }
        var url = imgSource(img);
        if (!url || (url.indexOf('http') !== 0 && url.indexOf('blob:') !== 0)) {
          continue;
        }
        if (isIgnored(img, url)) {
          continue;
        }
        out.push(url);
      }
    }
    return out;
  }

  function findUrlIndex(urls, key, path) {
    for (var i = 0; i < urls.length; i++) {
      if (urlKey(urls[i]) === key || urlPath(urls[i]) === path) {
        return i;
      }
    }
    return -1;
  }

  /* ---------- 评论区图片：单独收同一条评论里的图，返回手势也只关图 ---------- */

  function commentContainerOf(img) {
    if (!img || !img.closest) {
      return null;
    }
    return img.closest('.comment-item,.parent-comment,.comment-inner-container,'
      + '[class*="comment-item"],[class*="commentItem"]');
  }

  function isCommentMedia(img) {
    if (!img || !commentContainerOf(img)) {
      return false;
    }
    if (img.closest && img.closest('.avatar,.user-avatar,.author,.author-wrapper,.comment-header,'
      + '.emoji,.emoticon,.sticker,[class*="avatar"],[class*="emoji"],[class*="sticker"]')) {
      return false;
    }
    var cls = String(img.className || '') + ' ' + String((img.parentElement && img.parentElement.className) || '');
    if (/avatar|icon|emoji|emoticon|sticker|logo|badge|qrcode|decode/i.test(cls)) {
      return false;
    }
    var src = imgSource(img);
    if (!src || (src.indexOf('http') !== 0 && src.indexOf('blob:') !== 0)) {
      return false;
    }
    var rect = img.getBoundingClientRect ? img.getBoundingClientRect() : null;
    if (!rect || rect.width < 48 || rect.height < 48) {
      return false;
    }
    var w = img.naturalWidth || 0;
    var h = img.naturalHeight || 0;
    if (w > 0 && h > 0 && (w < 80 || h < 80)) {
      return false;
    }
    return true;
  }

  function collectCommentImages(clicked) {
    var box = commentContainerOf(clicked);
    var urls = [];
    var keys = {};
    var paths = {};
    var clickedUrl = imgSource(clicked);
    if (box && box.querySelectorAll) {
      var nodes = box.querySelectorAll('img');
      for (var i = 0; i < nodes.length && urls.length < 12; i++) {
        var node = nodes[i];
        if (!isCommentMedia(node)) {
          continue;
        }
        pushUrl(urls, keys, paths, imgSource(node));
      }
    }
    if (!urls.length && clickedUrl) {
      urls.push(clickedUrl);
    }
    var start = findUrlIndex(urls, urlKey(clickedUrl), urlPath(clickedUrl));
    if (start < 0) {
      start = 0;
    }
    log('collect comment=' + urls.length + ' start=' + (start + 1));
    return { urls: urls, index: start };
  }

  /* 收集当前笔记里的所有图片地址，并定位被点击图片的下标 */
  function collectImages(clicked) {
    var state = stateImageList();
    var dom = domImageList();
    var clickedUrl = imgSource(clicked);
    var clickedKey = urlKey(clickedUrl);
    var clickedPath = urlPath(clickedUrl);
    var urls = [];
    var keys = {};
    var paths = {};
    var i;

    /* 状态树里的图和点到的对不上（SPA 刚切笔记、noteDetailMap 还没更新）时以 DOM 为准 */
    var preferDom = false;
    if (state.length && clickedKey && dom.length > 1
      && findUrlIndex(state, clickedKey, clickedPath) < 0) {
      preferDom = true;
    }
    var primary = preferDom ? dom : (state.length ? state : dom);
    var secondary = preferDom ? state : dom;
    for (i = 0; i < primary.length && urls.length < 30; i++) {
      pushUrl(urls, keys, paths, primary[i]);
    }
    for (i = 0; i < secondary.length && urls.length < 30; i++) {
      pushUrl(urls, keys, paths, secondary[i]);
    }
    if (!urls.length && clickedUrl) {
      urls.push(clickedUrl);
    }

    var start = clickedKey ? findUrlIndex(urls, clickedKey, clickedPath) : 0;
    if (start < 0) {
      /* 对不上就按 DOM 顺序里点到的那张的位置兜底 */
      var domIndex = -1;
      for (i = 0; i < dom.length; i++) {
        if (urlKey(dom[i]) === clickedKey || urlPath(dom[i]) === clickedPath) {
          domIndex = i;
          break;
        }
      }
      start = domIndex >= 0 && domIndex < urls.length ? domIndex : 0;
    }
    log('collect state=' + state.length + ' dom=' + dom.length + ' used=' + urls.length
      + (preferDom ? ' (dom)' : '') + ' start=' + (start + 1));
    return { urls: urls, index: start };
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
      + 'touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;}'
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
    var axis = '';
    var lastSwipeAt = 0;

    overlay.addEventListener('touchstart', function (e) {
      if (e.touches && e.touches.length === 1) {
        tracking = true;
        moved = false;
        axis = '';
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startT = Date.now();
        img.style.transition = 'none';
        img.style.transform = '';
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
      var absX = Math.abs(dx);
      var absY = Math.abs(dy);
      if (absX > 8 || absY > 8) {
        moved = true;
      }
      /* 方向锁定：横向手势才开始跟手，竖向手势不挪图 */
      if (!axis && (absX > 7 || absY > 7)) {
        axis = absX >= absY ? 'x' : 'y';
      }
      if (e.cancelable) {
        e.preventDefault();
      }
      if (axis === 'x' && gallery.urls.length > 1) {
        img.style.transform = 'translateX(' + dx + 'px)';
      } else if (axis === 'y') {
        img.style.transform = '';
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
      var absX = Math.abs(dx);
      var absY = Math.abs(dy);
      /* 横向切换：慢滑看距离（44px 以上，接近半张缩略图幅度），快甩看速度 */
      var horizontal = absX > absY * 1.1;
      var swipe = horizontal && (absX > 44 || (dt < 260 && absX > 22));
      if (swipe && gallery.urls.length > 1) {
        if (dx < 0) {
          gallery.index = (gallery.index + 1) % gallery.urls.length;
        } else {
          gallery.index = (gallery.index - 1 + gallery.urls.length) % gallery.urls.length;
        }
        lastSwipeAt = Date.now();
        suppressClickUntil = lastSwipeAt + 480;
        renderGallery();
        if (e.cancelable) {
          e.preventDefault();
        }
        return;
      }
      if (!moved && dt < 350 && absX < 12 && absY < 12) {
        suppressClickUntil = Date.now() + 480;
        closeGallery();
        if (e.cancelable) {
          e.preventDefault();
        }
      }
    };
    overlay.addEventListener('touchend', endTouch, true);
    overlay.addEventListener('touchcancel', function () {
      tracking = false;
      axis = '';
      img.style.transition = '';
      img.style.transform = '';
    }, true);

    close.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickUntil = Date.now() + 480;
      closeGallery();
    }, true);

    overlay.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      /* 滑动结束后浏览器偶尔补发一次 click，别把它当成“点击关闭” */
      if (Date.now() - lastSwipeAt < 400) {
        return;
      }
      if (e.target !== img) {
        suppressClickUntil = Date.now() + 480;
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
        suppressClickUntil = Date.now() + 480;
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
      var target = event.target;
      if (!target || !target.closest) {
        return;
      }
      var img = target.closest('img');
      if (!img || !isNoteDetail()) {
        return;
      }
      /* 2.2.2：评论区图片也交给应用内画廊，看图时返回手势只关图、不退出笔记；
         评论图片不受沉浸浏览的旧逻辑影响，始终优先走这里。 */
      if (commentContainerOf(img)) {
        if (!isCommentMedia(img)) {
          return;
        }
        var collectedComment = collectCommentImages(img);
        if (!collectedComment.urls.length) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (event.stopImmediatePropagation) {
          event.stopImmediatePropagation();
        }
        openGallery(collectedComment.urls, collectedComment.index);
        return;
      }
      /* 沉浸浏览模式仍走外壳脚本自己的全屏逻辑 */
      if (window.__bataredImmersiveEnabled) {
        return;
      }
      if (!isNoteMedia(img)) {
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

  /* ================= MediaFit：笔记正文图片/视频按自身比例铺满屏宽（2.2.5） =================
   * 2.2.4 没生效的原因：桌面版笔记详情（本应用固定用桌面 UA）用的是新版图片笔记页：
   *   .image-note-detail-container.bg-gray（#fafafa 灰底）
   *     > .image-swiper-container（白底，站点 CSS 强制 .note-image-container{height:500PX!important}）
   *       > .carousel-wrapper > .carousel-container > .carousel-item > .note-image-container
   *   旧版/移动版才是 .image-gallery-container > .onix-carousel-container > ... 。
   *   2.2.4 只处理 .image-gallery-container，在新版页面里一个节点都找不到，所以界面毫无变化；
   *   另外 2.2.4 在 MediaFit 里重声明了同名 stateImageList(note)，把前面收集图片用的
   *   stateImageList() 覆盖掉了（连带影响画廊读状态树）。
   * 2.2.5：
   *   - 两套结构都处理：.image-swiper-container（新版桌面笔记页）+ .image-gallery-container（旧/移动版）；
   *   - 每条 .note-image-container 都按自身比例算高：宽 100vw、高 100vw/比例，
   *     用更高特异性 !important 压过站点的 500PX!important（图片宽 = 手机屏宽、高随图片比例）；
   *   - 同步 .carousel-item/.single-image-container/.carousel-wrapper/.carousel-container 以及
   *     .image-swiper-container 高度为当前可见图片高度；
   *   - 强制 .note-image-box img 宽高 100% / object-fit:contain，填满按自身比例算出的容器；
   *   - 修复 MediaFit 内部 stateImageList 重名 → noteImageList；
   *   - 仍保留视频容器按自身比例铺满屏宽的逻辑。
   */

  var mediaFitStyleReady = false;
  var mediaFitTimer = 0;
  var mediaFitLateTimer = 0;
  var mediaFitLogKey = '';

  function ensureMediaFitStyle() {
    if (mediaFitStyleReady && document.getElementById('batared-media-fit-style')) {
      return;
    }
    if (document.getElementById('batared-media-fit-style')) {
      mediaFitStyleReady = true;
      return;
    }
    var parent = document.head || document.documentElement;
    if (!parent) {
      return;
    }
    var style = document.createElement('style');
    style.id = 'batared-media-fit-style';
    /* 只对打了 data-batared-fit 的节点生效，未处理前页面完全走站点原样式。
       .image-swiper-container .note-image-container 的选择器要压过站点
       `.image-swiper-container[data-v-666382ee] .note-image-container{height:500PX!important}`。 */
    style.textContent = ''
      + '.image-gallery-container .note-image-container[data-batared-fit="image"],'
      + '.image-swiper-container .note-image-container[data-batared-fit="image"],'
      + '.single-image-container .note-image-container[data-batared-fit="image"],'
      + '.carousel-item .note-image-container[data-batared-fit="image"],'
      + '.note-image-container[data-batared-fit="image"]'
      + '{width:100vw!important;height:var(--batared-fit-h)!important;'
      + 'max-height:none!important;min-height:0!important;}'
      + '.note-image-container[data-batared-fit="image"] .note-image-box img,'
      + '.note-image-container[data-batared-fit="image"] .note-image-box .long-size-image,'
      + '.note-image-container[data-batared-fit="image"] .note-image-box .wide-size-image,'
      + '.note-image-container[data-batared-fit="image"] .note-image-box .full-screen-image'
      + '{width:100%!important;height:100%!important;max-width:none!important;'
      + 'max-height:none!important;object-fit:contain!important;}'
      + '.image-swiper-container .carousel-item[data-batared-fit="image"],'
      + '.image-swiper-container .single-image-container[data-batared-fit="image"]'
      + '{height:var(--batared-fit-h)!important;max-height:none!important;'
      + 'min-height:0!important;overflow:hidden!important;}'
      + '.image-swiper-container[data-batared-fit="image"],'
      + '.image-swiper-container .carousel-wrapper[data-batared-fit="image"],'
      + '.image-swiper-container .carousel-container[data-batared-fit="image"]'
      + '{height:var(--batared-fit-h)!important;max-height:none!important;'
      + 'min-height:0!important;overflow:hidden!important;}'
      + '.image-gallery-container .onix-carousel-container[data-batared-fit="image"]'
      + '{height:var(--batared-fit-h)!important;max-height:none!important;}'
      + '.stage-box>.media-container[data-batared-fit="video"]'
      + '{width:var(--batared-fit-w)!important;height:var(--batared-fit-h)!important;'
      + 'min-height:var(--batared-fit-h)!important;max-width:100vw!important;'
      + 'max-height:none!important;}'
      + '.stage-box>.media-container[data-batared-fit="video"] .img-box,'
      + '.stage-box>.media-container[data-batared-fit="video"] video'
      + '{width:100%!important;height:100%!important;max-width:none!important;'
      + 'max-height:none!important;object-fit:contain!important;'
      + 'background-size:100% 100%!important;}';
    parent.appendChild(style);
    mediaFitStyleReady = true;
  }

  function positiveNumber(value) {
    var n = Number(value);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function safeRatio(w, h) {
    var rw = positiveNumber(w);
    var rh = positiveNumber(h);
    if (!rw || !rh) {
      return 0;
    }
    var ratio = rw / rh;
    return ratio > 0.02 && ratio < 50 ? ratio : 0;
  }

  function isInsideComment(el) {
    try {
      return !!(el && el.closest && el.closest(
        '.comments-container,.comment-item,.comment-container,.parent-comment,.comment-inner-container'
      ));
    } catch (e) {
      return false;
    }
  }

  function videoRatioFromState(note) {
    if (!note || !note.video) {
      return 0;
    }
    var v = note.video || {};
    var media = v.media || {};
    var videoObj = media.video || v.video || {};
    var stream = videoObj.stream || media.stream || v.stream || {};
    var arrays = [stream.h264, stream.h265, stream.av1, stream.h266,
      stream.h265_hdr, stream.avc, media.stream, v.stream];
    for (var i = 0; i < arrays.length; i++) {
      var arr = arrays[i];
      if (!arr || !arr.length) {
        continue;
      }
      for (var j = 0; j < arr.length; j++) {
        var item = arr[j] || {};
        var ratio = safeRatio(item.width, item.height);
        if (ratio) {
          return ratio;
        }
      }
    }
    var direct = safeRatio(v.width, v.height)
      || safeRatio(media.width, media.height)
      || positiveNumber(v.posterRatio)
      || 0;
    return direct > 0.02 && direct < 50 ? direct : 0;
  }

  function domVideoRatio() {
    var video = document.querySelector('.stage-box .media-container video');
    if (video) {
      var ratio = safeRatio(video.videoWidth, video.videoHeight);
      if (ratio) {
        return ratio;
      }
    }
    var img = document.querySelector(
      '.stage-box .media-container img.img-box,.stage-box .media-container img'
    );
    if (img) {
      var ir = safeRatio(img.naturalWidth, img.naturalHeight);
      if (ir) {
        return ir;
      }
    }
    return 0;
  }

  /* 注意：别和上面收集画廊用的 stateImageList() 重名，同名函数声明会互相覆盖 */
  function noteImageList(note) {
    if (!note) {
      return [];
    }
    var list = note.imageList || note.images || [];
    return list && list.length ? list : [];
  }

  function stateImageUrl(item) {
    if (!item) {
      return '';
    }
    var url = '';
    try {
      url = firstValue(item.urlDefault, item.urlPre, item.url, item.originUrl, item.masterUrl);
    } catch (e) {
      url = item.urlDefault || item.urlPre || item.url || '';
    }
    if (!url) {
      var info = item.infoList || item.info_list || [];
      for (var i = 0; i < info.length; i++) {
        var it = info[i] || {};
        url = firstValue(it.url, it.urlDefault);
        if (url) {
          break;
        }
      }
    }
    return url ? displayUrl(url) : '';
  }

  function buildStateImageTable(note) {
    var table = { byIndex: [], byPath: {} };
    var list = noteImageList(note);
    for (var i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var ratio = safeRatio(item.width, item.height);
      table.byIndex.push(ratio);
      if (!ratio) {
        continue;
      }
      var url = stateImageUrl(item);
      if (!url) {
        continue;
      }
      var path = urlPath(url);
      if (path && !table.byPath[path]) {
        table.byPath[path] = ratio;
      }
    }
    return table;
  }

  function domImageRatio() {
    var nodes = document.querySelectorAll(
      '.note-image-container img,.image-swiper-container img,.image-gallery-container img,'
      + 'img.long-size-image,img.wide-size-image'
    );
    for (var i = 0; i < nodes.length && i < 12; i++) {
      var img = nodes[i];
      if (!img || /icon|emoji|avatar|logo|badge/i.test(String(img.className || ''))) {
        continue;
      }
      var ratio = safeRatio(img.naturalWidth, img.naturalHeight);
      if (ratio) {
        return ratio;
      }
    }
    return 0;
  }

  /* 容器在所属轮播里的顺序号：优先 data-idx，其次同组内第几个 .note-image-container */
  function containerOrderIndex(container) {
    try {
      var holder = container.closest ? container.closest('[data-idx]') : null;
      if (holder) {
        var raw = holder.getAttribute('data-idx');
        if (raw !== null && raw !== '' && isFinite(Number(raw))) {
          return Number(raw);
        }
      }
      var item = container.closest ? container.closest('.carousel-item') : null;
      if (item && item.parentElement) {
        var items = item.parentElement.children || [];
        var k = 0;
        for (var i = 0; i < items.length; i++) {
          if (items[i] === item) {
            return k;
          }
          if (items[i].className && (' ' + items[i].className + ' ').indexOf(' carousel-item ') >= 0) {
            k += 1;
          }
        }
      }
      var scope = container.closest
        ? container.closest('.image-swiper-container,.image-gallery-container,.single-image-container')
        : null;
      if (scope && scope.querySelectorAll) {
        var boxes = scope.querySelectorAll('.note-image-container');
        for (var j = 0; j < boxes.length; j++) {
          if (boxes[j] === container) {
            return j;
          }
        }
      }
    } catch (e) {
    }
    return 0;
  }

  /* 每个容器各自算比例：状态树同 URL > data-idx/顺序位置 > DOM 图片实际分辨率 > 兜底 */
  function containerImageRatio(container, table, fallbackRatio) {
    var img = null;
    try {
      img = container.querySelector ? container.querySelector('img') : null;
    } catch (e) {
      img = null;
    }
    var src = '';
    if (img) {
      try {
        src = img.currentSrc || img.src || img.getAttribute('src') || '';
      } catch (e2) {
        src = '';
      }
      if (src) {
        src = displayUrl(src);
      }
    }

    if (src && src.indexOf('data:') !== 0) {
      var path = urlPath(src);
      if (path && table.byPath[path]) {
        return table.byPath[path];
      }
    }
    var idx = containerOrderIndex(container);
    if (idx >= 0 && idx < table.byIndex.length && table.byIndex[idx]) {
      return table.byIndex[idx];
    }
    if (img) {
      var ratio = safeRatio(img.naturalWidth, img.naturalHeight);
      if (ratio) {
        return ratio;
      }
      try {
        var attrRatio = safeRatio(img.getAttribute('width'), img.getAttribute('height'));
        if (attrRatio) {
          return attrRatio;
        }
      } catch (e4) {
      }
    }
    return fallbackRatio || 0;
  }

  function pickActiveTracker(trackers, vw) {
    var best = null;
    var bestDist = Infinity;
    for (var i = 0; i < trackers.length; i++) {
      var tracker = trackers[i];
      var rect = null;
      try {
        rect = tracker.getBoundingClientRect();
      } catch (e) {
        rect = null;
      }
      if (!rect || !(rect.width > 0) || !(rect.height > 0)) {
        continue;
      }
      var center = (rect.left + rect.right) / 2;
      var dist = Math.abs(center - vw / 2);
      if (dist < bestDist) {
        bestDist = dist;
        best = tracker;
      }
    }
    return best;
  }

  function setMediaFit(el, kind, width, height) {
    try {
      if (!el || !el.style) {
        return false;
      }
      var hs = Math.round(height) + 'px';
      var changed = false;
      if (el.getAttribute('data-batared-fit') !== kind) {
        el.setAttribute('data-batared-fit', kind);
        changed = true;
      }
      if (el.style.getPropertyValue('--batared-fit-h') !== hs) {
        el.style.setProperty('--batared-fit-h', hs);
        changed = true;
      }
      if (kind === 'video') {
        var ws = Math.round(width) + 'px';
        if (el.style.getPropertyValue('--batared-fit-w') !== ws) {
          el.style.setProperty('--batared-fit-w', ws);
          changed = true;
        }
      }
      return changed;
    } catch (e) {
      return false;
    }
  }

  function clearMediaFit(el) {
    try {
      if (!el) {
        return;
      }
      el.removeAttribute('data-batared-fit');
      el.style.removeProperty('--batared-fit-h');
      el.style.removeProperty('--batared-fit-w');
    } catch (e) {
    }
  }

  function logMediaFit(kind, ratio, width, height, vw, vh) {
    var key = kind + ':' + Math.round(ratio * 1000) + ':' + Math.round(width) + 'x'
      + Math.round(height) + '@' + vw + 'x' + vh;
    if (key === mediaFitLogKey) {
      return;
    }
    mediaFitLogKey = key;
    log('media-fit ' + kind + ' ratio=' + (Math.round(ratio * 1000) / 1000)
      + ' box=' + Math.round(width) + 'x' + Math.round(height)
      + ' viewport=' + vw + 'x' + vh);
  }

  /* 新版桌面笔记页：.image-swiper-container > .carousel-wrapper/.single-image-container
     > .carousel-container > .carousel-item > .note-image-container */
  function fitSwiper(swiper, table, fallbackRatio, vw, vh, counter) {
    var boxes = swiper.querySelectorAll('.note-image-container');
    if (!boxes.length) {
      return false;
    }
    var changed = false;
    var activeHeight = 0;
    var activeRatio = fallbackRatio || 1;
    var activeDist = Infinity;
    for (var i = 0; i < boxes.length; i++) {
      var box = boxes[i];
      if (isInsideComment(box)) {
        continue;
      }
      var iRatio = containerImageRatio(box, table, fallbackRatio);
      if (!iRatio && counter && counter.total) {
        iRatio = counter.ratioOf(i);
      }
      if (!iRatio) {
        clearMediaFit(box);
        continue;
      }
      var ih = Math.round(vw / iRatio);
      if (setMediaFit(box, 'image', vw, ih)) {
        changed = true;
      }
      try {
        var item = box.closest ? box.closest('.carousel-item') : null;
        if (item && setMediaFit(item, 'image', vw, ih)) {
          changed = true;
        }
        var single = box.closest ? box.closest('.single-image-container') : null;
        if (single && setMediaFit(single, 'image', vw, ih)) {
          changed = true;
        }
      } catch (e) {
      }
      var rect = null;
      try {
        rect = box.getBoundingClientRect();
      } catch (e2) {
        rect = null;
      }
      var dist = Infinity;
      if (rect && rect.width > 0) {
        dist = Math.abs((rect.left + rect.right) / 2 - vw / 2);
      }
      if (dist < activeDist) {
        activeDist = dist;
        activeHeight = ih;
        activeRatio = iRatio;
      }
    }
    if (!activeHeight) {
      return changed;
    }
    if (setMediaFit(swiper, 'image', vw, activeHeight)) {
      changed = true;
    }
    var wraps = swiper.querySelectorAll('.carousel-wrapper,.carousel-container,.carousel-item');
    for (var w = 0; w < wraps.length; w++) {
      /* .carousel-item 高度各自处理过，这里别再统一压成当前活动图高度 */
      if (wraps[w].className && (' ' + wraps[w].className + ' ').indexOf(' carousel-item ') >= 0) {
        continue;
      }
      if (setMediaFit(wraps[w], 'image', vw, activeHeight)) {
        changed = true;
      }
    }
    if (changed) {
      logMediaFit('image', activeRatio, vw, activeHeight, vw, vh);
    }
    return changed;
  }

  /* 旧版/移动版：.image-gallery-container > .onix-carousel-wrapper > .onix-carousel-container */
  function fitGallery(gallery, table, fallbackRatio, vw, vh) {
    var boxes = gallery.querySelectorAll('.note-image-container');
    if (!boxes.length) {
      return false;
    }
    var changed = false;
    var logRatio = fallbackRatio || 1;
    var logHeight = 0;
    var trackers = gallery.querySelectorAll('.image-impression-tracker');
    var activeTracker = pickActiveTracker(trackers, vw);
    var firstHeight = 0;
    var activeHeight = 0;
    for (var ni = 0; ni < boxes.length; ni++) {
      var box = boxes[ni];
      if (isInsideComment(box)) {
        continue;
      }
      var iRatio = containerImageRatio(box, table, fallbackRatio);
      if (!iRatio) {
        clearMediaFit(box);
        continue;
      }
      var ih = Math.round(vw / iRatio);
      if (setMediaFit(box, 'image', vw, ih)) {
        changed = true;
      }
      if (!firstHeight) {
        firstHeight = ih;
      }
      if (activeTracker && activeTracker.contains && activeTracker.contains(box)) {
        activeHeight = ih;
      }
      if (!logHeight) {
        logHeight = ih;
        logRatio = iRatio;
      }
    }
    if (!activeHeight) {
      activeHeight = firstHeight;
    }
    var carousels = gallery.querySelectorAll('.onix-carousel-container');
    for (var ci = 0; ci < carousels.length; ci++) {
      if (activeHeight && setMediaFit(carousels[ci], 'image', vw, activeHeight)) {
        changed = true;
      }
    }
    if (activeHeight) {
      logHeight = activeHeight;
    }
    if (changed) {
      logMediaFit('image', logRatio, vw, logHeight || Math.round(vw / logRatio), vw, vh);
    }
    return changed;
  }

  function fitNoteMedia() {
    try {
      if (!isNoteDetail()) {
        return;
      }
      ensureMediaFitStyle();
      var vw = positiveNumber(window.innerWidth)
        || (document.documentElement && document.documentElement.clientWidth) || 0;
      var vh = positiveNumber(window.innerHeight)
        || (document.documentElement && document.documentElement.clientHeight) || 0;
      if (!vw || !vh) {
        return;
      }
      var note = null;
      try {
        note = noteFromState();
      } catch (e) {
        note = null;
      }
      var table = buildStateImageTable(note);
      var fallbackRatio = table.byIndex[0] || domImageRatio();

      /* ---------- 视频笔记：按视频自身比例，宽 100vw、高 = 宽/比例 ---------- */
      var videoStages = document.querySelectorAll('.stage-box > .media-container');
      if (videoStages.length) {
        var vRatio = videoRatioFromState(note) || domVideoRatio();
        if (vRatio > 0) {
          var vwTarget = Math.round(vw);
          var vhTarget = Math.round(vw / vRatio);
          var videoChanged = false;
          for (var vi = 0; vi < videoStages.length; vi++) {
            var stage = videoStages[vi];
            if (isInsideComment(stage)) {
              continue;
            }
            var inlineH = String(stage.style && stage.style.height || '');
            var inlineW = String(stage.style && stage.style.width || '');
            /* 站点开启吸顶小窗时 inline style 会是 sticky 高度，交还给站点自己控制 */
            if (/sticky/i.test(inlineH) || /sticky/i.test(inlineW)) {
              clearMediaFit(stage);
              continue;
            }
            if (setMediaFit(stage, 'video', vwTarget, vhTarget)) {
              videoChanged = true;
            }
          }
          if (videoChanged) {
            logMediaFit('video', vRatio, vwTarget, vhTarget, vw, vh);
          }
        }
      }

      /* ---------- 图片笔记：每张图按自身比例铺满屏宽 ---------- */
      var handled = [];
      var swipers = document.querySelectorAll('.image-swiper-container');
      for (var si = 0; si < swipers.length; si++) {
        var swiper = swipers[si];
        if (isInsideComment(swiper)) {
          continue;
        }
        fitSwiper(swiper, table, fallbackRatio, vw, vh, null);
        var sBoxes = swiper.querySelectorAll('.note-image-container');
        for (var sb = 0; sb < sBoxes.length; sb++) {
          handled.push(sBoxes[sb]);
        }
      }
      var galleries = document.querySelectorAll('.image-gallery-container');
      for (var gi = 0; gi < galleries.length; gi++) {
        var gallery = galleries[gi];
        if (isInsideComment(gallery)) {
          continue;
        }
        fitGallery(gallery, table, fallbackRatio, vw, vh);
        var gBoxes = gallery.querySelectorAll('.note-image-container');
        for (var gb = 0; gb < gBoxes.length; gb++) {
          handled.push(gBoxes[gb]);
        }
      }
      /* 兜底：既不在 swiper 也不在旧 gallery 里的 .note-image-container（站点再次改版） */
      var looseBoxes = document.querySelectorAll('.note-image-container');
      for (var li = 0; li < looseBoxes.length; li++) {
        var loose = looseBoxes[li];
        if (isInsideComment(loose) || handled.indexOf(loose) >= 0) {
          continue;
        }
        var lRatio = containerImageRatio(loose, table, fallbackRatio);
        if (!lRatio && fallbackRatio) {
          lRatio = fallbackRatio;
        }
        if (!lRatio) {
          continue;
        }
        var lh = Math.round(vw / lRatio);
        setMediaFit(loose, 'image', vw, lh);
        try {
          var lItem = loose.closest ? loose.closest('.carousel-item,.single-image-container') : null;
          if (lItem) {
            setMediaFit(lItem, 'image', vw, lh);
          }
        } catch (e3) {
        }
      }
    } catch (e) {
    }
  }

  function scheduleMediaFit() {
    if (mediaFitTimer) {
      return;
    }
    mediaFitTimer = setTimeout(function () {
      mediaFitTimer = 0;
      fitNoteMedia();
    }, 120);
  }

  /* 手势滑动/轮播动画结束后再量一次，让轮播外框高度跟上当前图片 */
  function scheduleMediaFitSettled() {
    scheduleMediaFit();
    if (mediaFitLateTimer) {
      clearTimeout(mediaFitLateTimer);
    }
    mediaFitLateTimer = setTimeout(function () {
      mediaFitLateTimer = 0;
      fitNoteMedia();
    }, 600);
  }

  try {
    if (!window.__bataredMediaFitHooked) {
      window.__bataredMediaFitHooked = true;
      window.addEventListener('resize', scheduleMediaFit);
      window.addEventListener('orientationchange', scheduleMediaFit);
      /* 图片/视频加载完成后才有真实分辨率，捕获阶段监听 load */
      document.addEventListener('load', scheduleMediaFit, true);
      document.addEventListener('touchend', scheduleMediaFitSettled, true);
      document.addEventListener('touchcancel', scheduleMediaFitSettled, true);
      document.addEventListener('transitionend', scheduleMediaFitSettled, true);
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', scheduleMediaFit);
      } else {
        scheduleMediaFit();
      }
      /* SPA 路由切换/懒加载不总会触发上述事件，低频兜底检查 */
      setInterval(function () {
        if (isNoteDetail()) {
          fitNoteMedia();
        }
      }, 500);
    }
  } catch (e3) {
  }
})();
