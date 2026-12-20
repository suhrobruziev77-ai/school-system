// ============ SUPABASE ============
const SUPABASE_URL = 'https://jncrlvwoaddzjlfpkhob.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpuY3JsdndvYWRkempsZnBraG9iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTE3NDMsImV4cCI6MjExMTg4Nzc0M30.XLlQgahwjGTY3wzlBs1fLaG-HeofJXs0M_5TFlQOG90';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
    }
});

let currentUser = null;
let currentRole = null;

// ============ СОХРАНЁННЫЕ ПРОФИЛИ НА УСТРОЙСТВЕ ============
// ВАЖНО: здесь только логины/пароли для автозаполнения (не школьные данные!)
const SAVED_PROFILES_KEY = 'school_saved_profiles';
let pendingProfileToSave = null;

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
    const list = getSavedProfiles();
    const filtered = list.filter(p =>
        !(p.last_name.toLowerCase() === profile.last_name.toLowerCase() &&
          p.first_name.toLowerCase() === profile.first_name.toLowerCase())
    );
    filtered.unshift({
        last_name: profile.last_name,
        first_name: profile.first_name,
        password: profile.password,
        role: profile.role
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
            const p = data.payload;
            notes = p.notes || [];
            tasks = p.tasks || [];
            contacts = p.contacts || [];
            if (p.schedule) scheduleData = p.schedule;
        }
    } catch (e) {
        console.error('Ошибка loadAppState:', e);
    }
}

async function saveAppState() {
    try {
        const payload = {
            notes: notes,
            tasks: tasks,
            contacts: contacts,
            schedule: scheduleData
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
            showToast('Ошибка сохранения на сервер');
        }
    } catch (e) {
        console.error('Ошибка saveAppState:', e);
        showToast('Ошибка сохранения на сервер');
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
function showSection(section) {
    // Скрываем все экраны
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    
    // Показываем нужный
    const screen = document.getElementById(`${section}-screen`);
    if (screen) {
        screen.classList.add('active');
    }
    
    // Обновляем нижнюю навигацию
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    const navBtns = document.querySelectorAll('.nav-btn');
    const sectionMap = { 'schedule': 1, 'notes': 2, 'tasks': 3 };
    if (sectionMap[section] !== undefined) {
        navBtns[sectionMap[section]].classList.add('active');
    }
    
    // Загружаем данные для секции
    if (section === 'schedule') renderSchedule('monday');
    if (section === 'notes') renderNotes();
    if (section === 'tasks') renderTasks();
    if (section === 'contacts') renderContacts();
    
    // Прокрутка вверх
    document.querySelector('.main-content').scrollTop = 0;
}

function renderHomeRoleActions(role = currentRole) {
    const container = document.getElementById('role-actions');
    if (!container) return;

    const roleMenus = {
        director: [
            { icon: '👔', label: 'Панель директора', section: 'director' },
            { icon: '📊', label: 'Отчеты', section: 'reports' },
            { icon: '📄', label: 'Документы', section: 'documents' },
            { icon: '👥', label: 'Персонал', section: 'staff' }
        ],
        deputy: [
            { icon: '📋', label: 'Панель завуча', section: 'deputy' },
            { icon: '📚', label: 'Уроки', section: 'lessons' },
            { icon: '👨‍🏫', label: 'Учителя', section: 'teachers' },
            { icon: '📊', label: 'Отчеты', section: 'reports' }
        ],
        teacher: [
            { icon: '🎓', label: 'Панель учителя', section: 'teacher' },
            { icon: '📝', label: 'Оценки', section: 'grades' },
            { icon: '📚', label: 'Домашние задания', section: 'homework' },
            { icon: '👥', label: 'Мой класс', section: 'class' }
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
    if (['director', 'deputy', 'teacher'].includes(section)) {
        enterRolePanel(section);
        return;
    }
    showSection(section);
}

function showHome() {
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
        currentProfile = profile;
        currentRole = profile.role;

// Обновляем UI
        const roleNames = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель' };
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

       // Подготавливаем кнопки главной под должность и открываем нужную панель
        renderHomeRoleActions(profile.role);
        enterRolePanel(profile.role);
        showToast(`Добро пожаловать, ${profile.first_name}!`);

        // Спрашиваем про сохранение данных для входа
        const saved = getSavedProfiles();
        const alreadySaved = saved.some(p =>
            p.last_name.toLowerCase() === profile.last_name.toLowerCase() &&
            p.first_name.toLowerCase() === profile.first_name.toLowerCase()
        );
        if (!alreadySaved) {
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

function enterRolePanel(role) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));

    if (role === 'director') {
        document.getElementById('director-screen').classList.add('active');
    } else if (role === 'deputy') {
        document.getElementById('deputy-screen').classList.add('active');
    } else if (role === 'teacher') {
        document.getElementById('teacher-screen').classList.add('active');
    } else {
        showHome();
    }
}

function logout() {
    currentProfile = null;
    currentRole = null;
    pendingProfileToSave = null;

    // Скрываем шапку и нижнюю навигацию
    document.body.classList.add('on-login');
    document.querySelector('.bottom-nav').classList.remove('visible');

    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('login-screen').classList.add('active');

    ['login-lastname', 'login-firstname', 'login-password'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.setAttribute('readonly', 'readonly');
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

function showToast(message) {
    // Удаляем старые уведомления
    document.querySelectorAll('.toast').forEach(t => t.remove());
    
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.remove();
    }, 2000);
}

// ============ ИНИЦИАЛИЗАЦИЯ ============
document.addEventListener('DOMContentLoaded', () => {
    // Всегда стартуем с экрана входа
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('login-screen').classList.add('active');
    document.body.classList.add('on-login');    
    // Кнопка меню
    document.getElementById('menu-btn').addEventListener('click', () => {
        showToast('Меню в разработке');
    });
    
        // Кнопка профиля — выход
    document.getElementById('profile-btn').addEventListener('click', () => {
        if (currentProfile) {
            const roleNames = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель' };
            showToast(`${currentProfile.last_name} ${currentProfile.first_name} • ${roleNames[currentProfile.role]}`);
            setTimeout(() => {
                if (confirm('Выйти из аккаунта?')) logout();
            }, 1500);
        } else {
            showToast('Вы не вошли');
        }
    });
    
    // Проверка добавления форм
    document.getElementById('note-text').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.ctrlKey) saveNote();
    });
    
    // Привязка кнопки входа через addEventListener (надёжнее, чем onclick)
    document.getElementById('login-btn').addEventListener('click', handleLogin);

    // Кнопка-глазок для пароля
    document.getElementById('toggle-password').addEventListener('click', () => {
        const pw = document.getElementById('login-password');
        const btn = document.getElementById('toggle-password');
        if (pw.type === 'password') {
            pw.type = 'text';
            btn.classList.add('revealed');
        } else {
            pw.type = 'password';
            btn.classList.remove('revealed');
        }
    });

    // Модалка сохранения данных входа
    document.getElementById('save-login-yes').addEventListener('click', () => {
        if (pendingProfileToSave) {
            addSavedProfile(pendingProfileToSave);
        }
        pendingProfileToSave = null;
        document.getElementById('save-login-modal').classList.add('hidden');
        showToast('Данные для входа сохранены');
    });

    document.getElementById('save-login-no').addEventListener('click', () => {
        pendingProfileToSave = null;
        document.getElementById('save-login-modal').classList.add('hidden');
        showToast('Данные не сохранены');
    });

    // Дропдаун сохранённых профилей при вводе фамилии или имени
    const showDropdown = (query) => {
        const dd = document.getElementById('saved-profiles-dropdown');
        const q = query.trim().toLowerCase();
        if (!q) {
            dd.classList.add('hidden');
            return;
        }
        const list = getSavedProfiles().filter(p =>
            p.last_name.toLowerCase().startsWith(q) ||
            p.first_name.toLowerCase().startsWith(q)
        );
        if (list.length === 0) {
            dd.classList.add('hidden');
            return;
        }
        dd.innerHTML = list.map((p, i) => `
            <div class="saved-dropdown-item" data-index="${i}">
                ${p.last_name} ${p.first_name}
                <span class="saved-sub">${p.role || ''}</span>
            </div>
        `).join('');
        dd.classList.remove('hidden');

        // Клик по элементу — автозаполнение
        dd.querySelectorAll('.saved-dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const idx = parseInt(item.dataset.index, 10);
                const p = list[idx];
                document.getElementById('login-lastname').value = p.last_name;
                document.getElementById('login-firstname').value = p.first_name;
                document.getElementById('login-password').value = p.password;
                dd.classList.add('hidden');
            });
        });
    };

    document.getElementById('login-lastname').addEventListener('input', (e) => showDropdown(e.target.value));
    document.getElementById('login-firstname').addEventListener('input', (e) => showDropdown(e.target.value));

    // Скрываем дропдаун при клике вне
    document.addEventListener('click', (e) => {
        const dd = document.getElementById('saved-profiles-dropdown');
        const ln = document.getElementById('login-lastname');
        if (!dd.contains(e.target) && e.target !== ln) {
            dd.classList.add('hidden');
        }
    });
        // Просто очищаем поля при загрузке (без readonly, чтобы можно было вводить)
    ['login-lastname', 'login-firstname', 'login-password'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    // Дополнительно чистим через 100мс (Chrome может успеть вставить автозаполнение)
    setTimeout(() => {
        ['login-lastname', 'login-firstname', 'login-password'].forEach(id => {
            const el = document.getElementById(id);
            if (el && el.value) el.value = '';
        });
    }, 100);
    // Первый рендер
    renderNotes();
    renderTasks();
    renderContacts();
});

// Явно пробрасываем функции в window, чтобы onclick тоже работал
window.handleLogin = handleLogin;
window.logout = logout;
window.showSection = showSection;
window.showHome = showHome;