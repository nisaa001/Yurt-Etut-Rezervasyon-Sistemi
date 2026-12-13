(function (global) {
  'use strict';

  const STORAGE_KEY = 'yurt_etut_rezervasyon_v1';

  const DEFAULT_CLEANING_RULE = {
    startHour: 1,
    endHour: 2,
    label: '01:00 - 02:00',
    description: 'Yükseköğrenim Yurtları Yönergesi gereği her gece genel temizlik nedeniyle kapalıdır.'
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function createInitialState() {
    const dates = global.YurtData.buildDateWindow();
    const todayIso = dates[0].iso;

    return {
      version: 1,
      currentUser: null,
      authSecurity: {}, // { [username]: { failedAttempts: number, lockedUntil: number|null } }
      halls: clone(global.YurtData.INITIAL_HALLS),
      reservations: global.YurtData.buildSeedReservations(todayIso),
      closures: [], // Zamanlı salon/masa kapatma kuralları
      notifications: [
        {
          id: 'notif-welcome',
          userId: 'stu-1',
          type: 'info',
          title: 'Hoş Geldin! · Günlük 4 Saat Kota',
          message: 'Tek seferde en fazla 2 saat, günde toplam 4 saat etüt masası rezerve edebilirsin.',
          createdAt: Date.now() - 3600 * 1000,
          read: false
        }
      ],
      auditLogs: [
        {
          id: 'log-1',
          time: Date.now() - 1800 * 1000,
          actor: 'Sistem',
          type: 'rule',
          message: 'Gece temizlik kuralı (01:00 - 02:00) tüm salonlar için aktif.'
        },
        {
          id: 'log-2',
          time: Date.now() - 900 * 1000,
          actor: 'Yurt Görevlisi',
          type: 'maintenance',
          message: 'A Blok 1. Kat · M21 numaralı masa bakım nedeniyle kapatıldı.'
        }
      ],
      cleaningRule: clone(DEFAULT_CLEANING_RULE),
      ui: {
        studentTab: 'home', // 'home' | 'appointments' | 'profile'
        bookingStep: 'halls', // 'halls' | 'datetime' | 'desks' | 'confirm'
        selectedHallId: 'hall-a1',
        selectedDate: todayIso,
        selectedStartHour: 19,
        selectedDuration: 2,
        onlyOutlets: false,
        deskViewMode: 'floorplan', // 'floorplan' | 'grid'
        selectedDeskId: null,
        bookingConflictError: false,
        simulateRaceConflict: false,
        adminTab: 'overview', // 'overview' | 'halls' | 'closures' | 'sessions' | 'logs'
        adminSelectedHallId: 'hall-a1',
        adminDeskViewMode: 'floorplan',
        adminSelectedDeskId: null
      }
    };
  }

  let state = loadState();
  const listeners = new Set();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.halls)) {
        return createInitialState();
      }
      // Tarih penceresi güncel güne kaymışsa varsayılan seçili tarihi geçerli tut
      const dates = global.YurtData.buildDateWindow();
      const validDates = new Set(dates.map(d => d.iso));
      if (!validDates.has(parsed.ui?.selectedDate)) {
        parsed.ui.selectedDate = dates[0].iso;
      }
      return parsed;
    } catch (e) {
      return createInitialState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Depolama doluysa sessiz geç
    }
  }

  function notify() {
    saveState();
    listeners.forEach(fn => fn(state));
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getState() {
    return state;
  }

  function resetDemo() {
    const prevUser = state.currentUser;
    state = createInitialState();
    state.currentUser = prevUser;
    notify();
  }

  function updateUI(patch) {
    state.ui = { ...state.ui, ...patch };
    notify();
  }

  // Saat aralığı çakışma kontrolü (00:00 ertesi gece yarısı sırası: 09..23, 00 -> 24)
  function normalizeHour(h) {
    if (h === 0) return 24;
    if (h === 1) return 25;
    return h;
  }

  function hoursOverlap(startA, durA, startB, durB) {
    const a1 = normalizeHour(startA);
    const a2 = a1 + durA;
    const b1 = normalizeHour(startB);
    const b2 = b1 + durB;
    return a1 < b2 && b1 < a2;
  }

  function formatHourRange(startHour, duration) {
    const endHour = (startHour + duration) % 24;
    const s = String(startHour).padStart(2, '0') + ':00';
    const e = String(endHour).padStart(2, '0') + ':00';
    return `${s} - ${e}`;
  }

  function isSlotBlockedByCleaning(startHour, duration) {
    if (!state.cleaningRule) return false;
    const a1 = normalizeHour(startHour);
    const a2 = a1 + duration;
    const c1 = normalizeHour(state.cleaningRule.startHour);
    const c2 = c1 + 1;
    return a1 < c2 && c1 < a2;
  }

  // Giriş ve FO-05 (5 hatalı denemede 15 dk kilitleme)
  function login(username, password) {
    const cleanUser = String(username || '').trim();
    const now = Date.now();
    const sec = state.authSecurity[cleanUser] || { failedAttempts: 0, lockedUntil: null };

    if (sec.lockedUntil && sec.lockedUntil > now) {
      return {
        ok: false,
        locked: true,
        lockedUntil: sec.lockedUntil,
        message: 'Hesabınız 15 dakika süreyle kilitlendi.'
      };
    } else if (sec.lockedUntil && sec.lockedUntil <= now) {
      sec.failedAttempts = 0;
      sec.lockedUntil = null;
    }

    const found = global.YurtData.DEMO_USERS.find(
      u => u.username.toLowerCase() === cleanUser.toLowerCase() && u.password === password
    );

    if (!found) {
      sec.failedAttempts += 1;
      if (sec.failedAttempts >= 5) {
        sec.lockedUntil = now + 15 * 60 * 1000;
        state.authSecurity[cleanUser] = sec;
        addAuditLog('Güvenlik', 'security', `"${cleanUser}" hesabı 5 hatalı deneme nedeniyle 15 dk kilitlendi (FO-05).`);
        notify();
        return {
          ok: false,
          locked: true,
          lockedUntil: sec.lockedUntil,
          message: 'Hesabınız 15 dakika süreyle kilitlendi.'
        };
      }
      state.authSecurity[cleanUser] = sec;
      notify();
      const remaining = 5 - sec.failedAttempts;
      return {
        ok: false,
        locked: false,
        remainingAttempts: remaining,
        message: `Hatalı şifre. Kalan deneme hakkı: ${remaining}`
      };
    }

    // Başarılı giriş
    state.authSecurity[cleanUser] = { failedAttempts: 0, lockedUntil: null };
    state.currentUser = clone(found);
    if (found.role === 'student') {
      state.ui.studentTab = 'home';
      state.ui.bookingStep = 'halls';
    } else {
      state.ui.adminTab = 'overview';
    }
    addAuditLog(found.name, 'auth', `${found.role === 'admin' ? 'Yurt Görevlisi' : 'Öğrenci'} sisteme giriş yaptı.`);
    notify();
    return { ok: true, user: state.currentUser };
  }

  function logout() {
    state.currentUser = null;
    notify();
  }

  function getAuthLockStatus(username) {
    const sec = state.authSecurity[String(username || '').trim()];
    if (!sec) return { locked: false, remainingAttempts: 5 };
    if (sec.lockedUntil && sec.lockedUntil > Date.now()) {
      return { locked: true, lockedUntil: sec.lockedUntil };
    }
    return { locked: false, remainingAttempts: Math.max(0, 5 - sec.failedAttempts) };
  }

  // Günlük kota hesabı (SG-03: günde en fazla 4 saat)
  function getStudentUsedHours(studentId, dateIso) {
    return state.reservations
      .filter(r =>
        r.studentId === studentId &&
        r.date === dateIso &&
        ['pending_checkin', 'checked_in', 'on_break', 'completed'].includes(r.status)
      )
      .reduce((sum, r) => sum + r.duration, 0);
  }

  function getStudentRemainingHours(studentId, dateIso) {
    return Math.max(0, 4 - getStudentUsedHours(studentId, dateIso));
  }

  // Belirli tarih ve saat aralığı için masa durumunu hesapla
  function getDeskStatusForSlot(hallId, deskId, dateIso, startHour, duration) {
    const hall = state.halls.find(h => h.id === hallId);
    if (!hall) return { status: 'closed', reason: 'Salon bulunamadı' };
    const desk = hall.desks.find(d => d.id === deskId);
    if (!desk) return { status: 'closed', reason: 'Masa bulunamadı' };

    if (hall.maintenanceClosed) {
      return { status: 'closed', reason: hall.maintenanceReason || 'Salon bakımda / kapalı' };
    }
    if (desk.maintenanceClosed) {
      return { status: 'closed', reason: desk.maintenanceReason || 'Masa arızalı / kapalı' };
    }
    if (isSlotBlockedByCleaning(startHour, duration)) {
      return { status: 'closed', reason: 'Gece temizlik saati (01:00 - 02:00)' };
    }

    // Zamanlanmış kapatma kontrolü (SG-05)
    const closure = state.closures.find(c =>
      c.date === dateIso &&
      c.hallId === hallId &&
      (c.targetType === 'hall' || c.deskId === deskId) &&
      hoursOverlap(startHour, duration, c.startHour, c.duration)
    );
    if (closure) {
      return { status: 'closed', reason: closure.reason || 'Görevli tarafından kapatıldı' };
    }

    // Aktif rezervasyon çakışması
    const res = state.reservations.find(r =>
      r.hallId === hallId &&
      r.deskId === deskId &&
      r.date === dateIso &&
      ['pending_checkin', 'checked_in', 'on_break'].includes(r.status) &&
      hoursOverlap(startHour, duration, r.startHour, r.duration)
    );

    if (res) {
      if (res.status === 'on_break') {
        return { status: 'on_break', reservation: res };
      }
      return { status: 'occupied', reservation: res };
    }

    return { status: 'available' };
  }

  // Salon özet istatistiği (seçili tarih/saat ya da varsayılan 19:00-21:00 için)
  function getHallSummary(hallId, dateIso, startHour, duration) {
    const hall = state.halls.find(h => h.id === hallId);
    if (!hall) return { total: 0, available: 0, occupied: 0, onBreak: 0, closed: 0 };
    let available = 0;
    let occupied = 0;
    let onBreak = 0;
    let closed = 0;

    hall.desks.forEach(d => {
      const s = getDeskStatusForSlot(hallId, d.id, dateIso, startHour, duration);
      if (s.status === 'available') available++;
      else if (s.status === 'on_break') onBreak++;
      else if (s.status === 'closed') closed++;
      else occupied++;
    });

    return {
      total: hall.desks.length,
      available,
      occupied,
      onBreak,
      closed,
      busyTotal: occupied + onBreak + closed
    };
  }

  // Rezervasyon oluşturma (SG-01, SG-03, SG-07, Alan Gereksinimi 1 & 2)
  function createReservation({ hallId, deskId, date, startHour, duration }) {
    const user = state.currentUser;
    if (!user || user.role !== 'student') {
      return { ok: false, message: 'Lütfen öğrenci hesabıyla giriş yapın.' };
    }

    if (duration < 1 || duration > 2) {
      return { ok: false, message: 'Tek seferde en fazla 2 saat rezervasyon yapılabilir.' };
    }

    if (isSlotBlockedByCleaning(startHour, duration)) {
      return { ok: false, message: '01:00 - 02:00 genel temizlik saatinde rezervasyon alınamaz.' };
    }

    const remaining = getStudentRemainingHours(user.id, date);
    if (remaining < duration) {
      return {
        ok: false,
        code: 'QUOTA_EXCEEDED',
        message: `Günlük 4 saatlik hakkın yetersiz. Kalan hakkın: ${remaining} saat.`
      };
    }

    // Alan Gereksinimi 2: Aynı öğrenci aynı saatte birden fazla masaya rezervasyon yapamaz
    const studentOverlap = state.reservations.find(r =>
      r.studentId === user.id &&
      r.date === date &&
      ['pending_checkin', 'checked_in', 'on_break'].includes(r.status) &&
      hoursOverlap(startHour, duration, r.startHour, r.duration)
    );
    if (studentOverlap) {
      return {
        ok: false,
        message: `Bu saat aralığında zaten ${studentOverlap.deskCode} masası için aktif randevunuz var.`
      };
    }

    // Demo çakışma simülasyonu açık ise (Figma 08b-Randevu-Hata 1)
    if (state.ui.simulateRaceConflict) {
      const now = Date.now();
      const hall = state.halls.find(h => h.id === hallId);
      const desk = hall?.desks.find(d => d.id === deskId);
      state.reservations.push({
        id: `res-race-${now}`,
        hallId,
        deskId,
        deskCode: desk ? desk.code : 'M18',
        studentId: 'other-race',
        studentNo: '240719999',
        date,
        startHour,
        duration,
        status: 'pending_checkin',
        createdAt: now,
        checkinDeadlineAt: now + 15 * 60 * 1000,
        checkedInAt: null,
        sessionEndAt: now + duration * 60 * 60 * 1000,
        breakUsed: false,
        breakStartedAt: null,
        breakDeadlineAt: null
      });
      state.ui.simulateRaceConflict = false;
      state.ui.bookingConflictError = true;
      addAuditLog('Sistem', 'conflict', `${desk?.code || deskId} masası eşzamanlı istek nedeniyle başka öğrenciye atandı.`);
      notify();
      return {
        ok: false,
        code: 'RACE_CONFLICT',
        message: 'Bu masa az önce başkası tarafından alındı. Lütfen başka bir masa seç.'
      };
    }

    const slotStatus = getDeskStatusForSlot(hallId, deskId, date, startHour, duration);
    if (slotStatus.status !== 'available') {
      state.ui.bookingConflictError = true;
      notify();
      return {
        ok: false,
        code: 'RACE_CONFLICT',
        message: 'Bu masa az önce başkası tarafından alındı veya kapatıldı. Lütfen başka bir masa seç.'
      };
    }

    const hall = state.halls.find(h => h.id === hallId);
    const desk = hall.desks.find(d => d.id === deskId);
    const now = Date.now();

    const reservation = {
      id: `res-${now}-${Math.floor(Math.random() * 1000)}`,
      hallId,
      hallName: hall.name,
      deskId,
      deskCode: desk.code,
      hasOutlet: desk.hasOutlet,
      studentId: user.id,
      studentNo: user.studentNo,
      date,
      startHour,
      duration,
      status: 'pending_checkin', // Onay bekliyor (15 dk check-in penceresi)
      createdAt: now,
      checkinDeadlineAt: now + 15 * 60 * 1000,
      checkedInAt: null,
      sessionEndAt: now + duration * 60 * 60 * 1000,
      breakUsed: false,
      breakStartedAt: null,
      breakDeadlineAt: null
    };

    state.reservations.unshift(reservation);
    state.ui.bookingConflictError = false;
    state.ui.selectedDeskId = null;
    state.ui.studentTab = 'appointments';
    state.ui.bookingStep = 'halls';

    // SG-07: Hatırlatma bildirimi (demo akışında bilgilendirme)
    pushNotification(
      user.id,
      'reminder',
      'Randevu Oluşturuldu · Hatırlatma Aktif',
      `${hall.name} · Masa ${desk.code} (${formatHourRange(startHour, duration)}) için randevun onaylandı. Randevu başlangıcından 15 dk önce hatırlatma gönderilir.`
    );
    addAuditLog(user.name, 'booking', `${hall.shortName} · Masa ${desk.code} (${formatHourRange(startHour, duration)}) rezerve edildi.`);
    notify();

    return { ok: true, reservation };
  }

  // Check-in (SG-02)
  function checkInReservation(resId) {
    const res = state.reservations.find(r => r.id === resId);
    if (!res || res.status !== 'pending_checkin') return { ok: false };
    const now = Date.now();
    res.status = 'checked_in';
    res.checkedInAt = now;
    res.sessionEndAt = now + res.duration * 60 * 60 * 1000;
    addAuditLog(state.currentUser?.name || 'Öğrenci', 'checkin', `Masa ${res.deskCode} için kullanım onayı (check-in) verildi.`);
    notify();
    return { ok: true };
  }

  // Öğrenci tarafından iptal (SG-02)
  function cancelReservation(resId) {
    const res = state.reservations.find(r => r.id === resId);
    if (!res) return { ok: false };
    if (!['pending_checkin', 'checked_in', 'on_break'].includes(res.status)) return { ok: false };

    const wasCheckedIn = res.status === 'checked_in' || res.status === 'on_break';
    res.status = wasCheckedIn ? 'completed' : 'cancelled_by_student';
    res.endedAt = Date.now();
    addAuditLog(
      state.currentUser?.name || 'Öğrenci',
      'cancel',
      wasCheckedIn
        ? `Masa ${res.deskCode} oturumu erken sonlandırıldı.`
        : `Masa ${res.deskCode} randevusu iptal edildi.`
    );
    notify();
    return { ok: true };
  }

  // Mola başlat (SG-04: 30 dk tek mola hakkı)
  function startBreak(resId) {
    const res = state.reservations.find(r => r.id === resId);
    if (!res || res.status !== 'checked_in') return { ok: false };
    if (res.breakUsed) {
      return { ok: false, message: 'Bu oturumda mola hakkınızı zaten kullandınız.' };
    }
    const now = Date.now();
    res.status = 'on_break';
    res.breakUsed = true;
    res.breakStartedAt = now;
    res.breakDeadlineAt = now + 30 * 60 * 1000;
    addAuditLog(state.currentUser?.name || 'Öğrenci', 'break', `Masa ${res.deskCode} için 30 dakikalık mola başlatıldı.`);
    notify();
    return { ok: true };
  }

  // Molayı bitir (SG-04)
  function endBreak(resId) {
    const res = state.reservations.find(r => r.id === resId);
    if (!res || res.status !== 'on_break') return { ok: false };
    res.status = 'checked_in';
    res.breakDeadlineAt = null;
    addAuditLog(state.currentUser?.name || 'Öğrenci', 'break', `Masa ${res.deskCode} moladan dönülerek oturuma devam edildi.`);
    notify();
    return { ok: true };
  }

  // Zamanlayıcı & Lazy Evaluation (SG-02: 15 dk check-in, SG-04: 30 dk mola)
  function processExpirations() {
    const now = Date.now();
    let changed = false;

    state.reservations.forEach(res => {
      if (res.isSeed) return; // Demo tohum verileri sabit kalsın

      if (res.status === 'pending_checkin' && res.checkinDeadlineAt && now >= res.checkinDeadlineAt) {
        res.status = 'auto_cancelled';
        res.endedAt = now;
        changed = true;
        pushNotification(
          res.studentId,
          'warning',
          'Randevu Otomatik İptal Edildi (SG-02)',
          `Masa ${res.deskCode} için 15 dakikalık check-in süresi dolduğundan randevunuz iptal edildi ve masa boşa çıkarıldı.`
        );
        addAuditLog('Otomatik Zamanlayıcı', 'auto_cancel', `Masa ${res.deskCode} 15 dk içinde onaylanmadığı için otomatik iptal edildi.`);
      } else if (res.status === 'on_break' && res.breakDeadlineAt && now >= res.breakDeadlineAt) {
        res.status = 'completed_break_timeout';
        res.endedAt = now;
        changed = true;
        pushNotification(
          res.studentId,
          'warning',
          'Mola Süresi Doldu · Oturum Sonlandı (SG-04)',
          `Masa ${res.deskCode} için 30 dakikalık mola süresinde dönüş yapılmadığı için oturumunuz sonlandırıldı.`
        );
        addAuditLog('Otomatik Zamanlayıcı', 'break_timeout', `Masa ${res.deskCode} 30 dk mola süresi aşıldığı için boşa çıkarıldı.`);
      } else if (res.status === 'checked_in' && res.sessionEndAt && now >= res.sessionEndAt) {
        res.status = 'completed';
        res.endedAt = now;
        changed = true;
        addAuditLog('Sistem', 'complete', `Masa ${res.deskCode} çalışma süresi tamamlandı.`);
      }
    });

    if (changed) notify();
    return changed;
  }

  // Demo için tek tıkla süre sonunu tetikleme
  function simulateTimeoutForReservation(resId) {
    const res = state.reservations.find(r => r.id === resId);
    if (!res) return false;
    const now = Date.now();
    if (res.status === 'pending_checkin') {
      res.checkinDeadlineAt = now - 1000;
    } else if (res.status === 'on_break') {
      res.breakDeadlineAt = now - 1000;
    } else if (res.status === 'checked_in') {
      res.sessionEndAt = now - 1000;
    }
    return processExpirations();
  }

  // Admin: Masa bakım / priz durumu yönetimi (KG-03, SG-05)
  function toggleDeskMaintenance(hallId, deskId, reason) {
    const hall = state.halls.find(h => h.id === hallId);
    const desk = hall?.desks.find(d => d.id === deskId);
    if (!desk) return { ok: false };

    desk.maintenanceClosed = !desk.maintenanceClosed;
    desk.maintenanceReason = desk.maintenanceClosed ? (reason || 'Görevli tarafından bakıma alındı') : '';

    let cancelledCount = 0;
    if (desk.maintenanceClosed) {
      cancelledCount = cancelOverlappingReservations(
        r => r.hallId === hallId && r.deskId === deskId,
        `Masa ${desk.code} yurt görevlisi tarafından bakıma kapatıldığı için randevunuz iptal edildi.`
      );
      addAuditLog('Yurt Görevlisi', 'maintenance', `${hall.shortName} · Masa ${desk.code} kapatıldı (${desk.maintenanceReason}). ${cancelledCount > 0 ? cancelledCount + ' randevu iptal edildi.' : ''}`);
    } else {
      addAuditLog('Yurt Görevlisi', 'maintenance', `${hall.shortName} · Masa ${desk.code} tekrar kullanıma açıldı.`);
    }

    notify();
    return { ok: true, closed: desk.maintenanceClosed, cancelledCount };
  }

  function toggleDeskOutlet(hallId, deskId) {
    const hall = state.halls.find(h => h.id === hallId);
    const desk = hall?.desks.find(d => d.id === deskId);
    if (!desk) return false;
    desk.hasOutlet = !desk.hasOutlet;
    addAuditLog('Yurt Görevlisi', 'desk_edit', `${hall.shortName} · Masa ${desk.code} priz durumu "${desk.hasOutlet ? 'Prizli' : 'Prizsiz'}" olarak güncellendi.`);
    notify();
    return true;
  }

  // Admin: Salon anlık kapat / aç
  function toggleHallMaintenance(hallId, reason) {
    const hall = state.halls.find(h => h.id === hallId);
    if (!hall) return { ok: false };
    hall.maintenanceClosed = !hall.maintenanceClosed;
    hall.maintenanceReason = hall.maintenanceClosed ? (reason || 'Temizlik / Bakım nedeniyle kapalı') : '';

    let cancelledCount = 0;
    if (hall.maintenanceClosed) {
      cancelledCount = cancelOverlappingReservations(
        r => r.hallId === hallId,
        `${hall.name} temizlik/bakım nedeniyle kapatıldığı için randevunuz iptal edildi.`
      );
      addAuditLog('Yurt Görevlisi', 'hall_close', `${hall.name} anlık olarak kapatıldı. ${cancelledCount} randevu iptal edildi.`);
    } else {
      addAuditLog('Yurt Görevlisi', 'hall_open', `${hall.name} tekrar rezervasyona açıldı.`);
    }
    notify();
    return { ok: true, closed: hall.maintenanceClosed, cancelledCount };
  }

  // Admin: Tarih & Saat aralıklı salon/masa kapatma (SG-05)
  function addScheduledClosure({ targetType, hallId, deskId, date, startHour, duration, reason }) {
    const hall = state.halls.find(h => h.id === hallId);
    if (!hall) return { ok: false };

    const closure = {
      id: `cls-${Date.now()}`,
      targetType, // 'hall' | 'desk'
      hallId,
      deskId: targetType === 'desk' ? deskId : null,
      date,
      startHour: Number(startHour),
      duration: Number(duration),
      reason: reason || 'Temizlik ve Bakım',
      createdAt: Date.now()
    };
    state.closures.unshift(closure);

    const desk = targetType === 'desk' ? hall.desks.find(d => d.id === deskId) : null;
    const label = targetType === 'hall' ? hall.name : `${hall.shortName} · Masa ${desk?.code || ''}`;
    const timeLabel = formatHourRange(closure.startHour, closure.duration);

    const cancelledCount = cancelOverlappingReservations(
      r =>
        r.hallId === hallId &&
        r.date === date &&
        (targetType === 'hall' || r.deskId === deskId) &&
        hoursOverlap(closure.startHour, closure.duration, r.startHour, r.duration),
      `${label} (${timeLabel}) görevli tarafından "${closure.reason}" nedeniyle kapatıldığı için randevunuz iptal edildi.`
    );

    addAuditLog('Yurt Görevlisi', 'closure', `${label} · ${date} ${timeLabel} kapatıldı (${closure.reason}). Etkilenen ${cancelledCount} randevu iptal edildi.`);
    notify();
    return { ok: true, closure, cancelledCount };
  }

  function removeClosure(closureId) {
    const idx = state.closures.findIndex(c => c.id === closureId);
    if (idx === -1) return false;
    const removed = state.closures[idx];
    state.closures.splice(idx, 1);
    const hall = state.halls.find(h => h.id === removed.hallId);
    addAuditLog('Yurt Görevlisi', 'closure_remove', `${hall?.shortName || ''} planlı kapatma kaydı kaldırıldı.`);
    notify();
    return true;
  }

  // Admin: Aktif öğrenci oturumunu sonlandır
  function adminForceEndReservation(resId) {
    const res = state.reservations.find(r => r.id === resId);
    if (!res) return false;
    res.status = 'cancelled_by_admin';
    res.endedAt = Date.now();
    pushNotification(
      res.studentId,
      'warning',
      'Oturum Görevli Tarafından Sonlandırıldı',
      `Masa ${res.deskCode} üzerindeki rezervasyonunuz yurt görevlisi tarafından sonlandırıldı.`
    );
    addAuditLog('Yurt Görevlisi', 'admin_end', `Masa ${res.deskCode} oturumu görevli tarafından sonlandırıldı.`);
    notify();
    return true;
  }

  function cancelOverlappingReservations(predicate, notifMessage) {
    let count = 0;
    state.reservations.forEach(r => {
      if (['pending_checkin', 'checked_in', 'on_break'].includes(r.status) && predicate(r)) {
        r.status = 'cancelled_by_admin';
        r.endedAt = Date.now();
        count++;
        if (!r.isSeed) {
          pushNotification(r.studentId, 'warning', 'Randevunuz İptal Edildi (SG-05)', notifMessage);
        }
      }
    });
    return count;
  }

  function pushNotification(userId, type, title, message) {
    state.notifications.unshift({
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId,
      type,
      title,
      message,
      createdAt: Date.now(),
      read: false
    });
  }

  function markNotificationsRead(userId) {
    let changed = false;
    state.notifications.forEach(n => {
      if (n.userId === userId && !n.read) {
        n.read = true;
        changed = true;
      }
    });
    if (changed) notify();
  }

  function addAuditLog(actor, type, message) {
    state.auditLogs.unshift({
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      time: Date.now(),
      actor,
      type,
      message
    });
    if (state.auditLogs.length > 50) state.auditLogs.length = 50;
  }

  global.YurtStore = {
    getState,
    subscribe,
    resetDemo,
    updateUI,
    login,
    logout,
    getAuthLockStatus,
    formatHourRange,
    isSlotBlockedByCleaning,
    getStudentUsedHours,
    getStudentRemainingHours,
    getDeskStatusForSlot,
    getHallSummary,
    createReservation,
    checkInReservation,
    cancelReservation,
    startBreak,
    endBreak,
    processExpirations,
    simulateTimeoutForReservation,
    toggleDeskMaintenance,
    toggleDeskOutlet,
    toggleHallMaintenance,
    addScheduledClosure,
    removeClosure,
    adminForceEndReservation,
    markNotificationsRead
  };
})(window);
