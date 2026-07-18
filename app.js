(() => {
  "use strict";

  /* イベント、実績、採番値、テーマをlocalStorageへ保存します。 */
  const STORAGE_KEYS = {
    events: "intervalEventTracker.events",
    actuals: "intervalEventTracker.actuals",
    sequence: "intervalEventTracker.sequence",
    theme: "intervalEventTracker.theme",
  };

  const DISPLAY_ALL = "ALL";
  const MAX_OCCURRENCES_PER_EVENT = 200000;

  const state = {
    events: loadJson(STORAGE_KEYS.events, []),
    actuals: loadJson(STORAGE_KEYS.actuals, {}),
    currentMonth: firstDayOfMonth(new Date()),
    selectedDate: startOfDay(new Date()),
    displayEventId: DISPLAY_ALL,
    editingEventId: null,
  };

  const els = {
    themeSelect: document.getElementById("themeSelect"),
    eventForm: document.getElementById("eventForm"),
    eventName: document.getElementById("eventName"),
    intervalHours: document.getElementById("intervalHours"),
    intervalMinutes: document.getElementById("intervalMinutes"),
    durationHours: document.getElementById("durationHours"),
    durationMinutes: document.getElementById("durationMinutes"),
    nextStartRule: document.getElementById("nextStartRule"),
    startDate: document.getElementById("startDate"),
    startTime: document.getElementById("startTime"),
    endDate: document.getElementById("endDate"),
    eventMemo: document.getElementById("eventMemo"),
    formError: document.getElementById("formError"),
    formSuccess: document.getElementById("formSuccess"),
    formModeText: document.getElementById("formModeText"),
    editModeBadge: document.getElementById("editModeBadge"),
    submitEventButton: document.getElementById("submitEventButton"),
    cancelEditButton: document.getElementById("cancelEditButton"),
    resetFormButton: document.getElementById("resetFormButton"),
    eventSelect: document.getElementById("eventSelect"),
    eventCountBadge: document.getElementById("eventCountBadge"),
    selectedEventSummary: document.getElementById("selectedEventSummary"),
    editSelectedButton: document.getElementById("editSelectedButton"),
    deleteSelectedButton: document.getElementById("deleteSelectedButton"),
    deleteAllButton: document.getElementById("deleteAllButton"),
    exportSettingsCsvButton: document.getElementById("exportSettingsCsvButton"),
    exportActualsCsvButton: document.getElementById("exportActualsCsvButton"),
    displayEventSelect: document.getElementById("displayEventSelect"),
    prevMonthButton: document.getElementById("prevMonthButton"),
    nextMonthButton: document.getElementById("nextMonthButton"),
    todayButton: document.getElementById("todayButton"),
    calendarTitle: document.getElementById("calendarTitle"),
    calendarGrid: document.getElementById("calendarGrid"),
    dailyTitle: document.getElementById("dailyTitle"),
    dailyFilterText: document.getElementById("dailyFilterText"),
    dailySummary: document.getElementById("dailySummary"),
    dailyEmptyState: document.getElementById("dailyEmptyState"),
    dailyEventList: document.getElementById("dailyEventList"),
    dailyEventTemplate: document.getElementById("dailyEventTemplate"),
  };

  initialize();

  function initialize() {
    applyDefaultDates();
    applySavedTheme();
    bindEvents();
    sortEvents();
    renderAll();
  }

  function bindEvents() {
    els.themeSelect.addEventListener("change", handleThemeChange);
    els.eventForm.addEventListener("submit", handleSaveEvent);
    els.resetFormButton.addEventListener("click", resetFormToCreateMode);
    els.cancelEditButton.addEventListener("click", resetFormToCreateMode);

    els.eventSelect.addEventListener("change", renderSelectedEventSummary);
    els.editSelectedButton.addEventListener("click", beginEditSelectedEvent);
    els.deleteSelectedButton.addEventListener("click", deleteSelectedEvent);
    els.deleteAllButton.addEventListener("click", deleteAllEvents);
    els.exportSettingsCsvButton.addEventListener("click", exportSettingsCsv);
    els.exportActualsCsvButton.addEventListener("click", exportActualsCsv);

    els.displayEventSelect.addEventListener("change", () => {
      state.displayEventId = els.displayEventSelect.value;
      renderCalendar();
      renderDailyEvents();
    });

    els.prevMonthButton.addEventListener("click", () => {
      state.currentMonth = addMonths(state.currentMonth, -1);
      renderCalendar();
    });

    els.nextMonthButton.addEventListener("click", () => {
      state.currentMonth = addMonths(state.currentMonth, 1);
      renderCalendar();
    });

    els.todayButton.addEventListener("click", () => {
      const today = new Date();
      state.currentMonth = firstDayOfMonth(today);
      state.selectedDate = startOfDay(today);
      renderCalendar();
      renderDailyEvents();
    });
  }

  /* ---------- テーマ ---------- */

  function applySavedTheme() {
    const theme =
      localStorage.getItem(STORAGE_KEYS.theme) === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    els.themeSelect.value = theme;
  }

  function handleThemeChange() {
    const theme = els.themeSelect.value === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }

  /* ---------- イベント作成・更新 ---------- */

  function handleSaveEvent(event) {
    event.preventDefault();
    hideFormMessages();

    const input = readAndValidateEventInput();
    if (!input) return;

    if (state.editingEventId) {
      updateEvent(input);
    } else {
      createEvent(input);
    }
  }

  function readAndValidateEventInput() {
    const intervalMinutes =
      toNonNegativeInt(els.intervalHours.value) * 60 +
      toNonNegativeInt(els.intervalMinutes.value);
    const durationMinutes =
      toNonNegativeInt(els.durationHours.value) * 60 +
      toNonNegativeInt(els.durationMinutes.value);

    if (intervalMinutes <= 0) {
      showFormError("実施間隔は1分以上で入力してください。");
      return null;
    }
    if (durationMinutes <= 0) {
      showFormError("所要時間は1分以上で入力してください。");
      return null;
    }

    const now = new Date();
    const startDateValue = els.startDate.value || toDateInputValue(now);
    const startTimeValue = els.startTime.value || toTimeInputValue(now);
    const startAt = parseLocalDateTime(startDateValue, startTimeValue);
    const endAt = els.endDate.value
      ? endOfDay(parseDateInput(els.endDate.value))
      : null;

    if (!startAt || Number.isNaN(startAt.getTime())) {
      showFormError("開始日時を正しく入力してください。");
      return null;
    }
    if (endAt && endAt < startAt) {
      showFormError("終了日は開始日時以降にしてください。");
      return null;
    }

    return {
      name: els.eventName.value.trim() || "名称未設定イベント",
      intervalMinutes,
      durationMinutes,
      nextStartRule:
        els.nextStartRule.value === "END_TO_START"
          ? "END_TO_START"
          : "START_TO_START",
      startAt: startAt.toISOString(),
      endAt: endAt ? endAt.toISOString() : null,
      memo: els.eventMemo.value.trim(),
    };
  }

  function createEvent(input) {
    const createdEvent = {
      id: nextEventId(),
      ...input,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    state.events.push(createdEvent);
    sortEvents();
    saveEvents();

    state.currentMonth = firstDayOfMonth(new Date(createdEvent.startAt));
    state.selectedDate = startOfDay(new Date(createdEvent.startAt));

    resetFormToCreateMode(false);
    renderAll();
    els.eventSelect.value = createdEvent.id;
    renderSelectedEventSummary();
    showFormSuccess(`「${createdEvent.name}」を作成しました。`);
  }

  function updateEvent(input) {
    const index = state.events.findIndex(
      (item) => item.id === state.editingEventId
    );
    if (index < 0) {
      showFormError(
        "更新対象のイベントが見つかりません。再度選択してください。"
      );
      resetFormToCreateMode(false);
      return;
    }

    const current = state.events[index];
    const scheduleChanged =
      current.intervalMinutes !== input.intervalMinutes ||
      current.durationMinutes !== input.durationMinutes ||
      current.nextStartRule !== input.nextStartRule ||
      current.startAt !== input.startAt ||
      current.endAt !== input.endAt;
    const actualCount = countActualsForEvent(current.id);

    if (scheduleChanged && actualCount > 0) {
      const confirmed = confirm(
        `実施間隔、所要時間、次回開始時間の計算方法、開始日時、終了日のいずれかが変更されています。\n` +
          `予定との対応関係を保つため、このイベントの実績${actualCount}件を削除して更新しますか？`
      );
      if (!confirmed) return;
      removeActualsByEventId(current.id);
      saveActuals();
    }

    state.events[index] = {
      ...current,
      ...input,
      updatedAt: new Date().toISOString(),
    };

    sortEvents();
    saveEvents();

    const updatedId = current.id;
    resetFormToCreateMode(false);
    renderAll();
    els.eventSelect.value = updatedId;
    renderSelectedEventSummary();
    showFormSuccess(`「${input.name}」を更新しました。`);
  }

  function beginEditSelectedEvent() {
    const event = getManagedSelectedEvent();
    if (!event) {
      alert("編集するイベントを選択してください。");
      return;
    }

    state.editingEventId = event.id;
    els.eventName.value = event.name === "名称未設定イベント" ? "" : event.name;
    els.intervalHours.value = String(Math.floor(event.intervalMinutes / 60));
    els.intervalMinutes.value = String(event.intervalMinutes % 60);
    els.durationHours.value = String(Math.floor(event.durationMinutes / 60));
    els.durationMinutes.value = String(event.durationMinutes % 60);
    els.nextStartRule.value =
      event.nextStartRule === "END_TO_START"
        ? "END_TO_START"
        : "START_TO_START";

    const startAt = new Date(event.startAt);
    els.startDate.value = toDateInputValue(startAt);
    els.startTime.value = toTimeInputValue(startAt);
    els.endDate.value = event.endAt
      ? toDateInputValue(new Date(event.endAt))
      : "";
    els.eventMemo.value = event.memo || "";

    els.formModeText.textContent = `${event.id}「${event.name}」の設定を更新します。`;
    els.editModeBadge.hidden = false;
    els.submitEventButton.textContent = "イベント更新";
    els.cancelEditButton.hidden = false;
    hideFormMessages();
    els.eventForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetFormToCreateMode(clearMessage = true) {
    state.editingEventId = null;
    els.eventForm.reset();
    els.intervalHours.value = "3";
    els.intervalMinutes.value = "0";
    els.durationHours.value = "0";
    els.durationMinutes.value = "15";
    els.nextStartRule.value = "START_TO_START";
    applyDefaultDates();
    els.formModeText.textContent = "新しいイベントを作成します。";
    els.editModeBadge.hidden = true;
    els.submitEventButton.textContent = "イベント作成";
    els.cancelEditButton.hidden = true;
    if (clearMessage) hideFormMessages();
  }

  function applyDefaultDates() {
    const now = new Date();
    els.startDate.value = toDateInputValue(now);
    els.startTime.value = toTimeInputValue(now);
  }

  /* ---------- 保存済イベント管理 ---------- */

  function renderAll() {
    renderEventSelect();
    renderDisplayEventSelect();
    renderSelectedEventSummary();
    renderCalendar();
    renderDailyEvents();
  }

  function renderEventSelect() {
    const previousValue = els.eventSelect.value;
    els.eventSelect.replaceChildren();

    if (state.events.length === 0) {
      els.eventSelect.add(new Option("イベントはありません", ""));
      els.eventSelect.disabled = true;
    } else {
      els.eventSelect.disabled = false;
      els.eventSelect.add(new Option("イベントを選択", ""));
      for (const event of state.events) {
        els.eventSelect.add(new Option(`${event.id}｜${event.name}`, event.id));
      }
      if (state.events.some((event) => event.id === previousValue)) {
        els.eventSelect.value = previousValue;
      }
    }

    els.eventCountBadge.textContent = `${state.events.length}件`;
    const disabled = state.events.length === 0;
    els.editSelectedButton.disabled = disabled;
    els.deleteSelectedButton.disabled = disabled;
    els.deleteAllButton.disabled = disabled;
    els.exportSettingsCsvButton.disabled = disabled;
    els.exportActualsCsvButton.disabled =
      Object.keys(state.actuals).length === 0;
  }

  function renderDisplayEventSelect() {
    const previousValue = state.displayEventId;
    els.displayEventSelect.replaceChildren();
    els.displayEventSelect.add(new Option("すべてのイベント", DISPLAY_ALL));

    for (const event of state.events) {
      els.displayEventSelect.add(
        new Option(`${event.id}｜${event.name}`, event.id)
      );
    }

    if (
      previousValue !== DISPLAY_ALL &&
      !state.events.some((event) => event.id === previousValue)
    ) {
      state.displayEventId = DISPLAY_ALL;
    }
    els.displayEventSelect.value = state.displayEventId;
    els.displayEventSelect.disabled = state.events.length === 0;
  }

  function renderSelectedEventSummary() {
    const event = getManagedSelectedEvent();

    if (!event) {
      els.selectedEventSummary.className = "selected-event-summary empty";
      els.selectedEventSummary.textContent =
        state.events.length === 0
          ? "保存済イベントはありません。"
          : "保存済イベントを選択すると、設定内容がここに表示されます。";
      return;
    }

    const endText = event.endAt ? formatDate(new Date(event.endAt)) : "無期限";
    const actualCount = countActualsForEvent(event.id);

    els.selectedEventSummary.className = "selected-event-summary";
    els.selectedEventSummary.innerHTML = `
      <dl class="summary-grid">
        <dt>イベントID</dt><dd>${escapeHtml(event.id)}</dd>
        <dt>イベント名</dt><dd>${escapeHtml(event.name)}</dd>
        <dt>実施間隔</dt><dd>${formatDuration(event.intervalMinutes)}</dd>
        <dt>所要時間</dt><dd>${formatDuration(event.durationMinutes)}</dd>
        <dt>次回開始</dt><dd>${escapeHtml(formatNextStartRule(event))}</dd>
        <dt>実効開始間隔</dt><dd>${formatDuration(
          getStartCadenceMinutes(event)
        )}</dd>
        <dt>開始日時</dt><dd>${formatDateTime(new Date(event.startAt))}</dd>
        <dt>終了日</dt><dd>${endText}</dd>
        <dt>実績件数</dt><dd>${actualCount}件</dd>
        <dt>メモ</dt><dd>${escapeHtml(event.memo || "なし")}</dd>
        <dt>更新日時</dt><dd>${formatDateTime(
          new Date(event.updatedAt || event.createdAt)
        )}</dd>
      </dl>
    `;
  }

  function deleteSelectedEvent() {
    const event = getManagedSelectedEvent();
    if (!event) {
      alert("削除するイベントを選択してください。");
      return;
    }

    if (
      !confirm(
        `「${event.name}」を削除しますか？\n関連する実績記録も削除されます。`
      )
    ) {
      return;
    }

    state.events = state.events.filter((item) => item.id !== event.id);
    removeActualsByEventId(event.id);
    if (state.editingEventId === event.id) resetFormToCreateMode();
    if (state.displayEventId === event.id) state.displayEventId = DISPLAY_ALL;
    saveEvents();
    saveActuals();
    renderAll();
  }

  function deleteAllEvents() {
    if (state.events.length === 0) return;
    if (
      !confirm(
        "すべてのイベントと実績記録を削除しますか？\nこの操作は元に戻せません。"
      )
    ) {
      return;
    }

    state.events = [];
    state.actuals = {};
    state.displayEventId = DISPLAY_ALL;
    resetFormToCreateMode();
    saveEvents();
    saveActuals();
    renderAll();
  }

  function getManagedSelectedEvent() {
    return (
      state.events.find((item) => item.id === els.eventSelect.value) || null
    );
  }

  /* ---------- 月別カレンダー ---------- */

  function renderCalendar() {
    els.calendarTitle.textContent = `${state.currentMonth.getFullYear()}年${
      state.currentMonth.getMonth() + 1
    }月`;

    const calendarStart = startOfWeek(firstDayOfMonth(state.currentMonth));
    els.calendarGrid.replaceChildren();

    for (let i = 0; i < 42; i++) {
      const date = addDays(calendarStart, i);
      const occurrences = getOccurrencesForDate(date);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "calendar-day";
      button.setAttribute(
        "aria-label",
        `${formatDate(date)} 予定${occurrences.length}件`
      );

      if (date.getMonth() !== state.currentMonth.getMonth())
        button.classList.add("outside-month");
      if (isSameDate(date, new Date())) button.classList.add("today");
      if (isSameDate(date, state.selectedDate))
        button.classList.add("selected");

      const number = document.createElement("span");
      number.className = "day-number";
      number.textContent = date.getDate();
      button.append(number);

      if (occurrences.length > 0) {
        const list = document.createElement("div");
        list.className = "day-events";

        occurrences.slice(0, 4).forEach((occurrence) => {
          const item = document.createElement("span");
          item.className = "day-event-line";
          if (state.actuals[occurrence.key]) item.classList.add("with-actual");
          item.textContent = `${formatTime(occurrence.start)} ${
            occurrence.event.name
          }`;
          item.title = `${formatTime(occurrence.start)} ${
            occurrence.event.name
          }`;
          list.append(item);
        });

        if (occurrences.length > 4) {
          const more = document.createElement("span");
          more.className = "more-events";
          more.textContent = `ほか${occurrences.length - 4}件`;
          list.append(more);
        }
        button.append(list);
      }

      button.addEventListener("click", () => {
        state.selectedDate = startOfDay(date);
        if (date.getMonth() !== state.currentMonth.getMonth()) {
          state.currentMonth = firstDayOfMonth(date);
        }
        renderCalendar();
        renderDailyEvents();
      });

      els.calendarGrid.append(button);
    }
  }

  /* ---------- 日別予定・実績 ---------- */

  function renderDailyEvents() {
    const occurrences = getOccurrencesForDate(state.selectedDate);
    els.dailyTitle.textContent = `${formatDate(state.selectedDate)}の予定`;
    els.dailyFilterText.textContent = getDisplayFilterLabel();
    els.dailyEventList.replaceChildren();

    if (occurrences.length === 0) {
      els.dailyEmptyState.hidden = false;
      els.dailyEmptyState.textContent =
        state.events.length === 0
          ? "イベントを作成すると、この日に該当する予定が表示されます。"
          : "現在の表示条件に該当する予定はありません。";
      els.dailySummary.replaceChildren();
      return;
    }

    els.dailyEmptyState.hidden = true;
    renderDailySummary(occurrences);

    occurrences.forEach((occurrence) => {
      const fragment = els.dailyEventTemplate.content.cloneNode(true);
      const actual = state.actuals[occurrence.key] || {};

      fragment.querySelector(".event-card-id").textContent = `${
        occurrence.event.id
      } / 予定番号 ${occurrence.index + 1}`;
      fragment.querySelector(".event-card-name").textContent =
        occurrence.event.name;
      fragment.querySelector(
        ".event-card-plan"
      ).textContent = `予定 ${formatDateTime(
        occurrence.start
      )} ～ ${formatDateTime(occurrence.end)}`;
      fragment.querySelector(".event-card-meta").textContent =
        `間隔 ${formatDuration(
          occurrence.event.intervalMinutes
        )} / 所要 ${formatDuration(occurrence.event.durationMinutes)}` +
        ` / 次回開始 ${formatNextStartRuleShort(occurrence.event)}` +
        (occurrence.event.memo ? ` / ${occurrence.event.memo}` : "");

      const status = fragment.querySelector(".status-badge");
      updateStatusBadge(status, actual);

      const actualStart = fragment.querySelector(".actual-start");
      const actualEnd = fragment.querySelector(".actual-end");
      const actualNote = fragment.querySelector(".actual-note");
      const saveMessage = fragment.querySelector(".save-message");

      actualStart.value = actual.startAt
        ? toDateTimeLocalValue(new Date(actual.startAt))
        : "";
      actualEnd.value = actual.endAt
        ? toDateTimeLocalValue(new Date(actual.endAt))
        : "";
      actualNote.value = actual.note || "";

      fragment
        .querySelector(".save-actual-button")
        .addEventListener("click", () => {
          const startValue = actualStart.value;
          const endValue = actualEnd.value;

          if (
            startValue &&
            endValue &&
            new Date(endValue) < new Date(startValue)
          ) {
            showSaveMessage(
              saveMessage,
              "実績終了は実績開始以降にしてください。",
              true
            );
            return;
          }
          if (!startValue && !endValue && !actualNote.value.trim()) {
            showSaveMessage(
              saveMessage,
              "開始・終了・メモのいずれかを入力してください。",
              true
            );
            return;
          }

          state.actuals[occurrence.key] = {
            eventId: occurrence.event.id,
            occurrenceIndex: occurrence.index,
            scheduledStartAt: occurrence.start.toISOString(),
            scheduledEndAt: occurrence.end.toISOString(),
            startAt: startValue ? new Date(startValue).toISOString() : null,
            endAt: endValue ? new Date(endValue).toISOString() : null,
            note: actualNote.value.trim(),
            updatedAt: new Date().toISOString(),
          };

          saveActuals();
          updateStatusBadge(status, state.actuals[occurrence.key]);
          showSaveMessage(saveMessage, "実績を保存しました。", false);
          renderCalendar();
          renderDailySummary(getOccurrencesForDate(state.selectedDate));
          renderEventSelect();
          renderSelectedEventSummary();
        });

      fragment
        .querySelector(".clear-actual-button")
        .addEventListener("click", () => {
          if (!state.actuals[occurrence.key]) {
            showSaveMessage(saveMessage, "保存済の実績はありません。", true);
            return;
          }
          if (!confirm("この予定の実績を削除しますか？")) return;

          delete state.actuals[occurrence.key];
          saveActuals();
          actualStart.value = "";
          actualEnd.value = "";
          actualNote.value = "";
          updateStatusBadge(status, {});
          showSaveMessage(saveMessage, "実績を削除しました。", false);
          renderCalendar();
          renderDailySummary(getOccurrencesForDate(state.selectedDate));
          renderEventSelect();
          renderSelectedEventSummary();
        });

      els.dailyEventList.append(fragment);
    });
  }

  function renderDailySummary(occurrences) {
    const actualCount = occurrences.filter(
      (item) => state.actuals[item.key]
    ).length;
    els.dailySummary.innerHTML = `
      <span class="summary-chip">予定 ${occurrences.length}件</span>
      <span class="summary-chip">実績 ${actualCount}件</span>
    `;
  }

  function updateStatusBadge(element, actual) {
    element.classList.remove("complete", "partial");
    if (actual.startAt && actual.endAt) {
      element.textContent = "記録済";
      element.classList.add("complete");
    } else if (actual.startAt || actual.endAt || actual.note) {
      element.textContent = "一部記録";
      element.classList.add("partial");
    } else {
      element.textContent = "未記録";
    }
  }

  function getDisplayFilterLabel() {
    if (state.displayEventId === DISPLAY_ALL)
      return "表示対象：すべてのイベント";
    const event = state.events.find((item) => item.id === state.displayEventId);
    return event
      ? `表示対象：${event.id}「${event.name}」`
      : "表示対象：すべてのイベント";
  }

  /* ---------- CSV出力 ---------- */

  function exportSettingsCsv() {
    if (state.events.length === 0) {
      alert("出力するイベント設定がありません。");
      return;
    }

    const rows = [
      [
        "event_id",
        "event_name",
        "interval_hours",
        "interval_minutes_remainder",
        "interval_total_minutes",
        "duration_hours",
        "duration_minutes_remainder",
        "duration_total_minutes",
        "next_start_rule",
        "effective_start_interval_minutes",
        "start_at",
        "end_at",
        "memo",
        "created_at",
        "updated_at",
      ],
    ];

    for (const event of state.events) {
      rows.push([
        event.id,
        event.name,
        Math.floor(event.intervalMinutes / 60),
        event.intervalMinutes % 60,
        event.intervalMinutes,
        Math.floor(event.durationMinutes / 60),
        event.durationMinutes % 60,
        event.durationMinutes,
        event.nextStartRule === "END_TO_START"
          ? "END_TO_START"
          : "START_TO_START",
        getStartCadenceMinutes(event),
        event.startAt,
        event.endAt || "",
        event.memo || "",
        event.createdAt,
        event.updatedAt || event.createdAt,
      ]);
    }

    downloadCsv(rows, `interval_event_settings_${compactTimestamp()}.csv`);
  }

  function exportActualsCsv() {
    const actualEntries = Object.values(state.actuals);
    if (actualEntries.length === 0) {
      alert("出力する実績記録がありません。");
      return;
    }

    const rows = [
      [
        "event_id",
        "event_name",
        "occurrence_number",
        "scheduled_start_at",
        "scheduled_end_at",
        "actual_start_at",
        "actual_end_at",
        "start_delay_minutes",
        "actual_duration_minutes",
        "actual_note",
        "actual_updated_at",
      ],
    ];

    actualEntries
      .sort((a, b) =>
        (a.scheduledStartAt || "").localeCompare(b.scheduledStartAt || "")
      )
      .forEach((actual) => {
        const event = state.events.find((item) => item.id === actual.eventId);
        rows.push([
          actual.eventId,
          event ? event.name : "",
          Number(actual.occurrenceIndex) + 1,
          actual.scheduledStartAt || "",
          actual.scheduledEndAt || "",
          actual.startAt || "",
          actual.endAt || "",
          calculateMinuteDifference(actual.scheduledStartAt, actual.startAt),
          calculateMinuteDifference(actual.startAt, actual.endAt),
          actual.note || "",
          actual.updatedAt || "",
        ]);
      });

    downloadCsv(rows, `interval_event_actuals_${compactTimestamp()}.csv`);
  }

  function downloadCsv(rows, filename) {
    const csv =
      "\uFEFF" + rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function calculateMinuteDifference(fromValue, toValue) {
    if (!fromValue || !toValue) return "";
    const difference =
      new Date(toValue).getTime() - new Date(fromValue).getTime();
    if (!Number.isFinite(difference)) return "";
    return Math.round(difference / 60000);
  }

  /* ---------- 予定生成 ---------- */

  function getOccurrencesForDate(date) {
    const dayStart = startOfDay(date);
    const dayEnd = endOfDay(date);
    const occurrences = [];
    const targetEvents =
      state.displayEventId === DISPLAY_ALL
        ? state.events
        : state.events.filter((event) => event.id === state.displayEventId);

    for (const event of targetEvents) {
      const cadenceMs = getStartCadenceMinutes(event) * 60 * 1000;
      const durationMs = event.durationMinutes * 60 * 1000;
      const eventStart = new Date(event.startAt);
      const eventEnd = event.endAt ? new Date(event.endAt) : null;

      if (eventStart > dayEnd) continue;
      if (eventEnd && eventEnd < dayStart) continue;

      let index = Math.max(
        0,
        Math.ceil((dayStart.getTime() - eventStart.getTime()) / cadenceMs)
      );
      let scheduledStart = new Date(eventStart.getTime() + index * cadenceMs);
      let guard = 0;

      while (scheduledStart <= dayEnd) {
        if (eventEnd && scheduledStart > eventEnd) break;
        const scheduledEnd = new Date(scheduledStart.getTime() + durationMs);

        occurrences.push({
          event,
          index,
          start: scheduledStart,
          end: scheduledEnd,
          key: buildOccurrenceKey(event.id, index),
        });

        index += 1;
        scheduledStart = new Date(scheduledStart.getTime() + cadenceMs);
        guard += 1;
        if (guard > 2000 || index > MAX_OCCURRENCES_PER_EVENT) break;
      }
    }

    return occurrences.sort(
      (a, b) => a.start - b.start || a.event.id.localeCompare(b.event.id)
    );
  }

  function buildOccurrenceKey(eventId, occurrenceIndex) {
    return `${eventId}::${occurrenceIndex}`;
  }

  function getStartCadenceMinutes(event) {
    return event.nextStartRule === "END_TO_START"
      ? event.intervalMinutes + event.durationMinutes
      : event.intervalMinutes;
  }

  function formatNextStartRule(event) {
    return event.nextStartRule === "END_TO_START"
      ? "前回の予定終了時刻から実施間隔後"
      : "前回の開始時刻から実施間隔後";
  }

  function formatNextStartRuleShort(event) {
    return event.nextStartRule === "END_TO_START" ? "終了基準" : "開始基準";
  }

  /* ---------- ストレージ ---------- */

  function countActualsForEvent(eventId) {
    return Object.values(state.actuals).filter(
      (actual) => actual.eventId === eventId
    ).length;
  }

  function removeActualsByEventId(eventId) {
    for (const [key, actual] of Object.entries(state.actuals)) {
      if (actual.eventId === eventId || key.startsWith(`${eventId}::`)) {
        delete state.actuals[key];
      }
    }
  }

  function nextEventId() {
    const current =
      Number(localStorage.getItem(STORAGE_KEYS.sequence) || "0") + 1;
    localStorage.setItem(STORAGE_KEYS.sequence, String(current));
    return `EVT-${String(current).padStart(5, "0")}`;
  }

  function sortEvents() {
    state.events.sort(
      (a, b) =>
        new Date(a.startAt) - new Date(b.startAt) || a.id.localeCompare(b.id)
    );
  }

  function saveEvents() {
    localStorage.setItem(STORAGE_KEYS.events, JSON.stringify(state.events));
  }

  function saveActuals() {
    localStorage.setItem(STORAGE_KEYS.actuals, JSON.stringify(state.actuals));
  }

  function loadJson(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      console.warn(`${key} の読み込みに失敗しました。`, error);
      return fallback;
    }
  }

  /* ---------- 表示補助 ---------- */

  function showFormError(message) {
    els.formSuccess.hidden = true;
    els.formError.hidden = false;
    els.formError.textContent = message;
  }

  function showFormSuccess(message) {
    els.formError.hidden = true;
    els.formSuccess.hidden = false;
    els.formSuccess.textContent = message;
  }

  function hideFormMessages() {
    els.formError.hidden = true;
    els.formError.textContent = "";
    els.formSuccess.hidden = true;
    els.formSuccess.textContent = "";
  }

  function showSaveMessage(element, message, isError) {
    element.textContent = message;
    element.className = `save-message ${isError ? "error" : "success"}`;
    window.setTimeout(() => {
      element.textContent = "";
      element.className = "save-message";
    }, 2500);
  }

  /* ---------- 日時・文字列 ---------- */

  function toNonNegativeInt(value) {
    const number = Number.parseInt(value, 10);
    return Number.isFinite(number) && number >= 0 ? number : 0;
  }

  function parseDateInput(value) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function parseLocalDateTime(dateValue, timeValue) {
    const [year, month, day] = dateValue.split("-").map(Number);
    const [hour, minute] = timeValue.split(":").map(Number);
    return new Date(year, month - 1, day, hour, minute, 0, 0);
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function endOfDay(date) {
    return new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      23,
      59,
      59,
      999
    );
  }

  function firstDayOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  function startOfWeek(date) {
    return addDays(startOfDay(date), -date.getDay());
  }

  function addDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  }

  function addMonths(date, months) {
    return new Date(date.getFullYear(), date.getMonth() + months, 1);
  }

  function isSameDate(a, b) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function toDateInputValue(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
  }

  function toTimeInputValue(date) {
    return `${String(date.getHours()).padStart(2, "0")}:${String(
      date.getMinutes()
    ).padStart(2, "0")}`;
  }

  function toDateTimeLocalValue(date) {
    return `${toDateInputValue(date)}T${toTimeInputValue(date)}`;
  }

  function formatDate(date) {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function formatDateTime(date) {
    return `${formatDate(date)} ${formatTime(date)}`;
  }

  function formatTime(date) {
    return `${String(date.getHours()).padStart(2, "0")}:${String(
      date.getMinutes()
    ).padStart(2, "0")}`;
  }

  function formatDuration(totalMinutes) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0 && minutes > 0) return `${hours}時間${minutes}分`;
    if (hours > 0) return `${hours}時間`;
    return `${minutes}分`;
  }

  function compactTimestamp() {
    const now = new Date();
    return (
      `${toDateInputValue(now).replaceAll("-", "")}_` +
      `${String(now.getHours()).padStart(2, "0")}` +
      `${String(now.getMinutes()).padStart(2, "0")}` +
      `${String(now.getSeconds()).padStart(2, "0")}`
    );
  }

  function csvEscape(value) {
    const text = String(value ?? "");
    return `"${text.replaceAll('"', '""')}"`;
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }
})();
