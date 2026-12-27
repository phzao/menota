import { documentResponse } from '@/lib/server/document-response';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  return documentResponse((await context.params).id, 'danfse');
}
