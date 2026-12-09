// ============================================================
// INFORME DE PROGRESO - vista del alumno (solo lectura)
// ============================================================
// Lee por REST (como Mi Plan, sin el SDK de Firebase). El alumno se
// identifica con el DNI que ya guardó el login; solo ve su informe y
// no hay ningún control para editar.
// ============================================================

import { crearVista } from "./informeVista.js";

const PROJECT_ID = "asesoramiento-na";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const dni = localStorage.getItem("dni");
const contenedor = document.getElementById("informe");
const aviso = document.getElementById("informeAviso");

function parseValor(v) {
    if (v == null) return null;
    if ("stringValue" in v) return v.stringValue;
    if ("integerValue" in v) return parseInt(v.integerValue, 10);
    if ("doubleValue" in v) return v.doubleValue;
    if ("booleanValue" in v) return v.booleanValue;
    if ("nullValue" in v) return null;
    if ("mapValue" in v) return parseCampos(v.mapValue.fields || {});
    if ("arrayValue" in v) return (v.arrayValue.values || []).map(parseValor);
    return null;
}

function parseCampos(fields) {
    const out = {};
    for (const k in fields) out[k] = parseValor(fields[k]);
    return out;
}

function mostrarAviso(texto) {
    aviso.textContent = texto;
    aviso.hidden = false;
    contenedor.hidden = true;
}

async function pedir(ruta) {
    const res = await fetch(`${BASE}/${ruta}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
}

async function cargarDatos() {
    const claveCache = `informeCache_${dni}`;
    try {
        const usuario = await pedir(`usuarios/${dni}`);
        if (!usuario) return null;
        const listado = await pedir(`usuarios/${dni}/informes?pageSize=300`);
        const informes = (listado?.documents || []).map((d) => ({
            id: d.name.split("/").pop(),
            ...parseCampos(d.fields || {})
        }));
        const u = parseCampos(usuario.fields || {});
        const datos = { alumno: { dni, nombre: [u.nombre, u.apellido].filter(Boolean).join(" "), sexo: u.sexo || "" }, informes };
        localStorage.setItem(claveCache, JSON.stringify(datos));
        return datos;
    } catch (err) {
        // sin conexión: se muestra el último informe que se pudo ver
        const guardado = localStorage.getItem(claveCache);
        if (guardado) {
            console.log("Sin conexión: mostrando el último informe guardado");
            return JSON.parse(guardado);
        }
        throw err;
    }
}

// las fotos de un control: { frente: "data:image/…", … } (el id del documento es el tipo de foto)
async function cargarFotos(id) {
    const listado = await pedir(`usuarios/${dni}/informes/${id}/fotos?pageSize=20`);
    const fotos = {};
    (listado?.documents || []).forEach((d) => {
        const foto = d.fields?.foto?.stringValue;
        if (foto) fotos[d.name.split("/").pop()] = foto;
    });
    return Object.keys(fotos).length ? fotos : null;
}

async function iniciar() {
    if (!dni) {
        mostrarAviso("Iniciá sesión con tu DNI para ver tu informe de progreso.");
        return;
    }

    let datos;
    try {
        datos = await cargarDatos();
    } catch (err) {
        console.error(err);
        mostrarAviso("No pudimos cargar tu informe. Revisá tu conexión e intentá de nuevo.");
        return;
    }

    if (!datos) {
        mostrarAviso("No encontramos tu usuario. Volvé a iniciar sesión.");
        return;
    }

    const informes = (datos.informes || []).sort((a, b) => a.control - b.control);
    if (!informes.length) {
        mostrarAviso("Todavía no tenés un informe cargado.");
        return;
    }

    aviso.hidden = true;
    contenedor.hidden = false;
    const vista = crearVista(contenedor, { editable: false, cargarFotos });
    vista.setEstado({
        alumno: datos.alumno,
        previos: informes.slice(0, -1),
        actual: informes[informes.length - 1]
    });
}

iniciar();
