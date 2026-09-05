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

/**
 * Cria o DONO de um workspace novo (cadastro público está desligado).
 * O trigger de signup já põe manager + linha self em workspace_members;
 * aqui só garante profile e essa linha, sem anexar a outro tenant.
 */
export async function provisionWorkspaceOwner(opts: {
  email: string;
  password: string;
  fullName: string;
}): Promise<{ owner_user_id: string }> {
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
    const msg = authErr?.message || "Falha ao criar workspace.";
    if (/already|registered|exists/i.test(msg)) {
      throw new Error("Já existe um usuário com este e-mail.");
    }
    throw new Error(msg);
  }
  const ownerId = created.user.id;

  try {
    await supabaseAdmin.from("profiles").upsert({
      id: ownerId,
      email,
      full_name: opts.fullName,
      plan: "comecar",
      subscription_status: "comped",
      capabilities: {
        chat_whatsapp_qr: true,
        chat_whatsapp_cloud: true,
        chat_instagram: false,
        chat_messenger: false,
        publish_social: false,
        comment_to_dm: false,
        departments: false,
        rotation: false,
        meta_templates: false,
      },
    });

    await supabaseAdmin.from("user_roles").delete().eq("user_id", ownerId);
    const { error: roleErr } = await supabaseAdmin.from("user_roles").insert({
      user_id: ownerId,
      role: "manager",
    });
    if (roleErr) throw new Error(roleErr.message);

    const { error: memErr } = await supabaseAdmin.from("workspace_members").upsert(
      {
        workspace_owner_id: ownerId,
        member_user_id: ownerId,
        active: true,
      },
      { onConflict: "workspace_owner_id,member_user_id" },
    );
    if (memErr) throw new Error(memErr.message);

    return { owner_user_id: ownerId };
  } catch (e) {
    await supabaseAdmin.auth.admin.deleteUser(ownerId).catch(() => {});
    throw e;
  }
}
