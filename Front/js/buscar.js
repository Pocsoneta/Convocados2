/* =========================================================
   buscar.js — lógica de esta pantalla (solo front)

   - Buscador por nombre de cancha: el texto filtra los partidos
     de la lista y también las canchas del mapa, así una cancha
     sin partido se ve igual. Busca mientras se escribe (y también
     con el botón "Buscar"), y el título dice lo que se encontró.
   - Filtros: fecha (rango en el calendario) y zona.
   - La lista y el mapa muestran los mismos resultados, en
     el mismo orden (fecha más próxima primero).

   Los resultados vienen de GET /api/partidos (ver obtenerPartidos)
   y las canchas del mapa de GET /api/canchas. El mapa en sí vive
   en js/mapa-zona.js (Leaflet + OpenStreetMap).
   ========================================================= */

(() => {
  if (!Auth.sesion()) return;

  const $ = (id) => document.getElementById(id);

  /* ---------- Utilidades de fecha y texto ---------- */
  const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio",
    "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const MODALIDADES = { "futbol-5": "Fútbol 5", "futbol-7": "Fútbol 7", "futbol-11": "Fútbol 11" };

  const dos = (n) => String(n).padStart(2, "0");
  const inicioDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const sumarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const clave = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  const desdeClave = (s) => {
    const [a, m, d] = s.split("-").map(Number);
    return new Date(a, m - 1, d);
  };

  /* ---------- Estado ---------- */
  const hoy = inicioDia(new Date());
  const params = new URLSearchParams(window.location.search);

  const estado = {
    texto: "",
    zona: "",                        // se completa con la localidad del usuario al cargar
    desde: hoy,                      // por defecto: hoy y los próximos 3 días
    hasta: sumarDias(hoy, 3),
    modalidad: params.get("modalidad") || "",   // viene del filtro de la pantalla de inicio
    mes: new Date(hoy.getFullYear(), hoy.getMonth(), 1),
    resultados: [],
    buscado: false,                  // el aviso de "sin resultados" aparece recién tras una búsqueda
    pedido: 0,                       // evita que una respuesta lenta pise a una más nueva
    donde: { ...MapaBase.CENTRO },   // punto desde el que se mide la distancia
    radio: 0,                        // radio del "Buscar en esta zona" (0 = sin límite)
    canchasFiltradas: false,         // true si el mapa muestra solo las del texto
    canchasBuscadas: []             // canchas que coinciden con el último texto
  };

  /* ---------- Elementos ---------- */
  const el = {
    form: $("form-busqueda"),
    texto: $("texto"),
    zona: $("zona"),
    fechaEtiqueta: $("fecha-etiqueta"),
    calTitulo: $("cal-titulo"),
    calGrid: $("cal-grid"),
    calPrev: $("cal-prev"),
    calNext: $("cal-next"),
    limpiar: $("btn-limpiar"),
    titulo: $("res-titulo"),
    lista: $("lista"),
    mapaZona: $("mapa-zona"),
    btnZonaMapa: $("btn-zona-mapa"),
    tag: $("tag-modalidad"),
    tagTexto: $("tag-modalidad-texto"),
    tagQuitar: $("tag-modalidad-quitar")
  };

  /* =======================================================
     API (backend Go) — GET /api/partidos

     Recibe los filtros:
       { texto, desde, hasta, zona, modalidad }
       (desde / hasta son objetos Date, o null si no hay fecha;
        modalidad viene como "futbol-5", "futbol-7" o "futbol-11")
     ======================================================= */
  async function obtenerPartidos(filtros) {
    const q = new URLSearchParams();
    if (filtros.texto) q.set("q", filtros.texto);
    if (filtros.zona.trim()) q.set("zona", filtros.zona.trim());
    if (filtros.modalidad) q.set("modalidad", MODALIDADES[filtros.modalidad]);
    // La distancia se mide desde el usuario (o desde CABA si no
    // dio permiso), no siempre desde el centro por defecto.
    q.set("lat", estado.donde.lat);
    q.set("lng", estado.donde.lng);
    if (filtros.desde) q.set("desde", `${clave(filtros.desde)}T00:00:00`);
    if (filtros.hasta) q.set("hasta", `${clave(filtros.hasta)}T23:59:59`);
    return API.get(`/api/partidos?${q.toString()}`);
  }

  /* ---------- Helpers de DOM ---------- */
  function nodo(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  const ICONO_MARCA =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/></svg>';

  const ICONO_PIN =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';

  /* ---------- Formatos de los resultados ---------- */
  const formatoKm = (km) =>
    km.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " km";

  function formatoFechaPartido(iso) {
    const f = new Date(iso);
    const hora = `${dos(f.getHours())}:${dos(f.getMinutes())} hs`;
    const dia = inicioDia(f);

    let nombre;
    if (+dia === +hoy) nombre = "Hoy";
    else if (+dia === +sumarDias(hoy, 1)) nombre = "Mañana";
    else nombre = DIAS_CORTOS[f.getDay()];

    return `${nombre}, ${hora}`;
  }

  function textoCupos(n) {
    if (n <= 0) return { texto: "Completo", bajo: true };
    if (n === 1) return { texto: "1 cupo libre", bajo: true };
    return { texto: `${n} cupos libres`, bajo: false };
  }

  /* =======================================================
     Calendario (rango de fechas)
     ======================================================= */
  function etiquetaFecha() {
    const { desde } = estado;
    if (!desde) return "Fecha · Cualquier día";

    const hasta = estado.hasta || desde;
    const corto = (d) => `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;

    if (+desde === +hasta) return `Fecha · ${corto(desde)}`;
    if (desde.getMonth() === hasta.getMonth()) {
      return `Fecha · ${desde.getDate()}–${hasta.getDate()} ${MESES_CORTOS[hasta.getMonth()]}`;
    }
    return `Fecha · ${corto(desde)} – ${corto(hasta)}`;
  }

  function renderCalendario() {
    const { mes } = estado;
    el.calTitulo.textContent = `${MESES[mes.getMonth()]} ${mes.getFullYear()}`;
    el.fechaEtiqueta.textContent = etiquetaFecha();

    // La semana empieza el lunes; se dibujan 6 filas fijas
    const offset = (mes.getDay() + 6) % 7;
    const primero = sumarDias(mes, -offset);
    const fin = estado.hasta || estado.desde;
    const celdas = [];

    for (let i = 0; i < 42; i++) {
      const d = sumarDias(primero, i);
      const b = nodo("button", "cal__day", String(d.getDate()));
      b.type = "button";
      b.dataset.fecha = clave(d);
      b.setAttribute("aria-label", `${d.getDate()} de ${MESES[d.getMonth()].toLowerCase()} de ${d.getFullYear()}`);

      if (d.getMonth() !== mes.getMonth()) b.classList.add("is-out");
      if (d < hoy) b.disabled = true; // no se buscan partidos pasados
      if (+d === +hoy) {
        b.classList.add("is-today");
        b.setAttribute("aria-current", "date");
      }

      if (estado.desde) {
        if (+d === +estado.desde || +d === +fin) {
          b.classList.add("is-edge");
          b.setAttribute("aria-pressed", "true");
        } else if (d > estado.desde && d < fin) {
          b.classList.add("is-range");
        }
      }
      celdas.push(b);
    }

    el.calGrid.replaceChildren(...celdas);
    el.calPrev.disabled = mes <= new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  }

  function elegirDia(d) {
    if (!estado.desde || estado.hasta) {
      // Empieza un rango nuevo
      estado.desde = d;
      estado.hasta = null;
    } else if (d < estado.desde) {
      estado.hasta = estado.desde;
      estado.desde = d;
    } else {
      estado.hasta = d; // mismo día dos veces = un solo día
    }
    renderCalendario();
    ejecutar();
  }

  el.calGrid.addEventListener("click", (e) => {
    const boton = e.target.closest(".cal__day");
    if (boton && !boton.disabled) elegirDia(desdeClave(boton.dataset.fecha));
  });

  el.calPrev.addEventListener("click", () => {
    estado.mes = new Date(estado.mes.getFullYear(), estado.mes.getMonth() - 1, 1);
    renderCalendario();
  });
  el.calNext.addEventListener("click", () => {
    estado.mes = new Date(estado.mes.getFullYear(), estado.mes.getMonth() + 1, 1);
    renderCalendario();
  });

  /* =======================================================
     Resultados: lista + mapa
     ======================================================= */
  function filaResultado(p, i) {
    const li = nodo("li", "result");
    li.dataset.id = p.id;

    const icono = nodo("span", "result__icon");
    icono.innerHTML = ICONO_MARCA;

    const meta = nodo("p", "result__meta");
    meta.append(
      nodo("span", "result__mod", p.modalidad),
      nodo("span", "result__sep"),
      nodo("span", null, p.sinUbicacion ? "Sin ubicación" : formatoKm(p.distanciaKm)),
      nodo("span", "result__sep"),
      nodo("span", null, formatoFechaPartido(p.fecha))
    );

    const info = nodo("div", "result__info");
    info.append(nodo("h3", "result__name", `${i + 1}. ${p.nombre}`), meta);

    const cupos = textoCupos(p.cupos);
    const lado = nodo("div", "result__side");
    const enlace = nodo("a", "btn btn--ver", "Ver partido");
    enlace.href = `${APP.rutas.detallePartido}?id=${encodeURIComponent(p.id)}`;
    lado.append(
      nodo("span", `result__cupos${cupos.bajo ? " result__cupos--low" : ""}`, cupos.texto),
      enlace
    );

    li.append(icono, info, lado);

    // Fila ↔ pin del mapa
    li.addEventListener("mouseenter", () => resaltar(p.id));
    li.addEventListener("mouseleave", () => resaltar(null));
    li.addEventListener("focusin", () => resaltar(p.id));
    li.addEventListener("focusout", () => resaltar(null));

    return li;
  }

  function bloqueVacio(titulo, texto) {
    const caja = nodo("li", "empty");
    const icono = nodo("span", "empty__icon");
    icono.innerHTML = ICONO_PIN;
    caja.append(icono, nodo("p", "empty__title", titulo), nodo("p", "empty__text", texto));
    return caja;
  }

  // Marca la fila y el pin del partido activo (o ninguno)
  function resaltar(id) {
    el.lista.querySelectorAll(".result").forEach((fila) => {
      fila.classList.toggle("is-active", fila.dataset.id === id);
    });
    MapaZona.resaltar(id);
  }

  // Al tocar un pin: lleva la fila a la vista y la destaca un momento
  function seleccionar(id) {
    const fila = [...el.lista.querySelectorAll(".result")].find((f) => f.dataset.id === id);
    if (!fila) return;
    fila.scrollIntoView({ block: "nearest", behavior: "smooth" });
    fila.classList.add("is-selected");
    setTimeout(() => fila.classList.remove("is-selected"), 1400);
  }

  // El título dice lo que pasó de verdad: si no hay nada, no dice
  // "encontrados", y si hay un texto en la barra lo muestra, así se
  // ve para qué se buscó.
  function pintarTitulo(cantidad) {
    const texto = estado.texto.trim();
    if (cantidad > 0) {
      el.titulo.textContent = texto
        ? `Resultados para "${texto}" (${cantidad})`
        : `Resultados encontrados (${cantidad})`;
    } else {
      el.titulo.textContent = texto
        ? `Sin resultados para "${texto}"`
        : "Sin resultados";
    }
  }

  function renderResultados() {
    const { resultados } = estado;

    pintarTitulo(resultados.length);
    el.mapaZona.textContent = estado.zona.trim() || "Todas las zonas";

    if (resultados.length) {
      el.lista.replaceChildren(...resultados.map(filaResultado));
    } else if (estado.buscado && estado.canchasBuscadas.length) {
      // El texto sí encontró canchas, pero ninguna tiene partido en
      // este rango: avisa y deja las canchas marcadas en el mapa.
      el.lista.replaceChildren(
        bloqueVacio(
          "Encontramos canchas, pero sin partidos",
          "Las canchas que coinciden con tu búsqueda están marcadas en el mapa. Probá con otra fecha o quitá algún filtro."
        )
      );
    } else if (estado.buscado) {
      el.lista.replaceChildren(
        bloqueVacio(
          "No encontramos partidos",
          "Probá con otra fecha o zona, o quitá algún filtro para ver más resultados."
        )
      );
    } else {
      el.lista.replaceChildren(); // carga inicial: el espacio queda vacío
    }

    MapaZona.mostrar(resultados);
  }

  function renderError() {
    estado.resultados = [];
    el.titulo.textContent = "No pudimos cargar los resultados";
    el.lista.replaceChildren(
      bloqueVacio("No pudimos cargar los partidos", "Revisá tu conexión e intentá buscar de nuevo.")
    );
    MapaZona.mostrar([]);
  }

  function renderModalidad() {
    const activa = Boolean(estado.modalidad);
    el.tag.hidden = !activa;
    if (activa) el.tagTexto.textContent = MODALIDADES[estado.modalidad] || estado.modalidad;
  }

  /* ---------- Búsqueda ---------- */
  async function ejecutar(porUsuario = true) {
    if (porUsuario) estado.buscado = true;
    const pedido = ++estado.pedido;
    el.lista.setAttribute("aria-busy", "true");
    const texto = estado.texto.trim();

    try {
      // Con texto, los partidos y las canchas se piden juntos: el
      // mapa no depende de que la cancha tenga partido. Si falla el
      // pedido de canchas, la búsqueda sigue con los partidos.
      const [resultados, canchas] = await Promise.all([
        obtenerPartidos({
          texto: estado.texto,
          desde: estado.desde,
          hasta: estado.desde ? estado.hasta || estado.desde : null,
          zona: estado.zona,
          modalidad: estado.modalidad
        }),
        texto
          ? pedirCanchas({ radio: estado.radio, texto }).catch(() => null)
          : null
      ]);
      if (pedido !== estado.pedido) return;

      // Orden: fecha más próxima primero. La lista y el mapa comparten este orden.
      estado.resultados = [...resultados].sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

      if (texto) {
        if (canchas) {
          MapaZona.canchas(canchas);
          estado.canchasBuscadas = canchas;
          estado.canchasFiltradas = true;
          // El mapa se acerca a lo que se buscó: una cancha sin
          // partido se ve aunque esté lejos del punto de partida.
          MapaZona.enfocar(canchas);
        } else {
          // Falló el pedido de canchas: no se puede afirmar que se
          // encontró ninguna, así que no se queda con la búsqueda
          // anterior.
          estado.canchasBuscadas = [];
        }
      } else {
        estado.canchasBuscadas = [];
        // Se limpió el texto: vuelven todas las canchas del área.
        if (estado.canchasFiltradas) {
          estado.canchasFiltradas = false;
          cargarCanchas(estado.radio);
        }
      }

      renderResultados();
    } catch {
      if (pedido === estado.pedido) {
        estado.canchasBuscadas = [];
        renderError();
      }
    } finally {
      if (pedido === estado.pedido) el.lista.setAttribute("aria-busy", "false");
    }
  }

  /* ---------- Eventos ---------- */
  // Espera compartida por el texto de la barra: busca cuando deja de
  // escribir, igual que ya hace el campo Zona.
  let esperaTexto;

  el.form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(esperaTexto);
    estado.texto = el.texto.value.trim();
    ejecutar();
  });

  // El texto busca mientras se escribe: si no, la pantalla sigue
  // mostrando los resultados de antes y parece que "encontró" lo que
  // sea que se esté tipeando.
  el.texto.addEventListener("input", () => {
    clearTimeout(esperaTexto);
    esperaTexto = setTimeout(() => {
      const texto = el.texto.value.trim();
      if (texto === estado.texto) return;
      estado.texto = texto;
      ejecutar();
    }, 350);
  });

  // La zona filtra mientras se escribe, con una pequeña espera
  let esperaZona;
  el.zona.addEventListener("input", () => {
    clearTimeout(esperaZona);
    esperaZona = setTimeout(() => {
      estado.zona = el.zona.value;
      ejecutar();
    }, 350);
  });

  // "Buscar en esta zona" pide lo que se está viendo en el mapa:
  // la distancia se recalcula desde ahí y las canchas se recortan
  // al área visible.
  el.btnZonaMapa.addEventListener("click", () => {
    const z = MapaZona.zona();
    estado.donde = { lat: z.lat, lng: z.lng };
    estado.radio = z.radio;
    // Con texto, las canchas las pide ejecutar() (juntas con los
    // partidos); sin texto hay que pedirlas acá.
    if (!estado.texto.trim()) cargarCanchas(z.radio);
    ejecutar();
  });

  el.tagQuitar.addEventListener("click", () => {
    estado.modalidad = "";
    renderModalidad();
    window.history.replaceState(null, "", window.location.pathname);
    ejecutar();
  });

  el.limpiar.addEventListener("click", () => {
    estado.texto = "";
    estado.zona = "";
    estado.desde = null;
    estado.hasta = null;
    estado.modalidad = "";
    estado.radio = 0;
    el.texto.value = "";
    el.zona.value = "";
    window.history.replaceState(null, "", window.location.pathname);

    renderCalendario();
    renderModalidad();
    ejecutar();
  });

  /* ---------- Inicio ---------- */
  renderCalendario();
  renderModalidad();

  /* ---------- Canchas del mapa (GET /api/canchas) ---------- */
  // Pide las canchas. Sin radio se piden todas (las que no tienen
  // coordenadas no se dibujan); con radio, solo las que entran en el
  // área visible. `texto` filtra por nombre, igual que en la lista,
  // para que el buscador muestre la cancha aunque no tenga partido.
  async function pedirCanchas({ radio = 0, texto = "" } = {}) {
    const { lat, lng } = estado.donde;
    const q = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    if (radio > 0) q.set("radio", radio.toFixed(1));
    if (texto.trim()) q.set("q", texto.trim());
    return API.get(`/api/canchas?${q.toString()}`);
  }

  // Por defecto pide lo mismo que se está viendo: el área del mapa y
  // el texto que escribió el usuario (vacío = todas las canchas).
  async function cargarCanchas(radio = estado.radio, texto = estado.texto) {
    try {
      MapaZona.canchas(await pedirCanchas({ radio, texto }));
      estado.canchasFiltradas = Boolean(texto.trim());
    } catch {
      /* sin canchas el mapa sigue mostrando los partidos */
    }
  }

  // El mapa se ubica solo: ubicación real del usuario, o su ciudad de
  // perfil (Mendoza, etc.), o CABA. Con esa coordenada pedimos las
  // canchas cercanas y, si nos movió respecto del centro por defecto,
  // repetimos la búsqueda para que las distancias salgan desde ahí.
  async function arrancar() {
    const donde = await MapaZona.ubicacion();
    const movio = donde.lat !== estado.donde.lat || donde.lng !== estado.donde.lng;
    estado.donde = { lat: donde.lat, lng: donde.lng };

    await cargarCanchas();

    if (movio) ejecutar(false);
  }

  // Arranque: primero la ficha del usuario (para su ciudad y el filtro
  // por defecto) y recién ahí el mapa, que usa esa ciudad como respaldo
  // si el navegador no da la ubicación.
  (async () => {
    let ciudad = "";
    try {
      const u = await Auth.usuario();
      if (u?.localidad) {
        estado.zona = u.localidad;
        el.zona.value = u.localidad;
        ciudad = u.localidad;
      }
    } catch {
      /* sin perfil: seguimos con el centro por defecto */
    }

    MapaZona.iniciar($("mapa"), {
      alSeleccionar: seleccionar,
      alResaltar: resaltar,
      // "Ir al partido" desde el popup de un punto con partido.
      alIrAlPartido: (id) => {
        window.location.href = `${APP.rutas.detallePartido}?id=${encodeURIComponent(id)}`;
      },
      respaldo: ciudad,
      // El botón "mi ubicación" recentra el mapa y recalcula distancias.
      alUbicar: (p) => {
        estado.donde = { lat: p.lat, lng: p.lng };
        estado.radio = 0; // vuelve a pedir todo lo que se ve desde ahí
        cargarCanchas(0);
        ejecutar(false);
      }
    });

    await arrancar();
    ejecutar(Boolean(estado.modalidad));
  })();
})();