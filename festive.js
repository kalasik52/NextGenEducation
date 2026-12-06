(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function treeMarkup(prefix) {
    const id = String(prefix || 'tree').replace(/[^\w-]/g, '') || 'tree';
    const lights = [
      [118, 164, '#fff6d8', '0s'], [156, 176, '#f0dfb5', '.4s'], [96, 248, '#fff', '.2s'],
      [150, 258, '#e7c87a', '.7s'], [198, 246, '#fff6d8', '.15s'], [78, 330, '#f0dfb5', '.5s'],
      [140, 346, '#fff', '.9s'], [206, 338, '#e7c87a', '.3s'], [168, 168, '#fff', '1.1s']
    ].map(([x, y, fill, delay]) => `<circle class="tree-light" cx="${x}" cy="${y}" r="4.2" fill="${fill}" style="animation-delay:${delay}"></circle>`).join('');
    const baubles = [
      [132, 196, 'gold'], [176, 214, 'red'], [112, 286, 'red'], [188, 300, 'gold'], [146, 368, 'gold']
    ].map(([x, y, tone], index) => {
      const grad = tone === 'red' ? `${id}-red` : `${id}-gold`;
      return `<g class="tree-bauble" style="animation-delay:${index * 0.25}s"><circle cx="${x}" cy="${y}" r="11" fill="url(#${grad})"></circle><circle cx="${x - 3}" cy="${y - 4}" r="3" fill="rgba(255,255,255,.75)"></circle></g>`;
    }).join('');
    return `<svg class="ng-tree" viewBox="0 0 300 460" aria-hidden="true">
      <defs>
        <linearGradient id="${id}-g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ed0a0"/><stop offset="1" stop-color="#1d6a44"/></linearGradient>
        <linearGradient id="${id}-g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#349564"/><stop offset="1" stop-color="#0f4630"/></linearGradient>
        <linearGradient id="${id}-g3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d6a45"/><stop offset="1" stop-color="#08261c"/></linearGradient>
        <radialGradient id="${id}-gold" cx="32%" cy="28%"><stop offset="0" stop-color="#fff8e4"/><stop offset=".5" stop-color="#e7c87a"/><stop offset="1" stop-color="#8a642c"/></radialGradient>
        <radialGradient id="${id}-red" cx="32%" cy="28%"><stop offset="0" stop-color="#f8d2c8"/><stop offset=".45" stop-color="#b44848"/><stop offset="1" stop-color="#6e2424"/></radialGradient>
      </defs>
      <ellipse cx="150" cy="432" rx="86" ry="14" fill="rgba(6,24,18,.38)"/>
      <path d="M150 78c34 42 58 72 74 98-34-8-52-4-74 8-22-12-40-16-74-8 16-26 40-56 74-98z" fill="url(#${id}-g1)"/>
      <path d="M150 128c48 54 82 96 108 132-46-10-70-4-108 14-38-18-62-24-108-14 26-36 60-78 108-132z" fill="url(#${id}-g2)"/>
      <path d="M150 188c62 64 108 116 136 164-58-12-90-2-136 18-46-20-78-30-136-18 28-48 74-100 136-164z" fill="url(#${id}-g3)"/>
      <path d="M150 168c22 10 40 8 58 0" fill="none" stroke="#f6e7bf" stroke-width="2" opacity=".85"/>
      <path d="M92 250c28 16 52 10 70 0s40 6 62-8" fill="none" stroke="#f6e7bf" stroke-width="2" opacity=".8"/>
      <path d="M62 338c40 20 72 12 96 0s58 8 92-14" fill="none" stroke="#f6e7bf" stroke-width="2.3" opacity=".85"/>
      ${lights}${baubles}
      <path d="M128 398h44v30c0 7-10 12-22 12s-22-5-22-12v-30z" fill="#6a4326"/>
      <path d="M150 16l11 24 26 3-19 17 5 25-23-13-23 13 5-25-19-17 26-3z" fill="url(#${id}-gold)"/>
    </svg>`;
  }

  function paint(scope) {
    (scope || document).querySelectorAll('[data-tree]').forEach((node) => {
      if (node.dataset.ready === '1') return;
      node.dataset.ready = '1';
      node.innerHTML = treeMarkup(node.getAttribute('data-tree') || `tree${Math.floor(Math.random() * 1000)}`);
    });
  }

  function tilt() {
    if (reduce || !window.matchMedia('(pointer: fine)').matches) return;
    document.addEventListener('pointermove', (event) => {
      const card = event.target.closest?.('.subject-card, .price-card-public, .review-card, .subject-price-card');
      document.querySelectorAll('.is-tilting').forEach((item) => {
        if (item !== card) {
          item.classList.remove('is-tilting');
          item.style.transform = '';
        }
      });
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      card.classList.add('is-tilting');
      card.style.transform = `rotateY(${x * 8}deg) rotateX(${-y * 7}deg) translateY(-4px)`;
    });
    document.addEventListener('pointerleave', () => {
      document.querySelectorAll('.is-tilting').forEach((item) => {
        item.classList.remove('is-tilting');
        item.style.transform = '';
      });
    });
  }

  function parallax() {
    if (reduce) return;
    const tree = document.querySelector('.hero-tree');
    if (!tree) return;
    window.addEventListener('scroll', () => {
      tree.style.translate = `0 ${Math.min(window.scrollY * 0.06, 40)}px`;
    }, { passive: true });
  }

  function hero3d() {
    const host = document.querySelector('#heroCanvas');
    if (!host || reduce || window.matchMedia('(max-width: 800px)').matches) return;
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js';
    script.async = true;
    script.onerror = () => host.replaceChildren();
    script.onload = () => {
      try {
      if (!window.THREE) return;
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(host.clientWidth || 280, host.clientHeight || 360);
      host.replaceChildren(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, (host.clientWidth || 280) / (host.clientHeight || 360), 0.1, 20);
      camera.position.z = 6;
      const group = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({ color: 0xe7c87a, metalness: 0.65, roughness: 0.28 });
      const green = new THREE.MeshStandardMaterial({ color: 0x1d6a45, roughness: 0.55 });
      [[-1.2, 0.8, 0], [1.1, -0.4, -0.6], [0.2, 1.3, -1]].forEach(([x, y, z], index) => {
        const mesh = new THREE.Mesh(index === 2 ? new THREE.ConeGeometry(0.38, 0.9, 7) : new THREE.SphereGeometry(0.28, 18, 14), index === 1 ? green : gold);
        mesh.position.set(x, y, z);
        group.add(mesh);
      });
      scene.add(group);
      scene.add(new THREE.AmbientLight(0xfff4dd, 0.85));
      const lamp = new THREE.PointLight(0xffe7ad, 8, 12);
      lamp.position.set(2, 2, 3);
      scene.add(lamp);
      let frame = 0;
      const draw = () => {
        frame = requestAnimationFrame(draw);
        if (document.hidden) return;
        group.rotation.y += 0.004;
        group.rotation.x = Math.sin(performance.now() / 1800) * 0.08;
        renderer.render(scene, camera);
      };
      draw();
      host.dataset.stop = '1';
      window.addEventListener('pagehide', () => cancelAnimationFrame(frame), { once: true });
      } catch { host.replaceChildren(); }
    };
    document.head.appendChild(script);
  }

  const year = document.querySelector('#portalYear');
  if (year && !year.textContent) year.textContent = String(new Date().getFullYear());
  paint(document);
  tilt();
  parallax();
  hero3d();
  window.NGFestive = { paint, treeMarkup };
})();
