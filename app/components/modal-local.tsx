import { useState, useEffect, useRef } from "react";

interface PropriedadesModalLocal {
  aberto: boolean;
  modo: "adicionar" | "editar";
  valorInicial?: string;
  aoFechar: () => void;
  aoConfirmar: (tipo: string) => void;
}

export default function ModalLocal({
  aberto,
  modo,
  valorInicial = "",
  aoFechar,
  aoConfirmar,
}: PropriedadesModalLocal) {
  const [tipo, setTipo] = useState(valorInicial);
  const [erro, setErro] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (aberto) {
      setTipo(valorInicial);
      setErro(null);
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 50);
    }
  }, [aberto, valorInicial]);

  if (!aberto) return null;

  function manipularEnvio(evento: React.FormEvent) {
    evento.preventDefault();
    const valorLimpo = tipo.trim();
    if (!valorLimpo) {
      setErro("Informe o nome ou tipo do local.");
      return;
    }
    aoConfirmar(valorLimpo);
  }

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={manipularEnvio}
        className="bg-bakery-card border border-bakery-border rounded-2xl shadow-2xl p-6 max-w-md w-full relative"
      >
        <button
          type="button"
          onClick={aoFechar}
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#f4e8dc] hover:bg-bakery-border flex items-center justify-center text-bakery-text transition cursor-pointer"
        >
          <i className="fa-solid fa-xmark text-sm"></i>
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-[#f4e8dc] rounded-xl flex items-center justify-center border border-bakery-border text-bakery-primary">
            <i className={`fa-solid ${modo === "adicionar" ? "fa-plus" : "fa-pen"}`}></i>
          </div>
          <h3 className="font-serif text-xl font-bold text-bakery-primary pr-6">
            {modo === "adicionar" ? "Adicionar Local" : "Editar Local"}
          </h3>
        </div>

        <label className="block text-xs font-medium text-bakery-muted mb-1.5">
          Nome ou tipo do local
        </label>
        <input
          ref={inputRef}
          type="text"
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value);
            if (erro) setErro(null);
          }}
          placeholder="Ex: Prateleira A, Freezer 1"
          className="w-full px-3.5 py-2.5 rounded-xl border border-bakery-border bg-white text-sm text-bakery-text focus:border-bakery-primary outline-none mb-2"
        />

        {erro && <p className="text-red-600 text-xs mb-3">{erro}</p>}

        <div className="flex items-center justify-end gap-3 mt-4">
          <button
            type="button"
            onClick={aoFechar}
            className="px-4 py-2 rounded-xl border border-bakery-border bg-white hover:bg-bakery-bg text-bakery-text text-sm font-medium transition cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-[#9c5932] hover:bg-[#824522] text-white text-sm font-medium shadow-sm transition cursor-pointer"
          >
            {modo === "adicionar" ? "Adicionar" : "Salvar"}
          </button>
        </div>
      </form>
    </div>
  );
}
