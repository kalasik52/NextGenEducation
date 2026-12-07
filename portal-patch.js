(() => {
  const CHILD_KEY = 'ng-active-child';
  const money = (value) => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Number(value || 0))} ₽`;
  const legal = () => `<nav class="legal-inline" aria-label="Документы перед оплатой">
    <a href="/offer.html">Договор-оферта</a>
    <a href="/services.html">Как проходят занятия</a>
    <a href="/prices.html">Цены</a>
    <a href="/payment-methods.html">Способы оплаты</a>
    <a href="/refund.html">Возврат</a>
    <a href="/privacy.html">Персональные данные</a>
    <a href="/contacts.html">Контакты и реквизиты</a>
  </nav>`;

  function paint(root) { window.NGFestive?.paint(root || document); }
  function initials(name) { return (name || 'NG').split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase(); }
  function activeChildId() { return sessionStorage.getItem(CHILD_KEY) || 'all'; }
  function setChild(id) { sessionStorage.setItem(CHILD_KEY, id || 'all'); }

  async function quiet(run, fallback = null) {
    try {
      const result = await run();
      if (result?.error) return fallback;
      if (result && Object.prototype.hasOwnProperty.call(result, 'data')) return result.data ?? fallback;
      return result ?? fallback;
    } catch {
      return fallback;
    }
  }

  function localAmount(price, lessons, discount) {
    return Math.round(Number(price) * Number(lessons) * (1 - Number(discount || 0) / 100) * 100) / 100;
  }

  function rateFor(rates, subjectId) {
    return (rates || []).find((rate) => rate.subject_id === subjectId)
      || (rates || []).find((rate) => !rate.subject_id)
      || null;
  }

  function emptyBlock(title, text) {
    return `<section class="today-panel"><h3>${title}</h3><p>${text}</p></section>`;
  }

  function action(section, title, note) {
    return `<button type="button" class="today-action" data-go-section="${section}"><span>${title}</span><small>${note}</small></button>`;
  }

  const roleCopy = {
    student: {
      hello: 'Здесь ближайший урок, задания и сколько занятий осталось.',
      actions: [
        ['schedule', 'Расписание', 'Когда следующий урок'],
        ['homework', 'Сдать задание', 'Текст или файл'],
        ['grades', 'Мои оценки', 'Что уже проверено'],
        ['messages', 'Написать преподавателю', 'Короткое сообщение'],
        ['subscriptions', 'Остаток занятий', 'По каждому преподавателю'],
        ['payments', 'Оплатить занятия', 'Сейчас технические работы'],
      ],
    },
    parent: {
      hello: 'Выберите ребёнка и посмотрите его день. Ребёнок сам не регистрируется.',
      actions: [
        ['family', 'Мои дети', 'Добавить или открыть'],
        ['schedule', 'Расписание', 'Уроки выбранного ребёнка'],
        ['homework', 'Задания', 'Что нужно сдать'],
        ['grades', 'Оценки', 'Результаты ребёнка'],
        ['messages', 'Написать школе', 'Преподаватель или администратор'],
        ['payments', 'Оплатить занятия', 'Сейчас технические работы'],
      ],
    },
    teacher: {
      hello: 'Сегодняшние уроки, ученики и работы на проверку. Цены и оплаты школы здесь не показываются.',
      actions: [
        ['schedule', 'Уроки на сегодня', 'Открыть расписание'],
        ['homework', 'Выдать задание', 'Ученику или ребёнку семьи'],
        ['attendance', 'Отметить посещение', 'Списать урок, если занятие проведено'],
        ['packages', 'Собрать пакет', 'Любое число занятий'],
        ['messages', 'Написать ученику', 'Или администратору'],
      ],
    },
    admin: {
      hello: 'Короткий список дел школы. Оплата по-прежнему на технических работах.',
      actions: [
        ['management', 'Люди и роли', 'Кто ученик, родитель, преподаватель'],
        ['family', 'Подтвердить детей', 'Заявки родителей'],
        ['packages', 'Цены и пакеты', 'Цена урока и пакеты 4, 8, 10, 12'],
        ['applications', 'Заявки', 'Кто хочет заниматься'],
        ['schedule', 'Расписание', 'Поставить или перенести урок'],
        ['subscriptions', 'Баланс занятий', 'Начислить или поправить, с историей'],
        ['attendance', 'Посещаемость', 'Кто был на уроке'],
        ['homework', 'Задания', 'Все домашние работы'],
        ['payments', 'Оплаты', 'Раздел на технических работах'],
      ],
    },
  };

  function shell({ kicker, title, text, next, actions, panels, extra = '' }) {
    return `<div class="today-shell">
      ${extra}
      <section class="today-hero">
        <div><p class="today-kicker">${kicker}</p><h2>${title}</h2><p>${text}</p></div>
        <div class="today-tree" data-tree="today"></div>
      </section>
      <section class="today-next">${next}</section>
      <div class="today-actions">${actions}</div>
      <div class="today-grid">${panels}</div>
    </div>`;
  }

  function renderPreview(role) {
    if (window.NGTiles?.preview) return window.NGTiles.preview(role);
    const copy = roleCopy[role];
    if (!copy) return false;
    const auth = document.querySelector('#authView');
    const dash = document.querySelector('#dashboardView');
    if (!dash) return false;
    if (auth) auth.hidden = true;
    dash.hidden = false;
    const names = { student: 'Ученик', parent: 'Родитель', teacher: 'Преподаватель', admin: 'Администратор' };
    const title = document.querySelector('#welcomeTitle');
    const chip = document.querySelector('#roleChip');
    const profile = document.querySelector('#profileName');
    const about = document.querySelector('#roleDescription');
    if (title) title.textContent = 'Пример кабинета';
    if (chip) chip.textContent = names[role];
    if (profile) profile.textContent = 'Это пример';
    if (about) about.textContent = 'Пустой кабинет для просмотра. Настоящие данные появятся после входа.';
    document.querySelectorAll('#dashNav button[data-roles]').forEach((button) => {
      button.hidden = !button.dataset.roles.split(',').includes(role);
    });
    const family = role === 'parent' ? `<div class="child-switch" role="tablist" aria-label="Пример переключателя детей"><button type="button" aria-selected="true">Вся семья</button><button type="button">Маша · пример</button><button type="button">Петя · пример</button></div>` : '';
    const root = document.querySelector('#dashboardContent');
    root.innerHTML = shell({
      kicker: 'Пример · не ваши данные',
      title: 'Сегодня',
      text: copy.hello,
      extra: `<div class="preview-banner">Это пустой пример кабинета «${names[role]}». Кнопки показывают, куда нажимать после входа. Записей здесь нет.</div>${family}`,
      next: `<div><small>Ближайшее занятие</small><strong>Пока уроков нет</strong><span>Когда школа поставит занятие, здесь будут предмет, время и преподаватель.</span></div>`,
      actions: copy.actions.map(([section, label, note]) => action(section, label, note)).join(''),
      panels: [
        emptyBlock('Что сделать', 'Список дел появится, когда будут задания, оценки или сообщения.'),
        emptyBlock('Задания', 'Нет заданий. Преподаватель выдаст работу — её можно будет сдать текстом или файлом.'),
        emptyBlock('Остаток занятий', 'Занятия появятся после оплаты или начисления. Они считаются отдельно у каждого преподавателя.'),
        emptyBlock('Уведомления', 'Новые задания, оценки, сообщения и окончание пакета будут собраны здесь.'),
      ].join(''),
    });
    paint(root);
    return true;
  }

  function subjectBasePrice(name) {
    const text = String(name || '');
    if (/математ/i.test(text)) return 2000;
    if (/русск/i.test(text)) return 2500;
    if (/англ/i.test(text)) return 2000;
    return null;
  }

  function matchesChild(row, child) {
    if (!child) return true;
    return row.child_id === child.id || (child.linked_student_id && row.student_id === child.linked_student_id);
  }

  async function renderOverview(api, root) {
    if (window.NGTiles?.open) return window.NGTiles.open(api, root);
    quiet(() => api.db.rpc('ng_notify_my_upcoming'));
    const copy = roleCopy[api.profile.role] || roleCopy.student;
    const first = api.esc((api.profile.full_name || 'здравствуйте').split(' ')[0]);
    let children = [];
    if (api.isParent() || api.isAdmin()) {
      children = await quiet(() => api.db.from('family_children').select('id,full_name,status,linked_student_id,parent_id').order('full_name'), []) || [];
    }
    const mine = api.isParent() ? children.filter((child) => child.parent_id === api.user.id) : children;
    const chosenId = activeChildId();
    const chosen = mine.find((child) => child.id === chosenId) || null;
    const [lessons, homework, submissions, grades, credits, notes] = await Promise.all([
      quiet(() => api.db.from('lessons').select('*').order('starts_at', { ascending: true }).limit(80), []),
      quiet(() => api.db.from('homework').select('*').order('created_at', { ascending: false }).limit(40), []),
      quiet(() => api.db.from('homework_submissions').select('*').order('submitted_at', { ascending: false }).limit(40), []),
      quiet(() => api.db.from('grades').select('*').order('created_at', { ascending: false }).limit(12), []),
      quiet(() => api.db.from('ng_lesson_credits').select('teacher_id,subject_id,lessons_remaining,lessons_total,student_id,child_id').limit(80), []),
      quiet(() => api.db.from('ng_notifications').select('id,title,body,is_read,created_at').order('created_at', { ascending: false }).limit(5), []),
    ]);
    const upcoming = (lessons || []).filter((lesson) => lesson.status === 'scheduled' && new Date(lesson.starts_at) >= new Date(Date.now() - 60 * 60 * 1000) && matchesChild(lesson, chosen));
    const next = upcoming[0];
    const todayLessons = (lessons || []).filter((lesson) => {
      const date = new Date(lesson.starts_at);
      const now = new Date();
      return date.toDateString() === now.toDateString() && matchesChild(lesson, chosen);
    });
    const openHomework = (homework || []).filter((task) => matchesChild(task, chosen)).filter((task) => {
      const sent = (submissions || []).filter((item) => item.homework_id === task.id);
      if (api.isTeacher() || api.isAdmin()) return sent.some((item) => item.grade == null) || !sent.length;
      return !sent.length || sent.some((item) => item.grade == null);
    });
    const balanceRows = (credits || []).filter((credit) => matchesChild(credit, chosen));
    const balance = new Map();
    balanceRows.forEach((credit) => {
      const key = credit.teacher_id || 'none';
      const item = balance.get(key) || { remaining: 0 };
      item.remaining += Number(credit.lessons_remaining || 0);
      balance.set(key, item);
    });
    const switcher = api.isParent() && mine.length > 1 ? `<div class="child-switch" role="tablist" aria-label="Дети">${[['all', 'Вся семья'], ...mine.map((child) => [child.id, child.full_name])].map(([id, name]) => `<button type="button" data-child="${api.esc(id)}" aria-selected="${(chosen ? chosen.id : 'all') === id ? 'true' : 'false'}">${api.esc(name)}</button>`).join('')}</div>` : '';
    const pending = mine.filter((child) => child.status === 'pending').length;
    const nextHtml = next
      ? `<div><small>Ближайшее занятие</small><strong>${api.esc(api.subjectName(next.subject_id))}</strong><span>${api.esc(api.fmtDate(next.starts_at))} · ${api.esc(api.personName(next.teacher_id, 'Преподаватель'))}${next.child_id ? ` · ${api.esc(mine.find((child) => child.id === next.child_id)?.full_name || 'ребёнок')}` : ''}</span></div><button type="button" class="small-action primary" data-go-section="schedule">Открыть расписание</button>`
      : `<div><small>Ближайшее занятие</small><strong>Пока ничего не стоит в расписании</strong><span>${api.isTeacher() || api.isAdmin() ? 'Поставьте урок в разделе «Расписание».' : 'Когда школа назначит урок, здесь будут время и преподаватель.'}</span></div>`;
    const balanceHtml = balance.size
      ? `<ul>${[...balance.entries()].map(([teacher, item]) => `<li>${api.esc(api.personName(teacher, 'Преподаватель'))}: осталось ${item.remaining}</li>`).join('')}</ul>`
      : '<p>Оплаченных занятий пока нет. Они появятся после подтверждённой оплаты или начисления администратором и будут числиться за конкретным преподавателем.</p>';
    const homeworkHtml = openHomework.length
      ? `<ul>${openHomework.slice(0, 4).map((task) => `<li>${api.esc(task.title)}</li>`).join('')}</ul><button type="button" class="small-action primary" data-go-section="homework">${api.isTeacher() || api.isAdmin() ? 'Проверить работы' : 'Открыть задания'}</button>`
      : `<p>${api.isTeacher() ? 'Новых работ на проверку нет. Можно выдать задание.' : 'Заданий без ответа нет. Если преподаватель что-то задаст, здесь появится кнопка сдачи.'}</p>`;
    const notesHtml = (notes || []).length
      ? `<ul>${notes.map((note) => `<li>${note.is_read ? '' : 'Новое: '}${api.esc(note.title)}</li>`).join('')}</ul>`
      : '<p>Пока тихо. Сюда придут новое задание, проверка, оценка, изменение расписания, скорое занятие, малое число уроков и сообщения.</p>';
    const familyNote = api.isParent() && !mine.length
      ? emptyBlock('Добавьте ребёнка', 'Нажмите «Мои дети», напишите имя и отправьте. Школа подтвердит. Ребёнку не нужен свой логин и никакие коды копировать не надо.')
      : '';
    root.innerHTML = shell({
      kicker: 'Сегодня',
      title: `Здравствуйте, ${first}`,
      text: copy.hello,
      extra: `${switcher}${familyNote}${api.isAdmin() ? `<p class="price-note">Детей ждут подтверждения: ${children.filter((child) => child.status === 'pending').length}. Уроков сегодня: ${todayLessons.length}.</p>` : ''}${pending && api.isParent() ? `<p class="price-note">Заявок на подтверждении: ${pending}.</p>` : ''}`,
      next: nextHtml,
      actions: copy.actions.map(([section, label, note]) => action(section, label, note)).join(''),
      panels: [
        `<section class="today-panel"><h3>${api.isTeacher() ? 'Работы' : 'Задания'}</h3>${homeworkHtml}</section>`,
        `<section class="today-panel"><h3>Остаток занятий</h3>${credits ? balanceHtml : '<p>Баланс по преподавателям появится после обновления базы. Расписание при этом работает как раньше.</p>'}</section>`,
        `<section class="today-panel"><h3>Оценки</h3>${(grades || []).filter((grade) => matchesChild(grade, chosen)).slice(0, 3).map((grade) => `<p>${api.esc(api.subjectName(grade.subject_id))}: ${api.esc(grade.grade)}</p>`).join('') || '<p>Оценок пока нет. Они появятся после проверки.</p>'}</section>`,
        `<section class="today-panel"><h3>Уведомления</h3>${notes === null ? '<p>Уведомления включатся после обновления базы.</p>' : notesHtml}<button type="button" class="small-action" data-go-section="notifications">Все уведомления</button></section>`,
      ].join(''),
    });
    root.querySelectorAll('[data-child]').forEach((button) => button.addEventListener('click', () => {
      setChild(button.dataset.child);
      renderOverview(api, root);
    }));
    paint(root);
    mount(api);
  }

  async function renderFamily(api, root) {
    if (api.isAdmin()) {
      const rows = await quiet(() => api.db.from('family_children').select('id,full_name,status,parent_id,created_at,admin_note').order('created_at', { ascending: false }), []);
      root.innerHTML = api.heading('Дети без собственного входа', 'Родитель пишет имя. Вы подтверждаете. Коды копировать не нужно.') +
        ((rows || []).map((row) => `<article class="package-card"><b>${api.esc(row.full_name)}</b><p>Родитель: ${api.esc(api.personName(row.parent_id, 'Родитель'))}. Статус: ${api.esc(row.status)}. ${api.esc(api.fmtDate(row.created_at))}</p>${row.status === 'pending' ? `<button type="button" class="small-action primary" data-approve="${api.esc(row.id)}">Подтвердить</button> <button type="button" class="small-action" data-reject="${api.esc(row.id)}">Отклонить</button>` : ''}</article>`).join('') || api.empty('Заявок нет. Когда родитель добавит ребёнка, заявка появится здесь.'));
      root.querySelectorAll('[data-approve],[data-reject]').forEach((button) => button.addEventListener('click', async () => {
        const approve = Boolean(button.dataset.approve);
        const id = button.dataset.approve || button.dataset.reject;
        const { error } = await api.db.rpc('ng_admin_confirm_family_child', { p_child_id: id, p_approve: approve, p_linked_student_id: null, p_note: null });
        if (error) api.notify(error.message, true);
        else { api.notify(approve ? 'Ребёнок подтверждён.' : 'Заявка отклонена.'); renderFamily(api, root); }
      }));
      return;
    }
    if (!api.isParent()) {
      root.innerHTML = api.heading('Дети') + api.empty('Этот раздел для родителя.');
      return;
    }
    const rows = await quiet(() => api.db.from('family_children').select('id,full_name,status,created_at').order('created_at', { ascending: false }), null);
    root.innerHTML = api.heading('Мои дети', 'Добавьте ребёнка по имени. Ему не нужно регистрироваться.') +
      `<form id="addChildForm" class="dash-form"><label>Имя и фамилия ребёнка<input name="full_name" required placeholder="Например, Маша Иванова"></label><div class="wide"><button class="small-action primary" type="submit">Отправить на подтверждение</button></div></form>` +
      (rows === null
        ? api.empty('Список детей пока недоступен. Если база ещё не обновлена, напишите школе.')
        : (rows.map((row) => `<article class="package-card"><b>${api.esc(row.full_name)}</b><p>${row.status === 'confirmed' ? 'Можно смотреть учёбу и оплачивать занятия.' : row.status === 'pending' ? 'Школа ещё проверяет заявку.' : api.esc(row.status)}</p></article>`).join('') || api.empty('Детей пока нет. Впишите имя выше.')));
    document.querySelector('#addChildForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = new FormData(event.currentTarget).get('full_name');
      const { error } = await api.db.rpc('ng_add_family_child', { p_full_name: String(name || '').trim() });
      if (error) api.notify(error.message, true);
      else { api.notify('Заявка отправлена. Школа её подтвердит.'); renderFamily(api, root); }
    });
  }

  async function renderPackages(api, root) {
    const standards = await quiet(() => api.db.from('ng_standard_packages').select('*').order('lessons_count'), null);
    const discounts = await quiet(() => api.db.from('ng_package_discounts').select('*').order('lessons_count'), []) || [];
    const packages = await quiet(() => api.db.from('teacher_packages').select('*').order('created_at', { ascending: false }), null);
    const prices = await quiet(() => api.db.from('teacher_prices').select('*').eq('is_active', true), []) || [];
    const discountOf = (count) => discounts.find((item) => Number(item.lessons_count) === Number(count))?.discount_percent || 0;
    if (api.isTeacher() && !api.isAdmin()) {
      if (!api.subjects().length) await api.getSubjects();
      const ownPrices = prices.filter((price) => price.teacher_id === api.user.id);
      const own = (packages || []).filter((item) => item.teacher_id === api.user.id);
      const students = await api.getAssignableStudents();
      const children = await quiet(() => api.db.from('family_children').select('id,full_name').eq('status', 'confirmed'), []) || [];
      const priceText = ownPrices.length
        ? ownPrices.map((price) => `${api.subjectName(price.subject_id) === 'Предмет' && !price.subject_id ? 'Любой предмет' : api.subjectName(price.subject_id)}: ${money(price.price_rub)}`).join('; ')
        : 'Администратор ещё не указал вашу цену урока. Пакет можно собрать, но семья увидит сумму только после цены.';
      root.innerHTML = api.heading('Мои пакеты', 'Вы выбираете число занятий. Цену урока меняет только администратор.') +
        `<section class="today-panel"><h3>Ваша цена урока</h3><p>${api.esc(priceText)}</p></section>` +
        `<form id="teacherPackageForm" class="dash-form">
          <label>Название<input name="title" required placeholder="Например, 6 занятий к контрольной"></label>
          <label>Сколько занятий<input name="lessons_count" type="number" min="1" max="200" required value="6"></label>
          <label>Предмет<select name="subject_id"><option value="">Любой мой предмет</option>${api.subjectOptions()}</select></label>
          <label>Для кого<select name="audience"><option value="all">Для всех моих учеников</option>${students.map((person) => `<option value="s:${api.esc(person.id)}">${api.esc(person.full_name || 'Ученик')}</option>`).join('')}${children.map((child) => `<option value="c:${api.esc(child.id)}">${api.esc(child.full_name)}</option>`).join('')}</select></label>
          <div class="wide"><button class="small-action primary">Сохранить пакет</button></div>
          <p class="form-note" id="packageEstimate">Итог посчитается из вашей цены урока.</p>
        </form>` +
        ((own.map((item) => `<article class="package-card"><b>${api.esc(item.title)}</b><p>${item.lessons_count} занятий · ${item.is_active ? 'показан ученикам' : 'скрыт'}</p><button type="button" class="small-action" data-toggle-package="${api.esc(item.id)}" data-active="${item.is_active ? '1' : '0'}">${item.is_active ? 'Скрыть' : 'Показать снова'}</button></article>`).join('')) || api.empty('Своих пакетов пока нет. Стандартные 4, 8, 10 и 12 школа предлагает сама.'));
      const estimate = () => {
        const count = Number(document.querySelector('#teacherPackageForm [name="lessons_count"]')?.value || 0);
        const subject = document.querySelector('#teacherPackageForm [name="subject_id"]')?.value || null;
        const rate = rateFor(ownPrices.map((price) => ({ ...price, subject: api.subjectName(price.subject_id) })), subject);
        const node = document.querySelector('#packageEstimate');
        if (!node) return;
        if (!rate) { node.textContent = 'Цены урока ещё нет, поэтому сумму показать нельзя.'; return; }
        const discount = discountOf(count);
        node.textContent = `${count} занятий × ${money(rate.price_rub)} − скидка администратора ${discount}% = ${money(localAmount(rate.price_rub, count, discount))}. Эту цену менять нельзя.`;
      };
      document.querySelector('#teacherPackageForm')?.addEventListener('input', estimate);
      estimate();
      document.querySelector('#teacherPackageForm')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const audience = String(data.get('audience') || 'all');
        const payload = {
          teacher_id: api.user.id,
          title: String(data.get('title') || '').trim(),
          lessons_count: Number(data.get('lessons_count')),
          subject_id: data.get('subject_id') || null,
          student_id: audience.startsWith('s:') ? audience.slice(2) : null,
          child_id: audience.startsWith('c:') ? audience.slice(2) : null,
          is_active: true,
          created_by: api.user.id,
        };
        const { error } = await api.db.from('teacher_packages').insert(payload);
        if (error) api.notify(error.message, true);
        else { api.notify('Пакет сохранён. Семья увидит его в оплате.'); renderPackages(api, root); }
      });
      root.querySelectorAll('[data-toggle-package]').forEach((button) => button.addEventListener('click', async () => {
        const { error } = await api.db.from('teacher_packages').update({ is_active: button.dataset.active !== '1' }).eq('id', button.dataset.togglePackage);
        if (error) api.notify(error.message, true); else renderPackages(api, root);
      }));
      return;
    }
    if (!api.isAdmin()) {
      root.innerHTML = api.heading('Пакеты') + api.empty('Пакеты настраивают преподаватель и администратор.');
      return;
    }
    const teachers = api.profilesByRole(await api.getProfiles(), 'teacher');
    if (!api.subjects().length) await api.getSubjects();
    root.innerHTML = api.heading('Цены и пакеты', 'Цену урока меняете только вы. Пакеты 4, 8, 10 и 12 можно выключить. Свой пакет преподавателя можно поправить или скрыть.') +
      `<form id="adminPriceForm" class="dash-form">
        ${api.personSelect('Преподаватель', 'teacher_id', teachers, 'Выберите преподавателя')}
        <label>Предмет<select name="subject_id"><option value="">Любой предмет этого преподавателя</option>${api.subjectOptions()}</select></label>
        <label>Цена одного занятия, ₽<input name="price_rub" type="number" min="0" step="0.01" required></label>
        <div class="wide"><button class="small-action primary">Сохранить цену</button></div>
      </form>` +
      `<section class="today-panel"><h3>Стандартные пакеты</h3>${(standards || []).map((item) => `<form class="dash-form standard-form" data-count="${item.lessons_count}"><b>${item.lessons_count} занятий</b><label>Скидка, %<input name="discount" type="number" min="0" max="99" step="0.5" value="${discountOf(item.lessons_count)}"></label><label>Показывать<select name="active"><option value="true" ${item.is_active ? 'selected' : ''}>Да</option><option value="false" ${item.is_active ? '' : 'selected'}>Нет</option></select></label><button class="small-action">Сохранить</button></form>`).join('') || api.empty('Список пакетов появится после обновления базы.')}</section>` +
      `<section class="today-panel"><h3>Пакеты преподавателей</h3>${(packages || []).map((item) => `<form class="dash-form package-admin-form" data-id="${api.esc(item.id)}"><label>Название<input name="title" value="${api.esc(item.title)}"></label><label>Занятий<input name="lessons_count" type="number" min="1" max="200" value="${item.lessons_count}"></label><label>Статус<select name="is_active"><option value="true" ${item.is_active ? 'selected' : ''}>Показан</option><option value="false" ${item.is_active ? '' : 'selected'}>Скрыт</option></select></label><p>${api.esc(api.personName(item.teacher_id, 'Преподаватель'))}</p><button class="small-action">Сохранить пакет</button></form>`).join('') || '<p>Своих пакетов пока нет.</p>'}</section>` +
      `<form id="extraDiscountForm" class="dash-form"><label>Скидка на другое число занятий<input name="lessons_count" type="number" min="1" max="200" placeholder="Например, 6"></label><label>Скидка, %<input name="discount_percent" type="number" min="0" max="99" step="0.5" value="0"></label><button class="small-action">Запомнить скидку</button></form>`;
    document.querySelector('#adminPriceForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const teacherId = data.get('teacher_id');
      const subjectId = data.get('subject_id') || null;
      if (!teacherId) { api.notify('Выберите преподавателя.', true); return; }
      let query = api.db.from('teacher_prices').select('id').eq('teacher_id', teacherId);
      query = subjectId ? query.eq('subject_id', subjectId) : query.is('subject_id', null);
      const existing = await query.maybeSingle();
      const payload = { teacher_id: teacherId, subject_id: subjectId, price_rub: Number(data.get('price_rub')), is_active: true };
      const result = existing.data?.id
        ? await api.db.from('teacher_prices').update(payload).eq('id', existing.data.id)
        : await api.db.from('teacher_prices').insert(payload);
      if (result.error) api.notify(result.error.message, true);
      else { api.notify('Цена сохранена. Прошлая цена останется в истории.'); renderPackages(api, root); }
    });
    root.querySelectorAll('.standard-form').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const count = Number(form.dataset.count);
      const active = await api.db.from('ng_standard_packages').update({ is_active: data.get('active') === 'true', updated_at: new Date().toISOString() }).eq('lessons_count', count);
      const discount = await api.db.from('ng_package_discounts').upsert({ lessons_count: count, discount_percent: Number(data.get('discount') || 0), updated_at: new Date().toISOString() }, { onConflict: 'lessons_count' });
      if (active.error || discount.error) api.notify((active.error || discount.error).message, true);
      else api.notify('Пакет обновлён.');
    }));
    root.querySelectorAll('.package-admin-form').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const { error } = await api.db.from('teacher_packages').update({
        title: String(data.get('title') || '').trim(),
        lessons_count: Number(data.get('lessons_count')),
        is_active: data.get('is_active') === 'true',
        updated_by: api.user.id,
      }).eq('id', form.dataset.id);
      if (error) api.notify(error.message, true); else api.notify('Пакет обновлён.');
    }));
    document.querySelector('#extraDiscountForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const { error } = await api.db.from('ng_package_discounts').upsert({ lessons_count: Number(data.get('lessons_count')), discount_percent: Number(data.get('discount_percent') || 0) }, { onConflict: 'lessons_count' });
      if (error) api.notify(error.message, true); else api.notify('Скидка сохранена.');
    });
  }

  async function renderNotifications(api, root) {
    const rows = await quiet(() => api.db.from('ng_notifications').select('*').order('created_at', { ascending: false }).limit(50), null);
    root.innerHTML = api.heading('Уведомления', 'Новые задания, проверки, оценки, расписание, скорые уроки, окончание пакета и сообщения.') +
      (rows === null
        ? api.empty('Уведомления появятся после обновления базы. Остальной кабинет можно пользоваться.')
        : (rows.map((row) => `<article class="package-card"><b>${api.esc(row.title)}</b><p>${api.esc(row.body || '')} · ${api.esc(api.fmtDate(row.created_at))}</p>${row.is_read ? '' : `<button type="button" class="small-action" data-read="${api.esc(row.id)}">Отметить прочитанным</button>`}</article>`).join('') || api.empty('Пока ничего нет.')));
    root.querySelectorAll('[data-read]').forEach((button) => button.addEventListener('click', async () => {
      const { error } = await api.db.from('ng_notifications').update({ is_read: true }).eq('id', button.dataset.read);
      if (error) api.notify(error.message, true); else renderNotifications(api, root);
    }));
  }

  async function renderPayments(api, root) {
    const board = await quiet(() => api.db.rpc('ng_public_price_board'), null);
    const targeted = await quiet(() => api.db.from('teacher_packages').select('*').eq('is_active', true), []) || [];
    const children = api.isParent()
      ? (await quiet(() => api.db.from('family_children').select('id,full_name,status,linked_student_id').eq('status', 'confirmed'), []) || [])
      : [];
    const teachers = board?.teachers || [];
    const standards = (board?.standards || []).filter((item) => item.active !== false);
    const offers = [...targeted];
    root.innerHTML = api.heading('Оплата занятий', 'Сначала видно, что покупается и за какую сумму. Кнопка оплаты выключена, пока идут технические работы.') +
      `<div class="finance-preview-banner finance-maintenance-banner" role="status"><span aria-hidden="true">🛠</span><div><b>Технические работы</b><small>Посмотреть состав заказа можно. Деньги не списываются, кнопка не работает.</small></div></div>` +
      legal() +
      (!teachers.length
        ? api.empty('Цены преподавателей ещё не опубликованы. Администратор указывает их в разделе «Цены и пакеты». Пока здесь нет числовой суммы, чтобы не показывать выдуманную цену.')
        : `<form id="checkoutForm" class="dash-form">
            ${api.isParent() ? `<label>Для кого оплачиваем<select name="child_id" required><option value="">Выберите ребёнка</option>${children.map((child) => `<option value="${api.esc(child.id)}">${api.esc(child.full_name)}</option>`).join('')}</select></label>` : ''}
            <label>Преподаватель<select name="teacher_id" required><option value="">Выберите преподавателя</option>${teachers.map((teacher) => `<option value="${api.esc(teacher.id)}">${api.esc(teacher.name)}</option>`).join('')}</select></label>
            <label>Предмет<select name="subject_id"><option value="">Сначала выберите преподавателя</option></select></label>
            <div class="wide" id="packageChoices"></div>
            <label class="consent-row"><input type="checkbox" name="offer_accepted"> <span>Я принимаю <a href="/offer.html" target="_blank" rel="noopener">договор-оферту</a> и соглашаюсь с <a href="/privacy.html" target="_blank" rel="noopener">обработкой персональных данных</a>. Сумма ниже фиксируется для этого заказа.</span></label>
            <div class="wide"><button class="small-action" id="payButton" type="button" disabled>Технические работы</button></div>
          </form>
          <section class="checkout-summary" id="checkoutSummary"><p>Выберите преподавателя и пакет.</p></section>`);
    const form = document.querySelector('#checkoutForm');
    if (!form) return;
    const teacherSelect = form.querySelector('[name="teacher_id"]');
    const subjectSelect = form.querySelector('[name="subject_id"]');
    const choiceBox = document.querySelector('#packageChoices');
    const summary = document.querySelector('#checkoutSummary');
    const redraw = () => {
      const teacher = teachers.find((item) => item.id === teacherSelect.value);
      const rates = teacher?.rates || [];
      subjectSelect.innerHTML = `<option value="">${rates.some((rate) => !rate.subject_id) ? 'По общей цене преподавателя' : 'Выберите предмет'}</option>` +
        rates.filter((rate) => rate.subject_id).map((rate) => `<option value="${api.esc(rate.subject_id)}">${api.esc(rate.subject)} — ${money(rate.price)} за занятие</option>`).join('');
      const subjectId = subjectSelect.value || null;
      const childId = form.querySelector('[name="child_id"]')?.value || null;
      const visibleOffers = offers.filter((item) => item.teacher_id === teacher?.id && (!item.subject_id || item.subject_id === subjectId) && (!item.child_id || item.child_id === childId) && (!item.student_id || item.student_id === api.user.id || api.isParent()));
      const choices = [
        ...standards.map((item) => ({ id: '', lessons: item.lessons, title: item.title || `${item.lessons} занятий` })),
        ...visibleOffers.map((item) => ({ id: item.id, lessons: item.lessons_count, title: item.title })),
      ];
      choiceBox.innerHTML = choices.length ? choices.map((item, index) => `<label class="package-card"><input type="radio" name="choice" value="${index}" ${index === 0 ? 'checked' : ''} data-package="${api.esc(item.id)}" data-lessons="${item.lessons}"> <span><b>${api.esc(item.title)}</b><small> ${item.lessons} занятий</small></span></label>`).join('') : '<p>Нет доступных пакетов.</p>';
      const selected = choiceBox.querySelector('input:checked');
      const rate = rateFor(rates, subjectId);
      const base = subjectBasePrice(subjectSelect.selectedOptions[0]?.textContent || '');
      const unit = rate ? Number(rate.price) : base;
      if (!teacher || !selected || unit == null) {
        summary.innerHTML = '<p>Для этого выбора цена ещё не задана.</p>';
        return;
      }
      const lessons = Number(selected.dataset.lessons);
      const discount = Number(board?.discounts?.[String(lessons)] || board?.discounts?.[lessons] || 0);
      const amount = localAmount(unit, lessons, discount);
      summary.innerHTML = `<p>Вы покупаете: ${api.esc(selected.parentElement.textContent.trim())} у преподавателя ${api.esc(teacher.name)}${subjectId ? `, ${api.esc(subjectSelect.selectedOptions[0].textContent)}` : ''}.</p><p>Цена урока ${money(unit)} × ${lessons}${rate ? '' : ' · цена предмета'}${discount ? ` − скидка ${discount}%` : ''}.</p><strong>${money(amount)}</strong><p>Сервер посчитает ту же сумму из базы: своя цена преподавателя или цена предмета.</p>`;
    };
    const payButton = document.querySelector('#payButton');
    const syncPay = () => {
      if (api.PAYMENT_PREVIEW_MODE) {
        payButton.disabled = true;
        payButton.textContent = 'Технические работы';
        return;
      }
      payButton.disabled = !form.querySelector('[name="offer_accepted"]').checked;
      payButton.textContent = 'Перейти к оплате';
    };
    form.addEventListener('change', () => { redraw(); syncPay(); });
    redraw();
    syncPay();
    payButton.addEventListener('click', async () => {
      if (api.PAYMENT_PREVIEW_MODE) {
        api.notify('Оплата на технических работах. Деньги не списываются.', true);
        return;
      }
      const selected = choiceBox.querySelector('input:checked');
      const accepted = form.querySelector('[name="offer_accepted"]').checked;
      if (!accepted) { api.notify('Сначала примите оферту.', true); return; }
      const session = await api.db.auth.getSession();
      const response = await fetch('/api/robokassa/init', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${session.data.session?.access_token || ''}` },
        body: JSON.stringify({
          teacher_id: teacherSelect.value,
          subject_id: subjectSelect.value || null,
          lessons_count: Number(selected?.dataset.lessons || 0),
          package_id: selected?.dataset.package || null,
          child_id: form.querySelector('[name="child_id"]')?.value || null,
          student_id: api.isStudent() ? api.user.id : null,
          offer_accepted: true,
        }),
      });
      const payload = await response.json();
      if (!response.ok) { api.notify(payload.error || 'Оплата не началась.', true); return; }
      window.location.href = payload.payment_url;
    });
  }

  async function learnerOptions(api) {
    const students = await api.getAssignableStudents();
    const children = await quiet(() => api.db.from('family_children').select('id,full_name,status').eq('status', 'confirmed'), []) || [];
    return `<option value="">Выберите, кому</option>${students.map((person) => `<option value="s:${api.esc(person.id)}">${api.esc(person.full_name || 'Ученик')}</option>`).join('')}${children.map((child) => `<option value="c:${api.esc(child.id)}">${api.esc(child.full_name)} · ребёнок семьи</option>`).join('')}`;
  }

  function splitLearner(value) {
    const raw = String(value || '');
    if (raw.startsWith('c:')) return { child_id: raw.slice(2), student_id: null };
    if (raw.startsWith('s:')) return { student_id: raw.slice(2), child_id: null };
    return { student_id: null, child_id: null };
  }

  async function renderSchedule(api, root) {
    const lessons = await api.rows('lessons', 'starts_at');
    const children = await quiet(() => api.db.from('family_children').select('id,full_name'), []) || [];
    let form = '';
    if (api.isAdmin() || api.isTeacher()) {
      if (!api.subjects().length) await api.getSubjects();
      const teachers = api.isAdmin() ? await api.getAssignableTeachers() : [];
      form = api.foldCard('Добавить занятие', `<form id="lessonForm" class="dash-form">
        <label>Кому<select name="learner" required>${await learnerOptions(api)}</select></label>
        ${api.isAdmin() ? api.personSelect('Преподаватель', 'teacher_id', teachers, 'Выберите преподавателя') : ''}
        <label>Предмет<select name="subject_id" required>${api.subjectOptions()}</select></label>
        <label>Дата и время<input name="starts_at" type="datetime-local" required></label>
        <label>Длительность<select name="duration_minutes"><option value="60" selected>60 минут</option><option value="45">45 минут</option><option value="90">90 минут</option></select></label>
        <label>Статус<select name="status"><option value="scheduled">Запланировано</option><option value="completed">Проведено</option><option value="cancelled">Отменено</option></select></label>
        <label class="wide">Примечание<textarea name="notes" rows="2"></textarea></label>
        <div class="wide"><button class="small-action primary">Добавить занятие</button></div></form>`, true, 'Новый урок');
    }
    const rows = lessons.map((lesson) => {
      const who = lesson.child_id ? (children.find((child) => child.id === lesson.child_id)?.full_name || 'Ребёнок') : api.personName(lesson.student_id, 'Ученик');
      return `<div class="data-row"><div><b>${api.esc(api.subjectName(lesson.subject_id))}</b><small>${api.esc(api.fmtDate(lesson.starts_at))} · ${api.esc(who)} · ${api.esc(api.personName(lesson.teacher_id, 'Преподаватель'))}</small></div><span class="pill">${api.esc(api.statusNames[lesson.status] || lesson.status)}</span></div>`;
    });
    root.innerHTML = api.heading('Расписание', 'Онлайн-занятия по 60 минут, если не выбрана другая длительность.') + form + api.card('Занятия', api.tableList(rows));
    document.querySelector('#lessonForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const learner = splitLearner(data.get('learner'));
      if (!learner.student_id && !learner.child_id) { api.notify('Выберите ученика или ребёнка.', true); return; }
      const payload = {
        ...learner,
        teacher_id: api.isAdmin() ? data.get('teacher_id') : api.user.id,
        subject_id: data.get('subject_id'),
        starts_at: data.get('starts_at'),
        duration_minutes: Number(data.get('duration_minutes')),
        status: data.get('status'),
        notes: data.get('notes') || null,
      };
      const { error } = await api.db.from('lessons').insert(payload);
      if (error) api.notify(error.message, true); else { api.notify('Занятие добавлено.'); api.renderSection('schedule'); }
    });
  }

  async function renderHomework(api, root) {
    const homework = await api.rows('homework');
    const submissions = await api.rows('homework_submissions', 'submitted_at');
    const children = await quiet(() => api.db.from('family_children').select('id,full_name'), []) || [];
    let form = '';
    if (api.isTeacher() || api.isAdmin()) {
      if (!api.subjects().length) await api.getSubjects();
      const teachers = api.isAdmin() ? await api.getAssignableTeachers() : [];
      form = api.foldCard('Выдать задание', `<form id="homeworkForm" class="dash-form">
        <label>Кому<select name="learner" required>${await learnerOptions(api)}</select></label>
        ${api.isAdmin() ? api.personSelect('Преподаватель', 'teacher_id', teachers, 'Выберите преподавателя') : ''}
        <label>Предмет<select name="subject_id" required>${api.subjectOptions()}</select></label>
        <label>Название<input name="title" required></label>
        <label>Срок<input name="due_date" type="datetime-local"></label>
        <label>Файл задания<input name="attachment" type="file"></label>
        <label class="wide">Что сделать<textarea name="description" rows="3"></textarea></label>
        <div class="wide"><button class="small-action primary">Выдать задание</button></div></form>`, true);
    }
    const cards = [];
    for (const task of homework) {
      const taskSubmissions = submissions.filter((item) => item.homework_id === task.id);
      const attachment = await api.signedUrl(task.attachment_url);
      const who = task.child_id ? (children.find((child) => child.id === task.child_id)?.full_name || 'Ребёнок') : api.personName(task.student_id, 'Ученик');
      const canSubmit = (api.isStudent() && task.student_id === api.user.id) || (api.isParent() && task.child_id);
      const existing = taskSubmissions.find((item) => item.student_id === api.user.id || (api.isParent() && item.child_id === task.child_id));
      const submit = canSubmit ? `<form class="submissionForm dash-form" data-homework-id="${api.esc(task.id)}" data-submission-id="${api.esc(existing?.id || '')}" data-existing-attachment="${api.esc(existing?.attachment_url || '')}" data-child="${api.esc(task.child_id || '')}">
        <label class="wide">Ответ<textarea name="answer" rows="3">${api.esc(existing?.answer || '')}</textarea></label>
        <label class="wide">Файл<input name="attachment" type="file"></label>
        <div class="wide"><button class="small-action primary">${existing ? 'Обновить ответ' : 'Сдать работу'}</button></div></form>` : '';
      const review = (api.isTeacher() || api.isAdmin())
        ? (taskSubmissions.map((item) => `<form class="gradeForm dash-form" data-submission-id="${api.esc(item.id)}"><p>${api.esc(item.answer || 'Файл без текста')}</p><label>Оценка<input name="grade" type="number" min="0" max="100" step="0.01" value="${item.grade ?? ''}"></label><label>Комментарий<input name="feedback" value="${api.esc(item.teacher_feedback || '')}"></label><button class="small-action">Сохранить проверку</button></form>`).join('') || '<p class="form-note">Ответа пока нет.</p>')
        : '';
      const result = taskSubmissions.map((item) => `<p>Оценка: ${item.grade == null ? 'ещё не проверена' : api.esc(item.grade)}. ${api.esc(item.teacher_feedback || '')}</p>`).join('');
      cards.push(`<section class="content-card"><h3>${api.esc(task.title)}</h3><p>${api.esc(task.description || '')}</p><small>${api.esc(who)} · ${api.esc(api.subjectName(task.subject_id))} · срок ${api.esc(api.fmtDate(task.due_date))}</small>${attachment ? `<p><a href="${api.esc(attachment)}" target="_blank" rel="noopener">Файл задания</a></p>` : ''}${result}${submit}${review}</section>`);
    }
    root.innerHTML = api.heading('Задания', 'Преподаватель выдаёт. Ученик или родитель сдаёт текст или файл. Преподаватель пишет оценку и комментарий.') + form + (cards.join('') || api.empty('Заданий пока нет.'));
    document.querySelector('#homeworkForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const learner = splitLearner(data.get('learner'));
      const payload = {
        ...learner,
        teacher_id: api.isAdmin() ? data.get('teacher_id') : api.user.id,
        subject_id: data.get('subject_id'),
        title: String(data.get('title') || '').trim(),
        description: data.get('description') || null,
        due_date: data.get('due_date') || null,
      };
      const { data: created, error } = await api.db.from('homework').insert(payload).select('id').single();
      if (error) { api.notify(error.message, true); return; }
      const file = data.get('attachment');
      if (file && file.size) {
        try {
          const path = `materials/${payload.teacher_id}/${created.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
          const filePath = await api.uploadFile(file, path);
          await api.db.from('homework').update({ attachment_url: filePath }).eq('id', created.id);
        } catch (uploadError) { api.notify(`Задание создано, файл не загрузился: ${uploadError.message}`, true); return; }
      }
      api.notify('Задание выдано. Ученик и родитель увидят уведомление, когда база обновлена.');
      api.renderSection('homework');
    });
    root.querySelectorAll('.submissionForm').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const data = new FormData(form);
        let path = null;
        const file = data.get('attachment');
        if (file && file.size) path = await api.uploadFile(file, `homework/${api.user.id}/${form.dataset.homeworkId}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
        const answer = data.get('answer') || '';
        const attachment = path || form.dataset.existingAttachment || null;
        const result = api.isParent()
          ? await api.db.rpc('ng_parent_submit_homework', { p_homework_id: form.dataset.homeworkId, p_answer: answer, p_attachment_url: attachment })
          : form.dataset.submissionId
            ? await api.db.rpc('update_homework_submission', { _submission_id: form.dataset.submissionId, _answer: answer, _attachment_url: attachment })
            : await api.db.from('homework_submissions').insert({ homework_id: form.dataset.homeworkId, student_id: api.user.id, answer, attachment_url: attachment });
        if (result.error) api.notify(result.error.message, true);
        else { api.notify('Ответ отправлен.'); api.renderSection('homework'); }
      } catch (error) { api.notify(error.message, true); }
    }));
    root.querySelectorAll('.gradeForm').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const grade = data.get('grade');
      const { error } = await api.db.rpc('grade_homework_submission', {
        _submission_id: form.dataset.submissionId,
        _feedback: data.get('feedback') || null,
        _grade: grade === '' ? null : Number(grade),
      });
      if (error) api.notify(error.message, true); else { api.notify('Проверка сохранена.'); api.renderSection('homework'); }
    }));
  }

  async function renderAttendance(api, root) {
    const attendance = await api.rows('attendance');
    const lessons = await api.rows('lessons', 'starts_at');
    const children = await quiet(() => api.db.from('family_children').select('id,full_name'), []) || [];
    const form = (api.isTeacher() || api.isAdmin()) ? api.foldCard('Отметить посещение', `<form id="attendanceForm" class="dash-form">
      <label class="wide">Занятие<select name="lesson_id" required><option value="">Выберите занятие</option>${lessons.map((lesson) => `<option value="${api.esc(lesson.id)}">${api.esc(api.fmtDate(lesson.starts_at))} · ${api.esc(api.subjectName(lesson.subject_id))} · ${api.esc(lesson.child_id ? (children.find((child) => child.id === lesson.child_id)?.full_name || 'Ребёнок') : api.personName(lesson.student_id, 'Ученик'))}</option>`).join('')}</select></label>
      <label>Был на уроке?<select name="status"><option value="present">Да, был</option><option value="late">Опоздал, но был</option><option value="absent">Не был</option><option value="excused">Отсутствие по уважительной причине</option></select></label>
      <label class="consent-row"><input type="checkbox" name="conducted"> <span>Занятие проведено. Урок спишется только если ученик был или опоздал, и только с баланса этого преподавателя.</span></label>
      <label>Комментарий<input name="comment"></label>
      <div class="wide"><button class="small-action primary">Сохранить отметку</button></div></form>`, true) : '';
    root.innerHTML = api.heading('Посещаемость', 'Урок не списывается просто потому, что время прошло.') + form + api.tableList(attendance.map((item) => `<div class="data-row"><div><b>${api.esc(api.statusNames[item.status] || item.status)}</b><small>${api.esc(api.fmtDate(item.created_at))} ${api.esc(item.comment || '')}</small></div></div>`));
    document.querySelector('#attendanceForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const lesson = lessons.find((item) => item.id === data.get('lesson_id'));
      if (!lesson) { api.notify('Выберите занятие.', true); return; }
      if (data.get('conducted')) {
        const updated = await api.db.from('lessons').update({ status: 'completed' }).eq('id', lesson.id);
        if (updated.error) { api.notify(updated.error.message, true); return; }
      }
      const payload = lesson.child_id && !lesson.student_id
        ? { lesson_id: lesson.id, student_id: null, child_id: lesson.child_id, status: data.get('status'), comment: data.get('comment') || null }
        : { lesson_id: lesson.id, student_id: lesson.student_id, status: data.get('status'), comment: data.get('comment') || null };
      const { error } = await api.db.from('attendance').insert(payload);
      if (error) api.notify(error.message, true);
      else { api.notify('Отметка сохранена. Если занятие проведено и ученик был, урок спишется один раз.'); api.renderSection('attendance'); }
    });
  }

  async function afterSubscriptions(api, root) {
    const credits = await quiet(() => api.db.from('ng_lesson_credits').select('*').order('created_at', { ascending: false }).limit(40), null);
    const ledger = await quiet(() => api.db.from('ng_lesson_ledger').select('*').order('created_at', { ascending: false }).limit(30), null);
    const box = document.createElement('div');
    box.innerHTML = api.heading('Баланс по преподавателям', 'Эти занятия тратятся только на уроки с тем преподавателем, у которого они куплены.') +
      (credits === null ? api.empty('Новый баланс появится после обновления базы. Старые абонементы выше остаются на месте.') : api.tableList((credits || []).map((item) => `<div class="data-row"><div><b>${api.esc(api.personName(item.teacher_id, 'Преподаватель'))}</b><small>${api.esc(api.personName(item.student_id, item.child_id ? 'Ребёнок' : 'Ученик'))} · осталось ${api.esc(item.lessons_remaining)} из ${api.esc(item.lessons_total)}</small></div></div>`))) +
      (ledger === null ? '' : api.card('История', api.tableList((ledger || []).map((item) => `<div class="data-row"><div><b>${item.delta > 0 ? '+' : ''}${api.esc(item.delta)}</b><small>${api.esc(item.reason)} · ${api.esc(api.fmtDate(item.created_at))}</small></div></div>`)))) +
      (api.isAdmin() ? `<form id="adjustForm" class="dash-form"><label>Какой баланс поправить<select name="credit_id"><option value="">Выберите строку</option>${(credits || []).map((item) => `<option value="${api.esc(item.id)}">${api.esc(api.personName(item.teacher_id, 'Преподаватель'))}: ${item.lessons_remaining}</option>`).join('')}</select></label><label>На сколько изменить<input name="delta" type="number" required placeholder="Например, 1 или -1"></label><label class="wide">Почему<textarea name="reason" required minlength="3" placeholder="Коротко, это останется в истории"></textarea></label><button class="small-action primary">Сохранить поправку</button></form>` : '');
    root.appendChild(box);
    document.querySelector('#adjustForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const { error } = await api.db.rpc('ng_admin_adjust_lesson_credit', { p_credit_id: data.get('credit_id'), p_delta: Number(data.get('delta')), p_reason: data.get('reason') });
      if (error) api.notify(error.message, true); else { api.notify('Баланс изменён, причина записана.'); api.renderSection('subscriptions'); }
    });
  }

  async function afterManagement(api, root) {
    if (!api.isAdmin()) return;
    const teachers = api.profilesByRole(await api.getProfiles(true), 'teacher');
    const students = api.profilesByRole(await api.getProfiles(), 'student');
    const children = await quiet(() => api.db.from('family_children').select('id,full_name,status').eq('status', 'confirmed'), []) || [];
    const history = await quiet(() => api.db.from('teacher_price_history').select('*').order('created_at', { ascending: false }).limit(20), null);
    const box = document.createElement('div');
    box.innerHTML = api.card('Начислить занятия без оплаты', `<form id="grantForm" class="dash-form">
      ${api.personSelect('Преподаватель', 'teacher_id', teachers, 'Выберите преподавателя')}
      <label>Ученик с аккаунтом<select name="student_id"><option value="">Не выбран</option>${students.map((person) => `<option value="${api.esc(person.id)}">${api.esc(person.full_name)}</option>`).join('')}</select></label>
      <label>Или ребёнок семьи<select name="child_id"><option value="">Не выбран</option>${children.map((child) => `<option value="${api.esc(child.id)}">${api.esc(child.full_name)}</option>`).join('')}</select></label>
      <label>Сколько занятий<input name="lessons" type="number" min="1" max="200" value="1" required></label>
      <label class="wide">Причина<textarea name="reason" required minlength="3"></textarea></label>
      <button class="small-action primary">Начислить</button></form>`) +
      (history === null ? '' : api.card('История цен', api.tableList((history || []).map((item) => `<div class="data-row"><div><b>${api.esc(api.personName(item.teacher_id, 'Преподаватель'))}</b><small>${item.old_price_rub == null ? 'новая цена' : money(item.old_price_rub)} → ${money(item.new_price_rub)} · ${api.esc(api.fmtDate(item.created_at))}</small></div></div>`))));
    root.appendChild(box);
    document.querySelector('#grantForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const { error } = await api.db.rpc('ng_admin_grant_lessons', {
        p_teacher_id: data.get('teacher_id'),
        p_subject_id: null,
        p_student_id: data.get('student_id') || null,
        p_child_id: data.get('child_id') || null,
        p_lessons: Number(data.get('lessons')),
        p_reason: data.get('reason'),
      });
      if (error) api.notify(error.message, true); else api.notify('Занятия начислены и записаны в историю.');
    });
  }

  async function mount(api) {
    const slot = document.querySelector('#notifyBell');
    if (!slot || !api?.db) return;
      const { count, error } = await api.db.from('ng_notifications').select('id', { count: 'exact', head: true }).eq('is_read', false);
    if (error) { slot.innerHTML = ''; return; }
    slot.innerHTML = `<button type="button" class="bell-button">Уведомления${count ? ` · ${count}` : ''}</button>`;
    slot.querySelector('button').onclick = () => document.querySelector('#dashNav button[data-section="notifications"]')?.click();
  }

  window.NGPatch = {
    renderPreview,
    renderOverview,
    renderFamily,
    renderPackages,
    renderNotifications,
    renderPayments,
    renderSchedule,
    renderHomework,
    renderAttendance,
    afterSubscriptions,
    afterManagement,
    mount,
  };
})();
