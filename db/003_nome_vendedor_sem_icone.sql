-- O PDF real traz "👤 " antes do nome do vendedor. Tira o ícone dos pagamentos já importados;
-- o gatilho payment_norm recalcula o nome normalizado e liga ao vendedor/apelido cadastrado.
update point_analytics.seller_payments
   set seller_name_raw = btrim(regexp_replace(seller_name_raw, '^[^[:alnum:]]+', ''))
 where seller_name_raw ~ '^[^[:alnum:]]';
