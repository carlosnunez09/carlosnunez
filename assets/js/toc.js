// "On this page" sidebar: scroll-spy, active-link auto-scroll, accordion of sub-sections, and a reading progress bar.
// Without this script the sidebar simply shows the full list (progressive enhancement).
(function () {
  'use strict';
  var aside = document.querySelector('.post-toc');
  if (!aside) return;
  var details = aside.querySelector('details');
  var scroller = aside; // the sidebar is the scrolling box on wide screens
  var wide = window.matchMedia('(min-width: 1100px)');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var links = Array.prototype.slice.call(aside.querySelectorAll('nav a[href^="#"]'));
  if (!links.length) return;

  function idOf(a) { return decodeURIComponent(a.getAttribute('href').slice(1)); }
  var items = [];
  links.forEach(function (a) {
    var h = document.getElementById(idOf(a));
    if (h) items.push({ link: a, heading: h, li: a.closest('li') });
  });
  if (!items.length) return;

  aside.classList.add('is-enhanced');

  // Wide: the title is a static heading and the list is always open. Narrow: a collapsible card.
  function syncDetails() {
    if (!details) return;
    var summary = details.querySelector('summary');
    if (wide.matches) { details.open = true; summary.tabIndex = -1; }
    else { summary.removeAttribute('tabindex'); }
  }
  if (details) {
    details.querySelector('summary').addEventListener('click', function (e) { if (wide.matches) e.preventDefault(); });
    wide.addEventListener('change', syncDetails);
    syncDetails();
  }

  var current = null;

  // Open only the branch of the active heading (its ancestors' lists); first-level items always stay visible.
  function setOpen(item) {
    aside.querySelectorAll('li.is-open').forEach(function (li) { li.classList.remove('is-open'); });
    for (var li = item && item.li; li && aside.contains(li); li = li.parentElement && li.parentElement.closest('li')) li.classList.add('is-open');
  }

  function keepVisible(link) {
    if (!wide.matches) { if (!details || !details.open) return; scroller = aside.querySelector('.post-toc__body'); }
    else scroller = aside;
    var box = scroller.getBoundingClientRect(), r = link.getBoundingClientRect();
    if (r.top >= box.top + 8 && r.bottom <= box.bottom - 8) return;
    // Scroll only the sidebar (never the page): set scrollTop directly.
    scroller.scrollTop += (r.top + r.height / 2) - (box.top + box.height / 2);
  }

  function activate(item) {
    if (item === current) return;
    if (current) { current.link.removeAttribute('aria-current'); }
    current = item;
    if (item) { item.link.setAttribute('aria-current', 'true'); }
    setOpen(item);
    if (item) keepVisible(item.link);
  }

  function offset() { return Math.min(160, window.innerHeight * 0.25); }

  function compute() {
    var line = offset(), found = null;
    for (var i = 0; i < items.length; i++) {
      if (items[i].heading.getBoundingClientRect().top <= line + 1) found = items[i]; else break;
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) found = items[items.length - 1];
    activate(found);
  }

  // Headings crossing the band between the viewport top and the reading line trigger a recompute.
  var io = new IntersectionObserver(compute, {
    rootMargin: '0px 0px ' + (-(window.innerHeight - offset()) ) + 'px 0px',
    threshold: [0, 1]
  });
  items.forEach(function (it) { io.observe(it.heading); });
  window.addEventListener('resize', compute, { passive: true });

  links.forEach(function (a) {
    a.addEventListener('click', function () {
      var it = items.filter(function (x) { return x.link === a; })[0];
      if (it) activate(it);
      if (!wide.matches && details) details.open = false;
    });
  });

  // Smooth anchor scrolling unless the visitor prefers reduced motion.
  function setSmooth() { document.documentElement.style.scrollBehavior = reduce.matches ? 'auto' : 'smooth'; }
  setSmooth();
  reduce.addEventListener('change', setSmooth);

  // Slim reading-progress bar (rAF throttled).
  var bar = document.createElement('div');
  bar.className = 'read-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  var queued = false;
  function paint() {
    queued = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0) + ')';
    compute(); // also covers fast scrolls that skip every observer callback
  }
  window.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
  paint();
})();
