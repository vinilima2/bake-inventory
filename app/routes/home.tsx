import {useState, useMemo, useRef, useEffect} from "react";
import type {Route} from "./+types/home";
import ModalPin from "~/components/modal-pin";
import ModalMensagem from "~/components/modal-mensagem";
import ModalLocal from "~/components/modal-local";
import ModalRegistro from "~/components/modal-registro";
import {useAuth} from "~/contexts/auth-context";
import type {LocalArmazenamento, Produto} from "~/lib/tipos";
import type {ItemPilha, IdsPilha} from "~/services/pilha-service";

export function meta({}: Route.MetaArgs) {
    return [
        {title: "Sistema de Estoque da Padaria"},
        {name: "description", content: "Organize e acompanhe ingredientes, insumos e produtos com praticidade"},
    ];
}

interface ProdutoMeta {
    id: string;
    quantidade: number;
    observacoes: string;
}

interface LocalEstoque {
    id: string;
    nome: string;
    tipo: string;
    observacoes: string;
    pos_grid_x: number;
    pos_grid_y: number;
    produtos: Record<string, number>;
    produtosMeta: Record<string, ProdutoMeta>;
}


function gerarIdTemporario(prefixo: string): string {
    return `${prefixo}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function substituirIdsTemporarios(locais: LocalEstoque[], idsCriados: IdsPilha): LocalEstoque[] {
    return locais.map((local) => {
        const novoLocalId = idsCriados.LocalArmazenamento[local.id] ?? local.id;
        const novosProdutosMeta: Record<string, ProdutoMeta> = {};

        for (const [nome, meta] of Object.entries(local.produtosMeta)) {
            novosProdutosMeta[nome] = {
                ...meta,
                id: idsCriados.Produto[meta.id] ?? meta.id,
            };
        }

        return {
            ...local,
            id: novoLocalId,
            produtosMeta: novosProdutosMeta,
        };
    });
}

function gerarPilhaAlteracoes(
    base: LocalEstoque[],
    atual: LocalEstoque[],
    idEstoque: string
): ItemPilha[] {
    const pilha: ItemPilha[] = [];
    const baseLocaisMap = new Map(base.map((local, indice) => [local.id, {local, indice}]));
    const atualLocaisMap = new Map(atual.map((local, indice) => [local.id, {local, indice}]));

    atual.forEach((local, indice) => {
        const registroBase = baseLocaisMap.get(local.id);

        if (!registroBase) {
            pilha.push({
                entidade: "LocalArmazenamento",
                acao: "criar",
                estado: {
                    idTemporario: local.id,
                    dados: {
                        id_estoque: idEstoque,
                        nome: local.nome,
                        tipo: local.tipo,
                        observacoes: local.observacoes,
                        pos_grid_x: indice,
                        pos_grid_y: local.pos_grid_y,
                    },
                },
            });

            for (const [nomeProd, meta] of Object.entries(local.produtosMeta)) {
                pilha.push({
                    entidade: "Produto",
                    acao: "criar",
                    estado: {
                        idTemporario: meta.id,
                        dados: {
                            id_local_armazenamento: local.id,
                            nome: nomeProd,
                            observacoes: meta.observacoes,
                            quantidade: local.produtos[nomeProd] ?? meta.quantidade,
                        },
                    },
                });
            }
            return;
        }

        const localAlterado =
            local.nome !== registroBase.local.nome ||
            local.tipo !== registroBase.local.tipo ||
            local.observacoes !== registroBase.local.observacoes ||
            indice !== registroBase.indice;

        if (localAlterado) {
            pilha.push({
                entidade: "LocalArmazenamento",
                acao: "editar",
                estado: {
                    id: local.id,
                    dados: {
                        nome: local.nome,
                        tipo: local.tipo,
                        observacoes: local.observacoes,
                        pos_grid_x: indice,
                        pos_grid_y: local.pos_grid_y,
                    },
                },
            });
        }

        const baseProdsPorId = new Map(
            Object.entries(registroBase.local.produtosMeta).map(([nome, meta]) => [meta.id, {nome, meta}])
        );
        const atualProdsPorId = new Map(
            Object.entries(local.produtosMeta).map(([nome, meta]) => [meta.id, {nome, meta}])
        );

        for (const [prodId, {nome, meta}] of atualProdsPorId) {
            const prodBase = baseProdsPorId.get(prodId);
            const qtdAtual = local.produtos[nome] ?? meta.quantidade;

            if (!prodBase) {
                pilha.push({
                    entidade: "Produto",
                    acao: "criar",
                    estado: {
                        idTemporario: prodId,
                        dados: {
                            id_local_armazenamento: local.id,
                            nome,
                            observacoes: meta.observacoes,
                            quantidade: qtdAtual,
                        },
                    },
                });
            } else if (
                prodBase.nome !== nome ||
                prodBase.meta.quantidade !== qtdAtual ||
                prodBase.meta.observacoes !== meta.observacoes
            ) {
                pilha.push({
                    entidade: "Produto",
                    acao: "editar",
                    estado: {
                        id: prodId,
                        dados: {
                            nome,
                            observacoes: meta.observacoes,
                            quantidade: qtdAtual,
                        },
                    },
                });
            }
        }

        for (const [prodId] of baseProdsPorId) {
            if (!atualProdsPorId.has(prodId)) {
                pilha.push({
                    entidade: "Produto",
                    acao: "excluir",
                    estado: {id: prodId},
                });
            }
        }
    });

    for (const baseLocal of base) {
        if (!atualLocaisMap.has(baseLocal.id)) {
            pilha.push({
                entidade: "LocalArmazenamento",
                acao: "excluir",
                estado: {id: baseLocal.id},
            });
        }
    }

    return pilha;
}

const rotulosFiltro: Record<string, string> = {
    todos: "Filtrar dados",
    baixo_estoque: "Estoque baixo",
    maior_volume: "Maior volume",
    alfabetico: "Ordem A-Z",
};

export default function Home() {
    const {usuario, autenticado, entrar} = useAuth();
    const [modalPinAberto, setModalPinAberto] = useState(false);
    const [estoqueId, setEstoqueId] = useState<string | null>(null);
    const [locaisEstoque, setLocaisEstoque] = useState<LocalEstoque[]>([]);
    const [historicoDesfazer, setHistoricoDesfazer] = useState<string[]>([]);
    const [historicoRefazer, setHistoricoRefazer] = useState<string[]>([]);
    const [filtroAtual, setFiltroAtual] = useState<string>("todos");
    const [menuFiltroAberto, setMenuFiltroAberto] = useState(false);
    const [statusSalvoVisivel, setStatusSalvoVisivel] = useState(false);
    const [indiceArrastado, setIndiceArrastado] = useState<number | null>(null);
    const [indiceSobre, setIndiceSobre] = useState<number | null>(null);
    const [modalLocal, setModalLocal] = useState<{
        aberto: boolean;
        modo: "adicionar" | "editar";
        indice?: number;
    }>({aberto: false, modo: "adicionar"});
    const [modalRegistro, setModalRegistro] = useState<{
        aberto: boolean;
        modo: "adicionar" | "editar";
        indiceLocal?: number;
        nomeProdutoOriginal?: string;
    }>({aberto: false, modo: "adicionar"});
    const [modalMensagem, setModalMensagem] = useState<{
        aberto: boolean;
        tipo: "alerta" | "confirmacao";
        titulo: string;
        mensagem: string;
        textoConfirmar?: string;
        destaquePerigo?: boolean;
        aoConfirmar?: () => void;
    }>({
        aberto: false,
        tipo: "alerta",
        titulo: "",
        mensagem: "",
    });

    const containerFiltroRef = useRef<HTMLDivElement>(null);
    const estadoBaseRef = useRef<LocalEstoque[]>([]);

    useEffect(() => {
        if (!usuario?.id) {
            setEstoqueId(null);
            setLocaisEstoque([]);
            setHistoricoDesfazer([]);
            setHistoricoRefazer([]);
            estadoBaseRef.current = [];
            return;
        }

        const idUsuario = usuario.id;
        let ativo = true;

        async function carregarDadosFirebase() {
            try {
                const resposta = await fetch(`/api/estoque?idUsuario=${encodeURIComponent(idUsuario)}`);
                if (!resposta.ok || !ativo) return;

                const dados = (await resposta.json()) as {
                    estoqueId: string;
                    locais: LocalArmazenamento[];
                    produtos: Produto[];
                };

                if (!ativo) return;
                setEstoqueId(dados.estoqueId);

                const locaisOrdenados = [...(dados.locais ?? [])].sort((a, b) => {
                    if (a.pos_grid_y !== b.pos_grid_y) {
                        return a.pos_grid_y - b.pos_grid_y;
                    }
                    return a.pos_grid_x - b.pos_grid_x;
                });

                const locaisFormatados: LocalEstoque[] = locaisOrdenados.map((localDoc) => {
                    const produtosDoLocal = (dados.produtos ?? []).filter(
                        (prod) => prod.id_local_armazenamento === localDoc.id
                    );

                    const produtos: Record<string, number> = {};
                    const produtosMeta: Record<string, ProdutoMeta> = {};

                    produtosDoLocal.forEach((prod) => {
                        produtos[prod.nome] = prod.quantidade;
                        produtosMeta[prod.nome] = {
                            id: prod.id,
                            quantidade: prod.quantidade,
                            observacoes: prod.observacoes ?? "",
                        };
                    });

                    return {
                        id: localDoc.id,
                        nome: localDoc.nome,
                        tipo: localDoc.tipo,
                        observacoes: localDoc.observacoes ?? "",
                        pos_grid_x: localDoc.pos_grid_x ?? 0,
                        pos_grid_y: localDoc.pos_grid_y ?? 0,
                        produtos,
                        produtosMeta,
                    };
                });

                estadoBaseRef.current = structuredClone(locaisFormatados);
                setLocaisEstoque(locaisFormatados);
                setHistoricoDesfazer([]);
                setHistoricoRefazer([]);
            } catch (erro) {
                console.error("Erro ao carregar dados do Firebase:", erro);
            }
        }

        carregarDadosFirebase();

        return () => {
            ativo = false;
        };
    }, [usuario?.id]);

    useEffect(() => {
        function manipularCliqueFora(evento: MouseEvent) {
            if (containerFiltroRef.current && !containerFiltroRef.current.contains(evento.target as Node)) {
                setMenuFiltroAberto(false);
            }
        }

        document.addEventListener("click", manipularCliqueFora);
        return () => {
            document.removeEventListener("click", manipularCliqueFora);
        };
    }, []);

    function registrarHistorico(novosLocais: LocalEstoque[]) {
        setHistoricoDesfazer((anterior) => [...anterior, JSON.stringify(locaisEstoque)]);
        setHistoricoRefazer([]);
        setLocaisEstoque(novosLocais);
    }

    function desfazer() {
        if (historicoDesfazer.length === 0) return;
        const copia = [...historicoDesfazer];
        const estadoAnterior = copia.pop()!;
        setHistoricoRefazer((anterior) => [...anterior, JSON.stringify(locaisEstoque)]);
        setHistoricoDesfazer(copia);
        setLocaisEstoque(JSON.parse(estadoAnterior));
    }

    function refazer() {
        if (historicoRefazer.length === 0) return;
        const copia = [...historicoRefazer];
        const proximoEstado = copia.pop()!;
        setHistoricoDesfazer((anterior) => [...anterior, JSON.stringify(locaisEstoque)]);
        setHistoricoRefazer(copia);
        setLocaisEstoque(JSON.parse(proximoEstado));
    }

    async function salvarEstado() {
        if (!estoqueId) return;

        const pilha = gerarPilhaAlteracoes(estadoBaseRef.current, locaisEstoque, estoqueId);

        if (pilha.length > 0) {
            const resposta = await fetch("/api/estoque", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({pilha}),
            });

            const resultado = (await resposta.json()) as {
                sucesso?: boolean;
                erro?: string;
                idsCriados?: IdsPilha;
            };

            if (!resposta.ok || !resultado.sucesso || !resultado.idsCriados) {
                setModalMensagem({
                    aberto: true,
                    tipo: "alerta",
                    titulo: "Erro ao salvar",
                    mensagem: `Erro ao salvar alterações no Firebase: ${resultado.erro ?? "Falha desconhecida."}`,
                    destaquePerigo: true,
                });
                return;
            }

            const idsCriados = resultado.idsCriados;
            const locaisSincronizados = substituirIdsTemporarios(locaisEstoque, idsCriados);
            setLocaisEstoque(locaisSincronizados);
            estadoBaseRef.current = structuredClone(locaisSincronizados);
        }

        setHistoricoDesfazer([]);
        setHistoricoRefazer([]);

        setStatusSalvoVisivel(true);
        setTimeout(() => {
            setStatusSalvoVisivel(false);
        }, 2500);
    }

    function abrirModalPin() {
        setModalPinAberto(true);
    }

    function fecharModalPin() {
        setModalPinAberto(false);
    }

    async function confirmarPin(pin: string): Promise<string | null> {
        const resultado = await entrar(pin);
        if (resultado.sucesso) {
            setModalPinAberto(false);
            return null;
        }
        return resultado.erro ?? "PIN inválido.";
    }

    function alternarMenuFiltro() {
        setMenuFiltroAberto((anterior) => !anterior);
    }

    function aplicarFiltro(tipo: string) {
        setFiltroAtual(tipo);
        setMenuFiltroAberto(false);
    }

    const listaFiltrada = useMemo(() => {
        let lista = locaisEstoque.map((item, indiceOriginal) => ({...item, indiceOriginal}));

        if (filtroAtual === "baixo_estoque") {
            lista = lista.filter((local) => Object.values(local.produtos).some((qtd) => Number(qtd) < 20));
        } else if (filtroAtual === "maior_volume") {
            lista.sort((a, b) => {
                const somaA = Object.values(a.produtos).reduce((acumulador, v) => acumulador + Number(v), 0);
                const somaB = Object.values(b.produtos).reduce((acumulador, v) => acumulador + Number(v), 0);
                return somaB - somaA;
            });
        } else if (filtroAtual === "alfabetico") {
            lista.sort((a, b) => a.tipo.localeCompare(b.tipo));
        }

        return lista;
    }, [locaisEstoque, filtroAtual]);

    const totalProdutos = useMemo(() => {
        let total = 0;
        locaisEstoque.forEach((local) => {
            for (const qtd of Object.values(local.produtos)) {
                total += Number(qtd);
            }
        });
        return total;
    }, [locaisEstoque]);

    const temAlteracoesPendentes = useMemo(() => {
        if (!estoqueId) return false;
        return gerarPilhaAlteracoes(estadoBaseRef.current, locaisEstoque, estoqueId).length > 0;
    }, [locaisEstoque, estoqueId]);

    function adicionarLocal() {
        setModalLocal({aberto: true, modo: "adicionar"});
    }

    function confirmarModalLocal(novoTipo: string) {
        if (modalLocal.modo === "adicionar") {
            const novosLocais = [
                ...locaisEstoque,
                {
                    id: gerarIdTemporario("temp_local"),
                    nome: "Local de armazenamento",
                    tipo: novoTipo,
                    observacoes: "",
                    pos_grid_x: locaisEstoque.length,
                    pos_grid_y: 0,
                    produtos: {},
                    produtosMeta: {},
                },
            ];
            registrarHistorico(novosLocais);
        } else if (modalLocal.indice !== undefined) {
            const novosLocais = structuredClone(locaisEstoque);
            novosLocais[modalLocal.indice].tipo = novoTipo;
            registrarHistorico(novosLocais);
        }
        setModalLocal({aberto: false, modo: "adicionar"});
    }

    function adicionarRegistro() {
        if (locaisEstoque.length === 0) {
            setModalMensagem({
                aberto: true,
                tipo: "alerta",
                titulo: "Nenhum local cadastrado",
                mensagem: "Adicione um local de armazenamento antes de registrar produtos.",
            });
            return;
        }
        setModalRegistro({aberto: true, modo: "adicionar"});
    }

    function editarProduto(indiceLocal: number, nomeProduto: string) {
        setModalRegistro({
            aberto: true,
            modo: "editar",
            indiceLocal,
            nomeProdutoOriginal: nomeProduto,
        });
    }

    function confirmarModalRegistro(dados: {
        indiceLocal: number;
        nomeProduto: string;
        quantidade: number;
        observacoes: string;
    }) {
        const novosLocais = structuredClone(locaisEstoque);

        if (
            modalRegistro.modo === "editar" &&
            modalRegistro.indiceLocal !== undefined &&
            modalRegistro.nomeProdutoOriginal !== undefined
        ) {
            const localOriginal = novosLocais[modalRegistro.indiceLocal];
            const localDestino = novosLocais[dados.indiceLocal];
            if (!localOriginal || !localDestino) return;

            const metaOriginal = localOriginal.produtosMeta[modalRegistro.nomeProdutoOriginal];
            const mesmoLocal = modalRegistro.indiceLocal === dados.indiceLocal;

            if (!mesmoLocal || dados.nomeProduto !== modalRegistro.nomeProdutoOriginal) {
                delete localOriginal.produtos[modalRegistro.nomeProdutoOriginal];
                delete localOriginal.produtosMeta[modalRegistro.nomeProdutoOriginal];
            }

            localDestino.produtos[dados.nomeProduto] = dados.quantidade;
            const metaExistenteDestino = localDestino.produtosMeta[dados.nomeProduto];
            localDestino.produtosMeta[dados.nomeProduto] = {
                id: mesmoLocal
                    ? (metaOriginal?.id ?? metaExistenteDestino?.id ?? gerarIdTemporario("temp_prod"))
                    : (metaExistenteDestino?.id ?? gerarIdTemporario("temp_prod")),
                quantidade: dados.quantidade,
                observacoes: dados.observacoes,
            };
        } else {
            const localAlvo = novosLocais[dados.indiceLocal];
            if (!localAlvo) return;

            localAlvo.produtos[dados.nomeProduto] = dados.quantidade;
            const metaExistente = localAlvo.produtosMeta[dados.nomeProduto];
            localAlvo.produtosMeta[dados.nomeProduto] = {
                id: metaExistente?.id ?? gerarIdTemporario("temp_prod"),
                quantidade: dados.quantidade,
                observacoes: dados.observacoes,
            };
        }

        registrarHistorico(novosLocais);
        setModalRegistro({aberto: false, modo: "adicionar"});
    }

    function excluirLocal(indice: number) {
        setModalMensagem({
            aberto: true,
            tipo: "confirmacao",
            titulo: "Excluir local",
            mensagem: "Deseja realmente excluir este local e seus registros?",
            textoConfirmar: "Excluir",
            destaquePerigo: true,
            aoConfirmar: () => {
                const novosLocais = locaisEstoque.filter((_, i) => i !== indice);
                registrarHistorico(novosLocais);
                setModalMensagem((anterior) => ({...anterior, aberto: false}));
            },
        });
    }

    function editarLocal(indice: number) {
        setModalLocal({aberto: true, modo: "editar", indice});
    }

    function manipularInicioArrasto(e: React.DragEvent<HTMLDivElement>, indice: number) {
        setIndiceArrastado(indice);
        e.dataTransfer.effectAllowed = "move";
    }

    function manipularSobreArrasto(e: React.DragEvent<HTMLDivElement>, indice: number) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (indice !== indiceArrastado) {
            setIndiceSobre(indice);
        }
    }

    function manipularSaidaArrasto() {
        setIndiceSobre(null);
    }

    function manipularSoltar(e: React.DragEvent<HTMLDivElement>, indiceAlvo: number) {
        e.stopPropagation();
        setIndiceSobre(null);

        if (indiceArrastado !== null && indiceArrastado !== indiceAlvo) {
            const novosLocais = [...locaisEstoque];
            const itemMovido = novosLocais.splice(indiceArrastado, 1)[0];
            novosLocais.splice(indiceAlvo, 0, itemMovido);
            registrarHistorico(novosLocais);
        }
    }

    function manipularFimArrasto() {
        setIndiceArrastado(null);
        setIndiceSobre(null);
    }

    function excluirProdutoSelecionado(indiceLocal: number, nomeProduto: string) {
        setModalMensagem({
            aberto: true,
            tipo: "confirmacao",
            titulo: "Excluir Produto",
            mensagem: `Deseja realmente excluir "${nomeProduto}"?`,
            textoConfirmar: "Excluir",
            destaquePerigo: true,
            aoConfirmar: () => {
                const novosLocais = structuredClone(locaisEstoque);
                const localAlvo = novosLocais[indiceLocal];
                if (localAlvo) {
                    delete localAlvo.produtos[nomeProduto];
                    delete localAlvo.produtosMeta[nomeProduto];
                    registrarHistorico(novosLocais);
                }
                setModalMensagem((anterior) => ({...anterior, aberto: false}));
            },
        });
    }

    return (
        <>
            <div className="absolute bottom-0 left-0 pointer-events-none opacity-20 transform -scale-x-100">
                <svg width="250" height="250" viewBox="0 0 200 200" fill="none">
                    <path d="M20 180 C 60 140, 100 100, 180 20 M50 180 C 80 150, 120 120, 170 60" stroke="#8c5830"
                          strokeWidth="3"/>
                </svg>
            </div>
            <div className="absolute bottom-0 right-0 pointer-events-none opacity-20">
                <svg width="250" height="250" viewBox="0 0 200 200" fill="none">
                    <path d="M20 180 C 60 140, 100 100, 180 20 M50 180 C 80 150, 120 120, 170 60" stroke="#8c5830"
                          strokeWidth="3"/>
                </svg>
            </div>

            {!autenticado && (
                <div id="screen-login"
                     className="flex-1 flex items-center justify-center p-4 transition-all duration-300">
                    <div
                        className="bg-bakery-card border border-bakery-border rounded-2xl shadow-xl p-8 max-w-xl w-full text-center relative">
                        <div
                            className="mx-auto mb-4 w-20 h-20 bg-[#f4e8dc] rounded-xl flex items-center justify-center border border-bakery-border shadow-inner">
                            <i className="fa-solid fa-basket-shopping text-3xl text-bakery-primary"></i>
                        </div>
                        <h1 className="font-serif text-3xl font-bold text-bakery-primary mb-2">Sistema de Estoque da
                            Padaria</h1>
                        <div className="flex items-center justify-center gap-2 my-3 text-bakery-accent">
                            <div className="h-[1px] bg-bakery-border w-16"></div>
                            <i className="fa-solid fa-wheat-awn text-sm"></i>
                            <div className="h-[1px] bg-bakery-border w-16"></div>
                        </div>
                        <p className="text-bakery-muted text-sm mb-8">Organize e acompanhe ingredientes, insumos e
                            produtos com praticidade</p>
                        <button
                            onClick={abrirModalPin}
                            className="inline-flex items-center justify-center gap-2 bg-[#9c5932] hover:bg-[#824522] text-white font-medium px-8 py-3 rounded-xl shadow-md transition-all duration-200 w-full max-w-xs text-base cursor-pointer"
                        >
                            <i className="fa-solid fa-arrow-right-to-bracket"></i>
                            Entrar
                        </button>
                    </div>
                </div>
            )}

            <ModalPin
                aberto={modalPinAberto}
                aoFechar={fecharModalPin}
                aoConfirmar={confirmarPin}
            />

            {autenticado && (
                <div id="screen-dashboard" className="flex flex-col min-h-screen">
                    <header
                        className="bg-bakery-card border-b border-bakery-border px-6 py-3 flex items-center justify-between shadow-sm">
                        <div className="flex items-center gap-4">
                            <div
                                className="w-10 h-10 bg-[#f4e8dc] rounded-lg flex items-center justify-center border border-bakery-border">
                                <i className="fa-solid fa-basket-shopping text-bakery-primary"></i>
                            </div>
                            <div className="flex items-center gap-3 font-serif text-lg font-bold text-bakery-primary">
                                <span>Sistema de Estoque</span>
                                <span className="text-bakery-border font-normal">|</span>
                                <span
                                    className="text-bakery-muted font-sans text-sm font-medium">Área de Trabalho</span>
                            </div>
                        </div>
                        <div className="flex items-center gap-4">
                            <div
                                className="flex items-center gap-2 bg-bakery-bg border border-bakery-border px-3 py-1.5 rounded-lg text-sm">
                                <div
                                    className="w-7 h-7 bg-[#9c5932] text-white rounded-full flex items-center justify-center">
                                    <i className="fa-solid fa-user text-xs"></i>
                                </div>
                                <span className="font-medium">{usuario?.nome ?? "Administrador"}</span>
                            </div>
                        </div>
                    </header>

                    <div
                        className="bg-bakery-card/60 border-b border-bakery-border px-6 py-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <button
                                onClick={salvarEstado}
                                title="Salvar alterações"
                                className="w-9 h-9 bg-white border border-bakery-border rounded-lg flex items-center justify-center text-bakery-text hover:bg-bakery-bg transition shadow-2xs cursor-pointer"
                            >
                                <i className="fa-solid fa-floppy-disk"></i>
                            </button>
                            <button
                                id="btn-undo"
                                onClick={desfazer}
                                disabled={historicoDesfazer.length === 0}
                                title="Desfazer"
                                className="w-9 h-9 bg-white border border-bakery-border rounded-lg flex items-center justify-center text-bakery-text hover:bg-bakery-bg transition shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <i className="fa-solid fa-rotate-left"></i>
                            </button>
                            <button
                                id="btn-redo"
                                onClick={refazer}
                                disabled={historicoRefazer.length === 0}
                                title="Refazer"
                                className="w-9 h-9 bg-white border border-bakery-border rounded-lg flex items-center justify-center text-bakery-text hover:bg-bakery-bg transition shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <i className="fa-solid fa-rotate-right"></i>
                            </button>
                            <div className="h-5 w-[1px] bg-bakery-border mx-1"></div>
                            <button
                                onClick={adicionarLocal}
                                className="inline-flex items-center gap-2 bg-[#9c5932] hover:bg-[#824522] text-white px-4 py-2 rounded-lg text-sm font-medium transition shadow-2xs cursor-pointer"
                            >
                                <i className="fa-solid fa-plus"></i> Adicionar Local
                            </button>
                        </div>
                        <div className="flex items-center gap-2">
                            {temAlteracoesPendentes && (
                                <span
                                    id="status-pendente"
                                    className="inline-flex items-center gap-1.5 bg-red-100 border border-red-300 text-red-700 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs"
                                >
                  <i className="fa-solid fa-circle-exclamation"></i>
                  Alterações pendentes de serem aplicadas
                </span>
                            )}
                            {statusSalvoVisivel && !temAlteracoesPendentes && (
                                <span
                                    id="status-salvo"
                                    className="inline-flex items-center gap-2 bg-emerald-600 text-white px-4 py-1.5 rounded-lg text-xs font-semibold shadow-md animate-pulse"
                                >
                  <i className="fa-solid fa-circle-check text-sm"></i>
                  Alterações salvas
                </span>
                            )}
                        </div>
                    </div>

                    <main className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-[1600px] w-full mx-auto">
                        <section
                            className="bg-bakery-card border border-bakery-border rounded-xl p-5 shadow-sm flex flex-col">
                            <div className="flex items-center gap-2 mb-1">
                                <i className="fa-solid fa-arrows-up-down-left-right text-bakery-primary"></i>
                                <h2 className="font-serif font-bold text-lg text-bakery-primary">Layout de
                                    Armazenamento</h2>
                            </div>
                            <p className="text-xs text-bakery-muted mb-4">Organize os locais de armazenamento arrastando
                                e soltando no grid.</p>

                            <div id="layout-container"
                                 className="flex-1 grid-bg border border-bakery-border rounded-xl p-4 min-h-[450px] grid grid-cols-1 sm:grid-cols-2 gap-3 content-start overflow-y-auto">
                                {locaisEstoque.map((local, indice) => (
                                    <div
                                        key={local.id}
                                        draggable
                                        onDragStart={(e) => manipularInicioArrasto(e, indice)}
                                        onDragOver={(e) => manipularSobreArrasto(e, indice)}
                                        onDragLeave={manipularSaidaArrasto}
                                        onDrop={(e) => manipularSoltar(e, indice)}
                                        onDragEnd={manipularFimArrasto}
                                        className={`drag-item bg-white border border-bakery-border rounded-xl p-4 shadow-xs flex items-center justify-between select-none ${
                                            indiceArrastado === indice ? "dragging" : ""
                                        } ${indiceSobre === indice && indiceArrastado !== indice ? "drag-over" : ""}`}
                                    >
                                        <div className="flex items-center gap-3 pointer-events-none">
                                            <div
                                                className="w-10 h-10 bg-[#f4e8dc] rounded-lg flex items-center justify-center border border-bakery-border">
                                                <i className="fa-solid fa-grip-vertical text-bakery-primary"></i>
                                            </div>
                                            <div>
                                                <h4 className="font-medium text-sm">{local.nome}</h4>
                                                <span
                                                    className="font-bold text-sm text-bakery-primary">{local.tipo}</span>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => excluirLocal(indice)}
                                                className="w-8 h-8 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg flex items-center justify-center border border-red-200 transition cursor-pointer"
                                            >
                                                <i className="fa-solid fa-trash-can text-xs"></i>
                                            </button>
                                            <button
                                                onClick={() => editarLocal(indice)}
                                                className="w-8 h-8 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg flex items-center justify-center border border-amber-200 transition cursor-pointer"
                                            >
                                                <i className="fa-solid fa-pen text-xs"></i>
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="mt-4 flex items-center gap-2 text-xs text-bakery-primary font-medium">
                                <i className="fa-solid fa-arrows-up-down-left-right"></i>
                                <span>Arraste e solte os locais para organizar o layout.</span>
                            </div>
                        </section>

                        <section
                            className="bg-bakery-card border border-bakery-border rounded-xl p-5 shadow-sm flex flex-col">
                            <div
                                className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-bakery-border">
                                <div className="flex items-center gap-2">
                                    <i className="fa-solid fa-boxes-stacked text-bakery-primary"></i>
                                    <h2 className="font-serif font-bold text-lg text-bakery-primary">Visão Geral do
                                        Estoque</h2>
                                    <span className="text-bakery-border mx-1">|</span>
                                    <span className="text-xs font-medium text-bakery-muted">
                    Total de produtos: <strong id="total-produtos">{totalProdutos.toLocaleString("pt-BR")}</strong>
                  </span>
                                </div>
                                <div className="flex items-center gap-2 relative">
                                    <div className="relative" ref={containerFiltroRef}>
                                        <button
                                            onClick={alternarMenuFiltro}
                                            className="inline-flex items-center gap-1.5 bg-white border border-bakery-border px-3 py-1.5 rounded-lg text-xs font-medium text-bakery-text hover:bg-bakery-bg transition cursor-pointer"
                                        >
                                            <i className="fa-solid fa-filter text-bakery-muted"></i>
                                            <span id="label-filtro">{rotulosFiltro[filtroAtual]}</span>
                                            <i className="fa-solid fa-chevron-down text-[10px] ml-1"></i>
                                        </button>
                                        {menuFiltroAberto && (
                                            <div id="menu-filtro"
                                                 className="absolute right-0 mt-1 w-48 bg-white border border-bakery-border rounded-xl shadow-lg z-20 py-1 text-xs">
                                                <button
                                                    onClick={() => aplicarFiltro("todos")}
                                                    className="w-full text-left px-4 py-2 hover:bg-bakery-bg transition flex items-center justify-between cursor-pointer"
                                                >
                                                    <span>Mostrar todos</span>
                                                </button>
                                                <button
                                                    onClick={() => aplicarFiltro("baixo_estoque")}
                                                    className="w-full text-left px-4 py-2 hover:bg-bakery-bg transition flex items-center justify-between cursor-pointer"
                                                >
                                                    <span>Estoque baixo (&lt; 20 un)</span>

                                                </button>
                                                <button
                                                    onClick={() => aplicarFiltro("maior_volume")}
                                                    className="w-full text-left px-4 py-2 hover:bg-bakery-bg transition flex items-center justify-between cursor-pointer"
                                                >
                                                    <span>Maior volume total</span>

                                                </button>
                                                <button
                                                    onClick={() => aplicarFiltro("alfabetico")}
                                                    className="w-full text-left px-4 py-2 hover:bg-bakery-bg transition flex items-center justify-between cursor-pointer"
                                                >
                                                    <span>Ordem alfabética</span>

                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    <button
                                        onClick={adicionarRegistro}
                                        className="inline-flex items-center gap-1.5 bg-[#9c5932] hover:bg-[#824522] text-white px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer"
                                    >
                                        <i className="fa-solid fa-plus"></i> Adicionar Registro
                                    </button>
                                </div>
                            </div>

                            <div id="estoque-container" className="flex-1 flex flex-col gap-3 overflow-y-auto">
                                {listaFiltrada.map((local) => (
                                    <div key={local.id}
                                         className="bg-white border border-bakery-border rounded-xl p-4 shadow-xs flex items-start justify-between">
                                        <div className="flex items-start gap-3">
                                            <div
                                                className="w-10 h-10 bg-[#f4e8dc] rounded-lg flex items-center justify-center border border-bakery-border mt-1">
                                                <i className="fa-solid fa-basket-shopping text-bakery-primary"></i>
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-sm text-bakery-primary mb-2">
                                                    {local.nome} {local.tipo}
                                                </h4>
                                                <div className="flex flex-col text-xs gap-1">
                                                    {Object.entries(local.produtos).map(([produto, quantidade]) => (
                                                        <div key={produto} className="flex justify-between items-center gap-5">
                                                            <span className="text-bakery-muted">
                                                                {produto}: &nbsp;
                                                                <span className={`font-semibold ${Number(quantidade) < 20 ? "text-red-600" : ""}`}>
                                                                    {quantidade}
                                                                </span>
                                                            </span>
                                                            <span className="flex items-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    title="Excluir produto"
                                                                    onClick={() => excluirProdutoSelecionado(local.indiceOriginal, produto)}
                                                                    className="text-red-500 hover:text-red-700 transition cursor-pointer"
                                                                >
                                                                    <i className="fa-solid fa-trash"></i>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    title="Editar produto"
                                                                    onClick={() => editarProduto(local.indiceOriginal, produto)}
                                                                    className="text-green-800 hover:text-green-950 transition cursor-pointer"
                                                                >
                                                                    <i className="fa-solid fa-pencil"></i>
                                                                </button>
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => excluirLocal(local.indiceOriginal)}
                                                className="w-8 h-8 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg flex items-center justify-center border border-red-200 transition cursor-pointer"
                                            >
                                                <i className="fa-solid fa-trash-can text-xs"></i>
                                            </button>
                                            <button
                                                onClick={() => editarLocal(local.indiceOriginal)}
                                                className="w-8 h-8 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg flex items-center justify-center border border-amber-200 transition cursor-pointer"
                                            >
                                                <i className="fa-solid fa-pen text-xs"></i>
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    </main>
                </div>
            )}

            <ModalLocal
                aberto={modalLocal.aberto}
                modo={modalLocal.modo}
                valorInicial={
                    modalLocal.modo === "editar" && modalLocal.indice !== undefined
                        ? locaisEstoque[modalLocal.indice]?.tipo ?? ""
                        : ""
                }
                aoFechar={() => setModalLocal({aberto: false, modo: "adicionar"})}
                aoConfirmar={confirmarModalLocal}
            />

            <ModalRegistro
                aberto={modalRegistro.aberto}
                modo={modalRegistro.modo}
                locais={locaisEstoque}
                valorInicial={
                    modalRegistro.modo === "editar" &&
                    modalRegistro.indiceLocal !== undefined &&
                    modalRegistro.nomeProdutoOriginal !== undefined
                        ? {
                            indiceLocal: modalRegistro.indiceLocal,
                            nomeProduto: modalRegistro.nomeProdutoOriginal,
                            quantidade:
                                locaisEstoque[modalRegistro.indiceLocal]?.produtos[
                                    modalRegistro.nomeProdutoOriginal
                                ] ?? 0,
                            observacoes:
                                locaisEstoque[modalRegistro.indiceLocal]?.produtosMeta[
                                    modalRegistro.nomeProdutoOriginal
                                ]?.observacoes ?? "",
                        }
                        : undefined
                }
                aoFechar={() => setModalRegistro({aberto: false, modo: "adicionar"})}
                aoConfirmar={confirmarModalRegistro}
            />

            <ModalMensagem
                aberto={modalMensagem.aberto}
                tipo={modalMensagem.tipo}
                titulo={modalMensagem.titulo}
                mensagem={modalMensagem.mensagem}
                textoConfirmar={modalMensagem.textoConfirmar}
                destaquePerigo={modalMensagem.destaquePerigo}
                aoFechar={() => setModalMensagem((anterior) => ({...anterior, aberto: false}))}
                aoConfirmar={modalMensagem.aoConfirmar}
            />
        </>
    );
}
