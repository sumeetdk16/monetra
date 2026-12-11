// The Slipstream effects, wired the way that site wires them: liquid glass on the nav bar (desktop), and the pill bar's scrolled state.
// Each one is progressive — without its module or under reduced motion the
// page is the same solid panels.
(function () {
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // SVG refraction repaints every scroll frame, so phones get solid panels.
  if (typeof liquidGlass === 'function' && fine && innerWidth > 960) {
    var pill = document.querySelector('.pill');
    if (pill) { pill.classList.add('glass'); liquidGlass(pill, { scale: -58, chroma: 3, blur: 7, saturate: 1, fallbackBlur: 12 }); }
    // content panels stay flat in the minimal theme; only the nav bar is glass
  }
})();
