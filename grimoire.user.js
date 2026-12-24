// ==UserScript==
// @name         ✨ Grimoire Kaomoji & Shortcut Addon (v4.0.2)
// @author       @Mèo-xù
// @namespace    https://aistudio.google.com/
// @version      4.0.2
// @updateURL    https://raw.githubusercontent.com/harukiciel-hub/Grimorie/main/grimoire.user.js
// @downloadURL  https://raw.githubusercontent.com/harukiciel-hub/Grimorie/main/grimoire.user.js
// @description  Addon độc lập chạy song song Cat Painting: 769 Kaomoji (gõ tắt · tự thoát Markdown · ngữ điệu ẩn), Lệnh System, Share lệnh Google Sheets, Kho Link Char & Sổ Chat theo tài khoản, Lưu nháp & Khôi phục. (by @Mèo-xù)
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

  if (window.__KAOMOJI_ADDON_ACTIVE__) return;
  window.__KAOMOJI_ADDON_ACTIVE__ = true;

  const LS_CFG = 'kao_addon_cfg_v1';
  const LEGACY_LS_CFG = 'grimoireVN_cfg_v20';
  const APP_VER = '4.0.2';
  const THEME_ID = 'grimoire';
  const GRIM_CMD_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1TEer1YYCKYD7_rvQX2mgQDGV3zRdf_84L_psYu4Liio/edit?gid=0#gid=0';
  const GH_BASE = 'https://raw.githubusercontent.com/harukiciel-hub/Grimorie/main/';
  const GH_SCRIPT_URL = GH_BASE + 'grimoire.user.js';

  const GRIM_PAUSED = false;
  const _handledSysScanTurns = new Set();
  const AISTUDIO_SEL = {
    scroller: 'ms-autoscroll-container',
    turn: 'ms-chat-turn',
    userTurn: '.chat-turn-container.user, [data-turn-role="User"]',
    runBtn: 'button.run-button, ms-run-button button, run-button button',
    sysTextarea: 'ms-system-instructions textarea, .system-instructions-card textarea, textarea[aria-label*="System instruction" i], textarea[placeholder*="System instruction" i], textarea[placeholder*="tone and style" i]'
  };
  const LS_MIRROR_MAX_CHARS = 150000;
  const GM_ONLY_HEAVY_KEYS = new Set(['grim_drafts_trash_v1']);

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function safeRun(modName, fn) { try { return fn(); } catch (e) {} }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function updateHubTileStates() {}

  function getEffectiveLayout() {
    const w = window.innerWidth || 1024;
    let coarse = false;
    try { coarse = window.matchMedia('(pointer: coarse)').matches; } catch (e) {}
    return (w < 760 || (coarse && w < 900)) ? 'mobile' : 'pc';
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

  const KAOMOJI_CATS = [{"id": "rec", "label": "Gần đây", "dot": "#94A3B8", "kw": "gan day recent lich su", "tone": ""}, {"id": "mine", "label": "Của tôi", "dot": "#FFD166", "kw": "cua toi mine custom rieng", "tone": ""}, {"id": "ed", "label": "Đã chỉnh", "dot": "#F472B6", "kw": "da chinh thai do tone", "tone": ""}, {"id": "vui", "label": "Vui vẻ", "dot": "#F6C945", "kw": "vui cuoi haha vui", "tone": "giọng vui vẻ, hớn hở, tươi tắn"}, {"id": "ngai", "label": "Ngại ngùng", "dot": "#FB7185", "kw": "ngai thenthung doimat ngai", "tone": "giọng ngại ngùng, bẽn lẽn, hơi lúng túng, đỏ mặt"}, {"id": "doi", "label": "Dỗi hờn", "dot": "#F59E0B", "kw": "doi hon gianlay doi", "tone": "giọng dỗi hờn, giận lẫy, nói ngược ý, ngầm mong được dỗ dành"}, {"id": "mia", "label": "Mỉa mai · Khinh bỉ", "dot": "#A78BFA", "kw": "mia khinh nghingo coithuong mia", "tone": "giọng mỉa mai, nghi ngờ, ngầm coi thường"}, {"id": "nguy", "label": "Nguy hiểm · Sát khí", "dot": "#EF4444", "kw": "satkhi nguyhiem dedoa lanh nguy", "tone": "giọng lạnh lùng, đe dọa, sát khí ngầm"}, {"id": "buon", "label": "Buồn · Khóc", "dot": "#38BDF8", "kw": "buon khoc nghen buon", "tone": "giọng buồn bã, nghẹn ngào, sắp khóc"}, {"id": "batluc", "label": "Bất lực · Nhún vai", "dot": "#94A3B8", "kw": "batluc nhunvai tuy kecau batluc", "tone": "giọng bất lực, buông xuôi, kiểu sao cũng được"}, {"id": "nhat", "label": "Nhạt · Hờ hững", "dot": "#CBD5E1", "kw": "nhat hoihung tho nhat", "tone": "giọng nhạt nhẽo, hờ hững, thờ ơ, cụt lủn"}, {"id": "yeu", "label": "Yêu thương · Nũng nịu", "dot": "#F472B6", "kw": "yeu thuong nung om hon yeu", "tone": "giọng ngọt ngào, trìu mến, nũng nịu"}, {"id": "ngac", "label": "Ngạc nhiên · Hoảng", "dot": "#FB923C", "kw": "ngac soc hoang ngac", "tone": "giọng ngạc nhiên, sửng sốt, hơi hoảng"}, {"id": "gian", "label": "Tức giận", "dot": "#DC2626", "kw": "gian tuc buc cau gian", "tone": "giọng tức giận, gắt gỏng, bực bội"}, {"id": "nghich", "label": "Tinh nghịch · Trêu", "dot": "#E879F9", "kw": "nghich treu dua nhay nghich", "tone": "giọng tinh nghịch, trêu chọc, đùa cợt"}, {"id": "tutin", "label": "Tự tin · Kiêu hãnh", "dot": "#FBBF24", "kw": "kieu ngao tutin", "tone": "giọng tự tin, kiêu hãnh, hơi vênh váo"}, {"id": "so", "label": "Sợ hãi · Lo lắng", "dot": "#60A5FA", "kw": "so so", "tone": "giọng sợ hãi, lo lắng, run rẩy"}, {"id": "met", "label": "Mệt · Buồn ngủ", "dot": "#818CF8", "kw": "met buonngu met", "tone": "giọng mệt mỏi, uể oải, buồn ngủ"}, {"id": "boiroi", "label": "Bối rối · Suy nghĩ", "dot": "#C084FC", "kw": "boiroi suynghi boiroi", "tone": "giọng bối rối, phân vân, đang suy nghĩ"}, {"id": "xinloi", "label": "Xin lỗi · Cảm ơn", "dot": "#34D399", "kw": "lephep xinloi", "tone": "giọng lễ phép, chân thành, hơi khép nép"}, {"id": "quyettam", "label": "Quyết tâm · Cổ vũ", "dot": "#10B981", "kw": "quyettam quyettam", "tone": "giọng quyết tâm, hăng hái, cổ vũ"}, {"id": "thu", "label": "Thú cưng · Động vật", "dot": "#F9A8D4", "kw": "thu dongvat thu", "tone": "giọng ngây ngô, dễ thương như thú nhỏ"}, {"id": "an", "label": "Ăn uống · Thèm", "dot": "#FDBA74", "kw": "anuong an", "tone": "giọng thèm thuồng, hào hứng chuyện ăn uống"}, {"id": "chao", "label": "Chào hỏi · Tạm biệt", "dot": "#2DD4BF", "kw": "tambiet chao", "tone": "giọng thân thiện, chào hỏi vui vẻ"}, {"id": "div", "label": "Thanh ngăn cách", "dot": "#2DD4BF", "kw": "divider ngan cach thanh trang tri", "tone": ""}];

  const BUILTIN_KAO = [["vui", "(＾▽＾)", "cuoi", ""], ["vui", "(≧▽≦)", "haha cuoito", ""], ["vui", "(*^▽^*)", "vuive", ""], ["vui", "ヽ(・∀・)ﾉ", "yay", ""], ["vui", "٩(◕‿◕)۶", "hihi", ""], ["vui", "(๑˃ᴗ˂)ﻭ", "phankhich", "giọng phấn khích, hào hứng"], ["vui", "(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧", "lapanh", "giọng phấn khích, hào hứng"], ["vui", "(っ˘ω˘ς )", "manmuon", "giọng mãn nguyện, thư thái"], ["vui", "(˙▿˙)", "ngo", ""], ["vui", "＼(＾▽＾)／", "hoanho", ""], ["vui", "(◕‿◕)", "tuoi", ""], ["vui", "(^▽^)", "vuivui", ""], ["vui", "(✿◠‿◠)", "tuoitan", ""], ["vui", "(•‿•)", "mim", ""], ["vui", "(＾ｖ＾)", "hehe", ""], ["vui", "ヽ(✿ﾟ▽ﾟ)ノ", "nhayco", "giọng phấn khích, hào hứng"], ["vui", "(ᗒᗨᗕ)", "sungsuong", ""], ["vui", "(＾▽＾)／", "giotay", ""], ["vui", "٩(｡•́‿•̀｡)۶", "haohung", "giọng phấn khích, hào hứng"], ["vui", "(≧◡≦)", "khoaichi", ""], ["vui", "(*´▽`*)", "mantoi", "giọng mãn nguyện, thư thái"], ["vui", "ヾ(＾∇＾)", "hihihi", ""], ["vui", "(✯◡✯)", "longlanh", ""], ["vui", "(☆▽☆)", "saosang", "giọng phấn khích, hào hứng"], ["vui", "(^_^)", "binhyen", ""], ["vui", "(o^▽^o)", "tuoicuoi", ""], ["vui", "(⌒▽⌒)☆", "raro", ""], ["vui", "(*≧ω≦*)", "khoaiqua", ""], ["vui", "ヽ(>∀<☆)ノ", "reo", "giọng phấn khích, hào hứng"], ["vui", "(⌒‿⌒)", "cuoinhe", ""], ["vui", "(*^ω^*)", "vuiqua", ""], ["vui", "(￣▽￣)", "hihe", ""], ["vui", "(°▽°)", "cuoihon", ""], ["vui", "(＾∀＾)", "tuoiroi", ""], ["vui", "(*≧▽≦)", "sungqua", ""], ["vui", "٩(^ᴗ^)۶", "ye", ""], ["vui", "(*^‿^*)", "vuinhe", ""], ["vui", "(✧ω✧)", "lapla", ""], ["vui", "(^人^)", "xuoitay", ""], ["vui", "(☆ω☆)", "sangmat", ""], ["ngai", "(⁄ ⁄•⁄ω⁄•⁄ ⁄)", "domat", ""], ["ngai", "(〃▽〃)", "ngaiqua", ""], ["ngai", "(/ω＼)", "chemat", ""], ["ngai", "(*/ω＼*)", "xauho", ""], ["ngai", "(〃ω〃)", "benlen", ""], ["ngai", "(◡‿◡✿)", "dutdat", ""], ["ngai", "(⸝⸝⸝°_°⸝⸝⸝)", "lungtung", "giọng lúng túng, bối rối, không biết nói gì"], ["ngai", "(//▽//)", "ngaingung", ""], ["ngai", "(｡•́︿•̀｡)", "rutre", "giọng rụt rè, e dè, nhỏ nhẹ"], ["ngai", "(〃∀〃)", "ngaingai", ""], ["ngai", "(⁄ ⁄>⁄ ▽ ⁄<⁄ ⁄)", "hongma", ""], ["ngai", "(*ﾉωﾉ)", "giaumat", ""], ["ngai", "(ノ_ノ)", "nupmat", ""], ["ngai", "(´,,•ω•,,)", "lenen", ""], ["ngai", "(*μ_μ)", "cuidau", ""], ["ngai", "(〃＾▽＾〃)", "ngaicuoi", ""], ["ngai", "(//ω//)", "hongtai", ""], ["ngai", "(///▽///)", "dochin", ""], ["ngai", "(⁄ ⁄•⁄-⁄•⁄ ⁄)", "engai", ""], ["ngai", "(*/▽＼*)", "bitmat", ""], ["ngai", "(〃´∀`)", "thenthungqua", ""], ["ngai", "(ﾉ*>∀<)ﾉ♡", "ngaiyeu", ""], ["ngai", "(｡>﹏<｡)", "hoingai", ""], ["ngai", "(⸝⸝ᵕᴗᵕ⸝⸝)", "ehe", ""], ["ngai", "(˶ᵔ ᵕ ᵔ˶)", "dihong", ""], ["ngai", "(*ﾟーﾟ)ゞ", "gaidau", "giọng ngượng nghịu, gãi đầu cười trừ"], ["ngai", "(・・;)", "ngapngung", ""], ["ngai", "(〃ﾉωﾉ)", "naptay", ""], ["ngai", "(◞‸◟；)", "nhutnhat", "giọng rụt rè, e dè, nhỏ nhẹ"], ["ngai", "(｡>_<｡)", "bopmieng", ""], ["ngai", "(〃ω〃 )ゞ", "ngaigai", ""], ["ngai", "(*´ω`*)", "emlem", ""], ["ngai", "(⁄ ⁄◕⁄ω⁄◕⁄ ⁄)", "dodu", ""], ["ngai", "(/ω・＼)", "henhin", "giọng ngại ngùng, lén nhìn"], ["ngai", "(｡･･｡)", "imngai", ""], ["ngai", "(〃>_<;〃)", "lungtungqua", "giọng lúng túng, bối rối, không biết nói gì"], ["ngai", "(￣▽￣*)", "cuoithen", ""], ["ngai", "(*/_＼)", "giaungai", ""], ["ngai", "(//∇//)", "dongai", ""], ["doi", "(｀ε´)", "phong", ""], ["doi", "(￣^￣)", "hu", ""], ["doi", "(｀へ´)", "choc", "giọng cố tình chọc tức, dỗi ra mặt"], ["doi", "(・へ・)", "bialay", ""], ["doi", "(╯︵╰,)", "tuithan", "giọng tủi thân, ấm ức"], ["doi", "(¬､¬)", "khongthem", ""], ["doi", "(￣ヘ￣)", "hung", ""], ["doi", "(っ- ‸ – ς)", "doihon", ""], ["doi", "(︶^︶)", "quaydi", ""], ["doi", "(￣︿￣)", "xiu", ""], ["doi", "( ` ω ´ )", "phungphiu", ""], ["doi", "(・`ω´・)", "doinhe", ""], ["doi", "(๑•̀ㅁ•́๑)", "phongma", ""], ["doi", "( •̀ - •́ )", "khongchoi", ""], ["doi", "(¬ε¬)", "bimoi", ""], ["doi", "(`ε´ )", "chumoi", ""], ["doi", "(；￣Д￣)", "hungnhe", ""], ["doi", "(＞︿＜)", "ammuc", "giọng tủi thân, ấm ức"], ["doi", "(ᗒᗣᗕ)՞", "oaoa", ""], ["doi", "( ˘･з･)", "traumoi", ""], ["doi", "(￣ε￣)", "chumo", ""], ["doi", "(´ε｀ )", "hondoi", ""], ["doi", "(-.-)", "lomo", ""], ["doi", "(｀^´)", "hutmui", ""], ["doi", "(￣ヘ￣;)", "bucdoi", ""], ["doi", "(ꏿ﹏ꏿ;)", "tutui", "giọng tủi thân, ấm ức"], ["doi", "(´-ε-`)", "giandoi", ""], ["doi", "(・ε・`)", "kemvui", ""], ["doi", "(｀Д´)", "hamhuc", ""], ["doi", "(｀Д´)ﾉ", "doiqua", ""], ["doi", "(￣ε￣;)", "hotmieng", ""], ["doi", "( ꒪ꇴ꒪ )", "hoa", ""], ["doi", "(｀ε´)ﾉ", "khongnghe", ""], ["doi", "(´・ε・`)", "lemnhem", ""], ["doi", "(￣^￣)ﾉ", "bodi", ""], ["doi", "( ・`ω・´)", "bungphiu", ""], ["doi", "(＞ε＜)", "ucuc", ""], ["doi", "(¬ ε ¬)", "lacdau", ""], ["doi", "(￣ε￣)ﾉ", "thoikhoi", ""], ["mia", "(¬_¬ )", "nghi", ""], ["mia", "(￣_￣)", "nhin", ""], ["mia", "(¬‿¬ )", "cuoikhay", "giọng cười khẩy, châm chọc"], ["mia", "( ͡° ͜ʖ ͡°)", "guongnhin", "giọng ẩn ý, nham hiểm vui vẻ"], ["mia", "(￢_￢)", "lieu", ""], ["mia", "(￣ー￣)", "khinh", ""], ["mia", "┐(￣ー￣)┌", "biet", "giọng khinh khỉnh, ra vẻ đã biết trước"], ["mia", "(눈‸눈)", "coithuong", ""], ["mia", "(・_・ヾ", "hoaitai", "giọng hoài nghi, khó tin"], ["mia", "(￢‿￢ )", "nhech", ""], ["mia", "( ¬‿¬)", "cuoinhech", ""], ["mia", "(￣ー￣)ｂ", "gioighe", "giọng khen mỉa, châm biếm"], ["mia", "( ͡° ʖ̯ ͡°)", "chechan", ""], ["mia", "(¬‿¬)σ", "chi", ""], ["mia", "(￣、￣)", "xi", ""], ["mia", "(ーー;)", "ngaongan", ""], ["mia", "(｀_´)ゞ", "vangsep", "giọng vâng dạ mỉa mai, không phục"], ["mia", "(¬ ¬ )", "liec", ""], ["mia", "( ¬_¬)ﾉ", "thoidi", ""], ["mia", "(￣∇￣)", "dacy", ""], ["mia", "┐(‘～` )┌", "kecha", ""], ["mia", "(ಠ_ಠ)", "nhinkhinh", ""], ["mia", "(ಠ‿ಠ)", "cuoigian", ""], ["mia", "(ಠ ͜ʖಠ)", "nghisau", ""], ["mia", "(¬_¬)ﾉ", "xuidi", ""], ["mia", "( ¬ω¬)", "mamia", ""], ["mia", "(˘･_･˘)", "thatsao", "giọng hoài nghi, khó tin"], ["mia", "(◔_◔)", "daomat", ""], ["mia", "( ˙꒳˙ )", "oh", ""], ["mia", "(￣ー￣)ノ", "byebe", ""], ["mia", "(¬‿¬)ﾉ", "thoinhe", ""], ["mia", "( ͡° ͜ʖ ͡°)ﾉ", "anyy", ""], ["mia", "(¬_¬)σ", "chimat", ""], ["mia", "( ¬ᴗ¬)", "nhechmep", ""], ["mia", "(￢ω￢)", "dauxem", ""], ["mia", "(ᓀ‸ᓂ)", "soima", ""], ["mia", "( ꒪_꒪)", "vothan", ""], ["mia", "(￣ヮ￣)", "mialong", ""], ["mia", "(¬､¬ )ﾉ", "phatay", ""], ["nguy", "(눈_눈)", "satkhi", ""], ["nguy", "(╬ Ò﹏Ó)", "noigian", "giọng giận dữ, sẵn sàng bùng nổ"], ["nguy", "(￣ε￣＠)", "doma", ""], ["nguy", "( ╬◣ 益◢)", "cuongno", "giọng cuồng nộ, mất kiểm soát"], ["nguy", "(▼皿▼#)", "hamhe", ""], ["nguy", "(◣_◢)", "lanhlung", ""], ["nguy", "(‡▼益▼)", "khatmau", "giọng đầy sát ý, tàn nhẫn"], ["nguy", "(  ･ั﹏･ั)", "conghiem", ""], ["nguy", "(⌐■_■)", "ngau", "giọng lạnh lùng, tự tin, ngầu"], ["nguy", "(ಠ益ಠ)", "gamgu", ""], ["nguy", "(◣‿◢)", "cuoiac", ""], ["nguy", "(◉_◉)", "chamcham", ""], ["nguy", "(●__●)", "vohon", ""], ["nguy", "(☉_☉)", "trungtrung", ""], ["nguy", "( ͠° ͟ʖ ͡°)", "hiemac", ""], ["nguy", "(ʘ‿ʘ)", "dienloan", "giọng điên loạn, rợn người"], ["nguy", "(▀̿Ĺ̯▀̿ ̿)", "ngaudi", "giọng lạnh lùng, tự tin, ngầu"], ["nguy", "(╬ಠ_ಠ)", "hamdoa", ""], ["nguy", "(ㆆ‿ㆆ)", "cuoinham", ""], ["nguy", "( ▀ 益 ▀ )", "nghien", ""], ["nguy", "(◕‿◕✿)", "ngotngam", "giọng ngọt ngào giả tạo, ẩn sát ý"], ["nguy", "(╬☉д⊙)", "lieumang", ""], ["nguy", "(⇀‸↼‶)", "nhauma", ""], ["nguy", "Ψ(▼ｰ▼)Ψ", "acma", "giọng tàn độc, đầy ác ý"], ["nguy", "(︶︹︺)", "lamlanh", ""], ["nguy", "(◕︿◕✿)", "giaongoan", "giọng ngây thơ giả tạo, ẩn ý đen tối"], ["nguy", "(￣ー￣)σ", "nhamtrung", ""], ["nguy", "(ఠ_ఠ)", "soimoi", ""], ["nguy", "(▼_▼)", "ammuu", "giọng thâm hiểm, tính toán"], ["nguy", "(◣_◢)ﾉ", "phatlenh", ""], ["nguy", "(╬ ಠ益ಠ)ﾉ", "lenday", ""], ["nguy", "(▼ｰ▼)", "lanhhan", ""], ["nguy", "(◉‿◉)", "cuoidai", "giọng điên loạn, rợn người"], ["nguy", "(︶︿︶)", "uam", ""], ["nguy", "(☉ ‿ ⚆)", "lechmat", "giọng điên loạn, rợn người"], ["nguy", "(⊙︿⊙)", "gaygat", ""], ["nguy", "(ಠ_ಠ)ﾉ", "canhcao", ""], ["nguy", "( ಠ ʖ̯ ಠ)", "ghetac", ""], ["nguy", "ᕦ(ಠ_ಠ)ᕤ", "xiettay", ""], ["buon", "(T_T)", "khoc", ""], ["buon", "(ಥ﹏ಥ)", "khocnuc", ""], ["buon", "(╥﹏╥)", "roile", ""], ["buon", "(｡╯︵╰｡)", "thatvong", "giọng thất vọng, chán chường"], ["buon", "(っ˘̩╭╮˘̩)っ", "nghenngao", ""], ["buon", "(；へ：)", "tui", ""], ["buon", "(ノ_<。)", "lauchenuocmat", ""], ["buon", "(´°̥̥̥̥̥̥̥̥ω°̥̥̥̥̥̥̥̥｀)", "mitmat", ""], ["buon", "( ´•̥̥̥ω•̥̥̥` )", "sapkhoc", ""], ["buon", "(;_;)", "khocthut", ""], ["buon", "(ToT)", "khoclon", ""], ["buon", "(Ｔ▽Ｔ)", "cuoimeu", "giọng cười mếu, vừa buồn vừa cố tỏ ra ổn"], ["buon", "(ノД`)", "naonuot", ""], ["buon", "(´；ω；`)", "rungrung", ""], ["buon", "(ಥ_ಥ)", "dau", ""], ["buon", "(ಥ‿ಥ)", "xucdong", "giọng xúc động, rưng rưng"], ["buon", "(╯︵╰)", "chanchuong", "giọng thất vọng, chán chường"], ["buon", "(πーπ)", "uotmi", ""], ["buon", "(ㄒoㄒ)", "gaokhoc", ""], ["buon", "(T⌓T)", "nghenloi", ""], ["buon", "(´;︵;`)", "buonthiu", ""], ["buon", "(ᗒᗩᗕ)", "oakhoc", ""], ["buon", "(._.)", "lang", "giọng lặng lẽ, buồn rầu, ít lời"], ["buon", "(っ ̯ -｡)", "coidon", ""], ["buon", "(╥_╥)", "tonthuong", ""], ["buon", "( ; ω ; )", "nucno", ""], ["buon", "(｡ﾉω＼｡)", "giaukhoc", ""], ["buon", "(◞‸◟)", "trulong", ""], ["buon", "(︶︹︶)", "uu", ""], ["buon", "(ノ_・。)", "laule", ""], ["buon", "(´；д；`)", "khocrong", ""], ["buon", "(T▽T)", "khoccuoi", "giọng cười mếu, vừa buồn vừa cố tỏ ra ổn"], ["buon", "( ╥ω╥ )", "khocnho", ""], ["buon", "(つ﹏⊂)", "dumat", ""], ["buon", "(._.`)", "cui", ""], ["buon", "(╯_╰)", "buonbuon", ""], ["buon", "(‘︿’)", "buonteo", ""], ["buon", "( ´ ﹏ ` )", "lanhle", ""], ["buon", "(┳Д┳)", "gaolon", ""], ["batluc", "¯\\_(ツ)_/¯", "nhunvai", ""], ["batluc", "┐(´д`)┌", "chiu", ""], ["batluc", "(－‸ლ)", "facepalm", ""], ["batluc", "(￣▽￣;)", "cuoitrua", "giọng cười trừ, gượng gạo"], ["batluc", "(；一_一)", "camnin", ""], ["batluc", "(ー_ー゛)", "metmoi", "giọng mệt mỏi, uể oải"], ["batluc", "┐(￣ヘ￣)┌", "kecau", ""], ["batluc", "(´-ω-`)", "thoi", ""], ["batluc", "(⊙_⊙;)", "dohoi", "giọng đơ người, cạn lời"], ["batluc", "(-_-;)", "ngan", ""], ["batluc", "(；´Д｀)", "thoatluc", ""], ["batluc", "(￣ｰ￣;)", "thua", ""], ["batluc", "┐(︶▽︶)┌", "maccu", ""], ["batluc", "╮(╯▽╰)╭", "thoikeo", ""], ["batluc", "┐( ˘_˘ )┌", "thikeo", ""], ["batluc", "(ー_ー)!!", "haizz", ""], ["batluc", "(´Д｀)", "channgan", ""], ["batluc", "(=_=)", "canloi", "giọng đơ người, cạn lời"], ["batluc", "(¬_¬;)", "vodung", ""], ["batluc", "(￣□￣;)", "hetnoi", ""], ["batluc", "╮(￣～￣)╭", "saocungduoc", ""], ["batluc", "(-.-;)", "nhinthoi", ""], ["batluc", "(；￣ー￣)", "guong", "giọng cười trừ, gượng gạo"], ["batluc", "(´・_・`)", "bietsao", ""], ["batluc", "(ㆆ _ ㆆ)", "chiuthua", ""], ["batluc", "╮(─▽─)╭", "tudo", ""], ["batluc", "(´～`)", "uoan", ""], ["batluc", "(๑•﹏•)", "khodo", ""], ["batluc", "╮( ˘ ､ ˘ )╭", "lucbat", ""], ["batluc", "┐(´～｀)┌", "kemeo", ""], ["batluc", "╮(︶︿︶)╭", "chiutoi", ""], ["batluc", "¯\\(°_o)/¯", "aibiet", ""], ["batluc", "┐(´ー｀)┌", "thoithi", ""], ["batluc", "(－_－;)", "ngantoi", ""], ["batluc", "╮(─_─)╭", "kemoi", ""], ["batluc", "┐(￣∀￣)┌", "honghiu", ""], ["batluc", "(ー△ー;)", "haiza", ""], ["batluc", "┐(°ヮ°)┌", "vo", ""], ["batluc", "(눈_눈;)", "chiuroi", ""], ["nhat", "(・_・)", "nhat", ""], ["nhat", "(￣～￣)", "chan", ""], ["nhat", "( ˘_˘ )", "hoihung", ""], ["nhat", "(-_-)", "tho", ""], ["nhat", "(ㆆ_ㆆ)", "lanhnhat", ""], ["nhat", "( ´_ゝ`)", "uh", ""], ["nhat", "(￣ω￣)", "mac", ""], ["nhat", "(°ー°〃)", "kemhung", ""], ["nhat", "( ･_･)", "um", ""], ["nhat", "(°_°)", "ohm", ""], ["nhat", "( ˙_˙ )", "ok", ""], ["nhat", "(・ω・)", "vay", ""], ["nhat", "( ._.)", "im", ""], ["nhat", "(￣o￣)", "ho", ""], ["nhat", "( ﾟ∀ﾟ)", "ua", ""], ["nhat", "(　´_ﾉ` )", "thoiduoc", ""], ["nhat", "(‐_‐)", "lanhtanh", ""], ["nhat", "(　-_･)", "lieumat", ""], ["nhat", "(•_•)", "trotro", ""], ["nhat", "( ´ー`)", "hm", ""], ["nhat", "(-ω-)", "lim", ""], ["nhat", "(´-`)", "hmm", ""], ["nhat", "(°∀°)", "ui", ""], ["nhat", "( ˘ω˘ )", "tanh", ""], ["nhat", "(￣､￣)", "hoi", ""], ["nhat", "(　･ὢ･ )", "uhm", ""], ["nhat", "(ʘ_ʘ)", "cung", ""], ["nhat", "( ˘ー˘ )", "thanthan", ""], ["nhat", "( -_-)", "uhh", ""], ["nhat", "(・-・)", "ko", ""], ["nhat", "(　ﾟ_ﾟ)", "nhinnhin", ""], ["nhat", "(￣_￣ )", "nhatnhat", ""], ["nhat", "( ˙ˍ˙ )", "lacloi", ""], ["nhat", "(°-°)", "oo", ""], ["nhat", "( ´･･)", "xuoi", ""], ["nhat", "(￣д￣)", "eo", ""], ["nhat", "(⊙ˍ⊙)", "trongkhong", ""], ["nhat", "(-_-)ﾉ", "ukm", ""], ["yeu", "(っ˘з(˘⌣˘ )", "hon", ""], ["yeu", "(づ｡◕‿‿◕｡)づ", "om", ""], ["yeu", "(♡˙︶˙♡)", "yeu", ""], ["yeu", "(´｡• ᵕ •｡`) ♡", "thuong", ""], ["yeu", "(灬º‿º灬)♡", "say", ""], ["yeu", "(つ≧▽≦)つ", "nhaovao", ""], ["yeu", "(｡♥‿♥｡)", "metyeu", ""], ["yeu", "(*˘︶˘*).｡.:*♡", "ngot", ""], ["yeu", "(っ´▽`)っ", "nungninh", ""], ["yeu", "(｡•ㅅ•｡)♡", "nung", ""], ["yeu", "(´∀｀)♡", "yeumen", ""], ["yeu", "(っ´ω`)ﾉ(╥ω╥)", "doanh", "giọng dỗ dành, an ủi dịu dàng"], ["yeu", "(˘³˘)♥", "chut", ""], ["yeu", "(♡μ_μ)", "thich", ""], ["yeu", "(*˘︶˘*)", "hanhphuc", ""], ["yeu", "(ღ˘⌣˘ღ)", "nhonho", ""], ["yeu", "(◍•ᴗ•◍)❤", "yeuqua", ""], ["yeu", "( ˘⌣˘)♡(˘⌣˘ )", "capdoi", ""], ["yeu", "(｡・ω・｡)ﾉ♡", "guiyeu", ""], ["yeu", "(✿ ♥‿♥)", "menmo", ""], ["yeu", "♡( ◡‿◡ )", "diudang", ""], ["yeu", "(つ✧ω✧)つ", "doiom", ""], ["yeu", "(⊃｡•́‿•̀｡)⊃", "omchat", ""], ["yeu", "(灬♥ω♥灬)", "meman", ""], ["yeu", "(*♡∀♡)", "thichqua", ""], ["yeu", "(￣ε￣〃)ｂ", "hun", ""], ["yeu", "( ˘ ³˘)♥", "hunnhe", ""], ["yeu", "(◕‿◕)♡", "dangyeu", ""], ["yeu", "(っ ᵔ◡ᵔ)っ", "omnhe", ""], ["yeu", "(っ•ω•)っ ♥", "tangtim", ""], ["yeu", "(｡♡‿♡｡)", "yeuyeu", ""], ["yeu", "(*/∇＼*)♡", "thenyeu", ""], ["yeu", "( ˘ ³˘)ღ", "chutchut", ""], ["yeu", "(っ˘з(O.O )", "hondot", "giọng tình tứ, bất ngờ hôn trộm"], ["yeu", "(ღ˘ω˘ღ)", "thuongthuong", ""], ["yeu", "(*ﾉ∀`*)♡", "metmet", ""], ["yeu", "(♡°▽°♡)", "sayyeu", ""], ["yeu", "(｡•̀ᴗ-)♡", "nhayyeu", ""], ["yeu", "(っ◔◡◔)っ ♥", "guitim", ""], ["yeu", "( ◜‿◝ )♡", "ben", ""], ["ngac", "(⊙_⊙)", "ngac", ""], ["ngac", "Σ(°ロ°)", "soc", ""], ["ngac", "(°o°)", "o", ""], ["ngac", "(ﾟдﾟ；)", "hoang", ""], ["ngac", "w(°ｏ°)w", "troioi", ""], ["ngac", "(;ﾟДﾟ)", "sohai", "giọng sợ hãi, run rẩy"], ["ngac", "(〇_ｏ)", "khotin", ""], ["ngac", "Σ(ﾟДﾟ；≡；ﾟдﾟ)", "cuong", "giọng hốt hoảng, cuống quýt"], ["ngac", "(O_O)", "tron", ""], ["ngac", "(o_O)", "lamo", ""], ["ngac", "Σ(ﾟロﾟ)", "giatminh", ""], ["ngac", "(°ロ°) !", "oe", ""], ["ngac", "(ﾟoﾟ;)", "hoanghon", ""], ["ngac", "(⊙ω⊙)", "tronmat", ""], ["ngac", "(・□・;)", "oi", ""], ["ngac", "Σ(っ °Д °;)っ", "chetchua", "giọng hốt hoảng, cuống quýt"], ["ngac", "(゜゜)", "hoho", ""], ["ngac", "( ꒪Д꒪)ノ", "khiep", ""], ["ngac", "(*ﾟﾛﾟ)", "waa", ""], ["ngac", "(ʘᗩʘ')", "ohmy", ""], ["ngac", "(☉｡☉)!", "batngo", ""], ["ngac", "(⊙＿⊙')", "dungminh", ""], ["ngac", "Σ(°△°|||)", "runso", "giọng sợ hãi, run rẩy"], ["ngac", "(ﾟДﾟ)", "nani", ""], ["ngac", "(;° ロ°)", "choang", ""], ["ngac", "(⊙.☉)7", "khohieu", "giọng ngơ ngác, khó hiểu"], ["ngac", "(O.O)", "sung", ""], ["ngac", "(;ﾟ∀ﾟ)", "hihoang", ""], ["ngac", "(⊙ꇴ⊙)", "hahoc", ""], ["ngac", "(ﾟ⊿ﾟ)", "hez", ""], ["ngac", "Σ(￣□￣;)", "oimeoi", ""], ["ngac", "(＠_＠)", "loanxa", ""], ["ngac", "(⊙△⊙)", "tronxoe", ""], ["ngac", "Σ(⊙▽⊙\")", "batngoqua", ""], ["ngac", "(ﾟロﾟ;)", "chetroi", ""], ["ngac", "(⊙０⊙)", "hamoi", ""], ["ngac", "(ﾟ∀ﾟ)!", "aha", ""], ["ngac", "Σ(O_O;)", "cainay", ""], ["gian", "(╬ಠ益ಠ)", "gian", ""], ["gian", "(＃｀Д´)", "quat", ""], ["gian", "(ノಠ益ಠ)ノ彡┻━┻", "latban", "giọng điên tiết, bùng nổ"], ["gian", "(｀皿´＃)", "tuc", ""], ["gian", "ヽ(`⌒´メ)ノ", "cau", ""], ["gian", "(凸ಠ益ಠ)凸", "chui", ""], ["gian", "(╯°□°）╯︵ ┻━┻", "hatban", ""], ["gian", "(¬_¬\")", "bucminh", ""], ["gian", "(ノ｀Д´)ノ", "phatdien", ""], ["gian", "(╬ Ò ‸ Ó)", "nghienrang", ""], ["gian", "(〃＞＿＜;〃)", "bucboi", ""], ["gian", "٩(╬ʘ益ʘ╬)۶", "noxung", ""], ["gian", "(ꐦ ಠ皿ಠ )", "gamghe", ""], ["gian", "(╯‵□′)╯︵┻━┻", "nembay", "giọng điên tiết, bùng nổ"], ["gian", "(ﾒ` ﾛ ´)︻デ═一", "bansung", "giọng giận điên, muốn xử lý ngay"], ["gian", "(＃`皿´)", "gatgong", ""], ["gian", "(╬≖_≖)", "nhinxeo", ""], ["gian", "(`Д´)", "het", ""], ["gian", "(҂ `з´ )", "xantay", ""], ["gian", "ヽ(#`Д´)ﾉ", "giaychan", ""], ["gian", "(╬`益´)", "nghienmat", ""], ["gian", "凸(｀⌒´メ)凸", "caumat", ""], ["gian", "(ﾉಥ益ಥ)ﾉ", "uatuc", "giọng uất ức, tức phát khóc"], ["gian", "(｀ー´)", "khochiu", ""], ["gian", "(*｀へ´*)", "cauco", ""], ["gian", "(ﾟДﾟ#)", "gat", ""], ["gian", "ヽ(`Д´)ﾉ", "omtoi", ""], ["gian", "(╬￣皿￣)", "giannhe", ""], ["gian", "(╬￣ー￣)", "ngamgian", ""], ["gian", "(╬゜▽゜)", "cuoigiandu", ""], ["gian", "ヽ(ｏ`皿′ｏ)ﾉ", "dapban", ""], ["gian", "٩(ఠ益ఠ)۶", "gaogao", ""], ["gian", "(╬⓪益⓪)", "trongmat", ""], ["gian", "( ｀ε´ )ﾉ", "mangma", ""], ["gian", "(ﾉ｀□´)ﾉ⌒┻━┻", "quaban", "giọng điên tiết, bùng nổ"], ["gian", "(╬▔皿▔)╯", "xongvao", ""], ["gian", "(◣д◢)", "gamthet", ""], ["gian", "(＃￣ω￣)", "kiemche", ""], ["nghich", "(｡•̀ᴗ-)✧", "nhaymat", ""], ["nghich", "( ´ ▽ ` )ﾉ", "treu", ""], ["nghich", "(≖‿≖)", "gianxao", ""], ["nghich", "(ꈍᴗꈍ)", "cuoitit", ""], ["nghich", "( ˘ ³˘)", "huyt", ""], ["nghich", "(￣▽￣)ノ", "chao", ""], ["nghich", "ψ(｀∇´)ψ", "quy", "giọng tinh quái, có âm mưu"], ["nghich", "(•̀ᴗ•́)و", "choi", ""], ["nghich", "(・ω<)", "wink", ""], ["nghich", "(^_-)", "nhaynhe", ""], ["nghich", "(^_−)☆", "nhaysao", ""], ["nghich", "(๑˃̵ᴗ˂̵)و", "xung", ""], ["nghich", "(｡•̀ᴗ•́｡)", "lemlinh", ""], ["nghich", "(￣▽￣)ゞ", "okela", ""], ["nghich", "(⌐■‿■)", "ngauqua", ""], ["nghich", "(　＾∇＾)ﾉ♪", "hatho", ""], ["nghich", "( ´艸｀)", "nhincuoi", ""], ["nghich", "(*≧艸≦)", "bummieng", ""], ["nghich", "(≧∇≦)/", "hohe", ""], ["nghich", "(ᵔ◡ᵔ)", "cuoiranh", ""], ["nghich", "(︶ω︶)", "gianmat", ""], ["nghich", "( ˘ ³˘)ノ°ﾟº❍｡", "thoibong", ""], ["nghich", "(￣▽￣*)ゞ", "cheche", ""], ["nghich", "(`∀´)Ψ", "quyquai", "giọng tinh quái, có âm mưu"], ["nghich", "(ﾉ≧∀≦)ﾉ", "nhanhnhau", ""], ["nghich", "(•ө•)♡", "chu", ""], ["nghich", "(-‿◦☀)", "nhayloe", ""], ["nghich", "ᕕ( ᐛ )ᕗ", "luot", ""], ["nghich", "(¬‿¬)b", "cungduoc", ""], ["nghich", "ヽ(￣ω￣(￣ω￣〃)ゝ", "chongchenh", ""], ["nghich", "(*￣▽￣)ノ", "lacla", ""], ["nghich", "(≧▽≦)ゞ", "duadua", ""], ["nghich", "( ´∀｀)ﾉ", "treunhe", ""], ["nghich", "(ꈍ◡ꈍ)", "tittit", ""], ["nghich", "(ㆁωㆁ)", "ngoaa", ""], ["nghich", "( ･ิз･ิ)", "phiu", ""], ["nghich", "( ´з｀)ﾉ", "hunggio", ""], ["nghich", "(°∀°)b", "oknha", ""], ["tutin", "( •̀ ω •́ )✧", "tutin", ""], ["tutin", "(￣^￣)ゞ", "venh", ""], ["tutin", "( ˘ ɜ˘) ♬♪♫", "huytsao", ""], ["tutin", "(￣▽￣)b", "good", ""], ["tutin", "(•̀o•́)ง", "manh", ""], ["tutin", "ᕦ(ò_óˇ)ᕤ", "lucsi", ""], ["tutin", "( ˙▿˙ )✧", "toasang", ""], ["tutin", "(◔‿◔)✧", "tinhkhon", ""], ["tutin", "(￣ω￣)ノ", "dochi", ""], ["tutin", "(*￣▽￣)b", "dinhcao", ""], ["tutin", "( ´ ▽ ` )b", "okluon", ""], ["tutin", "(＾ω＾)b", "dinh", ""], ["tutin", "d(￣◇￣)b", "tuyetvoi", ""], ["tutin", "(ノ￣ー￣)ノ", "thongtha", ""], ["tutin", "( ・ิω・ิ)", "laudieu", ""], ["tutin", "┌( ಠ‿ಠ)┘", "tudac", ""], ["tutin", "(─‿‿─)", "tumoan", "giọng tự mãn, hài lòng với bản thân"], ["tutin", "(⌐▀͡ ̯ʖ▀)", "trum", ""], ["tutin", "(￣‿￣)", "bietthua", ""], ["tutin", "(￣∀￣)", "dieu", ""], ["tutin", "(￣ー￣)ゞ", "chuyennho", ""], ["tutin", "( ￣ー￣)σ", "chiday", ""], ["tutin", "(⌐□_□)", "deokinh", ""], ["tutin", "(*￣ー￣)ﾉ", "dongchao", ""], ["tutin", "(•̀ᴗ•́)✧", "tutinnhe", ""], ["tutin", "( ･`ω･´)", "quyetchac", ""], ["tutin", "٩(ˊᗜˋ)و", "chacchan", ""], ["tutin", "(ง ͠° ͟ل͜ ͡°)ง", "tayto", ""], ["tutin", "(⌐■_■)✧", "chatlu", ""], ["tutin", "(￣‐￣)ゞ", "camket", ""], ["tutin", "( ¬‿¬)b", "giaoduoc", ""], ["tutin", "(⇀‿↼)", "tubong", ""], ["so", "(((；ꏿ_ꏿ；)))", "runlay", ""], ["so", "(;´Д`)", "lolang", ""], ["so", "(゜Д゜;)", "khiepso", ""], ["so", "(;;;*_*)", "runrun", ""], ["so", "(ﾟ□ﾟ;)", "thatkinh", ""], ["so", "(◎_◎;)", "chongmat", ""], ["so", "(꒪⌓꒪)", "kinhhai", ""], ["so", "(;ω;)", "sokhoc", ""], ["so", "＼(〇_ｏ)／", "cuuvoi", ""], ["so", "(っ°Д°;)っ", "lui", ""], ["so", "(｡ŏ_ŏ)", "ede", ""], ["so", "(;￣Д￣)", "lo", ""], ["so", "(・_・;)", "bonchon", ""], ["so", "(；・∀・)", "rungminh", ""], ["so", "(⊙﹏⊙)", "hoangso", ""], ["so", "(><)", "nhammat", ""], ["so", "(ŏ_ŏ)", "nhonhut", ""], ["so", "(つД｀)", "bierroi", ""], ["so", "(⑉⊙ȏ⊙)", "thot", ""], ["so", "(ノωヽ)", "bitmatso", ""], ["so", "(;ﾟДﾟ)ﾉ", "cuutoi", ""], ["so", "(((ﾟДﾟ;)))", "runcamcap", ""], ["so", "(；ﾟдﾟ)", "thotminh", ""], ["so", "(〒﹏〒)", "sokhiep", ""], ["so", "(;O;)", "hetvia", ""], ["so", "ヽ(;▽;)ノ", "chaytron", ""], ["so", "(⊙_⊙)ﾉ", "rutlui", ""], ["so", "(＞﹏＜)", "sothat", ""], ["so", "(((゜Д゜;)))", "runbuot", ""], ["so", "(;´༎ຶД༎ຶ`)", "khocso", ""], ["so", "(ﾟﾍﾟ;)", "hoilo", ""], ["so", "(꒪ȏ꒪)", "hoangday", ""], ["met", "(－_－) zzZ", "ngu", ""], ["met", "(∪｡∪)｡｡｡zzZ", "ngusay", ""], ["met", "(￣o￣) zzZZzzZZ", "ngay", ""], ["met", "( ˘ω˘ )ｽﾔｧ", "ngungon", ""], ["met", "(＿ ＿*) Z z z", "gucxuong", ""], ["met", "(-_-)zzz", "ngugat", ""], ["met", "(´〜｀*) zzz", "ngap", ""], ["met", "(ᴗ˳ᴗ)", "limdim", ""], ["met", "(´ヘ`;)", "kiet", ""], ["met", "(×_×)", "guc", ""], ["met", "(x_x)", "chetmet", ""], ["met", "(＿　＿|||)", "sup", ""], ["met", "(=ω=;)", "uoai", ""], ["met", "(¦3[▓▓]", "nambep", ""], ["met", "(っ´ω｀)っ", "luoi", ""], ["met", "(+_+)", "choangvang", ""], ["met", "(@_@)", "hoamat", ""], ["met", "(´ε｀；)", "thodai", ""], ["met", "(￣ρ￣)..zzZZ", "chayrai", ""], ["met", "(⊃‿⊂)", "thiep", ""], ["met", "( ˘o˘ )", "ngapnhe", ""], ["met", "_(:3」∠)_", "namdai", "giọng lười biếng, nằm ườn"], ["met", "(*_ _)人", "xinngu", ""], ["met", "(￣ー￣)zzz", "nguroi", ""], ["met", "(=_=)zzz", "ngulim", ""], ["met", "(-.-)Zzz", "ngumet", ""], ["met", "(´-ω-`)zz", "ngunhe", ""], ["met", "(ㅠ﹏ㅠ)", "duoisuc", ""], ["met", "(´-﹏-`；)", "thoho", ""], ["met", "(×﹏×)", "guctai", ""], ["met", "(꒦ິ⌓꒦ີ)", "omroi", "giọng mệt mỏi, đau ốm"], ["met", "(+.+)", "chongchanh", ""], ["met", "(￣□￣)zzz", "ngungu", ""], ["boiroi", "(・・ ) ?", "gi", ""], ["boiroi", "(・・?)", "sao", ""], ["boiroi", "(￢､￢;)", "phanvan", ""], ["boiroi", "(゜-゜)", "ngoac", ""], ["boiroi", "(；一ω一||)", "roi", ""], ["boiroi", "(゜。゜)", "ngoxo", ""], ["boiroi", "(⊙_☉)", "dauhoi", ""], ["boiroi", "(￣～￣;)", "nghinghi", ""], ["boiroi", "(ーー゛)", "dangnghi", ""], ["boiroi", "(；゜０゜)", "hamieng", ""], ["boiroi", "(ˇ_ˇ’)", "bankhoan", ""], ["boiroi", "( ˘・з・)", "nhamtinh", ""], ["boiroi", "(・・;)ゞ", "luongtung", ""], ["boiroi", "(｡･ˇ_ˇ･｡)", "suytu", ""], ["boiroi", "(°ヘ°)", "chaumay", ""], ["boiroi", "( ・◇・)？", "hoingo", ""], ["boiroi", "(￣‥￣;)", "nande", ""], ["boiroi", "Σ(・_・;)", "lahoac", ""], ["boiroi", "(・o・)?", "ha", ""], ["boiroi", "( ・ω・)?", "thacmac", ""], ["boiroi", "(　･ิω･ิ)", "suytinh", ""], ["boiroi", "(◑_◐)", "daodao", ""], ["boiroi", "(´･_･`)", "luongly", ""], ["boiroi", "(・・?)ﾉ", "hoinho", ""], ["boiroi", "(゜_゜>)", "ngonghieng", ""], ["boiroi", "(・_・?)", "lasao", ""], ["boiroi", "(￣ヘ￣)?", "quainhi", ""], ["boiroi", "(・ ・;)", "ngolang", ""], ["boiroi", "(；・_・)?", "hoicham", ""], ["boiroi", "( ˘・_・˘)", "nghingoi", ""], ["boiroi", "(。・_・。)?", "ngacngoe", ""], ["boiroi", "(?_?)", "hieukhong", ""], ["boiroi", "(゜ロ゜;)?", "gico", ""], ["xinloi", "m(_ _)m", "xinloi", ""], ["xinloi", "(シ_ _)シ", "cuichao", ""], ["xinloi", "<(_ _)>", "camon", ""], ["xinloi", "(｡-人-｡)", "nanni", ""], ["xinloi", "(人´∀`)", "camonnhe", ""], ["xinloi", "(m´・ω・｀)m", "xintha", ""], ["xinloi", "m(｡≧ｴ≦｡)m", "vanxin", ""], ["xinloi", "(｡•́ - •̀｡)", "aynay", ""], ["xinloi", "(人 •͈ᴗ•͈)", "xinxin", ""], ["xinloi", "(っ´ω`c)", "bietloi", ""], ["xinloi", "(｡ᵕ ᵕ｡)", "chanthanh", ""], ["xinloi", "ヾ(＿ ＿*)", "thongcam", ""], ["xinloi", "(*´∀`)ゞ", "tks", ""], ["xinloi", "(ᴗ͈ˬᴗ͈)ꕤ", "tanghoa", ""], ["xinloi", "m(._.)m", "nhanloi", ""], ["xinloi", "(〃・ω・〃)ゞ", "ngaicamon", ""], ["xinloi", "＿|￣|○", "quylay", ""], ["xinloi", "orz", "orz", ""], ["xinloi", "( ˘͈ ᵕ ˘͈♡)", "bieton", ""], ["xinloi", "(*・ω・)ﾉ", "vangoi", ""], ["xinloi", "(￣ー￣;)ゞ", "loiminh", ""], ["xinloi", "(´；ω；)人", "nuoclan", ""], ["xinloi", "(｡•́︿•̀｡)ゞ", "loilam", ""], ["xinloi", "m(_ _;)m", "xinloinhe", ""], ["xinloi", "(ノ_<)ゞ", "hoihan", ""], ["xinloi", "(シ. .)シ", "cuithap", ""], ["xinloi", "(´；ω；`)ゞ", "xucdongcam", ""], ["xinloi", "(*-人-)", "caunguyen", ""], ["xinloi", "(人 •́ ω •̀ )", "xinnhe", ""], ["xinloi", "(*_ _)ﾉ", "kinhchao", ""], ["xinloi", "(*ᴗ͈ˬᴗ͈)ꕤ*.ﾟ", "tanghoanhe", ""], ["xinloi", "(⁄ ⁄•⁄ω⁄•⁄ ⁄)ゞ", "ngaixinloi", ""], ["quyettam", "٩(๑•̀ω•́๑)۶", "quyettam", ""], ["quyettam", "(ง •̀_•́)ง", "thachdau", ""], ["quyettam", "(｀・ω・´)", "nghiemtuc", ""], ["quyettam", "٩(•̀ᴗ•́)۶", "hanghai", ""], ["quyettam", "(ง'̀-'́)ง", "danhnhau", ""], ["quyettam", "ᕙ(⇀‸↼‶)ᕗ", "gonghet", ""], ["quyettam", "(ﾉ>ω<)ﾉ", "xungphong", ""], ["quyettam", "＼(￣▽￣)／", "covu", ""], ["quyettam", "٩(◕‿◕｡)۶", "lenthoi", ""], ["quyettam", "(｀へ´)≡3", "hamho", ""], ["quyettam", "(•̀ω•́ )ゞ", "ro", ""], ["quyettam", "(ﾉ`Д´)ﾉ彡", "lamthoi", ""], ["quyettam", "ᕦ(ò_ó)ᕤ", "tapgym", ""], ["quyettam", "( •̀ᴗ•́ )و ̑̑", "cogang", ""], ["quyettam", "(ノ・∀・)ノ", "dithoi", ""], ["quyettam", "＼(◎o◎)／", "tuyet", ""], ["quyettam", "＼(^o^)／", "banzai", ""], ["quyettam", "(｀∀´)ゞ", "tuanlenh", ""], ["quyettam", "(ง ˙o˙)ว", "chienluon", ""], ["quyettam", "( ｀ー´)ノ", "batdau", ""], ["quyettam", "٩(ˊ〇ˋ*)و", "sansang", ""], ["quyettam", "(ﾒ｀ﾛ´)/", "cocong", ""], ["quyettam", "٩(๑`^´๑)۶", "gonglen", ""], ["quyettam", "(ง •̀ω•́)ง✧", "chienthoi", ""], ["quyettam", "ᕙ(`▿´)ᕗ", "khoeroi", ""], ["quyettam", "(۶•̀ᴗ•́)۶", "xongpha", ""], ["quyettam", "＼(•̀ω•́)／", "tienlen", ""], ["quyettam", "( •̀ω•́ )σ", "chitoi", ""], ["quyettam", "(ﾉ･ω･)ﾉ", "lamlien", ""], ["quyettam", "٩( ᐛ )و", "covuvui", ""], ["quyettam", "(งಠ_ಠ)ง", "dauden", ""], ["quyettam", "ᕦ(ò ᴥ ó)ᕥ", "giuvung", ""], ["thu", "ᵔ(oo)ᵔ", "bo", ""], ["thu", "(=^･ω･^=)", "meo", ""], ["thu", "(^・ω・^ )", "meomeo", ""], ["thu", "ฅ^•ﻌ•^ฅ", "meocao", ""], ["thu", "(=①ω①=)", "meomo", ""], ["thu", "(ΦωΦ)", "meorinh", ""], ["thu", "ʕ•ᴥ•ʔ", "gau", ""], ["thu", "ʕ￫ᴥ￩ʔ", "gaucon", ""], ["thu", "ʕっ•ᴥ•ʔっ", "gauom", ""], ["thu", "(ᵔᴥᵔ)", "gaucute", ""], ["thu", "U・ᴥ・U", "cho", ""], ["thu", "(◕ᴥ◕ʋ)", "cun", ""], ["thu", "▼・ᴥ・▼", "chocon", ""], ["thu", "(・⊝・)", "chim", ""], ["thu", "( ・ε・)", "ga", ""], ["thu", "(｀(●●)´)", "heo", ""], ["thu", "(ᵔ(●●)ᵔ)", "heocon", ""], ["thu", "／(･ × ･)＼", "thocon", ""], ["thu", "(＾• ω •＾)", "meoxinh", ""], ["thu", "(∪･ω･)", "chongoan", ""], ["thu", "くコ:彡", "muc", ""], ["thu", "ᓚᘏᗢ", "meonam", ""], ["thu", "(V)(;,,;)(V)", "cua", ""], ["thu", "(•ㅅ•)", "thonho", ""], ["thu", "(=ↀωↀ=)", "meotron", ""], ["thu", "(=｀ω´=)", "meocau", ""], ["thu", "(^._.^)ﾉ", "meochao", ""], ["thu", "ฅ(^・ω・^ฅ)", "meovuot", ""], ["thu", "ʕ•̀ω•́ʔ✧", "gaungau", ""], ["thu", "ʕ´•ᴥ•`ʔ", "gaubuon", ""], ["thu", "ʕ ꈍᴥꈍʔ", "gaungu", ""], ["thu", "U^ェ^U", "chovui", ""], ["thu", "∪･ω･∪", "choxinh", ""], ["thu", "(・ө・)", "chimse", ""], ["an", "(っ˘ڡ˘ς)", "ngon", ""], ["an", "( ˘▽˘)っ♨", "nong", ""], ["an", "(*´ڡ`●)", "them", ""], ["an", "(￣﹃￣)", "nuocmieng", ""], ["an", "(*´з`)口ﾟ｡ﾟ口(・∀・ )", "canly", ""], ["an", "(〃￣ω￣〃)ゞ", "no", ""], ["an", "( ˘▽˘)っ旦", "uongtra", ""], ["an", "(ღ˘ڡ˘ღ)", "ngonqua", ""], ["an", "(っ˘ڡ˘)っ", "moian", ""], ["an", "( •́ ﹃ •̀ )", "doibung", ""], ["an", "(´・ω・)っ由", "quatang", ""], ["an", "(˘ڡ˘)", "nemthu", ""], ["an", "(￣ｰ￣)旦", "nhapngum", ""], ["an", "(*´▽`)_旦~~", "cafe", ""], ["an", "( o˘◡˘o) ┌iii┐", "sinhnhat", ""], ["an", "( ˘ ³˘)♨", "thoinong", ""], ["an", "(*ﾟ∀ﾟ)っ旦", "moinuoc", ""], ["an", "(〃￣︶￣)人(￣︶￣〃)", "canhau", ""], ["an", "(￣ρ￣)", "thamthem", ""], ["an", "( ˙༥˙ )", "nhai", ""], ["an", "(๑´ڡ`๑)", "liem", ""], ["an", "(⌒▽⌒)♨", "annong", ""], ["an", "(っ´ڡ`c)", "anngon", ""], ["an", "(*￣¬￣)", "liemmep", ""], ["an", "ヽ(＾Д＾)ﾉ旦", "lyto", ""], ["an", "( ˘ڡ˘)♡", "ngonlam", ""], ["an", "(*´ω`)o旦", "trasua", ""], ["an", "(っ˘▽˘)っ", "choan", ""], ["an", "( ﾟдﾟ)つ旦", "mangnuoc", ""], ["an", "(〃´〇`〃)", "hamtham", ""], ["an", "(っ’ヮ’c)", "themqua", ""], ["an", "(ノ´ヮ`)ノ旦", "nangly", ""], ["chao", "(・ω・)ノ", "hi", ""], ["chao", "ヾ(・ω・*)", "hello", ""], ["chao", "(^-^)/", "chaoban", ""], ["chao", "ヾ(＾-＾)ノ", "chaoca", ""], ["chao", "( ﾟ▽ﾟ)/", "yo", ""], ["chao", "ヾ(☆▽☆)", "chaoxinh", ""], ["chao", "(ﾉ^∇^)", "chaoem", ""], ["chao", "(•◡•)/", "chaonhe", ""], ["chao", "(＾０＾)ノ", "bye", ""], ["chao", "( ´ ∀ `)ノ～ ♡", "byebye", ""], ["chao", "(｡･ω･｡)ﾉ", "pp", ""], ["chao", "(T_T)/~~~", "luuluyen", "giọng lưu luyến, không nỡ chia tay"], ["chao", "(￣▽￣)/♫•*¨*•.¸¸♪", "chaohat", ""], ["chao", "(ﾉ´∀｀*)ﾉ", "denroi", ""], ["chao", "(・∀・)ノ", "alo", ""], ["chao", "(^_^)/~", "hengap", ""], ["chao", "(*ˊᵕˋ*)ﾉ", "chaosang", ""], ["chao", "(ᵔ◡ᵔ)ノ", "chaokhe", ""], ["chao", "(*￣0￣)ノ", "eyy", ""], ["chao", "( ^_^)／", "chaokhach", ""], ["chao", "ヾ(°∇°*)", "oikia", ""], ["chao", "(*^▽^)/", "chaochao", ""], ["chao", "ヾ(^ω^*)", "halo", ""], ["chao", "(・ω・)ﾉ~", "bai", ""], ["chao", "(´・ω・)ﾉ", "chaonha", ""], ["chao", "ヾ(*´∀｀*)ﾉ", "chaovui", ""], ["chao", "( ´ ∀ `)ﾉ", "chaobe", ""], ["chao", "(｡･∀･)ﾉﾞ", "heyo", ""], ["chao", "(￣ー￣)ﾉ", "chaothoi", ""], ["chao", "ヾ(￣▽￣)", "chaonhanh", ""], ["chao", "(＾▽＾)ノ", "chaoanh", ""], ["div", "ᶻ 𝗓 𐰁ᶻ 𝗓 𐰁ᶻ 𝗓 𐰁", "ngancach1", "", true], ["div", "°❀⋆.ೃ࿔*:･°❀⋆.ೃ࿔*:･", "ngancach2", "", true], ["div", "✦•┈๑⋅⋯ ⋯⋅๑┈•✦", "ngancach3", "", true], ["div", "﹌﹌﹌﹌﹌﹌﹌﹌", "ngancach4", "", true], ["div", "── ⋆⋅𖤓⋅⋆ ──", "ngancach5", "", true], ["div", "𓆝 𓆟 𓆞 𓆝 𓆟", "ngancach6", "", true], ["div", "────۶ৎ────", "ngancach7", "", true], ["div", ". ܁₊ ⊹ . ܁ ⟡ ܁ . ⊹ ₊ ܁", "ngancach8", "", true], ["div", "─── ⋆⋅☆⋅⋆ ───", "ngancach9", "", true], ["div", "⋅•⋅⊰∙∘☽༓☾∘∙⊱⋅•⋅", "ngancach10", "", true], ["div", "༺═────────────═༻", "ngancach11", "", true], ["div", "─── ･ ｡ﾟ☆: *.☽ .* :☆ﾟ. ───", "ngancach12", "", true]];

  const DEFAULT_CFG = {
    kaoMode: 'insert',
    kaoTone: true,
    kaoAc: true,
    kaoAutoEscape: true,
    kaoQuickBtn: true,
    sysCmdAc: true,
    sysCmdAutoScan: false,
    cmdSubTab: 'main',
    userSheetUrl: '',
    draftRecovery: true,
    charLinkAuto: true,
    gmailLogAuto: true,
    migratedFromLegacy: false
  };

  let CFG = Object.assign({}, DEFAULT_CFG, Store.get(LS_CFG, {}) || {});
  if (!CFG.migratedFromLegacy) {
    try {
      const leg = Store.get(LEGACY_LS_CFG, null);
      if (leg && typeof leg === 'object') {
        for (const k of ['kaoMode', 'kaoTone', 'kaoAc', 'kaoAutoEscape', 'kaoQuickBtn', 'sysCmdAc', 'sysCmdAutoScan', 'cmdSubTab', 'userSheetUrl', 'draftRecovery', 'charLinkAuto', 'gmailLogAuto']) {
          if (k in leg && leg[k] !== undefined) CFG[k] = leg[k];
        }
      }
    } catch (e) {}
    CFG.migratedFromLegacy = true;
    Store.set(LS_CFG, CFG);
  }
  if (!['insert', 'copy'].includes(CFG.kaoMode)) CFG.kaoMode = 'insert';
  if (!['main', 'user'].includes(CFG.cmdSubTab)) CFG.cmdSubTab = 'main';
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
  const saveCfg = () => Store.set(LS_CFG, CFG);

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
  const getChatId = () => (location.pathname.match(/\/prompts\/([^/?#]+)/) || [])[1] || 'root';
  const getCurrentSysCmds = () => {
    const cid = getChatId();
    return Array.isArray(SYS_CMDS_MAP[cid]) ? SYS_CMDS_MAP[cid] : [];
  };

  let SHEET_CMDS = Store.get('grim_sheetCmds_v2', []);
  if (!Array.isArray(SHEET_CMDS)) SHEET_CMDS = [];
  let USER_SHEET_CMDS = Store.get('grim_userSheetCmds_v1', []);
  if (!Array.isArray(USER_SHEET_CMDS)) USER_SHEET_CMDS = [];

  // ==================== DOM & TIỆN ÍCH CƠ BẢN ====================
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

  function normViKey(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  }
  function normViSlug(str) {
    return normViKey(str).replace(/\s+/g, '');
  }

  let toastTm = 0;
  function showToast(msg, ms = 2200) {
    let t = document.getElementById('kao-toast');
    if (!t) { t = h('div', { id: 'kao-toast', 'data-pico': '1', 'data-kao': '1' }); document.body.append(t); }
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

  // ==================== ĐỒNG BỘ MÀU THEO CAT PAINTING (HOẶC TỰ PHÁT HIỆN SÁNG/TỐI) ====================
  function isDarkScreen() {
    try {
      const cs = window.getComputedStyle(document.documentElement).colorScheme || '';
      if (cs.includes('dark') && !cs.includes('light')) return true;
      if (cs.includes('light') && !cs.includes('dark')) return false;
    } catch (e) {}
    const b = document.body, d = document.documentElement;
    if ((b && b.classList.contains('dark-theme')) || (d && d.classList.contains('dark-theme'))) return true;
    if ((b && b.classList.contains('light-theme')) || (d && d.classList.contains('light-theme'))) return false;
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return true; }
  }

  let _lastAddonDark = null;
  function injectAddonCSS(force = false) {
    let st = document.getElementById('kao-addon-style');
    const created = !st;
    if (!st) {
      st = document.createElement('style');
      st.id = 'kao-addon-style';
      st.setAttribute('data-kao', '1');
      (document.head || document.documentElement).appendChild(st);
    }
    const dark = isDarkScreen();
    if (!force && !created && _lastAddonDark === dark) return;
    _lastAddonDark = dark;
    const bgSolid = dark ? 'rgba(20, 21, 34, 0.96)' : 'rgba(252, 250, 246, 0.97)';
    const cardSolid = dark ? 'rgba(30, 32, 48, 0.92)' : 'rgba(244, 241, 234, 0.95)';
    const inputBg = dark ? 'rgba(13, 14, 24, 0.92)' : 'rgba(255, 255, 255, 0.96)';
    const textCol = dark ? '#F3F4F6' : '#1E293B';
    const mutedCol = dark ? '#9CA3AF' : '#64748B';
    const priVar = `var(--grim-md-bd, ${dark ? '#8B7EC8' : '#6366F1'})`;
    const accVar = `var(--grim-bold, ${dark ? '#C4B5FD' : '#4F46E5'})`;
    const lineCol = dark ? 'rgba(165, 180, 252, 0.36)' : 'rgba(99, 102, 241, 0.32)';
    const hoverBg = dark ? 'rgba(139, 126, 200, 0.24)' : 'rgba(99, 102, 241, 0.14)';
    const onBg = dark ? 'rgba(139, 126, 200, 0.36)' : 'rgba(99, 102, 241, 0.22)';

    st.textContent = `
      :root {
        --kao-ui: var(--font-ui, 'Be Vietnam Pro', system-ui, -apple-system, sans-serif);
        --kao-code: var(--font-code, ui-monospace, SFMono-Regular, Menlo, monospace);
        --kao-bg: ${bgSolid};
        --kao-card: ${cardSolid};
        --kao-input: ${inputBg};
        --kao-text: ${textCol};
        --kao-muted: ${mutedCol};
        --kao-pri: ${priVar};
        --kao-acc: ${accVar};
        --kao-line: ${lineCol};
        --kao-hover: ${hoverBg};
        --kao-on: ${onBg};
      }

      /* Nút mở nhanh Kaomoji & Shortcut cạnh nút Run — luôn hiện cả khi bật Thu gọn ô nhập 1 dòng */
      #kao-quick-btn {
        width: 32px !important; height: 32px !important; flex: 0 0 32px !important;
        padding: 0 !important; margin: 0 4px 0 0 !important; border-radius: 50% !important;
        display: inline-flex !important; align-items: center !important; justify-content: center !important;
        background: var(--kao-card) !important; color: var(--kao-text) !important;
        border: 1.4px solid var(--kao-line) !important; cursor: pointer !important;
        transition: transform 0.12s ease, background 0.14s ease, border-color 0.14s ease !important;
        box-sizing: border-box !important; vertical-align: middle !important;
      }
      #kao-quick-btn:hover, #kao-quick-btn.is-on {
        background: var(--kao-on) !important; border-color: var(--kao-pri) !important; color: var(--kao-acc) !important;
      }
      #kao-quick-btn svg {
        width: 17px !important; height: 17px !important; stroke: currentColor !important; fill: none !important;
        stroke-width: 1.9 !important; stroke-linecap: round !important; stroke-linejoin: round !important;
      }
      html[data-grim-compact-prompt="1"]:not([data-grim-zen="1"]) #kao-quick-btn,
      html[data-grim-compact-prompt="1"]:not([data-grim-zen="1"]) #kao-quick-btn[data-grim-p-aux="1"] {
        display: inline-flex !important; width: 28px !important; height: 28px !important;
        flex: 0 0 28px !important; margin: 0 3px 0 0 !important;
      }
      html[data-grim-zen="1"] #kao-quick-btn,
      html[data-grim-zen="1"] #kao-qa-panel,
      html[data-grim-zen="1"] #kao-ac,
      html[data-grim-zen="1"] #kao-draft-bar,
      html[data-grim-zen="1"] #kao-draft-status,
      html[data-grim-zen="1"] #kao-syscmd-bar,
      html[data-grim-zen="1"] #kao-upd-bar {
        display: none !important;
      }

      /* Bảng chính #kao-qa-panel */
      #kao-qa-panel, .kao-qa-panel {
        position: fixed !important; z-index: 2147482020 !important;
        display: none !important; flex-direction: column !important; gap: 8px !important;
        width: min(362px, calc(100vw - 20px)) !important; max-height: min(64dvh, 480px) !important;
        padding: 11px !important; box-sizing: border-box !important; overflow: hidden !important;
        background: var(--kao-bg) !important; color: var(--kao-text) !important;
        border: 1.6px solid var(--kao-pri) !important; border-radius: 13px !important;
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.48) !important;
        backdrop-filter: blur(14px) saturate(135%) !important; -webkit-backdrop-filter: blur(14px) saturate(135%) !important;
        font-family: var(--kao-ui) !important;
      }
      #kao-qa-panel.is-open, .kao-qa-panel.is-open { display: flex !important; }
      .kao-ooc-head {
        flex: 0 0 auto !important; display: flex !important; align-items: center !important; justify-content: space-between !important;
        gap: 6px !important; cursor: grab !important; touch-action: none !important; user-select: none !important;
        padding-bottom: 5px !important; border-bottom: 1.4px dashed var(--kao-line) !important;
      }
      .kao-ooc-title {
        font-family: var(--kao-code) !important; font-size: 10.5px !important; font-weight: 900 !important;
        color: var(--kao-acc) !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
      }
      .kao-ooc-tools { display: flex !important; align-items: center !important; gap: 4px !important; flex: none !important; }
      .kao-ib {
        width: 25px !important; height: 25px !important; padding: 0 !important; border-radius: 7px !important;
        display: inline-flex !important; align-items: center !important; justify-content: center !important;
        background: var(--kao-card) !important; color: var(--kao-text) !important;
        border: 1.3px solid var(--kao-line) !important; cursor: pointer !important;
      }
      .kao-ib:hover, .kao-ib.active { background: var(--kao-on) !important; border-color: var(--kao-pri) !important; color: var(--kao-acc) !important; }
      .kao-ib svg { width: 13px !important; height: 13px !important; stroke: currentColor !important; fill: none !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }

      .kao-subtabs { flex: 0 0 auto !important; display: flex !important; gap: 4px !important; }
      .kao-subtab {
        flex: 1 !important; padding: 5px 4px !important; border-radius: 8px !important; white-space: nowrap !important;
        border: 1.4px solid var(--kao-line) !important; background: var(--kao-card) !important; color: var(--kao-muted) !important;
        font-family: var(--kao-ui) !important; font-size: 10.8px !important; font-weight: 700 !important; cursor: pointer !important; text-align: center !important;
      }
      .kao-subtab.is-on { background: var(--kao-on) !important; border-color: var(--kao-pri) !important; color: var(--kao-text) !important; font-weight: 900 !important; }

      .kao-btn {
        padding: 5px 8px !important; border-radius: 7px !important; border: 1.4px solid var(--kao-line) !important;
        background: var(--kao-card) !important; color: var(--kao-text) !important;
        font-family: var(--kao-ui) !important; font-size: 11px !important; font-weight: 700 !important; cursor: pointer !important; text-align: center !important;
      }
      .kao-btn:hover { background: var(--kao-hover) !important; border-color: var(--kao-pri) !important; }
      .kao-btn.on { background: var(--kao-on) !important; border-color: var(--kao-pri) !important; color: var(--kao-text) !important; font-weight: 900 !important; }
      .kao-save-btn {
        width: 100% !important; padding: 8px !important; border-radius: 9px !important; border: 1.5px solid var(--kao-pri) !important;
        background: var(--kao-on) !important; color: var(--kao-text) !important;
        font-family: var(--kao-code) !important; font-size: 11.5px !important; font-weight: 900 !important; cursor: pointer !important;
      }
      .kao-input, .kao-search {
        flex: 1 1 auto !important; min-width: 0 !important; width: 100% !important; padding: 6px 9px !important;
        border-radius: 8px !important; border: 1.4px solid var(--kao-line) !important; background: var(--kao-input) !important;
        color: var(--kao-text) !important; font-family: var(--kao-ui) !important; font-size: 11.5px !important; box-sizing: border-box !important;
      }

      /* Kaomoji grid & cats */
      .kao-cats-bar { flex: 0 0 auto !important; display: flex !important; align-items: center !important; gap: 3px !important; min-width: 0 !important; }
      .kao-nav {
        flex: 0 0 22px !important; width: 22px !important; height: 24px !important; padding: 0 !important;
        border-radius: 7px !important; border: 1.3px solid var(--kao-line) !important; background: var(--kao-card) !important; color: var(--kao-acc) !important;
        font-family: var(--kao-code) !important; font-size: 13px !important; font-weight: 900 !important; cursor: pointer !important;
        display: inline-flex !important; align-items: center !important; justify-content: center !important;
      }
      .kao-cats {
        flex: 1 1 0 !important; min-width: 0 !important; display: flex !important; flex-wrap: nowrap !important; align-items: center !important;
        min-height: 28px !important; overflow-x: auto !important; overflow-y: hidden !important; gap: 5px !important; padding: 2px 0 3px 0 !important; scrollbar-width: none !important;
      }
      .kao-cats::-webkit-scrollbar { display: none !important; }
      .kao-cat {
        flex: 0 0 auto !important; display: inline-flex !important; align-items: center !important; gap: 4px !important;
        padding: 3.5px 8px !important; border-radius: 999px !important; white-space: nowrap !important; line-height: 1.2 !important;
        border: 1.3px solid var(--kao-line) !important; background: var(--kao-card) !important; color: var(--kao-text) !important;
        font-family: var(--kao-ui) !important; font-size: 10.5px !important; font-weight: 700 !important; cursor: pointer !important;
      }
      .kao-cat i { width: 6px !important; height: 6px !important; border-radius: 50% !important; display: inline-block !important; flex: none !important; }
      .kao-cat em { font-style: normal !important; opacity: 0.68 !important; font-size: 9.5px !important; }
      .kao-cat.is-on { background: var(--kao-on) !important; border-color: var(--kao-pri) !important; font-weight: 900 !important; }
      .kao-tone-bar {
        flex: 0 0 auto !important; padding: 5px 8px !important; border-radius: 7px !important; font-size: 10.5px !important; line-height: 1.35 !important;
        background: var(--kao-card) !important; border: 1px dashed var(--kao-line) !important; color: var(--kao-text) !important;
      }
      .kao-grid {
        flex: 1 1 auto !important; min-height: 110px !important; max-height: 30dvh !important;
        display: grid !important; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)) !important;
        align-content: start !important; gap: 5px !important; overflow-y: auto !important; padding-right: 2px !important;
      }
      .kao-item {
        padding: 7px 5px !important; border-radius: 8px !important; border: 1.3px solid var(--kao-line) !important;
        background: var(--kao-card) !important; color: var(--kao-text) !important;
        font-family: system-ui, -apple-system, sans-serif !important; font-size: 12px !important; line-height: 1.25 !important;
        text-align: center !important; cursor: pointer !important; word-break: break-word !important; white-space: pre-wrap !important;
      }
      .kao-item.is-wide { grid-column: span 2 !important; font-family: var(--kao-code) !important; font-size: 11px !important; }
      .kao-item.is-own { border-color: var(--kao-pri) !important; }
      .kao-item small { display: block !important; font-size: 8.8px !important; opacity: 0.72 !important; margin-top: 2px !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; }
      .kao-item:hover { background: var(--kao-hover) !important; border-color: var(--kao-pri) !important; }

      /* SysCmd chips & Share lệnh */
      .kao-ooc-chips { display: flex !important; flex-wrap: wrap !important; gap: 6px !important; overflow-y: auto !important; max-height: 30dvh !important; }
      .kao-chip { display: inline-flex !important; align-items: center !important; background: var(--kao-card) !important; border: 1.4px solid var(--kao-line) !important; border-radius: 999px !important; }
      .kao-chip.is-on { background: var(--kao-on) !important; border-color: var(--kao-pri) !important; }
      .kao-chip-btn { background: transparent !important; border: none !important; color: var(--kao-text) !important; padding: 5px 10px !important; font-family: var(--kao-ui) !important; font-size: 11.5px !important; font-weight: 700 !important; cursor: pointer !important; }
      .kao-chip-del { width: 18px !important; height: 18px !important; margin-right: 4px !important; padding: 0 !important; border-radius: 999px !important; border: 1px solid var(--kao-line) !important; background: var(--kao-input) !important; color: var(--kao-acc) !important; font-size: 10px !important; cursor: pointer !important; }
      .kao-cmd-list { display: flex !important; flex-direction: column !important; gap: 5px !important; overflow-y: auto !important; max-height: 26dvh !important; padding-right: 2px !important; }
      .kao-cmd-row { display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; padding: 6px 8px !important; border-radius: 8px !important; border: 1.3px solid var(--kao-line) !important; background: var(--kao-card) !important; }
      .kao-cmd-info { min-width: 0 !important; flex: 1 !important; cursor: pointer !important; }
      .kao-cmd-name { font-size: 11.5px !important; font-weight: 700 !important; color: var(--kao-text) !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
      .kao-cmd-prev { font-size: 10px !important; color: var(--kao-muted) !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; margin-top: 1px !important; }
      .kao-cmd-acts { display: flex !important; align-items: center !important; gap: 4px !important; flex: none !important; }

      /* Kho Link Char & Sổ Chat */
      .kao-lk-tabs { display: flex !important; gap: 4px !important; margin-bottom: 5px !important; }
      .kao-lk-tab { flex: 1 !important; padding: 5px 6px !important; border-radius: 8px !important; border: 1.3px solid var(--kao-line) !important; background: var(--kao-card) !important; color: var(--kao-text) !important; font-size: 10.5px !important; font-weight: 800 !important; cursor: pointer !important; }
      .kao-lk-tab.is-on { background: var(--kao-on) !important; border-color: var(--kao-pri) !important; }
      .kao-lk-chips { display: flex !important; flex-wrap: nowrap !important; overflow-x: auto !important; gap: 4px !important; padding: 2px 0 5px !important; scrollbar-width: none !important; }
      .kao-lk-chips::-webkit-scrollbar { display: none !important; }
      .kao-lk-chip { flex: none !important; padding: 3px 8px !important; border-radius: 999px !important; border: 1.2px solid var(--kao-line) !important; background: var(--kao-card) !important; color: var(--kao-text) !important; font-size: 10px !important; font-weight: 700 !important; cursor: pointer !important; white-space: nowrap !important; }
      .kao-lk-chip.is-on { background: var(--kao-on) !important; border-color: var(--kao-pri) !important; }
      .kao-lk-list { display: flex !important; flex-direction: column !important; gap: 5px !important; overflow-y: auto !important; max-height: 24dvh !important; padding-right: 2px !important; }
      .kao-lk-card { padding: 6px 8px !important; border-radius: 8px !important; border: 1.3px solid var(--kao-line) !important; background: var(--kao-card) !important; }
      .kao-lk-row { display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; }
      .kao-lk-main { flex: 1 !important; min-width: 0 !important; text-align: left !important; background: transparent !important; border: none !important; padding: 0 !important; color: var(--kao-text) !important; cursor: pointer !important; }
      .kao-lk-ttl { display: block !important; font-size: 11.5px !important; font-weight: 800 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
      .kao-lk-meta { display: flex !important; flex-wrap: wrap !important; gap: 5px !important; margin-top: 2px !important; font-family: var(--kao-code) !important; font-size: 9.5px !important; color: var(--kao-muted) !important; }
      .kao-lk-pill { padding: 0 5px !important; border-radius: 4px !important; background: var(--kao-on) !important; color: var(--kao-acc) !important; font-weight: 800 !important; }
      .kao-lk-snip { font-size: 10px !important; color: var(--kao-muted) !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; margin-top: 2px !important; }
      .kao-lk-acts { display: flex !important; gap: 3px !important; flex: none !important; }

      /* Autocomplete popup */
      #kao-ac {
        position: fixed !important; z-index: 2147482300 !important; display: none !important; flex-direction: column !important; gap: 2px !important;
        min-width: 220px !important; max-width: min(320px, calc(100vw - 20px)) !important; padding: 5px !important; box-sizing: border-box !important;
        background: var(--kao-bg) !important; color: var(--kao-text) !important; border: 1.5px solid var(--kao-pri) !important; border-radius: 10px !important;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45) !important; backdrop-filter: blur(12px) !important; -webkit-backdrop-filter: blur(12px) !important;
      }
      #kao-ac.is-open { display: flex !important; }
      .kao-ac-it {
        display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important;
        width: 100% !important; padding: 5px 8px !important; border: none !important; border-radius: 7px !important;
        background: transparent !important; color: var(--kao-text) !important; font-size: 12px !important; cursor: pointer !important; text-align: left !important;
      }
      .kao-ac-it.is-on, .kao-ac-it:hover { background: var(--kao-on) !important; color: var(--kao-acc) !important; }
      .kao-ac-it.is-sys b { font-family: var(--kao-code) !important; font-size: 12px !important; color: var(--kao-acc) !important; }
      .kao-ac-it small { font-family: var(--kao-code) !important; font-size: 10px !important; opacity: 0.72 !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; max-width: 150px !important; }
      .kao-ac-hint { font-size: 9.5px !important; opacity: 0.68 !important; padding: 3px 6px 1px !important; border-top: 1px dashed var(--kao-line) !important; text-align: center !important; }

      /* Draft recovery bar, status pill, SysCmd bar, Update bar & Toast */
      #kao-draft-bar, #kao-syscmd-bar {
        position: fixed !important; left: 50% !important; bottom: 86px !important; transform: translateX(-50%) !important;
        z-index: 2147483405 !important; display: none !important; align-items: center !important; gap: 6px !important; flex-wrap: wrap !important;
        max-width: min(520px, calc(100vw - 20px)) !important; padding: 7px 11px !important; box-sizing: border-box !important;
        background: var(--kao-bg) !important; color: var(--kao-text) !important; border: 1.5px solid var(--kao-pri) !important; border-radius: 11px !important;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45) !important; font-family: var(--kao-ui) !important; font-size: 11.5px !important;
      }
      #kao-syscmd-bar { bottom: 132px !important; z-index: 2147483410 !important; }
      #kao-draft-bar.is-show, #kao-syscmd-bar.is-show { display: flex !important; }
      #kao-draft-status {
        position: fixed !important; right: 12px !important; left: auto !important; top: 52px; bottom: auto !important;
        transform: translateY(4px) !important;
        z-index: 2147483390 !important; padding: 3px 9px !important; border-radius: 999px !important;
        background: var(--kao-bg) !important; color: var(--kao-muted) !important; border: 1.2px solid var(--kao-line) !important;
        font-family: var(--kao-code) !important; font-size: 9.5px !important; font-weight: 800 !important;
        white-space: nowrap !important; max-width: calc(100vw - 24px) !important; overflow: hidden !important; text-overflow: ellipsis !important;
        pointer-events: none !important; opacity: 0 !important; transition: opacity 0.16s ease, transform 0.16s ease !important;
      }
      #kao-draft-status.is-show { opacity: 0.92 !important; transform: translateY(0) !important; }
      #kao-draft-status.is-err { color: #FCA5A5 !important; border-color: rgba(239, 68, 68, 0.65) !important; }

      #kao-upd-bar {
        position: fixed !important; top: 52px !important; left: 50% !important; transform: translateX(-50%) !important;
        z-index: 2147482455 !important; display: flex !important; align-items: center !important; gap: 7px !important;
        padding: 5px 8px 5px 12px !important; max-width: calc(100vw - 24px) !important; border-radius: 10px !important;
        background: var(--kao-bg) !important; color: var(--kao-text) !important; border: 1.5px solid var(--kao-pri) !important;
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.42) !important; font-family: var(--kao-code) !important; font-size: 11px !important; font-weight: 800 !important;
      }
      #kao-upd-bar span { overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; }

      #kao-toast {
        position: fixed !important; left: 50% !important; bottom: 92px !important; transform: translate(-50%, 10px) !important;
        z-index: 2147483510 !important; padding: 8px 15px !important; border-radius: 10px !important;
        background: var(--kao-bg) !important; color: var(--kao-text) !important; border: 1.5px solid var(--kao-pri) !important;
        font-family: var(--kao-code) !important; font-size: 11.5px !important; font-weight: 800 !important;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45) !important; opacity: 0 !important; pointer-events: none !important;
        transition: opacity 0.18s ease, transform 0.18s ease !important; max-width: 88vw !important; text-align: center !important;
      }
      #kao-toast.is-show { opacity: 1 !important; transform: translate(-50%, 0) !important; }

      /* Submodals (Drafts, SysCmd Import, Update, CharLinks) */
      .kao-submodal-backdrop {
        position: fixed !important; inset: 0 !important; z-index: 2147483652 !important;
        background: rgba(6, 7, 16, 0.70) !important; backdrop-filter: blur(5px) !important;
        display: none !important; align-items: center !important; justify-content: center !important; padding: 10px !important;
      }
      .kao-submodal-backdrop.open { display: flex !important; }
      .kao-shell { width: min(460px, 95vw) !important; max-height: 88dvh !important; display: flex !important; color: var(--kao-text) !important; font-family: var(--kao-ui) !important; }
      .kao-cover {
        flex: 1 !important; min-width: 0 !important; display: flex !important; flex-direction: column !important;
        background: var(--kao-bg) !important; border: 1.6px solid var(--kao-pri) !important; border-radius: 13px !important;
        padding: 10px !important; box-shadow: 0 18px 46px rgba(0, 0, 0, 0.62) !important; overflow: hidden !important;
      }
      .kao-page { flex: 1 !important; min-height: 0 !important; display: flex !important; flex-direction: column !important; overflow: hidden !important; }
      .kao-page-head {
        display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important;
        padding: 6px 10px !important; border-bottom: 1.5px dashed var(--kao-line) !important;
        font-family: var(--kao-code) !important; font-size: 12px !important; font-weight: 900 !important; color: var(--kao-acc) !important;
      }
      .kao-close-x {
        width: 24px !important; height: 24px !important; padding: 0 !important; border-radius: 7px !important;
        background: var(--kao-card) !important; color: var(--kao-text) !important; border: 1.3px solid var(--kao-line) !important;
        font-family: var(--kao-code) !important; font-size: 12px !important; font-weight: 900 !important; cursor: pointer !important;
      }
      .kao-page-body {
        flex: 1 !important; overflow-y: auto !important; padding: 8px 2px 6px 2px !important; max-height: 66dvh !important;
        display: flex !important; flex-direction: column !important; gap: 8px !important;
      }
      .kao-page-foot { padding: 7px 0 0 0 !important; border-top: 1.5px dashed var(--kao-line) !important; display: flex !important; gap: 6px !important; align-items: center !important; }
      .kao-card {
        background: var(--kao-card) !important; border: 1.4px solid var(--kao-line) !important; border-radius: 10px !important;
        padding: 9px 10px !important; box-sizing: border-box !important; max-width: 100% !important;
      }
    `;
  }

  // ==================== INPUT, SCROLL & NHẬN DIỆN PHẢN HỒI ====================
  const NON_CHAT_INPUT_SEL = '[data-sph], [data-kao], #grim-modal-backdrop, .grim-submodal-backdrop, .kao-submodal-backdrop, #kao-qa-panel, #kao-ac, #grim-hub-menu, #grim-search-bar, ms-system-instructions, ms-system-instructions-panel, [class*="system-instruction" i], ms-right-side-panel, ms-run-settings, .right-side-panel, .cdk-overlay-container, mat-dialog-container, .mat-mdc-dialog-container, [role="dialog"], ms-chat-turn';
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

  function findSysPromptTextarea() {
    const skipSel = '[data-kao], #grim-modal-backdrop, .grim-submodal-backdrop, .kao-submodal-backdrop, #kao-qa-panel, ms-chat-turn, ms-prompt-box, ms-prompt-input, .prompt-box-container, .prompt-input-wrapper';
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

  function stepTurn(dir) {
    const turns = Array.from(document.querySelectorAll('ms-chat-turn')).filter(t => !t.classList.contains('pico-thought-only') && !t.classList.contains('grim-collapsed'));
    if (!turns.length) { showToast('Chưa có lượt chat nào!'); return; }
    const sc = getScrollParent(turns[0]);
    const isDoc = sc === document.documentElement || sc === document.body;
    const scRect = isDoc ? { top: 0, height: window.innerHeight } : sc.getBoundingClientRect();
    const anchorY = scRect.top + 88;
    let curIdx = 0, bestD = Infinity;
    turns.forEach((t, i) => {
      const d = Math.abs(t.getBoundingClientRect().top - anchorY);
      if (d < bestD) { bestD = d; curIdx = i; }
    });
    const nextIdx = clamp(curIdx + dir, 0, turns.length - 1);
    const target = turns[nextIdx];
    if (!target) return;
    const delta = target.getBoundingClientRect().top - scRect.top - 72;
    if (isDoc) window.scrollBy({ top: delta, behavior: 'smooth' });
    else sc.scrollBy({ top: delta, behavior: 'smooth' });
  }

  function attachDrag(handleEl, targetEl, getPos, setPos, onTap) {
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0, moved = false;
    handleEl.addEventListener('pointerdown', e => {
      if (e.target.closest('button, input, select')) return;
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

  function turnKey(turn) {
    if (turn.id) return turn.id;
    if (!turn.dataset.kaoTurnKey) {
      const txt = (turn.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      let hv = 0;
      for (let i = 0; i < txt.length; i++) hv = ((hv << 5) - hv + txt.charCodeAt(i)) | 0;
      const idx = Array.from(document.querySelectorAll('ms-chat-turn')).indexOf(turn);
      turn.dataset.kaoTurnKey = 'kt_' + idx + '_' + (hv >>> 0).toString(36);
    }
    return turn.dataset.kaoTurnKey;
  }

  function isTurnThoughtOnly(t) {
    if (!t) return false;
    if (t.classList.contains('pico-thought-only') || t.classList.contains('grim-is-thought') || t.classList.contains('y2k-is-thought')) return true;
    if (t.classList.contains('pico-user') || t.querySelector('.chat-turn-container.user, [data-turn-role="User"]')) return false;
    const hasTh = !!t.querySelector(THOUGHT_ALL_SEL);
    if (!hasTh) return false;
    const chunks = Array.from(t.querySelectorAll('ms-text-chunk, ms-cmark-node')).filter(n => !n.closest(THOUGHT_ALL_SEL) && !n.closest('[data-pico]'));
    return chunks.every(n => !(n.textContent || '').trim());
  }

  let _wasRunning = false, _genSilentTicks = 0, _kaoLastScrollTs = 0;
  function isModelGenerating() {
    const isVis = el => {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const cs = window.getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    };
    const directHits = document.querySelectorAll('button.run-button.stoppable, ms-run-button button.stoppable, .stoppable-spinner, [data-streaming="true"]');
    for (let i = 0; i < directHits.length; i++) {
      if (isVis(directHits[i])) return true;
    }
    const runBtns = document.querySelectorAll('button.run-button, ms-run-button button');
    for (let i = 0; i < runBtns.length; i++) {
      const b = runBtns[i];
      if (!b || !b.isConnected) continue;
      const txt = (b.textContent || '').trim();
      const aria = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '');
      let maybeStop = /\b(Stop|Cancel|Dừng)\b/i.test(txt) || /\b(Stop|Cancel|Dừng)\b/i.test(aria);
      if (!maybeStop) {
        const icons = b.querySelectorAll('mat-icon, .material-symbols-outlined, .google-symbols, .material-icons');
        for (let j = 0; j < icons.length; j++) {
          if (/^(stop|stop_circle|cancel)$/i.test((icons[j].textContent || '').trim())) { maybeStop = true; break; }
        }
      }
      if (maybeStop && isVis(b)) return true;
    }
    return false;
  }

  function checkGenTransition() {
    const running = isModelGenerating();
    if (running) {
      _genSilentTicks = 0;
      _wasRunning = true;
    } else if (_wasRunning) {
      _genSilentTicks++;
      if (_genSilentTicks >= 2) {
        _wasRunning = false;
        _genSilentTicks = 0;
        safeRun('accLogDone', () => recordGmailChatSession(true));
        if (_awaitingAiSysScan) {
          setTimeout(() => safeRun('sysScanWait', () => importCommandsFromLastAiTurn(true, false)), 600);
        } else if (CFG.sysCmdAutoScan) {
          setTimeout(() => safeRun('sysAutoScan', () => importCommandsFromLastAiTurn(true, true)), 650);
        }
      }
    }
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

  function hideUpdateBar() { const b = document.getElementById('kao-upd-bar'); if (b) b.remove(); }

  let updModal = null;
  function openUpdateModal(info) {
    if (updModal) updModal.remove();
    const link = (info && info.url) ? info.url : GH_SCRIPT_URL;
    updModal = h('div', { className: 'kao-submodal-backdrop open', 'data-pico': '1' },
      h('div', { className: 'kao-shell', style: 'width:min(420px,94vw);' },
        h('div', { className: 'kao-cover' },
          h('div', { className: 'kao-page' },
            h('div', { className: 'kao-page-head' },
              h('span', {}, `Grimoire có bản mới v${info.version}`),
              h('button', { className: 'kao-close-x', type: 'button', textContent: '✕', on: { click: () => updModal.remove() } })
            ),
            h('div', { className: 'kao-page-body' },
              h('div', { className: 'kao-card' },
                h('div', { style: 'font-size:12px;font-weight:800;margin-bottom:6px;' }, `Phiên bản mới trên GitHub: v${info.version} (Đang cài: v${APP_VER})`),
                info.note ? h('div', { style: 'font-size:11.5px;line-height:1.5;white-space:pre-wrap;padding:8px;border-radius:6px;border:1px dashed currentColor;opacity:0.9;' }, info.note) : null,
                h('div', { style: 'font-size:10.5px;opacity:0.78;margin-top:6px;' }, 'Tampermonkey / Stay sẽ tự cài đè bản mới khi bạn bấm nút bên dưới.')
              )
            ),
            h('div', { className: 'kao-page-foot' },
              h('button', {
                className: 'kao-btn', style: 'flex:1;', type: 'button', textContent: 'Để sau',
                on: { click: () => { updState.dismissedVer = info.version; saveUpdState(); hideUpdateBar(); updModal.remove(); } }
              }),
              h('a', {
                className: 'kao-save-btn', href: link, target: '_blank', rel: 'noopener noreferrer',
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
    const bar = h('div', { id: 'kao-upd-bar', 'data-pico': '1' },
      h('span', {}, `Grimoire đã có bản mới v${info.version}`),
      h('button', { className: 'kao-btn on', style: 'padding:3px 9px;font-size:11px;', type: 'button', textContent: 'Cập nhật', on: { click: () => openUpdateModal(info) } }),
      h('button', {
        className: 'kao-btn', style: 'padding:3px 7px;font-size:11px;', type: 'button', title: 'Ẩn thông báo bản này', textContent: '✕',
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
    } else if (kind === 'drafts') {
      add('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' });
      add('polyline', { points: '14 2 14 8 20 8' });
      add('line', { x1: '8', y1: '13', x2: '16', y2: '13' });
      add('line', { x1: '8', y1: '17', x2: '13', y2: '17' });
    } else if (kind === 'update') {
      add('polyline', { points: '23 4 23 10 17 10' });
      add('path', { d: 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10' });
    } else if (kind === 'close') {
      add('line', { x1: '6', y1: '6', x2: '18', y2: '18' });
      add('line', { x1: '18', y1: '6', x2: '6', y2: '18' });
    }
    return s;
  }

  // ==================== BỘ QUÉT & NHẬP LỆNH TƯƠNG TÁC TỪ SYSTEM INSTRUCTIONS (0 TOKEN + NHỜ AI QUÉT) ====================
  let _awaitingAiSysScan = false, _awaitingSysScanBaseKey = '';
  const AI_SCAN_SYS_PROMPT =
    '(OOC: Hãy liệt kê các lệnh tương tác tùy chỉnh có sẵn cho người chơi trong kịch bản phiên này — ví dụ dạng /lenh hoặc [lenh]. Chỉ trả lời một khối code, mỗi lệnh 1 dòng theo mẫu:\n' +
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
      className: 'kao-input', rows: 3,
      placeholder: 'Tuỳ chọn: Dán đoạn System hoặc phản hồi AI vào đây (hỗ trợ cả dạng /phone | Điện thoại | Mô tả)...',
      style: 'font-size:11px;resize:vertical;'
    });
    const pinChk = null;

    renderList();
    sysScanModal = h('div', { className: 'kao-submodal-backdrop open', 'data-pico': '1' },
      h('div', { className: 'kao-shell', style: 'width:min(450px,95vw);' },
        h('div', { className: 'kao-cover' },
          h('div', { className: 'kao-page' },
            h('div', { className: 'kao-page-head' },
              h('span', {}, '⚡ Nhập Lệnh Tương Tác · ' + sourceLabel),
              h('button', { className: 'kao-close-x', type: 'button', textContent: '✕', on: { click: () => sysScanModal.remove() } })
            ),
            h('div', { className: 'kao-page-body' },
              h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;' },
                h('span', { style: 'font-size:11px;opacity:0.86;' }, 'Chọn lệnh lưu vào Shortcut phiên này & gợi ý gõ nhanh (/ hoặc [):'),
                countBadge
              ),
              (allowPaste || !items.length) ? h('div', { className: 'kao-card', style: 'display:flex;flex-direction:column;gap:6px;' },
                pasteInp,
                h('div', { style: 'display:flex;gap:5px;' },
                  h('button', {
                    className: 'kao-btn on', style: 'flex:1;font-size:11px;', type: 'button', textContent: '🔍 Phân tích văn bản vừa dán',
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
                    className: 'kao-btn', style: 'font-size:11px;', type: 'button', textContent: '🤖 Nhờ AI quét',
                    on: { click: () => { sysScanModal.remove(); triggerAiSysScanPrompt(); } }
                  })
                )
              ) : null,
              items.length ? h('div', { style: 'display:flex;gap:5px;' },
                h('button', { className: 'kao-btn', style: 'padding:3px 8px;font-size:10px;', type: 'button', textContent: 'Chọn tất cả', on: { click: () => { items.forEach(x => x.checked = true); renderList(); } } }),
                h('button', { className: 'kao-btn', style: 'padding:3px 8px;font-size:10px;', type: 'button', textContent: 'Bỏ chọn', on: { click: () => { items.forEach(x => x.checked = false); renderList(); } } })
              ) : null,
              listWrap,
            ),
            h('div', { className: 'kao-page-foot' },
              h('button', {
                className: 'kao-btn', type: 'button', textContent: 'Thay thế cũ',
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
                className: 'kao-save-btn', style: 'flex:1;', type: 'button', textContent: '✓ Thêm vào Shortcut phiên này',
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
        sysCmdBarEl = h('div', { id: 'kao-syscmd-bar', 'data-pico': '1', role: 'status' });
        document.body.append(sysCmdBarEl);
      }
      sysCmdBarEl.replaceChildren(
        h('span', { style: 'flex:1;min-width:130px;' }, h('b', {}, `⚡ AI tìm thấy ${found.length} lệnh: `), found.slice(0, 3).map(x => x.cmd).join(', ') + (found.length > 3 ? '…' : '')),
        h('button', {
          className: 'kao-btn on', type: 'button', style: 'padding:3px 9px;font-size:10.5px;', textContent: 'Nhập vào Shortcut',
          on: { click: () => { _handledSysScanTurns.add(lk); hideSysCmdBar(); openSysCmdImportModal(found, 'AI vừa quét', false); } }
        }),
        h('button', {
          className: 'kao-btn', type: 'button', style: 'padding:3px 7px;font-size:10px;', textContent: '×',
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
    const catsWrap = h('div', { className: 'kao-cats' });
    const toneBanner = h('div', { className: 'kao-tone-bar' });
    const gridWrap = h('div', { className: 'kao-grid' });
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
        className: 'kao-cat' + (kaoCat === id ? ' is-on' : ''), type: 'button',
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
          className: 'kao-item' + (it.wide ? ' is-wide' : '') + (customT ? ' is-own' : ''),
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
      className: 'kao-search', type: 'search', placeholder: 'Tìm 769 kaomoji, gõ tắt (/khoc), sắc thái…', value: kaoSearch,
      on: { input: e => { kaoSearch = e.target.value; fillGrid(); } }
    });
    const modeBtn = h('button', {
      className: 'kao-btn on', style: 'padding:5px 7px;font-size:10px;white-space:nowrap;flex:0 0 auto;', type: 'button',
      textContent: CFG.kaoMode === 'copy' ? 'Copy' : 'Chèn',
      on: { click: () => { CFG.kaoMode = CFG.kaoMode === 'copy' ? 'insert' : 'copy'; saveCfg(); modeBtn.textContent = CFG.kaoMode === 'copy' ? 'Copy' : 'Chèn'; } }
    });
    const addKaoBtn = h('button', {
      className: 'kao-btn', style: 'padding:5px 7px;font-size:10px;white-space:nowrap;flex:0 0 auto;', type: 'button', textContent: '+ Thêm',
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
      className: 'kao-btn', style: 'padding:3px 7px;font-size:10px;', type: 'button', textContent: 'Sửa thái độ',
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
    const catsBar = h('div', { className: 'kao-cats-bar' },
      h('button', { className: 'kao-nav', type: 'button', title: 'Cuộn trái', textContent: '‹', on: { click: () => catsWrap.scrollBy({ left: -140, behavior: 'smooth' }) } }),
      catsWrap,
      h('button', { className: 'kao-nav', type: 'button', title: 'Cuộn phải', textContent: '›', on: { click: () => catsWrap.scrollBy({ left: 140, behavior: 'smooth' }) } })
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
          className: 'kao-btn on', style: 'flex:1;padding:4px 6px;font-size:10px;', type: 'button',
          title: 'Quét trực tiếp từ System Instructions (0 token)', textContent: '🔍 Quét Sys',
          on: { click: scanLocalSystemCommands }
        }),
        h('button', {
          className: 'kao-btn on', style: 'flex:1;padding:4px 6px;font-size:10px;', type: 'button',
          title: 'Chèn câu lệnh nhờ AI quét toàn bộ System Instructions', textContent: '🤖 Nhờ AI quét',
          on: { click: triggerAiSysScanPrompt }
        }),
        h('button', {
          className: 'kao-btn', style: 'padding:4px 7px;font-size:10px;', type: 'button',
          title: 'Đọc phản hồi AI gần nhất để nhập lệnh', textContent: '📥 Lấy từ AI',
          on: { click: () => importCommandsFromLastAiTurn(false) }
        })
      );

      const chipsBox = h('div', { className: 'kao-ooc-chips' });
      if (!sysList.length) {
        chipsBox.append(h('div', { style: 'font-size:11px;opacity:0.8;line-height:1.45;padding:8px 4px;text-align:center;width:100%;' },
          'Chưa có lệnh tương tác nào cho phiên này. Bấm “🔍 Quét Sys” (0 token) hoặc “🤖 Nhờ AI quét” để tự động nạp /phone, [giacmo]… rồi gõ / hoặc [ là hiện gợi ý ngay!'));
      } else {
        sysList.forEach((sc, idx) => {
          const on = cur.includes(sc.cmd);
          const lblTxt = (sc.label && sc.label.toLowerCase() !== sc.cmd.toLowerCase()) ? `${sc.cmd} · ${sc.label}` : sc.cmd;
          chipsBox.append(h('div', { className: 'kao-chip' + (on ? ' is-on' : '') },
            h('button', {
              className: 'kao-chip-btn', type: 'button',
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
              className: 'kao-chip-del', type: 'button', textContent: '×',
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
            className: 'kao-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button', textContent: '+ Thêm',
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
            className: 'kao-btn', style: 'padding:2px 7px;font-size:10px;', type: 'button', textContent: 'Xoá hết',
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
    const listWrap = h('div', { className: 'kao-cmd-list' });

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
          className: 'kao-btn on', style: 'padding:3px 7px;font-size:10px;', type: 'button', textContent: 'Copy',
          on: { click: async () => { await copyTextSafe(item.text, `✓ Đã copy: ${item.name}`); copyBtn.textContent = '✓'; setTimeout(() => { copyBtn.textContent = 'Copy'; }, 950); } }
        });
        const insBtn = h('button', {
          className: 'kao-btn', style: 'padding:3px 7px;font-size:10px;', type: 'button', title: 'Chèn vào ô chat', textContent: '↙',
          on: { click: () => { if (insertAtCursor(item.text + '\n')) showToast(`✓ Đã chèn: ${item.name}`); } }
        });
        listWrap.append(h('div', { className: 'kao-cmd-row' },
          h('div', { className: 'kao-cmd-info', on: { click: () => showToast(item.text.slice(0, 140) + (item.text.length > 140 ? '…' : ''), 3800) } },
            h('div', { className: 'kao-cmd-name' }, item.name),
            h('div', { className: 'kao-cmd-prev' }, item.text.replace(/\s+/g, ' '))
          ),
          h('div', { className: 'kao-cmd-acts' }, insBtn, copyBtn)
        ));
      }
    };

    const subRow = h('div', { style: 'display:flex;gap:5px;align-items:center;' },
      h('button', {
        className: 'kao-btn' + (subTab === 'main' ? ' on' : ''), style: 'flex:1;padding:4px 6px;font-size:10.5px;', type: 'button',
        textContent: `Share lệnh (${SHEET_CMDS.length})`,
        on: { click: () => { CFG.cmdSubTab = 'main'; saveCfg(); renderShortcutBody(); if (!SHEET_CMDS.length) syncCmdSheet('main', true); } }
      }),
      h('button', {
        className: 'kao-btn' + (subTab === 'user' ? ' on' : ''), style: 'flex:1;padding:4px 6px;font-size:10.5px;', type: 'button',
        textContent: `Kho riêng (${USER_SHEET_CMDS.length})`,
        on: { click: () => { CFG.cmdSubTab = 'user'; saveCfg(); renderShortcutBody(); } }
      }),
      h('button', {
        className: 'kao-btn', style: 'padding:4px 7px;font-size:10.5px;', type: 'button', title: 'Đồng bộ từ Google Sheets', textContent: '↻',
        on: { click: () => syncCmdSheet(subTab, false) }
      })
    );

    const searchRow = h('div', { style: 'display:flex;gap:5px;align-items:center;' },
      h('input', {
        className: 'kao-search', type: 'search', placeholder: 'Tìm tên lệnh hoặc nội dung…', value: libSearch,
        on: { input: e => { libSearch = e.target.value; fillLib(); } }
      }),
      subTab === 'user' ? h('button', {
        className: 'kao-btn', style: 'padding:4px 7px;font-size:10px;flex:none;', type: 'button', textContent: '+ Thêm',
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
        className: 'kao-search', placeholder: 'Dán link Google Sheets 2 cột riêng...', value: CFG.userSheetUrl || '',
        on: { change: e => { CFG.userSheetUrl = e.target.value.trim(); saveCfg(); } }
      });
      qaBodyWrap.append(h('div', { style: 'display:flex;gap:5px;' },
        uInp,
        h('button', {
          className: 'kao-btn on', style: 'padding:4px 8px;font-size:10px;flex:none;', type: 'button', textContent: 'Tải',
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
      className: 'kao-ib', type: 'button', title: 'Sửa / Xóa mục trong Lệnh Sys', 'aria-label': 'Sửa Lệnh Sys',
      on: {
        click: () => {
          oocEditMode = !oocEditMode;
          qaEditBtn.classList.toggle('active', oocEditMode);
          renderShortcutBody();
        }
      }
    }, makeQaLineSvg('edit'));

    const headEl = h('div', { className: 'kao-ooc-head', title: 'Kéo thanh này để di chuyển bảng' },
      h('span', { className: 'kao-ooc-title' }, `KAOMOJI · SHORTCUT v${APP_VER}`),
      h('div', { className: 'kao-ooc-tools' },
        h('button', { className: 'kao-ib', type: 'button', title: 'Mở kho Bản nháp & Khôi phục', 'aria-label': 'Bản nháp', on: { click: () => { closeQaPanel(); openDraftsModal(); } } }, makeQaLineSvg('drafts')),
        h('button', { className: 'kao-ib', type: 'button', title: 'Kiểm tra cập nhật trên GitHub', 'aria-label': 'Cập nhật', on: { click: () => checkGrimUpdate(false) } }, makeQaLineSvg('update')),
        h('button', { className: 'kao-ib', type: 'button', title: 'Lên 1 phản hồi', 'aria-label': 'Lên 1 phản hồi', on: { click: () => stepTurn(-1) } }, makeQaLineSvg('up')),
        h('button', { className: 'kao-ib', type: 'button', title: 'Xuống 1 phản hồi', 'aria-label': 'Xuống 1 phản hồi', on: { click: () => stepTurn(1) } }, makeQaLineSvg('down')),
        qaEditBtn,
        h('button', { className: 'kao-ib', type: 'button', title: 'Đóng bảng', 'aria-label': 'Đóng', on: { click: closeQaPanel } }, makeQaLineSvg('close'))
      )
    );

    qaTabKaoBtn = h('button', {
      className: 'kao-subtab is-on', type: 'button', textContent: 'Kaomoji',
      on: { click: () => { qaTab = 'kao'; renderShortcutBody(); requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, kaoQuickBtnEl, qaPanelPos)); } }
    });
    qaTabSysBtn = h('button', {
      className: 'kao-subtab', type: 'button', textContent: 'Lệnh Sys',
      on: { click: () => { qaTab = 'syscmd'; renderShortcutBody(); requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, kaoQuickBtnEl, qaPanelPos)); } }
    });
    qaTabLibBtn = h('button', {
      className: 'kao-subtab', type: 'button', textContent: 'Share lệnh',
      on: { click: () => { qaTab = 'lib'; renderShortcutBody(); if (CFG.cmdSubTab !== 'user' && !SHEET_CMDS.length) syncCmdSheet('main', true); requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, kaoQuickBtnEl, qaPanelPos)); } }
    });
    qaTabLinkBtn = h('button', {
      className: 'kao-subtab', type: 'button', textContent: 'Link', title: 'Kho Link Char & Sổ Chat theo Gmail',
      on: { click: () => { qaTab = 'links'; renderShortcutBody(); requestAnimationFrame(() => placeFloatingPanel(qaPanelEl, kaoQuickBtnEl, qaPanelPos)); } }
    });

    qaPanelEl = h('div', { id: 'kao-qa-panel', className: 'kao-qa-panel', 'data-pico': '1', 'data-kao': '1', role: 'dialog', 'aria-label': 'Shortcut & Kaomoji' },
      headEl,
      h('div', { className: 'kao-subtabs' }, qaTabKaoBtn, qaTabSysBtn, qaTabLibBtn, qaTabLinkBtn),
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
    if (kaoQuickBtnEl && kaoQuickBtnEl.isConnected) {
      if (kaoQuickBtnEl.hasAttribute('data-grim-p-aux')) kaoQuickBtnEl.removeAttribute('data-grim-p-aux');
      const nxt = kaoQuickBtnEl.nextElementSibling;
      if (nxt && (nxt.id === 'grim-prompt-compact-btn' || nxt.matches('ms-run-button, button.run-button'))) {
        kaoQuickBtnEl.classList.toggle('is-on', qaOpen);
        return;
      }
    }
    const promptRoot = document.querySelector('.prompt-box-container') || document.querySelector('ms-prompt-input, .prompt-input-wrapper, ms-prompt-box');
    const runBtn = promptRoot
      ? (promptRoot.querySelector('button.run-button, ms-run-button button') || document.querySelector('button.run-button, ms-run-button button'))
      : document.querySelector('button.run-button, ms-run-button button');
    const runHost = runBtn ? (runBtn.closest('ms-run-button') || runBtn) : null;
    if (!runHost || !runHost.parentElement) return;
    if (!kaoQuickBtnEl) {
      kaoQuickBtnEl = h('button', {
        id: 'kao-quick-btn', type: 'button', 'data-pico': '1',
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
    kaoQuickBtnEl.setAttribute('data-kao', '1');
    if (kaoQuickBtnEl.hasAttribute('data-grim-p-aux')) kaoQuickBtnEl.removeAttribute('data-grim-p-aux');
    const cBtn = document.getElementById('grim-prompt-compact-btn');
    const beforeNode = (cBtn && cBtn.parentElement === runHost.parentElement) ? cBtn : runHost;
    if (!kaoQuickBtnEl.isConnected || kaoQuickBtnEl.parentElement !== runHost.parentElement || kaoQuickBtnEl.nextSibling !== beforeNode) {
      try { runHost.parentElement.insertBefore(kaoQuickBtnEl, beforeNode); } catch (e) {}
    }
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
      kaoAcEl = h('div', { id: 'kao-ac', 'data-pico': '1', role: 'listbox' });
      document.body.append(kaoAcEl);
    }
    const start = cur - m[0].length + m[1].length;
    const stateKey = prefix + '|' + q;
    const selIdx = (kaoAcState && kaoAcState.q === stateKey) ? clamp(kaoAcState.idx, 0, list.length - 1) : 0;
    kaoAcState = { ta, start, end: cur, list, idx: selIdx, q: stateKey };

    kaoAcEl.replaceChildren(
      ...list.map((it, i) => h('button', {
        type: 'button',
        className: 'kao-ac-it' + (it.kind === 'sys' ? ' is-sys' : '') + (i === selIdx ? ' is-on' : ''),
        role: 'option',
        on: { pointerdown: e => { e.preventDefault(); pickKaoAc(i); } }
      }, it.kind === 'sys' ? h('b', {}, it.value) : h('span', {}, it.value), h('small', {}, it.sub))),
      h('div', { className: 'kao-ac-hint' }, getEffectiveLayout() === 'mobile' ? 'Chạm chọn lệnh / kaomoji' : 'Tab / Enter chọn · ↑↓ · Esc')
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

  function placeDraftStatus() {
    if (!draftStatusEl) return;
    const vw = window.innerWidth || 360;
    const vh = (window.visualViewport && window.visualViewport.height) ? window.visualViewport.height : (window.innerHeight || 640);
    const box = document.querySelector('.prompt-box-container, ms-prompt-box, ms-prompt-input, .prompt-input-wrapper') || findActiveInput();
    let topPx = 52;
    let rightPx = 12;
    if (box && box.isConnected) {
      const r = box.getBoundingClientRect();
      if (r.height > 10 && r.top > 48) {
        const pillH = draftStatusEl.offsetHeight || 22;
        topPx = clamp(Math.round(r.top - pillH - 6), 50, Math.max(50, Math.round(vh - pillH - 10)));
        rightPx = clamp(Math.round(vw - r.right + 4), 10, Math.max(10, vw - 160));
      }
    }
    draftStatusEl.style.setProperty('top', topPx + 'px', 'important');
    draftStatusEl.style.setProperty('right', rightPx + 'px', 'important');
  }

  function showDraftStatus(state, msg) {
    if (!CFG.draftRecovery || GRIM_PAUSED || !document.body) return;
    if (!draftStatusEl) {
      draftStatusEl = h('div', { id: 'kao-draft-status', 'data-pico': '1', 'data-kao': '1', role: 'status', 'aria-live': 'polite' });
      document.body.append(draftStatusEl);
    }
    draftStatusEl.textContent = msg;
    draftStatusEl.classList.toggle('is-err', state === 'err');
    placeDraftStatus();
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
    const tabCurBtn = h('button', { className: 'kao-btn on', type: 'button', style: 'flex:1;' });
    const tabAllBtn = h('button', { className: 'kao-btn', type: 'button', style: 'flex:1;' });
    const tabPinBtn = h('button', { className: 'kao-btn', type: 'button', style: 'flex:1;' });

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
              className: 'kao-btn on', type: 'button', style: 'padding:2px 8px;font-size:10px;', textContent: '💾 Xuất nháp sắp dọn (JSON)',
              on: {
                click: () => {
                  downloadJsonFile({ exportedAt: new Date().toISOString(), atRiskSessions: fc.atRiskSessions, drafts: fc.atRiskDrafts }, `grimoire-atrisk-drafts-${Date.now()}.json`);
                  showToast(`✓ Đã xuất ${fc.atRiskDrafts.length} bản nháp sắp bị dọn (.json)!`);
                }
              }
            }),
            h('button', {
              className: 'kao-btn', type: 'button', style: 'padding:2px 8px;font-size:10px;', textContent: '📄 Xuất nháp sắp dọn (.TXT)',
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
              className: 'kao-btn', type: 'button', style: 'padding:2px 7px;font-size:9.5px;', textContent: 'Tải JSON',
              on: { click: () => { downloadJsonFile({ exportedAt: new Date().toISOString(), evictedDrafts: _lastEvictedDrafts }, `grimoire-evicted-drafts-${Date.now()}.json`); showToast(`✓ Đã tải ${_lastEvictedDrafts.length} nháp đã dọn!`); } }
            }),
            h('button', {
              className: 'kao-btn', type: 'button', style: 'padding:2px 7px;font-size:9.5px;', textContent: 'Tải TXT',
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
        listBox.append(h('div', { className: 'kao-card', style: `padding:7px 9px;display:flex;flex-direction:column;gap:5px;${d.pinned ? 'border-color:#E2C275;' : ''}` },
          h('div', { style: 'font-size:9.5px;opacity:0.78;font-family:var(--font-code);' }, meta),
          h('div', { style: 'font-size:11.5px;line-height:1.42;white-space:pre-wrap;word-break:break-word;' }, prevTxt),
          h('div', { style: 'display:flex;gap:5px;justify-content:flex-end;flex-wrap:wrap;' },
            h('button', {
              className: 'kao-btn' + (d.pinned ? ' on' : ''), type: 'button', style: 'padding:3px 7px;font-size:10px;',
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
              className: 'kao-btn on', type: 'button', style: 'padding:3px 9px;font-size:10.5px;', textContent: 'Chèn vào ô nhập',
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
              className: 'kao-btn', type: 'button', style: 'padding:3px 8px;font-size:10.5px;', textContent: 'Copy',
              on: { click: () => copyTextSafe(d.text, '✓ Đã copy bản nháp.') }
            }),
            h('button', {
              className: 'kao-btn', type: 'button', style: 'padding:3px 7px;font-size:10.5px;', textContent: 'Xoá',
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

    draftsModalEl = h('div', { className: 'kao-submodal-backdrop open', 'data-pico': '1' },
      h('div', { className: 'kao-shell', style: 'width:min(490px,96vw);' },
        h('div', { className: 'kao-cover' },
          h('div', { className: 'kao-page' },
            h('div', { className: 'kao-page-head' },
              h('span', {}, '📝 Kho Bản Nháp & Bảo Vệ'),
              h('button', { className: 'kao-close-x', type: 'button', textContent: '×', on: { click: () => draftsModalEl.remove() } })
            ),
            h('div', { className: 'kao-page-body' },
              budgetBox,
              h('div', { style: 'display:flex;gap:5px;' }, tabCurBtn, tabAllBtn, tabPinBtn),
              h('div', { style: 'display:flex;gap:5px;flex-wrap:wrap;' },
                h('button', {
                  className: 'kao-btn on', type: 'button', style: 'flex:1;font-size:10.5px;', textContent: '+ Lưu ô nhập ngay',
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
                  className: 'kao-btn', type: 'button', style: 'font-size:10.5px;', textContent: '📄 Xuất .TXT',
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
                  className: 'kao-btn', type: 'button', style: 'font-size:10.5px;', textContent: '💾 Xuất .JSON',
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
                  className: 'kao-btn', type: 'button', style: 'font-size:10.5px;', textContent: 'Dọn phiên này',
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
            h('div', { className: 'kao-page-foot' },
              h('button', { className: 'kao-save-btn', type: 'button', textContent: 'Đóng', on: { click: () => draftsModalEl.remove() } })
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
      draftBarEl = h('div', { id: 'kao-draft-bar', 'data-pico': '1', role: 'status' });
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
          className: 'kao-btn', type: 'button', style: 'padding:3px 7px;font-size:10px;', textContent: 'Bản khác',
          on: { click: () => { pickIdx = (pickIdx + 1) % arr.length; renderDraftBar(); } }
        }) : null,
        h('button', {
          className: 'kao-btn on', type: 'button', style: 'padding:3px 9px;font-size:10.5px;', textContent: 'Khôi phục',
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
          className: 'kao-btn', type: 'button', style: 'padding:3px 7px;font-size:10px;', textContent: 'Kho',
          on: { click: () => { draftBarEl.classList.remove('is-show'); openDraftsModal(); } }
        }),
        h('button', {
          className: 'kao-btn', type: 'button', style: 'padding:3px 7px;font-size:10px;', textContent: '×',
          on: { click: () => { _draftDismissedChat = cid; draftBarEl.classList.remove('is-show'); } }
        })
      );
      const pBox = document.querySelector('.prompt-box-container, ms-prompt-box, ms-prompt-input');
      if (pBox && pBox.isConnected) {
        const pr = pBox.getBoundingClientRect();
        if (pr.height > 10 && pr.top > 60) {
          const bot = clamp(Math.round((window.innerHeight || 640) - pr.top + 10), 72, Math.max(72, (window.innerHeight || 640) - 90));
          draftBarEl.style.setProperty('bottom', bot + 'px', 'important');
        }
      }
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
    const tabsBar = h('div', { className: 'kao-lk-tabs' });
    const searchInp = h('input', { className: 'kao-search', type: 'search', placeholder: 'Tìm nhân vật, tài khoản (/u/0) hoặc nguồn...' });
    const saveCurBtn = h('button', {
      className: 'kao-btn on', type: 'button', style: 'padding:4px 8px;font-size:10px;flex:none;white-space:nowrap;',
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
    const chipsBar = h('div', { className: 'kao-lk-chips' });
    const listBox = h('div', { className: 'kao-lk-list', style: compact ? 'max-height:24vh!important;' : 'max-height:46vh!important;' });
    const setDet = h('details', { style: 'margin-top:4px;font-size:10px;' });

    const draw = () => {
      const gm = getGmailChatsStore(true);
      const lk = getCharLinksStore(true);
      const groups = getGroupedGmailChats();
      if (_charLkSubTab !== 'chat' && _charLkSubTab !== 'link') _charLkSubTab = groups.length ? 'chat' : 'link';

      tabsBar.replaceChildren(
        h('button', { className: 'kao-lk-tab' + (_charLkSubTab === 'chat' ? ' is-on' : ''), type: 'button', textContent: `💬 Sổ Chat (${groups.length})`, on: { click: () => { _charLkSubTab = 'chat'; draw(); } } }),
        h('button', { className: 'kao-lk-tab' + (_charLkSubTab === 'link' ? ' is-on' : ''), type: 'button', textContent: `🔗 Link lưu (${lk.items.length})`, on: { click: () => { _charLkSubTab = 'link'; draw(); } } })
      );
      const q = (searchInp.value || '').trim().toLowerCase();

      const accMap = new Map();
      gm.items.forEach(m => { const ak = gmailAccKey(m); if (!accMap.has(ak)) accMap.set(ak, gmailAccLabel(m)); });
      setDet.replaceChildren(
        h('summary', { style: 'cursor:pointer;font-weight:800;opacity:0.8;' }, '⚙ Tự ghi & đặt tên tài khoản (/u/0, /u/1)'),
        h('div', { style: 'display:flex;gap:5px;margin:5px 0;flex-wrap:wrap;' },
          h('button', { className: 'kao-btn' + (CFG.gmailLogAuto ? ' on' : ''), type: 'button', style: 'padding:2px 7px;font-size:9.5px;flex:1;', textContent: CFG.gmailLogAuto ? 'Ghi sổ chat: BẬT' : 'Ghi sổ chat: TẮT', on: { click: () => { CFG.gmailLogAuto = !CFG.gmailLogAuto; saveCfg(); draw(); } } }),
          h('button', { className: 'kao-btn' + (CFG.charLinkAuto ? ' on' : ''), type: 'button', style: 'padding:2px 7px;font-size:9.5px;flex:1;', textContent: CFG.charLinkAuto ? 'Bắt Link: BẬT' : 'Bắt Link: TẮT', on: { click: () => { CFG.charLinkAuto = !CFG.charLinkAuto; saveCfg(); draw(); } } })
        ),
        accMap.size ? h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;' },
          ...[...accMap.entries()].map(([ak, lbl]) => h('button', {
            className: 'kao-lk-chip', type: 'button', title: 'Đặt tên gợi nhớ cho Gmail này', textContent: lbl + ' ✎',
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
          h('button', { className: 'kao-lk-chip' + (!_charLkAccF ? ' is-on' : ''), type: 'button', textContent: 'Tất cả', on: { click: () => { _charLkAccF = ''; draw(); } } }),
          ...[...accMap.entries()].map(([ak, lbl]) => h('button', { className: 'kao-lk-chip' + (_charLkAccF === ak ? ' is-on' : ''), type: 'button', textContent: lbl, on: { click: () => { _charLkAccF = _charLkAccF === ak ? '' : ak; draw(); } } }))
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
            ...more.map(y => h('div', { className: 'kao-lk-row' },
              h('button', {
                className: 'kao-lk-main', type: 'button',
                on: { click: () => { if (location.pathname === y.p) showToast('Đang mở phiên này rồi.'); else location.href = location.origin + y.p; } }
              },
                h('span', { className: 'kao-lk-ttl', style: 'font-size:10.5px;' }, y.n || 'Phiên chưa rõ tên'),
                h('span', { className: 'kao-lk-meta' }, h('span', { className: 'kao-lk-pill' }, gmailAccLabel(y)), h('span', {}, formatRelTimeVi(y.at)), y.t ? h('span', {}, y.t + ' lượt') : null)
              ),
              h('button', {
                className: 'kao-btn', type: 'button', style: 'padding:1px 5px;font-size:9.5px;', textContent: '×',
                on: { click: () => { const j = gm.items.findIndex(z => z.id === y.id && gmailAccKey(z) === gmailAccKey(y)); if (j >= 0) gm.items.splice(j, 1); saveGmailChatsStore(); draw(); } }
              })
            ))
          ) : null;
          const togBtn = more.length ? h('button', {
            className: 'kao-btn', type: 'button', style: 'padding:2px 6px;font-size:9.5px;margin-top:2px;align-self:flex-start;',
            textContent: `Xem ${more.length} phiên cũ hơn ▾`,
            on: { click: e => { const show = subBox.style.display === 'none'; subBox.style.display = show ? 'flex' : 'none'; e.currentTarget.textContent = show ? 'Ẩn bớt ▴' : `Xem ${more.length} phiên cũ hơn ▾`; } }
          }) : null;
          return h('div', { className: 'kao-lk-card' },
            h('div', { className: 'kao-lk-row' },
              h('button', {
                className: 'kao-lk-main', type: 'button',
                on: { click: () => { if (location.pathname === top.p) showToast('Đang mở phiên này rồi.'); else location.href = location.origin + top.p; } }
              },
                h('span', { className: 'kao-lk-ttl' }, top.n || 'Phiên chưa rõ tên'),
                h('span', { className: 'kao-lk-meta' },
                  h('span', { className: 'kao-lk-pill' }, gmailAccLabel(top)),
                  h('span', {}, formatRelTimeVi(top.at)),
                  top.t ? h('span', {}, top.t + ' lượt') : null,
                  more.length ? h('span', {}, (more.length + 1) + ' phiên') : null
                ),
                top.l ? h('span', { className: 'kao-lk-snip' }, top.l) : null
              ),
              h('div', { className: 'kao-lk-acts' },
                h('button', {
                  className: 'kao-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Đổi tên', textContent: '✎',
                  on: {
                    click: () => {
                      const nv = prompt('Đặt tên cho phiên này:', top.n || '');
                      if (nv && nv.trim()) { top.n = nv.trim().slice(0, 80); top.r = 1; saveGmailChatsStore(); draw(); }
                    }
                  }
                }),
                h('button', {
                  className: 'kao-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Bỏ nhóm khỏi sổ', textContent: '×',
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
          h('button', { className: 'kao-lk-chip' + (!_charLkSrcF ? ' is-on' : ''), type: 'button', textContent: 'Tất cả', on: { click: () => { _charLkSrcF = ''; draw(); } } }),
          ...srcs.map(s => h('button', { className: 'kao-lk-chip' + (_charLkSrcF === s ? ' is-on' : ''), type: 'button', textContent: s, on: { click: () => { _charLkSrcF = _charLkSrcF === s ? '' : s; draw(); } } }))
        ] : []));
        const filtered = lk.items.filter(m => (!_charLkSrcF || m.s === _charLkSrcF) && (!q || ((m.n || '') + ' ' + m.s).toLowerCase().includes(q)));
        if (!filtered.length) {
          listBox.replaceChildren(h('div', { style: 'font-size:10.5px;opacity:0.76;text-align:center;padding:12px 6px;line-height:1.45;' },
            q || _charLkSrcF ? 'Không có link nào khớp.' : 'Chưa có link char nào. Mở link từ Facebook/Discord/Drive trên trình duyệt này hoặc bấm “+ Lưu trang” để cất lại!'));
          return;
        }
        listBox.replaceChildren(...filtered.slice(0, 100).map(m => h('div', { className: 'kao-lk-card' },
          h('div', { className: 'kao-lk-row' },
            h('button', {
              className: 'kao-lk-main', type: 'button',
              on: { click: () => { window.open(m.url, '_blank', 'noopener') || (location.href = m.url); } }
            },
              h('span', { className: 'kao-lk-ttl' }, (m.k === 'app' ? '🌐 ' : '🔗 ') + (m.n || 'Nhân vật chưa rõ tên')),
              h('span', { className: 'kao-lk-meta' }, h('span', { className: 'kao-lk-pill' }, m.s), h('span', {}, formatRelTimeVi(m.at)))
            ),
            h('div', { className: 'kao-lk-acts' },
              h('button', { className: 'kao-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Copy link', textContent: '📋', on: { click: () => copyTextSafe(m.url, '✓ Đã copy link!') } }),
              h('button', {
                className: 'kao-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Đổi tên', textContent: '✎',
                on: { click: () => { const nv = prompt('Đổi tên link:', m.n || ''); if (nv && nv.trim()) { m.n = nv.trim().slice(0, 80); m.r = 1; saveCharLinksStore(); draw(); } } }
              }),
              h('button', {
                className: 'kao-btn', type: 'button', style: 'padding:2px 5px;font-size:9.5px;', title: 'Xoá link', textContent: '×',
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
    const old = document.getElementById('kao-charlinks-modal');
    if (old) old.remove();
    const wrap = h('div', { style: 'display:flex;flex-direction:column;gap:4px;' });
    const box = h('div', { id: 'kao-charlinks-modal', className: 'kao-submodal-backdrop open', 'data-pico': '1' },
      h('div', { className: 'kao-shell', style: 'width:min(480px,95vw);' },
        h('div', { className: 'kao-cover' },
          h('div', { className: 'kao-page' },
            h('div', { className: 'kao-page-head' },
              h('span', {}, '🔗 Kho Link Char & Sổ Chat'),
              h('button', { className: 'kao-close-x', type: 'button', textContent: '×', on: { click: () => box.remove() } })
            ),
            h('div', { className: 'kao-page-body' }, wrap),
            h('div', { className: 'kao-page-foot' },
              h('button', { className: 'kao-save-btn', type: 'button', textContent: 'Đóng', on: { click: () => box.remove() } })
            )
          )
        )
      )
    );
    box.addEventListener('pointerdown', e => { if (e.target === box) box.remove(); });
    document.body.append(box);
    renderCharLinkPanel(wrap, false);
  }


  // ==================== KHỞI ĐỘNG ADDON ====================
  function boot() {
    injectAddonCSS();
    safeRun('kaoQuickBtn', syncKaoQuickBtn);
    safeRun('draft', checkDraftRecoveryPrompt);
    safeRun('charLinkBoot', bootCharLinkCapture);

    setTimeout(() => {
      safeRun('kaoQuickBtn2', syncKaoQuickBtn);
      safeRun('accLogInit', () => recordGmailChatSession(false));
      safeRun('accNavScan', scanNavGmailSessions);
      syncCmdSheet('main', true);
      if (CFG.userSheetUrl) syncCmdSheet('user', true);
    }, 1400);
    setTimeout(initUpdateCheck, 2200);

    document.addEventListener('scroll', () => {
      _kaoLastScrollTs = Date.now();
    }, { capture: true, passive: true });

    let syncTm = 0;
    const scheduleSync = () => {
      if (syncTm || document.hidden) return;
      const sinceScroll = Date.now() - _kaoLastScrollTs;
      const delay = sinceScroll < 650 ? (700 - sinceScroll) : 420;
      syncTm = setTimeout(() => {
        syncTm = 0;
        if (document.hidden || (Date.now() - _kaoLastScrollTs) < 550) return;
        safeRun('kaoQuickBtn', syncKaoQuickBtn);
        if (!kaoQuickBtnEl || !kaoQuickBtnEl.isConnected) return;
        if (draftBarEl && draftBarEl.classList.contains('is-show')) return;
        const cid = getChatId();
        if (_draftDismissedChat !== cid && Array.isArray(DRAFTS_MAP[cid]) && DRAFTS_MAP[cid].length) {
          safeRun('draft', checkDraftRecoveryPrompt);
        }
      }, delay);
    };

    try {
      const mo = new MutationObserver(recs => {
        if ((Date.now() - _kaoLastScrollTs) < 650) return;
        if (kaoQuickBtnEl && kaoQuickBtnEl.isConnected) return;
        for (let i = 0; i < recs.length; i++) {
          const t = recs[i].target;
          const el = t && (t.nodeType === 1 ? t : t.parentElement);
          if (el && el.closest && el.closest('[data-kao], [data-pico], [data-sph], ms-chat-turn, ms-autoscroll-container, #kao-qa-panel, #kao-ac, #kao-toast, #kao-draft-bar, #kao-draft-status, #kao-syscmd-bar, #kao-upd-bar, .kao-submodal-backdrop, #grim-modal-backdrop, .grim-submodal-backdrop, #grim-hub-menu')) continue;
          scheduleSync();
          break;
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}

    // Theo dõi đổi Sáng/Tối từ hệ thống hoặc Cat Painting (debounce + chỉ vẽ lại khi đổi Sáng/Tối thật)
    let cssSyncTm = 0;
    const scheduleCssSync = () => {
      if (cssSyncTm) return;
      cssSyncTm = setTimeout(() => {
        cssSyncTm = 0;
        if (!document.hidden && (Date.now() - _kaoLastScrollTs) >= 400) injectAddonCSS(false);
      }, 220);
    };
    try {
      const attrObs = new MutationObserver(scheduleCssSync);
      attrObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
      if (document.body) attrObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}

    document.addEventListener('input', e => {
      const ta = e.target;
      if (ta && (ta.tagName === 'TEXTAREA' || ta.isContentEditable) && !ta.closest('[data-kao], #kao-qa-panel, .kao-submodal-backdrop, #grim-modal-backdrop, .grim-submodal-backdrop')) {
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
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) safeRun('draftFlush', flushPendingDraft);
      else scheduleSync();
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (kaoAcState) { e.preventDefault(); closeKaoAc(); return; }
        if (qaOpen) { e.preventDefault(); closeQaPanel(); return; }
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
      }
      const target = e.target instanceof Element ? e.target : e.target?.parentElement;
      if (!target) return;
      if (qaOpen && !target.closest('#kao-qa-panel, #kao-quick-btn, .kao-submodal-backdrop')) closeQaPanel();
    }, true);

    let lastUrl = location.href;
    setInterval(() => {
      if (document.hidden || (Date.now() - _kaoLastScrollTs) < 750) return;
      checkGenTransition();
      safeRun('kaoQuickBtnTick', syncKaoQuickBtn);
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        _gmailLastScanKey = '';
        safeRun('draft', checkDraftRecoveryPrompt);
        setTimeout(() => {
          safeRun('accLogNav', () => recordGmailChatSession(false));
          safeRun('accNavScan', scanNavGmailSessions);
        }, 1200);
      }
    }, 2200);
  }

  if (document.body) boot();
  else window.addEventListener('DOMContentLoaded', boot, { once: true });
})();
