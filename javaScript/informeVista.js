// ============================================================
// INFORME DE PROGRESO - vista (misma para alumno y profe)
// ============================================================
// editable:false -> el alumno solo mira
// editable:true  -> el profe carga los datos (los inputs avisan por onCampo)
// ============================================================

import {
    SCORE_CAMPOS, PLIEGUES, TIPOS_FOTO, escapeHtml, numero, fmt, calcGrasa, interpretarGrasa,
    cambio, puntajeTotal, sumarUnMes, fechaLarga
} from "./informeCalculos.js";

const LOGO = "https://res.cloudinary.com/dhxbif0h1/image/upload/v1773408617/NA/logoB_nkaugk.png";

// k: dato del informe | favorable: hacia dónde es "bueno" que cambie (null = no se juzga)
const FILAS = [
    { k: "peso", label: "Peso", icono: "fa-weight-scale", unidad: "kg", dec: 1, favorable: null },
    { k: "grasa", label: "% grasa corporal", icono: "fa-droplet", unidad: "%", dec: 1, favorable: "down" },
    { k: "masa", label: "Masa muscular", icono: "fa-dumbbell", unidad: "%", dec: 1, favorable: "up" },
    { k: "imc", label: "IMC", icono: "fa-calculator", unidad: "", dec: 1, favorable: null }
];

function claseCambio(c, favorable) {
    if (!c || c.direccion === "igual" || !favorable) return "is-neutro";
    return c.direccion === favorable ? "is-bueno" : "is-malo";
}

function flecha(c) {
    if (!c || c.direccion === "igual") return `<i class="fa-solid fa-minus"></i>`;
    return `<i class="fa-solid fa-arrow-${c.direccion === "up" ? "up" : "down"}"></i>`;
}

export function crearVista(root, opciones = {}) {
    const editable = !!opciones.editable;
    let estado = null; // { alumno, previos: [], actual }
    let anteriorIdx = -1;
    const fotos = new Map(); // id informe -> { frente: "data:image/…", ... } | null
    let cacheDni = null;
    let borrador = {}; // fotos nuevas del actual todavía sin guardar: { tipo: "data:image/…" }
    const slide = { anterior: 0, actual: 0 }; // cuál de las 6 fotos se ve en cada lugar
    let lightbox = null; // { cierre } mientras hay una foto abierta

    // ---------- helpers de campos ----------
    function campo(nombre, valor, { tipo = "text", ph = "", clase = "", extra = "" } = {}) {
        if (!editable) return `<span class="infVal ${clase}">${valor ? escapeHtml(valor) : "—"}</span>`;
        return `<input class="infInput ${clase}" data-campo="${nombre}" type="${tipo}" value="${escapeHtml(valor ?? "")}" placeholder="${escapeHtml(ph)}" autocomplete="off" ${extra}>`;
    }

    function areaTexto(nombre, valor, ph) {
        if (!editable) return `<p class="infTexto">${valor ? escapeHtml(valor) : "—"}</p>`;
        return `<textarea class="infArea" data-campo="${nombre}" rows="5" placeholder="${escapeHtml(ph)}">${escapeHtml(valor ?? "")}</textarea>`;
    }

    const anterior = () => (anteriorIdx >= 0 ? estado.previos[anteriorIdx] : null);

    // % de grasa del Test Antropometría: sale de los 6 pliegues (no se tipea) y depende del sexo
    function grasaTestDe(informe) {
        if (!informe) return null;
        const calculada = calcGrasa(informe.pliegues, estado.alumno.sexo);
        return calculada !== null ? calculada : numero(informe.grasaTest);
    }

    // peso, % grasa, IMC y masa muscular los carga el profe a mano, desde la balanza
    const valorDe = (informe, k) => (informe ? numero(informe[k]) : null);

    // ---------- secciones ----------
    function htmlDatos() {
        const a = estado.alumno;
        const inf = estado.actual;
        const sexoTxt = a.sexo === "mujer" ? "Mujer" : a.sexo === "hombre" ? "Hombre" : "";
        const sexo = editable
            ? `<select class="infInput infSelect" data-sexo><option value="">Sexo…</option><option value="hombre"${a.sexo === "hombre" ? " selected" : ""}>Hombre</option><option value="mujer"${a.sexo === "mujer" ? " selected" : ""}>Mujer</option></select>`
            : (sexoTxt ? `<span class="infChip">${sexoTxt}</span>` : "");
        return `
        <div class="infDato"><i class="fa-regular fa-user"></i>
            <div><span class="infEtiqueta">Nombre del alumno/a</span>
            <div class="infFila"><span class="infVal infNombre">${escapeHtml(a.nombre || "—")}</span>${sexo}</div></div></div>
        <div class="infDato"><i class="fa-regular fa-calendar"></i>
            <div><span class="infEtiqueta">Fecha del control</span>
            ${editable ? campo("fecha", inf.fecha, { tipo: "date" }) : `<span class="infVal">${fechaLarga(inf.fecha) || "—"}</span>`}</div></div>
        <div class="infDato"><i class="fa-regular fa-calendar-check"></i>
            <div><span class="infEtiqueta">Control N°</span>
            <span class="infVal" id="infControlNumero">${inf.control}</span></div></div>
        <div class="infDato"><i class="fa-solid fa-bullseye"></i>
            <div><span class="infEtiqueta">Objetivo principal</span>
            ${campo("objetivo", inf.objetivo, { ph: "Ej: Bajar grasa corporal" })}</div></div>`;
    }

    function cardNegra(k, titulo, unidad) {
        const inf = estado.actual;
        const valor = editable
            ? `<input class="infGrande infInputGrande" data-campo="${k}" inputmode="decimal" value="${escapeHtml(inf[k] ?? "")}" placeholder="00,0" autocomplete="off" aria-label="${titulo}">`
            : `<span class="infGrande">${fmt(inf[k], 1)}</span>`;
        return `
        <div class="infCardNegra">
            <span class="infCardTitulo">${titulo}</span><span class="infCardUnidad">${unidad}</span>
            <div class="infCardValor">${valor}</div>
            <div class="infCardCambio"><small>CAMBIO</small><span id="cambio-${k}">—</span></div>
        </div>`;
    }

    function htmlComposicion() {
        return `
        <h2 class="infTitulo"><i class="fa-solid fa-heart-pulse"></i> Composición corporal</h2>
        <div class="infCards">
            ${cardNegra("peso", "PESO", "kg")}
            ${cardNegra("grasa", "% GRASA", "%")}
            ${cardNegra("imc", "IMC", "")}
            ${cardNegra("masa", "MASA MUSCULAR", "%")}
        </div>
        ${editable ? `<p class="infNota">Peso, % de grasa, IMC y masa muscular: los valores de la balanza.</p>` : ""}`;
    }

    // fila extra de la comparación: solo el % de grasa y su interpretación (según sexo)
    function htmlFilaTest() {
        const grasa = grasaTestDe(estado.actual);
        const interp = interpretarGrasa(estado.alumno.sexo, grasa);
        const boton = editable
            ? `<button type="button" class="infBtnTest" data-accion="test"><i class="fa-solid fa-ruler"></i> ${grasa === null ? "Cargar datos" : "Editar datos"}</button>`
            : "";
        let valor;
        if (grasa === null) {
            const hayPliegues = PLIEGUES.every(([k]) => numero(estado.actual.pliegues?.[k]) !== null);
            const texto = hayPliegues && !estado.alumno.sexo
                ? (editable ? "Elegí el sexo del alumno/a (arriba) para calcular el porcentaje." : "Pendiente de cálculo.")
                : (editable ? "Todavía no se cargaron los datos del test." : "Todavía sin datos.");
            valor = `<span class="infTestVacio">${texto}</span>`;
        } else {
            valor = `<strong class="infTestNum">${fmt(grasa, 1)} <small>%</small></strong>`;
        }
        let interpretacion = "";
        if (interp && interp.faltaSexo) {
            interpretacion = editable ? `<p class="infAviso">Elegí el sexo del alumno/a (arriba) para ver la interpretación.</p>` : "";
        } else if (interp) {
            interpretacion = `<div class="infInterp nivel-${interp.clave}">
                <span class="infInterpTitulo">${interp.nivel}</span><span class="infInterpRango">${interp.rango}</span>
                <p>${interp.texto}</p></div>`;
        }
        return `
        <div class="infFilaTest">
            <span class="infFilaLabel"><i class="fa-solid fa-ruler"></i>Test antropometría</span>
            <div class="infTestValor"><small>Porcentaje de grasa corporal</small>${valor}${boton}</div>
            <div class="infTestInterp"><small>Interpretación</small>${interpretacion || `<span class="infTestVacio">—</span>`}</div>
        </div>`;
    }

    function htmlComparacion() {
        const prev = anterior();
        const inf = estado.actual;
        const hayAnt = estado.previos.length > 0;
        const etiqueta = prev ? `Control ${prev.control} · ${fechaLarga(prev.fecha) || "sin fecha"}` : "Sin controles anteriores";
        const nav = hayAnt ? `
            <div class="infNavMes">
                <button type="button" data-nav="ant-prev" aria-label="Control anterior"${anteriorIdx <= 0 ? " disabled" : ""}><i class="fa-solid fa-chevron-left"></i></button>
                <span>${etiqueta}</span>
                <button type="button" data-nav="ant-next" aria-label="Control siguiente"${anteriorIdx >= estado.previos.length - 1 ? " disabled" : ""}><i class="fa-solid fa-chevron-right"></i></button>
            </div>` : `<div class="infNavMes"><span>${etiqueta}</span></div>`;
        const filas = FILAS.map((f) => {
            const a = valorDe(prev, f.k);
            const b = valorDe(inf, f.k);
            const c = cambio(b, a, f.dec);
            const u = f.unidad ? ` <small>${f.unidad}</small>` : "";
            return `<div class="infFilaComp">
                <span class="infFilaLabel"><i class="fa-solid ${f.icono}"></i>${f.label}</span>
                <span class="infComp">${fmt(a, f.dec)}${a === null ? "" : u}</span>
                <span class="infFlechaComp">→</span>
                <span class="infComp">${fmt(b, f.dec)}${b === null ? "" : u}</span>
                <span class="infCambioComp ${claseCambio(c, f.favorable)}">${c ? c.texto + u + " " + flecha(c) : "—"}</span>
            </div>`;
        }).join("");
        return `
        <h2 class="infTitulo"><i class="fa-solid fa-chart-line"></i> Comparación con el mes anterior</h2>
        ${nav}
        <div class="infTabla">
            <div class="infFilaComp infFilaCab"><span></span><span>ANTERIOR</span><span></span><span>ACTUAL</span><span>CAMBIO</span></div>
            ${filas}
            ${htmlFilaTest()}
        </div>`;
    }

    // fotos de una columna ("anterior" o "actual"); en el actual del profe se suman las todavía sin guardar
    function fotosDe(col) {
        if (col === "anterior") {
            const prev = anterior();
            return prev ? fotos.get(prev.id) || {} : {};
        }
        return { ...(fotos.get(estado.actual.id) || {}), ...borrador };
    }

    const informeDe = (col) => (col === "anterior" ? anterior() : estado.actual);

    // un solo lugar por columna: muestra una foto a la vez, con su título, y las flechas pasan por las 6
    function htmlColFotos(col) {
        const imagenes = fotosDe(col);
        const n = slide[col];
        const [tipo, nombre] = TIPOS_FOTO[n];
        const src = imagenes[tipo];
        const contenido = src
            ? `<button type="button" class="infFotoBtn" data-abrir="${col}:${tipo}" aria-label="Ver ${nombre} en grande"><img src="${src}" alt="${nombre}"></button>`
            : `<div class="infSilueta"><i class="fa-solid fa-person"></i><span>Sin foto</span></div>`;
        const subir = editable && col === "actual"
            ? `<label class="infSubir"><i class="fa-solid fa-camera"></i> ${src ? "Cambiar" : "Subir"}<input type="file" accept="image/*" data-foto="${tipo}" hidden></label>`
            : "";
        const puntos = TIPOS_FOTO.map((_, k) => `<i class="infPunto${k === n ? " is-activa" : ""}"></i>`).join("");
        return `
        <div class="infCarrusel">
            <div class="infMarco">${contenido}</div>
            <button type="button" class="infCarPrev" data-car="${col}:-1" aria-label="Foto anterior"><i class="fa-solid fa-chevron-left"></i></button>
            <button type="button" class="infCarNext" data-car="${col}:1" aria-label="Foto siguiente"><i class="fa-solid fa-chevron-right"></i></button>
        </div>
        <div class="infFotoPie">
            <span class="infFotoNombre">${nombre}</span>
            <div class="infPuntos">${puntos}</div>
            ${subir}
        </div>`;
    }

    function htmlFotos() {
        const prev = anterior();
        const etiquetaAnt = prev ? `Control ${prev.control}` : "—";
        return `
        <h2 class="infTitulo"><i class="fa-solid fa-camera"></i> Fotos de progreso</h2>
        <div class="infFotosGrid">
            <div class="infFotoCol">
                <div class="infFotoCab"><strong>Anterior</strong><small>${etiquetaAnt}</small></div>
                <div data-col="anterior">${htmlColFotos("anterior")}</div>
            </div>
            <div class="infFotoCol">
                <div class="infFotoCab"><strong>Actual</strong><small>Control ${estado.actual.control}</small></div>
                <div data-col="actual">${htmlColFotos("actual")}</div>
            </div>
        </div>
        <p class="infNota">Tocá la foto para verla en grande.</p>`;
    }

    function htmlAnalisis() {
        const inf = estado.actual;
        const objetivos = [0, 1, 2, 3].map((n) => {
            const v = inf.objetivos?.[n] || "";
            if (!editable && !v) return "";
            return `<li><i class="fa-regular fa-circle"></i>${campo("objetivos." + n, v, { ph: "Objetivo " + (n + 1) })}</li>`;
        }).join("");
        return `
        <div class="infDosCol">
            <div><h2 class="infTitulo"><i class="fa-solid fa-comment-dots"></i> Análisis personalizado</h2>
                ${areaTexto("analisis", inf.analisis, "Escribí el análisis…")}</div>
            <div><h2 class="infTitulo"><i class="fa-solid fa-bullseye"></i> Objetivo para el próximo mes</h2>
                <ul class="infObjetivos">${objetivos || `<li class="infVacio">—</li>`}</ul></div>
        </div>`;
    }

    function htmlScore() {
        const inf = estado.actual;
        const cards = SCORE_CAMPOS.map(([clave, nombre]) => {
            const v = inf.score?.[clave];
            const num = editable
                ? `<input class="infGrande infInputScore" data-campo="score.${clave}" inputmode="numeric" maxlength="2" value="${escapeHtml(v ?? "")}" placeholder="0" autocomplete="off">`
                : `<span class="infGrande">${v === undefined || v === null || v === "" ? "0" : escapeHtml(v)}</span>`;
            return `<div class="infCardNegra infCardScore"><span class="infCardTitulo">${nombre.toUpperCase()}</span><div class="infScoreNum">${num}<small>/10</small></div></div>`;
        }).join("");
        return `
        <h2 class="infTitulo"><i class="fa-regular fa-star"></i> Score NA – Evaluación del mes</h2>
        <div class="infCards infCards5">${cards}</div>
        <div class="infPuntaje">
            <i class="fa-solid fa-trophy"></i>
            <div class="infPuntajeTxt">TU PUNTAJE<br>DEL MES</div>
            <div class="infPuntajeNum"><span id="infPuntajeTotal">0</span><small>/50</small></div>
            <div class="infPuntajeMsg"><strong>¡Seguí así!</strong><br>La constancia de hoy son los resultados de mañana.</div>
        </div>`;
    }

    function htmlPie() {
        const inf = estado.actual;
        return `
        <div class="infDosCol infPie">
            <div class="infDato"><i class="fa-regular fa-calendar"></i>
                <div><span class="infEtiqueta">Próximo control</span><span class="infVal" id="infProximo">—</span></div></div>
            <div><span class="infEtiqueta">Observaciones adicionales</span>${areaTexto("observaciones", inf.observaciones, "Escribí cualquier observación importante…")}</div>
        </div>
        <div class="infFirmaFila">
            <div class="infFirma"><img class="infFirmaImg" src="../imagenes/firmaNahuel.png" alt="Firma de Nahuel Aballay"><strong>NAHUEL ABALLAY</strong><span class="infMatricula">Personal Trainer - MP: 48875</span></div>
            <img class="infLogoPie" src="${LOGO}" alt="NA">
            <p class="infFrase">“Tu único límite sos vos.”</p>
        </div>`;
    }

    // ---------- render ----------
    function renderTodo() {
        root.innerHTML = `
        <div class="infHeader">
            <hr class="infLinea">
            <h1>Informe de progreso</h1>
            <p>MÉTODO NA · SEGUIMIENTO MENSUAL</p>
        </div>
        <section class="infPanel infDatos" id="secDatos">${htmlDatos()}</section>
        <section class="infPanel" id="secComposicion">${htmlComposicion()}</section>
        <section class="infPanel" id="secComparacion">${htmlComparacion()}</section>
        <section class="infPanel" id="secFotos">${htmlFotos()}</section>
        <section class="infPanel" id="secAnalisis">${htmlAnalisis()}</section>
        <section class="infPanel" id="secScore">${htmlScore()}</section>
        <section class="infPanel" id="secPie">${htmlPie()}</section>`;
        refrescarCalculos();
    }

    // actualiza solo lo calculado (sin tocar los inputs, así no se pierde el foco)
    function refrescarCalculos() {
        const inf = estado.actual;
        const prev = anterior();
        const set = (id, html) => { const el = root.querySelector("#" + id); if (el) el.innerHTML = html; };
        set("infControlNumero", String(inf.control));
        [["peso", "kg"], ["grasa", "%"], ["imc", ""], ["masa", "%"]].forEach(([k, u]) => {
            const f = FILAS.find((x) => x.k === k);
            const c = cambio(valorDe(inf, k), valorDe(prev, k), 1);
            const el = root.querySelector("#cambio-" + k);
            if (!el) return;
            el.className = "infCambio " + claseCambio(c, f.favorable);
            el.innerHTML = c ? `${c.texto}${u ? " " + u : ""} ${flecha(c)}` : "—";
        });
        const total = puntajeTotal(inf.score);
        set("infPuntajeTotal", total === null ? "0" : String(total));
        set("infProximo", fechaLarga(sumarUnMes(inf.fecha)) || "—");
        const comp = root.querySelector("#secComparacion");
        if (comp) comp.innerHTML = htmlComparacion();
    }

    function pintarFotos() {
        const sec = root.querySelector("#secFotos");
        if (sec) sec.innerHTML = htmlFotos();
    }

    async function asegurarFotos(id) {
        if (!id || fotos.has(id) || !opciones.cargarFotos) return;
        fotos.set(id, null);
        try {
            fotos.set(id, (await opciones.cargarFotos(id)) || null);
        } catch (e) {
            console.error("No se pudieron cargar las fotos:", e);
        }
        pintarFotos();
    }

    // ---------- foto en grande ----------
    // abre la foto tocada sobre toda la pantalla; con las flechas se pasa por las demás fotos de esa columna
    function abrirLightbox(col, tipoInicial) {
        const doc = root.ownerDocument;
        const informe = informeDe(col);
        if (!informe) return;
        const imagenes = fotosDe(col);
        const lista = TIPOS_FOTO.filter(([tipo]) => imagenes[tipo]);
        if (!lista.length) return;
        let i = Math.max(0, lista.findIndex(([tipo]) => tipo === tipoInicial));

        const capa = doc.createElement("div");
        capa.className = "infLightbox";
        capa.setAttribute("role", "dialog");
        capa.setAttribute("aria-modal", "true");
        capa.setAttribute("aria-label", "Foto ampliada");
        capa.innerHTML = `
            <button type="button" class="infLbCerrar" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button>
            <button type="button" class="infLbPrev" aria-label="Foto anterior"${lista.length < 2 ? " hidden" : ""}><i class="fa-solid fa-chevron-left"></i></button>
            <figure class="infLbFigura"><img alt=""><figcaption></figcaption></figure>
            <button type="button" class="infLbNext" aria-label="Foto siguiente"${lista.length < 2 ? " hidden" : ""}><i class="fa-solid fa-chevron-right"></i></button>`;
        const img = capa.querySelector("img");
        const pie = capa.querySelector("figcaption");

        function mostrar() {
            const [tipo, nombre] = lista[i];
            pie.textContent = `${nombre} · Control ${informe.control}`;
            img.alt = nombre;
            img.src = imagenes[tipo];
        }

        const mover = (paso) => {
            i = (i + paso + lista.length) % lista.length;
            mostrar();
        };
        const teclas = (e) => {
            if (e.key === "Escape") cerrar();
            else if (e.key === "ArrowLeft" && lista.length > 1) mover(-1);
            else if (e.key === "ArrowRight" && lista.length > 1) mover(1);
        };
        const overflowAntes = doc.body.style.overflow;
        function cerrar() {
            doc.removeEventListener("keydown", teclas);
            doc.body.style.overflow = overflowAntes;
            capa.remove();
            lightbox = null;
        }

        capa.addEventListener("click", (e) => {
            if (e.target === capa || e.target.closest(".infLbCerrar")) cerrar();
            else if (e.target.closest(".infLbPrev")) mover(-1);
            else if (e.target.closest(".infLbNext")) mover(1);
        });
        doc.addEventListener("keydown", teclas);
        doc.body.style.overflow = "hidden";
        doc.body.appendChild(capa);
        lightbox = { cerrar };
        mostrar();
        capa.querySelector(".infLbCerrar").focus();
    }

    // ---------- eventos ----------
    root.addEventListener("click", (e) => {
        if (editable && e.target.closest("[data-accion='test']")) {
            opciones.onTest?.();
            return;
        }
        const nav = e.target.closest("[data-nav]");
        if (nav && estado) {
            anteriorIdx += nav.dataset.nav === "ant-prev" ? -1 : 1;
            anteriorIdx = Math.max(0, Math.min(estado.previos.length - 1, anteriorIdx));
            slide.anterior = 0;
            refrescarCalculos();
            pintarFotos();
            const prev = anterior();
            if (prev) asegurarFotos(prev.id);
            return;
        }
        const car = e.target.closest("[data-car]");
        if (car && estado) {
            const [col, paso] = car.dataset.car.split(":");
            slide[col] = (slide[col] + Number(paso) + TIPOS_FOTO.length) % TIPOS_FOTO.length;
            const cont = root.querySelector(`[data-col="${col}"]`);
            if (cont) cont.innerHTML = htmlColFotos(col);
            return;
        }
        const abrir = e.target.closest("[data-abrir]");
        if (abrir && estado) {
            const [col, tipo] = abrir.dataset.abrir.split(":");
            abrirLightbox(col, tipo);
        }
    });

    root.addEventListener("input", (e) => {
        if (!editable || !estado) return;
        const el = e.target;
        if (el.dataset.campo) opciones.onCampo?.(el.dataset.campo, el.value, el);
    });

    root.addEventListener("change", (e) => {
        if (!editable) return;
        const el = e.target;
        if (el.dataset.sexo !== undefined) {
            estado.alumno.sexo = el.value;
            opciones.onSexo?.(el.value);
            refrescarCalculos();
        } else if (el.dataset.foto && el.files?.[0]) {
            opciones.onFoto?.(el.dataset.foto, el.files[0]);
            el.value = "";
        }
    });

    return {
        // previos: informes anteriores al actual (orden ascendente)
        setEstado(nuevo) {
            // los IDs de control se repiten entre alumnos: la caché es por alumno
            if (cacheDni !== nuevo.alumno.dni) {
                fotos.clear();
                cacheDni = nuevo.alumno.dni;
            }
            lightbox?.cerrar();
            estado = nuevo;
            anteriorIdx = estado.previos.length - 1;
            slide.anterior = 0;
            slide.actual = 0;
            borrador = {};
            renderTodo();
            const prev = anterior();
            if (prev) asegurarFotos(prev.id);
            asegurarFotos(estado.actual.id);
        },
        refrescarCalculos,
        // foto recién elegida por el profe, todavía sin guardar
        setFotoBorrador(tipo, dataUrl) {
            borrador[tipo] = dataUrl;
            slide.actual = Math.max(0, TIPOS_FOTO.findIndex(([t]) => t === tipo));
            pintarFotos();
        },
        fotosBorrador: () => ({ ...borrador }),
        // después de guardar: las fotos que quedaron en la base para ese control
        guardarFotosCache(id, guardadas) {
            fotos.set(id, guardadas);
            borrador = {};
            pintarFotos();
        }
    };
}
