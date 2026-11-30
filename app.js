// MVP DIDÁTICO: armazenamento e autenticação são locais a este navegador.

'use strict';
const KEY = 'sorrisofacil_mvp_v1';
const TEMP_HOLD_MS = 5 * 60 * 1000; // RNF03: reserva temporária de 5 minutos
const STAFF_TIMEOUT_MS = 30 * 60 * 1000; // RNF06: expiração da sessão interna em 30 minutos

const SPECIALTIES = ['Clínica Geral', 'Ortodontia', 'Endodontia', 'Odontopediatria'];
const DENTISTS = [
  { id: 'd1', name: 'Dra. Ana Silva', specialty: 'Clínica Geral' },
  { id: 'd2', name: 'Dr. Bruno Costa', specialty: 'Ortodontia' },
  { id: 'd3', name: 'Dra. Camila Rocha', specialty: 'Endodontia' },
  { id: 'd4', name: 'Dr. Daniel Lima', specialty: 'Odontopediatria' }
];
const TIMES = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00'];

const $ = id => document.getElementById(id);

let data = load();
let session = null;
let registerMode = false;
let pending = null;
let reschedulingId = null;
let lastStaffActivity = Date.now();

function load() {
  try {
    const item = JSON.parse(localStorage.getItem(KEY));
    if (item && Array.isArray(item.users) && Array.isArray(item.appointments) && Array.isArray(item.blocks)) {
      return {
        users: item.users,
        appointments: item.appointments,
        blocks: item.blocks,
        tempHold: item.tempHold || null
      };
    }
  } catch {}
  return { users: [], appointments: [], blocks: [], tempHold: null };
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(data));
}

function notice(message, bad = false) {
  const el = $('notice');
  el.textContent = message;
  el.className = 'notice' + (bad ? ' bad' : '');
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function statusClass(status) {
  return status.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll(' ', '');
}

function isoToday() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-');
}

function addDays(day, offset) {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function dateTime(day, time) {
  return new Date(`${day}T${time}:00`);
}

function formatDay(day) {
  return new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR');
}

function cleanExpiredHold(notifyUser = false) {
  if (data.tempHold && Date.now() >= data.tempHold.expiresAt) {
    data.tempHold = null;
    pending = null;
    save();
    if (notifyUser) {
      notice('O tempo da reserva temporária expirou e o horário voltou a ficar disponível.', true);
    }
    return true;
  }
  return false;
}

function releaseTempHold(notifyUser = false) {
  const hadHold = Boolean(data.tempHold || pending);
  data.tempHold = null;
  pending = null;
  save();
  if (hadHold && notifyUser) {
    notice('Reserva temporária liberada.');
  }
}

function validCpf(raw) {
  const s = raw.replace(/\D/g, '');
  if (!/^\d{11}$/.test(s) || /^(\d)\1+$/.test(s)) return false;
  for (let size = 9; size <= 10; size++) {
    let sum = 0;
    for (let j = 0; j < size; j++) sum += Number(s[j]) * (size + 1 - j);
    const check = (sum * 10) % 11 % 10;
    if (check !== Number(s[size])) return false;
  }
  return true;
}

function free(dentist, day, time, exceptId = null, ignoreHold = false) {
  cleanExpiredHold(false);
  if (dateTime(day, time) <= new Date() || dateTime(day, time).getDay() === 0) return false;
  if (!ignoreHold && data.tempHold && data.tempHold.dentist === dentist && data.tempHold.day === day && data.tempHold.time === time) {
    return false;
  }
  if (data.blocks.some(b => b.dentist === dentist && b.day === day && b.time === time)) return false;
  return !data.appointments.some(
    a => a.id !== exceptId && a.dentist === dentist && a.day === day && a.time === time && a.status === 'Agendada'
  );
}

function pbkdf2Salt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

async function derive(password, salt) {
  if (!crypto.subtle) {
    throw new Error('Abra o projeto no localhost ou no GitHub Pages para usar o cadastro.');
  }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 150000, hash: 'SHA-256' },
    key,
    256
  );
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
}

function updateDentists() {
  const filtered = DENTISTS.filter(d => d.specialty === $('specialty').value);
  $('dentist').innerHTML =
    '<option value="">Selecione</option>' +
    filtered.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
  renderSlots();
}

function renderSlots() {
  cleanExpiredHold(false);
  const dentist = $('dentist').value;
  const day = $('date').value;
  const list = $('slots');
  list.innerHTML = '';

  if (!dentist || !day) {
    $('slotHelp').textContent = 'Escolha uma especialidade, um dentista e uma data.';
    return;
  }

  const holdActiveHere = data.tempHold && data.tempHold.dentist === dentist && data.tempHold.day === day;
  $('slotHelp').textContent = holdActiveHere
    ? `Clique em um horário livre para agendar (horário ${data.tempHold.time} em reserva temporária).`
    : 'Clique em um horário livre para agendar.';

  const available = TIMES.filter(t => free(dentist, day, t));
  if (!available.length) {
    list.textContent = 'Nenhum horário disponível nesta data.';
    return;
  }

  for (const t of available) {
    const b = document.createElement('button');
    b.className = 'slot';
    b.textContent = t;
    b.addEventListener('click', () => book(dentist, day, t));
    list.append(b);
  }
}

function book(dentist, day, time, fromHold = false) {
  if (!session || session.role !== 'patient') {
    pending = { dentist, day, time };
    data.tempHold = { dentist, day, time, expiresAt: Date.now() + TEMP_HOLD_MS };
    save();
    renderSlots();
    notice('Horário reservado temporariamente por 5 minutos. Entre ou crie uma conta de paciente para confirmar.');
    openAuth();
    return;
  }

  if (!free(dentist, day, time, null, fromHold)) {
    releaseTempHold(false);
    notice('O horário acabou de ficar indisponível.', true);
    renderAll();
    return;
  }

  const name = DENTISTS.find(d => d.id === dentist)?.name;
  if (!confirm(`Confirmar consulta com ${name} em ${formatDay(day)} às ${time}?`)) {
    releaseTempHold(false);
    renderAll();
    return;
  }

  data.appointments.push({
    id: crypto.randomUUID(),
    user: session.email,
    dentist,
    day,
    time,
    status: 'Agendada'
  });
  releaseTempHold(false);
  save();
  notice('Consulta agendada com sucesso!');
  renderAll();
}

function allowChange(a) {
  if (dateTime(a.day, a.time).getTime() - Date.now() < 24 * 60 * 60 * 1000) {
    notice('Alterações e cancelamentos com menos de 24 horas exigem contato telefônico com o consultório.', true);
    return false;
  }
  return true;
}

function populateRescheduleTimes(appointment, selectedDay) {
  const select = $('rescheduleTime');
  select.innerHTML = '';
  const available = TIMES.filter(t => free(appointment.dentist, selectedDay, t, appointment.id));
  if (!available.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Sem horários livres nesta data';
    select.append(opt);
    select.disabled = true;
    return;
  }
  select.disabled = false;
  for (const t of available) {
    const opt = document.createElement('option');
    opt.value = t;
    opt.textContent = t;
    select.append(opt);
  }
}

function openReschedule(appointment) {
  if (!allowChange(appointment)) return;
  reschedulingId = appointment.id;
  const doctor = DENTISTS.find(d => d.id === appointment.dentist);
  $('rescheduleInfo').textContent = `${doctor.name} (${doctor.specialty}) • Atual: ${formatDay(appointment.day)} às ${appointment.time}`;
  $('rescheduleDate').min = isoToday();
  $('rescheduleDate').value = appointment.day;
  $('rescheduleError').classList.add('hidden');
  populateRescheduleTimes(appointment, appointment.day);
  $('rescheduleDialog').showModal();
}

function renderAppointments() {
  const root = $('appointments');
  root.innerHTML = '';
  if (!session || session.role !== 'patient') {
    root.className = 'empty';
    root.textContent = 'Entre como paciente para visualizar suas consultas.';
    return;
  }

  const mine = data.appointments
    .filter(a => a.user === session.email)
    .sort((a, b) => dateTime(b.day, b.time) - dateTime(a.day, a.time));

  if (!mine.length) {
    root.className = 'empty';
    root.textContent = 'Nenhuma consulta cadastrada.';
    return;
  }

  root.className = '';
  for (const a of mine) {
    const row = document.createElement('div');
    row.className = 'appointment';

    const info = document.createElement('div');
    const doctor = DENTISTS.find(d => d.id === a.dentist);
    info.innerHTML = `<strong>${doctor.name}</strong><p>${doctor.specialty} • ${formatDay(a.day)} às ${a.time}</p>`;

    const badge = document.createElement('span');
    badge.className = 'status ' + statusClass(a.status);
    badge.textContent = a.status;
    info.append(badge);
    row.append(info);

    if (a.status === 'Agendada') {
      const actions = document.createElement('div');
      actions.className = 'actions';

      const move = document.createElement('button');
      move.className = 'secondary';
      move.textContent = 'Remarcar';
      move.onclick = () => openReschedule(a);

      const cancel = document.createElement('button');
      cancel.className = 'danger';
      cancel.textContent = 'Cancelar';
      cancel.onclick = () => {
        if (!allowChange(a)) return;
        if (confirm('Deseja cancelar esta consulta?')) {
          a.status = 'Cancelada';
          save();
          notice('Consulta cancelada.');
          renderAll();
        }
      };

      actions.append(move, cancel);
      row.append(actions);
    }

    root.append(row);
  }
}

function renderProfile() {
  const isPatient = session?.role === 'patient';
  $('perfil').classList.toggle('hidden', !isPatient);
  $('navPerfil').classList.toggle('hidden', !isPatient);
  if (!isPatient) return;

  $('profileName').value = session.name;
  $('profileEmail').value = session.email;
  $('profilePassword').value = '';
}

function renderAdmin() {
  if (!session || session.role !== 'staff') return;

  const root = $('adminList');
  const viewMode = $('adminView').value;
  const startDay = $('adminDate').value;
  const endDay = viewMode === 'week' ? addDays(startDay, 6) : startDay;
  const dentist = $('adminDentist').value;

  $('adminListTitle').textContent =
    viewMode === 'week'
      ? `Agenda da semana (${formatDay(startDay)} a ${formatDay(endDay)})`
      : `Agenda do dia (${formatDay(startDay)})`;

  root.innerHTML = '';

  const list = data.appointments
    .filter(a => a.dentist === dentist && a.day >= startDay && a.day <= endDay)
    .sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));

  for (const a of list) {
    const row = document.createElement('div');
    row.className = 'appointment';

    const patientName = data.users.find(u => u.email === a.user)?.name || 'Paciente';
    const safeName = patientName.replace(/[&<>"']/g, '');
    const whenLabel = viewMode === 'week' ? `${formatDay(a.day)} às ${a.time}` : a.time;

    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = `${whenLabel} — ${safeName}`;

    const badge = document.createElement('span');
    badge.className = 'status ' + statusClass(a.status);
    badge.textContent = a.status;

    info.append(title, badge);
    row.append(info);

    if (a.status === 'Agendada') {
      const buttons = document.createElement('div');
      buttons.className = 'actions';
      for (const status of ['Concluída', 'Não compareceu', 'Cancelada']) {
        const btn = document.createElement('button');
        btn.className = 'secondary';
        btn.textContent = status;
        btn.onclick = () => {
          a.status = status;
          save();
          renderAll();
        };
        buttons.append(btn);
      }
      row.append(buttons);
    }

    root.append(row);
  }

  const blocks = data.blocks
    .filter(b => b.dentist === dentist && b.day >= startDay && b.day <= endDay)
    .sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));

  for (const block of blocks) {
    const row = document.createElement('div');
    row.className = 'appointment';

    const info = document.createElement('div');
    const whenLabel = viewMode === 'week' ? `${formatDay(block.day)} às ${block.time}` : block.time;
    const txt = document.createElement('strong');
    txt.textContent = `${whenLabel} — Horário bloqueado`;

    const reason = document.createElement('p');
    reason.textContent = `Motivo: ${block.reason || 'Bloqueio administrativo'}`;

    info.append(txt, reason);

    const remove = document.createElement('button');
    remove.className = 'secondary';
    remove.textContent = 'Desbloquear';
    remove.onclick = () => {
      data.blocks = data.blocks.filter(b => b !== block);
      save();
      notice('Bloqueio removido.');
      renderAll();
    };

    row.append(info, remove);
    root.append(row);
  }

  if (!root.children.length) {
    root.className = 'empty';
    root.textContent = viewMode === 'week'
      ? 'Sem consultas ou bloqueios nesta semana.'
      : 'Sem consultas ou bloqueios neste dia.';
  } else {
    root.className = '';
  }
}

function renderSession() {
  const root = $('sessionBar');
  root.innerHTML = '';
  if (!session) {
    const btn = document.createElement('button');
    btn.className = 'secondary';
    btn.textContent = 'Entrar / Cadastrar';
    btn.onclick = openAuth;
    root.append(btn);
  } else {
    const name = document.createElement('span');
    name.textContent = (session.role === 'staff' ? 'Recepção' : 'Olá, ' + session.name) + ' ';
    const btn = document.createElement('button');
    btn.className = 'secondary';
    btn.textContent = 'Sair';
    btn.onclick = () => {
      session = null;
      releaseTempHold(false);
      notice('Você saiu da sessão.');
      renderAll();
    };
    root.append(name, btn);
  }

  $('gestao').classList.toggle('hidden', session?.role !== 'staff');
  $('navGestao').classList.toggle('hidden', session?.role !== 'staff');
}

function renderAll() {
  renderSession();
  renderSlots();
  renderAppointments();
  renderProfile();
  renderAdmin();
}

function openAuth() {
  $('authDialog').showModal();
  $('authError').classList.add('hidden');
}

function setMode(value) {
  registerMode = value;
  $('tabLogin').classList.toggle('selected', !value);
  $('tabRegister').classList.toggle('selected', value);
  $('registerFields').classList.toggle('hidden', !value);
  $('consentWrap').classList.toggle('hidden', !value);
  $('authSubmit').textContent = value ? 'Criar conta' : 'Entrar';
  $('password').autocomplete = value ? 'new-password' : 'current-password';
  $('authError').classList.add('hidden');
}

function authError(msg) {
  $('authError').textContent = msg;
  $('authError').classList.remove('hidden');
}

async function submitAuth(e) {
  e.preventDefault();
  const email = $('email').value.trim().toLowerCase();
  const password = $('password').value;

  if (password.length < 6) {
    authError('A senha precisa ter pelo menos 6 caracteres.');
    return;
  }

  const submit = $('authSubmit');
  submit.disabled = true;

  try {
    if (registerMode) {
      const name = $('fullName').value.trim();
      if (!name) {
        authError('Preencha o nome completo.');
        return;
      }
      if (!validCpf($('cpf').value)) {
        authError('CPF inválido. Use apenas dados fictícios para este teste.');
        return;
      }
      if (!$('consent').checked) {
        authError('É necessário aceitar o termo da demonstração (LGPD).');
        return;
      }
      if (data.users.some(u => u.email === email) || email === 'recepcao@demo.local') {
        authError('Este e-mail já foi cadastrado.');
        return;
      }
      const salt = pbkdf2Salt();
      const hash = await derive(password, salt);
      data.users.push({ name, email, salt, hash, consentAt: new Date().toISOString() });
      save();
      session = { role: 'patient', email, name };
    } else if (email === 'recepcao@demo.local' && password === 'Demo123!') {
      session = { role: 'staff', email, name: 'Recepção' };
      lastStaffActivity = Date.now();
      releaseTempHold(false);
    } else {
      const user = data.users.find(u => u.email === email);
      if (!user || (await derive(password, user.salt)) !== user.hash) {
        authError('E-mail ou senha incorretos.');
        return;
      }
      session = { role: 'patient', email, name: user.name };
    }

    $('authDialog').close();
    $('authForm').reset();
    notice('Acesso realizado com sucesso.');
    renderAll();

    if (pending && session.role === 'patient') {
      const p = pending;
      pending = null;
      book(p.dentist, p.day, p.time, true);
    }
  } catch (err) {
    authError(err.message || 'Falha ao autenticar.');
  } finally {
    submit.disabled = false;
  }
}

async function submitProfile(e) {
  e.preventDefault();
  if (!session || session.role !== 'patient') return;

  const name = $('profileName').value.trim();
  const newPassword = $('profilePassword').value;

  if (!name) {
    notice('O nome completo não pode ficar em branco.', true);
    return;
  }

  const user = data.users.find(u => u.email === session.email);
  if (!user) return;

  try {
    user.name = name;
    if (newPassword) {
      if (newPassword.length < 6) {
        notice('A nova senha precisa ter pelo menos 6 caracteres.', true);
        return;
      }
      const salt = pbkdf2Salt();
      user.salt = salt;
      user.hash = await derive(newPassword, salt);
    }
    session.name = name;
    save();
    notice('Perfil atualizado com sucesso.');
    renderAll();
  } catch (err) {
    notice(err.message || 'Não foi possível atualizar a senha.', true);
  }
}

function deleteAccountLgpd() {
  if (!session || session.role !== 'patient') return;
  const ok = confirm(
    'Deseja realmente excluir sua conta e todos os seus dados (cadastro e consultas) deste navegador, conforme a LGPD? Esta ação não pode ser desfeita.'
  );
  if (!ok) return;

  const targetEmail = session.email;
  data.users = data.users.filter(u => u.email !== targetEmail);
  data.appointments = data.appointments.filter(a => a.user !== targetEmail);
  releaseTempHold(false);
  session = null;
  save();
  notice('Sua conta e todos os seus dados pessoais foram excluídos definitivamente.');
  renderAll();
}

function submitReschedule(e) {
  e.preventDefault();
  const appointment = data.appointments.find(a => a.id === reschedulingId);
  if (!appointment) {
    $('rescheduleDialog').close();
    return;
  }

  const newDate = $('rescheduleDate').value;
  const newTime = $('rescheduleTime').value;

  if (!newDate || !newTime || !free(appointment.dentist, newDate, newTime, appointment.id)) {
    $('rescheduleError').textContent = 'Selecione uma data e um horário disponíveis.';
    $('rescheduleError').classList.remove('hidden');
    return;
  }

  appointment.day = newDate;
  appointment.time = newTime;
  save();
  reschedulingId = null;
  $('rescheduleDialog').close();
  notice('Consulta remarcada com sucesso!');
  renderAll();
}

function init() {
  const s = $('specialty');
  for (const spec of SPECIALTIES) {
    const o = document.createElement('option');
    o.value = o.textContent = spec;
    s.append(o);
  }

  for (const d of DENTISTS) {
    const o = document.createElement('option');
    o.value = d.id;
    o.textContent = d.name;
    $('adminDentist').append(o);
  }

  for (const t of TIMES) {
    const o = document.createElement('option');
    o.value = o.textContent = t;
    $('adminTime').append(o);
  }

  for (const id of ['date', 'adminDate']) {
    $(id).min = isoToday();
    $(id).value = isoToday();
  }

  s.onchange = updateDentists;
  $('dentist').onchange = renderSlots;
  $('date').onchange = renderSlots;
  $('adminView').onchange = renderAdmin;
  $('adminDate').onchange = renderAdmin;
  $('adminDentist').onchange = renderAdmin;

  $('blockBtn').onclick = () => {
    const dentist = $('adminDentist').value;
    const day = $('adminDate').value;
    const time = $('adminTime').value;
    const reason = $('blockReason').value.trim() || 'Bloqueio administrativo';

    if (dateTime(day, time) <= new Date()) {
      notice('Selecione um horário futuro.', true);
      return;
    }
    if (data.appointments.some(a => a.dentist === dentist && a.day === day && a.time === time && a.status === 'Agendada')) {
      notice('Há uma consulta marcada. Cancele a consulta antes de bloquear.', true);
      return;
    }
    if (data.blocks.some(b => b.dentist === dentist && b.day === day && b.time === time)) {
      notice('Horário já bloqueado.', true);
      return;
    }

    data.blocks.push({ dentist, day, time, reason });
    $('blockReason').value = '';
    save();
    notice('Horário bloqueado com sucesso.');
    renderAll();
  };

  $('tabLogin').onclick = () => setMode(false);
  $('tabRegister').onclick = () => setMode(true);
  $('authForm').onsubmit = submitAuth;
  $('authDialog').addEventListener('close', () => {
    if (!session && data.tempHold) {
      releaseTempHold(true);
      renderSlots();
    }
  });

  $('profileForm').onsubmit = submitProfile;
  $('deleteAccountBtn').onclick = deleteAccountLgpd;

  $('rescheduleDate').onchange = () => {
    const appointment = data.appointments.find(a => a.id === reschedulingId);
    if (appointment) populateRescheduleTimes(appointment, $('rescheduleDate').value);
  };
  $('rescheduleForm').onsubmit = submitReschedule;

  for (const evt of ['click', 'keydown', 'mousemove', 'touchstart']) {
    document.addEventListener(evt, () => {
      if (session?.role === 'staff') lastStaffActivity = Date.now();
    }, { passive: true });
  }

  setInterval(() => {
    if (cleanExpiredHold(true)) {
      renderSlots();
    }
    if (session?.role === 'staff' && Date.now() - lastStaffActivity >= STAFF_TIMEOUT_MS) {
      session = null;
      notice('Sessão da gestão interna expirada após 30 minutos de inatividade.', true);
      renderAll();
    }
  }, 10000);

  renderAll();
}

init();