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
        if (!saved) return structuredClone(DEFAULT_SCHOOL_CONFIG);
        return {
            lettersByGrade: { ...DEFAULT_SCHOOL_CONFIG.lettersByGrade, ...(saved.lettersByGrade || {}) },
            subjectsByGrade: { ...DEFAULT_SCHOOL_CONFIG.subjectsByGrade, ...(saved.subjectsByGrade || {}) }
        };
    } catch {
        return structuredClone(DEFAULT_SCHOOL_CONFIG);
    }
}

function saveSchoolDatabaseConfig(config) {
    localStorage.setItem(SCHOOL_DATA_KEY, JSON.stringify(config));
}

function getMyClassSelection() {
    try {
        return JSON.parse(localStorage.getItem(MY_CLASS_SELECTION_KEY)) || {
            grades: [],
            groups: [],
            subjects: []
        };
    } catch {
        return { grades: [], groups: [], subjects: [] };
    }
}

function saveMyClassSelection(selection) {
    localStorage.setItem(MY_CLASS_SELECTION_KEY, JSON.stringify(selection));
}

function getAvailableLettersForGrades(grades, config) {
    const set = new Set();
    grades.forEach(g => {
        (config.lettersByGrade[g] || []).forEach(letter => set.add(letter));
    });
    return Array.from(set);
}

function getAvailableSubjectsForGrades(grades, config) {
    const set = new Set();
    grades.forEach(g => {
        (config.subjectsByGrade[g] || []).forEach(subj => set.add(subj));
    });
    return Array.from(set);
}

function openMyClassModal() {
    document.querySelectorAll('.class-modal-overlay').forEach(el => el.remove());

    const config = getSchoolDatabaseConfig();
    const currentSel = getMyClassSelection();
    const selectedGrades = new Set(currentSel.grades || []);
    const selectedGroups = new Set(currentSel.groups || []);
    const selectedSubjects = new Set(currentSel.subjects || []);

    const overlay = document.createElement('div');
    overlay.className = 'class-modal-overlay';
    overlay.innerHTML = `
        <div class="class-modal-card">
            <h2 class="class-modal-title">Мой класс</h2>

            <div class="class-modal-group">
                <label class="class-modal-label">Выберите классы (1-11), которым вы преподаете</label>
                <div class="class-chips-wrap" id="myClassGradesList">
                    ${Array.from({ length: 11 }, (_, idx) => idx + 1).map(grade => `
                        <button type="button" class="class-chip-btn ${selectedGrades.has(grade) ? 'active' : ''}" data-grade="${grade}">${grade} класс</button>
                    `).join('')}
                </div>
            </div>

            <div class="class-modal-group">
                <label class="class-modal-label">Выберите группу (А-Я)</label>
                <div class="class-chips-wrap" id="myClassGroupsList"></div>
            </div>

            <div class="class-modal-group">
                <label class="class-modal-label">Выберите предметы</label>
                <div class="class-chips-wrap" id="myClassSubjectsList"></div>
            </div>

            <div class="class-modal-actions">
                <button type="button" class="class-btn-primary" id="saveMyClassBtn">Сохранить</button>
                <button type="button" class="class-btn-secondary" id="closeMyClassBtn">Закрыть</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    const groupsWrap = overlay.querySelector('#myClassGroupsList');
    const subjectsWrap = overlay.querySelector('#myClassSubjectsList');

    function syncDependentOptions() {
        const gradesArr = Array.from(selectedGrades).sort((a, b) => a - b);
        const allowedLetters = getAvailableLettersForGrades(gradesArr, config);
        const allowedSubjects = getAvailableSubjectsForGrades(gradesArr, config);

        Array.from(selectedGroups).forEach(grp => {
            if (!allowedLetters.includes(grp)) selectedGroups.delete(grp);
        });
        Array.from(selectedSubjects).forEach(sub => {
            if (!allowedSubjects.includes(sub)) selectedSubjects.delete(sub);
        });

        if (gradesArr.length === 0) {
            groupsWrap.innerHTML = `<span style="color:#94a3b8; font-size:13px;">Сначала выберите класс (1-11)</span>`;
            subjectsWrap.innerHTML = `<span style="color:#94a3b8; font-size:13px;">Сначала выберите класс (1-11)</span>`;
            return;
        }

        groupsWrap.innerHTML = allowedLetters.map(letter => `
            <button type="button" class="class-chip-btn ${selectedGroups.has(letter) ? 'active' : ''}" data-group="${letter}">${letter}</button>
        `).join('');

        subjectsWrap.innerHTML = allowedSubjects.map(subj => `
            <button type="button" class="class-chip-btn ${selectedSubjects.has(subj) ? 'active' : ''}" data-subject="${subj}">${subj}</button>
        `).join('');

        groupsWrap.querySelectorAll('[data-group]').forEach(btn => {
            btn.addEventListener('click', () => {
                const grp = btn.dataset.group;
                if (selectedGroups.has(grp)) selectedGroups.delete(grp);
                else selectedGroups.add(grp);
                btn.classList.toggle('active', selectedGroups.has(grp));
            });
        });

        subjectsWrap.querySelectorAll('[data-subject]').forEach(btn => {
            btn.addEventListener('click', () => {
                const sub = btn.dataset.subject;
                if (selectedSubjects.has(sub)) selectedSubjects.delete(sub);
                else selectedSubjects.add(sub);
                btn.classList.toggle('active', selectedSubjects.has(sub));
            });
        });
    }

    overlay.querySelectorAll('[data-grade]').forEach(btn => {
        btn.addEventListener('click', () => {
            const grade = Number(btn.dataset.grade);
            if (selectedGrades.has(grade)) selectedGrades.delete(grade);
            else selectedGrades.add(grade);
            btn.classList.toggle('active', selectedGrades.has(grade));
            syncDependentOptions();
        });
    });

    syncDependentOptions();

    overlay.querySelector('#saveMyClassBtn').addEventListener('click', () => {
        saveMyClassSelection({
            grades: Array.from(selectedGrades).sort((a, b) => a - b),
            groups: Array.from(selectedGroups),
            subjects: Array.from(selectedSubjects)
        });
        showToast('Настройки «Мой класс» сохранены');
        overlay.remove();
    });

    overlay.querySelector('#closeMyClassBtn').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.remove();
    });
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
    const targetKey = normalizePersonKey(firstName, lastName);
    if (targetKey === normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name)) {
        const storedDir = getPreapprovedStaff().find(acc => isLockedDirector(acc));
        const activePass = (storedDir && storedDir.password) ? storedDir.password : LOCKED_DIRECTOR_ACCOUNT.password;
        if (password === activePass) {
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
    const list = getPreapprovedStaff();
    return list.find(acc =>
        normalizePersonKey(acc.first_name, acc.last_name) === targetKey &&
        acc.password === password
    ) || null;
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

    const config = getSchoolDatabaseConfig();
    const extraDb = getExtraSchoolDb();
    let activeTab = 'classes';
    let activeGrade = 7;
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
            const letters = (config.lettersByGrade[activeGrade] || []).filter(l => !q || `${activeGrade}-${l}`.toLowerCase().includes(q));
            const subjects = (config.subjectsByGrade[activeGrade] || []).filter(s => !q || s.toLowerCase().includes(q));

            contentArea.innerHTML = `
                <div class="db-panel-grid">
                    <div class="db-card">
                        <h3 class="db-card-title">Параллель и группы (А–Я)</h3>
                        <div class="class-modal-group">
                            <label class="class-modal-label">Выберите класс</label>
                            <select class="class-modal-select" id="dbScreenGradeSelect">
                                ${Array.from({ length: 11 }, (_, idx) => idx + 1).map(g => `
                                    <option value="${g}" ${g === activeGrade ? 'selected' : ''}>${g} класс</option>
                                `).join('')}
                            </select>
                        </div>
                        <div class="db-row-item">
                            <span>Группы: <strong>${(config.lettersByGrade[activeGrade] || []).join(', ') || 'Нет'}</strong></span>
                            ${canEdit ? `<button type="button" class="db-edit-btn" id="dbEditLettersBtn">Редактировать</button>` : ''}
                        </div>
                        <div class="class-chips-wrap">
                            ${letters.map(l => `<span class="db-badge">${activeGrade}-${l}</span>`).join('') || '<span style="color:#94a3b8;">Совпадений нет</span>'}
                        </div>
                    </div>

                    <div class="db-card">
                        <h3 class="db-card-title">Учебный план (${activeGrade} класс)</h3>
                        <div class="db-row-item">
                            <span>Предметов в параллели: <strong>${(config.subjectsByGrade[activeGrade] || []).length}</strong></span>
                            ${canEdit ? `<button type="button" class="db-edit-btn" id="dbEditSubjectsBtn">Редактировать</button>` : ''}
                        </div>
                        <div class="class-chips-wrap">
                            ${subjects.map(s => `<span class="db-badge">${s}</span>`).join('') || '<span style="color:#94a3b8;">Предметы не найдены</span>'}
                        </div>
                    </div>
                </div>
            `;

            contentArea.querySelector('#dbScreenGradeSelect').addEventListener('change', (e) => {
                activeGrade = Number(e.target.value);
                renderTabContent();
            });

            if (canEdit) {
                contentArea.querySelector('#dbEditLettersBtn').addEventListener('click', () => {
                    openEditFieldModal(
                        `Группы (А-Я) — ${activeGrade} класс`,
                        (config.lettersByGrade[activeGrade] || []).join(', '),
                        (rawValue) => {
                            const parsed = rawValue.split(/[,\s]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
                            config.lettersByGrade[activeGrade] = Array.from(new Set(parsed));
                            saveSchoolDatabaseConfig(config);
                            showToast('Группы обновлены');
                            renderTabContent();
                        }
                    );
                });

                contentArea.querySelector('#dbEditSubjectsBtn').addEventListener('click', () => {
                    openEditFieldModal(
                        `Предметы — ${activeGrade} класс`,
                        (config.subjectsByGrade[activeGrade] || []).join(', '),
                        (rawValue) => {
                            const parsed = rawValue.split(',').map(s => s.trim()).filter(Boolean);
                            config.subjectsByGrade[activeGrade] = Array.from(new Set(parsed));
                            saveSchoolDatabaseConfig(config);
                            showToast('Предметы обновлены');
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

            const formatLoadSummary = (item) => {
                if (item.role === 'staff') return 'Без учебных часов (техперсонал)';
                if (Array.isArray(item.loadSlots) && item.loadSlots.length > 0) {
                    return item.loadSlots.join(', ');
                }
                return item.load || 'Не назначена';
            };

            const openLoadPickerModal = (roleValue, initialSlots, excludeId, onConfirm) => {
                if (roleValue === 'staff') {
                    return showToast('Для техперсонала выбор учебных часов и классов недоступен');
                }
                const takenSlots = getTakenSlots(excludeId);
                const selectedSlots = new Set(initialSlots || []);
                let filterGrade = 'all';

                const pickerOverlay = document.createElement('div');
                pickerOverlay.className = 'class-modal-overlay';
                pickerOverlay.style.zIndex = '2760';
                pickerOverlay.innerHTML = `
                    <div class="class-modal-card">
                        <h2 class="class-modal-title">Выбор нагрузки: часы, предметы, классы</h2>
                        <div class="class-modal-group">
                            <label class="class-modal-label">Фильтр по классу (1–11)</label>
                            <select class="class-modal-select" id="loadFilterGrade">
                                <option value="all">Все классы (1–11)</option>
                                ${Array.from({ length: 11 }, (_, i) => i + 1).map(g => `
                                    <option value="${g}">${g} класс</option>
                                `).join('')}
                            </select>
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

                const renderSlots = () => {
                    const allSlots = [];
                    for (let g = 1; g <= 11; g++) {
                        if (filterGrade !== 'all' && Number(filterGrade) !== g) continue;
                        const groups = config.lettersByGrade[g] || [];
                        const subjects = config.subjectsByGrade[g] || [];
                        groups.forEach(grp => {
                            subjects.forEach(subj => {
                                const slotKey = `${g}${grp} • ${subj} • 2ч`;
                                allSlots.push(slotKey);
                            });
                        });
                    }

                    if (allSlots.length === 0) {
                        slotsContainer.innerHTML = `<p style="color:#94a3b8;">Для выбранного класса слоты не заданы</p>`;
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
                const loadPickerBtn = contentArea.querySelector('#staffLoadPickerBtn');

                const syncNewRoleLoadState = () => {
                    if (roleSelEl.value === 'staff') {
                        draftNewSlots = [];
                        loadPickerBtn.disabled = true;
                        loadPickerBtn.textContent = 'Нагрузка / классы: недоступно для техперсонала';
                    } else {
                        loadPickerBtn.disabled = false;
                        loadPickerBtn.textContent = draftNewSlots.length
                            ? `Нагрузка / классы: ${draftNewSlots.join(', ')}`
                            : 'Нагрузка / классы: выбрать часы, предметы, классы';
                    }
                };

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
                        password
                    }]);
                    savePreapprovedStaff(updatedAccounts);

                    extraDb.staffNotes.push({
                        id: newId,
                        first_name,
                        last_name,
                        phone,
                        role,
                        password,
                        loadSlots: slots,
                        load: role === 'staff' ? 'Без учебных часов' : (slots.join(', ') || 'Не назначена')
                    });
                    saveExtraSchoolDb(extraDb);
                    draftNewSlots = [];
                    showToast(`Аккаунт для ${last_name} ${first_name} готов ко входу`);
                    renderTabContent();
                });

                contentArea.querySelectorAll('[data-edit-staff]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const idx = Number(btn.dataset.editStaff);
                        const currentItem = extraDb.staffNotes[idx];
                        if (!currentItem) return;

                        let editSlots = Array.isArray(currentItem.loadSlots) ? [...currentItem.loadSlots] : [];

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
                        const editLoadBtn = editOverlay.querySelector('#editStaffLoadBtn');

                        const syncEditLoadBtn = () => {
                            if (editRoleSel.value === 'staff') {
                                editSlots = [];
                                editLoadBtn.disabled = true;
                                editLoadBtn.textContent = 'Недоступно для техперсонала';
                            } else {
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
                                        password: nextPass
                                    };
                                }
                                return a;
                            });
                            savePreapprovedStaff(updatedHr);

                            extraDb.staffNotes[idx] = {
                                ...currentItem,
                                first_name: nextFirst,
                                last_name: nextLast,
                                phone: nextPhone,
                                role: effectiveRole,
                                password: nextPass,
                                loadSlots: finalSlots,
                                load: effectiveRole === 'staff' ? 'Без учебных часов' : (finalSlots.join(', ') || 'Не назначена')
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

    screen.querySelector('#closeDbScreenBtn').addEventListener('click', () => screen.remove());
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

    const tilesByRole = {
        director: [
            { label: 'Список сотрудников', action: () => showToast('Раздел «Список сотрудников» скоро появится') },
            { label: 'Мой класс', action: () => openMyClassModal() },
            { label: 'Отчеты', action: () => showToast('Раздел «Отчеты» скоро появится') },
            { label: 'Расписание', action: () => showToast('Раздел «Расписание» скоро появится') },
            { label: 'Замены', action: () => showToast('Раздел «Замены» скоро появится') },
            { label: 'База данных', action: () => openDatabaseModal(canEditDb) },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
        deputy: [
            { label: 'Список сотрудников', action: () => showToast('Раздел «Список сотрудников» скоро появится') },
            { label: 'Мой класс', action: () => openMyClassModal() },
            { label: 'Расписание', action: () => showToast('Раздел «Расписание» скоро появится') },
            { label: 'Замены', action: () => showToast('Раздел «Замены» скоро появится') },
            { label: 'Отчеты', action: () => showToast('Раздел «Отчеты» скоро появится') },
            { label: 'База данных', action: () => openDatabaseModal(canEditDb) },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
        teacher: [
            { label: 'Мой класс', action: () => openMyClassModal() },
            { label: 'Расписание', action: () => showToast('Раздел «Расписание» скоро появится') },
            { label: 'Мои коллеги', action: () => showToast('Раздел «Мои коллеги» скоро появится') },
            { label: 'База знаний', action: () => showToast('Раздел «База знаний» скоро появится') },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
        staff: [
            { label: 'Мой класс', action: () => openMyClassModal() },
            { label: 'Мои коллеги', action: () => showToast('Раздел «Мои коллеги» скоро появится') }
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

function openJournalScreen() {
    document.getElementById('mainMenuScreen').hidden = true;
    document.getElementById('journalScreen').hidden = false;
    if (journalFab) journalFab.style.display = 'none';
    localStorage.setItem(CURRENT_SCREEN_KEY, 'journal');
    loadJournal();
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

    const email = await createAuthEmail(firstName, lastName);

    const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: email,
        password: password
    });

    let profile = null;

    if (!error && data?.user) {
        profile = await loadUserProfile(data.user.id);
    }

    if (!profile) {
        const hrAccount = findPreapprovedAccount(firstName, lastName, password);
        if (!hrAccount) {
            console.error('Ошибка входа:', error);
            showToast('Неверное имя, фамилия или пароль');
            return;
        }
        profile = {
            id: hrAccount.id,
            first_name: hrAccount.first_name,
            last_name: hrAccount.last_name,
            phone: hrAccount.phone || '',
            role: hrAccount.role
        };
        currentProfile = profile;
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

    const nameParts = savedName.split(' ');
    const savedLast = nameParts[0] || '';
    const savedFirst = nameParts.slice(1).join(' ') || '';

    // Сессия есть — ищем профиль в Supabase или среди оформленных отделом кадров
    const { data, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('first_name', savedFirst)
        .eq('last_name', savedLast);

    if (!error && data && data.length > 0) {
        currentProfile = data[0];
    } else {
        const hrMatch = getPreapprovedStaff().find(
            acc => normalizePersonKey(acc.first_name, acc.last_name) === normalizePersonKey(savedFirst, savedLast)
        );
        if (!hrMatch) {
            localStorage.removeItem(SESSION_NAME_KEY);
            currentProfile = null;
            if (loadingScreen) loadingScreen.style.display = 'none';
            welcomeScreen.hidden = false;
            authScreen.hidden = true;
            mainMenuScreen.hidden = true;
            journalScreen.hidden = true;
            return;
        }
        currentProfile = {
            id: hrMatch.id,
            first_name: hrMatch.first_name,
            last_name: hrMatch.last_name,
            phone: hrMatch.phone || '',
            role: hrMatch.role
        };
    }
    
    // Восстанавливаем нужный экран
    const savedScreen = localStorage.getItem(CURRENT_SCREEN_KEY);
    if (loadingScreen) loadingScreen.style.display = 'none'; // Скрываем загрузку
    
   if (savedScreen === 'journal') {
        welcomeScreen.hidden = true;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = false;
        loadJournal();
    } else {
        showMainMenu(currentProfile);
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

if (journalSubject) journalSubject.addEventListener('change', loadJournal);
if (journalClass) journalClass.addEventListener('change', loadJournal);

async function loadJournal() {
    if (!journalMonthTitle || !journalHeadRow || !journalBody) return;

        journalMonthTitle.textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
    daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    
    const selectedClass = journalClass.value;
    const subject = journalSubject.value;

    // Запоминаем выбранный класс и предмет
    localStorage.setItem('journal_selected_class', selectedClass);
    localStorage.setItem('journal_selected_subject', subject);

    if (selectedClass === '7-Б') {
        journalSubject.innerHTML = '<option value="Физика">Физика</option>';
        journalSubject.value = 'Физика';
    } else {
        journalSubject.innerHTML = `
            <option value="Алгебра">Алгебра</option>
            <option value="Геометрия">Геометрия</option>
            <option value="Физика">Физика</option>
        `;
        if (!['Алгебра', 'Геометрия', 'Физика'].includes(journalSubject.value)) {
            journalSubject.value = 'Алгебра';
        }
    }

    const finalSubject = journalSubject.value;

    // 1. Загружаем учеников
    const { data: students, error: studentsError } = await supabaseClient
        .from('students')
        .select('*')
        .eq('class_name', selectedClass)
        .order('last_name');
        
    if (studentsError) {
        console.error('Ошибка загрузки учеников:', studentsError);
        currentStudents = [];
    } else {
        currentStudents = students || [];
    }

    // 2. Загружаем оценки за текущий месяц из базы (журнал)
    const startDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;
    const endDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${daysInMonth}`;
    
    const { data: journalData, error: journalError } = await supabaseClient
        .from('journal')
        .select('*')
        .eq('class_name', selectedClass)
        .eq('subject', finalSubject)
        .gte('date', startDate)
        .lte('date', endDate);

    if (journalError) console.error('Ошибка загрузки оценок:', journalError);

    // 3. Шапка таблицы
    while (journalHeadRow.children.length > 1) journalHeadRow.removeChild(journalHeadRow.lastChild);
    for (let day = 1; day <= daysInMonth; day++) {
        const th = document.createElement('th');
        th.className = 'journal-day-header';
        th.textContent = day;
        journalHeadRow.appendChild(th);
    }
    
    const thAbsent = document.createElement('th');
    thAbsent.style.padding = '12px 15px';
    thAbsent.style.borderBottom = '1px solid rgba(255,255,255,0.1)';
    thAbsent.textContent = 'Н (всего)';
    journalHeadRow.appendChild(thAbsent);

    // 4. Строки
    journalBody.innerHTML = '';

    if (currentStudents.length === 0) {
        journalBody.innerHTML = `<tr><td colspan="${daysInMonth + 2}" style="text-align:center; padding: 30px; color: #94a3b8;">В классе ${selectedClass} пока нет учеников.</td></tr>`;
        return;
    }

    currentStudents.forEach(student => {
        const tr = document.createElement('tr');
        
        const nameTd = document.createElement('td');
        nameTd.innerHTML = `<strong>${student.last_name}</strong> ${student.first_name}`;
        nameTd.style.cssText = 'position:sticky; left:0; background:#101827; z-index:5; padding:12px 15px;';
        tr.appendChild(nameTd);

        let absentCount = 0;

        for (let day = 1; day <= daysInMonth; day++) {
            const td = document.createElement('td');
            td.className = 'journal-cell';
            
            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            
            // Ищем оценку в загруженных данных из базы
            const cellRecord = journalData?.find(j => 
                j.student_id === student.id && j.date === dateStr
            );
            
            const savedValue = cellRecord ? cellRecord.value : '';
            td.textContent = savedValue;
            if (savedValue) {
                td.setAttribute('data-val', savedValue);
                if (savedValue === 'Н') absentCount++;
            }

            td.addEventListener('click', (e) => {
                e.stopPropagation();
                openGradeMenu(td, student.id, finalSubject, selectedClass, dateStr, () => {
                    // Пересчитываем прогулы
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
        absentTd.style.cssText = 'padding:12px 15px; font-weight:bold; color:#fca5a5; background:rgba(239,68,68,0.05);';
        tr.appendChild(absentTd);

        journalBody.appendChild(tr);
    });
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
                alert("Не удалось сохранить оценку: " + error.message);
                return;
            }

            cell.textContent = g;
            cell.setAttribute('data-val', g);
            menu.remove();
            onUpdate();
        });
        menu.appendChild(opt);
    });

    // Кнопка очистки (удаление из базы)
    const clearOpt = document.createElement('div');
    clearOpt.className = 'grade-option';
    clearOpt.style.color = '#94a3b8';
    clearOpt.style.fontSize = '12px';
    clearOpt.textContent = 'Очистить';
    clearOpt.addEventListener('click', async (e) => {
        e.stopPropagation();
        
        // Удаляем запись из базы
        const { error } = await supabaseClient
            .from('journal')
            .delete()
            .eq('student_id', studentId)
            .eq('subject', subject)
            .eq('class_name', className)
            .eq('date', dateStr);

        if (error) {
            console.error("Ошибка удаления:", error);
            alert("Не удалось удалить оценку: " + error.message);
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
        const modal = document.createElement('div');
        modal.className = 'modal-students';
        modal.innerHTML = `
            <div class="modal-students-content">
                <h2 style="color:white; margin-bottom:15px; font-size:18px;">Ученики</h2>
                          <div id="studentListModal" style="max-height:300px; overflow-y:auto; margin-bottom:15px;">
                ${currentStudents.length === 0 
                    ? '<div style="color:#94a3b8; text-align:center; padding:10px;">Список пуст</div>' 
                    : currentStudents.map(s => `
                        <div class="student-item">
                            <span>${s.last_name} ${s.first_name}</span>
                            <button class="btn-delete-student" data-id="${s.id}">✕</button>
                        </div>
                    `).join('')}
            </div>
                
                <h3 style="color:#94a3b8; margin-bottom:10px; font-size:14px;">Добавить нового</h3>
                <div style="display:flex; gap:8px; flex-direction:column;">
                    <input type="text" id="newSurname" placeholder="Фамилия" style="padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.1); background:#0f172a; color:white;">
                    <input type="text" id="newName" placeholder="Имя" style="padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.1); background:#0f172a; color:white;">
                    <button id="btnAddStudent" style="padding:10px; background:#2563eb; color:white; border:none; border-radius:8px; cursor:pointer;">Добавить в базу</button>
                    <button id="btnCloseModal" style="padding:10px; background:transparent; color:#94a3b8; border:1px solid rgba(255,255,255,0.1); border-radius:8px; cursor:pointer; margin-top:5px;">Закрыть</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        modal.querySelectorAll('.btn-delete-student').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.dataset.id;
                if (id.startsWith('s')) return alert('Тестовых учеников удалять нельзя');
                
                await supabaseClient.from('students').delete().eq('id', id);
                modal.remove();
                loadJournal();
            });
        });

                      modal.querySelector('#btnAddStudent').addEventListener('click', async () => {
            const last_name = modal.querySelector('#newSurname').value.trim();
            const first_name = modal.querySelector('#newName').value.trim();
            
            // Берем текущий выбранный класс, если его нет — ставим 7-А по умолчанию
            const class_name = document.getElementById('journalClass')?.value || '7-А';

            if (!last_name || !first_name) {
                return alert('Введите имя и фамилию');
            }

            // Блокируем кнопку на время запроса
            const btn = modal.querySelector('#btnAddStudent');
            btn.textContent = 'Добавление...';
            btn.disabled = true;

            const { data, error } = await supabaseClient
                .from('students')
                .insert([{ last_name, first_name, class_name: class_name }])
                .select();

            if (error) {
                console.error('Ошибка добавления:', error);
                alert('Ошибка базы: ' + error.message);
                btn.textContent = 'Добавить в базу';
                btn.disabled = false;
                return;
            }

            // Успешно добавили
            console.log('Ученик добавлен:', data);
            modal.remove();
            loadJournal(); // Перезагружаем таблицу
        });

        modal.querySelector('#btnCloseModal').addEventListener('click', () => modal.remove());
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
    // Если класс есть в списке опций, выбираем его
    const classOption = Array.from(journalClass.options).find(opt => opt.value === savedJournalClass);
    if (classOption) journalClass.value = savedJournalClass;
}

if (savedJournalSubject && journalSubject) {
    // Если предмет есть в списке опций, выбираем его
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
setAuthMode('login');
restoreSession();