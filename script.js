/* ========================================
   1. ПОДКЛЮЧЕНИЕ SUPABASE И КОНСТАНТЫ
======================================== */

const SUPABASE_URL = 'https://jncrlvwoaddzjlfpkhob.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KR6_NlpDB_--oqfb1YsR4g_8ohfDzCM';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});

const SERVER_STORAGE_TABLE = 'school_app_state';
const SERVER_STATE_ROW_ID = 'main_school_state';
const SESSION_NAME_KEY = 'teacher_mobile_session_name';
const SAVED_PROFILES_KEY = 'teacher_mobile_saved_profiles';
const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

const LOCKED_DIRECTOR_ACCOUNT = {
    id: 'director-ruziev-soibjon',
    last_name: 'Рузиев',
    first_name: 'Соибжон',
    role: 'director',
    phone: '',
    password: 'admin123',
    loadSlots: [],
    load: 'Руководство школой'
};

const ROLE_TITLES = {
    director: 'Директор',
    deputy: 'Завуч',
    teacher: 'Учитель',
    staff: 'Техперсонал'
};

let currentProfile = null;
let serverStateCache = null;
let currentMonth = new Date().getMonth();
let currentYear = new Date().getFullYear();
const GROUP_LETTERS_A_TO_P = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ё', 'Ж', 'З', 'И', 'Й', 'К', 'Л', 'М', 'Н', 'О', 'П'];
const GROUP_LETTERS_LOWER_A_TO_P = ['а', 'б', 'в', 'г', 'д', 'е', 'ё', 'ж', 'з', 'и', 'й', 'к', 'л', 'м', 'н', 'о', 'п'];
const DEFAULT_LOAD_SUBJECTS = ['Математика', 'Русский язык', 'Английский язык', 'История', 'География', 'Биология', 'Физика', 'Химия', 'Информатика', 'Физкультура'];

let activeDirectorySubtab = 'staff';
let directoryFilters = {
    staffRole: '',
    studentGrade: '',
    studentGroup: '',
    parentGrade: '',
    parentGroup: ''
};

let directorJournalMode = 'all';
let allJournalsFilterState = {
    grade: '',
    group: '',
    subject: ''
};

const PENDING_WRITES_KEY = 'pending_server_writes';
let persistQueue = Promise.resolve();
let lastSyncTs = 0;

/* ========================================
   2. УВЕДОМЛЕНИЯ И ОБЩИЕ ХЕЛПЕРЫ
======================================== */

function showToast(message) {
    const toastEl = document.getElementById('customToast');
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(window.toastTimer);
    window.toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3000);
}

function normalizePersonKey(firstName, lastName) {
    return `${(firstName || '').trim().toLowerCase()}|${(lastName || '').trim().toLowerCase()}`.normalize('NFKC');
}

const INITIAL_SERVER_SUBJECTS = [
    'Алгебра',
    'Английский язык',
    'Русский язык',
    'Физкультура',
    'Геометрия',
    'География',
    'Биология',
    'Литература',
    'Физика',
    'Государственный язык',
    'Технология',
    'Общая история',
    'История таджикского народа',
    'Информатика',
    'Рисование'
];

function normalizeFullAppState(rawPayload) {
    const p = (rawPayload && typeof rawPayload === 'object') ? rawPayload : {};
    const extra = (p.extraDb && typeof p.extraDb === 'object') ? p.extraDb : {};
    const cfg = (p.schoolConfig && typeof p.schoolConfig === 'object') ? p.schoolConfig : (p.config && typeof p.config === 'object' ? p.config : {});
    const rawSubjectsByGrade = (cfg.subjectsByGrade && typeof cfg.subjectsByGrade === 'object') ? cfg.subjectsByGrade : {};
    const mergedSubjectsByGrade = { ...rawSubjectsByGrade };
    for (let g = 1; g <= 11; g++) {
        const key = String(g);
        const existing = Array.isArray(mergedSubjectsByGrade[key]) ? mergedSubjectsByGrade[key] : (Array.isArray(mergedSubjectsByGrade[g]) ? mergedSubjectsByGrade[g] : []);
        mergedSubjectsByGrade[key] = Array.from(new Set([...INITIAL_SERVER_SUBJECTS, ...existing]));
    }
    return {
        ...p,
        schoolConfig: {
            lettersByGrade: (cfg.lettersByGrade && typeof cfg.lettersByGrade === 'object') ? cfg.lettersByGrade : {},
            subjectsByGrade: mergedSubjectsByGrade,
            subjectsByClass: (cfg.subjectsByClass && typeof cfg.subjectsByClass === 'object') ? cfg.subjectsByClass : {},
            hoursByClassSubject: (cfg.hoursByClassSubject && typeof cfg.hoursByClassSubject === 'object') ? cfg.hoursByClassSubject : {}
        },
        extraDb: {
            ...extra,
            rooms: Array.isArray(extra.rooms) ? extra.rooms : ['Каб. 101', 'Каб. 204', 'Лаб. физики №3'],
            staffNotes: Array.isArray(extra.staffNotes) ? extra.staffNotes : [],
            regulations: Array.isArray(extra.regulations) ? extra.regulations : ['Регламент ведения электронного журнала', 'Правила формирования параллелей и предметов'],
            deletedStaffKeys: Array.isArray(extra.deletedStaffKeys) ? extra.deletedStaffKeys : [],
            news: Array.isArray(extra.news) ? extra.news : []
        },
        parents: Array.isArray(p.parents) ? p.parents : [],
        savedProfiles: Array.isArray(p.savedProfiles) ? p.savedProfiles : []
    };
}

async function persistFullAppStateToServer(nextPayload = null) {
    const normalized = normalizeFullAppState(nextPayload || serverStateCache || {});
    serverStateCache = normalized;

    try {
        localStorage.setItem('last_good_server_state', JSON.stringify(normalized));
    } catch {}

    const rowPayload = {
        id: SERVER_STATE_ROW_ID,
        payload: normalized,
        updated_at: new Date().toISOString()
    };

    let lastError = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const { data: existingRow, error: selectErr } = await supabaseClient
                .from(SERVER_STORAGE_TABLE)
                .select('id')
                .eq('id', SERVER_STATE_ROW_ID)
                .maybeSingle();

            if (selectErr) {
                lastError = selectErr;
                continue;
            }

            const writeRes = existingRow
                ? await supabaseClient
                    .from(SERVER_STORAGE_TABLE)
                    .update({
                        payload: normalized,
                        updated_at: rowPayload.updated_at
                    })
                    .eq('id', SERVER_STATE_ROW_ID)
                    .select('id')
                : await supabaseClient
                    .from(SERVER_STORAGE_TABLE)
                    .insert(rowPayload)
                    .select('id');

            if (writeRes.error) {
                lastError = writeRes.error;
                continue;
            }

            if (!Array.isArray(writeRes.data) || writeRes.data.length === 0) {
                lastError = new Error('0 rows affected (проверьте RLS/политики)');
                continue;
            }

            localStorage.removeItem(PENDING_WRITES_KEY);
            return normalized;
        } catch (err) {
            lastError = err;
        }
    }

    console.error('persistFullAppStateToServer failed:', lastError);
    try {
        localStorage.setItem(PENDING_WRITES_KEY, JSON.stringify({
            payload: normalized,
            ts: Date.now(),
            error: String(lastError?.message || lastError)
        }));
    } catch {}
    showToast(`Не удалось сохранить на сервер: ${lastError?.message || 'ошибка'}`);
    return normalized;
}

function persistFullAppStateQueued(nextPayload = null) {
    persistQueue = persistQueue.then(() => persistFullAppStateToServer(nextPayload));
    return persistQueue;
}

async function flushPendingWrites() {
    try {
        const raw = localStorage.getItem(PENDING_WRITES_KEY);
        if (!raw) return;
        const pending = JSON.parse(raw);
        if (!pending?.payload) return;
        await persistFullAppStateToServer(pending.payload);
    } catch {}
}

async function syncServerState() {
    const hasPending = Boolean(localStorage.getItem(PENDING_WRITES_KEY));
    try {
        const { data, error } = await supabaseClient
            .from(SERVER_STORAGE_TABLE)
            .select('payload')
            .eq('id', SERVER_STATE_ROW_ID)
            .maybeSingle();

        if (error) {
            console.error('Ошибка чтения состояния из Supabase:', error);
            if (!serverStateCache) {
                serverStateCache = normalizeFullAppState({});
            }
            return serverStateCache;
        }

        if (data && data.payload && typeof data.payload === 'object') {
            if (hasPending && serverStateCache) {
                console.warn('Есть несохранённые изменения — sync пропущен');
                return serverStateCache;
            }
            serverStateCache = normalizeFullAppState(data.payload);
        } else {
            const seeded = normalizeFullAppState(serverStateCache || {});
            serverStateCache = seeded;
            await persistFullAppStateToServer(seeded);
        }

        try {
            const { data: profiles } = await supabaseClient.from('profiles').select('*');
            if (Array.isArray(profiles) && profiles.length) {
                const merged = new Map();
                const staffNotes = Array.isArray(serverStateCache.extraDb?.staffNotes)
                    ? serverStateCache.extraDb.staffNotes
                    : [];
                staffNotes.forEach(s => {
                    const key = normalizePersonKey(s.first_name, s.last_name);
                    merged.set(key, s);
                });
                profiles.forEach(p => {
                    const key = normalizePersonKey(p.first_name, p.last_name);
                    merged.set(key, { ...(merged.get(key) || {}), ...p, role: p.role || 'teacher' });
                });
                serverStateCache.extraDb = {
                    ...serverStateCache.extraDb,
                    staffNotes: Array.from(merged.values())
                };
            }
        } catch (e) {
            console.warn('profiles sync failed', e);
        }

        lastSyncTs = Date.now();
    } catch (err) {
        console.error('Ошибка загрузки состояния:', err);
        if (!serverStateCache) {
            serverStateCache = normalizeFullAppState({});
        }
    }
    return serverStateCache;
}

async function ensureFreshState(maxAgeMs = 30000) {
    if (Date.now() - lastSyncTs < maxAgeMs && serverStateCache) return serverStateCache;
    return syncServerState();
}

function getTeacherAssignments() {
    const state = serverStateCache || {};
    const extraDb = state.extraDb || {};
    const staffNotes = Array.isArray(extraDb.staffNotes) ? extraDb.staffNotes : [];
    const targetKey = currentProfile ? normalizePersonKey(currentProfile.first_name, currentProfile.last_name) : '';

    const hrRecord = staffNotes.find(item =>
        (currentProfile?.id && item.id === currentProfile.id) ||
        (targetKey && targetKey !== '|' && normalizePersonKey(item.first_name, item.last_name) === targetKey)
    );

    const loadSlots = Array.isArray(hrRecord?.loadSlots) && hrRecord.loadSlots.length > 0
        ? hrRecord.loadSlots
        : (Array.isArray(currentProfile?.load_slots) ? currentProfile.load_slots : []);

    const homeroomClass = hrRecord?.homeroomClass || currentProfile?.homeroom_class || '';

    const classMap = new Map();
    let totalHours = 0;

    loadSlots.forEach(slot => {
        const parts = String(slot).split('•').map(p => p.trim());
        const cls = parts[0] || '';
        const subj = parts[1] || '';
        const hrsMatch = String(slot).match(/•\s*(\d+)\s*ч$/);
        const hrs = hrsMatch ? Number(hrsMatch[1]) : 0;
        if (!cls) return;

        if (!classMap.has(cls)) classMap.set(cls, { className: cls, subjects: [], hours: 0 });
        const entry = classMap.get(cls);
        if (subj && !entry.subjects.some(s => s.name === subj)) {
            entry.subjects.push({ name: subj, hours: hrs });
            entry.hours += hrs;
            totalHours += hrs;
        }
    });

    const classes = Array.from(classMap.values()).sort((a, b) =>
        a.className.localeCompare(b.className, 'ru', { numeric: true })
    );

    return { classes, homeroomClass, totalHours };
}

/* ========================================
   3. АВТОРИЗАЦИЯ И СОХРАНЕНИЕ ПРОФИЛЯ
======================================== */


function showSaveLoginCredentialsModal(fullName, password) {
    return new Promise((resolve) => {
        document.querySelectorAll('.save-login-modal-overlay').forEach(el => el.remove());

        const overlay = document.createElement('div');
        overlay.className = 'grade-sheet-overlay save-login-modal-overlay';
        overlay.innerHTML = `
            <div class="grade-sheet">
                <div class="grade-sheet-title">Сохранить данные профиля для входа?</div>
                <div class="item-meta" style="margin-bottom:14px;">
                    Профиль: <strong>${fullName}</strong>${password ? ` • Пароль: <strong>${password}</strong>` : ''}
                </div>
                <button type="button" id="confirmSaveLoginBtn" class="btn btn-primary btn-full">Сохранить данные для входа</button>
                <button type="button" id="skipSaveLoginBtn" class="btn btn-ghost btn-full">Не сохранять</button>
            </div>
        `;

        document.body.appendChild(overlay);

        const finish = (accepted) => {
            overlay.remove();
            resolve(accepted);
        };

        overlay.querySelector('#confirmSaveLoginBtn').onclick = () => finish(true);
        overlay.querySelector('#skipSaveLoginBtn').onclick = () => finish(false);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) finish(false);
        });
    });
}

const DEVICE_SAVED_PROFILES_KEY = 'teacher_mobile_device_saved_profiles';

function hasSavedProfileOnDevice(personKey) {
    if (!personKey || personKey === '|') return false;
    try {
        const list = JSON.parse(localStorage.getItem(DEVICE_SAVED_PROFILES_KEY)) || [];
        return Array.isArray(list) && list.includes(personKey);
    } catch {
        return false;
    }
}

function markProfileSavedOnDevice(personKey) {
    if (!personKey || personKey === '|') return;
    try {
        const list = JSON.parse(localStorage.getItem(DEVICE_SAVED_PROFILES_KEY)) || [];
        const next = Array.isArray(list) ? Array.from(new Set([...list, personKey])) : [personKey];
        localStorage.setItem(DEVICE_SAVED_PROFILES_KEY, JSON.stringify(next));
    } catch {}
}

async function saveProfileLocally(profile, password, skipConfirm = false) {
    const firstName = (profile.first_name || '').trim();
    const lastName = (profile.last_name || '').trim();
    const fullName = `${lastName} ${firstName}`.trim();
    const passClean = String(password || profile.password || '').trim();
    const personKey = normalizePersonKey(firstName, lastName);

    if (!skipConfirm && fullName && !hasSavedProfileOnDevice(personKey)) {
        const confirmed = await showSaveLoginCredentialsModal(fullName, passClean);
        if (!confirmed) return;
        markProfileSavedOnDevice(personKey);
    }

    const current = normalizeFullAppState(serverStateCache || {});
    const list = Array.isArray(current.savedProfiles) ? [...current.savedProfiles] : [];
    const staffNotes = Array.isArray(current.extraDb?.staffNotes) ? [...current.extraDb.staffNotes] : [];
    const role = isDirectorAdminProfile(profile) ? 'director' : (profile.role || 'teacher');

    const profileEntry = {
        id: profile.id || `prof-${Date.now()}`,
        name: fullName,
        first_name: firstName,
        last_name: lastName,
        role,
        password: passClean,
        homeroomClass: profile.homeroom_class || profile.homeroomClass || '',
        loadSlots: Array.isArray(profile.load_slots) ? profile.load_slots : (Array.isArray(profile.loadSlots) ? profile.loadSlots : [])
    };

    const pIdx = list.findIndex(p => normalizePersonKey(p.first_name || '', p.last_name || '') === personKey);
    if (pIdx >= 0) list[pIdx] = { ...list[pIdx], ...profileEntry };
    else list.push(profileEntry);

    const sIdx = staffNotes.findIndex(s => normalizePersonKey(s.first_name, s.last_name) === personKey);
        if (sIdx >= 0) {
        staffNotes[sIdx] = {
            ...staffNotes[sIdx],
            first_name: firstName,
            last_name: lastName,
            role: isDirectorAdminProfile(staffNotes[sIdx]) ? 'director' : (staffNotes[sIdx].role || role),
            password: profileEntry.password || staffNotes[sIdx].password || '',
            homeroomClass: profileEntry.homeroomClass || staffNotes[sIdx].homeroomClass || '',
            loadSlots: profileEntry.loadSlots.length ? profileEntry.loadSlots : (staffNotes[sIdx].loadSlots || [])
        };
    } else if (firstName || lastName) {
        staffNotes.push({
            id: profileEntry.id,
            first_name: firstName,
            last_name: lastName,
            phone: profile.phone || '',
            role,
            password: profileEntry.password,
            homeroomClass: profileEntry.homeroomClass,
            loadSlots: profileEntry.loadSlots,
            load: profileEntry.loadSlots.length ? 'Назначена' : 'Не назначена'
        });
    }

    const nextPayload = {
        ...current,
        savedProfiles: list,
        extraDb: {
            ...current.extraDb,
            staffNotes
        }
    };

    try { localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(list)); } catch {}
    await persistFullAppStateQueued(nextPayload);
}

function hydrateProfileFromServerState(profile) {
    if (!profile) return null;
    const targetKey = normalizePersonKey(profile.first_name, profile.last_name);
    const staffNotes = Array.isArray(serverStateCache?.extraDb?.staffNotes) ? serverStateCache.extraDb.staffNotes : [];
    const savedProfiles = Array.isArray(serverStateCache?.savedProfiles) ? serverStateCache.savedProfiles : [];

    const fromStaff = staffNotes.find(item =>
        item && (
            (profile.id && item.id === profile.id) ||
            (targetKey && targetKey !== '|' && normalizePersonKey(item.first_name, item.last_name) === targetKey)
        )
    );
    const fromSaved = savedProfiles.find(item =>
        item && (
            (profile.id && item.id === profile.id) ||
            (targetKey && targetKey !== '|' && normalizePersonKey(item.first_name || '', item.last_name || '') === targetKey)
        )
    );

    const loadSlots = Array.isArray(fromStaff?.loadSlots) && fromStaff.loadSlots.length
        ? fromStaff.loadSlots
        : (Array.isArray(fromSaved?.loadSlots) && fromSaved.loadSlots.length
            ? fromSaved.loadSlots
            : (Array.isArray(profile.load_slots) ? profile.load_slots : (Array.isArray(profile.loadSlots) ? profile.loadSlots : [])));

    const homeroomClass = fromStaff?.homeroomClass || fromStaff?.homeroom_class || fromSaved?.homeroomClass || fromSaved?.homeroom_class || profile.homeroom_class || profile.homeroomClass || '';
    const role = fromStaff?.role || fromSaved?.role || profile.role || 'teacher';

    return {
        ...profile,
        role,
        loadSlots,
        load_slots: loadSlots,
        homeroomClass,
        homeroom_class: homeroomClass
    };
}

document.getElementById('authSurname')?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const box = document.getElementById('profileSuggestions');
    if (!q) {
        box.hidden = true;
        return;
    }
    const matches = getSavedProfiles().filter(p => p.name.toLowerCase().includes(q));
    if (!matches.length) {
        box.hidden = true;
        return;
    }
    box.innerHTML = matches.map(p =>
        `<button type="button" class="suggestion-item" data-name="${p.name}" data-pass="${p.password}">${p.name}</button>`
    ).join('');
    box.hidden = false;

    box.querySelectorAll('.suggestion-item').forEach(btn => {
        btn.onclick = () => {
            const parts = btn.dataset.name.split(' ');
            document.getElementById('authSurname').value = parts[0] || '';
            document.getElementById('authName').value = parts.slice(1).join(' ') || '';
            document.getElementById('authPassword').value = btn.dataset.pass || '';
            box.hidden = true;
        };
    });
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('#surnameField')) {
        const box = document.getElementById('profileSuggestions');
        if (box) box.hidden = true;
    }
});

document.getElementById('authForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('authSubmit');
    const lastName = document.getElementById('authSurname').value.trim();
    const firstName = document.getElementById('authName').value.trim();
    const password = document.getElementById('authPassword').value;

    if (!lastName || !firstName || !password) return showToast('Заполните все поля');

    btn.disabled = true;
    btn.textContent = 'Вход...';

    try {
        await syncServerState();

        const targetKey = normalizePersonKey(firstName, lastName);
        const reverseKey = normalizePersonKey(lastName, firstName);
        const passClean = String(password || '').trim();

        let matchedProfiles = [];
        try {
            const { data: allProfiles, error: profErr } = await supabaseClient
                .from('profiles')
                .select('*');
            if (profErr) {
                console.warn('Чтение profiles вернуло ошибку (проверьте RLS/таблицу):', profErr);
            } else if (Array.isArray(allProfiles)) {
                matchedProfiles = allProfiles;
            }
        } catch (dbErr) {
            console.warn('Сбой запроса к таблице profiles:', dbErr);
        }

        let profile = (matchedProfiles || []).find(p => {
            const pKey = normalizePersonKey(p.first_name, p.last_name);
            const samePerson = pKey === targetKey || pKey === reverseKey;
            const samePass = String(p.password || '').trim() === passClean;
            return samePerson && samePass;
        }) || null;

        if (!profile) {
            const staffNotes = serverStateCache?.extraDb?.staffNotes || [];
            const matched = staffNotes.find(acc => {
                const accKey = normalizePersonKey(acc.first_name, acc.last_name);
                const samePerson = accKey === targetKey || accKey === reverseKey;
                const samePass = String(acc.password || '').trim() === passClean;
                return samePerson && samePass;
            });
            if (matched) {
                profile = {
                    id: matched.id,
                    first_name: matched.first_name,
                    last_name: matched.last_name,
                    role: matched.role || 'teacher',
                    load_slots: matched.loadSlots || [],
                    homeroom_class: matched.homeroomClass || ''
                };
            }
        }

        const dirKey = normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name);
        if (!profile && (targetKey === dirKey || reverseKey === dirKey)) {
            const storedDir = (serverStateCache?.extraDb?.staffNotes || []).find(item =>
                item && (item.id === LOCKED_DIRECTOR_ACCOUNT.id ||
                    (item.role === 'director' && normalizePersonKey(item.first_name, item.last_name) === dirKey))
            );
            const dirPass = String((storedDir && storedDir.password) || LOCKED_DIRECTOR_ACCOUNT.password).trim();
            if (passClean === dirPass || passClean === LOCKED_DIRECTOR_ACCOUNT.password) {
                profile = {
                    id: (storedDir && storedDir.id) || LOCKED_DIRECTOR_ACCOUNT.id,
                    first_name: LOCKED_DIRECTOR_ACCOUNT.first_name,
                    last_name: LOCKED_DIRECTOR_ACCOUNT.last_name,
                    role: 'director',
                    isAdmin: true,
                    load_slots: (storedDir && storedDir.loadSlots) || [],
                    homeroom_class: (storedDir && storedDir.homeroomClass) || ''
                };
            }
        }

        if (!profile) {
            showToast('Неверные данные для входа');
            return;
        }

       currentProfile = hydrateProfileFromServerState(profile);
        localStorage.setItem(SESSION_NAME_KEY, `${currentProfile.last_name} ${currentProfile.first_name}`);
        await saveProfileLocally(currentProfile, password);
        openApp();
    } catch (err) {
        console.error('Ошибка при входе:', err);
        showToast(`Ошибка при входе: ${err?.message || 'проверьте соединение и настройки Supabase'}`);
    } finally {
        btn.disabled = false;
        btn.textContent = 'Войти';
    }
});

document.getElementById('logoutBtn')?.addEventListener('click', () => {
    localStorage.removeItem(SESSION_NAME_KEY);
    currentProfile = null;
    document.getElementById('appShell').hidden = true;
    document.getElementById('authScreen').hidden = false;
    document.getElementById('authForm').reset();
    showToast('Вы вышли из аккаунта');
});

/* ========================================
   4. НАВИГАЦИЯ ПО ВКЛАДКАМ
======================================== */

function isDirectorAdminProfile(profile) {
    if (!profile) return false;
    const key = normalizePersonKey(profile.first_name, profile.last_name);
    const dirKey = normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name);
    const swapKey = normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.last_name, LOCKED_DIRECTOR_ACCOUNT.first_name);
    return profile.role === 'director' || key === dirKey || key === swapKey;
}

function isAdminLikeProfile(profile) {
    return isDirectorAdminProfile(profile) || profile?.role === 'deputy' || profile?.role === 'admin';
}

function openJournalScreen() {
    switchMainView('journalsView');
}

function renderOtherTab() {
    const otherSec = document.getElementById('otherView');
    if (!otherSec) return;

    const isDir = isDirectorAdminProfile(currentProfile);
    otherSec.innerHTML = `
        <div class="card" style="display:flex; flex-direction:column; gap:10px;">
            <div class="item-meta" style="font-weight:600; color:#cbd5e1;">Прочее</div>
            ${isDir ? `<button type="button" id="otherEditClassSubjectsBtn" class="btn btn-primary btn-full">Редактировать предметы классов</button>` : '<div class="item-meta">Дополнительные настройки отсутствуют</div>'}
        </div>
    `;

    if (isDir) {
        otherSec.querySelector('#otherEditClassSubjectsBtn')?.addEventListener('click', () => {
            openClassSubjectsEditorModal();
        });
    }
}

function switchMainView(targetId) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.view === targetId));
    document.querySelectorAll('.view-section').forEach(sec => {
        sec.hidden = sec.id !== targetId;
    });

    if (targetId === 'directoryView') renderDirectoryTab();
    if (targetId === 'journalsView') initJournalControls();
    if (targetId === 'otherView') renderOtherTab();
    if (targetId === 'loadView') renderLoadTab();
}

document.getElementById('prevMonthBtn')?.addEventListener('click', () => {
    currentMonth -= 1;
    if (currentMonth < 0) {
        currentMonth = 11;
        currentYear -= 1;
    }
    loadJournalTable();
});

document.getElementById('nextMonthBtn')?.addEventListener('click', () => {
    currentMonth += 1;
    if (currentMonth > 11) {
        currentMonth = 0;
        currentYear += 1;
    }
    loadJournalTable();
});

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchMainView(btn.dataset.view));
});

document.querySelectorAll('.subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        activeDirectorySubtab = btn.dataset.dir;
        document.querySelectorAll('.subtab-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderDirectoryTab();
    });
});

function openApp() {
    if (isDirectorAdminProfile(currentProfile)) {
        currentProfile = {
            ...currentProfile,
            role: 'director',
            isAdmin: true
        };
    } else if (currentProfile?.role === 'director') {
        currentProfile = { ...currentProfile, role: 'deputy' };
    }

    document.getElementById('authScreen').hidden = true;
    document.getElementById('appShell').hidden = false;

    const fullName = `${currentProfile.last_name || ''} ${currentProfile.first_name || ''}`.trim();
    document.getElementById('teacherNameDisplay').textContent = fullName || 'Сотрудник';

    const { homeroomClass } = getTeacherAssignments();
    const roleLabel = isDirectorAdminProfile(currentProfile)
        ? 'Администратор • Директор'
        : (ROLE_TITLES[currentProfile?.role] || (homeroomClass ? `Кл. руководитель: ${homeroomClass}` : 'Учитель'));
    document.getElementById('teacherSubDisplay').textContent = roleLabel;

    const dirTabBtn = document.getElementById('directoryTabBtn');
    const subtabsEl = document.getElementById('adminDirectorySubtabs');
    if (isAdminLikeProfile(currentProfile)) {
        dirTabBtn.textContent = 'Список сотрудников/учащихся/родителей';
        subtabsEl.hidden = false;
    } else {
        dirTabBtn.textContent = 'Мой коллектив и класс';
        subtabsEl.hidden = true;
    }

    switchMainView('directoryView');
}

/* ========================================
   5. ЖУРНАЛ (АДАПТИРОВАН ПОД ТЕЛЕФОН)
======================================== */

function getAvailableJournalClasses() {
    const { classes } = getTeacherAssignments();
    if (!isAdminLikeProfile(currentProfile)) {
        return classes;
    }

    const schoolConfig = serverStateCache?.schoolConfig || serverStateCache?.config || {};
    const lettersByGrade = schoolConfig.lettersByGrade || {};
    const subjectsByGrade = schoolConfig.subjectsByGrade || {};
    const subjectsByClass = schoolConfig.subjectsByClass || {};
    const allClassNames = new Set();

    Object.entries(lettersByGrade).forEach(([grade, letters]) => {
        if (Array.isArray(letters)) {
            letters.forEach(letter => allClassNames.add(`${grade}${letter}`));
        }
    });
    Object.keys(subjectsByClass || {}).forEach(cls => allClassNames.add(cls));
    classes.forEach(c => allClassNames.add(c.className));

    const sortedNames = Array.from(allClassNames).sort((a, b) =>
        a.localeCompare(b, 'ru', { numeric: true })
    );

    return sortedNames.map(clsName => {
        const assigned = classes.find(c => c.className === clsName);
        if (assigned && assigned.subjects.length) return assigned;

        const gradeMatch = clsName.match(/^\d+/);
        const gradeKey = gradeMatch ? gradeMatch[0] : '';
        const rawSubjects = Array.isArray(subjectsByClass[clsName]) && subjectsByClass[clsName].length
            ? subjectsByClass[clsName]
            : (Array.isArray(subjectsByGrade[gradeKey]) ? subjectsByGrade[gradeKey] : []);

        return {
            className: clsName,
            subjects: rawSubjects.map(s => typeof s === 'string' ? { name: s, hours: 0 } : s)
        };
    });
}

function canEditCurrentJournalView() {
    if (!isDirectorAdminProfile(currentProfile)) return true;
    return directorJournalMode === 'all';
}

function populateDirectorJournalFilters() {
    const groupSel = document.getElementById('allJournalGroupFilter');
    const subjSel = document.getElementById('allJournalSubjectFilter');
    const gradeSel = document.getElementById('allJournalGradeFilter');
    if (!groupSel || !subjSel || !gradeSel) return;

    groupSel.innerHTML = '<option value="">Группа (А–П)</option>' +
        GROUP_LETTERS_A_TO_P.map(l => `<option value="${l}" ${allJournalsFilterState.group === l ? 'selected' : ''}>Группа ${l}</option>`).join('');

    const allClasses = getAvailableJournalClasses();
    const subjectsSet = new Set(DEFAULT_LOAD_SUBJECTS);
    allClasses.forEach(c => {
        (c.subjects || []).forEach(s => {
            const name = typeof s === 'string' ? s : s?.name;
            if (name) subjectsSet.add(name);
        });
    });

    subjSel.innerHTML = '<option value="">Все предметы</option>' +
        Array.from(subjectsSet).sort((a, b) => a.localeCompare(b, 'ru')).map(name =>
            `<option value="${name}" ${allJournalsFilterState.subject === name ? 'selected' : ''}>${name}</option>`
        ).join('');
}

function ensureTeacherJournalModeControls() {
    const journalsView = document.getElementById('journalsView');
    if (!journalsView) return null;

    let bar = journalsView.querySelector('#teacherJournalModeBar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'teacherJournalModeBar';
        bar.className = 'subtab-bar';
        bar.style.gridTemplateColumns = 'repeat(2, 1fr)';
        bar.innerHTML = `
            <button type="button" class="subtab-btn active" id="teacherSubjectsJournalBtn">Журналы моих предметов</button>
            <button type="button" class="subtab-btn" id="teacherMyClassJournalBtn">Журнал моего класса</button>
        `;
        const controlsBar = journalsView.querySelector('.controls-bar');
        if (controlsBar) journalsView.insertBefore(bar, controlsBar);
        else journalsView.prepend(bar);
    }

    return {
        bar,
        subjectsBtn: bar.querySelector('#teacherSubjectsJournalBtn'),
        myClassBtn: bar.querySelector('#teacherMyClassJournalBtn')
    };
}

function renderTeacherClassSummaryJournal(className) {
    const headRow = document.getElementById('journalHeadRow');
    const bodyEl = document.getElementById('journalBody');
    const monthTitle = document.getElementById('journalMonthTitle');

    if (monthTitle) monthTitle.textContent = `Журнал класса ${className}`;
    while (headRow.children.length > 1) headRow.removeChild(headRow.lastChild);

    ['I чет', 'II чет', 'I полуг', 'III чет', 'IV чет', 'II полуг', 'Год'].forEach(label => {
        const th = document.createElement('th');
        th.textContent = label;
        headRow.appendChild(th);
    });

    bodyEl.innerHTML = '<tr><td colspan="8" style="padding:20px; color:#94a3b8;">Загрузка журнала класса...</td></tr>';

    const cfg = serverStateCache?.schoolConfig || {};
    const gradeNum = String(parseClassParts(className).grade || '');
    const rawSubjects = Array.isArray(cfg.subjectsByClass?.[className]) && cfg.subjectsByClass[className].length
        ? cfg.subjectsByClass[className]
        : (Array.isArray(cfg.subjectsByGrade?.[gradeNum]) && cfg.subjectsByGrade[gradeNum].length
            ? cfg.subjectsByGrade[gradeNum]
            : DEFAULT_LOAD_SUBJECTS);

    const subjectsList = rawSubjects.map(s => typeof s === 'string' ? s : s?.name).filter(Boolean);

    Promise.all([
        supabaseClient.from('students').select('*').eq('class_name', className).order('last_name'),
        supabaseClient.from('journal').select('*').eq('class_name', className)
    ]).then(([{ data: students }, { data: records }]) => {
        const stuList = students || [];
        if (!stuList.length) {
            bodyEl.innerHTML = `<tr><td colspan="8" style="padding:20px; color:#94a3b8;">В классе ${className} нет учеников</td></tr>`;
            return;
        }

        const now = new Date();
        const startYr = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
        const periods = [
            [`${startYr}-09`, `${startYr}-10`],
            [`${startYr}-11`, `${startYr}-12`],
            [`${startYr}-09`, `${startYr}-10`, `${startYr}-11`, `${startYr}-12`],
            [`${startYr + 1}-01`, `${startYr + 1}-02`, `${startYr + 1}-03`],
            [`${startYr + 1}-04`, `${startYr + 1}-05`],
            [`${startYr + 1}-01`, `${startYr + 1}-02`, `${startYr + 1}-03`, `${startYr + 1}-04`, `${startYr + 1}-05`],
            [`${startYr}-09`, `${startYr}-10`, `${startYr}-11`, `${startYr}-12`, `${startYr + 1}-01`, `${startYr + 1}-02`, `${startYr + 1}-03`, `${startYr + 1}-04`, `${startYr + 1}-05`]
        ];

        const calcAvg = (stuId, subjName, months) => {
            let sum = 0;
            let cnt = 0;
            months.forEach(ym => {
                (records || []).forEach(r => {
                    if (
                        String(r.student_id) === String(stuId) &&
                        String(r.subject || '') === String(subjName) &&
                        String(r.date || '').startsWith(ym) &&
                        r.value !== 'Н' &&
                        !Number.isNaN(Number(r.value))
                    ) {
                        sum += Number(r.value);
                        cnt++;
                    }
                });
            });
            return cnt ? Math.round(sum / cnt) : '—';
        };

        bodyEl.innerHTML = '';
        stuList.forEach(stu => {
            subjectsList.forEach((subj, idx) => {
                const tr = document.createElement('tr');
                const stuTd = document.createElement('td');
                stuTd.className = 'sticky-col';
                stuTd.textContent = idx === 0 ? `${stu.last_name} ${stu.first_name} • ${subj}` : `↳ ${subj}`;
                tr.appendChild(stuTd);

                periods.forEach(months => {
                    const td = document.createElement('td');
                    td.className = 'journal-cell locked';
                    const val = calcAvg(stu.id, subj, months);
                    td.textContent = val;
                    if (val !== '—') td.style.fontWeight = '700';
                    tr.appendChild(td);
                });

                bodyEl.appendChild(tr);
            });
        });
    });
}

function initJournalControls() {
    const isDir = isDirectorAdminProfile(currentProfile);
    const isTeacher = !isAdminLikeProfile(currentProfile);
    const modeBar = document.getElementById('directorJournalModeBar');
    const allFiltersBar = document.getElementById('directorAllJournalsFilters');
    const classSel = document.getElementById('journalClass');
    const subjSel = document.getElementById('journalSubject');
    const controlsBar = document.querySelector('#journalsView .controls-bar');
    const teacherControls = ensureTeacherJournalModeControls();

    if (teacherControls?.bar) {
        teacherControls.bar.hidden = !isTeacher;
        if (isTeacher) {
            const { homeroomClass, classes } = getTeacherAssignments();
            const targetHr = homeroomClass || classes[0]?.className || '';
            teacherControls.subjectsBtn.classList.add('active');
            teacherControls.myClassBtn.classList.remove('active');
            if (controlsBar) controlsBar.hidden = false;

            teacherControls.subjectsBtn.onclick = () => {
                teacherControls.subjectsBtn.classList.add('active');
                teacherControls.myClassBtn.classList.remove('active');
                if (controlsBar) controlsBar.hidden = false;
                loadJournalTable();
            };

            teacherControls.myClassBtn.onclick = () => {
                if (!targetHr) return showToast('Классное руководство не назначено');
                teacherControls.myClassBtn.classList.add('active');
                teacherControls.subjectsBtn.classList.remove('active');
                if (controlsBar) controlsBar.hidden = true;
                renderTeacherClassSummaryJournal(targetHr);
            };
        }
    }

    if (modeBar) {
        modeBar.hidden = !isDir;
        modeBar.querySelectorAll('.subtab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.jmode === directorJournalMode);
            btn.onclick = () => {
                directorJournalMode = btn.dataset.jmode;
                modeBar.querySelectorAll('.subtab-btn').forEach(b => b.classList.toggle('active', b === btn));
                initJournalControls();
            };
        });
    }

    if (allFiltersBar) {
        const showAllFilters = isDir && directorJournalMode === 'all';
        allFiltersBar.hidden = !showAllFilters;
        if (showAllFilters) {
            populateDirectorJournalFilters();
            const gEl = document.getElementById('allJournalGradeFilter');
            const grEl = document.getElementById('allJournalGroupFilter');
            const sEl = document.getElementById('allJournalSubjectFilter');

            const applyAllFilters = () => {
                allJournalsFilterState.grade = gEl.value;
                allJournalsFilterState.group = grEl.value;
                allJournalsFilterState.subject = sEl.value;

                const filteredClasses = getAvailableJournalClasses().filter(c => {
                    const parts = parseClassParts(c.className);
                    if (allJournalsFilterState.grade && parts.grade !== allJournalsFilterState.grade) return false;
                    if (allJournalsFilterState.group && parts.group !== allJournalsFilterState.group) return false;
                    return true;
                });

                classSel.innerHTML = filteredClasses.length
                    ? filteredClasses.map(c => `<option value="${c.className}">${c.className}</option>`).join('')
                    : '<option value="">Нет классов</option>';

                const chosen = filteredClasses.find(c => c.className === classSel.value) || filteredClasses[0];
                if (chosen) {
                    const subjOptions = allJournalsFilterState.subject
                        ? [allJournalsFilterState.subject, ...(chosen.subjects || []).map(s => typeof s === 'string' ? s : s.name).filter(n => n !== allJournalsFilterState.subject)]
                        : (chosen.subjects || []).map(s => typeof s === 'string' ? s : s.name);
                    subjSel.innerHTML = subjOptions.length
                        ? subjOptions.map(name => `<option value="${name}">${name}</option>`).join('')
                        : '<option value="">Нет предметов</option>';
                    if (allJournalsFilterState.subject && subjOptions.includes(allJournalsFilterState.subject)) {
                        subjSel.value = allJournalsFilterState.subject;
                    }
                } else {
                    subjSel.innerHTML = '<option value="">Нет предметов</option>';
                }

                loadJournalTable();
            };

            gEl.onchange = applyAllFilters;
            grEl.onchange = applyAllFilters;
            sEl.onchange = applyAllFilters;
            classSel.onchange = () => {
                const filteredClasses = getAvailableJournalClasses().filter(c => {
                    const parts = parseClassParts(c.className);
                    if (allJournalsFilterState.grade && parts.grade !== allJournalsFilterState.grade) return false;
                    if (allJournalsFilterState.group && parts.group !== allJournalsFilterState.group) return false;
                    return true;
                });
                const chosen = filteredClasses.find(c => c.className === classSel.value);
                const list = (chosen?.subjects || []).map(s => typeof s === 'string' ? s : s.name);
                subjSel.innerHTML = list.length
                    ? list.map(name => `<option value="${name}">${name}</option>`).join('')
                    : '<option value="">Нет предметов</option>';
                loadJournalTable();
            };
            subjSel.onchange = loadJournalTable;
            applyAllFilters();
            return;
        }
    }

    const classes = isDir
        ? getTeacherAssignments().classes
        : getAvailableJournalClasses();

    classSel.innerHTML = classes.length
        ? classes.map(c => `<option value="${c.className}">${c.className}</option>`).join('')
        : '<option value="">Нет классов</option>';

    const updateSubjects = () => {
        const chosen = classes.find(c => c.className === classSel.value);
        subjSel.innerHTML = chosen && chosen.subjects.length
            ? chosen.subjects.map(s => `<option value="${s.name}">${s.name}</option>`).join('')
            : '<option value="">Нет предметов</option>';
        loadJournalTable();
    };

    classSel.onchange = updateSubjects;
    subjSel.onchange = loadJournalTable;
    updateSubjects();
}

async function loadJournalTable() {
    const className = document.getElementById('journalClass').value;
    const subject = document.getElementById('journalSubject').value;
    const headRow = document.getElementById('journalHeadRow');
    const bodyEl = document.getElementById('journalBody');

    document.getElementById('journalMonthTitle').textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    while (headRow.children.length > 1) headRow.removeChild(headRow.lastChild);

    if (!className || !subject) {
        bodyEl.innerHTML = '<tr><td colspan="2" style="padding:24px; color:#94a3b8;">Нет назначенных классов или предметов</td></tr>';
        return;
    }

    bodyEl.innerHTML = '<tr><td colspan="2" style="padding:24px; color:#94a3b8;">Загрузка...</td></tr>';

    const startDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;
    const endDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

    const normalizeClsKey = (raw) => {
        const p = parseClassParts(raw);
        return p.grade && p.group ? `${p.grade}${p.group.toUpperCase()}` : String(raw || '').trim().toUpperCase();
    };

    const targetClsKey = normalizeClsKey(className);

    const [{ data: dbStudents }, { data: records }] = await Promise.all([
        supabaseClient.from('students').select('*').order('last_name'),
        supabaseClient.from('journal').select('*').eq('subject', subject).gte('date', startDate).lte('date', endDate)
    ]);

    const cachedStudents = Array.isArray(serverStateCache?.students) ? serverStateCache.students : [];
    const seenStuIds = new Set();
    const mergedStudents = [];

    [...(dbStudents || []), ...cachedStudents].forEach((stu, idx) => {
        if (!stu) return;
        const stuId = String(stu.id || `${stu.last_name || ''}_${stu.first_name || ''}_${idx}`);
        if (seenStuIds.has(stuId)) return;
        if (normalizeClsKey(stu.class_name) !== targetClsKey) return;
        seenStuIds.add(stuId);
        mergedStudents.push({ ...stu, id: stu.id || stuId });
    });

    mergedStudents.sort((a, b) => String(a.last_name || '').localeCompare(String(b.last_name || ''), 'ru'));
    const students = mergedStudents;

    const validDays = [];
    for (let d = 1; d <= daysInMonth; d++) {
        const dayOfWeek = new Date(currentYear, currentMonth, d).getDay();
        if (dayOfWeek === 0) continue;
        validDays.push(d);
        const th = document.createElement('th');
        th.textContent = d;
        headRow.appendChild(th);
    }

    const thAbs = document.createElement('th');
    thAbs.textContent = 'Н';
    headRow.appendChild(thAbs);

    if (!students || !students.length) {
        bodyEl.innerHTML = `<tr><td colspan="${validDays.length + 2}" style="padding:24px; color:#94a3b8;">В классе ${className} нет учеников</td></tr>`;
        return;
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    bodyEl.innerHTML = '';
    students.forEach(student => {
        const tr = document.createElement('tr');
        const nameTd = document.createElement('td');
        nameTd.className = 'sticky-col';
        nameTd.textContent = `${student.last_name} ${student.first_name}`;
        tr.appendChild(nameTd);

        let absCount = 0;

        const restrictToToday = !isDirectorAdminProfile(currentProfile);

        validDays.forEach(day => {
            const td = document.createElement('td');
            td.className = 'journal-cell';
            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const isLocked = restrictToToday && dateStr !== todayStr;
            if (isLocked) td.classList.add('locked', 'past-day-locked');

            const rec = (records || []).find(r => String(r.student_id) === String(student.id) && r.date === dateStr);
            const val = rec ? rec.value : '';
            td.textContent = val;
            if (val) {
                td.setAttribute('data-val', val);
                if (val === 'Н') absCount++;
            }

            td.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!canEditCurrentJournalView()) {
                    showToast('В режиме «Журналы моих классов» изменение оценок отключено');
                    return;
                }
                if (isLocked) {
                    showToast('Редактировать можно только сегодняшний день');
                    return;
                }
                openMobileGradeSheet(student, subject, className, dateStr, td, () => {
                    let totalAbs = 0;
                    tr.querySelectorAll('.journal-cell').forEach(c => {
                        if (c.getAttribute('data-val') === 'Н') totalAbs++;
                    });
                    tr.querySelector('.abs-cell').textContent = totalAbs;
                });
            });

            tr.appendChild(td);
        });

        const absTd = document.createElement('td');
        absTd.className = 'abs-cell';
        absTd.style.color = '#fca5a5';
        absTd.style.fontWeight = '700';
        absTd.textContent = absCount;
        tr.appendChild(absTd);

        bodyEl.appendChild(tr);
    });
}

function openMobileGradeSheet(student, subject, className, dateStr, cell, onUpdate) {
    document.querySelectorAll('.grade-dropdown-menu, .grade-sheet-overlay').forEach(el => el.remove());

    const grades = ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', 'Н'];

    const menu = document.createElement('div');
    menu.className = 'grade-dropdown-menu';
    menu.innerHTML = `
        ${grades.map(g => `<button type="button" class="grade-dropdown-item" data-grade="${g}">${g}</button>`).join('')}
        <button type="button" class="grade-dropdown-item clear-btn" data-grade="">Очистить</button>
    `;

    document.body.appendChild(menu);

    const rect = cell.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const pad = 8;
    let left = rect.left;
    if (left + menuRect.width > window.innerWidth - pad) {
        left = window.innerWidth - menuRect.width - pad;
    }
    if (left < pad) left = pad;

    let top = rect.bottom + 4;
    if (top + menuRect.height > window.innerHeight - pad) {
        top = rect.top - menuRect.height - 4;
    }
    if (top < pad) top = pad;

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    menu.querySelectorAll('[data-grade]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const val = btn.dataset.grade;
            menu.remove();

            if (!val) {
                const { error } = await supabaseClient
                    .from('journal')
                    .delete()
                    .eq('student_id', student.id)
                    .eq('subject', subject)
                    .eq('class_name', className)
                    .eq('date', dateStr);

                if (error) return showToast('Ошибка удаления');
                cell.textContent = '';
                cell.removeAttribute('data-val');
                onUpdate();
                return;
            }

            const { error } = await supabaseClient
                .from('journal')
                .upsert({
                    student_id: student.id,
                    subject,
                    class_name: className,
                    date: dateStr,
                    value: val
                }, { onConflict: 'student_id, subject, class_name, date' });

            if (error) return showToast('Ошибка сохранения');
            cell.textContent = val;
            cell.setAttribute('data-val', val);
            onUpdate();
        });
    });

    const closeOnOutside = (ev) => {
        if (!menu.contains(ev.target) && ev.target !== cell) {
            menu.remove();
            document.removeEventListener('click', closeOnOutside);
        }
    };
    setTimeout(() => document.addEventListener('click', closeOnOutside), 0);
}

/* ========================================
   6. ВКЛАДКА УЧЕНИКОВ И WHATSAPP-ОТЧЁТ
======================================== */

function getNormalizedStaffDirectory() {
    const staffNotes = Array.isArray(serverStateCache?.extraDb?.staffNotes) ? serverStateCache.extraDb.staffNotes : [];
    const savedProfiles = Array.isArray(serverStateCache?.savedProfiles) ? serverStateCache.savedProfiles : [];
    const combined = [...staffNotes, ...savedProfiles];
    let directorAssigned = false;
    const seenPersons = new Set();
    const result = [];

    combined.forEach(item => {
        if (!item) return;
        const firstName = (item.first_name || '').trim();
        const lastName = (item.last_name || '').trim();
        if (!firstName && !lastName) return;

        const personKey = normalizePersonKey(firstName, lastName);
        const isDir = isDirectorAdminProfile({ ...item, first_name: firstName, last_name: lastName });
        let role = item.role || 'teacher';

        if (isDir) {
            if (!directorAssigned) {
                directorAssigned = true;
                role = 'director';
            } else {
                role = 'deputy';
            }
        } else if (role === 'director') {
            role = 'deputy';
        }

        if (personKey && personKey !== '|') {
            if (seenPersons.has(personKey)) return;
            seenPersons.add(personKey);
        }

        const resolvedSlots = Array.isArray(item.loadSlots)
            ? item.loadSlots
            : (Array.isArray(item.load_slots) ? item.load_slots : []);
        const resolvedHomeroom = item.homeroomClass || item.homeroom_class || '';

        result.push({
            ...item,
            first_name: isDir && directorAssigned && role === 'director' ? LOCKED_DIRECTOR_ACCOUNT.first_name : firstName,
            last_name: isDir && directorAssigned && role === 'director' ? LOCKED_DIRECTOR_ACCOUNT.last_name : lastName,
            role,
            phone: item.phone || '',
            password: item.password || '',
            homeroomClass: resolvedHomeroom,
            loadSlots: resolvedSlots
        });
    });

    if (!directorAssigned) {
        result.unshift({ ...LOCKED_DIRECTOR_ACCOUNT });
    }

    return result;
}

function parseClassParts(rawClass) {
    const clean = String(rawClass || '').trim().toUpperCase();
    const match = clean.match(/^(\d{1,2})\s*[-–—]?\s*([А-ЯЁA-Z]?)$/i);
    if (!match) return { grade: '', group: '' };
    return {
        grade: match[1] || '',
        group: (match[2] || '').toUpperCase()
    };
}

function getSubjectsForGradeAndGroup(grade, group) {
    const cfg = normalizeFullAppState(serverStateCache || {}).schoolConfig || {};
    const subjectsByClass = cfg.subjectsByClass || {};
    const subjectsByGrade = cfg.subjectsByGrade || {};
    const hoursByClassSubject = cfg.hoursByClassSubject || {};
    const normCls = group ? `${String(grade).trim()}${String(group).trim().toUpperCase()}` : String(grade || '').trim().toUpperCase();
    const dashKey = group ? `${String(grade).trim()}-${String(group).trim().toUpperCase()}` : '';
    const lowerKey = group ? `${String(grade).trim()}${String(group).trim().toLowerCase()}` : '';

    const matchedKey = [normCls, dashKey, lowerKey, String(grade || '').trim()].find(k => k && Array.isArray(subjectsByClass[k]));
    const rawList = matchedKey
        ? subjectsByClass[matchedKey]
        : (Array.isArray(subjectsByGrade[String(grade || '').trim()]) && subjectsByGrade[String(grade || '').trim()].length
            ? subjectsByGrade[String(grade || '').trim()]
            : DEFAULT_LOAD_SUBJECTS);

    return rawList.map((item) => {
        const subjName = typeof item === 'string' ? item : (item?.name || '');
        const hrsFromItem = typeof item === 'object' && item !== null ? Number(item.hours) : NaN;
        const hrsFromMap = Number(
            hoursByClassSubject[`${normCls}|${subjName}`] ??
            hoursByClassSubject[`${dashKey}|${subjName}`] ??
            hoursByClassSubject[`${lowerKey}|${subjName}`] ??
            hoursByClassSubject[normCls]
        );
        const resolvedHours = Number.isFinite(hrsFromItem) && hrsFromItem > 0
            ? hrsFromItem
            : (Number.isFinite(hrsFromMap) && hrsFromMap > 0 ? hrsFromMap : 2);
        return { name: subjName, hours: resolvedHours };
    }).filter(s => s.name);
}

function openLoadPickerModal(initialPayload, onConfirm, editingPersonKeyParam = '') {
    document.querySelectorAll('.modal-sheet-overlay').forEach(el => el.remove());

    const initObj = Array.isArray(initialPayload)
        ? { slots: initialPayload, homeroomClass: '' }
        : (initialPayload || { slots: [], homeroomClass: '' });

    let selectedSlots = Array.isArray(initObj.slots) ? [...initObj.slots] : [];
    let selectedGrades = new Set();
    let selectedGroups = new Set();
    let homeroomEnabled = Boolean(initObj.homeroomClass);
    let homeroomClassValue = initObj.homeroomClass || '';
    let gradesDropdownOpen = false;
    let groupsDropdownOpen = false;

    selectedSlots.forEach(sl => {
        const parts = String(sl).split('•').map(p => p.trim());
        if (parts[0]) {
            const parsed = parseClassParts(parts[0]);
            if (parsed.grade) selectedGrades.add(parsed.grade);
            if (parsed.group) selectedGroups.add(parsed.group.toLowerCase());
        }
    });

    const overlay = document.createElement('div');
    overlay.className = 'modal-sheet-overlay';

   let selectedClassCombos = new Set();
    let hrFilterGrade = '';
    let hrFilterGroup = '';

    const initHrParts = parseClassParts(homeroomClassValue);
    if (initHrParts.grade) hrFilterGrade = initHrParts.grade;
    if (initHrParts.group) hrFilterGroup = initHrParts.group.toUpperCase();

        const editingPersonKey = editingPersonKeyParam || '';

    const occupiedSubjectHours = new Map();
    const occupiedHomeroomClasses = new Set();

    const registerOccupiedSlot = (sl) => {
        const m = String(sl).match(/^([^\s•]+)\s*•\s*(.+?)\s*•\s*(\d+)\s*ч$/);
        if (!m) return;
        const p = parseClassParts(m[1]);
        const normCls = p.grade && p.group ? `${p.grade}${p.group.toUpperCase()}` : m[1].trim().toUpperCase();
        const subjName = m[2].trim();
        const hrs = Number(m[3]) || 0;
        const mapKey = `${normCls}|${subjName}`;
        occupiedSubjectHours.set(mapKey, (occupiedSubjectHours.get(mapKey) || 0) + hrs);
    };

    getNormalizedStaffDirectory().forEach(st => {
        if (!st) return;
        const stKey = normalizePersonKey(st.first_name || '', st.last_name || '');
        const isSelf = editingPersonKey && editingPersonKey !== '|' && stKey === editingPersonKey;
        if (isSelf) return;

        const stHrClass = String(st.homeroomClass || st.homeroom_class || '').trim();
        if (stHrClass) {
            const parsedHr = parseClassParts(stHrClass);
            if (parsedHr.grade && parsedHr.group) {
                occupiedHomeroomClasses.add(`${parsedHr.grade}${parsedHr.group.toUpperCase()}`);
            }
        }

        const stSlots = Array.isArray(st.loadSlots) ? st.loadSlots : (Array.isArray(st.load_slots) ? st.load_slots : []);
        stSlots.forEach(registerOccupiedSlot);
    });

    const allSavedProfiles = Array.isArray(serverStateCache?.savedProfiles) ? serverStateCache.savedProfiles : [];
    allSavedProfiles.forEach(pr => {
        if (!pr) return;
        const prKey = normalizePersonKey(pr.first_name || '', pr.last_name || '');
        const isSelf = editingPersonKey && editingPersonKey !== '|' && prKey === editingPersonKey;
        if (isSelf) return;

        const prHrClass = String(pr.homeroomClass || pr.homeroom_class || '').trim();
        if (prHrClass) {
            const parsedHr = parseClassParts(prHrClass);
            if (parsedHr.grade && parsedHr.group) {
                occupiedHomeroomClasses.add(`${parsedHr.grade}${parsedHr.group.toUpperCase()}`);
            }
        }

        const prSlots = Array.isArray(pr.loadSlots) ? pr.loadSlots : (Array.isArray(pr.load_slots) ? pr.load_slots : []);
        prSlots.forEach(registerOccupiedSlot);
    });

    selectedSlots.forEach(sl => {
        const parts = String(sl).split('•').map(p => p.trim());
        if (parts[0]) {
            const parsed = parseClassParts(parts[0]);
            if (parsed.grade) selectedGrades.add(parsed.grade);
            if (parsed.grade && parsed.group) {
                selectedClassCombos.add(`${parsed.grade}${parsed.group.toUpperCase()}`);
            }
        }
    });

    const gradesItemsHtml = Array.from({ length: 11 }, (_, i) => {
        const g = String(i + 1);
        return `
            <label style="display:inline-flex; align-items:center; gap:5px; padding:4px 8px; border-radius:8px; background:var(--surface-2); border:1px solid var(--border); font-size:12px; cursor:pointer; margin:0;">
                <input type="checkbox" class="load-grade-chk" value="${g}" ${selectedGrades.has(g) ? 'checked' : ''} style="width:14px; height:14px;">
                <span>${g}</span>
            </label>
        `;
    }).join('');

    const buildGroupsItemsHtml = () => {
        const grades = Array.from(selectedGrades).sort((a, b) => Number(a) - Number(b));
        if (!grades.length) {
            return '<span class="item-meta" style="font-size:12px;">Сначала выберите цифру класса</span>';
        }
        return grades.flatMap(g =>
            GROUP_LETTERS_A_TO_P.map(letter => {
                const combo = `${g}${letter}`;
                const checked = selectedClassCombos.has(combo);
                return `
                    <label style="display:inline-flex; align-items:center; gap:5px; padding:4px 8px; border-radius:8px; background:var(--surface-2); border:1px solid var(--border); font-size:12px; cursor:pointer; margin:0;">
                        <input type="checkbox" class="load-group-chk" value="${combo}" ${checked ? 'checked' : ''} style="width:14px; height:14px;">
                        <span>${combo}</span>
                    </label>
                `;
            })
        ).join('');
    };

    const hrGradesOptionsHtml = Array.from({ length: 11 }, (_, i) => {
        const g = String(i + 1);
        return `<option value="${g}" ${hrFilterGrade === g ? 'selected' : ''}>${g}</option>`;
    }).join('');

    const hrGroupsOptionsHtml = GROUP_LETTERS_A_TO_P.map(letter =>
        `<option value="${letter}" ${hrFilterGroup === letter ? 'selected' : ''}>${letter}</option>`
    ).join('');

    const buildHrClassOptionsHtml = (gradeFilter, groupFilter, currentVal) => {
        const normalizedCurrent = (() => {
            const p = parseClassParts(currentVal);
            return p.grade && p.group ? `${p.grade}${p.group.toUpperCase()}` : '';
        })();
        const list = Array.from({ length: 11 }, (_, i) => i + 1)
            .flatMap(g => GROUP_LETTERS_A_TO_P.map(l => `${g}${l}`))
            .filter(cls => {
                if (occupiedHomeroomClasses.has(cls) && cls !== normalizedCurrent) return false;
                const p = parseClassParts(cls);
                if (gradeFilter && p.grade !== gradeFilter) return false;
                if (groupFilter && p.group !== groupFilter) return false;
                return true;
            });
        return `<option value="">Выберите класс</option>` + list.map(cls =>
            `<option value="${cls}" ${normalizedCurrent === cls ? 'selected' : ''}>${cls}</option>`
        ).join('');
    };

    overlay.innerHTML = `
        <div class="modal-sheet-card" style="margin:auto; border-radius:18px; max-height:84dvh;">
            <div class="grade-sheet-title">Выбор учебной нагрузки</div>

            <div class="filter-bar">
                <div class="field">
                    <label for="toggleLoadGradesBtn">1. Классы (1–11)</label>
                    <button type="button" id="toggleLoadGradesBtn" class="btn btn-ghost btn-full" style="justify-content:space-between; border:1px solid var(--border);">
                        <span id="loadGradesBtnText">Выберите классы</span>
                        <span>▾</span>
                    </button>
                    <div id="loadGradesDropdown" class="selected-slots-box" style="padding:8px; border-radius:10px; background:var(--surface); border:1px solid var(--border); max-height:112px; overflow-y:auto;" hidden>
                        ${gradesItemsHtml}
                    </div>
                </div>
                <div class="field">
                    <label for="toggleLoadGroupsBtn">2. группы (А–П)</label>
                    <button type="button" id="toggleLoadGroupsBtn" class="btn btn-ghost btn-full" style="justify-content:space-between; border:1px solid var(--border);">
                        <span id="loadGroupsBtnText">Выберите группы</span>
                        <span>▾</span>
                    </button>
                    <div id="loadGroupsDropdown" class="selected-slots-box" style="padding:8px; border-radius:10px; background:var(--surface); border:1px solid var(--border); max-height:112px; overflow-y:auto;" hidden>
                        ${buildGroupsItemsHtml()}
                    </div>
                </div>
            </div>

            <div class="field">
                <label style="font-size:12px;">3. Предметы и часы</label>
                <div id="loadSubjectsList" class="cards-list" style="max-height:132px; overflow-y:auto; font-size:12px; gap:6px;"></div>
            </div>

            <div class="field" style="margin-bottom:8px;">
                <label style="font-size:12px; margin-bottom:4px;">4. Классное руководство</label>
                <div class="load-option-card" style="flex-direction:column; align-items:stretch; gap:6px; padding:8px 10px;">
                    <label style="display:flex; align-items:center; gap:6px; margin:0; cursor:pointer; font-size:12px;">
                        <input type="checkbox" id="loadHomeroomConfirmChk" ${homeroomEnabled ? 'checked' : ''} style="width:15px; height:15px;">
                        <span><strong>Классное руководство</strong></span>
                    </label>
                    <div class="filter-bar" style="gap:6px;">
                        <select id="loadHrGradeFilter" ${homeroomEnabled ? '' : 'disabled'} style="padding:5px 6px; font-size:12px;" aria-label="Фильтр класса">
                            <option value="">Класс</option>
                            ${hrGradesOptionsHtml}
                        </select>
                        <select id="loadHrGroupFilter" ${homeroomEnabled ? '' : 'disabled'} style="padding:5px 6px; font-size:12px;" aria-label="Фильтр группы">
                            <option value="">Группа</option>
                            ${hrGroupsOptionsHtml}
                        </select>
                    </div>
                    <select id="loadHomeroomClassSelect" ${homeroomEnabled ? '' : 'disabled'} style="padding:6px 8px; font-size:12px;">
                        ${buildHrClassOptionsHtml(hrFilterGrade, hrFilterGroup, homeroomClassValue)}
                    </select>
                </div>
            </div>

            <div class="field">
                <label>Выбранная нагрузка</label>
                <div id="selectedLoadChips" class="selected-slots-box"></div>
            </div>

            <button type="button" class="btn btn-primary btn-full" id="confirmLoadSlotsBtn">Применить нагрузку</button>
            <button type="button" class="btn btn-ghost btn-full" id="cancelLoadSlotsBtn">Закрыть окно</button>
        </div>
    `;

    document.body.appendChild(overlay);

    const toggleGradesBtn = overlay.querySelector('#toggleLoadGradesBtn');
    const toggleGroupsBtn = overlay.querySelector('#toggleLoadGroupsBtn');
    const gradesDropdown = overlay.querySelector('#loadGradesDropdown');
    const groupsDropdown = overlay.querySelector('#loadGroupsDropdown');
    const gradesBtnText = overlay.querySelector('#loadGradesBtnText');
    const groupsBtnText = overlay.querySelector('#loadGroupsBtnText');
    const subjListEl = overlay.querySelector('#loadSubjectsList');
    const chipsEl = overlay.querySelector('#selectedLoadChips');
    const hrChk = overlay.querySelector('#loadHomeroomConfirmChk');
    const hrGradeSel = overlay.querySelector('#loadHrGradeFilter');
    const hrGroupSel = overlay.querySelector('#loadHrGroupFilter');
    const hrSel = overlay.querySelector('#loadHomeroomClassSelect');

    const bindGroupCheckboxes = () => {
        groupsDropdown.querySelectorAll('.load-group-chk').forEach(chk => {
            chk.addEventListener('change', () => {
                if (chk.checked) selectedClassCombos.add(chk.value);
                else selectedClassCombos.delete(chk.value);
                renderSubjects();
            });
        });
    };

    const updateFilterButtonLabels = () => {
        const gArr = Array.from(selectedGrades).sort((a, b) => Number(a) - Number(b));
        const activeCombos = Array.from(selectedClassCombos).filter(c => {
            const p = parseClassParts(c);
            return selectedGrades.has(p.grade);
        });
        gradesBtnText.textContent = gArr.length ? `Классы: ${gArr.join(', ')}` : 'Выберите классы';
        groupsBtnText.textContent = activeCombos.length ? `группы: ${activeCombos.join(', ')}` : 'Выберите группы';
    };

    const renderChips = () => {
        const items = [...selectedSlots];
        if (homeroomEnabled && hrSel.value) {
            items.push(`Кл. рук.: ${hrSel.value} • 1 ч`);
        }
        chipsEl.innerHTML = items.length
            ? items.map(sl => `<span class="slot-chip">${sl}</span>`).join('')
            : '<span class="item-meta">Нагрузка пока не выбрана</span>';
    };

    const getMaxAllowedHours = (normCls, subjName, defaultSubjHours = 2) => {
        const cfgHours = normalizeFullAppState(serverStateCache || {}).schoolConfig?.hoursByClassSubject || {};
        const rawCap = cfgHours[`${normCls}|${subjName}`] ?? cfgHours[normCls];
        const capNum = Number(rawCap);
        const alreadyUsed = occupiedSubjectHours.get(`${normCls}|${subjName}`) || 0;
        if (!Number.isFinite(capNum) || capNum <= 0) {
            return alreadyUsed > 0 ? Math.max(0, 36 - alreadyUsed) : 36;
        }
        return Math.max(0, capNum - alreadyUsed);
    };

    const renderSubjects = () => {
        updateFilterButtonLabels();
        const targetClasses = Array.from(selectedClassCombos).filter(c => {
            const p = parseClassParts(c);
            return selectedGrades.has(p.grade);
        });

        if (!selectedGrades.size || !targetClasses.length) {
            subjListEl.innerHTML = '<div class="card" style="color:#94a3b8; padding:8px; font-size:12px;">Выберите цифру класса и нужные группы (например, 7А, 7Б), чтобы увидеть предметы и часы</div>';
            return;
        }

        const existingHoursMap = new Map();
        selectedSlots.forEach(sl => {
            const m = String(sl).match(/^([^\s•]+)\s*•\s*(.+?)\s*•\s*(\d+)\s*ч$/);
            if (m) {
                existingHoursMap.set(`${m[1].toUpperCase()}|${m[2]}`, Number(m[3]) || 1);
            }
        });

        const rows = [];
        targetClasses.forEach(classLabel => {
            const parts = parseClassParts(classLabel);
            const normCls = parts.grade && parts.group ? `${parts.grade}${parts.group.toUpperCase()}` : classLabel.toUpperCase();
            const displayLabel = `${parts.grade}${parts.group.toLowerCase()}`;
            const subjects = getSubjectsForGradeAndGroup(parts.grade, parts.group);
            subjects.forEach((subj) => {
                const subjName = typeof subj === 'string' ? subj : (subj.name || '');
                const mapKey = `${normCls}|${subjName}`;
                const alreadyUsed = occupiedSubjectHours.get(mapKey) || 0;
                const remHours = getMaxAllowedHours(normCls, subjName);
                if (remHours <= 0) return;

                const baseSubjHours = typeof subj === 'object' && subj !== null && Number(subj.hours) > 0 ? Number(subj.hours) : 2;
                const checked = existingHoursMap.has(mapKey);
                const hrsVal = Math.min(remHours, existingHoursMap.get(mapKey) || baseSubjHours);
                rows.push(`
                    <div class="load-option-card" style="padding:6px 8px; gap:6px;">
                        <label style="display:flex; align-items:center; gap:6px; margin:0; cursor:pointer; flex:1; font-size:12px;">
                            <input type="checkbox" class="load-subj-check" data-cls="${displayLabel}" data-subj="${subjName}" ${checked ? 'checked' : ''} style="width:15px; height:15px;">
                            <span><strong>${displayLabel}</strong> • ${subjName}${alreadyUsed > 0 ? ` <span class="item-meta">(занято ${alreadyUsed}ч)</span>` : ''}</span>
                        </label>
                        <input type="number" min="1" max="${remHours}" class="load-subj-hours" data-cls="${displayLabel}" data-subj="${subjName}" value="${hrsVal}" aria-label="Часы" style="width:48px; padding:4px 6px; font-size:12px;">
                        <span class="item-meta" style="font-size:11px;">ч</span>
                    </div>
                `);
            });
        });

        subjListEl.innerHTML = rows.length
            ? rows.join('')
            : '<div class="card" style="color:#94a3b8; padding:8px; font-size:12px;">Для выбранных классов и групп свободных предметов и часов не осталось</div>';

        const syncCheckedToSlots = () => {
            const activeClassSet = new Set(targetClasses.map(c => c.toUpperCase()));
            const preservedOutside = selectedSlots.filter(sl => {
                const m = String(sl).match(/^([^\s•]+)\s*•/);
                return !m || !activeClassSet.has(m[1].toUpperCase());
            });

            const newlySelected = [];
            subjListEl.querySelectorAll('.load-subj-check:checked').forEach(chk => {
                const clsLabel = chk.dataset.cls;
                const subjName = chk.dataset.subj;
                const p = parseClassParts(clsLabel);
                const normCls = p.grade && p.group ? `${p.grade}${p.group.toUpperCase()}` : clsLabel.toUpperCase();
                const remHours = getMaxAllowedHours(normCls, subjName);
                if (remHours <= 0) return;

                const hrsInput = subjListEl.querySelector(`.load-subj-hours[data-cls="${clsLabel}"][data-subj="${subjName}"]`);
                const rawHrs = Math.max(1, Number(hrsInput?.value) || 1);
                const hrs = Math.min(remHours, rawHrs);
                if (hrsInput && Number(hrsInput.value) !== hrs) hrsInput.value = hrs;
                newlySelected.push(`${clsLabel} • ${subjName} • ${hrs} ч`);
            });

            selectedSlots = [...preservedOutside, ...newlySelected];
            renderChips();
        };

        subjListEl.querySelectorAll('.load-subj-check, .load-subj-hours').forEach(el => {
            el.addEventListener('change', syncCheckedToSlots);
        });
    };

    const refreshHrClassOptions = () => {
        const currentVal = hrSel.value;
        hrSel.innerHTML = buildHrClassOptionsHtml(hrFilterGrade, hrFilterGroup, currentVal);
        if (currentVal && !Array.from(hrSel.options).some(o => o.value === currentVal)) {
            hrSel.value = '';
        }
        renderChips();
    };

    toggleGradesBtn.addEventListener('click', () => {
        gradesDropdownOpen = !gradesDropdownOpen;
        gradesDropdown.hidden = !gradesDropdownOpen;
    });

    toggleGroupsBtn.addEventListener('click', () => {
        groupsDropdownOpen = !groupsDropdownOpen;
        groupsDropdown.hidden = !groupsDropdownOpen;
    });

    overlay.querySelectorAll('.load-grade-chk').forEach(chk => {
        chk.addEventListener('change', () => {
            if (chk.checked) selectedGrades.add(chk.value);
            else {
                selectedGrades.delete(chk.value);
                Array.from(selectedClassCombos).forEach(combo => {
                    if (parseClassParts(combo).grade === chk.value) {
                        selectedClassCombos.delete(combo);
                    }
                });
            }
            groupsDropdown.innerHTML = buildGroupsItemsHtml();
            bindGroupCheckboxes();
            renderSubjects();
        });
    });

    bindGroupCheckboxes();

    hrGradeSel.addEventListener('change', () => {
        hrFilterGrade = hrGradeSel.value;
        refreshHrClassOptions();
    });

    hrGroupSel.addEventListener('change', () => {
        hrFilterGroup = hrGroupSel.value;
        refreshHrClassOptions();
    });

    hrChk.addEventListener('change', () => {
        homeroomEnabled = hrChk.checked;
        hrGradeSel.disabled = !homeroomEnabled;
        hrGroupSel.disabled = !homeroomEnabled;
        hrSel.disabled = !homeroomEnabled;
        if (!homeroomEnabled) {
            hrFilterGrade = '';
            hrFilterGroup = '';
            hrGradeSel.value = '';
            hrGroupSel.value = '';
            hrSel.value = '';
            refreshHrClassOptions();
        }
        renderChips();
    });

    hrSel.addEventListener('change', renderChips);

    renderChips();
    renderSubjects();

    overlay.querySelector('#confirmLoadSlotsBtn').onclick = () => {
        const finalHrClass = homeroomEnabled ? hrSel.value : '';
        onConfirm({
            slots: selectedSlots,
            homeroomClass: finalHrClass
        });
        overlay.remove();
    };
    overlay.querySelector('#cancelLoadSlotsBtn').onclick = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}

function openAddProfileSheet(category, existingStaff = null) {
    document.querySelectorAll('.grade-sheet-overlay').forEach(el => el.remove());

    const isEditingStaff = category === 'staff' && Boolean(existingStaff);
    let selectedLoadSlots = isEditingStaff && Array.isArray(existingStaff.loadSlots) ? [...existingStaff.loadSlots] : [];
    let selectedHomeroomClass = isEditingStaff ? (existingStaff.homeroomClass || '') : '';

    const titles = {
        staff: isEditingStaff ? 'Редактировать сотрудника' : 'Добавить сотрудника',
        students: 'Добавить учащегося',
        parents: 'Добавить родителя'
    };

    const roleSelectHtml = category === 'staff'
        ? `
            <div class="field">
                <label for="newProfileRole">Должность</label>
                <select id="newProfileRole" ${isEditingStaff && isDirectorAdminProfile(existingStaff) ? 'disabled' : ''}>
                    <option value="teacher" ${existingStaff?.role === 'teacher' ? 'selected' : ''}>Учитель</option>
                    <option value="deputy" ${existingStaff?.role === 'deputy' ? 'selected' : ''}>Завуч</option>
                    <option value="staff" ${existingStaff?.role === 'staff' ? 'selected' : ''}>Техперсонал</option>
                    ${isEditingStaff && isDirectorAdminProfile(existingStaff) ? '<option value="director" selected>Директор</option>' : ''}
                </select>
            </div>
            <div class="field" id="staffLoadFieldWrap">
                <label for="openLoadPickerBtn">Нагрузка</label>
                <button type="button" id="openLoadPickerBtn" class="btn btn-ghost btn-full" style="justify-content:space-between; border:1px solid var(--border);">
                    <span id="staffLoadSummaryText">Назначить нагрузку (класс, группа, часы)</span>
                    <span>→</span>
                </button>
                <div id="staffLoadPreviewChips" class="selected-slots-box"></div>
            </div>
            <div class="field">
                <label for="newProfilePassword">Пароль для входа</label>
                <input type="text" id="newProfilePassword" placeholder="Например, 123456" value="${existingStaff?.password || ''}">
            </div>
        `
        : category === 'students'
            ? `
                <div class="field">
                    <label for="newStudentClass">Класс</label>
                    <input type="text" id="newStudentClass" placeholder="Например, 7А" required>
                </div>
                <div class="field">
                    <label for="newStudentBirth">Дата рождения</label>
                    <input type="text" id="newStudentBirth" placeholder="2012-05-14">
                </div>
            `
            : `
                <div class="field">
                    <label for="newParentStudent">ФИО учащегося</label>
                    <input type="text" id="newParentStudent" placeholder="Иванов Иван">
                </div>
                <div class="field">
                    <label for="newParentClass">Класс учащегося</label>
                    <input type="text" id="newParentClass" placeholder="7А">
                </div>
            `;

    const overlay = document.createElement('div');
    overlay.className = 'grade-sheet-overlay';
    overlay.innerHTML = `
        <div class="grade-sheet" style="max-height:88dvh; overflow-y:auto;">
            <div class="grade-sheet-title">${titles[category] || 'Добавить профиль'}</div>
            <form id="addProfileForm" class="stack-form">
                <div class="field">
                    <label for="newProfileLastName">Фамилия</label>
                    <input type="text" id="newProfileLastName" placeholder="Фамилия" value="${existingStaff?.last_name || ''}" required>
                </div>
                <div class="field">
                    <label for="newProfileFirstName">Имя</label>
                    <input type="text" id="newProfileFirstName" placeholder="Имя" value="${existingStaff?.first_name || ''}" required>
                </div>
                <div class="field">
                    <label for="newProfilePhone">Телефон</label>
                    <input type="tel" id="newProfilePhone" placeholder="+992..." value="${existingStaff?.phone || ''}">
                </div>
                ${roleSelectHtml}
                <button type="submit" id="saveNewProfileBtn" class="btn btn-primary btn-full">Сохранить на сервере</button>
                <button type="button" class="btn btn-ghost btn-full" id="cancelAddProfileBtn">Отмена</button>
            </form>
        </div>
    `;
    document.body.appendChild(overlay);

    if (category === 'staff') {
        const roleSel = overlay.querySelector('#newProfileRole');
        const loadWrap = overlay.querySelector('#staffLoadFieldWrap');
        const openLoadBtn = overlay.querySelector('#openLoadPickerBtn');
        const summaryText = overlay.querySelector('#staffLoadSummaryText');
        const previewChips = overlay.querySelector('#staffLoadPreviewChips');

        const refreshLoadPreview = () => {
            const chipItems = [...selectedLoadSlots];
            if (selectedHomeroomClass) chipItems.push(`Кл. рук.: ${selectedHomeroomClass}`);
            if (!chipItems.length) {
                summaryText.textContent = 'Назначить нагрузку (класс, группа, часы)';
                previewChips.innerHTML = '';
                return;
            }
            summaryText.textContent = `Выбрано позиций: ${chipItems.length}`;
            previewChips.innerHTML = chipItems.map(s => `<span class="slot-chip">${s}</span>`).join('');
        };

        const toggleLoadFieldByRole = () => {
            const roleVal = roleSel.value;
            const allowed = roleVal === 'teacher' || roleVal === 'deputy' || roleVal === 'director';
            loadWrap.hidden = !allowed;
            if (!allowed) {
                selectedLoadSlots = [];
                selectedHomeroomClass = '';
                previewChips.innerHTML = '';
                summaryText.textContent = 'Назначить нагрузку (класс, группа, часы)';
            } else {
                refreshLoadPreview();
            }
        };

        roleSel.addEventListener('change', toggleLoadFieldByRole);
                openLoadBtn.addEventListener('click', () => {
            const currentKey = normalizePersonKey(
                overlay.querySelector('#newProfileFirstName')?.value || '',
                overlay.querySelector('#newProfileLastName')?.value || ''
            );
            openLoadPickerModal(
                { slots: selectedLoadSlots, homeroomClass: selectedHomeroomClass },
                (chosenPayload) => {
                    selectedLoadSlots = Array.isArray(chosenPayload?.slots) ? chosenPayload.slots : [];
                    selectedHomeroomClass = chosenPayload?.homeroomClass || '';
                    refreshLoadPreview();
                },
                currentKey
            );
        });

        toggleLoadFieldByRole();
    }

    overlay.querySelector('#cancelAddProfileBtn').onclick = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

    overlay.querySelector('#addProfileForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const saveBtn = overlay.querySelector('#saveNewProfileBtn');
        const lastName = overlay.querySelector('#newProfileLastName').value.trim();
        const firstName = overlay.querySelector('#newProfileFirstName').value.trim();
        const phone = overlay.querySelector('#newProfilePhone').value.trim();

        if (!lastName || !firstName) return showToast('Укажите фамилию и имя');

        saveBtn.disabled = true;
        saveBtn.textContent = 'Сохранение...';

        try {
            await syncServerState();
            const currentState = normalizeFullAppState(serverStateCache || {});

            if (category === 'staff') {
                const isDirEdit = isEditingStaff && isDirectorAdminProfile(existingStaff);
                const rawRole = isDirEdit ? 'director' : (overlay.querySelector('#newProfileRole')?.value || 'teacher');
                const safeRole = (!isDirEdit && rawRole === 'director') ? 'deputy' : rawRole;
                const password = overlay.querySelector('#newProfilePassword')?.value.trim() || '123456';
                const finalSlots = (safeRole === 'teacher' || safeRole === 'deputy' || safeRole === 'director') ? selectedLoadSlots : [];
                const finalHrClass = (safeRole === 'teacher' || safeRole === 'deputy' || safeRole === 'director') ? selectedHomeroomClass : '';

                const newStaffItem = {
                    id: existingStaff?.id || `staff-${Date.now()}`,
                    first_name: firstName,
                    last_name: lastName,
                    phone,
                    role: safeRole,
                    password,
                    homeroomClass: finalHrClass,
                    loadSlots: finalSlots,
                    load: finalSlots.length ? finalSlots.join(', ') : (finalHrClass ? `Кл. рук.: ${finalHrClass}` : 'Не назначена')
                };

                const existingNotes = Array.isArray(currentState.extraDb?.staffNotes) ? [...currentState.extraDb.staffNotes] : [];
                const oldKey = existingStaff ? normalizePersonKey(existingStaff.first_name, existingStaff.last_name) : '';
                const targetKey = normalizePersonKey(firstName, lastName);
                const idx = existingNotes.findIndex(n =>
                    (existingStaff?.id && n.id === existingStaff.id) ||
                    normalizePersonKey(n.first_name, n.last_name) === targetKey ||
                    (oldKey && oldKey !== '|' && normalizePersonKey(n.first_name, n.last_name) === oldKey)
                );
                if (idx >= 0) {
                    existingNotes[idx] = {
                        ...existingNotes[idx],
                        first_name: firstName,
                        last_name: lastName,
                        phone,
                        role: isDirectorAdminProfile(existingNotes[idx]) || isDirEdit ? 'director' : safeRole,
                        password,
                        homeroomClass: finalHrClass,
                        loadSlots: finalSlots,
                        load: finalSlots.length ? finalSlots.join(', ') : (finalHrClass ? `Кл. рук.: ${finalHrClass}` : 'Не назначена')
                    };
                } else {
                    existingNotes.push(newStaffItem);
                }

                const existingSaved = Array.isArray(currentState.savedProfiles) ? [...currentState.savedProfiles] : [];
                const savedEntry = {
                    id: newStaffItem.id,
                    name: `${lastName} ${firstName}`,
                    first_name: firstName,
                    last_name: lastName,
                    role: safeRole,
                    password,
                    homeroomClass: finalHrClass,
                    loadSlots: finalSlots
                };
                const sIdx = existingSaved.findIndex(p =>
                    (existingStaff?.id && p.id === existingStaff.id) ||
                    normalizePersonKey(p.first_name || '', p.last_name || '') === targetKey ||
                    (oldKey && oldKey !== '|' && normalizePersonKey(p.first_name || '', p.last_name || '') === oldKey)
                );
                if (sIdx >= 0) existingSaved[sIdx] = { ...existingSaved[sIdx], ...savedEntry };
                else existingSaved.push(savedEntry);

                                await persistFullAppStateQueued({
                    ...currentState,
                    savedProfiles: existingSaved,
                    extraDb: {
                        ...currentState.extraDb,
                        staffNotes: existingNotes
                    }
                });

                try { localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(existingSaved)); } catch {}

                await supabaseClient.from('profiles').upsert({
                    id: newStaffItem.id,
                    first_name: firstName,
                    last_name: lastName,
                    phone,
                    role: safeRole,
                    password,
                    load_slots: finalSlots
                }).then(() => {}).catch(() => {});

                showToast(isEditingStaff ? 'Данные сотрудника обновлены на сервере' : 'Сотрудник и нагрузка сохранены на сервере');
            } else if (category === 'students') {
                const className = overlay.querySelector('#newStudentClass')?.value.trim() || '';
                const birthdate = overlay.querySelector('#newStudentBirth')?.value.trim() || '';
                if (!className) {
                    saveBtn.disabled = false;
                    saveBtn.textContent = 'Сохранить на сервере';
                    return showToast('Укажите класс учащегося');
                }

                const studentPayload = {
                    id: `stu-${Date.now()}`,
                    first_name: firstName,
                    last_name: lastName,
                    class_name: className,
                    birthdate,
                    phone
                };

                const { error } = await supabaseClient.from('students').insert(studentPayload);
                if (error) {
                    const fallbackStudents = Array.isArray(currentState.students) ? [...currentState.students] : [];
                    fallbackStudents.push(studentPayload);
                                        await persistFullAppStateQueued({
                        ...currentState,
                        students: fallbackStudents
                    });
                }

                showToast('Учащийся сохранён на сервере');
                        } else if (category === 'parents') {
                const studentName = overlay.querySelector('#newParentStudent')?.value.trim() || '';
                const className = overlay.querySelector('#newParentClass')?.value.trim() || '';
                const parentsList = Array.isArray(currentState.parents) ? [...currentState.parents] : [];
                const targetKey = normalizePersonKey(firstName, lastName);
                const existingIdx = parentsList.findIndex(p =>
                    normalizePersonKey(p.first_name || '', p.last_name || '') === targetKey
                );
                const parentRecord = {
                    id: existingIdx >= 0 ? parentsList[existingIdx].id : `par-${Date.now()}`,
                    first_name: firstName,
                    last_name: lastName,
                    full_name: `${lastName} ${firstName}`,
                    phone,
                    student_name: studentName,
                    class_name: className
                };
                if (existingIdx >= 0) parentsList[existingIdx] = { ...parentsList[existingIdx], ...parentRecord };
                else parentsList.push(parentRecord);

                await persistFullAppStateQueued({
                    ...currentState,
                    parents: parentsList
                });

                showToast('Родитель сохранён на сервере');
            }

            overlay.remove();
            await renderDirectoryTab();
        } catch (err) {
            console.error(err);
            showToast('Ошибка при сохранении профиля');
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Сохранить на сервере';
        }
    });
}

function renderDirectoryFiltersBar() {
    const bar = document.getElementById('directoryFiltersBar');
    if (!bar) return;

    if (!isAdminLikeProfile(currentProfile)) {
        bar.hidden = true;
        bar.innerHTML = '';
        return;
    }

    bar.hidden = false;

    if (activeDirectorySubtab === 'staff') {
        bar.className = 'filter-bar single-col';
        bar.innerHTML = `
            <select id="filterStaffRole" aria-label="Фильтр по должности">
                <option value="">Все должности</option>
                <option value="director" ${directoryFilters.staffRole === 'director' ? 'selected' : ''}>Директор</option>
                <option value="deputy" ${directoryFilters.staffRole === 'deputy' ? 'selected' : ''}>Завуч</option>
                <option value="teacher" ${directoryFilters.staffRole === 'teacher' ? 'selected' : ''}>Учитель</option>
                <option value="staff" ${directoryFilters.staffRole === 'staff' ? 'selected' : ''}>Техперсонал</option>
            </select>
        `;
        bar.querySelector('#filterStaffRole').onchange = (e) => {
            directoryFilters.staffRole = e.target.value;
            renderDirectoryTab();
        };
        return;
    }

    const isStudents = activeDirectorySubtab === 'students';
    const gradeVal = isStudents ? directoryFilters.studentGrade : directoryFilters.parentGrade;
    const groupVal = isStudents ? directoryFilters.studentGroup : directoryFilters.parentGroup;

    bar.className = 'filter-bar';
    bar.innerHTML = `
        <select id="filterClassGrade" aria-label="Фильтр по классу">
            <option value="">Все классы</option>
            ${Array.from({ length: 11 }, (_, i) => {
                const g = String(i + 1);
                return `<option value="${g}" ${gradeVal === g ? 'selected' : ''}>${g} класс</option>`;
            }).join('')}
        </select>
        <select id="filterClassGroup" aria-label="Фильтр по группе">
            <option value="">Все группы</option>
            ${GROUP_LETTERS_A_TO_P.map(letter =>
                `<option value="${letter}" ${groupVal === letter ? 'selected' : ''}>Группа ${letter}</option>`
            ).join('')}
        </select>
    `;

    bar.querySelector('#filterClassGrade').onchange = (e) => {
        if (isStudents) directoryFilters.studentGrade = e.target.value;
        else directoryFilters.parentGrade = e.target.value;
        renderDirectoryTab();
    };

    bar.querySelector('#filterClassGroup').onchange = (e) => {
        if (isStudents) directoryFilters.studentGroup = e.target.value;
        else directoryFilters.parentGroup = e.target.value;
        renderDirectoryTab();
    };
}

async function openClassSubjectsEditorModal(initialClass = '') {
    document.querySelectorAll('.class-subjects-modal-overlay').forEach(el => el.remove());

    await syncServerState();
    const cfg = normalizeFullAppState(serverStateCache || {}).schoolConfig;
    const lettersByGrade = cfg.lettersByGrade || {};
    const subjectsByClass = cfg.subjectsByClass || {};
    const subjectsByGrade = cfg.subjectsByGrade || {};
    const hoursByClassSubject = cfg.hoursByClassSubject || {};

    const classSet = new Set();
    Object.entries(lettersByGrade).forEach(([grade, letters]) => {
        if (Array.isArray(letters)) {
            letters.forEach(l => classSet.add(`${grade}${String(l).toUpperCase()}`));
        }
    });
    Object.keys(subjectsByClass).forEach(cls => {
        const p = parseClassParts(cls);
        classSet.add(p.grade && p.group ? `${p.grade}${p.group.toUpperCase()}` : String(cls).trim().toUpperCase());
    });
    Array.from({ length: 11 }, (_, i) => i + 1).forEach(g => {
        GROUP_LETTERS_A_TO_P.forEach(l => classSet.add(`${g}${l}`));
    });

    const allClasses = Array.from(classSet).sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
    let currentCls = initialClass && allClasses.includes(initialClass) ? initialClass : (allClasses[0] || '');

    const getSubjectsForCls = (cls) => {
        const p = parseClassParts(cls);
        const normCls = p.grade && p.group ? `${p.grade}${p.group.toUpperCase()}` : String(cls || '').trim().toUpperCase();
        const dashCls = p.grade && p.group ? `${p.grade}-${p.group.toUpperCase()}` : '';
        const lowerCls = p.grade && p.group ? `${p.grade}${p.group.toLowerCase()}` : '';

        const matchedKey = [normCls, dashCls, lowerCls, cls].find(k => k && Array.isArray(subjectsByClass[k]));
        const rawList = matchedKey
            ? subjectsByClass[matchedKey]
            : (p.grade && Array.isArray(subjectsByGrade[p.grade]) && subjectsByGrade[p.grade].length
                ? subjectsByGrade[p.grade]
                : DEFAULT_LOAD_SUBJECTS);

        return rawList.map((item) => {
            const name = typeof item === 'string' ? item : (item?.name || '');
            const itemHrs = typeof item === 'object' && item !== null ? Number(item.hours) : NaN;
            const mapHrs = Number(
                hoursByClassSubject[`${normCls}|${name}`] ??
                hoursByClassSubject[`${dashCls}|${name}`] ??
                hoursByClassSubject[`${lowerCls}|${name}`] ??
                hoursByClassSubject[normCls]
            );
            const hours = Number.isFinite(itemHrs) && itemHrs > 0
                ? itemHrs
                : (Number.isFinite(mapHrs) && mapHrs > 0 ? mapHrs : 2);
            return { name, hours };
        }).filter(s => s.name);
    };

    let draftSubjects = getSubjectsForCls(currentCls);

    const overlay = document.createElement('div');
    overlay.className = 'modal-sheet-overlay class-subjects-modal-overlay';
    overlay.innerHTML = `
        <div class="modal-sheet-card" style="margin:auto; border-radius:18px; max-height:86dvh;">
            <div class="grade-sheet-title">Предметы и часы классов</div>

            <div class="field">
                <label for="classSubjectsPickerSelect">Выберите класс</label>
                <select id="classSubjectsPickerSelect">
                    ${allClasses.map(cls => `<option value="${cls}" ${cls === currentCls ? 'selected' : ''}>${cls}</option>`).join('')}
                </select>
            </div>

            <div class="field">
                <label for="newClassSubjectInput">Добавить предмет и часы в неделю</label>
                <div style="display:flex; gap:8px; align-items:center;">
                    <input type="text" id="newClassSubjectInput" placeholder="Например, Математика" style="flex:1;">
                    <input type="number" id="newClassSubjectHoursInput" min="1" max="36" value="2" aria-label="Часов в неделю" style="width:68px; padding:8px;">
                    <span class="item-meta">ч</span>
                    <button type="button" class="btn btn-primary btn-sm" id="addClassSubjectBtn">Добавить</button>
                </div>
            </div>

            <div class="field">
                <label>Список предметов и часов класса</label>
                <div id="classSubjectsDraftList" class="cards-list" style="max-height:220px; overflow-y:auto; gap:6px;"></div>
            </div>

            <button type="button" class="btn btn-primary btn-full" id="saveClassSubjectsBtn">Сохранить предметы и часы</button>
            <button type="button" class="btn btn-ghost btn-full" id="closeClassSubjectsBtn">Закрыть</button>
        </div>
    `;

    document.body.appendChild(overlay);

    const clsSelect = overlay.querySelector('#classSubjectsPickerSelect');
    const newSubjInput = overlay.querySelector('#newClassSubjectInput');
    const newHoursInput = overlay.querySelector('#newClassSubjectHoursInput');
    const addSubjBtn = overlay.querySelector('#addClassSubjectBtn');
    const listWrap = overlay.querySelector('#classSubjectsDraftList');

    const renderDraftList = () => {
        if (!draftSubjects.length) {
            listWrap.innerHTML = '<div class="card" style="color:#94a3b8; padding:10px; font-size:13px;">Предметы для этого класса не заданы</div>';
            return;
        }

        listWrap.innerHTML = draftSubjects.map((item, idx) => `
            <div class="item-card" style="padding:8px 10px; gap:8px;">
                <input type="text" class="edit-class-subj-input" data-subj-idx="${idx}" value="${String(item.name || '').replace(/"/g, '&quot;')}" style="flex:1; padding:6px 8px; font-size:13px;">
                <input type="number" min="1" max="36" class="edit-class-subj-hours" data-subj-idx="${idx}" value="${Number(item.hours) || 2}" aria-label="Часов в неделю" style="width:62px; padding:6px 6px; font-size:13px; text-align:center;">
                <span class="item-meta" style="font-size:11px;">ч/нед</span>
                <button type="button" class="btn btn-ghost btn-sm remove-class-subj-btn" data-subj-idx="${idx}" style="color:#fca5a5;">Удалить</button>
            </div>
        `).join('');

        listWrap.querySelectorAll('.edit-class-subj-input').forEach(inp => {
            inp.addEventListener('change', () => {
                const idx = Number(inp.dataset.subjIdx);
                const val = inp.value.trim();
                if (val && draftSubjects[idx]) draftSubjects[idx].name = val;
                else inp.value = draftSubjects[idx]?.name || '';
            });
        });

        listWrap.querySelectorAll('.edit-class-subj-hours').forEach(inp => {
            inp.addEventListener('change', () => {
                const idx = Number(inp.dataset.subjIdx);
                const hrs = Math.max(1, Math.min(36, Number(inp.value) || 1));
                inp.value = hrs;
                if (draftSubjects[idx]) draftSubjects[idx].hours = hrs;
            });
        });

        listWrap.querySelectorAll('.remove-class-subj-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.dataset.subjIdx);
                draftSubjects.splice(idx, 1);
                renderDraftList();
            });
        });
    };

    const addNewSubject = () => {
        const val = newSubjInput.value.trim();
        const hrs = Math.max(1, Math.min(36, Number(newHoursInput?.value) || 2));
        if (!val) return showToast('Введите название предмета');
        if (draftSubjects.some(s => String(s.name || '').toLowerCase() === val.toLowerCase())) {
            return showToast('Такой предмет уже есть в списке');
        }
        draftSubjects.push({ name: val, hours: hrs });
        newSubjInput.value = '';
        if (newHoursInput) newHoursInput.value = '2';
        renderDraftList();
    };

    addSubjBtn.addEventListener('click', addNewSubject);
    newSubjInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            addNewSubject();
        }
    });

    clsSelect.addEventListener('change', () => {
        currentCls = clsSelect.value;
        draftSubjects = getSubjectsForCls(currentCls);
        renderDraftList();
    });

    renderDraftList();

    overlay.querySelector('#saveClassSubjectsBtn').addEventListener('click', async () => {
        const rowEls = Array.from(listWrap.querySelectorAll('.item-card'));
        const seenNames = new Set();
        const cleanedSubjects = [];
        const p = parseClassParts(currentCls);
        const normCls = p.grade && p.group ? `${p.grade}${p.group.toUpperCase()}` : String(currentCls || '').trim().toUpperCase();

        rowEls.forEach((row) => {
            const nameInp = row.querySelector('.edit-class-subj-input');
            const hrsInp = row.querySelector('.edit-class-subj-hours');
            const name = (nameInp?.value || '').trim();
            if (!name) return;
            const key = name.toLowerCase();
            if (seenNames.has(key)) return;
            seenNames.add(key);
            const hours = Math.max(1, Math.min(36, Number(hrsInp?.value) || 1));
            cleanedSubjects.push({ name, hours });
        });

        await syncServerState();
        const currentState = normalizeFullAppState(serverStateCache || {});
        const nextSubjectsByClass = { ...(currentState.schoolConfig.subjectsByClass || {}) };
        const nextHoursByClassSubject = { ...(currentState.schoolConfig.hoursByClassSubject || {}) };

        Object.keys(nextHoursByClassSubject).forEach((k) => {
            if (k.startsWith(`${normCls}|`) || k.startsWith(`${currentCls}|`)) {
                delete nextHoursByClassSubject[k];
            }
        });

        nextSubjectsByClass[normCls] = cleanedSubjects.map(s => s.name);
        cleanedSubjects.forEach((s) => {
            nextHoursByClassSubject[`${normCls}|${s.name}`] = s.hours;
        });

                await persistFullAppStateQueued({
            ...currentState,
            schoolConfig: {
                ...currentState.schoolConfig,
                subjectsByClass: nextSubjectsByClass,
                hoursByClassSubject: nextHoursByClassSubject
            }
        });

        showToast(`Предметы и часы для класса ${normCls} сохранены`);
        overlay.remove();
    });

    overlay.querySelector('#closeClassSubjectsBtn').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}

async function renderDirectoryTab() {
    const titleEl = document.getElementById('directorySectionTitle');
    const listEl = document.getElementById('directoryListContainer');
    const waBtn = document.getElementById('sendWhatsAppBtn');
    const addBtn = document.getElementById('addDirectoryProfileBtn');
    const sectionActions = document.querySelector('#directoryView .section-actions');
    const { homeroomClass, classes } = getTeacherAssignments();

    sectionActions?.querySelector('#editClassSubjectsBtn')?.remove();

    waBtn.hidden = true;
    addBtn.hidden = !isAdminLikeProfile(currentProfile);
    addBtn.onclick = () => openAddProfileSheet(activeDirectorySubtab);
    renderDirectoryFiltersBar();
    listEl.innerHTML = '<div class="card" style="color:#94a3b8;">Загрузка...</div>';

    if (!isAdminLikeProfile(currentProfile)) {
        titleEl.textContent = 'Мой коллектив и класс';
        const staffList = getNormalizedStaffDirectory();
        const targetClass = homeroomClass || classes[0]?.className || '';
        const { data: students } = targetClass
            ? await supabaseClient.from('students').select('*').eq('class_name', targetClass).order('last_name')
            : { data: [] };

        const staffHtml = staffList.map(st => `
            <div class="item-card">
                <div>
                    <strong>${st.last_name} ${st.first_name}</strong>
                    <div class="item-meta">${ROLE_TITLES[st.role] || 'Сотрудник'}${st.homeroomClass ? ` • Кл. рук.: ${st.homeroomClass}` : ''}</div>
                </div>
                <span class="badge">${ROLE_TITLES[st.role] || 'Сотрудник'}</span>
            </div>
        `).join('');

        const studentsHtml = (students || []).map(s => `
            <div class="item-card">
                <div>
                    <strong>${s.last_name} ${s.first_name}</strong>
                    <div class="item-meta">Класс: ${s.class_name}${s.birthdate ? ` • Рожд.: ${s.birthdate}` : ''}</div>
                </div>
                ${s.phone ? `<a href="tel:${s.phone.replace(/[^+\d]/g, '')}" class="item-link">Позвонить</a>` : '<span class="item-meta">Нет тел.</span>'}
            </div>
        `).join('');

        listEl.innerHTML = `
            <div class="item-meta" style="font-weight:600; color:#cbd5e1;">Коллектив школы</div>
            ${staffHtml}
            <div class="item-meta" style="font-weight:600; color:#cbd5e1; margin-top:6px;">${targetClass ? `Ученики класса ${targetClass}` : 'Класс не назначен'}</div>
            ${studentsHtml || '<div class="card" style="color:#94a3b8;">Нет учеников для отображения</div>'}
        `;
        return;
    }

   if (activeDirectorySubtab === 'staff') {
        titleEl.textContent = 'Сотрудники';
        const staffList = getNormalizedStaffDirectory().filter(st =>
            !directoryFilters.staffRole || st.role === directoryFilters.staffRole
        );

        if (!staffList.length) {
            listEl.innerHTML = '<div class="card" style="color:#94a3b8;">По выбранной должности сотрудников не найдено</div>';
            return;
        }

        listEl.innerHTML = staffList.map((st, idx) => {
            const loadInfo = Array.isArray(st.loadSlots) && st.loadSlots.length ? ` • ${st.loadSlots.join(', ')}` : '';
            const hrInfo = st.homeroomClass ? ` • Кл. рук.: ${st.homeroomClass}` : '';
            return `
                <div class="item-card">
                    <div>
                        <strong>${st.last_name} ${st.first_name}</strong>
                        <div class="item-meta">${ROLE_TITLES[st.role] || 'Сотрудник'}${st.phone ? ` • ${st.phone}` : ''}${hrInfo}${loadInfo}</div>
                    </div>
                   <div style="display:flex; align-items:center; gap:8px;">
                        <span class="badge">${ROLE_TITLES[st.role] || 'Сотрудник'}</span>
                        <button type="button" class="btn btn-primary btn-sm edit-staff-btn" data-staff-idx="${idx}">Изменить</button>
                        ${!isDirectorAdminProfile(st) ? `<button type="button" class="btn btn-ghost btn-sm delete-staff-btn" data-staff-idx="${idx}" style="color:#fca5a5;">Удалить</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('.edit-staff-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.dataset.staffIdx);
                const targetStaff = staffList[idx];
                if (targetStaff) openAddProfileSheet('staff', targetStaff);
            });
        });

        listEl.querySelectorAll('.delete-staff-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const idx = Number(btn.dataset.staffIdx);
                const targetStaff = staffList[idx];
                if (!targetStaff || isDirectorAdminProfile(targetStaff)) return;

                const targetKey = normalizePersonKey(targetStaff.first_name, targetStaff.last_name);
                await syncServerState();
                const current = normalizeFullAppState(serverStateCache || {});

                const nextStaffNotes = (current.extraDb?.staffNotes || []).filter(item =>
                    !(
                        (targetStaff.id && item.id === targetStaff.id) ||
                        (targetKey && targetKey !== '|' && normalizePersonKey(item.first_name, item.last_name) === targetKey)
                    )
                );
                const nextSavedProfiles = (current.savedProfiles || []).filter(item =>
                    !(
                        (targetStaff.id && item.id === targetStaff.id) ||
                        (targetKey && targetKey !== '|' && normalizePersonKey(item.first_name || '', item.last_name || '') === targetKey)
                    )
                );

                await persistFullAppStateToServer({
                    ...current,
                    savedProfiles: nextSavedProfiles,
                    extraDb: {
                        ...current.extraDb,
                        staffNotes: nextStaffNotes
                    }
                });

                try {
                    localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(nextSavedProfiles));
                    const devList = JSON.parse(localStorage.getItem(DEVICE_SAVED_PROFILES_KEY)) || [];
                    localStorage.setItem(DEVICE_SAVED_PROFILES_KEY, JSON.stringify(devList.filter(k => k !== targetKey)));
                } catch {}

                if (targetStaff.id) {
                    await supabaseClient.from('profiles').delete().eq('id', targetStaff.id).catch(() => {});
                }
                if (targetStaff.first_name && targetStaff.last_name) {
                    await supabaseClient
                        .from('profiles')
                        .delete()
                        .eq('first_name', targetStaff.first_name)
                        .eq('last_name', targetStaff.last_name)
                        .catch(() => {});
                }

                showToast('Профиль удалён с сервера и устройства');
                await renderDirectoryTab();
            });
        });
        return;
    }

        if (activeDirectorySubtab === 'students') {
        titleEl.textContent = 'Учащиеся';
        const { data: students } = await supabaseClient
            .from('students')
            .select('*')
            .order('class_name')
            .order('last_name');

        const localStudents = Array.isArray(serverStateCache?.students) ? serverStateCache.students : [];
        const seenStuKeys = new Set();
        const mergedStudents = [];
        [...(students || []), ...localStudents].forEach((stu, idx) => {
            if (!stu) return;
            const stuKey = String(stu.id || `${normalizePersonKey(stu.first_name, stu.last_name)}|${stu.class_name || ''}|${idx}`);
            if (seenStuKeys.has(stuKey)) return;
            seenStuKeys.add(stuKey);
            mergedStudents.push(stu);
        });

        const filteredStudents = mergedStudents.filter(s => {
            const parts = parseClassParts(s.class_name);
            if (directoryFilters.studentGrade && parts.grade !== directoryFilters.studentGrade) return false;
            if (directoryFilters.studentGroup && parts.group !== directoryFilters.studentGroup) return false;
            return true;
        });

        if (!filteredStudents.length) {
            listEl.innerHTML = '<div class="card" style="color:#94a3b8;">Список учащихся пуст</div>';
            return;
        }

        listEl.innerHTML = filteredStudents.map(s => `
            <div class="item-card">
                <div>
                    <strong>${s.last_name} ${s.first_name}</strong>
                    <div class="item-meta">Класс: ${s.class_name}${s.birthdate ? ` • Рожд.: ${s.birthdate}` : ''}</div>
                </div>
                ${s.phone ? `<a href="tel:${s.phone.replace(/[^+\d]/g, '')}" class="item-link">Позвонить</a>` : '<span class="item-meta">Нет тел.</span>'}
            </div>
        `).join('');
        return;
    }

        titleEl.textContent = 'Родители';
    let parentsFromDb = [];
    try {
        const { data } = await supabaseClient.from('parents').select('*');
        parentsFromDb = Array.isArray(data) ? data : [];
    } catch {}
    const cachedParents = Array.isArray(serverStateCache?.parents) ? serverStateCache.parents : [];
    const seenParIds = new Set();
    const parentsList = [];
    [...parentsFromDb, ...cachedParents].forEach(p => {
        if (!p) return;
        const id = String(p.id || `${p.last_name || ''}_${p.first_name || ''}_${p.student_name || ''}`);
        if (seenParIds.has(id)) return;
        seenParIds.add(id);
        parentsList.push(p);
    });
    const filteredParents = parentsList.filter(p => {
        const parts = parseClassParts(p.class_name);
        if (directoryFilters.parentGrade && parts.grade !== directoryFilters.parentGrade) return false;
        if (directoryFilters.parentGroup && parts.group !== directoryFilters.parentGroup) return false;
        return true;
    });

    if (!filteredParents.length) {
        listEl.innerHTML = '<div class="card" style="color:#94a3b8;">Список родителей пуст</div>';
        return;
    }

    listEl.innerHTML = filteredParents.map((p, idx) => {
        const fullName = p.full_name || `${p.last_name || ''} ${p.first_name || ''}`.trim() || `Родитель ${idx + 1}`;
        return `
            <div class="item-card">
                <div>
                    <strong>${fullName}</strong>
                    <div class="item-meta">${p.student_name ? `Ученик: ${p.student_name}` : ''}${p.class_name ? ` (${p.class_name})` : ''}</div>
                </div>
                ${p.phone ? `<a href="tel:${p.phone.replace(/[^+\d]/g, '')}" class="item-link">Позвонить</a>` : '<span class="item-meta">Нет тел.</span>'}
            </div>
        `;
    }).join('');
}

/* ========================================
   7. ВКЛАДКА МОЯ НАГРУЗКА
======================================== */

function renderLoadTab() {
    const { classes, homeroomClass, totalHours } = getTeacherAssignments();
    const badge = document.getElementById('totalHoursBadge');
    const listEl = document.getElementById('loadListContainer');

    badge.textContent = `${totalHours + (homeroomClass ? 1 : 0)} ч`;

    const blocks = [];
    if (homeroomClass) {
        blocks.push(`
            <div class="item-card">
                <div>
                    <strong>Классное руководство — ${homeroomClass}</strong>
                    <div class="item-meta">Назначено администрацией</div>
                </div>
                <span class="badge">+1 ч</span>
            </div>
        `);
    }

    classes.forEach(c => {
        const subjLine = c.subjects.map(s => `${s.name} (${s.hours}ч)`).join(', ');
        blocks.push(`
            <div class="item-card">
                <div>
                    <strong>${c.className}</strong>
                    <div class="item-meta">${subjLine}</div>
                </div>
                <span class="badge">${c.hours} ч</span>
            </div>
        `);
    });

    listEl.innerHTML = blocks.length
        ? blocks.join('')
        : '<div class="card" style="color:#94a3b8;">Учебная нагрузка пока не назначена</div>';
}

/* ========================================
   8. АВТОВОССТАНОВЛЕНИЕ СЕССИИ
======================================== */

(async function initSession() {
    const savedName = localStorage.getItem(SESSION_NAME_KEY);
    if (!savedName) return;

    const parts = savedName.trim().split(/\s+/);
    const lastName = parts[0] || '';
    const firstName = parts.slice(1).join(' ') || '';

    await syncServerState();

    const { data } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('first_name', firstName)
        .eq('last_name', lastName)
        .maybeSingle();

    const targetKey = normalizePersonKey(firstName, lastName);
    const dirKey = normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name);
    const fallbackFromServer = (serverStateCache?.extraDb?.staffNotes || []).find(item =>
        item && normalizePersonKey(item.first_name, item.last_name) === targetKey
    ) || (targetKey === dirKey ? { ...LOCKED_DIRECTOR_ACCOUNT } : null);

    const resolvedBase = data || fallbackFromServer;
    if (resolvedBase) {
        currentProfile = hydrateProfileFromServerState(resolvedBase);
        openApp();
    } else {
        localStorage.removeItem(SESSION_NAME_KEY);
    }
})();