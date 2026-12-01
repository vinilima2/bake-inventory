import { useState, useEffect, useRef } from "react";

interface OpcaoLocal {
  id: string;
  nome: string;
  tipo: string;
}

interface PropriedadesModalRegistro {
  aberto: boolean;
  modo?: "adicionar" | "editar";
  locais: OpcaoLocal[];
  valorInicial?: {
    indiceLocal: number;
    nomeProduto: string;
    quantidade: number;
    observacoes: string;
  };
  aoFechar: () => void;
  aoConfirmar: (dados: {
    indiceLocal: number;
    nomeProduto: string;
    quantidade: number;
    observacoes: string;
  }) => void;
}

export default function ModalRegistro({
  aberto,
  modo = "adicionar",
  locais,
  valorInicial,
  aoFechar,
  aoConfirmar,
}: PropriedadesModalRegistro) {
  const [indiceLocal, setIndiceLocal] = useState(0);
  const [nomeProduto, setNomeProduto] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const nomeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (aberto) {
      if (valorInicial) {
        setIndiceLocal(valorInicial.indiceLocal);
        setNomeProduto(valorInicial.nomeProduto);
        setQuantidade(String(valorInicial.quantidade));
        setObservacoes(valorInicial.observacoes);
      } else {
        setIndiceLocal(0);
        setNomeProduto("");
        setQuantidade("");
        setObservacoes("");
      }
      setErro(null);
      setTimeout(() => {
        nomeInputRef.current?.focus();
        if (modo === "editar") {
          nomeInputRef.current?.select();
        }
      }, 50);
    }
  }, [aberto, modo, valorInicial]);

  if (!aberto) return null;

  function manipularEnvio(evento: React.FormEvent) {
    evento.preventDefault();

    if (locais.length === 0 || indiceLocal < 0 || indiceLocal >= locais.length) {
      setErro("Selecione um local válido.");
      return;
    }

    const nomeLimpo = nomeProduto.trim();
    const qtdNumero = Number(quantidade);

    if (!nomeLimpo) {
      setErro("Informe o nome do produto.");
      return;
    }

    if (quantidade.trim() === "" || isNaN(qtdNumero) || qtdNumero < 0) {
      setErro("Informe uma quantidade válida.");
      return;
    }

    aoConfirmar({
      indiceLocal,
      nomeProduto: nomeLimpo,
      quantidade: qtdNumero,
      observacoes: observacoes
    });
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
            <i className={`fa-solid ${modo === "adicionar" ? "fa-boxes-stacked" : "fa-pen"}`}></i>
          </div>
          <h3 className="font-serif text-xl font-bold text-bakery-primary pr-6">
            {modo === "adicionar" ? "Adicionar Registro" : "Editar Registro"}
          </h3>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-bakery-muted mb-1">
              Local de armazenamento
            </label>
            <select
              value={indiceLocal}
              onChange={(e) => setIndiceLocal(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-bakery-border bg-white text-sm text-bakery-text focus:border-bakery-primary outline-none"
            >
              {locais.map((local, idx) => (
                <option key={local.id} value={idx}>
                  {local.nome} - {local.tipo}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-bakery-muted mb-1">
              Nome do produto
            </label>
            <input
              ref={nomeInputRef}
              type="text"
              value={nomeProduto}
              onChange={(e) => {
                setNomeProduto(e.target.value);
                if (erro) setErro(null);
              }}
              placeholder="Ex: Farinha de Trigo"
              className="w-full px-3.5 py-2.5 rounded-xl border border-bakery-border bg-white text-sm text-bakery-text focus:border-bakery-primary outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-bakery-muted mb-1">
              Quantidade
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={quantidade}
              onChange={(e) => {
                setQuantidade(e.target.value);
                if (erro) setErro(null);
              }}
              placeholder="Ex: 50"
              className="w-full px-3.5 py-2.5 rounded-xl border border-bakery-border bg-white text-sm text-bakery-text focus:border-bakery-primary outline-none"
            />
          </div>


          <div>
            <label className="block text-xs font-medium text-bakery-muted mb-1">
              Observações
            </label>
            <textarea
                maxLength={100}
                cols={3}
                value={observacoes}
                onChange={(e) => {
                  setObservacoes(e.target.value);
                }}
                placeholder="Ex: Cuidado no armazenamento"
                className="w-full px-3.5 py-2.5 rounded-xl border border-bakery-border bg-white text-sm text-bakery-text focus:border-bakery-primary outline-none"
            />
          </div>
        </div>



        {erro && <p className="text-red-600 text-xs mt-3">{erro}</p>}

        <div className="flex items-center justify-end gap-3 mt-5">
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
