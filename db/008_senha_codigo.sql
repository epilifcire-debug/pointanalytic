-- Recuperar senha por código de 6 números (e-mail) e senha provisória de 6 números dada pelo Admin Master.
create table point_analytics.codigos_senha (
  id          bigint generated always as identity primary key,
  usuario_id  uuid not null references point_analytics.usuarios(id) on delete cascade,
  codigo_hash text not null,                 -- HMAC(APP_SECRET, usuario:codigo); o código não fica no banco
  expira_em   timestamptz not null,
  tentativas  integer not null default 0,
  usado       boolean not null default false,
  criado_em   timestamptz not null default now()
);
create index codigos_senha_usuario_idx on point_analytics.codigos_senha (usuario_id, id desc);

-- pedidos de código por origem (limite por hora, vale também para login que não existe)
create table point_analytics.codigo_pedidos (
  chave     text not null,
  criado_em timestamptz not null default now()
);
create index codigo_pedidos_idx on point_analytics.codigo_pedidos (chave, criado_em);

-- preenchida = a senha atual é provisória (dada pelo Master) e vale até esta hora; troca obrigatória no 1º acesso
alter table point_analytics.usuarios add column senha_provisoria_ate timestamptz;

-- tentativas de login guardam a origem (IP): apagadas um dia depois da última (ver docs/dados.md)
alter table point_analytics.login_tentativas add column atualizado_em timestamptz not null default now();
