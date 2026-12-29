-- Duas etapas (Google Authenticator) para o Admin Master. Ver docs/projetos/duas-etapas.md.
-- As tabelas do cadastro (duas_etapas, codigos_reserva, etapas_pendentes, erros_2fa) são criadas pelo servidor ao subir (server/duasEtapas.mjs).
-- Sessão de admin cobrado só vale se nasceu com a segunda etapa.
ALTER TABLE point_analytics.sessoes ADD COLUMN IF NOT EXISTS duas_etapas boolean NOT NULL DEFAULT false;
