"use client";

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { Icon } from "@/components/ui/Icon";

type ScheduleSlot = {
  day: string;
  startTime: string;
  endTime: string;
};

const weekDays = ["월", "화", "수", "목", "금", "토", "일"];

export default function ClassScheduleFields() {
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState("월");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");

  const hiddenValues = useMemo(() => {
    const first = slots[0];
    const daysOfWeek = weekDays.filter((weekDay) => slots.some((slot) => slot.day === weekDay)).join(",");
    const schedule = slots.map((slot) => `${slot.day} ${slot.startTime}~${slot.endTime}`).join(", ");
    return {
      daysOfWeek,
      startTime: first?.startTime ?? "",
      endTime: first?.endTime ?? "",
      schedule,
    };
  }, [slots]);

  function addSlot() {
    if (!startTime || !endTime) return;
    const nextSlot = { day, startTime, endTime };
    setSlots((current) => [...current.filter((slot) => slot.day !== day), nextSlot].sort((a, b) => weekDays.indexOf(a.day) - weekDays.indexOf(b.day)));
    setEditing(false);
    setStartTime("");
    setEndTime("");
  }

  function removeSlot(target: ScheduleSlot) {
    setSlots((current) => current.filter((slot) => !(slot.day === target.day && slot.startTime === target.startTime && slot.endTime === target.endTime)));
  }

  return (
    <div style={wrap}>
      <input type="hidden" name="daysOfWeek" value={hiddenValues.daysOfWeek} readOnly />
      <input type="hidden" name="startTime" value={hiddenValues.startTime} readOnly />
      <input type="hidden" name="endTime" value={hiddenValues.endTime} readOnly />
      <input type="hidden" name="schedule" value={hiddenValues.schedule} readOnly />

      <div style={tagRow}>
        {slots.length > 0 ? (
          slots.map((slot) => (
            <span key={`${slot.day}:${slot.startTime}:${slot.endTime}`} style={slotTag}>
              {slot.day} {slot.startTime}~{slot.endTime}
              <button type="button" onClick={() => removeSlot(slot)} style={removeButton} aria-label={`${slot.day} 일정 삭제`}>
                <Icon name="x" size={13} />
              </button>
            </span>
          ))
        ) : (
          <span style={emptyText}>미정</span>
        )}
        <button type="button" onClick={() => setEditing((value) => !value)} style={addButton} aria-label="수업 시간 추가">
          <Icon name="plus" size={16} />
        </button>
      </div>

      {editing ? (
        <div style={editorRow}>
          <select value={day} onChange={(event) => setDay(event.target.value)} style={select} aria-label="요일">
            {weekDays.map((weekDay) => (
              <option key={weekDay} value={weekDay}>
                {weekDay}
              </option>
            ))}
          </select>
          <input value={startTime} onChange={(event) => setStartTime(event.target.value)} type="time" style={timeInput} aria-label="시작 시간" />
          <span style={inlineText}>부터</span>
          <input value={endTime} onChange={(event) => setEndTime(event.target.value)} type="time" style={timeInput} aria-label="종료 시간" />
          <button type="button" onClick={addSlot} disabled={!startTime || !endTime} style={!startTime || !endTime ? disabledDoneButton : doneButton}>
            완료
          </button>
        </div>
      ) : null}
    </div>
  );
}

const wrap: CSSProperties = { display: "grid", gap: 8, minWidth: 0 };
const tagRow: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6, flexWrap: "wrap", minHeight: 36 };
const emptyText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 13, fontWeight: 850, marginRight: 2 };
const slotTag: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  minHeight: 30,
  border: "1px solid var(--asc-border-subtle)",
  borderRadius: "var(--asc-radius-md)",
  background: "var(--asc-bg-subtle)",
  color: "var(--asc-text)",
  padding: "0 7px 0 9px",
  fontSize: 13,
  fontWeight: 900,
};
const addButton: CSSProperties = {
  width: 34,
  height: 34,
  display: "inline-grid",
  placeItems: "center",
  border: "1px solid var(--asc-border-subtle)",
  borderRadius: "var(--asc-radius-md)",
  background: "var(--asc-surface)",
  color: "var(--asc-primary)",
  cursor: "pointer",
};
const removeButton: CSSProperties = {
  width: 20,
  height: 20,
  display: "inline-grid",
  placeItems: "center",
  border: 0,
  borderRadius: "var(--asc-radius-sm)",
  background: "transparent",
  color: "var(--asc-text-muted)",
  padding: 0,
  cursor: "pointer",
};
const editorRow: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" };
const select: CSSProperties = {
  minHeight: 34,
  border: "1px solid var(--asc-border)",
  borderRadius: "var(--asc-radius-md)",
  background: "var(--asc-surface)",
  color: "var(--asc-text)",
  padding: "6px 9px",
  fontSize: 13,
  fontWeight: 850,
};
const timeInput: CSSProperties = { ...select, width: 132 };
const inlineText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 13, fontWeight: 850 };
const doneButton: CSSProperties = {
  minHeight: 34,
  border: "1px solid var(--asc-primary)",
  borderRadius: "var(--asc-radius-md)",
  background: "var(--asc-primary)",
  color: "#fff",
  padding: "0 12px",
  fontSize: 13,
  fontWeight: 950,
  cursor: "pointer",
};
const disabledDoneButton: CSSProperties = { ...doneButton, opacity: 0.45, cursor: "not-allowed" };
