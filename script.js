/* ========================================
   1. ПОДКЛЮЧЕНИЕ SUPABASE
======================================== */

const SUPABASE_URL = 'https://jncrlvwoaddzjlfpkhob.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KR6_NlpDB_--oqfb1YsR4g_8ohfDzCM';

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }
);

/* ========================================
   2. ОСНОВНЫЕ ЭЛЕМЕНТЫ
======================================== */

const loadingScreen = document.getElementById('loadingScreen');
const welcomeScreen = document.getElementById('welcomeScreen');
const authScreen = document.getElementById('authScreen');
const mainMenuScreen = document.getElementById('mainMenuScreen');
const journalScreen = document.getElementById('journalScreen');
const loginButton = document.getElementById('loginButton');
const backButton = document.getElementById('backButton');
const authForm = document.getElementById('authForm');
const authSubmit = document.getElementById('authSubmit');
const nameField = document.getElementById('nameField');
const surnameField = document.getElementById('surnameField');
const phoneField = document.getElementById('phoneField');
const loginOptions = document.getElementById('loginOptions');
const authName = document.getElementById('authName');
const authSurname = document.getElementById('authSurname');
const authPhone = document.getElementById('authPhone');
const authPassword = document.getElementById('authPassword');
const profileSuggestions = document.getElementById('profileSuggestions');
const customToast = document.getElementById('customToast');

const SAVED_PROFILES_KEY = 'school_saved_profiles';
const SESSION_NAME_KEY = 'school_session_name';
const CURRENT_SCREEN_KEY = 'school_current_screen';
const LAST_OPENED_MODAL_KEY = 'school_last_opened_modal';

const backFromJournal = document.getElementById('backFromJournal');
const journalSubject = document.getElementById('journalSubject');
const journalClass = document.getElementById('journalClass');
const journalBody = document.getElementById('journalBody');
const journalMonthTitle = document.getElementById('journalMonthTitle');
const journalHeadRow = document.getElementById('journalHeadRow');

const profileSidebar = document.getElementById('profileSidebar');
const profileOverlay = document.getElementById('profileOverlay');
const closeProfileSidebar = document.getElementById('closeProfileSidebar');
const logoutBtn = document.getElementById('logoutBtn');
const sidebarUserName = document.getElementById('sidebarUserName');

let authMode = 'login';
let currentProfile = null;
let currentStudents = [];

/* ========================================
   3. УВЕДОМЛЕНИЯ И ОКНА
======================================== */

function showToast(message) {
    const toastEl = document.getElementById('customToast');
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(window.authToastTimer);
    window.authToastTimer = setTimeout(() => {
        toastEl.classList.remove('show');
    }, 3500);
}

function showCustomConfirm(message, onConfirm) {
    const modal = document.createElement('div');
    modal.className = 'confirm-overlay';
    modal.style.zIndex = '2800';
    modal.innerHTML = `
        <div class="confirm-card">
            <div class="confirm-icon">!</div>
            <h2>Подтверждение</h2>
            <p>${message}</p>
            <div class="confirm-buttons">
                <button type="button" class="btn btn-danger" id="customConfirmYes">Удалить</button>
                <button type="button" class="btn btn-logout" id="customConfirmNo">Отмена</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#customConfirmYes').onclick = () => {
        modal.remove();
        onConfirm();
    };
    modal.querySelector('#customConfirmNo').onclick = () => modal.remove();
}

/* ========================================
   4. СОЗДАНИЕ ВНУТРЕННЕГО EMAIL
======================================== */

async function createAuthEmail(firstName, lastName) {
    const normalizedName = `${firstName.trim().toLowerCase()}|${lastName.trim().toLowerCase()}`.normalize('NFKC');
    const data = new TextEncoder().encode(normalizedName);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hash = hashArray.map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 48);
    return `u${hash}@school-system.local`;
}

/* ========================================
   5. ПЕРЕХОДЫ МЕЖДУ ЭКРАНАМИ
======================================== */

loginButton.addEventListener('click', () => {
    welcomeScreen.hidden = true;
    authScreen.hidden = false;
    setAuthMode('login');
});

backButton.addEventListener('click', () => {
    authScreen.hidden = true;
    welcomeScreen.hidden = false;
    authForm.reset();
    profileSuggestions.hidden = true;
});

function showMainMenu(profile = null) {
    if (loadingScreen) loadingScreen.style.display = 'none';
    welcomeScreen.hidden = true;
    authScreen.hidden = true;
    journalScreen.hidden = true;
    mainMenuScreen.hidden = false;
    profileSuggestions.hidden = true;
    
    const user = profile || currentProfile;
    const isTeacherProfile = (user?.role || 'teacher') === 'teacher';
    document.body.classList.toggle('teacher-phone-view', isTeacherProfile);

    const nameDisplay = document.getElementById('userNameDisplay');
    const sideNameDisplay = document.getElementById('sidebarUserName');
    const fullName = (user && user.last_name) ? `${user.last_name} ${user.first_name || ''}` : 'Гость';
    
    if (nameDisplay) nameDisplay.textContent = fullName;
    if (sideNameDisplay) sideNameDisplay.textContent = fullName;

    renderMenuByRole(user ? user.role : null);
    localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');

    // Доска объявлений
    const oldBoard = document.getElementById('newsBoard');
    if (oldBoard) oldBoard.remove();
    
    const extraDb = getExtraSchoolDb();
    const newsList = [...(extraDb.news || [])].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
    
    if (newsList.length > 0) {
        const board = document.createElement('div');
        board.id = 'newsBoard';
        board.style.cssText = 'margin-top: 40px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(96, 165, 250, 0.2); border-radius: 16px; padding: 20px;';
        board.innerHTML = `
            <h3 style="color: #93c5fd; margin-bottom: 15px; font-size: 18px; display: flex; align-items: center; gap: 10px;">
                <span>📢</span> Доска объявлений
            </h3>
            <div style="display: flex; flex-direction: column; gap: 12px;">
               ${newsList.map(news => `
                    <div style="background: rgba(15, 23, 42, 0.5); border-left: 4px solid ${news.pinned ? '#eab308' : '#3b82f6'}; border-radius: 8px; padding: 12px 16px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 8px;">
                            <strong style="color: #f8fafc; font-size: 15px;">${news.pinned ? '📌 ' : ''}${news.title}</strong>
                            <span style="color: #64748b; font-size: 11px;">${news.date}</span>
                        </div>
                        <p style="margin: 0; color: #cbd5e1; font-size: 13px; line-height: 1.5;">${news.text}</p>
                    </div>
                `).join('')}
            </div>
        `;
        mainMenuScreen.appendChild(board);
    }
}

/* ========================================
   6. БАЗА ДАННЫХ (КОНФИГУРАЦИЯ)
======================================== */

const SCHOOL_DATA_KEY = 'school_class_database_config';
const SCHOOL_EXTRA_DB_KEY = 'school_extra_database_records';
const PREAPPROVED_STAFF_KEY = 'school_preapproved_staff_accounts';

const DEFAULT_SCHOOL_CONFIG = {
    lettersByGrade: {
        1: [], 2: [], 3: [], 4: [],
        5: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К', 'Л'],
        6: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'],
        7: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'],
        8: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И'],
        9: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'],
        10: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'],
        11: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж']
    },
    subjectsByGrade: {
        1: [], 2: [], 3: [], 4: [],
        5: ['Рус.яз', 'И.Т.Н', 'Матем', 'Биол', 'Лит', 'Гос.яз', 'Англ', 'Физ-ра', 'Рис', 'Техн', 'Ист.Общ', 'Пение', 'Инф', 'З.мод', 'З.рус', 'Расм', 'Адаб', 'Т.умуми', 'Геогр', 'Суруд'],
        6: ['И.Т.Н', 'Гос.яз', 'Матем', 'Физ-ра', 'Рус.яз', 'Биол', 'Лит', 'Пение', 'Рисов', 'Инф', 'Истобщ', 'Техн', 'Геогр', 'Англ', 'Т.умуми', 'Суруд', 'З.мод', 'З.рус', 'расм', 'Адаб', 'З.м', 'З.руси'],
        7: ['Англ', 'Гос.яз', 'Физ', 'Алг', 'Физ-ра', 'Рус.яз', 'И.Т.Н', 'Биол', 'Геогр', 'Лит', 'Техн', 'Истобщ', 'В.Ч', 'Геом', 'Рис', 'Инф', 'З.мод', 'З.рус', 'Расм', 'Адаб', 'Т.умуми', 'З.анг', 'Ниёгон', 'З.руси'],
        8: ['Инф', 'Рус.яз', 'И.Т.Н', 'Техн', 'Гос.яз', 'Алг', 'Лит', 'Физ-ра', 'Геом', 'Англ', 'Истобщ', 'Черч', 'Биол', 'Физ', 'Геогр', 'Хим', 'В.Ч', 'Гос-Пр', 'З.мод', 'Ниёгон', 'Адаб', 'З.рус', 'Т.умуми', 'Хукук', 'З.руси'],
        9: ['Алг', 'Геогр', 'УПК', 'И.Т.Н', 'Англ', 'Гос.яз', 'Геом', 'Физ', 'Рус.яз', 'Истобщ', 'Биол', 'Хим', 'Черч', 'Гос-Пр', '1ст.Рели', 'Лит', 'Экол', 'В.Ч', 'Т.умуми', 'З.мод', 'З.рус', 'Адаб', 'Хукук', 'Инф', 'Физ-ра', 'ОДХ', 'Оила', 'Астр'],
        10: ['Гос.яз', 'Биол', 'Инф', 'Рус.яз', 'И.Т.Н', 'Англ', 'Хим', 'Семья', 'НВП', 'Лит', 'Физ', 'Истобщ', 'Алг', 'Геом', 'Гос-Пр', 'В.Ч', 'УПК', 'Астр', 'Физ-ра', '1ст.Рели', 'Экол', 'З.рус', 'Т.умуми', 'З.мод', 'Адаб', 'Хукук', 'ОДХ', 'Оила'],
        11: ['Рус.яз', 'Инф', 'Биол', 'Гос.яз', 'НВП', 'Англ', 'Хим', 'Лит', 'Геогр', 'И.Т.Н', 'Геом', 'Физ', 'Истобщ', 'Физ-ра', 'Алг', 'Экол', 'Астр', 'Гос-Пр', 'З.мод', 'Т.умуми', 'Адаб', 'З.рус', 'Т.Умуми', 'Хукук', 'ОДХ', 'Оила']
    }
};

function cloneSchoolConfigValue(val) {
    return JSON.parse(JSON.stringify(val));
}

function cloneSchoolConfigValue(val) {
    return JSON.parse(JSON.stringify(val));
}

function getSchoolDatabaseConfig() {
    try {
        const saved = memorySchoolConfigCache;
        if (!saved) {
            return {
                lettersByGrade: cloneSchoolConfigValue(DEFAULT_SCHOOL_CONFIG.lettersByGrade),
                subjectsByGrade: cloneSchoolConfigValue(DEFAULT_SCHOOL_CONFIG.subjectsByGrade),
                subjectsByClass: {}, hoursByClassSubject: {}
            };
        }
        return {
            lettersByGrade: { ...cloneSchoolConfigValue(DEFAULT_SCHOOL_CONFIG.lettersByGrade), ...(saved.lettersByGrade || {}) },
            subjectsByGrade: { ...cloneSchoolConfigValue(DEFAULT_SCHOOL_CONFIG.subjectsByGrade), ...(saved.subjectsByGrade || {}) },
            subjectsByClass: (saved.subjectsByClass && typeof saved.subjectsByClass === 'object') ? saved.subjectsByClass : {},
            hoursByClassSubject: (saved.hoursByClassSubject && typeof saved.hoursByClassSubject === 'object') ? saved.hoursByClassSubject : {}
        };
    } catch {
        return {
            lettersByGrade: cloneSchoolConfigValue(DEFAULT_SCHOOL_CONFIG.lettersByGrade),
            subjectsByGrade: cloneSchoolConfigValue(DEFAULT_SCHOOL_CONFIG.subjectsByGrade),
            subjectsByClass: {}, hoursByClassSubject: {}
        };
    }
}

const SERVER_STORAGE_TABLE = 'school_app_state';
const SERVER_STATE_ROW_ID = 'main_school_state';

let serverStateCache = null;

function cloneDefaultSchoolConfig() {
    return {
        lettersByGrade: JSON.parse(JSON.stringify(DEFAULT_SCHOOL_CONFIG.lettersByGrade)),
        subjectsByGrade: JSON.parse(JSON.stringify(DEFAULT_SCHOOL_CONFIG.subjectsByGrade)),
        subjectsByClass: {},
        hoursByClassSubject: {}
    };
}

function normalizeServerState(row) {
    const payload = (row && typeof row.payload === 'object' && row.payload) ? row.payload : {};
    const cfg = (payload.schoolConfig && typeof payload.schoolConfig === 'object') ? payload.schoolConfig : {};
    const extra = (payload.extraDb && typeof payload.extraDb === 'object') ? payload.extraDb : {};
    return {
        schoolConfig: {
            lettersByGrade: { ...cloneDefaultSchoolConfig().lettersByGrade, ...(cfg.lettersByGrade || {}) },
            subjectsByGrade: { ...cloneDefaultSchoolConfig().subjectsByGrade, ...(cfg.subjectsByGrade || {}) },
            subjectsByClass: (cfg.subjectsByClass && typeof cfg.subjectsByClass === 'object') ? cfg.subjectsByClass : {},
            hoursByClassSubject: (cfg.hoursByClassSubject && typeof cfg.hoursByClassSubject === 'object') ? cfg.hoursByClassSubject : {}
        },
        extraDb: {
            rooms: Array.isArray(extra.rooms) ? extra.rooms : ['Каб. 101', 'Каб. 204', 'Лаб. физики №3'],
            staffNotes: Array.isArray(extra.staffNotes) ? extra.staffNotes : [],
            regulations: Array.isArray(extra.regulations) ? extra.regulations : ['Регламент ведения электронного журнала', 'Правила формирования параллелей и предметов'],
            deletedStaffKeys: Array.isArray(extra.deletedStaffKeys) ? extra.deletedStaffKeys : [],
            news: Array.isArray(extra.news) ? extra.news : []
        },
        parents: Array.isArray(payload.parents) ? payload.parents : [],
        sentParentReports: (payload.sentParentReports && typeof payload.sentParentReports === 'object') ? payload.sentParentReports : {}
    };
}

function getLocalFallbackState() {
    let localCfg = null;
    let localExtra = null;
    let localParents = [];
    try { localCfg = JSON.parse(localStorage.getItem(SCHOOL_DATA_KEY)); } catch {}
    try { localExtra = JSON.parse(localStorage.getItem(SCHOOL_EXTRA_DB_KEY)); } catch {}
    try { localParents = JSON.parse(localStorage.getItem('school_parents_directory_records')) || []; } catch {}
    return normalizeServerState({
        payload: {
            schoolConfig: localCfg || cloneDefaultSchoolConfig(),
            extraDb: localExtra || {},
            parents: Array.isArray(localParents) ? localParents : [],
            sentParentReports: {}
        }
    });
}

async function syncServerStateFromCloud(force = false) {
    if (serverStateCache && !force) return serverStateCache;
    const fallback = getLocalFallbackState();
    try {
        const { data, error } = await supabaseClient
            .from(SERVER_STORAGE_TABLE)
            .select('id, payload')
            .eq('id', SERVER_STATE_ROW_ID)
            .maybeSingle();

        if (error) {
            serverStateCache = fallback;
            return serverStateCache;
        }

        if (data && data.payload) {
            serverStateCache = normalizeServerState(data);
            return serverStateCache;
        }

        serverStateCache = fallback;
        await persistServerStateToCloud(serverStateCache);
        return serverStateCache;
    } catch {
        serverStateCache = fallback;
        return serverStateCache;
    }
}

async function persistServerStateToCloud(stateObj = null) {
    const target = stateObj || serverStateCache || getLocalFallbackState();
    serverStateCache = normalizeServerState({ payload: target });
    try {
        await supabaseClient
            .from(SERVER_STORAGE_TABLE)
            .upsert({
                id: SERVER_STATE_ROW_ID,
                payload: serverStateCache,
                updated_at: new Date().toISOString()
            }, { onConflict: 'id' });
    } catch (err) {
        console.error('Ошибка сохранения состояния на сервер:', err);
    }
}

function getSchoolDatabaseConfig() {
    const state = serverStateCache || getLocalFallbackState();
    return normalizeServerState({ payload: { schoolConfig: state.schoolConfig } }).schoolConfig;
}

function saveSchoolDatabaseConfig(config, syncToServer = true) {
    const safeConfig = (config && typeof config === 'object') ? config : {};
    const current = serverStateCache || getLocalFallbackState();
    const nextState = normalizeServerState({
        payload: {
            ...current,
            schoolConfig: {
                lettersByGrade: (safeConfig.lettersByGrade && typeof safeConfig.lettersByGrade === 'object') ? safeConfig.lettersByGrade : {},
                subjectsByGrade: (safeConfig.subjectsByGrade && typeof safeConfig.subjectsByGrade === 'object') ? safeConfig.subjectsByGrade : {},
                subjectsByClass: (safeConfig.subjectsByClass && typeof safeConfig.subjectsByClass === 'object') ? safeConfig.subjectsByClass : {},
                hoursByClassSubject: (safeConfig.hoursByClassSubject && typeof safeConfig.hoursByClassSubject === 'object') ? safeConfig.hoursByClassSubject : {}
            }
        }
    });
    serverStateCache = nextState;
    try {
        localStorage.setItem(SCHOOL_DATA_KEY, JSON.stringify(nextState.schoolConfig));
    } catch {}
    if (syncToServer) {
        persistServerStateToCloud(nextState);
    }
}

/* ========================================
   7. СОТРУДНИКИ И РОЛИ
======================================== */

const ROLE_LABELS = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель', staff: 'Техперсонал' };
const LOCKED_DIRECTOR_ACCOUNT = { id: 'director-ruziev-soibjon', last_name: 'Рузиев', first_name: 'Соибжон', role: 'director', phone: '', password: 'admin123', loadSlots: [], load: 'Руководство школой' };

function normalizePersonKey(firstName, lastName) {
    return `${(firstName || '').trim().toLowerCase()}|${(lastName || '').trim().toLowerCase()}`.normalize('NFKC');
}

function isLockedDirector(person) {
    if (!person) return false;
    return person.id === LOCKED_DIRECTOR_ACCOUNT.id || (person.role === 'director' && normalizePersonKey(person.first_name, person.last_name) === normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name));
}

function getPreapprovedStaff() {
    try {
        const parsed = JSON.parse(localStorage.getItem(PREAPPROVED_STAFF_KEY));
        const list = Array.isArray(parsed) ? parsed : [];
        if (!list.some(acc => isLockedDirector(acc))) {
            list.unshift({ id: LOCKED_DIRECTOR_ACCOUNT.id, first_name: LOCKED_DIRECTOR_ACCOUNT.first_name, last_name: LOCKED_DIRECTOR_ACCOUNT.last_name, phone: LOCKED_DIRECTOR_ACCOUNT.phone, role: LOCKED_DIRECTOR_ACCOUNT.role, password: LOCKED_DIRECTOR_ACCOUNT.password });
            localStorage.setItem(PREAPPROVED_STAFF_KEY, JSON.stringify(list));
        }
        return list;
    } catch {
        return [{ id: LOCKED_DIRECTOR_ACCOUNT.id, first_name: LOCKED_DIRECTOR_ACCOUNT.first_name, last_name: LOCKED_DIRECTOR_ACCOUNT.last_name, phone: LOCKED_DIRECTOR_ACCOUNT.phone, role: LOCKED_DIRECTOR_ACCOUNT.role, password: LOCKED_DIRECTOR_ACCOUNT.password }];
    }
}

function savePreapprovedStaff(list) {
    const arr = Array.isArray(list) ? [...list] : [];
    if (!arr.some(acc => isLockedDirector(acc))) {
        arr.unshift({ id: LOCKED_DIRECTOR_ACCOUNT.id, first_name: LOCKED_DIRECTOR_ACCOUNT.first_name, last_name: LOCKED_DIRECTOR_ACCOUNT.last_name, phone: LOCKED_DIRECTOR_ACCOUNT.phone, role: LOCKED_DIRECTOR_ACCOUNT.role, password: LOCKED_DIRECTOR_ACCOUNT.password });
    }
    localStorage.setItem(PREAPPROVED_STAFF_KEY, JSON.stringify(arr));
}

let memoryExtraDbCache = null;

function getExtraSchoolDb() {
    const state = serverStateCache || getLocalFallbackState();
    return normalizeServerState({ payload: { extraDb: state.extraDb } }).extraDb;
}

function saveExtraSchoolDb(data, syncToCloud = true) {
    const current = serverStateCache || getLocalFallbackState();
    const nextState = normalizeServerState({
        payload: {
            ...current,
            extraDb: data
        }
    });
    serverStateCache = nextState;
    try {
        localStorage.setItem(SCHOOL_EXTRA_DB_KEY, JSON.stringify(nextState.extraDb));
    } catch {}
    if (syncToCloud) {
        persistServerStateToCloud(nextState);
    }
}
function getStaffRecordsByGroup(profile = null) {
    try {
        const extraDb = getExtraSchoolDb();
        const preapproved = getPreapprovedStaff();
        const staffList = Array.isArray(extraDb?.staffNotes) ? [...extraDb.staffNotes] : [];
        const deletedKeys = new Set(Array.isArray(extraDb?.deletedStaffKeys) ? extraDb.deletedStaffKeys : []);

        preapproved.forEach(acc => {
            if (!acc) return;
            const key = normalizePersonKey(acc.first_name, acc.last_name);
            if (!key || key === '|') return;
            if (deletedKeys.has(key) && !isLockedDirector(acc)) return;
            const idx = staffList.findIndex(item => (acc.id && item.id === acc.id) || normalizePersonKey(item.first_name, item.last_name) === key);
            if (idx === -1) {
                staffList.push({ id: acc.id, first_name: acc.first_name || '', last_name: acc.last_name || '', phone: acc.phone || '', role: acc.role || 'teacher', password: acc.password || '', homeroomClass: acc.homeroomClass || '', loadSlots: [], load: 'Не назначена' });
            }
        });

        const currentKey = profile ? normalizePersonKey(profile.first_name, profile.last_name) : '';
        const employeesRaw = staffList.filter(item => {
            if (!item || item.role === 'staff') return false;
            const itemKey = normalizePersonKey(item.first_name, item.last_name);
            if (profile?.id && item.id === profile.id) return false;
            if (currentKey && currentKey !== '|' && itemKey === currentKey) return false;
            return true;
        });
        const technicalRaw = staffList.filter(item => {
            if (!item || item.role !== 'staff') return false;
            const itemKey = normalizePersonKey(item.first_name, item.last_name);
            if (profile?.id && item.id === profile.id) return false;
            if (currentKey && currentKey !== '|' && itemKey === currentKey) return false;
            return true;
        });

        return { employees: employeesRaw, technicalStaff: technicalRaw };
    } catch { return { employees: [], technicalStaff: [] }; }
}

function getCurrentUserHrRecord(profile) {
    const user = profile || currentProfile;
    if (!user) return null;
    try {
        const extraDb = getExtraSchoolDb();
        const staffList = Array.isArray(extraDb?.staffNotes) ? extraDb.staffNotes : [];
        const targetKey = normalizePersonKey(user.first_name, user.last_name);
        return staffList.find(item => (user.id && item.id === user.id) || (targetKey && targetKey !== '|' && normalizePersonKey(item.first_name, item.last_name) === targetKey)) || null;
    } catch { return null; }
}

function getAssignedDataForCurrentUser(profile) {
    const hr = getCurrentUserHrRecord(profile);
    return { loadSlots: hr?.loadSlots || [], homeroomClass: hr?.homeroomClass || '' };
}

function renderMinimalPersonCard(person) {
    const roleTitle = ROLE_LABELS[person.role] || person.role || 'Сотрудник';
    const fullName = `${person.last_name || ''} ${person.first_name || ''}`.trim() || person.name || 'Без имени';
    const phone = (person.phone || '').trim();
    const telHref = phone ? `tel:${phone.replace(/[^+\d]/g, '')}` : '';
    return `
        <div class="db-row-item" style="padding:12px 14px; display:grid; grid-template-columns:1.4fr 1fr 1fr; align-items:center; gap:12px;">
            <strong style="font-size:14px; color:#f8fafc;">${fullName}</strong>
            <div>${phone && telHref ? `<a href="${telHref}" style="color:#60a5fa; text-decoration:none; border-bottom:1px dashed #60a5fa; font-size:13px; font-weight:500;">${phone}</a>` : `<span style="color:#94a3b8; font-size:12px;">Телефон не указан</span>`}</div>
            <span style="font-size:13px; color:#93c5fd; text-align:right;">${roleTitle}</span>
        </div>
    `;
}

/* ========================================
   8. ЖУРНАЛ
======================================== */

const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
let currentDate = new Date();
let currentMonth = currentDate.getMonth();
let currentYear = currentDate.getFullYear();
let daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

function getJournalAssignmentsForCurrentUser(profile) {
    const data = getAssignedDataForCurrentUser(profile);
    const classMap = new Map();
    data.loadSlots.forEach(slot => {
        const parts = String(slot).split('•').map(p => p.trim());
        const cls = parts[0] || '';
        const subj = parts[1] || '';
        const hrsMatch = String(slot).match(/•\s*(\d+)\s*ч$/);
        const hrs = hrsMatch ? `${hrsMatch[1]} ч` : '';
        if (!cls) return;
        if (!classMap.has(cls)) classMap.set(cls, { className: cls, subjects: [] });
        const entry = classMap.get(cls);
        if (subj && !entry.subjects.some(s => s.name === subj)) entry.subjects.push({ name: subj, hoursLabel: hrs });
    });
    return Array.from(classMap.values());
}

function getAllSchoolClassJournalOptions() {
    const config = getSchoolDatabaseConfig();
    const options = [];
    Object.entries(config.lettersByGrade || {}).forEach(([grade, letters]) => {
        (Array.isArray(letters) ? letters : []).forEach(letter => {
            const className = `${grade}-${letter}`;
            const byClass = config.subjectsByClass && Array.isArray(config.subjectsByClass[className]) && config.subjectsByClass[className].length > 0
                ? config.subjectsByClass[className]
                : (config.subjectsByGrade[Number(grade)] || []);
            options.push({
                className,
                subjects: byClass.map(name => ({ name, hoursLabel: '' }))
            });
        });
    });
    return options;
}

function getJournalEntriesByMode(profile, mode = 'assigned') {
    const hr = getCurrentUserHrRecord(profile);
    const homeroomClass = String(hr?.homeroomClass || profile?.homeroom_class || '').trim();
    const isAdminRole = profile?.role === 'director' || profile?.role === 'deputy';

    if (mode === 'all') {
        return getAllSchoolClassJournalOptions();
    }

    if (mode === 'homeroom') {
        if (!homeroomClass) return [];
        const allOptions = getAllSchoolClassJournalOptions();
        const found = allOptions.find(item => item.className === homeroomClass);
        return found ? [found] : [{ className: homeroomClass, subjects: [] }];
    }

    const assigned = getJournalAssignmentsForCurrentUser(profile);
    if (assigned.length > 0) return assigned;
    if (isAdminRole) return getAllSchoolClassJournalOptions();
    return [];
}

function ensureJournalHybridButtons(profile, activeMode, onModeSelect) {
    const journalEl = document.getElementById('journalScreen');
    if (!journalEl) return;
    const headerEl = journalEl.querySelector('.main-menu-header');
    if (!headerEl) return;

    let bar = headerEl.querySelector('#hybridJournalModeBar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'hybridJournalModeBar';
        bar.style.cssText = 'display:flex; align-items:center; gap:8px; flex-wrap:wrap;';
        const monthBox = headerEl.querySelector('#journalMonthTitle')?.parentElement;
        if (monthBox) headerEl.insertBefore(bar, monthBox);
        else headerEl.appendChild(bar);
    }

    const hr = getCurrentUserHrRecord(profile);
    const homeroomClass = String(hr?.homeroomClass || profile?.homeroom_class || '').trim();
    const isAdminRole = profile?.role === 'director' || profile?.role === 'deputy';

    const buttons = [];
    if (isAdminRole) {
        buttons.push({ mode: 'all', label: 'Журналы всех классов' });
    } else {
        buttons.push({ mode: 'assigned', label: 'Журналы моих предметов' });
    }
    if (homeroomClass) {
        buttons.push({ mode: 'homeroom', label: `Мой класс (${homeroomClass})` });
    }

    bar.innerHTML = buttons.map(b => `
        <button type="button" class="hybrid-journal-action-btn ${activeMode === b.mode ? 'active' : ''}" data-jmode="${b.mode}" style="${activeMode === b.mode ? 'background:#2563eb; color:#ffffff; border-color:#60a5fa;' : ''}">
            ${b.label}
        </button>
    `).join('');

    bar.querySelectorAll('[data-jmode]').forEach(btn => {
        btn.addEventListener('click', () => {
            onModeSelect(btn.dataset.jmode);
        });
    });
}

function openJournalScreen(preferredMode = null) {
    const mainMenu = document.getElementById('mainMenuScreen');
    const journal = document.getElementById('journalScreen');
    if (mainMenu) mainMenu.hidden = true;
    if (journal) journal.hidden = false;
    localStorage.setItem(CURRENT_SCREEN_KEY, 'journal');
    localStorage.removeItem(LAST_OPENED_MODAL_KEY);

    const backBtn = document.getElementById('backFromJournal');
    if (backBtn) {
        backBtn.onclick = () => {
            if (journal) journal.hidden = true;
            if (mainMenu) mainMenu.hidden = false;
            localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
        };
    }

    const hr = getCurrentUserHrRecord(currentProfile);
    const homeroomClass = String(hr?.homeroomClass || currentProfile?.homeroom_class || '').trim();
    const isAdminRole = currentProfile?.role === 'director' || currentProfile?.role === 'deputy';

    let currentMode = preferredMode || (isAdminRole ? 'all' : 'assigned');
    const journalClassSelect = document.getElementById('journalClass');
    const journalSubjectSelect = document.getElementById('journalSubject');

    const applyModeToSelectors = (mode) => {
        currentMode = mode;
        ensureJournalHybridButtons(currentProfile, currentMode, (nextMode) => {
            if (nextMode === 'homeroom' && homeroomClass) {
                openMyClassJournal(homeroomClass);
                return;
            }
            applyModeToSelectors(nextMode);
        });

        const entries = getJournalEntriesByMode(currentProfile, currentMode);
        if (journalClassSelect) {
            journalClassSelect.innerHTML = '';
            entries.forEach(item => {
                const opt = document.createElement('option');
                opt.value = item.className;
                opt.textContent = item.className;
                journalClassSelect.appendChild(opt);
            });
            if (entries.length === 0) {
                const opt = document.createElement('option');
                opt.value = '';
                opt.textContent = currentMode === 'homeroom' ? 'Нет классного руководства' : 'Нет назначенных классов';
                journalClassSelect.appendChild(opt);
            }
        }

        const refreshSubjects = () => {
            if (!journalSubjectSelect) return;
            const selectedClass = journalClassSelect ? journalClassSelect.value : '';
            const classObj = entries.find(a => a.className === selectedClass);

            journalSubjectSelect.innerHTML = '';
            if (classObj && classObj.subjects.length > 0) {
                classObj.subjects.forEach(subj => {
                    const opt = document.createElement('option');
                    opt.value = subj.name;
                    opt.textContent = subj.name;
                    journalSubjectSelect.appendChild(opt);
                });
            } else {
                const opt = document.createElement('option');
                opt.value = '';
                opt.textContent = 'Нет предметов';
                journalSubjectSelect.appendChild(opt);
            }
            loadJournal();
        };

        if (journalClassSelect) journalClassSelect.onchange = refreshSubjects;
        if (journalSubjectSelect) journalSubjectSelect.onchange = () => loadJournal();
        refreshSubjects();
    };

    const prevBtn = document.getElementById('prevMonthBtn');
    const nextBtn = document.getElementById('nextMonthBtn');

    if (prevBtn) {
        prevBtn.onclick = () => {
            currentMonth--;
            if (currentMonth < 0) {
                currentMonth = 11;
                currentYear--;
            }
            daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
            loadJournal();
        };
    }

    if (nextBtn) {
        nextBtn.onclick = () => {
            currentMonth++;
            if (currentMonth > 11) {
                currentMonth = 0;
                currentYear++;
            }
            daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
            loadJournal();
        };
    }

    applyModeToSelectors(currentMode);
}
function openGradeMenu(cell, studentId, subject, className, dateStr, onUpdate) {
    document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());

    const menu = document.createElement('div');
    menu.className = 'grade-dropdown';
    
    const grades = ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', 'Н'];
    const colors = { '10':'yellow', '9':'yellow', '8':'green', '7':'green', '6':'pink', '5':'pink', '4':'pink', '3':'red', '2':'red', '1':'red', 'Н':'absent' };

    grades.forEach(g => {
        const opt = document.createElement('div');
        opt.className = `grade-option grade-${colors[g]}`;
        opt.textContent = g;
        
        opt.addEventListener('click', async (e) => {
            e.stopPropagation();
            
            // Сохраняем в Supabase
            const { error } = await supabaseClient
                .from('journal')
                .upsert({ 
                    student_id: studentId, 
                    subject: subject, 
                    class_name: className, 
                    date: dateStr, 
                    value: g 
                }, { onConflict: 'student_id, subject, class_name, date' });
                
            if (error) {
                console.error("Ошибка сохранения:", error);
                showToast("Не удалось сохранить оценку: " + error.message);
                return;
            }

            cell.textContent = g;
            cell.setAttribute('data-val', g);
            menu.remove();
            onUpdate();
        });
        menu.appendChild(opt);
    });

    // Кнопка очистки
    const clearOpt = document.createElement('div');
    clearOpt.className = 'grade-option';
    clearOpt.style.color = '#94a3b8';
    clearOpt.style.fontSize = '12px';
    clearOpt.textContent = '✖ Очистить';
    clearOpt.addEventListener('click', async (e) => {
        e.stopPropagation();
        
        const { error } = await supabaseClient
            .from('journal')
            .delete()
            .eq('student_id', studentId)
            .eq('subject', subject)
            .eq('class_name', className)
            .eq('date', dateStr);

        if (error) {
            console.error("Ошибка удаления:", error);
            showToast("Не удалось удалить оценку: " + error.message);
            return;
        }

        cell.textContent = '';
        cell.removeAttribute('data-val');
        menu.remove();
        onUpdate();
    });
    menu.appendChild(clearOpt);

    document.body.appendChild(menu);
    const rect = cell.getBoundingClientRect();
    menu.style.top = `${rect.bottom + window.scrollY}px`;
    menu.style.left = `${rect.left + window.scrollX}px`;
}

// Закрытие меню при клике вне
document.addEventListener('click', (e) => {
    if (!e.target.closest('.grade-dropdown') && 
        !e.target.closest('.journal-cell') && 
        !e.target.closest('.admin-journal-cell')) {
        document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());
    }
});
async function loadJournal() {
    if (!journalMonthTitle || !journalHeadRow || !journalBody) return;
    document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());
    journalMonthTitle.textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
    daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    const selectedClass = journalClass ? journalClass.value : '';
    const selectedSubject = journalSubject ? journalSubject.value : '';
    currentStudents = [];

    if (!selectedClass || !selectedSubject) {
        journalHeadRow.innerHTML = '<th style="padding: 12px 15px; border-bottom: 1px solid rgba(255,255,255,0.1);">Ученик</th>';
        journalBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 30px; color: #94a3b8;">Выберите класс и предмет.</td></tr>';
        return;
    }

    journalBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 30px; color: #94a3b8;">Загрузка оценок...</td></tr>';

    const { data: students } = await supabaseClient.from('students').select('*').eq('class_name', selectedClass).order('last_name');
    currentStudents = students || [];

   const startDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;
    const endDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
    const { data: journalData } = await supabaseClient.from('journal').select('*').eq('class_name', selectedClass).eq('subject', selectedSubject).gte('date', startDate).lte('date', endDate);
    const { data: monthAllSubjectsJournal } = await supabaseClient.from('journal').select('*').eq('class_name', selectedClass).gte('date', startDate).lte('date', endDate);

    while (journalHeadRow.children.length > 1) journalHeadRow.removeChild(journalHeadRow.lastChild);
    const validDays = [];
    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(currentYear, currentMonth, day);
        if (date.getDay() === 0) continue; // Воскресенье - выходной
        validDays.push(day);
        const th = document.createElement('th');
        th.className = 'journal-day-header';
        th.textContent = day;
        journalHeadRow.appendChild(th);
    }
    const thAbsent = document.createElement('th');
    thAbsent.style.padding = '12px 15px';
    thAbsent.textContent = 'Н (всего)';
    journalHeadRow.appendChild(thAbsent);

    journalBody.innerHTML = '';
    if (currentStudents.length === 0) {
        journalBody.innerHTML = `<tr><td colspan="${validDays.length + 2}" style="text-align:center; padding: 30px; color: #94a3b8;">В классе ${selectedClass} пока нет учеников.</td></tr>`;
        return;
    }

    currentStudents.forEach(student => {
        const tr = document.createElement('tr');
        const nameTd = document.createElement('td');
        const studentMonthRecs = (monthAllSubjectsJournal || []).filter(j => String(j.student_id) === String(student.id));
        const absentTotalMonth = studentMonthRecs.filter(j => String(j.value || '').trim().toUpperCase() === 'Н').length;
        const lowCountMonth = studentMonthRecs.filter(j => {
            const n = Number(String(j.value || '').trim());
            return String(j.value || '').trim() !== '' && !Number.isNaN(n) && n < PARENT_LOW_GRADE_THRESHOLD;
        }).length;
        const riskBadge = (absentTotalMonth >= 3 || lowCountMonth >= 3)
            ? ` <span style="margin-left:6px; font-size:11px; color:#fca5a5; background:rgba(239,68,68,0.16); padding:2px 6px; border-radius:6px;">⚠ Н:${absentTotalMonth} / низк:${lowCountMonth}</span>`
            : '';
        nameTd.innerHTML = `<strong>${student.last_name}</strong> ${student.first_name}${riskBadge}`;
        nameTd.style.cssText = 'position:sticky; left:0; background:#101827; z-index:5; padding:12px 15px;';
        tr.appendChild(nameTd);

                        let absentCount = 0;
        validDays.forEach(day => {
            const td = document.createElement('td');
            td.className = 'journal-cell';
            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            
            // Проверяем, сегодня ли этот день
            const today = new Date();
            const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
            const isToday = (dateStr === todayStr);
            
            // Если это не сегодня и не директор — блокируем
            const isLocked = !isToday && currentProfile?.role !== 'director';
            
            if (isLocked) td.classList.add('day-locked-cell');
            
            const record = (journalData || []).find(j =>
                String(j.student_id) === String(student.id) &&
                j.date === dateStr &&
                String(j.class_name || '') === String(selectedClass) &&
                String(j.subject || '') === String(selectedSubject)
            );
            const savedValue = record ? record.value : '';
            td.textContent = savedValue;
            td.removeAttribute('data-val');
            if (savedValue) {
                td.setAttribute('data-val', savedValue);
                if (savedValue === 'Н') absentCount++;
            }

            td.addEventListener('click', (e) => {
                e.stopPropagation();
                if (isLocked) {
                    showToast('Можно редактировать только сегодняшний день');
                    return;
                }
                openGradeMenu(td, student.id, selectedSubject, selectedClass, dateStr, () => {
                    let newCount = 0;
                    tr.querySelectorAll('.journal-cell').forEach(c => {
                        if (c.getAttribute('data-val') === 'Н') newCount++;
                    });
                    tr.querySelector('.absent-total').textContent = newCount;
                });
            });

            tr.appendChild(td);
        });

        const absentTd = document.createElement('td');
        absentTd.className = 'absent-total';
        absentTd.textContent = absentCount;
        absentTd.style.cssText = 'padding:12px 15px; font-weight:bold; color:#fca5a5; background:rgba(239,68,68,0.05);';
        tr.appendChild(absentTd);
        journalBody.appendChild(tr);
    });
}

/* ========================================
   9. АВТОРИЗАЦИЯ
======================================== */

function setAuthMode(mode) {
    authMode = 'login';
    if (document.getElementById('loginTab')) document.getElementById('loginTab').classList.add('active');
    if (document.getElementById('registerTab')) document.getElementById('registerTab').hidden = true;
    nameField.hidden = false;
    surnameField.hidden = false;
    if (phoneField) phoneField.hidden = true;
    if (loginOptions) loginOptions.hidden = false;
    profileSuggestions.hidden = true;
    authName.required = true;
    authSurname.required = true;
    authPassword.minLength = 2;
    authSubmit.innerHTML = 'Войти в систему <span>→</span>';
    authPassword.value = '';
    if (authPhone) authPhone.value = '';
}

async function checkDirectorAvailability() {
    const { data, error } = await supabaseClient.rpc('director_slot_available');
    return error ? true : Boolean(data);
}

async function loadUserProfile(userId) {
    const { data, error } = await supabaseClient.from('profiles').select('*').eq('id', userId);
    if (error || !data || data.length === 0) return null;
    currentProfile = data[0];
    return currentProfile;
}

async function loginUser() {
    const firstName = authName.value.trim();
    const lastName = authSurname.value.trim();
    const password = authPassword.value;
    if (!firstName || !lastName || !password) return showToast('Заполни имя, фамилию и пароль');

    let profile = null;
    
    // 1. Сначала ищем в Supabase (это надежнее)
    const { data, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('first_name', firstName)
        .eq('last_name', lastName)
        .eq('password', password)
        .maybeSingle();

    if (data) {
        profile = data;
        // Обновляем локальную базу для этого устройства
        const extraDb = getExtraSchoolDb();
        const targetKey = normalizePersonKey(profile.first_name, profile.last_name);
        const idx = extraDb.staffNotes.findIndex(s => normalizePersonKey(s.first_name, s.last_name) === targetKey);
        
        if (idx >= 0) {
            extraDb.staffNotes[idx].loadSlots = profile.load_slots || [];
            extraDb.staffNotes[idx].homeroomClass = profile.homeroom_class || '';
            saveExtraSchoolDb(extraDb);
        } else {
            extraDb.staffNotes.push({
                id: profile.id,
                first_name: profile.first_name,
                last_name: profile.last_name,
                phone: profile.phone || '',
                role: profile.role || 'teacher',
                password: profile.password || '',
                homeroomClass: profile.homeroom_class || '',
                loadSlots: profile.load_slots || [],
                load: 'Не назначена'
            });
            saveExtraSchoolDb(extraDb);
        }
    } else {
        // 2. Если в Supabase нет, проверяем локальные предодобренные аккаунты
        const extraDb = getExtraSchoolDb();
        const preapproved = getPreapprovedStaff();
        const targetKey = normalizePersonKey(firstName, lastName);
        
        const matched = [...preapproved, ...(extraDb?.staffNotes || [])].find(acc => {
            if (!acc || !acc.password) return false;
            if (String(acc.password).trim() !== password.trim()) return false;
            const accKey = normalizePersonKey(acc.first_name, acc.last_name);
            return accKey === targetKey || normalizePersonKey(acc.last_name, acc.first_name) === targetKey;
        });

        if (matched) {
            profile = { 
                id: matched.id || ('hr-' + Date.now()), 
                first_name: matched.first_name, 
                last_name: matched.last_name, 
                phone: matched.phone || '', 
                role: matched.role === 'director' ? 'director' : (matched.role || 'teacher') 
            };
        }
    }

    if (!profile) return showToast('Неверное имя, фамилия или пароль');
    
    currentProfile = profile;
    localStorage.setItem(SESSION_NAME_KEY, profile.last_name + ' ' + profile.first_name);
    
    await promptSaveProfile(profile, password);

    showToast('Вход выполнен успешно');
    showMainMenu(profile);
}

authForm.addEventListener('submit', async event => {
    event.preventDefault();
    authSubmit.disabled = true;
    const originalText = authSubmit.innerHTML;
    authSubmit.textContent = 'Подождите...';
    try {
        await loginUser();
    } catch (error) {
        console.error('Ошибка:', error);
        showToast('Не удалось связаться с сервером');
    } finally {
        authSubmit.disabled = false;
        authSubmit.innerHTML = originalText;
    }
});

/* ========================================
   10. МЕНЮ И ВОССТАНОВЛЕНИЕ СЕССИИ
======================================== */

function renderMenuByRole(role) {
    const tilesGrid = document.getElementById('tilesGrid');
    if (!tilesGrid) return;
    
    const canEditDb = role === 'director' || role === 'deputy';

    const scheduleAction = () => showToast('Расписание станет доступно после внесения изменений администрацией');
    const colleaguesAction = () => openColleaguesModal();

    const CAMERA_BUILDINGS = [
        '1 Корпус',
        '2 Корпус',
        '3 Корпус',
        'Корпус для начальных классов',
        'корпус с баскетбольным и актовым залом'
    ];

    function getCameraStreamsByBuilding() {
        const extraDb = getExtraSchoolDb();
        return (extraDb && typeof extraDb.cameraStreamsByBuilding === 'object' && extraDb.cameraStreamsByBuilding)
            ? extraDb.cameraStreamsByBuilding
            : {};
    }

    function saveCameraStreamsByBuilding(streamsMap) {
        const extraDb = getExtraSchoolDb();
        const nextExtra = {
            ...extraDb,
            cameraStreamsByBuilding: streamsMap
        };
        saveExtraSchoolDb(nextExtra);
    }

    function renderCameraPlayerCard(cam, idx, buildingName, onRemove) {
        const src = String(cam.url || '').trim();
        const isHls = src.toLowerCase().includes('.m3u8');
        const mediaHtml = !src
            ? `<div style="padding:24px; text-align:center; color:#94a3b8; font-size:13px; background:rgba(15,23,42,0.7); border-radius:10px;">Ссылка на поток камеры не указана</div>`
            : isHls
                ? `<video src="${src.replace(/"/g, '&quot;')}" controls autoplay playsinline muted style="width:100%; max-height:260px; border-radius:10px; background:#020617;"></video>`
                : `<iframe src="${src.replace(/"/g, '&quot;')}" allow="autoplay; fullscreen" allowfullscreen style="width:100%; height:240px; border:none; border-radius:10px; background:#020617;"></iframe>`;

        return `
            <div class="db-row-item" style="flex-direction:column; align-items:stretch; gap:10px; padding:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                    <div>
                        <strong style="color:#f8fafc; font-size:15px;">${(cam.title || `Камера ${idx + 1}`).replace(/</g, '&lt;')}</strong>
                        <div style="font-size:12px; color:#93c5fd;">${buildingName} • Онлайн-поток</div>
                    </div>
                    <button type="button" class="db-danger-btn" data-del-cam="${idx}">Удалить</button>
                </div>
                ${mediaHtml}
            </div>
        `;
    }

    function openBuildingCamerasModal(buildingName) {
        document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

        const screen = document.createElement('div');
        screen.className = 'db-screen-overlay';
        screen.innerHTML = `
            <div class="db-screen-header">
                <div style="display:flex; align-items:center; gap:14px;">
                    <button type="button" class="back-button" id="backToCamerasBuildingsBtn" style="margin:0;"><span>←</span> Назад</button>
                    <h1 style="margin:0; font-size:22px;">${buildingName}</h1>
                </div>
                <span class="db-badge">Запись на ПК школы • Онлайн-просмотр</span>
            </div>

            <div class="db-card" style="margin-bottom:18px;">
                <h3 class="db-card-title">Добавить камеру в раздел</h3>
                <div class="db-inline-form" style="margin-top:0;">
                    <input type="text" id="newCamTitleInput" class="db-inline-input" placeholder="Название камеры (например: Вход / Коридор)">
                    <input type="text" id="newCamUrlInput" class="db-inline-input" placeholder="Ссылка потока (WebRTC / HLS .m3u8 / плеер)">
                    <button type="button" class="class-btn-primary" id="addCamBtn" style="flex:0 0 auto; padding:0 18px;">Добавить</button>
                </div>
            </div>

            <div id="buildingCamerasList" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:14px;"></div>
        `;
        document.body.appendChild(screen);

        const listEl = screen.querySelector('#buildingCamerasList');

        const renderCameras = () => {
            const streamsMap = getCameraStreamsByBuilding();
            const cams = Array.isArray(streamsMap[buildingName]) ? streamsMap[buildingName] : [];

            if (cams.length === 0) {
                listEl.innerHTML = `<div class="db-card"><p style="color:#94a3b8; margin:0;">В разделе «${buildingName}» пока нет добавленных камер.</p></div>`;
                return;
            }

            listEl.innerHTML = cams.map((cam, idx) => renderCameraPlayerCard(cam, idx, buildingName)).join('');
            listEl.querySelectorAll('[data-del-cam]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const delIdx = Number(btn.dataset.delCam);
                    showCustomConfirm('Удалить камеру из этого раздела?', () => {
                        const updatedMap = { ...getCameraStreamsByBuilding() };
                        const nextList = [...(updatedMap[buildingName] || [])];
                        nextList.splice(delIdx, 1);
                        updatedMap[buildingName] = nextList;
                        saveCameraStreamsByBuilding(updatedMap);
                        showToast('Камера удалена');
                        renderCameras();
                    });
                });
            });
        };

        screen.querySelector('#addCamBtn')?.addEventListener('click', () => {
            const titleInput = screen.querySelector('#newCamTitleInput');
            const urlInput = screen.querySelector('#newCamUrlInput');
            const title = (titleInput?.value || '').trim();
            const url = (urlInput?.value || '').trim();
            if (!url) return showToast('Введите ссылку на поток камеры');

            const updatedMap = { ...getCameraStreamsByBuilding() };
            const nextList = Array.isArray(updatedMap[buildingName]) ? [...updatedMap[buildingName]] : [];
            nextList.push({
                id: 'cam-' + Date.now(),
                title: title || `Камера ${nextList.length + 1}`,
                url
            });
            updatedMap[buildingName] = nextList;
            saveCameraStreamsByBuilding(updatedMap);
            if (titleInput) titleInput.value = '';
            if (urlInput) urlInput.value = '';
            showToast('Камера добавлена');
            renderCameras();
        });

        screen.querySelector('#backToCamerasBuildingsBtn')?.addEventListener('click', () => {
            screen.remove();
            camerasAction();
        });

        renderCameras();
    }

    const camerasAction = () => {
        document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

        const streamsMap = getCameraStreamsByBuilding();
        const screen = document.createElement('div');
        screen.className = 'db-screen-overlay';
        screen.innerHTML = `
            <div class="db-screen-header">
                <div style="display:flex; align-items:center; gap:14px;">
                    <button type="button" class="back-button" id="closeCamerasScreenBtn" style="margin:0;"><span>←</span> Назад</button>
                    <h1 style="margin:0; font-size:24px;">Камеры наблюдения</h1>
                </div>
                <span class="db-badge">Архив — ПК школы • Просмотр онлайн</span>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:16px;">
                ${CAMERA_BUILDINGS.map(bName => {
                    const count = Array.isArray(streamsMap[bName]) ? streamsMap[bName].length : 0;
                    return `
                        <button type="button" class="menu-tile" data-open-building="${bName.replace(/"/g, '&quot;')}" style="display:flex; flex-direction:column; gap:8px;">
                            <span>${bName}</span>
                            <span style="font-size:12px; color:#93c5fd; font-weight:500;">Камер: ${count}</span>
                        </button>
                    `;
                }).join('')}
            </div>
        `;
        document.body.appendChild(screen);

        screen.querySelectorAll('[data-open-building]').forEach(btn => {
            btn.addEventListener('click', () => {
                openBuildingCamerasModal(btn.dataset.openBuilding);
            });
        });

        screen.querySelector('#closeCamerasScreenBtn')?.addEventListener('click', () => screen.remove());
    };

   const hrRecord = getCurrentUserHrRecord(currentProfile);
    const homeroomClass = String(hrRecord?.homeroomClass || currentProfile?.homeroom_class || '').trim();
    const journalLabel = (role === 'director' || role === 'deputy')
        ? (homeroomClass ? `Журналы (все / ${homeroomClass})` : 'Журналы всех классов')
        : (homeroomClass ? `Журналы (${homeroomClass})` : 'Журналы');
    const journalAction = () => {
        if ((role === 'director' || role === 'deputy') && homeroomClass) {
            openJournalScreen('all');
            return;
        }
        openJournalScreen(homeroomClass ? 'homeroom' : 'assigned');
    };

    const tilesByRole = {
        director: [
            { label: journalLabel, sub: homeroomClass ? `Все классы + кл. рук. ${homeroomClass}` : 'Все классы гимназии', action: journalAction },
            { label: 'Список сотрудников', sub: 'Кадры и контакты', action: () => openStaffListModal('director') },
            { label: 'Список учащихся', sub: 'По классам и группам', action: () => openStudentsListModal() },
            { label: 'Список родителей', sub: 'Опекуны и связь', action: () => openParentsListModal() },
            { label: 'Моя нагрузка', sub: 'Часы и предметы', action: () => openMyLoadModal() },
            { label: 'Мой класс', sub: homeroomClass ? `Класс ${homeroomClass}` : 'Классное руководство', action: () => openMyClassModal() },
            { label: 'Отчеты', sub: 'Риски и сводка', action: () => openAdminReportsModal(role) },
            { label: 'Расписание', sub: 'Учебный график', action: scheduleAction },
            { label: 'Замены', sub: 'Оперативные замены', action: () => showToast('Раздел «Замены» скоро появится') },
            { label: 'Заявки', sub: 'Обращения', action: () => showToast('Раздел «Заявки» скоро появится') },
            { label: 'Камеры наблюдения', sub: 'Онлайн-потоки', action: camerasAction },
            { label: 'База данных', sub: 'Настройка школы', action: () => openDatabaseModal(canEditDb) }
        ],
        deputy: [
            { label: journalLabel, sub: homeroomClass ? `Все классы + кл. рук. ${homeroomClass}` : 'Все классы гимназии', action: journalAction },
            { label: 'Список сотрудников', sub: 'Кадры и контакты', action: () => openStaffListModal('deputy') },
            { label: 'Список учащихся', sub: 'По классам и группам', action: () => openStudentsListModal() },
            { label: 'Моя нагрузка', sub: 'Часы и предметы', action: () => openMyLoadModal() },
            { label: 'Мой класс', sub: homeroomClass ? `Класс ${homeroomClass}` : 'Классное руководство', action: () => openMyClassModal() },
            { label: 'Расписание', sub: 'Учебный график', action: scheduleAction },
            { label: 'Замены', sub: 'Оперативные замены', action: () => showToast('Раздел «Замены» скоро появится') },
            { label: 'Отчеты', sub: 'Сводка по классам', action: () => showToast('Раздел «Отчеты» скоро появится') },
            { label: 'Камеры наблюдения', sub: 'Онлайн-потоки', action: camerasAction },
            { label: 'База данных', sub: 'Настройка школы', action: () => openDatabaseModal(canEditDb) }
        ],
        teacher: [
            { label: 'Журналы', sub: homeroomClass ? `Предметы и класс ${homeroomClass}` : 'Мои предметы', action: () => openJournalScreen('assigned') },
            { label: 'Моя нагрузка', sub: 'Часы и предметы', action: () => openMyLoadModal() },
            { label: 'Мой класс', sub: homeroomClass ? `Класс ${homeroomClass}` : 'Классное руководство', action: () => openMyClassModal() },
            { label: 'Расписание', sub: 'Учебный график', action: scheduleAction },
            { label: 'Мои коллеги', sub: 'Контакты сотрудников', action: colleaguesAction },
            { label: 'База знаний', sub: 'Материалы и регламенты', action: () => showToast('Раздел «База знаний» скоро появится') }
        ],
        staff: [
            { label: 'Моя нагрузка', sub: 'Назначение', action: () => openMyLoadModal() },
            { label: 'Мой класс', sub: homeroomClass ? `Класс ${homeroomClass}` : 'Классное руководство', action: () => openMyClassModal() },
            { label: 'Мои коллеги', sub: 'Контакты сотрудников', action: colleaguesAction }
        ]
    };

    const items = tilesByRole[role] || tilesByRole.teacher;
    tilesGrid.innerHTML = '';
    items.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hybrid-menu-btn';
        btn.innerHTML = `
            <div>
                <span class="hybrid-menu-btn__title">${item.label}</span>
                ${item.sub ? `<span class="hybrid-menu-btn__sub">${item.sub}</span>` : ''}
            </div>
            <span class="hybrid-menu-btn__arrow">→</span>
        `;
        btn.addEventListener('click', item.action);
        tilesGrid.appendChild(btn);
    });
}

async function restoreSession() {
    if (loadingScreen) loadingScreen.style.display = 'none';

    await syncServerStateFromCloud(true);

    const savedName = localStorage.getItem(SESSION_NAME_KEY);
    if (!savedName) {
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = true;
        return;
    }

    const nameParts = savedName.trim().split(/\s+/);
    const savedLastName = nameParts[0] || '';
    const savedFirstName = nameParts.slice(1).join(' ') || '';
    await syncServerStateFromCloud(true);

    const { data, error } = await supabaseClient.from('profiles').select('*').eq('first_name', savedFirstName).eq('last_name', savedLastName);
    if (error || !data || data.length === 0) {
        localStorage.removeItem(SESSION_NAME_KEY);
        if (loadingScreen) loadingScreen.style.display = 'none';
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = true;
        return;
    }

    currentProfile = data[0];
    const savedScreen = localStorage.getItem(CURRENT_SCREEN_KEY);
    if (loadingScreen) loadingScreen.style.display = 'none';
    
        if (savedScreen === 'journal') {
        welcomeScreen.hidden = true;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = false;
        openJournalScreen();
    } else if (savedScreen === 'admin_journal') {
        const savedAdmin = localStorage.getItem('school_admin_journal');
        if (savedAdmin) {
            try {
                const { className, subject } = JSON.parse(savedAdmin);
                welcomeScreen.hidden = true;
                authScreen.hidden = true;
                mainMenuScreen.hidden = true;
                journalScreen.hidden = true;
                if (typeof openAdminJournal === 'function') {
                    openAdminJournal(className, subject);
                } else {
                    showMainMenu(currentProfile);
                }
            } catch {
                showMainMenu(currentProfile);
            }
        } else {
            showMainMenu(currentProfile);
        }
    } else {
        showMainMenu(currentProfile);
    }
}

/* ========================================
   11. ДОПОЛНИТЕЛЬНЫЕ ФУНКЦИИ (МОДАЛКИ)
======================================== */

async function openMyLoadModal() {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    
    // Обновляем данные из Supabase перед показом
    if (currentProfile) {
        const { data: freshData } = await supabaseClient
            .from('profiles')
            .select('load_slots, homeroom_class')
            .eq('id', currentProfile.id)
            .maybeSingle();
            
        if (freshData) {
            currentProfile.load_slots = freshData.load_slots || [];
            currentProfile.homeroom_class = freshData.homeroom_class || '';
            
            // Обновляем локальную базу
            const extraDb = getExtraSchoolDb();
            const targetKey = normalizePersonKey(currentProfile.first_name, currentProfile.last_name);
            const idx = extraDb.staffNotes.findIndex(s => normalizePersonKey(s.first_name, s.last_name) === targetKey);
            if (idx >= 0) {
                extraDb.staffNotes[idx].loadSlots = currentProfile.load_slots;
                extraDb.staffNotes[idx].homeroomClass = currentProfile.homeroom_class;
                saveExtraSchoolDb(extraDb);
            }
        }
    }

    const hrRecord = getCurrentUserHrRecord(currentProfile);
    const loadSlots = hrRecord?.loadSlots || [];
    const homeroomClass = hrRecord?.homeroomClass || '';

    const classMap = {};
    let totalHours = 0;

    loadSlots.forEach(slot => {
        const parts = String(slot).split('•').map(p => p.trim());
        const cls = parts[0] || '—';
        const subj = parts[1] || '—';
        const hrsStr = parts[2] || '0ч';
        const hrsNum = parseInt(hrsStr.replace(/\D/g, ''), 10) || 0;

        if (!classMap[cls]) classMap[cls] = { subjects: [], hours: 0 };
        classMap[cls].subjects.push({ name: subj, hours: hrsNum });
        classMap[cls].hours += hrsNum;
        totalHours += hrsNum;
    });

    const sortedClasses = Object.keys(classMap).sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));

    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
        <div class="db-screen-header" style="margin-bottom: 20px;">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeMyLoadBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Моя нагрузка</h1>
            </div>
           <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                <button type="button" class="class-btn-primary" id="openJournalFromMyLoadBtn" style="flex:0 0 auto; height:40px; padding:0 18px;">
                    Журнал
                </button>
                <div style="background: rgba(59, 130, 246, 0.15); border: 1px solid rgba(96, 165, 250, 0.3); padding: 8px 16px; border-radius: 10px; color: #93c5fd; font-weight: 600;">
                    Всего часов: ${totalHours + (homeroomClass ? 1 : 0)} ч
                </div>
            </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px;">
            ${homeroomClass ? `
                <div style="background: linear-gradient(135deg, rgba(59, 130, 246, 0.15), rgba(37, 99, 235, 0.1)); border: 1px solid rgba(96, 165, 250, 0.3); border-radius: 14px; padding: 16px; grid-column: 1 / -1;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <strong style="color:#60a5fa; font-size:16px; display:flex; align-items:center; gap:8px;">
                            <span>👑</span> Классное руководство
                        </strong>
                        <span style="color:#93c5fd; font-weight:600;">+1 ч</span>
                    </div>
                    <p style="margin:0; color:#cbd5e1; font-size:13px;">Вы являетесь классным руководителем <strong style="color:#f8fafc;">${homeroomClass}</strong> класса.</p>
                </div>
            ` : ''}

            ${sortedClasses.length > 0 ? sortedClasses.map(cls => `
                <div style="background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 14px; padding: 16px; display: flex; flex-direction: column;">
                    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom: 1px solid rgba(255, 255, 255, 0.08); padding-bottom: 10px; margin-bottom: 12px;">
                        <strong style="color:#f8fafc; font-size:16px;">${cls}</strong>
                        <span style="background: rgba(59, 130, 246, 0.15); color:#60a5fa; padding: 2px 8px; border-radius: 6px; font-size: 12px; font-weight: 600;">
                            ${classMap[cls].hours} ч
                        </span>
                    </div>
                    <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                        ${classMap[cls].subjects.map(s => `
                            <div style="background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.05); padding: 6px 10px; border-radius: 8px; font-size: 13px; color: #cbd5e1; display: flex; align-items: center; gap: 6px;">
                                <span>${s.name}</span>
                                <span style="color: #93c5fd; font-size: 11px; background: rgba(59, 130, 246, 0.15); padding: 1px 5px; border-radius: 4px;">${s.hours}ч</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `).join('') : `
                <div style="grid-column: 1 / -1; padding: 30px; text-align: center; background: rgba(255,255,255,0.02); border-radius: 14px; border: 1px dashed rgba(255,255,255,0.1);">
                    <p style="color:#94a3b8; font-size:14px; margin:0;">У вас пока нет назначенных учебных часов. Обратитесь к администрации.</p>
                </div>
            `}
        </div>
    `;

    document.body.appendChild(screen);
    screen.querySelector('#closeMyLoadBtn').addEventListener('click', () => screen.remove());
    screen.querySelector('#openJournalFromMyLoadBtn')?.addEventListener('click', () => {
        screen.remove();
        openJournalScreen();
    });
}

function openColleaguesModal() {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    const { employees, technicalStaff } = getStaffRecordsByGroup(currentProfile);
    let searchText = '';

    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
        <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeColleaguesScreenBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Мои коллеги</h1>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <input type="text" id="colleaguesSearchInput" class="db-inline-input" style="max-width:260px;" placeholder="Фамилия, имя, телефон, должность...">
                <button type="button" class="class-btn-primary" id="colleaguesSearchBtn" style="flex:0 0 auto; padding:0 16px; height:40px;">Поиск</button>
            </div>
        </div>
        <div id="colleaguesListsBody" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:16px; align-items:start;"></div>
    `;

    document.body.appendChild(screen);
    const listsBody = screen.querySelector('#colleaguesListsBody');
    const searchInput = screen.querySelector('#colleaguesSearchInput');
    const searchBtn = screen.querySelector('#colleaguesSearchBtn');

    const filterRows = (rows) => {
        const q = searchText.trim().toLowerCase();
        if (!q) return rows;
        return rows.filter(person => {
            const roleTitle = ROLE_LABELS[person.role] || person.role || '';
            const hay = `${person.last_name || ''} ${person.first_name || ''} ${person.name || ''} ${person.phone || ''} ${roleTitle}`.toLowerCase();
            return hay.includes(q);
        });
    };

    const buildSectionHtml = (title, rows, emptyText) => `
        <div class="db-card">
            <h3 class="db-card-title">${title} (${rows.length})</h3>
            <div style="display:flex; flex-direction:column; gap:8px;">
                ${rows.length ? rows.map(renderMinimalPersonCard).join('') : `<p style="color:#94a3b8; font-size:13px; margin:0;">${emptyText}</p>`}
            </div>
        </div>
    `;

    const renderList = () => {
        const filteredEmployees = filterRows(employees);
        const filteredTechnical = filterRows(technicalStaff);
        listsBody.innerHTML =
            buildSectionHtml('Список сотрудников', filteredEmployees, 'Список сотрудников пуст.') +
            buildSectionHtml('Список техперсонала', filteredTechnical, 'Список техперсонала пуст.');
    };

    searchBtn?.addEventListener('click', () => { searchText = searchInput ? searchInput.value : ''; renderList(); });
    searchInput?.addEventListener('input', () => { searchText = searchInput.value; renderList(); });
    searchInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { searchText = searchInput.value; renderList(); } });

    screen.querySelector('#closeColleaguesScreenBtn')?.addEventListener('click', () => screen.remove());
    renderList();
}

function openStaffListModal(role) {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    const isDirector = role === 'director';
    const { employees, technicalStaff } = getStaffRecordsByGroup(currentProfile);
    let searchText = '';

    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
        <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeStaffListScreenBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Список сотрудников</h1>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <input type="text" id="staffListSearchInput" class="db-inline-input" style="max-width:260px;" placeholder="Фамилия, имя, телефон, должность...">
                <button type="button" class="class-btn-primary" id="staffListSearchBtn" style="flex:0 0 auto; padding:0 16px; height:40px;">Поиск</button>
            </div>
        </div>
        <div id="staffListsBody" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:16px; align-items:start;"></div>
    `;

    document.body.appendChild(screen);
    const listsBody = screen.querySelector('#staffListsBody');
    const searchInput = screen.querySelector('#staffListSearchInput');
    const searchBtn = screen.querySelector('#staffListSearchBtn');

    const filterRows = (rows) => {
        const q = searchText.trim().toLowerCase();
        if (!q) return rows;
        return rows.filter(person => {
            const roleTitle = ROLE_LABELS[person.role] || person.role || '';
            const hay = `${person.last_name || ''} ${person.first_name || ''} ${person.name || ''} ${person.phone || ''} ${roleTitle}`.toLowerCase();
            return hay.includes(q);
        });
    };

    const buildSectionHtml = (title, rows, emptyText) => `
        <div class="db-card">
            <h3 class="db-card-title">${title} (${rows.length})</h3>
            <div style="display:flex; flex-direction:column; gap:8px;">
                ${rows.length ? rows.map(renderMinimalPersonCard).join('') : `<p style="color:#94a3b8; font-size:13px; margin:0;">${emptyText}</p>`}
            </div>
        </div>
    `;

    const renderList = () => {
        const filteredEmployees = filterRows(employees);
        const filteredTechnical = filterRows(technicalStaff);
        if (isDirector) {
            listsBody.innerHTML =
                buildSectionHtml('Список сотрудников', filteredEmployees, 'Список сотрудников пуст.') +
                buildSectionHtml('Список техперсонала', filteredTechnical, 'Список техперсонала пуст.');
        } else {
            listsBody.innerHTML = buildSectionHtml('Список сотрудников', filteredEmployees, 'Список сотрудников пуст.');
        }
    };

    searchBtn?.addEventListener('click', () => { searchText = searchInput ? searchInput.value : ''; renderList(); });
    searchInput?.addEventListener('input', () => { searchText = searchInput.value; renderList(); });
    searchInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { searchText = searchInput.value; renderList(); } });

    screen.querySelector('#closeStaffListScreenBtn')?.addEventListener('click', () => screen.remove());
    renderList();
}

/* ========================================
   12. СПИСОК УЧАЩИХСЯ И МОЙ КЛАСС
======================================== */

const PARENT_LOW_GRADE_THRESHOLD = 4;

const SCHOOL_PARENTS_DB_KEY = 'school_parents_directory_records';
const SCHOOL_SERVER_STATE_TABLE = 'school_app_state';
const SCHOOL_SERVER_STATE_ROW_ID = 'main_gymnasium_state';
let memoryParentsCache = [];

function getSavedParentsList() {
    return Array.isArray(memoryParentsCache) ? [...memoryParentsCache] : [];
}

function saveParentsList(list) {
    memoryParentsCache = Array.isArray(list) ? [...list] : [];
}

async function syncParentsFromServer() {
    try {
        const { data, error } = await supabaseClient
            .from(SCHOOL_SERVER_STATE_TABLE)
            .select('parents_list, extra_db, school_config')
            .eq('id', SCHOOL_SERVER_STATE_ROW_ID)
            .maybeSingle();

        if (error || !data) return getSavedParentsList();

        if (Array.isArray(data.parents_list)) {
            memoryParentsCache = data.parents_list;
        }
        if (data.extra_db && typeof data.extra_db === 'object') {
            saveExtraSchoolDb(data.extra_db, false);
        }
        if (data.school_config && typeof data.school_config === 'object') {
            saveSchoolDatabaseConfig(data.school_config, false);
        }
    } catch (e) {
        console.error('Ошибка синхронизации с сервером:', e);
    }
    return getSavedParentsList();
}

async function pushAllImportantDataToServer(overrideParents = null, overrideExtraDb = null, overrideConfig = null) {
    const parentsPayload = Array.isArray(overrideParents) ? overrideParents : getSavedParentsList();
    const extraPayload = overrideExtraDb || getExtraSchoolDb();
    const configPayload = overrideConfig || getSchoolDatabaseConfig();

    const { error } = await supabaseClient
        .from(SCHOOL_SERVER_STATE_TABLE)
        .upsert({
            id: SCHOOL_SERVER_STATE_ROW_ID,
            parents_list: parentsPayload,
            extra_db: extraPayload,
            school_config: configPayload,
            updated_at: new Date().toISOString()
        }, { onConflict: 'id' });

    if (error) {
        console.error('Ошибка сохранения на сервер:', error);
        return false;
    }
    return true;
}

function attachParentAsStudentGuardian(student, parentRecord) {
    if (!student || !parentRecord) return student;
    const guardians = Array.isArray(student.guardians) ? [...student.guardians] : [];
    const relation = (parentRecord.relation || 'другой опекун').trim();
    const phone = (parentRecord.phone || '').trim();
    const fullName = `${parentRecord.last_name || ''} ${parentRecord.first_name || ''}`.trim();
    const idx = guardians.findIndex(g =>
        (parentRecord.id && g.parentId === parentRecord.id) ||
        (phone && String(g.phone || '').trim() === phone)
    );
    const entry = {
        parentId: parentRecord.id || '',
        name: fullName,
        relation,
        phone,
        isGuardian: true
    };
    if (idx >= 0) guardians[idx] = { ...guardians[idx], ...entry };
    else guardians.push(entry);

    const updated = { ...student, guardians };
    if (relation === 'отец' && phone) {
        updated.father_phone = phone;
        updated.father_is_guardian = true;
    } else if (relation === 'мать' && phone) {
        updated.mother_phone = phone;
        updated.mother_is_guardian = true;
    }
    return updated;
}

function normalizeParentGuardianList(student) {
    const list = [];
    const seenPhones = new Set();
    const studentOwnDigits = String(student?.phone || '').replace(/\D/g, '');

    const addGuardian = (relation, phone, isGuardian = true) => {
        const cleanPhone = String(phone || '').trim();
        if (!cleanPhone || isGuardian === false) return;
        const digitsOnly = cleanPhone.replace(/\D/g, '');
        if (!digitsOnly || seenPhones.has(digitsOnly)) return;
        if (studentOwnDigits && digitsOnly === studentOwnDigits) return;
        seenPhones.add(digitsOnly);
        list.push({
            relation: String(relation || 'опекун').trim(),
            phone: cleanPhone,
            isGuardian: true
        });
    };

    const savedParents = getSavedParentsList();
    if (student) {
        savedParents.forEach(p => {
            const linkedById = p.student_id && String(p.student_id) === String(student.id);
            const linkedByArr = Array.isArray(p.student_ids) && p.student_ids.map(String).includes(String(student.id));
            const studentFullName = `${student.last_name || ''} ${student.first_name || ''}`.trim().toLowerCase();
            const linkedByName = !p.student_id && p.student_name && String(p.student_name).trim().toLowerCase() === studentFullName;
            if (linkedById || linkedByArr || linkedByName) {
                addGuardian(p.relation || 'опекун', p.phone, true);
            }
        });

        if (Array.isArray(student.guardians)) {
            student.guardians.forEach(g => {
                addGuardian(g.relation || 'опекун', g.phone, g.isGuardian !== false);
            });
        }

        if (student.father_phone) {
            addGuardian('отец', student.father_phone, student.father_is_guardian !== false);
        }
        if (student.mother_phone) {
            addGuardian('мать', student.mother_phone, student.mother_is_guardian !== false);
        }
    }

    return list;
}

function buildDailyParentGradeMessage(student, dayRecords, lowThreshold = PARENT_LOW_GRADE_THRESHOLD) {
    const childName = `${student.last_name || ''} ${student.first_name || ''}`.trim() || 'ученик';
    const validItems = (dayRecords || []).filter(r => r && r.subject && r.value !== undefined && r.value !== null && String(r.value).trim() !== '');

    if (validItems.length === 0) {
        return `Здравствуйте! Сегодня (${childName}) оценки за день не выставлены.`;
    }

    const gradeItems = [];
    const absenceLines = [];
    const absentSubjects = [];
    const lowGrades = [];

    validItems.forEach(r => {
        const subj = String(r.subject).trim();
        const rawVal = String(r.value).trim();
        const upperVal = rawVal.toUpperCase();

        if (upperVal === 'Н' || upperVal === 'H') {
            absenceLines.push(`Ваш ребенок отсутсвовал на уроке ${subj}`);
            absentSubjects.push(subj.toLowerCase());
            return;
        }

        gradeItems.push(`${subj} ${rawVal}`);
        const numVal = Number(rawVal);
        if (!Number.isNaN(numVal) && rawVal !== '' && numVal < lowThreshold) {
            lowGrades.push({ subj: subj.toLowerCase(), val: numVal });
        }
    });

    const parts = [];
    if (gradeItems.length > 0) {
        parts.push(`Здравствуйте! Сегодня ваш ребенок получил оценки по следующим предметам:\n\n${gradeItems.join('\n\n')}`);
    } else {
        parts.push(`Здравствуйте!`);
    }

    if (absenceLines.length > 0) {
        parts.push(absenceLines.join('\n\n'));
    }

    if (lowGrades.length > 0) {
        const absentSuffix = absentSubjects.length > 0
            ? ` и он отсутствовал на уроках: ${absentSubjects.join(', ')}`
            : '';
        const lowAdviceLines = lowGrades.map(g =>
            `Уважаемый, родитель. У вашего ребенка ${g.val} по ${g.subj}${absentSuffix}.  Пожалуйста, работайте с ним чаще`
        );
        parts.push(lowAdviceLines.join('\n'));
    }

    return parts.join('\n\n');
}

const DAILY_WHATSAPP_SENT_LOG_KEY = 'school_daily_whatsapp_sent_log';

function getDailySentLog() {
    try {
        const parsed = JSON.parse(localStorage.getItem(DAILY_WHATSAPP_SENT_LOG_KEY));
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function markDailySent(dateStr, className, studentId, phone) {
    const log = getDailySentLog();
    const digits = String(phone || '').replace(/\D/g, '');
    const key = `${dateStr}|${className}|${studentId}|${digits}`;
    log[key] = true;
    localStorage.setItem(DAILY_WHATSAPP_SENT_LOG_KEY, JSON.stringify(log));
}

function isAlreadySentToday(dateStr, className, studentId, phone) {
    const log = getDailySentLog();
    const digits = String(phone || '').replace(/\D/g, '');
    const key = `${dateStr}|${className}|${studentId}|${digits}`;
    return Boolean(log[key]);
}

function buildWhatsAppSendUrl(phone, messageText) {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
}

async function sendDailyParentGradesWhatsApp(className, dateStr = null) {
    const targetDate = dateStr || (() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    })();

    const { data: students, error: studErr } = await supabaseClient
        .from('students')
        .select('*')
        .eq('class_name', className)
        .order('last_name');

    if (studErr) {
        showToast('Ошибка загрузки учеников: ' + studErr.message);
        return;
    }

    const { data: dayJournal, error: jourErr } = await supabaseClient
        .from('journal')
        .select('*')
        .eq('class_name', className)
        .eq('date', targetDate);

    if (jourErr) {
        showToast('Ошибка загрузки оценок за день: ' + jourErr.message);
        return;
    }

    const sentLinks = [];
    (students || []).forEach(student => {
        const guardians = normalizeParentGuardianList(student).filter(g => g.isGuardian);
        if (guardians.length === 0) return;

        const studentRecords = (dayJournal || []).filter(j => String(j.student_id) === String(student.id));
        if (studentRecords.length === 0) return;

        const text = buildDailyParentGradeMessage(student, studentRecords);
        const studentOwnDigits = String(student.phone || '').replace(/\D/g, '');

        guardians
            .filter(g => {
                const guardianDigits = String(g.phone || '').replace(/\D/g, '');
                if (!guardianDigits || guardianDigits === studentOwnDigits) return false;
                return !isAlreadySentToday(targetDate, className, student.id, g.phone);
            })
            .forEach(g => {
                sentLinks.push({
                    studentId: student.id,
                    studentName: `${student.last_name} ${student.first_name}`.trim(),
                    relation: g.relation,
                    phone: g.phone,
                    text,
                    url: buildWhatsAppSendUrl(g.phone, text)
                });
            });
    });

    if (sentLinks.length === 0) {
        showToast('Всем родителям с оценками за сегодня отчёт уже отправлен или нет номеров');
        return;
    }

    const previewModal = document.createElement('div');
    previewModal.className = 'class-modal-overlay';
    previewModal.style.zIndex = '2800';
    previewModal.innerHTML = `
        <div class="class-modal-card" style="max-width:620px;">
            <h2 class="class-modal-title">Отправка оценок за ${targetDate} (${className})</h2>
            <div id="whatsappSendItemsList" style="display:flex; flex-direction:column; gap:12px; max-height:60vh; overflow-y:auto;">
                ${sentLinks.map((item, idx) => `
                    <div class="db-row-item" data-send-card="${idx}" style="flex-direction:column; align-items:stretch; gap:8px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                            <strong>${item.studentName} (${item.relation}: ${item.phone})</strong>
                            <a href="${item.url}" target="_blank" rel="noopener noreferrer" class="db-edit-btn" data-mark-sent="${idx}" style="text-decoration:none;">Открыть WhatsApp</a>
                        </div>
                        <pre style="white-space:pre-wrap; margin:0; font-family:inherit; font-size:12px; color:#cbd5e1; background:rgba(15,23,42,0.55); padding:8px; border-radius:8px;">${item.text}</pre>
                    </div>
                `).join('')}
            </div>
            <div class="class-modal-actions">
                <button type="button" class="class-btn-secondary" id="closeParentSendModalBtn">Закрыть</button>
            </div>
        </div>
    `;
    document.body.appendChild(previewModal);

    const listEl = previewModal.querySelector('#whatsappSendItemsList');
    listEl.querySelectorAll('[data-mark-sent]').forEach(linkEl => {
        linkEl.addEventListener('click', () => {
            const i = Number(linkEl.dataset.markSent);
            const entry = sentLinks[i];
            if (!entry) return;
            markDailySent(targetDate, className, entry.studentId, entry.phone);
            const cardEl = listEl.querySelector(`[data-send-card="${i}"]`);
            if (cardEl) cardEl.remove();
            if (!listEl.querySelector('[data-send-card]')) {
                showToast('Все отчёты за сегодня отмечены как отправленные');
                previewModal.remove();
            }
        });
    });

    previewModal.querySelector('#closeParentSendModalBtn')?.addEventListener('click', () => previewModal.remove());
    previewModal.addEventListener('click', (e) => { if (e.target === previewModal) previewModal.remove(); });
}

async function openStudentsListModal() {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    
    const config = getSchoolDatabaseConfig();
    let activeGrade = 7;
    let activeGroup = (config.lettersByGrade[7] || [])[0] || '';
    
    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
        <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeStudentsScreenBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Список учащихся</h1>
            </div>
            <div style="display:flex; gap:10px;">
                <select id="studentGradeSelect" class="class-modal-select" style="width:100px; height:40px;">
                    ${Array.from({ length: 11 }, (_, i) => i + 1).map(g => `<option value="${g}">${g} класс</option>`).join('')}
                </select>
                <select id="studentGroupSelect" class="class-modal-select" style="width:100px; height:40px;"></select>
            </div>
        </div>

        <div class="db-stats-row" id="studentStatsRow"></div>

        <div class="db-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px;">
                <h3 class="db-card-title" style="margin:0;">Учащиеся</h3>
                <button type="button" class="class-btn-primary" id="btnAddStudent" style="height:36px; padding:0 16px;">+ Добавить ученика</button>
            </div>
            <div id="studentsListBody" style="display:flex; flex-direction:column; gap:8px;"></div>
        </div>
    `;
    document.body.appendChild(screen);

    const gradeSel = screen.querySelector('#studentGradeSelect');
    const groupSel = screen.querySelector('#studentGroupSelect');
    const listBody = screen.querySelector('#studentsListBody');
    const statsRow = screen.querySelector('#studentStatsRow');

    const updateGroups = () => {
        const letters = config.lettersByGrade[activeGrade] || [];
        groupSel.innerHTML = letters.map(l => `<option value="${l}" ${l === activeGroup ? 'selected' : ''}>${activeGrade}-${l}</option>`).join('');
        if (letters.length > 0) {
            activeGroup = groupSel.value || letters[0];
        } else {
            activeGroup = '';
        }
        renderStudents();
    };

    async function renderStudents() {
        const className = activeGroup ? `${activeGrade}-${activeGroup}` : '';
        
        const { data: allStudents } = await supabaseClient.from('students').select('id, class_name');
        const total = allStudents?.length || 0;
        const inClass = allStudents?.filter(s => s.class_name === className).length || 0;

        statsRow.innerHTML = `
            <div class="db-stat-box"><div class="db-stat-value">${total}</div><div class="db-stat-label">Всего в школе</div></div>
            <div class="db-stat-box"><div class="db-stat-value">${inClass}</div><div class="db-stat-label">В классе ${className || '—'}</div></div>
        `;

        if (!className) {
            listBody.innerHTML = '<p style="color:#94a3b8;">Выберите класс.</p>';
            return;
        }

        listBody.innerHTML = '<p style="color:#94a3b8;">Загрузка...</p>';

        const { data: students, error } = await supabaseClient
            .from('students')
            .select('*')
            .eq('class_name', className)
            .order('last_name');

        if (error) {
            listBody.innerHTML = '<p style="color:red;">Ошибка загрузки</p>';
            return;
        }

        if (!students || students.length === 0) {
            listBody.innerHTML = `<p style="color:#94a3b8;">В классе ${className} пока нет учеников.</p>`;
            return;
        }

        const savedParents = getSavedParentsList();

        listBody.innerHTML = students.map(s => {
            const linkedParent = savedParents.find(p =>
                String(p.student_id) === String(s.id) ||
                (Array.isArray(p.student_ids) && p.student_ids.map(String).includes(String(s.id)))
            );
            const guardianBadge = linkedParent
                ? ` • Опекун (${linkedParent.relation || 'опекун'}): ${linkedParent.last_name || ''} ${linkedParent.first_name || ''}`.trim()
                : '';

            return `
            <div class="db-row-item" style="padding:15px;">
                <div>
                    <strong style="font-size:15px;">${s.last_name} ${s.first_name}</strong>
                    <div style="font-size:12px; color:#94a3b8; margin-top:4px;">
                        Телефон: ${s.phone ? `<a href="tel:${s.phone.replace(/[^+\d]/g, '')}" style="color:#60a5fa;">${s.phone}</a>` : 'Нет'}
                        ${s.birthdate ? ` • Дата рожд.: ${s.birthdate}` : ''}
                        ${guardianBadge ? `<span style="color:#93c5fd;">${guardianBadge}</span>` : ''}
                    </div>
                </div>
                <div style="display:flex; gap:8px;">
                    <button type="button" class="db-edit-btn" onclick="editStudent('${s.id}', '${s.last_name}', '${s.first_name}', '${s.phone || ''}', '${s.birthdate || ''}', '${className}')">✏️ Изменить</button>
                    <button type="button" class="db-danger-btn" onclick="deleteStudentFromDb('${s.id}', '${className}')">Удалить</button>
                </div>
            </div>
        `;
        }).join('');
    }

    gradeSel.addEventListener('change', (e) => {
        activeGrade = Number(e.target.value);
        const letters = config.lettersByGrade[activeGrade] || [];
        activeGroup = letters[0] || '';
        updateGroups();
    });

    groupSel.addEventListener('change', (e) => {
        activeGroup = e.target.value;
        renderStudents();
    });

    screen.querySelector('#btnAddStudent')?.addEventListener('click', () => {
        openAddStudentModal(activeGrade, activeGroup, updateGroups);
    });

    screen.querySelector('#closeStudentsScreenBtn').onclick = () => screen.remove();

    const initLetters = config.lettersByGrade[7] || [];
    activeGroup = initLetters[0] || '';
    updateGroups();
}

async function openParentsListModal(focusStudentId = null) {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

    const config = getSchoolDatabaseConfig();
    let activeGrade = 7;
    let activeGroup = (config.lettersByGrade[7] || [])[0] || '';

    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
        <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeParentsScreenBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Список родителей</h1>
            </div>
            <div style="display:flex; gap:10px;">
                <select id="parentGradeSelect" class="class-modal-select" style="width:100px; height:40px;">
                    ${Array.from({ length: 11 }, (_, i) => i + 1).map(g => `<option value="${g}">${g} класс</option>`).join('')}
                </select>
                <select id="parentGroupSelect" class="class-modal-select" style="width:100px; height:40px;"></select>
            </div>
        </div>

        <div class="db-stats-row" id="parentStatsRow"></div>

        <div class="db-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px;">
                <h3 class="db-card-title" style="margin:0;">Родители</h3>
                <button type="button" class="class-btn-primary" id="btnAddParent" style="height:36px; padding:0 16px;">+ Добавить родителя</button>
            </div>
            <div id="parentsListBody" style="display:flex; flex-direction:column; gap:8px;"></div>
        </div>
    `;
    document.body.appendChild(screen);

    const gradeSel = screen.querySelector('#parentGradeSelect');
    const groupSel = screen.querySelector('#parentGroupSelect');
    const statsRow = screen.querySelector('#parentStatsRow');
    const listBody = screen.querySelector('#parentsListBody');

    const updateGroups = () => {
        const letters = config.lettersByGrade[activeGrade] || [];
        groupSel.innerHTML = letters.map(l => `<option value="${l}" ${l === activeGroup ? 'selected' : ''}>${activeGrade}-${l}</option>`).join('');
        activeGroup = letters.length > 0 ? (groupSel.value || letters[0]) : '';
        renderParents();
    };

    async function renderParents() {
        const className = activeGroup ? `${activeGrade}-${activeGroup}` : '';
        await syncParentsFromServer();
        const parents = getSavedParentsList();
        const inClass = className ? parents.filter(p => p.class_name === className) : parents;

        statsRow.innerHTML = `
            <div class="db-stat-box"><div class="db-stat-value">${parents.length}</div><div class="db-stat-label">Всего в базе</div></div>
            <div class="db-stat-box"><div class="db-stat-value">${inClass.length}</div><div class="db-stat-label">В классе ${className || '—'}</div></div>
        `;

        const visibleParents = className ? inClass : parents;
        if (visibleParents.length === 0) {
            listBody.innerHTML = `<p style="color:#94a3b8;">${className ? `В классе ${className} пока нет записей родителей.` : 'Список родителей пуст.'}</p>`;
            return;
        }

        listBody.innerHTML = visibleParents.map(p => {
            const fullName = `${p.last_name || ''} ${p.first_name || ''}`.trim() || 'Без имени';
            const studentLabel = p.student_name ? `${p.student_name}${p.student_class ? ` (${p.student_class})` : ''}` : 'Ученик не выбран';
            const isFocused = focusStudentId && String(p.student_id) === String(focusStudentId);
            return `
                <div class="db-row-item" style="padding:15px; ${isFocused ? 'border-color:#60a5fa;' : ''}">
                    <button type="button" data-open-student-list="${p.student_id || ''}" data-student-class="${p.student_class || p.class_name || ''}" style="background:transparent; border:none; color:inherit; text-align:left; cursor:pointer; flex:1; padding:0;">
                        <strong style="font-size:15px; color:#f8fafc;">${fullName}</strong>
                        <div style="font-size:12px; color:#94a3b8; margin-top:4px;">
                            Кем является ученику: <span style="color:#93c5fd;">${p.relation || 'другой опекун'}</span>
                            • Ученик: <span style="color:#60a5fa; text-decoration:underline;">${studentLabel}</span>
                            ${p.phone ? ` • Тел.: <a href="tel:${String(p.phone).replace(/[^+\d]/g, '')}" onclick="event.stopPropagation();" style="color:#60a5fa;">${p.phone}</a>` : ''}
                        </div>
                    </button>
                    <div style="display:flex; gap:8px;">
                        <button type="button" class="db-edit-btn" data-go-student="${p.student_id || ''}" data-student-class="${p.student_class || p.class_name || ''}">К ученику</button>
                        <button type="button" class="db-danger-btn" data-del-parent="${p.id}">Удалить</button>
                    </div>
                </div>
            `;
        }).join('');

        const navigateToStudentList = async (studentId, studentClass) => {
            await openStudentsListModal();
            const sGradeSel = document.getElementById('studentGradeSelect');
            const sGroupSel = document.getElementById('studentGroupSelect');
            if (studentClass && studentClass.includes('-')) {
                const [gPart, lPart] = studentClass.split('-');
                if (sGradeSel && gPart) {
                    sGradeSel.value = String(Number(gPart));
                    sGradeSel.dispatchEvent(new Event('change'));
                }
                if (sGroupSel && lPart) {
                    sGroupSel.value = lPart;
                    sGroupSel.dispatchEvent(new Event('change'));
                }
            }
            if (studentId) {
                showToast('Переход к списку учащихся');
            }
        };

        listBody.querySelectorAll('[data-open-student-list], [data-go-student]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToStudentList(btn.dataset.openStudentList || btn.dataset.goStudent, btn.dataset.studentClass);
            });
        });

        listBody.querySelectorAll('[data-del-parent]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const parentId = btn.dataset.delParent;
                showCustomConfirm('Удалить родителя из списка?', async () => {
                    const next = getSavedParentsList().filter(item => String(item.id) !== String(parentId));
                    saveParentsList(next);
                    await pushAllImportantDataToServer(next);
                    showToast('Родитель удалён');
                    renderParents();
                });
            });
        });
    }

    gradeSel.addEventListener('change', (e) => {
        activeGrade = Number(e.target.value);
        const letters = config.lettersByGrade[activeGrade] || [];
        activeGroup = letters[0] || '';
        updateGroups();
    });

    groupSel.addEventListener('change', (e) => {
        activeGroup = e.target.value;
        renderParents();
    });

    screen.querySelector('#btnAddParent')?.addEventListener('click', () => {
        openAddParentModal(activeGrade, activeGroup, renderParents);
    });

    screen.querySelector('#closeParentsScreenBtn').onclick = () => screen.remove();

    const initLetters = config.lettersByGrade[7] || [];
    activeGroup = initLetters[0] || '';
    updateGroups();
}

function openAddParentModal(grade, group, onSave) {
    const modal = document.createElement('div');
    modal.className = 'class-modal-overlay';
    modal.style.zIndex = '2750';
    modal.innerHTML = `
        <div class="class-modal-card">
            <h2 class="class-modal-title">Добавить родителя</h2>
            <div class="class-modal-group">
                <label class="class-modal-label">Фамилия</label>
                <input type="text" class="class-modal-select" id="newParentLast">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Имя</label>
                <input type="text" class="class-modal-select" id="newParentFirst">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Телефон</label>
                <input type="text" class="class-modal-select" id="newParentPhone" placeholder="+992 ...">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Кем вы являетесь ученику?</label>
                <select class="class-modal-select" id="newParentRelation">
                    <option value="отец">отец</option>
                    <option value="мать">мать</option>
                    <option value="дедушка">дедушка</option>
                    <option value="бабушка">бабушка</option>
                    <option value="другой опекун">другой опекун</option>
                </select>
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Ученик (опекун)</label>
                <button type="button" class="load-picker-btn" id="btnPickGuardianStudent">Выбрать ученика из списка...</button>
                <input type="hidden" id="selectedGuardianStudentId" value="">
                <input type="hidden" id="selectedGuardianStudentName" value="">
                <input type="hidden" id="selectedGuardianStudentClass" value="">
            </div>
            <div class="class-modal-actions">
                <button type="button" class="class-btn-primary" id="saveParentBtn">Сохранить</button>
                <button type="button" class="class-btn-secondary" id="cancelParentBtn">Отмена</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    const pickBtn = modal.querySelector('#btnPickGuardianStudent');
    const idInput = modal.querySelector('#selectedGuardianStudentId');
    const nameInput = modal.querySelector('#selectedGuardianStudentName');
    const classInput = modal.querySelector('#selectedGuardianStudentClass');

    pickBtn.addEventListener('click', async () => {
        const schoolConfig = getSchoolDatabaseConfig();
        const pickerModal = document.createElement('div');
        pickerModal.className = 'class-modal-overlay';
        pickerModal.style.zIndex = '2800';
        pickerModal.innerHTML = `
            <div class="class-modal-card" style="max-width:560px;">
                <h2 class="class-modal-title">Выберите ученика</h2>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
                    <div>
                        <label class="class-modal-label">Класс</label>
                        <select class="class-modal-select" id="pickStudentGrade">
                            <option value="">Все классы</option>
                            ${Array.from({ length: 11 }, (_, i) => i + 1).map(g => `<option value="${g}" ${Number(grade) === g ? 'selected' : ''}>${g} класс</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="class-modal-label">Группа</label>
                        <select class="class-modal-select" id="pickStudentGroup"></select>
                    </div>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:14px;">
                    <div>
                        <label class="class-modal-label">Фамилия</label>
                        <input type="text" class="class-modal-select" id="pickStudentLast" placeholder="Начните вводить...">
                    </div>
                    <div>
                        <label class="class-modal-label">Имя</label>
                        <input type="text" class="class-modal-select" id="pickStudentFirst" placeholder="Начните вводить...">
                    </div>
                </div>
                <div id="guardianStudentsList" style="display:flex; flex-direction:column; gap:8px; max-height:45vh; overflow-y:auto;">
                    <p style="color:#94a3b8;">Загрузка списка учащихся...</p>
                </div>
                <div class="class-modal-actions">
                    <button type="button" class="class-btn-secondary" id="cancelStudentPickBtn">Отмена</button>
                </div>
            </div>
        `;
        document.body.appendChild(pickerModal);
        pickerModal.querySelector('#cancelStudentPickBtn').onclick = () => pickerModal.remove();

        const gradeFilterEl = pickerModal.querySelector('#pickStudentGrade');
        const groupFilterEl = pickerModal.querySelector('#pickStudentGroup');
        const lastFilterEl = pickerModal.querySelector('#pickStudentLast');
        const firstFilterEl = pickerModal.querySelector('#pickStudentFirst');
        const listEl = pickerModal.querySelector('#guardianStudentsList');

        const syncPickerGroups = () => {
            const gVal = gradeFilterEl.value;
            const prevGroup = groupFilterEl.value;
            if (!gVal) {
                const allLetters = Array.from(new Set(Object.values(schoolConfig.lettersByGrade || {}).flat()));
                groupFilterEl.innerHTML = `<option value="">Все группы</option>` + allLetters.map(l => `<option value="${l}">${l}</option>`).join('');
            } else {
                const letters = schoolConfig.lettersByGrade[Number(gVal)] || [];
                groupFilterEl.innerHTML = `<option value="">Все группы</option>` + letters.map(l => `<option value="${l}">${gVal}-${l}</option>`).join('');
            }
            if (prevGroup && Array.from(groupFilterEl.options).some(o => o.value === prevGroup)) {
                groupFilterEl.value = prevGroup;
            } else if (group && Array.from(groupFilterEl.options).some(o => o.value === group)) {
                groupFilterEl.value = group;
            }
        };

        const { data: students, error } = await supabaseClient
            .from('students')
            .select('*')
            .order('class_name')
            .order('last_name');

        if (error || !students || students.length === 0) {
            listEl.innerHTML = '<p style="color:#94a3b8;">Нет доступных учеников в базе.</p>';
            return;
        }

        const renderFilteredStudents = () => {
            const gVal = gradeFilterEl.value.trim();
            const grpVal = groupFilterEl.value.trim();
            const lastQ = lastFilterEl.value.trim().toLowerCase();
            const firstQ = firstFilterEl.value.trim().toLowerCase();

            const filtered = students.filter(st => {
                const clsStr = String(st.class_name || '').trim();
                const [stGrade, stGroup] = clsStr.includes('-') ? clsStr.split('-') : [clsStr, ''];
                if (gVal && String(stGrade).trim() !== gVal) return false;
                if (grpVal && String(stGroup).trim() !== grpVal) return false;
                if (lastQ && !String(st.last_name || '').toLowerCase().startsWith(lastQ)) return false;
                if (firstQ && !String(st.first_name || '').toLowerCase().startsWith(firstQ)) return false;
                return true;
            });

            if (filtered.length === 0) {
                listEl.innerHTML = '<p style="color:#94a3b8;">Ученики по заданным фильтрам не найдены.</p>';
                return;
            }

            listEl.innerHTML = filtered.map(st => {
                const stName = `${st.last_name || ''} ${st.first_name || ''}`.trim();
                return `
                    <button type="button" class="db-row-item" style="width:100%; cursor:pointer; text-align:left; color:#ffffff;" data-pick-id="${st.id}" data-pick-name="${stName.replace(/"/g, '&quot;')}" data-pick-class="${(st.class_name || '').replace(/"/g, '&quot;')}">
                        <strong style="color:#ffffff;">${stName}</strong>
                        <span class="db-badge">${st.class_name || '—'}</span>
                    </button>
                `;
            }).join('');

            listEl.querySelectorAll('[data-pick-id]').forEach(btn => {
                btn.addEventListener('click', () => {
                    idInput.value = btn.dataset.pickId;
                    nameInput.value = btn.dataset.pickName;
                    classInput.value = btn.dataset.pickClass;
                    pickBtn.textContent = `${btn.dataset.pickName} (${btn.dataset.pickClass || '—'})`;
                    pickerModal.remove();
                });
            });
        };

        gradeFilterEl.addEventListener('change', () => {
            syncPickerGroups();
            renderFilteredStudents();
        });
        groupFilterEl.addEventListener('change', renderFilteredStudents);
        lastFilterEl.addEventListener('input', renderFilteredStudents);
        firstFilterEl.addEventListener('input', renderFilteredStudents);

        syncPickerGroups();
        renderFilteredStudents();
    });

    modal.querySelector('#saveParentBtn').onclick = async () => {
        const last_name = modal.querySelector('#newParentLast').value.trim();
        const first_name = modal.querySelector('#newParentFirst').value.trim();
        const phone = modal.querySelector('#newParentPhone').value.trim();
        const relation = modal.querySelector('#newParentRelation').value;
        const student_id = idInput.value;
        const student_name = nameInput.value;
        const student_class = classInput.value || (group ? `${grade}-${group}` : `${grade}`);

        if (!last_name || !first_name) return showToast('Введите фамилию и имя родителя');
        if (!student_id) return showToast('Выберите ученика из списка');

        const cleanParentDigits = phone.replace(/\D/g, '');
        const existingParents = getSavedParentsList();
        const duplicateParent = existingParents.find(p =>
            String(p.student_id) === String(student_id) &&
            (
                normalizePersonKey(p.first_name, p.last_name) === normalizePersonKey(first_name, last_name) ||
                (cleanParentDigits && String(p.phone || '').replace(/\D/g, '') === cleanParentDigits)
            )
        );
        if (duplicateParent) {
            return showToast('Этот родитель или номер уже привязан к выбранному ученику');
        }

        const parentRecord = {
            id: 'parent-' + Date.now(),
            last_name,
            first_name,
            phone,
            relation,
            student_id,
            student_ids: [student_id],
            student_name,
            student_class,
            class_name: student_class
        };

        const currentParents = getSavedParentsList();
        currentParents.push(parentRecord);
        saveParentsList(currentParents);
        await pushAllImportantDataToServer(currentParents);

        const { data: studentRow } = await supabaseClient
            .from('students')
            .select('*')
            .eq('id', student_id)
            .maybeSingle();

        if (studentRow) {
            const updatedStudent = attachParentAsStudentGuardian(studentRow, {
                ...parentRecord,
                phone: phone || ''
            });
            await supabaseClient
                .from('students')
                .update({
                    guardians: updatedStudent.guardians,
                    father_phone: updatedStudent.father_phone || studentRow.father_phone || null,
                    mother_phone: updatedStudent.mother_phone || studentRow.mother_phone || null,
                    father_is_guardian: updatedStudent.father_is_guardian,
                    mother_is_guardian: updatedStudent.mother_is_guardian
                })
                .eq('id', student_id);
        }

        showToast('Родитель добавлен и назначен опекуном');
        modal.remove();
        if (onSave) onSave();
    };

    modal.querySelector('#cancelParentBtn').onclick = () => modal.remove();
}

async function openMyClassModal() {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

    // Обновляем данные из Supabase перед показом
    if (currentProfile) {
        const { data: freshData } = await supabaseClient
            .from('profiles')
            .select('load_slots, homeroom_class')
            .eq('id', currentProfile.id)
            .maybeSingle();
            
        if (freshData) {
            currentProfile.load_slots = freshData.load_slots || [];
            currentProfile.homeroom_class = freshData.homeroom_class || '';
            
            const extraDb = getExtraSchoolDb();
            const targetKey = normalizePersonKey(currentProfile.first_name, currentProfile.last_name);
            const idx = extraDb.staffNotes.findIndex(s => normalizePersonKey(s.first_name, s.last_name) === targetKey);
            if (idx >= 0) {
                extraDb.staffNotes[idx].loadSlots = currentProfile.load_slots;
                extraDb.staffNotes[idx].homeroomClass = currentProfile.homeroom_class;
                saveExtraSchoolDb(extraDb);
            }
        }
    }

    const hrRecord = getCurrentUserHrRecord(currentProfile);
    const homeroomClass = hrRecord?.homeroomClass || '';

    if (!homeroomClass) {
        showToast('Вы не являетесь классным руководителем');
        return;
    }

    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
                <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeMyClassBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Мой класс — ${homeroomClass}</h1>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
                <button type="button" class="class-btn-primary" id="openMyClassJournalBtn" style="height:40px; padding:0 20px;">
                    📊 Журнал моего класса
                </button>
                <button type="button" class="db-edit-btn" id="sendParentGradesWhatsAppBtn" style="height:40px; padding:0 16px; font-size:13px;">
                    💬 Отправить родителям (WhatsApp)
                </button>
            </div>
        </div>

        <div class="db-stats-row" id="myClassStats"></div>

        <div class="db-card">
            <h3 class="db-card-title">Список учеников</h3>
            <div id="myClassStudentsBody" style="display:flex; flex-direction:column; gap:8px;">
                <p style="color:#94a3b8;">Загрузка...</p>
            </div>
        </div>
    `;
    document.body.appendChild(screen);

    screen.querySelector('#closeMyClassBtn').onclick = () => screen.remove();

    const listBody = screen.querySelector('#myClassStudentsBody');
    const statsRow = screen.querySelector('#myClassStats');

    const { data: students, error } = await supabaseClient
        .from('students')
        .select('*')
        .eq('class_name', homeroomClass)
        .order('last_name');

    if (error) {
        listBody.innerHTML = `<p style="color:#fca5a5;">Ошибка загрузки: ${error.message}</p>`;
        return;
    }

    const total = students?.length || 0;
    const noPhone = students?.filter(s => !s.phone).length || 0;

    statsRow.innerHTML = `
        <div class="db-stat-box"><div class="db-stat-value">${total}</div><div class="db-stat-label">Всего учеников</div></div>
        <div class="db-stat-box"><div class="db-stat-value">${noPhone}</div><div class="db-stat-label">Без телефона</div></div>
    `;

    if (!students || students.length === 0) {
        listBody.innerHTML = `<p style="color:#94a3b8;">В классе ${homeroomClass} пока нет учеников.</p>`;
        return;
    }

        listBody.innerHTML = students.map(s => `
        <div class="db-row-item" style="padding:15px;">
            <div>
                <strong style="font-size:15px;">${s.last_name} ${s.first_name}</strong>
                <div style="font-size:12px; color:#94a3b8; margin-top:4px;">
                    Телефон: ${s.phone ? `<a href="tel:${s.phone.replace(/[^+\d]/g, '')}" style="color:#60a5fa; text-decoration:none; border-bottom:1px dashed #60a5fa;">${s.phone}</a>` : '<span style="color:#fca5a5;">Нет номера</span>'}
                </div>
                <div style="font-size:12px; color:#94a3b8; margin-top:2px;">
                    Дата рождения: ${s.birthdate ? s.birthdate : '—'}
                </div>
            </div>
            <div style="display:flex; gap:8px;">
                <button type="button" class="db-edit-btn" onclick="editStudent('${s.id}', '${s.last_name}', '${s.first_name}', '${s.phone || ''}', '${s.birthdate || ''}', '${homeroomClass}')">✏️ Изменить</button>
            </div>
        </div>
    `).join('');

   // Кнопка «Журнал моего класса»
    screen.querySelector('#openMyClassJournalBtn')?.addEventListener('click', () => {
        openMyClassJournal(homeroomClass);
    });

    screen.querySelector('#sendParentGradesWhatsAppBtn')?.addEventListener('click', () => {
        sendDailyParentGradesWhatsApp(homeroomClass);
    });
}

async function openMyClassJournal(className) {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

    const config = getSchoolDatabaseConfig();
    const gradeNum = Number(String(className || '').split('-')[0]) || 7;
    const classSubjects = (config.subjectsByClass && Array.isArray(config.subjectsByClass[className]) && config.subjectsByClass[className].length > 0)
        ? config.subjectsByClass[className]
        : (config.subjectsByGrade[gradeNum] || []);

    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
        <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeMyClassJournalBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Журнал — ${className}</h1>
            </div>
        </div>
        <div id="myClassJournalBody" style="overflow-x:auto; background:rgba(255,255,255,0.02); border-radius:12px; border:1px solid rgba(255,255,255,0.05);">
            <p style="padding:30px; text-align:center; color:#94a3b8;">Загрузка...</p>
        </div>
    `;
    document.body.appendChild(screen);
    screen.querySelector('#closeMyClassJournalBtn').onclick = () => screen.remove();

    const container = screen.querySelector('#myClassJournalBody');

    const { data: students } = await supabaseClient.from('students').select('*').eq('class_name', className).order('last_name');
    if (!students || students.length === 0) {
        container.innerHTML = '<p style="padding:30px; text-align:center; color:#94a3b8;">В классе нет учеников.</p>';
        return;
    }

    const { data: journalData } = await supabaseClient.from('journal').select('*').eq('class_name', className);

    const subjectsList = Array.from(new Set([
        ...classSubjects,
        ...((journalData || []).map(j => j.subject).filter(Boolean))
    ]));

    if (subjectsList.length === 0) {
        container.innerHTML = '<p style="padding:30px; text-align:center; color:#94a3b8;">Для этого класса пока не заданы предметы.</p>';
        return;
    }

    const academicYear = new Date().getFullYear();
    const academicYearStart = new Date().getMonth() >= 8 ? academicYear : academicYear - 1;

    const periods = [
        { label: 'I чет', months: [`${academicYearStart}-09`, `${academicYearStart}-10`] },
        { label: 'II чет', months: [`${academicYearStart}-11`, `${academicYearStart}-12`] },
        { label: 'I полуг', months: [`${academicYearStart}-09`, `${academicYearStart}-10`, `${academicYearStart}-11`, `${academicYearStart}-12`] },
        { label: 'III чет', months: [`${academicYearStart + 1}-01`, `${academicYearStart + 1}-02`, `${academicYearStart + 1}-03`] },
        { label: 'IV чет', months: [`${academicYearStart + 1}-04`, `${academicYearStart + 1}-05`] },
        { label: 'II полуг', months: [`${academicYearStart + 1}-01`, `${academicYearStart + 1}-02`, `${academicYearStart + 1}-03`, `${academicYearStart + 1}-04`, `${academicYearStart + 1}-05`] },
        { label: 'Год', months: [`${academicYearStart}-09`, `${academicYearStart}-10`, `${academicYearStart}-11`, `${academicYearStart}-12`, `${academicYearStart + 1}-01`, `${academicYearStart + 1}-02`, `${academicYearStart + 1}-03`, `${academicYearStart + 1}-04`, `${academicYearStart + 1}-05`] }
    ];

    function getSubjectPeriodAvg(studentId, subjectName, monthList) {
        let sum = 0, count = 0;
        monthList.forEach(mk => {
            const filtered = (journalData || []).filter(j =>
                String(j.student_id) === String(studentId) &&
                String(j.subject || '') === String(subjectName) &&
                String(j.date || '').startsWith(mk) &&
                j.value !== 'Н' &&
                !isNaN(Number(j.value))
            );
            filtered.forEach(j => {
                sum += Number(j.value);
                count++;
            });
        });
        return count ? Math.round(sum / count) : '—';
    }

    const filterBarHtml = `
        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:12px 14px; border-bottom:1px solid rgba(255,255,255,0.08); background:rgba(15,23,42,0.5);">
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
                <select id="myClassJournalStudentSelect" class="class-modal-select" style="height:34px; padding:0 10px; font-size:12px; width:auto; min-width:210px;">
                    <option value="">Все ученики (${students.length})</option>
                    ${students.map(st => `<option value="${st.id}">${st.last_name} ${st.first_name}</option>`).join('')}
                </select>
                <select id="myClassJournalSubjectSelect" class="class-modal-select" style="height:34px; padding:0 10px; font-size:12px; width:auto; min-width:170px;">
                    <option value="">Все предметы (${subjectsList.length})</option>
                    ${subjectsList.map(sub => `<option value="${String(sub).replace(/"/g, '&quot;')}">${sub}</option>`).join('')}
                </select>
                <button type="button" class="db-edit-btn" id="myClassJournalToggleAllBtn" style="height:34px; font-size:12px;">Развернуть всех</button>
            </div>
            <span style="font-size:12px; color:#94a3b8;">Нажмите на строку ученика, чтобы раскрыть все предметы</span>
        </div>
    `;

    let html = `${filterBarHtml}<div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:12px;">`;
    html += '<thead style="background:rgba(59,130,246,0.12); color:#93c5fd; position:sticky; top:0; z-index:2;">';
    html += '<tr>';
    html += '<th style="padding:7px 8px; text-align:left; border:1px solid rgba(255,255,255,0.08); position:sticky; left:0; background:#101827; z-index:3;">Ученик / Предмет</th>';
    periods.forEach(p => {
        html += `<th style="padding:7px 6px; border:1px solid rgba(255,255,255,0.08); white-space:nowrap;">${p.label}</th>`;
    });
    html += '</tr></thead><tbody>';

    students.forEach((s, sIdx) => {
        const defaultExpanded = sIdx === 0;
        const summaryAvgs = periods.map(p => {
            let sum = 0, count = 0;
            subjectsList.forEach(subj => {
                const v = getSubjectPeriodAvg(s.id, subj, p.months);
                if (v !== '—' && !Number.isNaN(Number(v))) {
                    sum += Number(v);
                    count++;
                }
            });
            return count ? Math.round(sum / count) : '—';
        });

        html += `<tr data-student-summary-row="${s.id}" style="cursor:pointer; background:rgba(30,41,59,0.55);">`;
        html += `<td style="padding:7px 8px; border:1px solid rgba(255,255,255,0.08); font-weight:700; color:#f8fafc; white-space:nowrap; position:sticky; left:0; background:#172236; z-index:1;">${defaultExpanded ? '▾' : '▸'} ${s.last_name} ${s.first_name} <span style="font-size:11px; color:#93c5fd; font-weight:500;">(${subjectsList.length})</span></td>`;
        summaryAvgs.forEach(avg => {
            const color = avg === '—' ? '#64748b' : (avg >= 4 ? '#22c55e' : (avg >= 3 ? '#eab308' : '#ef4444'));
            html += `<td style="padding:6px; border:1px solid rgba(255,255,255,0.08); text-align:center; font-weight:700; color:${color};">${avg}</td>`;
        });
        html += '</tr>';

        subjectsList.forEach(subj => {
            html += `<tr data-student-sub-row="${s.id}" data-subject-name="${String(subj).replace(/"/g, '&quot;')}" style="${defaultExpanded ? '' : 'display:none;'} background:rgba(15,23,42,0.28);">`;
            html += `<td style="padding:5px 8px 5px 22px; border:1px solid rgba(255,255,255,0.06); font-weight:500; color:#cbd5e1; white-space:nowrap; position:sticky; left:0; background:#101827; z-index:1;">${subj}</td>`;
            periods.forEach(p => {
                const avg = getSubjectPeriodAvg(s.id, subj, p.months);
                const color = avg === '—' ? '#64748b' : (avg >= 4 ? '#22c55e' : (avg >= 3 ? '#eab308' : '#ef4444'));
                html += `<td style="padding:5px 6px; border:1px solid rgba(255,255,255,0.06); text-align:center; font-weight:700; color:${color};">${avg}</td>`;
            });
            html += '</tr>';
        });
    });

    html += '</tbody></table></div>';
         

    const borderlineRows = [];
    students.forEach(s => {
        subjectsList.forEach(subj => {
            ['I чет', 'II чет', 'I полуг', 'III чет', 'IV чет', 'II полуг', 'Год'].forEach((label, pIdx) => {
                const p = periods[pIdx];
                let sum = 0, count = 0;
                (p?.months || []).forEach(mk => {
                    (journalData || []).forEach(j => {
                        if (
                            String(j.student_id) === String(s.id) &&
                            String(j.subject || '') === String(subj) &&
                            String(j.date || '').startsWith(mk) &&
                            j.value !== 'Н' &&
                            !isNaN(Number(j.value))
                        ) {
                            sum += Number(j.value);
                            count++;
                        }
                    });
                });
                if (count > 0) {
                    const exactAvg = sum / count;
                    const rounded = Math.round(exactAvg);
                    if (Math.abs(exactAvg - (rounded - 0.5)) <= 0.12) {
                        borderlineRows.push(`${s.last_name} ${s.first_name} — ${subj} (${label}): ${exactAvg.toFixed(2)}`);
                    }
                }
            });
        });
    });

    if (borderlineRows.length > 0) {
        html += `
            <div style="padding:14px 16px; border-top:1px solid rgba(255,255,255,0.08); background:rgba(234,179,8,0.06);">
                <strong style="color:#fde047; font-size:13px; display:block; margin-bottom:6px;">Пограничные баллы за периоды (к проверке завучем/учителем):</strong>
                <div style="font-size:12px; color:#cbd5e1; line-height:1.5;">${borderlineRows.join(' • ')}</div>
            </div>
        `;
    }

    container.innerHTML = html;

    const studentSelect = container.querySelector('#myClassJournalStudentSelect');
    const subjectSelect = container.querySelector('#myClassJournalSubjectSelect');
    const toggleAllBtn = container.querySelector('#myClassJournalToggleAllBtn');
    let allExpanded = false;

    const applyJournalCompactFilters = () => {
        const chosenStudent = studentSelect?.value || '';
        const chosenSubject = subjectSelect?.value || '';

        container.querySelectorAll('[data-student-summary-row]').forEach(sumRow => {
            const stId = sumRow.dataset.studentSummaryRow;
            const visibleStudent = !chosenStudent || chosenStudent === stId;
            sumRow.style.display = visibleStudent ? '' : 'none';

            const subRows = container.querySelectorAll(`[data-student-sub-row="${stId}"]`);
            const shouldExpand = Boolean(chosenSubject) || (visibleStudent && (allExpanded || Boolean(chosenStudent)));

            const stObj = students.find(item => String(item.id) === String(stId));
            const labelText = stObj ? `${stObj.last_name} ${stObj.first_name}` : '';
            const firstCell = sumRow.querySelector('td');
            if (firstCell && labelText) {
                firstCell.innerHTML = `${shouldExpand ? '▾' : '▸'} ${labelText} <span style="font-size:11px; color:#93c5fd; font-weight:500;">(${subjectsList.length})</span>`;
            }

            subRows.forEach(sRow => {
                const subjMatch = !chosenSubject || sRow.dataset.subjectName === chosenSubject;
                sRow.style.display = (visibleStudent && shouldExpand && subjMatch) ? '' : 'none';
            });
        });
    };

    container.querySelectorAll('[data-student-summary-row]').forEach(sumRow => {
        sumRow.addEventListener('click', () => {
            const stId = sumRow.dataset.studentSummaryRow;
            const subRows = Array.from(container.querySelectorAll(`[data-student-sub-row="${stId}"]`));
            const chosenSubject = subjectSelect?.value || '';
            const targetRows = chosenSubject
                ? subRows.filter(r => r.dataset.subjectName === chosenSubject)
                : subRows;
            const currentlyVisible = targetRows.some(r => r.style.display !== 'none');
            targetRows.forEach(r => {
                r.style.display = currentlyVisible ? 'none' : '';
            });
            const stObj = students.find(item => String(item.id) === String(stId));
            const labelText = stObj ? `${stObj.last_name} ${stObj.first_name}` : '';
            const firstCell = sumRow.querySelector('td');
            if (firstCell && labelText) {
                firstCell.innerHTML = `${currentlyVisible ? '▸' : '▾'} ${labelText} <span style="font-size:11px; color:#93c5fd; font-weight:500;">(${subjectsList.length})</span>`;
            }
        });
    });

    studentSelect?.addEventListener('change', applyJournalCompactFilters);
    subjectSelect?.addEventListener('change', applyJournalCompactFilters);
    toggleAllBtn?.addEventListener('click', () => {
        allExpanded = !allExpanded;
        toggleAllBtn.textContent = allExpanded ? 'Свернуть всех' : 'Развернуть всех';
        applyJournalCompactFilters();
    });
}

function openAddStudentModal(grade, group, onSave) {
    const modal = document.createElement('div');
    modal.className = 'class-modal-overlay';
    modal.innerHTML = `
        <div class="class-modal-card">
            <h2 class="class-modal-title">Добавить ученика</h2>
            
            <datalist id="surnameList"></datalist>
            <datalist id="nameList"></datalist>

            <div class="class-modal-group">
                <label class="class-modal-label">Фамилия</label>
                <input type="text" class="class-modal-select" id="newStudLast" list="surnameList">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Имя</label>
                <input type="text" class="class-modal-select" id="newStudFirst" list="nameList">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Телефон</label>
                <input type="text" class="class-modal-select" id="newStudPhone">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Дата рождения</label>
                <input type="date" class="class-modal-select" id="newStudDate">
            </div>
            <div class="class-modal-actions">
                <button type="button" class="class-btn-primary" id="saveStudBtn">Сохранить</button>
                <button type="button" class="class-btn-secondary" id="cancelStudBtn">Отмена</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    (async () => {
        const { data: allStudents } = await supabaseClient.from('students').select('last_name, first_name');
        if (allStudents) {
            const surnames = [...new Set(allStudents.map(s => s.last_name))].filter(Boolean).sort();
            const names = [...new Set(allStudents.map(s => s.first_name))].filter(Boolean).sort();
            const sList = modal.querySelector('#surnameList');
            const nList = modal.querySelector('#nameList');
            if (sList) sList.innerHTML = surnames.map(s => `<option value="${s}">`).join('');
            if (nList) nList.innerHTML = names.map(n => `<option value="${n}">`).join('');
        }
    })();

    modal.querySelector('#saveStudBtn').onclick = async () => {
        const last_name = modal.querySelector('#newStudLast').value.trim();
        const first_name = modal.querySelector('#newStudFirst').value.trim();
        const phone = modal.querySelector('#newStudPhone').value.trim();
        const birthdate = modal.querySelector('#newStudDate').value;

        if (!last_name || !first_name) return showToast('Введите фамилию и имя');

        const className = group ? `${grade}-${group}` : `${grade}`;
        const finalBirthdate = birthdate ? birthdate : null;

        const { error } = await supabaseClient.from('students').insert([{
            last_name, 
            first_name, 
            phone: phone || null, 
            birthdate: finalBirthdate, 
            class_name: className
        }]);

        if (error) {
            showToast('Ошибка: ' + error.message);
        } else {
            showToast('Ученик добавлен');
            modal.remove();
            if (onSave) onSave();
        }
    };

    modal.querySelector('#cancelStudBtn').onclick = () => modal.remove();
}

function editStudent(id, oldLast, oldFirst, oldPhone, oldDate, className) {
    const modal = document.createElement('div');
    modal.className = 'class-modal-overlay';
    modal.innerHTML = `
        <div class="class-modal-card">
            <h2 class="class-modal-title">Редактировать ученика</h2>
            <div class="class-modal-group">
                <label class="class-modal-label">Фамилия</label>
                <input type="text" class="class-modal-select" id="editStudLast" value="${oldLast}">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Имя</label>
                <input type="text" class="class-modal-select" id="editStudFirst" value="${oldFirst}">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Телефон</label>
                <input type="text" class="class-modal-select" id="editStudPhone" value="${oldPhone}">
            </div>
            <div class="class-modal-group">
                <label class="class-modal-label">Дата рождения</label>
                <input type="date" class="class-modal-select" id="editStudDate" value="${oldDate}">
            </div>
            <div class="class-modal-actions">
                <button type="button" class="class-btn-primary" id="saveEditStudBtn">Сохранить</button>
                <button type="button" class="class-btn-secondary" id="cancelEditStudBtn">Отмена</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#saveEditStudBtn').onclick = async () => {
        const last_name = modal.querySelector('#editStudLast').value.trim();
        const first_name = modal.querySelector('#editStudFirst').value.trim();
        const phone = modal.querySelector('#editStudPhone').value.trim();
        const birthdate = modal.querySelector('#editStudDate').value;

        if (!last_name || !first_name) return showToast('Введите фамилию и имя');

        const { error } = await supabaseClient.from('students').update({
            last_name, first_name, phone: phone || null, birthdate: birthdate || null
        }).eq('id', id);

        if (error) {
            showToast('Ошибка: ' + error.message);
        } else {
            showToast('Ученик обновлен');
            modal.remove();
            const closeBtn = document.getElementById('closeStudentsScreenBtn');
            if (closeBtn) closeBtn.click();
            const closeMyClassBtn = document.getElementById('closeMyClassBtn');
            if (closeMyClassBtn) closeMyClassBtn.click();
        }
    };
    modal.querySelector('#cancelEditStudBtn').onclick = () => modal.remove();
}

async function deleteStudentFromDb(id, className) {
    showCustomConfirm('Удалить ученика из списка?', async () => {
        await supabaseClient.from('students').delete().eq('id', id);
        showToast('Ученик удален');
        const closeBtn = document.getElementById('closeStudentsScreenBtn');
        if (closeBtn) closeBtn.click();
        openStudentsListModal();
    });
}

/* ========================================
   13. БАЗА ДАННЫХ
======================================== */
async function openAdminJournal(className, subject) {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    
    localStorage.setItem('school_admin_journal', JSON.stringify({ className, subject }));
    localStorage.setItem(CURRENT_SCREEN_KEY, 'admin_journal');

    const screen = document.createElement('div');
        screen.className = 'db-screen-overlay';
    screen.style.zIndex = '2700';
    screen.style.overflow = 'visible';
    screen.innerHTML = `
        <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeAdminJournalBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Журнал — ${className} — ${subject}</h1>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
                <button type="button" class="db-edit-btn" id="adminPrevMonth" style="padding:6px 12px;">←</button>
                <span id="adminMonthLabel" style="color:#93c5fd; font-weight:600; min-width:130px; text-align:center;"></span>
                <button type="button" class="db-edit-btn" id="adminNextMonth" style="padding:6px 12px;">→</button>
            </div>
        </div>
        <div id="adminJournalBody" style="overflow:auto; background:rgba(255,255,255,0.02); border-radius:12px; border:1px solid rgba(255,255,255,0.05); max-height:calc(100vh - 120px);">
            <p style="padding:30px; text-align:center; color:#94a3b8;">Загрузка...</p>
        </div>
    `;
    document.body.appendChild(screen);
    screen.querySelector('#closeAdminJournalBtn').onclick = () => {
        localStorage.removeItem('school_admin_journal');
        localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
        screen.remove();
        openDatabaseModal(true);
    };

    const container = screen.querySelector('#adminJournalBody');
    const monthLabel = screen.querySelector('#adminMonthLabel');

    // Текущий месяц (по умолчанию)
    let adminMonth = new Date().getMonth();
    let adminYear = new Date().getFullYear();

    async function renderAdminJournal() {
        const monthKey = `${adminYear}-${String(adminMonth + 1).padStart(2, '0')}`;
        const daysInMonth = new Date(adminYear, adminMonth + 1, 0).getDate();
        monthLabel.textContent = `${MONTH_NAMES[adminMonth]} ${adminYear}`;

        container.innerHTML = '<p style="padding:30px; text-align:center; color:#94a3b8;">Загрузка...</p>';

        // Загружаем учеников
        const { data: students } = await supabaseClient.from('students').select('*').eq('class_name', className).order('last_name');
        if (!students || students.length === 0) {
            container.innerHTML = '<p style="padding:30px; text-align:center; color:#94a3b8;">В классе нет учеников.</p>';
            return;
        }

        // Загружаем оценки
        const startDate = `${monthKey}-01`;
        const endDate = `${monthKey}-${String(daysInMonth).padStart(2, '0')}`;
        const { data: journalData } = await supabaseClient.from('journal').select('*').eq('class_name', className).eq('subject', subject).gte('date', startDate).lte('date', endDate);

        let html = '<table style="width:100%; border-collapse:collapse; font-size:12px; white-space:nowrap;">';
        html += '<thead style="background:rgba(59,130,246,0.15); color:#93c5fd; position:sticky; top:0; z-index:2;">';
        html += '<tr><th style="padding:8px; border:1px solid rgba(255,255,255,0.08); position:sticky; left:0; background:#101827; z-index:3;">Ученик</th>';
        for (let d = 1; d <= daysInMonth; d++) {
            const date = new Date(adminYear, adminMonth, d);
            if (date.getDay() === 0) continue;
            html += `<th style="padding:6px; border:1px solid rgba(255,255,255,0.08);">${d}</th>`;
        }
        html += '</tr></thead><tbody>';

        students.forEach(s => {
            html += '<tr>';
            html += `<td style="padding:8px; border:1px solid rgba(255,255,255,0.08); position:sticky; left:0; background:#101827; font-weight:600; z-index:1;">${s.last_name} ${s.first_name}</td>`;
            for (let d = 1; d <= daysInMonth; d++) {
                const date = new Date(adminYear, adminMonth, d);
                if (date.getDay() === 0) continue;
                const dateStr = `${monthKey}-${String(d).padStart(2, '0')}`;
                const rec = journalData?.find(j => j.student_id === s.id && j.date === dateStr);
                const val = rec ? rec.value : '';
                const color = getAdminGradeColor(val);
                html += `<td class="admin-journal-cell" data-student="${s.id}" data-date="${dateStr}" style="padding:6px; border:1px solid rgba(255,255,255,0.08); text-align:center; cursor:pointer; color:${color}; font-weight:700;">${val}</td>`;
            }
            html += '</tr>';
        });
        html += '</tbody></table>';
        container.innerHTML = html;

        function getAdminGradeColor(val) {
            if (!val) return '#94a3b8';
            if (val === 'Н') return '#ef4444';
            const num = Number(val);
            if (num >= 9) return '#eab308';
            if (num >= 7) return '#22c55e';
            if (num >= 4) return '#f472b6';
            if (num >= 1) return '#ef4444';
            return '#94a3b8';
        }

        container.querySelectorAll('.admin-journal-cell').forEach(cell => {
            cell.addEventListener('click', (e) => {
                e.stopPropagation();
                const studentId = cell.dataset.student;
                const dateStr = cell.dataset.date;

                openGradeMenu(cell, studentId, subject, className, dateStr, () => {
                    const val = cell.textContent.trim();
                    cell.style.color = getAdminGradeColor(val);
                });
            });
        });
    }

    // Переключение месяцев
    screen.querySelector('#adminPrevMonth').onclick = () => {
        adminMonth--;
        if (adminMonth < 0) { adminMonth = 11; adminYear--; }
        renderAdminJournal();
    };
    screen.querySelector('#adminNextMonth').onclick = () => {
        adminMonth++;
        if (adminMonth > 11) { adminMonth = 0; adminYear++; }
        renderAdminJournal();
    };

    renderAdminJournal();
}

async function openAdminReportsModal(role) {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

    const config = getSchoolDatabaseConfig();
    const extraDb = getExtraSchoolDb();
    const allClasses = Object.entries(config.lettersByGrade || {}).flatMap(([g, letters]) =>
        (Array.isArray(letters) ? letters : []).map(l => `${g}-${l}`)
    );

    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
        <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeAdminReportsBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">Отчёты и контроль (${ROLE_LABELS[role] || role})</h1>
            </div>
        </div>
        <div id="adminReportsBody" style="display:flex; flex-direction:column; gap:16px;">
            <div class="db-card"><p style="color:#94a3b8; margin:0;">Формирование сводки...</p></div>
        </div>
    `;
    document.body.appendChild(screen);
    screen.querySelector('#closeAdminReportsBtn')?.addEventListener('click', () => screen.remove());

    const bodyEl = screen.querySelector('#adminReportsBody');
    const [{ data: allStudents }, { data: allJournal }] = await Promise.all([
        supabaseClient.from('students').select('id, class_name'),
        supabaseClient.from('journal').select('student_id, class_name, subject, value, date')
    ]);

    const studentsList = allStudents || [];
    const journalList = allJournal || [];

    const classRiskSummary = allClasses.map(clsName => {
        const clsJournal = journalList.filter(j => String(j.class_name || '') === clsName);
        const absCount = clsJournal.filter(j => String(j.value || '').trim().toUpperCase() === 'Н').length;
        const lowCount = clsJournal.filter(j => {
            const n = Number(String(j.value || '').trim());
            return String(j.value || '').trim() !== '' && !Number.isNaN(n) && n < PARENT_LOW_GRADE_THRESHOLD;
        }).length;
        const studCount = studentsList.filter(s => String(s.class_name || '') === clsName).length;
        return { clsName, studCount, absCount, lowCount, totalEntries: clsJournal.length };
    });

    const staffLoadSummary = (extraDb.staffNotes || [])
        .filter(s => s.role !== 'staff')
        .map(s => {
            const slots = Array.isArray(s.loadSlots) ? s.loadSlots : [];
            const hrs = slots.reduce((sum, sl) => {
                const m = String(sl).match(/•\s*(\d+)\s*ч$/);
                return sum + (m ? Number(m[1]) : 0);
            }, 0) + (s.homeroomClass ? 1 : 0);
            return {
                name: `${s.last_name || ''} ${s.first_name || ''}`.trim() || 'Сотрудник',
                roleTitle: ROLE_LABELS[s.role] || s.role || 'Учитель',
                homeroom: s.homeroomClass || '—',
                hours: hrs,
                slotsCount: slots.length
            };
        });

    bodyEl.innerHTML = `
        <div class="db-card">
            <h3 class="db-card-title">Сводка рисков по классам (пропуски «Н» и низкие оценки &lt; ${PARENT_LOW_GRADE_THRESHOLD})</h3>
            <div style="display:flex; flex-direction:column; gap:8px; max-height:320px; overflow-y:auto;">
                ${classRiskSummary.map(item => `
                    <div class="db-row-item">
                        <div>
                            <strong>${item.clsName}</strong>
                            <span style="font-size:12px; color:#94a3b8; margin-left:8px;">Учеников: ${item.studCount} • Записей в журнале: ${item.totalEntries}</span>
                        </div>
                        <div style="display:flex; gap:10px; font-size:13px;">
                            <span style="color:#fca5a5;">Н: <strong>${item.absCount}</strong></span>
                            <span style="color:#fde047;">Низких: <strong>${item.lowCount}</strong></span>
                        </div>
                    </div>
                `).join('') || '<p style="color:#94a3b8; margin:0;">Данные по классам отсутствуют</p>'}
            </div>
        </div>

        <div class="db-card">
            <h3 class="db-card-title">Нагрузка и классное руководство сотрудников</h3>
            <div style="display:flex; flex-direction:column; gap:8px; max-height:300px; overflow-y:auto;">
                ${staffLoadSummary.map(st => `
                    <div class="db-row-item">
                        <div>
                            <strong>${st.name}</strong> — <span style="color:#93c5fd;">${st.roleTitle}</span>
                            <div style="font-size:12px; color:#94a3b8;">Кл. рук.: ${st.homeroom} • Назначено слотов: ${st.slotsCount}</div>
                        </div>
                        <span class="db-badge">${st.hours} ч</span>
                    </div>
                `).join('') || '<p style="color:#94a3b8; margin:0;">Список сотрудников пуст</p>'}
            </div>
        </div>
    `;
}

function openDatabaseModal(canEdit) {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    localStorage.setItem(LAST_OPENED_MODAL_KEY, 'database');
    
    const config = getSchoolDatabaseConfig();
    let extraDb = getExtraSchoolDb();

    // --- АВТОМАТИЧЕСКАЯ СИНХРОНИЗАЦИЯ ПРИ ОТКРЫТИИ ---
    (async () => {
        try {
            const { data: sbProfiles } = await supabaseClient.from('profiles').select('*');
            if (sbProfiles && sbProfiles.length > 0) {
                let changed = false;
                sbProfiles.forEach(p => {
                    const fName = (p.first_name || '').trim();
                    const lName = (p.last_name || '').trim();
                    if (!fName || !lName) return;
                    
                    const key = normalizePersonKey(fName, lName);
                    const exists = extraDb.staffNotes.some(s => normalizePersonKey(s.first_name, s.last_name) === key);
                    
                    if (!exists) {
                        extraDb.staffNotes.push({
                            id: p.id || ('sync-' + Date.now()),
                            first_name: fName,
                            last_name: lName,
                            phone: p.phone || '',
                            role: p.role || 'teacher',
                            password: p.password || '',
                            homeroomClass: p.homeroom_class || '',
                            loadSlots: Array.isArray(p.load_slots) ? p.load_slots : [],
                            load: 'Не назначена'
                        });
                        changed = true;
                    }
                });
                
                if (changed) {
                    saveExtraSchoolDb(extraDb, false);
                    if (activeTab === 'staff') renderTabContent();
                }
            }
        } catch (e) {
            console.error('Ошибка автосинхронизации:', e);
        }
    })();
    // -------------------------------------------------

    const openLoadPickerModal = (roleValue, initialSlots, excludeId, onConfirm) => {
        if (roleValue === 'staff') return showToast('Для техперсонала выбор учебных часов и классов недоступен');
        
        const takenSlots = new Set();
        extraDb.staffNotes.forEach(s => {
            if (s.role === 'staff') return;
            if (excludeId && s.id === excludeId) return;
            (s.loadSlots || []).forEach(slot => takenSlots.add(slot));
        });

        const selectedSlots = new Set(initialSlots || []);
        let filterGrade = 'all';
        const selectedFilterGroups = new Set();
        const selectedFilterSubjects = new Set();
        let openDropdown = null;

        const pickerOverlay = document.createElement('div');
        pickerOverlay.className = 'class-modal-overlay';
        pickerOverlay.style.zIndex = '2760';
        pickerOverlay.innerHTML = `
            <div class="class-modal-card" style="max-width:680px;">
                <h2 class="class-modal-title">Выбор нагрузки: часы, предметы, классы</h2>
                <div class="class-modal-group">
                    <div class="class-modal-group" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:10px;">
                    <div>
                        <label class="class-modal-label">Класс (1–11)</label>
                        <select class="class-modal-select" id="loadFilterGrade">
                            <option value="all">Все классы (1–11)</option>
                            ${Array.from({ length: 11 }, (_, i) => i + 1).map(g => `<option value="${g}">${g} класс</option>`).join('')}
                        </select>
                    </div>
                    <div style="position:relative;">
                        <label class="class-modal-label">Группа</label>
                        <button type="button" class="class-modal-select" id="loadFilterGroupBtn" style="text-align:left; cursor:pointer; display:flex; justify-content:space-between; align-items:center;">
                            <span id="loadFilterGroupLabel">Все группы</span>
                            <span>▾</span>
                        </button>
                        <div id="loadFilterGroupMenu" hidden style="position:absolute; top:100%; left:0; right:0; z-index:20; margin-top:4px; background:#0f172a; border:1px solid rgba(148,163,184,0.25); border-radius:10px; padding:8px; max-height:200px; overflow-y:auto; display:flex; flex-direction:column; gap:6px; box-shadow:0 12px 28px rgba(0,0,0,0.45);"></div>
                    </div>
                    <div style="position:relative;">
                        <label class="class-modal-label">Предмет</label>
                        <button type="button" class="class-modal-select" id="loadFilterSubjectBtn" style="text-align:left; cursor:pointer; display:flex; justify-content:space-between; align-items:center;">
                            <span id="loadFilterSubjectLabel">Все предметы</span>
                            <span>▾</span>
                        </button>
                        <div id="loadFilterSubjectMenu" hidden style="position:absolute; top:100%; left:0; right:0; z-index:20; margin-top:4px; background:#0f172a; border:1px solid rgba(148,163,184,0.25); border-radius:10px; padding:8px; max-height:200px; overflow-y:auto; display:flex; flex-direction:column; gap:6px; box-shadow:0 12px 28px rgba(0,0,0,0.45);"></div>
                    </div>
                </div>
                <div class="class-modal-group" id="loadSlotsContainer" style="display:flex; flex-direction:column; gap:8px; max-height:320px; overflow-y:auto;"></div>
                <div class="class-modal-actions">
                    <button type="button" class="class-btn-primary" id="confirmLoadBtn">Применить нагрузку</button>
                    <button type="button" class="class-btn-secondary" id="cancelLoadBtn">Отмена</button>
                </div>
            </div>
        `;
        document.body.appendChild(pickerOverlay);

        const slotsContainer = pickerOverlay.querySelector('#loadSlotsContainer');
        const gradeFilterEl = pickerOverlay.querySelector('#loadFilterGrade');
        const groupBtnEl = pickerOverlay.querySelector('#loadFilterGroupBtn');
        const groupLabelEl = pickerOverlay.querySelector('#loadFilterGroupLabel');
        const groupMenuEl = pickerOverlay.querySelector('#loadFilterGroupMenu');
        const subjectBtnEl = pickerOverlay.querySelector('#loadFilterSubjectBtn');
        const subjectLabelEl = pickerOverlay.querySelector('#loadFilterSubjectLabel');
        const subjectMenuEl = pickerOverlay.querySelector('#loadFilterSubjectMenu');

        const syncDropdownVisibility = () => {
            groupMenuEl.hidden = openDropdown !== 'group';
            subjectMenuEl.hidden = openDropdown !== 'subject';
        };

        const getSubjectsForClassSlot = (grade, group) => {
            const classKey = `${grade}-${group}`;
            const byClass = config.subjectsByClass && Array.isArray(config.subjectsByClass[classKey]) ? config.subjectsByClass[classKey] : null;
            if (byClass && byClass.length > 0) return byClass;
            return config.subjectsByGrade[grade] || [];
        };

        const getHoursForClassSubject = (grade, group, subject) => {
            const classKey = `${grade}-${group}`;
            const map = config.hoursByClassSubject && config.hoursByClassSubject[classKey];
            if (map && typeof map[subject] === 'number' && map[subject] > 0) return map[subject];
            return 2;
        };

        const syncFilterOptions = () => {
            const groupsSet = new Set();
            const subjectsSet = new Set();

            for (let g = 1; g <= 11; g++) {
                if (filterGrade !== 'all' && Number(filterGrade) !== g) continue;
                const groups = config.lettersByGrade[g] || [];
                groups.forEach(grp => {
                    groupsSet.add(grp);
                    if (selectedFilterGroups.size > 0 && !selectedFilterGroups.has(grp)) return;
                    getSubjectsForClassSlot(g, grp).forEach(subj => subjectsSet.add(subj));
                });
            }

            const groupsArr = Array.from(groupsSet);
            Array.from(selectedFilterGroups).forEach(grp => { if (!groupsArr.includes(grp)) selectedFilterGroups.delete(grp); });
            groupLabelEl.textContent = selectedFilterGroups.size > 0 ? Array.from(selectedFilterGroups).join(', ') : 'Все группы';
            groupMenuEl.innerHTML = groupsArr.length ? groupsArr.map(grp => {
                const isActive = selectedFilterGroups.has(grp);
                return `<label class="load-slot-item" style="padding:6px 8px; cursor:pointer; font-size:13px;"><span><input type="checkbox" ${isActive ? 'checked' : ''} data-filter-group="${grp}"> ${grp}</span></label>`;
            }).join('') : `<span style="color:#94a3b8; font-size:12px; padding:4px;">Группы не найдены</span>`;

            const subjectsArr = Array.from(subjectsSet);
            Array.from(selectedFilterSubjects).forEach(subj => { if (!subjectsArr.includes(subj)) selectedFilterSubjects.delete(subj); });
            subjectLabelEl.textContent = selectedFilterSubjects.size > 0 ? Array.from(selectedFilterSubjects).join(', ') : 'Все предметы';
            subjectMenuEl.innerHTML = subjectsArr.length ? subjectsArr.map(subj => {
                const isActive = selectedFilterSubjects.has(subj);
                const safeSubj = subj.replace(/"/g, '&quot;');
                return `<label class="load-slot-item" style="padding:6px 8px; cursor:pointer; font-size:13px;"><span><input type="checkbox" ${isActive ? 'checked' : ''} data-filter-subj="${safeSubj}"> ${subj}</span></label>`;
            }).join('') : `<span style="color:#94a3b8; font-size:12px; padding:4px;">Предметы не найдены</span>`;

            groupMenuEl.querySelectorAll('input[data-filter-group]').forEach(cb => {
                cb.addEventListener('change', () => {
                    if (cb.checked) selectedFilterGroups.add(cb.dataset.filterGroup);
                    else selectedFilterGroups.delete(cb.dataset.filterGroup);
                    renderSlots();
                });
            });

            subjectMenuEl.querySelectorAll('input[data-filter-subj]').forEach(cb => {
                cb.addEventListener('change', () => {
                    if (cb.checked) selectedFilterSubjects.add(cb.dataset.filterSubj);
                    else selectedFilterSubjects.delete(cb.dataset.filterSubj);
                    renderSlots();
                });
            });
            syncDropdownVisibility();
        };

        const renderSlots = () => {
            syncFilterOptions();
            const allSlots = [];
            for (let g = 1; g <= 11; g++) {
                if (filterGrade !== 'all' && Number(filterGrade) !== g) continue;
                const groups = config.lettersByGrade[g] || [];
                groups.forEach(grp => {
                    if (selectedFilterGroups.size > 0 && !selectedFilterGroups.has(grp)) return;
                    getSubjectsForClassSlot(g, grp).forEach(subj => {
                        if (selectedFilterSubjects.size > 0 && !selectedFilterSubjects.has(subj)) return;
                        const hrs = getHoursForClassSubject(g, grp, subj);
                        allSlots.push(`${g}-${grp} • ${subj} • ${hrs}ч`);
                    });
                });
            }

            if (allSlots.length === 0) {
                slotsContainer.innerHTML = `<p style="color:#94a3b8;">По выбранным фильтрам слоты не найдены</p>`;
                return;
            }

            slotsContainer.innerHTML = allSlots.map(slot => {
                const isTaken = takenSlots.has(slot);
                const isChecked = selectedSlots.has(slot);
                const safeSlot = slot.replace(/"/g, '&quot;');
                return `
                    <label class="load-slot-item ${isTaken ? 'taken' : ''}">
                        <span><input type="checkbox" ${isChecked ? 'checked' : ''} ${isTaken ? 'disabled' : ''} data-slot="${safeSlot}"> ${slot}</span>
                        <span style="font-size:11px; color:${isTaken ? '#f87171' : '#60a5fa'};">${isTaken ? 'Занято' : 'Вакантно'}</span>
                    </label>
                `;
            }).join('');

            slotsContainer.querySelectorAll('input[type="checkbox"][data-slot]').forEach(cb => {
                cb.addEventListener('change', () => {
                    const s = cb.dataset.slot;
                    if (cb.checked) selectedSlots.add(s);
                    else selectedSlots.delete(s);
                });
            });
        };

        groupBtnEl.addEventListener('click', (e) => { e.stopPropagation(); openDropdown = openDropdown === 'group' ? null : 'group'; syncDropdownVisibility(); });
        subjectBtnEl.addEventListener('click', (e) => { e.stopPropagation(); openDropdown = openDropdown === 'subject' ? null : 'subject'; syncDropdownVisibility(); });
        pickerOverlay.addEventListener('click', (e) => {
            if (!e.target.closest('#loadFilterGroupBtn') && !e.target.closest('#loadFilterGroupMenu') && !e.target.closest('#loadFilterSubjectBtn') && !e.target.closest('#loadFilterSubjectMenu')) {
                openDropdown = null;
                syncDropdownVisibility();
            }
        });
        gradeFilterEl.addEventListener('change', () => { filterGrade = gradeFilterEl.value; renderSlots(); });
        renderSlots();

        pickerOverlay.querySelector('#confirmLoadBtn').addEventListener('click', () => { onConfirm(Array.from(selectedSlots)); pickerOverlay.remove(); });
        pickerOverlay.querySelector('#cancelLoadBtn').addEventListener('click', () => pickerOverlay.remove());
        pickerOverlay.addEventListener('click', (e) => { if (e.target === pickerOverlay) pickerOverlay.remove(); });
    };

    let activeTab = 'classes';
    let activeGrade = 7;
    let activeGroup = (config.lettersByGrade[7] || [])[0] || '';
    let searchQuery = '';

    const screen = document.createElement('div');
    screen.className = 'db-screen-overlay';
    screen.innerHTML = `
        <div class="db-screen-header">
            <div style="display:flex; align-items:center; gap:14px;">
                <button type="button" class="back-button" id="closeDbScreenBtn" style="margin:0;"><span>←</span> Назад</button>
                <h1 style="margin:0; font-size:24px;">База данных гимназии</h1>
            </div>
            <input type="text" id="dbSearchInput" class="db-inline-input" style="max-width:280px;" placeholder="Поиск по классам, предметам, кабинетам...">
        </div>

        <div class="db-stats-row" id="dbStatsRow"></div>

                <div class="db-tabs">
            <button type="button" class="db-tab-btn active" data-tab="classes">Классы, группы и предметы</button>
            <button type="button" class="db-tab-btn" data-tab="rooms">Кабинеты и фонд</button>
            <button type="button" class="db-tab-btn" data-tab="staff">Отдел кадров: доб/редак/уд</button>
            <button type="button" class="db-tab-btn" data-tab="journals">Журналы всех классов</button>
            <button type="button" class="db-tab-btn" data-tab="news">Новости и объявления</button>
        </div>

        <div id="dbContentArea"></div>
    `;
    document.body.appendChild(screen);

    const contentArea = screen.querySelector('#dbContentArea');
    const statsRow = screen.querySelector('#dbStatsRow');
    const searchInput = screen.querySelector('#dbSearchInput');

    function renderStats() {
        const totalClasses = Object.keys(config.lettersByGrade).reduce((acc, g) => acc + (config.lettersByGrade[g]?.length || 0), 0);
        const totalSubjects = new Set(Object.values(config.subjectsByGrade).flat()).size;

        statsRow.innerHTML = `
            <div class="db-stat-box"><div class="db-stat-value">${totalClasses}</div><div class="db-stat-label">Активных классов</div></div>
            <div class="db-stat-box"><div class="db-stat-value">${totalSubjects}</div><div class="db-stat-label">Уникальных предметов</div></div>
            <div class="db-stat-box"><div class="db-stat-value">${extraDb.rooms.length}</div><div class="db-stat-label">Кабинетов в базе</div></div>
            <div class="db-stat-box"><div class="db-stat-value">${canEdit ? 'Редактирование' : 'Просмотр'}</div><div class="db-stat-label">Уровень доступа</div></div>
        `;
    }

    function renderTabContent() {
        renderStats();
        const q = searchQuery.trim().toLowerCase();

        if (activeTab === 'classes') {
            if (!config.subjectsByClass) config.subjectsByClass = {};
            if (!config.hoursByClassSubject) config.hoursByClassSubject = {};
            const gradeLetters = config.lettersByGrade[activeGrade] || [];
            if (!activeGroup || !gradeLetters.includes(activeGroup)) activeGroup = gradeLetters[0] || '';
            const classKey = activeGroup ? `${activeGrade}-${activeGroup}` : `${activeGrade}`;
            const savedClassSubjects = Array.isArray(config.subjectsByClass[classKey]) ? config.subjectsByClass[classKey] : (config.subjectsByGrade[activeGrade] || []);
            const subjectsPool = Array.from(new Set([...(config.subjectsByGrade[activeGrade] || []), ...savedClassSubjects]));
            const filteredLetters = gradeLetters.filter(l => !q || `${activeGrade}-${l}`.toLowerCase().includes(q));
            const filteredSubjects = subjectsPool.filter(s => !q || s.toLowerCase().includes(q));
            const classHoursMap = config.hoursByClassSubject[classKey] || {};

            contentArea.innerHTML = `
                <div class="db-panel-grid" style="grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:12px;">
                    <div class="db-card" style="padding:14px;">
                        <h3 class="db-card-title" style="margin-bottom:10px; font-size:15px;">1. Класс и 2. Группа</h3>
                        <div class="class-modal-group" style="margin-bottom:10px;">
                            <div class="class-chips-wrap" id="dbGradeChips" style="gap:5px;">
                                ${Array.from({ length: 11 }, (_, idx) => idx + 1).map(g => `<button type="button" class="class-chip-btn ${g === activeGrade ? 'active' : ''}" style="padding:5px 9px; font-size:12px;" data-db-grade="${g}">${g}</button>`).join('')}
                            </div>
                        </div>
                        <div class="class-modal-group" style="margin-bottom:10px;">
                            <div class="class-chips-wrap" id="dbGroupChips" style="gap:5px; max-height:92px; overflow-y:auto;">
                                ${filteredLetters.map(l => {
                                    const isActive = (l === activeGroup) ? "active" : "";
                                    return `<button type="button" class="class-chip-btn ${isActive}" style="padding:5px 9px; font-size:12px;" data-db-group="${l}">${activeGrade}-${l}</button>`;
                                }).join('') || '<span style="color:#94a3b8; font-size:12px;">Группы не найдены</span>'}
                            </div>
                        </div>
                        ${canEdit ? `
                            <div class="db-inline-form" style="gap:6px; margin-top:8px;">
                                <input type="text" id="dbNewGroupInput" maxlength="3" class="db-inline-input" style="max-width:95px; height:34px; padding:4px 8px; font-size:12px;" placeholder="Буква">
                                <button type="button" class="db-edit-btn" id="dbAddGroupBtn" style="padding:6px 10px; font-size:12px;">+ Группа</button>
                            </div>
                        ` : ''}
                    </div>

                    <div class="db-card" style="padding:14px;">
                        <h3 class="db-card-title" style="margin-bottom:10px; font-size:15px;">3. Предметы и часы — ${classKey}</h3>
                        <div style="display:flex; flex-direction:column; gap:6px; max-height:260px; overflow-y:auto; padding-right:2px;" id="dbSubjectHoursList">
                            ${filteredSubjects.map(s => {
                                const isChecked = savedClassSubjects.includes(s);
                                const hrs = Number(classHoursMap[s] ?? 2);
                                return `
                                    <div class="db-row-item" style="padding:6px 10px; gap:10px; font-size:13px;">
                                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; flex:1; min-width:0; margin:0; white-space:nowrap;">
                                            <input type="checkbox" ${isChecked ? 'checked' : ''} ${canEdit ? '' : 'disabled'} data-db-subj-check="${s}">
                                            <span>${s}</span>
                                        </label>
                                        <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                                            <input type="number" min="1" max="20" value="${hrs}" ${canEdit ? '' : 'disabled'} class="db-inline-input" style="width:54px; height:28px; padding:2px 6px; font-size:12px; text-align:center;" title="Часы" data-db-subj-hours="${s}">
                                            <span style="font-size:12px; color:#94a3b8;">ч</span>
                                        </div>
                                    </div>
                                `;
                            }).join('') || '<span style="color:#94a3b8; font-size:12px;">Предметы не заданы</span>'}
                        </div>
                        ${canEdit ? `
                            <div class="db-inline-form" style="gap:6px; margin-top:8px;">
                                <input type="text" id="dbNewSubjInput" class="db-inline-input" style="height:34px; padding:4px 8px; font-size:12px;" placeholder="Новый предмет">
                                <input type="number" id="dbNewSubjHoursInput" min="1" max="20" value="2" class="db-inline-input" style="max-width:64px; height:34px; padding:4px 6px; font-size:12px; text-align:center;" placeholder="Часы">
                                <button type="button" class="db-edit-btn" id="dbAddSubjBtn" style="padding:6px 10px; font-size:12px;">+ Предмет</button>
                            </div>
                            <div class="db-inline-form" style="margin-top:8px;">
                                <button type="button" class="class-btn-primary" id="dbSaveClassSubjectsBtn" style="height:36px; font-size:13px;">Сохранить для ${classKey}</button>
                            </div>
                        ` : ''}
                    </div>
                </div>
            `;

            const draftSubjects = new Set(savedClassSubjects);
            const draftHours = { ...classHoursMap };

            contentArea.querySelectorAll('[data-db-grade]').forEach(btn => {
                btn.addEventListener('click', () => {
                    activeGrade = Number(btn.dataset.dbGrade);
                    const nextLetters = config.lettersByGrade[activeGrade] || [];
                    activeGroup = nextLetters.includes(activeGroup) ? activeGroup : (nextLetters[0] || '');
                    renderTabContent();
                });
            });

            contentArea.querySelectorAll('[data-db-group]').forEach(btn => {
                btn.addEventListener('click', () => {
                    activeGroup = btn.dataset.dbGroup;
                    renderTabContent();
                });
            });

            if (canEdit) {
                contentArea.querySelectorAll('[data-db-subj-check]').forEach(cb => {
                    cb.addEventListener('change', () => {
                        const subj = cb.dataset.dbSubjCheck;
                        if (cb.checked) draftSubjects.add(subj);
                        else draftSubjects.delete(subj);
                    });
                });

                contentArea.querySelectorAll('[data-db-subj-hours]').forEach(inp => {
                    inp.addEventListener('change', () => {
                        const subj = inp.dataset.dbSubjHours;
                        const val = Math.max(1, Number(inp.value) || 1);
                        inp.value = val;
                        draftHours[subj] = val;
                    });
                });

                contentArea.querySelector('#dbAddGroupBtn')?.addEventListener('click', () => {
                    const input = contentArea.querySelector('#dbNewGroupInput');
                    const letter = input.value.trim().toUpperCase();
                    if (!letter) return showToast('Введите букву группы');
                    const current = config.lettersByGrade[activeGrade] || [];
                    if (!current.includes(letter)) {
                        config.lettersByGrade[activeGrade] = [...current, letter];
                        saveSchoolDatabaseConfig(config);
                    }
                    activeGroup = letter;
                    input.value = '';
                    showToast(`Группа ${activeGrade}-${letter} добавлена`);
                    renderTabContent();
                });

                contentArea.querySelector('#dbAddSubjBtn')?.addEventListener('click', () => {
                    const input = contentArea.querySelector('#dbNewSubjInput');
                    const hoursInput = contentArea.querySelector('#dbNewSubjHoursInput');
                    const subj = input.value.trim();
                    const hrs = Math.max(1, Number(hoursInput?.value) || 2);
                    if (!subj) return showToast('Введите название предмета');
                    const gradePool = config.subjectsByGrade[activeGrade] || [];
                    if (!gradePool.includes(subj)) {
                        config.subjectsByGrade[activeGrade] = [...gradePool, subj];
                    }
                    draftSubjects.add(subj);
                    draftHours[subj] = hrs;
                    config.subjectsByClass[classKey] = Array.from(draftSubjects);
                    config.hoursByClassSubject[classKey] = { ...(config.hoursByClassSubject[classKey] || {}), [subj]: hrs };
                    saveSchoolDatabaseConfig(config);
                    input.value = '';
                    if (hoursInput) hoursInput.value = '2';
                    showToast(`Предмет «${subj}» (${hrs} ч) добавлен для ${classKey}`);
                    renderTabContent();
                });

                contentArea.querySelector('#dbSaveClassSubjectsBtn')?.addEventListener('click', () => {
                    config.subjectsByClass[classKey] = Array.from(draftSubjects);
                    config.hoursByClassSubject[classKey] = { ...draftHours };
                    saveSchoolDatabaseConfig(config);
                    showToast(`Предметы и часы для ${classKey} сохранены`);
                    renderTabContent();
                });
            }
            return;
        }

        if (activeTab === 'rooms') {
            const filteredRooms = extraDb.rooms.filter(r => !q || r.toLowerCase().includes(q));
            contentArea.innerHTML = `
                <div class="db-card">
                    <h3 class="db-card-title">Аудитории и кабинеты</h3>
                    ${filteredRooms.map((room, idx) => `
                        <div class="db-row-item">
                            <span>${room}</span>
                            ${canEdit ? `<button type="button" class="db-danger-btn" data-del-room="${idx}">Удалить</button>` : ''}
                        </div>
                    `).join('') || '<p style="color:#94a3b8;">Кабинеты не найдены</p>'}
                    ${canEdit ? `
                        <div class="db-inline-form">
                            <input type="text" id="newRoomInput" class="db-inline-input" placeholder="Например: Каб. 305 или Спортзал">
                            <button type="button" class="class-btn-primary" id="addRoomBtn" style="flex:0 0 auto; padding:0 18px;">Добавить</button>
                        </div>
                    ` : ''}
                </div>
            `;
            if (canEdit) {
                contentArea.querySelector('#addRoomBtn')?.addEventListener('click', () => {
                    const input = contentArea.querySelector('#newRoomInput');
                    const val = input.value.trim();
                    if (!val) return showToast('Введите название кабинета');
                    extraDb.rooms.push(val);
                    saveExtraSchoolDb(extraDb);
                    showToast('Кабинет добавлен в базу');
                    renderTabContent();
                });
                contentArea.querySelectorAll('[data-del-room]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const i = Number(btn.dataset.delRoom);
                        extraDb.rooms.splice(i, 1);
                        saveExtraSchoolDb(extraDb);
                        showToast('Кабинет удалён');
                        renderTabContent();
                    });
                });
            }
            return;
        }

        if (activeTab === 'staff') {
            const deletedStaffKeys = new Set(Array.isArray(extraDb.deletedStaffKeys) ? extraDb.deletedStaffKeys : []);
            
            const persistStaffState = () => {
                extraDb.deletedStaffKeys = Array.from(deletedStaffKeys);
                saveExtraSchoolDb(extraDb);
                savePreapprovedStaff(getPreapprovedStaff());
            };

            const list = extraDb.staffNotes.filter(item => {
                const full = `${item.last_name || ''} ${item.first_name || ''} ${ROLE_LABELS[item.role] || item.role || ''} ${item.phone || ''}`;
                return !q || full.toLowerCase().includes(q);
            });

            contentArea.innerHTML = `
                <div class="db-card">
                    <h3 class="db-card-title">
                        Отдел кадров: добавить/редактировать/удалить
                    </h3>
                    ${list.map((item, realIdx) => {
                        const roleTitle = ROLE_LABELS[item.role] || item.role || 'Сотрудник';
                        const displayFullName = `${item.last_name || ''} ${item.first_name || ''}`.trim() || 'Без имени';
                        const isDirector = item.role === 'director' || isLockedDirector(item);
                        const cleanPhone = item.phone ? item.phone.replace(/[^+\d]/g, '') : '';
                        return `
                            <div class="db-row-item">
                                <div>
                                    <strong>${displayFullName}</strong> — <span style="color:#93c5fd;">${roleTitle}</span>
                                    <div style="font-size:12px; color:#94a3b8;">
                                        ${item.phone ? `Тел: <a href="tel:${cleanPhone}" style="color:#60a5fa; text-decoration:none; border-bottom:1px dashed #60a5fa;">${item.phone}</a>` : 'Телефон не указан'}
                                        ${item.password ? ` • Пароль: <strong style="color:#fca5a5;">${item.password}</strong>` : ''}
                                        ${item.homeroomClass ? ` • Кл. рук.: <strong style="color:#60a5fa;">${item.homeroomClass}</strong>` : ''}
                                    </div>
                                </div>
                                ${canEdit ? `
                                    <div style="display:flex; gap:8px;">
                                        ${isDirector ? '' : `<button type="button" class="db-edit-btn" data-edit-staff="${realIdx}">✏️ Изменить</button>`}
                                        ${isDirector ? '' : `<button type="button" class="db-danger-btn" data-del-staff="${realIdx}">Удалить</button>`}
                                    </div>
                                ` : ''}
                            </div>
                        `;
                    }).join('') || '<p style="color:#94a3b8;">Записи не найдены</p>'}

                    ${canEdit ? `
                        <div style="margin-top: 20px; padding-top: 15px; border-top: 1px dashed rgba(255,255,255,0.1);">
                            <h4 style="color:#f8fafc; margin-bottom:10px; font-size:14px;">Добавить нового сотрудника</h4>
                            <div class="db-inline-form" style="flex-wrap: wrap; gap: 10px;">
                                <input type="text" id="newStaffLast" class="db-inline-input" placeholder="Фамилия" style="flex: 1; min-width: 120px;">
                                <input type="text" id="newStaffFirst" class="db-inline-input" placeholder="Имя" style="flex: 1; min-width: 120px;">
                                <input type="text" id="newStaffPhone" class="db-inline-input" placeholder="Телефон" style="flex: 1; min-width: 120px;">
                                <select id="newStaffRole" class="class-modal-select" style="flex: 1; min-width: 120px; height: 40px;">
                                    <option value="teacher">Учитель</option>
                                    <option value="deputy">Завуч</option>
                                    <option value="staff">Техперсонал</option>
                                </select>
                                
                                <div id="newHomeroomGroup" style="flex: 1; min-width: 120px;">
                                    ${(() => {
                                        const takenHomerooms = new Set(
                                            (extraDb.staffNotes || [])
                                                .map(s => String(s.homeroomClass || '').trim())
                                                .filter(Boolean)
                                        );
                                        const availableHomerooms = [7, 8, 9, 10, 11].flatMap(g =>
                                            (config.lettersByGrade[g] || [])
                                                .map(l => `${g}-${l}`)
                                                .filter(cls => !takenHomerooms.has(cls))
                                        );
                                        return `
                                            <select id="newStaffHomeroom" class="class-modal-select" style="width: 100%; height: 40px;" ${availableHomerooms.length === 0 ? 'disabled' : ''}>
                                                <option value="">${availableHomerooms.length === 0 ? 'Кл. руководство: Все заняты' : 'Кл. руководство: Нет'}</option>
                                                ${availableHomerooms.map(cls => `<option value="${cls}">${cls}</option>`).join('')}
                                            </select>
                                        `;
                                    })()}
                                </div>

                                <input type="text" id="newStaffPass" class="db-inline-input" placeholder="Пароль" style="flex: 1; min-width: 100px;">
                                <input type="hidden" id="newStaffLoadSlots" value="">
                                
                                <div id="newLoadGroup" style="flex: 1; min-width: 120px;">
                                    <button type="button" class="db-edit-btn" id="btnPickLoad" style="width: 100%; height: 40px; padding: 0 15px;">Выбрать нагрузку</button>
                                </div>
                                
                                <button type="button" class="class-btn-primary" id="btnAddStaff" style="padding: 0 20px; height: 40px;">Добавить</button>
                            </div>
                        </div>
                    ` : ''}
                </div>
            `;

            if (canEdit) {
                contentArea.querySelectorAll('[data-edit-staff]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const idx = Number(btn.dataset.editStaff);
                        const currentItem = extraDb.staffNotes[idx];
                        if (!currentItem) return;

                        const isDirector = currentItem.role === 'director' || isLockedDirector(currentItem);
                        if (isDirector) return showToast('Профиль директора редактировать нельзя');

                        const editOverlay = document.createElement('div');
                        editOverlay.className = 'class-modal-overlay';
                        editOverlay.style.zIndex = '2750';
                        editOverlay.innerHTML = `
                            <div class="class-modal-card">
                                <h2 class="class-modal-title">Редактировать сотрудника</h2>
                                <div class="class-modal-group">
                                    <label class="class-modal-label">Фамилия</label>
                                    <input type="text" class="class-modal-select" id="editStaffLast" value="${(currentItem.last_name || '').replace(/"/g, '&quot;')}">
                                </div>
                                <div class="class-modal-group">
                                    <label class="class-modal-label">Имя</label>
                                    <input type="text" class="class-modal-select" id="editStaffFirst" value="${(currentItem.first_name || '').replace(/"/g, '&quot;')}">
                                </div>
                                <div class="class-modal-group">
                                    <label class="class-modal-label">Телефон</label>
                                    <input type="text" class="class-modal-select" id="editStaffPhone" value="${(currentItem.phone || '').replace(/"/g, '&quot;')}">
                                </div>
                                <div class="class-modal-group">
                                    <label class="class-modal-label">Должность</label>
                                    <select class="class-modal-select" id="editStaffRole">
                                        <option value="teacher" ${currentItem.role === 'teacher' ? 'selected' : ''}>Учитель</option>
                                        <option value="deputy" ${currentItem.role === 'deputy' ? 'selected' : ''}>Завуч</option>
                                        <option value="staff" ${currentItem.role === 'staff' ? 'selected' : ''}>Техперсонал</option>
                                    </select>
                                </div>
                                <div class="class-modal-group" id="editHomeroomGroup">
                                    <label class="class-modal-label">Классное руководство</label>
                                    ${(() => {
                                        const takenHomerooms = new Set(
                                            (extraDb.staffNotes || [])
                                                .filter((_, eIdx) => eIdx !== idx)
                                                .map(s => String(s.homeroomClass || '').trim())
                                                .filter(Boolean)
                                        );
                                        const editableHomerooms = [7, 8, 9, 10, 11].flatMap(g =>
                                            (config.lettersByGrade[g] || [])
                                                .map(l => `${g}-${l}`)
                                                .filter(cls => !takenHomerooms.has(cls) || currentItem.homeroomClass === cls)
                                        );
                                        return `
                                            <select class="class-modal-select" id="editStaffHomeroom">
                                                <option value="">Нет</option>
                                                ${editableHomerooms.map(cls => `<option value="${cls}" ${currentItem.homeroomClass === cls ? 'selected' : ''}>${cls}</option>`).join('')}
                                            </select>
                                        `;
                                    })()}
                                </div>
                                <div class="class-modal-group">
                                    <label class="class-modal-label">Пароль</label>
                                    <input type="text" class="class-modal-select" id="editStaffPass" value="${(currentItem.password || '').replace(/"/g, '&quot;')}">
                                </div>
                                <div class="class-modal-group" id="editLoadGroup">
                                    <label class="class-modal-label">Нагрузка / классы</label>
                                    <button type="button" class="load-picker-btn" id="editStaffLoadBtn">${currentItem.loadSlots?.length ? currentItem.loadSlots.join(', ') : 'Выбрать нагрузку'}</button>
                                </div>
                                <div class="class-modal-actions">
                                    <button type="button" class="class-btn-primary" id="saveStaffEditBtn">Сохранить</button>
                                    <button type="button" class="class-btn-secondary" id="cancelStaffEditBtn">Отмена</button>
                                </div>
                            </div>
                        `;
                        document.body.appendChild(editOverlay);

                        const roleSel = editOverlay.querySelector('#editStaffRole');
                        const homeroomGroup = editOverlay.querySelector('#editHomeroomGroup');
                        const loadGroup = editOverlay.querySelector('#editLoadGroup');
                        const loadBtn = editOverlay.querySelector('#editStaffLoadBtn');

                        const toggleStaffFields = () => {
                            const isStaff = roleSel.value === 'staff';
                            homeroomGroup.style.display = isStaff ? 'none' : 'block';
                            loadGroup.style.display = isStaff ? 'none' : 'block';
                        };
                        roleSel.addEventListener('change', toggleStaffFields);
                        toggleStaffFields();

                        let newSlots = currentItem.loadSlots || [];
                        loadBtn.addEventListener('click', () => {
                            openLoadPickerModal(roleSel.value, newSlots, currentItem.id, (picked) => {
                                newSlots = picked;
                                loadBtn.textContent = picked.length ? picked.join(', ') : 'Выбрать нагрузку';
                            });
                        });

                        editOverlay.querySelector('#saveStaffEditBtn').addEventListener('click', async () => {
                            const nextLast = editOverlay.querySelector('#editStaffLast').value.trim();
                            const nextFirst = editOverlay.querySelector('#editStaffFirst').value.trim();
                            const nextPhone = editOverlay.querySelector('#editStaffPhone').value.trim();
                            const nextRole = roleSel.value;
                            const nextHomeroom = nextRole === 'staff' ? '' : editOverlay.querySelector('#editStaffHomeroom').value;
                            const nextPass = editOverlay.querySelector('#editStaffPass').value.trim();

                            if (!nextLast || !nextFirst) return showToast('Введите фамилию и имя');
                            if (nextPass.length < 2) return showToast('Пароль должен быть не короче 2 символов');

                            const finalSlots = nextRole === 'staff' ? [] : newSlots;
                            
                            extraDb.staffNotes[idx] = {
                                ...currentItem,
                                first_name: nextFirst,
                                last_name: nextLast,
                                phone: nextPhone,
                                role: nextRole,
                                homeroomClass: nextHomeroom,
                                password: nextPass,
                                loadSlots: finalSlots
                            };
                            saveExtraSchoolDb(extraDb);

                            // СИНХРОНИЗАЦИЯ С SUPABASE
                            await supabaseClient.from('profiles').update({
                                first_name: nextFirst,
                                last_name: nextLast,
                                phone: nextPhone,
                                role: nextRole,
                                password: nextPass,
                                load_slots: finalSlots,
                                homeroom_class: nextHomeroom
                            }).eq('id', currentItem.id);

                            editOverlay.remove();
                            showToast('Данные обновлены');
                            renderTabContent();
                        });

                        editOverlay.querySelector('#cancelStaffEditBtn').addEventListener('click', () => editOverlay.remove());
                        editOverlay.addEventListener('click', (e) => { if (e.target === editOverlay) editOverlay.remove(); });
                    });
                });

                                contentArea.querySelectorAll('[data-del-staff]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const i = Number(btn.dataset.delStaff);
                        const target = extraDb.staffNotes[i];
                        if (!target) return;
                        if (target.role === 'director') return showToast('Профиль директора удалить нельзя');
                        
                                               showCustomConfirm(`Удалить запись сотрудника ${target.last_name || ''} ${target.first_name || ''}?`, async () => {
                            // 1. Удаляем из Supabase (если есть id)
                            if (target.id) {
                                await supabaseClient.from('profiles').delete().eq('id', target.id);
                            }
                            
                            // 2. Удаляем из локальной памяти (staffNotes)
                            const targetKey = normalizePersonKey(target.first_name, target.last_name);
                            if (targetKey && targetKey !== '|') deletedStaffKeys.add(targetKey);
                            
                            extraDb.staffNotes = extraDb.staffNotes.filter((entry, idx) => {
                                if (idx === i) return false;
                                if (target.id && entry.id === target.id) return false;
                                if (targetKey && normalizePersonKey(entry.first_name, entry.last_name) === targetKey) return false;
                                return true;
                            });

                                                        // 3. Удаляем из предодобренных аккаунтов (preapproved)
                            const filteredPreapproved = getPreapprovedStaff().filter(
                                a => a.id !== target.id && normalizePersonKey(a.first_name, a.last_name) !== targetKey
                            );
                            savePreapprovedStaff(filteredPreapproved);

                            persistStaffState();
                            showToast('Запись удалена');
                            renderTabContent();
                        });
                    });
                });

                contentArea.querySelector('#btnPickLoad')?.addEventListener('click', () => {
                    openLoadPickerModal('teacher', [], null, (pickedSlots) => {
                        contentArea.querySelector('#newStaffLoadSlots').value = JSON.stringify(pickedSlots);
                        showToast(`Выбрано слотов: ${pickedSlots.length}`);
                    });
                });

                contentArea.querySelector('#newStaffRole')?.addEventListener('change', (e) => {
                    const isStaff = e.target.value === 'staff';
                    contentArea.querySelector('#newHomeroomGroup').style.display = isStaff ? 'none' : 'block';
                    contentArea.querySelector('#newLoadGroup').style.display = isStaff ? 'none' : 'block';
                });

                contentArea.querySelector('#btnAddStaff')?.addEventListener('click', async () => {
                    const last_name = contentArea.querySelector('#newStaffLast').value.trim();
                    const first_name = contentArea.querySelector('#newStaffFirst').value.trim();
                    const phone = contentArea.querySelector('#newStaffPhone').value.trim();
                    const role = contentArea.querySelector('#newStaffRole').value;
                    const password = contentArea.querySelector('#newStaffPass').value.trim();
                    
                    const slotsRaw = contentArea.querySelector('#newStaffLoadSlots').value;
                    const slots = slotsRaw ? JSON.parse(slotsRaw) : [];

                    if (!last_name || !first_name) return showToast('Введите фамилию и имя');
                    if (password.length < 2) return showToast('Пароль должен быть не короче 2 символов');

                    const newKey = normalizePersonKey(first_name, last_name);
                    const cleanNewDigits = phone.replace(/\D/g, '');
                    const isDuplicate = getPreapprovedStaff().some(a => normalizePersonKey(a.first_name, a.last_name) === newKey)
                        || (extraDb.staffNotes || []).some(s => normalizePersonKey(s.first_name, s.last_name) === newKey);
                    if (isDuplicate) return showToast('Сотрудник с таким именем и фамилией уже существует');
                    if (cleanNewDigits) {
                        const isPhoneDuplicate = (extraDb.staffNotes || []).some(s => String(s.phone || '').replace(/\D/g, '') === cleanNewDigits);
                        if (isPhoneDuplicate) return showToast('Сотрудник с таким номером телефона уже есть в базе');
                    }

                    const homeroomClass = contentArea.querySelector('#newStaffHomeroom').value;
                    const newId = 'hr-' + Date.now();
                    
                    extraDb.staffNotes.push({
                        id: newId,
                        first_name,
                        last_name,
                        phone,
                        role,
                        password,
                        homeroomClass: homeroomClass,
                        loadSlots: slots,
                        load: role === 'staff' ? 'Без учебных часов' : (slots.length ? slots.join(', ') : 'Не назначена')
                    });
                    saveExtraSchoolDb(extraDb);
                    
                    const updatedAccounts = getPreapprovedStaff().concat([{
                        id: newId,
                        first_name,
                        last_name,
                        phone,
                        role,
                        password,
                        homeroomClass: homeroomClass
                    }]);
                    savePreapprovedStaff(updatedAccounts);

                    await supabaseClient.from('profiles').insert([{ 
                        id: newId, 
                        first_name, 
                        last_name, 
                        phone, 
                        role, 
                        password,
                        load_slots: slots,
                        homeroom_class: homeroomClass
                    }]);

                    showToast(`Аккаунт для ${last_name} ${first_name} создан`);
                    renderTabContent();
                });
            }
            return;
        }
        if (activeTab === 'journals') {
            contentArea.innerHTML = `
                <div class="db-card">
                    <h3 class="db-card-title">Журналы всех классов</h3>
                    <p style="color:#94a3b8; font-size:13px;">Выберите класс и предмет, чтобы просмотреть и отредактировать журнал.</p>
                    <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:15px;">
                        <select id="adminJournalGrade" class="class-modal-select" style="width:120px; height:40px;">
                            ${Array.from({length:11}, (_, i) => i + 1).map(g => `<option value="${g}">${g} класс</option>`).join('')}
                        </select>
                        <select id="adminJournalGroup" class="class-modal-select" style="width:120px; height:40px;"></select>
                        <select id="adminJournalSubject" class="class-modal-select" style="width:200px; height:40px;"></select>
                        <button type="button" class="class-btn-primary" id="adminJournalOpenBtn" style="height:40px; padding:0 20px;">Открыть журнал</button>
                    </div>
                </div>
            `;

            const gradeSel = contentArea.querySelector('#adminJournalGrade');
            const groupSel = contentArea.querySelector('#adminJournalGroup');
            const subjectSel = contentArea.querySelector('#adminJournalSubject');

            const updateAdminGroups = () => {
                const grade = Number(gradeSel.value);
                const letters = config.lettersByGrade[grade] || [];
                groupSel.innerHTML = letters.map(l => `<option value="${grade}-${l}">${grade}-${l}</option>`).join('');
                
                const firstGroup = letters[0] ? `${grade}-${letters[0]}` : '';
                if (firstGroup) {
                    const subjects = config.subjectsByClass[firstGroup] || config.subjectsByGrade[grade] || [];
                    subjectSel.innerHTML = subjects.map(s => `<option value="${s}">${s}</option>`).join('');
                } else {
                    subjectSel.innerHTML = '';
                }
            };

            const updateAdminSubjects = () => {
                const className = groupSel.value;
                const grade = Number(className.split('-')[0]);
                const subjects = config.subjectsByClass[className] || config.subjectsByGrade[grade] || [];
                subjectSel.innerHTML = subjects.map(s => `<option value="${s}">${s}</option>`).join('');
            };

            gradeSel.addEventListener('change', updateAdminGroups);
            groupSel.addEventListener('change', updateAdminSubjects);
            updateAdminGroups();

            contentArea.querySelector('#adminJournalOpenBtn')?.addEventListener('click', () => {
                const className = groupSel.value;
                const subject = subjectSel.value;
                if (!className || !subject) return showToast('Выберите класс и предмет');
                openAdminJournal(className, subject);
            });
            return;
        }

        if (activeTab === 'news') {
            const newsList = extraDb.news || [];
            contentArea.innerHTML = `
                <div class="db-card">
                    <h3 class="db-card-title">Новости и объявления</h3>
                    <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:20px;">
                        ${newsList.length ? newsList.map((news, idx) => `
                            <div class="db-row-item" style="flex-direction:column; align-items:flex-start; gap:6px;">
                                <div style="display:flex; justify-content:space-between; width:100%; gap:8px;">
                                    <strong style="color:#60a5fa; font-size:15px;">${news.pinned ? '📌 ' : ''}${news.title}</strong>
                                    <span style="color:#64748b; font-size:11px;">${news.date}</span>
                                </div>
                                <p style="margin:0; color:#cbd5e1; font-size:13px; line-height:1.5;">${news.text}</p>
                                ${canEdit ? `
                                    <div style="display:flex; justify-content:flex-end; gap:8px; width:100%; margin-top:5px;">
                                        <button type="button" class="db-edit-btn" data-pin-news="${idx}">${news.pinned ? 'Открепить' : 'Закрепить'}</button>
                                        <button type="button" class="db-danger-btn" data-del-news="${idx}">Удалить</button>
                                    </div>
                                ` : ''}
                            </div>
                        `).join('') : '<p style="color:#94a3b8;">Объявлений пока нет.</p>'}
                    </div>

                    ${canEdit ? `
                        <div style="border-top:1px dashed rgba(255,255,255,0.1); padding-top:15px;">
                            <h4 style="color:#f8fafc; margin-bottom:10px; font-size:14px;">Добавить новость</h4>
                            <input type="text" id="newsTitleInput" class="db-inline-input" placeholder="Заголовок (например: Родительское собрание)" style="width:100%; margin-bottom:10px;">
                            <textarea id="newsTextInput" class="db-inline-input" style="width:100%; min-height:80px; padding:10px; margin-bottom:10px;" placeholder="Текст объявления..."></textarea>
                            <label style="display:flex; align-items:center; gap:8px; color:#cbd5e1; font-size:13px; margin-bottom:12px; cursor:pointer;">
                                <input type="checkbox" id="newsPinnedInput"> Закрепить вверху доски объявлений
                            </label>
                            <button type="button" class="class-btn-primary" id="btnAddNews" style="height:40px; width:100%;">Опубликовать</button>
                        </div>
                    ` : ''}
                </div>
            `;

            if (canEdit) {
                contentArea.querySelector('#btnAddNews')?.addEventListener('click', () => {
                    const title = contentArea.querySelector('#newsTitleInput').value.trim();
                    const text = contentArea.querySelector('#newsTextInput').value.trim();
                    const pinned = Boolean(contentArea.querySelector('#newsPinnedInput')?.checked);
                    if (!title || !text) return showToast('Заполните заголовок и текст');

                    const today = new Date().toLocaleDateString('ru-RU');
                    
                    if (!extraDb.news) extraDb.news = [];
                    extraDb.news.unshift({ title, text, date: today, pinned });
                    saveExtraSchoolDb(extraDb);
                    
                    showToast('Новость опубликована');
                    renderTabContent();
                });

                contentArea.querySelectorAll('[data-pin-news]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const i = Number(btn.dataset.pinNews);
                        if (!extraDb.news[i]) return;
                        extraDb.news[i].pinned = !extraDb.news[i].pinned;
                        saveExtraSchoolDb(extraDb);
                        showToast(extraDb.news[i].pinned ? 'Объявление закреплено' : 'Объявление откреплено');
                        renderTabContent();
                    });
                });

                contentArea.querySelectorAll('[data-del-news]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const i = Number(btn.dataset.delNews);
                        extraDb.news.splice(i, 1);
                        saveExtraSchoolDb(extraDb);
                        showToast('Новость удалена');
                        renderTabContent();
                    });
                });
            }
            return;
        }
    }

    screen.querySelectorAll('.db-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            activeTab = btn.dataset.tab;
            screen.querySelectorAll('.db-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
            renderTabContent();
        });
    });

    searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value;
        renderTabContent();
    });

        screen.querySelector('#closeDbScreenBtn').addEventListener('click', () => {
        localStorage.removeItem('school_last_opened_modal');
        localStorage.removeItem('school_admin_journal');
        localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
        screen.remove();
    });
    renderTabContent();
}

/* ========================================
   14. ПАНЕЛЬ ПРОФИЛЯ И СОХРАНЕНИЕ
======================================== */

const profileBtn = document.getElementById('settingsButton'); 

if (profileBtn) {
    profileBtn.onclick = () => {
        if (profileSidebar) profileSidebar.classList.add('open');
        if (profileOverlay) profileOverlay.classList.add('open');
    };
}

if (closeProfileSidebar) {
    closeProfileSidebar.onclick = () => {
        if (profileSidebar) profileSidebar.classList.remove('open');
        if (profileOverlay) profileOverlay.classList.remove('open');
    };
}

if (profileOverlay) {
    profileOverlay.onclick = () => {
        if (profileSidebar) profileSidebar.classList.remove('open');
        if (profileOverlay) profileOverlay.classList.remove('open');
    };
}

if (logoutBtn) {
    logoutBtn.onclick = async () => {
        localStorage.removeItem(SESSION_NAME_KEY);
        localStorage.removeItem(CURRENT_SCREEN_KEY);
        currentProfile = null;
        document.body.classList.remove('teacher-phone-view');
        await supabaseClient.auth.signOut();
        if (profileSidebar) profileSidebar.classList.remove('open');
        if (profileOverlay) profileOverlay.classList.remove('open');
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = true;
        authForm.reset();
        showToast('Вы вышли из профиля');
    };
}

function getSavedProfiles() {
    try { return JSON.parse(localStorage.getItem(SAVED_PROFILES_KEY)) || []; } catch { return []; }
}

function saveProfileToDevice(profile, pass) {
    const profiles = getSavedProfiles();
    const target = profile.last_name + ' ' + profile.first_name;
    const idx = profiles.findIndex(p => p.name === target);
    const cleanProfile = { name: target, password: pass, role: profile.role };
    if (idx >= 0) profiles[idx] = cleanProfile;
    else profiles.push(cleanProfile);
    localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(profiles));
}

async function promptSaveProfile(profile, password) {
    return new Promise((resolve) => {
        const targetName = profile.last_name + ' ' + profile.first_name;
        const isSaved = getSavedProfiles().some(p => p.name === targetName);
        if (isSaved) { saveProfileToDevice(profile, password); resolve(); return; }

        const modal = document.getElementById('saveConfirmModal');
        if (!modal) { resolve(); return; }
        modal.hidden = false;

        const btnYes = document.getElementById('confirmSaveYes');
        const btnNo = document.getElementById('confirmSaveNo');

        const close = () => {
            modal.hidden = true;
            btnYes.onclick = null;
            btnNo.onclick = null;
            resolve();
        };

        btnYes.onclick = () => {
            saveProfileToDevice(profile, password);
            showToast('Профиль сохранен на этом устройстве');
            close();
        };
        btnNo.onclick = close;
    });
}

document.getElementById('authSurname')?.addEventListener('input', () => {
    const surnameVal = document.getElementById('authSurname').value.trim().toLowerCase();
    const nameVal = document.getElementById('authName').value.trim().toLowerCase();
    const query = (surnameVal + ' ' + nameVal).trim();
    const container = document.getElementById('profileSuggestions');
    if (!container) return;

    if (!query) { container.hidden = true; return; }

    const profiles = getSavedProfiles();
    const matches = profiles.filter(p => p.name.toLowerCase().includes(query));

    if (matches.length === 0) { container.hidden = true; return; }

    container.innerHTML = matches.map(p => `
        <button type="button" class="profile-suggestion" data-name="${p.name}" data-pass="${p.password}">
            👤 ${p.name}
        </button>
    `).join('');
    container.hidden = false;

    container.querySelectorAll('.profile-suggestion').forEach(btn => {
        btn.onclick = (e) => {
            e.preventDefault();
            const fullName = btn.dataset.name;
            const parts = fullName.split(' ');
            document.getElementById('authSurname').value = parts[0] || '';
            document.getElementById('authName').value = parts.slice(1).join(' ') || '';
            document.getElementById('authPassword').value = btn.dataset.pass;
            container.hidden = true;
            document.getElementById('authPassword').focus();
        };
    });
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('#surnameField')) {
        const container = document.getElementById('profileSuggestions');
        if (container) container.hidden = true;
    }
});

/* ========================================
   15. НАЧАЛЬНОЕ СОСТОЯНИЕ
======================================== */

welcomeScreen.hidden = false;
authScreen.hidden = true;
mainMenuScreen.hidden = true;
if (journalScreen) journalScreen.hidden = true;
if (profileSuggestions) profileSuggestions.hidden = true;

setAuthMode('login');
restoreSession().catch((err) => {
    console.error('Ошибка восстановления сессии:', err);
    if (loadingScreen) loadingScreen.style.display = 'none';
    welcomeScreen.hidden = false;
    authScreen.hidden = true;
    mainMenuScreen.hidden = true;
    journalScreen.hidden = true;
});