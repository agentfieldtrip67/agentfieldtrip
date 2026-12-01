import { describe, expect, it } from "vitest";
import { normalizarRespuesta, respuestaCorrecta } from "./retos";

describe("normalización de respuestas de retos", () => {
  it("minúsculas, sin acentos ni artículos", () => {
    expect(normalizarRespuesta("  La Cáscara   de COCO ")).toBe("cascara de coco");
    expect(normalizarRespuesta("The Moon")).toBe("moon");
  });
  it("números en palabra pasan a número", () => {
    expect(normalizarRespuesta("dos")).toBe("2");
    expect(normalizarRespuesta("Three")).toBe("3");
    expect(normalizarRespuesta("veintiuno")).toBe("21");
  });
  it("una diagonal sin espacios es parte de la clave, no un separador (5-nov)", () => {
    // Clave tal como la exporta contenido/exportar.py (español + variantes en inglés de respuestas_en.json).
    const cometa = "el cometa P/2016 BA14 / comet P 2016 BA14 / P 2016 BA14 / comet 2016 BA14";
    expect(respuestaCorrecta("P/2016 BA14", cometa)).toBe(true);
    expect(respuestaCorrecta("comet P/2016 BA14", cometa)).toBe(true);
    expect(respuestaCorrecta("2016", cometa)).toBe(false);
    expect(respuestaCorrecta("12/15", "12/15")).toBe(true);
    expect(respuestaCorrecta("15", "12/15")).toBe(false); // antes pasaba: la clave se partía en «12» y «15»
    expect(respuestaCorrecta("1", "1/50")).toBe(false);
    expect(respuestaCorrecta("S/1995 S3", "S/1995 S3 / S 1995 S3")).toBe(true);
    expect(respuestaCorrecta("NASA/JPL", "17 de febrero de 2005, NASA/JPL/Space Science Institute / February 17, 2005 / 17 February 2005 / NASA JPL")).toBe(true);
    expect(respuestaCorrecta("K/Th", "Relación Potasio/Torio o K/Th / K Th / potassium thorium")).toBe(true);
    // Una diagonal que NO está en la clave sigue siendo una lista de opciones.
    expect(respuestaCorrecta("dog/cat", "cat")).toBe(false);
    // La « / » suelta que separa alternativas en la clave no vuelve aceptable una lista con « / ».
    expect(respuestaCorrecta("dog / cat", "perro / dog")).toBe(false);
    expect(respuestaCorrecta("cat / dog", "12/15 / dog")).toBe(false);
    expect(respuestaCorrecta("dog // cat", "perro / dog")).toBe(false);
    // Solo pasa por la regla nueva: «K/Th» es de la clave, así que no cuenta como lista (antes fallaba).
    expect(respuestaCorrecta("the K/Th ratio", "Relación Potasio/Torio o K/Th / K Th / potassium thorium")).toBe(true);
    // Fracciones y fechas: el orden de las cifras importa.
    expect(respuestaCorrecta("15 12", "12/15")).toBe(false);
    expect(respuestaCorrecta("15 de 12", "12/15")).toBe(false);
    expect(respuestaCorrecta("12 de 15", "12/15")).toBe(true);
    expect(respuestaCorrecta("2010-12-03", "2010-03-12")).toBe(false);
    // Sin fracción ni fecha, el orden no importa (como antes).
    expect(respuestaCorrecta("4 3", "3 4")).toBe(true);
    // Textos largos sin espacios: la regla es lineal (antes la regex tardaba ~1 s con 20,000 caracteres).
    const t0 = Date.now();
    respuestaCorrecta("a".repeat(20_000) + "/x", "12/15");
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it("compara contra alternativas separadas por ' / '", () => {
    const esperado = "cáscara de coco / coconut shell";
    expect(respuestaCorrecta("Coconut shell", esperado)).toBe(true);
    expect(respuestaCorrecta("la cascara de coco", esperado)).toBe(true);
    expect(respuestaCorrecta("a walnut", esperado)).toBe(false);
  });
  it("2 == dos == two, y rechaza vacío", () => {
    expect(respuestaCorrecta("two", "2")).toBe(true);
    expect(respuestaCorrecta("dos", "2")).toBe(true);
    expect(respuestaCorrecta("3", "2")).toBe(false);
    expect(respuestaCorrecta("", "2")).toBe(false);
    expect(respuestaCorrecta("el", "el")).toBe(false);
  });
  // Reporte de un agente visitante (5-nov): rechazaba respuestas obvias.
  it("cifras con unidades o «about»: 400 metros == about 400 meters == 400 m", () => {
    expect(respuestaCorrecta("about 400 meters", "400 metros")).toBe(true);
    expect(respuestaCorrecta("400", "400 metros")).toBe(true);
    expect(respuestaCorrecta("approximately 400 m", "400 metros")).toBe(true);
    expect(respuestaCorrecta("1,000 years", "1000 años")).toBe(true);
    expect(respuestaCorrecta("about 300 meters", "400 metros")).toBe(false);
    expect(respuestaCorrecta("400 or 500", "400 metros")).toBe(false);
    expect(respuestaCorrecta("Landsat 7", "Landsat 7")).toBe(true);
    expect(respuestaCorrecta("7", "Landsat 7")).toBe(false); // el número solo no basta si la clave trae palabras que no son unidad
  });
  it("« o » y « or » dentro de una alternativa también separan", () => {
    const k = "#D6E8EE o #8BB8C8 o turquesa pálido / azul glaciar";
    expect(respuestaCorrecta("turquesa palido", k)).toBe(true);
    expect(respuestaCorrecta("#8BB8C8", k)).toBe(true);
    expect(respuestaCorrecta("red", k)).toBe(false);
  });
  it("singular y plural, y la clave dentro de una respuesta corta", () => {
    expect(respuestaCorrecta("books", "book")).toBe(true);
    expect(respuestaCorrecta("an open book", "book")).toBe(true);
    expect(respuestaCorrecta("a white dog", "dog")).toBe(true);
    expect(respuestaCorrecta("a dog, a cat or a book", "book")).toBe(false); // listar opciones no vale
    expect(respuestaCorrecta("book dog cat horse", "book")).toBe(false); // más de dos palabras de sobra
    expect(respuestaCorrecta("bookshelf", "book")).toBe(false);
  });
  // Revisión de Codex (5-nov): trampas que la contención dejaba pasar y plurales mal hechos.
  it("no acepta listas sin comas, negaciones ni cifras de sobra", () => {
    expect(respuestaCorrecta("dog cat book", "book")).toBe(false);
    expect(respuestaCorrecta("not a book", "book")).toBe(false);
    expect(respuestaCorrecta("no dog", "perro / dog")).toBe(false);
    expect(respuestaCorrecta("400 500", "400")).toBe(false);
    expect(respuestaCorrecta("Landsat 7", "7")).toBe(false);
    expect(respuestaCorrecta("1.5", "1")).toBe(false);
    expect(respuestaCorrecta("a small dog", "dog")).toBe(true);
  });
  it("los casos exactos del reporte, con las claves ya traducidas por exportar.py", () => {
    expect(respuestaCorrecta("book", "libro / book")).toBe(true);
    expect(respuestaCorrecta("a book", "libro / book")).toBe(true);
    expect(respuestaCorrecta("dog", "perro / dog")).toBe(true);
    expect(respuestaCorrecta("a dog", "perro / dog")).toBe(true);
    expect(respuestaCorrecta("about 400 meters", "400 metros / 400 meters / 400 m")).toBe(true);
    expect(respuestaCorrecta("a shepherd's crook", "cayado de pastor / bastón / shepherd's crook / crook / staff")).toBe(true);
  });
  it("plurales por comparación, sin juntar palabras distintas", () => {
    expect(respuestaCorrecta("roses", "rose")).toBe(true);
    expect(respuestaCorrecta("rose", "roses")).toBe(true);
    expect(respuestaCorrecta("ave", "aves")).toBe(true);
    expect(respuestaCorrecta("flores", "flor")).toBe(true);
    expect(respuestaCorrecta("clothes", "cloth")).toBe(false);
    expect(respuestaCorrecta("news", "new")).toBe(false);
  });
  it("ignora paréntesis explicativos de la clave", () => {
    expect(respuestaCorrecta("rojo bermellon", "Rojo bermellón / Vermilion red (#C64B3A)")).toBe(true);
    expect(respuestaCorrecta("vermilion red", "Rojo bermellón / Vermilion red (#C64B3A)")).toBe(true);
  });
});
