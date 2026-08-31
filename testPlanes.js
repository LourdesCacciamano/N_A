const path = require("path");
const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const CREDENCIALES_PATH = path.join(__dirname, "credenciales.json");
const serviceAccount = require(CREDENCIALES_PATH);

if (!getApps().length) {
    initializeApp({ credential: cert(serviceAccount), projectId: "asesoramiento-na" });
}

const db = getFirestore();

function revisarItems(items, ubicacion, errores) {
    if (!Array.isArray(items)) {
        errores.push(`${ubicacion}: no es un array (es ${typeof items})`);
        return;
    }
    items.forEach((item, i) => {
        if (typeof item !== "object" || item === null) {
            errores.push(`${ubicacion}[${i}]: no es un objeto`);
            return;
        }
        const claves = Object.keys(item);
        const claveMal = claves.find(k => k !== "ejercicio" && k !== "cantidad");
        if (claveMal) {
            errores.push(`${ubicacion}[${i}]: tiene un campo raro "${claveMal}" (¿espacio de más? clave esperada: "ejercicio" o "cantidad") — valor: "${item[claveMal]}"`);
        }
        if (!("ejercicio" in item) || typeof item.ejercicio !== "string" || item.ejercicio.trim() === "") {
            errores.push(`${ubicacion}[${i}]: falta o está vacío el campo "ejercicio"`);
        }
        if (!("cantidad" in item) || typeof item.cantidad !== "string" || item.cantidad.trim() === "") {
            errores.push(`${ubicacion}[${i}]: falta o está vacío el campo "cantidad" (ejercicio: "${item.ejercicio || "?"}")`);
        }
    });
}

async function main() {
    const snap = await db.collection("usuarios").get();
    const reporte = [];

    snap.forEach((doc) => {
        const dni = doc.id;
        const data = doc.data();
        const nombre = data.nombre || "(sin nombre)";
        const rutina = data.rutina;

        if (!rutina) return; // sin plan cargado todavía, no es un error

        const errores = [];
        const clavesRutina = Object.keys(rutina);

        // claves de rutina que no son ni diaN, ni diaNTitulo, ni activacion
        clavesRutina.forEach((k) => {
            const esValida = /^dia\d+$/.test(k) || /^dia\d+Titulo$/.test(k) || k === "activacion";
            if (!esValida) {
                errores.push(`rutina: campo raro "${k}" (¿debía ser "diaN"?)`);
            }
        });

        clavesRutina
            .filter((k) => /^dia\d+$/.test(k))
            .forEach((diaKey) => revisarItems(rutina[diaKey], `rutina.${diaKey}`, errores));

        if (rutina.activacion) {
            const clavesAct = Object.keys(rutina.activacion);
            clavesAct.forEach((k) => {
                const esValida = /^grupo\d+$/.test(k) || /^grupo\d+Titulo$/.test(k) || k === "movilidad" || k === "movilidadTitulo";
                if (!esValida) {
                    errores.push(`rutina.activacion: campo raro "${k}"`);
                }
            });
            clavesAct
                .filter((k) => /^grupo\d+$/.test(k) || k === "movilidad")
                .forEach((grupoKey) => revisarItems(rutina.activacion[grupoKey], `rutina.activacion.${grupoKey}`, errores));
        }

        if (errores.length > 0) {
            reporte.push({ dni, nombre, errores });
        }
    });

    console.log(`Revisados ${snap.size} usuarios.\n`);

    if (reporte.length === 0) {
        console.log("✅ Ningún error encontrado en ningún plan.");
    } else {
        console.log(`⚠️  ${reporte.length} usuario(s) con problemas:\n`);
        reporte.forEach(({ dni, nombre, errores }) => {
            console.log(`--- ${nombre} (DNI ${dni}) ---`);
            errores.forEach((e) => console.log(`  - ${e}`));
            console.log("");
        });
    }
}

main().catch((err) => console.error("ERROR:", err));
