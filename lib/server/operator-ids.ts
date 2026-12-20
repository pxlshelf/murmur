// Operators are the user ids in OPERATOR_USER_IDS, comma separated (FEAT-014, security.md).
// An empty or missing list means nobody.
export function isOperator(userId: string, allowlist: string | undefined): boolean {
  return (allowlist ?? '').split(',').map((id) => id.trim()).filter(Boolean).includes(userId);
}
