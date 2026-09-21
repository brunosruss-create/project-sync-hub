import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Cadastro público com e-mail confirmado na hora (mesmo fluxo que OAuth → Stripe). */
export async function registerPublicOwnerSignup(opts: {
  email: string;
  password: string;
  fullName: string;
}): Promise<void> {
  const email = opts.email.trim().toLowerCase();
  const fullName = opts.fullName.trim();
  if (!fullName) throw new Error("Informe seu nome.");
  if (opts.password.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");

  const { data: existingProfile } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existingProfile) {
    throw new Error("Já existe um usuário com este e-mail.");
  }

  const { data: created, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: opts.password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (authErr || !created.user) {
    const msg = authErr?.message || "Falha ao criar conta.";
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
      full_name: fullName,
    });
  } catch (e) {
    await supabaseAdmin.auth.admin.deleteUser(ownerId).catch(() => {});
    throw e;
  }
}
