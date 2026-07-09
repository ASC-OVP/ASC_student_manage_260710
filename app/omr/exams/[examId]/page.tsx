import OmrPageView from "@/features/omr/components/OmrPageView";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ examId: string }>;
  searchParams: Promise<{
    mode?: string;
    uploadError?: string;
    uploadWarning?: string;
    skipped?: string;
    applyError?: string;
    overwrite?: string;
    applied?: string;
    typeManage?: string;
  }>;
};

export default async function OmrExamDetailPage({ params, searchParams }: Props) {
  const { examId } = await params;
  return <OmrPageView searchParams={searchParams} detailExamId={examId} detailOnly />;
}
