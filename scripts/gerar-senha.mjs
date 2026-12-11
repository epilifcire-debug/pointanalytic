// Gera o ADMIN_SENHA_HASH para o .env:  node scripts/gerar-senha.mjs "sua senha forte"
import { gerarHash } from "../server/senha.mjs";
const senha = process.argv[2];
if (!senha || senha.length < 8) { console.error("Use: node scripts/gerar-senha.mjs \"senha com 8+ caracteres\""); process.exit(1); }
console.log(`ADMIN_SENHA_HASH=${gerarHash(senha)}`);
