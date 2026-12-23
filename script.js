// ============ SUPABASE ============
const SUPABASE_URL = 'https://salobwfewojzuzueccih.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNhbG9id2Zld29qenV6dWVjY2loIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3ODE0MzIsImV4cCI6MjExMzM1NzQzMn0.ed0ZVv9V94u-qqLNkEK-lBJmIng8GecmSizYWN8D6po';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
    }
});

let currentUser = null;
let currentRole = null;

// ============ СЕССИЯ НА УСТРОЙСТВЕ (LOCALSTORAGE) ============
const SAVED_PROFILES_KEY = 'school_saved_profiles';
const SAVED_SESSION_KEY = 'school_saved_session';
const ACTIVE_SECTION_KEY = 'school_active_section';
const SESSION_DECLINED_KEY = 'school_session_declined_users';

function makeUserKey(profile) {
    const ln = String(profile?.last_name || '').trim().toLowerCase();
    const fn = String(profile?.first_name || '').trim().toLowerCase();
    return `${ln}::${fn}`;
}

function isSessionAcceptedForUser(profile) {
    const key = makeUserKey(profile);
    if (!key || key === '::') return false;

    const savedSession = getSavedSession();
    return Boolean(savedSession && makeUserKey(savedSession) === key);
}

function markUserSessionDeclined(profile) {
    const key = makeUserKey(profile);
    if (!key || key === '::') return;
    try {
        const list = JSON.parse(localStorage.getItem(SESSION_DECLINED_KEY) || '[]');
        if (!list.includes(key)) {
            list.push(key);
            localStorage.setItem(SESSION_DECLINED_KEY, JSON.stringify(list));
        }
    } catch (e) {}
}

function clearUserSessionDeclined(profile) {
    const key = makeUserKey(profile);
    if (!key || key === '::') return;
    try {
        const list = JSON.parse(localStorage.getItem(SESSION_DECLINED_KEY) || '[]');
        const next = list.filter(item => item !== key);
        localStorage.setItem(SESSION_DECLINED_KEY, JSON.stringify(next));
    } catch (e) {}
}

function saveActiveSection(section) {
    if (!section || section === 'login') return;
    try {
        localStorage.setItem(ACTIVE_SECTION_KEY, section);
    } catch (e) {}
}

function getSavedActiveSection() {
    try {
        return localStorage.getItem(ACTIVE_SECTION_KEY) || '';
    } catch (e) {
        return '';
    }
}

function clearSavedActiveSection() {
    try {
        localStorage.removeItem(ACTIVE_SECTION_KEY);
    } catch (e) {}
}
let pendingProfileToSave = null;
let realtimeChannel = null;
let syncPollTimer = null;
let lastStateSignature = '';
let activeSection = 'login';
let navigationHistory = [];

function saveSessionToDevice(profile) {
    const sessionData = {
        id: profile.id || null,
        last_name: profile.last_name,
        first_name: profile.first_name,
        role: profile.role,
        saved_at: new Date().toISOString()
    };
    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(sessionData));
}

function getSavedSession() {
    try {
        return JSON.parse(localStorage.getItem(SAVED_SESSION_KEY) || 'null');
    } catch (e) {
        return null;
    }
}

function clearSavedSession() {
    localStorage.removeItem(SAVED_SESSION_KEY);
}

function getSavedProfiles() {
    try {
        return JSON.parse(localStorage.getItem(SAVED_PROFILES_KEY) || '[]');
    } catch (e) {
        return [];
    }
}

function setSavedProfiles(list) {
    localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(list));
}

function addSavedProfile(profile) {
    if (!profile) return;

    const pLast = String(profile.last_name || '').trim();
    const pFirst = String(profile.first_name || '').trim();
    const pLastLower = pLast.toLowerCase();
    const pFirstLower = pFirst.toLowerCase();

    const list = getSavedProfiles();
    const filtered = (Array.isArray(list) ? list : []).filter(p => {
        if (!p || typeof p !== 'object') return false;
        const last = String(p.last_name || '').trim().toLowerCase();
        const first = String(p.first_name || '').trim().toLowerCase();
        return !(last === pLastLower && first === pFirstLower);
    });

    filtered.unshift({
        last_name: pLast,
        first_name: pFirst,
        password: profile.password || '',
        role: profile.role || ''
    });
    setSavedProfiles(filtered);
}

// ============ СИНХРОНИЗАЦИЯ С СЕРВЕРОМ ============
const STATE_ID = 'main_school_state';

async function loadAppState() {
    try {
        const { data, error } = await supabaseClient
            .from('school_app_state')
            .select('payload')
            .eq('id', STATE_ID)
            .maybeSingle();

        if (error) {
            console.error('Ошибка загрузки состояния:', error);
            return;
        }

       if (data && data.payload) {
            applyServerPayload(data.payload, { notifyOnChange: false });
        }
    } catch (e) {
        console.error('Ошибка loadAppState:', e);
    }
}

let newsList = [];
let parentsList = [];
let studentsList = [];
let homeworkList = [];
let schoolSubjects = [];
let schoolClasses = [];
let classSubjectHours = {}; // { [classId]: { [subjectId]: hours } }
let manualVacancies = [];

function getAllowedKeysForRole(role) {
    if (role === 'director') return ['notes', 'tasks', 'contacts', 'schedule', 'news', 'parents', 'students', 'homework', 'subjects', 'classes', 'class_hours', 'vacancies'];
    if (role === 'deputy') return ['notes', 'tasks', 'contacts', 'schedule', 'news', 'parents', 'students', 'homework', 'subjects', 'classes', 'class_hours', 'vacancies'];
    if (role === 'teacher') return ['notes', 'tasks', 'contacts', 'schedule', 'news', 'parents', 'students', 'homework', 'subjects', 'classes', 'class_hours'];
    return ['notes', 'tasks', 'contacts', 'schedule', 'news', 'homework'];
}

function applyServerPayload(serverPayload, { notifyOnChange = true } = {}) {
    if (!serverPayload || typeof serverPayload !== 'object') return;
    const role = currentRole || 'teacher';
    const allowed = getAllowedKeysForRole(role);
    const filtered = {};
    allowed.forEach((k) => {
        if (serverPayload[k] !== undefined) filtered[k] = serverPayload[k];
    });

    const signature = JSON.stringify(filtered);
    const changed = lastStateSignature && signature !== lastStateSignature;
    lastStateSignature = signature;

if (allowed.includes('notes')) notes = Array.isArray(serverPayload.notes) ? serverPayload.notes : [];
    if (allowed.includes('tasks')) tasks = Array.isArray(serverPayload.tasks) ? serverPayload.tasks : [];
    if (allowed.includes('contacts')) contacts = Array.isArray(serverPayload.contacts) ? serverPayload.contacts : [];
    if (allowed.includes('schedule') && serverPayload.schedule) scheduleData = serverPayload.schedule;
    if (allowed.includes('news')) newsList = Array.isArray(serverPayload.news) ? serverPayload.news : [];
    if (allowed.includes('parents')) parentsList = Array.isArray(serverPayload.parents) ? serverPayload.parents : [];
    if (allowed.includes('students')) studentsList = Array.isArray(serverPayload.students) ? serverPayload.students : [];
    if (allowed.includes('homework')) homeworkList = Array.isArray(serverPayload.homework) ? serverPayload.homework : [];
    if (allowed.includes('subjects')) schoolSubjects = Array.isArray(serverPayload.subjects) ? serverPayload.subjects : [];
    if (allowed.includes('classes')) schoolClasses = Array.isArray(serverPayload.classes) ? serverPayload.classes : [];
    if (allowed.includes('class_hours')) {
        classSubjectHours = (serverPayload.class_hours && typeof serverPayload.class_hours === 'object')
            ? serverPayload.class_hours
            : {};
    }
    if (allowed.includes('vacancies')) {
        manualVacancies = Array.isArray(serverPayload.vacancies) ? serverPayload.vacancies : [];
    }
    renderNotes();
    renderTasks();
    renderContacts();
    renderHomework();
    if (activeSection === 'students_parents') renderStudentsParents();
    if (activeSection === 'schedule') {
        const activeTab = document.querySelector('.day-tab.active');
        renderSchedule(activeTab ? activeTab.dataset.day : 'monday');
    }

    if (changed && notifyOnChange && currentProfile) {
        showToast('Данные обновлены с сервера', 'success');
    }
}

function startAutoSync() {
    stopAutoSync();

    if (supabaseClient && typeof supabaseClient.channel === 'function') {
        realtimeChannel = supabaseClient
            .channel('school-app-state-sync')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'school_app_state', filter: `id=eq.${STATE_ID}` },
                (payload) => {
                    const nextPayload = payload?.new?.payload;
                    if (nextPayload) {
                        applyServerPayload(nextPayload, { notifyOnChange: true });
                    }
                }
            )
            .subscribe();
    }

    syncPollTimer = setInterval(async () => {
        if (!currentProfile) return;
        try {
            const { data, error } = await supabaseClient
                .from('school_app_state')
                .select('payload')
                .eq('id', STATE_ID)
                .maybeSingle();
            if (!error && data?.payload) {
                applyServerPayload(data.payload, { notifyOnChange: true });
            }
        } catch (e) {
            console.error('Polling sync error:', e);
        }
    }, 10000);
}

function stopAutoSync() {
    if (realtimeChannel && supabaseClient) {
        supabaseClient.removeChannel(realtimeChannel);
        realtimeChannel = null;
    }
    if (syncPollTimer) {
        clearInterval(syncPollTimer);
        syncPollTimer = null;
    }
}

async function saveAppState() {
    try {
        const payload = {
            notes: notes,
            tasks: tasks,
            contacts: contacts,
            schedule: scheduleData,
            news: newsList,
            parents: parentsList,
            students: studentsList,
            homework: homeworkList,
            subjects: schoolSubjects,
            classes: schoolClasses,
            class_hours: classSubjectHours,
            vacancies: manualVacancies
        };

        const { error } = await supabaseClient
            .from('school_app_state')
            .upsert({
                id: STATE_ID,
                payload: payload,
                updated_at: new Date().toISOString()
            }, { onConflict: 'id' });

        if (error) {
            console.error('Ошибка сохранения состояния:', error);
            showToast('Ошибка сохранения на сервер', 'error');
            return;
        }
        lastStateSignature = JSON.stringify(payload);
    } catch (e) {
        console.error('Ошибка saveAppState:', e);
        showToast('Ошибка сохранения на сервер', 'error');
    }
}
// ============ ДАННЫЕ ============
let scheduleData = {
    monday: [
        { time: '08:00', subject: 'Математика', class: '9А', room: '201' },
        { time: '08:55', subject: 'Русский язык', class: '9А', room: '201' },
        { time: '09:50', subject: 'Физика', class: '10Б', room: '305' },
        { time: '10:45', subject: 'Информатика', class: '11А', room: '401' }
    ],
    tuesday: [
        { time: '08:00', subject: 'Литература', class: '9А', room: '201' },
        { time: '08:55', subject: 'История', class: '9А', room: '201' },
        { time: '09:50', subject: 'Химия', class: '10Б', room: '308' }
    ],
    wednesday: [
        { time: '08:00', subject: 'Математика', class: '11А', room: '401' },
        { time: '08:55', subject: 'Физика', class: '11А', room: '401' },
        { time: '09:50', subject: 'Английский', class: '9А', room: '202' }
    ],
    thursday: [
        { time: '08:00', subject: 'Биология', class: '10Б', room: '308' },
        { time: '08:55', subject: 'География', class: '10Б', room: '308' },
        { time: '09:50', subject: 'Математика', class: '9А', room: '201' }
    ],
    friday: [
        { time: '08:00', subject: 'История', class: '11А', room: '401' },
        { time: '08:55', subject: 'Обществознание', class: '11А', room: '401' },
        { time: '09:50', subject: 'Физкультура', class: '9А', room: 'Спортзал' }
    ]
};

// Данные грузятся с сервера (school_app_state)
let appState = {
    notes: [],
    tasks: [],
    contacts: [],
    schedule: scheduleData
};
let notes = [];
let tasks = [];
let contacts = [];
// ============ НАВИГАЦИЯ ============
function ensureBackButton(screen, section) {
    if (!screen || section === 'login' || section === 'home') return;

    const header = screen.querySelector('.screen-header');
    if (header) {
        let backBtn = header.querySelector('.back-btn');
        if (!backBtn) {
            backBtn = document.createElement('button');
            backBtn.type = 'button';
            backBtn.className = 'back-btn';
            backBtn.textContent = '← Назад';
            header.prepend(backBtn);
        }
        backBtn.onclick = goBackFromSection;
        return;
    }

    let fallbackBar = screen.querySelector('.auto-back-bar');
    if (!fallbackBar) {
        fallbackBar = document.createElement('div');
        fallbackBar.className = 'screen-header auto-back-bar';
        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'back-btn';
        backBtn.textContent = '← Назад';
        backBtn.onclick = goBackFromSection;
        fallbackBar.appendChild(backBtn);
        screen.prepend(fallbackBar);
    }
}

function goBackFromSection() {
    while (navigationHistory.length > 0) {
        const prev = navigationHistory.pop();
        if (prev && prev !== activeSection && prev !== 'login') {
            if (prev === 'home') {
                showHome({ pushHistory: false });
            } else {
                showSection(prev, { pushHistory: false });
            }
            return;
        }
    }
    showHome({ pushHistory: false });
}

function showSection(section, options = {}) {
    const { pushHistory = true } = options;

    if (
        pushHistory &&
        activeSection &&
        activeSection !== 'login' &&
        activeSection !== section
    ) {
        navigationHistory.push(activeSection);
    }

    // Скрываем все экраны
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    
    // Показываем нужный
    const screen = document.getElementById(`${section}-screen`);
    if (screen) {
        ensureBackButton(screen, section);
        screen.classList.add('active');
    }
    
    // Обновляем нижнюю навигацию
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    const navBtns = document.querySelectorAll('.nav-btn');
    const sectionMap = { 'schedule': 1, 'notes': 2, 'tasks': 3 };
    if (sectionMap[section] !== undefined && navBtns[sectionMap[section]]) {
        navBtns[sectionMap[section]].classList.add('active');
    }
    
    activeSection = section;
    saveActiveSection(section);
    // Загружаем данные для секции
    if (section === 'schedule') renderSchedule('monday');
    if (section === 'notes') renderNotes();
    if (section === 'tasks') renderTasks();
    if (section === 'contacts') renderContacts();
    if (section === 'students_parents') {
        if (!canManageStudentsAndParents()) {
            showToast('Раздел доступен только директору и завучу', 'error');
            showHome({ pushHistory: false });
            return;
        }
        renderStudentsParents();
    }
    if (section === 'class') {
        const classes = getTeacherHomeroomClasses();
        if (currentRole !== 'teacher' || classes.length === 0) {
            showToast('Раздел доступен только учителям с классным руководством', 'error');
            showHome({ pushHistory: false });
            return;
        }
        renderMyClassSection();
    }
    if (section === 'homework') renderHomework();
    if (section === 'vacancies') {
        if (!canViewVacanciesWorkload()) {
            showToast('Раздел доступен только директору и завучу', 'error');
            showHome({ pushHistory: false });
            return;
        }
        loadAndRenderVacancies();
    }
    if (section === 'staff') loadAndRenderStaff();
    if (section === 'my-profile') renderMyProfile();
    
    // Прокрутка вверх
    document.querySelector('.main-content').scrollTop = 0;
}

function renderHomeRoleActions(role = currentRole) {
    const container = document.getElementById('role-actions');
    if (!container) return;

    const roleMenus = {
        director: [
            { icon: '📊', label: 'Отчеты', section: 'reports' },
            { icon: '📌', label: 'Вакант, предметы, классы и часы', section: 'vacancies' },
            { icon: '👨‍👩‍👧‍👦', label: 'Учащиеся и их родители', section: 'students_parents' },
            { icon: '👥', label: 'Персонал', section: 'staff' }
        ],
        deputy: [
            { icon: '📌', label: 'Вакант, предметы, классы и часы', section: 'vacancies' },
            { icon: '👨‍👩‍👧‍👦', label: 'Учащиеся и их родители', section: 'students_parents' },
            { icon: '📚', label: 'Уроки', section: 'lessons' },
            { icon: '👨‍🏫', label: 'Учителя', section: 'teachers' },
            { icon: '📊', label: 'Отчеты', section: 'reports' }
        ],
        teacher: [
            { icon: '📝', label: 'Журналы', section: 'grades' },
            { icon: '📚', label: 'Домашние задания', section: 'homework' },
            ...(Array.isArray(currentProfile?.homeroom_classes) && currentProfile.homeroom_classes.length > 0
                ? [{ icon: '👥', label: `Мой класс (${currentProfile.homeroom_classes.slice(0, 2).join(', ')})`, section: 'class' }]
                : [])
        ],
        staff: [
            { icon: '📋', label: 'Задачи', section: 'tasks' },
            { icon: '📞', label: 'Контакты', section: 'contacts' }
        ]
    };

    const items = roleMenus[role] || [];
    if (items.length === 0) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = `
        <div class="director-menu">
            ${items.map(item => `
                <button class="menu-item" onclick="openRoleSection('${item.section}')">
                    <span>${item.icon}</span>
                    <span>${item.label}</span>
                </button>
            `).join('')}
        </div>
    `;
}

function openRoleSection(section) {
    showSection(section);
}

function showHome(options = {}) {
    const { pushHistory = true } = options;
    if (pushHistory && activeSection && activeSection !== 'login' && activeSection !== 'home') {
        navigationHistory.push(activeSection);
    }
    navigationHistory = [];
    activeSection = 'home';
    saveActiveSection('home');
    renderHomeRoleActions(currentRole);
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('home-screen').classList.add('active');
    document.querySelectorAll('.nav-btn').forEach((btn, i) => {
        btn.classList.toggle('active', i === 0);
    });
}

// ============ ВХОД / АВТОРИЗАЦИЯ ============
let currentProfile = null;

async function handleLogin() {
    const lastName = document.getElementById('login-lastname').value.trim();
    const firstName = document.getElementById('login-firstname').value.trim();
    const password = document.getElementById('login-password').value.trim();
    const errorEl = document.getElementById('login-error');
    const btn = document.getElementById('login-btn');

    errorEl.textContent = '';

       if (!lastName || !firstName || !password) {
        errorEl.textContent = 'Заполните все поля';
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Проверка...';

        try {
        // Ищем профиль по фамилии и имени
        const { data, error } = await supabaseClient
            .from('profiles')
            .select('*');

        if (error) {
            console.error('Ошибка запроса:', error);
            errorEl.textContent = `Ошибка БД: ${error.message || error.code || 'проверьте RLS и ключ'}`;
            return;
        }

        ['login-lastname', 'login-firstname', 'login-password'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });

        if (!data || data.length === 0) {
            errorEl.textContent = 'Пользователь не найден';
            return;
        }

        // Ищем по фамилии и имени (без учёта регистра) + сверяем пароль
        const ln = lastName.toLowerCase().trim();
        const fn = firstName.toLowerCase().trim();
        const profile = data.find(p =>
            String(p.last_name || '').toLowerCase().trim() === ln &&
            String(p.first_name || '').toLowerCase().trim() === fn &&
            String(p.password) === String(password)
        );

        if (!profile) {
            // Проверим — есть ли совпадение по имени/фамилии, но не по паролю
            const byName = data.find(p =>
                String(p.last_name || '').toLowerCase().trim() === ln &&
                String(p.first_name || '').toLowerCase().trim() === fn
            );
            if (byName) {
                errorEl.textContent = 'Неверный пароль';
            } else {
                errorEl.textContent = 'Пользователь не найден';
            }
            return;
        }
         

        // Успешный вход
        const wasAlreadyActiveSession = isSessionAcceptedForUser(profile);
        currentProfile = profile;
        currentRole = profile.role;
        clearUserSessionDeclined(profile);
        saveSessionToDevice(profile);

// Обновляем UI
        const roleNames = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель', staff: 'Техперсонал' };
        document.getElementById('user-role').textContent = `${profile.last_name} ${profile.first_name} • ${roleNames[profile.role] || profile.role}`;
        // Загружаем данные с сервера (не блокируем вход, если не удалось)
        try {
            await loadAppState();
        } catch (e) {
            console.error('loadAppState error:', e);
        }
        renderNotes();
        renderTasks();
        renderContacts();

        // Показываем шапку и нижнюю навигацию
        document.body.classList.remove('on-login');
        document.querySelector('.bottom-nav').classList.add('visible');

        // Запускаем автосинхронизацию с сервером
        startAutoSync();

        // Открываем нужную панель и запоминаем её
        enterRolePanel(profile.role);
        showToast(`Добро пожаловать, ${profile.first_name}!`, 'success');

        // Показываем модалку, если этот профиль ещё не был сохранён в списке устройств
        const savedProfiles = getSavedProfiles();
        const isInSavedProfiles = Array.isArray(savedProfiles)
            && savedProfiles.some(p => makeUserKey(p) === makeUserKey(profile));
        if (!wasAlreadyActiveSession && !isInSavedProfiles) {
            pendingProfileToSave = profile;
            document.getElementById('save-login-modal').classList.remove('hidden');
        }

            } catch (err) {
        console.error('LOGIN ERROR:', err);
        errorEl.textContent = 'Ошибка: ' + (err?.message || JSON.stringify(err));
    } finally {
        btn.disabled = false;
        btn.textContent = 'Войти';
    }
}

function enterRolePanel() {
    showHome();
}

function logout() {
    closeProfileDrawer();
    document.getElementById('hamburger-menu')?.classList.add('hidden');
    stopAutoSync();
    currentProfile = null;
    currentRole = null;
    pendingProfileToSave = null;
    lastStateSignature = '';
    navigationHistory = [];
   clearSavedActiveSection();
    clearSavedSession();
    document.body.classList.remove('restoring-session');

    // Скрываем шапку и нижнюю навигацию
    document.body.classList.add('on-login');
    document.querySelector('.bottom-nav').classList.remove('visible');

    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('login-screen').classList.add('active');

    ['login-lastname', 'login-firstname', 'login-password'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.removeAttribute('readonly');
            el.disabled = false;
            el.value = '';
        }
    });
    // Сбрасываем глазок
    const pw = document.getElementById('login-password');
    if (pw) pw.type = 'password';
    const eye = document.getElementById('toggle-password');
    if (eye) eye.classList.remove('revealed');
    const dd = document.getElementById('saved-profiles-dropdown');
    if (dd) dd.classList.add('hidden');

    document.getElementById('login-error').textContent = '';
    showToast('Вы вышли из системы');
}

// Вход по Enter
['login-lastname', 'login-firstname', 'login-password'].forEach(id => {
    document.getElementById(id).addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleLogin();
    });
});

// ============ РАСПИСАНИЕ ============
function renderSchedule(day) {
    const list = document.getElementById('schedule-list');
    const lessons = scheduleData[day] || [];
    
    if (lessons.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:20px;">Нет уроков</p>';
        return;
    }
    
    list.innerHTML = lessons.map(lesson => `
        <div class="schedule-item">
            <div class="schedule-time">${lesson.time}</div>
            <div class="schedule-info">
                <h4>${lesson.subject}</h4>
                <p>${lesson.class} • Каб. ${lesson.room}</p>
            </div>
        </div>
    `).join('');
}

// Табы дней
document.querySelectorAll('.day-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.day-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        renderSchedule(tab.dataset.day);
    });
});

// ============ ЗАМЕТКИ ============
function renderNotes() {
    const list = document.getElementById('notes-list');
    
    if (notes.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:20px;">Нет заметок. Нажмите + чтобы добавить</p>';
        return;
    }
    
    list.innerHTML = notes.map((note, index) => `
        <div class="note-item">
            <button class="delete-btn" onclick="deleteNote(${index})">✕</button>
            <p>${escapeHtml(note.text)}</p>
            <div class="note-date">${note.date}</div>
        </div>
    `).join('');
}

function showAddNote() {
    document.getElementById('add-note-form').classList.remove('hidden');
    document.getElementById('note-text').focus();
}

function cancelAddNote() {
    document.getElementById('add-note-form').classList.add('hidden');
    document.getElementById('note-text').value = '';
}

async function saveNote() {
    const text = document.getElementById('note-text').value.trim();
    if (!text) {
        showToast('Введите текст заметки');
        return;
    }
    
    notes.unshift({
        id: 'note-' + Date.now(),
        text: text,
        author: currentProfile ? `${currentProfile.last_name} ${currentProfile.first_name}` : '',
        date: new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    });
    
    await saveAppState();
    cancelAddNote();
    renderNotes();
    showToast('Заметка сохранена на сервере');
}

async function deleteNote(index) {
    notes.splice(index, 1);
    await saveAppState();
    renderNotes();
    showToast('Заметка удалена');
}
// ============ ЗАДАЧИ ============
function renderTasks() {
    const list = document.getElementById('tasks-list');
    
    if (tasks.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:20px;">Нет задач. Нажмите + чтобы добавить</p>';
        return;
    }
    
    list.innerHTML = tasks.map((task, index) => {
        const isOverdue = task.date && new Date(task.date) < new Date() && !task.completed;
        return `
        <div class="task-item">
            <button class="task-checkbox ${task.completed ? 'completed' : ''}" onclick="toggleTask(${index})">
                ${task.completed ? '✓' : ''}
            </button>
            <div class="task-info">
                <h4 class="${task.completed ? 'completed' : ''}">${escapeHtml(task.title)}</h4>
                ${task.date ? `<div class="task-date ${isOverdue ? 'overdue' : ''}">${formatDate(task.date)}${isOverdue ? ' (просрочено)' : ''}</div>` : ''}
            </div>
            <button class="delete-btn" onclick="deleteTask(${index})">✕</button>
        </div>
        `;
    }).join('');
}

function showAddTask() {
    document.getElementById('add-task-form').classList.remove('hidden');
    document.getElementById('task-title').focus();
}

function cancelAddTask() {
    document.getElementById('add-task-form').classList.add('hidden');
    document.getElementById('task-title').value = '';
    document.getElementById('task-date').value = '';
}

async function saveTask() {
    const title = document.getElementById('task-title').value.trim();
    if (!title) {
        showToast('Введите название задачи');
        return;
    }
    
    const date = document.getElementById('task-date').value;
    
    tasks.unshift({
        id: 'task-' + Date.now(),
        title: title,
        date: date,
        completed: false,
        author: currentProfile ? `${currentProfile.last_name} ${currentProfile.first_name}` : ''
    });
    
    await saveAppState();
    cancelAddTask();
    renderTasks();
    showToast('Задача добавлена на сервер');
}

async function toggleTask(index) {
    tasks[index].completed = !tasks[index].completed;
    await saveAppState();
    renderTasks();
}

async function deleteTask(index) {
    tasks.splice(index, 1);
    await saveAppState();
    renderTasks();
    showToast('Задача удалена');
}
// ============ КОНТАКТЫ ============
function renderContacts() {
    const list = document.getElementById('contacts-list');
    
    if (contacts.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:20px;">Нет контактов. Нажмите + чтобы добавить</p>';
        return;
    }
    
    list.innerHTML = contacts.map((contact, index) => `
        <div class="contact-item">
            <div class="contact-avatar">${contact.name.charAt(0).toUpperCase()}</div>
            <div class="contact-info">
                <h4>${escapeHtml(contact.name)}</h4>
                <p>${escapeHtml(contact.role || '')} ${contact.phone ? '• ' + contact.phone : ''}</p>
            </div>
            ${contact.phone ? `<a href="tel:${contact.phone}" class="call-btn">📞</a>` : ''}
            <button class="delete-btn" onclick="deleteContact(${index})">✕</button>
        </div>
    `).join('');
}

function showAddContact() {
    document.getElementById('add-contact-form').classList.remove('hidden');
    document.getElementById('contact-name').focus();
}

function cancelAddContact() {
    document.getElementById('add-contact-form').classList.add('hidden');
    document.getElementById('contact-name').value = '';
    document.getElementById('contact-phone').value = '';
    document.getElementById('contact-role').value = '';
}

async function saveContact() {
    const name = document.getElementById('contact-name').value.trim();
    if (!name) {
        showToast('Введите имя');
        return;
    }
    
    const phone = document.getElementById('contact-phone').value.trim();
    const role = document.getElementById('contact-role').value.trim();
    
    contacts.unshift({
        id: 'contact-' + Date.now(),
        name: name,
        phone: phone,
        role: role
    });
    
    await saveAppState();
    cancelAddContact();
    renderContacts();
    showToast('Контакт добавлен на сервер');
}

async function deleteContact(index) {
    contacts.splice(index, 1);
    await saveAppState();
    renderContacts();
    showToast('Контакт удален');
}
// ============ ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ============
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatDate(dateStr) {
    const date = new Date(dateStr);
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function showToast(message, type = 'success') {
    document.querySelectorAll('.toast').forEach(t => t.remove());

    const toast = document.createElement('div');
    const normalizedType = type === 'error' ? 'toast-error' : 'toast-success';
    toast.className = `toast ${normalizedType}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.remove();
    }, 2600);
}

// ============ ИНИЦИАЛИЗАЦИЯ ============
document.addEventListener('DOMContentLoaded', () => {
    if (hasRestorableSession()) {
        document.body.classList.add('restoring-session');
    }
    // Пробуем восстановить сохранённую сессию и последний открытый экран
    restoreSessionOnLoad();   
    // Кнопка трёх полосок — выпадающее меню с ролевыми чатами
    document.getElementById('menu-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        closeProfileDrawer();
        renderHamburgerMenuByRole();
        document.getElementById('hamburger-menu').classList.toggle('hidden');
    });

    // Кнопка профиля — правая выдвижная панель
    document.getElementById('profile-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('hamburger-menu').classList.add('hidden');
        openProfileDrawer();
    });

    // Закрытие выпадающего меню при клике вне
    document.addEventListener('click', (e) => {
        const menu = document.getElementById('hamburger-menu');
        const btn = document.getElementById('menu-btn');
        if (menu && !menu.contains(e.target) && e.target !== btn) {
            menu.classList.add('hidden');
        }
    });
    
    // Проверка добавления форм
const noteTextEl = document.getElementById('note-text');
if (noteTextEl) {
    noteTextEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.ctrlKey) saveNote();
    });
}
    
    // Привязка кнопки входа через addEventListener (надёжнее, чем onclick)
    const loginBtnEl = document.getElementById('login-btn');
    if (loginBtnEl) loginBtnEl.addEventListener('click', handleLogin);

    // Кнопка-глазок для пароля (делегирование + прямой вызов)
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('#toggle-password');
        if (!btn) return;
        togglePasswordVisibility(e);
    });

  // Модалка сохранения сессии на текущем устройстве
    const saveLoginYesEl = document.getElementById('save-login-yes');
    if (saveLoginYesEl) {
        saveLoginYesEl.addEventListener('click', () => {
            if (pendingProfileToSave) {
                clearUserSessionDeclined(pendingProfileToSave);
                addSavedProfile(pendingProfileToSave);
                saveSessionToDevice(pendingProfileToSave);
            }
            pendingProfileToSave = null;
            document.getElementById('save-login-modal')?.classList.add('hidden');
            showToast('Сессия сохранена на этом устройстве', 'success');
        });
    }

    const saveLoginNoEl = document.getElementById('save-login-no');
    if (saveLoginNoEl) {
        saveLoginNoEl.addEventListener('click', () => {
            if (pendingProfileToSave) {
                markUserSessionDeclined(pendingProfileToSave);
                if (makeUserKey(getSavedSession()) === makeUserKey(pendingProfileToSave)) {
                    clearSavedSession();
                }
            }
            pendingProfileToSave = null;
            document.getElementById('save-login-modal')?.classList.add('hidden');
            showToast('Сессия не сохранена на этом устройстве', 'error');
        });
    }

   // Компактный выпадающий список сохранённых профилей при вводе фамилии или имени
    const roleLabels = {
        director: 'Директор',
        deputy: 'Завуч',
        teacher: 'Учитель',
        staff: 'Техперсонал'
    };

    const showDropdown = (query, targetDropdownId) => {
        const ddLast = document.getElementById('saved-profiles-dropdown');
        const ddFirst = document.getElementById('saved-profiles-firstname-dropdown');
        const activeDd = document.getElementById(targetDropdownId);
        if (!activeDd) return;

        // Показываем список только если есть сохранённая сессия или сохранённые профили
        const savedSession = getSavedSession();
        const profiles = getSavedProfiles();
        if (!savedSession && (!profiles || profiles.length === 0)) {
            ddLast?.classList.add('hidden');
            ddFirst?.classList.add('hidden');
            return;
        }

        const q = String(query || '').trim().toLowerCase();
        if (!q) {
            activeDd.classList.add('hidden');
            return;
        }

        const list = profiles.filter(p =>
            String(p.last_name || '').toLowerCase().startsWith(q) ||
            String(p.first_name || '').toLowerCase().startsWith(q)
        );

        if (list.length === 0) {
            activeDd.classList.add('hidden');
            return;
        }

        ddLast?.classList.add('hidden');
        ddFirst?.classList.add('hidden');

        activeDd.innerHTML = list.map((p, i) => `
            <div class="saved-dropdown-item" data-index="${i}">
                <span>${escapeHtml(p.last_name)} ${escapeHtml(p.first_name)}</span>
                <span class="saved-sub">${escapeHtml(p.position || roleLabels[p.role] || p.role || '')}</span>
            </div>
        `).join('');
        activeDd.classList.remove('hidden');

        activeDd.querySelectorAll('.saved-dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const idx = parseInt(item.dataset.index, 10);
                const p = list[idx];
                if (!p) return;
                document.getElementById('login-lastname').value = p.last_name || '';
                document.getElementById('login-firstname').value = p.first_name || '';
                document.getElementById('login-password').value = p.password || '';
                if (p.role) currentRole = p.role;
                activeDd.classList.add('hidden');
            });
        });
    };

    document.getElementById('login-lastname').addEventListener('input', (e) => {
        showDropdown(e.target.value, 'saved-profiles-dropdown');
    });
    document.getElementById('login-firstname').addEventListener('input', (e) => {
        showDropdown(e.target.value, 'saved-profiles-firstname-dropdown');
    });

    // Скрываем оба дропдауна при клике вне
    document.addEventListener('click', (e) => {
        const ddLast = document.getElementById('saved-profiles-dropdown');
        const ddFirst = document.getElementById('saved-profiles-firstname-dropdown');
        const ln = document.getElementById('login-lastname');
        const fn = document.getElementById('login-firstname');
        if (ddLast && !ddLast.contains(e.target) && e.target !== ln) {
            ddLast.classList.add('hidden');
        }
        if (ddFirst && !ddFirst.contains(e.target) && e.target !== fn) {
            ddFirst.classList.add('hidden');
        }
    });
       ['login-lastname', 'login-firstname', 'login-password'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.removeAttribute('readonly');
            el.disabled = false;
        }
    });
   closeConfirmDeleteModal();

    // Первый рендер
    renderNotes();
    renderTasks();
    renderContacts();
});

function hasRestorableSession() {
    const savedSession = getSavedSession();
    return Boolean(
        savedSession &&
        String(savedSession.last_name || '').trim() &&
        String(savedSession.first_name || '').trim()
    );
}

function applySessionUi(profile, savedSection) {
    currentProfile = profile;
    currentRole = profile.role || 'teacher';

    const roleNames = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель', staff: 'Техперсонал' };
    const userRoleEl = document.getElementById('user-role');
    if (userRoleEl) {
        userRoleEl.textContent = `${profile.last_name} ${profile.first_name} • ${roleNames[currentRole] || currentRole}`;
    }

    document.body.classList.remove('on-login');
    document.body.classList.remove('restoring-session');
    document.querySelector('.bottom-nav')?.classList.add('visible');

    const validSections = [
        'home', 'schedule', 'notes', 'tasks', 'contacts',
        'staff', 'students_parents', 'class', 'vacancies', 'homework', 'my-profile', 'chat'
    ];

    renderHomeRoleActions(currentRole);

    if (savedSection && validSections.includes(savedSection)) {
        if (savedSection === 'home') {
            showHome({ pushHistory: false });
        } else {
            showSection(savedSection, { pushHistory: false });
        }
    } else {
        showHome({ pushHistory: false });
    }
}

function fallbackToLoginOnInvalidSession() {
    clearSavedSession();
    clearSavedActiveSection();
    currentProfile = null;
    currentRole = null;
    stopAutoSync();
    document.body.classList.remove('restoring-session');
    document.body.classList.add('on-login');
    document.querySelector('.bottom-nav')?.classList.remove('visible');
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('login-screen')?.classList.add('active');
}

async function restoreSessionOnLoad() {
    const savedSession = getSavedSession();
    const savedSection = getSavedActiveSection();

    if (!hasRestorableSession()) {
        fallbackToLoginOnInvalidSession();
        return;
    }

    // Мгновенно открываем сохранённый экран без показа логина
    applySessionUi(savedSession, savedSection);

    const ln = String(savedSession.last_name).trim().toLowerCase();
    const fn = String(savedSession.first_name).trim().toLowerCase();

    try {
        const { data, error } = await supabaseClient
            .from('profiles')
            .select('*');

        if (error || !Array.isArray(data)) {
            console.error('restoreSessionOnLoad query error:', error);
            return;
        }

        let profile = data.find(p =>
            String(p.last_name || '').trim().toLowerCase() === ln &&
            String(p.first_name || '').trim().toLowerCase() === fn
        );

        if (!profile) {
            fallbackToLoginOnInvalidSession();
            return;
        }

        if (profile.id) {
            const { data: freshProfile } = await supabaseClient
                .from('profiles')
                .select('*')
                .eq('id', profile.id)
                .maybeSingle();
            if (freshProfile) profile = freshProfile;
        }

        applySessionUi(profile, savedSection);
        await loadAppState();
        startAutoSync();
    } catch (e) {
        console.error('restoreSessionOnLoad error:', e);
    }
}

function togglePasswordVisibility(event) {
    if (event) event.preventDefault();
    const pw = document.getElementById('login-password');
    const btn = document.getElementById('toggle-password');
    if (!pw || !btn) return;

    const reveal = pw.type === 'password';
    pw.type = reveal ? 'text' : 'password';
    btn.classList.toggle('revealed', reveal);
}

// Явно пробрасываем функции в window, чтобы onclick тоже работал
window.handleLogin = handleLogin;
window.logout = logout;
window.showSection = showSection;
window.showHome = showHome;
window.goBackFromSection = goBackFromSection;
window.togglePasswordVisibility = window.togglePasswordVisibility || togglePasswordVisibility;

// ============ ПАНЕЛЬ ПРОФИЛЯ И МЕНЮ ОБРАЩЕНИЙ ============
let currentChatChannel = 'director';
let chatThreads = {
    to_director: [],
    to_deputy: [],
    to_teachers: [],
    complaints: [],
    other: []
};
let staffProfiles = [];

function openProfileDrawer() {
    if (!currentProfile) {
        showToast('Сначала войдите в систему', 'error');
        return;
    }
    const roleNames = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель', staff: 'Техперсонал' };
    document.getElementById('drawer-user-summary').textContent =
        `${currentProfile.last_name} ${currentProfile.first_name} • ${roleNames[currentProfile.role] || currentProfile.role}`;
    document.getElementById('profile-drawer-backdrop').classList.remove('hidden');
    document.getElementById('profile-drawer').classList.add('open');
}

function closeProfileDrawer() {
    const backdrop = document.getElementById('profile-drawer-backdrop');
    const drawer = document.getElementById('profile-drawer');
    if (backdrop) backdrop.classList.add('hidden');
    if (drawer) {
        drawer.classList.remove('open');
        drawer.setAttribute('aria-hidden', 'true');
    }
}

function openMyProfileSection() {
    closeProfileDrawer();
    showSection('my-profile');
}

function renderMyProfile() {
    const el = document.getElementById('my-profile-card');
    if (!el || !currentProfile) return;
    const roleNames = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель', staff: 'Техперсонал' };
   const hours = Number(currentProfile.teaching_hours || 0);
    const workloadRow = (currentProfile.role === 'teacher' || currentProfile.role === 'deputy')
        ? `<p><strong>Нагрузка:</strong> ${hours > 0 ? `${hours} ч/нед` : 'Не задана'}</p>`
        : '';

    el.innerHTML = `
        <p><strong>Фамилия:</strong> ${escapeHtml(currentProfile.last_name || '')}</p>
        <p><strong>Имя:</strong> ${escapeHtml(currentProfile.first_name || '')}</p>
        <p><strong>Должность:</strong> ${escapeHtml(normalizePositionRu(currentProfile.position, currentProfile.role))}</p>
        <p><strong>Телефон:</strong> ${escapeHtml(currentProfile.phone || 'Не указан')}</p>
        ${workloadRow}
    `;
}

async function forceSyncNow() {
    closeProfileDrawer();
    await loadAppState();
    if (activeSection === 'staff') await loadAndRenderStaff();
    showToast('Синхронизация выполнена', 'success');
}

function renderHamburgerMenuByRole() {
    const container = document.getElementById('role-appeals-container');
    if (!container) return;

    const role = currentRole || 'teacher';
    const buttons = [];

    if (role === 'teacher') {
        buttons.push({ channel: 'to_director', label: 'Обращение к директору' });
        buttons.push({ channel: 'to_deputy', label: 'Обращение к завучу' });
    } else if (role === 'deputy') {
        buttons.push({ channel: 'to_director', label: 'Обращение к директору' });
        buttons.push({ channel: 'to_teachers', label: 'Обращение к учителям' });
    } else if (role === 'director') {
        buttons.push({ channel: 'to_deputy', label: 'Обращение к завучам' });
        buttons.push({ channel: 'to_teachers', label: 'Обращение к учителям' });
    }

    container.innerHTML = buttons.map(b => `
        <button type="button" class="dropdown-item" onclick="openChatChannel('${b.channel}', '${b.label}')">
            <span>💬</span>
            <span>${b.label}</span>
        </button>
    `).join('');
}

function openMenuSection(kind) {
    document.getElementById('hamburger-menu').classList.add('hidden');
    if (kind === 'complaints') {
        openChatChannel('complaints', 'Жалобы');
    } else {
        openChatChannel('other', 'Прочее');
    }
}

function openChatChannel(channel, title) {
    document.getElementById('hamburger-menu').classList.add('hidden');
    currentChatChannel = channel;
    document.getElementById('chat-title').textContent = `💬 ${title}`;
    renderChatMessages();
    showSection('chat');
}

function renderChatMessages() {
    const list = document.getElementById('chat-messages');
    if (!list) return;
    const items = chatThreads[currentChatChannel] || [];
    if (items.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:16px;">Сообщений пока нет</p>';
        return;
    }
    list.innerHTML = items.map(m => `
        <div class="chat-bubble">
            <div class="chat-meta">${escapeHtml(m.author || 'Сотрудник')} • ${escapeHtml(m.date || '')}</div>
            <div>${escapeHtml(m.text || '')}</div>
        </div>
    `).join('');
}

async function sendChatMessage() {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) {
        showToast('Введите сообщение', 'error');
        return;
    }
    if (!chatThreads[currentChatChannel]) chatThreads[currentChatChannel] = [];
    chatThreads[currentChatChannel].push({
        id: 'msg-' + Date.now(),
        text,
        author: currentProfile ? `${currentProfile.last_name} ${currentProfile.first_name}` : 'Пользователь',
        date: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    });
    input.value = '';
    renderChatMessages();
    await saveAppState();
    showToast('Сообщение отправлено', 'success');
}

// ============ РАЗДЕЛ «ПЕРСОНАЛ» ============
async function loadAndRenderStaff() {
    try {
        const { data, error } = await supabaseClient
            .from('profiles')
            .select('*');
        if (error) {
            showToast('Не удалось загрузить персонал', 'error');
            return;
        }
        // Исключаем самого директора из списка
        staffProfiles = (data || []).filter(p => p.role !== 'director');
        renderStaffList();
    } catch (e) {
        console.error('loadAndRenderStaff:', e);
        showToast('Ошибка загрузки персонала', 'error');
    }
}

function renderStaffList() {
    const list = document.getElementById('staff-list');
    if (!list) return;
    const q = (document.getElementById('staff-search')?.value || '').trim().toLowerCase();

    const filtered = staffProfiles.filter(p => {
        const haystack = [
            p.first_name,
            p.last_name,
            p.phone,
            p.role,
            p.position
        ].map(v => String(v || '').toLowerCase()).join(' ');
        return !q || haystack.includes(q);
    });

    if (filtered.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:16px;">Сотрудники не найдены</p>';
        return;
    }

    list.innerHTML = filtered.map(p => {
        const posLabel = normalizePositionRu(p.position, p.role);
        const showHours = (p.role === 'teacher' || p.role === 'deputy') && Number(p.teaching_hours || 0) > 0;
        const hoursText = showHours ? ` • ${Number(p.teaching_hours)} ч/нед` : '';
        return `
        <div class="contact-item">
            <div class="contact-avatar">${escapeHtml((p.last_name || p.first_name || '?').charAt(0).toUpperCase())}</div>
            <div class="contact-info">
                <h4>${escapeHtml(`${p.last_name || ''} ${p.first_name || ''}`.trim())}</h4>
                <p>${escapeHtml(posLabel)}${escapeHtml(hoursText)} ${p.phone ? '• ' + escapeHtml(p.phone) : ''}</p>
            </div>
            <div class="staff-card-actions">
                <button type="button" class="back-btn" onclick="startEditStaff('${escapeHtml(String(p.id))}')">✏️</button>
            </div>
        </div>
    `;
    }).join('');
}

const MAX_HOMEROOM_CLASSES = 2;
let workloadModalTarget = 'create';
let pendingWorkload = { totalHours: 0, items: [], homeroomClasses: [] };
let editingWorkload = { totalHours: 0, items: [], homeroomClasses: [] };

function normalizePositionRu(position, role) {
    const mapByRole = {
        director: 'Директор',
        deputy: 'Завуч',
        teacher: 'Учитель',
        staff: 'Техперсонал'
    };
    const raw = String(position || '').trim();
    if (['Завуч', 'Учитель', 'Техперсонал', 'Директор'].includes(raw)) return raw;
    if (raw.toLowerCase() === 'deputy') return 'Завуч';
    if (raw.toLowerCase() === 'teacher') return 'Учитель';
    if (raw.toLowerCase() === 'staff') return 'Техперсонал';
    if (raw.toLowerCase() === 'director') return 'Директор';
    return mapByRole[role] || raw || 'Учитель';
}

function roleFromPositionRu(position) {
    const map = {
        'Завуч': 'deputy',
        'Учитель': 'teacher',
        'Техперсонал': 'staff',
        'Директор': 'director'
    };
    return map[position] || 'teacher';
}

function canAssignWorkload(position) {
    return position === 'Завуч' || position === 'Учитель';
}

function formatWorkloadLabel(totalHours) {
    const h = Number(totalHours || 0);
    return h > 0 ? `${h} ч/нед` : 'Нагрузка: не задана (нажмите для выбора)';
}

function handleNewStaffPositionChange() {
    const position = document.getElementById('new-teacher-position')?.value || '';
    const wrap = document.getElementById('new-teacher-workload-wrap');
    const input = document.getElementById('new-teacher-workload');
    if (!wrap || !input) return;

    if (canAssignWorkload(position)) {
        wrap.classList.remove('hidden');
    } else {
        wrap.classList.add('hidden');
        pendingWorkload = { totalHours: 0, items: [] };
        input.value = '';
    }
}

function handleEditStaffPositionChange() {
    const position = document.getElementById('edit-staff-position')?.value || '';
    const wrap = document.getElementById('edit-staff-workload-wrap');
    const input = document.getElementById('edit-staff-workload');
    if (!wrap || !input) return;

    if (canAssignWorkload(position)) {
        wrap.classList.remove('hidden');
        input.value = formatWorkloadLabel(editingWorkload.totalHours);
    } else {
        wrap.classList.add('hidden');
        editingWorkload = { totalHours: 0, items: [] };
        input.value = '';
    }
}

let selectedWorkloadVacancies = [];

function renderSelectedWorkloadVacancies() {
    const rowsEl = document.getElementById('workload-rows');
    const totalEl = document.getElementById('workload-total-hours');
    if (!rowsEl) return;

    if (!selectedWorkloadVacancies.length) {
        rowsEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:8px;">Выберите вакансию из списка «Доступные вакансии»</p>';
        if (totalEl) totalEl.value = '';
        return;
    }

    rowsEl.innerHTML = selectedWorkloadVacancies.map((v, idx) => {
        const hrs = Number(v.hours || 0);
        const clsText = Array.isArray(v.classes) && v.classes.length ? ` • ${v.classes.join(', ')}` : '';
        const grpText = Array.isArray(v.groups) && v.groups.length ? ` • группа: ${v.groups.join(', ')}` : '';
        return `
            <div class="contact-item" style="margin-bottom:8px;">
                <div class="contact-info">
                    <h4>${escapeHtml(v.subject || v.title || 'Предмет')}</h4>
                    <p>${hrs} ч/нед${escapeHtml(clsText)}${escapeHtml(grpText)}</p>
                </div>
                <button type="button" class="delete-btn" style="position:static;" onclick="removeSelectedWorkloadVacancy(${idx})">✕</button>
            </div>
        `;
    }).join('');

    const sum = selectedWorkloadVacancies.reduce((acc, v) => acc + (Number(v.hours) || 0), 0);
    if (totalEl && sum > 0) totalEl.value = sum;
}

function removeSelectedWorkloadVacancy(idx) {
    selectedWorkloadVacancies.splice(idx, 1);
    renderSelectedWorkloadVacancies();
}

function openWorkloadModal(target = 'create') {
    workloadModalTarget = target === 'edit' ? 'edit' : 'create';
    window.editingWorkloadUserId = workloadModalTarget === 'edit'
        ? (document.getElementById('edit-staff-id')?.value || null)
        : null;
    const positionSelectId = workloadModalTarget === 'edit' ? 'edit-staff-position' : 'new-teacher-position';
    const position = document.getElementById(positionSelectId)?.value || '';
    if (!canAssignWorkload(position)) {
        showToast('Нагрузка доступна только для завуча и учителя', 'error');
        return;
    }

    const source = workloadModalTarget === 'edit' ? editingWorkload : pendingWorkload;
    const totalEl = document.getElementById('workload-total-hours');
    const homeroomEl = document.getElementById('homeroom-rows');

    selectedWorkloadVacancies = Array.isArray(source.items)
        ? source.items.map(item => ({
            title: item.title || item.subject || 'Вакансия',
            subject: item.subject || item.title || '',
            hours: Number(item.hours || 0),
            classes: Array.isArray(item.classes) ? item.classes : []
        }))
        : [];

    renderSelectedWorkloadVacancies();
    if (totalEl) totalEl.value = source.totalHours || '';

    if (homeroomEl) {
        const classes = Array.isArray(source.homeroomClasses) ? source.homeroomClasses.slice(0, MAX_HOMEROOM_CLASSES) : [];
        homeroomEl.innerHTML = classes.map(cls => createHomeroomRowHtml(cls)).join('');
    }
    updateHomeroomLimitUI();
    document.getElementById('workload-modal')?.classList.remove('hidden');
}

function createHomeroomRowHtml(value = '') {
    return `
        <div class="homeroom-row">
            <input type="text" class="hr-class" maxlength="10" placeholder="Класс (например: 7А)" value="${escapeHtml(value || '')}">
            <button type="button" class="remove-row-btn" onclick="removeHomeroomRow(this)" aria-label="Удалить класс">✕</button>
        </div>
    `;
}

function updateHomeroomLimitUI() {
    const homeroomEl = document.getElementById('homeroom-rows');
    const counterEl = document.getElementById('homeroom-counter');
    const btnEl = document.getElementById('add-homeroom-btn');
    const count = homeroomEl ? homeroomEl.querySelectorAll('.homeroom-row').length : 0;

    if (counterEl) {
        counterEl.textContent = `${count} / ${MAX_HOMEROOM_CLASSES}`;
        counterEl.classList.toggle('limit-reached', count >= MAX_HOMEROOM_CLASSES);
    }
    if (btnEl) {
        btnEl.disabled = count >= MAX_HOMEROOM_CLASSES;
    }
}

function closeWorkloadPickerModal() {
    const modal = document.getElementById('workload-picker-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
}

function getTakenClassNames(excludeUserId = null) {
    const taken = new Set();
    const profiles = Array.isArray(staffProfiles) && staffProfiles.length
        ? staffProfiles
        : (Array.isArray(vacanciesProfilesCache) ? vacanciesProfilesCache : []);

    profiles.forEach(p => {
        if (!p || (excludeUserId && String(p.id) === String(excludeUserId))) return;
        const list = Array.isArray(p.homeroom_classes)
            ? p.homeroom_classes
            : (Array.isArray(p.class_leadership) ? p.class_leadership : []);
        list.forEach(cls => {
            const norm = String(cls || '').trim().toLowerCase();
            if (norm) taken.add(norm);
        });
    });
    return taken;
}

function normalizeStreamCode(stream) {
    const raw = String(stream || '').trim().toLowerCase();
    if (['ru', 'рус', 'русский', 'russian'].includes(raw)) return 'ru';
    if (['tj', 'тадж', 'таджикский', 'tajik'].includes(raw)) return 'tj';
    if (['mixed', 'bi', 'bilingual', 'смешанный'].includes(raw)) return 'mixed';
    return '';
}

function getClassStreamByName(className) {
    const target = normalizeClassKey(className);
    const found = (schoolClasses || []).find(c => normalizeClassKey(c?.name) === target);
    return normalizeStreamCode(found?.stream);
}

function getSubjectStreamByName(subjectName) {
    const q = String(subjectName || '').trim().toLowerCase();
    if (!q) return '';
    const matched = (schoolSubjects || []).find(s =>
        String(s?.name_ru || '').trim().toLowerCase() === q ||
        String(s?.name_tj || '').trim().toLowerCase() === q
    );
    if (!matched) return '';
    const explicit = normalizeStreamCode(matched.stream);
    if (explicit) return explicit;
    const hasRu = Boolean(String(matched.name_ru || '').trim());
    const hasTj = Boolean(String(matched.name_tj || '').trim());
    if (hasRu && hasTj) return 'mixed';
    if (hasRu) return 'ru';
    if (hasTj) return 'tj';
    return '';
}

function getClassGroupCountByName(className) {
    const target = normalizeClassKey(className);
    const found = (schoolClasses || []).find(c => normalizeClassKey(c?.name) === target);
    const groups = Array.isArray(found?.groups) ? found.groups.filter(Boolean) : [];
    return groups.length > 0 ? groups.length : 1;
}

function buildVacancySlotKey(className, stream, subject, groupName = '') {
    const grp = String(groupName || '').trim().toLowerCase();
    return `${normalizeClassKey(className)}||${normalizeStreamCode(stream)}||${String(subject || '').trim().toLowerCase()}||${grp}`;
}

async function getFreeVacanciesForWorkload(excludeUserId = null) {
    const allVacancies = await loadVacanciesFromDb();
    const profiles = Array.isArray(staffProfiles) && staffProfiles.length
        ? staffProfiles
        : (Array.isArray(vacanciesProfilesCache) ? vacanciesProfilesCache : []);

    const takenByGroupSlot = {};
    const takenByWholeSlot = {};

    profiles.forEach(p => {
        if (!p || (excludeUserId && String(p.id) === String(excludeUserId))) return;
        const role = String(p.role || '').toLowerCase();
        if (!['teacher', 'учитель', 'deputy', 'завуч', 'admin', 'director'].some(r => role.includes(r))) return;
        const items = Array.isArray(p.workload_items) ? p.workload_items : [];
        items.forEach(item => {
            const subj = String(item?.subject || '').trim().toLowerCase();
            if (!subj) return;
            const classes = Array.isArray(item?.classes) && item.classes.length
                ? item.classes
                : (Array.isArray(p.homeroom_classes) ? p.homeroom_classes : ['']);
            const hrs = Number(item?.hours) > 0 ? Number(item.hours) : 1;
            const itemGroups = Array.isArray(item?.groups)
                ? item.groups.map(g => String(g || '').trim()).filter(Boolean)
                : [];

            classes.forEach(cls => {
                const stream = normalizeStreamCode(item?.stream) || getClassStreamByName(cls);
                if (itemGroups.length > 0) {
                    itemGroups.forEach(grp => {
                        const gKey = buildVacancySlotKey(cls, stream, subj, grp);
                        takenByGroupSlot[gKey] = (takenByGroupSlot[gKey] || 0) + hrs;
                    });
                } else {
                    const wKey = buildVacancySlotKey(cls, stream, subj, '');
                    takenByWholeSlot[wKey] = (takenByWholeSlot[wKey] || 0) + hrs;
                }
            });
        });
    });

    const slots = [];
    (allVacancies || []).forEach(v => {
        const subs = Array.isArray(v.subjects) && v.subjects.length ? v.subjects : [v.title || 'Предмет'];
        const classes = Array.isArray(v.classes) && v.classes.length ? v.classes : [''];
        const baseHours = Number(v.hours) > 0 ? Number(v.hours) : 1;

        classes.forEach(cls => {
            const classStream = getClassStreamByName(cls);
            const matchedClassObj = (schoolClasses || []).find(c => {
                if (normalizeClassKey(c?.name) !== normalizeClassKey(cls)) return false;
                const cStream = normalizeStreamCode(c?.stream);
                const vStream = normalizeStreamCode(v.stream);
                return !vStream || !cStream || cStream === vStream || vStream === 'mixed' || cStream === 'mixed';
            });
            const classGroups = Array.isArray(matchedClassObj?.groups)
                ? matchedClassObj.groups.map(g => String(g || '').trim()).filter(Boolean)
                : [];

            subs.forEach(subj => {
                const subjClean = String(subj || '').trim();
                if (!subjClean) return;
                const stream = normalizeStreamCode(v.stream)
                    || getSubjectStreamByName(subjClean)
                    || classStream;

                const groupList = classGroups.length > 0 ? classGroups : [''];
                groupList.forEach(grp => {
                    const gKey = buildVacancySlotKey(cls, stream, subjClean, grp);
                    const wKey = buildVacancySlotKey(cls, stream, subjClean, '');
                    const assignedHours = (takenByGroupSlot[gKey] || 0) + (takenByWholeSlot[wKey] || 0);
                    const remainingHours = cls ? Math.max(0, baseHours - assignedHours) : baseHours;

                    if (cls && remainingHours <= 0) return;

                    slots.push({
                        id: `${v.id || 'vac'}-${cls || 'any'}-${stream || 'any'}-${grp || 'all'}-${subjClean}`,
                        title: v.title || subjClean,
                        subject: subjClean,
                        subjects: [subjClean],
                        class_name: cls,
                        classes: cls ? [cls] : [],
                        stream,
                        group: grp,
                        groups: grp ? [grp] : [],
                        groups_count: 1,
                        hours: remainingHours,
                        unit_hours: baseHours
                    });
                });
            });
        });
    });

    const uniqueSlots = [];
    const seenKeys = new Set();
    slots.forEach(slot => {
        const key = buildVacancySlotKey(slot.class_name, slot.stream, slot.subject, slot.group);
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        uniqueSlots.push(slot);
    });
    return uniqueSlots;
}

window._workloadPickerSelectedKeys = window._workloadPickerSelectedKeys || new Set();

function getVacancyPickerKey(v) {
    const stream = normalizeStreamCode(v?._resolvedStream || v?.stream) || '';
    const subj = String(v?.subject || v?.title || '').trim().toLowerCase();
    const cls = normalizeClassKey(v?.class_name || '');
    const grp = String(v?.group || (Array.isArray(v?.groups) ? v.groups[0] : '') || '').trim().toLowerCase();
    return `${cls}||${stream}||${subj}||${grp}`;
}

function syncWorkloadPickerGroupOptions(slots) {
    const classSel = document.getElementById('picker-filter-class');
    const streamSel = document.getElementById('picker-filter-stream');
    const groupSel = document.getElementById('picker-filter-group');
    if (!groupSel) return;

    const prevGroup = String(groupSel.value || '').trim();
    const clsFilter = normalizeClassKey(classSel?.value || '');
    const streamFilter = normalizeStreamCode(streamSel?.value || '');

    const groupsSet = new Set();

    (schoolClasses || []).forEach(c => {
        const cNameKey = normalizeClassKey(c?.name);
        const cStream = normalizeStreamCode(c?.stream);
        if (clsFilter && cNameKey !== clsFilter) return;
        if (streamFilter && cStream !== streamFilter && cStream !== 'mixed') return;
        (Array.isArray(c?.groups) ? c.groups : []).forEach(g => {
            const clean = String(g || '').trim();
            if (clean) groupsSet.add(clean);
        });
    });

    (slots || []).forEach(v => {
        const vClsKey = normalizeClassKey(v?.class_name);
        const vStream = normalizeStreamCode(v?._resolvedStream || v?.stream) || getClassStreamByName(v?.class_name);
        if (clsFilter && vClsKey !== clsFilter) return;
        if (streamFilter && vStream !== streamFilter && vStream !== 'mixed') return;
        (Array.isArray(v?.groups) ? v.groups : []).forEach(g => {
            const clean = String(g || '').trim();
            if (clean) groupsSet.add(clean);
        });
    });

    const groups = Array.from(groupsSet);
    groupSel.innerHTML = '<option value="">Все группы</option>' +
        groups.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');

    if (prevGroup && groups.some(g => g.toLowerCase() === prevGroup.toLowerCase())) {
        groupSel.value = groups.find(g => g.toLowerCase() === prevGroup.toLowerCase()) || '';
    } else {
        groupSel.value = '';
    }
}

function populateWorkloadPickerFilters(slots) {
    const classSel = document.getElementById('picker-filter-class');
    const streamSel = document.getElementById('picker-filter-stream');
    const subjSel = document.getElementById('picker-filter-subject');
    if (!classSel || !streamSel || !subjSel) return;

    const prevClass = classSel.value;
    const prevStream = streamSel.value;
    const prevSubj = subjSel.value;

    const classNames = Array.from(new Set((slots || []).map(s => String(s.class_name || '').trim()).filter(Boolean))).sort();
    const subjects = Array.from(new Set((slots || []).map(s => String(s.subject || '').trim()).filter(Boolean))).sort();

    classSel.innerHTML = '<option value="">Все классы</option>' + classNames.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    subjSel.innerHTML = '<option value="">Все предметы</option>' + subjects.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');

    if (classNames.includes(prevClass)) classSel.value = prevClass;
    if (prevStream) streamSel.value = prevStream;
    syncWorkloadPickerGroupOptions(slots);
    if (subjects.includes(prevSubj)) subjSel.value = prevSubj;
}

function onWorkloadPickerFiltersChange() {
    const allSlots = Array.isArray(window._workloadPickerAllSlots) ? window._workloadPickerAllSlots : [];
    syncWorkloadPickerGroupOptions(allSlots);
    renderWorkloadPickerList();
}

function updateWorkloadPickerApplyButton() {
    const btn = document.getElementById('workload-picker-apply-btn');
    if (!btn) return;
    const count = window._workloadPickerSelectedKeys ? window._workloadPickerSelectedKeys.size : 0;
    btn.textContent = `Добавить выбранные (${count})`;
}

function toggleVacancySelectionByKey(key, checked) {
    if (!window._workloadPickerSelectedKeys) window._workloadPickerSelectedKeys = new Set();
    if (checked) window._workloadPickerSelectedKeys.add(key);
    else window._workloadPickerSelectedKeys.delete(key);
    updateWorkloadPickerApplyButton();
}

function renderWorkloadPickerList() {
    const listEl = document.getElementById('workload-picker-list');
    if (!listEl) return;

    const allSlots = Array.isArray(window._workloadPickerAllSlots) ? window._workloadPickerAllSlots : [];
    const clsFilter = normalizeClassKey(document.getElementById('picker-filter-class')?.value || '');
    const streamFilter = normalizeStreamCode(document.getElementById('picker-filter-stream')?.value || '');
    const groupFilter = String(document.getElementById('picker-filter-group')?.value || '').trim().toLowerCase();
    const subjFilter = String(document.getElementById('picker-filter-subject')?.value || '').trim().toLowerCase();

    const enriched = allSlots.map(v => {
        const subj = v.subject || v.title || 'Предмет';
        const resolvedStream = normalizeStreamCode(v.stream)
            || getSubjectStreamByName?.(subj)
            || getClassStreamByName(v.class_name);
        return { ...v, _resolvedStream: resolvedStream };
    });

    const filtered = enriched.filter(v => {
        if (clsFilter && normalizeClassKey(v.class_name) !== clsFilter) return false;
        if (streamFilter && v._resolvedStream !== streamFilter) return false;
        if (groupFilter) {
            const vGroups = Array.isArray(v.groups) ? v.groups.map(g => String(g).trim().toLowerCase()) : [];
            if (!vGroups.includes(groupFilter)) return false;
        }
        if (subjFilter && String(v.subject || '').trim().toLowerCase() !== subjFilter) return false;
        return true;
    });

    window._workloadPickerVacanciesCache = filtered;

    if (!filtered.length) {
        listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:12px;">Подходящих свободных вакансий нет</p>';
        updateWorkloadPickerApplyButton();
        return;
    }

    const streamLabels = { ru: 'RU поток', tj: 'TJ поток', mixed: 'Смешанный' };
    listEl.innerHTML = filtered.map((v, idx) => {
        const subj = v.subject || v.title || 'Предмет';
        const hrs = Number(v.hours) > 0 ? Number(v.hours) : 1;
        const clsText = v.class_name ? `Класс: ${v.class_name}` : 'Класс: не указан';
        const resolvedStream = streamFilter || normalizeStreamCode(v._resolvedStream) || getSubjectStreamByName?.(subj) || getClassStreamByName(v.class_name) || normalizeStreamCode(v.stream);
        const streamText = streamLabels[resolvedStream] ? ` • ${streamLabels[resolvedStream]}` : '';
        const selectedGroup = document.getElementById('picker-filter-group')?.value || '';
        const groupLabel = String(v.group || (Array.isArray(v.groups) ? v.groups[0] : '') || '').trim();
        const groupsText = groupLabel ? ` • группа: ${groupLabel}` : '';
        const pickerKey = getVacancyPickerKey({ ...v, _resolvedStream: resolvedStream });
        const checked = window._workloadPickerSelectedKeys?.has(pickerKey) ? 'checked' : '';

        return `
            <label class="contact-item" style="cursor:pointer;" data-picker-key="${escapeHtml(pickerKey)}" data-group-filter="${escapeHtml(selectedGroup)}">
                <input type="checkbox" class="picker-check" ${checked} onchange="toggleVacancySelectionByKey('${escapeHtml(pickerKey)}', this.checked)">
                <div class="contact-info">
                    <h4>${escapeHtml(subj)}</h4>
                    <p>${escapeHtml(clsText)}${escapeHtml(streamText)}${escapeHtml(groupsText)}</p>
                    <p>Свободно: ${hrs} ч/нед</p>
                </div>
            </label>
        `;
    }).join('');
    updateWorkloadPickerApplyButton();
}

function applySelectedVacanciesToWorkloadModal() {
    const selectedKeys = window._workloadPickerSelectedKeys || new Set();
    const allSlots = Array.isArray(window._workloadPickerAllSlots) ? window._workloadPickerAllSlots : [];
    const activeGroup = String(document.getElementById('picker-filter-group')?.value || '').trim();

    if (!selectedKeys.size) {
        showToast('Отметьте галочкой хотя бы одну вакансию', 'error');
        return;
    }

    const enrichedAll = allSlots.map(v => {
        const subj = v.subject || v.title || 'Предмет';
        const resolvedStream = normalizeStreamCode(v.stream)
            || getSubjectStreamByName?.(subj)
            || getClassStreamByName(v.class_name);
        return { ...v, _resolvedStream: resolvedStream };
    });

    selectedKeys.forEach(key => {
        const v = enrichedAll.find(item => getVacancyPickerKey(item) === key);
        if (!v) return;
        const subj = (v.subjects && v.subjects[0]) || v.title || 'Предмет';
        const hrs = Number(v.hours) > 0 ? Number(v.hours) : 0;
        const classes = Array.isArray(v.classes) ? v.classes : [];
        const grp = String(v.group || (Array.isArray(v.groups) ? v.groups[0] : '') || activeGroup || '').trim();
        const groups = grp ? [grp] : [];

        const exists = selectedWorkloadVacancies.some(item =>
            String(item.subject || '').trim().toLowerCase() === String(subj).trim().toLowerCase() &&
            JSON.stringify(item.classes || []) === JSON.stringify(classes) &&
            String(item.stream || '') === String(v._resolvedStream || '') &&
            JSON.stringify(item.groups || []) === JSON.stringify(groups)
        );
        if (!exists) {
            selectedWorkloadVacancies.push({
                title: v.title || subj,
                subject: subj,
                hours: hrs,
                classes,
                stream: v._resolvedStream || '',
                groups
            });
        }
    });

    window._workloadPickerSelectedKeys.clear();
    renderSelectedWorkloadVacancies();
    closeWorkloadPickerModal();
}

async function openWorkloadVacanciesPicker() {
    const modal = document.getElementById('workload-picker-modal');
    const titleEl = document.getElementById('workload-picker-title');
    const filtersEl = document.getElementById('workload-picker-filters');
    const listEl = document.getElementById('workload-picker-list');
    if (!modal || !titleEl || !listEl) return;

    titleEl.textContent = 'Доступные вакансии';
    document.getElementById('picker-filter-stream')?.classList.remove('hidden');
    document.getElementById('picker-filter-group')?.classList.remove('hidden');
    document.getElementById('picker-filter-subject')?.classList.remove('hidden');
    document.getElementById('workload-picker-apply-btn')?.classList.remove('hidden');
    filtersEl?.classList.remove('homeroom-picker-filters');
    filtersEl?.classList.remove('hidden');
    listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:12px;">Загрузка...</p>';
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');

    if (!vacanciesProfilesCache.length && typeof supabaseClient !== 'undefined') {
        try {
            const { data } = await supabaseClient.from('profiles').select('*');
            if (Array.isArray(data)) vacanciesProfilesCache = data.filter(p => p.role !== 'director');
        } catch (e) {}
    }

    window._workloadPickerSelectedKeys = new Set();
    const freeSlots = await getFreeVacanciesForWorkload(window.editingWorkloadUserId || null);
    window._workloadPickerAllSlots = freeSlots;
    populateWorkloadPickerFilters(freeSlots);
    renderWorkloadPickerList();
}

function applyVacancyToWorkloadModal(idx) {
    const v = (window._workloadPickerVacanciesCache || [])[idx];
    if (!v) return;

    const subj = (v.subjects && v.subjects[0]) || v.title || 'Предмет';
    const hrs = Number(v.hours) > 0 ? Number(v.hours) : 0;
    const classes = Array.isArray(v.classes) ? v.classes : [];

    const exists = selectedWorkloadVacancies.some(
        item => String(item.subject || '').trim().toLowerCase() === String(subj).trim().toLowerCase()
    );
    if (!exists) {
        selectedWorkloadVacancies.push({
            title: v.title || subj,
            subject: subj,
            hours: hrs,
            classes
        });
    }

    renderSelectedWorkloadVacancies();
    closeWorkloadPickerModal();
}

function addHomeroomRow() {
    const homeroomEl = document.getElementById('homeroom-rows');
    if (!homeroomEl) return;
    const count = homeroomEl.querySelectorAll('.homeroom-row').length;
    if (count >= MAX_HOMEROOM_CLASSES) {
        showToast('Максимум 2 класса для классного руководства', 'error');
        updateHomeroomLimitUI();
        return;
    }

    const modal = document.getElementById('workload-picker-modal');
    const titleEl = document.getElementById('workload-picker-title');
    const listEl = document.getElementById('workload-picker-list');
    if (!modal || !titleEl || !listEl) {
        homeroomEl.insertAdjacentHTML('beforeend', createHomeroomRowHtml(''));
        updateHomeroomLimitUI();
        return;
    }

    const currentSelected = new Set(
        Array.from(homeroomEl.querySelectorAll('.hr-class'))
            .map(el => String(el.value || '').trim().toLowerCase())
            .filter(Boolean)
    );
    const takenClasses = getTakenClassNames(window.editingWorkloadUserId || null);
    const availableClasses = (schoolClasses || [])
        .map(c => String(c?.name || c || '').trim())
        .filter(name => name && !takenClasses.has(name.toLowerCase()) && !currentSelected.has(name.toLowerCase()));

    titleEl.textContent = 'Доступные классы для руководства';
    const filtersEl = document.getElementById('workload-picker-filters');
    const streamSel = document.getElementById('picker-filter-stream');
    const groupSel = document.getElementById('picker-filter-group');
    const subjSel = document.getElementById('picker-filter-subject');
    const applyBtn = document.getElementById('workload-picker-apply-btn');

    if (streamSel) {
        streamSel.value = '';
        streamSel.classList.add('hidden');
    }
    if (subjSel) {
        subjSel.value = '';
        subjSel.classList.add('hidden');
    }
    if (groupSel) {
        groupSel.classList.remove('hidden');
    }
    filtersEl?.classList.remove('hidden');
    filtersEl?.classList.add('homeroom-picker-filters');
    applyBtn?.classList.add('hidden');

    const classSel = document.getElementById('picker-filter-class');
    if (classSel) {
        const prevClass = classSel.value;
        classSel.innerHTML = '<option value="">Все классы</option>' +
            availableClasses.map(cls => `<option value="${escapeHtml(cls)}">${escapeHtml(cls)}</option>`).join('');
        if (availableClasses.includes(prevClass)) classSel.value = prevClass;
    }

    if (groupSel) {
        const groupsSet = new Set();
        (schoolClasses || []).forEach(c => {
            const name = String(c?.name || '').trim();
            if (!name || !availableClasses.includes(name)) return;
            (Array.isArray(c?.groups) ? c.groups : []).forEach(g => {
                const clean = String(g || '').trim();
                if (clean) groupsSet.add(clean);
            });
        });
        const prevGroup = groupSel.value;
        groupSel.innerHTML = '<option value="">Все группы</option>' +
            Array.from(groupsSet).map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
        if (prevGroup && groupsSet.has(prevGroup)) groupSel.value = prevGroup;
    }

    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');

    if (!availableClasses.length) {
        listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:12px;">Свободных классов нет</p>';
        return;
    }

    listEl.innerHTML = availableClasses.map(cls => `
        <div class="contact-item" style="cursor:pointer;" onclick="selectClassLeadershipFromPicker('${escapeHtml(cls)}')">
            <div class="contact-info">
                <h4>${escapeHtml(cls)}</h4>
                <p>Свободен</p>
            </div>
        </div>
    `).join('');
}

function selectClassLeadershipFromPicker(className) {
    const homeroomEl = document.getElementById('homeroom-rows');
    if (!homeroomEl) return;
    const count = homeroomEl.querySelectorAll('.homeroom-row').length;
    if (count >= MAX_HOMEROOM_CLASSES) {
        showToast('Максимум 2 класса для классного руководства', 'error');
        closeWorkloadPickerModal();
        return;
    }
    homeroomEl.insertAdjacentHTML('beforeend', createHomeroomRowHtml(className));
    updateHomeroomLimitUI();
    closeWorkloadPickerModal();
}

function removeHomeroomRow(btn) {
    btn?.closest('.homeroom-row')?.remove();
    updateHomeroomLimitUI();
}

function closeWorkloadModal() {
    document.getElementById('workload-modal')?.classList.add('hidden');
}

function addWorkloadRow() {
    const rowsEl = document.getElementById('workload-rows');
    if (!rowsEl) return;
    const row = document.createElement('div');
    row.className = 'workload-row';
    row.innerHTML = `
        <input type="text" class="wl-subject" placeholder="Предмет (например: Физика)">
        <input type="number" class="wl-hours" min="0" max="60" step="0.5" placeholder="Часы" oninput="recalcWorkloadTotal()">
    `;
    rowsEl.appendChild(row);
}

function recalcWorkloadTotal() {
    const hoursInputs = document.querySelectorAll('#workload-rows .wl-hours');
    let sum = 0;
    hoursInputs.forEach(el => {
        const val = parseFloat(el.value);
        if (!Number.isNaN(val) && val > 0) sum += val;
    });
    const totalEl = document.getElementById('workload-total-hours');
    if (totalEl && sum > 0) totalEl.value = sum;
}

function applyWorkloadModal() {
    const items = selectedWorkloadVacancies.map(v => ({
        subject: String(v.subject || v.title || '').trim(),
        hours: Number(v.hours || 0) || 0,
        classes: Array.isArray(v.classes) ? v.classes : [],
        stream: normalizeStreamCode(v.stream) || '',
        groups: Array.isArray(v.groups) ? v.groups : []
    })).filter(item => item.subject || item.hours > 0);
 

    const sumFromRows = items.reduce((acc, item) => acc + item.hours, 0);
    const manualTotal = parseFloat(document.getElementById('workload-total-hours')?.value || '0') || 0;
    const totalHours = manualTotal > 0 ? manualTotal : sumFromRows;

    const homeroomClasses = Array.from(document.querySelectorAll('#homeroom-rows .hr-class'))
        .map(el => el.value.trim())
        .filter(Boolean)
        .slice(0, MAX_HOMEROOM_CLASSES);

    const summaryParts = [];
    if (totalHours > 0) summaryParts.push(`${totalHours} ч/нед`);
    if (homeroomClasses.length > 0) summaryParts.push(`кл. рук.: ${homeroomClasses.join(', ')}`);
    const labelText = summaryParts.length ? summaryParts.join(' • ') : 'Нагрузка: 0 ч';

    if (workloadModalTarget === 'edit') {
        editingWorkload = { totalHours, items, homeroomClasses };
        const input = document.getElementById('edit-staff-workload');
        if (input) input.value = labelText;
    } else {
        pendingWorkload = { totalHours, items, homeroomClasses };
        const input = document.getElementById('new-teacher-workload');
        if (input) input.value = labelText;
    }
    closeWorkloadModal();
}

function toggleAddTeacherForm(forceState) {
    const form = document.getElementById('add-teacher-form');
    if (!form) return;
    const nextHidden = typeof forceState === 'boolean' ? !forceState : !form.classList.contains('hidden');
    form.classList.toggle('hidden', nextHidden);
    document.getElementById('staff-edit-form')?.classList.add('hidden');
    if (!nextHidden) {
        pendingWorkload = { totalHours: 0, items: [], homeroomClasses: [] };
        handleNewStaffPositionChange();
    }
}

async function createTeacherProfile() {
    const last_name = document.getElementById('new-teacher-lastname').value.trim();
    const first_name = document.getElementById('new-teacher-firstname').value.trim();
    const phone = document.getElementById('new-teacher-phone').value.trim();
    const position = document.getElementById('new-teacher-position').value.trim();
    const password = document.getElementById('new-teacher-password').value.trim();

    if (!last_name || !first_name || !position || !password) {
        showToast('Заполните фамилию, имя, должность и пароль', 'error');
        return;
    }

    const roleByPosition = {
        'Завуч': 'deputy',
        'Учитель': 'teacher',
        'Техперсонал': 'staff'
    };
    const role = roleByPosition[position] || 'teacher';
    const teachingHours = canAssignWorkload(position) ? pendingWorkload.totalHours : 0;
    const workloadDetails = canAssignWorkload(position) ? pendingWorkload.items : [];
    const homeroomClasses = canAssignWorkload(position) ? (pendingWorkload.homeroomClasses || []).slice(0, MAX_HOMEROOM_CLASSES) : [];

    const payload = {
        id: (crypto && crypto.randomUUID) ? crypto.randomUUID() : ('prof-' + Date.now()),
        last_name,
        first_name,
        phone,
        position,
        role,
        password,
        teaching_hours: teachingHours,
        workload_items: workloadDetails,
        homeroom_classes: homeroomClasses
    };

    let { error } = await supabaseClient.from('profiles').insert(payload);

    // Если в таблице profiles нет колонки position или phone — пробуем без неё
    if (error && /column|schema cache/i.test(error.message || '')) {
        const fallbackPayload = { last_name, first_name, role: 'teacher', password };
        if (phone && !/phone/i.test(error.message || '')) fallbackPayload.phone = phone;
        const retry = await supabaseClient.from('profiles').insert(fallbackPayload);
        error = retry.error;
    }

    if (error) {
        console.error('createTeacherProfile:', error);
        const details = error.message || error.code || 'проверьте таблицу profiles и RLS';
        showToast(`Ошибка добавления учителя: ${details}`, 'error');
        return;
    }

    ['new-teacher-lastname', 'new-teacher-firstname', 'new-teacher-phone', 'new-teacher-position', 'new-teacher-password']
        .forEach(id => { document.getElementById(id).value = ''; });
    toggleAddTeacherForm(false);
    await loadAndRenderStaff();
    showToast('Учитель добавлен', 'success');
}

function startEditStaff(id) {
    const p = staffProfiles.find(item => String(item.id) === String(id));
    if (!p) return;
    document.getElementById('add-teacher-form')?.classList.add('hidden');
    const form = document.getElementById('staff-edit-form');
    form.classList.remove('hidden');

    const positionRu = normalizePositionRu(p.position, p.role);
    const parsedItems = Array.isArray(p.workload_items) ? p.workload_items : [];
    const parsedHomeroom = Array.isArray(p.homeroom_classes) ? p.homeroom_classes.slice(0, MAX_HOMEROOM_CLASSES) : [];
    editingWorkload = {
        totalHours: Number(p.teaching_hours || 0),
        items: parsedItems,
        homeroomClasses: parsedHomeroom
    };

    document.getElementById('edit-staff-id').value = p.id;
    document.getElementById('edit-staff-lastname').value = p.last_name || '';
    document.getElementById('edit-staff-firstname').value = p.first_name || '';
    document.getElementById('edit-staff-phone').value = p.phone || '';
    document.getElementById('edit-staff-position').value = positionRu;
    handleEditStaffPositionChange();
}

function cancelStaffEdit() {
    editingWorkload = { totalHours: 0, items: [], homeroomClasses: [] };
    document.getElementById('staff-edit-form')?.classList.add('hidden');
}

async function saveStaffEdit() {
    const id = document.getElementById('edit-staff-id').value;
    const last_name = document.getElementById('edit-staff-lastname').value.trim();
    const first_name = document.getElementById('edit-staff-firstname').value.trim();
    const phone = document.getElementById('edit-staff-phone').value.trim();
    const position = document.getElementById('edit-staff-position').value.trim() || 'Учитель';
    const role = roleFromPositionRu(position);

    if (!last_name || !first_name) {
        showToast('Фамилия и имя обязательны', 'error');
        return;
    }

    const teaching_hours = canAssignWorkload(position) ? Number(editingWorkload.totalHours || 0) : 0;
    const workload_items = canAssignWorkload(position) ? (editingWorkload.items || []) : [];
    const homeroom_classes = canAssignWorkload(position) ? (editingWorkload.homeroomClasses || []).slice(0, MAX_HOMEROOM_CLASSES) : [];

    const updatePayload = {
        last_name,
        first_name,
        phone,
        role,
        position,
        teaching_hours,
        workload_items,
        homeroom_classes
    };

    let { error } = await supabaseClient
        .from('profiles')
        .update(updatePayload)
        .eq('id', id);

    // Запасной вариант, если в старой схеме ещё нет колонок нагрузки
    if (error && /column|schema cache/i.test(error.message || '')) {
        const retry = await supabaseClient
            .from('profiles')
            .update({ last_name, first_name, phone, role, position })
            .eq('id', id);
        error = retry.error;
    }

    if (error) {
        console.error('saveStaffEdit:', error);
        showToast('Ошибка обновления профиля', 'error');
        return;
    }

    if (currentProfile && String(currentProfile.id) === String(id)) {
        currentProfile = { ...currentProfile, ...updatePayload };
        currentRole = role;
        const roleNames = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель', staff: 'Техперсонал' };
        const userRoleEl = document.getElementById('user-role');
        if (userRoleEl) {
            userRoleEl.textContent = `${last_name} ${first_name} • ${roleNames[role] || position}`;
        }
    }

    cancelStaffEdit();
    await loadAndRenderStaff();
    showToast('Данные сотрудника обновлены', 'success');
}

window.openProfileDrawer = openProfileDrawer;
window.closeProfileDrawer = closeProfileDrawer;
window.openMyProfileSection = openMyProfileSection;
window.forceSyncNow = forceSyncNow;
window.openMenuSection = openMenuSection;
window.openChatChannel = openChatChannel;
window.sendChatMessage = sendChatMessage;
window.renderStaffList = renderStaffList;
window.toggleAddTeacherForm = toggleAddTeacherForm;
window.createTeacherProfile = createTeacherProfile;
window.startEditStaff = startEditStaff;
window.cancelStaffEdit = cancelStaffEdit;
window.saveStaffEdit = saveStaffEdit;

// ============ ДОМАШНИЕ ЗАДАНИЯ ============
function canManageHomework() {
    return currentRole === 'teacher' || currentRole === 'deputy';
}

function sanitizeTextbookUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '';
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return parsed.href;
        }
    } catch (e) {}
    return '';
}

function showAddHomeworkForm() {
    if (!canManageHomework()) {
        showToast('Выдавать ДЗ могут только учитель и завуч', 'error');
        return;
    }
    document.getElementById('add-homework-form')?.classList.remove('hidden');
    document.getElementById('hw-class')?.focus();
}

function cancelAddHomework() {
    document.getElementById('add-homework-form')?.classList.add('hidden');
    ['hw-class', 'hw-subject', 'hw-text', 'hw-due-date', 'hw-book-url', 'hw-book-label'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
}

async function saveHomework() {
    if (!canManageHomework()) {
        showToast('Недостаточно прав для публикации ДЗ', 'error');
        return;
    }

    const className = document.getElementById('hw-class')?.value.trim() || '';
    const subject = document.getElementById('hw-subject')?.value.trim() || '';
    const text = document.getElementById('hw-text')?.value.trim() || '';
    const dueDate = document.getElementById('hw-due-date')?.value || '';
    const rawUrl = document.getElementById('hw-book-url')?.value.trim() || '';
    const bookLabel = document.getElementById('hw-book-label')?.value.trim() || '';

    if (!className || !subject || !text) {
        showToast('Укажите класс, предмет и текст задания', 'error');
        return;
    }

    const bookUrl = sanitizeTextbookUrl(rawUrl);
    if (rawUrl && !bookUrl) {
        showToast('Ссылка на учебник должна начинаться с http:// или https://', 'error');
        return;
    }

    homeworkList.unshift({
        id: 'hw-' + Date.now(),
        class_name: className,
        subject,
        text,
        due_date: dueDate,
        textbook_url: bookUrl,
        textbook_label: bookUrl ? (bookLabel || 'Открыть параграф') : '',
        visible_to_parents: true,
        author: currentProfile ? `${currentProfile.last_name} ${currentProfile.first_name}` : '',
        created_at: new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
    });

    await saveAppState();
    cancelAddHomework();
    renderHomework();
    showToast('Домашнее задание опубликовано', 'success');
}

async function deleteHomework(index) {
    if (!canManageHomework()) {
        showToast('Удалять ДЗ могут только учитель и завуч', 'error');
        return;
    }
    homeworkList.splice(index, 1);
    await saveAppState();
    renderHomework();
    showToast('Домашнее задание удалено', 'success');
}

function renderHomework() {
    const list = document.getElementById('homework-list');
    const addBtn = document.getElementById('add-homework-btn');
    if (addBtn) {
        addBtn.classList.toggle('hidden', !canManageHomework());
    }
    if (!list) return;

    if (!Array.isArray(homeworkList) || homeworkList.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:20px;">Домашних заданий пока нет</p>';
        return;
    }

    list.innerHTML = homeworkList.map((hw, idx) => {
        const dueText = hw.due_date ? ` • Срок: ${escapeHtml(formatDate(hw.due_date))}` : '';
        const safeUrl = sanitizeTextbookUrl(hw.textbook_url);
        const linkHtml = safeUrl
            ? `<a class="textbook-link-btn" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">📖 ${escapeHtml(hw.textbook_label || 'Открыть параграф')}</a>`
            : '';
        const deleteHtml = canManageHomework()
            ? `<button type="button" class="delete-btn" onclick="deleteHomework(${idx})">✕</button>`
            : '';

        return `
            <div class="note-item">
                ${deleteHtml}
                <div class="hw-badge">Видно родителям</div>
                <h4>${escapeHtml(hw.subject || '')} • ${escapeHtml(hw.class_name || '')}</h4>
                <div class="hw-meta">${escapeHtml(hw.author || '')}${dueText}</div>
                <p>${escapeHtml(hw.text || '')}</p>
                ${linkHtml}
                <div class="note-date">${escapeHtml(hw.created_at || '')}</div>
            </div>
        `;
    }).join('');
}

window.showAddHomeworkForm = showAddHomeworkForm;
window.cancelAddHomework = cancelAddHomework;
window.saveHomework = saveHomework;
window.deleteHomework = deleteHomework;
window.renderHomework = renderHomework;

// ============ УЧАЩИЕСЯ И РОДИТЕЛИ (ДИРЕКТОР / ЗАВУЧ) ============
let activeSpTab = 'students';
let highlightedStudentId = null;

const SCHOOL_CLASSES = (() => {
    const letters = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К', 'Л', 'М'];
    const list = [];
    for (let grade = 1; grade <= 11; grade++) {
        for (const letter of letters) {
            list.push(`${grade}${letter}`);
        }
    }
    return list;
})();

function canManageStudentsAndParents() {
    return currentRole === 'director' || currentRole === 'deputy';
}

function buildStudentClassPicker(selectedValue = '') {
    const picker = document.getElementById('student-class-picker');
    if (!picker) return;
    picker.innerHTML = SCHOOL_CLASSES.map(cls => `
        <button type="button" class="class-option-btn ${cls === selectedValue ? 'active' : ''}" onclick="selectStudentClass('${cls}')">
            ${cls}
        </button>
    `).join('');
}

function toggleStudentClassPicker() {
    if (!canManageStudentsAndParents()) return;
    const picker = document.getElementById('student-class-picker');
    if (!picker) return;
    const currentVal = document.getElementById('new-student-class')?.value || '';
    buildStudentClassPicker(currentVal);
    picker.classList.toggle('hidden');
}

function selectStudentClass(cls) {
    const hiddenInput = document.getElementById('new-student-class');
    const btn = document.getElementById('new-student-class-btn');
    const picker = document.getElementById('student-class-picker');
    if (hiddenInput) hiddenInput.value = cls;
    if (btn) btn.textContent = `Класс: ${cls}`;
    if (picker) picker.classList.add('hidden');
}

function switchSpTab(tab) {
    activeSpTab = tab === 'parents' ? 'parents' : 'students';
    document.getElementById('sp-tab-students')?.classList.toggle('active', activeSpTab === 'students');
    document.getElementById('sp-tab-parents')?.classList.toggle('active', activeSpTab === 'parents');
    document.getElementById('sp-students-panel')?.classList.toggle('hidden', activeSpTab !== 'students');
    document.getElementById('sp-parents-panel')?.classList.toggle('hidden', activeSpTab !== 'parents');
    renderStudentsParents();
}

function toggleSpSearch(type) {
    const inputId = type === 'parents' ? 'sp-parents-search' : 'sp-students-search';
    const input = document.getElementById(inputId);
    if (!input) return;
    const isHidden = input.classList.toggle('hidden');
    if (!isHidden) {
        input.focus();
    } else {
        input.value = '';
        if (type === 'parents') renderParentsList();
        else renderStudentsList();
    }
}

function toggleSpAddForm(type, forceState) {
    if (!canManageStudentsAndParents()) return;
    const formId = type === 'parents' ? 'sp-add-parent-form' : 'sp-add-student-form';
    const form = document.getElementById(formId);
    if (!form) return;
    const nextHidden = typeof forceState === 'boolean' ? !forceState : !form.classList.contains('hidden');
    form.classList.toggle('hidden', nextHidden);
    if (!nextHidden && type === 'students') {
        buildStudentClassPicker(document.getElementById('new-student-class')?.value || '');
    }
    if (!nextHidden && type === 'parents') {
        renderParentStudentSuggestions();
    }
}

function onParentStudentQueryInput() {
    const hiddenId = document.getElementById('new-parent-student-id');
    if (hiddenId) hiddenId.value = '';
    const hint = document.getElementById('parent-linked-student-hint');
    if (hint) hint.classList.add('hidden');
    renderParentStudentSuggestions();
}

function renderParentStudentSuggestions() {
    const dropdown = document.getElementById('parent-student-dropdown');
    const queryInput = document.getElementById('new-parent-student-query');
    if (!dropdown || !queryInput) return;

    const q = queryInput.value.trim().toLowerCase();
    if (!q) {
        dropdown.classList.add('hidden');
        return;
    }

    const matches = (studentsList || []).filter(s => {
        const ln = String(s.last_name || '').toLowerCase();
        const fn = String(s.first_name || '').toLowerCase();
        const full = `${ln} ${fn}`.trim();
        const rev = `${fn} ${ln}`.trim();
        return ln.startsWith(q) || fn.startsWith(q) || full.includes(q) || rev.includes(q);
    }).slice(0, 12);

   if (matches.length === 0) {
        dropdown.innerHTML = '<div class="saved-dropdown-item"><span class="saved-sub">Ученики не найдены</span></div>';
        dropdown.classList.remove('hidden');
        return;
    }

    dropdown.innerHTML = matches.map(s => `
        <div class="saved-dropdown-item" onclick="selectParentStudent('${escapeHtml(String(s.id))}')">
            <span>${escapeHtml(`${s.last_name || ''} ${s.first_name || ''}`.trim())}</span>
            <span class="saved-sub">Класс: ${escapeHtml(s.class_name || '—')}</span>
        </div>
    `).join('');
    dropdown.classList.remove('hidden');
}

 

function selectParentStudent(studentId) {
    const student = (studentsList || []).find(s => String(s.id) === String(studentId));
    if (!student) return;

const hiddenId = document.getElementById('new-parent-student-id');
    const queryInput = document.getElementById('new-parent-student-query');
    const dropdown = document.getElementById('parent-student-dropdown');
    const hint = document.getElementById('parent-linked-student-hint');

    if (hiddenId) hiddenId.value = student.id;
    if (queryInput) queryInput.value = `${student.last_name || ''} ${student.first_name || ''}`.trim();    if (dropdown) dropdown.classList.add('hidden');
    if (hint) {
        hint.textContent = `Будет привязан к ученику: ${student.last_name || ''} ${student.first_name || ''} (${student.class_name || '—'})`;
        hint.classList.remove('hidden');
    }
}

async function addStudentItem() {
    if (!canManageStudentsAndParents()) return;
    const lastName = document.getElementById('new-student-lastname')?.value.trim() || '';
    const firstName = document.getElementById('new-student-firstname')?.value.trim() || '';
    const className = document.getElementById('new-student-class')?.value.trim() || '';

    if (!lastName || !firstName || !className) {
        showToast('Заполните фамилию, имя и класс учащегося', 'error');
        return;
    }

    studentsList.unshift({
        id: 'stu-' + Date.now(),
        last_name: lastName,
        first_name: firstName,
        class_name: className,
        parent_ids: []
    });

    await saveAppState();
    ['new-student-lastname', 'new-student-firstname', 'new-student-class'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const classBtn = document.getElementById('new-student-class-btn');
    if (classBtn) classBtn.textContent = 'Выберите класс (1А–11М)';
    document.getElementById('student-class-picker')?.classList.add('hidden');
    toggleSpAddForm('students', false);
    renderStudentsList();
    showToast('Учащийся добавлен', 'success');
}

async function deleteStudentItem(studentId) {
    if (!canManageStudentsAndParents()) return;
    const idx = studentsList.findIndex(s => String(s.id) === String(studentId));
    if (idx === -1) return;
    const removed = studentsList[idx];
    studentsList.splice(idx, 1);
    parentsList = (parentsList || []).map(p => (
        String(p.student_id) === String(removed.id) ? { ...p, student_id: null } : p
    ));
    await saveAppState();
    renderStudentsList();
    renderParentsList();
    showToast('Учащийся удалён', 'success');
}

async function addParentItem() {
    if (!canManageStudentsAndParents()) return;
    const lastName = document.getElementById('new-parent-lastname')?.value.trim() || '';
    const firstName = document.getElementById('new-parent-firstname')?.value.trim() || '';
    const phone = document.getElementById('new-parent-phone')?.value.trim() || '';
    const linkedStudentId = document.getElementById('new-parent-student-id')?.value.trim() || '';

    if (!lastName || !firstName) {
        showToast('Заполните фамилию и имя родителя', 'error');
        return;
    }

    const student = (studentsList || []).find(s => String(s.id) === String(linkedStudentId));
    const parentId = 'par-' + Date.now();

    parentsList.unshift({
        id: parentId,
        last_name: lastName,
        first_name: firstName,
        phone,
        class_name: student ? (student.class_name || '') : '',
        student_id: student ? student.id : null
    });

    if (student) {
        const currentParents = Array.isArray(student.parent_ids) ? student.parent_ids : [];
        if (!currentParents.includes(parentId)) {
            student.parent_ids = [...currentParents, parentId];
        }
    }

    await saveAppState();
    ['new-parent-lastname', 'new-parent-firstname', 'new-parent-phone', 'new-parent-student-query', 'new-parent-student-id'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    document.getElementById('parent-student-dropdown')?.classList.add('hidden');
    const hint = document.getElementById('parent-linked-student-hint');
    if (hint) {
        hint.textContent = '';
        hint.classList.add('hidden');
    }
    toggleSpAddForm('parents', false);
    renderParentsList();
    renderStudentsList();
    showToast(student ? 'Родитель добавлен и привязан к ученику' : 'Родитель добавлен', 'success');
}

async function deleteParentItem(parentId) {
    if (!canManageStudentsAndParents()) return;
    const idx = parentsList.findIndex(p => String(p.id) === String(parentId));
    if (idx === -1) return;
    const removed = parentsList[idx];
    parentsList.splice(idx, 1);
    studentsList = (studentsList || []).map(s => ({
        ...s,
        parent_ids: Array.isArray(s.parent_ids) ? s.parent_ids.filter(id => String(id) !== String(removed.id)) : []
    }));
    await saveAppState();
    renderParentsList();
    renderStudentsList();
    showToast('Родитель удалён', 'success');
}

function openStudentFromParent(studentId) {
    if (!studentId) {
        showToast('Этот родитель ещё не привязан к ученику', 'error');
        return;
    }
    const exists = (studentsList || []).some(s => String(s.id) === String(studentId));
    if (!exists) {
        showToast('Привязанный ученик не найден', 'error');
        return;
    }
    highlightedStudentId = String(studentId);
    switchSpTab('students');
    const card = document.querySelector(`[data-student-id="${CSS.escape(String(studentId))}"]`);
    if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

function renderStudentsList() {
    const list = document.getElementById('sp-students-list');
    if (!list) return;
    const q = (document.getElementById('sp-students-search')?.value || '').trim().toLowerCase();

    const filtered = (studentsList || []).filter(s => {
        const hay = `${s.last_name || ''} ${s.first_name || ''} ${s.class_name || ''}`.toLowerCase();
        return !q || hay.includes(q);
    });

    if (filtered.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:16px;">Список учащихся пуст</p>';
        return;
    }

   const canEdit = canManageStudentsAndParents();
    list.innerHTML = filtered.map(s => {
        const isHighlighted = highlightedStudentId && String(s.id) === String(highlightedStudentId);
        const editBtn = canEdit
            ? `<button type="button" class="back-btn" onclick="event.stopPropagation(); startEditStudent('${escapeHtml(String(s.id))}', false)" title="Редактировать">✏️</button>`
            : '';
        return `
        <div class="contact-item ${isHighlighted ? 'highlighted-student' : ''}" data-student-id="${escapeHtml(String(s.id))}">
            <div class="contact-avatar">${escapeHtml((s.last_name || s.first_name || '?').charAt(0).toUpperCase())}</div>
            <div class="contact-info">
                <h4>${escapeHtml(`${s.last_name || ''} ${s.first_name || ''}`.trim())}</h4>
                <p>Класс: ${escapeHtml(s.class_name || '—')}</p>
            </div>
            <div class="staff-card-actions">
                ${editBtn}
                <button type="button" class="delete-btn" onclick="event.stopPropagation(); deleteStudentItem('${escapeHtml(String(s.id))}')">✕</button>
            </div>
        </div>
    `;
    }).join('');
}

function renderParentsList() {
    const list = document.getElementById('sp-parents-list');
    if (!list) return;
    const q = (document.getElementById('sp-parents-search')?.value || '').trim().toLowerCase();

    const filtered = (parentsList || []).filter(p => {
        const student = (studentsList || []).find(s => String(s.id) === String(p.student_id));
        const studentLabel = student ? `${student.last_name || ''} ${student.first_name || ''}` : '';
        const hay = `${p.last_name || ''} ${p.first_name || ''} ${p.phone || ''} ${p.class_name || ''} ${studentLabel}`.toLowerCase();
        return !q || hay.includes(q);
    });

    if (filtered.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:16px;">Список родителей пуст</p>';
        return;
    }

    const canEdit = canManageStudentsAndParents();
    list.innerHTML = filtered.map(p => {
        const student = (studentsList || []).find(s => String(s.id) === String(p.student_id));
        const studentText = student
            ? ` • Ученик: ${escapeHtml(`${student.last_name || ''} ${student.first_name || ''}`.trim())}`
            : '';
        const editBtn = canEdit
            ? `<button type="button" class="back-btn" onclick="event.stopPropagation(); startEditParent('${escapeHtml(String(p.id))}', false)" title="Редактировать">✏️</button>`
            : '';
        return `
        <div class="contact-item clickable-card" onclick="openStudentFromParent('${escapeHtml(String(p.student_id || ''))}')">
            <div class="contact-avatar">${escapeHtml((p.last_name || p.first_name || '?').charAt(0).toUpperCase())}</div>
            <div class="contact-info">
                <h4>${escapeHtml(`${p.last_name || ''} ${p.first_name || ''}`.trim())}</h4>
                <p>${p.class_name ? 'Класс: ' + escapeHtml(p.class_name) : ''}${p.phone ? ' • ' + escapeHtml(p.phone) : ''}${studentText}</p>
            </div>
            <div class="staff-card-actions">
                ${editBtn}
                <button type="button" class="delete-btn" onclick="event.stopPropagation(); deleteParentItem('${escapeHtml(String(p.id))}')">✕</button>
            </div>
        </div>
    `;
    }).join('');
}

function renderStudentsParents() {
    renderStudentsList();
    renderParentsList();
}

window.switchSpTab = switchSpTab;
window.toggleSpSearch = toggleSpSearch;
window.toggleSpAddForm = toggleSpAddForm;
window.addStudentItem = addStudentItem;
window.deleteStudentItem = deleteStudentItem;
window.addParentItem = addParentItem;
window.deleteParentItem = deleteParentItem;
window.renderStudentsParents = renderStudentsParents;
window.toggleStudentClassPicker = toggleStudentClassPicker;
window.selectStudentClass = selectStudentClass;
window.onParentStudentQueryInput = onParentStudentQueryInput;
window.renderParentStudentSuggestions = renderParentStudentSuggestions;
window.selectParentStudent = selectParentStudent;
window.openStudentFromParent = openStudentFromParent;

// ============ МОЙ КЛАСС (КЛАССНОЕ РУКОВОДСТВО УЧИТЕЛЯ) ============
let activeMyClassTab = 'students';
let selectedMyClassFilter = 'ALL';
let highlightedMyClassStudentId = null;

function getTeacherHomeroomClasses() {
    if (!Array.isArray(currentProfile?.homeroom_classes)) return [];
    return currentProfile.homeroom_classes
        .map(c => String(c || '').trim())
        .filter(Boolean)
        .slice(0, 2);
}

function normalizeClassKey(cls) {
    return String(cls || '').trim().toLowerCase();
}

function isStudentInTeacherClasses(student, classes) {
    const allowed = new Set((classes || []).map(normalizeClassKey));
    return allowed.has(normalizeClassKey(student?.class_name));
}

function getScopedClassStudents() {
    const homeroom = getTeacherHomeroomClasses();
    const base = (studentsList || []).filter(s => isStudentInTeacherClasses(s, homeroom));
    if (selectedMyClassFilter === 'ALL') return base;
    const target = normalizeClassKey(selectedMyClassFilter);
    return base.filter(s => normalizeClassKey(s.class_name) === target);
}

function getScopedClassParents() {
    const students = getScopedClassStudents();
    const studentIds = new Set(students.map(s => String(s.id)));
    const homeroom = getTeacherHomeroomClasses();
    const allowedClasses = new Set(
        (selectedMyClassFilter === 'ALL' ? homeroom : [selectedMyClassFilter]).map(normalizeClassKey)
    );

    return (parentsList || []).filter(p => (
        (p.student_id && studentIds.has(String(p.student_id))) ||
        allowedClasses.has(normalizeClassKey(p.class_name))
    ));
}

function renderMyClassFilterBar() {
    const bar = document.getElementById('my-class-filter-bar');
    const title = document.getElementById('my-class-title');
    const classes = getTeacherHomeroomClasses();

    if (title) {
        title.textContent = classes.length ? `👥 Мой класс (${classes.join(', ')})` : '👥 Мой класс';
    }
    if (!bar) return;

    if (classes.length <= 1) {
        selectedMyClassFilter = classes[0] || 'ALL';
        bar.classList.add('hidden');
        bar.innerHTML = '';
        return;
    }

    if (selectedMyClassFilter !== 'ALL' && !classes.some(c => normalizeClassKey(c) === normalizeClassKey(selectedMyClassFilter))) {
        selectedMyClassFilter = 'ALL';
    }

    bar.classList.remove('hidden');
    bar.innerHTML = [
        `<button type="button" class="day-tab ${selectedMyClassFilter === 'ALL' ? 'active' : ''}" onclick="setMyClassFilter('ALL')">Все (${classes.join(', ')})</button>`,
        ...classes.map(cls => `
            <button type="button" class="day-tab ${normalizeClassKey(selectedMyClassFilter) === normalizeClassKey(cls) ? 'active' : ''}" onclick="setMyClassFilter('${escapeHtml(cls)}')">${escapeHtml(cls)}</button>
        `)
    ].join('');
}

function setMyClassFilter(filter) {
    selectedMyClassFilter = filter;
    renderMyClassFilterBar();
    renderMyClassStudentsList();
    renderMyClassParentsList();
}

function switchMyClassTab(tab) {
    activeMyClassTab = tab === 'parents' ? 'parents' : 'students';
    document.getElementById('mc-tab-students')?.classList.toggle('active', activeMyClassTab === 'students');
    document.getElementById('mc-tab-parents')?.classList.toggle('active', activeMyClassTab === 'parents');
    document.getElementById('mc-students-panel')?.classList.toggle('hidden', activeMyClassTab !== 'students');
    document.getElementById('mc-parents-panel')?.classList.toggle('hidden', activeMyClassTab !== 'parents');
    renderMyClassStudentsList();
    renderMyClassParentsList();
}

function toggleMyClassSearch(type) {
    const inputId = type === 'parents' ? 'mc-parents-search' : 'mc-students-search';
    const input = document.getElementById(inputId);
    if (!input) return;
    const isHidden = input.classList.toggle('hidden');
    if (!isHidden) {
        input.focus();
    } else {
        input.value = '';
        if (type === 'parents') renderMyClassParentsList();
        else renderMyClassStudentsList();
    }
}

function openMyClassStudentFromParent(studentId) {
    if (!studentId) {
        showToast('Этот родитель не привязан к ученику', 'error');
        return;
    }
    const exists = getScopedClassStudents().some(s => String(s.id) === String(studentId));
    if (!exists) {
        showToast('Ученик не найден в вашем классе', 'error');
        return;
    }
    highlightedMyClassStudentId = String(studentId);
    switchMyClassTab('students');
    const card = document.querySelector(`#mc-students-list [data-student-id="${CSS.escape(String(studentId))}"]`);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderMyClassStudentsList() {
    const list = document.getElementById('mc-students-list');
    if (!list) return;
    const q = (document.getElementById('mc-students-search')?.value || '').trim().toLowerCase();

    const filtered = getScopedClassStudents().filter(s => {
        const hay = `${s.last_name || ''} ${s.first_name || ''} ${s.class_name || ''}`.toLowerCase();
        return !q || hay.includes(q);
    });

    if (filtered.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:16px;">В вашем классе пока нет учащихся</p>';
        return;
    }

    const canEditClass = currentRole === 'teacher' && getTeacherHomeroomClasses().length > 0;
    list.innerHTML = filtered.map(s => {
        const isHighlighted = highlightedMyClassStudentId && String(s.id) === String(highlightedMyClassStudentId);
        const editBtn = canEditClass
            ? `<button type="button" class="back-btn" onclick="event.stopPropagation(); startEditStudent('${escapeHtml(String(s.id))}', true)" title="Редактировать">✏️</button>`
            : '';
        return `
        <div class="contact-item ${isHighlighted ? 'highlighted-student' : ''}" data-student-id="${escapeHtml(String(s.id))}">
            <div class="contact-avatar">${escapeHtml((s.last_name || s.first_name || '?').charAt(0).toUpperCase())}</div>
            <div class="contact-info">
                <h4>${escapeHtml(`${s.last_name || ''} ${s.first_name || ''}`.trim())}</h4>
                <p>Класс: ${escapeHtml(s.class_name || '—')}</p>
            </div>
            ${editBtn ? `<div class="staff-card-actions">${editBtn}</div>` : ''}
        </div>
    `;
    }).join('');
}

function renderMyClassParentsList() {
    const list = document.getElementById('mc-parents-list');
    if (!list) return;
    const q = (document.getElementById('mc-parents-search')?.value || '').trim().toLowerCase();
    const scopedStudents = getScopedClassStudents();

    const filtered = getScopedClassParents().filter(p => {
        const student = scopedStudents.find(s => String(s.id) === String(p.student_id));
        const studentLabel = student ? `${student.last_name || ''} ${student.first_name || ''}` : '';
        const hay = `${p.last_name || ''} ${p.first_name || ''} ${p.phone || ''} ${p.class_name || ''} ${studentLabel}`.toLowerCase();
        return !q || hay.includes(q);
    });

    if (filtered.length === 0) {
        list.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:16px;">В вашем классе пока нет родителей</p>';
        return;
    }

    const canEditClass = currentRole === 'teacher' && getTeacherHomeroomClasses().length > 0;
    list.innerHTML = filtered.map(p => {
        const student = scopedStudents.find(s => String(s.id) === String(p.student_id));
        const studentText = student
            ? ` • Ученик: ${escapeHtml(`${student.last_name || ''} ${student.first_name || ''}`.trim())}`
            : '';
        const editBtn = canEditClass
            ? `<button type="button" class="back-btn" onclick="event.stopPropagation(); startEditParent('${escapeHtml(String(p.id))}', true)" title="Редактировать">✏️</button>`
            : '';
        return `
        <div class="contact-item clickable-card" onclick="openMyClassStudentFromParent('${escapeHtml(String(p.student_id || ''))}')">
            <div class="contact-avatar">${escapeHtml((p.last_name || p.first_name || '?').charAt(0).toUpperCase())}</div>
            <div class="contact-info">
                <h4>${escapeHtml(`${p.last_name || ''} ${p.first_name || ''}`.trim())}</h4>
                <p>${p.class_name ? 'Класс: ' + escapeHtml(p.class_name) : ''}${p.phone ? ' • ' + escapeHtml(p.phone) : ''}${studentText}</p>
            </div>
            ${editBtn ? `<div class="staff-card-actions">${editBtn}</div>` : ''}
        </div>
    `;
    }).join('');
}

function renderMyClassSection() {
    renderMyClassFilterBar();
    renderMyClassStudentsList();
    renderMyClassParentsList();
}

window.setMyClassFilter = setMyClassFilter;
window.switchMyClassTab = switchMyClassTab;
window.toggleMyClassSearch = toggleMyClassSearch;
window.openMyClassStudentFromParent = openMyClassStudentFromParent;
window.renderMyClassSection = renderMyClassSection;

let pendingDeleteAction = null;

function openConfirmDeleteModal(text, onConfirm) {
    pendingDeleteAction = onConfirm;
    const modal = document.getElementById('confirm-delete-modal');
    const textEl = document.getElementById('confirm-delete-text');
    if (textEl) textEl.textContent = text;
    if (modal) {
        modal.classList.remove('hidden');
        modal.setAttribute('aria-hidden', 'false');
    }
}

function closeConfirmDeleteModal() {
    pendingDeleteAction = null;
    const modal = document.getElementById('confirm-delete-modal');
    if (modal) {
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden', 'true');
    }
}

document.addEventListener('click', async (e) => {
    const btn = e.target.closest('#confirm-delete-yes');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();

    const fn = pendingDeleteAction;
    closeConfirmDeleteModal();
    if (typeof fn === 'function') {
        await fn();
    } else {
        showToast('Действие удаления не найдено', 'error');
    }
});

function confirmDeleteStaff(staffId) {
    const cleanId = String(staffId || '').trim();
    if (!cleanId) {
        showToast('Не найден ID сотрудника для удаления', 'error');
        return;
    }
    const person = staffProfiles.find(p => String(p.id) === cleanId);
    const label = person ? `${person.last_name || ''} ${person.first_name || ''}`.trim() : 'сотрудника';
    openConfirmDeleteModal(
        `Удалить ${label} из системы и с сервера? Это действие необратимо.`,
        async () => {
            const { data, error } = await supabaseClient
                .from('profiles')
                .delete()
                .eq('id', cleanId)
                .select('id');

            if (error) {
                console.error('deleteStaffProfile:', error);
                showToast(`Ошибка удаления на сервере: ${error.message || error.code}`, 'error');
                return;
            }

            if (!Array.isArray(data) || data.length === 0) {
                console.warn('deleteStaffProfile: 0 rows deleted (возможно, RLS блокирует DELETE)', cleanId);
                showToast('Сервер не удалил запись (проверьте RLS-политику DELETE для profiles)', 'error');
                return;
            }

            cancelStaffEdit();
            await loadAndRenderStaff();
            showToast('Сотрудник полностью удалён', 'success');
        }
    );
}

function confirmDeleteStudent(studentId) {
    if (!studentId) return;
    const s = (studentsList || []).find(item => String(item.id) === String(studentId));
    const label = s ? `${s.last_name || ''} ${s.first_name || ''}`.trim() : 'учащегося';
    openConfirmDeleteModal(
        `Удалить учащегося ${label} с сервера и отвязать родителей?`,
        async () => {
            await deleteStudentItem(studentId);
            cancelEditStudent();
        }
    );
}

function confirmDeleteParent(parentId) {
    if (!parentId) return;
    const p = (parentsList || []).find(item => String(item.id) === String(parentId));
    const label = p ? `${p.last_name || ''} ${p.first_name || ''}`.trim() : 'родителя';
    openConfirmDeleteModal(
        `Удалить родителя ${label} с сервера?`,
        async () => {
            await deleteParentItem(parentId);
            cancelEditParent();
        }
    );
}

function startEditStudent(studentId, fromMyClass = false) {
    const s = (studentsList || []).find(item => String(item.id) === String(studentId));
    if (!s) return;
    if (fromMyClass) {
        document.getElementById('mc-add-student-form')?.classList.add('hidden');
        document.getElementById('mc-edit-student-id').value = s.id;
        document.getElementById('mc-edit-student-lastname').value = s.last_name || '';
        document.getElementById('mc-edit-student-firstname').value = s.first_name || '';
        const sel = document.getElementById('mc-edit-student-class');
        const classes = getTeacherHomeroomClasses();
        if (sel) {
            sel.innerHTML = classes.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
            sel.value = s.class_name || classes[0] || '';
        }
        document.getElementById('mc-edit-student-form')?.classList.remove('hidden');
        return;
    }
    document.getElementById('sp-add-student-form')?.classList.add('hidden');
    document.getElementById('edit-student-id').value = s.id;
    document.getElementById('edit-student-lastname').value = s.last_name || '';
    document.getElementById('edit-student-firstname').value = s.first_name || '';
    document.getElementById('edit-student-class').value = s.class_name || '';
    const btn = document.getElementById('edit-student-class-btn');
    if (btn) btn.textContent = s.class_name ? `Класс: ${s.class_name}` : 'Выберите класс (1А–11М)';
    document.getElementById('sp-edit-student-form')?.classList.remove('hidden');
}

function cancelEditStudent() {
    document.getElementById('sp-edit-student-form')?.classList.add('hidden');
    document.getElementById('mc-edit-student-form')?.classList.add('hidden');
}

async function saveEditStudent() {
    const isMyClass = activeSection === 'class';
    const id = document.getElementById(isMyClass ? 'mc-edit-student-id' : 'edit-student-id')?.value;
    const lastName = document.getElementById(isMyClass ? 'mc-edit-student-lastname' : 'edit-student-lastname')?.value.trim() || '';
    const firstName = document.getElementById(isMyClass ? 'mc-edit-student-firstname' : 'edit-student-firstname')?.value.trim() || '';
    const className = document.getElementById(isMyClass ? 'mc-edit-student-class' : 'edit-student-class')?.value.trim() || '';

    if (!id || !lastName || !firstName || !className) {
        showToast('Заполните фамилию, имя и класс', 'error');
        return;
    }

    const idx = studentsList.findIndex(s => String(s.id) === String(id));
    if (idx === -1) return;

    studentsList[idx] = { ...studentsList[idx], last_name: lastName, first_name: firstName, class_name: className };
    parentsList = (parentsList || []).map(p => (
        String(p.student_id) === String(id) ? { ...p, class_name: className } : p
    ));

    await saveAppState();
    cancelEditStudent();
    renderStudentsParents();
    if (activeSection === 'class') renderMyClassSection();
    showToast('Данные учащегося обновлены на сервере', 'success');
}

function startEditParent(parentId, fromMyClass = false) {
    const p = (parentsList || []).find(item => String(item.id) === String(parentId));
    if (!p) return;
    const student = (studentsList || []).find(s => String(s.id) === String(p.student_id));
    const prefix = fromMyClass ? 'mc-edit-parent-' : 'edit-parent-';
    document.getElementById(fromMyClass ? 'mc-add-parent-form' : 'sp-add-parent-form')?.classList.add('hidden');
    document.getElementById(prefix + 'id').value = p.id;
    document.getElementById(prefix + 'lastname').value = p.last_name || '';
    document.getElementById(prefix + 'firstname').value = p.first_name || '';
    document.getElementById(prefix + 'phone').value = p.phone || '';
    document.getElementById(prefix + 'student-id').value = p.student_id || '';
    document.getElementById(prefix + 'student-query').value = student ? `${student.last_name || ''} ${student.first_name || ''}`.trim() : '';
    document.getElementById(fromMyClass ? 'mc-edit-parent-form' : 'sp-edit-parent-form')?.classList.remove('hidden');
}

function cancelEditParent() {
    document.getElementById('sp-edit-parent-form')?.classList.add('hidden');
    document.getElementById('mc-edit-parent-form')?.classList.add('hidden');
}

async function saveEditParent() {
    const isMyClass = activeSection === 'class';
    const prefix = isMyClass ? 'mc-edit-parent-' : 'edit-parent-';
    const id = document.getElementById(prefix + 'id')?.value;
    const lastName = document.getElementById(prefix + 'lastname')?.value.trim() || '';
    const firstName = document.getElementById(prefix + 'firstname')?.value.trim() || '';
    const phone = document.getElementById(prefix + 'phone')?.value.trim() || '';
    const linkedStudentId = document.getElementById(prefix + 'student-id')?.value.trim() || '';

    if (!id || !lastName || !firstName) {
        showToast('Заполните фамилию и имя родителя', 'error');
        return;
    }

    const idx = parentsList.findIndex(p => String(p.id) === String(id));
    if (idx === -1) return;

    const student = (studentsList || []).find(s => String(s.id) === String(linkedStudentId));
    parentsList[idx] = {
        ...parentsList[idx],
        last_name: lastName,
        first_name: firstName,
        phone,
        student_id: student ? student.id : null,
        class_name: student ? (student.class_name || '') : (parentsList[idx].class_name || '')
    };

    studentsList = (studentsList || []).map(s => {
        const current = Array.isArray(s.parent_ids) ? s.parent_ids.filter(pid => String(pid) !== String(id)) : [];
        if (student && String(s.id) === String(student.id)) current.push(id);
        return { ...s, parent_ids: current };
    });

    await saveAppState();
    cancelEditParent();
    renderStudentsParents();
    if (activeSection === 'class') renderMyClassSection();
    showToast('Данные родителя обновлены на сервере', 'success');
}

function toggleMyClassAddForm(type, forceState) {
    const classes = getTeacherHomeroomClasses();
    if (currentRole !== 'teacher' || classes.length === 0) return;
    const formId = type === 'parents' ? 'mc-add-parent-form' : 'mc-add-student-form';
    const form = document.getElementById(formId);
    if (!form) return;
    const nextHidden = typeof forceState === 'boolean' ? !forceState : !form.classList.contains('hidden');
    form.classList.toggle('hidden', nextHidden);
    if (!nextHidden && type === 'students') {
        const sel = document.getElementById('mc-new-student-class');
        if (sel) {
            sel.innerHTML = classes.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        }
    }
}

async function addMyClassStudentItem() {
    const classes = getTeacherHomeroomClasses();
    const lastName = document.getElementById('mc-new-student-lastname')?.value.trim() || '';
    const firstName = document.getElementById('mc-new-student-firstname')?.value.trim() || '';
    const className = document.getElementById('mc-new-student-class')?.value.trim() || '';
    if (!lastName || !firstName || !classes.some(c => normalizeClassKey(c) === normalizeClassKey(className))) {
        showToast('Заполните данные в рамках вашего класса', 'error');
        return;
    }
    studentsList.unshift({
        id: 'stu-' + Date.now(),
        last_name: lastName,
        first_name: firstName,
        class_name: className,
        parent_ids: []
    });
    await saveAppState();
    toggleMyClassAddForm('students', false);
    renderMyClassSection();
    showToast('Учащийся добавлен в класс', 'success');
}

async function addMyClassParentItem() {
    const classes = getTeacherHomeroomClasses();
    const lastName = document.getElementById('mc-new-parent-lastname')?.value.trim() || '';
    const firstName = document.getElementById('mc-new-parent-firstname')?.value.trim() || '';
    const phone = document.getElementById('mc-new-parent-phone')?.value.trim() || '';
    const linkedStudentId = document.getElementById('mc-new-parent-student-id')?.value.trim() || '';
    if (!lastName || !firstName) {
        showToast('Заполните фамилию и имя родителя', 'error');
        return;
    }
    const student = getScopedClassStudents().find(s => String(s.id) === String(linkedStudentId));
    const parentId = 'par-' + Date.now();
    parentsList.unshift({
        id: parentId,
        last_name: lastName,
        first_name: firstName,
        phone,
        class_name: student ? student.class_name : (classes[0] || ''),
        student_id: student ? student.id : null
    });
    if (student) {
        const current = Array.isArray(student.parent_ids) ? student.parent_ids : [];
        if (!current.includes(parentId)) student.parent_ids = [...current, parentId];
    }
    await saveAppState();
    toggleMyClassAddForm('parents', false);
    renderMyClassSection();
    showToast('Родитель добавлен в класс', 'success');
}

window.openConfirmDeleteModal = openConfirmDeleteModal;
window.closeConfirmDeleteModal = closeConfirmDeleteModal;
window.confirmDeleteStaff = confirmDeleteStaff;
window.confirmDeleteStudent = confirmDeleteStudent;
window.confirmDeleteParent = confirmDeleteParent;
window.startEditStudent = startEditStudent;
window.cancelEditStudent = cancelEditStudent;
window.saveEditStudent = saveEditStudent;
window.startEditParent = startEditParent;
window.cancelEditParent = cancelEditParent;
window.saveEditParent = saveEditParent;
window.toggleMyClassAddForm = toggleMyClassAddForm;
window.addMyClassStudentItem = addMyClassStudentItem;
window.addMyClassParentItem = addMyClassParentItem;

// ============ ВАКАНТ, ПРЕДМЕТЫ, КЛАССЫ И ЧАСЫ (ДИРЕКТОР / ЗАВУЧ) ============
let vacanciesProfilesCache = [];
let activeVacanciesTab = null;

function canViewVacanciesWorkload() {
    return currentRole === 'director' || currentRole === 'deputy';
}

function isProfileVacant(profile) {
    const role = String(profile?.role || '').toLowerCase();
    const pos = String(profile?.position || '').toLowerCase();
    const isVacantRole = role === 'vacant' || pos.includes('вакант');
    const hours = Number(profile?.teaching_hours || 0);
    const hasItems = Array.isArray(profile?.workload_items) && profile.workload_items.length > 0;
    return isVacantRole || (role === 'teacher' && hours <= 0 && !hasItems);
}

async function loadAndRenderVacancies() {
    if (!canViewVacanciesWorkload()) return;
    activeVacanciesTab = null;
    document.getElementById('vacancies-detail-panel')?.classList.add('hidden');
    document.querySelectorAll('#vacancies-menu .menu-item').forEach(btn => btn.classList.remove('active'));
    try {
        const { data, error } = await supabaseClient
            .from('profiles')
            .select('*');
        if (error) {
            console.error('loadAndRenderVacancies:', error);
            showToast('Не удалось загрузить данные', 'error');
            return;
        }
        vacanciesProfilesCache = Array.isArray(data) ? data.filter(p => p.role !== 'director') : [];
    } catch (e) {
        console.error('loadAndRenderVacancies:', e);
        showToast('Ошибка загрузки раздела', 'error');
    }
}

function openVacanciesTab(tab) {
    if (!canViewVacanciesWorkload()) return;
    const panel = document.getElementById('vacancies-detail-panel');
    const titleEl = document.getElementById('vacancies-detail-title');
    const bodyEl = document.getElementById('vacancies-detail-body');
    if (!panel || !titleEl || !bodyEl) return;

    if (activeVacanciesTab === tab && !panel.classList.contains('hidden')) {
        activeVacanciesTab = null;
        panel.classList.add('hidden');
        document.querySelectorAll('#vacancies-menu .menu-item').forEach(btn => btn.classList.remove('active'));
        return;
    }

    activeVacanciesTab = tab;
    document.querySelectorAll('#vacancies-menu .menu-item').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.vacTab === tab);
    });

    if (tab === 'vacancies') {
        openVacanciesModal();
        return;
    }
    if (tab === 'subjects') {
        openSubjectsModal();
        return;
    }
    if (tab === 'classes') {
        openClassesModal();
        return;
    }
    if (tab === 'hours') {
        openHoursModal();
        return;
    }
}

function normalizeVacancyRecord(row, source = 'vacancies') {
    const subjectsArr = Array.isArray(row?.subjects)
        ? row.subjects
        : Array.isArray(row?.workload_items)
            ? row.workload_items.map(i => (typeof i === 'string' ? i : i?.subject)).filter(Boolean)
            : row?.subject
                ? [row.subject]
                : [];

    const classesArr = Array.isArray(row?.classes)
        ? row.classes
        : Array.isArray(row?.homeroom_classes)
            ? row.homeroom_classes
            : row?.class_name
                ? [row.class_name]
                : [];

    const hoursVal = Number(row?.hours ?? row?.teaching_hours ?? 0) || 0;
    const title = String(
        row?.title ||
        row?.position ||
        `${row?.last_name || ''} ${row?.first_name || ''}`.trim() ||
        'Вакансия'
    ).trim();

    return {
        id: row?.id ?? `${source}-${Math.random().toString(36).slice(2, 8)}`,
        title,
        subjects: subjectsArr,
        classes: classesArr,
        hours: hoursVal,
        status: row?.status || (source === 'profiles' ? 'open' : 'open')
    };
}

function computeComputedVacanciesFromPlan() {
    const assignedHoursBySubject = {};
    (vacanciesProfilesCache || []).forEach(p => {
        if (isProfileVacant(p)) return;
        const items = Array.isArray(p.workload_items) ? p.workload_items : [];
        items.forEach(item => {
            const key = String(item?.subject || '').trim().toLowerCase();
            if (!key) return;
            assignedHoursBySubject[key] = (assignedHoursBySubject[key] || 0) + (Number(item?.hours) || 0);
        });
    });

    const result = [];
    Object.entries(classSubjectHours || {}).forEach(([classId, subjMap]) => {
        if (!subjMap || typeof subjMap !== 'object') return;
        const cls = (schoolClasses || []).find(c => String(c.id) === String(classId));
        const classLabel = cls ? cls.name : classId;

        Object.entries(subjMap).forEach(([subjId, hrs]) => {
            const plannedHours = Number(hrs) || 0;
            if (plannedHours <= 0) return;

            const subj = (schoolSubjects || []).find(s => String(s.id) === String(subjId));
            const subjLabel = subj ? formatSubjectLabel(subj) : subjId;
            const lookupKeys = [
                String(subj?.name_ru || '').trim().toLowerCase(),
                String(subj?.name_tj || '').trim().toLowerCase()
            ].filter(Boolean);

            const covered = lookupKeys.some(k => (assignedHoursBySubject[k] || 0) >= plannedHours);
            if (!covered) {
                const subjStream = normalizeStreamCode(subj?.stream)
                    || (subj?.name_ru && subj?.name_tj ? 'mixed' : (subj?.name_ru ? 'ru' : (subj?.name_tj ? 'tj' : '')))
                    || normalizeStreamCode(cls?.stream);
                result.push({
                    id: `auto-${classId}-${subjId}`,
                    source: 'computed',
                    title: `Вакансия: ${subjLabel}`,
                    subjects: [subjLabel],
                    classes: [classLabel],
                    stream: subjStream,
                    hours: plannedHours,
                    status: 'open'
                });
            }
        });
    });
    return result;
}

async function loadVacanciesFromDb() {
    const combined = [];

    try {
        const { data, error } = await supabaseClient
            .from('vacancies')
            .select('*');

        if (!error && Array.isArray(data)) {
            data
                .filter(r => {
                    if (r?.is_open === false) return false;
                    const st = String(r?.status || 'open').toLowerCase();
                    return !['closed', 'filled', 'archived'].includes(st);
                })
                .forEach(r => combined.push({ ...normalizeVacancyRecord(r, 'vacancies'), source: 'db' }));
        }
    } catch (e) {
        // Таблицы vacancies может ещё не быть
    }

    (vacanciesProfilesCache || [])
        .filter(isProfileVacant)
        .forEach(p => combined.push({ ...normalizeVacancyRecord(p, 'profiles'), source: 'profiles' }));

    combined.push(...computeComputedVacanciesFromPlan());

    return combined;
}

function renderVacanciesModalList(items) {
    const listEl = document.getElementById('vacancies-modal-list');
    if (!listEl) return;

    if (!Array.isArray(items) || items.length === 0) {
        listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:14px;">Доступных вакансий пока нет</p>';
        return;
    }

    listEl.innerHTML = items.map(v => {
        const subjText = v.subjects.length ? `Предметы: ${v.subjects.join(', ')}` : 'Предметы: не указаны';
        const clsText = v.classes.length ? `Классы: ${v.classes.join(', ')}` : 'Классы: не указаны';
        const hrsText = v.hours > 0 ? `${v.hours} ч/нед` : 'Часы: не указаны';
        const badge = v.source === 'computed' ? 'Из плана часов' : 'Из базы/профилей';
        return `
            <div class="contact-item">
                <div class="contact-info">
                    <h4>${escapeHtml(v.title)}</h4>
                    <p>${escapeHtml(badge)} • ${escapeHtml(hrsText)}</p>
                    <p>${escapeHtml(subjText)}</p>
                    <p>${escapeHtml(clsText)}</p>
                </div>
            </div>
        `;
    }).join('');
}

async function openVacanciesModal() {
    if (!canViewVacanciesWorkload()) return;
    const modal = document.getElementById('vacancies-modal');
    const listEl = document.getElementById('vacancies-modal-list');
    if (!modal) return;

    if (listEl) {
        listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:14px;">Загрузка вакансий...</p>';
    }
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');

    const vacancies = await loadVacanciesFromDb();
    renderVacanciesModalList(vacancies);
}

function closeVacanciesModal() {
    const modal = document.getElementById('vacancies-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
}

function formatSubjectLabel(subj) {
    const ru = String(subj?.name_ru || '').trim();
    const tj = String(subj?.name_tj || '').trim();
    if (ru && tj && ru.toLowerCase() !== tj.toLowerCase()) return `${ru} / ${tj}`;
    return ru || tj || 'Предмет';
}

function closeWorkloadEditorModal(kind) {
    const map = {
        subjects: 'subjects-modal',
        classes: 'classes-modal',
        hours: 'hours-modal'
    };
    const modal = document.getElementById(map[kind]);
    if (!modal) return;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
}

function resetSubjectForm() {
    document.getElementById('edit-subject-id').value = '';
    document.getElementById('subject-name-ru').value = '';
    document.getElementById('subject-name-tj').value = '';
}

function openSubjectsModal() {
    if (!canViewVacanciesWorkload()) return;
    resetSubjectForm();
    renderSubjectsModalList();
    const modal = document.getElementById('subjects-modal');
    modal?.classList.remove('hidden');
    modal?.setAttribute('aria-hidden', 'false');
}

function startEditSubject(id) {
    const item = (schoolSubjects || []).find(s => String(s.id) === String(id));
    if (!item) return;
    document.getElementById('edit-subject-id').value = item.id;
    document.getElementById('subject-name-ru').value = item.name_ru || '';
    document.getElementById('subject-name-tj').value = item.name_tj || '';
}

async function saveSubjectItem() {
    if (!canViewVacanciesWorkload()) return;
    const id = document.getElementById('edit-subject-id').value.trim();
    const nameRu = document.getElementById('subject-name-ru').value.trim();
    const nameTj = document.getElementById('subject-name-tj').value.trim();

    if (!nameRu && !nameTj) {
        showToast('Введите название на русском или таджикском', 'error');
        return;
    }

    const stream = nameRu && nameTj ? 'mixed' : (nameRu ? 'ru' : 'tj');
    const normalizedRu = stream === 'tj' ? '' : nameRu;
    const normalizedTj = stream === 'ru' ? '' : nameTj;

    if (id) {
        schoolSubjects = schoolSubjects.map(s => String(s.id) === id
            ? { ...s, name_ru: normalizedRu, name_tj: normalizedTj, stream }
            : s
        );
    } else {
        schoolSubjects.unshift({
            id: 'subj-' + Date.now(),
            name_ru: normalizedRu,
            name_tj: normalizedTj,
            stream
        });
    }

    await saveAppState();
    resetSubjectForm();
    renderSubjectsModalList();
    showToast('Предмет сохранён', 'success');
}

async function deleteSubjectItem(id) {
    if (!canViewVacanciesWorkload()) return;
    schoolSubjects = schoolSubjects.filter(s => String(s.id) !== String(id));
    Object.keys(classSubjectHours || {}).forEach(clsId => {
        if (classSubjectHours[clsId] && classSubjectHours[clsId][id] !== undefined) {
            delete classSubjectHours[clsId][id];
        }
    });
    await saveAppState();
    renderSubjectsModalList();
    showToast('Предмет удалён', 'success');
}

function renderSubjectsModalList() {
    const listEl = document.getElementById('subjects-modal-list');
    if (!listEl) return;
    if (!schoolSubjects.length) {
        listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:12px;">Предметов пока нет</p>';
        return;
    }
   listEl.innerHTML = schoolSubjects.map(s => {
        const hasRu = Boolean(String(s.name_ru || '').trim());
        const hasTj = Boolean(String(s.name_tj || '').trim());
        const stream = normalizeStreamCode(s.stream) || (hasRu && hasTj ? 'mixed' : (hasRu ? 'ru' : 'tj'));

        const title = hasRu
            ? s.name_ru
            : (hasTj ? s.name_tj : '—');

        let streamLine = '<p>Поток не задан</p>';
        if (stream === 'ru') {
            streamLine = '<p>RU: русский поток</p>';
        } else if (stream === 'tj') {
            streamLine = '<p>TJ: таджикский поток</p>';
        } else if (stream === 'mixed') {
            streamLine = '<p>RU: русский поток • TJ: таджикский поток</p>';
        }

       return `
        <div class="contact-item">
            <div class="contact-info">
                <h4>${escapeHtml(title)}</h4>
                ${streamLine}
            </div>
            <div class="staff-card-actions">
                <button type="button" class="back-btn" onclick="startEditSubject('${escapeHtml(String(s.id))}')">✏️</button>
                <button type="button" class="delete-btn" style="position:static;" onclick="deleteSubjectItem('${escapeHtml(String(s.id))}')">✕</button>
            </div>
        </div>
        `;
    }).join('');
}

function resetClassForm() {
    document.getElementById('edit-class-id').value = '';
    document.getElementById('class-name-input').value = '';
    document.getElementById('class-stream-select').value = 'ru';
    document.getElementById('class-groups-input').value = '';
}

function openClassesModal() {
    if (!canViewVacanciesWorkload()) return;
    resetClassForm();
    renderClassesModalList();
    const modal = document.getElementById('classes-modal');
    modal?.classList.remove('hidden');
    modal?.setAttribute('aria-hidden', 'false');
}

function startEditClass(id) {
    const item = (schoolClasses || []).find(c => String(c.id) === String(id));
    if (!item) return;
    document.getElementById('edit-class-id').value = item.id;
    document.getElementById('class-name-input').value = item.name || '';
    document.getElementById('class-stream-select').value = item.stream || 'ru';
    document.getElementById('class-groups-input').value = Array.isArray(item.groups) ? item.groups.join(', ') : '';
}

async function saveClassItem() {
    if (!canViewVacanciesWorkload()) return;
    const id = document.getElementById('edit-class-id').value.trim();
    const name = document.getElementById('class-name-input').value.trim();
    const stream = document.getElementById('class-stream-select').value || 'ru';
    const groups = String(document.getElementById('class-groups-input').value || '')
        .split(',')
        .map(g => g.trim())
        .filter(Boolean);

    if (!name) {
        showToast('Введите название класса', 'error');
        return;
    }

    if (id) {
        schoolClasses = schoolClasses.map(c => String(c.id) === id
            ? { ...c, name, stream, groups }
            : c
        );
    } else {
        schoolClasses.unshift({
            id: 'cls-' + Date.now(),
            name,
            stream,
            groups
        });
    }

    await saveAppState();
    resetClassForm();
    renderClassesModalList();
    showToast('Класс сохранён', 'success');
}

async function deleteClassItem(id) {
    if (!canViewVacanciesWorkload()) return;
    schoolClasses = schoolClasses.filter(c => String(c.id) !== String(id));
    if (classSubjectHours && classSubjectHours[id]) {
        delete classSubjectHours[id];
    }
    await saveAppState();
    renderClassesModalList();
    showToast('Класс удалён', 'success');
}

function renderClassesModalList() {
    const listEl = document.getElementById('classes-modal-list');
    if (!listEl) return;
    if (!schoolClasses.length) {
        listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:12px;">Классов пока нет</p>';
        return;
    }
    const streamLabels = { ru: 'Русский поток', tj: 'Таджикский поток', mixed: 'Смешанный' };
    listEl.innerHTML = schoolClasses.map(c => {
        const groupsText = Array.isArray(c.groups) && c.groups.length
            ? `Группы: ${c.groups.join(', ')}`
            : 'Группы не указаны';
        return `
            <div class="contact-item">
                <div class="contact-info">
                    <h4>${escapeHtml(c.name)} • ${escapeHtml(streamLabels[c.stream] || c.stream)}</h4>
                    <p>${escapeHtml(groupsText)}</p>
                </div>
                <div class="staff-card-actions">
                    <button type="button" class="back-btn" onclick="startEditClass('${escapeHtml(String(c.id))}')">✏️</button>
                    <button type="button" class="delete-btn" style="position:static;" onclick="deleteClassItem('${escapeHtml(String(c.id))}')">✕</button>
                </div>
            </div>
        `;
    }).join('');
}

function openHoursModal() {
    if (!canViewVacanciesWorkload()) return;
    const classSel = document.getElementById('hours-class-select');
    const subjSel = document.getElementById('hours-subject-select');
    if (!classSel || !subjSel) return;

    if (!schoolClasses.length) {
        classSel.innerHTML = '<option value="">Сначала добавьте класс</option>';
    } else {
        const streamLabels = { ru: 'RU', tj: 'TJ', mixed: 'RU/TJ' };
        classSel.innerHTML = schoolClasses.map(c =>
            `<option value="${escapeHtml(String(c.id))}">${escapeHtml(`${c.name} (${streamLabels[c.stream] || c.stream})`)}</option>`
        ).join('');
    }

    syncHoursSubjectsForSelectedClass();

    document.getElementById('hours-value-input').value = '';
    renderHoursForSelectedClass();

    const modal = document.getElementById('hours-modal');
    modal?.classList.remove('hidden');
    modal?.setAttribute('aria-hidden', 'false');
}

async function upsertClassSubjectHours() {
    if (!canViewVacanciesWorkload()) return;
    const classId = document.getElementById('hours-class-select')?.value || '';
    const subjectId = document.getElementById('hours-subject-select')?.value || '';
    const hours = parseFloat(document.getElementById('hours-value-input')?.value || '');

    if (!classId || !subjectId) {
        showToast('Выберите класс и предмет', 'error');
        return;
    }
    if (Number.isNaN(hours) || hours < 0) {
        showToast('Укажите корректное количество часов', 'error');
        return;
    }

    const baseClass = (schoolClasses || []).find(c => String(c.id) === String(classId));
    const targetStream = normalizeStreamCode(baseClass?.stream);
    const sameStreamClassIds = targetStream
        ? (schoolClasses || [])
            .filter(c => normalizeClassKey(c.name) === normalizeClassKey(baseClass?.name) || normalizeStreamCode(c.stream) === targetStream)
            .map(c => String(c.id))
        : [String(classId)];

    const idsToUpdate = Array.from(new Set([String(classId), ...sameStreamClassIds]));
    idsToUpdate.forEach(id => {
        if (!classSubjectHours[id]) classSubjectHours[id] = {};
        classSubjectHours[id][subjectId] = hours;
    });

    await saveAppState();
    document.getElementById('hours-value-input').value = '';
    renderHoursForSelectedClass();
    showToast('Часы обновлены для всех групп потока', 'success');
}

function syncHoursSubjectsForSelectedClass() {
    const classSel = document.getElementById('hours-class-select');
    const subjSel = document.getElementById('hours-subject-select');
    if (!classSel || !subjSel) return;

    const selectedClassObj = (schoolClasses || []).find(c => String(c.id) === String(classSel.value));
    const classStream = normalizeStreamCode(selectedClassObj?.stream);

    const subjectsForClass = (schoolSubjects || []).filter(s => {
        if (!classStream || classStream === 'mixed') return true;
        const hasRu = Boolean(String(s?.name_ru || '').trim());
        const hasTj = Boolean(String(s?.name_tj || '').trim());
        const subjStream = normalizeStreamCode(s?.stream)
            || (hasRu && hasTj ? 'mixed' : (hasRu ? 'ru' : (hasTj ? 'tj' : '')));
        return !subjStream || subjStream === classStream || subjStream === 'mixed';
    });

    const pool = subjectsForClass.length ? subjectsForClass : (schoolSubjects || []);
    if (!pool.length) {
        subjSel.innerHTML = '<option value="">Сначала добавьте предмет</option>';
    } else {
        subjSel.innerHTML = pool.map(s =>
            `<option value="${escapeHtml(String(s.id))}">${escapeHtml(formatSubjectLabel(s))}</option>`
        ).join('');
    }
}

function renderHoursForSelectedClass() {
    syncHoursSubjectsForSelectedClass();
    const classId = document.getElementById('hours-class-select')?.value || '';
    const listEl = document.getElementById('hours-modal-list');
    if (!listEl) return;

    if (!classId) {
        listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:12px;">Добавьте класс в разделе «Классы»</p>';
        return;
    }

    const mapForClass = classSubjectHours[classId] || {};
    const entries = Object.entries(mapForClass);
    if (!entries.length) {
        listEl.innerHTML = '<p style="text-align:center;color:#7F8C8D;padding:12px;">Для этого класса часы ещё не заданы</p>';
        return;
    }

    listEl.innerHTML = entries.map(([subjId, hrs]) => {
        const subj = schoolSubjects.find(s => String(s.id) === String(subjId));
        const label = subj ? formatSubjectLabel(subj) : subjId;
        return `
            <div class="contact-item">
                <div class="contact-info">
                    <h4>${escapeHtml(label)}</h4>
                    <p>${escapeHtml(String(hrs))} ч/нед</p>
                </div>
                <button type="button" class="back-btn" onclick="prefillHoursEditor('${escapeHtml(String(subjId))}', ${Number(hrs)})">✏️</button>
            </div>
        `;
    }).join('');
}

function prefillHoursEditor(subjectId, hours) {
    const subjSel = document.getElementById('hours-subject-select');
    const hrsInput = document.getElementById('hours-value-input');
    if (subjSel) subjSel.value = subjectId;
    if (hrsInput) hrsInput.value = hours;
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeVacanciesModal();
        closeWorkloadEditorModal('subjects');
        closeWorkloadEditorModal('classes');
        closeWorkloadEditorModal('hours');
    }
});

window.closeWorkloadEditorModal = closeWorkloadEditorModal;
window.openSubjectsModal = openSubjectsModal;
window.resetSubjectForm = resetSubjectForm;
window.startEditSubject = startEditSubject;
window.saveSubjectItem = saveSubjectItem;
window.deleteSubjectItem = deleteSubjectItem;
window.openClassesModal = openClassesModal;
window.resetClassForm = resetClassForm;
window.startEditClass = startEditClass;
window.saveClassItem = saveClassItem;
window.deleteClassItem = deleteClassItem;
window.openHoursModal = openHoursModal;
window.upsertClassSubjectHours = upsertClassSubjectHours;
window.renderHoursForSelectedClass = renderHoursForSelectedClass;
window.prefillHoursEditor = prefillHoursEditor;

window.loadAndRenderVacancies = loadAndRenderVacancies;
window.openVacanciesTab = openVacanciesTab;
window.openVacanciesModal = openVacanciesModal;
window.closeVacanciesModal = closeVacanciesModal;
window.handleNewStaffPositionChange = handleNewStaffPositionChange;
window.handleEditStaffPositionChange = handleEditStaffPositionChange;
window.openWorkloadModal = openWorkloadModal;
window.closeWorkloadModal = closeWorkloadModal;
window.addWorkloadRow = addWorkloadRow;
window.addHomeroomRow = addHomeroomRow;
window.removeHomeroomRow = removeHomeroomRow;
window.recalcWorkloadTotal = recalcWorkloadTotal;
window.applyWorkloadModal = applyWorkloadModal;
window.removeSelectedWorkloadVacancy = removeSelectedWorkloadVacancy;
window.closeWorkloadPickerModal = closeWorkloadPickerModal;
window.openWorkloadVacanciesPicker = openWorkloadVacanciesPicker;
window.renderWorkloadPickerList = renderWorkloadPickerList;
window.applyVacancyToWorkloadModal = applyVacancyToWorkloadModal;
window.onWorkloadPickerFiltersChange = onWorkloadPickerFiltersChange;
window.toggleVacancySelectionByKey = toggleVacancySelectionByKey;
window.applySelectedVacanciesToWorkloadModal = applySelectedVacanciesToWorkloadModal;
window.selectClassLeadershipFromPicker = selectClassLeadershipFromPicker;