-- CreateTable
CREATE TABLE "OmrQuestionType" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "academyId" TEXT NOT NULL,
    "parentId" TEXT,
    "level" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "OmrQuestionType_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OmrQuestionType_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "OmrQuestionType" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ExamQuestionMeta" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "examId" TEXT NOT NULL,
    "questionNo" INTEGER NOT NULL,
    "typeId" TEXT,
    "primaryType" TEXT,
    "secondaryType" TEXT,
    "detailType" TEXT,
    "answerFormat" TEXT,
    "difficulty" TEXT,
    "section" TEXT,
    "learningGoal" TEXT,
    "achievementStandard" TEXT,
    "tags" TEXT,
    "memo" TEXT,
    "omrMappingStatus" TEXT NOT NULL DEFAULT 'UNMAPPED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ExamQuestionMeta_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExamQuestionMeta_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "OmrQuestionType" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ExamQuestionMeta" ("achievementStandard", "answerFormat", "createdAt", "difficulty", "examId", "id", "learningGoal", "memo", "omrMappingStatus", "primaryType", "questionNo", "secondaryType", "section", "tags", "updatedAt") SELECT "achievementStandard", "answerFormat", "createdAt", "difficulty", "examId", "id", "learningGoal", "memo", "omrMappingStatus", "primaryType", "questionNo", "secondaryType", "section", "tags", "updatedAt" FROM "ExamQuestionMeta";
DROP TABLE "ExamQuestionMeta";
ALTER TABLE "new_ExamQuestionMeta" RENAME TO "ExamQuestionMeta";
CREATE UNIQUE INDEX "ExamQuestionMeta_examId_questionNo_key" ON "ExamQuestionMeta"("examId", "questionNo");
CREATE INDEX "ExamQuestionMeta_examId_idx" ON "ExamQuestionMeta"("examId");
CREATE INDEX "ExamQuestionMeta_typeId_idx" ON "ExamQuestionMeta"("typeId");
CREATE INDEX "ExamQuestionMeta_primaryType_idx" ON "ExamQuestionMeta"("primaryType");
CREATE INDEX "ExamQuestionMeta_difficulty_idx" ON "ExamQuestionMeta"("difficulty");
CREATE INDEX "ExamQuestionMeta_omrMappingStatus_idx" ON "ExamQuestionMeta"("omrMappingStatus");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "OmrQuestionType_academyId_level_idx" ON "OmrQuestionType"("academyId", "level");

-- CreateIndex
CREATE INDEX "OmrQuestionType_parentId_idx" ON "OmrQuestionType"("parentId");

-- CreateIndex
CREATE INDEX "OmrQuestionType_isActive_idx" ON "OmrQuestionType"("isActive");
