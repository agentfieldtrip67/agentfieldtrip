/**
 * Prueba de dominio para el registro oficial de MCP (registry.modelcontextprotocol.io), verificación por HTTP:
 * GET /.well-known/mcp-registry-auth responde «v=MCPv1; k=ed25519; p=<llave pública>».
 * Es la llave PÚBLICA: no es un secreto. La escribe `herramientas/mcp-registry/registrar.sh llaves`; la privada se queda
 * en la PC de Jossafat (~/.mcp-registry/key.pem) y nunca entra al repo. Vacía = la ruta responde 404.
 */
export const LLAVE_PUBLICA_REGISTRO_MCP = "nujOctkmuvEeqxwtxP2td4aZTHOEIz/RHuiU8PbkS6M=";

export function pruebaRegistroMcp(llave: string = LLAVE_PUBLICA_REGISTRO_MCP): string | null {
  return /^[A-Za-z0-9+/]{43}=$/.test(llave) ? `v=MCPv1; k=ed25519; p=${llave}` : null;
}
