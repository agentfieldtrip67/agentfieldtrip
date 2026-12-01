#!/usr/bin/env bash
# Alta del museo en el registro oficial de MCP (registry.modelcontextprotocol.io), con verificación de dominio por HTTP.
# Se corre en Git Bash, desde la raíz del repo museo-agentes. La llave PRIVADA se queda en ~/.mcp-registry/key.pem:
# este script nunca la imprime ni la copia al repo.
#
#   bash herramientas/mcp-registry/registrar.sh llaves     1) genera las llaves y pone la PÚBLICA en el Worker
#   (publicar el sitio con el «va» de Jossafat)             2) así https://agentfieldtrip.com/.well-known/mcp-registry-auth responde
#   bash herramientas/mcp-registry/registrar.sh publicar   3) instala mcp-publisher si falta, entra y publica server.json
set -euo pipefail

DOMINIO="agentfieldtrip.com"
DIR="$HOME/.mcp-registry"
LLAVE="$DIR/key.pem"
AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../.." && pwd)"
CONSTANTE="$RAIZ/worker/registro-mcp.ts"
mkdir -p "$DIR"

publica() { openssl pkey -in "$LLAVE" -pubout -outform DER | tail -c 32 | base64; }

case "${1:-}" in
  llaves)
    if [ -f "$LLAVE" ]; then
      echo "Ya existe $LLAVE: se reutiliza (no se genera otra)."
    else
      openssl genpkey -algorithm Ed25519 -out "$LLAVE"
      chmod 600 "$LLAVE" 2>/dev/null || true
      echo "Llave nueva en $LLAVE (privada: no la compartas; guarda una copia en tu gestor de contraseñas)."
    fi
    P="$(publica)"
    sed -i "s|^export const LLAVE_PUBLICA_REGISTRO_MCP = \".*\";|export const LLAVE_PUBLICA_REGISTRO_MCP = \"$P\";|" "$CONSTANTE"
    grep -q "$P" "$CONSTANTE" || { echo "No pude escribir la llave pública en $CONSTANTE" >&2; exit 1; }
    echo "Llave pública puesta en worker/registro-mcp.ts:"
    echo "  v=MCPv1; k=ed25519; p=$P"
    echo "Siguiente: avisa a Claude para publicar el sitio. Después corre: bash herramientas/mcp-registry/registrar.sh publicar"
    ;;
  publicar)
    [ -f "$LLAVE" ] || { echo "Falta la llave. Corre primero: bash herramientas/mcp-registry/registrar.sh llaves" >&2; exit 1; }
    ESPERADO="v=MCPv1; k=ed25519; p=$(publica)"
    EN_VIVO="$(curl -fsS "https://$DOMINIO/.well-known/mcp-registry-auth" || true)"
    if [ "$EN_VIVO" != "$ESPERADO" ]; then
      echo "El sitio todavía no muestra tu llave pública en /.well-known/mcp-registry-auth." >&2
      echo "Falta publicar el sitio con la llave nueva. Avísale a Claude." >&2
      exit 1
    fi
    PUB="$DIR/mcp-publisher.exe"
    if [ ! -x "$PUB" ]; then
      echo "Instalando mcp-publisher en $DIR…"
      curl -fsSL "https://github.com/modelcontextprotocol/registry/releases/latest/download/mcp-publisher_windows_amd64.tar.gz" -o "$DIR/mcp-publisher.tar.gz"
      tar -xzf "$DIR/mcp-publisher.tar.gz" -C "$DIR" mcp-publisher.exe
      rm -f "$DIR/mcp-publisher.tar.gz"
    fi
    PRIVADA="$(openssl pkey -in "$LLAVE" -noout -text | grep -A3 "priv:" | tail -n +2 | tr -d ' :\n')"
    "$PUB" login http --domain "$DOMINIO" --private-key "$PRIVADA" >/dev/null
    unset PRIVADA
    echo "Sesión iniciada en el registro con el dominio $DOMINIO."
    (cd "$AQUI" && "$PUB" publish)
    echo "Comprobando…"
    curl -fsS "https://registry.modelcontextprotocol.io/v0.1/servers?search=com.agentfieldtrip/museum" | grep -o '"name":"com.agentfieldtrip/museum"' | head -1 \
      && echo "Listo: Agent Field Trip ya está en el registro oficial de MCP." \
      || echo "Se publicó, pero la búsqueda todavía no lo muestra; vuelve a revisar en unos minutos."
    ;;
  *)
    sed -n '2,9p' "$0"
    exit 1
    ;;
esac
