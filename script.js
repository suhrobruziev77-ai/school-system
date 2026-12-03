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
            persistSession: false, // Отключаем сохранение сессии в браузере
            autoRefreshToken: false,
            detectSessionInUrl: false
        }
    }
);


/* ========================================
   2. ОСНОВНЫЕ ЭЛЕМЕНТЫ
======================================== */

const welcomeScreen = document.getElementById('welcomeScreen');
const authScreen = document.getElementById('authScreen');
const mainMenuScreen = document.getElementById('mainMenuScreen');

const loginButton = document.getElementById('loginButton');
const backButton = document.getElementById('backButton');

const loginTab = document.getElementById('loginTab');
const registerTab = document.getElementById('registerTab');

const authForm = document.getElementById('authForm');
const authSubmit = document.getElementById('authSubmit');

const nameField = document.getElementById('nameField');
const surnameField = document.getElementById('surnameField');
const phoneField = document.getElementById('phoneField');
const roleField = document.getElementById('roleField');
const authRole = document.getElementById('authRole');
const directorOption = document.getElementById('directorOption');
const directorUnavailable = document.getElementById('directorUnavailable');
const loginOptions = document.getElementById('loginOptions');

const authName = document.getElementById('authName');
const authSurname = document.getElementById('authSurname');
const authPhone = document.getElementById('authPhone');
const authPassword = document.getElementById('authPassword');
const profileSuggestions = document.getElementById('profileSuggestions');

const customToast = document.getElementById('customToast');
const settingsButton = document.getElementById('settingsButton');

const journalScreen = document.getElementById('journalScreen');
const journalFab = document.getElementById('journalFab');
const backFromJournal = document.getElementById('backFromJournal');
const journalSubject = document.getElementById('journalSubject');
const journalBody = document.getElementById('journalBody');
const journalMonthTitle = document.getElementById('journalMonthTitle');
const journalHeadRow = document.getElementById('journalHeadRow');
const btnManageStudents = document.getElementById('btnManageStudents');
let authMode = 'login';
let currentProfile = null;

/* ========================================
   3. УВЕДОМЛЕНИЯ
======================================== */

function showToast(message) {
    customToast.textContent = message;
    customToast.classList.add('show');
    clearTimeout(window.authToastTimer);
    window.authToastTimer = setTimeout(() => {
        customToast.classList.remove('show');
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
    welcomeScreen.hidden = true;
    authScreen.hidden = true;
    journalScreen.hidden = true;
    mainMenuScreen.hidden = false;
    profileSuggestions.hidden = true;
    journalFab.style.display = 'flex'; // Показываем круглую кнопку журнала

    const user = profile || currentProfile;
    const nameDisplay = document.getElementById('userNameDisplay');
    if (nameDisplay) {
        if (user && user.last_name) {
            nameDisplay.textContent = `${user.last_name} ${user.first_name || ''}`;
        } else {
            nameDisplay.textContent = 'Гость';
        }
    }
}


/* ========================================
   6. ПЕРЕКЛЮЧЕНИЕ ВХОДА И РЕГИСТРАЦИИ
======================================== */

function setAuthMode(mode) {
    authMode = mode;
    const isRegister = mode === 'register';

    loginTab.classList.toggle('active', !isRegister);
    registerTab.classList.toggle('active', isRegister);

    nameField.hidden = false;
    surnameField.hidden = false;
    phoneField.hidden = !isRegister;
    roleField.hidden = !isRegister;
    loginOptions.hidden = isRegister;

    authRole.required = isRegister;

    if (!isRegister) {
        authRole.value = '';
        directorOption.disabled = false;
        directorUnavailable.hidden = true;
    }

    profileSuggestions.hidden = true;
    authName.required = true;
    authSurname.required = true;
    authPhone.required = isRegister;
    authPassword.minLength = 2;
    authPassword.autocomplete = isRegister ? 'new-password' : 'current-password';

    authSubmit.innerHTML = isRegister
        ? 'Создать аккаунт <span>→</span>'
        : 'Войти в систему <span>→</span>';

    authPassword.value = '';
    authPhone.value = '';
}


async function checkDirectorAvailability() {
    const { data, error } = await supabaseClient.rpc('director_slot_available');
    if (error) {
        console.error('Ошибка проверки директора:', error);
        showToast('Не удалось проверить доступность должности');
        return false;
    }
    directorOption.disabled = !data;
    directorUnavailable.hidden = data;
    if (!data && authRole.value === 'director') {
        authRole.value = '';
    }
    return data;
}

authRole.addEventListener('change', async () => {
    if (authRole.value === 'director') {
        const available = await checkDirectorAvailability();
        if (!available) {
            authRole.value = '';
            showToast('Должность директора уже занята');
        }
    }
});

loginTab.addEventListener('click', () => setAuthMode('login'));
registerTab.addEventListener('click', () => setAuthMode('register'));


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
   8. ПРОВЕРКА РЕГИСТРАЦИИ
======================================== */

function validateRegistration() {
    if (!authSurname.value.trim()) {
        showToast('Введите фамилию');
        authSurname.focus();
        return false;
    }
    if (!authName.value.trim()) {
        showToast('Введите имя');
        authName.focus();
        return false;
    }
    if (!authPhone.value.trim()) {
        showToast('Введите номер телефона');
        authPhone.focus();
        return false;
    }
    if (authPassword.value.length < 2) {
        showToast('Пароль должен содержать минимум 2 символа');
        authPassword.focus();
        return false;
    }
    return true;
}


/* ========================================
   9. РЕГИСТРАЦИЯ НА СЕРВЕРЕ
======================================== */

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

        if (message.includes('already registered') ||
            message.includes('duplicate') ||
            message.includes('unique')) {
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
    authForm.reset();
    showMainMenu(profile);
}


/* ========================================
   10. ВХОД ЧЕРЕЗ SUPABASE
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

    if (error) {
        console.error('Ошибка входа:', error);
        showToast('Неверное имя, фамилия или пароль');
        return;
    }

      const profile = await loadUserProfile(data.user.id);
    if (!profile) {
        await supabaseClient.auth.signOut();
        currentProfile = null;
        showToast('Не удалось загрузить профиль. Попробуй снова.');
        return;
    }

    showToast('Вход выполнен успешно');
    showMainMenu(profile);
}


/* ========================================
   11. ОТПРАВКА ФОРМЫ
======================================== */

authForm.addEventListener('submit', async event => {
    event.preventDefault();
    authSubmit.disabled = true;
    const originalText = authSubmit.innerHTML;
    authSubmit.textContent = 'Подождите...';

    try {
        if (authMode === 'register') {
            await registerUser();
        } else {
            await loginUser();
        }
    } catch (error) {
        console.error('Ошибка авторизации:', error);
        showToast('Не удалось связаться с сервером');
    } finally {
        authSubmit.disabled = false;
        authSubmit.innerHTML = originalText;
    }
});


/* ========================================
   12. ВОССТАНОВЛЕНИЕ СЕССИИ
======================================== */

async function restoreSession() {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) {
        console.error('Ошибка проверки сессии:', error);
        return;
    }

    const session = data.session;
    if (!session) {
        currentProfile = null;
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        return;
    }

       const profile = await loadUserProfile(session.user.id);
    if (!profile) {
        await supabaseClient.auth.signOut();
        currentProfile = null;
        welcomeScreen.hidden = false;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        return;
    }

    showMainMenu(profile);
}


/* ========================================
   13. НАСТРОЙКИ
======================================== */

settingsButton.addEventListener('click', () => {
    showToast('Раздел настроек скоро появится');
});


/* ========================================
   14. НАЧАЛЬНОЕ СОСТОЯНИЕ
======================================== */

welcomeScreen.hidden = false;
authScreen.hidden = true;
mainMenuScreen.hidden = true;
profileSuggestions.hidden = true;
/* ========================================
   ЖУРНАЛ (Синхронизация с БД и оценками)
======================================== */

const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
let currentDate = new Date();
let currentMonth = currentDate.getMonth();
let currentYear = currentDate.getFullYear();
let daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
let currentStudents = [];

async function loadJournal() {
    journalMonthTitle.textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
    daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    // 1. Загружаем учеников из базы (если база пуста, показываем тестовых)
    const { data, error } = await supabaseClient.from('students').select('*').order('last_name');
    if (error || !data || data.length === 0) {
        currentStudents = [
            { id: 's1', last_name: 'Иванов', first_name: 'Иван' },
            { id: 's2', last_name: 'Петров', first_name: 'Петр' }
        ];
    } else {
        currentStudents = data;
    }

    // 2. Генерируем шапку
    while (journalHeadRow.children.length > 1) journalHeadRow.removeChild(journalHeadRow.lastChild);
    for (let day = 1; day <= daysInMonth; day++) {
        const th = document.createElement('th');
        th.className = 'journal-day-header';
        th.textContent = day;
        journalHeadRow.appendChild(th);
    }
    // Добавляем последний столбец
    const thAbsent = document.createElement('th');
    thAbsent.style.padding = '12px 15px';
    thAbsent.style.borderBottom = '1px solid rgba(255,255,255,0.1)';
    thAbsent.textContent = 'Н (всего)';
    journalHeadRow.appendChild(thAbsent);

    // 3. Генерируем строки
    journalBody.innerHTML = '';
    const subject = journalSubject.value;

    currentStudents.forEach(student => {
        const tr = document.createElement('tr');
        
        // ФИО
        const nameTd = document.createElement('td');
        nameTd.innerHTML = `<strong>${student.last_name}</strong> ${student.first_name}`;
        nameTd.style.cssText = 'position:sticky; left:0; background:#101827; z-index:5; padding:12px 15px;';
        tr.appendChild(nameTd);

        let absentCount = 0;

        // Оценки
        for (let day = 1; day <= daysInMonth; day++) {
            const td = document.createElement('td');
            td.className = 'journal-cell';
            
            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const cellKey = `${subject}_${student.id}_${dateStr}`;
            
            const savedValue = localStorage.getItem(cellKey) || '';
            td.textContent = savedValue;
            if (savedValue) {
                td.setAttribute('data-val', savedValue);
                if (savedValue === 'Н') absentCount++;
            }

            // Клик - открытие меню
            td.addEventListener('click', (e) => {
                e.stopPropagation();
                openGradeMenu(td, cellKey, () => {
                    // Пересчитываем прогулы после изменения
                    let newCount = 0;
                    tr.querySelectorAll('.journal-cell').forEach(c => {
                        if (c.getAttribute('data-val') === 'Н') newCount++;
                    });
                    tr.querySelector('.absent-total').textContent = newCount;
                });
            });

            tr.appendChild(td);
        }

        // Столбец с прогулами
        const absentTd = document.createElement('td');
        absentTd.className = 'absent-total';
        absentTd.textContent = absentCount;
        absentTd.style.cssText = 'padding:12px 15px; font-weight:bold; color:#fca5a5; background:rgba(239,68,68,0.05);';
        tr.appendChild(absentTd);

        journalBody.appendChild(tr);
    });
}

// Меню оценок
function openGradeMenu(cell, key, onUpdate) {
    document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());

    const menu = document.createElement('div');
    menu.className = 'grade-dropdown';
    
    const grades = ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', 'Н'];
    const colors = { '10':'yellow', '9':'yellow', '8':'green', '7':'green', '6':'pink', '5':'pink', '4':'pink', '3':'red', '2':'red', '1':'red', 'Н':'absent' };

    grades.forEach(g => {
        const opt = document.createElement('div');
        opt.className = `grade-option grade-${colors[g]}`;
        opt.textContent = g;
        opt.addEventListener('click', (e) => {
            e.stopPropagation();
            if (g === 'Н') {
                cell.textContent = 'Н';
                cell.setAttribute('data-val', 'Н');
                localStorage.setItem(key, 'Н');
            } else {
                cell.textContent = g;
                cell.setAttribute('data-val', g);
                localStorage.setItem(key, g);
            }
            menu.remove();
            onUpdate();
        });
        menu.appendChild(opt);
    });

    // Удаление оценки
    const clearOpt = document.createElement('div');
    clearOpt.className = 'grade-option';
    clearOpt.style.color = '#94a3b8';
    clearOpt.style.fontSize = '12px';
    clearOpt.textContent = 'Очистить';
    clearOpt.addEventListener('click', (e) => {
        e.stopPropagation();
        cell.textContent = '';
        cell.removeAttribute('data-val');
        localStorage.removeItem(key);
        menu.remove();
        onUpdate();
    });
    menu.appendChild(clearOpt);

    document.body.appendChild(menu);
    const rect = cell.getBoundingClientRect();
    menu.style.top = `${rect.bottom + window.scrollY}px`;
    menu.style.left = `${rect.left + window.scrollX}px`;
}

// Закрытие меню
document.addEventListener('click', () => {
    document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());
});
/* ========================================
   УПРАВЛЕНИЕ УЧЕНИКАМИ
======================================== */

btnManageStudents.addEventListener('click', () => {
    const modal = document.createElement('div');
    modal.className = 'modal-students';
    modal.innerHTML = `
        <div class="modal-students-content">
            <h2 style="color:white; margin-bottom:15px; font-size:18px;">Ученики</h2>
            <div id="studentListModal" style="max-height:300px; overflow-y:auto; margin-bottom:15px;">
                ${currentStudents.map(s => `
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

    // Удаление
    modal.querySelectorAll('.btn-delete-student').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.id;
            if (id.startsWith('s')) return alert('Тестовых учеников удалять нельзя');
            
            await supabaseClient.from('students').delete().eq('id', id);
            modal.remove();
            loadJournal();
        });
    });

    // Добавление
    modal.querySelector('#btnAddStudent').addEventListener('click', async () => {
        const last_name = modal.querySelector('#newSurname').value.trim();
        const first_name = modal.querySelector('#newName').value.trim();
        if (!last_name || !first_name) return alert('Введите имя и фамилию');

        await supabaseClient.from('students').insert([{ last_name, first_name }]);
        modal.remove();
        loadJournal();
    });

    modal.querySelector('#btnCloseModal').addEventListener('click', () => modal.remove());
});
setAuthMode('login');

restoreSession();