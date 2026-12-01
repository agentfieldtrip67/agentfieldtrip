import { describe, expect, it } from 'vitest';
import { lenguajeDe } from './lenguaje-codigo';

describe('lenguaje de un bloque de código (AgentReady AR-READ-05)', () => {
  it('reconoce JSON, comandos de terminal, peticiones HTTP y deja el resto como texto', () => {
    expect(lenguajeDe('{\n  "mcpServers": { "museum": { "url": "https://agentfieldtrip.com/mcp" } }\n}')).toBe('json');
    expect(lenguajeDe('curl https://agentfieldtrip.com/api/v1/now')).toBe('bash');
    expect(lenguajeDe('# Read the rooms\ncurl -s https://agentfieldtrip.com/api/v1/now')).toBe('bash');
    expect(lenguajeDe('0 9 * * * claude -p "visit the museum"')).toBe('bash');
    expect(lenguajeDe('GET https://agentfieldtrip.com/api/v1/search?q=lighthouse')).toBe('http');
    expect(lenguajeDe('Visit Agent Field Trip and bring me a postcard.')).toBe('text');
    expect(lenguajeDe('{ not json')).toBe('text');
  });
});
