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
const SAVED_PROFILES_KEY = 'school_saved_profiles';
const SESSION_NAME_KEY = 'school_session_name';
const CURRENT_SCREEN_KEY = 'school_current_screen';
const journalFab = document.getElementById('journalFab');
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
    
    if (journalFab) journalFab.style.display = 'flex';
    // ...

       const user = profile || currentProfile;
    const nameDisplay = document.getElementById('userNameDisplay');
    const sideNameDisplay = document.getElementById('sidebarUserName');
    
    const fullName = (user && user.last_name) ? `${user.last_name} ${user.first_name || ''}` : 'Гость';
    
    if (nameDisplay) nameDisplay.textContent = fullName;
    if (sideNameDisplay) sideNameDisplay.textContent = fullName;

    // Сохраняем текущий экран
    localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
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

    // Сохраняем имя пользователя для восстановления после перезагрузки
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
        if (authMode === 'register') await registerUser();
        else await loginUser();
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
    if (loadingScreen) loadingScreen.style.display = 'none'; // Скрываем загрузку
    
    if (savedScreen === 'journal') {
        welcomeScreen.hidden = true;
        authScreen.hidden = true;
        mainMenuScreen.hidden = true;
        journalScreen.hidden = false;
        journalFab.style.display = 'none';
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

const jFab = document.getElementById('journalFab');
if (jFab) {
    jFab.onclick = function(e) {
        e.preventDefault();
        document.getElementById('mainMenuScreen').hidden = true;
        document.getElementById('journalScreen').hidden = false;
        document.getElementById('journalFab').style.display = 'none';
        // Сохраняем текущий экран
        localStorage.setItem(CURRENT_SCREEN_KEY, 'journal');
        loadJournal();
    };
}

if (backFromJournal) {
    backFromJournal.addEventListener('click', () => {
        journalScreen.hidden = true;
        mainMenuScreen.hidden = false;
        journalFab.style.display = 'flex';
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
        journalFab.style.display = 'none';
        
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
    journalFab.style.display = 'none';
}
setAuthMode('login');
restoreSession();