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
      openDaily(data.url, data.token, lesson, api);
    } catch {
      api.notify('Видеосвязь скоро будет подключена', true);
      if (external) window.open(external, '_blank', 'noopener');
    }
  }

  function loadDaily(done) {
    if (window.DailyIframe) { done(); return; }
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@daily-co/daily-js@0.70.0/dist/daily-iframe.js';
    script.onload = done;
    script.onerror = () => done(new Error('no-daily'));
    document.head.appendChild(script);
  }

  function openDaily(url, token, lesson, api) {
    const title = lesson && api ? `${api.subjectName(lesson.subject_id)}` : 'Урок';
    const who = lesson && api ? api.personName(lesson.teacher_id, 'Преподаватель') : '';
    const layer = document.createElement('div');
    layer.className = 'call-layer v1call';
    layer.innerHTML = `<header class="tiles-bar"><span class="live" style="color:#ffb4ac;font-weight:800">Идёт урок</span><span class="tiles-brand" style="letter-spacing:normal">${api ? api.esc(title) : 'Урок'}</span></header>
      <div class="stage"><video id="remoteVideo" autoplay playsinline hidden></video><div class="face" id="remoteFace">${api ? api.esc((who || 'У').slice(0, 2).toUpperCase()) : 'У'}</div><div class="pip"><video id="localVideo" autoplay playsinline muted hidden></video><div class="face" id="localFace">Вы</div></div><p id="callCaption" style="position:relative;z-index:2;margin:0;font-weight:800">${api ? api.esc(who) : ''}</p></div>
      <div class="ctrls">
        <div><button type="button" class="cbtn on" id="micBtn" aria-label="Микрофон">М</button><span class="cap">Микрофон</span></div>
        <div><button type="button" class="cbtn on" id="camBtn" aria-label="Камера">К</button><span class="cap">Камера</span></div>
        <div><button type="button" class="cbtn" id="shareBtn" aria-label="Экран">Э</button><span class="cap">Экран</span></div>
        <div><button type="button" class="cbtn hang" id="leaveCall" aria-label="Выйти">×</button><span class="cap">Выйти</span></div>
      </div>`;
    document.body.appendChild(layer);
    let call = null;
    let audioOn = true;
    let videoOn = true;
    let sharing = false;
    const close = async () => {
      try { await call?.leave(); call?.destroy(); } catch { /* already closed */ }
      layer.remove();
    };
    layer.querySelector('#leaveCall').onclick = close;
    const attach = (track, local) => {
      const video = layer.querySelector(local ? '#localVideo' : '#remoteVideo');
      const face = layer.querySelector(local ? '#localFace' : '#remoteFace');
      if (track.kind === 'audio' && !local) {
        const audio = document.createElement('audio');
        audio.autoplay = true;
        audio.srcObject = new MediaStream([track]);
        layer.appendChild(audio);
        return;
      }
      if (track.kind !== 'video') return;
      video.srcObject = new MediaStream([track]);
      video.hidden = false;
      face.hidden = true;
    };
    const start = () => {
      if (!window.DailyIframe?.createCallObject) { layer.remove(); return; }
      call = window.DailyIframe.createCallObject();
      window.__daily = call;
      call.on('track-started', (event) => { if (event.track) attach(event.track, event.participant?.local); });
      call.on('left-meeting', close);
      call.join({ url, token });
      layer.querySelector('#micBtn').onclick = () => { audioOn = !audioOn; call.setLocalAudio(audioOn); layer.querySelector('#micBtn').classList.toggle('on', audioOn); };
      layer.querySelector('#camBtn').onclick = () => { videoOn = !videoOn; call.setLocalVideo(videoOn); layer.querySelector('#camBtn').classList.toggle('on', videoOn); };
      layer.querySelector('#shareBtn').onclick = async () => {
        sharing = !sharing;
        try {
          if (sharing) await call.startScreenShare();
          else await call.stopScreenShare();
        } catch { sharing = false; }
        layer.querySelector('#shareBtn').classList.toggle('on', sharing);
      };
    };
    loadDaily((error) => { if (error) layer.remove(); else start(); });
  }

  async function loadBundle(api, child) {
    const [lessons, homework, submissions, credits] = await Promise.all([
      api.db.from('lessons').select('id,subject_id,teacher_id,student_id,child_id,starts_at,duration_minutes,status,notes').order('starts_at', { ascending: true }).limit(20),
      api.db.from('homework').select('id,title,description,due_date,attachment_url,student_id,child_id,subject_id,teacher_id').order('created_at', { ascending: false }).limit(20),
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
    const familyTile = role === 'parent' ? `<button type="button" class="tile t4" data-open="family"><span class="ib">☺</span><b>Семья</b><span class="s">${kids.length ? kids.map((item) => api.esc(item.full_name.split(' ')[0])).join(' · ') : 'Добавить ребёнка'}</span></button>` : '';
    root.innerHTML = `<div class="tiles-app"><div class="tiles-home">${snow()}<div><header class="tiles-bar"><img class="tiles-logo" src="assets/ng-logo.jpg" alt=""><span class="tiles-brand">NG EDUCATION</span>${role === 'parent' ? kid : ''}</header><div class="tiles-hi"><h1>${hello(api)}</h1><p class="tiles-sub">Что делаем?</p></div><div class="tiles-stage"><div class="tiles-glow"></div><div class="tiles-tree">${TREE}</div></div></div><div class="tiles-grid">
      <button type="button" class="tile t1" data-open="schedule"><span class="ib">▦</span><b>Занятия</b><span class="s">${next ? api.esc(api.fmtDate(next.starts_at)) : 'Пока нет уроков'}</span></button>
      <button type="button" class="tile t2" data-open="homework"><span class="ib">✎</span>${todo.length ? `<span class="bd">${todo.length}</span>` : ''}<b>Домашка</b><span class="s">${todo.length ? `${todo.length} нужно сдать` : 'Новых заданий нет'}</span></button>
      <button type="button" class="tile t3" data-open="balance"><span class="ib">₽</span><b>Баланс</b><span class="s">Осталось ${left}</span></button>
      ${familyTile}
    </div></div><div class="tiles-join"><button type="button" class="${joinable ? 'gold' : 'off'}" data-join="${next ? api.esc(next.id) : ''}" ${joinable ? '' : 'disabled'}><span>Войти на урок</span><small>${next ? `${api.esc(api.subjectName(next.subject_id))} · ${api.esc(api.fmtDate(next.starts_at))}` : 'Когда появится занятие, кнопка откроется за 15 минут'}</small></button></div></div>`;
    bind(api, state);
  }

  function dayBits(iso) {
    const date = new Date(iso);
    return {
      wd: ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'][date.getDay()],
      n: date.getDate(),
      time: date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
    };
  }

  function paintSchedule(api, state) {
    const upcoming = (state.lessons || []).filter((lesson) => new Date(lesson.starts_at) > Date.now() - 3600000);
    const next = upcoming[0];
    const rest = upcoming.slice(1, 6);
    const joinable = next && canJoin(next);
    const mins = next ? Math.max(0, Math.round((new Date(next.starts_at) - Date.now()) / 60000)) : 0;
    const hero = next ? `<div class="v1-hero"><div class="v1-chip">${api.esc(api.subjectName(next.subject_id))} · сегодня</div><div class="v1-row" style="align-items:flex-end;margin-top:12px"><div><div class="big">${dayBits(next.starts_at).time}</div><div class="sub">${api.esc(api.fmtDate(next.starts_at))} · ${next.duration_minutes || 60} мин</div></div><div style="margin-left:auto;text-align:right;background:rgba(255,255,255,.12);border-radius:18px;padding:10px 14px"><div style="font:700 28px Gelasio,Georgia,serif">${mins}</div><div class="sub">минут</div></div></div><div class="v1-row" style="margin-top:16px;background:rgba(255,255,255,.1);border-radius:18px;padding:12px"><span class="v1-av t" style="margin:0">${api.esc(initials(api.personName(next.teacher_id, 'П')))}</span><div><b>${api.esc(api.personName(next.teacher_id, 'Преподаватель'))}</b><div class="sub">${api.esc(next.notes || 'Тема появится в заметке к уроку')}</div></div></div></div>` : '<div class="v1-soft"><b>Уроков пока нет</b><p class="v1-hint">Когда школа поставит занятие, здесь будут время и преподаватель.</p></div>';
    const later = rest.length ? `<p class="lbl">Потом на этой неделе</p><div class="v1-soft" style="padding:0">${rest.map((lesson) => { const bit = dayBits(lesson.starts_at); return `<div class="v1-row" style="padding:16px;border-bottom:1px solid #e4dcc8"><div style="text-align:center;min-width:48px"><div style="font-size:12px;font-weight:800">${bit.wd}</div><div style="font:700 26px Gelasio,Georgia,serif">${bit.n}</div></div><div style="flex:1"><b>${api.esc(api.subjectName(lesson.subject_id))} · ${bit.time}</b><div class="v1-hint">${api.esc(api.personName(lesson.teacher_id, 'Преподаватель'))}</div></div></div>`; }).join('')}</div>` : '';
    state.root.innerHTML = shell(`${bar('Занятия')}<h2 class="tiles-title">Занятия</h2><div class="tiles-sheet">${hero}${later}</div>`, `<button type="button" class="tiles-cta ${joinable ? 'gold' : 'off'}" data-join="${next ? api.esc(next.id) : ''}" ${joinable ? '' : 'disabled'}>Войти на урок<small>${joinable ? 'Откроется видеосвязь' : 'Кнопка включается за 15 минут до урока'}</small></button>`);
    bind(api, state);
  }

  function initials(name) {
    return String(name || 'NG').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'NG';
  }

  function paintHomework(api, state) {
    const todo = (state.homework || []).filter((task) => !(state.submissions || []).some((item) => item.homework_id === task.id && item.grade != null));
    const task = todo[state.hwIndex || 0];
    if (!task) {
      state.root.innerHTML = shell(`${bar('Домашка')}<h2 class="tiles-title">Домашка</h2><div class="tiles-sheet"><div class="v1-soft"><b>Заданий нет</b><p class="v1-hint">Когда преподаватель что-то задаст, здесь будут три шага: прочитать, приложить ответ и сдать.</p></div></div>`);
      bind(api, state);
      return;
    }
    const file = task.attachment_url ? `<div class="v1-file"><div style="flex:1"><b>Файл задания</b><div class="v1-hint">Откроется из кабинета</div></div><button type="button" class="v1-chip" id="openTask">Открыть</button></div>` : `<p class="v1-hint">${api.esc(task.description || 'Текста к заданию нет.')}</p>`;
    state.root.innerHTML = shell(`${bar('Домашка')}<h2 class="tiles-title">Домашка</h2><div class="tiles-sheet"><div class="v1-soft"><span class="v1-chip">${api.esc(api.subjectName(task.subject_id))}</span><h3 style="font:700 24px Gelasio,Georgia,serif;margin:8px 0 4px">${api.esc(task.title)}</h3><div class="v1-hint">${api.esc(api.personName(task.teacher_id, 'Преподаватель'))}${task.due_date ? ` · до ${api.esc(api.fmtDate(task.due_date))}` : ''}</div></div><div class="v1-step"><span class="v1-n done">1</span><div style="flex:1"><h3>Прочитайте задание</h3>${file}</div></div><div class="v1-step"><span class="v1-n cur">2</span><div style="flex:1"><h3>Добавьте ответ</h3><div class="v1-two"><label class="v1-pill">Снять<input id="hwCam" type="file" accept="image/*" capture="environment" hidden></label><label class="v1-pill">Галерея<input id="hwFile" type="file" accept="image/*,.pdf" hidden></label></div><p class="v1-hint" id="hwName">Файл ещё не выбран</p><textarea class="field" id="hwAnswer" rows="3" placeholder="Коротко, что сделали"></textarea></div></div><div class="v1-step"><span class="v1-n">3</span><div><h3>Сдайте учителю</h3><p class="v1-hint">Учитель получит работу и проверит её.</p></div></div></div>`, `<button type="button" class="tiles-cta green" id="hwSend">Сдать учителю</button>`);
    bind(api, state);
    const showName = () => {
      const chosen = state.root.querySelector('#hwCam').files[0] || state.root.querySelector('#hwFile').files[0];
      state.root.querySelector('#hwName').textContent = chosen ? `Добавлено · ${chosen.name}` : 'Файл ещё не выбран';
    };
    state.root.querySelector('#hwCam').onchange = showName;
    state.root.querySelector('#hwFile').onchange = showName;
    state.root.querySelector('#openTask')?.addEventListener('click', async () => {
      const link = await api.signedUrl(task.attachment_url);
      if (link) window.open(link, '_blank', 'noopener');
      else api.notify('Файл не открылся.', true);
    });
    state.root.querySelector('#hwSend').onclick = async () => {
      const answer = state.root.querySelector('#hwAnswer').value;
      const file = state.root.querySelector('#hwCam').files[0] || state.root.querySelector('#hwFile').files[0];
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
    const credits = state.credits || [];
    const left = credits.reduce((sum, credit) => sum + Number(credit.lessons_remaining || 0), 0);
    const parts = {};
    credits.forEach((credit) => {
      const name = api.subjectName(credit.subject_id);
      if (!name || name === 'Предмет') return;
      parts[name] = (parts[name] || 0) + Number(credit.lessons_remaining || 0);
    });
    const split = Object.entries(parts).map(([name, count]) => `${name} ${count}`).join(' · ');
    state.root.innerHTML = shell(`${bar('Баланс')}<h2 class="tiles-title">Баланс</h2><div class="tiles-sheet"><div class="v1-hero" style="text-align:center"><div class="big">${left}</div><div style="font:700 20px Gelasio,Georgia,serif;margin-top:8px">занятий осталось</div>${split ? `<div class="sub">${api.esc(split)}</div>` : ''}</div><p class="lbl">Цены за одно занятие</p><div class="v1-soft"><div class="v1-price"><span>Математика</span><b>2 000 ₽</b></div><div class="v1-price"><span>Русский язык</span><b>2 500 ₽</b></div><div class="v1-price"><span>Английский</span><b>2 000 ₽</b></div></div><p class="v1-hint" style="text-align:center">Информацию по скидкам узнавайте в личном кабинете у администратора.</p></div>`, `<button type="button" class="tiles-cta off" disabled>Технические работы<small>Оплата пока отключена</small></button>`);
    bind(api, state);
  }

  function paintFamily(api, state) {
    if (!api.isParent()) {
      state.root.innerHTML = shell(`${bar('Семья')}<h2 class="tiles-title">Семья</h2><div class="tiles-sheet"><div class="bcard"><b>Это кабинет ученика</b><p>Детей добавляет родитель: имя, и школа подтверждает. Свой вход ребёнку не нужен.</p></div></div>`);
      bind(api, state);
      return;
    }
    const kids = state.children || [];
    state.root.innerHTML = shell(`${bar('Семья')}<h2 class="tiles-title">Семья</h2><div class="tiles-sheet"><p class="v1-hint">Нажмите на ребёнка — откроется его кабинет.</p><div class="v1-kids">${kids.map((child) => `<button type="button" class="v1-kid ${state.child && state.child.id === child.id ? 'on' : ''}" data-child="${api.esc(child.id)}"><span class="v1-av">${api.esc(initials(child.full_name))}</span>${api.esc(child.full_name.split(' ')[0])}<small>${child.status === 'confirmed' ? 'можно смотреть' : 'ждёт школу'}</small></button>`).join('')}<div class="v1-kid" style="border:2px dashed #d4cdb8;background:#faf6ec"><span class="v1-av" style="background:transparent;color:#a39b88;border:2px dashed #c5bdab">+</span>Новый<small>ребёнок</small></div></div><div class="v1-soft"><h3 style="font:700 20px Gelasio,Georgia,serif">Добавить ребёнка</h3><form id="addKid"><label class="lbl">Имя<input class="field" name="full_name" required placeholder="Имя и фамилия"></label><p class="v1-hint">Почта и пароль ребёнку не нужны. Школа подтвердит имя.</p><button class="tiles-cta green" type="submit">Добавить</button></form></div></div>`);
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
    if (!lesson || !api) {
      state.root.innerHTML = shell(`${bar('Учитель')}<h2 class="tiles-title">Уроки сегодня</h2><div class="tiles-sheet"><div class="v1-soft"><b>Сегодня уроков нет</b><p class="v1-hint">Когда появится занятие, здесь будут кнопки «Проведено» и «Не пришёл».</p></div></div>`);
      bind(api, state);
      return;
    }
    const name = api.personName(lesson.student_id, 'Ученик');
    const others = lessons.filter((item) => item.id !== lesson.id);
    state.root.innerHTML = shell(`${bar('Учитель')}<h2 class="tiles-title">Уроки сегодня</h2><div class="tiles-sheet"><div class="v1-soft"><div class="v1-row"><span class="v1-av s">${api.esc(initials(name))}</span><div style="flex:1"><div style="font:700 22px Gelasio,Georgia,serif">${api.esc(name)}</div><div class="v1-hint">${api.esc(api.subjectName(lesson.subject_id))}</div></div><div style="text-align:right"><div style="font:700 24px Gelasio,Georgia,serif">${dayBits(lesson.starts_at).time}</div><span class="v1-chip">${lesson.status === 'completed' ? 'проведено' : 'сейчас'}</span></div></div><p class="lbl">Домашка</p><input class="field" id="hwTitle" placeholder="Например, задачи 1–6"><button type="button" class="tiles-cta gold" id="giveHw" style="min-height:52px;margin-top:8px">Выдать домашку</button><div class="v1-actions"><button type="button" class="tiles-cta green" data-mark="present" style="min-height:52px">Проведено</button><button type="button" class="tiles-cta" data-mark="absent" style="min-height:52px;background:#fff;color:#a62a20">Не пришёл</button></div></div>${others.length ? `<p class="lbl">Уже сегодня</p>${others.map((item) => `<div class="v1-soft v1-row"><span class="v1-av">${api.esc(initials(api.personName(item.student_id, 'У')))}</span><div style="flex:1"><b>${api.esc(api.personName(item.student_id, 'Ученик'))} · ${dayBits(item.starts_at).time}</b><div class="v1-hint">${api.esc(api.subjectName(item.subject_id))}</div></div><span class="v1-chip">${item.status === 'completed' ? 'проведено' : 'дальше'}</span></div>`).join('')}` : ''}</div>`);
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
      <button type="button" class="tile t1" data-open="requests"><span class="ib">▣</span><b>Заявки</b><span class="s">Кто хочет заниматься</span></button>
      <button type="button" class="tile t2" data-open="people"><span class="ib">☺</span><b>Люди</b><span class="s">Роли без кодов</span></button>
      <button type="button" class="tile t4" data-open="prices"><span class="ib">★</span><b>Цены</b><span class="s">Предмет и преподаватель</span></button>
      <button type="button" class="tile t3" data-open="balances"><span class="ib">₽</span><b>Балансы</b><span class="s">Начислить или поправить</span></button>
      <button type="button" class="tile t5" id="videoTile" data-open="video-usage"><span class="ib">▶</span><b>Видеосвязь</b><span class="s" id="videoUse">примерно, по истории звонков</span></button>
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

  async function paintPeople(api, state) {
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Люди</h2><div class="tiles-sheet"><div class="skel"></div></div>`);
    if (!api.db) { state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Люди</h2><div class="tiles-sheet"><div class="v1-soft"><b>Список появится после входа</b><p class="v1-hint">Поиск по имени, роли и предмету. Коды не показываем.</p></div></div>`); bind(api, state); return; }
    const [profiles, prices, credits, kids] = await Promise.all([
      api.getProfiles(true),
      api.db.from('teacher_prices').select('teacher_id,subject_id,price_rub,is_active'),
      api.db.from('ng_lesson_credits').select('student_id,child_id,lessons_remaining'),
      api.db.from('family_children').select('id,full_name,parent_id,status'),
    ]);
    const people = profiles || [];
    const priceOf = (id) => (prices.data || []).find((row) => row.teacher_id === id && row.is_active !== false);
    const lessonsOf = (id) => (credits.data || []).filter((row) => row.student_id === id).reduce((sum, row) => sum + Number(row.lessons_remaining || 0), 0);
    const kidsOf = (id) => (kids.data || []).filter((row) => row.parent_id === id);
    const draw = (filter, query) => {
      const rows = people.filter((person) => {
        const roleOk = filter === 'all' || person.role === filter;
        const blob = `${person.full_name || ''} ${api.roleNames[person.role] || ''}`.toLowerCase();
        return roleOk && blob.includes(query);
      });
      const box = state.root.querySelector('#peopleList');
      box.innerHTML = rows.map((person) => {
        const price = person.role === 'teacher' ? priceOf(person.id) : null;
        const extra = person.role === 'student' ? `${lessonsOf(person.id)} зан.` : person.role === 'parent' ? `${kidsOf(person.id).length} дет.` : '';
        return `<article class="v1-soft v1-row"><span class="v1-av ${person.role === 'teacher' ? 't' : person.role === 'parent' ? 'p' : 's'}">${api.esc(initials(person.full_name))}</span><div style="flex:1"><b>${api.esc(person.full_name || 'Без имени')}</b><div class="v1-hint">${api.esc(api.roleNames[person.role] || person.role)}${price ? ` · ${api.esc(api.subjectName(price.subject_id))}` : ''}</div></div>${price ? `<b>${Number(price.price_rub).toLocaleString('ru-RU')} ₽</b>` : extra ? `<span class="v1-chip">${api.esc(extra)}</span>` : ''}</article>`;
      }).join('') || '<div class="v1-soft"><b>Никого не нашли</b><p class="v1-hint">Попробуйте другое имя.</p></div>';
    };
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Люди</h2><div class="tiles-sheet"><input class="v1-search" id="peopleSearch" placeholder="Поиск: имя, роль…" aria-label="Поиск людей"><div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap"><button type="button" class="v1-chip on" data-role="all">Все</button><button type="button" class="v1-chip" data-role="teacher">Учителя</button><button type="button" class="v1-chip" data-role="student">Ученики</button><button type="button" class="v1-chip" data-role="parent">Родители</button></div><div id="peopleList"></div><p class="v1-hint">Создать аккаунт или сменить роль можно в «Ещё».</p></div>`);
    bind(api, state);
    let filter = 'all';
    const search = state.root.querySelector('#peopleSearch');
    const apply = () => draw(filter, search.value.trim().toLowerCase());
    search.oninput = apply;
    state.root.querySelectorAll('[data-role]').forEach((button) => button.addEventListener('click', () => {
      filter = button.dataset.role;
      state.root.querySelectorAll('[data-role]').forEach((item) => item.classList.toggle('on', item === button));
      apply();
    }));
    apply();
  }

  async function paintPrices(api, state) {
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Цены</h2><div class="tiles-sheet"><div class="skel"></div></div>`);
    if (!api.db) { state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Цены</h2><div class="tiles-sheet"><div class="v1-soft"><b>Цены появятся после входа</b></div></div>`); bind(api, state); return; }
    const [profiles, prices] = await Promise.all([api.getProfiles(true), api.db.from('teacher_prices').select('*').eq('is_active', true)]);
    if (!api.subjects().length) await api.getSubjects();
    const teachers = (profiles || []).filter((person) => person.role === 'teacher');
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Цены</h2><div class="tiles-sheet"><p class="v1-hint">Цена за одно занятие. У каждого преподавателя — своя.</p><form class="v1-soft" id="priceForm"><label class="lbl">Преподаватель<select class="field" name="teacher_id">${teachers.map((person) => `<option value="${api.esc(person.id)}">${api.esc(person.full_name)}</option>`).join('')}</select></label><label class="lbl">Предмет<select class="field" name="subject_id"><option value="">Любой предмет</option>${api.subjectOptions()}</select></label><label class="lbl">Цена за занятие, ₽<input class="field" name="price_rub" type="number" min="0" step="1" required placeholder="2000"></label><button class="tiles-cta green" type="submit" style="min-height:56px">Сохранить</button></form>${(prices.data || []).map((row) => `<div class="v1-soft"><b>${api.esc(api.personName(row.teacher_id, 'Преподаватель'))} · ${api.esc(api.subjectName(row.subject_id))}</b><div class="v1-price"><span>Цена</span><b>${Number(row.price_rub).toLocaleString('ru-RU')} ₽</b></div></div>`).join('') || '<div class="v1-soft"><b>Своих цен пока нет</b><p class="v1-hint">Пока действует цена предмета: математика 2 000 ₽, русский 2 500 ₽, английский 2 000 ₽.</p></div>'}<p class="v1-hint" style="text-align:center">Информацию по скидкам сообщает администратор родителям в кабинете.</p></div>`);
    bind(api, state);
    state.root.querySelector('#priceForm').onsubmit = async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const teacherId = data.get('teacher_id');
      const subjectId = data.get('subject_id') || null;
      let query = api.db.from('teacher_prices').select('id').eq('teacher_id', teacherId);
      query = subjectId ? query.eq('subject_id', subjectId) : query.is('subject_id', null);
      const existing = await query.maybeSingle();
      const payload = { teacher_id: teacherId, subject_id: subjectId, price_rub: Number(data.get('price_rub')), is_active: true };
      const result = existing.data?.id ? await api.db.from('teacher_prices').update(payload).eq('id', existing.data.id) : await api.db.from('teacher_prices').insert(payload);
      if (result.error) api.notify(result.error.message, true);
      else { api.notify('Цена сохранена.'); paintPrices(api, state); }
    };
  }

  async function paintVideoUsage(api, state) {
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Видеосвязь</h2><div class="tiles-sheet"><div class="v1-hero" style="text-align:center" id="usageHero"><div class="v1-hint" style="color:#ead8ad">БЕСПЛАТНЫЙ ЛИМИТ DAILY</div><div class="big">…</div><div>минут осталось</div></div></div>`);
    bind(api, state);
    if (!api.db?.auth) {
      const hero = state.root.querySelector('#usageHero');
      if (hero) hero.innerHTML = '<div class="v1-hint" style="color:#ead8ad">БЕСПЛАТНЫЙ ЛИМИТ DAILY</div><div class="big" style="font-size:32px">не подключено</div><div class="sub">примерно, по истории звонков</div>';
      return;
    }
    const session = await api.db.auth.getSession();
    const token = session.data.session?.access_token || '';
    const response = await fetch('/api/video/usage', { headers: { authorization: `Bearer ${token}` } });
    const data = await response.json().catch(() => ({}));
    const hero = state.root.querySelector('#usageHero');
    if (!hero) return;
    if (data.connected === false || !response.ok) {
      hero.innerHTML = '<div class="v1-hint" style="color:#ead8ad">БЕСПЛАТНЫЙ ЛИМИТ DAILY</div><div class="big" style="font-size:36px">не подключено</div><div class="sub">примерно, по истории звонков</div>';
      return;
    }
    const used = Number(data.used) || 0;
    const free = Number(data.free) || 10000;
    const left = Number.isFinite(Number(data.remaining)) ? Number(data.remaining) : Math.max(0, free - used);
    const hours = Math.round(left / 120);
    if (left < 1000) hero.classList.add('warn');
    hero.innerHTML = `<div class="v1-hint" style="color:#ead8ad">БЕСПЛАТНЫЙ ЛИМИТ DAILY</div><div class="big">${left.toLocaleString('ru-RU')}</div><div style="font:700 18px Gelasio,Georgia,serif;margin-top:6px">минут осталось</div><div class="sub">из ${free.toLocaleString('ru-RU')} в этом месяце · ≈ ${hours.toLocaleString('ru-RU')} ч уроков один на один</div><div class="v1-meter"><i style="width:${Math.min(100, Math.round((used / free) * 100))}%"></i></div>`;
    hero.insertAdjacentHTML('afterend', `<div class="v1-soft" style="text-align:center"><div class="v1-hint">Потрачено</div><div style="font:700 36px Gelasio,Georgia,serif">${used.toLocaleString('ru-RU')} мин</div></div><div class="v1-soft"><h3 style="font:700 18px Gelasio,Georgia,serif">Как считается</h3><p class="v1-hint">Минуты считаются на каждого участника. Часовой урок один на один ≈ 120 минут. Цифра примерная — по истории звонков Daily.</p></div>`);
  }

  async function paintRequests(api, state) {
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Заявки</h2><div class="tiles-sheet"><div class="skel"></div></div>`);
    if (!api.db) { state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Заявки</h2><div class="tiles-sheet"><div class="v1-soft"><b>Заявок пока нет</b></div></div>`); bind(api, state); return; }
    const [apps, kids] = await Promise.all([
      api.db.from('applications').select('id,full_name,email,phone,age,subject_id,status,goal').order('created_at', { ascending: false }).limit(30),
      api.db.from('family_children').select('id,full_name,status,parent_id').eq('status', 'pending'),
    ]);
    const cards = [];
    (apps.data || []).forEach((item) => {
      const open = item.status === 'new' || item.status === 'contacted';
      cards.push(`<article class="v1-soft"><div class="v1-row"><span class="v1-av">${api.esc(initials(item.full_name))}</span><div style="flex:1"><b>${api.esc(item.full_name || 'Без имени')}</b><div class="v1-hint">${api.esc(api.subjectName(item.subject_id))}${item.age ? ` · ${api.esc(item.age)} лет` : ''}${item.phone ? ` · ${api.esc(item.phone)}` : ''}</div></div><span class="v1-chip">${api.esc(api.statusNames[item.status] || item.status || 'новая')}</span></div>${open ? `<div class="v1-actions"><button type="button" class="tiles-cta green" data-app="${api.esc(item.id)}" data-status="approved" style="min-height:48px">Принять</button><button type="button" class="tiles-cta" data-app="${api.esc(item.id)}" data-status="rejected" style="min-height:48px;background:#fff;color:#a62a20">Отклонить</button></div>` : ''}</article>`);
    });
    (kids.data || []).forEach((child) => {
      cards.push(`<article class="v1-soft"><div class="v1-row"><span class="v1-av p">${api.esc(initials(child.full_name))}</span><div style="flex:1"><b>${api.esc(child.full_name)}</b><div class="v1-hint">Ребёнок родителя ${api.esc(api.personName(child.parent_id, 'родителя'))}</div></div><span class="v1-chip">ждёт</span></div><div class="v1-actions"><button type="button" class="tiles-cta green" data-child-ok="${api.esc(child.id)}" style="min-height:48px">Принять</button><button type="button" class="tiles-cta" data-child-no="${api.esc(child.id)}" style="min-height:48px;background:#fff;color:#a62a20">Отклонить</button></div></article>`);
    });
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Заявки</h2><div class="tiles-sheet"><p class="v1-hint">Кто хочет заниматься — подтвердите или отклоните.</p>${cards.join('') || '<div class="v1-soft"><b>Новых заявок нет</b></div>'}</div>`);
    bind(api, state);
    state.root.querySelectorAll('[data-app]').forEach((button) => button.addEventListener('click', async () => {
      const { error } = await api.db.from('applications').update({ status: button.dataset.status }).eq('id', button.dataset.app);
      if (error) api.notify(error.message, true);
      else { api.notify('Статус заявки обновлён.'); paintRequests(api, state); }
    }));
    state.root.querySelectorAll('[data-child-ok],[data-child-no]').forEach((button) => button.addEventListener('click', async () => {
      const approve = Boolean(button.dataset.childOk);
      const id = button.dataset.childOk || button.dataset.childNo;
      const { error } = await api.db.rpc('ng_admin_confirm_family_child', { p_child_id: id, p_approve: approve, p_linked_student_id: null, p_note: null });
      if (error) api.notify(error.message, true);
      else { api.notify(approve ? 'Ребёнок подтверждён.' : 'Заявка отклонена.'); paintRequests(api, state); }
    }));
  }

  async function paintBalances(api, state) {
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Балансы</h2><div class="tiles-sheet"><div class="skel"></div></div>`);
    if (!api.db) { state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Балансы</h2><div class="tiles-sheet"><div class="v1-soft"><b>Балансы появятся после входа</b></div></div>`); bind(api, state); return; }
    const credits = (await api.db.from('ng_lesson_credits').select('id,student_id,child_id,teacher_id,subject_id,lessons_remaining').order('lessons_remaining', { ascending: false }).limit(40)).data || [];
    const kids = (await api.db.from('family_children').select('id,full_name')).data || [];
    const label = (row) => {
      const who = row.student_id ? api.personName(row.student_id, 'Ученик') : (kids.find((child) => child.id === row.child_id)?.full_name || 'Ребёнок');
      return `${who} · ${api.subjectName(row.subject_id)} · ${api.personName(row.teacher_id, 'преподаватель')}`;
    };
    const open = state.creditId || credits[0]?.id || '';
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Балансы</h2><div class="tiles-sheet"><input class="v1-search" id="balSearch" placeholder="Найти ученика…" aria-label="Найти ученика"><div id="balList">${credits.map((row) => `<article class="v1-soft" data-bal="${api.esc(`${label(row)}`).toLowerCase()}"><div class="v1-row"><span class="v1-av">${api.esc(initials(label(row)))}</span><div style="flex:1"><b>${api.esc(label(row).split(' · ')[0])}</b><div class="v1-hint">Сейчас ${api.esc(row.lessons_remaining)} занятий · ${api.esc(api.subjectName(row.subject_id))}</div></div><button type="button" class="v1-chip" data-edit="${api.esc(row.id)}">${row.id === open ? 'открыто' : 'править'}</button></div>${row.id === open ? `<form id="adjustForm"><label class="lbl">Изменить баланс</label><div class="v1-row"><button type="button" class="v1-pill" id="minus">−</button><input class="field" name="delta" id="delta" value="1" inputmode="numeric" aria-label="На сколько изменить"><button type="button" class="v1-pill" id="plus">+</button></div><label class="lbl">Причина<input class="field" name="reason" required minlength="3" placeholder="Например, оплата переводом"></label><button class="tiles-cta green" type="submit" style="min-height:56px">Сохранить поправку</button></form>` : ''}</article>`).join('') || '<div class="v1-soft"><b>Балансов пока нет</b><p class="v1-hint">Начисление появится, когда у ученика будет строка занятий.</p></div>'}</div></div>`);
    bind(api, state);
    state.root.querySelector('#balSearch')?.addEventListener('input', (event) => {
      const query = event.currentTarget.value.trim().toLowerCase();
      state.root.querySelectorAll('[data-bal]').forEach((card) => { card.hidden = query && !card.dataset.bal.includes(query); });
    });
    state.root.querySelectorAll('[data-edit]').forEach((button) => button.addEventListener('click', () => { state.creditId = button.dataset.edit; paintBalances(api, state); }));
    const delta = state.root.querySelector('#delta');
    state.root.querySelector('#minus')?.addEventListener('click', () => { delta.value = String((Number(delta.value) || 0) - 1); });
    state.root.querySelector('#plus')?.addEventListener('click', () => { delta.value = String((Number(delta.value) || 0) + 1); });
    state.root.querySelector('#adjustForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const { error } = await api.db.rpc('ng_admin_adjust_lesson_credit', { p_credit_id: open, p_delta: Number(data.get('delta')), p_reason: data.get('reason') });
      if (error) api.notify(error.message, true);
      else { api.notify('Баланс изменён.'); state.creditId = open; paintBalances(api, state); }
    });
  }

  function paintMore(api, state) {
    const items = [['management', 'Настройки людей'], ['grades', 'Оценки'], ['attendance', 'Посещаемость'], ['messages', 'Сообщения'], ['notifications', 'Уведомления'], ['tests', 'Тесты'], ['profile', 'Профиль'], ['payments', 'Оплата · технические работы'], ['schedule', 'Полное расписание']];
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
    else if (screen === 'people') paintPeople(api, fake);
    else if (screen === 'prices') paintPrices(api, fake);
    else if (screen === 'video-usage') paintVideoUsage(api, fake);
    else if (screen === 'requests') paintRequests(api, fake);
    else if (screen === 'balances') paintBalances(api, fake);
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
      state.screen = 'home';
      show(api, state);
    }));
    state.root.querySelectorAll('[data-join]').forEach((button) => button.addEventListener('click', () => {
      const lesson = (state.lessons || []).find((item) => item.id === button.dataset.join);
      if (lesson) joinCall(api, lesson);
    }));
  }

  function show(api, state) {
    if (!api?.isTeacher) return;
    if (state.screen === 'schedule') paintSchedule(api, state);
    else if (state.screen === 'homework') paintHomework(api, state);
    else if (state.screen === 'balance') paintBalance(api, state);
    else if (state.screen === 'family') paintFamily(api, state);
    else if (state.screen === 'more') paintMore(api, state);
    else if (state.screen === 'people') paintPeople(api, state);
    else if (state.screen === 'prices') paintPrices(api, state);
    else if (state.screen === 'video-usage') paintVideoUsage(api, state);
    else if (state.screen === 'requests') paintRequests(api, state);
    else if (state.screen === 'balances') paintBalances(api, state);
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
