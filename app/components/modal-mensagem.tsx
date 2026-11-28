import { useEffect } from "react";

interface PropriedadesModalMensagem {
  aberto: boolean;
  tipo: "alerta" | "confirmacao";
  titulo: string;
  mensagem: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  destaquePerigo?: boolean;
  aoFechar: () => void;
  aoConfirmar?: () => void;
}

export default function ModalMensagem({
  aberto,
  tipo,
  titulo,
  mensagem,
  textoConfirmar = tipo === "confirmacao" ? "Confirmar" : "OK",
  textoCancelar = "Cancelar",
  destaquePerigo = false,
  aoFechar,
  aoConfirmar,
}: PropriedadesModalMensagem) {
  useEffect(() => {
    if (!aberto) return;

    function manipularTecla(evento: KeyboardEvent) {
      if (evento.key === "Escape") {
        aoFechar();
      } else if (evento.key === "Enter") {
        if (tipo === "confirmacao" && aoConfirmar) {
          aoConfirmar();
        } else {
          aoFechar();
        }
      }
    }

    window.addEventListener("keydown", manipularTecla);
    return () => window.removeEventListener("keydown", manipularTecla);
  }, [aberto, tipo, aoFechar, aoConfirmar]);

  if (!aberto) return null;

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-bakery-card border border-bakery-border rounded-2xl shadow-2xl p-6 max-w-md w-full relative">
        <button
          type="button"
          onClick={aoFechar}
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#f4e8dc] hover:bg-bakery-border flex items-center justify-center text-bakery-text transition cursor-pointer"
        >
          <i className="fa-solid fa-xmark text-sm"></i>
        </button>

        <div className="flex items-center gap-3 mb-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
              destaquePerigo
                ? "bg-red-50 border-red-200 text-red-600"
                : "bg-[#f4e8dc] border-bakery-border text-bakery-primary"
            }`}
          >
            <i
              className={`fa-solid ${
                destaquePerigo ? "fa-triangle-exclamation" : "fa-circle-info"
              }`}
            ></i>
          </div>
          <h3 className="font-serif text-xl font-bold text-bakery-primary pr-6">
            {titulo}
          </h3>
        </div>

        <p className="text-sm text-bakery-text mb-6 leading-relaxed">{mensagem}</p>

        <div className="flex items-center justify-end gap-3">
          {tipo === "confirmacao" && (
            <button
              type="button"
              onClick={aoFechar}
              className="px-4 py-2 rounded-xl border border-bakery-border bg-white hover:bg-bakery-bg text-bakery-text text-sm font-medium transition cursor-pointer"
            >
              {textoCancelar}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (tipo === "confirmacao" && aoConfirmar) {
                aoConfirmar();
              } else {
                aoFechar();
              }
            }}
            className={`px-5 py-2 rounded-xl text-white text-sm font-medium shadow-sm transition cursor-pointer ${
              destaquePerigo
                ? "bg-red-600 hover:bg-red-700"
                : "bg-[#9c5932] hover:bg-[#824522]"
            }`}
          >
            {textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
