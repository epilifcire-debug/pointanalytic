import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  BadgeCheck, CalendarCheck2, FileUp, History, Layers, LayoutDashboard, LogOut, Menu, Tags, Ticket, User, UserCog, Users, X,
} from "lucide-react";
import { api } from "@api";
import { pode, useMe } from "../lib/session";
import { PAPEIS } from "../lib/types";
import { iniciais } from "../lib/format";
import { IconBtn } from "./ui";
import { abrirApp } from "../lib/transicoes-login";

const LOGO = `${import.meta.env.BASE_URL}logo.png`;
// páginas analíticas levam os filtros da URL junto
const ANALITICAS = ["/dashboard", "/eventos", "/tipos", "/lotes"];

export function Layout() {
  const me = useMe();
  const { search, pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => { abrirApp("persiana"); }, []); // moldura do painel na tela: a abertura recua
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    addEventListener("online", on); addEventListener("offline", on);
    return () => { removeEventListener("online", on); removeEventListener("offline", on); };
  }, []);

  const grupos = [
    { titulo: "Análise", itens: [
      { to: "/dashboard", label: "Dashboard do dia", curto: "Painel", icon: LayoutDashboard },
      { to: "/eventos", label: "Vendas por evento", curto: "Eventos", icon: Ticket },
      { to: "/tipos", label: "Tipos de ingresso", curto: "Tipos", icon: Tags },
      { to: "/lotes", label: "Lotes e categorias", curto: "Lotes", icon: Layers },
    ] },
    ...(pode.financeiro(me.papel) ? [{ titulo: "Financeiro", itens: [
      { to: "/financeiro", label: "Conferência", curto: "Conferir", icon: BadgeCheck },
      { to: "/fechamento", label: "Fechamento do dia", curto: "Fechamento", icon: CalendarCheck2 },
      { to: "/importar", label: "Importar relatório", curto: "Importar", icon: FileUp },
    ] }] : []),
    { titulo: "Registros", itens: [
      { to: "/historico", label: "Histórico", curto: "Histórico", icon: History },
      ...(pode.vendedores(me.papel) ? [{ to: "/admin/vendedores", label: "Vendedores e PDVs", curto: "Vendedores", icon: Users }] : []),
      ...(pode.usuarios(me.papel) ? [{ to: "/admin/usuarios", label: "Usuários", curto: "Usuários", icon: UserCog }] : []),
      { to: "/perfil", label: "Meu perfil", curto: "Perfil", icon: User },
    ] },
  ];
  const todos = grupos.flatMap((g) => g.itens);
  const rapidos = pode.financeiro(me.papel)
    ? ["/dashboard", "/eventos", "/fechamento", "/importar"] : ["/dashboard", "/eventos", "/tipos", "/historico"];
  const link = (to: string) => (ANALITICAS.includes(to) && ANALITICAS.includes(pathname) ? `${to}${search}` : to);

  const nav = (
    <nav className="nav">
      {grupos.map((g) => (
        <div key={g.titulo} className="nav-grupo">
          <div className="nav-label">{g.titulo}</div>
          {g.itens.map(({ to, label, icon: I }) => (
            <NavLink key={to} to={link(to)}><I size={18} strokeWidth={1.8} aria-hidden /> {label}</NavLink>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="shell">
      <a className="skip" href="#conteudo">Pular para o conteúdo</a>
      <aside className="sidebar" aria-label="Menu principal">
        <div className="brand"><img src={LOGO} alt="" width={36} height={36} /><div><strong>Point Analytics</strong><span>Point do Ingresso</span></div></div>
        {nav}
        <div className="sidebar-foot">
          <a href="https://www.efcsys.com" target="_blank" rel="noreferrer">by: efcsys</a>
          <span className="versao">v{__APP_VERSION__}</span>
        </div>
      </aside>

      <div className="main">
        {api.modoDemo && <div className="faixa demo">Preview com dados de exemplo — nada aqui é real nem é salvo.</div>}
        {!online && <div className="faixa off" role="status">Sem internet. Os números na tela podem estar desatualizados.</div>}
        <header className="topbar">
          <div className="mobile-brand"><img src={LOGO} alt="" width={28} height={28} /> Point Analytics</div>
          <span className="spacer" />
          <NavLink to="/perfil" className="user-chip" aria-label="Meu perfil">
            <span className="user-txt"><b>{me.nome}</b><small>{PAPEIS[me.papel]}</small></span>
            <span className="avatar" aria-hidden>{iniciais(me.nome)}</span>
          </NavLink>
          <IconBtn label="Sair" onClick={() => api.sair()}><LogOut size={20} /></IconBtn>
        </header>
        <main className="content" id="conteudo"><Outlet /></main>
      </div>

      <nav className="bottom-nav" aria-label="Atalhos">
        {todos.filter((i) => rapidos.includes(i.to)).map(({ to, curto, icon: I }) => (
          <NavLink key={to} to={link(to)}><I size={22} strokeWidth={1.8} aria-hidden /><span>{curto}</span></NavLink>
        ))}
        <button type="button" onClick={() => setMenu(true)} aria-expanded={menu}><Menu size={22} aria-hidden /><span>Menu</span></button>
      </nav>

      {menu && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setMenu(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="panel-head"><h2>Menu</h2><IconBtn label="Fechar menu" onClick={() => setMenu(false)}><X size={20} /></IconBtn></div>
            {nav}
            <div className="sidebar-foot">
              <a href="https://www.efcsys.com" target="_blank" rel="noreferrer">by: efcsys</a>
              <span className="versao">v{__APP_VERSION__}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
