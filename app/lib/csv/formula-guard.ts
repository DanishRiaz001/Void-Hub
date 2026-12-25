const risky = /^'*(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/;

export function guardCell(value: string): string {
  return risky.test(value) ? `'${value}` : value;
}

export function unguardCell(value: string): string {
  return value.startsWith("'") && risky.test(value) ? value.slice(1) : value;
}
