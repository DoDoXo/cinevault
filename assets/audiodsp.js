/* 幕境 LUMIÈRE · WebAudio 影院调音台（按需激活，默认零侵入）
 * - 每设备独立音频延迟校准（0 ~ 500ms，适配蓝牙耳机/外接回音壁）
 * - 耳机虚拟环绕（轻量 Haas 11ms 空间微延迟 + 温暖声场均衡）
 * - 夜间防炸音模式（DynamicsCompressorNode 柔和抬升人声、压低爆炸声）
 */
(function () {
  'use strict';
  if (window.__cvAudioDsp) return;

  var LS_KEY = 'cv.audioDsp.v1';
  var cfg = { delayMs: 0, surround: false, nightDrc: false };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if (typeof saved.delayMs === 'number' && isFinite(saved.delayMs)) {
        cfg.delayMs = Math.max(0, Math.min(500, Math.round(saved.delayMs)));
      }
      cfg.surround = !!saved.surround;
      cfg.nightDrc = !!saved.nightDrc;
    }
  } catch (_) {}

  var ctx = null;
  var boundEl = null;
  var srcNode = null;
  var nodes = null;

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  function isIOS() {
    var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isActive() {
    return cfg.delayMs > 0 || cfg.surround || cfg.nightDrc;
  }

  function ensureGraph(video) {
    if (!video || typeof AudioContext === 'undefined' && typeof webkitAudioContext === 'undefined') return false;
    if (isIOS() && video.hasAttribute('controls')) return false; // iOS 原生 AVPlayer 接管音频通路
    if (boundEl === video && ctx && nodes) {
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return true;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      // 一个 <video> 在浏览器中只能绑定一次 createMediaElementSource
      if (boundEl !== video) {
        srcNode = ctx.createMediaElementSource(video);
        boundEl = video;
      }
      var delay = ctx.createDelay(1.0);
      var comp = ctx.createDynamicsCompressor();
      var dryGain = ctx.createGain();
      var wetDelayL = ctx.createDelay(0.05);
      var wetDelayR = ctx.createDelay(0.05);
      var wetGain = ctx.createGain();
      var warmth = ctx.createBiquadFilter();
      warmth.type = 'lowshelf';
      warmth.frequency.value = 180;
      var merger = ctx.createChannelMerger(2);

      // 主链：src -> delay -> comp -> warmth -> (dryGain + surround wet) -> destination
      srcNode.connect(delay);
      delay.connect(comp);
      comp.connect(warmth);
      warmth.connect(dryGain);
      dryGain.connect(ctx.destination);

      // 轻量化耳机空间环绕旁路（Haas 11ms 微差）
      warmth.connect(wetDelayL);
      warmth.connect(wetDelayR);
      wetDelayL.delayTime.value = 0.008;
      wetDelayR.delayTime.value = 0.019;
      wetDelayL.connect(merger, 0, 0);
      wetDelayR.connect(merger, 0, 1);
      merger.connect(wetGain);
      wetGain.connect(ctx.destination);

      nodes = { delay: delay, comp: comp, dryGain: dryGain, wetGain: wetGain, warmth: warmth };
      applyParams();
      return true;
    } catch (_) {
      return false;
    }
  }

  function applyParams() {
    if (!nodes || !ctx) return;
    var now = ctx.currentTime;
    nodes.delay.delayTime.setTargetAtTime(cfg.delayMs / 1000, now, 0.02);
    if (cfg.nightDrc) {
      nodes.comp.threshold.setTargetAtTime(-24, now, 0.03);
      nodes.comp.knee.setTargetAtTime(28, now, 0.03);
      nodes.comp.ratio.setTargetAtTime(6, now, 0.03);
      nodes.comp.attack.setTargetAtTime(0.005, now, 0.03);
      nodes.comp.release.setTargetAtTime(0.22, now, 0.03);
    } else {
      nodes.comp.threshold.setTargetAtTime(0, now, 0.03);
      nodes.comp.ratio.setTargetAtTime(1, now, 0.03);
    }
    if (cfg.surround) {
      nodes.dryGain.gain.setTargetAtTime(0.84, now, 0.03);
      nodes.wetGain.gain.setTargetAtTime(0.26, now, 0.03);
      nodes.warmth.gain.setTargetAtTime(2.5, now, 0.03);
    } else {
      nodes.dryGain.gain.setTargetAtTime(1.0, now, 0.03);
      nodes.wetGain.gain.setTargetAtTime(0.0, now, 0.03);
      nodes.warmth.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  function update(patch, videoEl) {
    if (patch && typeof patch === 'object') {
      if (typeof patch.delayMs === 'number' && isFinite(patch.delayMs)) {
        cfg.delayMs = Math.max(0, Math.min(500, Math.round(patch.delayMs)));
      }
      if (typeof patch.surround === 'boolean') cfg.surround = patch.surround;
      if (typeof patch.nightDrc === 'boolean') cfg.nightDrc = patch.nightDrc;
      save();
    }
    var v = videoEl || (typeof document !== 'undefined' && document.querySelector('.player video'));
    if (isActive() && v) {
      var ok = ensureGraph(v);
      if (ok) applyParams();
      return { applied: ok, iosNativeLimited: isIOS() && !!(v && v.hasAttribute('controls')), state: getState() };
    }
    if (nodes) applyParams();
    return { applied: true, iosNativeLimited: false, state: getState() };
  }

  function getState() {
    return { delayMs: cfg.delayMs, surround: cfg.surround, nightDrc: cfg.nightDrc, active: isActive() };
  }

  window.__cvAudioDsp = {
    getState: getState,
    update: update,
    attach: function (v) { return isActive() ? ensureGraph(v) : true; },
    reset: function (v) { return update({ delayMs: 0, surround: false, nightDrc: false }, v); }
  };
})();
