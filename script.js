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
const btnManageStudents = null;

const profileSidebar = document.getElementById('profileSidebar');
const profileOverlay = document.getElementById('profileOverlay');
const closeProfileSidebar = document.getElementById('closeProfileSidebar');
const logoutBtn = document.getElementById('logoutBtn');
const sidebarUserName = document.getElementById('sidebarUserName');

let authMode = 'login';
let currentProfile = null;
let currentStudents = [];

/* ========================================
   3. УВЕДОМЛЕНИЯ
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
    const nameDisplay = document.getElementById('userNameDisplay');
    const sideNameDisplay = document.getElementById('sidebarUserName');
    const fullName = (user && user.last_name) ? `${user.last_name} ${user.first_name || ''}` : 'Гость';
    
    if (nameDisplay) nameDisplay.textContent = fullName;
    if (sideNameDisplay) sideNameDisplay.textContent = fullName;

    renderMenuByRole(user ? user.role : null);
    localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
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

function getSchoolDatabaseConfig() {
    try {
        const saved = JSON.parse(localStorage.getItem(SCHOOL_DATA_KEY));
        if (!saved) {
            return {
                lettersByGrade: structuredClone(DEFAULT_SCHOOL_CONFIG.lettersByGrade),
                subjectsByGrade: structuredClone(DEFAULT_SCHOOL_CONFIG.subjectsByGrade),
                subjectsByClass: {}, hoursByClassSubject: {}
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
            subjectsByClass: {}, hoursByClassSubject: {}
        };
    }
}

function saveSchoolDatabaseConfig(config) {
    const normalized = {
        lettersByGrade: config.lettersByGrade || {},
        subjectsByGrade: config.subjectsByGrade || {},
        subjectsByClass: config.subjectsByClass || {},
        hoursByClassSubject: config.hoursByClassSubject || {}
    };
    localStorage.setItem(SCHOOL_DATA_KEY, JSON.stringify(normalized));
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

function getExtraSchoolDb() {
    try {
        const parsed = JSON.parse(localStorage.getItem(SCHOOL_EXTRA_DB_KEY));
        return {
            rooms: Array.isArray(parsed?.rooms) ? parsed.rooms : ['Каб. 101', 'Каб. 204', 'Лаб. физики №3'],
            staffNotes: Array.isArray(parsed?.staffNotes) ? parsed.staffNotes : [],
            regulations: Array.isArray(parsed?.regulations) ? parsed.regulations : ['Регламент ведения электронного журнала', 'Правила формирования параллелей и предметов'],
            deletedStaffKeys: Array.isArray(parsed?.deletedStaffKeys) ? parsed.deletedStaffKeys : []
        };
    } catch {
        return { rooms: ['Каб. 101', 'Каб. 204', 'Лаб. физики №3'], staffNotes: [], regulations: ['Регламент ведения электронного журнала'], deletedStaffKeys: [] };
    }
}

function saveExtraSchoolDb(data) {
    localStorage.setItem(SCHOOL_EXTRA_DB_KEY, JSON.stringify(data));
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

/* ========================================
   8. ЖУРНАЛ (СИНХРОНИЗАЦИЯ)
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
    if (data.homeroomClass) {
        if (!classMap.has(data.homeroomClass)) classMap.set(data.homeroomClass, { className: data.homeroomClass, subjects: [] });
        const hrEntry = classMap.get(data.homeroomClass);
        if (!hrEntry.subjects.some(s => s.name === 'Воспитательный час')) hrEntry.subjects.push({ name: 'Воспитательный час', hoursLabel: '1 ч' });
    }
    return Array.from(classMap.values());
}

function openJournalScreen() {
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

    const assignments = getJournalAssignmentsForCurrentUser(currentProfile);
    
    const journalClassSelect = document.getElementById('journalClass');
    const journalSubjectSelect = document.getElementById('journalSubject');

    const updateSubjectsList = () => {
        if (!journalSubjectSelect) return;
        const selectedClass = journalClassSelect ? journalClassSelect.value : '';
        const classObj = assignments.find(a => a.className === selectedClass);
        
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

    if (journalClassSelect) {
        journalClassSelect.innerHTML = '';
        assignments.forEach(item => {
            const opt = document.createElement('option');
            opt.value = item.className;
            opt.textContent = item.className;
            journalClassSelect.appendChild(opt);
        });
        
        if (assignments.length === 0) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = 'Нет назначенных классов';
            journalClassSelect.appendChild(opt);
        }
        
        journalClassSelect.onchange = updateSubjectsList;
    }

    updateSubjectsList();
}

async function loadJournal() {
    if (!journalMonthTitle || !journalHeadRow || !journalBody) return;

    journalMonthTitle.textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
    daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    
    const selectedClass = journalClass ? journalClass.value : '';
    const selectedSubject = journalSubject ? journalSubject.value : '';

    if (!selectedClass || !selectedSubject) {
        journalHeadRow.innerHTML = '<th style="padding: 12px 15px; border-bottom: 1px solid rgba(255,255,255,0.1);">Ученик</th>';
        journalBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 30px; color: #94a3b8;">Выберите класс и предмет.</td></tr>';
        return;
    }

    // 3. Генерируем шапку таблицы (только учебные дни)
    while (journalHeadRow.children.length > 1) journalHeadRow.removeChild(journalHeadRow.lastChild);
    
    const validDays = []; // Массив для хранения дней, которые будут в таблице
    
    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(currentYear, currentMonth, day);
        const dayOfWeek = date.getDay(); // 0 - Воскресенье, 6 - Суббота

        // Воскресенье — выходной для ВСЕХ классов
        if (dayOfWeek === 0) continue; 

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
        nameTd.innerHTML = `<strong>${student.last_name}</strong> ${student.first_name}`;
        nameTd.style.cssText = 'position:sticky; left:0; background:#101827; z-index:5; padding:12px 15px;';
        tr.appendChild(nameTd);

        let absentCount = 0;
        validDays.forEach(day => {
            const td = document.createElement('td');
            td.className = 'journal-cell';
            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const cellRecord = journalData?.find(j => j.student_id === student.id && j.date === dateStr);
            const savedValue = cellRecord ? cellRecord.value : '';
            
            td.textContent = savedValue;
            if (savedValue) {
                td.setAttribute('data-val', savedValue);
                if (savedValue === 'Н') absentCount++;
            }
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
            id: matched.id,
            first_name: matched.first_name,
            last_name: matched.last_name,
            phone: matched.phone || '',
            role: matched.role === 'director' ? 'director' : (matched.role || 'teacher')
        };
    } else {
        const email = await createAuthEmail(firstName, lastName);
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (!error && data.user) profile = await loadUserProfile(data.user.id);
    }

    if (!profile) return showToast('Неверное имя, фамилия или пароль');

    currentProfile = profile;
    localStorage.setItem(SESSION_NAME_KEY, profile.last_name + ' ' + profile.first_name);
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

    const tilesByRole = {
        director: [
            { label: 'Список сотрудников', action: () => showToast('В разработке') },
            { label: 'Моя нагрузка', action: () => openMyLoadModal() },
            { label: 'База данных', action: () => openDatabaseModal(canEditDb) },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
        deputy: [
            { label: 'Список сотрудников', action: () => showToast('В разработке') },
            { label: 'Моя нагрузка', action: () => openMyLoadModal() },
            { label: 'База данных', action: () => openDatabaseModal(canEditDb) },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
                teacher: [
            { label: 'Моя нагрузка', action: () => openMyLoadModal() },
            { label: 'Мои коллеги', action: () => openColleaguesModal() },
            { label: 'Журнал', action: () => openJournalScreen() }
        ],
        staff: [
            { label: 'Моя нагрузка', action: () => openMyLoadModal() },
            { label: 'Мои коллеги', action: () => openColleaguesModal() }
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

async function restoreSession() {
    const savedName = localStorage.getItem(SESSION_NAME_KEY);
    if (!savedName) {
        if (loadingScreen) loadingScreen.style.display = 'none';
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = true;
        return;
    }

    const { data, error } = await supabaseClient.from('profiles').select('*').eq('first_name', savedName.split(' ')[1]).eq('last_name', savedName.split(' ')[0]);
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
    } else {
        showMainMenu(currentProfile);
    }
}

/* ========================================
   11. ДОПОЛНИТЕЛЬНЫЕ ФУНКЦИИ
======================================== */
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
                ${phone && telHref ? `<a href="${telHref}" style="color:#60a5fa; text-decoration:none; font-size:13px; font-weight:500;">${phone}</a>` : `<span style="color:#94a3b8; font-size:12px;">Телефон не указан</span>`}
            </div>
            <span style="font-size:13px; color:#93c5fd; text-align:right;">${roleTitle}</span>
        </div>
    `;
}
function openMyLoadModal() {
    document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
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
    screen.querySelector('#closeMyLoadBtn').addEventListener('click', () => screen.remove());
}

async function openColleaguesModal() {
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

/* ========================================
   12. ПАНЕЛЬ ПРОФИЛЯ
======================================== */

const profileBtn = document.getElementById('settingsButton'); 

if (profileBtn) {
// ...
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

/* ========================================
   13. НАЧАЛЬНОЕ СОСТОЯНИЕ
======================================== */

welcomeScreen.hidden = false;
authScreen.hidden = true;
mainMenuScreen.hidden = true;
if (journalScreen) journalScreen.hidden = true;
if (profileSuggestions) profileSuggestions.hidden = true;

setAuthMode('login');
restoreSession();