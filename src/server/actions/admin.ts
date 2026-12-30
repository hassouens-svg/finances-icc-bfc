"use server";
import { z } from "zod";
import { ID, Query, AppwriteException } from "@/lib/sb/compat";
import { adminClient, DATABASE_ID } from "@/lib/appwrite/server";
import { requireContext, assertRegional, assertChurchCreator, assertManage, assertTeam, ForbiddenError } from "../context";
import { grantAccount, rolesFromForm, setMembership, addGeneralTreasurer, addMotherRole, generalTreasurers, MAX_GENERAL_TREASURERS } from "../team";
import { run, UserError, formToObject } from "../action";
import { insert, patch, audit, permsFor, adminGet, adminList, regionPermissions, revalidateApp } from "../data";
import { issuePasswordToken, randomToken } from "../tokens";
import { sendEmail, emailLayout } from "../notify";
import { saveLogo } from "../logo";
import { zText, zOptText, zBool, zId, zEmail, zOptCents, zDate, zCents } from "@/lib/zod";
import { MOTHER_TEAM_ID, REGION, GENERAL_TREASURER_ROLE, PRINCIPAL_PASTOR_ROLE } from "@/lib/schema";
import type { ActionResult } from "@/lib/action-types";
import type { Church } from "@/lib/types";

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

// ---------------- Villes ----------------
export async function saveCityAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    assertChurchCreator(ctx);
    const d = z.object({ id: zId(), name: zText("Le nom de la ville", 120), region: zOptText(120) }).parse(formToObject(fd));
    const { db } = adminClient();
    if (d.id) {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: "cities", rowId: d.id, data: { name: d.name, region: d.region } });
    } else {
      const row = await db.createRow({ databaseId: DATABASE_ID, tableId: "cities", rowId: ID.unique(), data: { name: d.name, region: d.region ?? "Bourgogne-Franche-Comté" }, permissions: regionPermissions() });
      await audit(ctx, REGION, "create", "city", row.$id, `Ville créée : ${d.name}`, null, d);
    }
    revalidateApp({ ref: true });
    return { ok: true, message: d.id ? "Ville modifiée." : "Ville créée." };
  });
}

// ---------------- Églises ----------------
const churchSchema = z.object({
  id: zId(),
  name: zText("Le nom de l'église", 160),
  cityName: zText("La ville", 120),
  address: zOptText(400),
  pastorName: zOptText(160),
  refPrefix: z.string().trim().toUpperCase().regex(/^[A-Z]{2,5}$/, "Le préfixe doit faire 2 à 5 lettres (ex. BES)."),
  isMother: zBool(),
  allowLocalLists: zBool(),
  depositsViaMother: zBool(),
});

export async function saveChurchAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    assertChurchCreator(ctx);
    const d = churchSchema.parse(formToObject(fd));
    if (d.isMother && !ctx.isSuperAdmin) throw new ForbiddenError("Seul le super administrateur peut désigner l'église mère.");
    const { db, teams } = adminClient();
    const mother = ctx.allChurches.find((c) => c.isMother);
    // Ville : retrouvée par son nom, sinon créée automatiquement (une étape de moins)
    let city = ctx.cities.find((c) => c.name.trim().toLowerCase() === d.cityName.trim().toLowerCase());
    if (!city) {
      const row = await db.createRow({ databaseId: DATABASE_ID, tableId: "cities", rowId: ID.unique(), data: { name: d.cityName.trim(), region: "Bourgogne-Franche-Comté" }, permissions: regionPermissions() });
      city = row as unknown as typeof ctx.cities[number];
      await audit(ctx, REGION, "create", "city", row.$id, `Ville créée : ${d.cityName}`);
    }
    const cityId = city.$id;

    if (d.id) {
      const before = await adminGet<Church>("churches", d.id);
      if (!before) throw new UserError("Église introuvable.");
      const isMother = ctx.isSuperAdmin ? d.isMother : before.isMother;
      await db.updateRow({
        databaseId: DATABASE_ID, tableId: "churches", rowId: d.id,
        data: { name: d.name, cityId, address: d.address, pastorName: d.pastorName, refPrefix: d.refPrefix, isMother, allowLocalLists: d.allowLocalLists, depositsViaMother: isMother ? false : d.depositsViaMother, parentChurchId: isMother ? null : mother && mother.$id !== d.id ? mother.$id : before.parentChurchId },
      });
      if (isMother && !before.isMother) await setMotherFlags(d.id);
      const logo = fd.get("logo");
      if (logo instanceof File && logo.size > 0) await patch("churches", d.id, { logoFileId: await saveLogo(logo, before.logoFileId) });
      try { await teams.updateName({ teamId: before.teamId, name: d.name }); } catch {}
      await audit(ctx, d.id, "update", "church", d.id, `Église modifiée : ${d.name}`, before, d);
      revalidateApp({ ref: true });
      return { ok: true, message: "Église modifiée." };
    }

    // Accès de l'église : obligatoires à la création, vérifiés AVANT de créer quoi que ce soit
    const raw = formToObject(fd);
    const person = (p: string, label: string) => z.object({
      [`${p}Name`]: zText(label, 160),
      [`${p}Email`]: zEmail().transform((v) => v.toLowerCase()),
      [`${p}Password`]: z.string({ error: "Choisissez un mot de passe." }).min(10, "Le mot de passe doit faire 10 caractères minimum."),
    });
    type Acc = { name: string; email: string; password: string };
    const pick = (p: string): Acc => { const o = person(p, p === "pastor" ? "Le nom du pasteur" : "Le nom du trésorier").parse(raw) as Record<string, string>; return { name: o[`${p}Name`]!, email: o[`${p}Email`]!, password: o[`${p}Password`]! }; };
    const filled = (p: string) => !!String(raw[`${p}Email`] ?? "").trim();
    // Chaque église : son pasteur (voit tout, informé, ne valide rien).
    // Église mère : 1 ou 2 trésoriers généraux (même rang) ; autre église : son trésorier, facultatif.
    const pastor = pick("pastor");
    const treasurers: Acc[] = d.isMother ? [pick("tg1"), ...(filled("tg2") ? [pick("tg2")] : [])] : filled("tr") ? [pick("tr")] : [];
    const emails = [pastor.email, ...treasurers.map((t) => t.email)];
    if (new Set(emails).size !== emails.length) throw new UserError("Chaque compte doit avoir son propre email.");
    if (d.isMother && (await generalTreasurers()).length + treasurers.length > MAX_GENERAL_TREASURERS) throw new UserError(`${MAX_GENERAL_TREASURERS} trésoriers généraux au plus : retirez-en un dans Utilisateurs.`);
    if (!d.pastorName) d.pastorName = pastor.name;
    if (ctx.allChurches.some((c) => c.refPrefix === d.refPrefix)) throw new UserError(`Le préfixe ${d.refPrefix} est déjà utilisé par une autre église : choisissez-en un autre.`);
    let slug = slugify(d.name) || "eglise";
    if (ctx.allChurches.some((c) => c.slug === slug)) slug = `${slug}-${randomToken(3).toLowerCase()}`;
    const teamId = `church-${slug}`.slice(0, 36);
    await teams.create({ teamId, name: d.name, roles: ["treasurer", "pastor", "reader", "counter"] });
    const id = ID.unique();
    await db.createRow({
      databaseId: DATABASE_ID, tableId: "churches", rowId: id,
      data: {
        name: d.name, slug, cityId, address: d.address, pastorName: d.pastorName, refPrefix: d.refPrefix, isMother: d.isMother, depositsViaMother: d.isMother ? false : d.depositsViaMother,
        parentChurchId: d.isMother ? null : mother?.$id ?? null, teamId, active: true, allowLocalLists: d.allowLocalLists,
      },
      permissions: regionPermissions(),
    });
    if (d.isMother) await setMotherFlags(id);
    const logo = fd.get("logo");
    if (logo instanceof File && logo.size > 0) await patch("churches", id, { logoFileId: await saveLogo(logo) });
    await audit(ctx, id, "create", "church", id, `Église créée : ${d.name}`, null, d);
    revalidateApp({ ref: true });
    // Comptes créés avec l'église : pasteur (lecture, informé) puis trésorier(s), qui gèrent l'église
    const church = { $id: id, name: d.name, teamId } as Church;
    const p = await grantAccount({ email: pastor.email, name: pastor.name, password: pastor.password, church, churchRoles: ["pastor"] });
    if (d.isMother) await addMotherRole(p.userId, PRINCIPAL_PASTOR_ROLE);
    await audit(ctx, id, "invite", "user", p.userId, `Accès créé : ${pastor.email} (${d.isMother ? "pasteur principal" : "pasteur"})`);
    for (const a of treasurers) {
      const r = await grantAccount({ email: a.email, name: a.name, password: a.password, church, churchRoles: ["admin"] });
      if (d.isMother) await addGeneralTreasurer(r.userId);
      await audit(ctx, id, "invite", "user", r.userId, `Accès créé : ${a.email} (${d.isMother ? "trésorier général" : "trésorier"})`);
    }
    revalidateApp({ ref: true });
    const n = treasurers.length;
    return {
      ok: true,
      message: d.isMother
        ? `Église mère « ${d.name} » créée : pasteur et ${n === 2 ? "2 trésoriers généraux" : "trésorier général"}.`
        : `Église « ${d.name} » créée : pasteur${n ? " et trésorier" : ""}.`,
      redirect: `/app/admin/eglises/${id}`,
    };
  });
}

async function setMotherFlags(motherId: string) {
  const { db } = adminClient();
  const all = await adminList<Church>("churches", []);
  for (const c of all) {
    if (c.$id === motherId) continue;
    await db.updateRow({ databaseId: DATABASE_ID, tableId: "churches", rowId: c.$id, data: { isMother: false, parentChurchId: motherId } });
  }
}

export async function toggleChurchActiveAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    assertRegional(ctx);
    const id = String(fd.get("id"));
    const c = await adminGet<Church>("churches", id);
    if (!c) throw new UserError("Église introuvable.");
    if (c.isMother && c.active) throw new UserError("L'église mère ne peut pas être archivée.");
    await patch("churches", id, { active: !c.active });
    await audit(ctx, id, c.active ? "archive" : "restore", "church", id, `${c.active ? "Archivage" : "Réactivation"} : ${c.name}`);
    revalidateApp({ ref: true });
    return { ok: true, message: c.active ? "Église archivée." : "Église réactivée." };
  });
}

/**
 * Suppression définitive d'une église (données, fichiers, équipe, comptes rattachés à elle seule).
 * Super admin : toute église. Église mère : ses églises rattachées, jamais l'église mère elle-même.
 */
export async function deleteChurchAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    assertRegional(ctx);
    const id = String(fd.get("id"));
    const c = await adminGet<Church>("churches", id);
    if (!c) throw new UserError("Église introuvable.");
    if (c.isMother && !ctx.isSuperAdmin) throw new ForbiddenError("L'église mère ne peut pas se supprimer elle-même : seul le super administrateur le peut.");
    if (String(fd.get("confirm") ?? "").trim().toLowerCase() !== c.name.trim().toLowerCase()) throw new UserError("Recopiez exactement le nom de l'église pour confirmer.");
    const { purgeChurch } = await import("../purge");
    const r = await purgeChurch(c, ctx.user.id);
    await audit(ctx, REGION, "delete", "church", id, `Église supprimée définitivement : ${c.name} (${r.rows} élément(s), ${r.files} fichier(s), ${r.users} compte(s))`);
    revalidateApp({ ref: true });
    return { ok: true, message: `Église « ${c.name} » supprimée définitivement.`, redirect: "/app/admin/eglises" };
  });
}

// ---------------- Utilisateurs ----------------
const inviteSchema = z.object({
  email: zEmail().transform((v) => v.toLowerCase()),
  name: zText("Le nom", 160),
  churchId: z.string().optional(),
  password: z.union([z.literal(""), z.string().min(10, "Le mot de passe doit faire 10 caractères minimum.")]).optional(),
});

/** Création d'un compte avec ses droits. Le responsable d'une église crée l'équipe de son église. */
export async function inviteUserAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const raw = formToObject(fd);
    const d = inviteSchema.parse(raw);
    const motherAdmin = raw.motherAdmin === "on";
    const superAdmin = raw.superAdmin === "on";
    if (superAdmin && !ctx.isSuperAdmin) throw new ForbiddenError("Seul un super administrateur peut en créer un autre.");
    if (motherAdmin) assertRegional(ctx);
    const church = d.churchId ? ctx.allChurches.find((c) => c.$id === d.churchId) ?? null : null;
    const churchRoles = church ? rolesFromForm(raw) : [];
    if (church) assertTeam(ctx, church.$id);
    else if (!motherAdmin && !superAdmin) throw new UserError("Choisissez une église.");
    if (church && !churchRoles.length && !motherAdmin && !superAdmin) throw new UserError("Choisissez les droits de la personne.");
    const r = await grantAccount({ email: d.email, name: d.name, password: d.password || null, church, churchRoles, motherAdmin, superAdmin });
    await audit(ctx, church?.$id ?? REGION, "invite", "user", r.userId, `Compte ${d.email} : ${[...churchRoles, motherAdmin ? "admin église mère" : "", superAdmin ? "super admin" : ""].filter(Boolean).join(", ")}`);
    revalidateApp({ ref: true });
    return {
      ok: true,
      message: d.password ? "Compte créé : la personne peut se connecter avec ce mot de passe." : r.isNew ? "Compte créé : envoyez-lui le lien d'invitation." : "Accès ajoutés à la personne (compte existant).",
      data: r.link ? { link: r.link } : undefined,
    };
  });
}

/** Modifie les droits d'un membre dans une église (ou retire son accès). */
export async function updateMemberRolesAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const raw = formToObject(fd);
    const d = z.object({ teamId: z.string(), userId: z.string() }).parse(raw);
    const { teams } = adminClient();
    if (d.teamId === MOTHER_TEAM_ID) {
      assertRegional(ctx);
      if (d.userId === ctx.user.id && !ctx.isSuperAdmin) throw new UserError("Vous ne pouvez pas retirer votre propre accès église mère.");
      const { teams: t } = adminClient();
      const cur = (await t.listMemberships({ teamId: MOTHER_TEAM_ID, queries: [Query.equal("userId", d.userId), Query.limit(1)] })).memberships[0];
      const keepTg = (cur?.roles ?? []).filter((r) => r === GENERAL_TREASURER_ROLE || r === PRINCIPAL_PASTOR_ROLE);
      await setMembership(MOTHER_TEAM_ID, d.userId, [...(raw.motherAdmin === "on" ? ["admin"] : []), ...keepTg]);
      await audit(ctx, REGION, "update", "membership", d.userId, raw.motherAdmin === "on" ? "Accès église mère accordé" : "Accès église mère retiré");
      revalidateApp({ ref: true });
      return { ok: true, message: "Accès église mère mis à jour." };
    }
    const church = ctx.allChurches.find((c) => c.teamId === d.teamId);
    if (!church) throw new UserError("Église introuvable.");
    assertTeam(ctx, church.$id);
    if (d.userId === ctx.user.id && !ctx.isRegional) throw new UserError("Vous ne pouvez pas modifier vos propres droits : demandez à l'église mère.");
    const roles = rolesFromForm(raw);
    await setMembership(d.teamId, d.userId, roles);
    void teams;
    await audit(ctx, church.$id, "update", "membership", d.userId, roles.length ? `Droits modifiés : ${roles.join(", ")}` : "Accès retiré");
    revalidateApp({ ref: true });
    return { ok: true, message: roles.length ? "Droits mis à jour." : "Accès retiré." };
  });
}

export async function toggleUserAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    assertRegional(ctx);
    const userId = String(fd.get("userId"));
    if (userId === ctx.user.id) throw new UserError("Vous ne pouvez pas désactiver votre propre compte.");
    const { users } = adminClient();
    const u = await users.get({ userId });
    if (u.labels?.includes("superadmin") && !ctx.isSuperAdmin) throw new ForbiddenError();
    await users.updateStatus({ userId, status: !u.status });
    if (u.status) await users.deleteSessions({ userId });
    await audit(ctx, REGION, u.status ? "disable" : "enable", "user", userId, `${u.status ? "Désactivation" : "Réactivation"} de ${u.email}`);
    revalidateApp({ ref: true });
    return { ok: true, message: u.status ? "Utilisateur désactivé." : "Utilisateur réactivé." };
  });
}

/**
 * Suppression définitive d'un compte. Super admin : tout compte sauf le sien.
 * Église mère : tout compte sauf le sien et ceux des super admins.
 */
export async function deleteUserAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    assertRegional(ctx);
    const userId = String(fd.get("userId"));
    if (userId === ctx.user.id) throw new UserError("Vous ne pouvez pas supprimer votre propre compte.");
    const { users } = adminClient();
    const u = await users.get({ userId });
    if (u.labels?.includes("superadmin") && !ctx.isSuperAdmin) throw new ForbiddenError("Seul le super administrateur peut supprimer ce compte.");
    if (String(fd.get("confirm") ?? "").trim().toLowerCase() !== u.email.toLowerCase()) throw new UserError("Recopiez exactement l'email du compte pour confirmer.");
    await users.delete({ userId });
    await audit(ctx, REGION, "delete", "user", userId, `Compte supprimé définitivement : ${u.email}`);
    revalidateApp({ ref: true });
    return { ok: true, message: `Compte ${u.email} supprimé.` };
  });
}

export async function resendInviteAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const userId = String(fd.get("userId"));
    if (!ctx.isRegional) {
      const ms = (await adminClient().users.listMemberships({ userId })).memberships;
      if (!ms.some((m) => ctx.allChurches.some((c) => c.teamId === m.teamId && ctx.access[c.$id]?.admin))) throw new ForbiddenError();
    }
    const { users } = adminClient();
    const u = await users.get({ userId });
    const link = await issuePasswordToken(userId, "invite");
    await sendEmail({ to: u.email, subject: "Votre accès à ICC BFC Finance", html: emailLayout("Activez votre compte", `<p>Bonjour ${u.name},</p><p>Voici un nouveau lien pour choisir votre mot de passe.</p>`, { label: "Choisir mon mot de passe", url: link }) });
    return { ok: true, message: "Nouveau lien généré.", data: { link } };
  });
}

// ---------------- Départements ----------------
export async function saveDepartmentAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const d = z.object({
      id: zId(), churchId: z.string().min(1), name: zText("Le nom", 120), leaderName: zOptText(160),
      leaderEmail: z.union([z.literal(""), zEmail()]).optional().transform((v) => v || null), annualBudget: zOptCents(),
    }).parse(formToObject(fd));
    assertManage(ctx, d.churchId, "parametres");
    const data = { name: d.name, leaderName: d.leaderName, leaderEmail: d.leaderEmail, annualBudgetCents: d.annualBudget };
    if (d.id) {
      const before = await adminGet<{ $id: string; $createdAt: string; $updatedAt: string; churchId: string }>("departments", d.id);
      if (!before || before.churchId !== d.churchId) throw new ForbiddenError();
      await patch("departments", d.id, data);
      await audit(ctx, d.churchId, "update", "department", d.id, `Département modifié : ${d.name}`, before, data);
    } else {
      const row = await insert("departments", d.churchId, { ...data, createdBy: ctx.user.id });
      await audit(ctx, d.churchId, "create", "department", row.$id, `Département créé : ${d.name}`, null, data);
    }
    revalidateApp({ ref: true });
    return { ok: true, message: "Département enregistré." };
  });
}

export async function archiveRowAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const table = String(fd.get("table"));
    if (!["departments", "list_items", "bank_accounts", "approval_workflows", "projects", "recurring_charges"].includes(table)) throw new ForbiddenError();
    const id = String(fd.get("id"));
    const row = await adminGet<{ $id: string; $createdAt: string; $updatedAt: string; churchId: string; archived: boolean; name?: string; label?: string }>(table, id);
    if (!row) throw new UserError("Élément introuvable.");
    if (row.churchId === REGION) assertRegional(ctx);
    else assertManage(ctx, row.churchId, "parametres");
    await patch(table, id, { archived: !row.archived });
    await audit(ctx, row.churchId, row.archived ? "restore" : "archive", table, id, `${row.archived ? "Restauration" : "Archivage"} : ${row.name ?? row.label ?? id}`);
    revalidateApp({ ref: true });
    return { ok: true, message: row.archived ? "Élément restauré." : "Élément archivé." };
  });
}

// ---------------- Listes configurables ----------------
export async function saveListItemAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const d = z.object({
      id: zId(), churchId: z.string().min(1), kind: z.enum(["expense_category", "donation_type", "cr_request_type", "service"]),
      name: zText("Le nom", 120), code: zOptText(30), isTithe: zBool(), sortOrder: z.coerce.number().int().default(0),
    }).parse(formToObject(fd));
    if (d.churchId === REGION) assertRegional(ctx);
    else {
      assertManage(ctx, d.churchId, "parametres");
      const church = ctx.allChurches.find((c) => c.$id === d.churchId);
      if (!ctx.isRegional && !church?.allowLocalLists) throw new ForbiddenError("L'église mère n'autorise pas les listes locales pour cette église.");
    }
    const data = { kind: d.kind, name: d.name, code: d.code, isTithe: d.isTithe, sortOrder: d.sortOrder };
    if (d.id) await patch("list_items", d.id, data);
    else await insert("list_items", d.churchId, { ...data, createdBy: ctx.user.id }, { permissions: d.churchId === REGION ? regionPermissions() : await permsFor(d.churchId) });
    await audit(ctx, d.churchId, d.id ? "update" : "create", "list_item", d.id, `Liste ${d.kind} : ${d.name}`, null, data);
    revalidateApp({ ref: true });
    return { ok: true, message: "Élément enregistré." };
  });
}

// ---------------- Comptes bancaires ----------------
export async function saveBankAccountAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const d = z.object({
      id: zId(), churchId: z.string().min(1), label: zText("Le libellé", 120), bankName: zOptText(120),
      ibanLast4: z.string().trim().regex(/^(\d{4})?$/, "Indiquez seulement les 4 derniers chiffres.").optional(),
      openingBalance: zOptCents(), openingDate: zDate("La date d'ouverture"),
    }).parse(formToObject(fd));
    assertManage(ctx, d.churchId, "parametres");
    const data = { label: d.label, bankName: d.bankName, ibanMasked: d.ibanLast4 ? `•••• ${d.ibanLast4}` : null, openingBalanceCents: d.openingBalance ?? 0, openingDate: d.openingDate };
    if (d.id) await patch("bank_accounts", d.id, data);
    else await insert("bank_accounts", d.churchId, { ...data, createdBy: ctx.user.id });
    await audit(ctx, d.churchId, d.id ? "update" : "create", "bank_account", d.id, `Compte bancaire : ${d.label}`, null, data);
    revalidateApp({ ref: true });
    return { ok: true, message: "Compte enregistré." };
  });
}

// ---------------- Workflows de validation ----------------
export async function saveWorkflowAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    assertRegional(ctx);
    const raw = formToObject(fd);
    const d = z.object({
      id: zId(), churchId: z.string().min(1), name: zText("Le nom", 120), min: zOptCents(), max: zOptCents(),
      stepRoles: z.array(z.enum(["general_treasurer", "treasurer", "pastor", "mother_admin"])).min(1, "Ajoutez au moins une étape."),
      stepDelays: z.array(z.coerce.number().int().min(1).max(720)).default([]),
      categoryIds: z.array(z.string()).default([]), priority: z.coerce.number().int().default(0),
    }).parse({ ...raw, stepRoles: raw.stepRoles ?? [], stepDelays: raw.stepDelays ?? [], categoryIds: raw.categoryIds ?? [] });
    if (d.max != null && d.min != null && d.max <= d.min) throw new UserError("Le montant maximum doit être supérieur au minimum.");
    const data = {
      name: d.name, minCents: d.min ?? 0, maxCents: d.max, stepRoles: d.stepRoles, stepDelaysHours: d.stepRoles.map((_, i) => d.stepDelays[i] ?? 72),
      categoryIds: d.categoryIds.filter(Boolean), priority: d.priority, active: true,
    };
    const perms = d.churchId === REGION ? regionPermissions() : await permsFor(d.churchId, "base");
    if (d.id) await patch("approval_workflows", d.id, data);
    else await insert("approval_workflows", d.churchId, { ...data, createdBy: ctx.user.id }, { permissions: perms });
    await audit(ctx, d.churchId, d.id ? "update" : "create", "workflow", d.id, `Workflow : ${d.name}`, null, data);
    revalidateApp({ ref: true });
    return { ok: true, message: "Règle de validation enregistrée." };
  });
}

// ---------------- Liens publics ----------------
export async function createPublicLinkAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const d = z.object({
      churchId: z.string().min(1), kind: z.enum(["funding", "reimbursement"]), departmentId: zId(), label: zOptText(160),
      expiresAt: z.string().optional().transform((v) => (v ? new Date(`${v}T23:59:59Z`).toISOString() : null)),
    }).parse(formToObject(fd));
    assertManage(ctx, d.churchId, "parametres");
    const row = await insert("public_links", d.churchId, { ...d, token: randomToken(18), active: true, createdBy: ctx.user.id });
    await audit(ctx, d.churchId, "create", "public_link", row.$id, `Lien public créé (${d.kind})`);
    revalidateApp({ ref: true });
    return { ok: true, message: "Lien créé." };
  });
}

export async function togglePublicLinkAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const id = String(fd.get("id"));
    const row = await adminGet<{ $id: string; $createdAt: string; $updatedAt: string; churchId: string; active: boolean }>("public_links", id);
    if (!row) throw new UserError("Lien introuvable.");
    assertManage(ctx, row.churchId, "parametres");
    await patch("public_links", id, { active: !row.active });
    await audit(ctx, row.churchId, "update", "public_link", id, row.active ? "Lien désactivé" : "Lien activé");
    revalidateApp({ ref: true });
    return { ok: true, message: row.active ? "Lien désactivé." : "Lien activé." };
  });
}

// ---------------- Paramètres ----------------
export async function saveSettingsAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    assertRegional(ctx);
    const d = z.object({
      crPendingDays: z.coerce.number().int().min(1).max(365),
      cashMax: zCents("Le plafond de caisse"),
      cashMaxDays: z.coerce.number().int().min(1).max(90),
      noOfferingDays: z.coerce.number().int().min(1).max(90),
      fiscalReceipts: zBool(),
      donorRetentionYears: z.coerce.number().int().min(1).max(30),
      depositDueDay: z.coerce.number().int().min(1).max(28),
      reimbReceiptRequired: zBool(),
      needsReminder: zBool(),
    }).parse(formToObject(fd));
    const values: Record<string, unknown> = {
      crPendingDays: d.crPendingDays, cashMaxCents: d.cashMax, cashMaxDays: d.cashMaxDays, noOfferingDays: d.noOfferingDays,
      fiscalReceipts: d.fiscalReceipts, donorRetentionYears: d.donorRetentionYears,
      depositDueDay: d.depositDueDay, reimbReceiptRequired: d.reimbReceiptRequired, needsReminder: d.needsReminder,
    };
    const { db } = adminClient();
    for (const [key, value] of Object.entries(values)) {
      const rowId = `global_${key}`.slice(0, 36);
      try {
        await db.upsertRow({ databaseId: DATABASE_ID, tableId: "settings", rowId, data: { scope: "global", key, valueJson: JSON.stringify(value) }, permissions: regionPermissions() });
      } catch (e) {
        if (e instanceof AppwriteException) throw e;
      }
    }
    await audit(ctx, REGION, "update", "settings", null, "Paramètres d'alerte modifiés", null, values);
    revalidateApp({ ref: true });
    return { ok: true, message: "Paramètres enregistrés." };
  });
}

export async function toggleSuperAdminAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    if (!ctx.isSuperAdmin) throw new ForbiddenError("Réservé au super administrateur.");
    const userId = String(fd.get("userId"));
    if (userId === ctx.user.id) throw new UserError("Vous ne pouvez pas retirer vos propres droits.");
    const { users } = adminClient();
    const u = await users.get({ userId });
    const has = u.labels?.includes("superadmin");
    await users.updateLabels({ userId, labels: has ? (u.labels ?? []).filter((l) => l !== "superadmin") : [...(u.labels ?? []), "superadmin"] });
    await audit(ctx, REGION, "update", "user", userId, `${has ? "Retrait" : "Attribution"} du rôle super administrateur : ${u.email}`);
    revalidateApp({ ref: true });
    return { ok: true, message: has ? "Droits super administrateur retirés." : "Droits super administrateur accordés." };
  });
}

/** Désigne (ou retire) le trésorier général : il valide les dépenses de toutes les églises. Réservé au super admin. */
export async function toggleGeneralTreasurerAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    if (!ctx.isSuperAdmin) throw new ForbiddenError("Seul le super administrateur désigne le trésorier général.");
    const userId = String(fd.get("userId"));
    const { users, teams } = adminClient();
    const u = await users.get({ userId });
    const cur = (await teams.listMemberships({ teamId: MOTHER_TEAM_ID, queries: [Query.equal("userId", userId), Query.limit(1)] })).memberships[0];
    const roles = cur?.roles ?? [];
    const has = roles.includes(GENERAL_TREASURER_ROLE);
    if (has) await setMembership(MOTHER_TEAM_ID, userId, roles.filter((r) => r !== GENERAL_TREASURER_ROLE));
    else await addGeneralTreasurer(userId);
    await audit(ctx, REGION, "update", "user", userId, `${has ? "Retrait" : "Désignation"} du trésorier général : ${u.email}`);
    revalidateApp({ ref: true });
    return { ok: true, message: has ? `${u.name || u.email} n'est plus trésorier général.` : `${u.name || u.email} est désigné trésorier général : il valide les dépenses de toutes les églises.` };
  });
}

/** Crée en un clic le lien public général (besoins ou remboursements) d'une église, s'il n'existe pas. */
export async function quickPublicLinkAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const churchId = String(fd.get("churchId"));
    const kind = z.enum(["funding", "reimbursement"]).parse(fd.get("kind"));
    assertManage(ctx, churchId, "parametres");
    const existing = await adminList<{ $id: string; $createdAt: string; $updatedAt: string; active: boolean; departmentId?: string | null }>("public_links", [Query.equal("churchId", churchId), Query.equal("kind", kind)]);
    const general = existing.find((l) => !l.departmentId);
    if (general) {
      if (!general.active) await patch("public_links", general.$id, { active: true });
    } else {
      const row = await insert("public_links", churchId, { kind, departmentId: null, token: randomToken(18), label: kind === "funding" ? "Besoins des départements" : "Remboursements", active: true, createdBy: ctx.user.id });
      await audit(ctx, churchId, "create", "public_link", row.$id, `Lien public créé (${kind})`);
    }
    revalidateApp({ ref: true });
    return { ok: true, message: "Lien prêt : copiez-le ou partagez-le." };
  });
}

/** Ajoute en un clic les départements les plus courants (ceux qui existent déjà sont ignorés). */
export async function defaultDepartmentsAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const churchId = String(fd.get("churchId"));
    assertManage(ctx, churchId, "parametres");
    const names = ["Louange", "Accueil", "Jeunesse", "Enfants", "Médias", "Intercession", "Évangélisation", "Protocole", "Social"];
    const existing = new Set((await adminList<{ $id: string; $createdAt: string; $updatedAt: string; name: string }>("departments", [Query.equal("churchId", churchId)])).map((d) => d.name.toLowerCase()));
    let n = 0;
    for (const name of names) if (!existing.has(name.toLowerCase())) { await insert("departments", churchId, { name, createdBy: ctx.user.id }); n++; }
    await audit(ctx, churchId, "create", "department", null, `${n} départements standards ajoutés`);
    revalidateApp({ ref: true });
    return { ok: true, message: n ? `${n} départements ajoutés. Renommez ou archivez ceux qui ne servent pas.` : "Les départements standards existent déjà." };
  });
}
