import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import type { OmrQuestionTypeOption } from "@/features/omr/components/OmrQuestionTypePicker";

type QuestionTypeDelegate = {
  findMany: (args: unknown) => Promise<Array<OmrQuestionTypeOption & { parent?: ({ name: string; parent?: { name: string } | null } | null) }>>;
  findFirst: (args: unknown) => Promise<{ id: string } | null>;
  count: (args: unknown) => Promise<number>;
  create: (args: unknown) => Promise<{ id: string }>;
  updateMany: (args: unknown) => Promise<{ count: number }>;
};

export type OmrQuestionDetailType = {
  id: string;
  detailName: string;
  middleName: string | null;
  rootName: string | null;
};

function questionTypeDelegate() {
  const client = prisma as unknown as { omrQuestionType?: Partial<QuestionTypeDelegate> };
  return typeof client.omrQuestionType?.findMany === "function" ? (client.omrQuestionType as QuestionTypeDelegate) : null;
}

export async function findActiveOmrQuestionTypes(academyId: string): Promise<OmrQuestionTypeOption[]> {
  const delegate = questionTypeDelegate();
  if (delegate) {
    return delegate.findMany({
      where: { academyId, isActive: true },
      orderBy: [{ level: "asc" }, { order: "asc" }, { name: "asc" }],
      select: { id: true, parentId: true, level: true, name: true },
    }) as Promise<OmrQuestionTypeOption[]>;
  }

  return prisma.$queryRaw<OmrQuestionTypeOption[]>`
    SELECT id, parentId, level, name
    FROM OmrQuestionType
    WHERE academyId = ${academyId} AND isActive = 1
    ORDER BY level ASC, "order" ASC, name ASC
  `;
}

export async function findOmrQuestionTypeByLevel(academyId: string, id: string, level: number) {
  const delegate = questionTypeDelegate();
  if (delegate) {
    return delegate.findFirst({
      where: { id, academyId, level, isActive: true },
      select: { id: true },
    });
  }

  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM OmrQuestionType
    WHERE id = ${id} AND academyId = ${academyId} AND level = ${level} AND isActive = 1
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function findExistingOmrQuestionType(academyId: string, parentId: string | null, level: number, name: string) {
  const delegate = questionTypeDelegate();
  if (delegate) {
    return delegate.findFirst({
      where: { academyId, parentId, level, name },
      select: { id: true },
    });
  }

  const rows = parentId
    ? await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM OmrQuestionType
        WHERE academyId = ${academyId} AND parentId = ${parentId} AND level = ${level} AND name = ${name}
        LIMIT 1
      `
    : await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM OmrQuestionType
        WHERE academyId = ${academyId} AND parentId IS NULL AND level = ${level} AND name = ${name}
        LIMIT 1
      `;
  return rows[0] ?? null;
}

export async function countOmrQuestionTypeSiblings(academyId: string, parentId: string | null, level: number) {
  const delegate = questionTypeDelegate();
  if (delegate) return delegate.count({ where: { academyId, parentId, level } });

  const rows = parentId
    ? await prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*) AS count
        FROM OmrQuestionType
        WHERE academyId = ${academyId} AND parentId = ${parentId} AND level = ${level}
      `
    : await prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*) AS count
        FROM OmrQuestionType
        WHERE academyId = ${academyId} AND parentId IS NULL AND level = ${level}
      `;
  return Number(rows[0]?.count ?? 0);
}

export async function createOmrQuestionTypeRecord(academyId: string, parentId: string | null, level: number, name: string, order: number) {
  const delegate = questionTypeDelegate();
  if (delegate) {
    return delegate.create({ data: { academyId, parentId, level, name, order } });
  }

  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO OmrQuestionType (id, academyId, parentId, level, name, "order", isActive, createdAt, updatedAt)
    VALUES (${id}, ${academyId}, ${parentId}, ${level}, ${name}, ${order}, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `;
  return { id };
}

export async function deactivateOmrQuestionTypeTree(academyId: string, id: string) {
  const activeTypes = await findActiveOmrQuestionTypes(academyId);
  const target = activeTypes.find((type) => type.id === id);
  if (!target) return null;

  const ids = new Set<string>([target.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const type of activeTypes) {
      if (type.parentId && ids.has(type.parentId) && !ids.has(type.id)) {
        ids.add(type.id);
        changed = true;
      }
    }
  }

  const deleteIds = [...ids];
  const delegate = questionTypeDelegate();
  if (delegate) {
    await delegate.updateMany({
      where: { academyId, id: { in: deleteIds } },
      data: { isActive: false },
    });
  } else {
    await Promise.all(
      deleteIds.map((typeId) =>
        prisma.$executeRaw`
          UPDATE OmrQuestionType
          SET isActive = 0, updatedAt = CURRENT_TIMESTAMP
          WHERE id = ${typeId} AND academyId = ${academyId}
        `
      )
    );
  }

  return { id: target.id, name: target.name, level: target.level, count: deleteIds.length };
}

export async function findOmrQuestionDetailTypes(academyId: string, ids: string[]): Promise<OmrQuestionDetailType[]> {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return [];

  const delegate = questionTypeDelegate();
  if (delegate) {
    const rows = await delegate.findMany({
      where: { id: { in: uniqueIds }, academyId, level: 3, isActive: true },
      include: { parent: { include: { parent: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      detailName: row.name,
      middleName: row.parent?.name ?? null,
      rootName: row.parent?.parent?.name ?? null,
    }));
  }

  const rows = await Promise.all(
    uniqueIds.map((id) =>
      prisma.$queryRaw<Array<{ id: string; detailName: string; middleName: string | null; rootName: string | null }>>`
        SELECT detail.id AS id, detail.name AS detailName, middle.name AS middleName, root.name AS rootName
        FROM OmrQuestionType detail
        LEFT JOIN OmrQuestionType middle ON detail.parentId = middle.id
        LEFT JOIN OmrQuestionType root ON middle.parentId = root.id
        WHERE detail.id = ${id}
          AND detail.academyId = ${academyId}
          AND detail.level = 3
          AND detail.isActive = 1
        LIMIT 1
      `
    )
  );
  return rows.flat();
}

export async function upsertExamQuestionTypeMeta({
  examId,
  questionNo,
  type,
}: {
  examId: string;
  questionNo: number;
  type: OmrQuestionDetailType | null;
}) {
  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO ExamQuestionMeta (
      id, examId, questionNo, typeId, primaryType, secondaryType, detailType, omrMappingStatus, createdAt, updatedAt
    )
    VALUES (
      ${id},
      ${examId},
      ${questionNo},
      ${type?.id ?? null},
      ${type?.rootName ?? null},
      ${type?.middleName ?? null},
      ${type?.detailName ?? null},
      ${type ? "MAPPED" : "UNMAPPED"},
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP
    )
    ON CONFLICT(examId, questionNo) DO UPDATE SET
      typeId = excluded.typeId,
      primaryType = excluded.primaryType,
      secondaryType = excluded.secondaryType,
      detailType = excluded.detailType,
      omrMappingStatus = excluded.omrMappingStatus,
      updatedAt = CURRENT_TIMESTAMP
  `;
}
