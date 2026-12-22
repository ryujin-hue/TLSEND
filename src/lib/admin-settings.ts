import { rtdbRequest, type AdminContext } from "@/lib/firebase-rtdb";

export async function getAdminSettings(admin: AdminContext): Promise<Record<string, any>> {
  return (await rtdbRequest<Record<string, any>>(admin, `settings/${admin.uid}`, "GET")) ?? {};
}

export async function updateAdminSettings(admin: AdminContext, patch: Record<string, unknown>) {
  const current = await getAdminSettings(admin);
  const updated = { ...current, ...patch, updatedAt: new Date().toISOString() };
  await rtdbRequest(admin, `settings/${admin.uid}`, "PUT", updated);
  return updated;
}
