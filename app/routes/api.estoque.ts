import {
  estoques,
  locais,
  produtos,
  removerLocal,
  removerProduto,
} from "~/lib/dados.server";
import type { IdsPilha, ItemPilha } from "~/services/pilha-service";

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const idUsuario = url.searchParams.get("idUsuario");

  if (!idUsuario) {
    return Response.json({ erro: "idUsuario é obrigatório." }, { status: 400 });
  }

  try {
    const listaEstoques = await estoques.listarPor("id_usuario", idUsuario);
    let estoqueAtual = listaEstoques[0];

    if (!estoqueAtual) {
      estoqueAtual = await estoques.criar({
        nome: "Estoque Principal",
        id_usuario: idUsuario,
      });
    }

    const listaLocais = await locais.listarPor("id_estoque", estoqueAtual.id);
    const produtosPorLocal = await Promise.all(
      listaLocais.map((local) => produtos.listarPor("id_local_armazenamento", local.id))
    );

    return Response.json({
      estoqueId: estoqueAtual.id,
      locais: listaLocais,
      produtos: produtosPorLocal.flat(),
    });
  } catch (erro) {
    console.error("Erro em GET /api/estoque:", erro);
    return Response.json({ erro: "Erro ao carregar estoque do servidor." }, { status: 500 });
  }
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return Response.json({ sucesso: false, erro: "Método não permitido." }, { status: 405 });
  }

  try {
    const body = (await request.json()) as { pilha?: ItemPilha[] };
    const pilha = Array.isArray(body.pilha) ? body.pilha : [];

    const idsLocais = new Map<string, string>();
    const idsProdutos = new Map<string, string>();

    for (const item of pilha) {
      if (item.entidade === "LocalArmazenamento") {
        if (item.acao === "criar") {
          const criado = await locais.criar(item.estado.dados);
          idsLocais.set(item.estado.idTemporario, criado.id);
        } else if (item.acao === "editar") {
          const idReal = idsLocais.get(item.estado.id) ?? item.estado.id;
          await locais.atualizar(idReal, item.estado.dados);
        } else if (item.acao === "excluir") {
          const idReal = idsLocais.get(item.estado.id) ?? item.estado.id;
          await removerLocal(idReal);
        }
      } else if (item.entidade === "Produto") {
        if (item.acao === "criar") {
          const idLocalReal =
            idsLocais.get(item.estado.dados.id_local_armazenamento) ??
            item.estado.dados.id_local_armazenamento;
          const criado = await produtos.criar({
            ...item.estado.dados,
            id_local_armazenamento: idLocalReal,
          });
          idsProdutos.set(item.estado.idTemporario, criado.id);
        } else if (item.acao === "editar") {
          const idReal = idsProdutos.get(item.estado.id) ?? item.estado.id;
          const dados = { ...item.estado.dados };
          if (dados.id_local_armazenamento !== undefined) {
            dados.id_local_armazenamento =
              idsLocais.get(dados.id_local_armazenamento) ??
              dados.id_local_armazenamento;
          }
          await produtos.atualizar(idReal, dados);
        } else if (item.acao === "excluir") {
          const idReal = idsProdutos.get(item.estado.id) ?? item.estado.id;
          await removerProduto(idReal);
        }
      }
    }

    const idsCriados: IdsPilha = {
      Produto: Object.fromEntries(idsProdutos),
      LocalArmazenamento: Object.fromEntries(idsLocais),
      Estoque: {},
      Usuario: {},
    };

    return Response.json({
      sucesso: true,
      processadas: pilha.length,
      idsCriados,
    });
  } catch (erro) {
    console.error("Erro em POST /api/estoque:", erro);
    return Response.json(
      {
        sucesso: false,
        erro: erro instanceof Error ? erro.message : "Erro ao salvar alterações.",
      },
      { status: 500 }
    );
  }
}
