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
const SESSION_NAME_KEY = 'school_journal_session_name';
const SAVED_PROFILES_KEY = 'school_journal_saved_profiles';
const PENDING_WRITES_KEY = 'school_journal_pending_writes';

const MONTH_NAMES = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

const GROUP_LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К', 'Л', 'М', 'Н', 'О', 'П'];
const DEFAULT_SUBJECTS = [
    'Математика', 'Алгебра', 'Геометрия', 'Русский язык', 'Литература',
    'Английский язык', 'История', 'География', 'Биология', 'Физика',
    'Химия', 'Информатика', 'Физкультура', 'Технология'
];

const ROLE_TITLES = {
    director: 'Директор',
    deputy: 'Завуч',
    teacher: 'Учитель'
};

const LOCKED_DIRECTOR = {
    id: 'director-ruziev-soibjon',
    last_name: 'Рузиев',
    first_name: 'Соибжон',
    role: 'director',
    phone: '',
    password: 'admin123',
    homeroomClass: '',
    loadSlots: []
};

let currentProfile = null;
let serverStateCache = null;
let currentMonth = new Date().getMonth();
let currentYear = new Date().getFullYear();

let activeDirectorySubtab = 'staff';
let directoryFilters = {
    staffRole: '',
    studentGrade: '',
    studentGroup: '',
    parentGrade: '',
    parentGroup: ''
};

let directorJournalMode = 'all';
let teacherJournalMode = 'subjects';
let allJournalsFilter = { grade: '', group: '', subject: '' };

let writeQueue = Promise.resolve();

/* ========================================
   2. ХЕЛПЕРЫ И НОРМАЛИЗАЦИЯ ДАННЫХ
======================================== */

function showToast(message) {
    const el = document.getElementById('customToast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function normalizePersonKey(firstName, lastName) {
    return `${String(firstName || '').trim().toLowerCase()}|${String(lastName || '').trim().toLowerCase()}`.normalize('NFKC');
}

function normalizeRole(rawRole, firstName = '', lastName = '') {
    const key = normalizePersonKey(firstName, lastName);
    const dirKey = normalizePersonKey(LOCKED_DIRECTOR.first_name, LOCKED_DIRECTOR.last_name);
    const swapKey = normalizePersonKey(LOCKED_DIRECTOR.last_name, LOCKED_DIRECTOR.first_name);
    if (rawRole === 'director' || key === dirKey || key === swapKey) return 'director';
    if (rawRole === 'deputy' || rawRole === 'admin') return 'deputy';
    return 'teacher';
}

function isDirector(profile) {
    return normalizeRole(profile?.role, profile?.first_name, profile?.last_name) === 'director';
}

function isDeputy(profile) {
    return normalizeRole(profile?.role, profile?.first_name, profile?.last_name) === 'deputy';
}

function isAdminOrDeputy(profile) {
    const r = normalizeRole(profile?.role, profile?.first_name, profile?.last_name);
    return r === 'director' || r === 'deputy';
}

function parseClassParts(rawClass) {
    const clean = String(rawClass || '').trim().toUpperCase();
    const m = clean.match(/^(\d{1,2})\s*[-–—]?\s*([А-ЯЁA-Z]?)$/i);
    if (!m) return { grade: '', group: '', norm: '' };
    const grade = m[1] || '';
    const group = (m[2] || '').toUpperCase();
    return { grade, group, norm: group ? `${grade}${group}` : grade };
}

function normalizeFullState(raw) {
    const p = raw && typeof raw === 'object' ? raw : {};
    const cfg = p.schoolConfig && typeof p.schoolConfig === 'object' ? p.schoolConfig : {};
    const extra = p.extraDb && typeof p.extraDb === 'object' ? p.extraDb : {};

    const classes = Array.isArray(cfg.classes)
        ? Array.from(new Set(cfg.classes.map(value => parseClassParts(value).norm).filter(Boolean)))
        : [];

    return {
        schoolConfig: {
            classes,
            lettersByGrade: cfg.lettersByGrade && typeof cfg.lettersByGrade === 'object' ? cfg.lettersByGrade : {},
            subjectsByGrade: cfg.subjectsByGrade && typeof cfg.subjectsByGrade === 'object' ? cfg.subjectsByGrade : {},
            subjectsByClass: cfg.subjectsByClass && typeof cfg.subjectsByClass === 'object' ? cfg.subjectsByClass : {},
            hoursByClassSubject: cfg.hoursByClassSubject && typeof cfg.hoursByClassSubject === 'object' ? cfg.hoursByClassSubject : {}
        },
        extraDb: {
            ...extra,
            staffNotes: Array.isArray(extra.staffNotes) ? extra.staffNotes : []
        },
        students: Array.isArray(p.students) ? p.students : [],
        parents: Array.isArray(p.parents) ? p.parents : [],
        savedProfiles: Array.isArray(p.savedProfiles) ? p.savedProfiles : []
    };
}

/* ========================================
   3. СИНХРОНИЗАЦИЯ С СЕРВЕРОМ (SUPABASE)
======================================== */

async function saveStateNow(nextState) {
    const normalized = normalizeFullState(nextState || serverStateCache || {});
    serverStateCache = normalized;

    const row = {
        id: SERVER_STATE_ROW_ID,
        payload: normalized,
        updated_at: new Date().toISOString()
    };

    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const { data: existing, error: selErr } = await supabaseClient
                .from(SERVER_STORAGE_TABLE)
                .select('id')
                .eq('id', SERVER_STATE_ROW_ID)
                .maybeSingle();

            if (selErr) {
                lastErr = selErr;
                continue;
            }

            const res = existing
                ? await supabaseClient
                    .from(SERVER_STORAGE_TABLE)
                    .update({ payload: normalized, updated_at: row.updated_at })
                    .eq('id', SERVER_STATE_ROW_ID)
                    .select('id')
                : await supabaseClient
                    .from(SERVER_STORAGE_TABLE)
                    .insert(row)
                    .select('id');

            if (res.error) {
                lastErr = res.error;
                continue;
            }

            if (!Array.isArray(res.data) || res.data.length === 0) {
                lastErr = new Error('Сервер не изменил ни одной строки (проверьте RLS в Supabase)');
                continue;
            }

            localStorage.removeItem(PENDING_WRITES_KEY);
            return normalized;
        } catch (err) {
            lastErr = err;
        }
    }

    try {
        localStorage.setItem(PENDING_WRITES_KEY, JSON.stringify({ payload: normalized, ts: Date.now() }));
    } catch {}
    showToast(`Ошибка сохранения: ${lastErr?.message || 'проверьте сеть/Supabase'}`);
    return normalized;
}

function saveStateQueued(nextState) {
    writeQueue = writeQueue.then(() => saveStateNow(nextState));
    return writeQueue;
}

async function syncServerState() {
    try {
        const rawPending = localStorage.getItem(PENDING_WRITES_KEY);
        if (rawPending) {
            const parsedPending = JSON.parse(rawPending);
            if (parsedPending?.payload) {
                await saveStateNow(parsedPending.payload);
            }
        }
    } catch {}

    try {
        const { data, error } = await supabaseClient
            .from(SERVER_STORAGE_TABLE)
            .select('payload')
            .eq('id', SERVER_STATE_ROW_ID)
            .maybeSingle();

        if (!error && data && data.payload && typeof data.payload === 'object') {
            serverStateCache = normalizeFullState(data.payload);
        } else if (!serverStateCache) {
            serverStateCache = normalizeFullState({});
        }
    } catch {
        if (!serverStateCache) serverStateCache = normalizeFullState({});
    }

    // Синхронизируем таблицу profiles, если она существует в Supabase
    try {
        const { data: dbProfiles, error: pErr } = await supabaseClient.from('profiles').select('*');
        if (!pErr && Array.isArray(dbProfiles)) {
            const notes = Array.isArray(serverStateCache.extraDb?.staffNotes) ? [...serverStateCache.extraDb.staffNotes] : [];
            const byKey = new Map();
            notes.forEach(n => {
                const k = normalizePersonKey(n.first_name, n.last_name);
                if (k && k !== '|') byKey.set(k, n);
            });

            dbProfiles.forEach(p => {
                const k = normalizePersonKey(p.first_name, p.last_name);
                if (!k || k === '|') return;
                const prev = byKey.get(k) || {};
                const slots = Array.isArray(prev.loadSlots) && prev.loadSlots.length
                    ? prev.loadSlots
                    : (Array.isArray(p.load_slots) ? p.load_slots : []);
                const hr = prev.homeroomClass || p.homeroom_class || '';
                byKey.set(k, {
                    ...prev,
                    id: prev.id || p.id,
                    first_name: p.first_name,
                    last_name: p.last_name,
                    phone: p.phone || prev.phone || '',
                    password: p.password || prev.password || '',
                    role: normalizeRole(p.role || prev.role, p.first_name, p.last_name),
                    homeroomClass: hr,
                    loadSlots: slots,
                    load: slots.length ? slots.join(', ') : (hr ? `Кл. рук.: ${hr}` : 'Не назначена')
                });
            });

            serverStateCache.extraDb.staffNotes = Array.from(byKey.values());
        }
    } catch {}

    return serverStateCache;
}

/* ========================================
   4. СОТРУДНИКИ, НАГРУЗКА И АВТОРИЗАЦИЯ
======================================== */

function getStaffDirectory() {
    const state = normalizeFullState(serverStateCache || {});
    const notes = Array.isArray(state.extraDb?.staffNotes) ? state.extraDb.staffNotes : [];
    const saved = Array.isArray(state.savedProfiles) ? state.savedProfiles : [];

    const map = new Map();
    const putItem = (item) => {
        if (!item) return;
        const firstName = String(item.first_name || '').trim();
        const lastName = String(item.last_name || '').trim();
        if (!firstName && !lastName) return;
        const key = normalizePersonKey(firstName, lastName);
        if (!key || key === '|') return;

        const prev = map.get(key) || {};
        const role = normalizeRole(item.role || prev.role, firstName, lastName);
        const loadSlots = Array.isArray(item.loadSlots) && item.loadSlots.length
            ? item.loadSlots
            : (Array.isArray(item.load_slots) && item.load_slots.length
                ? item.load_slots
                : (Array.isArray(prev.loadSlots) ? prev.loadSlots : []));
        const homeroomClass = item.homeroomClass || item.homeroom_class || prev.homeroomClass || '';

        map.set(key, {
            ...prev,
            ...item,
            id: item.id || prev.id || `staff-${key}`,
            first_name: role === 'director' ? LOCKED_DIRECTOR.first_name : firstName,
            last_name: role === 'director' ? LOCKED_DIRECTOR.last_name : lastName,
            role,
            phone: item.phone ?? prev.phone ?? '',
            password: item.password ?? prev.password ?? '',
            homeroomClass,
            loadSlots,
            load: loadSlots.length ? loadSlots.join(', ') : (homeroomClass ? `Кл. рук.: ${homeroomClass}` : 'Не назначена')
        });
    };

    notes.forEach(putItem);
    saved.forEach(putItem);

    const dirKey = normalizePersonKey(LOCKED_DIRECTOR.first_name, LOCKED_DIRECTOR.last_name);
    if (!map.has(dirKey)) {
        map.set(dirKey, { ...LOCKED_DIRECTOR });
    }

    return Array.from(map.values());
}

function getAssignmentsForProfile(profile = currentProfile) {
    if (!profile) return { classes: [], homeroomClass: '', totalHours: 0, slots: [] };
    const dir = getStaffDirectory().find(s =>
        (profile.id && s.id === profile.id) ||
        normalizePersonKey(s.first_name, s.last_name) === normalizePersonKey(profile.first_name, profile.last_name)
    );

    const slots = Array.isArray(dir?.loadSlots) && dir.loadSlots.length
        ? dir.loadSlots
        : (Array.isArray(profile.loadSlots) ? profile.loadSlots : (Array.isArray(profile.load_slots) ? profile.load_slots : []));

    const homeroomClass = dir?.homeroomClass || profile.homeroomClass || profile.homeroom_class || '';
    const classMap = new Map();
    let totalHours = 0;

    slots.forEach(slot => {
        const parts = String(slot).split('•').map(x => x.trim());
        const cls = parts[0] || '';
        const subj = parts[1] || '';
        const m = String(slot).match(/•\s*(\d+)\s*ч$/);
        const hrs = m ? Number(m[1]) : 0;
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

    return { classes, homeroomClass, totalHours, slots };
}

document.getElementById('authSurname')?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const box = document.getElementById('profileSuggestions');
    if (!box) return;
    if (!q) {
        box.hidden = true;
        return;
    }
    const staff = getStaffDirectory();
    const matches = staff.filter(p => {
        const full = `${p.last_name} ${p.first_name}`.toLowerCase();
        return full.includes(q);
    });
    if (!matches.length) {
        box.hidden = true;
        return;
    }
    box.innerHTML = matches.map(p => {
        const full = `${p.last_name} ${p.first_name}`.trim();
        return `<button type="button" class="suggestion-item" data-last="${p.last_name}" data-first="${p.first_name}" data-pass="${p.password || ''}">${full} (${ROLE_TITLES[p.role] || 'Учитель'})</button>`;
    }).join('');
    box.hidden = false;

    box.querySelectorAll('.suggestion-item').forEach(btn => {
        btn.onclick = () => {
            document.getElementById('authSurname').value = btn.dataset.last || '';
            document.getElementById('authName').value = btn.dataset.first || '';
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
    const password = document.getElementById('authPassword').value.trim();

    if (!lastName || !firstName || !password) {
        return showToast('Заполните фамилию, имя и пароль');
    }

    btn.disabled = true;
    btn.textContent = 'Вход...';

    try {
        await syncServerState();
        const key = normalizePersonKey(firstName, lastName);
        const swapKey = normalizePersonKey(lastName, firstName);
        const staff = getStaffDirectory();

        let matched = staff.find(p => {
            const pKey = normalizePersonKey(p.first_name, p.last_name);
            const samePerson = pKey === key || pKey === swapKey;
            const passMatch = String(p.password || '').trim() === password;
            return samePerson && passMatch;
        });

        const dirKey = normalizePersonKey(LOCKED_DIRECTOR.first_name, LOCKED_DIRECTOR.last_name);
        if (!matched && (key === dirKey || swapKey === dirKey) && password === LOCKED_DIRECTOR.password) {
            matched = { ...LOCKED_DIRECTOR };
        }

        if (!matched) {
            showToast('Неверные фамилия, имя или пароль');
            return;
        }

        currentProfile = matched;
        localStorage.setItem(SESSION_NAME_KEY, `${matched.last_name} ${matched.first_name}`.trim());

        const state = normalizeFullState(serverStateCache || {});
        const saved = Array.isArray(state.savedProfiles) ? [...state.savedProfiles] : [];
        const idx = saved.findIndex(s => normalizePersonKey(s.first_name, s.last_name) === normalizePersonKey(matched.first_name, matched.last_name));
        const entry = {
            id: matched.id,
            first_name: matched.first_name,
            last_name: matched.last_name,
            role: matched.role,
            phone: matched.phone || '',
            password: matched.password || password,
            homeroomClass: matched.homeroomClass || '',
            loadSlots: matched.loadSlots || []
        };
        if (idx >= 0) saved[idx] = { ...saved[idx], ...entry };
        else saved.push(entry);

        try { localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(saved)); } catch {}
        await saveStateQueued({ ...state, savedProfiles: saved });

        openApp();
    } catch (err) {
        console.error(err);
        showToast(`Ошибка входа: ${err?.message || 'проверьте соединение'}`);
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

document.getElementById('refreshSyncBtn')?.addEventListener('click', async () => {
    await syncServerState();
    const activeView = document.querySelector('.view-section:not([hidden])')?.id;
    if (activeView === 'directoryView') await renderDirectoryTab();
    if (activeView === 'journalsView') await initJournalControls();
    if (activeView === 'otherView') renderOtherTab();
    showToast('Данные обновлены с сервера');
});

/* ========================================
   5. НАВИГАЦИЯ ПО ВКЛАДКАМ
======================================== */

function switchMainView(targetId) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.view === targetId));
    document.querySelectorAll('.view-section').forEach(sec => {
        sec.hidden = sec.id !== targetId;
    });

    if (targetId === 'directoryView') renderDirectoryTab();
if (targetId === 'journalsView') initJournalControls();
if (targetId === 'loadView') renderLoadTab();
if (targetId === 'otherView') renderOtherTab();
}

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchMainView(btn.dataset.view));
});

document.querySelectorAll('.subtab-btn[data-dir]').forEach(btn => {
    btn.addEventListener('click', () => {
        activeDirectorySubtab = btn.dataset.dir;
        document.querySelectorAll('.subtab-btn[data-dir]').forEach(b => b.classList.toggle('active', b === btn));
        renderDirectoryTab();
    });
});

function openApp() {
    document.getElementById('authScreen').hidden = true;
    document.getElementById('appShell').hidden = false;

    const fullName = `${currentProfile.last_name || ''} ${currentProfile.first_name || ''}`.trim();
    document.getElementById('teacherNameDisplay').textContent = fullName || 'Сотрудник';

    const { homeroomClass } = getAssignmentsForProfile(currentProfile);
    const roleTitle = ROLE_TITLES[currentProfile.role] || 'Учитель';
    document.getElementById('teacherSubDisplay').textContent = homeroomClass
        ? `${roleTitle} • Кл. рук.: ${homeroomClass}`
        : roleTitle;

    const dirBtn = document.getElementById('directoryTabBtn');
    const subtabs = document.getElementById('adminDirectorySubtabs');
    if (isAdminOrDeputy(currentProfile)) {
        dirBtn.textContent = 'Списки';
        subtabs.hidden = false;
    } else {
        dirBtn.textContent = 'Мой класс';
        subtabs.hidden = true;
    }

    switchMainView('directoryView');
}

/* ========================================
   6. ВЫБОР НАГРУЗКИ И ПРЕДМЕТОВ КЛАССОВ
======================================== */

function getSubjectsForClass(className) {
    const state = normalizeFullState(serverStateCache || {});
    const cfg = state.schoolConfig;
    const parts = parseClassParts(className);
    const norm = parts.norm || String(className || '').trim().toUpperCase();

    const rawList = Array.isArray(cfg.subjectsByClass[norm])
        ? cfg.subjectsByClass[norm]
        : (Array.isArray(cfg.subjectsByGrade[parts.grade]) ? cfg.subjectsByGrade[parts.grade] : []);

    return rawList.map(item => {
        const name = typeof item === 'string' ? item : (item?.name || '');
        const hoursFromCfg = Number(cfg.hoursByClassSubject[`${norm}|${name}`]);
        const hoursFromItem = typeof item === 'object' && item !== null ? Number(item.hours) : NaN;
        const hours = Number.isFinite(hoursFromCfg) && hoursFromCfg > 0
            ? hoursFromCfg
            : (Number.isFinite(hoursFromItem) && hoursFromItem > 0 ? hoursFromItem : 2);
        return { name, hours };
    }).filter(subject => subject.name);
}

function openLoadPickerModal(initialData, onConfirm, editingPersonKey = '') {
    document.querySelectorAll('.modal-sheet-overlay').forEach(el => el.remove());

    const initSlots = Array.isArray(initialData?.slots) ? [...initialData.slots] : [];
    const initHr = initialData?.homeroomClass || '';

    let selectedSlots = [...initSlots];
    let homeroomEnabled = Boolean(initHr);
    let homeroomClass = initHr;
    let selectedGrades = new Set();
    let selectedCombos = new Set();

    // Собираем занятые часы и классное руководство других сотрудников
    const occupiedHours = new Map();
    const occupiedHomeroom = new Set();

    getStaffDirectory().forEach(st => {
        const stKey = normalizePersonKey(st.first_name, st.last_name);
        if (editingPersonKey && editingPersonKey !== '|' && stKey === editingPersonKey) return;

        const hrParts = parseClassParts(st.homeroomClass);
        if (hrParts.norm) occupiedHomeroom.add(hrParts.norm);

        (st.loadSlots || []).forEach(sl => {
            const m = String(sl).match(/^([^\s•]+)\s*•\s*(.+?)\s*•\s*(\d+)\s*ч$/);
            if (!m) return;
            const cNorm = parseClassParts(m[1]).norm || m[1].trim().toUpperCase();
            const subj = m[2].trim();
            const hrs = Number(m[3]) || 0;
            const k = `${cNorm}|${subj}`;
            occupiedHours.set(k, (occupiedHours.get(k) || 0) + hrs);
        });
    });

    selectedSlots.forEach(sl => {
        const m = String(sl).match(/^([^\s•]+)\s*•/);
        if (m) {
            const p = parseClassParts(m[1]);
            if (p.grade) selectedGrades.add(p.grade);
            if (p.norm) selectedCombos.add(p.norm);
        }
    });

    const overlay = document.createElement('div');
    overlay.className = 'modal-sheet-overlay';

    const buildCombosHtml = () => {
        const grades = Array.from(selectedGrades).sort((a, b) => Number(a) - Number(b));
        if (!grades.length) {
            return '<span class="item-meta">Сначала выберите параллель (1–11)</span>';
        }
        return grades.flatMap(g => GROUP_LETTERS.map(l => {
            const combo = `${g}${l}`;
            const checked = selectedCombos.has(combo);
            return `
                <label class="slot-chip" style="cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                    <input type="checkbox" class="picker-combo-chk" value="${combo}" ${checked ? 'checked' : ''}>
                    <span>${combo}</span>
                </label>
            `;
        })).join('');
    };

    const buildHrOptionsHtml = () => {
        const curNorm = parseClassParts(homeroomClass).norm;
        const list = [];
        for (let g = 1; g <= 11; g++) {
            for (const l of GROUP_LETTERS) {
                const c = `${g}${l}`;
                if (!occupiedHomeroom.has(c) || c === curNorm) list.push(c);
            }
        }
        return `<option value="">Выберите класс</option>` + list.map(c =>
            `<option value="${c}" ${c === curNorm ? 'selected' : ''}>${c}</option>`
        ).join('');
    };

    overlay.innerHTML = `
        <div class="modal-sheet-card">
            <div class="modal-title">Нагрузка и классное руководство</div>

            <div class="field">
                <label>1. Параллели (1–11)</label>
                <div class="selected-slots-box">
                    ${Array.from({ length: 11 }, (_, i) => {
                        const g = String(i + 1);
                        return `
                            <label class="slot-chip" style="cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                                <input type="checkbox" class="picker-grade-chk" value="${g}" ${selectedGrades.has(g) ? 'checked' : ''}>
                                <span>${g}</span>
                            </label>
                        `;
                    }).join('')}
                </div>
            </div>

            <div class="field">
                <label>2. Классы (А–П)</label>
                <div id="pickerCombosBox" class="selected-slots-box">${buildCombosHtml()}</div>
            </div>

            <div class="field">
                <label>3. Предметы и часы в неделю</label>
                <div id="pickerSubjectsBox" class="cards-list" style="max-height:190px; overflow-y:auto;"></div>
            </div>

            <div class="field">
                <label>4. Классное руководство</label>
                <div class="load-option-card" style="flex-direction:column; align-items:stretch; gap:8px;">
                    <label style="display:flex; align-items:center; gap:8px; margin:0; cursor:pointer;">
                        <input type="checkbox" id="pickerHrChk" ${homeroomEnabled ? 'checked' : ''} style="width:20px; height:20px;">
                        <span><strong>Назначить классное руководство</strong></span>
                    </label>
                    <select id="pickerHrSelect" ${homeroomEnabled ? '' : 'disabled'}>
                        ${buildHrOptionsHtml()}
                    </select>
                </div>
            </div>

            <div class="field">
                <label>Выбранная нагрузка</label>
                <div id="pickerChipsBox" class="selected-slots-box"></div>
            </div>

            <button type="button" id="confirmLoadBtn" class="btn btn-primary btn-full">Применить</button>
            <button type="button" id="cancelLoadBtn" class="btn btn-ghost btn-full">Отмена</button>
        </div>
    `;

    document.body.appendChild(overlay);

    const combosBox = overlay.querySelector('#pickerCombosBox');
    const subjBox = overlay.querySelector('#pickerSubjectsBox');
    const chipsBox = overlay.querySelector('#pickerChipsBox');
    const hrChk = overlay.querySelector('#pickerHrChk');
    const hrSel = overlay.querySelector('#pickerHrSelect');

    const renderChips = () => {
        const items = [...selectedSlots];
        if (homeroomEnabled && hrSel.value) {
            items.push(`Кл. рук.: ${hrSel.value} • 1 ч`);
        }
        chipsBox.innerHTML = items.length
            ? items.map(x => `<span class="slot-chip">${x}</span>`).join('')
            : '<span class="item-meta">Нагрузка не выбрана</span>';
    };

    const renderSubjects = () => {
        const activeCombos = Array.from(selectedCombos).filter(c => selectedGrades.has(parseClassParts(c).grade));
        if (!activeCombos.length) {
            subjBox.innerHTML = '<div class="card item-meta">Выберите параллель и класс, чтобы отметить предметы</div>';
            return;
        }

        const existingMap = new Map();
        selectedSlots.forEach(sl => {
            const m = String(sl).match(/^([^\s•]+)\s*•\s*(.+?)\s*•\s*(\d+)\s*ч$/);
            if (m) existingMap.set(`${parseClassParts(m[1]).norm}|${m[2].trim()}`, Number(m[3]) || 1);
        });

        const rows = [];
        activeCombos.forEach(clsNorm => {
            const subjects = getSubjectsForClass(clsNorm);
            subjects.forEach(s => {
                const key = `${clsNorm}|${s.name}`;
                const used = occupiedHours.get(key) || 0;
                const checked = existingMap.has(key);
                const hrsVal = existingMap.get(key) || s.hours || 2;
                rows.push(`
                    <div class="load-option-card">
                        <label style="display:flex; align-items:center; gap:8px; margin:0; cursor:pointer; flex:1;">
                            <input type="checkbox" class="picker-subj-chk" data-cls="${clsNorm}" data-subj="${s.name}" ${checked ? 'checked' : ''} style="width:20px; height:20px;">
                            <span><strong>${clsNorm}</strong> • ${s.name}${used ? ` <span class="item-meta">(занято ${used}ч)</span>` : ''}</span>
                        </label>
                        <input type="number" min="1" max="36" class="picker-subj-hrs" data-cls="${clsNorm}" data-subj="${s.name}" value="${hrsVal}">
                        <span class="item-meta">ч</span>
                    </div>
                `);
            });
        });

        subjBox.innerHTML = rows.join('');

        const syncSlotsFromUi = () => {
            const activeSet = new Set(activeCombos);
            const keep = selectedSlots.filter(sl => {
                const m = String(sl).match(/^([^\s•]+)\s*•/);
                if (!m) return true;
                return !activeSet.has(parseClassParts(m[1]).norm);
            });
            const added = [];
            subjBox.querySelectorAll('.picker-subj-chk:checked').forEach(chk => {
                const clsNorm = chk.dataset.cls;
                const subjName = chk.dataset.subj;
                const hrsInp = subjBox.querySelector(`.picker-subj-hrs[data-cls="${clsNorm}"][data-subj="${subjName}"]`);
                const hrs = Math.max(1, Math.min(36, Number(hrsInp?.value) || 1));
                added.push(`${clsNorm} • ${subjName} • ${hrs} ч`);
            });
            selectedSlots = [...keep, ...added];
            renderChips();
        };

        subjBox.querySelectorAll('.picker-subj-chk, .picker-subj-hrs').forEach(el => {
            el.addEventListener('change', syncSlotsFromUi);
        });
    };

    const bindComboListeners = () => {
        combosBox.querySelectorAll('.picker-combo-chk').forEach(chk => {
            chk.addEventListener('change', () => {
                if (chk.checked) selectedCombos.add(chk.value);
                else selectedCombos.delete(chk.value);
                renderSubjects();
            });
        });
    };

    overlay.querySelectorAll('.picker-grade-chk').forEach(chk => {
        chk.addEventListener('change', () => {
            if (chk.checked) selectedGrades.add(chk.value);
            else {
                selectedGrades.delete(chk.value);
                Array.from(selectedCombos).forEach(c => {
                    if (parseClassParts(c).grade === chk.value) selectedCombos.delete(c);
                });
            }
            combosBox.innerHTML = buildCombosHtml();
            bindComboListeners();
            renderSubjects();
        });
    });

    bindComboListeners();

    hrChk.addEventListener('change', () => {
        homeroomEnabled = hrChk.checked;
        hrSel.disabled = !homeroomEnabled;
        if (!homeroomEnabled) hrSel.value = '';
        renderChips();
    });

    hrSel.addEventListener('change', renderChips);

    renderChips();
    renderSubjects();

    overlay.querySelector('#confirmLoadBtn').onclick = () => {
        onConfirm({
            slots: selectedSlots,
            homeroomClass: homeroomEnabled ? hrSel.value : ''
        });
        overlay.remove();
    };
    overlay.querySelector('#cancelLoadBtn').onclick = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}

/* ========================================
   7. ДОБАВЛЕНИЕ / РЕДАКТИРОВАНИЕ ПРОФИЛЕЙ
======================================== */

function openAddProfileSheet(category, existingStaff = null) {
    document.querySelectorAll('.modal-sheet-overlay').forEach(el => el.remove());

    const isEdit = category === 'staff' && Boolean(existingStaff);
    let slots = isEdit && Array.isArray(existingStaff.loadSlots) ? [...existingStaff.loadSlots] : [];
    let hrClass = isEdit ? (existingStaff.homeroomClass || '') : '';

    const titleMap = {
        staff: isEdit ? 'Редактировать сотрудника' : 'Добавить сотрудника',
        students: 'Добавить учащегося',
        parents: 'Добавить родителя'
    };

    const extraFieldsHtml = category === 'staff'
        ? `
            <div class="field">
                <label for="newStaffRole">Должность</label>
                <select id="newStaffRole" ${isEdit && isDirector(existingStaff) ? 'disabled' : ''}>
                    <option value="teacher" ${existingStaff?.role === 'teacher' ? 'selected' : ''}>Учитель</option>
                    <option value="deputy" ${existingStaff?.role === 'deputy' ? 'selected' : ''}>Завуч</option>
                    ${isEdit && isDirector(existingStaff) ? '<option value="director" selected>Директор</option>' : ''}
                </select>
            </div>
            <div class="field">
                <label>Нагрузка и классное руководство</label>
                <button type="button" id="openLoadPickerBtn" class="btn btn-ghost btn-full" style="justify-content:space-between;">
                    <span id="staffLoadBtnLabel">Настроить предметы, часы и кл. рук.</span>
                    <span>→</span>
                </button>
                <div id="staffLoadChips" class="selected-slots-box"></div>
            </div>
            <div class="field">
                <label for="newStaffPassword">Пароль</label>
                <input type="text" id="newStaffPassword" placeholder="Пароль для входа" value="${existingStaff?.password || '123456'}">
            </div>
        `
        : category === 'students'
            ? `
                <div class="field">
    <label for="newStudentClass">Класс</label>
    <select id="newStudentClass" required>
        <option value="">Выберите класс</option>
        ${getAllSchoolClasses().map(className => `<option value="${className}">${className}</option>`).join('')}
    </select>
</div>
                <div class="field">
                    <label for="newStudentBirth">Дата рождения</label>
                    <input type="text" id="newStudentBirth" placeholder="2012-05-14">
                </div>
            `
            : `
                <div class="field">
                    <label for="newParentStudent">ФИО учащегося</label>
                    <input type="text" id="newParentStudent" placeholder="Фамилия Имя ученика">
                </div>
                <div class="field">
    <label for="newParentClass">Класс учащегося</label>
    <select id="newParentClass">
        <option value="">Выберите класс</option>
        ${getAllSchoolClasses().map(className => `<option value="${className}">${className}</option>`).join('')}
    </select>
</div>
            `;

    const overlay = document.createElement('div');
    overlay.className = 'modal-sheet-overlay';
    overlay.innerHTML = `
        <div class="modal-sheet-card">
            <div class="modal-title">${titleMap[category] || 'Добавление'}</div>
            <form id="profileForm" class="stack-form">
                <div class="field">
                    <label for="newLastName">Фамилия</label>
                    <input type="text" id="newLastName" value="${existingStaff?.last_name || ''}" required>
                </div>
                <div class="field">
                    <label for="newFirstName">Имя</label>
                    <input type="text" id="newFirstName" value="${existingStaff?.first_name || ''}" required>
                </div>
                <div class="field">
                    <label for="newPhone">Телефон</label>
                    <input type="tel" id="newPhone" placeholder="+992..." value="${existingStaff?.phone || ''}">
                </div>
                ${extraFieldsHtml}
                <button type="submit" id="submitProfileBtn" class="btn btn-primary btn-full">Сохранить на сервере</button>
                <button type="button" id="cancelProfileBtn" class="btn btn-ghost btn-full">Отмена</button>
            </form>
        </div>
    `;

    document.body.appendChild(overlay);

    if (category === 'staff') {
        const chipsEl = overlay.querySelector('#staffLoadChips');
        const labelEl = overlay.querySelector('#staffLoadBtnLabel');

        const refreshPreview = () => {
            const items = [...slots];
            if (hrClass) items.push(`Кл. рук.: ${hrClass}`);
            labelEl.textContent = items.length ? `Выбрано: ${items.length}` : 'Настроить предметы, часы и кл. рук.';
            chipsEl.innerHTML = items.map(x => `<span class="slot-chip">${x}</span>`).join('');
        };

        overlay.querySelector('#openLoadPickerBtn').addEventListener('click', () => {
            const editKey = normalizePersonKey(
                overlay.querySelector('#newFirstName')?.value || '',
                overlay.querySelector('#newLastName')?.value || ''
            );
            openLoadPickerModal({ slots, homeroomClass: hrClass }, (res) => {
                slots = Array.isArray(res?.slots) ? res.slots : [];
                hrClass = res?.homeroomClass || '';
                refreshPreview();
            }, editKey);
        });

        refreshPreview();
    }

    overlay.querySelector('#cancelProfileBtn').onclick = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

    overlay.querySelector('#profileForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = overlay.querySelector('#submitProfileBtn');
        const lastName = overlay.querySelector('#newLastName').value.trim();
        const firstName = overlay.querySelector('#newFirstName').value.trim();
        const phone = overlay.querySelector('#newPhone').value.trim();

        if (!lastName || !firstName) return showToast('Укажите фамилию и имя');

        btn.disabled = true;
        btn.textContent = 'Сохранение...';

        try {
            await syncServerState();
            const state = normalizeFullState(serverStateCache || {});

            if (category === 'staff') {
                const rawRole = isEdit && isDirector(existingStaff)
                    ? 'director'
                    : (overlay.querySelector('#newStaffRole')?.value || 'teacher');
                const role = normalizeRole(rawRole, firstName, lastName);
                const password = overlay.querySelector('#newStaffPassword')?.value.trim() || '123456';

                const staffItem = {
                    id: existingStaff?.id || `staff-${Date.now()}`,
                    first_name: firstName,
                    last_name: lastName,
                    phone,
                    role,
                    password,
                    homeroomClass: hrClass,
                    loadSlots: slots,
                    load: slots.length ? slots.join(', ') : (hrClass ? `Кл. рук.: ${hrClass}` : 'Не назначена')
                };

                const notes = [...(state.extraDb.staffNotes || [])];
                const newKey = normalizePersonKey(firstName, lastName);
                const oldKey = existingStaff ? normalizePersonKey(existingStaff.first_name, existingStaff.last_name) : '';

                const idx = notes.findIndex(n =>
                    (existingStaff?.id && n.id === existingStaff.id) ||
                    normalizePersonKey(n.first_name, n.last_name) === newKey ||
                    (oldKey && oldKey !== '|' && normalizePersonKey(n.first_name, n.last_name) === oldKey)
                );

                if (idx >= 0) notes[idx] = { ...notes[idx], ...staffItem };
                else notes.push(staffItem);

                const saved = [...(state.savedProfiles || [])];
                const sIdx = saved.findIndex(s =>
                    (existingStaff?.id && s.id === existingStaff.id) ||
                    normalizePersonKey(s.first_name, s.last_name) === newKey ||
                    (oldKey && oldKey !== '|' && normalizePersonKey(s.first_name, s.last_name) === oldKey)
                );
                const savedItem = {
                    id: staffItem.id,
                    first_name: firstName,
                    last_name: lastName,
                    phone,
                    role,
                    password,
                    homeroomClass: hrClass,
                    loadSlots: slots
                };
                if (sIdx >= 0) saved[sIdx] = { ...saved[sIdx], ...savedItem };
                else saved.push(savedItem);

                await saveStateQueued({
                    ...state,
                    savedProfiles: saved,
                    extraDb: { ...state.extraDb, staffNotes: notes }
                });

                try {
                    await supabaseClient.from('profiles').upsert({
                        id: staffItem.id,
                        first_name: firstName,
                        last_name: lastName,
                        phone,
                        role,
                        password,
                        load_slots: slots
                    });
                } catch {}

                // Если редактируем текущего пользователя — обновим его сессию
                if (currentProfile && normalizePersonKey(currentProfile.first_name, currentProfile.last_name) === newKey) {
                    currentProfile = staffItem;
                    openApp();
                }

                showToast('Сотрудник и нагрузка сохранены на сервере');
            } else if (category === 'students') {
                const className = overlay.querySelector('#newStudentClass')?.value.trim() || '';
                const birthdate = overlay.querySelector('#newStudentBirth')?.value.trim() || '';
                if (!className) {
                    btn.disabled = false;
                    btn.textContent = 'Сохранить на сервере';
                    return showToast('Укажите класс');
                }
                const normCls = parseClassParts(className).norm || className;
                const stuObj = {
                    id: `stu-${Date.now()}`,
                    first_name: firstName,
                    last_name: lastName,
                    class_name: normCls,
                    birthdate,
                    phone
                };

                const { error } = await supabaseClient.from('students').insert(stuObj);
                const nextStudents = [...(state.students || [])];
                if (error) nextStudents.push(stuObj);
                await saveStateQueued({ ...state, students: nextStudents });
                showToast('Учащийся сохранён');
            } else if (category === 'parents') {
                const studentName = overlay.querySelector('#newParentStudent')?.value.trim() || '';
                const className = overlay.querySelector('#newParentClass')?.value.trim() || '';
                const normCls = parseClassParts(className).norm || className;
                const parObj = {
                    id: `par-${Date.now()}`,
                    first_name: firstName,
                    last_name: lastName,
                    full_name: `${lastName} ${firstName}`.trim(),
                    phone,
                    student_name: studentName,
                    class_name: normCls
                };
                const nextParents = [...(state.parents || []), parObj];
                await saveStateQueued({ ...state, parents: nextParents });
                showToast('Родитель сохранён');
            }

            overlay.remove();
            if (activeDirectorySubtab !== category && isAdminOrDeputy(currentProfile)) {
                activeDirectorySubtab = category;
                document.querySelectorAll('.subtab-btn[data-dir]').forEach(b =>
                    b.classList.toggle('active', b.dataset.dir === category)
                );
            }
            await renderDirectoryTab();
        } catch (err) {
            console.error(err);
            showToast('Ошибка сохранения');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Сохранить на сервере';
        }
    });
}

/* ========================================
   8. СПРАВОЧНИКИ И WHATSAPP ДЛЯ КЛАССНОГО РУКОВОДИТЕЛЯ
======================================== */

function buildParentGradeMessage(student, dayRecords) {
    const childName = `${student.last_name || ''} ${student.first_name || ''}`.trim() || 'ученик';
    const valid = (dayRecords || []).filter(r => r && r.subject && r.value !== undefined && r.value !== null && String(r.value).trim() !== '');
    if (!valid.length) {
        return `Здравствуйте! Сегодня (${childName}) оценки за день не выставлены.`;
    }
    const summary = valid.map(r => `${String(r.subject).trim()} ${String(r.value).trim()}`).join('  ');
    const lowLines = [];
    valid.forEach(r => {
        const num = Number(String(r.value).trim());
        if (!Number.isNaN(num) && num < 4) {
            lowLines.push(`Уважаемый, родитель. У вашего ребенка ${num} по ${String(r.subject).trim().toLowerCase()}. Пожалуйста, работайте с ним чаще`);
        }
    });
    const base = `Здравствуйте! Сегодня ваш ребенок получил оценки следующим предметам: ${summary}.`;
    return lowLines.length ? `${base}\n\n${lowLines.join('\n')}` : base;
}

function findParentPhonesForStudent(student) {
    const state = normalizeFullState(serverStateCache || {});
    const parents = Array.isArray(state.parents) ? state.parents : [];
    const stuFull = `${student.last_name || ''} ${student.first_name || ''}`.trim().toLowerCase();
    const stuSwap = `${student.first_name || ''} ${student.last_name || ''}`.trim().toLowerCase();
    const stuPhoneDigits = String(student.phone || '').replace(/\D/g, '');
    const stuCls = parseClassParts(student.class_name).norm;

    const found = [];
    const seen = new Set();

    parents.forEach(p => {
        const pStu = String(p.student_name || '').trim().toLowerCase();
        const pCls = parseClassParts(p.class_name).norm;
        const nameMatch = pStu && (pStu === stuFull || pStu === stuSwap || pStu.includes(stuFull));
        const classMatch = !pCls || !stuCls || pCls === stuCls;
        if (nameMatch && classMatch && p.phone) {
            const digits = String(p.phone).replace(/\D/g, '');
            if (digits && digits !== stuPhoneDigits && !seen.has(digits)) {
                seen.add(digits);
                found.push({
                    parentName: p.full_name || `${p.last_name || ''} ${p.first_name || ''}`.trim() || 'Родитель',
                    phone: p.phone
                });
            }
        }
    });

    return found;
}

async function openClassWhatsAppSender(className) {
    if (!className) return showToast('Классное руководство не назначено');

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const [{ data: students }, { data: dayJournal }] = await Promise.all([
        supabaseClient.from('students').select('*').order('last_name'),
        supabaseClient.from('journal').select('*').eq('date', todayStr)
    ]);

    const normTarget = parseClassParts(className).norm;
    const classStudents = (students || []).filter(s => parseClassParts(s.class_name).norm === normTarget);

    if (!classStudents.length) {
        return showToast(`В классе ${className} нет учеников`);
    }

    const items = [];
    classStudents.forEach(stu => {
        const recs = (dayJournal || []).filter(r =>
            String(r.student_id) === String(stu.id) &&
            parseClassParts(r.class_name).norm === normTarget
        );
        if (!recs.length) return;

        const parents = findParentPhonesForStudent(stu);
        if (!parents.length) return;

        const text = buildParentGradeMessage(stu, recs);
        parents.forEach(par => {
            const digits = String(par.phone).replace(/\D/g, '');
            items.push({
                stuName: `${stu.last_name} ${stu.first_name}`.trim(),
                parName: par.parentName,
                phone: par.phone,
                text,
                url: `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
            });
        });
    });

    if (!items.length) {
        return showToast('Нет оценок за сегодня или не привязаны телефоны родителей из списка');
    }

    document.querySelectorAll('.modal-sheet-overlay').forEach(el => el.remove());
    const overlay = document.createElement('div');
    overlay.className = 'modal-sheet-overlay';
    overlay.innerHTML = `
        <div class="modal-sheet-card">
            <div class="modal-title">WhatsApp родителям • ${className} (${todayStr})</div>
            <div class="cards-list">
                ${items.map(it => `
                    <div class="item-card column">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                            <div>
                                <strong>${it.stuName}</strong>
                                <div class="item-meta">${it.parName} • ${it.phone}</div>
                            </div>
                            <a href="${it.url}" target="_blank" rel="noopener noreferrer" class="btn btn-wa btn-sm">WhatsApp</a>
                        </div>
                        <div class="item-meta" style="white-space:pre-line; color:#cbd5e1;">${it.text}</div>
                    </div>
                `).join('')}
            </div>
            <button type="button" id="closeWaModalBtn" class="btn btn-ghost btn-full">Закрыть</button>
        </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#closeWaModalBtn').onclick = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}

function renderDirectoryFilters() {
    const bar = document.getElementById('directoryFiltersBar');
    if (!bar) return;

    if (!isAdminOrDeputy(currentProfile)) {
        bar.hidden = true;
        return;
    }

    bar.hidden = false;
    if (activeDirectorySubtab === 'staff') {
        bar.className = 'filter-bar single-col';
        bar.innerHTML = `
            <select id="filterStaffRole">
                <option value="">Все должности</option>
                <option value="director" ${directoryFilters.staffRole === 'director' ? 'selected' : ''}>Директор</option>
                <option value="deputy" ${directoryFilters.staffRole === 'deputy' ? 'selected' : ''}>Завуч</option>
                <option value="teacher" ${directoryFilters.staffRole === 'teacher' ? 'selected' : ''}>Учитель</option>
            </select>
        `;
        bar.querySelector('#filterStaffRole').onchange = (e) => {
            directoryFilters.staffRole = e.target.value;
            renderDirectoryTab();
        };
        return;
    }

    const isStu = activeDirectorySubtab === 'students';
    const gVal = isStu ? directoryFilters.studentGrade : directoryFilters.parentGrade;
    const grVal = isStu ? directoryFilters.studentGroup : directoryFilters.parentGroup;

    bar.className = 'filter-bar';
    bar.innerHTML = `
        <select id="filterGrade">
            <option value="">Все классы</option>
            ${Array.from({ length: 11 }, (_, i) => `<option value="${i + 1}" ${gVal === String(i + 1) ? 'selected' : ''}>${i + 1} класс</option>`).join('')}
        </select>
        <select id="filterGroup">
            <option value="">Все группы</option>
            ${GROUP_LETTERS.map(l => `<option value="${l}" ${grVal === l ? 'selected' : ''}>Группа ${l}</option>`).join('')}
        </select>
    `;

    bar.querySelector('#filterGrade').onchange = (e) => {
        if (isStu) directoryFilters.studentGrade = e.target.value;
        else directoryFilters.parentGrade = e.target.value;
        renderDirectoryTab();
    };
    bar.querySelector('#filterGroup').onchange = (e) => {
        if (isStu) directoryFilters.studentGroup = e.target.value;
        else directoryFilters.parentGroup = e.target.value;
        renderDirectoryTab();
    };
}

async function renderDirectoryTab() {
    const titleEl = document.getElementById('directorySectionTitle');
    const listEl = document.getElementById('directoryListContainer');
    const addBtn = document.getElementById('addDirectoryProfileBtn');
    const waBtn = document.getElementById('sendWhatsAppBtn');

    renderDirectoryFilters();

    const { homeroomClass, classes } = getAssignmentsForProfile(currentProfile);
    const canManage = isAdminOrDeputy(currentProfile);

    addBtn.hidden = !canManage;
    addBtn.onclick = () => openAddProfileSheet(activeDirectorySubtab);

    // Кнопка WhatsApp видна учителю с классным руководством (и директору, если выбрал свой класс)
    waBtn.hidden = !homeroomClass;
    waBtn.onclick = () => openClassWhatsAppSender(homeroomClass);

    listEl.innerHTML = '<div class="card item-meta">Загрузка...</div>';

    if (!canManage) {
        titleEl.textContent = homeroomClass ? `Мой класс (${homeroomClass})` : 'Мой класс';
        const targetClass = homeroomClass || classes[0]?.className || '';
        const { data: allStudents } = await supabaseClient.from('students').select('*').order('last_name');
        const normTarget = parseClassParts(targetClass).norm;
        const classStudents = (allStudents || []).filter(s => parseClassParts(s.class_name).norm === normTarget);

        if (!classStudents.length) {
            listEl.innerHTML = `<div class="card item-meta">${targetClass ? `В классе ${targetClass} пока нет учеников` : 'Класс не назначен'}</div>`;
            return;
        }

        listEl.innerHTML = classStudents.map((s, idx) => `
            <div class="item-card">
                <div>
                    <strong>${idx + 1}. ${s.last_name} ${s.first_name}</strong>
                    <div class="item-meta">Класс: ${s.class_name}${s.birthdate ? ` • Рожд.: ${s.birthdate}` : ''}</div>
                </div>
                ${s.phone ? `<a href="tel:${s.phone.replace(/[^+\d]/g, '')}" class="btn btn-ghost btn-sm">Тел.</a>` : '<span class="item-meta">Нет тел.</span>'}
            </div>
        `).join('');
        return;
    }

    if (activeDirectorySubtab === 'staff') {
        titleEl.textContent = 'Сотрудники';
        const list = getStaffDirectory().filter(s => !directoryFilters.staffRole || s.role === directoryFilters.staffRole);

        if (!list.length) {
            listEl.innerHTML = '<div class="card item-meta">Сотрудников не найдено</div>';
            return;
        }

        listEl.innerHTML = list.map((st, idx) => {
            const slotsStr = Array.isArray(st.loadSlots) && st.loadSlots.length ? st.loadSlots.join(', ') : '';
            const hrStr = st.homeroomClass ? `Кл. рук.: ${st.homeroomClass}` : '';
            const extraInfo = [st.phone, hrStr, slotsStr].filter(Boolean).join(' • ');
            return `
                <div class="item-card column">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                        <div>
                            <strong>${st.last_name} ${st.first_name}</strong>
                            <div class="item-meta">${ROLE_TITLES[st.role] || 'Учитель'}${extraInfo ? ` • ${extraInfo}` : ''}</div>
                        </div>
                        <span class="badge">${ROLE_TITLES[st.role] || 'Учитель'}</span>
                    </div>
                    <div class="card-actions">
                        <button type="button" class="btn btn-primary btn-sm edit-staff-btn" data-idx="${idx}">Изменить</button>
                        ${!isDirector(st) ? `<button type="button" class="btn btn-danger-ghost btn-sm del-staff-btn" data-idx="${idx}">Удалить</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('.edit-staff-btn').forEach(btn => {
            btn.onclick = () => {
                const target = list[Number(btn.dataset.idx)];
                if (target) openAddProfileSheet('staff', target);
            };
        });

        listEl.querySelectorAll('.del-staff-btn').forEach(btn => {
            btn.onclick = async () => {
                const target = list[Number(btn.dataset.idx)];
                if (!target || isDirector(target)) return;
                const tKey = normalizePersonKey(target.first_name, target.last_name);
                await syncServerState();
                const state = normalizeFullState(serverStateCache || {});
                const nextNotes = (state.extraDb.staffNotes || []).filter(x => normalizePersonKey(x.first_name, x.last_name) !== tKey);
                const nextSaved = (state.savedProfiles || []).filter(x => normalizePersonKey(x.first_name, x.last_name) !== tKey);
                await saveStateQueued({
                    ...state,
                    savedProfiles: nextSaved,
                    extraDb: { ...state.extraDb, staffNotes: nextNotes }
                });
                try {
                    await supabaseClient.from('profiles').delete().eq('first_name', target.first_name).eq('last_name', target.last_name);
                } catch {}
                showToast('Сотрудник удалён');
                await renderDirectoryTab();
            };
        });
        return;
    }

    if (activeDirectorySubtab === 'students') {
        titleEl.textContent = 'Учащиеся';
        const state = normalizeFullState(serverStateCache || {});
        const { data: dbStu } = await supabaseClient.from('students').select('*').order('class_name').order('last_name');
        const allStu = [...(dbStu || []), ...(state.students || [])].filter(s => {
            const p = parseClassParts(s.class_name);
            if (directoryFilters.studentGrade && p.grade !== directoryFilters.studentGrade) return false;
            if (directoryFilters.studentGroup && p.group !== directoryFilters.studentGroup) return false;
            return true;
        });

        if (!allStu.length) {
            listEl.innerHTML = '<div class="card item-meta">Список учащихся пуст</div>';
            return;
        }

        listEl.innerHTML = allStu.map(s => `
            <div class="item-card">
                <div>
                    <strong>${s.last_name} ${s.first_name}</strong>
                    <div class="item-meta">Класс: ${s.class_name}${s.birthdate ? ` • Рожд.: ${s.birthdate}` : ''}</div>
                </div>
                ${s.phone ? `<a href="tel:${s.phone.replace(/[^+\d]/g, '')}" class="btn btn-ghost btn-sm">Тел.</a>` : '<span class="item-meta">Нет тел.</span>'}
            </div>
        `).join('');
        return;
    }

    titleEl.textContent = 'Родители';
    const state = normalizeFullState(serverStateCache || {});
    const allPar = (state.parents || []).filter(p => {
        const parts = parseClassParts(p.class_name);
        if (directoryFilters.parentGrade && parts.grade !== directoryFilters.parentGrade) return false;
        if (directoryFilters.parentGroup && parts.group !== directoryFilters.parentGroup) return false;
        return true;
    });

    if (!allPar.length) {
        listEl.innerHTML = '<div class="card item-meta">Список родителей пуст</div>';
        return;
    }

    listEl.innerHTML = allPar.map(p => `
        <div class="item-card">
            <div>
                <strong>${p.full_name || `${p.last_name || ''} ${p.first_name || ''}`.trim()}</strong>
                <div class="item-meta">${p.student_name ? `Ученик: ${p.student_name}` : ''}${p.class_name ? ` (${p.class_name})` : ''}</div>
            </div>
            ${p.phone ? `<a href="tel:${p.phone.replace(/[^+\d]/g, '')}" class="btn btn-ghost btn-sm">Тел.</a>` : '<span class="item-meta">Нет тел.</span>'}
        </div>
    `).join('');
}

/* ========================================
   9. ЖУРНАЛЫ
======================================== */

function getAllSchoolClasses(extraStudents = []) {
    const state = normalizeFullState(serverStateCache || {});
    const set = new Set();

    (state.schoolConfig.classes || []).forEach(c => {
        const norm = parseClassParts(c).norm;
        if (norm) set.add(norm);
    });

    (state.students || []).forEach(s => {
        const norm = parseClassParts(s.class_name).norm;
        if (norm) set.add(norm);
    });

    (extraStudents || []).forEach(s => {
        const norm = parseClassParts(s.class_name).norm;
        if (norm) set.add(norm);
    });

    return Array.from(set).sort((a, b) =>
        a.localeCompare(b, 'ru', { numeric: true })
    );
}
async function deleteSchoolClass(className) {
    const classKey = parseClassParts(className).norm;
    if (!classKey) throw new Error('Некорректное название класса');

    await syncServerState();

    if (localStorage.getItem(PENDING_WRITES_KEY)) {
        throw new Error('Есть несинхронизированные данные. Сначала обновите синхронизацию.');
    }

    const state = normalizeFullState(serverStateCache || {});
    const [studentsResult, profilesResult] = await Promise.all([
        supabaseClient.from('students').select('*'),
        supabaseClient.from('profiles').select('*')
    ]);

    if (studentsResult.error) throw new Error(`Не удалось прочитать учеников: ${studentsResult.error.message}`);
    if (profilesResult.error) throw new Error(`Не удалось прочитать сотрудников: ${profilesResult.error.message}`);

    const dbStudents = studentsResult.data || [];
    const stateStudents = state.students || [];
    const classStudents = [...dbStudents, ...stateStudents].filter(student =>
        parseClassParts(student.class_name).norm === classKey
    );

    const studentIds = [...new Set(classStudents.map(student => student.id).filter(Boolean))];
    const studentNames = new Set();

    classStudents.forEach(student => {
        const first = String(student.first_name || '').trim().toLowerCase();
        const last = String(student.last_name || '').trim().toLowerCase();
        if (first || last) {
            studentNames.add(`${last} ${first}`.trim());
            studentNames.add(`${first} ${last}`.trim());
        }
    });

    const classForSlot = slot =>
        parseClassParts(String(slot).split('•')[0].trim()).norm;

    for (const profile of profilesResult.data || []) {
        const slots = Array.isArray(profile.load_slots) ? profile.load_slots : [];
        const nextSlots = slots.filter(slot => classForSlot(slot) !== classKey);
        const oldHomeroom = profile.homeroom_class || '';
        const nextHomeroom = parseClassParts(oldHomeroom).norm === classKey ? '' : oldHomeroom;

        if (nextSlots.length !== slots.length || nextHomeroom !== oldHomeroom) {
            const update = { load_slots: nextSlots };
            if ('homeroom_class' in profile) update.homeroom_class = nextHomeroom;

            const { data, error } = await supabaseClient
                .from('profiles')
                .update(update)
                .eq('id', profile.id)
                .select('id');

            if (error) throw new Error(`Не удалось обновить нагрузку сотрудника: ${error.message}`);
            if (!data || !data.length) throw new Error('Сервер не подтвердил обновление нагрузки сотрудника');
        }
    }

    const journalByClass = await supabaseClient
        .from('journal')
        .delete()
        .eq('class_name', classKey);

    if (journalByClass.error) {
        throw new Error(`Не удалось удалить оценки класса: ${journalByClass.error.message}`);
    }

    if (studentIds.length) {
        const journalByStudents = await supabaseClient
            .from('journal')
            .delete()
            .in('student_id', studentIds);

        if (journalByStudents.error) {
            throw new Error(`Не удалось удалить оценки учеников: ${journalByStudents.error.message}`);
        }

        const studentDelete = await supabaseClient
            .from('students')
            .delete()
            .in('id', studentIds);

        if (studentDelete.error) {
            throw new Error(`Не удалось удалить учеников: ${studentDelete.error.message}`);
        }
    }

    const cleanStaff = person => {
        const slots = Array.isArray(person.loadSlots)
            ? person.loadSlots
            : (Array.isArray(person.load_slots) ? person.load_slots : []);
        const loadSlots = slots.filter(slot => classForSlot(slot) !== classKey);
        const oldHomeroom = person.homeroomClass || person.homeroom_class || '';
        const homeroomClass = parseClassParts(oldHomeroom).norm === classKey ? '' : oldHomeroom;

        return {
            ...person,
            loadSlots,
            homeroomClass,
            load: loadSlots.length ? loadSlots.join(', ') : (homeroomClass ? `Кл. рук.: ${homeroomClass}` : 'Не назначена')
        };
    };

    const parts = parseClassParts(classKey);
    const classes = state.schoolConfig.classes.filter(item =>
        parseClassParts(item).norm !== classKey
    );
    const subjectsByClass = { ...state.schoolConfig.subjectsByClass };
    const hoursByClassSubject = { ...state.schoolConfig.hoursByClassSubject };
    const subjectsByGrade = { ...state.schoolConfig.subjectsByGrade };
    const lettersByGrade = { ...state.schoolConfig.lettersByGrade };

    delete subjectsByClass[classKey];
    Object.keys(hoursByClassSubject).forEach(key => {
        if (key.startsWith(`${classKey}|`)) delete hoursByClassSubject[key];
    });

    if (parts.group && Array.isArray(lettersByGrade[parts.grade])) {
        lettersByGrade[parts.grade] = lettersByGrade[parts.grade].filter(letter =>
            parseClassParts(`${parts.grade}${letter}`).norm !== classKey
        );
    } else if (!parts.group) {
        delete lettersByGrade[parts.grade];
        delete subjectsByGrade[parts.grade];
    }

    const remainingStudentIds = new Set(studentIds.map(String));
    const parents = (state.parents || []).filter(parent => {
        if (parseClassParts(parent.class_name).norm === classKey) return false;

        const childName = String(parent.student_name || '').trim().toLowerCase();
        const childClass = parseClassParts(parent.class_name).norm;
        return !studentNames.has(childName) || (childClass && childClass !== classKey);
    });

    const nextState = {
        ...state,
        schoolConfig: {
            ...state.schoolConfig,
            classes,
            subjectsByClass,
            hoursByClassSubject,
            subjectsByGrade,
            lettersByGrade
        },
        students: stateStudents.filter(student =>
            parseClassParts(student.class_name).norm !== classKey &&
            !remainingStudentIds.has(String(student.id))
        ),
        parents,
        savedProfiles: (state.savedProfiles || []).map(cleanStaff),
        extraDb: {
            ...state.extraDb,
            staffNotes: (state.extraDb.staffNotes || []).map(cleanStaff)
        }
    };

    await saveStateQueued(nextState);

    if (localStorage.getItem(PENDING_WRITES_KEY)) {
        throw new Error('Класс удалён, но список ожидает синхронизации с сервером');
    }
}

function initJournalControls() {
    const dirMode = isDirector(currentProfile);
    const depMode = isDeputy(currentProfile);
    const isTeacher = !dirMode && !depMode;

    const dirBar = document.getElementById('directorJournalModeBar');
    const allFilters = document.getElementById('directorAllJournalsFilters');
    const teacherBar = document.getElementById('teacherJournalModeBar');
    const controlsBar = document.getElementById('journalControlsBar');
    const classSel = document.getElementById('journalClass');
    const subjSel = document.getElementById('journalSubject');

    const { classes: myClasses, homeroomClass } = getAssignmentsForProfile(currentProfile);

    if (teacherBar) {
        teacherBar.hidden = !isTeacher;
        if (isTeacher) {
            const subBtn = document.getElementById('teacherSubjectsJournalBtn');
            const clsBtn = document.getElementById('teacherMyClassJournalBtn');
            subBtn.classList.toggle('active', teacherJournalMode === 'subjects');
            clsBtn.classList.toggle('active', teacherJournalMode === 'class');
            controlsBar.hidden = teacherJournalMode === 'class';

            subBtn.onclick = () => {
                teacherJournalMode = 'subjects';
                initJournalControls();
            };
            clsBtn.onclick = () => {
                if (!homeroomClass) return showToast('Классное руководство не назначено');
                teacherJournalMode = 'class';
                initJournalControls();
            };

            if (teacherJournalMode === 'class') {
                renderClassSummaryTable(homeroomClass);
                return;
            }
        }
    }

    if (dirBar) {
        dirBar.hidden = !dirMode;
        if (dirMode) {
            dirBar.querySelectorAll('.subtab-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.jmode === directorJournalMode);
                b.onclick = () => {
                    directorJournalMode = b.dataset.jmode;
                    initJournalControls();
                };
            });
        }
    }

    if (allFilters) {
        const showAll = dirMode && directorJournalMode === 'all';
        allFilters.hidden = !showAll;
        if (showAll) {
            const gSel = document.getElementById('allJournalGradeFilter');
            const grSel = document.getElementById('allJournalGroupFilter');
            const sSel = document.getElementById('allJournalSubjectFilter');

            grSel.innerHTML = `<option value="">Все группы</option>` + GROUP_LETTERS.map(l =>
                `<option value="${l}" ${allJournalsFilter.group === l ? 'selected' : ''}>Группа ${l}</option>`
            ).join('');

            sSel.innerHTML = `<option value="">Все предметы</option>` + DEFAULT_SUBJECTS.map(s =>
                `<option value="${s}" ${allJournalsFilter.subject === s ? 'selected' : ''}>${s}</option>`
            ).join('');

            const rebuildAllSelectors = async () => {
                allJournalsFilter.grade = gSel.value;
                allJournalsFilter.group = grSel.value;
                allJournalsFilter.subject = sSel.value;

                const { data: dbStu } = await supabaseClient.from('students').select('class_name');
                const filteredClasses = getAllSchoolClasses(dbStu || []).filter(c => {
                    const p = parseClassParts(c);
                    if (allJournalsFilter.grade && p.grade !== allJournalsFilter.grade) return false;
                    if (allJournalsFilter.group && p.group !== allJournalsFilter.group) return false;
                    return true;
                });

                classSel.innerHTML = filteredClasses.length
                    ? filteredClasses.map(c => `<option value="${c}">${c}</option>`).join('')
                    : `<option value="">Нет классов</option>`;

                const curCls = classSel.value;
                const subjList = curCls
                    ? getSubjectsForClass(curCls).map(x => x.name)
                    : DEFAULT_SUBJECTS;

                subjSel.innerHTML = subjList.length
                    ? subjList.map(n => `<option value="${n}">${n}</option>`).join('')
                    : `<option value="">Нет предметов</option>`;

                if (allJournalsFilter.subject && Array.from(subjSel.options).some(o => o.value === allJournalsFilter.subject)) {
                    subjSel.value = allJournalsFilter.subject;
                }
                loadJournalTable();
            };

            gSel.onchange = rebuildAllSelectors;
            grSel.onchange = rebuildAllSelectors;
            sSel.onchange = rebuildAllSelectors;
            classSel.onchange = () => {
                const subjList = getSubjectsForClass(classSel.value).map(x => x.name);
                subjSel.innerHTML = subjList.map(n => `<option value="${n}">${n}</option>`).join('');
                loadJournalTable();
            };
            subjSel.onchange = loadJournalTable;
            void rebuildAllSelectors()
            return;
        }
    }

    controlsBar.hidden = false;
    const classesList = depMode ? getAllSchoolClasses().map(c => ({ className: c, subjects: getSubjectsForClass(c) })) : myClasses;

    classSel.innerHTML = classesList.length
        ? classesList.map(c => `<option value="${c.className}">${c.className}</option>`).join('')
        : `<option value="">Нет назначенных классов</option>`;

    const syncSubj = () => {
        const chosen = classesList.find(c => c.className === classSel.value);
        const list = chosen?.subjects?.length ? chosen.subjects : (classSel.value ? getSubjectsForClass(classSel.value) : []);
        subjSel.innerHTML = list.length
            ? list.map(s => `<option value="${s.name}">${s.name}</option>`).join('')
            : `<option value="">Нет предметов</option>`;
        loadJournalTable();
    };

    classSel.onchange = syncSubj;
    subjSel.onchange = loadJournalTable;
    syncSubj();
}

async function renderClassSummaryTable(className) {
    const headRow = document.getElementById('journalHeadRow');
    const bodyEl = document.getElementById('journalBody');
    document.getElementById('journalMonthTitle').textContent = `Сводка класса ${className}`;

    while (headRow.children.length > 1) headRow.removeChild(headRow.lastChild);
    ['I чет', 'II чет', 'III чет', 'IV чет', 'Год'].forEach(t => {
        const th = document.createElement('th');
        th.textContent = t;
        headRow.appendChild(th);
    });

    bodyEl.innerHTML = '<tr><td colspan="6" class="item-meta">Загрузка...</td></tr>';

    const [{ data: students }, { data: records }] = await Promise.all([
        supabaseClient.from('students').select('*').order('last_name'),
        supabaseClient.from('journal').select('*')
    ]);

    const normTarget = parseClassParts(className).norm;
    const stuList = (students || []).filter(s => parseClassParts(s.class_name).norm === normTarget);
    const subjects = getSubjectsForClass(className).map(s => s.name);

    if (!stuList.length) {
        bodyEl.innerHTML = `<tr><td colspan="6" class="item-meta">В классе ${className} нет учеников</td></tr>`;
        return;
    }

    const qMonths = [
        ['09', '10'],
        ['11', '12'],
        ['01', '02', '03'],
        ['04', '05']
    ];

    const avgFor = (stuId, subj, monthsFilter) => {
        let sum = 0;
        let cnt = 0;
        (records || []).forEach(r => {
            if (String(r.student_id) !== String(stuId)) return;
            if (String(r.subject) !== subj) return;
            const m = String(r.date || '').slice(5, 7);
            if (monthsFilter && !monthsFilter.includes(m)) return;
            const num = Number(r.value);
            if (r.value !== 'Н' && !Number.isNaN(num) && String(r.value).trim() !== '') {
                sum += num;
                cnt++;
            }
        });
        return cnt ? Math.round(sum / cnt) : '—';
    };

    bodyEl.innerHTML = '';
    stuList.forEach(stu => {
        subjects.forEach((subj, i) => {
            const tr = document.createElement('tr');
            const tdName = document.createElement('td');
            tdName.className = 'sticky-col';
            tdName.textContent = i === 0 ? `${stu.last_name} ${stu.first_name} • ${subj}` : `↳ ${subj}`;
            tr.appendChild(tdName);

            const yearVal = avgFor(stu.id, subj, null);
            [...qMonths.map(m => avgFor(stu.id, subj, m)), yearVal].forEach(val => {
                const td = document.createElement('td');
                td.className = 'journal-cell locked';
                td.textContent = val;
                tr.appendChild(td);
            });
            bodyEl.appendChild(tr);
        });
    });
}

async function loadJournalTable() {
    const className = document.getElementById('journalClass').value;
    const subject = document.getElementById('journalSubject').value;
    const headRow = document.getElementById('journalHeadRow');
    const bodyEl = document.getElementById('journalBody');

    document.getElementById('journalMonthTitle').textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
    while (headRow.children.length > 1) headRow.removeChild(headRow.lastChild);

    if (!className || !subject) {
        bodyEl.innerHTML = '<tr><td colspan="2" class="item-meta">Выберите класс и предмет</td></tr>';
        return;
    }

    bodyEl.innerHTML = '<tr><td colspan="2" class="item-meta">Загрузка...</td></tr>';

    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const startDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;
    const endDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
    const normTarget = parseClassParts(className).norm;

    const [{ data: dbStudents }, { data: records }] = await Promise.all([
        supabaseClient.from('students').select('*').order('last_name'),
        supabaseClient.from('journal').select('*').eq('subject', subject).gte('date', startDate).lte('date', endDate)
    ]);

    const state = normalizeFullState(serverStateCache || {});
    const mergedStu = [...(dbStudents || []), ...(state.students || [])].filter(s => parseClassParts(s.class_name).norm === normTarget);

    const validDays = [];
    for (let d = 1; d <= daysInMonth; d++) {
        if (new Date(currentYear, currentMonth, d).getDay() === 0) continue;
        validDays.push(d);
        const th = document.createElement('th');
        th.textContent = d;
        headRow.appendChild(th);
    }

    const thAbs = document.createElement('th');
    thAbs.textContent = 'Н';
    headRow.appendChild(thAbs);

    if (!mergedStu.length) {
        bodyEl.innerHTML = `<tr><td colspan="${validDays.length + 2}" class="item-meta">В классе ${className} нет учеников</td></tr>`;
        return;
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const canEditAnyDay = isDirector(currentProfile) || isDeputy(currentProfile);

    bodyEl.innerHTML = '';
    mergedStu.forEach(student => {
        const tr = document.createElement('tr');
        const tdName = document.createElement('td');
        tdName.className = 'sticky-col';
        tdName.textContent = `${student.last_name} ${student.first_name}`;
        tr.appendChild(tdName);

        let abs = 0;
        validDays.forEach(day => {
            const td = document.createElement('td');
            td.className = 'journal-cell';
            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const locked = !canEditAnyDay && dateStr !== todayStr;
            if (locked) td.classList.add('locked');

            const rec = (records || []).find(r => String(r.student_id) === String(student.id) && r.date === dateStr);
            const val = rec ? String(rec.value || '') : '';
            td.textContent = val;
            if (val) {
                td.setAttribute('data-val', val);
                if (val === 'Н') abs++;
            }

            td.onclick = (e) => {
                e.stopPropagation();
                if (locked) return showToast('Редактировать можно только сегодняшний день');
                openGradeMenu(student, subject, normTarget, dateStr, td, () => {
                    let countN = 0;
                    tr.querySelectorAll('.journal-cell').forEach(c => {
                        if (c.getAttribute('data-val') === 'Н') countN++;
                    });
                    tr.querySelector('.abs-cell').textContent = countN;
                });
            };

            tr.appendChild(td);
        });

        const tdAbs = document.createElement('td');
        tdAbs.className = 'abs-cell';
        tdAbs.style.color = '#fca5a5';
        tdAbs.style.fontWeight = '700';
        tdAbs.textContent = abs;
        tr.appendChild(tdAbs);

        bodyEl.appendChild(tr);
    });
}

function openGradeMenu(student, subject, className, dateStr, cell, onDone) {
    document.querySelectorAll('.grade-dropdown-menu').forEach(el => el.remove());

    const grades = ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', 'Н'];
    const menu = document.createElement('div');
    menu.className = 'grade-dropdown-menu';
    menu.innerHTML = grades.map(g => `<button type="button" class="grade-dropdown-item" data-g="${g}">${g}</button>`).join('') +
        `<button type="button" class="grade-dropdown-item clear-btn" data-g="">Очистить</button>`;

    document.body.appendChild(menu);

    const rect = cell.getBoundingClientRect();
    const mRect = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - mRect.width - 8));
    const top = (rect.bottom + 6 + mRect.height < window.innerHeight - 8)
        ? rect.bottom + 6
        : Math.max(8, rect.top - mRect.height - 6);

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    menu.querySelectorAll('[data-g]').forEach(btn => {
        btn.onclick = async (e) => {
            e.stopPropagation();
            const val = btn.dataset.g;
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
                onDone();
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

            if (error) return showToast('Ошибка сохранения оценки');
            cell.textContent = val;
            cell.setAttribute('data-val', val);
            onDone();
        };
    });

    setTimeout(() => {
        const outside = (ev) => {
            if (!menu.contains(ev.target) && ev.target !== cell) {
                menu.remove();
                document.removeEventListener('click', outside);
            }
        };
        document.addEventListener('click', outside);
    }, 0);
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

/* ========================================
   10. МОЯ НАГРУЗКА И ПРОЧЕЕ
======================================== */

function renderLoadTab() {
    const { classes, homeroomClass, totalHours } = getAssignmentsForProfile(currentProfile);
    const badge = document.getElementById('totalHoursBadge');
    const listEl = document.getElementById('loadListContainer');

    badge.textContent = `${totalHours + (homeroomClass ? 1 : 0)} ч`;

    const blocks = [];
    if (homeroomClass) {
        blocks.push(`
            <div class="item-card">
                <div>
                    <strong>Классное руководство — ${homeroomClass}</strong>
                    <div class="item-meta">Доступна отправка отчётов в WhatsApp</div>
                </div>
                <span class="badge">+1 ч</span>
            </div>
        `);
    }

    classes.forEach(c => {
        const line = c.subjects.map(s => `${s.name} (${s.hours}ч)`).join(', ');
        blocks.push(`
            <div class="item-card">
                <div>
                    <strong>${c.className}</strong>
                    <div class="item-meta">${line || 'Предметы не указаны'}</div>
                </div>
                <span class="badge">${c.hours} ч</span>
            </div>
        `);
    });

    listEl.innerHTML = blocks.length
        ? blocks.join('')
        : '<div class="card item-meta">Учебная нагрузка пока не назначена</div>';
}

async function renderOtherTab() {
    const sec = document.getElementById('otherView');
    if (!sec) return;

    if (!isDirector(currentProfile)) {
        sec.innerHTML = '<div class="card item-meta">Настройки школы доступны директору</div>';
        return;
    }

    const { data: dbStudents } = await supabaseClient.from('students').select('class_name');
    const classes = getAllSchoolClasses(dbStudents || []);
    const initialCls = classes[0] || '';
    const checkedClasses = new Set(initialCls ? [initialCls] : []);

    sec.innerHTML = `
        <div class="card" style="display:flex; flex-direction:column; gap:10px;">
            <div class="modal-title">Классы и группы</div>
            <div class="field">
                <label for="cfgNewClassName">Добавить класс или группу</label>
                <div style="display:flex; gap:8px;">
                    <input type="text" id="cfgNewClassName" placeholder="Например, 7А">
                    <button type="button" id="cfgAddClassBtn" class="btn btn-primary btn-sm">Добавить</button>
                </div>
            </div>

            <div class="field">
                <label>Отметьте классы для массового обновления плана</label>
                <div id="cfgMultiClassBox" class="selected-slots-box">
                    ${classes.length
                        ? classes.map(c => `
                            <label class="slot-chip" style="cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                                <input type="checkbox" class="cfg-cls-chk" value="${c}" ${checkedClasses.has(c) ? 'checked' : ''}>
                                <span>${c}</span>
                            </label>
                        `).join('')
                        : '<span class="item-meta">Сначала добавьте класс</span>'}
                </div>
            </div>

            <div class="field">
                <label for="cfgClassSelect">Базовый класс (для просмотра/удаления)</label>
                <select id="cfgClassSelect">
                    ${classes.length
                        ? classes.map(c => `<option value="${c}" ${c === initialCls ? 'selected' : ''}>${c}</option>`).join('')
                        : '<option value="">Сначала добавьте класс</option>'}
                </select>
            </div>

            <button type="button" id="cfgDeleteClassBtn" class="btn btn-danger-ghost btn-full" ${classes.length ? '' : 'disabled'}>
                Удалить выбранный класс и все связанные данные
            </button>

            <div class="field">
                <label>Добавить предмет и часы в неделю</label>
                <div style="display:flex; gap:8px; align-items:center;">
                    <input type="text" id="cfgNewSubjName" placeholder="Название предмета" style="flex:1;">
                    <input type="number" id="cfgNewSubjHours" min="1" max="36" value="2" style="width:74px; text-align:center;">
                    <button type="button" id="cfgAddSubjBtn" class="btn btn-primary btn-sm" ${classes.length ? '' : 'disabled'}>+</button>
                </div>
            </div>

            <div id="cfgSubjList" class="cards-list"></div>
            <button type="button" id="cfgSaveBtn" class="btn btn-primary btn-full" ${classes.length ? '' : 'disabled'}>Сохранить для отмеченных классов</button>
        </div>
    `;

    const clsSel = sec.querySelector('#cfgClassSelect');
    const nameInp = sec.querySelector('#cfgNewSubjName');
    const hrsInp = sec.querySelector('#cfgNewSubjHours');
    const listWrap = sec.querySelector('#cfgSubjList');
    let draft = clsSel.value ? getSubjectsForClass(clsSel.value) : [];

    sec.querySelectorAll('.cfg-cls-chk').forEach(chk => {
        chk.onchange = () => {
            if (chk.checked) checkedClasses.add(chk.value);
            else checkedClasses.delete(chk.value);
        };
    });

    sec.querySelector('#cfgDeleteClassBtn').onclick = async () => {
        const className = clsSel.value;
        if (!className) return;

        const confirmed = window.confirm(
            `Удалить ${className}, учеников, родителей, оценки и нагрузку этого класса? Это действие необратимо.`
        );
        if (!confirmed) return;

        const btn = sec.querySelector('#cfgDeleteClassBtn');
        btn.disabled = true;

        try {
            await deleteSchoolClass(className);
            showToast(`Класс ${className} и связанные данные удалены`);
            renderOtherTab();
        } catch (err) {
            console.error(err);
            showToast(`Ошибка удаления: ${err.message}`);
            btn.disabled = false;
        }
    };

    const paintList = () => {
        listWrap.innerHTML = draft.map((subject, idx) => `
            <div class="load-option-card">
                <input type="text" class="cfg-s-name" data-i="${idx}" value="${subject.name.replace(/"/g, '&quot;')}" style="flex:1; min-height:38px; font-size:14px;">
                <input type="number" min="1" max="36" class="cfg-s-hrs" data-i="${idx}" value="${subject.hours}">
                <span class="item-meta">ч</span>
                <button type="button" class="btn btn-danger-ghost btn-sm cfg-del" data-i="${idx}">✕</button>
            </div>
        `).join('');

        listWrap.querySelectorAll('.cfg-s-name').forEach(el => {
            el.onchange = () => {
                const index = Number(el.dataset.i);
                if (el.value.trim() && draft[index]) draft[index].name = el.value.trim();
            };
        });

        listWrap.querySelectorAll('.cfg-s-hrs').forEach(el => {
            el.onchange = () => {
                const index = Number(el.dataset.i);
                if (draft[index]) draft[index].hours = Math.max(1, Math.min(36, Number(el.value) || 1));
            };
        });

        listWrap.querySelectorAll('.cfg-del').forEach(btn => {
            btn.onclick = () => {
                draft.splice(Number(btn.dataset.i), 1);
                paintList();
            };
        });
    };

    sec.querySelector('#cfgAddClassBtn').onclick = async () => {
        const parts = parseClassParts(sec.querySelector('#cfgNewClassName').value);
        const className = parts.norm;

        if (!parts.grade || (parts.group && !GROUP_LETTERS.includes(parts.group))) {
            showToast('Введите класс от 1 до 11, например 7А');
            return;
        }

        await syncServerState();
        const state = normalizeFullState(serverStateCache || {});

        if (state.schoolConfig.classes.includes(className)) {
            showToast(`Класс ${className} уже добавлен`);
            return;
        }

        await saveStateQueued({
            ...state,
            schoolConfig: {
                ...state.schoolConfig,
                classes: [...state.schoolConfig.classes, className]
            }
        });

        renderOtherTab();
    };

    sec.querySelector('#cfgAddSubjBtn').onclick = () => {
        const name = nameInp.value.trim();
        const hours = Math.max(1, Math.min(36, Number(hrsInp.value) || 2));

        if (!name) {
            showToast('Введите название предмета');
            return;
        }

        draft.push({ name, hours });
        nameInp.value = '';
        paintList();
    };

    clsSel.onchange = () => {
        draft = clsSel.value ? getSubjectsForClass(clsSel.value) : [];
        paintList();
    };

    sec.querySelector('#cfgSaveBtn').onclick = async () => {
        const targetClasses = Array.from(checkedClasses);
        if (!targetClasses.length && clsSel.value) targetClasses.push(clsSel.value);
        if (!targetClasses.length) return showToast('Выберите хотя бы один класс');

        await syncServerState();
        const state = normalizeFullState(serverStateCache || {});
        const classesList = Array.from(new Set([...(state.schoolConfig.classes || []), ...targetClasses]));
        const subjectsByClass = { ...state.schoolConfig.subjectsByClass };
        const hoursByClassSubject = { ...state.schoolConfig.hoursByClassSubject };

        targetClasses.forEach(className => {
            Object.keys(hoursByClassSubject).forEach(key => {
                if (key.startsWith(`${className}|`)) delete hoursByClassSubject[key];
            });
            subjectsByClass[className] = draft.map(subject => subject.name);
            draft.forEach(subject => {
                hoursByClassSubject[`${className}|${subject.name}`] = subject.hours;
            });
        });

        await saveStateQueued({
            ...state,
            schoolConfig: {
                ...state.schoolConfig,
                classes: classesList,
                subjectsByClass,
                hoursByClassSubject
            }
        });

        showToast(`План сохранён для классов: ${targetClasses.join(', ')}`);
    };

    paintList();
}

/* ========================================
   11. АВТОВОССТАНОВЛЕНИЕ СЕССИИ
======================================== */

(async function initApp() {
    const savedName = localStorage.getItem(SESSION_NAME_KEY);
    if (!savedName) return;

    await syncServerState();
    const parts = savedName.trim().split(/\s+/);
    const lastName = parts[0] || '';
    const firstName = parts.slice(1).join(' ') || '';
    const targetKey = normalizePersonKey(firstName, lastName);
    const swapKey = normalizePersonKey(lastName, firstName);

    const found = getStaffDirectory().find(s => {
        const k = normalizePersonKey(s.first_name, s.last_name);
        return k === targetKey || k === swapKey;
    });

    if (found) {
        currentProfile = found;
        openApp();
    } else {
        localStorage.removeItem(SESSION_NAME_KEY);
    }
})();