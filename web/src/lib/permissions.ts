import type { Permission } from "@/lib/api/shapes";
export type { Permission };

const PERMISSIONS: Record<Permission, { title: string; detail: string }> = {
  "work:receive": {
    title: "Deliveries",
    detail: "Works you send from Illarin arrive in this app.",
  },
  "library:sync": {
    title: "Library",
    detail:
      "Illarin sees which works this app has and tells you when one has an update.",
  },
};

export const PERMISSION_ORDER = Object.keys(PERMISSIONS) as Permission[];

export const describePermission = (permission: Permission) =>
  PERMISSIONS[permission];

/** withPermission turns one permission on or off, keeping the set in Illarin's order. */
export function withPermission(
  granted: Permission[],
  permission: Permission,
  on: boolean,
): Permission[] {
  return PERMISSION_ORDER.filter((one) =>
    one === permission ? on : granted.includes(one),
  );
}
