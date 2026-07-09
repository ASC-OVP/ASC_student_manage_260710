import type { MessageCategory, MessageTargetType } from "@/lib/sms/types";

export type DefaultMessageTemplate = {
  name: string;
  category: MessageCategory;
  targetType: MessageTargetType;
  body: string;
};

export const defaultOperationalMessageTemplates: DefaultMessageTemplate[] = [
  {
    name: "출결 처리 안내",
    category: "ATTENDANCE",
    targetType: "GUARDIAN",
    body: "[ASC학원]\n{{studentName}} 학생 보호자님, 오늘 {{className}} 수업 출결이 {{attendanceStatus}} 처리되었습니다.",
  },
  {
    name: "과제 미제출 안내",
    category: "ASSIGNMENT",
    targetType: "GUARDIAN",
    body: '[ASC학원]\n{{studentName}} 학생 보호자님, {{className}} 과제 "{{assignmentName}}"가 아직 제출되지 않았습니다. 확인 부탁드립니다.',
  },
  {
    name: "시험 결과 안내",
    category: "EXAM",
    targetType: "GUARDIAN",
    body: "[ASC학원]\n{{studentName}} 학생의 {{currentExamName}} 결과 안내드립니다.\n점수 {{currentScore}}/{{currentMaxScore}}점, 석차 {{currentRank}}, 반 평균 {{currentAverageScore}}점입니다.\n오답 문항: {{currentWrongQuestions}}\n취약 유형: {{currentWeakType}}\n{{currentFeedback}}",
  },
  {
    name: "시험 비교 안내",
    category: "EXAM",
    targetType: "GUARDIAN",
    body: "[ASC학원]\n{{studentName}} 학생의 시험 결과 비교입니다.\n{{previousExamName}}: {{previousScore}}/{{previousMaxScore}}점\n{{currentExamName}}: {{currentScore}}/{{currentMaxScore}}점\n현재 취약 유형은 {{currentWeakType}}이며, 오답 문항은 {{currentWrongQuestions}}입니다.",
  },
  {
    name: "학습 리포트 등록 안내",
    category: "REPORT",
    targetType: "GUARDIAN",
    body: "[ASC학원]\n{{studentName}} 학생의 {{reportName}}가 등록되었습니다.\n최근 취약 유형: {{currentWeakType}}\n학습 피드백: {{currentFeedback}}",
  },
];
