export const HTTP_STATUS = {
  OK: 200,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
} as const;

export const NO_HTTP_STATUS = 0;

const SUCCESS_RANGE_START = 200;
const SUCCESS_RANGE_END = 300;
const CLIENT_ERROR_RANGE_START = 400;

export function isSuccessStatus(status: number): boolean {
  return status >= SUCCESS_RANGE_START && status < SUCCESS_RANGE_END;
}

export function isErrorStatus(status: number): boolean {
  return status >= CLIENT_ERROR_RANGE_START;
}

export function isServerErrorStatus(status: number): boolean {
  return status >= HTTP_STATUS.INTERNAL_SERVER_ERROR;
}

export function isAccessDeniedStatus(status: number): boolean {
  return (
    status === HTTP_STATUS.UNAUTHORIZED || status === HTTP_STATUS.FORBIDDEN
  );
}
