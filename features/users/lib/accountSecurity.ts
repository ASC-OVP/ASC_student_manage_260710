export const STAFF_PASSWORD_MIN_LENGTH = 8;

export function normalizeLoginId(value: string) {
  return value.trim().toLowerCase();
}

export function loginIdsEqual(left: string, right: string) {
  return normalizeLoginId(left) === normalizeLoginId(right);
}

export function isPasswordLongEnough(password: string) {
  return password.length >= STAFF_PASSWORD_MIN_LENGTH;
}
