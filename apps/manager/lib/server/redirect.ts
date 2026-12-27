import 'server-only';

import { withNotice } from '../return-path';

const SEE_OTHER = 303;

export function seeOther(path: string): Response {
  return new Response(null, { status: SEE_OTHER, headers: { Location: path } });
}

export function failedTo(path: string, code: string, anchor = ''): Response {
  return seeOther(`${withNotice(path, 'erro', code)}${anchor}`);
}
