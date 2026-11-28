import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import type { Usuario } from "~/lib/tipos";

const CHAVE_SESSAO = "bake_inventory_sessao";

interface SessaoArmazenada {
  usuario: Usuario;
  expiraEm: number;
}

interface ResultadoLogin {
  sucesso: boolean;
  erro?: string;
}

interface AuthContextData {
  usuario: Usuario | null;
  autenticado: boolean;
  carregando: boolean;
  entrar: (pin: string) => Promise<ResultadoLogin>;
  sair: () => void;
}

const AuthContext = createContext<AuthContextData | undefined>(undefined);

export function calcularFimDoDia(referencia = new Date()): number {
  return new Date(
    referencia.getFullYear(),
    referencia.getMonth(),
    referencia.getDate(),
    23,
    59,
    59,
    999
  ).getTime();
}

function lerSessaoValida(): SessaoArmazenada | null {
  if (typeof window === "undefined") return null;

  try {
    const bruto = window.sessionStorage.getItem(CHAVE_SESSAO);
    if (!bruto) return null;

    const sessao = JSON.parse(bruto) as Partial<SessaoArmazenada>;
    if (
      !sessao.usuario?.id ||
      !sessao.usuario?.nome ||
      typeof sessao.expiraEm !== "number"
    ) {
      window.sessionStorage.removeItem(CHAVE_SESSAO);
      return null;
    }

    if (Date.now() > sessao.expiraEm) {
      window.sessionStorage.removeItem(CHAVE_SESSAO);
      return null;
    }

    return {
      usuario: {
        id: sessao.usuario.id,
        nome: sessao.usuario.nome,
      },
      expiraEm: sessao.expiraEm,
    };
  } catch {
    window.sessionStorage.removeItem(CHAVE_SESSAO);
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [expiraEm, setExpiraEm] = useState<number | null>(null);
  const [carregando, setCarregando] = useState(true);

  const sair = useCallback(() => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(CHAVE_SESSAO);
    }
    setUsuario(null);
    setExpiraEm(null);
  }, []);

  useEffect(() => {
    const sessao = lerSessaoValida();
    if (sessao) {
      setUsuario(sessao.usuario);
      setExpiraEm(sessao.expiraEm);
    }
    setCarregando(false);
  }, []);

  useEffect(() => {
    if (!expiraEm) return;

    const restanteMs = expiraEm - Date.now();
    if (restanteMs <= 0) {
      sair();
      return;
    }

    const timer = window.setTimeout(() => {
      sair();
    }, restanteMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [expiraEm, sair]);

  const entrar = useCallback(async (pin: string): Promise<ResultadoLogin> => {
    const pinLimpo = pin.trim();
    if (!pinLimpo) {
      return { sucesso: false, erro: "Informe o PIN para continuar." };
    }

    try {
      const resposta = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinLimpo }),
      });

      const dados = (await resposta.json()) as {
        sucesso?: boolean;
        usuario?: Usuario;
        erro?: string;
      };

      if (!resposta.ok || !dados.sucesso || !dados.usuario) {
        return { sucesso: false, erro: dados.erro ?? "PIN inválido." };
      }

      const dadosUsuario: Usuario = {
        id: dados.usuario.id,
        nome: dados.usuario.nome,
      };
      const fimDoDia = calcularFimDoDia();

      if (typeof window !== "undefined") {
        const sessao: SessaoArmazenada = {
          usuario: dadosUsuario,
          expiraEm: fimDoDia,
        };
        window.sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
      }

      setUsuario(dadosUsuario);
      setExpiraEm(fimDoDia);
      return { sucesso: true };
    } catch (erro) {
      console.error("Erro ao realizar login:", erro);
      return { sucesso: false, erro: "Erro ao validar PIN. Tente novamente." };
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        usuario,
        autenticado: usuario !== null,
        carregando,
        entrar,
        sair,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextData {
  const contexto = useContext(AuthContext);
  if (!contexto) {
    throw new Error("useAuth deve ser utilizado dentro de um AuthProvider.");
  }
  return contexto;
}
