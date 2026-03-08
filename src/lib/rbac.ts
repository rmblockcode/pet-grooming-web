import { UserRole } from "@/types/domain";

const routePermissions: Record<string, UserRole[]> = {
  "/client": ["client"],
  "/groomer": ["groomer"],
  "/admin": ["admin", "reporter"],
};

export function canAccessRoute(pathname: string, role: UserRole) {
  const section = Object.keys(routePermissions).find((prefix) => pathname.startsWith(prefix));
  if (!section) {
    return true;
  }
  return routePermissions[section].includes(role);
}
