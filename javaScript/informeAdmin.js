// ============================================================
// INFORME DE PROGRESO - panel del profe (editable)
// ============================================================
// Solo entra una cuenta de Firebase Auth con el permiso "admin"
// (se crea con crearAdmin.js). El permiso real lo hacen cumplir las
// reglas de Firestore (firestore.rules); esta página solo lo respeta.
// ============================================================

import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
    getFirestore, doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { crearVista } from "./informeVista.js";
import { numero, hoyISO, idControl, fechaLarga, fmt, calcGrasa, interpretarGrasa, escapeHtml, PLIEGUES } from "./informeCalculos.js";

const firebaseConfig = {
    apiKey: "AIzaSyCpuRMkYLZOPTBm77KqTmEx94ZPgU3iQPE",
    authDomain: "asesoramiento-na.firebaseapp.com",
    projectId: "asesoramiento-na",
    storageBucket: "asesoramiento-na.firebasestorage.app",
    messagingSenderId: "774206761497",
    appId: "1:774206761497:web:042ed21a39fcee75329888",
    measurementId: "G-EJMVKDR61V"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const el = {
    login: $("adminLogin"), loginForm: $("loginForm"), loginError: $("loginError"),
    panel: $("adminPanel"), quien: $("adminQuien"), salir: $("btnAdminSalir"),
    buscarForm: $("buscarForm"), buscarInput: $("buscarDni"), lista: $("listaAlumnos"), buscarMsg: $("buscarMsg"),
    alumno: $("alumnoBarra"), alumnoNombre: $("alumnoNombre"),
    controles: $("selectControl"), nuevo: $("btnNuevoControl"), eliminar: $("btnEliminarControl"),
    editor: $("editorWrap"), informe: $("informe"),
    guardar: $("btnGuardar"), estado: $("estadoGuardado")
};

let alumno = null; // { dni, nombre, sexo }
let informes = []; // guardados, orden ascendente
let borrador = null; // informe que se está editando
let esNuevo = false;
let sucio = false;
let listaCargada = false;

// ---------- vista ----------
const vista = crearVista(el.informe, {
    editable: true,
    cargarFotos: leerFotos,
    onCampo: alCambiarCampo,
    onFoto: alElegirFoto,
    onTest: abrirTest,
    onSexo: async (sexo) => {
        try {
            await updateDoc(doc(db, "usuarios", alumno.dni), { sexo });
            alumno.sexo = sexo;
            marcarEstado("Sexo guardado", "ok");
        } catch (err) {
            console.error(err);
            marcarEstado("No se pudo guardar el sexo", "error");
        }
    }
});

function marcarEstado(texto, tipo = "") {
    el.estado.textContent = texto;
    el.estado.dataset.tipo = tipo;
}

function marcarSucio() {
    sucio = true;
    marcarEstado("Cambios sin guardar", "pendiente");
}

window.addEventListener("beforeunload", (e) => {
    if (sucio) {
        e.preventDefault();
        e.returnValue = "";
    }
});

// ---------- login ----------
onAuthStateChanged(auth, async (user) => {
    if (user && !user.isAnonymous) {
        const token = await user.getIdTokenResult(true);
        if (token.claims.admin) {
            el.login.hidden = true;
            el.panel.hidden = false;
            el.quien.textContent = user.email;
            return;
        }
        el.loginError.textContent = "Esta cuenta no tiene permiso para editar informes.";
        await signOut(auth);
    }
    el.panel.hidden = true;
    el.login.hidden = false;
});

el.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.loginError.textContent = "";
    const email = $("loginEmail").value.trim();
    const pass = $("loginPass").value;
    try {
        await signInWithEmailAndPassword(auth, email, pass);
        $("loginPass").value = "";
    } catch (err) {
        console.error(err);
        el.loginError.textContent = ["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/invalid-email"].includes(err.code)
            ? "Email o contraseña incorrectos."
            : "No se pudo iniciar sesión. Intentá de nuevo.";
    }
});

el.salir.addEventListener("click", async () => {
    if (sucio && !(await confirmar("Hay cambios sin guardar", "Si salís ahora se pierden. ¿Salir igual?", "Salir"))) return;
    sucio = false;
    await signOut(auth);
    location.reload();
});

// ---------- buscador ----------
async function cargarListaAlumnos() {
    if (listaCargada) return;
    listaCargada = true;
    try {
        const snap = await getDocs(collection(db, "usuarios"));
        const opciones = [];
        snap.forEach((d) => {
            const u = d.data();
            opciones.push(`<option value="${d.id} — ${escapar([u.nombre, u.apellido].filter(Boolean).join(" "))}"></option>`);
        });
        el.lista.innerHTML = opciones.join("");
    } catch (err) {
        console.error("No se pudo cargar la lista de alumnos:", err);
    }
}

function escapar(t) {
    return String(t).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

el.buscarInput.addEventListener("focus", cargarListaAlumnos);

el.buscarForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const coincide = /\d{6,9}/.exec(el.buscarInput.value);
    if (!coincide) {
        el.buscarMsg.textContent = "Escribí un DNI (o elegí un alumno de la lista).";
        return;
    }
    if (sucio && !(await confirmar("Hay cambios sin guardar", "Si cambiás de alumno se pierden. ¿Continuar?", "Continuar"))) return;
    await buscar(coincide[0]);
});

async function buscar(dni) {
    el.buscarMsg.textContent = "Buscando…";
    try {
        const snap = await getDoc(doc(db, "usuarios", dni));
        if (!snap.exists()) {
            el.buscarMsg.textContent = "No existe ningún alumno con ese DNI.";
            return;
        }
        const u = snap.data();
        alumno = { dni, nombre: [u.nombre, u.apellido].filter(Boolean).join(" "), sexo: u.sexo || "" };
        const lista = await getDocs(collection(db, "usuarios", dni, "informes"));
        informes = lista.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.control - b.control);
        el.buscarMsg.textContent = "";
        el.alumno.hidden = false;
        el.alumnoNombre.textContent = `${alumno.nombre} · DNI ${dni}`;
        sucio = false;
        if (informes.length) abrir(informes[informes.length - 1].id);
        else nuevoControl();
    } catch (err) {
        console.error(err);
        el.buscarMsg.textContent = "No se pudo buscar. Revisá tu conexión.";
    }
}

// ---------- controles (meses) ----------
function aTexto(n) {
    const v = numero(n);
    return v === null ? "" : String(v).replace(".", ",");
}

function aBorrador(inf) {
    return {
        id: inf.id,
        control: inf.control,
        fecha: inf.fecha || "",
        objetivo: inf.objetivo || "",
        peso: aTexto(inf.peso),
        grasa: aTexto(inf.grasa),
        imc: aTexto(inf.imc),
        masa: aTexto(inf.masa),
        pliegues: Object.fromEntries(PLIEGUES.map(([k]) => [k, aTexto(inf.pliegues?.[k])])),
        analisis: inf.analisis || "",
        objetivos: [0, 1, 2, 3].map((n) => inf.objetivos?.[n] || ""),
        score: Object.fromEntries(Object.entries(inf.score || {}).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v)])),
        observaciones: inf.observaciones || ""
    };
}

function mostrar() {
    el.editor.hidden = false;
    const previos = informes.filter((i) => i.control < borrador.control);
    vista.setEstado({ alumno, previos, actual: borrador });
    const opciones = informes.map((i) => `<option value="${i.id}"${!esNuevo && i.id === borrador.id ? " selected" : ""}>Control ${i.control}${i.fecha ? " · " + fechaLarga(i.fecha) : ""}</option>`);
    if (esNuevo) opciones.push(`<option value="${borrador.id}" selected>Control ${borrador.control} (nuevo)</option>`);
    el.controles.innerHTML = opciones.join("");
    el.eliminar.disabled = esNuevo;
}

function abrir(id) {
    const inf = informes.find((i) => i.id === id);
    if (!inf) return;
    esNuevo = false;
    borrador = aBorrador(inf);
    sucio = false;
    marcarEstado("");
    mostrar();
}

function nuevoControl() {
    const ultimo = informes[informes.length - 1];
    const n = (ultimo?.control || 0) + 1;
    esNuevo = true;
    borrador = {
        id: idControl(n),
        control: n,
        fecha: hoyISO(),
        objetivo: ultimo?.objetivo || "",
        peso: "", grasa: "", imc: "", masa: "",
        pliegues: Object.fromEntries(PLIEGUES.map(([k]) => [k, ""])),
        analisis: "",
        objetivos: ["", "", "", ""],
        score: {},
        observaciones: ""
    };
    sucio = false;
    marcarEstado("Control nuevo: completá los datos y guardá", "pendiente");
    mostrar();
}

el.controles.addEventListener("change", async () => {
    const destino = el.controles.value;
    if (destino === borrador.id) return;
    if (sucio && !(await confirmar("Hay cambios sin guardar", "Si abrís otro control se pierden. ¿Continuar?", "Continuar"))) {
        el.controles.value = borrador.id;
        return;
    }
    abrir(destino);
});

el.nuevo.addEventListener("click", async () => {
    if (esNuevo) return;
    if (sucio && !(await confirmar("Hay cambios sin guardar", "Si creás un control nuevo se pierden. ¿Continuar?", "Continuar"))) return;
    nuevoControl();
});

el.eliminar.addEventListener("click", async () => {
    if (esNuevo || !(await confirmar(`¿Eliminar el control ${borrador.control}?`, "Se borran sus datos y sus fotos. No se puede deshacer.", "Eliminar", true))) return;
    try {
        const fotosDelControl = await getDocs(collection(db, "usuarios", alumno.dni, "informes", borrador.id, "fotos"));
        await Promise.all(fotosDelControl.docs.map((d) => deleteDoc(d.ref)));
        await deleteDoc(doc(db, "usuarios", alumno.dni, "informes", borrador.id));
        informes = informes.filter((i) => i.id !== borrador.id);
        sucio = false;
        if (informes.length) abrir(informes[informes.length - 1].id);
        else nuevoControl();
    } catch (err) {
        console.error(err);
        marcarEstado("No se pudo eliminar", "error");
    }
});

// ---------- edición ----------
function alCambiarCampo(nombre, valor, input) {
    let v = valor;
    if (["peso", "grasa", "imc", "masa"].includes(nombre)) {
        v = valor.replace(/[^0-9.,]/g, "");
        if (v !== valor) input.value = v;
    } else if (nombre.startsWith("score.")) {
        v = valor.replace(/\D/g, "");
        if (v !== "") v = String(Math.min(10, parseInt(v, 10)));
        if (v !== valor) input.value = v;
    }
    if (nombre.startsWith("score.")) borrador.score[nombre.slice(6)] = v;
    else if (nombre.startsWith("objetivos.")) borrador.objetivos[Number(nombre.slice(10))] = v;
    else borrador[nombre] = v;
    marcarSucio();
    vista.refrescarCalculos();
}

// test antropométrico: se cargan los 6 pliegues y el % de grasa se calcula solo
async function abrirTest() {
    if (!alumno.sexo) {
        await Swal.fire({
            icon: "info",
            title: "Falta el sexo",
            text: "El porcentaje de grasa se calcula distinto en hombres y mujeres. Elegí el sexo del alumno/a (arriba, junto al nombre) y volvé a tocar el botón."
        });
        return;
    }
    const campos = PLIEGUES.map(([k, nombre]) =>
        `<label class="testCampo"><span>${nombre}</span><input type="text" inputmode="decimal" autocomplete="off" data-pliegue="${k}" value="${escapeHtml(borrador.pliegues[k] ?? "")}" placeholder="mm"></label>`
    ).join("");

    const leer = (popup) => Object.fromEntries(
        [...popup.querySelectorAll("[data-pliegue]")].map((i) => [i.dataset.pliegue, i.value])
    );

    const resultado = await Swal.fire({
        title: "Test antropométrico",
        html: `<p class="testAyuda">Pliegues cutáneos, en milímetros.</p>
               <div class="testGrid">${campos}</div>
               <div class="testResultado" id="testResultado"></div>`,
        showCancelButton: true,
        confirmButtonText: "Guardar datos",
        cancelButtonText: "Cancelar",
        focusConfirm: false,
        didOpen: (popup) => {
            const salida = popup.querySelector("#testResultado");
            const actualizar = () => {
                popup.querySelectorAll("[data-pliegue]").forEach((i) => {
                    const limpio = i.value.replace(/[^0-9.,]/g, "");
                    if (limpio !== i.value) i.value = limpio;
                });
                const grasa = calcGrasa(leer(popup), alumno.sexo);
                if (grasa === null) {
                    salida.textContent = "Completá los 6 pliegues para ver el porcentaje.";
                    return;
                }
                const interp = interpretarGrasa(alumno.sexo, grasa);
                const nivel = interp && !interp.faltaSexo ? ` · ${interp.nivel}` : "";
                salida.textContent = `Porcentaje de grasa: ${fmt(grasa, 1)} %${nivel}`;
            };
            popup.addEventListener("input", actualizar);
            actualizar();
            popup.querySelector("[data-pliegue]").focus();
        },
        preConfirm: () => {
            const valores = leer(Swal.getPopup());
            if (calcGrasa(valores, alumno.sexo) === null) {
                Swal.showValidationMessage("Completá los 6 pliegues con números.");
                return false;
            }
            return valores;
        }
    });

    if (!resultado.isConfirmed) return;
    borrador.pliegues = resultado.value;
    marcarSucio();
    vista.refrescarCalculos();
}

// ---------- fotos ----------
// Cada foto va en su propio documento (usuarios/{dni}/informes/{control}/fotos/{frente|posterior|perfil1|…}),
// achicada a ~320 px (unos 20 KB): así las 6 fotos de un control casi no ocupan lugar.

// fotos ya guardadas de un control: { frente: "data:image/…", … } o null si no hay ninguna
async function leerFotos(id) {
    const snap = await getDocs(collection(db, "usuarios", alumno.dni, "informes", id, "fotos"));
    const guardadas = {};
    snap.forEach((d) => { if (d.data().foto) guardadas[d.id] = d.data().foto; });
    return Object.keys(guardadas).length ? guardadas : null;
}

// dibuja la foto a 320 px de lado mayor y baja calidad/tamaño hasta que el texto entre en maxChars
function achicarFoto(archivo, ladoMax = 320, calidad = 0.7, maxChars = 30000) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(archivo);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            let lado = ladoMax;
            let q = calidad;
            let data = "";
            for (let intento = 0; intento < 7; intento++) {
                const escala = Math.min(1, lado / Math.max(img.width, img.height));
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(img.width * escala);
                canvas.height = Math.round(img.height * escala);
                canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
                data = canvas.toDataURL("image/jpeg", q);
                if (data.length <= maxChars) break;
                lado = Math.round(lado * 0.88);
                q = Math.max(0.45, q - 0.05);
            }
            resolve(data);
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen")); };
        img.src = url;
    });
}

async function alElegirFoto(tipo, archivo) {
    if (!archivo.type.startsWith("image/")) {
        marcarEstado("Ese archivo no es una imagen", "error");
        return;
    }
    try {
        marcarEstado("Preparando foto…", "pendiente");
        vista.setFotoBorrador(tipo, await achicarFoto(archivo));
        marcarSucio();
    } catch (err) {
        console.error(err);
        marcarEstado("No se pudo leer esa foto", "error");
    }
}

// ---------- guardado ----------
function armarPayload() {
    const objetivos = borrador.objetivos.map((o) => o.trim());
    const score = {};
    Object.entries(borrador.score).forEach(([k, v]) => { const n = numero(v); if (n !== null) score[k] = n; });
    const pliegues = {};
    PLIEGUES.forEach(([k]) => { const n = numero(borrador.pliegues[k]); if (n !== null) pliegues[k] = n; });
    return {
        control: borrador.control,
        fecha: borrador.fecha,
        objetivo: borrador.objetivo.trim(),
        peso: numero(borrador.peso),
        grasa: numero(borrador.grasa),
        imc: numero(borrador.imc),
        masa: numero(borrador.masa),
        pliegues,
        grasaTest: calcGrasa(borrador.pliegues, alumno.sexo),
        analisis: borrador.analisis.trim(),
        objetivos,
        score,
        observaciones: borrador.observaciones.trim(),
        actualizado: serverTimestamp()
    };
}

el.guardar.addEventListener("click", async () => {
    if (!borrador.fecha) {
        marcarEstado("Falta la fecha del control", "error");
        return;
    }
    el.guardar.disabled = true;
    marcarEstado("Guardando…", "pendiente");
    try {
        const payload = armarPayload();
        const refInforme = doc(db, "usuarios", alumno.dni, "informes", borrador.id);
        await setDoc(refInforme, payload);

        const nuevas = Object.entries(vista.fotosBorrador());
        for (const [tipo, foto] of nuevas) {
            await setDoc(doc(db, "usuarios", alumno.dni, "informes", borrador.id, "fotos", tipo), {
                foto,
                actualizado: serverTimestamp()
            });
        }

        const guardado = { id: borrador.id, ...payload, actualizado: null };
        const idx = informes.findIndex((i) => i.id === borrador.id);
        if (idx >= 0) informes[idx] = guardado;
        else informes.push(guardado);
        informes.sort((a, b) => a.control - b.control);

        if (nuevas.length) vista.guardarFotosCache(borrador.id, await leerFotos(borrador.id));
        esNuevo = false;
        sucio = false;
        mostrar();
        marcarEstado("Informe guardado", "ok");
    } catch (err) {
        console.error(err);
        marcarEstado(err.code === "permission-denied" ? "Sin permiso para guardar" : "No se pudo guardar. Intentá de nuevo.", "error");
    } finally {
        el.guardar.disabled = false;
    }
});

function confirmar(titulo, texto, botonOk, peligro = false) {
    return Swal.fire({
        title: titulo,
        text: texto,
        icon: peligro ? "warning" : "question",
        showCancelButton: true,
        confirmButtonText: botonOk,
        cancelButtonText: "Cancelar"
    }).then((r) => r.isConfirmed);
}
