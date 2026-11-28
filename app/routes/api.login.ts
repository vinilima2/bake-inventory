import { listarUsuarios, verificarPin } from "~/lib/dados.server";

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return Response.json({ sucesso: false, erro: "Método não permitido." }, { status: 405 });
  }

  try {
    const body = (await request.json()) as { pin?: unknown };
    const pin = typeof body.pin === "string" ? body.pin.trim() : "";

    if (!pin) {
      return Response.json({ sucesso: false, erro: "Informe o PIN para continuar." }, { status: 400 });
    }

    const usuarios = await listarUsuarios();
    const admin = usuarios.find(
      (u) => u.nome.trim().toLowerCase() === "administrador"
    );

    if (!admin) {
      return Response.json(
        { sucesso: false, erro: "Usuário Administrador não encontrado." },
        { status: 404 }
      );
    }

    const pinValido = await verificarPin(admin.id, pin);
    if (!pinValido) {
      return Response.json({ sucesso: false, erro: "PIN inválido." }, { status: 401 });
    }

    return Response.json({ sucesso: true, usuario: admin });
  } catch (erro) {
    console.error("Erro em POST /api/login:", erro);
    return Response.json(
      { sucesso: false, erro: "Erro ao validar PIN no servidor." },
      { status: 500 }
    );
  }
}
