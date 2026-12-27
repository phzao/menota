const XML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

const ESCAPABLE_CHARACTERS = /[&<>"']/g;

export const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

export function escapeXml(value: string): string {
  return value.replace(
    ESCAPABLE_CHARACTERS,
    (symbol) => XML_ESCAPES[symbol] ?? symbol,
  );
}

export function tag(name: string, value: string): string {
  return `<${name}>${escapeXml(value)}</${name}>`;
}

export function optionalTag(name: string, value: string | undefined): string {
  return value === undefined ? '' : tag(name, value);
}

export function group(name: string, ...children: string[]): string {
  return `<${name}>${children.join('')}</${name}>`;
}
