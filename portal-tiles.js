(() => {
  const TREE = `<svg class="tree" width="150" height="180" viewBox="0 0 200 250" aria-hidden="true"><defs><linearGradient id="tg1" x1="0" x2="1"><stop offset="0" stop-color="#17603c"/><stop offset=".45" stop-color="#3fae6e"/><stop offset="1" stop-color="#14573a"/></linearGradient><radialGradient id="to1" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#fff3c4"/><stop offset=".4" stop-color="#e6bd55"/><stop offset="1" stop-color="#8d6416"/></radialGradient></defs><ellipse cx="100" cy="242" rx="70" ry="7" fill="#000" opacity=".18"/><rect x="88" y="212" width="24" height="28" rx="3" fill="#7a4a2a"/><path d="M100 112 L14 222 Q100 242 186 222 Z" fill="url(#tg1)"/><path d="M100 64 L28 160 Q100 178 172 160 Z" fill="#2f8a58"/><path d="M100 22 L48 106 Q100 120 152 106 Z" fill="url(#tg1)"/><circle cx="70" cy="180" r="8" fill="url(#to1)"/><circle cx="130" cy="190" r="9" fill="#c4483c"/><circle cx="100" cy="150" r="8" fill="#5b7de0"/><path d="M100 3l5 12 13 1-10 8 3 12-11-6-11 6 3-12-10-8 13-1z" fill="#f3d27a"/></svg>`;

  function snow() {
    return `<div class="tiles-snow" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="left:${(i * 37) % 100}%;width:${3 + (i % 4)}px;height:${3 + (i % 4)}px;animation-duration:${10 + (i % 6)}s;animation-delay:-${i}s;opacity:.7"></i>`).join('')}</div>`;
  }

  function bar(title, extra = '') {
    return `<header class="tiles-bar"><button type="button" class="tiles-back" data-tiles-home>← Домой</button><span class="tiles-brand">${title}</span>${extra}</header>`;
  }

  function shell(inner, stick = '') {
    return `<div class="tiles-app">${snow()}${inner}${stick ? `<div class="tiles-stick">${stick}</div>` : ''}</div>`;
  }

  function linkIn(notes) {
    const found = String(notes || '').match(/https?:\/\/[^\s)]+/);
    return found ? found[0] : '';
  }

  function canJoin(lesson) {
    if (!lesson?.starts_at) return false;
    const start = new Date(lesson.starts_at).getTime();
    const end = start + (Number(lesson.duration_minutes) || 60) * 60000;
    const now = Date.now();
    return now >= start - 15 * 60000 && now <= end + 30 * 60000;
  }

  async function joinCall(api, lesson) {
    const external = linkIn(lesson.notes);
    try {
      const session = await api.db.auth.getSession();
      const token = session.data.session?.access_token;
      const response = await fetch('/api/video/room', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ lesson_id: lesson.id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        api.notify(data.error || 'Видеосвязь скоро будет подключена', true);
        if (external) window.open(external, '_blank', 'noopener');
        return;
      }
      openDaily(data.url, data.token);
    } catch {
      api.notify('Видеосвязь скоро будет подключена', true);
      if (external) window.open(external, '_blank', 'noopener');
    }
  }

  function openDaily(url, token) {
    const layer = document.createElement('div');
    layer.className = 'call-layer';
    layer.innerHTML = `<header><b>Урок</b><button type="button" class="tiles-back" id="leaveCall">Выйти</button></header><div class="daily-slot" id="dailySlot"></div>`;
    document.body.appendChild(layer);
    const close = async () => { try { await window.__daily?.leave(); window.__daily?.destroy(); } catch { /* already closed */ } layer.remove(); };
    layer.querySelector('#leaveCall').onclick = close;
    const start = () => {
      const frame = window.DailyIframe.createFrame(layer.querySelector('#dailySlot'), {
        iframeStyle: { width: '100%', height: '100%', border: '0' },
        showLeaveButton: false,
        showFullscreenButton: true,
        lang: 'ru',
      });
      window.__daily = frame;
      frame.join({ url, token, showLocalVideo: true });
      frame.on('left-meeting', close);
    };
    if (window.DailyIframe) start();
    else {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@daily-co/daily-js@0.70.0/dist/daily-iframe.js';
      script.onload = start;
      script.onerror = () => { layer.remove(); };
      document.head.appendChild(script);
    }
  }

  async function loadBundle(api, child) {
    const [lessons, homework, submissions, credits] = await Promise.all([
      api.db.from('lessons').select('id,subject_id,teacher_id,student_id,child_id,starts_at,duration_minutes,status,notes').order('starts_at', { ascending: true }).limit(20),
      api.db.from('homework').select('id,title,description,due_date,attachment_url,student_id,child_id,subject_id').order('created_at', { ascending: false }).limit(20),
      api.db.from('homework_submissions').select('id,homework_id,grade,answer,attachment_url,student_id,child_id').limit(30),
      api.db.from('ng_lesson_credits').select('lessons_remaining,subject_id,student_id,child_id,teacher_id').limit(40),
    ]);
    const match = (row) => !child || row.child_id === child.id || (child.linked_student_id && row.student_id === child.linked_student_id);
    return {
      lessons: (lessons.data || []).filter(match),
      homework: (homework.data || []).filter(match),
      submissions: submissions.data || [],
      credits: (credits.data || []).filter(match),
      error: lessons.error || homework.error,
    };
  }

  function firstName(profile) {
    return String(profile?.full_name || '').trim().split(/\s+/)[0] || '';
  }

  function hello(api) {
    const name = api ? firstName(api.profile) : '';
    return name ? `Привет,<br>${api.esc(name)}!` : 'Привет!';
  }

  function paintHome(api, state) {
    const root = state.root;
    const role = api?.profile?.role || state.previewRole;
    document.body.classList.add('tiles-on');
    if (role === 'teacher') return paintTeacher(api, state);
    if (role === 'admin') return paintAdmin(api, state);
    const next = (state.lessons || []).find((lesson) => lesson.status === 'scheduled' && new Date(lesson.starts_at) > Date.now() - 3600000);
    const todo = (state.homework || []).filter((task) => !(state.submissions || []).some((item) => item.homework_id === task.id && item.grade != null));
    const left = (state.credits || []).reduce((sum, credit) => sum + Number(credit.lessons_remaining || 0), 0);
    const child = state.child;
    const kids = state.children || [];
    const kid = child ? `<span class="tiles-kid"><button type="button" data-open="family">${api.esc(child.full_name)}</button></span>` : '';
    const joinable = next && canJoin(next);
    root.innerHTML = `<div class="tiles-app"><div class="tiles-home">${snow()}<div><header class="tiles-bar"><img class="tiles-logo" src="assets/ng-logo.jpg" alt=""><span class="tiles-brand">NG EDUCATION</span>${kid}</header><div class="tiles-hi"><h1>${hello(api)}</h1><p class="tiles-sub">Что делаем?</p></div><div class="tiles-stage"><div class="tiles-glow"></div><div class="tiles-tree">${TREE}</div></div></div><div class="tiles-grid">
      <button type="button" class="tile t1" data-open="schedule"><span class="ib">▦</span><b>Занятия</b><span class="s">${next ? api.esc(api.fmtDate(next.starts_at)) : 'Пока нет уроков'}</span></button>
      <button type="button" class="tile t2" data-open="homework"><span class="ib">✎</span>${todo.length ? `<span class="bd">${todo.length}</span>` : ''}<b>Домашка</b><span class="s">${todo.length ? `${todo.length} нужно сдать` : 'Новых заданий нет'}</span></button>
      <button type="button" class="tile t3" data-open="balance"><span class="ib">₽</span><b>Баланс</b><span class="s">Осталось ${left}</span></button>
      <button type="button" class="tile t4" data-open="family"><span class="ib">☺</span><b>Семья</b><span class="s">${kids.length ? kids.map((item) => api.esc(item.full_name.split(' ')[0])).join(' · ') : 'Добавить ребёнка'}</span></button>
    </div></div><div class="tiles-join"><button type="button" class="${joinable ? 'gold' : 'off'}" data-join="${next ? api.esc(next.id) : ''}" ${joinable ? '' : 'disabled'}><span>Войти на урок</span><small>${next ? `${api.esc(api.subjectName(next.subject_id))} · ${api.esc(api.fmtDate(next.starts_at))}` : 'Когда появится занятие, кнопка откроется за 15 минут'}</small></button></div></div>`;
    bind(api, state);
  }

  function paintSchedule(api, state) {
    const upcoming = (state.lessons || []).filter((lesson) => new Date(lesson.starts_at) > Date.now() - 3600000);
    const next = upcoming[0];
    const rest = upcoming.slice(1, 4);
    const joinable = next && canJoin(next);
    state.root.innerHTML = shell(`${bar('Занятия')}<h2 class="tiles-title">Занятия</h2><div class="tiles-sheet">${next ? `<div class="nextc"><div class="lbl">Следующее занятие</div><div class="big">${new Date(next.starts_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</div><p>${api.esc(api.fmtDate(next.starts_at))} · ${api.esc(api.subjectName(next.subject_id))}</p><p>${api.esc(api.personName(next.teacher_id, 'Преподаватель'))}</p></div>` : '<div class="bcard"><b>Уроков пока нет</b><p>Когда школа поставит занятие, оно появится здесь.</p></div>'}${rest.map((lesson) => `<div class="later"><div><b>${api.esc(api.subjectName(lesson.subject_id))} · ${new Date(lesson.starts_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</b><small>${api.esc(api.fmtDate(lesson.starts_at))}</small></div></div>`).join('')}</div>`, `<button type="button" class="tiles-cta ${joinable ? 'gold' : 'off'}" data-join="${next ? api.esc(next.id) : ''}" ${joinable ? '' : 'disabled'}>Войти на урок<small>${joinable ? 'Откроется видеосвязь' : 'Кнопка включается за 15 минут до урока'}</small></button>`);
    bind(api, state);
  }

  function paintHomework(api, state) {
    const todo = (state.homework || []).filter((task) => !(state.submissions || []).some((item) => item.homework_id === task.id && item.grade != null));
    const task = todo[state.hwIndex || 0];
    if (!task) {
      state.root.innerHTML = shell(`${bar('Домашка')}<h2 class="tiles-title">Домашка</h2><div class="tiles-sheet"><div class="bcard"><b>Заданий нет</b><p>Когда преподаватель что-то задаст, здесь будут три шага: прочитать, приложить ответ и сдать.</p></div></div>`);
      bind(api, state);
      return;
    }
    state.root.innerHTML = shell(`${bar('Домашка')}<h2 class="tiles-title">Домашка</h2><div class="tiles-sheet"><p class="lbl">${api.esc(api.subjectName(task.subject_id))} · ${state.hwIndex + 1} из ${todo.length}</p><div class="bcard"><p class="lbl">1. Прочитайте</p><h3>${api.esc(task.title)}</h3><p>${api.esc(task.description || 'Без описания')}</p><p class="lbl">2. Ответ</p><textarea class="field" id="hwAnswer" rows="3" placeholder="Коротко, что сделали"></textarea><label class="tiles-back" style="color:#17352a">Фото или файл<input id="hwFile" type="file" accept="image/*,.pdf" hidden></label><p class="lbl">3. Сдайте</p><p>Учитель получит работу и проверит её.</p></div></div>`, `<button type="button" class="tiles-cta green" id="hwSend">Сдать учителю</button>`);
    bind(api, state);
    state.root.querySelector('#hwSend').onclick = async () => {
      const answer = state.root.querySelector('#hwAnswer').value;
      const file = state.root.querySelector('#hwFile').files[0];
      let path = null;
      try {
        if (file) path = await api.uploadFile(file, `homework/${api.user.id}/${task.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
        const result = api.isParent()
          ? await api.db.rpc('ng_parent_submit_homework', { p_homework_id: task.id, p_answer: answer, p_attachment_url: path })
          : await api.db.from('homework_submissions').insert({ homework_id: task.id, student_id: api.user.id, answer, attachment_url: path });
        if (result.error) api.notify(result.error.message, true);
        else { api.notify('Работа отправлена.'); state.screen = 'home'; await refresh(api, state); }
      } catch (error) { api.notify(error.message, true); }
    };
  }

  function paintBalance(api, state) {
    const left = (state.credits || []).reduce((sum, credit) => sum + Number(credit.lessons_remaining || 0), 0);
    state.root.innerHTML = shell(`${bar('Баланс')}<h2 class="tiles-title">Баланс</h2><div class="tiles-sheet"><div style="text-align:center"><div class="nextc"><div class="big">${left}</div><p>занятий осталось</p></div></div><p class="lbl">Купить занятия</p><div class="bcard"><p>Математика — 2 000 ₽ · Русский язык — 2 500 ₽ · Английский — 2 000 ₽</p><p>10 занятий математики = 20 000 ₽. Оплата пока выключена.</p></div></div>`, `<button type="button" class="tiles-cta off" disabled>Технические работы</button>`);
    bind(api, state);
  }

  function paintFamily(api, state) {
    if (!api.isParent()) {
      state.root.innerHTML = shell(`${bar('Семья')}<h2 class="tiles-title">Семья</h2><div class="tiles-sheet"><div class="bcard"><b>Это кабинет ученика</b><p>Детей добавляет родитель: имя, и школа подтверждает. Свой вход ребёнку не нужен.</p></div></div>`);
      bind(api, state);
      return;
    }
    const kids = state.children || [];
    state.root.innerHTML = shell(`${bar('Семья')}<h2 class="tiles-title">Семья</h2><div class="tiles-sheet"><div class="kids">${kids.map((child) => `<button type="button" class="kc ${state.child && state.child.id === child.id ? 'on' : ''}" data-child="${api.esc(child.id)}">${api.esc(child.full_name.split(' ')[0])}<small style="display:block;color:#7d8a82">${child.status === 'confirmed' ? 'можно смотреть' : 'ждёт школу'}</small></button>`).join('')}<div class="kc">+</div></div><div class="bcard" style="margin-top:12px"><h3>Добавить ребёнка</h3><p>Своя почта ребёнку не нужна. Школа подтвердит имя.</p><form id="addKid"><input class="field" name="full_name" required placeholder="Имя и фамилия" aria-label="Имя ребёнка"><button class="tiles-cta green" type="submit">Добавить</button></form></div></div>`);
    bind(api, state);
    state.root.querySelector('#addKid')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = new FormData(event.currentTarget).get('full_name');
      const { error } = await api.db.rpc('ng_add_family_child', { p_full_name: String(name || '').trim() });
      if (error) api.notify(error.message, true);
      else { api.notify('Имя отправлено. Школа подтвердит.'); await refresh(api, state); }
    });
  }

  async function paintTeacher(api, state) {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(); end.setHours(23, 59, 59, 999);
    const result = api ? await api.db.from('lessons').select('id,subject_id,student_id,child_id,starts_at,duration_minutes,status,notes').gte('starts_at', start.toISOString()).lte('starts_at', end.toISOString()).order('starts_at', { ascending: true }).limit(12) : { data: [] };
    const lessons = (result.data || []).filter((lesson) => lesson.status !== 'cancelled');
    const index = Math.min(state.teacherIndex || 0, Math.max(lessons.length - 1, 0));
    const lesson = lessons[index];
    if (!lesson) {
      state.root.innerHTML = shell(`${bar('Сегодня', '')}<h2 class="tiles-title">Уроки</h2><div class="tiles-sheet"><div class="bcard"><b>Сегодня уроков нет</b><p>Когда появится занятие, здесь будут кнопки «Проведено» и «Не пришёл».</p></div></div>`);
      bind(api, state);
      return;
    }
    state.root.innerHTML = shell(`${bar(`Урок ${index + 1} из ${lessons.length}`)}<h2 class="tiles-title">${api.esc(api.personName(lesson.student_id, 'Ученик'))}</h2><div class="tiles-sheet"><div class="bcard"><p class="lbl">${api.esc(api.fmtDate(lesson.starts_at))}</p><h3>${api.esc(api.subjectName(lesson.subject_id))}</h3><label class="lbl">Домашка<input class="field" id="hwTitle" placeholder="Например, задачи 1–6"></label></div></div>`, `<button type="button" class="tiles-cta green" data-mark="present">Проведено</button><button type="button" class="tiles-cta" data-mark="absent" style="margin-top:8px;background:#fff;color:#a62a20">Не пришёл</button><button type="button" class="tiles-cta gold" id="giveHw" style="margin-top:8px">Выдать домашку</button>`);
    bind(api, state);
    const mark = async (status) => {
      const updated = await api.db.from('lessons').update({ status: 'completed' }).eq('id', lesson.id);
      if (updated.error) { api.notify(updated.error.message, true); return; }
      const payload = lesson.child_id && !lesson.student_id
        ? { lesson_id: lesson.id, student_id: null, child_id: lesson.child_id, status }
        : { lesson_id: lesson.id, student_id: lesson.student_id, status };
      const saved = await api.db.from('attendance').insert(payload);
      if (saved.error) api.notify(saved.error.message, true);
      else api.notify(status === 'present' ? 'Отметили: был.' : 'Отметили: не пришёл.');
      state.teacherIndex = index + 1;
      paintTeacher(api, state);
    };
    state.root.querySelector('[data-mark="present"]').onclick = () => mark('present');
    state.root.querySelector('[data-mark="absent"]').onclick = () => mark('absent');
    state.root.querySelector('#giveHw').onclick = async () => {
      const title = state.root.querySelector('#hwTitle').value.trim();
      if (!title) { api.notify('Напишите, что задать.', true); return; }
      const { error } = await api.db.from('homework').insert({
        title,
        student_id: lesson.student_id,
        child_id: lesson.child_id,
        teacher_id: api.user.id,
        subject_id: lesson.subject_id,
      });
      if (error) api.notify(error.message, true);
      else api.notify('Задание выдано.');
    };
  }

  function paintAdmin(api, state) {
    const name = firstName(api?.profile);
    state.root.innerHTML = `<div class="tiles-app"><div class="tiles-home">${snow()}<div><header class="tiles-bar"><img class="tiles-logo" src="assets/ng-logo.jpg" alt=""><span class="tiles-brand">NG EDUCATION</span></header><div class="tiles-hi"><h1>${name ? `Здравствуйте,<br>${api.esc(name)}` : 'Здравствуйте'}</h1><p class="tiles-sub">Дела школы</p></div></div><div class="tiles-grid">
      <button type="button" class="tile t1" data-go="applications"><span class="ib">▣</span><b>Заявки</b><span class="s">Кто хочет заниматься</span></button>
      <button type="button" class="tile t2" data-go="management"><span class="ib">☺</span><b>Люди</b><span class="s">Роли без кодов</span></button>
      <button type="button" class="tile t4" data-go="packages"><span class="ib">★</span><b>Цены</b><span class="s">Предмет и преподаватель</span></button>
      <button type="button" class="tile t3" data-go="subscriptions"><span class="ib">₽</span><b>Балансы</b><span class="s">Начислить или поправить</span></button>
      <div class="tile t5" id="videoTile"><span class="ib">▶</span><b>Видеосвязь</b><span class="s" id="videoUse">примерно, по истории звонков</span></div>
    </div></div><div class="tiles-join"><button type="button" class="gold" data-open="more">Ещё</button></div></div>`;
    bind(api, state);
    fillVideo(api);
  }

  async function fillVideo(api) {
    const line = document.querySelector('#videoUse');
    const tile = document.querySelector('#videoTile');
    if (!line || !api?.db?.auth) return;
    try {
      const session = await api.db.auth.getSession();
      const token = session.data.session?.access_token || '';
      const response = await fetch('/api/video/usage', { headers: { authorization: `Bearer ${token}` } });
      const data = await response.json().catch(() => ({}));
      if (data.connected === false) { line.textContent = 'не подключено'; return; }
      if (!response.ok) { line.textContent = data.error || 'не удалось посчитать'; return; }
      const used = Number(data.used) || 0;
      const free = Number(data.free) || 10000;
      const remaining = Number(data.remaining);
      const left = Number.isFinite(remaining) ? remaining : Math.max(0, free - used);
      const hours = Math.round(left / 120);
      line.textContent = `использовано ${used.toLocaleString('ru-RU')} из ${free.toLocaleString('ru-RU')} мин · осталось ${left.toLocaleString('ru-RU')} · ≈ ${hours.toLocaleString('ru-RU')} ч уроков один на один · примерно, по истории звонков`;
      if (left < 1000) tile?.classList.add('warn');
    } catch {
      line.textContent = 'не подключено';
    }
  }

  function paintMore(api, state) {
    const items = [['grades', 'Оценки'], ['attendance', 'Посещаемость'], ['messages', 'Сообщения'], ['notifications', 'Уведомления'], ['tests', 'Тесты'], ['profile', 'Профиль'], ['payments', 'Оплата · технические работы'], ['schedule', 'Полное расписание']];
    state.root.innerHTML = shell(`${bar('Ещё')}<h2 class="tiles-title">Ещё</h2><div class="tiles-sheet"><div class="more-list">${items.map(([id, label]) => `<button type="button" data-go="${id}">${label}</button>`).join('')}</div></div>`);
    bind(api, state);
  }

  function paintPreview(role) {
    const dash = document.querySelector('#dashboardView');
    const auth = document.querySelector('#authView');
    if (!dash) return false;
    if (auth) auth.hidden = true;
    dash.hidden = false;
    document.body.classList.add('tiles-on');
    const root = document.querySelector('#dashboardContent');
    const screen = new URLSearchParams(location.search).get('screen') || 'home';
    const fake = {
      root,
      previewRole: role,
      lessons: [],
      homework: [],
      submissions: [],
      credits: [],
      children: [],
      child: null,
      screen,
      hwIndex: 0,
    };
    const api = {
      profile: { role, full_name: '' },
      esc: (value) => String(value ?? ''),
      fmtDate: () => '',
      subjectName: () => 'Предмет',
      personName: () => 'Преподаватель',
      notify: () => {},
      isParent: () => role === 'parent',
      isTeacher: () => role === 'teacher',
      isAdmin: () => role === 'admin',
    };
    if (role === 'teacher') paintTeacher(null, { ...fake, root });
    else if (screen === 'schedule') paintSchedule(api, fake);
    else if (screen === 'homework') paintHomework(api, fake);
    else if (screen === 'balance') paintBalance(api, fake);
    else if (screen === 'family') paintFamily(api, fake);
    else if (role === 'admin') paintAdmin(api, fake);
    else paintHome(api, fake);
    return true;
  }

  function bind(api, state) {
    state.root.querySelectorAll('[data-tiles-home]').forEach((button) => button.addEventListener('click', () => { state.screen = 'home'; show(api, state); }));
    state.root.querySelectorAll('[data-open]').forEach((button) => button.addEventListener('click', () => { state.screen = button.dataset.open; show(api, state); }));
    state.root.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', () => api.renderSection?.(button.dataset.go)));
    state.root.querySelectorAll('[data-child]').forEach((button) => button.addEventListener('click', () => {
      state.child = (state.children || []).find((child) => child.id === button.dataset.child) || null;
      sessionStorage.setItem('ng-active-child', state.child?.id || '');
      show(api, state);
    }));
    state.root.querySelectorAll('[data-join]').forEach((button) => button.addEventListener('click', () => {
      const lesson = (state.lessons || []).find((item) => item.id === button.dataset.join);
      if (lesson) joinCall(api, lesson);
    }));
  }

  function show(api, state) {
    if (state.screen === 'schedule') paintSchedule(api, state);
    else if (state.screen === 'homework') paintHomework(api, state);
    else if (state.screen === 'balance') paintBalance(api, state);
    else if (state.screen === 'family') paintFamily(api, state);
    else if (state.screen === 'more') paintMore(api, state);
    else if (api.isTeacher()) paintTeacher(api, state);
    else if (api.isAdmin()) paintAdmin(api, state);
    else paintHome(api, state);
  }

  async function refresh(api, state) {
    const kids = api.isParent() ? ((await api.db.from('family_children').select('id,full_name,status,linked_student_id,parent_id').order('full_name')).data || []).filter((child) => child.parent_id === api.user.id) : [];
    state.children = kids;
    state.child = kids.find((child) => child.id === sessionStorage.getItem('ng-active-child')) || kids.find((child) => child.status === 'confirmed') || kids[0] || null;
    const bundle = await loadBundle(api, state.child);
    Object.assign(state, bundle);
    show(api, state);
  }

  async function open(api, root) {
    document.body.classList.add('tiles-on');
    root.innerHTML = '<div class="tiles-app"><div class="skel" style="margin:24px"></div><div class="tiles-grid"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div></div>';
    const state = { root, screen: 'home', hwIndex: 0, teacherIndex: 0 };
    if (api.isTeacher()) { await paintTeacher(api, state); return; }
    if (api.isAdmin()) { paintAdmin(api, state); return; }
    await refresh(api, state);
  }

  window.NGTiles = {
    open,
    preview: paintPreview,
    backbar: () => '<p><button type="button" class="tiles-back" style="color:#17352a" onclick="document.querySelector(\'#dashNav button[data-section=overview]\')?.click()">← Домой</button></p>',
  };
})();
