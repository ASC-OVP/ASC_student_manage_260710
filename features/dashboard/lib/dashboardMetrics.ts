import {
  DASHBOARD_INBOX_LIMIT,
  DASHBOARD_SEVERITY_ORDER,
  DASHBOARD_SIGNAL_LABELS,
  DASHBOARD_WIDGET_LIMIT,
  PAYMENT_MATERIALS_UNAVAILABLE_REASON,
} from "@/features/dashboard/constants";
import type { DashboardRawData, DashboardQueryUser } from "@/features/dashboard/lib/dashboardQueries";
import {
  assignmentText,
  attendanceStatusText,
  buildContextLabel,
  clipDashboardText,
  formatDateTime,
  formatYmd,
  isPositiveAttendanceStatus,
  messageStatusText,
  omrStatusText,
  studentStatusText,
} from "@/features/dashboard/lib/dashboardFormatters";
import type {
  CommunicationWidgetData,
  DashboardAction,
  DashboardAnnouncementNotice,
  DashboardFilterOption,
  DashboardSignalSeverity,
  DashboardSignalType,
  DashboardSummaryCard,
  DashboardViewData,
  ManagementStudentItem,
  OmrScoreWidgetData,
  OperationsInboxItem,
  RecentActivityItem,
  TodayClassOperation,
} from "@/features/dashboard/types";
import { effectiveClassStatus, formatClassSchedule, parseClassDaysOfWeek } from "@/lib/classGroups";
import { generatedLessonDates } from "@/features/classes/lib/lessonScheduleCore";
import { roleText } from "@/lib/auth";
import { withJosa } from "@/lib/koreanParticles";

export function percentMetric(value: number, total: number) {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

function normalizedStatus(value: string | null | undefined) {
  return String(value ?? "").trim().toUpperCase();
}

function isCompletedAssignmentStatus(status: string | null | undefined) {
  const value = normalizedStatus(status);
  return Boolean(value) && !["UNCHECKED", "MISSING", "NONE", "NO", "N", "X", "미체크", "미확인", "미제출"].includes(value);
}

function isIncompleteAssignmentStatus(status: string | null | undefined) {
  const value = normalizedStatus(status);
  return ["UNCHECKED", "MISSING", "NONE", "NO", "N", "X", "미체크", "미확인", "미제출"].includes(value);
}

export function buildDashboardViewData({
  raw,
  user,
  today,
}: {
  raw: DashboardRawData;
  user: DashboardQueryUser;
  today: string;
}): DashboardViewData {
  const classNameByStudentId = new Map<string, string>();
  const classIdByStudentId = new Map<string, string>();
  const todayStudentIds = new Set<string>();
  const todayClassIds = new Set<string>();

  const todayClasses = raw.classGroups
    .filter((classGroup) => isClassOnDate(classGroup, today))
    .map((classGroup) => {
      todayClassIds.add(classGroup.id);
      for (const membership of classGroup.studentClasses) {
        classNameByStudentId.set(membership.studentId, classGroup.name);
        classIdByStudentId.set(membership.studentId, classGroup.id);
        todayStudentIds.add(membership.studentId);
      }
      return classGroup;
    });

  for (const classGroup of raw.classGroups) {
    for (const membership of classGroup.studentClasses) {
      if (!classNameByStudentId.has(membership.studentId)) {
        classNameByStudentId.set(membership.studentId, classGroup.name);
        classIdByStudentId.set(membership.studentId, classGroup.id);
      }
    }
  }

  for (const record of raw.todayAttendance) todayStudentIds.add(record.studentId);
  for (const record of raw.todayAssignments) todayStudentIds.add(record.studentId);

  const todayClassAttendance = raw.todayAttendance.filter((record) => todayStudentIds.has(record.studentId));
  const todayClassAssignments = raw.todayAssignments.filter((record) => todayStudentIds.has(record.studentId));
  const issueAttendance = todayClassAttendance.filter((record) => !isPositiveAttendanceStatus(record.status));
  const assignmentIssues = todayClassAssignments.filter((record) => isIncompleteAssignmentStatus(record.status));

  const todayTargetStudentCount = todayStudentIds.size;
  const attendanceChecked = todayClassAttendance.length;
  const attendanceUnchecked = Math.max(todayTargetStudentCount - attendanceChecked, 0);
  const assignmentDone = todayClassAssignments.filter((record) => isCompletedAssignmentStatus(record.status)).length;

  const todayClassOperations = buildTodayClasses({
    raw,
    today,
    todayClassIds,
  });

  const inboxItems = sortInboxItems([
    ...buildTaskSignals(raw, user, today),
    ...buildAttendanceSignals({ raw, user, today, todayClasses, todayStudentIds, classNameByStudentId, classIdByStudentId }),
    ...buildAssignmentSignals({ raw, user, today, todayClasses, todayStudentIds, classNameByStudentId, classIdByStudentId }),
    ...buildStudentSignals({ raw, user, classNameByStudentId, classIdByStudentId }),
    ...buildMessageSignals(raw, user),
    ...buildOmrSignals(raw, user),
  ]).slice(0, DASHBOARD_INBOX_LIMIT);

  const managementStudents = buildManagementStudents({
    raw,
    issueAttendance,
    assignmentIssues,
    classNameByStudentId,
  });

  const communication = buildCommunicationWidget(raw);
  const omrScore = buildOmrWidget(raw);
  const recentActivities = buildRecentActivities(raw);
  const announcements = buildAnnouncementNotices(raw);

  return {
    academyName: user.academy.name,
    today,
    generatedAtLabel: formatDateTime(new Date()),
    userRole: user.role,
    userRoleLabel: roleText(user.role),
    scopeLabel: scopeLabel(user.role),
    summaryCards: buildSummaryCards({
      raw,
      today,
      attendanceChecked,
      attendanceTarget: todayTargetStudentCount,
      attendanceUnchecked,
      assignmentTarget: todayTargetStudentCount,
      assignmentDone,
      omrIssueCount: omrScore.issueCount,
    }),
    inboxItems,
    todayClasses: todayClassOperations,
    managementStudents,
    communication,
    omrScore,
    paymentMaterials: {
      status: "unavailable",
      reason: PAYMENT_MATERIALS_UNAVAILABLE_REASON,
    },
    recentActivities,
    announcements,
    filterOptions: buildFilterOptions({ raw, inboxItems }),
  };
}

function buildAnnouncementNotices(raw: DashboardRawData): DashboardAnnouncementNotice[] {
  const priorityRank: Record<string, number> = { URGENT: 0, IMPORTANT: 1 };

  return raw.importantAnnouncements
    .map((announcement) => ({
      id: announcement.id,
      title: announcement.title,
      content: announcement.content,
      priority: announcement.priority,
      authorName: announcement.author.name,
      createdAt: announcement.createdAt,
    }))
    .sort((a, b) => {
      const rankDiff = (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2);
      if (rankDiff !== 0) return rankDiff;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
}

function buildTaskSignals(raw: DashboardRawData, user: DashboardQueryUser, today: string): OperationsInboxItem[] {
  const taskByOwner = new Map<string, { id: string; name: string; tasks: DashboardRawData["openTasks"] }>();
  const adminView = user.role === "ADMIN" || user.role === "MANAGER";

  for (const task of raw.openTasks) {
    if (!isTaskDueForTodayQueue(task, today)) continue;
    const assignees = taskAssignees(task);
    const owners = adminView ? assignees : assignees.filter((assignee) => assignee.id === user.id);
    for (const assignee of owners) {
      let bucket = taskByOwner.get(assignee.id);
      if (!bucket) {
        bucket = { id: assignee.id, name: assignee.name, tasks: [] };
        taskByOwner.set(assignee.id, bucket);
      }
      bucket.tasks.push(task);
    }
  }

  return [...taskByOwner.values()].map((bucket) => {
    const urgentCount = bucket.tasks.filter((task) => task.priority === "URGENT" || task.status === "OVERDUE").length;
    const highCount = bucket.tasks.filter((task) => task.priority === "HIGH").length;
    const overdueCount = bucket.tasks.filter((task) => task.status === "OVERDUE" || (task.dueDate && toYmd(task.dueDate) < today)).length;
    const firstTask = bucket.tasks[0];
    const href = adminView ? `/tasks?assignee=${bucket.id}` : "/tasks";
    const severity: DashboardSignalSeverity = urgentCount > 0 || overdueCount > 0 ? "critical" : "warning";

    return {
      id: `task-summary:${bucket.id}:${today}`,
      type: "task",
      severity,
      title: adminView ? `${withJosa(bucket.name, "이/가")} 오늘의 업무를 완료하지 못했습니다.` : "오늘의 업무를 완료하지 못했습니다.",
      targetLabel: `${bucket.tasks.length}건 미완료`,
      contextLabel: buildContextLabel([overdueCount > 0 ? `기한 초과 ${overdueCount}건` : null, urgentCount > 0 ? `긴급 ${urgentCount}건` : null, highCount > 0 ? `높음 ${highCount}건` : null]),
      reason: bucket.tasks.length > 1 ? "미완료 업무가 여러 건 있어 요약으로 표시합니다." : `${firstTask.title} 업무가 아직 완료되지 않았습니다.`,
      statusLabel: "미완료",
      ownerLabel: bucket.name,
      ownerId: bucket.id,
      classGroupId: firstTask.classGroup?.id,
      className: firstTask.classGroup?.name,
      studentId: firstTask.student?.id,
      timeLabel: overdueCount > 0 ? "기한 초과 포함" : `${formatYmd(today)} 기준`,
      dueKey: today,
      dateScope: "today",
      isMine: bucket.id === user.id,
      href,
      actions: [{ label: "업무 확인", href, tone: "primary" }],
      recentRecords: [
        { id: `${bucket.id}:count`, label: "미완료", value: `${bucket.tasks.length}건` },
        { id: `${bucket.id}:urgent`, label: "긴급/초과", value: `${urgentCount + overdueCount}건` },
      ],
      searchText: searchText([bucket.name, ...bucket.tasks.map((task) => task.title), ...bucket.tasks.map((task) => task.description)]),
    };
  });
}

function taskAssignees(task: DashboardRawData["openTasks"][number]) {
  const assignees = task.assignees.length > 0
    ? task.assignees.map((assignment) => assignment.assignee)
    : [task.assignee];
  return [...new Map(assignees.map((assignee) => [assignee.id, assignee])).values()];
}

function isTaskDueForTodayQueue(task: DashboardRawData["openTasks"][number], today: string) {
  if (task.dueDate && toYmd(task.dueDate) === today) return true;
  if (task.scheduledDate && task.scheduledDate === today) return true;
  return false;
}

function buildAttendanceSignals({
  raw,
  user,
  today,
  todayClasses,
  todayStudentIds,
  classNameByStudentId,
  classIdByStudentId,
}: {
  raw: DashboardRawData;
  user: DashboardQueryUser;
  today: string;
  todayClasses: DashboardRawData["classGroups"];
  todayStudentIds: Set<string>;
  classNameByStudentId: Map<string, string>;
  classIdByStudentId: Map<string, string>;
}): OperationsInboxItem[] {
  const checkedIds = new Set(raw.todayAttendance.map((record) => record.studentId));
  const items: OperationsInboxItem[] = [];

  for (const classGroup of todayClasses) {
    const studentIds = classGroup.studentClasses.map((membership) => membership.studentId);
    const checked = studentIds.filter((studentId) => checkedIds.has(studentId)).length;
    const missing = Math.max(studentIds.length - checked, 0);
    if (missing <= 0) continue;
    const href = studentQuickHref(today, "attendance", classGroup);

    items.push({
      id: `attendance-class:${classGroup.id}`,
      type: "attendance",
      severity: "warning",
      title: "오늘 출석 체크 미완료",
      targetLabel: classGroup.name,
      contextLabel: buildContextLabel([classGroup.teacher?.name, formatClassSchedule(classGroup)]),
      reason: `${missing}명 출석 체크가 아직 비어 있습니다.`,
      statusLabel: "미체크",
      ownerLabel: classGroup.teacher?.name ?? classGroup.assistant?.name ?? "담당 미정",
      ownerId: classGroup.teacher?.id ?? classGroup.assistant?.id,
      classGroupId: classGroup.id,
      className: classGroup.name,
      timeLabel: `${formatYmd(today)} 기준`,
      dateKey: today,
      dateScope: "today",
      isMine: isClassMine(classGroup, user.id),
      href,
      actions: [
        { label: "출석 체크", href, tone: "primary" },
        { label: "반 보기", href: `/classes/${classGroup.id}`, tone: "secondary" },
      ],
      recentRecords: [
        { id: `${classGroup.id}:checked`, label: "출석 체크", value: `${checked}/${studentIds.length}` },
        { id: `${classGroup.id}:schedule`, label: "수업", value: formatClassSchedule(classGroup) },
      ],
      searchText: searchText([classGroup.name, classGroup.teacher?.name, "출석 미체크"]),
    });
  }

  for (const record of raw.todayAttendance) {
    if (!todayStudentIds.has(record.studentId) || isPositiveAttendanceStatus(record.status)) continue;
    const className = classNameByStudentId.get(record.studentId) ?? "오늘 수업";
    const classGroupId = classIdByStudentId.get(record.studentId);
    const statusLabel = attendanceStatusText(record.status);
    const severity: DashboardSignalSeverity = ["ABSENT", "SKIP", "결석", "출튀", "x", "X"].includes(record.status) ? "critical" : "warning";

    items.push({
      id: `attendance:${record.id}`,
      type: "attendance",
      severity,
      title: `${statusLabel} 학생 확인`,
      targetLabel: record.student.name,
      contextLabel: buildContextLabel([record.student.schoolName, record.student.grade, className]),
      reason: `오늘 출석 상태가 ${withJosa(statusLabel, "으로/로")} 기록되었습니다.`,
      statusLabel,
      ownerLabel: "담당 확인 필요",
      classGroupId,
      className,
      studentId: record.studentId,
      timeLabel: formatDateTime(record.updatedAt),
      dateKey: today,
      dateScope: "today",
      isMine: record.student.teacherId === user.id || record.student.assistantId === user.id,
      href: `/students/${record.studentId}?tab=attendance`,
      actions: [
        { label: "학생 보기", href: `/students/${record.studentId}?tab=attendance`, tone: "primary" },
        { label: "문자 보내기", href: `/messages?studentId=${record.studentId}`, tone: "secondary" },
        classGroupId ? { label: "반 보기", href: `/classes/${classGroupId}`, tone: "secondary" } : { label: "학생 현황", href: "/students", tone: "secondary" },
      ],
      recentRecords: [
        { id: `${record.id}:status`, label: "출석 상태", value: statusLabel },
        { id: `${record.id}:updated`, label: "기록", value: formatDateTime(record.updatedAt) },
      ],
      searchText: searchText([record.student.name, record.student.schoolName, record.student.grade, className, statusLabel, record.memo]),
    });
  }

  return items;
}

function buildAssignmentSignals({
  raw,
  user,
  today,
  todayClasses,
  todayStudentIds,
  classNameByStudentId,
  classIdByStudentId,
}: {
  raw: DashboardRawData;
  user: DashboardQueryUser;
  today: string;
  todayClasses: DashboardRawData["classGroups"];
  todayStudentIds: Set<string>;
  classNameByStudentId: Map<string, string>;
  classIdByStudentId: Map<string, string>;
}): OperationsInboxItem[] {
  const checkedIds = new Set(raw.todayAssignments.filter((record) => isCompletedAssignmentStatus(record.status)).map((record) => record.studentId));
  const items: OperationsInboxItem[] = [];

  for (const classGroup of todayClasses) {
    const studentIds = classGroup.studentClasses.map((membership) => membership.studentId);
    const checked = studentIds.filter((studentId) => checkedIds.has(studentId)).length;
    const missing = Math.max(studentIds.length - checked, 0);
    if (missing <= 0) continue;
    const href = studentQuickHref(today, "assignment", classGroup);

    items.push({
      id: `assignment-class:${classGroup.id}`,
      type: "assignment",
      severity: "warning",
      title: "오늘 과제 체크 미완료",
      targetLabel: classGroup.name,
      contextLabel: buildContextLabel([classGroup.teacher?.name, formatClassSchedule(classGroup)]),
      reason: `${missing}명 과제 체크가 아직 비어 있습니다.`,
      statusLabel: "미체크",
      ownerLabel: classGroup.teacher?.name ?? classGroup.assistant?.name ?? "담당 미정",
      ownerId: classGroup.teacher?.id ?? classGroup.assistant?.id,
      classGroupId: classGroup.id,
      className: classGroup.name,
      timeLabel: `${formatYmd(today)} 기준`,
      dateKey: today,
      dateScope: "today",
      isMine: isClassMine(classGroup, user.id),
      href,
      actions: [
        { label: "과제 체크", href, tone: "primary" },
        { label: "반 보기", href: `/classes/${classGroup.id}`, tone: "secondary" },
      ],
      recentRecords: [
        { id: `${classGroup.id}:checked`, label: "과제 체크", value: `${checked}/${studentIds.length}` },
        { id: `${classGroup.id}:schedule`, label: "수업", value: formatClassSchedule(classGroup) },
      ],
      searchText: searchText([classGroup.name, classGroup.teacher?.name, "과제 미체크"]),
    });
  }

  for (const record of raw.todayAssignments) {
    if (!todayStudentIds.has(record.studentId) || !isIncompleteAssignmentStatus(record.status)) continue;
    const className = classNameByStudentId.get(record.studentId) ?? "오늘 수업";
    const classGroupId = classIdByStudentId.get(record.studentId);
    const statusLabel = assignmentText[record.status] ?? record.status;

    items.push({
      id: `assignment:${record.id}`,
      type: "assignment",
      severity: isIncompleteAssignmentStatus(record.status) ? "critical" : "warning",
      title: "과제 제출 확인 필요",
      targetLabel: record.student.name,
      contextLabel: buildContextLabel([record.student.schoolName, record.student.grade, className]),
      reason: `${record.title} 상태가 ${statusLabel}입니다.`,
      statusLabel,
      ownerLabel: "담당 확인 필요",
      classGroupId,
      className,
      studentId: record.studentId,
      timeLabel: formatDateTime(record.updatedAt),
      dateKey: today,
      dateScope: "today",
      isMine: record.student.teacherId === user.id || record.student.assistantId === user.id,
      href: `/students/${record.studentId}?tab=assignment`,
      actions: [
        { label: "학생 보기", href: `/students/${record.studentId}?tab=assignment`, tone: "primary" },
        { label: "업무 생성", href: `/tasks/new?studentId=${record.studentId}`, tone: "secondary" },
        { label: "문자 보내기", href: `/messages?studentId=${record.studentId}`, tone: "secondary" },
      ],
      recentRecords: [
        { id: `${record.id}:title`, label: "과제", value: record.title },
        { id: `${record.id}:status`, label: "상태", value: statusLabel },
      ],
      searchText: searchText([record.student.name, record.student.schoolName, record.student.grade, className, record.title, statusLabel, record.memo]),
    });
  }

  return items;
}

function buildStudentSignals({
  raw,
  user,
  classNameByStudentId,
  classIdByStudentId,
}: {
  raw: DashboardRawData;
  user: DashboardQueryUser;
  classNameByStudentId: Map<string, string>;
  classIdByStudentId: Map<string, string>;
}): OperationsInboxItem[] {
  return raw.attentionStudents.map((student) => {
    const className = student.studentClasses[0]?.classGroup.name ?? classNameByStudentId.get(student.id) ?? "반 미지정";
    const classGroupId = student.studentClasses[0]?.classGroup.id ?? classIdByStudentId.get(student.id);
    const reasons = [];
    if (student.status === "WATCH") reasons.push("주의 상태");
    if (student.status === "PAUSED" || student.status === "LEFT") reasons.push(`${studentStatusText[student.status] ?? student.status} 상태`);
    if (student.memos[0]) reasons.push("중요 메모 있음");
    const reason = reasons.join(" · ") || "확인 필요";

    return {
      id: `student:${student.id}`,
      type: "student",
      severity: student.status === "LEFT" ? "critical" : "warning",
      title: "관리 필요 학생",
      targetLabel: student.name,
      contextLabel: buildContextLabel([student.schoolName, student.grade, className]),
      reason,
      statusLabel: studentStatusText[student.status] ?? student.status,
      ownerLabel: student.teacher?.name ?? student.assistant?.name ?? "담당 미정",
      ownerId: student.teacher?.id ?? student.assistant?.id ?? undefined,
      classGroupId,
      className,
      studentId: student.id,
      timeLabel: student.memos[0] ? formatDateTime(student.memos[0].createdAt) : formatDateTime(student.updatedAt),
      dateScope: "recent",
      isMine: student.teacherId === user.id || student.assistantId === user.id,
      href: `/students/${student.id}`,
      actions: [
        { label: "학생 보기", href: `/students/${student.id}`, tone: "primary" },
        { label: "메모 확인", href: `/students/${student.id}?tab=memos`, tone: "secondary" },
        { label: "업무 생성", href: `/tasks/new?studentId=${student.id}`, tone: "secondary" },
      ],
      recentRecords: [
        { id: `${student.id}:reason`, label: "사유", value: reason },
        { id: `${student.id}:memo`, label: "최근 중요 메모", value: clipDashboardText(student.memos[0]?.content ?? "중요 메모 없음", 80) },
      ],
      searchText: searchText([student.name, student.schoolName, student.grade, className, reason, student.memos[0]?.content]),
    };
  });
}

function buildMessageSignals(raw: DashboardRawData, user: DashboardQueryUser): OperationsInboxItem[] {
  return raw.messageRecipients.map((recipient) => {
    const failed = recipient.status === "FAILED" || recipient.job.status === "FAILED" || recipient.job.status === "PARTIAL_FAILED";
    const title = failed ? "문자 발송 실패 확인" : "문자 발송 상태 확인";
    const targetLabel = recipient.student?.name ?? recipient.receiverName;
    const statusLabel = messageStatusText(recipient.status);
    const dateKey = toYmd(recipient.createdAt);

    return {
      id: `message:${recipient.id}`,
      type: "message",
      severity: failed ? "critical" : "warning",
      title,
      targetLabel,
      contextLabel: buildContextLabel([recipient.student?.schoolName, recipient.student?.grade, recipient.recipientType]),
      reason: recipient.errorMessage ? `발송 오류: ${clipDashboardText(recipient.errorMessage, 72)}` : `${recipient.job.title} 상태를 확인해야 합니다.`,
      statusLabel,
      ownerLabel: "문자 담당",
      studentId: recipient.studentId ?? undefined,
      timeLabel: formatDateTime(recipient.createdAt),
      dateKey,
      dateScope: "recent",
      isMine: recipient.student?.teacherId === user.id || recipient.student?.assistantId === user.id,
      href: "/messages",
      actions: compactActions([
        { label: "문자 기록", href: "/messages", tone: "primary" },
        recipient.studentId ? { label: "학생 보기", href: `/students/${recipient.studentId}`, tone: "secondary" } : null,
      ]),
      recentRecords: [
        { id: `${recipient.id}:job`, label: "발송 작업", value: recipient.job.title, href: "/messages" },
        { id: `${recipient.id}:status`, label: "수신자 상태", value: statusLabel },
      ],
      searchText: searchText([recipient.receiverName, recipient.student?.name, recipient.job.title, recipient.messageText, recipient.errorMessage, statusLabel]),
    };
  });
}

function buildOmrSignals(raw: DashboardRawData, user: DashboardQueryUser): OperationsInboxItem[] {
  return raw.omrUploads.map((upload) => {
    const reviewAnswerCount = upload.recognizedAnswers.filter((answer) => answer.status === "REVIEW_NEEDED" || answer.status === "MULTIPLE").length;
    const reviewResultCount = upload.results.reduce((sum, result) => sum + result.reviewNeededCount, 0);
    const failed = upload.recognizeStatus === "FAILED" || upload.gradingStatus === "FAILED";
    const needsMatch = ["NEEDS_PHONE", "MULTIPLE_MATCHES", "NOT_FOUND"].includes(upload.matchStatus);
    const statusLabel = failed ? "실패" : needsMatch ? omrStatusText(upload.matchStatus) : reviewAnswerCount + reviewResultCount > 0 ? "검수 필요" : omrStatusText(upload.gradingStatus);
    const targetLabel = upload.student?.name ?? (upload.phoneLast8 ? `전화번호 ${upload.phoneLast8}` : upload.fileName);
    const classGroup = upload.exam?.classGroup;
    const dateKey = toYmd(upload.updatedAt);

    return {
      id: `omr:${upload.id}`,
      type: "omr",
      severity: failed ? "critical" : "warning",
      title: needsMatch ? "OMR 학생 매칭 필요" : failed ? "OMR 처리 실패" : "OMR 검토 필요",
      targetLabel,
      contextLabel: buildContextLabel([upload.exam?.title, classGroup?.name, upload.student?.schoolName, upload.student?.grade]),
      reason: needsMatch
        ? `학생 매칭 상태가 ${omrStatusText(upload.matchStatus)}입니다.`
        : failed
          ? "OMR 인식 또는 채점이 실패했습니다."
          : `검수 필요한 답안/결과가 ${reviewAnswerCount + reviewResultCount}개 있습니다.`,
      statusLabel,
      ownerLabel: classGroup?.teacherId ? "담당 강사" : "OMR 담당",
      classGroupId: classGroup?.id ?? upload.exam?.classGroupId ?? undefined,
      className: classGroup?.name,
      studentId: upload.studentId ?? undefined,
      timeLabel: formatDateTime(upload.updatedAt),
      dateKey,
      dateScope: "recent",
      isMine: upload.student?.teacherId === user.id || upload.student?.assistantId === user.id || classGroup?.teacherId === user.id || classGroup?.assistantId === user.id,
      href: "/omr",
      actions: compactActions([
        { label: "OMR 검토", href: "/omr", tone: "primary" },
        upload.studentId ? { label: "학생 보기", href: `/students/${upload.studentId}`, tone: "secondary" } : null,
        classGroup ? { label: "반 보기", href: `/classes/${classGroup.id}`, tone: "secondary" } : null,
      ]),
      recentRecords: [
        { id: `${upload.id}:recognize`, label: "인식", value: omrStatusText(upload.recognizeStatus) },
        { id: `${upload.id}:grading`, label: "채점", value: omrStatusText(upload.gradingStatus) },
      ],
      searchText: searchText([upload.fileName, upload.student?.name, upload.exam?.title, classGroup?.name, statusLabel]),
    };
  });
}

function buildTodayClasses({
  raw,
  today,
  todayClassIds,
}: {
  raw: DashboardRawData;
  today: string;
  todayClassIds: Set<string>;
}): TodayClassOperation[] {
  return raw.classGroups
    .filter((classGroup) => todayClassIds.has(classGroup.id))
    .map((classGroup) => {
      const studentIds = classGroup.studentClasses.map((membership) => membership.studentId);
      const attendanceChecked = raw.todayAttendance.filter((record) => studentIds.includes(record.studentId)).length;
      const assignmentChecked = raw.todayAssignments.filter((record) => studentIds.includes(record.studentId) && isCompletedAssignmentStatus(record.status)).length;
      const attendanceIssues = raw.todayAttendance.filter((record) => studentIds.includes(record.studentId) && !isPositiveAttendanceStatus(record.status)).length;
      const assignmentIssues = raw.todayAssignments.filter((record) => studentIds.includes(record.studentId) && isIncompleteAssignmentStatus(record.status)).length;
      const missingChecks = Math.max(studentIds.length - attendanceChecked, 0) + Math.max(studentIds.length - assignmentChecked, 0);
      const issueCount = attendanceIssues + assignmentIssues + missingChecks;
      const severity: DashboardSignalSeverity = issueCount > 0 ? "warning" : "success";

      return {
        id: classGroup.id,
        name: classGroup.name,
        scheduleLabel: formatClassSchedule(classGroup),
        teacherLabel: classGroup.teacher?.name ?? classGroup.assistant?.name ?? "담당 미정",
        roomLabel: classGroup.room ?? "-",
        studentCount: studentIds.length,
        attendanceChecked,
        assignmentChecked,
        issueCount,
        statusLabel: issueCount > 0 ? "확인 필요" : "정상",
        severity,
        href: `/classes/${classGroup.id}`,
        attendanceHref: studentQuickHref(today, "attendance", classGroup),
        assignmentHref: studentQuickHref(today, "assignment", classGroup),
      };
    })
    .sort((a, b) => b.issueCount - a.issueCount || a.name.localeCompare(b.name))
    .slice(0, DASHBOARD_WIDGET_LIMIT);
}

function buildManagementStudents({
  raw,
  issueAttendance,
  assignmentIssues,
  classNameByStudentId,
}: {
  raw: DashboardRawData;
  issueAttendance: DashboardRawData["todayAttendance"];
  assignmentIssues: DashboardRawData["todayAssignments"];
  classNameByStudentId: Map<string, string>;
}): ManagementStudentItem[] {
  const rows = new Map<string, ManagementStudentItem>();

  for (const student of raw.attentionStudents) {
    const className = student.studentClasses[0]?.classGroup.name ?? classNameByStudentId.get(student.id) ?? "반 미지정";
    const reasons = [];
    if (student.status === "WATCH") reasons.push("주의 상태");
    if (student.status === "PAUSED" || student.status === "LEFT") reasons.push(studentStatusText[student.status] ?? student.status);
    if (student.memos[0]) reasons.push("중요 메모");
    rows.set(student.id, {
      id: student.id,
      name: student.name,
      className,
      contextLabel: buildContextLabel([student.schoolName, student.grade, student.teacher?.name]),
      reason: reasons.join(" · ") || "확인 필요",
      statusLabel: studentStatusText[student.status] ?? student.status,
      severity: student.status === "LEFT" ? "critical" : "warning",
      href: `/students/${student.id}`,
    });
  }

  for (const record of issueAttendance) {
    if (rows.has(record.studentId)) continue;
    const className = classNameByStudentId.get(record.studentId) ?? "오늘 수업";
    rows.set(record.studentId, {
      id: record.studentId,
      name: record.student.name,
      className,
      contextLabel: buildContextLabel([record.student.schoolName, record.student.grade, className]),
      reason: `출결 확인 · ${attendanceStatusText(record.status)}`,
      statusLabel: studentStatusText[record.student.status] ?? record.student.status,
      severity: record.status === "ABSENT" || record.status === "SKIP" ? "critical" : "warning",
      href: `/students/${record.studentId}?tab=attendance`,
    });
  }

  for (const record of assignmentIssues) {
    if (rows.has(record.studentId)) continue;
    const className = classNameByStudentId.get(record.studentId) ?? "오늘 수업";
    rows.set(record.studentId, {
      id: record.studentId,
      name: record.student.name,
      className,
      contextLabel: buildContextLabel([record.student.schoolName, record.student.grade, className]),
      reason: `과제 확인 · ${assignmentText[record.status] ?? record.status}`,
      statusLabel: studentStatusText[record.student.status] ?? record.student.status,
      severity: record.status === "MISSING" ? "critical" : "warning",
      href: `/students/${record.studentId}?tab=assignment`,
    });
  }

  return [...rows.values()]
    .sort((a, b) => DASHBOARD_SEVERITY_ORDER[a.severity] - DASHBOARD_SEVERITY_ORDER[b.severity] || a.name.localeCompare(b.name))
    .slice(0, DASHBOARD_WIDGET_LIMIT);
}

function buildCommunicationWidget(raw: DashboardRawData): CommunicationWidgetData {
  const items = raw.messageRecipients
    .map((recipient) => ({
      id: recipient.id,
      title: recipient.student?.name ?? recipient.receiverName,
      meta: clipDashboardText(`${recipient.job.title} · ${recipient.errorMessage ?? recipient.messageText}`, 82),
      statusLabel: messageStatusText(recipient.status),
      severity: recipient.status === "FAILED" ? "critical" as const : "warning" as const,
      href: "/messages",
    }));
  return { issueCount: items.length, items: items.slice(0, DASHBOARD_WIDGET_LIMIT) };
}

function buildOmrWidget(raw: DashboardRawData): OmrScoreWidgetData {
  const items = raw.omrUploads.map((upload) => {
    const reviewNeeded = upload.recognizedAnswers.filter((answer) => answer.status === "REVIEW_NEEDED" || answer.status === "MULTIPLE").length + upload.results.reduce((sum, result) => sum + result.reviewNeededCount, 0);
    const failed = upload.recognizeStatus === "FAILED" || upload.gradingStatus === "FAILED";
    return {
      id: upload.id,
      title: upload.student?.name ?? upload.exam?.title ?? upload.fileName,
      meta: clipDashboardText(`${upload.exam?.title ?? "시험 미지정"} · ${upload.fileName}`, 82),
      statusLabel: failed ? "실패" : reviewNeeded > 0 ? `검수 ${reviewNeeded}개` : omrStatusText(upload.gradingStatus),
      severity: failed ? "critical" as const : "warning" as const,
      href: "/omr",
    };
  });
  return { issueCount: items.length, items: items.slice(0, DASHBOARD_WIDGET_LIMIT) };
}

function buildRecentActivities(raw: DashboardRawData): RecentActivityItem[] {
  const activities: RecentActivityItem[] = [
    ...raw.studentMemos.map((memo) => ({
      id: `studentMemo:${memo.id}`,
      label: memo.isImportant ? "중요 학생 메모" : "학생 메모",
      title: memo.student.name,
      meta: `${memo.writer.name} · ${clipDashboardText(memo.content, 72)}`,
      href: `/students/${memo.studentId}?tab=memos`,
      severity: memo.isImportant ? "warning" as const : "routine" as const,
    })),
    ...raw.classMemos.map((memo) => ({
      id: `classMemo:${memo.id}`,
      label: "반 메모",
      title: memo.classGroup.name,
      meta: `${memo.writer.name} · ${clipDashboardText(memo.content, 72)}`,
      href: `/classes/${memo.classGroupId}`,
      severity: "routine" as const,
    })),
    ...raw.taskComments.map((comment) => ({
      id: `taskComment:${comment.id}`,
      label: "업무 댓글",
      title: comment.task.title,
      meta: `${comment.writer.name} · ${clipDashboardText(comment.content, 72)}`,
      href: `/tasks/${comment.taskId}`,
      severity: "routine" as const,
    })),
    ...raw.messageRecipients.map((recipient) => ({
      id: `messageActivity:${recipient.id}`,
      label: "문자",
      title: recipient.student?.name ?? recipient.receiverName,
      meta: `${recipient.job.title} · ${messageStatusText(recipient.status)}`,
      href: "/messages",
      severity: recipient.status === "FAILED" ? "critical" as const : "warning" as const,
    })),
    ...raw.omrUploads.map((upload) => ({
      id: `omrActivity:${upload.id}`,
      label: "OMR",
      title: upload.student?.name ?? upload.exam?.title ?? upload.fileName,
      meta: `${omrStatusText(upload.recognizeStatus)} · ${omrStatusText(upload.gradingStatus)}`,
      href: "/omr",
      severity: upload.recognizeStatus === "FAILED" || upload.gradingStatus === "FAILED" ? "critical" as const : "warning" as const,
    })),
  ];

  return activities.slice(0, DASHBOARD_WIDGET_LIMIT);
}

function buildSummaryCards({
  raw,
  today,
  attendanceChecked,
  attendanceTarget,
  attendanceUnchecked,
  assignmentTarget,
  assignmentDone,
  omrIssueCount,
}: {
  raw: DashboardRawData;
  today: string;
  attendanceChecked: number;
  attendanceTarget: number;
  attendanceUnchecked: number;
  assignmentTarget: number;
  assignmentDone: number;
  omrIssueCount: number;
}): DashboardSummaryCard[] {
  const assignmentMissing = Math.max(assignmentTarget - assignmentDone, 0);
  const todayExamSummary = buildTodayExamSummary(raw, today);
  const todayTaskSummary = buildTodayTaskSummary(raw);
  const quickClassGroup = firstTodayClassGroup(raw, today);

  return [
    {
      id: "todayAttendance",
      label: "오늘의 출석",
      value: `${attendanceTarget}명`,
      note: `출석 처리 ${attendanceChecked}명 · 미체크 ${attendanceUnchecked}명`,
      detail: `오늘 출석 처리 대상 ${attendanceTarget}명`,
      href: studentQuickHref(today, "attendance", quickClassGroup),
      severity: attendanceUnchecked > 0 ? "warning" : "success",
      metrics: [
        { label: "출석 처리", value: `${attendanceChecked}명` },
        { label: "미체크", value: `${attendanceUnchecked}명` },
      ],
      progress: {
        label: "출석 진행률",
        value: attendanceChecked,
        total: attendanceTarget,
        tone: "green",
      },
    },
    {
      id: "todayAssignments",
      label: "오늘의 과제",
      value: `${assignmentTarget}명`,
      note: `제출 ${assignmentDone}명 · 미제출 ${assignmentMissing}명`,
      detail: `오늘 과제 제출 대상 ${assignmentTarget}명`,
      href: studentQuickHref(today, "assignment", quickClassGroup),
      severity: assignmentMissing > 0 ? "warning" : "success",
      metrics: [
        { label: "제출", value: `${assignmentDone}명` },
        { label: "미제출", value: `${assignmentMissing}명` },
      ],
      progress: {
        label: "과제 제출률",
        value: assignmentDone,
        total: assignmentTarget,
        tone: "blue",
      },
    },
    {
      id: "todayTasks",
      label: "오늘의 업무 처리",
      value: `${todayTaskSummary.totalPeople}명`,
      note: `완료 ${todayTaskSummary.completedPeople}명 · 미완료 ${todayTaskSummary.incompletePeople}명`,
      detail: todayTaskSummary.detail,
      href: "/tasks",
      severity: todayTaskSummary.incompletePeople > 0 ? "warning" : "success",
      metrics: [
        { label: "담당자", value: `${todayTaskSummary.totalPeople}명` },
        { label: "완료", value: `${todayTaskSummary.completedPeople}명` },
        { label: "미완료", value: `${todayTaskSummary.incompletePeople}명` },
      ],
      progress: {
        label: "평균 진행률",
        value: todayTaskSummary.completedItems,
        total: todayTaskSummary.totalItems,
        unit: "건",
        tone: "navy",
      },
    },
    {
      id: "omr",
      label: "OMR/성적 검토",
      value: `${todayExamSummary.examCount}개`,
      note: `작성 ${todayExamSummary.completed}명 · 미작성 ${todayExamSummary.missing}명`,
      detail: todayExamSummary.detail,
      href: "/omr",
      severity: omrIssueCount > 0 || todayExamSummary.missing > 0 ? "warning" : "success",
      metrics: [
        { label: "오늘 테스트", value: `${todayExamSummary.examCount}개` },
        { label: "작성", value: `${todayExamSummary.completed}명` },
        { label: "미작성", value: `${todayExamSummary.missing}명` },
      ],
      progress: {
        label: "검토 진행률",
        value: todayExamSummary.completed,
        total: todayExamSummary.target,
        tone: "purple",
      },
    },
  ];
}

function firstTodayClassGroup(raw: DashboardRawData, today: string) {
  return raw.classGroups.find((classGroup) => isClassOnDate(classGroup, today)) ?? null;
}

function studentQuickHref(today: string, mode: "attendance" | "assignment", classGroup?: DashboardRawData["classGroups"][number] | null) {
  const params = new URLSearchParams({
    date: today,
    tab: mode,
    quick: mode,
  });
  if (classGroup) {
    params.set("classGroupId", classGroup.id);
    const lesson = todayLessonForClassGroup(classGroup, today);
    if (lesson?.id) params.set("quickLessonId", lesson.id);
    if (lesson?.position) params.set("quickLessonPosition", String(lesson.position));
  }
  return `/students?${params.toString()}`;
}

function todayLessonForClassGroup(classGroup: DashboardRawData["classGroups"][number], today: string) {
  const storedLesson = classGroup.lessons.find((lesson) => lesson.lessonDate === today);
  if (storedLesson) return storedLesson;

  const generatedLesson = [...generatedLessonDates(classGroup)].find(([, lessonDate]) => lessonDate === today);
  if (!generatedLesson) return null;

  const [position, lessonDate] = generatedLesson;
  return { id: "", position, lessonDate };
}

function buildTodayTaskSummary(raw: DashboardRawData) {
  const rows = new Map<string, { name: string; total: number; done: number }>();

  for (const task of raw.todayTasks) {
    const assignees = task.assignees.length > 0
      ? task.assignees.map((assignment) => assignment.assignee)
      : [task.assignee];
    for (const assignee of assignees) {
      const row = rows.get(assignee.id) ?? { name: assignee.name, total: 0, done: 0 };
      if (task.checklistItems.length > 0) {
        row.total += task.checklistItems.length;
        row.done += task.checklistItems.filter((item) => item.isDone).length;
      } else {
        row.total += 1;
        if (task.status === "DONE") row.done += 1;
      }
      rows.set(assignee.id, row);
    }
  }

  const people = [...rows.values()];
  const totalItems = people.reduce((sum, row) => sum + row.total, 0);
  const completedItems = people.reduce((sum, row) => sum + row.done, 0);
  const completedPeople = people.filter((row) => row.total > 0 && row.done === row.total).length;
  const incompletePeople = people.filter((row) => row.done < row.total).length;
  const incompleteNames = people.filter((row) => row.done < row.total).map((row) => row.name).slice(0, 2);
  const detail = people.length === 0
    ? "오늘 처리할 업무 없음"
    : incompletePeople === 0
      ? "담당자 전원 업무 완료"
      : `${incompleteNames.join(", ")}${incompletePeople > incompleteNames.length ? ` 외 ${incompletePeople - incompleteNames.length}명` : ""} 미완료`;

  return {
    totalPeople: people.length,
    completedPeople,
    incompletePeople,
    totalItems,
    completedItems,
    detail,
  };
}

function buildTodayExamSummary(raw: DashboardRawData, today: string) {
  const coveredExamIds = new Set<string>();
  const classTestRows = raw.todayClassTests.flatMap((classTest) => {
    const classGroup = classTest.classGroup;
    if (!isClassOnDate(classGroup, today)) return [];

    const todayLessons = classGroup.lessons.filter((lesson) => lesson.lessonDate === today);
    const todayLessonIds = new Set(todayLessons.map((lesson) => lesson.id));
    const todayLessonPositions = new Set(todayLessons.map((lesson) => lesson.position));
    const matchingExams = classTest.exams.filter((exam) =>
      exam.examDate === today ||
      Boolean(exam.classLessonId && todayLessonIds.has(exam.classLessonId)) ||
      Boolean(exam.lessonPosition && todayLessonPositions.has(exam.lessonPosition))
    );
    const matchesToday =
      classTest.type === "REGULAR" ||
      Boolean(classTest.classLessonId && todayLessonIds.has(classTest.classLessonId)) ||
      Boolean(classTest.lessonPosition && todayLessonPositions.has(classTest.lessonPosition)) ||
      matchingExams.length > 0;

    if (!matchesToday) return [];
    for (const exam of matchingExams) coveredExamIds.add(exam.id);

    const targetStudentIds = new Set(classGroup.studentClasses.map((membership) => membership.studentId));
    const todayExamIds = new Set(matchingExams.map((exam) => exam.id));
    const completedStudentIds = new Set(
      classTest.scores
        .filter((score) => todayExamIds.has(score.examId))
        .map((score) => score.studentId)
    );
    const target = targetStudentIds.size;
    const completed = [...completedStudentIds].filter((studentId) => targetStudentIds.has(studentId)).length;

    return [{
      title: classTest.name,
      target,
      completed,
      missing: Math.max(target - completed, 0),
    }];
  });
  const standaloneExamRows = raw.todayExams.filter((exam) => !coveredExamIds.has(exam.id)).map((exam) => {
    const targetStudentIds = new Set(exam.classGroup?.studentClasses.map((membership) => membership.studentId) ?? []);
    const completedStudentIds = new Set([
      ...exam.testScores.map((score) => score.studentId),
      ...exam.results.map((result) => result.studentId),
    ]);
    const target = targetStudentIds.size > 0 ? targetStudentIds.size : completedStudentIds.size;
    const completed = targetStudentIds.size > 0
      ? [...completedStudentIds].filter((studentId) => targetStudentIds.has(studentId)).length
      : completedStudentIds.size;

    return {
      title: exam.title,
      target,
      completed,
      missing: Math.max(target - completed, 0),
    };
  });
  const rows = [...classTestRows, ...standaloneExamRows];

  const examCount = rows.length;
  const target = rows.reduce((sum, row) => sum + row.target, 0);
  const completed = rows.reduce((sum, row) => sum + row.completed, 0);
  const missing = rows.reduce((sum, row) => sum + row.missing, 0);
  const names = rows.map((row) => row.title).slice(0, 2);
  const detail = examCount === 0
    ? "오늘 등록된 테스트 없음"
    : `${names.join(", ")}${examCount > names.length ? ` 외 ${examCount - names.length}개` : ""}`;

  return { examCount, target, completed, missing, detail };
}

function buildFilterOptions({
  raw,
  inboxItems,
}: {
  raw: DashboardRawData;
  inboxItems: OperationsInboxItem[];
}): DashboardViewData["filterOptions"] {
  const owners = new Map<string, string>();
  for (const item of inboxItems) {
    if (item.ownerId && item.ownerLabel) owners.set(item.ownerId, item.ownerLabel);
  }

  const types = new Set<DashboardSignalType>(inboxItems.map((item) => item.type));
  const severities = new Set<DashboardSignalSeverity>(inboxItems.map((item) => item.severity));

  return {
    classGroups: raw.classGroups.map((classGroup) => ({ value: classGroup.id, label: classGroup.name })),
    owners: [...owners].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
    signalTypes: [...types].map((type) => ({ value: type, label: DASHBOARD_SIGNAL_LABELS[type] })).sort((a, b) => a.label.localeCompare(b.label)) as DashboardFilterOption[],
    severities: [...severities].map((severity) => ({ value: severity, label: severityLabel(severity) })).sort((a, b) => DASHBOARD_SEVERITY_ORDER[a.value as DashboardSignalSeverity] - DASHBOARD_SEVERITY_ORDER[b.value as DashboardSignalSeverity]) as DashboardFilterOption[],
  };
}

function sortInboxItems(items: OperationsInboxItem[]) {
  return [...items].sort((a, b) => {
    const severity = DASHBOARD_SEVERITY_ORDER[a.severity] - DASHBOARD_SEVERITY_ORDER[b.severity];
    if (severity !== 0) return severity;
    if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
    return (a.dueKey ?? a.dateKey ?? "9999-99-99").localeCompare(b.dueKey ?? b.dateKey ?? "9999-99-99");
  });
}

function isClassOnDate(
  classGroup: {
    startDate: string | null;
    endDate: string | null;
    daysOfWeek: string | null;
    schedule: string | null;
    status: string | null;
    lessons: Array<{ id: string; position: number; lessonDate: string | null }>;
  },
  date: string
) {
  if (effectiveClassStatus(classGroup, date) !== "ACTIVE") return false;

  const dateValue = dateFromYmd(date);
  if (!dateValue) return false;
  if (classGroup.startDate && date < classGroup.startDate) return false;
  if (classGroup.endDate && date > classGroup.endDate) return false;

  const daysOfWeek = parseClassDaysOfWeek(`${classGroup.daysOfWeek ?? ""} ${classGroup.schedule ?? ""}`);
  if (daysOfWeek.length > 0) return daysOfWeek.includes(dateValue.getDay());

  const savedLessons = classGroup.lessons.filter((lesson) => lesson.lessonDate);
  return savedLessons.some((lesson) => lesson.lessonDate === date);
}

function isClassMine(
  classGroup: {
    teacherId: string | null;
    assistantId: string | null;
    classAssistants?: Array<{ assistantId: string }>;
    studentClasses?: Array<{ student?: { teacherId?: string | null; assistantId?: string | null } }>;
  },
  userId: string
) {
  return (
    classGroup.teacherId === userId ||
    classGroup.assistantId === userId ||
    Boolean(classGroup.classAssistants?.some((link) => link.assistantId === userId)) ||
    Boolean(classGroup.studentClasses?.some((membership) => membership.student?.teacherId === userId || membership.student?.assistantId === userId))
  );
}

function dateFromYmd(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  return new Date(Number(year), Number(month) - 1, Number(day));
}

function toYmd(value: Date) {
  return value.toISOString().slice(0, 10);
}

function compactActions(actions: Array<DashboardAction | null>): DashboardAction[] {
  return actions.filter((action): action is DashboardAction => Boolean(action));
}

function searchText(values: Array<string | null | undefined>) {
  return values.filter(Boolean).join(" ").toLowerCase();
}

function severityLabel(severity: DashboardSignalSeverity) {
  if (severity === "critical") return "긴급";
  if (severity === "warning") return "주의";
  if (severity === "info") return "확인";
  if (severity === "success") return "정상";
  return "일반";
}

function scopeLabel(role: string) {
  if (role === "TEACHER") return "담당 반 우선";
  if (role === "ASSISTANT") return "조교 업무 우선";
  return "전체 학원";
}
