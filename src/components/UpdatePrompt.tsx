import { useRegisterSW } from "virtual:pwa-register/react";
import { Sparkles } from "lucide-react";

// Nova versão: aviso em forma de ingresso; só recarrega quando a pessoa escolher (sem loop, sem perder formulário)
export function UpdatePrompt() {
  const { needRefresh: [precisa, setPrecisa], updateServiceWorker } = useRegisterSW();
  if (!precisa) return null;
  return (
    <div className="atualizar" role="status">
      <div className="ticket atualizar-ticket">
        <div className="atualizar-corpo">
          <Sparkles size={20} aria-hidden />
          <div><b>Nova versão do Point Analytics</b><span>Atualize para ver as melhorias. Leva um segundo.</span></div>
        </div>
        <div className="picote" aria-hidden />
        <div className="atualizar-acoes">
          <button className="btn btn-ghost" onClick={() => setPrecisa(false)}>Depois</button>
          <button className="btn btn-primary" onClick={() => updateServiceWorker(true)}>Atualizar agora</button>
        </div>
      </div>
    </div>
  );
}
