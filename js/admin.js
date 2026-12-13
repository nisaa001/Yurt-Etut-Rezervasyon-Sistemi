(function (global) {
  'use strict';

  const { escapeHtml, renderDeskMap } = global.YurtFloorPlan;
  const { formatCountdown } = global.YurtStudentUI;

  function renderAdminView(state) {
    const tab = state.ui.adminTab || 'overview';
    if (tab === 'halls') return renderAdminHallsTab(state);
    if (tab === 'closures') return renderAdminClosuresTab(state);
    if (tab === 'sessions') return renderAdminSessionsTab(state);
    if (tab === 'logs') return renderAdminLogsTab(state);
    return renderAdminOverviewTab(state);
  }

  function renderAdminOverviewTab(state) {
    const dates = global.YurtData.buildDateWindow();
    const todayIso = dates[0].iso;
    const refHour = 19;
    const refDur = 2;

    let totalDesks = 0;
    let totalFree = 0;
    let totalOccupied = 0;
    let totalBreak = 0;
    let totalClosed = 0;

    const hallSummaries = state.halls.map(hall => {
      const s = global.YurtStore.getHallSummary(hall.id, todayIso, refHour, refDur);
      totalDesks += s.total;
      totalFree += s.available;
      totalOccupied += s.occupied;
      totalBreak += s.onBreak;
      totalClosed += s.closed;
      return { hall, summary: s };
    });

    const activeUserReservations = state.reservations.filter(
      r => ['pending_checkin', 'checked_in', 'on_break'].includes(r.status)
    ).length;

    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Yurt Görevlisi Yönetim Paneli</h1>
          <p class="page-subtitle">Salon dolulukları, arızalı masa kapatma ve temizlik saatleri yönetimi (KG-03 · SG-05)</p>
        </div>
        <div class="controls-cluster">
          <button type="button" class="btn btn-outline btn-sm" data-action="admin-run-sweep">
            ⏱ Zaman Aşımı Taraması
          </button>
          <button type="button" class="btn btn-outline btn-sm" data-action="reset-demo">
            ↺ Demo Verilerini Sıfırla
          </button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <small>Toplam Masa</small>
          <strong>${totalDesks}</strong>
        </div>
        <div class="kpi-card" style="border-color: rgba(16,185,129,0.45);">
          <small>Boş Masa</small>
          <strong style="color:#6ee7b7;">${totalFree}</strong>
        </div>
        <div class="kpi-card" style="border-color: rgba(239,68,68,0.45);">
          <small>Dolu / Onay Bekleyen</small>
          <strong style="color:#fca5a5;">${totalOccupied}</strong>
        </div>
        <div class="kpi-card" style="border-color: rgba(6,182,212,0.45);">
          <small>Molada (30 dk)</small>
          <strong style="color:#67e8f9;">${totalBreak}</strong>
        </div>
        <div class="kpi-card" style="border-color: rgba(148,163,184,0.45);">
          <small>Kapalı / Bakımda</small>
          <strong style="color:#cbd5e1;">${totalClosed}</strong>
        </div>
      </div>

      <div class="halls-grid" style="margin-bottom: 18px;">
        ${hallSummaries.map(({ hall, summary }) => {
          const pct = summary.total > 0 ? Math.round((summary.busyTotal / summary.total) * 100) : 0;
          return `
            <div class="card card-stack">
              <div class="hall-card-top">
                <div>
                  <div class="hall-card-name">${escapeHtml(hall.name)}</div>
                  <div class="hall-card-count">${summary.busyTotal} / ${summary.total} dolu · ${summary.available} boş</div>
                </div>
                <span class="free-badge ${hall.maintenanceClosed ? 'closed' : ''}">
                  ${hall.maintenanceClosed ? 'Kapalı' : `%${pct} dolu`}
                </span>
              </div>

              <div class="progress-track">
                <div class="progress-fill ${hall.maintenanceClosed ? 'danger' : ''}" style="width:${pct}%"></div>
              </div>

              <div class="hall-meta-tags">
                <span class="meta-tag">⚡ ${hall.desks.filter(d => d.hasOutlet).length} prizli</span>
                <span class="meta-tag">🔧 ${hall.desks.filter(d => d.maintenanceClosed).length} bakımda</span>
              </div>

              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; margin-top:4px;">
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  data-action="admin-open-hall"
                  data-hall-id="${hall.id}"
                >
                  🪑 Masaları Yönet
                </button>
                <button
                  type="button"
                  class="btn ${hall.maintenanceClosed ? 'btn-success' : 'btn-danger-outline'} btn-sm"
                  data-action="admin-toggle-hall"
                  data-hall-id="${hall.id}"
                >
                  ${hall.maintenanceClosed ? 'Salonu Aç' : 'Salonu Kapat'}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="admin-split-grid">
        <div class="card">
          <h3 style="margin:0 0 10px; font-size:1.05rem;">Sabit Yurt Yönergesi & Sistem Kuralları</h3>
          <div class="alert-box info" style="margin-bottom:10px;">
            <strong>Gece Temizlik Kuralı (Alan Gereksinimi 1)</strong>
            <p class="muted-note" style="margin:4px 0 0;">
              ${escapeHtml(state.cleaningRule.label)} saatleri arasında tüm etüt salonları genel temizlik nedeniyle otomatik olarak randevuya kapalıdır.
            </p>
          </div>
          <div class="alert-box" style="margin:0;">
            <strong>Aktif Takip Özeti</strong>
            <p class="muted-note" style="margin:4px 0 0;">
              Şu anda sistemde <strong>${activeUserReservations}</strong> aktif masa kaydı ve <strong>${state.closures.length}</strong> planlı bakım/temizlik kapatması bulunuyor.
            </p>
          </div>
        </div>

        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3 style="margin:0; font-size:1.05rem;">Son Sistem Hareketleri</h3>
            <button type="button" class="btn btn-outline btn-sm" data-action="admin-tab" data-tab="logs">Tümü</button>
          </div>
          <div class="card-stack">
            ${state.auditLogs.slice(0, 4).map(log => `
              <div style="font-size:0.8rem; border-bottom:1px solid rgba(255,255,255,0.08); padding-bottom:8px;">
                <div style="display:flex; justify-content:space-between; color:var(--text-muted); font-size:0.72rem;">
                  <span>${escapeHtml(log.actor)}</span>
                  <span>${new Date(log.time).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <div style="margin-top:2px;">${escapeHtml(log.message)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderAdminHallsTab(state) {
    const hall = state.halls.find(h => h.id === state.ui.adminSelectedHallId) || state.halls[0];
    const dates = global.YurtData.buildDateWindow();
    const todayIso = dates[0].iso;
    const startHour = 19;
    const duration = 2;

    const selectedDesk = hall.desks.find(d => d.id === state.ui.adminSelectedDeskId) || hall.desks[0];
    const deskSlot = global.YurtStore.getDeskStatusForSlot(hall.id, selectedDesk.id, todayIso, startHour, duration);

    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Salon & Masa Yönetimi</h1>
          <p class="page-subtitle">Krokiden herhangi bir masaya tıklayarak bakım kapatma veya priz düzenlemesi yapın</p>
        </div>

        <div class="view-mode-switch">
          <button
            type="button"
            class="view-mode-btn ${state.ui.adminDeskViewMode === 'floorplan' ? 'active' : ''}"
            data-action="admin-set-view"
            data-mode="floorplan"
          >
            🪑 Kat Planı
          </button>
          <button
            type="button"
            class="view-mode-btn ${state.ui.adminDeskViewMode === 'grid' ? 'active' : ''}"
            data-action="admin-set-view"
            data-mode="grid"
          >
            ▦ Kartlar
          </button>
        </div>
      </div>

      <!-- Salon Seçim Sekmeleri -->
      <div class="controls-cluster" style="margin-bottom:16px;">
        ${state.halls.map(h => `
          <button
            type="button"
            class="btn btn-sm ${h.id === hall.id ? 'btn-primary' : 'btn-outline'}"
            data-action="admin-select-hall"
            data-hall-id="${h.id}"
          >
            ${escapeHtml(h.shortName)} ${h.maintenanceClosed ? '(Kapalı)' : ''}
          </button>
        `).join('')}
      </div>

      <div class="admin-split-grid">
        <div class="card">
          <div class="desk-toolbar">
            <div>
              <strong>${escapeHtml(hall.name)}</strong>
              <div class="muted-note">19:00 - 21:00 görünümü · ${hall.maintenanceClosed ? 'Salon şu an kapalı' : 'Salon aktif'}</div>
            </div>
            <button
              type="button"
              class="btn btn-sm ${hall.maintenanceClosed ? 'btn-success' : 'btn-danger-outline'}"
              data-action="admin-toggle-hall"
              data-hall-id="${hall.id}"
            >
              ${hall.maintenanceClosed ? 'Salonu Aç' : 'Tüm Salonu Kapat'}
            </button>
          </div>

          <div class="legend-row" style="margin-bottom:12px;">
            <span class="legend-item"><span class="legend-dot free"></span>Boş</span>
            <span class="legend-item"><span class="legend-dot occupied"></span>Dolu</span>
            <span class="legend-item"><span class="legend-dot break"></span>Molada</span>
            <span class="legend-item"><span class="legend-dot closed"></span>Bakımda</span>
            <span class="legend-item"><span class="legend-dot selected"></span>Seçili Masa</span>
          </div>

          <div id="admin-desk-map">
            ${renderDeskMap({
              hall,
              date: todayIso,
              startHour,
              duration,
              onlyOutlets: false,
              viewMode: state.ui.adminDeskViewMode,
              selectedDeskId: selectedDesk.id,
              isAdmin: true
            })}
          </div>
        </div>

        <!-- Sağ Panel: Seçili Masa Denetçisi -->
        <div class="card card-stack">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h3 style="margin:0;">Masa ${selectedDesk.code}</h3>
            <span class="status-chip ${deskSlot.status === 'available' ? 'active' : deskSlot.status === 'on_break' ? 'break' : 'cancelled'}">
              ${deskSlot.status === 'available' ? 'Boş' : deskSlot.status === 'occupied' ? 'Dolu' : deskSlot.status === 'on_break' ? 'Molada' : 'Kapalı/Bakımda'}
            </span>
          </div>

          <div class="summary-row">
            <small>Konum / Bölge</small>
            <strong>${escapeHtml(selectedDesk.zone)} ${selectedDesk.isWindow ? '· 🪟 Pencere Yanı' : ''}</strong>
          </div>

          <div class="summary-row">
            <small>Priz Özelliği (SG-06)</small>
            <strong>${selectedDesk.hasOutlet ? '⚡ Prizli Masa' : 'Prizsiz Masa'}</strong>
          </div>

          ${selectedDesk.maintenanceClosed ? `
            <div class="alert-box danger" style="margin:0;">
              <strong>Bakım Nedeni</strong>
              <p class="muted-note" style="margin:4px 0 0;">${escapeHtml(selectedDesk.maintenanceReason || 'Bakıma kapatıldı')}</p>
            </div>
          ` : ''}

          ${deskSlot.reservation ? `
            <div class="alert-box info" style="margin:0;">
              <strong>Aktif Rezervasyon Bilgisi</strong>
              <p class="muted-note" style="margin:4px 0 0;">
                Öğrenci No: <strong>${escapeHtml(deskSlot.reservation.studentNo)}</strong><br/>
                Saat: ${global.YurtStore.formatHourRange(deskSlot.reservation.startHour, deskSlot.reservation.duration)}<br/>
                Durum: ${deskSlot.reservation.status === 'pending_checkin' ? 'Check-in Bekliyor' : deskSlot.reservation.status === 'on_break' ? 'Molada' : 'Masada'}
              </p>
              <button
                type="button"
                class="btn btn-danger-outline btn-sm btn-full"
                style="margin-top:10px;"
                data-action="admin-end-res"
                data-res-id="${deskSlot.reservation.id}"
              >
                Oturumu Sonlandır
              </button>
            </div>
          ` : ''}

          ${!selectedDesk.maintenanceClosed ? `
            <div class="form-group" style="margin:0;">
              <label class="form-label" for="desk-close-reason">Kapatma / Arıza Nedeni</label>
              <input
                id="desk-close-reason"
                type="text"
                class="form-input"
                placeholder="Örn: Priz arızalı, sandalye kırık..."
                value="Bakım / Arıza kontrolü"
              />
            </div>
          ` : ''}

          <button
            type="button"
            class="btn ${selectedDesk.maintenanceClosed ? 'btn-success' : 'btn-danger'} btn-full"
            data-action="admin-toggle-desk"
            data-hall-id="${hall.id}"
            data-desk-id="${selectedDesk.id}"
          >
            ${selectedDesk.maintenanceClosed ? '✓ Masayı Tekrar Kullanıma Aç' : '🔧 Masayı Bakıma Kapat (SG-05)'}
          </button>

          <button
            type="button"
            class="btn btn-outline btn-full"
            data-action="admin-toggle-outlet"
            data-hall-id="${hall.id}"
            data-desk-id="${selectedDesk.id}"
          >
            ⚡ Priz Durumunu Değiştir (${selectedDesk.hasOutlet ? 'Prizsiz Yap' : 'Prizli Yap'})
          </button>

          <p class="muted-note" style="margin:0;">
            Not: Bir masayı bakıma kapattığınızda, o masadaki aktif öğrenci randevuları otomatik iptal edilir ve öğrenciye bildirim gönderilir.
          </p>
        </div>
      </div>
    `;
  }

  function renderAdminClosuresTab(state) {
    const dates = global.YurtData.buildDateWindow();
    const firstHall = state.halls[0];

    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Temizlik & Bakım Saatleri</h1>
          <p class="page-subtitle">Belirli tarih ve saat aralığı için salon veya masa kapatın (SG-05)</p>
        </div>
      </div>

      <div class="admin-split-grid">
        <div class="card">
          <h3 style="margin:0 0 14px;">Yeni Kapatma Planla</h3>
          <form id="closure-form" class="card-stack">
            <div class="form-group" style="margin:0;">
              <label class="form-label" for="cls-target-type">Kapatma Kapsamı</label>
              <select id="cls-target-type" name="targetType" class="form-select">
                <option value="hall">Tüm Salon</option>
                <option value="desk">Belirli Bir Masa</option>
              </select>
            </div>

            <div class="form-group" style="margin:0;">
              <label class="form-label" for="cls-hall">Etüt Salonu</label>
              <select id="cls-hall" name="hallId" class="form-select">
                ${state.halls.map(h => `<option value="${h.id}">${escapeHtml(h.name)}</option>`).join('')}
              </select>
            </div>

            <div class="form-group" id="cls-desk-group" style="margin:0; display:none;">
              <label class="form-label" for="cls-desk">Masa Seçimi</label>
              <select id="cls-desk" name="deskId" class="form-select">
                ${firstHall.desks.map(d => `<option value="${d.id}">${d.code} · ${escapeHtml(d.zone)}</option>`).join('')}
              </select>
            </div>

            <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:10px;">
              <div class="form-group" style="margin:0;">
                <label class="form-label" for="cls-date">Tarih</label>
                <select id="cls-date" name="date" class="form-select">
                  ${dates.map(d => `<option value="${d.iso}">${d.dayNum} ${d.monthName} (${d.shortDay})</option>`).join('')}
                </select>
              </div>
              <div class="form-group" style="margin:0;">
                <label class="form-label" for="cls-hour">Başlangıç</label>
                <select id="cls-hour" name="startHour" class="form-select">
                  ${global.YurtData.TIME_SLOTS.filter(s => !s.cleaningLocked).map(s => `<option value="${s.hour}" ${s.hour === 19 ? 'selected' : ''}>${s.label}</option>`).join('')}
                </select>
              </div>
              <div class="form-group" style="margin:0;">
                <label class="form-label" for="cls-duration">Süre</label>
                <select id="cls-duration" name="duration" class="form-select">
                  <option value="1">1 saat</option>
                  <option value="2" selected>2 saat</option>
                  <option value="3">3 saat</option>
                </select>
              </div>
            </div>

            <div class="form-group" style="margin:0;">
              <label class="form-label" for="cls-reason">Kapatma Nedeni</label>
              <input
                id="cls-reason"
                name="reason"
                type="text"
                class="form-input"
                value="Genel Temizlik ve Dezenfeksiyon"
                required
              />
            </div>

            <button type="submit" class="btn btn-primary btn-full">
              Kapatma Kuralını Uygula (SG-05)
            </button>
          </form>
        </div>

        <div class="card card-stack">
          <h3 style="margin:0;">Aktif Kapatma Kuralları</h3>

          <div class="alert-box info" style="margin:0;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong>Her Gece · 01:00 - 02:00</strong>
              <span class="status-chip active">Sabit Yönerge</span>
            </div>
            <p class="muted-note" style="margin:4px 0 0;">
              Tüm etüt salonları gece temizliği nedeniyle standart olarak kapalıdır (Alan Gereksinimi 1).
            </p>
          </div>

          ${state.closures.length === 0 ? `
            <p class="muted-note" style="margin:0;">Henüz eklenmiş özel tarihli kapatma kuralı yok.</p>
          ` : state.closures.map(c => {
            const hall = state.halls.find(h => h.id === c.hallId);
            const desk = c.deskId ? hall?.desks.find(d => d.id === c.deskId) : null;
            return `
              <div class="alert-box warning" style="margin:0;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                  <div>
                    <strong>${escapeHtml(hall?.shortName || '')}${desk ? ' · Masa ' + desk.code : ' · Tüm Salon'}</strong>
                    <div class="muted-note">${c.date} · ${global.YurtStore.formatHourRange(c.startHour, c.duration)}</div>
                    <div class="muted-note" style="color:#fde68a;">Neden: ${escapeHtml(c.reason)}</div>
                  </div>
                  <button
                    type="button"
                    class="btn btn-danger-outline btn-sm"
                    data-action="admin-remove-closure"
                    data-closure-id="${c.id}"
                  >
                    Kaldır
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function renderAdminSessionsTab(state) {
    const now = Date.now();
    const active = state.reservations.filter(r => ['pending_checkin', 'checked_in', 'on_break'].includes(r.status));
    const userCreated = active.filter(r => !r.isSeed);
    const seedList = active.filter(r => r.isSeed);
    const ordered = [...userCreated, ...seedList];

    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Aktif Oturumlar & Check-in Takibi</h1>
          <p class="page-subtitle">Onay bekleyen (15 dk) ve moladaki (30 dk) masaların canlı izlenmesi</p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-action="admin-run-sweep">
          ⏱ Zaman Aşımı Taraması Çalıştır
        </button>
      </div>

      <div class="card table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Salon & Masa</th>
              <th>Öğrenci No</th>
              <th>Tarih / Saat</th>
              <th>Durum</th>
              <th>Kalan Süre</th>
              <th>İşlem</th>
            </tr>
          </thead>
          <tbody>
            ${ordered.slice(0, 25).map(r => {
              const hall = state.halls.find(h => h.id === r.hallId);
              let statusBadge = '<span class="status-chip active">Masada</span>';
              let countdownHtml = formatCountdown((r.sessionEndAt || now) - now);
              if (r.status === 'pending_checkin') {
                statusBadge = '<span class="status-chip pending">Onay Bekliyor</span>';
                countdownHtml = formatCountdown((r.checkinDeadlineAt || now) - now);
              } else if (r.status === 'on_break') {
                statusBadge = '<span class="status-chip break">Molada</span>';
                countdownHtml = formatCountdown((r.breakDeadlineAt || now) - now);
              }

              return `
                <tr>
                  <td><strong>${escapeHtml(hall?.shortName || '')}</strong> · ${r.deskCode}</td>
                  <td>${escapeHtml(r.studentNo)} ${!r.isSeed ? '<span class="meta-tag">Canlı</span>' : ''}</td>
                  <td>${r.date} · ${global.YurtStore.formatHourRange(r.startHour, r.duration)}</td>
                  <td>${statusBadge}</td>
                  <td style="font-variant-numeric:tabular-nums;">${countdownHtml}</td>
                  <td>
                    <button type="button" class="btn btn-danger-outline btn-sm" data-action="admin-end-res" data-res-id="${r.id}">
                      Sonlandır
                    </button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAdminLogsTab(state) {
    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Sistem & Güvenlik Kayıtları</h1>
          <p class="page-subtitle">Otomatik iptaller, bakım kapatmaları ve hesap kilitleme kayıtları</p>
        </div>
      </div>

      <div class="card card-stack">
        ${state.auditLogs.map(log => `
          <div class="alert-box" style="margin:0; display:flex; justify-content:space-between; gap:12px; align-items:flex-start;">
            <div>
              <strong style="font-size:0.88rem;">${escapeHtml(log.actor)}</strong>
              <div class="muted-note" style="color:#fff; margin-top:2px;">${escapeHtml(log.message)}</div>
            </div>
            <span class="muted-note" style="white-space:nowrap;">
              ${new Date(log.time).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        `).join('')}
      </div>
    `;
  }

  global.YurtAdminUI = {
    renderAdminView
  };
})(window);
