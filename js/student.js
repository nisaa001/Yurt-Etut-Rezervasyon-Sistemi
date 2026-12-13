(function (global) {
  'use strict';

  const { escapeHtml, renderDeskMap } = global.YurtFloorPlan;

  function formatCountdown(ms) {
    const clamped = Math.max(0, Math.floor(ms / 1000));
    const hrs = Math.floor(clamped / 3600);
    const mins = Math.floor((clamped % 3600) / 60);
    const secs = clamped % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function renderStepIndicator(currentStep) {
    const steps = [
      { id: 'halls', label: '1. Salon Seç' },
      { id: 'datetime', label: '2. Tarih & Saat' },
      { id: 'desks', label: '3. Masa Seç' },
      { id: 'confirm', label: '4. Onay' }
    ];
    const currentIdx = steps.findIndex(s => s.id === currentStep);
    return `
      <div class="step-bar" aria-label="Rezervasyon adımları">
        ${steps.map((s, idx) => {
          const cls = idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : '';
          return `<span class="step-pill ${cls}">${idx < currentIdx ? '✓ ' : ''}${s.label}</span>`;
        }).join('')}
      </div>
    `;
  }

  function renderStudentView(state) {
    const tab = state.ui.studentTab;
    if (tab === 'appointments') return renderAppointmentsTab(state);
    if (tab === 'profile') return renderProfileTab(state);
    return renderHomeBookingTab(state);
  }

  function renderHomeBookingTab(state) {
    const step = state.ui.bookingStep;
    const stepHtml = renderStepIndicator(step);
    if (step === 'datetime') return stepHtml + renderDateTimeStep(state);
    if (step === 'desks') return stepHtml + renderDeskSelectStep(state);
    if (step === 'confirm') return stepHtml + renderConfirmStep(state);
    return stepHtml + renderHallsStep(state);
  }

  function renderHallsStep(state) {
    const dates = global.YurtData.buildDateWindow();
    const dateIso = state.ui.selectedDate || dates[0].iso;
    const startHour = state.ui.selectedStartHour ?? 19;
    const duration = state.ui.selectedDuration ?? 2;

    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Etüt Salonları</h1>
          <p class="page-subtitle">Rezervasyon için bir salon seç · Anlık doluluk (${global.YurtStore.formatHourRange(startHour, duration)})</p>
        </div>
        <span class="kvkk-pill">🔒 KVKK Uyumlu · İsimler Gizli</span>
      </div>

      <div class="halls-grid">
        ${state.halls.map(hall => {
          const sum = global.YurtStore.getHallSummary(hall.id, dateIso, startHour, duration);
          const pct = sum.total > 0 ? Math.round((sum.busyTotal / sum.total) * 100) : 0;
          const isLow = sum.available <= 4 && !hall.maintenanceClosed;
          const badgeClass = hall.maintenanceClosed ? 'closed' : isLow ? 'low' : '';
          const badgeText = hall.maintenanceClosed ? 'Kapalı / Bakımda' : `${sum.available} boş`;
          const fillClass = hall.maintenanceClosed ? 'danger' : pct >= 85 ? 'danger' : '';

          return `
            <button
              type="button"
              class="hall-card ${hall.maintenanceClosed ? 'closed' : ''}"
              data-action="select-hall"
              data-hall-id="${hall.id}"
            >
              <div class="hall-card-top">
                <div>
                  <div class="hall-card-name">${escapeHtml(hall.name)}</div>
                  <div class="hall-card-count">${sum.busyTotal} / ${sum.total} masa dolu</div>
                </div>
                <span class="free-badge ${badgeClass}">${badgeText}</span>
              </div>

              <div class="progress-track">
                <div class="progress-fill ${fillClass}" style="width: ${pct}%"></div>
              </div>

              <p class="muted-note" style="margin:0;">${escapeHtml(hall.maintenanceClosed ? (hall.maintenanceReason || 'Görevli tarafından geçici olarak kapatıldı.') : hall.description)}</p>

              <div class="hall-meta-tags">
                <span class="meta-tag">⚡ ${hall.desks.filter(d => d.hasOutlet).length} prizli</span>
                <span class="meta-tag">🪟 ${escapeHtml(hall.hasVentilationNote)}</span>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderDateTimeStep(state) {
    const hall = state.halls.find(h => h.id === state.ui.selectedHallId) || state.halls[0];
    const dates = global.YurtData.buildDateWindow();
    const selectedDate = state.ui.selectedDate || dates[0].iso;
    const selectedHour = state.ui.selectedStartHour;
    const selectedDuration = state.ui.selectedDuration;

    const remainingHours = global.YurtStore.getStudentRemainingHours(state.currentUser.id, selectedDate);
    const quotaExceeded = remainingHours === 0 || remainingHours < selectedDuration;

    return `
      <div class="narrow-panel">
        <div class="page-header">
          <div class="page-title-row">
            <button type="button" class="back-btn" data-action="goto-step" data-step="halls" aria-label="Geri">←</button>
            <div>
              <h1 class="page-title">Tarih ve Saat</h1>
              <p class="page-subtitle">Tek oturum en fazla 2 saat, günlük kota 4 saat</p>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="selected-hall-banner">
            <span>${escapeHtml(hall.name)}</span>
            <button type="button" class="btn btn-outline btn-sm" data-action="goto-step" data-step="halls">Değiştir</button>
          </div>

          ${hall.maintenanceClosed ? `
            <div class="alert-box danger">
              <strong>Bu salon şu anda bakımda/kapalı</strong>
              <p class="muted-note" style="margin:4px 0 0;">${escapeHtml(hall.maintenanceReason || 'Lütfen başka bir salon seçin.')}</p>
            </div>
          ` : ''}

          <p class="section-label">Tarih</p>
          <div class="date-strip">
            ${dates.map(d => `
              <button
                type="button"
                class="date-pill ${d.iso === selectedDate ? 'active' : ''}"
                data-action="select-date"
                data-date="${d.iso}"
              >
                <span>${d.shortDay}</span>
                <strong>${d.dayNum}</strong>
              </button>
            `).join('')}
          </div>

          <p class="section-label">Başlangıç saati</p>
          <div class="time-grid">
            ${global.YurtData.TIME_SLOTS.map(slot => {
              const isLocked = slot.cleaningLocked || global.YurtStore.isSlotBlockedByCleaning(slot.hour, selectedDuration);
              const isActive = selectedHour === slot.hour && !slot.cleaningLocked;
              return `
                <button
                  type="button"
                  class="time-pill ${isActive ? 'active' : ''} ${slot.cleaningLocked ? 'cleaning-locked' : ''}"
                  data-action="select-hour"
                  data-hour="${slot.hour}"
                  ${slot.cleaningLocked ? 'disabled title="01:00 - 02:00 Genel Temizlik Saati"' : ''}
                >
                  <span>${slot.label}</span>
                  ${slot.cleaningLocked ? '<small>Temizlik</small>' : isLocked ? '<small>01:00 çakışır</small>' : ''}
                </button>
              `;
            }).join('')}
          </div>

          <p class="section-label">Süre</p>
          <div class="duration-row">
            ${[1, 2].map(dur => `
              <button
                type="button"
                class="time-pill ${selectedDuration === dur ? 'active' : ''}"
                data-action="select-duration"
                data-duration="${dur}"
              >
                <span>${dur} saat</span>
              </button>
            `).join('')}
          </div>

          <div class="quota-box ${remainingHours === 0 ? 'exceeded' : ''}">
            <span>${remainingHours === 0 ? 'Günlük 4 saatlik hakkını doldurdun' : 'Bugün kalan hakkın'}</span>
            <strong>${remainingHours} saat</strong>
          </div>
          ${remainingHours === 0 ? '<p class="muted-note" style="color:#fca5a5; margin:-8px 0 14px;">Bugün için yeni randevu alamazsın. Diğer günlerden seçim yapabilirsin.</p>' : ''}
          ${remainingHours > 0 && remainingHours < selectedDuration ? `<p class="muted-note" style="color:#fde68a; margin:-8px 0 14px;">Kalan günlük hakkın ${remainingHours} saat olduğu için 1 saat seçmelisin.</p>` : ''}
          ${global.YurtStore.isSlotBlockedByCleaning(selectedHour, selectedDuration) ? '<p class="muted-note" style="color:#fca5a5; margin:-8px 0 14px;">Seçilen saat aralığı 01:00 - 02:00 temizlik saati ile çakışıyor.</p>' : ''}

          <button
            type="button"
            class="btn btn-primary btn-full"
            data-action="goto-step"
            data-step="desks"
            ${(quotaExceeded || hall.maintenanceClosed || global.YurtStore.isSlotBlockedByCleaning(selectedHour, selectedDuration)) ? 'disabled' : ''}
          >
            Masaları Göster
          </button>
        </div>
      </div>
    `;
  }

  function renderDeskSelectStep(state) {
    const hall = state.halls.find(h => h.id === state.ui.selectedHallId) || state.halls[0];
    const dates = global.YurtData.buildDateWindow();
    const dateObj = dates.find(d => d.iso === state.ui.selectedDate) || dates[0];
    const timeRange = global.YurtStore.formatHourRange(state.ui.selectedStartHour, state.ui.selectedDuration);

    const selectedDesk = hall.desks.find(d => d.id === state.ui.selectedDeskId) || null;
    const selectedDeskSlot = selectedDesk
      ? global.YurtStore.getDeskStatusForSlot(hall.id, selectedDesk.id, dateObj.iso, state.ui.selectedStartHour, state.ui.selectedDuration)
      : null;
    const isValidSelection = selectedDesk && selectedDeskSlot && selectedDeskSlot.status === 'available';

    return `
      <div class="page-header">
        <div class="page-title-row">
          <button type="button" class="back-btn" data-action="goto-step" data-step="datetime" aria-label="Geri">←</button>
          <div>
            <h1 class="page-title">Masa Seç</h1>
            <p class="page-subtitle">${escapeHtml(hall.name)} · ${dateObj.dayNum} ${dateObj.monthName} · ${timeRange}</p>
          </div>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-action="goto-step" data-step="datetime">Tarih / Saat Değiştir</button>
      </div>

      <div class="card">
        <div class="desk-toolbar">
          <div class="legend-row">
            <span class="legend-item"><span class="legend-dot free"></span>Boş</span>
            <span class="legend-item"><span class="legend-dot occupied"></span>Dolu</span>
            <span class="legend-item"><span class="legend-dot break"></span>Molada</span>
            <span class="legend-item"><span class="legend-dot closed"></span>Kapalı</span>
            <span class="legend-item"><span class="legend-dot selected"></span>Seçili</span>
            <span class="legend-item"><span style="color:var(--amber);">⚡</span>Prizli</span>
          </div>

          <div class="controls-cluster">
            <label class="toggle-switch-label">
              <span>Sadece prizli masalar</span>
              <input
                type="checkbox"
                class="toggle-switch-input"
                data-action="toggle-outlets"
                ${state.ui.onlyOutlets ? 'checked' : ''}
              />
              <span class="switch-track"></span>
            </label>

            <div class="view-mode-switch" role="group" aria-label="Görünüm modu">
              <button
                type="button"
                class="view-mode-btn ${state.ui.deskViewMode === 'floorplan' ? 'active' : ''}"
                data-action="set-desk-view"
                data-mode="floorplan"
              >
                🪑 Kat Planı
              </button>
              <button
                type="button"
                class="view-mode-btn ${state.ui.deskViewMode === 'grid' ? 'active' : ''}"
                data-action="set-desk-view"
                data-mode="grid"
              >
                ▦ Kartlar
              </button>
            </div>
          </div>
        </div>

        <div id="student-desk-map">
          ${renderDeskMap({
            hall,
            date: dateObj.iso,
            startHour: state.ui.selectedStartHour,
            duration: state.ui.selectedDuration,
            onlyOutlets: state.ui.onlyOutlets,
            viewMode: state.ui.deskViewMode,
            selectedDeskId: state.ui.selectedDeskId,
            isAdmin: false
          })}
        </div>

        <div class="selection-footer-bar">
          <div>
            <div style="font-size:0.78rem; color:var(--text-muted);">Seçili masa</div>
            ${isValidSelection ? `
              <strong style="font-size:1.05rem;">
                ${selectedDesk.code} · ${selectedDesk.hasOutlet ? '⚡ Prizli masa' : 'Prizsiz masa'} (${escapeHtml(selectedDesk.zone)})
              </strong>
            ` : `
              <strong style="font-size:0.96rem; color:var(--text-muted);">Lütfen yeşil (Boş) bir masa seçin</strong>
            `}
          </div>

          <button
            type="button"
            class="btn btn-primary"
            data-action="goto-step"
            data-step="confirm"
            ${!isValidSelection ? 'disabled' : ''}
          >
            Devam Et →
          </button>
        </div>
      </div>
    `;
  }

  function renderConfirmStep(state) {
    const hall = state.halls.find(h => h.id === state.ui.selectedHallId) || state.halls[0];
    const desk = hall.desks.find(d => d.id === state.ui.selectedDeskId);
    const dates = global.YurtData.buildDateWindow();
    const dateObj = dates.find(d => d.iso === state.ui.selectedDate) || dates[0];
    const timeRange = global.YurtStore.formatHourRange(state.ui.selectedStartHour, state.ui.selectedDuration);
    const remainingAfter = Math.max(
      0,
      global.YurtStore.getStudentRemainingHours(state.currentUser.id, dateObj.iso) - state.ui.selectedDuration
    );
    const hasError = state.ui.bookingConflictError;

    if (!desk && !hasError) {
      return renderDeskSelectStep(state);
    }

    return `
      <div class="narrow-panel">
        <div class="page-header">
          <div class="page-title-row">
            <button type="button" class="back-btn" data-action="goto-step" data-step="desks" aria-label="Geri">←</button>
            <div>
              <h1 class="page-title">Randevu Onayı</h1>
              <p class="page-subtitle">Bilgileri kontrol edip randevunu tamamla</p>
            </div>
          </div>
        </div>

        <div class="card">
          ${hasError ? `
            <div class="alert-box danger">
              <strong style="display:block; margin-bottom:4px;">Bu masa az önce başkası tarafından alındı</strong>
              <span class="muted-note">Lütfen başka bir masa seç.</span>
            </div>
          ` : ''}

          <div class="summary-row">
            <small>Salon</small>
            <strong>${escapeHtml(hall.name)}</strong>
          </div>
          <div class="summary-row">
            <small>Tarih</small>
            <strong>${escapeHtml(dateObj.labelLong)}</strong>
          </div>
          <div class="summary-row">
            <small>Saat</small>
            <strong>${timeRange} (${state.ui.selectedDuration} saat)</strong>
          </div>
          <div class="summary-row">
            <small>Masa</small>
            ${hasError ? `
              <strong style="color:#ff6b6b;">${desk ? desk.code : 'M18'} · Artık dolu</strong>
            ` : `
              <strong>${desk.code} · ${desk.hasOutlet ? '⚡ Prizli' : 'Prizsiz'} (${escapeHtml(desk.zone)})</strong>
            `}
          </div>

          ${!hasError ? `
            <div class="alert-box info" style="margin-top:14px;">
              <strong style="display:block; margin-bottom:4px;">Unutma</strong>
              <p class="muted-note" style="margin:0;">
                15 dakika içinde masada check-in yap. Gelmezsen randevun otomatik iptal olur.<br/>
                Bu randevudan sonra kalan hakkın: <strong>${remainingAfter} saat</strong>
              </p>
            </div>

            <label class="toggle-switch-label" style="width:100%; justify-content:space-between; margin-bottom:14px; border-style:dashed;">
              <span style="font-size:0.78rem; color:var(--text-muted);">Demo testi: Eşzamanlı çakışma hatası simüle et</span>
              <input
                type="checkbox"
                class="toggle-switch-input"
                data-action="toggle-race-sim"
                ${state.ui.simulateRaceConflict ? 'checked' : ''}
              />
              <span class="switch-track"></span>
            </label>

            <div class="card-stack">
              <button type="button" class="btn btn-outline btn-full" data-action="goto-step" data-step="desks">
                Masayı Değiştir
              </button>
              <button type="button" class="btn btn-primary btn-full" data-action="confirm-booking">
                Randevuyu Onayla
              </button>
            </div>
          ` : `
            <div style="margin-top:16px;">
              <button type="button" class="btn btn-primary btn-full" data-action="goto-step" data-step="desks">
                Başka Masa Seç
              </button>
            </div>
          `}
        </div>
      </div>
    `;
  }

  function renderAppointmentsTab(state) {
    const now = Date.now();
    const myRes = state.reservations.filter(r => r.studentId === state.currentUser.id);
    const activeRes = myRes.find(r => ['pending_checkin', 'checked_in', 'on_break'].includes(r.status));
    const historyRes = myRes.filter(r => !['pending_checkin', 'checked_in', 'on_break'].includes(r.status));

    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Randevularım</h1>
          <p class="page-subtitle">Aktif randevunu yönet, check-in yap veya mola başlat</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="new-booking-shortcut">+ Yeni Randevu</button>
      </div>

      <div class="appointments-grid">
        <div>
          ${activeRes ? renderActiveReservationCard(activeRes, now) : `
            <div class="card" style="text-align:center; padding:34px 20px;">
              <div style="font-size:2.1rem; margin-bottom:8px;">📅</div>
              <h3 style="margin:0 0 6px;">Aktif randevun bulunmuyor</h3>
              <p class="muted-note" style="margin:0 0 18px;">
                Ana sayfadan salon ve masa seçerek 4 adımda yeni randevu oluşturabilirsin.
              </p>
              <button type="button" class="btn btn-primary" data-action="new-booking-shortcut">
                Etüt Masası Seç
              </button>
            </div>
          `}
        </div>

        <div class="card">
          <h3 style="margin:0 0 12px; font-size:1.05rem;">Geçmiş & İptal Kayıtları</h3>
          ${historyRes.length === 0 ? `
            <p class="muted-note" style="margin:0;">Henüz tamamlanmış veya iptal edilmiş randevu kaydın yok.</p>
          ` : `
            <div class="card-stack">
              ${historyRes.slice(0, 6).map(r => {
                const statusInfo = mapHistoryStatus(r.status);
                return `
                  <div class="alert-box" style="margin:0; padding:12px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
                      <strong>${escapeHtml(r.hallName || 'Etüt Salonu')} · ${r.deskCode}</strong>
                      <span class="status-chip ${statusInfo.cls}">${statusInfo.label}</span>
                    </div>
                    <div class="muted-note">${r.date} · ${global.YurtStore.formatHourRange(r.startHour, r.duration)}</div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </div>
    `;
  }

  function renderActiveReservationCard(res, now) {
    const timeRange = global.YurtStore.formatHourRange(res.startHour, res.duration);
    const metaLine = `${res.date} · ${timeRange}`;
    const deskLine = `Masa ${res.deskCode} · ${res.hasOutlet ? 'Prizli' : 'Prizsiz'}`;

    if (res.status === 'pending_checkin') {
      const remMs = Math.max(0, res.checkinDeadlineAt - now);
      const pct = Math.min(100, Math.round((remMs / (15 * 60 * 1000)) * 100));
      return `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <span class="status-chip pending">Onay bekliyor</span>
            <span class="muted-note">SG-02 · 15 dk Check-in</span>
          </div>

          <h2 style="margin:0 0 4px; font-size:1.25rem;">${escapeHtml(res.hallName)}</h2>
          <div class="muted-note">${metaLine}</div>
          <div class="muted-note" style="font-weight:600; color:#fff; margin-top:2px;">${deskLine}</div>

          <div class="timer-display">
            <div class="timer-label">Check-in için kalan süre</div>
            <div class="timer-digits" data-countdown-target="${res.checkinDeadlineAt}" data-countdown-mode="ms">
              ${formatCountdown(remMs)}
            </div>
          </div>

          <div class="progress-track" style="margin-bottom:16px;">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>

          <div class="card-stack">
            <button type="button" class="btn btn-primary btn-full" data-action="checkin-res" data-res-id="${res.id}">
              Masadayım (Check-in)
            </button>
            <button type="button" class="btn btn-danger-outline btn-full" data-action="cancel-res" data-res-id="${res.id}">
              Randevuyu İptal Et
            </button>
          </div>

          <p class="muted-note" style="margin:12px 0 0; text-align:center;">
            Randevu saatinden sonraki 15 dakika içinde onay vermezsen randevun otomatik iptal olur.
          </p>

          <button type="button" class="btn btn-outline btn-sm btn-full" style="margin-top:12px; border-style:dashed;" data-action="demo-expire-res" data-res-id="${res.id}">
            ⏱ Demo: 15 dk süresini doldur (Otomatik İptal Testi)
          </button>
        </div>
      `;
    }

    if (res.status === 'checked_in') {
      const remMs = Math.max(0, res.sessionEndAt - now);
      const totalMs = res.duration * 60 * 60 * 1000;
      const pct = Math.min(100, Math.round((remMs / totalMs) * 100));
      return `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <span class="status-chip active">Masadasın</span>
            <span class="muted-note">Aktif Oturum</span>
          </div>

          <h2 style="margin:0 0 4px; font-size:1.25rem;">${escapeHtml(res.hallName)}</h2>
          <div class="muted-note">${metaLine}</div>
          <div class="muted-note" style="font-weight:600; color:#fff; margin-top:2px;">${deskLine}</div>

          <div class="timer-display">
            <div class="timer-label">Oturumun bitmesine kalan süre</div>
            <div class="timer-digits" data-countdown-target="${res.sessionEndAt}">
              ${formatCountdown(remMs)}
            </div>
          </div>

          <div class="progress-track" style="margin-bottom:14px;">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>

          <div class="quota-box" style="margin-bottom:14px;">
            <span>Mola hakkın</span>
            <strong>${res.breakUsed ? 'Kullanıldı (0 adet)' : '1 adet - 30 dk'}</strong>
          </div>

          <div class="card-stack">
            <button
              type="button"
              class="btn btn-primary btn-full"
              data-action="start-break"
              data-res-id="${res.id}"
              ${res.breakUsed ? 'disabled' : ''}
            >
              ${res.breakUsed ? 'Mola Hakkı Kullanıldı' : 'Mola Başlat'}
            </button>
            <button type="button" class="btn btn-outline btn-full" data-action="cancel-res" data-res-id="${res.id}">
              Oturumu Erken Bitir
            </button>
          </div>

          <p class="muted-note" style="margin:12px 0 0; text-align:center;">
            Mola başladığında masan 30 dakika boyunca 'Molada' görünür. Dönüş onayı vermezsen oturum sona erer.
          </p>
        </div>
      `;
    }

    // Moladasın (on_break)
    const remMs = Math.max(0, res.breakDeadlineAt - now);
    const pct = Math.min(100, Math.round((remMs / (30 * 60 * 1000)) * 100));
    return `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <span class="status-chip break">Moladasın</span>
          <span class="muted-note">SG-04 · 30 dk Mola</span>
        </div>

        <h2 style="margin:0 0 4px; font-size:1.25rem;">${escapeHtml(res.hallName)}</h2>
        <div class="muted-note">${metaLine}</div>
        <div class="muted-note" style="font-weight:600; color:#fff; margin-top:2px;">${deskLine}</div>

        <div class="timer-display">
          <div class="timer-label">Mola bitimine kalan süre</div>
          <div class="timer-digits" data-countdown-target="${res.breakDeadlineAt}">
            ${formatCountdown(remMs)}
          </div>
        </div>

        <div class="progress-track" style="margin-bottom:14px;">
          <div class="progress-fill cyan" style="width:${pct}%"></div>
        </div>

        <p class="muted-note" style="margin:0 0 12px; text-align:center;">
          Masan bu sürede 'Molada' görünür.
        </p>

        <button type="button" class="btn btn-primary btn-full" data-action="end-break" data-res-id="${res.id}">
          Döndüm (Molayı Bitir)
        </button>

        <p class="muted-note" style="margin:12px 0 0; text-align:center;">
          30 dakika sonunda dönüş onayı vermezsen oturumun sonlanır ve masa boşa çıkar.
        </p>

        <button type="button" class="btn btn-outline btn-sm btn-full" style="margin-top:12px; border-style:dashed;" data-action="demo-expire-res" data-res-id="${res.id}">
          ⏱ Demo: 30 dk mola süresini doldur (Otomatik Bitiş Testi)
        </button>
      </div>
    `;
  }

  function mapHistoryStatus(status) {
    switch (status) {
      case 'completed': return { label: 'Tamamlandı', cls: 'completed' };
      case 'cancelled_by_student': return { label: 'İptal Edildi', cls: 'cancelled' };
      case 'auto_cancelled': return { label: '15 dk Oto-İptal', cls: 'cancelled' };
      case 'completed_break_timeout': return { label: 'Mola Zaman Aşımı', cls: 'cancelled' };
      case 'cancelled_by_admin': return { label: 'Görevli İptali', cls: 'cancelled' };
      default: return { label: status, cls: 'completed' };
    }
  }

  function renderProfileTab(state) {
    const user = state.currentUser;
    const dates = global.YurtData.buildDateWindow();
    const todayIso = dates[0].iso;
    const used = global.YurtStore.getStudentUsedHours(user.id, todayIso);
    const remaining = Math.max(0, 4 - used);
    const pct = Math.min(100, Math.round((remaining / 4) * 100));

    return `
      <div class="narrow-panel">
        <div class="page-header">
          <div>
            <h1 class="page-title">Profil</h1>
            <p class="page-subtitle">Hesap bilgilerin ve günlük kota kullanımın</p>
          </div>
        </div>

        <div class="card card-stack">
          <div class="profile-user-row">
            <div class="avatar-circle">${escapeHtml(user.initials)}</div>
            <div>
              <strong style="font-size:1.15rem; display:block;">${escapeHtml(user.name)}</strong>
              <span class="muted-note">Öğrenci No: ${escapeHtml(user.studentNo)}</span><br/>
              <span class="muted-note">${escapeHtml(user.block || 'A Blok')}</span>
            </div>
          </div>

          <div class="alert-box" style="margin:0;">
            <div style="display:flex; justify-content:space-between; align-items:baseline; margin-bottom:10px; gap:8px;">
              <div>
                <div class="muted-note">Bugünkü randevu hakkın</div>
                <strong style="font-size:1.45rem;">${remaining} saat kaldı</strong>
              </div>
              <span class="muted-note">Günlük toplam 4 saat</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${remaining === 0 ? 'danger' : ''}" style="width:${pct}%"></div>
            </div>
          </div>

          <div class="alert-box info" style="margin:0;">
            <strong>KVKK Gizlilik Güvencesi (FO-02)</strong>
            <p class="muted-note" style="margin:4px 0 0;">
              Adın, soyadın ve öğrenci numaran 6698 sayılı KVKK uyarınca diğer öğrencilerin ekranlarında asla gösterilmez.
            </p>
          </div>

          <button type="button" class="btn btn-danger-outline btn-full" data-action="logout">
            Çıkış Yap
          </button>
        </div>
      </div>
    `;
  }

  global.YurtStudentUI = {
    renderStudentView,
    formatCountdown
  };
})(window);
