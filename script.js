/* ========================================
   1. ПОДКЛЮЧЕНИЕ SUPABASE И КОНСТАНТЫ
======================================== */

const SUPABASE_URL = 'https://jncrlvwoaddzjlfpkhob.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KR6_NlpDB_--oqfb1YsR4g_8ohfDzCM';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});

const SERVER_STORAGE_TABLE = 'school_app_state';
const SERVER_STATE_ROW_ID = 'main_school_state';
const SESSION_NAME_KEY = 'teacher_mobile_session_name';
const SAVED_PROFILES_KEY = 'teacher_mobile_saved_profiles';
const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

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

let currentProfile = null;
let serverStateCache = null;
let currentMonth = new Date().getMonth();
let currentYear = new Date().getFullYear();

/* ========================================
   2. УВЕДОМЛЕНИЯ И ОБЩИЕ ХЕЛПЕРЫ
======================================== */

function showToast(message) {
    const toastEl = document.getElementById('customToast');
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(window.toastTimer);
    window.toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3000);
}

function normalizePersonKey(firstName, lastName) {
    return `${(firstName || '').trim().toLowerCase()}|${(lastName || '').trim().toLowerCase()}`.normalize('NFKC');
}

async function syncServerState() {
    try {
        const { data } = await supabaseClient
            .from(SERVER_STORAGE_TABLE)
            .select('payload')
            .eq('id', SERVER_STATE_ROW_ID)
            .maybeSingle();

        if (data && data.payload && typeof data.payload === 'object') {
            serverStateCache = data.payload;
        }
    } catch (err) {
        console.error('Ошибка загрузки состояния:', err);
    }
    return serverStateCache || {};
}

function getTeacherAssignments() {
    const state = serverStateCache || {};
    const extraDb = state.extraDb || {};
    const staffNotes = Array.isArray(extraDb.staffNotes) ? extraDb.staffNotes : [];
    const targetKey = currentProfile ? normalizePersonKey(currentProfile.first_name, currentProfile.last_name) : '';

    const hrRecord = staffNotes.find(item =>
        (currentProfile?.id && item.id === currentProfile.id) ||
        (targetKey && targetKey !== '|' && normalizePersonKey(item.first_name, item.last_name) === targetKey)
    );

    const loadSlots = Array.isArray(hrRecord?.loadSlots) && hrRecord.loadSlots.length > 0
        ? hrRecord.loadSlots
        : (Array.isArray(currentProfile?.load_slots) ? currentProfile.load_slots : []);

    const homeroomClass = hrRecord?.homeroomClass || currentProfile?.homeroom_class || '';

    const classMap = new Map();
    let totalHours = 0;

    loadSlots.forEach(slot => {
        const parts = String(slot).split('•').map(p => p.trim());
        const cls = parts[0] || '';
        const subj = parts[1] || '';
        const hrsMatch = String(slot).match(/•\s*(\d+)\s*ч$/);
        const hrs = hrsMatch ? Number(hrsMatch[1]) : 0;
        if (!cls) return;

        if (!classMap.has(cls)) classMap.set(cls, { className: cls, subjects: [], hours: 0 });
        const entry = classMap.get(cls);
        if (subj && !entry.subjects.some(s => s.name === subj)) {
            entry.subjects.push({ name: subj, hours: hrs });
            entry.hours += hrs;
            totalHours += hrs;
        }
    });

    const classes = Array.from(classMap.values()).sort((a, b) =>
        a.className.localeCompare(b.className, 'ru', { numeric: true })
    );

    return { classes, homeroomClass, totalHours };
}

/* ========================================
   3. АВТОРИЗАЦИЯ И СОХРАНЕНИЕ ПРОФИЛЯ
======================================== */

function getSavedProfiles() {
    try { return JSON.parse(localStorage.getItem(SAVED_PROFILES_KEY)) || []; } catch { return []; }
}

function saveProfileLocally(profile, password) {
    const list = getSavedProfiles();
    const fullName = `${profile.last_name} ${profile.first_name}`.trim();
    const idx = list.findIndex(p => p.name === fullName);
    const entry = { name: fullName, password };
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);
    localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(list));
}

document.getElementById('authSurname')?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const box = document.getElementById('profileSuggestions');
    if (!q) {
        box.hidden = true;
        return;
    }
    const matches = getSavedProfiles().filter(p => p.name.toLowerCase().includes(q));
    if (!matches.length) {
        box.hidden = true;
        return;
    }
    box.innerHTML = matches.map(p =>
        `<button type="button" class="suggestion-item" data-name="${p.name}" data-pass="${p.password}">${p.name}</button>`
    ).join('');
    box.hidden = false;

    box.querySelectorAll('.suggestion-item').forEach(btn => {
        btn.onclick = () => {
            const parts = btn.dataset.name.split(' ');
            document.getElementById('authSurname').value = parts[0] || '';
            document.getElementById('authName').value = parts.slice(1).join(' ') || '';
            document.getElementById('authPassword').value = btn.dataset.pass || '';
            box.hidden = true;
        };
    });
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('#surnameField')) {
        const box = document.getElementById('profileSuggestions');
        if (box) box.hidden = true;
    }
});

document.getElementById('authForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('authSubmit');
    const lastName = document.getElementById('authSurname').value.trim();
    const firstName = document.getElementById('authName').value.trim();
    const password = document.getElementById('authPassword').value;

    if (!lastName || !firstName || !password) return showToast('Заполните все поля');

    btn.disabled = true;
    btn.textContent = 'Вход...';

    try {
        await syncServerState();

        const targetKey = normalizePersonKey(firstName, lastName);
        const reverseKey = normalizePersonKey(lastName, firstName);
        const passClean = String(password || '').trim();

        const { data: matchedProfiles } = await supabaseClient
            .from('profiles')
            .select('*')
            .or(`and(first_name.ilike.${firstName},last_name.ilike.${lastName}),and(first_name.ilike.${lastName},last_name.ilike.${firstName})`);

        let profile = (matchedProfiles || []).find(p => {
            const pKey = normalizePersonKey(p.first_name, p.last_name);
            const samePerson = pKey === targetKey || pKey === reverseKey;
            const samePass = String(p.password || '').trim() === passClean;
            return samePerson && samePass;
        }) || null;

        if (!profile) {
            const staffNotes = serverStateCache?.extraDb?.staffNotes || [];
            const matched = staffNotes.find(acc => {
                const accKey = normalizePersonKey(acc.first_name, acc.last_name);
                const samePerson = accKey === targetKey || accKey === reverseKey;
                const samePass = String(acc.password || '').trim() === passClean;
                return samePerson && samePass;
            });
            if (matched) {
                profile = {
                    id: matched.id,
                    first_name: matched.first_name,
                    last_name: matched.last_name,
                    role: matched.role || 'teacher',
                    load_slots: matched.loadSlots || [],
                    homeroom_class: matched.homeroomClass || ''
                };
            }
        }

        const dirKey = normalizePersonKey(LOCKED_DIRECTOR_ACCOUNT.first_name, LOCKED_DIRECTOR_ACCOUNT.last_name);
        if (!profile && (targetKey === dirKey || reverseKey === dirKey)) {
            const storedDir = (serverStateCache?.extraDb?.staffNotes || []).find(item =>
                item && (item.id === LOCKED_DIRECTOR_ACCOUNT.id ||
                    (item.role === 'director' && normalizePersonKey(item.first_name, item.last_name) === dirKey))
            );
            const dirPass = String((storedDir && storedDir.password) || LOCKED_DIRECTOR_ACCOUNT.password).trim();
            if (passClean === dirPass) {
                profile = {
                    id: (storedDir && storedDir.id) || LOCKED_DIRECTOR_ACCOUNT.id,
                    first_name: LOCKED_DIRECTOR_ACCOUNT.first_name,
                    last_name: LOCKED_DIRECTOR_ACCOUNT.last_name,
                    role: 'director',
                    load_slots: (storedDir && storedDir.loadSlots) || [],
                    homeroom_class: (storedDir && storedDir.homeroomClass) || ''
                };
            }
        }

        if (!profile) {
            showToast('Неверные данные для входа');
            return;
        }

        currentProfile = profile;
        localStorage.setItem(SESSION_NAME_KEY, `${profile.last_name} ${profile.first_name}`);
        saveProfileLocally(profile, password);
        openApp();
    } catch (err) {
        console.error(err);
        showToast('Ошибка соединения с сервером');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Войти';
    }
});

document.getElementById('logoutBtn')?.addEventListener('click', () => {
    localStorage.removeItem(SESSION_NAME_KEY);
    currentProfile = null;
    document.getElementById('appShell').hidden = true;
    document.getElementById('authScreen').hidden = false;
    document.getElementById('authForm').reset();
    showToast('Вы вышли из аккаунта');
});

/* ========================================
   4. НАВИГАЦИЯ ПО ВКЛАДКАМ
======================================== */

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const targetId = btn.dataset.view;
        document.querySelectorAll('.view-section').forEach(sec => {
            sec.hidden = sec.id !== targetId;
        });

        if (targetId === 'studentsView') renderStudentsTab();
        if (targetId === 'loadView') renderLoadTab();
    });
});

function openApp() {
    document.getElementById('authScreen').hidden = true;
    document.getElementById('appShell').hidden = false;

    const fullName = `${currentProfile.last_name || ''} ${currentProfile.first_name || ''}`.trim();
    document.getElementById('teacherNameDisplay').textContent = fullName || 'Учитель';

    const { homeroomClass } = getTeacherAssignments();
    document.getElementById('teacherSubDisplay').textContent = homeroomClass
        ? `Кл. руководитель: ${homeroomClass}`
        : 'Предметник';

    initJournalControls();
}

/* ========================================
   5. ЖУРНАЛ (АДАПТИРОВАН ПОД ТЕЛЕФОН)
======================================== */

function initJournalControls() {
    const { classes } = getTeacherAssignments();
    const classSel = document.getElementById('journalClass');
    const subjSel = document.getElementById('journalSubject');

    classSel.innerHTML = classes.length
        ? classes.map(c => `<option value="${c.className}">${c.className}</option>`).join('')
        : '<option value="">Нет классов</option>';

    const updateSubjects = () => {
        const chosen = classes.find(c => c.className === classSel.value);
        subjSel.innerHTML = chosen && chosen.subjects.length
            ? chosen.subjects.map(s => `<option value="${s.name}">${s.name}</option>`).join('')
            : '<option value="">Нет предметов</option>';
        loadJournalTable();
    };

    classSel.onchange = updateSubjects;
    subjSel.onchange = loadJournalTable;

    document.getElementById('prevMonthBtn').onclick = () => {
        currentMonth--;
        if (currentMonth < 0) { currentMonth = 11; currentYear--; }
        loadJournalTable();
    };

    document.getElementById('nextMonthBtn').onclick = () => {
        currentMonth++;
        if (currentMonth > 11) { currentMonth = 0; currentYear++; }
        loadJournalTable();
    };

    updateSubjects();
}

async function loadJournalTable() {
    const className = document.getElementById('journalClass').value;
    const subject = document.getElementById('journalSubject').value;
    const headRow = document.getElementById('journalHeadRow');
    const bodyEl = document.getElementById('journalBody');

    document.getElementById('journalMonthTitle').textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    while (headRow.children.length > 1) headRow.removeChild(headRow.lastChild);

    if (!className || !subject) {
        bodyEl.innerHTML = '<tr><td colspan="2" style="padding:24px; color:#94a3b8;">Нет назначенных классов или предметов</td></tr>';
        return;
    }

    bodyEl.innerHTML = '<tr><td colspan="2" style="padding:24px; color:#94a3b8;">Загрузка...</td></tr>';

    const startDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;
    const endDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

    const [{ data: students }, { data: records }] = await Promise.all([
        supabaseClient.from('students').select('*').eq('class_name', className).order('last_name'),
        supabaseClient.from('journal').select('*').eq('class_name', className).eq('subject', subject).gte('date', startDate).lte('date', endDate)
    ]);

    const validDays = [];
    for (let d = 1; d <= daysInMonth; d++) {
        if (new Date(currentYear, currentMonth, d).getDay() === 0) continue;
        validDays.push(d);
        const th = document.createElement('th');
        th.textContent = d;
        headRow.appendChild(th);
    }

    const thAbs = document.createElement('th');
    thAbs.textContent = 'Н';
    headRow.appendChild(thAbs);

    if (!students || !students.length) {
        bodyEl.innerHTML = `<tr><td colspan="${validDays.length + 2}" style="padding:24px; color:#94a3b8;">В классе ${className} нет учеников</td></tr>`;
        return;
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    bodyEl.innerHTML = '';
    students.forEach(student => {
        const tr = document.createElement('tr');
        const nameTd = document.createElement('td');
        nameTd.className = 'sticky-col';
        nameTd.textContent = `${student.last_name} ${student.first_name}`;
        tr.appendChild(nameTd);

        let absCount = 0;

        validDays.forEach(day => {
            const td = document.createElement('td');
            td.className = 'journal-cell';
            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const isLocked = dateStr !== todayStr && currentProfile?.role !== 'director';
            if (isLocked) td.classList.add('locked');

            const rec = (records || []).find(r => String(r.student_id) === String(student.id) && r.date === dateStr);
            const val = rec ? rec.value : '';
            td.textContent = val;
            if (val) {
                td.setAttribute('data-val', val);
                if (val === 'Н') absCount++;
            }

            td.addEventListener('click', () => {
                if (isLocked) {
                    showToast('Редактировать можно только сегодняшний день');
                    return;
                }
                openMobileGradeSheet(student, subject, className, dateStr, td, () => {
                    let totalAbs = 0;
                    tr.querySelectorAll('.journal-cell').forEach(c => {
                        if (c.getAttribute('data-val') === 'Н') totalAbs++;
                    });
                    tr.querySelector('.abs-cell').textContent = totalAbs;
                });
            });

            tr.appendChild(td);
        });

        const absTd = document.createElement('td');
        absTd.className = 'abs-cell';
        absTd.style.color = '#fca5a5';
        absTd.style.fontWeight = '700';
        absTd.textContent = absCount;
        tr.appendChild(absTd);

        bodyEl.appendChild(tr);
    });
}

function openMobileGradeSheet(student, subject, className, dateStr, cell, onUpdate) {
    document.querySelectorAll('.grade-sheet-overlay').forEach(el => el.remove());

    const grades = [
        { val: '10', cls: 'g-yellow' }, { val: '9', cls: 'g-yellow' },
        { val: '8', cls: 'g-green' }, { val: '7', cls: 'g-green' },
        { val: '6', cls: 'g-pink' }, { val: '5', cls: 'g-pink' },
        { val: '4', cls: 'g-pink' }, { val: '3', cls: 'g-red' },
        { val: '2', cls: 'g-red' }, { val: '1', cls: 'g-red' },
        { val: 'Н', cls: 'g-red' }
    ];

    const overlay = document.createElement('div');
    overlay.className = 'grade-sheet-overlay';
    overlay.innerHTML = `
        <div class="grade-sheet">
            <div class="grade-sheet-title">${student.last_name} ${student.first_name} • ${dateStr}</div>
            <div class="grade-grid">
                ${grades.map(g => `<button type="button" class="grade-btn ${g.cls}" data-grade="${g.val}">${g.val}</button>`).join('')}
                <button type="button" class="grade-btn" data-grade="">Очистить</button>
            </div>
            <button type="button" class="btn btn-ghost btn-full" id="closeGradeSheetBtn">Отмена</button>
        </div>
    `;
    document.body.appendChild(overlay);

    overlay.querySelectorAll('[data-grade]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const val = btn.dataset.grade;
            overlay.remove();

            if (!val) {
                const { error } = await supabaseClient
                    .from('journal')
                    .delete()
                    .eq('student_id', student.id)
                    .eq('subject', subject)
                    .eq('class_name', className)
                    .eq('date', dateStr);

                if (error) return showToast('Ошибка удаления');
                cell.textContent = '';
                cell.removeAttribute('data-val');
                onUpdate();
                return;
            }

            const { error } = await supabaseClient
                .from('journal')
                .upsert({
                    student_id: student.id,
                    subject,
                    class_name: className,
                    date: dateStr,
                    value: val
                }, { onConflict: 'student_id, subject, class_name, date' });

            if (error) return showToast('Ошибка сохранения');
            cell.textContent = val;
            cell.setAttribute('data-val', val);
            onUpdate();
        });
    });

    overlay.querySelector('#closeGradeSheetBtn').onclick = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}

/* ========================================
   6. ВКЛАДКА УЧЕНИКОВ И WHATSAPP-ОТЧЁТ
======================================== */

async function renderStudentsTab() {
    const { homeroomClass, classes } = getTeacherAssignments();
    const targetClass = homeroomClass || document.getElementById('journalClass').value || (classes[0]?.className || '');
    const titleEl = document.getElementById('studentsClassTitle');
    const listEl = document.getElementById('studentsListContainer');
    const waBtn = document.getElementById('sendWhatsAppBtn');

    titleEl.textContent = targetClass ? `Ученики • ${targetClass}` : 'Ученики';
    waBtn.hidden = !homeroomClass;

    if (!targetClass) {
        listEl.innerHTML = '<div class="card" style="color:#94a3b8;">Класс не выбран</div>';
        return;
    }

    listEl.innerHTML = '<div class="card" style="color:#94a3b8;">Загрузка списка...</div>';

    const { data: students } = await supabaseClient
        .from('students')
        .select('*')
        .eq('class_name', targetClass)
        .order('last_name');

    if (!students || !students.length) {
        listEl.innerHTML = '<div class="card" style="color:#94a3b8;">В этом классе пока нет учеников</div>';
        return;
    }

    listEl.innerHTML = students.map((s, idx) => `
        <div class="item-card">
            <div>
                <strong>${idx + 1}. ${s.last_name} ${s.first_name}</strong>
                <div class="item-meta">${s.birthdate ? `Дата рожд.: ${s.birthdate}` : 'Дата рождения не указана'}</div>
            </div>
            ${s.phone ? `<a href="tel:${s.phone.replace(/[^+\d]/g, '')}" class="item-link">Позвонить</a>` : '<span class="item-meta">Нет тел.</span>'}
        </div>
    `).join('');

    waBtn.onclick = () => sendDailyWhatsAppSummary(targetClass, students);
}

async function sendDailyWhatsAppSummary(className, students) {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const { data: dayRecords } = await supabaseClient
        .from('journal')
        .select('*')
        .eq('class_name', className)
        .eq('date', todayStr);

    const parentsList = Array.isArray(serverStateCache?.parents) ? serverStateCache.parents : [];
    const items = [];

    students.forEach(st => {
        const recs = (dayRecords || []).filter(r => String(r.student_id) === String(st.id) && r.value);
        if (!recs.length) return;

        const linkedParent = parentsList.find(p => String(p.student_id) === String(st.id));
        const phone = (linkedParent?.phone || st.father_phone || st.mother_phone || '').replace(/\D/g, '');
        if (!phone) return;

        const lines = recs.map(r => r.value === 'Н' ? `${r.subject}: отсутствовал(а)` : `${r.subject}: ${r.value}`);
        const text = `Здравствуйте! Оценки за сегодня (${st.last_name} ${st.first_name}):\n${lines.join('\n')}`;
        items.push({
            name: `${st.last_name} ${st.first_name}`,
            url: `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
        });
    });

    if (!items.length) {
        showToast('Нет оценок за сегодня или не указаны телефоны родителей');
        return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'grade-sheet-overlay';
    overlay.innerHTML = `
        <div class="grade-sheet">
            <div class="grade-sheet-title">Отправка оценок за ${todayStr}</div>
            <div class="cards-list" style="max-height:55dvh; overflow-y:auto;">
                ${items.map(it => `
                    <div class="item-card">
                        <strong>${it.name}</strong>
                        <a href="${it.url}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm" style="text-decoration:none;">WhatsApp</a>
                    </div>
                `).join('')}
            </div>
            <button type="button" class="btn btn-ghost btn-full" id="closeWaSheetBtn">Закрыть</button>
        </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#closeWaSheetBtn').onclick = () => overlay.remove();
}

/* ========================================
   7. ВКЛАДКА МОЯ НАГРУЗКА
======================================== */

function renderLoadTab() {
    const { classes, homeroomClass, totalHours } = getTeacherAssignments();
    const badge = document.getElementById('totalHoursBadge');
    const listEl = document.getElementById('loadListContainer');

    badge.textContent = `${totalHours + (homeroomClass ? 1 : 0)} ч`;

    const blocks = [];
    if (homeroomClass) {
        blocks.push(`
            <div class="item-card">
                <div>
                    <strong>Классное руководство — ${homeroomClass}</strong>
                    <div class="item-meta">Назначено администрацией</div>
                </div>
                <span class="badge">+1 ч</span>
            </div>
        `);
    }

    classes.forEach(c => {
        const subjLine = c.subjects.map(s => `${s.name} (${s.hours}ч)`).join(', ');
        blocks.push(`
            <div class="item-card">
                <div>
                    <strong>${c.className}</strong>
                    <div class="item-meta">${subjLine}</div>
                </div>
                <span class="badge">${c.hours} ч</span>
            </div>
        `);
    });

    listEl.innerHTML = blocks.length
        ? blocks.join('')
        : '<div class="card" style="color:#94a3b8;">Учебная нагрузка пока не назначена</div>';
}

/* ========================================
   8. АВТОВОССТАНОВЛЕНИЕ СЕССИИ
======================================== */

(async function initSession() {
    const savedName = localStorage.getItem(SESSION_NAME_KEY);
    if (!savedName) return;

    const parts = savedName.trim().split(/\s+/);
    const lastName = parts[0] || '';
    const firstName = parts.slice(1).join(' ') || '';

    await syncServerState();

    const { data } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('first_name', firstName)
        .eq('last_name', lastName)
        .maybeSingle();

    if (data) {
        currentProfile = data;
        openApp();
    } else {
        localStorage.removeItem(SESSION_NAME_KEY);
    }
})();