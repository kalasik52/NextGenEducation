(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const BUCKET = 'ng-education-files';
  // Оплата выключена, пока владелец не включит тестовый режим.
  // Чтобы открыть кнопку, поставьте false и задайте переменные сервера из README.
  const PAYMENT_PREVIEW_MODE = true;
  const configReady = window.supabase?.createClient && window.NG_SUPABASE_URL && window.NG_SUPABASE_ANON_KEY &&
    /^https:\/\//.test(window.NG_SUPABASE_URL) &&
    !String(window.NG_SUPABASE_URL).includes('ВСТАВЬТЕ') &&
    !String(window.NG_SUPABASE_ANON_KEY).includes('ВСТАВЬТЕ');
  let db = null;
  try {
    if (configReady) db = window.supabase.createClient(window.NG_SUPABASE_URL, window.NG_SUPABASE_ANON_KEY);
  } catch {
    db = null;
  }

  const authView = $('#authView');
  const dashboardView = $('#dashboardView');
  const toast = $('#portalToast');
  let currentUser = null;
  let currentProfile = null;
  let subjectsCache = [];
  let profilesCache = null;
  let currentChatId = null;
  let activeSection = 'overview';

  const mobileNavToggle = $('#mobileNavToggle');
  const mobileNavCurrent = $('#mobileNavCurrent');
  mobileNavToggle?.addEventListener('click', () => {
    const sidebar = $('.dash-sidebar');
    const opened = sidebar?.classList.toggle('nav-open') || false;
    mobileNavToggle.setAttribute('aria-expanded', String(opened));
  });

  $('#portalYear').textContent = new Date().getFullYear();

  const roleNames = { student: 'Ученик', parent: 'Родитель', teacher: 'Преподаватель', admin: 'Администратор' };
  const statusNames = {
    scheduled: 'Запланировано', completed: 'Проведено', cancelled: 'Отменено',
    present: 'Присутствовал', absent: 'Отсутствовал', late: 'Опоздал', excused: 'Освобождён',
    active: 'Активен', expired: 'Истёк', completed_subscription: 'Завершён',
    new: 'Новая', contacted: 'Связались', approved: 'Одобрена', rejected: 'Отклонена',
    pending: 'Ожидает оплаты', awaiting_receipt: 'Ожидает чек', receipt_submitted: 'Чек на проверке',
    paid: 'Оплачено', cancelled: 'Отменён', failed: 'Ошибка оплаты'
  };
  const esc = (value = '') => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmtDate = value => value ? new Date(value).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const fmtDay = value => value ? new Date(value).toLocaleDateString('ru-RU') : '—';
  const shortId = value => value ? `${value.slice(0, 8)}…` : '—';
  const isAdmin = () => currentProfile?.role === 'admin';
  const isTeacher = () => currentProfile?.role === 'teacher';
  const isStudent = () => currentProfile?.role === 'student';
  const isParent = () => currentProfile?.role === 'parent';

  function showBootBanner(message) {
    let banner = document.getElementById('bootError');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'bootError';
      banner.setAttribute('role', 'alert');
      banner.style.cssText = 'position:relative;z-index:20;margin:12px 16px;padding:14px 16px;border-radius:16px;background:#fff4d6;color:#17352a;font:700 16px Manrope,Arial,sans-serif;border:1px solid #e0c27a';
      document.body.prepend(banner);
    }
    banner.textContent = message;
    const note = $('#loginNote');
    if (note) note.textContent = message;
  }

  function notify(message, error = false) {
    toast.textContent = message;
    toast.classList.toggle('error', error);
    toast.classList.add('show');
    window.clearTimeout(notify.timer);
    notify.timer = window.setTimeout(() => toast.classList.remove('show'), 4200);
  }

  function ensureClient() {
    if (!db) {
      notify('Сначала подключите Supabase: заполните supabase-config.js.', true);
      return false;
    }
    return true;
  }

  function tab(name) {
    $$('[data-auth-tab]').forEach(button => button.classList.toggle('active', button.dataset.authTab === name));
    ['login', 'signup', 'request'].forEach(item => {
      const form = $(`#${item}Form`);
      if (form) form.hidden = item !== name;
    });
  }

  $$('[data-auth-tab]').forEach(button => button.addEventListener('click', () => tab(button.dataset.authTab)));
  const signupAccountType = $('#signupAccountType');
  const signupChildNameWrap = $('#signupChildNameWrap');
  const signupRoleNote = $('#signupRoleNote');
  const updateSignupRole = () => {
    const parentMode = signupAccountType?.value === 'parent';
    if (signupChildNameWrap) signupChildNameWrap.hidden = !parentMode;
    const childInput = $('#signupForm [name="child_name"]');
    if (childInput) childInput.required = parentMode;
    if (signupRoleNote) signupRoleNote.textContent = parentMode
      ? 'Укажите имя ребёнка. После входа заявка на семейную связь отправится администратору; данные ребёнка откроются только после подтверждения.'
      : 'После регистрации подтвердите почту по письму и войдите в кабинет. Если письма нет, обратитесь к администратору школы.';
  };
  signupAccountType?.addEventListener('change', updateSignupRole);
  $$('[data-account-type]').forEach(button => button.addEventListener('click', () => {
    if (!signupAccountType) return;
    signupAccountType.value = button.dataset.accountType;
    $$('[data-account-type]').forEach(item => item.classList.toggle('active', item === button));
    updateSignupRole();
  }));
  if (location.hash === '#request') tab('request');

  async function getSubjects() {
    const { data, error } = await db.from('subjects').select('id,name,description').order('name');
    if (error) throw error;
    subjectsCache = data || [];
    return subjectsCache;
  }

  function subjectOptions(selected = '', allowEmpty = false) {
    const first = allowEmpty ? '<option value="">Предмет уточним позже</option>' : '<option value="">Выберите предмет</option>';
    return first + subjectsCache.map(subject => `<option value="${esc(subject.id)}" ${subject.id === selected ? 'selected' : ''}>${esc(subject.name)}</option>`).join('');
  }

  // Human-friendly selectors: UUIDs remain internal and are never shown to users.
  async function getProfiles(force = false) {
    if (profilesCache && !force) return profilesCache;
    // The RPC returns only names/roles/phones that the signed-in person is allowed to see.
    const { data, error } = await db.rpc('get_visible_profiles');
    if (error) throw error;
    profilesCache = (data || []).sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''), 'ru'));
    return profilesCache;
  }

  function profilesByRole(profiles, role) {
    return (profiles || []).filter(person => person.role === role);
  }

  function personOptions(people, placeholder = 'Выберите пользователя', selected = '') {
    const options = (people || []).map(person => {
      const name = person.full_name || 'Без имени';
      const phone = person.phone ? ` · ${person.phone}` : '';
      const role = roleNames[person.role] ? ` — ${roleNames[person.role]}` : '';
      return `<option value="${esc(person.id)}" ${person.id === selected ? 'selected' : ''}>${esc(name)}${esc(role)}${esc(phone)}</option>`;
    }).join('');
    const emptyHint = options ? '' : '<option value="" disabled>Пока нет доступных пользователей</option>';
    return `<option value="">${esc(placeholder)}</option>${emptyHint}${options}`;
  }

  function personName(id, fallback = 'Пользователь') {
    const person = (profilesCache || []).find(item => item.id === id);
    return person?.full_name || fallback;
  }

  async function getAssignableStudents() {
    const profiles = await getProfiles();
    if (isAdmin()) return profilesByRole(profiles, 'student');
    if (isTeacher()) {
      const { data, error } = await db.from('lessons').select('student_id').eq('teacher_id', currentUser.id);
      if (error) throw error;
      const ids = [...new Set((data || []).map(item => item.student_id).filter(Boolean))];
      return profiles.filter(person => person.role === 'student' && ids.includes(person.id));
    }
    return [];
  }

  async function getAssignableTeachers() {
    const profiles = await getProfiles();
    return profilesByRole(profiles, 'teacher');
  }

  function personSelect(label, name, people, placeholder, wide = false) {
    return `<label class="${wide ? 'wide' : ''}">${esc(label)}<select name="${esc(name)}" required>${personOptions(people, placeholder)}</select></label>`;
  }

  async function populateSubjectSelects() {
    try {
      await getSubjects();
      const requestSubject = $('#requestForm [name="subject_id"]');
      if (requestSubject) requestSubject.innerHTML = subjectOptions('', true);
    } catch (error) {
      console.warn('Не удалось загрузить предметы', error);
    }
  }

  $('#loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ensureClient()) return;
    const form = new FormData(event.currentTarget);
    const button = $('button[type="submit"]', event.currentTarget);
    button.disabled = true;
    const { error } = await db.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') });
    $('#loginNote').textContent = error?.message || '';
    button.disabled = false;
    if (!error) await loadSession();
  });

  $('#signupForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ensureClient()) return;
    const form = new FormData(event.currentTarget);
    const accountType = String(form.get('account_type') || 'student');
    const childName = String(form.get('child_name') || '').trim();
    if (accountType === 'parent' && childName.length < 2) {
      $('#signupNote').textContent = 'Для родительского аккаунта укажите имя и фамилию ребёнка.';
      return;
    }
    const { data, error } = await db.auth.signUp({
      email: form.get('email'),
      password: form.get('password'),
      options: { data: { full_name: form.get('full_name'), requested_role: accountType, requested_child_name: accountType === 'parent' ? childName : null } }
    });
    $('#signupNote').textContent = error?.message || (data.session
      ? (accountType === 'parent' ? 'Аккаунт родителя создан. Отправляем заявку на привязку ребёнка…' : 'Аккаунт создан. Открываем кабинет…')
      : 'Аккаунт создан. Подтвердите адрес электронной почты, затем войдите. Для родителя после входа автоматически отправится заявка на привязку ребёнка.');
    if (data.session) await loadSession();
  });

  $('#forgotBtn').addEventListener('click', async () => {
    if (!ensureClient()) return;
    const email = $('#loginForm [name="email"]').value.trim();
    if (!email) { $('#loginNote').textContent = 'Сначала укажите электронную почту.'; return; }
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname}` });
    $('#loginNote').textContent = error?.message || 'Если адрес зарегистрирован, письмо для восстановления отправлено.';
  });

  $('#requestForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ensureClient()) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      full_name: String(form.get('full_name') || '').trim(),
      age: form.get('age') ? Number(form.get('age')) : null,
      phone: String(form.get('phone') || '').trim(),
      email: String(form.get('email') || '').trim(),
      subject_id: form.get('subject_id') || null,
      goal: String(form.get('goal') || '').trim() || null,
      level: String(form.get('level') || '').trim() || null,
      message: String(form.get('message') || '').trim() || null
    };
    const { error } = await db.from('applications').insert(payload);
    $('#requestNote').textContent = error?.message || 'Заявка отправлена! Команда NG Education свяжется с вами.';
    if (!error) event.currentTarget.reset();
  });

  $('#logoutBtn').addEventListener('click', async () => {
    if (db) await db.auth.signOut();
    currentUser = null;
    currentProfile = null;
    currentChatId = null;
    dashboardView.hidden = true;
    authView.hidden = false;
    $('#logoutBtn').hidden = true;
  });

  async function loadSession() {
    if (!ensureClient()) return;
    let user;
    let error;
    try {
      const result = await Promise.race([
        db.auth.getUser(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000)),
      ]);
      user = result?.data?.user;
      error = result?.error;
    } catch {
      authView.hidden = false;
      dashboardView.hidden = true;
      $('#logoutBtn').hidden = true;
      showBootBanner('Не удалось проверить вход. Проверьте интернет и обновите страницу.');
      return;
    }
    if (error || !user) {
      const preview = new URLSearchParams(location.search).get('preview');
      if (preview && window.NGPatch?.renderPreview?.(preview)) return;
      authView.hidden = false;
      dashboardView.hidden = true;
      $('#logoutBtn').hidden = true;
      return;
    }
    currentUser = user;
    const { data: profile, error: profileError } = await db.from('profiles').select('id,full_name,role,phone,avatar_url,created_at').eq('id', user.id).maybeSingle();
    if (profileError) { notify(`Не удалось загрузить профиль: ${profileError.message}`, true); return; }
    if (!profile) { notify('Профиль ещё создаётся. Обновите страницу через несколько секунд.', true); return; }
    currentProfile = profile;
    if (user.user_metadata?.requested_role === 'parent' && user.user_metadata?.requested_child_name && !user.user_metadata?.parent_request_submitted) {
      const { error: parentRequestError } = await db.rpc('ng_request_parent_access', { p_child_full_name: user.user_metadata.requested_child_name });
      if (!parentRequestError) {
        await db.auth.updateUser({ data: { parent_request_submitted: true } });
        const { data: refreshedProfile } = await db.from('profiles').select('id,full_name,role,phone,avatar_url,created_at').eq('id', user.id).maybeSingle();
        if (refreshedProfile) currentProfile = refreshedProfile;
        notify('Заявка родителя отправлена. Администратор подтвердит связь с ребёнком.');
      } else {
        console.warn('Не удалось отправить заявку родителя', parentRequestError);
        notify('Аккаунт создан, но заявку на привязку ребёнка пока не удалось отправить. Администратор поможет завершить настройку.', true);
      }
    }
    try { await getProfiles(true); } catch (error) {
      // Login should still work if profile-list permissions need review; affected selectors will show a readable error.
      console.warn('Не удалось подготовить список доступных пользователей', error);
    }
    authView.hidden = true;
    dashboardView.hidden = false;
    $('#logoutBtn').hidden = false;
    $('#welcomeTitle').textContent = `Здравствуйте, ${profile.full_name || 'добро пожаловать'}!`;
    $('#profileName').textContent = profile.full_name || 'Пользователь';
    $('#profileEmail').textContent = user.email || '';
    const initials = (profile.full_name || 'NG').split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
    const avatarElement = $('#avatarInitials');
    const dashboardAvatarUrl = profile.avatar_url ? await signedUrl(profile.avatar_url) : null;
    if (dashboardAvatarUrl) {
      avatarElement.innerHTML = `<img src="${esc(dashboardAvatarUrl)}" alt="Фото профиля">`;
      avatarElement.classList.add('has-photo');
    } else {
      avatarElement.textContent = initials;
      avatarElement.classList.remove('has-photo');
    }
    $('#roleChip').textContent = roleNames[profile.role] || 'Пользователь';
    $('#roleDescription').textContent = profile.role === 'admin' ? 'Управление образовательной платформой' : profile.role === 'teacher' ? 'Ваши ученики и занятия' : profile.role === 'parent' ? 'Учебный прогресс вашего ребёнка' : 'Ваше учебное пространство';
    $$('.admin-only').forEach(element => element.hidden = !isAdmin());
    $$('.admin-nav-label').forEach(element => element.hidden = !isAdmin());
    $$('#dashNav button[data-roles]').forEach(button => {
      const allowedRoles = button.dataset.roles.split(',');
      button.hidden = !allowedRoles.includes(profile.role);
    });
    $$('#dashNav button').forEach(button => {
      button.onclick = () => {
        $$('#dashNav button').forEach(item => item.classList.remove('selected'));
        button.classList.add('selected');
        activeSection = button.dataset.section;
        if (mobileNavCurrent) mobileNavCurrent.textContent = button.textContent.trim();
        $('.dash-sidebar')?.classList.remove('nav-open');
        mobileNavToggle?.setAttribute('aria-expanded', 'false');
        renderSection(activeSection);
      };
    });
    await populateSubjectSelects();
    activeSection = 'overview';
    await renderSection('overview');
    const paymentReturn = new URLSearchParams(location.search).get('payment');
    if (paymentReturn === 'success') notify('Вы вернулись из Robokassa. Подтверждение оплаты поступит автоматически.');
    else if (paymentReturn === 'failed') notify('Оплата не завершена. Заказ можно повторить в разделе «Оплата».', true);
    if (paymentReturn) { const cleanUrl = new URL(location.href); cleanUrl.searchParams.delete('payment'); history.replaceState({}, '', cleanUrl); }
    if (window.NGPatch?.mount) window.NGPatch.mount(ngApi());
  }

  const sectionTitles = {
    overview: 'Сегодня', schedule: 'Расписание', homework: 'Задания', grades: 'Оценки',
    attendance: 'Посещаемость', subscriptions: 'Баланс занятий', tests: 'Тесты', messages: 'Сообщения',
    applications: 'Заявки', management: 'Пользователи', profile: 'Профиль', payments: 'Оплата',
    notifications: 'Уведомления', family: 'Дети', packages: 'Пакеты и цены'
  };

  function ngApi() {
    return {
      db, esc, notify, fmtDate, fmtDay, isAdmin, isTeacher, isStudent, isParent,
      get user() { return currentUser; },
      get profile() { return currentProfile; },
      rows, personName, subjectName, getProfiles, getSubjects, profilesByRole,
      getAssignableStudents, getAssignableTeachers, heading, empty, card, foldCard, tableList,
      renderSection, signedUrl, uploadFile, roleNames, statusNames, personSelect, subjectOptions,
      subjects: () => subjectsCache,
      PAYMENT_PREVIEW_MODE,
    };
  }

  async function rows(table, order = 'created_at', limit = 100) {
    let query = db.from(table).select('*');
    if (order) query = query.order(order, { ascending: false });
    const { data, error } = await query.limit(limit);
    if (error) throw error;
    return data || [];
  }

  function heading(title, description = '', right = '') {
    return `<div class="dash-heading"><div><h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ''}</div>${right}</div>`;
  }
  function empty(message) { return `<div class="empty-state">${esc(message)}</div>`; }
  function card(title, body) { return `<section class="content-card"><h3>${esc(title)}</h3>${body}</section>`; }
  function foldCard(title, body, open = false, hint = 'Нажмите, чтобы открыть') { return `<details class="fold-card" ${open ? 'open' : ''}><summary><span class="fold-card-plus">＋</span><span class="fold-card-title">${esc(title)}</span><span class="fold-card-hint">${esc(hint)}</span><span class="fold-card-chevron">⌄</span></summary><div class="fold-card-body">${body}</div></details>`; }
  function tableList(items) { return items.length ? `<div class="data-list">${items.join('')}</div>` : empty('Пока нет записей.'); }
  function actionButton(label, action, attrs = '') { return `<button type="button" class="small-action" data-action="${esc(action)}" ${attrs}>${esc(label)}</button>`; }

  async function renderSection(section) {
    const root = $('#dashboardContent');
    if (!root.dataset.quickBound) {
      root.addEventListener('click', event => {
        const quick = event.target.closest('[data-go-section]');
        if (!quick) return;
        const target = quick.dataset.goSection;
        const navButton = $(`#dashNav button[data-section="${CSS.escape(target)}"]`);
        if (!navButton || navButton.hidden) return;
        $$('#dashNav button').forEach(item => item.classList.toggle('selected', item === navButton));
        activeSection = target;
        if (mobileNavCurrent) mobileNavCurrent.textContent = navButton.textContent.trim();
        $('.dash-sidebar')?.classList.remove('nav-open');
        mobileNavToggle?.setAttribute('aria-expanded', 'false');
        renderSection(target);
      });
      root.dataset.quickBound = 'true';
    }
    root.innerHTML = heading(sectionTitles[section] || 'Кабинет', 'Загружаем ваш раздел…');
    try {
      if (section === 'notifications' && window.NGPatch?.renderNotifications) await window.NGPatch.renderNotifications(ngApi(), root);
      else if (section === 'family' && window.NGPatch?.renderFamily) await window.NGPatch.renderFamily(ngApi(), root);
      else if (section === 'packages' && window.NGPatch?.renderPackages) await window.NGPatch.renderPackages(ngApi(), root);
      else if (section === 'overview') await renderOverview(root);
      else if (section === 'schedule') await renderSchedule(root);
      else if (section === 'homework') await renderHomework(root);
      else if (section === 'grades') await renderGrades(root);
      else if (section === 'attendance') await renderAttendance(root);
      else if (section === 'subscriptions') await renderSubscriptions(root);
      else if (section === 'payments') await renderPayments(root);
      else if (section === 'tests') await renderTests(root);
      else if (section === 'messages') await renderMessages(root);
      else if (section === 'applications') await renderApplications(root);
      else if (section === 'management') await renderManagement(root);
      else if (section === 'profile') await renderProfile(root);
      if (section !== 'overview' && window.NGTiles?.backbar) root.insertAdjacentHTML('afterbegin', window.NGTiles.backbar());
    } catch (error) {
      root.innerHTML = heading(sectionTitles[section] || 'Кабинет') + `<div class="empty-state">Не удалось загрузить данные: ${esc(error.message)}<br>Проверьте правила доступа Supabase и подключение проекта.</div>`;
    }
  }

  async function renderOverview(root) {
    if (window.NGPatch?.renderOverview) return window.NGPatch.renderOverview(ngApi(), root);
    const [lessons, homework, grades, subscriptions] = await Promise.all([
      rows('lessons', 'starts_at'), rows('homework', 'created_at'), rows('grades', 'created_at'), rows('subscriptions', 'purchased_at')
    ]);
    let familyCard = '';
    if (isParent()) {
      const children = profilesByRole(await getProfiles(), 'student');
      if (children.length) {
        familyCard = card('Моя семья', `<div class="linked-child-list">${children.map(child => `<div class="linked-child-item"><span class="person-avatar">${esc((child.full_name || 'У').split(/\s+/).slice(0,2).map(part=>part[0]||'').join('').toUpperCase())}</span><div><b>${esc(child.full_name || 'Ученик')}</b><small>Доступ к расписанию и учебным результатам подключён</small></div><span class="pill">Подключён</span></div>`).join('')}</div>`);
      } else {
        let request = null;
        try { const { data } = await db.from('ng_parent_requests').select('status,child_full_name,created_at').eq('guardian_id', currentUser.id).order('created_at', { ascending: false }).limit(1).maybeSingle(); request = data; } catch (_) {}
        const statusText = request?.status === 'pending'
          ? `Заявка на подключение «${esc(request.child_full_name)}» отправлена. Администратор проверит её.`
          : request?.status === 'rejected'
            ? 'Заявка на связь с ребёнком была отклонена. Напишите администратору школы, чтобы уточнить данные.'
            : 'Попросите администратора NG Education связать ваш аккаунт с аккаунтом ребёнка.';
        familyCard = card('Подключение ребёнка', `<div class="overview-note"><span class="overview-note-icon">⌂</span><div><b>${request?.status === 'pending' ? 'Заявка на проверке' : 'Нужно подключить ребёнка'}</b><small>${statusText}</small></div></div>`);
      }
    }
    const greeting = currentProfile?.full_name ? `Здравствуйте, ${esc(currentProfile.full_name.split(' ')[0])}!` : 'Здравствуйте!';
    const actions = isAdmin()
      ? [['schedule','＋','Создать занятие','Добавить урок в расписание'],['management','♙','Люди и настройки','Пользователи и роли'],['applications','▣','Заявки','Новые обращения'],['payments','₽','Финансы','Цены и оплата']]
      : isTeacher()
        ? [['schedule','▦','Мои занятия','Посмотреть расписание'],['homework','✎','Выдать задание','Отправить работу ученику'],['attendance','✓','Посещаемость','Отметить урок'],['messages','✉','Сообщения','Связаться с семьёй']]
        : [['schedule','▦','Мои занятия','Когда следующий урок'],['homework','✎','Задания','Что нужно выполнить'],['grades','★','Мои результаты','Как проходит обучение'],['payments','₽','Оплата','Абонементы и платежи']];
    const quickActions = `<div class="quick-actions">${actions.map(([section,icon,title,sub]) => `<button type="button" class="quick-action" data-go-section="${section}"><span class="quick-action-icon">${icon}</span><span><b>${title}</b><small>${sub}</small></span><i>↗</i></button>`).join('')}</div>`;
    const upcoming = lessons.filter(item => item.status === 'scheduled').slice(0, 4);
    const activeSubscriptions = subscriptions.filter(item => item.status === 'active');
    const progressCard = isAdmin()
      ? `<div class="overview-note"><span class="overview-note-icon">✦</span><div><b>Управляйте школой без лишних действий</b><small>Выбирайте людей по именам, а нужные инструменты находятся в быстрых действиях выше.</small></div></div>`
      : `<div class="overview-note"><span class="overview-note-icon">❄</span><div><b>Ваш путь к новым результатам</b><small>Расписание, задания, оценки и сообщения теперь собраны в одном понятном пространстве.</small></div></div>`;
    root.innerHTML = `<section class="overview-welcome"><div><span class="overview-eyebrow">NG EDUCATION · ВАШ КАБИНЕТ</span><h2>${greeting}</h2><p>${isAdmin() ? 'Всё управление школой — в одном месте.' : isTeacher() ? 'Ваши ученики, занятия и материалы — под рукой.' : isParent() ? 'Здесь собрана важная информация об обучении ребёнка.' : 'Здесь собраны все важные события вашего обучения.'}</p></div><div class="overview-welcome-seal">✦<small>NG<br>EDU</small></div></section>` +
      quickActions +
      `<div class="stat-grid overview-stats"><div class="stat-card"><small>${isAdmin() ? 'Запланировано занятий' : 'Занятия'}</small><strong>${lessons.length}</strong><span>В расписании</span></div><div class="stat-card"><small>Домашние задания</small><strong>${homework.length}</strong><span>Всего записей</span></div><div class="stat-card"><small>${isParent() || isStudent() ? 'Мои результаты' : 'Оценки выставлены'}</small><strong>${grades.length}</strong><span>Успехи и прогресс</span></div></div>` +
      card('Ближайшие занятия', renderLessonRows(upcoming)) + familyCard +
      (activeSubscriptions.length ? card('Активные абонементы', renderSubscriptionRows(activeSubscriptions)) : '') +
      progressCard;
  }

  function renderLessonRows(items) {
    return tableList(items.map(item => {
      const student = personName(item.student_id, isStudent() ? 'Ваше занятие' : 'Ученик');
      const teacher = personName(item.teacher_id, isTeacher() ? 'Вы — преподаватель' : 'Преподаватель');
      const peopleLine = isAdmin() ? `${student} · ${teacher}` : isTeacher() ? student : isParent() ? student : teacher;
      return `<div class="data-row"><div><b>${esc(subjectName(item.subject_id))}</b><small>${esc(fmtDate(item.starts_at))} · ${esc(item.duration_minutes)} мин. · ${esc(peopleLine)}</small></div><span class="pill">${esc(statusNames[item.status] || item.status)}</span></div>`;
    }));
  }
  function subjectName(id) { return subjectsCache.find(subject => subject.id === id)?.name || 'Предмет'; }
  function renderSubscriptionRows(items) {
    return tableList(items.map(item => `<div class="data-row"><div><b>${esc(subjectName(item.subject_id))}</b><small>${esc(item.remaining_lessons)} из ${esc(item.total_lessons)} занятий осталось · до ${esc(fmtDay(item.expires_at))}</small></div><span class="pill">${esc(statusNames[item.status] || item.status)}</span></div>`));
  }

  async function renderSchedule(root) {
    if (window.NGPatch?.renderSchedule) return window.NGPatch.renderSchedule(ngApi(), root);
    const lessons = await rows('lessons', 'starts_at');
    let form = '';
    if (isAdmin() || isTeacher()) {
      const students = await getAssignableStudents();
      const teachers = isAdmin() ? await getAssignableTeachers() : [];
      if (!subjectsCache.length) await getSubjects();
      form = foldCard('Добавить занятие', `<form id="lessonForm" class="dash-form">
        ${personSelect('Ученик', 'student_id', students, 'Выберите ученика')}
        ${isAdmin() ? personSelect('Преподаватель', 'teacher_id', teachers, 'Выберите преподавателя') : ''}
        <label>Предмет<select name="subject_id" required>${subjectOptions()}</select></label>
        <label>Дата и время<input name="starts_at" type="datetime-local" required></label>
        <label>Длительность<select name="duration_minutes"><option value="30">30 минут</option><option value="45">45 минут</option><option value="60" selected>60 минут</option><option value="90">90 минут</option><option value="120">120 минут</option></select></label>
        <label>Статус<select name="status"><option value="scheduled">Запланировано</option><option value="completed">Проведено</option><option value="cancelled">Отменено</option></select></label>
        <label class="wide">Примечание<textarea name="notes" rows="2" placeholder="Например, тема занятия или пожелания"></textarea></label>
        <div class="wide"><button class="small-action primary" type="submit">Добавить занятие</button></div></form>`);
    }
    root.innerHTML = heading('Расписание', 'Занятия и встречи NG Education.') + form + card('Занятия', renderLessonRows(lessons));
    $('#lessonForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      const payload = {
        student_id: formData.get('student_id'),
        teacher_id: isAdmin() ? formData.get('teacher_id') : currentUser.id,
        subject_id: formData.get('subject_id'),
        starts_at: formData.get('starts_at'),
        duration_minutes: Number(formData.get('duration_minutes')),
        status: formData.get('status'),
        notes: formData.get('notes') || null
      };
      if (!payload.student_id || (isAdmin() && !payload.teacher_id)) { notify('Выберите ученика и преподавателя.', true); return; }
      const { error } = await db.from('lessons').insert(payload);
      if (error) notify(error.message, true); else { notify('Занятие добавлено в расписание.'); renderSection('schedule'); }
    });
  }

  async function uploadFile(file, path) {
    if (!file) return null;
    const { data, error } = await db.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (error) throw error;
    return data.path;
  }

  async function signedUrl(path) {
    if (!path) return null;
    const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 600);
    if (error) return null;
    return data?.signedUrl || null;
  }

  async function renderHomework(root) {
    if (window.NGPatch?.renderHomework) return window.NGPatch.renderHomework(ngApi(), root);
    const [homework, submissions] = await Promise.all([rows('homework'), rows('homework_submissions', 'submitted_at')]);
    const teacherMode = isTeacher() || isAdmin();
    let createForm = '';
    if (teacherMode) {
      const students = await getAssignableStudents();
      const teachers = isAdmin() ? await getAssignableTeachers() : [];
      if (!subjectsCache.length) await getSubjects();
      createForm = foldCard('Выдать домашнее задание', `<form id="homeworkForm" class="dash-form">
        ${personSelect('Кому выдать', 'student_id', students, 'Выберите ученика')}
        ${isAdmin() ? personSelect('Ответственный преподаватель', 'teacher_id', teachers, 'Выберите преподавателя') : ''}
        <label>Предмет<select name="subject_id" required>${subjectOptions()}</select></label>
        <label>Название задания<input name="title" required placeholder="Например, Unit 4 — упражнения"></label>
        <label>Срок выполнения<input name="due_date" type="datetime-local"></label>
        <label>Файл задания (необязательно)<input name="attachment" type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"></label>
        <label class="wide">Описание<textarea name="description" rows="3" placeholder="Что нужно сделать ученику?"></textarea></label>
        <div class="wide"><button class="small-action primary" type="submit">Выдать задание</button></div></form>`);
    }
    const taskCards = [];
    for (const task of homework) {
      const taskSubmissions = submissions.filter(item => item.homework_id === task.id);
      const attachment = await signedUrl(task.attachment_url);
      const fileLink = attachment ? `<a target="_blank" rel="noopener" href="${esc(attachment)}">Открыть файл задания ↗</a>` : '';
      let submitArea = '';
      if (isStudent() && task.student_id === currentUser.id) {
        const existing = taskSubmissions.find(item => item.student_id === currentUser.id);
        submitArea = `<form class="submissionForm dash-form" data-homework-id="${esc(task.id)}" data-submission-id="${esc(existing?.id || '')}" data-existing-attachment="${esc(existing?.attachment_url || '')}">
          <label class="wide">Ваш ответ<textarea name="answer" rows="3" placeholder="Введите ответ или комментарий">${esc(existing?.answer || '')}</textarea></label>
          <label class="wide">Прикрепить файл<input name="attachment" type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"></label>
          <div class="wide"><button class="small-action primary" type="submit">${existing ? 'Обновить ответ' : 'Отправить на проверку'}</button></div></form>`;
      }
      const submissionRows = taskSubmissions.map(item => `<div class="data-row"><div><b>Работа ученика</b><small>${esc(item.answer || 'Файл без текстового ответа')} · отправлено ${esc(fmtDate(item.submitted_at))}${item.teacher_feedback ? `<br>Комментарий: ${esc(item.teacher_feedback)}` : ''}</small></div><span class="pill">${item.grade == null ? 'На проверке' : `Оценка ${esc(item.grade)}`}</span></div>`).join('');
      taskCards.push(`<section class="content-card"><h3>${esc(task.title)}</h3><p>${esc(task.description || '')}</p><small>${esc(personName(task.student_id, 'Ученик'))} · Срок: ${esc(fmtDate(task.due_date))} · ${esc(subjectName(task.subject_id))}</small><div class="file-link">${fileLink}</div>${submitArea}${teacherMode ? `<div class="submission-list">${submissionRows || '<p class="form-note">Работы пока не отправлены.</p>'}${taskSubmissions.map(item => `<form class="gradeForm dash-form" data-submission-id="${esc(item.id)}"><label>Оценка (0–100)<input type="number" name="grade" min="0" max="100" step="0.01" value="${item.grade ?? ''}"></label><label>Комментарий преподавателя<input name="feedback" value="${esc(item.teacher_feedback || '')}"></label><div class="wide"><button class="small-action" type="submit">Сохранить проверку</button></div></form>`).join('')}</div>` : ''}</section>`);
    }
    root.innerHTML = heading('Домашние задания', 'Учителя выдают задания по имени ученика. Ученики отправляют ответы здесь.') + createForm + (taskCards.join('') || empty('Домашних заданий пока нет.'));

    $('#homeworkForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const payload = {
        student_id: data.get('student_id'),
        teacher_id: isAdmin() ? data.get('teacher_id') : currentUser.id,
        subject_id: data.get('subject_id'),
        title: String(data.get('title')).trim(),
        description: data.get('description') || null,
        due_date: data.get('due_date') || null
      };
      if (!payload.student_id || (isAdmin() && !payload.teacher_id)) { notify('Выберите ученика и преподавателя.', true); return; }
      const { data: created, error } = await db.from('homework').insert(payload).select('id').single();
      if (error) { notify(error.message, true); return; }
      const file = data.get('attachment');
      if (file && file.size) {
        try {
          const folder = isAdmin() ? payload.teacher_id : currentUser.id;
          const path = `materials/${folder}/${created.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
          const filePath = await uploadFile(file, path);
          const { error: updateError } = await db.from('homework').update({ attachment_url: filePath }).eq('id', created.id);
          if (updateError) throw updateError;
        } catch (uploadError) { notify(`Задание создано, но файл не загружен: ${uploadError.message}`, true); return; }
      }
      notify('Домашнее задание выдано.');
      renderSection('homework');
    });

    $$('.submissionForm').forEach(form => form.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const homeworkId = event.currentTarget.dataset.homeworkId;
      let attachmentPath = null;
      try {
        const file = fd.get('attachment');
        if (file && file.size) {
          const path = `homework/${currentUser.id}/${homeworkId}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
          attachmentPath = await uploadFile(file, path);
        }
        const existingId = event.currentTarget.dataset.submissionId;
        let result;
        if (existingId) {
          result = await db.rpc('update_homework_submission', {
            _submission_id: existingId,
            _answer: fd.get('answer') || '',
            _attachment_url: attachmentPath || event.currentTarget.dataset.existingAttachment || null
          });
        } else {
          result = await db.from('homework_submissions').insert({
            homework_id: homeworkId, student_id: currentUser.id,
            answer: fd.get('answer') || '', attachment_url: attachmentPath
          });
        }
        if (result.error) throw result.error;
        notify('Ответ отправлен.');
        renderSection('homework');
      } catch (error) { notify(error.message, true); }
    }));

    $$('.gradeForm').forEach(form => form.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const gradeValue = fd.get('grade');
      const { error } = await db.rpc('grade_homework_submission', {
        _submission_id: event.currentTarget.dataset.submissionId,
        _feedback: fd.get('feedback') || null,
        _grade: gradeValue === '' ? null : Number(gradeValue)
      });
      if (error) notify(error.message, true); else { notify('Проверка сохранена.'); renderSection('homework'); }
    }));
  }

  async function renderGrades(root) {
    const grades = await rows('grades');
    let form = '';
    if (isTeacher() || isAdmin()) {
      const students = await getAssignableStudents();
      const teachers = isAdmin() ? await getAssignableTeachers() : [];
      if (!subjectsCache.length) await getSubjects();
      form = foldCard('Выставить оценку', `<form id="gradeCreateForm" class="dash-form">
        ${personSelect('Ученик', 'student_id', students, 'Выберите ученика')}
        ${isAdmin() ? personSelect('Преподаватель', 'teacher_id', teachers, 'Выберите преподавателя') : ''}
        <label>Предмет<select name="subject_id" required>${subjectOptions()}</select></label>
        <label>Оценка (0–100)<input type="number" name="grade" min="0" max="100" step="0.01" required></label>
        <label class="wide">Комментарий<textarea name="comment" rows="2" placeholder="Что получилось хорошо и над чем поработать"></textarea></label>
        <div class="wide"><button class="small-action primary" type="submit">Сохранить оценку</button></div></form>`);
    }
    root.innerHTML = heading('Результаты', 'Здесь собраны оценки и комментарии преподавателей.') + form + tableList(grades.map(item => {
      const studentLine = (isParent() || isAdmin()) ? `${esc(personName(item.student_id, 'Ученик'))} · ` : '';
      return `<div class="data-row"><div><b>${esc(subjectName(item.subject_id))}</b><small>${studentLine}${esc(item.comment || 'Без комментария')} · ${esc(fmtDay(item.created_at))}</small></div><span class="pill">${esc(item.grade)} / 100</span></div>`;
    }));
    $('#gradeCreateForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const payload = {
        student_id: fd.get('student_id'),
        teacher_id: isAdmin() ? fd.get('teacher_id') : currentUser.id,
        subject_id: fd.get('subject_id'), grade: Number(fd.get('grade')),
        comment: fd.get('comment') || null
      };
      if (!payload.student_id || (isAdmin() && !payload.teacher_id)) { notify('Выберите ученика и преподавателя.', true); return; }
      const { error } = await db.from('grades').insert(payload);
      if (error) notify(error.message, true); else { notify('Оценка добавлена.'); renderSection('grades'); }
    });
  }

  async function renderAttendance(root) {
    if (window.NGPatch?.renderAttendance) return window.NGPatch.renderAttendance(ngApi(), root);
    const attendance = await rows('attendance');
    const lessons = await rows('lessons', 'starts_at');
    const form = (isTeacher() || isAdmin()) ? foldCard('Отметить посещаемость', `<form id="attendanceForm" class="dash-form">
      <label class="wide">Занятие<select name="lesson_id" required><option value="">Выберите занятие</option>${lessons.map(item => `<option value="${esc(item.id)}">${esc(fmtDate(item.starts_at))} · ${esc(subjectName(item.subject_id))} · ${esc(personName(item.student_id, 'Ученик'))}</option>`).join('')}</select></label>
      <label>Статус<select name="status"><option value="present">Присутствовал</option><option value="absent">Отсутствовал</option><option value="late">Опоздал</option><option value="excused">Освобождён</option></select></label>
      <label>Комментарий<input name="comment" placeholder="Необязательно"></label>
      <div class="wide"><button class="small-action primary" type="submit">Сохранить отметку</button></div></form>`) : '';
    root.innerHTML = heading('Посещаемость', 'Выберите занятие — ученик и преподаватель определятся автоматически.') + form + tableList(attendance.map(item => {
      const lesson = lessons.find(entry => entry.id === item.lesson_id);
      return `<div class="data-row"><div><b>${esc(statusNames[item.status] || item.status)}</b><small>${esc(subjectName(lesson?.subject_id))} · ${(isAdmin() || isParent()) ? `${esc(personName(item.student_id, 'Ученик'))} · ` : ''}${esc(fmtDay(item.created_at))} · ${esc(item.comment || '')}</small></div></div>`;
    }));
    $('#attendanceForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const lesson = lessons.find(item => item.id === fd.get('lesson_id'));
      if (!lesson) { notify('Выберите занятие из списка.', true); return; }
      const { error } = await db.from('attendance').insert({
        lesson_id: lesson.id, student_id: lesson.student_id,
        status: fd.get('status'), comment: fd.get('comment') || null
      });
      if (error) notify(error.message, true); else { notify('Посещаемость сохранена.'); renderSection('attendance'); }
    });
  }

  async function renderSubscriptions(root) {
    const subscriptions = await rows('subscriptions', 'purchased_at');
    let adminForm = '';
    if (isAdmin()) {
      const students = await getAssignableStudents();
      if (!subjectsCache.length) await getSubjects();
      adminForm = foldCard('Добавить абонемент', `<form id="subscriptionForm" class="dash-form">
        ${personSelect('Ученик', 'student_id', students, 'Выберите ученика')}
        <label>Предмет<select name="subject_id" required>${subjectOptions()}</select></label>
        <label>Всего занятий<input name="total_lessons" type="number" min="1" value="8" required></label>
        <label>Осталось занятий<input name="remaining_lessons" type="number" min="0" value="8" required></label>
        <label>Действует до<input name="expires_at" type="date"></label>
        <div class="wide"><button class="small-action primary" type="submit">Создать абонемент</button></div></form>`);
    }
    const subscriptionCards = subscriptions.map(item => `<div class="data-row"><div><b>${esc(subjectName(item.subject_id))}</b><small>${esc(personName(item.student_id, 'Ученик'))} · ${esc(item.remaining_lessons)} из ${esc(item.total_lessons)} занятий · до ${esc(fmtDay(item.expires_at))}</small></div><span class="pill">${esc(statusNames[item.status] || item.status)}</span></div>`);
    root.innerHTML = heading('Абонементы', 'Остаток занятий и сроки действия.') + adminForm + tableList(subscriptionCards);
    $('#subscriptionForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const { error } = await db.from('subscriptions').insert({
        student_id: fd.get('student_id'), subject_id: fd.get('subject_id'),
        total_lessons: Number(fd.get('total_lessons')), remaining_lessons: Number(fd.get('remaining_lessons')),
        expires_at: fd.get('expires_at') || null, status: 'active'
      });
      if (error) notify(error.message, true); else { notify('Абонемент добавлен.'); renderSection('subscriptions'); }
    });
    if (window.NGPatch?.afterSubscriptions) await window.NGPatch.afterSubscriptions(ngApi(), root);
  }

  async function renderTests(root) {
    const tests = await rows('tests');
    const results = await rows('test_results', 'completed_at');
    let adminTeacherForms = '';
    if (isTeacher() || isAdmin()) {
      if (!subjectsCache.length) await getSubjects();
      const teachers = isAdmin() ? await getAssignableTeachers() : [];
      const testOptions = `<option value="">Выберите черновик</option>${tests.filter(item => !item.is_published && (isAdmin() || item.teacher_id === currentUser.id)).map(item => `<option value="${esc(item.id)}">${esc(item.title)} · ${esc(subjectName(item.subject_id))}</option>`).join('')}`;
      adminTeacherForms = foldCard('Создать тест', `<form id="testCreateForm" class="dash-form">
        <label>Предмет<select name="subject_id" required>${subjectOptions()}</select></label>
        ${isAdmin() ? personSelect('Преподаватель', 'teacher_id', teachers, 'Выберите преподавателя') : ''}
        <label>Название<input name="title" required placeholder="Например, Проверка Unit 3"></label>
        <label class="wide">Описание<textarea name="description" rows="2"></textarea></label>
        <div class="wide"><button class="small-action primary">Создать тест</button></div></form>`) +
        foldCard('Добавить вопрос', `<form id="questionCreateForm" class="dash-form">
        <label class="wide">Тест<select name="test_id" required>${testOptions}</select></label>
        <label>Баллы за вопрос<input name="points" type="number" min="1" value="1" required></label>
        <label class="wide">Вопрос<textarea name="question" rows="2" required></textarea></label>
        <label class="wide">Варианты ответа (каждый с новой строки)<textarea name="options" rows="4" required></textarea></label>
        <label class="wide">Правильный вариант<select name="correct_answer" required><option value="">Сначала заполните варианты ответа</option></select></label>
        <div class="wide"><button class="small-action primary">Добавить вопрос</button></div></form>`);
    }
    const testRows = tests.map(item => `<div class="data-row"><div><b>${esc(item.title)}</b><small>${esc(subjectName(item.subject_id))} · ${esc(item.description || '')}</small></div><div><span class="pill">${item.is_published ? 'Опубликован' : 'Черновик'}</span>${(isTeacher() || isAdmin()) && !item.is_published && (isAdmin() || item.teacher_id === currentUser.id) ? ` ${actionButton('Опубликовать', 'publish-test', `data-test-id="${esc(item.id)}"`)}` : ''}${isStudent() && item.is_published ? ` ${actionButton('Пройти тест', 'take-test', `data-test-id="${esc(item.id)}"`)}` : ''}</div></div>`);
    const resultsRows = results.map(item => {
      const test = tests.find(testItem => testItem.id === item.test_id);
      return `<div class="data-row"><div><b>${esc(test?.title || 'Результат теста')}</b><small>${esc(fmtDate(item.completed_at))}</small></div><span class="pill">${esc(item.score)}%</span></div>`;
    });
    root.innerHTML = heading('Тесты', 'Создавайте тесты, добавляйте вопросы и публикуйте их для учеников.') + adminTeacherForms + card('Список тестов', tableList(testRows)) + card('Результаты', tableList(resultsRows));

    const optionsArea = $('#questionCreateForm [name="options"]');
    const correctSelect = $('#questionCreateForm [name="correct_answer"]');
    optionsArea?.addEventListener('input', () => {
      const options = optionsArea.value.split('\n').map(option => option.trim()).filter(Boolean);
      correctSelect.innerHTML = '<option value="">Выберите правильный ответ</option>' + options.map(option => `<option value="${esc(option)}">${esc(option)}</option>`).join('');
    });

    $('#testCreateForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const payload = {
        subject_id: fd.get('subject_id'),
        teacher_id: isAdmin() ? fd.get('teacher_id') : currentUser.id,
        title: fd.get('title').trim(), description: fd.get('description') || null,
        is_published: false
      };
      if (isAdmin() && !payload.teacher_id) { notify('Выберите преподавателя.', true); return; }
      const { error } = await db.from('tests').insert(payload);
      if (error) notify(error.message, true); else { notify('Черновик теста создан. Теперь выберите его в форме добавления вопроса.'); renderSection('tests'); }
    });
    $('#questionCreateForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const options = String(fd.get('options')).split('\n').map(option => option.trim()).filter(Boolean);
      const correct = String(fd.get('correct_answer')).trim();
      if (!fd.get('test_id')) { notify('Выберите тест.', true); return; }
      if (options.length < 2 || !options.includes(correct)) { notify('Выберите правильный ответ из списка вариантов.', true); return; }
      const { data: question, error } = await db.from('test_questions').insert({
        test_id: fd.get('test_id'), question: fd.get('question').trim(), options,
        points: Number(fd.get('points'))
      }).select('id').single();
      if (error) { notify(error.message, true); return; }
      const { error: keyError } = await db.from('test_question_keys').insert({ question_id: question.id, correct_answer: correct });
      if (keyError) notify(`Вопрос создан, но правильный ответ не сохранён: ${keyError.message}`, true);
      else { notify('Вопрос добавлен.'); renderSection('tests'); }
    });

    root.querySelectorAll('[data-action="publish-test"]').forEach(button => button.addEventListener('click', async () => {
      const { error } = await db.from('tests').update({ is_published: true }).eq('id', button.dataset.testId);
      if (error) notify(error.message, true); else { notify('Тест опубликован.'); renderSection('tests'); }
    }));
    root.querySelectorAll('[data-action="take-test"]').forEach(button => button.addEventListener('click', () => openTest(button.dataset.testId, root)));
  }

  async function openTest(testId, root) {
    const { data: questions, error } = await db.from('test_questions').select('id,question,options,points').eq('test_id', testId);
    if (error) { notify(error.message, true); return; }
    if (!questions?.length) { notify('В этом тесте пока нет вопросов.', true); return; }
    const questionMarkup = questions.map((question, index) => {
      let options = question.options;
      if (typeof options === 'string') { try { options = JSON.parse(options); } catch { options = []; } }
      if (!Array.isArray(options)) options = [];
      return `<fieldset class="test-question"><legend>${index + 1}. ${esc(question.question)} (${esc(question.points)} б.)</legend>${options.map((option, optionIndex) => `<label class="test-option"><input type="radio" name="q_${esc(question.id)}" value="${esc(option)}" required><span>${esc(option)}</span></label>`).join('')}</fieldset>`;
    }).join('');
    const runner = document.createElement('section');
    runner.className = 'content-card test-runner';
    runner.innerHTML = `<h3>Прохождение теста</h3><form id="testAttemptForm">${questionMarkup}<button class="small-action primary" type="submit">Отправить ответы</button></form>`;
    root.appendChild(runner);
    runner.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#testAttemptForm', runner).addEventListener('submit', async event => {
      event.preventDefault();
      const answers = {};
      questions.forEach(question => { const selected = $(`input[name="q_${CSS.escape(question.id)}"]:checked`, runner); if (selected) answers[question.id] = selected.value; });
      const { data, error: submitError } = await db.rpc('submit_test', { _test_id: testId, _answers: answers });
      if (submitError) notify(submitError.message, true); else { notify(`Тест завершён. Результат: ${data}%`); renderSection('tests'); }
    });
  }

  async function renderMessages(root) {
    const memberships = await db.from('conversation_members').select('conversation_id,user_id').eq('user_id', currentUser.id);
    if (memberships.error) throw memberships.error;
    const ids = (memberships.data || []).map(item => item.conversation_id);
    const convData = ids.length ? await db.from('conversations').select('id,title,created_at').in('id', ids).order('created_at', { ascending: false }) : { data: [], error: null };
    if (convData.error) throw convData.error;
    const conversations = convData.data || [];
    const profiles = await getProfiles();
    const contacts = profiles.filter(person => person.id !== currentUser.id);
    const createForm = foldCard('Написать человеку', `<form id="createChatForm" class="dash-form">
      ${personSelect('Кому написать', 'other_user_id', contacts, 'Выберите человека', true)}
      <label class="wide">Тема переписки<input name="title" placeholder="Например, Английский язык"></label>
      <div class="wide"><button class="small-action primary">Начать переписку</button></div></form>
      <p class="form-note">В списке отображаются имена пользователей. Доступ к переписке проверяется автоматически.</p>`);
    const chatRows = conversations.map(item => `<div class="data-row"><div><b>${esc(item.title || 'Личная переписка')}</b><small>${esc(fmtDay(item.created_at))}</small></div>${actionButton('Открыть', 'open-chat', `data-chat-id="${esc(item.id)}"`)}</div>`);
    root.innerHTML = heading('Сообщения', 'Выберите человека по имени — никакие ID не нужны.') + createForm + card('Мои чаты', tableList(chatRows));
    $('#createChatForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      if (!fd.get('other_user_id')) { notify('Выберите собеседника.', true); return; }
      const { data, error } = await db.rpc('create_conversation', { _other_user_id: fd.get('other_user_id'), _title: fd.get('title') || null });
      if (error) notify(error.message, true); else { notify('Переписка создана.'); currentChatId = data; renderSection('messages'); }
    });
    root.querySelectorAll('[data-action="open-chat"]').forEach(button => button.addEventListener('click', () => openChat(button.dataset.chatId, root)));
    if (currentChatId && ids.includes(currentChatId)) await openChat(currentChatId, root);
  }

  async function openChat(chatId, root) {
    currentChatId = chatId;
    await db.rpc('mark_conversation_read', { _conversation_id: chatId });
    const { data: messages, error } = await db.from('messages').select('id,sender_id,content,created_at,is_read').eq('conversation_id', chatId).order('created_at');
    if (error) { notify(error.message, true); return; }
    const panel = document.createElement('section');
    panel.className = 'content-card chat-panel';
    panel.innerHTML = `<h3>Переписка</h3><div class="chat-messages">${(messages || []).map(item => `<div class="chat-message ${item.sender_id === currentUser.id ? 'mine' : ''}"><p>${esc(item.content)}</p><small>${esc(fmtDate(item.created_at))}</small></div>`).join('') || '<p class="form-note">Сообщений пока нет.</p>'}</div><form id="sendMessageForm" class="dash-form"><label class="wide">Сообщение<textarea name="content" rows="2" maxlength="5000" required></textarea></label><div class="wide"><button class="small-action primary">Отправить</button></div></form>`;
    root.querySelector('.chat-panel')?.remove();
    root.appendChild(panel);
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#sendMessageForm', panel).addEventListener('submit', async event => {
      event.preventDefault();
      const content = new FormData(event.currentTarget).get('content');
      const { error: sendError } = await db.rpc('send_message', { _conversation_id: chatId, _content: content });
      if (sendError) notify(sendError.message, true); else { notify('Сообщение отправлено.'); await openChat(chatId, root); }
    });
  }

  async function renderApplications(root) {
    if (!isAdmin()) { root.innerHTML = heading('Заявки') + empty('Раздел доступен администратору.'); return; }
    const applications = await rows('applications');
    const content = applications.map(item => `<div class="data-row application-row"><div><b>${esc(item.full_name)} · ${esc(subjectName(item.subject_id))}</b><small>${esc(item.email)} · ${esc(item.phone)} · возраст: ${esc(item.age ?? '—')}<br>Цель: ${esc(item.goal || '—')} · Уровень: ${esc(item.level || '—')}<br>${esc(item.message || '')}</small></div><div><span class="pill">${esc(statusNames[item.status] || item.status)}</span><select data-app-status="${esc(item.id)}"><option value="new" ${item.status === 'new' ? 'selected' : ''}>Новая</option><option value="contacted" ${item.status === 'contacted' ? 'selected' : ''}>Связались</option><option value="approved" ${item.status === 'approved' ? 'selected' : ''}>Одобрена</option><option value="rejected" ${item.status === 'rejected' ? 'selected' : ''}>Отклонена</option></select></div></div>`);
    root.innerHTML = heading('Заявки на обучение', 'Обращения, отправленные через форму на сайте.') + tableList(content);
    $$('[data-app-status]').forEach(select => select.addEventListener('change', async () => {
      const { error } = await db.from('applications').update({ status: select.value }).eq('id', select.dataset.appStatus);
      if (error) notify(error.message, true); else notify('Статус заявки обновлён.');
    }));
  }

  async function renderManagement(root) {
    if (!isAdmin()) { root.innerHTML = heading('Люди и настройки') + empty('Раздел доступен администратору.'); return; }
    const [profiles, subjects, guardians, teacherSubjects] = await Promise.all([
      getProfiles(true), rows('subjects', 'name'), rows('student_guardians', null), rows('teacher_subjects', null)
    ]);
    let parentRequests = [];
    let parentRequestsAvailable = true;
    const parentRequestResult = await db.from('ng_parent_requests').select('*').order('created_at', { ascending: false }).limit(50);
    if (parentRequestResult.error) parentRequestsAvailable = false;
    else parentRequests = parentRequestResult.data || [];
    const students = profilesByRole(profiles, 'student');
    const parents = profilesByRole(profiles, 'parent');
    const teachers = profilesByRole(profiles, 'teacher');
    const createUserForm = foldCard('Добавить нового человека', `<form id="createUserForm" class="dash-form">
      <label>Имя и фамилия<input name="full_name" required placeholder="Например, Анна Иванова"></label>
      <label>Электронная почта<input type="email" name="email" required placeholder="name@example.com"></label>
      <label>Временный пароль (необязательно)<input type="password" name="password" minlength="12" maxlength="128" autocomplete="new-password" placeholder="Оставьте пустым — создадим автоматически"></label>
      <label>Роль<select name="role"><option value="student">Ученик</option><option value="parent">Родитель</option><option value="teacher">Преподаватель</option></select></label>
      <label class="wide">Телефон (необязательно)<input name="phone" placeholder="+7 ..."></label>
      <div class="wide"><button class="small-action primary" type="submit">Создать аккаунт</button></div></form>
      <p class="form-note">Оставьте пароль пустым — система создаст временный. После создания вы сможете скопировать его и передать человеку лично. Письмо не отправляется.</p>`, true, 'Создать ученика, родителя или преподавателя');
    const roleForm = foldCard('Назначить или изменить роль', `<form id="roleForm" class="dash-form">
      ${personSelect('Кого настраиваем', 'user_id', profiles.filter(person => person.id !== currentUser.id), 'Начните вводить имя')}
      <label>Роль<select name="role"><option value="student">Ученик</option><option value="parent">Родитель</option><option value="teacher">Преподаватель</option><option value="admin">Администратор</option></select></label>
      <div class="wide"><button class="small-action primary">Сохранить</button></div></form><p class="form-note">Выберите человека по имени. Технические идентификаторы не нужны.</p>`, false, 'Изменить доступ');
    const guardianForm = foldCard('Привязать родителя к ребёнку', `<form id="guardianForm" class="dash-form">
      ${personSelect('Родитель', 'guardian_id', parents, 'Выберите родителя')}
      ${personSelect('Ребёнок', 'student_id', students, 'Выберите ученика')}
      <div class="wide"><button class="small-action primary">Связать аккаунты</button></div></form>`, false, 'Настроить семейный доступ');
    const teacherSubjectForm = foldCard('Назначить предмет преподавателю', `<form id="teacherSubjectForm" class="dash-form">
      ${personSelect('Преподаватель', 'teacher_id', teachers, 'Выберите преподавателя')}
      <label>Предмет<select name="subject_id" required>${subjectOptions()}</select></label>
      <div class="wide"><button class="small-action primary">Сохранить назначение</button></div></form>`, false, 'Распределить предметы');
    const subjectForm = foldCard('Добавить новый предмет', `<form id="subjectForm" class="dash-form"><label>Название предмета<input name="name" required placeholder="Например, Английский язык"></label><label>Описание<input name="description" placeholder="Необязательно"></label><div class="wide"><button class="small-action primary">Добавить предмет</button></div></form>`, false, 'Добавить направление');
    const profileRows = await Promise.all(profiles.map(async item => {
      const initials = (item.full_name || 'NG').split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
      const avatar = item.avatar_url ? await signedUrl(item.avatar_url) : null;
      const avatarMarkup = avatar
        ? `<img class="person-avatar person-avatar-image" src="${esc(avatar)}" alt="Фото ${esc(item.full_name || 'пользователя')}" loading="lazy">`
        : `<span class="person-avatar">${esc(initials)}</span>`;
      return `<div class="data-row person-row" data-person-row data-person-search="${esc(`${item.full_name || ''} ${roleNames[item.role] || item.role} ${item.phone || ''}`.toLowerCase())}"><div class="person-summary">${avatarMarkup}<span><b>${esc(item.full_name || 'Без имени')}</b><small>${esc(roleNames[item.role] || item.role)} · ${esc(item.phone || 'телефон не указан')}</small></span></div><span class="pill">${esc(roleNames[item.role] || item.role)}</span></div>`;
    }));
    const subjectRows = subjects.map(item => `<div class="data-row"><div><b>${esc(item.name)}</b><small>${esc(item.description || 'Учебное направление')}</small></div></div>`);
    const guardianRows = guardians.map(item => `<div class="data-row"><div><b>${esc(personName(item.guardian_id, 'Родитель'))} → ${esc(personName(item.student_id, 'Ученик'))}</b><small>Семейная связь</small></div><span class="pill">Связаны</span></div>`);
    const teacherSubjectRows = teacherSubjects.map(item => `<div class="data-row"><div><b>${esc(personName(item.teacher_id, 'Преподаватель'))}</b><small>${esc(subjectName(item.subject_id))}</small></div></div>`);
    const parentRequestRows = parentRequests.map(request => {
      const details = `<div><b>${esc(personName(request.guardian_id, 'Родитель'))}</b><small>Ребёнок: ${esc(request.child_full_name)} · ${esc(fmtDay(request.created_at))}</small></div>`;
      if (request.status !== 'pending') return `<div class="parent-request-row">${details}<span class="pill">${esc(statusNames[request.status] || request.status)}</span></div>`;
      return `<div class="parent-request-row">${details}<div class="parent-request-actions"><select data-parent-student="${esc(request.id)}">${personOptions(students, 'Выберите ребёнка')}</select><button class="small-action primary" data-parent-approve="${esc(request.id)}">Подтвердить</button><button class="small-action" data-parent-reject="${esc(request.id)}">Отклонить</button></div></div>`;
    });
    const parentRequestsCard = parentRequestsAvailable
      ? card(`Заявки родителей · ${parentRequests.filter(item => item.status === 'pending').length} ожидают`, tableList(parentRequestRows))
      : card('Регистрация родителей', empty('Чтобы видеть заявки и подтверждать семейную связь, один раз выполните SQL-файл supabase/ng-parent-registration.sql из новой сборки.'));
    root.innerHTML = heading('Люди и настройки', 'Основные действия находятся ниже. Выбирайте людей по имени — без копирования кодов.') +
      `<div class="management-intro"><span class="management-intro-icon">♧</span><div><b>Управление без сложностей</b><small>Сначала выберите нужное действие, затем заполните короткую форму. Изменения применяются сразу.</small></div></div>` +
      `<div class="management-grid">${createUserForm}${roleForm}${guardianForm}${teacherSubjectForm}${subjectForm}</div>` +
      card(`Пользователи · ${profiles.length}`, `<label class="search-people-label">Найти человека<input type="search" id="profileSearch" placeholder="Введите имя или роль"></label><div class="data-list" id="profilesList">${profileRows.join('') || empty('Пользователей пока нет.')}</div><p class="form-note" id="profileSearchEmpty" hidden>Ничего не найдено. Попробуйте другое имя.</p>`) +
      parentRequestsCard + card('Родители и дети', tableList(guardianRows)) +
      card('Предметы преподавателей', tableList(teacherSubjectRows)) +
      card('Учебные направления', tableList(subjectRows));

    $$('[data-parent-approve]').forEach(button => button.addEventListener('click', async () => {
      const requestId = button.dataset.parentApprove;
      const studentId = $(`[data-parent-student="${CSS.escape(requestId)}"]`)?.value;
      if (!studentId) { notify('Сначала выберите ребёнка из списка.', true); return; }
      const { error } = await db.rpc('ng_admin_resolve_parent_request', { p_request_id: requestId, p_student_id: studentId, p_approve: true, p_comment: null });
      if (error) notify(error.message, true); else { notify('Родитель связан с ребёнком.'); renderSection('management'); }
    }));
    $$('[data-parent-reject]').forEach(button => button.addEventListener('click', async () => {
      const requestId = button.dataset.parentReject;
      const { error } = await db.rpc('ng_admin_resolve_parent_request', { p_request_id: requestId, p_student_id: null, p_approve: false, p_comment: null });
      if (error) notify(error.message, true); else { notify('Заявка отклонена.'); renderSection('management'); }
    }));
    $('#profileSearch')?.addEventListener('input', event => {
      const query = event.currentTarget.value.trim().toLocaleLowerCase('ru');
      let visible = 0;
      $$('[data-person-row]').forEach(row => {
        const match = row.dataset.personSearch.includes(query);
        row.hidden = !match;
        if (match) visible++;
      });
      $('#profileSearchEmpty').hidden = visible > 0;
    });
    $('#createUserForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const button = $('button[type="submit"]', event.currentTarget);
      button.disabled = true;
      button.textContent = 'Создаём аккаунт…';
      try {
        const { data, error } = await db.functions.invoke('ng-admin-create-user', {
          body: {
            full_name: String(fd.get('full_name') || '').trim(),
            email: String(fd.get('email') || '').trim(),
            password: String(fd.get('password') || ''),
            role: String(fd.get('role') || 'student'),
            phone: String(fd.get('phone') || '').trim() || null
          }
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        profilesCache = null;
        notify('Аккаунт создан. Передайте человеку почту и временный пароль.');
        await renderSection('management');
        if (data?.temporary_password) {
          const box = document.createElement('section');
          box.className = 'temp-credential-box';
          box.innerHTML = `<div><b>Временный пароль создан</b><small>Сохраните его сейчас и передайте человеку лично. Повторно показать этот пароль система не сможет.</small></div><code id="createdTemporaryPassword"></code><button class="small-action primary" type="button" id="copyCreatedPassword">Скопировать пароль</button>`;
          $('#dashboardContent').prepend(box);
          $('#createdTemporaryPassword').textContent = data.temporary_password;
          $('#copyCreatedPassword').addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(data.temporary_password); notify('Пароль скопирован.'); }
            catch { const range = document.createRange(); range.selectNodeContents($('#createdTemporaryPassword')); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); notify('Выделите пароль и скопируйте его сочетанием Ctrl+C.'); }
          });
        }
      } catch (error) {
        const message = error?.message || 'Не удалось создать аккаунт.';
        if (/Function not found|not found|404/i.test(message)) {
          notify('Сначала нужно установить серверную функцию ng-admin-create-user. Она есть в папке supabase/functions новой сборки.', true);
        } else notify(message, true);
        button.disabled = false;
        button.textContent = 'Создать аккаунт';
      }
    });
    $('#subjectForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const { error } = await db.from('subjects').insert({ name: fd.get('name').trim(), description: fd.get('description') || null });
      if (error) notify(error.message, true); else { notify('Предмет добавлен.'); await getSubjects(); renderSection('management'); }
    });
    $('#roleForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      if (!fd.get('user_id')) { notify('Выберите человека.', true); return; }
      const { error } = await db.rpc('admin_set_profile_role', { _user_id: fd.get('user_id'), _role: fd.get('role') });
      if (error) notify(error.message, true); else { profilesCache = null; notify('Роль обновлена.'); renderSection('management'); }
    });
    $('#guardianForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      if (!fd.get('student_id') || !fd.get('guardian_id')) { notify('Выберите родителя и ребёнка.', true); return; }
      const { error } = await db.from('student_guardians').insert({ student_id: fd.get('student_id'), guardian_id: fd.get('guardian_id') });
      if (error) notify(error.message, true); else { notify('Родитель связан с ребёнком.'); renderSection('management'); }
    });
    $('#teacherSubjectForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      if (!fd.get('teacher_id')) { notify('Выберите преподавателя.', true); return; }
      const { error } = await db.from('teacher_subjects').insert({ teacher_id: fd.get('teacher_id'), subject_id: fd.get('subject_id') });
      if (error) notify(error.message, true); else { notify('Предмет назначен преподавателю.'); renderSection('management'); }
    });
    if (window.NGPatch?.afterManagement) await window.NGPatch.afterManagement(ngApi(), root);
  }

  const rub = value => `${new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0))} ₽`;

  function paymentStatusLabel(status) {
    const labels = {
      pending: 'Ожидает оплаты', awaiting_receipt: 'Ожидает чек', receipt_submitted: 'Чек на проверке',
      paid: 'Оплачено', rejected: 'Чек отклонён', cancelled: 'Отменён', failed: 'Ошибка оплаты'
    };
    return labels[status] || status || '—';
  }

  async function getPaymentChildren() {
    if (isStudent()) return [{ id: currentUser.id, full_name: currentProfile.full_name || 'Я' }];
    const profiles = await getProfiles();
    return profiles.filter(person => person.role === 'student');
  }

  async function renderPaymentsPreview(root) {
    const packages = [
      { count: 4, title: 'Абонемент на 4 занятия', tag: 'Для начала' },
      { count: 8, title: 'Абонемент на 8 занятий', tag: 'Популярный' },
      { count: 12, title: 'Абонемент на 12 занятий', tag: 'Выгодный' },
    ];
    const paymentStatus = `<div class="finance-preview-banner finance-maintenance-banner" role="status" aria-live="polite"><span class="finance-preview-icon" aria-hidden="true">🛠</span><div><b>Раздел оплаты временно на технических работах</b><small>Мы настраиваем приём платежей, банковские переводы и чеки. Пока можно ознакомиться с вариантами оплаты, но провести платёж или создать реальный заказ нельзя. Деньги не списываются.</small></div><span class="maintenance-status-pill"><span aria-hidden="true">●</span> ТЕХРАБОТЫ</span></div>`;
    if (isAdmin()) {
      root.innerHTML = heading('Оплата и финансы', 'Цены, абонементы, скидки и платежи NG Education. Раздел временно на технических работах.') + paymentStatus +
        `<div class="finance-preview-grid finance-admin-preview-grid">
          <article class="finance-preview-card"><span>01</span><div class="finance-preview-icon">◷</div><h3>Отдельные занятия</h3><p>Цена за один урок. Можно оплатить сразу любое количество занятий.</p><strong>Цена задаётся вами</strong><button class="small-action" disabled>🛠 Технические работы</button></article>
          <article class="finance-preview-card featured"><span>02</span><div class="finance-preview-icon">▤</div><h3>Абонементы</h3><p>Отдельные тарифы на 4, 8 и 12 уроков. Вы задаёте цену каждого пакета.</p><strong>4 · 8 · 12 занятий</strong><button class="small-action" disabled>🛠 Технические работы</button></article>
          <article class="finance-preview-card"><span>03</span><div class="finance-preview-icon">✦</div><h3>Скидки и акции</h3><p>Вы выбираете процент, даты, условия и кому доступна акция.</p><strong>5% · 10% · 15% или свой процент</strong><button class="small-action" disabled>🛠 Технические работы</button></article>
        </div>` +
        card('Будущие настройки тарифов', `<div class="finance-admin-settings-list"><div class="data-row"><div><b>Одно занятие</b><small>Стоимость одного урока</small></div><span class="pill">Цена не задана</span></div>${packages.map(item => `<div class="data-row"><div><b>${item.title}</b><small>${item.tag} · цену задаёт администратор</small></div><span class="pill">Цена не задана</span></div>`).join('')}<div class="data-row"><div><b>Любое количество</b><small>Стоимость рассчитывается по цене одного занятия</small></div><span class="pill">Гибкий тариф</span></div></div>`) +
        foldCard('Скидки и праздничные предложения', `<p>Вы сможете создать сезонную акцию, выбрать процент скидки и срок её действия. Пользователь увидит размер скидки и итоговую стоимость до оплаты.</p><div class="discount-chips"><span>5%</span><span>10%</span><span>15%</span><span>Свой процент</span></div>`, true, 'Как будут работать скидки') +
        foldCard('Платёжные способы и чеки', `<div class="payment-method-preview"><div><b>Банковская карта и СБП</b><small>Защищённая оплата через Robokassa. После подключения статус оплаты будет обновляться автоматически.</small></div><span class="coming-soon-pill">ТЕХРАБОТЫ</span></div><div class="payment-method-preview"><div><b>Перевод по реквизитам</b><small>Покупатель прикрепит чек или подтверждение перевода. Вы сможете проверить его и принять или отклонить.</small></div><span class="coming-soon-pill">ТЕХРАБОТЫ</span></div><div class="payment-method-preview"><div><b>Чек самозанятого</b><small>Чек направляется через «Мой налог» или фискализацию Robokassa для самозанятых. НДС нет.</small></div><span class="coming-soon-pill">ТЕХРАБОТЫ</span></div>`, false, 'Способы оплаты') +
        card('Как это будет работать', `<ol class="finance-next-steps"><li>Вы задаёте цену за одно занятие и цены абонементов.</li><li>Создаёте скидку, если нужно, и выбираете срок действия.</li><li>Ученик или родитель выбирает услугу и видит итоговую стоимость.</li><li>После оплаты занятия автоматически добавляются на баланс ученика.</li><li>Все платежи и чеки видны вам в одном разделе.</li></ol><p class="form-note">Сейчас это демонстрационный интерфейс: он не принимает деньги и не создаёт фальшивых отметок об оплате.</p>`);
      return;
    }

    let childBlock = '';
    if (isParent()) {
      try {
        const children = await getPaymentChildren();
        childBlock = children.length
          ? card('Кому оплачиваем', `<div class="linked-child-list">${children.map(child => `<div class="linked-child-item"><span class="person-avatar">${esc((child.full_name || 'У').split(/\s+/).slice(0,2).map(part=>part[0]||'').join('').toUpperCase())}</span><div><b>${esc(child.full_name || 'Ученик')}</b><small>Ребёнок связан с вашим аккаунтом</small></div><span class="pill">Подключён</span></div>`).join('')}</div>`)
          : card('Связь с ребёнком', empty('Пока нет привязанного ребёнка. Администратор подтвердит связь — после этого здесь появятся его занятия и оплата.'));
      } catch (_) { childBlock = card('Связь с ребёнком', empty('Не удалось загрузить список детей. Обратитесь к администратору школы.')); }
    }
    const packageCards = packages.map((item, index) => `<article class="finance-preview-card ${index === 1 ? 'featured' : ''}"><span>${String(index + 2).padStart(2,'0')}</span><div class="finance-preview-icon">▤</div><h3>${item.title}</h3><p>${item.tag}. Занятия можно будет использовать по мере посещения.</p><strong>Стоимость сообщит школа</strong><button class="small-action" type="button" disabled>🛠 Техработы</button></article>`).join('');
    root.innerHTML = heading('Оплата и абонементы', 'Выберите подходящий формат занятий. Раздел временно на технических работах — оплата пока недоступна.') + paymentStatus + childBlock +
      `<div class="finance-preview-grid user-finance-cards">
        <article class="finance-preview-card"><span>01</span><div class="finance-preview-icon">◷</div><h3>Одно занятие</h3><p>Оплатите один урок или сразу несколько отдельных занятий.</p><strong>Стоимость сообщит школа</strong><button class="small-action" disabled>🛠 Техработы</button></article>
        ${packageCards}
        <article class="finance-preview-card"><span>05</span><div class="finance-preview-icon">＋</div><h3>Своё количество</h3><p>Выберите ровно столько занятий, сколько вам нужно.</p><label class="custom-lesson-count">Количество занятий<input type="number" min="1" max="100" value="6" disabled></label><strong>Итог рассчитается автоматически</strong><button class="small-action" disabled>🛠 Техработы</button></article>
      </div>` +
      foldCard('Скидки и промокоды', `<p>Перед оплатой можно будет применить действующую скидку NG Education. Итоговая стоимость будет показана с учётом скидки.</p><div class="discount-chips"><span>5%</span><span>10%</span><span>15%</span><span>Праздничные акции</span></div>`, false, 'Посмотреть скидки') +
      foldCard('Как можно будет оплатить', `<div class="payment-method-preview"><div><b>Банковская карта / СБП</b><small>Переход на защищённую страницу Robokassa.</small></div><span class="coming-soon-pill">ТЕХРАБОТЫ</span></div><div class="payment-method-preview"><div><b>Перевод по реквизитам</b><small>После перевода можно будет прикрепить чек или скриншот подтверждения.</small></div><span class="coming-soon-pill">ТЕХРАБОТЫ</span></div><div class="payment-method-preview"><div><b>История платежей</b><small>Все заказы, статусы и документы будут собраны здесь.</small></div><span class="coming-soon-pill">ТЕХРАБОТЫ</span></div>`, false, 'Посмотреть способы оплаты') +
      `<div class="receipt-preview-card"><div><b>Загрузка чека</b><small>После включения переводов здесь появится кнопка прикрепить PDF или фото квитанции.</small></div><label class="receipt-preview-disabled"><input type="file" disabled>🛠 Временно недоступно — технические работы</label></div>`;
  }

  async function renderPayments(root) {
    if (window.NGPatch?.renderPayments) return window.NGPatch.renderPayments(ngApi(), root);
    if (PAYMENT_PREVIEW_MODE) { await renderPaymentsPreview(root); return; }
    const [productsResult, ordersResult, settingsResult, creditsResult] = await Promise.all([
      db.from('ng_payment_products').select('*').order('sort_order').order('name'),
      db.from('ng_payment_orders').select('*').order('created_at', { ascending: false }).limit(80),
      db.from('ng_payment_settings').select('*').eq('id', 1).maybeSingle(),
      db.from('ng_lesson_credits').select('*').order('created_at', { ascending: false }).limit(100)
    ]);
    if (productsResult.error) throw productsResult.error;
    if (ordersResult.error) throw ordersResult.error;
    if (settingsResult.error) throw settingsResult.error;
    if (creditsResult.error) throw creditsResult.error;

    const products = productsResult.data || [];
    const orders = ordersResult.data || [];
    const settings = settingsResult.data || {};
    const credits = creditsResult.data || [];
    const students = isAdmin() ? profilesByRole(await getProfiles(), 'student') : await getPaymentChildren();
    const activeProducts = products.filter(item => item.is_active);
    const balanceForStudent = credits.reduce((sum, item) => sum + Number(item.lessons_remaining || 0), 0);
    const receiptsQuery = isAdmin()
      ? await db.from('ng_payment_receipts').select('*').order('created_at', { ascending: false }).limit(80)
      : { data: [], error: null };
    if (receiptsQuery.error) throw receiptsQuery.error;
    const receipts = receiptsQuery.data || [];
    const receiptByOrder = new Map();
    for (const receipt of receipts) if (!receiptByOrder.has(receipt.order_id)) receiptByOrder.set(receipt.order_id, receipt);

    if (isAdmin()) {
      const teachers = profilesByRole(await getProfiles(), 'teacher');
      if (!subjectsCache.length) await getSubjects();
      const productRows = products.map(item => `<div class="data-row"><div><b>${esc(item.name)}</b><small>${esc(item.product_type === 'custom' ? 'Свободное количество · цена за 1 занятие' : item.product_type === 'package' ? `${item.lessons_count} занятий в абонементе` : 'Одно занятие')} · ${esc(rub(item.price_rub))}${item.subject_id ? ` · ${esc(subjectName(item.subject_id))}` : ''}${item.teacher_id ? ` · ${esc(personName(item.teacher_id, 'Преподаватель'))}` : ''}</small></div><div><span class="pill">${item.is_active ? 'Активен' : 'Выключен'}</span><button class="small-action" data-toggle-product="${esc(item.id)}" data-active="${item.is_active ? 'true' : 'false'}">${item.is_active ? 'Отключить' : 'Включить'}</button></div></div>`);
      const discountData = await db.from('ng_discounts').select('*').order('created_at', { ascending: false }).limit(100);
      if (discountData.error) throw discountData.error;
      const discountRows = (discountData.data || []).map(item => `<div class="data-row"><div><b>${esc(item.code)} · ${esc(item.title)}</b><small>${esc(item.percent)}% · ${esc(item.applies_to === 'all' ? 'Все тарифы' : item.applies_to)} · использован ${esc(item.uses_count || 0)} раз${item.ends_at ? ` · до ${esc(fmtDate(item.ends_at))}` : ''}</small></div><span class="pill">${item.is_active ? 'Активна' : 'Выключена'}</span></div>`);
      const orderRows = orders.map(item => {
        const receipt = receiptByOrder.get(item.id);
        const action = item.status === 'receipt_submitted' && receipt
          ? `<button class="small-action" data-view-receipt="${esc(receipt.storage_path)}">Открыть подтверждение</button> <button class="small-action primary" data-review-payment="${esc(item.id)}" data-approve="true">Подтвердить</button> <button class="small-action" data-review-payment="${esc(item.id)}" data-approve="false">Отклонить</button>`
          : '';
        return `<div class="data-row"><div><b>Заказ №${esc(item.invoice_id)} · ${esc(item.product_name)}</b><small>${esc(personName(item.student_id, 'Ученик'))} · ${esc(fmtDate(item.created_at))} · ${esc(item.lessons_count)} занятий · ${esc(rub(item.amount_rub))}</small></div><div><span class="pill">${esc(paymentStatusLabel(item.status))}</span>${action}</div></div>`;
      });

      root.innerHTML = heading('Финансы NG Education', 'Настройте тарифы, скидки и реквизиты. Платёжные секреты сюда не вводятся.') +
        `<div class="stat-grid"><div class="stat-card"><small>Всего заказов</small><strong>${orders.length}</strong></div><div class="stat-card"><small>Оплачено</small><strong>${orders.filter(x => x.status === 'paid').length}</strong></div><div class="stat-card"><small>Ждут проверки</small><strong>${orders.filter(x => x.status === 'receipt_submitted').length}</strong></div></div>` +
        card('Добавить тариф', `<form id="paymentProductForm" class="dash-form">
          <label>Название тарифа<input name="name" required placeholder="Например, Абонемент на 8 занятий"></label>
          <label>Тип тарифа<select name="product_type"><option value="single">Одно занятие</option><option value="package">Абонемент</option><option value="custom">Свободное количество занятий</option></select></label>
          <label>Занятий в абонементе<input name="lessons_count" type="number" min="2" max="100" value="8"></label>
          <label>Цена в рублях<input name="price_rub" type="number" min="1" step="0.01" required placeholder="Например, 1200"></label>
          <label>Предмет (необязательно)<select name="subject_id"><option value="">Любой предмет</option>${subjectOptions('', false).replace('<option value="">Выберите предмет</option>', '')}</select></label>
          <label>Преподаватель (необязательно)<select name="teacher_id">${personOptions(teachers, 'Любой преподаватель')}</select></label>
          <label class="wide">Описание<input name="description" placeholder="Например, занятие 60 минут"></label>
          <div class="wide"><button class="small-action primary" type="submit">Сохранить тариф</button></div>
        </form><p class="form-note">Для тарифа «Свободное количество» поле цены означает стоимость одного занятия. Для абонемента — цену всего пакета.</p>`) +
        card(`Тарифы · ${products.length}`, tableList(productRows)) +
        card('Создать скидку', `<form id="paymentDiscountForm" class="dash-form">
          <label>Промокод<input name="code" required maxlength="30" placeholder="NEWYEAR10"></label>
          <label>Название акции<input name="title" required placeholder="Новогодняя скидка"></label>
          <label>Размер скидки, %<input name="percent" type="number" min="1" max="90" step="0.5" required placeholder="10"></label>
          <label>Действует на<select name="applies_to"><option value="all">Все тарифы</option><option value="single">Отдельные занятия</option><option value="package">Абонементы</option><option value="custom">Свободное количество</option></select></label>
          <label>Начало акции<input name="starts_at" type="datetime-local"></label>
          <label>Окончание акции<input name="ends_at" type="datetime-local"></label>
          <label>Максимум применений<input name="max_uses" type="number" min="1" placeholder="Без ограничения"></label>
          <div class="wide"><button class="small-action primary" type="submit">Создать скидку</button></div>
        </form>`) + card('Акции и скидки', tableList(discountRows)) +
        card('Реквизиты для ручного перевода', `<form id="transferSettingsForm" class="dash-form">
          <label>Получатель<input name="transfer_recipient" value="${esc(settings.transfer_recipient || '')}" placeholder="ФИО самозанятого"></label>
          <label>Банк<input name="transfer_bank" value="${esc(settings.transfer_bank || '')}" placeholder="Название банка"></label>
          <label>Номер счёта<input name="transfer_account" value="${esc(settings.transfer_account || '')}" placeholder="Номер счёта"></label>
          <label>БИК<input name="transfer_bic" value="${esc(settings.transfer_bic || '')}"></label>
          <label>Корреспондентский счёт<input name="transfer_correspondent_account" value="${esc(settings.transfer_correspondent_account || '')}"></label>
          <label>Телефон для СБП<input name="transfer_phone" value="${esc(settings.transfer_phone || '')}"></label>
          <label class="wide">Информация для перевода через СБП<input name="transfer_sbp_info" value="${esc(settings.transfer_sbp_info || '')}"></label>
          <label class="wide">Инструкция для клиента<textarea name="transfer_instructions" rows="2">${esc(settings.transfer_instructions || '')}</textarea></label>
          <div class="wide"><button class="small-action primary">Сохранить реквизиты</button></div>
        </form><p class="form-note">Реквизиты будут показаны авторизованным ученикам и связанным родителям при выборе ручного перевода.</p>`) +
        card('Заказы и платежи', tableList(orderRows));

      $('#paymentProductForm')?.addEventListener('submit', async event => {
        event.preventDefault();
        const fd = new FormData(event.currentTarget);
        const type = String(fd.get('product_type'));
        const payload = {
          name: String(fd.get('name')).trim(), product_type: type,
          lessons_count: type === 'single' ? 1 : type === 'package' ? Number(fd.get('lessons_count')) : null,
          price_rub: Number(fd.get('price_rub')), subject_id: fd.get('subject_id') || null,
          teacher_id: fd.get('teacher_id') || null, description: fd.get('description') || null,
          is_active: true,
        };
        const { error } = await db.from('ng_payment_products').insert(payload);
        if (error) notify(error.message, true); else { notify('Тариф добавлен.'); renderSection('payments'); }
      });
      $('#paymentDiscountForm')?.addEventListener('submit', async event => {
        event.preventDefault();
        const fd = new FormData(event.currentTarget);
        const toIso = value => value ? new Date(value).toISOString() : null;
        const payload = {
          code: String(fd.get('code')).trim().toUpperCase(), title: String(fd.get('title')).trim(),
          percent: Number(fd.get('percent')), applies_to: fd.get('applies_to'),
          starts_at: toIso(fd.get('starts_at')) || new Date().toISOString(), ends_at: toIso(fd.get('ends_at')),
          max_uses: fd.get('max_uses') ? Number(fd.get('max_uses')) : null, is_active: true, created_by: currentUser.id,
        };
        const { error } = await db.from('ng_discounts').insert(payload);
        if (error) notify(error.message, true); else { notify('Скидка создана.'); renderSection('payments'); }
      });
      $('#transferSettingsForm')?.addEventListener('submit', async event => {
        event.preventDefault();
        const fd = new FormData(event.currentTarget);
        const payload = { id: 1 };
        ['transfer_recipient','transfer_bank','transfer_account','transfer_bic','transfer_correspondent_account','transfer_phone','transfer_sbp_info','transfer_instructions'].forEach(key => payload[key] = fd.get(key) || null);
        const { error } = await db.from('ng_payment_settings').upsert(payload, { onConflict: 'id' });
        if (error) notify(error.message, true); else notify('Реквизиты сохранены.');
      });
      $$('[data-toggle-product]').forEach(button => button.addEventListener('click', async () => {
        const next = button.dataset.active !== 'true';
        const { error } = await db.from('ng_payment_products').update({ is_active: next }).eq('id', button.dataset.toggleProduct);
        if (error) notify(error.message, true); else renderSection('payments');
      }));
      $$('[data-review-payment]').forEach(button => button.addEventListener('click', async () => {
        const approve = button.dataset.approve === 'true';
        const comment = approve ? null : prompt('Причина отклонения чека (необязательно):') || null;
        const { error } = await db.rpc('ng_admin_review_manual_payment', {
          p_order_id: button.dataset.reviewPayment, p_approve: approve, p_comment: comment
        });
        if (error) notify(error.message, true); else { notify(approve ? 'Оплата подтверждена, занятия зачислены.' : 'Чек отклонён. Клиент сможет загрузить новый.'); renderSection('payments'); }
      }));
      $$('[data-view-receipt]').forEach(button => button.addEventListener('click', async () => {
        const { data, error } = await db.storage.from('ng-payment-receipts').createSignedUrl(button.dataset.viewReceipt, 600);
        if (error) notify(error.message, true); else if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener');
      }));
      return;
    }

    const currentOrders = orders;
    const creditCards = credits.map(item => `<div class="data-row"><div><b>${esc(subjectName(item.subject_id))}</b><small>${esc(personName(item.student_id, isStudent() ? 'Вы' : 'Ученик'))} · куплено ${esc(item.lessons_total)} · использовано ${esc(item.lessons_total - item.lessons_remaining)}</small></div><strong>${esc(item.lessons_remaining)} осталось</strong></div>`);
    const productOptions = activeProducts.map(item => `<option value="${esc(item.id)}" data-kind="${esc(item.product_type)}" data-price="${esc(item.price_rub)}" data-lessons="${esc(item.lessons_count || '')}">${esc(item.name)} — ${esc(item.product_type === 'custom' ? `${rub(item.price_rub)} / занятие` : rub(item.price_rub))}</option>`).join('');
    const studentSelect = isParent()
      ? `<label>За кого оплачиваем<select name="student_id" required>${personOptions(students, 'Выберите ребёнка')}</select></label>`
      : `<input type="hidden" name="student_id" value="${esc(currentUser.id)}">`;
    const purchaseForm = activeProducts.length ? card('Купить занятия', `<form id="paymentPurchaseForm" class="dash-form">
      ${studentSelect}
      <label class="${isParent() ? '' : 'wide'}">Тариф<select name="product_id" required><option value="">Выберите тариф</option>${productOptions}</select></label>
      <label id="paymentQuantityLabel" hidden>Количество занятий<input name="quantity" type="number" min="1" max="100" value="1"></label>
      <label>Промокод (если есть)<input name="discount_code" placeholder="Например, NEWYEAR10"></label>
      <label>Способ оплаты<select name="payment_method"><option value="robokassa">Картой / СБП через Robokassa</option><option value="transfer">Банковский перевод с загрузкой чека</option></select></label>
      <div class="wide"><button class="small-action primary" type="submit">Перейти к оплате</button></div>
      </form><p class="form-note">Стоимость и скидка рассчитываются на сервере. Перед оплатой итоговая сумма отображается на защищённой странице Robokassa.</p>`) : card('Покупка занятий', empty('Администратор ещё не добавил тарифы. Они появятся здесь после настройки цен.'));

    const orderRows = currentOrders.map(item => {
      const uploadForm = item.payment_method === 'transfer' && ['awaiting_receipt','rejected'].includes(item.status)
        ? `<form class="receipt-upload-form" data-order-id="${esc(item.id)}"><label>Загрузить подтверждение перевода (PDF, JPG, PNG)<input type="file" name="receipt" accept="application/pdf,image/jpeg,image/png,image/webp" required></label><button class="small-action primary">Отправить чек</button></form>` : '';
      return `<div class="data-row payment-order-row"><div><b>Заказ №${esc(item.invoice_id)} · ${esc(item.product_name)}</b><small>${esc(fmtDate(item.created_at))} · ${esc(item.lessons_count)} занятий · ${esc(rub(item.amount_rub))}${item.discount_percent ? ` · скидка ${esc(item.discount_percent)}%` : ''}</small></div><div><span class="pill">${esc(paymentStatusLabel(item.status))}</span>${uploadForm}</div></div>`;
    });
    const transferCard = settings.transfer_recipient || settings.transfer_bank || settings.transfer_phone
      ? card('Реквизиты для ручного перевода', `<div class="transfer-details"><p><b>Получатель:</b> ${esc(settings.transfer_recipient || '—')}</p><p><b>Банк:</b> ${esc(settings.transfer_bank || '—')}</p><p><b>Счёт:</b> ${esc(settings.transfer_account || '—')}</p><p><b>БИК:</b> ${esc(settings.transfer_bic || '—')}</p><p><b>Корр. счёт:</b> ${esc(settings.transfer_correspondent_account || '—')}</p><p><b>Телефон СБП:</b> ${esc(settings.transfer_phone || '—')}</p><p><b>СБП:</b> ${esc(settings.transfer_sbp_info || '—')}</p><p>${esc(settings.transfer_instructions || 'После перевода загрузите подтверждение перевода в соответствующем заказе. Налоговый чек НПД — отдельный документ.')}</p></div>`) : '';

    root.innerHTML = heading('Оплата и абонементы', 'Покупайте нужное количество занятий и следите за оплатами.') +
      `<div class="stat-grid"><div class="stat-card"><small>Остаток занятий</small><strong>${balanceForStudent}</strong></div><div class="stat-card"><small>Ваши заказы</small><strong>${orders.length}</strong></div><div class="stat-card"><small>Оплачено заказов</small><strong>${orders.filter(x => x.status === 'paid').length}</strong></div></div>` +
      purchaseForm + transferCard + card('Остатки занятий', tableList(creditCards)) + card('История оплат', tableList(orderRows));

    const form = $('#paymentPurchaseForm');
    form?.querySelector('[name="product_id"]')?.addEventListener('change', event => {
      const selected = event.currentTarget.selectedOptions[0];
      const custom = selected?.dataset.kind === 'custom';
      const quantityLabel = $('#paymentQuantityLabel');
      if (quantityLabel) quantityLabel.hidden = !custom;
    });
    form?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const submit = $('button[type="submit"]', event.currentTarget);
      submit.disabled = true;
      try {
        const { data, error } = await db.functions.invoke('ng-create-payment', {
          body: {
            product_id: fd.get('product_id'), student_id: fd.get('student_id') || currentUser.id,
            quantity: fd.get('quantity') ? Number(fd.get('quantity')) : 1,
            discount_code: fd.get('discount_code') || '', payment_method: fd.get('payment_method')
          }
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        if (fd.get('payment_method') === 'robokassa' && data?.payment_url) {
          window.location.href = data.payment_url;
          return;
        }
        notify(`Заказ №${data.invoice_id} создан. Переведите ${rub(data.amount_rub)} и загрузите чек в истории заказов.`);
        await renderSection('payments');
      } catch (error) {
        notify(error.message || 'Не удалось создать заказ. Проверьте подключение оплаты.', true);
      } finally { submit.disabled = false; }
    });
    $$('.receipt-upload-form').forEach(uploadForm => uploadForm.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const file = fd.get('receipt');
      if (!(file instanceof File) || !file.size) { notify('Выберите файл чека.', true); return; }
      if (file.size > 10 * 1024 * 1024) { notify('Файл должен быть не больше 10 МБ.', true); return; }
      const allowed = ['application/pdf','image/jpeg','image/png','image/webp'];
      if (!allowed.includes(file.type)) { notify('Поддерживаются PDF, JPG, PNG и WebP.', true); return; }
      const orderId = event.currentTarget.dataset.orderId;
      const safeName = file.name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'receipt';
      const path = `orders/${orderId}/${Date.now()}-${safeName}`;
      try {
        const { error: uploadError } = await db.storage.from('ng-payment-receipts').upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        const { error: submitError } = await db.rpc('ng_submit_payment_receipt', { p_order_id: orderId, p_storage_path: path });
        if (submitError) throw submitError;
        notify('Подтверждение перевода отправлено администратору на проверку. Для НПД налоговый чек оформляется отдельно.');
        renderSection('payments');
      } catch (error) { notify(error.message, true); }
    }));
  }

  async function renderProfile(root) {
    const path = currentProfile.avatar_url;
    const avatar = await signedUrl(path);
    root.innerHTML = heading('Мой профиль', 'Контактные данные и фотография профиля.') + card('Личные данные', `<form id="profileForm" class="dash-form"><label>Имя и фамилия<input name="full_name" value="${esc(currentProfile.full_name || '')}" required></label><label>Телефон<input name="phone" value="${esc(currentProfile.phone || '')}"></label><label class="wide">Новая фотография<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp"></label>${avatar ? `<div class="wide"><img src="${esc(avatar)}" alt="Аватар" style="width:84px;height:84px;object-fit:cover;border-radius:20px"></div>` : ''}<div class="wide"><button class="small-action primary">Сохранить профиль</button></div></form>`);
    $('#profileForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const updates = { full_name: fd.get('full_name').trim(), phone: fd.get('phone') || null };
      const file = fd.get('avatar');
      try {
        if (file && file.size) {
          const filePath = `avatars/${currentUser.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
          updates.avatar_url = await uploadFile(file, filePath);
        }
        const { data, error } = await db.from('profiles').update(updates).eq('id', currentUser.id).select().single();
        if (error) throw error;
        currentProfile = data;
        $('#profileName').textContent = data.full_name || 'Пользователь';
        $('#welcomeTitle').textContent = `Здравствуйте, ${data.full_name || 'добро пожаловать'}!`;
        const dashboardAvatar = $('#avatarInitials');
        if (updates.avatar_url) {
          const photoUrl = await signedUrl(updates.avatar_url);
          if (photoUrl) { dashboardAvatar.innerHTML = `<img src="${esc(photoUrl)}" alt="Фото профиля">`; dashboardAvatar.classList.add('has-photo'); }
        } else {
          dashboardAvatar.textContent = (data.full_name || 'NG').split(/\s+/).slice(0,2).map(part=>part[0]||'').join('').toUpperCase();
          dashboardAvatar.classList.remove('has-photo');
        }
        notify('Профиль обновлён.');
        renderSection('profile');
      } catch (error) { notify(error.message, true); }
    });
  }

  const earlyPreview = new URLSearchParams(location.search).get('preview');
  if (earlyPreview) window.NGPatch?.renderPreview?.(earlyPreview);

  if (db) {
    populateSubjectSelects();
    db.auth.onAuthStateChange((_event, session) => {
      if (session && !currentUser) setTimeout(loadSession, 0);
      if (!session && currentUser) {
        currentUser = null; currentProfile = null;
        authView.hidden = false; dashboardView.hidden = true; $('#logoutBtn').hidden = true;
      }
    });
    loadSession();
  } else {
    const preview = new URLSearchParams(location.search).get('preview');
    if (!(preview && window.NGPatch?.renderPreview?.(preview))) {
      showBootBanner(window.__ngSupabaseFailed
        ? 'Кабинет открылся, но связь со школой не загрузилась. Обновите страницу.'
        : 'Кабинет открылся, но вход сейчас недоступен. Обновите страницу.');
    }
  }
})();
