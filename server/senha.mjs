import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";

export function gerarHash(senha) {
  const sal = randomBytes(16).toString("hex");
  return `scrypt:${sal}:${scryptSync(String(senha), sal, 64).toString("hex")}`;
}

export function confereHash(senha, guardado) {
  const [tipo, sal, hash] = String(guardado || "").split(":");
  if (tipo !== "scrypt" || !sal || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(String(senha), sal, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}
