// ==UserScript==
// @name         📖 Grimoire Personal (4-in-1 Lite)
// @author       @Mèo-xù
// @namespace    https://aistudio.google.com/
// @version      3.5.1
// @updateURL    https://raw.githubusercontent.com/harukiciel-hub/Grimorie/main/grimoire.user.js
// @downloadURL  https://raw.githubusercontent.com/harukiciel-hub/Grimorie/main/grimoire.user.js
// @description  Grimoire Personal v3.5.1 — Bản cá nhân siêu nhẹ trên nền 4-in-1: 4 Skin (Grimoire · Cat Studio 10 theme + Simple · Y2K Old Tech · Dreamcore), nút bật cố định trên Thanh tiêu đề, gộp Shortcut (Lệnh Sys · Share lệnh · Link) & 769 Kaomoji vào 1 nút Line Icon, thu gọn ô nhập 1 dòng, tắt nhanh Loading & Hiệu ứng cho máy yếu, Âm thanh & TTS, Gọn luồng, Mèo PiP giữ phiên, Bản nháp, Share link & Cập nhật. (by @Mèo-xù)
// @match        https://aistudio.google.com/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @connect      docs.google.com
// @connect      googleusercontent.com
// ==/UserScript==

(function () {
  'use strict';

  if (window.__GRIMOIRE_CLASSIC_VN_ACTIVE__) return;
  window.__GRIMOIRE_CLASSIC_VN_ACTIVE__ = true;
  window.__CAT_THEME_STUDIO_ACTIVE__ = true;
  window.__Y2K_OLD_TECH_ACTIVE__ = true;
  window.__ANOMALY_DEMO_ACTIVE__ = true;

  const LS_CFG = 'grimoireVN_cfg_v20';
  const LS_AV = 'picoY2K_av_v20';
  const LS_BG = 'grimoireVN_bg_v10';
  const APP_VER = '3.5.1';
  const GRIM_AUTHOR = '@Mèo-xù';
  const GRIM_CMD_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1TEer1YYCKYD7_rvQX2mgQDGV3zRdf_84L_psYu4Liio/edit?gid=0#gid=0';
  const THEME_ID = 'grimoire';
  const GH_BASE = 'https://raw.githubusercontent.com/harukiciel-hub/Grimorie/main/';
  const GH_SCRIPT_URL = GH_BASE + 'grimoire.user.js';

  // ==================== 1. BỘ LƯU TRỮ GỌN NHẸ (TƯƠNG THÍCH BẢN ĐẦY ĐỦ) ====================
  const AISTUDIO_SEL = {
    scroller: 'ms-autoscroll-container',
    turn: 'ms-chat-turn',
    userTurn: '.chat-turn-container.user, [data-turn-role="User"]',
    runBtn: 'button.run-button, ms-run-button button, run-button button',
    sysTextarea: 'ms-system-instructions textarea, .system-instructions-card textarea, textarea[aria-label*="System instruction" i], textarea[placeholder*="System instruction" i], textarea[placeholder*="tone and style" i]'
  };
  const LS_MIRROR_MAX_CHARS = 150000;
  const GM_ONLY_HEAVY_KEYS = new Set([LS_BG, LS_AV, 'picoY2K_av_map', 'picoY2K_av_def', 'grim_profiles_v1', 'grim_lookUndo_v1', 'grim_drafts_trash_v1']);

  function fnv1aHex(str) {
    const s = String(str == null ? '' : str);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }


  const Store = {
    hasGM: (typeof GM_getValue === 'function' && typeof GM_setValue === 'function'),
    _revSeq: 0,
    _unwrap(raw) {
      if (raw == null) return null;
      const p = (typeof raw === 'string') ? JSON.parse(raw) : raw;
      if (p && typeof p === 'object' && p.__grimEnv === 1 && ('v' in p)) {
        return { env: true, ts: Number(p.ts) || 0, rev: Number(p.rev) || 0, v: p.v };
      }
      return { env: false, ts: 0, rev: 0, v: p };
    },
    _isNewer(a, b) {
      if (!b) return true;
      if (!a) return false;
      if (a.env !== b.env) return a.env;
      if (a.ts !== b.ts) return a.ts > b.ts;
      return a.rev >= b.rev;
    },
    get(key, fallback) {
      let gmRec = null, lsRec = null;
      if (this.hasGM) {
        try { const r = GM_getValue(key, null); if (r != null) gmRec = this._unwrap(r); } catch (e) {}
      }
      try { const r = localStorage.getItem(key); if (r != null) lsRec = this._unwrap(r); } catch (e) {}
      if (!gmRec && !lsRec) return fallback;
      if (gmRec && !lsRec) return gmRec.v;
      if (lsRec && !gmRec) return lsRec.v;
      return this._isNewer(gmRec, lsRec) ? gmRec.v : lsRec.v;
    },
    set(key, val) {
      const ts = Date.now();
      const rev = ++this._revSeq;
      let s = '';
      try { s = JSON.stringify({ __grimEnv: 1, ts, rev, v: val }); } catch (e) { return { ok: false }; }
      let ok = false;
      if (this.hasGM) {
        try { GM_setValue(key, s); ok = true; } catch (e) {}
      }
      const isHeavy = GM_ONLY_HEAVY_KEYS.has(key) || s.length > LS_MIRROR_MAX_CHARS;
      if (!this.hasGM || !ok || !isHeavy) {
        try { localStorage.setItem(key, s); ok = true; } catch (e) {}
      } else {
        try { localStorage.removeItem(key); } catch (e) {}
      }
      return { ok };
    }
  };

  // Bộ điều phối gom nhịp quét DOM siêu nhẹ (tự giãn khi đang cuộn/gõ/AI đang viết)
  const GrimSched = {
    _tasks: new Map(),
    _rafId: 0,
    _tmId: 0,
    _lastFlushAt: 0,
    getDynamicThrottleMs() {
      const now = Date.now();
      let ms = 120;
      try {
        if (typeof lastTypeTs === 'number' && now - lastTypeTs < 650) ms = Math.max(ms, 700);
        if (typeof lastScrollTs === 'number' && now - lastScrollTs < 550) ms = Math.max(ms, 500);
        if (typeof isModelGenerating === 'function' && isModelGenerating()) ms = Math.max(ms, 850);
      } catch (e) {}
      return ms;
    },
    schedule(id, fn, opts = {}) {
      if (!id || typeof fn !== 'function') return;
      const urgent = !!(opts && opts.urgent);
      const minDelay = Math.max(0, Number(opts && opts.delay) || 0);
      const prev = this._tasks.get(id);
      this._tasks.set(id, { fn, urgent: urgent || !!(prev && prev.urgent), readyAt: Date.now() + minDelay });
      this._arm();
    },
    _arm(explicitDelay = 0) {
      if (this._rafId || this._tmId) return;
      if (explicitDelay > 0 || document.hidden) {
        this._tmId = setTimeout(() => { this._tmId = 0; this._flush(); }, Math.max(16, explicitDelay));
        return;
      }
      this._rafId = requestAnimationFrame(() => {
        this._rafId = 0;
        this._tmId = setTimeout(() => { this._tmId = 0; this._flush(); }, 0);
      });
    },
    _flush() {
      if (!this._tasks.size) return;
      const now = Date.now();
      const throttleMs = this.getDynamicThrottleMs();
      const elapsed = now - this._lastFlushAt;
      let hasUrgent = false;
      this._tasks.forEach(t => { if (t.urgent) hasUrgent = true; });
      if (!hasUrgent && elapsed < throttleMs) {
        this._arm(Math.max(40, throttleMs - elapsed));
        return;
      }
      const due = [];
      let nextPendingAt = Infinity;
      for (const [id, task] of this._tasks.entries()) {
        if (task.urgent || now >= task.readyAt) { due.push([id, task]); this._tasks.delete(id); }
        else if (task.readyAt < nextPendingAt) nextPendingAt = task.readyAt;
      }
      if (!due.length) {
        if (nextPendingAt < Infinity) this._arm(Math.max(24, nextPendingAt - now));
        return;
      }
      this._lastFlushAt = now;
      for (const [id, task] of due) safeRun('sched:' + id, task.fn);
      if (this._tasks.size) this._arm(Math.max(40, nextPendingAt < Infinity ? (nextPendingAt - Date.now()) : throttleMs));
    }
  };

  // ==================== 2. BA NHÓM FONT ĐẦY ĐỦ (GRIMOIRE + CELESTIAL POST) ====================
  const FONTS = {
    body: [
      { id: 'be-vietnam', name: 'Be Vietnam Pro', kind: 'sans', q: 'Be+Vietnam+Pro:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, sans-serif" },
      { id: 'quicksand', name: 'Quicksand', kind: 'sans · tròn mềm', q: 'Quicksand:wght@400;500;600;700', stack: "'Quicksand', 'Be Vietnam Pro', sans-serif" },
      { id: 'nunito', name: 'Nunito', kind: 'sans · mềm', q: 'Nunito:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Nunito', 'Be Vietnam Pro', sans-serif" },
      { id: 'inter', name: 'Inter', kind: 'sans · gọn', q: 'Inter:wght@400;600;700', stack: "'Inter', 'Be Vietnam Pro', sans-serif" },
      { id: 'lora', name: 'Lora', kind: 'serif · tiểu thuyết', q: 'Lora:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Lora', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'merriweather', name: 'Merriweather', kind: 'serif · dễ đọc', q: 'Merriweather:ital,wght@0,400;0,700;1,400;1,700', stack: "'Merriweather', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'noto-serif', name: 'Noto Serif', kind: 'serif · trang nhã', q: 'Noto+Serif:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Noto Serif', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'mulish', name: 'Mulish', kind: 'sans · thanh gọn', q: 'Mulish:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Mulish', 'Be Vietnam Pro', sans-serif" },
      { id: 'lexend', name: 'Lexend', kind: 'sans · dễ đọc', q: 'Lexend:wght@400;600;700', stack: "'Lexend', 'Be Vietnam Pro', sans-serif" },
      { id: 'literata', name: 'Literata', kind: 'serif · sách điện tử', q: 'Literata:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Literata', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'crimson', name: 'Crimson Pro', kind: 'serif · tiểu thuyết', q: 'Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Crimson Pro', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'source-serif-4', name: 'Source Serif 4', kind: 'serif · báo chí', q: 'Source+Serif+4:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Source Serif 4', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'open-sans', name: 'Open Sans', kind: 'sans · quen mắt', q: 'Open+Sans:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Open Sans', 'Be Vietnam Pro', sans-serif" },
      { id: 'montserrat', name: 'Montserrat', kind: 'sans · rộng hiện đại', q: 'Montserrat:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Montserrat', 'Be Vietnam Pro', sans-serif" },
      { id: 'playpen', name: 'Playpen Sans', kind: 'viết tay · tròn', q: 'Playpen+Sans:wght@400;500;600;700', stack: "'Playpen Sans', 'Be Vietnam Pro', cursive" },
      { id: 'spectral-b', name: 'Spectral', kind: 'serif · cổ trang', q: 'Spectral:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Spectral', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'patrick', name: 'Patrick Hand', kind: 'viết tay · gọn', q: 'Patrick+Hand', stack: "'Patrick Hand', 'Be Vietnam Pro', cursive" },
      { id: 'patrick-hand', name: 'Patrick Hand (Manga)', kind: 'viết tay · manga', q: 'Patrick+Hand', stack: "'Patrick Hand', 'Be Vietnam Pro', cursive" },
      { id: 'mali', name: 'Mali', kind: 'viết tay · dễ thương', q: 'Mali:ital,wght@0,500;0,700;1,500', stack: "'Mali', 'Be Vietnam Pro', cursive" },
      { id: 'comfortaa', name: 'Comfortaa', kind: 'sans · tròn cute', q: 'Comfortaa:wght@500;600;700', stack: "'Comfortaa', 'Be Vietnam Pro', sans-serif" },
      { id: 'eb-garamond', name: 'EB Garamond', kind: 'serif · cổ điển', q: 'EB+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'EB Garamond', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'noto-sans', name: 'Noto Sans', kind: 'sans · trung tính', q: 'Noto+Sans:ital,wght@0,400;0,600;0,700;1,400;1,600', stack: "'Noto Sans', 'Be Vietnam Pro', sans-serif" },
      { id: 'chakra', name: 'Chakra Petch', kind: 'sci-fi · góc cạnh', q: 'Chakra+Petch:ital,wght@0,400;0,600;0,700;1,400', stack: "'Chakra Petch', 'Be Vietnam Pro', sans-serif" }
    ],
    head: [
      { id: 'playfair', name: 'Playfair Display', kind: 'serif · cổ điển', q: 'Playfair+Display:wght@500;600;700', stack: "'Playfair Display', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'cormorant', name: 'Cormorant Garamond', kind: 'serif · thanh lịch', q: 'Cormorant+Garamond:wght@500;600;700', stack: "'Cormorant Garamond', 'Playfair Display', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'fraunces', name: 'Fraunces', kind: 'serif · mềm cổ điển', q: 'Fraunces:wght@500;600;700', stack: "'Fraunces', 'Playfair Display', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'noto-display', name: 'Noto Serif Display', kind: 'serif · tương phản cao', q: 'Noto+Serif+Display:wght@500;600;700', stack: "'Noto Serif Display', 'Playfair Display', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'quicksand-h', name: 'Quicksand', kind: 'sans · tròn mềm', q: 'Quicksand:wght@500;600;700', stack: "'Quicksand', 'Be Vietnam Pro', sans-serif" },
      { id: 'comfortaa-h', name: 'Comfortaa', kind: 'sans · tròn cute', q: 'Comfortaa:wght@600;700', stack: "'Comfortaa', 'Be Vietnam Pro', sans-serif" },
      { id: 'baloo', name: 'Baloo 2', kind: 'sans · bông bồng', q: 'Baloo+2:wght@500;600;700', stack: "'Baloo 2', 'Be Vietnam Pro', sans-serif" },
      { id: 'spectral', name: 'Spectral', kind: 'serif · tinh tế', q: 'Spectral:wght@500;600;700', stack: "'Spectral', 'Playfair Display', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'vollkorn', name: 'Vollkorn', kind: 'serif · đậm ấm', q: 'Vollkorn:wght@500;600;700', stack: "'Vollkorn', 'Playfair Display', 'Be Vietnam Pro', Georgia, serif" },
      { id: 'josefin', name: 'Josefin Sans', kind: 'sans · hình học thanh', q: 'Josefin+Sans:wght@500;600;700', stack: "'Josefin Sans', 'Be Vietnam Pro', sans-serif" },
      { id: 'dancing', name: 'Dancing Script', kind: 'script · bay bướm', q: 'Dancing+Script:wght@500;600;700', stack: "'Dancing Script', 'Playfair Display', 'Be Vietnam Pro', cursive" },
      { id: 'pacifico', name: 'Pacifico', kind: 'script · dày mềm', q: 'Pacifico', stack: "'Pacifico', 'Be Vietnam Pro', cursive" },
      { id: 'oswald', name: 'Oswald', kind: 'sans · cao hẹp', q: 'Oswald:wght@500;600;700', stack: "'Oswald', 'Be Vietnam Pro', sans-serif" },
      { id: 'unbounded', name: 'Unbounded', kind: 'display · rộng', q: 'Unbounded:wght@500;600;700', stack: "'Unbounded', 'Be Vietnam Pro', sans-serif" },
      { id: 'lobster', name: 'Lobster', kind: 'script · retro', q: 'Lobster', stack: "'Lobster', 'Be Vietnam Pro', cursive" },
      { id: 'noto-serif-h', name: 'Noto Serif', kind: 'serif · trang nhã', q: 'Noto+Serif:wght@600;700', stack: "'Noto Serif', Georgia, serif" },
      { id: 'montserrat-h', name: 'Montserrat', kind: 'sans · hiện đại', q: 'Montserrat:wght@600;700', stack: "'Montserrat', 'Be Vietnam Pro', sans-serif" },
      { id: 'chakra-h', name: 'Chakra Petch', kind: 'sci-fi · vuông', q: 'Chakra+Petch:wght@600;700', stack: "'Chakra Petch', 'Be Vietnam Pro', sans-serif" }
    ],
    code: [
      { id: 'space-mono', name: 'Space Mono', kind: 'mono · mặc định', q: 'Space+Mono:wght@400;700', stack: "'Space Mono', ui-monospace, SFMono-Regular, Menlo, monospace" },
      { id: 'jetbrains', name: 'JetBrains Mono', kind: 'mono · code', q: 'JetBrains+Mono:wght@400;600;700', stack: "'JetBrains Mono', 'Space Mono', ui-monospace, Menlo, monospace" },
      { id: 'ibm-plex', name: 'IBM Plex Mono', kind: 'mono · sắc nét', q: 'IBM+Plex+Mono:wght@400;600', stack: "'IBM Plex Mono', 'Space Mono', ui-monospace, Menlo, monospace" },
      { id: 'roboto-mono', name: 'Roboto Mono', kind: 'mono · gọn', q: 'Roboto+Mono:wght@400;600;700', stack: "'Roboto Mono', 'Space Mono', ui-monospace, Menlo, monospace" },
      { id: 'inconsolata', name: 'Inconsolata', kind: 'gọn nhẹ', q: 'Inconsolata:wght@400;600;700', stack: "'Inconsolata', 'Space Mono', ui-monospace, Menlo, monospace" },
      { id: 'redhat-mono', name: 'Red Hat Mono', kind: 'hiện đại', q: 'Red+Hat+Mono:wght@400;600;700', stack: "'Red Hat Mono', 'Space Mono', ui-monospace, Menlo, monospace" },
      { id: 'noto-sans-mono', name: 'Noto Sans Mono', kind: 'đều nét', q: 'Noto+Sans+Mono:wght@400;600;700', stack: "'Noto Sans Mono', 'Space Mono', ui-monospace, Menlo, monospace" },
      { id: 'cousine', name: 'Cousine', kind: 'kiểu máy chữ', q: 'Cousine:wght@400;700', stack: "'Cousine', 'Space Mono', ui-monospace, Menlo, monospace" },
      { id: 'quicksand-c', name: 'Quicksand', kind: 'sans · tròn mềm', q: 'Quicksand:wght@500;600;700', stack: "'Quicksand', 'Be Vietnam Pro', sans-serif" },
      { id: 'montserrat-c', name: 'Montserrat', kind: 'sans · hiện đại', q: 'Montserrat:wght@500;600', stack: "'Montserrat', 'Be Vietnam Pro', sans-serif" }
    ]
  };
  const LEGACY_VI_FONT_MAP = {
    georgia: 'noto-serif', vt323: 'chakra',
    prata: 'playfair', fredoka: 'baloo',
    'fira-code': 'jetbrains', 'source-code': 'ibm-plex', 'ubuntu-mono': 'noto-sans-mono',
    'dm-mono': 'ibm-plex', 'courier-prime': 'cousine', 'overpass-mono': 'roboto-mono',
    victor: 'jetbrains', fragment: 'space-mono', 'vt323-c': 'space-mono'
  };
  const sanitizeFontId = (type, id) => {
    const mapped = LEGACY_VI_FONT_MAP[id] || id;
    return FONTS[type].some(f => f.id === mapped) ? mapped : FONTS[type][0].id;
  };
  const getFontObj = (type, id) => FONTS[type].find(f => f.id === sanitizeFontId(type, id)) || FONTS[type][0];

  // ==================== 3. 8 COMBO MÀU CHỮ & GIAO DIỆN ====================
  const THEMES = [
    {
      id: 'monotone-bw', group: '🖤 Monotone · Tối Giản',
      name: '🖤 Monotone B&W (Đen Trắng Tương Phản)',
      defFont: 'inter', defHead: 'montserrat-h', defCode: 'ibm-plex',
      ph: 'Viết tiếp trang truyện đen trắng của bạn... ✦',
      colors: {
        p: '#D4D4D8', c: '#111114', s: '#1C1C21', b: '#09090B', a: '#FAFAFA',
        tx: '#F4F4F5', bd: '#FFFFFF', cd: '#E4E4E7', qt: '#D4D4D8', em: '#A1A1AA', md: '#E4E4E7'
      }
    },
    {
      id: 'gothic-astral', group: '🕯️ Gothic · Chiêm Tinh',
      name: '🌙 Gothic Astral (Đêm Trăng & Vàng Cổ)',
      defFont: 'lora', defHead: 'playfair', defCode: 'space-mono',
      ph: 'Khắc tiếp chương truyện dưới ánh trăng cổ... 🌙',
      colors: {
        p: '#8B7EC8', c: '#151424', s: '#221F38', b: '#090918', a: '#E2C275',
        tx: '#F2EFFA', bd: '#B8C4FF', cd: '#6EE7B7', qt: '#F9B4CE', em: '#F3D689', md: '#E2C275'
      }
    },
    {
      id: 'imperial-violet', group: '🔮 Tối · Tím Hoàng Gia',
      name: '🔮 Imperial Violet & Moon Pearl (Tím Đêm)',
      defFont: 'eb-garamond', defHead: 'cormorant', defCode: 'space-mono',
      ph: 'Viết tiếp thiên truyện dưới màn đêm tím... 🔮',
      colors: {
        p: '#9C8CB9', c: '#2A123F', s: '#4B1F6F', b: '#180A26', a: '#C6B6DD',
        tx: '#F1EDF7', bd: '#E7C6FF', cd: '#C6B6DD', qt: '#FFD6FF', em: '#B9C0FF', md: '#9C8CB9'
      }
    },
    {
      id: 'sapphire-royal', group: '👑 Tối · Xanh Hoàng Gia & Vàng',
      name: '👑 Sapphire & Quicksand Gold (Xanh Đêm Vàng Cát)',
      defFont: 'spectral-b', defHead: 'noto-display', defCode: 'ibm-plex',
      ph: 'Ghi tiếp trang sử hoàng gia ánh vàng... 👑',
      colors: {
        p: '#E0C58F', c: '#112250', s: '#3C5070', b: '#0A1533', a: '#E0C58F',
        tx: '#F5F0E9', bd: '#E0C58F', cd: '#A8C6E7', qt: '#F6E0B6', em: '#D9CBC2', md: '#E0C58F'
      }
    },
    {
      id: 'black-diamond', group: '💎 Tối · Sang Trọng',
      name: '💎 Black Diamond & Electrum (Đen Xanh Vàng)',
      defFont: 'montserrat', defHead: 'josefin', defCode: 'jetbrains',
      ph: 'Viết tiếp chương truyện huyền bí... 💎',
      colors: {
        p: '#89A6B8', c: '#171719', s: '#364958', b: '#0D0E10', a: '#E7CB9C',
        tx: '#E8FDFF', bd: '#E7CB9C', cd: '#89A6B8', qt: '#F6E0B6', em: '#C9B39E', md: '#E7CB9C'
      }
    },
    {
      id: 'candid-blue-dark', group: '🌌 Tối · Xanh Băng',
      name: '🌌 Deep Sea & Candid Blue (Xanh Thẫm Băng)',
      defFont: 'mulish', defHead: 'josefin', defCode: 'roboto-mono',
      ph: 'Thả dòng tự sự vào biển đêm sâu thẳm... 🌌',
      colors: {
        p: '#70C6E2', c: '#19252E', s: '#2A3A47', b: '#0F181F', a: '#70C6E2',
        tx: '#D3DEE4', bd: '#70C6E2', cd: '#A8E6F7', qt: '#B9C0FF', em: '#ADAFBA', md: '#70C6E2'
      }
    },
    {
      id: 'dark-void-crimson', group: '🩸 Tối · Đỏ Trầm',
      name: '🩸 Dark Void & Falu Red (Đen Khói Đỏ Rượu)',
      defFont: 'crimson', defHead: 'vollkorn', defCode: 'cousine',
      ph: 'Viết tiếp chương truyện dưới ánh trăng đỏ... 🩸',
      colors: {
        p: '#C85A56', c: '#141616', s: '#3D3C38', b: '#0C0D0D', a: '#E06C68',
        tx: '#EFECEB', bd: '#F28B82', cd: '#D9CBC2', qt: '#F5B7B1', em: '#A49F9D', md: '#C85A56'
      }
    },
    {
      id: 'espresso-almond', group: '☕ Tối · Cà Phê Kem',
      name: '☕ Dark Coffee & Almond Cream (Nâu Đêm Kem)',
      defFont: 'merriweather', defHead: 'fraunces', defCode: 'cousine',
      ph: 'Nhâm nhi tách cà phê và viết tiếp trang truyện... ☕',
      colors: {
        p: '#F1DABF', c: '#23170F', s: '#362417', b: '#110B07', a: '#F1DABF',
        tx: '#FFFBFF', bd: '#F1DABF', cd: '#D9C2A8', qt: '#F6E0B6', em: '#C2B0A8', md: '#F1DABF'
      }
    },
    {
      id: 'purple-slate', group: '🍇 Tối · Tím Khói',
      name: '🍇 Midnight Purple Slate (Tím Đêm Khói Bạc)',
      defFont: 'nunito', defHead: 'spectral', defCode: 'noto-sans-mono',
      ph: 'Ghi tiếp những dòng suy tư đêm muộn... 🍇',
      colors: {
        p: '#8A7AD1', c: '#1E202C', s: '#31323E', b: '#14151E', a: '#BFC0D1',
        tx: '#ECECF5', bd: '#C8B6FF', cd: '#BFC0D1', qt: '#E7C6FF', em: '#A7A9C4', md: '#8A7AD1'
      }
    },
    {
      id: 'midnight-french', group: '🌠 Tối · Tím Đêm & Xanh Pháp',
      name: '🌠 Midnight Violet & French Blue (Tím Rượu Xanh)',
      defFont: 'lora', defHead: 'cormorant', defCode: 'space-mono',
      ph: 'Viết tiếp khúc dạ khúc giữa màn đêm... 🌠',
      colors: {
        p: '#A6BCC9', c: '#241022', s: '#3D1534', b: '#150814', a: '#F6E0B6',
        tx: '#FFF4EB', bd: '#F6E0B6', cd: '#A6BCC9', qt: '#F5C2D1', em: '#B8C4FF', md: '#F6E0B6'
      }
    },
    {
      id: 'orchid-dream', group: '🫧 Pastel · Mơ Màng',
      name: '🫧 Pale Orchid & Lavender Blue (Tím Hồng Pastel)',
      defFont: 'quicksand', defHead: 'dancing', defCode: 'quicksand-c',
      ph: 'Viết tiếp giấc mơ hoa lan tím dịu dàng... 🫧',
      colors: {
        p: '#C8B6FF', c: '#181426', s: '#26203B', b: '#0E0B1A', a: '#FFD6FF',
        tx: '#F6F2FF', bd: '#FFD6FF', cd: '#BBCFFF', qt: '#E7C6FF', em: '#B9C0FF', md: '#C8B6FF'
      }
    },
    {
      id: 'buttercup-sky', group: '🌼 Pastel · Nắng & Mây',
      name: '🌼 Buttercup Sky & Dewy Blue (Vàng Nắng Xanh Mây)',
      defFont: 'mali', defHead: 'pacifico', defCode: 'quicksand-c',
      ph: 'Ghi tiếp câu chuyện dưới nắng mai và mây trắng... 🌼',
      colors: {
        p: '#7FA8D6', c: '#161D29', s: '#222D3F', b: '#0E131C', a: '#FFE08A',
        tx: '#FFF7D6', bd: '#FFE08A', cd: '#A8C6E7', qt: '#FFF2B2', em: '#C7DCF2', md: '#FFE08A'
      }
    },
    {
      id: 'back-in-black-heather', group: '🥀 Tối · Hoa Thạch Thảo',
      name: '🥀 Back In Black & Mountain Heather',
      defFont: 'eb-garamond', defHead: 'playfair', defCode: 'cousine',
      ph: 'Viết tiếp trang nhật ký hoa thạch thảo... 🥀',
      colors: {
        p: '#C1A0AC', c: '#16131F', s: '#262030', b: '#0D0B12', a: '#F0D9E4',
        tx: '#F5EDF1', bd: '#F0D9E4', cd: '#C1A0AC', qt: '#F5C2D1', em: '#D6B8C4', md: '#F0D9E4'
      }
    },
    {
      id: 'neon-cyber-night', group: '⚡ Neon · Đọc Đêm',
      name: '💠 Cyber Neon (Xanh Ngọc & Hồng Tím)',
      defFont: 'chakra', defHead: 'unbounded', defCode: 'jetbrains',
      ph: 'Nhập dòng kịch bản vào đêm Neon... 💠',
      colors: {
        p: '#22D3EE', c: '#0D1324', s: '#162038', b: '#060913', a: '#F472B6',
        tx: '#F1F5F9', bd: '#38BDF8', cd: '#34D399', qt: '#F472B6', em: '#FDE047', md: '#22D3EE'
      }
    },
    {
      id: 'mauve-duck-egg', group: '🌿 Dịu · Tự Đổi Theo Màn Hình',
      name: '🪻 Mauve Dust & Duck Egg (Cổ Điển Dịu)',
      defFont: 'literata', defHead: 'fraunces', defCode: 'ibm-plex',
      ph: 'Viết tiếp trang truyện cổ điển dịu dàng... 🪻',
      colors: {
        p: '#CB96BA', c: '#F4F6F4', s: '#E5EDE9', b: '#DCE5E0', a: '#77A39A',
        tx: '#2C3533', bd: '#8C4F79', cd: '#3B6E64', qt: '#A6548A', em: '#5C6396', md: '#77A39A'
      }
    },
    {
      id: 'aquadulce-forest', group: '🍃 Dịu · Tự Đổi Theo Màn Hình',
      name: '🌿 Aquadulce & Winter Mist (Rừng Xuân)',
      defFont: 'lexend', defHead: 'vollkorn', defCode: 'inconsolata',
      ph: 'Ghi tiếp hành trình giữa khu rừng xuân... 🌿',
      colors: {
        p: '#6C9B76', c: '#F6FAF7', s: '#E5F2E8', b: '#DAEBE0', a: '#657E47',
        tx: '#223326', bd: '#456B4E', cd: '#5A7538', qt: '#2E7D6B', em: '#6E8538', md: '#6C9B76'
      }
    },
    {
      id: 'grimoire-parchment', group: '📜 Sổ Tay Giấy Kem',
      name: '📖 Grimoire Parchment (Giấy Kem & Mực Nâu)',
      defFont: 'lora', defHead: 'playfair', defCode: 'space-mono',
      ph: 'Đặt bút viết tiếp trang sổ tay giấy kem... 📖',
      colors: {
        p: '#A88256', c: '#FAF3E4', s: '#F2E5CB', b: '#E8D9BC', a: '#8F5B3C',
        tx: '#2B2118', bd: '#7C3F23', cd: '#2D6A5E', qt: '#9E3A5A', em: '#8A5A1E', md: '#A88256'
      }
    },
    {
      id: 'custom', group: '🎨 Tự Chọn',
      name: '🎨 Bảng Màu Riêng Của Bạn',
      defFont: 'lora', defHead: 'playfair', defCode: 'quicksand-c',
      ph: 'Viết tiếp trang truyện của bạn tại đây... ✦',
      get colors() { return CFG.custom; }
    }
  ];

  // ==================== 4. NỀN MẶC ĐỊNH & HỌA TIẾT ====================
  const PRESET_BGS = {
    none: { name: '🎨 Theo họa tiết nền dưới', img: '' },
    night_moon: {
      name: '🌙 Đêm Trăng & Mây Tím Pixel',
      img: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 180 320' preserveAspectRatio='xMidYMid slice' shape-rendering='crispEdges'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%23070716'/%3E%3Cstop offset='0.6' stop-color='%23131233'/%3E%3Cstop offset='1' stop-color='%231b1842'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='180' height='320' fill='url(%23g)'/%3E%3Ccircle cx='118' cy='62' r='22' fill='%238cb4ff' opacity='0.14'/%3E%3Ccircle cx='118' cy='62' r='15' fill='%23c4deff' opacity='0.22'/%3E%3Cpath d='M114,50 h8 v2 h4 v2 h2 v4 h2 v8 h-2 v4 h-2 v2 h-4 v2 h-8 v-2 h-4 v-2 h-2 v-4 h-2 v-8 h2 v-4 h2 v-2 h4 z' fill='%23e8f1ff'/%3E%3Cpath d='M119,52 h5 v2 h3 v3 h2 v7 h-2 v3 h-3 v2 h-5 v-2 h-2 v-3 h-2 v-7 h2 v-3 h2 z' fill='%230c0d24'/%3E%3Cg fill='%23ffffff'%3E%3Crect x='22' y='24' width='2' height='2'/%3E%3Crect x='64' y='18' width='2' height='2'/%3E%3Crect x='152' y='28' width='2' height='2'/%3E%3Crect x='40' y='88' width='2' height='2'/%3E%3Crect x='145' y='110' width='2' height='2'/%3E%3Crect x='28' y='175' width='2' height='2'/%3E%3Crect x='95' y='198' width='2' height='2'/%3E%3Crect x='158' y='225' width='2' height='2'/%3E%3C/g%3E%3Cg fill='%23d8e8ff'%3E%3Cpath d='M82,66 h2 v6 h-2 z M80,68 h6 v2 h-6 z'/%3E%3Cpath d='M132,50 h2 v6 h-2 z M130,52 h6 v2 h-6 z' opacity='0.7'/%3E%3Cpath d='M104,212 h2 v6 h-2 z M102,214 h6 v2 h-6 z' opacity='0.6'/%3E%3Cpath d='M68,248 h2 v6 h-2 z M66,250 h6 v2 h-6 z' fill='%2399f6e4'/%3E%3C/g%3E%3Cg fill='%233b2d63' opacity='0.88'%3E%3Cpath d='M0,98 h22 v4 h14 v4 h16 v4 h10 v6 h-62 z'/%3E%3Cpath d='M126,130 h24 v-4 h30 v22 h-64 v-6 h10 v-6 h10 z'/%3E%3Cpath d='M18,176 h14 v-4 h16 v-4 h12 v4 h12 v4 h10 v6 h-68 v-4 h4 z'/%3E%3Cpath d='M130,224 h26 v-4 h24 v10 h-54 z'/%3E%3C/g%3E%3Cpath d='M0,260 h26 v4 h18 v4 h24 v6 h22 v6 h24 v6 h28 v6 h38 v28 h-180 z' fill='%230c0b21'/%3E%3Cpath d='M0,254 h18 v6 h18 v6 h26 v8 h28 v8 h24 v8 h26 v6 h40 v24 h-180 z' fill='%23060612'/%3E%3C/svg%3E")`
    },
    blue_clouds: {
      name: '☁️ Trời Mây Xanh & Trăng Pixel',
      img: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 180 320' preserveAspectRatio='xMidYMid slice' shape-rendering='crispEdges'%3E%3Cdefs%3E%3ClinearGradient id='s' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%233d5394'/%3E%3Cstop offset='0.35' stop-color='%235d7cc2'/%3E%3Cstop offset='0.68' stop-color='%239bc5e8'/%3E%3Cstop offset='0.92' stop-color='%23d4effa'/%3E%3Cstop offset='1' stop-color='%23d4effa'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='180' height='320' fill='url(%23s)'/%3E%3Cpath d='M132,36 h8 v2 h4 v4 h2 v8 h-2 v4 h-4 v2 h-8 v-2 h4 v-2 h2 v-4 h2 v-6 h-2 v-4 h-2 v-2 h-4 z' fill='%23dff4ff'/%3E%3Cg fill='%23ffffff'%3E%3Crect x='66' y='10' width='2' height='4'/%3E%3Crect x='65' y='11' width='4' height='2'/%3E%3Crect x='106' y='28' width='2' height='4'/%3E%3Crect x='105' y='29' width='4' height='2'/%3E%3Crect x='36' y='18' width='2' height='2' fill='%23fef3c7'/%3E%3Crect x='84' y='92' width='2' height='2' fill='%23fef3c7'/%3E%3Crect x='148' y='78' width='2' height='4'/%3E%3Crect x='147' y='79' width='4' height='2'/%3E%3C/g%3E%3Cg fill='%23d9f3ff'%3E%3Cpath d='M0,34 h26 v4 h16 v6 h18 v6 h24 v6 h18 v6 h-102 z'/%3E%3Cpath d='M0,104 h24 v4 h18 v6 h20 v6 h16 v6 h-78 z'/%3E%3Cpath d='M180,114 h-22 v4 h-16 v6 h-22 v8 h-22 v8 h-16 v6 h98 z'/%3E%3Cpath d='M0,174 h18 v4 h20 v6 h24 v6 h-62 z'/%3E%3Cpath d='M98,216 h16 v-4 h16 v4 h10 v6 h-44 z'/%3E%3C/g%3E%3Cg fill='%23a6d5f2' opacity='0.65'%3E%3Crect x='0' y='56' width='96' height='6'/%3E%3Crect x='84' y='140' width='96' height='6'/%3E%3Crect x='0' y='124' width='76' height='6'/%3E%3C/g%3E%3Cpath d='M0,290 h8 v-4 h6 v6 h8 v-2 h10 v4 h14 v-4 h12 v4 h24 v-2 h18 v2 h22 v-4 h16 v-4 h14 v-6 h12 v-4 h16 v42 h-180 z' fill='%234c3a78'/%3E%3Cpath d='M0,298 h14 v-4 h12 v6 h16 v4 h24 v2 h28 v-4 h24 v-4 h24 v-6 h18 v-4 h20 v32 h-180 z' fill='%23281d4a'/%3E%3C/svg%3E")`
    },
    pastel_grid: {
      name: '🌸 Lưới Hoàng Hôn Pastel Y2K',
      img: `linear-gradient(rgba(120, 90, 145, 0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(120, 90, 145, 0.22) 1px, transparent 1px), linear-gradient(180deg, #F39AA7 0%, #F8BEB3 26%, #F3D9CE 48%, #C7C9DA 68%, #8BAFD6 88%, #779EC9 100%)`
    },
    parchment_scroll: {
      name: '📜 Giấy Cổ Điển Grimoire',
      img: `radial-gradient(circle at 20% 20%, rgba(255,250,235,0.45), transparent 60%), radial-gradient(circle at 80% 80%, rgba(168,130,86,0.22), transparent 60%), repeating-linear-gradient(0deg, rgba(140,104,64,0.05) 0 1px, transparent 1px 28px), linear-gradient(180deg, #F4E9D2 0%, #EAD9B9 55%, #DFCA9F 100%)`
    },
    astral_chart: {
      name: '✦ Bản Đồ Chòm Sao Chiêm Tinh',
      img: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240' shape-rendering='crispEdges'%3E%3Crect width='240' height='240' fill='%230a0b1a'/%3E%3Ccircle cx='120' cy='120' r='82' fill='none' stroke='%23e2c275' stroke-width='0.7' opacity='0.22' stroke-dasharray='3 4'/%3E%3Ccircle cx='120' cy='120' r='52' fill='none' stroke='%23a5b4fc' stroke-width='0.6' opacity='0.18'/%3E%3Cpath d='M32,48 L78,76 L118,42 L166,84 L206,54 M44,186 L92,158 L148,182 L198,144' fill='none' stroke='%23e2c275' stroke-width='0.7' opacity='0.22'/%3E%3Cg fill='%23f5df9c' opacity='0.65'%3E%3Crect x='31' y='47' width='3' height='3'/%3E%3Crect x='77' y='75' width='3' height='3'/%3E%3Crect x='117' y='41' width='3' height='3'/%3E%3Crect x='165' y='83' width='3' height='3'/%3E%3Crect x='205' y='53' width='3' height='3'/%3E%3Crect x='43' y='185' width='3' height='3'/%3E%3Crect x='91' y='157' width='3' height='3'/%3E%3Crect x='147' y='181' width='3' height='3'/%3E%3Crect x='197' y='143' width='3' height='3'/%3E%3C/g%3E%3C/svg%3E")`
    }
  };

  const BG_PATTERNS = {
    plain: '⬛ Nền Trơn Dịu Mắt',
    grid: '📐 Lưới Kỹ Thuật Mảnh',
    lined: '📝 Dòng Kẻ Sổ Tay',
    dots: '⠿ Chấm Bi Pixel'
  };

  // ==================== 4B. BỘ GIAO DIỆN CAT STUDIO & Y2K OLD TECH (TÍCH HỢP) ====================
  const CAT_THEMES = {
    y2k: {
      id: 'y2k', label: '💻 Y2K',
      defFont: 'chakra', defHead: 'chakra-h', defCodeFont: 'jetbrains', defBg: 'y2k', defBq: 'y2k', defCode: 'y2k', defArt: 'pixel', defFx: 'starfall',
      uTag: '★ PRETTY.EXE ── ( ^ 3 ^ )✧  [─][✕]', mTag: '♥♥♥ CHAT.EXE ── ( ≧ u ≦ ) ★  [─][□][✕]', uKao: '[ ( ✧ ω ✧ ) PLAYER_1 // 03:40 ]', foot: "[ ( ' ω ' ) SPARKLE // 03:40 ]", runText: '★ Gửi',
      ph: 'Nhập tin nhắn vào cửa sổ CHAT.EXE... ★',
      dark:  { bg: '#09090b', panel: '#121215', panel2: '#27272a', text: '#f4f4f5', a1: '#e4e4e7', a2: '#60a5fa', q: '#7dd3fc', it: '#fef08a', bq: '#f9a8d4', bold: '#93c5fd' },
      light: { bg: '#e6edf5', panel: '#ffffff', panel2: '#dbeafe', text: '#111827', a1: '#1e293b', a2: '#5c82a6', q: '#10346b', it: '#3b76ad', bq: '#be185d', bold: '#1e3a8a' }
    },
    pico: {
      id: 'pico', label: '☂️ Pico',
      defFont: 'chakra', defHead: 'chakra-h', defCodeFont: 'jetbrains', defBg: 'pico', defBq: 'y2k', defCode: 'y2k', defArt: 'pixel', defFx: 'paw',
      uTag: '( ✧ ∇ ✧ )╯ PLAYER 1 ★', mTag: 'PicoChat ☂ ヽ( ˘ ▽ ˘ )ノ', uKao: "☂ ( * ´ ᴗ ' ) // PICO_USER", foot: '( ✧ ω ✧ ) ☕', runText: '☂ Gửi',
      ph: 'Viết lời nhắn vào phòng PicoChat ☂...',
      dark:  { bg: '#0b0f17', panel: '#141d2b', panel2: '#2c4259', text: '#e2e8f0', a1: '#7aa2c4', a2: '#4b6b88', q: '#38bdf8', it: '#93c5fd', bq: '#f472b6', bold: '#38bdf8' },
      light: { bg: '#e6edf5', panel: '#ffffff', panel2: '#dbeafe', text: '#1e293b', a1: '#1e293b', a2: '#4b6b88', q: '#164082', it: '#528ab8', bq: '#be185d', bold: '#164082' }
    },
    lolita: {
      id: 'lolita', label: '🎀 Lolita',
      defFont: 'chakra', defHead: 'comfortaa-h', defCodeFont: 'quicksand-c', defBg: 'lolita', defBq: 'lolita', defCode: 'lolita', defArt: 'pixel', defFx: 'spring',
      uTag: '🩹 PRETTY_USER ★ ── X X X', mTag: '🎀 LOLITA_BOT ── ✦ ── 🎀', uKao: '── X X X ────── 🧷 ──', foot: '︶︶︶ 🎀 ︶︶︶ 🍰 ︶︶︶', runText: '🎀 Gửi',
      ph: 'Ghi chú vào sổ lò xo Juminocore... 🎀',
      dark:  { bg: '#120914', panel: '#1f1326', panel2: '#342042', text: '#fdf2f8', a1: '#f9a8d4', a2: '#c084fc', q: '#2dd4bf', it: '#fde047', bq: '#ff4d8d', bold: '#ff4d8d' },
      light: { bg: '#fff5f8', panel: '#ffffff', panel2: '#fce7f3', text: '#261229', a1: '#ec4899', a2: '#a855f7', q: '#0f766e', it: '#b45309', bq: '#be185d', bold: '#be185d' }
    },
    dreamy: {
      id: 'dreamy', label: '☁️ Dreamy',
      defFont: 'quicksand', defHead: 'quicksand-h', defCodeFont: 'quicksand-c', defBg: 'dreamy', defBq: 'dreamy', defCode: 'dreamy', defArt: 'vector', defFx: 'meteor',
      uTag: '🌙 KITTY_USER ── 🐱☁️ ✦', mTag: '🌙 BUNNY_BOT ── 🐰🐰 🎀', uKao: '☁️ 12:00 PM ── ✿', foot: '────── ✦ 🐰 ✦ ──────', runText: '☁️ Gửi',
      ph: 'Thì thầm giấc mơ lên đám mây nhỏ... ☁️',
      dark:  { bg: '#161829', panel: '#241e38', panel2: '#31294a', text: '#ede9f5', a1: '#d99bb8', a2: '#8eb2db', q: '#88d4cc', it: '#f5e1a4', bq: '#f7d1e0', bold: '#f0a8c8' },
      light: { bg: '#e0f2fe', panel: '#ffffff', panel2: '#f3e8ff', text: '#332640', a1: '#f472b6', a2: '#818cf8', q: '#0d9488', it: '#d97706', bq: '#db2777', bold: '#db2777' }
    },
    vampire: {
      id: 'vampire', label: '🦇 Vampire',
      defFont: 'chakra', defHead: 'playfair', defCodeFont: 'jetbrains', defBg: 'vampire', defBq: 'vampire', defCode: 'vampire', defArt: 'pixel', defFx: 'firefly',
      uTag: '🩸 BLOOD COVENANT ── 🗝️ [✕]', mTag: '🌹 ⟦ R ⟧ ── SANCTUARY OF ROSES ── 🥀', uKao: '🗡️ ── 🌹 ── 🗡️', foot: '🦇 ── ⚰️ THE END // 02:30 ── 🦇', runText: '🥀 Gửi',
      ph: 'Khắc lời thề lên cuộn giấy huyết nguyệt... 🥀',
      dark:  { bg: '#09090c', panel: '#100f14', panel2: '#1f0d13', text: '#f4f4f5', a1: '#d4af37', a2: '#991b1b', q: '#ff6b7b', it: '#fef08a', bq: '#ff6b7b', bold: '#d8b4fe' },
      light: { bg: '#e7e5e4', panel: '#fafaf9', panel2: '#f5ebe9', text: '#18181b', a1: '#991b1b', a2: '#b45309', q: '#991b1b', it: '#b45309', bq: '#991b1b', bold: '#6b21a8' }
    },
    ocean: {
      id: 'ocean', label: '🐋 Ocean',
      defFont: 'quicksand', defHead: 'quicksand-h', defCodeFont: 'quicksand-c', defBg: 'ocean', defBq: 'ocean', defCode: 'ocean', defArt: 'vector', defFx: 'bubble',
      uTagDark: '🐋 CELESTIAL WHALE ｡°✩ 🌟', uTagLight: '🐋 STARLIGHT WHALE ｡°✩ 🌟',
      mTagDark: '🪼 drifting in starlight ｡°🌙 🐋', mTagLight: '🪼 drifting in daydreams ｡°✩ 🐋',
      uKao: '🫧 ｡° 🐚 ( ˘ ᵕ ˘ ) ✩°｡', footDark: '🫧 ｡° 🌙 ( ˘ ᵕ ˘ ) deep sea ✩°｡', footLight: '🫧 ｡° 🐚 ( ˘ ᵕ ˘ ) coral reef ✩°｡', runText: '🐋 Gửi',
      ph: 'Thả lời nhắn trôi theo dòng hải lưu... 🐋',
      dark:  { bg: '#080d1a', panel: '#0f172a', panel2: '#1c1936', text: '#f1f5f9', a1: '#7dd3fc', a2: '#f9a8d4', q: '#7dd3fc', it: '#fef08a', bq: '#7dd3fc', bold: '#f9a8d4' },
      light: { bg: '#e0f2fe', panel: '#ffffff', panel2: '#fdf2f8', text: '#1e293b', a1: '#38bdf8', a2: '#f472b6', q: '#0369a1', it: '#7c3aed', bq: '#0369a1', bold: '#db2777' }
    },
    cotrang: {
      id: 'cotrang', label: '🪭 Cổ trang',
      defFont: 'spectral-b', defHead: 'spectral', defCodeFont: 'ibm-plex', defBg: 'cotrang', defBq: 'cotrang', defCode: 'cotrang', defArt: 'vector', defFx: 'autumn',
      uTagDark: '🏮 DẠ QUANG BÔI ── ✦', uTagLight: '🏮 CỐ NHÂN ĐỀ BÚT ── ✦',
      mTagDark: '🦋 ── ☁ XÍCH TÚ THOẠI BẢN ☁ ── 🦋', mTagLight: '❖ ── ☁ VÂN MỘNG THOẠI BẢN ☁ ── ❖',
      uKao: '回 ── ❀ ── 回', footDark: '回 ── ❀ Phong Hoa Tuyết Nguyệt ❀ ── 回', footLight: '回 ── ❀ Cẩm Tú Sơn Hà ❀ ── 回', runText: '🏮 Đề',
      ph: 'Đề bút viết tiếp thoại bản vân mộng... 🏮',
      dark:  { bg: '#0c0d0e', panel: '#161413', panel2: '#102a26', text: '#f7eed7', a1: '#e5b842', a2: '#38a393', q: '#fde047', it: '#6ee7b7', bq: '#fde047', bold: '#fca5a5' },
      light: { bg: '#fbf4e2', panel: '#fffdf7', panel2: '#eef7f5', text: '#2b1d14', a1: '#c89b3c', a2: '#1f6f61', q: '#a61c14', it: '#16695b', bq: '#a61c14', bold: '#8c1d18' }
    },
    cyberpunk: {
      id: 'cyberpunk', label: '🤖 Cyberpunk',
      defFont: 'chakra', defHead: 'chakra-h', defCodeFont: 'jetbrains', defBg: 'cyberpunk', defBq: 'cyberpunk', defCode: 'cyberpunk', defArt: 'pixel', defFx: 'rain',
      uTagDark: '★ NETRUNNER_ID // root@user:~#  [─][✕]', uTagLight: '★ NETRUNNER_USER // playing ◄ II ■ ►',
      mTagDark: '🐱 CAT_CYBER_Y2K.EXE // ● LIVE  [▲][✕]', mTagLight: 'ⓘ VIEWING: AI_STREAM ///////  ● ● ●',
      uKao: '////// SYS.STATUS: ONLINE ── ✦', footDark: '////// SYS.STATUS: ONLINE ── ✦ P2U STREAM ✦', footLight: '||||||| CYBER_Y2K_PROTOCOL ◊', runText: '⚡ Run',
      ph: 'Nhập lệnh vào luồng dữ liệu CYBER... ⚡',
      dark:  { bg: '#07060e', panel: '#0d0c18', panel2: '#1c0f2b', text: '#f1f5f9', a1: '#b877ff', a2: '#00f0ff', q: '#00f0ff', it: '#ff79c6', bq: '#fecdd3', bold: '#fcee0a' },
      light: { bg: '#e0e7ff', panel: '#ffffff', panel2: '#f5f3ff', text: '#1e1b4b', a1: '#6d28d9', a2: '#db2777', q: '#be123c', it: '#7e22ce', bq: '#be123c', bold: '#0369a1' }
    },
    manga: {
      id: 'manga', label: '💥 Manga',
      defFont: 'patrick-hand', defHead: 'chakra-h', defCodeFont: 'space-mono', defBg: 'manga', defBq: 'manga', defCode: 'manga', defArt: 'vector', defFx: 'star',
      uTag: 'L2 ▸ ORDER // ACTION', mTag: '△ ▸ PERSONA // SKILL', uKao: '─── ★ PHANTOM THIEVES ★ ───', foot: '─── 💥 TAKE YOUR HEART 💥 ───', runText: '💥 Gửi',
      ph: 'Viết lời thoại cho khung truyện tiếp theo... 💥',
      dark:  { bg: '#121215', panel: '#09090b', panel2: '#1f1f24', text: '#fafafa', a1: '#e11d48', a2: '#ffffff', q: '#38bdf8', it: '#facc15', bq: '#fb7185', bold: '#e11d48' },
      light: { bg: '#e4e4e7', panel: '#ffffff', panel2: '#f4f4f5', text: '#09090b', a1: '#e11d48', a2: '#18181b', q: '#0369a1', it: '#b45309', bq: '#be123c', bold: '#e11d48' }
    },
    simple: {
      id: 'simple', label: '✨ Simple',
      defFont: 'lora', defHead: 'playfair', defCodeFont: 'quicksand-c', defBg: 'solid', defBq: 'simple', defCode: 'simple', defArt: 'vector', defFx: 'star',
      uTag: '', mTag: '', uKao: '', foot: '', runText: '✦ Gửi',
      ph: 'Viết tiếp trang truyện của bạn tại đây... ✦',
      dark:  { bg: '#0d0e14', panel: '#151622', panel2: '#1c1d2c', text: '#f2effa', a1: '#e2c275', a2: '#8b7ec8', q: '#f9b4ce', it: '#f3d689', bq: '#e2c275', bold: '#b8c4ff' },
      light: { bg: '#f5f2eb', panel: '#fffdf8', panel2: '#f4eee0', text: '#241f2e', a1: '#a88256', a2: '#6b5b95', q: '#a63a66', it: '#9a6324', bq: '#a88256', bold: '#5b459e' }
    }
  };

  const CAT_PALETTES = {
    original:  { label: '🎨 Nguyên bản (Chuẩn theo Theme)' },
    luna_blue: { label: '💌 Baby Blue & Buttercream (Luna)',
      dark:  { bg: '#0E1A26', panel: '#152738', panel2: '#1B2D3E', text: '#D9E8F2', a1: '#7CC8EA', a2: '#F3E58B', q: '#8FD3F0', it: '#F0DE8A', bq: '#F58FAA', bold: '#8FD3F0' },
      light: { bg: '#F6F9FC', panel: '#FFFFFF', panel2: '#FFFDF0', text: '#33424D', a1: '#7CC8EA', a2: '#F3E58B', q: '#1A6691', it: '#7A5E12', bq: '#E0728F', bold: '#1A6691' } },
    luna_pink: { label: '🍓 Pastel Pink & Cream (Luna)',
      dark:  { bg: '#1D1920', panel: '#2A2330', panel2: '#352C3D', text: '#EBE0E9', a1: '#E5A3C0', a2: '#CDBAF2', q: '#F7B9D4', it: '#D6C5F7', bq: '#F28DB2', bold: '#F7B9D4' },
      light: { bg: '#FFF7F4', panel: '#FFFFFF', panel2: '#FFFBEF', text: '#4A3640', a1: '#F49BB8', a2: '#FFE299', q: '#A8345F', it: '#7A5710', bq: '#C9507A', bold: '#A8345F' } },
    matcha:    { label: '🍵 Matcha Latte & Kem Ấm',
      dark:  { bg: '#111b14', panel: '#1a291e', panel2: '#243829', text: '#e6f4ea', a1: '#81c995', a2: '#f6e8c3', q: '#a8dab5', it: '#fde047', bq: '#f28b82', bold: '#81c995' },
      light: { bg: '#F3F8EE', panel: '#FDFEFB', panel2: '#FFFBEC', text: '#2F3B2C', a1: '#86B87A', a2: '#E5CE95', q: '#2F6B33', it: '#7A5A1C', bq: '#BC5E4E', bold: '#2F6B33' } },
    lavender:  { label: '💜 Lavender Angel Dream',
      dark:  { bg: '#161426', panel: '#211d38', panel2: '#2d274b', text: '#ede9fe', a1: '#c4b5fd', a2: '#f9a8d4', q: '#a5b4fc', it: '#fde68a', bq: '#f472b6', bold: '#c4b5fd' },
      light: { bg: '#F7F4FD', panel: '#FFFFFF', panel2: '#FEF9FC', text: '#382F4D', a1: '#A78BFA', a2: '#F472B6', q: '#5A3CB0', it: '#8A2F66', bq: '#C4478A', bold: '#5A3CB0' } },
    parchment: { label: '📜 Vintage Parchment (Sách Cũ)',
      dark:  { bg: '#1c1611', panel: '#2b221a', panel2: '#3a2e23', text: '#f5ebe0', a1: '#d4a373', a2: '#e9d58f', q: '#faedcd', it: '#f3c65f', bq: '#e07a5f', bold: '#d4a373' },
      light: { bg: '#F3EAD6', panel: '#FBF5E7', panel2: '#F8EFDB', text: '#3A2D22', a1: '#C59B6D', a2: '#D9B664', q: '#7B3A1B', it: '#55642B', bq: '#A24437', bold: '#7B3A1B' } },
    mono:      { label: '⚪⚫ Trắng - Đen - Xám',
      dark:  { bg: '#09090b', panel: '#141417', panel2: '#27272a', text: '#f4f4f5', a1: '#e4e4e7', a2: '#71717a', q: '#7dd3fc', it: '#fde047', bq: '#f9a8d4', bold: '#93c5fd' },
      light: { bg: '#f4f4f5', panel: '#ffffff', panel2: '#e4e4e7', text: '#18181b', a1: '#27272a', a2: '#71717a', q: '#0369a1', it: '#b45309', bq: '#be185d', bold: '#18181b' } },
    redblack:  { label: '🔴⚫ Đỏ - Đen - Xám',
      dark:  { bg: '#0c0809', panel: '#1a1113', panel2: '#2e161b', text: '#f5e8ea', a1: '#dc2626', a2: '#71717a', q: '#fca5a5', it: '#fde047', bq: '#f472b6', bold: '#f87171' },
      light: { bg: '#f5ebeb', panel: '#ffffff', panel2: '#fee2e2', text: '#1f0d0d', a1: '#b91c1c', a2: '#52525b', q: '#991b1b', it: '#b45309', bq: '#be185d', bold: '#991b1b' } },
    gradient:  { label: '🌈 Gradient Đa Sắc',
      dark:  { bg: '#130d26', panel: '#1e163b', panel2: '#312259', text: '#f5f3ff', a1: '#f472b6', a2: '#38bdf8', q: '#2dd4bf', it: '#fde047', bq: '#f9a8d4', bold: '#f472b6' },
      light: { bg: '#f0f9ff', panel: '#ffffff', panel2: '#fce7f3', text: '#2e1065', a1: '#ec4899', a2: '#6366f1', q: '#0d9488', it: '#d97706', bq: '#db2777', bold: '#db2777' } },
    custom:    { label: '🖌️ Tự phối 5 màu riêng' }
  };

  // ==================== 4. HỌA TIẾT NỀN, KHUNG BLOCKQUOTE/CODE & NHẤN MẠNH ====================
  const CAT_BG_PATTERNS = {
    y2k:       '💻 Nền Y2K Sparkle',
    pico:      '☂️ Nền PicoChat',
    lolita:    '🎀 Nền Lolita Thiên Thần',
    dreamy:    '☁️ Nền Dreamy Mây',
    ocean:     '🐋 Nền Ocean Bong Bóng',
    vampire:   '🦇 Nền Vampire Hoa Hồng',
    cotrang:   '🪭 Nền Cổ Trang Vảy Sóng',
    cyberpunk: '🤖 Nền Cyberpunk Grid',
    manga:     '💥 Nền Manga Screentone',
    solid:     '🎨 Nền Trơn / Gradient'
  };

  const CAT_BOX_STYLES = {
    simple:    '✨ Simple (Nền trơn · Viền màu)',
    y2k:       '💻 Y2K Daizy!★ & Sao',
    lolita:    '🎀 Lolita Sổ Lò Xo & Folder',
    dreamy:    '☁️ Dreamy Sweet Memo & Tem',
    ocean:     '🐋 Ocean Sứa & Thủy Tinh',
    vampire:   '🦇 Vampire Cuộn Giấy & Tarot',
    cotrang:   '🪭 Cổ Trang Thiên Văn & Lụa',
    cyberpunk: '🤖 Cyberpunk Alert & Quả Cầu',
    manga:     '💥 Manga Khung Truyện Tranh'
  };


  const Y2K_FRAME_PLACEHOLDERS = {
    os_win: 'Nhập lệnh vào cửa sổ CHAT.EXE... 🖥️',
    flip_phone: 'Soạn tin nhắn SMS mới... 📱',
    winamp: 'Nhập lời nhắn phát sóng 44kHz... 🎵',
    widget: 'Gửi tin nhắn nhanh... 💬',
    console: 'Nhập lệnh điều khiển STAGE_01... 🕹️',
    picochat: 'Viết lên bảng vẽ PicoChat DS... 📟'
  };

  const Y2K_THEMES = [
    {
      id: 'y2k-xp-blue', group: '🌐 Web & OS Cũ',
      name: '🖥️ Windows Y2K Xanh Bầu Trời',
      defFont: 'noto-sans', defHead: 'chakra-h', defCode: 'cousine',
      foot: 'Address: http://aistudio.y2k/chat_room.html  [100%]',
      colors: { p: '#5B8DEF', c: '#FFFFFF', s: '#E8F0FE', b: '#DCE4F2', a: '#2563EB' }
    },
    {
      id: 'y2k-aqua-purple', group: '🌐 Web & OS Cũ',
      name: '🔮 Web Tím Lavender Bóng Nổi',
      defFont: 'quicksand', defHead: 'comfortaa-h', defCode: 'cousine',
      foot: 'CURRENTLY VIEWING: SESSION_LOG // Y2K WEB ARCHIVE',
      colors: { p: '#8B7AE8', c: '#F8F6FF', s: '#EDE9FE', b: '#E2DCF8', a: '#7C3AED' }
    },
    {
      id: 'y2k-buddy-green', group: '🌐 Web & OS Cũ',
      name: '🍀 BuddyBuddy Messenger 2004',
      defFont: 'be-vietnam', defHead: 'chakra-h', defCode: 'roboto-mono',
      foot: 'FILE | EDIT | VIEW | TOOLS  ──  CONNECTED (24ms)',
      colors: { p: '#7CC46B', c: '#FFFFFF', s: '#ECFCCB', b: '#E4F2DF', a: '#3F8F29' }
    },
    {
      id: 'winamp-pink', group: '🎵 Nhạc & Điện Thoại Cũ',
      name: '🎧 Winamp White-Pink Skin v2.91',
      defFont: 'chakra', defHead: 'chakra-h', defCode: 'jetbrains',
      foot: '◄◄  ▶  II  ■  ►►   2:45 / 4:18  [VOL 85%]',
      colors: { p: '#E88DB4', c: '#FAFAFC', s: '#FCE7F3', b: '#E5E7EB', a: '#DB2777' }
    },
    {
      id: 'flip-phone-blue', group: '🎵 Nhạc & Điện Thoại Cũ',
      name: '📱 Điện Thoại Nắp Gập RIIZE-119',
      defFont: 'chakra', defHead: 'chakra-h', defCode: 'jetbrains',
      foot: '[ ◄ ]   [ ► ]   [ 🏠 HOME ]   [ 🌐 WEB ]   🔋 100%',
      colors: { p: '#6B8AF2', c: '#F8FAFF', s: '#E0E7FF', b: '#D8E2FA', a: '#3B5BDB' }
    },
    {
      id: 'cyber-cyan', group: '⚡ Cyberpunk & Tương Lai',
      name: '💠 Cyber Terminal Xanh Ngọc Neon',
      defFont: 'chakra', defHead: 'unbounded', defCode: 'jetbrains',
      foot: 'PROTOCOL: V36.0 // ENCRYPTION: AES-256 // SYNC OK',
      colors: { p: '#22D3EE', c: '#0F172A', s: '#162238', b: '#060913', a: '#38BDF8' }
    },
    {
      id: 'cyber-magenta', group: '⚡ Cyberpunk & Tương Lai',
      name: '🌆 Night City Hồng Tím Tương Lai',
      defFont: 'chakra', defHead: 'unbounded', defCode: 'jetbrains',
      foot: 'SECTOR 07 // SIGNAL: STRONG // LATENCY: 4ms',
      colors: { p: '#E879F9', c: '#151024', s: '#211838', b: '#090712', a: '#F472B6' }
    },
    {
      id: 'post-apoc-amber', group: '☢️ Hậu Tận Thế & Máy Cũ',
      name: '📟 Màn Hình Radar Hổ Phách (Pip-Boy)',
      defFont: 'noto-sans', defHead: 'chakra-h', defCode: 'ibm-plex',
      foot: 'RADS: 0.02 mSv // BATTERY: 94% // FREQUENCY: 104.5 MHz',
      colors: { p: '#F59E0B', c: '#14110B', s: '#211B10', b: '#0A0805', a: '#FBBF24' }
    },
    {
      id: 'post-apoc-phosphor', group: '☢️ Hậu Tận Thế & Máy Cũ',
      name: '🧪 Màn Hình CRT Xanh Lục Lân Tinh',
      defFont: 'noto-sans', defHead: 'chakra-h', defCode: 'ibm-plex',
      foot: 'MEM: 640K OK // DISK: A:> // SIGNAL: LOCKED',
      colors: { p: '#34D399', c: '#0B1612', s: '#11241D', b: '#050B09', a: '#10B981' }
    },
    {
      id: 'notebook-cream', group: '📓 Sổ Tay & Tự Chọn',
      name: '📒 Sổ Tay Giấy Kem Chống Mỏi Mắt',
      defFont: 'patrick', defHead: 'fraunces', defCode: 'cousine',
      foot: '─── ✎ ARCHIVE NOTEBOOK // AUTO-SAVED ───',
      colors: { p: '#C29B70', c: '#FFFDF7', s: '#F7EFE2', b: '#EFE6D5', a: '#9A6B3B' }
    },
    {
      id: 'pastel-cotton', group: '🌸 Pastel & Tối Giản',
      name: '🌸 Pastel Kẹo Bông (Hồng · Xanh Nhạt)',
      defFont: 'quicksand', defHead: 'comfortaa-h', defCode: 'quicksand-c',
      foot: '─── ☁️ PASTEL CLOUD // SOFT MODE ☁️ ───',
      colors: { p: '#F4A9C7', c: '#FFF9FB', s: '#EEF6FF', b: '#F5EEF8', a: '#93C5FD' }
    },
    {
      id: 'monotone-bw', group: '🌸 Pastel & Tối Giản',
      name: '🖤 Trắng Đen Monotone Tối Giản (B&W)',
      defFont: 'inter', defHead: 'oswald', defCode: 'noto-sans-mono',
      foot: '─── MONOTONE // B&W MINIMAL ───',
      colors: { p: '#D4D4D8', c: '#111113', s: '#1C1C20', b: '#09090B', a: '#FAFAFA' }
    },
    {
      id: 'custom', group: '🎨 Tự Chọn',
      name: '🎨 Bảng Màu Riêng Của Bạn (5 Màu Chi Tiết)',
      defFont: 'chakra', defHead: 'chakra-h', defCode: 'jetbrains',
      foot: '─── ★ CUSTOM Y2K WORKSPACE // READY ★ ───',
      get colors() { return CFG.y2k.custom; }
    }
  ];

  // ==================== 4. KHUNG CHAT, KHỐI CODE & HỌA TIẾT NỀN Y2K ====================
  const Y2K_FRAME_MODES = {
    os_win:     '🖥️ Cửa Sổ OS / Web Cũ ([─][□][✕])',
    flip_phone: '📱 Màn Hình Điện Thoại Nắp Gập (Yıll & Pin)',
    winamp:     '🎵 Máy Nghe Nhạc Winamp (44kHz Stereo)',
    widget:     '💬 Chat Widget Góc Cạnh Phát Sáng',
    console:    '📺 Khung Máy Game / TV Nổi 3D',
    picochat:   '📟 App PicoChat DS (Tab Vát Chéo)'
  };

  const Y2K_BOX_MODES = {
    os_win:     '🖥️ Cửa Sổ Hệ Thống Cũ ([─][□][✕])',
    winamp:     '🎵 Thanh Phát Nhạc Winamp (◄ ▶ II ■)',
    flip_phone: '📱 Hộp Tin Nhắn Điện Thoại Cổ (SMS)',
    widget:     '💬 Thẻ Ghi Chú Góc Cạnh (Chat Widget)',
    picochat:   '📟 Khung Vở Kẻ Ngang PicoChat DS'
  };

  const Y2K_BG_STYLES = {
    grid:     '📐 Lưới Kỹ Thuật',
    lined:    '📝 Dòng Kẻ Scanlines',
    dots:     '⠿ Chấm Pixel',
    checkers: '🏁 Caro Cổ Điển',
    plain:    '⬛ Nền Trơn'
  };

  const Y2K_CHAT_BG_STYLES = {
    solid: 'Khung Chat: Trơn dễ đọc',
    lined: 'Khung Chat: Dòng kẻ',
    grid:  'Khung Chat: Lưới vuông',
    dots:  'Khung Chat: Chấm pixel'
  };



  // ==================== 4C. BỘ GIAO DIỆN DREAMCORE (TẬN THẾ · THÍ NGHIỆM · THIÊN THẦN) ====================
  const DREAMCORE_BRANCHES = {
    apoc: {
      id: 'apoc',
      short: '☢️ Tận Thế',
      name: '☢️ VÙNG NHIỄU SÓNG // SOS-044',
      sub: 'Mã vùng nhiễu sóng · Độ ô nhiễm · Tín hiệu cảnh báo & kêu cứu',
      defFont: 'be-vietnam', defHead: 'chakra-h', defCode: 'jetbrains', defFx: 'anom_glitch',
      ticker: '⚠ CẢNH BÁO KHẨN CẤP · MÃ VÙNG NHIỄU SÓNG: ZONE-07 · ĐỘ Ô NHIỄM: 96.4% [NGUY HIỂM] · 🆘 SOS: CÓ AI NGHE THẤY KHÔNG? · KHÔNG ĐƯỢC MỞ CỬA · DISTRESS SIGNAL · 緊急避難警報 · 污染度 98% ⚠',
      aiVariants: [
        { head: 'MÃ_VÙNG_NHIỄU_SÓNG://ZONE-07 · ĐỘ Ô NHIỄM: 94.2%', tag: '⚠ CẢNH BÁO ĐỎ', foot: 'SOS // CÓ AI NGHE THẤY KHÔNG? · ĐỪNG RA NGOÀI · TÍN HIỆU YẾU [12%]' },
        { head: 'ĐỘ_Ô_NHIỄM://SECTOR-00 · MỨC ĐỘ: CỰC ĐẠI [98.7%]', tag: '🆘 KÊU CỨU // SOS', foot: 'EMERGENCY BROADCAST · 汚染度 98% · PLEASE RESPOND · 04:44:00' },
        { head: 'CẢNH_BÁO_DI_TẢN://ZONE-04 · NHIỄU SÓNG: +440dB', tag: '☢️ Ô NHIỄM CAO', foot: 'S.O.S // CHÚNG ĐANG Ở NGOÀI CỬA · STAY INDOORS · 緊急警報' }
      ],
      userVariants: [
        { head: 'TÍN HIỆU KÊU CỨU // NGƯỜI SỐNG SÓT · ZONE-00', tag: 'SOS 04:44', foot: 'TRANSMITTING... · ĐỘ NHIỄU: 64% · CHỜ PHẢN HỒI' },
        { head: 'MÁY PHÁT KHẨN CẤP // TẦN SỐ 104.4 MHz', tag: 'HELP!', foot: 'MAYDAY // CÓ AI CÒN SỐNG KHÔNG? · PIN: 09%' }
      ],
      promptHead: 'SOS_TRANSMITTER://ZONE-07 · TẦN SỐ KHẨN CẤP',
      codeHead: '☢️ BÁO_CÁO_Ô_NHIỄM // CONTAMINATION_LOG.SYS',
      bqHead: '🆘 BẢN TIN KHẨN CẤP // TÍN HIỆU KÊU CỨU ĐỨT QUÃNG',
      runText: '☢️ SOS',
      ph: '🆘 Phát tín hiệu kêu cứu... Có ai nghe thấy không?',
      dark: { bgMain: '#060A14', bgCard: '#0B1121', bgUser: '#101830', bgPanel: '#080D1A', pri: '#1E4BFF', sec: '#38BDF8', alert: '#FF2E5B', text: '#E6EEFA', muted: '#7E95B8', bold: '#60A5FA', quote: '#93C5FD', em: '#FDA4AF', code: '#38BDF8', headTxt: '#FFFFFF', border: '#1E4BFF' },
      light: { bgMain: '#DCE4F0', bgCard: '#F4F7FC', bgUser: '#E7EFFA', bgPanel: '#EDF2FA', pri: '#1A3CE6', sec: '#0284C7', alert: '#D91E48', text: '#0F172A', muted: '#475569', bold: '#1A3CE6', quote: '#0369A1', em: '#BE123C', code: '#0F766E', headTxt: '#FFFFFF', border: '#1A3CE6' }
    },
    lab: {
      id: 'lab',
      short: '🧪 Thí Nghiệm',
      name: '🧪 MÀN HÌNH THÍ NGHIỆM LỖI // ERR-404',
      sub: 'Font học thuật (Source Serif 4 · Spectral · IBM Plex) · Tiến độ & Vật thể bỏ trốn',
      defFont: 'source-serif-4', defHead: 'spectral', defCode: 'ibm-plex', defFx: 'anom_hud',
      ticker: '⚠ LAB_ERR_404 · TIẾN ĐỘ THÍ NGHIỆM: 78% [STALLED] · 🚨 CẢNH BÁO: VẬT THỂ #007 ĐÃ BỎ TRỐN · CONTAINMENT BREACH · 404 DATA // Access denied · 123727 object(s) · >>> run anyway? [OK] [CANCEL] ⚠',
      aiVariants: [
        { head: '[!] EXP_TERMINAL://FILE_007 · TIẾN ĐỘ: 78% [LỖI]  [─][□][✕]', tag: '⚠ TIẾN ĐỘ: 78% ERR', foot: 'Loading.. ███████░░░ 78% │ 123727 object(s) │ 8.89 bytes │ [+] 6:30:00 PM' },
        { head: '[!] CONTAINMENT_OS://CELL-09 · VẬT THỂ BỎ TRỐN!  [─][□][✕]', tag: '🚨 VẬT THỂ BỎ TRỐN', foot: 'BREACH ALERT │ Status: ESCAPED │ Blood: O │ ??? eRRor: seal_lock.dll missing' },
        { head: '[!] SYST3M//OVERDR!VE.EXE · 404 DATA // ACCESS DENIED  [─][□][✕]', tag: '⛔ LỖI HỆ THỐNG 404', foot: 'File │ Edit │ View │ Help │ >>> run anyway? [OK] [CANCEL] │ 実験エラー' }
      ],
      userVariants: [
        { head: 'OBSERVER_TERM://LOG_INPUT · [+] 6:30:00 PM', tag: 'REC ●', foot: 'Height: 185 cm │ Status: Alive │ COMMAND SENT' },
        { head: 'SECURITY_OVERRIDE://SECTOR-04 · [X]', tag: 'BREACH', foot: '>>> attempt_recontain(#007) │ Access denied.' }
      ],
      promptHead: 'EXP_MONITOR.EXE · [!] LỖI 404 · >>> run anyway?',
      codeHead: '404 DATA // SPECIMEN_007_DUMP.BIN  [─][□][✕]',
      bqHead: '⚠ SYSTEM MESSAGE [×] · Vật thể #007 không còn trong buồng chứa · [Ok] [Cancel]',
      runText: '🧪 Run',
      ph: 'Nhập lệnh ghi nhật ký thí nghiệm [ERR-404]...',
      dark: { bgMain: '#05070D', bgCard: '#0B1020', bgUser: '#10162A', bgPanel: '#080C18', pri: '#0E44FF', sec: '#7DD3FC', alert: '#FF2A55', text: '#EEF4FF', muted: '#8EA2C4', bold: '#7DD3FC', quote: '#BAE6FD', em: '#FDE047', code: '#67E8F9', headTxt: '#FFFFFF', border: '#DCE8FF' },
      light: { bgMain: '#ECE6D4', bgCard: '#F7F3E6', bgUser: '#EFEAD9', bgPanel: '#F2EDE0', pri: '#1B2358', sec: '#2F469C', alert: '#C81E3A', text: '#141A46', muted: '#4A527A', bold: '#1B2358', quote: '#243B8A', em: '#9F1239', code: '#1E3A5F', headTxt: '#F7F3E6', border: '#1B2358' }
    },
    angel: {
      id: 'angel',
      short: '👁️ Thiên Thần',
      name: '👁️ THIÊN THẦN // LIMINAL-333',
      sub: 'Dreamcore · Weirdcore · Đa ngôn ngữ Anh / Trung / Việt',
      defFont: 'lora', defHead: 'playfair', defCode: 'cousine', defFx: 'anom_orb',
      ticker: '✦ Angels are watching 333 · 天使正在注视你 · can you be forgiven?! · 你能被原谅吗 · I hear the Angels singing for me ☆ · 梦境边缘 · CLICK to be saved! · 点击获得救赎 · Đừng quay đầu lại ✦',
      aiVariants: [
        { head: '▷ Angels are watching 333 · 天使正在注视你 (new)', tag: ' ? ', foot: 'can you be forgiven?! · 你能被原谅吗 · I hear the Angels singing for me ☆' },
        { head: '▷ I think I saw an Angel · 梦境边缘 // 333 (5 messages)', tag: '333', foot: 'you are here. finally. · 你终于来到这里了 · is it true? · is it necessary?' },
        { head: '▷ Angel Watching... for hours · 七翼天使降临 (new)', tag: '✦ ?', foot: 'CLICK to be saved! · 点击获得救赎 · welcome to a web of lies! · 天空没有尽头' }
      ],
      userVariants: [
        { head: 'you are here. finally. · 迷途者 // PASSERBY', tag: '已连接', foot: 'I think they want me to come home. · 我听见了歌声' },
        { head: 'New Message · 回信给天空 // 333', tag: 'CLICK!', foot: 'is it true? · is it helpful? · [No]' }
      ],
      promptHead: 'CLICK to speak · 写给天空的回信 // 333',
      codeHead: 'CRT_CH.03 // 梦境录像带 · VHS_MEMORY.TAPE ▶',
      bqHead: '▷ New Message [×] · can you be forgiven?! · 你听见歌声了吗？',
      runText: '👁️ Cầu',
      ph: 'Thì thầm lời cầu nguyện lên bầu trời 333... ✦',
      light: { bgMain: '#74B4EA', bgCard: '#F4F9FF', bgUser: '#E8F3FF', bgPanel: '#EAF4FF', pri: '#1D4ED8', sec: '#22C55E', alert: '#E11D48', text: '#132240', muted: '#47628A', bold: '#1E40AF', quote: '#1D4ED8', em: '#7E22CE', code: '#0F766E', headTxt: '#FFFFFF', border: '#1D4ED8' },
      dark: { bgMain: '#0D1329', bgCard: '#141C3A', bgUser: '#1D183C', bgPanel: '#0F1630', pri: '#7DD3FC', sec: '#4ADE80', alert: '#FF3B6B', text: '#F0F6FF', muted: '#94ACD1', bold: '#93C5FD', quote: '#BAE6FD', em: '#F9A8D4', code: '#5EEAD4', headTxt: '#090F24', border: '#7DD3FC' }
    }
  };

  // ==================== 5. 10 KIỂU NHẤN MẠNH KHÁC BIỆT HOÀN TOÀN ====================
  const EMPH_MODES = {
    none: 'Không (không tô màu)',
    simple: 'Đơn giản (chỉ tô màu chữ)',
    pill: 'Bo tròn (nền mềm bo góc)',
    strip: 'Dải dạ quang nhạt',
    pencil: 'Bút chì màu (khoanh · gạch · sóng)',
    bracket: 'Ngoặc vuông hai đầu [ ]',
    underline_dots: 'Gạch chân + chấm tròn',
    doodle_box: 'Khung nét đứt dịu',
    double_box: 'Khung viền đôi cổ điển',
    flag: 'Dải cờ ruy-băng'
  };


  const FX_ITEMS = {
    star: '✦ Sao Pixel 4 Cánh',
    flower: '🌸 Hoa Lá Pixel',
    firefly: '✨ Đom Đóm Pixel',
    paw: '🐾 Chân Mèo Pixel',
    snow: '❄️ Tuyết Rơi Pixel',
    bubble: '🫧 Bong Bóng Pixel',
    starfall: '✨ Sao Rơi 8-Bit (Cat)',
    spring: '🌸 Xuân Hoa Đào (Cat)',
    summer: '🌿 Hạ Đom Đóm (Cat)',
    autumn: '🍁 Thu Lá Phong (Cat)',
    winter: '❄️ Đông Tuyết Rơi (Cat)',
    meteor: '🌠 Sao Băng Pixel (Cat)',
    rain: '🌧️ Mưa Pixel / Matrix',
    plus: '✚ Dấu Cộng Kỹ Thuật (Y2K)',
    anom_glitch: '📡 Nhiễu Sóng Đỏ-Xanh (Dreamcore)',
    anom_hud: '🧪 Tọa Độ & Lỗi 404 (Dreamcore)',
    anom_orb: '👁️ Cầu Sáng & ? / 天 (Dreamcore)'
  };

  const SOUND_ITEMS = {
    typewriter: '⌨️ Máy Đánh Chữ',
    chime: '🎐 Chuông Gió',
    pixel: '👾 Phím Pixel 8-Bit',
    piano: '🎹 Tiếng Đàn Cổ Điển',
    dreamcore: '📡 Nhiễu Sóng / Máy Cũ'
  };

  function getGrimDefFx(themeId) {
    if (themeId === 'aquadulce-forest' || themeId === 'mauve-duck-egg') return 'firefly';
    if (themeId === 'orchid-dream' || themeId === 'back-in-black-heather') return 'flower';
    if (themeId === 'neon-cyber-night') return 'rain';
    if (themeId === 'candid-blue-dark') return 'snow';
    return 'star';
  }
  function getY2kDefFx(themeId) {
    if (themeId === 'cyber-cyan' || themeId === 'cyber-magenta' || themeId === 'post-apoc-amber' || themeId === 'post-apoc-phosphor') return 'rain';
    if (themeId === 'pastel-cotton' || themeId === 'winamp-pink') return 'starfall';
    return 'plus';
  }
  function getCatDefFx(themeId) {
    return (CAT_THEMES[themeId] || CAT_THEMES.y2k).defFx || 'starfall';
  }
  function getDreamcoreDefFx(branchId) {
    return (DREAMCORE_BRANCHES[branchId] || DREAMCORE_BRANCHES.lab).defFx || 'anom_hud';
  }
  function getSkinDefaultFx(skinId) {
    const sk = skinId || CFG.skin;
    if (sk === 'dreamcore') return [getDreamcoreDefFx(CFG.dreamcore.branch)];
    if (sk === 'cat') return [getCatDefFx(CFG.cat.theme)];
    if (sk === 'y2k') return [getY2kDefFx(CFG.y2k.theme)];
    return [getGrimDefFx(CFG.theme)];
  }

  const KAOMOJI_CATS = [{"id": "rec", "label": "Gần đây", "dot": "#94A3B8", "kw": "gan day recent lich su", "tone": ""}, {"id": "mine", "label": "Của tôi", "dot": "#FFD166", "kw": "cua toi mine custom rieng", "tone": ""}, {"id": "ed", "label": "Đã chỉnh", "dot": "#F472B6", "kw": "da chinh thai do tone", "tone": ""}, {"id": "vui", "label": "Vui vẻ", "dot": "#F6C945", "kw": "vui cuoi haha vui", "tone": "giọng vui vẻ, hớn hở, tươi tắn"}, {"id": "ngai", "label": "Ngại ngùng", "dot": "#FB7185", "kw": "ngai thenthung doimat ngai", "tone": "giọng ngại ngùng, bẽn lẽn, hơi lúng túng, đỏ mặt"}, {"id": "doi", "label": "Dỗi hờn", "dot": "#F59E0B", "kw": "doi hon gianlay doi", "tone": "giọng dỗi hờn, giận lẫy, nói ngược ý, ngầm mong được dỗ dành"}, {"id": "mia", "label": "Mỉa mai · Khinh bỉ", "dot": "#A78BFA", "kw": "mia khinh nghingo coithuong mia", "tone": "giọng mỉa mai, nghi ngờ, ngầm coi thường"}, {"id": "nguy", "label": "Nguy hiểm · Sát khí", "dot": "#EF4444", "kw": "satkhi nguyhiem dedoa lanh nguy", "tone": "giọng lạnh lùng, đe dọa, sát khí ngầm"}, {"id": "buon", "label": "Buồn · Khóc", "dot": "#38BDF8", "kw": "buon khoc nghen buon", "tone": "giọng buồn bã, nghẹn ngào, sắp khóc"}, {"id": "batluc", "label": "Bất lực · Nhún vai", "dot": "#94A3B8", "kw": "batluc nhunvai tuy kecau batluc", "tone": "giọng bất lực, buông xuôi, kiểu sao cũng được"}, {"id": "nhat", "label": "Nhạt · Hờ hững", "dot": "#CBD5E1", "kw": "nhat hoihung tho nhat", "tone": "giọng nhạt nhẽo, hờ hững, thờ ơ, cụt lủn"}, {"id": "yeu", "label": "Yêu thương · Nũng nịu", "dot": "#F472B6", "kw": "yeu thuong nung om hon yeu", "tone": "giọng ngọt ngào, trìu mến, nũng nịu"}, {"id": "ngac", "label": "Ngạc nhiên · Hoảng", "dot": "#FB923C", "kw": "ngac soc hoang ngac", "tone": "giọng ngạc nhiên, sửng sốt, hơi hoảng"}, {"id": "gian", "label": "Tức giận", "dot": "#DC2626", "kw": "gian tuc buc cau gian", "tone": "giọng tức giận, gắt gỏng, bực bội"}, {"id": "nghich", "label": "Tinh nghịch · Trêu", "dot": "#E879F9", "kw": "nghich treu dua nhay nghich", "tone": "giọng tinh nghịch, trêu chọc, đùa cợt"}, {"id": "tutin", "label": "Tự tin · Kiêu hãnh", "dot": "#FBBF24", "kw": "kieu ngao tutin", "tone": "giọng tự tin, kiêu hãnh, hơi vênh váo"}, {"id": "so", "label": "Sợ hãi · Lo lắng", "dot": "#60A5FA", "kw": "so so", "tone": "giọng sợ hãi, lo lắng, run rẩy"}, {"id": "met", "label": "Mệt · Buồn ngủ", "dot": "#818CF8", "kw": "met buonngu met", "tone": "giọng mệt mỏi, uể oải, buồn ngủ"}, {"id": "boiroi", "label": "Bối rối · Suy nghĩ", "dot": "#C084FC", "kw": "boiroi suynghi boiroi", "tone": "giọng bối rối, phân vân, đang suy nghĩ"}, {"id": "xinloi", "label": "Xin lỗi · Cảm ơn", "dot": "#34D399", "kw": "lephep xinloi", "tone": "giọng lễ phép, chân thành, hơi khép nép"}, {"id": "quyettam", "label": "Quyết tâm · Cổ vũ", "dot": "#10B981", "kw": "quyettam quyettam", "tone": "giọng quyết tâm, hăng hái, cổ vũ"}, {"id": "thu", "label": "Thú cưng · Động vật", "dot": "#F9A8D4", "kw": "thu dongvat thu", "tone": "giọng ngây ngô, dễ thương như thú nhỏ"}, {"id": "an", "label": "Ăn uống · Thèm", "dot": "#FDBA74", "kw": "anuong an", "tone": "giọng thèm thuồng, hào hứng chuyện ăn uống"}, {"id": "chao", "label": "Chào hỏi · Tạm biệt", "dot": "#2DD4BF", "kw": "tambiet chao", "tone": "giọng thân thiện, chào hỏi vui vẻ"}, {"id": "div", "label": "Thanh ngăn cách", "dot": "#2DD4BF", "kw": "divider ngan cach thanh trang tri", "tone": ""}];

  const BUILTIN_KAO = [["vui", "(＾▽＾)", "cuoi", ""], ["vui", "(≧▽≦)", "haha cuoito", ""], ["vui", "(*^▽^*)", "vuive", ""], ["vui", "ヽ(・∀・)ﾉ", "yay", ""], ["vui", "٩(◕‿◕)۶", "hihi", ""], ["vui", "(๑˃ᴗ˂)ﻭ", "phankhich", "giọng phấn khích, hào hứng"], ["vui", "(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧", "lapanh", "giọng phấn khích, hào hứng"], ["vui", "(っ˘ω˘ς )", "manmuon", "giọng mãn nguyện, thư thái"], ["vui", "(˙▿˙)", "ngo", ""], ["vui", "＼(＾▽＾)／", "hoanho", ""], ["vui", "(◕‿◕)", "tuoi", ""], ["vui", "(^▽^)", "vuivui", ""], ["vui", "(✿◠‿◠)", "tuoitan", ""], ["vui", "(•‿•)", "mim", ""], ["vui", "(＾ｖ＾)", "hehe", ""], ["vui", "ヽ(✿ﾟ▽ﾟ)ノ", "nhayco", "giọng phấn khích, hào hứng"], ["vui", "(ᗒᗨᗕ)", "sungsuong", ""], ["vui", "(＾▽＾)／", "giotay", ""], ["vui", "٩(｡•́‿•̀｡)۶", "haohung", "giọng phấn khích, hào hứng"], ["vui", "(≧◡≦)", "khoaichi", ""], ["vui", "(*´▽`*)", "mantoi", "giọng mãn nguyện, thư thái"], ["vui", "ヾ(＾∇＾)", "hihihi", ""], ["vui", "(✯◡✯)", "longlanh", ""], ["vui", "(☆▽☆)", "saosang", "giọng phấn khích, hào hứng"], ["vui", "(^_^)", "binhyen", ""], ["vui", "(o^▽^o)", "tuoicuoi", ""], ["vui", "(⌒▽⌒)☆", "raro", ""], ["vui", "(*≧ω≦*)", "khoaiqua", ""], ["vui", "ヽ(>∀<☆)ノ", "reo", "giọng phấn khích, hào hứng"], ["vui", "(⌒‿⌒)", "cuoinhe", ""], ["vui", "(*^ω^*)", "vuiqua", ""], ["vui", "(￣▽￣)", "hihe", ""], ["vui", "(°▽°)", "cuoihon", ""], ["vui", "(＾∀＾)", "tuoiroi", ""], ["vui", "(*≧▽≦)", "sungqua", ""], ["vui", "٩(^ᴗ^)۶", "ye", ""], ["vui", "(*^‿^*)", "vuinhe", ""], ["vui", "(✧ω✧)", "lapla", ""], ["vui", "(^人^)", "xuoitay", ""], ["vui", "(☆ω☆)", "sangmat", ""], ["ngai", "(⁄ ⁄•⁄ω⁄•⁄ ⁄)", "domat", ""], ["ngai", "(〃▽〃)", "ngaiqua", ""], ["ngai", "(/ω＼)", "chemat", ""], ["ngai", "(*/ω＼*)", "xauho", ""], ["ngai", "(〃ω〃)", "benlen", ""], ["ngai", "(◡‿◡✿)", "dutdat", ""], ["ngai", "(⸝⸝⸝°_°⸝⸝⸝)", "lungtung", "giọng lúng túng, bối rối, không biết nói gì"], ["ngai", "(//▽//)", "ngaingung", ""], ["ngai", "(｡•́︿•̀｡)", "rutre", "giọng rụt rè, e dè, nhỏ nhẹ"], ["ngai", "(〃∀〃)", "ngaingai", ""], ["ngai", "(⁄ ⁄>⁄ ▽ ⁄<⁄ ⁄)", "hongma", ""], ["ngai", "(*ﾉωﾉ)", "giaumat", ""], ["ngai", "(ノ_ノ)", "nupmat", ""], ["ngai", "(´,,•ω•,,)", "lenen", ""], ["ngai", "(*μ_μ)", "cuidau", ""], ["ngai", "(〃＾▽＾〃)", "ngaicuoi", ""], ["ngai", "(//ω//)", "hongtai", ""], ["ngai", "(///▽///)", "dochin", ""], ["ngai", "(⁄ ⁄•⁄-⁄•⁄ ⁄)", "engai", ""], ["ngai", "(*/▽＼*)", "bitmat", ""], ["ngai", "(〃´∀`)", "thenthungqua", ""], ["ngai", "(ﾉ*>∀<)ﾉ♡", "ngaiyeu", ""], ["ngai", "(｡>﹏<｡)", "hoingai", ""], ["ngai", "(⸝⸝ᵕᴗᵕ⸝⸝)", "ehe", ""], ["ngai", "(˶ᵔ ᵕ ᵔ˶)", "dihong", ""], ["ngai", "(*ﾟーﾟ)ゞ", "gaidau", "giọng ngượng nghịu, gãi đầu cười trừ"], ["ngai", "(・・;)", "ngapngung", ""], ["ngai", "(〃ﾉωﾉ)", "naptay", ""], ["ngai", "(◞‸◟；)", "nhutnhat", "giọng rụt rè, e dè, nhỏ nhẹ"], ["ngai", "(｡>_<｡)", "bopmieng", ""], ["ngai", "(〃ω〃 )ゞ", "ngaigai", ""], ["ngai", "(*´ω`*)", "emlem", ""], ["ngai", "(⁄ ⁄◕⁄ω⁄◕⁄ ⁄)", "dodu", ""], ["ngai", "(/ω・＼)", "henhin", "giọng ngại ngùng, lén nhìn"], ["ngai", "(｡･･｡)", "imngai", ""], ["ngai", "(〃>_<;〃)", "lungtungqua", "giọng lúng túng, bối rối, không biết nói gì"], ["ngai", "(￣▽￣*)", "cuoithen", ""], ["ngai", "(*/_＼)", "giaungai", ""], ["ngai", "(//∇//)", "dongai", ""], ["doi", "(｀ε´)", "phong", ""], ["doi", "(￣^￣)", "hu", ""], ["doi", "(｀へ´)", "choc", "giọng cố tình chọc tức, dỗi ra mặt"], ["doi", "(・へ・)", "bialay", ""], ["doi", "(╯︵╰,)", "tuithan", "giọng tủi thân, ấm ức"], ["doi", "(¬､¬)", "khongthem", ""], ["doi", "(￣ヘ￣)", "hung", ""], ["doi", "(っ- ‸ – ς)", "doihon", ""], ["doi", "(︶^︶)", "quaydi", ""], ["doi", "(￣︿￣)", "xiu", ""], ["doi", "( ` ω ´ )", "phungphiu", ""], ["doi", "(・`ω´・)", "doinhe", ""], ["doi", "(๑•̀ㅁ•́๑)", "phongma", ""], ["doi", "( •̀ - •́ )", "khongchoi", ""], ["doi", "(¬ε¬)", "bimoi", ""], ["doi", "(`ε´ )", "chumoi", ""], ["doi", "(；￣Д￣)", "hungnhe", ""], ["doi", "(＞︿＜)", "ammuc", "giọng tủi thân, ấm ức"], ["doi", "(ᗒᗣᗕ)՞", "oaoa", ""], ["doi", "( ˘･з･)", "traumoi", ""], ["doi", "(￣ε￣)", "chumo", ""], ["doi", "(´ε｀ )", "hondoi", ""], ["doi", "(-.-)", "lomo", ""], ["doi", "(｀^´)", "hutmui", ""], ["doi", "(￣ヘ￣;)", "bucdoi", ""], ["doi", "(ꏿ﹏ꏿ;)", "tutui", "giọng tủi thân, ấm ức"], ["doi", "(´-ε-`)", "giandoi", ""], ["doi", "(・ε・`)", "kemvui", ""], ["doi", "(｀Д´)", "hamhuc", ""], ["doi", "(｀Д´)ﾉ", "doiqua", ""], ["doi", "(￣ε￣;)", "hotmieng", ""], ["doi", "( ꒪ꇴ꒪ )", "hoa", ""], ["doi", "(｀ε´)ﾉ", "khongnghe", ""], ["doi", "(´・ε・`)", "lemnhem", ""], ["doi", "(￣^￣)ﾉ", "bodi", ""], ["doi", "( ・`ω・´)", "bungphiu", ""], ["doi", "(＞ε＜)", "ucuc", ""], ["doi", "(¬ ε ¬)", "lacdau", ""], ["doi", "(￣ε￣)ﾉ", "thoikhoi", ""], ["mia", "(¬_¬ )", "nghi", ""], ["mia", "(￣_￣)", "nhin", ""], ["mia", "(¬‿¬ )", "cuoikhay", "giọng cười khẩy, châm chọc"], ["mia", "( ͡° ͜ʖ ͡°)", "guongnhin", "giọng ẩn ý, nham hiểm vui vẻ"], ["mia", "(￢_￢)", "lieu", ""], ["mia", "(￣ー￣)", "khinh", ""], ["mia", "┐(￣ー￣)┌", "biet", "giọng khinh khỉnh, ra vẻ đã biết trước"], ["mia", "(눈‸눈)", "coithuong", ""], ["mia", "(・_・ヾ", "hoaitai", "giọng hoài nghi, khó tin"], ["mia", "(￢‿￢ )", "nhech", ""], ["mia", "( ¬‿¬)", "cuoinhech", ""], ["mia", "(￣ー￣)ｂ", "gioighe", "giọng khen mỉa, châm biếm"], ["mia", "( ͡° ʖ̯ ͡°)", "chechan", ""], ["mia", "(¬‿¬)σ", "chi", ""], ["mia", "(￣、￣)", "xi", ""], ["mia", "(ーー;)", "ngaongan", ""], ["mia", "(｀_´)ゞ", "vangsep", "giọng vâng dạ mỉa mai, không phục"], ["mia", "(¬ ¬ )", "liec", ""], ["mia", "( ¬_¬)ﾉ", "thoidi", ""], ["mia", "(￣∇￣)", "dacy", ""], ["mia", "┐(‘～` )┌", "kecha", ""], ["mia", "(ಠ_ಠ)", "nhinkhinh", ""], ["mia", "(ಠ‿ಠ)", "cuoigian", ""], ["mia", "(ಠ ͜ʖಠ)", "nghisau", ""], ["mia", "(¬_¬)ﾉ", "xuidi", ""], ["mia", "( ¬ω¬)", "mamia", ""], ["mia", "(˘･_･˘)", "thatsao", "giọng hoài nghi, khó tin"], ["mia", "(◔_◔)", "daomat", ""], ["mia", "( ˙꒳˙ )", "oh", ""], ["mia", "(￣ー￣)ノ", "byebe", ""], ["mia", "(¬‿¬)ﾉ", "thoinhe", ""], ["mia", "( ͡° ͜ʖ ͡°)ﾉ", "anyy", ""], ["mia", "(¬_¬)σ", "chimat", ""], ["mia", "( ¬ᴗ¬)", "nhechmep", ""], ["mia", "(￢ω￢)", "dauxem", ""], ["mia", "(ᓀ‸ᓂ)", "soima", ""], ["mia", "( ꒪_꒪)", "vothan", ""], ["mia", "(￣ヮ￣)", "mialong", ""], ["mia", "(¬､¬ )ﾉ", "phatay", ""], ["nguy", "(눈_눈)", "satkhi", ""], ["nguy", "(╬ Ò﹏Ó)", "noigian", "giọng giận dữ, sẵn sàng bùng nổ"], ["nguy", "(￣ε￣＠)", "doma", ""], ["nguy", "( ╬◣ 益◢)", "cuongno", "giọng cuồng nộ, mất kiểm soát"], ["nguy", "(▼皿▼#)", "hamhe", ""], ["nguy", "(◣_◢)", "lanhlung", ""], ["nguy", "(‡▼益▼)", "khatmau", "giọng đầy sát ý, tàn nhẫn"], ["nguy", "(  ･ั﹏･ั)", "conghiem", ""], ["nguy", "(⌐■_■)", "ngau", "giọng lạnh lùng, tự tin, ngầu"], ["nguy", "(ಠ益ಠ)", "gamgu", ""], ["nguy", "(◣‿◢)", "cuoiac", ""], ["nguy", "(◉_◉)", "chamcham", ""], ["nguy", "(●__●)", "vohon", ""], ["nguy", "(☉_☉)", "trungtrung", ""], ["nguy", "( ͠° ͟ʖ ͡°)", "hiemac", ""], ["nguy", "(ʘ‿ʘ)", "dienloan", "giọng điên loạn, rợn người"], ["nguy", "(▀̿Ĺ̯▀̿ ̿)", "ngaudi", "giọng lạnh lùng, tự tin, ngầu"], ["nguy", "(╬ಠ_ಠ)", "hamdoa", ""], ["nguy", "(ㆆ‿ㆆ)", "cuoinham", ""], ["nguy", "( ▀ 益 ▀ )", "nghien", ""], ["nguy", "(◕‿◕✿)", "ngotngam", "giọng ngọt ngào giả tạo, ẩn sát ý"], ["nguy", "(╬☉д⊙)", "lieumang", ""], ["nguy", "(⇀‸↼‶)", "nhauma", ""], ["nguy", "Ψ(▼ｰ▼)Ψ", "acma", "giọng tàn độc, đầy ác ý"], ["nguy", "(︶︹︺)", "lamlanh", ""], ["nguy", "(◕︿◕✿)", "giaongoan", "giọng ngây thơ giả tạo, ẩn ý đen tối"], ["nguy", "(￣ー￣)σ", "nhamtrung", ""], ["nguy", "(ఠ_ఠ)", "soimoi", ""], ["nguy", "(▼_▼)", "ammuu", "giọng thâm hiểm, tính toán"], ["nguy", "(◣_◢)ﾉ", "phatlenh", ""], ["nguy", "(╬ ಠ益ಠ)ﾉ", "lenday", ""], ["nguy", "(▼ｰ▼)", "lanhhan", ""], ["nguy", "(◉‿◉)", "cuoidai", "giọng điên loạn, rợn người"], ["nguy", "(︶︿︶)", "uam", ""], ["nguy", "(☉ ‿ ⚆)", "lechmat", "giọng điên loạn, rợn người"], ["nguy", "(⊙︿⊙)", "gaygat", ""], ["nguy", "(ಠ_ಠ)ﾉ", "canhcao", ""], ["nguy", "( ಠ ʖ̯ ಠ)", "ghetac", ""], ["nguy", "ᕦ(ಠ_ಠ)ᕤ", "xiettay", ""], ["buon", "(T_T)", "khoc", ""], ["buon", "(ಥ﹏ಥ)", "khocnuc", ""], ["buon", "(╥﹏╥)", "roile", ""], ["buon", "(｡╯︵╰｡)", "thatvong", "giọng thất vọng, chán chường"], ["buon", "(っ˘̩╭╮˘̩)っ", "nghenngao", ""], ["buon", "(；へ：)", "tui", ""], ["buon", "(ノ_<。)", "lauchenuocmat", ""], ["buon", "(´°̥̥̥̥̥̥̥̥ω°̥̥̥̥̥̥̥̥｀)", "mitmat", ""], ["buon", "( ´•̥̥̥ω•̥̥̥` )", "sapkhoc", ""], ["buon", "(;_;)", "khocthut", ""], ["buon", "(ToT)", "khoclon", ""], ["buon", "(Ｔ▽Ｔ)", "cuoimeu", "giọng cười mếu, vừa buồn vừa cố tỏ ra ổn"], ["buon", "(ノД`)", "naonuot", ""], ["buon", "(´；ω；`)", "rungrung", ""], ["buon", "(ಥ_ಥ)", "dau", ""], ["buon", "(ಥ‿ಥ)", "xucdong", "giọng xúc động, rưng rưng"], ["buon", "(╯︵╰)", "chanchuong", "giọng thất vọng, chán chường"], ["buon", "(πーπ)", "uotmi", ""], ["buon", "(ㄒoㄒ)", "gaokhoc", ""], ["buon", "(T⌓T)", "nghenloi", ""], ["buon", "(´;︵;`)", "buonthiu", ""], ["buon", "(ᗒᗩᗕ)", "oakhoc", ""], ["buon", "(._.)", "lang", "giọng lặng lẽ, buồn rầu, ít lời"], ["buon", "(っ ̯ -｡)", "coidon", ""], ["buon", "(╥_╥)", "tonthuong", ""], ["buon", "( ; ω ; )", "nucno", ""], ["buon", "(｡ﾉω＼｡)", "giaukhoc", ""], ["buon", "(◞‸◟)", "trulong", ""], ["buon", "(︶︹︶)", "uu", ""], ["buon", "(ノ_・。)", "laule", ""], ["buon", "(´；д；`)", "khocrong", ""], ["buon", "(T▽T)", "khoccuoi", "giọng cười mếu, vừa buồn vừa cố tỏ ra ổn"], ["buon", "( ╥ω╥ )", "khocnho", ""], ["buon", "(つ﹏⊂)", "dumat", ""], ["buon", "(._.`)", "cui", ""], ["buon", "(╯_╰)", "buonbuon", ""], ["buon", "(‘︿’)", "buonteo", ""], ["buon", "( ´ ﹏ ` )", "lanhle", ""], ["buon", "(┳Д┳)", "gaolon", ""], ["batluc", "¯\\_(ツ)_/¯", "nhunvai", ""], ["batluc", "┐(´д`)┌", "chiu", ""], ["batluc", "(－‸ლ)", "facepalm", ""], ["batluc", "(￣▽￣;)", "cuoitrua", "giọng cười trừ, gượng gạo"], ["batluc", "(；一_一)", "camnin", ""], ["batluc", "(ー_ー゛)", "metmoi", "giọng mệt mỏi, uể oải"], ["batluc", "┐(￣ヘ￣)┌", "kecau", ""], ["batluc", "(´-ω-`)", "thoi", ""], ["batluc", "(⊙_⊙;)", "dohoi", "giọng đơ người, cạn lời"], ["batluc", "(-_-;)", "ngan", ""], ["batluc", "(；´Д｀)", "thoatluc", ""], ["batluc", "(￣ｰ￣;)", "thua", ""], ["batluc", "┐(︶▽︶)┌", "maccu", ""], ["batluc", "╮(╯▽╰)╭", "thoikeo", ""], ["batluc", "┐( ˘_˘ )┌", "thikeo", ""], ["batluc", "(ー_ー)!!", "haizz", ""], ["batluc", "(´Д｀)", "channgan", ""], ["batluc", "(=_=)", "canloi", "giọng đơ người, cạn lời"], ["batluc", "(¬_¬;)", "vodung", ""], ["batluc", "(￣□￣;)", "hetnoi", ""], ["batluc", "╮(￣～￣)╭", "saocungduoc", ""], ["batluc", "(-.-;)", "nhinthoi", ""], ["batluc", "(；￣ー￣)", "guong", "giọng cười trừ, gượng gạo"], ["batluc", "(´・_・`)", "bietsao", ""], ["batluc", "(ㆆ _ ㆆ)", "chiuthua", ""], ["batluc", "╮(─▽─)╭", "tudo", ""], ["batluc", "(´～`)", "uoan", ""], ["batluc", "(๑•﹏•)", "khodo", ""], ["batluc", "╮( ˘ ､ ˘ )╭", "lucbat", ""], ["batluc", "┐(´～｀)┌", "kemeo", ""], ["batluc", "╮(︶︿︶)╭", "chiutoi", ""], ["batluc", "¯\\(°_o)/¯", "aibiet", ""], ["batluc", "┐(´ー｀)┌", "thoithi", ""], ["batluc", "(－_－;)", "ngantoi", ""], ["batluc", "╮(─_─)╭", "kemoi", ""], ["batluc", "┐(￣∀￣)┌", "honghiu", ""], ["batluc", "(ー△ー;)", "haiza", ""], ["batluc", "┐(°ヮ°)┌", "vo", ""], ["batluc", "(눈_눈;)", "chiuroi", ""], ["nhat", "(・_・)", "nhat", ""], ["nhat", "(￣～￣)", "chan", ""], ["nhat", "( ˘_˘ )", "hoihung", ""], ["nhat", "(-_-)", "tho", ""], ["nhat", "(ㆆ_ㆆ)", "lanhnhat", ""], ["nhat", "( ´_ゝ`)", "uh", ""], ["nhat", "(￣ω￣)", "mac", ""], ["nhat", "(°ー°〃)", "kemhung", ""], ["nhat", "( ･_･)", "um", ""], ["nhat", "(°_°)", "ohm", ""], ["nhat", "( ˙_˙ )", "ok", ""], ["nhat", "(・ω・)", "vay", ""], ["nhat", "( ._.)", "im", ""], ["nhat", "(￣o￣)", "ho", ""], ["nhat", "( ﾟ∀ﾟ)", "ua", ""], ["nhat", "(　´_ﾉ` )", "thoiduoc", ""], ["nhat", "(‐_‐)", "lanhtanh", ""], ["nhat", "(　-_･)", "lieumat", ""], ["nhat", "(•_•)", "trotro", ""], ["nhat", "( ´ー`)", "hm", ""], ["nhat", "(-ω-)", "lim", ""], ["nhat", "(´-`)", "hmm", ""], ["nhat", "(°∀°)", "ui", ""], ["nhat", "( ˘ω˘ )", "tanh", ""], ["nhat", "(￣､￣)", "hoi", ""], ["nhat", "(　･ὢ･ )", "uhm", ""], ["nhat", "(ʘ_ʘ)", "cung", ""], ["nhat", "( ˘ー˘ )", "thanthan", ""], ["nhat", "( -_-)", "uhh", ""], ["nhat", "(・-・)", "ko", ""], ["nhat", "(　ﾟ_ﾟ)", "nhinnhin", ""], ["nhat", "(￣_￣ )", "nhatnhat", ""], ["nhat", "( ˙ˍ˙ )", "lacloi", ""], ["nhat", "(°-°)", "oo", ""], ["nhat", "( ´･･)", "xuoi", ""], ["nhat", "(￣д￣)", "eo", ""], ["nhat", "(⊙ˍ⊙)", "trongkhong", ""], ["nhat", "(-_-)ﾉ", "ukm", ""], ["yeu", "(っ˘з(˘⌣˘ )", "hon", ""], ["yeu", "(づ｡◕‿‿◕｡)づ", "om", ""], ["yeu", "(♡˙︶˙♡)", "yeu", ""], ["yeu", "(´｡• ᵕ •｡`) ♡", "thuong", ""], ["yeu", "(灬º‿º灬)♡", "say", ""], ["yeu", "(つ≧▽≦)つ", "nhaovao", ""], ["yeu", "(｡♥‿♥｡)", "metyeu", ""], ["yeu", "(*˘︶˘*).｡.:*♡", "ngot", ""], ["yeu", "(っ´▽`)っ", "nungninh", ""], ["yeu", "(｡•ㅅ•｡)♡", "nung", ""], ["yeu", "(´∀｀)♡", "yeumen", ""], ["yeu", "(っ´ω`)ﾉ(╥ω╥)", "doanh", "giọng dỗ dành, an ủi dịu dàng"], ["yeu", "(˘³˘)♥", "chut", ""], ["yeu", "(♡μ_μ)", "thich", ""], ["yeu", "(*˘︶˘*)", "hanhphuc", ""], ["yeu", "(ღ˘⌣˘ღ)", "nhonho", ""], ["yeu", "(◍•ᴗ•◍)❤", "yeuqua", ""], ["yeu", "( ˘⌣˘)♡(˘⌣˘ )", "capdoi", ""], ["yeu", "(｡・ω・｡)ﾉ♡", "guiyeu", ""], ["yeu", "(✿ ♥‿♥)", "menmo", ""], ["yeu", "♡( ◡‿◡ )", "diudang", ""], ["yeu", "(つ✧ω✧)つ", "doiom", ""], ["yeu", "(⊃｡•́‿•̀｡)⊃", "omchat", ""], ["yeu", "(灬♥ω♥灬)", "meman", ""], ["yeu", "(*♡∀♡)", "thichqua", ""], ["yeu", "(￣ε￣〃)ｂ", "hun", ""], ["yeu", "( ˘ ³˘)♥", "hunnhe", ""], ["yeu", "(◕‿◕)♡", "dangyeu", ""], ["yeu", "(っ ᵔ◡ᵔ)っ", "omnhe", ""], ["yeu", "(っ•ω•)っ ♥", "tangtim", ""], ["yeu", "(｡♡‿♡｡)", "yeuyeu", ""], ["yeu", "(*/∇＼*)♡", "thenyeu", ""], ["yeu", "( ˘ ³˘)ღ", "chutchut", ""], ["yeu", "(っ˘з(O.O )", "hondot", "giọng tình tứ, bất ngờ hôn trộm"], ["yeu", "(ღ˘ω˘ღ)", "thuongthuong", ""], ["yeu", "(*ﾉ∀`*)♡", "metmet", ""], ["yeu", "(♡°▽°♡)", "sayyeu", ""], ["yeu", "(｡•̀ᴗ-)♡", "nhayyeu", ""], ["yeu", "(っ◔◡◔)っ ♥", "guitim", ""], ["yeu", "( ◜‿◝ )♡", "ben", ""], ["ngac", "(⊙_⊙)", "ngac", ""], ["ngac", "Σ(°ロ°)", "soc", ""], ["ngac", "(°o°)", "o", ""], ["ngac", "(ﾟдﾟ；)", "hoang", ""], ["ngac", "w(°ｏ°)w", "troioi", ""], ["ngac", "(;ﾟДﾟ)", "sohai", "giọng sợ hãi, run rẩy"], ["ngac", "(〇_ｏ)", "khotin", ""], ["ngac", "Σ(ﾟДﾟ；≡；ﾟдﾟ)", "cuong", "giọng hốt hoảng, cuống quýt"], ["ngac", "(O_O)", "tron", ""], ["ngac", "(o_O)", "lamo", ""], ["ngac", "Σ(ﾟロﾟ)", "giatminh", ""], ["ngac", "(°ロ°) !", "oe", ""], ["ngac", "(ﾟoﾟ;)", "hoanghon", ""], ["ngac", "(⊙ω⊙)", "tronmat", ""], ["ngac", "(・□・;)", "oi", ""], ["ngac", "Σ(っ °Д °;)っ", "chetchua", "giọng hốt hoảng, cuống quýt"], ["ngac", "(゜゜)", "hoho", ""], ["ngac", "( ꒪Д꒪)ノ", "khiep", ""], ["ngac", "(*ﾟﾛﾟ)", "waa", ""], ["ngac", "(ʘᗩʘ')", "ohmy", ""], ["ngac", "(☉｡☉)!", "batngo", ""], ["ngac", "(⊙＿⊙')", "dungminh", ""], ["ngac", "Σ(°△°|||)", "runso", "giọng sợ hãi, run rẩy"], ["ngac", "(ﾟДﾟ)", "nani", ""], ["ngac", "(;° ロ°)", "choang", ""], ["ngac", "(⊙.☉)7", "khohieu", "giọng ngơ ngác, khó hiểu"], ["ngac", "(O.O)", "sung", ""], ["ngac", "(;ﾟ∀ﾟ)", "hihoang", ""], ["ngac", "(⊙ꇴ⊙)", "hahoc", ""], ["ngac", "(ﾟ⊿ﾟ)", "hez", ""], ["ngac", "Σ(￣□￣;)", "oimeoi", ""], ["ngac", "(＠_＠)", "loanxa", ""], ["ngac", "(⊙△⊙)", "tronxoe", ""], ["ngac", "Σ(⊙▽⊙\")", "batngoqua", ""], ["ngac", "(ﾟロﾟ;)", "chetroi", ""], ["ngac", "(⊙０⊙)", "hamoi", ""], ["ngac", "(ﾟ∀ﾟ)!", "aha", ""], ["ngac", "Σ(O_O;)", "cainay", ""], ["gian", "(╬ಠ益ಠ)", "gian", ""], ["gian", "(＃｀Д´)", "quat", ""], ["gian", "(ノಠ益ಠ)ノ彡┻━┻", "latban", "giọng điên tiết, bùng nổ"], ["gian", "(｀皿´＃)", "tuc", ""], ["gian", "ヽ(`⌒´メ)ノ", "cau", ""], ["gian", "(凸ಠ益ಠ)凸", "chui", ""], ["gian", "(╯°□°）╯︵ ┻━┻", "hatban", ""], ["gian", "(¬_¬\")", "bucminh", ""], ["gian", "(ノ｀Д´)ノ", "phatdien", ""], ["gian", "(╬ Ò ‸ Ó)", "nghienrang", ""], ["gian", "(〃＞＿＜;〃)", "bucboi", ""], ["gian", "٩(╬ʘ益ʘ╬)۶", "noxung", ""], ["gian", "(ꐦ ಠ皿ಠ )", "gamghe", ""], ["gian", "(╯‵□′)╯︵┻━┻", "nembay", "giọng điên tiết, bùng nổ"], ["gian", "(ﾒ` ﾛ ´)︻デ═一", "bansung", "giọng giận điên, muốn xử lý ngay"], ["gian", "(＃`皿´)", "gatgong", ""], ["gian", "(╬≖_≖)", "nhinxeo", ""], ["gian", "(`Д´)", "het", ""], ["gian", "(҂ `з´ )", "xantay", ""], ["gian", "ヽ(#`Д´)ﾉ", "giaychan", ""], ["gian", "(╬`益´)", "nghienmat", ""], ["gian", "凸(｀⌒´メ)凸", "caumat", ""], ["gian", "(ﾉಥ益ಥ)ﾉ", "uatuc", "giọng uất ức, tức phát khóc"], ["gian", "(｀ー´)", "khochiu", ""], ["gian", "(*｀へ´*)", "cauco", ""], ["gian", "(ﾟДﾟ#)", "gat", ""], ["gian", "ヽ(`Д´)ﾉ", "omtoi", ""], ["gian", "(╬￣皿￣)", "giannhe", ""], ["gian", "(╬￣ー￣)", "ngamgian", ""], ["gian", "(╬゜▽゜)", "cuoigiandu", ""], ["gian", "ヽ(ｏ`皿′ｏ)ﾉ", "dapban", ""], ["gian", "٩(ఠ益ఠ)۶", "gaogao", ""], ["gian", "(╬⓪益⓪)", "trongmat", ""], ["gian", "( ｀ε´ )ﾉ", "mangma", ""], ["gian", "(ﾉ｀□´)ﾉ⌒┻━┻", "quaban", "giọng điên tiết, bùng nổ"], ["gian", "(╬▔皿▔)╯", "xongvao", ""], ["gian", "(◣д◢)", "gamthet", ""], ["gian", "(＃￣ω￣)", "kiemche", ""], ["nghich", "(｡•̀ᴗ-)✧", "nhaymat", ""], ["nghich", "( ´ ▽ ` )ﾉ", "treu", ""], ["nghich", "(≖‿≖)", "gianxao", ""], ["nghich", "(ꈍᴗꈍ)", "cuoitit", ""], ["nghich", "( ˘ ³˘)", "huyt", ""], ["nghich", "(￣▽￣)ノ", "chao", ""], ["nghich", "ψ(｀∇´)ψ", "quy", "giọng tinh quái, có âm mưu"], ["nghich", "(•̀ᴗ•́)و", "choi", ""], ["nghich", "(・ω<)", "wink", ""], ["nghich", "(^_-)", "nhaynhe", ""], ["nghich", "(^_−)☆", "nhaysao", ""], ["nghich", "(๑˃̵ᴗ˂̵)و", "xung", ""], ["nghich", "(｡•̀ᴗ•́｡)", "lemlinh", ""], ["nghich", "(￣▽￣)ゞ", "okela", ""], ["nghich", "(⌐■‿■)", "ngauqua", ""], ["nghich", "(　＾∇＾)ﾉ♪", "hatho", ""], ["nghich", "( ´艸｀)", "nhincuoi", ""], ["nghich", "(*≧艸≦)", "bummieng", ""], ["nghich", "(≧∇≦)/", "hohe", ""], ["nghich", "(ᵔ◡ᵔ)", "cuoiranh", ""], ["nghich", "(︶ω︶)", "gianmat", ""], ["nghich", "( ˘ ³˘)ノ°ﾟº❍｡", "thoibong", ""], ["nghich", "(￣▽￣*)ゞ", "cheche", ""], ["nghich", "(`∀´)Ψ", "quyquai", "giọng tinh quái, có âm mưu"], ["nghich", "(ﾉ≧∀≦)ﾉ", "nhanhnhau", ""], ["nghich", "(•ө•)♡", "chu", ""], ["nghich", "(-‿◦☀)", "nhayloe", ""], ["nghich", "ᕕ( ᐛ )ᕗ", "luot", ""], ["nghich", "(¬‿¬)b", "cungduoc", ""], ["nghich", "ヽ(￣ω￣(￣ω￣〃)ゝ", "chongchenh", ""], ["nghich", "(*￣▽￣)ノ", "lacla", ""], ["nghich", "(≧▽≦)ゞ", "duadua", ""], ["nghich", "( ´∀｀)ﾉ", "treunhe", ""], ["nghich", "(ꈍ◡ꈍ)", "tittit", ""], ["nghich", "(ㆁωㆁ)", "ngoaa", ""], ["nghich", "( ･ิз･ิ)", "phiu", ""], ["nghich", "( ´з｀)ﾉ", "hunggio", ""], ["nghich", "(°∀°)b", "oknha", ""], ["tutin", "( •̀ ω •́ )✧", "tutin", ""], ["tutin", "(￣^￣)ゞ", "venh", ""], ["tutin", "( ˘ ɜ˘) ♬♪♫", "huytsao", ""], ["tutin", "(￣▽￣)b", "good", ""], ["tutin", "(•̀o•́)ง", "manh", ""], ["tutin", "ᕦ(ò_óˇ)ᕤ", "lucsi", ""], ["tutin", "( ˙▿˙ )✧", "toasang", ""], ["tutin", "(◔‿◔)✧", "tinhkhon", ""], ["tutin", "(￣ω￣)ノ", "dochi", ""], ["tutin", "(*￣▽￣)b", "dinhcao", ""], ["tutin", "( ´ ▽ ` )b", "okluon", ""], ["tutin", "(＾ω＾)b", "dinh", ""], ["tutin", "d(￣◇￣)b", "tuyetvoi", ""], ["tutin", "(ノ￣ー￣)ノ", "thongtha", ""], ["tutin", "( ・ิω・ิ)", "laudieu", ""], ["tutin", "┌( ಠ‿ಠ)┘", "tudac", ""], ["tutin", "(─‿‿─)", "tumoan", "giọng tự mãn, hài lòng với bản thân"], ["tutin", "(⌐▀͡ ̯ʖ▀)", "trum", ""], ["tutin", "(￣‿￣)", "bietthua", ""], ["tutin", "(￣∀￣)", "dieu", ""], ["tutin", "(￣ー￣)ゞ", "chuyennho", ""], ["tutin", "( ￣ー￣)σ", "chiday", ""], ["tutin", "(⌐□_□)", "deokinh", ""], ["tutin", "(*￣ー￣)ﾉ", "dongchao", ""], ["tutin", "(•̀ᴗ•́)✧", "tutinnhe", ""], ["tutin", "( ･`ω･´)", "quyetchac", ""], ["tutin", "٩(ˊᗜˋ)و", "chacchan", ""], ["tutin", "(ง ͠° ͟ل͜ ͡°)ง", "tayto", ""], ["tutin", "(⌐■_■)✧", "chatlu", ""], ["tutin", "(￣‐￣)ゞ", "camket", ""], ["tutin", "( ¬‿¬)b", "giaoduoc", ""], ["tutin", "(⇀‿↼)", "tubong", ""], ["so", "(((；ꏿ_ꏿ；)))", "runlay", ""], ["so", "(;´Д`)", "lolang", ""], ["so", "(゜Д゜;)", "khiepso", ""], ["so", "(;;;*_*)", "runrun", ""], ["so", "(ﾟ□ﾟ;)", "thatkinh", ""], ["so", "(◎_◎;)", "chongmat", ""], ["so", "(꒪⌓꒪)", "kinhhai", ""], ["so", "(;ω;)", "sokhoc", ""], ["so", "＼(〇_ｏ)／", "cuuvoi", ""], ["so", "(っ°Д°;)っ", "lui", ""], ["so", "(｡ŏ_ŏ)", "ede", ""], ["so", "(;￣Д￣)", "lo", ""], ["so", "(・_・;)", "bonchon", ""], ["so", "(；・∀・)", "rungminh", ""], ["so", "(⊙﹏⊙)", "hoangso", ""], ["so", "(><)", "nhammat", ""], ["so", "(ŏ_ŏ)", "nhonhut", ""], ["so", "(つД｀)", "bierroi", ""], ["so", "(⑉⊙ȏ⊙)", "thot", ""], ["so", "(ノωヽ)", "bitmatso", ""], ["so", "(;ﾟДﾟ)ﾉ", "cuutoi", ""], ["so", "(((ﾟДﾟ;)))", "runcamcap", ""], ["so", "(；ﾟдﾟ)", "thotminh", ""], ["so", "(〒﹏〒)", "sokhiep", ""], ["so", "(;O;)", "hetvia", ""], ["so", "ヽ(;▽;)ノ", "chaytron", ""], ["so", "(⊙_⊙)ﾉ", "rutlui", ""], ["so", "(＞﹏＜)", "sothat", ""], ["so", "(((゜Д゜;)))", "runbuot", ""], ["so", "(;´༎ຶД༎ຶ`)", "khocso", ""], ["so", "(ﾟﾍﾟ;)", "hoilo", ""], ["so", "(꒪ȏ꒪)", "hoangday", ""], ["met", "(－_－) zzZ", "ngu", ""], ["met", "(∪｡∪)｡｡｡zzZ", "ngusay", ""], ["met", "(￣o￣) zzZZzzZZ", "ngay", ""], ["met", "( ˘ω˘ )ｽﾔｧ", "ngungon", ""], ["met", "(＿ ＿*) Z z z", "gucxuong", ""], ["met", "(-_-)zzz", "ngugat", ""], ["met", "(´〜｀*) zzz", "ngap", ""], ["met", "(ᴗ˳ᴗ)", "limdim", ""], ["met", "(´ヘ`;)", "kiet", ""], ["met", "(×_×)", "guc", ""], ["met", "(x_x)", "chetmet", ""], ["met", "(＿　＿|||)", "sup", ""], ["met", "(=ω=;)", "uoai", ""], ["met", "(¦3[▓▓]", "nambep", ""], ["met", "(っ´ω｀)っ", "luoi", ""], ["met", "(+_+)", "choangvang", ""], ["met", "(@_@)", "hoamat", ""], ["met", "(´ε｀；)", "thodai", ""], ["met", "(￣ρ￣)..zzZZ", "chayrai", ""], ["met", "(⊃‿⊂)", "thiep", ""], ["met", "( ˘o˘ )", "ngapnhe", ""], ["met", "_(:3」∠)_", "namdai", "giọng lười biếng, nằm ườn"], ["met", "(*_ _)人", "xinngu", ""], ["met", "(￣ー￣)zzz", "nguroi", ""], ["met", "(=_=)zzz", "ngulim", ""], ["met", "(-.-)Zzz", "ngumet", ""], ["met", "(´-ω-`)zz", "ngunhe", ""], ["met", "(ㅠ﹏ㅠ)", "duoisuc", ""], ["met", "(´-﹏-`；)", "thoho", ""], ["met", "(×﹏×)", "guctai", ""], ["met", "(꒦ິ⌓꒦ີ)", "omroi", "giọng mệt mỏi, đau ốm"], ["met", "(+.+)", "chongchanh", ""], ["met", "(￣□￣)zzz", "ngungu", ""], ["boiroi", "(・・ ) ?", "gi", ""], ["boiroi", "(・・?)", "sao", ""], ["boiroi", "(￢､￢;)", "phanvan", ""], ["boiroi", "(゜-゜)", "ngoac", ""], ["boiroi", "(；一ω一||)", "roi", ""], ["boiroi", "(゜。゜)", "ngoxo", ""], ["boiroi", "(⊙_☉)", "dauhoi", ""], ["boiroi", "(￣～￣;)", "nghinghi", ""], ["boiroi", "(ーー゛)", "dangnghi", ""], ["boiroi", "(；゜０゜)", "hamieng", ""], ["boiroi", "(ˇ_ˇ’)", "bankhoan", ""], ["boiroi", "( ˘・з・)", "nhamtinh", ""], ["boiroi", "(・・;)ゞ", "luongtung", ""], ["boiroi", "(｡･ˇ_ˇ･｡)", "suytu", ""], ["boiroi", "(°ヘ°)", "chaumay", ""], ["boiroi", "( ・◇・)？", "hoingo", ""], ["boiroi", "(￣‥￣;)", "nande", ""], ["boiroi", "Σ(・_・;)", "lahoac", ""], ["boiroi", "(・o・)?", "ha", ""], ["boiroi", "( ・ω・)?", "thacmac", ""], ["boiroi", "(　･ิω･ิ)", "suytinh", ""], ["boiroi", "(◑_◐)", "daodao", ""], ["boiroi", "(´･_･`)", "luongly", ""], ["boiroi", "(・・?)ﾉ", "hoinho", ""], ["boiroi", "(゜_゜>)", "ngonghieng", ""], ["boiroi", "(・_・?)", "lasao", ""], ["boiroi", "(￣ヘ￣)?", "quainhi", ""], ["boiroi", "(・ ・;)", "ngolang", ""], ["boiroi", "(；・_・)?", "hoicham", ""], ["boiroi", "( ˘・_・˘)", "nghingoi", ""], ["boiroi", "(。・_・。)?", "ngacngoe", ""], ["boiroi", "(?_?)", "hieukhong", ""], ["boiroi", "(゜ロ゜;)?", "gico", ""], ["xinloi", "m(_ _)m", "xinloi", ""], ["xinloi", "(シ_ _)シ", "cuichao", ""], ["xinloi", "<(_ _)>", "camon", ""], ["xinloi", "(｡-人-｡)", "nanni", ""], ["xinloi", "(人´∀`)", "camonnhe", ""], ["xinloi", "(m´・ω・｀)m", "xintha", ""], ["xinloi", "m(｡≧ｴ≦｡)m", "vanxin", ""], ["xinloi", "(｡•́ - •̀｡)", "aynay", ""], ["xinloi", "(人 •͈ᴗ•͈)", "xinxin", ""], ["xinloi", "(っ´ω`c)", "bietloi", ""], ["xinloi", "(｡ᵕ ᵕ｡)", "chanthanh", ""], ["xinloi", "ヾ(＿ ＿*)", "thongcam", ""], ["xinloi", "(*´∀`)ゞ", "tks", ""], ["xinloi", "(ᴗ͈ˬᴗ͈)ꕤ", "tanghoa", ""], ["xinloi", "m(._.)m", "nhanloi", ""], ["xinloi", "(〃・ω・〃)ゞ", "ngaicamon", ""], ["xinloi", "＿|￣|○", "quylay", ""], ["xinloi", "orz", "orz", ""], ["xinloi", "( ˘͈ ᵕ ˘͈♡)", "bieton", ""], ["xinloi", "(*・ω・)ﾉ", "vangoi", ""], ["xinloi", "(￣ー￣;)ゞ", "loiminh", ""], ["xinloi", "(´；ω；)人", "nuoclan", ""], ["xinloi", "(｡•́︿•̀｡)ゞ", "loilam", ""], ["xinloi", "m(_ _;)m", "xinloinhe", ""], ["xinloi", "(ノ_<)ゞ", "hoihan", ""], ["xinloi", "(シ. .)シ", "cuithap", ""], ["xinloi", "(´；ω；`)ゞ", "xucdongcam", ""], ["xinloi", "(*-人-)", "caunguyen", ""], ["xinloi", "(人 •́ ω •̀ )", "xinnhe", ""], ["xinloi", "(*_ _)ﾉ", "kinhchao", ""], ["xinloi", "(*ᴗ͈ˬᴗ͈)ꕤ*.ﾟ", "tanghoanhe", ""], ["xinloi", "(⁄ ⁄•⁄ω⁄•⁄ ⁄)ゞ", "ngaixinloi", ""], ["quyettam", "٩(๑•̀ω•́๑)۶", "quyettam", ""], ["quyettam", "(ง •̀_•́)ง", "thachdau", ""], ["quyettam", "(｀・ω・´)", "nghiemtuc", ""], ["quyettam", "٩(•̀ᴗ•́)۶", "hanghai", ""], ["quyettam", "(ง'̀-'́)ง", "danhnhau", ""], ["quyettam", "ᕙ(⇀‸↼‶)ᕗ", "gonghet", ""], ["quyettam", "(ﾉ>ω<)ﾉ", "xungphong", ""], ["quyettam", "＼(￣▽￣)／", "covu", ""], ["quyettam", "٩(◕‿◕｡)۶", "lenthoi", ""], ["quyettam", "(｀へ´)≡3", "hamho", ""], ["quyettam", "(•̀ω•́ )ゞ", "ro", ""], ["quyettam", "(ﾉ`Д´)ﾉ彡", "lamthoi", ""], ["quyettam", "ᕦ(ò_ó)ᕤ", "tapgym", ""], ["quyettam", "( •̀ᴗ•́ )و ̑̑", "cogang", ""], ["quyettam", "(ノ・∀・)ノ", "dithoi", ""], ["quyettam", "＼(◎o◎)／", "tuyet", ""], ["quyettam", "＼(^o^)／", "banzai", ""], ["quyettam", "(｀∀´)ゞ", "tuanlenh", ""], ["quyettam", "(ง ˙o˙)ว", "chienluon", ""], ["quyettam", "( ｀ー´)ノ", "batdau", ""], ["quyettam", "٩(ˊ〇ˋ*)و", "sansang", ""], ["quyettam", "(ﾒ｀ﾛ´)/", "cocong", ""], ["quyettam", "٩(๑`^´๑)۶", "gonglen", ""], ["quyettam", "(ง •̀ω•́)ง✧", "chienthoi", ""], ["quyettam", "ᕙ(`▿´)ᕗ", "khoeroi", ""], ["quyettam", "(۶•̀ᴗ•́)۶", "xongpha", ""], ["quyettam", "＼(•̀ω•́)／", "tienlen", ""], ["quyettam", "( •̀ω•́ )σ", "chitoi", ""], ["quyettam", "(ﾉ･ω･)ﾉ", "lamlien", ""], ["quyettam", "٩( ᐛ )و", "covuvui", ""], ["quyettam", "(งಠ_ಠ)ง", "dauden", ""], ["quyettam", "ᕦ(ò ᴥ ó)ᕥ", "giuvung", ""], ["thu", "ᵔ(oo)ᵔ", "bo", ""], ["thu", "(=^･ω･^=)", "meo", ""], ["thu", "(^・ω・^ )", "meomeo", ""], ["thu", "ฅ^•ﻌ•^ฅ", "meocao", ""], ["thu", "(=①ω①=)", "meomo", ""], ["thu", "(ΦωΦ)", "meorinh", ""], ["thu", "ʕ•ᴥ•ʔ", "gau", ""], ["thu", "ʕ￫ᴥ￩ʔ", "gaucon", ""], ["thu", "ʕっ•ᴥ•ʔっ", "gauom", ""], ["thu", "(ᵔᴥᵔ)", "gaucute", ""], ["thu", "U・ᴥ・U", "cho", ""], ["thu", "(◕ᴥ◕ʋ)", "cun", ""], ["thu", "▼・ᴥ・▼", "chocon", ""], ["thu", "(・⊝・)", "chim", ""], ["thu", "( ・ε・)", "ga", ""], ["thu", "(｀(●●)´)", "heo", ""], ["thu", "(ᵔ(●●)ᵔ)", "heocon", ""], ["thu", "／(･ × ･)＼", "thocon", ""], ["thu", "(＾• ω •＾)", "meoxinh", ""], ["thu", "(∪･ω･)", "chongoan", ""], ["thu", "くコ:彡", "muc", ""], ["thu", "ᓚᘏᗢ", "meonam", ""], ["thu", "(V)(;,,;)(V)", "cua", ""], ["thu", "(•ㅅ•)", "thonho", ""], ["thu", "(=ↀωↀ=)", "meotron", ""], ["thu", "(=｀ω´=)", "meocau", ""], ["thu", "(^._.^)ﾉ", "meochao", ""], ["thu", "ฅ(^・ω・^ฅ)", "meovuot", ""], ["thu", "ʕ•̀ω•́ʔ✧", "gaungau", ""], ["thu", "ʕ´•ᴥ•`ʔ", "gaubuon", ""], ["thu", "ʕ ꈍᴥꈍʔ", "gaungu", ""], ["thu", "U^ェ^U", "chovui", ""], ["thu", "∪･ω･∪", "choxinh", ""], ["thu", "(・ө・)", "chimse", ""], ["an", "(っ˘ڡ˘ς)", "ngon", ""], ["an", "( ˘▽˘)っ♨", "nong", ""], ["an", "(*´ڡ`●)", "them", ""], ["an", "(￣﹃￣)", "nuocmieng", ""], ["an", "(*´з`)口ﾟ｡ﾟ口(・∀・ )", "canly", ""], ["an", "(〃￣ω￣〃)ゞ", "no", ""], ["an", "( ˘▽˘)っ旦", "uongtra", ""], ["an", "(ღ˘ڡ˘ღ)", "ngonqua", ""], ["an", "(っ˘ڡ˘)っ", "moian", ""], ["an", "( •́ ﹃ •̀ )", "doibung", ""], ["an", "(´・ω・)っ由", "quatang", ""], ["an", "(˘ڡ˘)", "nemthu", ""], ["an", "(￣ｰ￣)旦", "nhapngum", ""], ["an", "(*´▽`)_旦~~", "cafe", ""], ["an", "( o˘◡˘o) ┌iii┐", "sinhnhat", ""], ["an", "( ˘ ³˘)♨", "thoinong", ""], ["an", "(*ﾟ∀ﾟ)っ旦", "moinuoc", ""], ["an", "(〃￣︶￣)人(￣︶￣〃)", "canhau", ""], ["an", "(￣ρ￣)", "thamthem", ""], ["an", "( ˙༥˙ )", "nhai", ""], ["an", "(๑´ڡ`๑)", "liem", ""], ["an", "(⌒▽⌒)♨", "annong", ""], ["an", "(っ´ڡ`c)", "anngon", ""], ["an", "(*￣¬￣)", "liemmep", ""], ["an", "ヽ(＾Д＾)ﾉ旦", "lyto", ""], ["an", "( ˘ڡ˘)♡", "ngonlam", ""], ["an", "(*´ω`)o旦", "trasua", ""], ["an", "(っ˘▽˘)っ", "choan", ""], ["an", "( ﾟдﾟ)つ旦", "mangnuoc", ""], ["an", "(〃´〇`〃)", "hamtham", ""], ["an", "(っ’ヮ’c)", "themqua", ""], ["an", "(ノ´ヮ`)ノ旦", "nangly", ""], ["chao", "(・ω・)ノ", "hi", ""], ["chao", "ヾ(・ω・*)", "hello", ""], ["chao", "(^-^)/", "chaoban", ""], ["chao", "ヾ(＾-＾)ノ", "chaoca", ""], ["chao", "( ﾟ▽ﾟ)/", "yo", ""], ["chao", "ヾ(☆▽☆)", "chaoxinh", ""], ["chao", "(ﾉ^∇^)", "chaoem", ""], ["chao", "(•◡•)/", "chaonhe", ""], ["chao", "(＾０＾)ノ", "bye", ""], ["chao", "( ´ ∀ `)ノ～ ♡", "byebye", ""], ["chao", "(｡･ω･｡)ﾉ", "pp", ""], ["chao", "(T_T)/~~~", "luuluyen", "giọng lưu luyến, không nỡ chia tay"], ["chao", "(￣▽￣)/♫•*¨*•.¸¸♪", "chaohat", ""], ["chao", "(ﾉ´∀｀*)ﾉ", "denroi", ""], ["chao", "(・∀・)ノ", "alo", ""], ["chao", "(^_^)/~", "hengap", ""], ["chao", "(*ˊᵕˋ*)ﾉ", "chaosang", ""], ["chao", "(ᵔ◡ᵔ)ノ", "chaokhe", ""], ["chao", "(*￣0￣)ノ", "eyy", ""], ["chao", "( ^_^)／", "chaokhach", ""], ["chao", "ヾ(°∇°*)", "oikia", ""], ["chao", "(*^▽^)/", "chaochao", ""], ["chao", "ヾ(^ω^*)", "halo", ""], ["chao", "(・ω・)ﾉ~", "bai", ""], ["chao", "(´・ω・)ﾉ", "chaonha", ""], ["chao", "ヾ(*´∀｀*)ﾉ", "chaovui", ""], ["chao", "( ´ ∀ `)ﾉ", "chaobe", ""], ["chao", "(｡･∀･)ﾉﾞ", "heyo", ""], ["chao", "(￣ー￣)ﾉ", "chaothoi", ""], ["chao", "ヾ(￣▽￣)", "chaonhanh", ""], ["chao", "(＾▽＾)ノ", "chaoanh", ""], ["div", "ᶻ 𝗓 𐰁ᶻ 𝗓 𐰁ᶻ 𝗓 𐰁", "ngancach1", "", true], ["div", "°❀⋆.ೃ࿔*:･°❀⋆.ೃ࿔*:･", "ngancach2", "", true], ["div", "✦•┈๑⋅⋯ ⋯⋅๑┈•✦", "ngancach3", "", true], ["div", "﹌﹌﹌﹌﹌﹌﹌﹌", "ngancach4", "", true], ["div", "── ⋆⋅𖤓⋅⋆ ──", "ngancach5", "", true], ["div", "𓆝 𓆟 𓆞 𓆝 𓆟", "ngancach6", "", true], ["div", "────۶ৎ────", "ngancach7", "", true], ["div", ". ܁₊ ⊹ . ܁ ⟡ ܁ . ⊹ ₊ ܁", "ngancach8", "", true], ["div", "─── ⋆⋅☆⋅⋆ ───", "ngancach9", "", true], ["div", "⋅•⋅⊰∙∘☽༓☾∘∙⊱⋅•⋅", "ngancach10", "", true], ["div", "༺═────────────═༻", "ngancach11", "", true], ["div", "─── ･ ｡ﾟ☆: *.☽ .* :☆ﾟ. ───", "ngancach12", "", true]];

  // ==================== 6. CẤU HÌNH MẶC ĐỊNH (GRIMOIRE PERSONAL) ====================
  const PERSONAL_HUB_PINS = ['lag', 'pip', 'drafts', 'shareLink', 'upd'];
  const DEFAULT_CFG = {
    skin: 'grimoire',
    theme: 'monotone-bw',
    cat: {
      theme: 'y2k', palette: 'original',
      custom: { p: '#7CC8EA', c: '#FFFFFF', s: '#FFFDF0', b: '#F6F9FC', a: '#F58FAA' },
      bgStyle: 'y2k', bqStyle: 'y2k', codeStyle: 'y2k', artStyle: 'pixel',
      opacity: 0.92, codeOpacity: 0.90, bgDim: 0.14,
      bordered: true, shadowed: true, showTurnAvatar: true,
      userPickedFont: false, userPickedHeadFont: false, userPickedCodeFont: false
    },
    y2k: {
      theme: 'y2k-xp-blue', frameMode: 'os_win', boxStyle: 'os_win',
      custom: { p: '#5B8DEF', c: '#FFFFFF', s: '#E8F0FE', b: '#DCE4F2', a: '#2563EB' },
      bgStyle: 'grid', chatBgStyle: 'solid',
      opacity: 0.85, bgDim: 0.22,
      bordered: true, rounded: false, shadowed: true, showTurnAvatar: true
    },
    dreamcore: {
      branch: 'lab', glitchLvl: 'mid', asymmetric: true, scanlines: true,
      tickerBar: true, turnFooter: true, showTurnAvatar: false,
      opacity: 0.86, bgDim: 0.12, customBg: '', customPri: '', customAlert: ''
    },
    mode: 'auto',
    custom: { p: '#D4D4D8', c: '#111114', s: '#1C1C21', b: '#09090B', a: '#FAFAFA' },
    customText: '', customBold: '', customCode: '', customQuote: '', customEm: '', customMdBorder: '',
    bodyFont: 'lora', headFont: 'playfair', codeFont: 'quicksand-c',
    fontSize: 15.5, codeFontScale: 0.80, lineHeight: 1.8, letterSpacing: 0.2, paraGap: 0.8,
    bgPreset: 'night_moon', bgPattern: 'plain', useCustomBg: true,
    opacity: 0.58, bgOpacity: 0.94, bgDim: 0.22, bgBlur: 0,
    emphStyle: 'simple',
    showTurnSpeakers: false, showTurnNo: true,
    nameUser: 'Người lữ hành', nameAI: 'Người kể chuyện', castPos: 'topbar',
    antiLag: false, antiLagKeep: 8, antiLagAuto: true, antiLagAutoFold: true,
    turboRender: true, freezeSys: true, bgKeepAlive: true, idleSleep: true,
    introOn: true, fxEnabled: true, fxList: ['star'], fxDensity: 0.75,
    soundOn: true, soundType: 'typewriter', soundVol: 0.85,
    ttsEnabled: true, ttsVoice: '', ttsRate: 1.0, ttsPitch: 1.0, ttsVol: 1.0,
    showMobileScrubber: true, scrubberMode: 'mobile', pipSize: 'slim',
    uiMode: 'auto', density: 'standard', ctrlSize: 'standard', fxMode: 'auto', compactPrompt: false,
    kaoMode: 'insert', kaoTone: true, kaoAc: true, kaoAutoEscape: true, kaoQuickBtn: true,
    sysCmdAc: true, sysCmdAutoScan: false, cmdSubTab: 'main', userSheetUrl: '',
    draftRecovery: true, charLinkAuto: true, gmailLogAuto: true,
    pinnedHubPersonal: PERSONAL_HUB_PINS.slice(),
    showTurnActions: true, turnActPos: 'tap', turnActHover: true,
    partStyle: {
      quote: { style: 'inherit', colorMode: 'both', bg: '', bgAlpha: 22, weight: 600 },
      bold:  { style: 'inherit', colorMode: 'both', bg: '', bgAlpha: 22 },
      em:    { style: 'inherit', colorMode: 'both', bg: '', bgAlpha: 18 }
    },
    dialogueHighlight: 'always', readingProgress: true, readingStats: true, autoSaveProfile: true,
    splitModeColors: true, modeColors: { light: null, dark: null },
    fabOpacity: 0.90
  };

  let CFG = Object.assign({}, DEFAULT_CFG, Store.get(LS_CFG, {}));
  if (!CFG.custom || typeof CFG.custom !== 'object') CFG.custom = Object.assign({}, DEFAULT_CFG.custom);
  if (!Array.isArray(CFG.fxList)) CFG.fxList = ['star'];
  if (!SOUND_ITEMS[CFG.soundType]) CFG.soundType = 'typewriter';
  if (typeof CFG.skin !== 'string' || !CFG.skin) CFG.skin = 'grimoire';
  if (!THEMES.some(t => t.id === CFG.theme)) CFG.theme = 'monotone-bw';
  CFG.cat = Object.assign({}, DEFAULT_CFG.cat, (CFG.cat && typeof CFG.cat === 'object') ? CFG.cat : {});
  CFG.cat.custom = Object.assign({}, DEFAULT_CFG.cat.custom, (CFG.cat.custom && typeof CFG.cat.custom === 'object') ? CFG.cat.custom : {});
  if (!CAT_THEMES[CFG.cat.theme]) CFG.cat.theme = 'y2k';
  if (!CAT_PALETTES[CFG.cat.palette]) CFG.cat.palette = 'original';
  if (!CAT_BG_PATTERNS[CFG.cat.bgStyle]) CFG.cat.bgStyle = CAT_THEMES[CFG.cat.theme].defBg;
  if (!CAT_BOX_STYLES[CFG.cat.bqStyle]) CFG.cat.bqStyle = CAT_THEMES[CFG.cat.theme].defBq;
  if (!CAT_BOX_STYLES[CFG.cat.codeStyle]) CFG.cat.codeStyle = CAT_THEMES[CFG.cat.theme].defCode;
  if (!['pixel', 'vector'].includes(CFG.cat.artStyle)) CFG.cat.artStyle = 'pixel';

  CFG.y2k = Object.assign({}, DEFAULT_CFG.y2k, (CFG.y2k && typeof CFG.y2k === 'object') ? CFG.y2k : {});
  CFG.y2k.custom = Object.assign({}, DEFAULT_CFG.y2k.custom, (CFG.y2k.custom && typeof CFG.y2k.custom === 'object') ? CFG.y2k.custom : {});
  if (!Y2K_THEMES.some(t => t.id === CFG.y2k.theme)) CFG.y2k.theme = 'y2k-xp-blue';
  if (!Y2K_FRAME_MODES[CFG.y2k.frameMode]) CFG.y2k.frameMode = 'os_win';
  if (!Y2K_BOX_MODES[CFG.y2k.boxStyle]) CFG.y2k.boxStyle = 'os_win';
  if (!Y2K_BG_STYLES[CFG.y2k.bgStyle]) CFG.y2k.bgStyle = 'grid';
  if (!Y2K_CHAT_BG_STYLES[CFG.y2k.chatBgStyle]) CFG.y2k.chatBgStyle = 'solid';
  CFG.dreamcore = Object.assign({}, DEFAULT_CFG.dreamcore, (CFG.dreamcore && typeof CFG.dreamcore === 'object') ? CFG.dreamcore : {});
  if (!DREAMCORE_BRANCHES[CFG.dreamcore.branch]) CFG.dreamcore.branch = 'lab';
  if (!['off', 'soft', 'mid'].includes(CFG.dreamcore.glitchLvl)) CFG.dreamcore.glitchLvl = 'mid';

  if (CFG.emphStyle === 'wave') CFG.emphStyle = 'pencil';
  if (!EMPH_MODES[CFG.emphStyle]) CFG.emphStyle = 'simple';
  if (!PRESET_BGS[CFG.bgPreset]) CFG.bgPreset = 'night_moon';
  if (!BG_PATTERNS[CFG.bgPattern]) CFG.bgPattern = 'plain';
  CFG.bgBlur = clamp(parseFloat(CFG.bgBlur) || 0, 0, 24);
  CFG.bodyFont = sanitizeFontId('body', CFG.bodyFont);
  CFG.headFont = sanitizeFontId('head', CFG.headFont);
  CFG.codeFont = sanitizeFontId('code', CFG.codeFont);
  if (!['topbar', 'prompt', 'none'].includes(CFG.castPos)) CFG.castPos = 'topbar';
  CFG.antiLagKeep = Math.min(100, Math.max(2, parseInt(CFG.antiLagKeep, 10) || 8));
  if (!['auto', 'pc', 'mobile'].includes(CFG.uiMode)) CFG.uiMode = 'auto';
  if (!['minimal', 'standard', 'full'].includes(CFG.density)) CFG.density = 'standard';
  if (!['standard', 'large'].includes(CFG.ctrlSize)) CFG.ctrlSize = 'standard';
  if (!['auto', 'full', 'reduced'].includes(CFG.fxMode)) CFG.fxMode = 'auto';
  CFG.compactPrompt = !!CFG.compactPrompt;
  if (typeof CFG.kaoQuickBtn !== 'boolean') CFG.kaoQuickBtn = true;
  if (typeof CFG.kaoTone !== 'boolean') CFG.kaoTone = true;
  if (typeof CFG.kaoAc !== 'boolean') CFG.kaoAc = true;
  if (typeof CFG.kaoAutoEscape !== 'boolean') CFG.kaoAutoEscape = true;
  if (typeof CFG.sysCmdAc !== 'boolean') CFG.sysCmdAc = true;
  if (typeof CFG.sysCmdAutoScan !== 'boolean') CFG.sysCmdAutoScan = false;
  if (typeof CFG.draftRecovery !== 'boolean') CFG.draftRecovery = true;
  if (typeof CFG.charLinkAuto !== 'boolean') CFG.charLinkAuto = true;
  if (typeof CFG.gmailLogAuto !== 'boolean') CFG.gmailLogAuto = true;
  if (typeof CFG.userSheetUrl !== 'string') CFG.userSheetUrl = '';
  if (typeof CFG.showTurnActions !== 'boolean') CFG.showTurnActions = true;
  if (!['tap', 'both', 'top', 'bottom'].includes(CFG.turnActPos)) CFG.turnActPos = 'tap';
  if (typeof CFG.useCustomBg !== 'boolean') CFG.useCustomBg = true;
  if (!CFG.partStyle || typeof CFG.partStyle !== 'object') CFG.partStyle = JSON.parse(JSON.stringify(DEFAULT_CFG.partStyle));
  for (const pk of ['quote', 'bold', 'em']) {
    if (!CFG.partStyle[pk] || typeof CFG.partStyle[pk] !== 'object') CFG.partStyle[pk] = Object.assign({}, DEFAULT_CFG.partStyle[pk]);
    const pObj = CFG.partStyle[pk];
    if (pObj.style !== 'inherit' && !EMPH_MODES[pObj.style]) pObj.style = 'inherit';
    if (!['bg', 'both'].includes(pObj.colorMode)) pObj.colorMode = 'both';
    if (typeof pObj.bg !== 'string') pObj.bg = '';
    pObj.bgAlpha = Math.min(70, Math.max(6, parseInt(pObj.bgAlpha, 10) || (pk === 'em' ? 18 : 22)));
  }
  CFG.partStyle.quote.weight = Math.min(700, Math.max(400, parseInt(CFG.partStyle.quote.weight, 10) || 600));
  if (!['slim', 'mini', 'standard'].includes(CFG.pipSize)) CFG.pipSize = 'slim';
  if (!Array.isArray(CFG.pinnedHubPersonal)) CFG.pinnedHubPersonal = PERSONAL_HUB_PINS.slice();
  CFG.pinnedHubPersonal = CFG.pinnedHubPersonal.filter(k => PERSONAL_HUB_PINS.includes(k));
  if (!CFG.pinnedHubPersonal.length) CFG.pinnedHubPersonal = PERSONAL_HUB_PINS.slice();
  if (!['off', 'mobile', 'both'].includes(CFG.scrubberMode)) CFG.scrubberMode = CFG.showMobileScrubber ? 'mobile' : 'off';
  if (!['always', 'zen', 'off'].includes(CFG.dialogueHighlight)) CFG.dialogueHighlight = 'always';
  if (!CFG.modeColors || typeof CFG.modeColors !== 'object') CFG.modeColors = { light: null, dark: null };
  CFG.fabOpacity = clamp(typeof CFG.fabOpacity === 'number' ? CFG.fabOpacity : 0.90, 0.2, 1);
  CFG.codeFontScale = clamp(typeof CFG.codeFontScale === 'number' ? CFG.codeFontScale : 0.80, 0.65, 1);

  let LOOK_UNDO_STACK = Store.get('grim_lookUndo_v1', []);
  if (!Array.isArray(LOOK_UNDO_STACK)) LOOK_UNDO_STACK = [];
  const captureLookState = () => ({
    skin: CFG.skin, theme: CFG.theme, mode: CFG.mode,
    cat: JSON.parse(JSON.stringify(CFG.cat || DEFAULT_CFG.cat)),
    y2k: JSON.parse(JSON.stringify(CFG.y2k || DEFAULT_CFG.y2k)),
    dreamcore: JSON.parse(JSON.stringify(CFG.dreamcore || DEFAULT_CFG.dreamcore)),
    custom: JSON.parse(JSON.stringify(CFG.custom || {})),
    customText: CFG.customText, customBold: CFG.customBold, customCode: CFG.customCode,
    customQuote: CFG.customQuote, customEm: CFG.customEm, customMdBorder: CFG.customMdBorder,
    bgPreset: CFG.bgPreset, bgPattern: CFG.bgPattern, useCustomBg: CFG.useCustomBg,
    opacity: CFG.opacity, bgOpacity: CFG.bgOpacity, bgDim: CFG.bgDim, bgBlur: CFG.bgBlur,
    emphStyle: CFG.emphStyle, partStyle: JSON.parse(JSON.stringify(CFG.partStyle || DEFAULT_CFG.partStyle)),
    bodyFont: CFG.bodyFont, headFont: CFG.headFont, codeFont: CFG.codeFont,
    modeColors: JSON.parse(JSON.stringify(CFG.modeColors || { light: null, dark: null }))
  });
  function saveLookSnapshot(label = '') {
    try {
      const snap = captureLookState();
      const prev = LOOK_UNDO_STACK[0];
      if (prev && JSON.stringify(prev.state) === JSON.stringify(snap)) return;
      LOOK_UNDO_STACK.unshift({ ts: Date.now(), label, state: snap });
      if (LOOK_UNDO_STACK.length > 5) LOOK_UNDO_STACK.length = 5;
      Store.set('grim_lookUndo_v1', LOOK_UNDO_STACK);
    } catch (e) {}
  }
  function undoLastLook() {
    if (!LOOK_UNDO_STACK.length) { showToast('Chưa có lịch sử giao diện trước đó để hoàn tác.'); return false; }
    const item = LOOK_UNDO_STACK.shift();
    if (!item || !item.state) return false;
    Object.assign(CFG, item.state);
    saveCfg();
    Store.set('grim_lookUndo_v1', LOOK_UNDO_STACK);
    cleanupSkinArtifacts(); refreshAll(); scanPage(true);
    showToast('↩️ Đã hoàn tác giao diện trước đó!');
    return true;
  }

  let GRIM_PAUSED = false;
  function safeRun(modName, fn) {
    if (GRIM_PAUSED) return;
    try { return fn(); } catch (e) {}
  }

  let MY_KAO = Store.get('grim_myKao_v1', []);
  if (!Array.isArray(MY_KAO)) MY_KAO = [];
  MY_KAO = MY_KAO.map(item => {
    if (typeof item === 'string') return { f: item, cat: 'mine', kw: '', tone: '' };
    if (item && typeof item === 'object' && typeof item.f === 'string') {
      return { f: item.f, cat: item.cat || 'mine', kw: item.kw || '', tone: item.tone || '' };
    }
    return null;
  }).filter(Boolean);
  const saveMyKao = () => Store.set('grim_myKao_v1', MY_KAO);

  let KAO_META = Object.assign({ rec: [], tones: {} }, Store.get('grim_kaoMeta_v1', {}) || {});
  if (!Array.isArray(KAO_META.rec)) KAO_META.rec = [];
  if (!KAO_META.tones || typeof KAO_META.tones !== 'object') KAO_META.tones = {};
  const saveKaoMeta = () => Store.set('grim_kaoMeta_v1', KAO_META);

  let DRAFTS_MAP = Store.get('grim_drafts_v1', {}) || {};
  if (typeof DRAFTS_MAP !== 'object' || Array.isArray(DRAFTS_MAP)) DRAFTS_MAP = {};
  const saveDrafts = () => Store.set('grim_drafts_v1', DRAFTS_MAP);

  let SYS_CMDS_MAP = Store.get('grim_sysCmds_v1', {}) || {};
  if (typeof SYS_CMDS_MAP !== 'object' || Array.isArray(SYS_CMDS_MAP)) SYS_CMDS_MAP = {};
  const saveSysCmds = () => Store.set('grim_sysCmds_v1', SYS_CMDS_MAP);
  const getCurrentSysCmds = () => {
    const cid = getChatId();
    return Array.isArray(SYS_CMDS_MAP[cid]) ? SYS_CMDS_MAP[cid] : [];
  };

  let SHEET_CMDS = Store.get('grim_sheetCmds_v2', []);
  if (!Array.isArray(SHEET_CMDS)) SHEET_CMDS = [];
  let USER_SHEET_CMDS = Store.get('grim_userSheetCmds_v1', []);
  if (!Array.isArray(USER_SHEET_CMDS)) USER_SHEET_CMDS = [];

  let PROFILES = Store.get('grim_profiles_v1', []);
  if (!Array.isArray(PROFILES)) PROFILES = [];
  const saveProfiles = () => Store.set('grim_profiles_v1', PROFILES);
  let AVATARS = Object.assign({ u: '', a: '' }, Store.get(LS_AV, {}));
  let CUSTOM_BG = Store.get(LS_BG, '') || '';

  const saveCfg = () => Store.set(LS_CFG, CFG);
  const saveBg = dataUrl => { CUSTOM_BG = dataUrl || ''; return Store.set(LS_BG, CUSTOM_BG); };
  const normImgUrl = raw => {
    const s = String(raw || '').trim();
    if (!s || /^javascript:/i.test(s)) return '';
    if (/^(https?:\/\/|data:image\/)/i.test(s)) return s.replace(/"/g, '%22');
    if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(s)) return ('https://' + s).replace(/"/g, '%22');
    return '';
  };

  // ==================== 7. TÍNH TOÁN BẢNG MÀU TƯƠNG PHẢN CAO ====================
  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  const hexToRgb = hex => {
    const h = String(hex || '#8B7EC8').replace(/^#/, '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
    const n = parseInt(full.slice(0, 6), 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const rgbToHex = rgb => '#' + rgb.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r}, ${g}, ${b}, ${a})`; };
  const mixHex = (h1, h2, t) => {
    const a = hexToRgb(h1), b = hexToRgb(h2);
    return rgbToHex(a.map((v, i) => v + (b[i] - v) * t));
  };
  const getLum = hex => {
    const a = hexToRgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  };

  function isDarkActive() {
    if (CFG.mode === 'dark') return true;
    if (CFG.mode === 'light') return false;
    const b = document.body, d = document.documentElement;
    if ((b && b.classList.contains('dark-theme')) || (d && d.classList.contains('dark-theme'))) return true;
    if ((b && b.classList.contains('light-theme')) || (d && d.classList.contains('light-theme'))) return false;
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return true; }
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
  }

  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = clamp(s, 0, 100) / 100;
    l = clamp(l, 0, 100) / 100;
    const a = s * Math.min(l, 1 - l);
    const f = n => {
      const k = (n + h / 30) % 12;
      const col = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
      return Math.round(255 * col).toString(16).padStart(2, '0');
    };
    return ('#' + f(0) + f(8) + f(4)).toUpperCase();
  }

  function hexToHsl(hex) {
    const [r, g, b] = hexToRgb(hex);
    return rgbToHsl(r, g, b);
  }

  // Tự động cân chỉnh độ sáng/đậm màu chữ theo nền Tối hoặc Sáng để không bao giờ bị chìm chữ
  function adaptColorToScreen(hex, dark, isBodyText = false) {
    if (!hex) return dark ? '#F4F4F5' : '#241F2E';
    const [h, s, l] = hexToHsl(hex);
    if (dark) {
      if (isBodyText) return l < 84 ? hslToHex(h, Math.min(s, 22), 92) : hex;
      if (l < 66) return hslToHex(h, clamp(s < 14 ? s : Math.max(s, 42), 0, 88), clamp(Math.max(l + 32, 72), 68, 86));
      return hex;
    } else {
      if (isBodyText) return l > 26 ? hslToHex(h, Math.min(s, 26), 18) : hex;
      if (l > 44) return hslToHex(h, clamp(s < 14 ? s : Math.max(s, 44), 0, 82), clamp(Math.min(l - 34, 38), 24, 42));
      return hex;
    }
  }

  let _cachedPal = null;
  function getPalette() { return _cachedPal || (_cachedPal = computePalette()); }
  function contrastRatio(h1, h2) {
    const l1 = getLum(h1), l2 = getLum(h2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function ensureContrastHex(fg, bg, minRatio = 4.5, preferLight = true) {
    if (!fg || !bg) return fg;
    if (contrastRatio(fg, bg) >= minRatio) return fg;
    const [h, s, l] = hexToHsl(fg);
    const dir = preferLight ? 1 : -1;
    for (let step = 4; step <= 84; step += 4) {
      const cand = hslToHex(h, s, clamp(l + dir * step, 4, 96));
      if (contrastRatio(cand, bg) >= minRatio) return cand;
    }
    return preferLight ? '#F8FAFC' : '#18181B';
  }
  function getModeColorOverride(dark) {
    if (!CFG.splitModeColors || !CFG.modeColors) return null;
    return dark ? CFG.modeColors.dark : CFG.modeColors.light;
  }
  function saveCurrentModeColorOverride() {
    if (!CFG.splitModeColors) return;
    const key = isDarkActive() ? 'dark' : 'light';
    if (!CFG.modeColors || typeof CFG.modeColors !== 'object') CFG.modeColors = { light: null, dark: null };
    CFG.modeColors[key] = {
      theme: CFG.theme,
      custom: JSON.parse(JSON.stringify(CFG.custom || DEFAULT_CFG.custom)),
      catPalette: CFG.cat.palette,
      catCustom: JSON.parse(JSON.stringify(CFG.cat.custom || DEFAULT_CFG.cat.custom)),
      y2kTheme: CFG.y2k.theme,
      y2kCustom: JSON.parse(JSON.stringify(CFG.y2k.custom || DEFAULT_CFG.y2k.custom)),
      dcBranch: CFG.dreamcore.branch,
      dcBg: CFG.dreamcore.customBg || '',
      dcPri: CFG.dreamcore.customPri || '',
      dcAlert: CFG.dreamcore.customAlert || '',
      customText: CFG.customText || '',
      customBold: CFG.customBold || '',
      customCode: CFG.customCode || '',
      customQuote: CFG.customQuote || '',
      customEm: CFG.customEm || '',
      customMdBorder: CFG.customMdBorder || ''
    };
  }
  function switchColorMode(nextMode) {
    saveLookSnapshot('Đổi chế độ Sáng/Tối');
    saveCurrentModeColorOverride();
    CFG.mode = nextMode;
    if (CFG.splitModeColors) {
      const targetDark = isDarkActive();
      const saved = getModeColorOverride(targetDark);
      if (saved && typeof saved === 'object') {
        if (saved.theme && THEMES.some(t => t.id === saved.theme)) CFG.theme = saved.theme;
        if (saved.custom && typeof saved.custom === 'object') CFG.custom = Object.assign({}, DEFAULT_CFG.custom, saved.custom);
        if (saved.catPalette && CAT_PALETTES[saved.catPalette]) CFG.cat.palette = saved.catPalette;
        if (saved.catCustom && typeof saved.catCustom === 'object') CFG.cat.custom = Object.assign({}, DEFAULT_CFG.cat.custom, saved.catCustom);
        if (saved.y2kTheme && Y2K_THEMES.some(t => t.id === saved.y2kTheme)) CFG.y2k.theme = saved.y2kTheme;
        if (saved.y2kCustom && typeof saved.y2kCustom === 'object') CFG.y2k.custom = Object.assign({}, DEFAULT_CFG.y2k.custom, saved.y2kCustom);
        if (saved.dcBranch && DREAMCORE_BRANCHES[saved.dcBranch]) CFG.dreamcore.branch = saved.dcBranch;
        if (typeof saved.dcBg === 'string') CFG.dreamcore.customBg = saved.dcBg;
        if (typeof saved.dcPri === 'string') CFG.dreamcore.customPri = saved.dcPri;
        if (typeof saved.dcAlert === 'string') CFG.dreamcore.customAlert = saved.dcAlert;
        CFG.customText = saved.customText || '';
        CFG.customBold = saved.customBold || '';
        CFG.customCode = saved.customCode || '';
        CFG.customQuote = saved.customQuote || '';
        CFG.customEm = saved.customEm || '';
        CFG.customMdBorder = saved.customMdBorder || '';
      }
    }
    saveCfg();
    refreshAll();
  }

  function computeCatPalette() {
    const th = CAT_THEMES[CFG.cat.theme] || CAT_THEMES.y2k;
    const dark = isDarkActive();
    const mKey = dark ? 'dark' : 'light';
    const mc = getModeColorOverride(dark);
    const effPalette = (mc && mc.catPalette && CAT_PALETTES[mc.catPalette]) ? mc.catPalette : CFG.cat.palette;
    let base = th[mKey];
    if (effPalette === 'custom') {
      const cu = (mc && mc.catCustom) ? mc.catCustom : (CFG.cat.custom || DEFAULT_CFG.cat.custom);
      const p = cu.p || '#7CC8EA', c = cu.c || (dark ? '#152738' : '#FFFFFF'), s = cu.s || (dark ? '#1B2D3E' : '#FFFDF0'), b = cu.b || (dark ? '#0E1A26' : '#F6F9FC'), a = cu.a || '#F58FAA';
      base = {
        bg: dark ? (getLum(b) < 0.14 ? b : mixHex(b, '#090910', 0.88)) : (getLum(b) > 0.55 ? b : mixHex(b, '#FFFFFF', 0.85)),
        panel: dark ? (getLum(c) < 0.18 ? c : mixHex(c, '#121420', 0.84)) : (getLum(c) > 0.65 ? c : '#FFFFFF'),
        panel2: dark ? (getLum(s) < 0.22 ? s : mixHex(s, '#1B1F30', 0.82)) : (getLum(s) > 0.65 ? s : mixHex(s, '#FFFFFF', 0.78)),
        text: dark ? '#F3F6FC' : '#1E1B4B',
        a1: p, a2: a,
        q: dark ? '#7DD3FC' : '#1A6691',
        it: dark ? '#FDE047' : '#854D0E',
        bq: dark ? '#F9A8D4' : '#BE185D',
        bold: p
      };
    } else if (effPalette !== 'original' && CAT_PALETTES[effPalette]) {
      base = CAT_PALETTES[effPalette][mKey];
    }
    const bgMain = base.bg, bgCard = base.panel, bgUser = base.panel2;
    const bgPanel = mixHex(bgCard, dark ? '#0A0D18' : '#FFFFFF', dark ? 0.35 : 0.45);
    const pri = base.a1, sec = base.a2, acc = base.bq || base.a2;
    const text = ensureContrastHex(CFG.customText || base.text, bgCard, 5.8, dark);
    const muted = ensureContrastHex(dark ? '#94A3B8' : '#52526B', bgCard, 4.0, dark);
    const boldCol = ensureContrastHex(CFG.customBold || base.bold || pri, bgCard, 4.5, dark);
    const codeCol = ensureContrastHex(CFG.customCode || (dark ? '#5EEAD4' : '#0F766E'), bgCard, 4.5, dark);
    const quoteCol = ensureContrastHex(CFG.customQuote || base.q, bgCard, 4.5, dark);
    const emCol = ensureContrastHex(CFG.customEm || base.it, bgCard, 4.4, dark);
    const border = pri, mdBorder = CFG.customMdBorder || border;
    const headerText = getLum(pri) > 0.48 ? '#1E1B4B' : '#FFFFFF';
    return { th, dark, c: base, bgMain, bgCard, bgUser, bgPanel, pri, sec, acc, text, muted, boldCol, codeCol, quoteCol, emCol, mdBorder, border, headerText };
  }

  function computeY2kPalette() {
    const dark = isDarkActive();
    const mc = getModeColorOverride(dark);
    const effId = (mc && mc.y2kTheme && Y2K_THEMES.some(t => t.id === mc.y2kTheme)) ? mc.y2kTheme : CFG.y2k.theme;
    const th = Y2K_THEMES.find(t => t.id === effId) || Y2K_THEMES[0];
    const raw = (effId === 'custom' && mc && mc.y2kCustom) ? mc.y2kCustom : (th.colors || DEFAULT_CFG.y2k.custom);
    const p = raw.p || '#5B8DEF', c = raw.c || '#FFFFFF', s = raw.s || '#E8F0FE', b = raw.b || '#DCE4F2', a = raw.a || '#2563EB';
    if (dark) {
      const bgMain = getLum(b) < 0.08 ? b : mixHex(p, '#07090F', 0.92);
      const bgCard = getLum(c) < 0.14 ? c : mixHex(p, '#111624', 0.86);
      const bgUser = getLum(s) < 0.18 ? s : mixHex(s, '#182034', 0.84);
      const bgPanel = mixHex(bgCard, '#090C14', 0.45);
      const pri = getLum(p) < 0.22 ? mixHex(p, '#FFFFFF', 0.55) : p;
      const sec = getLum(s) < 0.25 ? mixHex(s, '#FFFFFF', 0.55) : s;
      const acc = getLum(a) < 0.25 ? mixHex(a, '#FFFFFF', 0.55) : a;
      const text = ensureContrastHex(CFG.customText || '#F3F6FC', bgCard, 6.2, true);
      const muted = ensureContrastHex('#94A3B8', bgCard, 4.2, true);
      const boldCol = ensureContrastHex(CFG.customBold || '#7DD3FC', bgCard, 4.8, true);
      const codeCol = ensureContrastHex(CFG.customCode || '#34D399', bgCard, 4.6, true);
      const quoteCol = ensureContrastHex(CFG.customQuote || '#F9A8D4', bgCard, 4.8, true);
      const emCol = ensureContrastHex(CFG.customEm || '#FDE047', bgCard, 4.6, true);
      const border = pri, mdBorder = CFG.customMdBorder || border;
      const headerText = getLum(pri) > 0.45 ? '#090D16' : '#FFFFFF';
      return { th, dark, bgMain, bgCard, bgUser, bgPanel, pri, sec, acc, text, muted, boldCol, codeCol, quoteCol, emCol, mdBorder, border, headerText };
    } else {
      const bgMain = getLum(b) > 0.55 ? b : mixHex(b, '#FFFFFF', 0.85);
      const bgCard = getLum(c) > 0.65 ? c : '#FFFFFF';
      const bgUser = getLum(s) > 0.65 ? s : mixHex(s, '#FFFFFF', 0.75);
      const bgPanel = mixHex(bgMain, '#FFFFFF', 0.5);
      const pri = getLum(p) > 0.78 ? mixHex(p, '#1E293B', 0.35) : p;
      const sec = s;
      const acc = getLum(a) > 0.65 ? mixHex(a, '#0F172A', 0.45) : a;
      const text = ensureContrastHex(CFG.customText || '#111827', bgCard, 6.2, false);
      const muted = ensureContrastHex('#475569', bgCard, 4.2, false);
      const boldCol = ensureContrastHex(CFG.customBold || '#1D4ED8', bgCard, 4.6, false);
      const codeCol = ensureContrastHex(CFG.customCode || '#0F766E', bgCard, 4.5, false);
      const quoteCol = ensureContrastHex(CFG.customQuote || '#BE185D', bgCard, 4.6, false);
      const emCol = ensureContrastHex(CFG.customEm || '#B45309', bgCard, 4.5, false);
      const border = pri, mdBorder = CFG.customMdBorder || border;
      const headerText = getLum(pri) > 0.48 ? '#0F172A' : '#FFFFFF';
      return { th, dark, bgMain, bgCard, bgUser, bgPanel, pri, sec, acc, text, muted, boldCol, codeCol, quoteCol, emCol, mdBorder, border, headerText };
    }
  }


  function computeDreamcorePalette() {
    const dark = isDarkActive();
    const mc = getModeColorOverride(dark);
    const brId = (mc && mc.dcBranch && DREAMCORE_BRANCHES[mc.dcBranch]) ? mc.dcBranch : CFG.dreamcore.branch;
    const br = DREAMCORE_BRANCHES[brId] || DREAMCORE_BRANCHES.lab;
    const base = Object.assign({}, dark ? br.dark : br.light);
    const cBg = (mc && typeof mc.dcBg === 'string' && mc.dcBg) ? mc.dcBg : CFG.dreamcore.customBg;
    const cPri = (mc && typeof mc.dcPri === 'string' && mc.dcPri) ? mc.dcPri : CFG.dreamcore.customPri;
    const cAl = (mc && typeof mc.dcAlert === 'string' && mc.dcAlert) ? mc.dcAlert : CFG.dreamcore.customAlert;
    if (cPri && /^#[0-9a-f]{6}$/i.test(cPri)) {
      base.pri = cPri;
      base.sec = mixHex(cPri, dark ? '#FFFFFF' : '#0B1120', 0.28);
      if (br.id !== 'lab' || !dark) base.border = cPri;
    }
    if (cAl && /^#[0-9a-f]{6}$/i.test(cAl)) base.alert = cAl;
    let hasCustomBg = false;
    if (cBg && /^#[0-9a-f]{6}$/i.test(cBg)) {
      hasCustomBg = true;
      const bgIsDark = getLum(cBg) < 0.35;
      base.bgMain = cBg;
      base.bgCard = mixHex(cBg, '#FFFFFF', bgIsDark ? 0.06 : 0.48);
      base.bgUser = mixHex(cBg, base.pri, bgIsDark ? 0.14 : 0.11);
      base.bgPanel = mixHex(cBg, bgIsDark ? '#000000' : '#FFFFFF', bgIsDark ? 0.22 : 0.34);
    }
    const bgMain = base.bgMain, bgCard = base.bgCard, bgUser = base.bgUser, bgPanel = base.bgPanel;
    const preferLightText = getLum(bgCard) < 0.35;
    const pri = base.pri, sec = base.sec, acc = base.alert;
    const text = ensureContrastHex(CFG.customText || base.text, bgCard, 5.8, preferLightText);
    const muted = ensureContrastHex(base.muted, bgCard, 4.0, preferLightText);
    const boldCol = ensureContrastHex(CFG.customBold || base.bold, bgCard, 4.6, preferLightText);
    const codeCol = ensureContrastHex(CFG.customCode || base.code, bgCard, 4.5, preferLightText);
    const quoteCol = ensureContrastHex(CFG.customQuote || base.quote, bgCard, 4.5, preferLightText);
    const emCol = ensureContrastHex(CFG.customEm || base.em, bgCard, 4.4, preferLightText);
    const border = base.border || pri, mdBorder = CFG.customMdBorder || border;
    const headerText = getLum(pri) > 0.48 ? '#0B1120' : (base.headTxt || '#FFFFFF');
    return { th: br, br, dark, hasCustomBg, bgMain, bgCard, bgUser, bgPanel, pri, sec, acc, alert: base.alert, text, muted, boldCol, codeCol, quoteCol, emCol, mdBorder, border, headerText };
  }

  function computePalette() {
    return getSkin().computePalette();
  }

  function computeGrimPalette() {
    const dark = isDarkActive();
    const mc = getModeColorOverride(dark);
    const effThemeId = (mc && mc.theme && THEMES.some(t => t.id === mc.theme)) ? mc.theme : CFG.theme;
    const th = THEMES.find(t => t.id === effThemeId) || THEMES[0];
    const raw = (effThemeId === 'custom' && mc && mc.custom) ? mc.custom : (th.colors || DEFAULT_CFG.custom);

    const p = raw.p || '#D4D4D8';
    const c = raw.c || '#111114';
    const s = raw.s || '#1C1C21';
    const b = raw.b || '#09090B';
    const a = raw.a || '#FAFAFA';

    if (dark) {
      const bgMain = getLum(b) < 0.09 ? b : mixHex(p, '#080915', 0.90);
      const bgCard = getLum(c) < 0.16 ? c : mixHex(p, '#131324', 0.85);
      const bgUser = getLum(s) < 0.20 ? s : mixHex(s, '#1C1B32', 0.82);
      const bgPanel = mixHex(bgCard, '#090A14', 0.40);
      const pri = getLum(p) < 0.24 ? mixHex(p, '#FFFFFF', 0.45) : p;
      const sec = getLum(s) < 0.26 ? mixHex(s, '#FFFFFF', 0.45) : s;
      const acc = getLum(a) < 0.28 ? mixHex(a, '#FFFFFF', 0.45) : a;
      const text = ensureContrastHex(CFG.customText || adaptColorToScreen(raw.tx || '#F4F4F5', true, true), bgCard, 6.2, true);
      const muted = ensureContrastHex('#A8A5BF', bgCard, 4.2, true);
      const boldCol = ensureContrastHex(CFG.customBold || adaptColorToScreen(raw.bd || '#B8C4FF', true, false), bgCard, 4.8, true);
      const codeCol = ensureContrastHex(CFG.customCode || adaptColorToScreen(raw.cd || '#6EE7B7', true, false), bgCard, 4.6, true);
      const quoteCol = ensureContrastHex(CFG.customQuote || adaptColorToScreen(raw.qt || '#F9B4CE', true, false), bgCard, 4.8, true);
      const emCol = ensureContrastHex(CFG.customEm || adaptColorToScreen(raw.em || '#F3D689', true, false), bgCard, 4.6, true);
      const mdBorder = CFG.customMdBorder || adaptColorToScreen(raw.md || pri, true, false);
      const border = pri;
      const headerText = getLum(pri) > 0.48 ? '#12101F' : '#FFFFFF';
      return { th, dark, bgMain, bgCard, bgUser, bgPanel, pri, sec, acc, text, muted, boldCol, codeCol, quoteCol, emCol, mdBorder, border, headerText };
    } else {
      const bgMain = getLum(b) > 0.55 ? b : mixHex(b, '#FDF9F2', 0.88);
      const bgCard = getLum(c) > 0.65 ? c : '#FFFDF8';
      const bgUser = getLum(s) > 0.65 ? s : mixHex(s, '#FFFFFF', 0.78);
      const bgPanel = mixHex(bgMain, '#FFFFFF', 0.55);
      const pri = getLum(p) > 0.78 ? mixHex(p, '#2D2640', 0.38) : p;
      const sec = s;
      const acc = getLum(a) > 0.68 ? mixHex(a, '#3B2818', 0.45) : a;
      const text = ensureContrastHex(CFG.customText || adaptColorToScreen(raw.tx || '#241F2E', false, true), bgCard, 6.2, false);
      const muted = ensureContrastHex('#69607A', bgCard, 4.2, false);
      const boldCol = ensureContrastHex(CFG.customBold || adaptColorToScreen(raw.bd || '#5B459E', false, false), bgCard, 4.6, false);
      const codeCol = ensureContrastHex(CFG.customCode || adaptColorToScreen(raw.cd || '#0F766E', false, false), bgCard, 4.5, false);
      const quoteCol = ensureContrastHex(CFG.customQuote || adaptColorToScreen(raw.qt || '#A63A66', false, false), bgCard, 4.6, false);
      const emCol = ensureContrastHex(CFG.customEm || adaptColorToScreen(raw.em || '#9A6324', false, false), bgCard, 4.5, false);
      const mdBorder = CFG.customMdBorder || adaptColorToScreen(raw.md || pri, false, false);
      const border = pri;
      const headerText = getLum(pri) > 0.50 ? '#1F1A2E' : '#FFFFFF';
      return { th, dark, bgMain, bgCard, bgUser, bgPanel, pri, sec, acc, text, muted, boldCol, codeCol, quoteCol, emCol, mdBorder, border, headerText };
    }
  }

  // ==================== 8. HỌA TIẾT NỀN, ICON PIXEL & XỬ LÝ ẢNH NỀN ====================
  function getPixelSVGs(P) {
    const pHex = P.pri.replace('#', '%23');
    const aHex = P.acc.replace('#', '%23');
    const lineOp = P.dark ? '0.12' : '0.16';

    const aiDefaultAv = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect width='24' height='24' fill='%2316142a'/%3E%3Cpath d='M12,4 h2 v4 h4 v2 h-4 v4 h-2 v-4 h-4 v-2 h4 z' fill='${aHex}'/%3E%3Crect x='11' y='9' width='2' height='2' fill='%23ffffff'/%3E%3Crect x='5' y='17' width='14' height='2' fill='${pHex}' opacity='0.75'/%3E%3C/svg%3E")`;
    const userDefaultAv = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect width='24' height='24' fill='%231e1936'/%3E%3Cpath d='M13,5 h4 v2 h-2 v2 h-1 v5 h1 v2 h2 v2 h-4 v-1 h-2 v-2 h-1 v-7 h1 v-2 h2 z' fill='${aHex}'/%3E%3Crect x='6' y='6' width='2' height='2' fill='%23ffffff'/%3E%3Crect x='17' y='12' width='2' height='2' fill='${pHex}'/%3E%3C/svg%3E")`;
    const bookFabSVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' shape-rendering='crispEdges'%3E%3Crect x='7' y='7' width='18' height='20' fill='%23140e24'/%3E%3Crect x='9' y='9' width='15' height='16' fill='%235b2c91'/%3E%3Crect x='8' y='8' width='3' height='18' fill='%238b5cf6'/%3E%3Crect x='10' y='6' width='13' height='3' fill='%23f6dfc0'/%3E%3Crect x='12' y='12' width='9' height='4' fill='%23f2b880'/%3E%3Crect x='14' y='13' width='5' height='2' fill='%235b2c91'/%3E%3Crect x='12' y='18' width='9' height='2' fill='%23f2b880'/%3E%3Crect x='25' y='4' width='2' height='6' fill='%23f6bd8f'/%3E%3Crect x='23' y='6' width='6' height='2' fill='%23f6bd8f'/%3E%3Crect x='4' y='21' width='2' height='4' fill='%23f6bd8f'/%3E%3Crect x='3' y='22' width='4' height='2' fill='%23f6bd8f'/%3E%3C/svg%3E")`;

    const patGrid = `linear-gradient(${rgba(P.pri, lineOp)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(P.pri, lineOp)} 1px, transparent 1px)`;
    const patLined = `repeating-linear-gradient(to bottom, transparent 0 25px, ${rgba(P.pri, lineOp)} 25px 26px)`;
    const patDots = `radial-gradient(circle, ${rgba(P.pri, P.dark ? 0.24 : 0.30)} 1.3px, transparent 1.7px)`;

    return { aiDefaultAv, userDefaultAv, bookFabSVG, patGrid, patLined, patDots };
  }

  function getEffectiveBg(P, svg) {
    const dim = clamp(typeof CFG.bgDim === 'number' ? CFG.bgDim : 0.22, 0, 0.85);
    const bgOp = clamp(typeof CFG.bgOpacity === 'number' ? CFG.bgOpacity : 0.94, 0, 1);
    const [r, g, b] = hexToRgb(P.bgMain);
    const wash = `linear-gradient(rgba(${r},${g},${b},${(1 - bgOp).toFixed(3)}), rgba(${r},${g},${b},${(1 - bgOp).toFixed(3)}))`;
    const dimLayer = `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim}))`;

    if (CUSTOM_BG && CFG.useCustomBg !== false) {
      return { img: `${dimLayer}, url("${CUSTOM_BG}")`, size: 'cover', pos: 'center center', rep: 'no-repeat' };
    }
    const preset = PRESET_BGS[CFG.bgPreset];
    if (preset && preset.img) {
      if (CFG.bgPreset === 'pastel_grid') {
        return { img: `${dimLayer}, ${preset.img}`, size: 'auto, 22px 22px, 22px 22px, 100% 100%', pos: '0 0', rep: 'repeat, repeat, repeat, no-repeat' };
      }
      if (CFG.bgPreset === 'astral_chart') {
        return { img: `${dimLayer}, ${preset.img}`, size: 'auto, 240px 240px', pos: 'center center', rep: 'repeat' };
      }
      return { img: `${dimLayer}, ${preset.img}`, size: 'cover', pos: 'center center', rep: 'no-repeat' };
    }
    const patMap = { grid: [svg.patGrid, '24px 24px'], lined: [svg.patLined, '100% 26px'], dots: [svg.patDots, '20px 20px'], plain: ['none', 'auto'] };
    const [pImg, pSize] = patMap[CFG.bgPattern] || patMap.plain;
    return { img: pImg === 'none' ? 'none' : `${wash}, ${pImg}`, size: pSize, pos: '0 0', rep: 'repeat' };
  }

  // ==================== 8B. TÀI NGUYÊN SVG & KHUNG CỦA CAT STUDIO & Y2K ====================
  function getCatExactFileAssets(dark) {
    const y2kGrid = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\'%3E%3Cdefs%3E%3Cpattern id=\'monogrid\' width=\'20\' height=\'20\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 20 0 L 0 0 0 20\' fill=\'none\' stroke=\'%2327272a\' stroke-width=\'0.7\' opacity=\'0.65\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'160\' height=\'160\' fill=\'url(%23monogrid)\'/%3E%3Cg fill=\'%2393c5fd\' opacity=\'0.38\'%3E%3Cpath d=\'M30,22 h2 v6 h6 v2 h-6 v6 h-2 v-6 h-6 v-2 h6 z\'/%3E%3Crect x=\'130\' y=\'40\' width=\'2\' height=\'2\'/%3E%3Crect x=\'45\' y=\'125\' width=\'2\' height=\'2\'/%3E%3C/g%3E%3Cg fill=\'%2371717a\' opacity=\'0.4\'%3E%3Cpath d=\'M110,104 h2 v4 h4 v2 h-4 v4 h-2 v-4 h-4 v-2 h4 z\'/%3E%3Crect x=\'80\' y=\'65\' width=\'3\' height=\'3\'/%3E%3C/g%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'120\' height=\'120\' viewBox=\'0 0 120 120\'%3E%3Cdefs%3E%3Cpattern id=\'lgrid\' width=\'16\' height=\'16\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 16 0 L 0 0 0 16\' fill=\'none\' stroke=\'%2394a3b8\' stroke-width=\'0.5\' opacity=\'0.4\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'120\' height=\'120\' fill=\'url(%23lgrid)\'/%3E%3Cg fill=\'%234b6b88\' opacity=\'0.3\'%3E%3Cpath d=\'M24,20 h2 v4 h4 v2 h-4 v4 h-2 v-4 h-4 v-2 h4 z\'/%3E%3Crect x=\'92\' y=\'28\' width=\'2\' height=\'2\'/%3E%3Crect x=\'30\' y=\'88\' width=\'2\' height=\'2\'/%3E%3C/g%3E%3C/svg%3E")';
    const y2kDaizyLines = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'84\' viewBox=\'0 0 180 84\'%3E%3Cline x1=\'0\' y1=\'28\' x2=\'180\' y2=\'28\' stroke=\'%235b8cc4\' stroke-width=\'1\' stroke-dasharray=\'2,1\' opacity=\'0.38\'/%3E%3Cline x1=\'0\' y1=\'56\' x2=\'180\' y2=\'56\' stroke=\'%235b8cc4\' stroke-width=\'1\' stroke-dasharray=\'2,1\' opacity=\'0.38\'/%3E%3Cline x1=\'0\' y1=\'83.5\' x2=\'180\' y2=\'83.5\' stroke=\'%235b8cc4\' stroke-width=\'1\' stroke-dasharray=\'2,1\' opacity=\'0.38\'/%3E%3Cg fill=\'%237eb2e8\' opacity=\'0.35\'%3E%3Cpath d=\'M155,10 h2 v3 h3 v2 h-3 v3 h-2 v-3 h-3 v-2 h3 z\'/%3E%3Cpath d=\'M45,64 h2 v3 h3 v2 h-3 v3 h-2 v-3 h-3 v-2 h3 z\'/%3E%3C/g%3E%3C/svg%3E")';
    const y2kCodeStars = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'200\' height=\'120\' viewBox=\'0 0 200 120\'%3E%3Cg fill=\'%2393c5fd\' opacity=\'0.2\'%3E%3Cpath d=\'M165,24 h1.5 v4.5 h4.5 v1.5 h-4.5 v4.5 h-1.5 v-4.5 h-4.5 v-1.5 h4.5 z\'/%3E%3Cpath d=\'M35,88 h1.5 v4.5 h4.5 v1.5 h-4.5 v4.5 h-1.5 v-4.5 h-4.5 v-1.5 h4.5 z\'/%3E%3Crect x=\'110\' y=\'65\' width=\'2\' height=\'2\'/%3E%3C/g%3E%3C/svg%3E")';
    const y2kEarL = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 42 30\' shape-rendering=\'crispEdges\'%3E%3Cpath d=\'M12,30 V9 H15 V3 H24 V9 H27 V30 Z\' fill=\'%23141417\'/%3E%3Cpath d=\'M12,30 V9 H15 V3 H24 V9 H27 V30 H24 V9 H15 V30 Z M15,3 H24 V6 H15 Z\' fill=\'%23f4f4f5\'/%3E%3Crect x=\'17\' y=\'10\' width=\'5\' height=\'17\' fill=\'%2352525b\'/%3E%3Crect x=\'8\' y=\'17\' width=\'4\' height=\'10\' fill=\'%23a1a1aa\'/%3E%3Crect x=\'6\' y=\'19\' width=\'2\' height=\'6\' fill=\'%23f4f4f5\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 42 30\' shape-rendering=\'crispEdges\'%3E%3Cpath d=\'M12,30 V10 H15 V4 H24 V10 H27 V30 Z\' fill=\'%23ffffff\'/%3E%3Cpath d=\'M12,30 V10 H15 V4 H24 V10 H27 V30 H24 V10 H15 V30 Z M15,4 H24 V7 H15 Z\' fill=\'%23111827\'/%3E%3Crect x=\'17\' y=\'11\' width=\'5\' height=\'16\' fill=\'%239ebcd8\'/%3E%3Crect x=\'8\' y=\'18\' width=\'4\' height=\'9\' fill=\'%234b6b88\'/%3E%3Crect x=\'6\' y=\'20\' width=\'2\' height=\'5\' fill=\'%23111827\'/%3E%3C/svg%3E")';
    const y2kEarR = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 42 30\' shape-rendering=\'crispEdges\'%3E%3Cg transform=\'scale(-1, 1) translate(-42, 0)\'%3E%3Cpath d=\'M12,30 V9 H15 V3 H24 V9 H27 V30 Z\' fill=\'%23141417\'/%3E%3Cpath d=\'M12,30 V9 H15 V3 H24 V9 H27 V30 H24 V9 H15 V30 Z M15,3 H24 V6 H15 Z\' fill=\'%23f4f4f5\'/%3E%3Crect x=\'17\' y=\'10\' width=\'5\' height=\'17\' fill=\'%2352525b\'/%3E%3Crect x=\'8\' y=\'17\' width=\'4\' height=\'10\' fill=\'%23a1a1aa\'/%3E%3Crect x=\'6\' y=\'19\' width=\'2\' height=\'6\' fill=\'%23f4f4f5\'/%3E%3C/g%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 42 30\' shape-rendering=\'crispEdges\'%3E%3Cg transform=\'scale(-1, 1) translate(-42, 0)\'%3E%3Cpath d=\'M12,30 V10 H15 V4 H24 V10 H27 V30 Z\' fill=\'%23ffffff\'/%3E%3Cpath d=\'M12,30 V10 H15 V4 H24 V10 H27 V30 H24 V10 H15 V30 Z M15,4 H24 V7 H15 Z\' fill=\'%23111827\'/%3E%3Crect x=\'17\' y=\'11\' width=\'5\' height=\'16\' fill=\'%239ebcd8\'/%3E%3Crect x=\'8\' y=\'18\' width=\'4\' height=\'9\' fill=\'%234b6b88\'/%3E%3Crect x=\'6\' y=\'20\' width=\'2\' height=\'5\' fill=\'%23111827\'/%3E%3C/g%3E%3C/svg%3E")';

    const lolitaBg = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'180\' viewBox=\'0 0 180 180\' shape-rendering=\'crispEdges\'%3E%3Cdefs%3E%3Cpattern id=\'ggrid\' width=\'18\' height=\'18\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 18 0 L 0 0 0 18\' fill=\'none\' stroke=\'%233b2336\' stroke-width=\'0.7\' opacity=\'0.65\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'180\' height=\'180\' fill=\'url(%23ggrid)\'/%3E%3Cg opacity=\'0.28\'%3E%3Cpath d=\'M22,26 h6 v2 h4 v4 h-2 v4 h-6 v-2 h-4 v-4 h2 z\' fill=\'%23f9a8d4\'/%3E%3Crect x=\'130\' y=\'32\' width=\'10\' height=\'6\' fill=\'%23f472b6\'/%3E%3Cpath d=\'M42,130 h2 v6 h6 v2 h-6 v6 h-2 v-6 h-6 v-2 h6 z\' fill=\'%23f472b6\'/%3E%3Cpath d=\'M140,126 h4 v-2 h4 v2 h2 v4 h-2 v4 h-4 v-2 h-4 v2 h-2 v-4 h2 z\' fill=\'%23c084fc\'/%3E%3C/g%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'180\' viewBox=\'0 0 180 180\' shape-rendering=\'crispEdges\'%3E%3Cdefs%3E%3Cpattern id=\'lgrid\' width=\'18\' height=\'18\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 18 0 L 0 0 0 18\' fill=\'none\' stroke=\'%23f472b6\' stroke-width=\'0.5\' opacity=\'0.35\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'180\' height=\'180\' fill=\'url(%23lgrid)\'/%3E%3Cg opacity=\'0.35\'%3E%3Cpath d=\'M22,26 h6 v2 h4 v4 h-2 v4 h-6 v-2 h-4 v-4 h2 z\' fill=\'%23c084fc\'/%3E%3Crect x=\'130\' y=\'32\' width=\'10\' height=\'6\' fill=\'%23f472b6\'/%3E%3Cpath d=\'M42,130 h2 v6 h6 v2 h-6 v6 h-2 v-6 h-6 v-2 h6 z\' fill=\'%23ec4899\'/%3E%3C/g%3E%3C/svg%3E")';
    const lolitaSpiralL = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'24\' height=\'32\' viewBox=\'0 0 24 32\' shape-rendering=\'crispEdges\'%3E%3Cline x1=\'22\' y1=\'0\' x2=\'22\' y2=\'32\' stroke=\'%23f472b6\' stroke-width=\'1.5\' opacity=\'0.7\'/%3E%3Crect x=\'0\' y=\'10\' width=\'7\' height=\'6\' fill=\'%23ec4899\'/%3E%3Crect x=\'5\' y=\'8\' width=\'8\' height=\'10\' fill=\'%23831843\'/%3E%3Crect x=\'7\' y=\'10\' width=\'4\' height=\'6\' fill=\'%23f472b6\'/%3E%3C/svg%3E")';
    const lolitaLines = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'64\' height=\'32\' viewBox=\'0 0 64 32\' shape-rendering=\'crispEdges\'%3E%3Cline x1=\'0\' y1=\'31\' x2=\'64\' y2=\'31\' stroke=\'%234a3556\' stroke-width=\'1\' opacity=\'0.75\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'64\' height=\'32\' viewBox=\'0 0 64 32\' shape-rendering=\'crispEdges\'%3E%3Cline x1=\'0\' y1=\'31\' x2=\'64\' y2=\'31\' stroke=\'%23d9f99d\' stroke-width=\'1.5\'/%3E%3C/svg%3E")';
    const lolitaFolder = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' viewBox=\'0 0 16 16\' shape-rendering=\'crispEdges\'%3E%3Crect width=\'16\' height=\'16\' fill=\'%23181122\'/%3E%3Crect width=\'8\' height=\'8\' fill=\'%23221830\'/%3E%3Crect x=\'8\' y=\'8\' width=\'8\' height=\'8\' fill=\'%23221830\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' viewBox=\'0 0 16 16\' shape-rendering=\'crispEdges\'%3E%3Crect width=\'16\' height=\'16\' fill=\'%23f8f2ff\'/%3E%3Crect width=\'8\' height=\'8\' fill=\'%23f0e4fc\'/%3E%3Crect x=\'8\' y=\'8\' width=\'8\' height=\'8\' fill=\'%23f0e4fc\'/%3E%3C/svg%3E")';
    const lolitaBunnyL = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 64 34\' shape-rendering=\'crispEdges\'%3E%3Cg%3E%3Crect x=\'8\' y=\'4\' width=\'6\' height=\'12\' fill=\'%23ffffff\'/%3E%3Crect x=\'10\' y=\'6\' width=\'2\' height=\'8\' fill=\'%23f472b6\'/%3E%3Crect x=\'20\' y=\'4\' width=\'6\' height=\'12\' fill=\'%23ffffff\'/%3E%3Crect x=\'22\' y=\'6\' width=\'2\' height=\'8\' fill=\'%23f472b6\'/%3E%3Crect x=\'6\' y=\'14\' width=\'22\' height=\'18\' fill=\'%23ffffff\'/%3E%3Crect x=\'4\' y=\'16\' width=\'2\' height=\'14\' fill=\'%231f1224\'/%3E%3Crect x=\'28\' y=\'16\' width=\'2\' height=\'14\' fill=\'%231f1224\'/%3E%3Crect x=\'10\' y=\'20\' width=\'3\' height=\'4\' fill=\'%23ec4899\'/%3E%3Crect x=\'21\' y=\'20\' width=\'3\' height=\'4\' fill=\'%23ec4899\'/%3E%3Crect x=\'7\' y=\'24\' width=\'4\' height=\'2\' fill=\'%23fbcfe8\'/%3E%3Crect x=\'23\' y=\'24\' width=\'4\' height=\'2\' fill=\'%23fbcfe8\'/%3E%3Crect x=\'15\' y=\'23\' width=\'4\' height=\'2\' fill=\'%23f472b6\'/%3E%3Crect x=\'36\' y=\'14\' width=\'22\' height=\'8\' fill=\'%23f9a8d4\' stroke=\'%231f1224\' stroke-width=\'2\'/%3E%3Crect x=\'43\' y=\'15\' width=\'8\' height=\'6\' fill=\'%23fff1f2\'/%3E%3C/g%3E%3C/svg%3E")';
    const lolitaBowR = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 64 34\' shape-rendering=\'crispEdges\'%3E%3Cg%3E%3Crect x=\'6\' y=\'10\' width=\'18\' height=\'18\' rx=\'4\' fill=\'%23c084fc\' stroke=\'%231f1224\' stroke-width=\'2\'/%3E%3Crect x=\'9\' y=\'13\' width=\'12\' height=\'12\' fill=\'%239333ea\'/%3E%3Crect x=\'11\' y=\'15\' width=\'3\' height=\'3\' fill=\'%23ffffff\'/%3E%3Crect x=\'16\' y=\'15\' width=\'3\' height=\'3\' fill=\'%23ffffff\'/%3E%3Crect x=\'11\' y=\'20\' width=\'3\' height=\'3\' fill=\'%23ffffff\'/%3E%3Crect x=\'16\' y=\'20\' width=\'3\' height=\'3\' fill=\'%23ffffff\'/%3E%3Cpath d=\'M32,10 h8 v4 h4 v-4 h8 v14 h-8 v-4 h-4 v4 h-8 z\' fill=\'%23f472b6\' stroke=\'%231f1224\' stroke-width=\'2\'/%3E%3Crect x=\'40\' y=\'13\' width=\'4\' height=\'8\' fill=\'%23ec4899\'/%3E%3C/g%3E%3C/svg%3E")';

    const dreamyBg = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'220\' height=\'220\' viewBox=\'0 0 220 220\'%3E%3Cg fill=\'%23c4b5fd\' opacity=\'0.14\'%3E%3Cpath d=\'M35,55 a14,14 0 0,1 26,-4 a18,18 0 0,1 32,2 a12,12 0 0,1 14,18 h-72 a10,10 0 0,1 0,-16 z\'/%3E%3Cpath d=\'M135,155 a12,12 0 0,1 22,-3 a15,15 0 0,1 26,2 a10,10 0 0,1 12,15 h-60 a8,8 0 0,1 0,-14 z\'/%3E%3C/g%3E%3Cg stroke=\'%23d8b4fe\' stroke-width=\'1.2\' fill=\'%23f9a8d4\' fill-opacity=\'0.06\' opacity=\'0.32\'%3E%3Ccircle cx=\'165\' cy=\'55\' r=\'15\'/%3E%3Ccircle cx=\'55\' cy=\'165\' r=\'10\'/%3E%3C/g%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'220\' height=\'220\' viewBox=\'0 0 220 220\'%3E%3Cg fill=\'%23ffffff\' opacity=\'0.65\'%3E%3Cpath d=\'M35,55 a14,14 0 0,1 26,-4 a18,18 0 0,1 32,2 a12,12 0 0,1 14,18 h-72 a10,10 0 0,1 0,-16 z\'/%3E%3Cpath d=\'M135,155 a12,12 0 0,1 22,-3 a15,15 0 0,1 26,2 a10,10 0 0,1 12,15 h-60 a8,8 0 0,1 0,-14 z\'/%3E%3C/g%3E%3Cg stroke=\'%23ffffff\' stroke-width=\'1.8\' fill=\'%23f472b6\' fill-opacity=\'0.12\' opacity=\'0.75\'%3E%3Ccircle cx=\'165\' cy=\'55\' r=\'16\'/%3E%3Ccircle cx=\'55\' cy=\'165\' r=\'11\'/%3E%3C/g%3E%3C/svg%3E")';
    const dreamySpiralL = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'28\' height=\'32\' viewBox=\'0 0 28 32\'%3E%3Cpath d=\'M4,10 C16,6 16,24 4,20\' fill=\'none\' stroke=\'%239ec5e0\' stroke-width=\'3\' stroke-linecap=\'round\'/%3E%3Ccircle cx=\'14\' cy=\'15\' r=\'3\' fill=\'%231f273b\' stroke=\'%239ec5e0\' stroke-width=\'1.2\'/%3E%3Cline x1=\'25\' y1=\'0\' x2=\'25\' y2=\'32\' stroke=\'%23dca7c2\' stroke-width=\'1.2\' opacity=\'0.55\'/%3E%3C/svg%3E")';
    const dreamyStamp = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'20\' height=\'20\' viewBox=\'0 0 20 20\'%3E%3Ccircle cx=\'10\' cy=\'10\' r=\'6\' fill=\'%23352c47\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'20\' height=\'20\' viewBox=\'0 0 20 20\'%3E%3Ccircle cx=\'10\' cy=\'10\' r=\'6\' fill=\'%23ffffff\'/%3E%3C/svg%3E")';
    const dreamyLace = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'32\' height=\'18\' viewBox=\'0 0 32 18\'%3E%3Ccircle cx=\'8\' cy=\'12\' r=\'8\' fill=\'%232d2540\'/%3E%3Ccircle cx=\'24\' cy=\'12\' r=\'8\' fill=\'%232d2540\'/%3E%3Crect x=\'0\' y=\'11\' width=\'32\' height=\'7\' fill=\'%232d2540\'/%3E%3Cline x1=\'0\' y1=\'14\' x2=\'32\' y2=\'14\' stroke=\'%23d5b8d8\' stroke-width=\'1.2\' stroke-dasharray=\'4,4\' opacity=\'0.65\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'32\' height=\'18\' viewBox=\'0 0 32 18\'%3E%3Ccircle cx=\'8\' cy=\'12\' r=\'8\' fill=\'%23ffffff\' stroke=\'%23c7d2fe\' stroke-width=\'1.2\'/%3E%3Ccircle cx=\'24\' cy=\'12\' r=\'8\' fill=\'%23ffffff\' stroke=\'%23c7d2fe\' stroke-width=\'1.2\'/%3E%3Crect x=\'0\' y=\'11\' width=\'32\' height=\'7\' fill=\'%23ffffff\'/%3E%3Cline x1=\'0\' y1=\'14\' x2=\'32\' y2=\'14\' stroke=\'%2393c5fd\' stroke-width=\'1.3\' stroke-dasharray=\'4,4\'/%3E%3C/svg%3E")';
    const dreamyPlaid = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'36\' height=\'36\' viewBox=\'0 0 36 36\'%3E%3Crect width=\'36\' height=\'36\' fill=\'%23211b30\'/%3E%3Crect width=\'18\' height=\'36\' fill=\'%232b233d\' fill-opacity=\'0.5\'/%3E%3Crect width=\'36\' height=\'18\' fill=\'%2333243b\' fill-opacity=\'0.35\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'36\' height=\'36\' viewBox=\'0 0 36 36\'%3E%3Crect width=\'36\' height=\'36\' fill=\'%23f8faff\'/%3E%3Crect width=\'18\' height=\'36\' fill=\'%23e0e7ff\' fill-opacity=\'0.45\'/%3E%3Crect width=\'36\' height=\'18\' fill=\'%23fce7f3\' fill-opacity=\'0.35\'/%3E%3C/svg%3E")';
    const dreamyBunnyL = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 80 44\'%3E%3Cg%3E%3Cellipse cx=\'22\' cy=\'14\' rx=\'5.5\' ry=\'11\' transform=\'rotate(-10 22 14)\' fill=\'%23ffffff\' stroke=\'%236366f1\' stroke-width=\'2\'/%3E%3Cellipse cx=\'22\' cy=\'14\' rx=\'2.8\' ry=\'7\' transform=\'rotate(-10 22 14)\' fill=\'%23fbcfe8\'/%3E%3Cellipse cx=\'34\' cy=\'14\' rx=\'5.5\' ry=\'11\' transform=\'rotate(10 34 14)\' fill=\'%23ffffff\' stroke=\'%236366f1\' stroke-width=\'2\'/%3E%3Cellipse cx=\'34\' cy=\'14\' rx=\'2.8\' ry=\'7\' transform=\'rotate(10 34 14)\' fill=\'%23fbcfe8\'/%3E%3Cpath d=\'M12,34 C12,20 44,20 44,34 C44,40 12,40 12,34 Z\' fill=\'%23ffffff\' stroke=\'%236366f1\' stroke-width=\'2\'/%3E%3Ccircle cx=\'22\' cy=\'30\' r=\'2\' fill=\'%23312e81\'/%3E%3Ccircle cx=\'34\' cy=\'30\' r=\'2\' fill=\'%23312e81\'/%3E%3Cellipse cx=\'18\' cy=\'33\' rx=\'3\' ry=\'1.5\' fill=\'%23f472b6\' opacity=\'0.6\'/%3E%3Cellipse cx=\'38\' cy=\'33\' rx=\'3\' ry=\'1.5\' fill=\'%23f472b6\' opacity=\'0.6\'/%3E%3Cpath d=\'M25,32 q3,3 6,0\' fill=\'none\' stroke=\'%23312e81\' stroke-width=\'1.8\' stroke-linecap=\'round\'/%3E%3Cpath d=\'M48,36 a8,8 0 0,1 14,-3 a9,9 0 0,1 14,3 h-28 z\' fill=\'%23fce7f3\' stroke=\'%23f472b6\' stroke-width=\'1.5\'/%3E%3C/g%3E%3C/svg%3E")';
    const dreamyKittyR = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 80 44\'%3E%3Cg%3E%3Cpath d=\'M10,24 C4,18 4,32 10,26 L16,26 L22,26 C28,32 28,18 22,24 Z\' fill=\'%23f9a8d4\' stroke=\'%23db2777\' stroke-width=\'1.6\' stroke-linejoin=\'round\'/%3E%3Ccircle cx=\'16\' cy=\'25\' r=\'3\' fill=\'%23fce7f3\' stroke=\'%23db2777\' stroke-width=\'1.5\'/%3E%3Cpath d=\'M38,28 L35,14 L46,21 Z\' fill=\'%23ffffff\' stroke=\'%23ec4899\' stroke-width=\'2\' stroke-linejoin=\'round\'/%3E%3Cpath d=\'M66,28 L69,14 L58,21 Z\' fill=\'%23ffffff\' stroke=\'%23ec4899\' stroke-width=\'2\' stroke-linejoin=\'round\'/%3E%3Cellipse cx=\'52\' cy=\'30\' rx=\'16\' ry=\'11\' fill=\'%23ffffff\' stroke=\'%23ec4899\' stroke-width=\'2\'/%3E%3Cpath d=\'M43,29 q3,3 6,0\' fill=\'none\' stroke=\'%23be185d\' stroke-width=\'1.8\' stroke-linecap=\'round\'/%3E%3Cpath d=\'M55,29 q3,3 6,0\' fill=\'none\' stroke=\'%23be185d\' stroke-width=\'1.8\' stroke-linecap=\'round\'/%3E%3C/g%3E%3C/svg%3E")';

    const oceanBg = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\'%3E%3Cdefs%3E%3Cpattern id=\'odgrid\' width=\'32\' height=\'32\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 32 0 L 0 0 0 32\' fill=\'none\' stroke=\'%231e3a5f\' stroke-width=\'0.6\' opacity=\'0.45\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'160\' height=\'160\' fill=\'url(%23odgrid)\'/%3E%3Ccircle cx=\'32\' cy=\'28\' r=\'6\' fill=\'none\' stroke=\'%237dd3fc\' stroke-width=\'1.2\' opacity=\'0.4\'/%3E%3Ccircle cx=\'125\' cy=\'110\' r=\'8\' fill=\'none\' stroke=\'%23f9a8d4\' stroke-width=\'1.2\' opacity=\'0.4\'/%3E%3Cpath d=\'M115,32 L117,38 L123,40 L117,42 L115,48 L113,42 L107,40 L113,38 Z\' fill=\'%23fde047\' opacity=\'0.5\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\'%3E%3Cdefs%3E%3Cpattern id=\'ogrid\' width=\'32\' height=\'32\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 32 0 L 0 0 0 32\' fill=\'none\' stroke=\'%23bae6fd\' stroke-width=\'0.6\' opacity=\'0.55\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'160\' height=\'160\' fill=\'url(%23ogrid)\'/%3E%3Ccircle cx=\'32\' cy=\'28\' r=\'6\' fill=\'none\' stroke=\'%237dd3fc\' stroke-width=\'1.2\' opacity=\'0.5\'/%3E%3Ccircle cx=\'125\' cy=\'110\' r=\'9\' fill=\'none\' stroke=\'%23f9a8d4\' stroke-width=\'1.2\' opacity=\'0.5\'/%3E%3Cpath d=\'M115,32 L117,38 L123,40 L117,42 L115,48 L113,42 L107,40 L113,38 Z\' fill=\'%23fde047\' opacity=\'0.6\'/%3E%3C/svg%3E")';
    const oceanAquarium = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'320\' height=\'110\' viewBox=\'0 0 320 110\' preserveAspectRatio=\'none\'%3E%3Cdefs%3E%3ClinearGradient id=\'waterD\' x1=\'0\' y1=\'0\' x2=\'0\' y2=\'1\'%3E%3Cstop offset=\'0%25\' stop-color=\'%230f2942\' stop-opacity=\'0.95\'/%3E%3Cstop offset=\'60%25\' stop-color=\'%2317153b\' stop-opacity=\'0.92\'/%3E%3Cstop offset=\'88%25\' stop-color=\'%232e1042\' stop-opacity=\'0.9\'/%3E%3Cstop offset=\'100%25\' stop-color=\'%23422006\' stop-opacity=\'0.85\'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=\'320\' height=\'110\' fill=\'url(%23waterD)\'/%3E%3Cpath d=\'M0,10 Q20,4 40,10 T80,10 T120,10 T160,10 T200,10 T240,10 T280,10 T320,10 V0 H0 Z\' fill=\'%2338bdf8\' opacity=\'0.35\'/%3E%3Cpath d=\'M0,110 V96 Q40,90 80,96 T160,95 T240,97 T320,94 V110 Z\' fill=\'%23ca8a04\' opacity=\'0.35\'/%3E%3Cg opacity=\'0.5\'%3E%3Cpath d=\'M18,98 Q12,78 20,64 Q24,78 18,98\' fill=\'%232dd4bf\'/%3E%3Cpath d=\'M290,98 Q284,75 292,60 Q298,75 290,98\' fill=\'%23f472b6\'/%3E%3Ccircle cx=\'85\' cy=\'42\' r=\'4\' fill=\'none\' stroke=\'%237dd3fc\' stroke-width=\'1\'/%3E%3Cpath d=\'M140,30 C146,26 152,26 156,30 L162,26 V34 L156,30 C152,34 146,34 140,30 Z\' fill=\'%237dd3fc\'/%3E%3C/g%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'320\' height=\'110\' viewBox=\'0 0 320 110\' preserveAspectRatio=\'none\'%3E%3Cdefs%3E%3ClinearGradient id=\'waterL\' x1=\'0\' y1=\'0\' x2=\'0\' y2=\'1\'%3E%3Cstop offset=\'0%25\' stop-color=\'%23e0f2fe\' stop-opacity=\'0.9\'/%3E%3Cstop offset=\'65%25\' stop-color=\'%23f0f9ff\' stop-opacity=\'0.85\'/%3E%3Cstop offset=\'88%25\' stop-color=\'%23fce7f3\' stop-opacity=\'0.75\'/%3E%3Cstop offset=\'100%25\' stop-color=\'%23fef3c7\' stop-opacity=\'0.95\'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=\'320\' height=\'110\' fill=\'url(%23waterL)\'/%3E%3Cpath d=\'M0,10 Q20,4 40,10 T80,10 T120,10 T160,10 T200,10 T240,10 T280,10 T320,10 V0 H0 Z\' fill=\'%23bae6fd\' opacity=\'0.65\'/%3E%3Cpath d=\'M0,110 V96 Q40,90 80,96 T160,95 T240,97 T320,94 V110 Z\' fill=\'%23fde68a\' opacity=\'0.65\'/%3E%3Cg opacity=\'0.45\'%3E%3Cpath d=\'M18,98 Q12,78 20,64 Q24,78 18,98\' fill=\'%236ee7b7\'/%3E%3Cpath d=\'M290,98 Q284,75 292,60 Q298,75 290,98\' fill=\'%23f472b6\'/%3E%3Cpath d=\'M140,30 C146,26 152,26 156,30 L162,26 V34 L156,30 C152,34 146,34 140,30 Z\' fill=\'%237dd3fc\'/%3E%3C/g%3E%3C/svg%3E")';
    const oceanJellyL = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 56 40\'%3E%3Cpath d=\'M14,20 C14,8 42,8 42,20 C42,24 38,26 34,25 C30,24 26,24 22,25 C18,26 14,24 14,20 Z\' fill=\'%23f9a8d4\' stroke=\'%23ec4899\' stroke-width=\'1.5\'/%3E%3Cpath d=\'M18,16 C18,11 38,11 38,16\' fill=\'%23fce7f3\'/%3E%3Ccircle cx=\'22\' cy=\'19\' r=\'1.5\' fill=\'%23831843\'/%3E%3Ccircle cx=\'34\' cy=\'19\' r=\'1.5\' fill=\'%23831843\'/%3E%3Cpath d=\'M20,25 Q17,32 21,38 M26,25 Q29,32 26,39 M31,25 Q28,33 32,39 M36,25 Q39,32 35,38\' fill=\'none\' stroke=\'%23f472b6\' stroke-width=\'2\' stroke-linecap=\'round\'/%3E%3Ccircle cx=\'10\' cy=\'12\' r=\'2.5\' fill=\'%23fef08a\'/%3E%3C/svg%3E")';
    const oceanWhaleR = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 64 40\'%3E%3Cpath d=\'M26,12 Q22,4 16,6 M28,12 Q32,4 38,6\' fill=\'none\' stroke=\'%2338bdf8\' stroke-width=\'2\' stroke-linecap=\'round\'/%3E%3Cpath d=\'M10,28 C10,15 24,13 36,16 C44,18 50,23 56,16 C58,22 54,28 48,30 C38,34 16,34 10,28 Z\' fill=\'%2393c5fd\' stroke=\'%233b82f6\' stroke-width=\'1.5\'/%3E%3Cpath d=\'M12,28 C18,33 36,33 46,29 C38,26 22,25 12,28 Z\' fill=\'%23fdf4ff\'/%3E%3Ccircle cx=\'20\' cy=\'23\' r=\'2\' fill=\'%231e3a8a\'/%3E%3Cpath d=\'M32,19 L33,22 L36,23 L33,24 L32,27 L31,24 L28,23 L31,22 Z\' fill=\'%23fef08a\'/%3E%3C/svg%3E")';
    const oceanQuoteLines = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'84\' viewBox=\'0 0 180 84\'%3E%3Cline x1=\'0\' y1=\'28\' x2=\'180\' y2=\'28\' stroke=\'%2338bdf8\' stroke-width=\'1\' stroke-dasharray=\'3,2\' opacity=\'0.3\'/%3E%3Cline x1=\'0\' y1=\'56\' x2=\'180\' y2=\'56\' stroke=\'%23f9a8d4\' stroke-width=\'1\' stroke-dasharray=\'3,2\' opacity=\'0.3\'/%3E%3Ccircle cx=\'156\' cy=\'20\' r=\'5\' fill=\'none\' stroke=\'%237dd3fc\' stroke-width=\'1\' opacity=\'0.4\'/%3E%3C/svg%3E")';

    const vampireBg = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\' shape-rendering=\'crispEdges\'%3E%3Cdefs%3E%3Cpattern id=\'ggrid\' width=\'32\' height=\'32\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 32 0 L 0 0 0 32\' fill=\'none\' stroke=\'%2326262b\' stroke-width=\'0.7\' opacity=\'0.6\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'160\' height=\'160\' fill=\'url(%23ggrid)\'/%3E%3Cg fill=\'%23991b1b\' opacity=\'0.4\'%3E%3Crect x=\'28\' y=\'24\' width=\'6\' height=\'6\'/%3E%3Crect x=\'30\' y=\'22\' width=\'2\' height=\'10\'/%3E%3C/g%3E%3Cg fill=\'%2371717a\' opacity=\'0.35\'%3E%3Cpath d=\'M120,110 h2 v6 h6 v2 h-6 v6 h-2 v-6 h-6 v-2 h6 z\'/%3E%3C/g%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\' shape-rendering=\'crispEdges\'%3E%3Cdefs%3E%3Cpattern id=\'glgrid\' width=\'32\' height=\'32\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 32 0 L 0 0 0 32\' fill=\'none\' stroke=\'%23a1a1aa\' stroke-width=\'0.6\' opacity=\'0.4\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'160\' height=\'160\' fill=\'url(%23glgrid)\'/%3E%3Cg fill=\'%23991b1b\' opacity=\'0.25\'%3E%3Crect x=\'28\' y=\'24\' width=\'6\' height=\'6\'/%3E%3C/g%3E%3C/svg%3E")';
    const vampireVine = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'48\' viewBox=\'0 0 16 48\' shape-rendering=\'crispEdges\'%3E%3Crect width=\'16\' height=\'48\' fill=\'%23121216\'/%3E%3Crect x=\'0\' y=\'0\' width=\'2\' height=\'48\' fill=\'%23d4af37\'/%3E%3Crect x=\'14\' y=\'0\' width=\'1\' height=\'48\' fill=\'%237f1d1d\'/%3E%3Cpath d=\'M7,0 V48\' stroke=\'%2352525b\' stroke-width=\'2\'/%3E%3Crect x=\'4\' y=\'6\' width=\'6\' height=\'6\' fill=\'%23dc2626\'/%3E%3Crect x=\'6\' y=\'8\' width=\'2\' height=\'2\' fill=\'%23fca5a5\'/%3E%3Crect x=\'5\' y=\'28\' width=\'6\' height=\'6\' fill=\'%23f4f4f5\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'48\' viewBox=\'0 0 16 48\' shape-rendering=\'crispEdges\'%3E%3Crect width=\'16\' height=\'48\' fill=\'%23e4e4e7\'/%3E%3Crect x=\'0\' y=\'0\' width=\'2\' height=\'48\' fill=\'%2318181b\'/%3E%3Crect x=\'14\' y=\'0\' width=\'1.5\' height=\'48\' fill=\'%23991b1b\'/%3E%3Cpath d=\'M7,0 V48\' stroke=\'%233f3f46\' stroke-width=\'2\'/%3E%3Crect x=\'4\' y=\'6\' width=\'6\' height=\'6\' fill=\'%23dc2626\'/%3E%3Crect x=\'5\' y=\'28\' width=\'6\' height=\'6\' fill=\'%2327272a\'/%3E%3C/svg%3E")';
    const vampireTarot = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'200\' height=\'140\' viewBox=\'0 0 200 140\' shape-rendering=\'crispEdges\'%3E%3Crect x=\'6\' y=\'6\' width=\'188\' height=\'128\' fill=\'none\' stroke=\'%23c5a059\' stroke-width=\'1\' opacity=\'0.35\'/%3E%3Cg fill=\'%23c5a059\' opacity=\'0.22\'%3E%3Cpath d=\'M24,20 h2 v4 h4 v2 h-4 v4 h-2 v-4 h-4 v-2 h4 z\'/%3E%3Cpath d=\'M172,106 h2 v4 h4 v2 h-4 v4 h-2 v-4 h-4 v-2 h4 z\'/%3E%3C/g%3E%3C/svg%3E")';
    const vampireScroll = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'90\' viewBox=\'0 0 180 90\' shape-rendering=\'crispEdges\'%3E%3Cline x1=\'16\' y1=\'30\' x2=\'164\' y2=\'30\' stroke=\'%2378350f\' stroke-width=\'1\' stroke-dasharray=\'12,4\' opacity=\'0.32\'/%3E%3Cline x1=\'16\' y1=\'60\' x2=\'164\' y2=\'60\' stroke=\'%2378350f\' stroke-width=\'1\' stroke-dasharray=\'12,4\' opacity=\'0.32\'/%3E%3Cline x1=\'16\' y1=\'89\' x2=\'164\' y2=\'89\' stroke=\'%2378350f\' stroke-width=\'1\' stroke-dasharray=\'12,4\' opacity=\'0.32\'/%3E%3C/svg%3E")';
    const vampireCandleL = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 56 36\' shape-rendering=\'crispEdges\'%3E%3Crect x=\'10\' y=\'14\' width=\'10\' height=\'20\' fill=\'%23d4d4d8\'/%3E%3Crect x=\'12\' y=\'16\' width=\'6\' height=\'18\' fill=\'%23f4f4f5\'/%3E%3Crect x=\'13\' y=\'4\' width=\'4\' height=\'8\' fill=\'%23f59e0b\'/%3E%3Crect x=\'14\' y=\'6\' width=\'2\' height=\'5\' fill=\'%23fef08a\'/%3E%3Crect x=\'6\' y=\'32\' width=\'18\' height=\'4\' fill=\'%23d4af37\'/%3E%3Crect x=\'26\' y=\'18\' width=\'16\' height=\'14\' fill=\'%237f1d1d\'/%3E%3Crect x=\'28\' y=\'16\' width=\'12\' height=\'14\' fill=\'%23b91c1c\'/%3E%3Crect x=\'30\' y=\'20\' width=\'8\' height=\'6\' fill=\'%23ef4444\'/%3E%3C/svg%3E")';
    const vampireRavenR = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 56 36\' shape-rendering=\'crispEdges\'%3E%3Cpath d=\'M8,32 H48 V35 H8 Z\' fill=\'%23d4af37\'/%3E%3Crect x=\'18\' y=\'10\' width=\'14\' height=\'18\' fill=\'%2318181b\'/%3E%3Crect x=\'22\' y=\'6\' width=\'12\' height=\'8\' fill=\'%2327272a\'/%3E%3Crect x=\'34\' y=\'8\' width=\'6\' height=\'4\' fill=\'%2371717a\'/%3E%3Crect x=\'28\' y=\'8\' width=\'2\' height=\'2\' fill=\'%23ef4444\'/%3E%3Crect x=\'38\' y=\'14\' width=\'8\' height=\'8\' fill=\'%23d4af37\'/%3E%3Crect x=\'41\' y=\'22\' width=\'2\' height=\'10\' fill=\'%23d4af37\'/%3E%3C/svg%3E")';

    const cotrangBg = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\'%3E%3Cdefs%3E%3Cpattern id=\'cpdgrid\' width=\'40\' height=\'40\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 0 20 Q 10 10 20 20 T 40 20\' fill=\'none\' stroke=\'%23d4af37\' stroke-width=\'0.6\' opacity=\'0.22\'/%3E%3Cpath d=\'M 20 0 Q 30 10 20 20 T 20 40\' fill=\'none\' stroke=\'%232a9d8f\' stroke-width=\'0.5\' opacity=\'0.2\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'160\' height=\'160\' fill=\'url(%23cpdgrid)\'/%3E%3Cg fill=\'%23e5b842\' opacity=\'0.35\'%3E%3Cpath d=\'M30,24 l3,-3 l3,3 l-3,3 z\'/%3E%3C/g%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\'%3E%3Cdefs%3E%3Cpattern id=\'cpgrid\' width=\'40\' height=\'40\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 0 20 Q 10 10 20 20 T 40 20\' fill=\'none\' stroke=\'%23d4af37\' stroke-width=\'0.6\' opacity=\'0.28\'/%3E%3Cpath d=\'M 20 0 Q 30 10 20 20 T 20 40\' fill=\'none\' stroke=\'%232a9d8f\' stroke-width=\'0.5\' opacity=\'0.2\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'160\' height=\'160\' fill=\'url(%23cpgrid)\'/%3E%3Cg fill=\'%232a9d8f\' opacity=\'0.25\'%3E%3Cpath d=\'M120,110 l4,-4 l4,4 l-4,4 z\'/%3E%3C/g%3E%3C/svg%3E")';
    const cotrangBook = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'360\' height=\'120\' viewBox=\'0 0 360 120\' preserveAspectRatio=\'none\'%3E%3Crect width=\'360\' height=\'120\' fill=\'%23171412\'/%3E%3Crect x=\'348\' y=\'4\' width=\'4\' height=\'112\' fill=\'%232b231d\' stroke=\'%23d4af37\' stroke-width=\'0.7\'/%3E%3Crect x=\'352\' y=\'7\' width=\'4\' height=\'106\' fill=\'%23211b16\' stroke=\'%23d4af37\' stroke-width=\'0.7\'/%3E%3Crect x=\'356\' y=\'10\' width=\'4\' height=\'100\' fill=\'%23134e4a\'/%3E%3Crect x=\'0\' y=\'0\' width=\'34\' height=\'120\' fill=\'%23134e4a\'/%3E%3Cline x1=\'9\' y1=\'0\' x2=\'9\' y2=\'120\' stroke=\'%23e5b842\' stroke-width=\'1.2\'/%3E%3Cline x1=\'0\' y1=\'22\' x2=\'9\' y2=\'22\' stroke=\'%23e5b842\' stroke-width=\'1.5\'/%3E%3Cline x1=\'0\' y1=\'48\' x2=\'9\' y2=\'48\' stroke=\'%23e5b842\' stroke-width=\'1.5\'/%3E%3Cline x1=\'0\' y1=\'74\' x2=\'9\' y2=\'74\' stroke=\'%23e5b842\' stroke-width=\'1.5\'/%3E%3Cline x1=\'0\' y1=\'100\' x2=\'9\' y2=\'100\' stroke=\'%23e5b842\' stroke-width=\'1.5\'/%3E%3Crect x=\'14\' y=\'14\' width=\'15\' height=\'92\' rx=\'6\' fill=\'%234a1212\' stroke=\'%23e5b842\' stroke-width=\'1.2\'/%3E%3Cline x1=\'34\' y1=\'0\' x2=\'34\' y2=\'120\' stroke=\'%23e5b842\' stroke-width=\'2\'/%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'360\' height=\'120\' viewBox=\'0 0 360 120\' preserveAspectRatio=\'none\'%3E%3Crect width=\'360\' height=\'120\' fill=\'%23fdf8eb\'/%3E%3Crect x=\'348\' y=\'4\' width=\'4\' height=\'112\' fill=\'%23efe4c8\' stroke=\'%23c5a059\' stroke-width=\'0.7\'/%3E%3Crect x=\'352\' y=\'7\' width=\'4\' height=\'106\' fill=\'%23e5d5b0\' stroke=\'%23c5a059\' stroke-width=\'0.7\'/%3E%3Crect x=\'356\' y=\'10\' width=\'4\' height=\'100\' fill=\'%23226f63\'/%3E%3Crect x=\'0\' y=\'0\' width=\'34\' height=\'120\' fill=\'%231f6f61\'/%3E%3Cline x1=\'9\' y1=\'0\' x2=\'9\' y2=\'120\' stroke=\'%23f4e7c3\' stroke-width=\'1.2\'/%3E%3Cline x1=\'0\' y1=\'22\' x2=\'9\' y2=\'22\' stroke=\'%23f4e7c3\' stroke-width=\'1.5\'/%3E%3Cline x1=\'0\' y1=\'48\' x2=\'9\' y2=\'48\' stroke=\'%23f4e7c3\' stroke-width=\'1.5\'/%3E%3Cline x1=\'0\' y1=\'74\' x2=\'9\' y2=\'74\' stroke=\'%23f4e7c3\' stroke-width=\'1.5\'/%3E%3Cline x1=\'0\' y1=\'100\' x2=\'9\' y2=\'100\' stroke=\'%23f4e7c3\' stroke-width=\'1.5\'/%3E%3Crect x=\'14\' y=\'14\' width=\'15\' height=\'92\' rx=\'6\' fill=\'%23fdf8eb\' stroke=\'%23d4af37\' stroke-width=\'1.2\'/%3E%3Cline x1=\'34\' y1=\'0\' x2=\'34\' y2=\'120\' stroke=\'%23d4af37\' stroke-width=\'2\'/%3E%3C/svg%3E")';
    const cotrangQianWen = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'100\' viewBox=\'0 0 180 100\'%3E%3Cline x1=\'45\' y1=\'0\' x2=\'45\' y2=\'100\' stroke=\'%23d4af37\' stroke-width=\'0.7\' opacity=\'0.28\'/%3E%3Cline x1=\'90\' y1=\'0\' x2=\'90\' y2=\'100\' stroke=\'%23d4af37\' stroke-width=\'0.7\' opacity=\'0.28\'/%3E%3Cline x1=\'135\' y1=\'0\' x2=\'135\' y2=\'100\' stroke=\'%23d4af37\' stroke-width=\'0.7\' opacity=\'0.28\'/%3E%3Cpath d=\'M160,12 Q172,18 164,32 Q156,22 160,12 Z\' fill=\'%232a9d8f\' opacity=\'0.25\'/%3E%3C/svg%3E")';
    const cotrangLanternL = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 64 40\'%3E%3Cpath d=\'M8,32 Q14,22 24,26 Q30,18 40,24 Q48,22 52,32 Z\' fill=\'%232a9d8f\' stroke=\'%23e5b842\' stroke-width=\'1.5\'/%3E%3Cellipse cx=\'24\' cy=\'14\' rx=\'10\' ry=\'8\' fill=\'%23b82921\' stroke=\'%23e5b842\' stroke-width=\'1.5\'/%3E%3Ccircle cx=\'24\' cy=\'14\' r=\'3.5\' fill=\'%23fef08a\'/%3E%3C/svg%3E")';
    const cotrangJadeR = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 64 40\'%3E%3Ccircle cx=\'22\' cy=\'22\' r=\'9\' fill=\'none\' stroke=\'%2348a999\' stroke-width=\'4\'/%3E%3Ccircle cx=\'22\' cy=\'22\' r=\'9\' fill=\'none\' stroke=\'%23e5b842\' stroke-width=\'1.2\'/%3E%3Cpath d=\'M22,28 Q26,35 20,39 M22,28 Q18,35 25,39\' stroke=\'%23e11d48\' stroke-width=\'2.5\' fill=\'none\'/%3E%3Cg transform=\'translate(44,16) rotate(15)\'%3E%3Cpath d=\'M0,0 C-10,-10 -14,2 -2,4 C-12,8 -8,16 0,6 C8,16 12,8 2,4 C14,2 10,-10 0,0 Z\' fill=\'%23e5b842\' stroke=\'%23171412\' stroke-width=\'1.2\'/%3E%3C/g%3E%3C/svg%3E")';

    const cyberBg = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\'%3E%3Cdefs%3E%3Cpattern id=\'cgrid\' width=\'20\' height=\'20\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 20 0 L 0 0 0 20\' fill=\'none\' stroke=\'%23a855f7\' stroke-width=\'0.5\' opacity=\'0.22\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'160\' height=\'160\' fill=\'url(%23cgrid)\'/%3E%3Cg fill=\'%2300f0ff\' opacity=\'0.45\'%3E%3Cpath d=\'M30,18 L32,26 L40,28 L32,30 L30,38 L28,30 L20,28 L28,26 Z\'/%3E%3C/g%3E%3Cg fill=\'%23ff0055\' opacity=\'0.4\'%3E%3Cpath d=\'M120,108 L121.5,114 L128,115.5 L121.5,117 L120,123 L118.5,117 L112,115.5 L118.5,114 Z\'/%3E%3C/g%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'140\' height=\'140\' viewBox=\'0 0 140 140\'%3E%3Cdefs%3E%3Cpattern id=\'clgrid\' width=\'20\' height=\'20\' patternUnits=\'userSpaceOnUse\'%3E%3Cpath d=\'M 20 0 L 0 0 0 20\' fill=\'none\' stroke=\'%23818cf8\' stroke-width=\'0.5\' opacity=\'0.32\'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width=\'140\' height=\'140\' fill=\'url(%23clgrid)\'/%3E%3Cg fill=\'%238b5cf6\' opacity=\'0.35\'%3E%3Cpath d=\'M28,18 L30,24 L36,26 L30,28 L28,34 L26,28 L20,26 L26,24 Z\'/%3E%3C/g%3E%3C/svg%3E")';
    const cyberGlobe = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'220\' height=\'120\' viewBox=\'0 0 220 120\'%3E%3Cg fill=\'none\' stroke=\'%2300f0ff\' stroke-width=\'0.8\' opacity=\'0.16\'%3E%3Ccircle cx=\'180\' cy=\'85\' r=\'28\'/%3E%3Cellipse cx=\'180\' cy=\'85\' rx=\'14\' ry=\'28\'/%3E%3Cellipse cx=\'180\' cy=\'85\' rx=\'28\' ry=\'12\'/%3E%3C/g%3E%3C/svg%3E")';
    const cyberAlert = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'80\' viewBox=\'0 0 180 80\'%3E%3Cline x1=\'0\' y1=\'26\' x2=\'180\' y2=\'26\' stroke=\'%23ff0055\' stroke-width=\'0.6\' stroke-dasharray=\'4,2\' opacity=\'0.25\'/%3E%3Cline x1=\'0\' y1=\'52\' x2=\'180\' y2=\'52\' stroke=\'%23ff0055\' stroke-width=\'0.6\' stroke-dasharray=\'4,2\' opacity=\'0.25\'/%3E%3C/svg%3E")';
    const cyberHudR = dark
      ? 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 80 32\' shape-rendering=\'crispEdges\'%3E%3Cg fill=\'%2300f0ff\'%3E%3Cpolygon points=\'4,28 10,16 14,16 8,28\'/%3E%3Cpolygon points=\'12,28 18,16 22,16 16,28\'/%3E%3Cpolygon points=\'20,28 26,16 30,16 24,28\'/%3E%3C/g%3E%3Cg fill=\'%23ff0055\'%3E%3Cpolygon points=\'28,28 34,16 38,16 32,28\'/%3E%3Cpolygon points=\'36,28 42,16 46,16 40,28\'/%3E%3C/g%3E%3Crect x=\'52\' y=\'14\' width=\'24\' height=\'14\' fill=\'%231e1b4b\' stroke=\'%23c084fc\' stroke-width=\'1.5\'/%3E%3Ctext x=\'55\' y=\'24\' fill=\'%2300f0ff\' font-family=\'monospace\' font-size=\'9\' font-weight=\'bold\'%3ELIVE%3C/text%3E%3C/svg%3E")'
      : 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 84 32\'%3E%3Ccircle cx=\'24\' cy=\'18\' r=\'7\' fill=\'%23f472b6\' stroke=\'%234c1d95\' stroke-width=\'1.5\'/%3E%3Ccircle cx=\'44\' cy=\'18\' r=\'7\' fill=\'%23a78bfa\' stroke=\'%234c1d95\' stroke-width=\'1.5\'/%3E%3Ccircle cx=\'64\' cy=\'18\' r=\'7\' fill=\'%2338bdf8\' stroke=\'%234c1d95\' stroke-width=\'1.5\'/%3E%3C/svg%3E")';

    return {
      y2kGrid, y2kDaizyLines, y2kCodeStars, y2kEarL, y2kEarR,
      lolitaBg, lolitaSpiralL, lolitaLines, lolitaFolder, lolitaBunnyL, lolitaBowR,
      dreamyBg, dreamySpiralL, dreamyStamp, dreamyLace, dreamyPlaid, dreamyBunnyL, dreamyKittyR,
      oceanBg, oceanAquarium, oceanJellyL, oceanWhaleR, oceanQuoteLines,
      vampireBg, vampireVine, vampireTarot, vampireScroll, vampireCandleL, vampireRavenR,
      cotrangBg, cotrangBook, cotrangQianWen, cotrangLanternL, cotrangJadeR,
      cyberBg, cyberGlobe, cyberAlert, cyberHudR
    };
  }

  function getCatPixelSVGs(P) {
    const pHex = P.pri.replace('#', '%23');
    const sHex = P.sec.replace('#', '%23');
    const aHex = P.acc.replace('#', '%23');
    const aiDefaultAv = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect width='24' height='24' fill='${pHex}'/%3E%3Cpath d='M5,11 V5 h3 v3 h8 V5 h3 v6 h1 v8 H4 v-8 z' fill='%23ffffff'/%3E%3Crect x='6' y='7' width='2' height='2' fill='${aHex}'/%3E%3Crect x='16' y='7' width='2' height='2' fill='${aHex}'/%3E%3Crect x='8' y='12' width='2' height='2' fill='%231e1b4b'/%3E%3Crect x='14' y='12' width='2' height='2' fill='%231e1b4b'/%3E%3Crect x='11' y='14' width='2' height='1' fill='${aHex}'/%3E%3C/svg%3E")`;
    const userDefaultAv = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect width='24' height='24' fill='${sHex}'/%3E%3Cpath d='M5,11 V5 h3 v3 h8 V5 h3 v6 h1 v8 H4 v-8 z' fill='%23fffbeb'/%3E%3Crect x='6' y='7' width='2' height='2' fill='${pHex}'/%3E%3Crect x='16' y='7' width='2' height='2' fill='${pHex}'/%3E%3Crect x='8' y='12' width='2' height='2' fill='%231e1b4b'/%3E%3Crect x='14' y='12' width='2' height='2' fill='%231e1b4b'/%3E%3Crect x='10' y='14' width='4' height='1' fill='%23f472b6'/%3E%3C/svg%3E")`;
    const catFabSVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Cpath d='M4,10 V4 h3 v3 h10 V4 h3 v6 h1 v9 H3 v-9 z' fill='%23ffffff' stroke='%23312e81' stroke-width='1.5'/%3E%3Crect x='5' y='6' width='2' height='2' fill='%23f9a8d4'/%3E%3Crect x='17' y='6' width='2' height='2' fill='%23f9a8d4'/%3E%3Crect x='7' y='11' width='2' height='3' fill='%23312e81'/%3E%3Crect x='15' y='11' width='2' height='3' fill='%23312e81'/%3E%3Crect x='5' y='14' width='2' height='1' fill='%23f472b6'/%3E%3Crect x='17' y='14' width='2' height='1' fill='%23f472b6'/%3E%3Crect x='11' y='13' width='2' height='2' fill='%23f472b6'/%3E%3C/svg%3E")`;
    return { aiDefaultAv, userDefaultAv, bookFabSVG: catFabSVG };
  }

  function getCatEffectiveBg(P, ast) {
    const dim = clamp(typeof CFG.cat.bgDim === 'number' ? CFG.cat.bgDim : 0.14, 0, 0.85);
    const dimLayer = `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim}))`;
    if (CUSTOM_BG && CFG.useCustomBg !== false) {
      return { img: `${dimLayer}, url("${CUSTOM_BG}")`, size: 'cover', pos: 'center center', rep: 'no-repeat' };
    }
    const c = P.c, a1 = P.pri, a2 = P.sec, dark = P.dark;
    let pat = '', sz = '160px 160px, cover';
    if (CFG.cat.bgStyle === 'y2k' || CFG.cat.bgStyle === 'pico') {
      pat = `${ast.y2kGrid}, linear-gradient(180deg, ${c.bg} 0%, ${mixHex(c.bg, c.panel2, 0.35)} 55%, ${c.bg} 100%)`;
    } else if (CFG.cat.bgStyle === 'lolita') {
      pat = `${ast.lolitaBg}, linear-gradient(135deg, ${c.bg} 0%, ${mixHex(c.bg, c.panel2, 0.55)} 50%, ${c.bg} 100%)`;
    } else if (CFG.cat.bgStyle === 'dreamy') {
      pat = `${ast.dreamyBg}, linear-gradient(135deg, ${c.bg} 0%, ${mixHex(c.bg, c.panel2, 0.6)} 50%, ${c.bg} 100%)`;
      sz = '220px 220px, cover';
    } else if (CFG.cat.bgStyle === 'ocean') {
      pat = `${ast.oceanBg}, linear-gradient(155deg, ${c.bg} 0%, ${mixHex(c.bg, c.panel2, 0.55)} 60%, ${c.bg} 100%)`;
    } else if (CFG.cat.bgStyle === 'vampire') {
      pat = `${ast.vampireBg}, linear-gradient(180deg, ${c.bg} 0%, ${mixHex(c.bg, c.panel2, 0.45)} 100%)`;
    } else if (CFG.cat.bgStyle === 'cotrang') {
      pat = `${ast.cotrangBg}, linear-gradient(160deg, ${c.bg} 0%, ${mixHex(c.bg, c.panel2, 0.55)} 100%)`;
    } else if (CFG.cat.bgStyle === 'cyberpunk') {
      pat = `${ast.cyberBg}, linear-gradient(135deg, ${c.bg} 0%, ${mixHex(c.bg, c.panel2, 0.5)} 100%)`;
    } else if (CFG.cat.bgStyle === 'manga') {
      pat = `radial-gradient(${rgba(a1, dark ? 0.18 : 0.22)} 1.5px, transparent 2px), linear-gradient(180deg, ${c.bg}, ${mixHex(c.bg, c.panel2, 0.35)})`;
      sz = '18px 18px, cover';
    } else {
      pat = `linear-gradient(135deg, ${c.bg} 0%, ${mixHex(c.bg, c.panel2, 0.55)} 50%, ${c.bg} 100%)`;
      sz = 'cover';
    }
    return {
      img: dim > 0.01 ? `${dimLayer}, ${pat}` : pat,
      size: dim > 0.01 ? `auto, ${sz}` : sz,
      pos: 'center center',
      rep: 'repeat'
    };
  }


  // ==================== 9. KHỐI BLOCKQUOTE (>) & BLOCK CODE (CÓ ĐỘ TRONG SUỐT + ĐỒNG BỘ MÀU NỀN + VIỀN/BÓNG/PIXEL) ====================
  function buildCatBoxStyles(P, ast, blurCSS) {
    const c = P.c, a1 = P.pri, a2 = P.sec, dark = P.dark;
    const bOn = CFG.cat.bordered;
    const shOn = CFG.cat.shadowed;
    const isPx = CFG.cat.artStyle === 'pixel';
    const cop = clamp(typeof CFG.cat.codeOpacity === 'number' ? CFG.cat.codeOpacity : 0.90, 0.15, 1);
    const codeBgBase = rgba(mixHex(c.panel, c.panel2, 0.45), cop);
    const bqBgBase = rgba(mixHex(c.panel2, c.panel, 0.35), cop);
    const bqRad = isPx ? '4px' : '14px';
    const codeRad = isPx ? '4px' : '14px';
    const boxSh = shOn ? (isPx ? `3px 3px 0px ${dark ? '#000000' : rgba('#1E1B4B', 0.28)}` : `0 6px 18px ${dark ? 'rgba(0,0,0,0.45)' : rgba(a1, 0.22)}`) : 'none';

    const innerCodeReset = `
      ms-code-block, .code-block:not(ms-code-block .code-block) {
        --mat-expansion-container-background-color: transparent !important;
        --mat-expansion-header-hover-state-layer-color: transparent !important;
        --mdc-filled-text-field-container-color: transparent !important;
        box-shadow: ${boxSh} !important;
        ${blurCSS}
      }
      ms-code-block .code-block,
      ms-code-block mat-expansion-panel,
      ms-code-block mat-expansion-panel-header,
      ms-code-block .mat-expansion-panel-body,
      ms-code-block .mat-expansion-panel-content,
      ms-code-block > *:not(.code-block-header),
      ms-code-block div:not(.code-block-header),
      ms-code-block pre, ms-code-block code {
        background: transparent !important; background-color: transparent !important;
        border: none !important; box-shadow: none !important;
      }
      ms-code-block mat-expansion-panel-header,
      ms-code-block .mat-expansion-panel-header,
      ms-code-block .code-block-header,
      ms-code-block [class*="header" i] {
        position: relative !important; top: auto !important; transform: none !important;
        z-index: 1 !important; height: auto !important; min-height: 32px !important;
      }
      ms-code-block *:not(mat-icon):not(.material-symbols-outlined):not(.google-symbols):not([class*="icon"]),
      .code-block *:not(mat-icon):not(.material-symbols-outlined):not(.google-symbols):not([class*="icon"]) {
        font-family: var(--font-code) !important;
      }
    `;

    let bqCSS = '';
    if (CFG.cat.bqStyle === 'simple') {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; background-image: none !important; ${blurCSS}
          border: ${bOn ? `1.5px solid ${rgba(a1, 0.78)}` : 'none'} !important; border-radius: 10px !important;
          box-shadow: ${shOn ? '0 4px 16px rgba(0, 0, 0, 0.25)' : 'none'} !important; padding: 12px 14px !important; margin: 12px 0 !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before, ms-chat-turn blockquote::after { content: none !important; display: none !important; }
      `;
    } else if (CFG.cat.bqStyle === 'y2k') {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; ${blurCSS}
          background-image: ${ast.y2kDaizyLines} !important; background-repeat: repeat !important; background-size: 180px 84px !important;
          border: ${bOn ? `1.5px solid ${a1}` : 'none'} !important; border-radius: ${bqRad} !important;
          box-shadow: ${boxSh} !important; padding: 26px 12px 16px 12px !important; margin: 14px 0 !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before {
          content: "Daizy!★  ( * ' ᴗ ' ) ✧" !important; position: absolute !important; top: 0 !important; left: 0 !important;
          background: linear-gradient(180deg, ${a1} 0%, ${a2} 100%) !important; color: ${P.headerText} !important; font-size: 9.5px !important; font-weight: 800 !important;
          padding: 2px 16px 2px 10px !important; clip-path: polygon(0 0, 100% 0, 88% 100%, 0 100%) !important;
        }
        ms-chat-turn blockquote::after {
          content: "☆   ur a star   ☆" !important; position: absolute !important; bottom: 3px !important; right: 12px !important; font-size: 8.5px !important; color: ${a1} !important; opacity: 0.8 !important;
        }
      `;
    } else if (CFG.cat.bqStyle === 'lolita') {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; ${blurCSS}
          background-image: ${ast.lolitaSpiralL}, ${ast.lolitaLines} !important; background-repeat: repeat-y, repeat !important; background-position: left top, left top !important; background-size: 24px 32px, 64px 32px !important;
          border: ${bOn ? `1.5px solid ${a1}` : 'none'} !important; border-radius: ${bqRad} !important;
          box-shadow: ${boxSh} !important; padding: 26px 12px 18px 30px !important; margin: 16px 2px !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before {
          content: "🎀 JUMINOCORE NOTE ── ★ ★ ★" !important; position: absolute !important; top: -10px !important; left: 28px !important;
          background: linear-gradient(90deg, ${a2} 0%, ${a1} 100%) !important; color: ${P.headerText} !important; font-size: 9px !important; font-weight: 800 !important;
          padding: 2px 12px !important; border: 1.5px solid #4a1d35 !important; clip-path: polygon(0 0, 100% 0, 94% 50%, 100% 100%, 0 100%, 6% 50%) !important;
        }
      `;
    } else if (CFG.cat.bqStyle === 'dreamy') {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; ${blurCSS}
          background-image: ${ast.dreamySpiralL}, ${ast.lolitaLines} !important; background-repeat: repeat-y, repeat !important; background-position: left top, left top !important; background-size: 28px 32px, 64px 32px !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${isPx ? '5px' : '18px'} !important;
          box-shadow: ${boxSh} !important; padding: 28px 14px 18px 34px !important; margin: 16px 2px !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before {
          content: "📎 SWEET MEMO ── ☁️ 01.01" !important; position: absolute !important; top: -11px !important; left: 32px !important;
          background: linear-gradient(90deg, ${a2} 0%, ${a1} 100%) !important; color: #ffffff !important; font-size: 9.5px !important; font-weight: 800 !important;
          padding: 2px 14px !important; border-radius: 12px !important;
        }
      `;
    } else if (CFG.cat.bqStyle === 'ocean') {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; ${blurCSS}
          background-image: ${ast.oceanQuoteLines} !important; background-repeat: repeat !important; background-size: 180px 84px !important;
          border: ${bOn ? `1.5px solid ${a1}` : 'none'} !important; border-left: 5px solid ${a2} !important; border-radius: ${bqRad} !important;
          box-shadow: ${boxSh} !important; padding: 26px 14px 14px 14px !important; margin: 14px 0 !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before {
          content: "🪼 MOON_JELLY_LOG ｡°✩ ( ˶ˆᗜˆ˵ )" !important; position: absolute !important; top: 0 !important; left: 0 !important;
          background: linear-gradient(90deg, ${a1} 0%, ${a2} 100%) !important; color: ${P.headerText} !important; font-size: 9px !important; font-weight: 800 !important;
          padding: 2px 16px 2px 10px !important; border-bottom-right-radius: 12px !important;
        }
      `;
    } else if (CFG.cat.bqStyle === 'vampire') {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; ${blurCSS}
          background-image: ${ast.vampireScroll} !important; background-repeat: repeat !important; background-size: 180px 90px !important;
          border: ${bOn ? `3px double ${a1}` : 'none'} !important; border-radius: ${bqRad} !important;
          box-shadow: ${boxSh} !important; padding: 32px 14px 18px 14px !important; margin: 16px 2px !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before {
          content: "🌸 ══ PARCHMENT OF FATE ══ 🎀" !important; position: absolute !important; top: 4px !important; left: 10px !important;
          background: linear-gradient(90deg, #991b1b 0%, #e11d48 50%, #991b1b 100%) !important; color: #fef08a !important; font-size: 9.5px !important; font-weight: 800 !important;
          padding: 2px 14px !important; border: 1.5px solid #d4af37 !important;
        }
      `;
    } else if (CFG.cat.bqStyle === 'cotrang') {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; ${blurCSS}
          background-image: ${ast.cotrangQianWen} !important; background-repeat: repeat !important; background-size: 180px 100px !important;
          border: ${bOn ? `1.5px solid ${a1}` : 'none'} !important; border-left: 6px solid #b82921 !important; border-radius: ${bqRad} !important;
          box-shadow: ${boxSh} !important; padding: 28px 14px 14px 14px !important; margin: 14px 2px !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before {
          content: "🎋 · 签 文 // THIÊN CƠ CÁC · 🏮" !important; position: absolute !important; top: 0 !important; left: 0 !important;
          background: linear-gradient(90deg, #9e1f18 0%, ${a1} 100%) !important; color: #fffbeb !important; font-size: 10px !important; font-weight: 800 !important;
          padding: 2px 16px 2px 10px !important; border-bottom-right-radius: 8px !important;
        }
      `;
    } else if (CFG.cat.bqStyle === 'cyberpunk') {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; ${blurCSS}
          background-image: ${ast.cyberAlert} !important; background-repeat: repeat !important; background-size: 180px 80px !important;
          border: ${bOn ? `1.5px solid #ff0055` : 'none'} !important; border-left: 5px solid #ff0055 !important; border-radius: ${bqRad} !important;
          box-shadow: ${boxSh} !important; padding: 26px 12px 12px 12px !important; margin: 12px 0 !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before {
          content: "⚠ // TERMINAL_ALERT_LOG ── [ACTIVE]" !important; position: absolute !important; top: 0 !important; left: 0 !important;
          background: #ff0055 !important; color: #ffffff !important; font-size: 9.5px !important; font-weight: 800 !important;
          padding: 2px 16px 2px 8px !important; clip-path: polygon(0 0, 100% 0, 90% 100%, 0 100%) !important;
        }
      `;
    } else {
      bqCSS = `
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; background-color: ${bqBgBase} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${P.text}` : 'none'} !important; border-radius: ${isPx ? '2px' : '10px'} !important;
          padding: 24px 14px 14px 14px !important; margin: 14px 4px !important; box-shadow: ${shOn ? `4px 4px 0px ${a1}` : 'none'} !important; color: ${P.text} !important;
        }
        ms-chat-turn blockquote::before {
          content: "💥 PERSONA SCENE // 🪡" !important; position: absolute !important; top: -11px !important; left: 14px !important;
          background: ${a1} !important; color: #ffffff !important; font-size: 9.5px !important; font-weight: 800 !important; padding: 1px 12px !important; transform: skewX(-10deg) !important;
        }
      `;
    }

    let codeCSS = '';
    const codeHdrLabels = {
      simple: '',
      y2k: '💻 CODE_VIEW.DAT ── [─][□][✕]',
      lolita: '📁 PIXEL_FILE.DAT ✦',
      dreamy: '💌 AIRMAIL STAMP ☁️',
      ocean: '🫧 AQUA_LOG.DAT',
      vampire: '☉ ── )) ☽ ● ☾ (( ── ARCANA XIII',
      cotrang: '📜 CỔ_TỊCH // THƯ_QUYỂN',
      cyberpunk: '🌐 [BOOT_SEQUENCE_INITIALIZED]',
      manga: '💥 PHANTOM_CODE //'
    };
    const cHdrTxt = codeHdrLabels[CFG.cat.codeStyle] || codeHdrLabels.y2k;

    if (CFG.cat.codeStyle === 'simple') {
      codeCSS = `
        ms-code-block, .code-block:not(ms-code-block .code-block) {
          display: block !important; background-color: ${codeBgBase} !important; background-image: none !important;
          border: ${bOn ? `1.5px solid ${rgba(a1, 0.85)}` : 'none'} !important; border-radius: 12px !important; margin: 12px 0 !important;
          box-shadow: ${shOn ? '0 4px 18px rgba(0, 0, 0, 0.28)' : 'none'} !important; overflow: hidden !important;
        }
        ms-code-block .code-block-header, .code-block-header {
          background: transparent !important; border-bottom: 1px dashed ${rgba(a1, 0.42)} !important; padding: 6px 12px !important;
        }
      `;
    } else if (CFG.cat.codeStyle === 'vampire') {
      codeCSS = `
        ms-code-block, .code-block:not(ms-code-block .code-block) {
          display: block !important; background-color: ${codeBgBase} !important; background-image: ${ast.vampireTarot} !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${codeRad} !important; margin: 14px 0 !important; overflow: hidden !important;
        }
        ms-code-block .code-block-header, .code-block-header {
          background: linear-gradient(90deg, ${rgba(a2, 0.75)} 0%, ${rgba(a1, 0.45)} 100%) !important; border-bottom: 1.5px solid ${a1} !important; padding: 4px 10px !important;
        }
      `;
    } else if (CFG.cat.codeStyle === 'dreamy') {
      codeCSS = `
        ms-code-block, .code-block:not(ms-code-block .code-block) {
          display: block !important; background-color: ${codeBgBase} !important;
          border: ${bOn ? `1.8px dashed ${a2}` : 'none'} !important; border-radius: ${codeRad} !important; margin: 14px 0 !important; overflow: hidden !important;
        }
        ms-code-block .code-block-header, .code-block-header {
          background: linear-gradient(90deg, ${rgba(a1, 0.48)} 0%, ${rgba(a2, 0.48)} 100%) !important; border-bottom: 1.5px dashed ${a1} !important; padding: 4px 12px !important;
        }
      `;
    } else if (CFG.cat.codeStyle === 'cotrang') {
      codeCSS = `
        ms-code-block, .code-block:not(ms-code-block .code-block) {
          display: block !important; background-color: ${codeBgBase} !important;
          border-top: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-bottom: ${bOn ? `2px solid ${a1}` : 'none'} !important;
          border-left: ${bOn ? `6px solid ${a2}` : 'none'} !important; border-right: ${bOn ? `6px solid ${a2}` : 'none'} !important;
          border-radius: ${isPx ? '3px' : '8px'} !important; margin: 14px 0 !important; overflow: hidden !important;
        }
        ms-code-block .code-block-header, .code-block-header {
          background: linear-gradient(90deg, ${rgba(a2, 0.65)} 0%, ${rgba(a1, 0.45)} 100%) !important; border-bottom: 1.5px solid ${a1} !important; padding: 4px 10px !important;
        }
      `;
    } else if (CFG.cat.codeStyle === 'cyberpunk') {
      codeCSS = `
        ms-code-block, .code-block:not(ms-code-block .code-block) {
          display: block !important; background-color: ${codeBgBase} !important; background-image: ${ast.cyberGlobe} !important;
          background-repeat: no-repeat !important; background-position: right bottom !important;
          border: ${bOn ? `1.8px solid ${a2}` : 'none'} !important; border-radius: ${codeRad} !important; margin: 14px 0 !important; overflow: hidden !important;
        }
        ms-code-block .code-block-header, .code-block-header {
          background: linear-gradient(90deg, ${rgba(a2, 0.55)} 0%, ${rgba(a1, 0.45)} 100%) !important; border-bottom: 1.5px solid ${a2} !important; padding: 4px 10px !important;
        }
      `;
    } else if (CFG.cat.codeStyle === 'lolita') {
      codeCSS = `
        ms-code-block, .code-block:not(ms-code-block .code-block) {
          display: block !important; background-color: ${codeBgBase} !important;
          border: ${bOn ? `1.8px solid ${a1}` : 'none'} !important; border-radius: ${codeRad} !important; margin: 14px 0 !important; overflow: hidden !important;
        }
        ms-code-block .code-block-header, .code-block-header {
          background: linear-gradient(90deg, ${rgba(a1, 0.55)} 0%, ${rgba(a2, 0.45)} 100%) !important; border-bottom: 1.5px solid ${a1} !important; padding: 4px 10px !important;
        }
      `;
    } else {
      codeCSS = `
        ms-code-block, .code-block:not(ms-code-block .code-block) {
          display: block !important; background-color: ${codeBgBase} !important;
          border: ${bOn ? `1.6px solid ${rgba(a1, 0.78)}` : 'none'} !important; border-radius: ${codeRad} !important; margin: 14px 0 !important; overflow: hidden !important;
        }
        ms-code-block .code-block-header, .code-block-header {
          background: linear-gradient(90deg, ${rgba(a1, 0.35)} 0%, ${rgba(a2, 0.35)} 100%) !important; border-bottom: 1px dashed ${rgba(a1, 0.65)} !important; padding: 4px 12px !important;
        }
      `;
    }

    return `
      ${innerCodeReset}
      ${bqCSS}
      ${codeCSS}
      ms-code-block .code-block-header::before, .code-block-header::before {
        ${CFG.cat.codeStyle === 'simple'
          ? 'content: none !important; display: none !important;'
          : `content: "${cHdrTxt}" !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important; color: ${P.text} !important;`}
      }
    `;
  }


  function buildCatThemeFrameCSS(P, ast, blurCSS) {
    const th = P.th, c = P.c, a1 = P.pri, a2 = P.sec, dark = P.dark;
    const bOn = CFG.cat.bordered;
    const shOn = CFG.cat.shadowed;
    const isPx = CFG.cat.artStyle === 'pixel';
    const op = clamp(typeof CFG.cat.opacity === 'number' ? CFG.cat.opacity : 0.92, 0.15, 1);
    const opUser = Math.max(0.15, op - 0.02);
    const opPrompt = Math.max(0.2, op - 0.04);

    const shM = shOn
      ? (isPx ? `3px 4px 0px ${dark ? '#000000' : rgba(a1, 0.45)}, 0 6px 14px rgba(0,0,0,0.32)` : `0 8px 24px ${dark ? 'rgba(0,0,0,0.52)' : rgba(a1, 0.25)}`)
      : 'none';
    const shU = shOn
      ? (isPx ? `3px 4px 0px ${dark ? '#000000' : rgba(a2, 0.45)}, 0 6px 14px rgba(0,0,0,0.28)` : `0 8px 22px ${dark ? 'rgba(0,0,0,0.46)' : rgba(a2, 0.24)}`)
      : 'none';

    const curNames = getCurrentNames();
    const defAiTag = (dark ? th.mTagDark : th.mTagLight) || th.mTag;
    const defUserTag = (dark ? th.uTagDark : th.uTagLight) || th.uTag;
    const mTagTxt = (curNames.rawA && curNames.rawA.trim() ? curNames.rawA.trim() : defAiTag).replace(/"/g, '\\"');
    const uTagTxt = (curNames.rawU && curNames.rawU.trim() ? curNames.rawU.trim() : defUserTag).replace(/"/g, '\\"');
    const footTxt = ((dark ? th.footDark : th.footLight) || th.foot || '✦ CAT THEME STUDIO ✦').replace(/"/g, '\\"');
    const uKaoTxt = (th.uKao || '✦ USER ✦').replace(/"/g, '\\"');

    let turnCardsCSS = '';
    let promptCSS = '';

    if (CFG.cat.theme === 'simple') {
      const rad = '12px';
      turnCardsCSS = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; background-image: none !important; ${blurCSS}
          border: ${bOn ? `1.5px solid ${rgba(a1, 0.85)}` : 'none'} !important; border-radius: ${rad} !important;
          padding: 16px 16px 14px 16px !important; box-shadow: ${shOn ? '0 4px 18px rgba(0, 0, 0, 0.28)' : 'none'} !important;
          margin: ${CFG.cat.showTurnAvatar ? '30px' : '12px'} auto 14px auto !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; background-image: none !important; ${blurCSS}
          border: ${bOn ? `1.5px solid ${rgba(a2, 0.85)}` : 'none'} !important; border-radius: ${rad} !important;
          padding: 13px 16px 12px 16px !important; box-shadow: ${shOn ? '0 4px 14px rgba(0, 0, 0, 0.22)' : 'none'} !important;
          margin: ${CFG.cat.showTurnAvatar ? '28px' : '10px'} auto 12px auto !important;
        }
        ms-chat-turn:not(.pico-user)::after, ms-chat-turn.pico-user::after,
        ms-chat-turn:not(.pico-user):not(.y2k-is-thought)::before, ms-chat-turn.pico-user::before {
          content: none !important; display: none !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${rgba(c.panel, opPrompt)} !important; background-image: none !important; ${blurCSS}
          border: ${bOn ? `1.5px solid ${rgba(a1, 0.82)}` : 'none'} !important; border-radius: ${rad} !important;
          padding: 8px 12px !important; box-shadow: ${shOn ? '0 6px 20px rgba(0, 0, 0, 0.22)' : 'none'} !important; margin-top: 8px !important; overflow: visible !important;
        }
        .cat-prompt-ear-l, .cat-prompt-ear-r { display: none !important; }
      `;
    } else if (CFG.cat.theme === 'cotrang') {
      const rad = isPx ? '3px' : '10px';
      turnCardsCSS = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important;
          outline: ${bOn ? `2px solid ${dark ? '#9e1f18' : a2}` : 'none'} !important;
          border-radius: ${rad} !important; padding: 38px 16px 24px 16px !important; box-shadow: ${shM} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: -13px !important; left: 16px !important;
          background: ${dark ? 'linear-gradient(90deg, #5c1310 0%, #9e1f18 50%, #5c1310 100%)' : 'linear-gradient(90deg, #1f6f61 0%, #358f80 50%, #1f6f61 100%)'} !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${isPx ? '4px' : '999px'} !important;
          padding: 2px 14px !important; color: #fffbeb !important; font-size: 10.5px !important; font-weight: 700 !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important;
          border-radius: ${rad} !important; padding: 34px 16px 22px 16px !important; box-shadow: ${shU} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: -13px !important; right: 16px !important;
          background: ${dark ? 'linear-gradient(90deg, #134e4a 0%, #2a9d8f 50%, #134e4a 100%)' : 'linear-gradient(90deg, #9e1f18 0%, #c83e31 50%, #9e1f18 100%)'} !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${isPx ? '4px' : '999px'} !important;
          padding: 1px 14px !important; color: #fffbeb !important; font-size: 10px !important; font-weight: 700 !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${c.panel} !important; background-image: ${ast.cotrangBook} !important;
          background-size: 100% 100% !important; background-repeat: no-repeat !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; outline: ${bOn ? `1.5px solid ${a2}` : 'none'} !important;
          border-radius: 4px 10px 10px 4px !important; padding: 10px 14px 8px 40px !important; box-shadow: ${shM} !important; margin-top: 26px !important; overflow: visible !important;
        }
        .cat-prompt-ear-l { content: "" !important; position: absolute !important; top: -30px !important; left: 20px !important; width: 54px !important; height: 34px !important; background-image: ${ast.cotrangLanternL} !important; display: block !important; opacity: 1 !important; visibility: visible !important; right: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
        .cat-prompt-ear-r { content: "" !important; position: absolute !important; top: -30px !important; right: 14px !important; width: 54px !important; height: 34px !important; background-image: ${ast.cotrangJadeR} !important; display: block !important; opacity: 1 !important; visibility: visible !important; left: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
      `;
    } else if (CFG.cat.theme === 'ocean') {
      const rad = isPx ? '5px' : '20px';
      turnCardsCSS = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important; padding: 36px 16px 24px 16px !important; box-shadow: ${shM} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: -14px !important; left: 16px !important;
          background: ${dark ? 'linear-gradient(90deg, #1e3a8a 0%, #4c1d95 55%, #831843 100%)' : 'linear-gradient(90deg, #bae6fd 0%, #e9d5ff 50%, #fbcfe8 100%)'} !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${isPx ? '4px' : '999px'} !important;
          padding: 2px 14px !important; color: ${dark ? '#fef08a' : '#1e3a8a'} !important; font-size: 10px !important; font-weight: 700 !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; border-radius: ${rad} !important; padding: 32px 16px 22px 16px !important; box-shadow: ${shU} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: -13px !important; right: 16px !important;
          background: ${dark ? 'linear-gradient(90deg, #831843 0%, #4c1d95 100%)' : 'linear-gradient(90deg, #fbcfe8 0%, #fef08a 100%)'} !important;
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; border-radius: ${isPx ? '4px' : '999px'} !important;
          padding: 2px 14px !important; color: ${dark ? '#fde047' : '#831843'} !important; font-size: 9.5px !important; font-weight: 700 !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${c.panel} !important; background-image: ${ast.oceanAquarium} !important;
          background-size: 100% 100% !important; background-repeat: no-repeat !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; outline: ${bOn ? `1.5px solid ${a2}` : 'none'} !important;
          border-radius: ${rad} !important; padding: 12px 12px 8px 12px !important; box-shadow: ${shM} !important; margin-top: 28px !important; overflow: visible !important;
        }
        .cat-prompt-ear-l { content: "" !important; position: absolute !important; top: -32px !important; left: 14px !important; width: 52px !important; height: 36px !important; background-image: ${ast.oceanJellyL} !important; display: block !important; opacity: 1 !important; visibility: visible !important; right: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
        .cat-prompt-ear-r { content: "" !important; position: absolute !important; top: -32px !important; right: 14px !important; width: 58px !important; height: 36px !important; background-image: ${ast.oceanWhaleR} !important; display: block !important; opacity: 1 !important; visibility: visible !important; left: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
      `;
    } else if (CFG.cat.theme === 'vampire') {
      const rad = isPx ? '3px' : '12px';
      turnCardsCSS = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          background-image: ${ast.vampireVine}, ${ast.vampireVine} !important; background-repeat: repeat-y, repeat-y !important; background-position: left top, right top !important; background-size: 14px 48px, 14px 48px !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important; padding: 40px 22px 24px 22px !important; box-shadow: ${shM} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: 0 !important; left: 14px !important; right: 14px !important; height: 24px !important;
          display: flex !important; align-items: center !important; justify-content: center !important;
          background: linear-gradient(90deg, #18181b 0%, #7f1d1d 50%, #18181b 100%) !important; border-bottom: 2px solid ${a1} !important;
          color: #fef08a !important; font-size: 10.5px !important; font-weight: 700 !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          background-image: ${ast.vampireVine} !important; background-repeat: repeat-y !important; background-position: right top !important; background-size: 14px 48px !important;
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; border-radius: ${rad} !important; padding: 36px 22px 22px 16px !important; box-shadow: ${shU} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 14px !important; height: 22px !important;
          display: flex !important; align-items: center !important; padding: 0 10px !important;
          background: linear-gradient(90deg, #450a0a 0%, #991b1b 100%) !important; border-bottom: 1.5px solid ${a1} !important;
          color: #fef08a !important; font-size: 10px !important; font-weight: 700 !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${c.panel} !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; outline: ${bOn ? `1.5px solid ${a2}` : 'none'} !important;
          border-radius: ${rad} !important; padding: 8px 12px !important; box-shadow: ${shM} !important; margin-top: 26px !important; overflow: visible !important;
        }
        .cat-prompt-ear-l { content: "" !important; position: absolute !important; top: -28px !important; left: 14px !important; width: 48px !important; height: 30px !important; background-image: ${ast.vampireCandleL} !important; image-rendering: pixelated !important; display: block !important; opacity: 1 !important; visibility: visible !important; right: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
        .cat-prompt-ear-r { content: "" !important; position: absolute !important; top: -28px !important; right: 14px !important; width: 48px !important; height: 30px !important; background-image: ${ast.vampireRavenR} !important; image-rendering: pixelated !important; display: block !important; opacity: 1 !important; visibility: visible !important; left: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
      `;
    } else if (CFG.cat.theme === 'cyberpunk') {
      const rad = isPx ? '4px' : '14px';
      turnCardsCSS = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-left: ${bOn ? `4px solid ${a2}` : 'none'} !important;
          border-radius: ${isPx ? '3px' : '4px 14px 4px 14px'} !important; padding: 40px 14px 24px 14px !important; box-shadow: ${shM} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important;
          display: flex !important; align-items: center !important; padding: 0 10px !important;
          background: ${dark ? `linear-gradient(90deg, ${a1} 0%, #6d28d9 45%, #13111c 100%)` : `linear-gradient(90deg, ${a1} 0%, #c084fc 55%, #f472b6 100%)`} !important;
          border-bottom: 1.5px solid ${a2} !important; color: #ffffff !important; font-size: 10.5px !important; font-weight: 700 !important; white-space: nowrap !important; overflow: hidden !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          border: ${bOn ? `2px solid #ff2a85` : 'none'} !important; border-right: ${bOn ? `4px solid ${a1}` : 'none'} !important;
          border-radius: ${isPx ? '3px' : '14px 4px 14px 4px'} !important; padding: 36px 14px 22px 14px !important; box-shadow: ${shU} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 22px !important;
          display: flex !important; align-items: center !important; padding: 0 10px !important;
          background: linear-gradient(90deg, #ff2a85 0%, #9d174d 55%, #1e1024 100%) !important; border-bottom: 1.5px solid #ff2a85 !important;
          color: #ffffff !important; font-size: 10px !important; font-weight: 700 !important; white-space: nowrap !important; overflow: hidden !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${c.panel} !important;
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; outline: ${bOn ? `1.5px solid ${a1}` : 'none'} !important;
          border-radius: ${rad} !important; padding: 24px 12px 8px 12px !important; box-shadow: ${shM} !important; margin-top: 26px !important; overflow: visible !important;
        }
        .cat-prompt-ear-l { position: absolute !important; top: 5px !important; left: 10px !important; display: block !important; opacity: 1 !important; visibility: visible !important; right: auto !important; bottom: auto !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 700 !important; color: ${dark ? '#00f0ff' : a1} !important; pointer-events: none !important; z-index: 12 !important; }
        .cat-prompt-ear-l::before { content: "⌨ root@cyber_y2k:~# DATA_INPUT //" !important; }
        .cat-prompt-ear-r { content: "" !important; position: absolute !important; top: -26px !important; right: 10px !important; width: 76px !important; height: 28px !important; background-image: ${ast.cyberHudR} !important; display: block !important; opacity: 1 !important; visibility: visible !important; left: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
      `;
    } else if (CFG.cat.theme === 'y2k' || CFG.cat.theme === 'pico') {
      const rad = isPx ? '4px' : '14px';
      turnCardsCSS = CFG.cat.theme === 'y2k' ? `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important; padding: 40px 14px 24px 14px !important; box-shadow: ${shM} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important;
          display: flex !important; align-items: center !important; padding: 0 10px !important;
          background: ${a1} !important; border-bottom: 2px solid ${a1} !important;
          color: ${P.headerText} !important; font-size: 10.5px !important; font-weight: 800 !important; white-space: nowrap !important; overflow: hidden !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; border-radius: ${rad} !important; padding: 36px 14px 22px 14px !important; box-shadow: ${shU} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 22px !important;
          display: flex !important; align-items: center !important; padding: 0 10px !important;
          background: ${a2} !important; border-bottom: 1.5px solid ${a2} !important;
          color: #ffffff !important; font-size: 10px !important; font-weight: 800 !important; white-space: nowrap !important; overflow: hidden !important;
        }
      ` : `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important; padding: 34px 16px 22px 16px !important; box-shadow: ${shM} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: -13px !important; left: 14px !important;
          background: ${c.panel2} !important; border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${isPx ? '4px' : '999px'} !important;
          padding: 1px 12px !important; color: ${P.text} !important; font-size: 10.5px !important; font-weight: 700 !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; border-radius: ${rad} !important; padding: 30px 16px 20px 16px !important; box-shadow: ${shU} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: -13px !important; right: 14px !important;
          background: ${c.panel} !important; border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${isPx ? '4px' : '999px'} !important;
          padding: 1px 12px !important; color: ${P.text} !important; font-size: 10.5px !important; font-weight: 700 !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${c.panel} !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important;
          padding: 8px 12px !important; box-shadow: ${shM} !important; margin-top: 24px !important; overflow: visible !important;
        }
        .cat-prompt-ear-l { content: "" !important; position: absolute !important; top: -26px !important; left: 16px !important; width: 40px !important; height: 28px !important; background-image: ${ast.y2kEarL} !important; image-rendering: pixelated !important; display: block !important; opacity: 1 !important; visibility: visible !important; right: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
        .cat-prompt-ear-r { content: "" !important; position: absolute !important; top: -26px !important; right: 16px !important; width: 40px !important; height: 28px !important; background-image: ${ast.y2kEarR} !important; image-rendering: pixelated !important; display: block !important; opacity: 1 !important; visibility: visible !important; left: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
      `;
    } else if (CFG.cat.theme === 'lolita') {
      const rad = isPx ? '5px' : '16px';
      turnCardsCSS = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important; padding: 36px 15px 24px 15px !important; box-shadow: ${shM} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: -14px !important; left: 16px !important;
          background: linear-gradient(90deg, #fce7f3 0%, #f9a8d4 100%) !important; border: ${bOn ? '1.5px solid #1f1224' : 'none'} !important;
          border-radius: ${isPx ? '4px' : '12px'} !important; padding: 2px 12px !important; color: #3b0724 !important; font-size: 10px !important; font-weight: 700 !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; border-radius: ${rad} !important; padding: 34px 15px 22px 15px !important; box-shadow: ${shU} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: -13px !important; right: 16px !important;
          background: ${dark ? 'linear-gradient(90deg, #3b234a 0%, #1f122b 100%)' : '#ffffff'} !important; border: ${bOn ? `1.5px solid ${a1}` : 'none'} !important;
          border-radius: ${isPx ? '4px' : '12px'} !important; padding: 2px 12px !important; color: ${dark ? '#fbcfe8' : '#4c1d95'} !important; font-size: 9.5px !important; font-weight: 700 !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${c.panel} !important;
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important;
          padding: 8px 12px !important; box-shadow: ${shM} !important; margin-top: 26px !important; overflow: visible !important;
        }
        .cat-prompt-ear-l { content: "" !important; position: absolute !important; top: -28px !important; left: 14px !important; width: 56px !important; height: 30px !important; background-image: ${ast.lolitaBunnyL} !important; image-rendering: pixelated !important; display: block !important; opacity: 1 !important; visibility: visible !important; right: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
        .cat-prompt-ear-r { content: "" !important; position: absolute !important; top: -28px !important; right: 14px !important; width: 56px !important; height: 30px !important; background-image: ${ast.lolitaBowR} !important; image-rendering: pixelated !important; display: block !important; opacity: 1 !important; visibility: visible !important; left: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
      `;
    } else if (CFG.cat.theme === 'manga') {
      const rad = isPx ? '2px' : '10px';
      turnCardsCSS = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          border: ${bOn ? `2.5px solid ${P.text}` : 'none'} !important; border-radius: ${rad} !important; padding: 38px 16px 24px 16px !important; box-shadow: ${shOn ? `4px 4px 0px ${a1}` : 'none'} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: -14px !important; left: 16px !important;
          background: #09090b !important; color: #ffffff !important; border: 2px solid #ffffff !important;
          font-size: 10.5px !important; font-weight: 900 !important; padding: 2px 14px !important; transform: skewX(-14deg) rotate(-1.5deg) !important; box-shadow: 3px 3px 0px ${a1} !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          border: ${bOn ? `2.5px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important; padding: 34px 16px 22px 16px !important; box-shadow: ${shOn ? `4px 4px 0px ${P.text}` : 'none'} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: -14px !important; right: 16px !important;
          background: ${a1} !important; color: #ffffff !important; border: 2px solid #09090b !important;
          font-size: 10px !important; font-weight: 900 !important; padding: 2px 14px !important; transform: skewX(-14deg) rotate(1.5deg) !important; box-shadow: 3px 3px 0px #ffffff !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${c.panel} !important;
          border: ${bOn ? `2.5px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important;
          padding: 8px 12px !important; box-shadow: ${shOn ? `4px 4px 0px ${P.text}` : 'none'} !important; margin-top: 12px !important; overflow: visible !important;
        }
      `;
    } else {
      const rad = isPx ? '6px' : '24px';
      turnCardsCSS = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${rgba(c.panel, op)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a1}` : 'none'} !important; border-radius: ${rad} !important; padding: 38px 16px 24px 16px !important; box-shadow: ${shM} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: "${mTagTxt}" !important; position: absolute !important; top: -14px !important; left: 18px !important;
          background: linear-gradient(90deg, ${a1} 0%, #e6b3c9 55%, #edd59e 100%) !important;
          border: ${bOn ? '2px solid #ffffff' : 'none'} !important; border-radius: ${isPx ? '4px' : '18px'} !important;
          padding: 2px 14px !important; color: #500724 !important; font-size: 10px !important; font-weight: 700 !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${rgba(c.panel2, opUser)} !important; ${blurCSS}
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; border-radius: ${rad} !important; padding: 34px 16px 22px 16px !important; box-shadow: ${shU} !important;
        }
        ms-chat-turn.pico-user::after {
          content: "${uTagTxt}" !important; position: absolute !important; top: -14px !important; right: 18px !important;
          background: linear-gradient(90deg, ${a2} 0%, #b09ed9 55%, ${a1} 100%) !important;
          border: ${bOn ? '2px solid #ffffff' : 'none'} !important; border-radius: ${isPx ? '4px' : '18px'} !important;
          padding: 2px 14px !important; color: #ffffff !important; font-size: 10px !important; font-weight: 700 !important;
        }
      `;
      promptCSS = `
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; box-sizing: border-box !important; background-color: ${c.panel} !important;
          background-image: ${ast.dreamyLace}, ${ast.dreamyPlaid} !important; background-repeat: repeat-x, repeat !important; background-position: top center, center !important; background-size: 32px 18px, 36px 36px !important;
          border: ${bOn ? `2px solid ${a2}` : 'none'} !important; border-radius: ${isPx ? '6px' : '20px'} !important;
          padding: 16px 12px 8px 12px !important; box-shadow: ${shM} !important; margin-top: 30px !important; overflow: visible !important;
        }
        .cat-prompt-ear-l { content: "" !important; position: absolute !important; top: -32px !important; left: 14px !important; width: 68px !important; height: 38px !important; background-image: ${ast.dreamyBunnyL} !important; display: block !important; opacity: 1 !important; visibility: visible !important; right: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
        .cat-prompt-ear-r { content: "" !important; position: absolute !important; top: -32px !important; right: 14px !important; width: 68px !important; height: 38px !important; background-image: ${ast.dreamyKittyR} !important; display: block !important; opacity: 1 !important; visibility: visible !important; left: auto !important; bottom: auto !important; background-color: transparent !important; background-repeat: no-repeat !important; background-position: center bottom !important; background-size: contain !important; border: none !important; outline: none !important; box-shadow: none !important; transform: none !important; clip-path: none !important; pointer-events: none !important; z-index: 12 !important; }
      `;
    }

    const button3DCSS = isPx ? `
      button.run-button, ms-run-button button {
        background: linear-gradient(180deg, ${mixHex(a1, '#ffffff', 0.15)} 0%, ${mixHex(a1, '#000000', 0.25)} 100%) !important;
        color: ${P.headerText} !important; border: 2px solid ${dark ? '#ffffff' : '#1e1b4b'} !important; border-radius: 5px !important;
        font-family: var(--font-code) !important; font-weight: 800 !important; padding: 5px 10px !important; font-size: 11px !important;
        box-shadow: ${shOn ? 'inset 1.5px 1.5px 0px rgba(255,255,255,0.45), 2px 3px 0px #090d16' : 'none'} !important;
      }
    ` : `
      button.run-button, ms-run-button button {
        background: linear-gradient(135deg, ${a1} 0%, ${a2} 100%) !important;
        color: ${P.headerText} !important; border: 1.8px solid ${dark ? 'rgba(255,255,255,0.55)' : '#1e1b4b'} !important; border-radius: 999px !important;
        font-family: var(--font-code) !important; font-weight: 800 !important; padding: 5px 11px !important; font-size: 11px !important;
        box-shadow: ${shOn ? `0 4px 12px ${rgba(a1, 0.4)}` : 'none'} !important;
      }
    `;

    const catFootersCSS = CFG.cat.theme === 'simple' ? '' : `
      ms-chat-turn:not(.pico-user):not(.y2k-is-thought)::before {
        content: "${footTxt}" !important; position: absolute !important; bottom: 5px !important; left: 50% !important; transform: translateX(-50%) !important;
        font-family: var(--font-code) !important; font-size: 9.5px !important; color: ${P.muted} !important; opacity: 0.85 !important; white-space: nowrap !important; pointer-events: none !important;
      }
      ms-chat-turn.pico-user::before {
        content: "${uKaoTxt}" !important; position: absolute !important; bottom: 5px !important; left: 18px !important;
        font-family: var(--font-code) !important; font-size: 9px !important; font-weight: 700 !important; color: ${a2} !important; opacity: 0.85 !important; pointer-events: none !important;
      }
    `;
    return `
      ${turnCardsCSS}
      ${catFootersCSS}
      ${promptCSS}
      ${button3DCSS}
    `;
  }


  function getY2kPixelSVGs(P) {
    const pHex = P.pri.replace('#', '%23');
    const aHex = P.acc.replace('#', '%23');
    const lineOp = P.dark ? '0.14' : '0.18';
    const chatLineOp = P.dark ? '0.09' : '0.13';

    const aiDefaultAv = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect width='24' height='24' fill='%23111827'/%3E%3Crect x='4' y='5' width='16' height='13' fill='${pHex}'/%3E%3Crect x='6' y='7' width='12' height='9' fill='%23090d16'/%3E%3Crect x='8' y='10' width='2' height='3' fill='%2338bdf8'/%3E%3Crect x='14' y='10' width='2' height='3' fill='%2338bdf8'/%3E%3Crect x='10' y='13' width='4' height='1' fill='%23f472b6'/%3E%3Crect x='11' y='2' width='2' height='3' fill='${aHex}'/%3E%3C/svg%3E")`;
    const userDefaultAv = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect width='24' height='24' fill='%231e1b4b'/%3E%3Cpath d='M12,4 l2,5 h5 l-4,3 l1,5 l-4,-3 l-4,3 l1,-5 l-4,-3 h5 z' fill='${aHex}'/%3E%3Crect x='11' y='10' width='2' height='2' fill='%23ffffff'/%3E%3C/svg%3E")`;
    const cubeFabSVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect x='4' y='4' width='16' height='16' fill='%2360a5fa' stroke='%23090d16' stroke-width='2'/%3E%3Crect x='6' y='6' width='12' height='4' fill='%23dbeafe'/%3E%3Crect x='8' y='12' width='3' height='3' fill='%23090d16'/%3E%3Crect x='13' y='12' width='3' height='3' fill='%23090d16'/%3E%3C/svg%3E")`;

    const bgGrid = `linear-gradient(${rgba(P.pri, lineOp)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(P.pri, lineOp)} 1px, transparent 1px)`;
    const bgLined = `repeating-linear-gradient(to bottom, transparent 0 23px, ${rgba(P.pri, lineOp)} 23px 24px)`;
    const bgDots = `radial-gradient(circle, ${rgba(P.pri, P.dark ? 0.25 : 0.32)} 1.3px, transparent 1.7px)`;
    const bgCheckers = `repeating-conic-gradient(${rgba(P.pri, P.dark ? 0.08 : 0.11)} 0% 25%, transparent 0% 50%)`;

    const chatLined = `repeating-linear-gradient(to bottom, transparent 0 27px, ${rgba(P.pri, chatLineOp)} 27px 28px)`;
    const chatGrid = `linear-gradient(${rgba(P.pri, chatLineOp)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(P.pri, chatLineOp)} 1px, transparent 1px)`;
    const chatDots = `radial-gradient(circle, ${rgba(P.pri, chatLineOp)} 1.2px, transparent 1.6px)`;

    return { aiDefaultAv, userDefaultAv, bookFabSVG: cubeFabSVG, bgGrid, bgLined, bgDots, bgCheckers, chatLined, chatGrid, chatDots };
  }

  function getY2kEffectiveBg(P, svg) {
    const dim = clamp(typeof CFG.y2k.bgDim === 'number' ? CFG.y2k.bgDim : 0.22, 0, 0.85);
    const dimLayer = `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim}))`;
    if (CUSTOM_BG && CFG.useCustomBg !== false) {
      return { img: `${dimLayer}, url("${CUSTOM_BG}")`, size: 'cover', pos: 'center center', rep: 'no-repeat' };
    }
    const pageBgMap = {
      grid: [svg.bgGrid, '24px 24px'],
      lined: [svg.bgLined, '100% 24px'],
      dots: [svg.bgDots, '20px 20px'],
      checkers: [svg.bgCheckers, '32px 32px'],
      plain: ['none', 'auto']
    };
    const [patImg, patSize] = pageBgMap[CFG.y2k.bgStyle] || pageBgMap.grid;
    if (patImg === 'none') {
      return { img: dim > 0.01 ? dimLayer : 'none', size: 'auto', pos: '0 0', rep: 'repeat' };
    }
    return {
      img: dim > 0.01 ? `${dimLayer}, ${patImg}` : patImg,
      size: dim > 0.01 ? `auto, ${patSize}` : patSize,
      pos: '0 0',
      rep: 'repeat'
    };
  }

  function buildY2kCodeAndBqCSS(P, svg, blurCSS) {
    const op = clamp(typeof CFG.y2k.opacity === 'number' ? CFG.y2k.opacity : 0.85, 0.1, 1);
    const boxBg = rgba(P.bgPanel, op);
    const rad = CFG.y2k.rounded ? '10px' : '2px';
    const bdr = P.border;
    const pri = P.pri;
    const sh = CFG.y2k.shadowed ? `3px 3px 0px ${P.dark ? '#000000' : rgba('#0F172A', 0.28)}` : 'none';

    const commonBq = `
      position: relative !important;
      margin: 16px 2px !important;
      padding: 36px 16px 14px 16px !important;
      background-color: ${boxBg} !important;
      ${blurCSS}
      border: 2px solid ${bdr} !important;
      border-radius: ${rad} !important;
      box-shadow: ${sh} !important;
      color: ${P.text} !important;
      overflow: hidden !important;
    `;
    const commonCode = `
      display: block !important;
      margin: 14px 0 !important;
      background: ${boxBg} !important;
      background-color: ${boxBg} !important;
      ${blurCSS}
      border: 2px solid ${bdr} !important;
      border-radius: ${rad} !important;
      box-shadow: ${sh} !important;
      overflow: hidden !important;
    `;
    const innerCodeReset = `
      ms-code-block, .code-block:not(ms-code-block .code-block) {
        --mat-expansion-container-background-color: transparent !important;
        --mat-expansion-header-hover-state-layer-color: transparent !important;
      }
      ms-code-block .code-block,
      ms-code-block mat-expansion-panel,
      ms-code-block mat-expansion-panel-header,
      ms-code-block .mat-expansion-panel-body,
      ms-code-block .mat-expansion-panel-content,
      ms-code-block > *:not(.code-block-header),
      ms-code-block div:not(.code-block-header),
      ms-code-block pre, ms-code-block code {
        background: transparent !important; background-color: transparent !important;
        border: none !important; box-shadow: none !important;
      }
      ms-code-block mat-expansion-panel-header,
      ms-code-block .mat-expansion-panel-header,
      ms-code-block .code-block-header,
      ms-code-block [class*="header" i] {
        position: relative !important; top: auto !important; transform: none !important;
        z-index: 1 !important; height: auto !important; min-height: 32px !important;
      }
      ms-code-block *:not(mat-icon):not(.material-symbols-outlined):not(.google-symbols):not([class*="icon"]),
      .code-block *:not(mat-icon):not(.material-symbols-outlined):not(.google-symbols):not([class*="icon"]) {
        font-family: var(--font-code) !important;
      }
    `;

    if (CFG.y2k.boxStyle === 'winamp') {
      return `
        ${innerCodeReset}
        ms-chat-turn blockquote, ms-cmark-node blockquote { ${commonBq} padding-bottom: 26px !important; }
        ms-chat-turn blockquote::before {
          content: "🎵 WINAMP // STEREO 44kHz ── [─][□][✕]" !important;
          position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important;
          padding: 0 10px !important; display: flex !important; align-items: center !important;
          background: ${pri} !important; color: ${P.headerText} !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important;
          border-bottom: 2px solid ${bdr} !important;
        }
        ms-chat-turn blockquote::after {
          content: "◄◄   ▶   II   ■   ►►   ━━━●━━━━━  [VOL 85%]" !important;
          position: absolute !important; bottom: 4px !important; left: 12px !important; right: 12px !important;
          font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 800 !important; color: ${P.acc} !important;
        }
        ms-code-block, .code-block:not(ms-code-block .code-block) { ${commonCode} }
        ms-code-block .code-block-header, .code-block-header {
          background: ${pri} !important; border-bottom: 2px solid ${bdr} !important; padding: 4px 10px !important;
        }
        ms-code-block .code-block-header::before, .code-block-header::before {
          content: "🎧 AUDIO_DATA.WAV // 256kbps [EQ]" !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important; color: ${P.headerText} !important;
        }
      `;
    }
    if (CFG.y2k.boxStyle === 'flip_phone') {
      return `
        ${innerCodeReset}
        ms-chat-turn blockquote, ms-cmark-node blockquote { ${commonBq} }
        ms-chat-turn blockquote::before {
          content: "Yıll  📱 INBOX_MSG // SMS ARCHIVE     🔋" !important;
          position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important;
          padding: 0 10px !important; display: flex !important; align-items: center !important;
          background: ${pri} !important; color: ${P.headerText} !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important;
          border-bottom: 2px solid ${bdr} !important;
        }
        ms-code-block, .code-block:not(ms-code-block .code-block) { ${commonCode} }
        ms-code-block .code-block-header, .code-block-header {
          background: ${pri} !important; border-bottom: 2px solid ${bdr} !important; padding: 4px 10px !important;
        }
        ms-code-block .code-block-header::before, .code-block-header::before {
          content: "📱 SYSTEM_LOG.DAT // MEMORY_CARD" !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important; color: ${P.headerText} !important;
        }
      `;
    }
    if (CFG.y2k.boxStyle === 'widget') {
      return `
        ${innerCodeReset}
        ms-chat-turn blockquote, ms-cmark-node blockquote { ${commonBq} padding-top: 14px !important; border-left: 5px solid ${P.acc} !important; }
        ms-code-block, .code-block:not(ms-code-block .code-block) { ${commonCode} border-left: 5px solid ${P.acc} !important; }
        ms-code-block .code-block-header, .code-block-header {
          background: ${rgba(pri, 0.22)} !important; border-bottom: 1.5px solid ${bdr} !important; padding: 4px 10px !important;
        }
        ms-code-block .code-block-header::before, .code-block-header::before {
          content: "✦ DATA_WIDGET // VIEWER" !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important; color: ${P.boldCol} !important;
        }
      `;
    }
    if (CFG.y2k.boxStyle === 'picochat') {
      return `
        ${innerCodeReset}
        ms-chat-turn blockquote, ms-cmark-node blockquote { ${commonBq} background-image: ${svg.chatLined} !important; background-size: 100% 28px !important; }
        ms-chat-turn blockquote::before {
          content: "PicoChat ☂  │  NOTE_PAD" !important;
          position: absolute !important; top: 0 !important; left: 0 !important;
          padding: 3px 14px !important; background: ${pri} !important; color: ${P.headerText} !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important;
          border-right: 2px solid ${bdr} !important; border-bottom: 2px solid ${bdr} !important; border-bottom-right-radius: 8px !important;
        }
        ms-code-block, .code-block:not(ms-code-block .code-block) { ${commonCode} }
        ms-code-block .code-block-header, .code-block-header {
          background: ${pri} !important; border-bottom: 2px solid ${bdr} !important; padding: 4px 10px !important;
        }
        ms-code-block .code-block-header::before, .code-block-header::before {
          content: "📟 PICO_TERMINAL // [ENTER ↵]" !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important; color: ${P.headerText} !important;
        }
      `;
    }
    return `
      ${innerCodeReset}
      ms-chat-turn blockquote, ms-cmark-node blockquote { ${commonBq} }
      ms-chat-turn blockquote::before {
        content: "🖥️ PANEL.EXE // INFO_BOX          [─][□][✕]" !important;
        position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important;
        padding: 0 10px !important; display: flex !important; align-items: center !important; justify-content: space-between !important;
        background: ${pri} !important; color: ${P.headerText} !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important;
        border-bottom: 2px solid ${bdr} !important; white-space: pre !important;
      }
      ms-code-block, .code-block:not(ms-code-block .code-block) { ${commonCode} }
      ms-code-block .code-block-header, .code-block-header {
        background: ${pri} !important; border-bottom: 2px solid ${bdr} !important; padding: 4px 10px !important;
      }
      ms-code-block .code-block-header::before, .code-block-header::before {
        content: "📁 CODE_VIEW.DAT ── [─][□][✕]" !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important; color: ${P.headerText} !important;
      }
    `;
  }


  // ==================== 9. 10 KIỂU NHẤN MẠNH + TÙY CHỈNH RIÊNG TỪNG PHẦN (CHỈ NỀN / CẢ HAI) ====================
  function buildEmphCSS(P) {
    const BOLD_SEL = 'ms-chat-turn strong, ms-chat-turn b, .grim-preview strong, .grim-demo-vn strong, .y2k-demo-bubble strong';
    const BOLD_ALL = 'html body ms-chat-turn strong, html body ms-chat-turn b, html body .grim-preview strong, html body .grim-demo-vn strong, .y2k-demo-bubble strong, html body ms-chat-turn strong *, html body ms-chat-turn b *';
    const QUOTE_SEL = '.pico-quote, span.sl-quote, ms-chat-turn q, .grim-preview .pico-quote, .grim-demo-vn .pico-quote, .y2k-demo-bubble .pico-quote';
    const QUOTE_ALL = 'html body ms-chat-turn .pico-quote, html body .pico-quote, html body span.sl-quote, html body ms-chat-turn q, html body .grim-preview .pico-quote, html body .grim-demo-vn .pico-quote, .y2k-demo-bubble .pico-quote, html body .pico-quote *, html body span.sl-quote *, html body ms-chat-turn q *';
    const IT_SEL = 'ms-chat-turn :is(em, i, .italic, [class*="italic" i], [style*="italic" i], .pico-italic, .sl-italic):not([data-pico]):not(ms-thought-chunk *):not(ms-code-block *):not(pre *):not(.grim-foot-btn *):not(mat-icon), .grim-preview em, .grim-demo-vn em, .y2k-demo-bubble em';
    const IT_ALL = 'html body ms-chat-turn :is(em, i, .italic, [class*="italic" i], [style*="italic" i], .pico-italic, .sl-italic):not([data-pico]):not(ms-thought-chunk *):not(ms-code-block *):not(pre *):not(.grim-foot-btn *):not(mat-icon), html body ms-chat-turn :is(em, i, .italic, [class*="italic" i], [style*="italic" i], .pico-italic, .sl-italic):not([data-pico]):not(ms-thought-chunk *):not(ms-code-block *):not(pre *):not(.grim-foot-btn *):not(mat-icon) *, html body .pico-italic, html body .sl-italic, html body .grim-preview em, html body .grim-demo-vn em, .y2k-demo-bubble em, html body .pico-italic *, html body .sl-italic *';

    const ps = CFG.partStyle || DEFAULT_CFG.partStyle;
    const genStyle = EMPH_MODES[CFG.emphStyle] ? CFG.emphStyle : 'simple';
    const qWeight = clamp(parseInt(ps.quote?.weight, 10) || 600, 400, 700);

    const buildPartCSS = (partKey, sel, allSel, defFg, extraTypo) => {
      const cfg = ps[partKey] || {};
      const effStyle = (cfg.style && cfg.style !== 'inherit' && EMPH_MODES[cfg.style]) ? cfg.style : genStyle;
      const isTwoColor = effStyle !== 'none' && effStyle !== 'simple';
      const colorMode = (cfg.colorMode === 'bg') ? 'bg' : 'both';
      const bgHex = cfg.bg || defFg;
      const alpha = clamp((parseInt(cfg.bgAlpha, 10) || (partKey === 'em' ? 18 : 22)) / 100, 0.06, 0.72);
      const hlCol = rgba(bgHex, alpha);
      const hlSoft = rgba(bgHex, clamp(alpha * 0.52, 0.06, 0.42));

      // Màu chữ: 'none' hoặc (2 màu + Chỉ tô nền) -> giữ màu nội dung; còn lại -> tô màu chữ riêng
      const textCss = (effStyle === 'none')
        ? `${allSel} { color: inherit !important; -webkit-text-fill-color: inherit !important; ${extraTypo} }`
        : (isTwoColor && colorMode === 'bg')
          ? `${allSel} { color: ${P.text} !important; -webkit-text-fill-color: ${P.text} !important; ${extraTypo} }`
          : `${allSel} { color: ${defFg} !important; -webkit-text-fill-color: ${defFg} !important; ${extraTypo} }`;

      let decoCss = '';
      if (effStyle === 'pill') {
        decoCss = `${sel} { background: ${hlCol} !important; padding: 1px 8px !important; border-radius: 999px !important; -webkit-box-decoration-break: clone !important; box-decoration-break: clone !important; }`;
      } else if (effStyle === 'strip') {
        const stopTop = partKey === 'bold' ? '18%' : (partKey === 'quote' ? '56%' : '62%');
        const stopBot = partKey === 'bold' ? '88%' : '94%';
        const rad = partKey === 'bold' ? '5px' : '3px';
        const pad = partKey === 'bold' ? '1px 6px' : '0 4px';
        decoCss = `${sel} { background: linear-gradient(transparent ${stopTop}, ${hlCol} ${stopTop} ${stopBot}, transparent ${stopBot}) !important; padding: ${pad} !important; border-radius: ${rad} !important; -webkit-box-decoration-break: clone !important; box-decoration-break: clone !important; }`;
      } else if (effStyle === 'pencil') {
        if (partKey === 'bold') {
          decoCss = `${sel} { padding: 1px 8px !important; margin: 0 1px !important; border: 1.7px solid ${rgba(bgHex, 0.88)} !important; border-radius: 255px 22px 225px 22px / 22px 225px 22px 255px !important; background: ${hlSoft} !important; box-shadow: 0 0 0 0.7px ${rgba(bgHex, 0.28)} !important; -webkit-box-decoration-break: clone !important; box-decoration-break: clone !important; }`;
        } else if (partKey === 'quote') {
          decoCss = `${sel} { padding: 0 3px 3px 3px !important; background-image: linear-gradient(178.5deg, transparent 36%, ${rgba(bgHex, 0.88)} 40%, ${rgba(bgHex, 0.88)} 56%, transparent 60%), linear-gradient(181.5deg, transparent 58%, ${rgba(bgHex, 0.48)} 62%, ${rgba(bgHex, 0.48)} 76%, transparent 80%) !important; background-repeat: no-repeat !important; background-size: 100% 6px, 94% 6px !important; background-position: 0 100%, 40% 100% !important; -webkit-box-decoration-break: clone !important; box-decoration-break: clone !important; }`;
        } else {
          decoCss = `${sel} { text-decoration: underline wavy ${rgba(bgHex, 0.9)} 1.5px !important; text-underline-offset: 4px !important; text-decoration-skip-ink: none !important; padding: 0 2px !important; }`;
        }
      } else if (effStyle === 'bracket') {
        const bw = partKey === 'bold' ? '2.2px solid' : (partKey === 'quote' ? '1.6px solid' : '1.4px dashed');
        decoCss = `${sel} { padding: 0 6px !important; margin: 0 1px !important; border-left: ${bw} ${rgba(bgHex, 0.85)} !important; border-right: ${bw} ${rgba(bgHex, 0.85)} !important; border-radius: 3px !important; background: ${hlSoft} !important; -webkit-box-decoration-break: clone !important; box-decoration-break: clone !important; }`;
      } else if (effStyle === 'underline_dots') {
        if (partKey === 'bold') {
          decoCss = `${sel} { padding: 0 3px 2px !important; border-bottom: 1.8px solid ${rgba(bgHex, 0.9)} !important; } ms-chat-turn strong::before, ms-chat-turn b::before, .grim-preview strong::before, .grim-demo-vn strong::before, .y2k-demo-bubble strong::before { content: "• " !important; opacity: 0.75 !important; font-size: 0.8em !important; } ms-chat-turn strong::after, ms-chat-turn b::after, .grim-preview strong::after, .grim-demo-vn strong::after, .y2k-demo-bubble strong::after { content: " •" !important; opacity: 0.75 !important; font-size: 0.8em !important; }`;
        } else if (partKey === 'quote') {
          decoCss = `${sel} { border-bottom: 1.6px dotted ${rgba(bgHex, 0.88)} !important; padding-bottom: 1px !important; }`;
        } else {
          decoCss = `${sel} { border-bottom: 1.4px dashed ${rgba(bgHex, 0.82)} !important; padding: 0 2px 1px !important; }`;
        }
      } else if (effStyle === 'doodle_box') {
        const bStyle = partKey === 'em' ? 'dotted' : 'dashed';
        decoCss = `${sel} { background-color: ${hlCol} !important; padding: 1px 6px !important; border: 1.3px ${bStyle} ${rgba(bgHex, 0.85)} !important; border-radius: 6px !important; -webkit-box-decoration-break: clone !important; box-decoration-break: clone !important; }`;
      } else if (effStyle === 'double_box') {
        if (partKey === 'bold') {
          decoCss = `${sel} { padding: 1px 7px !important; margin: 0 2px !important; border: 3px double ${rgba(bgHex, 0.9)} !important; border-radius: 3px !important; background: ${hlSoft} !important; -webkit-box-decoration-break: clone !important; box-decoration-break: clone !important; }`;
        } else {
          decoCss = `${sel} { padding: 0 5px !important; border-bottom: 3px double ${rgba(bgHex, 0.85)} !important; }`;
        }
      } else if (effStyle === 'flag') {
        const lw = partKey === 'bold' ? '4px' : (partKey === 'quote' ? '3px' : '2.5px');
        decoCss = `${sel} { padding: 1px 8px 1px 6px !important; background: ${hlCol} !important; border-left: ${lw} solid ${rgba(bgHex, 0.9)} !important; border-radius: 2px 6px 6px 2px !important; -webkit-box-decoration-break: clone !important; box-decoration-break: clone !important; }`;
      }

      return textCss + '\n' + decoCss + '\n';
    };

    return (
      buildPartCSS('bold', BOLD_SEL, BOLD_ALL, P.boldCol, 'font-weight: 700 !important;') +
      buildPartCSS('quote', QUOTE_SEL, QUOTE_ALL, P.quoteCol, `font-weight: ${qWeight} !important;`) +
      buildPartCSS('em', IT_SEL, IT_ALL, P.emCol, 'font-style: italic !important;') + `
      .pico-quote[data-q-part="start"] {
        border-right: none !important;
        border-top-right-radius: 0 !important;
        border-bottom-right-radius: 0 !important;
        padding-right: 2px !important;
      }
      .pico-quote[data-q-part="mid"] {
        border-left: none !important;
        border-right: none !important;
        border-radius: 0 !important;
        padding-left: 2px !important;
        padding-right: 2px !important;
      }
      .pico-quote[data-q-part="end"] {
        border-left: none !important;
        border-top-left-radius: 0 !important;
        border-bottom-left-radius: 0 !important;
        padding-left: 2px !important;
      }
`
    );
  }

  // ==================== 10. CSS TỔNG THỂ (PLAYGROUND & INPUT TRONG SUỐT KÍNH MỜ CHUẨN Y2K) ====================

  // ==================== 10. HỆ THỐNG CSS LÕI CHUNG & SKIN REGISTRY (v3.1.0) ====================
  const SKIN_REGISTRY = {};
  function registerSkin(def) { SKIN_REGISTRY[def.id] = def; return def; }
  function getSkin(id) { return SKIN_REGISTRY[id || CFG.skin] || SKIN_REGISTRY.grimoire; }
  function getSkinIds() { return Object.keys(SKIN_REGISTRY); }

  // Khởi tạo toàn bộ CSS chung (~420 selector) dựa trên gói Skin Token T, giúp mỗi skin mới chỉ cần ~15-30 KB!
  function buildSharedBaseCSS(P, T) {
    const fBody = getFontObj('body', CFG.bodyFont);
    const fHead = getFontObj('head', CFG.headFont);
    const fCode = getFontObj('code', CFG.codeFont);
    const initOocY = 180;
    return `
      :root {
        color-scheme: ${P.dark ? 'dark' : 'light'} !important;
        --pico-ls: ${CFG.letterSpacing || 0}px;
        --font-ui: ${fBody.stack};
        --font-display: ${fHead.stack};
        --font-code: ${fCode.stack};
        --font-mono: ${fCode.stack};
        --pico-fs: ${CFG.fontSize}px;
        --pico-code-scale: ${clamp(typeof CFG.codeFontScale === 'number' ? CFG.codeFontScale : 0.80, 0.65, 1)};
        --pico-lh: ${CFG.lineHeight};
        --pico-pg: ${CFG.paraGap}em;
        --grim-md-bg: ${T.mdBg};
        --grim-md-bd: ${T.mdBd};
        --grim-bold: ${P.boldCol};
        --grim-quote: ${P.quoteCol};
        --grim-em: ${P.emCol};
        --grim-code: ${P.codeCol};
      }

      /* 1. NỀN TOÀN TRANG GPU-COMPOSITED & RESET */
      html {
        background-color: ${P.bgMain} !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; min-height: 100dvh !important; box-sizing: border-box !important;
      }
      body {
        background: transparent !important; background-color: transparent !important;
        color: ${P.text} !important; font-family: var(--font-ui) !important;
        min-height: 100dvh !important; box-sizing: border-box !important; counter-reset: turn !important;
      }
      #grim-bg-layer {
        position: fixed !important; inset: ${CFG.skin === 'grimoire' && (CFG.bgBlur || 0) > 0 ? `-${Math.round((CFG.bgBlur || 0) * 2)}px` : '0'} !important;
        z-index: -1 !important; pointer-events: none !important;
        background-color: ${P.bgMain} !important; background-image: ${T.bg.img} !important;
        background-size: ${T.bg.size} !important; background-position: ${T.bg.pos} !important; background-repeat: ${T.bg.rep} !important;
        filter: ${CFG.skin === 'grimoire' && (CFG.bgBlur || 0) > 0 ? `blur(${CFG.bgBlur}px)` : 'none'} !important;
        transform: translateZ(0) !important; will-change: transform !important;
      }
      button.run-button, ms-run-button button {
        padding: 5px 10px !important; font-size: 11px !important; min-width: auto !important; gap: 4px !important; white-space: nowrap !important;
      }
      button.run-button .shortcut, button.run-button [class*="shortcut" i], button.run-button kbd,
      ms-run-button .shortcut, ms-run-button [class*="shortcut" i], ms-run-button kbd {
        display: none !important;
      }
      mat-sidenav-container, mat-sidenav-content, .mat-drawer-container, .mat-drawer-content,
      ms-root, ms-app, .mat-app-background, ms-playground, ms-library, ms-my-library,
      ms-autoscroll-container, ms-prompt-gallery, ms-chunk-editor, ms-prompt-renderer,
      .overall-container, .bottom-container, .prompt-input-wrapper-container,
      ms-chat-dock, footer, .makersuite-layout, .layout-wrapper, .layout-container,
      .main-content, .content-container, .page-container,
      ms-chat-session-view, ms-chat-view, .chat-view, main, [data-pico-lib="page"] {
        background: transparent !important; background-color: transparent !important;
        background-image: none !important; border: none !important; box-shadow: none !important;
        backdrop-filter: none !important; -webkit-backdrop-filter: none !important; color: ${P.text} !important;
      }
      ms-app, mat-sidenav-container, mat-sidenav-content, ms-playground, ms-library, ms-my-library {
        min-height: 100dvh !important; box-sizing: border-box !important;
      }
      ms-autoscroll-container::before, ms-autoscroll-container::after,
      ms-chat-session-view::before, ms-chat-session-view::after,
      ms-chat-dock::before, ms-chat-dock::after,
      .bottom-container::before, .bottom-container::after,
      .prompt-input-wrapper-container::before, .prompt-input-wrapper-container::after,
      ms-prompt-box::before, ms-prompt-box::after { display: none !important; background: none !important; box-shadow: none !important; }
      html body ms-chat-turn:not(.pico-thought-only):not(.pico-pruned):not(.grim-collapsed),
      html body ms-chat-turn:not(.pico-thought-only):not(.pico-pruned):not(.grim-collapsed) > *,
      html body ms-chat-turn:not(.pico-thought-only):not(.pico-pruned):not(.grim-collapsed) .turn-content,
      html body ms-chat-turn:not(.pico-thought-only):not(.pico-pruned):not(.grim-collapsed) ms-text-chunk,
      html body ms-chat-turn:not(.pico-thought-only):not(.pico-pruned):not(.grim-collapsed) ms-cmark-node,
      html body .chat-turn-container, html body .turn-wrapper, html body ms-autoscroll-container > div {
        content-visibility: visible !important; contain: none !important; contain-intrinsic-size: none !important;
        overflow: visible !important; overflow-x: visible !important; overflow-y: visible !important; clip-path: none !important;
      }
      ${T.autoscrollPadTop ? `ms-autoscroll-container > div { padding-top: ${T.autoscrollPadTop} !important; }` : ''}
      ms-autoscroll-container, ms-chat-session-view, ms-chat-view, .chat-view {
        width: 100% !important; max-width: 100% !important; padding-left: 0 !important; padding-right: 0 !important;
        margin-left: 0 !important; margin-right: 0 !important; overflow-x: hidden !important; box-sizing: border-box !important;
        -webkit-mask-image: none !important; mask-image: none !important;
      }

      /* 2. FONT TIÊU ĐỀ & ICON */
      header h1, header .title, ms-toolbar h1, ms-toolbar .title, .playground-header h1,
      ms-navbar .brand, nav .brand, mat-sidenav .brand, [data-pico-lib="Title"] {
        font-family: var(--font-display) !important; color: ${P.boldCol} !important;
      }
      header, ms-toolbar, nav, mat-sidenav, ms-run-settings, ms-right-side-panel { font-family: var(--font-ui) !important; }
      mat-icon, .material-symbols-outlined, .google-symbols, .mat-icon, [class*="icon"] {
        font-family: 'Material Symbols Outlined', 'Google Symbols', 'Material Icons' !important;
      }

      /* 3. TOPBAR, SIDEBARS, SYSTEM INSTRUCTIONS & HISTORY */
      ms-toolbar, header, .playground-header, ms-playground-header, [data-pico-pc="topbar"] {
        background: ${T.chromeGlassBg} !important; background-color: ${T.chromeGlassBg} !important; background-image: none !important;
        -webkit-backdrop-filter: blur(${T.blurPx}px) saturate(130%) !important; backdrop-filter: blur(${T.blurPx}px) saturate(130%) !important;
        border: none !important; border-radius: 0 !important; box-shadow: none !important;
      }
      ms-toolbar > *:not(#grim-top-launch), header > *:not(#grim-top-launch), .playground-header > *:not(#grim-top-launch), ms-playground-header > *:not(#grim-top-launch), [data-pico-pc="topbar"] > *:not(#grim-top-launch),
      ms-toolbar div:not(.grim-top-av), header div:not(.grim-top-av), [data-pico-pc="topbar"] div:not(.grim-top-av),
      [data-pico-pc="topbar"] section, [data-pico-pc="topbar"] ms-toolbar, [data-pico-pc="topbar"] header {
        background: transparent !important; background-color: transparent !important;
        box-shadow: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important;
      }
      ms-run-settings, ms-right-side-panel, .right-side-panel, mat-sidenav, .mat-drawer,
      [data-pico-pc="leftnav"], [data-pico-pc="rightpanel"] {
        background: ${T.sideGlassBg} !important; background-color: ${T.sideGlassBg} !important;
        -webkit-backdrop-filter: blur(${T.sideBlurPx}px) saturate(135%) !important; backdrop-filter: blur(${T.sideBlurPx}px) saturate(135%) !important;
        border-color: ${T.sideBdr} !important; box-shadow: 0 8px 28px rgba(0,0,0,0.45) !important;
      }
      ms-run-settings > div, ms-right-side-panel > div, [data-pico-pc="leftnav"] > div, [data-pico-pc="rightpanel"] > div {
        background: transparent !important; background-color: transparent !important;
      }
      ms-run-settings [class*="card"], ms-right-side-panel [class*="card"],
      ms-run-settings .mat-mdc-select-trigger, ms-right-side-panel .mat-mdc-select-trigger,
      [data-pico-pc="rightpanel"] [class*="card"] {
        background: ${T.sideCardBg} !important; border: ${T.sideCardBdr} !important; border-radius: ${T.sideCardRad} !important;
      }
      ms-system-instructions, ms-system-instructions-panel,
      [class*="system-instructions-dialog" i], [class*="system-instructions-panel" i],
      [class*="system-instruction" i][role="dialog"],
      .cdk-overlay-pane ms-system-instructions,
      .cdk-overlay-pane .mat-mdc-dialog-surface, .cdk-overlay-pane .mat-mdc-dialog-container,
      .mat-mdc-dialog-surface, [data-grim-sys-panel="1"] {
        background: ${P.bgCard} !important; background-color: ${P.bgCard} !important;
        opacity: 1 !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; color: ${P.text} !important;
      }
      [data-grim-sys-panel="1"] textarea, ms-system-instructions textarea {
        background: ${rgba(P.bgPanel, 0.96)} !important; background-color: ${rgba(P.bgPanel, 0.96)} !important; color: ${P.text} !important;
      }
      [data-pico-lib="card"], [data-pico-lib="seg"], [data-pico-lib="table"],
      ms-library table, ms-my-library table, table.mat-mdc-table, .mat-mdc-table, mat-table {
        background: ${T.histBg} !important; background-color: ${T.histBg} !important; ${T.blurCSS}
        border: ${T.histBdr} !important; border-radius: ${T.histRad} !important;
        box-shadow: ${T.histSh} !important; color: ${P.text} !important; overflow: hidden !important;
      }
      [data-pico-lib="table"] thead tr, ms-library thead tr, .mat-mdc-table thead tr, .mat-mdc-header-row {
        background: ${rgba(P.pri, P.dark ? 0.22 : 0.16)} !important;
      }
      [data-pico-lib="table"] tr, [data-pico-lib="table"] td, [data-pico-lib="table"] th,
      ms-library tr, ms-library td, ms-library th,
      .mat-mdc-table tr, .mat-mdc-table td, .mat-mdc-table th,
      .mat-mdc-row, .mat-mdc-cell, .mat-mdc-header-cell {
        background: transparent !important; background-color: transparent !important;
        border-bottom-color: ${rgba(P.border, 0.25)} !important; color: ${P.text} !important;
      }
      [data-pico-lib="table"] tbody tr:hover, .mat-mdc-table tbody tr:hover, .mat-mdc-row:hover {
        background: ${rgba(P.pri, 0.16)} !important; background-color: ${rgba(P.pri, 0.16)} !important;
      }

      /* 4. TURN ACTIONS HEAD PILL, TAP BAR, DROPDOWN & PILL GRID */
      ms-chat-turn.pico-thought-only, ms-chat-turn.pico-pruned, ms-chat-turn.grim-collapsed {
        display: none !important; content-visibility: hidden !important;
      }
      ms-chat-turn .actions-container:not(ms-code-block *) {
        position: absolute !important; width: 1px !important; height: 1px !important;
        overflow: hidden !important; opacity: 0 !important; pointer-events: none !important;
      }
      .grim-turn-head {
        display: none !important; position: sticky !important; top: ${T.headTop || '10px'} !important; z-index: 32 !important;
        height: 0 !important; overflow: visible !important; margin: 0 !important; padding: 0 !important;
        align-items: flex-start !important; justify-content: flex-end !important;
        pointer-events: none !important; user-select: none !important;
      }
      html[data-grim-turnno="1"] ms-chat-turn:not(.pico-user):not(.grim-is-thought) > .grim-turn-head {
        padding-right: ${T.headPadRight || '64px'} !important;
      }
      ms-chat-turn.grim-turn-active > .grim-turn-head,
      ms-chat-turn.grim-turn-editing > .grim-turn-head { display: flex !important; }
      .grim-head-wrap { position: relative !important; display: inline-flex !important; align-items: center !important; pointer-events: auto !important; }
      .grim-head-pill {
        display: inline-flex !important; align-items: center !important; gap: 2px !important;
        padding: 3px 5px !important; border-radius: 999px !important;
        background: ${rgba(P.bgCard, P.dark ? 0.90 : 0.94)} !important;
        border: 1.25px solid ${rgba(P.border, 0.68)} !important;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.12) !important;
        backdrop-filter: blur(12px) saturate(135%) !important; -webkit-backdrop-filter: blur(12px) saturate(135%) !important;
        font-family: var(--font-code) !important;
      }
      .grim-head-btn {
        display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 3px !important;
        min-width: 24px !important; height: 24px !important; padding: 0 6px !important; border-radius: 999px !important;
        border: none !important; background: transparent !important; color: ${P.text} !important;
        font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 700 !important; letter-spacing: 0.1px !important;
        cursor: pointer !important; touch-action: manipulation !important; transition: all 0.14s ease !important;
      }
      .grim-head-btn.is-icon-only { width: 22px !important; padding: 0 !important; }
      .grim-head-btn:hover, .grim-head-btn.is-on, .grim-turn-head.is-menu-open .grim-head-more, #grim-tap-act.is-menu-open .grim-head-more {
        background: ${rgba(P.pri, 0.24)} !important; color: ${P.text} !important;
      }
      .grim-head-btn.is-del:hover { background: rgba(239, 68, 68, 0.22) !important; color: #FCA5A5 !important; }
      .grim-head-btn svg {
        width: 11.5px !important; height: 11.5px !important; flex: none !important; stroke: currentColor !important;
        fill: none !important; stroke-width: 1.95 !important; stroke-linecap: round !important; stroke-linejoin: round !important;
      }
      .grim-head-done {
        display: none !important; align-items: center !important; padding: 0 7px !important; height: 20px !important;
        border-radius: 999px !important; border: 1px solid ${P.acc} !important;
        background: ${rgba(P.pri, 0.28)} !important; color: ${P.text} !important;
        font-family: var(--font-code) !important; font-size: 9.2px !important; font-weight: 800 !important;
        cursor: pointer !important; margin-right: 2px !important;
      }
      ms-chat-turn.grim-turn-editing .grim-head-done { display: inline-flex !important; }
      ms-chat-turn.grim-turn-editing .grim-head-edit { display: none !important; }
      .grim-head-menu {
        display: none !important; position: absolute !important; top: 28px !important; right: 0 !important; z-index: 60 !important;
        min-width: 138px !important; padding: 3px !important; border-radius: 9px !important; box-sizing: border-box !important;
        flex-direction: column !important; gap: 1px !important;
        background: ${rgba(P.bgCard, P.dark ? 0.95 : 0.97)} !important;
        border: 1.25px solid ${rgba(P.border, 0.68)} !important;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.5) !important;
        backdrop-filter: blur(14px) saturate(135%) !important; -webkit-backdrop-filter: blur(14px) saturate(135%) !important;
      }
      .grim-turn-head.is-menu-open .grim-head-menu, #grim-tap-act.is-menu-open .grim-head-menu { display: flex !important; }
      #grim-tap-act.is-menu-up .grim-head-menu { top: auto !important; bottom: 28px !important; }
      .grim-head-mi {
        display: flex !important; align-items: center !important; gap: 7px !important; width: 100% !important;
        padding: 5px 8px !important; border-radius: 6px !important; border: none !important;
        background: transparent !important; color: ${P.text} !important;
        font-family: var(--font-code) !important; font-size: 10.2px !important; font-weight: 700 !important;
        text-align: left !important; cursor: pointer !important; white-space: nowrap !important; transition: background 0.12s ease !important;
      }
      .grim-head-mi:hover, .grim-head-mi.is-on { background: ${rgba(P.pri, 0.22)} !important; color: ${P.boldCol} !important; }
      .grim-head-mi svg {
        width: 12px !important; height: 12px !important; flex: none !important; stroke: currentColor !important;
        fill: none !important; stroke-width: 1.95 !important; stroke-linecap: round !important; stroke-linejoin: round !important;
      }
      #grim-tap-act {
        position: fixed !important; z-index: 2147482040 !important; display: none !important; align-items: center !important;
        user-select: none !important; pointer-events: auto !important; animation: grimTapPop 0.12s ease-out !important;
      }
      #grim-tap-act.is-open { display: inline-flex !important; }
      @keyframes grimTapPop { from { opacity: 0; transform: translateY(4px) scale(0.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
      .grim-fdd { position: relative !important; margin-bottom: 6px !important; }
      .grim-fdd-lbl { font-size: 10px !important; font-weight: 800 !important; opacity: 0.82 !important; margin-bottom: 3px !important; display: block !important; }
      .grim-fdd-trig {
        width: 100% !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important;
        padding: 7px 10px !important; border-radius: 8px !important; box-sizing: border-box !important;
        background: ${T.uiPageBg} !important; color: ${T.uiText} !important;
        border: 1.5px solid ${T.uiLine} !important; cursor: pointer !important; text-align: left !important; transition: border-color 0.14s ease !important;
      }
      .grim-fdd.is-open .grim-fdd-trig, .grim-fdd-trig:hover { border-color: ${P.acc} !important; }
      .grim-fdd-name { font-size: 13px !important; font-weight: 600 !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; }
      .grim-fdd-meta { display: inline-flex !important; align-items: center !important; gap: 6px !important; flex: none !important; font-family: var(--font-code) !important; font-size: 9.5px !important; opacity: 0.72 !important; }
      .grim-fdd-list {
        display: none !important; flex-direction: column !important; gap: 2px !important;
        margin-top: 4px !important; padding: 4px !important; max-height: 220px !important; overflow-y: auto !important;
        background: ${T.uiPageBg} !important; border: 1.5px solid ${rgba(P.acc, 0.55)} !important; border-radius: 9px !important;
      }
      .grim-fdd.is-open .grim-fdd-list { display: flex !important; }
      .grim-fdd-opt {
        width: 100% !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important;
        padding: 6px 9px !important; border-radius: 6px !important; border: none !important;
        background: transparent !important; color: ${T.uiText} !important; cursor: pointer !important; text-align: left !important;
      }
      .grim-fdd-opt:hover { background: ${rgba(P.pri, 0.12)} !important; }
      .grim-fdd-opt.is-on { background: ${rgba(P.pri, P.dark ? 0.24 : 0.16)} !important; font-weight: 700 !important; }
      .grim-fdd-opt small { font-family: var(--font-code) !important; font-size: 9.5px !important; opacity: 0.68 !important; flex: none !important; }
      .grim-pill-grid {
        display: flex !important; flex-wrap: wrap !important; gap: 4px !important; padding: 5px !important; border-radius: 9px !important;
        background: ${T.uiPageBg} !important; border: 1.2px solid ${T.uiLine} !important;
      }
      .grim-pill-opt {
        flex: 1 1 auto !important; min-width: 68px !important; padding: 5px 8px !important; border-radius: 7px !important;
        border: 1px solid transparent !important; background: transparent !important; color: ${T.uiText} !important;
        font-family: var(--font-ui) !important; font-size: 10.5px !important; font-weight: 700 !important;
        cursor: pointer !important; text-align: center !important; white-space: nowrap !important;
      }
      .grim-pill-opt:hover { background: ${rgba(P.pri, 0.12)} !important; }
      .grim-pill-opt.is-on { background: ${P.pri} !important; color: ${P.headerText} !important; border-color: ${P.acc} !important; }

      /* 5. VĂN BẢN NỘI DUNG, INLINE CODE & PRE/CODE */
      ms-chat-turn .turn-content, ms-chat-turn ms-cmark-node, ms-chat-turn p, ms-chat-turn li, ms-chat-turn blockquote {
        font-family: var(--font-ui) !important; font-size: var(--pico-fs) !important;
        line-height: var(--pico-lh) !important; letter-spacing: var(--pico-ls) !important; color: ${P.text} !important;
      }
      ms-chat-turn p, ms-chat-turn li { margin: 0 0 var(--pico-pg) 0 !important; }
      ms-chat-turn h1, ms-chat-turn h2, ms-chat-turn h3, ms-chat-turn h4 {
        font-family: var(--font-display) !important; color: ${P.boldCol} !important;
        margin: 0.7em 0 0.35em 0 !important; line-height: 1.28 !important;
      }
      html body :not(pre) > code:not(ms-code-block *),
      html body ms-chat-turn :not(pre) > code:not(ms-code-block *),
      html body ms-cmark-node :not(pre) > code:not(ms-code-block *),
      html body .grim-preview code, html body .pico-inline-code, html body .sl-inline-code, html body .inline-code {
        font-family: var(--font-code) !important; font-size: 0.86em !important; font-weight: 700 !important;
        background: ${rgba(P.codeCol, P.dark ? 0.16 : 0.11)} !important; background-color: ${rgba(P.codeCol, P.dark ? 0.16 : 0.11)} !important;
        color: ${P.codeCol} !important; -webkit-text-fill-color: ${P.codeCol} !important;
        padding: 1px 7px !important; margin: 0 2px !important;
        border: 1.3px solid ${rgba(P.codeCol, 0.55)} !important; border-radius: ${T.inlineCodeRad || '5px'} !important;
        display: inline-block !important; line-height: 1.32 !important;
      }
      html body pre, html body pre *,
      ms-code-block pre, ms-code-block code, ms-code-block pre *, ms-code-block code *,
      .code-block pre, .code-block code, .code-block pre *, .code-block code * {
        font-family: var(--font-code) !important;
        font-size: clamp(10px, calc(var(--pico-fs, 15.5px) * var(--pico-code-scale, 0.80)), 20px) !important;
        font-weight: 500 !important; line-height: 1.48 !important; letter-spacing: 0px !important;
        color: ${P.text} !important; -webkit-text-fill-color: ${P.text} !important;
      }

      ${buildEmphCSS(P)}

      /* 6. SHORTCUT, KHO LỆNH & KAOMOJI */
      .pico-qa-fab {
        position: fixed !important; left: 16px; top: ${initOocY}px; z-index: 2147482005 !important;
        width: 38px !important; height: 38px !important; padding: 0 !important;
        cursor: grab !important; touch-action: none !important; user-select: none !important;
        display: none !important; align-items: center !important; justify-content: center !important;
        background: ${T.qaFabBg} !important; color: ${T.qaFabText} !important; ${T.blurCSS}
        ${T.uiBtnStyle}
        opacity: ${clamp(typeof CFG.fabOpacity === 'number' ? CFG.fabOpacity : 0.9, 0.2, 1)} !important;
        transition: opacity 0.16s ease, transform 0.14s ease !important;
        font-family: var(--font-code) !important; font-size: 15px !important; font-weight: 900 !important;
      }
      .pico-qa-fab:hover, .pico-qa-fab:active { opacity: 1 !important; }
      .pico-qa-badge {
        position: absolute !important; top: -5px !important; right: -5px !important; min-width: 16px !important; height: 16px !important; padding: 0 4px !important;
        border-radius: ${T.qaBadgeRad || '999px'} !important; background: ${T.qaBadgeBg} !important; color: #FFFFFF !important;
        font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 800 !important; line-height: 16px !important;
      }
      .pico-qa-panel {
        position: fixed !important; z-index: 2147482010 !important;
        display: none !important; flex-direction: column !important; gap: 8px !important;
        width: min(356px, calc(100vw - 24px)) !important; max-height: min(60vh, 450px) !important; padding: 11px !important;
        box-sizing: border-box !important; overflow: hidden !important; color: ${T.uiText} !important;
        background: ${T.uiBg} !important; border: ${T.uiBdr} !important; ${T.uiOutline ? `outline: ${T.uiOutline} !important;` : ''}
        border-radius: ${T.uiRad} !important; box-shadow: ${T.uiShadow} !important;
      }
      .pico-qa-panel.is-open { display: flex !important; }
      .pico-ooc-head { flex: 0 0 auto !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; cursor: grab !important; touch-action: none !important; user-select: none !important; }
      .pico-ooc-title { font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 900 !important; color: ${T.uiTitleCol} !important; }
      .pico-ooc-tools { display: flex !important; align-items: center !important; gap: 4px !important; }
      .pico-ib {
        width: 26px !important; height: 26px !important; padding: 0 !important;
        display: inline-flex !important; align-items: center !important; justify-content: center !important;
        background: ${T.uiCardBg} !important; color: ${T.uiText} !important; ${T.uiBtnStyle}
        font-family: var(--font-code) !important; font-size: 12px !important; font-weight: 800 !important; cursor: pointer !important;
      }
      .pico-ib.active { background: ${T.uiBtnOnBg} !important; color: ${T.uiBtnOnText} !important; }
      .pico-ooc-chips { display: flex !important; flex-wrap: wrap !important; gap: 6px !important; overflow-y: auto !important; max-height: 30vh !important; }
      .pico-chip { display: inline-flex !important; align-items: center !important; background: ${T.uiCardBg} !important; border: 1.5px solid ${T.uiLine} !important; border-radius: ${T.uiChipRad} !important; }
      .pico-chip.is-on { background: ${T.uiChipOnBg} !important; border-color: ${T.uiBtnOnBdr} !important; }
      .pico-chip.is-on .pico-chip-btn { color: ${T.uiChipOnText} !important; }
      .pico-chip-btn { background: transparent !important; border: none !important; color: ${T.uiText} !important; padding: 5px 10px !important; font-family: var(--font-ui) !important; font-size: 12px !important; font-weight: 700 !important; cursor: pointer !important; }
      .pico-chip-del { width: 18px !important; height: 18px !important; margin-right: 4px !important; padding: 0 !important; border-radius: ${T.uiChipRad} !important; border: 1px solid ${T.uiLine} !important; background: ${T.uiPageBg} !important; color: ${T.uiChipDelCol} !important; font-size: 10px !important; cursor: pointer !important; }
      .pico-subtabs { flex: 0 0 auto !important; display: flex !important; gap: 5px !important; }
      .pico-subtab {
        flex: 1 !important; padding: 5px 6px !important; border-radius: ${T.uiBtnRad} !important; white-space: nowrap !important;
        border: 1.5px solid ${T.uiLine} !important; background: ${T.uiCardBg} !important;
        color: ${T.uiMuted} !important; font-family: var(--font-ui) !important; font-size: 11px !important; font-weight: 700 !important; cursor: pointer !important; text-align: center !important;
      }
      .pico-subtab.is-on { background: ${T.uiBtnOnBg} !important; border-color: ${T.uiBtnOnBdr} !important; color: ${T.uiBtnOnText} !important; font-weight: 900 !important; }
      .grim-kao-search {
        flex: 1 1 auto !important; min-width: 0 !important; width: 100% !important; padding: 6px 9px !important; border-radius: ${T.uiInputRad} !important;
        border: 1.5px solid ${T.uiLine} !important; background: ${T.uiInputBg} !important;
        color: ${T.uiText} !important; font-family: var(--font-ui) !important; font-size: 11.5px !important; box-sizing: border-box !important;
      }
      .grim-kao-cats-bar { flex: 0 0 auto !important; display: flex !important; align-items: center !important; gap: 3px !important; min-width: 0 !important; }
      .grim-kao-nav {
        flex: 0 0 22px !important; width: 22px !important; height: 24px !important; padding: 0 !important;
        border-radius: ${T.uiBtnRad} !important; border: 1.5px solid ${T.uiLine} !important; background: ${T.uiCardBg} !important; color: ${T.uiTitleCol} !important;
        font-family: var(--font-code) !important; font-size: 13px !important; font-weight: 900 !important; cursor: pointer !important; display: inline-flex !important; align-items: center !important; justify-content: center !important;
      }
      .grim-kao-nav:hover { background: ${rgba(P.pri, 0.22)} !important; border-color: ${P.acc} !important; }
      .grim-kao-cats {
        flex: 1 1 0 !important; min-width: 0 !important; display: flex !important; flex-wrap: nowrap !important; align-items: center !important;
        min-height: 30px !important; overflow-x: auto !important; overflow-y: hidden !important; gap: 5px !important; padding: 2px 0 4px 0 !important; scrollbar-width: none !important;
      }
      .grim-kao-cats::-webkit-scrollbar { display: none !important; }
      .grim-kao-cat {
        flex: 0 0 auto !important; display: inline-flex !important; align-items: center !important; gap: 4px !important;
        padding: 4px 9px !important; border-radius: ${T.uiChipRad} !important; white-space: nowrap !important; line-height: 1.2 !important;
        border: 1.5px solid ${T.uiLine} !important; background: ${T.uiCardBg} !important; color: ${T.uiText} !important;
        font-family: var(--font-ui) !important; font-size: 10.5px !important; font-weight: 700 !important; cursor: pointer !important;
      }
      .grim-kao-cat i { width: 6px !important; height: 6px !important; border-radius: 50% !important; display: inline-block !important; flex: none !important; }
      .grim-kao-cat em { font-style: normal !important; opacity: 0.68 !important; font-size: 9.5px !important; }
      .grim-kao-cat.is-on { background: ${T.uiBtnOnBg} !important; border-color: ${T.uiBtnOnBdr} !important; color: ${T.uiBtnOnText} !important; }
      .grim-kao-grid {
        flex: 1 1 auto !important; min-height: 110px !important; max-height: 30vh !important;
        display: grid !important; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)) !important;
        align-content: start !important; gap: 5px !important; overflow-y: auto !important; padding-right: 2px !important;
      }
      .grim-kao-item {
        padding: 7px 5px !important; border-radius: ${T.uiBtnRad} !important; border: 1.5px solid ${T.uiLine} !important;
        background: ${T.uiCardBg} !important; color: ${T.uiText} !important;
        font-family: system-ui, -apple-system, sans-serif !important; font-size: 12px !important; line-height: 1.25 !important;
        text-align: center !important; cursor: pointer !important; word-break: break-word !important; white-space: pre-wrap !important;
      }
      .grim-kao-item.is-wide { grid-column: span 2 !important; font-family: var(--font-code) !important; font-size: 11px !important; }
      .grim-kao-item:hover { background: ${T.hubTileHoverBg} !important; border-color: ${T.hubTileHoverBdr} !important; }

      /* 7. SCRUBBER, TOAST, BARS & TURBO */
      html[data-grim-scrubber="1"], html[data-grim-scrubber="1"] body, html[data-grim-scrubber="1"] ms-autoscroll-container,
      html[data-grim-scrubber="1"] ms-autoscroll-container > div, html[data-grim-scrubber="1"] ms-chat-session-view,
      html[data-grim-scrubber="1"] ms-chat-view, html[data-grim-scrubber="1"] .chat-view,
      html[data-grim-scrubber="1"] mat-sidenav-content, html[data-grim-scrubber="1"] .mat-drawer-content,
      html[data-grim-scrubber="1"] ms-playground, html[data-grim-scrubber="1"] main, html[data-grim-scrubber="1"] [data-grim-main-scroll="1"] {
        scrollbar-width: none !important; -ms-overflow-style: none !important;
      }
      html[data-grim-scrubber="1"]::-webkit-scrollbar, html[data-grim-scrubber="1"] body::-webkit-scrollbar,
      html[data-grim-scrubber="1"] ms-autoscroll-container::-webkit-scrollbar, html[data-grim-scrubber="1"] [data-grim-main-scroll="1"]::-webkit-scrollbar {
        display: none !important; width: 0 !important; height: 0 !important;
      }
      #grim-scrubber {
        position: fixed !important; right: 2px !important; left: auto !important; top: 76px !important; bottom: 138px !important;
        width: 26px !important; z-index: 2147481900 !important;
        display: none !important; flex-direction: column !important; align-items: flex-end !important; justify-content: center !important;
        gap: 14px !important; padding: 8px 4px 8px 10px !important; box-sizing: border-box !important;
        touch-action: none !important; user-select: none !important; cursor: pointer !important;
        opacity: 0 !important; transition: opacity 0.35s ease !important;
      }
      #grim-scrubber.is-vis { display: flex !important; }
      #grim-scrubber.is-awake { opacity: 1 !important; }
      .grim-scrub-tick { width: 8px !important; height: 2.5px !important; border-radius: 2px !important; flex: none !important; background: ${rgba(P.text, 0.4)} !important; pointer-events: none !important; transition: width 0.12s ease, background 0.12s ease !important; }
      .grim-scrub-tick.is-user { width: 5.5px !important; background: ${rgba(P.acc, 0.55)} !important; }
      .grim-scrub-tick.is-active { width: 15px !important; height: 3px !important; background: ${P.acc} !important; box-shadow: 0 0 6px ${rgba(P.acc, 0.72)} !important; }
      #grim-scrub-tip {
        position: fixed !important; right: 34px !important; left: auto !important; z-index: 2147482600 !important;
        max-width: min(260px, calc(100vw - 56px)) !important; padding: 9px 12px !important;
        border-radius: ${T.uiCardRad} !important; background: ${T.uiBg} !important; border: ${T.uiBdr} !important;
        box-shadow: ${T.uiCardShadow} !important; color: ${T.uiText} !important;
        font-family: var(--font-ui) !important; font-size: 12px !important; line-height: 1.4 !important;
        pointer-events: none !important; display: none !important;
      }
      #grim-scrub-tip.is-show { display: block !important; }
      #grim-scrub-tip b { display: block !important; font-family: var(--font-code) !important; font-size: 10.5px !important; color: ${T.uiTitleCol} !important; margin-bottom: 3px !important; }
      #grim-toast {
        position: fixed !important; left: 50% !important; bottom: 88px !important; transform: translate(-50%, 10px) !important;
        z-index: 2147483500 !important; padding: 8px 16px !important; border-radius: ${T.uiCardRad} !important;
        background: ${T.uiBg} !important; color: ${T.uiText} !important; border: ${T.uiBdr} !important;
        ${T.uiOutline ? `outline: 1.5px solid ${T.uiBtnOnBdr} !important;` : ''}
        font-family: var(--font-code) !important; font-size: 11.5px !important; font-weight: 800 !important;
        box-shadow: ${T.uiCardShadow} !important; opacity: 0 !important; pointer-events: none !important;
        transition: opacity 0.18s ease, transform 0.18s ease !important; max-width: 88vw !important; text-align: center !important;
      }
      #grim-toast.is-show { opacity: 1 !important; transform: translate(-50%, 0) !important; }
      .grim-th-prog { height: 8px !important; border-radius: ${T.uiChipRad} !important; background: ${rgba(P.pri, 0.22)} !important; border: 1px solid ${T.uiLine} !important; overflow: hidden !important; margin: 6px 0 !important; }
      .grim-th-prog i { display: block !important; height: 100% !important; width: 0% !important; background: ${T.progBarBg} !important; transition: width 0.2s ease !important; }
      .grim-cmd-list { display: flex !important; flex-direction: column !important; gap: 5px !important; overflow-y: auto !important; max-height: 25vh !important; padding-right: 2px !important; }
      .grim-cmd-row { display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; padding: 6px 8px !important; border-radius: ${T.uiBtnRad} !important; border: 1.5px solid ${T.uiLine} !important; background: ${T.uiCardBg} !important; }
      .grim-cmd-info { min-width: 0 !important; flex: 1 !important; cursor: pointer !important; }
      .grim-cmd-name { font-family: var(--font-ui) !important; font-size: 11.5px !important; font-weight: 700 !important; color: ${T.uiText} !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
      .grim-cmd-prev { font-size: 10px !important; color: ${T.uiMuted} !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; margin-top: 1px !important; }
      .grim-cmd-acts { display: flex !important; align-items: center !important; gap: 4px !important; flex: none !important; }
      #grim-upd-bar, #grim-ann-bar {
        position: fixed !important; top: 10px !important; left: 50% !important; transform: translateX(-50%) !important;
        display: flex !important; align-items: center !important; gap: 7px !important;
        padding: 5px 8px 5px 13px !important; max-width: calc(100vw - 24px) !important; border-radius: ${T.uiCardRad} !important;
        background: ${T.uiBg} !important; box-shadow: ${T.uiCardShadow} !important; color: ${T.uiText} !important;
        font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 800 !important; box-sizing: border-box !important;
      }
      #grim-upd-bar { z-index: 2147482450 !important; border: ${T.uiBdr} !important; }
      #grim-ann-bar { z-index: 2147482445 !important; border: 2px solid ${T.annBdr} !important; }
      #grim-upd-bar span, #grim-ann-bar span { overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; }
      .grim-ann-item.is-new { border-left: 4px solid ${T.annBdr} !important; }
      .grim-sys-freeze-bar {
        position: relative !important; z-index: 10 !important; width: 100% !important; box-sizing: border-box !important;
        display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important; flex-wrap: wrap !important;
        padding: 7px 10px !important; margin: 4px 0 6px 0 !important; border-radius: ${T.uiCardRad} !important;
        background: ${T.uiBg} !important; border: 1.8px dashed ${T.uiLine} !important; color: ${T.uiText} !important;
        font-family: var(--font-code) !important; font-size: 10.5px !important; font-weight: 800 !important;
      }
      [data-grim-sys-frozen="1"] textarea { display: none !important; height: 0 !important; contain: strict !important; content-visibility: hidden !important; }
      [data-grim-sys-frozen="0"] textarea.cdk-textarea-autosize-measurer { display: none !important; height: 0 !important; }
      [data-grim-sys-frozen="0"] textarea:not(.cdk-textarea-autosize-measurer) {
        height: clamp(180px, calc(100dvh - 280px), 680px) !important;
        max-height: calc(100dvh - 210px) !important;
        overflow-y: auto !important;
        overflow-anchor: none !important;
        resize: vertical !important;
      }
      .grim-sys-freeze-bar { flex: 0 0 auto !important; flex-shrink: 0 !important; }
      html[data-sph-sys-unlocked="1"] [data-grim-sys-panel="1"],
      html[data-sph-sys-unlocked="1"] ms-system-instructions,
      html[data-sph-sys-unlocked="1"] ms-right-side-panel,
      html[data-sph-sys-unlocked="1"] ms-run-settings {
        contain: none !important;
      }
      html[data-grim-turbo="1"] ms-chat-turn {
        transition: none !important; animation: none !important;
      }
      html[data-grim-turbo="1"]:not([data-sph-sys-unlocked="1"]):not([data-sph-turbo="1"]):not([data-sph-active="1"]) ms-right-side-panel,
      html[data-grim-turbo="1"]:not([data-sph-sys-unlocked="1"]):not([data-sph-turbo="1"]):not([data-sph-active="1"]) ms-run-settings {
        contain: style !important; transition: none !important; animation: none !important;
      }

      /* 8. NÚT NỔI & MODAL / STUDIO SHELL */
      #grim-fab {
        position: fixed !important; left: ${CFG.fabX}px; top: ${CFG.fabY}px; z-index: 2147483640 !important;
        width: ${T.fabSize} !important; height: ${T.fabSize} !important; border-radius: ${T.fabRad} !important;
        background-color: ${T.fabBg} !important; ${T.blurCSS}
        background-image: ${T.fabBgImg} !important; background-size: ${T.fabBgSize} !important;
        background-repeat: no-repeat !important; background-position: center !important;
        border: ${T.fabBdr} !important; ${T.fabOutline ? `outline: ${T.fabOutline} !important;` : ''}
        box-shadow: ${T.fabShadow} !important;
        opacity: ${clamp(typeof CFG.fabOpacity === 'number' ? CFG.fabOpacity : 0.9, 0.2, 1)} !important;
        transition: opacity 0.16s ease, transform 0.14s ease !important;
        cursor: grab !important; touch-action: none !important; user-select: none !important; image-rendering: pixelated !important;
      }
      #grim-fab:hover, #grim-fab:active { opacity: 1 !important; }
      #grim-modal-backdrop, .grim-submodal-backdrop {
        position: fixed !important; inset: 0 !important; z-index: 2147483645 !important;
        background: ${T.uiBackdropBg} !important; backdrop-filter: blur(5px) !important;
        display: none !important; align-items: center !important; justify-content: center !important; padding: 10px !important;
      }
      #grim-modal-backdrop.open, .grim-submodal-backdrop.open { display: flex !important; }
      .grim-book-shell {
        position: relative !important; display: flex !important; align-items: stretch !important;
        width: ${T.uiModalW || 'min(454px, 96vw)'} !important; max-height: 90vh !important; color: ${T.uiText} !important; font-family: var(--font-ui) !important;
      }
      .grim-book-cover {
        flex: 1 !important; min-width: 0 !important; display: flex !important; flex-direction: column !important;
        background: ${T.uiBg} !important; border: ${T.uiBdr} !important; ${T.uiOutline ? `outline: ${T.uiOutline} !important;` : ''}
        border-radius: ${T.uiRad} !important; padding: ${T.uiCoverPad || '9px'} !important;
        box-shadow: ${T.uiShadow} !important; position: relative !important; overflow: hidden !important;
      }
      .grim-book-page {
        flex: 1 !important; min-height: 0 !important; display: flex !important; flex-direction: column !important;
        background: ${T.uiPageShellBg || 'transparent'} !important; overflow: hidden !important;
      }
      .grim-page-head {
        display: flex !important; align-items: center !important; justify-content: space-between !important;
        padding: 6px 10px !important; background: ${T.uiHeadBg} !important;
        border: ${T.uiHeadBdr} !important; border-radius: ${T.uiHeadRad} !important;
        ${T.uiHeadShadow ? `box-shadow: ${T.uiHeadShadow} !important;` : ''}
        font-family: ${T.uiHeadFont || 'var(--font-code)'} !important; font-size: ${T.uiHeadSize || '11.5px'} !important; font-weight: 900 !important; color: ${T.uiHeadText} !important;
      }
      .grim-close-x {
        width: 23px !important; height: 23px !important; padding: 0 !important;
        background: ${T.uiCloseBg} !important; color: ${T.uiCloseText} !important; ${T.uiBtnStyle}
        font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 900 !important; cursor: pointer !important;
      }
      .grim-page-body {
        flex: 1 !important; overflow-y: auto !important; padding: 8px 2px 6px 2px !important; max-height: 64vh !important;
        display: flex !important; flex-direction: column !important; gap: 8px !important;
      }
      .grim-page-foot {
        padding: 7px 0 0 0 !important; border-top: 1.5px dashed ${T.uiLine} !important;
        display: flex !important; gap: 6px !important; align-items: center !important;
      }
      .grim-card {
        background: ${T.uiCardBg} !important;
        ${T.uiCardBgImg ? `background-image: ${T.uiCardBgImg} !important; background-size: ${T.uiCardBgSize || '16px 16px'} !important;` : ''}
        border: 1.6px solid ${T.uiLine} !important; border-radius: ${T.uiCardRad} !important; padding: 9px 10px !important;
        box-sizing: border-box !important; max-width: 100% !important; box-shadow: ${T.uiCardShadow} !important;
      }
      .grim-card-title {
        font-family: var(--font-code) !important; font-size: 10.5px !important; font-weight: 900 !important;
        color: ${T.uiTitleCol} !important; margin: 0 0 7px 0 !important; text-transform: uppercase !important;
        display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important;
      }
      .grim-select, .grim-input {
        width: 100% !important; padding: 6px 9px !important; background: ${T.uiInputBg} !important; color: ${T.uiText} !important;
        border: 1.5px solid ${T.uiLine} !important; border-radius: ${T.uiInputRad} !important;
        font-family: var(--font-ui) !important; font-size: 11.5px !important; font-weight: 700 !important; box-sizing: border-box !important;
      }
      .grim-btn {
        padding: 6px 8px !important; background: ${T.uiBtnBg} !important; color: ${T.uiBtnText} !important; ${T.uiBtnStyle}
        font-family: var(--font-ui) !important; font-size: 11.5px !important; font-weight: 700 !important;
        cursor: pointer !important; text-align: center !important;
      }
      .grim-btn.on { background: ${T.uiBtnOnBg} !important; color: ${T.uiBtnOnText} !important; border-color: ${T.uiBtnOnBdr} !important; font-weight: 900 !important; }
      .grim-step-btn {
        width: 28px !important; height: 28px !important; padding: 0 !important;
        background: ${T.uiBtnBg} !important; color: ${T.uiBtnText} !important; ${T.uiBtnStyle}
        font-family: var(--font-code) !important; font-size: 14px !important; font-weight: 900 !important; cursor: pointer !important; flex: 0 0 28px !important;
      }
      .grim-badge {
        padding: 3px 7px !important; border-radius: ${T.uiBadgeRad} !important; background: ${T.uiBadgeBg} !important; border: 1.5px solid ${T.uiLine} !important;
        color: ${T.uiBadgeText} !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important; min-width: 40px !important; text-align: center !important;
      }
      .grim-save-btn {
        width: 100% !important; padding: 8px !important; background: ${T.uiSaveBg} !important; color: ${T.uiSaveText} !important;
        ${T.uiSaveExtra || T.uiBtnStyle}
        font-family: var(--font-code) !important; font-size: 12px !important; font-weight: 900 !important; cursor: pointer !important;
      }
      .grim-font-list { display: flex !important; flex-direction: column !important; gap: 5px !important; max-height: 152px !important; overflow-y: auto !important; padding: 2px !important; }
      .grim-font-item {
        display: flex !important; align-items: center !important; justify-content: space-between !important;
        width: 100% !important; padding: 7px 11px !important; border-radius: ${T.uiBtnRad} !important;
        background: ${T.uiPageBg} !important; color: ${T.uiText} !important; border: 1.5px solid ${T.uiLine} !important;
        font-size: 14px !important; text-align: left !important; cursor: pointer !important;
      }
      .grim-font-item.on { border: 2px solid ${T.uiBtnOnBdr} !important; background: ${T.uiBtnOnBg} !important; color: ${T.uiBtnOnText} !important; font-weight: 800 !important; }
      .grim-live-demo {
        margin-top: 8px !important; padding: 10px 8px 8px 8px !important;
        border: 2px solid ${T.uiLine} !important; border-radius: ${T.uiCardRad} !important;
        background-color: ${P.bgMain} !important; background-image: ${T.bg.img} !important;
        background-size: ${T.bg.size} !important; background-position: ${T.bg.pos} !important; position: relative !important;
      }
      .grim-preview {
        margin-top: 8px !important; padding: 10px 12px !important; background: ${P.bgCard} !important;
        border: 1.5px dashed ${P.pri} !important; border-radius: ${T.uiCardRad} !important;
        font-family: var(--font-ui) !important; font-size: var(--pico-fs) !important;
        line-height: var(--pico-lh) !important; letter-spacing: var(--pico-ls) !important; color: ${P.text} !important;
      }
      .grim-av-grid { display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 8px !important; margin-top: 8px !important; }
      .grim-av-box { display: flex !important; flex-direction: column !important; align-items: center !important; gap: 5px !important; padding: 8px 6px !important; border: 1.5px dashed ${T.uiLine} !important; border-radius: ${T.uiCardRad} !important; }
      .grim-av-circle { position: relative !important; width: 48px !important; height: 48px !important; border-radius: ${T.avCircleRad || '50%'} !important; background-color: ${P.bgCard} !important; background-position: center !important; background-size: cover !important; border: 2.5px solid ${P.pri} !important; }
      .grim-av-circle.is-empty::after { content: "+" !important; position: absolute !important; inset: 0 !important; display: flex !important; align-items: center !important; justify-content: center !important; font-size: 20px !important; opacity: 0.45 !important; }
      .grim-stats-grid { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 6px !important; margin: 10px 0 !important; }
      .grim-stat-cell { padding: 8px 4px !important; text-align: center !important; background: ${T.uiPageBg} !important; border: 1.5px solid ${T.uiLine} !important; border-radius: ${T.uiBtnRad} !important; }
      .grim-stat-cell b { display: block !important; font-family: var(--font-code) !important; font-size: 14px !important; color: ${T.uiTitleCol} !important; }
      .grim-stat-cell small { display: block !important; margin-top: 2px !important; font-size: 9px !important; color: ${T.uiMuted} !important; }
      .grim-danger-zone { margin-top: 10px !important; padding: 10px !important; border: 1.5px dashed ${T.dangerCol} !important; border-radius: ${T.uiCardRad} !important; background: ${rgba(T.dangerCol, 0.12)} !important; }
      .grim-cp-swatches { display: grid !important; grid-template-columns: repeat(6, 1fr) !important; gap: 6px !important; margin: 8px 0 !important; }
      .grim-cp-sw { height: 28px !important; border-radius: ${T.uiBtnRad} !important; border: 2px solid rgba(255,255,255,0.22) !important; cursor: pointer !important; padding: 0 !important; }
      .grim-cp-sw.is-on { border: 2.5px solid ${T.cpOnBdr} !important; transform: scale(1.06) !important; box-shadow: 0 0 0 2px rgba(255,255,255,0.75) !important; }
      .grim-cp-hue { width: 100% !important; height: 14px !important; border-radius: 999px !important; appearance: none !important; -webkit-appearance: none !important; background: linear-gradient(90deg, #ff6b6b 0%, #ffd93d 17%, #6bcb77 33%, #4dd0e1 50%, #6b8cff 67%, #c77dff 83%, #ff6b9d 100%) !important; border: 1px solid ${T.uiLine} !important; outline: none !important; cursor: pointer !important; }
      .grim-cp-tone { width: 100% !important; height: 14px !important; border-radius: 999px !important; appearance: none !important; -webkit-appearance: none !important; border: 1px solid ${T.uiLine} !important; outline: none !important; cursor: pointer !important; }
      .grim-cp-chip { display: flex !important; align-items: center !important; gap: 6px !important; padding: 5px 8px !important; background: ${T.uiPageBg} !important; border: 1.5px solid ${T.uiLine} !important; border-radius: ${T.uiBtnRad} !important; font-size: 10.5px !important; font-weight: 700 !important; color: ${T.uiText} !important; cursor: pointer !important; width: 100% !important; box-sizing: border-box !important; }
      .grim-cp-dot { width: 18px !important; height: 18px !important; flex: 0 0 18px !important; border-radius: 50% !important; border: 1.5px solid rgba(255,255,255,0.45) !important; }

      /* 9. TOPBAR CAST & QUICK HUB */
      .grim-top-cast { display: inline-flex !important; align-items: center !important; gap: 7px !important; max-width: min(172px, 42vw) !important; min-width: 0 !important; margin-right: 4px !important; vertical-align: middle !important; pointer-events: none !important; }
      .grim-top-av { width: 26px !important; height: 26px !important; flex: 0 0 26px !important; border-radius: ${T.topAvRad || '50%'} !important; background-color: ${P.bgPanel} !important; background-size: cover !important; background-position: center !important; border: 2px solid ${P.pri} !important; }
      .grim-top-name { font-family: var(--font-display) !important; font-size: 13.5px !important; font-weight: 700 !important; color: ${P.boldCol} !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; line-height: 1.2 !important; }
      .grim-top-cast.is-av-only { max-width: none !important; margin-right: 8px !important; }
      .grim-top-cast.is-av-only .grim-top-name { display: none !important; }
      [data-grim-pg-hidden="1"] { display: none !important; }

      #grim-hub-menu {
        position: fixed !important; left: 50% !important; top: 50% !important; right: auto !important; bottom: auto !important;
        transform: translate(-50%, -50%) !important; z-index: 2147483642 !important;
        width: ${T.hubW || 'min(308px, calc(100vw - 24px))'} !important; max-height: min(86dvh, 540px) !important; box-sizing: border-box !important;
        background: ${T.uiBg} !important; border: ${T.uiBdr} !important; ${T.uiOutline ? `outline: ${T.uiOutline} !important;` : ''}
        border-radius: ${T.uiRad} !important; padding: 7px !important;
        box-shadow: ${T.uiShadow} !important; color: ${T.uiText} !important; font-family: var(--font-ui) !important;
        display: none !important; flex-direction: column !important;
      }
      #grim-hub-menu.is-open { display: flex !important; }
      .grim-hub-page { display: flex !important; flex-direction: column !important; gap: 5px !important; }
      .grim-hub-head {
        display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 4px !important;
        padding: 4px 7px !important; background: ${T.uiHeadBg} !important; border: ${T.uiHeadBdr} !important;
        border-radius: ${T.uiHeadRad} !important; ${T.uiHeadShadow ? `box-shadow: ${T.uiHeadShadow} !important;` : ''} color: ${T.uiHeadText} !important;
      }
      .grim-hub-brand { display: inline-flex !important; align-items: center !important; gap: 4px !important; min-width: 0 !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; font-family: ${T.uiHeadFont || 'var(--font-code)'} !important; font-size: 10.5px !important; font-weight: 900 !important; color: ${T.uiHeadText} !important; }
      .grim-hub-grid { display: grid !important; grid-template-columns: repeat(4, minmax(0, 1fr)) !important; gap: 4px !important; }
      .grim-hub-tile {
        display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important;
        gap: 2.5px !important; padding: 5px 2px 4px 2px !important;
        background: ${T.hubTileBg} !important; color: ${T.uiText} !important;
        border: ${T.hubTileBdr} !important; border-radius: ${T.hubTileRad} !important;
        box-shadow: ${T.hubTileShadow} !important; cursor: pointer !important; transition: transform 0.08s ease !important;
      }
      .grim-hub-tile:hover { background: ${T.hubTileHoverBg} !important; border-color: ${T.hubTileHoverBdr} !important; }
      .grim-hub-tile:active { transform: translateY(1.5px) !important; }
      .grim-hub-ic {
        width: 24px !important; height: 24px !important; border-radius: ${T.hubIcRad} !important;
        display: inline-flex !important; align-items: center !important; justify-content: center !important;
        background: ${T.hubIcBg} !important; border: 1.4px solid ${T.hubIcBdr} !important; color: ${T.hubIcCol} !important;
      }
      .grim-hub-ic svg { width: 13.5px !important; height: 13.5px !important; stroke: currentColor !important; fill: none !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      .grim-hub-tile.is-on { border-color: ${T.hubTileOnBdr} !important; background: ${T.hubTileOnBg} !important; }
      .grim-hub-tile.is-on .grim-hub-ic { background: ${T.hubIcOnBg} !important; color: ${T.hubIcOnCol} !important; border-color: ${T.hubTileOnBdr} !important; }
      .grim-hub-tile.is-on .grim-hub-lbl { color: ${T.hubTileOnText} !important; }
      .grim-hub-tile.is-pip-on .grim-hub-ic { background: #16A34A !important; color: #FFFFFF !important; border-color: #86EFAC !important; }
      .grim-hub-lbl { font-family: var(--font-ui) !important; font-size: 9px !important; font-weight: 800 !important; color: ${T.uiText} !important; text-align: center !important; line-height: 1.15 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; max-width: 100% !important; }
      .grim-hub-foot {
        display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important;
        padding: 3px 7px !important; background: ${T.hubFootBg} !important; border: 1.2px solid ${T.uiLine} !important; border-radius: ${T.uiBtnRad} !important;
        font-family: var(--font-code) !important; font-size: 8.8px !important; font-weight: 800 !important; color: ${T.uiMuted} !important;
      }
      .grim-hub-nav { display: inline-flex !important; align-items: center !important; gap: 3px !important; flex: none !important; }
      .grim-hub-pill {
        display: inline-flex !important; align-items: center !important; gap: 2px !important;
        padding: 2px 6px !important; border-radius: ${T.uiBtnRad} !important;
        background: ${T.hubNavPillBg} !important; border: 1.3px solid ${T.hubNavPillBdr} !important; color: ${T.hubNavPillText} !important;
        font-family: var(--font-code) !important; font-size: 8.8px !important; font-weight: 900 !important; cursor: pointer !important;
      }
      .grim-hub-pill:hover { background: ${T.uiBtnOnBg} !important; color: ${T.uiBtnOnText} !important; }

      /* 10. ANTI-LAG, HIDE THOUGHT, ZEN MODE, FULLSCREEN, FX & INTRO */
      #grim-antilag-bar {
        width: ${T.antilagW || 'calc(100% - 14px)'} !important; max-width: ${T.antilagMaxW || 'none'} !important;
        margin: 10px auto 6px auto !important; padding: 8px 12px !important; box-sizing: border-box !important;
        border-radius: ${T.uiCardRad} !important; border: 1.8px dashed ${T.uiLine} !important;
        background: ${T.uiBg} !important; box-shadow: ${T.uiCardShadow} !important;
        display: flex !important; align-items: center !important; justify-content: space-between !important;
        flex-wrap: wrap !important; gap: 8px !important; color: ${T.uiText} !important;
        font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 800 !important;
      }

      /* Ẩn Thought chạy ngầm — chỉ bật khi ở chế độ Đọc Truyện */
      html[data-grim-zen="1"] ms-thought-chunk, html[data-grim-zen="1"] ms-thinking-chunk,
      html[data-grim-zen="1"] ms-collapsible-thought-chunk, html[data-grim-zen="1"] ms-thought-summary,
      html[data-grim-zen="1"] [data-thought], html[data-grim-zen="1"] [class*="thought-chunk" i],
      html[data-grim-zen="1"] [class*="thinking-chunk" i], html[data-grim-zen="1"] [class*="thoughts-container" i],
      html[data-grim-zen="1"] [class*="thought-container" i], html[data-grim-zen="1"] [class*="thought-panel" i],
      html[data-grim-zen="1"] [class*="thought-wrapper" i], html[data-grim-zen="1"] [class*="model-thought" i],
      html[data-grim-zen="1"] [class*="thinking-block" i], html[data-grim-zen="1"] [data-grim-th="1"],
      html[data-grim-zen="1"] ms-chat-turn.pico-thought-only, html[data-grim-zen="1"] ms-chat-turn.grim-is-thought,
      html[data-grim-zen="1"] ms-chat-turn.y2k-is-thought { display: none !important; }
      html[data-grim-zen="1"] ms-toolbar, html[data-grim-zen="1"] header, html[data-grim-zen="1"] [data-pico-pc="topbar"],
      html[data-grim-zen="1"] .playground-header, html[data-grim-zen="1"] ms-playground-header,
      html[data-grim-zen="1"] ms-navbar, html[data-grim-zen="1"] mat-sidenav, html[data-grim-zen="1"] [data-pico-pc="leftnav"],
      html[data-grim-zen="1"] ms-right-side-panel, html[data-grim-zen="1"] ms-run-settings, html[data-grim-zen="1"] [data-pico-pc="rightpanel"],
      html[data-grim-zen="1"] ms-prompt-box, html[data-grim-zen="1"] ms-prompt-input, html[data-grim-zen="1"] .prompt-box-container,
      html[data-grim-zen="1"] ms-chat-dock, html[data-grim-zen="1"] footer,
      html[data-grim-zen="1"] .grim-turn-foot, html[data-grim-zen="1"] .pico-qa-fab, html[data-grim-zen="1"] .pico-qa-panel,
      html[data-grim-zen="1"] #grim-upd-bar, html[data-grim-zen="1"] .author-label, html[data-grim-zen="1"] .turn-information { display: none !important; }
      html[data-grim-zen="1"][data-grim-zen-nouser="1"] ms-chat-turn.pico-user { display: none !important; }
      #grim-zen-bar {
        display: none !important; position: fixed !important; top: calc(10px + env(safe-area-inset-top, 0px)) !important; right: 12px !important; z-index: 2147483641 !important;
        align-items: center !important; gap: 6px !important;
      }
      html[data-grim-zen="1"] #grim-zen-bar { display: inline-flex !important; }
      .grim-zen-pill {
        padding: 6px 12px !important; background: ${T.uiBg} !important; color: ${T.uiText} !important; ${T.uiBtnStyle}
        font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 800 !important; cursor: pointer !important; opacity: 0.9 !important;
      }
      .grim-zen-pill:hover { opacity: 1 !important; }
      #grim-fs-exit {
        display: none !important; position: fixed !important; top: calc(10px + env(safe-area-inset-top, 0px)) !important; right: 12px !important; z-index: 2147483641 !important;
        align-items: center !important; gap: 4px !important;
      }
      html[data-grim-fs="1"] #grim-fs-exit { display: inline-flex !important; }
      html[data-grim-zen="1"][data-grim-fs="1"] #grim-fs-exit { top: calc(48px + env(safe-area-inset-top, 0px)) !important; }
      #grim-fx-canvas {
        position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
        pointer-events: none !important; z-index: 2147483000 !important; image-rendering: pixelated !important;
        display: ${CFG.fxEnabled ? 'block' : 'none'} !important;
      }
      @keyframes tmFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
      #grim-intro {
        position: fixed !important; inset: 0 !important; z-index: 2147483646 !important;
        display: flex !important; align-items: center !important; justify-content: center !important;
        background-color: ${P.bgMain} !important; background-image: ${T.bg.img} !important; background-size: ${T.bg.size} !important;
        font-family: var(--font-code) !important; transition: opacity 0.38s ease !important;
      }
      #grim-intro.hide { opacity: 0 !important; pointer-events: none !important; }
    `;
  }

  function buildCatMasterCSS(P) {
    const ast = getCatExactFileAssets(P.dark);
    const svg = getCatPixelSVGs(P);
    const bg = getCatEffectiveBg(P, ast);
    const op = clamp(typeof CFG.cat.opacity === 'number' ? CFG.cat.opacity : 0.92, 0.15, 1);
    const isMobView = (window.innerWidth || 0) <= 768;
    const isPx = CFG.cat.artStyle === 'pixel';
    const blurPx = isMobView ? 8 : 12, sideBlurPx = isMobView ? 12 : 16;
    const blurCSS = op > 0.04 && op < 0.96 ? `backdrop-filter: blur(${blurPx}px) saturate(130%) !important; -webkit-backdrop-filter: blur(${blurPx}px) saturate(130%) !important;` : '';
    const cardBg = rgba(P.bgCard, op), panelSolidBg = rgba(P.bgCard, P.dark ? 0.96 : 0.98);
    const studioBg = P.dark
      ? 'linear-gradient(155deg, rgba(28, 25, 52, 0.97) 0%, rgba(20, 22, 44, 0.98) 100%)'
      : 'linear-gradient(155deg, rgba(247, 243, 255, 0.98) 0%, rgba(232, 245, 255, 0.98) 100%)';
    const studioCardBg = P.dark ? 'rgba(38, 35, 70, 0.88)' : 'rgba(255, 255, 255, 0.93)';
    const studioBdr = P.dark ? '#A5B4FC' : '#818CF8', studioOutline = '#1E1B4B';
    const studioText = P.dark ? '#F8FAFC' : '#1E1B4B', studioMuted = P.dark ? '#CBD5E1' : '#475569';
    const studioHeadGrad = 'linear-gradient(90deg, #93C5FD 0%, #C4B5FD 52%, #FBCFE8 100%)';
    const studioBtnOn = 'linear-gradient(180deg, #BAE6FD 0%, #C4B5FD 100%)';
    const studioBtnCSS = `border: 1.8px solid ${studioOutline} !important; border-radius: 10px !important; box-shadow: inset 1.5px 1.5px 0px rgba(255,255,255,0.45), 0 2.5px 0px ${P.dark ? '#090D16' : 'rgba(30,27,75,0.45)'} !important; transition: transform 0.08s ease, box-shadow 0.08s ease !important;`;
    const curAv = getCurrentAvatars();
    const aiBadgeImg = curAv.a ? `url("${curAv.a}")` : svg.aiDefaultAv;
    const userBadgeImg = curAv.u ? `url("${curAv.u}")` : svg.userDefaultAv;
    const histRad = isPx ? '6px' : '16px';
    const histBdr = CFG.cat.bordered ? `2px solid ${P.pri}` : 'none';
    const histSh = CFG.cat.shadowed ? (isPx ? `3px 4px 0px ${P.dark ? '#000000' : rgba(P.pri, 0.4)}` : `0 6px 20px ${P.dark ? 'rgba(0,0,0,0.45)' : rgba(P.pri, 0.22)}`) : 'none';
    const bookPage = P.dark ? 'rgba(15,23,42,0.82)' : '#FFFFFF', bookPageCard = studioCardBg, bookLine = rgba(studioBdr, 0.55);

    const T = {
      bg, blurPx, sideBlurPx, blurCSS, autoscrollPadTop: '28px',
      mdBg: rgba(mixHex(P.bgCard, P.bgUser, 0.45), clamp(typeof CFG.cat.codeOpacity === 'number' ? CFG.cat.codeOpacity : 0.90, 0.15, 1)), mdBd: P.pri,
      chromeGlassBg: rgba(P.bgPanel, clamp(op * 0.48, 0.18, 0.65)), sideGlassBg: rgba(P.bgPanel, clamp(op + 0.12, 0.88, 0.96)),
      sideBdr: P.pri, sideCardBg: rgba(P.bgCard, clamp(op * 0.72, 0.2, 0.88)), sideCardBdr: `1.5px solid ${P.pri}`, sideCardRad: histRad,
      histBg: cardBg, histBdr, histRad, histSh, headTop: '10px', headPadRight: '64px', inlineCodeRad: isPx ? '4px' : '7px',
      uiBg: studioBg, uiCardBg: studioCardBg, uiCardBgImg: `linear-gradient(${rgba(studioBdr, 0.12)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(studioBdr, 0.12)} 1px, transparent 1px)`,
      uiPageBg: bookPage, uiLine: studioBdr, uiText: studioText, uiMuted: studioMuted, uiTitleCol: P.dark ? '#93C5FD' : '#4338CA',
      uiBdr: `2.5px solid ${studioBdr}`, uiOutline: `2px solid ${studioOutline}`, uiRad: '18px', uiCardRad: '14px', uiBtnRad: '10px', uiInputRad: '10px',
      uiShadow: 'inset 2px 2px 0px rgba(255,255,255,0.52), 6px 6px 0px rgba(30,27,75,0.62), 0 18px 44px rgba(0,0,0,0.58)', uiCardShadow: '0 3px 0px rgba(30,27,75,0.32)',
      uiBackdropBg: 'rgba(15, 14, 32, 0.68)', uiCoverPad: '10px',
      uiHeadBg: studioHeadGrad, uiHeadText: '#1E1B4B', uiHeadBdr: `2px solid ${studioOutline}`, uiHeadRad: '11px', uiHeadShadow: 'inset 1.5px 1.5px 0px #FFFFFF',
      uiBtnBg: P.dark ? 'rgba(15,23,42,0.8)' : '#F8FAFC', uiBtnText: studioText, uiBtnStyle: studioBtnCSS,
      uiBtnOnBg: studioBtnOn, uiBtnOnText: '#0F172A', uiBtnOnBdr: studioOutline,
      uiCloseBg: '#FBCFE8', uiCloseText: '#1E1B4B', uiInputBg: P.dark ? 'rgba(15,23,42,0.82)' : '#F8FAFC',
      uiBadgeBg: P.dark ? '#0F172A' : '#E0E7FF', uiBadgeText: P.dark ? '#7DD3FC' : '#312E81', uiBadgeRad: '8px',
      uiSaveBg: studioHeadGrad, uiSaveText: '#1E1B4B', uiSaveExtra: `border: 2px solid ${studioOutline} !important; border-radius: 12px !important; box-shadow: inset 1.5px 1.5px 0px #FFFFFF, 0 3px 0px ${studioOutline} !important;`,
      uiChipRad: '999px', uiChipOnBg: studioBtnOn, uiChipOnText: '#0F172A', uiChipDelCol: '#EC4899',
      qaFabBg: studioHeadGrad, qaFabText: '#1E1B4B', qaBadgeBg: '#EC4899', qaBadgeRad: '999px',
      fabSize: '42px', fabRad: '13px', fabBg: rgba(P.bgCard, 0.88), fabBgImg: `${svg.bookFabSVG}, ${studioHeadGrad}`, fabBgSize: '28px 28px, 100% 100%',
      fabBdr: '2px solid #C4B5FD', fabOutline: `1.8px solid ${studioOutline}`, fabShadow: `inset 1.5px 1.5px 0 rgba(255,255,255,0.6), 0 3px 0 ${studioOutline}, 0 6px 14px rgba(0,0,0,0.35)`,
      hubTileBg: studioCardBg, hubTileRad: '13px', hubTileBdr: `1.8px solid ${studioBdr}`, hubTileShadow: 'inset 1px 1px 0 rgba(255,255,255,0.4), 0 3px 0 rgba(30,27,75,0.35)',
      hubTileHoverBg: rgba('#C4B5FD', 0.25), hubTileHoverBdr: '#EC4899', hubTileOnBg: studioBtnOn, hubTileOnBdr: studioOutline, hubTileOnText: '#0F172A',
      hubIcBg: P.dark ? 'rgba(15,23,42,0.8)' : '#F1F5FF', hubIcBdr: studioBdr, hubIcCol: P.dark ? '#93C5FD' : '#4338CA', hubIcRad: '10px', hubIcOnBg: '#FFFFFF', hubIcOnCol: '#1E1B4B',
      hubFootBg: P.dark ? '#0F172A' : '#E2E8F0', hubNavPillBg: P.dark ? 'rgba(30,27,75,0.75)' : 'rgba(255,255,255,0.85)', hubNavPillText: P.dark ? '#F8FAFC' : '#1E1B4B', hubNavPillBdr: studioOutline,
      annBdr: '#EC4899', progBarBg: studioHeadGrad, dangerCol: '#EC4899', cpOnBdr: '#EC4899'
    };

    const extraCss = `
      ms-chat-turn {
        counter-increment: turn !important; position: relative !important; display: block !important; float: none !important;
        box-sizing: border-box !important; width: calc(100% - 14px) !important; max-width: none !important; min-width: 0 !important;
        margin: ${CFG.cat.showTurnAvatar ? '36px' : '22px'} auto 24px auto !important; margin-inline: auto !important;
        align-self: center !important; justify-self: center !important;
      }
      ms-chat-turn.y2k-is-thought { margin-top: 12px !important; margin-bottom: 12px !important; padding: 34px 14px 12px 14px !important; }
      ms-chat-turn.y2k-is-thought .pico-turn-av, ms-chat-turn.y2k-is-thought::before { display: none !important; }
      ms-chat-turn.y2k-is-thought::after { content: "💭 THOUGHT_BUFFER" !important; top: 6px !important; left: 12px !important; right: auto !important; height: auto !important; transform: none !important; }
      .y2k-th-del-top {
        position: absolute !important; top: 5px !important; right: 10px !important; z-index: 8 !important;
        display: inline-flex !important; align-items: center !important; gap: 3px !important; padding: 2px 9px !important; border-radius: 999px !important;
        background: rgba(220, 38, 38, 0.92) !important; color: #FFFFFF !important; border: 1.5px solid #1E1B4B !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important; cursor: pointer !important; box-shadow: 1.5px 1.5px 0 #090D16 !important;
      }
      .y2k-th-del-top:hover { background: #EF4444 !important; }
      .pico-turn-av {
        display: ${CFG.cat.showTurnAvatar ? 'block' : 'none'} !important;
        position: absolute !important; left: 50% !important; top: -24px !important; transform: translateX(-50%) !important; z-index: 6 !important;
        width: 46px !important; height: 46px !important; border-radius: 50% !important;
        background-color: ${P.bgCard} !important; background-image: ${aiBadgeImg} !important; background-size: cover !important; background-position: center !important;
        border: 2.5px solid ${P.pri} !important; outline: 2px solid ${P.dark ? '#090D16' : '#FFFFFF'} !important;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35) !important; pointer-events: none !important;
      }
      ms-chat-turn.pico-user .pico-turn-av { background-image: ${userBadgeImg} !important; border-color: ${P.sec} !important; }
      .grim-turn-foot { display: none !important; align-items: center !important; justify-content: flex-end !important; margin: 10px 0 4px 0 !important; user-select: none !important; position: relative !important; z-index: 4 !important; }
      ms-chat-turn.grim-turn-active > .grim-turn-foot, ms-chat-turn.grim-turn-editing > .grim-turn-foot { display: flex !important; }
      .grim-turn-foot-box {
        display: inline-flex !important; align-items: center !important; flex-wrap: wrap !important; gap: 5px !important;
        padding: 4px 9px !important; border-radius: ${isPx ? '6px' : '999px'} !important;
        background: ${panelSolidBg} !important; border: 2px solid ${P.pri} !important;
        box-shadow: inset 1px 1px 0 rgba(255,255,255,0.35), 2.5px 2.5px 0 ${P.dark ? '#000000' : rgba('#1E1B4B', 0.32)} !important;
      }
      .grim-foot-btn {
        display: inline-flex !important; align-items: center !important; gap: 3px !important;
        padding: 3px 8px !important; border-radius: ${isPx ? '4px' : '999px'} !important;
        background: ${P.bgPanel} !important; color: ${P.text} !important; border: 1.4px solid ${rgba(P.pri, 0.72)} !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important; line-height: 1.3 !important; cursor: pointer !important; touch-action: manipulation !important;
      }
      .grim-foot-btn:hover, .grim-foot-btn.is-on { background: ${P.pri} !important; color: ${P.headerText} !important; border-color: ${P.acc} !important; }
      .grim-foot-btn.is-del:hover { background: #DC2626 !important; color: #FFFFFF !important; border-color: #FCA5A5 !important; }
      .grim-foot-btn svg { width: 11px !important; height: 11px !important; stroke: currentColor !important; fill: none !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      ms-chat-turn .chat-turn-container, ms-chat-turn .turn-container, ms-chat-turn .turn-content,
      ms-chat-turn .model-prompt-container, ms-chat-turn .user-prompt-container,
      ms-chat-turn .user-chunk, ms-chat-turn ms-text-chunk, ms-chat-turn ms-cmark-node,
      ms-chat-turn [class*="bubble" i], ms-chat-turn [class*="message-bubble" i] {
        background: transparent !important; background-color: transparent !important; border: none !important; border-radius: 0 !important; box-shadow: none !important;
        max-width: 100% !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; margin-left: 0 !important; margin-right: 0 !important; box-sizing: border-box !important;
      }
      ms-chat-turn.pico-user .chat-turn-container, ms-chat-turn.pico-user .turn-container, ms-chat-turn.pico-user .turn-content, ms-chat-turn.pico-user .user-prompt-container {
        justify-content: flex-start !important; align-items: stretch !important; text-align: left !important;
      }
      .grim-turn-no {
        display: ${CFG.showTurnNo ? 'inline-flex' : 'none'} !important; align-items: center !important; justify-content: center !important;
        position: absolute !important; top: -14px !important; right: 14px !important; z-index: 8 !important;
        width: 44px !important; height: 44px !important; border-radius: 50% !important; padding: 3.5px !important; box-sizing: border-box !important;
        background: conic-gradient(from 135deg, ${P.pri}, ${P.sec}, ${P.acc}, #FFFFFF, ${P.pri}) !important;
        border: 1.5px solid ${P.dark ? 'rgba(255,255,255,0.65)' : P.pri} !important;
        box-shadow: 0 3px 10px ${P.dark ? 'rgba(0,0,0,0.55)' : rgba(P.pri, 0.42)} !important; pointer-events: none !important; user-select: none !important;
      }
      .grim-turn-no-in {
        width: 100% !important; height: 100% !important; border-radius: 50% !important;
        background: ${P.dark ? mixHex(P.bgCard, '#090D16', 0.45) : mixHex(P.bgCard, P.pri, 0.14)} !important;
        border: 1px dashed ${rgba(P.acc, 0.7)} !important; box-sizing: border-box !important;
        display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important; gap: 1px !important; color: ${P.acc} !important;
      }
      .grim-turn-no-ic { display: inline-flex !important; align-items: center !important; justify-content: center !important; color: ${P.pri} !important; }
      .grim-turn-no-ic svg { width: 12px !important; height: 12px !important; fill: currentColor !important; stroke: none !important; }
      .grim-turn-no-txt { font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 900 !important; line-height: 1 !important; color: ${P.text} !important; letter-spacing: 0.2px !important; }
      html[data-grim-zen="1"] .grim-turn-no, ms-chat-turn.pico-user > .grim-turn-no, ms-chat-turn.grim-is-thought > .grim-turn-no, ms-chat-turn.y2k-is-thought > .grim-turn-no, ms-chat-turn.pico-thought-only > .grim-turn-no { display: none !important; }
      ${buildCatThemeFrameCSS(P, ast, blurCSS)}
      ${buildCatBoxStyles(P, ast, blurCSS)}
      .cat-prompt-ear { display: none; pointer-events: none !important; user-select: none !important; }
      ms-prompt-box, .prompt-box, section.prompt-input, ms-chat-dock, .bottom-container, .prompt-input-wrapper-container { overflow: visible !important; }
      ms-prompt-box, .prompt-box, section.prompt-input, ms-chat-dock { padding: 0 6px 6px 6px !important; box-sizing: border-box !important; background: transparent !important; border: none !important; outline: none !important; box-shadow: none !important; }
      ms-prompt-input:has(.prompt-box-container), .prompt-input-wrapper:has(.prompt-box-container) { background: transparent !important; border: none !important; outline: none !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; overflow: visible !important; }
      .prompt-box-container > div, .prompt-input-wrapper > div, .prompt-box-container form, .prompt-box-container textarea { background: transparent !important; background-color: transparent !important; }
      .y2k-demo-bubble { position: relative !important; margin-top: 10px !important; padding: 28px 10px 10px 10px !important; background: ${cardBg} !important; ${blurCSS} border: ${CFG.cat.bordered ? `2px solid ${P.pri}` : 'none'} !important; border-radius: ${histRad} !important; box-shadow: ${histSh} !important; color: ${P.text} !important; font-size: 11.5px !important; }
      .y2k-demo-bar { position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 22px !important; background: ${P.pri} !important; color: ${P.headerText} !important; padding: 0 8px !important; border-radius: ${isPx ? '2px 2px 0 0' : '12px 12px 0 0'} !important; display: flex !important; align-items: center !important; justify-content: space-between !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 900 !important; }
      .y2k-demo-codeblk { margin-top: 7px !important; border: ${CFG.cat.bordered ? `1.5px solid ${P.pri}` : 'none'} !important; border-radius: ${isPx ? '4px' : '10px'} !important; background: var(--grim-md-bg) !important; overflow: hidden !important; font-family: var(--font-code) !important; }
      .y2k-demo-codehd { background: linear-gradient(90deg, ${rgba(P.pri, 0.45)}, ${rgba(P.sec, 0.45)}) !important; color: ${P.text} !important; padding: 2px 8px !important; font-size: 9px !important; font-weight: 900 !important; border-bottom: 1px dashed ${P.pri} !important; }
      .y2k-demo-codebd { padding: 5px 8px !important; font-size: 10px !important; color: ${P.text} !important; white-space: pre !important; overflow-x: auto !important; }
    `;
    return { css: buildSharedBaseCSS(P, T) + extraCss, bookPage, bookPageCard, bookLine, panelSolidBg };
  }

  function buildY2kMasterCSS(P) {
    const svg = getY2kPixelSVGs(P);
    const bg = getY2kEffectiveBg(P, svg);
    const op = clamp(typeof CFG.y2k.opacity === 'number' ? CFG.y2k.opacity : 0.85, 0.1, 1);
    const isMobView = (window.innerWidth || 0) <= 768;
    const blurPx = isMobView ? 8 : 12, sideBlurPx = isMobView ? 12 : 16;
    const blurCSS = op > 0.04 && op < 0.96 ? `backdrop-filter: blur(${blurPx}px) saturate(130%) !important; -webkit-backdrop-filter: blur(${blurPx}px) saturate(130%) !important;` : '';
    const cardBg = rgba(P.bgCard, op), userBg = rgba(P.bgUser, op), panelBg = rgba(P.bgPanel, op), panelSolidBg = rgba(P.bgCard, P.dark ? 0.95 : 0.97);
    const rad = CFG.y2k.rounded ? '12px' : '3px';
    const bdrModel = CFG.y2k.bordered ? `2px solid ${P.border}` : 'none';
    const bdrUser = CFG.y2k.bordered ? `2px solid ${P.sec}` : 'none';
    const bevelLight = 'inset 1.5px 1.5px 0px rgba(255, 255, 255, 0.38)';
    const shModel = CFG.y2k.shadowed ? `${bevelLight}, 4px 4px 0px ${P.dark ? '#000000' : rgba('#0F172A', 0.25)}` : bevelLight;
    const shUser = CFG.y2k.shadowed ? `${bevelLight}, 4px 4px 0px ${P.dark ? '#000000' : rgba('#0F172A', 0.22)}` : bevelLight;
    const raisedBtnCSS = `border: 2px solid ${P.border} !important; border-radius: ${CFG.y2k.rounded ? '8px' : '3px'} !important; box-shadow: inset 1.5px 1.5px 0px rgba(255,255,255,0.42), inset -1.5px -1.5px 0px rgba(0,0,0,0.22), 2px 2px 0px ${P.dark ? '#000000' : rgba('#0F172A', 0.32)} !important; transition: transform 0.08s ease, box-shadow 0.08s ease !important;`;
    const turnBgMap = { solid: ['none', 'auto'], lined: [svg.chatLined, '100% 28px'], grid: [svg.chatGrid, '22px 22px'], dots: [svg.chatDots, '18px 18px'] };
    const [turnBgImg, turnBgSize] = turnBgMap[CFG.y2k.chatBgStyle] || turnBgMap.solid;
    const curAv = getCurrentAvatars(), aiBadgeImg = curAv.a ? `url("${curAv.a}")` : svg.aiDefaultAv, userBadgeImg = curAv.u ? `url("${curAv.u}")` : svg.userDefaultAv;
    const curNames = getCurrentNames(), aiNameEsc = (curNames.a || 'SYSTEM.EXE // @ai').replace(/"/g, '\\"'), userNameEsc = (curNames.u || 'USER_01 // @player').replace(/"/g, '\\"');
    const footTxt = (P.th.foot || 'READY // 100%').replace(/"/g, '\\"');
    let rightBadge = '[─][□][✕]', leftPrefixAI = '🖥️ ' + aiNameEsc, leftPrefixUser = '💻 ' + userNameEsc;
    if (CFG.y2k.frameMode === 'flip_phone') { rightBadge = 'Yıll  🔋 100%'; leftPrefixAI = '📱 ' + aiNameEsc; leftPrefixUser = '✉️ ' + userNameEsc; }
    else if (CFG.y2k.frameMode === 'winamp') { rightBadge = '44kHz ◄ ▶ II'; leftPrefixAI = '🎵 ' + aiNameEsc; leftPrefixUser = '🎧 ' + userNameEsc; }
    else if (CFG.y2k.frameMode === 'widget') { rightBadge = '✦ LIVE'; leftPrefixAI = '◈ ' + aiNameEsc; leftPrefixUser = '◇ ' + userNameEsc; }
    else if (CFG.y2k.frameMode === 'console') { rightBadge = 'STAGE_01 ♥♥♥'; leftPrefixAI = '🕹️ ' + aiNameEsc; leftPrefixUser = '🎮 ' + userNameEsc; }
    else if (CFG.y2k.frameMode === 'picochat') { rightBadge = 'ROOM_A ☂'; leftPrefixAI = '📟 ' + aiNameEsc; leftPrefixUser = '✏️ ' + userNameEsc; }
    const bookPage = P.bgCard, bookPageCard = P.bgPanel, bookLine = rgba(P.border, 0.55);

    const T = {
      bg, blurPx, sideBlurPx, blurCSS, autoscrollPadTop: '24px', mdBg: panelBg, mdBd: P.border,
      chromeGlassBg: rgba(P.bgPanel, clamp(op * 0.48, 0.18, 0.65)), sideGlassBg: rgba(P.bgPanel, clamp(op + 0.12, 0.88, 0.96)),
      sideBdr: P.border, sideCardBg: rgba(P.bgCard, clamp(op * 0.65, 0.2, 0.85)), sideCardBdr: `1.5px solid ${P.border}`, sideCardRad: rad,
      histBg: cardBg, histBdr: bdrModel, histRad: rad, histSh: shModel, headTop: '36px', headPadRight: '118px', inlineCodeRad: '4px',
      uiBg: P.bgCard, uiCardBg: P.bgPanel, uiPageBg: P.bgCard, uiLine: P.border, uiText: P.text, uiMuted: P.muted, uiTitleCol: P.boldCol,
      uiBdr: `2.5px solid ${P.border}`, uiRad: rad, uiCardRad: rad, uiBtnRad: '4px', uiInputRad: '4px',
      uiShadow: `${shModel}, 0 20px 50px rgba(0,0,0,0.68)`, uiCardShadow: bevelLight, uiBackdropBg: 'rgba(6, 9, 19, 0.72)', uiCoverPad: '8px',
      uiHeadBg: P.pri, uiHeadText: P.headerText, uiHeadBdr: `2px solid ${P.border}`, uiHeadRad: '2px', uiHeadShadow: bevelLight,
      uiBtnBg: P.bgCard, uiBtnText: P.text, uiBtnStyle: raisedBtnCSS,
      uiBtnOnBg: P.pri, uiBtnOnText: P.headerText, uiBtnOnBdr: P.acc,
      uiCloseBg: P.bgPanel, uiCloseText: P.text, uiInputBg: P.bgCard,
      uiBadgeBg: P.bgCard, uiBadgeText: P.boldCol, uiBadgeRad: '4px',
      uiSaveBg: P.pri, uiSaveText: P.headerText, uiChipRad: '4px', uiChipOnBg: rgba(P.acc, 0.22), uiChipOnText: P.text, uiChipDelCol: P.acc,
      qaFabBg: rgba(P.pri, Math.max(0.55, op)), qaFabText: P.headerText, qaBadgeBg: P.acc, qaBadgeRad: '4px',
      fabSize: '40px', fabRad: CFG.y2k.rounded ? '8px' : '3px', fabBg: cardBg, fabBgImg: svg.bookFabSVG, fabBgSize: '26px 26px',
      fabBdr: `2px solid ${P.border}`, fabShadow: `inset 1.5px 1.5px 0px rgba(255,255,255,0.42), 2px 2px 0px ${P.dark ? '#000000' : rgba('#0F172A', 0.32)}`,
      hubTileBg: P.bgPanel, hubTileRad: rad, hubTileBdr: `1.8px solid ${P.border}`, hubTileShadow: bevelLight,
      hubTileHoverBg: rgba(P.pri, 0.22), hubTileHoverBdr: P.acc, hubTileOnBg: P.pri, hubTileOnBdr: P.acc, hubTileOnText: P.headerText,
      hubIcBg: P.bgCard, hubIcBdr: P.border, hubIcCol: P.boldCol, hubIcRad: '4px', hubIcOnBg: P.bgCard, hubIcOnCol: P.boldCol,
      hubFootBg: P.bgPanel, hubNavPillBg: P.bgPanel, hubNavPillText: P.text, hubNavPillBdr: P.border,
      annBdr: P.acc, progBarBg: P.pri, dangerCol: P.acc, cpOnBdr: P.acc, topAvRad: CFG.y2k.rounded ? '50%' : '5px', avCircleRad: CFG.y2k.rounded ? '50%' : '6px'
    };

    const extraCss = `
      ms-chat-turn {
        counter-increment: turn !important; position: relative !important; display: block !important; float: none !important;
        box-sizing: border-box !important; width: calc(100% - 10px) !important; max-width: none !important; min-width: 0 !important;
        margin: ${CFG.y2k.showTurnAvatar ? '34px' : '16px'} auto 22px auto !important; margin-inline: auto !important;
        padding: 46px 16px 32px 16px !important; background-color: ${cardBg} !important; background-image: ${turnBgImg} !important; background-size: ${turnBgSize} !important;
        ${blurCSS} border: ${bdrModel} !important; border-radius: ${rad} !important; box-shadow: ${shModel} !important;
        align-self: center !important; justify-self: center !important; ${CFG.y2k.frameMode === 'widget' ? `border-left: 5px solid ${P.acc} !important;` : ''}
      }
      ms-chat-turn::before {
        content: "${leftPrefixAI}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important;
        height: 32px !important; padding: 0 12px !important; display: flex !important; align-items: center !important;
        background: ${CFG.y2k.frameMode === 'widget' ? rgba(P.pri, 0.25) : P.pri} !important; border-bottom: 2px solid ${P.border} !important;
        border-radius: ${CFG.y2k.rounded ? '9px 9px 0 0' : '0'} !important; color: ${CFG.y2k.frameMode === 'widget' ? P.boldCol : P.headerText} !important;
        font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 800 !important; box-shadow: ${bevelLight} !important; white-space: nowrap !important; overflow: hidden !important;
      }
      ms-chat-turn::after {
        content: "${rightBadge}" !important; position: absolute !important; top: 7px !important; right: 12px !important;
        font-family: var(--font-code) !important; font-size: 10.5px !important; font-weight: 900 !important;
        color: ${CFG.y2k.frameMode === 'widget' ? P.acc : P.headerText} !important; pointer-events: none !important;
      }
      ms-chat-turn.pico-user { background-color: ${userBg} !important; border: ${bdrUser} !important; box-shadow: ${shUser} !important; width: calc(100% - 10px) !important; max-width: none !important; margin-left: auto !important; margin-right: auto !important; }
      ms-chat-turn.pico-user::before {
        content: "${leftPrefixUser}" !important; background: ${CFG.y2k.frameMode === 'widget' ? rgba(P.sec, 0.25) : P.sec} !important;
        border-bottom-color: ${P.sec} !important; color: ${CFG.y2k.frameMode === 'widget' ? P.text : (getLum(P.sec) > 0.45 ? '#0F172A' : '#FFFFFF')} !important;
      }
      ms-chat-turn .chat-turn-container::after, ms-chat-turn .turn-container::after {
        content: "${footTxt}" !important; position: absolute !important; bottom: 6px !important; left: 16px !important; right: 16px !important;
        text-align: center !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 700 !important; color: ${P.muted} !important;
        pointer-events: none !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
      }
      ms-chat-turn.y2k-is-thought { margin-top: 12px !important; margin-bottom: 12px !important; padding: 36px 14px 12px 14px !important; }
      ms-chat-turn.y2k-is-thought .pico-turn-av, ms-chat-turn.y2k-is-thought .chat-turn-container::after, ms-chat-turn.y2k-is-thought .turn-container::after { display: none !important; }
      ms-chat-turn.y2k-is-thought::before { content: "💭 THOUGHT_BUFFER.LOG" !important; }
      ms-chat-turn.y2k-is-thought::after { content: "" !important; }
      .y2k-th-del-top {
        position: absolute !important; top: 4px !important; right: 8px !important; z-index: 8 !important;
        display: inline-flex !important; align-items: center !important; gap: 3px !important; padding: 2px 8px !important; border-radius: 4px !important;
        background: rgba(220, 38, 38, 0.9) !important; color: #FFFFFF !important; border: 1.5px solid #090D16 !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important; cursor: pointer !important; box-shadow: 1.5px 1.5px 0 #000000 !important;
      }
      .y2k-th-del-top:hover { background: #EF4444 !important; }
      .pico-turn-av {
        display: ${CFG.y2k.showTurnAvatar ? 'block' : 'none'} !important;
        position: absolute !important; left: 50% !important; top: -18px !important; transform: translateX(-50%) !important; z-index: 6 !important;
        width: 46px !important; height: 46px !important; border-radius: ${CFG.y2k.rounded ? '50%' : '8px'} !important;
        background-color: ${P.bgCard} !important; background-image: ${aiBadgeImg} !important; background-size: cover !important; background-position: center !important;
        border: 2.5px solid ${P.pri} !important; outline: 2px solid ${P.dark ? '#090D16' : '#FFFFFF'} !important; box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35) !important; pointer-events: none !important;
      }
      ms-chat-turn.pico-user .pico-turn-av { background-image: ${userBadgeImg} !important; border-color: ${P.sec} !important; }
      .grim-turn-foot { display: none !important; align-items: center !important; justify-content: flex-end !important; margin: 10px 0 4px 0 !important; user-select: none !important; position: relative !important; z-index: 4 !important; }
      ms-chat-turn.grim-turn-active > .grim-turn-foot, ms-chat-turn.grim-turn-editing > .grim-turn-foot { display: flex !important; }
      .grim-turn-foot-box { display: inline-flex !important; align-items: center !important; flex-wrap: wrap !important; gap: 5px !important; padding: 4px 8px !important; border-radius: ${rad} !important; background: ${panelSolidBg} !important; border: 2px solid ${P.border} !important; box-shadow: ${bevelLight}, 2.5px 2.5px 0 ${P.dark ? '#000000' : rgba('#0F172A', 0.35)} !important; }
      .grim-foot-btn { display: inline-flex !important; align-items: center !important; gap: 3px !important; padding: 3px 8px !important; border-radius: 4px !important; background: ${P.bgPanel} !important; color: ${P.text} !important; border: 1.5px solid ${rgba(P.border, 0.7)} !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important; line-height: 1.3 !important; cursor: pointer !important; touch-action: manipulation !important; }
      .grim-foot-btn:hover, .grim-foot-btn.is-on { background: ${P.pri} !important; color: ${P.headerText} !important; border-color: ${P.acc} !important; }
      .grim-foot-btn.is-del:hover { background: #DC2626 !important; color: #FFFFFF !important; border-color: #FCA5A5 !important; }
      .grim-foot-btn svg { width: 11px !important; height: 11px !important; stroke: currentColor !important; fill: none !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      ms-chat-turn .chat-turn-container, ms-chat-turn .turn-container, ms-chat-turn .turn-content,
      ms-chat-turn .model-prompt-container, ms-chat-turn .user-prompt-container,
      ms-chat-turn .user-chunk, ms-chat-turn ms-text-chunk, ms-chat-turn ms-cmark-node,
      ms-chat-turn [class*="bubble" i], ms-chat-turn [class*="message-bubble" i] {
        background: transparent !important; background-color: transparent !important; border: none !important; border-radius: 0 !important; box-shadow: none !important;
        max-width: 100% !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; margin-left: 0 !important; margin-right: 0 !important; box-sizing: border-box !important;
      }
      ms-chat-turn.pico-user .chat-turn-container, ms-chat-turn.pico-user .turn-container, ms-chat-turn.pico-user .turn-content, ms-chat-turn.pico-user .user-prompt-container {
        justify-content: flex-start !important; align-items: stretch !important; text-align: left !important;
      }
      .grim-turn-no {
        display: ${CFG.showTurnNo ? 'inline-flex' : 'none'} !important; align-items: center !important; gap: 6px !important;
        position: absolute !important; top: 37px !important; right: 12px !important; z-index: 6 !important; padding: 3px 4px 3px 7px !important;
        background: linear-gradient(180deg, ${mixHex(P.pri, '#FFFFFF', 0.45)} 0%, ${P.pri} 55%, ${mixHex(P.pri, '#000000', 0.15)} 100%) !important;
        border: 1.8px solid ${P.dark ? '#E2E8F0' : '#0F172A'} !important; border-radius: ${CFG.y2k.rounded ? '7px' : '4px'} !important;
        box-shadow: inset 1px 1px 0 rgba(255,255,255,0.6), 2px 2px 0 ${P.dark ? '#000000' : rgba('#0F172A', 0.35)} !important;
        color: ${P.headerText} !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 900 !important; line-height: 1.1 !important; pointer-events: none !important; user-select: none !important;
      }
      ms-chat-turn.pico-user > .grim-turn-no { background: linear-gradient(180deg, ${mixHex(P.sec, '#FFFFFF', 0.45)} 0%, ${P.sec} 55%, ${mixHex(P.sec, '#000000', 0.15)} 100%) !important; color: ${getLum(P.sec) > 0.45 ? '#0F172A' : '#FFFFFF'} !important; }
      .grim-turn-no-ic { display: inline-flex !important; align-items: center !important; gap: 3px !important; }
      .grim-turn-no-ic svg { width: 13px !important; height: 13px !important; }
      .grim-turn-no-box { padding: 2px 7px !important; background: ${P.dark ? '#0B1120' : '#F8FAFC'} !important; color: ${P.dark ? '#F8FAFC' : '#0F172A'} !important; border: 1.5px solid ${P.dark ? '#94A3B8' : '#1E293B'} !important; box-shadow: inset 1px 1px 0 rgba(0,0,0,0.22) !important; border-radius: 2px !important; font-size: 10px !important; font-weight: 900 !important; letter-spacing: 0.4px !important; }
      html[data-grim-zen="1"] .grim-turn-no, ms-chat-turn.pico-user > .grim-turn-no, ms-chat-turn.grim-is-thought > .grim-turn-no, ms-chat-turn.y2k-is-thought > .grim-turn-no, ms-chat-turn.pico-thought-only > .grim-turn-no { display: none !important; }
      ${buildY2kCodeAndBqCSS(P, svg, blurCSS)}
      ms-prompt-box, .prompt-box, section.prompt-input, ms-chat-dock { padding: 0 6px 6px 6px !important; box-sizing: border-box !important; background: transparent !important; border: none !important; outline: none !important; box-shadow: none !important; }
      ms-prompt-input:has(.prompt-box-container), .prompt-input-wrapper:has(.prompt-box-container) { background: transparent !important; border: none !important; outline: none !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; }
      .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
        position: relative !important; display: block !important; width: 100% !important; max-width: 100% !important;
        margin: 6px auto 4px auto !important; padding: 36px 14px 10px 14px !important; box-sizing: border-box !important;
        background-color: ${cardBg} !important; background-image: ${svg.chatLined} !important; background-position: 0 30px !important; ${blurCSS}
        border: 2px solid ${P.border} !important; border-radius: ${rad} !important; box-shadow: ${shModel} !important; overflow: hidden !important;
      }
      .prompt-box-container::before, ms-prompt-input:not(:has(.prompt-box-container))::before, .prompt-input-wrapper:not(:has(.prompt-box-container))::before {
        content: "TERMINAL // INPUT" !important; position: absolute !important; top: 0 !important; left: 0 !important; height: 26px !important; padding: 0 14px !important;
        display: flex !important; align-items: center !important; background: ${P.pri} !important; color: ${P.headerText} !important;
        font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 900 !important;
        border-right: 2px solid ${P.border} !important; border-bottom: 2px solid ${P.border} !important; border-bottom-right-radius: 7px !important; pointer-events: none !important; z-index: 10 !important;
      }
      .prompt-box-container::after, ms-prompt-input:not(:has(.prompt-box-container))::after, .prompt-input-wrapper:not(:has(.prompt-box-container))::after {
        content: "READY_  │  [ENTER ↵]" !important; position: absolute !important; top: 4px !important; left: 158px !important; right: 12px !important;
        height: 20px !important; display: flex !important; align-items: center !important; color: ${P.muted} !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 700 !important; pointer-events: none !important; z-index: 9 !important;
      }
      ms-prompt-input:has(.prompt-box-container)::before, ms-prompt-input:has(.prompt-box-container)::after,
      .prompt-input-wrapper:has(.prompt-box-container)::before, .prompt-input-wrapper:has(.prompt-box-container)::after { content: none !important; display: none !important; }
      .prompt-box-container > div, .prompt-input-wrapper > div, .prompt-box-container form, .prompt-box-container textarea { background: transparent !important; background-color: transparent !important; }
      button.run-button, ms-run-button button { background: ${P.pri} !important; color: ${P.headerText} !important; ${raisedBtnCSS} font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 900 !important; padding: 5px 10px !important; }
      .y2k-demo-bubble { position: relative !important; margin-top: 12px !important; padding: 28px 10px 10px 10px !important; background: ${cardBg} !important; ${blurCSS} border: 2px solid ${P.pri} !important; border-radius: ${rad} !important; color: ${P.text} !important; font-size: 11.5px !important; }
      .y2k-demo-bar { position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 22px !important; background: ${P.pri} !important; color: ${P.headerText} !important; padding: 0 8px !important; display: flex !important; align-items: center !important; justify-content: space-between !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 900 !important; }
      .y2k-demo-codeblk { margin-top: 7px !important; border: 1.5px solid ${P.border} !important; border-radius: ${rad} !important; background: ${panelBg} !important; overflow: hidden !important; font-family: var(--font-code) !important; }
      .y2k-demo-codehd { background: ${P.pri} !important; color: ${P.headerText} !important; padding: 2px 8px !important; font-size: 9px !important; font-weight: 900 !important; border-bottom: 1.5px solid ${P.border} !important; }
      .y2k-demo-codebd { padding: 5px 8px !important; font-size: 10px !important; color: ${P.text} !important; white-space: pre !important; overflow-x: auto !important; }
    `;
    return { css: buildSharedBaseCSS(P, T) + extraCss, bookPage, bookPageCard, bookLine, panelSolidBg };
  }

  function buildGrimMasterCSS(P) {
    const svg = getPixelSVGs(P);
    const bg = getEffectiveBg(P, svg);
    const op = clamp(typeof CFG.opacity === 'number' ? CFG.opacity : 0.58, 0, 1);
    const isMobView = (window.innerWidth || 0) <= 768;
    const blurPx = isMobView ? 8 : 12, sideBlurPx = isMobView ? 12 : 16;
    const blurCSS = op > 0.04 && op < 0.96 ? `backdrop-filter: blur(${blurPx}px) saturate(130%) !important; -webkit-backdrop-filter: blur(${blurPx}px) saturate(130%) !important;` : '';
    const panelSolidBg = rgba(P.bgCard, P.dark ? 0.94 : 0.96);
    const vnBoxBg = rgba(P.bgCard, clamp(op * 0.85, 0, 0.95));
    const mdBoxBg = rgba(P.bgCard, clamp(op, 0, 0.96));
    const bookLeather = P.dark ? '#2B1F2E' : '#5C3A2E', bookLeatherEdge = P.dark ? '#18101C' : '#3B231A';
    const bookGold = P.dark ? '#E2C275' : '#D9A74A', bookPage = P.dark ? '#171526' : '#FCF7EC', bookPageCard = P.dark ? '#1E1B31' : '#F6EEE0';
    const bookLine = P.dark ? rgba(P.pri, 0.38) : rgba('#8C6A4A', 0.35);
    const ribBase = P.acc, ribLight = mixHex(ribBase, '#FFFDF5', 0.46), ribMid = mixHex(ribBase, '#F4E4C1', 0.14), ribDeep = mixHex(ribBase, '#1F160D', 0.28);
    const ribInkDark = getLum(ribMid) > 0.34, ribText = ribInkDark ? mixHex(ribBase, '#181108', 0.84) : '#FFFDF8';
    const ribTextShadow = ribInkDark ? '0 1px 0 rgba(255, 255, 255, 0.38)' : '0 1px 2px rgba(0, 0, 0, 0.45)';
    const grimBtnCSS = `border: 1.5px solid ${bookLine} !important; border-radius: 7px !important; transition: all 0.14s ease !important;`;

    const T = {
      bg, blurPx, sideBlurPx, blurCSS, autoscrollPadTop: '', mdBg: mdBoxBg, mdBd: P.mdBorder,
      chromeGlassBg: rgba(P.bgPanel, clamp(op * 0.35, 0.12, 0.35)), sideGlassBg: rgba(P.bgPanel, clamp(op + 0.38, 0.88, 0.96)),
      sideBdr: rgba(P.border, 0.38), sideCardBg: rgba(P.bgCard, clamp(op * 0.55, 0.12, 0.72)), sideCardBdr: `1px solid ${rgba(P.border, 0.4)}`, sideCardRad: '12px',
      histBg: rgba(P.bgCard, clamp(op * 0.75, 0.15, 0.88)), histBdr: `1.5px solid ${rgba(P.border, 0.55)}`, histRad: '12px', histSh: '0 4px 16px rgba(0,0,0,0.22)',
      headTop: '10px', headPadRight: '64px', inlineCodeRad: '5px',
      uiBg: panelSolidBg, uiCardBg: bookPageCard, uiPageBg: bookPage, uiLine: bookLine, uiText: P.text, uiMuted: P.muted, uiTitleCol: P.boldCol,
      uiBdr: `1.5px solid ${rgba(P.acc, 0.65)}`, uiRad: '12px', uiCardRad: '10px', uiBtnRad: '7px', uiInputRad: '7px',
      uiShadow: '0 16px 40px rgba(0,0,0,0.55)', uiCardShadow: 'none', uiBackdropBg: 'rgba(6, 7, 16, 0.72)', uiCoverPad: '7px 7px 7px 14px', uiModalW: 'min(460px, 97vw)',
      uiHeadBg: rgba(P.pri, P.dark ? 0.26 : 0.18), uiHeadText: P.boldCol, uiHeadBdr: `none`, uiHeadRad: '0', uiHeadFont: 'var(--font-display)', uiHeadSize: '13px',
      uiBtnBg: bookPage, uiBtnText: P.text, uiBtnStyle: grimBtnCSS,
      uiBtnOnBg: P.pri, uiBtnOnText: P.headerText, uiBtnOnBdr: P.acc,
      uiCloseBg: bookPageCard, uiCloseText: P.text, uiInputBg: bookPage,
      uiBadgeBg: bookPage, uiBadgeText: P.boldCol, uiBadgeRad: '6px',
      uiSaveBg: `linear-gradient(135deg, ${P.pri}, ${P.acc})`, uiSaveText: P.headerText, uiSaveExtra: `border: none !important; border-radius: 9px !important; box-shadow: 0 4px 12px rgba(0,0,0,0.28) !important;`,
      uiChipRad: '999px', uiChipOnBg: rgba(P.acc, 0.22), uiChipOnText: P.text, uiChipDelCol: P.acc,
      qaFabBg: rgba(P.bgCard, clamp(op + 0.22, 0.52, 0.92)), qaFabText: P.acc, qaBadgeBg: P.acc, qaBadgeRad: '999px',
      fabSize: '44px', fabRad: '12px 6px 12px 6px', fabBg: rgba(P.bgCard, 0.88), fabBgImg: svg.bookFabSVG, fabBgSize: '32px 32px',
      fabBdr: `2px solid ${bookGold}`, fabShadow: '0 5px 14px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,255,255,0.2)',
      hubW: 'min(298px, calc(100vw - 24px))', hubTileBg: bookPageCard, hubTileRad: '9px', hubTileBdr: `1.5px solid ${bookLine}`, hubTileShadow: 'none',
      hubTileHoverBg: rgba(P.pri, 0.18), hubTileHoverBdr: P.acc, hubTileOnBg: rgba(P.pri, P.dark ? 0.30 : 0.22), hubTileOnBdr: P.acc, hubTileOnText: P.boldCol,
      hubIcBg: bookPage, hubIcBdr: bookLine, hubIcCol: P.acc, hubIcRad: '8px', hubIcOnBg: P.pri, hubIcOnCol: P.headerText,
      hubFootBg: rgba(P.pri, 0.08), hubNavPillBg: bookPage, hubNavPillText: P.boldCol, hubNavPillBdr: bookLine,
      annBdr: P.acc, progBarBg: `linear-gradient(90deg, ${P.pri}, ${P.acc})`, dangerCol: '#EF4444', cpOnBdr: P.acc,
      antilagW: 'calc(100% - 20px)', antilagMaxW: 'min(840px, calc(100% - 20px))'
    };

    const extraCss = `
      ms-chat-turn, ms-chat-turn.pico-user, ms-chat-turn:hover, ms-chat-turn:focus-within {
        position: relative !important; display: block !important; box-sizing: border-box !important;
        width: calc(100% - 16px) !important; max-width: min(860px, calc(100% - 16px)) !important;
        margin: 2px auto 8px auto !important; padding: 4px 12px 6px 12px !important;
        background: transparent !important; background-color: transparent !important; background-image: none !important;
        backdrop-filter: none !important; -webkit-backdrop-filter: none !important;
        border: none !important; border-top: none !important; border-bottom: none !important; border-radius: 0 !important; box-shadow: none !important;
      }
      ms-chat-turn::before, ms-chat-turn::after, ms-chat-turn .chat-turn-container::before, ms-chat-turn .chat-turn-container::after,
      ms-chat-turn .turn-container::before, ms-chat-turn .turn-container::after { content: none !important; display: none !important; }
      ms-chat-turn > hr, ms-chat-turn > mat-divider, ms-chat-turn .turn-separator, ms-chat-turn .chat-turn-container > hr,
      ms-chat-turn .chat-turn-container > mat-divider, ms-chat-turn .turn-divider, ms-chat-turn .separator-line { display: none !important; height: 0 !important; margin: 0 !important; border: none !important; }
      ms-chat-turn .chat-turn-container, ms-chat-turn .turn-container, ms-chat-turn .user-prompt-container, ms-chat-turn .model-prompt-container {
        padding-top: 2px !important; padding-bottom: 2px !important; margin-top: 0 !important; margin-bottom: 0 !important; border-top: none !important; border-bottom: none !important;
      }
      .grim-turn-foot { display: none !important; align-items: center !important; justify-content: flex-end !important; gap: 4px !important; flex-wrap: wrap !important; margin-top: 6px !important; padding-top: 5px !important; border-top: 1px dashed ${rgba(P.border, 0.22)} !important; user-select: none !important; }
      ms-chat-turn.grim-turn-active > .grim-turn-foot, ms-chat-turn.grim-turn-editing > .grim-turn-foot { display: flex !important; }
      .grim-foot-btn {
        display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 3px !important; padding: 3px 8px !important; border-radius: 6px !important;
        background: ${rgba(P.bgCard, P.dark ? 0.86 : 0.92)} !important; color: ${P.text} !important; border: 1.15px solid ${rgba(P.border, 0.58)} !important;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22) !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 700 !important;
        line-height: 1.35 !important; letter-spacing: 0.2px !important; cursor: pointer !important; touch-action: manipulation !important; transition: all 0.14s ease !important;
      }
      .grim-foot-btn:hover, .grim-foot-btn.is-on { background: ${rgba(P.pri, 0.24)} !important; color: ${P.text} !important; border-color: ${P.acc} !important; }
      .grim-foot-btn.is-del:hover { background: rgba(239, 68, 68, 0.22) !important; color: #FCA5A5 !important; border-color: rgba(239, 68, 68, 0.65) !important; }
      .grim-foot-btn svg { width: 10.5px !important; height: 10.5px !important; stroke: currentColor !important; fill: none !important; stroke-width: 1.9 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      html[data-grim-turbo="1"] ms-chat-turn:hover, html[data-grim-turbo="1"] ms-chat-turn.grim-turn-active, html[data-grim-turbo="1"] ms-chat-turn.grim-turn-editing { content-visibility: visible !important; contain: none !important; }
      .grim-turn-speaker {
        display: ${CFG.showTurnSpeakers ? 'inline-flex' : 'none'} !important; align-items: center !important; gap: 7px !important; margin: 0 0 8px 0 !important;
        padding: 2px 10px 2px 3px !important; border-radius: 20px !important; background: ${rgba(P.bgPanel, 0.55)} !important; border: 1px solid ${rgba(P.acc, 0.45)} !important;
        font-family: var(--font-display) !important; font-size: 11.5px !important; font-weight: 700 !important; color: ${P.acc} !important;
      }
      .grim-turn-av { width: 22px !important; height: 22px !important; flex: 0 0 22px !important; border-radius: 50% !important; background-color: ${P.bgCard} !important; background-size: cover !important; background-position: center !important; border: 1.5px solid ${P.acc} !important; }
      ms-chat-turn .chat-turn-container, ms-chat-turn .turn-container, ms-chat-turn .turn-content, ms-chat-turn .model-prompt-container, ms-chat-turn .user-prompt-container,
      ms-chat-turn .user-chunk, ms-chat-turn ms-text-chunk, ms-chat-turn ms-cmark-node, ms-chat-turn [class*="bubble" i], ms-chat-turn [class*="message-bubble" i],
      ms-chat-turn .user-prompt-container > div:not([data-pico]):not(.actions-container), ms-chat-turn .chat-turn-container.user > div:not([data-pico]):not(.actions-container) {
        background: transparent !important; background-color: transparent !important; border: none !important; border-radius: 0 !important; box-shadow: none !important;
        max-width: 100% !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; margin-left: 0 !important; margin-right: 0 !important; box-sizing: border-box !important;
      }
      ms-chat-turn.pico-user .chat-turn-container, ms-chat-turn.pico-user .turn-container, ms-chat-turn.pico-user .turn-content, ms-chat-turn.pico-user .user-prompt-container {
        justify-content: flex-start !important; align-items: stretch !important; text-align: left !important;
      }
      .grim-turn-no { display: ${CFG.showTurnNo ? 'inline-block' : 'none'} !important; position: absolute !important; top: -4px !important; right: 14px !important; z-index: 25 !important; background: transparent !important; filter: drop-shadow(2.5px 3px 1.2px rgba(0, 0, 0, ${P.dark ? '0.46' : '0.28'})) !important; pointer-events: none !important; user-select: none !important; }
      .grim-turn-no-body {
        position: relative !important; display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: flex-start !important;
        min-width: 44px !important; padding: 8px 9px 17px 9px !important; box-sizing: border-box !important; border-radius: 0 !important;
        clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%) !important; -webkit-clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%) !important;
        background-color: transparent !important;
        background-image: linear-gradient(180deg, rgba(0, 0, 0, 0.16) 0%, rgba(255, 255, 255, 0.22) 8%, rgba(255, 255, 255, 0) 20%, rgba(0, 0, 0, 0) 72%, rgba(0, 0, 0, 0.14) 100%), linear-gradient(142deg, ${rgba(ribLight, 0.72)} 0%, ${rgba(ribMid, 0.70)} 50%, ${rgba(ribDeep, 0.72)} 100%) !important;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42), inset 1px 0 0 rgba(255, 255, 255, 0.18), inset -1px 0 0 rgba(0, 0, 0, 0.14) !important;
        color: ${ribText} !important; line-height: 1.05 !important; text-align: center !important;
      }
      .grim-turn-no-body::before { content: "" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 3px !important; background: linear-gradient(180deg, rgba(0, 0, 0, 0.22) 0%, rgba(255, 255, 255, 0.18) 100%) !important; pointer-events: none !important; }
      .grim-turn-no-num { position: relative !important; z-index: 1 !important; font-family: var(--font-display) !important; font-size: 17px !important; font-weight: 800 !important; letter-spacing: 0.4px !important; display: block !important; color: ${ribText} !important; -webkit-text-fill-color: ${ribText} !important; text-shadow: ${ribTextShadow} !important; }
      .grim-turn-no-sub { position: relative !important; z-index: 1 !important; font-family: var(--font-code) !important; font-size: 7.5px !important; font-weight: 800 !important; letter-spacing: 1px !important; opacity: 0.88 !important; margin-top: 3px !important; display: block !important; text-transform: uppercase !important; color: ${ribText} !important; -webkit-text-fill-color: ${ribText} !important; }
      html[data-grim-zen="1"] .grim-turn-no, ms-chat-turn.pico-user > .grim-turn-no, ms-chat-turn.grim-is-thought > .grim-turn-no, ms-chat-turn.pico-thought-only > .grim-turn-no { display: none !important; }
      ms-chat-turn blockquote, ms-cmark-node blockquote { margin: 12px 0 !important; padding: 12px 14px !important; background: var(--grim-md-bg) !important; border: 1.5px solid ${rgba(P.mdBorder, 0.78)} !important; border-radius: 10px !important; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25) !important; color: ${P.text} !important; }
      ms-chat-turn blockquote::before, ms-chat-turn blockquote::after { content: none !important; display: none !important; }
      ms-code-block, .code-block:not(ms-code-block .code-block) {
        display: block !important; margin: 12px 0 !important; background: var(--grim-md-bg) !important; background-color: var(--grim-md-bg) !important;
        ${blurCSS} border: 1.5px solid var(--grim-md-bd) !important; border-radius: 12px !important; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28) !important;
        overflow: hidden !important; --mat-expansion-container-background-color: transparent !important; --mat-expansion-header-hover-state-layer-color: transparent !important;
      }
      ms-code-block .code-block, ms-code-block mat-expansion-panel, ms-code-block mat-expansion-panel-header, ms-code-block .mat-expansion-panel-body,
      ms-code-block .mat-expansion-panel-content, ms-code-block > *:not(.code-block-header), ms-code-block div:not(.code-block-header),
      ms-code-block pre, ms-code-block code { background: transparent !important; background-color: transparent !important; border: none !important; box-shadow: none !important; }
      ms-code-block mat-expansion-panel-header, ms-code-block .mat-expansion-panel-header, ms-code-block .code-block-header, ms-code-block [class*="header" i] { position: relative !important; top: auto !important; transform: none !important; z-index: 1 !important; height: auto !important; min-height: 32px !important; }
      ms-code-block .code-block-header, .code-block .code-block-header { background: transparent !important; border-bottom: 1px dashed ${rgba(P.mdBorder, 0.4)} !important; padding: 6px 12px !important; }
      ms-code-block .code-block-header::before, .code-block-header::before { content: none !important; display: none !important; }
      ms-code-block *:not(mat-icon):not(.material-symbols-outlined):not(.google-symbols):not([class*="icon"]),
      .code-block *:not(mat-icon):not(.material-symbols-outlined):not(.google-symbols):not([class*="icon"]) { font-family: var(--font-code) !important; }
      ms-prompt-box, .prompt-box, section.prompt-input, ms-chat-dock { padding: 0 6px 6px 6px !important; box-sizing: border-box !important; background: transparent !important; border: none !important; outline: none !important; box-shadow: none !important; }
      ms-prompt-input:has(.prompt-box-container), .prompt-input-wrapper:has(.prompt-box-container) { background: transparent !important; border: none !important; outline: none !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; }
      .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
        position: relative !important; display: block !important; width: 100% !important; max-width: min(860px, 100%) !important;
        margin: ${CFG.castPos === 'prompt' ? '18px' : '6px'} auto 4px auto !important; padding: ${CFG.castPos === 'prompt' ? '28px' : '10px'} 14px 10px 14px !important; box-sizing: border-box !important;
        background: ${vnBoxBg} !important; background-color: ${vnBoxBg} !important; ${blurCSS}
        border: 1.5px solid ${rgba(P.acc, 0.72)} !important; outline: 1px solid ${rgba(P.pri, 0.38)} !important; outline-offset: -5px !important;
        border-radius: 12px !important; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22) !important; overflow: visible !important;
      }
      .prompt-box-container::before, .prompt-box-container::after, .prompt-input-wrapper::before, .prompt-input-wrapper::after, ms-prompt-input::before, ms-prompt-input::after { content: none !important; display: none !important; }
      .prompt-box-container > div:not(.grim-vn-cast), .prompt-input-wrapper > div:not(.grim-vn-cast), .prompt-box-container form, .prompt-box-container textarea { background: transparent !important; background-color: transparent !important; }
      .grim-vn-cast { position: absolute !important; top: -20px !important; left: 14px !important; right: 14px !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important; pointer-events: none !important; z-index: 15 !important; }
      .grim-vn-actor { display: inline-flex !important; align-items: center !important; gap: 7px !important; padding: 3px 10px 3px 4px !important; background: ${rgba(P.bgCard, clamp(op + 0.18, 0.45, 0.92))} !important; ${blurCSS} border: 1.5px solid ${P.acc} !important; border-radius: 8px !important; box-shadow: 0 3px 10px rgba(0,0,0,0.22) !important; max-width: 46% !important; }
      .grim-vn-actor.is-ai { flex-direction: row-reverse !important; padding: 3px 4px 3px 10px !important; border-color: ${P.pri} !important; }
      .grim-vn-portrait { width: 28px !important; height: 28px !important; flex: 0 0 28px !important; border-radius: 6px !important; background-color: ${P.bgPanel} !important; background-size: cover !important; background-position: center !important; border: 1.5px solid ${P.acc} !important; }
      .grim-vn-actor.is-ai .grim-vn-portrait { border-color: ${P.pri} !important; }
      .grim-vn-tag { font-family: var(--font-display) !important; font-size: 11.5px !important; font-weight: 700 !important; color: ${P.text} !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; line-height: 1.2 !important; }
      .grim-vn-tag small { display: block !important; font-family: var(--font-code) !important; font-size: 8px !important; color: ${P.acc} !important; letter-spacing: 0.6px !important; }
      button.run-button, ms-run-button button { background: ${rgba(P.pri, 0.92)} !important; color: ${P.headerText} !important; border: 1.5px solid ${P.acc} !important; border-radius: 8px !important; font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 800 !important; padding: 5px 10px !important; box-shadow: 0 3px 10px rgba(0,0,0,0.25) !important; }
      .grim-book-cover, #grim-hub-menu {
        background: ${bookLeather} !important; border: 3px solid ${bookLeatherEdge} !important;
        border-radius: 10px 6px 6px 10px !important; padding: 7px 7px 7px 14px !important;
        box-shadow: inset 6px 0 0 rgba(0,0,0,0.28), inset 0 0 0 2px ${rgba(bookGold, 0.55)}, 0 20px 50px rgba(0,0,0,0.72) !important;
      }
      .grim-book-cover::before, .grim-book-cover::after, #grim-hub-menu::before, #grim-hub-menu::after {
        content: "" !important; position: absolute !important; left: 2px !important; width: 11px !important; height: 11px !important;
        background: ${bookGold} !important; border: 1.5px solid ${bookLeatherEdge} !important; pointer-events: none !important; z-index: 4 !important;
      }
      .grim-book-cover::before, #grim-hub-menu::before { top: 2px !important; border-radius: 6px 0 4px 0 !important; }
      .grim-book-cover::after, #grim-hub-menu::after { bottom: 2px !important; border-radius: 0 4px 0 6px !important; }
      .grim-book-page, .grim-hub-page {
        background: ${bookPage} !important; background-image: repeating-linear-gradient(to bottom, transparent 0 25px, ${rgba(P.pri, 0.06)} 25px 26px) !important;
        border: 2px solid ${bookLeatherEdge} !important; border-radius: 4px !important; box-shadow: inset 8px 0 12px -8px rgba(0,0,0,0.38) !important;
      }
      #grim-hub-menu { padding: 5px 5px 5px 11px !important; }
      .grim-hub-page { padding: 6px 7px 5px 7px !important; gap: 5px !important; }
      .grim-hub-head { padding: 0 0 4px 0 !important; background: transparent !important; border: none !important; border-bottom: 1.5px dashed ${bookLine} !important; }
      .grim-page-head { border-bottom: 2px solid ${bookLine} !important; }
      .grim-page-body { padding: 9px !important; gap: 9px !important; }
      .grim-page-foot { padding: 7px 9px !important; background: ${rgba(P.pri, 0.08)} !important; }
      .grim-demo-vn { margin-top: 8px !important; padding: 9px 10px !important; background: ${vnBoxBg} !important; ${blurCSS} border: 1.5px solid ${rgba(P.acc, 0.65)} !important; border-radius: 9px !important; font-size: 11px !important; line-height: 1.55 !important; color: ${P.text} !important; }
      .grim-book-stage, .grim-bk-stage { position: relative !important; width: 164px !important; height: 118px !important; margin: 0 auto 14px auto !important; perspective: 620px !important; }
      .grim-bk-base { position: absolute !important; inset: 8px 6px !important; background: #4B237A !important; border: 3px solid #120B1F !important; border-radius: 5px !important; box-shadow: 0 8px 0 rgba(0,0,0,0.45) !important; display: flex !important; }
      .grim-bk-half { flex: 1 !important; margin: 5px 3px !important; background: #F6E6C8 !important; border: 2px solid #2A193D !important; background-image: repeating-linear-gradient(to bottom, transparent 0 11px, rgba(122,92,130,0.28) 11px 13px) !important; }
      .grim-bk-spine { position: absolute !important; top: 8px !important; bottom: 8px !important; left: 50% !important; width: 8px !important; transform: translateX(-50%) !important; background: #D9A74A !important; border-left: 2px solid #120B1F !important; border-right: 2px solid #120B1F !important; z-index: 5 !important; }
      .grim-bk-leaf { position: absolute !important; top: 13px !important; bottom: 13px !important; left: 50% !important; width: 70px !important; transform-origin: left center !important; background: #FFF3DC !important; border: 2px solid #2A193D !important; background-image: repeating-linear-gradient(to bottom, transparent 0 11px, rgba(122,92,130,0.3) 11px 13px) !important; z-index: 6 !important; }
      .grim-bk-leaf.l1 { animation: grimFlipPage 0.75s ease-in-out 0.15s infinite !important; }
      .grim-bk-leaf.l2 { animation: grimFlipPage 0.75s ease-in-out 0.45s infinite !important; }
      .grim-bk-cover-flap { position: absolute !important; top: 8px !important; bottom: 8px !important; left: 50% !important; width: 78px !important; transform-origin: left center !important; background: #5B2C91 !important; border: 3px solid #120B1F !important; border-radius: 0 5px 5px 0 !important; box-shadow: inset 0 0 0 3px #F2B880 !important; animation: grimOpenCover 0.65s cubic-bezier(.25,.9,.3,1) forwards !important; z-index: 8 !important; }
      @keyframes grimOpenCover { 0% { transform: rotateY(0deg); opacity: 1; } 70% { transform: rotateY(-150deg); opacity: 1; } 100% { transform: rotateY(-178deg); opacity: 0; } }
      @keyframes grimFlipPage { 0% { transform: rotateY(0deg); opacity: 0.96; } 50% { transform: rotateY(-95deg); opacity: 1; } 100% { transform: rotateY(-175deg); opacity: 0.25; } }
      @keyframes grimTwinkle { 0%, 100% { opacity: 0.35; transform: scale(0.85); } 50% { opacity: 1; transform: scale(1.2); } }
    `;
    return { css: buildSharedBaseCSS(P, T) + extraCss, bookPage, bookPageCard, bookLine, panelSolidBg };
  }


  function getDreamcoreSVGs(P) {
    const pHex = P.pri.replace('#', '%23');
    const aHex = P.acc.replace('#', '%23');
    const aiDefaultAv = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect width='24' height='24' fill='%23070b18'/%3E%3Cpath d='M3,12 Q12,4 21,12 Q12,20 3,12 Z' fill='%23ffffff' stroke='${pHex}' stroke-width='1.5'/%3E%3Ccircle cx='12' cy='12' r='4' fill='${pHex}'/%3E%3Ccircle cx='12' cy='12' r='1.8' fill='${aHex}'/%3E%3C/svg%3E")`;
    const userDefaultAv = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect width='24' height='24' fill='%230a1022'/%3E%3Crect x='4' y='4' width='16' height='16' fill='none' stroke='${pHex}' stroke-width='2'/%3E%3Cpath d='M12,7 v10 M7,12 h10' stroke='${aHex}' stroke-width='1.8'/%3E%3C/svg%3E")`;
    const fabSVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' shape-rendering='crispEdges'%3E%3Crect x='2' y='2' width='20' height='20' fill='%23080d1c' stroke='${pHex}' stroke-width='2'/%3E%3Cpath d='M4,12 Q12,5 20,12 Q12,19 4,12 Z' fill='%23ffffff'/%3E%3Ccircle cx='12' cy='12' r='3.5' fill='${pHex}'/%3E%3Ccircle cx='12' cy='12' r='1.5' fill='${aHex}'/%3E%3C/svg%3E")`;
    return { aiDefaultAv, userDefaultAv, bookFabSVG: fabSVG };
  }

  function getDreamcoreEffectiveBg(P) {
    const id = P.br.id;
    const dim = clamp(typeof CFG.dreamcore.bgDim === 'number' ? CFG.dreamcore.bgDim : 0.12, 0, 0.85);
    const dimLayer = dim > 0.01 ? `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim})), ` : '';
    if (CUSTOM_BG && CFG.useCustomBg !== false) {
      return { img: `${dimLayer}url("${CUSTOM_BG}")`, size: 'cover', pos: 'center center', rep: 'no-repeat' };
    }
    const pEnc = encodeURIComponent(P.pri), aEnc = encodeURIComponent(P.alert), bEnc = encodeURIComponent(P.border);
    if (id === 'apoc') {
      const op = P.dark ? '0.16' : '0.12';
      const svg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 220 220'%3E%3Cdefs%3E%3Cpattern id='g' width='22' height='22' patternUnits='userSpaceOnUse'%3E%3Cpath d='M22 0H0V22' fill='none' stroke='${pEnc}' stroke-width='0.7' opacity='${op}'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width='220' height='220' fill='url(%23g)'/%3E%3Ccircle cx='164' cy='58' r='34' fill='none' stroke='${pEnc}' stroke-width='0.8' stroke-dasharray='4 4' opacity='0.24'/%3E%3Ccircle cx='164' cy='58' r='16' fill='none' stroke='${aEnc}' stroke-width='0.8' opacity='0.26'/%3E%3Cpath d='M22,170 h18 M31,161 v18' stroke='${aEnc}' stroke-width='1.1' opacity='0.32'/%3E%3Crect x='14' y='20' width='5' height='5' fill='${aEnc}' opacity='0.34'/%3E%3C/svg%3E")`;
      const glow = P.dark
        ? `radial-gradient(circle at 82% 16%, ${rgba(P.pri, 0.22)}, transparent 44%), radial-gradient(circle at 12% 85%, ${rgba(P.alert, 0.14)}, transparent 42%)`
        : `radial-gradient(circle at 82% 16%, ${rgba(P.pri, 0.14)}, transparent 45%)`;
      return { img: `${dimLayer}${svg}, ${glow}`, size: dim > 0.01 ? 'auto, 220px 220px, cover' : '220px 220px, cover', pos: 'center', rep: 'repeat, repeat, no-repeat' };
    }
    if (id === 'lab') {
      const svg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='260' height='260' viewBox='0 0 260 260'%3E%3Cg stroke='${bEnc}' fill='none' opacity='0.15'%3E%3Crect x='24' y='26' width='68' height='50' stroke-width='1'/%3E%3Cline x1='24' y1='38' x2='92' y2='38' stroke-width='0.9'/%3E%3Crect x='20' y='22' width='8' height='8' stroke-width='0.9'/%3E%3Crect x='88' y='72' width='8' height='8' stroke-width='0.9'/%3E%3Cpolyline points='30,196 76,162 128,176 174,124 224,142' stroke-width='1'/%3E%3Ccircle cx='76' cy='162' r='3' fill='${bEnc}'/%3E%3Ccircle cx='174' cy='124' r='3' fill='${aEnc}'/%3E%3Crect x='164' y='34' width='72' height='58' stroke='${pEnc}' stroke-width='1' stroke-dasharray='3 2'/%3E%3C/g%3E%3Ctext x='170' y='52' fill='${pEnc}' font-family='monospace' font-size='9' opacity='0.22'%3E404_DATA%3C/text%3E%3Ctext x='30' y='214' fill='${bEnc}' font-family='monospace' font-size='8' opacity='0.2'%3EFILE_007 // ERR%3C/text%3E%3C/svg%3E")`;
      const dots = `radial-gradient(${rgba(P.border, P.dark ? 0.14 : 0.16)} 1px, transparent 1.2px)`;
      return { img: `${dimLayer}${svg}, ${dots}`, size: dim > 0.01 ? 'auto, 260px 260px, 18px 18px' : '260px 260px, 18px 18px', pos: '0 0', rep: 'repeat' };
    }
    const sky = P.hasCustomBg
      ? `linear-gradient(180deg, ${mixHex(P.bgMain, '#000000', 0.16)} 0%, ${P.bgMain} 48%, ${mixHex(P.bgMain, '#FFFFFF', P.dark ? 0.12 : 0.34)} 100%)`
      : (P.dark
        ? `linear-gradient(180deg, #090E24 0%, #14224A 48%, #1C2754 78%, #12152E 100%)`
        : `linear-gradient(180deg, #4B95DC 0%, #78B9EE 42%, #B5DCFA 78%, #D8EEFF 100%)`);
    const clCol = P.dark ? '%237dd3fc' : '%23ffffff', clOp = P.dark ? '0.13' : '0.72';
    const clouds = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='360' height='240' viewBox='0 0 360 240'%3E%3Cg fill='${clCol}' opacity='${clOp}'%3E%3Cellipse cx='70' cy='68' rx='46' ry='18'/%3E%3Cellipse cx='100' cy='60' rx='34' ry='22'/%3E%3Cellipse cx='44' cy='72' rx='26' ry='14'/%3E%3Cellipse cx='265' cy='148' rx='54' ry='19'/%3E%3Cellipse cx='298' cy='138' rx='36' ry='23'/%3E%3Cellipse cx='232' cy='152' rx='30' ry='15'/%3E%3C/g%3E%3Ccircle cx='182' cy='52' r='22' fill='%23ffffff' opacity='${P.dark ? '0.09' : '0.38'}'/%3E%3C/svg%3E")`;
    const checker = `repeating-conic-gradient(${rgba(P.dark ? '#7DD3FC' : '#1E3A8A', P.dark ? 0.06 : 0.07)} 0% 25%, transparent 0% 50%)`;
    return { img: `${dimLayer}${clouds}, ${checker}, ${sky}`, size: dim > 0.01 ? 'auto, 360px 240px, 34px 34px, cover' : '360px 240px, 34px 34px, cover', pos: 'center top', rep: 'repeat, repeat, no-repeat' };
  }

  function buildDreamcoreMasterCSS(P) {
    const B = P.br;
    const svg = getDreamcoreSVGs(P);
    const bg = getDreamcoreEffectiveBg(P);
    const op = clamp(typeof CFG.dreamcore.opacity === 'number' ? CFG.dreamcore.opacity : 0.86, 0.2, 1);
    const isMobView = (window.innerWidth || 0) <= 768;
    const blurPx = isMobView ? 8 : 12, sideBlurPx = isMobView ? 12 : 16;
    const blurCSS = op > 0.04 && op < 0.96 ? `backdrop-filter: blur(${blurPx}px) saturate(125%) !important; -webkit-backdrop-filter: blur(${blurPx}px) saturate(125%) !important;` : '';
    const cardBg = rgba(P.bgCard, op), userBg = rgba(P.bgUser, op), panelBg = rgba(P.bgPanel, op), panelSolidBg = rgba(P.bgCard, P.dark ? 0.96 : 0.98);
    const asym = !!CFG.dreamcore.asymmetric, gLvl = CFG.dreamcore.glitchLvl || 'mid';
    const glitchAnim = gLvl === 'off' ? 'none' : (gLvl === 'soft' ? 'anomGlitchSoft 7s steps(2, end) infinite' : 'anomGlitchMid 3.6s steps(2, end) infinite');
    const rgbTxtShadow = gLvl === 'off' ? 'none' : (B.id === 'angel'
      ? `-1.5px 0 rgba(255,46,91,0.55), 1.5px 0 rgba(0,224,255,0.65)`
      : `-1.2px 0 ${rgba(P.alert, 0.65)}, 1.2px 0 ${rgba(P.sec, 0.65)}`);
    const padBot = CFG.dreamcore.turnFooter ? '32px' : '18px';
    const curAv = getCurrentAvatars(), aiBadgeImg = curAv.a ? `url("${curAv.a}")` : svg.aiDefaultAv, userBadgeImg = curAv.u ? `url("${curAv.u}")` : svg.userDefaultAv;
    const rad = B.id === 'angel' ? '8px' : '2px';
    const dcBtnCSS = `border: 1.5px solid ${P.border} !important; border-radius: ${rad} !important; box-shadow: 2px 2px 0 ${P.dark ? '#000000' : rgba(P.border, 0.35)} !important; transition: transform 0.08s ease !important;`;
    const bookPage = P.bgCard, bookPageCard = P.bgPanel, bookLine = rgba(P.border, 0.58);

    const T = {
      bg, blurPx, sideBlurPx, blurCSS, autoscrollPadTop: CFG.dreamcore.tickerBar ? (CFG.showTurnNo ? '42px' : '30px') : (CFG.showTurnNo ? '32px' : '18px'),
      mdBg: rgba(P.bgPanel, clamp(op + 0.06, 0.3, 0.95)), mdBd: P.border,
      chromeGlassBg: rgba(P.bgPanel, clamp(op * 0.58, 0.22, 0.78)), sideGlassBg: rgba(P.bgPanel, clamp(op + 0.1, 0.90, 0.97)),
      sideBdr: P.border, sideCardBg: rgba(P.bgCard, clamp(op * 0.72, 0.25, 0.9)), sideCardBdr: `1.5px solid ${P.border}`, sideCardRad: rad,
      histBg: cardBg, histBdr: `1.8px solid ${P.border}`, histRad: rad, histSh: `4px 4px 0 ${rgba(P.pri, 0.45)}`,
      headTop: B.id === 'lab' ? '52px' : '32px', headPadRight: CFG.showTurnNo ? '84px' : '14px', inlineCodeRad: '2px',
      uiBg: P.bgCard, uiCardBg: P.bgPanel, uiPageBg: P.bgCard, uiLine: P.border, uiText: P.text, uiMuted: P.muted, uiTitleCol: P.boldCol,
      uiBdr: `2px solid ${P.pri}`, uiRad: rad, uiCardRad: rad, uiBtnRad: rad, uiInputRad: rad,
      uiShadow: `5px 5px 0 ${P.pri}, 0 18px 44px rgba(0,0,0,0.65)`, uiCardShadow: `2px 2px 0 ${rgba(P.pri, 0.25)}`, uiBackdropBg: 'rgba(5, 7, 15, 0.75)', uiCoverPad: '9px',
      uiHeadBg: P.pri, uiHeadText: P.headerText, uiHeadBdr: `1.5px solid ${P.border}`, uiHeadRad: '1px',
      uiBtnBg: P.bgCard, uiBtnText: P.text, uiBtnStyle: dcBtnCSS,
      uiBtnOnBg: P.pri, uiBtnOnText: P.headerText, uiBtnOnBdr: P.alert,
      uiCloseBg: P.alert, uiCloseText: '#FFFFFF', uiInputBg: P.bgMain,
      uiBadgeBg: P.bgMain, uiBadgeText: P.boldCol, uiBadgeRad: '2px',
      uiSaveBg: P.pri, uiSaveText: P.headerText, uiChipRad: '2px', uiChipOnBg: rgba(P.alert, 0.2), uiChipOnText: P.text, uiChipDelCol: P.alert,
      qaFabBg: P.bgCard, qaFabText: P.pri, qaBadgeBg: P.alert, qaBadgeRad: '2px',
      fabSize: '42px', fabRad: rad, fabBg: P.bgCard, fabBgImg: svg.bookFabSVG, fabBgSize: '30px 30px',
      fabBdr: `2px solid ${P.pri}`, fabShadow: `3px 3px 0 ${P.alert}, 0 6px 16px rgba(0,0,0,0.45)`,
      hubTileBg: P.bgPanel, hubTileRad: rad, hubTileBdr: `1.5px solid ${rgba(P.border, 0.72)}`, hubTileShadow: `2px 2px 0 ${rgba(P.pri, 0.28)}`,
      hubTileHoverBg: rgba(P.pri, 0.2), hubTileHoverBdr: P.alert, hubTileOnBg: P.pri, hubTileOnBdr: P.alert, hubTileOnText: P.headerText,
      hubIcBg: P.bgCard, hubIcBdr: P.border, hubIcCol: P.boldCol, hubIcRad: rad, hubIcOnBg: P.bgCard, hubIcOnCol: P.boldCol,
      hubFootBg: P.bgPanel, hubNavPillBg: P.bgPanel, hubNavPillText: P.text, hubNavPillBdr: P.border,
      annBdr: P.alert, progBarBg: `linear-gradient(90deg, ${P.pri}, ${P.alert})`, dangerCol: P.alert, cpOnBdr: P.alert,
      topAvRad: B.id === 'angel' ? '50%' : '3px', avCircleRad: B.id === 'angel' ? '50%' : '3px'
    };

    let branchSpecific = '';
    if (B.id === 'apoc') {
      const hazardStripe = `repeating-linear-gradient(-45deg, ${rgba(P.alert, 0.82)} 0 6px, ${rgba(P.bgMain, 0.88)} 6px 12px)`;
      branchSpecific = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${cardBg} !important;
          background-image: repeating-linear-gradient(to bottom, ${rgba(P.alert, 0.72)} 0 5px, transparent 5px 11px), ${hazardStripe} !important;
          background-size: 3px 100%, 100% 4px !important; background-position: 8px 0, 0 100% !important; background-repeat: no-repeat, no-repeat !important;
          border: 1.5px solid ${P.pri} !important; border-radius: 1px !important;
          box-shadow: ${asym ? `5px 5px 0 ${P.pri}, -1px -1px 0 ${rgba(P.alert, 0.45)}` : '0 6px 24px rgba(0,0,0,0.45)'} !important;
          padding: 46px 18px ${padBot} 24px !important;
        }
        ms-chat-turn:not(.pico-user)::before {
          content: attr(data-anom-head) !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 28px !important;
          padding: 0 ${CFG.showTurnNo ? '196px' : '132px'} 0 12px !important; display: flex !important; align-items: center !important;
          background: ${P.pri} !important; color: ${P.headerText} !important; border-bottom: 1.5px solid ${P.sec} !important;
          font-family: var(--font-code) !important; font-size: 10.5px !important; font-weight: 700 !important; letter-spacing: 0.4px !important;
          white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; text-shadow: ${rgbTxtShadow} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: attr(data-anom-tag) !important; position: absolute !important; top: ${asym ? '4px' : '5px'} !important; right: ${CFG.showTurnNo ? '78px' : (asym ? '-6px' : '8px')} !important; z-index: 5 !important;
          padding: 2px 8px !important; background: ${P.alert} !important; color: #FFFFFF !important;
          font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 800 !important; letter-spacing: 0.5px !important;
          transform: ${asym ? 'skewX(-8deg) rotate(1deg)' : 'none'} !important; box-shadow: 2px 2px 0 rgba(0,0,0,0.45) !important; animation: ${glitchAnim} !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${userBg} !important; border: 1.5px solid ${rgba(P.sec, 0.72)} !important; border-right: 4px solid ${P.alert} !important;
          border-radius: 1px !important; box-shadow: ${asym ? `-4px 4px 0 ${P.alert}` : '0 4px 18px rgba(0,0,0,0.35)'} !important; padding: 38px 18px ${padBot} 18px !important;
        }
        ms-chat-turn.pico-user::before {
          content: attr(data-anom-head) !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important;
          padding: 0 76px 0 12px !important; display: flex !important; align-items: center !important;
          background: ${rgba(P.pri, P.dark ? 0.25 : 0.14)} !important; color: ${P.sec} !important; border-bottom: 1px dashed ${rgba(P.sec, 0.55)} !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 700 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
        }
        ms-chat-turn.pico-user::after {
          content: attr(data-anom-tag) !important; position: absolute !important; top: 3px !important; right: 8px !important;
          padding: 1px 7px !important; background: ${P.alert} !important; color: #FFFFFF !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 800 !important;
        }
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; margin: 14px 0 !important; padding: 30px 14px 12px 16px !important;
          background: ${rgba(P.bgPanel, 0.88)} !important; border: 1.5px dashed ${rgba(P.alert, 0.75)} !important; border-left: 4px solid ${P.alert} !important; border-radius: 2px !important;
        }
        ms-chat-turn blockquote::before { content: "${B.bqHead}" !important; position: absolute !important; top: 5px !important; left: 12px !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 800 !important; color: ${P.alert} !important; }
        ms-code-block, .code-block:not(ms-code-block .code-block) { border: 1.5px solid ${P.pri} !important; border-radius: 2px !important; background: ${rgba(P.bgPanel, 0.92)} !important; box-shadow: ${asym ? `3px 3px 0 ${P.pri}` : 'none'} !important; }
        ms-code-block .code-block-header, .code-block-header { background: ${P.pri} !important; color: #FFFFFF !important; border-bottom: 1px solid ${P.sec} !important; padding: 4px 10px !important; }
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; background: ${cardBg} !important; border: 1.5px solid ${P.pri} !important; border-radius: 2px !important;
          box-shadow: ${asym ? `4px 4px 0 ${P.pri}` : 'none'} !important; padding: 32px 14px 10px 14px !important; overflow: visible !important;
        }
        .prompt-box-container::before { content: "${B.promptHead}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important; padding: 0 12px !important; display: flex !important; align-items: center !important; background: ${P.pri} !important; color: #FFFFFF !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 700 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
      `;
    } else if (B.id === 'lab') {
      const bdr = P.border, menuStripBg = P.dark ? rgba(P.pri, 0.16) : rgba(P.pri, 0.08);
      branchSpecific = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${cardBg} !important;
          background-image: linear-gradient(to bottom, transparent 28px, ${menuStripBg} 28px 48px, ${rgba(bdr, 0.55)} 48px 49px, transparent 49px) !important;
          border: 2px solid ${bdr} !important; border-radius: 0 !important;
          outline: ${asym ? `1px dashed ${rgba(P.pri, 0.55)}` : 'none'} !important; outline-offset: ${asym ? '4px' : '0'} !important;
          box-shadow: ${asym ? `6px 6px 0 ${P.dark ? P.pri : bdr}, -2px -2px 0 ${rgba(P.alert, 0.45)}` : `4px 4px 0 ${rgba(bdr, 0.4)}`} !important;
          padding: 60px 18px ${padBot} 18px !important;
        }
        ms-chat-turn:not(.pico-user)::before {
          content: attr(data-anom-head) !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 28px !important;
          padding: 0 ${CFG.showTurnNo ? '84px' : '12px'} 0 12px !important; display: flex !important; align-items: center !important;
          background: ${P.pri} !important; color: ${P.headerText} !important; border-bottom: 2px solid ${bdr} !important;
          font-family: var(--font-code) !important; font-size: 10.5px !important; font-weight: 800 !important; letter-spacing: 0.4px !important;
          white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; text-shadow: ${rgbTxtShadow} !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: attr(data-anom-tag) !important; position: absolute !important; top: 30px !important; right: ${asym ? '-8px' : '10px'} !important; z-index: 6 !important;
          padding: 2px 9px !important; background: ${P.alert} !important; color: #FFFFFF !important; border: 1.5px solid ${bdr} !important;
          box-shadow: 3px 3px 0 ${P.dark ? '#000000' : bdr} !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 900 !important;
          transform: ${asym ? 'rotate(-1.2deg)' : 'none'} !important; animation: ${glitchAnim} !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${userBg} !important; border: 2px solid ${bdr} !important; border-left: 6px solid ${P.pri} !important; border-radius: 0 !important;
          padding: 36px 18px ${padBot} 18px !important; box-shadow: ${asym ? `-4px 4px 0 ${P.pri}` : 'none'} !important;
        }
        ms-chat-turn.pico-user::before {
          content: attr(data-anom-head) !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important;
          padding: 0 76px 0 10px !important; display: flex !important; align-items: center !important;
          background: ${menuStripBg} !important; color: ${P.boldCol} !important; border-bottom: 1.5px solid ${bdr} !important;
          font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
        }
        ms-chat-turn.pico-user::after {
          content: attr(data-anom-tag) !important; position: absolute !important; top: 3px !important; right: 8px !important;
          padding: 1px 7px !important; background: ${P.alert} !important; color: #FFFFFF !important; border: 1px solid ${bdr} !important;
          font-family: var(--font-code) !important; font-size: 9px !important; font-weight: 800 !important;
        }
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; margin: 16px 0 !important; padding: 34px 14px 12px 14px !important;
          background: ${rgba(P.bgCard, 0.94)} !important; border: 2px solid ${bdr} !important; box-shadow: 4px 4px 0 ${P.alert} !important;
        }
        ms-chat-turn blockquote::before {
          content: "${B.bqHead}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important;
          padding: 0 10px !important; display: flex !important; align-items: center !important;
          background: ${P.alert} !important; color: #FFFFFF !important; border-bottom: 1.5px solid ${bdr} !important;
          font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 800 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
        }
        ms-code-block, .code-block:not(ms-code-block .code-block) { border: 2px solid ${bdr} !important; border-radius: 0 !important; background: ${rgba(P.bgPanel, 0.94)} !important; box-shadow: 3px 3px 0 ${P.pri} !important; }
        ms-code-block .code-block-header, .code-block-header { background: ${P.pri} !important; border-bottom: 2px solid ${bdr} !important; color: ${P.headerText} !important; padding: 4px 10px !important; }
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; background: ${cardBg} !important; border: 2px solid ${bdr} !important; border-radius: 0 !important;
          box-shadow: ${asym ? `5px 5px 0 ${P.pri}` : 'none'} !important; padding: 32px 14px 10px 14px !important; overflow: visible !important;
        }
        .prompt-box-container::before { content: "${B.promptHead}" !important; position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 24px !important; padding: 0 10px !important; display: flex !important; align-items: center !important; background: ${P.pri} !important; color: ${P.headerText} !important; border-bottom: 2px solid ${bdr} !important; font-family: var(--font-code) !important; font-size: 9.8px !important; font-weight: 800 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
      `;
    } else {
      const chromaSh = gLvl === 'off' ? '0 8px 24px rgba(15,35,80,0.18)' : '-2.5px 0 0 rgba(255,46,91,0.34), 2.5px 0 0 rgba(0,215,255,0.42), 0 8px 26px rgba(15,35,80,0.22)';
      branchSpecific = `
        ms-chat-turn:not(.pico-user) {
          background-color: ${cardBg} !important; border: 1.5px solid ${rgba(P.pri, 0.72)} !important;
          ${asym ? `border-left-width: 3.5px !important; border-bottom-width: 2.5px !important;` : ''}
          border-radius: ${asym ? '2px 16px 4px 14px' : '8px'} !important; box-shadow: ${chromaSh} !important;
          padding: 42px 20px ${padBot} 20px !important; transform: none !important;
        }
        ms-chat-turn:not(.pico-user)::before {
          content: attr(data-anom-head) !important; position: absolute !important; top: 8px !important; left: 14px !important; right: ${CFG.showTurnNo ? '122px' : '56px'} !important;
          font-family: var(--font-display) !important; font-size: 12px !important; font-weight: 700 !important;
          color: ${P.pri} !important; text-decoration: underline !important; text-underline-offset: 3px !important;
          text-shadow: ${rgbTxtShadow} !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
        }
        ms-chat-turn:not(.pico-user)::after {
          content: attr(data-anom-tag) !important; position: absolute !important; top: -10px !important; right: ${CFG.showTurnNo ? '80px' : (asym ? '14px' : '12px')} !important;
          min-width: 28px !important; height: 26px !important; padding: 0 6px !important; display: inline-flex !important; align-items: center !important; justify-content: center !important;
          background: ${P.alert} !important; color: #FFFFFF !important; border-radius: 50% !important; font-family: var(--font-display) !important; font-size: 12.5px !important; font-weight: 900 !important;
          box-shadow: 0 0 14px ${rgba(P.alert, 0.65)} !important; transform: ${asym ? 'rotate(10deg)' : 'none'} !important; animation: ${glitchAnim} !important;
        }
        ms-chat-turn.pico-user {
          background-color: ${userBg} !important; border: 1.5px dashed ${rgba(P.pri, 0.65)} !important;
          ${asym ? `border-right: 3.5px solid ${rgba(P.pri, 0.8)} !important;` : ''}
          border-radius: ${asym ? '14px 2px 14px 4px' : '8px'} !important; box-shadow: ${chromaSh} !important;
          padding: 36px 18px ${padBot} 18px !important; transform: none !important;
        }
        ms-chat-turn.pico-user::before {
          content: attr(data-anom-head) !important; position: absolute !important; top: 8px !important; left: 14px !important; right: 64px !important;
          font-family: var(--font-display) !important; font-size: 11px !important; font-style: italic !important; color: ${P.pri} !important; opacity: 0.9 !important;
          white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
        }
        ms-chat-turn.pico-user::after {
          content: attr(data-anom-tag) !important; position: absolute !important; top: 7px !important; right: 12px !important;
          padding: 1px 8px !important; background: ${rgba(P.sec, P.dark ? 0.25 : 0.28)} !important; border: 1px solid ${P.sec} !important;
          color: ${P.dark ? '#86EFAC' : '#14532D'} !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important;
        }
        ms-chat-turn blockquote, ms-cmark-node blockquote {
          position: relative !important; margin: 14px 0 !important; padding: 28px 16px 14px 16px !important;
          background: ${rgba(P.bgPanel, 0.85)} !important; border: 1.5px solid ${rgba(P.pri, 0.65)} !important;
          box-shadow: -2px 0 0 rgba(255,46,91,0.28), 2px 0 0 rgba(0,210,255,0.34) !important;
        }
        ms-chat-turn blockquote::before { content: "${B.bqHead}" !important; position: absolute !important; top: 6px !important; left: 14px !important; font-family: var(--font-display) !important; font-size: 11px !important; font-weight: 700 !important; color: ${P.alert} !important; text-decoration: underline !important; }
        ms-code-block, .code-block:not(ms-code-block .code-block) { border: 2px solid ${P.dark ? '#38BDF8' : '#1E293B'} !important; border-radius: 6px !important; background: ${P.dark ? 'rgba(9,13,28,0.92)' : 'rgba(18,24,42,0.92)'} !important; box-shadow: 0 4px 16px rgba(0,0,0,0.3) !important; }
        ms-code-block, ms-code-block pre, ms-code-block code, ms-code-block pre *, ms-code-block code * { color: #E2F1FF !important; -webkit-text-fill-color: #E2F1FF !important; }
        ms-code-block .code-block-header, .code-block-header { background: linear-gradient(90deg, ${P.pri}, ${rgba(P.alert, 0.7)}) !important; color: #FFFFFF !important; padding: 4px 10px !important; }
        .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) {
          position: relative !important; background: ${cardBg} !important; border: 1.5px solid ${rgba(P.pri, 0.8)} !important;
          border-radius: ${asym ? '4px 16px 6px 14px' : '10px'} !important; box-shadow: ${chromaSh} !important; padding: 34px 14px 10px 14px !important; overflow: visible !important;
        }
        .prompt-box-container::before { content: "${B.promptHead}" !important; position: absolute !important; top: 7px !important; left: 14px !important; right: 14px !important; font-family: var(--font-display) !important; font-size: 11px !important; font-weight: 700 !important; color: ${P.pri} !important; text-decoration: underline !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; pointer-events: none !important; }
      `;
    }

    const extraCss = `
      #anom-scanlines {
        position: fixed !important; inset: 0 !important; z-index: 2147480000 !important; pointer-events: none !important;
        display: ${CFG.dreamcore.scanlines ? 'block' : 'none'} !important;
        background: repeating-linear-gradient(to bottom, transparent 0 2px, rgba(0,0,0,${P.dark ? '0.15' : '0.05'}) 2px 3px) !important;
      }
      #anom-ticker {
        position: fixed !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 22px !important;
        z-index: 2147482420 !important; display: ${CFG.dreamcore.tickerBar ? 'flex' : 'none'} !important; align-items: center !important;
        overflow: hidden !important; pointer-events: none !important;
        background: ${B.id === 'angel' ? rgba(P.bgPanel, 0.90) : P.pri} !important;
        border-bottom: 1.5px solid ${B.id === 'lab' ? P.border : rgba(P.alert, 0.85)} !important;
        color: ${B.id === 'angel' ? P.pri : P.headerText} !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 700 !important; letter-spacing: 0.5px !important;
      }
      #anom-ticker > span { display: inline-block !important; white-space: nowrap !important; padding-left: 100% !important; animation: anomMarquee 28s linear infinite !important; }
      html[data-grim-zen="1"] #anom-ticker, html[data-grim-paused="1"] #anom-ticker,
      html[data-grim-zen="1"] #anom-scanlines, html[data-grim-paused="1"] #anom-scanlines { display: none !important; }
      ms-toolbar, header, .playground-header, ms-playground-header, [data-pico-pc="topbar"] { margin-top: ${CFG.dreamcore.tickerBar ? '22px' : '0'} !important; }
      html[data-grim-zen="1"] ms-toolbar, html[data-grim-zen="1"] header { margin-top: 0 !important; }
      @keyframes anomMarquee { 0% { transform: translateX(0); } 100% { transform: translateX(-100%); } }
      @keyframes anomGlitchSoft { 0%, 92%, 100% { transform: translate(0, 0); opacity: 1; } 94% { transform: translate(-2px, 0); opacity: 0.86; } 96% { transform: translate(2px, 0); opacity: 0.94; } }
      @keyframes anomGlitchMid { 0%, 84%, 100% { transform: translate(0, 0) skewX(${asym ? '-5deg' : '0deg'}); opacity: 1; } 86% { transform: translate(-3px, 1px) skewX(-11deg); opacity: 0.80; } 88% { transform: translate(3px, -1px) skewX(5deg); opacity: 0.92; } 90% { transform: translate(-1px, 0) skewX(-5deg); opacity: 1; } }

      ms-chat-turn {
        position: relative !important; display: block !important; float: none !important; box-sizing: border-box !important;
        width: calc(100% - 14px) !important; max-width: min(880px, calc(100% - 14px)) !important; min-width: 0 !important;
        margin: ${CFG.showTurnNo || CFG.dreamcore.showTurnAvatar ? '36px' : '22px'} auto 24px auto !important; margin-inline: auto !important;
        ${blurCSS} align-self: center !important; justify-self: center !important;
      }
      ms-chat-turn .chat-turn-container, ms-chat-turn .turn-container, ms-chat-turn .turn-content,
      ms-chat-turn .model-prompt-container, ms-chat-turn .user-prompt-container,
      ms-chat-turn .user-chunk, ms-chat-turn ms-text-chunk, ms-chat-turn ms-cmark-node,
      ms-chat-turn [class*="bubble" i], ms-chat-turn [class*="message-bubble" i] {
        background: transparent !important; background-color: transparent !important; border: none !important; border-radius: 0 !important; box-shadow: none !important;
        max-width: 100% !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; margin-left: 0 !important; margin-right: 0 !important; box-sizing: border-box !important;
      }
      ms-chat-turn.pico-user .chat-turn-container, ms-chat-turn.pico-user .turn-container, ms-chat-turn.pico-user .turn-content, ms-chat-turn.pico-user .user-prompt-container {
        justify-content: flex-start !important; align-items: stretch !important; text-align: left !important;
      }
      .anom-foot-host::after {
        content: attr(data-anom-foot) !important; display: ${CFG.dreamcore.turnFooter ? 'block' : 'none'} !important;
        position: absolute !important; bottom: 6px !important; left: 16px !important; right: 16px !important;
        padding-top: 4px !important; border-top: 1px dashed ${rgba(P.border, 0.36)} !important;
        font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 700 !important;
        color: ${P.muted} !important; letter-spacing: 0.3px !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; pointer-events: none !important;
      }
      ms-chat-turn.y2k-is-thought { margin-top: 12px !important; margin-bottom: 12px !important; padding: 34px 14px 12px 14px !important; transform: none !important; }
      ms-chat-turn.y2k-is-thought .pico-turn-av, ms-chat-turn.y2k-is-thought .anom-foot-host::after { display: none !important; }
      ms-chat-turn.y2k-is-thought::before { content: "💭 THOUGHT_BUFFER // NOT LOGGED" !important; }
      ms-chat-turn.y2k-is-thought::after { content: "" !important; display: none !important; }
      .y2k-th-del-top {
        position: absolute !important; top: 4px !important; right: 8px !important; z-index: 8 !important;
        display: inline-flex !important; align-items: center !important; gap: 3px !important; padding: 2px 8px !important; border-radius: 2px !important;
        background: ${P.alert} !important; color: #FFFFFF !important; border: 1.5px solid #090D16 !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 900 !important; cursor: pointer !important;
      }
      .pico-turn-av {
        display: ${CFG.dreamcore.showTurnAvatar ? 'block' : 'none'} !important;
        position: absolute !important; left: 50% !important; top: -22px !important; transform: translateX(-50%) !important; z-index: 7 !important;
        width: 44px !important; height: 44px !important; border-radius: ${B.id === 'angel' ? '50%' : '3px'} !important;
        background-color: ${P.bgCard} !important; background-image: ${aiBadgeImg} !important; background-size: cover !important; background-position: center !important;
        border: 2px solid ${P.pri} !important; outline: 2px solid ${P.dark ? '#060A14' : '#FFFFFF'} !important; pointer-events: none !important;
      }
      ms-chat-turn.pico-user .pico-turn-av { background-image: ${userBadgeImg} !important; border-color: ${P.alert} !important; }

      /* === BỘ ĐẾM SỐ PHẢN HỒI KIỂU KHUNG NHẬN DIỆN WEIRDCORE ("log?") === */
      .grim-turn-no {
        display: ${CFG.showTurnNo ? 'inline-flex' : 'none'} !important;
        flex-direction: column !important; align-items: stretch !important;
        position: absolute !important; top: -24px !important; right: 10px !important; z-index: 12 !important;
        pointer-events: none !important; user-select: none !important;
        transform: ${asym ? 'rotate(-0.8deg)' : 'none'} !important;
      }
      .anom-log-lbl {
        font-family: Arial, Helvetica, 'Be Vietnam Pro', sans-serif !important;
        font-size: 11.5px !important; font-weight: 600 !important; line-height: 1.05 !important;
        letter-spacing: -0.1px !important; text-align: right !important; padding: 0 1px 1px 4px !important;
        color: ${CFG.dreamcore.customPri ? P.pri : (P.dark ? '#5C92FF' : '#0015FF')} !important;
        text-shadow: ${P.dark ? '0 1px 3px rgba(0,0,0,0.92), 0 0 8px rgba(41,98,255,0.45)' : '0 1px 2px rgba(255,255,255,0.85)'} !important;
      }
      .anom-log-box {
        min-width: 54px !important; padding: 2px 9px !important; box-sizing: border-box !important;
        border: 3.2px solid ${CFG.dreamcore.customPri ? P.pri : (P.dark ? '#2B64FF' : '#0015FF')} !important;
        border-radius: 0 !important;
        background: ${P.dark ? 'rgba(6, 11, 28, 0.58)' : 'rgba(255, 255, 255, 0.28)'} !important;
        backdrop-filter: blur(2px) !important; -webkit-backdrop-filter: blur(2px) !important;
        color: ${CFG.dreamcore.customPri ? P.boldCol : (P.dark ? '#DBEAFE' : '#0015FF')} !important;
        font-family: var(--font-code) !important; font-size: 12.5px !important; font-weight: 800 !important;
        line-height: 1.15 !important; text-align: center !important; letter-spacing: 0.6px !important;
        box-shadow: ${P.dark ? '0 0 10px rgba(43,100,255,0.35)' : 'none'} !important;
      }
      html[data-grim-zen="1"] .grim-turn-no, ms-chat-turn.pico-user > .grim-turn-no, ms-chat-turn.grim-is-thought > .grim-turn-no, ms-chat-turn.y2k-is-thought > .grim-turn-no, ms-chat-turn.pico-thought-only > .grim-turn-no { display: none !important; }

      .grim-turn-foot { display: none !important; align-items: center !important; justify-content: flex-end !important; margin: 10px 0 4px 0 !important; user-select: none !important; position: relative !important; z-index: 4 !important; }
      ms-chat-turn.grim-turn-active > .grim-turn-foot, ms-chat-turn.grim-turn-editing > .grim-turn-foot { display: flex !important; }
      .grim-turn-foot-box { display: inline-flex !important; align-items: center !important; flex-wrap: wrap !important; gap: 5px !important; padding: 4px 8px !important; border-radius: ${rad} !important; background: ${panelSolidBg} !important; border: 1.8px solid ${P.border} !important; box-shadow: 2.5px 2.5px 0 ${P.pri} !important; }
      .grim-foot-btn { display: inline-flex !important; align-items: center !important; gap: 3px !important; padding: 3px 8px !important; border-radius: ${rad} !important; background: ${P.bgPanel} !important; color: ${P.text} !important; border: 1.3px solid ${rgba(P.border, 0.72)} !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important; line-height: 1.3 !important; cursor: pointer !important; }
      .grim-foot-btn:hover, .grim-foot-btn.is-on { background: ${P.pri} !important; color: ${P.headerText} !important; border-color: ${P.alert} !important; }
      .grim-foot-btn.is-del:hover { background: #DC2626 !important; color: #FFFFFF !important; }
      .grim-foot-btn svg { width: 11px !important; height: 11px !important; stroke: currentColor !important; fill: none !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }

      ms-code-block, .code-block:not(ms-code-block .code-block) { display: block !important; margin: 14px 0 !important; overflow: hidden !important; --mat-expansion-container-background-color: transparent !important; }
      ms-code-block .code-block, ms-code-block mat-expansion-panel, ms-code-block mat-expansion-panel-header, ms-code-block .mat-expansion-panel-body, ms-code-block pre, ms-code-block code { background: transparent !important; border: none !important; box-shadow: none !important; }
      ms-code-block .code-block-header::before, .code-block-header::before { content: "${B.codeHead}" !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important; }
      ms-prompt-box, .prompt-box, section.prompt-input, ms-chat-dock { padding: 0 6px 6px 6px !important; box-sizing: border-box !important; background: transparent !important; border: none !important; outline: none !important; box-shadow: none !important; }
      ms-prompt-input:has(.prompt-box-container), .prompt-input-wrapper:has(.prompt-box-container) { background: transparent !important; border: none !important; outline: none !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; }
      .prompt-box-container, ms-prompt-input:not(:has(.prompt-box-container)), .prompt-input-wrapper:not(:has(.prompt-box-container)) { max-width: min(880px, 100%) !important; margin: 8px auto 4px auto !important; ${blurCSS} }
      .prompt-box-container > div, .prompt-input-wrapper > div, .prompt-box-container form, .prompt-box-container textarea { background: transparent !important; background-color: transparent !important; }
      button.run-button, ms-run-button button { background: ${P.pri} !important; color: ${P.headerText} !important; border: 1.5px solid ${P.alert} !important; border-radius: ${rad} !important; font-family: var(--font-code) !important; font-size: 11px !important; font-weight: 800 !important; padding: 5px 10px !important; box-shadow: 2px 2px 0 rgba(0,0,0,0.4) !important; }
      .y2k-demo-bubble { position: relative !important; margin-top: 12px !important; padding: 28px 10px 10px 10px !important; background: ${cardBg} !important; ${blurCSS} border: 2px solid ${P.border} !important; border-radius: ${rad} !important; color: ${P.text} !important; font-size: 11.5px !important; }
      .y2k-demo-bar { position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; height: 22px !important; background: ${P.pri} !important; color: ${P.headerText} !important; padding: 0 8px !important; display: flex !important; align-items: center !important; justify-content: space-between !important; font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 900 !important; }
      ${branchSpecific}
    `;
    return { css: buildSharedBaseCSS(P, T) + extraCss, bookPage, bookPageCard, bookLine, panelSolidBg };
  }

  function syncDreamcoreOverlays() {
    if (CFG.skin !== 'dreamcore' || GRIM_PAUSED) {
      const s = document.getElementById('anom-scanlines'); if (s) s.remove();
      const tk = document.getElementById('anom-ticker'); if (tk) tk.remove();
      return;
    }
    if (!document.getElementById('anom-scanlines')) {
      document.documentElement.append(h('div', { id: 'anom-scanlines', 'data-pico': '1', 'aria-hidden': 'true' }));
    }
    let tk = document.getElementById('anom-ticker');
    if (!tk) {
      tk = h('div', { id: 'anom-ticker', 'data-pico': '1', 'aria-hidden': 'true' }, h('span', {}));
      document.documentElement.append(tk);
    }
    const br = DREAMCORE_BRANCHES[CFG.dreamcore.branch] || DREAMCORE_BRANCHES.lab;
    if (tk.firstChild && tk.firstChild.textContent !== br.ticker) tk.firstChild.textContent = br.ticker;
  }

  function applyDreamcoreBranchFonts(branchId) {
    const br = DREAMCORE_BRANCHES[branchId] || DREAMCORE_BRANCHES.lab;
    if (br.defFont) CFG.bodyFont = br.defFont;
    if (br.defHead) CFG.headFont = br.defHead;
    if (br.defCode) CFG.codeFont = br.defCode;
  }

  function buildMasterCSS() {
    const P = computePalette();
    const pack = getSkin().buildCSS(P);
    const { bookPage, bookPageCard, bookLine, panelSolidBg } = pack;
    const safeUserCss = '';
    return pack.css + `
      /* ==================== v2.5.0 RESPONSIVE PC / MOBILE & UTILITIES CSS ==================== */
      /* 1. Tạm tắt theme an toàn */
      html[data-grim-paused="1"] #grim-bg-layer,
      html[data-grim-paused="1"] #grim-fx-canvas,
      html[data-grim-paused="1"] #grim-read-prog,
      html[data-grim-paused="1"] #grim-fab,
      html[data-grim-paused="1"] #grim-hub-menu,
      html[data-grim-paused="1"] .pico-qa-fab,
      html[data-grim-paused="1"] .pico-qa-panel,
      html[data-grim-paused="1"] #grim-scrubber,
      html[data-grim-paused="1"] #grim-scrub-tip,
      html[data-grim-paused="1"] #grim-tap-act,
      html[data-grim-paused="1"] .grim-turn-head,
      html[data-grim-paused="1"] .grim-turn-foot,
      html[data-grim-paused="1"] #grim-draft-bar,
      html[data-grim-paused="1"] #grim-search-bar,
      html[data-grim-paused="1"] #grim-kao-quick-btn,
      html[data-grim-paused="1"] #grim-top-launch,
      html[data-grim-paused="1"] #grim-nav-launch,
      html[data-grim-paused="1"] #grim-prompt-compact-btn,
      html[data-grim-paused="1"] #grim-resume-pill { display: none !important; }

      /* === GRIMOIRE PERSONAL: NÚT BẬT CỐ ĐỊNH TRÊN THANH TIÊU ĐỀ === */
      html body #grim-top-launch {
        position: relative !important; z-index: 6 !important;
        display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 4px !important;
        width: 34px !important; height: 34px !important; min-width: 34px !important; padding: 0 !important; margin: 0 4px !important; flex: none !important;
        border-radius: 10px !important; border: 1.5px solid ${rgba(P.acc, 0.78)} !important;
        background: ${rgba(P.bgCard, P.dark ? 0.82 : 0.92)} !important; background-color: ${rgba(P.bgCard, P.dark ? 0.82 : 0.92)} !important;
        color: ${P.acc} !important; box-shadow: 0 2px 8px rgba(0,0,0,0.24) !important; cursor: pointer !important;
        opacity: 1 !important; visibility: visible !important; pointer-events: auto !important;
        transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease !important;
        vertical-align: middle !important;
      }
      html body #grim-top-launch:hover { background: ${rgba(P.pri, 0.30)} !important; border-color: ${P.acc} !important; transform: scale(1.05) !important; }
      html body #grim-top-launch svg { width: 17px !important; height: 17px !important; stroke: currentColor !important; fill: none !important; stroke-width: 1.95 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      #grim-top-launch.is-fixed-fallback {
        position: fixed !important; top: 10px !important; right: 12px !important; z-index: 2147483640 !important;
      }

      #grim-prompt-compact-btn, #grim-kao-quick-btn {
        position: relative !important;
        display: inline-flex !important; align-items: center !important; justify-content: center !important;
        width: 30px !important; height: 30px !important; min-width: 30px !important; padding: 0 !important; margin: 0 2px !important; flex: none !important;
        border-radius: 8px !important; border: 1.4px solid ${rgba(P.acc, 0.65)} !important;
        background: ${rgba(P.bgCard, P.dark ? 0.72 : 0.86)} !important; color: ${P.text} !important;
        cursor: pointer !important; touch-action: manipulation !important; transition: all 0.14s ease !important;
      }
      #grim-prompt-compact-btn:hover, #grim-prompt-compact-btn.is-on,
      #grim-kao-quick-btn:hover, #grim-kao-quick-btn.is-on {
        background: ${rgba(P.pri, 0.28)} !important; border-color: ${P.acc} !important; color: ${P.text} !important;
      }
      #grim-prompt-compact-btn svg, #grim-kao-quick-btn svg { width: 15px !important; height: 15px !important; stroke: currentColor !important; fill: none !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      .pico-ib svg { width: 13px !important; height: 13px !important; stroke: currentColor !important; fill: none !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }

      /* === v1.2: THU GỌN Ô NHẬP THÀNH 1 THANH NGANG PILL CAO NGANG NÚT RUN (VẪN NHẬP PROMPT TRỰC TIẾP) === */
      html[data-grim-compact-prompt="1"] .prompt-box-container,
      html[data-grim-compact-prompt="1"] ms-prompt-input:not(:has(.prompt-box-container)),
      html[data-grim-compact-prompt="1"] .prompt-input-wrapper:not(:has(.prompt-box-container)) {
        padding: 4px 6px 4px 8px !important; margin: 4px auto !important; min-height: 44px !important; height: auto !important;
        border-radius: 999px !important; outline: none !important; background-image: none !important;
        display: flex !important; align-items: center !important;
      }
      html[data-grim-compact-prompt="1"] .prompt-box-container::before,
      html[data-grim-compact-prompt="1"] .prompt-box-container::after,
      html[data-grim-compact-prompt="1"] ms-prompt-input::before,
      html[data-grim-compact-prompt="1"] ms-prompt-input::after,
      html[data-grim-compact-prompt="1"] .prompt-input-wrapper::before,
      html[data-grim-compact-prompt="1"] .prompt-input-wrapper::after,
      html[data-grim-compact-prompt="1"] .cat-prompt-ear,
      html[data-grim-compact-prompt="1"] .grim-vn-cast {
        display: none !important; content: none !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-lca="1"] {
        display: flex !important; flex-direction: row !important; align-items: center !important;
        flex-wrap: nowrap !important; gap: 6px !important; width: 100% !important; min-width: 0 !important;
        min-height: 36px !important; padding: 0 !important; margin: 0 !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-unwrap="1"] {
        display: contents !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-add="1"] {
        order: -2 !important; flex: 0 0 auto !important; display: inline-flex !important;
        align-items: center !important; justify-content: center !important; margin: 0 !important; padding: 0 !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-ta-branch="1"] {
        order: 0 !important; flex: 1 1 0 !important; min-width: 0 !important; width: 100% !important;
        display: flex !important; align-items: center !important;
        padding: 0 !important; margin: 0 !important; min-height: 34px !important; max-height: 36px !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-ta-chain="1"] {
        display: flex !important; align-items: center !important; flex: 1 1 0 !important;
        width: 100% !important; min-width: 0 !important; min-height: 34px !important; max-height: 36px !important;
        padding: 0 !important; margin: 0 !important; border: none !important; background: transparent !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-ta="1"] {
        display: block !important; visibility: visible !important; opacity: 1 !important; pointer-events: auto !important;
        width: 100% !important; min-width: 0 !important; height: 34px !important; min-height: 34px !important; max-height: 34px !important;
        line-height: 24px !important; padding: 5px 8px !important; margin: 0 !important;
        overflow-x: hidden !important; overflow-y: auto !important; resize: none !important;
        box-sizing: border-box !important; font-size: 14px !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-run-branch="1"] {
        order: 2 !important; flex: 0 0 auto !important; width: auto !important; display: inline-flex !important;
        align-items: center !important; justify-content: flex-end !important; gap: 4px !important;
        padding: 0 !important; margin: 0 !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-run-branch="1"] button.run-button,
      html[data-grim-compact-prompt="1"] [data-grim-p-run-branch="1"] ms-run-button button,
      html[data-grim-compact-prompt="1"] button.run-button,
      html[data-grim-compact-prompt="1"] ms-run-button button {
        height: 34px !important; min-height: 34px !important; padding: 0 12px !important;
        border-radius: 999px !important; margin: 0 !important;
      }
      html[data-grim-compact-prompt="1"] #grim-prompt-compact-btn,
      html[data-grim-compact-prompt="1"] #grim-kao-quick-btn {
        width: 30px !important; height: 30px !important; border-radius: 999px !important; margin: 0 !important;
      }
      html[data-grim-compact-prompt="1"] [data-grim-p-aux="1"] { display: none !important; }
      html[data-grim-zen="1"] #grim-top-launch,
      html[data-grim-zen="1"] #grim-prompt-compact-btn { display: none !important; }
      .grim-hub-brand svg { width: 14px !important; height: 14px !important; flex: none !important; stroke: currentColor !important; fill: none !important; stroke-width: 1.95 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      .grim-hub-pill { position: relative !important; }
      .grim-hub-pill svg { width: 12.5px !important; height: 12.5px !important; flex: none !important; stroke: currentColor !important; fill: none !important; stroke-width: 1.95 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      .grim-hub-pill.is-icon-only { width: 24px !important; height: 22px !important; padding: 0 !important; justify-content: center !important; }
      .grim-hub-pill.has-news::after {
        content: "" !important; position: absolute !important; top: -2px !important; right: -2px !important;
        width: 7px !important; height: 7px !important; border-radius: 50% !important;
        background: #EF4444 !important; border: 1.5px solid ${bookPage} !important;
      }
      .grim-hub-quick-row { display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 4px !important; margin-top: 2px !important; }
      .grim-hub-qbtn {
        display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 4px !important;
        padding: 5px 5px !important; border-radius: 8px !important; border: 1.3px solid ${bookLine} !important;
        background: ${bookPageCard} !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; font-size: 9.2px !important; font-weight: 800 !important;
        cursor: pointer !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
      }
      .grim-hub-qbtn svg { width: 12.5px !important; height: 12.5px !important; flex: none !important; stroke: currentColor !important; fill: none !important; stroke-width: 1.95 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
      .grim-hub-qbtn:hover { border-color: ${P.acc} !important; }
      .grim-hub-qbtn.is-on { background: ${P.pri} !important; color: ${P.headerText} !important; border-color: ${P.acc} !important; }
      .grim-zen-pill svg { width: 14px !important; height: 14px !important; stroke: currentColor !important; fill: none !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; vertical-align: middle !important; }
      #grim-restore-pill {
        position: fixed !important; right: 12px !important; bottom: calc(14px + env(safe-area-inset-bottom, 0px)) !important;
        z-index: 2147483645 !important; padding: 7px 13px !important; border-radius: 999px !important;
        background: #1B172A !important; color: #F4E9C9 !important; border: 1.5px solid #D9A74A !important;
        font: 700 12px/1.2 system-ui, sans-serif !important; cursor: pointer !important;
        box-shadow: 0 8px 22px rgba(0,0,0,0.45) !important; display: none !important;
      }
      html[data-grim-paused="1"] #grim-restore-pill { display: inline-flex !important; align-items: center !important; gap: 6px !important; }

      /* 2. Giảm hiệu ứng & tôn trọng prefers-reduced-motion (vẫn giữ #grim-fx-canvas khi người dùng chủ động bật) */
      html[data-grim-fxmode="reduced"] *, html[data-grim-fxmode="reduced"] *::before, html[data-grim-fxmode="reduced"] *::after {
        backdrop-filter: none !important; -webkit-backdrop-filter: none !important;
      }
      @media (prefers-reduced-motion: reduce) {
        .grim-hub-tile, .grim-foot-btn, #grim-toast, #grim-scrubber, .grim-search-hit { transition: none !important; animation: none !important; }
      }

      /* 3. Smart Keyboard Guard: khi bàn phím ảo mở trên Mobile, ẩn/né toàn bộ nút nổi & toast */
      html[data-grim-kb="1"] #grim-fab,
      html[data-grim-kb="1"] .pico-qa-fab,
      html[data-grim-kb="1"] #grim-scrubber,
      html[data-grim-kb="1"] #grim-resume-pill,
      html[data-grim-kb="1"] #grim-toast {
        opacity: 0 !important; pointer-events: none !important; transform: translateY(18px) !important;
      }
      html[data-grim-kb="1"] #grim-hub-menu.is-open { max-height: 46dvh !important; }
      html[data-grim-kb="1"] .grim-book-shell { max-height: calc(var(--grim-vvh, 60vh) - 12px) !important; }

      /* 3B. v3.2.6: Swipe gọn nhẹ (chỉ hiện khi có >= 2 bản), Kho Link/Gmail & Che mắt nhanh */
      .grim-swipe-bar {
        display: inline-flex !important; align-items: center !important; gap: 3px !important;
        margin: 6px 0 2px 0 !important; padding: 2px 6px !important; border-radius: 999px !important;
        background: ${rgba(P.bgCard, P.dark ? 0.88 : 0.94)} !important;
        border: 1.2px dashed ${rgba(P.acc, 0.72)} !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 800 !important;
        color: ${P.text} !important; user-select: none !important; width: fit-content !important;
      }
      .grim-swipe-btn {
        display: inline-flex !important; align-items: center !important; justify-content: center !important;
        width: 20px !important; height: 20px !important; padding: 0 !important; border-radius: 999px !important;
        border: none !important; background: transparent !important; color: ${P.text} !important;
        font-family: var(--font-code) !important; font-size: 12px !important; font-weight: 900 !important; cursor: pointer !important;
      }
      .grim-swipe-btn:hover:not(:disabled) { background: ${rgba(P.pri, 0.24)} !important; }
      .grim-swipe-btn:disabled { opacity: 0.35 !important; cursor: default !important; }
      .grim-swipe-cnt { padding: 0 4px !important; color: ${P.boldCol} !important; }
      .grim-swipe-apply {
        margin-left: 3px !important; padding: 1px 7px !important; height: 18px !important; border-radius: 999px !important;
        border: 1px solid ${P.acc} !important; background: ${rgba(P.pri, 0.28)} !important; color: ${P.text} !important;
        font-family: var(--font-code) !important; font-size: 9.2px !important; font-weight: 800 !important; cursor: pointer !important;
      }
      .grim-swipe-apply:hover { background: ${P.pri} !important; color: ${P.headerText} !important; }
      ms-chat-turn[data-grim-swapped="1"] .turn-content > :not(.grim-swipe-view):not([data-pico]),
      ms-chat-turn[data-grim-swapped="1"] ms-text-chunk > :not(.grim-swipe-view):not([data-pico]),
      ms-chat-turn[data-grim-swapped="1"] ms-cmark-node[data-grim-swapped-host="1"] > :not(.grim-swipe-view):not([data-pico]) {
        display: none !important;
      }
      .grim-swipe-view {
        display: block !important; width: 100% !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; font-size: var(--pico-fs) !important;
        line-height: var(--pico-lh) !important; letter-spacing: var(--pico-ls) !important;
      }
      .grim-swipe-view p { margin: 0 0 var(--pico-pg) 0 !important; }
      .grim-swipe-view pre {
        padding: 8px 10px !important; border-radius: 8px !important; overflow-x: auto !important;
        background: ${rgba(P.bgPanel, 0.85)} !important; border: 1px solid ${rgba(P.border, 0.5)} !important;
      }
      .grim-lk-tabs { display: flex !important; gap: 4px !important; margin-bottom: 5px !important; }
      .grim-lk-tab {
        flex: 1 !important; padding: 4px 6px !important; border-radius: 7px !important;
        border: 1.3px solid ${bookLine} !important; background: ${bookPage} !important;
        color: ${P.muted} !important; font-family: var(--font-ui) !important; font-size: 10.5px !important; font-weight: 800 !important;
        cursor: pointer !important; text-align: center !important;
      }
      .grim-lk-tab.is-on { background: ${P.pri} !important; color: ${P.headerText} !important; border-color: ${P.acc} !important; }
      .grim-lk-chips { display: flex !important; flex-wrap: nowrap !important; overflow-x: auto !important; gap: 4px !important; padding-bottom: 3px !important; scrollbar-width: none !important; }
      .grim-lk-chips::-webkit-scrollbar { display: none !important; }
      .grim-lk-chip {
        flex: 0 0 auto !important; padding: 2px 8px !important; border-radius: 999px !important;
        border: 1px solid ${bookLine} !important; background: ${bookPageCard} !important; color: ${P.text} !important;
        font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 700 !important; cursor: pointer !important;
      }
      .grim-lk-chip.is-on { background: ${P.pri} !important; color: ${P.headerText} !important; border-color: ${P.acc} !important; }
      .grim-lk-list { display: flex !important; flex-direction: column !important; gap: 5px !important; overflow-y: auto !important; max-height: 29vh !important; padding-right: 2px !important; }
      .grim-lk-card {
        display: flex !important; flex-direction: column !important; gap: 3px !important;
        padding: 6px 8px !important; border-radius: 8px !important;
        border: 1.3px solid ${bookLine} !important; background: ${bookPageCard} !important;
      }
      .grim-lk-row { display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; }
      .grim-lk-main { flex: 1 !important; min-width: 0 !important; text-align: left !important; background: transparent !important; border: none !important; padding: 0 !important; color: ${P.text} !important; cursor: pointer !important; }
      .grim-lk-ttl { display: block !important; font-family: var(--font-ui) !important; font-size: 11.5px !important; font-weight: 800 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
      .grim-lk-meta { display: flex !important; flex-wrap: wrap !important; gap: 5px !important; margin-top: 2px !important; font-family: var(--font-code) !important; font-size: 9.2px !important; color: ${P.muted} !important; }
      .grim-lk-pill { padding: 0 5px !important; border-radius: 4px !important; background: ${rgba(P.pri, 0.2)} !important; color: ${P.boldCol} !important; font-weight: 800 !important; }
      .grim-lk-snip { font-size: 10px !important; color: ${P.muted} !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; opacity: 0.85 !important; }
      .grim-lk-acts { display: flex !important; gap: 3px !important; flex: none !important; }
      #grim-mask-ov {
        position: fixed !important; inset: 0 !important; z-index: 2147483647 !important;
        background: #F8FAFC !important; color: #1E293B !important; font-family: system-ui, -apple-system, sans-serif !important;
        display: none !important; flex-direction: column !important; overflow: hidden !important;
      }
      #grim-mask-ov.is-open { display: flex !important; }
      .grim-mask-bar {
        display: flex !important; align-items: center !important; justify-content: space-between !important;
        padding: 10px 18px !important; background: #FFFFFF !important; border-bottom: 1px solid #E2E8F0 !important;
        font-size: 13px !important; font-weight: 600 !important; color: #334155 !important;
      }
      .grim-mask-body { flex: 1 !important; overflow-y: auto !important; padding: 24px 16px !important; display: flex !important; justify-content: center !important; }
      .grim-mask-paper {
        width: min(760px, 100%) !important; background: #FFFFFF !important; border: 1px solid #E2E8F0 !important;
        border-radius: 6px !important; padding: 32px 36px !important; box-shadow: 0 2px 8px rgba(15,23,42,0.06) !important;
        line-height: 1.75 !important; font-size: 14px !important; color: #1E293B !important; box-sizing: border-box !important;
      }
      .grim-mask-exit {
        padding: 4px 10px !important; border-radius: 5px !important; border: 1px solid #CBD5E1 !important;
        background: #F1F5F9 !important; color: #475569 !important; font-size: 11px !important; cursor: pointer !important;
      }
      #grim-rb-dock {
        position: fixed !important; left: 50% !important; bottom: calc(82px + env(safe-area-inset-bottom, 0px)) !important;
        transform: translateX(-50%) !important; z-index: 2147483410 !important;
        display: flex !important; flex-wrap: wrap !important; align-items: center !important; gap: 6px !important;
        max-width: min(440px, calc(100vw - 20px)) !important; padding: 8px 11px !important; border-radius: 12px !important;
        background: ${panelSolidBg} !important; border: 1.8px solid ${P.acc} !important;
        box-shadow: 0 12px 30px rgba(0,0,0,0.52) !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; font-size: 11.5px !important;
      }
      .grim-del-pv-list {
        display: flex !important; flex-direction: column !important; gap: 5px !important;
        max-height: 28vh !important; overflow-y: auto !important; margin: 6px 0 !important;
      }
      .grim-del-pv-item {
        padding: 6px 8px !important; border-radius: 7px !important; border: 1px solid ${bookLine} !important;
        background: ${bookPageCard} !important; font-size: 11px !important; line-height: 1.42 !important;
      }
      .grim-del-pv-hd {
        display: flex !important; align-items: center !important; gap: 6px !important; margin-bottom: 3px !important;
        font-family: var(--font-code) !important; font-size: 9.5px !important; font-weight: 800 !important; color: ${P.boldCol} !important;
      }
      .grim-del-pv-item.is-th { opacity: 0.72 !important; border-style: dashed !important; }

      /* 4. Dùng 100dvh/100svh + safe-area cho Modal & Bottom Sheet */
      .grim-book-shell {
        width: min(560px, calc(100vw - 16px)) !important;
        max-height: min(90vh, calc(100dvh - 20px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))) !important;
      }
      html[data-grim-layout="pc"] .grim-book-shell { width: min(680px, 92vw) !important; }
      html[data-grim-layout="pc"] .grim-page-body { max-height: min(68vh, 68dvh) !important; }
      html[data-grim-layout="mobile"] .grim-book-shell { width: calc(100vw - 12px) !important; }
      html[data-grim-layout="mobile"] .grim-page-body { max-height: calc(100dvh - 180px - env(safe-area-inset-bottom, 0px)) !important; }

      /* Thanh 6 tab ngang: PC dàn đều 6 cột hiện trọn (không cần cuộn), Mobile cuộn ngang + nút ‹ › */
      .grim-top-tabs-wrap {
        display: flex !important; align-items: center !important; gap: 4px !important;
        padding: 6px 6px !important; border-bottom: 1.5px dashed ${bookLine} !important;
        background: ${rgba(P.pri, P.dark ? 0.14 : 0.08)} !important; flex-shrink: 0 !important;
      }
      .grim-top-tabs {
        flex: 1 1 0 !important; min-width: 0 !important; display: flex !important; align-items: center !important; gap: 4px !important;
        overflow-x: auto !important; scrollbar-width: none !important;
      }
      .grim-top-tabs::-webkit-scrollbar { display: none !important; }
      .grim-tabs-nav {
        flex: 0 0 22px !important; width: 22px !important; height: 28px !important; padding: 0 !important;
        border-radius: 6px !important; border: 1px solid ${bookLine} !important;
        background: ${bookPageCard} !important; color: ${P.text} !important;
        font-family: var(--font-code) !important; font-size: 13px !important; font-weight: 800 !important;
        cursor: pointer !important; display: inline-flex !important; align-items: center !important; justify-content: center !important;
      }
      .grim-top-tab {
        flex: 0 0 auto !important; display: inline-flex !important; align-items: center !important; justify-content: center !important;
        padding: 5px 10px !important; border-radius: 7px !important; min-height: 30px !important;
        border: 1.2px solid ${bookLine} !important; background: ${bookPageCard} !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; font-size: 11px !important; font-weight: 700 !important;
        cursor: pointer !important; white-space: nowrap !important; transition: all 0.14s ease !important;
      }
      html[data-grim-layout="pc"] .grim-top-tabs {
        display: grid !important; grid-template-columns: repeat(6, minmax(0, 1fr)) !important; overflow: visible !important;
      }
      html[data-grim-layout="pc"] .grim-tabs-nav { display: none !important; }
      html[data-grim-layout="pc"] .grim-top-tab { padding: 6px 4px !important; font-size: 11px !important; }
      html[data-grim-layout="mobile"] .grim-top-tab,
      html[data-grim-ctrl="large"] .grim-top-tab { min-height: 34px !important; padding: 5px 11px !important; font-size: 11px !important; }
      .grim-top-tab.active {
        background: ${P.pri} !important; color: ${P.headerText} !important; border-color: ${P.acc} !important;
        box-shadow: 0 2px 8px ${rgba(P.pri, 0.35)} !important;
      }
      html[data-grim-layout="pc"] .grim-pc-2col { display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 9px !important; align-items: start !important; }
      html[data-grim-layout="mobile"] .grim-pc-2col { display: flex !important; flex-direction: column !important; gap: 9px !important; }

      /* 5. Quick Hub (HUD) nhỏ gọn căn giữa màn hình cho cả PC & Mobile */
      html[data-grim-layout="mobile"] #grim-hub-menu {
        left: 50% !important; top: 50% !important; right: auto !important; bottom: auto !important;
        transform: translate(-50%, -50%) !important;
        width: min(312px, calc(100vw - 24px)) !important; max-width: calc(100vw - 24px) !important;
        max-height: min(74dvh, 430px) !important;
      }
      #grim-hub-menu .grim-hub-page { overflow-y: auto !important; }
      .grim-hub-sec-lbl {
        display: flex !important; align-items: center !important; justify-content: space-between !important;
        font-family: var(--font-code) !important; font-size: 8.8px !important; font-weight: 800 !important;
        letter-spacing: 0.05em !important; text-transform: uppercase !important; opacity: 0.78 !important;
        color: ${P.muted} !important; margin-top: 1px !important;
      }
      .grim-hub-pins { display: grid !important; grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 4px !important; }
      html[data-grim-layout="mobile"] .grim-hub-tile { min-height: 44px !important; padding: 5px 2px !important; }
      html[data-grim-ctrl="large"] .grim-hub-tile { min-height: 50px !important; padding: 6px 3px !important; }
      html[data-grim-layout="mobile"] .grim-btn { min-height: 36px !important; }
      html[data-grim-ctrl="large"] .grim-btn { min-height: 42px !important; font-size: 12px !important; }

      /* 6. Quy tắc hiển thị Thanh thao tác phản hồi (luôn chỉ 1 thanh khi sửa & ẩn tuyệt đối khi Zen) */
      html:where([data-grim-layout="pc"][data-grim-turnhover="1"][data-grim-turnpos="top"],
                  [data-grim-layout="pc"][data-grim-turnhover="1"][data-grim-turnpos="both"]) ms-chat-turn:where(:hover, :focus-within) > .grim-turn-head,
      html:where([data-grim-turnhover="0"][data-grim-turnpos="top"],
                  [data-grim-turnhover="0"][data-grim-turnpos="both"]) ms-chat-turn > .grim-turn-head,
      html:where([data-grim-layout="pc"][data-grim-turnhover="1"][data-grim-turnpos="bottom"],
                  [data-grim-layout="pc"][data-grim-turnhover="1"][data-grim-turnpos="both"]) ms-chat-turn:not(.grim-turn-editing):where(:hover, :focus-within) > .grim-turn-foot,
      html:where([data-grim-turnhover="0"][data-grim-turnpos="bottom"],
                  [data-grim-turnhover="0"][data-grim-turnpos="both"]) ms-chat-turn:not(.grim-turn-editing) > .grim-turn-foot {
        display: flex !important;
      }
      html[data-grim-density="minimal"] .grim-foot-btn span { display: none !important; }
      html[data-grim-ctrl="large"] .grim-foot-btn { padding: 4px 9px !important; font-size: 10.5px !important; }
      html[data-grim-ctrl="large"] .grim-head-btn { width: 28px !important; height: 28px !important; }
      html[data-grim-turnpos="tap"] ms-chat-turn:not(.grim-turn-editing) > .grim-turn-head,
      html[data-grim-turnpos="tap"] ms-chat-turn > .grim-turn-foot,
      html[data-grim-turnpos="tap"] ms-chat-turn.grim-turn-editing > .grim-turn-foot,
      html[data-grim-turnpos="tap"] .grim-turn-foot,
      html[data-grim-turnpos="both"] ms-chat-turn.grim-turn-editing > .grim-turn-foot,
      html[data-grim-turnpos="top"] ms-chat-turn > .grim-turn-foot,
      html[data-grim-turnpos="top"] ms-chat-turn.grim-turn-editing > .grim-turn-foot,
      html[data-grim-turnpos="top"] .grim-turn-foot,
      html[data-grim-turnpos="bottom"] ms-chat-turn > .grim-turn-head,
      html[data-grim-turnpos="bottom"] ms-chat-turn.grim-turn-editing > .grim-turn-head,
      html[data-grim-turnpos="bottom"] .grim-turn-head,
      html[data-grim-turnact="0"] #grim-tap-act,
      html[data-grim-turnact="0"] ms-chat-turn > .grim-turn-head,
      html[data-grim-turnact="0"] .grim-turn-head,
      html[data-grim-turnact="0"] ms-chat-turn > .grim-turn-foot,
      html[data-grim-turnact="0"] .grim-turn-foot {
        display: none !important;
      }
      /* Ẩn tuyệt đối toàn bộ thanh thao tác, nút nổi, Kaomoji & nháp khi ở chế độ Đọc Truyện + thêm đệm đầu trang */
      html[data-grim-zen="1"] #grim-tap-act,
      html[data-grim-zen="1"] ms-chat-turn > .grim-turn-head,
      html[data-grim-zen="1"] ms-chat-turn.grim-turn-active > .grim-turn-head,
      html[data-grim-zen="1"] ms-chat-turn:hover > .grim-turn-head,
      html[data-grim-zen="1"] .grim-turn-head,
      html[data-grim-zen="1"] ms-chat-turn > .grim-turn-foot,
      html[data-grim-zen="1"] ms-chat-turn.grim-turn-active > .grim-turn-foot,
      html[data-grim-zen="1"] ms-chat-turn:hover > .grim-turn-foot,
      html[data-grim-zen="1"] .grim-turn-foot,
      html[data-grim-zen="1"] .pico-qa-fab,
      html[data-grim-zen="1"] .pico-qa-panel,
      html[data-grim-zen="1"] #grim-kao-quick-btn,
      html[data-grim-zen="1"] #grim-kao-panel,
      html[data-grim-zen="1"] #grim-draft-bar {
        display: none !important;
      }
      html[data-grim-zen="1"] ms-autoscroll-container > div,
      html[data-grim-zen="1"] ms-chat-session-view {
        padding-top: 46px !important;
      }
      /* Popup Kaomoji độc lập tách riêng khỏi Shortcut */
      #grim-kao-panel {
        position: fixed !important; z-index: 2147482012 !important;
        display: none !important; flex-direction: column !important; gap: 7px !important;
        width: min(368px, calc(100vw - 20px)) !important; max-height: min(64dvh, 470px) !important; padding: 10px !important;
        box-sizing: border-box !important; overflow: hidden !important;
        background: ${panelSolidBg} !important; background-color: ${panelSolidBg} !important;
        backdrop-filter: blur(18px) saturate(145%) !important; -webkit-backdrop-filter: blur(18px) saturate(145%) !important;
        border: 1.8px solid ${P.acc} !important; border-radius: 12px !important; box-shadow: 0 14px 36px rgba(0,0,0,0.52) !important;
      }
      #grim-kao-panel.is-open { display: flex !important; }
      html[data-grim-paused="1"] #grim-kao-panel { display: none !important; }
      .pico-qa-panel { width: min(352px, calc(100vw - 20px)) !important; }

      /* 7. Chế độ Tô màu lời thoại (Always / Zen only / Off) */
      html[data-grim-dlg="off"] ms-chat-turn .pico-quote,
      html[data-grim-dlg="off"] ms-chat-turn .pico-quote *,
      html[data-grim-dlg="zen"][data-grim-zen="0"] ms-chat-turn .pico-quote,
      html[data-grim-dlg="zen"][data-grim-zen="0"] ms-chat-turn .pico-quote * {
        color: inherit !important; -webkit-text-fill-color: inherit !important;
        background: none !important; border: none !important; box-shadow: none !important; padding: 0 !important;
      }

      /* 8. Thanh tiến độ đọc 2px + Bộ đếm từ nhẹ */
      #grim-read-prog {
        position: fixed !important; top: env(safe-area-inset-top, 0px) !important; left: 0 !important; right: 0 !important;
        height: 2.5px !important; z-index: 2147483630 !important; pointer-events: none !important;
        background: transparent !important; display: ${CFG.readingProgress ? 'block' : 'none'} !important;
      }
      #grim-read-prog > i {
        display: block !important; height: 100% !important; width: 0% !important;
        background: linear-gradient(90deg, ${P.pri}, ${P.acc}) !important;
        box-shadow: 0 0 8px ${rgba(P.acc, 0.7)} !important; transition: width 0.14s linear !important;
      }
      .grim-zen-stat {
        padding: 5px 10px !important; border-radius: 999px !important;
        background: ${panelSolidBg} !important; color: ${P.muted} !important;
        border: 1px solid ${rgba(P.border, 0.55)} !important;
        font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 700 !important;
      }

      /* 9. Interactive Live Preview */
      .grim-demo-zone { cursor: pointer !important; border-radius: 4px !important; transition: outline 0.14s, background 0.14s !important; }
      .grim-demo-zone:hover { outline: 1.5px dashed ${P.acc} !important; outline-offset: 2px !important; }
      .grim-pulse-hl { animation: grimPulseHl 1.1s ease !important; }
      @keyframes grimPulseHl { 0%, 100% { box-shadow: none; } 35% { box-shadow: 0 0 0 3px ${P.acc}; } }

      /* 10. Kaomoji nâng cấp: Autocomplete tại con trỏ + Nút nhanh cạnh ô nhập + Sửa thái độ */
      #grim-kao-ac {
        position: fixed !important; z-index: 2147483600 !important; min-width: 210px !important; max-width: min(320px, calc(100vw - 16px)) !important;
        padding: 5px !important; border-radius: 12px !important; background: ${panelSolidBg} !important;
        border: 1.5px solid ${P.acc} !important; box-shadow: 0 12px 30px rgba(0,0,0,0.5) !important;
        display: none !important; flex-direction: column !important; gap: 2px !important;
        font-family: var(--font-ui) !important; color: ${P.text} !important;
      }
      #grim-kao-ac.is-open { display: flex !important; }
      .grim-kao-ac-it {
        display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important;
        padding: 6px 9px !important; border: 0 !important; border-radius: 8px !important; background: transparent !important;
        color: ${P.text} !important; font-size: 13px !important; cursor: pointer !important; text-align: left !important;
      }
      .grim-kao-ac-it.is-on, .grim-kao-ac-it:hover { background: ${rgba(P.pri, 0.28)} !important; color: ${P.boldCol} !important; }
      .grim-kao-ac-it small { font-family: var(--font-code) !important; font-size: 10px !important; opacity: 0.72 !important; }
      .grim-kao-ac-hint { font-size: 9.5px !important; opacity: 0.68 !important; padding: 3px 6px 1px !important; border-top: 1px dashed ${bookLine} !important; text-align: center !important; }
      #grim-kao-quick-btn {
        display: inline-flex !important; align-items: center !important; justify-content: center !important;
        min-width: 34px !important; height: 34px !important; padding: 0 7px !important; margin: 0 4px !important;
        border-radius: 999px !important; border: 1.3px solid ${rgba(P.acc, 0.65)} !important;
        background: ${rgba(P.bgCard, 0.85)} !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; font-size: 13px !important; font-weight: 700 !important;
        cursor: pointer !important; white-space: nowrap !important; flex: 0 0 auto !important;
        transition: transform 0.12s, background 0.14s !important;
      }
      #grim-kao-quick-btn:hover { background: ${rgba(P.pri, 0.25)} !important; border-color: ${P.acc} !important; transform: translateY(-1px) !important; }
      .grim-kao-tone-bar {
        font-size: 10.5px !important; line-height: 1.4 !important; padding: 5px 8px !important; border-radius: 8px !important;
        background: ${rgba(P.pri, 0.14)} !important; border-left: 3px solid ${P.acc} !important; color: ${P.text} !important;
      }
      .grim-kao-item.is-own { border-color: ${P.acc} !important; }
      .grim-kao-item small { display: block !important; font-size: 8.8px !important; opacity: 0.72 !important; margin-top: 2px !important; max-width: 100% !important; overflow: hidden !important; text-overflow: ellipsis !important; }

      /* 11. Draft Recovery Bar & Resume Reading Pill */
      #grim-draft-bar {
        position: fixed !important; left: 50% !important; bottom: calc(88px + env(safe-area-inset-bottom, 0px)) !important;
        transform: translateX(-50%) !important; z-index: 2147483400 !important;
        display: none !important; align-items: center !important; gap: 6px !important; flex-wrap: wrap !important;
        max-width: min(460px, calc(100vw - 20px)) !important; padding: 7px 11px !important; border-radius: 12px !important;
        background: ${panelSolidBg} !important; border: 1.5px solid ${P.acc} !important;
        box-shadow: 0 10px 26px rgba(0,0,0,0.45) !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; font-size: 11.5px !important;
      }
      #grim-draft-bar.is-show { display: flex !important; }
      #grim-syscmd-bar {
        position: fixed !important; left: 50% !important; bottom: calc(92px + env(safe-area-inset-bottom, 0px)) !important;
        transform: translateX(-50%) !important; z-index: 2147483410 !important;
        display: none !important; align-items: center !important; gap: 6px !important; flex-wrap: wrap !important;
        max-width: min(460px, calc(100vw - 20px)) !important; padding: 7px 11px !important; border-radius: 12px !important;
        background: ${panelSolidBg} !important; border: 1.5px solid ${P.acc} !important;
        box-shadow: 0 10px 26px rgba(0,0,0,0.48) !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; font-size: 11.5px !important;
      }
      #grim-syscmd-bar.is-show { display: flex !important; }
      html[data-grim-paused="1"] #grim-syscmd-bar, html[data-grim-zen="1"] #grim-syscmd-bar { display: none !important; }
      .grim-kao-ac-it.is-sys b { font-family: var(--font-code) !important; font-size: 12px !important; color: ${P.acc} !important; }
      #grim-draft-status {
        position: fixed !important; left: 50% !important; top: calc(56px + env(safe-area-inset-top, 0px)) !important;
        z-index: 2147483390 !important; padding: 3px 10px !important; border-radius: 999px !important;
        background: ${panelSolidBg} !important; border: 1px solid ${rgba(P.border, 0.55)} !important;
        color: ${P.muted} !important; font-family: var(--font-code) !important; font-size: 10px !important; font-weight: 700 !important;
        pointer-events: none !important; opacity: 0 !important; transform: translate(-50%, -4px) !important;
        transition: opacity 0.18s ease, transform 0.18s ease !important;
      }
      #grim-draft-status.is-show { opacity: 0.92 !important; transform: translate(-50%, 0) !important; }
      #grim-draft-status.is-err { color: #FCA5A5 !important; border-color: rgba(239, 68, 68, 0.65) !important; }
      html[data-grim-paused="1"] #grim-draft-status, html[data-grim-zen="1"] #grim-draft-status { display: none !important; }
      #grim-resume-pill {
        position: fixed !important; left: 50% !important; top: calc(58px + env(safe-area-inset-top, 0px)) !important;
        transform: translateX(-50%) !important; z-index: 2147483350 !important;
        display: none !important; align-items: center !important; gap: 7px !important;
        padding: 6px 12px !important; border-radius: 999px !important;
        background: ${panelSolidBg} !important; border: 1.5px solid ${P.acc} !important;
        box-shadow: 0 8px 22px rgba(0,0,0,0.42) !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important; font-size: 11.5px !important; font-weight: 700 !important;
      }
      #grim-resume-pill.is-show { display: inline-flex !important; }

      /* 12. Thanh Tìm kiếm trong hội thoại (Ctrl+Shift+F) */
      #grim-search-bar {
        position: fixed !important; top: calc(10px + env(safe-area-inset-top, 0px)) !important; left: 50% !important;
        transform: translateX(-50%) !important; z-index: 2147483643 !important;
        width: min(520px, calc(100vw - 16px)) !important; max-height: 62dvh !important;
        display: none !important; flex-direction: column !important; gap: 6px !important;
        padding: 9px 10px !important; border-radius: 13px !important; box-sizing: border-box !important;
        background: ${panelSolidBg} !important; border: 1.8px solid ${P.acc} !important;
        box-shadow: 0 16px 38px rgba(0,0,0,0.55) !important; color: ${P.text} !important;
        font-family: var(--font-ui) !important;
      }
      #grim-search-bar.is-open { display: flex !important; }
      .grim-search-list { display: flex !important; flex-direction: column !important; gap: 4px !important; overflow-y: auto !important; max-height: 34dvh !important; }
      .grim-search-hit {
        padding: 6px 8px !important; border-radius: 8px !important; border: 1px solid ${bookLine} !important;
        background: ${bookPageCard} !important; cursor: pointer !important; text-align: left !important; color: ${P.text} !important;
        font-size: 11.5px !important; line-height: 1.4 !important;
      }
      .grim-search-hit:hover { border-color: ${P.acc} !important; background: ${rgba(P.pri, 0.18)} !important; }
      .grim-search-hit b { font-family: var(--font-code) !important; font-size: 10px !important; color: ${P.acc} !important; margin-right: 6px !important; }
      ms-chat-turn.grim-find-flash { outline: 2.5px solid ${P.acc} !important; outline-offset: 2px !important; border-radius: 10px !important; }

      ${safeUserCss ? '/* === USER CUSTOM CSS === */\n' + safeUserCss : ''}
    `;
  }
// ==================== 11. HÀM TẠO DOM, NÉN ẢNH & QUẢN LÝ TÊN / AVATAR ====================
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'className' || k === 'class') el.className = v;
        else if (k === 'style') el.setAttribute('style', v);
        else if (k === 'on') {
          for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
        } else if (k in el) el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of kids.flat()) {
      if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const getChatId = () => (location.pathname.match(/\/prompts\/([^/?#]+)/) || [])[1] || 'root';
  let NAMES_MAP = Store.get('picoY2K_names_map', {}) || {};
  let NAMES_DEF = Store.get('picoY2K_names_def', { u: CFG.nameUser || 'Người lữ hành', a: CFG.nameAI || 'Người kể chuyện' });
  let AV_MAP = Store.get('picoY2K_av_map', {}) || {};
  let AV_DEF = Store.get('picoY2K_av_def', { u: AVATARS.u || '', a: AVATARS.a || '' });

  function getCurrentNames() {
    const id = getChatId();
    const cur = NAMES_MAP[id] || {};
    return {
      u: (cur.u && cur.u.trim()) || (NAMES_DEF.u && NAMES_DEF.u.trim()) || 'Người lữ hành',
      a: (cur.a && cur.a.trim()) || (NAMES_DEF.a && NAMES_DEF.a.trim()) || 'Người kể chuyện',
      rawU: cur.u || '',
      rawA: cur.a || ''
    };
  }

  let _autoProfTm = 0;
  function scheduleAutoSaveProfile() {
    if (!CFG.autoSaveProfile) return;
    clearTimeout(_autoProfTm);
    _autoProfTm = setTimeout(() => {
      const n = getCurrentNames();
      const a = getCurrentAvatars();
      if (!n.u.trim() && !n.a.trim() && !a.u && !a.a) return;
      const title = `${n.a} & ${n.u}`.slice(0, 48);
      // Không ghi đè hồ sơ trùng tên khi chưa xác nhận; chỉ tự thêm nếu cặp tên+ảnh thực sự mới
      const dupExact = PROFILES.some(p => p.u === n.u && p.a === n.a && (p.avU || '') === (a.u || '') && (p.avA || '') === (a.a || ''));
      const dupTitle = PROFILES.some(p => p.title === title);
      if (dupExact || dupTitle) return;
      PROFILES.unshift({ id: 'p' + Date.now(), title, u: n.u, a: n.a, avU: a.u || '', avA: a.a || '' });
      if (PROFILES.length > 24) PROFILES.length = 24;
      saveProfiles();
    }, 1400);
  }

  function setSessionName(role, val) {
    const id = getChatId();
    if (!NAMES_MAP[id]) NAMES_MAP[id] = { u: '', a: '' };
    NAMES_MAP[id][role] = String(val || '').slice(0, 42);
    Store.set('picoY2K_names_map', NAMES_MAP);
    refreshAll();
    updateVNPromptCast();
    scheduleAutoSaveProfile();
  }

  function getCurrentAvatars() {
    const id = getChatId();
    const cur = AV_MAP[id] || {};
    return { u: cur.u || AV_DEF.u || '', a: cur.a || AV_DEF.a || '', rawU: cur.u || '', rawA: cur.a || '' };
  }

  function setSessionAvatar(role, dataUrl) {
    const id = getChatId();
    if (!AV_MAP[id]) AV_MAP[id] = { u: '', a: '' };
    AV_MAP[id][role] = dataUrl || '';
    Store.set('picoY2K_av_map', AV_MAP);
    refreshAll();
    updateVNPromptCast();
    scheduleAutoSaveProfile();
  }

  async function loadImageSource(file) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(file); } catch (e) {}
    }
    return await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = err => { URL.revokeObjectURL(url); reject(err); };
      img.src = url;
    });
  }

  function encodeCanvasCompact(cv, quality) {
    try {
      const webp = cv.toDataURL('image/webp', quality);
      if (webp && webp.startsWith('data:image/webp')) return webp;
    } catch (e) {}
    return cv.toDataURL('image/jpeg', quality);
  }

  async function compressAvatarFile(file) {
    const bmp = await loadImageSource(file);
    const bw = bmp.width || bmp.naturalWidth || 160;
    const bh = bmp.height || bmp.naturalHeight || 160;
    const sz = 160;
    const m = Math.min(bw, bh);
    const sx = (bw - m) / 2, sy = (bh - m) / 2;
    const cv = document.createElement('canvas');
    cv.width = cv.height = sz;
    const cx = cv.getContext('2d');
    cx.drawImage(bmp, sx, sy, m, m, 0, 0, sz, sz);
    if (bmp && typeof bmp.close === 'function') bmp.close();
    return encodeCanvasCompact(cv, 0.86);
  }

  async function compressBgFile(file) {
    const bmp = await loadImageSource(file);
    const bw = bmp.width || bmp.naturalWidth || 1200;
    const bh = bmp.height || bmp.naturalHeight || 1200;
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(bw, bh));
    const w = Math.max(1, Math.round(bw * scale));
    const hVal = Math.max(1, Math.round(bh * scale));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = hVal;
    const cx = cv.getContext('2d');
    cx.drawImage(bmp, 0, 0, w, hVal);
    if (bmp && typeof bmp.close === 'function') bmp.close();
    return encodeCanvasCompact(cv, 0.82);
  }

  // ==================== 12. ÂM THANH 3 GIAI ĐOẠN ====================
  let audioCtx = null;
  function getAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, getAudio, { passive: true }));

  function playTone(ctx, freq, start, dur, vol, type, harm, atk) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, start);
    const attack = Math.min(atk || 0.012, dur * 0.35);
    g.gain.setValueAtTime(0.0008, start);
    g.gain.linearRampToValueAtTime(Math.max(0.001, vol), start + attack);
    g.gain.exponentialRampToValueAtTime(0.0006, start + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(start); o.stop(start + dur);
    if (harm) {
      const o2 = ctx.createOscillator(), g2 = ctx.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * harm, start);
      g2.gain.setValueAtTime(Math.max(0.0008, vol * 0.28), start);
      g2.gain.exponentialRampToValueAtTime(0.0006, start + dur * 0.6);
      o2.connect(g2); g2.connect(ctx.destination);
      o2.start(start); o2.stop(start + dur);
    }
  }

  function playNoiseBurst(ctx, start, dur, vol, centerFreq, qVal) {
    const sr = ctx.sampleRate || 44100;
    const len = Math.max(64, Math.floor(sr * dur));
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let hold = 0;
    for (let i = 0; i < len; i++) {
      if (i % 7 === 0) hold = Math.random() * 2 - 1;
      data[i] = hold;
    }
    const srcNode = ctx.createBufferSource();
    srcNode.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(centerFreq || 1500, start);
    flt.Q.setValueAtTime(qVal || 2.0, start);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, start);
    g.gain.linearRampToValueAtTime(Math.max(0.001, vol), start + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0006, start + dur);
    srcNode.connect(flt);
    flt.connect(g);
    g.connect(ctx.destination);
    srcNode.start(start);
    srcNode.stop(start + dur);
  }

  function playSound(stage) {
    if (!CFG.soundOn) return;
    const masterVol = clamp(typeof CFG.soundVol === 'number' ? CFG.soundVol : 0.85, 0, 1);
    if (masterVol <= 0.01) return;
    const ctx = getAudio();
    if (!ctx) return;
    const trigger = () => {
      try {
        const now = ctx.currentTime + 0.004;
        const v = base => base * masterVol;
        const playTypeKey = (at, volScale = 1, pitchMul = 1) => {
          // Tiếng gõ máy đánh chữ cơ học: click kim loại sắc gọn + lực đập thân phím trầm
          playNoiseBurst(ctx, at, 0.022, v(0.24 * volScale), Math.round(3200 * pitchMul), 2.1);
          playNoiseBurst(ctx, at + 0.003, 0.016, v(0.14 * volScale), Math.round(1350 * pitchMul), 1.4);
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(225 * pitchMul, at);
          o.frequency.exponentialRampToValueAtTime(82 * pitchMul, at + 0.024);
          g.gain.setValueAtTime(Math.max(0.0008, v(0.16 * volScale)), at);
          g.gain.exponentialRampToValueAtTime(0.0006, at + 0.028);
          o.connect(g); g.connect(ctx.destination);
          o.start(at); o.stop(at + 0.03);
        };
        if (CFG.soundType === 'typewriter') {
          if (stage === 'ui') {
            playTypeKey(now, 0.95, 1.0 + (Math.random() - 0.5) * 0.14);
          } else if (stage === 'send') {
            playTypeKey(now, 0.9, 1.06);
            playTypeKey(now + 0.055, 1.15, 0.88);
            playNoiseBurst(ctx, now + 0.062, 0.045, v(0.14), 850, 1.1);
          } else if (stage === 'think') {
            playTypeKey(now, 0.85, 1.08);
            playTypeKey(now + 0.068, 0.92, 0.96);
            playTypeKey(now + 0.138, 0.88, 1.04);
          } else {
            // Tiếng trả con trượt & chuông "ting!" cổ điển của máy đánh chữ
            playTypeKey(now, 0.9, 0.92);
            playNoiseBurst(ctx, now + 0.04, 0.065, v(0.12), 1600, 1.5);
            playTone(ctx, 2637.02, now + 0.065, 0.68, v(0.20), 'sine', 2.0, 0.002);
            playTone(ctx, 3951.07, now + 0.068, 0.42, v(0.09), 'sine', 0, 0.002);
          }
        } else if (CFG.soundType === 'dreamcore') {
          if (stage === 'ui') {
            playNoiseBurst(ctx, now, 0.075, v(0.18), 1950, 1.4);
            playTone(ctx, 720, now, 0.045, v(0.13), 'sawtooth', 0, 0.002);
            playTone(ctx, 320, now + 0.036, 0.065, v(0.13), 'square', 0, 0.002);
          } else if (stage === 'send') {
            playNoiseBurst(ctx, now, 0.11, v(0.16), 1850, 1.8);
            playTone(ctx, 880, now, 0.055, v(0.15), 'square', 0, 0.003);
            playTone(ctx, 587.33, now + 0.05, 0.09, v(0.15), 'sawtooth', 0, 0.003);
          } else if (stage === 'think') {
            playNoiseBurst(ctx, now, 0.16, v(0.14), 1100, 2.2);
            [523.25, 783.99].forEach((f, i) => playTone(ctx, f, now + i * 0.07, 0.10, v(0.14), 'square', 0, 0.003));
          } else {
            playNoiseBurst(ctx, now, 0.24, v(0.18), 1600, 1.6);
            [987.77, 739.99, 1174.66].forEach((f, i) => playTone(ctx, f, now + i * 0.075, 0.15, v(0.17), 'square', 0, 0.003));
          }
        } else if (CFG.soundType === 'pixel') {
          if (stage === 'ui') {
            playTone(ctx, 659.25, now, 0.045, v(0.14), 'square', 0, 0.002);
            playTone(ctx, 1046.5, now + 0.035, 0.075, v(0.14), 'square', 0, 0.002);
          } else if (stage === 'send') { playTone(ctx, 587.33, now, 0.08, v(0.16), 'square', 0, 0.003); playTone(ctx, 880, now + 0.05, 0.11, v(0.16), 'square', 0, 0.003); }
          else if (stage === 'think') [659.25, 987.77].forEach((f, i) => playTone(ctx, f, now + i * 0.08, 0.14, v(0.16), 'triangle', 0, 0.005));
          else [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(ctx, f, now + i * 0.08, 0.22, v(0.20), 'square', 0, 0.003));
        } else if (CFG.soundType === 'chime') {
          if (stage === 'ui') {
            playTone(ctx, 1318.5, now, 0.28, v(0.15), 'sine', 2.75, 0.004);
            playTone(ctx, 1975.5, now + 0.03, 0.22, v(0.09), 'sine', 2.0, 0.004);
          } else if (stage === 'send') playTone(ctx, 740, now, 0.18, v(0.18), 'sine', 2.0);
          else if (stage === 'think') [880, 1318.5].forEach((f, i) => playTone(ctx, f, now + i * 0.12, 0.7, v(0.18), 'sine', 2.75));
          else [1046.5, 1174.66, 1318.5, 1567.98, 2093].forEach((f, i) => playTone(ctx, f, now + i * 0.12, 1.15, v(0.22), 'sine', 2.75));
        } else {
          if (stage === 'ui') {
            playTone(ctx, 440, now, 0.26, v(0.20), 'triangle', 2.0, 0.004);
            playTone(ctx, 659.25, now + 0.012, 0.19, v(0.11), 'sine', 0, 0.004);
          } else if (stage === 'send') playTone(ctx, 440, now, 0.3, v(0.20), 'sine', 2.0);
          else if (stage === 'think') [523.25, 659.25].forEach((f, i) => playTone(ctx, f, now + i * 0.11, 0.55, v(0.20), 'sine', 2.0));
          else [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => playTone(ctx, f, now + i * 0.1, 0.95, v(0.24), 'sine', 2.0));
        }
      } catch (e) {}
    };
    if (ctx.state === 'suspended') {
      ctx.resume().then(trigger).catch(() => {});
    } else {
      trigger();
    }
  }

  // ----- ĐỌC GIỌNG NÓI (TTS) CỤC BỘ — 0 TOKEN, TỐI ƯU ANDROID / iOS / PC -----
  const TTS_API = (typeof window !== 'undefined' && window.speechSynthesis) || null;
  let ttsActiveTurn = null, ttsQueue = [], ttsRunId = 0, ttsCurUtter = null;

  if (TTS_API && TTS_API.getVoices) {
    try { TTS_API.getVoices(); } catch (e) {}
    try { TTS_API.addEventListener('voiceschanged', () => { try { TTS_API.getVoices(); } catch (e) {} }); } catch (e) {}
  }

  function getSortedTtsVoices() {
    if (!TTS_API) return [];
    const list = TTS_API.getVoices ? TTS_API.getVoices() : [];
    return list.slice().sort((a, b) => {
      const av = /^vi(?:$|[-_])/i.test(a.lang) ? 0 : (/^en(?:$|[-_])/i.test(a.lang) ? 1 : 2);
      const bv = /^vi(?:$|[-_])/i.test(b.lang) ? 0 : (/^en(?:$|[-_])/i.test(b.lang) ? 1 : 2);
      return av !== bv ? av - bv : a.name.localeCompare(b.name);
    });
  }

  function pickTtsVoice() {
    const list = getSortedTtsVoices();
    if (!list.length) return null;
    if (CFG.ttsVoice) {
      const exact = list.find(v => v.name === CFG.ttsVoice);
      if (exact) return exact;
    }
    return list.find(v => /^vi(?:$|[-_])/i.test(v.lang) && v.localService) ||
      list.find(v => /^vi(?:$|[-_])/i.test(v.lang)) ||
      null;
  }

  function cleanTextForSpeech(raw) {
    return String(raw || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/\((?:OOC|ooc)\s*[:：\-]?[\s\S]*?\)/g, ' ')
      .replace(/\[(?:OOC|ooc)\s*[:：\-]?[\s\S]*?\]/g, ' ')
      .replace(/^[ \t]*(?:\/ooc|\/\/).*$/gm, ' ')
      .replace(/[*_~#>]/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function splitSpeechChunks(text) {
    const out = [];
    const parts = text.match(/[^.!?…\n]+[.!?…\n]*\s*/g) || [text];
    let buf = '';
    for (const p of parts) {
      if (!p) continue;
      if ((buf + ' ' + p).length > 180 && buf) {
        out.push(buf.trim());
        buf = p;
      } else {
        buf = buf ? (buf + ' ' + p) : p;
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  function syncTtsButtons() {
    document.querySelectorAll('.grim-tts-btn').forEach(btn => {
      const turn = btn.closest('ms-chat-turn');
      const on = !!(ttsActiveTurn && turn === ttsActiveTurn);
      btn.classList.toggle('is-on', on);
      const sp = btn.querySelector('span');
      if (sp) sp.textContent = on ? 'Dừng' : 'Đọc';
    });
    document.querySelectorAll('.grim-head-tts').forEach(btn => {
      const turn = btn.closest('ms-chat-turn');
      const on = !!(ttsActiveTurn && turn === ttsActiveTurn);
      btn.classList.toggle('is-on', on);
      const sp = btn.querySelector('span');
      if (sp) sp.textContent = on ? 'Dừng đọc' : 'Đọc giọng nói';
    });
    updateHubTileStates();
  }

  function stopTts() {
    ttsRunId++;
    ttsQueue = [];
    ttsActiveTurn = null;
    ttsCurUtter = null;
    try {
      if (TTS_API && (TTS_API.speaking || TTS_API.pending)) TTS_API.cancel();
    } catch (e) {}
    syncTtsButtons();
  }

  function speakTextChunks(text, turnEl = null) {
    if (!TTS_API || typeof SpeechSynthesisUtterance === 'undefined') {
      showToast('Trình duyệt này không hỗ trợ đọc giọng nói (TTS).');
      return;
    }
    const clean = cleanTextForSpeech(text);
    if (!clean) { showToast('Không có nội dung văn bản để đọc.'); return; }

    const wasBusy = !!(TTS_API.speaking || TTS_API.pending);
    ttsRunId++;
    if (wasBusy) {
      try { TTS_API.cancel(); } catch (e) {}
    }
    if (TTS_API.paused) {
      try { TTS_API.resume(); } catch (e) {}
    }

    ttsActiveTurn = turnEl;
    ttsQueue = splitSpeechChunks(clean);
    const myId = ++ttsRunId;
    const voice = pickTtsVoice();
    syncTtsButtons();

    const next = () => {
      if (myId !== ttsRunId) return;
      if (!ttsQueue.length) {
        ttsActiveTurn = null;
        ttsCurUtter = null;
        syncTtsButtons();
        return;
      }
      const u = new SpeechSynthesisUtterance(ttsQueue.shift());
      ttsCurUtter = u; // Giữ tham chiếu toàn cục chống trình duyệt mobile tự dọn rác giữa chừng
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang || 'vi-VN';
      } else {
        u.lang = 'vi-VN';
      }
      u.rate = clamp(typeof CFG.ttsRate === 'number' ? CFG.ttsRate : 1.0, 0.5, 2.2);
      u.pitch = clamp(typeof CFG.ttsPitch === 'number' ? CFG.ttsPitch : 1.0, 0.5, 1.8);
      u.volume = clamp(typeof CFG.ttsVol === 'number' ? CFG.ttsVol : 1.0, 0, 1);
      u.onend = () => { if (myId === ttsRunId) next(); };
      u.onerror = ev => {
        if (myId !== ttsRunId) return;
        const code = ev && ev.error ? String(ev.error) : '';
        ttsActiveTurn = null;
        ttsCurUtter = null;
        syncTtsButtons();
        if (code && code !== 'canceled' && code !== 'interrupted') {
          showToast('⚠️ Không đọc được trên máy này (' + code + ') — kiểm tra Google TTS trong Cài đặt Android.');
        }
      };
      try {
        TTS_API.speak(u);
      } catch (e) {
        ttsActiveTurn = null;
        ttsCurUtter = null;
        syncTtsButtons();
      }
    };

    if (wasBusy) setTimeout(next, 80);
    else next();
  }

  function toggleSpeakTurn(turn) {
    if (!turn) return;
    if (ttsActiveTurn === turn) { stopTts(); return; }
    const md = extractTurnMarkdown(turn);
    speakTextChunks(md, turn);
  }

  function toggleQuickSpeakLatest() {
    if (ttsActiveTurn || (TTS_API && TTS_API.speaking)) {
      stopTts();
      showToast('⏹ Đã dừng đọc giọng nói');
      return;
    }
    const turns = getNavigableTurns().filter(t => !t.classList.contains('pico-user'));
    const last = turns[turns.length - 1];
    if (!last) { showToast('Chưa có phản hồi AI nào để đọc!'); return; }
    toggleSpeakTurn(last);
    showToast('🔊 Đang đọc phản hồi mới nhất...');
  }

  // ==================== 13. LOADING MỞ SÁCH PIXEL ====================
  function isLowEndMode() {
    return !CFG.introOn && !CFG.fxEnabled && CFG.fxMode === 'reduced';
  }
  function toggleLowEndMode(forceOn) {
    const next = typeof forceOn === 'boolean' ? forceOn : !isLowEndMode();
    if (next) {
      CFG.introOn = false;
      CFG.fxEnabled = false;
      CFG.fxMode = 'reduced';
      CFG.bgBlur = 0;
      CFG.idleSleep = true;
      CFG.turboRender = true;
    } else {
      CFG.introOn = true;
      CFG.fxEnabled = true;
      if (!Array.isArray(CFG.fxList) || !CFG.fxList.length) CFG.fxList = getSkinDefaultFx(CFG.skin);
      CFG.fxMode = 'auto';
    }
    saveCfg();
    refreshAll();
    updateHubTileStates();
    showToast(next ? '⚡ Đã tắt Loading & Hiệu ứng (Chế độ máy yếu)!' : '✨ Đã bật lại Loading & Hiệu ứng!');
    return next;
  }
  function toggleCompactPrompt(forceOn) {
    CFG.compactPrompt = typeof forceOn === 'boolean' ? forceOn : !CFG.compactPrompt;
    saveCfg();
    syncResponsiveState();
    safeRun('promptCompact', syncPromptCompactControls);
    updateHubTileStates();
    showToast(CFG.compactPrompt ? '▬ Đã thu gọn ô nhập thành 1 dòng!' : '▭ Đã mở rộng ô nhập!');
  }
  function makeIntroLowEndBtn(closeFn) {
    return h('button', {
      type: 'button',
      style: 'margin-top:10px;padding:5px 10px;border-radius:999px;border:1.3px solid rgba(255,255,255,0.38);background:rgba(0,0,0,0.32);color:#F8FAFC;font-family:var(--font-code);font-size:10px;font-weight:800;cursor:pointer;',
      textContent: '⚡ Tắt loading & hiệu ứng (Máy yếu)',
      on: {
        pointerdown: e => { e.stopPropagation(); },
        click: e => { e.preventDefault(); e.stopPropagation(); toggleLowEndMode(true); if (typeof closeFn === 'function') closeFn(); }
      }
    });
  }

  function showCatLoadingIntro() {
    const P = computePalette();
    const angelKittySVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 150 74' shape-rendering='crispEdges'%3E%3Cpath d='M16,44 h8 v-6 h6 v-6 h6 v16 h-4 v6 h-12 v-4 h-4 z' fill='%23ffffff' stroke='%234c1d95' stroke-width='2'/%3E%3Crect x='20' y='40' width='8' height='4' fill='%23bae6fd'/%3E%3Cpath d='M134,44 h-8 v-6 h-6 v-6 h-6 v16 h4 v6 h12 v-4 h4 z' fill='%23ffffff' stroke='%234c1d95' stroke-width='2'/%3E%3Crect x='122' y='40' width='8' height='4' fill='%23bae6fd'/%3E%3Crect x='38' y='34' width='74' height='26' rx='4' fill='%23a78bfa' stroke='%234c1d95' stroke-width='2'/%3E%3Crect x='41' y='37' width='68' height='16' fill='%23c4b5fd'/%3E%3Ctext x='46' y='49' fill='%23ffffff' font-family='monospace' font-weight='900' font-size='9.5'%3ECAT.STUDIO%3C/text%3E%3Cpath d='M80,34 v-14 h4 v-4 h4 v4 h6 v-4 h4 v4 h4 v14 z' fill='%23fde68a' stroke='%234c1d95' stroke-width='2'/%3E%3Crect x='84' y='24' width='2' height='3' fill='%231e1b4b'/%3E%3Crect x='92' y='24' width='2' height='3' fill='%231e1b4b'/%3E%3Crect x='82' y='27' width='3' height='2' fill='%23f472b6'/%3E%3Crect x='93' y='27' width='3' height='2' fill='%23f472b6'/%3E%3Cpath d='M100,32 h4 v10 h-4 z' fill='%23f59e0b'/%3E%3Crect x='18' y='14' width='16' height='3' fill='%23fbcfe8'/%3E%3Crect x='22' y='17' width='12' height='3' fill='%23bae6fd'/%3E%3Crect x='34' y='12' width='8' height='8' fill='%23fef08a' stroke='%23c084fc' stroke-width='1.5'/%3E%3C/svg%3E")`;
    const segs = Array.from({ length: 12 }, () => h('div', {
      style: `flex:1;height:100%;background:linear-gradient(180deg, #7dd3fc, #c4b5fd, #f9a8d4);opacity:0.15;transition:opacity 0.12s;`
    }));
    const pctLabel = h('div', {
      style: `margin-top:10px;font-size:10.5px;font-weight:800;letter-spacing:1px;color:${P.dark ? '#C4B5FD' : '#4338CA'};`,
      textContent: 'LOADING CAT THEME STUDIO... 0%'
    });
    const intro = h('div', { id: 'grim-intro' },
      h('div', {
        style: `position:relative;overflow:hidden;width:min(330px,88vw);background:${P.dark ? '#1E1B34' : '#F3F0FF'};border:3px solid ${P.dark ? '#C4B5FD' : '#6366F1'};outline:2px solid #1E1B4B;border-radius:14px;padding:6px;box-shadow:6px 6px 0px rgba(30,27,75,0.55);image-rendering:pixelated;`
      },
        h('div', {
          style: `display:flex;align-items:center;justify-content:space-between;background:linear-gradient(90deg, #93c5fd 0%, #c4b5fd 50%, #fbcfe8 100%);border:2px solid #1E1B4B;border-radius:8px;padding:4px 10px;color:#1E1B4B;font-size:11px;font-weight:900;`
        },
          h('span', {}, '🐱 LOADING... // CAT THEME STUDIO'),
          h('span', {}, '[✕]')
        ),
        h('div', { style: `padding:18px 14px 12px;text-align:center;color:${P.dark ? '#F8FAFC' : '#1E1B4B'};` },
          h('div', { style: `width:150px;height:74px;margin:0 auto 10px;background-image:${angelKittySVG};background-repeat:no-repeat;background-position:center;background-size:contain;animation:tmFloat 1.8s ease-in-out infinite;` }),
          h('div', { style: `font-size:9.5px;opacity:0.78;margin-bottom:8px;` }, 'CAT THEME STUDIO v' + APP_VER + ' · by ' + GRIM_AUTHOR),
          h('div', { style: `width:100%;height:19px;padding:3px;background:#090D16;border:2px solid #818CF8;border-radius:6px;display:flex;gap:3px;box-sizing:border-box;` }, ...segs),
          pctLabel,
          makeIntroLowEndBtn(() => closeIntro())
        )
      )
    );
    document.documentElement.append(intro);
    let step = 0;
    const closeIntro = () => {
      clearInterval(tm);
      intro.classList.add('hide');
      setTimeout(() => { try { intro.remove(); } catch (e) {} }, 400);
    };
    const tm = setInterval(() => {
      if (step < segs.length) {
        segs[step].style.opacity = '1';
        step++;
        pctLabel.textContent = 'LOADING CAT THEME STUDIO... ' + Math.min(100, Math.round((step / segs.length) * 100)) + '%';
      } else closeIntro();
    }, 85);
    intro.addEventListener('pointerdown', closeIntro, { once: true });
  }


  function showY2kLoadingIntro() {
    const P = computePalette();
    const retroMonitorSVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 140 72' shape-rendering='crispEdges'%3E%3Crect x='34' y='8' width='72' height='48' rx='4' fill='%23cbd5e1' stroke='%23090d16' stroke-width='2'/%3E%3Crect x='40' y='14' width='60' height='34' fill='%230f172a'/%3E%3Cpath d='M70,22 l3,7 h7 l-5,4 l2,7 l-7,-4 l-7,4 l2,-7 l-5,-4 h7 z' fill='%2338bdf8'/%3E%3Crect x='54' y='56' width='32' height='6' fill='%2394a3b8' stroke='%23090d16' stroke-width='2'/%3E%3Crect x='42' y='62' width='56' height='5' fill='%23cbd5e1' stroke='%23090d16' stroke-width='2'/%3E%3C/svg%3E")`;
    const segs = Array.from({ length: 12 }, () => h('div', {
      style: `flex:1;height:100%;background:${P.pri};opacity:0.15;transition:opacity 0.12s;`
    }));
    const pctLabel = h('div', {
      style: `margin-top:10px;font-size:10.5px;font-weight:800;letter-spacing:1px;color:${P.boldCol};`,
      textContent: 'BOOTING Y2K_OLD_TECH... 0%'
    });
    const intro = h('div', { id: 'grim-intro' },
      h('div', {
        style: `position:relative;overflow:hidden;width:min(330px,88vw);background:${P.bgCard};border:2.5px solid ${P.border};border-radius:6px;box-shadow:6px 6px 0px #000000;image-rendering:pixelated;`
      },
        h('div', {
          style: `display:flex;align-items:center;justify-content:space-between;background:${P.pri};border-bottom:2px solid ${P.border};padding:5px 10px;color:${P.headerText};font-size:11px;font-weight:900;`
        },
          h('span', {}, '🖥️ Y2K_OLD_TECH.EXE // BOOT'),
          h('span', {}, '[─][□][✕]')
        ),
        h('div', { style: `position:relative;padding:18px 16px 14px;text-align:center;color:${P.text};` },
          h('div', { style: `position:absolute;left:0;right:0;height:18px;background:linear-gradient(180deg, transparent, ${rgba(P.pri, 0.25)}, transparent);animation:y2kScan 1.6s linear infinite;pointer-events:none;` }),
          h('div', { style: `width:140px;height:72px;margin:0 auto 10px;background-image:${retroMonitorSVG};background-repeat:no-repeat;background-position:center;background-size:contain;animation:y2kPulse 1.4s ease-in-out infinite;` }),
          h('div', { style: `font-size:9.5px;color:${P.muted};margin-bottom:8px;` }, 'MEM: 640K OK  │  Y2K OLD TECH · by ' + GRIM_AUTHOR),
          h('div', { style: `width:100%;height:18px;padding:3px;background:#090D16;border:2px solid ${P.border};border-radius:4px;display:flex;gap:3px;box-sizing:border-box;` }, ...segs),
          pctLabel,
          makeIntroLowEndBtn(() => closeIntro())
        )
      )
    );
    document.documentElement.append(intro);
    let step = 0;
    const closeIntro = () => {
      clearInterval(tm);
      intro.classList.add('hide');
      setTimeout(() => { try { intro.remove(); } catch (e) {} }, 400);
    };
    const tm = setInterval(() => {
      if (step < segs.length) {
        segs[step].style.opacity = '1';
        step++;
        pctLabel.textContent = 'BOOTING Y2K_OLD_TECH... ' + Math.min(100, Math.round((step / segs.length) * 100)) + '%';
      } else closeIntro();
    }, 85);
    intro.addEventListener('pointerdown', closeIntro, { once: true });
  }



  function showDreamcoreLoadingIntro() {
    const P = computePalette();
    const B = P.br || DREAMCORE_BRANCHES.lab;
    const segs = Array.from({ length: 12 }, () => h('div', {
      style: `flex:1;height:100%;background:${P.pri};opacity:0.15;transition:opacity 0.12s;`
    }));
    const pctLabel = h('div', {
      style: `margin-top:10px;font-size:10.5px;font-weight:800;letter-spacing:1px;color:${P.boldCol};`,
      textContent: `SYNCING ${B.id.toUpperCase()} SIGNAL... 0%`
    });
    const intro = h('div', { id: 'grim-intro' },
      h('div', {
        style: `position:relative;overflow:hidden;width:min(330px,88vw);background:${P.bgCard};border:2px solid ${P.pri};box-shadow:5px 5px 0 ${P.alert};`
      },
        h('div', {
          style: `display:flex;align-items:center;justify-content:space-between;background:${P.pri};border-bottom:1.5px solid ${P.border};padding:5px 10px;color:${P.headerText};font-size:10.5px;font-weight:900;`
        }, h('span', {}, '👁️ DREAMCORE // 333'), h('span', {}, '[─][□][✕]')),
        h('div', { style: 'padding:18px 16px;text-align:center;' },
          h('div', { style: `font-size:28px;line-height:1;margin-bottom:8px;text-shadow:-2px 0 ${P.alert}, 2px 0 ${P.sec};` }, B.id === 'apoc' ? '☢️' : (B.id === 'lab' ? '🧪' : '👁️')),
          h('div', { style: `font-size:11px;font-weight:900;color:${P.text};margin-bottom:8px;letter-spacing:0.6px;` }, B.name),
          h('div', { style: `display:flex;gap:3px;height:12px;padding:2px;background:${P.bgMain};border:1.5px solid ${P.border};` }, segs),
          pctLabel,
          makeIntroLowEndBtn(() => closeIntro())
        )
      )
    );
    (document.body || document.documentElement).append(intro);
    let step = 0;
    const closeIntro = () => { clearInterval(iv); intro.classList.add('hide'); setTimeout(() => { try { intro.remove(); } catch (e) {} }, 400); };
    const iv = setInterval(() => {
      if (step < segs.length) segs[step].style.opacity = '1';
      step++;
      pctLabel.textContent = `SYNCING ${B.id.toUpperCase()} SIGNAL... ${Math.min(100, Math.round((step / segs.length) * 100))}%`;
      if (step >= segs.length) {
        clearInterval(iv);
        setTimeout(closeIntro, 180);
      }
    }, 65);
    intro.addEventListener('pointerdown', closeIntro, { once: true });
  }

  function showLoadingIntro(forceShow) {
    if ((!CFG.introOn && !forceShow) || document.getElementById('grim-intro')) return;
    const sk = getSkin();
    if (sk.showIntro) { sk.showIntro(); return; }
    const P = computePalette();

    const segs = Array.from({ length: 10 }, () => h('div', {
      style: `flex:1;height:100%;background:${P.acc};opacity:0.15;transition:opacity 0.12s;`
    }));
    const pctLabel = h('div', {
      style: `margin-top:10px;font-family:var(--font-code);font-size:10.5px;font-weight:800;letter-spacing:1px;color:${P.acc};`,
      textContent: '✦ OPENING GRIMOIRE... 0%'
    });

    const mkSpark = (left, top, delay) => h('span', {
      style: `position:absolute;left:${left};top:${top};color:#F6BD8F;font-size:14px;animation:grimTwinkle 0.9s ease-in-out ${delay}s infinite;pointer-events:none;`,
      textContent: '✦'
    });

    const intro = h('div', { id: 'grim-intro' },
      h('div', {
        style: `position:relative;width:min(310px,86vw);padding:20px 18px 16px;text-align:center;background:${rgba(P.bgCard, 0.92)};border:2.5px solid ${P.acc};border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,0.6);`
      },
        mkSpark('14px', '14px', 0),
        mkSpark('88%', '18px', 0.3),
        mkSpark('18%', '68%', 0.5),
        mkSpark('82%', '62%', 0.2),
        h('div', { className: 'grim-book-stage' },
          h('div', { className: 'grim-bk-base' },
            h('div', { className: 'grim-bk-half' }),
            h('div', { className: 'grim-bk-half' })
          ),
          h('div', { className: 'grim-bk-spine' }),
          h('div', { className: 'grim-bk-leaf l1' }),
          h('div', { className: 'grim-bk-leaf l2' }),
          h('div', { className: 'grim-bk-cover-flap' })
        ),
        h('div', { style: `font-family:var(--font-display);font-size:14px;font-weight:700;color:${P.text};margin-bottom:3px;` }, 'Đang mở trang truyện...'),
        h('div', { style: `font-family:var(--font-code);font-size:9.5px;opacity:0.75;color:${P.acc};margin-bottom:9px;` }, 'Grimoire VN · by ' + GRIM_AUTHOR),
        h('div', {
          style: `width:100%;height:14px;padding:2px;background:rgba(0,0,0,0.35);border:1.5px solid ${P.acc};border-radius:5px;display:flex;gap:3px;box-sizing:border-box;`
        }, ...segs),
        pctLabel,
        makeIntroLowEndBtn(() => closeIntro())
      )
    );

    document.documentElement.append(intro);
    let step = 0;
    const closeIntro = () => {
      clearInterval(tm);
      intro.classList.add('hide');
      setTimeout(() => { try { intro.remove(); } catch (e) {} }, 420);
    };
    const tm = setInterval(() => {
      if (step < segs.length) {
        segs[step].style.opacity = '1';
        step++;
        pctLabel.textContent = '✦ OPENING GRIMOIRE... ' + Math.min(100, Math.round((step / segs.length) * 100)) + '%';
      } else closeIntro();
    }, 95);
    intro.addEventListener('pointerdown', closeIntro, { once: true });
  }

  // ==================== 14. SHORTCUT, KAOMOJI, NÚT CUỐI PHẢN HỒI, THANH TRƯỢT MOBILE & DỌN THINKING ====================
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let toastTm = 0;
  function showToast(msg, ms = 2200) {
    let t = document.getElementById('grim-toast');
    if (!t) { t = h('div', { id: 'grim-toast', 'data-pico': '1' }); document.body.append(t); }
    t.textContent = msg;
    t.classList.add('is-show');
    clearTimeout(toastTm);
    toastTm = setTimeout(() => t.classList.remove('is-show'), ms);
  }

  async function copyTextSafe(txt, okMsg = '✓ Đã copy!') {
    let ok = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); ok = true; } } catch (e) {}
    if (!ok) {
      try {
        const ta = h('textarea', { style: 'position:fixed;left:0;top:0;width:2em;height:2em;opacity:0;font-size:16px;' });
        ta.value = txt; document.body.append(ta); ta.focus({ preventScroll: true }); ta.select();
        ok = document.execCommand('copy'); ta.remove();
      } catch (e) {}
    }
    if (!ok) { try { if (typeof GM_setClipboard === 'function') { GM_setClipboard(txt, 'text'); ok = true; } } catch (e) {} }
    showToast(ok ? okMsg : 'Không copy tự động được — hãy thử lại!');
    return ok;
  }

  function nodeToMd(node, inPre = false) {
    if (node.nodeType === 3) return inPre ? node.nodeValue : node.nodeValue.replace(/\s+/g, ' ');
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    if (node.hasAttribute('data-pico') || /^(button|svg|mat-icon|style|script|ms-thought-chunk|ms-thinking-chunk)$/.test(tag) || (node.matches && node.matches('.material-symbols-outlined, .material-symbols-rounded, .google-symbols, .material-icons, .mat-icon'))) return '';
    const inner = () => Array.from(node.childNodes).map(c => nodeToMd(c, inPre)).join('');
    switch (tag) {
      case 'br': return '  \n';
      case 'hr': return '\n\n---\n\n';
      case 'strong': case 'b': { const s = inner().trim(); return s ? `**${s}**` : ''; }
      case 'em': case 'i': { const s = inner().trim(); return s ? `*${s}*` : ''; }
      case 'del': case 's': { const s = inner().trim(); return s ? `~~${s}~~` : ''; }
      case 'code': return inPre ? inner() : '`' + node.textContent + '`';
      case 'pre': return '\n\n```\n' + node.textContent.replace(/\n$/, '') + '\n```\n\n';
      case 'ms-code-block': { const p = node.querySelector('pre'); return p ? nodeToMd(p, true) : '\n\n```\n' + node.textContent.trim() + '\n```\n\n'; }
      case 'p': return '\n\n' + inner().trim() + '\n\n';
      case 'blockquote': return '\n\n' + inner().trim().split('\n').map(l => '> ' + l).join('\n') + '\n\n';
      case 'ul': case 'ol': {
        const lis = Array.from(node.querySelectorAll('li')).filter(li => li.closest('ul, ol') === node);
        return '\n\n' + lis.map((li, i) => (tag === 'ol' ? `${i + 1}. ` : '- ') + Array.from(li.childNodes).map(c => nodeToMd(c, inPre)).join('').trim()).join('\n') + '\n\n';
      }
      case 'li': return inner();
      case 'a': { const href = node.getAttribute('href'), t = inner().trim(); return href && t ? `[${t}](${href})` : t; }
      default: return /^h[1-6]$/.test(tag) ? '\n\n' + '#'.repeat(+tag[1]) + ' ' + inner().trim() + '\n\n' : inner();
    }
  }

  function extractTurnMarkdown(turn) {
    const chunks = Array.from(turn.querySelectorAll('ms-text-chunk, ms-cmark-node')).filter(n => !n.closest(THOUGHT_ALL_SEL) && !n.closest('[data-pico]'));
    const top = chunks.filter(n => !chunks.some(o => o !== n && o.contains(n)));
    let md = top.map(n => nodeToMd(n)).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!md) {
      const fb = Array.from(turn.querySelectorAll('ms-prompt-chunk, .user-chunk, .turn-content')).filter(n => !n.closest(THOUGHT_ALL_SEL) && !n.closest('[data-pico]'));
      const fbTop = fb.filter(n => !fb.some(o => o !== n && o.contains(n)));
      md = fbTop.map(n => nodeToMd(n)).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    }
    return md;
  }

  const THOUGHT_ALL_SEL = 'ms-thought-chunk, ms-thinking-chunk, ms-collapsible-thought-chunk, ms-thought-summary, [data-thought], [class*="thought-chunk" i], [class*="thinking-chunk" i], [class*="thoughts-container" i], [class*="thought-container" i], [class*="thought-panel" i], [class*="thought-wrapper" i], [class*="model-thought" i], [class*="thinking-block" i]';


  // ==================== KHO LỆNH GOOGLE SHEETS & CẬP NHẬT PHIÊN BẢN ====================
  function normExternalUrl(raw) {
    const s = String(raw || '').trim();
    if (!s || /^javascript:/i.test(s)) return '';
    return /^https?:\/\//i.test(s) ? s : 'https://' + s;
  }

  function normalizeSheetUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const m = s.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (m && !/\/pub\b/.test(s) && !/format=csv|output=csv/.test(s)) {
      const gid = (s.match(/gid=(\d+)/) || [])[1];
      return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv` + (gid ? `&gid=${gid}` : '');
    }
    return s;
  }

  function parseCSV(csvText) {
    const rows = []; let row = [], cell = '', inQ = false;
    for (let i = 0; i < csvText.length; i++) {
      const ch = csvText[i];
      if (inQ) {
        if (ch === '"' && csvText[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cell += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { row.push(cell); cell = ''; }
        else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else if (ch !== '\r') cell += ch;
      }
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function fetchSheetText(url) {
    const reqOne = u => new Promise((resolve, reject) => {
      const bust = `${u}${u.includes('?') ? '&' : '?'}_t=${Date.now()}`;
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET', url: bust, timeout: 15000, anonymous: true,
          onload: res => (res.status >= 200 && res.status < 400 && res.responseText) ? resolve(res.responseText) : reject(new Error('Lỗi HTTP ' + res.status)),
          onerror: () => reject(new Error('Không kết nối được Google Sheets')),
          ontimeout: () => reject(new Error('Hết thời gian chờ'))
        });
      } else {
        fetch(bust, { credentials: 'omit' })
          .then(r => { if (!r.ok) throw new Error('Lỗi HTTP ' + r.status); return r.text(); })
          .then(resolve, reject);
      }
    });
    const m = String(url || '').match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)\/export/);
    if (!m) return reqOne(url);
    const gid = (String(url).match(/gid=(\d+)/) || [])[1];
    const gviz = `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv&headers=0` + (gid ? `&gid=${gid}` : '');
    return reqOne(gviz).then(txt => (/^\s*<!doctype html/i.test(txt) ? reqOne(url) : txt)).catch(() => reqOne(url));
  }

  function parseTwoColSheet(csv) {
    if (/^\s*<!doctype html/i.test(csv)) throw new Error('Link Google Sheets chưa mở công khai!');
    const rows = parseCSV(csv).filter(r => r.some(c => c.trim())), out = [];
    for (let i = 0; i < rows.length; i++) {
      const colA = (rows[i][0] || '').trim(), colB = (rows[i][1] || '').trim();
      if (i === 0 && /^(tên lệnh|ten lenh|name|title|lệnh|lenh)$/i.test(colA) && /^(nội dung|noi dung|content|prompt|text)$/i.test(colB)) continue;
      if (colA && colB) out.push({ name: colA, text: colB });
    }
    return out;
  }

  async function syncCmdSheet(which, silent = false) {
    const rawUrl = which === 'main' ? GRIM_CMD_SHEET_URL : CFG.userSheetUrl;
    const url = normalizeSheetUrl(rawUrl);
    if (!url) { if (!silent) showToast('Chưa có link Google Sheets!'); return false; }
    try {
      if (!silent) showToast('🔄 Đang đồng bộ Share lệnh...');
      const parsed = parseTwoColSheet(await fetchSheetText(url));
      if (which === 'main') {
        SHEET_CMDS = parsed;
        Store.set('grim_sheetCmds_v2', SHEET_CMDS);
      } else {
        USER_SHEET_CMDS = parsed;
        Store.set('grim_userSheetCmds_v1', USER_SHEET_CMDS);
      }
      if (!silent) showToast(`✓ Đã đồng bộ ${parsed.length} lệnh!`);
      if (qaOpen && qaTab === 'lib') renderShortcutBody();
      return true;
    } catch (e) {
      if (!silent) showToast('Lỗi đồng bộ: ' + (e.message || e));
      return false;
    }
  }

  const UPD_CHECK_MS = 12 * 60 * 60 * 1000;
  const updState = (() => {
    const raw = Store.get('grim_ghUpd_' + THEME_ID, null);
    return {
      lastCheck: (raw && +raw.lastCheck) || 0,
      latest: (raw && raw.latest && typeof raw.latest === 'object') ? raw.latest : null,
      dismissedVer: (raw && raw.dismissedVer) ? String(raw.dismissedVer) : ''
    };
  })();
  const saveUpdState = () => Store.set('grim_ghUpd_' + THEME_ID, updState);

  function fetchRawGitHub(url) {
    const bust = `${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`;
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET', url: bust, timeout: 15000, anonymous: true,
          onload: res => (res.status >= 200 && res.status < 400 && typeof res.responseText === 'string')
            ? resolve(res.responseText)
            : reject(new Error('HTTP ' + res.status)),
          onerror: () => reject(new Error('Không kết nối được GitHub')),
          ontimeout: () => reject(new Error('Hết thời gian chờ GitHub'))
        });
      } else {
        fetch(bust, { credentials: 'omit', cache: 'no-store' })
          .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
          .then(resolve, reject);
      }
    });
  }

  function isNewerVer(remote, cur) {
    const a = String(remote || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
    const b = String(cur || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    }
    return false;
  }

  function parseGitHubScriptMeta(rawText) {
    const head = String(rawText || '').slice(0, 3500);
    const verM = head.match(/^\/\/\s*@version\s+([^\s]+)/m);
    const descM = head.match(/^\/\/\s*@description\s+([^\r\n]+)/m);
    return { version: verM ? verM[1].trim().replace(/^v/i, '') : '', url: GH_SCRIPT_URL, note: descM ? descM[1].trim() : '' };
  }

  function hideUpdateBar() { const b = document.getElementById('grim-upd-bar'); if (b) b.remove(); }

  let updModal = null;
  function openUpdateModal(info) {
    if (updModal) updModal.remove();
    const link = (info && info.url) ? info.url : GH_SCRIPT_URL;
    updModal = h('div', { className: 'grim-submodal-backdrop open', 'data-pico': '1' },
      h('div', { className: 'grim-book-shell', style: 'width:min(420px,94vw);' },
        h('div', { className: 'grim-book-cover' },
          h('div', { className: 'grim-book-page' },
            h('div', { className: 'grim-page-head' },
              h('span', {}, `Grimoire có bản mới v${info.version}`),
              h('button', { className: 'grim-close-x', type: 'button', textContent: '✕', on: { click: () => updModal.remove() } })
            ),
            h('div', { className: 'grim-page-body' },
              h('div', { className: 'grim-card' },
                h('div', { style: 'font-size:12px;font-weight:800;margin-bottom:6px;' }, `Phiên bản mới trên GitHub: v${info.version} (Đang cài: v${APP_VER})`),
                info.note ? h('div', { style: 'font-size:11.5px;line-height:1.5;white-space:pre-wrap;padding:8px;border-radius:6px;border:1px dashed currentColor;opacity:0.9;' }, info.note) : null,
                h('div', { style: 'font-size:10.5px;opacity:0.78;margin-top:6px;' }, 'Tampermonkey / Stay sẽ tự cài đè bản mới khi bạn bấm nút bên dưới.')
              )
            ),
            h('div', { className: 'grim-page-foot' },
              h('button', {
                className: 'grim-btn', style: 'flex:1;', type: 'button', textContent: 'Để sau',
                on: { click: () => { updState.dismissedVer = info.version; saveUpdState(); hideUpdateBar(); updModal.remove(); } }
              }),
              h('a', {
                className: 'grim-save-btn', href: link, target: '_blank', rel: 'noopener noreferrer',
                style: 'flex:1;text-align:center;text-decoration:none;display:inline-block;',
                on: { click: () => updModal.remove() }
              }, 'Cập nhật ngay ↗')
            )
          )
        )
      )
    );
    updModal.addEventListener('pointerdown', e => { if (e.target === updModal) updModal.remove(); });
    document.body.append(updModal);
  }

  function showUpdateBar(info) {
    if (!info || !isNewerVer(info.version, APP_VER)) { hideUpdateBar(); return; }
    if (updState.dismissedVer === info.version) { hideUpdateBar(); return; }
    hideUpdateBar();
    const bar = h('div', { id: 'grim-upd-bar', 'data-pico': '1' },
      h('span', {}, `Grimoire đã có bản mới v${info.version}`),
      h('button', { className: 'grim-btn on', style: 'padding:3px 9px;font-size:11px;', type: 'button', textContent: 'Cập nhật', on: { click: () => openUpdateModal(info) } }),
      h('button', {
        className: 'grim-btn', style: 'padding:3px 7px;font-size:11px;', type: 'button', title: 'Ẩn thông báo bản này', textContent: '✕',
        on: { click: () => { updState.dismissedVer = info.version; saveUpdState(); hideUpdateBar(); } }
      })
    );
    document.body.append(bar);
  }

  async function checkGrimUpdate(silent = false) {
    try {
      if (!silent) showToast('Đang kiểm tra bản mới trên GitHub...');
      const raw = await fetchRawGitHub(GH_SCRIPT_URL);
      const info = parseGitHubScriptMeta(raw);
      updState.lastCheck = Date.now();
      if (info.version) updState.latest = info;
      saveUpdState();
      if (info.version && isNewerVer(info.version, APP_VER)) {
        if (!silent) { updState.dismissedVer = ''; saveUpdState(); openUpdateModal(info); }
        showUpdateBar(info);
      } else {
        hideUpdateBar();
        if (!silent) showToast(`✓ Bạn đang dùng Grimoire mới nhất v${APP_VER}!`);
      }
    } catch (e) {
      if (!silent) showToast('Không kiểm tra được GitHub: ' + (e.message || e));
    }
  }

  function initUpdateCheck() {
    if (updState.latest && isNewerVer(updState.latest.version, APP_VER)) showUpdateBar(updState.latest);
    if (Date.now() - updState.lastCheck >= UPD_CHECK_MS) checkGrimUpdate(true);
  }

  let thBusy = false;
  const turnKinds = new Map();

  function turnKey(turn) {
    if (turn.id) return turn.id;
    if (!turn.dataset.grimTurnKey) {
      const txt = (turn.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      let hv = 0;
      for (let i = 0; i < txt.length; i++) hv = ((hv << 5) - hv + txt.charCodeAt(i)) | 0;
      const idx = Array.from(document.querySelectorAll('ms-chat-turn')).indexOf(turn);
      turn.dataset.grimTurnKey = 't-' + Math.abs(hv).toString(36) + '-' + idx;
    }
    return turn.dataset.grimTurnKey;
  }

  function getThoughtRoot(turn) {
    if (!turn) return null;
    const direct = turn.querySelector(THOUGHT_ALL_SEL);
    if (direct && !direct.closest('[data-pico]')) return direct;
    const btns = Array.from(turn.querySelectorAll("mat-expansion-panel-header, summary, button, [role='button']"));
    for (const b of btns) {
      if (b.closest('[data-pico], .actions-container, ms-code-block')) continue;
      const cleanT = (b.textContent || '')
        .replace(/\b(auto_awesome|spark|sparkles|psychology|lightbulb|tips_and_updates|keyboard_arrow_\w+|expand_\w+|chevron_\w+|arrow_drop_\w+)\b/gi, ' ')
        .replace(/[✦✧⌄⌃▾▴▸◂▼▲]/g, ' ')
        .replace(/\s+/g, ' ').trim();
      if (cleanT.length <= 72 && /^(?:thoughts?(?:\s+for\b.*|\s+\d+(?:\.\d+)?\s*(?:s|sec|seconds|giây))?|thinking(?:\s+process|\s*\.+|\s+for\b.*)?|(?:expand|show|hide)\s+.*(?:thoughts?|thinking)|suy nghĩ.*|đã suy nghĩ.*)$/i.test(cleanT)) {
        return b.closest('ms-thought-chunk, ms-thinking-chunk, mat-accordion, mat-expansion-panel, details, [class*="thought" i], [class*="thinking" i]') || b.parentElement;
      }
    }
    return null;
  }

  function hasNativeTurnRendered(turn) {
    if (!turn || !turn.isConnected) return false;
    if (getThoughtRoot(turn) || turn.querySelector('ms-chunk-editor, textarea:not([data-pico])')) return true;
    const chunks = Array.from(turn.querySelectorAll('ms-text-chunk, ms-cmark-node, ms-prompt-chunk, ms-code-block, img, video, audio, ms-file-chunk, ms-media-chunk, .turn-content'));
    for (const c of chunks) {
      if (c.closest('[data-pico]')) continue;
      if (/^(IMG|VIDEO|AUDIO)$/.test(c.tagName)) return true;
      if ((c.textContent || '').trim().length > 0) return true;
    }
    const ct = turn.querySelector('.chat-turn-container, .turn-container');
    if (ct) {
      for (const n of ct.querySelectorAll('div, span, p')) {
        if (n.closest('[data-pico], .author-label, .actions-container')) continue;
        if ((n.textContent || '').trim().length > 0) return true;
      }
    }
    return false;
  }

  function classifyTurn(t) {
    const isUser = t.matches('.chat-turn-container.user, [data-turn-role="User"]') || !!t.querySelector('.chat-turn-container.user, [data-turn-role="User"]');
    const thRoot = isUser ? null : getThoughtRoot(t);
    const hasThought = !!thRoot;
    const hasText = Array.from(t.querySelectorAll('ms-text-chunk, ms-cmark-node, ms-code-block, img, video, audio, ms-file-chunk, ms-media-chunk')).some(n => {
      if (n.closest('[data-pico]') || n.closest(THOUGHT_ALL_SEL)) return false;
      if (thRoot && thRoot.contains(n)) return false;
      return /^(IMG|VIDEO|AUDIO)$/.test(n.tagName) || (n.textContent || '').trim().length > 0;
    });
    const isThoughtOnly = !isUser && !hasText && hasThought;
    t.classList.toggle('pico-user', isUser);
    t.classList.toggle('grim-is-thought', isThoughtOnly);
    if (thRoot) thRoot.setAttribute('data-grim-th', '1');
    t.classList.toggle('pico-thought-only', isThoughtOnly && !!CFG.zenMode);
    const key = turnKey(t);
    if (isUser) turnKinds.set(key, 'u');
    else if (isThoughtOnly) turnKinds.set(key, 't');
    else if (hasText) turnKinds.set(key, 'm');
    return { isUser, hasText, hasThought, isThoughtOnly, thRoot };
  }

  function isTurnThoughtOnly(t, forceRecheck = false) {
    if (!t) return false;
    const key = turnKey(t);
    if (!forceRecheck) {
      if (t.classList.contains('grim-is-thought') || t.classList.contains('pico-thought-only') || t.classList.contains('y2k-is-thought')) return true;
      const cached = turnKinds.get(key);
      if (cached === 't') return true;
      if (cached === 'u') return false;
    }
    const isUser = t.matches('.chat-turn-container.user, [data-turn-role="User"]') || !!t.querySelector('.chat-turn-container.user, [data-turn-role="User"]');
    if (isUser) {
      t.classList.remove('grim-is-thought');
      turnKinds.set(key, 'u');
      return false;
    }
    const thRoot = getThoughtRoot(t);
    if (!thRoot) {
      t.classList.remove('grim-is-thought');
      if (hasNativeTurnRendered(t)) turnKinds.set(key, 'm');
      return false;
    }
    const hasText = Array.from(t.querySelectorAll('ms-text-chunk, ms-cmark-node, ms-code-block, img, video, audio, ms-file-chunk, ms-media-chunk')).some(n => {
      if (n.closest('[data-pico]') || n.closest(THOUGHT_ALL_SEL)) return false;
      if (thRoot.contains(n)) return false;
      return /^(IMG|VIDEO|AUDIO)$/.test(n.tagName) || (n.textContent || '').trim().length > 0;
    });
    const isTh = !hasText;
    t.classList.toggle('grim-is-thought', isTh);
    t.classList.toggle('pico-thought-only', isTh && !!CFG.zenMode);
    turnKinds.set(key, isTh ? 't' : 'm');
    return isTh;
  }

  function wakeTurnNativeActions(turn) {
    const targets = [
      turn,
      turn.querySelector('.chat-turn-container'),
      turn.querySelector('.turn-container'),
      turn.querySelector('.actions-container'),
      turn.querySelector('ms-chat-turn-options')
    ].filter(Boolean);
    for (const elNode of targets) {
      for (const ev of ['pointerenter', 'pointerover', 'mouseenter', 'mouseover', 'mousemove']) {
        try { elNode.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window })); } catch (e) {}
      }
    }
  }

  async function triggerTurnMenuAction(turn, itemRegex, fallbackMsg) {
    wakeTurnNativeActions(turn); await sleep(80);
    const moreBtn = turn.querySelector('ms-chat-turn-options button') ||
      Array.from(turn.querySelectorAll('button')).find(b => !b.closest('[data-pico]') && /more_vert|more options|more actions|tùy chọn/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')));
    if (!moreBtn) { if (fallbackMsg) showToast(fallbackMsg); return false; }
    moreBtn.click();
    let target = null;
    for (let i = 0; i < 24; i++) {
      await sleep(50);
      target = Array.from(document.querySelectorAll('.cdk-overlay-container [role="menuitem"], .cdk-overlay-container .mat-mdc-menu-item'))
        .find(m => itemRegex.test((m.textContent || '') + ' ' + (m.getAttribute('aria-label') || '')));
      if (target) break;
    }
    if (target) { target.click(); return true; }
    const bd = document.querySelector('.cdk-overlay-backdrop');
    if (bd) bd.click();
    if (fallbackMsg) showToast(fallbackMsg);
    return false;
  }

  async function actionEditTurn(turn) {
    hideTapTurnBar();
    wakeTurnNativeActions(turn); await sleep(50);
    const btn = turn.querySelector('button.toggle-edit-button') ||
      Array.from(turn.querySelectorAll('button')).find(b => !b.closest('[data-pico]') && /\bedit\b|stop editing|chỉnh sửa/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')));
    if (btn) btn.click();
    else await triggerTurnMenuAction(turn, /\bedit\b|chỉnh sửa/i, 'Không mở được trình sửa.');
    setTimeout(() => { if (turn && turn.isConnected) syncTurnFooter(turn, classifyTurn(turn)); }, 120);
    setTimeout(() => { if (turn && turn.isConnected) syncTurnFooter(turn, classifyTurn(turn)); }, 350);
  }

  async function actionCopyTurn(turn) {
    const md = extractTurnMarkdown(turn);
    if (md) { await copyTextSafe(md, '✓ Đã copy nội dung!'); return; }
    await triggerTurnMenuAction(turn, /copy as markdown|markdown|copy/i, 'Không có nội dung để copy.');
  }

  async function actionReloadTurn(turn) {
    if (isModelGenerating()) { showToast('AI đang trả lời — đợi xong rồi Reload!'); return; }
    wakeTurnNativeActions(turn); await sleep(60);
    const btn = turn.querySelector('button.rerun-button, button[aria-label*="Rerun" i], button[aria-label*="Regenerate" i]') ||
      Array.from(turn.querySelectorAll('button')).find(b =>
        !b.closest('[data-pico], ms-code-block') &&
        /\b(rerun|re-run|regenerate|retry|refresh|replay)\b|tạo lại|chạy lại|thử lại/i.test(
          (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '') + ' ' + (b.textContent || '')
        )
      );
    if (btn && !btn.disabled) {
      resetGenTimer();
      btn.click();
      playSound('send');
      showToast('🔄 Đang tạo lại phản hồi...');
      return;
    }
    const ok = await triggerTurnMenuAction(turn, /\b(rerun|re-run|regenerate|retry)\b|tạo lại|chạy lại|thử lại/i, 'Không thấy nút Reload ở lượt này.');
    if (ok) {
      playSound('send');
      showToast('🔄 Đang tạo lại phản hồi...');
    }
  }

  async function actionBranchTurn(turn) {
    if (isModelGenerating()) { showToast('AI đang trả lời — đợi xong rồi Rẽ nhánh!'); return; }
    wakeTurnNativeActions(turn); await sleep(60);
    const btn = turn.querySelector('button[aria-label*="Branch" i], button[mattooltip*="Branch" i]') ||
      Array.from(turn.querySelectorAll('button')).find(b =>
        !b.closest('[data-pico], ms-code-block') &&
        /\b(branch|call_split|fork)\b|rẽ nhánh/i.test(
          (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '') + ' ' + (b.textContent || '')
        )
      );
    if (btn && !btn.disabled) {
      btn.click();
      playSound('send');
      showToast('🌿 Đang rẽ nhánh cuộc trò chuyện...');
      return;
    }
    const ok = await triggerTurnMenuAction(turn, /\bbranch(?:\s+from\s+here)?\b|fork|call_split|rẽ nhánh/i, 'Không thấy nút Rẽ nhánh (Branch) ở lượt này.');
    if (ok) {
      playSound('send');
      showToast('🌿 Đang rẽ nhánh cuộc trò chuyện...');
    }
  }

  async function actionDeleteTurn(turn, ask = true) {
    if (ask && !confirm('Xoá tin nhắn này khỏi cuộc trò chuyện?')) return;
    const ok = await triggerTurnMenuAction(turn, /\bdelete\b|xóa|xoá/i, 'Không thấy nút Xoá.');
    if (ok) {
      await sleep(220);
      const cf = Array.from(document.querySelectorAll('.mat-mdc-dialog-container button, .cdk-overlay-container [role="dialog"] button'))
        .find(b => /\bdelete\b|confirm|xóa|xoá|đồng ý/i.test(b.textContent || '') && !/cancel|hủy/i.test(b.textContent || ''));
      if (cf) cf.click();
    }
  }

  function makeSvgIcon(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    const add = (tag, attrs) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      s.appendChild(n);
    };
    if (name === 'edit') {
      add('path', { d: 'M4 20h4L19 9l-4-4L4 16v4z' });
      add('path', { d: 'M13 7l4 4' });
    } else if (name === 'copy') {
      add('rect', { x: '9', y: '9', width: '11', height: '11', rx: '2' });
      add('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' });
    } else if (name === 'reload') {
      add('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' });
      add('path', { d: 'M21 3v6h-6' });
    } else if (name === 'branch') {
      add('circle', { cx: '6', cy: '6', r: '2.5' });
      add('circle', { cx: '18', cy: '6', r: '2.5' });
      add('circle', { cx: '6', cy: '18', r: '2.5' });
      add('path', { d: 'M6 8.5v7M18 8.5c0 4-3 5.5-12 5.5' });
    } else if (name === 'speaker') {
      add('path', { d: 'M11 5L6 9H2v6h4l5 4V5z' });
      add('path', { d: 'M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12' });
    } else if (name === 'trash') {
      add('path', { d: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6' });
    } else if (name === 'bookmark') {
      add('path', { d: 'M6 4h12v17l-6-4-6 4V4z' });
    } else if (name === 'image') {
      add('rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' });
      add('circle', { cx: '8.5', cy: '10', r: '1.5' });
      add('path', { d: 'M21 16l-5-5-7 7' });
    } else if (name === 'more') {
      add('circle', { cx: '12', cy: '5.5', r: '1.4', fill: 'currentColor', stroke: 'none' });
      add('circle', { cx: '12', cy: '12', r: '1.4', fill: 'currentColor', stroke: 'none' });
      add('circle', { cx: '12', cy: '18.5', r: '1.4', fill: 'currentColor', stroke: 'none' });
    }
    return s;
  }


  function makeCatTurnNoSvg() {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
        for (const [cx, cy, r] of [[7,9,2.1],[10.5,6.2,2.1],[14.2,6.5,2.1],[17.3,9.5,2]]) {
          const c = document.createElementNS(NS, 'circle');
          c.setAttribute('cx', cx); c.setAttribute('cy', cy); c.setAttribute('r', r);
          s.appendChild(c);
        }
        const pad = document.createElementNS(NS, 'path');
        pad.setAttribute('d', 'M12 11c-3.1 0-5.4 2.2-5.4 4.7 0 1.8 1.4 3 3.2 3 1 0 1.6-.4 2.2-.4s1.2.4 2.2.4c1.8 0 3.2-1.2 3.2-3 0-2.5-2.3-4.7-5.4-4.7z');
        s.appendChild(pad);
    return s;
  }


  function makeY2kTurnNoSvg() {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    // Icon người + mũi tên gửi tin nhắn giống hình 3
    const head = document.createElementNS(NS, 'circle');
    head.setAttribute('cx', '8'); head.setAttribute('cy', '8'); head.setAttribute('r', '3');
    head.setAttribute('fill', '#ffffff'); head.setAttribute('stroke', '#0f172a'); head.setAttribute('stroke-width', '1.8');
    const body = document.createElementNS(NS, 'path');
    body.setAttribute('d', 'M3.5 19c0-3 2-5 4.5-5s4.5 2 4.5 5z');
    body.setAttribute('fill', '#ffffff'); body.setAttribute('stroke', '#0f172a'); body.setAttribute('stroke-width', '1.8');
    const arr = document.createElementNS(NS, 'path');
    arr.setAttribute('d', 'M13 10h5V7.5l4.5 4-4.5 4V13h-5z');
    arr.setAttribute('fill', '#4ade80'); arr.setAttribute('stroke', '#0f172a'); arr.setAttribute('stroke-width', '1.4');
    s.appendChild(head); s.appendChild(body); s.appendChild(arr);
    return s;
  }


  let _lastBadgeSig = '';
  function syncTurnNumberBadges(turns, force = false) {
    if (!turns || !turns.length) return;
    const skin = CFG.skin || 'grimoire';
    const subTag = skin === 'dreamcore' ? CFG.dreamcore.branch : '';
    const sig = skin + '|' + subTag + '|' + turns.length + '|' + (CFG.showTurnNo ? 1 : 0) + '|' + (CFG.antiLag ? 1 : 0) + '|' + (antiLagSessionAuto ? 1 : 0) + '|' + (antiLagTempAll ? 1 : 0) + '|' + antiLagExtra + '|' + (_wasRunning ? 1 : 0);
    if (!force && sig === _lastBadgeSig) return;
    _lastBadgeSig = sig;
    const sk = getSkin();
    let num = 0, uNum = 0;
    for (let i = 0; i < turns.length; i++) {
      const t = turns[i];
      const isLast = (i === turns.length - 1);
      const isUser = t.classList.contains('pico-user') || t.matches('.chat-turn-container.user, [data-turn-role="User"]') || !!t.querySelector('.chat-turn-container.user, [data-turn-role="User"]');
      const isTh = !isUser && (
        t.classList.contains('grim-is-thought') ||
        t.classList.contains('y2k-is-thought') ||
        t.classList.contains('pico-thought-only') ||
        isTurnThoughtOnly(t, isLast || !turnKinds.has(turnKey(t)))
      );
      if (sk.onTurnBadgePass) sk.onTurnBadgePass(t, { isUser, isTh, aiNum: num, uNum });
      let badge = t.querySelector(':scope > .grim-turn-no');
      if (isUser) { uNum++; if (badge) badge.remove(); continue; }
      if (isTh || t.classList.contains('pico-pruned')) {
        if (badge) badge.remove();
        continue;
      }
      if (isLast && _wasRunning && !hasNativeTurnRendered(t)) {
        if (badge) badge.remove();
        continue;
      }
      num++;
      if (!CFG.showTurnNo) {
        if (badge) badge.remove();
        continue;
      }
      if (badge && badge.dataset.skin !== skin) { badge.remove(); badge = null; }
      if (sk.syncTurnNoBadge) {
        sk.syncTurnNoBadge(t, badge, num);
      } else {
        const numStr = num < 10 ? '0' + num : String(num);
        if (!badge || !badge.querySelector(':scope > .grim-turn-no-body')) {
          if (badge) badge.remove();
          badge = h('div', { className: 'grim-turn-no', 'data-pico': '1', 'data-skin': skin, 'aria-hidden': 'true' },
            h('div', { className: 'grim-turn-no-body' },
              h('span', { className: 'grim-turn-no-num' }, numStr),
              h('span', { className: 'grim-turn-no-sub' }, 'CHAT')
            )
          );
          t.append(badge);
        } else {
          const sp = badge.querySelector('.grim-turn-no-num');
          if (sp && sp.textContent !== numStr) sp.textContent = numStr;
        }
      }
    }
  }

  let tapActEl = null, tapActTurn = null;
  function hideTapTurnBar() {
    tapActTurn = null;
    if (tapActEl) tapActEl.classList.remove('is-open', 'is-menu-open', 'is-menu-up');
  }
  function closeAllTurnMenus(exceptEl = null) {
    document.querySelectorAll('.grim-turn-head.is-menu-open').forEach(el => {
      if (el !== exceptEl) el.classList.remove('is-menu-open');
    });
    if (tapActEl && tapActEl !== exceptEl) tapActEl.classList.remove('is-menu-open');
  }
  function showTapTurnBar(turn, clientX, clientY) {
    if (!turn || !hasNativeTurnRendered(turn) || CFG.zenMode || CFG.showTurnActions === false || GRIM_PAUSED) return;
    const isTh = isTurnThoughtOnly(turn, false);
    const isEditing = !!turn.querySelector('ms-chunk-editor, textarea:not([data-pico])');
    const isSpk = !!(ttsActiveTurn && ttsActiveTurn === turn);
    tapActTurn = turn;
    if (!tapActEl) {
      tapActEl = h('div', { id: 'grim-tap-act', 'data-pico': '1', role: 'toolbar', 'aria-label': 'Thao tác phản hồi' });
      document.body.append(tapActEl);
    }
    const mkTapBtn = (ico, lbl, title, cls, fn) => h('button', {
      className: 'grim-head-btn' + (lbl ? '' : ' is-icon-only') + (cls ? ' ' + cls : ''), type: 'button', title, 'aria-label': title,
      on: { click: e => { e.stopPropagation(); hideTapTurnBar(); fn(); } }
    }, makeSvgIcon(ico), lbl ? h('span', {}, lbl) : null);

    const mkTapMi = (ico, lbl, cls, fn) => h('button', {
      className: 'grim-head-mi' + (cls ? ' ' + cls : ''), type: 'button',
      on: { click: e => { e.stopPropagation(); hideTapTurnBar(); fn(); } }
    }, makeSvgIcon(ico), h('span', {}, lbl));

    if (isTh) {
      tapActEl.replaceChildren(
        h('div', { className: 'grim-head-wrap' },
          h('div', { className: 'grim-head-pill' },
            mkTapBtn('trash', 'Xoá', 'Xoá Thought', 'is-del', () => actionDeleteTurn(turn, true))
          )
        )
      );
    } else {
      const moreBtn = h('button', {
        className: 'grim-head-btn is-icon-only grim-head-more', type: 'button', title: 'Thêm tuỳ chọn', 'aria-label': 'Thêm tuỳ chọn',
        on: {
          click: e => {
            e.stopPropagation();
            const willOpen = !tapActEl.classList.contains('is-menu-open');
            closeAllTurnMenus(tapActEl);
            tapActEl.classList.toggle('is-menu-open', willOpen);
          }
        }
      }, makeSvgIcon('more'));

      const pill = h('div', { className: 'grim-head-pill' },
        mkTapBtn('edit', isEditing ? 'Xong' : 'Sửa', isEditing ? 'Kết thúc chỉnh sửa' : 'Chỉnh sửa', isEditing ? 'is-on' : '', () => actionEditTurn(turn)),
        mkTapBtn('copy', 'Copy', 'Copy nội dung', '', () => actionCopyTurn(turn)),
        mkTapBtn('reload', '', 'Tạo lại (Reload)', '', () => actionReloadTurn(turn)),
        mkTapBtn('trash', '', 'Xoá phản hồi', 'is-del', () => actionDeleteTurn(turn, true)),
        moreBtn
      );

      const menu = h('div', { className: 'grim-head-menu', role: 'menu' },
        TTS_API && CFG.ttsEnabled ? mkTapMi('speaker', isSpk ? 'Dừng đọc' : 'Đọc TTS', isSpk ? 'is-on' : '', () => toggleSpeakTurn(turn)) : null,
        mkTapMi('branch', 'Rẽ nhánh', '', () => actionBranchTurn(turn))
      );

      tapActEl.replaceChildren(h('div', { className: 'grim-head-wrap' }, pill, menu));
    }

    tapActEl.classList.remove('is-menu-open', 'is-menu-up');
    tapActEl.classList.add('is-open');
    const vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    const bw = tapActEl.offsetWidth || 176;
    const bh = tapActEl.offsetHeight || 28;
    const x = clamp(Math.round((clientX || vw / 2) - bw / 2), 8, Math.max(8, vw - bw - 8));
    let y = Math.round((clientY || vh / 2) - bh - 12);
    if (y < 54) y = Math.round((clientY || vh / 2) + 14);
    y = clamp(y, 50, Math.max(50, vh - bh - 82));
    tapActEl.classList.toggle('is-menu-up', y > vh - 190);
    tapActEl.style.setProperty('left', x + 'px', 'important');
    tapActEl.style.setProperty('top', y + 'px', 'important');
  }

  function syncTurnFooter(turn, info) {
    const isFramedSkin = !!getSkin().hasFramedTurns;
    turn.classList.toggle('y2k-is-thought', !!(isFramedSkin && info.isThoughtOnly));
    let topDel = turn.querySelector(':scope > .y2k-th-del-top');
    if (isFramedSkin && info.isThoughtOnly && hasNativeTurnRendered(turn)) {
      if (!topDel) {
        topDel = h('button', {
          className: 'y2k-th-del-top', type: 'button', 'data-pico': '1', title: 'Xoá khối Thought này',
          textContent: '✕ Xoá Thought',
          on: { click: e => { e.stopPropagation(); actionDeleteTurn(turn, true); } }
        });
        turn.append(topDel);
      }
    } else if (topDel) {
      topDel.remove();
    }

    let hd = turn.querySelector(':scope > .grim-turn-head');
    let ft = turn.querySelector(':scope > .grim-turn-foot');
    if (!hasNativeTurnRendered(turn) || (isFramedSkin && info.isThoughtOnly)) {
      if (hd) hd.remove();
      if (ft) ft.remove();
      return;
    }
    const wantThMode = info.isThoughtOnly ? '1' : '0';
    const wantBox = isFramedSkin ? '1' : '0';
    if (hd && hd.dataset.thOnly !== wantThMode) { hd.remove(); hd = null; }
    if (ft && (ft.dataset.thOnly !== wantThMode || ft.dataset.box !== wantBox)) { ft.remove(); ft = null; }

    if (!hd) {
      const mkHeadBtn = (ico, title, cls, fn) => h('button', {
        className: 'grim-head-btn' + (cls ? ' ' + cls : ''), type: 'button', title, 'aria-label': title,
        on: { click: e => { e.stopPropagation(); closeAllTurnMenus(); fn(); } }
      }, makeSvgIcon(ico));

      const mkMenuItem = (ico, lbl, cls, fn) => h('button', {
        className: 'grim-head-mi' + (cls ? ' ' + cls : ''), type: 'button',
        on: { click: e => { e.stopPropagation(); closeAllTurnMenus(); fn(); } }
      }, makeSvgIcon(ico), h('span', {}, lbl));

      if (info.isThoughtOnly) {
        hd = h('div', { className: 'grim-turn-head', 'data-pico': '1', 'data-th-only': '1' },
          h('div', { className: 'grim-head-wrap' },
            h('div', { className: 'grim-head-pill' },
              mkHeadBtn('trash', 'Xoá Thought', 'is-del', () => actionDeleteTurn(turn, true))
            )
          )
        );
      } else {
        const moreBtn = h('button', {
          className: 'grim-head-btn is-icon-only grim-head-more', type: 'button', title: 'Thêm tuỳ chọn', 'aria-label': 'Thêm tuỳ chọn',
          on: {
            click: e => {
              e.stopPropagation();
              const willOpen = !hd.classList.contains('is-menu-open');
              closeAllTurnMenus(hd);
              hd.classList.toggle('is-menu-open', willOpen);
            }
          }
        }, makeSvgIcon('more'));

        const doneBtn = h('button', {
          className: 'grim-head-done', type: 'button', title: 'Kết thúc chỉnh sửa', textContent: '✓ Xong',
          on: { click: e => { e.stopPropagation(); closeAllTurnMenus(); actionEditTurn(turn); } }
        });

        const pill = h('div', { className: 'grim-head-pill' },
          doneBtn,
          mkHeadBtn('edit', 'Chỉnh sửa', 'is-icon-only grim-head-edit', () => actionEditTurn(turn)),
          mkHeadBtn('copy', 'Copy nội dung', 'is-icon-only', () => actionCopyTurn(turn)),
          mkHeadBtn('reload', 'Tạo lại (Reload)', 'is-icon-only', () => actionReloadTurn(turn)),
          mkHeadBtn('trash', 'Xoá phản hồi', 'is-icon-only is-del', () => actionDeleteTurn(turn, true)),
          moreBtn
        );

        const menu = h('div', { className: 'grim-head-menu', role: 'menu' },
          TTS_API ? mkMenuItem('speaker', 'Đọc TTS', 'grim-head-tts', () => toggleSpeakTurn(turn)) : null,
          mkMenuItem('branch', 'Rẽ nhánh', '', () => actionBranchTurn(turn))
        );

        hd = h('div', { className: 'grim-turn-head', 'data-pico': '1', 'data-th-only': '0' },
          h('div', { className: 'grim-head-wrap' }, pill, menu)
        );
      }
      const sp = turn.querySelector(':scope > .grim-turn-speaker');
      if (sp) sp.after(hd);
      else turn.prepend(hd);
    }

    if (!ft) {
      const mkBtn = (ico, lbl, title, cls, fn) => h('button', {
        className: 'grim-foot-btn' + (cls ? ' ' + cls : ''), type: 'button', title,
        on: { click: e => { e.stopPropagation(); fn(); } }
      }, makeSvgIcon(ico), h('span', {}, lbl));

      if (info.isThoughtOnly) {
        ft = h('div', { className: 'grim-turn-foot', 'data-pico': '1', 'data-th-only': '1', 'data-box': wantBox },
          mkBtn('trash', 'Xoá Thought', 'Xoá khối suy nghĩ (Thought) này', 'is-del', () => actionDeleteTurn(turn, true))
        );
      } else {
        const btns = [
          TTS_API ? mkBtn('speaker', 'Đọc', 'Đọc giọng nói (TTS) phản hồi này', 'grim-tts-btn', () => toggleSpeakTurn(turn)) : null,
          mkBtn('edit', 'Sửa', 'Chỉnh sửa phản hồi', 'grim-edit-btn', () => actionEditTurn(turn)),
          mkBtn('copy', 'Copy', 'Copy nội dung', '', () => actionCopyTurn(turn)),
          mkBtn('reload', 'Reload', 'Tạo lại / Chạy lại phản hồi này', '', () => actionReloadTurn(turn)),
          mkBtn('branch', 'Nhánh', 'Rẽ nhánh cuộc trò chuyện từ đây', '', () => actionBranchTurn(turn)),
          mkBtn('trash', 'Xoá', 'Xoá phản hồi này', 'is-del', () => actionDeleteTurn(turn, true))
        ];
        ft = h('div', { className: 'grim-turn-foot', 'data-pico': '1', 'data-th-only': '0', 'data-box': wantBox },
          isFramedSkin ? h('div', { className: 'grim-turn-foot-box' }, ...btns) : btns
        );
      }
      turn.append(ft);
    }
    if (info.isThoughtOnly) return;

    const isEditing = !!turn.querySelector('ms-chunk-editor, textarea:not([data-pico])');
    turn.classList.toggle('grim-turn-editing', isEditing);
    const editBtn = ft.querySelector('.grim-edit-btn');
    if (editBtn) {
      editBtn.classList.toggle('is-on', isEditing);
      const sp = editBtn.querySelector('span');
      if (sp) sp.textContent = isEditing ? 'Xong' : 'Sửa';
    }
    const hdEdit = hd.querySelector('.grim-head-edit');
    if (hdEdit) {
      hdEdit.classList.toggle('is-on', isEditing);
      const sp = hdEdit.querySelector('span');
      if (sp) sp.textContent = isEditing ? 'Xong chỉnh sửa' : 'Chỉnh sửa';
    }
    const isSpk = !!(ttsActiveTurn && ttsActiveTurn === turn);
    const ttsBtn = ft.querySelector('.grim-tts-btn');
    if (ttsBtn) {
      ttsBtn.style.setProperty('display', CFG.ttsEnabled ? 'inline-flex' : 'none', 'important');
      ttsBtn.classList.toggle('is-on', isSpk);
      const sp = ttsBtn.querySelector('span');
      if (sp) sp.textContent = isSpk ? 'Dừng' : 'Đọc';
    }
    const hdTts = hd.querySelector('.grim-head-tts');
    if (hdTts) {
      hdTts.style.setProperty('display', CFG.ttsEnabled ? 'flex' : 'none', 'important');
      hdTts.classList.toggle('is-on', isSpk);
      const sp = hdTts.querySelector('span');
      if (sp) sp.textContent = isSpk ? 'Dừng đọc' : 'Đọc giọng nói';
    }
  }

  // Lưu ý: KHÔNG loại trừ ms-chunk-editor ở cấp trang vì trên AI Studio, ô nhập chat chính nằm bên trong ms-chunk-editor!
  // Chỉ loại trừ ms-chat-turn (tránh chọn nhầm ô sửa lượt cũ), System Instructions, thanh bên & hộp thoại overlay.
  const NON_CHAT_INPUT_SEL = '[data-sph], #grim-modal-backdrop, .grim-submodal-backdrop, .pico-qa-panel, .pico-qa-fab, #grim-kao-panel, #grim-search-bar, ms-system-instructions, ms-system-instructions-panel, [class*="system-instruction" i], ms-right-side-panel, ms-run-settings, .right-side-panel, .cdk-overlay-container, mat-dialog-container, .mat-mdc-dialog-container, [role="dialog"], ms-chat-turn';
  let _lastChatInputEl = null;

  function findActiveInput() {
    const isVis = el => {
      if (!el || !el.isConnected || el.closest(NON_CHAT_INPUT_SEL)) return false;
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return r.width > 30 && r.height > 10 && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
    };
    if (_lastChatInputEl && isVis(_lastChatInputEl)) return _lastChatInputEl;
    const direct = Array.from(document.querySelectorAll(
      'ms-prompt-box textarea, ms-prompt-input textarea, ms-prompt-input-wrapper textarea, .prompt-box-container textarea, .prompt-input-wrapper textarea, ms-autosize-textarea textarea, textarea[aria-label*="prompt" i], textarea[placeholder*="prompt" i], textarea[placeholder*="typing" i], ms-prompt-box [contenteditable="true"][role="textbox"], ms-prompt-input [contenteditable="true"][role="textbox"], .prompt-box-container [contenteditable="true"][role="textbox"]'
    )).filter(isVis);
    if (direct.length) {
      direct.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
      _lastChatInputEl = direct[0];
      return direct[0];
    }
    const vis = Array.from(document.querySelectorAll('textarea, [contenteditable="true"][role="textbox"]')).filter(isVis);
    if (vis.length) {
      vis.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
      _lastChatInputEl = vis[0];
      return vis[0];
    }
    const fb = document.querySelector('ms-prompt-box textarea, ms-prompt-input textarea, .prompt-box-container textarea, .prompt-input-wrapper textarea, ms-autosize-textarea textarea');
    return fb && !fb.closest(NON_CHAT_INPUT_SEL) ? fb : null;
  }

  function getInputText(el) {
    if (!el) return '';
    return typeof el.value === 'string' ? el.value : (el.textContent || '');
  }

  function setInputText(el, txt) {
    if (!el) return false;
    try { el.focus({ preventScroll: true }); } catch (e) {}
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set;
      if (setter) setter.call(el, txt);
      else el.value = txt;
    } else {
      el.textContent = txt;
    }
    try {
      el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: txt }));
    } catch (e) {
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function insertAtCursor(str) {
    const ta = findActiveInput();
    if (!ta) { showToast('Chưa thấy ô nhập chat!'); return false; }
    if (ta.tagName === 'TEXTAREA' || ta.tagName === 'INPUT') {
      const s = typeof ta.selectionStart === 'number' ? ta.selectionStart : ta.value.length;
      const e = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : ta.value.length;
      const next = ta.value.slice(0, s) + str + ta.value.slice(e);
      setInputText(ta, next);
      try { ta.setSelectionRange(s + str.length, s + str.length); } catch (err) {}
    } else {
      setInputText(ta, (ta.textContent || '') + str);
    }
    return true;
  }

  function getScrollParent(sample) {
    const direct = document.querySelector('ms-autoscroll-container');
    if (direct && direct.scrollHeight > direct.clientHeight + 20) return direct;
    let cur = sample ? sample.parentElement : null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const oy = window.getComputedStyle(cur).overflowY;
      if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && cur.scrollHeight > cur.clientHeight + 20) return cur;
      cur = cur.parentElement;
    }
    return direct || document.scrollingElement || document.documentElement;
  }

  // Sửa triệt để lỗi nút ↑ / ↓ không hoạt động khi phản hồi quá dài hoặc bị ảo hóa (virtual scroll)
  function getNavigableTurns() {
    const hideTh = false;
    const hideUser = !!(CFG.zenMode && CFG.zenHideUser);
    return Array.from(document.querySelectorAll('ms-chat-turn')).filter(t => {
      if (t.classList.contains('pico-pruned') || t.classList.contains('grim-collapsed')) return false;
      if (hideTh && t.classList.contains('pico-thought-only')) return false;
      if (hideUser && t.classList.contains('pico-user')) return false;
      return true;
    });
  }

  function scrollToTurnEl(target, scroller) {
    if (!target) return;
    const isDoc = (scroller === document.documentElement || scroller === document.body);
    const sr = isDoc ? { top: 64 } : scroller.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    if (tr.height > 12) {
      const delta = tr.top - sr.top - 16;
      if (isDoc) window.scrollBy({ top: delta, behavior: 'smooth' });
      else scroller.scrollBy({ top: delta, behavior: 'smooth' });
    } else {
      // Turn đang ở ngoài vùng render ảo hóa: nhảy tức thì để GGAI dựng DOM, rồi căn lề nhẹ
      target.scrollIntoView({ block: 'start', behavior: 'auto' });
      setTimeout(() => {
        const tr2 = target.getBoundingClientRect();
        const sr2 = isDoc ? { top: 64 } : scroller.getBoundingClientRect();
        const d2 = tr2.top - sr2.top - 16;
        if (Math.abs(d2) > 8) {
          if (isDoc) window.scrollBy({ top: d2, behavior: 'smooth' });
          else scroller.scrollBy({ top: d2, behavior: 'smooth' });
        }
      }, 90);
    }
  }

  let lastStepIdx = -1, lastStepTs = 0, lastStepScrollY = -1;
  function stepTurn(dir) {
    const turns = getNavigableTurns();
    if (!turns.length) return;
    const scroller = getScrollParent(turns[0]);
    const isDoc = (scroller === document.documentElement || scroller === document.body);
    const sr = isDoc ? { top: 64, height: window.innerHeight } : scroller.getBoundingClientRect();
    const curScrollY = isDoc ? window.scrollY : scroller.scrollTop;
    const anchorY = sr.top + 32;

    let curIdx = -1;
    // Nếu vừa bấm nút lên/xuống liên tiếp (trong 2.5s) thì bước thẳng từ vị trí vừa nhảy để không bao giờ bị kẹt ở lượt ngắn
    if (lastStepIdx >= 0 && lastStepIdx < turns.length && (Date.now() - lastStepTs < 2500) && Math.abs(curScrollY - lastStepScrollY) < 900) {
      curIdx = lastStepIdx;
    } else {
      for (let i = 0; i < turns.length; i++) {
        const r = turns[i].getBoundingClientRect();
        if (r.height > 6 && r.top <= anchorY + 10 && r.bottom >= anchorY - 6) {
          curIdx = i;
          break;
        }
      }
      if (curIdx === -1) {
        let best = Infinity;
        for (let i = 0; i < turns.length; i++) {
          const r = turns[i].getBoundingClientRect();
          if (r.height <= 0 && r.top === 0) continue;
          const d = Math.abs(r.top - anchorY);
          if (d < best) { best = d; curIdx = i; }
        }
        if (curIdx === -1) curIdx = turns.length - 1;
      }
    }

    let nextIdx = clamp(curIdx + dir, 0, turns.length - 1);
    // Nếu lượt đích đã nằm ngay tại mép trên (chênh < 14px) thì tự tiến thêm 1 lượt nữa
    const nr = turns[nextIdx] ? turns[nextIdx].getBoundingClientRect() : null;
    if (nr && nr.height > 6 && Math.abs(nr.top - (sr.top + 16)) < 14 && nextIdx + dir >= 0 && nextIdx + dir < turns.length) {
      nextIdx += dir;
    }

    if (nextIdx === curIdx) {
      showToast(dir < 0 ? 'Đã ở lượt đầu tiên' : 'Đã ở lượt cuối cùng', 1200);
      return;
    }

    lastStepIdx = nextIdx;
    lastStepTs = Date.now();
    lastStepScrollY = curScrollY;
    scrollToTurnEl(turns[nextIdx], scroller);
    setTimeout(() => { lastStepScrollY = isDoc ? window.scrollY : scroller.scrollTop; }, 350);
  }

  function attachDrag(handleEl, targetEl, getPos, setPos, onTap) {
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0, moved = false;
    handleEl.addEventListener('pointerdown', e => {
      if (e.target.closest('button:not(.pico-qa-fab):not(#grim-fab), input, select')) return;
      dragging = true; moved = false;
      const cur = getPos();
      ox = cur.x; oy = cur.y;
      sx = e.clientX - ox;
      sy = e.clientY - oy;
      try { handleEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    handleEl.addEventListener('pointermove', e => {
      if (!dragging) return;
      const nx = e.clientX - sx, ny = e.clientY - sy;
      if (!moved && Math.abs(nx - ox) <= 4 && Math.abs(ny - oy) <= 4) return;
      moved = true;
      const cx = clamp(nx, 6, window.innerWidth - 44);
      const cy = clamp(ny, 6, window.innerHeight - 44);
      targetEl.style.setProperty('left', cx + 'px', 'important');
      targetEl.style.setProperty('top', cy + 'px', 'important');
      setPos(cx, cy, false);
    });
    handleEl.addEventListener('pointerup', e => {
      if (!dragging) return;
      dragging = false;
      try { handleEl.releasePointerCapture(e.pointerId); } catch (err) {}
      if (moved) {
        const r = targetEl.getBoundingClientRect();
        setPos(Math.round(r.left), Math.round(r.top), true);
      } else if (onTap) {
        onTap();
      }
    });
  }


  // ==================== BẢNG GỘP SHORTCUT & KAOMOJI (KHÔNG OOC: KAOMOJI · LỆNH SYS · SHARE LỆNH · LINK) ====================
  let qaPanelEl = null, qaBodyWrap = null, qaOpen = false, qaPanelPos = null;
  let qaTab = 'kao', oocEditMode = false, libSearch = '', kaoCat = 'vui', kaoSearch = '';
  let qaTabKaoBtn = null, qaTabSysBtn = null, qaTabLibBtn = null, qaTabLinkBtn = null, qaEditBtn = null;
  let kaoQuickBtnEl = null;

  function makeQaLineSvg(kind) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const add = (tag, attrs) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      s.appendChild(n);
    };
    if (kind === 'kaoqa') {
      add('circle', { cx: '12', cy: '12', r: '9' });
      add('circle', { cx: '9', cy: '10', r: '0.9' });
      add('circle', { cx: '15', cy: '10', r: '0.9' });
      add('path', { d: 'M8.5 14.2c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2' });
    } else if (kind === 'up') {
      add('line', { x1: '12', y1: '19', x2: '12', y2: '5' });
      add('polyline', { points: '6 11 12 5 18 11' });
    } else if (kind === 'down') {
      add('line', { x1: '12', y1: '5', x2: '12', y2: '19' });
      add('polyline', { points: '6 13 12 19 18 13' });
    } else if (kind === 'edit') {
      add('path', { d: 'M12 20h9' });
      add('path', { d: 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z' });
    } else if (kind === 'close') {
      add('line', { x1: '6', y1: '6', x2: '18', y2: '18' });
      add('line', { x1: '18', y1: '6', x2: '6', y2: '18' });
    }
    return s;
  }

  // ==================== BỘ QUÉT & NHẬP LỆNH TƯƠNG TÁC TỪ SYSTEM INSTRUCTIONS (0 TOKEN + NHỜ AI QUÉT) ====================
  let _awaitingAiSysScan = false, _awaitingSysScanBaseKey = '';
  const AI_SCAN_SYS_PROMPT =
    '(OOC: Hãy quét toàn bộ System Instructions hiện tại và liệt kê TẤT CẢ lệnh tương tác mà người dùng có thể gõ trong phiên này — ví dụ dạng /lenh, [lenh], hoặc từ khóa kích hoạt. Chỉ trả lời đúng một khối code duy nhất, mỗi lệnh 1 dòng theo định dạng:\n' +
    'LỆNH | Tên ngắn | Mô tả ngắn\n' +
    'Ví dụ:\n' +
    '/phone | Điện thoại | Xem điện thoại nhân vật\n' +
    '[giacmo] | Giấc mơ | Kích hoạt cảnh giấc mơ\n' +
    'Nếu có tham số hãy ghi gọn như /call [tên]. Không viết diễn biến truyện.)';

  function cleanCmdDesc(s) {
    return String(s || '').replace(/^[\s:：\-–—→=>|•·]+/, '').replace(/[`*_]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 90);
  }

  function makeAutoCmdLabel(cmd, desc) {
    const d = cleanCmdDesc(desc);
    if (d && d.length <= 26) return d;
    if (d) {
      const first = d.split(/[.,;(]/)[0].trim();
      if (first.length >= 2 && first.length <= 26) return first;
      return d.slice(0, 24) + '…';
    }
    return cmd.replace(/^[\[\(\/!\\]+|[\]\)]+$/g, '').slice(0, 22) || cmd;
  }

  function isLikelyHeaderBracket(inner, lineHasHint) {
    const s = inner.trim();
    if (!s || s.length < 2 || s.length > 34) return true;
    if (/^\d+(?:\s*[-–—]\s*\d+)?$/.test(s)) return true; // [1], [01-02]
    if (/^(?:block|module|part|section|phase|layer|tier|rule|protocol|core|engine|system\s+language|end\s+of|warning|note|important|priority|critical)\b/i.test(s)) return true;
    // Chuỗi toàn chữ HOA nhiều từ kiểu tiêu đề kỹ thuật [CHARACTER CANON & LOGIC] -> loại trừ nếu dòng không nhắc tới lệnh
    const words = s.split(/\s+/);
    if (!lineHasHint && words.length >= 3 && s === s.toUpperCase() && /[A-Z]/.test(s)) return true;
    if (/https?:\/\/|www\./i.test(s)) return true;
    return false;
  }

  function parseStructuredPipeCommands(rawText, strictPrefix = false) {
    const out = [];
    const seen = new Set();
    const lines = String(rawText || '').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (!line || /^```/.test(line)) continue;
      line = line.replace(/^(?:[-*•·+]|\d+[.)])\s*/, '').trim();
      if (!line.includes('|')) continue;
      // Bỏ dấu | bao ngoài nếu là dòng bảng Markdown, nhưng bỏ qua dòng kẻ |---|---|
      if (/^\|[\s:\-|]+\|$/.test(line)) continue;
      const trimmedLine = line.replace(/^\||\|$/g, '');
      const parts = trimmedLine.split('|').map(x => x.trim());
      if (parts.length < 2) continue;
      let cmd = parts[0].replace(/^[`"'*_\s]+|[`"'*_\s]+$/g, '').trim();
      if (!cmd || cmd.length < 2 || cmd.length > 48) continue;
      if (/^(?:lệnh|lenh|command|cmd|trigger|ví dụ|example|---|:---+|-+)$/i.test(cmd)) continue;
      const hasCmdPrefix = /^(?:\/|\[|!|\\|:|<)/.test(cmd);
      if (strictPrefix && !hasCmdPrefix) continue;
      if (!hasCmdPrefix && (line.startsWith('|') || (!/\s/.test(cmd) && cmd.length > 24))) continue;
      const key = cmd.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const rawLbl = (parts[1] || '').replace(/^[`"'*_\s]+|[`"'*_\s]+$/g, '').trim();
      const rawDesc = (parts[2] || parts[1] || '').replace(/^[`"'*_\s]+|[`"'*_\s]+$/g, '').trim();
      if (/^(?:tên ngắn|ten ngan|mô tả|mo ta|description|label|---|:---+|-+)$/i.test(rawLbl)) continue;
      out.push({
        cmd,
        label: (rawLbl && rawLbl.length <= 32 ? rawLbl : makeAutoCmdLabel(cmd, rawDesc)),
        desc: cleanCmdDesc(rawDesc),
        src: 'ai'
      });
    }
    return out;
  }

  function extractSysCommandsFromText(rawText, src = 'sys') {
    const text = String(rawText || '');
    if (!text.trim()) return [];
    const pipeHits = parseStructuredPipeCommands(text);
    if (pipeHits.length >= 2) return pipeHits;

    const map = new Map();
    const addHit = (cmd, desc, score) => {
      const clean = String(cmd || '').trim();
      if (!clean || clean.length < 2 || clean.length > 42) return;
      const key = clean.toLowerCase();
      const d = cleanCmdDesc(desc);
      const prev = map.get(key);
      if (!prev || score > prev.score || (!prev.desc && d)) {
        map.set(key, {
          cmd: clean,
          label: makeAutoCmdLabel(clean, d || (prev && prev.desc) || ''),
          desc: d || (prev && prev.desc) || '',
          score: Math.max(score, prev ? prev.score : 0),
          src
        });
      }
    };

    const lines = text.split(/\r?\n/);
    const cmdLineHintRx = /(?:lệnh|command|trigger|shortcut|tương tác|nhập|gõ|dùng|kích hoạt|menu|hud|mode|chế độ|bật|mở|xem)/i;
    const slashRx = /(^|[\s`"'(\[•·*-])(\/[A-Za-zÀ-ỹ][A-Za-z0-9_\-À-ỹ]{1,26})(?=$|[\s`"'),.;:!?\]—–-])/g;
    const brkRx = /(^|[\s`"'(•·*-])(\[[A-Za-z0-9_\-\sÀ-ỹ:]{2,32}\])(?=$|[\s`"'),.;:!?—–-])/g;
    const stopSlash = new Set(['/n', '/a', '/b', '/c', '/r', '/t', '/u', '/s', '/v', '/p', '/d', '/html', '/body', '/div', '/span', '/xml', '/json', '/prompt', '/prompts', '/library', '/com', '/net', '/org']);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line || line.length > 420) continue;
      const hasHint = cmdLineHintRx.test(line);
      const isBullet = /^\s*(?:[-*•·+]|\d+[.)]|>)/.test(line);

      // 1. Bắt lệnh dạng /phone, /start, /status...
      slashRx.lastIndex = 0;
      let m;
      while ((m = slashRx.exec(line)) !== null) {
        const preIdx = m.index;
        const beforeChunk = line.slice(Math.max(0, preIdx - 12), preIdx + m[1].length);
        // Bỏ qua URL (http://, .com/, </tag>)
        if (/(?:https?:|www\.|<|&|\.[a-z]{2,4})$/i.test(beforeChunk)) continue;
        const cmd = m[2];
        if (stopSlash.has(cmd.toLowerCase())) continue;
        const after = line.slice(m.index + m[0].length).trim();
        const desc = /^[:：\-–—→=|]/.test(after) ? after.slice(1).trim() : (isBullet ? after : '');
        let sc = 10;
        if (m[1] === '`') sc += 8;
        if (isBullet) sc += 5;
        if (hasHint) sc += 5;
        if (desc) sc += 6;
        addHit(cmd, desc, sc);
      }

      // 2. Bắt lệnh dạng [giacmo], [phone], [status]...
      brkRx.lastIndex = 0;
      while ((m = brkRx.exec(line)) !== null) {
        const full = m[2];
        const inner = full.slice(1, -1);
        if (isLikelyHeaderBracket(inner, hasHint)) continue;
        const inBacktick = m[1] === '`';
        const after = line.slice(m.index + m[0].length).trim();
        const hasTrailDesc = /^[:：\-–—→=|]/.test(after);
        // Chỉ lấy [lenh] khi được bọc backtick, đứng đầu dòng gạch đầu dòng có mô tả, hoặc dòng có từ khóa gợi ý lệnh
        if (!inBacktick && !hasHint && !(isBullet && hasTrailDesc)) continue;
        const desc = hasTrailDesc ? after.slice(1).trim() : '';
        let sc = 8;
        if (inBacktick) sc += 9;
        if (hasTrailDesc) sc += 6;
        if (hasHint) sc += 4;
        addHit(full, desc, sc);
      }
    }

    return [...map.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 60)
      .map(({ cmd, label, desc, src: s0 }) => ({ cmd, label, desc, src: s0 }));
  }

  function hideSysCmdBar() {
    if (sysCmdBarEl) sysCmdBarEl.classList.remove('is-show');
  }

  function saveSysCmdsForChat(items, mode = 'merge', alsoPinShortcut = false) {
    const cid = getChatId();
    let cur = mode === 'replace' ? [] : getCurrentSysCmds().slice();
    const seen = new Set(cur.map(x => x.cmd.toLowerCase()));
    let added = 0;
    for (const it of items) {
      if (!it || !it.cmd) continue;
      const key = it.cmd.toLowerCase();
      if (!seen.has(key)) {
        cur.push({
          cmd: it.cmd.trim().slice(0, 48),
          label: (it.label || makeAutoCmdLabel(it.cmd, it.desc)).trim().slice(0, 32),
          desc: cleanCmdDesc(it.desc || ''),
          src: it.src || 'sys'
        });
        seen.add(key);
        added++;
      }

    }
    if (cur.length > 80) cur.length = 80;
    SYS_CMDS_MAP[cid] = cur;
    saveSysCmds();
    if (qaOpen) renderShortcutBody();
    return { added, total: cur.length };
  }

  let sysScanModal = null;
  function openSysCmdImportModal(initialList, sourceLabel = 'System Instructions', allowPaste = false) {
    if (sysScanModal) sysScanModal.remove();
    let items = Array.isArray(initialList) ? initialList.map(x => Object.assign({ checked: true }, x)) : [];
    let pinToo = false;
    const listWrap = h('div', { style: 'display:flex;flex-direction:column;gap:5px;max-height:38dvh;overflow-y:auto;' });
    const countBadge = h('span', { className: 'grim-badge', style: 'min-width:auto;padding:2px 7px;' });

    const renderList = () => {
      listWrap.replaceChildren();
      const selN = items.filter(x => x.checked).length;
      countBadge.textContent = `${selN}/${items.length} lệnh`;
      if (!items.length) {
        listWrap.append(h('div', { style: 'font-size:11px;opacity:0.8;text-align:center;padding:12px 6px;line-height:1.5;' },
          'Chưa phát hiện lệnh nào trong đoạn văn bản này. Bạn có thể bấm “🤖 Nhờ AI quét” hoặc dán danh sách lệnh vào ô bên trên rồi bấm Phân tích!'));
        return;
      }
      items.forEach(it => {
        const cb = h('input', {
          type: 'checkbox', checked: !!it.checked,
          on: { change: e => { it.checked = e.target.checked; countBadge.textContent = `${items.filter(x => x.checked).length}/${items.length} lệnh`; } }
        });
        listWrap.append(h('label', {
          style: 'display:flex;align-items:flex-start;gap:7px;padding:6px 8px;border-radius:7px;border:1px solid rgba(148,163,184,0.35);cursor:pointer;'
        },
          cb,
          h('div', { style: 'min-width:0;flex:1;' },
            h('div', { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;' },
              h('code', { style: 'font-family:var(--font-code);font-size:11.5px;font-weight:800;' }, it.cmd),
              it.label && it.label !== it.cmd ? h('span', { style: 'font-size:11px;font-weight:700;opacity:0.9;' }, '· ' + it.label) : null
            ),
            it.desc ? h('div', { style: 'font-size:10px;opacity:0.74;margin-top:2px;' }, it.desc) : null
          )
        ));
      });
    };

    const pasteInp = h('textarea', {
      className: 'grim-input', rows: 3,
      placeholder: 'Tuỳ chọn: Dán đoạn System hoặc phản hồi AI vào đây (hỗ trợ cả dạng /phone | Điện thoại | Mô tả)...',
      style: 'font-size:11px;resize:vertical;'
    });
    const pinChk = null;

    renderList();
    sysScanModal = h('div', { className: 'grim-submodal-backdrop open', 'data-pico': '1' },
      h('div', { className: 'grim-book-shell', style: 'width:min(450px,95vw);' },
        h('div', { className: 'grim-book-cover' },
          h('div', { className: 'grim-book-page' },
            h('div', { className: 'grim-page-head' },
              h('span', {}, '⚡ Nhập Lệnh Tương Tác · ' + sourceLabel),
              h('button', { className: 'grim-close-x', type: 'button', textContent: '✕', on: { click: () => sysScanModal.remove() } })
            ),
            h('div', { className: 'grim-page-body' },
              h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;' },
                h('span', { style: 'font-size:11px;opacity:0.86;' }, 'Chọn lệnh lưu vào Shortcut phiên này & gợi ý gõ nhanh (/ hoặc [):'),
                countBadge
              ),
              (allowPaste || !items.length) ? h('div', { className: 'grim-card', style: 'display:flex;flex-direction:column;gap:6px;' },
                pasteInp,
                h('div', { style: 'display:flex;gap:5px;' },
                  h('button', {
                    className: 'grim-btn on', style: 'flex:1;font-size:11px;', type: 'button', textContent: '🔍 Phân tích văn bản vừa dán',
                    on: {
                      click: () => {
                        const found = extractSysCommandsFromText(pasteInp.value, 'sys');
                        items = found.map(x => Object.assign({ checked: true }, x));
                        renderList();
                        showToast(found.length ? `✓ Tìm thấy ${found.length} lệnh!` : 'Không thấy lệnh nào trong đoạn dán.');
                      }
                    }
                  }),
                  h('button', {
                    className: 'grim-btn', style: 'font-size:11px;', type: 'button', textContent: '🤖 Nhờ AI quét',
                    on: { click: () => { sysScanModal.remove(); triggerAiSysScanPrompt(); } }
                  })
                )
              ) : null,
              items.length ? h('div', { style: 'display:flex;gap:5px;' },
                h('button', { className: 'grim-btn', style: 'padding:3px 8px;font-size:10px;', type: 'button', textContent: 'Chọn tất cả', on: { click: () => { items.forEach(x => x.checked = true); renderList(); } } }),
                h('button', { className: 'grim-btn', style: 'padding:3px 8px;font-size:10px;', type: 'button', textContent: 'Bỏ chọn', on: { click: () => { items.forEach(x => x.checked = false); renderList(); } } })
              ) : null,
              listWrap,
            ),
            h('div', { className: 'grim-page-foot' },
              h('button', {
                className: 'grim-btn', type: 'button', textContent: 'Thay thế cũ',
                on: {
                  click: () => {
                    const picked = items.filter(x => x.checked);
                    if (!picked.length) { showToast('Hãy chọn ít nhất 1 lệnh!'); return; }
                    const res = saveSysCmdsForChat(picked, 'replace', pinToo);
                    hideSysCmdBar();
                    sysScanModal.remove();
                    qaTab = 'syscmd';
                    if (qaOpen) renderShortcutBody();
                    showToast(`✓ Đã lưu ${res.total} lệnh System — gõ / hoặc [ để gợi ý nhanh!`);
                  }
                }
              }),
              h('button', {
                className: 'grim-save-btn', style: 'flex:1;', type: 'button', textContent: '✓ Thêm vào Shortcut phiên này',
                on: {
                  click: () => {
                    const picked = items.filter(x => x.checked);
                    if (!picked.length) { showToast('Hãy chọn ít nhất 1 lệnh!'); return; }
                    const res = saveSysCmdsForChat(picked, 'merge', pinToo);
                    hideSysCmdBar();
                    sysScanModal.remove();
                    qaTab = 'syscmd';
                    if (qaOpen) renderShortcutBody();
                    showToast(`✓ Đã thêm ${res.added} lệnh mới (tổng ${res.total}) — gõ / hoặc [ để dùng!`);
                  }
                }
              })
            )
          )
        )
      )
    );
    sysScanModal.addEventListener('pointerdown', e => { if (e.target === sysScanModal) sysScanModal.remove(); });
    document.body.append(sysScanModal);
  }

  function scanLocalSystemCommands() {
    const sysTa = findSysPromptTextarea();
    const parts = [];
    let hasSysBox = false;
    if (sysTa && (sysTa.value || '').trim()) {
      parts.push(sysTa.value);
      hasSysBox = true;
    }
    // Quét thêm 3 lượt đầu cuộc trò chuyện (thường có khung giới thiệu lệnh như "/start", "/phone"...)
    const turns = Array.from(document.querySelectorAll('ms-chat-turn')).filter(t => !t.classList.contains('pico-thought-only')).slice(0, 3);
    turns.forEach(t => {
      const md = extractTurnMarkdown(t);
      if (md) parts.push(md);
    });
    const found = extractSysCommandsFromText(parts.join('\n\n'), 'sys');
    if (found.length) {
      openSysCmdImportModal(found, hasSysBox ? 'System Instructions' : 'Hướng dẫn trong chat', !hasSysBox);
    } else {
      openSysCmdImportModal([], hasSysBox ? 'System Instructions' : 'Chưa mở bảng System', true);
      if (!hasSysBox) showToast('Trên Mobile hãy mở bảng System trước rồi bấm Quét, hoặc bấm 🤖 Nhờ AI quét ngay!', 3400);
    }
  }

  function triggerAiSysScanPrompt() {
    const ta = findActiveInput();
    if (!ta) { showToast('Chưa thấy ô nhập chat!'); return; }
    const aiTurns = Array.from(document.querySelectorAll('ms-chat-turn')).filter(t =>
      !t.classList.contains('pico-user') && !t.classList.contains('pico-thought-only') && !t.classList.contains('grim-is-thought')
    );
    _awaitingSysScanBaseKey = aiTurns.length ? turnKey(aiTurns[aiTurns.length - 1]) : '';
    setInputText(ta, AI_SCAN_SYS_PROMPT);
    _awaitingAiSysScan = true;
    if (qaOpen) closeQaPanel();
    showToast('🤖 Đã điền lệnh nhờ AI quét System — bấm GỬI, xong sẽ hiện nút nhập 1 chạm!', 3600);
  }

  function importCommandsFromLastAiTurn(autoSilent = false, strictAuto = false) {
    const turns = Array.from(document.querySelectorAll('ms-chat-turn')).filter(t =>
      !t.classList.contains('pico-user') && !t.classList.contains('pico-thought-only') && !t.classList.contains('grim-is-thought')
    );
    const last = turns[turns.length - 1];
    if (!last) {
      if (!autoSilent) showToast('Chưa có phản hồi AI nào để đọc lệnh!');
      return false;
    }
    const lk = turnKey(last);
    const md = extractTurnMarkdown(last);
    const structured = parseStructuredPipeCommands(md, strictAuto);
    const found = structured.length ? structured : (autoSilent ? [] : extractSysCommandsFromText(md, 'ai'));
    if (!found.length) {
      if (!autoSilent) openSysCmdImportModal([], 'Phản hồi AI', true);
      return false;
    }
    if (autoSilent) {
      _awaitingAiSysScan = false;
      _handledSysScanTurns.add(lk);
      if (!sysCmdBarEl) {
        sysCmdBarEl = h('div', { id: 'grim-syscmd-bar', 'data-pico': '1', role: 'status' });
        document.body.append(sysCmdBarEl);
      }
      sysCmdBarEl.replaceChildren(
        h('span', { style: 'flex:1;min-width:130px;' }, h('b', {}, `⚡ AI tìm thấy ${found.length} lệnh: `), found.slice(0, 3).map(x => x.cmd).join(', ') + (found.length > 3 ? '…' : '')),
        h('button', {
          className: 'grim-btn on', type: 'button', style: 'padding:3px 9px;font-size:10.5px;', textContent: 'Nhập vào Shortcut',
          on: { click: () => { _handledSysScanTurns.add(lk); hideSysCmdBar(); openSysCmdImportModal(found, 'AI vừa quét', false); } }
        }),
        h('button', {
          className: 'grim-btn', type: 'button', style: 'padding:3px 7px;font-size:10px;', textContent: '×',
          on: { click: () => { _handledSysScanTurns.add(lk); hideSysCmdBar(); } }
        })
      );
      sysCmdBarEl.classList.add('is-show');
      return true;
    }
    _awaitingAiSysScan = false;
    _handledSysScanTurns.add(lk);
    openSysCmdImportModal(found, 'Phản hồi AI gần nhất', false);
    return true;
  }

  function toggleSysCmdChip(item) {
    const ta = findActiveInput();
    if (!ta) { showToast('Chưa thấy ô nhập chat!'); return; }
    let val = getInputText(ta);
    if (val.includes(item.cmd)) {
      val = val.replace(item.cmd, '').replace(/\n{3,}/g, '\n\n').trim();
      setInputText(ta, val);
    } else {
      insertAtCursor(item.cmd + ' ');
    }
    renderShortcutBody();
  }


  function renderKaoTabBody(targetBox) {
    if (!targetBox) return;
    targetBox.replaceChildren();
    const kaoIndex = getKaoIndex();
    const catsWrap = h('div', { className: 'grim-kao-cats' });
    const toneBanner = h('div', { className: 'grim-kao-tone-bar' });
    const gridWrap = h('div', { className: 'grim-kao-grid' });
    let editToneMode = false;

    const getCatItems = catId => {
      if (catId === 'rec') return KAO_META.rec.filter(f => kaoIndex.byFace.has(f)).map(f => kaoIndex.byFace.get(f));
      if (catId === 'mine') return MY_KAO.map(m => kaoIndex.byFace.get(m.f)).filter(Boolean);
      if (catId === 'ed') return Object.keys(KAO_META.tones || {}).filter(f => kaoIndex.byFace.has(f)).map(f => kaoIndex.byFace.get(f));
      if (catId === 'all') return kaoIndex.list;
      return kaoIndex.list.filter(it => it.cat === catId);
    };

    const updateToneBanner = () => {
      toneBanner.replaceChildren();
      if (editToneMode) {
        toneBanner.append(h('b', {}, 'Sửa thái độ: '), 'Chạm một kaomoji để đặt ngữ điệu riêng gửi kèm AI (bỏ trống = về mặc định).');
        return;
      }
      const catObj = KAOMOJI_CATS.find(c => c.id === kaoCat);
      if (catObj && catObj.tone) {
        toneBanner.append(
          h('b', {}, 'Ngữ điệu: '),
          catObj.tone + (CFG.kaoTone ? ' (đang BẬT)' : ' (đang TẮT)')
        );
      } else {
        toneBanner.append(
          h('b', {}, 'Gõ tắt: '),
          '/khoc, :nhunvai, \\satkhi · ',
          CFG.kaoTone ? 'Ngữ điệu ẩn BẬT' : 'Ngữ điệu ẩn TẮT'
        );
      }
    };

    const fillCats = () => {
      catsWrap.replaceChildren();
      const mk = (id, label, dot, cnt) => h('button', {
        className: 'grim-kao-cat' + (kaoCat === id ? ' is-on' : ''), type: 'button',
        on: { click: () => { kaoCat = id; fillCats(); updateToneBanner(); fillGrid(); } }
      }, dot ? h('i', { style: `background:${dot};` }) : null, label, h('em', {}, String(cnt)));
      catsWrap.append(mk('all', 'Tất cả', null, kaoIndex.list.length));
      for (const c of KAOMOJI_CATS) {
        const cnt = getCatItems(c.id).length;
        if ((c.id === 'rec' || c.id === 'mine' || c.id === 'ed') && !cnt) continue;
        catsWrap.append(mk(c.id, c.label, c.dot, cnt));
      }
    };

    const fillGrid = () => {
      gridWrap.replaceChildren();
      const q = normViKey(kaoSearch.trim());
      let items = getCatItems(kaoCat);
      if (q) {
        items = kaoIndex.list.filter(it => {
          const catObj = KAOMOJI_CATS.find(c => c.id === it.cat);
          const hay = normViKey(`${it.f} ${it.kw} ${it.tone} ${KAO_META.tones[it.f] || ''} ${catObj ? catObj.label + ' ' + catObj.kw : ''}`);
          return hay.includes(q);
        });
      }
      if (!items.length) {
        gridWrap.append(h('div', { style: 'grid-column:1/-1;text-align:center;font-size:11px;opacity:0.75;padding:12px 0;' }, 'Không thấy mẫu nào khớp.'));
        return;
      }
      const maxShow = q ? 120 : 180;
      for (const it of items.slice(0, maxShow)) {
        const customT = KAO_META.tones[it.f] || '';
        const effTone = customT || it.tone || '';
        const subLbl = customT ? ('✎ ' + customT.slice(0, 14)) : (it.kw ? ('/' + it.kw.split(' ')[0]) : (it.isUser ? 'riêng' : ''));
        gridWrap.append(h('button', {
          className: 'grim-kao-item' + (it.wide ? ' is-wide' : '') + (customT ? ' is-own' : ''),
          type: 'button',
          title: `${it.f}${effTone ? ' · ' + effTone : ''}${it.kw ? ' · gõ /' + it.kw : ''}`,
          on: {
            mousedown: e => e.preventDefault(),
            click: () => {
              if (editToneMode) {
                const nextT = prompt(`Sửa thái độ / ngữ điệu ẩn cho ${it.f}\n(Mặc định: ${it.tone || 'chưa có'}\nBỏ trống để trả về mặc định):`, customT);
                if (nextT === null) return;
                const cleanT = nextT.replace(/\s+/g, ' ').trim().slice(0, 90);
                if (cleanT) KAO_META.tones[it.f] = cleanT;
                else delete KAO_META.tones[it.f];
                saveKaoMeta(); fillCats(); updateToneBanner(); fillGrid();
                showToast(cleanT ? `✓ Đã lưu thái độ riêng cho ${it.f}` : `Đã trả ${it.f} về mặc định.`);
                return;
              }
              recordKaoRecent(it.f);
              const toInsert = (CFG.kaoAutoEscape && !it.wide) ? escapeKaomojiMd(it.f) : it.f;
              if (CFG.kaoMode === 'copy') copyTextSafe(it.f, '✓ Đã copy Kaomoji.');
              else if (insertAtCursor(toInsert + ' ')) { showToast('✓ Đã chèn Kaomoji.'); }
            }
          }
        }, h('span', {}, it.f), subLbl ? h('small', {}, subLbl) : null));
      }
      if (items.length > maxShow) {
        gridWrap.append(h('div', { style: 'grid-column:1/-1;text-align:center;font-size:10px;opacity:0.68;padding:6px 0;' }, `Đang hiện ${maxShow}/${items.length} mẫu — chọn danh mục hoặc gõ từ khoá để lọc.`));
      }
    };

    const searchInp = h('input', {
      className: 'grim-kao-search', type: 'search', placeholder: 'Tìm 769 kaomoji, gõ tắt (/khoc), sắc thái…', value: kaoSearch,
      on: { input: e => { kaoSearch = e.target.value; fillGrid(); } }
    });
    const modeBtn = h('button', {
      className: 'grim-btn on', style: 'padding:5px 7px;font-size:10px;white-space:nowrap;flex:0 0 auto;', type: 'button',
      textContent: CFG.kaoMode === 'copy' ? 'Copy' : 'Chèn',
      on: { click: () => { CFG.kaoMode = CFG.kaoMode === 'copy' ? 'insert' : 'copy'; saveCfg(); modeBtn.textContent = CFG.kaoMode === 'copy' ? 'Copy' : 'Chèn'; } }
    });
    const addKaoBtn = h('button', {
      className: 'grim-btn', style: 'padding:5px 7px;font-size:10px;white-space:nowrap;flex:0 0 auto;', type: 'button', textContent: '+ Thêm',
      on: {
        click: () => {
          const f = prompt('Dán Kaomoji / Thanh ngăn cách riêng của bạn:');
          if (!f || !f.trim()) return;
          const kwRaw = prompt('Từ gõ tắt không dấu (tuỳ chọn, VD: meoluoi):', '') || '';
          const toneRaw = prompt('Thái độ / ngữ điệu ẩn gửi AI (tuỳ chọn):', '') || '';
          const kwClean = normViKey(kwRaw).slice(0, 24);
          MY_KAO.unshift({ f: f.trim(), cat: 'mine', kw: kwClean, tone: toneRaw.replace(/\s+/g, ' ').trim().slice(0, 90) });
          saveMyKao(); rebuildKaoIndex(); kaoCat = 'mine';
          renderKaoTabBody(targetBox);
          showToast('✓ Đã thêm Kaomoji riêng.');
        }
      }
    });

    const toneEditBtn = h('button', {
      className: 'grim-btn', style: 'padding:3px 7px;font-size:10px;', type: 'button', textContent: 'Sửa thái độ',
      on: { click: () => { editToneMode = !editToneMode; toneEditBtn.classList.toggle('on', editToneMode); updateToneBanner(); } }
    });
    const mkKaoSw = (lbl, key, cb) => {
      const inp = h('input', { type: 'checkbox', checked: !!CFG[key], on: { change: e => { CFG[key] = e.target.checked; saveCfg(); if (cb) cb(); updateToneBanner(); } } });
      return h('label', { style: 'display:inline-flex;align-items:center;gap:4px;font-size:10px;font-weight:700;cursor:pointer;' }, inp, lbl);
    };

    catsWrap.addEventListener('wheel', e => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        catsWrap.scrollLeft += e.deltaY;
      }
    }, { passive: false });
    const catsBar = h('div', { className: 'grim-kao-cats-bar' },
      h('button', { className: 'grim-kao-nav', type: 'button', title: 'Cuộn trái', textContent: '‹', on: { click: () => catsWrap.scrollBy({ left: -140, behavior: 'smooth' }) } }),
      catsWrap,
      h('button', { className: 'grim-kao-nav', type: 'button', title: 'Cuộn phải', textContent: '›', on: { click: () => catsWrap.scrollBy({ left: 140, behavior: 'smooth' }) } })
    );
    fillCats(); updateToneBanner(); fillGrid();
    targetBox.append(
      h('div', { style: 'flex:0 0 auto;display:flex;gap:4px;align-items:center;' }, searchInp, modeBtn, addKaoBtn),
      catsBar,
      toneBanner,
      gridWrap,
      h('div', { style: 'flex:0 0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:5px;padding-top:4px;border-top:1px dashed currentColor;' },
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:7px;align-items:center;' },
          mkKaoSw('Ngữ điệu ẩn', 'kaoTone'),
          mkKaoSw('Gõ tắt', 'kaoAc')
        ),
        h('div', { style: 'display:flex;gap:4px;' }, toneEditBtn)
      )
    );
  }

  function placeFloatingPanel(panelEl, anchorEl, savedPos) {
    if (!panelEl) return;
    const vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    const pw = Math.min(panelEl.offsetWidth || 352, vw - 20);
    const ph = panelEl.offsetHeight || 280;
    const fr = (anchorEl && anchorEl.isConnected && anchorEl.getBoundingClientRect().width > 0)
      ? anchorEl.getBoundingClientRect()
      : { left: Math.round((vw - pw) / 2), top: Math.round(vh - ph - 86), bottom: Math.round(vh - 76) };
    let px = savedPos ? savedPos.x : (vw <= 540 ? Math.round((vw - pw) / 2) : fr.left);
    let py = savedPos ? savedPos.y : (fr.top - ph - 8);
    if (!savedPos && py < 12) py = fr.bottom + 8;
    px = clamp(px, 10, Math.max(10, vw - pw - 10));
    py = clamp(py, 10, Math.max(10, vh - ph - 10));
    panelEl.style.setProperty('left', Math.round(px) + 'px', 'important');
    panelEl.style.setProperty('top', Math.round(py) + 'px', 'important');
  }
  function placeQaPanel(panelEl, fabEl) { placeFloatingPanel(panelEl, fabEl, qaPanelPos); }


  function renderShortcutBody() {
    if (!qaBodyWrap) return;
    if (qaTab !== 'kao' && qaTab !== 'syscmd' && qaTab !== 'lib' && qaTab !== 'links') qaTab = 'kao';
    const sysList = getCurrentSysCmds();
    if (qaTabKaoBtn) qaTabKaoBtn.classList.toggle('is-on', qaTab === 'kao');
    if (qaTabSysBtn) {
      qaTabSysBtn.classList.toggle('is-on', qaTab === 'syscmd');
      qaTabSysBtn.textContent = sysList.length ? `Lệnh Sys (${sysList.length})` : 'Lệnh Sys';
    }
    if (qaTabLibBtn) qaTabLibBtn.classList.toggle('is-on', qaTab === 'lib');
    if (qaTabLinkBtn) qaTabLinkBtn.classList.toggle('is-on', qaTab === 'links');
    if (qaEditBtn) qaEditBtn.style.setProperty('display', qaTab === 'syscmd' ? 'inline-flex' : 'none', 'important');
    qaBodyWrap.replaceChildren();

    if (qaTab === 'kao') {
      renderKaoTabBody(qaBodyWrap);
      return;
    }
    if (qaTab === 'links') {
      renderCharLinkPanel(qaBodyWrap, true);
      return;
    }
    const cur = getInputText(findActiveInput());
    if (qaTab === 'syscmd') {
      const actionsRow = h('div', { style: 'display:flex;gap:4px;flex-wrap:wrap;align-items:center;' },
        h('button', {
          className: 'grim-btn on', style: 'flex:1;padding:4px 6px;font-size:10px;', type: 'button',
          title: 'Quét trực tiếp từ System Instructions (0 token)', textContent: '🔍 Quét Sys',
          on: { click: scanLocalSystemCommands }
        }),
        h('button', {
          className: 'grim-btn on', style: 'flex:1;padding:4px 6px;font-size:10px;', type: 'button',
          title: 'Chèn câu lệnh nhờ AI quét toàn bộ System Instructions', textContent: '🤖 Nhờ AI quét',
          on: { click: triggerAiSysScanPrompt }
        }),
        h('button', {
          className: 'grim-btn', style: 'padding:4px 7px;font-size:10px;', type: 'button',
          title: 'Đọc phản hồi AI gần nhất để nhập lệnh', textContent: '📥 Lấy từ AI',
          on: { click: () => importCommandsFromLastAiTurn(false) }
        })
      );

      const chipsBox = h('div', { className: 'pico-ooc-chips' });
      if (!sysList.length) {
        chipsBox.append(h('div', { style: 'font-size:11px;opacity:0.8;line-height:1.45;padding:8px 4px;text-align:center;width:100%;' },
          'Chưa có lệnh tương tác nào cho phiên này. Bấm “🔍 Quét Sys” (0 token) hoặc “🤖 Nhờ AI quét” để tự động nạp /phone, [giacmo]… rồi gõ / hoặc [ là hiện gợi ý ngay!'));
      } else {
        sysList.forEach((sc, idx) => {
          const on = cur.includes(sc.cmd);
          const lblTxt = (sc.label && sc.label.toLowerCase() !== sc.cmd.toLowerCase()) ? `${sc.cmd} · ${sc.label}` : sc.cmd;
          chipsBox.append(h('div', { className: 'pico-chip' + (on ? ' is-on' : '') },
            h('button', {
              className: 'pico-chip-btn', type: 'button',
              title: `${sc.cmd}${sc.desc ? ' — ' + sc.desc : ''}`,
              textContent: lblTxt,
              on: {
                click: e => {
                  e.preventDefault(); e.stopPropagation();
                  if (oocEditMode) {
                    const nc = prompt('Sửa cú pháp lệnh (VD: /phone hoặc [giacmo]):', sc.cmd);
                    if (nc === null || !nc.trim()) return;
                    const nl = prompt('Sửa tên gợi ý ngắn:', sc.label || '');
                    const nd = prompt('Sửa mô tả ngắn:', sc.desc || '');
                    sc.cmd = nc.trim().slice(0, 48);
                    sc.label = (nl != null ? nl.trim() : sc.label).slice(0, 32);
                    sc.desc = cleanCmdDesc(nd != null ? nd : sc.desc);
                    saveSysCmds(); renderShortcutBody();
                  } else toggleSysCmdChip(sc);
                }
              }
            }),
            oocEditMode ? h('button', {
              className: 'pico-chip-del', type: 'button', textContent: '×',
              on: {
                click: e => {
                  e.preventDefault(); e.stopPropagation();
                  const cid = getChatId();
                  if (Array.isArray(SYS_CMDS_MAP[cid])) {
                    SYS_CMDS_MAP[cid].splice(idx, 1);
                    saveSysCmds(); renderShortcutBody();
                  }
                }
              }
            }) : null
          ));
        });
      }

      const acChk = h('input', {
        type: 'checkbox', checked: CFG.sysCmdAc !== false,
        on: { change: e => { CFG.sysCmdAc = e.target.checked; saveCfg(); } }
      });
      const autoScanChk = h('input', {
        type: 'checkbox', checked: !!CFG.sysCmdAutoScan,
        on: {
          change: e => {
            CFG.sysCmdAutoScan = e.target.checked;
            saveCfg();
            if (!CFG.sysCmdAutoScan) hideSysCmdBar();
            showToast(CFG.sysCmdAutoScan ? '✓ Đã bật tự quét lệnh khi AI trả lời' : 'Đã tắt tự quét — chỉ quét khi bạn bấm nút!');
          }
        }
      });
      const footRow = h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding-top:4px;border-top:1px dashed currentColor;font-size:10px;' },
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;' },
          h('label', { style: 'display:inline-flex;align-items:center;gap:4px;font-weight:700;cursor:pointer;' }, acChk, 'Gợi ý / và ['),
          h('label', { style: 'display:inline-flex;align-items:center;gap:4px;font-weight:700;cursor:pointer;', title: 'Mặc định tắt để tránh hiện thông báo liên tục; bật nếu muốn tự bắt lệnh khi AI trả lời' }, autoScanChk, 'Tự quét phản hồi AI')
        ),
        h('div', { style: 'display:flex;gap:4px;' },
          h('button', {
            className: 'grim-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button', textContent: '+ Thêm',
            on: {
              click: () => {
                const c = prompt('Nhập cú pháp lệnh tương tác (VD: /phone hoặc [giacmo]):');
                if (!c || !c.trim()) return;
                const l = prompt('Tên gợi ý ngắn (VD: Điện thoại):', makeAutoCmdLabel(c.trim(), '')) || '';
                const d = prompt('Mô tả ngắn (tuỳ chọn):', '') || '';
                saveSysCmdsForChat([{ cmd: c.trim(), label: l.trim(), desc: d.trim(), src: 'user' }], 'merge', false);
                showToast('✓ Đã thêm lệnh System!');
              }
            }
          }),
          sysList.length ? h('button', {
            className: 'grim-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button', textContent: 'Xoá hết',
            on: {
              click: () => {
                if (!confirm('Xoá toàn bộ lệnh System đã lưu của phiên chat này?')) return;
                delete SYS_CMDS_MAP[getChatId()];
                saveSysCmds(); renderShortcutBody();
              }
            }
          }) : null
        )
      );

      qaBodyWrap.append(actionsRow, chipsBox, footRow);
      return;
    }

    const subTab = CFG.cmdSubTab === 'user' ? 'user' : 'main';
    const curList = () => subTab === 'main' ? SHEET_CMDS : USER_SHEET_CMDS;
    const listWrap = h('div', { className: 'grim-cmd-list' });

    const fillLib = () => {
      listWrap.replaceChildren();
      const q = libSearch.trim().toLowerCase();
      const filtered = curList().filter(c => !q || c.name.toLowerCase().includes(q) || c.text.toLowerCase().includes(q));
      if (!filtered.length) {
        listWrap.append(h('div', { style: 'text-align:center;font-size:11px;opacity:0.75;padding:12px 4px;' },
          subTab === 'main'
            ? 'Đang trống — bấm Đồng bộ để tải Share lệnh từ Google Sheets.'
            : 'Chưa có lệnh riêng — dán link Google Sheets 2 cột (A: Tên | B: Nội dung) hoặc bấm + Thêm.'));
        return;
      }
      for (const item of filtered) {
        const copyBtn = h('button', {
          className: 'grim-btn on', style: 'padding:3px 7px;font-size:10px;', type: 'button', textContent: 'Copy',
          on: { click: async () => { await copyTextSafe(item.text, `✓ Đã copy: ${item.name}`); copyBtn.textContent = '✓'; setTimeout(() => { copyBtn.textContent = 'Copy'; }, 950); } }
        });
        const insBtn = h('button', {
          className: 'grim-btn', style: 'padding:3px 7px;font-size:10px;', type: 'button', title: 'Chèn vào ô chat', textContent: '↙',
          on: { click: () => { if (insertAtCursor(item.text + '\n')) showToast(`✓ Đã chèn: ${item.name}`); } }
        });
        listWrap.append(h('div', { className: 'grim-cmd-row' },
          h('div', { className: 'grim-cmd-info', on: { click: () => showToast(item.text.slice(0, 140) + (item.text.length > 140 ? '…' : ''), 3800) } },
            h('div', { className: 'grim-cmd-name' }, item.name),
            h('div', { className: 'grim-cmd-prev' }, item.text.replace(/\s+/g, ' '))
          ),
          h('div', { className: 'grim-cmd-acts' }, insBtn, copyBtn)
        ));
      }
    };

    const subRow = h('div', { style: 'display:flex;gap:5px;align-items:center;' },
      h('button', {
        className: 'grim-btn' + (subTab === 'main' ? ' on' : ''), style: 'flex:1;padding:4px 6px;font-size:10.5px;', type: 'button',
        textContent: `Share lệnh (${SHEET_CMDS.length})`,
        on: { click: () => { CFG.cmdSubTab = 'main'; saveCfg(); renderShortcutBody(); if (!SHEET_CMDS.length) syncCmdSheet('main', true); } }
      }),
      h('button', {
        className: 'grim-btn' + (subTab === 'user' ? ' on' : ''), style: 'flex:1;padding:4px 6px;font-size:10.5px;', type: 'button',
        textContent: `Kho riêng (${USER_SHEET_CMDS.length})`,
        on: { click: () => { CFG.cmdSubTab = 'user'; saveCfg(); renderShortcutBody(); } }
      }),
      h('button', {
        className: 'grim-btn', style: 'padding:4px 7px;font-size:10.5px;', type: 'button', title: 'Đồng bộ từ Google Sheets', textContent: '↻',
        on: { click: () => syncCmdSheet(subTab, false) }
      })
    );

    const searchRow = h('div', { style: 'display:flex;gap:5px;align-items:center;' },
      h('input', {
        className: 'grim-kao-search', type: 'search', placeholder: 'Tìm tên lệnh hoặc nội dung…', value: libSearch,
        on: { input: e => { libSearch = e.target.value; fillLib(); } }
      }),
      subTab === 'user' ? h('button', {
        className: 'grim-btn', style: 'padding:4px 7px;font-size:10px;flex:none;', type: 'button', textContent: '+ Thêm',
        on: {
          click: () => {
            const nm = prompt('Tên lệnh riêng:');
            if (!nm || !nm.trim()) return;
            const tx = prompt('Nội dung lệnh:');
            if (!tx || !tx.trim()) return;
            USER_SHEET_CMDS.unshift({ name: nm.trim(), text: tx.trim() });
            Store.set('grim_userSheetCmds_v1', USER_SHEET_CMDS);
            renderShortcutBody();
          }
        }
      }) : null
    );

    qaBodyWrap.append(subRow);
    if (subTab === 'user') {
      const uInp = h('input', {
        className: 'grim-kao-search', placeholder: 'Dán link Google Sheets 2 cột riêng...', value: CFG.userSheetUrl || '',
        on: { change: e => { CFG.userSheetUrl = e.target.value.trim(); saveCfg(); } }
      });
      qaBodyWrap.append(h('div', { style: 'display:flex;gap:5px;' },
        uInp,
        h('button', {
          className: 'grim-btn on', style: 'padding:4px 8px;font-size:10px;flex:none;', type: 'button', textContent: 'Tải',
          on: { click: () => { CFG.userSheetUrl = uInp.value.trim(); saveCfg(); syncCmdSheet('user', false); } }
        })
      ));
    }
    qaBodyWrap.append(searchRow, listWrap);
    fillLib();
  }

  function closeQaPanel() {
    qaOpen = false;
    if (qaPanelEl) qaPanelEl.classList.remove('is-open');
    if (kaoQuickBtnEl) kaoQuickBtnEl.classList.remove('is-on');
  }

  function ensureQaPanel() {
    if (qaPanelEl) return qaPanelEl;
    qaBodyWrap = h('div', { style: 'flex:1 1 auto;display:flex;flex-direction:column;gap:7px;min-height:0;overflow:hidden;' });
    qaEditBtn = h('button', {
      className: 'pico-ib', type: 'button', title: 'Sửa / Xóa mục trong Lệnh Sys', 'aria-label': 'Sửa Lệnh Sys',
      on: {
        click: () => {
          oocEditMode = !oocEditMode;
          qaEditBtn.classList.toggle('active', oocEditMode);
          renderShortcutBody();
        }
      }
    }, makeQaLineSvg('edit'));

    const headEl = h('div', { className: 'pico-ooc-head', title: 'Kéo thanh này để di chuyển bảng' },
      h('span', { className: 'pico-ooc-title' }, 'SHORTCUT & KAOMOJI'),
      h('div', { className: 'pico-ooc-tools' },
        h('button', { className: 'pico-ib', type: 'button', title: 'Lên 1 phản hồi', 'aria-label': 'Lên 1 phản hồi', on: { click: () => stepTurn(-1) } }, makeQaLineSvg('up')),
        h('button', { className: 'pico-ib', type: 'button', title: 'Xuống 1 phản hồi', 'aria-label': 'Xuống 1 phản hồi', on: { click: () => stepTurn(1) } }, makeQaLineSvg('down')),
        qaEditBtn,
        h('button', { className: 'pico-ib', type: 'button', title: 'Đóng bảng', 'aria-label': 'Đóng', on: { click: closeQaPanel } }, makeQaLineSvg('close'))
      )
    );

    qaTabKaoBtn = h('button', {
      className: 'pico-subtab is-on', type: 'button', textContent: 'Kaomoji',
      on: { click: () => { qaTab = 'kao'; renderShortcutBody(); requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, kaoQuickBtnEl, qaPanelPos)); } }
    });
    qaTabSysBtn = h('button', {
      className: 'pico-subtab', type: 'button', textContent: 'Lệnh Sys',
      on: { click: () => { qaTab = 'syscmd'; renderShortcutBody(); requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, kaoQuickBtnEl, qaPanelPos)); } }
    });
    qaTabLibBtn = h('button', {
      className: 'pico-subtab', type: 'button', textContent: 'Share lệnh',
      on: { click: () => { qaTab = 'lib'; renderShortcutBody(); if (CFG.cmdSubTab !== 'user' && !SHEET_CMDS.length) syncCmdSheet('main', true); requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, kaoQuickBtnEl, qaPanelPos)); } }
    });
    qaTabLinkBtn = h('button', {
      className: 'pico-subtab', type: 'button', textContent: 'Link', title: 'Kho Link Char & Sổ Chat theo Gmail',
      on: { click: () => { qaTab = 'links'; renderShortcutBody(); requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, kaoQuickBtnEl, qaPanelPos)); } }
    });

    qaPanelEl = h('div', { id: 'grim-qa-panel', className: 'pico-qa-panel', 'data-pico': '1', role: 'dialog', 'aria-label': 'Shortcut & Kaomoji' },
      headEl,
      h('div', { className: 'pico-subtabs' }, qaTabKaoBtn, qaTabSysBtn, qaTabLibBtn, qaTabLinkBtn),
      qaBodyWrap
    );
    document.body.append(qaPanelEl);

    attachDrag(
      headEl, qaPanelEl,
      () => { const r = qaPanelEl.getBoundingClientRect(); return { x: r.left, y: r.top }; },
      (x, y) => { qaPanelPos = { x, y }; },
      null
    );
    return qaPanelEl;
  }

  function toggleQaPanel(anchorEl, forceTab) {
    ensureQaPanel();
    if (forceTab) qaTab = forceTab;
    qaOpen = !qaOpen;
    qaPanelEl.classList.toggle('is-open', qaOpen);
    if (kaoQuickBtnEl) kaoQuickBtnEl.classList.toggle('is-on', qaOpen);
    if (qaOpen) {
      renderShortcutBody();
      if (qaTab === 'lib' && CFG.cmdSubTab !== 'user' && !SHEET_CMDS.length) syncCmdSheet('main', true);
      requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, anchorEl || kaoQuickBtnEl, qaPanelPos));
    }
  }

  function syncKaoQuickBtn() {
    if (!CFG.kaoQuickBtn || GRIM_PAUSED) {
      if (kaoQuickBtnEl) kaoQuickBtnEl.remove();
      kaoQuickBtnEl = null;
      closeQaPanel();
      return;
    }
    const promptRoot = document.querySelector('.prompt-box-container') || document.querySelector('ms-prompt-input, .prompt-input-wrapper, ms-prompt-box');
    const runBtn = promptRoot
      ? (promptRoot.querySelector('button.run-button, ms-run-button button') || document.querySelector('button.run-button, ms-run-button button'))
      : document.querySelector('button.run-button, ms-run-button button');
    const runHost = runBtn ? (runBtn.closest('ms-run-button') || runBtn) : null;
    if (!runHost || !runHost.parentElement) return;
    if (!kaoQuickBtnEl) {
      kaoQuickBtnEl = h('button', {
        id: 'grim-kao-quick-btn', type: 'button', 'data-pico': '1',
        title: 'Mở Shortcut & Kaomoji (Kaomoji · Lệnh Sys · Share lệnh · Link)',
        'aria-label': 'Shortcut & Kaomoji',
        on: {
          click: e => {
            e.preventDefault(); e.stopPropagation();
            toggleQaPanel(kaoQuickBtnEl);
          }
        }
      }, makeQaLineSvg('kaoqa'));
    }
    kaoQuickBtnEl.classList.toggle('is-on', qaOpen);
    const cBtn = document.getElementById('grim-prompt-compact-btn');
    const beforeNode = (cBtn && cBtn.parentElement === runHost.parentElement) ? cBtn : runHost;
    if (!kaoQuickBtnEl.isConnected || kaoQuickBtnEl.parentElement !== runHost.parentElement || kaoQuickBtnEl.nextSibling !== beforeNode) {
      try { runHost.parentElement.insertBefore(kaoQuickBtnEl, beforeNode); } catch (e) {}
    }
  }

  // ==================== THANH TRƯỢT TỪNG PHẢN HỒI CHO MOBILE (BÊN PHẢI, THƯA, TỰ ẨN KHI ĐỂ YÊN) ====================
  let scrubEl = null, scrubTip = null, scrubDragging = false, scrubLastIdx = -1, scrubHideTm = 0, scrubScrollBound = false;

  function wakeScrubber(holdMs = 1600) {
    if (!scrubEl || !scrubEl.classList.contains('is-vis')) return;
    scrubEl.classList.add('is-awake');
    clearTimeout(scrubHideTm);
    if (!scrubDragging) {
      scrubHideTm = setTimeout(() => {
        if (!scrubDragging && scrubEl) scrubEl.classList.remove('is-awake');
      }, holdMs);
    }
  }

  function hasNativeScrubberVisible() {
    const nat = document.querySelector('ms-prompt-scrollbar, .prompt-scrollbar, [class*="turn-scrollbar" i]');
    if (!nat) return false;
    const r = nat.getBoundingClientRect();
    const cs = window.getComputedStyle(nat);
    return r.width > 4 && r.height > 40 && cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function getTurnPreviewSnippet(turn, idx) {
    const isUser = turn.classList.contains('pico-user') || !!turn.querySelector('.chat-turn-container.user, [data-turn-role="User"]');
    const role = isUser ? getCurrentNames().u : getCurrentNames().a;
    const nodes = Array.from(turn.querySelectorAll('ms-text-chunk, ms-cmark-node')).filter(n => !n.closest(THOUGHT_ALL_SEL) && !n.closest('[data-pico]'));
    const raw = nodes.map(n => n.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
    return {
      head: `#${idx + 1} · ${role}`,
      body: raw ? (raw.slice(0, 110) + (raw.length > 110 ? '…' : '')) : '(Lượt chưa tải — thả tay để nhảy tới)'
    };
  }

  function ensureMobileScrubber() {
    const turns = getNavigableTurns();
    const isMobLayout = getEffectiveLayout() === 'mobile';
    const mode = CFG.scrubberMode || (CFG.showMobileScrubber ? 'mobile' : 'off');
    const modeOk = mode === 'both' || (mode === 'mobile' && isMobLayout);
    const shouldShow = !GRIM_PAUSED && modeOk && turns.length >= 2 && !hasNativeScrubberVisible() && !/\/library(\/|$)/.test(location.pathname);

    if (!scrubEl) {
      scrubEl = h('div', { id: 'grim-scrubber', 'data-pico': '1', title: 'Chạm/kéo để nhảy lượt · Nhấn giữ ~0.4s để xem trước không nhảy' });
      scrubTip = h('div', { id: 'grim-scrub-tip', 'data-pico': '1' });
      document.body.append(scrubEl, scrubTip);

      let scrubPreviewOnly = false, scrubHoldTm = 0, scrubDownY = 0;

      const pickByY = (clientY, doJump) => {
        const list = getNavigableTurns();
        if (!list.length) return;
        const firstTk = scrubEl.firstElementChild;
        const lastTk = scrubEl.lastElementChild;
        let topY, botY;
        if (firstTk && lastTk && firstTk !== lastTk) {
          topY = firstTk.getBoundingClientRect().top;
          botY = lastTk.getBoundingClientRect().bottom;
        } else {
          const r = scrubEl.getBoundingClientRect();
          topY = r.top + 8;
          botY = r.bottom - 8;
        }
        const ratio = clamp((clientY - topY) / Math.max(1, botY - topY), 0, 1);
        const idx = clamp(Math.round(ratio * (list.length - 1)), 0, list.length - 1);
        scrubLastIdx = idx;
        const info = getTurnPreviewSnippet(list[idx], idx);
        scrubTip.replaceChildren(
          h('b', {}, info.head + (scrubPreviewOnly ? ' · 👁️ Xem trước (thả không nhảy)' : '')),
          document.createTextNode(info.body)
        );
        scrubTip.style.setProperty('top', clamp(clientY - 30, 64, window.innerHeight - 130) + 'px', 'important');
        scrubTip.classList.add('is-show');
        const tCount = scrubEl.childElementCount;
        const activeTick = tCount > 1 ? Math.round(ratio * (tCount - 1)) : 0;
        Array.from(scrubEl.children).forEach((tk, i) => tk.classList.toggle('is-active', i === activeTick));
        if (doJump && !scrubPreviewOnly) {
          if (list[idx] && list[idx].classList.contains('grim-collapsed')) {
            antiLagExtra = 99999;
            applyAntiLag();
          }
          const scroller = getScrollParent(list[0]);
          scrollToTurnEl(list[idx], scroller);
        }
      };

      scrubEl.addEventListener('pointerdown', e => {
        scrubDragging = true;
        scrubPreviewOnly = false;
        scrubDownY = e.clientY;
        clearTimeout(scrubHoldTm);
        scrubHoldTm = setTimeout(() => {
          if (scrubDragging) {
            scrubPreviewOnly = true;
            pickByY(scrubDownY, false);
          }
        }, 380);
        wakeScrubber(1800);
        try { scrubEl.setPointerCapture(e.pointerId); } catch (err) {}
        pickByY(e.clientY, false);
        e.preventDefault();
      });
      scrubEl.addEventListener('pointermove', e => {
        if (!scrubDragging) return;
        if (Math.abs(e.clientY - scrubDownY) > 10 && !scrubPreviewOnly) clearTimeout(scrubHoldTm);
        scrubDownY = e.clientY;
        wakeScrubber(1800);
        pickByY(e.clientY, false);
        e.preventDefault();
      });
      const endScrub = e => {
        if (!scrubDragging) return;
        clearTimeout(scrubHoldTm);
        scrubDragging = false;
        try { scrubEl.releasePointerCapture(e.pointerId); } catch (err) {}
        pickByY(e.clientY, true);
        scrubPreviewOnly = false;
        setTimeout(() => { if (!scrubDragging && scrubTip) scrubTip.classList.remove('is-show'); }, 650);
        wakeScrubber(1500);
      };
      scrubEl.addEventListener('pointerup', endScrub);
      scrubEl.addEventListener('pointercancel', () => {
        clearTimeout(scrubHoldTm);
        scrubDragging = false;
        scrubPreviewOnly = false;
        if (scrubTip) scrubTip.classList.remove('is-show');
        wakeScrubber(1200);
      });
    }

    if (!scrubScrollBound) {
      scrubScrollBound = true;
      document.addEventListener('scroll', e => {
        const t = e.target;
        if (t instanceof Element && t.closest('#grim-modal-backdrop, .grim-submodal-backdrop, .pico-qa-panel')) return;
        wakeScrubber(1600);
      }, { capture: true, passive: true });
    }

    document.documentElement.setAttribute('data-grim-scrubber', shouldShow ? '1' : '0');
    if (shouldShow && turns[0]) {
      const mainSc = getScrollParent(turns[0]);
      if (mainSc && mainSc.setAttribute) mainSc.setAttribute('data-grim-main-scroll', '1');
    }
    scrubEl.classList.toggle('is-vis', shouldShow);
    if (!shouldShow) {
      scrubEl.classList.remove('is-awake');
      return;
    }
    if (scrubDragging) return;

    const anchorY = window.innerHeight * 0.28;
    let lo = 0, hi = turns.length - 1, activeIdx = turns.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const r = turns[mid].getBoundingClientRect();
      if (r.height > 0 && r.top <= anchorY && r.bottom >= anchorY) { activeIdx = mid; break; }
      if (r.top > anchorY) { activeIdx = mid; hi = mid - 1; }
      else { activeIdx = mid; lo = mid + 1; }
    }

    const railH = Math.max(120, window.innerHeight - 230);
    const maxTicks = clamp(Math.floor((railH + 14) / 17), 3, 24);
    const tickCount = Math.min(turns.length, maxTicks);
    const activeTick = tickCount > 1 ? Math.round((activeIdx / Math.max(1, turns.length - 1)) * (tickCount - 1)) : 0;

    if (scrubEl.childElementCount !== tickCount) {
      const ticks = [];
      for (let i = 0; i < tickCount; i++) {
        const mappedTurnIdx = tickCount > 1 ? Math.round((i / (tickCount - 1)) * (turns.length - 1)) : 0;
        const isU = turns[mappedTurnIdx] && turns[mappedTurnIdx].classList.contains('pico-user');
        ticks.push(h('span', { className: 'grim-scrub-tick' + (isU ? ' is-user' : '') + (i === activeTick ? ' is-active' : '') }));
      }
      scrubEl.replaceChildren(...ticks);
    } else {
      Array.from(scrubEl.children).forEach((tk, i) => tk.classList.toggle('is-active', i === activeTick));
    }
  }
  // ==================== 15. XỬ LÝ VĂN BẢN AN TOÀN, KÍNH MỜ PLAYGROUND/INPUT & FONT MARKDOWN ====================
  const QUOTE_RX = /("[^"\n]+"|“[^”\n]+”)/g;
  const BACKTICK_RX = /`([^`\n]+)`/g;
  const ITALIC_RX = /(?:^|[^*])\*([^*\n]+)\*(?!\*)/g;
  const styledTurnSet = new WeakSet();
  const styledLenMap = new WeakMap();
  const lastLenMap = new WeakMap();

  let _genWatchLen = 0, _genWatchTs = 0, _wasRunning = false, _genSilentTicks = 0;

  function isModelGenerating() {
    const isVis = el => {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const cs = window.getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    };

    const directHits = document.querySelectorAll(
      'button.run-button.stoppable, ms-run-button button.stoppable, .stoppable-spinner, [data-streaming="true"]'
    );
    for (let i = 0; i < directHits.length; i++) {
      if (isVis(directHits[i])) return true;
    }

    const runBtns = document.querySelectorAll('button.run-button, ms-run-button button');
    for (let i = 0; i < runBtns.length; i++) {
      const b = runBtns[i];
      if (!isVis(b)) continue;
      const txt = (b.textContent || '').trim();
      const aria = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '');
      if (/\b(Stop|Cancel|Dừng)\b/i.test(txt) || /\b(Stop|Cancel|Dừng)\b/i.test(aria)) return true;
      const icons = b.querySelectorAll('mat-icon, .material-symbols-outlined, .google-symbols, .material-icons');
      for (let j = 0; j < icons.length; j++) {
        if (/^(stop|stop_circle|cancel)$/i.test((icons[j].textContent || '').trim())) return true;
      }
      if (Array.from(b.querySelectorAll('.stop-icon, [class*="stop" i]')).some(isVis)) return true;
    }

    // Dự phòng khi GGAI đổi class nút: chỉ tính đang viết khi độ dài chữ của phản hồi cuối thực sự TĂNG thêm
    const turns = document.querySelectorAll('ms-chat-turn');
    if (turns.length) {
      const last = turns[turns.length - 1];
      if (last && !last.classList.contains('pico-user')) {
        const curLen = (last.textContent || '').length;
        const now = Date.now();
        if (curLen > _genWatchLen) {
          if (_genWatchLen > 0) _genWatchTs = now;
          _genWatchLen = curLen;
        } else if (curLen < _genWatchLen) {
          _genWatchLen = curLen;
        }
        if (_genWatchTs && (now - _genWatchTs) < 1600) return true;
      }
    }
    return false;
  }

  let pipDoneAlertUntil = 0, lastGenDoneTs = 0, pendingFinishStyle = false;

  function styleFinishedLastTurn() {
    if (thBusy || isModelGenerating()) return false;
    const turns = document.querySelectorAll('ms-chat-turn');
    if (!turns.length) return false;
    const last = turns[turns.length - 1];
    if (!last) return false;
    const P = getPalette();
    const svg = getPixelSVGs(P);
    const info = classifyTurn(last);
    syncTurnSpeaker(last, info.isUser, P, svg);
    syncTurnFooter(last, info);
    if (info.isUser) flattenUserBubble(last);
    wrapQuotesInContainer(last, P);
    traverseAndStyleElements(last, P, true);
    styledTurnSet.add(last);
    markTurnContentStyled(last);
    pendingFinishStyle = false;
    if (!info.isUser && !info.isThoughtOnly && (_awaitingAiSysScan || CFG.sysCmdAutoScan)) {
      const lk = turnKey(last);
      const isNewAfterTrigger = _awaitingAiSysScan && lk !== _awaitingSysScanBaseKey;
      if (isNewAfterTrigger) {
        const mdLast = extractTurnMarkdown(last);
        const parsedAi = parseStructuredPipeCommands(mdLast, false);
        _awaitingAiSysScan = false;
        _awaitingSysScanBaseKey = '';
        if (parsedAi.length >= 1) {
          safeRun('sysCmdAutoDetect', () => importCommandsFromLastAiTurn(true, false));
        }
      } else if (CFG.sysCmdAutoScan && !_handledSysScanTurns.has(lk)) {
        const mdLast = extractTurnMarkdown(last);
        const parsedAi = parseStructuredPipeCommands(mdLast, true);
        _handledSysScanTurns.add(lk);
        if (parsedAi.length >= 2) {
          safeRun('sysCmdAutoDetect', () => importCommandsFromLastAiTurn(true, true));
        }
      }
    }
    return true;
  }

  function resetGenTimer() {
    pipGenStart = 0;
    _wasRunning = false;
    _genSilentTicks = 0;
    _genWatchLen = 0;
    _genWatchTs = 0;
  }

  function checkGenTransition() {
    const running = isModelGenerating();
    if (running) {
      _genSilentTicks = 0;
      if (!_wasRunning) {
        _wasRunning = true;
        pipGenStart = Date.now();
        pipDoneAlertUntil = 0;
        pendingFinishStyle = true;
        startBgKeepAlive();
        playSound('think');
      } else if (!pipGenStart) {
        pipGenStart = Date.now();
      }
    } else if (_wasRunning) {
      _genSilentTicks++;
      if (_genSilentTicks >= 2) {
        _wasRunning = false;
        _genSilentTicks = 0;
        pipGenStart = 0;
        lastGenDoneTs = Date.now();
        pipDoneAlertUntil = lastGenDoneTs + 14000;
        pendingFinishStyle = true;
        _lastBadgeSig = '';
        stopBgKeepAlive(2500);
        playSound('finish');
        safeRun('gmailLogDone', () => recordGmailChatSession(true));
        if (CFG.sysCmdAutoScan) setTimeout(() => safeRun('sysAutoScan', () => importCommandsFromLastAiTurn(true, true)), 650);
        if (typeof drawPiPFrame === 'function' && isPiPActive()) drawPiPFrame();
        // Tô màu luôn phản hồi vừa xong
        setTimeout(() => { styleFinishedLastTurn(); }, 550);
      }
    } else if (pipGenStart) {
      pipGenStart = 0;
    }
  }

  function hasTurnStoppedGrowing(turn) {
    const len = (turn.textContent || '').length;
    if (len === 0) return false;
    const now = Date.now();
    if (pendingFinishStyle && !isModelGenerating() && (now - lastGenDoneTs >= 450)) {
      lastLenMap.set(turn, { len, t: now - 3000 });
      return true;
    }
    const rec = lastLenMap.get(turn);
    if (!rec || rec.len !== len) {
      lastLenMap.set(turn, { len, t: now });
      return false;
    }
    return (now - rec.t) >= 1200;
  }

  function styleInlineCodeEl(el, P) {
    el.style.setProperty('font-family', 'var(--font-code)', 'important');
    el.style.setProperty('font-size', '0.86em', 'important');
    el.style.setProperty('font-weight', '700', 'important');
    el.style.setProperty('background', rgba(P.codeCol, P.dark ? 0.16 : 0.11), 'important');
    el.style.setProperty('background-color', rgba(P.codeCol, P.dark ? 0.16 : 0.11), 'important');
    el.style.setProperty('color', P.codeCol, 'important');
    el.style.setProperty('-webkit-text-fill-color', P.codeCol, 'important');
    el.style.setProperty('padding', '1px 7px', 'important');
    el.style.setProperty('margin', '0 2px', 'important');
    el.style.setProperty('border', '1.2px solid ' + rgba(P.codeCol, 0.55), 'important');
    el.style.setProperty('border-radius', '5px', 'important');
    el.style.setProperty('display', 'inline-block', 'important');
    el.style.setProperty('line-height', '1.32', 'important');
  }

  function injectShadowEmphCSS(shadowRoot, P) {
    let s = shadowRoot.getElementById('grim-shadow-emph');
    if (!s) {
      s = document.createElement('style');
      s.id = 'grim-shadow-emph';
      shadowRoot.appendChild(s);
    }
    const css = `
      ms-code-block, .code-block:not(ms-code-block .code-block) {
        background: var(--grim-md-bg) !important;
        background-color: var(--grim-md-bg) !important;
        border: 1.5px solid var(--grim-md-bd) !important;
        border-radius: 12px !important;
        box-shadow: 0 4px 18px rgba(0,0,0,0.28) !important;
        --mat-expansion-container-background-color: transparent !important;
      }
      ms-code-block .code-block, ms-code-block mat-expansion-panel, ms-code-block mat-expansion-panel-header,
      ms-code-block .code-block-header, ms-code-block div, ms-code-block pre, ms-code-block code {
        background: transparent !important; background-color: transparent !important;
        border: none !important; box-shadow: none !important;
      }
      ms-code-block mat-expansion-panel-header, ms-code-block .code-block-header, ms-code-block [class*="header" i] {
        position: relative !important; top: auto !important; transform: none !important;
        border-bottom: none !important;
      }
      ms-code-block *:not(mat-icon):not(.material-symbols-outlined):not(.google-symbols):not([class*="icon"]),
      .code-block *:not(mat-icon):not(.material-symbols-outlined):not(.google-symbols):not([class*="icon"]),
      pre, pre *, code, code * {
        font-family: var(--font-code) !important;
      }
      ms-code-block pre, ms-code-block code, ms-code-block pre *, ms-code-block code *,
      .code-block pre, .code-block code, .code-block pre *, .code-block code *, pre, pre * {
        font-size: clamp(10px, calc(var(--pico-fs, 15.5px) * var(--pico-code-scale, 0.80)), 20px) !important;
        line-height: 1.48 !important;
      }
      :not(pre) > code, blockquote code, p code, li code, .pico-inline-code, .sl-inline-code, .inline-code {
        font-family: var(--font-code) !important; font-size: 0.86em !important; font-weight: 700 !important;
        background: ${rgba(P.codeCol, P.dark ? 0.16 : 0.11)} !important;
        background-color: ${rgba(P.codeCol, P.dark ? 0.16 : 0.11)} !important;
        color: ${P.codeCol} !important; -webkit-text-fill-color: ${P.codeCol} !important;
        padding: 1px 7px !important; margin: 0 2px !important;
        border: 1.2px solid ${rgba(P.codeCol, 0.55)} !important; border-radius: 5px !important;
        display: inline-block !important; line-height: 1.32 !important;
      }
      strong, b, strong *, b * { color: var(--grim-bold, ${P.boldCol}) !important; -webkit-text-fill-color: var(--grim-bold, ${P.boldCol}) !important; font-weight: 700 !important; }
      em, i, .pico-italic, .sl-italic, em *, i *, .pico-italic *, .sl-italic * { color: var(--grim-em, ${P.emCol}) !important; -webkit-text-fill-color: var(--grim-em, ${P.emCol}) !important; font-style: italic !important; }
      .pico-quote, .sl-quote, q, .pico-quote *, .sl-quote *, q * { color: var(--grim-quote, ${P.quoteCol}) !important; -webkit-text-fill-color: var(--grim-quote, ${P.quoteCol}) !important; font-weight: 600 !important; }
    `;
    if (s.textContent !== css) s.textContent = css;
  }

  function applyMarkdownCodeStyles(root, P) {
    if (!root || !root.querySelectorAll) return;
    const blocks = root.querySelectorAll('ms-code-block, .code-block:not(ms-code-block .code-block)');
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      blk.style.setProperty('background', 'var(--grim-md-bg)', 'important');
      blk.style.setProperty('background-color', 'var(--grim-md-bg)', 'important');
      const sk = getSkin();
      if (sk.styleCodeBlock) {
        sk.styleCodeBlock(blk);
      } else {
        blk.style.setProperty('border', '1.5px solid var(--grim-md-bd)', 'important');
        blk.style.setProperty('border-radius', '12px', 'important');
        blk.style.setProperty('box-shadow', '0 4px 18px rgba(0, 0, 0, 0.28)', 'important');
      }
      const inner = blk.querySelectorAll('.code-block, mat-expansion-panel, mat-expansion-panel-header, .code-block-header, .mat-expansion-panel-body, .mat-expansion-panel-content, div, pre, code');
      for (let j = 0; j < inner.length; j++) {
        inner[j].style.setProperty('background', 'transparent', 'important');
        inner[j].style.setProperty('background-color', 'transparent', 'important');
        inner[j].style.setProperty('border', 'none', 'important');
        inner[j].style.setProperty('box-shadow', 'none', 'important');
      }
      const hdrs = blk.querySelectorAll('mat-expansion-panel-header, .mat-expansion-panel-header, .code-block-header, [class*="header" i]');
      for (let j = 0; j < hdrs.length; j++) {
        hdrs[j].style.setProperty('position', 'relative', 'important');
        hdrs[j].style.setProperty('top', 'auto', 'important');
        hdrs[j].style.setProperty('transform', 'none', 'important');
        hdrs[j].style.setProperty('border-bottom', 'none', 'important');
      }
      const txtEls = blk.querySelectorAll('pre, code, pre *, code *, span:not([class*="icon"])');
      for (let k = 0; k < txtEls.length; k++) {
        txtEls[k].style.setProperty('font-family', 'var(--font-code)', 'important');
      }
    }
  }

  function tagRenderedItalics(root) {
    if (!root || !root.querySelectorAll) return;
    const skipSel = 'ms-thought-chunk, ms-code-block, pre, code, button, [data-pico]';
    const direct = root.querySelectorAll('em, i, .italic, [class*="italic" i], [style*="italic" i]');
    for (let i = 0; i < direct.length; i++) {
      const el = direct[i];
      if (!el.classList.contains('pico-italic') && !el.closest(skipSel)) el.classList.add('pico-italic');
    }
    // Gom toàn bộ thao tác đọc getComputedStyle trước rồi mới ghi class (tránh Forced Reflow gây khựng khi lướt)
    const spans = root.querySelectorAll('span:not(.pico-italic):not(.pico-quote):not(.pico-inline-code)');
    const toTag = [];
    for (let i = 0; i < spans.length; i++) {
      const el = spans[i];
      if (el.children.length > 0) continue;
      if (el.closest('ms-thought-chunk, ms-code-block, pre, code, button, [data-pico], .pico-italic, em, i')) continue;
      const fs = window.getComputedStyle(el).fontStyle;
      if (fs !== 'italic' && fs !== 'oblique') continue;
      const pFs = el.parentElement ? window.getComputedStyle(el.parentElement).fontStyle : 'normal';
      if (pFs !== 'italic' && pFs !== 'oblique') toTag.push(el);
    }
    for (let i = 0; i < toTag.length; i++) toTag[i].classList.add('pico-italic');
  }

  function traverseAndStyleElements(root, P, allowMutateText) {
    if (!root) return;
    if (root instanceof ShadowRoot) injectShadowEmphCSS(root, P);
    if (root.querySelector && root.querySelector('ms-code-block, .code-block')) {
      applyMarkdownCodeStyles(root, P);
    }
    if (allowMutateText) tagRenderedItalics(root);
    const hosts = root.querySelectorAll ? root.querySelectorAll('ms-cmark-node') : [];
    for (let i = 0; i < hosts.length; i++) {
      if (hosts[i].shadowRoot) traverseAndStyleElements(hosts[i].shadowRoot, P, allowMutateText);
    }
  }

  function wrapQuotesInContainer(root, P) {
    if (!root) return;
    const RAW_SKIP_SEL = 'code, pre, ms-code-block, ms-thought-chunk, ms-thinking-chunk, .grim-turn-speaker, .pico-quote, .pico-inline-code, .pico-italic, .sl-quote, .sl-italic, em, i, button, script, style, [data-pico]';
    const Q_SKIP_SEL = 'pre, ms-code-block, ms-thought-chunk, ms-thinking-chunk, .grim-turn-speaker, .pico-quote, .sl-quote, q, button, script, style, [data-pico]';
    const CODE_SEL = 'code, .pico-inline-code, .sl-inline-code, .inline-code';
    const STYLED_SEL = 'strong, b, em, i, .italic, [class*="italic" i], [style*="italic" i], .pico-italic, .sl-italic, code, .pico-inline-code, .sl-inline-code, .inline-code';
    const BLOCK_SEL = 'p, li, blockquote, dd, dt, td, th, h1, h2, h3, h4, h5, h6';

    // Bước 1: Bọc các thẻ `code` và *nghiêng* dạng markdown thô còn sót trước để bước 2 nhận diện thoại xuyên thẻ mượt mà
    const rawWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest(RAW_SKIP_SEL)) return NodeFilter.FILTER_REJECT;
        const val = n.nodeValue || '';
        BACKTICK_RX.lastIndex = 0; ITALIC_RX.lastIndex = 0;
        return (BACKTICK_RX.test(val) || ITALIC_RX.test(val)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    const rawNodes = [];
    let rn;
    while ((rn = rawWalker.nextNode())) rawNodes.push(rn);

    for (let j = 0; j < rawNodes.length; j++) {
      const tn = rawNodes[j];
      const txt = tn.nodeValue;
      const inlineRx = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
      const frag = document.createDocumentFragment();
      let last = 0, m, changed = false;
      while ((m = inlineRx.exec(txt)) !== null) {
        if (m.index > last) frag.append(document.createTextNode(txt.slice(last, m.index)));
        const token = m[0];
        if (token.startsWith('`') && token.endsWith('`')) {
          const codeEl = h('code', { className: 'pico-inline-code' }, token.slice(1, -1));
          styleInlineCodeEl(codeEl, P);
          frag.append(codeEl);
          changed = true;
        } else if (token.startsWith('**') && token.endsWith('**')) {
          frag.append(document.createTextNode(token));
        } else if (token.startsWith('*') && token.endsWith('*')) {
          frag.append(h('em', { className: 'pico-italic' }, token.slice(1, -1)));
          changed = true;
        }
        last = inlineRx.lastIndex;
      }
      if (!changed) continue;
      if (last < txt.length) frag.append(document.createTextNode(txt.slice(last)));
      if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
    }

    // Bước 2: Gom các mảnh chữ theo từng đoạn (<p>, <li>, <blockquote>...) để tô màu lời thoại "..." / “...” xuyên qua <em>, <strong>, <code>
    const groups = new Map();
    const qWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(n) {
        if (n.nodeType === 1) {
          if (n.matches && n.matches(Q_SKIP_SEL)) return NodeFilter.FILTER_REJECT;
          return n.tagName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        }
        const p = n.parentElement;
        if (!p || p.closest(Q_SKIP_SEL)) return NodeFilter.FILTER_REJECT;
        return n.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    let qn;
    while ((qn = qWalker.nextNode())) {
      const hostEl = qn.parentElement;
      if (!hostEl) continue;
      // Gom theo khối đoạn văn thực thụ; không cắt đôi đoạn theo thẻ ms-cmark-node nội dòng bọc quanh <code>/<em>/<strong>
      const blk = hostEl.closest(BLOCK_SEL) || hostEl.closest('ms-text-chunk, .user-chunk, .turn-content') || root;
      let arr = groups.get(blk);
      if (!arr) { arr = []; groups.set(blk, arr); }
      arr.push(qn);
    }

    groups.forEach((nodes, blkEl) => {
      // Chỉ coi ký tự '\n' là ngắt dòng thật khi khối có white-space: pre / pre-wrap / pre-line;
      // trong thẻ HTML thường (<p>, <li>...), '\n' do Angular template chèn giữa các node nội dòng chỉ là dấu cách!
      let preserveNl = false;
      try {
        if (blkEl && blkEl.nodeType === 1) {
          preserveNl = /^pre/i.test(window.getComputedStyle(blkEl).whiteSpace || '');
        }
      } catch (e) {}

      const meta = nodes.map(n => {
        if (n.nodeType !== 3) return { br: true };
        const p = n.parentElement;
        const isCode = !!(p && p.closest(CODE_SEL));
        const isStyled = isCode || !!(p && p.closest(STYLED_SEL));
        return { br: false, node: n, txt: n.nodeValue || '', isCode, isStyled };
      });

      const pairs = [];
      let openQ = null;
      for (let i = 0; i < meta.length; i++) {
        const it = meta[i];
        if (it.br) { openQ = null; continue; }
        if (it.isCode) continue; // Bỏ qua dấu ngoặc bên trong `code` để không làm lệch cặp thoại bên ngoài
        const txt = it.txt;
        for (let c = 0; c < txt.length; c++) {
          const ch = txt[c];
          if (ch === '\n') {
            if (preserveNl) openQ = null;
            continue;
          }
          if (!openQ) {
            if (ch === '"') openQ = { closeCh: '"', ni: i, ci: c };
            else if (ch === '“') openQ = { closeCh: '”', ni: i, ci: c };
          } else if (ch === openQ.closeCh) {
            if (i > openQ.ni || c > openQ.ci + 1) {
              pairs.push({ sN: openQ.ni, sC: openQ.ci, eN: i, eC: c + 1 });
            }
            openQ = null;
          }
        }
      }
      if (!pairs.length) return;

      const nodeRanges = new Map();
      for (let pIdx = 0; pIdx < pairs.length; pIdx++) {
        const pr = pairs[pIdx];
        const isSingleNode = (pr.sN === pr.eN);
        for (let k = pr.sN; k <= pr.eN; k++) {
          const it = meta[k];
          if (it.br || it.isStyled) continue;
          const st = (k === pr.sN) ? pr.sC : 0;
          const en = (k === pr.eN) ? pr.eC : it.txt.length;
          if (st >= en) continue;
          let part = '';
          if (!isSingleNode) {
            if (k === pr.sN) part = 'start';
            else if (k === pr.eN) part = 'end';
            else part = 'mid';
          }
          let rList = nodeRanges.get(k);
          if (!rList) { rList = []; nodeRanges.set(k, rList); }
          rList.push({ st, en, part });
        }
      }

      nodeRanges.forEach((ranges, k) => {
        const tn = meta[k].node;
        if (!tn || !tn.parentNode) return;
        const txt = meta[k].txt;
        const frag = document.createDocumentFragment();
        let last = 0;
        for (let r = 0; r < ranges.length; r++) {
          const rg = ranges[r];
          if (rg.st > last) frag.append(document.createTextNode(txt.slice(last, rg.st)));
          const sp = h('span', { className: 'pico-quote' }, txt.slice(rg.st, rg.en));
          if (rg.part) sp.setAttribute('data-q-part', rg.part);
          frag.append(sp);
          last = rg.en;
        }
        if (last < txt.length) frag.append(document.createTextNode(txt.slice(last)));
        tn.parentNode.replaceChild(frag, tn);
      });
    });

    const hosts = root.querySelectorAll ? root.querySelectorAll('ms-cmark-node') : [];
    for (let i = 0; i < hosts.length; i++) {
      if (hosts[i].shadowRoot) wrapQuotesInContainer(hosts[i].shadowRoot, P);
    }
  }

  function flattenUserBubble(turn) {
    if (!turn) return;
    const clean = root => {
      if (!root) return;
      if (root instanceof ShadowRoot) {
        let st = root.getElementById('grim-user-shadow-flat');
        if (!st) {
          st = document.createElement('style');
          st.id = 'grim-user-shadow-flat';
          st.textContent = `
            div, p, section, article, ms-prompt-chunk, ms-text-chunk, ms-cmark-node {
              background: transparent !important; background-color: transparent !important;
              border: none !important; box-shadow: none !important; border-radius: 0 !important;
              max-width: 100% !important; width: 100% !important;
              margin-left: 0 !important; margin-right: 0 !important;
              padding-left: 0 !important; padding-right: 0 !important;
              text-align: left !important; box-sizing: border-box !important;
            }
          `;
          root.appendChild(st);
        }
      }
      const els = root.querySelectorAll ? root.querySelectorAll('div, p, section, article, ms-prompt-chunk, ms-text-chunk, ms-cmark-node') : [];
      for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (el.shadowRoot) clean(el.shadowRoot);
        if (el.closest('[data-pico], .grim-turn-speaker, .actions, .actions-container, .turn-footer, ms-chat-turn-options, button, pre, ms-code-block')) continue;
        const cs = window.getComputedStyle(el);
        if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
          el.style.setProperty('background', 'transparent', 'important');
          el.style.setProperty('background-color', 'transparent', 'important');
          el.style.setProperty('border-radius', '0', 'important');
          el.style.setProperty('border', 'none', 'important');
          el.style.setProperty('box-shadow', 'none', 'important');
        }
        el.style.setProperty('max-width', '100%', 'important');
        el.style.setProperty('width', '100%', 'important');
        el.style.setProperty('margin-left', '0', 'important');
        el.style.setProperty('margin-right', '0', 'important');
        el.style.setProperty('padding-left', '0', 'important');
        el.style.setProperty('padding-right', '0', 'important');
        el.style.setProperty('text-align', 'left', 'important');
        el.style.setProperty('box-sizing', 'border-box', 'important');
      }
    };
    clean(turn);
  }

  function setStyleImpIfDiff(el, prop, val) {
    if (!el || !el.style) return;
    if (el.style.getPropertyValue(prop) === val && el.style.getPropertyPriority(prop) === 'important') return;
    el.style.setProperty(prop, val, 'important');
  }

  // Ép trong suốt kính mờ cho Playground, 2 thanh bên (PC + Mobile) và khung Input
  function applyGlassToChrome(P) {
    const op = clamp(typeof CFG.opacity === 'number' ? CFG.opacity : 0.58, 0, 1);
    const chromeGlassBg = rgba(P.bgPanel, clamp(op * 0.35, 0.12, 0.35));
    const sideGlassBg = rgba(P.bgPanel, clamp(op + 0.38, 0.88, 0.96));
    const vnBoxBg = rgba(P.bgCard, clamp(op * 0.72, 0.18, 0.88));
    const blurVal = 'blur(12px) saturate(135%)';

    // 0. Gỡ sạch nền đục & lớp làm mờ trên mọi khung bọc chính từ Playground/Chat lên tới body ngay khi tải trang
    const mainAnchors = [
      document.querySelector('ms-autoscroll-container'),
      document.querySelector('ms-chat-session-view'),
      document.querySelector('ms-playground'),
      document.querySelector('main'),
      findActiveInput()
    ].filter(Boolean);
    const PROTECT_BG_SEL = '[data-sph], .prompt-box-container, .grim-vn-cast, #grim-modal-backdrop, .grim-submodal-backdrop, .pico-qa-dock, ms-system-instructions, ms-system-instructions-panel, [class*="system-instruction" i], .cdk-overlay-container, .cdk-overlay-pane, mat-dialog-container, .mat-mdc-dialog-container, .mat-mdc-dialog-surface, [role="dialog"], ms-right-side-panel, ms-run-settings, .right-side-panel, [data-grim-sys-panel="1"]';
    for (const anchor of mainAnchors) {
      if (anchor.closest && anchor.closest('ms-system-instructions, [class*="system-instruction" i], .cdk-overlay-container, [role="dialog"], ms-right-side-panel, ms-run-settings')) continue;
      for (let p = anchor; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        if (p.matches(PROTECT_BG_SEL)) continue;
        if (p.getAttribute('data-pico-pc')) continue;
        if (p.getAttribute('data-pico-lib') !== 'page') p.setAttribute('data-pico-lib', 'page');
        setStyleImpIfDiff(p, 'background', 'transparent');
        setStyleImpIfDiff(p, 'background-color', 'transparent');
        setStyleImpIfDiff(p, 'background-image', 'none');
        setStyleImpIfDiff(p, 'backdrop-filter', 'none');
        setStyleImpIfDiff(p, '-webkit-backdrop-filter', 'none');
      }
    }

    // 1. Xử lý ô Input theo từng Skin (Grimoire kính mờ · Cat tai trang trí & họa tiết · Y2K Terminal)
    const ta = findActiveInput();
    if (ta) {
      const box = ta.closest('.prompt-box-container') || ta.closest('.prompt-input-wrapper, ms-prompt-input');
      if (box) {
        const sk = getSkin();
        if (sk.stylePromptBox) {
          sk.stylePromptBox(box, P, vnBoxBg, blurVal);
        } else {
          box.querySelectorAll(':scope > .cat-prompt-ear').forEach(el => el.remove());
          box.style.setProperty('background', vnBoxBg, 'important');
          box.style.setProperty('background-color', vnBoxBg, 'important');
          box.style.setProperty('backdrop-filter', blurVal, 'important');
          box.style.setProperty('-webkit-backdrop-filter', blurVal, 'important');
        }
        box.querySelectorAll('div:not(.grim-vn-cast):not(.grim-vn-cast *), textarea, form').forEach(el => {
          if (el.closest('button, .grim-vn-cast, .cat-prompt-ear')) return;
          el.style.setProperty('background', 'transparent', 'important');
          el.style.setProperty('background-color', 'transparent', 'important');
        });
      }
    }

    const isBarSized = (el, maxH) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.top >= -4 && r.top <= 16 && r.height >= 36 && r.height <= maxH && r.width >= window.innerWidth * 0.78;
    };
    const isSideSized = (el, side) => {
      if (!el) return false;
      if (el.querySelector('ms-autoscroll-container, ms-chat-session-view, ms-playground, ms-prompt-box, main')) return false;
      const r = el.getBoundingClientRect();
      const maxSideW = Math.min(420, Math.round(window.innerWidth * 0.86));
      if (r.height < window.innerHeight * 0.55 || r.width < 150 || r.width > maxSideW) return false;
      return side === 'left' ? (r.left >= -4 && r.left <= 12) : (r.right >= window.innerWidth - 12);
    };

    // 2. Làm trong suốt thanh tiêu đề phía trên (kiểm tra kích thước thật <= 95px để không làm mờ nền chính)
    const topEl = findTopbarScope();
    if (topEl) {
      document.querySelectorAll('[data-pico-pc="topbar"]').forEach(old => {
        if (old !== topEl) {
          old.removeAttribute('data-pico-pc');
          old.style.setProperty('background', 'transparent', 'important');
          old.style.setProperty('background-color', 'transparent', 'important');
          old.style.setProperty('backdrop-filter', 'none', 'important');
          old.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
        }
      });
      topEl.setAttribute('data-pico-pc', 'topbar');
      topEl.style.setProperty('background', chromeGlassBg, 'important');
      topEl.style.setProperty('background-color', chromeGlassBg, 'important');
      topEl.style.setProperty('backdrop-filter', blurVal, 'important');
      topEl.style.setProperty('-webkit-backdrop-filter', blurVal, 'important');
      topEl.style.setProperty('border', 'none', 'important');
      topEl.style.setProperty('box-shadow', 'none', 'important');
      topEl.querySelectorAll('div, section, header, ms-toolbar').forEach(d => {
        if (d.closest('button, input') || d.classList.contains('grim-top-av')) return;
        d.style.setProperty('background', 'transparent', 'important');
        d.style.setProperty('background-color', 'transparent', 'important');
        d.style.setProperty('backdrop-filter', 'none', 'important');
        d.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
      });
    }

    // 3. Làm trong suốt thanh Menu Google AI Studio bên trái (chỉ nhận phần tử rộng <= 420px, không dính khung toàn trang)
    const leftCandidates = Array.from(document.querySelectorAll('ms-navbar, ms-nav-bar, ms-nav-sidebar, ms-side-nav, mat-sidenav, nav, aside, [data-pico-pc="leftnav"]'));
    const leftNav = leftCandidates.find(el => isSideSized(el, 'left'));
    if (leftNav) {
      leftNav.setAttribute('data-pico-pc', 'leftnav');
      leftNav.style.setProperty('background', sideGlassBg, 'important');
      leftNav.style.setProperty('background-color', sideGlassBg, 'important');
      leftNav.style.setProperty('backdrop-filter', 'blur(16px) saturate(140%)', 'important');
      leftNav.style.setProperty('-webkit-backdrop-filter', 'blur(16px) saturate(140%)', 'important');
      leftNav.querySelectorAll('div, nav, aside, ul, footer, section, header').forEach(d => {
        if (d.closest('[data-pico], button, a.active, [aria-current="page"]')) return;
        const cs = window.getComputedStyle(d);
        if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
          d.style.setProperty('background', 'transparent', 'important');
          d.style.setProperty('background-color', 'transparent', 'important');
        }
      });
    }

    // 4. Làm nền mờ đọc rõ cho cột Run settings bên phải
    const rightCandidates = Array.from(document.querySelectorAll('ms-run-settings, ms-right-side-panel, .right-side-panel, aside, [data-pico-pc="rightpanel"]'));
    const rightPanel = rightCandidates.find(el => isSideSized(el, 'right'));
    if (rightPanel) {
      if (rightPanel.getAttribute('data-pico-pc') !== 'rightpanel') rightPanel.setAttribute('data-pico-pc', 'rightpanel');
      setStyleImpIfDiff(rightPanel, 'background', sideGlassBg);
      setStyleImpIfDiff(rightPanel, 'background-color', sideGlassBg);
      setStyleImpIfDiff(rightPanel, 'backdrop-filter', 'blur(16px) saturate(140%)');
      setStyleImpIfDiff(rightPanel, '-webkit-backdrop-filter', 'blur(16px) saturate(140%)');
      rightPanel.querySelectorAll(':scope > div, :scope > section, :scope > form').forEach(d => {
        if (d.closest('[data-pico], [data-sph], button, [class*="card"], ms-system-instructions, [class*="system-instruction" i], [data-grim-sys-panel="1"]')) return;
        if (d.matches('ms-system-instructions, [class*="system-instruction" i], [role="dialog"], [data-grim-sys-panel="1"]') || d.querySelector('ms-system-instructions, [class*="system-instruction" i], [data-grim-sys-panel="1"], textarea')) return;
        setStyleImpIfDiff(d, 'background', 'transparent');
        setStyleImpIfDiff(d, 'background-color', 'transparent');
      });
    }
  }

  function syncTurnSpeaker(turn, isUser, P, svg) {
    if (!turn) return;
    if (getSkin().hasFramedTurns) {
      const oldSp = turn.querySelector(':scope > .grim-turn-speaker');
      if (oldSp) oldSp.remove();
      if (!turn.querySelector(':scope > .pico-turn-av')) {
        turn.append(h('div', { className: 'pico-turn-av', 'data-pico': 'av', 'aria-hidden': 'true' }));
      }
      return;
    }
    const oldAv = turn.querySelector(':scope > .pico-turn-av');
    if (oldAv) oldAv.remove();
    const names = getCurrentNames();
    const avs = getCurrentAvatars();
    const nameTxt = isUser ? names.u : names.a;
    const avBg = isUser ? (avs.u ? `url("${avs.u}")` : svg.userDefaultAv) : (avs.a ? `url("${avs.a}")` : svg.aiDefaultAv);

    let sp = turn.querySelector(':scope > .grim-turn-speaker');
    if (!sp) {
      sp = h('div', { className: 'grim-turn-speaker', 'data-pico': '1' },
        h('span', { className: 'grim-turn-av' }),
        h('span', { className: 'grim-turn-name' })
      );
      turn.prepend(sp);
    }
    const avEl = sp.querySelector('.grim-turn-av');
    const nmEl = sp.querySelector('.grim-turn-name');
    if (avEl && avEl.style.backgroundImage !== avBg) avEl.style.backgroundImage = avBg;
    if (nmEl && nmEl.textContent !== nameTxt) nmEl.textContent = nameTxt;
  }

  function getSavedChatTitle() {
    const clean = s => String(s || '')
      .replace(/\s*[|–—-]\s*Google AI Studio.*$/i, '')
      .replace(/^Google AI Studio\s*[|–—-]?\s*/i, '')
      .trim();
    const docT = clean(document.title);
    if (docT && !/^(playground|untitled prompt|new prompt|prompts|history|my library)$/i.test(docT)) return docT;
    const inp = document.querySelector('input[aria-label*="prompt name" i], input[aria-label*="title" i], .prompt-title-input');
    if (inp && inp.value && inp.value.trim() && !/^untitled/i.test(inp.value.trim())) return inp.value.trim();
    return '';
  }

  function findTopbarScope() {
    const skipRx = '#grim-modal-backdrop, .grim-submodal-backdrop, #grim-hub-menu, .pico-qa-panel, .pico-qa-fab, #grim-fab, #anom-ticker, #anom-scanlines, ms-chat-turn, nav, mat-sidenav, ms-navbar, [data-pico-pc="leftnav"], [data-pico-pc="rightpanel"]';
    const directs = document.querySelectorAll('ms-toolbar, .playground-header, ms-playground-header, [data-pico-pc="topbar"], header');
    for (let i = 0; i < directs.length; i++) {
      const el = directs[i];
      if (!el || !el.isConnected || el.closest(skipRx)) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 160 && r.height >= 34 && r.height <= 104 && r.top >= -4 && r.top <= 48) return el;
    }
    if (typeof document.elementsFromPoint === 'function') {
      const xs = [Math.round(window.innerWidth * 0.28), Math.round(window.innerWidth * 0.52)];
      const ys = [26, 44];
      for (const y of ys) {
        for (const x of xs) {
          const els = document.elementsFromPoint(x, y) || [];
          for (const el of els) {
            if (!el || el.closest(skipRx)) continue;
            const r = el.getBoundingClientRect();
            if (r.width >= window.innerWidth * 0.45 && r.height >= 36 && r.height <= 104 && r.top >= -4 && r.top <= 48) {
              return el;
            }
          }
        }
      }
    }
    return null;
  }

  function updateTopbarCast(P, svg, names, avs) {
    const isLib = /\/library(\/|$)/.test(location.pathname);
    const wantTop = CFG.castPos === 'topbar' && !isLib;

    if (!wantTop) {
      document.querySelectorAll('.grim-top-cast').forEach(el => el.remove());
      document.querySelectorAll('[data-grim-pg-hidden="1"]').forEach(el => el.removeAttribute('data-grim-pg-hidden'));
      return;
    }

    const savedTitle = getSavedChatTitle();
    const isVisibleEl = el => {
      if (!el || !el.isConnected) return false;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 12 && r.height > 8 && r.top >= -4 && r.top < 85 && r.height < 64;
    };

    // 1. Tìm tiêu đề gốc trên PC (chỉ quét trong thanh topbar/header, tuyệt đối không quét vào vùng chat dài)
    let nativeTitleEl = null;
    const topScope = findTopbarScope();
    const titleCands = topScope
      ? topScope.querySelectorAll('h1, h2, span, div, a, p')
      : document.querySelectorAll('ms-toolbar h1, header h1, .playground-header h1, ms-header h1');
    for (let i = 0; i < titleCands.length; i++) {
      const n = titleCands[i];
      if (n.closest('button, [data-pico], .grim-top-cast, nav, mat-sidenav, ms-navbar, ms-run-settings, ms-right-side-panel, [data-pico-pc="leftnav"], [data-pico-pc="rightpanel"], ms-chat-turn')) continue;
      if (n.getAttribute('data-grim-pg-hidden') === '1') continue;
      if (!isVisibleEl(n)) continue;
      const txt = (n.textContent || '').trim();
      if (!txt || /^Playground$/i.test(txt) || /tokens?$/i.test(txt) || /^Google AI Studio$/i.test(txt) || /^Run settings$/i.test(txt)) continue;
      if (n.children.length === 0 && (
        (savedTitle && txt === savedTitle) ||
        n.tagName === 'H1' ||
        (n.parentElement && n.parentElement.querySelector('button[aria-label*="edit" i], button[aria-label*="rename" i], mat-icon'))
      )) {
        nativeTitleEl = n;
        break;
      }
    }

    // 2. Tìm chữ "Playground" trên giao diện thu nhỏ / Mobile (dùng TreeWalker quét mọi thẻ kể cả a/p/button)
    let pgEl = document.querySelector('[data-grim-pg-hidden="1"]');
    if (pgEl && (!pgEl.isConnected || pgEl.closest('[data-pico-pc="leftnav"], nav, mat-sidenav'))) pgEl = null;
    if (!pgEl) {
      const scopeRoot = topScope || document.body;
      const walker = document.createTreeWalker(scopeRoot, NodeFilter.SHOW_TEXT, {
        acceptNode(tn) {
          if (!tn.nodeValue || !/^\s*Playground\s*$/i.test(tn.nodeValue)) return NodeFilter.FILTER_SKIP;
          const p = tn.parentElement;
          if (!p || p.closest('[data-pico], .grim-top-cast, nav, mat-sidenav, ms-navbar, [data-pico-pc="leftnav"], ms-chat-turn, #grim-modal-backdrop, .grim-submodal-backdrop, #grim-hub-menu')) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      let tn;
      while ((tn = walker.nextNode())) {
        const p = tn.parentElement;
        if (p && isVisibleEl(p)) {
          pgEl = p;
          break;
        }
      }
    }

    // Đánh dấu thanh topbar cha để Zen Mode ẩn sạch
    const anchorForBar = nativeTitleEl || pgEl;
    if (anchorForBar) {
      let bar = anchorForBar.parentElement, chosenBar = null;
      for (let k = 0; k < 7 && bar && bar !== document.body; k++, bar = bar.parentElement) {
        const br = bar.getBoundingClientRect();
        if (br.width >= window.innerWidth * 0.5 && br.height >= 40 && br.height <= 96 && br.top <= 16) chosenBar = bar;
      }
      if (chosenBar) {
        document.querySelectorAll('[data-pico-pc="topbar"]').forEach(old => { if (old !== chosenBar) old.removeAttribute('data-pico-pc'); });
        chosenBar.setAttribute('data-pico-pc', 'topbar');
      }
    }

    const aBg = avs.a ? `url("${avs.a}")` : svg.aiDefaultAv;
    const titleTxt = savedTitle || names.a;

    // Ưu tiên chế độ PC (đã có tiêu đề gốc -> chỉ chèn Avatar ngay trước tiêu đề, không nhân đôi chữ)
    if (nativeTitleEl && nativeTitleEl.parentElement) {
      if (pgEl) pgEl.removeAttribute('data-grim-pg-hidden');
      const host = nativeTitleEl.parentElement;
      document.querySelectorAll('.grim-top-cast').forEach(el => { if (el.parentElement !== host) el.remove(); });
      let badge = host.querySelector(':scope > .grim-top-cast');
      if (!badge) {
        badge = h('div', { className: 'grim-top-cast is-av-only', 'data-pico': '1' },
          h('span', { className: 'grim-top-av' }),
          h('span', { className: 'grim-top-name' })
        );
        host.insertBefore(badge, nativeTitleEl);
      } else {
        badge.classList.add('is-av-only');
        if (badge.nextSibling !== nativeTitleEl) host.insertBefore(badge, nativeTitleEl);
      }
      const avEl = badge.querySelector('.grim-top-av');
      if (avEl) {
        avEl.style.setProperty('background-image', aBg, 'important');
        avEl.style.setProperty('background-size', 'cover', 'important');
        avEl.style.setProperty('background-position', 'center', 'important');
      }
      return;
    }

    // Chế độ Mobile / Cửa sổ thu nhỏ (có chữ "Playground" -> ẩn "Playground" và hiện Avatar + Tên truyện)
    if (!pgEl || !pgEl.parentElement) return;
    pgEl.setAttribute('data-grim-pg-hidden', '1');
    const host = pgEl.parentElement;
    document.querySelectorAll('.grim-top-cast').forEach(el => { if (el.parentElement !== host) el.remove(); });

    let badge = host.querySelector(':scope > .grim-top-cast');
    if (!badge) {
      badge = h('div', { className: 'grim-top-cast', 'data-pico': '1' },
        h('span', { className: 'grim-top-av' }),
        h('span', { className: 'grim-top-name' })
      );
      host.insertBefore(badge, pgEl);
    } else {
      badge.classList.remove('is-av-only');
    }
    const avEl = badge.querySelector('.grim-top-av');
    const nmEl = badge.querySelector('.grim-top-name');
    if (avEl) {
      avEl.style.setProperty('background-image', aBg, 'important');
      avEl.style.setProperty('background-size', 'cover', 'important');
      avEl.style.setProperty('background-position', 'center', 'important');
    }
    if (nmEl && nmEl.textContent !== titleTxt) {
      nmEl.textContent = titleTxt;
      nmEl.title = titleTxt;
    }
  }

  function updateVNPromptCast() {
    const P = computePalette();
    const svg = getSkin().getSVGs(P);
    const names = getCurrentNames();
    const avs = getCurrentAvatars();
    updateTopbarCast(P, svg, names, avs);

    const host = document.querySelector('.prompt-box-container') || document.querySelector('.prompt-input-wrapper, ms-prompt-input');
    if (!host) return;
    let cast = host.querySelector(':scope > .grim-vn-cast');
    if (!getSkin().hasVnCastPrompt || CFG.castPos !== 'prompt') {
      if (cast) cast.remove();
      return;
    }
    const uBg = avs.u ? `url("${avs.u}")` : svg.userDefaultAv;
    const aBg = avs.a ? `url("${avs.a}")` : svg.aiDefaultAv;

    if (!cast) {
      cast = h('div', { className: 'grim-vn-cast', 'data-pico': '1' },
        h('div', { className: 'grim-vn-actor is-user' },
          h('div', { className: 'grim-vn-portrait' }),
          h('div', { className: 'grim-vn-tag' }, h('small', {}, 'USER'), h('span', { className: 'grim-u-name' }))
        ),
        h('div', { className: 'grim-vn-actor is-ai' },
          h('div', { className: 'grim-vn-portrait' }),
          h('div', { className: 'grim-vn-tag' }, h('small', {}, 'PARTNER'), h('span', { className: 'grim-a-name' }))
        )
      );
      host.prepend(cast);
    }
    const uAv = cast.querySelector('.is-user .grim-vn-portrait');
    const aAv = cast.querySelector('.is-ai .grim-vn-portrait');
    const uNm = cast.querySelector('.grim-u-name');
    const aNm = cast.querySelector('.grim-a-name');
    if (uAv) {
      uAv.style.setProperty('background-image', uBg, 'important');
      uAv.style.setProperty('background-size', 'cover', 'important');
      uAv.style.setProperty('background-position', 'center', 'important');
    }
    if (aAv) {
      aAv.style.setProperty('background-image', aBg, 'important');
      aAv.style.setProperty('background-size', 'cover', 'important');
      aAv.style.setProperty('background-position', 'center', 'important');
    }
    if (uNm && uNm.textContent !== names.u) uNm.textContent = names.u;
    if (aNm && aNm.textContent !== names.a) aNm.textContent = names.a;
  }
  function makeLaunchPaletteSvg() {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const p1 = document.createElementNS(NS, 'path');
    p1.setAttribute('d', 'M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4.5A4.5 4.5 0 0 0 12 3z');
    s.appendChild(p1);
    [[7.5, 10.5], [10.5, 7.5], [14.5, 7.5]].forEach(([cx, cy]) => {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', String(cx)); c.setAttribute('cy', String(cy)); c.setAttribute('r', '1.15');
      c.setAttribute('fill', 'currentColor'); c.setAttribute('stroke', 'none');
      s.appendChild(c);
    });
    return s;
  }

  function makeCompactChevronSvg(isCompact) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', isCompact ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6');
    s.appendChild(p);
    return s;
  }

  function syncPromptCompactControls() {
    const promptRoot = document.querySelector('.prompt-box-container') || document.querySelector('ms-prompt-input, .prompt-input-wrapper, ms-prompt-box');
    const runBtn = promptRoot
      ? (promptRoot.querySelector('button.run-button, ms-run-button button') || document.querySelector('button.run-button, ms-run-button button'))
      : null;
    if (!promptRoot || !runBtn || !runBtn.isConnected) return false;

    const runHost = runBtn.closest('ms-run-button') || runBtn;
    const runParent = runHost.parentElement;

    // 1. Nút thu gọn / mở rộng ô nhập đặt ngay cạnh nút Run (tạo trước để không bị đánh dấu ẩn)
    if (runParent) {
      let cBtn = document.getElementById('grim-prompt-compact-btn');
      if (!cBtn) {
        cBtn = h('button', {
          id: 'grim-prompt-compact-btn', type: 'button', 'data-pico': '1',
          on: { click: e => { e.preventDefault(); e.stopPropagation(); toggleCompactPrompt(); } }
        });
      }
      cBtn.classList.toggle('is-on', !!CFG.compactPrompt);
      cBtn.title = CFG.compactPrompt ? 'Mở rộng ô nhập đầy đủ' : 'Thu gọn ô nhập thành 1 thanh ngang';
      cBtn.setAttribute('aria-label', cBtn.title);
      cBtn.replaceChildren(makeCompactChevronSvg(!!CFG.compactPrompt));
      if (cBtn.parentElement !== runParent || cBtn.nextSibling !== runHost) {
        runParent.insertBefore(cBtn, runHost);
      }
    }

    safeRun('kaoQuickBtn', syncKaoQuickBtn);

    // 2. Tìm đúng ô nhập prompt thật (bỏ qua cdk-textarea-autosize-measurer ẩn của Angular)
    const ta = promptRoot.querySelector('textarea:not([data-pico]):not(.cdk-textarea-autosize-measurer)')
      || promptRoot.querySelector('[contenteditable="true"]:not([data-pico])');
    if (!ta || !runParent) return true;

    let lca = ta.parentElement;
    while (lca && lca !== promptRoot && !lca.contains(runHost)) lca = lca.parentElement;
    if (!lca || !lca.contains(ta) || !lca.contains(runHost)) return true;

    // Tìm nút (+) thêm tệp/ảnh trong ô nhập để giữ lại gọn bên trái giống thanh mẫu
    const findAddBtn = () => {
      const direct = lca.querySelector('ms-add-chunk-menu, button[aria-label*="Insert" i], button[aria-label*="Add media" i], button[aria-label*="Attach" i], button[aria-label*="Upload" i]');
      if (direct && !direct.closest('[data-pico]')) return direct;
      const btns = Array.from(lca.querySelectorAll('button')).filter(b => !b.closest('[data-pico]') && b !== runBtn && !b.contains(runBtn));
      return btns.find(b => /^(add|add_circle|add_circle_outline|\+)$/i.test((b.textContent || '').trim())) || null;
    };
    const addEl = findAddBtn();

    // Xóa dấu cũ trên phạm vi promptRoot trước khi gắn lại chính xác
    const MARK_ATTRS = ['data-grim-p-lca', 'data-grim-p-ta-branch', 'data-grim-p-ta-chain', 'data-grim-p-ta', 'data-grim-p-run-branch', 'data-grim-p-add', 'data-grim-p-unwrap', 'data-grim-p-aux'];
    promptRoot.querySelectorAll(MARK_ATTRS.map(a => `[${a}]`).join(',')).forEach(el => {
      MARK_ATTRS.forEach(a => el.removeAttribute(a));
    });

    // Bước lùi lên con trực tiếp của LCA cho 2 nhánh Textarea và Run
    let taBranch = ta;
    while (taBranch.parentElement && taBranch.parentElement !== lca) taBranch = taBranch.parentElement;
    let runBranch = runHost;
    while (runBranch.parentElement && runBranch.parentElement !== lca) runBranch = runBranch.parentElement;

    const isKeepNode = el => (
      !el || el === ta || el.contains(ta) ||
      el === runHost || el.contains(runHost) ||
      el.id === 'grim-prompt-compact-btn' || el.id === 'grim-kao-quick-btn' ||
      (el.querySelector && !!el.querySelector('#grim-prompt-compact-btn, #grim-kao-quick-btn, button.run-button, ms-run-button')) ||
      (addEl && (el === addEl || el.contains(addEl)))
    );

    lca.setAttribute('data-grim-p-lca', '1');
    ta.setAttribute('data-grim-p-ta', '1');

    if (taBranch !== runBranch) {
      taBranch.setAttribute('data-grim-p-ta-branch', '1');
      // Gắn chuỗi từ ta -> taBranch để đảm bảo chiều rộng 100% và chiều cao 1 dòng gọn
      let tcur = ta.parentElement;
      while (tcur && tcur !== lca) {
        tcur.setAttribute('data-grim-p-ta-chain', '1');
        tcur = tcur.parentElement;
      }
      // Ẩn các nút phụ nằm chung nhánh textarea (như nút xóa x) nhưng KHÔNG đụng tới chính textarea
      let tWalk = ta;
      while (tWalk && tWalk !== taBranch) {
        const p = tWalk.parentElement;
        if (p) {
          Array.from(p.children).forEach(sib => {
            if (sib !== tWalk && !sib.contains(ta)) sib.setAttribute('data-grim-p-aux', '1');
          });
        }
        tWalk = p;
      }

      // Kiểm tra xem nút (+) có nằm trong runBranch hay là anh em trực tiếp của LCA
      const addInRunBranch = !!(addEl && runBranch.contains(addEl) && !runHost.contains(addEl));
      const canUnwrapRun = addInRunBranch && runBranch !== runHost && /^(DIV|SECTION|FORM|SPAN)$/.test(runBranch.tagName);

      if (canUnwrapRun) {
        // Dùng display:contents cho wrapper trung gian để (+), [textarea] và [nút gọn + Run] dàn trên 1 hàng ngang!
        let addNode = addEl;
        while (addNode.parentElement && addNode.parentElement !== runBranch) addNode = addNode.parentElement;
        let runGroup = runHost;
        while (runGroup.parentElement && runGroup.parentElement !== runBranch) runGroup = runGroup.parentElement;

        if (addNode !== runGroup) {
          runBranch.setAttribute('data-grim-p-unwrap', '1');
          addNode.setAttribute('data-grim-p-add', '1');
          runGroup.setAttribute('data-grim-p-run-branch', '1');
          Array.from(runBranch.children).forEach(ch => {
            if (ch !== addNode && ch !== runGroup && !isKeepNode(ch)) ch.setAttribute('data-grim-p-aux', '1');
          });
          // Ẩn nút phụ bên trong addNode (chỉ giữ nút +)
          let aWalk = addEl;
          while (aWalk && aWalk !== addNode) {
            const p = aWalk.parentElement;
            if (p) {
              Array.from(p.children).forEach(sib => {
                if (sib !== aWalk && !sib.contains(addEl)) sib.setAttribute('data-grim-p-aux', '1');
              });
            }
            aWalk = p;
          }
          // Ẩn nút phụ bên trong runGroup (chỉ giữ Run, thu gọn, nút mở cạnh Run)
          let rWalk = runHost;
          while (rWalk && rWalk !== runGroup) {
            const p = rWalk.parentElement;
            if (p) {
              Array.from(p.children).forEach(sib => {
                if (sib !== rWalk && !isKeepNode(sib)) sib.setAttribute('data-grim-p-aux', '1');
              });
            }
            rWalk = p;
          }
        } else {
          runBranch.setAttribute('data-grim-p-run-branch', '1');
          let rWalk = runHost;
          while (rWalk && rWalk !== runBranch) {
            const p = rWalk.parentElement;
            if (p) {
              Array.from(p.children).forEach(sib => {
                if (sib !== rWalk && !isKeepNode(sib)) sib.setAttribute('data-grim-p-aux', '1');
              });
            }
            rWalk = p;
          }
        }
      } else {
        runBranch.setAttribute('data-grim-p-run-branch', '1');
        // Dừng tại runBranch (TUYỆT ĐỐI không leo lên lca để tránh ẩn nhầm taBranch!)
        let rWalk = runHost;
        while (rWalk && rWalk !== runBranch) {
          const p = rWalk.parentElement;
          if (p) {
            Array.from(p.children).forEach(sib => {
              if (sib !== rWalk && !isKeepNode(sib)) sib.setAttribute('data-grim-p-aux', '1');
            });
          }
          rWalk = p;
        }
      }

      // Ở cấp LCA: giữ taBranch, runBranch và nhánh chứa nút (+) nếu (+) nằm tách riêng
      Array.from(lca.children).forEach(ch => {
        if (ch === taBranch || ch === runBranch) return;
        if (addEl && (ch === addEl || ch.contains(addEl))) {
          ch.setAttribute('data-grim-p-add', '1');
        } else if (!isKeepNode(ch)) {
          ch.setAttribute('data-grim-p-aux', '1');
        }
      });
    } else {
      // Trường hợp textarea và runHost đã chung 1 hàng sẵn trong taBranch
      taBranch.setAttribute('data-grim-p-lca', '1');
      Array.from(taBranch.children).forEach(ch => {
        if (ch === ta || ch.contains(ta)) {
          ch.setAttribute('data-grim-p-ta-branch', '1');
          let tcur = ta.parentElement;
          while (tcur && tcur !== taBranch) {
            tcur.setAttribute('data-grim-p-ta-chain', '1');
            tcur = tcur.parentElement;
          }
        } else if (addEl && (ch === addEl || ch.contains(addEl)) && !ch.contains(runHost)) {
          ch.setAttribute('data-grim-p-add', '1');
        } else if (isKeepNode(ch)) {
          ch.setAttribute('data-grim-p-run-branch', '1');
        } else {
          ch.setAttribute('data-grim-p-aux', '1');
        }
      });
    }

    return true;
  }

  function syncLaunchTriggers() {
    const toggleFn = () => { if (typeof window.__grimToggleHub === 'function') window.__grimToggleHub(); };
    ['grim-nav-launch', 'grim-run-launch', 'grim-fab'].forEach(id => { const x = document.getElementById(id); if (x) x.remove(); });

    const topScope = findTopbarScope();
    let btn = document.getElementById('grim-top-launch');
    if (!btn) {
      btn = h('button', {
        id: 'grim-top-launch', type: 'button', 'data-pico': '1',
        title: `Mở Grimoire v${APP_VER}`, 'aria-label': `Mở Grimoire v${APP_VER}`,
        on: { click: e => { e.preventDefault(); e.stopPropagation(); toggleFn(); } }
      }, makeLaunchPaletteSvg());
    }

    if (topScope) {
      btn.classList.remove('is-fixed-fallback');
      const minX = (window.innerWidth || 600) * 0.35;
      const btns = Array.from(topScope.querySelectorAll('button')).filter(b => {
        if (b === btn || b.closest('[data-pico], [data-sph]')) return false;
        const r = b.getBoundingClientRect();
        if (r.width < 14 || r.height < 14 || r.left < minX) return false;
        const cs = window.getComputedStyle(b);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
      }).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);

      const targetBtn = btns[0] || null;
      if (targetBtn && targetBtn.parentElement && topScope.contains(targetBtn.parentElement)) {
        if (btn.parentElement !== targetBtn.parentElement || btn.nextSibling !== targetBtn) {
          targetBtn.parentElement.insertBefore(btn, targetBtn);
        }
      } else if (btn.parentElement !== topScope) {
        topScope.append(btn);
      }
    } else {
      btn.classList.add('is-fixed-fallback');
      if (btn.parentElement !== document.body && document.body) document.body.append(btn);
    }
  }


  let lastKnownChatId = getChatId();
  let lastScrollTs = 0, lastTypeTs = 0, lastChromeTs = 0, lastLibTs = 0, lastPathScanned = '';
  const flattenedTurnSet = new WeakSet();

  function isTurnContentStyled(t) {
    const curLen = (t.textContent || '').length;
    if (curLen === 0) return false;
    if (styledLenMap.get(t) !== curLen) return false;
    const nodes = t.querySelectorAll('ms-text-chunk, ms-cmark-node');
    let hasBody = false;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.closest(THOUGHT_ALL_SEL) || n.closest('[data-pico]')) continue;
      hasBody = true;
      if (n.dataset.grimStyled !== '1') return false;
    }
    // Kiểm tra thêm các thẻ đoạn văn bên trong (<p>, <li>, <blockquote>): nếu Angular dựng lại DOM mới (dù giữ nguyên chiều dài chữ), tự bọc lại ngay
    const blocks = t.querySelectorAll('p, li, blockquote');
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.closest(THOUGHT_ALL_SEL) || b.closest('[data-pico], pre, ms-code-block')) continue;
      hasBody = true;
      if (b.dataset.grimStyled !== '1') return false;
    }
    return hasBody;
  }

  function markTurnContentStyled(t) {
    styledLenMap.set(t, (t.textContent || '').length);
    const nodes = t.querySelectorAll('ms-text-chunk, ms-cmark-node, p, li, blockquote');
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.closest(THOUGHT_ALL_SEL) || n.closest('[data-pico], pre, ms-code-block')) continue;
      n.dataset.grimStyled = '1';
    }
  }

  function scanPage(force = false) {
    if (GRIM_PAUSED || document.hidden || thBusy) return;
    const now = Date.now();
    // Tạm dừng quét DOM nặng khi người dùng đang vuốt cuộn hoặc đang gõ để tránh giật khung hình
    if (!force && (now - lastScrollTs < 550 || now - lastTypeTs < 500)) return;

    const curId = getChatId();
    const pathChanged = location.pathname !== lastPathScanned;
    if (curId !== lastKnownChatId) {
      lastKnownChatId = curId;
      lastChromeTs = 0;
      lastLibTs = 0;
      antiLagTempAll = false;
      antiLagExtra = 0;
      antiLagAway = false;
      sysTempUnlocked = false;
      _lastBadgeSig = '';
      antiLagSessionAuto = false;
      resetGenTimer();
      refreshAll();
    }
    if (pathChanged) {
      lastPathScanned = location.pathname;
      lastChromeTs = 0;
      lastLibTs = 0;
    }

    const isLib = /\/library(\/|$)/.test(location.pathname);
    if (isLib && (force || now - lastLibTs > 2600)) {
      lastLibTs = now;
      const W = window.innerWidth;
      let anchorEl = null;
      // Nhận diện bảng History trên PC
      const libTable = document.querySelector('ms-library table, ms-my-library table, table.mat-mdc-table, mat-table, table');
      if (libTable && !libTable.closest('#grim-modal-backdrop, .grim-submodal-backdrop')) {
        libTable.setAttribute('data-pico-lib', 'table');
        anchorEl = libTable;
      }
      document.body.querySelectorAll('div, mat-card, a, h1, h2').forEach(e => {
        if (e.closest('nav, mat-sidenav, .cdk-overlay-container, ms-run-settings, ms-right-side-panel, #grim-modal-backdrop')) return;
        const txt = (e.textContent || '').trim();
        if (txt === 'History' && e.children.length === 0) {
          e.setAttribute('data-pico-lib', 'Title');
          if (!anchorEl) anchorEl = e;
        }
        const r = e.getBoundingClientRect();
        if (r.width >= W * 0.5 && r.height >= 64 && r.height <= 340) {
          const cs = getComputedStyle(e);
          if (parseFloat(cs.borderTopLeftRadius) >= 8 && (parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none')) {
            e.setAttribute('data-pico-lib', 'card');
            if (!anchorEl) anchorEl = e;
          }
        }
      });
      if (anchorEl) {
        for (let p = anchorEl.parentElement; p && p !== document.documentElement && p !== document.body; p = p.parentElement) {
          p.setAttribute('data-pico-lib', 'page');
          p.style.setProperty('background', 'transparent', 'important');
          p.style.setProperty('background-color', 'transparent', 'important');
          p.style.setProperty('background-image', 'none', 'important');
        }
      }
    }

    safeRun('vnCast', updateVNPromptCast);
    safeRun('promptCompact', syncPromptCompactControls);
    safeRun('launchTrig', syncLaunchTriggers);

    const P = getPalette();
    // Tạm dừng quét lại khung viền định kỳ khi bảng System Instructions đang mở để tránh kích hoạt reflow / nhảy textarea
    const sysOpenNow = !!(findSysPromptTextarea() || document.querySelector('ms-system-instructions-panel, .cdk-overlay-pane ms-system-instructions'));
    if ((force || now - lastChromeTs > 4000) && (!sysOpenNow || lastChromeTs === 0)) {
      applyGlassToChrome(P);
      lastChromeTs = now;
    }
    const svg = getPixelSVGs(P);
    const turns = document.querySelectorAll('ms-chat-turn');
    const generating = isModelGenerating();

    applyAntiLag();
    syncSysPromptFreeze();
    ensureMobileScrubber();

    const viewH = window.innerHeight || 800;
    let wrapBudget = force ? 24 : 16;
    let remainingUnwrapped = 0;
    for (let i = 0; i < turns.length; i++) {
      const t = turns[i];
      const isLast = (i === turns.length - 1);
      if (!isLast && isTurnContentStyled(t)) continue;

      const r = t.getBoundingClientRect();
      if (!isLast && (r.bottom < -1200 || r.top > viewH + 1200)) continue;
      if (!isLast && !hasNativeTurnRendered(t)) continue;

      const info = classifyTurn(t);
      syncTurnSpeaker(t, info.isUser, P, svg);
      syncTurnFooter(t, info);
      if (info.isUser && (!flattenedTurnSet.has(t) || isLast)) {
        flattenUserBubble(t);
        if (!isLast) flattenedTurnSet.add(t);
      }

      const curLen = (t.textContent || '').length;
      const lastStyledLen = styledLenMap.get(t) || -1;
      const safeToWrap = !isLast || (!generating && hasTurnStoppedGrowing(t));
      const needWrap = !isTurnContentStyled(t) || (curLen !== lastStyledLen);
      if (safeToWrap && needWrap) {
        if (!isLast && wrapBudget <= 0) { remainingUnwrapped++; continue; }
        wrapBudget--;
        wrapQuotesInContainer(t, P);
        traverseAndStyleElements(t, P, true);
        styledTurnSet.add(t);
        markTurnContentStyled(t);
        if (isLast) pendingFinishStyle = false;
      } else if (isLast && generating && curLen !== lastStyledLen) {
        traverseAndStyleElements(t, P, false);
        styledLenMap.set(t, curLen);
      }
    }
    if (remainingUnwrapped > 0) {
      setTimeout(() => { if (!document.hidden && !GRIM_PAUSED) scanPage(false); }, 180);
    }

    syncTurnNumberBadges(turns, force);

    const sk = getSkin();
    const runTxt = sk.runText(P);
    document.querySelectorAll('button.run-button, ms-run-button button').forEach(btn => {
      const w = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
      let n, replacedMain = false;
      while ((n = w.nextNode())) {
        const rawV = (n.nodeValue || '').trim();
        if (!rawV || /Stop/i.test(rawV)) continue;
        if (n.parentElement && n.parentElement.closest('mat-icon, .material-symbols-outlined, .google-symbols')) continue;
        if (!replacedMain && (/\bRun\b/i.test(rawV) || n._grimRun)) {
          n._grimRun = true;
          replacedMain = true;
          if (n.nodeValue !== runTxt) n.nodeValue = runTxt;
        } else if (replacedMain && /^(?:Ctrl|⌘|Cmd|Alt|Enter|Return|↵|\+)$/i.test(rawV)) {
          n.nodeValue = '';
        }
      }
    });

    const phTxt = sk.getPromptPlaceholder ? sk.getPromptPlaceholder(P) : 'Viết tiếp trang truyện của bạn tại đây... ✦';
    if (phTxt) {
      document.querySelectorAll('ms-prompt-box textarea, .prompt-box-container textarea, ms-prompt-input textarea, .prompt-input-wrapper textarea').forEach(ta => {
        const curPh = ta.getAttribute('placeholder') || '';
        if (!curPh || /^Start typing/i.test(curPh) || ta._grimPh) {
          ta._grimPh = true;
          if (curPh !== phTxt) ta.setAttribute('placeholder', phTxt);
          if (ta.placeholder !== phTxt) ta.placeholder = phTxt;
        }
      });
    }
  }


  // ==================== 15C. ĐỘNG CƠ CHỐNG ĐƠ CHAT ĐƯỜNG DÀI (TỪ AI STUDIO PROMPT STUDIO) ====================
  let sysTempUnlocked = false;
  let bgKeepOsc = null, bgKeepGain = null, bgKeepStopTm = 0;

  function isPromptStudioActive() {
    const de = document.documentElement;
    return !!(
      (de && (de.getAttribute('data-sph-active') === '1' || de.hasAttribute('data-sph-freeze') || de.hasAttribute('data-sph-turbo'))) ||
      window.__AISTUDIO_PROMPT_STUDIO_ACTIVE__ ||
      document.querySelector('.sph-freeze-bar, #sph-fab, #sph-nav-item')
    );
  }

  function applyPerfAttrs() {
    const de = document.documentElement;
    const v = (CFG.turboRender && !isPromptStudioActive()) ? '1' : '0';
    if (de.getAttribute('data-grim-turbo') !== v) de.setAttribute('data-grim-turbo', v);
  }

  function hardenTextareaPerf(ta) {
    if (!ta || ta.__grimHardened) return;
    ta.__grimHardened = true;
    try {
      ta.spellcheck = false;
      ta.setAttribute('spellcheck', 'false');
      ta.setAttribute('autocomplete', 'off');
      ta.setAttribute('autocorrect', 'off');
      ta.setAttribute('autocapitalize', 'off');
    } catch (e) {}
  }

  function findSysPromptTextarea() {
    const skipSel = '#grim-modal-backdrop, .grim-submodal-backdrop, .pico-qa-panel, #grim-qa-panel, ms-chat-turn, ms-prompt-box, ms-prompt-input, .prompt-box-container, .prompt-input-wrapper';
    const pickBest = nodes => {
      let fallback = null;
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (!el || !el.isConnected) continue;
        if (el.classList && el.classList.contains('cdk-textarea-autosize-measurer')) continue;
        if (el.getAttribute('aria-hidden') === 'true' && el.tabIndex === -1) continue;
        if (el.closest(skipSel)) continue;
        if ((el.value || '').trim().length > 0) return el;
        if (!fallback) fallback = el;
      }
      return fallback;
    };
    const direct = pickBest(document.querySelectorAll(
      'ms-system-instructions textarea, ms-system-instructions-panel textarea, .system-instructions-card textarea, [class*="system-instruction" i] textarea, textarea[aria-label*="System instruction" i], textarea[placeholder*="System instruction" i], textarea[placeholder*="tone and style" i], textarea[aria-label*="hướng dẫn hệ thống" i], textarea[placeholder*="hướng dẫn hệ thống" i]'
    ));
    if (direct) return direct;
    const scoped = pickBest(document.querySelectorAll(
      '.cdk-overlay-pane textarea, mat-dialog-container textarea, .mat-mdc-dialog-surface textarea, [role="dialog"] textarea, ms-right-side-panel textarea, ms-run-settings textarea'
    ));
    return scoped || null;
  }

  function ensureSysPanelOpaque(ta) {
    if (!ta) return null;
    const P = getPalette();
    const paintOpaque = el => {
      if (!el || el === document.body || el === document.documentElement) return;
      if (el.closest && el.closest('[data-sph]')) return;
      if (el.matches('ms-playground, mat-sidenav-content, mat-sidenav-container, ms-app, ms-root, main, ms-chat-session-view')) return;
      // Chỉ ghi style khi màu nền đổi thật để tránh kích hoạt reflow / nhảy cdkTextareaAutosize mỗi 1.4s
      if (el.dataset.grimOpaqueBg === P.bgCard && el.getAttribute('data-grim-sys-panel') === '1') return;
      el.dataset.grimOpaqueBg = P.bgCard;
      el.setAttribute('data-grim-sys-panel', '1');
      if (el.getAttribute('data-pico-lib') === 'page') el.removeAttribute('data-pico-lib');
      el.style.setProperty('background', P.bgCard, 'important');
      el.style.setProperty('background-color', P.bgCard, 'important');
      el.style.setProperty('opacity', '1', 'important');
    };
    const host = ta.closest('ms-system-instructions, ms-system-instructions-panel, .system-instructions-card, [class*="system-instruction" i]') || ta.parentElement;
    if (!host) return null;
    const dlg = ta.closest('.mat-mdc-dialog-surface, .mat-mdc-dialog-container, .cdk-overlay-pane, [role="dialog"], ms-system-instructions-panel');
    const hostDone = host.dataset.grimOpaqueBg === P.bgCard && host.getAttribute('data-grim-sys-panel') === '1';
    const dlgDone = !dlg || (dlg.dataset.grimOpaqueBg === P.bgCard && dlg.getAttribute('data-grim-sys-panel') === '1');
    if (hostDone && dlgDone) return host;
    paintOpaque(host);
    if (dlg) paintOpaque(dlg);
    let curP = host.parentElement;
    for (let step = 0; step < 5 && curP && curP !== document.body; step++, curP = curP.parentElement) {
      if (curP.matches('ms-playground, mat-sidenav-content, mat-sidenav-container, ms-app, ms-root, main, ms-right-side-panel, ms-run-settings')) break;
      if (curP.dataset.grimOpaqueBg === P.bgCard && curP.getAttribute('data-grim-sys-panel') === '1') continue;
      const cs = window.getComputedStyle(curP);
      if (cs.position === 'fixed' || cs.position === 'absolute' || (cs.zIndex && cs.zIndex !== 'auto') || curP.matches('[class*="system-instruction" i], [class*="drawer" i], [class*="panel" i], [class*="overlay" i], [class*="modal" i], [class*="sheet" i], [class*="dialog" i]')) {
        paintOpaque(curP);
      }
    }
    return host;
  }

  function syncSysPromptFreeze() {
    const ta = findSysPromptTextarea();
    const host = ensureSysPanelOpaque(ta);
    // Nếu đang chạy song song AI Studio Prompt Studio thì nhường hoàn toàn quyền Freeze & Turbo tránh trùng/nhảy khung
    if (isPromptStudioActive()) {
      applyPerfAttrs();
      document.querySelectorAll('.grim-sys-freeze-bar').forEach(el => el.remove());
      document.querySelectorAll('[data-grim-sys-frozen]').forEach(el => el.removeAttribute('data-grim-sys-frozen'));
      return;
    }
    const chatTa = findActiveInput();
    if (chatTa && (getInputText(chatTa).length > 800)) hardenTextareaPerf(chatTa);
    if (!ta || !host) return;
    hardenTextareaPerf(ta);
    const len = (ta.value || '').length;
    const shouldFreeze = !!(CFG.freezeSys && len >= 400);

    let bar = host.querySelector('.grim-sys-freeze-bar');
    if (!shouldFreeze) {
      host.removeAttribute('data-grim-sys-frozen');
      if (bar) bar.remove();
      return;
    }
    const isFrozen = !sysTempUnlocked;
    host.setAttribute('data-grim-sys-frozen', isFrozen ? '1' : '0');
    const sizeLbl = len >= 3400 ? `~${Math.max(1, Math.round(len / 3400))}k tok` : `${len.toLocaleString('vi-VN')} ký tự`;
    const sig = (isFrozen ? 'F:' : 'U:') + sizeLbl;
    if (!bar) {
      bar = h('div', { className: 'grim-sys-freeze-bar', 'data-pico': '1' });
      const taWrap = ta.closest('.mat-mdc-form-field, mat-form-field, .textarea-wrapper, .instructions-input') || ta;
      if (taWrap && taWrap.parentElement && host.contains(taWrap.parentElement)) {
        taWrap.parentElement.insertBefore(bar, taWrap);
      } else {
        host.insertBefore(bar, host.firstChild);
      }
    }
    if (bar.dataset.sig === sig) return;
    bar.dataset.sig = sig;
    bar.replaceChildren(
      h('span', {}, isFrozen ? `🧊 Đang đóng băng SysPrompt (${sizeLbl}) cho mượt` : `🔓 Đang mở sửa SysPrompt (${sizeLbl})`),
      h('button', {
        className: 'grim-btn' + (isFrozen ? ' on' : ''), type: 'button',
        style: 'padding:3px 9px;font-size:10px;flex:none;',
        textContent: isFrozen ? '🔓 Mở sửa' : '🧊 Đóng băng lại',
        on: {
          click: e => {
            e.stopPropagation();
            sysTempUnlocked = !sysTempUnlocked;
            syncSysPromptFreeze();
            if (!sysTempUnlocked) showToast('🧊 Đã đóng băng lại System Prompt cho mượt máy!');
          }
        }
      })
    );
  }

  function startBgKeepAlive() {
    if (!CFG.bgKeepAlive) return;
    clearTimeout(bgKeepStopTm);
    bgKeepStopTm = 0;
    if (bgKeepOsc) return;
    try {
      const ctx = getAudio();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 180;
      g.gain.value = 0.00004;
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      bgKeepOsc = osc;
      bgKeepGain = g;
    } catch (e) {}
  }

  function stopBgKeepAlive(delayMs = 2500) {
    clearTimeout(bgKeepStopTm);
    bgKeepStopTm = setTimeout(() => {
      bgKeepStopTm = 0;
      if (bgKeepOsc) {
        try { bgKeepOsc.stop(); bgKeepOsc.disconnect(); } catch (e) {}
        bgKeepOsc = null;
      }
      if (bgKeepGain) {
        try { bgKeepGain.disconnect(); } catch (e) {}
        bgKeepGain = null;
      }
    }, delayMs);
  }

  // ==================== 15B. GỌN LUỒNG & GIỮ PHIÊN MÈO PiP ====================
  let antiLagExtra = 0, antiLagPaused = false;

  function updateHubTileStates() {
    if (typeof window.__grimUpdateHubStates === 'function') window.__grimUpdateHubStates();
  }

  let antiLagTempAll = false, antiLagAway = false, antiLagSessionAuto = false, antiLagUserDisabled = false;

  let _sgActiveCancel = null;
  function withScrollAnchor(fn, holdMs = 360) {
    if (_sgActiveCancel) { _sgActiveCancel(); _sgActiveCancel = null; }
    const firstVis = Array.from(document.querySelectorAll('ms-chat-turn')).find(t => {
      if (t.classList.contains('grim-collapsed') || t.classList.contains('pico-thought-only') || t.classList.contains('pico-pruned')) return false;
      const r = t.getBoundingClientRect();
      return r.height > 10 && r.bottom > 40;
    });
    const sc = firstVis ? getScrollParent(firstVis) : null;
    const isDoc = sc === document.documentElement || sc === document.body;
    const prevTop = firstVis ? firstVis.getBoundingClientRect().top : 0;
    fn();
    if (!firstVis || !sc || !firstVis.isConnected) return;
    const prevAnchor = sc.style ? sc.style.overflowAnchor : '';
    if (sc.style) sc.style.overflowAnchor = 'none';
    let userMoved = false, rafId = 0;
    const stopUser = () => { userMoved = true; cleanup(); };
    const cleanup = () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('wheel', stopUser, true);
      window.removeEventListener('touchmove', stopUser, true);
      window.removeEventListener('keydown', stopUser, true);
      if (sc.style) sc.style.overflowAnchor = prevAnchor;
      if (_sgActiveCancel === cleanup) _sgActiveCancel = null;
    };
    _sgActiveCancel = cleanup;
    window.addEventListener('wheel', stopUser, { capture: true, passive: true });
    window.addEventListener('touchmove', stopUser, { capture: true, passive: true });
    window.addEventListener('keydown', stopUser, { capture: true, passive: true });
    const t0 = Date.now();
    const tick = () => {
      if (userMoved || !firstVis.isConnected) { cleanup(); return; }
      const delta = firstVis.getBoundingClientRect().top - prevTop;
      if (Math.abs(delta) > 1) {
        if (isDoc) window.scrollBy(0, delta);
        else sc.scrollTop += delta;
      }
      if (Date.now() - t0 < holdMs) rafId = requestAnimationFrame(tick);
      else cleanup();
    };
    tick();
  }

  let _antiLagNotifiedCid = '';
  function applyAntiLag() {
    const turns = Array.from(document.querySelectorAll('ms-chat-turn'));
    let bar = document.getElementById('grim-antilag-bar');
    if (!CFG.antiLag && CFG.antiLagAuto && !antiLagUserDisabled && !antiLagPaused && turns.length >= 22 && !/\/library(\/|$)/.test(location.pathname)) {
      const sc = getScrollParent(turns[turns.length - 1]);
      const isDoc = sc === document.documentElement || sc === document.body;
      const distBot = sc ? (sc.scrollHeight - (isDoc ? window.scrollY : sc.scrollTop) - (isDoc ? window.innerHeight : sc.clientHeight)) : 0;
      const readingOld = sc && distBot > (isDoc ? window.innerHeight : sc.clientHeight) * 1.4;
      if (!readingOld) {
        let visMain = 0;
        for (let i = 0; i < turns.length; i++) {
          if (!turns[i].classList.contains('pico-thought-only') && !turns[i].classList.contains('pico-pruned')) visMain++;
        }
        if (visMain >= 18 && !antiLagSessionAuto) {
          antiLagSessionAuto = true;
          const cidNow = getChatId();
          if (_antiLagNotifiedCid !== cidNow) {
            _antiLagNotifiedCid = cidNow;
            showToast('⚡ Phiên dài — đã tự gọn tin cũ cho mượt máy (bấm "Mở tất cả" nếu cần đọc lại)', 3200);
          }
        }
      }
    }
    const antiLagEff = !!(CFG.antiLag || antiLagSessionAuto);
    if (!antiLagEff || antiLagPaused || !turns.length || /\/library(\/|$)/.test(location.pathname)) {
      turns.forEach(t => t.classList.remove('grim-collapsed'));
      if (bar) bar.remove();
      return;
    }
    const mainIdx = [];
    turns.forEach((t, idx) => {
      if (!t.classList.contains('pico-thought-only') && !t.classList.contains('pico-pruned')) mainIdx.push(idx);
    });
    const keepCount = antiLagTempAll ? 999999 : ((CFG.antiLagKeep || 8) + antiLagExtra);
    const hiddenByCount = Math.max(0, mainIdx.length - keepCount);

    if (hiddenByCount <= 0 && !antiLagTempAll) {
      turns.forEach(t => t.classList.remove('grim-collapsed'));
      if (bar) bar.remove();
      return;
    }

    const firstKeep = hiddenByCount > 0 ? mainIdx[mainIdx.length - keepCount] : 0;
    const cutoff = (firstKeep > 0 && turns[firstKeep - 1].classList.contains('pico-thought-only')) ? firstKeep - 1 : firstKeep;
    let hiddenMain = 0;
    turns.forEach((t, idx) => {
      const hide = idx < cutoff;
      t.classList.toggle('grim-collapsed', hide);
      if (hide && !t.classList.contains('pico-thought-only')) hiddenMain++;
    });

    if (hiddenMain <= 0 && (!antiLagTempAll || mainIdx.length <= (CFG.antiLagKeep || 8))) {
      if (bar) bar.remove();
      return;
    }
    const anchor = turns[cutoff] || turns[0];
    if (!anchor || !anchor.parentNode) return;
    if (!bar) bar = h('div', { id: 'grim-antilag-bar', 'data-pico': '1' });
    if (bar.nextSibling !== anchor) anchor.parentNode.insertBefore(bar, anchor);
    const sig = antiLagTempAll ? ('all:' + mainIdx.length) : ('hid:' + hiddenMain);
    if (bar.dataset.hiddenCnt === sig) return;
    bar.dataset.hiddenCnt = sig;
    bar.replaceChildren(
      h('span', {}, antiLagTempAll ? `📖 Đang mở cả ${mainIdx.length} tin` : `⚡ Đang gọn ${hiddenMain} tin cũ`),
      h('div', { style: 'display:flex;gap:5px;flex-wrap:wrap;' },
        !antiLagTempAll ? h('button', {
          className: 'grim-btn', style: 'padding:4px 8px;font-size:10.5px;', type: 'button', textContent: 'Hiện thêm 6',
          on: { click: () => { withScrollAnchor(() => { antiLagExtra += 6; applyAntiLag(); }); scanPage(true); } }
        }) : null,
        h('button', {
          className: 'grim-btn on', style: 'padding:4px 8px;font-size:10.5px;', type: 'button',
          textContent: antiLagTempAll ? 'Thu gọn lại' : 'Mở tất cả',
          on: {
            click: () => {
              if (antiLagTempAll) {
                withScrollAnchor(() => { antiLagTempAll = false; antiLagExtra = 0; antiLagAway = false; applyAntiLag(); });
                showToast('⚡ Đã thu gọn lại các tin cũ!');
              } else {
                withScrollAnchor(() => { antiLagTempAll = true; antiLagAway = false; applyAntiLag(); });
                scanPage(true);
                showToast('📖 Đã mở toàn bộ tin nhắn!');
              }
            }
          }
        })
      )
    );
  }

  function checkAntiLagAutoRefold() {
    if (!(CFG.antiLag || antiLagSessionAuto) || !CFG.antiLagAutoFold || !antiLagTempAll || antiLagPaused || document.hidden) return false;
    const turns = document.querySelectorAll('ms-chat-turn');
    if (!turns.length) return false;
    const last = turns[turns.length - 1];
    const sc = getScrollParent(last);
    if (!sc) return false;
    const isDoc = sc === document.documentElement || sc === document.body;
    const viewH = isDoc ? window.innerHeight : sc.clientHeight;
    const curTop = isDoc ? window.scrollY : sc.scrollTop;
    const distBot = sc.scrollHeight - curTop - viewH;
    if (distBot > viewH * 1.4) { antiLagAway = true; return false; }
    if (!antiLagAway || distBot > viewH * 0.75) return false;
    const prevTop = last.getBoundingClientRect().top;
    antiLagTempAll = false;
    antiLagExtra = 0;
    antiLagAway = false;
    applyAntiLag();
    const d = last.getBoundingClientRect().top - prevTop;
    if (Math.abs(d) > 1) {
      if (isDoc) window.scrollBy(0, d);
      else sc.scrollTop += d;
    }
    showToast('⚡ Đã tự thu gọn tin cũ cho mượt máy!', 1600);
    return true;
  }

  function scrollChatEdge(dir) {
    if (dir === 'top' && (CFG.antiLag || antiLagSessionAuto) && !antiLagTempAll) {
      const hiddenNow = document.querySelectorAll('ms-chat-turn.grim-collapsed').length;
      if (hiddenNow > 120 && (window.innerWidth || 0) <= 768) {
        if (!confirm(`Phiên này đang thu gọn ${hiddenNow} tin cũ. Mở tất cả để lên đầu trang?`)) return;
      }
      antiLagTempAll = true;
      antiLagAway = false;
      applyAntiLag();
      showToast('📖 Đã mở tạm tin cũ — cuộn về cuối sẽ tự gọn lại');
    } else if (dir === 'bottom' && (CFG.antiLag || antiLagSessionAuto) && antiLagTempAll && CFG.antiLagAutoFold) {
      antiLagTempAll = false;
      antiLagExtra = 0;
      antiLagAway = false;
      applyAntiLag();
    }
    const sc = getScrollParent(document.querySelector('ms-chat-turn'));
    if (!sc) return;
    const isDoc = sc === document.documentElement || sc === document.body;
    if (dir === 'top') {
      if (isDoc) window.scrollTo({ top: 0, behavior: 'smooth' });
      else sc.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const go = () => {
        const y = Math.max(0, sc.scrollHeight - sc.clientHeight);
        if (isDoc) window.scrollTo({ top: y, behavior: 'smooth' });
        else sc.scrollTo({ top: y, behavior: 'smooth' });
      };
      go();
      setTimeout(go, 380);
    }
  }

  // ----- GIỮ PHIÊN PiP: MÈO PIXEL ĐANG VIẾT / ĐANG ĐI + CHUÔNG BÁO KHI XONG -----
  let pipCanvas = null, pipVideo = null, pipTimer = 0, pipGenStart = 0, pipPrimed = false, pipFrame = 0;

  function isPiPActive() {
    return !!(document.pictureInPictureElement || (pipVideo && pipVideo.webkitPresentationMode === 'picture-in-picture'));
  }

  function drawPixelCat(ctx, ox, oy, mode, frame, P) {
    const s = 3; // 1 pixel art unit = 3x3 px
    const px = (x, y, w, h, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.round(ox + x * s), Math.round(oy + y * s), Math.round(w * s), Math.round(h * s));
    };
    const fur = P.dark ? '#F5EFE6' : '#3B3347';
    const shade = P.dark ? '#D6C7B2' : '#262030';
    const earIn = '#F9A8D4';
    const eye = P.dark ? '#1E1B2E' : '#FFFDF8';
    const cheek = '#FDA4AF';
    const acc = P.acc || '#E2C275';

    if (mode === 'writing') {
      // Mèo ngồi bàn viết truyện + bút lông gõ nhịp + đuôi vẫy
      const bob = frame % 4 < 2 ? 0 : 1;
      const pawY = frame % 2 === 0 ? 0 : -1;
      const tailShift = frame % 4 < 2 ? 0 : 1;
      // Đuôi cong vẫy phía sau
      px(-3, 7 + tailShift, 2, 2, shade);
      px(-2, 9, 3, 2, fur);
      // Tai mèo
      px(1, 0 + bob, 2, 2, fur); px(2, 1 + bob, 1, 1, earIn);
      px(7, 0 + bob, 2, 2, fur); px(7, 1 + bob, 1, 1, earIn);
      // Đầu mèo
      px(1, 2 + bob, 8, 5, fur);
      px(0, 3 + bob, 10, 3, fur);
      // Mắt (chớp mắt định kỳ)
      if (frame % 14 === 0) {
        px(2, 4 + bob, 2, 1, eye); px(6, 4 + bob, 2, 1, eye);
      } else {
        px(2, 3 + bob, 1, 2, eye); px(7, 3 + bob, 1, 2, eye);
      }
      px(1, 5 + bob, 1, 1, cheek); px(8, 5 + bob, 1, 1, cheek);
      px(4, 5 + bob, 2, 1, earIn);
      // Thân mèo
      px(1, 7, 8, 5, fur);
      px(2, 8, 6, 3, shade);
      // Tay cầm bút viết động
      px(7, 9 + pawY, 3, 2, fur);
      // Bút lông pixel
      px(10, 6 + pawY, 1, 4, acc);
      px(11, 5 + pawY, 2, 2, '#F9A8D4');
      // Bàn gỗ & trang sách phát sáng
      px(-2, 12, 20, 2, '#8C5E3C');
      px(9, 10, 7, 2, '#FFFBEB');
      px(10, 10, 5, 1, acc);
      // Tia sao lấp lánh trên trang giấy
      if (frame % 3 === 0) px(13, 7, 1, 1, '#FDE047');
      if (frame % 3 === 1) px(15, 6, 1, 1, '#FFFFFF');
    } else if (mode === 'done') {
      // Mèo nhảy mừng + lắc chuông vàng + tim bay
      const jump = frame % 2 === 0 ? -2 : 0;
      const bellX = frame % 2 === 0 ? 11 : 12;
      // Tim bay trên đầu
      px(4, -3 + (frame % 2), 1, 1, '#F472B6'); px(6, -3 + (frame % 2), 1, 1, '#F472B6');
      px(4, -2 + (frame % 2), 3, 1, '#F472B6'); px(5, -1 + (frame % 2), 1, 1, '#F472B6');
      // Tai & Đầu
      px(1, 0 + jump, 2, 2, fur); px(7, 0 + jump, 2, 2, fur);
      px(1, 2 + jump, 8, 5, fur); px(0, 3 + jump, 10, 3, fur);
      // Mắt cười ^ ^
      px(2, 4 + jump, 2, 1, eye); px(6, 4 + jump, 2, 1, eye);
      px(1, 5 + jump, 1, 1, cheek); px(8, 5 + jump, 1, 1, cheek);
      // Thân & hai tay giơ lên
      px(2, 7 + jump, 6, 5, fur);
      px(0, 6 + jump, 2, 2, fur); px(8, 6 + jump, 2, 2, fur);
      // Chuông vàng lắc
      px(bellX, 3 + jump, 3, 3, '#FACC15');
      px(bellX - 1, 6 + jump, 5, 1, '#FACC15');
      px(bellX + 1, 7 + jump, 1, 1, '#FFFFFF');
      // Chân
      px(2, 12 + jump, 2, 2, shade); px(6, 12 + jump, 2, 2, shade);
    } else {
      // Mèo đi dạo qua lại (walking 2-frame)
      const step = frame % 2;
      const bob = step ? 0 : -1;
      // Đuôi vẫy
      px(-3, 4 + bob, 2, 2, fur); px(-2, 6 + bob, 2, 2, shade);
      // Thân ngang
      px(0, 6 + bob, 9, 5, fur);
      px(1, 7 + bob, 7, 3, shade);
      // Đầu mèo hướng phải
      px(7, 2 + bob, 6, 5, fur);
      px(7, 0 + bob, 2, 2, fur); px(11, 0 + bob, 2, 2, fur);
      px(11, 4 + bob, 1, 1, eye); px(9, 4 + bob, 1, 1, eye);
      px(12, 5 + bob, 1, 1, cheek);
      // 4 chân bước luân phiên
      px(1 + step, 11, 2, 2, fur);
      px(6 - step, 11, 2, 2, fur);
      px(3 - step, 11, 2, 2, shade);
      px(8 + step, 11, 2, 2, shade);
    }
  }

  function getPiPDims() {
    const sz = CFG.pipSize || 'slim';
    if (sz === 'mini') return { mode: 'mini', w: 148, h: 148 };
    if (sz === 'standard') return { mode: 'standard', w: 320, h: 180 };
    return { mode: 'slim', w: 276, h: 118 };
  }

  function syncPiPCanvasSize() {
    if (!pipCanvas) return;
    const d = getPiPDims();
    if (pipCanvas.width !== d.w || pipCanvas.height !== d.h) {
      pipCanvas.width = d.w;
      pipCanvas.height = d.h;
      drawPiPFrame();
    }
  }

  function drawCatPixelCat(ctx, ox, oy, mode, frame, P) {
    const s = 3; // 1 pixel unit = 3x3 px
    const px = (x, y, w, h, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.round(ox + x * s), Math.round(oy + y * s), Math.round(w * s), Math.round(h * s));
    };
    const fur = P.dark ? '#FFF8F0' : '#3B3347';
    const shade = P.dark ? '#E2D4C0' : '#262030';
    const earIn = '#F9A8D4';
    const eye = P.dark ? '#1E1B2E' : '#FFFDF8';
    const cheek = '#FDA4AF';
    const wood = '#A16207';
    const woodDark = '#713F12';
    const canvasBg = '#FFFDF7';

    // 1. Giá vẽ gỗ (Wooden Easel) đặt bên phải mèo (x: 12..23, y: 0..13)
    px(16, 0, 2, 13, woodDark);        // trụ giữa giá vẽ
    px(13, 10, 1, 3, wood);            // chân trái
    px(21, 10, 1, 3, wood);            // chân phải
    px(11, 9, 12, 1, wood);            // thanh đỡ khung tranh
    // Khung tranh trắng (x: 12..22, y: 1..9)
    px(12, 1, 10, 8, canvasBg);
    px(12, 1, 10, 1, '#CBD5E1');
    px(12, 8, 10, 1, '#CBD5E1');
    // Sàn gỗ nhẹ
    px(-4, 13, 29, 1, '#92400E');

    // Mũ beret họa sĩ màu hồng pastel trên đầu mèo
    const drawBeret = (bx, by) => {
      px(bx + 1, by - 1, 5, 1, '#F472B6');
      px(bx, by, 7, 1, '#EC4899');
      px(bx + 3, by - 2, 1, 1, '#EC4899');
    };

    if (mode === 'writing') {
      // Vẽ nét màu sắc hiện dần lên khung tranh theo frame
      const prog = (frame % 6) + 1;
      px(13, 2, 8, 2, '#BAE6FD'); // bầu trời xanh
      if (prog >= 2) { px(13, 6, 8, 2, '#86EFAC'); } // đồng cỏ xanh
      if (prog >= 3) { px(18, 3, 2, 2, '#FDE047'); } // mặt trời vàng
      if (prog >= 4) { px(14, 5, 2, 2, '#F472B6'); } // bông hoa hồng
      if (prog >= 5) { px(16, 4, 2, 2, '#C084FC'); } // đám mây tím
      if (prog >= 6) { px(19, 5, 2, 2, '#38BDF8'); } // nét sao xanh

      const bob = frame % 4 < 2 ? 0 : 1;
      const brushY = frame % 2 === 0 ? 5 : 7;
      // Đuôi mèo vẫy vui vẻ
      px(-3, 8 + (frame % 2), 2, 2, shade);
      px(-2, 10, 3, 2, fur);
      // Tai & Đầu mèo + mũ beret họa sĩ
      px(0, 2 + bob, 2, 2, fur); px(1, 3 + bob, 1, 1, earIn);
      px(5, 2 + bob, 2, 2, fur); px(5, 3 + bob, 1, 1, earIn);
      drawBeret(0, 2 + bob);
      px(0, 4 + bob, 7, 4, fur); px(-1, 5 + bob, 9, 2, fur);
      // Mắt tập trung nhìn bức tranh
      px(3, 5 + bob, 1, 2, eye); px(6, 5 + bob, 1, 2, eye);
      px(2, 7 + bob, 1, 1, cheek); px(7, 7 + bob, 1, 1, cheek);
      // Thân mèo + tạp dề họa sĩ
      px(0, 8, 7, 5, fur); px(1, 9, 5, 4, '#93C5FD');
      // Bảng pha màu (palette) tay trái
      px(-2, 9, 3, 3, '#FDE68A');
      px(-2, 9, 1, 1, '#EF4444'); px(0, 10, 1, 1, '#3B82F6'); px(-1, 11, 1, 1, '#22C55E');
      // Tay phải cầm cọ quẹt lên khung tranh
      px(7, 9, 2, 1, fur);
      px(8, brushY, 3, 1, '#D97706'); // cán cọ
      px(11, brushY, 2, 1, frame % 2 === 0 ? '#F472B6' : '#38BDF8'); // đầu cọ dính sơn
    } else if (mode === 'done') {
      // Bức tranh hoàn thiện: trái tim lấp lánh trên nền pastel
      px(13, 2, 8, 6, '#FCE7F3');
      px(15, 3, 2, 2, '#F43F5E'); px(18, 3, 2, 2, '#F43F5E');
      px(15, 4, 5, 2, '#F43F5E'); px(16, 6, 3, 1, '#F43F5E'); px(17, 7, 1, 1, '#F43F5E');
      px(13, 2, 1, 1, '#FACC15'); px(20, 2, 1, 1, '#38BDF8');

      const jump = frame % 2 === 0 ? -2 : 0;
      drawBeret(0, 2 + jump);
      px(0, 2 + jump, 2, 2, fur); px(5, 2 + jump, 2, 2, fur);
      px(0, 4 + jump, 7, 4, fur); px(-1, 5 + jump, 9, 2, fur);
      px(1, 5 + jump, 2, 1, eye); px(4, 5 + jump, 2, 1, eye);
      px(0, 6 + jump, 1, 1, cheek); px(6, 6 + jump, 1, 1, cheek);
      px(1, 8 + jump, 5, 5, fur); px(2, 9 + jump, 3, 4, '#93C5FD');
      px(-1, 7 + jump, 2, 2, fur); px(6, 7 + jump, 2, 2, fur);
      // Chuông vàng lắc
      px(8, 3 + jump, 2, 3, '#FACC15'); px(7, 6 + jump, 4, 1, '#FACC15');
    } else {
      // Tranh phác thảo nhẹ khi đang chờ
      px(14, 3, 6, 4, '#E0F2FE');
      px(16, 4, 2, 2, '#C4B5FD');

      px(-3, 9, 2, 2, shade); px(-2, 10, 3, 2, fur);
      drawBeret(0, 2);
      px(0, 2, 2, 2, fur); px(5, 2, 2, 2, fur);
      px(0, 4, 7, 4, fur); px(-1, 5, 9, 2, fur);
      if (frame % 10 === 0) {
        px(2, 5, 2, 1, eye); px(5, 5, 2, 1, eye);
      } else {
        px(2, 5, 1, 2, eye); px(5, 5, 1, 2, eye);
      }
      px(1, 6, 1, 1, cheek); px(6, 6, 1, 1, cheek);
      px(0, 8, 7, 5, fur); px(1, 9, 5, 4, '#93C5FD');
      px(-2, 9, 3, 3, '#FDE68A');
      px(-2, 9, 1, 1, '#EC4899'); px(0, 10, 1, 1, '#38BDF8');
    }
  }


  function drawCatPiPFrame(ctx, d, P, gen, sec, isDoneAlert) {

    const borderCol = isDoneAlert ? (pipFrame % 2 === 0 ? '#4ADE80' : '#FACC15') : (gen ? '#F472B6' : '#A78BFA');
    ctx.fillStyle = P.dark ? '#1E1B34' : '#F3F0FF';
    ctx.fillRect(0, 0, d.w, d.h);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, d.w - 8, d.h - 8);
    const dots = '.'.repeat((pipFrame % 3) + 1);
    const catMode = gen ? 'writing' : (isDoneAlert ? 'done' : 'idle');

    const drawGradHeader = (hH, txtL, txtR) => {
      const g = ctx.createLinearGradient(6, 6, d.w - 6, 6);
      g.addColorStop(0, '#93C5FD'); g.addColorStop(0.5, '#C4B5FD'); g.addColorStop(1, '#FBCFE8');
      ctx.fillStyle = g;
      ctx.fillRect(6, 6, d.w - 12, hH);
      ctx.fillStyle = '#1E1B4B';
      ctx.font = hH >= 20 ? '700 11px ui-monospace, monospace' : '700 9px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(txtL, 11, 6 + hH - 6);
      ctx.textAlign = 'right';
      ctx.fillText(txtR, d.w - 10, 6 + hH - 6);
    };

    if (d.mode === 'mini') {
      drawGradHeader(16, '🎨 CAT.STUDIO', '[✕]');
      ctx.save();
      ctx.translate(42, 34);
      ctx.scale(0.95, 0.95);
      drawCatPixelCat(ctx, 0, 0, catMode, pipFrame, P);
      ctx.restore();

      ctx.textAlign = 'center';
      if (gen) {
        ctx.fillStyle = P.dark ? '#F9A8D4' : '#7C3AED';
        ctx.font = '800 15px system-ui, sans-serif';
        ctx.fillText(`🎨 ${sec}s${dots}`, 74, 112);
        ctx.fillStyle = P.dark ? '#CBD5E1' : '#475569';
        ctx.font = '600 10px system-ui, sans-serif';
        ctx.fillText('Mèo đang vẽ…', 74, 130);
      } else if (isDoneAlert) {
        ctx.fillStyle = '#22C55E';
        ctx.font = '900 16px system-ui, sans-serif';
        ctx.fillText('🔔 XONG!', 74, 113);
        ctx.fillStyle = P.dark ? '#FACC15' : '#D97706';
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.fillText('Vào đọc ngay ✦', 74, 131);
      } else {
        ctx.fillStyle = P.dark ? '#C4B5FD' : '#4F46E5';
        ctx.font = '800 13.5px system-ui, sans-serif';
        ctx.fillText('🎨 Sẵn sàng', 74, 114);
        ctx.fillStyle = P.dark ? '#94A3B8' : '#64748B';
        ctx.font = '600 9.5px system-ui, sans-serif';
        ctx.fillText('Giữ phiên sống', 74, 131);
      }
      return;
    }

    if (d.mode === 'slim') {
      drawGradHeader(18, '🎨 CAT THEME STUDIO', '[─][□][✕]');
      ctx.save();
      ctx.translate(22, 42);
      ctx.scale(0.86, 0.86);
      drawCatPixelCat(ctx, 0, 0, catMode, pipFrame, P);
      ctx.restore();

      ctx.textAlign = 'center';
      if (gen) {
        ctx.fillStyle = P.dark ? '#F9A8D4' : '#7C3AED';
        ctx.font = '800 14.5px system-ui, sans-serif';
        ctx.fillText(`🎨 Đang vẽ${dots} (${sec}s)`, 186, 64);
        ctx.fillStyle = P.dark ? '#CBD5E1' : '#475569';
        ctx.font = '600 10.5px system-ui, sans-serif';
        ctx.fillText('Vẽ xong sẽ reo chuông báo!', 186, 86);
      } else if (isDoneAlert) {
        ctx.fillStyle = '#22C55E';
        ctx.font = '900 16.5px system-ui, sans-serif';
        ctx.fillText('🔔 XONG RỒI!', 186, 64);
        ctx.fillStyle = P.dark ? '#FACC15' : '#D97706';
        ctx.font = '700 10.5px system-ui, sans-serif';
        ctx.fillText('Chạm để quay lại đọc ✦', 186, 86);
      } else {
        ctx.fillStyle = P.dark ? '#C4B5FD' : '#4F46E5';
        ctx.font = '800 14.5px system-ui, sans-serif';
        ctx.fillText('🎨 Xưởng vẽ sẵn sàng', 186, 64);
        ctx.fillStyle = P.dark ? '#94A3B8' : '#64748B';
        ctx.font = '600 10.5px system-ui, sans-serif';
        ctx.fillText('Giữ phiên AI chạy nền', 186, 86);
      }
      return;
    }

    drawGradHeader(22, '🎨 CAT THEME STUDIO // ' + GRIM_AUTHOR, '[─][□][✕]');
    ctx.textAlign = 'center';
    drawCatPixelCat(ctx, 118, 66, catMode, pipFrame, P);

    if (gen) {
      ctx.fillStyle = P.dark ? '#F9A8D4' : '#7C3AED';
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText(`🎨 Mèo đang vẽ tranh${dots} (${sec}s)`, 160, 142);
      ctx.fillStyle = P.dark ? '#E2E8F0' : '#334155';
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.fillText('Giữ cửa sổ này · vẽ xong sẽ báo chuông!', 160, 162);
    } else if (isDoneAlert) {
      ctx.fillStyle = '#22C55E';
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.fillText('🔔 TRANH XONG RỒI! VÀO ĐỌC THÔI!', 160, 142);
      ctx.fillStyle = P.dark ? '#FACC15' : '#D97706';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText('Chạm vào khung để quay lại đọc ✦', 160, 162);
    } else {
      ctx.fillStyle = P.dark ? '#C4B5FD' : '#4F46E5';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText('🎨 Xưởng vẽ đang chờ · Sẵn sàng', 160, 142);
      ctx.fillStyle = P.dark ? '#94A3B8' : '#64748B';
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.fillText('Gửi tin nhắn để mèo bắt đầu vẽ tranh nhé', 160, 162);
    }
  }


  function drawY2kPixelCat(ctx, ox, oy, mode, frame, P) {
    const s = 3; // 1 pixel unit = 3x3 px
    const px = (x, y, w, h, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.round(ox + x * s), Math.round(oy + y * s), Math.round(w * s), Math.round(h * s));
    };
    const fur = P.dark ? '#F5EFE6' : '#3B3347';
    const shade = P.dark ? '#D6C7B2' : '#262030';
    const earIn = '#F9A8D4';
    const eye = P.dark ? '#1E1B2E' : '#FFFDF8';
    const cheek = '#FDA4AF';
    const crtBeige = '#D6D0C4';
    const crtDark = '#948E82';
    const crtScr = '#0B192C';
    const crtGlow = mode === 'done' ? '#4ADE80' : '#22D3EE';

    // Vẽ Máy Tính CRT Cổ Điển nằm bên phải mèo (x: 11..23, y: 1..12)
    px(12, 1, 10, 8, crtBeige);       // vỏ màn hình CRT
    px(11, 2, 1, 6, crtDark);         // lưng CRT
    px(13, 2, 8, 6, crtScr);          // kính màn hình tối
    px(14, 9, 6, 1, crtDark);         // cổ chân đế
    px(12, 10, 10, 2, crtBeige);      // thùng CPU nằm ngang
    px(13, 10, 4, 1, crtDark);        // khe ổ đĩa mềm A:
    px(20, 10, 1, 1, frame % 2 === 0 ? '#4ADE80' : '#EF4444'); // đèn LED ổ đĩa nhấp nháy
    // Bàn phím cũ màu be ngay trước mặt mèo (x: 8..15, y: 11..12)
    px(8, 11, 6, 1, '#E5E0D5');
    px(9, 11, 4, 1, '#64748B');
    // Mặt bàn gỗ
    px(-4, 12, 29, 2, '#785233');

    if (mode === 'writing') {
      // Dòng code xanh lá/cyan chạy trên màn hình CRT
      const shift = frame % 3;
      px(14, 3, 5, 1, crtGlow);
      px(14, 4, 3 + shift, 1, '#34D399');
      px(14, 5, 6 - shift, 1, crtGlow);
      px(14, 6, 2 + (frame % 2) * 3, 1, '#FDE047');

      const bob = frame % 4 < 2 ? 0 : 1;
      const pawL = frame % 2 === 0 ? 0 : -1;
      const pawR = frame % 2 === 0 ? -1 : 0;
      // Đuôi mèo vẫy
      px(-3, 7 + (frame % 2), 2, 2, shade);
      px(-2, 9, 3, 2, fur);
      // Tai & Đầu mèo hướng sang màn hình CRT
      px(0, 1 + bob, 2, 2, fur); px(1, 2 + bob, 1, 1, earIn);
      px(5, 1 + bob, 2, 2, fur); px(5, 2 + bob, 1, 1, earIn);
      px(0, 3 + bob, 7, 5, fur); px(-1, 4 + bob, 9, 3, fur);
      // Mắt tập trung nhìn màn hình (ánh sáng phản chiếu xanh)
      px(3, 4 + bob, 1, 2, eye); px(6, 4 + bob, 1, 2, eye);
      px(3, 4 + bob, 1, 1, crtGlow); px(6, 4 + bob, 1, 1, crtGlow);
      px(2, 6 + bob, 1, 1, cheek); px(7, 6 + bob, 1, 1, cheek);
      // Thân mèo
      px(0, 8, 7, 4, fur); px(1, 9, 5, 3, shade);
      // 2 tay mèo gõ bàn phím lạch cạch luân phiên
      px(7, 10 + pawL, 3, 1, fur);
      px(9, 10 + pawR, 3, 1, fur);
    } else if (mode === 'done') {
      // Màn hình CRT hiện dấu tích xanh OK
      px(15, 5, 1, 1, '#4ADE80'); px(16, 6, 1, 1, '#4ADE80');
      px(17, 5, 1, 1, '#4ADE80'); px(18, 4, 1, 1, '#4ADE80'); px(19, 3, 1, 1, '#4ADE80');

      const jump = frame % 2 === 0 ? -2 : 0;
      px(3, -2 + (frame % 2), 1, 1, '#F472B6'); px(5, -2 + (frame % 2), 1, 1, '#F472B6');
      px(3, -1 + (frame % 2), 3, 1, '#F472B6');
      px(0, 1 + jump, 2, 2, fur); px(5, 1 + jump, 2, 2, fur);
      px(0, 3 + jump, 7, 5, fur); px(-1, 4 + jump, 9, 3, fur);
      px(1, 5 + jump, 2, 1, eye); px(4, 5 + jump, 2, 1, eye);
      px(0, 6 + jump, 1, 1, cheek); px(6, 6 + jump, 1, 1, cheek);
      px(1, 8 + jump, 5, 4, fur);
      px(-1, 6 + jump, 2, 2, fur); px(6, 6 + jump, 2, 2, fur);
      // Chuông vàng lắc
      px(8, 3 + jump, 2, 3, '#FACC15'); px(7, 6 + jump, 4, 1, '#FACC15');
    } else {
      // Screensaver chấm vuông bay trong màn hình CRT khi rảnh
      const sx = 14 + (frame % 6);
      const sy = 3 + ((frame >> 1) % 4);
      px(sx, sy, 2, 1, '#38BDF8');

      // Mèo ngồi thư giãn cạnh máy tính, chớp mắt
      px(-3, 8, 2, 2, shade); px(-2, 9, 3, 2, fur);
      px(0, 2, 2, 2, fur); px(5, 2, 2, 2, fur);
      px(0, 4, 7, 4, fur); px(-1, 5, 9, 2, fur);
      if (frame % 10 === 0) {
        px(2, 5, 2, 1, eye); px(5, 5, 2, 1, eye);
      } else {
        px(2, 5, 1, 2, eye); px(5, 5, 1, 2, eye);
      }
      px(1, 6, 1, 1, cheek); px(6, 6, 1, 1, cheek);
      px(0, 8, 7, 4, fur); px(1, 9, 5, 3, shade);
    }
  }


  function drawY2kPiPFrame(ctx, d, P, gen, sec, isDoneAlert) {

    const borderCol = isDoneAlert ? (pipFrame % 2 === 0 ? '#4ADE80' : '#FACC15') : (gen ? P.acc : P.pri);
    ctx.fillStyle = P.bgCard;
    ctx.fillRect(0, 0, d.w, d.h);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, d.w - 8, d.h - 8);
    const dots = '.'.repeat((pipFrame % 3) + 1);
    const catMode = gen ? 'writing' : (isDoneAlert ? 'done' : 'idle');

    if (d.mode === 'mini') {
      ctx.fillStyle = P.pri;
      ctx.fillRect(6, 6, d.w - 12, 16);
      ctx.fillStyle = P.headerText;
      ctx.font = '700 9px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('Y2K.EXE', 10, 17);
      ctx.textAlign = 'right';
      ctx.fillText('[✕]', d.w - 10, 17);

      ctx.save();
      ctx.translate(42, 34);
      ctx.scale(0.95, 0.95);
      drawY2kPixelCat(ctx, 0, 0, catMode, pipFrame, P);
      ctx.restore();

      ctx.textAlign = 'center';
      if (gen) {
        ctx.fillStyle = P.boldCol;
        ctx.font = '800 15px system-ui, sans-serif';
        ctx.fillText(`⌨️ ${sec}s${dots}`, 74, 112);
        ctx.fillStyle = P.muted;
        ctx.font = '600 10px system-ui, sans-serif';
        ctx.fillText('Mèo đang gõ…', 74, 130);
      } else if (isDoneAlert) {
        ctx.fillStyle = '#4ADE80';
        ctx.font = '900 16px system-ui, sans-serif';
        ctx.fillText('🔔 XONG!', 74, 113);
        ctx.fillStyle = '#FACC15';
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.fillText('Vào đọc ngay ✦', 74, 131);
      } else {
        ctx.fillStyle = P.pri;
        ctx.font = '800 13.5px system-ui, sans-serif';
        ctx.fillText('🖥️ Sẵn sàng', 74, 114);
        ctx.fillStyle = P.muted;
        ctx.font = '600 9.5px system-ui, sans-serif';
        ctx.fillText('Giữ phiên sống', 74, 131);
      }
      return;
    }

    if (d.mode === 'slim') {
      ctx.fillStyle = P.pri;
      ctx.fillRect(6, 6, d.w - 12, 18);
      ctx.fillStyle = P.headerText;
      ctx.font = '700 9.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('🖥️ Y2K_OLD_TECH.EXE', 12, 18);
      ctx.textAlign = 'right';
      ctx.fillText('[─][□][✕]', d.w - 10, 18);

      ctx.save();
      ctx.translate(22, 42);
      ctx.scale(0.86, 0.86);
      drawY2kPixelCat(ctx, 0, 0, catMode, pipFrame, P);
      ctx.restore();

      ctx.textAlign = 'center';
      if (gen) {
        ctx.fillStyle = P.boldCol;
        ctx.font = '800 14.5px system-ui, sans-serif';
        ctx.fillText(`⌨️ Đang gõ${dots} (${sec}s)`, 186, 64);
        ctx.fillStyle = P.muted;
        ctx.font = '600 10.5px system-ui, sans-serif';
        ctx.fillText('Xong sẽ reo chuông báo!', 186, 86);
      } else if (isDoneAlert) {
        ctx.fillStyle = '#4ADE80';
        ctx.font = '900 16.5px system-ui, sans-serif';
        ctx.fillText('🔔 XONG RỒI!', 186, 64);
        ctx.fillStyle = '#FACC15';
        ctx.font = '700 10.5px system-ui, sans-serif';
        ctx.fillText('Chạm để quay lại đọc ✦', 186, 86);
      } else {
        ctx.fillStyle = P.pri;
        ctx.font = '800 14.5px system-ui, sans-serif';
        ctx.fillText('🖥️ Sẵn sàng', 186, 64);
        ctx.fillStyle = P.muted;
        ctx.font = '600 10.5px system-ui, sans-serif';
        ctx.fillText('Giữ phiên AI chạy nền', 186, 86);
      }
      return;
    }

    ctx.fillStyle = P.pri;
    ctx.fillRect(8, 8, 304, 22);
    ctx.fillStyle = P.headerText;
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('🖥️ Y2K_OLD_TECH.EXE // ' + GRIM_AUTHOR, 14, 23);
    ctx.textAlign = 'right';
    ctx.fillText('[─][□][✕]', 306, 23);
    ctx.textAlign = 'center';

    drawY2kPixelCat(ctx, 118, 66, catMode, pipFrame, P);

    if (gen) {
      ctx.fillStyle = P.boldCol;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText(`⌨️ Mèo đang gõ máy${dots} (${sec}s)`, 160, 142);
      ctx.fillStyle = P.text;
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.fillText('Giữ cửa sổ này · xong sẽ báo chuông!', 160, 162);
    } else if (isDoneAlert) {
      ctx.fillStyle = '#4ADE80';
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.fillText('🔔 XONG RỒI! ĐẾN GIỜ ĐỌC!', 160, 142);
      ctx.fillStyle = '#FACC15';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText('Chạm vào khung để quay lại đọc ✦', 160, 162);
    } else {
      ctx.fillStyle = P.pri;
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText('🖥️ Máy tính cổ đang chờ · Sẵn sàng', 160, 142);
      ctx.fillStyle = P.muted;
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.fillText('Gửi tin nhắn để mèo bắt đầu gõ nhé', 160, 162);
    }
  }



  function drawDreamcorePiPFrame(ctx, d, P, gen, sec, isDoneAlert) {
    const B = P.br || DREAMCORE_BRANCHES.lab;
    const borderCol = isDoneAlert ? (pipFrame % 2 === 0 ? '#4ADE80' : '#FACC15') : (gen ? P.alert : P.pri);
    ctx.fillStyle = P.bgCard;
    ctx.fillRect(0, 0, d.w, d.h);
    // Scanlines nhẹ trên PiP
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < d.h; y += 4) ctx.fillRect(0, y, d.w, 1);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, d.w - 8, d.h - 8);
    const dots = '.'.repeat((pipFrame % 3) + 1);
    const catMode = gen ? 'writing' : (isDoneAlert ? 'done' : 'idle');

    const drawHdr = (hH, tL, tR) => {
      ctx.fillStyle = P.pri;
      ctx.fillRect(6, 6, d.w - 12, hH);
      ctx.fillStyle = P.headerText;
      ctx.font = hH >= 20 ? '700 10.5px ui-monospace, monospace' : '700 8.5px ui-monospace, monospace';
      ctx.textAlign = 'left'; ctx.fillText(tL, 10, 6 + hH - 5);
      ctx.textAlign = 'right'; ctx.fillText(tR, d.w - 10, 6 + hH - 5);
    };
    const hdrTag = B.id === 'apoc' ? '☢️ ZONE-07 // SOS' : (B.id === 'lab' ? '🧪 LAB_404.EXE' : '👁️ LIMINAL-333');

    if (d.mode === 'mini') {
      drawHdr(16, hdrTag.slice(0, 12), '[?]');
      ctx.save(); ctx.translate(42, 34); ctx.scale(0.95, 0.95);
      drawY2kPixelCat(ctx, 0, 0, catMode, pipFrame, P);
      ctx.restore();
      ctx.textAlign = 'center';
      if (gen) {
        ctx.fillStyle = P.alert; ctx.font = '800 15px monospace'; ctx.fillText(`📡 ${sec}s${dots}`, 74, 112);
        ctx.fillStyle = P.muted; ctx.font = '600 10px system-ui, sans-serif'; ctx.fillText('Đang giải mã…', 74, 130);
      } else if (isDoneAlert) {
        ctx.fillStyle = '#4ADE80'; ctx.font = '900 16px monospace'; ctx.fillText('🔔 LOG OK!', 74, 113);
        ctx.fillStyle = '#FACC15'; ctx.font = '700 10px system-ui, sans-serif'; ctx.fillText('Vào đọc ngay ✦', 74, 131);
      } else {
        ctx.fillStyle = P.boldCol; ctx.font = '800 13px monospace'; ctx.fillText('👁️ 333 IDLE', 74, 114);
        ctx.fillStyle = P.muted; ctx.font = '600 9.5px system-ui, sans-serif'; ctx.fillText('Giữ tín hiệu sống', 74, 131);
      }
      return;
    }

    if (d.mode === 'slim') {
      drawHdr(18, hdrTag, '[─][□][✕]');
      ctx.save(); ctx.translate(22, 42); ctx.scale(0.86, 0.86);
      drawY2kPixelCat(ctx, 0, 0, catMode, pipFrame, P);
      ctx.restore();
      ctx.textAlign = 'center';
      if (gen) {
        ctx.fillStyle = P.alert; ctx.font = '800 14px monospace'; ctx.fillText(`📡 SYNC${dots} (${sec}s)`, 186, 64);
        ctx.fillStyle = P.muted; ctx.font = '600 10.5px system-ui, sans-serif'; ctx.fillText('Đang nhận tín hiệu phản hồi…', 186, 86);
      } else if (isDoneAlert) {
        ctx.fillStyle = '#4ADE80'; ctx.font = '900 16px monospace'; ctx.fillText('🔔 TÍN HIỆU XONG!', 186, 64);
        ctx.fillStyle = '#FACC15'; ctx.font = '700 10.5px system-ui, sans-serif'; ctx.fillText('Chạm để quay lại đọc ✦', 186, 86);
      } else {
        ctx.fillStyle = P.boldCol; ctx.font = '800 14px monospace'; ctx.fillText('👁️ DREAMCORE READY', 186, 64);
        ctx.fillStyle = P.muted; ctx.font = '600 10.5px system-ui, sans-serif'; ctx.fillText('Giữ phiên AI chạy nền', 186, 86);
      }
      return;
    }

    drawHdr(22, hdrTag + ' // ' + GRIM_AUTHOR, '[─][□][✕]');
    ctx.textAlign = 'center';
    drawY2kPixelCat(ctx, 118, 66, catMode, pipFrame, P);
    if (gen) {
      ctx.fillStyle = P.alert; ctx.font = '700 15.5px monospace'; ctx.fillText(`📡 ĐANG GIẢI MÃ TÍN HIỆU${dots} (${sec}s)`, 160, 142);
      ctx.fillStyle = P.text; ctx.font = '500 11px system-ui, sans-serif'; ctx.fillText('Giữ cửa sổ này · xong sẽ reo chuông báo!', 160, 162);
    } else if (isDoneAlert) {
      ctx.fillStyle = '#4ADE80'; ctx.font = '800 16.5px monospace'; ctx.fillText('🔔 ĐÃ NHẬN PHẢN HỒI! VÀO ĐỌC!', 160, 142);
      ctx.fillStyle = '#FACC15'; ctx.font = '700 11px system-ui, sans-serif'; ctx.fillText('Chạm vào khung để quay lại đọc ✦', 160, 162);
    } else {
      ctx.fillStyle = P.boldCol; ctx.font = '700 14.5px monospace'; ctx.fillText('👁️ TÍN HIỆU 333 ĐANG CHỜ', 160, 142);
      ctx.fillStyle = P.muted; ctx.font = '500 11px system-ui, sans-serif'; ctx.fillText('Gửi tin nhắn để bắt đầu giải mã', 160, 162);
    }
  }

  function drawPiPFrame() {
    if (!pipCanvas) return;
    const d = getPiPDims();
    if (pipCanvas.width !== d.w || pipCanvas.height !== d.h) {
      pipCanvas.width = d.w;
      pipCanvas.height = d.h;
    }
    const ctx = pipCanvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const P = getPalette();
    const gen = isModelGenerating();
    if (gen && !pipGenStart) pipGenStart = Date.now();
    if (!gen) pipGenStart = 0;
    const sec = pipGenStart ? Math.floor((Date.now() - pipGenStart) / 1000) : 0;
    const isDoneAlert = !gen && pipDoneAlertUntil > Date.now();
    pipFrame++;
    const sk = getSkin();
    if (sk.drawPiP) { sk.drawPiP(ctx, d, P, gen, sec, isDoneAlert); return; }

    const borderCol = isDoneAlert ? (pipFrame % 2 === 0 ? '#4ADE80' : '#FACC15') : (gen ? P.acc : P.pri);
    ctx.fillStyle = P.bgCard;
    ctx.fillRect(0, 0, d.w, d.h);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, d.w - 8, d.h - 8);
    const dots = '.'.repeat((pipFrame % 3) + 1);

    if (d.mode === 'mini') {
      // Vuông nhỏ 1:1 (148×148) — diện tích nhỏ gọn nhất trên điện thoại, đúng tỷ lệ không bị nén hay cắt chữ
      ctx.fillStyle = P.acc;
      [[18, 18], [126, 20], [122, 86]].forEach(([sx, sy], idx) => {
        ctx.globalAlpha = ((pipFrame + idx) % 4 === 0) ? 0.85 : 0.2;
        ctx.fillRect(sx, sy, 3, 3);
      });
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.translate(46, 30);
      ctx.scale(1.0, 1.0);
      if (gen) drawPixelCat(ctx, 0, 0, 'writing', pipFrame, P);
      else if (isDoneAlert) drawPixelCat(ctx, 2, 0, 'done', pipFrame, P);
      else drawPixelCat(ctx, 2, 4, 'walk', pipFrame, P);
      ctx.restore();

      ctx.textAlign = 'center';
      if (gen) {
        ctx.fillStyle = P.acc;
        ctx.font = '800 15.5px system-ui, sans-serif';
        ctx.fillText(`✍️ ${sec}s${dots}`, 74, 112);
        ctx.fillStyle = P.muted;
        ctx.font = '600 10.5px system-ui, sans-serif';
        ctx.fillText('Đang trả lời…', 74, 130);
      } else if (isDoneAlert) {
        ctx.fillStyle = '#4ADE80';
        ctx.font = '900 16px system-ui, sans-serif';
        ctx.fillText('🔔 XONG!', 74, 113);
        ctx.fillStyle = '#FACC15';
        ctx.font = '700 10.5px system-ui, sans-serif';
        ctx.fillText('Vào đọc ngay ✦', 74, 131);
      } else {
        ctx.fillStyle = P.pri;
        ctx.font = '800 14px system-ui, sans-serif';
        ctx.fillText('🐾 Sẵn sàng', 74, 114);
        ctx.fillStyle = P.muted;
        ctx.font = '600 9.5px system-ui, sans-serif';
        ctx.fillText('Giữ phiên sống', 74, 131);
      }
      return;
    }

    if (d.mode === 'slim') {
      // Thanh mỏng 2.34:1 (276×118) — sát ngưỡng mỏng nhất chuẩn Android PiP (<= 2.39:1), không bị nén ngang
      ctx.save();
      ctx.translate(20, 35);
      ctx.scale(0.88, 0.88);
      if (gen) drawPixelCat(ctx, 0, 0, 'writing', pipFrame, P);
      else if (isDoneAlert) drawPixelCat(ctx, 2, 0, 'done', pipFrame, P);
      else drawPixelCat(ctx, 2, 4, 'walk', pipFrame, P);
      ctx.restore();

      ctx.textAlign = 'center';
      if (gen) {
        ctx.fillStyle = P.acc;
        ctx.font = '800 15px system-ui, sans-serif';
        ctx.fillText(`🐾 Đang viết${dots} (${sec}s)`, 178, 56);
        ctx.fillStyle = P.muted;
        ctx.font = '600 10.8px system-ui, sans-serif';
        ctx.fillText('Xong sẽ reo chuông báo!', 178, 78);
      } else if (isDoneAlert) {
        ctx.fillStyle = '#4ADE80';
        ctx.font = '900 17px system-ui, sans-serif';
        ctx.fillText('🔔 XONG RỒI!', 178, 56);
        ctx.fillStyle = '#FACC15';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillText('Chạm để quay lại đọc ✦', 178, 78);
      } else {
        ctx.fillStyle = P.pri;
        ctx.font = '800 15px system-ui, sans-serif';
        ctx.fillText('🐾 Sẵn sàng', 178, 56);
        ctx.fillStyle = P.muted;
        ctx.font = '600 10.8px system-ui, sans-serif';
        ctx.fillText('Đang giữ phiên sống ✦', 178, 78);
      }
      return;
    }

    // Chế độ Chuẩn 16:9 (320×180) — bản gốc đầy đủ
    ctx.fillStyle = P.muted;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Grimoire VN · ' + GRIM_AUTHOR, 160, 26);

    ctx.fillStyle = P.dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(24, 114, 272, 3);
    if (gen) drawPixelCat(ctx, 134, 72, 'writing', pipFrame, P);
    else if (isDoneAlert) drawPixelCat(ctx, 136, 72, 'done', pipFrame, P);
    else drawPixelCat(ctx, 48 + ((pipFrame * 6) % 190), 76, 'walk', pipFrame, P);
    ctx.textAlign = 'center';
    if (gen) {
      ctx.fillStyle = P.acc;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText(`🐾 Mèo đang viết${dots} (${sec}s)`, 160, 142);
      ctx.fillStyle = P.text;
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.fillText('Giữ cửa sổ này · xong sẽ báo chuông!', 160, 162);
    } else if (isDoneAlert) {
      ctx.fillStyle = '#4ADE80';
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.fillText('🔔 XONG RỒI! ĐẾN GIỜ ĐỌC!', 160, 142);
      ctx.fillStyle = '#FACC15';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText('Chạm vào khung để quay lại đọc ✦', 160, 162);
    } else {
      ctx.fillStyle = P.pri;
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText('🐾 Mèo đang đi dạo · Sẵn sàng', 160, 142);
      ctx.fillStyle = P.muted;
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.fillText('Gửi tin nhắn mới để mèo bắt đầu nhé', 160, 162);
    }
  }

  function primePiP() {
    if (!document.body) return;
    if (pipPrimed && pipVideo && pipVideo.isConnected) {
      try {
        drawPiPFrame();
        if (pipVideo.paused && !isPiPActive()) pipVideo.play().catch(() => {});
      } catch (e) {}
      return;
    }
    pipPrimed = true;
    try {
      pipCanvas = document.createElement('canvas');
      const initD = getPiPDims();
      pipCanvas.width = initD.w; pipCanvas.height = initD.h;
      drawPiPFrame();
      // Đặt thẻ video trong vùng hiển thị hợp lệ (góc dưới phải, mờ 1%) để iOS Safari cho phép bật PiP
      pipVideo = h('video', {
        muted: true, playsinline: true, autoplay: true, 'data-pico': '1',
        style: 'position:fixed;right:2px;bottom:2px;width:16px;height:9px;opacity:0.01;pointer-events:none;z-index:1;'
      });
      pipVideo.muted = true;
      pipVideo.playsInline = true;
      pipVideo.disablePictureInPicture = false;
      pipVideo.setAttribute('muted', '');
      pipVideo.setAttribute('playsinline', '');
      pipVideo.setAttribute('webkit-playsinline', '');
      if (typeof pipCanvas.captureStream === 'function') {
        try { pipVideo.srcObject = pipCanvas.captureStream(6); }
        catch (err) { pipVideo.srcObject = pipCanvas.captureStream(); }
      }
      document.body.append(pipVideo);
      pipVideo.play().catch(() => {});
      // Vẽ thêm 2 khung hình khởi động để iOS Safari nạp sẵn readyState >= 2 trước khi người dùng chạm nút Giữ phiên
      setTimeout(drawPiPFrame, 90);
      setTimeout(drawPiPFrame, 240);
      const onChange = () => {
        if (!isPiPActive()) {
          clearInterval(pipTimer); pipTimer = 0;
          if (!isModelGenerating()) pipGenStart = 0;
        }
        updateHubTileStates();
      };
      pipVideo.addEventListener('enterpictureinpicture', onChange);
      pipVideo.addEventListener('leavepictureinpicture', onChange);
      pipVideo.addEventListener('webkitpresentationmodechanged', onChange);
    } catch (e) {}
  }

  function togglePiP() {
    getAudio(); // mở khóa AudioContext khi người dùng chạm bật PiP
    checkGenTransition();
    primePiP();
    if (!pipVideo) { showToast('Trình duyệt không hỗ trợ PiP.'); return; }
    drawPiPFrame();
    const startLoop = () => {
      clearInterval(pipTimer);
      pipTimer = setInterval(() => {
        checkGenTransition();
        drawPiPFrame();
      }, 450);
    };
    const enterStdPiP = () => {
      if (typeof pipVideo.requestPictureInPicture !== 'function') {
        showToast('Chạm lại nút Giữ phiên 1 lần nữa (hoặc bật Hình trong hình trong Cài đặt iPhone) nhé!');
        return;
      }
      pipVideo.requestPictureInPicture().then(() => {
        startLoop();
        updateHubTileStates();
        showToast('🐾 Đã bật Màn hình Mèo Giữ phiên (PiP)!');
      }).catch(() => showToast('Chạm lại nút Giữ phiên thêm 1 lần nữa nhé!'));
    };
    try {
      if (isPiPActive()) {
        if (document.pictureInPictureElement) document.exitPictureInPicture().finally(updateHubTileStates);
        else if (pipVideo.webkitSetPresentationMode) { pipVideo.webkitSetPresentationMode('inline'); setTimeout(updateHubTileStates, 120); }
        showToast('Đã tắt cửa sổ Giữ phiên (PiP)');
        return;
      }
      const playPr = pipVideo.paused ? pipVideo.play() : null;
      if (playPr && playPr.catch) playPr.catch(() => {});

      const hasWebkitPiP = typeof pipVideo.webkitSupportsPresentationMode === 'function' &&
        pipVideo.webkitSupportsPresentationMode('picture-in-picture') &&
        typeof pipVideo.webkitSetPresentationMode === 'function';

      if (hasWebkitPiP) {
        try {
          pipVideo.webkitSetPresentationMode('picture-in-picture');
          startLoop();
          setTimeout(() => {
            updateHubTileStates();
            if (isPiPActive()) {
              showToast('🐾 Đã bật Màn hình Mèo Giữ phiên (PiP)!');
            } else if (typeof pipVideo.requestPictureInPicture === 'function') {
              enterStdPiP();
            } else {
              clearInterval(pipTimer); pipTimer = 0;
              showToast('iOS đang nạp video — chạm lại nút Giữ phiên thêm 1 lần nữa nhé!');
            }
          }, 280);
        } catch (err) {
          enterStdPiP();
        }
      } else if (typeof pipVideo.requestPictureInPicture === 'function') {
        if (pipVideo.readyState < 2 && playPr && playPr.then) {
          playPr.then(() => { drawPiPFrame(); enterStdPiP(); }).catch(enterStdPiP);
        } else {
          enterStdPiP();
        }
      } else {
        showToast('Trình duyệt này chưa hỗ trợ PiP.');
      }
    } catch (e) {
      showToast('Chạm lại nút Giữ phiên thêm 1 lần nữa nhé!');
    }
  }

  // ----- ĐÓNG SÁCH: XUẤT FILE PDF & EPUB THUẦN JS -----
  function escXml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ==================== 16. HIỆU ỨNG PIXEL 30 FPS ====================
  function initPixelEffects() {
    const cv = h('canvas', { id: 'grim-fx-canvas' });
    document.documentElement.append(cv);
    const ctx = cv.getContext('2d', { alpha: true });
    let W = window.innerWidth, H = window.innerHeight;
    const resize = () => {
      W = window.innerWidth; H = window.innerHeight;
      cv.width = W; cv.height = H;
      ctx.imageSmoothingEnabled = false;
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });
    const R = Math.random;

    const DEFS = {
      star: {
        n: 12,
        make: f => ({ x: R() * W, y: f ? R() * H : -14, s: 2, vy: 0.45 + R() * 0.45, vx: (R() - 0.5) * 0.2, a: 0.45 + R() * 0.35 }),
        upd: o => { o.x += o.vx; o.y += o.vy; return o.y < H + 14; },
        draw: (o, P) => {
          const x = Math.round(o.x), y = Math.round(o.y), s = o.s;
          ctx.globalAlpha = o.a; ctx.fillStyle = P.acc;
          ctx.fillRect(x, y - s * 2, s, s * 5); ctx.fillRect(x - s * 2, y, s * 5, s);
          ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x, y, s, s);
        }
      },
      flower: {
        n: 9,
        make: f => ({ x: R() * W, y: f ? R() * H : -18, s: 2, vy: 0.4 + R() * 0.35, ph: R() * 6.28, isLeaf: R() > 0.58, a: 0.5 + R() * 0.3 }),
        upd: o => { o.ph += 0.03; o.x += Math.sin(o.ph) * 0.35; o.y += o.vy; return o.y < H + 18; },
        draw: o => {
          const x = Math.round(o.x), y = Math.round(o.y), s = o.s;
          ctx.globalAlpha = o.a;
          if (o.isLeaf) {
            ctx.fillStyle = '#86EFAC';
            ctx.fillRect(x - s, y, s * 3, s); ctx.fillRect(x, y - s, s * 2, s); ctx.fillRect(x - s * 2, y + s, s * 2, s);
          } else {
            ctx.fillStyle = '#F9A8D4';
            ctx.fillRect(x - s, y - s * 2, s * 2, s); ctx.fillRect(x - s, y + s, s * 2, s);
            ctx.fillRect(x - s * 2, y - s, s, s * 2); ctx.fillRect(x + s, y - s, s, s * 2);
            ctx.fillStyle = '#FEF08A'; ctx.fillRect(x - s * 0.5, y - s * 0.5, s, s);
          }
        }
      },
      firefly: {
        n: 11,
        make: () => ({ x: R() * W, y: R() * H, s: 2, ph: R() * 6.28, spd: 0.035 + R() * 0.03, a: 0.35 + R() * 0.5 }),
        upd: o => { o.ph += o.spd; o.x += Math.sin(o.ph) * 0.4; o.y += Math.cos(o.ph * 0.7) * 0.25; return true; },
        draw: o => {
          const x = Math.round(o.x), y = Math.round(o.y);
          const pulse = 0.3 + 0.7 * Math.pow(Math.sin(o.ph), 2);
          ctx.globalAlpha = o.a * pulse;
          ctx.fillStyle = '#FDE68A'; ctx.fillRect(x - 2, y, 6, 2); ctx.fillRect(x, y - 2, 2, 6);
          ctx.fillStyle = '#FFFBEB'; ctx.fillRect(x, y, 2, 2);
        }
      },
      paw: {
        n: 7,
        make: f => ({ x: R() * W, y: f ? R() * H : -20, s: 2, vy: 0.35 + R() * 0.3, a: 0.38 + R() * 0.28 }),
        upd: o => { o.y += o.vy; o.x += Math.sin(o.y * 0.015) * 0.2; return o.y < H + 20; },
        draw: (o, P) => {
          const x = Math.round(o.x), y = Math.round(o.y), s = o.s;
          ctx.globalAlpha = o.a; ctx.fillStyle = P.acc;
          ctx.fillRect(x - s, y, s * 3, s * 2);
          ctx.fillRect(x - s * 3, y - s * 2, s * 1.5, s * 1.5);
          ctx.fillRect(x - s * 0.5, y - s * 3, s * 1.5, s * 1.5);
          ctx.fillRect(x + s * 2, y - s * 2, s * 1.5, s * 1.5);
        }
      },
      snow: {
        n: 14,
        make: f => ({ x: R() * W, y: f ? R() * H : -16, s: 2, vy: 0.55 + R() * 0.45, sway: R() * 6.28, a: 0.5 + R() * 0.3 }),
        upd: o => { o.sway += 0.03; o.x += Math.sin(o.sway) * 0.28; o.y += o.vy; return o.y < H + 16; },
        draw: o => {
          const x = Math.round(o.x), y = Math.round(o.y), s = o.s;
          ctx.globalAlpha = o.a; ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x, y - s, s, s * 3); ctx.fillRect(x - s, y, s * 3, s);
        }
      },
      bubble: {
        n: 10,
        make: f => ({ x: R() * W, y: f ? R() * H : H + 18, s: 2, vy: -(0.45 + R() * 0.4), sway: R() * 6.28, a: 0.4 + R() * 0.3 }),
        upd: o => { o.sway += 0.035; o.x += Math.sin(o.sway) * 0.3; o.y += o.vy; return o.y > -20; },
        draw: (o, P) => {
          const x = Math.round(o.x), y = Math.round(o.y), s = o.s;
          ctx.globalAlpha = o.a; ctx.fillStyle = P.pri;
          ctx.fillRect(x - s, y - s * 2, s * 3, s); ctx.fillRect(x - s, y + s * 2, s * 3, s);
          ctx.fillRect(x - s * 2, y - s, s, s * 3); ctx.fillRect(x + s * 2, y - s, s, s * 3);
        }
      },
      starfall: {
        n: 15,
        make: f => {
          const types = ['sparkle', 'star', 'heart', 'pixel'];
          return { x: R() * W, y: f ? R() * H : -15, type: types[Math.floor(R() * 4)], s: 3, vy: 0.45 + R() * 0.45, vx: (R() - 0.5) * 0.25, a: 0.38 + R() * 0.35, c: ['#7dd3fc', '#a5b4fc', '#c4b5fd', '#f9a8d4', '#f4f4f5'][Math.floor(R() * 5)] };
        },
        upd: o => { o.x += o.vx; o.y += o.vy; if (o.x > W + 15) o.x = -15; if (o.x < -15) o.x = W + 15; return o.y < H + 15; },
        draw: o => {
          ctx.globalAlpha = o.a; ctx.fillStyle = o.c;
          const px = Math.round(o.x), py = Math.round(o.y), s = o.s;
          if (o.type === 'sparkle') { ctx.fillRect(px, py - s * 2, s, s * 5); ctx.fillRect(px - s * 2, py, s * 5, s); ctx.fillRect(px - s, py - s, s * 3, s * 3); }
          else if (o.type === 'star') { ctx.fillRect(px, py - s, s, s * 3); ctx.fillRect(px - s, py, s * 3, s); }
          else if (o.type === 'heart') { ctx.fillRect(px - s, py, s, s); ctx.fillRect(px + s, py, s, s); ctx.fillRect(px - s, py + s, s * 3, s); ctx.fillRect(px, py + s * 2, s, s); }
          else ctx.fillRect(px, py, s, s);
        }
      },
      spring: {
        n: 16,
        make: f => ({ x: R() * W, y: f ? R() * H : -15, type: R() < 0.5 ? 'petal' : 'flower', s: 3, vy: 0.45 + R() * 0.4, vx: 0.18 + (R() - 0.3) * 0.3, sway: R() * 6.28, a: 0.45 + R() * 0.35, c: ['#fbcfe8', '#f9a8d4', '#f472b6', '#fda4af'][Math.floor(R() * 4)] }),
        upd: o => { o.sway += 0.03; o.x += o.vx + Math.sin(o.sway) * 0.25; o.y += o.vy; return o.y < H + 15; },
        draw: o => {
          ctx.globalAlpha = o.a; ctx.fillStyle = o.c;
          const px = Math.round(o.x), py = Math.round(o.y), s = o.s;
          if (o.type === 'petal') { ctx.fillRect(px, py, s * 2, s); ctx.fillRect(px - s, py + s, s * 2, s); }
          else { ctx.fillRect(px, py - s, s, s); ctx.fillRect(px, py + s, s, s); ctx.fillRect(px - s, py, s, s); ctx.fillRect(px + s, py, s, s); ctx.fillStyle = '#fef08a'; ctx.fillRect(px, py, s, s); }
        }
      },
      summer: {
        n: 14,
        make: f => ({ x: R() * W, y: f ? R() * H : -15, type: R() < 0.5 ? 'leaf' : 'firefly', s: 3, vy: 0.4 + R() * 0.4, vx: (R() - 0.5) * 0.3, a: 0.4 + R() * 0.35, c: ['#4ade80', '#2dd4bf', '#fde047', '#bef264'][Math.floor(R() * 4)] }),
        upd: o => { o.x += o.vx; o.y += o.vy; return o.y < H + 15; },
        draw: o => {
          ctx.globalAlpha = o.a; ctx.fillStyle = o.c;
          const px = Math.round(o.x), py = Math.round(o.y), s = o.s;
          if (o.type === 'leaf') { ctx.fillRect(px, py, s * 2, s); ctx.fillRect(px - s, py + s, s * 2, s); }
          else ctx.fillRect(px, py, s * 2, s * 2);
        }
      },
      autumn: {
        n: 15,
        make: f => ({ x: R() * W, y: f ? R() * H : -15, type: R() < 0.5 ? 'maple' : 'leaf', s: 3, vy: 0.5 + R() * 0.4, vx: -0.2 + (R() - 0.5) * 0.3, sway: R() * 6.28, a: 0.45 + R() * 0.35, c: ['#e15b64', '#f4a261', '#e9c46a', '#d97706'][Math.floor(R() * 4)] }),
        upd: o => { o.sway += 0.03; o.x += o.vx + Math.sin(o.sway) * 0.25; o.y += o.vy; return o.y < H + 15; },
        draw: o => {
          ctx.globalAlpha = o.a; ctx.fillStyle = o.c;
          const px = Math.round(o.x), py = Math.round(o.y), s = o.s;
          if (o.type === 'maple') { ctx.fillRect(px, py - s, s, s * 3); ctx.fillRect(px - s, py, s * 3, s); ctx.fillRect(px, py + s * 2, s, s); }
          else { ctx.fillRect(px, py, s * 2, s); ctx.fillRect(px - s, py + s, s * 3, s); }
        }
      },
      winter: {
        n: 16,
        make: f => ({ x: R() * W, y: f ? R() * H : -18, type: R() < 0.6 ? 'snowflake' : 'crystal', s: 3, vy: 0.5 + R() * 0.45, vx: (R() - 0.5) * 0.25, sway: R() * 6.28, a: 0.48 + R() * 0.35, c: ['#ffffff', '#e0f2fe', '#bae6fd', '#93c5fd'][Math.floor(R() * 4)] }),
        upd: o => { o.sway += 0.025; o.x += o.vx + Math.sin(o.sway) * 0.22; o.y += o.vy; return o.y < H + 18; },
        draw: o => {
          ctx.globalAlpha = o.a; ctx.fillStyle = o.c;
          const px = Math.round(o.x), py = Math.round(o.y), s = o.s;
          if (o.type === 'snowflake') {
            ctx.fillRect(px, py - s * 2, s, s * 5); ctx.fillRect(px - s * 2, py, s * 5, s);
            ctx.fillRect(px - s, py - s, s * 3, s * 3); ctx.fillStyle = '#ffffff'; ctx.fillRect(px, py, s, s);
          } else { ctx.fillRect(px, py - s, s, s * 3); ctx.fillRect(px - s, py, s * 3, s); }
        }
      },
      meteor: {
        n: 4,
        make: f => ({ d: R() * (f ? 100 : 80), live: false, x: 0, y: 0, vx: 0, vy: 0 }),
        upd: o => {
          if (o.d > 0) { o.d--; return true; }
          if (!o.live) { o.live = true; o.x = W * (0.25 + R() * 0.75); o.y = R() * H * 0.35; o.vx = -(8 + R() * 4); o.vy = 4 + R() * 2; }
          o.x += o.vx; o.y += o.vy;
          return o.x > -80 && o.y < H + 80;
        },
        draw: o => {
          if (!o.live) return;
          const px = Math.round(o.x), py = Math.round(o.y), s = 3;
          ctx.globalAlpha = 0.9; ctx.fillStyle = '#ffffff';
          ctx.fillRect(px, py - s, s, s * 3); ctx.fillRect(px - s, py, s * 3, s);
          for (let step = 1; step <= 5; step++) {
            ctx.globalAlpha = Math.max(0.1, 0.85 - step * 0.14);
            ctx.fillStyle = step % 2 === 0 ? '#7dd3fc' : '#f9a8d4';
            ctx.fillRect(Math.round(px - o.vx * step * 0.65), Math.round(py - o.vy * step * 0.65), s, s);
          }
        }
      },
      rain: {
        n: 24,
        make: f => ({ x: R() * (W + 60), y: f ? R() * H : -15, s: 2, v: 8 + R() * 4, a: 0.32 + R() * 0.25 }),
        upd: o => { o.y += o.v; o.x -= 0.8; return o.y < H + 15 && o.x > -20; },
        draw: (o, P) => { ctx.globalAlpha = o.a; ctx.fillStyle = CFG.skin === 'y2k' ? P.pri : '#93c5fd'; ctx.fillRect(Math.round(o.x), Math.round(o.y), o.s, o.s * 5); }
      },
      plus: {
        n: 13,
        make: f => ({ x: R() * W, y: f ? R() * H : -15, s: 2, vy: 0.45 + R() * 0.45, a: 0.4 + R() * 0.35 }),
        upd: o => { o.y += o.vy; return o.y < H + 15; },
        draw: (o, P) => {
          const px = Math.round(o.x), py = Math.round(o.y), s = o.s;
          ctx.globalAlpha = o.a; ctx.fillStyle = P.acc;
          ctx.fillRect(px, py - s * 2, s, s * 5); ctx.fillRect(px - s * 2, py, s * 5, s);
        }
      },
      anom_glitch: {
        n: 20,
        make: f => { const isBar = R() < 0.3; return { x: R() * W, y: f ? R() * H : -10, w: isBar ? (28 + R() * 84) : 3, h: isBar ? 2 : 3, vy: isBar ? (1.3 + R() * 1.8) : (0.5 + R() * 0.7), a: 0.24 + R() * 0.36, isAl: R() < 0.42 }; },
        upd: o => { o.y += o.vy; return o.y < H + 14; },
        draw: (o, P) => { ctx.globalAlpha = o.a; ctx.fillStyle = o.isAl ? (P.alert || P.acc) : P.pri; ctx.fillRect(Math.round(o.x), Math.round(o.y), Math.round(o.w), Math.round(o.h)); }
      },
      anom_hud: {
        n: 18,
        make: f => { const roll = R(); return { kind: roll < 0.22 ? 'err' : (roll < 0.62 ? 'cross' : 'sq'), x: R() * W, y: f ? R() * H : H + 14, s: 4 + Math.floor(R() * 3), vy: -(0.28 + R() * 0.4), vx: (R() - 0.5) * 0.14, a: 0.22 + R() * 0.36, isAl: R() < 0.34 }; },
        upd: o => { o.x += o.vx; o.y += o.vy; return o.y > -18; },
        draw: (o, P) => {
          const col = o.isAl ? (P.alert || P.acc) : P.pri, x = Math.round(o.x), y = Math.round(o.y), s = o.s;
          ctx.globalAlpha = o.a; ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.1;
          if (o.kind === 'err') { ctx.font = 'bold 9.5px monospace'; ctx.fillText('404', x, y); }
          else if (o.kind === 'cross') { ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s); ctx.stroke(); }
          else { ctx.strokeRect(x, y, s * 2, s * 2); }
        }
      },
      anom_orb: {
        n: 16,
        make: f => { const roll = R(); return { kind: roll < 0.18 ? 'q' : (roll < 0.36 ? 'zh' : (roll < 0.58 ? 'wing' : 'orb')), x: R() * W, y: f ? R() * H : H + 20, r: 3 + R() * 7, vy: -(0.3 + R() * 0.45), ph: R() * 6.28, a: 0.28 + R() * 0.4 }; },
        upd: o => { o.ph += 0.025; o.y += o.vy; o.x += Math.sin(o.ph) * 0.35; return o.y > -24; },
        draw: (o, P) => {
          ctx.globalAlpha = o.a;
          if (o.kind === 'q') { ctx.fillStyle = P.alert || P.acc; ctx.font = 'bold 14px Georgia, serif'; ctx.fillText('?', Math.round(o.x), Math.round(o.y)); }
          else if (o.kind === 'zh') { ctx.fillStyle = P.pri; ctx.font = '11px serif'; ctx.fillText('天', Math.round(o.x), Math.round(o.y)); }
          else if (o.kind === 'wing') { ctx.fillStyle = '#FFFFFF'; ctx.font = '13px serif'; ctx.fillText('✦', Math.round(o.x), Math.round(o.y)); }
          else {
            const g = ctx.createRadialGradient(o.x, o.y, 0.5, o.x, o.y, o.r * 1.8);
            g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.5, rgba(P.pri, 0.45)); g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 1.8, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    };

    const pools = {};
    let lastFrameTime = 0;
    let fxRafId = 0;
    const FPS_INTERVAL = 1000 / 30;

    const shouldRunFx = () => !GRIM_PAUSED && !document.hidden && !!CFG.fxEnabled && Array.isArray(CFG.fxList) && CFG.fxList.length > 0;

    function stopFx() {
      if (fxRafId) {
        cancelAnimationFrame(fxRafId);
        fxRafId = 0;
      }
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      cv.style.setProperty('display', 'none', 'important');
    }

    function loop(now) {
      fxRafId = 0;
      if (!shouldRunFx()) {
        stopFx();
        return;
      }
      if (!cv.isConnected) document.documentElement.append(cv);
      if (W !== window.innerWidth || H !== window.innerHeight || W < 10 || H < 10) resize();
      fxRafId = requestAnimationFrame(loop);
      if (Date.now() - lastScrollTs < 240) return;
      if (now - lastFrameTime < FPS_INTERVAL) return;
      lastFrameTime = now;

      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      const P = getPalette();
      const modeScale = getEffectiveFxMode() === 'reduced' ? 0.65 : 1;
      for (const k of CFG.fxList) {
        const d = DEFS[k];
        if (!d) continue;
        const count = Math.max(3, Math.min(28, Math.round(d.n * CFG.fxDensity * modeScale)));
        const pl = pools[k] || (pools[k] = []);
        while (pl.length < count) pl.push(d.make(true));
        if (pl.length > count) pl.length = count;
        for (let i = 0; i < pl.length; i++) {
          if (d.upd(pl[i])) d.draw(pl[i], P);
          else pl[i] = d.make(false);
        }
      }
      ctx.globalAlpha = 1;
    }

    function syncFxLoop() {
      if (shouldRunFx()) {
        if (!cv.isConnected) document.documentElement.append(cv);
        cv.style.setProperty('display', 'block', 'important');
        if (W !== window.innerWidth || H !== window.innerHeight || W < 10 || H < 10) resize();
        if (!fxRafId) {
          lastFrameTime = 0;
          fxRafId = requestAnimationFrame(loop);
        }
      } else {
        stopFx();
      }
    }

    window.__grimSyncFxLoop = syncFxLoop;
    document.addEventListener('visibilitychange', syncFxLoop);
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (mq && mq.addEventListener) mq.addEventListener('change', syncFxLoop);
    } catch (e) {}
    syncFxLoop();
  }

  // ==================== 16B. CÁC MODULE MỚI v2.5.0 (PC/MOBILE, KEYBOARD, KAOMOJI PRO, DRAFT, SEARCH, BOOKMARK/TOC, BACKUP, SAFE MODE) ====================
  function normViKey(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  }
  function normViSlug(str) {
    return normViKey(str).replace(/\s+/g, '');
  }

  // --- 16B.1. Responsive Profile, Reduced Motion & Smart Keyboard Guard ---
  function getEffectiveLayout() {
    if (CFG.uiMode === 'pc') return 'pc';
    if (CFG.uiMode === 'mobile') return 'mobile';
    const w = window.innerWidth || 1024;
    let coarse = false;
    try { coarse = window.matchMedia('(pointer: coarse)').matches; } catch (e) {}
    return (w < 760 || (coarse && w < 900)) ? 'mobile' : 'pc';
  }
  function getEffectiveFxMode() {
    let prefRed = false;
    try { prefRed = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (prefRed || CFG.fxMode === 'reduced') return 'reduced';
    if (CFG.fxMode === 'full') return 'full';
    return getEffectiveLayout() === 'mobile' ? 'reduced' : 'full';
  }
  function syncResponsiveState() {
    const de = document.documentElement;
    const w = window.innerWidth || 1024;
    const bp = w < 600 ? 'sm' : (w <= 900 ? 'md' : 'lg');
    const layout = getEffectiveLayout();
    const fxm = getEffectiveFxMode();
    de.setAttribute('data-grim-layout', layout);
    de.setAttribute('data-grim-bp', bp);
    de.setAttribute('data-grim-density', CFG.density || 'standard');
    de.setAttribute('data-grim-ctrl', CFG.ctrlSize || 'standard');
    de.setAttribute('data-grim-fxmode', fxm);
    de.setAttribute('data-grim-dlg', CFG.dialogueHighlight || 'always');
    de.setAttribute('data-grim-turnact', CFG.showTurnActions === false ? '0' : '1');
    de.setAttribute('data-grim-turnpos', CFG.turnActPos || 'tap');
    de.setAttribute('data-grim-turnno', CFG.showTurnNo ? '1' : '0');
    de.setAttribute('data-grim-turnhover', CFG.turnActHover ? '1' : '0');
    de.setAttribute('data-grim-paused', GRIM_PAUSED ? '1' : '0');
    de.setAttribute('data-grim-compact-prompt', CFG.compactPrompt ? '1' : '0');
    const prog = document.getElementById('grim-read-prog');
    if (prog) prog.style.setProperty('display', CFG.readingProgress && !GRIM_PAUSED ? 'block' : 'none', 'important');
  }

  let _baseInnerH = window.innerHeight || 800;
  let _wasKbOpen = false;
  function isVirtualKbShrunk() {
    if (document.documentElement.getAttribute('data-grim-kb') === '1') return true;
    const vv = window.visualViewport;
    const curH = Math.min(window.innerHeight || 9999, vv ? vv.height : (window.innerHeight || 9999));
    return getEffectiveLayout() === 'mobile' && (_baseInnerH - curH) > 120;
  }
  function clampFloatingPositions() {
    // Tuyệt đối không dịch chuyển / ghi đè tọa độ nút nổi & Shortcut khi bàn phím ảo đang mở trên điện thoại
    if (isVirtualKbShrunk()) return;
    const w = window.innerWidth || 800, hVal = Math.max(window.innerHeight || 600, getEffectiveLayout() === 'mobile' ? _baseInnerH - 80 : 0);
    const fab = document.getElementById('grim-fab');
    if (fab) {
      const fx = clamp(CFG.fabX ?? (CFG.fabSide === 'right' ? w - 58 : 16), 6, Math.max(6, w - 50));
      const fy = clamp(CFG.fabY ?? 220, 56, Math.max(56, hVal - 64));
      fab.style.setProperty('left', fx + 'px', 'important');
      fab.style.setProperty('top', fy + 'px', 'important');
    }

  }
  function resetFloatingPositions() {
    const w = window.innerWidth || 800, hVal = Math.max(window.innerHeight || 600, _baseInnerH);
    CFG.fabX = CFG.fabSide === 'right' ? Math.max(8, w - 58) : 14;
    CFG.fabY = clamp(Math.round(hVal * 0.42), 70, Math.max(70, hVal - 110));
    saveCfg();
    document.documentElement.setAttribute('data-grim-kb', '0');
    
    showToast('✓ Đã đặt lại vị trí các nút nổi!');
  }

  function initSmartKeyboardGuard() {
    const updateKb = () => {
      const vv = window.visualViewport;
      const curH = vv ? vv.height : window.innerHeight;
      const ae = document.activeElement;
      const isTextFocused = !!(ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT' || ae.isContentEditable));
      if (curH > _baseInnerH) _baseInnerH = curH;
      const shrunk = (_baseInnerH - curH) > 120;
      const kbOpen = getEffectiveLayout() === 'mobile' && (shrunk || (isTextFocused && curH < 540));
      document.documentElement.setAttribute('data-grim-kb', kbOpen ? '1' : '0');
      document.documentElement.style.setProperty('--grim-vvh', Math.round(curH) + 'px');
      if (_wasKbOpen && !kbOpen) {
        // Khi đóng bàn phím, trả nút nổi & Shortcut về đúng tọa độ gốc người dùng đã đặt
        setTimeout(clampFloatingPositions, 80);
      }
      _wasKbOpen = kbOpen;
      if (kbOpen && isTextFocused && ae && !ae.closest('#grim-modal-backdrop, .grim-submodal-backdrop, #grim-search-bar')) {
        try { ae.scrollIntoView({ block: 'nearest', behavior: 'auto' }); } catch (e) {}
      }
    };
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateKb, { passive: true });
      window.visualViewport.addEventListener('scroll', updateKb, { passive: true });
    }
    document.addEventListener('focusin', () => setTimeout(updateKb, 60), true);
    document.addEventListener('focusout', () => setTimeout(updateKb, 160), true);
    window.addEventListener('orientationchange', () => {
      setTimeout(() => { _baseInnerH = window.innerHeight || 800; syncResponsiveState(); updateKb();  }, 250);
    }, { passive: true });
    window.addEventListener('resize', () => {
      updateKb();
      syncResponsiveState();
      
    }, { passive: true });
  }

  // --- 16B.2. Kaomoji Pro Engine (Index, Auto-Escape, Caret Autocomplete, Hidden Tone, Quick Input Button) ---
  let _kaoIndexCache = null;
  function rebuildKaoIndex() { _kaoIndexCache = null; return getKaoIndex(); }
  function getKaoIndex() {
    if (_kaoIndexCache) return _kaoIndexCache;
    const catToneMap = Object.fromEntries(KAOMOJI_CATS.map(c => [c.id, c.tone || '']));
    const byFace = new Map();
    const byKw = new Map();
    const list = [];
    const addKw = (k, face) => {
      const sl = normViSlug(k);
      if (!sl) return;
      let arr = byKw.get(sl);
      if (!arr) { arr = []; byKw.set(sl, arr); }
      if (!arr.includes(face)) arr.push(face);
    };
    for (const m of MY_KAO) {
      if (!m || !m.f || byFace.has(m.f)) continue;
      const obj = { cat: m.cat || 'mine', f: m.f, kw: m.kw || '', tone: m.tone || catToneMap[m.cat] || '', wide: m.f.includes('\n') || m.f.length > 18, isUser: true };
      byFace.set(m.f, obj); list.push(obj);
      if (obj.kw) addKw(obj.kw, obj.f);
    }
    for (const row of BUILTIN_KAO) {
      const [cat, f, kw, tone, wide] = row;
      if (!f || byFace.has(f)) continue;
      const obj = { cat, f, kw: kw || '', tone: tone || catToneMap[cat] || '', wide: !!wide || f.includes('\n') || f.length > 18, isUser: false };
      byFace.set(f, obj); list.push(obj);
      if (obj.kw) {
        for (const p of String(obj.kw).split(/\s+/)) addKw(p, obj.f);
      }
    }
    _kaoIndexCache = { byFace, byKw, list };
    return _kaoIndexCache;
  }

  function recordKaoRecent(face) {
    KAO_META.rec = [face, ...KAO_META.rec.filter(x => x !== face)].slice(0, 16);
    saveKaoMeta();
  }

  function escapeKaomojiMd(face) {
    return String(face || '').replace(/[\\*`~]/g, '\\$&').replace(/_/g, (m, i, s) => {
      const prev = s[i - 1] || '', next = s[i + 1] || '';
      return (/[\p{L}\p{N}]/u.test(prev) && /[\p{L}\p{N}]/u.test(next)) ? '_' : '\\_';
    });
  }

  const KAO_TONE_TAG = '(OOC — Ngữ điệu ẩn từ Kaomoji: ';
  function applyKaoPreSend(ta) {
    if (!ta || GRIM_PAUSED) return;
    let txt = getInputText(ta);
    if (!txt.trim()) return;
    const idx = getKaoIndex();
    let changed = false;

    // 1. Tự đổi từ gõ tắt (/khoc, :nhunvai, \satkhi) khi bấm gửi — bảo vệ tuyệt đối mọi Lệnh System đã lưu!
    if (CFG.kaoAc) {
      const sysCmdSet = new Set(getCurrentSysCmds().map(x => x.cmd.toLowerCase()));
      const rep = txt.replace(/(^|\s)([\/:\\])([A-Za-z0-9\u00C0-\u1EF9]{2,24}):?(?=\s|$)/g, (m, sp, pre, word) => {
        if (sysCmdSet.has((pre + word).toLowerCase())) return m;
        const hits = idx.byKw.get(normViSlug(word));
        if (!hits || !hits.length) return m;
        const f = hits[0];
        recordKaoRecent(f);
        return sp + (CFG.kaoAutoEscape ? escapeKaomojiMd(f) : f);
      });
      if (rep !== txt) { txt = rep; changed = true; }
    }

    // 2. Tự động thoát ký tự Markdown cho các Kaomoji có mặt trong văn bản
    if (CFG.kaoAutoEscape) {
      for (const it of idx.list) {
        if (it.wide) continue;
        const esc = escapeKaomojiMd(it.f);
        if (esc !== it.f && txt.includes(it.f) && !txt.includes(esc)) {
          txt = txt.split(it.f).join(esc);
          changed = true;
        }
      }
    }

    // 3. Ngữ điệu ẩn gửi kèm cho AI (có công tắc CFG.kaoTone, tối đa 4 mặt/lượt)
    if (CFG.kaoTone && !txt.includes(KAO_TONE_TAG)) {
      const found = [];
      for (const it of idx.list) {
        if (it.wide || it.cat === 'div') continue;
        const esc = escapeKaomojiMd(it.f);
        let pos = txt.indexOf(esc);
        if (pos < 0) pos = txt.indexOf(it.f);
        if (pos >= 0) found.push({ pos, it });
      }
      if (found.length) {
        found.sort((a, b) => a.pos - b.pos);
        const notes = [];
        const seenT = new Set();
        for (const x of found.slice(0, 4)) {
          const t = (KAO_META.tones && KAO_META.tones[x.it.f]) || x.it.tone || '';
          if (t && !seenT.has(t)) { seenT.add(t); notes.push(`${x.it.f} = ${t}`); }
        }
        if (notes.length) {
          txt = txt.replace(/\s+$/, '') + '\n\n' + KAO_TONE_TAG + notes.join('; ') + '. Hãy hiểu lời nói/hành động theo sắc thái này và phản ứng tự nhiên, không nhắc lại dòng chỉ thị.)';
          changed = true;
        }
      }
    }

    if (changed) setInputText(ta, txt);
  }

  let kaoAcEl = null, kaoAcState = null;
  function closeKaoAc() {
    if (kaoAcEl) kaoAcEl.classList.remove('is-open');
    kaoAcState = null;
  }
  function pickKaoAc(index) {
    if (!kaoAcState || !kaoAcState.list[index]) return;
    const item = kaoAcState.list[index];
    const { ta, start, end } = kaoAcState;
    closeKaoAc();
    if (!ta || ta.value === undefined) return;
    const ins = item.kind === 'sys'
      ? item.value
      : (CFG.kaoAutoEscape ? escapeKaomojiMd(item.value) : item.value);
    const next = ta.value.slice(0, start) + ins + ' ' + ta.value.slice(end);
    setInputText(ta, next);
    const pos = start + ins.length + 1;
    try { ta.setSelectionRange(pos, pos); } catch (e) {}
    if (item.kind === 'kao') recordKaoRecent(item.value);
  }
  function updateKaoAutocomplete(ta) {
    if ((!CFG.kaoAc && CFG.sysCmdAc === false) || GRIM_PAUSED || !ta || ta.value === undefined || document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) {
      closeKaoAc(); return;
    }
    if (!isPromptInputEl(ta)) { closeKaoAc(); return; }
    const cur = ta.selectionStart;
    const before = ta.value.slice(Math.max(0, cur - 32), cur);
    const m = /(^|\s)([\/:\\\[])([A-Za-z0-9_\-\u00C0-\u1EF9]{0,24})$/.exec(before);
    if (!m) { closeKaoAc(); return; }
    const prefix = m[2];
    const rawQ = m[3] || '';
    const q = normViSlug(rawQ);
    const list = [];

    // 1. Ưu tiên gợi ý Lệnh System (/phone, [giacmo]...) ngay từ ký tự đầu tiên!
    if (CFG.sysCmdAc !== false) {
      const sysCmds = getCurrentSysCmds();
      if (sysCmds.length) {
        const sysScored = [];
        for (const sc of sysCmds) {
          const c = sc.cmd || '';
          if (!c) continue;
          const startsPrefix = c.startsWith(prefix);
          if (!startsPrefix && (prefix === '[' || q.length < 2)) continue;
          const bodySlug = normViSlug(c.replace(/^[\/:\\\[]+|\]+$/g, ''));
          const lblSlug = normViSlug(sc.label || '');
          const descSlug = normViSlug(sc.desc || '');
          let score = 0;
          if (!q) {
            if (startsPrefix) score = 500;
          } else if (bodySlug === q) {
            score = startsPrefix ? 900 : 620;
          } else if (bodySlug.startsWith(q)) {
            score = startsPrefix ? 800 - (bodySlug.length - q.length) : 560;
          } else if (lblSlug.startsWith(q)) {
            score = startsPrefix ? 700 : 500;
          } else if (bodySlug.includes(q) || lblSlug.includes(q) || descSlug.includes(q)) {
            score = startsPrefix ? 600 : 420;
          }
          if (score > 0) {
            sysScored.push({
              score,
              item: { kind: 'sys', value: c, sub: '⚡ ' + (sc.label || sc.desc || 'Lệnh Sys').slice(0, 24) }
            });
          }
        }
        sysScored.sort((a, b) => b.score - a.score);
        sysScored.slice(0, 7).forEach(x => list.push(x.item));
      }
    }

    // 2. Gợi ý Kaomoji (khi gõ / : \ kèm >= 2 ký tự)
    if (CFG.kaoAc && prefix !== '[' && q.length >= 2 && list.length < 7) {
      const idx = getKaoIndex();
      const scores = new Map();
      for (const [kw, faces] of idx.byKw.entries()) {
        if (!kw.startsWith(q)) continue;
        const base = kw === q ? 300 : 200;
        faces.forEach((f, i) => {
          const sc = base - i - (kw.length - q.length);
          if (!scores.has(f) || scores.get(f) < sc) scores.set(f, sc);
        });
      }
      const kaoHits = [...scores.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 7 - list.length);
      for (const f of kaoHits) {
        const obj = idx.byFace.get(f);
        const catObj = obj ? KAOMOJI_CATS.find(c => c.id === obj.cat) : null;
        list.push({
          kind: 'kao',
          value: f,
          sub: (KAO_META.tones[f] || (catObj ? catObj.label.split(' · ')[0] : '')).slice(0, 22)
        });
      }
    }

    if (!list.length) { closeKaoAc(); return; }

    if (!kaoAcEl) {
      kaoAcEl = h('div', { id: 'grim-kao-ac', 'data-pico': '1', role: 'listbox' });
      document.body.append(kaoAcEl);
    }
    const start = cur - m[0].length + m[1].length;
    const stateKey = prefix + '|' + q;
    const selIdx = (kaoAcState && kaoAcState.q === stateKey) ? clamp(kaoAcState.idx, 0, list.length - 1) : 0;
    kaoAcState = { ta, start, end: cur, list, idx: selIdx, q: stateKey };

    kaoAcEl.replaceChildren(
      ...list.map((it, i) => h('button', {
        type: 'button',
        className: 'grim-kao-ac-it' + (it.kind === 'sys' ? ' is-sys' : '') + (i === selIdx ? ' is-on' : ''),
        role: 'option',
        on: { pointerdown: e => { e.preventDefault(); pickKaoAc(i); } }
      }, it.kind === 'sys' ? h('b', {}, it.value) : h('span', {}, it.value), h('small', {}, it.sub))),
      h('div', { className: 'grim-kao-ac-hint' }, getEffectiveLayout() === 'mobile' ? 'Chạm chọn lệnh / kaomoji' : 'Tab / Enter chọn · ↑↓ · Esc')
    );
    const r = ta.getBoundingClientRect();
    kaoAcEl.classList.add('is-open');
    const ph = kaoAcEl.offsetHeight || 180;
    const pw = kaoAcEl.offsetWidth || 240;
    let top = r.top - ph - 8;
    if (top < 10) top = r.bottom + 8;
    kaoAcEl.style.setProperty('left', clamp(r.left + 8, 8, Math.max(8, window.innerWidth - pw - 8)) + 'px', 'important');
    kaoAcEl.style.setProperty('top', clamp(top, 8, Math.max(8, window.innerHeight - ph - 8)) + 'px', 'important');
  }


  function downloadJsonFile(obj, filename) {
    const jsonStr = JSON.stringify(obj, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3500);
    return blob.size;
  }

  function downloadTextFile(content, filename, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = u; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2500);
  }

  // --- 16B.3. Draft Recovery (Debounce 1s · Chỉ xóa sau khi xác nhận gửi thành công · Trạng thái lưu nháp) ---
  let draftBarEl = null, draftStatusEl = null, _draftStatusTm = 0;
  let _draftSaveTm = 0, _draftDismissedChat = '', _pendingDraft = null, _lastSavedDraftSig = '';
  let _sendConfirmTm = 0;

  function showDraftStatus(state, msg) {
    if (!CFG.draftRecovery || GRIM_PAUSED || !document.body) return;
    if (!draftStatusEl) {
      draftStatusEl = h('div', { id: 'grim-draft-status', 'data-pico': '1', role: 'status', 'aria-live': 'polite' });
      document.body.append(draftStatusEl);
    }
    draftStatusEl.textContent = msg;
    draftStatusEl.classList.toggle('is-err', state === 'err');
    draftStatusEl.classList.add('is-show');
    clearTimeout(_draftStatusTm);
    const ttl = state === 'err' ? 4200 : (state === 'saving' ? 2400 : 1600);
    _draftStatusTm = setTimeout(() => { if (draftStatusEl) draftStatusEl.classList.remove('is-show'); }, ttl);
  }
  function hideDraftStatus() {
    clearTimeout(_draftStatusTm);
    if (draftStatusEl) draftStatusEl.classList.remove('is-show');
  }

  function isPromptInputEl(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest(NON_CHAT_INPUT_SEL)) return false;
    if (el.closest('ms-prompt-box, ms-prompt-input, ms-prompt-input-wrapper, .prompt-box-container, .prompt-input-wrapper, ms-chat-dock, ms-autosize-textarea')) return true;
    return el === findActiveInput();
  }
  function formatDraftTime(ts) {
    try {
      const d = new Date(ts || Date.now());
      return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' · ' + d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
    } catch (e) { return ''; }
  }
  const DRAFT_MAX_SESSIONS = 40;
  const DRAFT_MAX_BYTES = 180000;
  let _lastEvictedDrafts = (() => {
    const saved = Store.get('grim_drafts_trash_v1', []);
    return Array.isArray(saved) ? saved.slice(0, 40) : [];
  })();
  function persistEvictedDrafts(newItems = []) {
    if (newItems.length) {
      const merged = [...newItems.map(x => Object.assign({ evictedAt: Date.now() }, x)), ..._lastEvictedDrafts];
      const out = [];
      let bytes = 2;
      for (const it of merged) {
        if (out.length >= 40) break;
        const sz = JSON.stringify(it).length;
        if (out.length > 0 && bytes + sz > 90000) break;
        out.push(it);
        bytes += sz + 1;
      }
      _lastEvictedDrafts = out;
      Store.set('grim_drafts_trash_v1', _lastEvictedDrafts, { noMerge: true });
    }
  }
  function isDraftProtected(it, cid, protectedDraftId = '', protectedCid = '') {
    if (!it || typeof it !== 'object') return false;
    if (it.pinned) return true;
    if (protectedDraftId && it.id === protectedDraftId) return true;
    if (protectedCid && cid === protectedCid && it.unsent !== false) return true;
    return false;
  }
  function isSessionPinned(cid) {
    const arr = Array.isArray(DRAFTS_MAP[cid]) ? DRAFTS_MAP[cid] : [];
    return arr.some(d => d && d.pinned);
  }
  function mergeDraftsMaps(remoteMap, localMap) {
    const out = {};
    const allCids = new Set([...Object.keys(remoteMap || {}), ...Object.keys(localMap || {})]);
    allCids.forEach(k => {
      const rArr = Array.isArray(remoteMap && remoteMap[k]) ? remoteMap[k] : [];
      const lArr = Array.isArray(localMap && localMap[k]) ? localMap[k] : [];
      const byId = new Map();
      [...rArr, ...lArr].forEach(it => {
        if (!it || typeof it.text !== 'string' || it.text.trim().length < 2) return;
        const dk = it.id || ('txt_' + fnv1aHex(it.text));
        const prev = byId.get(dk);
        if (!prev) {
          byId.set(dk, Object.assign({}, it));
        } else {
          const newer = (Number(it.ts) || 0) >= (Number(prev.ts) || 0) ? it : prev;
          byId.set(dk, Object.assign({}, newer, { pinned: !!(prev.pinned || it.pinned) }));
        }
      });
      const all = Array.from(byId.values()).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.ts || 0) - (a.ts || 0));
      const pinned = all.filter(x => x.pinned);
      const regular = all.filter(x => !x.pinned).slice(0, Math.max(2, 8 - pinned.length));
      const merged = [...pinned, ...regular];
      if (merged.length) out[k] = merged;
    });
    return out;
  }
  function getDraftBudgetForecast(maxBytes = DRAFT_MAX_BYTES, maxSessions = DRAFT_MAX_SESSIONS) {
    const curCid = getChatId();
    const keys = Object.keys(DRAFTS_MAP);
    let totalBytes = 0, totalDrafts = 0, pinnedCount = 0, unsentCount = 0;
    try { totalBytes = JSON.stringify(DRAFTS_MAP).length; } catch (e) {}
    const sessions = keys.map(k => {
      const arr = Array.isArray(DRAFTS_MAP[k]) ? DRAFTS_MAP[k] : [];
      let sBytes = 0, sPinned = 0, sUnsent = 0, newestTs = 0, oldestTs = Infinity;
      arr.forEach(d => {
        if (!d) return;
        totalDrafts++;
        if (d.pinned) { pinnedCount++; sPinned++; }
        if (d.unsent !== false) { unsentCount++; sUnsent++; }
        const t = Number(d.ts) || 0;
        if (t > newestTs) newestTs = t;
        if (t < oldestTs) oldestTs = t;
        sBytes += (d.text || '').length + 80;
      });
      return {
        cid: k,
        title: (arr[0] && arr[0].title) || (k === 'root' ? 'Phiên chưa lưu' : k.slice(0, 18)),
        count: arr.length,
        pinnedCount: sPinned,
        unsentCount: sUnsent,
        bytes: sBytes,
        newestTs,
        oldestTs: oldestTs === Infinity ? 0 : oldestTs,
        isActive: k === curCid
      };
    });
    const pct = Math.min(100, Math.round((totalBytes / maxBytes) * 100));
    const nearLimit = keys.length >= Math.max(1, maxSessions - 5) || pct >= 85;
    const evictableSessions = sessions
      .filter(s => !s.isActive && s.pinnedCount === 0 && s.count > 0)
      .sort((a, b) => a.newestTs - b.newestTs);
    const excessSess = Math.max(0, keys.length - maxSessions + 3);
    const atRiskSessions = nearLimit ? evictableSessions.slice(0, Math.max(3, excessSess)) : [];
    const atRiskDrafts = [];
    atRiskSessions.forEach(s => {
      const arr = Array.isArray(DRAFTS_MAP[s.cid]) ? DRAFTS_MAP[s.cid] : [];
      arr.forEach(d => { if (d && !d.pinned) atRiskDrafts.push(Object.assign({ cid: s.cid }, d)); });
    });
    return {
      totalBytes, maxBytes, pct,
      sessionCount: keys.length, maxSessions,
      totalDrafts, pinnedCount, unsentCount,
      nearLimit, atRiskSessions, atRiskDrafts
    };
  }
  function trimDraftsBudget(maxBytes = DRAFT_MAX_BYTES, protectedDraftId = '', protectedCid = '') {
    const evicted = [];
    let blockedByProtection = false;
    const keys = Object.keys(DRAFTS_MAP);
    if (keys.length > DRAFT_MAX_SESSIONS) {
      keys.sort((a, b) => ((DRAFTS_MAP[b]?.[0]?.ts) || 0) - ((DRAFTS_MAP[a]?.[0]?.ts) || 0));
      let excess = keys.length - DRAFT_MAX_SESSIONS;
      for (let idx = keys.length - 1; idx >= 0 && excess > 0; idx--) {
        const k = keys[idx];
        if (k === protectedCid || isSessionPinned(k)) continue;
        const arr = Array.isArray(DRAFTS_MAP[k]) ? DRAFTS_MAP[k] : [];
        const removableIdx = [];
        for (let i = arr.length - 1; i >= 0; i--) {
          if (arr[i] && !isDraftProtected(arr[i], k, protectedDraftId, protectedCid)) removableIdx.push(i);
        }
        if (removableIdx.length === arr.length) {
          arr.forEach(d => evicted.push(Object.assign({ cid: k }, d)));
          delete DRAFTS_MAP[k];
          excess--;
        }
      }
      if (excess > 0) blockedByProtection = true;
    }
    try {
      let sz = JSON.stringify(DRAFTS_MAP).length;
      while (sz > maxBytes) {
        let pickSent = null;
        let pickOldest = null;
        for (const k of Object.keys(DRAFTS_MAP)) {
          const arr = Array.isArray(DRAFTS_MAP[k]) ? DRAFTS_MAP[k] : [];
          for (let i = 0; i < arr.length; i++) {
            const it = arr[i];
            if (!it || isDraftProtected(it, k, protectedDraftId, protectedCid)) continue;
            const t = Number(it.ts) || 0;
            if (it.unsent === false) {
              if (!pickSent || t < pickSent.ts) pickSent = { cid: k, idx: i, ts: t, item: it };
            } else if (k !== protectedCid) {
              if (!pickOldest || t < pickOldest.ts) pickOldest = { cid: k, idx: i, ts: t, item: it };
            }
          }
        }
        const chosen = pickSent || pickOldest;
        if (!chosen) { blockedByProtection = true; break; }
        const arr = DRAFTS_MAP[chosen.cid];
        const removed = arr.splice(chosen.idx, 1)[0];
        if (removed) evicted.push(Object.assign({ cid: chosen.cid }, removed));
        if (!arr.length) delete DRAFTS_MAP[chosen.cid];
        sz = JSON.stringify(DRAFTS_MAP).length;
      }
    } catch (e) {}
    if (evicted.length) persistEvictedDrafts(evicted);
    return { evictedCount: evicted.length, evicted, blockedByProtection };
  }
  let _lastCommittedDraftId = '';
  function makeDraftId() { return 'dr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6); }
  function ensureDraftIds(cid) {
    const arr = Array.isArray(DRAFTS_MAP[cid]) ? DRAFTS_MAP[cid] : [];
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] && typeof arr[i] === 'object') {
        if (!arr[i].id) arr[i].id = makeDraftId();
        if (typeof arr[i].pinned !== 'boolean') arr[i].pinned = false;
        if (typeof arr[i].unsent !== 'boolean') arr[i].unsent = true;
      }
    }
    return arr;
  }
  function formatDraftsTxt(list) {
    return list.map((x, idx) => {
      const flags = [x.d.pinned ? '📌 GHIM' : '', x.d.unsent === false ? '✓ Đã gửi' : '📝 Chưa gửi'].filter(Boolean).join(' · ');
      return `=== NHÁP #${idx + 1} · ${x.d.title || x.cid} · ${formatDraftTime(x.d.ts)}${flags ? ' [' + flags + ']' : ''} ===\n${x.d.text || ''}`;
    }).join('\n\n────────────────\n\n');
  }
  function commitDraft(cid, txt, forceNew = false, silentStatus = false) {
    const clean = String(txt || '').slice(0, 16000);
    if (!clean || clean.trim().length < 2) return false;
    const arr = ensureDraftIds(cid);
    const sig = cid + '|' + clean;
    if (!forceNew && sig === _lastSavedDraftSig && arr[0] && arr[0].text === clean) {
      _lastCommittedDraftId = arr[0].id;
      return true;
    }
    const now = Date.now();
    const title = getSavedChatTitle() || (cid === 'root' ? 'Phiên chưa lưu' : cid.slice(0, 18));
    let targetId = '';
    if (arr[0] && arr[0].text === clean) {
      arr[0].ts = now;
      arr[0].title = title;
      arr[0].unsent = true;
      targetId = arr[0].id;
    } else if (!forceNew && arr[0] && !arr[0].pinned && (now - (arr[0].ts || 0) < 60000 || clean.startsWith(arr[0].text.slice(0, 20)) || arr[0].text.startsWith(clean.slice(0, 20)))) {
      targetId = arr[0].id || makeDraftId();
      arr[0] = { id: targetId, ts: now, title, text: clean, pinned: false, unsent: true };
    } else {
      targetId = makeDraftId();
      arr.unshift({ id: targetId, ts: now, title, text: clean, pinned: false, unsent: true });
      const nonPinned = arr.filter(x => x && !x.pinned);
      if (nonPinned.length > 8) {
        const overflow = [];
        for (let i = arr.length - 1; i >= 0 && arr.filter(x => x && !x.pinned).length > 8; i--) {
          if (arr[i] && !arr[i].pinned && arr[i].id !== targetId) {
            overflow.push(Object.assign({ cid }, arr.splice(i, 1)[0]));
          }
        }
        if (overflow.length) persistEvictedDrafts(overflow);
      }
    }
    DRAFTS_MAP[cid] = arr;
    const trimRes = trimDraftsBudget(DRAFT_MAX_BYTES, targetId, cid);
    const res = saveDrafts();
    if (res && res.ok) {
      if (res.conflictMerged) {
        const fresh = Store.get('grim_drafts_v1', DRAFTS_MAP);
        if (fresh && typeof fresh === 'object') DRAFTS_MAP = fresh;
      }
      _lastSavedDraftSig = sig;
      _lastCommittedDraftId = targetId;
      const hm = new Date(now).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      if (!silentStatus) {
        const evNote = trimRes.evictedCount ? ` · đã dọn ${trimRes.evictedCount} nháp cũ` : (trimRes.blockedByProtection ? ' · gần trần (đang bảo vệ nháp ghim)' : '');
        showDraftStatus(res.lsFallback ? 'err' : 'saved', res.lsFallback ? `⚠️ Lưu nháp (chỉ localStorage · ${hm}${evNote})` : (res.gmOnly ? `✓ Đã lưu nháp (GM · ${hm}${evNote})` : `✓ Đã lưu nháp · ${hm}${evNote}`));
      }
      if (trimRes.evictedCount > 0) {
        showToast(`ℹ️ Bộ nhớ nháp chạm trần: đã dọn ${trimRes.evictedCount} bản nháp cũ không ghim (đã lưu tạm trong Kho nháp để tải lại).`, 4500);
      } else if (trimRes.blockedByProtection) {
        showToast('⚠️ Kho nháp chạm trần nhưng mọi bản nháp đều đang được bảo vệ (ghim/chưa gửi) — hãy mở Kho nháp để xuất bớt!', 4800);
      }
      return true;
    }
    if (!silentStatus) showDraftStatus('err', '⚠️ Không thể lưu nháp (bộ nhớ đầy)');
    return false;
  }
  function flushPendingDraft() {
    if (!CFG.draftRecovery || GRIM_PAUSED) return;
    clearTimeout(_draftSaveTm);
    hideDraftStatus();
    if (_pendingDraft) {
      commitDraft(_pendingDraft.cid, _pendingDraft.txt, false, true);
      _pendingDraft = null;
      return;
    }
    const ta = findActiveInput();
    if (ta) {
      const txt = getInputText(ta);
      if (txt && txt.trim().length >= 2) commitDraft(getChatId(), txt, false, true);
    }
  }
  function recordPromptDraft(ta) {
    if (!CFG.draftRecovery || GRIM_PAUSED || !ta || !isPromptInputEl(ta)) return;
    const txt = getInputText(ta);
    const cid = getChatId();
    if (!txt || txt.trim().length < 2) {
      _pendingDraft = null;
      clearTimeout(_draftSaveTm);
      hideDraftStatus();
      return;
    }
    if ((cid + '|' + txt.slice(0, 16000)) === _lastSavedDraftSig) return;
    _pendingDraft = { cid, txt };
    showDraftStatus('saving', '⏳ Đang lưu nháp…');
    clearTimeout(_draftSaveTm);
    _draftSaveTm = setTimeout(() => {
      if (_pendingDraft) {
        commitDraft(_pendingDraft.cid, _pendingDraft.txt, false, false);
        _pendingDraft = null;
      }
    }, 1000);
  }
  function clearCurrentDraftOnSend(taArg) {
    clearTimeout(_draftSaveTm);
    clearInterval(_sendConfirmTm);
    const ta = taArg || findActiveInput();
    const cid = getChatId();
    const sentTxt = ta ? getInputText(ta).trim() : (_pendingDraft ? _pendingDraft.txt.trim() : '');
    let sentDraftId = '';
    // Lưu chốt trước khi gửi để nếu thao tác gửi bị lỗi vẫn không mất chữ, đồng thời lấy đúng ID của bản nháp này
    if (CFG.draftRecovery && sentTxt.length >= 2) {
      if (commitDraft(cid, sentTxt, false, true)) sentDraftId = _lastCommittedDraftId;
    }
    _pendingDraft = null;
    hideDraftStatus();
    if (draftBarEl) draftBarEl.classList.remove('is-show');
    if (!sentTxt) return;

    const prevTurnCount = document.querySelectorAll(AISTUDIO_SEL.turn).length;
    let attempts = 0;
    const confirmClear = () => {
      attempts++;
      if (getChatId() !== cid) {
        clearInterval(_sendConfirmTm);
        _sendConfirmTm = 0;
        return;
      }
      const turnAdded = document.querySelectorAll(AISTUDIO_SEL.turn).length > prevTurnCount;
      // Chỉ xóa đúng bản nháp vừa gửi khi có tín hiệu gửi thật (AI đang sinh phản hồi hoặc số lượt tăng), giữ nguyên các nháp cũ hơn trong cùng phiên
      const confirmed = isModelGenerating() || turnAdded;
      if (confirmed) {
        clearInterval(_sendConfirmTm);
        _sendConfirmTm = 0;
        if (Array.isArray(DRAFTS_MAP[cid])) {
          const arr = ensureDraftIds(cid);
          const idx = sentDraftId
            ? arr.findIndex(x => x && x.id === sentDraftId)
            : arr.findIndex(x => x && String(x.text || '').trim() === sentTxt);
          if (idx >= 0) {
            if (arr[idx] && arr[idx].pinned) {
              arr[idx].unsent = false;
            } else {
              arr.splice(idx, 1);
            }
            if (!arr.length) delete DRAFTS_MAP[cid];
            else DRAFTS_MAP[cid] = arr;
            _lastSavedDraftSig = '';
            saveDrafts();
          }
        }
        return;
      }
      if (attempts >= 13) {
        clearInterval(_sendConfirmTm);
        _sendConfirmTm = 0;
      }
    };
    _sendConfirmTm = setInterval(confirmClear, 350);
  }
  function countAllDrafts() {
    let n = 0;
    for (const k of Object.keys(DRAFTS_MAP)) {
      if (Array.isArray(DRAFTS_MAP[k])) n += DRAFTS_MAP[k].length;
    }
    return n;
  }
  function fmtByteSize(b) {
    const n = Math.max(0, Number(b) || 0);
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }
  let draftsModalEl = null;
  function openDraftsModal() {
    if (draftsModalEl) draftsModalEl.remove();
    let scope = 'cur';
    const cidNow = getChatId();
    const listBox = h('div', { style: 'display:flex;flex-direction:column;gap:6px;max-height:42dvh;overflow-y:auto;' });
    const budgetBox = h('div', { style: 'display:flex;flex-direction:column;gap:5px;' });
    const tabCurBtn = h('button', { className: 'grim-btn on', type: 'button', style: 'flex:1;' });
    const tabAllBtn = h('button', { className: 'grim-btn', type: 'button', style: 'flex:1;' });
    const tabPinBtn = h('button', { className: 'grim-btn', type: 'button', style: 'flex:1;' });

    const renderList = () => {
      const curArr = ensureDraftIds(cidNow);
      const fc = getDraftBudgetForecast();
      tabCurBtn.textContent = `Phiên này (${curArr.length})`;
      tabAllBtn.textContent = `Tất cả (${fc.totalDrafts})`;
      tabPinBtn.textContent = `📌 Đã ghim (${fc.pinnedCount})`;
      tabCurBtn.classList.toggle('on', scope === 'cur');
      tabAllBtn.classList.toggle('on', scope === 'all');
      tabPinBtn.classList.toggle('on', scope === 'pinned');

      budgetBox.replaceChildren(
        h('div', { style: 'font-size:10px;opacity:0.86;display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;font-family:var(--font-code);' },
          h('span', {}, `Kho nháp: ${fc.sessionCount}/${fc.maxSessions} phiên · ${fmtByteSize(fc.totalBytes)}/${fmtByteSize(fc.maxBytes)} (${fc.pct}%)`),
          h('span', {}, `📌 ${fc.pinnedCount} ghim · 📝 ${fc.unsentCount} chưa gửi`)
        )
      );
      if (fc.nearLimit && fc.atRiskSessions.length) {
        const riskSummary = fc.atRiskSessions.map(s => `${s.title} (${s.count} nháp)`).join(' · ');
        budgetBox.append(h('div', { style: 'padding:6px 8px;border-radius:7px;background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.55);font-size:10px;line-height:1.45;display:flex;flex-direction:column;gap:5px;' },
          h('div', { style: 'font-weight:800;' }, `⚠️ Bộ nhớ nháp sắp chạm trần — ${fc.atRiskSessions.length} phiên cũ (${fc.atRiskDrafts.length} bản) sẽ bị dọn trước:`),
          h('div', { style: 'opacity:0.9;' }, riskSummary),
          h('div', { style: 'display:flex;gap:5px;flex-wrap:wrap;' },
            h('button', {
              className: 'grim-btn on', type: 'button', style: 'padding:2px 8px;font-size:10px;', textContent: '💾 Xuất nháp sắp dọn (JSON)',
              on: {
                click: () => {
                  downloadJsonFile({ exportedAt: new Date().toISOString(), atRiskSessions: fc.atRiskSessions, drafts: fc.atRiskDrafts }, `grimoire-atrisk-drafts-${Date.now()}.json`);
                  showToast(`✓ Đã xuất ${fc.atRiskDrafts.length} bản nháp sắp bị dọn (.json)!`);
                }
              }
            }),
            h('button', {
              className: 'grim-btn', type: 'button', style: 'padding:2px 8px;font-size:10px;', textContent: '📄 Xuất nháp sắp dọn (.TXT)',
              on: {
                click: () => {
                  downloadTextFile(formatDraftsTxt(fc.atRiskDrafts.map(d => ({ cid: d.cid, d }))), `grimoire-atrisk-drafts-${Date.now()}.txt`);
                  showToast(`✓ Đã xuất ${fc.atRiskDrafts.length} bản nháp sắp bị dọn (.txt)!`);
                }
              }
            })
          )
        ));
      }
      if (_lastEvictedDrafts.length) {
        budgetBox.append(h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;padding:5px 7px;border-radius:6px;border:1px dashed rgba(245,158,11,0.6);font-size:10px;' },
          h('span', {}, `📦 Lưu tạm ${_lastEvictedDrafts.length} nháp đã tự dọn trước đây:`),
          h('div', { style: 'display:flex;gap:4px;' },
            h('button', {
              className: 'grim-btn', type: 'button', style: 'padding:2px 7px;font-size:9.5px;', textContent: 'Tải JSON',
              on: { click: () => { downloadJsonFile({ exportedAt: new Date().toISOString(), evictedDrafts: _lastEvictedDrafts }, `grimoire-evicted-drafts-${Date.now()}.json`); showToast(`✓ Đã tải ${_lastEvictedDrafts.length} nháp đã dọn!`); } }
            }),
            h('button', {
              className: 'grim-btn', type: 'button', style: 'padding:2px 7px;font-size:9.5px;', textContent: 'Tải TXT',
              on: { click: () => { downloadTextFile(formatDraftsTxt(_lastEvictedDrafts.map(d => ({ cid: d.cid || 'unknown', d }))), `grimoire-evicted-drafts-${Date.now()}.txt`); showToast(`✓ Đã tải ${_lastEvictedDrafts.length} nháp đã dọn (.txt)!`); } }
            })
          )
        ));
      }

      listBox.replaceChildren();
      const rows = [];
      if (scope === 'cur') {
        curArr.forEach((d, idx) => rows.push({ cid: cidNow, idx, d }));
      } else {
        Object.keys(DRAFTS_MAP).forEach(k => {
          const arr = ensureDraftIds(k);
          arr.forEach((d, idx) => {
            if (scope === 'pinned' && !d.pinned) return;
            rows.push({ cid: k, idx, d });
          });
        });
        rows.sort((a, b) => (b.d.pinned ? 1 : 0) - (a.d.pinned ? 1 : 0) || (b.d.ts || 0) - (a.d.ts || 0));
      }

      if (!rows.length) {
        listBox.append(h('div', { style: 'text-align:center;font-size:11.5px;opacity:0.75;padding:18px 8px;line-height:1.5;' },
          scope === 'pinned'
            ? 'Chưa có bản nháp nào được ghim bảo vệ. Bấm nút 📌 Ghim trên bất kỳ bản nháp nào để chống tự động dọn.'
            : 'Chưa có bản nháp nào được lưu. Khi bạn gõ trong ô nhập chat, bản nháp sẽ tự động lưu (hoặc bấm "Lưu ô nhập ngay").'));
        return;
      }

      rows.forEach(({ cid, idx, d }) => {
        const prevTxt = (d.text || '').replace(/\s+/g, ' ').slice(0, 140) + ((d.text || '').length > 140 ? '…' : '');
        const tag = `${d.pinned ? '📌 ĐÃ GHIM · ' : ''}${d.unsent === false ? '✓ Đã gửi · ' : '📝 Chưa gửi · '}`;
        const meta = `${tag}${scope !== 'cur' ? ((d.title || cid.slice(0, 14)) + ' · ') : ''}${formatDraftTime(d.ts)} · ${(d.text || '').length} ký tự`;
        listBox.append(h('div', { className: 'grim-card', style: `padding:7px 9px;display:flex;flex-direction:column;gap:5px;${d.pinned ? 'border-color:#E2C275;' : ''}` },
          h('div', { style: 'font-size:9.5px;opacity:0.78;font-family:var(--font-code);' }, meta),
          h('div', { style: 'font-size:11.5px;line-height:1.42;white-space:pre-wrap;word-break:break-word;' }, prevTxt),
          h('div', { style: 'display:flex;gap:5px;justify-content:flex-end;flex-wrap:wrap;' },
            h('button', {
              className: 'grim-btn' + (d.pinned ? ' on' : ''), type: 'button', style: 'padding:3px 7px;font-size:10px;',
              textContent: d.pinned ? '📌 Bỏ ghim' : '📌 Ghim bảo vệ',
              on: {
                click: () => {
                  d.pinned = !d.pinned;
                  saveDrafts();
                  renderList();
                  showToast(d.pinned ? '📌 Đã ghim bảo vệ bản nháp (không bị tự động dọn)!' : 'Đã bỏ ghim bản nháp.');
                }
              }
            }),
            h('button', {
              className: 'grim-btn on', type: 'button', style: 'padding:3px 9px;font-size:10.5px;', textContent: 'Chèn vào ô nhập',
              on: {
                click: () => {
                  const ta = findActiveInput();
                  if (!ta) { showToast('Không tìm thấy ô nhập chat.'); return; }
                  setInputText(ta, d.text);
                  draftsModalEl.remove();
                  showToast('✓ Đã khôi phục bản nháp vào ô nhập.');
                }
              }
            }),
            h('button', {
              className: 'grim-btn', type: 'button', style: 'padding:3px 8px;font-size:10.5px;', textContent: 'Copy',
              on: { click: () => copyTextSafe(d.text, '✓ Đã copy bản nháp.') }
            }),
            h('button', {
              className: 'grim-btn', type: 'button', style: 'padding:3px 7px;font-size:10.5px;', textContent: 'Xoá',
              on: {
                click: () => {
                  if (d.pinned && !confirm('Bản nháp này đang được 📌 Ghim bảo vệ. Bạn vẫn muốn xóa?')) return;
                  if (Array.isArray(DRAFTS_MAP[cid])) {
                    DRAFTS_MAP[cid].splice(idx, 1);
                    if (!DRAFTS_MAP[cid].length) delete DRAFTS_MAP[cid];
                    saveDrafts({ noMerge: true });
                    renderList();
                  }
                }
              }
            })
          )
        ));
      });
    };

    tabCurBtn.addEventListener('click', () => { scope = 'cur'; renderList(); });
    tabAllBtn.addEventListener('click', () => { scope = 'all'; renderList(); });
    tabPinBtn.addEventListener('click', () => { scope = 'pinned'; renderList(); });
    renderList();

    draftsModalEl = h('div', { className: 'grim-submodal-backdrop open', 'data-pico': '1' },
      h('div', { className: 'grim-book-shell', style: 'width:min(490px,96vw);' },
        h('div', { className: 'grim-book-cover' },
          h('div', { className: 'grim-book-page' },
            h('div', { className: 'grim-page-head' },
              h('span', {}, '📝 Kho Bản Nháp & Bảo Vệ'),
              h('button', { className: 'grim-close-x', type: 'button', textContent: '×', on: { click: () => draftsModalEl.remove() } })
            ),
            h('div', { className: 'grim-page-body' },
              budgetBox,
              h('div', { style: 'display:flex;gap:5px;' }, tabCurBtn, tabAllBtn, tabPinBtn),
              h('div', { style: 'display:flex;gap:5px;flex-wrap:wrap;' },
                h('button', {
                  className: 'grim-btn on', type: 'button', style: 'flex:1;font-size:10.5px;', textContent: '+ Lưu ô nhập ngay',
                  on: {
                    click: () => {
                      const ta = findActiveInput();
                      const txt = getInputText(ta);
                      if (!txt || txt.trim().length < 2) { showToast('Ô nhập đang trống.'); return; }
                      commitDraft(cidNow, txt, true);
                      renderList();
                      showToast('✓ Đã lưu bản nháp vào kho.');
                    }
                  }
                }),
                h('button', {
                  className: 'grim-btn', type: 'button', style: 'font-size:10.5px;', textContent: '📄 Xuất .TXT',
                  on: {
                    click: () => {
                      const list = scope === 'cur'
                        ? (DRAFTS_MAP[cidNow] || []).map(d => ({ cid: cidNow, d }))
                        : Object.entries(DRAFTS_MAP).flatMap(([k, arr]) => (arr || []).filter(d => scope !== 'pinned' || d.pinned).map(d => ({ cid: k, d })));
                      if (!list.length) { showToast('Không có bản nháp nào để xuất.'); return; }
                      downloadTextFile(formatDraftsTxt(list), `grimoire-drafts-${scope}-${new Date().toISOString().slice(0, 10)}.txt`);
                      showToast(`✓ Đã xuất ${list.length} bản nháp ra file .txt!`);
                    }
                  }
                }),
                h('button', {
                  className: 'grim-btn', type: 'button', style: 'font-size:10.5px;', textContent: '💾 Xuất .JSON',
                  on: {
                    click: () => {
                      const payload = scope === 'cur' ? { [cidNow]: DRAFTS_MAP[cidNow] || [] } : DRAFTS_MAP;
                      const cnt = Object.values(payload).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
                      if (!cnt) { showToast('Không có bản nháp nào để xuất.'); return; }
                      downloadJsonFile({ exportedAt: new Date().toISOString(), scope, drafts: payload }, `grimoire-drafts-${scope}-${new Date().toISOString().slice(0, 10)}.json`);
                      showToast(`✓ Đã xuất ${cnt} bản nháp ra file .json!`);
                    }
                  }
                }),
                h('button', {
                  className: 'grim-btn', type: 'button', style: 'font-size:10.5px;', textContent: 'Dọn phiên này',
                  on: {
                    click: () => {
                      const arr = ensureDraftIds(cidNow);
                      if (!arr.length) return;
                      const keepPinned = arr.filter(x => x.pinned);
                      const msg = keepPinned.length
                        ? `Xóa ${arr.length - keepPinned.length} bản nháp thường của phiên này? (${keepPinned.length} bản đã 📌 ghim sẽ được giữ lại)`
                        : 'Xóa toàn bộ bản nháp của phiên chat này?';
                      if (!confirm(msg)) return;
                      if (keepPinned.length) DRAFTS_MAP[cidNow] = keepPinned;
                      else delete DRAFTS_MAP[cidNow];
                      saveDrafts({ noMerge: true });
                      renderList();
                    }
                  }
                })
              ),
              listBox
            ),
            h('div', { className: 'grim-page-foot' },
              h('button', { className: 'grim-save-btn', type: 'button', textContent: 'Đóng', on: { click: () => draftsModalEl.remove() } })
            )
          )
        )
      )
    );
    draftsModalEl.addEventListener('pointerdown', e => { if (e.target === draftsModalEl) draftsModalEl.remove(); });
    document.body.append(draftsModalEl);
  }
  function checkDraftRecoveryPrompt() {
    if (!CFG.draftRecovery || GRIM_PAUSED) {
      if (draftBarEl) draftBarEl.classList.remove('is-show');
      return;
    }
    const cid = getChatId();
    if (_draftDismissedChat === cid) return;
    const arr = Array.isArray(DRAFTS_MAP[cid]) ? DRAFTS_MAP[cid] : [];
    const ta = findActiveInput();
    if (!arr.length || !ta || getInputText(ta).trim().length > 2) {
      if (draftBarEl) draftBarEl.classList.remove('is-show');
      return;
    }
    if (!draftBarEl) {
      draftBarEl = h('div', { id: 'grim-draft-bar', 'data-pico': '1', role: 'status' });
      document.body.append(draftBarEl);
    }
    let pickIdx = 0;
    const renderDraftBar = () => {
      const cur = arr[pickIdx];
      if (!cur) { draftBarEl.classList.remove('is-show'); return; }
      const preview = cur.text.replace(/\s+/g, ' ').slice(0, 48) + (cur.text.length > 48 ? '…' : '');
      draftBarEl.replaceChildren(
        h('span', { style: 'flex:1;min-width:120px;' }, h('b', {}, `Nháp (${pickIdx + 1}/${arr.length}): `), preview),
        arr.length > 1 ? h('button', {
          className: 'grim-btn', type: 'button', style: 'padding:3px 7px;font-size:10px;', textContent: 'Bản khác',
          on: { click: () => { pickIdx = (pickIdx + 1) % arr.length; renderDraftBar(); } }
        }) : null,
        h('button', {
          className: 'grim-btn on', type: 'button', style: 'padding:3px 9px;font-size:10.5px;', textContent: 'Khôi phục',
          on: {
            click: () => {
              const t = findActiveInput();
              if (t) setInputText(t, cur.text);
              draftBarEl.classList.remove('is-show');
              showToast('✓ Đã khôi phục bản nháp (chưa gửi).');
            }
          }
        }),
        h('button', {
          className: 'grim-btn', type: 'button', style: 'padding:3px 7px;font-size:10px;', textContent: 'Kho',
          on: { click: () => { draftBarEl.classList.remove('is-show'); openDraftsModal(); } }
        }),
        h('button', {
          className: 'grim-btn', type: 'button', style: 'padding:3px 7px;font-size:10px;', textContent: '×',
          on: { click: () => { _draftDismissedChat = cid; draftBarEl.classList.remove('is-show'); } }
        })
      );
      draftBarEl.classList.add('is-show');
    };
    renderDraftBar();
  }


  // --- 17B.2. Kho Link Char & Sổ Chat theo nhiều Gmail (Cross-Account via GM Store) ---
  let _charLinksCache = null, _gmailChatsCache = null, _gmailLastPath = '', _gmailLastScanKey = '', _charLinkUiRefresh = null;

  function grimFnvHash(str) {
    let hVal = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      hVal ^= s.charCodeAt(i);
      hVal = Math.imul(hVal, 16777619);
    }
    return (hVal >>> 0).toString(36) + '.' + s.length;
  }

  function getCharLinksStore(fresh = false) {
    if (!fresh && _charLinksCache) return _charLinksCache;
    let v = Store.get('grim_char_links_v1', null);
    if (!v || typeof v !== 'object') v = {};
    const items = Array.isArray(v.items)
      ? v.items.filter(x => x && typeof x === 'object' && typeof x.url === 'string' && /^https:\/\/aistudio\.google\.com\//.test(x.url) && typeof x.id === 'string').slice(0, 200)
      : [];
    _charLinksCache = { on: v.on !== false, items };
    return _charLinksCache;
  }
  function saveCharLinksStore(opts) {
    if (!_charLinksCache) return { ok: true, primaryOk: true, fallbackOk: true, degraded: false, verified: !!(opts && opts.verify), verifyStatus: (opts && opts.verify) ? 'verified' : 'not_requested' };
    return Store.set('grim_char_links_v1', _charLinksCache, opts);
  }

  function getGmailChatsStore(fresh = false) {
    if (!fresh && _gmailChatsCache) return _gmailChatsCache;
    let v = Store.get('grim_gmail_chats_v1', null);
    if (!v || typeof v !== 'object') v = {};
    const items = Array.isArray(v.items)
      ? v.items.filter(x => x && typeof x === 'object' && typeof x.id === 'string' && /^\/[\w\/-]*prompts\/[\w-]+$/.test(x.p || '')).slice(0, 300)
      : [];
    const acc = (v.acc && typeof v.acc === 'object' && !Array.isArray(v.acc)) ? v.acc : {};
    _gmailChatsCache = { on: v.on !== false, acc, items };
    return _gmailChatsCache;
  }
  function saveGmailChatsStore(opts) {
    if (!_gmailChatsCache) return { ok: true, primaryOk: true, fallbackOk: true, degraded: false, verified: !!(opts && opts.verify), verifyStatus: (opts && opts.verify) ? 'verified' : 'not_requested' };
    return Store.set('grim_gmail_chats_v1', _gmailChatsCache, opts);
  }

  function mapLinkSourceName(host) {
    const hVal = String(host || '').toLowerCase().replace(/^www\./, '');
    const map = [
      [/(^|\.)(facebook\.com|fb\.com|fb\.me)$|^facebook$|^fb$/, 'Facebook'],
      [/(^|\.)messenger\.com$|^messenger$/, 'Messenger'],
      [/(^|\.)instagram\.com$|^instagram$|^ig$/, 'Instagram'],
      [/(^|\.)threads\.(net|com)$|^threads$/, 'Threads'],
      [/(^|\.)(x\.com|twitter\.com|t\.co)$|^(x|twitter)$/, 'X'],
      [/(^|\.)(discord\.com|discordapp\.com|discord\.gg)$|^discord$/, 'Discord'],
      [/(^|\.)tiktok\.com$|^tiktok$/, 'TikTok'],
      [/(^|\.)reddit\.com$|^reddit$/, 'Reddit'],
      [/(^|\.)(zalo\.me|zaloapp\.com)$|^zalo$/, 'Zalo'],
      [/(^|\.)(t\.me|telegram\.org)$|^telegram$/, 'Telegram'],
      [/(^|\.)(youtube\.com|youtu\.be)$|^youtube$/, 'YouTube'],
      [/^(drive|docs)\.google\.com$/, 'Google Drive'],
      [/(^|\.)(usercontent\.goog|run\.app|ai\.studio)$|^ai\.studio$/, 'Web AI Studio']
    ];
    for (const [re, name] of map) if (re.test(hVal)) return name;
    return hVal.slice(0, 40) || 'Link ngoài';
  }

  function extractAiStudioLinkId(u) {
    const am = /\/apps\/(?:(drive|bundled|shared?)\/)?([\w-]{4,})/.exec(u.pathname);
    if (am && (am[1] || am[2].length >= 20)) return 'app:' + (am[1] && am[1] !== 'drive' ? am[1] + '/' : '') + am[2];
    const pm = /\/prompts\/([\w-]{10,})/.exec(u.pathname);
    if (pm && pm[1].toLowerCase() !== 'new_chat') return pm[1];
    const st = u.searchParams.get('state');
    if (st) {
      try {
        const j = JSON.parse(st);
        if (j && Array.isArray(j.ids) && /^[\w-]{10,}$/.test(j.ids[0] || '')) return j.ids[0];
      } catch (e) {}
    }
    return '';
  }

  function readLivePromptTitle() {
    let t = '';
    try {
      const h1 = document.querySelector('ms-toolbar h1, header h1, .playground-header h1, ms-playground-header [class*="title" i], input[aria-label*="Prompt name" i]');
      if (h1) t = (h1.tagName === 'INPUT' ? h1.value : h1.textContent) || '';
    } catch (e) {}
    if (!t) t = (document.title || '').replace(/\s*[|·–-]\s*Google AI Studio.*$/i, '').replace(/\s*\|.*$/, '').trim();
    t = String(t || '').replace(/\s+/g, ' ').trim();
    if (!t || /^(untitled(\s+(prompt|chat|story))?|(google )?ai studio|playground|history)$/i.test(t)) return '';
    return t.slice(0, 80);
  }

  function addCharLinkEntry(entry, forceToast = false) {
    const st = getCharLinksStore(true);
    const idx = st.items.findIndex(x => x.id === entry.id);
    let rec;
    if (idx >= 0) {
      rec = st.items.splice(idx, 1)[0];
      rec.at = Date.now();
      if (!rec.r && entry.n) rec.n = entry.n;
      if (!rec.n && entry.n) rec.n = entry.n;
    } else {
      rec = {
        id: entry.id,
        url: entry.url,
        n: entry.n || '',
        s: entry.s || 'Link',
        at: Date.now(),
        k: entry.id.slice(0, 4) === 'app:' ? 'app' : '',
        r: 0
      };
    }
    st.items.unshift(rec);
    if (st.items.length > 200) st.items.length = 200;
    saveCharLinksStore();
    if (idx < 0 || forceToast) {
      showToast((idx < 0 ? '🔗 Đã lưu link vào kho: ' : '🔗 Đã cập nhật link: ') + (rec.n || 'Nhân vật chưa rõ tên') + ' · ' + rec.s);
    }
    if (typeof _charLinkUiRefresh === 'function') _charLinkUiRefresh();
  }

  function bootCharLinkCapture() {
    try {
      if (!CFG.charLinkAuto || !getCharLinksStore().on) return;
      const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      if (nav && nav.type && nav.type !== 'navigate') return;
      const rawUrls = [];
      if (nav && typeof nav.name === 'string' && nav.name.startsWith('https://aistudio.google.com/')) rawUrls.push(nav.name);
      rawUrls.push(location.href);
      let u = new URL(location.href);
      let id = extractAiStudioLinkId(u);
      let srcUrl = u;
      for (const raw of rawUrls) {
        try {
          const tu = new URL(raw);
          const tid = extractAiStudioLinkId(tu);
          if (tid && !id) { id = tid; u = tu; }
          if (tu.search && !srcUrl.search) srcUrl = tu;
        } catch (e) {}
      }
      if (!id) return;
      let refHost = '', refPath = '';
      try {
        const ru = document.referrer ? new URL(document.referrer) : null;
        if (ru) { refHost = ru.hostname.toLowerCase(); refPath = ru.pathname; }
      } catch (e) {}
      const P = srcUrl.searchParams;
      const isApp = id.slice(0, 4) === 'app:';
      let srcName = (refHost === 'aistudio.google.com' && !isApp && /\/apps\//.test(refPath))
        ? 'Web AI Studio'
        : (refHost && (!/(^|\.)(google\.[a-z.]+|googleusercontent\.com|gstatic\.com|youtube\.googleapis\.com)$/.test(refHost) || /^(drive|docs)\.google\.com$/.test(refHost)) ? mapLinkSourceName(refHost) : '');
      if (!srcName) {
        if (P.has('fbclid')) srcName = 'Facebook';
        else if (P.has('igshid') || P.has('igsh')) srcName = 'Instagram';
        else if (P.get('utm_source')) srcName = mapLinkSourceName(P.get('utm_source'));
        else if (P.has('state')) srcName = 'Google Drive';
        else if (/^(sharing|drive_link)$/.test(P.get('usp') || '')) srcName = 'Link chia sẻ';
      }
      if (!srcName) return;
      const cleanU = new URL(u.toString());
      for (const k of [...cleanU.searchParams.keys()]) {
        if (/^(fbclid|gclid|igshid|igsh|si|mibextid|ref|utm_.*)$/i.test(k)) cleanU.searchParams.delete(k);
      }
      const cleanUrl = cleanU.toString();
      let tries = 0;
      const pollName = () => {
        const nm = readLivePromptTitle();
        if (nm || ++tries > 18) {
          addCharLinkEntry({ id, url: cleanUrl, s: srcName, n: nm }, false);
          return;
        }
        setTimeout(pollName, 1200);
      };
      setTimeout(pollName, 1200);
    } catch (e) {}
  }

  function detectGmailAccountIdx() {
    return ((/\/u\/(\d+)(\/|$)/.exec(location.pathname) || [])[1]) || '0';
  }
  function detectGmailEmail() {
    try {
      const re = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
      const nodes = document.querySelectorAll("ms-account-switcher, ms-account-switcher *, nav [aria-label*='@'], header [aria-label*='@'], [data-email]");
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (el.closest('[data-pico]')) continue;
        for (const v of [el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('data-email'), el.getAttribute('mattooltip'), el.childElementCount ? '' : el.textContent]) {
          const m = v && re.exec(v);
          if (m) return m[0].toLowerCase();
        }
      }
    } catch (e) {}
    return '';
  }
  const gmailAccKey = m => m.e ? ('e:' + m.e) : ('u:' + (m.u || '0'));
  const gmailAccLabel = m => (getGmailChatsStore().acc[gmailAccKey(m)]) || m.e || ('Tài khoản #' + (m.u || '0'));
  function formatRelTimeVi(ts) {
    if (!ts) return 'trong lịch sử';
    const m = (Date.now() - ts) / 60000;
    if (m < 2) return 'vừa xong';
    if (m < 60) return Math.round(m) + ' phút trước';
    if (m < 1440) return Math.round(m / 60) + ' giờ trước';
    if (m < 10080) return Math.round(m / 1440) + ' ngày trước';
    return new Date(ts).toLocaleDateString('vi-VN');
  }
  function normCharGroupKey(name) {
    return String(name || '').toLowerCase()
      .replace(/[\[\(【{<«][^\]\)】}>»]*[\]\)】}>»]/g, ' ')
      .replace(/\b(ver|version|v|phần|phan|part|p|tập|tap|chap|chương|ss|season|mùa|bản|ban)\.?\s*\d+\b/g, ' ')
      .replace(/[\d#._\-–—:|/\\]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function readAndCacheSysHash(cid) {
    try {
      const ta = findSysPromptTextarea();
      const map = Store.get('grim_sys_hash_v1', {}) || {};
      if (ta && ta.value && ta.value.trim().length >= 24) {
        const hStr = grimFnvHash(ta.value.replace(/\s+/g, ' ').trim().slice(0, 4000));
        map[cid] = { h: hStr, at: Date.now() };
        const ks = Object.keys(map).sort((a, b) => (map[b].at || 0) - (map[a].at || 0));
        ks.slice(40).forEach(k => delete map[k]);
        Store.set('grim_sys_hash_v1', map);
        return hStr;
      }
      return (map[cid] && map[cid].h) || '';
    } catch (e) { return ''; }
  }

  function recordGmailChatSession(fromGenDone = false) {
    if (!CFG.gmailLogAuto || !getGmailChatsStore().on) return;
    const cid = getChatId();
    if (!cid || cid === 'root' || cid === 'new_chat') return;
    const turns = document.querySelectorAll('ms-chat-turn');
    if (!turns.length) return;
    const st = getGmailChatsStore(true);
    const u = detectGmailAccountIdx();
    const em0 = detectGmailEmail();
    let rec = st.items.find(y => y.id === cid && (em0 && y.e ? y.e === em0 : y.u === u));
    const em = em0 || (rec ? rec.e || '' : '');
    if (!rec) { rec = { id: cid }; st.items.push(rec); }
    const liveNm = readLivePromptTitle();
    if (!rec.r || !rec.n) rec.n = liveNm || rec.n || '';
    rec.u = u;
    rec.e = em;
    rec.p = location.pathname;
    rec.at = Date.now();
    rec.seen = rec.seen || rec.at;
    rec.t = turns.length;
    if (fromGenDone || !rec.l) {
      let snip = '';
      for (let i = turns.length - 1; i >= 0 && i >= turns.length - 4; i--) {
        if (isTurnThoughtOnly(turns[i], false)) continue;
        const txt = extractTurnMarkdown(turns[i]).replace(/\s+/g, ' ').trim();
        if (txt) { snip = txt; break; }
      }
      if (snip) rec.l = snip.length > 88 ? '…' + snip.slice(-87) : snip;
    }
    const sysH = readAndCacheSysHash(cid);
    if (sysH) rec.h = sysH;
    st.items.sort((a, b) => (b.at || 0) - (a.at || 0) || (b.seen || 0) - (a.seen || 0));
    if (st.items.length > 300) st.items.length = 300;
    saveGmailChatsStore();
    if (typeof _charLinkUiRefresh === 'function') _charLinkUiRefresh();
  }

  function scanNavGmailSessions() {
    if (!CFG.gmailLogAuto || !getGmailChatsStore().on) return;
    const u = detectGmailAccountIdx();
    const key = u + '|' + location.pathname;
    if (_gmailLastScanKey === key) return;
    _gmailLastScanKey = key;
    const st = getGmailChatsStore(true);
    const em = detectGmailEmail();
    const pre = location.pathname.replace(/\/prompts\/.*$/, '').replace(/\/+$/, '');
    const links = document.querySelectorAll('nav a[href*="/prompts/"]');
    let changed = false, lim = 0;
    for (let i = 0; i < links.length && lim < 40; i++) {
      const a = links[i];
      if (a.closest('[data-pico]')) continue;
      lim++;
      const m = /\/prompts\/([\w-]{10,})/.exec(a.getAttribute('href') || '');
      if (!m || m[1].toLowerCase() === 'new_chat') continue;
      const cid = m[1];
      const nm = ((a.querySelector('.nav-item-main-text') || a).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const ex = st.items.find(y => y.id === cid && (em && y.e ? y.e === em : y.u === u));
      if (ex) {
        if (!ex.at && !ex.r && nm && ex.n !== nm) { ex.n = nm; changed = true; }
      } else {
        const basePre = (/^\/app(\/|$)/.test(pre) || /\/u\/\d+/.test(pre)) ? pre : ('/app' + (u !== '0' ? '/u/' + u : ''));
        st.items.push({ id: cid, n: nm, u, e: em, p: basePre + '/prompts/' + cid, at: 0, seen: Date.now(), t: 0, l: '', h: '', r: 0 });
        changed = true;
      }
    }
    if (changed) {
      if (st.items.length > 300) st.items.length = 300;
      saveGmailChatsStore();
    }
  }

  function getGroupedGmailChats() {
    const items = getGmailChatsStore().items;
    const parent = new Map();
    const find = i => { while (parent.get(i) !== i) i = parent.get(i); return i; };
    const keyIdx = new Map();
    items.forEach((m, i) => {
      parent.set(i, i);
      const keys = ['i:' + m.id, m.h ? 'h:' + m.h : '', normCharGroupKey(m.n) ? 'n:' + normCharGroupKey(m.n) : ''];
      for (const k of keys) {
        if (!k) continue;
        if (keyIdx.has(k)) parent.set(find(i), find(keyIdx.get(k)));
        else keyIdx.set(k, i);
      }
    });
    const buckets = new Map();
    items.forEach((m, i) => {
      const r = find(i);
      if (!buckets.has(r)) buckets.set(r, []);
      buckets.get(r).push(m);
    });
    const groups = [];
    for (const arr of buckets.values()) {
      arr.sort((a, b) => (b.at || 0) - (a.at || 0) || (b.seen || 0) - (a.seen || 0));
      groups.push({
        items: arr,
        top: arr[0].at || 0,
        seen: arr[0].seen || 0,
        txt: arr.map(m => (m.n || '') + ' ' + gmailAccLabel(m)).join(' ').toLowerCase()
      });
    }
    return groups.sort((a, b) => b.top - a.top || b.seen - a.seen);
  }

  let _charLkSubTab = 'chat', _charLkAccF = '', _charLkSrcF = '';
  function renderCharLinkPanel(targetWrap, compact = false) {
    targetWrap.replaceChildren();
    const tabsBar = h('div', { className: 'grim-lk-tabs' });
    const searchInp = h('input', { className: 'grim-kao-search', type: 'search', placeholder: 'Tìm nhân vật, Gmail hoặc nguồn...' });
    const saveCurBtn = h('button', {
      className: 'grim-btn on', type: 'button', style: 'padding:4px 8px;font-size:10px;flex:none;white-space:nowrap;',
      textContent: '+ Lưu trang',
      on: {
        click: () => {
          let id = '';
          try { id = extractAiStudioLinkId(new URL(location.href)); } catch (e) {}
          if (!id) { showToast('Trang hiện tại không phải phiên chat hay web AI Studio.'); return; }
          _charLkSubTab = 'link';
          const cleanUrl = location.origin + location.pathname + (id.slice(0, 4) === 'app:' ? location.search : '');
          addCharLinkEntry({ id, url: cleanUrl, n: readLivePromptTitle(), s: 'Tự lưu' }, true);
          draw();
        }
      }
    });
    const chipsBar = h('div', { className: 'grim-lk-chips' });
    const listBox = h('div', { className: 'grim-lk-list', style: compact ? 'max-height:24vh!important;' : 'max-height:46vh!important;' });
    const setDet = h('details', { style: 'margin-top:4px;font-size:10px;' });

    const draw = () => {
      const gm = getGmailChatsStore(true);
      const lk = getCharLinksStore(true);
      const groups = getGroupedGmailChats();
      if (_charLkSubTab !== 'chat' && _charLkSubTab !== 'link') _charLkSubTab = groups.length ? 'chat' : 'link';

      tabsBar.replaceChildren(
        h('button', { className: 'grim-lk-tab' + (_charLkSubTab === 'chat' ? ' is-on' : ''), type: 'button', textContent: `💬 Chat Gmail (${groups.length})`, on: { click: () => { _charLkSubTab = 'chat'; draw(); } } }),
        h('button', { className: 'grim-lk-tab' + (_charLkSubTab === 'link' ? ' is-on' : ''), type: 'button', textContent: `🔗 Link lưu (${lk.items.length})`, on: { click: () => { _charLkSubTab = 'link'; draw(); } } })
      );
      const q = (searchInp.value || '').trim().toLowerCase();

      const accMap = new Map();
      gm.items.forEach(m => { const ak = gmailAccKey(m); if (!accMap.has(ak)) accMap.set(ak, gmailAccLabel(m)); });
      setDet.replaceChildren(
        h('summary', { style: 'cursor:pointer;font-weight:800;opacity:0.8;' }, '⚙ Tự ghi & đặt tên Gmail'),
        h('div', { style: 'display:flex;gap:5px;margin:5px 0;flex-wrap:wrap;' },
          h('button', { className: 'grim-btn' + (CFG.gmailLogAuto ? ' on' : ''), type: 'button', style: 'padding:2px 7px;font-size:9.5px;flex:1;', textContent: CFG.gmailLogAuto ? 'Ghi Gmail: BẬT' : 'Ghi Gmail: TẮT', on: { click: () => { CFG.gmailLogAuto = !CFG.gmailLogAuto; saveCfg(); draw(); } } }),
          h('button', { className: 'grim-btn' + (CFG.charLinkAuto ? ' on' : ''), type: 'button', style: 'padding:2px 7px;font-size:9.5px;flex:1;', textContent: CFG.charLinkAuto ? 'Bắt Link: BẬT' : 'Bắt Link: TẮT', on: { click: () => { CFG.charLinkAuto = !CFG.charLinkAuto; saveCfg(); draw(); } } })
        ),
        accMap.size ? h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;' },
          ...[...accMap.entries()].map(([ak, lbl]) => h('button', {
            className: 'grim-lk-chip', type: 'button', title: 'Đặt tên gợi nhớ cho Gmail này', textContent: lbl + ' ✎',
            on: {
              click: () => {
                const nv = prompt('Đặt tên gợi nhớ cho ' + lbl + ' (để trống để về mặc định):', gm.acc[ak] || '');
                if (nv === null) return;
                if (nv.trim()) gm.acc[ak] = nv.trim().slice(0, 40);
                else delete gm.acc[ak];
                saveGmailChatsStore();
                draw();
              }
            }
          }))
        ) : null
      );

      if (_charLkSubTab === 'chat') {
        if (!accMap.has(_charLkAccF)) _charLkAccF = '';
        chipsBar.replaceChildren(...(accMap.size > 1 ? [
          h('button', { className: 'grim-lk-chip' + (!_charLkAccF ? ' is-on' : ''), type: 'button', textContent: 'Tất cả', on: { click: () => { _charLkAccF = ''; draw(); } } }),
          ...[...accMap.entries()].map(([ak, lbl]) => h('button', { className: 'grim-lk-chip' + (_charLkAccF === ak ? ' is-on' : ''), type: 'button', textContent: lbl, on: { click: () => { _charLkAccF = _charLkAccF === ak ? '' : ak; draw(); } } }))
        ] : []));
        const filtered = groups.map(g => _charLkAccF ? Object.assign({}, g, { items: g.items.filter(m => gmailAccKey(m) === _charLkAccF) }) : g)
          .filter(g => g.items.length && (!q || g.txt.includes(q)));
        if (!filtered.length) {
          listBox.replaceChildren(h('div', { style: 'font-size:10.5px;opacity:0.76;text-align:center;padding:12px 6px;line-height:1.45;' },
            q || _charLkAccF ? 'Không tìm thấy phiên phù hợp.' : 'Chưa có phiên nào. Mở hoặc chat ở từng Gmail 1 lần là Grimoire tự gom nhóm theo nhân vật & Gmail tại đây!'));
          return;
        }
        listBox.replaceChildren(...filtered.slice(0, 60).map(g => {
          const top = g.items[0];
          const more = g.items.slice(1);
          const subBox = more.length ? h('div', { style: 'display:none;flex-direction:column;gap:3px;margin-top:4px;padding-top:4px;border-top:1px dashed currentColor;opacity:0.9;' },
            ...more.map(y => h('div', { className: 'grim-lk-row' },
              h('button', {
                className: 'grim-lk-main', type: 'button',
                on: { click: () => { if (location.pathname === y.p) showToast('Đang mở phiên này rồi.'); else location.href = location.origin + y.p; } }
              },
                h('span', { className: 'grim-lk-ttl', style: 'font-size:10.5px;' }, y.n || 'Phiên chưa rõ tên'),
                h('span', { className: 'grim-lk-meta' }, h('span', { className: 'grim-lk-pill' }, gmailAccLabel(y)), h('span', {}, formatRelTimeVi(y.at)), y.t ? h('span', {}, y.t + ' lượt') : null)
              ),
              h('button', {
                className: 'grim-btn', type: 'button', style: 'padding:1px 5px;font-size:9.5px;', textContent: '×',
                on: { click: () => { const j = gm.items.findIndex(z => z.id === y.id && gmailAccKey(z) === gmailAccKey(y)); if (j >= 0) gm.items.splice(j, 1); saveGmailChatsStore(); draw(); } }
              })
            ))
          ) : null;
          const togBtn = more.length ? h('button', {
            className: 'grim-btn', type: 'button', style: 'padding:2px 6px;font-size:9.5px;margin-top:2px;align-self:flex-start;',
            textContent: `Xem ${more.length} phiên cũ hơn ▾`,
            on: { click: e => { const show = subBox.style.display === 'none'; subBox.style.display = show ? 'flex' : 'none'; e.currentTarget.textContent = show ? 'Ẩn bớt ▴' : `Xem ${more.length} phiên cũ hơn ▾`; } }
          }) : null;
          return h('div', { className: 'grim-lk-card' },
            h('div', { className: 'grim-lk-row' },
              h('button', {
                className: 'grim-lk-main', type: 'button',
                on: { click: () => { if (location.pathname === top.p) showToast('Đang mở phiên này rồi.'); else location.href = location.origin + top.p; } }
              },
                h('span', { className: 'grim-lk-ttl' }, top.n || 'Phiên chưa rõ tên'),
                h('span', { className: 'grim-lk-meta' },
                  h('span', { className: 'grim-lk-pill' }, gmailAccLabel(top)),
                  h('span', {}, formatRelTimeVi(top.at)),
                  top.t ? h('span', {}, top.t + ' lượt') : null,
                  more.length ? h('span', {}, (more.length + 1) + ' phiên') : null
                ),
                top.l ? h('span', { className: 'grim-lk-snip' }, top.l) : null
              ),
              h('div', { className: 'grim-lk-acts' },
                h('button', {
                  className: 'grim-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Đổi tên', textContent: '✎',
                  on: {
                    click: () => {
                      const nv = prompt('Đặt tên cho phiên này:', top.n || '');
                      if (nv && nv.trim()) { top.n = nv.trim().slice(0, 80); top.r = 1; saveGmailChatsStore(); draw(); }
                    }
                  }
                }),
                h('button', {
                  className: 'grim-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Bỏ nhóm khỏi sổ', textContent: '×',
                  on: {
                    click: () => {
                      g.items.forEach(y => {
                        const j = gm.items.findIndex(z => z.id === y.id && gmailAccKey(z) === gmailAccKey(y));
                        if (j >= 0) gm.items.splice(j, 1);
                      });
                      saveGmailChatsStore(); draw();
                    }
                  }
                })
              )
            ),
            togBtn,
            subBox
          );
        }));
      } else {
        const srcs = [...new Set(lk.items.map(m => m.s))];
        if (!srcs.includes(_charLkSrcF)) _charLkSrcF = '';
        chipsBar.replaceChildren(...(srcs.length > 1 ? [
          h('button', { className: 'grim-lk-chip' + (!_charLkSrcF ? ' is-on' : ''), type: 'button', textContent: 'Tất cả', on: { click: () => { _charLkSrcF = ''; draw(); } } }),
          ...srcs.map(s => h('button', { className: 'grim-lk-chip' + (_charLkSrcF === s ? ' is-on' : ''), type: 'button', textContent: s, on: { click: () => { _charLkSrcF = _charLkSrcF === s ? '' : s; draw(); } } }))
        ] : []));
        const filtered = lk.items.filter(m => (!_charLkSrcF || m.s === _charLkSrcF) && (!q || ((m.n || '') + ' ' + m.s).toLowerCase().includes(q)));
        if (!filtered.length) {
          listBox.replaceChildren(h('div', { style: 'font-size:10.5px;opacity:0.76;text-align:center;padding:12px 6px;line-height:1.45;' },
            q || _charLkSrcF ? 'Không có link nào khớp.' : 'Chưa có link char nào. Mở link từ Facebook/Discord/Drive trên trình duyệt này hoặc bấm “+ Lưu trang” để cất lại!'));
          return;
        }
        listBox.replaceChildren(...filtered.slice(0, 100).map(m => h('div', { className: 'grim-lk-card' },
          h('div', { className: 'grim-lk-row' },
            h('button', {
              className: 'grim-lk-main', type: 'button',
              on: { click: () => { window.open(m.url, '_blank', 'noopener') || (location.href = m.url); } }
            },
              h('span', { className: 'grim-lk-ttl' }, (m.k === 'app' ? '🌐 ' : '🔗 ') + (m.n || 'Nhân vật chưa rõ tên')),
              h('span', { className: 'grim-lk-meta' }, h('span', { className: 'grim-lk-pill' }, m.s), h('span', {}, formatRelTimeVi(m.at)))
            ),
            h('div', { className: 'grim-lk-acts' },
              h('button', { className: 'grim-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Copy link', textContent: '📋', on: { click: () => copyTextSafe(m.url, '✓ Đã copy link!') } }),
              h('button', {
                className: 'grim-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Đổi tên', textContent: '✎',
                on: { click: () => { const nv = prompt('Đổi tên link:', m.n || ''); if (nv && nv.trim()) { m.n = nv.trim().slice(0, 80); m.r = 1; saveCharLinksStore(); draw(); } } }
              }),
              h('button', {
                className: 'grim-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Xoá link', textContent: '×',
                on: { click: () => { const j = lk.items.findIndex(z => z.id === m.id); if (j >= 0) lk.items.splice(j, 1); saveCharLinksStore(); draw(); } }
              })
            )
          )
        )));
      }
    };

    searchInp.addEventListener('input', draw);
    _charLinkUiRefresh = () => { if (listBox.isConnected) draw(); };
    targetWrap.append(
      tabsBar,
      h('div', { style: 'display:flex;gap:5px;align-items:center;margin-bottom:5px;' }, searchInp, saveCurBtn),
      chipsBar,
      listBox,
      setDet
    );
    draw();
  }

  function openCharLinksModal() {
    const old = document.getElementById('grim-charlinks-modal');
    if (old) old.remove();
    const wrap = h('div', { style: 'display:flex;flex-direction:column;gap:4px;' });
    const box = h('div', { id: 'grim-charlinks-modal', className: 'grim-submodal-backdrop open', 'data-pico': '1' },
      h('div', { className: 'grim-book-shell', style: 'width:min(480px,95vw);' },
        h('div', { className: 'grim-book-cover' },
          h('div', { className: 'grim-book-page' },
            h('div', { className: 'grim-page-head' },
              h('span', {}, '🔗 Kho Link Char & Sổ Chat Gmail'),
              h('button', { className: 'grim-close-x', type: 'button', textContent: '×', on: { click: () => box.remove() } })
            ),
            h('div', { className: 'grim-page-body' }, wrap),
            h('div', { className: 'grim-page-foot' },
              h('button', { className: 'grim-save-btn', type: 'button', textContent: 'Đóng', on: { click: () => box.remove() } })
            )
          )
        )
      )
    );
    box.addEventListener('pointerdown', e => { if (e.target === box) box.remove(); });
    document.body.append(box);
    renderCharLinkPanel(wrap, false);
  }


  // --- 16B.4. Tìm kiếm trong hội thoại (Không dấu tiếng Việt, Ctrl+Shift+F) ---
  let searchBarEl = null, searchPrevScroll = null;
  function openChatSearchBar() {
    if (GRIM_PAUSED) return;
    if (!searchBarEl) {
      let roleFilter = 'all'; // 'all' | 'user' | 'ai'
      const inp = h('input', {
        className: 'grim-input', type: 'search', placeholder: 'Tìm trong chat (không cần dấu)…', 'aria-label': 'Tìm kiếm trong cuộc trò chuyện'
      });
      const statSpan = h('span', { style: 'font-size:10.5px;opacity:0.8;white-space:nowrap;' }, 'DOM hiện có');
      const listBox = h('div', { className: 'grim-search-list' });
      const roleBtns = {};
      const mkRole = (k, lbl) => {
        const b = h('button', {
          className: 'grim-btn' + (roleFilter === k ? ' on' : ''), type: 'button', style: 'padding:3px 7px;font-size:10px;',
          textContent: lbl,
          on: { click: () => { roleFilter = k; Object.entries(roleBtns).forEach(([id, el]) => el.classList.toggle('on', id === k)); runSearch(); } }
        });
        roleBtns[k] = b; return b;
      };
      const runSearch = () => {
        listBox.replaceChildren();
        const q = normViKey(inp.value);
        const turns = Array.from(document.querySelectorAll('ms-chat-turn')).filter(t => !t.classList.contains('pico-thought-only'));
        if (!q) {
          statSpan.textContent = `Quét ${turns.length} lượt đã tải`;
          return;
        }
        const hits = [];
        const names = getCurrentNames();
        turns.forEach((t, idx) => {
          const isU = t.classList.contains('pico-user') || !!t.querySelector('.chat-turn-container.user, [data-turn-role="User"]');
          if (roleFilter === 'user' && !isU) return;
          if (roleFilter === 'ai' && isU) return;
          const nodes = Array.from(t.querySelectorAll('ms-text-chunk, ms-cmark-node')).filter(n => !n.closest(THOUGHT_ALL_SEL) && !n.closest('[data-pico]'));
          const raw = nodes.map(n => n.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
          if (!raw) return;
          // Ánh xạ vị trí chuẩn hóa -> vị trí thật trong chuỗi gốc để trích đoạn không bị lệch dấu/khoảng trắng
          let nRaw = '';
          const idxMap = [];
          for (let ci = 0; ci < raw.length; ci++) {
            const piece = raw[ci].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9\s]/g, '');
            for (let pi = 0; pi < piece.length; pi++) {
              nRaw += piece[pi];
              idxMap.push(ci);
            }
          }
          const pos = nRaw.indexOf(q);
          if (pos >= 0) {
            const origStart = idxMap[pos] ?? 0;
            const origEnd = (idxMap[Math.min(idxMap.length - 1, pos + q.length - 1)] ?? origStart) + 1;
            const snipStart = Math.max(0, origStart - 30);
            const snipEnd = Math.min(raw.length, Math.max(snipStart + 115, origEnd + 55));
            const snip = (snipStart > 0 ? '…' : '') + raw.slice(snipStart, snipEnd) + (snipEnd < raw.length ? '…' : '');
            hits.push({ turn: t, idx, isU, role: isU ? names.u : names.a, snip });
          }
        });
        statSpan.textContent = `${hits.length} kết quả / ${turns.length} lượt đã tải`;
        if (!hits.length) {
          listBox.append(h('div', { style: 'font-size:11px;opacity:0.75;text-align:center;padding:8px;' }, 'Không tìm thấy trong các lượt đã tải trong DOM.'));
          return;
        }
        hits.slice(0, 60).forEach(hit => {
          listBox.append(h('button', {
            type: 'button', className: 'grim-search-hit',
            on: {
              click: () => {
                if (hit.turn.classList.contains('grim-collapsed')) { antiLagExtra = 99999; applyAntiLag(); }
                const sc = getScrollParent(hit.turn);
                scrollToTurnEl(hit.turn, sc);
                document.querySelectorAll('ms-chat-turn.grim-find-flash').forEach(x => x.classList.remove('grim-find-flash'));
                hit.turn.classList.add('grim-find-flash');
                setTimeout(() => hit.turn.classList.remove('grim-find-flash'), 2200);
              }
            }
          }, h('b', {}, `#${hit.idx + 1} · ${hit.role}`), hit.snip));
        });
      };
      inp.addEventListener('input', runSearch);
      const closeSearch = (restorePos = false) => {
        searchBarEl.classList.remove('is-open');
        if (restorePos && searchPrevScroll) {
          const { sc, y } = searchPrevScroll;
          if (sc === document.documentElement || sc === document.body) window.scrollTo({ top: y, behavior: 'smooth' });
          else if (sc && sc.isConnected) sc.scrollTo({ top: y, behavior: 'smooth' });
        }
      };
      searchBarEl = h('div', { id: 'grim-search-bar', 'data-pico': '1', role: 'search' },
        h('div', { style: 'display:flex;gap:5px;align-items:center;' },
          inp,
          h('button', { className: 'grim-btn', type: 'button', style: 'padding:4px 8px;font-size:10px;flex:none;', title: 'Quay lại vị trí trước khi tìm', textContent: '↩️', on: { click: () => closeSearch(true) } }),
          h('button', { className: 'grim-close-x', type: 'button', textContent: '✕', on: { click: () => closeSearch(false) } })
        ),
        h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;' },
          h('div', { style: 'display:flex;gap:4px;' }, mkRole('all', 'Tất cả'), mkRole('ai', 'AI'), mkRole('user', 'User')),
          statSpan
        ),
        h('div', { style: 'font-size:9.5px;opacity:0.68;' }, 'Chỉ tìm trong nội dung hội thoại đã được tải trong DOM hiện tại.'),
        listBox
      );
      searchBarEl._focusInp = () => { inp.focus(); inp.select(); runSearch(); };
      document.body.append(searchBarEl);
    }
    const turns = getNavigableTurns();
    const sc = getScrollParent(turns[0] || null);
    searchPrevScroll = { sc, y: (sc === document.documentElement || sc === document.body) ? window.scrollY : (sc ? sc.scrollTop : 0) };
    searchBarEl.classList.add('is-open');
    setTimeout(() => searchBarEl._focusInp && searchBarEl._focusInp(), 30);
  }


  // --- Thanh tiến độ đọc 2px & Thống kê từ/phút đọc ---
  let _lastReadStatsText = '';
  let _readStatTm = 0;
  function trackReadingProgress() {
    if (GRIM_PAUSED) return;
    const turns = getNavigableTurns();
    if (!turns.length) return;
    const sc = getScrollParent(turns[0]);
    const isDoc = (sc === document.documentElement || sc === document.body);
    const maxS = isDoc ? Math.max(1, document.documentElement.scrollHeight - window.innerHeight) : Math.max(1, sc.scrollHeight - sc.clientHeight);
    const curS = isDoc ? window.scrollY : sc.scrollTop;
    const pct = clamp(Math.round((curS / maxS) * 100), 0, 100);
    let prog = document.getElementById('grim-read-prog');
    if (!prog && document.body) {
      prog = h('div', { id: 'grim-read-prog', 'data-pico': '1', 'aria-hidden': 'true' }, h('i', {}));
      document.body.append(prog);
    }
    if (prog && prog.firstElementChild) prog.firstElementChild.style.width = pct + '%';
    clearTimeout(_readStatTm);
    _readStatTm = setTimeout(updateReadingStatsUI, 900);
  }
  function computeReadingStats() {
    const all = Array.from(document.querySelectorAll('ms-chat-turn')).filter(t => !t.classList.contains('pico-thought-only') && !t.classList.contains('grim-is-thought'));
    let words = 0;
    for (let i = 0; i < all.length; i++) {
      const nodes = all[i].querySelectorAll('ms-text-chunk, ms-cmark-node');
      for (let j = 0; j < nodes.length; j++) {
        if (nodes[j].closest(THOUGHT_ALL_SEL) || nodes[j].closest('[data-pico]')) continue;
        const t = (nodes[j].textContent || '').trim();
        if (t) words += t.split(/\s+/).length;
      }
    }
    const mins = Math.max(1, Math.round(words / 250));
    return { words, mins, turns: all.length };
  }
  function updateReadingStatsUI() {
    if (!CFG.readingStats) {
      const z = document.getElementById('grim-zen-stat');
      if (z) z.style.display = 'none';
      return;
    }
    const st = computeReadingStats();
    _lastReadStatsText = `${st.words.toLocaleString('vi-VN')} từ · ~${st.mins} phút`;
    const z = document.getElementById('grim-zen-stat');
    if (z) { z.style.display = ''; z.textContent = _lastReadStatsText; }
    const hf = document.getElementById('grim-hub-stat');
    if (hf) hf.textContent = _lastReadStatsText;
  }

  // ==================== 16C. ĐỔI SKIN TỨC THÌ (4 TRONG 1) ====================
  registerSkin({
    id: 'grimoire',
    label: '📖 Grimoire',
    brand: '📖 Grimoire Hub',
    title: 'Grimoire (Sổ Tay Đọc Truyện)',
    hasFramedTurns: false,
    hasVnCastPrompt: true,
    runText: () => '✦ Gửi',
    getPromptPlaceholder: P => (P.th && P.th.ph) || 'Viết tiếp trang truyện của bạn tại đây... ✦',
    onSwitchIn: () => {
      const th = THEMES.find(t => t.id === CFG.theme) || THEMES[0];
      if (th.defFont) CFG.bodyFont = th.defFont;
      if (th.defHead) CFG.headFont = th.defHead;
      if (th.defCode) CFG.codeFont = th.defCode;
      CFG.soundType = 'typewriter';
      if (CFG.fxEnabled) CFG.fxList = [getGrimDefFx(CFG.theme)];
    },
    getActiveThemeName: () => CFG.theme,
    getBookVars: P => ({
      bookPage: P.dark ? '#171526' : '#FCF7EC',
      bookLine: P.dark ? rgba(P.pri, 0.38) : rgba('#8C6A4A', 0.35)
    }),
    computePalette: computeGrimPalette,
    getSVGs: getPixelSVGs,
    buildCSS: buildGrimMasterCSS,
    styleCodeBlock: blk => {
      blk.style.setProperty('border', '1.5px solid var(--grim-md-bd)', 'important');
      blk.style.setProperty('border-radius', '12px', 'important');
      blk.style.setProperty('box-shadow', '0 4px 18px rgba(0, 0, 0, 0.28)', 'important');
    },
    stylePromptBox: (box, P, vnBoxBg, blurVal) => {
      box.querySelectorAll(':scope > .cat-prompt-ear').forEach(el => el.remove());
      box.style.setProperty('background', vnBoxBg, 'important');
      box.style.setProperty('background-color', vnBoxBg, 'important');
      box.style.setProperty('backdrop-filter', blurVal, 'important');
      box.style.setProperty('-webkit-backdrop-filter', blurVal, 'important');
    }
  });

  registerSkin({
    id: 'cat',
    label: '🐱 Cat Studio',
    brand: '🐱 CAT THEME STUDIO',
    title: 'Cat Theme Studio (9 Khung Cute/3D)',
    hasFramedTurns: true,
    hasVnCastPrompt: false,
    runText: P => (P.th && P.th.runText) || '★ Gửi',
    getPromptPlaceholder: P => (P.th && P.th.ph) || 'Viết tin nhắn dễ thương của bạn... ✦',
    onSwitchIn: () => {
      const th = CAT_THEMES[CFG.cat.theme] || CAT_THEMES.y2k;
      if (th.defFont) CFG.bodyFont = th.defFont;
      if (th.defHead) CFG.headFont = th.defHead;
      if (th.defCodeFont) CFG.codeFont = th.defCodeFont;
      CFG.soundType = 'chime';
      if (CFG.fxEnabled) CFG.fxList = [getCatDefFx(CFG.cat.theme)];
    },
    getActiveThemeName: () => CFG.cat.theme,
    getBookVars: P => ({
      bookPage: P.dark ? 'rgba(15,23,42,0.82)' : '#FFFFFF',
      bookLine: rgba(P.dark ? '#A5B4FC' : '#818CF8', 0.55)
    }),
    computePalette: computeCatPalette,
    getSVGs: getCatPixelSVGs,
    buildCSS: buildCatMasterCSS,
    showIntro: showCatLoadingIntro,
    drawPiP: drawCatPiPFrame,
    syncTurnNoBadge: (t, badge, num) => {
      const label = '#' + (num < 10 ? '0' + num : num);
      if (!badge) {
        badge = h('div', { className: 'grim-turn-no', 'data-pico': '1', 'data-skin': 'cat', 'aria-hidden': 'true' },
          h('div', { className: 'grim-turn-no-in' },
            h('span', { className: 'grim-turn-no-ic' }, makeCatTurnNoSvg()),
            h('span', { className: 'grim-turn-no-txt' }, label)
          )
        );
        t.append(badge);
      } else {
        const sp = badge.querySelector('.grim-turn-no-txt');
        if (sp && sp.textContent !== label) sp.textContent = label;
      }
    },
    styleCodeBlock: blk => {
      blk.style.setProperty('border', CFG.cat.bordered ? '1.6px solid var(--grim-md-bd)' : 'none', 'important');
      blk.style.setProperty('border-radius', CFG.cat.artStyle === 'pixel' ? '4px' : '14px', 'important');
      blk.style.setProperty('box-shadow', CFG.cat.shadowed ? '0 4px 16px rgba(0, 0, 0, 0.28)' : 'none', 'important');
    },
    stylePromptBox: box => {
      box.style.removeProperty('background');
      box.style.removeProperty('background-color');
      box.style.removeProperty('background-image');
      box.style.removeProperty('backdrop-filter');
      box.style.removeProperty('-webkit-backdrop-filter');
      if (!box.querySelector(':scope > .cat-prompt-ear-l')) {
        box.append(h('span', { className: 'cat-prompt-ear cat-prompt-ear-l', 'data-pico': '1', 'aria-hidden': 'true' }));
      }
      if (!box.querySelector(':scope > .cat-prompt-ear-r')) {
        box.append(h('span', { className: 'cat-prompt-ear cat-prompt-ear-r', 'data-pico': '1', 'aria-hidden': 'true' }));
      }
    },
    getTurnAvatarOn: () => !!CFG.cat.showTurnAvatar,
    toggleTurnAvatar: () => { CFG.cat.showTurnAvatar = !CFG.cat.showTurnAvatar; }
  });

  registerSkin({
    id: 'y2k',
    label: '🖥️ Y2K Old Tech',
    brand: '🖥️ Y2K_OLD_TECH.EXE',
    title: 'Y2K Old Tech (OS/Winamp/CRT)',
    hasFramedTurns: true,
    hasVnCastPrompt: false,
    runText: () => '▸ Gửi',
    getPromptPlaceholder: () => Y2K_FRAME_PLACEHOLDERS[CFG.y2k.frameMode] || 'Nhập lệnh vào cửa sổ CHAT.EXE... 🖥️',
    onSwitchIn: () => {
      const th = Y2K_THEMES.find(t => t.id === CFG.y2k.theme) || Y2K_THEMES[0];
      if (th.defFont) CFG.bodyFont = th.defFont;
      if (th.defHead) CFG.headFont = th.defHead;
      if (th.defCode) CFG.codeFont = th.defCode;
      CFG.soundType = 'pixel';
      if (CFG.fxEnabled) CFG.fxList = [getY2kDefFx(CFG.y2k.theme)];
    },
    getActiveThemeName: () => CFG.y2k.theme,
    getBookVars: P => ({
      bookPage: P.bgCard,
      bookLine: rgba(P.border, 0.55)
    }),
    computePalette: computeY2kPalette,
    getSVGs: getY2kPixelSVGs,
    buildCSS: buildY2kMasterCSS,
    showIntro: showY2kLoadingIntro,
    drawPiP: drawY2kPiPFrame,
    syncTurnNoBadge: (t, badge, num) => {
      const label = 'No.' + (num < 10 ? '0' + num : num);
      if (!badge) {
        badge = h('div', { className: 'grim-turn-no', 'data-pico': '1', 'data-skin': 'y2k', 'aria-hidden': 'true' },
          h('span', { className: 'grim-turn-no-ic' }, makeY2kTurnNoSvg(), h('span', {}, 'MSG')),
          h('span', { className: 'grim-turn-no-box grim-turn-no-txt' }, label)
        );
        t.append(badge);
      } else {
        const sp = badge.querySelector('.grim-turn-no-txt');
        if (sp && sp.textContent !== label) sp.textContent = label;
      }
    },
    styleCodeBlock: blk => {
      blk.style.setProperty('border', CFG.y2k.bordered ? '2px solid var(--grim-md-bd)' : 'none', 'important');
      blk.style.setProperty('border-radius', CFG.y2k.rounded ? '10px' : '2px', 'important');
      blk.style.setProperty('box-shadow', CFG.y2k.shadowed ? '3px 3px 0px rgba(0, 0, 0, 0.35)' : 'none', 'important');
    },
    stylePromptBox: box => {
      box.querySelectorAll(':scope > .cat-prompt-ear').forEach(el => el.remove());
      box.style.removeProperty('background');
      box.style.removeProperty('background-color');
      box.style.removeProperty('background-image');
      box.style.removeProperty('backdrop-filter');
      box.style.removeProperty('-webkit-backdrop-filter');
    },
    getTurnAvatarOn: () => !!CFG.y2k.showTurnAvatar,
    toggleTurnAvatar: () => { CFG.y2k.showTurnAvatar = !CFG.y2k.showTurnAvatar; }
  });


  registerSkin({
    id: 'dreamcore',
    label: '👁️ Dreamcore',
    brand: '👁️ DREAMCORE // 333',
    title: 'Dreamcore (Tận Thế · Thí Nghiệm · Thiên Thần)',
    hasFramedTurns: true,
    hasVnCastPrompt: false,
    runText: P => (P.br && P.br.runText) || '☢️ SOS',
    getPromptPlaceholder: P => (P.br && P.br.ph) || '🆘 Phát tín hiệu kêu cứu... Có ai nghe thấy không?',
    getActiveThemeName: () => CFG.dreamcore.branch,
    getBookVars: P => ({ bookPage: P.bgCard, bookLine: rgba(P.border, 0.58) }),
    computePalette: computeDreamcorePalette,
    getSVGs: getDreamcoreSVGs,
    buildCSS: buildDreamcoreMasterCSS,
    showIntro: showDreamcoreLoadingIntro,
    drawPiP: drawDreamcorePiPFrame,
    onSwitchIn: () => { applyDreamcoreBranchFonts(CFG.dreamcore.branch); CFG.soundType = 'dreamcore'; if (CFG.fxEnabled) CFG.fxList = [getDreamcoreDefFx(CFG.dreamcore.branch)]; },
    onTurnBadgePass: (t, st) => {
      const br = DREAMCORE_BRANCHES[CFG.dreamcore.branch] || DREAMCORE_BRANCHES.lab;
      if (st.isTh) {
        t.removeAttribute('data-anom-head');
        t.removeAttribute('data-anom-tag');
        return;
      }
      const vList = st.isUser ? br.userVariants : br.aiVariants;
      const idx = st.isUser ? st.uNum : st.aiNum;
      const v = vList[idx % vList.length];
      if (t.getAttribute('data-anom-head') !== v.head) t.setAttribute('data-anom-head', v.head);
      if (t.getAttribute('data-anom-tag') !== v.tag) t.setAttribute('data-anom-tag', v.tag);
      const footHost = t.querySelector('.chat-turn-container') || t.querySelector('.turn-container');
      if (footHost) {
        footHost.classList.add('anom-foot-host');
        if (footHost.getAttribute('data-anom-foot') !== v.foot) footHost.setAttribute('data-anom-foot', v.foot);
      }
    },
    syncTurnNoBadge: (t, badge, num) => {
      const numStr = num < 10 ? '0' + num : String(num);
      if (!badge || !badge.querySelector(':scope > .anom-log-box')) {
        if (badge) badge.remove();
        badge = h('div', { className: 'grim-turn-no', 'data-pico': '1', 'data-skin': 'dreamcore', 'aria-hidden': 'true' },
          h('span', { className: 'anom-log-lbl' }, 'log?'),
          h('span', { className: 'anom-log-box' }, numStr)
        );
        t.append(badge);
      } else {
        const sp = badge.querySelector('.anom-log-box');
        if (sp && sp.textContent !== numStr) sp.textContent = numStr;
      }
    },
    styleCodeBlock: blk => {
      const brId = CFG.dreamcore.branch;
      blk.style.setProperty('border', brId === 'lab' ? '2px solid var(--grim-md-bd)' : '1.5px solid var(--grim-md-bd)', 'important');
      blk.style.setProperty('border-radius', brId === 'angel' ? '6px' : (brId === 'lab' ? '0px' : '2px'), 'important');
      blk.style.setProperty('box-shadow', '3px 3px 0px rgba(0, 0, 0, 0.35)', 'important');
    },
    stylePromptBox: box => {
      box.querySelectorAll(':scope > .cat-prompt-ear').forEach(el => el.remove());
      box.style.removeProperty('background');
      box.style.removeProperty('background-color');
      box.style.removeProperty('background-image');
      box.style.removeProperty('backdrop-filter');
      box.style.removeProperty('-webkit-backdrop-filter');
    },
    getTurnAvatarOn: () => !!CFG.dreamcore.showTurnAvatar,
    toggleTurnAvatar: () => { CFG.dreamcore.showTurnAvatar = !CFG.dreamcore.showTurnAvatar; },
    renderTab1: ({ P, bookPage, bookLine, makeStepperRow, renderPage }) => {
      const B = P.br || DREAMCORE_BRANCHES.lab;
      bookPage = bookPage || P.bgCard;
      bookLine = bookLine || rgba(P.border, 0.58);
      const bookPageCard = P.bgPanel || bookPage;
      const demoOuter = h('div', { className: 'grim-live-demo' });
      const demoBubble = h('div', { className: 'y2k-demo-bubble', style: 'margin-top:16px;' },
        h('div', { className: 'y2k-demo-bar' }, h('span', {}, B.short), h('span', {}, B.aiVariants[0].tag)),
        h('div', { style: 'font-size:11px;line-height:1.5;' },
          h('strong', {}, 'Chữ đậm'), ' · ',
          h('span', { className: 'pico-quote' }, '“Lời thoại”'), ' · ',
          h('em', {}, 'Nghiêng'), ' · ',
          h('code', { className: 'pico-inline-code' }, 'log? 01')
        )
      );
      demoOuter.append(
        h('div', { style: `font-family:var(--font-code);font-size:9px;font-weight:900;color:${P.muted};` }, `👁️ ${B.name}`),
        demoBubble
      );

      const branchCard = h('div', { className: 'grim-card', id: 'grim-sec-theme' },
        h('div', { className: 'grim-card-title' },
          h('span', {}, '👁️ 3 PHÂN NHÁNH DREAMCORE & SÁNG/TỐI'),
          h('button', {
            className: 'grim-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button',
            title: 'Khôi phục bộ font chuẩn của phân nhánh hiện tại', textContent: '↺ Font chuẩn',
            on: { click: () => { applyDreamcoreBranchFonts(CFG.dreamcore.branch); saveCfg(); refreshAll(); renderPage(); showToast('✓ Đã đặt lại font chuẩn cho nhánh ' + B.short); } }
          })
        ),
        h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:6px;' },
          Object.values(DREAMCORE_BRANCHES).map(br => h('button', {
            className: 'grim-btn' + (CFG.dreamcore.branch === br.id ? ' on' : ''), type: 'button', style: 'font-size:10.5px;padding:6px 4px;',
            textContent: br.short,
            on: {
              click: () => {
                saveLookSnapshot('Đổi nhánh Dreamcore');
                CFG.dreamcore.branch = br.id;
                CFG.dreamcore.customBg = '';
                CFG.dreamcore.customPri = '';
                CFG.dreamcore.customAlert = '';
                applyDreamcoreBranchFonts(br.id);
                if (CFG.fxEnabled && br.defFx) CFG.fxList = [br.defFx];
                saveCurrentModeColorOverride();
                saveCfg(); _lastBadgeSig = ''; refreshAll(); scanPage(true); renderPage();
                showToast('✓ Đã chuyển sang nhánh ' + br.short);
              }
            }
          }))
        ),
        h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:6px;' },
          [['auto', '🌗 Tự động'], ['light', CFG.dreamcore.branch === 'lab' ? '📜 Sáng (Kem)' : '☀️ Sáng'], ['dark', '🌙 Tối']].map(([m, lbl]) =>
            h('button', { className: 'grim-btn' + (CFG.mode === m ? ' on' : ''), type: 'button', textContent: lbl, on: { click: () => { switchColorMode(m); renderPage(); } } })
          )
        ),
        h('div', { style: 'font-size:10.5px;opacity:0.84;margin-bottom:6px;line-height:1.4;' }, B.sub),
        h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:6px;' },
          [['off', 'Glitch: Tắt'], ['soft', 'Glitch: Nhẹ'], ['mid', 'Glitch: Mạnh']].map(([g, lbl]) => h('button', {
            className: 'grim-btn' + (CFG.dreamcore.glitchLvl === g ? ' on' : ''), type: 'button', style: 'font-size:10px;', textContent: lbl,
            on: { click: () => { CFG.dreamcore.glitchLvl = g; saveCfg(); refreshAll(); renderPage(); } }
          }))
        ),
        h('div', { style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:5px;margin-bottom:6px;' },
          h('button', { className: 'grim-btn' + (CFG.dreamcore.asymmetric ? ' on' : ''), type: 'button', style: 'font-size:10px;', textContent: CFG.dreamcore.asymmetric ? '⚡ Bất quy tắc: BẬT' : '⬜ Bất quy tắc: TẮT', on: { click: () => { CFG.dreamcore.asymmetric = !CFG.dreamcore.asymmetric; saveCfg(); refreshAll(); renderPage(); } } }),
          h('button', { className: 'grim-btn' + (CFG.dreamcore.scanlines ? ' on' : ''), type: 'button', style: 'font-size:10px;', textContent: CFG.dreamcore.scanlines ? '📺 Scanlines: BẬT' : '📺 Scanlines: TẮT', on: { click: () => { CFG.dreamcore.scanlines = !CFG.dreamcore.scanlines; saveCfg(); refreshAll(); renderPage(); } } }),
          h('button', { className: 'grim-btn' + (CFG.dreamcore.tickerBar ? ' on' : ''), type: 'button', style: 'font-size:10px;', textContent: CFG.dreamcore.tickerBar ? '📻 Sóng đỉnh: BẬT' : '📻 Sóng đỉnh: TẮT', on: { click: () => { CFG.dreamcore.tickerBar = !CFG.dreamcore.tickerBar; saveCfg(); refreshAll(); renderPage(); } } }),
          h('button', { className: 'grim-btn' + (CFG.dreamcore.turnFooter ? ' on' : ''), type: 'button', style: 'font-size:10px;', textContent: CFG.dreamcore.turnFooter ? '📋 Chân khung: BẬT' : '📋 Chân khung: TẮT', on: { click: () => { CFG.dreamcore.turnFooter = !CFG.dreamcore.turnFooter; saveCfg(); refreshAll(); renderPage(); } } })
        ),
        demoOuter
      );

      const bgFileInp = h('input', {
        type: 'file', accept: 'image/*', style: 'display:none;',
        on: {
          change: async e => {
            if (e.target.files?.[0]) {
              try {
                saveLookSnapshot('Đổi ảnh nền');
                saveBg(await compressBgFile(e.target.files[0]));
                CFG.useCustomBg = true;
                if (CFG.dreamcore.opacity > 0.85) CFG.dreamcore.opacity = 0.74;
                saveCfg(); refreshAll(); renderPage();
              } catch (err) { showToast('Không đọc được tệp ảnh này.'); }
            }
          }
        }
      });
      const usingCustomBg = !!(CUSTOM_BG && CFG.useCustomBg !== false);
      const customBgKind = CUSTOM_BG ? (/^https?:\/\//i.test(CUSTOM_BG) ? 'ảnh từ link' : 'ảnh đã tải') : '';
      const randDreamcoreColors = () => {
        saveLookSnapshot('Random màu Dreamcore');
        const dark = isDarkActive();
        const baseH = Math.floor(Math.random() * 360);
        const priH = (baseH + 15 + Math.floor(Math.random() * 70)) % 360;
        const alertH = (priH + 125 + Math.floor(Math.random() * 95)) % 360;
        CFG.dreamcore.customBg = dark
          ? hslToHex(baseH, 22 + Math.floor(Math.random() * 26), 6 + Math.floor(Math.random() * 9))
          : hslToHex(baseH, 24 + Math.floor(Math.random() * 34), 84 + Math.floor(Math.random() * 11));
        CFG.dreamcore.customPri = dark
          ? hslToHex(priH, 68 + Math.floor(Math.random() * 24), 54 + Math.floor(Math.random() * 18))
          : hslToHex(priH, 62 + Math.floor(Math.random() * 24), 34 + Math.floor(Math.random() * 16));
        CFG.dreamcore.customAlert = dark
          ? hslToHex(alertH, 76 + Math.floor(Math.random() * 20), 56 + Math.floor(Math.random() * 14))
          : hslToHex(alertH, 72 + Math.floor(Math.random() * 20), 42 + Math.floor(Math.random() * 12));
        saveCurrentModeColorOverride();
        saveCfg(); refreshAll(); renderPage();
        showToast('🎲 Đã phối ngẫu nhiên 3 màu Dreamcore!');
      };
      const mkDcColBox = (lbl, curHex, onPick) => {
        const hexLbl = h('small', { style: 'font-family:var(--font-code);font-size:8.8px;opacity:0.8;' }, curHex);
        const inp = h('input', {
          type: 'color', value: curHex,
          style: 'width:26px;height:24px;border:1.5px solid #090D16;border-radius:4px;cursor:pointer;padding:0;flex:none;'
        });
        inp.addEventListener('input', e => {
          const v = e.target.value.toUpperCase();
          hexLbl.textContent = v;
          onPick(v);
          saveCurrentModeColorOverride(); saveCfg(); refreshAll();
        });
        return h('label', { style: `display:flex;align-items:center;gap:5px;padding:4px 6px;background:${bookPage};border:1.5px solid ${bookLine};border-radius:6px;cursor:pointer;min-width:0;` },
          inp,
          h('div', { style: 'display:flex;flex-direction:column;min-width:0;line-height:1.2;' },
            h('span', { style: 'font-size:10px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' }, lbl),
            hexLbl
          )
        );
      };
      const dcColSection = h('div', { style: `padding:7px;margin-bottom:7px;border:1.5px dashed ${bookLine};border-radius:7px;background:${bookPageCard};` },
        h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:5px;margin-bottom:6px;' },
          h('span', { style: 'font-size:10px;font-weight:900;font-family:var(--font-code);opacity:0.9;' }, '🎨 MÀU NỀN · CHÍNH · CẢNH BÁO'),
          h('div', { style: 'display:flex;gap:4px;' },
            h('button', { className: 'grim-btn on', type: 'button', style: 'padding:2px 8px;font-size:10px;', textContent: '🎲 Random', on: { click: randDreamcoreColors } }),
            h('button', { className: 'grim-btn', type: 'button', style: 'padding:2px 7px;font-size:10px;', textContent: '↺ Reset', on: { click: () => { saveLookSnapshot('Reset màu Dreamcore'); CFG.dreamcore.customBg = ''; CFG.dreamcore.customPri = ''; CFG.dreamcore.customAlert = ''; saveCurrentModeColorOverride(); saveCfg(); refreshAll(); renderPage(); } } })
          )
        ),
        h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;' },
          mkDcColBox('Màu nền', CFG.dreamcore.customBg || P.bgMain, v => { CFG.dreamcore.customBg = v; }),
          mkDcColBox('Màu chính', CFG.dreamcore.customPri || P.pri, v => { CFG.dreamcore.customPri = v; }),
          mkDcColBox('Cảnh báo', CFG.dreamcore.customAlert || P.alert, v => { CFG.dreamcore.customAlert = v; })
        )
      );

      const bgCard = h('div', { className: 'grim-card', id: 'grim-sec-bg' },
        h('div', { className: 'grim-card-title' },
          h('span', {}, '🖼️ ẢNH NỀN · MÀU NHẤN · ĐỘ ĐỤC'),
          h('span', { className: 'grim-badge', style: 'font-size:9px;padding:2px 6px;' }, usingCustomBg ? `✓ ${customBgKind}` : `✓ Nền ${B.short}`)
        ),
        CUSTOM_BG ? h('div', { style: 'margin-bottom:6px;' },
          h('button', {
            className: 'grim-btn' + (usingCustomBg ? ' on' : ''), type: 'button', style: 'width:100%;font-size:10.5px;',
            textContent: usingCustomBg ? `✓ Đang bật ${customBgKind} (bấm để dùng nền SVG nhánh)` : `↺ Bật lại ${customBgKind} đã lưu`,
            on: { click: () => { CFG.useCustomBg = !usingCustomBg; saveCfg(); refreshAll(); renderPage(); } }
          })
        ) : null,
        h('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:6px;' },
          h('button', { className: 'grim-btn on', type: 'button', textContent: '📁 Tải ảnh nền từ máy...', on: { click: () => bgFileInp.click() } }),
          h('button', { className: 'grim-btn', type: 'button', textContent: '🗑️ Xóa ảnh', on: { click: () => { saveBg(''); CFG.useCustomBg = false; saveCfg(); refreshAll(); renderPage(); showToast('Đã xóa ảnh nền đã lưu.'); } } })
        ),
        (() => {
          const bgUrlInp = h('input', {
            className: 'grim-input', placeholder: '🔗 Hoặc dán link ảnh nền (URL)...',
            value: /^https?:\/\//i.test(CUSTOM_BG) ? CUSTOM_BG : '',
            on: { keydown: e => { if (e.key === 'Enter') applyBgUrl(); } }
          });
          const applyBgUrl = () => {
            const u = normImgUrl(bgUrlInp.value);
            if (!u) { showToast('⚠️ Link ảnh không hợp lệ (cần https://...)'); return; }
            saveLookSnapshot('Đổi link nền'); saveBg(u); CFG.useCustomBg = true;
            if (CFG.dreamcore.opacity > 0.85) CFG.dreamcore.opacity = 0.74;
            saveCfg(); refreshAll(); renderPage(); showToast('✓ Đã đặt ảnh nền bằng link!');
          };
          return h('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:7px;' },
            bgUrlInp, h('button', { className: 'grim-btn on', type: 'button', textContent: '🔗 Áp dụng', on: { click: applyBgUrl } })
          );
        })(),
        dcColSection,
        makeStepperRow('💧 Độ đục khung chat:', () => Math.round(CFG.dreamcore.opacity * 100), v => { CFG.dreamcore.opacity = v / 100; saveCfg(); refreshAll(); }, 20, 100, 5, v => v + '%'),
        makeStepperRow('🌒 Làm tối nền:', () => Math.round((typeof CFG.dreamcore.bgDim === 'number' ? CFG.dreamcore.bgDim : 0.12) * 100), v => { CFG.dreamcore.bgDim = v / 100; saveCfg(); refreshAll(); }, 0, 80, 5, v => v + '%'),
        bgFileInp
      );

      return [h('div', { className: 'grim-pc-2col' }, branchCard, bgCard)];
    }
  });

  const SKIN_META = SKIN_REGISTRY;

  function cleanupSkinArtifacts() {
    _lastBadgeSig = '';
    lastChromeTs = 0;
    document.querySelectorAll('.cat-prompt-ear, .grim-turn-no, .y2k-th-del-top').forEach(el => el.remove());
    if (CFG.skin !== 'dreamcore') {
      const s = document.getElementById('anom-scanlines'); if (s) s.remove();
      const tk = document.getElementById('anom-ticker'); if (tk) tk.remove();
      document.querySelectorAll('ms-chat-turn[data-anom-head]').forEach(el => { el.removeAttribute('data-anom-head'); el.removeAttribute('data-anom-tag'); });
      document.querySelectorAll('.anom-foot-host').forEach(el => { el.classList.remove('anom-foot-host'); el.removeAttribute('data-anom-foot'); });
    }
    if (!getSkin().hasFramedTurns) {
      document.querySelectorAll('.pico-turn-av').forEach(el => el.remove());
    } else {
      document.querySelectorAll('.grim-turn-speaker, .grim-vn-cast').forEach(el => el.remove());
    }
    const brandTxt = document.querySelector('#grim-hub-menu .grim-hub-brand-txt');
    if (brandTxt) brandTxt.textContent = 'Grimoire';
  }

  function switchSkin(nextSkin, skipSnapshot = false) {
    if (!SKIN_META[nextSkin]) return;
    if (!skipSnapshot && CFG.skin !== nextSkin) saveLookSnapshot('Đổi Skin ' + nextSkin);
    CFG.skin = nextSkin;
    const nextSk = getSkin(nextSkin);
    if (nextSk && typeof nextSk.onSwitchIn === 'function') nextSk.onSwitchIn();
    saveCfg();
    cleanupSkinArtifacts();
    refreshAll();
    const P = getPalette();
    applyGlassToChrome(P);
    updateVNPromptCast();
    safeRun('promptCompact', syncPromptCompactControls);
    safeRun('launchTrig', syncLaunchTriggers);
    scanPage(true);
    setTimeout(() => safeRun('launchTrig', syncLaunchTriggers), 140);
    if (isPiPActive()) drawPiPFrame();
    updateHubTileStates();
  }
  // ==================== 17. BẢNG ĐIỀU KHIỂN DẠNG CUỐN SỔ TAY PIXEL ====================
  let styleNode = null;
  const loadedFonts = new Set();

  function loadGoogleFont(q) {
    if (!q || loadedFonts.has(q)) return;
    loadedFonts.add(q);
    const link = h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=' + q + '&display=swap' });
    (document.head || document.documentElement).append(link);
  }

  const loadedFontGroups = new Set();
  function loadFontGroup(group) {
    if (loadedFontGroups.has(group) || !FONTS[group]) return;
    loadedFontGroups.add(group);
    const qs = FONTS[group].map(f => f.q).filter(q => q && !loadedFonts.has(q));
    if (!qs.length) return;
    qs.forEach(q => loadedFonts.add(q));
    // Chia lô tối đa 10 font mỗi link để URL Google Fonts luôn ngắn gọn & tải nhanh
    for (let i = 0; i < qs.length; i += 10) {
      const batch = qs.slice(i, i + 10);
      const link = h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=' + batch.join('&family=') + '&display=swap' });
      (document.head || document.documentElement).append(link);
    }
  }
  function loadAllPreviewFonts() {
    loadFontGroup('body');
  }

  function refreshAll() {
    _cachedPal = computePalette();
    if (!document.getElementById('grim-bg-layer')) {
      document.documentElement.prepend(h('div', { id: 'grim-bg-layer', 'data-pico': '1', 'aria-hidden': 'true' }));
    }
    loadGoogleFont(getFontObj('body', CFG.bodyFont).q);
    loadGoogleFont(getFontObj('head', CFG.headFont).q);
    loadGoogleFont(getFontObj('code', CFG.codeFont).q);
    if (!styleNode) {
      styleNode = h('style', { id: 'grim-classic-vn-css' });
      (document.head || document.documentElement).append(styleNode);
    }
    applyPerfAttrs();
    syncResponsiveState();
    syncDreamcoreOverlays();
    if (!GRIM_PAUSED) styleNode.textContent = buildMasterCSS();
    safeRun('lightGuard', syncMobileLightGuard);
    if (typeof window.__grimSyncFxLoop === 'function') window.__grimSyncFxLoop();
    safeRun('promptCompact', syncPromptCompactControls);
    safeRun('launchTrig', syncLaunchTriggers);
  }

  function buildGrimoireModal() {
    let activeTab = 'tab1';
    const backdrop = h('div', { id: 'grim-modal-backdrop', 'data-pico': '1' });
    const pageTitle = h('span', {}, '📖 Trang 1 · Ảnh Nền & Bộ Màu');
    const bodyBox = h('div', { className: 'grim-page-body' });

    const tabMeta = [
      ['tabTheme', '', 'Theme', '1 · Chọn Skin 4-in-1 & Bố Cục'],
      ['tab1', '', 'Giao diện', '2 · Bảng Màu, Khung & Ảnh Nền'],
      ['tab3', '', 'Chữ & Màu', '3 · Font, Cỡ Chữ & Màu Nhấn'],
      ['tab2', '', 'Hồ sơ', '4 · Tên, Avatar & Thư Viện Hồ Sơ'],
      ['tabAudio', '', 'Âm thanh', '5 · Âm Báo & Giọng Đọc (TTS)'],
      ['tabRead', '', 'Tiện ích', '6 · Gọn Luồng, PiP, Bản Nháp & Hiệu Ứng']
    ];
    const sideBtns = {};
    const topTabsBar = h('div', { className: 'grim-top-tabs', role: 'tablist' });
    tabMeta.forEach(([key, , lbl], idx) => {
      const b = h('button', {
        className: 'grim-top-tab' + (key === activeTab ? ' active' : ''),
        'data-idx': String(idx), type: 'button', role: 'tab', title: lbl,
        on: { click: () => switchTab(key) }
      }, lbl);
      sideBtns[key] = b;
      topTabsBar.append(b);
    });
    topTabsBar.addEventListener('wheel', e => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && topTabsBar.scrollWidth > topTabsBar.clientWidth) {
        e.preventDefault();
        topTabsBar.scrollLeft += e.deltaY;
      }
    }, { passive: false });
    const topTabsWrap = h('div', { className: 'grim-top-tabs-wrap' },
      h('button', { className: 'grim-tabs-nav', type: 'button', title: 'Cuộn trái', textContent: '‹', on: { click: () => topTabsBar.scrollBy({ left: -140, behavior: 'smooth' }) } }),
      topTabsBar,
      h('button', { className: 'grim-tabs-nav', type: 'button', title: 'Cuộn phải', textContent: '›', on: { click: () => topTabsBar.scrollBy({ left: 140, behavior: 'smooth' }) } })
    );

    function switchTab(k) {
      activeTab = k;
      if (k === 'tab3') loadAllPreviewFonts();
      const found = tabMeta.find(x => x[0] === k);
      if (found) pageTitle.textContent = found[3];
      Object.entries(sideBtns).forEach(([key, b]) => b.classList.toggle('active', key === k));
      renderPage();
    }

    function makeStepperRow(label, getVal, setVal, min, max, step, fmt) {
      const badge = h('span', { className: 'grim-badge' }, fmt(getVal()));
      const slider = h('input', {
        type: 'range', min, max, step, value: getVal(),
        style: 'flex:1;min-width:0;width:100%;margin:0;accent-color:#8B7EC8;',
        on: { input: e => { setVal(parseFloat(e.target.value)); badge.textContent = fmt(getVal()); } }
      });
      const nudge = delta => {
        const next = clamp(Math.round((getVal() + delta) * 100) / 100, min, max);
        setVal(next); slider.value = next; badge.textContent = fmt(next);
      };
      return h('div', { style: 'display:flex;flex-direction:column;gap:4px;margin-bottom:8px;width:100%;box-sizing:border-box;' },
        h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;font-weight:700;' },
          h('span', { style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' }, label),
          badge
        ),
        h('div', { style: 'display:flex;align-items:center;gap:6px;width:100%;min-width:0;' },
          h('button', { className: 'grim-step-btn', type: 'button', textContent: '−', on: { click: () => nudge(-step) } }),
          slider,
          h('button', { className: 'grim-step-btn', type: 'button', textContent: '+', on: { click: () => nudge(step) } })
        )
      );
    }

    function renderPage() {
      bodyBox.replaceChildren();
      const P = computePalette();
      const { bookPage, bookLine } = getSkin().getBookVars(P);

      try {
      if (activeTab === 'tab1') {
        const curSkMeta = SKIN_META[CFG.skin] || SKIN_META.grimoire;
        const activeSkinBar = h('div', {
          style: `display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:6px 9px;border-radius:8px;background:${rgba(P.pri, P.dark ? 0.14 : 0.1)};border:1px dashed ${bookLine};font-size:11px;font-weight:700;`
        },
          h('span', {}, `Đang chỉnh: ${curSkMeta.label}`),
          h('div', { style: 'display:flex;gap:4px;' },
            h('button', {
              className: 'grim-btn on', style: 'padding:2px 8px;font-size:10px;', type: 'button',
              textContent: '🎭 Đổi Skin & Bố cục',
              on: { click: () => switchTab('tabTheme') }
            }),
            h('button', {
              className: 'grim-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button',
              title: 'Hoàn tác thay đổi giao diện gần nhất', textContent: `↩️${LOOK_UNDO_STACK.length ? ' ' + LOOK_UNDO_STACK.length : ''}`,
              on: { click: () => { if (undoLastLook()) { cleanupSkinArtifacts(); renderPage(); } } }
            })
          )
        );

        let skinBodyCards = [];
        const _curSkinObj = getSkin();
        if (_curSkinObj.renderTab1) {
          skinBodyCards = _curSkinObj.renderTab1({ P, bookPage, bookLine, activeTab, switchTab, makeStepperRow, renderPage }) || [];
        } else if (CFG.skin === 'cat') {
        const curN = getCurrentNames();
        const codeHdrLabels = {
          simple: '< > Markdown',
          y2k: '💻 CODE_VIEW.DAT ── [─][□][✕]',
          lolita: '📁 PIXEL_FILE.DAT ✦',
          dreamy: '💌 AIRMAIL STAMP ☁️',
          ocean: '🫧 AQUA_LOG.DAT',
          vampire: '☉ ── )) ☽ ● ☾ (( ── ARCANA XIII',
          cotrang: '📜 CỔ_TỊCH // THƯ_QUYỂN',
          cyberpunk: '🌐 [BOOT_SEQUENCE_INITIALIZED]',
          manga: '💥 PHANTOM_CODE //'
        };
        const jumpToSetting = (targetTab, selectorId) => {
          if (targetTab && targetTab !== activeTab) switchTab(targetTab);
          setTimeout(() => {
            const el = selectorId ? document.getElementById(selectorId) : null;
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              el.classList.add('grim-pulse-hl');
              setTimeout(() => el.classList.remove('grim-pulse-hl'), 1200);
            }
          }, 80);
        };

        const demoOuter = h('div', { className: 'grim-live-demo' });
        const demoBar = h('div', { className: 'y2k-demo-bar' },
          h('span', {}, '🐱 ' + curN.a),
          h('span', {}, CFG.cat.artStyle === 'pixel' ? '👾 PIXEL' : '✒️ VECTOR')
        );
        const demoCodeHd = h('div', { className: 'y2k-demo-codehd' }, codeHdrLabels[CFG.cat.codeStyle] || codeHdrLabels.y2k);
        const demoCodeBlk = h('div', { className: 'y2k-demo-codeblk' },
          demoCodeHd,
          h('div', { className: 'y2k-demo-codebd' }, 'const cat = "CAT_THEME_STUDIO";\nconsole.log(cat);')
        );
        const demoBubble = h('div', { className: 'y2k-demo-bubble' },
          demoBar,
          h('div', {},
            'Demo: ',
            h('strong', { className: 'grim-demo-zone', title: 'Chạm để chỉnh Chữ đậm', on: { click: () => jumpToSetting('tab3', 'grim-sec-colors') } }, 'Chữ đậm'),
            ' · ',
            h('span', { className: 'pico-quote grim-demo-zone', title: 'Chạm để chỉnh Lời thoại', on: { click: () => jumpToSetting('tab3', 'grim-sec-colors') } }, '“Thoại”'),
            ' · ',
            h('em', { className: 'grim-demo-zone', title: 'Chạm để chỉnh Chữ nghiêng', on: { click: () => jumpToSetting('tab3', 'grim-sec-colors') } }, 'Nghiêng'),
            ' · ',
            h('code', { className: 'pico-inline-code grim-demo-zone', title: 'Chạm để chỉnh Ô Code', on: { click: () => jumpToSetting('tab3', 'grim-sec-font') } }, 'meow()')
          ),
          demoCodeBlk
        );
        demoOuter.append(
          h('div', { style: `font-family:var(--font-code);font-size:9px;font-weight:900;color:${P.muted};` }, '👁️ DEMO TƯƠNG TÁC (Chạm phần tử để nhảy tới cài đặt)'),
          demoBubble
        );

        const updateLiveDemo = () => {
          const np = computeCatPalette();
          const nast = getCatExactFileAssets(np.dark);
          const nbg = getCatEffectiveBg(np, nast);
          const op = clamp(+CFG.cat.opacity || 0.92, 0.15, 1);
          const cop = clamp(+CFG.cat.codeOpacity || 0.90, 0.15, 1);
          const isPx = CFG.cat.artStyle === 'pixel';
          demoOuter.style.backgroundColor = np.bgMain;
          demoOuter.style.backgroundImage = nbg.img;
          demoOuter.style.backgroundSize = nbg.size;
          demoOuter.style.backgroundPosition = nbg.pos;
          demoBubble.style.background = rgba(np.bgCard, op);
          demoBubble.style.border = CFG.cat.bordered ? `2px solid ${np.pri}` : 'none';
          demoBubble.style.borderRadius = isPx ? '6px' : '16px';
          demoBubble.style.boxShadow = CFG.cat.shadowed ? (isPx ? `3px 4px 0 ${np.dark ? '#000' : rgba(np.pri, 0.4)}` : `0 6px 18px ${rgba(np.pri, 0.25)}`) : 'none';
          demoBubble.style.color = np.text;
          demoBar.style.background = np.pri;
          demoBar.style.color = np.headerText;
          demoCodeBlk.style.background = rgba(mixHex(np.bgCard, np.bgUser, 0.45), cop);
          demoCodeBlk.style.border = CFG.cat.bordered ? `1.5px solid ${np.pri}` : 'none';
          demoCodeBlk.style.borderRadius = isPx ? '4px' : '10px';
          demoCodeHd.style.background = `linear-gradient(90deg, ${rgba(np.pri, 0.45)}, ${rgba(np.sec, 0.45)})`;
          demoCodeHd.style.color = np.text;
          demoCodeHd.textContent = codeHdrLabels[CFG.cat.codeStyle] || codeHdrLabels.y2k;
        };

        const themeCard = h('div', { className: 'grim-card', id: 'grim-sec-theme' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🐱 CHẾ ĐỘ & 10 THEME CAT STUDIO'),
            h('button', { className: 'grim-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button', title: 'Hoàn tác giao diện trước đó', textContent: `↩️ Hoàn tác${LOOK_UNDO_STACK.length ? ' (' + LOOK_UNDO_STACK.length + ')' : ''}`, on: { click: () => { if (undoLastLook()) renderPage(); } } })
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:7px;' },
            [['auto', '🌗 Tự động'], ['light', '☀️ Sáng'], ['dark', '🌙 Tối']].map(([m, lbl]) =>
              h('button', {
                className: 'grim-btn' + (CFG.mode === m ? ' on' : ''), type: 'button', textContent: lbl,
                on: { click: () => { switchColorMode(m); renderPage(); } }
              })
            )
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:5px;margin-bottom:8px;' },
            Object.values(CAT_THEMES).map(t =>
              h('button', {
                className: 'grim-btn' + (CFG.cat.theme === t.id ? ' on' : ''), type: 'button', style: 'font-size:11px;padding:6px 5px;',
                textContent: t.label,
                on: {
                  click: () => {
                    saveLookSnapshot('Đổi theme Cat Studio');
                    CFG.cat.theme = t.id;
                    if (t.defBg) CFG.cat.bgStyle = t.defBg;
                    if (t.defBq) CFG.cat.bqStyle = t.defBq;
                    if (t.defCode) CFG.cat.codeStyle = t.defCode;
                    if (t.defArt) CFG.cat.artStyle = t.defArt;
                    if (t.defFont) CFG.bodyFont = t.defFont;
                    if (t.defHead) CFG.headFont = t.defHead;
                    if (t.defCodeFont) CFG.codeFont = t.defCodeFont;
                    if (CFG.fxEnabled && t.defFx) CFG.fxList = [t.defFx];
                    saveCfg(); refreshAll(); scanPage(true); renderPage();
                  }
                }
              })
            )
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:6px;' },
            h('button', { className: 'grim-btn' + (CFG.cat.bordered ? ' on' : ''), type: 'button', textContent: CFG.cat.bordered ? '🔲 Viền: BẬT' : '⬜ Viền: TẮT', on: { click: () => { saveLookSnapshot('Đổi viền'); CFG.cat.bordered = !CFG.cat.bordered; saveCfg(); refreshAll(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.cat.shadowed ? ' on' : ''), type: 'button', textContent: CFG.cat.shadowed ? '🕶️ Bóng: BẬT' : '🕶️ Bóng: TẮT', on: { click: () => { saveLookSnapshot('Đổi bóng'); CFG.cat.shadowed = !CFG.cat.shadowed; saveCfg(); refreshAll(); renderPage(); } } }),
            h('button', { className: 'grim-btn on', type: 'button', textContent: CFG.cat.artStyle === 'pixel' ? '👾 Pixel' : '✒️ Vector', on: { click: () => { saveLookSnapshot('Đổi Pixel/Vector'); CFG.cat.artStyle = CFG.cat.artStyle === 'pixel' ? 'vector' : 'pixel'; saveCfg(); refreshAll(); renderPage(); } } })
          ),
          h('label', { style: 'display:flex;align-items:center;gap:6px;font-size:10px;font-weight:700;cursor:pointer;margin-bottom:4px;' },
            h('input', { type: 'checkbox', checked: !!CFG.splitModeColors, on: { change: e => { CFG.splitModeColors = e.target.checked; if (CFG.splitModeColors) saveCurrentModeColorOverride(); saveCfg(); renderPage(); } } }),
            h('span', {}, 'Tách riêng bảng màu cho chế độ Sáng & Tối')
          ),
          demoOuter
        );

        const rand5Colors = () => {
          saveLookSnapshot('Random 5 màu Cat');
          const rHex = (sMin, lMin, lMax) => hslToHex(Math.floor(Math.random() * 360), sMin + Math.floor(Math.random() * 25), lMin + Math.floor(Math.random() * (lMax - lMin)));
          const dark = isDarkActive();
          CFG.cat.custom = {
            p: rHex(65, 58, 76),
            c: dark ? rHex(22, 10, 16) : rHex(30, 96, 99),
            s: dark ? rHex(26, 15, 22) : rHex(45, 92, 97),
            b: dark ? rHex(20, 6, 10) : rHex(35, 90, 96),
            a: rHex(72, 62, 78)
          };
          CFG.cat.palette = 'custom';
          saveCurrentModeColorOverride();
          saveCfg(); refreshAll(); renderPage();
        };

        const colorRoles = [
          ['p', 'Màu chính & Viền'],
          ['a', 'Màu phụ & Nhấn'],
          ['c', 'Nền Khung AI'],
          ['s', 'Nền Khung Bạn'],
          ['b', 'Màu Nền Trang']
        ];
        const palCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🎨 BẢNG MÀU PASTEL & TỰ PHỐI 5 MÀU'),
            h('button', { className: 'grim-btn on', style: 'padding:2px 8px;font-size:10px;', type: 'button', textContent: '🎲 Random 5 màu', on: { click: rand5Colors } })
          ),
          h('div', { style: 'margin-bottom:7px;' },
            h('select', {
              className: 'grim-select',
              on: { change: e => { saveLookSnapshot('Đổi bảng màu Pastel'); CFG.cat.palette = e.target.value; saveCurrentModeColorOverride(); saveCfg(); refreshAll(); renderPage(); } }
            }, ...Object.entries(CAT_PALETTES).map(([k, v]) => h('option', { value: k, selected: CFG.cat.palette === k, textContent: v.label })))
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:6px;' },
            colorRoles.map(([k, desc]) => {
              const mapKey = { p: 'a1', a: 'a2', c: 'panel', s: 'panel2', b: 'bg' }[k];
              const curVal = (CFG.cat.palette === 'custom' ? CFG.cat.custom[k] : (P.c[mapKey] || CFG.cat.custom[k])) || '#7CC8EA';
              const hexLbl = h('small', { style: 'font-family:var(--font-code);font-size:9px;opacity:0.85;' }, curVal);
              return h('label', { style: `display:flex;align-items:center;gap:6px;padding:4px 6px;background:${bookPage};border:1.5px solid ${bookLine};border-radius:8px;cursor:pointer;` },
                h('input', {
                  type: 'color', value: curVal,
                  style: 'width:26px;height:24px;border:1.5px solid #1E1B4B;border-radius:5px;cursor:pointer;padding:0;flex-shrink:0;',
                  on: {
                    input: e => {
                      const v = e.target.value.toUpperCase();
                      if (CFG.cat.palette !== 'custom') {
                        CFG.cat.custom = { p: P.c.a1, a: P.c.a2, c: P.c.panel, s: P.c.panel2, b: P.c.bg };
                      }
                      CFG.cat.custom[k] = v;
                      CFG.cat.palette = 'custom';
                      hexLbl.textContent = v;
                      saveCurrentModeColorOverride();
                      saveCfg(); refreshAll(); updateLiveDemo();
                    }
                  }
                }),
                h('div', { style: 'display:flex;flex-direction:column;min-width:0;' },
                  h('span', { style: 'font-size:10px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' }, desc),
                  hexLbl
                )
              );
            })
          )
        );

        const bgFileInp = h('input', {
          type: 'file', accept: 'image/*', style: 'display:none;',
          on: {
            change: async e => {
              if (e.target.files?.[0]) {
                try {
                  saveLookSnapshot('Đổi ảnh nền');
                  saveBg(await compressBgFile(e.target.files[0]));
                  CFG.useCustomBg = true;
                  if (CFG.cat.opacity > 0.85) { CFG.cat.opacity = 0.72; }
                  saveCfg(); refreshAll(); renderPage();
                } catch (err) { showToast('Không đọc được tệp ảnh này.'); }
              }
            }
          }
        });
        const usingCustomBg = !!(CUSTOM_BG && CFG.useCustomBg !== false);
        const customBgKind = CUSTOM_BG ? (/^https?:\/\//i.test(CUSTOM_BG) ? 'ảnh từ link' : 'ảnh đã tải') : '';
        const activeBgLabel = usingCustomBg ? `✓ ${customBgKind}` : `✓ ${CAT_BG_PATTERNS[CFG.cat.bgStyle] || 'Nền Theme'}`;

        const bgCard = h('div', { className: 'grim-card', id: 'grim-sec-bg' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🖼️ ẢNH NỀN · HỌA TIẾT · ĐỘ ĐỤC'),
            h('span', { className: 'grim-badge', style: 'font-size:9px;padding:2px 6px;' }, activeBgLabel)
          ),
          CUSTOM_BG ? h('div', { style: 'margin-bottom:6px;' },
            h('button', {
              className: 'grim-btn' + (usingCustomBg ? ' on' : ''), type: 'button', style: 'width:100%;font-size:10.5px;',
              textContent: usingCustomBg ? `✓ Đang bật ${customBgKind} (bấm để dùng nền sẵn)` : `↺ Bật lại ${customBgKind} đã lưu`,
              on: { click: () => { CFG.useCustomBg = !usingCustomBg; saveCfg(); refreshAll(); renderPage(); } }
            })
          ) : null,
          h('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:6px;' },
            h('button', { className: 'grim-btn on', type: 'button', textContent: '📁 Tải ảnh nền từ máy...', on: { click: () => bgFileInp.click() } }),
            h('button', { className: 'grim-btn', type: 'button', textContent: '🗑️ Xóa ảnh', on: { click: () => { saveBg(''); CFG.useCustomBg = false; saveCfg(); refreshAll(); renderPage(); showToast('Đã xóa ảnh nền đã lưu.'); } } })
          ),
          (() => {
            const bgUrlInp = h('input', {
              className: 'grim-input',
              placeholder: '🔗 Hoặc dán link ảnh nền (URL)...',
              value: /^https?:\/\//i.test(CUSTOM_BG) ? CUSTOM_BG : '',
              on: { keydown: e => { if (e.key === 'Enter') applyBgUrl(); } }
            });
            const applyBgUrl = () => {
              const u = normImgUrl(bgUrlInp.value);
              if (!u) { showToast('⚠️ Link ảnh không hợp lệ (cần bắt đầu bằng https://...)'); return; }
              saveLookSnapshot('Đổi link nền');
              saveBg(u); CFG.useCustomBg = true;
              if (CFG.cat.opacity > 0.85) CFG.cat.opacity = 0.72;
              saveCfg(); refreshAll(); renderPage();
              showToast('✓ Đã đặt ảnh nền bằng link!');
            };
            return h('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:7px;' },
              bgUrlInp,
              h('button', { className: 'grim-btn on', type: 'button', textContent: '🔗 Áp dụng', on: { click: applyBgUrl } })
            );
          })(),
          h('div', { style: 'margin-bottom:7px;' },
            h('select', {
              className: 'grim-select',
              on: { change: e => { CFG.useCustomBg = false; CFG.cat.bgStyle = e.target.value; saveCfg(); refreshAll(); renderPage(); } }
            }, ...Object.entries(CAT_BG_PATTERNS).map(([k, v]) => h('option', { value: k, selected: !usingCustomBg && CFG.cat.bgStyle === k, textContent: 'Họa tiết: ' + v })))
          ),
          makeStepperRow('💧 Độ đục khung chat (Độ hiện nền):', () => Math.round(CFG.cat.opacity * 100), v => { CFG.cat.opacity = v / 100; saveCfg(); refreshAll(); updateLiveDemo(); }, 15, 100, 5, v => v + '%'),
          makeStepperRow('🌒 Độ tối của nền (Ảnh & Họa tiết):', () => Math.round((typeof CFG.cat.bgDim === 'number' ? CFG.cat.bgDim : 0.14) * 100), v => { CFG.cat.bgDim = v / 100; saveCfg(); refreshAll(); updateLiveDemo(); }, 0, 80, 5, v => v + '%'),
          bgFileInp
        );

        const blockCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' }, '📦 KHUNG BLOCKQUOTE (>) & BLOCK CODE'),
          h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;' },
            h('select', {
              className: 'grim-select',
              on: { change: e => { saveLookSnapshot('Đổi khung Blockquote'); CFG.cat.bqStyle = e.target.value; saveCfg(); refreshAll(); } }
            }, ...Object.entries(CAT_BOX_STYLES).map(([k, v]) => h('option', { value: k, selected: CFG.cat.bqStyle === k, textContent: 'Trích dẫn: ' + v }))),
            h('select', {
              className: 'grim-select',
              on: { change: e => { saveLookSnapshot('Đổi khung Block Code'); CFG.cat.codeStyle = e.target.value; saveCfg(); refreshAll(); updateLiveDemo(); } }
            }, ...Object.entries(CAT_BOX_STYLES).map(([k, v]) => h('option', { value: k, selected: CFG.cat.codeStyle === k, textContent: 'Block Code: ' + v })))
          ),
          makeStepperRow('💎 Độ đục Block Code (Trong suốt):', () => Math.round((typeof CFG.cat.codeOpacity === 'number' ? CFG.cat.codeOpacity : 0.90) * 100), v => { CFG.cat.codeOpacity = v / 100; saveCfg(); refreshAll(); updateLiveDemo(); }, 15, 100, 5, v => v + '%')
        );

          skinBodyCards = [h('div', { className: 'grim-pc-2col' }, themeCard, bgCard), h('div', { className: 'grim-pc-2col' }, palCard, blockCard)];
        }
        else if (CFG.skin === 'y2k') {
        const curN = getCurrentNames();
        const boxHeadTxt = {
          os_win: '📁 CODE_VIEW.DAT ── [─][□][✕]',
          winamp: '🎧 AUDIO_DATA.WAV // 256kbps [EQ]',
          flip_phone: '📱 SYSTEM_LOG.DAT // MEMORY_CARD',
          widget: '✦ DATA_WIDGET // VIEWER',
          picochat: '📟 PICO_TERMINAL // [ENTER ↵]'
        };
        const jumpToSetting = (targetTab, selectorId) => {
          if (targetTab && targetTab !== activeTab) switchTab(targetTab);
          setTimeout(() => {
            const el = selectorId ? document.getElementById(selectorId) : null;
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              el.classList.add('grim-pulse-hl');
              setTimeout(() => el.classList.remove('grim-pulse-hl'), 1200);
            }
          }, 80);
        };

        const demoOuter = h('div', { className: 'grim-live-demo' });
        const demoBar = h('div', { className: 'y2k-demo-bar' },
          h('span', {}, '🖥️ ' + curN.a),
          h('span', {}, '[─][□][✕]')
        );
        const demoCodeHd = h('div', { className: 'y2k-demo-codehd' }, boxHeadTxt[CFG.y2k.boxStyle] || boxHeadTxt.os_win);
        const demoCodeBlk = h('div', { className: 'y2k-demo-codeblk' },
          demoCodeHd,
          h('div', { className: 'y2k-demo-codebd' }, 'const signal = "Y2K_ONLINE";\nconsole.log(signal);')
        );
        const demoBubble = h('div', { className: 'y2k-demo-bubble' },
          demoBar,
          h('div', {},
            'Demo: ',
            h('strong', { className: 'grim-demo-zone', title: 'Chạm để chỉnh Chữ đậm', on: { click: () => jumpToSetting('tab3', 'grim-sec-colors') } }, 'Chữ đậm'),
            ' · ',
            h('span', { className: 'pico-quote grim-demo-zone', title: 'Chạm để chỉnh Lời thoại', on: { click: () => jumpToSetting('tab3', 'grim-sec-colors') } }, '“Thoại”'),
            ' · ',
            h('em', { className: 'grim-demo-zone', title: 'Chạm để chỉnh Chữ nghiêng', on: { click: () => jumpToSetting('tab3', 'grim-sec-colors') } }, 'Nghiêng'),
            ' · ',
            h('code', { className: 'pico-inline-code grim-demo-zone', title: 'Chạm để chỉnh Ô Code', on: { click: () => jumpToSetting('tab3', 'grim-sec-font') } }, 'inline_code()')
          ),
          demoCodeBlk
        );
        demoOuter.append(
          h('div', { style: `font-family:var(--font-code);font-size:9px;font-weight:900;color:${P.muted};` }, '👁️ DEMO TƯƠNG TÁC (Chạm phần tử để nhảy tới cài đặt)'),
          demoBubble
        );

        const updateLiveDemo = () => {
          const np = computeY2kPalette();
          const nsvg = getY2kPixelSVGs(np);
          const nbg = getY2kEffectiveBg(np, nsvg);
          const op = clamp(+CFG.y2k.opacity || 0.85, 0.1, 1);
          demoOuter.style.backgroundColor = np.bgMain;
          demoOuter.style.backgroundImage = nbg.img;
          demoOuter.style.backgroundSize = nbg.size;
          demoOuter.style.backgroundPosition = nbg.pos;
          demoOuter.style.borderColor = np.border;
          demoBubble.style.background = rgba(np.bgCard, op);
          demoBubble.style.borderColor = np.pri;
          demoBubble.style.color = np.text;
          demoBar.style.background = np.pri;
          demoBar.style.color = np.headerText;
          demoCodeBlk.style.background = rgba(np.bgPanel, op);
          demoCodeBlk.style.borderColor = np.border;
          demoCodeHd.style.background = CFG.y2k.boxStyle === 'widget' ? rgba(np.pri, 0.22) : np.pri;
          demoCodeHd.style.color = CFG.y2k.boxStyle === 'widget' ? np.boldCol : np.headerText;
          demoCodeHd.textContent = boxHeadTxt[CFG.y2k.boxStyle] || boxHeadTxt.os_win;
        };

        const themeCard = h('div', { className: 'grim-card', id: 'grim-sec-theme' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🖥️ CHẾ ĐỘ · KHUNG · BLOCK CODE & 12 THEME Y2K'),
            h('button', { className: 'grim-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button', title: 'Hoàn tác giao diện trước đó', textContent: `↩️ Hoàn tác${LOOK_UNDO_STACK.length ? ' (' + LOOK_UNDO_STACK.length + ')' : ''}`, on: { click: () => { if (undoLastLook()) renderPage(); } } })
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:6px;' },
            [['auto', '🌗 Tự động'], ['light', '☀️ Sáng'], ['dark', '🌙 Tối']].map(([m, lbl]) =>
              h('button', {
                className: 'grim-btn' + (CFG.mode === m ? ' on' : ''), type: 'button', textContent: lbl,
                on: { click: () => { switchColorMode(m); renderPage(); } }
              })
            )
          ),
          h('div', { style: 'margin-bottom:6px;' },
            h('select', {
              className: 'grim-select',
              on: { change: e => { saveLookSnapshot('Đổi theme Y2K'); CFG.y2k.theme = e.target.value; const yt = Y2K_THEMES.find(x => x.id === CFG.y2k.theme); if (yt) { if (yt.defFont) CFG.bodyFont = yt.defFont; if (yt.defHead) CFG.headFont = yt.defHead; if (yt.defCode) CFG.codeFont = yt.defCode; } if (CFG.fxEnabled) CFG.fxList = [getY2kDefFx(CFG.y2k.theme)]; saveCurrentModeColorOverride(); saveCfg(); refreshAll(); scanPage(true); renderPage(); } }
            }, ...Y2K_THEMES.map(t => h('option', { value: t.id, selected: CFG.y2k.theme === t.id, textContent: `${t.group} · ${t.name}` })))
          ),
          h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:6px;' },
            h('select', {
              className: 'grim-select',
              on: { change: e => { saveLookSnapshot('Đổi khung Y2K'); CFG.y2k.frameMode = e.target.value; saveCfg(); refreshAll(); updateLiveDemo(); } }
            }, ...Object.entries(Y2K_FRAME_MODES).map(([k, v]) => h('option', { value: k, selected: CFG.y2k.frameMode === k, textContent: 'Khung: ' + v }))),
            h('select', {
              className: 'grim-select',
              on: { change: e => { saveLookSnapshot('Đổi Block Code'); CFG.y2k.boxStyle = e.target.value; saveCfg(); refreshAll(); updateLiveDemo(); } }
            }, ...Object.entries(Y2K_BOX_MODES).map(([k, v]) => h('option', { value: k, selected: CFG.y2k.boxStyle === k, textContent: 'Block Code: ' + v })))
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:6px;' },
            h('button', { className: 'grim-btn' + (CFG.y2k.bordered ? ' on' : ''), type: 'button', textContent: '🔲 Viền nổi', on: { click: () => { saveLookSnapshot('Đổi viền'); CFG.y2k.bordered = !CFG.y2k.bordered; saveCfg(); refreshAll(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (!CFG.y2k.rounded ? ' on' : ''), type: 'button', textContent: '📐 Góc Y2K', on: { click: () => { saveLookSnapshot('Đổi góc'); CFG.y2k.rounded = !CFG.y2k.rounded; saveCfg(); refreshAll(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.y2k.shadowed ? ' on' : ''), type: 'button', textContent: '🕶️ Bóng 3D', on: { click: () => { saveLookSnapshot('Đổi bóng'); CFG.y2k.shadowed = !CFG.y2k.shadowed; saveCfg(); refreshAll(); renderPage(); } } })
          ),
          h('label', { style: 'display:flex;align-items:center;gap:6px;font-size:10px;font-weight:700;cursor:pointer;margin-bottom:4px;' },
            h('input', { type: 'checkbox', checked: !!CFG.splitModeColors, on: { change: e => { CFG.splitModeColors = e.target.checked; if (CFG.splitModeColors) saveCurrentModeColorOverride(); saveCfg(); renderPage(); } } }),
            h('span', {}, 'Tách riêng màu đã chỉnh cho Sáng & Tối')
          ),
          demoOuter
        );

        const bgFileInp = h('input', {
          type: 'file', accept: 'image/*', style: 'display:none;',
          on: {
            change: async e => {
              if (e.target.files?.[0]) {
                try {
                  saveLookSnapshot('Đổi ảnh nền');
                  saveBg(await compressBgFile(e.target.files[0]));
                  CFG.useCustomBg = true;
                  if (CFG.y2k.opacity > 0.85) CFG.y2k.opacity = 0.72;
                  saveCfg(); refreshAll(); renderPage();
                } catch (err) { showToast('Không đọc được tệp ảnh này.'); }
              }
            }
          }
        });

        const usingCustomBg = !!(CUSTOM_BG && CFG.useCustomBg !== false);
        const customBgKind = CUSTOM_BG ? (/^https?:\/\//i.test(CUSTOM_BG) ? 'ảnh từ link' : 'ảnh đã tải') : '';
        const activeBgLabel = usingCustomBg ? `✓ ${customBgKind}` : `✓ ${Y2K_BG_STYLES[CFG.y2k.bgStyle] || 'Lưới Kỹ Thuật'}`;

        const bgCard = h('div', { className: 'grim-card', id: 'grim-sec-bg' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🖼️ ẢNH NỀN · HỌA TIẾT · ĐỘ ĐỤC'),
            h('span', { className: 'grim-badge', style: 'font-size:9px;padding:2px 6px;' }, activeBgLabel)
          ),
          CUSTOM_BG ? h('div', { style: 'margin-bottom:6px;' },
            h('button', {
              className: 'grim-btn' + (usingCustomBg ? ' on' : ''), type: 'button', style: 'width:100%;font-size:10.5px;',
              textContent: usingCustomBg ? `✓ Đang bật ${customBgKind} (bấm để dùng họa tiết sẵn)` : `↺ Bật lại ${customBgKind} đã lưu`,
              on: { click: () => { CFG.useCustomBg = !usingCustomBg; saveCfg(); refreshAll(); renderPage(); } }
            })
          ) : null,
          h('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:6px;' },
            h('button', { className: 'grim-btn on', type: 'button', textContent: '📁 Tải ảnh nền từ máy...', on: { click: () => bgFileInp.click() } }),
            h('button', { className: 'grim-btn', type: 'button', textContent: '🗑️ Xóa ảnh', on: { click: () => { saveBg(''); CFG.useCustomBg = false; saveCfg(); refreshAll(); renderPage(); showToast('Đã xóa ảnh nền đã lưu.'); } } })
          ),
          (() => {
            const bgUrlInp = h('input', {
              className: 'grim-input',
              placeholder: '🔗 Hoặc dán link ảnh nền (URL)...',
              value: /^https?:\/\//i.test(CUSTOM_BG) ? CUSTOM_BG : '',
              on: { keydown: e => { if (e.key === 'Enter') applyBgUrl(); } }
            });
            const applyBgUrl = () => {
              const u = normImgUrl(bgUrlInp.value);
              if (!u) { showToast('⚠️ Link ảnh không hợp lệ (cần bắt đầu bằng https://...)'); return; }
              saveLookSnapshot('Đổi link nền');
              saveBg(u); CFG.useCustomBg = true;
              if (CFG.y2k.opacity > 0.85) CFG.y2k.opacity = 0.72;
              saveCfg(); refreshAll(); renderPage();
              showToast('✓ Đã đặt ảnh nền bằng link!');
            };
            return h('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:7px;' },
              bgUrlInp,
              h('button', { className: 'grim-btn on', type: 'button', textContent: '🔗 Áp dụng', on: { click: applyBgUrl } })
            );
          })(),
          h('div', { style: 'font-size:10px;font-weight:800;margin-bottom:4px;opacity:0.8;' }, 'HỌA TIẾT NỀN NGOÀI:'),
          h('div', { style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:5px;margin-bottom:7px;' },
            Object.entries(Y2K_BG_STYLES).map(([k, lbl]) => {
              const isAct = !usingCustomBg && CFG.y2k.bgStyle === k;
              return h('button', {
                className: 'grim-btn' + (isAct ? ' on' : ''), type: 'button', style: 'font-size:10.5px;padding:5px 6px;',
                textContent: (isAct ? '● ' : '') + lbl,
                on: { click: () => { CFG.useCustomBg = false; CFG.y2k.bgStyle = k; saveCfg(); refreshAll(); renderPage(); } }
              });
            })
          ),
          h('div', { style: 'margin-bottom:7px;' },
            h('select', {
              className: 'grim-select',
              on: { change: e => { CFG.y2k.chatBgStyle = e.target.value; saveCfg(); refreshAll(); } }
            }, ...Object.entries(Y2K_CHAT_BG_STYLES).map(([k, v]) => h('option', { value: k, selected: CFG.y2k.chatBgStyle === k, textContent: v })))
          ),
          makeStepperRow('💧 Độ đục Box (Trong suốt):', () => Math.round(CFG.y2k.opacity * 100), v => { CFG.y2k.opacity = v / 100; saveCfg(); refreshAll(); updateLiveDemo(); }, 10, 100, 5, v => v + '%'),
          makeStepperRow('🌒 Làm tối nền (Ảnh & Họa tiết):', () => Math.round((typeof CFG.y2k.bgDim === 'number' ? CFG.y2k.bgDim : 0.22) * 100), v => { CFG.y2k.bgDim = v / 100; saveCfg(); refreshAll(); updateLiveDemo(); }, 0, 80, 5, v => v + '%'),
          bgFileInp
        );

        const rand5Colors = () => {
          saveLookSnapshot('Random 5 màu Y2K');
          const rHex = (sMin, lMin, lMax) => {
            const hVal = Math.floor(Math.random() * 360);
            const sVal = sMin + Math.floor(Math.random() * 25);
            const lVal = lMin + Math.floor(Math.random() * (lMax - lMin));
            return hslToHex(hVal, sVal, lVal);
          };
          const dark = isDarkActive();
          CFG.y2k.custom = {
            p: rHex(65, 55, 72),
            c: dark ? rHex(20, 8, 14) : rHex(30, 96, 99),
            s: dark ? rHex(25, 13, 19) : rHex(45, 90, 95),
            b: dark ? rHex(20, 4, 8) : rHex(35, 85, 92),
            a: rHex(70, 50, 68)
          };
          CFG.y2k.theme = 'custom';
          saveCurrentModeColorOverride();
          saveCfg(); refreshAll(); renderPage();
        };

        const colorRoles = [
          ['p', 'Viền & Thanh Tiêu Đề'],
          ['c', 'Nền Khung Chat AI'],
          ['s', 'Nền Khung Tin Bạn'],
          ['b', 'Màu Nền Toàn Trang'],
          ['a', 'Điểm Nhấn & Huy Hiệu']
        ];
        const customColorCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🎨 TỰ PHỐI 5 MÀU GIAO DIỆN Y2K'),
            h('button', { className: 'grim-btn on', style: 'padding:2px 8px;font-size:10px;', type: 'button', textContent: '🎲 Random 5 màu', on: { click: rand5Colors } })
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:6px;' },
            colorRoles.map(([k, desc]) => {
              const curVal = (CFG.y2k.theme === 'custom' ? CFG.y2k.custom[k] : (Y2K_THEMES.find(t => t.id === CFG.y2k.theme)?.colors?.[k] || CFG.y2k.custom[k])) || '#5B8DEF';
              const hexLbl = h('small', { style: 'font-family:var(--font-code);font-size:9px;opacity:0.85;' }, curVal);
              return h('label', { style: `display:flex;align-items:center;gap:6px;padding:4px 6px;background:${P.bgCard};border:1.5px solid ${P.border};border-radius:4px;cursor:pointer;` },
                h('input', {
                  type: 'color', value: curVal,
                  style: 'width:26px;height:24px;border:1.5px solid #090D16;border-radius:3px;cursor:pointer;padding:0;flex-shrink:0;',
                  on: {
                    input: e => {
                      const v = e.target.value.toUpperCase();
                      if (CFG.y2k.theme !== 'custom') {
                        const base = Y2K_THEMES.find(t => t.id === CFG.y2k.theme)?.colors || DEFAULT_CFG.y2k.custom;
                        CFG.y2k.custom = Object.assign({}, base);
                      }
                      CFG.y2k.custom[k] = v;
                      CFG.y2k.theme = 'custom';
                      hexLbl.textContent = v;
                      saveCurrentModeColorOverride();
                      saveCfg(); refreshAll(); updateLiveDemo();
                    }
                  }
                }),
                h('div', { style: 'display:flex;flex-direction:column;min-width:0;' },
                  h('span', { style: 'font-size:10px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' }, desc),
                  hexLbl
                )
              );
            })
          )
        );

          skinBodyCards = [h('div', { className: 'grim-pc-2col' }, themeCard, bgCard), customColorCard];
        }
        else {
        const curN = getCurrentNames();

        const jumpToSetting = (targetTab, selectorId) => {
          if (targetTab && targetTab !== activeTab) switchTab(targetTab);
          setTimeout(() => {
            const el = selectorId ? document.getElementById(selectorId) : null;
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              el.classList.remove('grim-pulse-hl');
              void el.offsetWidth;
              el.classList.add('grim-pulse-hl');
            }
          }, 60);
        };
        const demoOuter = h('div', {
          className: 'grim-live-demo grim-demo-zone', title: 'Chạm vào Nền hoặc từng mục chữ để nhảy nhanh tới chỗ chỉnh',
          on: { click: e => { if (e.target === demoOuter) jumpToSetting('tab1', 'grim-sec-bg'); } }
        });
        const demoVn = h('div', { className: 'grim-demo-vn' },
          h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;font-family:var(--font-display);font-size:11.5px;font-weight:700;' },
            h('span', { className: 'grim-demo-zone', style: `color:${P.acc}`, title: 'Chạm để sửa Tên & Hồ sơ', on: { click: e => { e.stopPropagation(); jumpToSetting('tab2', 'grim-sec-cast'); } } }, '◈ ' + curN.u),
            h('span', { className: 'grim-demo-zone', style: `color:${P.pri}`, title: 'Chạm để sửa Tên & Hồ sơ', on: { click: e => { e.stopPropagation(); jumpToSetting('tab2', 'grim-sec-cast'); } } }, curN.a + ' ✦')
          ),
          h('div', { style: 'line-height:var(--pico-lh);' },
            'Chạm thử: ',
            h('span', { className: 'pico-quote grim-demo-zone', title: 'Chạm để chỉnh Lời thoại', on: { click: e => { e.stopPropagation(); jumpToSetting('tab3', 'grim-sec-colors'); } } }, '“Lời thoại”'), ' · ',
            h('strong', { className: 'grim-demo-zone', title: 'Chạm để chỉnh Chữ đậm', on: { click: e => { e.stopPropagation(); jumpToSetting('tab3', 'grim-sec-colors'); } } }, 'Chữ đậm'), ' · ',
            h('em', { className: 'grim-demo-zone', title: 'Chạm để chỉnh Chữ nghiêng', on: { click: e => { e.stopPropagation(); jumpToSetting('tab3', 'grim-sec-colors'); } } }, 'Nghiêng'), ' · ',
            h('code', { className: 'pico-inline-code grim-demo-zone', title: 'Chạm để chỉnh Font & Code', on: { click: e => { e.stopPropagation(); jumpToSetting('tab3', 'grim-sec-font'); } } }, 'Code')
          )
        );
        demoOuter.append(
          h('div', { style: `position:absolute;top:5px;left:8px;font-family:var(--font-code);font-size:9px;font-weight:800;color:${P.muted};` }, 'XEM TRƯỚC TƯƠNG TÁC (Chạm từng phần để chỉnh)'),
          demoVn
        );

        const updateLiveDemo = () => {
          const np = computePalette();
          const nsvg = getPixelSVGs(np);
          const nbg = getEffectiveBg(np, nsvg);
          demoOuter.style.backgroundColor = np.bgMain;
          demoOuter.style.backgroundImage = nbg.img;
          demoOuter.style.backgroundSize = nbg.size;
          demoOuter.style.backgroundPosition = nbg.pos;
          demoVn.style.background = rgba(np.bgCard, clamp(CFG.opacity * 0.72, 0.18, 0.88));
          demoVn.style.borderColor = np.acc;
          demoVn.style.color = np.text;
        };

        const randCombo = () => {
          const rHex = (sMin, sMax, lMin, lMax) => {
            const hVal = Math.floor(Math.random() * 360);
            const sVal = sMin + Math.floor(Math.random() * (sMax - sMin));
            const lVal = lMin + Math.floor(Math.random() * (lMax - lMin));
            const l = lVal / 100, a = sVal * Math.min(l, 1 - l) / 100;
            const f = n => {
              const k = (n + hVal / 30) % 12;
              return Math.round(255 * (l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1))).toString(16).padStart(2, '0');
            };
            return ('#' + f(0) + f(8) + f(4)).toUpperCase();
          };
          const dark = isDarkActive();
          CFG.custom = {
            p: rHex(45, 80, 55, 75),
            c: dark ? rHex(15, 30, 8, 14) : rHex(20, 45, 95, 98),
            s: dark ? rHex(18, 35, 13, 19) : rHex(25, 50, 89, 94),
            b: dark ? rHex(15, 30, 4, 9) : rHex(25, 45, 84, 90),
            a: rHex(50, 85, 55, 78)
          };
          CFG.customText = dark ? '#F4F3F8' : '#241F2E';
          CFG.customBold = dark ? rHex(55, 85, 70, 84) : rHex(55, 85, 32, 46);
          CFG.customCode = dark ? rHex(55, 85, 68, 82) : rHex(55, 85, 30, 44);
          CFG.customQuote = dark ? rHex(55, 85, 70, 84) : rHex(55, 85, 34, 48);
          CFG.customEm = dark ? rHex(55, 85, 70, 84) : rHex(55, 85, 34, 48);
          CFG.customMdBorder = CFG.custom.a;
          CFG.theme = 'custom';
          saveCfg(); refreshAll(); renderPage();
        };

        const bgFileInp = h('input', {
          type: 'file', accept: 'image/*', style: 'display:none;',
          on: {
            change: async e => {
              if (e.target.files?.[0]) {
                try { saveBg(await compressBgFile(e.target.files[0])); CFG.useCustomBg = true; saveCfg(); refreshAll(); renderPage(); }
                catch (err) { alert('Không đọc được tệp ảnh này.'); }
              }
            }
          }
        });

        const usingCustomBg = !!(CUSTOM_BG && CFG.useCustomBg !== false);
        const customBgKind = CUSTOM_BG ? (/^https?:\/\//i.test(CUSTOM_BG) ? 'ảnh từ link' : 'ảnh đã tải') : '';

        const bgCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, 'NỀN DỰNG SẴN, TẢI ẢNH & ĐỘ TRONG SUỐT'),
            h('span', { style: 'font-size:9px;opacity:0.8;' }, usingCustomBg ? (customBgKind === 'ảnh từ link' ? 'Ảnh từ link' : 'Ảnh từ máy') : 'Nền có sẵn')
          ),
          h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:6px;' },
            Object.entries(PRESET_BGS).map(([k, obj]) =>
              h('button', {
                className: 'grim-btn' + (!usingCustomBg && CFG.bgPreset === k ? ' on' : ''),
                style: 'font-size:10.5px;padding:5px 6px;', textContent: obj.name,
                on: { click: () => { CFG.useCustomBg = false; CFG.bgPreset = k; saveCfg(); refreshAll(); renderPage(); } }
              })
            )
          ),
          CUSTOM_BG ? h('div', { style: 'margin-bottom:6px;' },
            h('button', {
              className: 'grim-btn' + (usingCustomBg ? ' on' : ''), type: 'button', style: 'width:100%;font-size:10.5px;',
              textContent: usingCustomBg ? `✓ Đang bật ${customBgKind} (bấm để dùng nền sẵn)` : `↺ Bật lại ${customBgKind} đã lưu`,
              on: { click: () => { CFG.useCustomBg = !usingCustomBg; saveCfg(); refreshAll(); renderPage(); } }
            })
          ) : null,
          h('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:6px;' },
            h('button', { className: 'grim-btn on', textContent: 'Tải ảnh nền từ máy...', on: { click: () => bgFileInp.click() } }),
            h('button', { className: 'grim-btn', textContent: 'Xóa ảnh', on: { click: () => { saveBg(''); CFG.useCustomBg = false; saveCfg(); refreshAll(); renderPage(); showToast('Đã xóa ảnh nền đã lưu.'); } } })
          ),
          (() => {
            const bgUrlInp = h('input', {
              className: 'grim-input',
              placeholder: 'Hoặc dán link ảnh nền (URL)...',
              value: /^https?:\/\//i.test(CUSTOM_BG) ? CUSTOM_BG : '',
              on: {
                keydown: e => { if (e.key === 'Enter') applyBgUrl(); }
              }
            });
            const applyBgUrl = () => {
              const u = normImgUrl(bgUrlInp.value);
              if (!u) { showToast('Link ảnh không hợp lệ (cần bắt đầu bằng https://...)'); return; }
              saveBg(u); CFG.useCustomBg = true; saveCfg(); refreshAll(); renderPage();
              showToast('✓ Đã đặt ảnh nền bằng link!');
            };
            return h('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:8px;' },
              bgUrlInp,
              h('button', { className: 'grim-btn on', type: 'button', textContent: 'Áp dụng', on: { click: applyBgUrl } })
            );
          })(),
          !usingCustomBg && CFG.bgPreset === 'none' ? h('div', { style: 'margin-bottom:7px;' },
            h('select', {
              className: 'grim-select',
              on: { change: e => { CFG.bgPattern = e.target.value; saveCfg(); refreshAll(); updateLiveDemo(); } }
            }, ...Object.entries(BG_PATTERNS).map(([k, v]) => h('option', { value: k, selected: CFG.bgPattern === k, textContent: 'Họa tiết: ' + v })))
          ) : null,
          makeStepperRow('💧 Độ đục Box:', () => Math.round(CFG.opacity * 100), v => { CFG.opacity = v / 100; saveCfg(); refreshAll(); updateLiveDemo(); }, 0, 100, 5, v => v + '%'),
          makeStepperRow('🌫️ Độ hiện nền:', () => Math.round(CFG.bgOpacity * 100), v => { CFG.bgOpacity = v / 100; saveCfg(); refreshAll(); updateLiveDemo(); }, 0, 100, 5, v => v + '%'),
          makeStepperRow('🌒 Làm tối ảnh:', () => Math.round(CFG.bgDim * 100), v => { CFG.bgDim = v / 100; saveCfg(); refreshAll(); updateLiveDemo(); }, 0, 80, 5, v => v + '%'),
          makeStepperRow('🫧 Làm mờ nền:', () => Math.round(CFG.bgBlur || 0), v => { CFG.bgBlur = v; saveCfg(); refreshAll(); updateLiveDemo(); }, 0, 20, 1, v => v + 'px'),
          bgFileInp
        );

        bgCard.id = 'grim-sec-bg';

        const themeCard = h('div', { className: 'grim-card', id: 'grim-sec-theme' },
          demoOuter,
          h('div', { className: 'grim-card-title', style: 'margin-top:9px;' },
            h('span', {}, '🕯️ BẢNG MÀU & CHẾ ĐỘ SÁNG / TỐI ĐỘC LẬP'),
            h('div', { style: 'display:flex;gap:4px;' },
              h('button', { className: 'grim-btn', style: 'padding:2px 7px;font-size:10px;', title: 'Hoàn tác giao diện trước đó', textContent: `↩️ Hoàn tác${LOOK_UNDO_STACK.length ? ' (' + LOOK_UNDO_STACK.length + ')' : ''}`, on: { click: () => { if (undoLastLook()) renderPage(); } } }),
              h('button', { className: 'grim-btn on', style: 'padding:2px 8px;font-size:10px;', textContent: '🎲 Random', on: { click: () => { saveLookSnapshot('Random màu'); randCombo(); } } })
            )
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:6px;' },
            [['auto', '🌗 Tự động'], ['light', '☀️ Sáng'], ['dark', '🌙 Tối']].map(([m, lbl]) =>
              h('button', {
                className: 'grim-btn' + (CFG.mode === m ? ' on' : ''), textContent: lbl,
                on: { click: () => { switchColorMode(m); renderPage(); } }
              })
            )
          ),
          h('select', {
            className: 'grim-select',
            on: {
              change: e => {
                saveLookSnapshot('Đổi bảng màu');
                CFG.theme = e.target.value;
                if (CFG.theme !== 'custom') {
                  CFG.customText = ''; CFG.customBold = ''; CFG.customCode = '';
                  CFG.customQuote = ''; CFG.customEm = ''; CFG.customMdBorder = '';
                }
                const gth = THEMES.find(x => x.id === CFG.theme);
                if (gth) {
                  if (gth.defFont) CFG.bodyFont = gth.defFont;
                  if (gth.defHead) CFG.headFont = gth.defHead;
                  if (gth.defCode) CFG.codeFont = gth.defCode;
                }
                if (CFG.fxEnabled) CFG.fxList = [getGrimDefFx(CFG.theme)];
                saveCurrentModeColorOverride();
                saveCfg(); refreshAll(); scanPage(true); renderPage();
              }
            }
          }, ...THEMES.map(t => h('option', { value: t.id, selected: CFG.theme === t.id, textContent: t.name }))),
          h('label', { style: 'display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;cursor:pointer;margin-top:7px;' },
            h('input', { type: 'checkbox', checked: !!CFG.splitModeColors, on: { change: e => { CFG.splitModeColors = e.target.checked; if (CFG.splitModeColors) saveCurrentModeColorOverride(); saveCfg(); renderPage(); } } }),
            h('span', {}, 'Tách riêng màu đã chỉnh cho chế độ Sáng & Tối (tự cân bằng tương phản)')
          )
        );

          skinBodyCards = [h('div', { className: 'grim-pc-2col' }, themeCard, bgCard)];
        }
        bodyBox.append(activeSkinBar, ...skinBodyCards);
      }

      if (activeTab === 'tabTheme') {
        const skinCard = h('div', { className: 'grim-card', id: 'grim-sec-skin' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🎭 CHỌN PHONG CÁCH SKIN (4 TRONG 1 · GỐC GRIMOIRE)'),
            h('div', { style: 'display:flex;gap:4px;' },
              h('button', {
                className: 'grim-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button',
                title: 'Hoàn tác thay đổi giao diện gần nhất', textContent: `↩️${LOOK_UNDO_STACK.length ? ' ' + LOOK_UNDO_STACK.length : ''}`,
                on: { click: () => { if (undoLastLook()) { cleanupSkinArtifacts(); renderPage(); } } }
              })
            )
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:6px;' },
            Object.entries(SKIN_META).map(([skId, meta]) =>
              h('button', {
                className: 'grim-btn' + (CFG.skin === skId ? ' on' : ''), type: 'button',
                style: 'padding:7px 4px;font-size:11px;', textContent: meta.label, title: meta.title,
                on: { click: () => { if (CFG.skin !== skId) { switchSkin(skId); renderPage(); showToast('✓ Đã chuyển sang ' + meta.label); } } }
              })
            )
          ),
          h('div', { style: 'display:flex;justify-content:flex-end;margin-top:7px;' },
            h('button', {
              className: 'grim-btn', style: 'padding:4px 10px;font-size:10.5px;', type: 'button',
              textContent: '🎨 Tùy chỉnh Màu, Khung & Ảnh nền của Skin này →',
              on: { click: () => switchTab('tab1') }
            })
          )
        );

        const mkSegRow = (title, curVal, opts, onPick) => h('div', { style: 'margin-bottom:7px;' },
          h('div', { style: 'font-size:10px;font-weight:800;opacity:0.82;margin-bottom:4px;' }, title),
          h('div', { style: `display:grid;grid-template-columns:repeat(${opts.length},1fr);gap:4px;` },
            opts.map(([v, lbl]) => h('button', {
              className: 'grim-btn' + (curVal === v ? ' on' : ''), type: 'button', style: 'padding:4px 5px;font-size:10.5px;',
              textContent: lbl, on: { click: () => { onPick(v); saveCfg(); refreshAll(); renderPage(); } }
            }))
          )
        );

        const layoutCard = h('div', { className: 'grim-card', id: 'grim-sec-layout' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, `📱 BỐ CỤC PC / MOBILE (Đang dùng: ${getEffectiveLayout().toUpperCase()})`)
          ),
          mkSegRow('Chế độ giao diện:', CFG.uiMode, [['auto', 'Tự động'], ['pc', '🖥️ PC'], ['mobile', '📱 Mobile']], v => { CFG.uiMode = v; }),
          mkSegRow('Mật độ điều khiển:', CFG.density, [['minimal', 'Tối giản'], ['standard', 'Tiêu chuẩn'], ['full', 'Đầy đủ']], v => { CFG.density = v; }),
          mkSegRow('Cỡ nút thao tác:', CFG.ctrlSize, [['standard', 'Tiêu chuẩn'], ['large', 'Lớn (dễ chạm)']], v => { CFG.ctrlSize = v; }),
          mkSegRow('Mức hiệu ứng:', CFG.fxMode, [['auto', 'Tự động'], ['full', 'Đầy đủ'], ['reduced', 'Tiết kiệm pin']], v => { CFG.fxMode = v; }),
          mkSegRow('Tô màu lời thoại (“...”):', CFG.dialogueHighlight, [['always', 'Luôn tô'], ['zen', 'Chỉ khi Zen'], ['off', 'Tắt']], v => { CFG.dialogueHighlight = v; }),
          mkSegRow('Vị trí nút thao tác tin:', CFG.turnActPos || 'tap', [['tap', 'Chạm hiện'], ['top', 'Trên đầu'], ['bottom', 'Ở cuối'], ['both', 'Đầu & cuối']], v => { CFG.turnActPos = v; hideTapTurnBar(); }),
          h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:4px;' },
            h('button', { className: 'grim-btn' + (CFG.showTurnActions !== false ? ' on' : ''), type: 'button', style: 'font-size:10.5px;', textContent: CFG.showTurnActions !== false ? 'Nút thao tác tin: BẬT' : 'Nút thao tác tin: TẮT', on: { click: () => { CFG.showTurnActions = CFG.showTurnActions === false; saveCfg(); syncResponsiveState(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.turnActHover ? ' on' : ''), type: 'button', style: 'font-size:10.5px;', textContent: 'PC: Hover hiện nút', on: { click: () => { CFG.turnActHover = !CFG.turnActHover; saveCfg(); syncResponsiveState(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.readingProgress ? ' on' : ''), type: 'button', style: 'font-size:10.5px;', textContent: 'Thanh tiến độ 2px', on: { click: () => { CFG.readingProgress = !CFG.readingProgress; saveCfg(); syncResponsiveState(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.readingStats ? ' on' : ''), type: 'button', style: 'font-size:10.5px;', textContent: 'Đếm từ & phút đọc', on: { click: () => { CFG.readingStats = !CFG.readingStats; saveCfg(); updateReadingStatsUI(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.compactPrompt ? ' on' : ''), type: 'button', style: 'font-size:10.5px;', textContent: CFG.compactPrompt ? '▬ Thu gọn ô nhập: BẬT' : '▬ Thu gọn ô nhập: TẮT', on: { click: () => { toggleCompactPrompt(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.kaoQuickBtn ? ' on' : ''), type: 'button', style: 'font-size:10.5px;', textContent: CFG.kaoQuickBtn ? 'Nút Shortcut/Kao: BẬT' : 'Nút Shortcut/Kao: TẮT', on: { click: () => { CFG.kaoQuickBtn = !CFG.kaoQuickBtn; saveCfg(); syncKaoQuickBtn(); renderPage(); } } })
          )
        );

        bodyBox.append(skinCard, layoutCard);
      }

      if (activeTab === 'tab2') {
        const curN = getCurrentNames();
        const curA = getCurrentAvatars();
        const isDefName = (curN.u === NAMES_DEF.u && curN.a === NAMES_DEF.a);

        const inpU = h('input', { className: 'grim-input', placeholder: NAMES_DEF.u, value: curN.rawU, on: { input: e => setSessionName('u', e.target.value) } });
        const inpA = h('input', { className: 'grim-input', placeholder: NAMES_DEF.a, value: curN.rawA, on: { input: e => setSessionName('a', e.target.value) } });
        const chkDefName = h('input', {
          type: 'checkbox', checked: isDefName,
          on: { change: e => { if (e.target.checked) { const n = getCurrentNames(); NAMES_DEF = { u: n.u, a: n.a }; Store.set('picoY2K_names_def', NAMES_DEF); refreshAll(); updateVNPromptCast(); } } }
        });

        const makeAvCell = (role, label) => {
          const effUrl = role === 'u' ? curA.u : curA.a;
          const isDefAv = Boolean(effUrl && effUrl === AV_DEF[role]);
          const circle = h('div', { className: 'grim-av-circle' + (effUrl ? '' : ' is-empty'), style: effUrl ? `background-image:url("${effUrl}")` : '' });
          const fileInp = h('input', {
            type: 'file', accept: 'image/*', style: 'display:none;',
            on: { change: async e => { if (e.target.files?.[0]) { setSessionAvatar(role, await compressAvatarFile(e.target.files[0])); renderPage(); } } }
          });
          const chkDefAv = h('input', {
            type: 'checkbox', checked: isDefAv,
            on: { change: e => { const latest = getCurrentAvatars()[role]; AV_DEF[role] = (e.target.checked && latest) ? latest : ''; Store.set('picoY2K_av_def', AV_DEF); refreshAll(); updateVNPromptCast(); renderPage(); } }
          });
          return h('div', { className: 'grim-av-box' },
            circle,
            h('div', { style: 'font-family:var(--font-code);font-size:10.5px;font-weight:700;' }, label),
            h('div', { style: 'display:flex;gap:4px;flex-wrap:wrap;justify-content:center;' },
              h('button', { className: 'grim-btn', style: 'padding:5px 7px;font-size:10.5px;', textContent: 'Chọn ảnh', on: { click: () => fileInp.click() } }),
              h('button', {
                className: 'grim-btn', style: 'padding:5px 7px;font-size:10.5px;', textContent: '🔗 Link',
                on: {
                  click: () => {
                    const cur = /^https?:\/\//i.test(effUrl || '') ? effUrl : '';
                    const raw = prompt(`Dán link ảnh cho ${label} (URL https://...):`, cur);
                    if (raw === null) return;
                    const u = normImgUrl(raw);
                    if (!u) { showToast('⚠️ Link ảnh không hợp lệ!'); return; }
                    setSessionAvatar(role, u);
                    renderPage();
                    showToast(`✓ Đã cập nhật ${label} bằng link!`);
                  }
                }
              }),
              h('button', { className: 'grim-btn', style: 'padding:5px 7px;font-size:10.5px;', textContent: 'Xóa', on: { click: () => { setSessionAvatar(role, ''); if (AV_DEF[role]) { AV_DEF[role] = ''; Store.set('picoY2K_av_def', AV_DEF); } refreshAll(); updateVNPromptCast(); renderPage(); } } })
            ),
            h('label', { style: 'display:flex;align-items:center;gap:4px;font-size:10.5px;cursor:pointer;' }, chkDefAv, h('span', {}, 'Làm mặc định')),
            fileInp
          );
        };

        const castCard = h('div', { className: 'grim-card', id: 'grim-sec-cast' },
          h('div', { className: 'grim-card-title' }, '🪪 TÊN & AVATAR HỘP THOẠI VISUAL NOVEL'),
          h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px;' },
            h('label', { style: 'font-size:11px;font-weight:700;' }, h('span', { style: 'display:block;margin-bottom:3px;' }, 'Tên của bạn (User)'), inpU),
            h('label', { style: 'font-size:11px;font-weight:700;' }, h('span', { style: 'display:block;margin-bottom:3px;' }, 'Tên nhân vật (AI)'), inpA)
          ),
          h('label', { style: 'display:flex;align-items:center;gap:6px;font-size:11px;font-weight:700;cursor:pointer;margin-bottom:8px;' },
            chkDefName, h('span', {}, 'Dùng tên này làm mặc định cho mọi cuộc trò chuyện')
          ),
          h('div', { className: 'grim-av-grid' }, makeAvCell('u', 'Avatar User'), makeAvCell('a', 'Avatar AI')),
          h('div', { style: 'margin-top:10px;' },
            h('div', { style: 'font-size:10.5px;font-weight:800;margin-bottom:5px;opacity:0.85;' }, '📍 VỊ TRÍ HIỂN THỊ AVATAR & TÊN CHAT:'),
            h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;' },
              [['topbar', '📌 Thanh trên'], ['prompt', '💬 Ô nhập VN'], ['none', '🙈 Ẩn gọn']].map(([posId, lbl]) =>
                h('button', {
                  className: 'grim-btn' + (CFG.castPos === posId ? ' on' : ''), type: 'button', textContent: lbl,
                  on: { click: () => { CFG.castPos = posId; saveCfg(); refreshAll(); updateVNPromptCast(); renderPage(); } }
                })
              )
            )
          ),
          !getSkin().hasFramedTurns ? h('div', { style: 'margin-top:8px;' },
            h('button', {
              className: 'grim-btn' + (CFG.showTurnSpeakers ? ' on' : ''), style: 'width:100%;',
              textContent: CFG.showTurnSpeakers ? '👁️ Đang HIỆN nhãn tên nhỏ trên mỗi lượt truyện' : '🙈 Đang ẨN nhãn tên trên mỗi lượt truyện (chỉ giữ chữ thuần)',
              on: { click: () => { CFG.showTurnSpeakers = !CFG.showTurnSpeakers; saveCfg(); refreshAll(); renderPage(); } }
            })
          ) : (getSkin().toggleTurnAvatar ? h('div', { style: 'margin-top:8px;' },
            h('button', {
              className: 'grim-btn' + (getSkin().getTurnAvatarOn() ? ' on' : ''), style: 'width:100%;', type: 'button',
              textContent: getSkin().getTurnAvatarOn() ? '👁️ Avatar khung chat: Đang BẬT' : '🙈 Avatar khung chat: Đang TẮT',
              on: { click: () => { getSkin().toggleTurnAvatar(); saveCfg(); refreshAll(); renderPage(); } }
            })
          ) : null)
        );

        const profList = h('div', { style: 'display:flex;flex-direction:column;gap:5px;max-height:175px;overflow-y:auto;' });
        const fillProfiles = () => {
          profList.replaceChildren();
          if (!PROFILES.length) {
            profList.append(h('div', { style: 'font-size:11px;opacity:0.72;text-align:center;padding:8px 0;' }, 'Chưa lưu bộ hồ sơ nào — bấm “+ Lưu bộ hiện tại” để đổi 1 chạm khi chuyển truyện!'));
            return;
          }
          PROFILES.forEach((pf, idx) => {
            const avMini = h('span', {
              style: `width:26px;height:26px;border-radius:6px;flex:none;background-color:${bookPage};border:1.5px solid ${P.acc};background-size:cover;background-position:center;` + (pf.avA ? `background-image:url("${pf.avA}");` : '')
            });
            profList.append(h('div', {
              style: `display:flex;align-items:center;gap:7px;padding:6px 7px;border-radius:7px;border:1px solid ${bookLine};background:${bookPage};`
            },
              avMini,
              h('div', { style: 'flex:1;min-width:0;' },
                h('div', { style: 'font-size:11.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' }, pf.title),
                h('div', { style: 'font-size:9.5px;opacity:0.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' }, `${pf.u} ↔ ${pf.a}`)
              ),
              h('button', {
                className: 'grim-btn on', style: 'padding:3px 8px;font-size:10px;flex:none;', type: 'button', textContent: 'Dùng',
                on: {
                  click: () => {
                    const id = getChatId();
                    NAMES_MAP[id] = { u: pf.u || '', a: pf.a || '' };
                    AV_MAP[id] = { u: pf.avU || '', a: pf.avA || '' };
                    Store.set('picoY2K_names_map', NAMES_MAP);
                    Store.set('picoY2K_av_map', AV_MAP);
                    refreshAll(); updateVNPromptCast(); renderPage();
                    showToast(`✓ Đã áp dụng hồ sơ: ${pf.title}`);
                  }
                }
              }),
              h('button', {
                className: 'grim-btn', style: 'padding:3px 6px;font-size:10px;flex:none;', type: 'button', textContent: '✕',
                on: {
                  click: () => {
                    PROFILES.splice(idx, 1);
                    saveProfiles(); fillProfiles();
                  }
                }
              })
            ));
          });
        };
        fillProfiles();

        const profileCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, `📚 THƯ VIỆN HỒ SƠ (${PROFILES.length})`),
            h('button', {
              className: 'grim-btn on', style: 'padding:2px 8px;font-size:10px;', type: 'button', textContent: '+ Lưu bộ hiện tại',
              on: {
                click: () => {
                  const n = getCurrentNames();
                  const a = getCurrentAvatars();
                  const defTitle = `${n.a} & ${n.u}`;
                  const title = prompt('Đặt tên cho bộ hồ sơ này:', defTitle);
                  if (!title || !title.trim()) return;
                  PROFILES.unshift({ id: 'p' + Date.now(), title: title.trim().slice(0, 48), u: n.u, a: n.a, avU: a.u || '', avA: a.a || '' });
                  if (PROFILES.length > 24) PROFILES.length = 24;
                  saveProfiles(); renderPage();
                  showToast(`✓ Đã lưu hồ sơ: ${title.trim()}`);
                }
              }
            })
          ),
          h('label', { style: 'display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;cursor:pointer;margin-bottom:7px;' },
            h('input', { type: 'checkbox', checked: !!CFG.autoSaveProfile, on: { change: e => { CFG.autoSaveProfile = e.target.checked; saveCfg(); } } }),
            'Tự lưu hồ sơ khi đổi cặp Tên + Avatar mới (không ghi đè hồ sơ trùng tên)'
          ),
          profList
        );

        bodyBox.append(castCard, profileCard);
      }

      if (activeTab === 'tab3') {
        let openFontMenu = '';
        let activePartTab = 'quote';

        const makeFontDropdown = (group, label, cfgKey) => {
          const curObj = getFontObj(group, CFG[cfgKey]);
          const wrap = h('div', { className: 'grim-fdd' });
          const chev = h('span', {}, '⌄');
          const curNameEl = h('span', { className: 'grim-fdd-name', style: `font-family:${curObj.stack} !important;` }, curObj.name);
          const curKindEl = h('span', {}, curObj.kind || '');
          const listEl = h('div', { className: 'grim-fdd-list' });

          const fillOpts = () => {
            listEl.replaceChildren(...FONTS[group].map(f => {
              const isSel = CFG[cfgKey] === f.id;
              return h('button', {
                className: 'grim-fdd-opt' + (isSel ? ' is-on' : ''), type: 'button',
                on: {
                  click: () => {
                    CFG[cfgKey] = f.id;
                    if (group === 'body') CFG.cat.userPickedFont = true;
                    else if (group === 'head') CFG.cat.userPickedHeadFont = true;
                    else if (group === 'code') CFG.cat.userPickedCodeFont = true;
                    saveCfg(); refreshAll();
                    curNameEl.textContent = f.name;
                    curNameEl.setAttribute('style', `font-family:${f.stack} !important;`);
                    curKindEl.textContent = f.kind || '';
                    wrap.classList.remove('is-open');
                    chev.textContent = '⌄';
                    openFontMenu = '';
                    fillOpts();
                  }
                }
              },
                h('span', { style: `font-family:${f.stack} !important;font-size:13.5px;` }, (isSel ? '♥ ' : '') + f.name),
                f.kind ? h('small', {}, f.kind) : null
              );
            }));
          };

          const trig = h('button', {
            className: 'grim-fdd-trig', type: 'button',
            on: {
              click: () => {
                const willOpen = !wrap.classList.contains('is-open');
                bodyBox.querySelectorAll('.grim-fdd.is-open').forEach(x => {
                  x.classList.remove('is-open');
                  const c = x.querySelector('.grim-fdd-chev');
                  if (c) c.textContent = '⌄';
                });
                if (willOpen) {
                  loadFontGroup(group);
                  fillOpts();
                  wrap.classList.add('is-open');
                  chev.textContent = '⌃';
                  openFontMenu = group;
                } else {
                  openFontMenu = '';
                }
              }
            }
          },
            curNameEl,
            h('span', { className: 'grim-fdd-meta' }, curKindEl, h('span', { className: 'grim-fdd-chev' }, chev))
          );

          wrap.append(h('span', { className: 'grim-fdd-lbl' }, label), trig, listEl);
          return wrap;
        };

        const previewBox = h('div', { className: 'grim-preview' },
          h('h4', { style: `margin:0 0 6px 0;font-family:var(--font-display);color:${P.boldCol};` }, 'Chương I · Dưới Ánh Trăng Bạc'),
          h('p', { style: 'margin:0 0 6px 0;' },
            'Cô gấp sách lại: ',
            h('span', { className: 'pico-quote' }, '“Đi dạo một chút nhé?”'), ' ',
            h('strong', {}, 'Điểm nhấn quan trọng.'), ' ',
            h('em', {}, 'Gió đêm khẽ lay trang sách.')
          ),
          h('p', { style: 'margin:0;' }, 'Tiếng Việt: ắ ằ ẳ ẵ ặ ơ ư đ · ', h('code', { className: 'pico-inline-code' }, 'status = "READY"'))
        );

        const emphQuickList = [
          ['none', 'Không'],
          ['simple', 'Đơn giản'],
          ['pill', 'Bo tròn'],
          ['strip', 'Dạ quang'],
          ['pencil', 'Bút chì'],
          ['bracket', 'Ngoặc [ ]'],
          ['underline_dots', 'Gạch chấm'],
          ['doodle_box', 'Nét đứt'],
          ['double_box', 'Viền đôi'],
          ['flag', 'Dải cờ']
        ];

        const fontCard = h('div', { className: 'grim-card', id: 'grim-sec-font' },
          h('div', { className: 'grim-card-title' }, 'FONT CHỮ & KIỂU NHẤN MẠNH'),
          makeFontDropdown('body', 'Nội dung (body)', 'bodyFont'),
          makeFontDropdown('head', 'Tiêu đề (heading)', 'headFont'),
          makeFontDropdown('code', 'Ô Code & Nút nhỏ (code)', 'codeFont'),
          h('div', { style: 'margin-top:8px;' },
            makeStepperRow('Cỡ chữ:', () => CFG.fontSize, v => { CFG.fontSize = v; saveCfg(); refreshAll(); }, 11, 22, 0.5, v => v + 'px'),
            makeStepperRow('Cỡ chữ ô Code:', () => Math.round((typeof CFG.codeFontScale === 'number' ? CFG.codeFontScale : 0.80) * 100), v => { CFG.codeFontScale = clamp(v / 100, 0.65, 1); saveCfg(); refreshAll(); }, 65, 100, 5, v => `${v}% (${Math.round(CFG.fontSize * v / 10) / 10}px)`),
            makeStepperRow('Giãn dòng:', () => CFG.lineHeight, v => { CFG.lineHeight = v; saveCfg(); refreshAll(); }, 1.3, 2.3, 0.05, v => v.toFixed(2)),
            makeStepperRow('Khoảng chữ:', () => CFG.letterSpacing || 0, v => { CFG.letterSpacing = v; saveCfg(); refreshAll(); }, -0.5, 2.5, 0.1, v => v.toFixed(1) + 'px')
          ),
          h('div', { style: 'margin-top:8px;' },
            h('div', { className: 'grim-fdd-lbl' }, 'Kiểu nhấn mạnh chung:'),
            h('div', { className: 'grim-pill-grid' },
              ...emphQuickList.map(([ek, elbl]) => h('button', {
                className: 'grim-pill-opt' + (CFG.emphStyle === ek ? ' is-on' : ''), type: 'button', textContent: elbl,
                on: { click: () => { CFG.emphStyle = ek; saveCfg(); refreshAll(); renderPage(); } }
              }))
            )
          ),
          previewBox
        );

        const DARK_SWATCHES = [
          '#FFFBFF', '#F1EDF7', '#E8FDFF', '#FFF7D6', '#F1DABF', '#F6E0B6',
          '#FFF2B2', '#FFE08A', '#E7CB9C', '#E0C58F', '#D9CBC2', '#A8C6E7',
          '#70C6E2', '#A6BCC9', '#BBCFFF', '#B9C0FF', '#C8B6FF', '#C6B6DD',
          '#E7C6FF', '#FFD6FF', '#F9B4CE', '#F28B82', '#E06C68', '#6EE7B7'
        ];
        const LIGHT_SWATCHES = [
          '#1E202C', '#362417', '#2A123F', '#3D1534', '#112250', '#3E4B8E',
          '#3C5070', '#364958', '#0F766E', '#2E6B52', '#5A7538', '#7F1D1A',
          '#9E3A5A', '#8C4F79', '#4B1F6F', '#5B459E', '#2D6A8E', '#745C4E',
          '#8A5A1E', '#9A4A2E', '#A63A66', '#6D559E', '#6B5E58', '#2C3533'
        ];

        function openSimpleColorPicker(cfgKeyOrFn, curHex, labelTxt, onReset, previewOpts = null) {
          const oldCp = document.getElementById('grim-cp-modal');
          if (oldCp) oldCp.remove();
          const setVal = typeof cfgKeyOrFn === 'function' ? cfgKeyOrFn : (v => { CFG[cfgKeyOrFn] = v; });
          const darkNow = isDarkActive();
          const pMode = (previewOpts && previewOpts.mode) || 'text';
          const swatches = darkNow ? DARK_SWATCHES : LIGHT_SWATCHES;
          let [curH, curS, curL] = hexToHsl(curHex || (darkNow ? '#F1EDF7' : '#241F2E'));
          const lMin = pMode === 'part_bg' ? (darkNow ? 34 : 26) : (darkNow ? 58 : 22);
          const lMax = pMode === 'part_bg' ? (darkNow ? 88 : 82) : (darkNow ? 91 : 52);
          let tonePct = clamp(Math.round(((curL - lMin) / Math.max(1, lMax - lMin)) * 100), 0, 100);
          let activeHex = (curHex || '#F1EDF7').toUpperCase();

          const sampleTextStr = (previewOpts && previewOpts.sampleText) || '“Cậu vẫn ổn chứ?”';
          const sampleSpan = h('span', {}, sampleTextStr);
          const prevSample = h('div', {
            style: `padding:11px 12px;border-radius:8px;text-align:center;font-size:14px;line-height:1.6;background:${P.bgCard || (darkNow ? '#141320' : '#FAF6EE')};border:1.5px solid ${bookLine};color:${P.text};`
          },
            h('span', { style: 'font-size:11.5px;opacity:0.75;margin-right:6px;' }, 'Xem thử:'),
            sampleSpan
          );

          function renderPickerPreview(hex) {
            sampleSpan.style.cssText = '';
            if (pMode === 'part_bg' || pMode === 'part_fg') {
              const effSt = (previewOpts && previewOpts.effStyle) || 'pill';
              const partK = (previewOpts && previewOpts.partKey) || 'quote';
              const cMode = (previewOpts && previewOpts.colorMode) || 'both';
              const fgCol = pMode === 'part_fg' ? hex : (cMode === 'bg' ? P.text : ((previewOpts && previewOpts.fgHex) || P.text));
              const bgCol = pMode === 'part_bg' ? hex : ((previewOpts && previewOpts.bgHex) || hex);
              const alpha = clamp(((previewOpts && previewOpts.bgAlpha) || (partK === 'em' ? 18 : 22)) / 100, 0.06, 0.72);
              const hlCol = rgba(bgCol, alpha);
              const hlSoft = rgba(bgCol, clamp(alpha * 0.55, 0.08, 0.44));
              sampleSpan.style.color = fgCol;
              sampleSpan.style.fontWeight = partK === 'bold' ? '700' : (partK === 'quote' ? String((previewOpts && previewOpts.weight) || 600) : '400');
              sampleSpan.style.fontStyle = partK === 'em' ? 'italic' : 'normal';
              if (effSt === 'pill') {
                sampleSpan.style.background = hlCol;
                sampleSpan.style.padding = '2px 9px';
                sampleSpan.style.borderRadius = '999px';
              } else if (effSt === 'strip') {
                const top = partK === 'bold' ? '18%' : (partK === 'quote' ? '54%' : '60%');
                const bot = partK === 'bold' ? '88%' : '94%';
                sampleSpan.style.background = `linear-gradient(transparent ${top}, ${hlCol} ${top} ${bot}, transparent ${bot})`;
                sampleSpan.style.padding = '1px 6px';
                sampleSpan.style.borderRadius = '4px';
              } else if (effSt === 'pencil') {
                if (partK === 'bold') {
                  sampleSpan.style.padding = '1px 8px';
                  sampleSpan.style.border = `1.7px solid ${rgba(bgCol, 0.88)}`;
                  sampleSpan.style.borderRadius = '255px 22px 225px 22px / 22px 225px 22px 255px';
                  sampleSpan.style.background = hlSoft;
                } else if (partK === 'quote') {
                  sampleSpan.style.padding = '0 3px 3px 3px';
                  sampleSpan.style.backgroundImage = `linear-gradient(178.5deg, transparent 36%, ${rgba(bgCol, 0.88)} 40%, ${rgba(bgCol, 0.88)} 56%, transparent 60%), linear-gradient(181.5deg, transparent 58%, ${rgba(bgCol, 0.48)} 62%, ${rgba(bgCol, 0.48)} 76%, transparent 80%)`;
                  sampleSpan.style.backgroundRepeat = 'no-repeat';
                  sampleSpan.style.backgroundSize = '100% 6px, 94% 6px';
                  sampleSpan.style.backgroundPosition = '0 100%, 40% 100%';
                } else {
                  sampleSpan.style.textDecoration = `underline wavy ${rgba(bgCol, 0.9)} 1.5px`;
                  sampleSpan.style.textUnderlineOffset = '4px';
                }
              } else if (effSt === 'bracket') {
                const bw = partK === 'bold' ? '2.2px solid' : (partK === 'quote' ? '1.6px solid' : '1.4px dashed');
                sampleSpan.style.padding = '1px 7px';
                sampleSpan.style.borderLeft = `${bw} ${rgba(bgCol, 0.88)}`;
                sampleSpan.style.borderRight = `${bw} ${rgba(bgCol, 0.88)}`;
                sampleSpan.style.borderRadius = '3px';
                sampleSpan.style.background = hlSoft;
              } else if (effSt === 'underline_dots') {
                sampleSpan.style.padding = '0 3px 2px';
                sampleSpan.style.borderBottom = partK === 'bold' ? `1.8px solid ${rgba(bgCol, 0.9)}` : (partK === 'quote' ? `1.6px dotted ${rgba(bgCol, 0.88)}` : `1.4px dashed ${rgba(bgCol, 0.82)}`);
              } else if (effSt === 'doodle_box') {
                sampleSpan.style.background = hlCol;
                sampleSpan.style.padding = '2px 7px';
                sampleSpan.style.border = `1.3px ${partK === 'em' ? 'dotted' : 'dashed'} ${rgba(bgCol, 0.88)}`;
                sampleSpan.style.borderRadius = '6px';
              } else if (effSt === 'double_box') {
                if (partK === 'bold') {
                  sampleSpan.style.padding = '1px 7px';
                  sampleSpan.style.border = `3px double ${rgba(bgCol, 0.9)}`;
                  sampleSpan.style.borderRadius = '3px';
                  sampleSpan.style.background = hlSoft;
                } else {
                  sampleSpan.style.padding = '0 5px';
                  sampleSpan.style.borderBottom = `3px double ${rgba(bgCol, 0.85)}`;
                }
              } else if (effSt === 'flag') {
                const lw = partK === 'bold' ? '4px' : (partK === 'quote' ? '3px' : '2.5px');
                sampleSpan.style.padding = '2px 8px 2px 6px';
                sampleSpan.style.background = hlCol;
                sampleSpan.style.borderLeft = `${lw} solid ${rgba(bgCol, 0.9)}`;
                sampleSpan.style.borderRadius = '2px 6px 6px 2px';
              }
            } else if (pMode === 'code') {
              sampleSpan.style.fontFamily = 'var(--font-code)';
              sampleSpan.style.fontSize = '12.5px';
              sampleSpan.style.fontWeight = '700';
              sampleSpan.style.color = hex;
              sampleSpan.style.background = rgba(hex, darkNow ? 0.16 : 0.11);
              sampleSpan.style.border = `1.3px solid ${rgba(hex, 0.58)}`;
              sampleSpan.style.borderRadius = '5px';
              sampleSpan.style.padding = '2px 8px';
            } else if (pMode === 'border') {
              sampleSpan.style.color = P.text;
              sampleSpan.style.border = `2px solid ${hex}`;
              sampleSpan.style.borderRadius = '6px';
              sampleSpan.style.padding = '3px 10px';
              sampleSpan.style.display = 'inline-block';
            } else {
              sampleSpan.style.color = hex;
              sampleSpan.style.fontWeight = '700';
            }
          }
          renderPickerPreview(activeHex);

          const hexInp = h('input', {
            className: 'grim-input', value: activeHex, maxLength: 7, style: 'font-family:var(--font-code);text-transform:uppercase;text-align:center;',
            on: {
              input: e => {
                const v = e.target.value.trim();
                if (/^#[0-9A-Fa-f]{6}$/.test(v)) {
                  activeHex = v.toUpperCase();
                  const [nh, , nl] = hexToHsl(activeHex);
                  curH = nh; hueRng.value = curH;
                  tonePct = clamp(Math.round(((nl - lMin) / Math.max(1, lMax - lMin)) * 100), 0, 100);
                  toneRng.value = tonePct;
                  applyPicked(activeHex, false);
                }
              }
            }
          });

          const hueRng = h('input', {
            type: 'range', className: 'grim-cp-hue', min: 0, max: 359, value: curH,
            on: { input: e => { curH = parseInt(e.target.value, 10) || 0; computeFromSliders(); } }
          });

          const toneRng = h('input', {
            type: 'range', className: 'grim-cp-tone', min: 0, max: 100, value: tonePct,
            on: { input: e => { tonePct = parseInt(e.target.value, 10) || 0; computeFromSliders(); } }
          });

          const toneLabel = h('span', { style: 'font-family:var(--font-code);font-size:10px;opacity:0.85;' }, tonePct + '%');
          const swBtns = [];

          function updateToneTrack() {
            const cDeep = hslToHex(curH, darkNow ? 84 : 78, lMin);
            const cPastel = hslToHex(curH, darkNow ? 48 : 44, lMax);
            toneRng.style.setProperty('background', `linear-gradient(90deg, ${cDeep} 0%, ${cPastel} 100%)`, 'important');
          }

          function applyPicked(hex, syncInp = true) {
            activeHex = hex.toUpperCase();
            setVal(activeHex);
            saveCfg();
            refreshAll();
            renderPickerPreview(activeHex);
            if (syncInp) hexInp.value = activeHex;
            toneLabel.textContent = tonePct + '%';
            updateToneTrack();
            swBtns.forEach(b => b.classList.toggle('is-on', b.dataset.hex === activeHex));
          }

          function computeFromSliders() {
            const t = tonePct / 100;
            const sat = Math.round(darkNow ? (84 - t * 36) : (78 - t * 34));
            const lit = Math.round(lMin + t * (lMax - lMin));
            applyPicked(hslToHex(curH, sat, lit), true);
          }

          const swGrid = h('div', { className: 'grim-cp-swatches' },
            ...swatches.map(col => {
              const btn = h('button', {
                className: 'grim-cp-sw' + (col.toUpperCase() === activeHex ? ' is-on' : ''),
                type: 'button', title: col, 'data-hex': col.toUpperCase(),
                style: `background:${col} !important;`,
                on: {
                  click: () => {
                    const [nh, , nl] = hexToHsl(col);
                    curH = nh; hueRng.value = curH;
                    tonePct = clamp(Math.round(((nl - lMin) / Math.max(1, lMax - lMin)) * 100), 0, 100);
                    toneRng.value = tonePct;
                    applyPicked(col, true);
                  }
                }
              });
              swBtns.push(btn);
              return btn;
            })
          );

          updateToneTrack();

          const cpModal = h('div', { id: 'grim-cp-modal', className: 'grim-submodal-backdrop open', 'data-pico': '1' },
            h('div', { className: 'grim-book-shell', style: 'width:min(380px,94vw);' },
              h('div', { className: 'grim-book-cover' },
                h('div', { className: 'grim-book-page' },
                  h('div', { className: 'grim-page-head' },
                    h('span', {}, `Chọn màu: ${labelTxt} (${darkNow ? 'Nền tối' : 'Nền sáng'})`),
                    h('button', { className: 'grim-close-x', textContent: '×', on: { click: () => { cpModal.remove(); renderPage(); } } })
                  ),
                  h('div', { className: 'grim-page-body' },
                    prevSample,
                    h('div', { style: 'font-size:10.5px;font-weight:800;opacity:0.85;' }, `CHỌN NHANH 1 CHẠM (${darkNow ? 'Nền tối' : 'Nền sáng'}):`),
                    swGrid,
                    h('div', { className: 'grim-card', style: 'display:flex;flex-direction:column;gap:8px;' },
                      h('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
                        h('span', { style: 'font-size:11px;font-weight:700;' }, 'Tông màu'),
                        hueRng
                      ),
                      h('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
                        h('div', { style: 'display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:700;' },
                          h('span', {}, 'Đậm ↔ Nhạt (Pastel)'),
                          toneLabel
                        ),
                        toneRng
                      ),
                      h('div', { style: 'display:flex;gap:6px;align-items:center;' },
                        h('span', { style: 'font-size:11px;font-weight:700;flex:none;' }, 'Mã #HEX:'),
                        hexInp,
                        h('button', {
                          className: 'grim-btn', style: 'flex:none;', type: 'button', textContent: 'Mặc định',
                          on: { click: () => { if (onReset) onReset(); else setVal(''); saveCfg(); refreshAll(); cpModal.remove(); renderPage(); } }
                        })
                      )
                    )
                  ),
                  h('div', { className: 'grim-page-foot' },
                    h('button', { className: 'grim-save-btn', type: 'button', textContent: '✓ Xong', on: { click: () => { cpModal.remove(); renderPage(); } } })
                  )
                )
              )
            )
          );
          cpModal.addEventListener('pointerdown', e => { if (e.target === cpModal) { cpModal.remove(); renderPage(); } });
          document.body.append(cpModal);
        }

        // Khu vực tinh chỉnh màu & kiểu nhấn mạnh riêng từng phần (giống ô Kiểu nhấn mạnh chung + Chỉ tô nền / Tô cả hai)
        const ps = CFG.partStyle || (CFG.partStyle = JSON.parse(JSON.stringify(DEFAULT_CFG.partStyle)));
        const partBody = h('div', { style: 'display:flex;flex-direction:column;gap:7px;margin-top:6px;' });
        const partTabs = {};

        const renderPartEditor = () => {
          Object.entries(partTabs).forEach(([k, btn]) => btn.classList.toggle('on', k === activePartTab));
          partBody.replaceChildren();
          const curP = ps[activePartTab];
          const isQ = activePartTab === 'quote';
          const fgKey = isQ ? 'customQuote' : (activePartTab === 'bold' ? 'customBold' : 'customEm');
          const fgVal = isQ ? P.quoteCol : (activePartTab === 'bold' ? P.boldCol : P.emCol);
          const partLbl = isQ ? 'Lời thoại "..."' : (activePartTab === 'bold' ? 'Chữ đậm **' : 'Chữ nghiêng *');
          const bgVal = curP.bg || fgVal;
          const curStyleVal = curP.style || 'inherit';
          const effStyle = curStyleVal === 'inherit' ? (CFG.emphStyle || 'simple') : curStyleVal;
          const isTwoColor = effStyle !== 'none' && effStyle !== 'simple';
          const cMode = curP.colorMode === 'bg' ? 'bg' : 'both';

          const partStyleOpts = [['inherit', 'Theo kiểu chung'], ...emphQuickList];

          partBody.append(
            h('div', { className: 'grim-pill-grid' },
              ...partStyleOpts.map(([sk, slbl]) => h('button', {
                className: 'grim-pill-opt' + (curStyleVal === sk ? ' is-on' : ''), type: 'button', textContent: slbl,
                on: { click: () => { curP.style = sk; saveCfg(); refreshAll(); renderPartEditor(); } }
              }))
            )
          );

          if (effStyle === 'none') {
            partBody.append(h('div', { style: 'font-size:10.5px;opacity:0.74;' }, 'Đang để chế độ Không (giữ nguyên màu nội dung, không tô nhấn mạnh).'));
          } else if (effStyle === 'simple') {
            partBody.append(
              h('button', {
                className: 'grim-cp-chip', type: 'button',
                on: { click: () => openSimpleColorPicker(fgKey, fgVal, `Màu chữ · ${partLbl}`, null, { mode: 'part_fg', partKey: activePartTab, effStyle: 'simple', colorMode: 'both', fgHex: fgVal, bgHex: bgVal, bgAlpha: curP.bgAlpha, weight: curP.weight, sampleText: isQ ? '“Cậu vẫn ổn chứ?”' : (activePartTab === 'bold' ? 'Khoảnh khắc định mệnh' : 'Tiếng thở dài khẽ vang lên.') }) }
              },
                h('span', { className: 'grim-cp-dot', style: `background:${fgVal} !important;` }),
                h('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }, `Màu chữ (${partLbl})`)
              )
            );
          } else if (isTwoColor) {
            partBody.append(
              h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:5px;' },
                h('button', {
                  className: 'grim-btn' + (cMode === 'bg' ? ' on' : ''), type: 'button', style: 'padding:4px 6px;font-size:10.5px;',
                  textContent: 'Chỉ tô nền (chữ gốc)',
                  on: { click: () => { curP.colorMode = 'bg'; saveCfg(); refreshAll(); renderPartEditor(); } }
                }),
                h('button', {
                  className: 'grim-btn' + (cMode === 'both' ? ' on' : ''), type: 'button', style: 'padding:4px 6px;font-size:10.5px;',
                  textContent: 'Tô cả hai (chữ + nền)',
                  on: { click: () => { curP.colorMode = 'both'; saveCfg(); refreshAll(); renderPartEditor(); } }
                })
              )
            );

            const bgLabel = (effStyle === 'underline_dots' || (effStyle === 'pencil' && activePartTab !== 'bold')) ? 'Màu gạch / viền' : 'Màu nền / viền';
            const colRow = h('div', { style: `display:grid;grid-template-columns:${cMode === 'both' ? '1fr 1fr' : '1fr'};gap:6px;` });
            if (cMode === 'both') {
              colRow.append(h('button', {
                className: 'grim-cp-chip', type: 'button',
                on: { click: () => openSimpleColorPicker(fgKey, fgVal, `Màu chữ · ${partLbl}`, null, { mode: 'part_fg', partKey: activePartTab, effStyle, colorMode: cMode, fgHex: fgVal, bgHex: bgVal, bgAlpha: curP.bgAlpha, weight: curP.weight, sampleText: isQ ? '“Cậu vẫn ổn chứ?”' : (activePartTab === 'bold' ? 'Khoảnh khắc định mệnh' : 'Tiếng thở dài khẽ vang lên.') }) }
              },
                h('span', { className: 'grim-cp-dot', style: `background:${fgVal} !important;` }),
                h('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }, 'Màu chữ')
              ));
            }
            colRow.append(h('button', {
              className: 'grim-cp-chip', type: 'button',
              on: { click: () => openSimpleColorPicker(v => { curP.bg = v; }, bgVal, `${bgLabel} · ${partLbl}`, () => { curP.bg = ''; }, { mode: 'part_bg', partKey: activePartTab, effStyle, colorMode: cMode, fgHex: fgVal, bgHex: bgVal, bgAlpha: curP.bgAlpha, weight: curP.weight, sampleText: isQ ? '“Cậu vẫn ổn chứ?”' : (activePartTab === 'bold' ? 'Khoảnh khắc định mệnh' : 'Tiếng thở dài khẽ vang lên.') }) }
            },
              h('span', { className: 'grim-cp-dot', style: `background:${bgVal} !important;` }),
              h('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }, bgLabel)
            ));
            partBody.append(colRow);

            if (!['underline_dots'].includes(effStyle) && !(effStyle === 'pencil' && activePartTab !== 'bold')) {
              partBody.append(makeStepperRow('Độ đậm nền:', () => curP.bgAlpha || 22, v => { curP.bgAlpha = v; saveCfg(); refreshAll(); }, 8, 60, 4, v => v + '%'));
            }
          }

          if (isQ) {
            const wOpts = [[400, 'Thường'], [500, 'Vừa'], [600, 'Hơi đậm'], [700, 'In đậm']];
            partBody.append(
              h('div', {},
                h('div', { className: 'grim-fdd-lbl' }, 'In đậm cho lời thoại "...":'),
                h('div', { style: 'display:grid;grid-template-columns:repeat(4,1fr);gap:4px;' },
                  ...wOpts.map(([wv, wlbl]) => h('button', {
                    className: 'grim-btn' + ((curP.weight || 600) === wv ? ' on' : ''), type: 'button', style: 'padding:4px 4px;font-size:10px;',
                    textContent: wlbl,
                    on: { click: () => { curP.weight = wv; saveCfg(); refreshAll(); renderPartEditor(); } }
                  }))
                )
              )
            );
          }
        };

        [['quote', 'Lời thoại "..."'], ['bold', 'Chữ đậm **'], ['em', 'Chữ nghiêng *']].forEach(([pk, plbl]) => {
          partTabs[pk] = h('button', {
            className: 'grim-btn' + (pk === activePartTab ? ' on' : ''), type: 'button', style: 'padding:4px 5px;font-size:10.5px;',
            textContent: plbl,
            on: { click: () => { activePartTab = pk; renderPartEditor(); } }
          });
        });
        renderPartEditor();

        const textColorCard = h('div', { className: 'grim-card', id: 'grim-sec-colors' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, `MÀU & KIỂU TỪNG PHẦN (${P.dark ? 'Nền tối' : 'Nền sáng'})`),
            h('div', { style: 'display:flex;gap:4px;' },
              h('button', {
                className: 'grim-btn', type: 'button', style: 'padding:2px 6px;font-size:9.5px;', textContent: 'Theo chung',
                on: {
                  click: () => {
                    for (const pk of ['quote', 'bold', 'em']) {
                      ps[pk].style = 'inherit';
                      ps[pk].colorMode = 'both';
                      ps[pk].bg = '';
                    }
                    saveCfg(); refreshAll(); renderPage();
                  }
                }
              }),
              h('button', {
                className: 'grim-btn', type: 'button', style: 'padding:2px 6px;font-size:9.5px;', textContent: 'Mặc định',
                on: {
                  click: () => {
                    CFG.emphStyle = 'simple';
                    CFG.customText = ''; CFG.customBold = ''; CFG.customCode = ''; CFG.customQuote = ''; CFG.customEm = ''; CFG.customMdBorder = '';
                    CFG.partStyle = JSON.parse(JSON.stringify(DEFAULT_CFG.partStyle));
                    saveCfg(); refreshAll(); renderPage();
                  }
                }
              })
            )
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:4px;' }, partTabs.quote, partTabs.bold, partTabs.em),
          partBody,
          h('div', { style: `margin-top:8px;padding-top:7px;border-top:1px dashed ${bookLine};` },
            h('div', { className: 'grim-fdd-lbl' }, 'Màu chung khác:'),
            h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;' },
              [
                ['customText', P.text, 'Nội dung'],
                ['customCode', P.codeCol, 'Ô `Code`'],
                ['customMdBorder', P.mdBorder, 'Viền MD']
              ].map(([cfgKey, curCol, lbl]) =>
                h('button', {
                  className: 'grim-cp-chip', type: 'button',
                  on: { click: () => openSimpleColorPicker(cfgKey, curCol, lbl, null, cfgKey === 'customCode' ? { mode: 'code', sampleText: 'HP: 95/100' } : (cfgKey === 'customMdBorder' ? { mode: 'border', sampleText: 'Khung Markdown' } : { mode: 'text', sampleText: '“Cậu vẫn ổn chứ?”' })) }
                },
                  h('span', { className: 'grim-cp-dot', style: `background:${curCol} !important;` }),
                  h('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }, lbl)
                )
              )
            )
          )
        );

        bodyBox.append(fontCard, textColorCard);
      }

      if (activeTab === 'tabAudio') {
        const soundCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🔔 ÂM BÁO 3 GIAI ĐOẠN'),
            h('button', {
              className: 'grim-btn' + (CFG.soundOn ? ' on' : ''), style: 'padding:2px 8px;font-size:10px;', 'data-grim-nosnd': '1',
              textContent: CFG.soundOn ? 'Đang BẬT' : 'Đang TẮT',
              on: { click: () => { CFG.soundOn = !CFG.soundOn; if (CFG.soundOn) playSound('ui'); saveCfg(); renderPage(); } }
            })
          ),
          h('div', { style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:5px;margin-bottom:8px;' },
            Object.entries(SOUND_ITEMS).map(([k, lbl], idx, arr) =>
              h('button', {
                className: 'grim-btn' + (CFG.soundType === k ? ' on' : ''),
                style: 'font-size:10.5px;' + (arr.length % 2 === 1 && idx === arr.length - 1 ? 'grid-column:1/-1;' : ''),
                'data-grim-nosnd': '1', textContent: lbl,
                on: { click: () => { CFG.soundType = k; CFG.soundOn = true; playSound('ui'); setTimeout(() => playSound('finish'), 170); saveCfg(); renderPage(); } }
              })
            )
          ),
          makeStepperRow('🔊 Âm lượng chuông:', () => Math.round((typeof CFG.soundVol === 'number' ? CFG.soundVol : 0.85) * 100), v => { CFG.soundVol = v / 100; saveCfg(); }, 0, 100, 5, v => v + '%'),
          h('div', { style: 'display:grid;grid-template-columns:repeat(4,1fr);gap:5px;' },
            h('button', { className: 'grim-btn', type: 'button', 'data-grim-nosnd': '1', textContent: '▶ Phím', on: { click: () => { CFG.soundOn = true; playSound('ui'); } } }),
            h('button', { className: 'grim-btn', type: 'button', 'data-grim-nosnd': '1', textContent: '▶ Gửi', on: { click: () => { CFG.soundOn = true; playSound('send'); } } }),
            h('button', { className: 'grim-btn', type: 'button', 'data-grim-nosnd': '1', textContent: '▶ Nghĩ', on: { click: () => { CFG.soundOn = true; playSound('think'); } } }),
            h('button', { className: 'grim-btn', type: 'button', 'data-grim-nosnd': '1', textContent: '▶ Xong', on: { click: () => { CFG.soundOn = true; playSound('finish'); } } })
          )
        );

        const voices = getSortedTtsVoices();
        const voiceSel = h('select', {
          className: 'grim-select', style: 'margin-bottom:8px;',
          on: { change: e => { CFG.ttsVoice = e.target.value; saveCfg(); } }
        },
          h('option', { value: '', selected: !CFG.ttsVoice, textContent: 'Giọng đọc: Tự động (ưu tiên Tiếng Việt)' }),
          ...voices.slice(0, 40).map(v => h('option', { value: v.name, selected: CFG.ttsVoice === v.name, textContent: `${v.name} (${v.lang})` }))
        );

        const ttsCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, '🗣️ ĐỌC GIỌNG NÓI (TTS · 0 TOKEN)'),
            h('button', {
              className: 'grim-btn' + (CFG.ttsEnabled ? ' on' : ''), style: 'padding:2px 8px;font-size:10px;',
              textContent: CFG.ttsEnabled ? 'Đang HIỆN nút' : 'Đang ẨN nút',
              on: { click: () => { CFG.ttsEnabled = !CFG.ttsEnabled; saveCfg(); scanPage(true); renderPage(); } }
            })
          ),
          TTS_API ? h('div', {},
            voiceSel,
            makeStepperRow('🔊 Âm lượng đọc:', () => Math.round((typeof CFG.ttsVol === 'number' ? CFG.ttsVol : 1) * 100), v => { CFG.ttsVol = v / 100; saveCfg(); }, 0, 100, 5, v => v + '%'),
            makeStepperRow('⏩ Tốc độ đọc:', () => CFG.ttsRate || 1.0, v => { CFG.ttsRate = v; saveCfg(); }, 0.75, 2.0, 0.05, v => v.toFixed(2) + 'x'),
            makeStepperRow('🎵 Cao độ giọng:', () => CFG.ttsPitch || 1.0, v => { CFG.ttsPitch = v; saveCfg(); }, 0.6, 1.6, 0.05, v => v.toFixed(2)),
            h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:6px;' },
              h('button', { className: 'grim-btn on', type: 'button', textContent: '▶ Đọc thử', on: { click: () => speakTextChunks('Xin chào, đây là giọng đọc truyện của Grimoire.', null) } }),
              h('button', { className: 'grim-btn', type: 'button', textContent: '⏹ Dừng đọc', on: { click: () => stopTts() } })
            ),
            h('div', { style: 'font-size:10px;opacity:0.75;margin-top:6px;' }, 'Chạm vào khung phản hồi → bấm nút “Đọc” ở góc dưới để nghe đọc trực tiếp.')
          ) : h('div', { style: 'font-size:11px;opacity:0.78;' }, 'Trình duyệt này chưa hỗ trợ Web Speech TTS.')
        );

        bodyBox.append(soundCard, ttsCard);
      }

      if (activeTab === 'tabRead') {
        const curDraftsArr = Array.isArray(DRAFTS_MAP[getChatId()]) ? DRAFTS_MAP[getChatId()] : [];
        const utilCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' }, 'TIỆN ÍCH & HIỂN THỊ'),
          h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:8px;' },
            h('button', { className: 'grim-btn' + (CFG.kaoQuickBtn ? ' on' : ''), type: 'button', textContent: CFG.kaoQuickBtn ? 'Nút Shortcut/Kao: BẬT' : 'Nút Shortcut/Kao: TẮT', on: { click: () => { CFG.kaoQuickBtn = !CFG.kaoQuickBtn; saveCfg(); syncKaoQuickBtn(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.compactPrompt ? ' on' : ''), type: 'button', textContent: CFG.compactPrompt ? 'Ô nhập gọn: BẬT' : 'Thu gọn ô nhập', on: { click: () => { toggleCompactPrompt(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.showTurnNo ? ' on' : ''), type: 'button', textContent: CFG.showTurnNo ? 'Bộ đếm phản hồi: BẬT' : 'Bộ đếm phản hồi: TẮT', on: { click: () => { CFG.showTurnNo = !CFG.showTurnNo; saveCfg(); refreshAll(); scanPage(true); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.scrubberMode !== 'off' ? ' on' : ''), type: 'button', textContent: `Thanh trượt: ${CFG.scrubberMode === 'both' ? 'PC+MB' : (CFG.scrubberMode === 'mobile' ? 'Mobile' : 'Tắt')}`, on: { click: () => { const seq = ['off', 'mobile', 'both']; CFG.scrubberMode = seq[(seq.indexOf(CFG.scrubberMode) + 1) % 3]; CFG.showMobileScrubber = CFG.scrubberMode !== 'off'; saveCfg(); ensureMobileScrubber(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.introOn ? ' on' : ''), type: 'button', textContent: CFG.introOn ? 'Loading mở sách: BẬT' : 'Loading mở sách: TẮT', on: { click: () => { CFG.introOn = !CFG.introOn; saveCfg(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (isLowEndMode() ? ' on' : ''), type: 'button', textContent: isLowEndMode() ? 'Máy yếu: ĐANG BẬT' : 'Tắt loading & hiệu ứng', on: { click: () => { toggleLowEndMode(); renderPage(); } } })
          ),
          h('div', { style: 'padding-top:7px;border-top:1px dashed currentColor;margin-bottom:8px;' },
            h('div', { style: 'display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;' },
              h('span', { style: 'font-size:10px;font-weight:800;opacity:0.86;' }, 'CỬA SỔ MÈO PiP (GIỮ PHIÊN CHẠY NỀN):'),
              h('button', { className: 'grim-btn' + (isPiPActive() ? ' on' : ''), type: 'button', style: 'padding:2px 8px;font-size:10px;', textContent: isPiPActive() ? 'Đang chạy' : 'Bật PiP', on: { click: () => { togglePiP(); renderPage(); } } })
            ),
            h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;' },
              ...[['slim', 'Mỏng gọn'], ['mini', 'Vuông 1:1'], ['standard', 'Chuẩn 16:9']].map(([szId, szLbl]) => h('button', {
                className: 'grim-btn' + ((CFG.pipSize || 'slim') === szId ? ' on' : ''), type: 'button', style: 'padding:4px 4px;font-size:10px;', textContent: szLbl,
                on: { click: () => { CFG.pipSize = szId; saveCfg(); syncPiPCanvasSize(); renderPage(); showToast(isPiPActive() ? '✓ Đã đổi cỡ PiP — tắt & bật lại PiP để áp dụng khung mới.' : `✓ Đã chọn PiP: ${szLbl}`); } }
              }))
            )
          ),
          h('div', { style: 'padding-top:7px;border-top:1px dashed currentColor;display:grid;grid-template-columns:1fr 1fr;gap:5px;' },
            h('button', {
              className: 'grim-btn', type: 'button', style: 'font-size:10.5px;', textContent: 'Mở Drive để Share link',
              on: {
                click: () => {
                  const cid = getChatId();
                  if (!cid || cid === 'root' || cid === 'new_chat') { showToast('Prompt này chưa lưu lên Drive — hãy bấm Lưu trước.'); return; }
                  window.open(`https://drive.google.com/file/d/${encodeURIComponent(cid)}/view`, '_blank', 'noopener,noreferrer');
                }
              }
            }),
            h('button', { className: 'grim-btn', type: 'button', style: 'font-size:10.5px;', textContent: 'Kiểm tra bản mới', on: { click: () => { backdrop.classList.remove('open'); checkGrimUpdate(false); } } })
          )
        );

        const draftsCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, `BẢN NHÁP (${curDraftsArr.length} phiên này · ${countAllDrafts()} tổng)`),
            h('div', { style: 'display:flex;gap:4px;' },
              h('button', { className: 'grim-btn' + (CFG.draftRecovery ? ' on' : ''), type: 'button', style: 'padding:2px 7px;font-size:10px;', textContent: CFG.draftRecovery ? 'Tự lưu: BẬT' : 'Tự lưu: TẮT', on: { click: () => { CFG.draftRecovery = !CFG.draftRecovery; saveCfg(); renderPage(); } } }),
              h('button', { className: 'grim-btn on', type: 'button', style: 'padding:2px 8px;font-size:10px;', textContent: 'Mở kho nháp', on: { click: () => { backdrop.classList.remove('open'); openDraftsModal(); } } })
            )
          ),
          h('div', { style: 'font-size:10.5px;opacity:0.78;' }, 'Tự động lưu nháp khi bạn gõ trong ô nhập và khôi phục 1 chạm nếu bị tải lại trang.')
        );

        const perfCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, 'GỌN LUỒNG CHỐNG LAG'),
            h('button', {
              className: 'grim-btn' + ((CFG.antiLag || antiLagSessionAuto) ? ' on' : ''), style: 'padding:2px 8px;font-size:10px;', type: 'button',
              textContent: (CFG.antiLag || antiLagSessionAuto) ? 'Đang BẬT' : 'Đang TẮT',
              on: {
                click: () => {
                  const next = !(CFG.antiLag || antiLagSessionAuto);
                  CFG.antiLag = next; antiLagSessionAuto = false; antiLagUserDisabled = !next; antiLagExtra = 0; antiLagTempAll = false;
                  saveCfg(); applyAntiLag(); updateHubTileStates(); renderPage();
                }
              }
            })
          ),
          makeStepperRow('Giữ mở X tin mới nhất:', () => CFG.antiLagKeep || 8, v => { CFG.antiLagKeep = Math.round(v); antiLagExtra = 0; saveCfg(); applyAntiLag(); }, 2, 100, 2, v => v + ' tin'),
          h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:5px;' },
            h('button', { className: 'grim-btn' + (CFG.turboRender ? ' on' : ''), type: 'button', textContent: 'Turbo Render', on: { click: () => { CFG.turboRender = !CFG.turboRender; saveCfg(); applyPerfAttrs(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.freezeSys ? ' on' : ''), type: 'button', textContent: 'Đóng băng SysPrompt', on: { click: () => { CFG.freezeSys = !CFG.freezeSys; sysTempUnlocked = false; saveCfg(); syncSysPromptFreeze(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.antiLagAuto ? ' on' : ''), type: 'button', textContent: 'Tự gọn khi >18 tin', on: { click: () => { CFG.antiLagAuto = !CFG.antiLagAuto; antiLagUserDisabled = false; saveCfg(); applyAntiLag(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.antiLagAutoFold ? ' on' : ''), type: 'button', textContent: 'Tự gọn khi cuộn xuống', on: { click: () => { CFG.antiLagAutoFold = !CFG.antiLagAutoFold; saveCfg(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.bgKeepAlive ? ' on' : ''), type: 'button', textContent: 'Giữ tab chạy nền', on: { click: () => { CFG.bgKeepAlive = !CFG.bgKeepAlive; if (!CFG.bgKeepAlive) stopBgKeepAlive(0); saveCfg(); renderPage(); } } }),
            h('button', { className: 'grim-btn' + (CFG.idleSleep ? ' on' : ''), type: 'button', textContent: 'Ngủ đông khi đọc yên', on: { click: () => { CFG.idleSleep = !CFG.idleSleep; saveCfg(); renderPage(); } } })
          )
        );

        const fxCard = h('div', { className: 'grim-card' },
          h('div', { className: 'grim-card-title' },
            h('span', {}, 'HIỆU ỨNG PIXEL NHẸ (30 FPS)'),
            h('button', {
              className: 'grim-btn' + (CFG.fxEnabled ? ' on' : ''), style: 'padding:2px 8px;font-size:10px;', type: 'button',
              textContent: CFG.fxEnabled ? 'Đang BẬT' : 'Đang TẮT',
              on: { click: () => { CFG.fxEnabled = !CFG.fxEnabled; if (CFG.fxEnabled) { if (!CFG.fxList.length) CFG.fxList = getSkinDefaultFx(); if (CFG.fxMode === 'reduced') CFG.fxMode = 'full'; } saveCfg(); refreshAll(); renderPage(); } }
            })
          ),
          h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:8px;' },
            Object.entries(FX_ITEMS).map(([k, lbl]) =>
              h('button', {
                className: 'grim-btn' + (CFG.fxList.includes(k) ? ' on' : ''), type: 'button', textContent: lbl,
                on: {
                  click: () => {
                    const idx = CFG.fxList.indexOf(k);
                    if (idx >= 0) CFG.fxList.splice(idx, 1); else CFG.fxList.push(k);
                    CFG.fxEnabled = true;
                    if (CFG.fxMode === 'reduced') CFG.fxMode = 'full';
                    saveCfg(); refreshAll(); renderPage();
                  }
                }
              })
            )
          ),
          makeStepperRow('Mật độ hạt:', () => Math.round(CFG.fxDensity * 100), v => { CFG.fxDensity = v / 100; saveCfg(); }, 25, 175, 25, v => v + '%'),
          h('button', { className: 'grim-btn on', type: 'button', style: 'width:100%;margin-top:4px;', textContent: 'Xem Loading Mở Sách', on: { click: () => showLoadingIntro(true) } })
        );

        bodyBox.append(utilCard, draftsCard, perfCard, fxCard);
      }
      } catch (err) {
        bodyBox.append(h('div', { className: 'grim-card', style: 'color:#FCA5A5;font-size:11.5px;' }, '⚠️ Lỗi hiển thị tab: ' + (err && err.message ? err.message : err)));
      }
    }

    const shell = h('div', { className: 'grim-book-shell' },
      h('div', { className: 'grim-book-cover' },
        h('div', { className: 'grim-book-page' },
          h('div', { className: 'grim-page-head' },
            pageTitle,
            h('button', { className: 'grim-close-x', 'aria-label': 'Đóng cài đặt', textContent: '✕', on: { click: () => backdrop.classList.remove('open') } })
          ),
          topTabsWrap,
          bodyBox,
          h('div', { className: 'grim-page-foot' },
            h('button', {
              className: 'grim-save-btn', textContent: '← Lưu & Quay lại Sổ Tay',
              on: { click: () => { saveCfg(); backdrop.classList.remove('open'); openHub(); } }
            })
          )
        )
      )
    );

    backdrop.append(shell);
    backdrop.addEventListener('pointerdown', e => { if (e.target === backdrop) backdrop.classList.remove('open'); });
    let _lastUiSndTs = 0;
    document.addEventListener('pointerdown', e => {
      if (!CFG.soundOn || GRIM_PAUSED) return;
      const ctl = e.target && e.target.closest ? e.target.closest('#grim-modal-backdrop button, #grim-modal-backdrop summary, #grim-modal-backdrop select, #grim-modal-backdrop input[type="checkbox"], .grim-submodal-backdrop button, #grim-hub-menu button, .grim-turn-head button, .grim-turn-foot button, #grim-tap-act button, #grim-zen-bar button, #grim-fab') : null;
      if (!ctl || ctl.disabled || ctl.hasAttribute('data-grim-nosnd')) return;
      const now = Date.now();
      if (now - _lastUiSndTs < 65) return;
      _lastUiSndTs = now;
      playSound('ui');
    }, { capture: true, passive: true });
    document.body.append(backdrop);

    const openModal = tabKey => {
      if (tabKey) switchTab(tabKey);
      else renderPage();
      backdrop.classList.add('open');
    };

    const makeHubSvg = name => {
      const NS = 'http://www.w3.org/2000/svg';
      const s = document.createElementNS(NS, 'svg');
      s.setAttribute('viewBox', '0 0 24 24');
      const add = (tag, attrs) => {
        const n = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
        s.appendChild(n);
      };
      if (name === 'layers') {
        add('polygon', { points: '12 3 3 8 12 13 21 8 12 3' });
        add('polyline', { points: '3 13 12 18 21 13' });
        add('polyline', { points: '3 17.5 12 22 21 17.5' });
      } else if (name === 'palette') {
        add('circle', { cx: '12', cy: '12', r: '9' });
        add('circle', { cx: '9', cy: '10', r: '1.2' });
        add('circle', { cx: '12', cy: '7.5', r: '1.2' });
        add('circle', { cx: '15.5', cy: '10', r: '1.2' });
        add('circle', { cx: '14.5', cy: '14.5', r: '1.5' });
      } else if (name === 'font') {
        add('path', { d: 'M4 7V5h16v2M12 5v14M9 19h6' });
      } else if (name === 'cast') {
        add('rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' });
        add('circle', { cx: '9', cy: '11', r: '2' });
        add('path', { d: 'M6 16c.8-1.5 2-2 3-2s2.2.5 3 2M14 10h4M14 14h4' });
      } else if (name === 'audio') {
        add('path', { d: 'M11 5L6 9H2v6h4l5 4V5z' });
        add('path', { d: 'M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12' });
      } else if (name === 'lag') {
        add('path', { d: 'M4 12h16M8 6l4 4 4-4M8 18l4-4 4 4' });
      } else if (name === 'pip') {
        add('rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' });
        add('rect', { x: '12', y: '11', width: '7', height: '5', rx: '1' });
      } else if (name === 'drafts') {
        add('path', { d: 'M6 3h9l4 4v14H6V3z' });
        add('path', { d: 'M14 3v5h5M9 12h6M9 16h4' });
      } else if (name === 'shareLink') {
        add('path', { d: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.5 1.5' });
        add('path', { d: 'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.5-1.5' });
      } else if (name === 'tools') {
        add('path', { d: 'M4 7h16M4 17h16' });
        add('circle', { cx: '9', cy: '7', r: '2' });
        add('circle', { cx: '15', cy: '17', r: '2' });
      } else if (name === 'upd') {
        add('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' });
        add('path', { d: 'M21 3v6h-6' });
      } else if (name === 'search') {
        add('circle', { cx: '11', cy: '11', r: '7' });
        add('line', { x1: '20', y1: '20', x2: '16.65', y2: '16.65' });
      } else if (name === 'up') {
        add('line', { x1: '12', y1: '19', x2: '12', y2: '5' });
        add('polyline', { points: '6 11 12 5 18 11' });
      } else if (name === 'down') {
        add('line', { x1: '12', y1: '5', x2: '12', y2: '19' });
        add('polyline', { points: '6 13 12 19 18 13' });
      } else if (name === 'close') {
        add('line', { x1: '6', y1: '6', x2: '18', y2: '18' });
        add('line', { x1: '18', y1: '6', x2: '6', y2: '18' });
      } else if (name === 'bolt') {
        add('polygon', { points: '13 2 4 14 12 14 11 22 20 10 12 10 13 2' });
      } else if (name === 'compact') {
        add('rect', { x: '3', y: '8', width: '18', height: '8', rx: '4' });
        add('line', { x1: '7', y1: '12', x2: '14', y2: '12' });
      }
      return s;
    };

    const hubTiles = {};
    const HUB_CATALOG = {
      lag:       { ico: 'lag',       lbl: 'Gọn luồng',  tip: 'Bật/tắt Gọn luồng chống lag', toggle: true,  fn: () => { const next = !(CFG.antiLag || antiLagSessionAuto); CFG.antiLag = next; antiLagSessionAuto = false; antiLagUserDisabled = !next; antiLagExtra = 0; antiLagTempAll = false; saveCfg(); applyAntiLag(); updateHubTileStates(); showToast(next ? `Đã gọn luồng, giữ ${CFG.antiLagKeep} tin mới nhất.` : 'Đã tắt Gọn luồng.'); } },
      pip:       { ico: 'pip',       lbl: 'Giữ phiên',  tip: 'Mở cửa sổ Mèo PiP giữ phiên chạy nền', toggle: true,  fn: togglePiP },
      drafts:    { ico: 'drafts',    lbl: 'Bản nháp',   tip: 'Mở kho Bản nháp đã lưu', toggle: false, fn: openDraftsModal },
      shareLink: { ico: 'shareLink', lbl: 'Share link', tip: 'Mở file prompt này trên Drive để chia sẻ', toggle: false, fn: () => { const cid = getChatId(); if (!cid || cid === 'root' || cid === 'new_chat') { showToast('Prompt này chưa lưu lên Drive — hãy bấm Lưu trước.'); return; } window.open(`https://drive.google.com/file/d/${encodeURIComponent(cid)}/view`, '_blank', 'noopener,noreferrer'); } },
      upd:       { ico: 'upd',       lbl: 'Cập nhật',   tip: 'Kiểm tra bản Grimoire mới từ GitHub', toggle: false, fn: () => checkGrimUpdate(false) }
    };

    const mkHubTile = (id, ico, lbl, tip, fn, keepOpen = false) => {
      const btn = h('button', {
        className: 'grim-hub-tile', type: 'button', title: tip || lbl, 'aria-label': tip || lbl,
        on: { click: e => { e.stopPropagation(); if (!keepOpen) closeHub(); fn(); } }
      },
        h('span', { className: 'grim-hub-ic' }, makeHubSvg(ico)),
        h('span', { className: 'grim-hub-lbl' }, lbl)
      );
      hubTiles[id] = btn;
      return btn;
    };

    const pinRow = h('div', { className: 'grim-hub-pins' });
    const renderPinnedRow = () => {
      pinRow.replaceChildren();
      const ids = (Array.isArray(CFG.pinnedHubPersonal) ? CFG.pinnedHubPersonal : PERSONAL_HUB_PINS).filter(k => HUB_CATALOG[k]);
      const cols = ids.length <= 3 ? Math.max(2, ids.length) : (ids.length === 4 ? 4 : 3);
      pinRow.style.setProperty('grid-template-columns', `repeat(${cols}, minmax(0, 1fr))`, 'important');
      ids.forEach(k => {
        const it = HUB_CATALOG[k];
        pinRow.append(mkHubTile(k, it.ico, it.lbl, it.tip, it.fn, it.toggle));
      });
      updateHubTileStates();
    };

    const openPinPicker = () => {
      const keys = Object.keys(HUB_CATALOG);
      const cur = new Set((CFG.pinnedHubPersonal || PERSONAL_HUB_PINS).filter(k => HUB_CATALOG[k]));
      const box = h('div', { className: 'grim-submodal-backdrop open', 'data-pico': '1' });
      const list = h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:6px;' });
      const draw = () => {
        list.replaceChildren(...keys.map(k => {
          const on = cur.has(k);
          return h('button', {
            className: 'grim-btn' + (on ? ' on' : ''), type: 'button',
            textContent: (on ? '✓ ' : '') + HUB_CATALOG[k].lbl,
            on: {
              click: () => {
                if (on) { if (cur.size <= 2) { showToast('Giữ tối thiểu 2 nút ghim.'); return; } cur.delete(k); }
                else cur.add(k);
                draw();
              }
            }
          });
        }));
      };
      draw();
      box.append(h('div', { className: 'grim-book-shell', style: 'width:min(380px,94vw);' },
        h('div', { className: 'grim-book-cover' },
          h('div', { className: 'grim-book-page' },
            h('div', { className: 'grim-page-head' },
              h('span', {}, 'Chọn / Rút gọn nút Ghim nhanh'),
              h('button', { className: 'grim-close-x', textContent: '×', on: { click: () => box.remove() } })
            ),
            h('div', { className: 'grim-page-body' },
              h('div', { style: 'display:flex;gap:5px;' },
                h('button', { className: 'grim-btn', type: 'button', style: 'flex:1;font-size:10.5px;', textContent: 'Hiện đủ 5 nút', on: { click: () => { keys.forEach(k => cur.add(k)); draw(); } } }),
                h('button', { className: 'grim-btn', type: 'button', style: 'flex:1;font-size:10.5px;', textContent: 'Rút gọn 3 nút', on: { click: () => { cur.clear(); ['lag', 'pip', 'drafts'].forEach(k => cur.add(k)); draw(); } } })
              ),
              list
            ),
            h('div', { className: 'grim-page-foot' },
              h('button', {
                className: 'grim-save-btn', textContent: 'Lưu nút ghim',
                on: { click: () => { CFG.pinnedHubPersonal = keys.filter(k => cur.has(k)); saveCfg(); renderPinnedRow(); box.remove(); showToast('✓ Đã cập nhật nút ghim.'); } }
              })
            )
          )
        )
      ));
      box.addEventListener('pointerdown', e => { if (e.target === box) box.remove(); });
      document.body.append(box);
    };

    const qLowLbl = h('span', {}, 'Tắt hiệu ứng');
    const qCmpLbl = h('span', {}, 'Thu gọn ô nhập');

    const hubMenu = h('div', { id: 'grim-hub-menu', 'data-pico': '1', role: 'dialog', 'aria-label': 'Grimoire Hub' },
      h('div', { className: 'grim-hub-page' },
        h('div', { className: 'grim-hub-head' },
          h('span', { className: 'grim-hub-brand' }, makeHubSvg('palette'), h('span', { className: 'grim-hub-brand-txt' }, 'Grimoire')),
          h('div', { className: 'grim-hub-nav' },
            h('button', {
              className: 'grim-hub-pill', type: 'button', title: 'Tìm trong truyện (Ctrl+Shift+F)', 'aria-label': 'Tìm trong truyện',
              on: { click: () => { closeHub(); openChatSearchBar(); } }
            }, makeHubSvg('search'), h('span', {}, 'Tìm')),
            h('button', {
              className: 'grim-hub-pill is-icon-only', type: 'button', title: 'Lên đầu truyện', 'aria-label': 'Lên đầu truyện',
              on: { click: () => { closeHub(); scrollChatEdge('top'); } }
            }, makeHubSvg('up')),
            h('button', {
              className: 'grim-hub-pill is-icon-only', type: 'button', title: 'Xuống cuối truyện', 'aria-label': 'Xuống cuối truyện',
              on: { click: () => { closeHub(); scrollChatEdge('bottom'); } }
            }, makeHubSvg('down')),
            h('button', {
              className: 'grim-hub-pill is-icon-only', type: 'button', title: 'Đóng', 'aria-label': 'Đóng',
              on: { click: () => closeHub() }
            }, makeHubSvg('close'))
          )
        ),
        h('div', { className: 'grim-hub-sec-lbl' },
          h('span', {}, 'GHIM NHANH'),
          h('button', {
            className: 'grim-hub-pill', type: 'button', style: 'padding:1px 7px;font-size:9px;',
            on: { click: () => { closeHub(); openPinPicker(); } }
          }, makeHubSvg('tools'), h('span', {}, 'Rút gọn'))
        ),
        pinRow,
        h('div', { className: 'grim-hub-sec-lbl' }, h('span', {}, 'TRANG TRÍ & CÀI ĐẶT')),
        h('div', { className: 'grim-hub-grid', style: 'grid-template-columns:repeat(3,minmax(0,1fr))!important;' },
          mkHubTile('skinTab', 'layers', 'Theme', 'Chọn Skin (4-in-1) & Bố cục PC/Mobile', () => openModal('tabTheme')),
          mkHubTile('theme', 'palette', 'Giao diện', 'Bảng màu, khung & ảnh nền của Skin đang dùng', () => openModal('tab1')),
          mkHubTile('font', 'font', 'Chữ & Màu', 'Font, cỡ chữ, màu nhấn & thoại', () => openModal('tab3')),
          mkHubTile('cast', 'cast', 'Hồ sơ', 'Tên, avatar & thư viện nhân vật', () => openModal('tab2')),
          mkHubTile('audio', 'audio', 'Âm thanh', 'Chuông báo & đọc giọng nói TTS', () => openModal('tabAudio')),
          mkHubTile('read', 'tools', 'Tiện ích', 'Gọn luồng, PiP, Bản nháp & Hiệu ứng', () => openModal('tabRead'))
        ),
        h('div', { className: 'grim-hub-quick-row' },
          h('button', {
            id: 'grim-hub-q-lowend', className: 'grim-hub-qbtn', type: 'button',
            title: 'Tắt nhanh màn hình loading & hiệu ứng cho máy yếu',
            on: { click: e => { e.stopPropagation(); toggleLowEndMode(); } }
          }, makeHubSvg('bolt'), qLowLbl),
          h('button', {
            id: 'grim-hub-q-compact', className: 'grim-hub-qbtn', type: 'button',
            title: 'Thu gọn ô nhập thành 1 thanh ngang cao ngang nút Run',
            on: { click: e => { e.stopPropagation(); toggleCompactPrompt(); } }
          }, makeHubSvg('compact'), qCmpLbl)
        ),
        h('div', { className: 'grim-hub-foot' },
          h('span', { id: 'grim-hub-stat' }, _lastReadStatsText || `Grimoire v${APP_VER}`),
          h('span', {}, `Grimoire v${APP_VER} · ${GRIM_AUTHOR}`)
        )
      )
    );
    document.body.append(hubMenu);
    renderPinnedRow();

    let hubOpen = false;
    function openHub() {
      hubOpen = true;
      primePiP();
      updateReadingStatsUI();
      updateHubTileStates();
      hubMenu.classList.add('is-open');
      requestAnimationFrame(placeHub);
    }
    function closeHub() {
      hubOpen = false;
      hubMenu.classList.remove('is-open');
    }
    function placeHub() {
      hubMenu.style.removeProperty('left');
      hubMenu.style.removeProperty('top');
      hubMenu.style.removeProperty('right');
      hubMenu.style.removeProperty('bottom');
    }

    window.__grimUpdateHubStates = () => {
      if (hubTiles.lag) hubTiles.lag.classList.toggle('is-on', !!(CFG.antiLag || antiLagSessionAuto));
      if (hubTiles.pip) hubTiles.pip.classList.toggle('is-pip-on', isPiPActive());
      const qLow = document.getElementById('grim-hub-q-lowend');
      if (qLow) {
        const lowOn = isLowEndMode();
        qLow.classList.toggle('is-on', lowOn);
        qLowLbl.textContent = lowOn ? 'Máy yếu: BẬT' : 'Tắt hiệu ứng';
      }
      const qCmp = document.getElementById('grim-hub-q-compact');
      if (qCmp) {
        qCmp.classList.toggle('is-on', !!CFG.compactPrompt);
        qCmpLbl.textContent = CFG.compactPrompt ? 'Ô nhập gọn: BẬT' : 'Thu gọn ô nhập';
      }
    };

    const toggleHub = () => { if (hubOpen) closeHub(); else openHub(); };
    window.__grimToggleHub = toggleHub;

    document.addEventListener('pointerdown', e => {
      if (hubOpen && !e.target.closest('#grim-hub-menu, #grim-top-launch')) closeHub();
    }, true);

    safeRun('launchTrig', syncLaunchTriggers);

    return openModal;
  }

  // --- 17B.1. Chặn trình duyệt Mobile ép màu tối (light-dark() & color-scheme guard) ---
  let _ldFixStyle = null, _ldFixSig = '';
  function resolveLightDarkArgs(cssText) {
    let out = '', i = 0;
    while (i < cssText.length) {
      const idx = cssText.indexOf('light-dark(', i);
      if (idx < 0) { out += cssText.slice(i); break; }
      out += cssText.slice(i, idx);
      let depth = 0, q = '', start = idx + 11, splitAt = -1, endAt = -1;
      for (let j = idx + 10; j < cssText.length; j++) {
        const ch = cssText[j];
        if (q) { if (ch === '\\') { j++; continue; } if (ch === q) q = ''; continue; }
        if (ch === '"' || ch === "'") { q = ch; continue; }
        if (ch === '(') depth++;
        else if (ch === ')') {
          depth--;
          if (depth === 0) { endAt = j; break; }
        } else if (ch === ',' && depth === 1 && splitAt < 0) {
          splitAt = j;
        }
      }
      if (endAt < 0 || splitAt < 0) { out += cssText.slice(idx); break; }
      const lightPart = cssText.slice(start, splitAt).trim();
      out += resolveLightDarkArgs(lightPart);
      i = endAt + 1;
    }
    return out;
  }
  function syncMobileLightGuard() {
    const head = document.head;
    if (!head) return;
    let csMeta = document.getElementById('grim-cs-meta');
    let drMeta = document.getElementById('grim-dr-lock');
    if (CFG.mode !== 'light' && CFG.mode !== 'dark') {
      if (csMeta) csMeta.remove();
      if (drMeta) drMeta.remove();
      if (_ldFixStyle) { _ldFixStyle.remove(); _ldFixStyle = null; _ldFixSig = ''; }
      if (document.body) document.body.style.removeProperty('color-scheme');
      return;
    }
    const isDark = CFG.mode === 'dark';
    const osDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const csVal = isDark ? 'dark' : 'only light';
    if (!csMeta) { csMeta = h('meta', { id: 'grim-cs-meta', name: 'color-scheme' }); head.prepend(csMeta); }
    if (csMeta.getAttribute('content') !== csVal) csMeta.setAttribute('content', csVal);
    if (!drMeta) { drMeta = h('meta', { id: 'grim-dr-lock', name: 'darkreader-lock' }); head.append(drMeta); }
    if (document.body) document.body.style.setProperty('color-scheme', csVal, 'important');
    [document.documentElement, document.body].forEach(el => {
      if (el && /invert/i.test(getComputedStyle(el).filter || '')) el.style.setProperty('filter', 'none', 'important');
    });
    if (!isDark && osDark) {
      const sheets = Array.from(document.styleSheets || []);
      const sig = String(sheets.length);
      if (sig === _ldFixSig && _ldFixStyle && _ldFixStyle.isConnected) return;
      _ldFixSig = sig;
      const rulesOut = [];
      const walkRules = list => {
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          try {
            if (r.style && r.selectorText && r.style.cssText.includes('light-dark(')) {
              const decls = r.style.cssText.split(';').map(s => s.trim()).filter(s => s.includes('light-dark(')).map(resolveLightDarkArgs);
              if (decls.length) rulesOut.push(`${r.selectorText}{${decls.join(';')}}`);
            } else if (r.cssRules && r.cssRules.length) {
              walkRules(r.cssRules);
            }
          } catch (e) {}
        }
      };
      for (const sh of sheets) {
        if (sh.ownerNode === _ldFixStyle || sh.ownerNode === styleNode) continue;
        try { if (sh.cssRules) walkRules(sh.cssRules); } catch (e) {}
      }
      if (rulesOut.length) {
        if (!_ldFixStyle) { _ldFixStyle = h('style', { id: 'grim-ld-fix' }); head.append(_ldFixStyle); }
        _ldFixStyle.textContent = rulesOut.join('\n');
      }
    } else if (_ldFixStyle) {
      _ldFixStyle.remove();
      _ldFixStyle = null;
      _ldFixSig = '';
    }
  }

  // ==================== 18. KHỞI ĐỘNG HỆ THỐNG (GRIMOIRE PERSONAL) ====================
  function boot() {
    syncResponsiveState();
    refreshAll();
    showLoadingIntro(false);
    initPixelEffects();
    buildGrimoireModal();
    initSmartKeyboardGuard();
    safeRun('draft', checkDraftRecoveryPrompt);
    safeRun('kaoQuickBtn', syncKaoQuickBtn);
    safeRun('charLinkBoot', bootCharLinkCapture);
    setTimeout(() => safeRun('readStats', updateReadingStatsUI), 900);
    setTimeout(() => {
      safeRun('gmailLogInit', () => recordGmailChatSession(false));
      safeRun('gmailNavScan', scanNavGmailSessions);
      syncCmdSheet('main', true);
      if (CFG.userSheetUrl) syncCmdSheet('user', true);
    }, 1500);

    let grimDomGen = 1, lastScannedGen = 0, lastScanDoneTs = 0;
    const triggerCoalescedScan = (urgent = false, delay = 0) => {
      GrimSched.schedule('domScan', () => {
        if (GRIM_PAUSED || document.hidden) return;
        lastScannedGen = grimDomGen;
        lastScanDoneTs = Date.now();
        scanPage(urgent);
        safeRun('kaoQuickBtn', syncKaoQuickBtn);
      }, { urgent, delay });
    };
    const bumpDomGen = () => { grimDomGen++; triggerCoalescedScan(false, 80); };

    try {
      const mo = new MutationObserver(recs => {
        for (let i = 0; i < recs.length; i++) {
          const t = recs[i].target;
          const el = t && (t.nodeType === 1 ? t : t.parentElement);
          if (el && el.closest && el.closest('[data-pico], [data-sph], #grim-modal-backdrop, .grim-submodal-backdrop, #grim-hub-menu, #grim-qa-panel, #grim-kao-ac, #grim-fx-canvas, #grim-intro, #grim-toast, #grim-tap-act, #grim-draft-bar, #grim-draft-status, #grim-syscmd-bar, #grim-scrubber, #grim-scrub-tip')) continue;
          bumpDomGen();
          break;
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}

    document.addEventListener('scroll', e => {
      const scT = e.target;
      if (!(scT instanceof Element && scT.closest('#grim-modal-backdrop, .grim-submodal-backdrop, #grim-hub-menu, #grim-qa-panel, #grim-tap-act'))) {
        hideTapTurnBar();
        closeAllTurnMenus();
      }
      lastScrollTs = Date.now();
      GrimSched.schedule('readProg', trackReadingProgress, { delay: 120 });
      GrimSched.schedule('scrollRefold', () => {
        const refolded = checkAntiLagAutoRefold();
        scanPage(!!refolded);
      }, { delay: 420 });
    }, { capture: true, passive: true });

    window.addEventListener('resize', () => {
      bumpDomGen();
      GrimSched.schedule('resizeCast', () => { updateVNPromptCast(); syncPromptCompactControls(); syncLaunchTriggers(); }, { delay: 120 });
    }, { passive: true });

    document.addEventListener('input', e => {
      lastTypeTs = Date.now();
      const ta = e.target;
      if (ta && (ta.tagName === 'TEXTAREA' || ta.isContentEditable) && !ta.closest('#grim-modal-backdrop, .grim-submodal-backdrop, #grim-qa-panel')) {
        if (isPromptInputEl(ta)) _lastChatInputEl = ta;
        safeRun('kaoAc', () => updateKaoAutocomplete(ta));
        safeRun('draftSave', () => recordPromptDraft(ta));
      }
    }, true);

    document.addEventListener('focusout', e => {
      const rawT = e.target;
      if (rawT && isPromptInputEl(rawT)) safeRun('draftFlush', flushPendingDraft);
    }, true);
    window.addEventListener('pagehide', () => safeRun('draftFlush', flushPendingDraft));
    window.addEventListener('beforeunload', () => safeRun('draftFlush', flushPendingDraft));
    document.addEventListener('visibilitychange', () => { if (document.hidden) safeRun('draftFlush', flushPendingDraft); });

    const nudgeVisibleTurnsPaint = () => {
      try {
        const sc = document.querySelector('ms-autoscroll-container');
        if (sc) { sc.style.transform = 'translateZ(0)'; requestAnimationFrame(() => { sc.style.transform = ''; }); }
      } catch (e) {}
    };
    const onWakeTab = () => {
      if (document.hidden) return;
      bumpDomGen();
      nudgeVisibleTurnsPaint();
      checkGenTransition();
      if (!isModelGenerating()) styleFinishedLastTurn();
      scanPage(true);
      setTimeout(() => { if (!document.hidden) { nudgeVisibleTurnsPaint(); if (!isModelGenerating()) styleFinishedLastTurn(); scanPage(true); } }, 120);
    };
    document.addEventListener('visibilitychange', onWakeTab);
    window.addEventListener('focus', onWakeTab);
    window.addEventListener('pageshow', onWakeTab);

    scanPage(true);
    setTimeout(() => scanPage(true), 250);
    setTimeout(initUpdateCheck, 1800);

    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault(); e.stopPropagation();
        openChatSearchBar();
        return;
      }
      if (e.key === 'Escape') {
        if (kaoAcState) { e.preventDefault(); closeKaoAc(); return; }
        if (tapActEl && tapActEl.classList.contains('is-open')) { e.preventDefault(); hideTapTurnBar(); return; }
        if (document.querySelector('.grim-turn-head.is-menu-open')) { e.preventDefault(); closeAllTurnMenus(); return; }
        if (qaOpen) { e.preventDefault(); closeQaPanel(); return; }
        if (searchBarEl && searchBarEl.classList.contains('is-open')) { e.preventDefault(); searchBarEl.classList.remove('is-open'); return; }
        const hub = document.getElementById('grim-hub-menu');
        if (hub && hub.classList.contains('is-open')) { e.preventDefault(); hub.classList.remove('is-open'); return; }
        const bd = document.getElementById('grim-modal-backdrop');
        if (bd && bd.classList.contains('open')) { e.preventDefault(); bd.classList.remove('open'); return; }
      }
      if (kaoAcState && !e.isComposing) {
        const len = kaoAcState.list.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); e.stopPropagation();
          kaoAcState.idx = (kaoAcState.idx + (e.key === 'ArrowDown' ? 1 : len - 1)) % len;
          updateKaoAutocomplete(kaoAcState.ta);
          return;
        }
        if ((e.key === 'Tab' || e.key === 'Enter') && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
          e.preventDefault(); e.stopPropagation();
          pickKaoAc(kaoAcState.idx);
          return;
        }
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        const ta = findActiveInput();
        if (ta && document.activeElement === ta && getInputText(ta).trim()) {
          safeRun('kaoPreSend', () => applyKaoPreSend(ta));
          clearCurrentDraftOnSend(ta);
          resetGenTimer(); playSound('send');
        }
      }
    }, true);

    document.addEventListener('click', e => {
      const b = e.target.closest('button.run-button, ms-run-button button, button[aria-label*="Run" i], button[type="submit"]');
      if (b && !b.disabled && !/stop|dừng|cancel/i.test((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || ''))) {
        const ta = findActiveInput();
        if (ta && getInputText(ta).trim()) {
          safeRun('kaoPreSend', () => applyKaoPreSend(ta));
          clearCurrentDraftOnSend(ta);
        }
        resetGenTimer(); playSound('send');
      }
      setTimeout(() => { safeRun('sysFreeze', syncSysPromptFreeze); safeRun('launchTrig', syncLaunchTriggers); }, 120);
      setTimeout(() => safeRun('sysFreeze', syncSysPromptFreeze), 420);
      setTimeout(() => safeRun('sysFreeze', syncSysPromptFreeze), 900);
      const target = e.target instanceof Element ? e.target : e.target?.parentElement;
      if (!target) return;
      if (qaOpen && !target.closest('#grim-qa-panel, #grim-kao-quick-btn, #grim-hub-menu')) closeQaPanel();
      if (!target.closest('.grim-turn-head, #grim-tap-act')) closeAllTurnMenus();
      if (tapActEl && tapActEl.classList.contains('is-open') && !target.closest('#grim-tap-act')) {
        if (!target.closest('ms-chat-turn')) hideTapTurnBar();
      }
      if (target.closest('#grim-modal-backdrop, .grim-submodal-backdrop, #grim-hub-menu, #grim-qa-panel, #grim-antilag-bar, #grim-upd-bar, #grim-top-launch, #grim-prompt-compact-btn, #grim-kao-quick-btn, #grim-search-bar, #grim-draft-bar, #grim-syscmd-bar, #grim-kao-ac, #grim-scrubber, .grim-sys-freeze-bar, .grim-turn-head, .grim-turn-foot, #grim-tap-act, .y2k-th-del-top')) return;
      if (CFG.showTurnActions === false) return;
      const clickedTurn = target.closest('ms-chat-turn');
      document.querySelectorAll('ms-chat-turn.grim-turn-active').forEach(el => {
        if (el !== clickedTurn) el.classList.remove('grim-turn-active');
      });
      if (clickedTurn) {
        clickedTurn.classList.add('grim-turn-active');
        if ((CFG.turnActPos || 'tap') === 'tap') {
          const selTxt = (window.getSelection && window.getSelection().toString().trim()) || '';
          const hitInteractive = target.closest('a, button, input, textarea, select, ms-code-block .code-block-header, mat-expansion-panel-header, summary');
          if (!selTxt && !hitInteractive && !clickedTurn.classList.contains('grim-turn-editing')) {
            if (tapActTurn === clickedTurn && tapActEl && tapActEl.classList.contains('is-open')) hideTapTurnBar();
            else showTapTurnBar(clickedTurn, e.clientX, e.clientY);
          } else {
            hideTapTurnBar();
          }
        }
      } else {
        hideTapTurnBar();
      }
    }, true);

    setInterval(() => {
      if (GRIM_PAUSED || document.hidden) return;
      checkGenTransition();
      safeRun('draft', checkDraftRecoveryPrompt);
      if (CFG.freezeSys) safeRun('sysFreeze', syncSysPromptFreeze);
      const now = Date.now();
      const lastT = document.querySelector('ms-chat-turn:last-of-type');
      const needStyleLast = !!(pendingFinishStyle || (lastT && !isTurnContentStyled(lastT)));
      if (CFG.idleSleep && !needStyleLast && grimDomGen === lastScannedGen && !_wasRunning && (now - lastScanDoneTs < 6000)) return;
      triggerCoalescedScan(false, 0);
    }, 1800);
  }

  if (document.body) boot();
  else window.addEventListener('DOMContentLoaded', boot, { once: true });
})();
