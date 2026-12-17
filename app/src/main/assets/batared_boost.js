/*
 * Batared Boost (2.1.9)
 *
 * 页面级增强，全部在网页里完成，原生只负责落盘、剪贴板与弹窗：
 *   1. 纯净阅读：剥掉评论 / 推荐 / 底栏，只留正文与图片
 *   2. 关键词 / 博主 / 推广过滤
 *   3. 隐藏网页顶栏
 *   4. 评论区：按关键词过滤评论
 *   5. 视频进度条横向拖动改播放进度（桌面 UA 下网页只认鼠标事件，这里补一套）
 *   6. 笔记数据抽取（标题 / 正文 / 原图 / 原视频 / 标签 / 评论）供原生导出
 *
 * 所有改动都挂在 html 的 class 或内联样式上，关掉开关即可还原。
 * 2.1.2 删掉：正文字号 / 正文行距 / 图文自动翻页 / 翻页间隔 / 精确发布时间。
 * 2.1.3 删掉：阅读背景 / 视频倍速 / 自动跳过弹窗。
 * 2.1.4 删掉：长按倍速 / 首页布局（单双列）。
 * 2.1.6 删掉：评论倒序 / 展开楼中楼。
 */
(function () {
    if (window.__bataredBoostVersion) {
        try {
            window.__bataredBoostTick && window.__bataredBoostTick(true);
        } catch (e) {
        }
        return;
    }
    window.__bataredBoostVersion = '2.1.9';

    var cfg = window.__bataredBoostConfig || {};

    function bridge() {
        return window.XhsNativeBridge || null;
    }

    function log(message) {
        try {
            var b = bridge();
            if (b && b.log) {
                b.log('Boost: ' + message);
            }
        } catch (e) {
        }
    }

    function qa(selector, root) {
        try {
            return Array.prototype.slice.call((root || document).querySelectorAll(selector));
        } catch (e) {
            return [];
        }
    }

    function txt(node) {
        if (!node || !node.textContent) {
            return '';
        }
        return node.textContent.replace(/\s+/g, ' ').trim();
    }

    function isNotePage() {
        var path = location.pathname || '';
        return path.indexOf('/explore/') === 0
            || path.indexOf('/discovery/item') === 0
            || !!document.querySelector('#noteContainer .note-content, .note-content #detail-title');
    }

    /* ================= 样式层 ================= */

    function styleNode(id) {
        var node = document.getElementById(id);
        if (node) {
            return node;
        }
        /* 脚本在 onPageStarted 就注入，documentElement 还没建出来时这里会是 null，
           2.1.1 的 tick error 就是栽在这句 appendChild 上 */
        var parent = document.head || document.documentElement;
        if (!parent) {
            return null;
        }
        node = document.createElement('style');
        node.id = id;
        parent.appendChild(node);
        return node;
    }

    /* 2.2.0：样式字符串按配置缓存，900ms 的 tick 不用每次重新拼长串再比 */
    var cssCacheKey = null;
    var cssCacheValue = '';

    /* 2.2.2：笔记详情首屏主媒体放大。
       站点把图集/视频放在固定比例（约 4:3、min-height:75vw）的框里 contain 居中，
       竖图 / 竖视频只占中间一小块。这里让主媒体按原始比例铺满屏宽、高度上限 86vh，
       容器高度跟随内容；只作用于笔记详情主媒体容器，评论图片 / 头像不受影响。 */
    var NOTE_MEDIA_CSS = ''
        + '#noteContainer .note-slider,.note-detail .note-slider,.note-container .note-slider,'
        + '#noteContainer .media-container,.note-detail .media-container,.note-container .media-container'
        + '{width:100vw!important;max-width:100vw!important;min-width:0!important;'
        + 'height:auto!important;min-height:0!important;max-height:none!important;'
        + 'margin-left:calc(50% - 50vw)!important;margin-right:calc(50% - 50vw)!important;'
        + 'box-sizing:border-box!important;}'
        + '#noteContainer .note-slider .swiper-wrapper,.note-detail .note-slider .swiper-wrapper,'
        + '.note-container .note-slider .swiper-wrapper,'
        + '#noteContainer .note-slider .swiper-slide,.note-detail .note-slider .swiper-slide,'
        + '.note-container .note-slider .swiper-slide'
        + '{height:auto!important;min-height:0!important;}'
        + '#noteContainer .note-slider .note-slider-img,.note-detail .note-slider .note-slider-img,'
        + '.note-container .note-slider .note-slider-img,'
        + '#noteContainer .note-slider .swiper-slide img,.note-detail .note-slider .swiper-slide img,'
        + '.note-container .note-slider .swiper-slide img,'
        + '#noteContainer .note-slider>img,.note-detail .note-slider>img,.note-container .note-slider>img,'
        + '#noteContainer .media-container img:not([class*="arrow"]):not([class*="icon"]),'
        + '.note-detail .media-container img:not([class*="arrow"]):not([class*="icon"]),'
        + '.note-container .media-container img:not([class*="arrow"]):not([class*="icon"]),'
        + '#noteContainer .media-container video,.note-detail .media-container video,.note-container .media-container video,'
        + '#noteContainer .note-slider video,.note-detail .note-slider video,.note-container .note-slider video'
        + '{width:100%!important;max-width:100vw!important;height:auto!important;max-height:86vh!important;'
        + 'min-height:0!important;object-fit:contain!important;display:block!important;margin:0 auto!important;}'
        + '#noteContainer .media-container video,.note-detail .media-container video,.note-container .media-container video'
        + '{background:#000!important;}';

    function buildCss() {
        var key = (cfg.clean ? '1' : '0') + '|' + (cfg.hideHeader ? '1' : '0');
        if (key === cssCacheKey) {
            return cssCacheValue;
        }
        var css = NOTE_MEDIA_CSS;
        if (cfg.clean) {
            css += ''
                + '#noteContainer .comments-container,#noteContainer .comment-container,'
                + '.comments-container,.comments-el,.comment-list,'
                + '#noteContainer .interactions-container .comment,'
                + '.note-sidebar,.side-bar,.side-bar-container,'
                + '[class*="recommend"],[class*="Recommend"],'
                + '.note-bottom-bar,.bottom-bar,.footer-bar,'
                + '#noteContainer .note-bottom,.note-scroller .bottom-bar,'
                /* 2.1.1：官方改版后类名换了一轮，这里再按关键词兜一层 */
                + '#noteContainer [class*="comment"],.note-scroller [class*="comment"],'
                + '#noteContainer [class*="sidebar"],.note-scroller [class*="sidebar"],'
                + '.note-scroller [class*="recommend"],#noteContainer [class*="recommend"],'
                + '[class*="open-app"],[class*="OpenApp"],[class*="login-guide"]'
                + '{display:none !important;}'
                + '#noteContainer,#noteContainer .note-content,.note-content'
                + '{max-width:none !important;}';
        }
        if (cfg.hideHeader) {
            css += '#global>.header-container:first-of-type,.header-container,.header-inner'
                + '{display:none !important;}'
                + '#global{padding-top:0 !important;margin-top:0 !important;}';
        }
        cssCacheKey = key;
        cssCacheValue = css;
        return css;
    }

    function applyStyle() {
        var node = styleNode('batared-boost-style');
        if (!node) {
            return;
        }
        var css = buildCss();
        if (node.getAttribute('data-batared-css') !== css) {
            node.setAttribute('data-batared-css', css);
            node.textContent = css;
        }
    }

    /* ================= 纯净阅读：按文字兜底隐藏 ================= */

    var NOISE_WORDS = ['相关推荐', '更多推荐', '猜你想搜', '你可能还想看', '推荐阅读', '全部评论', '共', '条评论'];

    function hideNoiseBlocks() {
        if (!cfg.clean || !isNotePage()) {
            return;
        }
        var nodes = qa('h1,h2,h3,h4,div>span,div>div');
        var limit = Math.min(nodes.length, 900);
        for (var i = 0; i < limit; i++) {
            var node = nodes[i];
            if (node.getAttribute('data-batared-noise') === '1') {
                continue;
            }
            var text = txt(node);
            if (!text || text.length > 24) {
                continue;
            }
            for (var j = 0; j < NOISE_WORDS.length; j++) {
                if (text.indexOf(NOISE_WORDS[j]) === 0) {
                    var block = node.closest('section,div');
                    if (block && block !== document.body
                        && block.id !== 'noteContainer'
                        && !block.querySelector('#detail-desc,#detail-title')) {
                        block.setAttribute('data-batared-noise', '1');
                        block.style.setProperty('display', 'none', 'important');
                    }
                    break;
                }
            }
        }
    }

    /* ================= 内容过滤 ================= */

    /* 2.2.0：关键词 / 博主列表按原始配置缓存，900ms 的 tick 不用每次重新 split + map + filter */
    var wordsRaw = null;
    var wordsList = [];
    var authorsRaw = null;
    var authorsList = [];

    function splitList(raw) {
        return raw.split(/[,，\n]/).map(function (item) {
            return item.trim().toLowerCase();
        }).filter(function (item) {
            return item.length > 0;
        });
    }

    function words() {
        var raw = cfg.keywords || '';
        if (raw !== wordsRaw) {
            wordsRaw = raw;
            wordsList = splitList(raw);
        }
        return wordsList;
    }

    function authors() {
        var raw = cfg.authors || '';
        if (raw !== authorsRaw) {
            authorsRaw = raw;
            authorsList = splitList(raw);
        }
        return authorsList;
    }

    function hit(text, list) {
        if (!text) {
            return false;
        }
        var lower = text.toLowerCase();
        for (var i = 0; i < list.length; i++) {
            if (lower.indexOf(list[i]) >= 0) {
                return true;
            }
        }
        return false;
    }

    function isAdCard(card, text) {
        if (!cfg.filterAds) {
            return false;
        }
        if (/广告|赞助|推广|商业推广/.test(text)) {
            return true;
        }
        try {
            return !!card.querySelector('[class*="ad-tag"],[class*="advert"],[class*="sponsor"]');
        } catch (e) {
            return false;
        }
    }

    /* 2.2.0：卡片签名——卡片被信息流复用换了内容、或过滤配置变了，签名都会变，
       签名没变就说明上次已经判过，不用再对整个卡片子树做 textContent + 正则。
       原来每 900ms 把所有卡片重新算一遍，是首页滑动时周期性掉帧的来源之一。 */
    function cardSignature(card) {
        try {
            var anchor = card.querySelector('a[href*="/explore/"]');
            var href = anchor ? (anchor.getAttribute('href') || '') : '';
            var titleNode = card.querySelector('.title,.note-title,[class*="title"]');
            var title = titleNode ? (titleNode.textContent || '') : '';
            if (title.length > 48) {
                title = title.slice(0, 48);
            }
            var count = card.getElementsByTagName ? card.getElementsByTagName('*').length : 0;
            return href + '|' + title + '|' + count + '|' + (card.className || '');
        } catch (e) {
            return '';
        }
    }

    function filterFeeds() {
        if (!cfg.filterOn) {
            return;
        }
        var kw = words();
        var au = authors();
        if (!kw.length && !au.length && !cfg.filterAds) {
            return;
        }
        var cfgSig = (cfg.filterAds ? '1' : '0') + '|' + (cfg.keywords || '') + '|' + (cfg.authors || '');
        var cards = qa('section.note-item,.note-item,.note-item-container,.note-card');
        if (!cards.length) {
            /* 2.1.1：改版后卡片容器换了名字，用笔记链接反查卡片外壳兜底 */
            var anchors = qa('a[href*="/explore/"]');
            var seen = [];
            for (var a = 0; a < anchors.length && seen.length < 200; a++) {
                var shell = anchors[a].closest('section,li,.note-item,[class*="note"]');
                if (shell && seen.indexOf(shell) < 0) {
                    seen.push(shell);
                    cards.push(shell);
                }
            }
        }
        for (var i = 0; i < cards.length; i++) {
            var card = cards[i];
            var sig = cardSignature(card);
            var stamp = cfgSig + '#' + sig;
            if (sig && card.__bataredFilterSig === stamp) {
                continue;
            }
            card.__bataredFilterSig = stamp;
            var text = txt(card);
            if (!text) {
                continue;
            }
            var hide = hit(text, kw) || hit(text, au) || isAdCard(card, text);
            if (hide) {
                card.setAttribute('data-batared-hidden', '1');
                card.style.setProperty('display', 'none', 'important');
            } else if (card.getAttribute('data-batared-hidden') === '1') {
                /* 信息流是复用 DOM 的，卡片换内容后要能恢复显示 */
                card.removeAttribute('data-batared-hidden');
                card.style.removeProperty('display');
            }
        }
    }

    function clearFilter() {
        var hidden = qa('[data-batared-hidden="1"]');
        for (var i = 0; i < hidden.length; i++) {
            hidden[i].removeAttribute('data-batared-hidden');
            hidden[i].style.removeProperty('display');
            hidden[i].__bataredFilterSig = null;
        }
    }

    var allowCurrent = false;

    function maybeBlockNote() {
        if (!cfg.filterOn || allowCurrent || !isNotePage()) {
            return;
        }
        var kw = words();
        var au = authors();
        if (!kw.length && !au.length) {
            return;
        }
        var data = collectNote();
        if (!data) {
            return;
        }
        var body = (data.title || '') + ' ' + (data.desc || '');
        var matched = hit(body, kw) || hit(data.author || '', au);
        if (!matched) {
            return;
        }
        if (document.getElementById('batared-block-mask')) {
            return;
        }
        var mask = document.createElement('div');
        mask.id = 'batared-block-mask';
        mask.style.cssText = 'position:fixed;inset:0;z-index:2147483646;'
            + 'background:rgba(18,18,20,.92);display:flex;flex-direction:column;'
            + 'align-items:center;justify-content:center;gap:14px;padding:32px;'
            + 'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;';
        var title = document.createElement('div');
        title.textContent = '这篇笔记命中了屏蔽规则';
        title.style.cssText = 'color:#fff;font-size:16px;font-weight:600;';
        var desc = document.createElement('div');
        desc.textContent = (data.title || '无标题');
        desc.style.cssText = 'color:rgba(255,255,255,.62);font-size:13px;'
            + 'max-width:76%;text-align:center;line-height:1.6;';
        var button = document.createElement('button');
        button.textContent = '仍然查看';
        button.style.cssText = 'margin-top:6px;padding:10px 22px;border-radius:22px;border:none;'
            + 'background:#ff2e4d;color:#fff;font-size:14px;';
        button.onclick = function () {
            allowCurrent = true;
            mask.remove();
        };
        mask.appendChild(title);
        mask.appendChild(desc);
        mask.appendChild(button);
        (document.body || document.documentElement).appendChild(mask);
    }

    /* ================= 长按倍速 ================= */

    function videos(root, depth, out) {
        if (!root || depth > 4 || !root.querySelectorAll) {
            return out;
        }
        var list = [];
        try {
            list = root.querySelectorAll('video');
        } catch (e) {
            list = [];
        }
        for (var i = 0; i < list.length; i++) {
            if (out.indexOf(list[i]) < 0) {
                out.push(list[i]);
            }
        }
        var nodes = [];
        try {
            nodes = root.querySelectorAll('*');
        } catch (e) {
            nodes = [];
        }
        for (var j = 0; j < nodes.length && j < 3000; j++) {
            if (nodes[j].shadowRoot) {
                videos(nodes[j].shadowRoot, depth + 1, out);
            }
        }
        return out;
    }

    /* ================= 视频进度条拖动 ================= */

    /* 2.1.4：网页版播放器在桌面 UA 下只监听 mousedown -> mousemove 这套鼠标事件，
       WebView 里手指按下只会合成一次点击，拖动过程中的 touchmove 不会补成 mousemove，
       所以进度条只能点、不能拖。这里自己接管视频区域的横向拖动：
       手指横move多少像素，就按比例改 currentTime；页面自己的进度条监听 timeupdate，
       会跟着走，观感和直接拖进度条一样。 */
    var seekState = null;

    function activeVideo() {
        var list = videos(document, 0, []);
        for (var i = 0; i < list.length; i++) {
            if (list[i].duration > 0) {
                return list[i];
            }
        }
        return null;
    }

    function installVideoSeek() {
        if (window.__bataredSeekInstalled) {
            return;
        }
        window.__bataredSeekInstalled = true;
        document.addEventListener('touchstart', function (event) {
            var target = event.target;
            if (!target || !target.tagName || event.touches.length !== 1) {
                return;
            }
            var inPlayer = target.tagName === 'VIDEO'
                || (target.closest && target.closest('.note-slider,.media-container,'
                    + '.video-container,.note-video,.player-container'));
            if (!inPlayer) {
                return;
            }
            var video = activeVideo();
            if (!video) {
                return;
            }
            var touch = event.touches[0];
            var rect = video.getBoundingClientRect ? video.getBoundingClientRect() : null;
            seekState = {
                video: video,
                startX: touch.clientX,
                startY: touch.clientY,
                base: video.currentTime || 0,
                width: Math.max(1, (rect && rect.width) || window.innerWidth || 360),
                moved: false
            };
        }, true);
        document.addEventListener('touchmove', function (event) {
            if (!seekState || !event.touches.length) {
                return;
            }
            var touch = event.touches[0];
            var dx = touch.clientX - seekState.startX;
            var dy = touch.clientY - seekState.startY;
            if (!seekState.moved) {
                /* 先判方向：竖着划是滚页面，横着划才当成拖进度条 */
                if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.2) {
                    return;
                }
                seekState.moved = true;
            }
            if (event.cancelable) {
                event.preventDefault();
            }
            var video = seekState.video;
            if (!(video.duration > 0)) {
                return;
            }
            var next = seekState.base + dx / seekState.width * video.duration;
            try {
                video.currentTime = Math.max(0, Math.min(video.duration, next));
            } catch (e) {
            }
        }, { capture: true, passive: false });
        document.addEventListener('touchend', function () {
            seekState = null;
        }, true);
        document.addEventListener('touchcancel', function () {
            seekState = null;
        }, true);
    }

    /* ================= 评论区 ================= */

    function searchComments(keyword) {
        var target = (keyword || '').trim().toLowerCase();
        var items = qa('.comment-item,.parent-comment,[class*="comment-item"]');
        if (!target) {
            for (var k = 0; k < items.length; k++) {
                items[k].style.removeProperty('display');
                items[k].style.removeProperty('background');
            }
            return items.length;
        }
        var matched = 0;
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            if (txt(item).toLowerCase().indexOf(target) >= 0) {
                matched++;
                item.style.removeProperty('display');
                item.style.setProperty('background', 'rgba(255,46,77,.08)', 'important');
            } else {
                item.style.setProperty('display', 'none', 'important');
            }
        }
        return matched;
    }

    /* ================= 笔记数据抽取 ================= */

    function original(url) {
        if (!url) {
            return '';
        }
        var value = String(url).replace(/\\\//g, '/');
        var bang = value.indexOf('!');
        if (bang > 0) {
            value = value.slice(0, bang);
        }
        if (value.indexOf('//') === 0) {
            value = 'https:' + value;
        } else if (/^http:\/\//i.test(value)) {
            value = 'https://' + value.slice(7);
        }
        return value;
    }

    function firstValue(map) {
        for (var key in map) {
            if (Object.prototype.hasOwnProperty.call(map, key)) {
                return map[key];
            }
        }
        return null;
    }

    /* 页面里的 __INITIAL_STATE__ 是 Vue 的响应式对象，字段可能是 ref / computed。
       2.1.1 直接 JSON.stringify 整份数据，撞上循环引用就抛
       “Converting circular structure to JSON”，原生只收到一个 error ——
       表现就是笔记工具全部提示「没有读到笔记内容」。这里逐字段强制成 string / number，
       宁可少字段，也不让序列化炸掉。 */
    function safeText(value) {
        if (value === null || value === undefined) {
            return '';
        }
        var type = typeof value;
        if (type === 'string') {
            return value;
        }
        if (type === 'number' || type === 'boolean') {
            return String(value);
        }
        /* 昵称这类字段有时是 Vue 的 ref / computed（对象，带 .value），
           直接塞进 JSON 就会踩到 dep / computed 的循环引用 */
        if (type === 'object') {
            try {
                var inner = value.value;
                if (typeof inner === 'string' || typeof inner === 'number') {
                    return String(inner);
                }
            } catch (e) {
            }
        }
        return '';
    }

    function firstText() {
        for (var i = 0; i < arguments.length; i++) {
            var value = safeText(arguments[i]);
            if (value && value.replace(/\s+/g, '').length) {
                return value;
            }
        }
        return '';
    }

    function safeNumber(value) {
        var number = Number(value);
        return isFinite(number) ? number : 0;
    }

    function metaContent(selector) {
        var node = document.querySelector(selector);
        return node ? safeText(node.getAttribute('content')) : '';
    }

    function textOf(selector) {
        return txt(document.querySelector(selector));
    }

    /* 地址栏里的笔记 id。SPA 打开笔记时 currentNoteId 有时不跟着变，
       优先用路由 id 才能保证抽到的是当前这篇，而不是上一篇。 */
    function routeNoteId() {
        var path = location.pathname || '';
        var match = /\/explore\/([0-9a-zA-Z]+)/.exec(path);
        if (match) {
            return match[1];
        }
        match = /\/discovery\/item\/([0-9a-zA-Z]+)/.exec(path);
        if (match) {
            return match[1];
        }
        match = /[?&]noteId=([0-9a-zA-Z]+)/.exec(location.search || '');
        return match ? match[1] : '';
    }

    function noteEntry() {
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
        var id = routeNoteId() || state.note.currentNoteId || state.note.firstNoteId || '';
        var item = id ? map[id] : null;
        if (!item && id) {
            /* 状态树用别的键存时，按 note.noteId 反查一遍 */
            for (var key in map) {
                if (!Object.prototype.hasOwnProperty.call(map, key)) {
                    continue;
                }
                var candidate = map[key];
                if (candidate && candidate.note && candidate.note.noteId === id) {
                    item = candidate;
                    break;
                }
            }
        }
        if (!item) {
            item = firstValue(map);
            if (item && item.note && item.note.noteId) {
                id = item.note.noteId;
            }
        }
        if (!item) {
            return null;
        }
        return { item: item, note: item.note || item, id: id };
    }

    function deepFindUrls(node, out, depth) {
        if (!node || depth > 6 || out.length > 8) {
            return out;
        }
        if (typeof node === 'string') {
            return out;
        }
        if (typeof node !== 'object') {
            return out;
        }
        for (var key in node) {
            if (!Object.prototype.hasOwnProperty.call(node, key)) {
                continue;
            }
            var value = node[key];
            if (key === 'masterUrl' && typeof value === 'string' && value) {
                out.push(value);
            } else if (value && typeof value === 'object') {
                deepFindUrls(value, out, depth + 1);
            }
        }
        return out;
    }

    function videoUrl(note) {
        try {
            var out = deepFindUrls(note && note.video, [], 0);
            if (out.length) {
                return original(out[0]);
            }
        } catch (e) {
        }
        var video = document.querySelector('.media-container video,.note-slider video,video');
        return video ? original(video.currentSrc || video.src || '') : '';
    }

    function pushImage(list, url) {
        var value = original(url);
        if (!value || value.indexOf('http') !== 0 || list.indexOf(value) >= 0) {
            return;
        }
        list.push(value);
    }

    function imageUrlOf(image) {
        if (!image) {
            return '';
        }
        var direct = firstText(image.urlDefault, image.urlPre, image.url,
            image.originUrl, image.masterUrl);
        if (direct) {
            return direct;
        }
        var info = image.infoList || image.info_list;
        if (info && info.length) {
            for (var i = 0; i < info.length; i++) {
                var item = info[i] || {};
                var url = firstText(item.url, item.urlDefault);
                if (url) {
                    return url;
                }
            }
        }
        return '';
    }

    function imagesOf(note) {
        var list = [];
        var source = (note && (note.imageList || note.images)) || [];
        for (var i = 0; i < source.length; i++) {
            pushImage(list, imageUrlOf(source[i]));
        }
        if (!list.length) {
            /* 状态树里没有图时，用详情页已经渲染出来的 img 兜底 */
            var nodes = qa('.note-slider img,.media-container img,.swiper-slide img,'
                + '.note-slider .note-slider-img,img[src*="xhscdn"]');
            for (var j = 0; j < nodes.length && list.length < 30; j++) {
                var node = nodes[j];
                var src = firstText(node.currentSrc,
                    node.getAttribute && node.getAttribute('src'),
                    node.getAttribute && node.getAttribute('data-src'));
                if (!src && node.getAttribute) {
                    var srcset = node.getAttribute('srcset') || '';
                    src = firstText(srcset.split(' ')[0]);
                }
                pushImage(list, src);
            }
        }
        if (!list.length) {
            /* 视频笔记没有 imageList，封面挂在 video 或 og:image 上 */
            var video = (note && note.video) || {};
            pushImage(list, firstText(video.cover, video.coverUrl,
                video.image && video.image.thumbnail, video.imageUrl,
                metaContent('meta[property="og:image"]')));
        }
        return list;
    }

    function tagsOf(note) {
        var list = [];
        var source = (note && note.tagList) || [];
        for (var i = 0; i < source.length; i++) {
            var name = safeText(source[i] && source[i].name);
            if (name && list.indexOf(name) < 0) {
                list.push(name);
            }
        }
        if (!list.length) {
            var desc = firstText(note && note.desc, textOf('#detail-desc'));
            var pattern = /#([^#\[\]\s]{1,30})(\[话题\])?#/g;
            var match;
            while ((match = pattern.exec(desc)) && list.length < 30) {
                if (match[1] && list.indexOf(match[1]) < 0) {
                    list.push(match[1]);
                }
            }
        }
        return list;
    }

    function commentsOf(entry) {
        var list = [];
        try {
            var source = (entry.item && entry.item.comments && entry.item.comments.list) || [];
            for (var i = 0; i < source.length && i < 20; i++) {
                var comment = source[i] || {};
                var user = comment.userInfo || comment.user || {};
                var content = safeText(comment.content);
                if (!content) {
                    continue;
                }
                list.push({
                    user: firstText(user.nickname, user.nickName, user.name) || '匿名',
                    content: content.replace(/\s+/g, ' ').trim(),
                    likes: firstText(comment.likeCount, comment.likedCount)
                });
            }
        } catch (e) {
        }
        if (!list.length) {
            var nodes = qa('.comment-item .content,.comment-item .note-text,.parent-comment .content');
            for (var j = 0; j < nodes.length && list.length < 20; j++) {
                var text = txt(nodes[j]);
                if (text) {
                    list.push({ user: '匿名', content: text.slice(0, 200), likes: '' });
                }
            }
        }
        return list;
    }

    function cleanDesc(desc) {
        return String(desc || '')
            .replace(/\r/g, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    function collectNote() {
        var entry = noteEntry();
        var note = (entry && entry.note) || null;
        /* 标题：状态树 → 详情页 DOM → og:title，哪一层先拿到就用哪一层 */
        var title = firstText(note && note.title,
            textOf('#detail-title'),
            textOf('.note-content .title'),
            textOf('#noteContainer .title'),
            textOf('.note-text .title'),
            textOf('[class*="note-title"]'),
            metaContent('meta[property="og:title"]'));
        /* 正文：状态树 → 详情页 DOM → meta description */
        var desc = firstText(note && note.desc,
            textOf('#detail-desc'),
            textOf('.note-content .desc'),
            textOf('#noteContainer .desc'),
            textOf('.note-text'),
            textOf('[class*="note-desc"]'),
            metaContent('meta[property="og:description"]'),
            metaContent('meta[name="description"]'));
        var user = (note && note.user) || {};
        var author = firstText(user.nickname, user.nickName, user.name,
            textOf('.author-wrapper .name'),
            textOf('.note-content .author .name'),
            textOf('[class*="author"] [class*="name"]'));
        var time = safeNumber((note && (note.time || note.lastUpdateTime)) || 0);
        if (!title && !desc) {
            return null;
        }
        var id = firstText(note && note.noteId, entry && entry.id);
        return {
            url: safeText(location.href),
            id: id,
            title: String(title).replace(/\s+/g, ' ').trim(),
            desc: cleanDesc(desc),
            author: author,
            authorId: firstText(user.userId, user.user_id),
            time: time,
            images: imagesOf(note),
            video: videoUrl(note),
            tags: tagsOf(note),
            comments: commentsOf(entry)
        };
    }

    /* 把抽取结果压成纯 string / number 的 JSON，任何一层拿到脏对象都不会拖垮序列化 */
    function notePayload(data) {
        var out = {
            url: safeText(location.href),
            id: safeText(data.id),
            title: safeText(data.title),
            desc: safeText(data.desc),
            author: safeText(data.author),
            authorId: safeText(data.authorId),
            time: safeNumber(data.time),
            images: [],
            video: safeText(data.video),
            tags: [],
            comments: []
        };
        var images = data.images || [];
        for (var i = 0; i < images.length; i++) {
            var image = safeText(images[i]);
            if (image) {
                out.images.push(image);
            }
        }
        var tags = data.tags || [];
        for (var j = 0; j < tags.length; j++) {
            var tag = safeText(tags[j]);
            if (tag) {
                out.tags.push(tag);
            }
        }
        var comments = data.comments || [];
        for (var k = 0; k < comments.length && k < 20; k++) {
            var item = comments[k] || {};
            out.comments.push({
                user: safeText(item.user) || '匿名',
                content: safeText(item.content),
                likes: safeText(item.likes)
            });
        }
        if (data.summary) {
            out.summary = safeText(data.summary);
        }
        try {
            return JSON.stringify(out);
        } catch (e) {
            return JSON.stringify({ url: out.url, title: out.title, desc: out.desc });
        }
    }

    /* ================= 本地摘要（抽取式） ================= */

    function summarize(text) {
        var body = String(text || '').replace(/#[^#\[\]]+(#|\[话题\])/g, ' ').trim();
        if (body.length < 40) {
            return '';
        }
        var sentences = body.split(/(?<=[。！？!?\n])/).map(function (item) {
            return item.trim();
        }).filter(function (item) {
            return item.length >= 8;
        });
        if (sentences.length <= 2) {
            return sentences.join(' ').slice(0, 220);
        }
        var freq = {};
        var all = body.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, ' ').split(/\s+/);
        for (var i = 0; i < all.length; i++) {
            var word = all[i];
            if (word.length < 2) {
                continue;
            }
            freq[word] = (freq[word] || 0) + 1;
        }
        var scored = [];
        for (var j = 0; j < sentences.length; j++) {
            var sentence = sentences[j];
            var score = 0;
            for (var key in freq) {
                if (Object.prototype.hasOwnProperty.call(freq, key) && sentence.indexOf(key) >= 0) {
                    score += freq[key];
                }
            }
            score = score / Math.sqrt(sentence.length);
            scored.push({ index: j, score: score, text: sentence });
        }
        scored.sort(function (a, b) {
            return b.score - a.score;
        });
        var picked = scored.slice(0, Math.min(4, scored.length)).sort(function (a, b) {
            return a.index - b.index;
        });
        var output = [];
        for (var k = 0; k < picked.length; k++) {
            output.push(picked[k].text);
        }
        return output.join(' ').slice(0, 600);
    }

    /* ================= 对外动作 ================= */

    function noteText(data, withTags) {
        var parts = [];
        if (data.title) {
            parts.push(data.title);
        }
        parts.push(data.desc || '');
        if (withTags && data.tags && data.tags.length) {
            parts.push(data.tags.map(function (tag) {
                return '#' + tag;
            }).join(' '));
        }
        return parts.join('\n\n').trim();
    }

    window.__bataredToolkit = function (action) {
        if (!action) {
            return;
        }
        var b = bridge();
        if (!b || !b.noteToolkit) {
            return;
        }
        if (action === 'favorites') {
            window.__bataredFavorites();
            return;
        }
        if (action === 'diag') {
            window.__bataredToolkitDiag();
            return;
        }
        if (action.indexOf('comment:search::') === 0) {
            var keyword = action.slice('comment:search::'.length);
            searchComments(keyword);
            return;
        }
        if (action === 'comment:reset') {
            searchComments('');
            return;
        }
        var data = collectNote();
        if (!data) {
            /* 把路径带出去，日志里能直接看出是在哪一页点的 */
            try {
                b.noteToolkit('error', 'no-note ' + (location.pathname || ''));
            } catch (e) {
            }
            return;
        }
        if (action === 'summary') {
            data.summary = summarize(data.desc);
        }
        try {
            b.noteToolkit(action, notePayload(data));
        } catch (e) {
            try {
                b.noteToolkit('error', String(e && e.message || e));
            } catch (e2) {
            }
        }
    };

    window.__bataredCopyNote = function () {
        window.__bataredToolkit('copy');
    };

    window.__bataredFavorites = function () {
        var b = bridge();
        var seen = {};
        var items = [];
        var rounds = 0;

        function collect() {
            var cards = qa('section.note-item,.note-item,.note-item-container,a[href*="/explore/"]');
            for (var i = 0; i < cards.length; i++) {
                var node = cards[i];
                var anchor = node.tagName === 'A' ? node : node.querySelector('a[href*="/explore/"]');
                if (!anchor || !anchor.href) {
                    continue;
                }
                var url = anchor.href.split('?')[0];
                if (url.indexOf('/explore/') < 0 || seen[url]) {
                    continue;
                }
                var card = node.closest('section.note-item,.note-item') || node;
                var titleNode = card.querySelector('.title,.note-title,[class*="title"]');
                var authorNode = card.querySelector('.author,.name,[class*="author"],[class*="name"]');
                seen[url] = 1;
                items.push({
                    url: url,
                    title: txt(titleNode) || txt(card).slice(0, 40),
                    author: txt(authorNode)
                });
            }
        }

        collect();
        var timer = setInterval(function () {
            try {
                collect();
                window.scrollTo(0, document.body.scrollHeight);
            } catch (e) {
            }
            rounds++;
            if (rounds >= 10) {
                clearInterval(timer);
                try {
                    window.scrollTo(0, 0);
                    if (b && b.noteToolkit) {
                        b.noteToolkit('favorites', JSON.stringify({ url: location.href, items: items }));
                    }
                } catch (e) {
                }
            }
        }, 800);
        try {
            if (b && b.log) {
                b.log('Boost: favorites collecting');
            }
        } catch (e) {
        }
    };

    window.__bataredCommentSearch = function (keyword) {
        return searchComments(keyword);
    };

    /* ================= 诊断 =================
       页面结构和选择器一旦对不上，功能就是“看着开了但没反应”。
       这里把每个功能依赖的选择器命中数摊开，排查时一眼能看出是哪一层断了。 */

    function countOf(selector) {
        try {
            return document.querySelectorAll(selector).length;
        } catch (e) {
            return -1;
        }
    }

    function visibleCount(selector) {
        var list = qa(selector);
        var shown = 0;
        for (var i = 0; i < list.length; i++) {
            var rect = list[i].getBoundingClientRect();
            if (rect.width > 2 && rect.height > 2) {
                shown++;
            }
        }
        return shown;
    }

    window.__bataredDiag = function () {
        var lines = [];
        lines.push('v' + window.__bataredBoostVersion + ' path=' + (location.pathname || ''));
        lines.push('cfg clean=' + (cfg.clean ? 1 : 0)
            + ' filter=' + (cfg.filterOn ? 1 : 0) + '/' + words().length + 'kw/' + authors().length + 'au'
            + ' ads=' + (cfg.filterAds ? 1 : 0)
            + ' head=' + (cfg.hideHeader ? 1 : 0));
        var dom = [];
        dom.push('noteContainer=' + countOf('#noteContainer'));
        dom.push('title=' + countOf('#detail-title,.note-content .title,[class*="note-title"]'));
        dom.push('desc=' + countOf('#detail-desc,.note-content .desc,[class*="note-desc"]'));
        dom.push('slider=' + countOf('.note-slider,.media-container'));
        dom.push('imgs=' + countOf('.note-slider img,.media-container img'));
        dom.push('video=' + videos(document, 0, []).length);
        dom.push('arrows=' + countOf('.note-slider .arrow-cont.right,.swiper-button-next,[class*="arrow"][class*="right"]'));
        dom.push('commentRoot=' + countOf('.comments-container,.comments-el,.comment-list,[class*="comment"]'));
        dom.push('commentItems=' + countOf('.comment-item,.parent-comment,[class*="comment-item"]'));
        dom.push('feedCards=' + countOf('section.note-item,.note-item,.note-item-container'));
        dom.push('feedAnchors=' + countOf('a[href*="/explore/"]'));
        dom.push('feedGrid=' + countOf('.feeds-container'));
        dom.push('dateNodes=' + countOf('.date,.note-date,[class*="date"],[class*="time"]'));
        lines.push('dom ' + dom.join(' '));
        var map = null;
        try {
            map = window.__INITIAL_STATE__ && window.__INITIAL_STATE__.note
                && window.__INITIAL_STATE__.note.noteDetailMap;
        } catch (e) {
            map = null;
        }
        var stateKeys = 0;
        try {
            stateKeys = map ? Object.keys(map).length : 0;
        } catch (e2) {
            stateKeys = -1;
        }
        var collected = null;
        try {
            collected = collectNote();
        } catch (e3) {
            collected = null;
        }
        lines.push('state map=' + stateKeys + ' note=' + (map && noteEntry() ? 1 : 0)
            + ' collect=' + (collected ? 1 : 0)
            + ' text=' + (collected ? (collected.title.length + '/' + collected.desc.length) : '0/0')
            + ' images=' + (collected ? collected.images.length : 0)
            + ' tags=' + (collected ? collected.tags.length : 0));
        lines.push('visible title=' + visibleCount('#detail-title')
            + ' slider=' + visibleCount('.note-slider,.media-container')
            + ' comment=' + visibleCount('.comment-item,.parent-comment'));
        return lines.join('\n');
    };

    window.__bataredToolkitDiag = function () {
        var b = bridge();
        if (!b || !b.noteToolkit) {
            return;
        }
        try {
            b.noteToolkit('diag', window.__bataredDiag());
        } catch (e) {
        }
    };

    /* ================= 主循环 ================= */

    var lastHref = '';
    var applied = false;

    function tick(force) {
        try {
            if (location.href !== lastHref || !applied || force) {
                lastHref = location.href;
                applied = true;
                allowCurrent = false;
                applyStyle();
                hideNoiseBlocks();
                if (cfg.filterOn) {
                    maybeBlockNote();
                }
            }
            applyStyle();
            filterFeeds();
        } catch (e) {
            log('tick error ' + String(e && e.message || e));
        }
    }

    window.__bataredBoostTick = tick;
    window.__bataredBoostApply = function (next) {
        cfg = next || window.__bataredBoostConfig || {};
        window.__bataredBoostConfig = cfg;
        if (!cfg.filterOn) {
            clearFilter();
        }
        if (!cfg.clean) {
            var noises = qa('[data-batared-noise="1"]');
            for (var i = 0; i < noises.length; i++) {
                noises[i].removeAttribute('data-batared-noise');
                noises[i].style.removeProperty('display');
            }
        }
        tick(true);
    };

    /* 2.1.4：一次挂好，页面内跳转不用重挂 */
    installVideoSeek();

    setInterval(function () {
        /* 2.2.0：页面在后台（App 切走 / 锁屏）时不扫描 */
        if (document.hidden) {
            return;
        }
        tick(false);
    }, 900);

    tick(true);
    /* 2.1.1：留一行启动痕迹，日志里能确认脚本到底有没有跑起来 */
    log('init v2.1.6 ' + (location.pathname || '')
        + ' clean=' + (cfg.clean ? 1 : 0)
        + ' filter=' + (cfg.filterOn ? 1 : 0)
        + ' cards=' + qa('section.note-item,.note-item').length
        + ' note=' + (isNotePage() ? 1 : 0));
})();
