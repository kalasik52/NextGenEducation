(() => {
  const money = (value) => `${new Intl.NumberFormat('ru-RU').format(Number(value))} ₽`;
  const board = document.querySelector('[data-price-board]');
  if (!board || !window.supabase || !window.NG_SUPABASE_URL || !window.NG_SUPABASE_ANON_KEY) return;

  function render(data) {
    const teachers = data.teachers || [];
    const ranges = new Map();
    teachers.forEach((teacher) => {
      (teacher.rates || []).forEach((rate) => {
        const key = rate.subject || 'Занятие';
        const current = ranges.get(key);
        ranges.set(key, current == null ? Number(rate.price) : Math.min(current, Number(rate.price)));
      });
    });
    const rangeHtml = `<div class="price-range">${[...ranges.entries()].map(([name, price]) => `<span>${name}: от ${money(price)} за занятие</span>`).join('')}</div>`;
    const cards = teachers.map((teacher) => {
      const lines = (teacher.rates || []).map((rate) => `<li><span>${rate.subject}</span><b>${money(rate.price)} за занятие</b></li>`).join('');
      return `<article class="price-card-public"><h3>${teacher.name}</h3><ul>${lines}</ul></article>`;
    }).join('');
    return `${rangeHtml}<div class="price-board">${cards}</div><p class="price-note">Информацию по скидкам узнавайте в личном кабинете.</p>`;
  }

  const db = window.supabase.createClient(window.NG_SUPABASE_URL, window.NG_SUPABASE_ANON_KEY);
  db.rpc('ng_public_price_board').then(({ data, error }) => {
    if (error || !data?.teachers?.length) return;
    board.innerHTML = render(data);
  }).catch(() => {});
})();
