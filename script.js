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
const mainMenuScreen = document.getElementById('mainMenuScreen');
const journalScreen = document.getElementById('journalScreen');
const journalFab = document.getElementById('journalFab');
const backFromJournal = document.getElementById('backFromJournal');
const journalSubject = document.getElementById('journalSubject');
const journalBody = document.getElementById('journalBody');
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
   ЖУРНАЛ
======================================== */

journalFab.addEventListener('click', () => {
    mainMenuScreen.hidden = true;
    journalScreen.hidden = false;
    journalFab.style.display = 'none'; // Скрываем кнопку внутри журнала
    loadJournal();
});

backFromJournal.addEventListener('click', () => {
    journalScreen.hidden = true;
    mainMenuScreen.hidden = false;
    journalFab.style.display = 'flex';
});

journalSubject.addEventListener('change', loadJournal);

async function loadJournal() {
    journalBody.innerHTML = '<tr><td colspan="3" style="text-align:center; color:#94a3b8; padding: 30px;">Загрузка данных...</td></tr>';
    
    // Временно (пока нет интерфейса добавления учеников) берем тестовых из базы или создаем фейковых
    let { data: students, error } = await supabaseClient.from('students').select('*').order('last_name');

    if (error || !students || students.length === 0) {
        // Если база пуста, показываем тестовых учеников для демонстрации
        students = [
            { id: '1', last_name: 'Иванов', first_name: 'Иван' },
            { id: '2', last_name: 'Петров', first_name: 'Петр' },
            { id: '3', last_name: 'Сидоров', first_name: 'Сидор' },
            { id: '4', last_name: 'Рузиев', first_name: 'Сухроб' }
        ];
    }

    journalBody.innerHTML = '';

    students.forEach(student => {
        const tr = document.createElement('tr');
        
        // Генерируем случайные оценки и прогулы для демонстрации
        const gradesCount = Math.floor(Math.random() * 3) + 2;
        let gradesHtml = '';
        for (let i = 0; i < gradesCount; i++) {
            const g = Math.floor(Math.random() * 4) + 2; // 2, 3, 4, 5
            gradesHtml += `<span class="grade-badge grade-${g}">${g}</span>`;
        }

        const absences = Math.floor(Math.random() * 2); // 0 или 1
        const absencesHtml = absences > 0 ? `<span class="absent-badge">Н (${absences})</span>` : '—';

        tr.innerHTML = `
            <td><strong>${student.last_name}</strong> ${student.first_name}</td>
            <td>${gradesHtml}</td>
            <td>${absencesHtml}</td>
        `;
        journalBody.appendChild(tr);
    });
}
setAuthMode('login');

restoreSession();