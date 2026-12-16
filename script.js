/* ========================================
   1. ПОДКЛЮЧЕНИЕ SUPABASE
======================================== */
const SUPABASE_URL = 'https://jncrlvwoaddzjlfpkhob.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KR6_NlpDB_--oqfb1YsR4g_8ohfDzCM';

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
);

/* ========================================
   2. КОНСТАНТЫ И СОСТОЯНИЕ
======================================== */
const SESSION_NAME_KEY = 'school_session_name';
const CURRENT_SCREEN_KEY = 'school_current_screen';
const SCHOOL_DATA_KEY = 'school_class_database_config';
const SCHOOL_EXTRA_DB_KEY = 'school_extra_database_records';
const PREAPPROVED_STAFF_KEY = 'school_preapproved_staff_accounts';
const SCHOOL_PARENTS_DB_KEY = 'school_parents_directory_records';

const ROLE_LABELS = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель', staff: 'Техперсонал' };
const LOCKED_DIRECTOR_ACCOUNT = {
  id: 'director-ruziev-soibjon',
  last_name: 'Рузиев', first_name: 'Соибжон',
  role: 'director', phone: '', password: 'admin123'
};

const PARENT_LOW_GRADE_THRESHOLD = 4;
const MONTH_NAMES = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

let currentProfile = null;
let currentStudents = [];
let currentMonth = new Date().getMonth();
let currentYear = new Date().getFullYear();
let daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

/* ========================================
   3. ЭЛЕМЕНТЫ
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
const authName = document.getElementById('authName');
const authSurname = document.getElementById('authSurname');
const authPassword = document.getElementById('authPassword');
const profileSuggestions = document.getElementById('profileSuggestions');
const customToast = document.getElementById('customToast');
const journalClass = document.getElementById('journalClass');
const journalSubject = document.getElementById('journalSubject');
const journalBody = document.getElementById('journalBody');
const journalMonthTitle = document.getElementById('journalMonthTitle');
const journalHeadRow = document.getElementById('journalHeadRow');
const profileSidebar = document.getElementById('profileSidebar');
const profileOverlay = document.getElementById('profileOverlay');
const closeProfileSidebar = document.getElementById('closeProfileSidebar');
const logoutBtn = document.getElementById('logoutBtn');
const sidebarUserName = document.getElementById('sidebarUserName');
const sidebarUserRole = document.getElementById('sidebarUserRole');

/* ========================================
   4. УТИЛИТЫ
======================================== */
function showToast(message) {
  if (!customToast) return;
  customToast.textContent = message;
  customToast.classList.add('show');
  clearTimeout(window.authToastTimer);
  window.authToastTimer = setTimeout(() => customToast.classList.remove('show'), 3200);
}

function showCustomConfirm(message, onConfirm) {
  const modal = document.createElement('div');
  modal.className = 'confirm-overlay';
  modal.innerHTML = `
    <div class="confirm-card">
      <div class="confirm-icon">!</div>
      <h2>Подтверждение</h2>
      <p>${message}</p>
      <div class="confirm-buttons">
        <button type="button" class="btn btn-danger" id="customConfirmYes">Удалить</button>
        <button type="button" class="btn btn-secondary" id="customConfirmNo">Отмена</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector('#customConfirmYes').onclick = () => { modal.remove(); onConfirm(); };
  modal.querySelector('#customConfirmNo').onclick = () => modal.remove();
}

function normalizePersonKey(firstName, lastName) {
  return `${(firstName || '').trim().toLowerCase()}|${(lastName || '').trim().toLowerCase()}`.normalize('NFKC');
}

function isLockedDirector(person) {
  if (!person) return false;
  return person.id === LOCKED_DIRECTOR_ACCOUNT.id ||
    (person.role === 'director' &&
     normalizePersonKey(person.first_name, person.last_name) ===
     normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name));
}

/* ========================================
   5. ЛОКАЛЬНАЯ БАЗА (FALLBACK)
======================================== */
function getExtraSchoolDb() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SCHOOL_EXTRA_DB_KEY));
    if (parsed && typeof parsed === 'object') {
      return {
        rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
        staffNotes: Array.isArray(parsed.staffNotes) ? parsed.staffNotes : [],
        regulations: Array.isArray(parsed.regulations) ? parsed.regulations : [],
        deletedStaffKeys: Array.isArray(parsed.deletedStaffKeys) ? parsed.deletedStaffKeys : [],
        news: Array.isArray(parsed.news) ? parsed.news : []
      };
    }
  } catch {}
  return { rooms: [], staffNotes: [], regulations: [], deletedStaffKeys: [], news: [] };
}

function saveExtraSchoolDb(data) {
  try { localStorage.setItem(SCHOOL_EXTRA_DB_KEY, JSON.stringify(data)); } catch {}
}

function getPreapprovedStaff() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PREAPPROVED_STAFF_KEY));
    const list = Array.isArray(parsed) ? parsed : [];
    if (!list.some(acc => isLockedDirector(acc))) {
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

/* ========================================
   6. ПЕРЕХОДЫ МЕЖДУ ЭКРАНАМИ
======================================== */
loginButton.addEventListener('click', () => {
  welcomeScreen.hidden = true;
  authScreen.hidden = false;
  // Принудительно показываем auth-экран как flex
  authScreen.style.display = 'flex';
  setTimeout(() => authName.focus(), 100);
});

backButton.addEventListener('click', () => {
  authScreen.hidden = true;
  authScreen.style.display = 'none';
  welcomeScreen.hidden = false;
  welcomeScreen.style.display = 'flex';
  authForm.reset();
  profileSuggestions.hidden = true;
  closeProfileSidebarFn();
});

function showMainMenu(profile = null) {
  if (loadingScreen) loadingScreen.style.display = 'none';
  welcomeScreen.hidden = true;
  welcomeScreen.style.display = 'none';
  authScreen.hidden = true;
  authScreen.style.display = 'none';
  journalScreen.hidden = true;
  journalScreen.style.display = 'none';
  mainMenuScreen.hidden = false;
  mainMenuScreen.style.display = 'block';
  profileSuggestions.hidden = true;

  const user = profile || currentProfile;
  const isTeacher = (user?.role || 'teacher') === 'teacher';
  document.body.classList.toggle('teacher-phone-view', isTeacher);

  const fullName = (user && user.last_name)
    ? `${user.last_name} ${user.first_name || ''}` : 'Гость';

  const nameDisplay = document.getElementById('userNameDisplay');
  const roleDisplay = document.getElementById('userRoleDisplay');
  if (nameDisplay) nameDisplay.textContent = fullName;
  if (roleDisplay) roleDisplay.textContent = ROLE_LABELS[user?.role] || '';

  renderMenuByRole(user ? user.role : null);
  localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
}

/* ========================================
   7. МЕНЮ ПО РОЛЯМ
======================================== */
function renderMenuByRole(role) {
  const tilesGrid = document.getElementById('tilesGrid');
  if (!tilesGrid) return;

  const canEditDb = role === 'director' || role === 'deputy';
  const scheduleAction = () => showToast('Расписание скоро появится');
  const camerasAction = () => showToast('Камеры наблюдения скоро появятся');

  const journalAction = () => openJournalScreen();

  const tilesByRole = {
    director: [
      { label: 'Журналы всех классов', sub: 'Все классы гимназии', action: journalAction },
      { label: 'Список сотрудников', sub: 'Кадры и контакты', action: () => openStaffListModal('director') },
      { label: 'Список учащихся', sub: 'По классам и группам', action: () => openStudentsListModal() },
      { label: 'Список родителей', sub: 'Опекуны и связь', action: () => openParentsListModal() },
      { label: 'Отчеты', sub: 'Риски и сводка', action: () => showToast('Раздел «Отчеты» скоро появится') },
      { label: 'Расписание', sub: 'Учебный график', action: scheduleAction },
      { label: 'Камеры наблюдения', sub: 'Онлайн-потоки', action: camerasAction },
      { label: 'База данных', sub: 'Настройка школы', action: () => showToast('Раздел «База данных» скоро появится') }
    ],
    deputy: [
      { label: 'Журналы всех классов', sub: 'Все классы гимназии', action: journalAction },
      { label: 'Список сотрудников', sub: 'Кадры и контакты', action: () => openStaffListModal('deputy') },
      { label: 'Список учащихся', sub: 'По классам и группам', action: () => openStudentsListModal() },
      { label: 'Расписание', sub: 'Учебный график', action: scheduleAction },
      { label: 'Камеры наблюдения', sub: 'Онлайн-потоки', action: camerasAction }
    ],
    teacher: [
      { label: 'Журналы', sub: 'Мои предметы', action: () => openJournalScreen('assigned') },
      { label: 'Моя нагрузка', sub: 'Часы и предметы', action: () => showToast('Раздел «Моя нагрузка» скоро появится') },
      { label: 'Мой класс', sub: 'Классное руководство', action: () => showToast('Раздел «Мой класс» скоро появится') },
      { label: 'Расписание', sub: 'Учебный график', action: scheduleAction }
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
      <span class="hybrid-menu-btn__arrow">→</span>`;
    btn.addEventListener('click', item.action);
    tilesGrid.appendChild(btn);
  });
}

/* ========================================
   8. АВТОРИЗАЦИЯ
======================================== */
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

async function loginUser() {
  const firstName = authName.value.trim();
  const lastName = authSurname.value.trim();
  const password = authPassword.value;

  if (!firstName || !lastName || !password) {
    return showToast('Заполни имя, фамилию и пароль');
  }

  let profile = null;

  // 1. Ищем в Supabase
  const { data, error } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('first_name', firstName)
    .eq('last_name', lastName)
    .eq('password', password)
    .maybeSingle();

  if (error) console.warn('Supabase ошибка:', error.message);

  if (data) {
    profile = data;
  } else {
    // 2. Fallback: локальные предодобренные аккаунты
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

  // Защита: директор не может быть создан через регистрацию
  if (profile.role === 'director' && !isLockedDirector(profile)) {
    // разрешаем только если это реально Рузиев Соибжон
    const isRealDirector =
      normalizePersonKey(profile.first_name, profile.last_name) ===
      normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name);
    if (!isRealDirector) {
      return showToast('Аккаунт директора защищён');
    }
  }

  currentProfile = profile;
  localStorage.setItem(SESSION_NAME_KEY, `${profile.last_name} ${profile.first_name}`);
  showToast('Вход выполнен успешно');
  showMainMenu(profile);
}

/* ========================================
   9. ВОССТАНОВЛЕНИЕ СЕССИИ
======================================== */
async function restoreSession() {
  if (loadingScreen) loadingScreen.style.display = 'none';

  // Всегда закрываем сайдбар профиля при старте
  closeProfileSidebarFn();

  const savedName = localStorage.getItem(SESSION_NAME_KEY);
  if (!savedName) {
    welcomeScreen.hidden = false;
    welcomeScreen.style.display = 'flex';
    authScreen.hidden = true;
    authScreen.style.display = 'none';
    mainMenuScreen.hidden = true;
    mainMenuScreen.style.display = 'none';
    journalScreen.hidden = true;
    journalScreen.style.display = 'none';
    return;
  }

  const parts = savedName.trim().split(/\s+/);
  const savedLastName = parts[0] || '';
  const savedFirstName = parts.slice(1).join(' ') || '';

  const { data, error } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('first_name', savedFirstName)
    .eq('last_name', savedLastName)
    .maybeSingle();

    if (error || !data) {
    localStorage.removeItem(SESSION_NAME_KEY);
    welcomeScreen.hidden = false;
    welcomeScreen.style.display = 'flex';
    authScreen.hidden = true;
    authScreen.style.display = 'none';
    mainMenuScreen.hidden = true;
    mainMenuScreen.style.display = 'none';
    journalScreen.hidden = true;
    journalScreen.style.display = 'none';
    return;
  }

    currentProfile = data;
  const savedScreen = localStorage.getItem(CURRENT_SCREEN_KEY);
  if (savedScreen === 'journal') {
    welcomeScreen.hidden = true;
    welcomeScreen.style.display = 'none';
    authScreen.hidden = true;
    authScreen.style.display = 'none';
    mainMenuScreen.hidden = true;
    mainMenuScreen.style.display = 'none';
    journalScreen.hidden = false;
    journalScreen.style.display = 'block';
    openJournalScreen();
  } else {
    showMainMenu(currentProfile);
  }
}

/* ========================================
   10. ЖУРНАЛ
======================================== */
function openJournalScreen(preferredMode = null) {
  mainMenuScreen.hidden = true;
  mainMenuScreen.style.display = 'none';
  journalScreen.hidden = false;
  journalScreen.style.display = 'block';
  localStorage.setItem(CURRENT_SCREEN_KEY, 'journal');

  const backBtn = document.getElementById('backFromJournal');
    if (backBtn) {
    backBtn.onclick = () => {
      journalScreen.hidden = true;
      journalScreen.style.display = 'none';
      mainMenuScreen.hidden = false;
      mainMenuScreen.style.display = 'block';
      localStorage.setItem(CURRENT_SCREEN_KEY, 'menu');
    };
  }

  const prevBtn = document.getElementById('prevMonthBtn');
  const nextBtn = document.getElementById('nextMonthBtn');
  if (prevBtn) {
    prevBtn.onclick = () => {
      currentMonth--;
      if (currentMonth < 0) { currentMonth = 11; currentYear--; }
      daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      loadJournal();
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      currentMonth++;
      if (currentMonth > 11) { currentMonth = 0; currentYear++; }
      daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      loadJournal();
    };
  }

  // Заполняем селекты классов и предметов
  populateJournalSelectors();
}

async function populateJournalSelectors() {
  // Загружаем конфиг (классы и предметы)
  const config = await getSchoolConfigFromServer();

  if (journalClass) {
    journalClass.innerHTML = '';
    const seen = new Set();
    Object.entries(config.lettersByGrade || {}).forEach(([grade, letters]) => {
      (Array.isArray(letters) ? letters : []).forEach(letter => {
        const className = `${grade}-${letter}`;
        if (seen.has(className)) return;
        seen.add(className);
        const opt = document.createElement('option');
        opt.value = className;
        opt.textContent = className;
        journalClass.appendChild(opt);
      });
    });
  }

  if (journalClass) {
    journalClass.onchange = () => populateSubjectsForClass(config);
    populateSubjectsForClass(config);
  }
}

function populateSubjectsForClass(config) {
  if (!journalSubject) return;
  const selectedClass = journalClass.value;
  journalSubject.innerHTML = '';
  const [gradeStr] = selectedClass.split('-');
  const grade = Number(gradeStr);
  const subjectsByClass = config.subjectsByClass || {};
  const subjects = subjectsByClass[selectedClass] ||
    config.subjectsByGrade[grade] || [];

  if (subjects.length === 0) {
    const opt = document.createElement('option');
    opt.value = ''; opt.textContent = 'Нет предметов';
    journalSubject.appendChild(opt);
  } else {
    subjects.forEach(name => {
      const opt = document.createElement('option');
      opt.value = name; opt.textContent = name;
      journalSubject.appendChild(opt);
    });
  }
  journalSubject.onchange = () => loadJournal();
  loadJournal();
}

let cachedSchoolConfig = null;

async function getSchoolConfigFromServer() {
  if (cachedSchoolConfig) return cachedSchoolConfig;
  try {
    const { data } = await supabaseClient
      .from('school_app_state')
      .select('payload')
      .eq('id', 'main_school_state')
      .maybeSingle();
    if (data?.payload?.schoolConfig) {
      cachedSchoolConfig = data.payload.schoolConfig;
      return cachedSchoolConfig;
    }
  } catch (e) { console.warn('Конфиг не получен:', e); }

  // fallback — минимальная конфигурация
  cachedSchoolConfig = {
    lettersByGrade: {
      1: ['А'], 2: ['А'], 3: ['А'], 4: ['А'],
      5: ['А','Б'], 6: ['А','Б'], 7: ['А','Б','В'],
      8: ['А','Б'], 9: ['А','Б'], 10: ['А','Б'], 11: ['А']
    },
    subjectsByGrade: {
      5: ['Математика','Русский','Литература'],
      6: ['Математика','Русский','Литература'],
      7: ['Математика','Русский','Литература'],
      8: ['Математика','Русский','Литература'],
      9: ['Математика','Русский','Литература'],
      10: ['Математика','Русский','Литература'],
      11: ['Математика','Русский','Литература']
    },
    subjectsByClass: {}
  };
  return cachedSchoolConfig;
}

async function loadJournal() {
  if (!journalMonthTitle || !journalHeadRow || !journalBody) return;
  document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());
  journalMonthTitle.textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
  daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

  const selectedClass = journalClass ? journalClass.value : '';
  const selectedSubject = journalSubject ? journalSubject.value : '';
  currentStudents = [];

  if (!selectedClass || !selectedSubject) {
    journalHeadRow.innerHTML = '<th>Ученик</th>';
    journalBody.innerHTML = '<tr><td style="text-align:center; padding:30px; color:#94a3b8;">Выберите класс и предмет.</td></tr>';
    return;
  }

  journalBody.innerHTML = '<tr><td style="text-align:center; padding:30px; color:#94a3b8;">Загрузка оценок...</td></tr>';

  const { data: students } = await supabaseClient
    .from('students')
    .select('*')
    .eq('class_name', selectedClass)
    .order('last_name');
  currentStudents = students || [];

  const startDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;
  const endDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

  const { data: journalData } = await supabaseClient
    .from('journal')
    .select('*')
    .eq('class_name', selectedClass)
    .eq('subject', selectedSubject)
    .gte('date', startDate)
    .lte('date', endDate);

  // Заголовок таблицы
  while (journalHeadRow.children.length > 1) journalHeadRow.removeChild(journalHeadRow.lastChild);
  const validDays = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(currentYear, currentMonth, day);
    if (date.getDay() === 0) continue; // Вс
    validDays.push(day);
    const th = document.createElement('th');
    th.className = 'journal-day-header';
    th.textContent = day;
    journalHeadRow.appendChild(th);
  }
  const thAbsent = document.createElement('th');
  thAbsent.textContent = 'Н (всего)';
  journalHeadRow.appendChild(thAbsent);

  journalBody.innerHTML = '';
  if (currentStudents.length === 0) {
    journalBody.innerHTML = `<tr><td colspan="${validDays.length + 2}" style="text-align:center; padding:30px; color:#94a3b8;">В классе ${selectedClass} пока нет учеников.</td></tr>`;
    return;
  }

  currentStudents.forEach(student => {
    const tr = document.createElement('tr');
    const nameTd = document.createElement('td');
    nameTd.innerHTML = `<strong>${student.last_name}</strong> ${student.first_name}`;
    nameTd.style.cssText = 'position:sticky; left:0; background:#101827; z-index:5;';
    tr.appendChild(nameTd);

    let absentCount = 0;
    validDays.forEach(day => {
      const td = document.createElement('td');
      td.className = 'journal-cell';
      const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

      const today = new Date();
      const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const isToday = dateStr === todayStr;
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
          const absentCell = tr.querySelector('.absent-total');
          if (absentCell) absentCell.textContent = newCount;
        });
      });

      tr.appendChild(td);
    });

    const absentTd = document.createElement('td');
    absentTd.className = 'absent-total';
    absentTd.textContent = absentCount;
    absentTd.style.cssText = 'font-weight:bold; color:#fca5a5;';
    tr.appendChild(absentTd);
    journalBody.appendChild(tr);
  });
}

function openGradeMenu(cell, studentId, subject, className, dateStr, onUpdate) {
  document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());

  const menu = document.createElement('div');
  menu.className = 'grade-dropdown';

  const grades = ['10','9','8','7','6','5','4','3','2','1','Н'];
  const colors = {
    '10':'yellow','9':'yellow','8':'green','7':'green',
    '6':'pink','5':'pink','4':'pink',
    '3':'red','2':'red','1':'red','Н':'absent'
  };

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

document.addEventListener('click', (e) => {
  if (!e.target.closest('.grade-dropdown') &&
      !e.target.closest('.journal-cell')) {
    document.querySelectorAll('.grade-dropdown').forEach(el => el.remove());
  }
});

/* ========================================
   11. МОДАЛКИ: СПИСОК СОТРУДНИКОВ / УЧАЩИХСЯ / РОДИТЕЛЕЙ
======================================== */
async function openStaffListModal(role) {
  document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

  const screen = document.createElement('div');
  screen.className = 'db-screen-overlay';
  screen.innerHTML = `
    <div class="db-screen-header">
      <div style="display:flex; align-items:center; gap:14px;">
        <button type="button" class="back-button" id="closeStaffListBtn"><span>←</span> Назад</button>
        <h1>Список сотрудников</h1>
      </div>
      <input type="text" id="staffSearchInput" class="db-inline-input" placeholder="Поиск: фамилия, имя, телефон...">
    </div>
    <div id="staffListBody" style="display:flex; flex-direction:column; gap:8px;"></div>
  `;
  document.body.appendChild(screen);

  screen.querySelector('#closeStaffListBtn').onclick = () => screen.remove();

  const { data } = await supabaseClient
    .from('profiles')
    .select('id, first_name, last_name, phone, role')
    .order('last_name');

  const listBody = screen.querySelector('#staffListBody');

  const render = (list) => {
    if (!list || list.length === 0) {
      listBody.innerHTML = '<p style="color:#94a3b8;">Список пуст.</p>';
      return;
    }
    listBody.innerHTML = list.map(p => {
      const fullName = `${p.last_name || ''} ${p.first_name || ''}`.trim();
      const roleTitle = ROLE_LABELS[p.role] || p.role || 'Сотрудник';
      const telHref = p.phone ? `tel:${p.phone.replace(/[^+\d]/g, '')}` : '';
      return `
        <div class="db-row-item">
          <strong>${fullName}</strong>
          <div>${p.phone && telHref ? `<a href="${telHref}" style="color:#60a5fa;">${p.phone}</a>` : '<span style="color:#94a3b8; font-size:12px;">Телефон не указан</span>'}</div>
          <span style="color:#93c5fd;">${roleTitle}</span>
        </div>`;
    }).join('');
  };

  render(data);

  const searchInput = screen.querySelector('#staffSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      if (!q) { render(data); return; }
      const filtered = (data || []).filter(p => {
        const hay = `${p.last_name || ''} ${p.first_name || ''} ${p.phone || ''} ${ROLE_LABELS[p.role] || ''}`.toLowerCase();
        return hay.includes(q);
      });
      render(filtered);
    });
  }
}

async function openStudentsListModal() {
  document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());

  const config = await getSchoolConfigFromServer();

  const screen = document.createElement('div');
  screen.className = 'db-screen-overlay';
  screen.innerHTML = `
    <div class="db-screen-header">
      <div style="display:flex; align-items:center; gap:14px;">
        <button type="button" class="back-button" id="closeStudentsBtn"><span>←</span> Назад</button>
        <h1>Список учащихся</h1>
      </div>
    </div>
    <div class="db-card">
      <h3 class="db-card-title">Учащиеся</h3>
      <div id="studentsListBody" style="display:flex; flex-direction:column; gap:8px;"></div>
    </div>
  `;
  document.body.appendChild(screen);

  screen.querySelector('#closeStudentsBtn').onclick = () => screen.remove();

  const listBody = screen.querySelector('#studentsListBody');
  listBody.innerHTML = '<p style="color:#94a3b8;">Загрузка...</p>';

  const { data, error } = await supabaseClient
    .from('students')
    .select('*')
    .order('class_name')
    .order('last_name');

  if (error) {
    listBody.innerHTML = '<p style="color:#fca5a5;">Ошибка загрузки</p>';
    return;
  }

  if (!data || data.length === 0) {
    listBody.innerHTML = '<p style="color:#94a3b8;">Список учащихся пуст.</p>';
    return;
  }

  // Группируем по классам
  const grouped = {};
  data.forEach(s => {
    const cls = s.class_name || 'Без класса';
    if (!grouped[cls]) grouped[cls] = [];
    grouped[cls].push(s);
  });

  listBody.innerHTML = Object.entries(grouped)
    .sort(([a], [b]) => a.localeCompare(b, 'ru', { numeric: true }))
    .map(([cls, students]) => `
      <div style="margin-bottom:16px;">
        <h4 style="color:#93c5fd; margin-bottom:8px; font-size:14px;">Класс ${cls} (${students.length})</h4>
        <div style="display:flex; flex-direction:column; gap:6px;">
          ${students.map(s => `
            <div class="db-row-item">
              <strong>${s.last_name} ${s.first_name}</strong>
              <span style="color:#94a3b8; font-size:12px;">${s.phone || 'Телефон не указан'}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');
}

async function openParentsListModal() {
  document.querySelectorAll('.db-screen-overlay, .class-modal-overlay').forEach(el => el.remove());
  showToast('Раздел «Список родителей» скоро появится');
}

/* ========================================
   12. САЙДБАР ПРОФИЛЯ
======================================== */
function openProfileSidebar() {
  if (profileSidebar) profileSidebar.hidden = false;
  if (profileOverlay) profileOverlay.hidden = false;

  const user = currentProfile;
  const fullName = user ? `${user.last_name} ${user.first_name}` : 'Гость';
  if (sidebarUserName) sidebarUserName.textContent = fullName;
  if (sidebarUserRole) sidebarUserRole.textContent = ROLE_LABELS[user?.role] || '';
}

function closeProfileSidebarFn() {
  if (profileSidebar) profileSidebar.hidden = true;
  if (profileOverlay) profileOverlay.hidden = true;
}

// Принудительно скрываем сайдбар при загрузке
if (profileSidebar) profileSidebar.hidden = true;
if (profileOverlay) profileOverlay.hidden = true;

document.getElementById('openProfileSidebar')?.addEventListener('click', openProfileSidebar);
closeProfileSidebar?.addEventListener('click', closeProfileSidebarFn);
profileOverlay?.addEventListener('click', closeProfileSidebarFn);

logoutBtn?.addEventListener('click', () => {
  showCustomConfirm('Выйти из аккаунта?', () => {
    localStorage.removeItem(SESSION_NAME_KEY);
    localStorage.removeItem(CURRENT_SCREEN_KEY);
    currentProfile = null;
    closeProfileSidebarFn();
    mainMenuScreen.hidden = true;
    mainMenuScreen.style.display = 'none';
    journalScreen.hidden = true;
    journalScreen.style.display = 'none';
    authScreen.hidden = true;
    authScreen.style.display = 'none';
    welcomeScreen.hidden = false;
    welcomeScreen.style.display = 'flex';
    showToast('Вы вышли из аккаунта');
  });
});

/* ========================================
   13. ИНИЦИАЛИЗАЦИЯ
======================================== */
document.addEventListener('DOMContentLoaded', () => {
  restoreSession();
});