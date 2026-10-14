// ============================================================
// MI PLAN - lee Firestore directo por REST (sin el SDK)
// ============================================================
// Por qué: el SDK de Firestore negocia una conexión de streaming
// (WebChannel) antes de responder, incluso para una lectura única.
// En un sitio estático (cada página = carga nueva) esa negociación
// se paga de cero en cada visita. Pidiendo el documento por REST
// con fetch() nos ahorramos esa negociación por completo: es una
// sola llamada HTTP normal.
// ============================================================

const PROJECT_ID = "asesoramiento-na";
const dni = localStorage.getItem("dni");
const dias = ["Dia1", "Dia2", "Dia3", "Dia4", "Dia5"];

// ============================================================
// PESOS - cada alumno anota el peso de cada ejercicio
// ============================================================
// Se guardan en usuarios/{dni}.pesos, SEPARADOS de rutina, así cuando
// el profe carga el plan nuevo del mes no se pisan. Estructura:
//   pesos.dia1.<clave del ejercicio> = { kg: "40", antes: "35" }
// La clave sale del nombre del ejercicio (no de su posición), así si el
// plan cambia de orden el peso sigue en su ejercicio.
// Se guarda primero en el celu (localStorage) y después se sube; si no
// hay internet queda pendiente y se reintenta solo.
// ============================================================
const firebaseConfig = {
    apiKey: "AIzaSyCpuRMkYLZOPTBm77KqTmEx94ZPgU3iQPE",
    authDomain: "asesoramiento-na.firebaseapp.com",
    projectId: "asesoramiento-na",
    storageBucket: "asesoramiento-na.firebasestorage.app",
    messagingSenderId: "774206761497",
    appId: "1:774206761497:web:042ed21a39fcee75329888",
    measurementId: "G-EJMVKDR61V"
};
const CLAVE_PEND = `pesosPend_${dni}`;
const CLAVE_CACHE = `rutinaCache_${dni}`;
let pesos = {};
let sdkPromise = null;
let sincronizando = false;
let hayCambiosNuevos = false;

function slugEjercicio(texto) {
    return (texto || "")
        .split("\n")[0]
        .toLowerCase()
        .normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 40) || "ejercicio";
}

// cardio / HIIT / cintas no llevan peso
function esSinPeso(ej) {
    const nombre = (ej.ejercicio || "").trim();
    const cant = (ej.cantidad || "").trim();
    return /^(cinta|bici|cardio|hiit)/i.test(nombre) || cant === "-" || cant === "";
}

function limpiarPeso(valor) {
    return (valor || "").replace(/[<>&"'`]/g, "").trim().slice(0, 12);
}

function leerPend() {
    try { return JSON.parse(localStorage.getItem(CLAVE_PEND)) || {}; } catch (e) { return {}; }
}
function guardarPend(obj) {
    localStorage.setItem(CLAVE_PEND, JSON.stringify(obj));
}

// deja el caché offline de la rutina con los pesos al día
function persistirCachePesos() {
    try {
        const cache = JSON.parse(localStorage.getItem(CLAVE_CACHE));
        if (cache) {
            cache.pesos = pesos;
            localStorage.setItem(CLAVE_CACHE, JSON.stringify(cache));
        }
    } catch (e) { /* caché roto: no pasa nada */ }
}

function mostrarEstado(tipo) {
    const el = document.getElementById("estadoPesos");
    if (!el) return;
    const textos = {
        guardado: "Peso guardado",
        sinConexion: "Sin conexión: el peso se guardará cuando vuelva internet",
        error: "No se pudo guardar el peso. Se va a reintentar solo",
        "": ""
    };
    el.textContent = textos[tipo] || "";
    el.dataset.tipo = tipo;
}

// Firebase se carga recién cuando hace falta guardar, así la página
// sigue abriendo igual de rápido (lectura por REST)
function cargarSdk() {
    if (!sdkPromise) {
        sdkPromise = (async () => {
            const base = "https://www.gstatic.com/firebasejs/10.12.0/";
            const [appMod, fsMod, authMod] = await Promise.all([
                import(base + "firebase-app.js"),
                import(base + "firebase-firestore.js"),
                import(base + "firebase-auth.js")
            ]);
            const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
            const auth = authMod.getAuth(app);
            if (!auth.currentUser) await authMod.signInAnonymously(auth);
            return { db: fsMod.getFirestore(app), doc: fsMod.doc, updateDoc: fsMod.updateDoc };
        })().catch((err) => {
            sdkPromise = null; // para poder reintentar
            throw err;
        });
    }
    return sdkPromise;
}

async function sincronizarPesos() {
    if (sincronizando) { hayCambiosNuevos = true; return; }
    const pend = leerPend();
    const claves = Object.keys(pend);
    if (!claves.length) return;
    if (!navigator.onLine) { mostrarEstado("sinConexion"); return; }

    sincronizando = true;
    try {
        const { db, doc, updateDoc } = await cargarSdk();
        const cambios = {};
        claves.forEach((c) => { cambios[`pesos.${c}`] = pend[c]; });
        await updateDoc(doc(db, "usuarios", dni), cambios);

        // saca de pendientes solo lo que se subió y no cambió mientras tanto
        const ahora = leerPend();
        claves.forEach((c) => {
            if (JSON.stringify(ahora[c]) === JSON.stringify(pend[c])) delete ahora[c];
        });
        guardarPend(ahora);
        mostrarEstado("guardado");
    } catch (err) {
        console.error("No se pudo guardar el peso:", err);
        mostrarEstado(navigator.onLine ? "error" : "sinConexion");
    } finally {
        sincronizando = false;
        if (hayCambiosNuevos) {
            hayCambiosNuevos = false;
            sincronizarPesos();
        }
    }
}

function pintarAntes(input) {
    const antes = input.parentNode.querySelector(".antesPeso");
    if (!antes) return;
    const dato = pesos[input.dataset.dia]?.[input.dataset.key];
    antes.textContent = dato?.antes ? `Antes: ${dato.antes}` : "";
}

function guardarPeso(input) {
    const dia = input.dataset.dia;
    const key = input.dataset.key;
    const kg = limpiarPeso(input.value);
    input.value = kg;

    const actual = pesos[dia]?.[key] || { kg: "", antes: "" };
    if (kg === actual.kg) return; // no cambió nada

    // el valor viejo pasa a "antes"; si lo borra, el "antes" que había se mantiene
    const nuevo = { kg, antes: actual.kg ? actual.kg : actual.antes };
    if (!pesos[dia]) pesos[dia] = {};
    pesos[dia][key] = nuevo;
    pintarAntes(input);

    const pend = leerPend();
    pend[`${dia}.${key}`] = nuevo;
    guardarPend(pend);
    persistirCachePesos();
    sincronizarPesos();
}

window.addEventListener("online", sincronizarPesos);

// Convierte el JSON "tipado" que devuelve la API REST de Firestore
// ({ fields: { x: { stringValue: "..." } } }) a un objeto JS normal.
function parseFirestoreValue(value) {
    if (value == null) return null;
    if ("stringValue" in value) return value.stringValue;
    if ("integerValue" in value) return parseInt(value.integerValue, 10);
    if ("doubleValue" in value) return value.doubleValue;
    if ("booleanValue" in value) return value.booleanValue;
    if ("nullValue" in value) return null;
    if ("timestampValue" in value) return new Date(value.timestampValue);
    if ("mapValue" in value) return parseFirestoreFields(value.mapValue.fields || {});
    if ("arrayValue" in value) return (value.arrayValue.values || []).map(parseFirestoreValue);
    return null;
}

function parseFirestoreFields(fields) {
    const out = {};
    for (const key in fields) {
        out[key] = parseFirestoreValue(fields[key]);
    }
    return out;
}

async function obtenerUsuario(dni) {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/usuarios/${dni}`;
    const claveCache = `rutinaCache_${dni}`;

    try {
        const res = await fetch(url);

        if (!res.ok) {
            // 404 = no existe el documento; cualquier otro código = error real
            return null;
        }

        const json = await res.json();
        const datos = parseFirestoreFields(json.fields || {});

        // Guardamos la última rutina obtenida con éxito, por si después no hay internet
        localStorage.setItem(claveCache, JSON.stringify(datos));

        return datos;
    } catch (err) {
        // fetch() tira error cuando no hay conexión (a diferencia de un 404, que sí responde)
        const cacheGuardado = localStorage.getItem(claveCache);

        if (cacheGuardado) {
            console.log("Sin conexión: mostrando la última rutina guardada");
            return JSON.parse(cacheGuardado);
        }

        console.log("Sin conexión y sin datos guardados previamente");
        return null;
    }
}

async function cargarRutina() {


    if (!navigator.onLine) {
        const aviso = document.createElement("div");
        aviso.className = "avisoOffline";
        aviso.innerText = "📡 Estás sin conexión — mostrando la última rutina guardada";
        document.body.prepend(aviso);
    }

    const data = await obtenerUsuario(dni);

    if (!data) {
        console.log("No se encontró usuario");
        return;
    }

    const rutina = data.rutina;

    // pesos guardados + los que todavía no se pudieron subir (sin internet)
    pesos = data.pesos || {};
    const pendientes = leerPend();
    Object.keys(pendientes).forEach((c) => {
        const punto = c.indexOf(".");
        const d = c.slice(0, punto);
        if (!pesos[d]) pesos[d] = {};
        pesos[d][c.slice(punto + 1)] = pendientes[c];
    });

    const nombreSpan = document.getElementById("nombreUsuario");
    if (data.nombre) {
        nombreSpan.innerText = data.nombre;
    }

    const tablaActivacion = document.getElementById("tablaActivacion");
    const bloqueActivacion = document.getElementById("bloqueActivacion");

    // Los títulos de cada grupo (ej: "Días 1 y 3") ya no se calculan solos:
    // se cargan desde Firestore (rutina.activacion.grupoNTitulo). Tampoco
    // hay un límite fijo de grupos: se leen todos los "grupoN" que existan
    // (grupo1, grupo2, grupo3, grupo4...), para que cada usuario tenga
    // tantos grupos como necesite.
    const clavesGrupos = rutina.activacion
        ? Object.keys(rutina.activacion)
            .filter(k => /^grupo\d+$/.test(k) && rutina.activacion[k]?.length > 0)
            .sort((a, b) => parseInt(a.slice(5), 10) - parseInt(b.slice(5), 10))
        : [];
    const tieneMovilidad = rutina.activacion?.movilidad?.length > 0;

    if (!rutina.activacion || (clavesGrupos.length === 0 && !tieneMovilidad)) {
        // sin activación cargada: no mostramos el bloque vacío
        if (bloqueActivacion) bloqueActivacion.style.display = "none";
    } else if (tablaActivacion) {
        if (bloqueActivacion) bloqueActivacion.style.display = "";

        // 👉 armamos todo el HTML en un string primero, y recién al
        // final lo pisamos UNA sola vez (antes se hacía innerHTML +=
        // fila por fila, que fuerza a reconstruir toda la tabla en
        // cada vuelta del loop)
        let html = "";
        let contador = 1;

        // Si hay un solo grupo cargado, por default es porque la rutina
        // no separa por días: se llama "Todos los días" en vez de "Día 1".
        clavesGrupos.forEach(clave => {
            const grupo = rutina.activacion[clave];

            const tituloDefault = clavesGrupos.length === 1
                ? "TODOS LOS DÍAS"
                : `Día ${clave.slice(5)}`;
            const titulo = rutina.activacion[`${clave}Titulo`] || tituloDefault;

            html += `<tr><td colspan="3" class="tituloGrupo">${titulo}</td></tr>`;

            grupo.forEach((ej) => {
                // si a un ejercicio le falta o le está mal escrito el campo
                // (ej: "cantidad " con un espacio de más), mostramos vacío
                // en vez de romper y tapar el resto de la activación/días
                html += `<tr class="filaEj"><td>${contador++}</td><td>${ej.ejercicio || ""}</td><td>${ej.cantidad || ""}</td></tr>`;
            });
        });

        if (tieneMovilidad) {
            const titulo = rutina.activacion.movilidadTitulo || "Movilidad";

            html += `<tr><td colspan="3" class="tituloGrupo">${titulo}</td></tr>`;

            rutina.activacion.movilidad.forEach((ej) => {
                html += `<tr class="filaEj"><td>${contador++}</td><td>${ej.ejercicio || ""}</td><td>${ej.cantidad || ""}</td></tr>`;
            });
        }

        tablaActivacion.innerHTML = html;
    }

    dias.forEach(nombre => {
        const tabla = document.getElementById(`tabla${nombre}`);
        const bloque = document.getElementById(`bloque${nombre}`);
        const tituloSpan = document.getElementById(`titulo${nombre}`); // 👈 nuevo
        const clave = nombre.toLowerCase();

        if (rutina[clave] && tabla) {
            let html = "";
            const repetidos = {}; // si un ejercicio aparece 2 veces en el día, cada uno tiene su peso
            rutina[clave].forEach((ej, index) => {
                // mismo cuidado que en activación: un campo mal cargado no
                // debe tirar error y cortar los días que vienen después
                const ejercicio = (ej.ejercicio || "").replace(/\n/g, '<br>');
                const cantidad = (ej.cantidad || "").replace(/\n/g, '<br>');

                let celdaPeso = `<td class="celdaPeso celdaSinPeso">-</td>`;
                if (!esSinPeso(ej)) {
                    const base = slugEjercicio(ej.ejercicio);
                    repetidos[base] = (repetidos[base] || 0) + 1;
                    const key = `${base}_${repetidos[base]}`;
                    celdaPeso = `<td class="celdaPeso"><input type="text" class="inputPeso" inputmode="decimal" maxlength="12" autocomplete="off" placeholder="kg" aria-label="Peso en kg" data-dia="${clave}" data-key="${key}"><div class="antesPeso"></div></td>`;
                }

                html += `<tr><td>${index + 1}</td><td>${ejercicio}</td><td>${cantidad}</td>${celdaPeso}</tr>`;
            });
            tabla.innerHTML = html;

            // valores guardados (por propiedad, no dentro del HTML) + guardado al terminar de escribir
            tabla.closest("table")?.classList.add("tablaPeso");
            tabla.querySelectorAll(".inputPeso").forEach((input) => {
                input.value = pesos[clave]?.[input.dataset.key]?.kg || "";
                pintarAntes(input);
            });
            tabla.addEventListener("change", (e) => {
                if (e.target.classList.contains("inputPeso")) guardarPeso(e.target);
            });

            // 👇 nuevo: pinta el título si existe
            const tituloDia = rutina[`${clave}Titulo`];
            if (tituloSpan) {
                tituloSpan.innerText = tituloDia ? ` | ${tituloDia}` : "";
            }
        } else {
            if (bloque) bloque.style.display = "none";
        }
    });

    // si quedó algún peso sin subir (por ejemplo se cargó sin internet), se sube ahora
    sincronizarPesos();
}

cargarRutina();