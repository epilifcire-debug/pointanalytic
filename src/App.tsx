import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { api } from "@api";
import type { Me } from "./lib/types";
import { MeCtx, pode } from "./lib/session";
import { mensagemErro } from "./lib/format";
import { ErrorBox, ToastProvider } from "./components/ui";
import { Layout } from "./components/Layout";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { ErrorScreen } from "./components/ErrorScreen";
import { abrirApp } from "./lib/transicoes-login";
import { CriarSenha } from "./pages/CriarSenha";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";

const Eventos = lazy(() => import("./pages/Eventos"));
const Tipos = lazy(() => import("./pages/Tipos"));
const Lotes = lazy(() => import("./pages/Lotes"));
const Financeiro = lazy(() => import("./pages/Financeiro"));
const Fechamento = lazy(() => import("./pages/Fechamento"));
const Importar = lazy(() => import("./pages/Importar"));
const Historico = lazy(() => import("./pages/Historico"));
const Vendedores = lazy(() => import("./pages/Vendedores"));
const Usuarios = lazy(() => import("./pages/Usuarios"));
const Perfil = lazy(() => import("./pages/Perfil"));

const Router = api.modoDemo ? HashRouter : BrowserRouter;

export function App() {
  const [estado, setEstado] = useState<"carregando" | "fora" | "dentro" | "erro">("carregando");
  const [me, setMe] = useState<Me | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    try {
      if (!(await api.sessaoAtiva())) { setMe(null); setEstado("fora"); return; }
      setMe(await api.me()); setEstado("dentro");
    } catch (e) {
      const msg = mensagemErro(e);
      setErro(msg); setMe(null);
      setEstado(/sessão|desativado|perfil/i.test(msg) ? "fora" : "erro");
    }
  }, []);

  useEffect(() => {
    carregar();
    return api.aoMudarSessao((logado) => { if (!logado) { setMe(null); setEstado("fora"); } else carregar(); });
  }, [carregar]);

  // abertura: some sem animação fora do painel; no painel, o Layout recua a persiana quando monta
  useEffect(() => { if (estado === "fora" || estado === "erro" || (estado === "dentro" && me?.trocar_senha)) abrirApp("persiana", { anima: false }); }, [estado, me]);

  const bloqueado = <ErrorScreen kind="permissao" />;
  return (
    <ToastProvider>
      {!api.modoDemo && <UpdatePrompt />}
      {estado === "erro" && (!navigator.onLine ? <ErrorScreen kind="offline" />
        : <div style={{ padding: 24 }}><ErrorBox msg={erro} onRetry={carregar} /></div>)}
      {estado === "fora" && <Login aviso={erro} aoEntrar={carregar} />}
      {estado === "dentro" && me?.trocar_senha && <CriarSenha nome={me.nome} aoSalvar={carregar} />}
      {estado === "dentro" && me && !me.trocar_senha && (
        <MeCtx.Provider value={me}>
          <Router>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route element={<Layout />}>
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/eventos" element={<Eventos />} />
                  <Route path="/tipos" element={<Tipos />} />
                  <Route path="/lotes" element={<Lotes />} />
                  <Route path="/financeiro" element={pode.financeiro(me.papel) ? <Financeiro /> : bloqueado} />
                  <Route path="/fechamento" element={pode.financeiro(me.papel) ? <Fechamento /> : bloqueado} />
                  <Route path="/importar" element={pode.financeiro(me.papel) ? <Importar /> : bloqueado} />
                  <Route path="/historico" element={<Historico />} />
                  <Route path="/admin" element={<Navigate to="/admin/vendedores" replace />} />
                  <Route path="/admin/vendedores" element={pode.vendedores(me.papel) ? <Vendedores /> : bloqueado} />
                  <Route path="/admin/usuarios" element={pode.usuarios(me.papel) ? <Usuarios /> : bloqueado} />
                  <Route path="/perfil" element={<Perfil />} />
                </Route>
                <Route path="*" element={<ErrorScreen kind="404" />} />
              </Routes>
            </Suspense>
          </Router>
        </MeCtx.Provider>
      )}
    </ToastProvider>
  );
}
