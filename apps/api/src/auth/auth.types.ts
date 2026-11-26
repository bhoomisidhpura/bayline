export type AuthUser = {
    id: string;
    tenantId: string;
    email: string;
    firstName: string;
    lastName: string;
    roles: string[];
    permissions: string[];
  };
  
  export type AuthedRequest = {
    headers: Record<string, string | string[] | undefined>;
    user?: AuthUser;
  };