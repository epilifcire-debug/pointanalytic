# Mapa de dados — Point Analytics
Atualizado: 29/12/2026 (v0.7.0). Dono dos dados: Point do Ingresso. Operador: EFCsys (Eric). Uso interno da equipe (financeiro, RH, gestão).

| Dado | Onde fica | Por quê | Quem vê | Prazo |
|---|---|---|---|---|
| Nome, login, e-mail (opcional), papel e situação de quem usa o app | `usuarios` | Entrar, saber o que cada um pode fazer e mandar o código de senha | Admin Master | Enquanto a conta existir; o Master desativa |
| Senha | `usuarios.senha_hash` (scrypt) | Login | Ninguém (só o hash) | Até trocar |
| Código de recuperar senha | `codigos_senha` (só HMAC) | Criar senha nova pelo e-mail | Ninguém | Vence em 10 min |
| Sessão | `sessoes` (só sha256 do token) | Manter a pessoa logada | Ninguém | 30 dias; apagada ao sair, trocar a senha ou vencer |
| Origem do pedido (IP) nas tentativas de login e nos pedidos de código | `login_tentativas`, `codigo_pedidos` | Travar ataque de senha | Ninguém pela tela | 1 dia depois da última tentativa / 1 hora |
| Autenticador do Admin Master (segredo cifrado) e códigos de reserva (hash) | `duas_etapas`, `codigos_reserva` | Duas etapas | Ninguém | Até zerar ou trocar o celular |
| Nome dos vendedores, PDVs e apelidos | `sellers`, `seller_aliases` | Somar as vendas por pessoa no fechamento | Financeiro, RH, Master | Enquanto houver relatório com o nome |
| Vendas e pagamentos por vendedor e evento, texto lido do PDF | `seller_payments`, `event_sales`, `report_imports.raw_text` | Painel, conferência e fechamento | Financeiro e Master (valores); leitura vê só vendas | Histórico do negócio, sem prazo definido |
| Quem conferiu e quem fechou o dia | `seller_checks`, `daily_closings` | Auditoria do fechamento | Financeiro e Master | Junto com o dia |
| PDFs dos relatórios | Google Drive da empresa (pasta do coletor), fora do app | Comprovante | Quem tem acesso à pasta | Decisão da empresa |

- Não guarda CPF, telefone, endereço, rosto, saúde ou dado de cliente final.
- Excluir: o Master desativa a conta (sai de todos os aparelhos). Para apagar de vez um usuário ou um vendedor sem relatórios, pedir à EFCsys (apagar com relatórios ligados quebraria o histórico do fechamento).
- E-mail só sai do app no código de senha (SMTP configurado no painel). Nada vai para terceiros além disso.
