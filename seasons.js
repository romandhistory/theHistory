// Сезонный дуб: картинка и то, что падает, зависят от месяца у посетителя.
(function () {
  const wrap = document.querySelector('.bg-wrap');
  if (!wrap) return;
  const month = new Date().getMonth();
  const auto = month === 11 || month < 2 ? 'winter' : month < 5 ? 'spring' : month < 8 ? 'summer' : 'autumn';
  const asked = new URLSearchParams(location.search).get('season');

  const S = {
    winter: { n: 90, colors: ['#b9c9d8', '#cdd9e4'], r: [1.2, 3.2], v: [0.4, 1.1] },
    spring: { n: 22, colors: ['#eeb9c6', '#f4ced6'], r: [2.5, 4.5], v: [0.4, 0.9] },
    summer: { n: 8,  colors: ['#8fb56b'],            r: [3, 5],     v: [0.35, 0.7] },
    autumn: { n: 30, colors: ['#d99a22', '#c9761c', '#e3b84a'], r: [4, 7], v: [0.5, 1.1] }
  };

  const tree = document.createElement('div');
  tree.className = 'season-tree';
  tree.innerHTML = Object.keys(S).map(n => '<img data-name="' + n + '" alt="">').join('');
  wrap.querySelector('img')?.remove();
  const canvas = document.createElement('canvas');
  canvas.className = 'season-fall';
  wrap.append(tree, canvas);

  const ctx = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W, H, cur, items = [];
  const rnd = (a, b) => a + Math.random() * (b - a);

  function make(anyHeight) {
    const s = S[cur], box = tree.getBoundingClientRect();
    const snow = cur === 'winter';
    return {
      x: snow ? rnd(0, W) : rnd(box.left + box.width * 0.12, box.left + box.width * 0.88),
      y: anyHeight ? rnd(0, H) : snow ? -10 : rnd(box.height * 0.12, box.height * 0.36),
      r: rnd(...s.r), v: rnd(...s.v), a: rnd(0, 7), spin: rnd(-0.03, 0.03),
      c: s.colors[Math.floor(Math.random() * s.colors.length)]
    };
  }
  function resize() {
    W = canvas.width = innerWidth; H = canvas.height = innerHeight;
    if (cur) set(cur);
  }
  function set(name) {
    cur = name;
    tree.dataset.season = name;
    // грузим только нужный сезон; смена плавная
    const img = tree.querySelector('[data-name="' + name + '"]');
    if (!img.src) img.src = 'img/season/' + name + '.webp';
    tree.querySelectorAll('img').forEach(i => i.classList.toggle('on', i === img));
    const n = Math.round(S[name].n * (W < 700 ? 0.5 : 1));
    items = Array.from({ length: n }, () => make(true));
    draw();
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = 0.85;
    for (const p of items) {
      ctx.fillStyle = p.c;
      ctx.beginPath();
      if (cur === 'winter') ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      else ctx.ellipse(p.x, p.y, p.r, p.r * 0.55, p.a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function tick() {
    const ground = cur === 'winter' ? H : Math.min(H, tree.getBoundingClientRect().height * 0.84);
    items.forEach((p, i) => {
      p.y += p.v; p.a += p.spin; p.x += Math.sin(p.a + p.y / 60) * 0.4;
      if (p.y > ground) items[i] = make(false);
    });
    draw();
    requestAnimationFrame(tick);
  }

  resize();
  set(S[asked] ? asked : auto);
  addEventListener('resize', resize);
  if (!calm) requestAnimationFrame(tick);
  window.setSeason = set;
})();
