import type { AuthConfig } from "convex/server";

const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN?.trim();

const authConfig = issuer
  ? {
      providers: [
        {
          applicationID: "convex",
          domain: issuer,
        },
      ],
    }
  : {
      providers: [],
    };

export default authConfig satisfies AuthConfig;
