# Alta en el registro oficial de MCP

El registro oficial (registry.modelcontextprotocol.io) es el directorio del que leen otros directorios y clientes de
agentes. `server.json` ya trae el nombre (`com.agentfieldtrip/museum`, el dominio al revés), el título, la descripción y
la dirección del servidor. Para probar que el dominio es nuestro se usa la verificación por HTTP: el Worker responde
`/.well-known/mcp-registry-auth` con la llave PÚBLICA (`worker/registro-mcp.ts`).

`registrar.sh` hace todo; la llave privada se queda en `~/.mcp-registry/key.pem` y nunca se imprime ni entra al repo.

1. `bash herramientas/mcp-registry/registrar.sh llaves`: genera las llaves y escribe la pública en el Worker.
2. Publicar el sitio (con el «va» de Jossafat).
3. `bash herramientas/mcp-registry/registrar.sh publicar`: comprueba que el sitio ya muestra la llave, instala
   `mcp-publisher` si falta, inicia sesión con el dominio y publica.

Si `mcp-publisher publish` se queja del esquema, se ajusta `server.json` (el esquema vigente se consulta en
https://modelcontextprotocol.io/registry/remote-servers).

Después: Smithery (smithery.ai/new), Glama («Add Server») y el directorio de conectores de Claude
(claude.ai/directory/manage, pide plan de pago). PulseMCP toma los datos del registro oficial solo.

Publicado el 7-nov-2026 (1.0.0). Trampa: la descripción del registro admite como máximo 100 caracteres (la primera
dio 422 «expected length <= 100»).
