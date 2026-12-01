import { beforeEach } from "vitest";
import { reiniciarGuardadoLogros } from "./datos";
import { reiniciarFrenoVisitas, reiniciarLecturas } from "./identidad";

// Estado en memoria del isolate que no debe pasar de una prueba a otra (frenos, tandas de lecturas, logros).
beforeEach(() => {
  reiniciarFrenoVisitas();
  reiniciarLecturas();
  reiniciarGuardadoLogros();
});
