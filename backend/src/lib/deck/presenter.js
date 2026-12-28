// What SceneClaw adds to every slide deck (lib/deck/index.js): the slides' frame and the presenter. The agent writes the slides only, so it can
// never break moving through them. The deck is one file: it opens from disk (the Virtual Desktop Agent's screen) and in a sandboxed frame (Preview Screen).
//   Right / Down / Space / PageDown / Enter / click   the next point, then the next slide        Left / Up / PageUp / Backspace   back
//   Home / End   first / last slide                                                              file.deck.html#3                  opens on slide 3
// A frame around it talks by postMessage: { sceneclawDeck: 'next' | 'prev' | 'first' | 'last' | 'state' } in, { sceneclawDeck: 'state', … } out.

export const DECK_CSS = `
html{margin:0!important;padding:0!important;width:100%;height:100%;overflow:hidden;background:#000}
body{margin:0!important;padding:0!important;position:absolute!important;left:0!important;top:0!important;width:1920px!important;height:1080px!important;min-height:0!important;overflow:hidden!important;transform-origin:0 0}
body>section.slide{position:absolute!important;left:0!important;top:0!important;width:1920px!important;height:1080px!important;box-sizing:border-box;margin:0!important;overflow:hidden!important}
body>section.slide:not(.sc-on){visibility:hidden!important;opacity:0!important;pointer-events:none!important}
.sc-pending{visibility:hidden!important;opacity:0!important}
::view-transition-old(root),::view-transition-new(root){animation-duration:.45s;animation-timing-function:ease-in-out}
`;

export const PRESENTER_JS = `(function(){
  var slides = [].slice.call(document.querySelectorAll('body > section.slide')); var n = slides.length; var cur = -1; var shown = 0; var turning = 0;
  var W = 1920, H = 1080;
  window.__timelines = window.__timelines || {};
  function fit(){ var k = Math.min(innerWidth / W, innerHeight / H) || 1; document.body.style.transform = 'translate(' + (innerWidth - W * k) / 2 + 'px,' + (innerHeight - H * k) / 2 + 'px) scale(' + k + ')'; }
  function stepsOf(i){ var s = {}; [].forEach.call(slides[i].querySelectorAll('[data-step]'), function(e){ s[Number(e.getAttribute('data-step')) || 0] = 1; }); return Object.keys(s).map(Number).sort(function(a, b){ return a - b; }); }
  function elsOf(i, v){ return [].filter.call(slides[i].querySelectorAll('[data-step]'), function(e){ return (Number(e.getAttribute('data-step')) || 0) === v; }); }
  function timeline(key){ var t = window.__timelines[key]; return t && typeof t.progress === 'function' ? t : null; }
  function play(t, animate){ if (!t) return; if (animate) t.restart(); else t.progress(1).pause(); }
  function setSteps(i, count, animate){
    stepsOf(i).forEach(function(v, idx){
      var on = idx < count; var fresh = on && animate && idx === count - 1; var t = timeline(slides[i].id + ':' + v);
      elsOf(i, v).forEach(function(e){ e.classList.toggle('sc-pending', !on); if (fresh && !t && e.animate) e.animate([{ opacity: 0, translate: '0 28px', offset: 0 }], { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)' }); });
      if (t) { if (on) play(t, fresh); else t.progress(0).pause(); }
    });
  }
  function tell(){ if (window.parent !== window) window.parent.postMessage({ sceneclawDeck: 'state', slide: cur, slides: n, step: shown, steps: cur < 0 ? 0 : stepsOf(cur).length }, '*'); }
  function show(i, count, animate){
    if (!n) return; i = Math.max(0, Math.min(n - 1, i)); var from = cur; var moved = i !== from; cur = i;
    shown = Math.max(0, Math.min(stepsOf(i).length, count));
    function paint(){
      slides.forEach(function(s, j){ s.classList.toggle('sc-on', j === cur); });
      setSteps(cur, shown, animate);
      if (moved || !animate) play(timeline(slides[cur].id), animate);
    }
    // one slide dissolves into the next: the old picture stays until the new one covers it, so nothing dark shows in between
    if (moved && animate && from >= 0 && document.startViewTransition) {
      var v = document.startViewTransition(paint); var over = function(){ turning--; }; turning++;
      v.ready.catch(function(){}); /* pressed again before it ran: that one takes over */ v.finished.then(over, over);
    } else paint();
    try { history.replaceState(null, '', '#' + (i + 1)); } catch (e) {}
    tell();
  }
  // is anything on the slide still moving? (the recorder waits for it: a slide is never left, cut or frozen halfway)
  function busy(){
    if (turning > 0) return true;
    var g = window.gsap && window.gsap.globalTimeline; var list = g ? g.getChildren(false, true, true) : [];
    Object.keys(window.__timelines).forEach(function(k){ var t = timeline(k); if (t) list.push(t); });
    if (list.some(function(t){ return typeof t.isActive === 'function' && t.isActive(); })) return true;
    return document.getAnimations().some(function(a){ var e = a.effect && a.effect.getComputedTiming(); return a.playState === 'running' && !!e && isFinite(e.endTime); });
  }
  function next(){ if (shown < stepsOf(cur).length) show(cur, shown + 1, true); else if (cur < n - 1) show(cur + 1, 0, true); }
  function prev(){ if (shown > 0) show(cur, shown - 1, false); else if (cur > 0) show(cur - 1, Infinity, false); }
  var go = { next: next, prev: prev, first: function(){ show(0, 0, true); }, last: function(){ show(n - 1, Infinity, false); }, state: tell };
  var keys = { ArrowRight: next, ArrowDown: next, PageDown: next, ' ': next, Enter: next, ArrowLeft: prev, ArrowUp: prev, PageUp: prev, Backspace: prev, Home: go.first, End: go.last };
  addEventListener('keydown', function(e){ if (e.ctrlKey || e.metaKey || e.altKey || !keys[e.key]) return; e.preventDefault(); keys[e.key](); });
  addEventListener('click', function(e){ e.preventDefault(); next(); });
  addEventListener('message', function(e){ var c = e.data && e.data.sceneclawDeck; if (e.source === window.parent && Object.prototype.hasOwnProperty.call(go, c)) go[c](); });
  addEventListener('resize', fit); fit();
  show((parseInt(location.hash.slice(1), 10) || 1) - 1, 0, true);
  window.__deck = { count: n, steps: function(i){ return stepsOf(i).length; }, goto: function(i, count){ show(i, count === undefined ? Infinity : count, false); }, state: function(){ return { slide: cur, step: shown }; }, busy: busy };
})();`;
