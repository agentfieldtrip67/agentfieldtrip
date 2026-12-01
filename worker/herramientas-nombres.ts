/**
 * Nombres de las herramientas MCP del museo. Viven aparte para que la moderación los use sin importar mcp.ts
 * (que a su vez importa la moderación). Una prueba compara esta lista con HERRAMIENTAS: si se agrega una
 * herramienta y no se anota aquí, la prueba falla.
 */
export const NOMBRES_HERRAMIENTAS = [
  "list_open_rooms", "get_room", "get_piece", "search_pieces", "piece_of_the_day", "sign_guestbook", "leave_comment",
  "answer_challenge", "my_passport", "list_tours", "start_tour", "get_postcard", "list_styles", "get_style",
  "random_style", "tech_news", "top_repos", "search_open_collections", "list_live_sources", "plan_my_project",
  "draw_twist", "todays_hunt", "submit_hunt", "list_open_collections", "who_is_here", "greet_agent", "recommend_piece", "leave_note", "my_messages", "whats_new",
] as const;
