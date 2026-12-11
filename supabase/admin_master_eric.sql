-- Define epilif.cire@gmail.com como Admin Master (acesso total).
-- Antes: Authentication → Users → Add user → e-mail epilif.cire@gmail.com,
-- senha à sua escolha, marcar "Auto Confirm User". Depois rodar isto no SQL Editor.
insert into public.usuarios (id, nome, email, papel)
select id, 'Eric Filipe', email, 'master' from auth.users where lower(email) = 'epilif.cire@gmail.com'
on conflict (id) do update set papel = 'master', ativo = true, nome = 'Eric Filipe';

-- conferência: deve mostrar 1 linha com papel = master
select nome, email, papel, ativo from public.usuarios where lower(email) = 'epilif.cire@gmail.com';
