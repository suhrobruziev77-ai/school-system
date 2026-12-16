// ============ ДАННЫЕ ============
let currentRole = null;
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

let notes = JSON.parse(localStorage.getItem('notes') || '[]');
let tasks = JSON.parse(localStorage.getItem('tasks') || '[]');
let contacts = JSON.parse(localStorage.getItem('contacts') || '[]');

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

function showHome() {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('home-screen').classList.add('active');
    document.querySelectorAll('.nav-btn').forEach((btn, i) => {
        btn.classList.toggle('active', i === 0);
    });
}

// ============ ВЫБОР РОЛИ ============
document.querySelectorAll('.role-card').forEach(card => {
    card.addEventListener('click', () => {
        const role = card.dataset.role;
        currentRole = role;
        
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        
        if (role === 'director') {
            document.getElementById('director-screen').classList.add('active');
            document.getElementById('user-role').textContent = 'Директор';
        } else if (role === 'deputy') {
            document.getElementById('deputy-screen').classList.add('active');
            document.getElementById('user-role').textContent = 'Завуч';
        } else if (role === 'teacher') {
            document.getElementById('teacher-screen').classList.add('active');
            document.getElementById('user-role').textContent = 'Учитель';
        }
        
        localStorage.setItem('userRole', role);
        showToast(`Выбрана роль: ${document.getElementById('user-role').textContent}`);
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

function saveNote() {
    const text = document.getElementById('note-text').value.trim();
    if (!text) {
        showToast('Введите текст заметки');
        return;
    }
    
    notes.unshift({
        text: text,
        date: new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    });
    
    localStorage.setItem('notes', JSON.stringify(notes));
    cancelAddNote();
    renderNotes();
    showToast('Заметка сохранена');
}

function deleteNote(index) {
    notes.splice(index, 1);
    localStorage.setItem('notes', JSON.stringify(notes));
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

function saveTask() {
    const title = document.getElementById('task-title').value.trim();
    if (!title) {
        showToast('Введите название задачи');
        return;
    }
    
    const date = document.getElementById('task-date').value;
    
    tasks.unshift({
        title: title,
        date: date,
        completed: false
    });
    
    localStorage.setItem('tasks', JSON.stringify(tasks));
    cancelAddTask();
    renderTasks();
    showToast('Задача добавлена');
}

function toggleTask(index) {
    tasks[index].completed = !tasks[index].completed;
    localStorage.setItem('tasks', JSON.stringify(tasks));
    renderTasks();
}

function deleteTask(index) {
    tasks.splice(index, 1);
    localStorage.setItem('tasks', JSON.stringify(tasks));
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

function saveContact() {
    const name = document.getElementById('contact-name').value.trim();
    if (!name) {
        showToast('Введите имя');
        return;
    }
    
    const phone = document.getElementById('contact-phone').value.trim();
    const role = document.getElementById('contact-role').value.trim();
    
    contacts.unshift({
        name: name,
        phone: phone,
        role: role
    });
    
    localStorage.setItem('contacts', JSON.stringify(contacts));
    cancelAddContact();
    renderContacts();
    showToast('Контакт добавлен');
}

function deleteContact(index) {
    contacts.splice(index, 1);
    localStorage.setItem('contacts', JSON.stringify(contacts));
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
    // Проверяем сохраненную роль
    const savedRole = localStorage.getItem('userRole');
    if (savedRole) {
        currentRole = savedRole;
    }
    
    // Кнопка меню
    document.getElementById('menu-btn').addEventListener('click', () => {
        showToast('Меню в разработке');
    });
    
    // Кнопка профиля
    document.getElementById('profile-btn').addEventListener('click', () => {
        if (currentRole) {
            const roleNames = { director: 'Директор', deputy: 'Завуч', teacher: 'Учитель' };
            showToast(`Текущая роль: ${roleNames[currentRole]}`);
        } else {
            showToast('Выберите роль на главном экране');
        }
    });
    
    // Проверка добавления форм
    document.getElementById('note-text').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.ctrlKey) saveNote();
    });
    
    // Первый рендер
    renderNotes();
    renderTasks();
    renderContacts();
});
