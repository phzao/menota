import { DomainError } from '../errors/domain-error';

export const DER_ERROR = { INVALID: 'invalid_der' } as const;

export type DerErrorCode = (typeof DER_ERROR)[keyof typeof DER_ERROR];

export class DerError extends DomainError<DerErrorCode> {
  constructor() {
    super(DER_ERROR.INVALID);
  }
}

export const DER_TAG = {
  INTEGER: 0x02,
  BIT_STRING: 0x03,
  OBJECT_IDENTIFIER: 0x06,
  OCTET_STRING: 0x04,
  UTF8_STRING: 0x0c,
  PRINTABLE_STRING: 0x13,
  IA5_STRING: 0x16,
  BMP_STRING: 0x1e,
  UTC_TIME: 0x17,
  GENERALIZED_TIME: 0x18,
  SEQUENCE: 0x30,
  CONTEXT_PRIMITIVE_6: 0x86,
  CONTEXT_0: 0xa0,
  CONTEXT_3: 0xa3,
} as const;

export interface DerElement {
  tag: number;
  offset: number;
  start: number;
  end: number;
}

const SHORT_HEADER_SIZE = 2;
const LONG_LENGTH_FLAG = 0x80;
const LONG_LENGTH_MASK = 0x7f;
const MAX_LENGTH_BYTES = 4;
const BYTE_BASE = 256;
const OID_FIRST_ARC_DIVISOR = 40;
const OID_CONTINUATION_FLAG = 0x80;
const OID_VALUE_MASK = 0x7f;
const OID_ARC_BASE = 128;
const PRINTABLE_ASCII_MIN = 0x20;
const PRINTABLE_ASCII_MAX = 0x7e;
const BMP_CHARACTER_BYTES = 2;

export function derElement(
  buffer: Buffer,
  offset: number,
  limit: number,
): DerElement {
  if (offset + SHORT_HEADER_SIZE > limit) throw new DerError();

  const tag = buffer[offset];
  let length = buffer[offset + 1];
  let headerSize = SHORT_HEADER_SIZE;

  if (length & LONG_LENGTH_FLAG) {
    const lengthBytes = length & LONG_LENGTH_MASK;
    const lengthEnd = offset + SHORT_HEADER_SIZE + lengthBytes;
    if (lengthBytes === 0 || lengthBytes > MAX_LENGTH_BYTES) {
      throw new DerError();
    }
    if (lengthEnd > limit) throw new DerError();

    length = 0;
    for (let index = 0; index < lengthBytes; index += 1) {
      length = length * BYTE_BASE + buffer[offset + SHORT_HEADER_SIZE + index];
    }
    headerSize += lengthBytes;
  }

  const start = offset + headerSize;
  const end = start + length;
  if (end > limit) throw new DerError();

  return { tag, offset, start, end };
}

export function derChildren(buffer: Buffer, parent: DerElement): DerElement[] {
  const result: DerElement[] = [];
  let offset = parent.start;

  while (offset < parent.end) {
    const child = derElement(buffer, offset, parent.end);
    result.push(child);
    offset = child.end;
  }

  return result;
}

export function derOid(buffer: Buffer, field: DerElement): string {
  if (field.tag !== DER_TAG.OBJECT_IDENTIFIER || field.start === field.end) {
    throw new DerError();
  }

  const bytes = buffer.subarray(field.start, field.end);
  const arcs = [
    Math.floor(bytes[0] / OID_FIRST_ARC_DIVISOR),
    bytes[0] % OID_FIRST_ARC_DIVISOR,
  ];
  let arc = 0;

  for (const byte of bytes.subarray(1)) {
    arc = arc * OID_ARC_BASE + (byte & OID_VALUE_MASK);
    if (arc > Number.MAX_SAFE_INTEGER) throw new DerError();
    if (!(byte & OID_CONTINUATION_FLAG)) {
      arcs.push(arc);
      arc = 0;
    }
  }

  if (bytes[bytes.length - 1] & OID_CONTINUATION_FLAG) throw new DerError();

  return arcs.join('.');
}

const UTF8_TEXT_TAGS: ReadonlySet<number> = new Set([
  DER_TAG.UTF8_STRING,
  DER_TAG.PRINTABLE_STRING,
  DER_TAG.IA5_STRING,
]);

function isPrintableAscii(bytes: Buffer): boolean {
  return bytes.every(
    (byte) => byte >= PRINTABLE_ASCII_MIN && byte <= PRINTABLE_ASCII_MAX,
  );
}

function bmpText(bytes: Buffer): string {
  let result = '';
  for (let index = 0; index < bytes.length; index += BMP_CHARACTER_BYTES) {
    result += String.fromCharCode(bytes.readUInt16BE(index));
  }
  return result;
}

export function derText(buffer: Buffer, field: DerElement): string | null {
  const bytes = buffer.subarray(field.start, field.end);

  if (UTF8_TEXT_TAGS.has(field.tag)) return bytes.toString('utf8');
  if (field.tag === DER_TAG.OCTET_STRING && isPrintableAscii(bytes)) {
    return bytes.toString('ascii');
  }
  if (
    field.tag === DER_TAG.BMP_STRING &&
    bytes.length % BMP_CHARACTER_BYTES === 0
  ) {
    return bmpText(bytes);
  }

  return null;
}
