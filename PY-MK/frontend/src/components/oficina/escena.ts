import * as THREE from "three";

import type { EquipoOficina, EstadoOficina, PersonaOficina } from "@/lib/api/oficina";

/**
 * La planta de la oficina, en Three.js puro.
 *
 * Va fuera de React a propósito. Un bucle de render a 60 cuadros por segundo
 * no debe pasar por el reconciliador: aquí se crea la escena una vez y luego
 * solo se le pasan datos nuevos con `actualizar`.
 *
 * Geometría procedural y ni un solo archivo de modelo: la oficina entera son
 * cajas, esferas y cilindros. Pesa cero en la red y se puede cambiar un
 * escritorio sin abrir Blender.
 */

export interface Mando {
  actualizar(gente: PersonaOficina[]): void;
  /** Rótulos en coordenadas de pantalla, para dibujarlos en HTML encima. */
  rotulos(): { user_id: number; x: number; y: number; visible: boolean }[];
  destruir(): void;
}

export const COLOR_ESTADO: Record<EstadoOficina, string> = {
  programando: "#22c55e",
  proyectos: "#3b82f6",
  formacion: "#a855f7",
  reunion: "#f59e0b",
  jugando: "#ec4899",
  descansando: "#64748b",
  // Está en el portal y no se sabe en qué: gris claro, ni verde de «trabajando»
  // ni el gris apagado de quien no está. Decir de más aquí sería inventar.
  conectado: "#94a3b8",
  ausente: "#475569",
};

export const NOMBRE_ESTADO: Record<EstadoOficina, string> = {
  programando: "Programando",
  proyectos: "Viendo proyectos",
  formacion: "En formación",
  reunion: "En reunión",
  jugando: "Jugando",
  descansando: "Descansando",
  conectado: "En la oficina",
  ausente: "Fuera",
};

export const NOMBRE_EQUIPO: Record<EquipoOficina, string> = {
  thinkpad: "ThinkPad",
  macbook: "MacBook",
  torre: "Torre y dos monitores",
  ninguno: "Sin registrar",
};

export const NOMBRE_HERRAMIENTA: Record<string, string> = {
  claude: "Claude",
  codex: "Codex",
  opencode: "OpenCode",
  automatiza: "Automatiza",
};

const ASPECTO_EQUIPO: Record<EquipoOficina, { tapa: string; marco: string; piloto: boolean }> = {
  thinkpad: { tapa: "#1a1a1a", marco: "#2a2a2a", piloto: true },
  macbook: { tapa: "#c8ccd2", marco: "#b4b9c0", piloto: false },
  torre: { tapa: "#15181f", marco: "#232833", piloto: false },
  ninguno: { tapa: "#4b5563", marco: "#374151", piloto: false },
};

/** Los puestos de la planta. Se reparten por orden; `seat` los fija. */
const PUESTOS = [
  { x: -7.5, z: -3.5, giro: Math.PI / 2 },
  { x: -7.5, z: 0.5, giro: Math.PI / 2 },
  { x: -7.5, z: 4.5, giro: Math.PI / 2 },
  { x: 7.5, z: -3.5, giro: -Math.PI / 2 },
  { x: 7.5, z: 0.5, giro: -Math.PI / 2 },
  { x: 7.5, z: 4.5, giro: -Math.PI / 2 },
  { x: -2.5, z: -7.5, giro: 0 },
  { x: 2.5, z: -7.5, giro: 0 },
  { x: -2.5, z: 8.5, giro: Math.PI },
  { x: 2.5, z: 8.5, giro: Math.PI },
];

/**
 * El estado mueve a la persona por la planta. Es la mitad del mensaje: de un
 * vistazo se ve quién está en formación y quién en reunión, sin leer una sola
 * etiqueta.
 */
const ZONAS: Partial<Record<EstadoOficina, (i: number) => { x: number; z: number }>> = {
  formacion: (i) => ({ x: -2.6 + i * 1.5, z: -8.2 }),
  reunion: (i) => ({ x: -2.4 + i * 1.6, z: 4.2 }),
};

interface Montada {
  raiz: THREE.Group;
  munieco: THREE.Group;
  pantalla: THREE.Group;
  partes: {
    torso: THREE.Mesh;
    brazos: THREE.Group;
    cabeza: THREE.Group;
    zzz: THREE.Group;
    mando: THREE.Mesh;
    libreta: THREE.Mesh;
  };
  base: { x: number; z: number; giro: number };
  fase: number;
  persona: PersonaOficina;
}

const mat = (color: THREE.ColorRepresentation, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, ...extra });

const caja = (an: number, al: number, pr: number, color: THREE.ColorRepresentation,
              extra?: THREE.MeshLambertMaterialParameters) =>
  new THREE.Mesh(new THREE.BoxGeometry(an, al, pr), mat(color, extra));

function pon<T extends THREE.Object3D>(obj: T, x: number, y: number, z: number, sombra = true): T {
  obj.position.set(x, y, z);
  obj.castShadow = sombra;
  obj.receiveShadow = true;
  return obj;
}

export function montarOficina(contenedor: HTMLElement, gente: PersonaOficina[]): Mando {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0b1220");

  let ancho = contenedor.clientWidth || 800;
  let alto = contenedor.clientHeight || 600;

  const VISTA = 12.5;
  const camera = new THREE.OrthographicCamera(-VISTA, VISTA, VISTA, -VISTA, 0.1, 200);
  let angulo = Math.PI / 4;
  let zoom = 1;

  function colocarCamara() {
    const d = 40;
    camera.position.set(Math.sin(angulo) * d, d * 0.82, Math.cos(angulo) * d);
    // Se mira por encima del suelo, no al suelo: con las paredes de 5 metros
    // el centro visual de la planta cae sobre y≈1.3, y apuntar a y=0 deja la
    // oficina pegada arriba con un hueco debajo.
    camera.lookAt(0, 1.3, 0);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(ancho, alto);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  contenedor.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight("#dfe8ff", "#2a3350", 1.5));
  const sol = new THREE.DirectionalLight("#ffffff", 2.1);
  sol.position.set(14, 22, 10);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  sol.shadow.camera.left = -22;
  sol.shadow.camera.right = 22;
  sol.shadow.camera.top = 22;
  sol.shadow.camera.bottom = -22;
  sol.shadow.camera.far = 70;
  scene.add(sol);

  // ── El local ────────────────────────────────────────────────────────────
  const ANCHO = 24;
  const FONDO = 22;
  const oficina = new THREE.Group();
  scene.add(oficina);

  const suelo = caja(ANCHO, 0.5, FONDO, "#d9cdb8");
  suelo.castShadow = false;
  oficina.add(pon(suelo, 0, -0.25, 0, false));

  const zocalo = caja(ANCHO + 1, 0.9, FONDO + 1, "#6b4c35");
  zocalo.castShadow = false;
  oficina.add(pon(zocalo, 0, -0.85, 0, false));

  oficina.add(pon(caja(ANCHO, 5, 0.4, "#eae3d6"), 0, 2.5, -FONDO / 2));
  oficina.add(pon(caja(0.4, 5, FONDO, "#eae3d6"), -ANCHO / 2, 2.5, 0));

  const ventana = { emissive: "#8bbde0", emissiveIntensity: 0.35 } as const;
  for (const x of [-8, 0, 8]) {
    oficina.add(pon(caja(3, 1.8, 0.1, "#bcd8f0", ventana), x, 3, -FONDO / 2 + 0.25));
  }
  for (const z of [-6, 1, 7]) {
    oficina.add(pon(caja(0.1, 1.8, 3, "#bcd8f0", ventana), -ANCHO / 2 + 0.25, 3, z));
  }

  // ── Mamparas de cristal ─────────────────────────────────────────────────
  function mampara(x: number, z: number, largo: number) {
    const g = new THREE.Group();
    g.add(pon(caja(0.08, 1.5, largo, "#9fd4e8", { transparent: true, opacity: 0.25 }), 0, 1.6, 0));
    g.add(pon(caja(0.14, 0.12, largo, "#4b5563"), 0, 2.4, 0));
    g.position.set(x, 0, z);
    return g;
  }
  oficina.add(mampara(-4.6, -3, 9));
  oficina.add(mampara(4.6, -3, 9));
  oficina.add(mampara(-4.6, 5, 5));
  oficina.add(mampara(4.6, 5, 5));

  // ── Racks, plantas, mesa de reuniones y pizarra ─────────────────────────
  function rack(x: number, z: number) {
    const g = new THREE.Group();
    g.add(pon(caja(1.6, 3.4, 1.2, "#15181f"), 0, 1.7, 0));
    for (let i = 0; i < 7; i++) {
      const verde = i % 3 === 0;
      const color = verde ? "#22c55e" : "#3b82f6";
      g.add(pon(caja(1.1, 0.07, 0.04, color, { emissive: color, emissiveIntensity: 1.4 }),
                0, 0.6 + i * 0.4, 0.62));
    }
    g.position.set(x, 0, z);
    return g;
  }
  oficina.add(rack(-10, -8.5));
  oficina.add(rack(10, -8.5));

  function planta(x: number, z: number) {
    const g = new THREE.Group();
    g.add(pon(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.5, 8), mat("#b2593b")), 0, 0.25, 0));
    for (let i = 0; i < 5; i++) {
      const hoja = new THREE.Mesh(new THREE.SphereGeometry(0.34, 7, 6), mat("#3f8c4f"));
      hoja.castShadow = true;
      hoja.position.set(Math.cos(i * 1.3) * 0.25, 0.6 + (i % 3) * 0.22, Math.sin(i * 1.3) * 0.25);
      g.add(hoja);
    }
    g.position.set(x, 0, z);
    return g;
  }
  for (const [x, z] of [[-11, 4], [11, 4], [-11, -1], [11, -1], [0, 9.5]]) {
    oficina.add(planta(x, z));
  }

  const reunion = new THREE.Group();
  reunion.add(pon(caja(6.4, 0.18, 3.2, "#b98a52"), 0, 1.05, 0));
  for (const [sx, sz] of [[-2.9, -1.3], [2.9, -1.3], [-2.9, 1.3], [2.9, 1.3]]) {
    reunion.add(pon(caja(0.18, 1, 0.18, "#8a6238"), sx, 0.5, sz));
  }
  const globo = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 18, 14),
    new THREE.MeshLambertMaterial({
      color: "#38bdf8", emissive: "#38bdf8", emissiveIntensity: 0.7,
      transparent: true, opacity: 0.55, wireframe: true,
    }),
  );
  globo.position.set(0, 1.85, 0);
  reunion.add(globo);
  reunion.position.set(0, 0, 1.5);
  oficina.add(reunion);

  const pizarra = new THREE.Group();
  pizarra.add(pon(caja(4, 2.2, 0.12, "#f4f6fa"), 0, 2, 0));
  pizarra.add(pon(caja(4.2, 0.14, 0.2, "#64748b"), 0, 0.85, 0));
  for (const [x, y, w] of [[-1.1, 2.5, 1.4], [-0.6, 2.1, 2.2], [-1.3, 1.7, 1]]) {
    pizarra.add(pon(caja(w, 0.08, 0.02, "#64748b"), x, y, 0.08));
  }
  pizarra.position.set(0, 0, -FONDO / 2 + 0.7);
  oficina.add(pizarra);

  // ── Escritorio con el equipo de cada quien ──────────────────────────────
  function puesto(persona: PersonaOficina) {
    const g = new THREE.Group();
    const eq = ASPECTO_EQUIPO[persona.device_kind] ?? ASPECTO_EQUIPO.ninguno;

    g.add(pon(caja(2.6, 0.12, 1.3, "#c08a52"), 0, 0.78, 0));
    for (const [sx, sz] of [[-1.15, -0.5], [1.15, -0.5], [-1.15, 0.5], [1.15, 0.5]]) {
      g.add(pon(caja(0.1, 0.78, 0.1, "#8a6238"), sx, 0.39, sz));
    }

    const equipo = new THREE.Group();
    if (persona.device_kind === "torre") {
      for (const dx of [-0.52, 0.52]) {
        equipo.add(pon(caja(0.92, 0.58, 0.05, eq.marco), dx, 1.26, -0.2));
        equipo.add(pon(caja(0.84, 0.5, 0.02, "#0f1b2e", { emissive: "#1e3a8a", emissiveIntensity: 0.8 }),
                       dx, 1.26, -0.17));
        equipo.add(pon(caja(0.2, 0.12, 0.2, "#3f3f46"), dx, 0.9, -0.2));
      }
      equipo.add(pon(caja(0.42, 0.9, 0.9, eq.tapa), 1.5, 0.45, 0.2));
    } else if (persona.device_kind !== "ninguno") {
      const tapa = caja(1.2, 0.78, 0.05, eq.tapa);
      tapa.position.set(0, 1.2, -0.3);
      tapa.rotation.x = -0.22;
      tapa.castShadow = true;
      equipo.add(tapa);
      const luz = caja(1.08, 0.66, 0.02, "#0f1b2e", { emissive: "#1d4ed8", emissiveIntensity: 0.9 });
      luz.position.set(0, 1.2, -0.27);
      luz.rotation.x = -0.22;
      equipo.add(luz);
      equipo.add(pon(caja(1.2, 0.05, 0.8, eq.marco), 0, 0.86, 0.1));
      if (eq.piloto) {
        // El punto rojo: es lo que hace que una ThinkPad se reconozca.
        equipo.add(pon(caja(0.07, 0.07, 0.02, "#e11d48", { emissive: "#e11d48", emissiveIntensity: 1.5 }),
                       0.42, 1.45, -0.33));
      }
    }
    g.add(equipo);

    g.add(pon(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.22, 10), mat("#e2e8f0")), -0.95, 0.95, 0.35));

    const silla = new THREE.Group();
    silla.add(pon(caja(0.68, 0.1, 0.62, "#2f3a4d"), 0, 0.5, 0));
    silla.add(pon(caja(0.68, 0.75, 0.1, "#2f3a4d"), 0, 0.88, 0.32));
    silla.add(pon(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8), mat("#1f2937")), 0, 0.25, 0));
    silla.position.set(0, 0, 1.15);
    g.add(silla);

    return { grupo: g, equipo };
  }

  // ── El muñequito ────────────────────────────────────────────────────────
  function munieco(persona: PersonaOficina) {
    const g = new THREE.Group();

    for (const dx of [-0.16, 0.16]) g.add(pon(caja(0.22, 0.52, 0.24, "#334155"), dx, 0.26, 0));

    const torso = caja(0.62, 0.68, 0.38, persona.outfit_color);
    g.add(pon(torso, 0, 0.86, 0));

    const brazos = new THREE.Group();
    for (const dx of [-0.42, 0.42]) {
      const b = caja(0.18, 0.56, 0.2, persona.outfit_color);
      b.position.set(dx, 0.86, 0.04);
      b.castShadow = true;
      brazos.add(b);
    }
    g.add(brazos);

    const cabeza = new THREE.Group();
    const cara = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 14), mat("#e8bc96"));
    cara.castShadow = true;
    cabeza.add(cara);
    const pelo = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
      mat(persona.hair_color),
    );
    pelo.position.y = 0.03;
    cabeza.add(pelo);
    cabeza.position.y = 1.46;
    g.add(cabeza);

    const zzz = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const z = caja(0.13 - i * 0.03, 0.13 - i * 0.03, 0.02, "#cbd5e1",
                     { emissive: "#94a3b8", emissiveIntensity: 0.6 });
      z.position.set(0.28 + i * 0.16, 1.85 + i * 0.26, 0);
      zzz.add(z);
    }
    zzz.visible = false;
    g.add(zzz);

    const mando = caja(0.36, 0.12, 0.2, "#1f2937");
    mando.position.set(0, 0.95, 0.38);
    mando.visible = false;
    g.add(mando);

    const libreta = caja(0.4, 0.04, 0.3, "#f8fafc");
    libreta.position.set(0, 0.95, 0.34);
    libreta.visible = false;
    g.add(libreta);

    g.scale.setScalar(1.18);
    return { grupo: g, partes: { torso, brazos, cabeza, zzz, mando, libreta } };
  }

  // ── Montaje y remontaje ─────────────────────────────────────────────────
  const montadas = new Map<number, Montada>();

  function limpiar(obj: THREE.Object3D) {
    obj.traverse((hijo) => {
      const m = hijo as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const material = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((x) => x.dispose());
      else material?.dispose();
    });
    obj.removeFromParent();
  }

  /** Solo se reconstruye a quien cambió de aspecto. Rehacer la planta entera
   *  en cada refresco tira la geometría de todo el mundo cada pocos segundos. */
  function huella(p: PersonaOficina) {
    return `${p.device_kind}|${p.outfit_color}|${p.hair_color}|${p.seat ?? ""}`;
  }

  function construir(gente: PersonaOficina[]) {
    const vistos = new Set<number>();
    gente.forEach((p, i) => {
      vistos.add(p.user_id);
      const ya = montadas.get(p.user_id);
      if (ya && huella(ya.persona) === huella(p)) {
        ya.persona = p;
        return;
      }
      if (ya) limpiar(ya.raiz);

      const sitio = PUESTOS[(p.seat ?? i) % PUESTOS.length];
      const raiz = new THREE.Group();
      raiz.position.set(sitio.x, 0, sitio.z);
      raiz.rotation.y = sitio.giro;

      const mesa = puesto(p);
      raiz.add(mesa.grupo);

      const m = munieco(p);
      m.grupo.position.set(0, 0.52, 1.15);
      raiz.add(m.grupo);

      oficina.add(raiz);
      montadas.set(p.user_id, {
        raiz, munieco: m.grupo, pantalla: mesa.equipo, partes: m.partes,
        base: sitio, fase: (p.user_id * 1.7) % 6.28, persona: p,
      });
    });

    for (const [id, m] of montadas) {
      if (!vistos.has(id)) {
        limpiar(m.raiz);
        montadas.delete(id);
      }
    }
  }

  construir(gente);

  // ── Animación por estado ────────────────────────────────────────────────
  function animar(m: Montada, t: number) {
    const u = m.partes;
    const f = m.fase;

    u.zzz.visible = false;
    u.mando.visible = false;
    u.libreta.visible = false;
    u.cabeza.rotation.set(0, 0, 0);
    u.brazos.rotation.set(0, 0, 0);
    u.torso.rotation.set(0, 0, 0);
    u.torso.scale.set(1, 1, 1);
    m.munieco.position.y = 0.52;

    switch (m.persona.status) {
      case "programando":
        // Teclear: corto y rápido, que es como se reconoce al vuelo.
        u.brazos.rotation.x = -0.9 + Math.sin(t * 14 + f) * 0.07;
        u.cabeza.rotation.x = 0.22 + Math.sin(t * 2 + f) * 0.03;
        break;
      case "proyectos":
        // Repasar: la cabeza barre la pantalla de lado a lado.
        u.cabeza.rotation.y = Math.sin(t * 0.9 + f) * 0.45;
        u.cabeza.rotation.x = 0.12;
        u.brazos.rotation.x = -0.6;
        break;
      case "formacion":
        u.libreta.visible = true;
        u.cabeza.rotation.x = 0.2 + Math.sin(t * 2.4 + f) * 0.16;
        u.brazos.rotation.x = -1.1;
        break;
      case "reunion":
        u.cabeza.rotation.y = Math.sin(t * 0.6 + f) * 0.6;
        u.brazos.rotation.x = -0.75;
        break;
      case "jugando":
        u.mando.visible = true;
        u.brazos.rotation.x = -1.2;
        u.torso.rotation.z = Math.sin(t * 7 + f) * 0.09;
        u.cabeza.rotation.z = Math.sin(t * 7 + f) * 0.12;
        m.munieco.position.y = 0.52 + Math.abs(Math.sin(t * 7 + f)) * 0.05;
        break;
      case "descansando":
        // Respirar, lento, y la cabeza cae de lado.
        u.zzz.visible = true;
        u.torso.scale.set(1, 1 + Math.sin(t * 1.1 + f) * 0.035, 1);
        u.cabeza.rotation.z = 0.5;
        u.cabeza.rotation.x = 0.3;
        u.brazos.rotation.x = -0.2;
        u.zzz.children.forEach((z, i) => {
          z.position.y = 1.85 + i * 0.26 + Math.sin(t * 1.4 + i) * 0.08;
        });
        break;
      case "conectado":
        // Está, y no se sabe en qué. Solo respira: cualquier gesto con más
        // intención (teclear, leer) diría algo que nadie ha comprobado.
        u.torso.scale.set(1, 1 + Math.sin(t * 1.6 + f) * 0.02, 1);
        u.cabeza.rotation.y = Math.sin(t * 0.5 + f) * 0.12;
        break;
      case "ausente":
        // Nadie en la silla. La planta enseña el puesto vacío, que informa.
        m.munieco.visible = false;
        return;
    }
    m.munieco.visible = true;
  }

  // ── Bucle ───────────────────────────────────────────────────────────────
  const reloj = new THREE.Clock();
  const aux = new THREE.Vector3();
  let vivo = true;
  let marco = 0;

  function bucle() {
    if (!vivo) return;
    marco = requestAnimationFrame(bucle);
    const t = reloj.getElapsedTime();

    let iForm = 0;
    let iReu = 0;
    for (const m of montadas.values()) {
      const zona = ZONAS[m.persona.status];
      const destino = zona
        ? zona(m.persona.status === "formacion" ? iForm++ : iReu++)
        : { x: m.base.x, z: m.base.z };
      // Caminar hasta el sitio en vez de teletransportarse.
      aux.set(destino.x, 0.52, destino.z);
      m.raiz.worldToLocal(aux);
      m.munieco.position.x += (aux.x - m.munieco.position.x) * 0.045;
      m.munieco.position.z += (aux.z - m.munieco.position.z) * 0.045;
      animar(m, t);
    }

    globo.rotation.y = t * 0.5;
    globo.position.y = 1.85 + Math.sin(t) * 0.06;
    renderer.render(scene, camera);
  }

  // ── Cámara: arrastrar y rueda ───────────────────────────────────────────
  let arrastrando = false;
  let xPrev = 0;

  const alPulsar = (e: PointerEvent) => { arrastrando = true; xPrev = e.clientX; };
  const alSoltar = () => { arrastrando = false; };
  const alMover = (e: PointerEvent) => {
    if (!arrastrando) return;
    angulo -= (e.clientX - xPrev) * 0.006;
    xPrev = e.clientX;
    colocarCamara();
  };
  const alRodar = (e: WheelEvent) => {
    e.preventDefault();
    zoom = Math.min(3, Math.max(0.55, zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    colocarCamara();
  };

  renderer.domElement.addEventListener("pointerdown", alPulsar);
  window.addEventListener("pointerup", alSoltar);
  window.addEventListener("pointermove", alMover);
  renderer.domElement.addEventListener("wheel", alRodar, { passive: false });

  function redimensionar() {
    ancho = contenedor.clientWidth || ancho;
    alto = contenedor.clientHeight || alto;
    const rel = ancho / alto;
    camera.left = -VISTA * rel;
    camera.right = VISTA * rel;
    camera.top = VISTA;
    camera.bottom = -VISTA;
    camera.updateProjectionMatrix();
    renderer.setSize(ancho, alto);
  }
  const observador = new ResizeObserver(redimensionar);
  observador.observe(contenedor);

  redimensionar();
  colocarCamara();
  bucle();

  return {
    actualizar(nueva: PersonaOficina[]) {
      construir(nueva);
      for (const p of nueva) {
        const m = montadas.get(p.user_id);
        if (m) m.persona = p;
      }
    },
    rotulos() {
      const salida: { user_id: number; x: number; y: number; visible: boolean }[] = [];
      for (const [id, m] of montadas) {
        m.munieco.getWorldPosition(aux);
        aux.y += 2.4;
        aux.project(camera);
        salida.push({
          user_id: id,
          x: (aux.x * 0.5 + 0.5) * ancho,
          y: (-aux.y * 0.5 + 0.5) * alto,
          visible: aux.z < 1 && m.persona.status !== "ausente",
        });
      }
      return salida;
    },
    destruir() {
      vivo = false;
      cancelAnimationFrame(marco);
      observador.disconnect();
      renderer.domElement.removeEventListener("pointerdown", alPulsar);
      window.removeEventListener("pointerup", alSoltar);
      window.removeEventListener("pointermove", alMover);
      renderer.domElement.removeEventListener("wheel", alRodar);
      for (const m of montadas.values()) limpiar(m.raiz);
      montadas.clear();
      limpiar(oficina);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
