export function recoveryRedirect(requestUrl: string, requested: string) {
  const base = new URL(requestUrl);
  const target = new URL(requested);
  if (
    target.origin !== base.origin ||
    target.pathname !== "/reset-password" ||
    target.search ||
    target.hash ||
    target.username ||
    target.password
  ) {
    throw new Error("Alamat pemulihan akun tidak valid.");
  }
  return new URL("/reset-password", base.origin).href;
}
