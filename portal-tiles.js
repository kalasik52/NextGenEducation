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
      openAgora(data, lesson, api);
    } catch {
      api.notify('Видеосвязь скоро будет подключена', true);
      if (external) window.open(external, '_blank', 'noopener');
    }
  }

  async function practiceToken(api) {
    const session = await api.db.auth.getSession();
    return session.data.session?.access_token || '';
  }

  async function joinPractice(api, peerId, peerName) {
    if (!api?.db?.auth) {
      api?.notify?.('Видеосвязь скоро будет подключена', true);
      return;
    }
    try {
      const token = await practiceToken(api);
      const response = await fetch('/api/video/practice', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ peer_id: peerId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        api.notify(data.error || 'Видеосвязь скоро будет подключена', true);
        return;
      }
      openAgora(data, null, api, data.peer_name || peerName || 'Пробный звонок');
    } catch {
      api.notify('Видеосвязь скоро будет подключена', true);
    }
  }

  function watchPractice(api, state) {
    if (state.practiceTimer) clearInterval(state.practiceTimer);
    const canWatch = api?.isTeacher?.() || api?.isAdmin?.() || api?.isStudent?.() || api?.isParent?.();
    if (!api?.db?.auth || !canWatch) return;
    const tick = async () => {
      if (state.screen !== 'home' && state.screen !== 'practice') {
        clearInterval(state.practiceTimer);
        state.practiceTimer = null;
        return;
      }
      try {
        const token = await practiceToken(api);
        const response = await fetch('/api/video/practice', { headers: { authorization: `Bearer ${token}` } });
        const data = await response.json().catch(() => ({}));
        const box = state.root.querySelector('#practiceRing');
        if (!box) return;
        const incoming = data.incoming || [];
        const student = api.isStudent?.();
        box.innerHTML = incoming.map((call) => `<button type="button" class="gold" data-call="${api.esc(call.peer_id)}" data-name="${api.esc(call.name)}" style="width:100%;min-height:64px;margin:8px 0"><span>${student ? 'Войти в звонок' : `${api.esc(call.name)} ждёт в звонке`}</span><small>${student ? `${api.esc(call.name)} уже ждёт` : 'Войти в ту же комнату'}</small></button>`).join('');
        box.querySelectorAll('[data-call]').forEach((button) => button.addEventListener('click', () => joinPractice(api, button.dataset.call, button.dataset.name)));
      } catch { /* следующий опрос */ }
    };
    tick();
    state.practiceTimer = setInterval(tick, 8000);
  }

  function loadAgora(done) {
    if (window.AgoraRTC?.createClient) { done(); return; }
    const script = document.createElement('script');
    script.src = '/assets/agora/AgoraRTC_N-4.24.10.min.js';
    script.onload = () => done(window.AgoraRTC?.createClient ? undefined : new Error('no-agora'));
    script.onerror = () => done(new Error('no-agora'));
    document.head.appendChild(script);
  }

  function agoraFailText(error) {
    const code = String(error?.code || error?.name || '');
    const raw = String(error?.message || (typeof error === 'string' ? error : '') || '');
    const blob = `${code} ${raw}`;
    if (/DYNAMIC_KEY|INVALID_TOKEN|TOKEN_EXPIRED|CAN_NOT_GET_GATEWAY|INVALID_VENDOR/i.test(blob)) return 'Вход в звонок отклонён. Откройте звонок ещё раз.';
    if (/UID_CONFLICT/i.test(blob)) return 'Этот звонок уже открыт в другой вкладке. Закройте её и войдите снова.';
    if (/NOT_ALLOWED|PERMISSION_DENIED|NotAllowedError|Permission/i.test(blob)) return 'Браузер не разрешил камеру или микрофон. Разрешите их и откройте звонок снова.';
    if (/NOT_READABLE|NotReadableError|NotFoundError|DEVICE_NOT_FOUND/i.test(blob)) return 'Камера или микрофон не открылись. Проверьте, что они свободны, и войдите снова.';
    if (/NETWORK|TIMEOUT|GATEWAY|WS_ABORT|CONNECT|OPERATION_ABORTED/i.test(blob)) return 'Не удалось подключиться к видеосвязи. Проверьте интернет и откройте звонок ещё раз.';
    if (raw) return `Звонок не открылся: ${raw}`;
    return '';
  }

  const CALL_SETTINGS_KEY = 'ng-call-settings';
  const CALL_QUALITY = {
    auto: { label: 'Авто', preset: '' },
    low: { label: 'Ниже', preset: '240p_1' },
    normal: { label: 'Обычное', preset: '480p_1' },
    high: { label: 'Выше', preset: '720p_1' },
  };

  function clampVolume(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(0, Math.min(100, Math.round(number)));
  }

  function readCallSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(CALL_SETTINGS_KEY) || '{}');
      return {
        quality: CALL_QUALITY[raw.quality] ? raw.quality : 'normal',
        micId: String(raw.micId || ''),
        camId: String(raw.camId || ''),
        micVolume: clampVolume(raw.micVolume, 100),
        playVolume: clampVolume(raw.playVolume, 100),
        ans: raw.ans !== false,
      };
    } catch {
      return { quality: 'normal', micId: '', camId: '', micVolume: 100, playVolume: 100, ans: true };
    }
  }

  function saveCallSettings(patch) {
    const next = { ...readCallSettings(), ...patch };
    localStorage.setItem(CALL_SETTINGS_KEY, JSON.stringify(next));
    const apply = window.__ngCallApply;
    if (apply) apply(next);
    return next;
  }

  function cameraEncoder() {
    return CALL_QUALITY[readCallSettings().quality]?.preset || '';
  }

  function micTrackOptions(settings) {
    const options = { AEC: true, ANS: settings.ans !== false, AGC: true };
    if (settings.micId) options.microphoneId = settings.micId;
    return options;
  }

  function openAgora(payload, lesson, api, titleText) {
    const title = titleText || (lesson && api ? `${api.subjectName(lesson.subject_id)}` : 'Урок');
    const who = lesson && api ? api.personName(lesson.teacher_id, 'Преподаватель') : (payload?.peer_name || '');
    const safe = (value) => (api ? api.esc(value) : String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])));
    const layer = document.createElement('div');
    layer.className = 'call-layer v1call';
    layer.innerHTML = `<header class="tiles-bar"><span class="live" style="color:#ffb4ac;font-weight:800">Идёт звонок</span><span class="tiles-brand" style="letter-spacing:normal">${safe(title)}</span></header>
      <div class="stage"><div class="slot" id="remoteSlot"></div><div class="face" id="remoteFace">${safe((who || 'У').slice(0, 2).toUpperCase())}</div><div class="pip"><div class="slot" id="localSlot"></div><div class="face" id="localFace">Вы</div></div><p id="callCaption" style="position:relative;z-index:2;margin:0;font-weight:800">${safe(who)}</p></div>
      <div class="ctrls">
        <div><button type="button" class="cbtn on" id="micBtn" aria-label="Микрофон">М</button><span class="cap">Микрофон</span></div>
        <div><button type="button" class="cbtn on" id="camBtn" aria-label="Камера">К</button><span class="cap">Камера</span></div>
        <div><button type="button" class="cbtn" id="shareBtn" aria-label="Экран">Э</button><span class="cap">Экран</span></div>
        ${api?.isTeacher?.() ? '<div><button type="button" class="cbtn" id="freezeBtn" aria-label="Заморозить экран">❚❚</button><span class="cap" id="freezeCap">Заморозить</span></div>' : ''}
        <div><button type="button" class="cbtn hang" id="leaveCall" aria-label="Выйти">×</button><span class="cap">Выйти</span></div>
      </div>`;
    document.body.appendChild(layer);
    let client = null;
    let audioTrack = null;
    let videoTrack = null;
    let screenTrack = null;
    let screenOwner = null;
    let freezeStream = null;
    let frozen = false;
    let audioOn = true;
    let audioAns = true;
    let videoOn = true;
    let sharing = false;
    let failed = false;
    let endedByUser = false;
    let phase = 'starting';
    let reason = '';
    const closeTracks = () => {
      [audioTrack, videoTrack, screenTrack, screenOwner].forEach((track) => {
        try { track?.stop(); track?.close(); } catch { /* уже закрыт */ }
      });
      try { freezeStream?.getTracks().forEach((track) => track.stop()); } catch { /* уже закрыт */ }
      audioTrack = null;
      videoTrack = null;
      screenTrack = null;
      screenOwner = null;
      freezeStream = null;
      frozen = false;
    };
    const hangup = async () => {
      const current = client;
      client = null;
      window.__ngAgoraClient = null;
      window.__ngCallApply = null;
      closeTracks();
      try { await current?.leave(); } catch { /* уже вышли */ }
      layer.remove();
    };
    const showFail = (message) => {
      if (failed || endedByUser) return;
      failed = true;
      const stage = layer.querySelector('.stage');
      const live = layer.querySelector('.live');
      if (live) live.textContent = 'Звонок не открылся';
      if (stage) stage.innerHTML = `<div class="call-fail"><b>Звонок не начался</b><p>${safe(message)}</p></div>`;
      if (phase === 'joining') return;
      closeTracks();
    };
    layer.querySelector('#leaveCall').onclick = () => { endedByUser = true; hangup(); };
    const hideFace = (local) => {
      const face = layer.querySelector(local ? '#localFace' : '#remoteFace');
      if (face) face.hidden = true;
    };
    const start = async () => {
      const Agora = window.AgoraRTC;
      if (!Agora?.createClient) {
        showFail('Видеосвязь загрузилась, но браузер её не открыл. Обновите страницу и попробуйте ещё раз.');
        return;
      }
      if (!payload?.appId || !payload?.channel || !payload?.token) {
        showFail('Сервер не выдал вход в звонок. Откройте его ещё раз.');
        return;
      }
      try {
        if (window.__ngAgoraClient) {
          try { await window.__ngAgoraClient.leave(); } catch { /* старый звонок уже закрыт */ }
          window.__ngAgoraClient = null;
        }
        client = Agora.createClient({ mode: 'rtc', codec: 'vp8' });
        window.__ngAgoraClient = client;
      } catch {
        showFail('Звонок уже открыт в другой вкладке. Закройте её и войдите снова.');
        return;
      }
      client.on('connection-state-change', (cur, prev, changeReason) => {
        if (phase === 'joining') {
          const text = agoraFailText(changeReason || cur);
          if (text) reason = text;
          return;
        }
        if (endedByUser || failed || phase !== 'joined' || cur !== 'FAILED') return;
        phase = 'failed';
        showFail(reason || agoraFailText(changeReason) || 'Не удалось подключиться к видеосвязи. Проверьте интернет и откройте звонок ещё раз.');
      });
      client.on('user-published', async (user, mediaType) => {
        try {
          await client.subscribe(user, mediaType);
          if (mediaType === 'video' && user.videoTrack) {
            user.videoTrack.play(layer.querySelector('#remoteSlot'));
            hideFace(false);
          }
          if (mediaType === 'audio' && user.audioTrack) {
            try { user.audioTrack.setVolume(readCallSettings().playVolume); } catch { /* громкость по умолчанию */ }
            user.audioTrack.play();
          }
        } catch { /* следующий пакет дорожки */ }
      });
      const say = (text) => {
        const caption = layer.querySelector('#callCaption');
        if (caption && text) caption.textContent = text;
      };
      const mark = (id, on) => layer.querySelector(id)?.classList.toggle('on', Boolean(on));
      const deviceText = (error, kind) => {
        const blob = `${error?.code || ''} ${error?.name || ''} ${error?.message || ''}`;
        if (/NotAllowed|Permission|PERMISSION_DENIED/i.test(blob)) {
          return kind === 'mic' ? 'Браузер не разрешил микрофон. Разрешите его и нажмите «Микрофон».' : 'Браузер не разрешил камеру. Разрешите её и нажмите «Камера».';
        }
        if (/NotFound|DEVICE_NOT_FOUND|NotReadable|no device|Could not start/i.test(blob)) {
          return kind === 'mic' ? 'Микрофон не найден или занят.' : 'Камеры нет — это не мешает разговору.';
        }
        return kind === 'mic' ? 'Микрофон не открылся.' : 'Камера не открылась.';
      };
      const openMic = async () => {
        if (audioTrack || !client || phase !== 'joined') return audioTrack ? true : false;
        const settings = readCallSettings();
        try {
          audioTrack = await window.AgoraRTC.createMicrophoneAudioTrack(micTrackOptions(settings));
          audioAns = settings.ans !== false;
          try { audioTrack.setVolume(settings.micVolume); } catch { /* громкость по умолчанию */ }
          await client.publish(audioTrack);
          audioOn = true;
          mark('#micBtn', true);
          return true;
        } catch (error) {
          try { audioTrack?.close(); } catch { /* дорожка не создалась */ }
          audioTrack = null;
          audioOn = false;
          mark('#micBtn', false);
          return error;
        }
      };
      const openCam = async () => {
        if (videoTrack || !client || phase !== 'joined') return videoTrack ? true : false;
        const settings = readCallSettings();
        const options = {};
        if (settings.camId) options.cameraId = settings.camId;
        if (cameraEncoder()) options.encoderConfig = cameraEncoder();
        try {
          videoTrack = await window.AgoraRTC.createCameraVideoTrack(options);
          videoTrack.play(layer.querySelector('#localSlot'));
          hideFace(true);
          await client.publish(videoTrack);
          videoOn = true;
          mark('#camBtn', true);
          return true;
        } catch (error) {
          try { videoTrack?.close(); } catch { /* дорожка не создалась */ }
          videoTrack = null;
          videoOn = false;
          mark('#camBtn', false);
          const face = layer.querySelector('#localFace');
          if (face) face.hidden = false;
          return error;
        }
      };
      window.__ngCallApply = async (settings) => {
        const wantAns = settings.ans !== false;
        if (audioTrack && wantAns !== audioAns && phase === 'joined') {
          const wasOn = audioOn;
          try { await client.unpublish(audioTrack); } catch { /* уже снято */ }
          try { audioTrack.close(); } catch { /* уже закрыт */ }
          audioTrack = null;
          const result = await openMic();
          if (result === true && audioTrack && !wasOn) {
            audioOn = false;
            try { await audioTrack.setEnabled(false); } catch { /* микрофон останется включённым */ }
            mark('#micBtn', false);
          }
        } else if (audioTrack) {
          try { audioTrack.setVolume(settings.micVolume); } catch { /* громкость по умолчанию */ }
          if (settings.micId && audioTrack.setDevice) {
            try { await audioTrack.setDevice(settings.micId); } catch { /* устройство занято */ }
          }
        }
        if (videoTrack) {
          if (settings.camId && videoTrack.setDevice) {
            try { await videoTrack.setDevice(settings.camId); } catch { /* устройство занято */ }
          }
          if (cameraEncoder() && videoTrack.setEncoderConfiguration) {
            try { await videoTrack.setEncoderConfiguration(cameraEncoder()); } catch { /* качество останется прежним */ }
          }
        }
        try {
          client?.remoteUsers?.forEach((user) => user.audioTrack?.setVolume(settings.playVolume));
        } catch { /* собеседник ещё без звука */ }
      };
      layer.querySelector('#micBtn').onclick = async () => {
        if (!client || phase !== 'joined') return;
        if (!audioTrack) {
          const result = await openMic();
          const text = result === true ? 'Микрофон включён. Вас слышно.' : `${deviceText(result, 'mic')} Звонок уже идёт.`;
          say(text);
          if (result !== true) api?.notify?.(deviceText(result, 'mic'), true);
          return;
        }
        audioOn = !audioOn;
        await audioTrack.setEnabled(audioOn);
        try { audioTrack.setVolume(readCallSettings().micVolume); } catch { /* громкость по умолчанию */ }
        mark('#micBtn', audioOn);
      };
      layer.querySelector('#camBtn').onclick = async () => {
        if (!client || phase !== 'joined') return;
        if (!videoTrack) {
          const result = await openCam();
          const text = result === true ? 'Камера включена.' : `${deviceText(result, 'cam')} Вас по-прежнему можно слышать, если микрофон включён.`;
          say(text);
          if (result !== true) api?.notify?.(deviceText(result, 'cam'), true);
          return;
        }
        videoOn = !videoOn;
        await videoTrack.setEnabled(videoOn);
        mark('#camBtn', videoOn);
        const face = layer.querySelector('#localFace');
        if (face) face.hidden = videoOn;
      };
      const clearFreeze = () => {
        try { freezeStream?.getTracks().forEach((track) => track.stop()); } catch { /* уже закрыт */ }
        freezeStream = null;
        frozen = false;
        const cap = layer.querySelector('#freezeCap');
        const button = layer.querySelector('#freezeBtn');
        if (cap) cap.textContent = 'Заморозить';
        button?.classList.remove('on');
      };
      const stopShare = async () => {
        clearFreeze();
        try { if (screenTrack) await client.unpublish(screenTrack); } catch { /* уже снято */ }
        try { screenTrack?.close(); } catch { /* уже закрыт */ }
        if (screenOwner && screenOwner !== screenTrack) {
          try { screenOwner.close(); } catch { /* уже закрыт */ }
        }
        screenTrack = null;
        screenOwner = null;
        sharing = false;
        layer.querySelector('#shareBtn')?.classList.remove('on');
      };
      layer.querySelector('#shareBtn').onclick = async () => {
        if (!client || phase !== 'joined') return;
        const button = layer.querySelector('#shareBtn');
        try {
          if (!sharing) {
            const preset = cameraEncoder() || '1080p_1';
            screenTrack = await Agora.createScreenVideoTrack({ encoderConfig: preset }, 'disable');
            screenOwner = screenTrack;
            const hold = document.createElement('div');
            hold.setAttribute('aria-hidden', 'true');
            hold.style.cssText = 'position:fixed;left:-999px;top:0;width:160px;height:90px;overflow:hidden';
            layer.appendChild(hold);
            try { screenTrack.play(hold); } catch { /* кадр всё равно можно снять позже */ }
            await client.publish(screenTrack);
            sharing = true;
            screenTrack.on('track-ended', () => { if (!frozen) stopShare(); });
          } else {
            await stopShare();
          }
        } catch {
          sharing = false;
          api?.notify?.('Экран не включился. Разрешите показ экрана в браузере.', true);
        }
        button.classList.toggle('on', sharing);
      };
      layer.querySelector('#freezeBtn')?.addEventListener('click', async () => {
        if (!api?.isTeacher?.() || !client || phase !== 'joined') return;
        if (!sharing || !screenTrack) {
          api?.notify?.('Сначала включите показ экрана, затем его можно заморозить.', true);
          return;
        }
        if (!frozen) {
          const frame = screenTrack.getCurrentFrameData?.();
          if (!frame?.width) {
            api?.notify?.('Кадр экрана ещё не готов. Подождите секунду и нажмите снова.', true);
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.width = frame.width;
          canvas.height = frame.height;
          canvas.getContext('2d').putImageData(frame, 0, 0);
          const stream = canvas.captureStream(8);
          frozen = true;
          try {
            await screenTrack.replaceTrack(stream.getVideoTracks()[0], true);
            freezeStream = stream;
            layer.querySelector('#freezeBtn')?.classList.add('on');
            const cap = layer.querySelector('#freezeCap');
            if (cap) cap.textContent = 'Живой';
            say('Экран заморожен. Вас по-прежнему слышно.');
          } catch {
            frozen = false;
            try { stream.getTracks().forEach((track) => track.stop()); } catch { /* уже закрыт */ }
            api?.notify?.('Не удалось заморозить экран. Показ продолжается.', true);
          }
          return;
        }
        try {
          const preset = cameraEncoder() || '1080p_1';
          const fresh = await Agora.createScreenVideoTrack({ encoderConfig: preset }, 'disable');
          await screenTrack.replaceTrack(fresh.getMediaStreamTrack(), true);
          screenOwner = fresh;
          clearFreeze();
          sharing = true;
          layer.querySelector('#shareBtn')?.classList.add('on');
          say('Снова показываете экран вживую.');
        } catch {
          api?.notify?.('Живой экран не включился. Замороженный кадр остаётся.', true);
        }
      });
      phase = 'joining';
      try {
        await client.join(payload.appId, payload.channel, payload.token, payload.uid || null);
        phase = 'joined';
      } catch (error) {
        const text = agoraFailText(error);
        if (text) reason = text;
        phase = 'failed';
        showFail(reason || 'Не удалось войти в звонок. Откройте его ещё раз.');
        try { await client.leave(); } catch { /* вход не состоялся */ }
        return;
      }
      const micResult = await openMic();
      const camResult = await openCam();
      if (micResult === true && camResult !== true) {
        say(`${deviceText(camResult, 'cam')} Вас слышно. Экран можно включить отдельно.`);
      } else if (micResult !== true && camResult === true) {
        say(`${deviceText(micResult, 'mic')} Нажмите «Микрофон», чтобы попробовать ещё раз. Звонок уже идёт.`);
      } else if (micResult !== true && camResult !== true) {
        say('Камера и микрофон не открылись. Нажмите эти кнопки ещё раз или включите экран. Звонок уже идёт.');
      }
    };
    loadAgora((error) => {
      if (error) {
        showFail('Не удалось загрузить видеосвязь с сайта школы. Обновите страницу и откройте звонок ещё раз.');
        return;
      }
      start();
    });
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

  async function paintCallSettings(api, state) {
    const current = readCallSettings();
    const chips = Object.entries(CALL_QUALITY).map(([id, item]) => `<button type="button" class="v1-chip ${current.quality === id ? 'on' : ''}" data-quality="${id}">${item.label}</button>`).join('');
    state.root.innerHTML = shell(`${bar('Звонок')}<h2 class="tiles-title">Настройки звонка</h2><div class="tiles-sheet"><p class="v1-hint">Сохраняется на этом устройстве. Подхватывается в звонке и когда вы снова включаете микрофон или камеру.</p><div class="v1-soft"><p class="lbl">Качество видео</p><div style="display:flex;gap:8px;flex-wrap:wrap" id="qualityPicks">${chips}</div></div><div class="v1-soft"><label class="lbl">Микрофон<select class="field" id="micPick"><option value="">Как выберет устройство</option></select></label><label class="lbl">Громкость вашего голоса<input id="micVol" type="range" min="0" max="100" value="${current.micVolume}"></label><button type="button" class="v1-chip ${current.ans ? 'on' : ''}" id="ansToggle" aria-pressed="${current.ans ? 'true' : 'false'}">Шумоподавление</button><p class="v1-hint">Убирает фоновый шум, чтобы собеседнику было слышнее. По умолчанию включено.</p><label class="lbl">Камера<select class="field" id="camPick"><option value="">Как выберет устройство</option></select></label><label class="lbl">Громкость собеседника<input id="playVol" type="range" min="0" max="100" value="${current.playVolume}"></label></div><p class="v1-hint" id="deviceHint">Названия появятся после разрешения на микрофон и камеру.</p><button type="button" class="tiles-cta gold" id="allowDevices" style="min-height:56px">Показать микрофоны и камеры</button></div>`);
    bind(api, state);
    const fill = (list, select, selected) => {
      const keep = selected || select.value;
      const blank = '<option value="">Как выберет устройство</option>';
      select.innerHTML = blank + list.map((item) => `<option value="${api.esc(item.deviceId)}">${api.esc(item.label || 'Без названия')}</option>`).join('');
      select.value = [...select.options].some((option) => option.value === keep) ? keep : '';
    };
    const loadDevices = async () => {
      const hint = state.root.querySelector('#deviceHint');
      try {
        await new Promise((resolve, reject) => loadAgora((error) => (error ? reject(error) : resolve())));
        const devices = await window.AgoraRTC.getDevices();
        const mics = devices.filter((item) => item.kind === 'audioinput');
        const cams = devices.filter((item) => item.kind === 'videoinput');
        const settings = readCallSettings();
        fill(mics, state.root.querySelector('#micPick'), settings.micId);
        fill(cams, state.root.querySelector('#camPick'), settings.camId);
        if (hint) hint.textContent = mics.length || cams.length ? 'Выбор сохраняется сразу.' : 'Устройств не видно. Разрешите доступ кнопкой ниже.';
      } catch {
        if (hint) hint.textContent = 'Список устройств не открылся. Обновите страницу и попробуйте ещё раз.';
      }
    };
    state.root.querySelector('#qualityPicks').addEventListener('click', (event) => {
      const button = event.target.closest('[data-quality]');
      if (!button) return;
      saveCallSettings({ quality: button.dataset.quality });
      state.root.querySelectorAll('[data-quality]').forEach((item) => item.classList.toggle('on', item === button));
      api.notify?.('Качество сохранено.');
    });
    state.root.querySelector('#micPick').addEventListener('change', (event) => {
      saveCallSettings({ micId: event.target.value });
    });
    state.root.querySelector('#ansToggle').addEventListener('click', () => {
      const next = !readCallSettings().ans;
      saveCallSettings({ ans: next });
      const button = state.root.querySelector('#ansToggle');
      button.classList.toggle('on', next);
      button.setAttribute('aria-pressed', next ? 'true' : 'false');
      api.notify?.(next ? 'Шумоподавление включено.' : 'Шумоподавление выключено.');
    });
    state.root.querySelector('#camPick').addEventListener('change', (event) => {
      saveCallSettings({ camId: event.target.value });
    });
    state.root.querySelector('#micVol').addEventListener('input', (event) => {
      saveCallSettings({ micVolume: Number(event.target.value) });
    });
    state.root.querySelector('#playVol').addEventListener('input', (event) => {
      saveCallSettings({ playVolume: Number(event.target.value) });
    });
    state.root.querySelector('#allowDevices').onclick = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((track) => track.stop());
        } catch { /* список может остаться без названий */ }
      }
      await loadDevices();
    };
    loadDevices();
  }

  function paintHome(api, state) {
    const root = state.root;
    const role = api?.profile?.role || state.previewRole;
    document.body.classList.add('tiles-on');
    if (role === 'teacher') {
      const lessons = state.lessons || [];
      const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
      const today = lessons.filter((lesson) => {
        const time = new Date(lesson.starts_at).getTime();
        return time >= startOfDay.getTime() && time <= endOfDay.getTime();
      });
      const next = today.find((lesson) => canJoin(lesson)) || today.find((lesson) => new Date(lesson.starts_at) > Date.now() - 3600000);
      const joinable = next && canJoin(next);
      root.innerHTML = `<div class="tiles-app"><div class="tiles-home">${snow()}<div><header class="tiles-bar"><picture><source srcset="assets/ng-logo.webp" type="image/webp"><img class="tiles-logo" src="assets/ng-logo.jpg" alt=""></picture><span class="tiles-brand">NG EDUCATION</span></header><div class="tiles-hi"><h1>${hello(api)}</h1><p class="tiles-sub">Что делаем?</p></div><div id="practiceRing"></div><div class="tiles-stage"><div class="tiles-glow"></div><div class="tiles-tree">${TREE}</div></div></div><div class="tiles-grid">
        <button type="button" class="tile t1" data-open="today"><span class="ib">▦</span><b>Уроки сегодня</b><span class="s">${today.length ? `${today.length} на сегодня` : 'Сегодня уроков нет'}</span></button>
        <button type="button" class="tile t2" data-open="schedule"><span class="ib">✎</span><b>Занятия</b><span class="s">${next ? api.esc(api.fmtDate(next.starts_at)) : 'Дальше по расписанию'}</span></button>
        <button type="button" class="tile t3" data-open="practice"><span class="ib">▶</span><b>Попробовать видеозвонок</b><span class="s">Коллега или ученик</span></button>
        <button type="button" class="tile t4" data-open="call-settings"><span class="ib">⚙</span><b>Настройки звонка</b><span class="s">Камера, микрофон, звук</span></button>
        <button type="button" class="tile t2" data-open="more"><span class="ib">☺</span><b>Ещё</b><span class="s">Оценки, тесты, домашка</span></button>
      </div></div><div class="tiles-join"><button type="button" class="${joinable ? 'gold' : 'off'}" data-join="${next && joinable ? api.esc(next.id) : ''}" ${joinable ? '' : 'disabled'}><span>Войти на урок</span><small>${next ? `${api.esc(api.subjectName(next.subject_id))} · ${api.esc(api.fmtDate(next.starts_at))}` : 'Когда появится занятие, кнопка откроется за 15 минут'}</small></button></div></div>`;
      bind(api, state);
      watchPractice(api, state);
      return;
    }
    if (role === 'admin') return paintAdmin(api, state);
    const next = (state.lessons || []).find((lesson) => lesson.status === 'scheduled' && new Date(lesson.starts_at) > Date.now() - 3600000);
    const todo = (state.homework || []).filter((task) => !(state.submissions || []).some((item) => item.homework_id === task.id && item.grade != null));
    const left = (state.credits || []).reduce((sum, credit) => sum + Number(credit.lessons_remaining || 0), 0);
    const child = state.child;
    const kids = state.children || [];
    const kid = child ? `<span class="tiles-kid"><button type="button" data-open="family">${api.esc(child.full_name)}</button></span>` : '';
    const joinable = next && canJoin(next);
    const familyTile = role === 'parent' ? `<button type="button" class="tile t4" data-open="family"><span class="ib">☺</span><b>Семья</b><span class="s">${kids.length ? kids.map((item) => api.esc(item.full_name.split(' ')[0])).join(' · ') : 'Добавить ребёнка'}</span></button>` : '';
    const parentCall = role === 'parent' ? `<button type="button" class="gold" data-open="practice"><span>Позвонить ребёнку</span><small>Только своему, если у него есть кабинет</small></button>` : '';
    root.innerHTML = `<div class="tiles-app"><div class="tiles-home">${snow()}<div><header class="tiles-bar"><picture><source srcset="assets/ng-logo.webp" type="image/webp"><img class="tiles-logo" src="assets/ng-logo.jpg" alt=""></picture><span class="tiles-brand">NG EDUCATION</span>${role === 'parent' ? kid : ''}</header><div class="tiles-hi"><h1>${hello(api)}</h1><p class="tiles-sub">Что делаем?</p></div><div class="tiles-stage"><div class="tiles-glow"></div><div class="tiles-tree">${TREE}</div></div></div><div class="tiles-grid">
      <button type="button" class="tile t1" data-open="schedule"><span class="ib">▦</span><b>Занятия</b><span class="s">${next ? api.esc(api.fmtDate(next.starts_at)) : 'Пока нет уроков'}</span></button>
      <button type="button" class="tile t2" data-open="homework"><span class="ib">✎</span>${todo.length ? `<span class="bd">${todo.length}</span>` : ''}<b>Домашка</b><span class="s">${todo.length ? `${todo.length} нужно сдать` : 'Новых заданий нет'}</span></button>
      <button type="button" class="tile t3" data-open="balance"><span class="ib">₽</span><b>Баланс</b><span class="s">Осталось ${left}</span></button>
      <button type="button" class="tile t2" data-open="call-settings"><span class="ib">⚙</span><b>Настройки звонка</b><span class="s">Камера, микрофон, звук</span></button>
      ${familyTile}
    </div></div><div class="tiles-join stack"><div id="practiceRing"></div>${parentCall}<button type="button" class="${joinable ? 'gold' : 'off'}" data-join="${next ? api.esc(next.id) : ''}" ${joinable ? '' : 'disabled'}><span>Войти на урок</span><small>${next ? `${api.esc(api.subjectName(next.subject_id))} · ${api.esc(api.fmtDate(next.starts_at))}` : 'Когда появится занятие, кнопка откроется за 15 минут'}</small></button></div></div>`;
    bind(api, state);
    watchPractice(api, state);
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
    const open = canJoin(lesson);
    const known = new Map((state.lessons || []).map((item) => [item.id, item]));
    lessons.forEach((item) => known.set(item.id, item));
    state.lessons = [...known.values()];
    state.root.innerHTML = shell(`${bar('Учитель')}<h2 class="tiles-title">Уроки сегодня</h2><div class="tiles-sheet"><div class="v1-soft"><div class="v1-row"><span class="v1-av s">${api.esc(initials(name))}</span><div style="flex:1"><div style="font:700 22px Gelasio,Georgia,serif">${api.esc(name)}</div><div class="v1-hint">${api.esc(api.subjectName(lesson.subject_id))}</div></div><div style="text-align:right"><div style="font:700 24px Gelasio,Georgia,serif">${dayBits(lesson.starts_at).time}</div><span class="v1-chip">${lesson.status === 'completed' ? 'проведено' : 'сейчас'}</span></div></div><button type="button" class="tiles-cta ${open ? 'gold' : 'off'}" data-join="${api.esc(lesson.id)}" ${open ? '' : 'disabled'} style="min-height:56px;margin-top:12px">Войти на урок<small>${open ? 'Откроется видеосвязь' : 'Кнопка включается за 15 минут до урока'}</small></button><p class="lbl">Домашка</p><input class="field" id="hwTitle" placeholder="Например, задачи 1–6"><button type="button" class="tiles-cta gold" id="giveHw" style="min-height:52px;margin-top:8px">Выдать домашку</button><div class="v1-actions"><button type="button" class="tiles-cta green" data-mark="present" style="min-height:52px">Проведено</button><button type="button" class="tiles-cta" data-mark="absent" style="min-height:52px;background:#fff;color:#a62a20">Не пришёл</button></div></div>${others.length ? `<p class="lbl">Уже сегодня</p>${others.map((item) => `<div class="v1-soft v1-row"><span class="v1-av">${api.esc(initials(api.personName(item.student_id, 'У')))}</span><div style="flex:1"><b>${api.esc(api.personName(item.student_id, 'Ученик'))} · ${dayBits(item.starts_at).time}</b><div class="v1-hint">${api.esc(api.subjectName(item.subject_id))}</div></div>${canJoin(item) ? `<button type="button" class="tiles-cta gold" data-join="${api.esc(item.id)}" style="min-height:44px;width:auto;padding:0 14px">Войти</button>` : `<span class="v1-chip">${item.status === 'completed' ? 'проведено' : 'дальше'}</span>`}</div>`).join('')}` : ''}</div>`);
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
    state.root.innerHTML = `<div class="tiles-app"><div class="tiles-home">${snow()}<div><header class="tiles-bar"><picture><source srcset="assets/ng-logo.webp" type="image/webp"><img class="tiles-logo" src="assets/ng-logo.jpg" alt=""></picture><span class="tiles-brand">NG EDUCATION</span></header><div class="tiles-hi"><h1>${name ? `Здравствуйте,<br>${api.esc(name)}` : 'Здравствуйте'}</h1><p class="tiles-sub">Дела школы</p></div></div><div class="tiles-grid">
      <button type="button" class="tile t1" data-open="requests"><span class="ib">▣</span><b>Заявки</b><span class="s">Кто хочет заниматься</span></button>
      <button type="button" class="tile t2" data-open="people"><span class="ib">☺</span><b>Люди</b><span class="s">Роли без кодов</span></button>
      <button type="button" class="tile t4" data-open="prices"><span class="ib">★</span><b>Цены</b><span class="s">Предмет и преподаватель</span></button>
      <button type="button" class="tile t3" data-open="balances"><span class="ib">₽</span><b>Балансы</b><span class="s">Начислить или поправить</span></button>
      <button type="button" class="tile t2" data-open="call-settings"><span class="ib">⚙</span><b>Настройки звонка</b><span class="s">Камера, микрофон, звук</span></button>
      <button type="button" class="tile t5" id="videoTile" data-open="video-usage"><span class="ib">▶</span><b>Видеосвязь</b><span class="s" id="videoUse">10 000 бесплатных минут в месяц</span></button>
    </div></div>    <div class="tiles-join stack"><div id="practiceRing"></div><button type="button" class="gold" data-open="practice"><span>Попробовать видеозвонок</span><small>Коллега или ученик</small></button><button type="button" class="gold" data-open="more">Ещё</button></div></div>`;
    bind(api, state);
    fillVideo(api);
    watchPractice(api, state);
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
      if (!response.ok) { line.textContent = data.error || 'не удалось открыть'; return; }
      line.textContent = '10 000 бесплатных минут в месяц · точную цифру смотрите в кабинете Agora';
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
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Видеосвязь</h2><div class="tiles-sheet"><div class="v1-hero" style="text-align:center" id="usageHero"><div class="v1-hint" style="color:#ead8ad">БЕСПЛАТНЫЙ ЛИМИТ AGORA</div><div class="big">…</div></div></div>`);
    bind(api, state);
    const hero = state.root.querySelector('#usageHero');
    if (!api.db?.auth) {
      if (hero) hero.innerHTML = '<div class="v1-hint" style="color:#ead8ad">БЕСПЛАТНЫЙ ЛИМИТ AGORA</div><div class="big" style="font-size:32px">не подключено</div><div class="sub">Нужны ключи Agora на сервере</div>';
      return;
    }
    const session = await api.db.auth.getSession();
    const token = session.data.session?.access_token || '';
    const response = await fetch('/api/video/usage', { headers: { authorization: `Bearer ${token}` } });
    const data = await response.json().catch(() => ({}));
    if (!hero) return;
    if (data.connected === false || !response.ok) {
      hero.innerHTML = '<div class="v1-hint" style="color:#ead8ad">БЕСПЛАТНЫЙ ЛИМИТ AGORA</div><div class="big" style="font-size:36px">не подключено</div><div class="sub">Нужны ключи Agora на сервере</div>';
      return;
    }
    hero.innerHTML = '<div class="v1-hint" style="color:#ead8ad">БЕСПЛАТНЫЙ ЛИМИТ AGORA</div><div class="big">10 000</div><div style="font:700 18px Gelasio,Georgia,serif;margin-top:6px">минут в месяц</div><div class="sub">Карта не нужна. Точную цифру потраченного смотрите в кабинете Agora — здесь она не выдумывается.</div>';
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
      cards.push(`<article class="v1-soft"><p class="v1-hint">Родитель просит добавить ребёнка. Подтвердите или отклоните — без кодов.</p><div class="v1-row"><span class="v1-av p">${api.esc(initials(api.personName(child.parent_id, 'Р')))}</span><div style="flex:1"><b>${api.esc(api.personName(child.parent_id, 'Родитель'))}</b><div class="v1-hint">просит добавить ребёнка</div></div><span class="v1-chip">новая</span></div><div class="v1-soft" style="box-shadow:none;background:#faf6ec"><b>Ребёнок</b><div>${api.esc(child.full_name)}</div></div><label class="lbl">Заметка · по желанию<input class="field" data-note="${api.esc(child.id)}" placeholder="Коротко, для себя"></label><div class="v1-actions"><button type="button" class="tiles-cta green" data-child-ok="${api.esc(child.id)}" style="min-height:48px">Подтвердить</button><button type="button" class="tiles-cta" data-child-no="${api.esc(child.id)}" style="min-height:48px;background:#fff;color:#a62a20">Отклонить</button></div></article>`);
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
      const note = state.root.querySelector(`[data-note="${id}"]`)?.value || null;
      const { error } = await api.db.rpc('ng_admin_confirm_family_child', { p_child_id: id, p_approve: approve, p_linked_student_id: null, p_note: note });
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
    const ledger = (await api.db.from('ng_lesson_ledger').select('delta,reason,created_at').order('created_at', { ascending: false }).limit(12)).data || [];
    const current = credits.find((row) => row.id === open);
    const form = current ? `<div class="v1-soft"><p class="lbl">Строка баланса</p><div class="v1-row"><span class="v1-av">${api.esc(initials(label(current)))}</span><div style="flex:1"><b>${api.esc(label(current).split(' · ')[0])}</b><div class="v1-hint">${api.esc(label(current).split(' · ').slice(1).join(' · '))}</div></div></div><div style="font:700 28px Gelasio,Georgia,serif;margin:8px 0">сейчас ${api.esc(current.lessons_remaining)} занятий</div><form id="adjustForm"><label class="lbl">Изменение</label><div class="v1-row"><button type="button" class="v1-pill" id="minus">−</button><input class="field" name="delta" id="delta" value="1" inputmode="numeric" aria-label="На сколько изменить"><button type="button" class="v1-pill" id="plus">+</button></div><label class="lbl">Причина · обязательна, попадёт в историю<input class="field" name="reason" required minlength="3" placeholder="Например, оплата переводом"></label><button class="tiles-cta green" type="submit" style="min-height:56px">Сохранить поправку</button></form></div>` : '<div class="v1-soft"><b>Строк баланса нет</b><p class="v1-hint">Поправка появится, когда у ученика будет строка занятий.</p></div>';
    const list = credits.map((row) => `<button type="button" class="v1-soft v1-row" data-bal="${api.esc(label(row).toLowerCase())}" data-edit="${api.esc(row.id)}" style="width:100%"><span class="v1-av">${api.esc(initials(label(row)))}</span><span style="flex:1;text-align:left"><b>${api.esc(label(row).split(' · ')[0])}</b><span class="v1-hint" style="display:block">${api.esc(api.subjectName(row.subject_id))} · осталось ${api.esc(row.lessons_remaining)}</span></span><b>${api.esc(row.lessons_remaining)}</b></button>`).join('') || '<div class="v1-soft"><b>Балансов пока нет</b></div>';
    const history = ledger.map((row) => `<div class="v1-soft"><b>${row.delta > 0 ? '+' : ''}${api.esc(row.delta)}</b><div class="v1-hint">${api.esc(row.reason || '')} · ${api.esc(api.fmtDate(row.created_at))}</div></div>`).join('') || '<p class="v1-hint">История правок пуста.</p>';
    const wide = window.matchMedia('(min-width:900px)').matches;
    const right = `<p class="lbl">Балансы</p>${list}<p class="lbl">История правок</p>${history}`;
    state.root.innerHTML = shell(`${bar('Админ')}<h2 class="tiles-title">Поправить баланс</h2><div class="tiles-sheet"><input class="v1-search" id="balSearch" placeholder="Найти ученика…" aria-label="Найти ученика">${wide ? `<div class="v1-cols"><div>${form}</div><div>${right}</div></div>` : `${form}${right}`}</div>`);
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

  const ATTEND = { present: 'Да, был', late: 'Опоздал, но был', absent: 'Не был', excused: 'Отсутствие по уважительной причине' };

  function emptySheet(title, text) {
    return `<div class="v1-soft"><b>${title}</b><p class="v1-hint">${text}</p></div>`;
  }

  function callCard(api, person, id) {
    const roleLabel = (api.roleNames && api.roleNames[person.role]) || (person.role === 'admin' ? 'Администратор' : person.role === 'student' ? 'Ученик' : 'Преподаватель');
    return `<article class="v1-soft v1-row"><span class="v1-av">${api.esc(initials(person.full_name))}</span><span style="flex:1"><b>${api.esc(person.full_name || 'Без имени')}</b><span class="v1-hint" style="display:block">${api.esc(roleLabel)}</span></span><button type="button" class="tiles-cta gold" data-call="${api.esc(id || person.id)}" data-name="${api.esc(person.full_name || '')}" style="min-height:48px;width:auto;padding:0 16px">Позвонить</button></article>`;
  }

  async function paintPractice(api, state) {
    if (api?.isStudent?.()) {
      state.screen = 'home';
      paintHome(api, state);
      return;
    }
    const parent = api?.isParent?.();
    const hint = parent
      ? 'Позвонить можно только своему ребёнку, у которого уже есть кабинет. Чужих детей в списке нет.'
      : 'Выберите коллегу или ученика. Ученик сам никому не звонит: у него появится кнопка «Войти в звонок».';
    state.root.innerHTML = shell(`${bar('Звонок')}<h2 class="tiles-title">Кому звоним</h2><div class="tiles-sheet"><p class="v1-hint">${hint}</p><div id="practiceRing"></div><div id="practiceList"><div class="skel"></div></div></div>`);
    bind(api, state);
    watchPractice(api, state);
    const list = state.root.querySelector('#practiceList');
    if (!api?.db) {
      list.innerHTML = emptySheet('Список после входа', parent ? 'Позвонить можно своему ребёнку.' : 'Позвонить можно коллеге или ученику.');
      return;
    }
    try {
      if (parent) {
        const rows = await api.db.from('family_children').select('id,full_name,status,linked_student_id,parent_id').eq('parent_id', api.user.id);
        const kids = (rows.data || []).filter((child) => child.status === 'confirmed' && child.linked_student_id);
        list.innerHTML = kids.length
          ? kids.map((child) => callCard(api, { full_name: child.full_name, role: 'student' }, child.linked_student_id)).join('')
          : emptySheet('Пока некому позвонить', 'Школа должна подтвердить ребёнка и связать его с кабинетом ученика. Других людей родитель отсюда не вызывает.');
      } else {
        const people = (await api.getProfiles()).filter((person) => person.id !== api.user?.id && ['teacher', 'admin', 'student'].includes(person.role));
        const colleagues = people.filter((person) => person.role === 'teacher' || person.role === 'admin');
        const students = people.filter((person) => person.role === 'student');
        const block = (title, rows) => (rows.length ? `<p class="lbl">${title}</p>${rows.map((person) => callCard(api, person)).join('')}` : '');
        list.innerHTML = (block('Коллеги', colleagues) + block('Ученики', students))
          || emptySheet('Список пуст', 'В кабинете нет коллег или учеников, которым можно позвонить.');
      }
      list.querySelectorAll('[data-call]').forEach((button) => button.addEventListener('click', () => joinPractice(api, button.dataset.call, button.dataset.name)));
    } catch (error) {
      list.innerHTML = emptySheet('Список не открылся', api.esc(error.message || 'Попробуйте ещё раз.'));
    }
  }

  function paintMore(api, state) {
    const staff = api.isTeacher() || api.isAdmin();
    const cards = [
      ['grades', 'Оценки', staff ? 'Балл от 0 до 100' : 'Ваши баллы', 'g'],
      ['attendance', 'Посещаемость', 'Кто был на уроке', 'b'],
      ['tests', 'Тесты', staff ? 'Черновик и вопросы' : 'Пройти тест', 'y'],
      ['schedule', 'Расписание', 'Вся неделя', 't'],
      ['messages', 'Сообщения', 'Написать', 'p'],
      ['notifications', 'Уведомления', 'Новости кабинета', 'o'],
    ];
    if (staff) cards.push(['review', 'Домашка', 'Проверить работы', 'g']);
    if (api.isAdmin()) cards.push(['people', 'Люди', 'Роли без кодов', 'g'], ['balances', 'Балансы', 'Поправить', 'b'], ['requests', 'Заявки', 'Семья и обучение', 'p']);
    cards.push(['profile', 'Профиль', firstName(api.profile) || 'Ваши данные', 'b']);
    const practice = staff
      ? `<button type="button" class="menu-card" data-open="practice"><span class="ib ib-g">▶</span><b>Попробовать видеозвонок</b><span class="s">Коллега или ученик</span></button>`
      : (api.isParent?.() ? `<button type="button" class="menu-card" data-open="practice"><span class="ib ib-g">▶</span><b>Позвонить ребёнку</b><span class="s">Только своему</span></button>` : '');
    state.root.innerHTML = shell(`${bar('Ещё')}<h2 class="tiles-title">Ещё</h2><div class="tiles-sheet"><p class="v1-hint">Всё остальное — крупными карточками. Нажмите нужную.</p><div class="menu-grid">${practice}${cards.map(([id, title, sub, tone]) => `<button type="button" class="menu-card" data-open="${id}"><span class="ib ib-${tone}">${title.slice(0, 1)}</span><b>${title}</b><span class="s">${sub}</span></button>`).join('')}<div class="menu-card wide off" aria-disabled="true"><span class="ib ib-r">₽</span><span class="txt"><b>Оплата</b><span class="s">Технические работы · пока нельзя</span></span><span class="v1-chip">скоро</span></div></div></div>`);
    bind(api, state);
  }

  async function paintGrades(api, state) {
    if (!api.db) { state.root.innerHTML = shell(`${bar('Оценки')}<h2 class="tiles-title">${api.isTeacher() || api.isAdmin() ? 'Выставить оценку' : 'Оценки'}</h2><div class="tiles-sheet">${emptySheet('Оценки появятся после входа', 'Балл хранится от 0 до 100.')}</div>`); bind(api, state); return; }
    const grades = (await api.db.from('grades').select('id,student_id,teacher_id,subject_id,grade,comment,created_at').order('created_at', { ascending: false }).limit(20)).data || [];
    const recent = grades.map((row) => `<article class="v1-soft v1-row"><span class="v1-av">${api.esc(row.grade)}</span><span style="flex:1"><b>${api.esc(api.personName(row.student_id, 'Ученик'))} · ${api.esc(api.subjectName(row.subject_id))}</b><span class="v1-hint" style="display:block">${api.esc(row.comment || 'Без комментария')} · ${api.esc(api.fmtDate(row.created_at))}</span></span><span class="v1-chip">/100</span></article>`).join('') || emptySheet('Оценок пока нет', 'Они появятся после проверки.');
    if (!(api.isTeacher() || api.isAdmin())) {
      const nums = grades.map((row) => Number(row.grade)).filter((n) => Number.isFinite(n));
      const avg = nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : '—';
      state.root.innerHTML = shell(`${bar('Оценки')}<h2 class="tiles-title">Оценки</h2><div class="tiles-sheet"><div class="v1-soft" style="text-align:center"><div class="v1-hint">Средний балл из 100</div><div style="font:700 48px Gelasio,Georgia,serif">${avg}</div></div>${recent}</div>`);
      bind(api, state);
      return;
    }
    if (!api.subjects().length) await api.getSubjects();
    const students = api.getAssignableStudents ? await api.getAssignableStudents() : [];
    const teachers = api.isAdmin() && api.getAssignableTeachers ? await api.getAssignableTeachers() : [];
    const subjects = api.subjects();
    const chips = subjects.map((item, index) => `<button type="button" class="choice ${index === 0 ? 'on' : ''}" data-subject="${api.esc(item.id)}">${api.esc(item.name)}</button>`).join('');
    const form = `<form class="v1-soft" id="gradeForm"><label class="lbl">Ученик<select class="field" name="student_id" required><option value="">Выберите ученика</option>${students.map((person) => `<option value="${api.esc(person.id)}">${api.esc(person.full_name)}</option>`).join('')}</select></label>${api.isAdmin() ? `<label class="lbl">Преподаватель<select class="field" name="teacher_id" required><option value="">Выберите преподавателя</option>${teachers.map((person) => `<option value="${api.esc(person.id)}">${api.esc(person.full_name)}</option>`).join('')}</select></label>` : ''}<p class="lbl">Предмет</p><div class="menu-grid" style="grid-template-columns:1fr 1fr;margin-bottom:12px">${chips}</div><input type="hidden" name="subject_id" value="${api.esc(subjects[0]?.id || '')}"><label class="lbl">Оценка · от 0 до 100<input class="score-input" name="grade" type="number" min="0" max="100" step="1" required placeholder="88"></label><p class="v1-hint">В журнале хранится балл 0–100, не школьная «пятёрка».</p><label class="lbl">Комментарий · по желанию<textarea class="field" name="comment" rows="3" placeholder="Что получилось"></textarea></label><button class="tiles-cta green" type="submit" style="min-height:56px">Сохранить оценку</button></form><p class="lbl">Недавно выставленные</p>${recent}`;
    state.root.innerHTML = shell(`${bar('Оценки')}<h2 class="tiles-title">Выставить оценку</h2><div class="tiles-sheet">${form}</div>`);
    bind(api, state);
    state.root.querySelectorAll('[data-subject]').forEach((button) => button.addEventListener('click', () => {
      state.root.querySelectorAll('[data-subject]').forEach((item) => item.classList.toggle('on', item === button));
      state.root.querySelector('[name="subject_id"]').value = button.dataset.subject;
    }));
    state.root.querySelector('#gradeForm').onsubmit = async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const payload = { student_id: data.get('student_id'), teacher_id: api.isAdmin() ? data.get('teacher_id') : api.user.id, subject_id: data.get('subject_id'), grade: Number(data.get('grade')), comment: data.get('comment') || null };
      if (!payload.student_id || !payload.subject_id || (api.isAdmin() && !payload.teacher_id)) { api.notify('Выберите ученика, предмет и, если нужно, преподавателя.', true); return; }
      const { error } = await api.db.from('grades').insert(payload);
      if (error) api.notify(error.message, true); else { api.notify('Оценка добавлена.'); paintGrades(api, state); }
    };
  }

  async function paintAttendance(api, state) {
    if (!api.db) { state.root.innerHTML = shell(`${bar('Урок')}<h2 class="tiles-title">Посещаемость</h2><div class="tiles-sheet">${emptySheet('Отметки появятся после входа', 'Ученик берётся из занятия.')}</div>`); bind(api, state); return; }
    const [lessonsRes, marksRes, kidsRes] = await Promise.all([
      api.db.from('lessons').select('id,subject_id,student_id,child_id,teacher_id,starts_at,status').order('starts_at', { ascending: false }).limit(40),
      api.db.from('attendance').select('id,lesson_id,student_id,child_id,status,comment,created_at').order('created_at', { ascending: false }).limit(20),
      api.db.from('family_children').select('id,full_name'),
    ]);
    const lessons = lessonsRes.data || [];
    const kids = kidsRes.data || [];
    const who = (lesson) => (lesson?.student_id ? api.personName(lesson.student_id, 'Ученик') : (kids.find((child) => child.id === lesson?.child_id)?.full_name || 'Ребёнок'));
    const recent = (marksRes.data || []).map((row) => {
      const lesson = lessons.find((item) => item.id === row.lesson_id);
      return `<article class="v1-soft v1-row"><span class="v1-av">${api.esc(initials(who(lesson)))}</span><span style="flex:1"><b>${api.esc(who(lesson))} · ${api.esc(api.subjectName(lesson?.subject_id))}</b><span class="v1-hint" style="display:block">${api.esc(ATTEND[row.status] || row.status)} · ${api.esc(api.fmtDate(row.created_at))}</span></span></article>`;
    }).join('') || emptySheet('Отметок пока нет', 'Они появятся после урока.');
    if (!(api.isTeacher() || api.isAdmin())) {
      state.root.innerHTML = shell(`${bar('Урок')}<h2 class="tiles-title">Посещаемость</h2><div class="tiles-sheet">${recent}</div>`);
      bind(api, state);
      return;
    }
    const options = lessons.map((lesson) => `<option value="${api.esc(lesson.id)}">${api.esc(api.fmtDate(lesson.starts_at))} · ${api.esc(api.subjectName(lesson.subject_id))} · ${api.esc(who(lesson))}</option>`).join('');
    const chips = Object.entries(ATTEND).map(([value, label], index) => `<button type="button" class="choice ${index === 0 ? 'on' : ''}" data-status="${value}">${label}</button>`).join('');
    const form = `<form class="v1-soft" id="attForm"><label class="lbl">Занятие<select class="field" name="lesson_id" id="lessonPick" required>${options}</select></label><div class="v1-soft" id="lessonWho" style="background:#faf6ec"><b>Ученик подставится из занятия</b></div><p class="lbl">Отметка</p><div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">${chips}</div><input type="hidden" name="status" value="present"><label class="v1-soft" style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" name="conducted" checked> <span><b>Занятие проведено.</b><span class="v1-hint" style="display:block">Занятие списывается с баланса только если ученик был или опоздал, и только с баланса этого преподавателя. Само по себе прошедшее время урок не списывает.</span></span></label><label class="lbl">Комментарий · по желанию<input class="field" name="comment"></label><button class="tiles-cta green" type="submit" style="min-height:56px">Сохранить отметку</button></form><p class="lbl">Недавние отметки</p>${recent}`;
    state.root.innerHTML = shell(`${bar('Урок')}<h2 class="tiles-title">Посещаемость</h2><div class="tiles-sheet">${form}</div>`);
    bind(api, state);
    const showWho = () => {
      const lesson = lessons.find((item) => item.id === state.root.querySelector('#lessonPick').value);
      state.root.querySelector('#lessonWho').innerHTML = lesson ? `<b>${api.esc(who(lesson))}</b><div class="v1-hint">${api.esc(api.subjectName(lesson.subject_id))} · ученик из занятия</div>` : '';
    };
    state.root.querySelector('#lessonPick').onchange = showWho;
    showWho();
    state.root.querySelectorAll('[data-status]').forEach((button) => button.addEventListener('click', () => {
      state.root.querySelectorAll('[data-status]').forEach((item) => item.classList.toggle('on', item === button));
      state.root.querySelector('[name="status"]').value = button.dataset.status;
    }));
    state.root.querySelector('#attForm').onsubmit = async (event) => {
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
      if (error) api.notify(error.message, true); else { api.notify('Отметка сохранена.'); paintAttendance(api, state); }
    };
  }

  async function paintReview(api, state) {
    if (!api.db || !(api.isTeacher() || api.isAdmin())) { state.root.innerHTML = shell(`${bar('Домашка')}<h2 class="tiles-title">Проверить домашку</h2><div class="tiles-sheet">${emptySheet('Проверка для преподавателя', 'Ученик сдаёт работу в своей домашке.')}</div>`); bind(api, state); return; }
    const [subs, tasks] = await Promise.all([
      api.db.from('homework_submissions').select('id,homework_id,student_id,child_id,answer,attachment_url,grade,teacher_feedback,submitted_at').order('submitted_at', { ascending: false }).limit(20),
      api.db.from('homework').select('id,title,subject_id,due_date,teacher_id'),
    ]);
    const kids = (await api.db.from('family_children').select('id,full_name')).data || [];
    const cards = (subs.data || []).map((row) => {
      const task = (tasks.data || []).find((item) => item.id === row.homework_id);
      const name = row.student_id ? api.personName(row.student_id, 'Ученик') : (kids.find((child) => child.id === row.child_id)?.full_name || 'Ребёнок');
      return `<article class="v1-soft"><div class="v1-row"><span class="v1-chip">${api.esc(api.subjectName(task?.subject_id))}</span><span class="v1-chip">${row.grade == null ? 'На проверке' : `${row.grade}/100`}</span></div><h3 style="font:700 22px Gelasio,Georgia,serif">${api.esc(task?.title || 'Задание')}</h3><p class="v1-hint">${api.esc(name)} · ${api.esc(api.fmtDate(row.submitted_at))}</p><p>${api.esc(row.answer || 'Текстового ответа нет.')}</p>${row.attachment_url ? `<button type="button" class="v1-chip" data-file="${api.esc(row.attachment_url)}">Открыть файл</button>` : ''}<form class="review-form" data-id="${api.esc(row.id)}"><label class="lbl">Оценка за работу · 0–100<input class="score-input" name="grade" type="number" min="0" max="100" value="${row.grade ?? ''}"></label><label class="lbl">Комментарий учителя<textarea class="field" name="feedback" rows="3">${api.esc(row.teacher_feedback || '')}</textarea></label><button class="tiles-cta green" type="submit" style="min-height:56px">Сохранить проверку</button></form></article>`;
    }).join('') || emptySheet('Работ на проверке нет', 'Когда ученик сдаст домашку, она появится здесь.');
    state.root.innerHTML = shell(`${bar('Домашка')}<h2 class="tiles-title">Проверить домашку</h2><div class="tiles-sheet">${cards}</div>`);
    bind(api, state);
    state.root.querySelectorAll('[data-file]').forEach((button) => button.addEventListener('click', async () => {
      const link = await api.signedUrl(button.dataset.file);
      if (link) window.open(link, '_blank', 'noopener'); else api.notify('Файл не открылся.', true);
    }));
    state.root.querySelectorAll('.review-form').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const grade = data.get('grade');
      const { error } = await api.db.rpc('grade_homework_submission', { _submission_id: form.dataset.id, _feedback: data.get('feedback') || null, _grade: grade === '' ? null : Number(grade) });
      if (error) api.notify(error.message, true); else { api.notify('Проверка сохранена.'); paintReview(api, state); }
    }));
  }

  async function paintTests(api, state) {
    if (!api.db) { state.root.innerHTML = shell(`${bar('Тесты')}<h2 class="tiles-title">Тесты</h2><div class="tiles-sheet">${emptySheet('Тесты появятся после входа', 'Черновик, вопрос, публикация и результат в процентах.')}</div>`); bind(api, state); return; }
    const tests = (await api.db.from('tests').select('id,title,description,subject_id,teacher_id,is_published').order('created_at', { ascending: false }).limit(30)).data || [];
    const results = (await api.db.from('test_results').select('id,test_id,student_id,score,completed_at').order('completed_at', { ascending: false }).limit(20)).data || [];
    const staff = api.isTeacher() || api.isAdmin();
    if (staff && !api.subjects().length) await api.getSubjects();
    const cards = tests.map((item) => `<article class="v1-soft"><div class="v1-row"><span class="ib ib-b" style="width:44px;height:44px;border-radius:14px;display:grid;place-items:center;color:#fff">Т</span><span style="flex:1"><b>${api.esc(item.title)}</b><span class="v1-hint" style="display:block">${api.esc(api.subjectName(item.subject_id))} · ${item.is_published ? 'опубликован' : 'черновик'}</span></span><span class="v1-chip">${item.is_published ? 'активен' : 'черновик'}</span></div><div class="v1-actions">${item.is_published && api.isStudent() ? `<button type="button" class="tiles-cta green" data-take="${api.esc(item.id)}" style="min-height:48px">Пройти</button>` : ''}${staff && !item.is_published ? `<button type="button" class="tiles-cta gold" data-publish="${api.esc(item.id)}" style="min-height:48px">Опубликовать</button>` : ''}</div></article>`).join('') || emptySheet('Тестов пока нет', 'Преподаватель создаёт черновик и добавляет вопросы.');
    const resultCards = results.map((row) => { const test = tests.find((item) => item.id === row.test_id); return `<article class="v1-soft v1-row"><span class="v1-av">${api.esc(initials(api.personName(row.student_id, 'У')))}</span><span style="flex:1"><b>${api.esc(test?.title || 'Тест')}</b><span class="v1-hint" style="display:block">${api.esc(api.personName(row.student_id, 'Ученик'))} · ${api.esc(api.fmtDate(row.completed_at))}</span></span><b>${api.esc(row.score)}%</b></article>`; }).join('');
    const testTeachers = api.isAdmin() && api.getAssignableTeachers ? await api.getAssignableTeachers() : [];
    const create = staff ? `<div class="v1-actions"><button type="button" class="tiles-cta green" id="showCreate" style="min-height:48px">Создать тест</button><button type="button" class="v1-pill" id="showQuestion">Вопрос</button></div><form class="v1-soft" id="testCreate" hidden><label class="lbl">Название<input class="field" name="title" required></label><label class="lbl">Предмет<select class="field" name="subject_id">${api.subjectOptions()}</select></label>${api.isAdmin() ? `<label class="lbl">Преподаватель<select class="field" name="teacher_id">${testTeachers.map((person) => `<option value="${api.esc(person.id)}">${api.esc(person.full_name)}</option>`).join('')}</select></label>` : ''}<label class="lbl">Описание<textarea class="field" name="description" rows="2"></textarea></label><button class="tiles-cta green" type="submit" style="min-height:52px">Сохранить черновик</button></form><form class="v1-soft" id="questionCreate" hidden><label class="lbl">Черновик<select class="field" name="test_id">${tests.filter((item) => !item.is_published).map((item) => `<option value="${api.esc(item.id)}">${api.esc(item.title)}</option>`).join('')}</select></label><label class="lbl">Вопрос<textarea class="field" name="question" required></textarea></label><label class="lbl">Варианты, каждый с новой строки<textarea class="field" name="options" id="optBox" required></textarea></label><label class="lbl">Правильный вариант<select class="field" name="correct_answer" id="optPick"><option value="">Сначала варианты</option></select></label><button class="tiles-cta green" type="submit" style="min-height:52px">Добавить вопрос</button></form>` : '';
    state.root.innerHTML = shell(`${bar('Тесты')}<h2 class="tiles-title">Тесты</h2><div class="tiles-sheet"><p class="v1-hint">Создавайте тесты, добавляйте вопросы и публикуйте ученикам.</p>${create}<p class="lbl">Ваши тесты</p>${cards}<p class="lbl">Результаты</p>${resultCards || emptySheet('Результатов нет', 'Процент появится после прохождения.')}<div id="runner"></div></div>`);
    bind(api, state);
    state.root.querySelector('#showCreate')?.addEventListener('click', () => { state.root.querySelector('#testCreate').hidden = false; });
    state.root.querySelector('#showQuestion')?.addEventListener('click', () => { state.root.querySelector('#questionCreate').hidden = false; });
    state.root.querySelector('#optBox')?.addEventListener('input', (event) => {
      const options = event.currentTarget.value.split('\n').map((line) => line.trim()).filter(Boolean);
      state.root.querySelector('#optPick').innerHTML = `<option value="">Выберите ответ</option>${options.map((option) => `<option value="${api.esc(option)}">${api.esc(option)}</option>`).join('')}`;
    });
    state.root.querySelector('#testCreate')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const { error } = await api.db.from('tests').insert({ subject_id: data.get('subject_id'), teacher_id: api.isAdmin() ? data.get('teacher_id') : api.user.id, title: String(data.get('title') || '').trim(), description: data.get('description') || null, is_published: false });
      if (error) api.notify(error.message, true); else { api.notify('Черновик создан.'); paintTests(api, state); }
    });
    state.root.querySelector('#questionCreate')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const options = String(data.get('options') || '').split('\n').map((line) => line.trim()).filter(Boolean);
      const correct = String(data.get('correct_answer') || '');
      if (options.length < 2 || !options.includes(correct)) { api.notify('Нужны варианты и правильный ответ из них.', true); return; }
      const inserted = await api.db.from('test_questions').insert({ test_id: data.get('test_id'), question: String(data.get('question') || '').trim(), options, points: 1 }).select('id').single();
      if (inserted.error) { api.notify(inserted.error.message, true); return; }
      const key = await api.db.from('test_question_keys').insert({ question_id: inserted.data.id, correct_answer: correct });
      if (key.error) api.notify(key.error.message, true); else { api.notify('Вопрос добавлен.'); paintTests(api, state); }
    });
    state.root.querySelectorAll('[data-publish]').forEach((button) => button.addEventListener('click', async () => {
      const { error } = await api.db.from('tests').update({ is_published: true }).eq('id', button.dataset.publish);
      if (error) api.notify(error.message, true); else { api.notify('Тест опубликован.'); paintTests(api, state); }
    }));
    state.root.querySelectorAll('[data-take]').forEach((button) => button.addEventListener('click', () => openAttempt(api, state, button.dataset.take)));
  }

  async function openAttempt(api, state, testId) {
    const { data: questions, error } = await api.db.from('test_questions').select('id,question,options,points').eq('test_id', testId);
    if (error || !questions?.length) { api.notify(error?.message || 'В тесте пока нет вопросов.', true); return; }
    const box = state.root.querySelector('#runner');
    box.innerHTML = `<form class="v1-soft" id="attempt">${questions.map((question, index) => {
      let options = question.options;
      if (typeof options === 'string') { try { options = JSON.parse(options); } catch { options = []; } }
      if (!Array.isArray(options)) options = [];
      return `<p><b>${index + 1}. ${api.esc(question.question)}</b></p>${options.map((option) => `<label class="v1-soft" style="display:flex;gap:8px"><input type="radio" name="q_${api.esc(question.id)}" value="${api.esc(option)}" required> ${api.esc(option)}</label>`).join('')}`;
    }).join('')}<button class="tiles-cta green" type="submit">Отправить ответы</button></form>`;
    box.querySelector('#attempt').onsubmit = async (event) => {
      event.preventDefault();
      const answers = {};
      questions.forEach((question) => { const picked = box.querySelector(`input[name="q_${CSS.escape(question.id)}"]:checked`); if (picked) answers[question.id] = picked.value; });
      const { data, error: submitError } = await api.db.rpc('submit_test', { _test_id: testId, _answers: answers });
      if (submitError) api.notify(submitError.message, true); else { api.notify(`Тест завершён. Результат: ${data}%`); paintTests(api, state); }
    };
  }

  async function paintMessages(api, state) {
    if (!api.db) { state.root.innerHTML = shell(`${bar('Сообщения')}<h2 class="tiles-title">Сообщения</h2><div class="tiles-sheet">${emptySheet('Переписка после входа', 'Можно написать по имени.')}</div>`); bind(api, state); return; }
    const memberships = await api.db.from('conversation_members').select('conversation_id').eq('user_id', api.user.id);
    const ids = (memberships.data || []).map((row) => row.conversation_id);
    const conv = ids.length ? await api.db.from('conversations').select('id,title,created_at').in('id', ids).order('created_at', { ascending: false }) : { data: [] };
    const people = (await api.getProfiles()).filter((person) => person.id !== api.user.id);
    const cards = (conv.data || []).map((item) => `<button type="button" class="v1-soft v1-row" data-chat="${api.esc(item.id)}" style="width:100%"><span class="v1-av">${api.esc(initials(item.title || 'Ч'))}</span><span style="flex:1;text-align:left"><b>${api.esc(item.title || 'Личная переписка')}</b><span class="v1-hint" style="display:block">${api.esc(api.fmtDate(item.created_at))}</span></span></button>`).join('') || emptySheet('Переписок нет', 'Начните новую по имени.');
    state.root.innerHTML = shell(`${bar('Сообщения')}<h2 class="tiles-title">Сообщения</h2><div class="tiles-sheet">${cards}<form class="v1-soft" id="newChat"><label class="lbl">Кому<select class="field" name="other_user_id">${people.map((person) => `<option value="${api.esc(person.id)}">${api.esc(person.full_name)}</option>`).join('')}</select></label><label class="lbl">Тема<input class="field" name="title" placeholder="Например, математика"></label><button class="tiles-cta green" type="submit" style="min-height:56px">Написать</button></form><div id="thread"></div></div>`);
    bind(api, state);
    const openThread = async (chatId) => {
      await api.db.rpc('mark_conversation_read', { _conversation_id: chatId });
      const { data: messages } = await api.db.from('messages').select('id,sender_id,content,created_at').eq('conversation_id', chatId).order('created_at');
      state.root.querySelector('#thread').innerHTML = `<div class="v1-soft">${(messages || []).map((item) => `<p><b>${item.sender_id === api.user.id ? 'Вы' : api.esc(api.personName(item.sender_id, 'Собеседник'))}</b> ${api.esc(item.content)}</p>`).join('') || '<p class="v1-hint">Сообщений пока нет.</p>'}<form id="sendChat"><textarea class="field" name="content" required placeholder="Сообщение"></textarea><button class="tiles-cta green" type="submit" style="min-height:52px">Отправить</button></form></div>`;
      state.root.querySelector('#sendChat').onsubmit = async (event) => {
        event.preventDefault();
        const content = new FormData(event.currentTarget).get('content');
        const { error } = await api.db.rpc('send_message', { _conversation_id: chatId, _content: content });
        if (error) api.notify(error.message, true); else openThread(chatId);
      };
    };
    state.root.querySelectorAll('[data-chat]').forEach((button) => button.addEventListener('click', () => openThread(button.dataset.chat)));
    state.root.querySelector('#newChat').onsubmit = async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const { data: id, error } = await api.db.rpc('create_conversation', { _other_user_id: data.get('other_user_id'), _title: data.get('title') || null });
      if (error) api.notify(error.message, true); else { api.notify('Переписка создана.'); state.chatId = id; paintMessages(api, state); }
    };
  }

  async function paintNotes(api, state) {
    if (!api.db) { state.root.innerHTML = shell(`${bar('Ещё')}<h2 class="tiles-title">Уведомления</h2><div class="tiles-sheet">${emptySheet('Пока пусто', 'Новости кабинета появятся здесь.')}</div>`); bind(api, state); return; }
    const rows = (await api.db.from('ng_notifications').select('id,title,body,is_read,created_at').order('created_at', { ascending: false }).limit(40)).data || [];
    state.root.innerHTML = shell(`${bar('Ещё')}<h2 class="tiles-title">Уведомления</h2><div class="tiles-sheet">${rows.map((row) => `<article class="v1-soft"><b>${api.esc(row.title || 'Сообщение')}</b><p>${api.esc(row.body || '')}</p><p class="v1-hint">${api.esc(api.fmtDate(row.created_at))}</p>${row.is_read ? '' : `<button type="button" class="v1-chip" data-read="${api.esc(row.id)}">Прочитано</button>`}</article>`).join('') || emptySheet('Пока ничего нет', 'Новые задания и оценки появятся карточками.')}</div>`);
    bind(api, state);
    state.root.querySelectorAll('[data-read]').forEach((button) => button.addEventListener('click', async () => {
      const { error } = await api.db.from('ng_notifications').update({ is_read: true }).eq('id', button.dataset.read);
      if (error) api.notify(error.message, true); else paintNotes(api, state);
    }));
  }

  async function paintProfile(api, state) {
    const profile = api.profile || {};
    if (!api.db) { state.root.innerHTML = shell(`${bar('Профиль')}<h2 class="tiles-title">Профиль</h2><div class="tiles-sheet">${emptySheet('Профиль после входа', 'Имя, почта и выход из кабинета.')}</div>`); bind(api, state); return; }
    state.root.innerHTML = shell(`${bar('Профиль')}<h2 class="tiles-title">Профиль</h2><div class="tiles-sheet"><div class="v1-soft" style="text-align:center"><span class="v1-av" style="width:72px;height:72px;font-size:28px">${api.esc(initials(profile.full_name))}</span><div style="font:700 28px Gelasio,Georgia,serif">${api.esc(profile.full_name || 'Без имени')}</div><div class="v1-hint">${api.esc(api.roleNames[profile.role] || '')}</div></div><form class="v1-soft" id="profileForm"><label class="lbl">Имя<input class="field" name="full_name" value="${api.esc(profile.full_name || '')}" required></label><label class="lbl">Телефон<input class="field" name="phone" value="${api.esc(profile.phone || '')}"></label><p class="v1-hint">Почта: ${api.esc(api.user?.email || '')}</p><button class="tiles-cta green" type="submit" style="min-height:56px">Сохранить</button></form><div class="v1-soft v1-row off"><span class="ib ib-r" style="width:42px;height:42px;border-radius:14px;display:grid;place-items:center">₽</span><span><b>Оплата</b><span class="v1-hint" style="display:block">Технические работы</span></span></div><button type="button" class="v1-pill" id="leaveAccount">Выйти из кабинета</button></div>`);
    bind(api, state);
    state.root.querySelector('#profileForm').onsubmit = async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const { error } = await api.db.from('profiles').update({ full_name: String(data.get('full_name') || '').trim(), phone: data.get('phone') || null }).eq('id', api.user.id);
      if (error) api.notify(error.message, true); else api.notify('Профиль обновлён.');
    };
    state.root.querySelector('#leaveAccount').onclick = () => document.querySelector('#logoutBtn')?.click();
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
      isStudent: () => role === 'student',
    };
    if (screen === 'more') paintMore(api, fake);
    else if (screen === 'grades') paintGrades(api, fake);
    else if (screen === 'attendance') paintAttendance(api, fake);
    else if (screen === 'tests') paintTests(api, fake);
    else if (screen === 'review') paintReview(api, fake);
    else if (screen === 'practice') paintPractice(api, fake);
    else if (screen === 'call-settings') paintCallSettings(api, fake);
    else if (screen === 'today') paintTeacher(null, { ...fake, root });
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
    state.root.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', () => {
      const id = button.dataset.go;
      if (['grades', 'attendance', 'tests', 'messages', 'notifications', 'profile', 'review', 'schedule', 'people', 'balances', 'requests'].includes(id)) { state.screen = id; show(api, state); }
      else api.renderSection?.(id);
    }));
    state.root.querySelectorAll('[data-child]').forEach((button) => button.addEventListener('click', () => {
      state.child = (state.children || []).find((child) => child.id === button.dataset.child) || null;
      sessionStorage.setItem('ng-active-child', state.child?.id || '');
      state.screen = 'home';
      show(api, state);
    }));
    state.root.querySelectorAll('[data-call]').forEach((button) => button.addEventListener('click', () => joinPractice(api, button.dataset.call, button.dataset.name)));
    state.root.querySelectorAll('[data-join]').forEach((button) => button.addEventListener('click', () => {
      const lesson = (state.lessons || []).find((item) => item.id === button.dataset.join);
      if (lesson) joinCall(api, lesson);
    }));
  }

  async function paintDeskWork(api, state) {
    const leftHost = document.createElement('div');
    const rightHost = document.createElement('div');
    await paintGrades(api, { ...state, root: leftHost });
    await paintAttendance(api, { ...state, root: rightHost });
    state.root.innerHTML = shell(`${bar('Учитель')}<h2 class="tiles-title">Оценка и посещаемость</h2><div class="tiles-sheet"><div class="v1-cols"><div id="deskL"></div><div id="deskR"></div></div></div>`);
    const left = leftHost.querySelector('.tiles-sheet');
    const right = rightHost.querySelector('.tiles-sheet');
    if (left) state.root.querySelector('#deskL').append(...left.childNodes);
    if (right) state.root.querySelector('#deskR').append(...right.childNodes);
    bind(api, state);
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
    else if (state.screen === 'grades' || state.screen === 'attendance') {
      if (window.matchMedia('(min-width:900px)').matches && (api.isTeacher() || api.isAdmin())) paintDeskWork(api, state);
      else if (state.screen === 'attendance') paintAttendance(api, state);
      else paintGrades(api, state);
    }
    else if (state.screen === 'tests') paintTests(api, state);
    else if (state.screen === 'messages') paintMessages(api, state);
    else if (state.screen === 'notifications') paintNotes(api, state);
    else if (state.screen === 'profile') paintProfile(api, state);
    else if (state.screen === 'review') paintReview(api, state);
    else if (state.screen === 'practice') paintPractice(api, state);
    else if (state.screen === 'call-settings') paintCallSettings(api, state);
    else if (state.screen === 'today') paintTeacher(api, state);
    else if (api.isTeacher()) paintHome(api, state);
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
    if (api.isTeacher()) {
      const from = new Date(); from.setHours(0, 0, 0, 0);
      const result = await api.db.from('lessons').select('id,subject_id,student_id,child_id,starts_at,duration_minutes,status,notes').gte('starts_at', from.toISOString()).order('starts_at', { ascending: true }).limit(30);
      state.lessons = (result.data || []).filter((lesson) => lesson.status !== 'cancelled');
      paintHome(api, state);
      return;
    }
    if (api.isAdmin()) { paintAdmin(api, state); return; }
    await refresh(api, state);
  }

  window.NGTiles = {
    open,
    preview: paintPreview,
    backbar: () => '<p><button type="button" class="tiles-back" style="color:#17352a" onclick="document.querySelector(\'#dashNav button[data-section=overview]\')?.click()">← Домой</button></p>',
  };
})();
