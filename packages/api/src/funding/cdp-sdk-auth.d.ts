declare module "@coinbase/cdp-sdk/auth" {
  export interface JwtOptions {
    apiKeyId: string;
    apiKeySecret: string;
    requestMethod?: string | null;
    requestHost?: string | null;
    requestPath?: string | null;
    expiresIn?: number;
    audience?: string[];
  }

  export function generateJwt(options: JwtOptions): Promise<string>;
}
