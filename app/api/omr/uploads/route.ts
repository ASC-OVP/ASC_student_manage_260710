import { processOmrUploadFormData } from "@/features/omr/lib/omrUploadProcessor";

export const runtime = "nodejs";

function redirectTo(path: string) {
  return new Response(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  let formData: FormData;

  try {
    formData = await request.formData();
  } catch (error) {
    console.error("OMR upload form parsing failed", error);
    return redirectTo("/omr?uploadError=form");
  }

  const nextPath = await processOmrUploadFormData(formData);
  return redirectTo(nextPath ?? "/omr");
}
