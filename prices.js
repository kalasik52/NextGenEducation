(() => {
  const money = (value) => `${new Intl.NumberFormat('ru-RU').format(Number(value))} ₽`;
  const board = document.querySelector('[data-price-board]');
  if (!board || !window.supabase || !window.NG_SUPABASE_URL || !window.NG_SUPABASE_ANON_KEY) return;

  function amount(price, lessons, discounts) {
    const discount = Number(discounts?.[String(lessons)] ?? discounts?.[lessons] ?? 0) || 0;
    return Math.round(price * lessons * (1 - discount / 100));
  }

  function render(data) {
    const teachers = data.teachers || [];
    const standards = (data.standards || []).filter((item) => item.active !== false);
    const discounts = data.discounts || {};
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
      const rates = teacher.rates || [];
      const main = rates[0];
      const lines = rates.map((rate) => `<li><span>${rate.subject}</span><b>${money(rate.price)} за занятие</b></li>`).join('');
      const packs = standards.map((item) => {
        const price = main ? amount(Number(main.price), item.lessons, discounts) : null;
        const discount = Number(discounts[String(item.lessons)] || 0);
        return `<li><span>${item.lessons} занятий${discount ? ` (скидка ${discount}%)` : ''}</span><b>${price == null ? '—' : money(price)}</b></li>`;
      }).join('');
      const offers = (teacher.offers || []).map((offer) => {
        const rate = rates.find((item) => item.subject_id && item.subject_id === offer.subject_id) || rates.find((item) => !item.subject_id) || main;
        const value = rate ? amount(Number(rate.price), offer.lessons, discounts) : null;
        return `<li><span>${offer.title}: ${offer.lessons} занятий${offer.subject ? `, ${offer.subject}` : ''}</span><b>${value == null ? '—' : money(value)}</b></li>`;
      }).join('');
      return `<article class="price-card-public"><h3>${teacher.name}</h3><p>Цена одного занятия задаётся школой и умножается на число занятий в пакете.</p><ul>${lines}${packs}${offers}</ul></article>`;
    }).join('');
    return `${rangeHtml}<div class="price-board">${cards}</div><p class="price-note">Итог для выбранного преподавателя фиксируется в момент оплаты. Скидку на пакет, если она есть, указывает администратор. Свой пакет преподаватель может собрать на любое число занятий.</p>`;
  }

  const db = window.supabase.createClient(window.NG_SUPABASE_URL, window.NG_SUPABASE_ANON_KEY);
  db.rpc('ng_public_price_board').then(({ data, error }) => {
    if (error || !data?.teachers?.length) return;
    board.innerHTML = render(data);
  }).catch(() => {});
})();
