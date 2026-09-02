import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type WorkspaceMemberRole = "manager" | "agent";

/**
 * Cria usuário Auth (e-mail já confirmado) e coloca no workspace do `ownerId`.
 * Usado pela Equipe (owner = quem chama) e pelo Super Admin (owner escolhido).
 * Não importar no cliente — só de handlers `*.functions.ts` / worker.
 */
export async function provisionWorkspaceMember(opts: {
  ownerId: string;
  email: string;
  password: string;
  fullName: string;
  role: WorkspaceMemberRole;
}): Promise<{ member_user_id: string }> {
  const email = opts.email.trim().toLowerCase();

  const { data: existing } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existing) {
    throw new Error("Já existe um usuário com este e-mail.");
  }

  const { data: created, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: opts.password,
    email_confirm: true,
    user_metadata: { full_name: opts.fullName },
  });
  if (authErr || !created.user) {
    const msg = authErr?.message || "Falha ao criar usuário.";
    if (/already|registered|exists/i.test(msg)) {
      throw new Error("Já existe um usuário com este e-mail.");
    }
    throw new Error(msg);
  }
  const newUserId = created.user.id;

  try {
    await supabaseAdmin.from("profiles").upsert({
      id: newUserId,
      email,
      full_name: opts.fullName,
    });

    await supabaseAdmin.from("user_roles").delete().eq("user_id", newUserId);
    await supabaseAdmin.from("user_roles").insert({
      user_id: newUserId,
      role: opts.role,
    });

    await supabaseAdmin.from("workspace_members").delete().eq("member_user_id", newUserId);
    const { error: memErr } = await supabaseAdmin.from("workspace_members").insert({
      workspace_owner_id: opts.ownerId,
      member_user_id: newUserId,
      active: true,
    });
    if (memErr) throw new Error(memErr.message);

    return { member_user_id: newUserId };
  } catch (e) {
    await supabaseAdmin.auth.admin.deleteUser(newUserId).catch(() => {});
    throw e;
  }
}
