// Вход, «Моя история» и «В этом году». Данные лежат на отдельном сервере в России.
(function () {
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    const LIVE = true;
    if (!local && !LIVE) return;
    const API = local ? 'http://' + location.hostname + ':8780' : 'https://api.thehistory.pro';

    const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
    const MOODS = [['😄', 'классно'], ['🙂', 'хорошо'], ['😐', 'нейтрально'], ['🙁', 'так себе'], ['😢', 'тяжело']];
    const ASK = ['Что ты помнишь из того лета?', 'Кто был рядом и что он тогда сказал?', 'Чего ты боялся и как с этим справился?',
        'Какая песня сразу возвращает тебя туда?', 'Что случилось впервые в жизни?'];

    let user = null;
    let chapters = [];   // свои главы
    let root, pop, logBtn, ask = 0;

    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = s => s.toLowerCase().replace(/ё/g, 'е').trim();
    const season = () => { const m = new Date().getMonth(); return m === 11 || m < 2 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn'; };

    async function api(method, path, body, file) {
        let response;
        try {
            response = await fetch(API + path, {
                method: method,
                credentials: 'include',
                headers: file ? { 'Content-Type': file.type } : body ? { 'Content-Type': 'application/json' } : {},
                body: file || (body ? JSON.stringify(body) : undefined)
            });
        } catch (e) {
            throw new Error('Нет связи с сервером. Попробуй ещё раз.');
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const expired = response.status === 401 && path !== '/api/login';
            if (expired) setUser(null);
            const error = new Error(data.error || 'Что-то пошло не так');
            error.expired = expired;
            throw error;
        }
        return data;
    }

    function setUser(value) {
        user = value;
        if (!user) chapters = [];
        if (user) logBtn.textContent = user.login + ' ▾';
        else logBtn.innerHTML = '<ion-icon name="power"></ion-icon> Log';
    }

    // ---------- окна ----------

    // Рисует экран. Обработчики вешаются по data-a, чтобы не писать код в разметке
    function paint(box, html, actions) {
        box.innerHTML = html;
        box.hidden = false;
        box.onclick = e => {
            const el = e.target.closest('[data-a]');
            if (el && actions[el.dataset.a]) {
                e.preventDefault();
                if (el.classList.contains('loading')) return;
                run(() => {
                    const result = actions[el.dataset.a](el.dataset.v, el);
                    if (!result || el.tagName !== 'BUTTON') return result;
                    el.classList.add('loading');
                    return result.finally(() => el.classList.remove('loading'));
                });
            }
        };
    }

    async function run(fn) {
        try { await fn(); } catch (e) {
            if (e.expired) return login();
            alertBox(e.message);
        }
    }

    function close() { root.hidden = true; root.innerHTML = ''; leaveTab(); }

    // место между заголовком года и вкладками
    function fit() {
        if (!root.classList.contains('mem-in')) return;
        const box = document.querySelector('.modal-content').getBoundingClientRect();
        Object.assign(root.style, { top: box.top + 'px', left: box.left + 'px', width: box.width + 'px', height: box.height + 'px' });
    }
    function leaveTab() {
        const tab = document.querySelector('.mem-tab');
        if (!tab || !tab.classList.contains('active')) return;
        tab.classList.remove('active');
        const shown = document.querySelector('.modal-content .tab-content.active');
        const number = shown && shown.id.match(/tab(\d)$/);
        const buttons = document.querySelectorAll('.modal-tabs .tab-button:not(.mem-tab)');
        if (number && buttons[number[1] - 1]) buttons[number[1] - 1].classList.add('active');
    }
    function closePop() { pop.hidden = true; pop.innerHTML = ''; }

    function popup(html, actions) {
        paint(pop, `<div class="mem-pop">${html}</div>`, Object.assign({ no: closePop }, actions));
    }
    function alertBox(text) { popup(`<p>${esc(text)}</p><div class="mem-row"><button class="mem-btn" data-a="no">Понятно</button></div>`); }
    function confirmBox(text, yes, action) {
        popup(`<p>${esc(text)}</p><div class="mem-row"><button class="mem-btn" data-a="yes">${esc(yes)}</button><button class="mem-btn alt" data-a="no">Отмена</button></div>`,
            { yes: async () => { closePop(); await action(); } });
    }

    function screen(title, html, actions, back, inTab) {
        root.className = inTab ? 'mem-root mem-in' : 'mem-root';
        root.removeAttribute('style');
        paint(root, `<div class="mem-window"><div class="mem-bar">${back ? '<button class="mem-x" data-a="back" aria-label="Назад">←</button>' : ''}
            <h2>${esc(title)}</h2><button class="mem-x" data-a="close" aria-label="Закрыть">×</button></div><div class="mem-body">${html}</div></div>`,
            Object.assign({ close: close, back: back }, actions));
        root.scrollTop = 0;
        fit();
    }

    function veil(html, actions) {
        root.removeAttribute('style');
        root.className = 'mem-veil';
        paint(root, `<div class="mem-tree" style="background-image:url(/img/season/${season()}.webp)"></div>${html}`,
            Object.assign({ close: close }, actions));
    }

    function birthFields() {
        const select = (name, hint, options) => `<select name="${name}" required aria-label="${hint}"><option value="">${hint}</option>${options}</select>`;
        const option = (value, label) => `<option value="${value}">${label}</option>`;
        const now = new Date().getFullYear();
        return select('day', 'День', Array.from({ length: 31 }, (_, i) => option(i + 1, i + 1)).join(''))
            + select('month', 'Месяц', MONTHS.map((name, i) => option(i + 1, name)).join(''))
            + select('year', 'Год', Array.from({ length: now - 1929 }, (_, i) => option(now - i, now - i)).join(''));
    }

    // ---------- вход и регистрация ----------

    const SKIP = '<button type="button" class="mem-skip" data-a="close">Продолжить без регистрации</button><a class="mem-policy" href="/privacy/" target="_blank" rel="noopener">Политика конфиденциальности</a>';

    const input = (name, type, hint, extra) => `<input name="${name}" type="${type}" placeholder="${hint}" required ${extra || ''}>`;

    function onSubmit(handler) {
        const form = root.querySelector('form');
        form.onsubmit = e => {
            e.preventDefault();
            const button = form.querySelector('.mem-go');
            button.disabled = true;
            button.classList.add('loading');
            run(() => handler(Object.fromEntries(new FormData(form)))).finally(() => {
                button.disabled = false;
                button.classList.remove('loading');
            });
        };
    }

    async function enter(next) {
        setUser(await api('GET', '/api/me'));
        close();
        await (next || life)();
    }

    function login(next) {
        veil(`<form class="mem-glass"><button type="button" class="mem-gx" data-a="close" aria-label="Закрыть">×</button><h2>Вход</h2>
            ${input('login', 'text', 'Логин', 'autocomplete="username" maxlength="30"')}
            ${input('password', 'password', 'Пароль', 'autocomplete="current-password" maxlength="128"')}
            <button class="mem-go">Войти</button><button type="button" class="mem-go line" data-a="reg">Создать аккаунт</button>${SKIP}</form>`,
            { reg: () => register(next) });
        onSubmit(async data => { await api('POST', '/api/login', data); await enter(next); });
    }

    function register(next) {
        veil(`<form class="mem-glass"><button type="button" class="mem-gx" data-a="close" aria-label="Закрыть">×</button><h2>Регистрация</h2>
            ${input('login', 'text', 'Логин', 'autocomplete="username" minlength="3" maxlength="30"')}
            ${input('password', 'password', 'Пароль, от 8 символов', 'autocomplete="new-password" minlength="8" maxlength="128"')}
            ${input('again', 'password', 'Повторите пароль', 'autocomplete="new-password"')}
            ${input('email', 'email', 'Почта', 'autocomplete="email" maxlength="120"')}
            <div class="mem-label">Дата рождения<div class="mem-birth">${birthFields()}</div></div>
            <label class="mem-agree"><input type="checkbox" required><span>Согласен на обработку персональных данных по <a href="/privacy/" target="_blank" rel="noopener">политике конфиденциальности</a></span></label>
            <button class="mem-go">Создать аккаунт</button><button type="button" class="mem-go line" data-a="in">У меня уже есть аккаунт</button>${SKIP}</form>`,
            { in: () => login(next) });
        onSubmit(async data => {
            if (data.password !== data.again) throw new Error('Пароли не совпадают');
            await api('POST', '/api/register', { login: data.login, password: data.password, email: data.email, birth: `${data.year}-${data.month.padStart(2, '0')}-${data.day.padStart(2, '0')}`, consent: true });
            await enter(next);
        });
    }

    // ---------- моё ----------

    async function load() { chapters = await api('GET', '/api/chapters'); }

    const line = (c, note) => `<button class="mem-line" data-a="open" data-v="${c.id}">${c.mood != null ? MOODS[c.mood][0] + ' ' : ''}${esc(c.title)}
        <span>${note ? esc(note) + ' · ' : ''}${MONTHS[c.month]}</span></button>`;

    async function myStory() {
        await load();
        const years = [...new Set(chapters.map(c => c.year))];
        screen('Моя история', `<div class="mem-row top"><button class="mem-btn" data-a="add">+ Новая глава</button></div>` +
            (years.map(y => `<div class="mem-year">${y}</div>` + chapters.filter(c => c.year === y).reverse().map(c => line(c)).join('')).join('')
                || '<p class="mem-muted">Пока пусто. Начни с того, что помнится ярче всего.</p>'),
            { add: () => editor(null, null, myStory), open: id => show(chapters.find(c => c.id === +id), chapters, myStory) });
    }

    const years = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'год' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'года' : 'лет');

    async function life() {
        await load();
        const born = +user.birth.slice(0, 4), now = new Date().getFullYear();
        let cells = '';
        for (let i = 0; i < 100; i++) {
            const y = born + i, n = chapters.filter(c => c.year === y).length;
            cells += `<button class="mem-sq${y <= now ? ' lived' : ''}${n ? ' full' : ''}" ${y <= now ? `data-a="year" data-v="${y}"` : 'disabled'}
                title="${y} год, тебе ${years(i)}${n ? ', глав: ' + n : ''}">${i}</button>`;
        }
        screen('Моя жизнь', `<p class="mem-muted">Каждый квадрат – это год твоей жизни, цифра – сколько тебе в нём исполнилось. Нажми на прожитый, чтобы вспомнить…</p><div class="mem-life">${cells}</div>`,
            { year: y => toSlider(+y) });
    }

    // квадрат переносит на этот год в слайдере; если года там ещё нет, открываем свои воспоминания
    function toSlider(y) {
        const swiper = document.querySelector('.tranding-slider').swiper;
        const at = swiper ? [...swiper.slides].findIndex(el => +el.dataset.yearId === y && !el.classList.contains('no-click')) : -1;
        if (at < 0) return yearOf(y);
        close();
        swiper.slideTo(at);
        // открываем окно года тем же путём, что и переход по ссылке в scr.js
        history.pushState({ deepLink: true, yearId: String(y), tabNum: 1, articleIndex: 0 }, '', `/${y}/`);
        dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    }

    function yearOf(y) {
        const list = chapters.filter(c => c.year === y).reverse();
        screen(`${y} год · тебе ${years(y - +user.birth.slice(0, 4))}`,
            (list.map(c => line(c)).join('') || '<p class="mem-muted">За этот год пока ничего. Что ты помнишь?</p>') +
            `<div class="mem-row"><button class="mem-btn" data-a="add">+ Воспоминание за ${y}</button></div>`,
            { add: () => editor(null, y, life), open: id => show(chapters.find(c => c.id === +id), chapters, () => yearOf(y)) }, life);
    }

    // ---------- глава ----------

    const photoUrl = id => API + '/api/photos/' + id;

    function show(chapter, list, back) {
        const mine = chapters.some(c => c.id === chapter.id);
        const order = [...list].sort((a, b) => a.year - b.year || a.month - b.month || a.id - b.id);
        const at = order.findIndex(c => c.id === chapter.id), older = order[at - 1], newer = order[at + 1];
        screen(mine ? 'Моя история' : 'В этом году',
            `<div class="mem-page"><h3>${chapter.mood != null ? MOODS[chapter.mood][0] + ' ' : ''}${esc(chapter.title)}</h3>
            <div class="mem-muted">${chapter.author ? esc(chapter.author) + ' · ' : ''}${MONTHS[chapter.month]} ${chapter.year}
            ${mine ? '<span class="mem-badge">' + (chapter.public ? 'видят все' : 'только для меня') + '</span>' : ''}</div>
            ${chapter.text.split('\n').map(p => `<p>${esc(p)}</p>`).join('')}
            ${chapter.photos.map(id => `<img class="mem-photo" src="${photoUrl(id)}" alt="">`).join('')}
            <div class="mem-row between"><button class="mem-btn alt" data-a="older" ${older ? '' : 'disabled'}>← Раньше</button>
            <button class="mem-btn ${mine ? 'alt' : ''}" data-a="same">У меня тоже было</button>
            <button class="mem-btn alt" data-a="newer" ${newer ? '' : 'disabled'}>Дальше →</button></div>
            ${mine ? '<div class="mem-row"><button class="mem-btn" data-a="edit">Исправить</button><button class="mem-btn quiet" data-a="del">Удалить</button></div>' : ''}</div>`,
            {
                older: () => show(older, list, back),
                newer: () => show(newer, list, back),
                same: () => user ? editor(null, chapter.year, back) : login(async () => { await load(); editor(null, chapter.year, back); }),
                edit: () => editor(chapters.find(c => c.id === chapter.id), null, back),
                del: () => confirmBox('Удалить главу вместе с фото? Вернуть её будет нельзя.', 'Удалить', async () => {
                    await api('DELETE', '/api/chapters/' + chapter.id);
                    await load();
                    await back();
                })
            }, back);
    }

    function editor(old, year, back) {
        let id = old ? old.id : null;
        let mood = old ? old.mood : null;
        let kept = old ? [...old.photos] : [];
        let added = [];
        let dirty = false;
        const thisYear = new Date().getFullYear();

        const leave = to => () => dirty ? confirmBox('Текст не сохранён. Выйти без сохранения?', 'Выйти', to) : to();

        screen(old ? 'Исправить главу' : 'Новая глава',
            `<div class="mem-page"><div class="mem-when"><select name="month"><option value="">месяц</option>
            ${MONTHS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select>
            <input name="year" type="number" placeholder="год" min="1900" max="${thisYear}" value="${old ? old.year : year || ''}"></div>
            <input name="title" class="mem-name" placeholder="Название главы" maxlength="100">
            <div class="mem-ask"><b data-q>${ASK[ask]}</b><a href="#" data-a="ask">другой вопрос</a></div>
            <textarea name="text" maxlength="3000" placeholder="${ASK[ask]}"></textarea>
            <div class="mem-muted mem-count"></div>
            <div class="mem-moods">${MOODS.map((m, i) => `<button type="button" title="${m[1]}" aria-label="${m[1]}" data-a="mood" data-v="${i}">${m[0]}</button>`).join('')}</div>
            <div class="mem-thumbs"></div>
            <label class="mem-btn alt mem-file">+ Фото<input type="file" accept="image/jpeg,image/png,image/webp" multiple></label>
            ${user.admin ? `<label class="mem-agree"><input name="public" type="checkbox" ${old && old.public ? 'checked' : ''}><span>Показывать всем во вкладке «В этом году»</span></label>` : ''}
            <div class="mem-row"><button class="mem-btn" data-a="save">Сохранить</button></div></div>`,
            {
                close: leave(close),
                back: leave(back),
                ask: () => {
                    ask = (ask + 1) % ASK.length;
                    field('text').placeholder = root.querySelector('[data-q]').textContent = ASK[ask];
                },
                mood: v => { mood = mood === +v ? null : +v; dirty = true; drawMood(); },
                unphoto: v => confirmBox('Убрать это фото?', 'Убрать', async () => {
                    if (v[0] === 'k') {
                        const photo = kept[+v.slice(1)];
                        await api('DELETE', '/api/photos/' + photo);
                        kept = kept.filter(p => p !== photo);
                    } else added.splice(+v.slice(1), 1);
                    drawPhotos();
                }),
                save: async (_, button) => {
                    const body = {
                        year: +field('year').value, month: field('month').value === '' ? null : +field('month').value,
                        title: field('title').value.trim() || 'Без названия', text: field('text').value, mood: mood,
                        public: !!(user.admin && field('public').checked)
                    };
                    if (!body.year || body.month === null) throw new Error('Выбери месяц и год');
                    if (!body.text.trim()) throw new Error('Напиши, что было');
                    button.disabled = true;
                    try {
                        if (id) await api('PUT', '/api/chapters/' + id, body);
                        else id = (await api('POST', '/api/chapters', body)).id;
                        while (added.length) {
                            kept.push((await api('POST', `/api/chapters/${id}/photos`, null, added[0])).id);
                            added.shift();
                        }
                    } finally {
                        button.disabled = false;
                        drawPhotos();
                    }
                    dirty = false;
                    await load();
                    show(chapters.find(c => c.id === id), chapters, back);
                }
            }, true);

        const field = name => root.querySelector(`[name="${name}"]`);
        const drawMood = () => root.querySelectorAll('.mem-moods button').forEach((b, i) => b.classList.toggle('on', i === mood));
        const count = () => { root.querySelector('.mem-count').textContent = field('text').value.length + ' / 3000'; };
        function drawPhotos() {
            const thumb = (src, v) => `<button type="button" data-a="unphoto" data-v="${v}" title="Убрать фото"><img src="${src}" alt=""><i>×</i></button>`;
            root.querySelector('.mem-thumbs').innerHTML = kept.map((p, i) => thumb(photoUrl(p), 'k' + i)).join('') +
                added.map((f, i) => thumb(URL.createObjectURL(f), 'a' + i)).join('');
        }

        if (old) {
            field('month').value = old.month;
            field('title').value = old.title;
            field('text').value = old.text;
        }
        drawMood(); drawPhotos(); count();
        root.querySelector('.mem-page').oninput = () => { dirty = true; count(); };
        root.querySelector('input[type=file]').onchange = e => {
            const files = [...e.target.files];
            if (files.some(f => f.size > 10 * 1024 * 1024)) alertBox('Фото больше 10 МБ не загрузить');
            added = added.concat(files.filter(f => f.size <= 10 * 1024 * 1024)).slice(0, 10 - kept.length);
            dirty = true;
            e.target.value = '';
            drawPhotos();
        };
    }

    // ---------- настройки и меню ----------

    function settings() {
        const field = name => root.querySelector(`[name=${name}]`).value;
        const current = name => {
            if (!field(name)) throw new Error('Введи текущий пароль');
            return field(name);
        };
        screen('Настройки', `<div class="mem-page"><p>Логин: <b>${esc(user.login)}</b></p>
            <p>Дата рождения: ${esc(user.birth.split('-').reverse().join('.'))}</p>
            <p class="mem-muted">Указывается один раз: по ней строится «Моя жизнь».</p>
            <h3>Почта</h3>
            <input name="email" type="email" value="${esc(user.email)}" autocomplete="email" maxlength="120">
            <input name="mailpass" type="password" placeholder="Текущий пароль" autocomplete="current-password">
            <div class="mem-row"><button class="mem-btn alt" data-a="mail">Сменить почту</button></div>
            <h3>Пароль</h3>
            <input name="oldpass" type="password" placeholder="Текущий пароль" autocomplete="current-password">
            <input name="newpass" type="password" placeholder="Новый пароль, от 8 символов" autocomplete="new-password" maxlength="128">
            <div class="mem-row"><button class="mem-btn alt" data-a="pass">Сменить пароль</button></div>
            <h3>Удалить аккаунт</h3><p class="mem-muted">Удалятся все главы и фото. Вернуть будет нельзя.</p>
            <input name="password" type="password" placeholder="Пароль для подтверждения" autocomplete="current-password">
            <div class="mem-row"><button class="mem-btn alt" data-a="drop">Удалить аккаунт</button></div></div>`,
            {
                mail: async () => {
                    const email = field('email').trim();
                    await api('PUT', '/api/me', { password: current('mailpass'), email: email });
                    user.email = email;
                    settings();
                    alertBox('Почта изменена');
                },
                pass: async () => {
                    const password = current('oldpass'), next = field('newpass');
                    if (next.length < 8) throw new Error('Новый пароль: от 8 символов');
                    await api('PUT', '/api/me', { password: password, new_password: next });
                    settings();
                    alertBox('Пароль изменён. На других устройствах нужно войти заново.');
                },
                drop: () => {
                    const password = root.querySelector('[name=password]').value;
                    if (!password) throw new Error('Введи пароль');
                    confirmBox('Точно удалить аккаунт со всеми главами?', 'Удалить навсегда', async () => {
                        await api('DELETE', '/api/me', { password: password });
                        setUser(null);
                        close();
                    });
                }
            });
    }

    function menu() {
        if (!user) return login();
        root.className = 'mem-menu-back';
        paint(root, `<nav class="mem-menu"><button type="button" class="mem-grip" data-a="close" aria-label="Свернуть"></button><button data-a="life">Моя жизнь</button><button data-a="story">Моя история</button>
            <button data-a="settings">Настройки</button><button data-a="out">Выйти</button><a class="mem-policy" href="/privacy/" target="_blank" rel="noopener">Политика конфиденциальности</a></nav>`,
            {
                close: close, life: life, story: myStory, settings: settings,
                out: async () => { await api('POST', '/api/logout'); setUser(null); close(); }
            });
        const pick = root.onclick;
        root.onclick = e => e.target === root ? close() : pick(e); // клик мимо меню закрывает его
    }

    // панель снизу тянется за пальцем вниз и закрывается; страница под ней не двигается и не обновляется
    function swipeDown(box, shut) {
        let sheet = null, from = 0, shift = 0;
        box.addEventListener('touchstart', e => {
            sheet = window.innerWidth <= 768 ? box.querySelector('.mem-menu, .mem-pop') : null;
            from = e.touches[0].clientY;
            shift = 0;
        }, { passive: true });
        box.addEventListener('touchmove', e => {
            if (!sheet) return;
            e.preventDefault();
            shift = Math.max(0, e.touches[0].clientY - from);
            sheet.style.animation = 'none';
            sheet.style.transition = 'none';
            sheet.style.transform = `translateY(${shift}px)`;
        }, { passive: false });
        const release = () => {
            if (!sheet || !shift) return;
            if (shift > 60) shut();
            else {
                sheet.style.transition = 'transform .2s';
                sheet.style.transform = '';
            }
            sheet = null;
        };
        box.addEventListener('touchend', release);
        box.addEventListener('touchcancel', release);
    }

    // ---------- «В этом году» ----------

    async function inYear(year, mineOnly, query) {
        const [all] = await Promise.all([api('GET', '/api/year/' + year), user ? load() : null]);
        const own = chapters.filter(c => c.year === year);
        const list = mineOnly ? own : all.filter(c => !own.some(o => o.id === c.id)).concat(own)
            .sort((a, b) => a.month - b.month || a.id - b.id);
        const rows = q => list.filter(c => norm(q).split(/\s+/).every(w => norm(c.title + ' ' + c.text).includes(w)))
            .map(c => line(c, c.author || user.login)).join('') || '<p class="mem-muted">Пока ничего нет.</p>';
        const again = () => inYear(year, mineOnly, root.querySelector('[type=search]').value);
        screen('В этом году · ' + year,
            `${user ? `<div class="mem-row top"><button class="mem-btn ${mineOnly ? 'alt' : ''}" data-a="all">Все события</button>
            <button class="mem-btn ${mineOnly ? '' : 'alt'}" data-a="mine">Мои события</button></div>` : ''}
            <div class="mem-find"><input type="search" placeholder="Найти воспоминание"><button type="button" data-a="clear" aria-label="Очистить" hidden>×</button></div>
            <div class="mem-rows"></div><div class="mem-row"><button class="mem-btn alt" data-a="add">+ Моё воспоминание</button></div>`,
            {
                all: () => inYear(year, false, ''),
                clear: () => { search.value = ''; draw(); search.focus(); },
                mine: () => inYear(year, true, ''),
                open: id => show(list.find(c => c.id === +id), list, again),
                add: () => {
                    const write = async () => { await load(); editor(null, year, () => inYear(year, mineOnly, '')); };
                    return user ? write() : login(write);
                }
            }, null, true);
        const search = root.querySelector('[type=search]');
        search.value = query || '';
        const draw = () => {
            root.querySelector('.mem-rows').innerHTML = rows(search.value);
            root.querySelector('[data-a=clear]').hidden = !search.value;
        };
        search.oninput = draw;
        draw();
    }

    // ---------- подключение к сайту ----------

    document.addEventListener('DOMContentLoaded', function () {
        root = document.createElement('div');
        pop = document.createElement('div');
        pop.className = 'mem-pop-back';
        root.hidden = pop.hidden = true;
        document.body.append(root, pop);
        // клики в наших окнах не должны доходить до обработчиков сайта
        [root, pop].forEach(box => box.addEventListener('click', e => e.stopPropagation()));
        // на полноэкранных окнах (там нет панели) прокрутка остаётся обычной
        swipeDown(root, close);
        swipeDown(pop, closePop);

        logBtn = document.getElementById('logBtn');
        logBtn.addEventListener('click', e => { e.stopPropagation(); run(menu); });

        // четвёртая вкладка в окне года (добавляем после того, как scr.js запомнил свои три)
        const tab = document.createElement('button');
        tab.className = 'tab-button mem-tab';
        tab.textContent = 'В этом году';
        document.querySelector('.modal-tabs').append(tab);
        tab.addEventListener('click', () => {
            document.querySelectorAll('.modal-tabs .tab-button').forEach(b => b.classList.toggle('active', b === tab));
            const found = document.getElementById('modalTitle').textContent.match(/\d{3,4}$/);
            if (found) run(() => inYear(+found[0], false, ''));
        });

        // другая вкладка или закрытие окна года убирают ленту
        document.querySelectorAll('.modal-tabs .tab-button:not(.mem-tab)').forEach(button =>
            button.addEventListener('click', () => { tab.classList.remove('active'); close(); }));
        const overlay = document.getElementById('modalOverlay');
        new MutationObserver(() => { if (!overlay.classList.contains('active') && !root.hidden) close(); })
            .observe(overlay, { attributes: true, attributeFilter: ['class'] });
        window.addEventListener('resize', fit);

        api('GET', '/api/me').then(setUser).catch(() => { });
    });
})();
