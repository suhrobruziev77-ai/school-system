/* ========================================
   1. ПОДКЛЮЧЕНИЕ SUPABASE
======================================== */

const SUPABASE_URL = 'https://jncrlvwoaddzjlfpkhob.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KR6_NlpDB_--oqfb1YsR4g_8ohfDzCM';

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false
        }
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

const loginTab = document.getElementById('loginTab');
const registerTab = document.getElementById('registerTab');

const authForm = document.getElementById('authForm');
const authSubmit = document.getElementById('authSubmit');

const nameField = document.getElementById('nameField');
const surnameField = document.getElementById('surnameField');
const phoneField = document.getElementById('phoneField');
const roleField = null;
const authRole = null;
const directorOption = null;
const directorUnavailable = null;
const loginOptions = document.getElementById('loginOptions');

const authName = document.getElementById('authName');
const authSurname = document.getElementById('authSurname');
const authPhone = document.getElementById('authPhone');
const authPassword = document.getElementById('authPassword');
const profileSuggestions = document.getElementById('profileSuggestions');

const customToast = document.getElementById('customToast');
const settingsButton = document.getElementById('settingsButton');
const SAVED_PROFILES_KEY = 'school_saved_profiles';
const SESSION_NAME_KEY = 'school_session_name';
const CURRENT_SCREEN_KEY = 'school_current_screen';
const LAST_OPENED_MODAL_KEY = 'school_last_opened_modal';
const journalFab = null;
const backFromJournal = document.getElementById('backFromJournal');

// Элементы профиля
const profileButton = document.getElementById('profileButton');
const profileSidebar = document.getElementById('profileSidebar');
const profileOverlay = document.getElementById('profileOverlay');
const closeProfileSidebar = document.getElementById('closeProfileSidebar');
const logoutBtn = document.getElementById('logoutBtn');
const sidebarUserName = document.getElementById('sidebarUserName');const journalSubject = document.getElementById('journalSubject');
const journalClass = document.getElementById('journalClass');
const journalBody = document.getElementById('journalBody');
const journalMonthTitle = document.getElementById('journalMonthTitle');
const journalHeadRow = document.getElementById('journalHeadRow');
const btnManageStudents = document.getElementById('btnManageStudents');

let authMode = 'login';
let currentProfile = null;
let currentStudents = [];


/* ========================================
   3. УВЕДОМЛЕНИЯ
======================================== */

function showToast(message) {
    const toastEl = document.getElementById('customToast');
    if (!toastEl) {
        console.warn('Элемент customToast не найден');
        return;
    }
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(window.authToastTimer);
    window.authToastTimer = setTimeout(() => {
        toastEl.classList.remove('show');
    }, 3500);
}


/* ========================================
   4. СОЗДАНИЕ ВНУТРЕННЕГО EMAIL
======================================== */

async function createAuthEmail(firstName, lastName) {
    const normalizedName =
        `${firstName.trim().toLowerCase()}|${lastName.trim().toLowerCase()}`
            .normalize('NFKC');
    const data = new TextEncoder().encode(normalizedName);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hash = hashArray
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 48);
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
    if (loadingScreen) loadingScreen.style.display = 'none'; // Скрываем загрузку
    welcomeScreen.hidden = true;
    authScreen.hidden = true;
    journalScreen.hidden = true;
    mainMenuScreen.hidden = false;
    profileSuggestions.hidden = true;
    
   const user = profile || currentProfile;
    const nameDisplay = document.getElementById('userNameDisplay');
    const sideNameDisplay = document.getElementById('sidebarUserName');
    
    const fullName = (user && user.last_name) ? `${user.last_name} ${user.first_name || ''}` : 'Гость';
    
    if (nameDisplay) nameDisplay.textContent = fullName;
    if (sideNameDisplay) sideNameDisplay.textContent = fullName;

    renderMenuByRole(user ? user.role : null);

    // Сохраняем текущий экран
    localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
}

const SCHOOL_DATA_KEY = 'school_class_database_config';
const MY_CLASS_SELECTION_KEY = 'school_my_class_selection';

const DEFAULT_SCHOOL_CONFIG = {
    lettersByGrade: {
        1: [],
        2: [],
        3: [],
        4: [],
        5: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К', 'Л'],
        6: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'],
        7: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'],
        8: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И'],
        9: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'],
        10: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'],
        11: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж']
    },
    subjectsByGrade: {
        1: [],
        2: [],
        3: [],
        4: [],
        5: ['Рус.яз', 'И.Т.Н', 'Матем', 'Биол', 'Лит', 'Гос.яз', 'Англ', 'Физ-ра', 'Рис', 'Техн', 'Ист.Общ', 'Пение', 'Инф', 'З.мод', 'З.рус', 'Расм', 'Адаб', 'Т.умуми', 'Геогр', 'Суруд'],
        6: ['И.Т.Н', 'Гос.яз', 'Матем', 'Физ-ра', 'Рус.яз', 'Биол', 'Лит', 'Пение', 'Рисов', 'Инф', 'Истобщ', 'Техн', 'Геогр', 'Англ', 'Т.умуми', 'Суруд', 'З.мод', 'З.рус', 'расм', 'Адаб', 'З.м', 'З.руси'],
        7: ['Англ', 'Гос.яз', 'Физ', 'Алг', 'Физ-ра', 'Рус.яз', 'И.Т.Н', 'Биол', 'Геогр', 'Лит', 'Техн', 'Истобщ', 'В.Ч', 'Геом', 'Рис', 'Инф', 'З.мод', 'З.рус', 'Расм', 'Адаб', 'Т.умуми', 'З.анг', 'Ниёгон', 'З.руси'],
        8: ['Инф', 'Рус.яз', 'И.Т.Н', 'Техн', 'Гос.яз', 'Алг', 'Лит', 'Физ-ра', 'Геом', 'Англ', 'Истобщ', 'Черч', 'Биол', 'Физ', 'Геогр', 'Хим', 'В.Ч', 'Гос-Пр', 'З.мод', 'Ниёгон', 'Адаб', 'З.рус', 'Т.умуми', 'Хукук', 'З.руси'],
        9: ['Алг', 'Геогр', 'УПК', 'И.Т.Н', 'Англ', 'Гос.яз', 'Геом', 'Физ', 'Рус.яз', 'Истобщ', 'Биол', 'Хим', 'Черч', 'Гос-Пр', '1ст.Рели', 'Лит', 'Экол', 'В.Ч', 'Т.умуми', 'З.мод', 'З.рус', 'Адаб', 'Хукук', 'Инф', 'Физ-ра', 'ОДХ', 'Оила', 'Астр'],
        10: ['Гос.яз', 'Биол', 'Инф', 'Рус.яз', 'И.Т.Н', 'Англ', 'Хим', 'Семья', 'НВП', 'Лит', 'Физ', 'Истобщ', 'Алг', 'Геом', 'Гос-Пр', 'В.Ч', 'УПК', 'Астр', 'Физ-ра', '1ст.Рели', 'Экол', 'З.рус', 'Т.умуми', 'З.мод', 'Адаб', 'Хукук', 'ОДХ', 'Оила'],
        11: ['Рус.яз', 'Инф', 'Биол', 'Гос.яз', 'НВП', 'Англ', 'Хим', 'Лит', 'Геогр', 'И.Т.Н', 'Геом', 'Физ', 'Истобщ', 'Физ-ра', 'Алг', 'Экол', 'Астр', 'Гос-Пр', 'З.мод', 'Т.умуми', 'Адаб', 'З.рус', 'Т.Умуми', 'Хукук', 'ОДХ', 'Оила']
    }
};

function getSchoolDatabaseConfig() {
    try {
        const saved = JSON.parse(localStorage.getItem(SCHOOL_DATA_KEY));
        if (!saved) {
            return {
                lettersByGrade: structuredClone(DEFAULT_SCHOOL_CONFIG.lettersByGrade),
                subjectsByGrade: structuredClone(DEFAULT_SCHOOL_CONFIG.subjectsByGrade),
                subjectsByClass: {},
                hoursByClassSubject: {}
            };
        }
        return {
            lettersByGrade: { ...DEFAULT_SCHOOL_CONFIG.lettersByGrade, ...(saved.lettersByGrade || {}) },
            subjectsByGrade: { ...DEFAULT_SCHOOL_CONFIG.subjectsByGrade, ...(saved.subjectsByGrade || {}) },
            subjectsByClass: (saved.subjectsByClass && typeof saved.subjectsByClass === 'object') ? saved.subjectsByClass : {},
            hoursByClassSubject: (saved.hoursByClassSubject && typeof saved.hoursByClassSubject === 'object') ? saved.hoursByClassSubject : {}
        };
    } catch {
        return {
            lettersByGrade: structuredClone(DEFAULT_SCHOOL_CONFIG.lettersByGrade),
            subjectsByGrade: structuredClone(DEFAULT_SCHOOL_CONFIG.subjectsByGrade),
            subjectsByClass: {},
            hoursByClassSubject: {}
        };
    }
}

function syncStaffLoadsWithClassHours(config) {
    try {
        const extraDb = getExtraSchoolDb();
        if (!Array.isArray(extraDb?.staffNotes)) return;

        const hoursByClassSubject = (config?.hoursByClassSubject && typeof config.hoursByClassSubject === 'object')
            ? config.hoursByClassSubject
            : {};

        let hasChanges = false;

        extraDb.staffNotes = extraDb.staffNotes.map(person => {
            if (!person || person.role === 'staff' || !Array.isArray(person.loadSlots) || person.loadSlots.length === 0) {
                return person;
            }

            let slotChanged = false;
            const updatedSlots = person.loadSlots.map(slot => {
                const raw = String(slot);
                const match = raw.match(/^([^\s•]+)\s*•\s*(.+?)\s*•\s*(\d+)\s*ч$/);
                if (!match) return raw;

                const clsName = match[1].trim();
                const subjName = match[2].trim();
                const oldHrs = Number(match[3]) || 0;
                const classMap = hoursByClassSubject[clsName];
                const newHrs = (classMap && typeof classMap[subjName] === 'number' && classMap[subjName] > 0)
                    ? classMap[subjName]
                    : oldHrs;

                if (newHrs !== oldHrs) {
                    slotChanged = true;
                    return `${clsName} • ${subjName} • ${newHrs}ч`;
                }
                return raw;
            });

            if (!slotChanged) return person;
            hasChanges = true;

            let lessonHours = 0;
            updatedSlots.forEach(s => {
                const m = String(s).match(/•\s*(\d+)\s*ч$/);
                if (m) lessonHours += Number(m[1]) || 0;
            });
            const homeroomHours = person.homeroomClass ? 1 : 0;
            const totalHours = lessonHours + homeroomHours;

            const summaryParts = [];
            if (updatedSlots.length > 0) summaryParts.push(updatedSlots.join(', '));
            if (person.homeroomClass) summaryParts.push(`Кл. рук.: ${person.homeroomClass} (+1 ч вос.часа)`);
            if (totalHours > 0) summaryParts.push(`Итого: ${totalHours} ч`);

            return {
                ...person,
                loadSlots: updatedSlots,
                load: summaryParts.join(' • ') || 'Не назначена'
            };
        });

        if (hasChanges) {
            saveExtraSchoolDb(extraDb);
        }
    } catch {}
}

function saveSchoolDatabaseConfig(config) {
    const normalized = {
        lettersByGrade: config.lettersByGrade || {},
        subjectsByGrade: config.subjectsByGrade || {},
        subjectsByClass: config.subjectsByClass || {},
        hoursByClassSubject: config.hoursByClassSubject || {}
    };
    localStorage.setItem(SCHOOL_DATA_KEY, JSON.stringify(normalized));
    syncStaffLoadsWithClassHours(normalized);
}

function getMyClassSelection() {
    return {
        grades: [],
        groups: [],
        subjects: [],
        subjectsByClass: {},
        isHomeroom: false,
        homeroomClasses: []
    };
}

function syncJournalWithMyClass() {}

function saveMyClassSelection() {}

function getCurrentUserHrRecord(profile) {
    const user = profile || currentProfile;
    if (!user) return null;
    try {
        const extraDb = getExtraSchoolDb();
        const staffList = Array.isArray(extraDb?.staffNotes) ? extraDb.staffNotes : [];
        const targetKey = normalizePersonKey(user.first_name, user.last_name);
        return staffList.find(item =>
            (user.id && item.id === user.id) ||
            (targetKey && targetKey !== '|' && normalizePersonKey(item.first_name, item.last_name) === targetKey)
        ) || null;
    } catch {
        return null;
    }
}

function getScheduleEntries() {
    try {
        const extraDb = getExtraSchoolDb();
        return Array.isArray(extraDb?.scheduleEntries) ? extraDb.scheduleEntries : [];
    } catch {
        return [];
    }
}

function isScheduleAvailable() {
    return getScheduleEntries().length > 0;
}

function comparePersonAlpha(a, b) {
    const nameA = `${a.last_name || ''} ${a.first_name || ''} ${a.name || ''}`.trim();
    const nameB = `${b.last_name || ''} ${b.first_name || ''} ${b.name || ''}`.trim();
    return nameA.localeCompare(nameB, 'ru', { sensitivity: 'base' });
}

function sortStaffByRoleAndAlpha(list, includeDirector = true) {
    const roleOrder = {
        director: 0,
        deputy: 1,
        teacher: 2,
        staff: 3
    };

    const filtered = (Array.isArray(list) ? list : []).filter(item => {
        if (!item) return false;
        if (!includeDirector && (item.role === 'director' || isLockedDirector(item))) return false;
        return true;
    });

    return [...filtered].sort((a, b) => {
        const aIsDir = a.role === 'director' || isLockedDirector(a);
        const bIsDir = b.role === 'director' || isLockedDirector(b);
        if (aIsDir && !bIsDir) return -1;
        if (!aIsDir && bIsDir) return 1;

        const orderA = roleOrder[a.role] ?? 99;
        const orderB = roleOrder[b.role] ?? 99;
        if (orderA !== orderB) return orderA - orderB;

        return comparePersonAlpha(a, b);
    });
}

function formatTelHref(phone) {
    const cleaned = String(phone || '').replace(/[^+\d]/g, '');
    return cleaned ? `tel:${cleaned}` : '';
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
            const idx = staffList.findIndex(item =>
                (acc.id && item.id === acc.id) ||
                normalizePersonKey(item.first_name, item.last_name) === key
            );
            if (idx === -1) {
                staffList.push({
                    id: acc.id,
                    first_name: acc.first_name || '',
                    last_name: acc.last_name || '',
                    phone: acc.phone || '',
                    role: acc.role || 'teacher',
                    password: acc.password || '',
                    homeroomClass: acc.homeroomClass || '',
                    loadSlots: [],
                    load: 'Не назначена'
                });
            }
        });

        const normalizedList = normalizeDirectorsList(staffList);
        const currentKey = profile ? normalizePersonKey(profile.first_name, profile.last_name) : '';

        const employeesRaw = normalizedList.filter(item => {
            if (!item || item.role === 'staff') return false;
            const itemKey = normalizePersonKey(item.first_name, item.last_name);
            if (profile?.id && item.id === profile.id) return false;
            if (currentKey && currentKey !== '|' && itemKey === currentKey) return false;
            return true;
        });

        const technicalRaw = normalizedList.filter(item => {
            if (!item || item.role !== 'staff') return false;
            if (item.role === 'director' || isLockedDirector(item)) return false;
            const itemKey = normalizePersonKey(item.first_name, item.last_name);
            if (profile?.id && item.id === profile.id) return false;
            if (currentKey && currentKey !== '|' && itemKey === currentKey) return false;
            return true;
        });

        return {
            employees: sortStaffByRoleAndAlpha(employeesRaw, true),
            technicalStaff: sortStaffByRoleAndAlpha(technicalRaw, false)
        };
    } catch {
        return { employees: [], technicalStaff: [] };
    }
}

function getNewColleaguesForUser(profile) {
    const { employees } = getStaffRecordsByGroup(profile);
    return sortStaffByRoleAndAlpha(
        employees.filter(item => item.role === 'teacher' || item.role === 'deputy' || item.role === 'director' || isLockedDirector(item)),
        true
    );
}

function areNewColleaguesAvailable(profile) {
    return true;
}

function renderMinimalPersonCard(person) {
    const roleTitle = ROLE_LABELS[person.role] || person.role || 'Сотрудник';
    const lastName = person.last_name || '';
    const firstName = person.first_name || '';
    const fullName = `${lastName} ${firstName}`.trim() || person.name || 'Без имени';
    const phone = (person.phone || '').trim();
    const telHref = formatTelHref(phone);

    return `
        <div class="db-row-item" style="padding:12px 14px; display:grid; grid-template-columns:1.4fr 1fr 1fr; align-items:center; gap:12px;">
            <strong style="font-size:14px; color:#f8fafc;">${fullName}</strong>
            <div>
                ${phone && telHref
                    ? `<a href="${telHref}" style="color:#60a5fa; text-decoration:none; font-size:13px; font-weight:500;">${phone}</a>`
                    : `<span style="color:#94a3b8; font-size:12px;">Телефон не указан</span>`
                }
            </div>
            <span style="font-size:13px; color:#93c5fd; text-align:right;">${roleTitle}</span>
        </div>
    `;
}

function openStaffListModal(role) {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    localStorage.setItem(LAST_OPENED_MODAL_KEY, 'staffList');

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
                ${rows.length
                    ? rows.map(renderMinimalPersonCard).join('')
                    : `<p style="color:#94a3b8; font-size:13px; margin:0;">${emptyText}</p>`
                }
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

    searchBtn?.addEventListener('click', () => {
        searchText = searchInput ? searchInput.value : '';
        renderList();
    });

    searchInput?.addEventListener('input', () => {
        searchText = searchInput.value;
        renderList();
    });

    searchInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            searchText = searchInput.value;
            renderList();
        }
    });

    screen.querySelector('#closeStaffListScreenBtn')?.addEventListener('click', () => screen.remove());
    renderList();
}

async function openColleaguesModal() {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    localStorage.setItem(LAST_OPENED_MODAL_KEY, 'colleagues');

    try {
        const sbProfiles = await fetchSupabaseProfilesForHr();
        // ...
        if (Array.isArray(sbProfiles) && sbProfiles.length > 0) {
            const extraDb = getExtraSchoolDb();
            const deletedKeys = new Set(Array.isArray(extraDb?.deletedStaffKeys) ? extraDb.deletedStaffKeys : []);
            const merged = [...(extraDb.staffNotes || [])];
            sbProfiles.forEach(person => {
                const fName = (person.first_name || '').trim();
                const lName = (person.last_name || '').trim();
                if (!fName && !lName) return;
                const key = normalizePersonKey(fName, lName);
                if (deletedKeys.has(key) && !isLockedDirector(person)) return;
                const idx = merged.findIndex(m => normalizePersonKey(m.first_name, m.last_name) === key);
                if (idx === -1) {
                    merged.push({
                        id: person.id || ('sync-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
                        first_name: fName,
                        last_name: lName,
                        phone: person.phone || '',
                        role: person.role === 'director' ? 'deputy' : (person.role || 'teacher'),
                        password: person.password || '',
                        loadSlots: [],
                        load: 'Не назначена'
                    });
                }
            });
            extraDb.staffNotes = normalizeDirectorsList(merged);
            saveExtraSchoolDb(extraDb);
        }
    } catch {}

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
            <input type="text" id="colleaguesSearchInput" class="db-inline-input" style="max-width:260px;" placeholder="Поиск по фамилии, имени, должности...">
        </div>

        <div id="colleaguesListsBody" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:16px; align-items:start;"></div>
    `;

    document.body.appendChild(screen);
    const listContainer = screen.querySelector('#colleaguesListContainer');
    const searchInput = screen.querySelector('#colleaguesSearchInput');

    const renderList = () => {
        const q = searchText.trim().toLowerCase();
        const filtered = colleagues.filter(person => {
            if (!q) return true;
            const roleTitle = ROLE_LABELS[person.role] || person.role || '';
            const hay = `${person.last_name || ''} ${person.first_name || ''} ${person.name || ''} ${roleTitle} ${person.phone || ''}`.toLowerCase();
            return hay.includes(q);
        });

        const listContainer = screen.querySelector('#colleaguesListsBody');
        const filterRows = (rows) => {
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
                    ${rows.length
                        ? rows.map(renderMinimalPersonCard).join('')
                        : `<p style="color:#94a3b8; font-size:13px; margin:0;">${emptyText}</p>`
                    }
                </div>
            </div>
        `;
        const { employees, technicalStaff } = getStaffRecordsByGroup(currentProfile);
        const filteredEmployees = filterRows(employees);
        const filteredTechnical = filterRows(technicalStaff);
        listContainer.innerHTML =
            buildSectionHtml('Список сотрудников', filteredEmployees, 'Список сотрудников пуст.') +
            buildSectionHtml('Список техперсонала', filteredTechnical, 'Список техперсонала пуст.');
        return;

        listContainer.innerHTML = filtered.map(renderMinimalPersonCard).join('');
    };

    searchInput?.addEventListener('input', () => {
        searchText = searchInput.value;
        renderList();
    });

    screen.querySelector('#closeColleaguesScreenBtn')?.addEventListener('click', () => screen.remove());
    renderList();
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
                ${rows.length
                    ? rows.map(renderMinimalPersonCard).join('')
                    : `<p style="color:#94a3b8; font-size:13px; margin:0;">${emptyText}</p>`
                }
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

    searchBtn?.addEventListener('click', () => {
        searchText = searchInput ? searchInput.value : '';
        renderList();
    });

    searchInput?.addEventListener('input', () => {
        searchText = searchInput.value;
        renderList();
    });

    searchInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            searchText = searchInput.value;
            renderList();
        }
    });

    screen.querySelector('#closeColleaguesScreenBtn')?.addEventListener('click', () => screen.remove());
    renderList();
}
const SCHOOL_EXTRA_DB_KEY = 'school_extra_database_records';
const PREAPPROVED_STAFF_KEY = 'school_preapproved_staff_accounts';

const ROLE_LABELS = {
    director: 'Директор',
    deputy: 'Завуч',
    teacher: 'Учитель',
    staff: 'Техперсонал'
};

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

function isLockedDirector(person) {
    if (!person) return false;
    return person.id === LOCKED_DIRECTOR_ACCOUNT.id ||
        (person.role === 'director' &&
            normalizePersonKey(person.first_name, person.last_name) ===
            normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name));
}

function getPreapprovedStaff() {
    try {
        const parsed = JSON.parse(localStorage.getItem(PREAPPROVED_STAFF_KEY));
        const list = Array.isArray(parsed) ? parsed : [];
        const hasDirector = list.some(acc => isLockedDirector(acc));
        if (!hasDirector) {
            list.unshift({
                id: LOCKED_DIRECTOR_ACCOUNT.id,
                first_name: LOCKED_DIRECTOR_ACCOUNT.first_name,
                last_name: LOCKED_DIRECTOR_ACCOUNT.last_name,
                phone: LOCKED_DIRECTOR_ACCOUNT.phone,
                role: LOCKED_DIRECTOR_ACCOUNT.role,
                password: LOCKED_DIRECTOR_ACCOUNT.password
            });
            localStorage.setItem(PREAPPROVED_STAFF_KEY, JSON.stringify(list));
        }
        return list;
    } catch {
        return [{
            id: LOCKED_DIRECTOR_ACCOUNT.id,
            first_name: LOCKED_DIRECTOR_ACCOUNT.first_name,
            last_name: LOCKED_DIRECTOR_ACCOUNT.last_name,
            phone: LOCKED_DIRECTOR_ACCOUNT.phone,
            role: LOCKED_DIRECTOR_ACCOUNT.role,
            password: LOCKED_DIRECTOR_ACCOUNT.password
        }];
    }
}

function savePreapprovedStaff(list) {
    const arr = Array.isArray(list) ? [...list] : [];
    if (!arr.some(acc => isLockedDirector(acc))) {
        arr.unshift({
            id: LOCKED_DIRECTOR_ACCOUNT.id,
            first_name: LOCKED_DIRECTOR_ACCOUNT.first_name,
            last_name: LOCKED_DIRECTOR_ACCOUNT.last_name,
            phone: LOCKED_DIRECTOR_ACCOUNT.phone,
            role: LOCKED_DIRECTOR_ACCOUNT.role,
            password: LOCKED_DIRECTOR_ACCOUNT.password
        });
    }
    localStorage.setItem(PREAPPROVED_STAFF_KEY, JSON.stringify(arr));
}

function normalizePersonKey(firstName, lastName) {
    return `${(firstName || '').trim().toLowerCase()}|${(lastName || '').trim().toLowerCase()}`.normalize('NFKC');
}

function findPreapprovedAccount(firstName, lastName, password) {
    const cleanFirst = (firstName || '').trim();
    const cleanLast = (lastName || '').trim();
    const cleanPass = (password || '').trim();
    const directKey = normalizePersonKey(cleanFirst, cleanLast);
    const swappedKey = normalizePersonKey(cleanLast, cleanFirst);

    const lockedFirstKey = normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name);
    const lockedSwappedKey = normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.last_name, LOCKED_DIRECTOR_ACCOUNT.first_name);

    if (directKey === lockedFirstKey || directKey === lockedSwappedKey || swappedKey === lockedFirstKey) {
        const storedDir = getPreapprovedStaff().find(acc => isLockedDirector(acc));
        const activePass = (storedDir && storedDir.password) ? String(storedDir.password).trim() : LOCKED_DIRECTOR_ACCOUNT.password;
        if (cleanPass === activePass) {
            return {
                id: LOCKED_DIRECTOR_ACCOUNT.id,
                first_name: LOCKED_DIRECTOR_ACCOUNT.first_name,
                last_name: LOCKED_DIRECTOR_ACCOUNT.last_name,
                phone: (storedDir && storedDir.phone) || '',
                role: 'director',
                password: activePass
            };
        }
    }

    const combinedAccounts = [
        ...getPreapprovedStaff(),
        ...((getExtraSchoolDb()?.staffNotes) || [])
    ];

    const matched = combinedAccounts.find(acc => {
        if (!acc || !acc.password) return false;
        if (String(acc.password).trim() !== cleanPass) return false;
        const accDirectKey = normalizePersonKey(acc.first_name, acc.last_name);
        const accSwappedKey = normalizePersonKey(acc.last_name, acc.first_name);
        return accDirectKey === directKey || accDirectKey === swappedKey || accSwappedKey === directKey;
    });

    if (!matched) return null;

    return {
        id: matched.id || ('hr-' + Date.now()),
        first_name: (matched.first_name || cleanFirst).trim(),
        last_name: (matched.last_name || cleanLast).trim(),
        phone: matched.phone || '',
        role: isLockedDirector(matched) ? 'director' : (matched.role === 'director' ? 'deputy' : (matched.role || 'teacher')),
        password: String(matched.password).trim()
    };
}

async function fetchSupabaseProfilesForHr() {
    const { data, error } = await supabaseClient
        .from('profiles')
        .select('*');
    if (error || !Array.isArray(data)) return [];
    return data;
}

function normalizeDirectorsList(list) {
    const arr = Array.isArray(list) ? list : [];
    const seenKeys = new Set();
    let lockedDirector = null;
    const others = [];

    arr.forEach(item => {
        if (!item) return;
        const key = normalizePersonKey(item.first_name, item.last_name);
        if (isLockedDirector(item)) {
            if (!lockedDirector) {
                lockedDirector = {
                    ...item,
                    id: LOCKED_DIRECTOR_ACCOUNT.id,
                    first_name: LOCKED_DIRECTOR_ACCOUNT.first_name,
                    last_name: LOCKED_DIRECTOR_ACCOUNT.last_name,
                    role: 'director',
                    password: item.password || LOCKED_DIRECTOR_ACCOUNT.password
                };
            }
            return;
        }
        if (key && key !== '|') {
            if (seenKeys.has(key)) return;
            seenKeys.add(key);
        }
        if (item.role === 'director') {
            others.push({ ...item, role: 'deputy' });
        } else {
            others.push(item);
        }
    });

    const primaryDirector = lockedDirector || {
        id: LOCKED_DIRECTOR_ACCOUNT.id,
        first_name: LOCKED_DIRECTOR_ACCOUNT.first_name,
        last_name: LOCKED_DIRECTOR_ACCOUNT.last_name,
        phone: LOCKED_DIRECTOR_ACCOUNT.phone,
        role: LOCKED_DIRECTOR_ACCOUNT.role,
        password: LOCKED_DIRECTOR_ACCOUNT.password,
        loadSlots: [],
        load: 'Руководство школой'
    };

    return [primaryDirector, ...others];
}

function getExtraSchoolDb() {
    try {
        const parsed = JSON.parse(localStorage.getItem(SCHOOL_EXTRA_DB_KEY));
        const staffNotes = normalizeDirectorsList(parsed?.staffNotes);
        return {
            rooms: Array.isArray(parsed?.rooms) ? parsed.rooms : ['Каб. 101', 'Каб. 204', 'Лаб. физики №3'],
            staffNotes,
            regulations: Array.isArray(parsed?.regulations) ? parsed.regulations : [
                'Регламент ведения электронного журнала',
                'Правила формирования параллелей и предметов'
            ],
            deletedStaffKeys: Array.isArray(parsed?.deletedStaffKeys) ? parsed.deletedStaffKeys : []
        };
    } catch {
        return {
            rooms: ['Каб. 101', 'Каб. 204', 'Лаб. физики №3'],
            staffNotes: normalizeDirectorsList([]),
            regulations: ['Регламент ведения электронного журнала'],
            deletedStaffKeys: []
        };
    }
}

function saveExtraSchoolDb(data) {
    localStorage.setItem(SCHOOL_EXTRA_DB_KEY, JSON.stringify(data));
}

function showHrConfirm(message, onYes) {
    document.querySelectorAll('.hr-confirm-temp').forEach(el => el.remove());
    const modal = document.createElement('div');
    modal.className = 'confirm-overlay hr-confirm-temp';
    modal.style.zIndex = '2800';
    modal.innerHTML = `
        <div class="confirm-card">
            <div class="confirm-icon">!</div>
            <h2>Подтверждение</h2>
            <p>${message}</p>
            <div class="confirm-buttons">
                <button type="button" id="hrConfirmYes">Удалить</button>
                <button type="button" id="hrConfirmNo">Отмена</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('#hrConfirmYes').addEventListener('click', () => {
        modal.remove();
        onYes();
    });
    modal.querySelector('#hrConfirmNo').addEventListener('click', () => modal.remove());
}

function openDatabaseModal(canEdit) {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
    localStorage.setItem(LAST_OPENED_MODAL_KEY, 'database');
    const config = getSchoolDatabaseConfig();
    const extraDb = getExtraSchoolDb();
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
            <button type="button" class="db-tab-btn" data-tab="regulations">Регламенты и экспорт</button>
        </div>

        <div id="dbContentArea"></div>
    `;

    document.body.appendChild(screen);

    const contentArea = screen.querySelector('#dbContentArea');
    const statsRow = screen.querySelector('#dbStatsRow');
    const searchInput = screen.querySelector('#dbSearchInput');

    function renderStats() {
        const totalClasses = Object.keys(config.lettersByGrade).reduce((acc, g) => {
            return acc + (config.lettersByGrade[g]?.length || 0);
        }, 0);
        const totalSubjects = new Set(
            Object.values(config.subjectsByGrade).flat()
        ).size;

        statsRow.innerHTML = `
            <div class="db-stat-box">
                <div class="db-stat-value">${totalClasses}</div>
                <div class="db-stat-label">Активных классов (1–11)</div>
            </div>
            <div class="db-stat-box">
                <div class="db-stat-value">${totalSubjects}</div>
                <div class="db-stat-label">Уникальных предметов</div>
            </div>
            <div class="db-stat-box">
                <div class="db-stat-value">${extraDb.rooms.length}</div>
                <div class="db-stat-label">Кабинетов в базе</div>
            </div>
            <div class="db-stat-box">
                <div class="db-stat-value">${canEdit ? 'Редактирование' : 'Просмотр'}</div>
                <div class="db-stat-label">Уровень доступа</div>
            </div>
        `;
    }

    function renderTabContent() {
        renderStats();
        const q = searchQuery.trim().toLowerCase();

     if (activeTab === 'classes') {
            if (!config.subjectsByClass) config.subjectsByClass = {};
            if (!config.hoursByClassSubject) config.hoursByClassSubject = {};
            const gradeLetters = config.lettersByGrade[activeGrade] || [];
            if (!activeGroup || !gradeLetters.includes(activeGroup)) {
                activeGroup = gradeLetters[0] || '';
            }
            const classKey = activeGroup ? `${activeGrade}-${activeGroup}` : `${activeGrade}`;
            const savedClassSubjects = Array.isArray(config.subjectsByClass[classKey])
                ? config.subjectsByClass[classKey]
                : (config.subjectsByGrade[activeGrade] || []);
            const subjectsPool = Array.from(new Set([
                ...(config.subjectsByGrade[activeGrade] || []),
                ...savedClassSubjects
            ]));
            const filteredLetters = gradeLetters.filter(l => !q || `${activeGrade}-${l}`.toLowerCase().includes(q));
            const filteredSubjects = subjectsPool.filter(s => !q || s.toLowerCase().includes(q));
            const classHoursMap = config.hoursByClassSubject[classKey] || {};

            contentArea.innerHTML = `
                <div class="db-panel-grid" style="grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:12px;">
                    <div class="db-card" style="padding:14px;">
                        <h3 class="db-card-title" style="margin-bottom:10px; font-size:15px;">1. Класс и 2. Группа</h3>
                        <div class="class-modal-group" style="margin-bottom:10px;">
                            <div class="class-chips-wrap" id="dbGradeChips" style="gap:5px;">
                                ${Array.from({ length: 11 }, (_, idx) => idx + 1).map(g => `
                                    <button type="button" class="class-chip-btn ${g === activeGrade ? 'active' : ''}" style="padding:5px 9px; font-size:12px;" data-db-grade="${g}">${g}</button>
                                `).join('')}
                            </div>
                        </div>
                        <div class="class-modal-group" style="margin-bottom:10px;">
                            <div class="class-chips-wrap" id="dbGroupChips" style="gap:5px; max-height:92px; overflow-y:auto;">
                                ${filteredLetters.map(l => `
                                    <button type="button" class="class-chip-btn ${l === activeGroup ? 'active' : ''}" style="padding:5px 9px; font-size:12px;" data-db-group="${l}">${activeGrade}-${l}</button>
                                `).join('') || '<span style="color:#94a3b8; font-size:12px;">Группы не найдены</span>'}
                            </div>
                        </div>
                        ${canEdit ? `
                            <div class="db-inline-form" style="gap:6px; margin-top:8px;">
                                <input type="text" id="dbNewGroupInput" maxlength="3" class="db-inline-input" style="max-width:95px; height:34px; padding:4px 8px; font-size:12px;" placeholder="Буква">
                                <button type="button" class="db-edit-btn" id="dbAddGroupBtn" style="padding:6px 10px; font-size:12px;">+ Группа</button>
                                <button type="button" class="db-edit-btn" id="dbEditLettersBtn" style="padding:6px 10px; font-size:12px;">Список</button>
                            </div>
                        ` : ''}
                    </div>

                    <div class="db-card" style="padding:14px;">
                        <h3 class="db-card-title" style="margin-bottom:10px; font-size:15px;">3. Предметы и часы — ${classKey}</h3>
                        <div style="display:flex; flex-direction:column; gap:6px; max-height:260px; overflow-y:auto; padding-right:2px;" id="dbSubjectHoursList">
                            ${filteredSubjects.map(s => {
                                const isChecked = savedClassSubjects.includes(s);
                                const hrs = Number(classHoursMap[s] ?? 2);
                                const safeSubj = s.replace(/"/g, '&quot;');
                                return `
                                    <div class="db-row-item" style="padding:6px 10px; gap:10px; font-size:13px;">
                                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; flex:1; min-width:0; margin:0; white-space:nowrap;">
                                            <input type="checkbox" ${isChecked ? 'checked' : ''} ${canEdit ? '' : 'disabled'} data-db-subj-check="${safeSubj}">
                                            <span>${s}</span>
                                        </label>
                                        <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                                            <input type="number" min="1" max="20" value="${hrs}" ${canEdit ? '' : 'disabled'} class="db-inline-input" style="width:54px; height:28px; padding:2px 6px; font-size:12px; text-align:center;" title="Часы" data-db-subj-hours="${safeSubj}">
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
                    config.hoursByClassSubject[classKey] = {
                        ...(config.hoursByClassSubject[classKey] || {}),
                        [subj]: hrs
                    };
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
                    showToast(`Предметы и часы для ${classKey} сохранены, нагрузка сотрудников обновлена`);
                    renderTabContent();
                });

                contentArea.querySelector('#dbEditLettersBtn')?.addEventListener('click', () => {
                    openEditFieldModal(
                        `Группы (А-Я) — ${activeGrade} класс`,
                        (config.lettersByGrade[activeGrade] || []).join(', '),
                        (rawValue) => {
                            const parsed = rawValue.split(/[,\s]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
                            config.lettersByGrade[activeGrade] = Array.from(new Set(parsed));
                            activeGroup = config.lettersByGrade[activeGrade][0] || '';
                            saveSchoolDatabaseConfig(config);
                            showToast('Группы обновлены');
                            renderTabContent();
                        }
                    );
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
            const deletedStaffKeys = new Set(
                Array.isArray(extraDb.deletedStaffKeys) ? extraDb.deletedStaffKeys : []
            );

            const persistStaffState = () => {
                extraDb.staffNotes = normalizeDirectorsList(extraDb.staffNotes);
                extraDb.deletedStaffKeys = Array.from(deletedStaffKeys);
                saveExtraSchoolDb(extraDb);
                savePreapprovedStaff(getPreapprovedStaff());
            };

            extraDb.staffNotes = normalizeDirectorsList(extraDb.staffNotes);

            const syncStaffWithSupabaseAndPreapproved = async () => {
                const sbProfiles = await fetchSupabaseProfilesForHr();
                const preapproved = getPreapprovedStaff();
                let changed = false;

                const merged = normalizeDirectorsList([...extraDb.staffNotes]);

                const ensureEntry = (person) => {
                    const fName = (person.first_name || '').trim();
                    const lName = (person.last_name || '').trim();
                    if (!fName && !lName) return;
                    const key = normalizePersonKey(fName, lName);
                    if (deletedStaffKeys.has(key) && !isLockedDirector(person)) return;

                    const idx = merged.findIndex(m => normalizePersonKey(m.first_name, m.last_name) === key);
                    if (idx === -1) {
                        merged.push({
                            id: person.id || ('sync-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
                            first_name: fName,
                            last_name: lName,
                            phone: person.phone || '',
                            role: person.role === 'director' ? 'deputy' : (person.role || 'teacher'),
                            password: person.password || '',
                            loadSlots: [],
                            load: 'Не назначена'
                        });
                        changed = true;
                    } else {
                        if (!merged[idx].role && person.role) {
                            merged[idx].role = isLockedDirector(merged[idx]) ? 'director' : (person.role === 'director' ? 'deputy' : person.role);
                            changed = true;
                        }
                        if (!merged[idx].phone && person.phone) {
                            merged[idx].phone = person.phone;
                            changed = true;
                        }
                        if (!merged[idx].password && person.password) {
                            merged[idx].password = person.password;
                            changed = true;
                        }
                    }
                };

                sbProfiles.forEach(ensureEntry);
                preapproved.forEach(ensureEntry);

                const normalized = normalizeDirectorsList(merged);
                if (changed || JSON.stringify(normalized) !== JSON.stringify(extraDb.staffNotes)) {
                    extraDb.staffNotes = normalized;
                    persistStaffState();
                }
            };

            if (!screen._hrSyncedOnce) {
                screen._hrSyncedOnce = true;
                syncStaffWithSupabaseAndPreapproved().then(() => {
                    if (activeTab === 'staff' && document.body.contains(screen)) {
                        renderTabContent();
                    }
                });
            }

           const getTakenSlots = (excludeId = null) => {
                const taken = new Set();
                extraDb.staffNotes.forEach(s => {
                    if (s.role === 'staff') return;
                    if (excludeId && s.id === excludeId) return;
                    (s.loadSlots || []).forEach(slot => taken.add(slot));
                });
                return taken;
            };

            const getTakenHomeroomClasses = (excludeId = null) => {
                const taken = new Set();
                extraDb.staffNotes.forEach(s => {
                    if (excludeId && s.id === excludeId) return;
                    if (s.homeroomClass) taken.add(s.homeroomClass);
                });
                return taken;
            };

            const getAllAvailableHomeroomClasses = (excludeId = null) => {
                const taken = getTakenHomeroomClasses(excludeId);
                const all = [];
                for (let g = 1; g <= 11; g++) {
                    (config.lettersByGrade[g] || []).forEach(grp => {
                        const clsName = `${g}-${grp}`;
                        if (!taken.has(clsName)) all.push(clsName);
                    });
                }
                return all;
            };

           const getSubjectsForClassSlot = (grade, group) => {
                const classKey = `${grade}-${group}`;
                const byClass = config.subjectsByClass && Array.isArray(config.subjectsByClass[classKey])
                    ? config.subjectsByClass[classKey]
                    : null;
                if (byClass && byClass.length > 0) return byClass;
                return config.subjectsByGrade[grade] || [];
            };

            const getHoursForClassSubject = (grade, group, subject) => {
                const classKey = `${grade}-${group}`;
                const map = config.hoursByClassSubject && config.hoursByClassSubject[classKey];
                if (map && typeof map[subject] === 'number' && map[subject] > 0) {
                    return map[subject];
                }
                return 2;
            };

            const calculateTotalStaffHours = (slots, homeroomClass, roleValue) => {
                if (roleValue === 'staff') return 0;
                let total = 0;
                (slots || []).forEach(slot => {
                    const match = slot.match(/•\s*(\d+)\s*ч$/);
                    if (match) total += Number(match[1]) || 0;
                });
                if (homeroomClass) total += 1;
                return total;
            };

            const formatLoadSummary = (item) => {
                if (item.role === 'staff') return 'Без учебных часов (техперсонал)';
                const slots = Array.isArray(item.loadSlots) ? item.loadSlots : [];
                const parts = [];
                if (slots.length > 0) {
                    parts.push(slots.join(', '));
                } else if (item.load && item.load !== 'Не назначена') {
                    parts.push(item.load);
                }
                if (item.homeroomClass) {
                    parts.push(`Кл. рук.: ${item.homeroomClass} (+1 ч вос.часа)`);
                }
                const totalHours = calculateTotalStaffHours(slots, item.homeroomClass, item.role);
                if (totalHours > 0) {
                    parts.push(`Итого: ${totalHours} ч`);
                }
                return parts.length > 0 ? parts.join(' • ') : 'Не назначена';
            };

            const openLoadPickerModal = (roleValue, initialSlots, excludeId, onConfirm) => {
                if (roleValue === 'staff') {
                    return showToast('Для техперсонала выбор учебных часов и классов недоступен');
                }
                const takenSlots = getTakenSlots(excludeId);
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
                                    ${Array.from({ length: 11 }, (_, i) => i + 1).map(g => `
                                        <option value="${g}">${g} класс</option>
                                    `).join('')}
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
                    Array.from(selectedFilterGroups).forEach(grp => {
                        if (!groupsArr.includes(grp)) selectedFilterGroups.delete(grp);
                    });

                    groupLabelEl.textContent = selectedFilterGroups.size > 0
                        ? Array.from(selectedFilterGroups).join(', ')
                        : 'Все группы';

                    groupMenuEl.innerHTML = groupsArr.length
                        ? groupsArr.map(grp => `
                            <label class="load-slot-item" style="padding:6px 8px; cursor:pointer; font-size:13px;">
                                <span><input type="checkbox" ${selectedFilterGroups.has(grp) ? 'checked' : ''} data-filter-group="${grp}"> ${grp}</span>
                            </label>
                        `).join('')
                        : `<span style="color:#94a3b8; font-size:12px; padding:4px;">Группы не найдены</span>`;

                    const subjectsArr = Array.from(subjectsSet);
                    Array.from(selectedFilterSubjects).forEach(subj => {
                        if (!subjectsArr.includes(subj)) selectedFilterSubjects.delete(subj);
                    });

                    subjectLabelEl.textContent = selectedFilterSubjects.size > 0
                        ? Array.from(selectedFilterSubjects).join(', ')
                        : 'Все предметы';

                    subjectMenuEl.innerHTML = subjectsArr.length
                        ? subjectsArr.map(subj => `
                            <label class="load-slot-item" style="padding:6px 8px; cursor:pointer; font-size:13px;">
                                <span><input type="checkbox" ${selectedFilterSubjects.has(subj) ? 'checked' : ''} data-filter-subj="${subj.replace(/"/g, '&quot;')}"> ${subj}</span>
                            </label>
                        `).join('')
                        : `<span style="color:#94a3b8; font-size:12px; padding:4px;">Предметы не найдены</span>`;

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
                            const subjects = getSubjectsForClassSlot(g, grp);
                            subjects.forEach(subj => {
                                if (selectedFilterSubjects.size > 0 && !selectedFilterSubjects.has(subj)) return;
                                const hrs = getHoursForClassSubject(g, grp, subj);
                                const slotKey = `${g}-${grp} • ${subj} • ${hrs}ч`;
                                allSlots.push(slotKey);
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
                        return `
                            <label class="load-slot-item ${isTaken ? 'taken' : ''}">
                                <span>
                                    <input type="checkbox" ${isChecked ? 'checked' : ''} ${isTaken ? 'disabled' : ''} data-slot="${slot.replace(/"/g, '&quot;')}">
                                    ${slot}
                                </span>
                                <span style="font-size:11px; color:${isTaken ? '#f87171' : '#60a5fa'};">
                                    ${isTaken ? 'Занято' : 'Вакантно'}
                                </span>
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

                groupBtnEl.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openDropdown = openDropdown === 'group' ? null : 'group';
                    syncDropdownVisibility();
                });

                subjectBtnEl.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openDropdown = openDropdown === 'subject' ? null : 'subject';
                    syncDropdownVisibility();
                });

                pickerOverlay.addEventListener('click', (e) => {
                    if (!e.target.closest('#loadFilterGroupBtn') && !e.target.closest('#loadFilterGroupMenu') &&
                        !e.target.closest('#loadFilterSubjectBtn') && !e.target.closest('#loadFilterSubjectMenu')) {
                        openDropdown = null;
                        syncDropdownVisibility();
                    }
                });

                gradeFilterEl.addEventListener('change', () => {
                    filterGrade = gradeFilterEl.value;
                    renderSlots();
                });

                renderSlots();

                pickerOverlay.querySelector('#confirmLoadBtn').addEventListener('click', () => {
                    onConfirm(Array.from(selectedSlots));
                    pickerOverlay.remove();
                });
                pickerOverlay.querySelector('#cancelLoadBtn').addEventListener('click', () => pickerOverlay.remove());
                pickerOverlay.addEventListener('click', (e) => {
                    if (e.target === pickerOverlay) pickerOverlay.remove();
                });
            };

            let draftNewSlots = [];
            let draftNewHomeroom = '';
            const availableHomeroomForNew = getAllAvailableHomeroomClasses(null);

            const list = extraDb.staffNotes
                .map((item, realIdx) => ({ item, realIdx }))
                .filter(({ item }) => {
                    const full = `${item.last_name || ''} ${item.first_name || ''} ${ROLE_LABELS[item.role] || item.role || ''} ${formatLoadSummary(item)} ${item.phone || ''}`;
                    return !q || full.toLowerCase().includes(q);
                });

            contentArea.innerHTML = `
                <div class="db-card">
                    <h3 class="db-card-title">Отдел кадров: доб/редак/уд</h3>
                    ${list.map(({ item, realIdx }) => {
                        const roleTitle = ROLE_LABELS[item.role] || item.role || 'Сотрудник';
                        const displayFullName = `${item.last_name || ''} ${item.first_name || ''}`.trim() || item.name || 'Без имени';
                        const passInfo = item.password ? ` • Пароль: <strong>${item.password}</strong>` : '';
                        const phoneInfo = item.phone ? ` • Тел: ${item.phone}` : '';
                        const isDirector = item.role === 'director' || isLockedDirector(item);
                        return `
                            <div class="db-row-item">
                                <div>
                                    <strong>${displayFullName}</strong> — <span style="color:#93c5fd;">${roleTitle}</span>
                                    <div style="font-size:12px; color:#94a3b8;">Нагрузка / классы: ${formatLoadSummary(item)}${phoneInfo}${passInfo}</div>
                                </div>
                                ${canEdit ? `
                                    <div style="display:flex; gap:8px;">
                                        <button type="button" class="db-edit-btn" data-edit-staff="${realIdx}">Редактировать</button>
                                        ${isDirector ? '' : `<button type="button" class="db-danger-btn" data-del-staff="${realIdx}">Удалить</button>`}
                                    </div>
                                ` : ''}
                            </div>
                        `;
                    }).join('') || '<p style="color:#94a3b8;">Записи не найдены</p>'}

                    ${canEdit ? `
                        <div class="db-inline-form">
                            <input type="text" id="staffLastInput" class="db-inline-input" placeholder="Фамилия">
                            <input type="text" id="staffFirstInput" class="db-inline-input" placeholder="Имя">
                            <input type="text" id="staffPhoneInput" class="db-inline-input" placeholder="Телефон">
                            <select id="staffRoleSelect" class="class-modal-select" style="max-width:190px; height:40px;">
                                <option value="teacher">Учитель</option>
                                <option value="deputy">Завуч</option>
                                <option value="staff">Техперсонал</option>
                            </select>
                            <select id="staffHomeroomSelect" class="class-modal-select" style="max-width:230px; height:40px;" ${availableHomeroomForNew.length === 0 ? 'disabled' : ''}>
                                ${availableHomeroomForNew.length > 0
                                    ? `<option value="">Классное руководство: не выбрано</option>` + availableHomeroomForNew.map(cls => `<option value="${cls}">Кл. рук.: ${cls}</option>`).join('')
                                    : `<option value="">Кл. рук.: все классы заняты</option>`
                                }
                            </select>
                            <input type="text" id="staffPassInput" class="db-inline-input" placeholder="Пароль для входа">
                            <button type="button" class="load-picker-btn" id="staffLoadPickerBtn" style="max-width:340px;">
                                Нагрузка / классы: выбрать часы, предметы, классы
                            </button>
                            <button type="button" class="class-btn-primary" id="addStaffDbBtn" style="flex:0 0 auto; padding:0 18px;">Добавить аккаунт</button>
                        </div>
                    ` : ''}
                </div>
            `;

            if (canEdit) {
                const roleSelEl = contentArea.querySelector('#staffRoleSelect');
                const homeroomSelEl = contentArea.querySelector('#staffHomeroomSelect');
                const loadPickerBtn = contentArea.querySelector('#staffLoadPickerBtn');

               const syncNewRoleLoadState = () => {
                    if (roleSelEl.value === 'staff') {
                        draftNewSlots = [];
                        draftNewHomeroom = '';
                        if (homeroomSelEl) {
                            homeroomSelEl.value = '';
                            homeroomSelEl.disabled = true;
                        }
                        loadPickerBtn.disabled = true;
                        loadPickerBtn.textContent = 'Нагрузка / классы: недоступно для техперсонала';
                    } else {
                        if (homeroomSelEl) {
                            homeroomSelEl.disabled = availableHomeroomForNew.length === 0;
                        }
                        loadPickerBtn.disabled = false;
                        const totalHrs = calculateTotalStaffHours(draftNewSlots, draftNewHomeroom, roleSelEl.value);
                        loadPickerBtn.textContent = draftNewSlots.length || draftNewHomeroom
                            ? `Нагрузка: ${totalHrs} ч (${draftNewSlots.length ? draftNewSlots.join(', ') : 'без уроков'}${draftNewHomeroom ? ` • Кл. рук. ${draftNewHomeroom} +1ч` : ''})`
                            : 'Нагрузка / классы: выбрать часы, предметы, классы';
                    }
                };

                homeroomSelEl?.addEventListener('change', () => {
                    draftNewHomeroom = homeroomSelEl.value;
                });

                roleSelEl?.addEventListener('change', syncNewRoleLoadState);
                syncNewRoleLoadState();

                loadPickerBtn?.addEventListener('click', () => {
                    openLoadPickerModal(roleSelEl.value, draftNewSlots, null, (picked) => {
                        draftNewSlots = picked;
                        syncNewRoleLoadState();
                    });
                });

                contentArea.querySelector('#addStaffDbBtn')?.addEventListener('click', async () => {
                    const last_name = contentArea.querySelector('#staffLastInput').value.trim();
                    const first_name = contentArea.querySelector('#staffFirstInput').value.trim();
                    const phone = contentArea.querySelector('#staffPhoneInput').value.trim();
                    const role = roleSelEl.value;
                    const password = contentArea.querySelector('#staffPassInput').value.trim();
                    const slots = role === 'staff' ? [] : draftNewSlots;
                    const homeroomClass = role === 'staff' ? '' : draftNewHomeroom;

                    if (!last_name || !first_name) return showToast('Введите фамилию и имя сотрудника');
                    if (password.length < 2) return showToast('Укажите пароль (минимум 2 символа)');

                    if (role === 'director') {
                        const available = await checkDirectorAvailability();
                        const hasHrDirector = getPreapprovedStaff().some(a => a.role === 'director');
                        if (!available || hasHrDirector) {
                            return showToast('Должность директора уже занята');
                        }
                    }

                    const newKey = normalizePersonKey(first_name, last_name);
                    const duplicate = getPreapprovedStaff().some(a => normalizePersonKey(a.first_name, a.last_name) === newKey);
                    if (duplicate) {
                        return showToast('Аккаунт с такими фамилией и именем уже создан');
                    }

                   const newId = 'hr-' + Date.now();
                    const updatedAccounts = getPreapprovedStaff().concat([{
                        id: newId,
                        first_name,
                        last_name,
                        phone,
                        role,
                        password,
                        homeroomClass
                    }]);
// --- ДОБАВИТЬ ЭТО ---
const { error: sbError } = await supabaseClient
    .from('profiles')
    .insert([{ 
        id: newId, 
        first_name, 
        last_name, 
        phone, 
        role, 
        password 
    }]);
if (sbError) {
    console.error('Ошибка синхронизации с Supabase:', sbError);
    showToast('Ошибка: аккаунт не сохранен в облаке');
    return; 
}
// -------------------
                    savePreapprovedStaff(updatedAccounts);

                    const totalNewHours = calculateTotalStaffHours(slots, homeroomClass, role);
                    const summaryParts = [];
                    if (slots.length > 0) summaryParts.push(slots.join(', '));
                    if (homeroomClass) summaryParts.push(`Кл. рук.: ${homeroomClass} (+1 ч вос.часа)`);
                    if (totalNewHours > 0) summaryParts.push(`Итого: ${totalNewHours} ч`);

                    extraDb.staffNotes.push({
                        id: newId,
                        first_name,
                        last_name,
                        phone,
                        role,
                        password,
                        homeroomClass,
                        loadSlots: slots,
                        load: role === 'staff' ? 'Без учебных часов' : (summaryParts.join(' • ') || 'Не назначена')
                    });
                    saveExtraSchoolDb(extraDb);
                    draftNewSlots = [];
                    draftNewHomeroom = '';
                    showToast(`Аккаунт для ${last_name} ${first_name} готов ко входу`);
                    renderTabContent();
                });

                contentArea.querySelectorAll('[data-edit-staff]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const idx = Number(btn.dataset.editStaff);
                        const currentItem = extraDb.staffNotes[idx];
                        if (!currentItem) return;

                        let editSlots = Array.isArray(currentItem.loadSlots) ? [...currentItem.loadSlots] : [];
                        const availHomeroomForEdit = getAllAvailableHomeroomClasses(currentItem.id);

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
                                    <select class="class-modal-select" id="editStaffRole" ${isLockedDirector(currentItem) ? 'disabled' : ''}>
                                        <option value="teacher" ${currentItem.role === 'teacher' ? 'selected' : ''}>Учитель</option>
                                        <option value="deputy" ${currentItem.role === 'deputy' ? 'selected' : ''}>Завуч</option>
                                        <option value="staff" ${currentItem.role === 'staff' ? 'selected' : ''}>Техперсонал</option>
                                        ${isLockedDirector(currentItem) ? '<option value="director" selected>Директор</option>' : ''}
                                    </select>
                                </div>
                                <div class="class-modal-group">
                                    <label class="class-modal-label">Классное руководство</label>
                                    <select class="class-modal-select" id="editStaffHomeroom" ${availHomeroomForEdit.length === 0 ? 'disabled' : ''}>
                                        ${availHomeroomForEdit.length > 0
                                            ? `<option value="">Не выбрано</option>` + availHomeroomForEdit.map(cls => `<option value="${cls}" ${currentItem.homeroomClass === cls ? 'selected' : ''}>${cls}</option>`).join('')
                                            : `<option value="">Все классы заняты</option>`
                                        }
                                    </select>
                                </div>
                                <div class="class-modal-group">
                                    <label class="class-modal-label">Пароль</label>
                                    <input type="text" class="class-modal-select" id="editStaffPass" value="${(currentItem.password || '').replace(/"/g, '&quot;')}">
                                </div>
                                <div class="class-modal-group">
                                    <label class="class-modal-label">Нагрузка / классы</label>
                                    <button type="button" class="load-picker-btn" id="editStaffLoadBtn"></button>
                                </div>
                                <div class="class-modal-actions">
                                    <button type="button" class="class-btn-primary" id="saveStaffEditBtn">Сохранить</button>
                                    <button type="button" class="class-btn-secondary" id="cancelStaffEditBtn">Отмена</button>
                                </div>
                            </div>
                        `;
                        document.body.appendChild(editOverlay);

                        const editRoleSel = editOverlay.querySelector('#editStaffRole');
                        const editHomeroomSel = editOverlay.querySelector('#editStaffHomeroom');
                        const editLoadBtn = editOverlay.querySelector('#editStaffLoadBtn');

                        const syncEditLoadBtn = () => {
                            if (editRoleSel.value === 'staff') {
                                editSlots = [];
                                if (editHomeroomSel) {
                                    editHomeroomSel.value = '';
                                    editHomeroomSel.disabled = true;
                                }
                                editLoadBtn.disabled = true;
                                editLoadBtn.textContent = 'Недоступно для техперсонала';
                            } else {
                                if (editHomeroomSel) {
                                    editHomeroomSel.disabled = availHomeroomForEdit.length === 0;
                                }
                                editLoadBtn.disabled = false;
                                editLoadBtn.textContent = editSlots.length ? editSlots.join(', ') : 'Выбрать часы, предметы, классы';
                            }
                        };

                        editRoleSel.addEventListener('change', syncEditLoadBtn);
                        syncEditLoadBtn();

                        editLoadBtn.addEventListener('click', () => {
                            openLoadPickerModal(editRoleSel.value, editSlots, currentItem.id, (picked) => {
                                editSlots = picked;
                                syncEditLoadBtn();
                            });
                        });

                        editOverlay.querySelector('#saveStaffEditBtn').addEventListener('click', () => {
                            const nextLast = editOverlay.querySelector('#editStaffLast').value.trim();
                            const nextFirst = editOverlay.querySelector('#editStaffFirst').value.trim();
                            const nextPhone = editOverlay.querySelector('#editStaffPhone').value.trim();
                            const nextRole = editRoleSel.value;
                            const nextHomeroom = nextRole === 'staff' ? '' : (editHomeroomSel ? editHomeroomSel.value : '');
                            const nextPass = editOverlay.querySelector('#editStaffPass').value.trim();
                            const finalSlots = nextRole === 'staff' ? [] : editSlots;

                            if (!nextLast || !nextFirst) return showToast('Введите фамилию и имя');
                            if (nextPass.length < 2) return showToast('Пароль должен быть не короче 2 символов');

                            const oldKey = normalizePersonKey(currentItem.first_name, currentItem.last_name);
                            const nextKey = normalizePersonKey(nextFirst, nextLast);
                            if (oldKey !== nextKey && getPreapprovedStaff().some(a => normalizePersonKey(a.first_name, a.last_name) === nextKey)) {
                                return showToast('Сотрудник с таким именем и фамилией уже существует');
                            }

                            const alreadyHasOtherDirector = extraDb.staffNotes.some(
                                (entry, eIdx) => eIdx !== idx && entry.id !== currentItem.id && entry.role === 'director'
                            );
                            const effectiveRole = isLockedDirector(currentItem)
                                ? 'director'
                                : ((nextRole === 'director' && alreadyHasOtherDirector) ? 'deputy' : nextRole);
                            if (!isLockedDirector(currentItem) && nextRole === 'director' && alreadyHasOtherDirector) {
                                showToast('Директор уже один — роль переведена в Завуч');
                            }

                            const updatedHr = getPreapprovedStaff().map(a => {
                                if (a.id === currentItem.id || normalizePersonKey(a.first_name, a.last_name) === oldKey) {
                                    return {
                                        ...a,
                                        first_name: nextFirst,
                                        last_name: nextLast,
                                        phone: nextPhone,
                                        role: effectiveRole,
                                        password: nextPass,
                                        homeroomClass: nextHomeroom
                                    };
                                }
                                return a;
                            });
                            savePreapprovedStaff(updatedHr);

                            const summaryParts = [];
                            if (finalSlots.length > 0) summaryParts.push(finalSlots.join(', '));
                            if (nextHomeroom) summaryParts.push(`Кл. рук.: ${nextHomeroom}`);

                            extraDb.staffNotes[idx] = {
                                ...currentItem,
                                first_name: nextFirst,
                                last_name: nextLast,
                                phone: nextPhone,
                                role: effectiveRole,
                                password: nextPass,
                                homeroomClass: nextHomeroom,
                                loadSlots: finalSlots,
                                load: effectiveRole === 'staff' ? 'Без учебных часов' : (summaryParts.join(' • ') || 'Не назначена')
                            };
                            extraDb.staffNotes = normalizeDirectorsList(extraDb.staffNotes);
                            persistStaffState();
                            editOverlay.remove();
                            showToast('Данные сотрудника обновлены');
                            renderTabContent();
                        });

                        editOverlay.querySelector('#cancelStaffEditBtn').addEventListener('click', () => editOverlay.remove());
                        editOverlay.addEventListener('click', (e) => {
                            if (e.target === editOverlay) editOverlay.remove();
                        });
                    });
                });

                contentArea.querySelectorAll('[data-del-staff]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const i = Number(btn.dataset.delStaff);
                        const target = extraDb.staffNotes[i];
                        if (!target) return;
                        if (target.role === 'director') {
                            showToast('Профиль директора удалить нельзя');
                            return;
                        }
                        showHrConfirm(`Удалить запись сотрудника ${target.last_name || ''} ${target.first_name || ''}?`, () => {
                            const targetKey = normalizePersonKey(target.first_name, target.last_name);
                            if (targetKey && targetKey !== '|') {
                                deletedStaffKeys.add(targetKey);
                            }
                            const filteredHr = getPreapprovedStaff().filter(
                                a => a.id !== target.id && normalizePersonKey(a.first_name, a.last_name) !== targetKey
                            );
                            savePreapprovedStaff(filteredHr);
                            extraDb.staffNotes = extraDb.staffNotes.filter((entry, idx) => {
                                if (idx === i) return false;
                                if (target.id && entry.id === target.id) return false;
                                if (targetKey && targetKey !== '|' && normalizePersonKey(entry.first_name, entry.last_name) === targetKey) {
                                    return false;
                                }
                                return true;
                            });
                            persistStaffState();
                            showToast('Запись удалена');
                            renderTabContent();
                        });
                    });
                });
            }
            return;
        }

        if (activeTab === 'regulations') {
            contentArea.innerHTML = `
                <div class="db-panel-grid">
                    <div class="db-card">
                        <h3 class="db-card-title">Регламенты и нормативы</h3>
                        ${extraDb.regulations.map((reg, idx) => `
                            <div class="db-row-item">
                                <span>${reg}</span>
                                ${canEdit ? `<button type="button" class="db-danger-btn" data-del-reg="${idx}">Удалить</button>` : ''}
                            </div>
                        `).join('')}

                        ${canEdit ? `
                            <div class="db-inline-form">
                                <input type="text" id="newRegInput" class="db-inline-input" placeholder="Новый регламент или правило">
                                <button type="button" class="class-btn-primary" id="addRegBtn" style="flex:0 0 auto; padding:0 18px;">Добавить</button>
                            </div>
                        ` : ''}
                    </div>

                    <div class="db-card">
                        <h3 class="db-card-title">Резервная копия и сброс</h3>
                        <p style="color:#94a3b8; font-size:13px; margin-bottom:14px;">
                            Экспорт конфигурации классов, предметов и справочников в JSON или возврат настроек по умолчанию.
                        </p>
                        <div class="db-inline-form">
                            <button type="button" class="class-btn-primary" id="exportDbJsonBtn">Скачать JSON</button>
                            ${canEdit ? `<button type="button" class="class-btn-secondary" id="resetDbDefaultBtn">Сбросить базу</button>` : ''}
                        </div>
                    </div>
                </div>
            `;

            if (canEdit) {
                contentArea.querySelector('#addRegBtn')?.addEventListener('click', () => {
                    const val = contentArea.querySelector('#newRegInput').value.trim();
                    if (!val) return showToast('Введите текст регламента');
                    extraDb.regulations.push(val);
                    saveExtraSchoolDb(extraDb);
                    showToast('Регламент сохранён');
                    renderTabContent();
                });

                contentArea.querySelectorAll('[data-del-reg]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const i = Number(btn.dataset.delReg);
                        extraDb.regulations.splice(i, 1);
                        saveExtraSchoolDb(extraDb);
                        showToast('Регламент удалён');
                        renderTabContent();
                    });
                });

                contentArea.querySelector('#resetDbDefaultBtn')?.addEventListener('click', () => {
                    localStorage.removeItem(SCHOOL_DATA_KEY);
                    localStorage.removeItem(SCHOOL_EXTRA_DB_KEY);
                    showToast('База данных сброшена к значениям по умолчанию');
                    screen.remove();
                    openDatabaseModal(canEdit);
                });
            }

            contentArea.querySelector('#exportDbJsonBtn')?.addEventListener('click', () => {
                const payload = JSON.stringify({ config, extraDb }, null, 2);
                const blob = new Blob([payload], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'school-database.json';
                a.click();
                URL.revokeObjectURL(url);
                showToast('Файл базы данных выгружен');
            });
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
        screen.remove();
    });
    renderTabContent();
}

function openEditFieldModal(title, initialValue, onSave) {
    const subOverlay = document.createElement('div');
    subOverlay.className = 'class-modal-overlay';
    subOverlay.style.zIndex = '2700';
    subOverlay.innerHTML = `
        <div class="class-modal-card">
            <h2 class="class-modal-title">${title}</h2>
            <div class="class-modal-group">
                <label class="class-modal-label">Введите значения через запятую</label>
                <input type="text" class="class-modal-select" id="editFieldInput" value="${initialValue.replace(/"/g, '&quot;')}">
            </div>
            <div class="class-modal-actions">
                <button type="button" class="class-btn-primary" id="saveFieldBtn">Сохранить</button>
                <button type="button" class="class-btn-secondary" id="cancelFieldBtn">Отмена</button>
            </div>
        </div>
    `;

    document.body.appendChild(subOverlay);
    const input = subOverlay.querySelector('#editFieldInput');
    input.focus();

    subOverlay.querySelector('#saveFieldBtn').addEventListener('click', () => {
        onSave(input.value);
        subOverlay.remove();
    });
    subOverlay.querySelector('#cancelFieldBtn').addEventListener('click', () => subOverlay.remove());
    subOverlay.addEventListener('click', (e) => {
        if (e.target === subOverlay) subOverlay.remove();
    });
}

function renderMenuByRole(role) {
    const tilesGrid = document.getElementById('tilesGrid');
    if (!tilesGrid) return;

    const canEditDb = role === 'director' || role === 'deputy';
    const hasSchedule = isScheduleAvailable();
    const hasNewColleagues = areNewColleaguesAvailable(currentProfile);

    const scheduleAction = () => {
        if (!hasSchedule) {
            return showToast('Расписание станет доступно после внесения изменений администрацией');
        }
        openScheduleScreenModal();
    };

    const colleaguesAction = () => {
        openColleaguesModal();
    };

    const tilesByRole = {
       director: [
            { label: 'Список сотрудников', action: () => openStaffListModal('director') },
            { label: 'Список учащихся', action: () => openStudentsListModal() },
            { label: 'Моя нагрузка', action: () => openMyLoadModal() },
            { label: 'Мой класс', action: () => openMyClassModal() },
            { label: 'Отчеты', action: () => showToast('Раздел «Отчеты» скоро появится') },
            { label: 'Расписание', action: scheduleAction },
            { label: 'Замены', action: () => showToast('Раздел «Замены» скоро появится') },
            { label: 'База данных', action: () => openDatabaseModal(canEditDb) },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
        deputy: [
            { label: 'Список сотрудников', action: () => openStaffListModal('deputy') },
            { label: 'Список учащихся', action: () => openStudentsListModal() },
            { label: 'Моя нагрузка', action: () => openMyLoadModal() },
            { label: 'Мой класс', action: () => openMyClassModal() },
            { label: 'Расписание', action: scheduleAction },
            { label: 'Замены', action: () => showToast('Раздел «Замены» скоро появится') },
            { label: 'Отчеты', action: () => showToast('Раздел «Отчеты» скоро появится') },
            { label: 'База данных', action: () => openDatabaseModal(canEditDb) },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
        teacher: [
            { label: 'Моя нагрузка', action: () => openMyLoadModal() },
            { label: 'Мой класс', action: () => openMyClassModal() },
            { label: 'Расписание', action: scheduleAction },
            { label: 'Мои коллеги', action: colleaguesAction },
            { label: 'База знаний', action: () => showToast('Раздел «База знаний» скоро появится') },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
        staff: [
            { label: 'Моя нагрузка', action: () => openMyLoadModal() },
            { label: 'Мой класс', action: () => openMyClassModal() },
            { label: 'Мои коллеги', action: colleaguesAction }
        ]
    };

    const items = tilesByRole[role] || tilesByRole.teacher;
    tilesGrid.innerHTML = '';

    items.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'menu-tile';
        btn.textContent = item.label;
        btn.addEventListener('click', item.action);
        tilesGrid.appendChild(btn);
    });
}

let activeJournalClass = '';
let activeJournalSubject = '';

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
        if (!classMap.has(cls)) {
            classMap.set(cls, { className: cls, subjects: [] });
        }
        const entry = classMap.get(cls);
        if (subj && !entry.subjects.some(s => s.name === subj)) {
            entry.subjects.push({ name: subj, hoursLabel: hrs });
        }
    });

    if (data.homeroomClass) {
        if (!classMap.has(data.homeroomClass)) {
            classMap.set(data.homeroomClass, { className: data.homeroomClass, subjects: [] });
        }
        const hrEntry = classMap.get(data.homeroomClass);
        if (!hrEntry.subjects.some(s => s.name === 'Воспитательный час')) {
            hrEntry.subjects.push({ name: 'Воспитательный час', hoursLabel: '1 ч' });
        }
    }

    return Array.from(classMap.values());
}

function ensureJournalToolbarControls() {
    const journalScreenEl = document.getElementById('journalScreen');
    if (!journalScreenEl) return null;
    const headerEl = journalScreenEl.querySelector('.main-menu-header');
    if (!headerEl) return null;

    let controlsWrap = headerEl.querySelector('#journalPickerControls');
    if (!controlsWrap) {
        controlsWrap = document.createElement('div');
        controlsWrap.id = 'journalPickerControls';
        controlsWrap.style.cssText = 'display:flex; align-items:center; gap:8px; flex-wrap:wrap;';
        controlsWrap.innerHTML = `
            <button type="button" class="db-edit-btn" id="journalChooseClassBtn">Класс: не выбран</button>
            <button type="button" class="db-edit-btn" id="journalChooseSubjectBtn">Предмет: не выбран</button>
        `;
        const monthEl = headerEl.querySelector('#journalMonthTitle');
        if (monthEl) headerEl.insertBefore(controlsWrap, monthEl);
        else headerEl.appendChild(controlsWrap);
    }

    return {
        classBtn: controlsWrap.querySelector('#journalChooseClassBtn'),
        subjectBtn: controlsWrap.querySelector('#journalChooseSubjectBtn')
    };
}

function openJournalClassModal(assignments, onSelectClass) {
    document.querySelectorAll('.journal-picker-modal').forEach(el => el.remove());

    const overlay = document.createElement('div');
    overlay.className = 'class-modal-overlay journal-picker-modal';
    overlay.innerHTML = `
        <div class="class-modal-card" style="max-width:520px;">
            <h2 class="class-modal-title">Выберите класс</h2>
            <div style="display:flex; flex-direction:column; gap:8px; max-height:320px; overflow-y:auto;">
                ${assignments.length > 0 ? assignments.map((item, idx) => `
                    <button type="button" class="db-row-item" style="width:100%; cursor:pointer; text-align:left; background:rgba(30,41,59,0.9); color:#f8fafc; border:1px solid rgba(148,163,184,0.25); border-radius:10px; padding:12px 14px;" data-pick-class="${idx}">
                        <span><strong>${item.className}</strong></span>
                        <span style="color:#93c5fd; font-size:12px;">${item.subjects.length} предм.</span>
                    </button>
                `).join('') : '<p style="color:#94a3b8; font-size:13px;">Вам пока не назначены классы для ведения уроков.</p>'}
            </div>
            <div class="class-modal-actions">
                <button type="button" class="class-btn-secondary" id="closeJournalClassModalBtn">Закрыть</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    overlay.querySelectorAll('[data-pick-class]').forEach(btn => {
        btn.addEventListener('click', () => {
            const picked = assignments[Number(btn.dataset.pickClass)];
            overlay.remove();
            if (picked && typeof onSelectClass === 'function') {
                onSelectClass(picked);
            }
        });
    });
    overlay.querySelector('#closeJournalClassModalBtn').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.remove();
    });
}

function openJournalSubjectModal(classEntry, onSelectSubject) {
    document.querySelectorAll('.journal-picker-modal').forEach(el => el.remove());

    const subjects = classEntry?.subjects || [];
    const overlay = document.createElement('div');
    overlay.className = 'class-modal-overlay journal-picker-modal';
    overlay.innerHTML = `
        <div class="class-modal-card" style="max-width:520px;">
            <h2 class="class-modal-title">Предметы — ${classEntry?.className || ''}</h2>
            <div style="display:flex; flex-direction:column; gap:8px; max-height:320px; overflow-y:auto;">
                ${subjects.length > 0 ? subjects.map((subj, idx) => `
                    <button type="button" class="db-row-item" style="width:100%; cursor:pointer; text-align:left; background:rgba(30,41,59,0.9); color:#f8fafc; border:1px solid rgba(148,163,184,0.25); border-radius:10px; padding:12px 14px;" data-pick-subj="${idx}">
                        <span><strong>${subj.name}</strong></span>
                        <span style="color:#93c5fd; font-size:12px;">${subj.hoursLabel || ''}</span>
                    </button>
                `).join('') : '<p style="color:#94a3b8; font-size:13px;">Для этого класса предметы не назначены.</p>'}
            </div>
            <div class="class-modal-actions">
                <button type="button" class="class-btn-secondary" id="closeJournalSubjectModalBtn">Закрыть</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    overlay.querySelectorAll('[data-pick-subj]').forEach(btn => {
        btn.addEventListener('click', () => {
            const picked = subjects[Number(btn.dataset.pickSubj)];
            overlay.remove();
            if (picked && typeof onSelectSubject === 'function') {
                onSelectSubject(picked.name);
            }
        });
    });
    overlay.querySelector('#closeJournalSubjectModalBtn').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.remove();
    });
}

function openJournalScreen() {
    document.getElementById('mainMenuScreen').hidden = true;
    document.getElementById('journalScreen').hidden = false;
    if (journalFab) journalFab.style.display = 'none';
    localStorage.setItem(CURRENT_SCREEN_KEY, 'journal');
    localStorage.removeItem(LAST_OPENED_MODAL_KEY); // Сбрасываем запоминание модалки

    const assignments = getJournalAssignmentsForCurrentUser(currentProfile);
    const controls = ensureJournalToolbarControls();

    const applySelection = (clsName, subjName) => {
        activeJournalClass = clsName || '';
        const classObj = assignments.find(a => a.className === activeJournalClass);
        const subjNames = (classObj?.subjects || []).map(s => s.name);
        if (subjName && subjNames.includes(subjName)) {
            activeJournalSubject = subjName;
        } else {
            activeJournalSubject = subjNames[0] || '';
        }

        if (controls?.classBtn) {
            controls.classBtn.textContent = activeJournalClass ? `Класс: ${activeJournalClass}` : 'Класс: не выбран';
        }
        if (controls?.subjectBtn) {
            controls.subjectBtn.textContent = activeJournalSubject ? `Предмет: ${activeJournalSubject}` : 'Предмет: не выбран';
        }

        loadJournal(activeJournalClass, activeJournalSubject);
    };

    if (controls?.classBtn) {
        controls.classBtn.onclick = () => {
            openJournalClassModal(assignments, (pickedClass) => {
                const firstSubj = pickedClass.subjects?.[0]?.name || '';
                applySelection(pickedClass.className, firstSubj);
            });
        };
    }

    if (controls?.subjectBtn) {
        controls.subjectBtn.onclick = () => {
            const currentClassObj = assignments.find(a => a.className === activeJournalClass) || assignments[0];
            if (!currentClassObj) return showToast('Сначала выберите класс');
            openJournalSubjectModal(currentClassObj, (pickedSubjName) => {
                applySelection(currentClassObj.className, pickedSubjName);
            });
        };
    }

    if (assignments.length > 0) {
        const firstClass = assignments[0];
        applySelection(firstClass.className, firstClass.subjects?.[0]?.name || '');
        openJournalClassModal(assignments, (pickedClass) => {
            const firstSubj = pickedClass.subjects?.[0]?.name || '';
            applySelection(pickedClass.className, firstSubj);
        });
    } else {
        applySelection('', '');
    }
}

/* ========================================
   6. ПЕРЕКЛЮЧЕНИЕ ВХОДА И РЕГИСТРАЦИИ
======================================== */

function setAuthMode() {
    authMode = 'login';
    if (loginTab) loginTab.classList.add('active');
    if (registerTab) registerTab.hidden = true;

    nameField.hidden = false;
    surnameField.hidden = false;
    if (phoneField) phoneField.hidden = true;
    if (loginOptions) loginOptions.hidden = false;

    profileSuggestions.hidden = true;
    authName.required = true;
    authSurname.required = true;
    if (authPhone) authPhone.required = false;
    authPassword.minLength = 2;
    authPassword.autocomplete = 'current-password';

    authSubmit.innerHTML = 'Войти в систему <span>→</span>';
    authPassword.value = '';
    if (authPhone) authPhone.value = '';
}

async function checkDirectorAvailability() {
    const { data, error } = await supabaseClient.rpc('director_slot_available');
    if (error) {
        console.error('Ошибка проверки директора:', error);
        return true;
    }
    return Boolean(data);
}

if (loginTab) loginTab.addEventListener('click', () => setAuthMode('login'));


/* ========================================
   7. ЗАГРУЗКА ПРОФИЛЯ ИЗ SUPABASE
======================================== */

async function loadUserProfile(userId) {
    const { data, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', userId);

    if (error) {
        showToast('Ошибка загрузки профиля: ' + error.message);
        return null;
    }

    if (!data || data.length === 0) {
        showToast('Профиль не найден в базе данных');
        return null;
    }

    currentProfile = data[0];
    return currentProfile;
}


/* ========================================
   8. ПРОВЕРКА И РЕГИСТРАЦИЯ
======================================== */

function validateRegistration() {
    if (!authSurname.value.trim()) { showToast('Введите фамилию'); authSurname.focus(); return false; }
    if (!authName.value.trim()) { showToast('Введите имя'); authName.focus(); return false; }
    if (!authPhone.value.trim()) { showToast('Введите номер телефона'); authPhone.focus(); return false; }
    if (authPassword.value.length < 2) { showToast('Пароль должен содержать минимум 2 символа'); authPassword.focus(); return false; }
    return true;
}

async function registerUser() {
    if (!validateRegistration()) return;

    const firstName = authName.value.trim();
    const lastName = authSurname.value.trim();
    const phone = authPhone.value.trim();
    const role = authRole.value;
    const password = authPassword.value;

    if (!role) {
        showToast('Выбери должность');
        authRole.focus();
        return;
    }

    if (role === 'director') {
        const available = await checkDirectorAvailability();
        if (!available) {
            showToast('Должность директора уже занята');
            return;
        }
    }

    const email = await createAuthEmail(firstName, lastName);

    const { data, error } = await supabaseClient.auth.signUp({
        email: email,
        password: password,
        options: {
            data: {
                first_name: firstName,
                last_name: lastName,
                phone: phone,
                role: role
            }
        }
    });

    if (error) {
        console.error('Ошибка регистрации:', error);
        const message = error.message.toLowerCase();
        if (message.includes('already registered') || message.includes('duplicate') || message.includes('unique')) {
            showToast('Профиль с таким именем и фамилией уже существует');
        } else if (message.includes('password') || message.includes('weak')) {
            showToast('Пароль не соответствует требованиям');
        } else {
            showToast('Ошибка: ' + error.message);
        }
        return;
    }

    if (!data.session) {
        showToast('Аккаунт создан, но сессия не создана. Проверь настройки Supabase.');
        return;
    }

           const profile = await loadUserProfile(data.user.id);
    showToast('Регистрация успешно завершена');
    
    // Сохраняем имя пользователя для восстановления после перезагрузки
    localStorage.setItem(SESSION_NAME_KEY, profile.last_name + ' ' + profile.first_name);

    await promptSaveProfile({
        name: profile.last_name + ' ' + profile.first_name,
        password: password
    });

    authForm.reset();
    showMainMenu(profile);
}


/* ========================================
   9. ВХОД ЧЕРЕЗ SUPABASE
======================================== */

async function loginUser() {
    const firstName = authName.value.trim();
    const lastName = authSurname.value.trim();
    const password = authPassword.value;

    if (!firstName || !lastName || !password) {
        showToast('Заполни имя, фамилию и пароль');
        return;
    }

    const hrAccount = findPreapprovedAccount(firstName, lastName, password);
    let profile = null;

    if (hrAccount) {
        profile = {
            id: hrAccount.id,
            first_name: hrAccount.first_name,
            last_name: hrAccount.last_name,
            phone: hrAccount.phone || '',
            role: hrAccount.role
        };
        currentProfile = profile;
    } else {
        const email = await createAuthEmail(firstName, lastName);
        const { data, error } = await supabaseClient.auth.signInWithPassword({
            email: email,
            password: password
        });

        if (!error && data?.user) {
            profile = await loadUserProfile(data.user.id);
        }

        if (!profile) {
            console.error('Ошибка входа:', error);
            showToast('Неверное имя, фамилия или пароль');
            return;
        }
    }

    showToast('Вход выполнен успешно');

    localStorage.setItem(SESSION_NAME_KEY, profile.last_name + ' ' + profile.first_name);

    await promptSaveProfile({
        name: profile.last_name + ' ' + profile.first_name,
        password: password
    });

    showMainMenu(profile);
}


/* ========================================
   10. ОТПРАВКА ФОРМЫ И ВОССТАНОВЛЕНИЕ СЕССИИ
======================================== */

authForm.addEventListener('submit', async event => {
    event.preventDefault();
    authSubmit.disabled = true;
    const originalText = authSubmit.innerHTML;
    authSubmit.textContent = 'Подождите...';

    try {
        await loginUser();
    } catch (error) {
        console.error('Ошибка авторизации:', error);
        showToast('Не удалось связаться с сервером');
    } finally {
        authSubmit.disabled = false;
        authSubmit.innerHTML = originalText;
    }
});

async function restoreSession() {
    const savedName = localStorage.getItem(SESSION_NAME_KEY);
    
    if (!savedName) {
        // Сессии нет — показываем приветствие
        currentProfile = null;
        if (loadingScreen) loadingScreen.style.display = 'none';
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = true;
        return;
    }

    // Сессия есть — ищем профиль в Supabase
    const { data, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('first_name', savedName.split(' ')[1])
        .eq('last_name', savedName.split(' ')[0]);

    if (error || !data || data.length === 0) {
        // Профиль не найден — сбрасываем сессию
        localStorage.removeItem(SESSION_NAME_KEY);
        currentProfile = null;
        if (loadingScreen) loadingScreen.style.display = 'none';
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = true;
        return;
    }

        currentProfile = data[0];
    
    // Восстанавливаем нужный экран
    const savedScreen = localStorage.getItem(CURRENT_SCREEN_KEY);
    const lastOpenedModal = localStorage.getItem(LAST_OPENED_MODAL_KEY);
    if (loadingScreen) loadingScreen.style.display = 'none'; // Скрываем загрузку
    
    if (savedScreen === 'journal') {
        // Восстанавливаем Журнал
        welcomeScreen.hidden = true;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = false;
        journalFab.style.display = 'none';
        loadJournal();
    } else {
        // Восстанавливаем Меню
        showMainMenu(currentProfile);

        // Если было открыто какое-то окно — открываем его заново
        if (lastOpenedModal) {
            setTimeout(() => {
                if (lastOpenedModal === 'database') {
                    openDatabaseModal(currentProfile.role === 'director' || currentProfile.role === 'deputy');
                } else if (lastOpenedModal === 'staffList') {
                    openStaffListModal(currentProfile.role);
                } else if (lastOpenedModal === 'colleagues') {
                    openColleaguesModal();
                }
            }, 100); // Небольшая задержка, чтобы меню успело прогрузиться
        }
    }
}

/* ========================================
   11. ЖУРНАЛ
======================================== */

const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
let currentDate = new Date();
let currentMonth = currentDate.getMonth();
let currentYear = currentDate.getFullYear();
let daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

if (backFromJournal) {
    backFromJournal.addEventListener('click', () => {
        journalScreen.hidden = true;
        mainMenuScreen.hidden = false;
        localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
    });
}

async function loadJournal(selectedClass = '', selectedSubject = '') {
    if (!journalMonthTitle || !journalHeadRow || !journalBody) return;

    journalMonthTitle.textContent = selectedClass
        ? `${selectedClass}${selectedSubject ? ` • ${selectedSubject}` : ''} — ${MONTH_NAMES[currentMonth]} ${currentYear}`
        : `${MONTH_NAMES[currentMonth]} ${currentYear}`;

    daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    while (journalHeadRow.children.length > 1) journalHeadRow.removeChild(journalHeadRow.lastChild);

    for (let day = 1; day <= daysInMonth; day++) {
        const th = document.createElement('th');
        th.className = 'journal-day-header';
        th.style.cssText = 'padding:10px 8px; border-bottom:1px solid rgba(255,255,255,0.1); text-align:center;';
        th.textContent = day;
        journalHeadRow.appendChild(th);
    }

    const thAbsent = document.createElement('th');
    thAbsent.style.cssText = 'padding:12px 15px; border-bottom:1px solid rgba(255,255,255,0.1);';
    thAbsent.textContent = 'Н (всего)';
    journalHeadRow.appendChild(thAbsent);

    journalBody.innerHTML = '';

    if (!selectedClass) {
        journalBody.innerHTML = `<tr><td colspan="${daysInMonth + 2}" style="text-align:center; padding:30px; color:#94a3b8;">Выберите класс для просмотра журнала.</td></tr>`;
        return;
    }

    const { data: students, error: studentsError } = await supabaseClient
        .from('students')
        .select('*')
        .eq('class_name', selectedClass)
        .order('last_name');

    if (studentsError) {
        console.error('Ошибка загрузки учеников:', studentsError);
        showToast('Ошибка загрузки учеников');
        currentStudents = [];
    } else {
        currentStudents = students || [];
    }

    const startDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;
    const endDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${daysInMonth}`;

    let journalQuery = supabaseClient
        .from('journal')
        .select('*')
        .eq('class_name', selectedClass)
        .gte('date', startDate)
        .lte('date', endDate);

    if (selectedSubject) {
        journalQuery = journalQuery.eq('subject', selectedSubject);
    }

    const { data: journalData, error: journalError } = await journalQuery;
    if (journalError) {
        console.error('Ошибка загрузки оценок:', journalError);
    }

    if (currentStudents.length === 0) {
        journalBody.innerHTML = `<tr><td colspan="${daysInMonth + 2}" style="text-align:center; padding:30px; color:#94a3b8;">В классе ${selectedClass} пока нет учеников.</td></tr>`;
        return;
    }

    currentStudents.forEach(student => {
        const tr = document.createElement('tr');

        const nameTd = document.createElement('td');
        nameTd.innerHTML = `<strong>${student.last_name || ''}</strong> ${student.first_name || ''}`;
        nameTd.style.cssText = 'position:sticky; left:0; background:#101827; z-index:5; padding:12px 15px; border-bottom:1px solid rgba(255,255,255,0.06);';
        tr.appendChild(nameTd);

        let absentCount = 0;

        for (let day = 1; day <= daysInMonth; day++) {
            const td = document.createElement('td');
            td.className = 'journal-cell';
            td.style.cssText = 'padding:10px 8px; text-align:center; border-bottom:1px solid rgba(255,255,255,0.06); cursor:pointer;';

            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const cellRecord = (journalData || []).find(j => j.student_id === student.id && j.date === dateStr);
            const savedValue = cellRecord ? cellRecord.value : '';
            td.textContent = savedValue;
            if (savedValue) {
                td.setAttribute('data-val', savedValue);
                if (savedValue === 'Н') absentCount++;
            }

            td.addEventListener('click', (e) => {
                e.stopPropagation();
                openGradeMenu(td, student.id, selectedSubject || 'Урок', selectedClass, dateStr, () => {
                    let newCount = 0;
                    tr.querySelectorAll('.journal-cell').forEach(c => {
                        if (c.getAttribute('data-val') === 'Н') newCount++;
                    });
                    tr.querySelector('.absent-total').textContent = newCount;
                });
            });

            tr.appendChild(td);
        }

        const absentTd = document.createElement('td');
        absentTd.className = 'absent-total';
        absentTd.textContent = absentCount;
        absentTd.style.cssText = 'padding:12px 15px; font-weight:bold; color:#fca5a5; background:rgba(239,68,68,0.05); border-bottom:1px solid rgba(255,255,255,0.06);';
        tr.appendChild(absentTd);

        journalBody.appendChild(tr);
    });
}

function openGradeMenu(cell, studentId, subject, className, dateStr, onUpdate) {
    document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());

    const menu = document.createElement('div');
    menu.className = 'grade-dropdown';

    const grades = ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', 'Н'];
    const colors = { '10': 'yellow', '9': 'yellow', '8': 'green', '7': 'green', '6': 'pink', '5': 'pink', '4': 'pink', '3': 'red', '2': 'red', '1': 'red', 'Н': 'absent' };

    grades.forEach(g => {
        const opt = document.createElement('div');
        opt.className = `grade-option grade-${colors[g]}`;
        opt.textContent = g;

        opt.addEventListener('click', async (e) => {
            e.stopPropagation();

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
                console.error('Ошибка сохранения:', error);
                showToast('Не удалось сохранить оценку: ' + error.message);
                return;
            }

            cell.textContent = g;
            cell.setAttribute('data-val', g);
            menu.remove();
            onUpdate();
        });
        menu.appendChild(opt);
    });

    const clearOpt = document.createElement('div');
    clearOpt.className = 'grade-option';
    clearOpt.style.color = '#94a3b8';
    clearOpt.style.fontSize = '12px';
    clearOpt.textContent = 'Очистить';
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
            console.error('Ошибка удаления:', error);
            showToast('Не удалось удалить оценку: ' + error.message);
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

document.addEventListener('click', () => {
    document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());
});


/* ========================================
   12. УПРАВЛЕНИЕ УЧЕНИКАМИ
======================================== */

if (btnManageStudents) {
    btnManageStudents.addEventListener('click', () => {
        showToast('Раздел управления учениками очищен');
    });
}


/* ========================================
   13. НАСТРОЙКИ И НАЧАЛЬНОЕ СОСТОЯНИЕ
======================================== */

if (settingsButton) {
    settingsButton.addEventListener('click', () => {
        showToast('Раздел настроек скоро появится');
    });
}

/* ========================================
   ЛОГИКА ПАНЕЛИ ПРОФИЛЯ
======================================== */

if (profileButton) {
    profileButton.addEventListener('click', () => {
        profileSidebar.classList.add('open');
        profileOverlay.classList.add('open');
    });
}

if (closeProfileSidebar) {
    closeProfileSidebar.addEventListener('click', () => {
        profileSidebar.classList.remove('open');
        profileOverlay.classList.remove('open');
    });
}

if (profileOverlay) {
    profileOverlay.addEventListener('click', () => {
        profileSidebar.classList.remove('open');
        profileOverlay.classList.remove('open');
    });
}

if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        // Очищаем сессию и данные
        localStorage.removeItem(SESSION_NAME_KEY);
        localStorage.removeItem(CURRENT_SCREEN_KEY);
        currentProfile = null;
        
        // Отправляем Supabase signOut (сбрасываем токен)
        await supabaseClient.auth.signOut();
        
        // Закрываем панель
        profileSidebar.classList.remove('open');
        profileOverlay.classList.remove('open');
        
        // Перекидываем на экран входа
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
       mainMenuScreen.hidden = true;
        journalScreen.hidden = true;
        
        // Очищаем поля ввода
        authForm.reset();
        
        showToast('Вы вышли из профиля');
    });
}

welcomeScreen.hidden = false;
authScreen.hidden = true;
mainMenuScreen.hidden = true;
if (journalScreen) journalScreen.hidden = true;
if (profileSuggestions) profileSuggestions.hidden = true;

// Восстанавливаем выбранный класс и предмет из памяти браузера
const savedJournalClass = localStorage.getItem('journal_selected_class');
const savedJournalSubject = localStorage.getItem('journal_selected_subject');

if (savedJournalClass && journalClass) {
    const classOption = Array.from(journalClass.options).find(opt => opt.value === savedJournalClass);
    if (classOption) journalClass.value = savedJournalClass;
}

if (savedJournalSubject && journalSubject) {
    const subjectOption = Array.from(journalSubject.options).find(opt => opt.value === savedJournalSubject);
    if (subjectOption) journalSubject.value = savedJournalSubject;
}

setAuthMode('login');
restoreSession();
/* ========================================
   СОХРАНЕНИЕ ПРОФИЛЕЙ НА УСТРОЙСТВЕ
======================================== */

// Получить сохраненные профили
function getSavedProfiles() {
    try {
        return JSON.parse(localStorage.getItem(SAVED_PROFILES_KEY)) || [];
    } catch { return []; }
}

// Сохранить профиль
function saveProfileToDevice(profile) {
    const profiles = getSavedProfiles();
    const target = profile.name.trim().toLowerCase();
    
    // Если такой уже есть, заменяем
    const idx = profiles.findIndex(p => p.name.trim().toLowerCase() === target);
    if (idx >= 0) {
        profiles[idx] = profile;
    } else {
        profiles.push(profile);
    }
    localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(profiles));
}

// Показать окно подтверждения
async function promptSaveProfile(profile) {
    return new Promise((resolve) => {
        // ...{
        const isSaved = getSavedProfiles().some(p => p.name.trim().toLowerCase() === profile.name.trim().toLowerCase());
        
        if (isSaved) {
            // Если уже сохранен, просто обновляем пароль (на случай смены)
            saveProfileToDevice(profile);
            resolve();
            return;
        }

        const modal = document.createElement('div');
        modal.className = 'confirm-overlay';
        modal.innerHTML = `
            <div class="confirm-card">
                <div class="confirm-icon">?</div>
                <h2>Сохранить профиль?</h2>
                <p>Сохранить профиль <strong>${profile.name}</strong> на этом устройстве для быстрого входа?</p>
                <div class="confirm-buttons">
                    <button type="button" id="confirmSaveYes">Да</button>
                    <button type="button" id="confirmSaveNo">Нет</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        modal.querySelector('#confirmSaveYes').addEventListener('click', () => {
            saveProfileToDevice(profile);
            showToast('Профиль сохранен на этом устройстве');
            modal.remove();
            resolve();
        });

        modal.querySelector('#confirmSaveNo').addEventListener('click', () => {
            modal.remove();
            resolve();
        });
    });
}

// Показать выпадающий список при вводе
function showProfileSuggestions() {
    const query = (authSurname.value + ' ' + authName.value).trim().toLowerCase();
    const suggestionsContainer = document.getElementById('profileSuggestions');
    
    if (!query) {
        suggestionsContainer.hidden = true;
        return;
    }

    const allProfiles = getSavedProfiles();
    // Ищем по совпадению в имени, фамилии или полном ФИО
    const matches = allProfiles.filter(p => p.name.toLowerCase().includes(query));

    if (matches.length === 0) {
        suggestionsContainer.hidden = true;
        return;
    }

    suggestionsContainer.innerHTML = matches.map(p => `
        <button class="profile-suggestion" data-name="${p.name}" data-pass="${p.password}">
            👤 ${p.name}
        </button>
    `).join('');
    
    suggestionsContainer.hidden = false;

    // Обработчики клика
    suggestionsContainer.querySelectorAll('.profile-suggestion').forEach(btn => {
        btn.addEventListener('mousedown', (e) => {
            e.preventDefault(); // Чтобы инпут не терял фокус
            const fullName = btn.dataset.name;
            const pass = btn.dataset.pass;
            
            // Разбиваем ФИО обратно на имя и фамилию
            const parts = fullName.split(' ');
            authSurname.value = parts[0] || '';
            authName.value = parts.slice(1).join(' ') || '';
            authPassword.value = pass; // Автозаполняем пароль
            
            suggestionsContainer.hidden = true;
            authPassword.focus();
        });
    });
}

// Скрыть при клике вне
document.addEventListener('click', (e) => {
    if (!e.target.closest('#surnameField') && !e.target.closest('#nameField')) {
        document.getElementById('profileSuggestions').hidden = true;
    }
});

// Слушатели для поиска
authSurname.addEventListener('input', showProfileSuggestions);
authName.addEventListener('input', showProfileSuggestions);

function logout() {
    localStorage.removeItem(SESSION_NAME_KEY);
    localStorage.removeItem(CURRENT_SCREEN_KEY);
    currentProfile = null;
    welcomeScreen.hidden = false;
    authScreen.hidden = true;
    mainMenuScreen.hidden = true;
    journalScreen.hidden = true;
}
function openMyLoadModal() {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

    const hrRecord = getCurrentUserHrRecord(currentProfile);
    const loadSlots = hrRecord?.loadSlots || [];
    const homeroomClass = hrRecord?.homeroomClass || '';

    // Группируем нагрузку по классам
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
            <div style="background: rgba(59, 130, 246, 0.15); border: 1px solid rgba(96, 165, 250, 0.3); padding: 8px 16px; border-radius: 10px; color: #93c5fd; font-weight: 600;">
                Всего часов: ${totalHours + (homeroomClass ? 1 : 0)} ч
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

    screen.querySelector('#closeMyLoadBtn').addEventListener('click', () => {
        screen.remove();
    });
}
setAuthMode('login');
restoreSession();
